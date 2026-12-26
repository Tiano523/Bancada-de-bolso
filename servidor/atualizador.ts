/** Rotina de atualização da base. O agendador, o botão "Verificar agora" e a linha de comando chamam a mesma função. */
import { createHash, randomUUID } from 'node:crypto';
import { camposEditaveis } from '../compartilhado/ia';
import { validarGuia } from '../compartilhado/validador';
import type { Alteracao, Execucao, Fonte, Guia, Parecer, Proposta, Risco } from '../compartilhado/tipos';
import { gravarDocumento } from './acervo';
import type { Banco, EstadoFonte } from './banco';
import type { Ia } from './ia';

export interface Vigiada { guiaId: string; fonte: Fonte }
export type Buscar = (url: string, init: { headers: Record<string, string>; signal: AbortSignal; redirect: 'follow' }) => Promise<Response>;
export interface Deps { banco: Banco; ia: Ia | null; buscar?: Buscar; extras?: Vigiada[]; pausaMs?: number; maxFontes?: number }

const AGENTE = 'FaroPC/3.0 (verificador pessoal de documentacao; 1 acesso por dia)';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const agora = () => new Date().toISOString();
let emCurso: Promise<Execucao> | null = null;

/** Duas chamadas simultâneas compartilham a mesma execução. */
export function executarVerificacao(d: Deps, origem: Execucao['origem'], chave: string = randomUUID()): Promise<Execucao> {
  emCurso ??= rodar(d, origem, chave).finally(() => { emCurso = null; });
  return emCurso;
}

async function rodar(d: Deps, origem: Execucao['origem'], chave: string): Promise<Execucao> {
  const { banco } = d;
  const ex: Execucao = { id: randomUUID(), origem, inicio: agora(), fim: null, resultado: null, verificadas: 0, falhas: [], manuais: [], propostas: [], detalhe: '' };
  if (!(await banco.abrirExecucao(ex, chave))) throw new Error('Outra verificação já está em andamento ou esta já foi feita.');
  await banco.gravarMeta('ultima_tentativa', ex.inicio);
  try { await percorrer(d, ex); } catch (e) {
    ex.falhas.push({ fonteId: 'rotina', motivo: e instanceof Error ? e.message : 'erro interno' });
  }
  ex.fim = agora();
  const total = ex.verificadas + ex.falhas.length + ex.manuais.length;
  ex.resultado = ex.verificadas === 0 ? 'falhou' : ex.falhas.length || ex.manuais.length ? 'parcial' : ex.propostas.length ? 'com_novidades' : 'sem_mudancas';
  ex.detalhe = `${ex.verificadas} de ${total} fontes lidas, ${ex.mudancas ?? 0} alteração(ões), ${ex.propostas.length} proposta(s), ${ex.falhas.length} falha(s), ${ex.manuais.length} para conferir à mão.`;
  if (ex.resultado === 'sem_mudancas' || ex.resultado === 'com_novidades') await banco.gravarMeta('ultimo_sucesso', ex.fim);
  await banco.gravarExecucao(ex);
  return ex;
}

/** Alertas e lacunas primeiro; depois o que está há mais tempo sem leitura. Fonte que falha espera cada vez mais. */
const urgente = (f: EstadoFonte) => (/conhecid|release-health|known/i.test(`${f.titulo} ${f.url}`) ? 0 : 1);
const espera = (falhas: number) => new Date(Date.now() + Math.min(7, 2 ** falhas) * 86_400_000 - 3_600_000).toISOString();

async function percorrer(d: Deps, ex: Execucao) {
  const { banco } = d;
  await banco.ligarFontesDosGuias(d.extras);
  const vez = (f: EstadoFonte) => (f.noAcervo || f.guias.length > 0) && f.situacao !== 'pendente' && !f.suspensa && (ex.origem !== 'agendada' || !f.falhas || !f.proximaTentativa || f.proximaTentativa <= agora());
  const fila = (await banco.fontes()).filter(vez).sort((x, y) => urgente(x) - urgente(y) || (x.ultimaLeitura ?? '').localeCompare(y.ultimaLeitura ?? '')).slice(0, d.maxFontes ?? 400);
  const robos = new Map<string, string[]>();
  const nota = (f: EstadoFonte) => `${f.responsavel}: ${f.titulo}`;
  // Uma fila por site, para não sobrecarregar nenhum; até seis sites ao mesmo tempo.
  const sites = [...Map.groupBy(fila, (f) => new URL(f.url).origin).values()];
  await Promise.all(Array.from({ length: 6 }, async () => {
    for (let l = sites.shift(); l; l = sites.shift()) for (const f of l) {
      try { await verificarFonte(d, ex, f, robos, nota(f)); } catch (e) {
        const motivo = e instanceof Error ? e.message : 'falha de conexão';
        ex.falhas.push({ fonteId: nota(f), motivo });
        await banco.anotarFonte(f.id, { situacao: 'falhou', motivo, proxima: espera(f.falhas + 1) });
      }
    }
  }));
}

