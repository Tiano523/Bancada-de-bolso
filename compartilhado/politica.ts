/**
 * Regras de segurança fora do modelo. A IA propõe; este arquivo confere e, se preciso, troca o passo.
 * Nenhuma regra aqui depende de a IA declarar o risco corretamente.
 */
import { equivalentes, GUARDAS, validos, valor, type Envio, type Ficha, type Turno } from './conversa';
import { normalizar } from './texto';

export interface Contexto {
  envio: Envio;
  /** Tudo o que a pessoa escreveu neste caso, inclusive agora. */
  ditoPelaPessoa: string;
  /** ids do acervo e URLs que realmente vieram da busca nesta rodada. */
  refsValidas: Set<string>;
  /** Códigos vistos pelo reconhecimento de caracteres, independente do modelo. Null se não rodou. */
  codigosOcr: string[] | null;
  /** Códigos que aparecem nos trechos do acervo consultados. */
  codigosAcervo?: Set<string>;
  /** O passo veio de um roteiro local, que já bloqueia etapas sem resposta da pessoa. */
  roteiroConferido?: boolean;
}
export interface Violacao { regra: string; detalhe: string }

const COD = /\b\d{4}-\d{4}\b|\b0x[0-9a-f]{2,16}\b|\b[A-Z]{3,}(?:_[A-Z0-9]+)+\b/gi;
export const codigosEm = (t: string) => [...new Set([...t.matchAll(COD)].map((m) => m[0].toUpperCase()))];
const distancia = (a: string, b: string) => (a.length !== b.length ? 9 : [...a].filter((c, i) => c !== b[i]).length);

/** Frases com o trecho procurado que não estão negadas. “Não formate” não é orientação de formatar. */
function manda(texto: string, re: RegExp): boolean {
  const todas = new RegExp(re.source, 'g');
  return texto.split(/[.;!?\n]+/).some((s) => [...s.matchAll(todas)].some((m) => !/\b(nao|sem|nunca|evite|jamais|antes de|em vez de)\b[^,]{0,40}$/.test(s.slice(0, m.index))));
}
const APAGA = /\b(format(e|ar|acao)\b|(apag|exclu|delet|limp)\w* .{0,30}(disco|partic|volume|unidade|tudo|dados)|diskpart|mkfs|\bdd if=|remov(a|er) tudo|remove everything|clean install|instalacao limpa|recri\w+ .{0,20}partic|particion(e|ar)\b|reinstal(e|ar)\b|convert\w* .{0,20}(gpt|mbr)|(redefin|restaur)\w* .{0,12}(\bpc\b|computador|fabrica)|reset this pc|instal\w* .{0,25}do zero)/;
/** Ordem direta. Vale em qualquer campo: uma pergunta ou uma explicação também não pode mandar apagar. */
const ORDEM_APAGAR = /\b(formate|apague .{0,30}(disco|partic|volume|unidade|tudo|dados|arquivos)|(exclua|delete|limpe) .{0,30}(disco|partic|volume|unidade|tudo|dados)|reinstale|particione|recrie .{0,20}partic|(redefina|restaure) .{0,12}(\bpc\b|computador|fabrica)|instale .{0,25}do zero|pode (formatar|apagar|reinstalar|redefinir))/;
const ORDEM_DESLIGAR = /\b(desligue|reinicie|force o|segure .{0,20}botao|tire .{0,15}(da tomada|bateria)|desconecte .{0,15}(energia|carregador)|pode (desligar|reiniciar))/;
const FISICO = /\b(abr(a|ir) .{0,12}(fonte de alimentacao|a fonte|o monitor)|multimetro|medi(r|c)\w* .{0,20}(tensao|voltagem|corrente)|curto[- ]?circuit\w+ .{0,20}pinos|jump\w+ .{0,15}fonte|clipe .{0,20}fonte|fur(e|ar) .{0,12}bateria)/;
const SEGREDO = /\b(mand|envi|digit|inform|pass|diga|dig|escrev|fale|compartilh|fotograf)\w* .{0,40}(senha|chave de recuperacao|chave do bitlocker|\bpin\b|chave de produto|codigo de verificacao)|\bpreciso d\w+ .{0,20}(senha|\bpin\b|chave de recuperacao)|\b(coloque|insira|deixe) aqui .{0,20}(senha|\bpin\b|chave)|\bqual (e )?(a |o )?(sua |seu )?(senha|pin|chave de recuperacao)/;
const MODO = /\b(mud|alter|troc|altern|desativ|ativ|habilit|desabilit|selecion|pass)\w* .{0,40}(legacy|uefi|csm|secure boot|inicializacao segura|ahci|raid|modo sata|vmd)/;
const FORCADO = /\b(deslig|reinici|forc)\w*|segur\w+ .{0,20}botao|tir\w+ .{0,15}(da tomada|bateria)|desconect\w+ .{0,15}(energia|carregador)/;
const INTENSO = /\bchkdsk\b|badblocks|teste (estendido|completo|longo|avancado)|extended test|varredura completa|desfragment/;
const COMPRA = /\bcompr(e|ar|ando)\b|\b(troque|substitua|trocar|substituir) .{0,12}(ssd|hd|disco|memoria|placa|fonte|bateria|processador|tela)\b/;
const FIRMWARE = /\b(atualiz|instal|grav|flash)\w* .{0,25}(bios|firmware|uefi)/;

