import { avaliar, referencias } from './condicao';
import type { Desfecho, Evento, Fatos, Guia, Hipotese, Passo } from './tipos';

export type SituacaoHipotese = 'suspeita' | 'provavel' | 'confirmada' | 'descartada';
export interface HipoteseVista {
  id: string; titulo: string; situacao: SituacaoHipotese; aFavor: string[]; contra: string[];
}
export type Proximo =
  | { tipo: 'passo'; passo: Passo }
  | { tipo: 'bloqueio'; passo: Passo; faltas: { falta: string; passo: string }[] }
  | { tipo: 'desfecho'; desfecho: Desfecho }
  | { tipo: 'sem_evidencia' };

export interface Estado {
  fatos: Fatos;
  /** De onde veio cada fato (id do evento). */
  origem: Record<string, string>;
  hipoteses: HipoteseVista[];
  proximo: Proximo;
  respondidos: string[];
  /** Respostas que perderam o sentido depois de uma correção. Continuam no histórico. */
  desconsiderados: string[];
}

export const RESPOSTAS_GERAIS = ['nao_sei', 'sem_ferramenta'] as const;

/** Reprocessa os eventos do zero. Por isso corrigir uma resposta antiga refaz todo o caminho. */
export function calcular(guia: Guia, eventos: Evento[]): Estado {
  const fatos: Fatos = {};
  const origem: Record<string, string> = {};
  const respondidos: string[] = [];
  const desconsiderados: string[] = [];
  const livres = new Set(guia.passos.flatMap((p) => p.campoLivre?.fato ?? []));
  const corrigidos = new Map(eventos.map((e) => [e.id, e.invalida ?? []]));
  const depende = (p: Passo, k: string) => referencias(p.quando).some((r) => r.chave === k);
  const grava = (novos: Fatos, id: string) => {
    for (const [k, v] of Object.entries(novos)) {
      // Mudou o disco (ou outro alvo digitado)? O que foi confirmado sobre o anterior deixa de valer.
      if (livres.has(k) && fatos[k] !== undefined && fatos[k] !== v) for (const p of guia.passos.filter((x) => depende(x, k))) esquecer(p);
      fatos[k] = v; origem[k] = id;
    }
  };
  const esquecer = (p: Passo) => {
    const i = respondidos.indexOf(p.id);
    if (i < 0) return;
    respondidos.splice(i, 1);
    const ev = origem[`p.${p.id}`]!;
    desconsiderados.push(ev);
    for (const k of Object.keys(fatos)) if (origem[k] === ev) { delete fatos[k]; delete origem[k]; }
  };

  for (const ev of eventos) {
    if (ev.tipo === 'fatos') { grava(ev.fatos, ev.id); continue; }
    const passo = guia.passos.find((p) => p.id === ev.passoId);
    if (!passo || !liberado(guia, passo, fatos) || faltas(passo, fatos).length
      || [...livres].some((k) => depende(passo, k) && corrigidos.get(origem[k] ?? '')?.includes(ev.id))) {
      desconsiderados.push(ev.id);
      continue;
    }
    const geral = (RESPOSTAS_GERAIS as readonly string[]).includes(ev.respostaId);
    const resp = passo.respostas.find((r) => r.id === ev.respostaId);
    if (!geral && !resp && !(passo.campoLivre && ev.respostaId === 'texto')) {
      desconsiderados.push(ev.id);
      continue;
    }
    esquecer(passo);
    respondidos.push(passo.id);
    grava({ [`p.${passo.id}`]: ev.respostaId }, ev.id);
    if (resp) grava(resp.fatos, ev.id);
    if (passo.campoLivre && ev.texto?.trim()) grava({ [passo.campoLivre.fato]: ev.texto.trim() }, ev.id);
  }

  return {
    fatos, origem, respondidos, desconsiderados,
    hipoteses: verHipoteses(guia, fatos),
    proximo: decidir(guia, fatos, respondidos),
  };
}

function liberado(guia: Guia, p: Passo, f: Fatos): boolean {
  if (p.tipo !== 'verificacao' && !avaliar(guia.enquanto, f)) return false;
  return avaliar(p.quando, f);
}

function faltas(p: Passo, f: Fatos) {
  return (p.exige ?? []).filter((e) => !avaliar(e.se, f)).map(({ falta, passo }) => ({ falta, passo }));
}

/** O relato ou a foto já respondeu este passo? Então não pergunte de novo. */
export function jaSabido(p: Passo, f: Fatos): boolean {
  if (p.irreversivel) return false;
  if (p.campoLivre && f[p.campoLivre.fato] !== undefined) return true;
  return p.respostas.some((r) => {
    const pares = Object.entries(r.fatos);
    return pares.length > 0 && pares.every(([k, v]) => f[k] === v);
  });
}

/** Uma etapa destrutiva depende da resposta a este passo? Então o relato sozinho não basta: a pessoa confirma. */
const confirmaPessoa = (g: Guia, p: Passo) => g.passos.some((x) => x.exige?.some((e) => referencias(e.se).some((r) => r.chave === `p.${p.id}`)));