async function verificarFonte(d: Deps, ex: Execucao, f: EstadoFonte, robos: Map<string, string[]>, nota: string) {
  const { banco } = d;
  const r = await lerPagina(d, f, robos);
  if (r.tipo === 'manual') { ex.manuais.push({ fonteId: nota, motivo: r.motivo }); await banco.anotarFonte(f.id, { situacao: 'manual', motivo: r.motivo, proxima: espera(f.falhas + 1) }); return; }
  if (r.tipo === 'quebrado') {
    await banco.anotarFonte(f.id, { situacao: 'quebrado', motivo: `link quebrado (${r.status})`, proxima: espera(f.falhas + 1) });
    ex.falhas.push({ fonteId: nota, motivo: `link quebrado (${r.status})` });
    if (f.situacao === 'quebrado') for (const g of f.guias) await propor(d, ex, g, f, { tipo: 'link_quebrado', resumo: `O link "${f.titulo}" não abre há duas verificações. É preciso achar a nova página ou outra fonte.`, dif: '', trecho: `Resposta HTTP ${r.status}`, alteracoes: [], chave: `quebrado:${f.url}` });
    return;
  }
  const lida = { situacao: 'verificado' as const, leu: true, proxima: espera(0), etag: r.tipo === 'nova' ? r.etag : f.etag, modificado: r.tipo === 'nova' ? r.modificado : f.modificado };
  ex.verificadas++;
  if (r.tipo === 'igual' || sha(r.texto) === f.hash) { await banco.anotarFonte(f.id, lida); return; }
  const hash = sha(r.texto), antes = f.hash ? await banco.textoAtual(f.id) : null;
  const dif = antes === null ? '' : diferencas(antes, r.texto);
  // Se a análise falhar, o texto antigo fica e a mudança reaparece na próxima execução.
  if (dif) for (const g of f.guias) await avaliarMudanca(d, ex, g, f, dif, r.texto, hash);
  if (f.leitor === 'indice_github') await descobrir(d, ex, f, r.texto);
  const versao = await gravarDocumento(banco, f.id, f.titulo, r.texto, hash);
  if (dif) {
    ex.mudancas = (ex.mudancas ?? 0) + 1;
    const impacto = await conferirFichas(banco, f, r.texto);
    await banco.registrarMudanca({ id: randomUUID(), execucaoId: ex.id, fonteId: f.id, tipo: 'alterado', versao, resumo: dif.split('\n').filter((l) => l[0] === '+').slice(0, 2).map((l) => l.slice(2, 260)).join(' ') || 'Trechos retirados do documento.', diferenca: dif, impacto });
  }
  await banco.anotarFonte(f.id, lida);
}

const plano = (t: string) => t.replace(/[*_`#>\\|[\]()]/g, ' ').replace(/[“”"']/g, '').replace(/\s+/g, ' ').toLowerCase();
/** Uma ficha só vale enquanto o trecho que a sustenta existir no documento. Se ele some, a ficha sai do atendimento. */
export async function conferirFichas(banco: Banco, f: EstadoFonte, texto: string): Promise<string[]> {
  const t = plano(texto), fora: string[] = [];
  for (const x of await banco.fichas(true)) if (x.fonte === f.id && x.estado !== 'suspenso' && !t.includes(plano(x.citacao).trim())) {
    await banco.estadoFicha(x.id, 'suspenso', 'O trecho que sustenta esta orientação saiu do documento.', 'Verificação automática');
    fora.push(`${x.titulo}: suspensa até nova revisão`);
  }
  return fora;
}

/** Documentos novos entram como pendentes: aparecem na cobertura, mas não orientam ninguém antes de uma pessoa liberar. */
async function descobrir(d: Deps, ex: Execucao, f: EstadoFonte, texto: string) {
  const repo = /api\.github\.com\/repos\/([^/]+\/[^/]+)\/contents\/([^?]*)/.exec(f.url);
  if (!repo) return;
  for (const l of texto.split('\n').slice(0, 300)) {
    const [nome, url] = l.split('\t');
    if (!nome || !url || !/\.(md|rst|txt)$/.test(nome) || /^(index|toc|readme)\./i.test(nome)) continue;
    const id = `novo:${sha(url).slice(0, 12)}`;
    if (await d.banco.cadastrarFonte({ id, url, pagina: `https://github.com/${repo[1]}/blob/HEAD/${repo[2]}/${nome}`, titulo: nome.replace(/[-_]/g, ' ').replace(/\.\w+$/, ''), responsavel: f.responsavel, leitor: 'markdown', autoridade: f.autoridade, idioma: f.idioma, licenca: f.licenca, assuntos: f.assuntos, escopo: f.escopo }, true, 'pendente') && f.hash)
      await d.banco.registrarMudanca({ id: randomUUID(), execucaoId: ex.id, fonteId: id, tipo: 'descoberto', versao: null, resumo: 'Documento novo no índice oficial. Aguarda liberação.' });
  }
}

