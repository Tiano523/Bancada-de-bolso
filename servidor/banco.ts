import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CasoTreino, Execucao, Guia, Proposta } from '../compartilhado/tipos';

export interface EstadoFonte { url: string; hash: string; texto: string; etag: string | null; modificado: string | null; verificadoEm: string | null; quebras: number }

export class Banco {
  private db: DatabaseSync;
  constructor(arquivo: string) {
    this.db = new DatabaseSync(arquivo);
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS guias(id TEXT, versao INTEGER, json TEXT NOT NULL, atual INTEGER NOT NULL, em TEXT NOT NULL, motivo TEXT NOT NULL, PRIMARY KEY(id,versao));
      CREATE TABLE IF NOT EXISTS fontes(url TEXT PRIMARY KEY, hash TEXT, texto TEXT, etag TEXT, modificado TEXT, verificado_em TEXT, quebras INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS execucoes(id TEXT PRIMARY KEY, inicio TEXT, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS propostas(id TEXT PRIMARY KEY, criada_em TEXT, situacao TEXT, json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS uso(em TEXT, funcao TEXT, modelo TEXT, entrada INTEGER, saida INTEGER, buscas INTEGER, usd REAL);
      CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);`);
  }
  fechar() { this.db.close(); }

  /** Carrega guias novos do pacote. Guias que já existem no banco só mudam por publicação ou por pacote de versão maior. */
  semear(pasta: string) {
    for (const f of readdirSync(pasta).filter((x) => x.endsWith('.json'))) {
      const g = JSON.parse(readFileSync(join(pasta, f), 'utf8')) as Guia;
      const a = this.guia(g.id);
      if (!a || g.versao > a.versao) this.publicar(g, 'Conteúdo do pacote do aplicativo');
    }
  }
  guias(): Guia[] {
    return this.db.prepare('SELECT json FROM guias WHERE atual=1 ORDER BY id').all().map((r) => JSON.parse(r.json as string) as Guia);
  }
  guia(id: string): Guia | null {
    const r = this.db.prepare('SELECT json FROM guias WHERE id=? AND atual=1').get(id);
    return r ? (JSON.parse(r.json as string) as Guia) : null;
  }
  versoes(id: string) {
    return this.db.prepare('SELECT versao, em, motivo, atual FROM guias WHERE id=? ORDER BY versao DESC').all(id) as unknown as { versao: number; em: string; motivo: string; atual: number }[];
  }
  versao(id: string, v: number): Guia | null {
    const r = this.db.prepare('SELECT json FROM guias WHERE id=? AND versao=?').get(id, v);
    return r ? (JSON.parse(r.json as string) as Guia) : null;
  }
  publicar(g: Guia, motivo: string) {
    this.db.exec('BEGIN');
    try {
      this.db.prepare('UPDATE guias SET atual=0 WHERE id=?').run(g.id);
      this.db.prepare('INSERT INTO guias VALUES(?,?,?,1,?,?)').run(g.id, g.versao, JSON.stringify(g), new Date().toISOString(), motivo);
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  /** Troca só a situação de revisão da versão atual (suspender ou liberar), sem criar versão. */
  situacao(id: string, situacao: Guia['revisao']['situacao'], observacoes: string, revisor: string) {
    const g = this.guia(id);
    if (!g) return;
    g.revisao = { situacao, observacoes, revisor, em: new Date().toISOString() };
    this.db.prepare('UPDATE guias SET json=? WHERE id=? AND versao=?').run(JSON.stringify(g), id, g.versao);
  }
  proximaVersao(id: string): number {
    return ((this.db.prepare('SELECT MAX(versao) m FROM guias WHERE id=?').get(id)?.m as number | null) ?? 0) + 1;
  }

  fonte(url: string): EstadoFonte | null {
    const r = this.db.prepare('SELECT * FROM fontes WHERE url=?').get(url);
    return r ? { url, hash: r.hash as string, texto: r.texto as string, etag: r.etag as string | null, modificado: r.modificado as string | null, verificadoEm: r.verificado_em as string | null, quebras: r.quebras as number } : null;
  }
  gravarFonte(f: EstadoFonte) {
    this.db.prepare('INSERT OR REPLACE INTO fontes VALUES(?,?,?,?,?,?,?)').run(f.url, f.hash, f.texto, f.etag, f.modificado, f.verificadoEm, f.quebras);
  }

  gravarExecucao(e: Execucao) { this.db.prepare('INSERT OR REPLACE INTO execucoes VALUES(?,?,?)').run(e.id, e.inicio, JSON.stringify(e)); }
  execucoes(n = 10): Execucao[] {
    return this.db.prepare('SELECT json FROM execucoes ORDER BY inicio DESC LIMIT ?').all(n).map((r) => JSON.parse(r.json as string) as Execucao);
  }
  gravarProposta(p: Proposta) { this.db.prepare('INSERT OR REPLACE INTO propostas VALUES(?,?,?,?)').run(p.id, p.criadaEm, p.situacao, JSON.stringify(p)); }
  proposta(id: string): Proposta | null {
    const r = this.db.prepare('SELECT json FROM propostas WHERE id=?').get(id);
    return r ? (JSON.parse(r.json as string) as Proposta) : null;
  }
  propostas(n = 50): Proposta[] {
    return this.db.prepare("SELECT json FROM propostas ORDER BY (situacao='pendente') DESC, criada_em DESC LIMIT ?").all(n).map((r) => JSON.parse(r.json as string) as Proposta);
  }
  pendentes(): number { return this.db.prepare("SELECT COUNT(*) n FROM propostas WHERE situacao='pendente'").get()!.n as number; }

  registrarUso(u: { funcao: string; modelo: string; entrada: number; saida: number; buscas: number; usd: number }) {
    this.db.prepare('INSERT INTO uso VALUES(?,?,?,?,?,?,?)').run(new Date().toISOString(), u.funcao, u.modelo, u.entrada, u.saida, u.buscas, u.usd);
  }
  uso(desde: string) {
    const r = this.db.prepare('SELECT COUNT(*) n, COALESCE(SUM(usd),0) usd FROM uso WHERE em>=?').get(desde)!;
    return { chamadas: r.n as number, usd: r.usd as number };
  }
  meta(k: string): string | null { return (this.db.prepare('SELECT v FROM meta WHERE k=?').get(k)?.v as string | undefined) ?? null; }
  gravarMeta(k: string, v: string) { this.db.prepare('INSERT OR REPLACE INTO meta VALUES(?,?)').run(k, v); }
}

export function lerTreinos(pasta: string): CasoTreino[] {
  return existsSync(pasta) ? readdirSync(pasta).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(pasta, f), 'utf8')) as CasoTreino) : [];
}
