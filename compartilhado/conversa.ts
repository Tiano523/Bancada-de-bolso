/**
 * Núcleo da conversa. A ficha do caso guarda fatos, hipóteses e tentativas; cada turno do assistente a atualiza.
 * O mesmo código roda no servidor (com IA), no aparelho (modo offline) e nos testes.
 */
import { z } from 'zod';
import type { Evento } from './tipos';
import { normalizar, palavras, perigoNoTexto } from './texto';

/* ---------- Formato que a IA devolve e que o modo guiado também produz ---------- */

export const TELAS = ['sem_imagem', 'bios', 'menu_inicializacao', 'diagnostico_andamento', 'diagnostico_resultado', 'logo_marca', 'windows_carregando', 'atualizacao_andamento', 'firmware_atualizando', 'recuperacao', 'reparo_automatico', 'pedido_de_chave', 'login', 'area_de_trabalho', 'arquivos', 'instalador', 'tela_azul', 'mensagem_de_erro', 'tela_preta', 'peca_ou_cabo', 'outra'] as const;
export const AREAS = ['armazenamento', 'inicializacao', 'sistema', 'driver', 'configuracao', 'memoria', 'video', 'energia', 'temperatura', 'rede', 'audio', 'periferico', 'bateria', 'aplicativo', 'outra'] as const;
export const EFEITOS = ['nenhum', 'reinicia', 'desliga_forcado', 'altera_configuracao', 'altera_sistema', 'le_disco_intensamente', 'apaga_dados', 'atualiza_firmware', 'abre_equipamento', 'compra_peca'] as const;

export const esquemaTurno = z.object({
  entendi: z.string().describe('Uma ou duas frases com o que há de novo. Não repita a ficha.'),
  resposta_direta: z.string().nullable().describe('Resposta à pergunta que a pessoa fez agora, antes de retomar o caso. Null se não perguntou nada.'),
  tela: z.object({
    tipo: z.enum(TELAS), descricao: z.string(),
    papel: z.enum(['sem_imagem', 'resultado_da_tentativa', 'chegou_ao_menu', 'nova_evidencia', 'nao_da_para_saber']),
    qualidade: z.enum(['sem_imagem', 'boa', 'parcial', 'insuficiente']),
    falta_ver: z.string().nullable().describe('Região que precisa ficar mais clara ou entrar no enquadramento'),
  }),
  textos: z.array(z.object({ foto: z.number(), regiao: z.string(), literal: z.string(), leitura: z.enum(['clara', 'duvidosa']) })),
  fatos: z.array(z.object({
    chave: z.string().describe('snake_case curto e estável. Reuse a chave da ficha quando for o mesmo assunto.'), rotulo: z.string(), valor: z.string(),
    origem: z.enum(['relatado', 'visivel', 'testado']), corrige: z.boolean().describe('true se substitui um valor anterior que estava errado'),
  })),
  tentativa: z.object({
    id: z.string(), resultado: z.enum(['funcionou', 'igual', 'mudou', 'nao_conseguiu', 'em_andamento']), nota: z.string(),
  }).nullable().describe('Só se a mensagem ou a foto mostra o resultado de uma tentativa da ficha. Abrir um menu não é ter feito a ação.'),
  feito_antes: z.array(z.object({ chave: z.string(), titulo: z.string(), resultado: z.enum(['funcionou', 'igual', 'mudou']) })).describe('Testes que a pessoa conta que já fez por conta própria'),
  hipoteses: z.array(z.object({
    titulo: z.string(), area: z.enum(AREAS), situacao: z.enum(['suspeita', 'provavel', 'confirmada', 'descartada']),
    a_favor: z.array(z.string()), contra: z.array(z.string()), baseada_em: z.array(z.string()).describe('chaves dos fatos que sustentam'),
    mudanca: z.string().nullable().describe('O que mudou nela agora e por quê'),
  })).describe('Lista completa e atual. No máximo três não descartadas. Pode ser vazia.'),
  passo: z.object({
    tipo: z.enum(['pergunta', 'verificacao', 'acao', 'confirmar_solucao', 'encaminhar', 'nenhum']),
    chave: z.string().describe('nome canônico da ação em snake_case, igual para ações equivalentes'),
    titulo: z.string(), instrucoes: z.array(z.string()).describe('Uma única tentativa, em até quatro frases curtas'),
    esperado: z.string().nullable(), parar_se: z.string().nullable(), motivo: z.string(),
    risco: z.enum(['baixo', 'medio', 'alto']), efeito: z.enum(EFEITOS),
    como_reverter: z.string().nullable(), condicao_nova: z.string().nullable().describe('Se repete uma tentativa, o que mudou para justificar'),
    respostas: z.array(z.string()).describe('Até quatro respostas curtas adequadas a este passo'), refs: z.array(z.string()).describe('ids [F..] do acervo ou URLs que vieram da busca e sustentam o passo'),
  }),
  detalhes: z.object({ por_que_acontece: z.string(), descartar_outras: z.string(), limites: z.string() }),
  paralelos: z.array(z.string()).describe('Outros problemas vistos, separados do principal'),
  equipamento: z.object({ fabricante: z.string().nullable(), modelo: z.string().nullable(), sistema: z.string().nullable(), versao: z.string().nullable() }).describe('Só o que foi dito ou está legível'),
  encerrar: z.enum(['nao', 'resolvido', 'resolvido_causa_incerta', 'encaminhado']),
});
export type Turno = z.infer<typeof esquemaTurno>;

