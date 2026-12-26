import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Deps, Vigiada } from './atualizador';
import { Banco } from './banco';
import type { Config } from './config';
import { IaClaude } from './ia';
import { conectar } from './sql';

/** Monta as dependências reais do servidor. Os testes montam as suas. */
export async function montar(cfg: Config): Promise<Deps> {
  const banco = new Banco(await conectar(cfg.bancoUrl, join(cfg.pasta, 'pg')));
  await banco.semear('conteudo/guias', 'conteudo/acervo');
  const arq = 'conteudo/fontes-vigiadas.json';
  const extras = existsSync(arq) ? (JSON.parse(readFileSync(arq, 'utf8')) as Vigiada[]) : [];
  await banco.ligarFontesDosGuias(extras);
  return { banco, ia: cfg.temIa ? new IaClaude(cfg, banco) : null, extras };
}
