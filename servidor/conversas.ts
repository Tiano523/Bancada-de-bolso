/** Atendimentos no banco: recebe uma mensagem, decide a resposta e grava tudo em uma transação. */
import { randomUUID } from 'node:crypto';
import { aplicarTurno, fichaVazia, receber, tentativaAtual, type Envio, type Ficha, type Turno } from '../compartilhado/conversa';
import { responderGuiado, rotuloOpcao, turnoEmergencia } from '../compartilhado/guiado';
import { codigosEm, conferir, garantir, rotuloResposta, type Contexto } from '../compartilhado/politica';
import { pedidoConversa } from '../compartilhado/prompt-conversa';
import { ocultarDados } from '../compartilhado/texto';
import { buscar, type Achado } from './acervo';
import type { Deps } from './atualizador';
import { ErroIa } from './ia';
import { prepararFoto } from './leitor-imagem';
import type { Conexao, Sql } from './sql';

export class ErroCaso extends Error { constructor(msg: string, public status: 404 | 409) { super(msg); } }
export type Modo = 'ia' | 'guiado';
export interface EnvioServidor extends Omit<Envio, 'fotos'> { fotos: Buffer[]; reter?: boolean; modo?: 'guiado' }
export interface MensagemSalva { id: string; ordem: number; envio: Envio; turno: Turno | null; modo: Modo | null; aviso: string | null; situacao: 'processando' | 'respondida' | 'falhou'; em: string; fotos: { id: string; disponivel: boolean }[]; refs: Ref[] }
export interface Ref { ref: string; titulo: string; url: string | null; versao: number | null; lidaEm: string | null; revogada?: boolean }
export interface CasoCompleto { id: string; titulo: string; ficha: Ficha; equipamentoId: string | null; criadoEm: string; atualizadoEm: string; mensagens: MensagemSalva[] }
const j = (v: unknown) => JSON.stringify(v);
const iso = (d: unknown) => (d ? new Date(d as string).toISOString() : null);

/* ---------- Leitura ---------- */

