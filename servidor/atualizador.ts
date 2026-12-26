/** Rotina de atualização da base. O agendador, o botão "Verificar agora" e a linha de comando chamam a mesma função. */
import { createHash, randomUUID } from 'node:crypto';
import { camposEditaveis } from '../compartilhado/ia';
import { validarGuia } from '../compartilhado/validador';
import type { Alteracao, Execucao, Fonte, Guia, Parecer, Proposta, Risco } from '../compartilhado/tipos';
import type { Banco } from './banco';
import type { Ia } from './ia';

export interface Vigiada { guiaId: string; fonte: Fonte }
export type Buscar = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; redirect: 'follow' }) => Promise<Response>;
export interface Deps { banco: Banco; ia: Ia | null; buscar?: Buscar; extras?: Vigiada[]; pausaMs?: number }

const AGENTE = 'BancadaDeBolso/0.1 (verificador pessoal de documentacao; 1 acesso por dia)';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const agora = () => new Date().toISOString();
let emCurso: Promise<Execucao> | null = null;

/** Duas chamadas simultâneas compartilham a mesma execução. */
export function executarVerificacao(d: Deps, origem: Execucao['origem']): Promise<Execucao> {
  emCurso ??= rodar(d, origem).finally(() => { emCurso = null; });
  return emCurso;
}

async function rodar(d: Deps, origem: Execucao['origem']): Promise<Execucao> {
  const { banco } = d;
  const ex: Execucao = { id: randomUUID(), origem, inicio: agora(), fim: null, resultado: null, verificadas: 0, falhas: [], manuais: [], propostas: [], detalhe: '' };
  banco.gravarMeta('ultima_tentativa', ex.inicio);
  banco.gravarExecucao(ex);
  const porUrl = new Map<string, Vigiada[]>();
  const todas = [...banco.guias().flatMap((g) => g.fontes.map((fonte) => ({ guiaId: g.id, fonte }))), ...(d.extras ?? [])];
  for (const v of todas) porUrl.set(v.fonte.url, [...(porUrl.get(v.fonte.url) ?? []), v]);
  const robos = new Map<string, string[]>();
  const nota = (v: Vigiada[]) => `${v[0]!.fonte.responsavel}: ${v[0]!.fonte.titulo}`;

  for (const [url, usos] of porUrl) {
    try {
      const r = await lerPagina(d, url, robos);
      if (r.tipo === 'manual') { ex.manuais.push({ fonteId: nota(usos), motivo: r.motivo }); continue; }
      const antes = banco.fonte(url);
      if (r.tipo === 'quebrado') {
        const quebras = (antes?.quebras ?? 0) + 1;
        banco.gravarFonte({ url, hash: antes?.hash ?? '', texto: antes?.texto ?? '', etag: null, modificado: null, verificadoEm: antes?.verificadoEm ?? null, quebras });
        ex.falhas.push({ fonteId: nota(usos), motivo: `link quebrado (${r.status})` });
        if (quebras === 2) for (const u of usos) propor(d, ex, u, { tipo: 'link_quebrado', resumo: `O link "${u.fonte.titulo}" não abre há duas verificações. É preciso achar a nova página ou outra fonte.`, dif: '', trecho: `Resposta HTTP ${r.status}`, alteracoes: [], chave: `quebrado:${url}` });
        continue;
      }
      ex.verificadas++;
      if (r.tipo === 'igual') { banco.gravarFonte({ ...antes!, verificadoEm: agora(), quebras: 0 }); continue; }
      const hash = sha(r.texto);
      const base = { url, hash, texto: r.texto, etag: r.etag, modificado: r.modificado, quebras: 0 };
      if (antes?.hash && antes.hash !== hash) {
        const dif = diferencas(antes.texto, r.texto);
        // Se a análise falhar, o retrato antigo fica e a mudança reaparece na próxima execução.
        if (dif) for (const u of usos) await avaliarMudanca(d, ex, u, dif, r.texto, hash);
      }
      banco.gravarFonte({ ...base, verificadoEm: agora() });
    } catch (e) {
      ex.falhas.push({ fonteId: nota(usos), motivo: e instanceof Error ? e.message : 'falha de conexão' });
    }
  }

  ex.fim = agora();
  ex.resultado = ex.verificadas === 0 ? 'falhou' : ex.falhas.length ? 'parcial' : ex.propostas.length ? 'com_novidades' : 'sem_mudancas';
  ex.detalhe = `${ex.verificadas} de ${porUrl.size} fontes verificadas, ${ex.propostas.length} proposta(s), ${ex.falhas.length} falha(s), ${ex.manuais.length} para conferir à mão.`;
  if (ex.resultado === 'sem_mudancas' || ex.resultado === 'com_novidades') banco.gravarMeta('ultimo_sucesso', ex.fim);
  banco.gravarExecucao(ex);
  return ex;
}

