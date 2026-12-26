/** Conversas no aparelho: cache, rascunho, fila de envio e resposta local quando não há servidor. */
import { aplicarTurno, fichaVazia, receber, tentativaAtual, type Envio, type Ficha, type Resultado, type Turno } from '../../../compartilhado/conversa';
import { responderGuiado, rotuloOpcao, type Acervo } from '../../../compartilhado/guiado';
import { conferir, garantir, rotuloResposta } from '../../../compartilhado/politica';
import type { CasoCompleto, MensagemSalva, Ref } from '../../../servidor/conversas';
import * as arm from './armazenamento';
import { api, ErroPonte, token } from './ponte';

export interface Mensagem {
  id: string; envio: Envio; turno: Turno | null; modo: 'ia' | 'guiado' | null; aviso: string | null; em: string; refs: Ref[]; reter?: boolean;
  /** `pendente`: respondida aqui, ainda não está no servidor. */
  estado: 'enviando' | 'pendente' | 'ok' | 'erro'; erro?: string;
  /** Enquanto não chega ao servidor, a foto fica aqui. Depois, só o id. */
  blobs?: Blob[]; fotos: { id: string; disponivel: boolean }[];
}
export interface Conversa { id: string; titulo: string; ficha: Ficha; criadoEm: string; atualizadoEm: string; mensagens: Mensagem[] }
export interface Rascunho { texto: string; fotos: Blob[]; reter: boolean }

export const novaConversa = (): Conversa => { const em = new Date().toISOString(); return { id: crypto.randomUUID(), titulo: '', ficha: fichaVazia(), criadoEm: em, atualizadoEm: em, mensagens: [] }; };
const doServidor = (m: MensagemSalva): Mensagem => ({ id: m.id, envio: m.envio, turno: m.turno, modo: m.modo, aviso: m.aviso, em: m.em, refs: m.refs, fotos: m.fotos, estado: m.situacao === 'respondida' ? 'ok' : 'erro', ...(m.situacao === 'respondida' ? {} : { erro: 'Esta mensagem ficou sem resposta.' }) });
export const textoDaPessoa = (e: Envio) => e.texto || (e.opcao ? rotuloResposta(rotuloOpcao(e.opcao)) : '');

export async function abrirConversa(id: string): Promise<Conversa | null> { return (await arm.ler<Conversa>('conversas', id)) ?? null; }
const guardar = (c: Conversa) => arm.gravar('conversas', c.id, c);
export const pendencias = (c: Conversa) => c.mensagens.filter((m) => m.estado !== 'ok').length;

/** Mensagens em envio por esta janela. As outras que ficaram em “enviando” foram interrompidas. */
const emVoo = new Set<string>();
/** Une a versão do servidor ao que só existe aqui. O que o servidor não recebeu nunca é apagado. */
async function juntar(id: string, s: CasoCompleto): Promise<Conversa> {
  const local = await abrirConversa(id), la = new Set(s.mensagens.map((m) => m.id));
  const soAqui = local?.mensagens.filter((m) => !la.has(m.id) && m.estado !== 'ok') ?? [];
  const c: Conversa = { id, titulo: s.titulo || local?.titulo || '', ficha: soAqui.some((m) => m.estado === 'pendente') ? local!.ficha : s.ficha, criadoEm: s.criadoEm, atualizadoEm: s.atualizadoEm, mensagens: [...s.mensagens.map(doServidor), ...soAqui] };
  await guardar(c);
  return c;
}
export const baixar = async (id: string): Promise<Conversa> => juntar(id, await api.caso(id));
/** Abre do aparelho. Se o aplicativo fechou no meio de um envio, a mensagem volta como “tentar de novo”, com o mesmo id. */
export async function retomar(id: string): Promise<Conversa | null> {
  const c = await abrirConversa(id);
  if (!c?.mensagens.some((m) => m.estado === 'enviando' && !emVoo.has(m.id))) return c;
  const n = { ...c, mensagens: c.mensagens.map((m) => (m.estado === 'enviando' && !emVoo.has(m.id) ? { ...m, estado: 'erro' as const, erro: 'O envio foi interrompido.' } : m)) };
  await guardar(n);
  return n;
}

/** Resposta no próprio aparelho, com o mesmo motor do servidor. */
function responderAqui(c: Conversa, m: Mensagem, acervo: Acervo): Conversa {
  const recebida = receber(c.ficha, m.envio);
  const g = responderGuiado(recebida, m.envio, acervo);
  const ctx = { envio: m.envio, ditoPelaPessoa: [...c.mensagens, m].map((x) => x.envio.texto).join('\n'), refsValidas: new Set(g.turno.passo.refs), codigosOcr: null, roteiroConferido: g.roteiroConferido };
  const turno = garantir(g.turno, conferir(g.turno, recebida, ctx).filter((v) => v.regra !== 'imagem_ignorada'), recebida, ctx);
  const { ficha } = aplicarTurno({ ...recebida, guiado: g.guiado }, turno, m.id);
  ficha.fichasUsadas = [...new Set([...ficha.fichasUsadas, ...turno.passo.refs])];
  const refs = turno.passo.refs.map((ref): Ref => { const f = acervo.fichas.find((x) => x.id === ref), gu = acervo.guias.find((x) => `guia:${x.id}` === ref); return { ref, titulo: f?.titulo ?? (gu ? `Guia do FaroPC: ${gu.titulo}` : ref), url: f?.url ?? null, versao: f?.versao ?? gu?.versao ?? null, lidaEm: f?.lidaEm ?? null }; });
  return troca({ ...c, ficha }, { ...m, turno, modo: 'guiado', refs, estado: 'pendente', aviso: 'Modo offline. Análise por IA indisponível.' });
}
const troca = (c: Conversa, m: Mensagem): Conversa => ({ ...c, titulo: c.titulo || c.ficha.objetivo.slice(0, 120), atualizadoEm: new Date().toISOString(), mensagens: c.mensagens.some((x) => x.id === m.id) ? c.mensagens.map((x) => (x.id === m.id ? m : x)) : [...c.mensagens, m] });

