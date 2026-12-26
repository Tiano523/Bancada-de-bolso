import type { EstadoBase } from '../compartilhado/tipos';
import { executarVerificacao, type Deps } from './atualizador';
import type { Config } from './config';
import { limparAnexos } from './conversas';
import { instanteLocal } from './ia';

const dataEm = (d: Date, fuso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(d);
export const horarioAtual = async (d: Deps, cfg: Config) => (await d.banco.meta('horario')) ?? cfg.horario;

/**
 * Hora de rodar? Devolve a chave da execução ou null. Se o servidor estava desligado às 6h, roda assim que voltar.
 * Após falha total, tenta até 3 vezes no dia. A chave é única no banco: dois servidores não rodam a mesma.
 */
export async function deveRodar(d: Deps, cfg: Config, agora = new Date()): Promise<string | null> {
  const hoje = dataEm(agora, cfg.fuso);
  if (agora < instanteLocal(hoje, await horarioAtual(d, cfg), cfg.fuso)) return null;
  const doDia = (await d.banco.execucoes(20)).filter((e) => e.origem === 'agendada' && dataEm(new Date(e.inicio), cfg.fuso) === hoje);
  const chave = `agendada:${hoje}:${doDia.length + 1}`;
  if (!doDia.length) return chave;
  const u = doDia[0]!;
  return doDia.length < 3 && (u.resultado === 'falhou' || u.resultado === null) && agora.getTime() - Date.parse(u.inicio) > 3_600_000 ? chave : null;
}

export async function proxima(d: Deps, cfg: Config, agora = new Date()): Promise<string> {
  const h = await horarioAtual(d, cfg);
  const alvo = instanteLocal(dataEm(agora, cfg.fuso), h, cfg.fuso);
  return (alvo > agora ? alvo : instanteLocal(dataEm(new Date(alvo.getTime() + 86_400_000), cfg.fuso), h, cfg.fuso)).toISOString();
}

export function ligarAgendador(d: Deps, cfg: Config): () => void {
  const tick = async () => {
    await limparAnexos(d.banco.c);
    const chave = await deveRodar(d, cfg);
    if (!chave) return;
    const e = await executarVerificacao(d, 'agendada', chave);
    console.log(`[agendador] ${e.resultado}: ${e.detalhe}`);
  };
  const seguro = () => void tick().catch((e: Error) => console.error('[agendador]', e.message));
  seguro();
  const t = setInterval(seguro, 60_000);
  return () => clearInterval(t);
}

export async function estadoBase(d: Deps, cfg: Config): Promise<EstadoBase> {
  const { banco } = d;
  return {
    horario: await horarioAtual(d, cfg), fuso: cfg.fuso, proximaExecucao: await proxima(d, cfg),
    ultimaTentativa: await banco.meta('ultima_tentativa'), ultimoSucesso: await banco.meta('ultimo_sucesso'), ultimaPublicacao: await banco.meta('ultima_publicacao'),
    execucoes: await banco.execucoes(10), pendentes: await banco.pendentes(), suspensos: (await banco.guias()).filter((g) => g.revisao.situacao === 'suspenso').map((g) => g.id),
  };
}

export type EstadoCobertura = 'verificado' | 'parcial' | 'falhou' | 'pendente de revisão';
/** Situação de cada assunto do acervo, contada pelas fontes de fato lidas. */
export async function cobertura(d: Deps): Promise<{ assunto: string; estado: EstadoCobertura; lidas: number; total: number; fichas: number; maisAntiga: string | null }[]> {
  const fontes = (await d.banco.fontes()).filter((f) => f.noAcervo), fichas = await d.banco.fichas(true);
  return [...new Set(fontes.flatMap((f) => f.assuntos))].sort().map((assunto) => {
    const l = fontes.filter((f) => f.assuntos.includes(assunto)), ids = new Set(l.map((f) => f.id));
    const lidas = l.filter((f) => f.situacao === 'verificado'), minhas = fichas.filter((f) => ids.has(f.fonte));
    const estado = !lidas.length ? (l.every((f) => f.situacao === 'pendente' || f.situacao === 'nunca') ? 'pendente de revisão' : 'falhou') : lidas.length < l.length ? 'parcial' : minhas.some((f) => f.estado !== 'revisado') ? 'pendente de revisão' : 'verificado';
    return { assunto, estado, lidas: lidas.length, total: l.length, fichas: minhas.filter((f) => f.estado === 'revisado').length, maisAntiga: lidas.map((f) => f.ultimaLeitura!).sort()[0] ?? null };
  });
}
