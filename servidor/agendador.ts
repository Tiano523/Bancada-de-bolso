import type { EstadoBase } from '../compartilhado/tipos';
import { executarVerificacao, type Deps } from './atualizador';
import type { Config } from './config';
import { instanteLocal } from './ia';

const dataEm = (d: Date, fuso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: fuso }).format(d);
export const horarioAtual = (d: Deps, cfg: Config) => d.banco.meta('horario') ?? cfg.horario;

/** Hora de rodar? Se o servidor estava desligado às 6h, roda assim que voltar. Após falha total, tenta até 3 vezes no dia. */
export function deveRodar(d: Deps, cfg: Config, agora = new Date()): boolean {
  const hoje = dataEm(agora, cfg.fuso);
  if (agora < instanteLocal(hoje, horarioAtual(d, cfg), cfg.fuso)) return false;
  const doDia = d.banco.execucoes(20).filter((e) => e.origem === 'agendada' && dataEm(new Date(e.inicio), cfg.fuso) === hoje);
  if (!doDia.length) return true;
  const ultima = doDia[0]!;
  return doDia.length < 3 && (ultima.resultado === 'falhou' || ultima.resultado === null) && agora.getTime() - Date.parse(ultima.inicio) > 3_600_000;
}

export function proxima(d: Deps, cfg: Config, agora = new Date()): string {
  const alvo = instanteLocal(dataEm(agora, cfg.fuso), horarioAtual(d, cfg), cfg.fuso);
  return (alvo > agora ? alvo : instanteLocal(dataEm(new Date(alvo.getTime() + 86_400_000), cfg.fuso), horarioAtual(d, cfg), cfg.fuso)).toISOString();
}

export function ligarAgendador(d: Deps, cfg: Config): () => void {
  const tick = () => {
    if (deveRodar(d, cfg)) executarVerificacao(d, 'agendada').then((e) => console.log(`[agendador] ${e.resultado}: ${e.detalhe}`), (e) => console.error('[agendador]', e));
  };
  tick();
  const t = setInterval(tick, 60_000);
  return () => clearInterval(t);
}

export function estadoBase(d: Deps, cfg: Config): EstadoBase {
  return {
    horario: horarioAtual(d, cfg), fuso: cfg.fuso, proximaExecucao: proxima(d, cfg),
    ultimaTentativa: d.banco.meta('ultima_tentativa'), ultimoSucesso: d.banco.meta('ultimo_sucesso'), ultimaPublicacao: d.banco.meta('ultima_publicacao'),
    execucoes: d.banco.execucoes(10), pendentes: d.banco.pendentes(), suspensos: d.banco.guias().filter((g) => g.revisao.situacao === 'suspenso').map((g) => g.id),
  };
}
