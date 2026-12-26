/** Regras do atendimento: funções puras, usadas pela tela e pelos testes. */
import { calcular, corrigir, preencher, principais, rotuloValor, type Estado } from './motor';
import { extrairFatos, normalizar, perigoNoTexto } from './texto';
import type { Atendimento, Equipamento, Evento, Fatos, Guia } from './tipos';

export const novoId = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^a-z0-9]/gi, '').slice(0, 14);
const agora = () => new Date().toISOString();

export function novoAtendimento(modo: Atendimento['modo'], relato: string): Atendimento {
  return {
    id: novoId(), criadoEm: agora(), atualizadoEm: agora(), modo, relato, guiaId: null, guiaVersao: null, equipamentoId: null,
    sistema: '', ultimaVezOk: '', mudancas: '', eventos: [], anexos: [], leituras: [], pesquisas: [], anotacoes: '', resumoEditado: null,
    emergencia: perigoNoTexto(relato), encerradoEm: null, guiasAnteriores: [],
  };
}

const comEventos = (c: Atendimento, eventos: Evento[]): Atendimento => ({ ...c, eventos, resumoEditado: null, encerradoEm: null, atualizadoEm: agora() });

/** Entra em um guia aproveitando tudo o que já foi contado. fatosIa tem preferência sobre a leitura local. */
export function escolherGuia(c: Atendimento, g: Guia, fatosIa?: Fatos): Atendimento {
  const textos = [c.relato, ...c.eventos.flatMap((e) => (e.tipo === 'fatos' && e.origem === 'relato' && e.evidencia !== c.relato ? [e.evidencia] : []))].filter(Boolean);
  const eventos: Evento[] = textos.map((t, i) => ({ id: novoId(), em: agora(), tipo: 'fatos', origem: 'relato', evidencia: t, fatos: { ...extrairFatos(g, t), ...(i === 0 ? fatosIa : {}) } }));
  return {
    ...comEventos(c, eventos), guiaId: g.id, guiaVersao: g.versao,
    guiasAnteriores: c.guiaId && c.guiaId !== g.id ? [...c.guiasAnteriores, c.guiaId] : c.guiasAnteriores,
  };
}

export const juntarFatos = (c: Atendimento, origem: 'relato' | 'foto' | 'manual', fatos: Fatos, evidencia: string, fotos?: string[]): Atendimento => ({
  ...comEventos(c, [...c.eventos, { id: novoId(), em: agora(), tipo: 'fatos', origem, fatos, evidencia, fotos }]),
  emergencia: c.emergencia ?? (origem === 'relato' ? perigoNoTexto(evidencia) : null),
});

export const responder = (c: Atendimento, passoId: string, respostaId: string, texto?: string): Atendimento =>
  comEventos(c, [...c.eventos, { id: novoId(), em: agora(), tipo: 'resposta', passoId, respostaId, texto }]);

export const corrigirResposta = (c: Atendimento, eventoId: string, respostaId: string, texto?: string): Atendimento =>
  comEventos(c, corrigir(c.eventos, eventoId, { respostaId, texto }));

/** Corrige um relato (ou transcrição). Os fatos antigos daquele texto deixam de valer. */
export function corrigirRelato(c: Atendimento, g: Guia, eventoId: string, texto: string, fatosIa: Fatos = {}): Atendimento {
  const ev = c.eventos.find((e) => e.id === eventoId);
  const primeiro = ev?.tipo === 'fatos' && ev.evidencia === c.relato;
  return {
    ...comEventos(c, corrigir(c.eventos, eventoId, { evidencia: texto, fatos: { ...extrairFatos(g, texto), ...fatosIa } })),
    relato: primeiro ? texto : c.relato, emergencia: perigoNoTexto(texto),
  };
}

/** Remove um evento (resposta ou fato) para refazer a etapa. */
export const refazer = (c: Atendimento, eventoId: string): Atendimento => comEventos(c, c.eventos.filter((e) => e.id !== eventoId));

/** Modelos e códigos citados na versão ATUAL dos relatos, das fotos e dos campos livres. */
export function termosTecnicos(c: Atendimento): { modelos: string[]; codigos: string[] } {
  const textos = c.eventos.flatMap((e) => (e.tipo === 'fatos' ? [e.evidencia, ...Object.values(e.fatos).filter((v) => /[A-Z]/.test(v))] : e.texto ? [e.texto] : []));
  if (!textos.includes(c.relato)) textos.unshift(c.relato);
  const t = textos.join(' ');
  const codigos = [...t.matchAll(/\b0x[0-9a-f]{4,16}\b|\b[A-Z]{3,}(?:_[A-Z0-9]+)+\b/gi)].map((m) => m[0]);
  const modelos = [...t.matchAll(/\b(?=[\w-]*\d)(?=[\w-]*[a-z])[a-z0-9]+(?:-[a-z0-9]+)*\b/gi)].map((m) => m[0])
    .filter((x) => x.length >= 4 && !/^(0x|hdmi|windows|usb|win\d)/i.test(x) && !/^\d+(gb|tb|mb|ghz|mhz|w|v|hz|fps|min|anos|dias|horas)$/i.test(x));
  return { modelos: [...new Set(modelos)], codigos: [...new Set(codigos)] };
}

export function contextoPesquisa(c: Atendimento, g: Guia | null): { sistema: string; modelo: string; codigo: string; guia: string } {
  const { modelos, codigos } = termosTecnicos(c);
  return { sistema: c.sistema, modelo: modelos.slice(0, 3).join(', '), codigo: codigos.slice(0, 2).join(', '), guia: g?.titulo ?? '' };
}

