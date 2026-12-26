/** Busca e atualização do acervo com páginas ARTIFICIAIS. Nenhum fabricante real. A coleta real está em docs/ACEITE.md. */
import { describe, expect, it } from 'vitest';
import { buscar, reindexar, restaurarDocumento } from '../servidor/acervo';
import { cobertura } from '../servidor/agendador';
import { executarVerificacao, naoEhConteudo, type Deps } from '../servidor/atualizador';
import { ambiente } from './apoio';

const eq = (p: object = {}) => ({ fabricante: null, modelo: null, sistema: null, versao: null, ...p });
const NOTA = '# Nota de teste\n\nDepois da atualização, a tela zebrada ZX-9981 aparece ao suspender. Desative o modo Orvalho nas opções de energia.\n' + 'Texto fixo da nota artificial. '.repeat(12);
async function cenario() {
  const { banco, cfg } = await ambiente();
  const paginas = new Map<string, Response | string | 'cai'>();
  const cadastrar = (id: string, extra: object = {}) => banco.cadastrarFonte({ id, url: `https://exemplo.test/${id}.md`, pagina: `https://exemplo.test/${id}`, titulo: `Documento ${id}`, responsavel: 'Fabricante de teste', leitor: 'markdown', autoridade: 'oficial', idioma: 'pt', licenca: 'CC-BY-4.0', assuntos: ['vídeo'], escopo: {}, ...extra }, true);
  const d: Deps = { banco, ia: null, pausaMs: 0, buscar: async (u) => {
    const p = paginas.get(/([\w-]+)\.md$/.exec(u)?.[1] ?? '');
    if (p === 'cai') throw new Error('sem conexão');
    return p instanceof Response ? p.clone() : new Response(p ?? '', { status: p ? 200 : 404, headers: { 'content-type': 'text/plain' } });
  } };
  return { banco, cfg, d, paginas, cadastrar };
}

describe('atualização muda a busca, só na versão certa', () => {
  it('código com zeros à esquerda acha o documento que o escreve curto', async () => {
    const { banco, d, paginas, cadastrar } = await cenario();
    await cadastrar('curto'); paginas.set('curto', '# Parada 0x7E\n\n' + 'Texto sobre a parada artificial 0x7E. '.repeat(12));
    await executarVerificacao(d, 'manual');
    expect((await buscar(banco, 'apareceu 0x0000007E', eq()))[0]?.url).toBe('https://exemplo.test/curto');
    expect((await buscar(banco, '0x00000070', eq()))).toEqual([]);
  });
  it('antes nada; depois a versão B recebe, a A não, e sem versão o sistema pede; retirada, some', async () => {
    const { banco, d, paginas, cadastrar } = await cenario();
    const pergunta = 'tela zebrada ZX-9981 depois de suspender';
    expect(await buscar(banco, pergunta, eq())).toEqual([]);
    await cadastrar('nota', { escopo: { sistema: 'windows', versoes: ['11 24H2'] } }); paginas.set('nota', NOTA);
    expect((await executarVerificacao(d, 'manual')).verificadas).toBe(1);
    const b = await buscar(banco, pergunta, eq({ sistema: 'Windows', versao: '11 24H2' }));
    expect(b[0]).toMatchObject({ compat: 'sim', url: 'https://exemplo.test/nota' }); expect(b[0]!.texto).toContain('Orvalho');
    expect(await buscar(banco, pergunta, eq({ sistema: 'Windows', versao: '11 23H2' }))).toEqual([]);
    expect((await buscar(banco, pergunta, eq({ sistema: 'Windows' })))[0]).toMatchObject({ compat: 'falta', falta: 'versao' });
    await banco.c.q("UPDATE fontes SET suspensa=true WHERE id='nota'");
    expect(await buscar(banco, pergunta, eq({ sistema: 'Windows', versao: '11 24H2' }))).toEqual([]);
  });
  it('documento alterado troca a orientação, suspende a ficha sem base, e volta com a versão anterior', async () => {
    const { banco, d, paginas, cadastrar } = await cenario();
    await cadastrar('nota'); paginas.set('nota', NOTA); await executarVerificacao(d, 'manual');
    await banco.publicarFicha({ id: 'f1', fonte: 'nota', secao: '', citacao: 'Desative o modo Orvalho nas opções de energia', area: 'software', conceitos: [], codigos: ['ZX-9981'], titulo: 'Modo Orvalho', pergunta: '?', escopo: {}, aplica_se: [], nao_aplica_se: [], a_favor: [], contra: [], proximo_teste: '', resultados: [], risco: 'baixo', alternativa: '', parar_se: '', reconhecido_por: 'teste' }, 'revisado', 'teste', 'teste');
    expect((await buscar(banco, 'ZX-9981', eq())).map((a) => a.ref)).toContain('f1');
    paginas.set('nota', NOTA.replace('Desative o modo Orvalho nas opções de energia', 'Não desative o modo Orvalho; instale a correção 77'));
    const e = await executarVerificacao(d, 'manual');
    expect(e.mudancas).toBe(1);
    const l = await buscar(banco, 'ZX-9981', eq());
    expect(l.map((a) => a.ref)).not.toContain('f1'); expect(l[0]!.texto).toContain('correção 77');
    expect((await banco.mudancas())[0]).toMatchObject({ tipo: 'alterado', versao: 2, impacto: ['Modo Orvalho: suspensa até nova revisão'] });
    expect(await restaurarDocumento(banco, 'nota', 1)).toBe(3);
    expect(await reindexar(banco)).toBe(1);
    expect((await buscar(banco, 'ZX-9981', eq()))[0]!.texto).toContain('Desative o modo Orvalho');
  });
});

