/**
 * Modo guiado: responde sem IA, no servidor ou no aparelho sem internet. Usa o mesmo formato de turno da IA.
 * A conversa escolhe os guias e as fichas; trocar de assunto troca o roteiro sem perder o que foi registrado.
 */
import { NOMES_DESFECHO } from './casos';
import type { Turno, Envio, Ficha } from './conversa';
import { SEM_PERIGO, tentativaAtual, valor } from './conversa';
import { feitosAntes, lerResultado, sinais } from './leitura';
import { calcular, passoQueResolve, preencher, principais } from './motor';
import { discoSuspeito } from './politica';
import { extrairFatos, normalizar } from './texto';
import type { Evento, Fatos, Guia, Passo } from './tipos';

export interface FichaTecnica {
  id: string; fonte: string; secao: string; citacao: string; area: 'hardware' | 'software'; conceitos: string[]; codigos: string[]; titulo: string; pergunta: string;
  escopo: Escopo; aplica_se: string[]; nao_aplica_se: string[]; a_favor: string[]; contra: string[]; proximo_teste: string; resultados: { se: string; entao: string }[];
  risco: 'baixo' | 'medio' | 'alto'; alternativa: string; parar_se: string; reconhecido_por: string; conferencia?: string; versao?: number; estado?: string; url?: string; lidaEm?: string | null;
}
export interface Escopo { fabricante?: string; familia?: string; modelo?: string; revisao?: string; sistema?: string; versoes?: string[] }
export interface Acervo { guias: Guia[]; fichas: FichaTecnica[] }

/** Compatibilidade: 'nao' exclui, 'falta' pede o dado antes de recomendar. Nunca estende um escopo restrito. */
export function compatibilidade(e: Escopo, eq: Turno['equipamento'] & { revisao?: string | null }): { ok: 'sim' | 'nao' | 'falta'; campo?: string } {
  const n = (s: string) => normalizar(s).replace(/[^a-z0-9.]+/g, ' ').trim();
  let falta: string | undefined;
  const cmp = (campo: string, exige: string | undefined, tem: string | null | undefined, igual: (a: string, b: string) => boolean) => { if (!exige) return true; if (!tem) { falta ??= campo; return true; } return igual(n(exige), n(tem)); };
  const contem = (a: string, b: string) => b === a || ` ${b} `.includes(` ${a} `);
  if (!cmp('fabricante', e.fabricante, eq.fabricante, contem)) return { ok: 'nao', campo: 'fabricante' };
  if (!cmp('modelo', e.modelo ?? e.familia, eq.modelo, contem)) return { ok: 'nao', campo: 'modelo' };
  if (!cmp('revisao', e.revisao, eq.revisao ?? /\brev\.? ?([\d.]+)/i.exec(eq.modelo ?? '')?.[1], (a, b) => a.replace(/^rev /, '') === b.replace(/^rev /, ''))) return { ok: 'nao', campo: 'revisao' };
  if (!cmp('sistema', e.sistema, eq.sistema, (a, b) => b.includes(a) || (a === 'linux' && /ubuntu|mint|debian|fedora|arch/.test(b)))) return { ok: 'nao', campo: 'sistema' };
  if (e.versoes?.length) {
    const v = eq.versao ? n(eq.versao).replace(/^windows /, '') : null;
    if (!v) falta ??= 'versao';
    else if (!e.versoes.some((x) => { const a = n(x); return v === a || v.startsWith(`${a} `); })) {
      // “11” sozinho não diz se é 24H2: falta detalhe, em vez de excluir.
      if (e.versoes.some((x) => n(x).startsWith(`${v} `))) falta ??= 'versao'; else return { ok: 'nao', campo: 'versao' };
    }
  }
  return falta ? { ok: 'falta', campo: falta } : { ok: 'sim' };
}

