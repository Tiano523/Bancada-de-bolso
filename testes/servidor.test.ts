import { describe, expect, it } from 'vitest';
import { criarConta } from '../servidor/contas';
import { criarApp } from '../servidor/rotas';
import { ErroIa, montarPesquisa, type Ia } from '../servidor/ia';
import { ambiente } from './apoio';

const img = 'data:image/jpeg;base64,AAAA';
async function app(ia: Partial<Ia> | null) {
  const { banco, cfg } = await ambiente();
  await banco.semear('conteudo/guias');
  const { token } = await criarConta(banco.c, 'ana', 'senha-de-teste');
  const a = criarApp({ banco, ia: ia as Ia | null }, cfg);
  return (rota: string, corpo?: unknown, codigo = token) => a.request(rota, { method: corpo ? 'POST' : 'GET', body: corpo ? JSON.stringify(corpo) : undefined, headers: { authorization: `Bearer ${codigo}`, 'content-type': 'application/json' } });
}
const leitura = { qualidade: 'insuficiente', motivo: 'Foto escura', visivel: [], interpretacao: [], textos: [], fatos: [{ chave: 'entrada_monitor', valor: 'hdmi2' }], comparacao: null, foto_melhor: 'Aproxime e ligue a luz' };

describe('servidor', () => {
  it('exige uma conta', async () => { expect((await (await app(null))('/api/guias', undefined, 'errado')).status).toBe(401); });
  it('sem IA configurada responde com orientação, e os guias seguem disponíveis', async () => {
    const p = await app(null);
    const r = await p('/api/ia/interpretar', { texto: 'sem sinal', guiaId: null, fatos: {} });
    expect(r.status).toBe(503); expect((await r.json()).erro).toContain('siga pelo guia');
    expect((await (await p('/api/guias')).json()).guias).toHaveLength(12);
  });
  it('foto escura: nenhum fato é aceito', async () => {
    const r = await (await app({ lerFotos: async () => leitura as never }))('/api/ia/fotos', { imagens: [img], guiaId: 'tela-nao-liga', fatos: {}, momento: 'antes' });
    expect(await r.json()).toMatchObject({ qualidade: 'insuficiente', fatos: [] });
  });
  it('fatos fora do vocabulário são descartados', async () => {
    const r = await (await app({ interpretar: async () => ({ guia: 'tela-nao-liga', fatos: [{ chave: 'entrada_monitor', valor: 'hdmi2' }, { chave: 'inventado', valor: 'x' }, { chave: 'painel', valor: 'inexistente' }] }) as never }))('/api/ia/interpretar', { texto: 'monitor em hdmi 2', guiaId: null, fatos: {} });
    expect((await r.json()).fatosAceitos).toEqual({ entrada_monitor: 'hdmi2' });
  });
  it('limite de uso vira 429', async () => {
    const r = await (await app({ pesquisar: async () => { throw new ErroIa('limite', 'Limite diário atingido.'); } }))('/api/ia/pesquisar', { pergunta: 'luz DRAM', contexto: {} });
    expect(r.status).toBe(429);
  });
  it('a pesquisa oculta dados pessoais antes de sair', async () => {
    let visto = '';
    await (await app({ pesquisar: async (q) => { visto = q; return { texto: '', links: [], semFonte: true }; } }))('/api/ia/pesquisar', { pergunta: 'erro no pc, meu e-mail é eu@exemplo.com', contexto: {} });
    expect(visto).not.toContain('eu@exemplo.com');
  });
  it('endereço não citado pela busca é retirado', () => {
    const r = montarPesquisa([
      { type: 'web_search_tool_result', content: [{ type: 'web_search_result', url: 'https://support.microsoft.com/a', title: 'A', page_age: null, encrypted_content: '' }] },
      { type: 'text', text: 'Veja https://inventado.test/x para detalhes.', citations: [{ type: 'web_search_result_location', url: 'https://support.microsoft.com/a', title: 'A', cited_text: '', encrypted_index: '' }] },
    ] as never);
    expect(r.texto).not.toContain('inventado.test');
    expect(r.links).toEqual([expect.objectContaining({ url: 'https://support.microsoft.com/a', tipo: 'oficial', data: null })]);
  });
});