type Leitura = { tipo: 'nova'; texto: string; etag: string | null; modificado: string | null } | { tipo: 'igual' } | { tipo: 'quebrado'; status: number } | { tipo: 'manual'; motivo: string };

async function lerPagina(d: Deps, f: EstadoFonte, robos: Map<string, string[]>): Promise<Leitura> {
  const buscar = d.buscar ?? (fetch as unknown as Buscar);
  const u = new URL(f.url);
  const pedir = (alvo: string, headers: Record<string, string> = {}) => buscar(alvo, { headers: { 'user-agent': AGENTE, 'accept-language': 'pt-BR,pt;q=0.9,en;q=0.7', ...headers }, signal: AbortSignal.timeout(25_000), redirect: 'follow' });
  if (!robos.has(u.origin)) {
    let regras: string[] = [];
    try { const r = await pedir(`${u.origin}/robots.txt`); if (r.ok) regras = regrasRobots(await r.text()); } catch { /* sem robots.txt legível, segue com 1 acesso por dia */ }
    robos.set(u.origin, regras);
  } else await new Promise((r) => setTimeout(r, d.pausaMs ?? 1000));
  if (bloqueado(robos.get(u.origin)!, u.pathname + u.search)) return { tipo: 'manual', motivo: 'o site pede que robôs não leiam esta página' };

  const h: Record<string, string> = {};
  if (f.hash && f.etag) h['if-none-match'] = f.etag;
  if (f.hash && f.modificado) h['if-modified-since'] = f.modificado;
  const r = await pedir(f.url, h);
  if (r.status === 304) return { tipo: 'igual' };
  if (r.status === 404 || r.status === 410) return { tipo: 'quebrado', status: r.status };
  if (r.status === 401 || r.status === 403 || r.status === 429) return { tipo: 'manual', motivo: `o site recusou a leitura automática (${r.status})` };
  if (!r.ok) throw new Error(`o site respondeu ${r.status}`);
  // shortcut: confia no tamanho que o site declara. Contar os bytes na leitura só se entrar fonte fora da lista oficial.
  if (Number(r.headers.get('content-length')) > 30e6) throw new Error('documento grande demais');
  const nova = (texto: string): Leitura => ({ tipo: 'nova', texto: texto.replace(/\0/g, ''), etag: r.headers.get('etag'), modificado: r.headers.get('last-modified') });
  if (f.leitor === 'indice_github') {
    const l = (await r.json()) as { name: string; type: string; download_url: string | null }[];
    if (!Array.isArray(l)) throw new Error('o índice veio fora do formato');
    return nova(l.filter((x) => x.type === 'file' && x.download_url).map((x) => `${x.name}\t${x.download_url}`).sort().join('\n'));
  }
  const tipo = r.headers.get('content-type') ?? 'text/html';
  let texto: string;
  if (f.leitor === 'pdf' || /pdf/.test(tipo)) {
    const { extractText } = await import('unpdf');
    texto = (await extractText(new Uint8Array(await r.arrayBuffer()))).text.map((t, i) => `## Página ${i + 1}\n${t}`).join('\n').slice(0, 400_000);
  } else if (/html/.test(tipo) || f.leitor === 'html') texto = extrairTexto(await r.text());
  else if (/text|json|xml/.test(tipo)) texto = limparMarkdown(await r.text());
  else return { tipo: 'manual', motivo: 'formato que o verificador não lê' };
  const motivo = naoEhConteudo(texto);
  return motivo ? { tipo: 'manual', motivo } : nova(texto);
}