type Leitura = { tipo: 'nova'; texto: string; etag: string | null; modificado: string | null } | { tipo: 'igual' } | { tipo: 'quebrado'; status: number } | { tipo: 'manual'; motivo: string };

async function lerPagina(d: Deps, url: string, robos: Map<string, string[]>): Promise<Leitura> {
  const buscar = d.buscar ?? (fetch as unknown as Buscar);
  const u = new URL(url);
  const pedir = (alvo: string, headers: Record<string, string> = {}) => buscar(alvo, { headers: { 'user-agent': AGENTE, 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.7', ...headers }, signal: AbortSignal.timeout(25_000), redirect: 'follow' });
  if (!robos.has(u.origin)) {
    let regras: string[] = [];
    try { const r = await pedir(`${u.origin}/robots.txt`); if (r.ok) regras = regrasRobots(await r.text()); } catch { /* sem robots.txt legível, segue com 1 acesso por dia */ }
    robos.set(u.origin, regras);
  } else await new Promise((r) => setTimeout(r, d.pausaMs ?? 1500));
  if (bloqueado(robos.get(u.origin)!, u.pathname + u.search)) return { tipo: 'manual', motivo: 'o site pede que robôs não leiam esta página' };

  const antes = d.banco.fonte(url);
  const h: Record<string, string> = {};
  if (antes?.hash && antes.etag) h['if-none-match'] = antes.etag;
  if (antes?.hash && antes.modificado) h['if-modified-since'] = antes.modificado;
  const r = await pedir(url, h);
  if (r.status === 304) return { tipo: 'igual' };
  if (r.status === 404 || r.status === 410) return { tipo: 'quebrado', status: r.status };
  if (r.status === 401 || r.status === 403 || r.status === 429) return { tipo: 'manual', motivo: `o site recusou a leitura automática (${r.status})` };
  if (!r.ok) throw new Error(`o site respondeu ${r.status}`);
  if (!/html|text|json|xml/.test(r.headers.get('content-type') ?? 'text/html')) return { tipo: 'manual', motivo: 'formato que o verificador não lê' };
  const texto = extrairTexto(await r.text());
  if (texto.length < 200) return { tipo: 'manual', motivo: 'a página só aparece no navegador' };
  return { tipo: 'nova', texto, etag: r.headers.get('etag'), modificado: r.headers.get('last-modified') };
}

export function regrasRobots(txt: string): string[] {
  const out: string[] = [];
  let vale = false, lendoAgentes = false;
  for (const l of txt.split('\n').map((x) => x.replace(/#.*/, '').trim())) {
    const [k, ...resto] = l.split(':');
    const v = resto.join(':').trim();
    if (/^user-agent$/i.test(k!)) { vale = lendoAgentes ? vale || v === '*' : v === '*'; lendoAgentes = true; continue; }
    if (l) lendoAgentes = false;
    if (vale && /^(dis)?allow$/i.test(k!) && v) out.push(`${/^dis/i.test(k!) ? '-' : '+'}${v}`);
  }
  return out;
}
/** Vale a regra mais longa que combina, como manda o padrão do robots.txt. */
export function bloqueado(regras: string[], caminho: string): boolean {
  let melhor = { n: -1, nega: false };
  for (const r of regras) {
    const p = r.slice(1);
    const re = new RegExp('^' + p.replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\$(?!$)/g, '\\$'));
    if (re.test(caminho) && p.length > melhor.n) melhor = { n: p.length, nega: r[0] === '-' };
  }
  return melhor.nega;
}

const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', nbsp: ' ', '#39': "'" };
export function extrairTexto(html: string): string {
  const miolo = /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ?? html;
  return miolo
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|template)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|li|h\d|tr|div|section|dt|dd)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (m, e: string) => ENT[e] ?? m)
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 200_000);
}

/** Linhas que saíram e entraram, ignorando trechos curtos, datas soltas e contadores. */
export function diferencas(antes: string, depois: string): string {
  const util = (t: string) => new Set(t.split('\n').filter((l) => l.length > 24 && /[a-zà-ÿ]{3}/i.test(l.replace(/\d+/g, ''))));
  const a = util(antes), b = util(depois);
  const fora = [...a].filter((l) => !b.has(l)).map((l) => `- ${l}`), novo = [...b].filter((l) => !a.has(l)).map((l) => `+ ${l}`);
  return [...fora, ...novo].join('\n').slice(0, 20_000);
}

