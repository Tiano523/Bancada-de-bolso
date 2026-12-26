/** Acesso ao PostgreSQL. Com DATABASE_URL usa um servidor PostgreSQL; sem ela, usa o PGlite, um PostgreSQL embutido em uma pasta. */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export type Linha = Record<string, any>;
export interface Sql { q<T = Linha>(texto: string, valores?: unknown[]): Promise<T[]> }
export interface Conexao extends Sql { tipo: 'postgres' | 'embutido'; tx<T>(f: (s: Sql) => Promise<T>): Promise<T>; fechar(): Promise<void> }

export async function conectar(url: string | undefined, pasta: string | null): Promise<Conexao> {
  const c = url ? await servidorPg(url) : await embutido(pasta);
  await migrar(c);
  return c;
}
async function servidorPg(url: string): Promise<Conexao> {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: url, max: 10 });
  pool.on('error', (e) => console.error('[banco]', e.message));
  return {
    tipo: 'postgres', q: async (t, v) => (await pool.query(t, v)).rows as never,
    async tx(f) {
      const c = await pool.connect();
      try { await c.query('BEGIN'); const r = await f({ q: async (t, v) => (await c.query(t, v)).rows as never }); await c.query('COMMIT'); return r; }
      catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
    },
    fechar: () => pool.end(),
  };
}
async function embutido(pasta: string | null): Promise<Conexao> {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = pasta ? new PGlite(pasta) : new PGlite();
  // O PGlite devolve bytea como Uint8Array e jsonb já convertido, como o driver pg.
  return { tipo: 'embutido', q: async (t, v) => (await db.query(t, v)).rows as never, tx: (f) => db.transaction((t) => f({ q: async (x, v) => (await t.query(x, v)).rows as never })), fechar: () => db.close() };
}

const PASTA = join(import.meta.dirname, 'migracoes');
/** Aplica, em ordem e uma única vez, os arquivos de servidor/migracoes. */
export async function migrar(c: Conexao): Promise<string[]> {
  await c.q('CREATE TABLE IF NOT EXISTS migracoes(nome text PRIMARY KEY, em timestamptz NOT NULL DEFAULT now())');
  const novas: string[] = [];
  for (const nome of readdirSync(PASTA).filter((f) => f.endsWith('.sql')).sort()) await c.tx(async (s) => {
    await s.q('LOCK TABLE migracoes IN EXCLUSIVE MODE');
    if ((await s.q('SELECT 1 FROM migracoes WHERE nome=$1', [nome])).length) return;
    for (const cmd of readFileSync(join(PASTA, nome), 'utf8').replace(/^\s*--.*$/gm, '').split(/;\s*(?:\n|$)/)) if (cmd.trim()) await s.q(cmd);
    await s.q('INSERT INTO migracoes(nome) VALUES($1)', [nome]);
    novas.push(nome);
  });
  return novas;
}
