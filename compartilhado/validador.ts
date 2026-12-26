import { referencias } from './condicao';
import { calcular } from './motor';
import type { Evento, Guia } from './tipos';

/** Confere a estrutura de um guia e percorre seus caminhos. Lista vazia = válido. */
export function validarGuia(g: Guia, outros: string[] = []): string[] {
  const e: string[] = [];
  const passos = new Set(g.passos.map((p) => p.id));
  const fontes = new Set(g.fontes.map((f) => f.id));
  const cond = (c: string | undefined, onde: string) => {
    try {
      for (const { chave, valores } of referencias(c)) {
        if (chave.startsWith('p.')) {
          const p = g.passos.find((x) => x.id === chave.slice(2));
          if (!p) e.push(`${onde}: passo "${chave}" não existe`);
          else for (const v of valores) if (!['nao_sei', 'sem_ferramenta', 'texto'].includes(v) && !p.respostas.some((r) => r.id === v)) e.push(`${onde}: "${chave}" não tem resposta "${v}"`);
          continue;
        }
        const def = g.fatos[chave];
        if (!def) { e.push(`${onde}: fato "${chave}" fora do vocabulário`); continue; }
        if (Object.keys(def.valores).length) for (const v of valores) if (!def.valores[v]) e.push(`${onde}: "${chave}" não aceita "${v}"`);
      }
    } catch (x) { e.push(`${onde}: ${(x as Error).message}`); }
  };
  const fatos = (f: Record<string, string>, onde: string) => cond(Object.entries(f).map(([k, v]) => `${k}=${v}`).join('&'), onde);

  if (passos.size !== g.passos.length) e.push('há passos com id repetido');
  if (!g.fontes.length) e.push('guia sem fontes');
  for (const f of g.fontes) {
    if (!/^https:\/\//.test(f.url)) e.push(`fonte ${f.id}: use https`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.consultadoEm)) e.push(`fonte ${f.id}: data de consulta inválida`);
  }
  if (g.enquanto) cond(g.enquanto, 'enquanto');
  g.extratores.forEach((x, i) => {
    try { new RegExp(x.padrao); } catch { e.push(`extrator ${i}: expressão inválida`); }
    if (/[À-ÿ]|[A-Z]/.test(x.padrao.replace(/\\[A-Z]/g, ''))) e.push(`extrator ${i}: use minúsculas sem acento`);
    fatos(x.fatos, `extrator ${i}`);
  });
  for (const h of g.hipoteses) {
    [...h.aFavor, ...h.contra].forEach((v) => cond(v.se, `hipótese ${h.id}`));
    [h.descartada, h.provavel, h.confirmada].forEach((c) => cond(c, `hipótese ${h.id}`));
  }
  for (const p of g.passos) {
    const o = `passo ${p.id}`;
    cond(p.quando, o);
    p.respostas.forEach((r) => fatos(r.fatos, `${o}/${r.id}`));
    p.fontes.forEach((f) => { if (!fontes.has(f)) e.push(`${o}: fonte "${f}" não existe`); });
    if (!p.fontes.length && (p.tipo === 'teste' || p.tipo === 'acao')) e.push(`${o}: teste ou ação sem fonte`);
    p.exige?.forEach((x) => { cond(x.se, o); if (!passos.has(x.passo)) e.push(`${o}: exigência aponta para "${x.passo}"`); });
    if (p.irreversivel && (!p.exige?.length || !p.impacto || !p.recuperacao)) e.push(`${o}: irreversível precisa de exigências, impacto e recuperação`);
    if (p.irreversivel && p.risco !== 'alto') e.push(`${o}: irreversível precisa de risco alto`);
    if (p.campoLivre && !g.fatos[p.campoLivre.fato]) e.push(`${o}: campo livre sem fato`);
    if (!p.respostas.length && !p.campoLivre) e.push(`${o}: sem respostas`);
    for (const m of `${p.titulo} ${p.instrucao}`.matchAll(/\{(\w+)\}/g)) if (!g.fatos[m[1]!]) e.push(`${o}: {${m[1]}} não é fato`);
  }
  for (const d of g.desfechos) {
    cond(d.quando, `desfecho ${d.id}`);
    if (d.causa && !g.hipoteses.some((h) => h.id === d.causa)) e.push(`desfecho ${d.id}: causa inexistente`);
    if (d.seguirPara && outros.length && !outros.includes(d.seguirPara)) e.push(`desfecho ${d.id}: guia "${d.seguirPara}" não existe`);
    if (['confirmada', 'resolvido_incerto', 'concluida'].includes(d.situacao) && d.situacao !== 'confirmada' && !d.quando.includes('verificacao_final=ok')) e.push(`desfecho ${d.id}: exige verificacao_final=ok`);
  }
  if (e.length) return e;
  return percorrer(g).problemas;
}

/**
 * Explora o guia guardando os percursos que chegaram a algo novo e continuando a partir deles.
 * Confere que todo passo e todo desfecho é alcançável e que nada entra em repetição.
 */
export function percorrer(g: Guia, rodadas = 30000) {
  const problemas = new Set<string>();
  const usados = new Set<string>();
  const finais = new Set<string>();
  const vistos = new Set<string>();
  const acervo: Evento[][] = [[]];
  let semente = 7;
  const sorteio = (n: number) => (semente = (semente * 48271) % 2147483647) % n;
  for (let i = 0; i < rodadas; i++) {
    // Depois de alcançar tudo, mais algumas rodadas procuram só repetição.
    if (i > 1500 && usados.size === g.passos.length && g.desfechos.every((d) => finais.has(d.id))) break;
    const base = acervo[Math.max(sorteio(acervo.length), sorteio(acervo.length))]!;
    const evs = base.slice(0, sorteio(2) ? base.length - sorteio(Math.min(4, base.length + 1)) : sorteio(base.length + 1));
    // Às vezes corrige uma resposta antiga, como a pessoa pode fazer.
    if (evs.length && sorteio(5) === 0) {
      const k = sorteio(evs.length), ev = evs[k]!;
      const p = ev.tipo === 'resposta' ? g.passos.find((x) => x.id === ev.passoId) : undefined;
      if (ev.tipo === 'resposta' && p?.respostas.length) evs[k] = { ...ev, respostaId: p.respostas[sorteio(p.respostas.length)]!.id };
    }
    let novo = false;
    const marca = (x: string) => { if (!vistos.has(x)) { vistos.add(x); novo = true; } };
    for (;;) {
      const { proximo } = calcular(g, evs);
      if (proximo.tipo === 'desfecho') { finais.add(proximo.desfecho.id); marca(`fim:${proximo.desfecho.id}`); break; }
      if (proximo.tipo === 'sem_evidencia') { finais.add('sem_evidencia'); break; }
      if (proximo.tipo === 'bloqueio') { finais.add('bloqueio'); marca(`bloq:${proximo.passo.id}:${proximo.faltas.map((x) => x.passo)}`); break; }
      if (evs.length > g.passos.length) { problemas.add('o guia entra em repetição'); break; }
      const p = proximo.passo;
      usados.add(p.id);
      const ids = [...p.respostas.map((r) => r.id), ...(p.respostas.length ? [] : ['texto']), 'nao_sei', ...(p.semFerramenta ? ['sem_ferramenta'] : [])];
      const r = ids[sorteio(ids.length)]!;
      marca(`${evs.slice(-1).map((x) => (x.tipo === 'resposta' ? `${x.passoId}:${x.respostaId}` : ''))}>${p.id}:${r}`);
      evs.push({ id: `${evs.length}`, em: '', tipo: 'resposta', passoId: p.id, respostaId: r, texto: r === 'texto' ? 'exemplo' : undefined });
    }
    if (novo) acervo.push(evs);
  }
  for (const p of g.passos) if (!usados.has(p.id)) problemas.add(`passo "${p.id}" nunca foi alcançado`);
  for (const d of g.desfechos) if (!finais.has(d.id)) problemas.add(`desfecho "${d.id}" nunca foi alcançado`);
  return { problemas: [...problemas], usados, finais };
}
