/** Conteúdo comum: guias, fontes, fichas, execuções, uso. Nada aqui identifica uma pessoa ou um caso. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Escopo, FichaTecnica } from '../compartilhado/guiado';
import type { CasoTreino, Execucao, Guia, Proposta } from '../compartilhado/tipos';
import type { Conexao } from './sql';

export interface FonteAcervo { id: string; url: string; pagina: string; titulo: string; responsavel: string; leitor: string; autoridade: string; idioma: string; licenca: string | null; assuntos: string[]; escopo: Escopo }
export interface EstadoFonte extends FonteAcervo {
  guias: string[]; noAcervo: boolean; suspensa: boolean; situacao: 'nunca' | 'verificado' | 'falhou' | 'manual' | 'quebrado' | 'pendente'; motivo: string; hash: string | null; etag: string | null; modificado: string | null; versao: number; falhas: number;
  ultimaTentativa: string | null; ultimaLeitura: string | null; ultimaMudanca: string | null; proximaTentativa: string | null;
}
export interface Mudanca { id: string; fonteId: string; fonte: string; url: string; tipo: string; versao: number | null; resumo: string; diferenca: string; impacto: string[]; em: string }
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);
const j = (v: unknown) => JSON.stringify(v);

const deLinha = (r: any): EstadoFonte => ({
  id: r.id, url: r.url, pagina: r.pagina, titulo: r.titulo, responsavel: r.responsavel, leitor: r.leitor, autoridade: r.autoridade, idioma: r.idioma, licenca: r.licenca, assuntos: r.assuntos, escopo: r.escopo, guias: r.guias, noAcervo: r.no_acervo, suspensa: r.suspensa,
  situacao: r.situacao, motivo: r.motivo, hash: r.hash, etag: r.etag, modificado: r.modificado, versao: r.versao, falhas: r.falhas,
  ultimaTentativa: iso(r.ultima_tentativa), ultimaLeitura: iso(r.ultima_leitura), ultimaMudanca: iso(r.ultima_mudanca), proximaTentativa: iso(r.proxima_tentativa),
});

export class Banco {
  constructor(readonly c: Conexao) {}
  fechar() { return this.c.fechar(); }

  /** Carrega o conteúdo do pacote. O que já existe só muda por publicação ou por pacote de versão maior. */
  async semear(pastaGuias: string, pastaAcervo: string | null = null) {
    for (const f of readdirSync(pastaGuias).filter((x) => x.endsWith('.json'))) {
      const g = JSON.parse(readFileSync(join(pastaGuias, f), 'utf8')) as Guia;
      const a = await this.guia(g.id);
      if (!a || g.versao > a.versao) await this.publicar(g, 'Conteúdo do pacote do aplicativo');
    }
    if (!pastaAcervo || !existsSync(pastaAcervo)) return;
    for (const f of JSON.parse(readFileSync(join(pastaAcervo, 'fontes.json'), 'utf8')) as FonteAcervo[]) await this.cadastrarFonte(f, true);
    for (const f of JSON.parse(readFileSync(join(pastaAcervo, 'fichas.json'), 'utf8')) as (FichaTecnica & { revisao?: { estado: string; revisor: string; motivo: string } })[]) {
      const { revisao, versao = 1, ...dados } = f;
      const a = (await this.c.q('SELECT versao FROM fichas WHERE id=$1 AND atual', [f.id]))[0];
      if (!a || versao > a.versao) await this.publicarFicha({ ...dados, versao } as FichaTecnica, revisao?.estado ?? 'pendente', revisao?.motivo ?? 'Aguarda segunda conferência', revisao?.revisor ?? null);
    }
  }
  async cadastrarFonte(f: FonteAcervo, noAcervo: boolean, situacao: 'nunca' | 'pendente' = 'nunca'): Promise<boolean> {
    return (await this.c.q(`INSERT INTO fontes(id,url,pagina,titulo,responsavel,leitor,autoridade,idioma,licenca,assuntos,escopo,no_acervo,situacao) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
      ON CONFLICT(url) DO UPDATE SET no_acervo = fontes.no_acervo OR excluded.no_acervo, assuntos = CASE WHEN excluded.no_acervo THEN excluded.assuntos ELSE fontes.assuntos END,
        escopo = CASE WHEN excluded.no_acervo THEN excluded.escopo ELSE fontes.escopo END RETURNING (xmax = 0) AS nova`,
    [f.id, f.url, f.pagina, f.titulo, f.responsavel, f.leitor, f.autoridade, f.idioma, f.licenca, f.assuntos, j(f.escopo), noAcervo, situacao]))[0]!.nova;
  }
  /** Mantém as fontes citadas nos guias na mesma fila das demais. */
  async ligarFontesDosGuias(extras: { guiaId: string; fonte: Guia['fontes'][number] }[] = []) {
    const usos = new Map<string, { f: Guia['fontes'][number]; g: Set<string> }>();
    for (const g of await this.guias()) for (const f of g.fontes) { const u = usos.get(f.url) ?? { f, g: new Set() }; u.g.add(g.id); usos.set(f.url, u); }
    for (const e of extras) { const u = usos.get(e.fonte.url) ?? { f: e.fonte, g: new Set() }; u.g.add(e.guiaId); usos.set(e.fonte.url, u); }
    // O que nenhum guia cita mais sai da fila; o histórico fica.
    await this.c.q("UPDATE fontes SET guias='{}' WHERE cardinality(guias) > 0 AND NOT url = ANY($1::text[])", [[...usos.keys()]]);
    for (const [url, { f, g }] of usos) {
      await this.cadastrarFonte({ id: `guia:${[...g][0]}:${f.id}`, url, pagina: url, titulo: f.titulo, responsavel: f.responsavel, leitor: /\.pdf($|\?)/i.test(url) ? 'pdf' : 'html', autoridade: 'guia', idioma: 'pt', licenca: null, assuntos: [], escopo: {} }, false);
      await this.c.q('UPDATE fontes SET guias=$2 WHERE url=$1', [url, [...g]]);
    }
  }

  async guias(): Promise<Guia[]> { return (await this.c.q('SELECT dados FROM guias WHERE atual ORDER BY id')).map((r) => r.dados); }
  async guia(id: string): Promise<Guia | null> { return (await this.c.q('SELECT dados FROM guias WHERE id=$1 AND atual', [id]))[0]?.dados ?? null; }
  async versoes(id: string) { return (await this.c.q('SELECT versao, em, motivo, atual FROM guias WHERE id=$1 ORDER BY versao DESC', [id])).map((r) => ({ versao: r.versao as number, em: iso(r.em)!, motivo: r.motivo as string, atual: Number(r.atual) })); }
  async versao(id: string, v: number): Promise<Guia | null> { return (await this.c.q('SELECT dados FROM guias WHERE id=$1 AND versao=$2', [id, v]))[0]?.dados ?? null; }
  publicar(g: Guia, motivo: string) {
    return this.c.tx(async (s) => { await s.q('UPDATE guias SET atual=false WHERE id=$1 AND atual', [g.id]); await s.q('INSERT INTO guias(id,versao,dados,atual,motivo) VALUES($1,$2,$3,true,$4)', [g.id, g.versao, j(g), motivo]); });
  }
  /** Troca só a situação de revisão da versão atual (suspender ou liberar), sem criar versão. */
  async situacao(id: string, situacao: Guia['revisao']['situacao'], observacoes: string, revisor: string) {
    await this.c.q("UPDATE guias SET dados = jsonb_set(dados, '{revisao}', $2::jsonb) WHERE id=$1 AND atual", [id, j({ situacao, observacoes, revisor, em: new Date().toISOString() })]);
  }
  async proximaVersao(id: string): Promise<number> { return ((await this.c.q('SELECT max(versao) m FROM guias WHERE id=$1', [id]))[0]?.m ?? 0) + 1; }

  async fontes(): Promise<EstadoFonte[]> { return (await this.c.q('SELECT * FROM fontes ORDER BY id')).map(deLinha); }
  async fonte(url: string): Promise<EstadoFonte | null> { const r = (await this.c.q('SELECT * FROM fontes WHERE url=$1', [url]))[0]; return r ? deLinha(r) : null; }
  async textoAtual(fonteId: string): Promise<string | null> { return (await this.c.q('SELECT texto FROM documentos WHERE fonte_id=$1 ORDER BY versao DESC LIMIT 1', [fonteId]))[0]?.texto ?? null; }
  async anotarFonte(id: string, m: { situacao: EstadoFonte['situacao']; motivo?: string; leu?: boolean; proxima: string; etag?: string | null; modificado?: string | null }) {
    await this.c.q(`UPDATE fontes SET situacao=$2, motivo=$3, ultima_tentativa=now(), ultima_leitura=CASE WHEN $4 THEN now() ELSE ultima_leitura END, falhas=CASE WHEN $4 THEN 0 ELSE falhas+1 END, proxima_tentativa=$5,
      etag=CASE WHEN $4 THEN $6 ELSE etag END, modificado=CASE WHEN $4 THEN $7 ELSE modificado END WHERE id=$1`, [id, m.situacao, m.motivo ?? '', Boolean(m.leu), m.proxima, m.etag ?? null, m.modificado ?? null]);
  }

  async publicarFicha(f: FichaTecnica, estado: string, motivo: string, revisor: string | null) {
    await this.c.tx(async (s) => { await s.q('UPDATE fichas SET atual=false WHERE id=$1 AND atual', [f.id]); await s.q('INSERT INTO fichas(id,versao,fonte_id,dados,atual,estado,motivo,revisor) VALUES($1,$2,$3,$4,true,$5,$6,$7)', [f.id, f.versao ?? 1, f.fonte, j(f), estado, motivo, revisor]); });
  }
  /** `todas` inclui pendentes e suspensas, para a tela de acervo. O atendimento só recebe as revisadas. */
  async fichas(todas = false): Promise<FichaTecnica[]> {
    return (await this.c.q(`SELECT f.dados, f.estado, f.motivo, f.versao, o.pagina, o.ultima_leitura FROM fichas f JOIN fontes o ON o.id=f.fonte_id WHERE f.atual ${todas ? '' : "AND f.estado='revisado' AND NOT o.suspensa"} ORDER BY f.id`))
      .map((r) => ({ ...r.dados, versao: r.versao, estado: r.estado, motivoEstado: r.motivo, url: r.pagina, lidaEm: iso(r.ultima_leitura) }));
  }
  async estadoFicha(id: string, estado: 'pendente' | 'revisado' | 'suspenso', motivo: string, revisor: string) { await this.c.q('UPDATE fichas SET estado=$2, motivo=$3, revisor=$4 WHERE id=$1 AND atual', [id, estado, motivo, revisor]); }

  async registrarMudanca(m: { id: string; execucaoId: string | null; fonteId: string; tipo: string; versao: number | null; resumo: string; diferenca?: string; impacto?: string[] }) {
    await this.c.q('INSERT INTO mudancas(id,execucao_id,fonte_id,tipo,versao,resumo,diferenca,impacto) VALUES($1,$2,$3,$4,$5,$6,$7,$8)', [m.id, m.execucaoId, m.fonteId, m.tipo, m.versao, m.resumo, m.diferenca ?? '', j(m.impacto ?? [])]);
  }
  async mudancas(n = 60): Promise<Mudanca[]> {
    return (await this.c.q('SELECT m.*, o.titulo AS fonte, o.pagina, o.licenca FROM mudancas m JOIN fontes o ON o.id=m.fonte_id ORDER BY m.em DESC LIMIT $1', [n])).map((r) => ({ id: r.id, fonteId: r.fonte_id, fonte: r.fonte, url: r.pagina, tipo: r.tipo, versao: r.versao, resumo: r.resumo, diferenca: r.diferenca.slice(0, r.licenca ? 3000 : 600), impacto: r.impacto, em: iso(r.em)! }));
  }

  /** Reserva a execução. Devolve false se outra já roda ou se a chave do dia já foi usada, inclusive por outro processo. */
  async abrirExecucao(e: Execucao, chave: string): Promise<boolean> {
    await this.c.q("UPDATE execucoes SET fim=now(), dados=dados || '{\"resultado\":\"falhou\",\"detalhe\":\"Interrompida: o servidor parou no meio.\"}' WHERE fim IS NULL AND inicio < now() - interval '2 hours'");
    return (await this.c.q('INSERT INTO execucoes(id,chave,inicio,dados) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING RETURNING id', [e.id, chave, e.inicio, j(e)])).length > 0;
  }
  async gravarExecucao(e: Execucao) { await this.c.q('UPDATE execucoes SET fim=$2, dados=$3 WHERE id=$1', [e.id, e.fim, j(e)]); }
  async execucoes(n = 10): Promise<Execucao[]> { return (await this.c.q('SELECT dados FROM execucoes ORDER BY inicio DESC LIMIT $1', [n])).map((r) => r.dados); }

  async gravarProposta(p: Proposta) { await this.c.q('INSERT INTO propostas VALUES($1,$2,$3,$4) ON CONFLICT(id) DO UPDATE SET situacao=excluded.situacao, dados=excluded.dados', [p.id, p.criadaEm, p.situacao, j(p)]); }
  async proposta(id: string): Promise<Proposta | null> { return (await this.c.q('SELECT dados FROM propostas WHERE id=$1', [id]))[0]?.dados ?? null; }
  async propostas(n = 50): Promise<Proposta[]> { return (await this.c.q("SELECT dados FROM propostas ORDER BY (situacao='pendente') DESC, criada_em DESC LIMIT $1", [n])).map((r) => r.dados); }
  async pendentes(): Promise<number> { return (await this.c.q("SELECT count(*)::int n FROM propostas WHERE situacao='pendente'"))[0]!.n; }

  async registrarUso(u: { funcao: string; modelo: string; entrada: number; saida: number; buscas: number; usd: number }) { await this.c.q('INSERT INTO uso(funcao,modelo,entrada,saida,buscas,usd) VALUES($1,$2,$3,$4,$5,$6)', [u.funcao, u.modelo, u.entrada, u.saida, u.buscas, u.usd]); }
  async uso(desde: string): Promise<{ chamadas: number; usd: number }> { const r = (await this.c.q('SELECT count(*)::int n, coalesce(sum(usd),0)::float8 usd FROM uso WHERE em>=$1', [desde]))[0]!; return { chamadas: r.n, usd: r.usd }; }
  async lacuna(termo: string) { await this.c.q('INSERT INTO lacunas(termo) VALUES($1) ON CONFLICT(termo) DO UPDATE SET vezes=lacunas.vezes+1, ultima=now()', [termo]); }
  async meta(k: string): Promise<string | null> { return (await this.c.q('SELECT v FROM meta WHERE k=$1', [k]))[0]?.v ?? null; }
  async gravarMeta(k: string, v: string) { await this.c.q('INSERT INTO meta VALUES($1,$2) ON CONFLICT(k) DO UPDATE SET v=excluded.v', [k, v]); }
}

export function lerTreinos(pasta: string): CasoTreino[] {
  return existsSync(pasta) ? readdirSync(pasta).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(join(pasta, f), 'utf8')) as CasoTreino) : [];
}
