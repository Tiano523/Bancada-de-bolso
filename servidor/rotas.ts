import { timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { filtrarFatos } from '../compartilhado/motor';
import { ocultarDados } from '../compartilhado/texto';
import { horarioAtual, estadoBase } from './agendador';
import { decidir, executarVerificacao, restaurar, type Deps } from './atualizador';
import { lerTreinos } from './banco';
import type { Config } from './config';
import { ErroIa, inicioDoDia } from './ia';

const fatos = z.record(z.string(), z.string().max(300)).default({});
const curto = z.string().max(300).optional();

export function criarApp(d: Deps, cfg: Config) {
  const app = new Hono();
  const senha = Buffer.from(cfg.codigo);

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
  });
  app.get('/api/saude', (c) => c.json({ ok: true }));
  app.use('/api/*', async (c, next) => {
    const t = Buffer.from((c.req.header('authorization') ?? '').replace(/^Bearer /, ''));
    if (t.length !== senha.length || !timingSafeEqual(t, senha)) return c.json({ erro: 'Código de acesso incorreto.', codigo: 'acesso' }, 401);
    await next();
  });
  app.use('/api/*', bodyLimit({ maxSize: 20 * 1024 * 1024, onError: (c) => c.json({ erro: 'Arquivo grande demais.', codigo: 'tamanho' }, 413) }));
  app.onError((e, c) => {
    if (e instanceof ErroIa) return c.json({ erro: e.message, codigo: e.codigo }, e.codigo === 'limite' ? 429 : 503);
    if (e instanceof z.ZodError || e instanceof SyntaxError) return c.json({ erro: 'Pedido inválido.', codigo: 'pedido' }, 400);
    console.error('[api]', e.message);
    return c.json({ erro: e.message, codigo: 'erro' }, 400);
  });
  const ia = () => { if (!d.ia) throw new ErroIa('configuracao', 'A IA não está configurada neste servidor. Preencha à mão e siga pelo guia.'); return d.ia; };

  app.get('/api/estado', (c) => {
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: cfg.fuso }).format(new Date());
    return c.json({
      ia: Boolean(d.ia), modelo: cfg.modelo, transcricao: Boolean(cfg.transcricaoUrl), transcricaoDestino: cfg.transcricaoUrl ? new URL(cfg.transcricaoUrl).hostname : null,
      uso: { hoje: d.banco.uso(inicioDoDia(hoje, cfg.fuso)), mes: d.banco.uso(inicioDoDia(`${hoje.slice(0, 8)}01`, cfg.fuso)), limiteDia: cfg.limiteDia, limiteMes: cfg.limiteMes, chamadasDia: cfg.chamadasDia },
      base: estadoBase(d, cfg),
    });
  });

  /** Guias para sincronizar. A data de consulta reflete a última verificação automática sem mudança pendente. */
  app.get('/api/guias', (c) => {
    const guias = d.banco.guias().map((g) => ({ ...g, fontes: g.fontes.map((f) => { const v = d.banco.fonte(f.url)?.verificadoEm; return v && v.slice(0, 10) > f.consultadoEm ? { ...f, consultadoEm: v.slice(0, 10) } : f; }) }));
    return c.json({ guias, treinos: lerTreinos('conteudo/treinos') });
  });
  app.get('/api/guias/:id/versoes', (c) => c.json(d.banco.versoes(c.req.param('id'))));
  app.post('/api/guias/:id/restaurar', async (c) => c.json(restaurar(d.banco, c.req.param('id'), z.object({ versao: z.number().int() }).parse(await c.req.json()).versao)));
  app.post('/api/guias/:id/suspender', async (c) => {
    const { motivo } = z.object({ motivo: z.string().min(5).max(500) }).parse(await c.req.json());
    d.banco.situacao(c.req.param('id'), 'suspenso', motivo, 'Você');
    return c.json({ ok: true });
  });
  app.post('/api/guias/:id/liberar', async (c) => {
    const { motivo } = z.object({ motivo: z.string().min(5).max(500) }).parse(await c.req.json());
    d.banco.situacao(c.req.param('id'), 'aprovado', motivo, 'Revisão humana');
    return c.json({ ok: true });
  });

  app.get('/api/propostas', (c) => c.json(d.banco.propostas()));
  app.post('/api/propostas/:id/decidir', async (c) => {
    const b = z.object({ decisao: z.enum(['aprovar', 'rejeitar']), justificativa: z.string().max(1000) }).parse(await c.req.json());
    return c.json(decidir(d.banco, c.req.param('id'), b.decisao, b.justificativa));
  });
  app.post('/api/atualizacao/executar', async (c) => c.json(await executarVerificacao(d, 'manual')));
  app.put('/api/configuracao', async (c) => {
    const { horario } = z.object({ horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).parse(await c.req.json());
    d.banco.gravarMeta('horario', horario);
    return c.json({ horario: horarioAtual(d, cfg) });
  });

  app.post('/api/ia/interpretar', async (c) => {
    const b = z.object({ texto: z.string().min(2).max(4000), guiaId: z.string().nullable(), fatos }).parse(await c.req.json());
    const guias = d.banco.guias().filter((g) => g.revisao.situacao !== 'suspenso');
    const atual = b.guiaId ? guias.find((g) => g.id === b.guiaId) ?? null : null;
    const r = await ia().interpretar(guias, ocultarDados(b.texto), atual, b.fatos);
    const g = atual ?? guias.find((x) => x.id === r.guia) ?? null;
    return c.json({ ...r, guia: g?.id ?? null, fatosAceitos: g ? filtrarFatos(g, r.fatos) : {} });
  });
  app.post('/api/ia/fotos', async (c) => {
    const b = z.object({
      imagens: z.array(z.string().max(6_000_000)).min(1).max(4), guiaId: z.string().nullable(), fatos,
      momento: z.enum(['antes', 'depois', 'indefinido']),
    }).parse(await c.req.json());
    const imagens = b.imagens.map((s) => {
      const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(s);
      if (!m) throw new Error('Formato de imagem não aceito.');
      return { tipo: m[1] as 'image/jpeg', base64: m[2]! };
    });
    const g = b.guiaId ? d.banco.guia(b.guiaId) : null;
    const r = await ia().lerFotos(imagens, g, b.fatos, b.momento);
    return c.json({ ...r, fatos: g && r.qualidade !== 'insuficiente' ? r.fatos.filter((f) => filtrarFatos(g, [f])[f.chave] !== undefined) : [] });
  });
  app.post('/api/ia/pesquisar', async (c) => {
    const b = z.object({ pergunta: z.string().min(3).max(600), contexto: z.object({ sistema: curto, modelo: curto, codigo: curto, guia: curto }) }).parse(await c.req.json());
    const ctx = Object.fromEntries(Object.entries(b.contexto).map(([k, v]) => [k, v && ocultarDados(v)]));
    return c.json(await ia().pesquisar(ocultarDados(b.pergunta), ctx));
  });
  /** Transcrição opcional por um serviço compatível com /v1/audio/transcriptions (pago ou whisper.cpp local). O áudio não é gravado. */
  app.post('/api/ia/transcrever', async (c) => {
    if (!cfg.transcricaoUrl) throw new ErroIa('configuracao', 'A transcrição no servidor não está configurada. Use a voz do navegador ou digite.');
    const audio = (await c.req.formData()).get('audio');
    if (!(audio instanceof File)) throw new Error('Áudio ausente.');
    const f = new FormData();
    f.set('file', audio, 'fala.webm'); f.set('model', cfg.transcricaoModelo); f.set('language', 'pt');
    const r = await fetch(cfg.transcricaoUrl, { method: 'POST', body: f, headers: cfg.transcricaoChave ? { authorization: `Bearer ${cfg.transcricaoChave}` } : {}, signal: AbortSignal.timeout(60_000) }).catch(() => null);
    if (!r?.ok) throw new ErroIa('indisponivel', 'A transcrição não respondeu. Digite o relato e siga.');
    return c.json({ texto: z.object({ text: z.string() }).parse(await r.json()).text });
  });
  app.all('/api/*', (c) => c.json({ erro: 'Endereço não encontrado.', codigo: 'rota' }, 404));
  return app;
}
