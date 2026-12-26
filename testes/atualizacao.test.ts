import { describe, expect, it } from 'vitest';
import type { Fonte, Guia } from '../compartilhado/tipos';
import type { Curadoria, Revisao } from '../compartilhado/ia';
import { deveRodar } from '../servidor/agendador';
import { decidir, executarVerificacao, regrasRobots, bloqueado, restaurar, type Deps } from '../servidor/atualizador';
import type { Ia } from '../servidor/ia';
import { ambiente, guia } from './apoio';

const URL_F = 'https://exemplo.test/artigo';
const pagina = (t: string) => `<html><main><h1>Artigo de teste</h1><p>${t}</p><p>${'Texto fixo que não muda entre as visitas do verificador. '.repeat(6)}</p></main></html>`;
const fonte: Fonte = { id: 'f', titulo: 'Artigo', responsavel: 'Teste', url: URL_F, aplicaA: 'teste', consultadoEm: '2026-12-26' };
type Site = { corpo?: string; status?: number; cai?: boolean };

async function montar(id = 'audio-ausente', ia: Partial<Ia> | null = null) {
  const { banco, cfg } = await ambiente();
  const g: Guia = { ...guia(id) };
  g.fontes = g.fontes.map((f, i) => ({ ...fonte, id: f.id, url: i ? `${URL_F}?${i}` : URL_F }));
  await banco.publicar(g, 'teste');
  const site: Site = { corpo: pagina('Versão inicial do texto desta página de suporte.') };
  const d: Deps = { banco, ia: ia as Ia | null, pausaMs: 0, buscar: async (u) => {
    if (u.endsWith('robots.txt')) return new Response('', { status: 404 });
    if (site.cai) throw new Error('sem conexão');
    const muda = u === URL_F;
    return new Response(muda ? site.corpo : pagina('Página estável de referência para este teste.'), { status: muda ? site.status ?? 200 : 200, headers: { 'content-type': 'text/html' } });
  } };
  return { d, site, banco, cfg, g };
}
const curadoria = (x: Partial<Curadoria> = {}): Curadoria => ({ afeta_guia: true, resumo: 'Nome do menu mudou', duvida_seguranca: false, alteracoes: [], ...x }) as Curadoria;
const revisao = (x: Partial<Revisao> = {}): Revisao => ({ decisao: 'aprovada', justificativa: 'Confere com a fonte', explicacao_alternativa: 'nenhuma', riscos: 'nenhum', duvida_seguranca: false, ...x }) as Revisao;
const NOVO = pagina('Texto alterado: o menu de som agora tem outro nome nesta página.');

describe('atualização diária: três situações distintas', () => {
  it('sem mudanças', async () => {
    const { d, banco } = await montar();
    await executarVerificacao(d, 'manual');
    const e = await executarVerificacao(d, 'manual');
    expect(e.resultado).toBe('sem_mudancas');
    expect((await banco.meta('ultimo_sucesso'))).toBe(e.fim);
    expect((await banco.meta('ultima_publicacao'))).toBeNull();
  });
  it('falha de conexão mantém o conteúdo e não conta como sucesso', async () => {
    const { d, banco, site, g } = await montar();
    const a = await executarVerificacao(d, 'manual');
    site.cai = true;
    const e = await executarVerificacao(d, 'manual');
    expect(e.resultado).toBe('falhou');
    expect((await banco.meta('ultima_tentativa'))).toBe(e.inicio);
    expect((await banco.meta('ultimo_sucesso'))).toBe(a.fim);
    expect((await banco.guia(g.id))).toEqual(g);
  });
  it('mudança com dúvida de segurança suspende o guia e nada é publicado', async () => {
    const { d, banco, site, g } = await montar('audio-ausente', { curar: async () => curadoria({ duvida_seguranca: true }), revisar: async () => revisao() });
    await executarVerificacao(d, 'manual');
    site.corpo = NOVO;
    const e = await executarVerificacao(d, 'manual');
    expect(e.resultado).toBe('com_novidades');
    expect((await banco.guia(g.id))).toMatchObject({ versao: g.versao, revisao: { situacao: 'suspenso' } });
    const [p] = await banco.propostas();
    expect(p).toMatchObject({ situacao: 'pendente', exigeHumano: true });
    await decidir(banco, p!.id, 'aprovar', 'Conferi na fonte e continua válido');
    expect((await banco.guia(g.id))!.revisao.situacao).toBe('aprovado');
  });
});