/* ---------- Ficha ---------- */

export interface Fato { id: string; chave: string; rotulo: string; valor: string; origem: 'relatado' | 'visivel' | 'testado'; mensagemId: string; estado: 'valido' | 'invalidado'; motivo?: string }
export interface HipoteseCaso { id: string; titulo: string; area: Turno['hipoteses'][number]['area']; situacao: 'suspeita' | 'provavel' | 'confirmada' | 'descartada' | 'invalidada'; aFavor: string[]; contra: string[]; baseadaEm: string[]; mudanca: string | null }
export interface Tentativa {
  id: string; ordem: number; chave: string; titulo: string; tipo: Turno['passo']['tipo']; efeito: Turno['passo']['efeito'];
  estado: 'proposta' | 'em_andamento' | 'feita' | 'nao_testada' | 'cancelada'; resultado: 'funcionou' | 'igual' | 'mudou' | null; nota: string; baseadaEm: string[];
}
/** Confirmações que só a pessoa dá, tocando em um botão. Nem a IA nem uma foto as preenchem. */
export interface Guardas { autorizado: boolean; dados: 'desconhecido' | 'sem_copia' | 'copia_conferida' | 'nada_importante'; alvo: boolean }
export type EstadoCaso = 'aberto' | 'confirmando' | 'resolvido' | 'resolvido_causa_incerta' | 'encaminhado' | 'emergencia';
export interface Ficha {
  objetivo: string; tarefa: boolean; estado: EstadoCaso; perigo: string | null;
  equipamento: Turno['equipamento']; tela: { tipo: Turno['tela']['tipo']; descricao: string; mensagemId: string } | null;
  fatos: Fato[]; hipoteses: HipoteseCaso[]; tentativas: Tentativa[]; paralelos: string[]; guardas: Guardas;
  /** Roteiro local em uso, se houver. Ele serve à conversa; a conversa pode largá-lo a qualquer momento. */
  guiado: { guiaId: string; eventos: Evento[] } | null; fichasUsadas: string[];
}
export const fichaVazia = (): Ficha => ({ objetivo: '', tarefa: false, estado: 'aberto', perigo: null, equipamento: { fabricante: null, modelo: null, sistema: null, versao: null }, tela: null, fatos: [], hipoteses: [], tentativas: [], paralelos: [], guardas: { autorizado: false, dados: 'desconhecido', alvo: false }, guiado: null, fichasUsadas: [] });