async function lerFicha(s: Sql, id: string): Promise<Ficha> {
  const a = (await s.q('SELECT estado, objetivo, resto FROM atendimentos WHERE id=$1', [id]))[0]!;
  const [fatos, hip, ten] = [await s.q('SELECT * FROM fatos WHERE atendimento_id=$1 ORDER BY ordem', [id]), await s.q('SELECT * FROM hipoteses WHERE atendimento_id=$1 ORDER BY ordem', [id]), await s.q('SELECT * FROM tentativas WHERE atendimento_id=$1 ORDER BY ordem', [id])];
  return { ...fichaVazia(), ...a.resto, estado: a.estado, objetivo: a.objetivo,
    fatos: fatos.map((f) => ({ id: f.id, chave: f.chave, rotulo: f.rotulo, valor: f.valor, origem: f.origem, mensagemId: f.mensagem_id, estado: f.estado, ...(f.motivo ? { motivo: f.motivo } : {}) })),
    hipoteses: hip.map((h) => ({ id: h.id, titulo: h.titulo, area: h.area, situacao: h.situacao, aFavor: h.a_favor, contra: h.contra, baseadaEm: h.baseada_em, mudanca: h.mudanca })),
    tentativas: ten.map((t) => ({ id: t.id, ordem: t.ordem, chave: t.chave, titulo: t.titulo, tipo: t.tipo, efeito: t.efeito, estado: t.estado, resultado: t.resultado, nota: t.nota, baseadaEm: t.baseada_em })) };
}
async function gravarFicha(s: Sql, id: string, f: Ficha) {
  const { fatos, hipoteses, tentativas, estado, objetivo, ...resto } = f;
  await s.q("UPDATE atendimentos SET estado=$2, objetivo=$3, resto=$4, titulo=CASE WHEN titulo='' THEN left($3,120) ELSE titulo END, atualizado_em=now() WHERE id=$1", [id, estado, objetivo, j(resto)]);
  await s.q(`INSERT INTO fatos SELECT $1, x->>'id', (x->>'ordem')::int, x->>'chave', x->>'rotulo', x->>'valor', x->>'origem', x->>'mensagemId', x->>'estado', x->>'motivo' FROM jsonb_array_elements($2::jsonb) x
    ON CONFLICT(atendimento_id,id) DO UPDATE SET valor=excluded.valor, estado=excluded.estado, motivo=excluded.motivo`, [id, j(fatos.map((x, ordem) => ({ ...x, ordem })))]);
  await s.q(`INSERT INTO hipoteses SELECT $1, x->>'id', (x->>'ordem')::int, x->>'titulo', x->>'area', x->>'situacao', x->'aFavor', x->'contra', x->'baseadaEm', x->>'mudanca' FROM jsonb_array_elements($2::jsonb) x
    ON CONFLICT(atendimento_id,id) DO UPDATE SET titulo=excluded.titulo, area=excluded.area, situacao=excluded.situacao, a_favor=excluded.a_favor, contra=excluded.contra, baseada_em=excluded.baseada_em, mudanca=excluded.mudanca`, [id, j(hipoteses.map((x, ordem) => ({ ...x, ordem })))]);
  await s.q(`INSERT INTO tentativas SELECT $1, x->>'id', (x->>'ordem')::int, x->>'chave', x->>'titulo', x->>'tipo', x->>'efeito', x->>'estado', x->>'resultado', x->>'nota', x->'baseadaEm' FROM jsonb_array_elements($2::jsonb) x
    ON CONFLICT(atendimento_id,id) DO UPDATE SET titulo=excluded.titulo, efeito=excluded.efeito, estado=excluded.estado, resultado=excluded.resultado, nota=excluded.nota`, [id, j(tentativas)]);
}
async function lerMensagens(c: Conexao, id: string): Promise<MensagemSalva[]> {
  const ms = await c.q('SELECT * FROM mensagens WHERE atendimento_id=$1 ORDER BY ordem', [id]);
  const fotos = await c.q('SELECT a.id, a.mensagem_id, a.dados IS NOT NULL AS disponivel FROM anexos a JOIN mensagens m ON m.id=a.mensagem_id WHERE m.atendimento_id=$1 ORDER BY a.ordem', [id]);
  // Uma orientação cuja ficha foi suspensa depois aparece marcada quando o caso é reaberto.
  const refs = await c.q(`SELECT r.*, EXISTS(SELECT 1 FROM fichas f WHERE f.id=r.ref AND f.atual AND f.estado='suspenso') OR EXISTS(SELECT 1 FROM fontes o WHERE o.suspensa AND o.id=split_part(r.ref,'#',1)) AS revogada
    FROM referencias_usadas r JOIN mensagens m ON m.id=r.mensagem_id WHERE m.atendimento_id=$1`, [id]);
  return ms.map((m) => ({ id: m.id, ordem: m.ordem, envio: m.envio, turno: m.turno, modo: m.modo, aviso: m.aviso, situacao: m.situacao, em: iso(m.criado_em)!,
    fotos: fotos.filter((f) => f.mensagem_id === m.id).map((f) => ({ id: f.id, disponivel: f.disponivel })),
    refs: refs.filter((r) => r.mensagem_id === m.id).map((r) => ({ ref: r.ref, titulo: r.titulo, url: r.url, versao: r.versao, lidaEm: iso(r.lida_em), revogada: r.revogada })) }));
}
export async function lerCaso(c: Conexao, usuarioId: string, id: string): Promise<CasoCompleto> {
  const a = (await c.q('SELECT * FROM atendimentos WHERE id=$1 AND usuario_id=$2', [id, usuarioId]))[0];
  if (!a) throw new ErroCaso('Atendimento não encontrado.', 404);
  return { id, titulo: a.titulo, equipamentoId: a.equipamento_id, criadoEm: iso(a.criado_em)!, atualizadoEm: iso(a.atualizado_em)!, ficha: await lerFicha(c, id), mensagens: await lerMensagens(c, id) };
}
export const listarCasos = (c: Conexao, usuarioId: string) => c.q('SELECT id, titulo, estado, equipamento_id AS "equipamentoId", criado_em AS "criadoEm", atualizado_em AS "atualizadoEm" FROM atendimentos WHERE usuario_id=$1 ORDER BY atualizado_em DESC LIMIT 500', [usuarioId]);
/** Fotos vencidas somem do banco; a descrição e os textos lidos ficam na conversa. */
export const limparAnexos = (c: Conexao) => c.q('UPDATE anexos SET dados=NULL WHERE dados IS NOT NULL AND NOT reter AND expira_em < now()');

/* ---------- Envio ---------- */

const emCurso = new Map<string, Promise<MensagemSalva>>();
/** Reenviar a mesma mensagem devolve a mesma resposta. */
export function enviar(d: Deps, usuarioId: string, casoId: string, e: EnvioServidor): Promise<MensagemSalva> {
  const k = `${usuarioId}:${e.id}`;
  let p = emCurso.get(k);
  if (!p) emCurso.set(k, p = processar(d, usuarioId, casoId, e).finally(() => emCurso.delete(k)));
  return p;
}