export interface NovaMensagem { texto: string; fotos: Blob[]; reter?: boolean; opcao?: string; resultado?: Resultado }
/** `mostrar` recebe cada estado da conversa, para a tela acompanhar. */
export async function falar(c: Conversa, n: NovaMensagem, acervo: Acervo, mostrar: (c: Conversa) => void): Promise<void> {
  const m: Mensagem = {
    id: crypto.randomUUID(), envio: { id: '', texto: n.texto, fotos: n.fotos.length, tentativaId: tentativaAtual(c.ficha)?.id ?? null, resultado: n.resultado ?? null, opcao: n.opcao ?? null },
    turno: null, modo: null, aviso: null, em: new Date().toISOString(), refs: [], fotos: [], blobs: n.fotos, reter: n.reter ?? false, estado: 'enviando',
  };
  m.envio.id = m.id;
  const com = troca(c, m);
  await guardar(com); mostrar(com);
  await tentar(com, m, acervo, mostrar);
}
export async function tentar(c: Conversa, m: Mensagem, acervo: Acervo, mostrar: (c: Conversa) => void): Promise<void> {
  // Relê o que está gravado: uma sincronização pode ter mudado a conversa enquanto esta mensagem viajava.
  const fim = async (f: (atual: Conversa) => Conversa) => { const x = f((await abrirConversa(c.id)) ?? c); await guardar(x); mostrar(x); };
  const aqui = () => fim((x) => responderAqui({ ...x, mensagens: x.mensagens.filter((y) => y.id !== m.id) }, m, acervo));
  if (!token.ler() || !navigator.onLine) return aqui();
  const espera = { ...m, estado: 'enviando' as const }; delete (espera as Mensagem).erro;
  emVoo.add(m.id);
  try {
    await fim((x) => troca(x, espera));
    // O que foi respondido aqui sobe primeiro, na ordem, para o servidor ter a conversa inteira.
    if (c.mensagens.some((x) => x.estado === 'pendente')) await subir(c.id);
    const r = await comEspera(() => api.falar(c.id, { ...m.envio, reter: m.reter ?? false }, m.blobs ?? []));
    await fim((x) => troca({ ...x, ficha: r.ficha, mensagens: [...x.mensagens.filter((y) => y.id !== m.id), m] }, doServidor(r)));
  } catch (e) {
    const x = e as ErroPonte;
    if (x.codigo === 'rede' || x.codigo === 'acesso') return await aqui();
    await fim((y) => troca(y, { ...m, estado: 'erro', erro: x.message }));
  } finally { emVoo.delete(m.id); dispatchEvent(new Event('faropc-subiu')); }
}
async function comEspera<T>(f: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) try { return await f(); } catch (e) {
    if (!(e instanceof ErroPonte) || e.codigo !== 'ocupado' || i >= 5) throw e;
    await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
  }
}
const subindo = new Map<string, Promise<void>>();
/** Envia o que foi feito sem internet. O servidor refaz as respostas do modo guiado com o mesmo motor. */
export function subir(id: string): Promise<void> {
  let p = subindo.get(id);
  if (!p) subindo.set(id, p = (async () => {
    for (const m of (await abrirConversa(id))?.mensagens.filter((x) => x.estado === 'pendente') ?? []) {
      try { await comEspera(() => api.falar(id, { ...m.envio, reter: m.reter ?? false, modo: 'guiado' }, m.blobs ?? [])); } catch (e) {
        // Recusa definitiva não pode travar as próximas. Rede e limite esperam a próxima sincronização.
        if (!(e instanceof ErroPonte) || ![400, 404, 413].includes(e.status)) throw e;
        const c = (await abrirConversa(id))!;
        await guardar({ ...c, mensagens: c.mensagens.map((x) => (x.id === m.id ? { ...x, estado: 'erro' as const, erro: `O servidor recusou: ${e.message}` } : x)) });
      }
    }
    await baixar(id);
  })().finally(() => subindo.delete(id)));
  return p;
}
export async function subirTudo(): Promise<boolean> {
  if (!token.ler()) return false;
  let subiu = false;
  for (const c of await arm.listar<Conversa>('conversas')) if (c.mensagens.some((m) => m.estado === 'pendente') && !c.mensagens.some((m) => emVoo.has(m.id))) {
    try { await subir(c.id); subiu = true; } catch (e) { if ((e as ErroPonte).codigo === 'rede') throw e; }
  }
  return subiu;
}