export type Resultado = 'funcionou' | 'igual' | 'mudou' | 'nao_conseguiu';
export const RESULTADOS: Record<Resultado, string> = { funcionou: 'Funcionou', igual: 'Continua igual', mudou: 'Mudou', nao_conseguiu: 'Não consegui' };
/** Mensagem da pessoa. `opcao` identifica um botão; `tentativaId` amarra a resposta ao passo certo. */
export interface Envio { id: string; texto: string; fotos: number; tentativaId?: string | null; resultado?: Resultado | null; opcao?: string | null }


export const validos = (f: Ficha) => f.fatos.filter((x) => x.estado === 'valido');
export const valor = (f: Ficha, chave: string) => validos(f).find((x) => x.chave === chave)?.valor;
export const tentativaAtual = (f: Ficha) => [...f.tentativas].reverse().find((t) => t.estado === 'proposta' || t.estado === 'em_andamento') ?? null;

export const SEM_PERIGO = 'Foi engano, não há perigo';
export const GUARDAS: Record<string, { rotulo: string; muda: Partial<Guardas> }> = {
  'guarda:autorizado': { rotulo: 'O dono autorizou', muda: { autorizado: true } },
  'guarda:nao_autorizado': { rotulo: 'Ainda não autorizou', muda: { autorizado: false } },
  'guarda:copia_conferida': { rotulo: 'Há cópia e eu abri em outro aparelho', muda: { dados: 'copia_conferida' } },
  'guarda:sem_copia': { rotulo: 'Há arquivos importantes sem cópia', muda: { dados: 'sem_copia' } },
  'guarda:nada_importante': { rotulo: 'Não há nada para salvar', muda: { dados: 'nada_importante' } },
  'guarda:alvo': { rotulo: 'Conferi modelo e tamanho: é este', muda: { alvo: true } },
  'guarda:alvo_incerto': { rotulo: 'Não tenho certeza', muda: { alvo: false } },
};

const SEM_COPIA = /\b(nao (tem|tenho|temos|ha|existe|fiz|foi feit[ao]) (nenhuma? |a |o )?(copia|backup)|(estao|esta|tudo|fotos|arquivos) sem (copia|backup))\b/;

/** Primeiro passo de todo turno: registra o que a pessoa disse, antes de qualquer interpretação. */
export function receber(ficha: Ficha, e: Envio): Ficha {
  const f = structuredClone(ficha);
  if (!f.objetivo && e.texto.trim()) f.objetivo = e.texto.trim().slice(0, 300);
  const perigo = e.opcao === SEM_PERIGO ? null : perigoNoTexto(e.texto);
  if (perigo) { f.perigo = perigo; f.estado = 'emergencia'; }
  // Dizer que falta cópia só aumenta a proteção, então vale em texto. O contrário exige o botão.
  if (SEM_COPIA.test(normalizar(e.texto)) && !e.texto.includes('?')) f.guardas = { ...f.guardas, dados: 'sem_copia' };
  if (e.opcao && GUARDAS[e.opcao]) f.guardas = { ...f.guardas, ...GUARDAS[e.opcao]!.muda };
  const t = e.tentativaId ? f.tentativas.find((x) => x.id === e.tentativaId) : null;
  if (t && e.resultado) {
    registrar(f, t, e.resultado, e.texto);
    // “Funcionou” em uma ação sugere problema resolvido. Em uma verificação, diz só que o teste foi feito.
    if (e.resultado === 'funcionou' && t.tipo === 'acao') f.estado = 'confirmando';
  }
  else if (t?.tipo === 'pergunta' && t.estado === 'proposta' && e.texto.trim()) { t.estado = 'feita'; t.nota = e.texto.trim().slice(0, 400); }
  if (e.opcao === SEM_PERIGO) { f.perigo = null; f.estado = 'aberto'; }
  if (['resolvido', 'resolvido_causa_incerta', 'encaminhado'].includes(f.estado)) f.estado = 'aberto';
  return f;
}