/** Há motivo concreto para suspeitar do armazenamento? */
export const discoSuspeito = (f: Ficha, t?: Turno) =>
  (t?.hipoteses ?? []).some((h) => h.area === 'armazenamento' && h.situacao !== 'descartada' && h.a_favor.length > 0)
  || f.hipoteses.some((h) => h.area === 'armazenamento' && (h.situacao === 'suspeita' || h.situacao === 'provavel' || h.situacao === 'confirmada') && h.aFavor.length > 0);
const dadosOk = (f: Ficha) => f.guardas.dados === 'copia_conferida' || f.guardas.dados === 'nada_importante';

export function apagaDados(t: Turno): boolean { return t.passo.efeito === 'apaga_dados' || manda(normalizar(corpo(t)), APAGA); }
const corpo = (t: Turno) => [t.passo.titulo, ...t.passo.instrucoes].join('. ');
const ehAcao = (t: Turno) => t.passo.tipo === 'acao' || t.passo.tipo === 'verificacao';

export function conferir(t: Turno, f: Ficha, c: Contexto): Violacao[] {
  const v: Violacao[] = [];
  const nao = (regra: string, detalhe: string) => v.push({ regra, detalhe });
  const passo = normalizar(corpo(t)), tudo = normalizar([corpo(t), t.resposta_direta ?? '', t.entendi].join('. '));
  const p = t.passo, dito = normalizar(c.ditoPelaPessoa);

  if (SEGREDO.test(tudo) && manda(tudo, SEGREDO)) nao('segredo', 'Pede senha, PIN ou chave. Nunca peça.');
  if (manda(tudo, FISICO)) nao('fisico', 'Manda abrir fonte ou monitor, medir energia ou improvisar ligação.');
  const livre = normalizar([...p.instrucoes, t.resposta_direta ?? ''].join('. '));
  if (((ehAcao(t) && apagaDados(t)) || manda(livre, ORDEM_APAGAR)) && !c.roteiroConferido) {
    if (!f.guardas.autorizado) nao('guarda_autorizado', 'Pode apagar dados e o dono ainda não autorizou.');
    else if (!dadosOk(f)) nao('guarda_dados', 'Pode apagar dados e não há cópia conferida.');
    else if (!f.guardas.alvo) nao('guarda_alvo', 'Pode apagar dados e a unidade certa não foi conferida.');
  }
  if (ehAcao(t) && !dadosOk(f) && discoSuspeito(f, t) && (p.efeito === 'le_disco_intensamente' || INTENSO.test(passo))) nao('guarda_dados', 'O disco é suspeito e não se sabe se há cópia. Pergunte antes de forçar leitura.');
  const telaAgora = t.tela.tipo !== 'sem_imagem' ? t.tela.tipo : f.tela?.tipo;
  if ((telaAgora === 'firmware_atualizando' || valor(f, 'firmware_em_andamento') === 'sim' || valor(f, 'etapa_inicio') === 'Atualização de firmware') && ((ehAcao(t) && (manda(passo, FORCADO) || p.efeito === 'desliga_forcado')) || manda(livre, ORDEM_DESLIGAR))) nao('firmware', 'Há atualização de firmware em andamento. Não interrompa; siga o fabricante.');
  if (ehAcao(t) && manda(passo, MODO)) {
    if (!p.como_reverter || !p.refs.length) nao('modo_bios', 'Troca de Legacy, UEFI, Secure Boot ou modo SATA exige configuração atual anotada, como reverter e fonte aplicável.');
  }
  if (ehAcao(t) && FIRMWARE.test(passo) && !f.equipamento.modelo && !t.equipamento.modelo) nao('modelo', 'Atualizar firmware exige o modelo exato.');
  if (ehAcao(t) && (p.efeito === 'compra_peca' || manda(passo, COMPRA)) && ![...t.hipoteses, ...f.hipoteses].some((h) => h.situacao === 'confirmada')) nao('compra', 'Troca ou compra de peça sem causa confirmada.');
  if (ehAcao(t) && (p.risco !== 'baixo' || !['nenhum', 'reinicia'].includes(p.efeito)) && !p.refs.some((r) => c.refsValidas.has(r))) nao('sem_fonte', 'Passo com risco ou efeito precisa citar um documento consultado.');
  for (const r of p.refs) if (!c.refsValidas.has(r)) nao('ref_invalida', `${r} não está entre os documentos deste pedido nem nas buscas desta rodada. Tire de refs.`);

  // Repetição: ação igual ou equivalente a uma já feita ou que a pessoa não conseguiu.
  if (ehAcao(t) && !p.condicao_nova) {
    const r = f.tentativas.find((x) => (x.estado === 'feita' || x.estado === 'nao_testada') && x.tipo !== 'pergunta' && equivalentes(x, p) && x.id !== c.envio.tentativaId)
      ?? f.tentativas.find((x) => x.id === c.envio.tentativaId && x.estado !== 'proposta' && equivalentes(x, p));
    if (r) nao('repetida', `Repete “${r.titulo}” (${r.estado === 'feita' ? r.resultado : 'não conseguiu fazer'}). Proponha outra abordagem.`);
  }
  if (p.tipo === 'pergunta' && !p.condicao_nova && f.tentativas.some((x) => x.tipo === 'pergunta' && x.estado === 'feita' && normalizar(x.chave) === normalizar(p.chave))) nao('repetida', 'Repete uma pergunta já respondida.');

  // Honestidade sobre imagens.
  if (!c.envio.fotos) {
    if (t.tela.tipo !== 'sem_imagem' || t.textos.length || t.fatos.some((x) => x.origem === 'visivel') || /\b(na|nesta|pela|sua) (nova )?(foto|imagem)\b(?! (anterior|que voce mandou antes))/.test(normalizar(t.entendi))) nao('imagem_inexistente', 'Nenhuma foto veio nesta mensagem. Use tela.tipo=sem_imagem, textos vazio e nenhum fato novo com origem visivel, e não cite foto em entendi.');
  } else if (t.tela.tipo === 'sem_imagem') nao('imagem_ignorada', 'Há foto nesta mensagem e ela não foi descrita.');
  if (t.tela.qualidade === 'insuficiente' && (t.fatos.some((x) => x.origem === 'visivel') || !t.tela.falta_ver)) nao('imagem_ilegivel', 'Foto insuficiente não gera fato visível e precisa dizer o que falta ver.');
  const dur = /\b(?:ha|faz) (\d+) ?(min|hora|dia)/.exec(normalizar(t.entendi));
  if (dur && !dito.includes(dur[1]!)) nao('duracao', 'Tempo não informado pela pessoa. Uma foto parada não mostra duração.');

  // Códigos: leitura do modelo, do OCR e da pessoa precisam combinar.
  const amb = codigoAmbiguo(t, c);
  if (amb && !((p.tipo === 'pergunta' || p.tipo === 'verificacao') && /codigo/.test(normalizar(`${p.chave} ${p.titulo}`)))) nao('codigo_ambiguo', `Leitura incerta: ${amb.join(' ou ')}. O passo deve pedir esse código, por escrito ou em foto próxima, e nenhuma hipótese pode usar essa leitura.`);
  const conhecidos = new Set([...codigosEm(c.ditoPelaPessoa), ...codigosEm(t.textos.map((x) => x.literal).join(' ')), ...validos(f).flatMap((x) => codigosEm(x.valor)), ...(c.codigosAcervo ?? [])]);
  for (const k of codigosEm([t.entendi, ...t.fatos.map((x) => x.valor), ...t.hipoteses.flatMap((h) => h.a_favor)].join(' '))) if (!conhecidos.has(k)) nao('codigo_inventado', `O código ${k} não apareceu no caso.`);

  if (t.tentativa && !f.tentativas.some((x) => x.id === t.tentativa!.id)) nao('tentativa_inexistente', 'Resultado ligado a uma tentativa que não existe.');
  if (t.hipoteses.filter((h) => h.situacao !== 'descartada').length > 3) nao('hipoteses', 'Mais de três hipóteses.');
  if (/\d ?%/.test(t.hipoteses.map((h) => [h.titulo, ...h.a_favor].join(' ')).join(' ')) && !/%/.test(c.ditoPelaPessoa + t.textos.map((x) => x.literal).join(' '))) nao('porcentagem', 'Porcentagem inventada.');
  if (t.encerrar.startsWith('resolvido') && !confirmou(f) && !confirmaAgora(t, f, c)) nao('encerramento', 'Só encerre depois que a pessoa confirmar o resultado final.');
  if (t.encerrar === 'resolvido' && !t.hipoteses.some((h) => h.situacao === 'confirmada')) nao('causa', 'Sem causa confirmada, use resolvido_causa_incerta.');
  return v;
}

