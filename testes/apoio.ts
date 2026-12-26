import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { responder } from '../compartilhado/casos';
import { calcular } from '../compartilhado/motor';
import type { Atendimento, Guia } from '../compartilhado/tipos';
import { Banco } from '../servidor/banco';
import { lerConfig } from '../servidor/config';
import { conectar } from '../servidor/sql';

export const guia = (id: string) => JSON.parse(readFileSync(`conteudo/guias/${id}.json`, 'utf8')) as Guia;
export const proximo = (g: Guia, c: Atendimento) => calcular(g, c.eventos).proximo;
/** Nome curto do que a tela mostraria. */
export const mostra = (g: Guia, c: Atendimento) => { const p = proximo(g, c); return p.tipo === 'desfecho' ? `fim:${p.desfecho.id}` : p.tipo === 'sem_evidencia' ? p.tipo : `${p.tipo}:${p.passo.id}`; };
/** Responde enquanto o motor perguntar algo do mapa. Falha se surgir um passo inesperado. */
export function seguir(g: Guia, c: Atendimento, r: Record<string, string>, textos: Record<string, string> = {}): { c: Atendimento; vistos: string[] } {
  const vistos: string[] = [];
  for (let i = 0; i < 60; i++) {
    const p = proximo(g, c);
    if (p.tipo !== 'passo' || (r[p.passo.id] === undefined && textos[p.passo.id] === undefined)) break;
    vistos.push(p.passo.id);
    c = textos[p.passo.id] !== undefined ? responder(c, p.passo.id, 'texto', textos[p.passo.id]) : responder(c, p.passo.id, r[p.passo.id]!);
  }
  return { c, vistos };
}
/** Banco limpo para cada teste. Com TESTE_DATABASE_URL usa um PostgreSQL de verdade; sem ela, o embutido em memória. */
export async function ambiente() {
  const pasta = mkdtempSync(join(tmpdir(), 'faropc-'));
  const url = process.env.TESTE_DATABASE_URL;
  if (url) { const { default: pg } = await import('pg'); const c = new pg.Client(url); await c.connect(); await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public'); await c.end(); }
  const banco = new Banco(await conectar(url, null));
  return { banco, cfg: lerConfig({ PASTA_DADOS: pasta, CODIGO_ACESSO: 'codigo-de-teste' }) };
}