function registrar(f: Ficha, t: Tentativa, r: Resultado | 'em_andamento', nota: string) {
  if (r === 'nao_conseguiu') { t.estado = 'nao_testada'; t.resultado = null; }
  else if (r === 'em_andamento') t.estado = 'em_andamento';
  else { t.estado = 'feita'; t.resultado = r; }
  t.nota = nota.slice(0, 400);
}

/** Aplica o turno aprovado pelas regras. Devolve a ficha nova e o que deixou de valer. */
export function aplicarTurno(ficha: Ficha, t: Turno, mensagemId: string): { ficha: Ficha; invalidados: string[] } {
  const f = structuredClone(ficha);
  const invalidados: string[] = [];
  const caiu = new Set<string>();
  for (const n of t.fatos) {
    const antes = validos(f).find((x) => x.chave === n.chave);
    if (antes && normalizar(antes.valor) === normalizar(n.valor)) continue;
    if (antes) {
      antes.estado = 'invalidado'; antes.motivo = n.corrige ? `Corrigido para “${n.valor}”` : `Mudou para “${n.valor}”`;
      if (n.corrige) { caiu.add(n.chave); invalidados.push(`${antes.rotulo}: ${antes.valor}`); }
      if (/disco|unidade|ssd|\bhd\b|armazen|equipamento|modelo/.test(n.chave)) f.guardas = { ...f.guardas, alvo: false };
    }
    f.fatos.push({ id: `${mensagemId}:f:${n.chave}`, chave: n.chave, rotulo: n.rotulo, valor: n.valor, origem: n.origem, mensagemId, estado: 'valido' });
  }
  if (caiu.size) {
    for (const h of f.hipoteses) if (h.situacao !== 'invalidada' && h.baseadaEm.some((k) => caiu.has(k))) { h.situacao = 'invalidada'; h.mudanca = 'Dependia de um dado corrigido'; invalidados.push(h.titulo); }
    for (const x of f.tentativas) if ((x.estado === 'proposta' || x.estado === 'em_andamento') && x.baseadaEm.some((k) => caiu.has(k))) { x.estado = 'cancelada'; x.nota = 'Dependia de um dado corrigido'; invalidados.push(x.titulo); }
  }
  if (t.tentativa) { const x = f.tentativas.find((y) => y.id === t.tentativa!.id); if (x && x.estado !== 'cancelada' && !(x.estado === 'feita' && x.resultado)) registrar(f, x, t.tentativa.resultado, t.tentativa.nota); }
  for (const d of t.feito_antes) if (!f.tentativas.some((x) => x.estado === 'feita' && equivalentes(x, d))) f.tentativas.push({ id: `${mensagemId}:a:${d.chave}`, ordem: f.tentativas.length + 1, chave: d.chave, titulo: d.titulo, tipo: 'acao', efeito: 'nenhum', estado: 'feita', resultado: d.resultado, nota: 'Feito antes, contado pela pessoa', baseadaEm: [] });
  // A lista do turno é a atual. O que sumiu dela continua no histórico como descartado, sem ser apagado.
  const vistas = new Set<string>();
  for (const h of t.hipoteses) {
    const k = normalizar(h.titulo); vistas.add(k);
    const a = f.hipoteses.find((x) => normalizar(x.titulo) === k);
    const novo = { titulo: h.titulo, area: h.area, situacao: h.situacao, aFavor: h.a_favor, contra: h.contra, baseadaEm: h.baseada_em, mudanca: h.mudanca };
    if (a) Object.assign(a, novo); else f.hipoteses.push({ id: `${mensagemId}:h:${f.hipoteses.length}`, ...novo });
  }
  for (const h of f.hipoteses) if (!vistas.has(normalizar(h.titulo)) && (h.situacao === 'suspeita' || h.situacao === 'provavel')) { h.situacao = 'descartada'; h.mudanca = 'Perdeu força com as novas evidências'; }
  if (t.tela.tipo !== 'sem_imagem' && t.tela.qualidade !== 'insuficiente') f.tela = { tipo: t.tela.tipo, descricao: t.tela.descricao, mensagemId };
  for (const [k, v] of Object.entries(t.equipamento) as [keyof Turno['equipamento'], string | null][]) if (v) f.equipamento[k] = v;
  f.paralelos = [...new Set([...f.paralelos, ...t.paralelos])].slice(-6);
  // Uma ação nova substitui a que estava só proposta, sem virar “feita”. Uma pergunta no meio do caminho não cancela a ação em aberto.
  const p = t.passo;
  if (p.tipo !== 'nenhum') {
    for (const x of f.tentativas) if (x.estado === 'proposta' && x.chave !== p.chave && (p.tipo !== 'pergunta' || x.tipo === 'pergunta')) { x.estado = 'cancelada'; x.nota ||= 'Substituído por outro passo antes de ser feito'; }
    const aberta = f.tentativas.find((x) => (x.estado === 'proposta' || x.estado === 'em_andamento') && x.chave === p.chave);
    if (aberta) Object.assign(aberta, { titulo: p.titulo, efeito: p.efeito });
    else f.tentativas.push({ id: `${mensagemId}:t:${p.chave}`, ordem: f.tentativas.length + 1, chave: p.chave, titulo: p.titulo, tipo: p.tipo, efeito: p.efeito, estado: 'proposta', resultado: null, nota: '', baseadaEm: [...new Set(t.hipoteses.flatMap((h) => h.baseada_em))] });
  }
  if (t.encerrar !== 'nao') f.estado = t.encerrar;
  else if (p.tipo === 'confirmar_solucao') f.estado = 'confirmando';
  else if (f.estado === 'confirmando' && p.tipo !== 'pergunta') f.estado = 'aberto';
  return { ficha: f, invalidados };
}