async function avaliarMudanca(d: Deps, ex: Execucao, v: Vigiada, dif: string, texto: string, hash: string) {
  const g = d.banco.guia(v.guiaId);
  if (!g) return;
  const chave = `${v.guiaId}:${v.fonte.url}:${hash}`;
  if (d.banco.proposta(idProposta(chave))) return;
  const trecho = dif.split('\n').filter((l) => l.startsWith('+')).slice(0, 12).join('\n') || dif.slice(0, 800);
  if (!d.ia) {
    propor(d, ex, v, { tipo: 'mudanca', resumo: `A página "${v.fonte.titulo}" mudou. Sem IA configurada, a análise é manual.`, dif, trecho, alteracoes: [], chave, pareceres: [parecer('Verificador', 'automatico', 'pendente', 'Não havia revisor disponível. Nada foi publicado.')] });
    return;
  }
  const c = await d.ia.curar(g, v.fonte.titulo, dif);
  if (!c.afeta_guia && !c.duvida_seguranca) {
    propor(d, ex, v, { tipo: 'mudanca', resumo: c.resumo, dif, trecho, alteracoes: [], chave, situacao: 'rejeitada', pareceres: [parecer('Agente de curadoria', 'ia', 'bloqueada', 'A mudança não afeta o guia.')] });
    return;
  }
  const rev = await d.ia.revisar(g, v.fonte.titulo, texto.slice(0, 60_000), c);
  const duvida = c.duvida_seguranca || rev.duvida_seguranca;
  const p = propor(d, ex, v, { tipo: duvida ? 'duvida_seguranca' : 'mudanca', resumo: c.resumo, dif, trecho, alteracoes: c.alteracoes, chave,
    pareceres: [parecer('Agente de revisão técnica', 'ia', rev.decisao, `${rev.justificativa} Alternativa considerada: ${rev.explicacao_alternativa} Riscos: ${rev.riscos}`)] });
  if (duvida) { d.banco.situacao(g.id, 'suspenso', `Suspenso em ${ex.inicio.slice(0, 10)}: ${c.resumo}`, 'Agente de revisão técnica'); return; }
  const teste = testar(g, p.alteracoes);
  p.pareceres.push(teste.erros.length ? parecer('Teste dos caminhos', 'automatico', 'bloqueada', teste.erros.join('; ')) : parecer('Teste dos caminhos', 'automatico', 'aprovada', 'O guia alterado passou em todos os percursos.'));
  if (rev.decisao === 'bloqueada' || teste.erros.length) p.situacao = 'bloqueada';
  d.banco.gravarProposta(p);
  if (rev.decisao === 'aprovada' && !teste.erros.length && !p.exigeHumano && p.alteracoes.length) publicar(d.banco, p, 'Agente de revisão técnica');
}

const parecer = (revisor: string, tipo: Parecer['tipo'], decisao: Parecer['decisao'], justificativa: string): Parecer => ({ revisor, tipo, decisao, justificativa, em: agora() });
const idProposta = (chave: string) => sha(chave).slice(0, 16);

function propor(d: Deps, ex: Execucao, v: Vigiada, x: { tipo: Proposta['tipo']; resumo: string; dif: string; trecho: string; alteracoes: Alteracao[]; chave: string; situacao?: Proposta['situacao']; pareceres?: Parecer[] }): Proposta {
  const g = d.banco.guia(v.guiaId)!;
  const risco = riscoDe(g, x.alteracoes);
  const p: Proposta = {
    id: idProposta(x.chave), criadaEm: agora(), guiaId: v.guiaId, fonteId: v.fonte.id, tipo: x.tipo, resumo: x.resumo, diferencas: x.dif,
    evidencia: { url: v.fonte.url, trecho: x.trecho, consultadoEm: agora() }, alteracoes: x.alteracoes, risco,
    exigeHumano: x.tipo !== 'mudanca' || risco !== 'baixo' || !x.alteracoes.length, situacao: x.situacao ?? 'pendente', pareceres: x.pareceres ?? [], simulada: ex.origem === 'demonstracao',
  };
  d.banco.gravarProposta(p);
  if (p.situacao === 'pendente') ex.propostas.push(p.id);
  return p;
}

