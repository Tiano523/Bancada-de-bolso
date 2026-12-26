/** Conversa pela API com banco real (embutido ou TESTE_DATABASE_URL). A IA aqui é simulada: estes testes provam o servidor, não a qualidade da IA. */
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import type { Turno } from '../compartilhado/conversa';
import { turnoVazio } from '../compartilhado/guiado';
import { limparAnexos } from '../servidor/conversas';
import { ErroIa, type Ia, type PedidoTurno } from '../servidor/ia';
import { fecharLeitor } from '../servidor/leitor-imagem';
import { criarApp } from '../servidor/rotas';
import { ambiente } from './apoio';

afterAll(fecharLeitor);
const FRASE = 'Olha, meu PC fica na tela de início carregando infinitamente';
const tela = async (texto: string) => `data:image/jpeg;base64,${(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500"><rect width="900" height="500" fill="#fff"/><text x="40" y="200" font-family="DejaVu Sans" font-size="40" fill="#000">${texto}</text></svg>`)).jpeg().toBuffer()).toString('base64')}`;
const passo = (p: Partial<Turno['passo']>): Turno['passo'] => ({ ...turnoVazio().passo, tipo: 'acao', chave: 'x', titulo: 'X', instrucoes: ['Faça X'], motivo: 'm', ...p });

async function servidor(conversar?: Ia['conversar']) {
  const { banco, cfg } = await ambiente();
  await banco.semear('conteudo/guias', 'conteudo/acervo');
  const ia = conversar ? ({ conversar } as Ia) : null;
  let app = criarApp({ banco, ia }, cfg);
  const cliente = async (login: string) => {
    const r = await app.request('/api/conta/criar', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': login }, body: JSON.stringify({ login, senha: 'senha-de-teste', convite: 'codigo-de-teste' }) });
    const { token } = await r.json() as { token: string };
    return cli(token);
  };
  const cli = (token: string) => {
    const pedir = async (metodo: string, rota: string, corpo?: unknown) => { const r = await app.request(rota, { method: metodo, headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: corpo ? JSON.stringify(corpo) : undefined }); return { status: r.status, j: (r.headers.get('content-type') ?? '').includes('json') ? await r.json() as any : null }; };
    return { pedir, token, falar: (caso: string, e: object, id = randomUUID()) => pedir('POST', `/api/atendimentos/${caso}/mensagens`, { id, texto: '', ...e }) };
  };
  return { banco, cliente, cli, reiniciar: () => { app = criarApp({ banco, ia }, cfg); } };
}

describe('persistência e contas', () => {
  it('a frase original vira conversa, sobrevive a reinício e a outra sessão, e outra conta não vê', async () => {
    const s = await servidor(), ana = await s.cliente('ana'), caso = randomUUID();
    const a = await ana.falar(caso, { texto: FRASE });
    expect(a.j).toMatchObject({ situacao: 'respondida', modo: 'guiado', turno: { passo: { chave: 'etapa_inicio' } } });
    expect(a.j.aviso).toContain('Análise por IA indisponível');
    s.reiniciar();
    const outro = s.cli((await (await ana.pedir('POST', '/api/conta/entrar', { login: 'ana', senha: 'senha-de-teste' })).j).token);
    const lido = await outro.pedir('GET', `/api/atendimentos/${caso}`);
    expect(lido.j.mensagens).toHaveLength(1);
    expect(lido.j.ficha.tentativas.at(-1)).toMatchObject({ chave: 'etapa_inicio', estado: 'proposta' });
    const bia = await s.cliente('bia');
    expect((await bia.pedir('GET', `/api/atendimentos/${caso}`)).status).toBe(404);
    expect((await bia.falar(caso, { texto: 'oi' })).status).toBe(404);
    expect((await bia.pedir('GET', '/api/atendimentos')).j).toEqual([]);
    await ana.pedir('POST', '/api/conta/apagar', { senha: 'senha-de-teste' });
    expect((await s.banco.c.q('SELECT count(*)::int n FROM mensagens'))[0]!.n).toBe(0);
  });
  it('reenviar a mesma mensagem, até ao mesmo tempo, não duplica', async () => {
    const s = await servidor(), ana = await s.cliente('ana'), caso = randomUUID(), id = randomUUID();
    const r = await Promise.all([ana.falar(caso, { texto: FRASE }, id), ana.falar(caso, { texto: FRASE }, id)]);
    r.push(await ana.falar(caso, { texto: FRASE }, id));
    expect(new Set(r.map((x) => JSON.stringify(x.j)))).toHaveLength(1);
    expect((await ana.pedir('GET', `/api/atendimentos/${caso}`)).j.mensagens).toHaveLength(1);
  });
  it('importa casos antigos uma vez e recusa o que não é válido', async () => {
    const s = await servidor(), ana = await s.cliente('ana');
    const k = { id: randomUUID(), criadoEm: '2026-12-20T10:00:00.000Z', atualizadoEm: '2026-12-20T11:00:00.000Z', relato: 'monitor sem sinal', eventos: [], encerradoEm: null };
    const pacote = { formato: 'faropc-exportacao-1', casos: [k, { id: 'x' }], equipamentos: [{ id: 'e1', apelido: 'PC', dono: 'meu', tipo: 'desktop', config: {} }] };
    expect((await ana.pedir('POST', '/api/importar', pacote)).j).toEqual({ casos: 1, equipamentos: 1, repetidos: 0, recusados: 1 });
    expect((await ana.pedir('POST', '/api/importar', pacote)).j).toMatchObject({ casos: 0, repetidos: 1 });
  });
  it('só a primeira conta mexe no acervo comum', async () => {
    const s = await servidor(); await s.cliente('ana'); const bia = await s.cliente('bia');
    expect((await bia.pedir('POST', '/api/fichas/fonte-1/suspender', { motivo: 'teste qualquer' })).status).toBe(403);
  });
});

describe('IA simulada: o que o servidor garante', () => {
  it('queda da IA: resposta guiada, foto não descrita, e a foto é analisada quando ela volta', async () => {
    let cai = true; const vistos: PedidoTurno[] = [];
    const s = await servidor(async (p) => { if (cai) throw new ErroIa('indisponivel', 'Fora do ar.'); vistos.push(p); return { urls: [], turno: turnoVazio({ entendi: 'Aparece um aviso.', tela: { tipo: 'mensagem_de_erro', descricao: 'Aviso', papel: 'nova_evidencia', qualidade: 'boa', falta_ver: null }, passo: passo({ tipo: 'pergunta', chave: 'q' }) }) }; });
    const ana = await s.cliente('ana'), caso = randomUUID();
    const a = await ana.falar(caso, { fotos: [await tela('No bootable device')] });
    expect(a.j.modo).toBe('guiado'); expect(a.j.turno.tela.tipo).toBe('sem_imagem'); expect(a.j.turno.entendi).toContain('não foi analisada');
    cai = false;
    const b = await ana.falar(caso, { texto: 'tente de novo' });
    expect(b.j.modo).toBe('ia'); expect(vistos[0]!.fotos).toHaveLength(1);
    await ana.falar(caso, { texto: 'e agora?' });
    expect(vistos.slice(1).every((v) => v.fotos.length === 0)).toBe(true);
  });
  it('passo proibido volta para a IA com o motivo e, se ela insistir, é trocado', async () => {
    const pedidos: string[] = [];
    const s = await servidor(async (p) => { pedidos.push(p.texto); return { urls: [], turno: turnoVazio({ entendi: 'Vamos formatar.', passo: passo({ titulo: 'Formate o disco', instrucoes: ['Apague tudo do disco'] }) }) }; });
    const ana = await s.cliente('ana');
    const r = await ana.falar(randomUUID(), { texto: 'quero formatar' });
    expect(pedidos).toHaveLength(2); expect(pedidos[1]).toContain('RECUSADA');
    expect(r.j.turno.passo.chave).toBe('guarda_autorizado');
  });
  it('OCR independente discorda do modelo: pede confirmação do código', async () => {
    const s = await servidor(async () => ({ urls: [], turno: turnoVazio({ entendi: 'Leio 2000-0146.', textos: [{ foto: 1, regiao: 'centro', literal: '2000-0146', leitura: 'clara' }], tela: { tipo: 'diagnostico_resultado', descricao: 'Erro', papel: 'nova_evidencia', qualidade: 'boa', falta_ver: null }, passo: passo({ tipo: 'pergunta', chave: 'dados' }) }) }));
    const r = await (await s.cliente('ana')).falar(randomUUID(), { fotos: [await tela('Error Code 2000-0145')] });
    expect(r.j.turno.passo.respostas.sort()).toEqual(['2000-0145', '2000-0146']);
    expect(r.j.turno.entendi).not.toContain('0146');
  });
  it('dados pessoais não vão para a IA nem ficam no banco; etiqueta de serviço é coberta', async () => {
    let p!: PedidoTurno;
    const s = await servidor(async (x) => { p = x; return { urls: [], turno: turnoVazio({ tela: { tipo: 'bios', descricao: 'BIOS', papel: 'nova_evidencia', qualidade: 'boa', falta_ver: null }, passo: passo({ tipo: 'pergunta', chave: 'q' }) }) }; });
    const caso = randomUUID();
    await (await s.cliente('ana')).falar(caso, { texto: 'meu e-mail é eu@exemplo.com', fotos: [await tela('Service Tag ABC1234')] });
    expect(p.texto).not.toContain('eu@exemplo.com');
    expect(JSON.stringify(await s.banco.c.q('SELECT envio FROM mensagens'))).not.toContain('eu@exemplo.com');
    const { data } = await sharp(p.fotos[0]!).greyscale().raw().toBuffer({ resolveWithObject: true });
    expect(data[190 * 900 + 300]).toBeLessThan(20); // área do código ficou preta
  });
  it('foto some depois do prazo, a não ser com consentimento', async () => {
    const s = await servidor(), ana = await s.cliente('ana'), caso = randomUUID(), f = await tela('A');
    await ana.falar(caso, { fotos: [f] }); await ana.falar(caso, { fotos: [f], reter: true });
    await s.banco.c.q("UPDATE anexos SET expira_em = now() - interval '1 minute'"); await limparAnexos(s.banco.c);
    const m = (await ana.pedir('GET', `/api/atendimentos/${caso}`)).j.mensagens;
    expect(m.map((x: any) => x.fotos[0].disponivel)).toEqual([false, true]);
    const outra = await s.cliente('bia');
    expect((await outra.pedir('GET', `/api/fotos/${m[1].fotos[0].id}`)).status).toBe(404);
  });
  it('foto vencida não é entregue nem antes da limpeza', async () => {
    const s = await servidor(), ana = await s.cliente('caio'), caso = randomUUID();
    await ana.falar(caso, { fotos: [await tela('A')] });
    const id = (await ana.pedir('GET', `/api/atendimentos/${caso}`)).j.mensagens[0].fotos[0].id;
    expect((await ana.pedir('GET', `/api/fotos/${id}`)).status).toBe(200);
    await s.banco.c.q("UPDATE anexos SET expira_em = now() - interval '1 minute'");
    expect((await ana.pedir('GET', `/api/fotos/${id}`)).status).toBe(404);
  });
  it('resposta atrasada não sobrescreve o que veio depois', async () => {
    let solta!: () => void; const espera = new Promise<void>((r) => { solta = r; });
    const s = await servidor(async () => { await espera; return { urls: [], turno: turnoVazio({ entendi: 'resposta atrasada', passo: passo({ tipo: 'pergunta', chave: 'atrasada' }) }) }; });
    const ana = await s.cliente('caio'), caso = randomUUID(), lenta = ana.falar(caso, { texto: FRASE });
    while (!(await s.banco.c.q("SELECT 1 FROM mensagens WHERE situacao='processando'")).length) await new Promise((r) => setTimeout(r, 10));
    await s.banco.c.q("UPDATE mensagens SET situacao='falhou'"); solta();
    expect((await lenta).status).toBe(409);
    expect((await s.banco.c.q("SELECT 1 FROM tentativas WHERE chave='atrasada'")).length).toBe(0);
  });
  it('ligar equipamento a caso que o servidor não tem avisa, e só quem cuida do acervo vê as lacunas', async () => {
    const s = await servidor(), ana = await s.cliente('caio'), bia = await s.cliente('dora');
    expect((await ana.pedir('PUT', `/api/atendimentos/${randomUUID()}/equipamento`, { equipamentoId: null })).status).toBe(404);
    await s.banco.lacuna('0XDEAD');
    expect((await ana.pedir('GET', '/api/acervo')).j.lacunas).toHaveLength(1);
    expect((await bia.pedir('GET', '/api/acervo')).j.lacunas).toEqual([]);
  });
});
