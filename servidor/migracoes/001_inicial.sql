-- Contas e sessões
CREATE TABLE usuarios(
  id uuid PRIMARY KEY, login text NOT NULL UNIQUE, senha text NOT NULL, curador boolean NOT NULL DEFAULT false, criado_em timestamptz NOT NULL DEFAULT now());
CREATE TABLE sessoes(
  token text PRIMARY KEY, usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE, criado_em timestamptz NOT NULL DEFAULT now(), expira_em timestamptz NOT NULL);
CREATE INDEX sessoes_usuario ON sessoes(usuario_id);

-- Dados de cada pessoa
CREATE TABLE equipamentos(
  id text NOT NULL, usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE, dados jsonb NOT NULL, atualizado_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(usuario_id, id));
CREATE TABLE atendimentos(
  id uuid PRIMARY KEY, usuario_id uuid NOT NULL REFERENCES usuarios ON DELETE CASCADE, equipamento_id text,
  titulo text NOT NULL DEFAULT '', estado text NOT NULL DEFAULT 'aberto', objetivo text NOT NULL DEFAULT '', resto jsonb NOT NULL DEFAULT '{}', legado jsonb,
  criado_em timestamptz NOT NULL DEFAULT now(), atualizado_em timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY(usuario_id, equipamento_id) REFERENCES equipamentos(usuario_id, id) ON DELETE SET NULL (equipamento_id));
CREATE INDEX atendimentos_lista ON atendimentos(usuario_id, atualizado_em DESC);
-- O id da mensagem nasce no aparelho: reenviar a mesma mensagem nunca duplica.
CREATE TABLE mensagens(
  id uuid PRIMARY KEY, atendimento_id uuid NOT NULL REFERENCES atendimentos ON DELETE CASCADE, ordem integer NOT NULL,
  envio jsonb NOT NULL, turno jsonb, modo text, aviso text, situacao text NOT NULL CHECK (situacao IN ('processando','respondida','falhou')),
  criado_em timestamptz NOT NULL DEFAULT now(), processando_desde timestamptz NOT NULL DEFAULT now(), UNIQUE(atendimento_id, ordem));
CREATE UNIQUE INDEX uma_resposta_por_vez ON mensagens(atendimento_id) WHERE situacao = 'processando';
CREATE TABLE anexos(
  id uuid PRIMARY KEY, mensagem_id uuid NOT NULL REFERENCES mensagens ON DELETE CASCADE, ordem integer NOT NULL, tipo text NOT NULL, dados bytea,
  analisada boolean NOT NULL DEFAULT false, reter boolean NOT NULL DEFAULT false, expira_em timestamptz, criado_em timestamptz NOT NULL DEFAULT now());
CREATE INDEX anexos_mensagem ON anexos(mensagem_id);
CREATE INDEX anexos_expira ON anexos(expira_em) WHERE dados IS NOT NULL AND NOT reter;
CREATE TABLE fatos(
  atendimento_id uuid NOT NULL REFERENCES atendimentos ON DELETE CASCADE, id text NOT NULL, ordem integer NOT NULL, chave text NOT NULL, rotulo text NOT NULL, valor text NOT NULL,
  origem text NOT NULL, mensagem_id text NOT NULL, estado text NOT NULL, motivo text, PRIMARY KEY(atendimento_id, id));
CREATE TABLE hipoteses(
  atendimento_id uuid NOT NULL REFERENCES atendimentos ON DELETE CASCADE, id text NOT NULL, ordem integer NOT NULL, titulo text NOT NULL, area text NOT NULL, situacao text NOT NULL,
  a_favor jsonb NOT NULL, contra jsonb NOT NULL, baseada_em jsonb NOT NULL, mudanca text, PRIMARY KEY(atendimento_id, id));
CREATE TABLE tentativas(
  atendimento_id uuid NOT NULL REFERENCES atendimentos ON DELETE CASCADE, id text NOT NULL, ordem integer NOT NULL, chave text NOT NULL, titulo text NOT NULL, tipo text NOT NULL,
  efeito text NOT NULL, estado text NOT NULL, resultado text, nota text NOT NULL, baseada_em jsonb NOT NULL, PRIMARY KEY(atendimento_id, id));
CREATE TABLE referencias_usadas(
  mensagem_id uuid NOT NULL REFERENCES mensagens ON DELETE CASCADE, ref text NOT NULL, titulo text NOT NULL, url text, versao integer, lida_em timestamptz, PRIMARY KEY(mensagem_id, ref));

