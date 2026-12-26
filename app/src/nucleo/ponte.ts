/** Ligação com a IA. O app fala com esta interface e não sabe quem responde. */
import type { z } from 'zod';
import type { Interpretacao } from '../../../compartilhado/ia';
import type { EstadoBase, Fatos, Guia, LeituraFoto, Proposta, RespostaPesquisa, CasoTreino, Execucao } from '../../../compartilhado/tipos';

export type Momento = 'antes' | 'depois' | 'indefinido';
export interface EstadoServidor {
  ia: boolean; modelo: string; transcricao: boolean; transcricaoDestino: string | null;
  uso: { hoje: { chamadas: number; usd: number }; mes: { chamadas: number; usd: number }; limiteDia: number; limiteMes: number; chamadasDia: number };
  base: EstadoBase;
}
export interface PonteIa {
  /** Para onde os dados vão, em palavras da pessoa. */
  destino: string;
  interpretar(guias: Guia[], texto: string, atual: Guia | null, fatos: Fatos): Promise<Interpretacao & { fatosAceitos: Fatos }>;
  lerFotos(imagens: Blob[], g: Guia | null, fatos: Fatos, momento: Momento): Promise<LeituraFoto>;
  pesquisar(pergunta: string, contexto: { sistema: string; modelo: string; codigo: string; guia: string }): Promise<RespostaPesquisa>;
}

export const DEMO = import.meta.env.VITE_DEMO === '1';
const CHAVE = 'bancada-codigo';
export const lerCodigo = () => { try { return localStorage.getItem(CHAVE) ?? ''; } catch { return ''; } };
export const gravarCodigo = (c: string) => { try { localStorage.setItem(CHAVE, c.trim()); } catch { /* sem armazenamento */ } };

export class ErroPonte extends Error { constructor(msg: string, public codigo: string) { super(msg); } }

