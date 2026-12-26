import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Deps, Vigiada } from './atualizador';
import { Banco } from './banco';
import type { Config } from './config';
import { IaClaude } from './ia';

/** Monta as dependências reais do servidor. Os testes montam as suas. */
export function montar(cfg: Config): Deps {
  const banco = new Banco(join(cfg.pasta, 'bancada.db'));
  banco.semear('conteudo/guias');
  const arq = 'conteudo/fontes-vigiadas.json';
  const extras = existsSync(arq) ? (JSON.parse(readFileSync(arq, 'utf8')) as Vigiada[]) : [];
  return { banco, ia: cfg.temIa ? new IaClaude(cfg, banco) : null, extras };
}
