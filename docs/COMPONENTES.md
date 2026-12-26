# Componentes, o que recebem e o que devolvem

O pedido fala em especialistas. No app eles são funções com entrada e saída definidas, e não programas independentes. Uma única chamada de IA junta tudo e responde. A matéria (hardware, software, redes) entra pelas fichas que a busca traz.

| Componente | Arquivo | Recebe | Devolve |
|---|---|---|---|
| Leitura da mensagem | `compartilhado/leitura.ts` | Texto da pessoa | Sinais, resultado contado, testes já feitos |
| Leitura da imagem | `servidor/leitor-imagem.ts` | Foto | Foto sem dados pessoais e códigos lidos por OCR |
| Pesquisa no acervo | `servidor/acervo.ts` | Consulta e equipamento | Fichas e trechos compatíveis, com link, versão e data |
| Conversa (IA) | `servidor/ia.ts` | Ficha do caso, histórico, fotos, achados | Um `Turno` validado (`compartilhado/conversa.ts`) |
| Conversa sem IA | `compartilhado/guiado.ts` | Ficha, mensagem, guias e fichas | O mesmo `Turno` |
| Regras | `compartilhado/politica.ts` | `Turno` e ficha | Lista de violações ou o passo trocado |
| Coordenação | `servidor/conversas.ts` | Mensagem | Resposta gravada no banco |
| Coleta diária | `servidor/atualizador.ts` | Fila de fontes | Documentos versionados, mudanças e falhas por fonte |
| Curadoria (IA) | `servidor/atualizador.ts` | Diferença entre versões | Proposta de mudança |
| Revisão (IA, outra chamada) | `servidor/atualizador.ts` | Proposta | Aprovação ou recusa com motivo |
| Pessoa | tela “O que mudou” | Proposta de risco médio ou alto | Decisão |

## Quem revisou esta versão

Toda a revisão foi automática, com a mesma tecnologia nas várias etapas, que pode repetir o mesmo erro. **Nenhum técnico humano revisou o conteúdo.**

| O quê | Quem | Resultado |
|---|---|---|
| 40 fichas do acervo | Revisor que não as escreveu | 28 corrigidas. 30 citações achadas no documento baixado; 10 só conferidas por leitor de páginas, prova mais fraca |
| Código do servidor e do app | Revisor que não o escreveu | 12 problemas, todos corrigidos com teste ou conferência. As correções não tiveram segunda revisão |
| Qualidade da conversa | Avaliador às cegas, uma mensagem por vez | Ver [ACEITE.md](ACEITE.md) |
| Troca das duas fontes de Wi-Fi no Linux | Autorrevisão | O texto do passo não mudou |
| Guias da primeira versão | Três revisores | `docs/revisoes/` |