const GUIA_DO_SINAL: Record<string, string> = {
  inicio_travado: 'falha-de-boot', reparo_automatico: 'falha-de-boot', windows_carregando: 'falha-de-boot', logo_marca: 'falha-de-boot', sem_video: 'tela-nao-liga', nao_liga: 'pc-sem-energia',
  desliga_sozinho: 'reinicializacoes', quente: 'superaquecimento', tela_azul: 'tela-azul', lento: 'lentidao', apos_senha: 'lentidao', sem_som: 'audio-ausente', sem_rede: 'wifi-sem-internet', driver: 'problemas-de-driver',
  disco_nao_detectado: 'ssd-nao-reconhecido', instalar_sistema: 'trocar-sistema',
};
const ETAPAS: Record<string, { rotulo: string; sinal: string }> = {
  'etapa:marca': { rotulo: 'A marca do computador (Dell, Asus...)', sinal: 'logo_marca' }, 'etapa:windows': { rotulo: 'O símbolo do Windows', sinal: 'windows_carregando' },
  'etapa:senha': { rotulo: 'Depois que digito a senha', sinal: 'apos_senha' }, 'etapa:reparo': { rotulo: 'Aparece um texto ou aviso', sinal: 'aviso' },
};
const ATE: Record<string, { rotulo: string; sinal: string }> = {
  'ate:nada': { rotulo: 'Nada acende', sinal: 'nao_liga' }, 'ate:sem_imagem': { rotulo: 'Acende, mas a tela não mostra nada', sinal: 'sem_video' },
  'ate:trava': { rotulo: 'Mostra algo e para antes de abrir', sinal: 'inicio_travado' }, 'ate:abre': { rotulo: 'Abre, e o problema vem depois', sinal: 'depois_de_abrir' },
};
export const ROTULOS_LOCAIS: Record<string, string> = Object.fromEntries([...Object.entries(ETAPAS), ...Object.entries(ATE)].map(([k, v]) => [k, v.rotulo]));
/** Texto do botão. Respostas de roteiro levam o rótulo depois de “::”. */
export const rotuloOpcao = (o: string) => ROTULOS_LOCAIS[o] ?? (o.includes('::') ? o.slice(o.indexOf('::') + 2) : o);

const SEM_FOTO: Turno['tela'] = { tipo: 'sem_imagem', descricao: '', papel: 'sem_imagem', qualidade: 'sem_imagem', falta_ver: null };
const passoVazio: Turno['passo'] = { tipo: 'pergunta', chave: '', titulo: '', instrucoes: [], esperado: null, parar_se: null, motivo: '', risco: 'baixo', efeito: 'nenhum', como_reverter: null, condicao_nova: null, respostas: [], refs: [] };
export const turnoVazio = (p: Partial<Turno> = {}): Turno => ({
  entendi: '', resposta_direta: null, tela: SEM_FOTO, textos: [], fatos: [], tentativa: null, feito_antes: [], hipoteses: [], passo: { ...passoVazio, tipo: 'nenhum' },
  detalhes: { por_que_acontece: '', descartar_outras: '', limites: '' }, paralelos: [], equipamento: { fabricante: null, modelo: null, sistema: null, versao: null }, encerrar: 'nao', ...p,
});
const passo = (p: Partial<Turno['passo']>): Turno['passo'] => ({ ...passoVazio, ...p });

export function turnoEmergencia(perigo: string): Turno {
  return turnoVazio({ entendi: `Você relatou ${perigo}. Isso vem antes de qualquer teste.`, passo: passo({
    tipo: 'encaminhar', chave: 'emergencia', titulo: 'Pare agora e afaste-se do aparelho', risco: 'alto',
    instrucoes: ['Se for seguro alcançar sem tocar no aparelho, corte a energia na tomada ou no disjuntor.', 'Não ligue de novo, não carregue e não aperte a bateria.', 'Com fogo ou muita fumaça, saia do local e ligue 193.', 'Depois, leve a uma assistência e conte o que viu.'],
    motivo: 'Há risco de incêndio ou choque.', respostas: [SEM_PERIGO],
  }) });
}