/** Só para o equipamento confirmado neste atendimento. É um lembrete a conferir, nunca um fato do caso. */
export function lembreteEquipamento(e: Equipamento | null, passoId: string): string | null {
  if (!e) return null;
  const cpu = e.config.cpu ?? '';
  if (/saida|mover_cabo/.test(passoId) && /\bi[3579]-?\s?\d{4,5}k?f\b/i.test(cpu)) return `O cadastro de “${e.apelido}” diz ${cpu}. Processadores Intel de mesa com final F precisam de placa de vídeo dedicada. Confira se a peça ainda é essa.`;
  if (/disco|ssd/.test(passoId) && e.config.discos) return `O cadastro de “${e.apelido}” diz: ${e.config.discos}. Confira no próprio computador.`;
  return null;
}

export interface ItemSabido { chave: string; rotulo: string; valor: string; origem: string; eventoId: string }
export function oQueSabemos(g: Guia, est: Estado, eventos: Evento[]): ItemSabido[] {
  return Object.entries(est.fatos).filter(([k]) => !k.startsWith('p.') && g.fatos[k]).map(([chave, v]) => {
    const ev = eventos.find((e) => e.id === est.origem[chave]);
    const origem = ev?.tipo === 'fatos' ? { relato: 'você contou', foto: 'visto na foto', manual: 'você anotou' }[ev.origem] : 'teste ou resposta';
    return { chave, rotulo: g.fatos[chave]!.rotulo, valor: rotuloValor(g, chave, v), origem, eventoId: est.origem[chave]! };
  });
}

export const NOMES_SITUACAO = { suspeita: 'Suspeita', provavel: 'Causa provável', confirmada: 'Confirmada por teste', descartada: 'Descartada' } as const;
export const NOMES_DESFECHO = {
  confirmada: 'Causa confirmada por teste', provavel: 'Causa provável', resolvido_incerto: 'Resolvido, causa incerta', concluida: 'Tarefa concluída', encaminhar: 'Precisa de outro passo ou profissional', continuar: 'Continua em outro guia',
} as const;

export const respostaTexto = (g: Guia, e: Extract<Evento, { tipo: 'resposta' }>) =>
  e.respostaId === 'nao_sei' ? 'Não sei' : e.respostaId === 'sem_ferramenta' ? 'Não tenho essa ferramenta' : e.texto || g.passos.find((p) => p.id === e.passoId)?.respostas.find((r) => r.id === e.respostaId)?.rotulo || e.respostaId;

const dataBr = (s: string) => new Date(s).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

export function gerarResumo(c: Atendimento, g: Guia | null, eq: Equipamento | null): string {
  const L: string[] = ['RESUMO DO ATENDIMENTO', `Data: ${dataBr(c.criadoEm)}`, `Equipamento: ${eq ? eq.apelido : 'não informado'}`, `Objetivo: ${c.relato || g?.titulo || 'não informado'}`];
  if (c.sistema) L.push(`Sistema: ${c.sistema}`);
  if (c.ultimaVezOk) L.push(`Última vez em que funcionou: ${c.ultimaVezOk}`);
  if (c.mudancas) L.push(`Mudanças recentes: ${c.mudancas}`);
  if (c.emergencia) L.push('', `ATENÇÃO: atendimento interrompido por sinal de perigo (${c.emergencia}).`);
  if (!g) return [...L, '', 'ANOTAÇÕES', c.anotacoes || 'Nenhuma.'].join('\n');
  const est = calcular(g, c.eventos);
  const p = est.proximo;
  const evid = oQueSabemos(g, est, c.eventos);
  L.push('', 'EVIDÊNCIAS', ...(evid.length ? evid.map((i) => `- ${i.rotulo}: ${i.valor} (${i.origem})`) : ['- Nenhuma registrada.']));
  const acoes = c.eventos.filter((e): e is Extract<Evento, { tipo: 'resposta' }> => e.tipo === 'resposta' && !est.desconsiderados.includes(e.id) && g.passos.find((x) => x.id === e.passoId)?.tipo !== 'pergunta');
  L.push('', 'TESTES E AÇÕES', ...(acoes.length ? acoes.map((e, i) => `${i + 1}. ${preencher(g, g.passos.find((x) => x.id === e.passoId)!.titulo, est.fatos)}: ${respostaTexto(g, e)}`) : ['Nenhum teste feito ainda.']));
  if (g.hipoteses.length) L.push('', 'HIPÓTESES', ...(principais(est).map((h) => `- ${h.titulo}: ${NOMES_SITUACAO[h.situacao].toLowerCase()}`)));
  L.push('', 'RESULTADO');
  if (p.tipo === 'desfecho') {
    const d = p.desfecho;
    L.push(`${NOMES_DESFECHO[d.situacao]}. ${d.titulo}.`, preencher(g, d.texto, est.fatos), '', 'PENDÊNCIAS', ...(d.pendencias?.length ? d.pendencias.map((x) => `- ${x}`) : ['- Nenhuma.']), '', 'PARA O DONO DO COMPUTADOR', d.paraDono);
  } else L.push(p.tipo === 'sem_evidencia' ? 'Os testes disponíveis acabaram sem provar a causa.' : 'Atendimento em andamento.', '', 'PENDÊNCIAS', p.tipo === 'sem_evidencia' ? '- Levar este resumo a um técnico.' : `- Próximo passo: ${preencher(g, p.passo.titulo, est.fatos)}.`, '', 'PARA O DONO DO COMPUTADOR', 'Ainda estamos investigando. Nenhuma peça foi condenada sem teste.');
  if (c.anotacoes) L.push('', 'ANOTAÇÕES', c.anotacoes);
  return L.join('\n');
}

export const mesmoTexto = (a: string, b: string) => normalizar(a) === normalizar(b);