async function processar(d: Deps, usuarioId: string, casoId: string, e: EnvioServidor): Promise<MensagemSalva> {
  const { c } = d.banco;
  const envio: Envio = { id: e.id, texto: e.texto, fotos: e.fotos.length, tentativaId: e.tentativaId ?? null, resultado: e.resultado ?? null, opcao: e.opcao ?? null };
  const repetida = await c.tx(async (s) => {
    await s.q('INSERT INTO atendimentos(id,usuario_id) VALUES($1,$2) ON CONFLICT(id) DO NOTHING', [casoId, usuarioId]);
    const a = (await s.q('SELECT usuario_id FROM atendimentos WHERE id=$1 FOR UPDATE', [casoId]))[0]!;
    if (a.usuario_id !== usuarioId) throw new ErroCaso('Atendimento não encontrado.', 404);
    // Se o servidor caiu no meio de uma resposta, a mensagem volta a aceitar nova tentativa.
    await s.q("UPDATE mensagens SET situacao='falhou' WHERE atendimento_id=$1 AND situacao='processando' AND processando_desde < now() - interval '4 minutes'", [casoId]);
    const m = (await s.q('SELECT situacao, atendimento_id FROM mensagens WHERE id=$1', [e.id]))[0];
    if (m && m.atendimento_id !== casoId) throw new ErroCaso('Esta mensagem pertence a outro atendimento.', 409);
    if (m?.situacao === 'respondida') return true;
    if ((await s.q("SELECT 1 FROM mensagens WHERE atendimento_id=$1 AND situacao='processando'", [casoId])).length) throw new ErroCaso('O Faro ainda está respondendo a mensagem anterior.', 409);
    if (m) { await s.q("UPDATE mensagens SET situacao='processando', processando_desde=now() WHERE id=$1", [e.id]); return false; }
    await s.q("INSERT INTO mensagens(id,atendimento_id,ordem,envio,situacao) SELECT $1,$2,coalesce(max(ordem),0)+1,$3,'processando' FROM mensagens WHERE atendimento_id=$2", [e.id, casoId, j({ ...envio, texto: ocultarDados(envio.texto) })]);
    return false;
  });
  if (!repetida) try { await responder(d, casoId, { ...envio, texto: ocultarDados(envio.texto) }, e); } catch (x) {
    await c.q("UPDATE mensagens SET situacao='falhou' WHERE id=$1 AND situacao='processando'", [e.id]);
    throw x;
  }
  return (await lerMensagens(c, casoId)).find((m) => m.id === e.id)!;
}

const texto = (m: MensagemSalva): { de: 'pessoa' | 'faro'; texto: string }[] => [
  { de: 'pessoa', texto: [m.envio.texto || (m.envio.opcao ? rotuloResposta(rotuloOpcao(m.envio.opcao)) : ''), m.envio.fotos ? `[${m.envio.fotos} foto(s)${m.turno?.tela.descricao ? `: ${m.turno.tela.descricao}` : ', não analisada(s)'}]` : ''].filter(Boolean).join(' ') },
  ...(m.turno ? [{ de: 'faro' as const, texto: [m.turno.resposta_direta, m.turno.entendi, m.turno.passo.titulo && `Passo: ${m.turno.passo.titulo}. ${m.turno.passo.instrucoes.join(' ')}`].filter(Boolean).join(' ') }] : []),
];