export function responderGuiado(f: Ficha, envio: Envio, a: Acervo): { turno: Turno; guiado: Ficha['guiado']; roteiroConferido: boolean } {
  const vivos = a.guias.filter((g) => g.revisao.situacao !== 'suspenso');
  // O rótulo de um botão do roteiro não é relato novo: só o código da opção conta.
  const op = envio.opcao ?? '';
  const e = /^(guia|ficha|etapa|ate|guarda):/.test(op) || op === SEM_PERIGO ? { ...envio, texto: '' } : envio;
  if (f.perigo) return { turno: turnoEmergencia(f.perigo), guiado: f.guiado, roteiroConferido: true };
  const ss = sinais(e.texto);
  const [tipoOp, x1, x2, x3] = op.split('::')[0]!.split(':');
  if (tipoOp === 'etapa') ss.push(ETAPAS[op]?.sinal ?? '');
  if (tipoOp === 'ate') ss.push(ATE[op]?.sinal ?? '');
  const antes = feitosAntes(e.texto);
  const atual = tentativaAtual(f) ?? f.tentativas.find((t) => t.id === e.tentativaId) ?? null;
  const fatos: Turno['fatos'] = [];
  const fato = (chave: string, rotulo: string, v: string) => fatos.push({ chave, rotulo, valor: v, origem: 'relatado', corrige: false });
  const etapa = ['reparo_automatico', 'pedido_de_chave', 'firmware_atualizando', 'atualizacao_andamento', 'apos_senha', 'windows_carregando', 'logo_marca'].find((s) => ss.includes(s));
  const NOMES: Record<string, string> = { reparo_automatico: 'Reparo automático', pedido_de_chave: 'Pedido de chave de recuperação', firmware_atualizando: 'Atualização de firmware', atualizacao_andamento: 'Atualização do sistema', apos_senha: 'Depois da senha', windows_carregando: 'Símbolo do Windows', logo_marca: 'Marca do computador' };
  if (etapa) fato('etapa_inicio', 'Onde para', NOMES[etapa]!);
  const eq = { fabricante: null, modelo: null, sistema: /linux|ubuntu|mint/i.test(e.texto) ? 'Linux' : /windows/i.test(e.texto) ? 'Windows' : null, versao: /windows (1[01]|[78])( \d\dh\d)?/i.exec(e.texto)?.slice(1).join('').trim() ?? null };
  const pronto = (t: Partial<Turno>, guiado = f.guiado, roteiroConferido = false) => ({ turno: turnoVazio({ fatos, feito_antes: antes, equipamento: eq, ...t }), guiado, roteiroConferido });

  // Resultado contado em palavras, amarrado ao passo em aberto.
  const r = e.resultado ?? (atual && atual.tipo !== 'pergunta' && !antes.length ? lerResultado(e.texto) : null);
  const daOpcao = (): Turno['tentativa'] => {
    const o = tipoOp === 'guia' && atual && atual.tipo !== 'pergunta' ? vivos.find((g) => g.id === x1)?.passos.find((p) => p.id === x2)?.respostas.find((q) => q.id === x3) : null;
    if (!o) return null;
    const v = Object.values(o.fatos).join(' ');
    return { id: atual!.id, resultado: /voltou|funcionou|resolv/.test(v) ? 'funcionou' : /sem_mudanca|\bnao\b|erro/.test(v) ? 'igual' : 'mudou', nota: o.rotulo };
  };
  const tentativa = tipoOp === 'guia' ? daOpcao() : r && atual && !e.resultado ? { id: atual.id, resultado: r, nota: e.texto } : null;

  if (e.fotos && !e.texto.trim() && !op) return pronto({
    entendi: 'A foto está na conversa, mas não foi analisada: a análise por IA está indisponível.',
    passo: passo({ chave: 'descrever_tela', titulo: 'O que aparece na tela agora?', instrucoes: ['Escreva o texto principal da tela, como está escrito.'], motivo: 'Com a descrição eu sigo sem adivinhar a imagem.', respostas: ['etapa:marca', 'etapa:windows', 'etapa:reparo'] }),
  });
  if (atual?.tipo === 'confirmar_solucao' && (r === 'funcionou' || e.resultado === 'funcionou')) return pronto({ entendi: 'Ótimo, funcionou de novo do começo ao fim.', encerrar: 'resolvido_causa_incerta', passo: { ...passoVazio, tipo: 'nenhum' } });
  if (r === 'funcionou' && tipoOp !== 'guia') return pronto({ tentativa, entendi: 'Boa notícia. Falta conferir se ficou estável.', passo: passo({ tipo: 'confirmar_solucao', chave: 'confirmar_solucao', titulo: 'Confirme que resolveu', instrucoes: ['Desligue, ligue de novo e repita o que falhava.'], esperado: 'Funciona do começo ao fim.', motivo: 'Uma vez pode ser coincidência.' }) });

  if (etapa === 'firmware_atualizando') return pronto({ tentativa, entendi: 'Há uma atualização de BIOS ou firmware em andamento.', passo: passo({ chave: 'aguardar_firmware', titulo: 'Deixe terminar. Há porcentagem na tela?', instrucoes: ['Não desligue e mantenha o carregador ligado.'], motivo: 'Interromper essa gravação pode impedir o computador de ligar.', respostas: ['A porcentagem está avançando', 'Está parada', 'Terminou'] }) });
  if (etapa === 'pedido_de_chave') return pronto({ tentativa, entendi: 'O Windows está pedindo a chave de recuperação do BitLocker.', passo: passo({ chave: 'chave_com_dono', titulo: 'O dono consegue acessar a chave?', instrucoes: ['Não me envie a chave. Só o dono deve digitar, no próprio computador.', 'Ela costuma ficar em account.microsoft.com/devices/recoverykey, na conta do dono.'], motivo: 'Sem a chave, os arquivos do disco não abrem, e reinstalar apaga tudo.', respostas: ['O dono tem a chave', 'Ninguém tem a chave'] }) });
  if (etapa === 'atualizacao_andamento' && !valor(f, 'atualizacao_avanca')) return pronto({ tentativa, entendi: 'Parece uma atualização do sistema, e não um travamento confirmado.', passo: passo({ chave: 'atualizacao_avanca', titulo: 'A porcentagem muda? Há quanto tempo está assim?', instrucoes: ['Deixe na tomada e anote o número que aparece.'], motivo: 'Atualização lenta e inicialização travada pedem caminhos diferentes.', respostas: ['Está avançando', 'Parada no mesmo número', 'Não aparece porcentagem'] }) });

  // Qual roteiro serve a esta conversa agora?
  let guiado = f.guiado;
  if (tipoOp === 'guia' && guiado?.guiaId === x1) guiado = { ...guiado, eventos: [...guiado.eventos, evento({ tipo: 'resposta', passoId: x2!, respostaId: x3! })] };
  else {
    const alvo = ss.map((s) => GUIA_DO_SINAL[s]).find((g) => g && vivos.some((v) => v.id === g));
    const inicio = ss.includes('inicio_travado') && !etapa && !valor(f, 'etapa_inicio');
    if (inicio && (!guiado || alvo !== guiado.guiaId)) return pronto({
      tentativa, entendi: 'O computador liga, mas para antes de ficar pronto para uso.',
      hipoteses: [
        { titulo: 'Inicialização do sistema com falha', area: 'inicializacao', situacao: 'suspeita', a_favor: ['Fica carregando sem terminar'], contra: [], baseada_em: [], mudanca: null },
        { titulo: 'Atualização ainda em andamento', area: 'sistema', situacao: 'suspeita', a_favor: ['Também mostra carregamento demorado'], contra: [], baseada_em: [], mudanca: null },
        { titulo: 'Dificuldade para ler o disco', area: 'armazenamento', situacao: 'suspeita', a_favor: [], contra: [], baseada_em: [], mudanca: null },
      ],
      passo: passo({ chave: 'etapa_inicio', titulo: 'Em que tela ele fica parado?', instrucoes: ['Olhe o que está na tela enquanto carrega. Se aparecer porcentagem ou aviso, escreva aqui.'], motivo: 'Cada tela mostra até onde o computador chegou.', respostas: Object.keys(ETAPAS) }),
    });
    if (ss.includes('aviso')) return pronto({ entendi: 'Há um texto na tela.', passo: passo({ chave: 'texto_da_tela', titulo: 'O que está escrito?', instrucoes: ['Copie o texto principal ou o código, como aparece.'], motivo: 'O texto exato muda o caminho.' }) });
    if (alvo && alvo !== guiado?.guiaId) guiado = { guiaId: alvo, eventos: [] };
    if (guiado) {
      const g = vivos.find((v) => v.id === guiado!.guiaId);
      if (g) {
        const novos: Fatos = e.texto.trim() ? extrairFatos(g, e.texto) : {};
        if (g.id === 'falha-de-boot' && (etapa === 'windows_carregando' || etapa === 'logo_marca' || etapa === 'reparo_automatico')) novos.tela = 'reparo_loop';
        if (g.id === 'falha-de-boot' && antes.some((x) => x.chave === 'tirar_usb')) novos.externos = 'sem_mudanca';
        if (Object.keys(novos).length) guiado = { ...guiado, eventos: [...guiado.eventos, evento({ tipo: 'fatos', origem: 'relato', fatos: novos, evidencia: e.texto || rotuloOpcao(op) })] };
        const pend = calcular(g, guiado.eventos).proximo;
        if (pend.tipo === 'passo' && atual?.chave === pend.passo.id && (r === 'igual' || r === 'nao_conseguiu')) {
          const negativa = pend.passo.respostas.find((o) => /sem_mudanca|nao|erro/.test(Object.values(o.fatos).join(' ')) && !/voltou/.test(Object.values(o.fatos).join(' ')));
          guiado = { ...guiado, eventos: [...guiado.eventos, evento({ tipo: 'resposta', passoId: pend.passo.id, respostaId: r === 'igual' && negativa ? negativa.id : 'nao_sei' })] };
        }
      } else guiado = null;
    }
  }
  if (guiado) { const g = vivos.find((v) => v.id === guiado!.guiaId)!; return { ...pronto({ tentativa, ...doGuia(g, guiado.eventos, vivos, r, etapa ? NOMES[etapa] : undefined) }, guiado, true) }; }

  // Sem guia: fichas do acervo que combinam com sinais ou códigos e não são incompatíveis.
  const eqAtual = { ...f.equipamento, ...Object.fromEntries(Object.entries(eq).filter(([, v]) => v)) } as Turno['equipamento'];
  const texto = normalizar(e.texto);
  const ficha = tipoOp === 'ficha' ? undefined : a.fichas.filter((x) => (x.estado ?? 'revisado') === 'revisado' && !f.fichasUsadas.includes(x.id)).map((x) => ({ x, n: (x.codigos.some((c) => texto.includes(normalizar(c)) && c.length > 3) ? 10 : 0) + x.conceitos.filter((c) => ss.includes(c)).length, c: compatibilidade(x.escopo, eqAtual) })).filter((y) => y.n > 0 && y.c.ok !== 'nao').sort((p, q) => q.n - p.n)[0];
  if (tipoOp === 'ficha') { const x = a.fichas.find((y) => y.id === x1), res = x?.resultados[Number(x2)]; if (res) return pronto({ entendi: `Você observou: ${res.se}.`, passo: passo({ tipo: 'verificacao', chave: `ficha_${x!.id}_${x2}`, titulo: 'O que isso muda', instrucoes: [res.entao], motivo: x!.pergunta, parar_se: x!.parar_se, refs: [x!.id], risco: x!.risco }) }); }
  if (ficha) {
    const { x, c } = ficha;
    if (c.ok === 'falta' && (c.campo === 'versao' || c.campo === 'fabricante')) return pronto({ entendi: x.pergunta, passo: passo({ chave: `informar_${c.campo}`, titulo: c.campo === 'versao' ? 'Qual é a versão do sistema?' : 'Qual é a marca e o modelo?', instrucoes: [c.campo === 'versao' ? 'No Windows, aperte Windows + R, digite winver e veja a versão.' : 'Olhe a tampa ou a parte de baixo. Não envie número de série.'], motivo: `A orientação que encontrei só vale para ${descreve(x.escopo)}.` }) });
    return pronto({ entendi: x.pergunta, hipoteses: [{ titulo: x.titulo, area: 'outra', situacao: 'suspeita', a_favor: x.a_favor.slice(0, 2), contra: x.contra.slice(0, 1), baseada_em: [], mudanca: null }], passo: passo({ tipo: 'verificacao', chave: `ficha_${x.id}`, titulo: x.titulo, instrucoes: [x.proximo_teste], motivo: x.pergunta, parar_se: x.parar_se, risco: x.risco, refs: [x.id], respostas: x.resultados.slice(0, 4).map((q, i) => `ficha:${x.id}:${i}::${q.se}`) }), detalhes: { por_que_acontece: x.a_favor.join(' '), descartar_outras: x.contra.join(' '), limites: x.nao_aplica_se.join(' ') } });
  }
  if (ss.includes('depois_de_abrir') || (f.tentativas.some((t) => t.chave === 'ate_onde_vai' && t.estado !== 'cancelada'))) return pronto({
    tentativa, entendi: e.texto.trim() ? 'Anotei. Não tenho um roteiro local para isso.' : 'O computador abre, e a falha vem depois.',
    passo: passo({ chave: f.tentativas.some((t) => t.chave === 'quando_comecou') ? 'mensagem_exata' : 'quando_comecou', titulo: f.tentativas.some((t) => t.chave === 'quando_comecou') ? 'Qual é a mensagem exata que aparece?' : 'O que mudou antes de começar?', instrucoes: ['Conte com as suas palavras. Vale programa novo, atualização, queda ou peça trocada.'], motivo: 'Essa resposta entra no resumo e ajuda a IA ou o técnico a continuar daqui.' }),
    detalhes: { por_que_acontece: '', descartar_outras: '', limites: 'Sem a IA, só consigo guiar os assuntos dos guias e fichas baixados.' },
  });
  return pronto({
    tentativa, entendi: 'Quero entender até onde o computador chega.',
    passo: passo({ chave: 'ate_onde_vai', titulo: 'O que acontece quando você aperta o botão de ligar?', instrucoes: ['Escolha o que mais se parece ou conte com as suas palavras.'], motivo: 'Isso separa falta de energia, falta de imagem, falha ao iniciar e defeito em uso.', respostas: Object.keys(ATE) }),
  });
}
export const descreve = (e: Escopo) => [e.fabricante, e.modelo ?? e.familia, e.revisao && `revisão ${e.revisao}`, e.sistema === 'windows' ? 'Windows' : e.sistema === 'linux' ? 'Linux' : e.sistema, e.versoes?.join(', ')].filter(Boolean).join(' ') || 'qualquer computador';
const evento = (e: { tipo: 'resposta'; passoId: string; respostaId: string } | { tipo: 'fatos'; origem: 'relato'; fatos: Fatos; evidencia: string }): Evento => ({ id: globalThis.crypto.randomUUID(), em: new Date().toISOString(), ...e });