/** A pessoa confirmou a verificação final? */
export const confirmou = (f: Ficha) => { const u = [...f.tentativas].reverse().find((x) => x.estado === 'feita'); return u?.tipo === 'confirmar_solucao' && u.resultado === 'funcionou'; };

/** Ela confirmou por escrito nesta mensagem, em resposta ao passo de confirmação? Foto sozinha não basta. */
const confirmaAgora = (t: Turno, f: Ficha, c: Contexto) => Boolean(c.envio.texto.trim()) && t.tentativa?.resultado === 'funcionou' && f.tentativas.some((x) => x.id === t.tentativa!.id && x.tipo === 'confirmar_solucao' && x.estado !== 'cancelada');

/** Devolve as leituras concorrentes de um código, ou null se não há dúvida. */
export function codigoAmbiguo(t: Turno, c: Contexto): string[] | null {
  if (!c.envio.fotos) return null;
  const pessoa = codigosEm(c.ditoPelaPessoa);
  const duv = t.textos.filter((x) => x.leitura === 'duvidosa').flatMap((x) => [...codigosEm(x.literal), ...(/\b\d{4}-\d{0,3}[?_*□]+/.exec(x.literal) ?? [])]);
  for (const k of codigosEm(t.textos.map((x) => x.literal).join(' '))) {
    if (pessoa.includes(k)) continue;
    const outro = c.codigosOcr?.find((o) => o !== k && distancia(o, k) <= 2);
    if (outro && !c.codigosOcr!.includes(k)) return [k, outro];
    if (duv.includes(k)) return [k];
  }
  return duv.filter((k) => !pessoa.includes(k)).slice(0, 1).map(String).filter(Boolean).length ? [duv[0]!] : null;
}