/** O risco é calculado pelo código, nunca pela IA. Comando, alerta ou passo arriscado exige pessoa. */
export function riscoDe(g: Guia, alt: Alteracao[]): Risco {
  let r: Risco = 'baixo';
  for (const a of alt) {
    const [tipo, id, ...campo] = a.caminho.split('.');
    const passo = tipo === 'passos' ? g.passos.find((p) => p.id === id) : undefined;
    if (passo?.irreversivel || g.risco === 'alto') return 'alto';
    if (campo.includes('comando') || campo.includes('alerta') || passo?.comando || passo?.alerta || (passo && passo.risco !== 'baixo') || tipo === 'desfechos') r = 'medio';
    if (/apag|format|exclu|particion|bios|firmware|tomada|abrir|parafus|registro|regedit|diskpart/i.test(`${a.antes} ${a.depois}`)) r = 'medio';
  }
  return r;
}

export function aplicar(g: Guia, alt: Alteracao[]): Guia {
  const novo = structuredClone(g);
  const campos = camposEditaveis(g);
  for (const a of alt) {
    if (campos[a.caminho] === undefined) throw new Error(`campo não editável: ${a.caminho}`);
    if (campos[a.caminho] !== a.antes) throw new Error(`o texto atual de ${a.caminho} é diferente do esperado`);
    if (!a.depois.trim()) throw new Error(`texto vazio em ${a.caminho}`);
    const ps = a.caminho.split('.');
    let alvo = novo as unknown as Record<string, unknown>;
    if (ps[0] === 'passos' || ps[0] === 'desfechos') { const id = ps[1]; alvo = (novo[ps[0]] as { id: string }[]).find((x) => x.id === id) as unknown as Record<string, unknown>; ps.splice(0, 2); }
    while (ps.length > 1) alvo = alvo[ps.shift()!] as Record<string, unknown>;
    alvo[ps[0]!] = a.depois;
  }
  return novo;
}

function testar(g: Guia, alt: Alteracao[]): { erros: string[] } {
  try { return { erros: validarGuia(aplicar(g, alt)) }; } catch (e) { return { erros: [(e as Error).message] }; }
}

export function publicar(banco: Banco, p: Proposta, revisor: string): Guia {
  const g = banco.guia(p.guiaId);
  if (!g) throw new Error('guia não encontrado');
  const novo = aplicar(g, p.alteracoes);
  const erros = validarGuia(novo);
  if (erros.length) throw new Error(`o guia alterado não passou nos testes: ${erros[0]}`);
  novo.versao = banco.proximaVersao(g.id);
  novo.atualizadoEm = agora().slice(0, 10);
  novo.revisao = { situacao: 'aprovado', revisor, em: agora(), observacoes: p.resumo };
  banco.publicar(novo, `Proposta ${p.id}: ${p.resumo}`);
  p.situacao = 'publicada';
  banco.gravarProposta(p);
  banco.gravarMeta('ultima_publicacao', agora());
  return novo;
}

/** Decisão da pessoa. Aprovar sem alterações automáticas libera o guia como está ("conferi e continua válido"). */
export function decidir(banco: Banco, id: string, decisao: 'aprovar' | 'rejeitar', justificativa: string): Proposta {
  const p = banco.proposta(id);
  if (!p) throw new Error('proposta não encontrada');
  if (p.situacao !== 'pendente') throw new Error('esta proposta já foi decidida');
  if (justificativa.trim().length < 5) throw new Error('escreva a justificativa da decisão');
  p.pareceres.push(parecer('Você', 'humano', decisao === 'aprovar' ? 'aprovada' : 'bloqueada', justificativa));
  if (decisao === 'aprovar' && p.alteracoes.length) return publicar(banco, p, 'Revisão humana'), p;
  p.situacao = decisao === 'aprovar' ? 'publicada' : 'rejeitada';
  banco.gravarProposta(p);
  if (decisao === 'aprovar' && p.tipo === 'duvida_seguranca') banco.situacao(p.guiaId, 'aprovado', justificativa, 'Revisão humana');
  return p;
}

export function restaurar(banco: Banco, id: string, versao: number): Guia {
  const v = banco.versao(id, versao);
  if (!v) throw new Error('versão não encontrada');
  const novo = { ...structuredClone(v), versao: banco.proximaVersao(id), atualizadoEm: agora().slice(0, 10) };
  banco.publicar(novo, `Restaurada a partir da versão ${versao}`);
  banco.gravarMeta('ultima_publicacao', agora());
  return novo;
}
