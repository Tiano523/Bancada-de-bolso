import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { responder } from '../compartilhado/casos';
import { calcular } from '../compartilhado/motor';
import type { Atendimento, Guia } from '../compartilhado/tipos';
import { Banco } from '../servidor/banco';
import { lerConfig } from '../servidor/config';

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
export function ambiente() {
  const pasta = mkdtempSync(join(tmpdir(), 'bancada-'));
  const banco = new Banco(join(pasta, 't.db'));
  return { banco, cfg: { ...lerConfig({ PASTA_DADOS: pasta, CODIGO_ACESSO: 'codigo-de-teste' }) } };
}