describe('honestidade da rotina', () => {
  it('parcial, bloqueio com status 200, queda e cobertura', async () => {
    const { banco, cfg, d, paginas, cadastrar } = await cenario();
    for (const id of ['boa', 'bloqueio', 'queda', 'sumiu']) await cadastrar(id);
    paginas.set('boa', NOTA); paginas.set('queda', 'cai'); paginas.set('bloqueio', 'Access denied. Verify you are human to continue. ' + 'x '.repeat(120));
    const e = await executarVerificacao(d, 'manual');
    expect(e).toMatchObject({ resultado: 'parcial', verificadas: 1 });
    expect(await banco.meta('ultimo_sucesso')).toBeNull();
    const f = Object.fromEntries((await banco.fontes()).map((x) => [x.id, x]));
    expect([f.boa!.situacao, f.bloqueio!.situacao, f.queda!.situacao, f.sumiu!.situacao]).toEqual(['verificado', 'manual', 'falhou', 'quebrado']);
    expect(f.queda).toMatchObject({ motivo: 'sem conexão', ultimaLeitura: null }); expect(f.queda!.proximaTentativa! > f.queda!.ultimaTentativa!).toBe(true);
    expect(await cobertura({ banco, ia: null })).toEqual([expect.objectContaining({ assunto: 'vídeo', estado: 'parcial', lidas: 1, total: 4 })]);
    expect(cfg.horario).toBe('06:00');
  });
  it('rodar duas vezes não duplica documento, trecho nem mudança, e a mesma chave agendada roda uma vez', async () => {
    const { banco, d, paginas, cadastrar } = await cenario();
    await cadastrar('nota'); paginas.set('nota', NOTA);
    const conta = async () => (await banco.c.q('SELECT (SELECT count(*) FROM documentos)::int d, (SELECT count(*) FROM trechos)::int t, (SELECT count(*) FROM mudancas)::int m'))[0];
    await executarVerificacao(d, 'manual'); const a = await conta(); await executarVerificacao(d, 'manual'); expect(await conta()).toEqual(a);
    await executarVerificacao(d, 'agendada', 'agendada:2030-01-01:1');
    await expect(executarVerificacao(d, 'agendada', 'agendada:2030-01-01:1')).rejects.toThrow('já');
  });
  it('índice oficial revela documento novo, que espera liberação', async () => {
    const { banco, d, paginas } = await cenario();
    const item = (n: string) => ({ name: `${n}.md`, type: 'file', download_url: `https://exemplo.test/${n}.md` });
    let lista = [item('velho')];
    const base = d.buscar!;
    d.buscar = async (u, i) => (u.startsWith('https://api.github.com/repos') ? Response.json(lista) : base(u, i));
    await banco.cadastrarFonte({ id: 'indice', url: 'https://api.github.com/repos/x/y/contents/docs', pagina: 'https://github.com/x/y', titulo: 'Índice', responsavel: 'X', leitor: 'indice_github', autoridade: 'oficial', idioma: 'en', licenca: 'MIT', assuntos: [], escopo: {} }, true);
    paginas.set('novo', NOTA);
    await executarVerificacao(d, 'manual'); lista = [item('velho'), item('novo')]; await executarVerificacao(d, 'manual');
    expect((await banco.mudancas()).map((m) => [m.tipo, m.fonte])).toEqual(expect.arrayContaining([['descoberto', 'novo']]));
    expect(await buscar(banco, 'ZX-9981', eq())).toEqual([]);
  });
  it.each([['Sign in to continue. Enter your password ' + '. '.repeat(120), 'login'], ['Page not found ' + 'menu '.repeat(60), 'erro'], ['curta', 'navegador']])('descarta página que não é conteúdo', (t, m) => expect(naoEhConteudo(t)).toContain(m));
});
