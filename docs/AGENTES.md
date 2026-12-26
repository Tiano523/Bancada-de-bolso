# Agentes e responsabilidades

## Durante a construção

| Papel | Quem fez | O que entregou |
|---|---|---|
| Coordenação e arquitetura | Agente principal | Motor, integração, decisões |
| Pesquisa e curadoria | Subagentes separados | Rascunho dos guias com fontes |
| Revisão técnica e segurança | Três subagentes que não escreveram os itens revisados | `docs/revisoes/revisao-a.md`, `revisao-b.md`, `revisao-c.md` |
| Qualidade e ensino | Subagente separado | `docs/revisoes/qualidade-e-ensino.md` |
| Telas, servidor e testes | Agente principal | **Autorrevisão:** o código das telas e do servidor não teve revisor independente |

Todos são agentes de IA da mesma família, portanto podem errar juntos. Nenhuma pessoa revisou o conteúdo ainda.

## Dentro do app, na atualização diária

1. **Verificador (código):** lê as fontes, respeita `robots.txt` e compara com a versão anterior.
2. **Curadoria (IA):** diz se a mudança afeta o guia e propõe um texto.
3. **Revisão técnica (IA, outra chamada):** tenta derrubar a proposta e registra explicação alternativa e riscos.
4. **Teste dos caminhos (código):** percorre o guia alterado.
5. **Pessoa:** decide tudo o que tem risco médio ou alto, dúvida de segurança ou link quebrado.

Só mudanças de baixo risco, aprovadas nas etapas 3 e 4, são publicadas sozinhas. Toda versão pode ser restaurada.