/** Qual passo abrir para resolver uma falta? Se ele ainda depende de outro, devolve o outro. */
export function passoQueResolve(g: Guia, id: string, f: Fatos, vistos: string[] = []): Passo | null {
  const p = g.passos.find((x) => x.id === id);
  if (!p || vistos.includes(id)) return null;
  if (liberado(g, p, f)) return p;
  for (const { chave } of referencias(p.quando)) {
    const antes = g.passos.find((x) => x.campoLivre?.fato === chave || x.respostas.some((r) => r.fatos[chave] !== undefined));
    const r = antes && passoQueResolve(g, antes.id, f, [...vistos, id]);
    if (r) return r;
  }
  return null;
}

function decidir(guia: Guia, f: Fatos, respondidos: string[]): Proximo {
  const desfecho = guia.desfechos.find((d) => avaliar(d.quando, f));
  if (desfecho) return { tipo: 'desfecho', desfecho };
  for (const passo of guia.passos) {
    if (respondidos.includes(passo.id) || !liberado(guia, passo, f) || (jaSabido(passo, f) && !confirmaPessoa(guia, passo))) continue;
    const pend = faltas(passo, f);
    return pend.length ? { tipo: 'bloqueio', passo, faltas: pend } : { tipo: 'passo', passo };
  }
  return { tipo: 'sem_evidencia' };
}

function verHipoteses(guia: Guia, f: Fatos): HipoteseVista[] {
  const nota = (h: Hipotese) =>
    h.peso + 2 * h.aFavor.filter((e) => avaliar(e.se, f)).length - 2 * h.contra.filter((e) => avaliar(e.se, f)).length;
  const situacao = (h: Hipotese): SituacaoHipotese =>
    h.confirmada && avaliar(h.confirmada, f) ? 'confirmada'
      : h.descartada && avaliar(h.descartada, f) ? 'descartada'
        : h.provavel && avaliar(h.provavel, f) ? 'provavel' : 'suspeita';
  const ordem: Record<SituacaoHipotese, number> = { confirmada: 0, provavel: 1, suspeita: 2, descartada: 3 };
  return guia.hipoteses
    .map((h) => ({ h, s: situacao(h), n: nota(h) }))
    .sort((a, b) => ordem[a.s] - ordem[b.s] || b.n - a.n)
    .map(({ h, s }) => ({
      id: h.id, titulo: h.titulo, situacao: s,
      aFavor: h.aFavor.filter((e) => avaliar(e.se, f)).map((e) => e.texto),
      contra: h.contra.filter((e) => avaliar(e.se, f)).map((e) => e.texto),
    }));
}

/** Até três hipóteses vivas para a tela. */
export const principais = (e: Estado) => e.hipoteses.filter((h) => h.situacao !== 'descartada').slice(0, 3);

/** Fatos novos que contradizem o que já está registrado. A tela pergunta antes de aceitar. */
export function contradicoes(e: Estado, novos: Fatos) {
  return Object.entries(novos)
    .filter(([k, v]) => e.fatos[k] !== undefined && e.fatos[k] !== v)
    .map(([chave, novo]) => ({ chave, antes: e.fatos[chave]!, novo }));
}

/** Troca a resposta de um evento, guardando a anterior. Os passos seguintes são recalculados. */
export function corrigir(eventos: Evento[], eventoId: string, mudar: { respostaId?: string; texto?: string; fatos?: Fatos; evidencia?: string }): Evento[] {
  const depois = eventos.slice(eventos.findIndex((e) => e.id === eventoId) + 1).map((e) => e.id);
  return eventos.map((ev) => {
    if (ev.id !== eventoId) return ev;
    const mudou = mudar.fatos !== undefined || (mudar.texto !== undefined && ev.tipo === 'resposta' && mudar.texto.trim() !== ev.texto?.trim());
    const invalida = mudou ? [...new Set([...(ev.invalida ?? []), ...depois])] : ev.invalida;
    if (ev.tipo === 'resposta') {
      return { ...ev, invalida, respostaId: mudar.respostaId ?? ev.respostaId, texto: mudar.texto ?? ev.texto, corrigido: [...(ev.corrigido ?? []), ev.respostaId] };
    }
    return { ...ev, invalida, fatos: mudar.fatos ?? ev.fatos, evidencia: mudar.evidencia ?? ev.evidencia, corrigido: [...(ev.corrigido ?? []), ev.evidencia] };
  });
}

export const rotuloValor = (g: Guia, chave: string, valor: string) => g.fatos[chave]?.valores[valor] ?? valor;

/** Troca {fato} no texto do guia pelo rótulo do valor conhecido. */
export function preencher(g: Guia, texto: string, f: Fatos): string {
  return texto.replace(/\{(\w+)\}/g, (_, k: string) => (f[k] === undefined ? '…' : rotuloValor(g, k, f[k]!)));
}

/** Descarta chaves e valores fora do vocabulário do guia (usado na saída da IA). */
export function filtrarFatos(g: Guia, pares: { chave: string; valor: string }[]): Fatos {
  const out: Fatos = {};
  for (const { chave, valor } of pares) {
    const def = g.fatos[chave];
    if (!def) continue;
    if (Object.keys(def.valores).length === 0 ? valor.trim() : def.valores[valor] !== undefined) out[chave] = valor.trim();
  }
  return out;
}