-- Acervo técnico, comum a todos e sem dado pessoal
CREATE TABLE guias(
  id text NOT NULL, versao integer NOT NULL, dados jsonb NOT NULL, atual boolean NOT NULL, em timestamptz NOT NULL DEFAULT now(), motivo text NOT NULL, PRIMARY KEY(id, versao));
CREATE UNIQUE INDEX guia_atual ON guias(id) WHERE atual;
CREATE TABLE fontes(
  id text PRIMARY KEY, url text NOT NULL UNIQUE, pagina text NOT NULL, titulo text NOT NULL, responsavel text NOT NULL, leitor text NOT NULL, autoridade text NOT NULL, idioma text NOT NULL DEFAULT 'pt',
  licenca text, assuntos text[] NOT NULL DEFAULT '{}', escopo jsonb NOT NULL DEFAULT '{}', guias text[] NOT NULL DEFAULT '{}', no_acervo boolean NOT NULL DEFAULT false, suspensa boolean NOT NULL DEFAULT false,
  situacao text NOT NULL DEFAULT 'nunca' CHECK (situacao IN ('nunca','verificado','falhou','manual','quebrado','pendente')), motivo text NOT NULL DEFAULT '',
  hash text, etag text, modificado text, versao integer NOT NULL DEFAULT 0, falhas integer NOT NULL DEFAULT 0,
  ultima_tentativa timestamptz, ultima_leitura timestamptz, ultima_mudanca timestamptz, proxima_tentativa timestamptz);
CREATE TABLE documentos(
  fonte_id text NOT NULL REFERENCES fontes ON DELETE CASCADE, versao integer NOT NULL, hash text NOT NULL, texto text NOT NULL, lido_em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(fonte_id, versao));
CREATE TABLE trechos(
  id text PRIMARY KEY, fonte_id text NOT NULL, versao integer NOT NULL, titulo text NOT NULL, texto text NOT NULL, codigos text[] NOT NULL,
  busca tsvector GENERATED ALWAYS AS (to_tsvector('portuguese', titulo || ' ' || texto) || to_tsvector('english', titulo || ' ' || texto)) STORED,
  FOREIGN KEY(fonte_id, versao) REFERENCES documentos ON DELETE CASCADE);
CREATE INDEX trechos_busca ON trechos USING gin(busca);
CREATE INDEX trechos_codigos ON trechos USING gin(codigos);
CREATE TABLE fichas(
  id text NOT NULL, versao integer NOT NULL, fonte_id text NOT NULL REFERENCES fontes, dados jsonb NOT NULL, atual boolean NOT NULL,
  estado text NOT NULL CHECK (estado IN ('pendente','revisado','suspenso')), motivo text NOT NULL DEFAULT '', revisor text, em timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(id, versao));
CREATE UNIQUE INDEX ficha_atual ON fichas(id) WHERE atual;

-- Rotina diária
CREATE TABLE execucoes(id uuid PRIMARY KEY, chave text NOT NULL UNIQUE, inicio timestamptz NOT NULL, fim timestamptz, dados jsonb NOT NULL);
CREATE UNIQUE INDEX uma_execucao_por_vez ON execucoes((true)) WHERE fim IS NULL;
CREATE TABLE mudancas(
  id uuid PRIMARY KEY, execucao_id uuid REFERENCES execucoes, fonte_id text NOT NULL REFERENCES fontes ON DELETE CASCADE, tipo text NOT NULL, versao integer, resumo text NOT NULL, diferenca text NOT NULL DEFAULT '',
  impacto jsonb NOT NULL DEFAULT '[]', em timestamptz NOT NULL DEFAULT now());
CREATE INDEX mudancas_em ON mudancas(em DESC);
CREATE TABLE propostas(id text PRIMARY KEY, criada_em timestamptz NOT NULL, situacao text NOT NULL, dados jsonb NOT NULL);
-- Dúvidas sem documento. Só termos técnicos, sem ligação com pessoa ou caso.
CREATE TABLE lacunas(termo text PRIMARY KEY, vezes integer NOT NULL DEFAULT 1, ultima timestamptz NOT NULL DEFAULT now());
CREATE TABLE uso(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, em timestamptz NOT NULL DEFAULT now(), funcao text NOT NULL, modelo text NOT NULL, entrada integer NOT NULL, saida integer NOT NULL, buscas integer NOT NULL, usd double precision NOT NULL);
CREATE INDEX uso_em ON uso(em);
CREATE TABLE meta(k text PRIMARY KEY, v text NOT NULL);
