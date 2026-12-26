/** Ligação com o servidor. Na web, o mesmo endereço da página; no aplicativo instalado, o endereço que a pessoa configurou. */
import type { Interpretacao } from '../../../compartilhado/ia';
import type { FichaTecnica } from '../../../compartilhado/guiado';
import type { CasoTreino, Equipamento, EstadoBase, Execucao, Fatos, Guia, LeituraFoto, Proposta, RespostaPesquisa } from '../../../compartilhado/tipos';
import type { CasoCompleto, Resposta } from '../../../servidor/conversas';
import type { EstadoFonte, Mudanca } from '../../../servidor/banco';
import type { Usuario } from '../../../servidor/contas';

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
export interface Cobertura { assunto: string; estado: 'verificado' | 'parcial' | 'falhou' | 'pendente de revisão'; lidas: number; total: number; fichas: number; maisAntiga: string | null }
export interface CasoLista { id: string; titulo: string; estado: string; equipamentoId: string | null; criadoEm: string; atualizadoEm: string }

export const NATIVO = location.protocol === 'capacitor:' || Boolean((globalThis as { Capacitor?: { isNativePlatform?(): boolean } }).Capacitor?.isNativePlatform?.());
const guardado = (k: string) => ({ ler: () => { try { return localStorage.getItem(k) ?? ''; } catch { return ''; } }, gravar: (v: string) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); } catch { /* sem armazenamento */ } } });
export const token = guardado('faropc-sessao');
export const endereco = guardado('faropc-servidor');
/** Aceita “meupc.exemplo.com” e devolve o endereço completo. HTTP só passa em rede local, para desenvolvimento. */
export function normalizarEndereco(s: string): string {
  const t = s.trim().replace(/\/+$/, '');
  if (!t) return '';
  const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`);
  if (u.protocol === 'http:' && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(u.hostname)) throw new Error('Use um endereço com https.');
  return u.origin;
}
const base = () => (NATIVO ? endereco.ler() : '');

export class ErroPonte extends Error { constructor(msg: string, public codigo: string, public status = 0) { super(msg); } }

async function pedir<T>(metodo: string, rota: string, corpo?: unknown, limiteMs = 30_000): Promise<T> {
  if (NATIVO && !base()) throw new ErroPonte('Informe o endereço do servidor em Conta.', 'rede');
  let r: Response;
  try {
    r = await fetch(`${base()}/api${rota}`, {
      method: metodo, headers: { authorization: `Bearer ${token.ler()}`, ...(corpo && !(corpo instanceof FormData) ? { 'content-type': 'application/json' } : {}) },
      body: corpo instanceof FormData ? corpo : corpo === undefined ? undefined : JSON.stringify(corpo), signal: AbortSignal.timeout(limiteMs),
    });
  } catch { throw new ErroPonte('Sem conexão com o servidor.', 'rede'); }
  const j = await r.json().catch(() => null) as (T & { erro?: string; codigo?: string }) | null;
  // 502 a 504 vêm do túnel ou do proxy quando o servidor está desligado.
  if (r.status >= 502 && r.status <= 504 && !j?.erro) throw new ErroPonte('O servidor não está respondendo.', 'rede');
  if (!r.ok || !j) throw new ErroPonte(j?.erro ?? 'O endereço respondeu, mas não parece ser um servidor FaroPC.', j?.codigo ?? 'erro', r.status);
  return j;
}
const paraDataUrl = (b: Blob) => new Promise<string>((ok, erro) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => erro(r.error); r.readAsDataURL(b); });
type Entrada = { token: string; usuario: Usuario };

export const api = {
  saude: () => pedir<{ app: string; ia: boolean; banco: string }>('GET', '/saude', undefined, 10_000),
  criarConta: (login: string, senha: string, convite: string) => pedir<Entrada>('POST', '/conta/criar', { login, senha, convite }),
  entrar: (login: string, senha: string) => pedir<Entrada>('POST', '/conta/entrar', { login, senha }),
  conta: () => pedir<Usuario>('GET', '/conta'),
  sair: () => pedir('POST', '/conta/sair', {}),
  apagarConta: (senha: string) => pedir('POST', '/conta/apagar', { senha }),

  casos: () => pedir<CasoLista[]>('GET', '/atendimentos'),
  caso: (id: string) => pedir<CasoCompleto>('GET', `/atendimentos/${id}`),
  apagarCaso: (id: string) => pedir('DELETE', `/atendimentos/${id}`),
  ligarEquip: (id: string, equipamentoId: string | null) => pedir('PUT', `/atendimentos/${id}/equipamento`, { equipamentoId }),
  falar: async (caso: string, e: { id: string; texto: string; opcao?: string | null; tentativaId?: string | null; resultado?: string | null; reter?: boolean; modo?: 'guiado' }, fotos: Blob[]) => pedir<Resposta>('POST', `/atendimentos/${caso}/mensagens`, { ...e, fotos: await Promise.all(fotos.map(paraDataUrl)) }, 240_000),
  foto: async (id: string): Promise<Blob | null> => { const r = await fetch(`${base()}/api/fotos/${id}`, { headers: { authorization: `Bearer ${token.ler()}` } }).catch(() => null); return r?.ok ? r.blob() : null; },

  equipamentos: () => pedir<Equipamento[]>('GET', '/equipamentos'),
  salvarEquip: (e: Equipamento) => pedir('PUT', `/equipamentos/${encodeURIComponent(e.id)}`, e),
  apagarEquip: (id: string) => pedir('DELETE', `/equipamentos/${encodeURIComponent(id)}`),
  importar: (pacote: unknown) => pedir<{ casos: number; equipamentos: number; repetidos: number; recusados: number }>('POST', '/importar', pacote, 120_000),

  estado: () => pedir<EstadoServidor>('GET', '/estado'),
  guias: () => pedir<{ guias: Guia[]; treinos: CasoTreino[]; fichas: FichaTecnica[] }>('GET', '/guias'),
  acervo: () => pedir<{ cobertura: Cobertura[]; fontes: EstadoFonte[]; fichas: (FichaTecnica & { motivoEstado?: string })[]; lacunas: { termo: string; vezes: number }[] }>('GET', '/acervo'),
  mudancas: () => pedir<Mudanca[]>('GET', '/mudancas'),
  ficha: (id: string, acao: 'suspender' | 'liberar', motivo: string) => pedir('POST', `/fichas/${id}/${acao}`, { motivo }),
  fonte: (id: string, acao: 'suspender' | 'liberar', motivo: string) => pedir('POST', `/fontes/${acao}`, { id, motivo }),
  versoes: (id: string) => pedir<{ versao: number; em: string; motivo: string; atual: number }[]>('GET', `/guias/${id}/versoes`),
  restaurar: (id: string, versao: number) => pedir<Guia>('POST', `/guias/${id}/restaurar`, { versao }),
  propostas: () => pedir<Proposta[]>('GET', '/propostas'),
  decidir: (id: string, decisao: 'aprovar' | 'rejeitar', justificativa: string) => pedir<Proposta>('POST', `/propostas/${id}/decidir`, { decisao, justificativa }),
  verificarAgora: () => pedir<Execucao>('POST', '/atualizacao/executar', {}, 900_000),
  horario: (horario: string) => pedir('PUT', '/configuracao', { horario }),
  transcrever: (audio: Blob) => { const f = new FormData(); f.set('audio', audio, 'fala.webm'); return pedir<{ texto: string }>('POST', '/ia/transcrever', f, 90_000); },
};

export const ponteServidor: PonteIa = {
  destino: 'o seu servidor e, dele, para a Anthropic (IA Claude)',
  interpretar: (_g, texto, atual, fatos) => pedir('POST', '/ia/interpretar', { texto, guiaId: atual?.id ?? null, fatos }, 150_000),
  lerFotos: async (imagens, g, fatos, momento) => pedir('POST', '/ia/fotos', { imagens: await Promise.all(imagens.map(paraDataUrl)), guiaId: g?.id ?? null, fatos, momento }, 150_000),
  pesquisar: (pergunta, contexto) => pedir('POST', '/ia/pesquisar', { pergunta, contexto }, 240_000),
};
