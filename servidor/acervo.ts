/** Acervo pesquisável: divide documentos em trechos, busca por código e por linguagem comum e filtra por compatibilidade. */
import { compatibilidade, descreve, type FichaTecnica } from '../compartilhado/guiado';
import { sinais } from '../compartilhado/leitura';
import { codigosEm } from '../compartilhado/politica';
import { normalizar, palavras } from '../compartilhado/texto';
import type { Turno } from '../compartilhado/conversa';
import type { Banco } from './banco';

export interface Achado { ref: string; titulo: string; texto: string; url: string; responsavel: string; versao: number; lidaEm: string | null; valePara: string; compat: 'sim' | 'falta'; falta?: string; tipo: 'ficha' | 'trecho' }

const COD_EXTRA = /\b(?:KB\d{6,8}|(?:BIOS|UEFI|DPC|IRQL|PXE)[-_][A-Z0-9_-]+|[A-Z]{2,}-?\d{2,}[A-Z0-9-]*)\b/g;
/** 0x0000007B e 0x7B são o mesmo código. */
const semZeros = (k: string) => k.replace(/^0X0+(?=[0-9A-F]{2})/, '0X');
export const codigosDe = (t: string) => [...new Set([...codigosEm(t), ...[...t.matchAll(COD_EXTRA)].map((m) => m[0].toUpperCase())].map(semZeros))].slice(0, 80);

