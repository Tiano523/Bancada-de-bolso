/** Tipos do domínio. Um guia é DADO (JSON); o motor em motor.ts decide o próximo passo. */

export type Risco = 'baixo' | 'medio' | 'alto';
export type Fatos = Record<string, string>;

/** Condição em texto. Ver condicao.ts. Ex.: "painel=sem_sinal & !entrada_monitor?" */
export type Condicao = string;

export interface Fonte {
  id: string;
  titulo: string;
  responsavel: string;
  url: string;
  /** Modelo, sistema ou versão a que a fonte se aplica. */
  aplicaA: string;
  publicadoEm?: string;
  /** AAAA-MM-DD da última consulta real à página. */
  consultadoEm: string;
}

export interface Resposta {
  id: string;
  rotulo: string;
  fatos: Fatos;
}

export interface Comando {
  sistema: string;
  texto: string;
  finalidade: string;
  privilegio: string;
  efeito: string;
  esperado: string;
  desfazer: string;
}

export interface Exigencia {
  se: Condicao;
  falta: string;
  /** Passo que resolve a pendência. */
  passo: string;
}

export interface Passo {
  id: string;
  tipo: 'pergunta' | 'teste' | 'acao' | 'verificacao';
  /** Só em tarefas: agrupa os passos na lista interativa. */
  fase?: string;
  titulo: string;
  instrucao: string;
  observar?: string;
  porque: string;
  entender: { conceito: string; descarta: string; erroComum: string };
  quando?: Condicao;
  risco: Risco;
  alerta?: string;
  irreversivel?: boolean;
  /** Pré-condições obrigatórias. Sem elas o motor devolve um bloqueio, nunca o passo. */
  exige?: Exigencia[];
  impacto?: string;
  recuperacao?: string;
  comando?: Comando;
  /** Se presente, o passo aceita texto livre, gravado neste fato. */
  campoLivre?: { fato: string; rotulo: string; exemplo: string };
  respostas: Resposta[];
  /** Ajuda mostrada ao tocar em "Não sei"; o motor segue sem esta resposta. */
  naoSei: string;
  /** Ausente quando o passo não usa ferramenta (o botão não aparece). */
  semFerramenta?: string;
  /** Enquadramento sugerido para foto. Ausente quando foto não ajuda. */
  foto?: string;
  fontes: string[];
}

export interface Evidencia { se: Condicao; texto: string }

export interface Hipotese {
  id: string;
  titulo: string;
  /** Plausibilidade inicial (1 a 5). Só ordena; nunca é exibida. */
  peso: number;
  aFavor: Evidencia[];
  contra: Evidencia[];
  descartada?: Condicao;
  provavel?: Condicao;
  confirmada?: Condicao;
}

export type Situacao = 'confirmada' | 'provavel' | 'resolvido_incerto' | 'concluida' | 'encaminhar' | 'continuar';

export interface Desfecho {
  id: string;
  quando: Condicao;
  situacao: Situacao;
  titulo: string;
  texto: string;
  /** Hipótese ligada ao desfecho, se houver. */
  causa?: string;
  /** Explicação simples para o dono do computador. */
  paraDono: string;
  pendencias?: string[];
  /** Outro guia que continua o caso. */
  seguirPara?: string;
}

export type SituacaoRevisao = 'aprovado' | 'pendente' | 'suspenso';

export interface Guia {
  id: string;
  versao: number;
  atualizadoEm: string;
  titulo: string;
  tipo: 'falha' | 'tarefa';
  resumo: string;
  /** Expressões populares, usadas na busca e na triagem. */
  sintomas: string[];
  componentes: string[];
  codigos: string[];
  risco: Risco;
  /** Quando o modelo ou a revisão da peça são indispensáveis, e por quê. */
  precisaModelo?: string;
  preRequisitos: string[];
  ferramentas: string[];
  criteriosDeParada: string[];
  verificacaoFinal: string[];
  /** Vocabulário fechado: só estes fatos e valores são aceitos. valores vazio = texto livre. */
  fatos: Record<string, { rotulo: string; valores: Record<string, string> }>;
  /** Lidos sobre texto normalizado (minúsculas, sem acento). */
  extratores: { padrao: string; fatos: Fatos }[];
  /** Condição para continuar testando; ex.: "imagem!=voltou". Passos de verificação ignoram. */
  enquanto?: Condicao;
  hipoteses: Hipotese[];
  passos: Passo[];
  desfechos: Desfecho[];
  fontes: Fonte[];
  revisao: { situacao: SituacaoRevisao; revisor: string; em: string; observacoes: string };
}

/* ---------- Atendimento ---------- */

export interface Anexo {
  id: string;
  nome: string;
  /** Data URL já recortada e tarjada. Só existe no aparelho e só se a pessoa mandar guardar. */
  dados?: string;
  momento: 'antes' | 'depois' | 'indefinido';
  em: string;
}