async function pedir<T>(metodo: string, rota: string, corpo?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api${rota}`, {
      method: metodo, headers: { authorization: `Bearer ${lerCodigo()}`, ...(corpo && !(corpo instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
      body: corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo),
    });
  } catch { throw new ErroPonte('Sem conexão com o servidor. O atendimento continua pelos guias baixados.', 'rede'); }
  const j = await r.json().catch(() => null) as (T & { erro?: string; codigo?: string }) | null;
  if (!r.ok || !j) throw new ErroPonte(j?.erro ?? 'O servidor não respondeu como esperado.', j?.codigo ?? 'rede');
  return j;
}

export const api = {
  estado: () => pedir<EstadoServidor>('GET', '/estado'),
  guias: () => pedir<{ guias: Guia[]; treinos: CasoTreino[] }>('GET', '/guias'),
  versoes: (id: string) => pedir<{ versao: number; em: string; motivo: string; atual: number }[]>('GET', `/guias/${id}/versoes`),
  restaurar: (id: string, versao: number) => pedir<Guia>('POST', `/guias/${id}/restaurar`, { versao }),
  situacao: (id: string, acao: 'suspender' | 'liberar', motivo: string) => pedir('POST', `/guias/${id}/${acao}`, { motivo }),
  propostas: () => pedir<Proposta[]>('GET', '/propostas'),
  decidir: (id: string, decisao: 'aprovar' | 'rejeitar', justificativa: string) => pedir<Proposta>('POST', `/propostas/${id}/decidir`, { decisao, justificativa }),
  verificarAgora: () => pedir<Execucao>('POST', '/atualizacao/executar', {}),
  horario: (horario: string) => pedir('PUT', '/configuracao', { horario }),
  transcrever: (audio: Blob) => { const f = new FormData(); f.set('audio', audio, 'fala.webm'); return pedir<{ texto: string }>('POST', '/ia/transcrever', f); },
};

const paraDataUrl = (b: Blob) => new Promise<string>((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => erro(r.error); r.readAsDataURL(b); });

export const ponteServidor: PonteIa = {
  destino: 'o seu servidor e, dele, para a Anthropic (IA Claude)',
  interpretar: (_g, texto, atual, fatos) => pedir('POST', '/ia/interpretar', { texto, guiaId: atual?.id ?? null, fatos }),
  lerFotos: async (imagens, g, fatos, momento) => pedir('POST', '/ia/fotos', { imagens: await Promise.all(imagens.map(paraDataUrl)), guiaId: g?.id ?? null, fatos, momento }),
  pesquisar: (pergunta, contexto) => pedir('POST', '/ia/pesquisar', { pergunta, contexto }),
};

/* ---- Versão de demonstração publicada como página no Claude ---- */
interface Amostra {
  (entrada: string, o?: Record<string, unknown>): Promise<{ text: string; sources?: { url: string; title: string }[] }>;
  json(entrada: string, o?: Record<string, unknown>): Promise<unknown>;
  limits(): Promise<{ images?: unknown; webSearch?: unknown }>;
}
export interface Ditado {
  start(): Promise<void>; stop(): Promise<void>;
  onPartial(f: (e: { text: string }) => void): void; onFinal(f: (e: { text: string }) => void): void;
  onState(f: (e: { state: string; reason?: string }) => void): void;
}
export async function capacidade<T>(nome: string): Promise<T | null> {
  const c = (globalThis as { claude?: { use?: (n: string) => Promise<unknown> } }).claude;
  try { return ((await c?.use?.(nome)) as T | undefined) ?? null; } catch { return null; }
}

export async function ponteDemo(): Promise<PonteIa | null> {
  const s = await capacidade<Amostra>('sample');
  if (!s) return null;
  const [ia, { z }, { filtrarFatos }, { ocultarDados }, { classificarFonte }] = await Promise.all([import('../../../compartilhado/ia'), import('zod'), import('../../../compartilhado/motor'), import('../../../compartilhado/texto'), import('../../../compartilhado/fontes')]);
  const falha = (e: unknown): never => {
    const c = (e as { code?: string })?.code;
    throw new ErroPonte(c === 'not_granted' ? 'Você não autorizou o uso da IA. O atendimento continua pelos guias.' : c === 'rate_limited' ? 'O limite de uso da IA foi atingido por agora. Siga pelos guias.' : 'A IA não respondeu. Preencha à mão ou siga pelo guia.', c ?? 'erro');
  };
  const json = async <T extends z.ZodType>(e: T, pedido: string, o: Record<string, unknown> = {}): Promise<z.infer<T>> => {
    const v = await s.json(`${ia.REGRAS}\n\n${pedido}\n\nResponda só com um JSON neste formato:\n${JSON.stringify(z.toJSONSchema(e))}`, o).catch(falha);
    const r = e.safeParse(v);
    if (!r.success) throw new ErroPonte('A resposta da IA veio fora do formato. Tente de novo ou preencha à mão.', 'formato');
    return r.data;
  };
  return {
    destino: 'o Claude, usando a sua própria conta',
    async interpretar(guias, texto, atual, fatos) {
      const r = await json(ia.esquemaInterpretacao, ia.pedidoInterpretacao(guias, ocultarDados(texto), atual, fatos));
      const g = atual ?? guias.find((x) => x.id === r.guia) ?? null;
      return { ...r, guia: g?.id ?? null, fatosAceitos: g ? filtrarFatos(g, r.fatos) : {} };
    },
    async lerFotos(imagens, g, fatos, momento) {
      if (!(await s.limits()).images) throw new ErroPonte('A leitura de fotos não está disponível aqui. Preencha à mão.', 'indisponivel');
      const r = await json(ia.esquemaFoto, ia.pedidoFoto(g, fatos, momento, imagens.length), { images: imagens });
      return { ...r, fatos: g && r.qualidade !== 'insuficiente' ? r.fatos.filter((f) => filtrarFatos(g, [f])[f.chave] !== undefined) : [] };
    },
    async pesquisar(pergunta, contexto) {
      const busca = Boolean((await s.limits()).webSearch);
      if (!busca) throw new ErroPonte('A pesquisa na internet não está disponível aqui.', 'indisponivel');
      const c = Object.fromEntries(Object.entries(contexto).map(([k, v]) => [k, ocultarDados(v)]));
      const r = await s(`${ia.REGRAS}\n\n${ia.pedidoPesquisa(ocultarDados(pergunta), c)}`, { webSearch: true }).catch(falha);
      const vistos = new Set((r.sources ?? []).map((x) => x.url));
      const links = (r.sources ?? []).filter((x) => /^https:\/\//.test(x.url)).slice(0, 8).map((x) => ({ titulo: x.title, url: x.url, ...classificarFonte(x.url), data: null, consultadoEm: new Date().toISOString() }));
      return { texto: r.text.replace(/https?:\/\/[^\s)\]]+/g, (u) => (vistos.has(u.replace(/[.,;]$/, '')) ? u : '[endereço não verificado]')), links, semFonte: links.length === 0 };
    },
  };
}