/* ---------- Tentativas equivalentes ---------- */

const GRUPOS: [string, RegExp][] = [
  ['retirar', /^(tir|retir|remov|desconect|desplug|solt)/], ['ligar', /^(lig|conect|plug|encaix|reencaix)/], ['reiniciar', /^(reinici|restart|reboot)/],
  ['usb', /^(usb|pendriv|perif|aparelh|dispositiv|extern)/], ['reparo', /^(repar|consert|recuper)/], ['inicializacao', /^(inicializ|boot|arranq|startup)/],
  ['atualizar', /^(atualiz|updat)/], ['trocar', /^(troc|substitu)/], ['cabo', /^(cabo|fio)/], ['disco', /^(disco|ssd|hd|nvme|unidade)/], ['teste', /^(test|diagnost|autotest)/],
];
const RUIDO = /^(tod|computador|pc|notebook|voce|agora|outra|vez|novo|seu|sua|passo|fazer|abrir|usar|usando|menu|tela|windows|sistema|automatic)/;
const raiz = (s: string) => new Set(palavras(s.replace(/_/g, ' ')).filter((w) => !RUIDO.test(w)).map((w) => GRUPOS.find(([, r]) => r.test(w))?.[0] ?? w.slice(0, 6)));
export function equivalentes(a: { chave: string; titulo: string }, b: { chave: string; titulo: string }): boolean {
  if (normalizar(a.chave) === normalizar(b.chave)) return true;
  const mede = (x: Set<string>, y: Set<string>) => { const c = [...x].filter((w) => y.has(w)).length; return x.size && y.size ? c / Math.min(x.size, y.size) * (c >= 2 ? 1 : 0.5) : 0; };
  return Math.max(mede(raiz(a.titulo), raiz(b.titulo)), mede(raiz(a.chave), raiz(b.chave))) >= 0.75;
}
