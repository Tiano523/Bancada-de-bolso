import { createHash, timingSafeEqual } from 'node:crypto';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { z } from 'zod';
import { filtrarFatos } from '../compartilhado/motor';
import { ocultarDados } from '../compartilhado/texto';
import { reindexar, restaurarDocumento } from './acervo';
import { cobertura, horarioAtual, estadoBase } from './agendador';
import { decidir, executarVerificacao, restaurar, type Deps } from './atualizador';
import { lerTreinos } from './banco';
import type { Config } from './config';
import { apagarConta, criarConta, entrar, ErroConta, limitar, quem, sair, type Usuario } from './contas';
import { enviar, ErroCaso, lerCaso, listarCasos } from './conversas';
import { ErroIa, inicioDoDia } from './ia';

const fatos = z.record(z.string(), z.string().max(300)).default({});
const curto = z.string().max(300).optional();

const igual = (a: string, b: string) => timingSafeEqual(createHash('sha256').update(a).digest(), createHash('sha256').update(b).digest());
const uuid = z.uuid();
const envioRecebido = z.object({
  id: uuid, texto: z.string().max(4000), opcao: z.string().max(400).nullish(), tentativaId: z.string().max(200).nullish(), resultado: z.enum(['funcionou', 'igual', 'mudou', 'nao_conseguiu']).nullish(),
  fotos: z.array(z.string().max(9_000_000)).max(4).default([]), reter: z.boolean().default(false), modo: z.literal('guiado').optional(),
}).refine((e) => e.texto.trim() || e.fotos.length || e.opcao || e.resultado, 'mensagem vazia');
const equipamento = z.object({ id: z.string().min(1).max(80), apelido: z.string().max(120), dono: z.enum(['meu', 'outra_pessoa']), tipo: z.enum(['desktop', 'notebook', 'outro']), config: z.record(z.string(), z.string().max(400)) });
/** Casos da primeira versão: guardados inteiros, para consulta. A foto só vem se a pessoa a tinha guardado. */
const casoAntigo = z.looseObject({ id: uuid, criadoEm: z.iso.datetime(), atualizadoEm: z.iso.datetime(), relato: z.string().max(5000), eventos: z.array(z.unknown()).max(2000), encerradoEm: z.string().nullable() });
const imagem = (s: string) => { const m = /^data:image\/(?:jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(s); if (!m) throw new Error('Formato de imagem não aceito. Use JPG, PNG ou WebP.'); return Buffer.from(m[1]!, 'base64'); };

export function criarApp(d: Deps, cfg: Config) {
  const app = new Hono<{ Variables: { u: Usuario } }>();
  const { c: sql } = d.banco;
  const ip = (c: { req: { header(n: string): string | undefined } }) => c.req.header('x-forwarded-for')?.split(',').at(-1)?.trim() ?? 'local';

  app.use('*', async (c, next) => {
    await next();
    c.header('X-Content-Type-Options', 'nosniff');
    c.header('Referrer-Policy', 'no-referrer');
  });
  app.use('/api/*', cors({ origin: (o) => (cfg.origens.includes(o) ? o : null), allowHeaders: ['authorization', 'content-type'] }));
  app.use('/api/*', bodyLimit({ maxSize: 40 * 1024 * 1024, onError: (c) => c.json({ erro: 'Arquivo grande demais.', codigo: 'tamanho' }, 413) }));
  app.get('/api/saude', async (c) => { await sql.q('SELECT 1'); return c.json({ ok: true, app: 'FaroPC', ia: Boolean(d.ia), banco: sql.tipo }); });

  const conta = z.object({ login: z.string().trim().regex(/^[\w.@-]{3,60}$/, 'use letras, números, ponto ou traço'), senha: z.string().min(8).max(200) });
  app.post('/api/conta/criar', async (c) => {
    limitar(`criar:${ip(c)}`);
    const b = conta.extend({ convite: z.string().max(200) }).parse(await c.req.json());
    if (!igual(b.convite.trim(), cfg.codigo)) throw new ErroConta('O código de convite não confere.', 403);
    return c.json(await criarConta(sql, b.login, b.senha));
  });
  app.post('/api/conta/entrar', async (c) => {
    const b = conta.parse(await c.req.json());
    limitar(`entrar:${ip(c)}`, 30); limitar(`entrar:${b.login.toLowerCase()}`);
    return c.json(await entrar(sql, b.login, b.senha));
  });
  const token = (c: { req: { header(n: string): string | undefined } }) => (c.req.header('authorization') ?? '').replace(/^Bearer /, '');
  app.use('/api/*', async (c, next) => {
    const u = await quem(sql, token(c));
    if (!u) return c.json({ erro: 'Entre na sua conta para continuar.', codigo: 'acesso' }, 401);
    c.set('u', u);
    await next();
  });
  /** O acervo é comum a todas as contas; só a conta curadora muda o que orienta os atendimentos. */
  const curador = (c: { get(k: 'u'): Usuario }) => { if (!c.get('u').curador) throw new ErroConta('Só a conta que cuida do acervo pode fazer isso.', 403); };

  app.get('/api/conta', (c) => c.json(c.get('u')));
  app.post('/api/conta/sair', async (c) => { await sair(sql, token(c)); return c.json({ ok: true }); });
  app.post('/api/conta/apagar', async (c) => { limitar(`apagar:${c.get('u').id}`); await apagarConta(sql, c.get('u'), z.object({ senha: z.string().max(200) }).parse(await c.req.json()).senha); return c.json({ ok: true }); });

  /* ---- Atendimentos ---- */
  app.get('/api/atendimentos', async (c) => c.json(await listarCasos(sql, c.get('u').id)));
  app.get('/api/atendimentos/:id', async (c) => c.json(await lerCaso(sql, c.get('u').id, uuid.parse(c.req.param('id')))));
  app.delete('/api/atendimentos/:id', async (c) => { await sql.q('DELETE FROM atendimentos WHERE id=$1 AND usuario_id=$2', [uuid.parse(c.req.param('id')), c.get('u').id]); return c.json({ ok: true }); });
  app.put('/api/atendimentos/:id/equipamento', async (c) => {
    const { equipamentoId } = z.object({ equipamentoId: z.string().nullable() }).parse(await c.req.json());
    const n = await sql.q('UPDATE atendimentos SET equipamento_id=$3 WHERE id=$1 AND usuario_id=$2 RETURNING id', [uuid.parse(c.req.param('id')), c.get('u').id, equipamentoId]);
    if (!n.length) throw new ErroCaso('Atendimento não encontrado no servidor.', 404);
    return c.json({ ok: true });
  });
  app.post('/api/atendimentos/:id/mensagens', async (c) => {
    const { fotos, ...e } = envioRecebido.parse(await c.req.json());
    limitar(`mensagem:${c.get('u').id}`, 120);
    return c.json(await enviar(d, c.get('u').id, uuid.parse(c.req.param('id')), { ...e, fotos: fotos.map(imagem) }));
  });
  app.get('/api/fotos/:id', async (c) => {
    const f = (await sql.q('SELECT a.dados FROM anexos a JOIN mensagens m ON m.id=a.mensagem_id JOIN atendimentos t ON t.id=m.atendimento_id WHERE a.id=$1 AND t.usuario_id=$2 AND a.dados IS NOT NULL AND (a.reter OR a.expira_em > now())', [uuid.parse(c.req.param('id')), c.get('u').id]))[0];
    if (!f) return c.json({ erro: 'Esta foto não está mais guardada.', codigo: 'rota' }, 404);
    return c.body(new Uint8Array(f.dados), 200, { 'content-type': 'image/jpeg', 'cache-control': 'private, no-store' });
  });

  /* ---- Equipamentos e importação ---- */
  const salvarEquip = (u: string, e: z.infer<typeof equipamento>) => sql.q('INSERT INTO equipamentos VALUES($1,$2,$3,now()) ON CONFLICT(usuario_id,id) DO UPDATE SET dados=excluded.dados, atualizado_em=now()', [e.id, u, JSON.stringify(e)]);
  app.get('/api/equipamentos', async (c) => c.json((await sql.q('SELECT dados FROM equipamentos WHERE usuario_id=$1 ORDER BY atualizado_em DESC', [c.get('u').id])).map((r) => r.dados)));
  app.put('/api/equipamentos/:id', async (c) => { await salvarEquip(c.get('u').id, equipamento.parse({ ...z.looseObject({}).parse(await c.req.json()), id: c.req.param('id') })); return c.json({ ok: true }); });
  app.delete('/api/equipamentos/:id', async (c) => { await sql.q('DELETE FROM equipamentos WHERE usuario_id=$1 AND id=$2', [c.get('u').id, c.req.param('id')]); return c.json({ ok: true }); });
  app.post('/api/importar', async (c) => {
    const b = z.object({ formato: z.literal('faropc-exportacao-1'), casos: z.array(z.unknown()).max(2000), equipamentos: z.array(z.unknown()).max(500) }).parse(await c.req.json());
    const u = c.get('u').id, r = { casos: 0, equipamentos: 0, repetidos: 0, recusados: 0 };
    for (const x of b.equipamentos) { const v = equipamento.safeParse(x); if (v.success) { await salvarEquip(u, v.data); r.equipamentos++; } else r.recusados++; }
    for (const x of b.casos) {
      const v = casoAntigo.safeParse(x);
      if (!v.success) { r.recusados++; continue; }
      const k = v.data;
      const n = await sql.q("INSERT INTO atendimentos(id,usuario_id,titulo,objetivo,estado,resto,legado,criado_em,atualizado_em) VALUES($1,$2,$3,$4,$5,'{}',$6,$7,$8) ON CONFLICT(id) DO NOTHING RETURNING id", [k.id, u, k.relato.slice(0, 120) || 'Caso importado', k.relato.slice(0, 300), k.encerradoEm ? 'encaminhado' : 'aberto', JSON.stringify(k), k.criadoEm, k.atualizadoEm]);
      if (n.length) r.casos++; else r.repetidos++;
    }
    return c.json(r);
  });

  /* ---- Acervo e “O que mudou” ---- */
  app.get('/api/acervo', async (c) => c.json({ cobertura: await cobertura(d), fontes: (await d.banco.fontes()).filter((f) => f.noAcervo).map(({ hash: _h, etag: _e, modificado: _m, ...f }) => f), fichas: await d.banco.fichas(true), lacunas: c.get('u').curador ? await sql.q('SELECT termo, vezes FROM lacunas ORDER BY vezes DESC LIMIT 30') : [] }));
  app.get('/api/mudancas', async (c) => c.json(await d.banco.mudancas()));
  const motivo = z.object({ motivo: z.string().min(5).max(500) });
  app.post('/api/fichas/:id/:acao{suspender|liberar}', async (c) => { curador(c); const m = motivo.parse(await c.req.json()).motivo; await d.banco.estadoFicha(c.req.param('id'), c.req.param('acao') === 'liberar' ? 'revisado' : 'suspenso', m, c.get('u').login); return c.json({ ok: true }); });
  app.post('/api/fontes/:acao{suspender|liberar}', async (c) => {
    curador(c);
    const b = motivo.extend({ id: z.string().max(300) }).parse(await c.req.json());
    await sql.q("UPDATE fontes SET suspensa=$2, situacao=CASE WHEN NOT $2 AND situacao='pendente' THEN 'nunca' ELSE situacao END WHERE id=$1", [b.id, c.req.param('acao') === 'suspender']);
    return c.json({ ok: true });
  });
  app.post('/api/documentos/restaurar', async (c) => { curador(c); const b = z.object({ fonteId: z.string().max(300), versao: z.number().int() }).parse(await c.req.json()); return c.json({ versao: await restaurarDocumento(d.banco, b.fonteId, b.versao) }); });
  app.post('/api/acervo/reindexar', async (c) => { curador(c); return c.json({ documentos: await reindexar(d.banco) }); });

  app.onError((e, c) => {
    if (e instanceof ErroIa) return c.json({ erro: e.message, codigo: e.codigo }, e.codigo === 'limite' ? 429 : 503);
    if (e instanceof ErroConta || e instanceof ErroCaso) return c.json({ erro: e.message, codigo: e.status === 401 ? 'acesso' : e.status === 409 ? 'ocupado' : 'conta' }, e.status);
    if (e instanceof z.ZodError || e instanceof SyntaxError) return c.json({ erro: 'Pedido inválido.', codigo: 'pedido' }, 400);
    console.error('[api]', e.message);
    return c.json({ erro: e.message, codigo: 'erro' }, 400);
  });
  const ia = () => { if (!d.ia) throw new ErroIa('configuracao', 'A IA não está configurada neste servidor. Preencha à mão e siga pelo guia.'); return d.ia; };

  app.get('/api/estado', async (c) => {
    const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: cfg.fuso }).format(new Date());
    return c.json({
      ia: Boolean(d.ia), modelo: cfg.modelo, transcricao: Boolean(cfg.transcricaoUrl), transcricaoDestino: cfg.transcricaoUrl ? new URL(cfg.transcricaoUrl).hostname : null,
      uso: { hoje: await d.banco.uso(inicioDoDia(hoje, cfg.fuso)), mes: await d.banco.uso(inicioDoDia(`${hoje.slice(0, 8)}01`, cfg.fuso)), limiteDia: cfg.limiteDia, limiteMes: cfg.limiteMes, chamadasDia: cfg.chamadasDia },
      base: await estadoBase(d, cfg),
    });
  });

  /** Guias para sincronizar. A data de consulta reflete a última verificação automática sem mudança pendente. */
  app.get('/api/guias', async (c) => {
    const lidas = new Map((await d.banco.fontes()).map((f) => [f.url, f.ultimaLeitura?.slice(0, 10)]));
    const guias = (await d.banco.guias()).map((g) => ({ ...g, fontes: g.fontes.map((f) => { const v = lidas.get(f.url); return v && v > f.consultadoEm ? { ...f, consultadoEm: v } : f; }) }));
    return c.json({ guias, treinos: lerTreinos('conteudo/treinos'), fichas: await d.banco.fichas() });
  });
  app.get('/api/guias/:id/versoes', async (c) => c.json(await d.banco.versoes(c.req.param('id'))));
  app.post('/api/guias/:id/restaurar', async (c) => { curador(c); return c.json(await restaurar(d.banco, c.req.param('id'), z.object({ versao: z.number().int() }).parse(await c.req.json()).versao)); });
  app.post('/api/guias/:id/suspender', async (c) => {
    curador(c);
    const { motivo: m } = motivo.parse(await c.req.json());
    await d.banco.situacao(c.req.param('id'), 'suspenso', m, 'Você');
    return c.json({ ok: true });
  });
  app.post('/api/guias/:id/liberar', async (c) => {
    curador(c);
    const { motivo: m } = motivo.parse(await c.req.json());
    await d.banco.situacao(c.req.param('id'), 'aprovado', m, 'Revisão humana');
    return c.json({ ok: true });
  });

  app.get('/api/propostas', async (c) => c.json(await d.banco.propostas()));
  app.post('/api/propostas/:id/decidir', async (c) => {
    curador(c);
    const b = z.object({ decisao: z.enum(['aprovar', 'rejeitar']), justificativa: z.string().max(1000) }).parse(await c.req.json());
    return c.json(await decidir(d.banco, c.req.param('id'), b.decisao, b.justificativa));
  });
  app.post('/api/atualizacao/executar', async (c) => { curador(c); return c.json(await executarVerificacao(d, 'manual')); });
  app.put('/api/configuracao', async (c) => {
    curador(c);
    const { horario } = z.object({ horario: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/) }).parse(await c.req.json());
    await d.banco.gravarMeta('horario', horario);
    return c.json({ horario: await horarioAtual(d, cfg) });
  });

  app.post('/api/ia/interpretar', async (c) => {
    const b = z.object({ texto: z.string().min(2).max(4000), guiaId: z.string().nullable(), fatos }).parse(await c.req.json());
    const guias = (await d.banco.guias()).filter((g) => g.revisao.situacao !== 'suspenso');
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
    const g = b.guiaId ? await d.banco.guia(b.guiaId) : null;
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