describe('publicação', () => {
  const alt = (g: Guia, i: number) => ({ caminho: `passos.${g.passos[i]!.id}.porque`, antes: g.passos[i]!.porque, depois: 'Explicação atualizada com o nome novo do menu.' });
  it('sem IA, a mudança vira proposta pendente', async () => {
    const { d, banco, site, g } = await montar();
    await executarVerificacao(d, 'manual'); site.corpo = NOVO; await executarVerificacao(d, 'manual');
    expect((await banco.propostas())[0]).toMatchObject({ situacao: 'pendente', exigeHumano: true });
    expect((await banco.guia(g.id))!.versao).toBe(g.versao);
  });
  it('risco baixo com revisor de acordo publica nova versão, que pode ser restaurada', async () => {
    const base = guia('audio-ausente');
    const i = base.passos.findIndex((p) => p.risco === 'baixo' && !p.alerta && !p.comando);
    const { d, banco, site, g } = await montar('audio-ausente', { curar: async (x) => curadoria({ alteracoes: [alt(x, i)] }), revisar: async () => revisao() });
    await executarVerificacao(d, 'manual'); site.corpo = NOVO; await executarVerificacao(d, 'manual');
    expect((await banco.propostas())[0]!.pareceres.map((p) => p.decisao)).toEqual(['aprovada', 'aprovada']);
    expect((await banco.guia(g.id))!.passos[i]!.porque).toContain('atualizada');
    await restaurar(banco, g.id, g.versao);
    expect((await banco.guia(g.id))!.passos[i]!.porque).toBe(g.passos[i]!.porque);
    expect((await banco.versoes(g.id)).length).toBe(3);
  });
  it('guia que mexe com dados espera uma pessoa mesmo com a IA aprovando', async () => {
    const { d, banco, site, g } = await montar('trocar-sistema', { curar: async (x) => curadoria({ alteracoes: [alt(x, 0)] }), revisar: async () => revisao() });
    await executarVerificacao(d, 'manual'); site.corpo = NOVO; await executarVerificacao(d, 'manual');
    expect((await banco.propostas())[0]).toMatchObject({ situacao: 'pendente', risco: 'alto', exigeHumano: true });
    expect((await banco.guia(g.id))!.versao).toBe(g.versao);
  });
  it('se a análise falhar, a mudança reaparece na próxima vez', async () => {
    let cai = true;
    const { d, banco, site } = await montar('audio-ausente', { curar: async () => { if (cai) throw new Error('IA fora do ar'); return curadoria(); }, revisar: async () => revisao({ decisao: 'pendente' }) });
    await executarVerificacao(d, 'manual'); site.corpo = NOVO;
    expect((await executarVerificacao(d, 'manual')).resultado).toBe('parcial');
    cai = false;
    await executarVerificacao(d, 'manual');
    expect((await banco.propostas())).toHaveLength(1);
  });
  it('link quebrado só vira proposta na segunda vez', async () => {
    const { d, banco, site } = await montar();
    site.status = 404;
    await executarVerificacao(d, 'manual'); expect((await banco.propostas())).toHaveLength(0);
    await executarVerificacao(d, 'manual'); expect((await banco.propostas())[0]!.tipo).toBe('link_quebrado');
  });
});

describe('agenda e robots', () => {
  it('roda às 6h da Bahia, uma vez por dia, e recupera o atraso', async () => {
    const { d, cfg } = await montar();
    expect(await deveRodar(d, cfg, new Date('2030-01-10T08:59:00Z'))).toBeNull();
    expect(await deveRodar(d, cfg, new Date('2030-01-10T09:00:00Z'))).toBe('agendada:2030-01-10:1');
    expect(await deveRodar(d, cfg, new Date('2030-01-10T20:00:00Z'))).toBe('agendada:2030-01-10:1');
    const e = await executarVerificacao(d, 'agendada');
    expect(await deveRodar(d, { ...cfg, horario: '00:00' }, new Date(e.fim!))).toBeNull();
  });
  it('respeita o robots.txt', () => {
    const r = regrasRobots('User-agent: X\nDisallow: /\n\nUser-agent: *\nDisallow: /privado\nAllow: /privado/ok');
    expect([bloqueado(r, '/a'), bloqueado(r, '/privado/x'), bloqueado(r, '/privado/ok')]).toEqual([false, true, false]);
  });
});