/** Página de login, bloqueio ou erro com status 200 não conta como leitura. */
export function naoEhConteudo(texto: string): string | null {
  if (texto.length < 200) return 'a página só aparece no navegador';
  const t = texto.slice(0, 1500).toLowerCase();
  if (texto.length < 3000 && /access denied|verify you are (a )?human|are you a robot|captcha|enable javascript|just a moment|unusual traffic|acesso negado|request blocked/.test(t)) return 'o site devolveu uma página de bloqueio';
  if (texto.length < 3000 && /page not found|page (you requested )?(isn.t|is not) available|p[áa]gina n[ãa]o encontrada|error 404|content (is )?no longer available/.test(t)) return 'o site devolveu uma página de erro';
  if (texto.length < 2000 && /(sign in|log in|fa[çc]a login|entre na sua conta).{0,80}(continue|password|senha|account|continuar)/s.test(t)) return 'o site devolveu uma página de login';
  return null;
}
const limparMarkdown = (t: string) => t.replace(/^---\n[\s\S]*?\n---\n/, '').replace(/<!--[\s\S]*?-->/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\]\([^)]*\)/g, ']').replace(/^(.+)\n[=~^-]{4,}$/gm, '## $1').slice(0, 400_000);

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
    .replace(/<h([1-5])\b[^>]*>/gi, '\n## ')
    .replace(/<\/(p|li|h\d|tr|div|section|dt|dd)>|<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#?\w+);/g, (m, e: string) => ENT[e] ?? m)
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n').slice(0, 400_000);
}

/** Linhas que saíram e entraram, ignorando trechos curtos, datas soltas e contadores. */
export function diferencas(antes: string, depois: string): string {
  const util = (t: string) => new Set(t.split('\n').filter((l) => l.length > 24 && /[a-zà-ÿ]{3}/i.test(l.replace(/\d+/g, ''))));
  const a = util(antes), b = util(depois);
  const fora = [...a].filter((l) => !b.has(l)).map((l) => `- ${l}`), novo = [...b].filter((l) => !a.has(l)).map((l) => `+ ${l}`);
  return [...fora, ...novo].join('\n').slice(0, 20_000);
}

async function avaliarMudanca(d: Deps, ex: Execucao, guiaId: string, f: EstadoFonte, dif: string, texto: string, hash: string) {
  const g = await d.banco.guia(guiaId);
  if (!g) return;
  const chave = `${guiaId}:${f.url}:${hash}`;
  if (await d.banco.proposta(idProposta(chave))) return;
  const trecho = dif.split('\n').filter((l) => l.startsWith('+')).slice(0, 12).join('\n') || dif.slice(0, 800);
  if (!d.ia) {
    await propor(d, ex, guiaId, f, { tipo: 'mudanca', resumo: `A página "${f.titulo}" mudou. Sem IA configurada, a análise é manual.`, dif, trecho, alteracoes: [], chave, pareceres: [parecer('Verificador', 'automatico', 'pendente', 'Não havia revisor disponível. Nada foi publicado.')] });
    return;
  }
  const c = await d.ia.curar(g, f.titulo, dif);
  if (!c.afeta_guia && !c.duvida_seguranca) {
    await propor(d, ex, guiaId, f, { tipo: 'mudanca', resumo: c.resumo, dif, trecho, alteracoes: [], chave, situacao: 'rejeitada', pareceres: [parecer('Curadoria automática do Faro', 'ia', 'bloqueada', 'A mudança não afeta o guia.')] });
    return;
  }
  const rev = await d.ia.revisar(g, f.titulo, texto.slice(0, 60_000), c);
  const duvida = c.duvida_seguranca || rev.duvida_seguranca;
  const p = await propor(d, ex, guiaId, f, { tipo: duvida ? 'duvida_seguranca' : 'mudanca', resumo: c.resumo, dif, trecho, alteracoes: c.alteracoes, chave,
    pareceres: [parecer('Revisão automática do Faro', 'ia', rev.decisao, `${rev.justificativa} Alternativa considerada: ${rev.explicacao_alternativa} Riscos: ${rev.riscos}`)] });
  if (duvida) { await d.banco.situacao(g.id, 'suspenso', `Suspenso em ${ex.inicio.slice(0, 10)}: ${c.resumo}`, 'Revisão automática do Faro'); return; }
  const teste = testar(g, p.alteracoes);
  p.pareceres.push(teste.erros.length ? parecer('Teste dos caminhos', 'automatico', 'bloqueada', teste.erros.join('; ')) : parecer('Teste dos caminhos', 'automatico', 'aprovada', 'O guia alterado passou em todos os percursos.'));
  if (rev.decisao === 'bloqueada' || teste.erros.length) p.situacao = 'bloqueada';
  await d.banco.gravarProposta(p);
  if (rev.decisao === 'aprovada' && !teste.erros.length && !p.exigeHumano && p.alteracoes.length) await publicar(d.banco, p, 'Revisão automática do Faro');
}