async function responder(d: Deps, casoId: string, envio: Envio, e: EnvioServidor) {
  const { c } = d.banco;
  const antes = await lerFicha(c, casoId), historico = (await lerMensagens(c, casoId)).filter((m) => m.id !== e.id);
  const recebida = receber(antes, envio);
  const fotos = await Promise.all(e.fotos.map(prepararFoto));
  const acervo = { guias: await d.banco.guias(), fichas: await d.banco.fichas() };
  let turno: Turno | null = null, modo: Modo = 'guiado', aviso: string | null = null, guiado = recebida.guiado, achados: Achado[] = [], analisadas: string[] = [];

  if (recebida.perigo) turno = turnoEmergencia(recebida.perigo);
  else if (d.ia && e.modo !== 'guiado') {
    try {
      // Fotos mandadas enquanto a IA estava fora entram agora; a última já vista vai junto para comparar.
      const guardadas = await c.q("SELECT a.id, a.dados, a.analisada FROM anexos a JOIN mensagens m ON m.id=a.mensagem_id WHERE m.atendimento_id=$1 AND m.id<>$2 AND a.dados IS NOT NULL ORDER BY m.ordem, a.ordem", [casoId, e.id]);
      const atrasadas = guardadas.filter((g) => !g.analisada).slice(-3), ultima = fotos.length + atrasadas.length ? guardadas.filter((g) => g.analisada).at(-1) : undefined;
      const lidas = await Promise.all(atrasadas.map((g) => prepararFoto(Buffer.from(g.dados))));
      const novas = [...lidas, ...fotos];
      const r = await perguntar(d, recebida, { ...envio, fotos: novas.length }, historico, novas.map((f) => f.jpeg), ultima ? Buffer.from(ultima.dados) : null, novas.some((f) => f.codigos) ? [...new Set(novas.flatMap((f) => f.codigos ?? []))] : null);
      turno = r.turno; achados = r.achados; modo = 'ia'; analisadas = atrasadas.map((g) => g.id);
    } catch (x) {
      if (!(x instanceof ErroIa)) throw x;
      aviso = `Análise por IA indisponível. ${x.message}`;
    }
  } else if (e.modo !== 'guiado') aviso = 'Análise por IA indisponível neste servidor.';
  if (!turno) {
    const g = responderGuiado(recebida, envio, acervo);
    guiado = g.guiado;
    const ctx: Contexto = { envio, ditoPelaPessoa: dito(historico, envio), refsValidas: new Set(g.turno.passo.refs), codigosOcr: null, roteiroConferido: g.roteiroConferido };
    // Sem IA a foto não foi vista: as regras sobre imagem ignorada não se aplicam.
    turno = garantir(g.turno, conferir(g.turno, recebida, ctx).filter((v) => v.regra !== 'imagem_ignorada'), recebida, ctx);
  }
  const { ficha } = aplicarTurno({ ...recebida, guiado }, turno, e.id);
  ficha.fichasUsadas = [...new Set([...ficha.fichasUsadas, ...turno.passo.refs])].slice(-40);
  await c.tx(async (s) => {
    await gravarFicha(s, casoId, ficha);
    await s.q("UPDATE mensagens SET turno=$2, modo=$3, aviso=$4, situacao='respondida' WHERE id=$1", [e.id, j(turno), modo, aviso]);
    await s.q('DELETE FROM anexos WHERE mensagem_id=$1', [e.id]);
    for (const [i, f] of fotos.entries()) await s.q("INSERT INTO anexos(id,mensagem_id,ordem,tipo,dados,analisada,reter,expira_em) VALUES($1,$2,$3,'image/jpeg',$4,$5,$6,now() + interval '24 hours')", [randomUUID(), e.id, i, f.jpeg, modo === 'ia', Boolean(e.reter)]);
    if (analisadas.length) await s.q('UPDATE anexos SET analisada=true WHERE id = ANY($1::uuid[])', [analisadas]);
    for (const r of new Set(turno!.passo.refs)) {
      const a = achados.find((x) => x.ref === r || x.url === r), f = acervo.fichas.find((x) => x.id === r), g = r.startsWith('guia:') ? acervo.guias.find((x) => `guia:${x.id}` === r) : null;
      await s.q('INSERT INTO referencias_usadas VALUES($1,$2,$3,$4,$5,$6)', [e.id, r, a?.titulo ?? f?.titulo ?? (g ? `Guia do FaroPC: ${g.titulo}` : r), a?.url ?? f?.url ?? (r.startsWith('https://') ? r : null), a?.versao || (f?.versao ?? g?.versao ?? null), a?.lidaEm ?? f?.lidaEm ?? null]);
    }
  });
}
const dito = (h: MensagemSalva[], e: Envio) => [...h.map((m) => m.envio.texto), e.texto].join('\n');

const paraTexto = (l: Achado[]) => (l.length ? l.map((a) => `[${a.ref}] ${a.titulo} (${a.responsavel}; vale para ${a.valePara}${a.compat === 'falta' ? `; FALTA saber ${a.falta} para confirmar que se aplica` : ''}; ${a.lidaEm ? `lido em ${a.lidaEm.slice(0, 10)}` : 'ainda não relido pelo servidor'})\n${a.url}\n${a.texto}`).join('\n\n') : 'Nada encontrado. Declare a lacuna se ela importar.');