/** Corta em seções pelos títulos; seções longas viram trechos de até ~1100 caracteres. */
export function trechosDe(texto: string): { titulo: string; texto: string }[] {
  const out: { titulo: string; texto: string }[] = [];
  let titulo = '', corpo = '';
  const fecha = () => { if (corpo.trim().length > 40) out.push({ titulo, texto: corpo.trim() }); corpo = ''; };
  for (const l of texto.split('\n')) {
    const t = /^#{1,5}\s+(.+)/.exec(l);
    if (t) { fecha(); titulo = t[1]!.replace(/[*`#]/g, '').trim().slice(0, 160); continue; }
    if (corpo.length + l.length > 1100) fecha();
    corpo += `${l.slice(0, 2000)}\n`;
  }
  fecha();
  return out.slice(0, 600);
}

/** Troca, em uma transação, a versão atual do documento e os trechos usados na busca. A versão anterior fica guardada. */
export async function gravarDocumento(b: Banco, fonteId: string, titulo: string, texto: string, hash: string): Promise<number> {
  return b.c.tx(async (s) => {
    const versao = ((await s.q('SELECT max(versao) m FROM documentos WHERE fonte_id=$1', [fonteId]))[0]?.m ?? 0) + 1;
    await s.q('INSERT INTO documentos(fonte_id,versao,hash,texto) VALUES($1,$2,$3,$4)', [fonteId, versao, hash, texto]);
    await indexar(s, fonteId, versao, titulo, texto);
    await s.q('UPDATE fontes SET versao=$2, hash=$3, ultima_mudanca=CASE WHEN $2>1 THEN now() ELSE ultima_mudanca END WHERE id=$1', [fonteId, versao, hash]);
    return versao;
  });
}
async function indexar(s: { q: Banco['c']['q'] }, fonteId: string, versao: number, titulo: string, texto: string) {
  await s.q('DELETE FROM trechos WHERE fonte_id=$1', [fonteId]);
  const l = trechosDe(texto);
  if (l.length) await s.q('INSERT INTO trechos(id,fonte_id,versao,titulo,texto,codigos) SELECT x->>0, $1, $2, x->>1, x->>2, ARRAY(SELECT jsonb_array_elements_text(x->3)) FROM jsonb_array_elements($3::jsonb) x',
    [fonteId, versao, JSON.stringify(l.map((t, i) => [`${fonteId}#${i + 1}`, `${titulo}: ${t.titulo}`, t.texto, codigosDe(`${t.titulo} ${t.texto}`)]))]);
}
export async function reindexar(b: Banco): Promise<number> {
  const l = await b.c.q('SELECT DISTINCT ON (d.fonte_id) d.fonte_id, d.versao, d.texto, f.titulo FROM documentos d JOIN fontes f ON f.id=d.fonte_id AND f.versao=d.versao ORDER BY d.fonte_id');
  for (const d of l) await b.c.tx((s) => indexar(s, d.fonte_id, d.versao, d.titulo, d.texto));
  return l.length;
}
/** Volta o documento a uma versão guardada, criando uma versão nova com aquele texto. */
export async function restaurarDocumento(b: Banco, fonteId: string, versao: number): Promise<number> {
  const d = (await b.c.q('SELECT d.texto, d.hash, f.titulo FROM documentos d JOIN fontes f ON f.id=d.fonte_id WHERE d.fonte_id=$1 AND d.versao=$2', [fonteId, versao]))[0];
  if (!d) throw new Error('versão não encontrada');
  return gravarDocumento(b, fonteId, d.titulo, d.texto, d.hash);
}

/** Da linguagem popular para os termos dos manuais, que quase sempre estão em inglês. */
const TERMOS: Record<string, string> = {
  inicio_travado: 'boot startup inicialização stuck hang loading fails start', logo_marca: 'POST logo firmware boot', windows_carregando: 'Windows loading boot startup spinning', apos_senha: 'sign-in logon black screen login', reparo_automatico: 'automatic repair startup repair recovery WinRE reparo',
  pedido_de_chave: 'BitLocker recovery key chave recuperação', atualizacao_andamento: 'Windows Update stuck update atualização', firmware_atualizando: 'BIOS firmware update flash capsule', erro_disco: 'hard drive disk error SMART failure disco', disco_nao_detectado: 'drive not detected storage NVMe SATA disco', sem_video: 'no display no signal video monitor vídeo',
  nao_liga: 'no power energia liga', desliga_sozinho: 'unexpected shutdown restart reinicia', quente: 'overheating thermal temperature temperatura', tela_azul: 'stop error blue screen bugcheck tela azul', lento: 'slow performance desempenho', sem_som: 'no sound audio áudio som', sem_rede: 'network wireless Wi-Fi internet rede',
  driver: 'driver Device Manager gerenciador dispositivos', usb_nao_reconhecido: 'USB device not recognized', bateria: 'battery bateria charging', teclado_mouse: 'keyboard mouse touchpad teclado', instalar_sistema: 'install installation media instalação', impressora: 'printer impressora spooler', relogio_errado: 'clock time RTC CMOS relógio', aplicativo_falha: 'application crash app aplicativo',
};

export async function buscar(b: Banco, consulta: string, eq: Turno['equipamento'], limite = 6): Promise<Achado[]> {
  const cods = codigosDe(consulta), ss = sinais(consulta);
  const termos = [...new Set([...palavras(consulta), ...ss.flatMap((s) => palavras(TERMOS[s] ?? ''))])].flatMap((w) => w.split('-')).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter((w) => w.length > 2).slice(0, 40);
  const achados: (Achado & { n: number })[] = [];
  const nq = normalizar(consulta);
  const doc = new Map((await b.fontes()).map((f) => [f.id, f]));
  for (const f of await b.fichas()) {
    const n = (f.codigos.some((c) => cods.includes(semZeros(c.toUpperCase())) || (c.length > 3 && nq.includes(normalizar(c)))) ? 12 : 0) + f.conceitos.filter((c) => ss.includes(c)).length * 3 + palavras(`${f.titulo} ${f.pergunta}`).filter((w) => termos.includes(w)).length * 0.6;
    const c = n >= 1.8 ? compatibilidade(f.escopo, eq) : null;
    if (c && c.ok !== 'nao') achados.push({ n, ref: f.id, tipo: 'ficha', titulo: f.titulo, texto: fichaEmTexto(f), url: f.url!, responsavel: doc.get(f.fonte)?.responsavel ?? '', versao: f.versao ?? 1, lidaEm: f.lidaEm ?? null, valePara: descreve(f.escopo), compat: c.ok, ...(c.campo ? { falta: c.campo } : {}) });
  }
  if (termos.length || cods.length) {
    const l = await b.c.q(`WITH c AS (SELECT to_tsquery('portuguese',$1) || to_tsquery('english',$1) AS q)
      SELECT t.id, t.titulo, t.texto, t.versao, t.fonte_id, ts_rank_cd(t.busca, c.q, 1) * 10 + cardinality(ARRAY(SELECT unnest(t.codigos) INTERSECT SELECT unnest($2::text[]))) * 12 AS n
      FROM trechos t JOIN fontes f ON f.id=t.fonte_id CROSS JOIN c WHERE NOT f.suspensa AND f.situacao<>'pendente' AND (t.busca @@ c.q OR t.codigos && $2::text[]) ORDER BY n DESC LIMIT 60`, [termos.join(' | ') || 'zzzz', cods]);
    const porFonte = new Map<string, number>();
    for (const t of l) {
      const f = doc.get(t.fonte_id)!, c = compatibilidade(f.escopo, eq), k = porFonte.get(f.id) ?? 0;
      if (c.ok === 'nao' || k >= 2) continue;
      // Página da Microsoft citada em guia vem sem escopo. Em máquina Linux só interessa se a pessoa falou de Windows.
      if (f.responsavel === 'Microsoft' && /linux/i.test(eq.sistema ?? '') && !nq.includes('windows')) continue;
      porFonte.set(f.id, k + 1);
      // Sem licença aberta, só um trecho curto sai do banco, sempre com o link.
      // O manual daquele modelo vale mais que uma dica geral.
      achados.push({ n: Number(t.n) + (f.escopo.modelo && c.ok === 'sim' ? 4 : 0), ref: t.id, tipo: 'trecho', titulo: t.titulo, texto: t.texto.slice(0, f.licenca ? 1100 : 400), url: f.pagina, responsavel: f.responsavel, versao: t.versao, lidaEm: f.ultimaLeitura, valePara: descreve(f.escopo), compat: c.ok, ...(c.campo ? { falta: c.campo } : {}) });
    }
  }
  const fichas = achados.filter((a) => a.tipo === 'ficha').sort((x, y) => y.n - x.n).slice(0, Math.ceil(limite / 2)), trechos = achados.filter((a) => a.tipo === 'trecho').sort((x, y) => y.n - x.n);
  const r = [...fichas, ...trechos.slice(0, limite - fichas.length)].map(({ n: _n, ...a }) => a);
  if (!r.length) for (const k of cods.filter((x) => codigosEm(x).length || /^(KB\d|BIOS|UEFI|DPC|IRQL|PXE)/.test(x)).slice(0, 3)) await b.lacuna(k);
  return r;
}
const fichaEmTexto = (f: FichaTecnica) => [`Trecho da fonte: “${f.citacao}”`, `A favor: ${f.a_favor.join(' ')}`, `Contra: ${f.contra.join(' ')}`, `Próximo teste: ${f.proximo_teste}`, ...f.resultados.map((r) => `Se ${r.se}: ${r.entao}`), `Parar se: ${f.parar_se}`, `Alternativa: ${f.alternativa}`, f.nao_aplica_se.length ? `Não vale se: ${f.nao_aplica_se.join('; ')}` : ''].filter(Boolean).join('\n');
