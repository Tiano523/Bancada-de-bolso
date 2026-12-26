import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const num = (v: string | undefined, padrao: number) => (v && Number.isFinite(Number(v)) ? Number(v) : padrao);

export interface Config {
  porta: number; host: string; pasta: string; bancoUrl: string; origens: string[]; codigo: string;
  modelo: string; temIa: boolean;
  limiteDia: number; limiteMes: number; chamadasDia: number;
  transcricaoUrl: string; transcricaoChave: string; transcricaoModelo: string;
  horario: string; fuso: string; agendador: boolean;
}

export function lerConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const pasta = env.PASTA_DADOS || 'dados';
  mkdirSync(pasta, { recursive: true });
  return {
    porta: num(env.PORTA, 8787), host: env.HOST || '0.0.0.0', pasta, bancoUrl: env.DATABASE_URL || '',
    origens: (env.ORIGENS_PERMITIDAS || 'https://localhost,capacitor://localhost').split(',').map((o) => o.trim()), codigo: env.CODIGO_ACESSO || codigoSalvo(pasta),
    modelo: env.MODELO_IA || 'claude-opus-5-6', temIa: Boolean(env.ANTHROPIC_API_KEY || env.ANTHROPIC_AUTH_TOKEN),
    limiteDia: num(env.LIMITE_DIARIO_USD, 0.5), limiteMes: num(env.LIMITE_MENSAL_USD, 5), chamadasDia: num(env.LIMITE_CHAMADAS_DIA, 60),
    transcricaoUrl: env.TRANSCRICAO_URL || '', transcricaoChave: env.TRANSCRICAO_CHAVE || '', transcricaoModelo: env.TRANSCRICAO_MODELO || 'whisper-1',
    horario: env.HORARIO_ATUALIZACAO || '06:00', fuso: env.FUSO || 'America/Bahia', agendador: env.AGENDADOR !== 'desligado',
  };
}

/** Sem código no .env, cria um na primeira execução e guarda na pasta de dados. */
function codigoSalvo(pasta: string): string {
  const arq = join(pasta, 'codigo-de-acesso.txt');
  if (existsSync(arq)) return readFileSync(arq, 'utf8').trim();
  const novo = randomBytes(9).toString('base64url');
  writeFileSync(arq, novo + '\n', { mode: 0o600 });
  return novo;
}