async function perguntar(d: Deps, f: Ficha, envio: Envio, historico: MensagemSalva[], fotos: Buffer[], anterior: Buffer | null, codigosOcr: string[] | null): Promise<{ turno: Turno; achados: Achado[] }> {
  const achados: Achado[] = [], refs = new Set<string>();
  const procurar = async (consulta: string) => {
    const l = await buscar(d.banco, consulta, f.equipamento);
    for (const a of l) { refs.add(a.ref); refs.add(a.url); if (!achados.some((x) => x.ref === a.ref)) achados.push(a); }
    return paraTexto(l);
  };
  const base = await procurar([envio.texto, f.objetivo, ...(codigosOcr ?? []), f.tela?.descricao ?? '', ...f.fatos.filter((x) => x.estado === 'valido').slice(-4).map((x) => x.valor)].join(' '));
  const pedir = (correcoes?: string[]) => d.ia!.conversar({
    texto: pedidoConversa({ ficha: f, historico: historico.slice(-8).flatMap(texto), envio, acervo: base, codigosOcr, fotoAnterior: Boolean(anterior), ...(correcoes ? { correcoes } : {}) }),
    fotos, anterior, buscar: procurar,
  });
  const checar = (r: { turno: Turno; urls: { url: string; titulo: string }[] }) => {
    for (const u of r.urls) { refs.add(u.url); if (!achados.some((a) => a.url === u.url)) achados.push({ ref: u.url, tipo: 'trecho', titulo: u.titulo, texto: '', url: u.url, responsavel: new URL(u.url).hostname, versao: 0, lidaEm: new Date().toISOString(), valePara: '', compat: 'sim' }); }
    const ctx: Contexto = { envio, ditoPelaPessoa: dito(historico, envio), refsValidas: refs, codigosOcr, codigosAcervo: new Set(achados.flatMap((a) => codigosEm(`${a.titulo} ${a.texto}`))) };
    return { ctx, v: conferir(r.turno, f, ctx) };
  };
  let r = await pedir(), k = checar(r);
  // Uma nova chance com o motivo da recusa; se insistir, o código troca o passo por um seguro.
  if (k.v.length) { r = await pedir(k.v.map((v) => v.detalhe)); k = checar(r); }
  if (k.v.length) console.warn('[regras]', k.v.map((v) => v.regra).join(', '));
  return { turno: garantir(r.turno, k.v, f, k.ctx), achados };
}

/* ---------- Resumo para o técnico ---------- */

export function resumoTecnico(k: CasoCompleto): string {
  const f = k.ficha, l = (t: string, xs: string[]) => (xs.length ? `${t}\n${xs.map((x) => `- ${x}`).join('\n')}\n` : '');
  const aberta = tentativaAtual(f);
  const R: Record<string, string> = { funcionou: 'funcionou', igual: 'continuou igual', mudou: 'mudou' };
  return [`RESUMO DO ATENDIMENTO (FaroPC)\nAberto em ${k.criadoEm.slice(0, 10)}. Estado: ${f.estado.replace(/_/g, ' ')}.\n`,
    `Relato: ${f.objetivo || 'não informado'}\n`, l('Computador', Object.entries(f.equipamento).filter(([, v]) => v).map(([a, b]) => `${a}: ${b}`)),
    l('Fatos', f.fatos.filter((x) => x.estado === 'valido').map((x) => `${x.rotulo}: ${x.valor} (${x.origem})`)),
    l('Testes feitos', f.tentativas.filter((t) => t.estado === 'feita' && t.tipo !== 'pergunta').map((t) => `${t.titulo}: ${R[t.resultado ?? ''] ?? 'feito'}${t.nota ? `. ${t.nota}` : ''}`)),
    l('Não testado', f.tentativas.filter((t) => t.estado === 'nao_testada' || t.estado === 'em_andamento' || t === aberta).filter((t) => t.tipo !== 'pergunta').map((t) => t.titulo)),
    l('Hipóteses em aberto', f.hipoteses.filter((h) => ['suspeita', 'provavel', 'confirmada'].includes(h.situacao)).map((h) => `${h.titulo} (${h.situacao})${h.aFavor.length ? `: ${h.aFavor.join('; ')}` : ''}`)),
    l('Descartadas ou retiradas', f.hipoteses.filter((h) => ['descartada', 'invalidada'].includes(h.situacao)).map((h) => `${h.titulo}${h.mudanca ? `: ${h.mudanca}` : ''}`)),
    l('Outros problemas vistos', f.paralelos), `Cópia dos arquivos: ${{ desconhecido: 'não informada', sem_copia: 'há arquivos sem cópia', copia_conferida: 'conferida em outro aparelho', nada_importante: 'nada a salvar' }[f.guardas.dados]}.`].filter(Boolean).join('\n');
}