const AREA_GUIA: Record<string, Turno['hipoteses'][number]['area']> = { disco: 'armazenamento', ssd: 'armazenamento', mem: 'memoria', driver: 'driver', cabo: 'video', monitor: 'video', fonte: 'energia', calor: 'temperatura' };
function doGuia(g: Guia, eventos: Evento[], guias: Guia[], r: string | null | undefined, novidade?: string): Partial<Turno> {
  const est = calcular(g, eventos);
  const px = est.proximo;
  const hip: Turno['hipoteses'] = principais(est).map((h) => ({ titulo: h.titulo, area: AREA_GUIA[Object.keys(AREA_GUIA).find((k) => h.id.includes(k)) ?? ''] ?? 'outra', situacao: h.situacao, a_favor: h.aFavor, contra: h.contra, baseada_em: [], mudanca: null }));
  const ult = eventos.at(-1);
  const entendi = r === 'nao_conseguiu' ? 'Sem problema. Esse teste fica como não feito, e seguimos por outro caminho.' : ult?.tipo === 'resposta' ? `Anotei: ${g.passos.find((p) => p.id === ult.passoId)?.respostas.find((o) => o.id === ult.respostaId)?.rotulo.replace(/[.]$/, '') ?? 'sem resposta para esse teste'}.` : novidade ? `Agora ele para em: ${novidade}.` : 'Pelo que você contou, dá para ir direto ao próximo teste.';
  const usa = (p: Passo): Turno['passo'] => ({
    tipo: p.tipo === 'pergunta' ? 'pergunta' : 'acao', chave: p.id, titulo: preencher(g, p.titulo, est.fatos), instrucoes: [preencher(g, p.instrucao, est.fatos), ...(p.comando ? [`Comando: ${p.comando.texto}`] : [])], esperado: p.observar ? preencher(g, p.observar, est.fatos) : null,
    parar_se: p.alerta ?? null, motivo: preencher(g, p.porque, est.fatos), risco: p.risco, efeito: p.irreversivel ? 'apaga_dados' : 'nenhum', como_reverter: p.recuperacao ?? null, condicao_nova: 'Roteiro revisado',
    respostas: p.respostas.map((o) => `guia:${g.id}:${p.id}:${o.id}::${o.rotulo}`), refs: [`guia:${g.id}`],
  });
  const det = (p: Passo) => ({ por_que_acontece: p.entender.conceito, descartar_outras: p.entender.descarta, limites: p.entender.erroComum });
  if (px.tipo === 'passo') return { entendi, hipoteses: hip, passo: usa(px.passo), detalhes: det(px.passo) };
  if (px.tipo === 'bloqueio') { const p = passoQueResolve(g, px.faltas[0]!.passo, est.fatos); if (p) return { entendi: `Antes de seguir falta um cuidado: ${px.faltas[0]!.falta}`, hipoteses: hip, passo: usa(p), detalhes: det(p) }; }
  if (px.tipo === 'desfecho') {
    const d = px.desfecho, seg = d.seguirPara && guias.find((x) => x.id === d.seguirPara);
    if (est.fatos.verificacao_final === 'ok') return { entendi: d.titulo, encerrar: hip.some((h) => h.situacao === 'confirmada') ? 'resolvido' : 'resolvido_causa_incerta', hipoteses: hip, passo: { ...passoVazio, tipo: 'nenhum' }, resposta_direta: preencher(g, d.texto, est.fatos) };
    return { entendi: `${NOMES_DESFECHO[d.situacao]}. ${d.titulo}.`, hipoteses: hip, passo: passo({ tipo: 'encaminhar', chave: `fim_${d.id}`, titulo: d.titulo, instrucoes: [preencher(g, d.texto, est.fatos), ...(d.pendencias ?? [])].slice(0, 4), motivo: seg ? `O próximo assunto é “${seg.titulo}”.` : 'Os testes seguros deste caminho terminaram.', refs: [`guia:${g.id}`] }) };
  }
  return { entendi: 'Os testes seguros deste caminho acabaram sem provar a causa.', hipoteses: hip, passo: passo({ tipo: 'encaminhar', chave: 'limite_seguro', titulo: 'Leve o resumo a um técnico ou mande uma evidência nova', instrucoes: ['Nenhuma peça deve ser comprada só com o que sabemos.', 'Se a tela mudar, escreva o que aparece.'], motivo: 'As evidências não bastam para concluir.' }) };
}
export { discoSuspeito };