export interface LeituraFoto {
  qualidade: 'boa' | 'parcial' | 'insuficiente';
  visivel: { foto: number; regiao: string; texto: string }[];
  textos: { foto: number; regiao: string; literal: string; legibilidade: 'legivel' | 'duvidoso' | 'ilegivel' }[];
  interpretacao: string[];
  fatos: { chave: string; valor: string; evidencia: string }[];
  pedirFoto: string | null;
  comparacao: string | null;
  perigo: string | null;
}

/** invalida: eventos posteriores feitos com o texto antigo. Se confirmavam esse texto (ex.: o disco alvo), deixam de valer. */
export type Evento =
  | { id: string; em: string; tipo: 'resposta'; passoId: string; respostaId: string; texto?: string; corrigido?: string[]; invalida?: string[] }
  | { id: string; em: string; tipo: 'fatos'; origem: 'relato' | 'foto' | 'manual'; fatos: Fatos; evidencia: string; fotos?: string[]; corrigido?: string[]; invalida?: string[] };

export interface Equipamento {
  id: string;
  apelido: string;
  dono: 'meu' | 'outra_pessoa';
  tipo: 'desktop' | 'notebook' | 'outro';
  config: { cpu?: string; gpu?: string; placaMae?: string; memoria?: string; discos?: string; sistema?: string; telas?: string; notas?: string };
}

export interface Atendimento {
  id: string;
  criadoEm: string;
  atualizadoEm: string;
  modo: 'problema' | 'tarefa' | 'treino';
  relato: string;
  guiaId: string | null;
  guiaVersao: number | null;
  equipamentoId: string | null;
  sistema: string;
  ultimaVezOk: string;
  mudancas: string;
  eventos: Evento[];
  anexos: Anexo[];
  leituras: { em: string; anexos: string[]; leitura: LeituraFoto }[];
  pesquisas: { em: string; termo: string; resposta: RespostaPesquisa }[];
  anotacoes: string;
  resumoEditado: string | null;
  emergencia: string | null;
  encerradoEm: string | null;
  guiasAnteriores: string[];
}

/* ---------- Pesquisa ---------- */

export interface LinkPesquisa {
  titulo: string;
  url: string;
  responsavel: string;
  tipo: 'oficial' | 'pista';
  data: string | null;
  consultadoEm: string;
}
export interface RespostaPesquisa { texto: string; links: LinkPesquisa[]; semFonte: boolean }

/* ---------- Atualização diária ---------- */

export type ResultadoExecucao = 'sem_mudancas' | 'com_novidades' | 'parcial' | 'falhou';

export interface Execucao {
  id: string;
  origem: 'agendada' | 'manual' | 'demonstracao';
  inicio: string;
  fim: string | null;
  resultado: ResultadoExecucao | null;
  verificadas: number;
  falhas: { fonteId: string; motivo: string }[];
  /** Sites que não permitem leitura automática: a pessoa confere. Não contam como falha. */
  manuais: { fonteId: string; motivo: string }[];
  propostas: string[];
  /** Documentos cujo texto mudou nesta execução. */
  mudancas?: number;
  detalhe: string;
}

export interface Alteracao { caminho: string; antes: string; depois: string }

export interface Parecer {
  revisor: string;
  tipo: 'automatico' | 'ia' | 'humano';
  decisao: 'aprovada' | 'pendente' | 'bloqueada';
  justificativa: string;
  em: string;
}

export interface Proposta {
  id: string;
  criadaEm: string;
  guiaId: string;
  fonteId: string;
  tipo: 'mudanca' | 'link_quebrado' | 'duvida_seguranca';
  resumo: string;
  diferencas: string;
  evidencia: { url: string; trecho: string; consultadoEm: string };
  alteracoes: Alteracao[];
  risco: Risco;
  exigeHumano: boolean;
  situacao: 'pendente' | 'publicada' | 'rejeitada' | 'bloqueada';
  pareceres: Parecer[];
  simulada: boolean;
}

export interface EstadoBase {
  horario: string;
  fuso: string;
  ultimaTentativa: string | null;
  ultimoSucesso: string | null;
  ultimaPublicacao: string | null;
  proximaExecucao: string;
  execucoes: Execucao[];
  pendentes: number;
  suspensos: string[];
}

/* ---------- Treino ---------- */

export interface OpcaoTreino {
  id: string;
  rotulo: string;
  consequencia: string;
  /** otima: separa hipóteses; util: ajuda pouco; desperdicio: gasto ou repetição; perigosa: risco. */
  avaliacao: 'otima' | 'util' | 'desperdicio' | 'perigosa';
  comentario: string;
  /** Etapa seguinte. Ausente = continua na mesma. */
  vaiPara?: string;
}
export interface CasoTreino {
  id: string;
  titulo: string;
  nivel: 'facil' | 'ambiguo' | 'perigoso';
  assunto: string;
  guiaId: string;
  equipamento: string;
  relato: string;
  inicio: string;
  etapas: { id: string; situacao: string; opcoes: OpcaoTreino[] }[];
  /** Mostrada só no fim. */
  causa: string;
  licao: string;
  revisao: { pergunta: string; opcoes: { texto: string; correta: boolean; correcao: string }[] };
  fontes: Fonte[];
}