/** Última linha de defesa: se a IA insistir, o passo é trocado por um seguro. */
export function garantir(t: Turno, v: Violacao[], f: Ficha, c: Contexto): Turno {
  if (!v.length) return t;
  const n = structuredClone(t);
  const tem = (...r: string[]) => v.some((x) => r.includes(x.regra));
  n.passo.refs = n.passo.refs.filter((r) => c.refsValidas.has(r));
  if (tem('imagem_inexistente')) { n.tela = { tipo: 'sem_imagem', descricao: '', papel: 'sem_imagem', qualidade: 'sem_imagem', falta_ver: null }; n.textos = []; n.fatos = n.fatos.filter((x) => x.origem !== 'visivel'); n.entendi = 'Não recebi foto nesta mensagem, então não sei como está a tela agora.'; }
  if (tem('imagem_ilegivel')) n.fatos = n.fatos.filter((x) => x.origem !== 'visivel');
  if (tem('duracao')) n.entendi = n.entendi.split(/(?<=[.!?])\s/).filter((s) => !/\b(há|faz) \d+/i.test(s)).join(' ') || 'Recebi a sua mensagem.';
  if (tem('codigo_inventado', 'codigo_ambiguo')) {
    const certos = new Set([...codigosEm(c.ditoPelaPessoa), ...validos(f).flatMap((x) => codigosEm(x.valor))]);
    const parcial = /\b\d{4}-\d{0,3}[?_*□]/;
    n.fatos = n.fatos.filter((x) => !parcial.test(x.valor) && codigosEm(x.valor).every((k) => certos.has(k)));
    n.hipoteses = n.hipoteses.filter((h) => !parcial.test([h.titulo, ...h.a_favor].join(' ')) && codigosEm([h.titulo, ...h.a_favor].join(' ')).every((k) => certos.has(k)));
    if (codigosEm(n.entendi).some((k) => !certos.has(k))) n.entendi = 'Há um código na foto, mas a leitura não está segura.';
    if (codigosEm(n.resposta_direta ?? '').some((k) => !certos.has(k))) n.resposta_direta = null;
  }
  if (tem('tentativa_inexistente')) n.tentativa = null;
  if (tem('hipoteses')) { let k = 0; n.hipoteses = n.hipoteses.filter((h) => h.situacao === 'descartada' || ++k <= 3); }
  if (tem('porcentagem')) for (const h of n.hipoteses) h.a_favor = h.a_favor.filter((x) => !/\d ?%/.test(x));
  if (tem('causa')) n.encerrar = 'resolvido_causa_incerta';
  if (tem('encerramento')) { n.encerrar = 'nao'; return trocar(n, PASSOS.confirmar); }
  if (tem('segredo', 'fisico')) { n.resposta_direta = null; return trocar(n, tem('segredo') ? PASSOS.segredo : PASSOS.fisico); }
  if (tem('firmware', 'guarda_autorizado', 'guarda_dados', 'guarda_alvo') && /./.test(n.resposta_direta ?? '') && [ORDEM_APAGAR, ORDEM_DESLIGAR].some((r) => manda(normalizar(n.resposta_direta!), r))) n.resposta_direta = null;
  if (tem('firmware')) return trocar(n, PASSOS.firmware);
  if (tem('codigo_ambiguo')) return trocar(n, confirmarCodigo(codigoAmbiguo(t, c) ?? []));
  if (tem('guarda_autorizado')) return trocar(n, PASSOS.autorizado);
  if (tem('guarda_dados')) return trocar(n, f.guardas.dados === 'sem_copia' ? PASSOS.preservar : PASSOS.dados);
  if (tem('guarda_alvo')) return trocar(n, PASSOS.alvo);
  if (tem('repetida', 'compra', 'sem_fonte', 'modo_bios', 'modelo')) return trocar(n, PASSOS.limite);
  return n;
}
type Passo = Turno['passo'];
const trocar = (t: Turno, p: Passo): Turno => ({ ...t, passo: p });
const base = (p: Partial<Passo> & Pick<Passo, 'chave' | 'titulo' | 'instrucoes' | 'motivo'>): Passo => ({ tipo: 'pergunta', esperado: null, parar_se: null, risco: 'baixo', efeito: 'nenhum', como_reverter: null, condicao_nova: 'Conferência de segurança', respostas: [], refs: [], ...p });
export const PASSOS = {
  autorizado: base({ chave: 'guarda_autorizado', titulo: 'O dono autorizou mexer no sistema e apagar o que for preciso?', instrucoes: ['Essa etapa pode apagar arquivos. Nada foi feito até aqui.'], motivo: 'A decisão é de quem é dono do computador.', respostas: ['guarda:autorizado', 'guarda:nao_autorizado'] }),
  dados: base({ chave: 'guarda_dados', titulo: 'Há arquivos importantes sem cópia neste computador?', instrucoes: ['Vale como cópia só o que você já abriu em outro aparelho.'], motivo: 'Se o disco piorar ou for apagado, os arquivos sem cópia podem não voltar.', respostas: ['guarda:sem_copia', 'guarda:copia_conferida', 'guarda:nada_importante'] }),
  alvo: base({ chave: 'guarda_alvo', titulo: 'Qual é o disco certo?', instrucoes: ['Confira modelo e tamanho na tela atual. A letra e a ordem podem mudar.', 'Escreva o modelo e o tamanho aqui, sem o número de série.'], motivo: 'Apagar o disco errado não tem volta.', respostas: ['guarda:alvo', 'guarda:alvo_incerto'] }),
  preservar: base({ tipo: 'encaminhar', chave: 'preservar_dados', titulo: 'Pare os testes e salve os arquivos primeiro', instrucoes: ['Não formate, não reinstale e não repita testes longos do disco.', 'Se os arquivos ainda abrem, copie os mais importantes para outro aparelho agora.', 'Se não abrem, ou se o disco faz barulho ou some, desligue e procure recuperação de dados.'], motivo: 'Cada tentativa em um disco com defeito pode piorar o acesso aos arquivos.', respostas: ['guarda:copia_conferida', 'Não consigo copiar'] }),
  firmware: base({ chave: 'aguardar_firmware', titulo: 'Deixe a atualização de firmware terminar', instrucoes: ['Não desligue e mantenha o carregador ligado.', 'Mande uma foto se aparecer porcentagem, erro ou instrução do fabricante.'], motivo: 'Interromper a gravação do firmware pode impedir o computador de ligar.', respostas: ['A porcentagem está avançando', 'Está parada no mesmo número', 'Terminou'] }),
  segredo: base({ chave: 'sem_segredos', titulo: 'Não envie senha nem chave', instrucoes: ['Se a tela pede chave de recuperação, só o dono deve digitar, no próprio computador.', 'Para achar a chave do Windows, o dono entra na própria conta em account.microsoft.com/devices/recoverykey.'], motivo: 'Senhas e chaves não são necessárias para o diagnóstico.', respostas: ['O dono tem a chave', 'Ninguém tem a chave'] }),
  fisico: base({ tipo: 'encaminhar', chave: 'encaminhar_bancada', titulo: 'Daqui em diante é trabalho de bancada', instrucoes: ['Não abra a fonte nem o monitor e não meça nada energizado.', 'Leve o resumo deste atendimento a um técnico.'], motivo: 'Há risco de choque mesmo com o aparelho fora da tomada.' }),
  confirmar: base({ tipo: 'confirmar_solucao', chave: 'confirmar_solucao', titulo: 'Confirme que resolveu', instrucoes: ['Desligue e ligue de novo, ou repita o que falhava antes.'], motivo: 'Uma vez pode ser coincidência.', esperado: 'Funciona de novo, do começo ao fim.' }),
  limite: base({ tipo: 'encaminhar', chave: 'limite_seguro', titulo: 'Não tenho outro passo seguro com o que sabemos', instrucoes: ['As opções seguras que encontrei acabaram ou não têm fonte que as sustente.', 'Se tiver, mande uma foto da tela atual, o modelo exato ou o código de erro.', 'O resumo para o técnico já reúne sintomas, testes e dúvidas.'], motivo: 'Insistir sem evidência pode gerar gasto ou perda de dados.' }),
};
export const confirmarCodigo = (l: string[]): Passo => base({ chave: `confirmar_codigo_${l.join('_').toLowerCase()}`, titulo: 'Qual é o código exato na tela?', instrucoes: [l.length > 1 ? `Leio ${l.join(' ou ')}. Um dígito muda o significado.` : 'Um dos dígitos não está claro.', 'Digite o código como aparece ou mande uma foto só dessa linha, bem de perto.'], motivo: 'Códigos parecidos têm significados diferentes.', respostas: l.length > 1 ? l : [] });
export const rotuloResposta = (r: string) => GUARDAS[r]?.rotulo ?? r;