const parecer = (revisor: string, tipo: Parecer['tipo'], decisao: Parecer['decisao'], justificativa: string): Parecer => ({ revisor, tipo, decisao, justificativa, em: agora() });
const idProposta = (chave: string) => sha(chave).slice(0, 16);

async function propor(d: Deps, ex: Execucao, guiaId: string, f: EstadoFonte, x: { tipo: Proposta['tipo']; resumo: string; dif: string; trecho: string; alteracoes: Alteracao[]; chave: string; situacao?: Proposta['situacao']; pareceres?: Parecer[] }): Promise<Proposta> {
  const g = (await d.banco.guia(guiaId))!;
  const risco = riscoDe(g, x.alteracoes);
  const p: Proposta = {
    id: idProposta(x.chave), criadaEm: agora(), guiaId, fonteId: g.fontes.find((x) => x.url === f.url)?.id ?? f.id, tipo: x.tipo, resumo: x.resumo, diferencas: x.dif,
    evidencia: { url: f.url, trecho: x.trecho, consultadoEm: agora() }, alteracoes: x.alteracoes, risco,
    exigeHumano: x.tipo !== 'mudanca' || risco !== 'baixo' || !x.alteracoes.length, situacao: x.situacao ?? 'pendente', pareceres: x.pareceres ?? [], simulada: ex.origem === 'demonstracao',
  };
  await d.banco.gravarProposta(p);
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

export async function publicar(banco: Banco, p: Proposta, revisor: string): Promise<Guia> {
  const g = await banco.guia(p.guiaId);
  if (!g) throw new Error('guia não encontrado');
  const novo = aplicar(g, p.alteracoes);
  const erros = validarGuia(novo);
  if (erros.length) throw new Error(`o guia alterado não passou nos testes: ${erros[0]}`);
  novo.versao = await banco.proximaVersao(g.id);
  novo.atualizadoEm = agora().slice(0, 10);
  novo.revisao = { situacao: 'aprovado', revisor, em: agora(), observacoes: p.resumo };
  await banco.publicar(novo, `Proposta ${p.id}: ${p.resumo}`);
  p.situacao = 'publicada';
  await banco.gravarProposta(p);
  await banco.gravarMeta('ultima_publicacao', agora());
  return novo;
}

/** Decisão da pessoa. Aprovar sem alterações automáticas libera o guia como está ("conferi e continua válido"). */
export async function decidir(banco: Banco, id: string, decisao: 'aprovar' | 'rejeitar', justificativa: string): Promise<Proposta> {
  const p = await banco.proposta(id);
  if (!p) throw new Error('proposta não encontrada');
  if (p.situacao !== 'pendente') throw new Error('esta proposta já foi decidida');
  if (justificativa.trim().length < 5) throw new Error('escreva a justificativa da decisão');
  p.pareceres.push(parecer('Você', 'humano', decisao === 'aprovar' ? 'aprovada' : 'bloqueada', justificativa));
  if (decisao === 'aprovar' && p.alteracoes.length) { await publicar(banco, p, 'Revisão humana'); return p; }
  p.situacao = decisao === 'aprovar' ? 'publicada' : 'rejeitada';
  await banco.gravarProposta(p);
  if (decisao === 'aprovar' && p.tipo === 'duvida_seguranca') await banco.situacao(p.guiaId, 'aprovado', justificativa, 'Revisão humana');
  return p;
}

export async function restaurar(banco: Banco, id: string, versao: number): Promise<Guia> {
  const v = await banco.versao(id, versao);
  if (!v) throw new Error('versão não encontrada');
  const novo = { ...structuredClone(v), versao: await banco.proximaVersao(id), atualizadoEm: agora().slice(0, 10) };
  await banco.publicar(novo, `Restaurada a partir da versão ${versao}`);
  await banco.gravarMeta('ultima_publicacao', agora());
  return novo;
}
