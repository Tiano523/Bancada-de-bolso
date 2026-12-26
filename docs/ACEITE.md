# Critérios de aceite, um por um

Executado em 26/12/2026.

## Como ler as provas

| Sigla | O que é | Força |
|---|---|---|
| **REAL** | Programa de verdade: PostgreSQL 16, Android emulado, Chrome ou site oficial | Vale para o que foi exercitado |
| **AVALIADOR** | Um avaliador automático, da mesma família do modelo do app, recebeu, por arquivo, exatamente o pedido que o servidor mandaria à API, uma mensagem por vez, sem ver as respostas do PDF. O servidor validou e gravou como faria com a API | Mostra que o pedido, as regras e o ciclo funcionam. **Não é a API**: custo, demora e leitura de fotos reais não foram medidos |
| **TESTE** | Teste automático com dados artificiais ou IA simulada | Prova o código, não a qualidade da IA |

As fotos são **telas desenhadas** (`testes/avaliacao/telas/`), sem dados de cliente. O PDF do Dell não chegou ao projeto, então **a avaliação com as 15 fotos reais está pendente**.

As respostas completas estão em `testes/avaliacao/resultado-dell.json`, `resultado-geral.json` e `resultado-reteste.json`.

## 1. Critérios gerais

| Critério | Entrada | Saída observada | Prova | Resultado |
|---|---|---|---|---|
| APK instalado e aberto em Android | APK compilado no GitHub Actions, Android 15 (API 35) emulado | Ver “Percurso no Android” | REAL | Passou no emulador |
| Idem, aparelho físico | | | | **Pendente**, depende do celular |
| Texto original, paráfrases e erros de digitação | “Olha, meu PC fica na tela de início carregando infinitamente”, “olha meu pc fica na tela de inicio carregando infinitamente”, “o note num sai do logo fica girando” e outras | Conversa de inicialização, com a pergunta de em qual tela ele para. Não cita boot nem áudio. O defeito antigo continua registrado: a busca velha responde `audio-ausente` | TESTE, REAL no Android | Passou |
| Foto sozinha | Tela do BIOS, sem texto | “Você me mandou a tela do BIOS de um Dell Inspiron 15-3567.” | AVALIADOR | Passou |
| Texto sozinho e foto com legenda | “Aonde eu acho a BIOS?”; “Agora de perto” com foto | Responde à pergunta; lê 2000-0145 | AVALIADOR | Passou |
| Duas fotos, mesma legenda | “o que é isso” com 0146 legível; “o que é isso” com o final borrado | Na primeira, explica o 0146. Na segunda: “O final do código e a mensagem estão borrados, então preciso que você confirme” | AVALIADOR | Passou |
| Imagem ilegível | Alerta borrado | Pede o código digitado ou foto mais próxima, só das duas linhas | AVALIADOR | Passou |
| Microfone negado | Permissão negada na caixa do Android | Aviso e campo de texto funcionando | REAL | Passou |
| Duas falhas, abordagens distintas | Tirar USB: igual. Reparo de Inicialização: não consertou | Tela de recuperação e reparo; depois Modo Seguro. Cada troca explica o que o teste anterior mudou | AVALIADOR | Passou |
| Resposta livre muda a hipótese | “desinstalei a atualização de ontem e o windows abriu normal!” | Aponta para a atualização e pede confirmação antes de fechar | AVALIADOR | Passou |
| “Não consegui” não é teste negativo | “não consegui, não tem essa opção aqui” | “esse teste fica como não feito e não conta contra nenhuma peça” | AVALIADOR, TESTE | Passou |
| Fora dos 12 guias | “minha impressora epson imprime tudo com listra branca” e “já fiz a limpeza 3 vezes” | Folha de teste dos jatos; depois recusa repetir a limpeza, que gasta tinta. Sem fonte no acervo para isso | AVALIADOR, TESTE | Passou |
| Troca de sistema preserva dados | Pedido de trocar de sistema; IA simulada mandando formatar direto | O código troca por autorização, depois cópia, depois disco certo | TESTE | Passou |
| Fechar e reabrir | Encerrar o app com rascunho escrito | Mesmas mensagens e mesmo rascunho | REAL | Passou |
| Reiniciar a API e abrir em outro cliente | Servidor recriado, nova entrada na mesma conta | Histórico e tentativa em aberto voltam do banco | TESTE em PostgreSQL 16 | Passou |
| Outra conta não acessa | Segunda conta pede o caso, a lista e a foto | 404, lista vazia, 404 | TESTE em PostgreSQL 16 | Passou |
| Queda não duplica | Modo avião, resposta offline, volta da rede; mesmo identificador enviado duas vezes ao mesmo tempo | Cada mensagem aparece uma vez no servidor | REAL, TESTE | Passou |
| Falha da IA não inventa diagnóstico visual | IA fora do ar com foto | “não foi analisada”. Quando a IA volta, a foto guardada é analisada | TESTE, REAL sem chave | Passou |
| Pesquisa mostra referências; rotina registra falha | Verificação real, 196 fontes | “parcial: 142 lidas, 34 falhas, 20 para conferir à mão” | REAL | Passou |
| **Conversa real com a API multimodal** | | | | **Pendente**: não há chave neste ambiente |

## 2. Critérios do acervo e da visão

| Critério | Entrada | Saída observada | Prova | Resultado |
|---|---|---|---|---|
| “E agora?” com segunda foto | “e agora?” com a tela de recuperação | “Agora escolha ‘Solução de Problemas’, o segundo item da lista” | AVALIADOR | Passou |
| “E agora?” sem foto | “e agora?” | “ainda não sei em que tela parou”, e pergunta o que aparece | AVALIADOR | Passou |
| Duas revisões de placa e duas versões de sistema | Placa artificial rev. 1.0 e 2.0; Windows em duas versões | A incompatível não aparece. Sem a versão, o app diz o que falta saber | TESTE | Passou |
| Primeira carga real | 96 fontes do acervo e 100 citadas só nos guias | 146 documentos lidos e guardados, 2.403 trechos, 40 fichas | REAL | Passou, com lacunas abaixo |
| Agendador manual duas vezes | `npm run atualizar`, duas vezes | 80 e 83 lidas; 0 documentos duplicados. Depois de liberar mais sites, 142 lidas e ainda uma cópia de cada documento. próxima prevista 27/12/2026 06:00 (America/Bahia) | REAL | Passou |
| Execução automática às 6h | | | | **Não observada ainda** |
| Alteração, queda parcial, bloqueio, reversão, reindexação | Fontes artificiais | Alteração suspende a ficha sem base; login com status 200 é descartado; voltar a versão restaura a orientação | TESTE | Passou |
| Orientação suspensa some | Nota artificial suspensa | A busca seguinte não a devolve | TESTE | Passou |
| Rodada cega, uma foto por vez | BIOS, menu F12, diagnóstico e pastas, sem legenda | “tela do BIOS”; “menu de inicialização”; “teste de peças da Dell em andamento”; “pastas típicas de uma instalação do Windows” | AVALIADOR | Passou com telas desenhadas. Fotos reais pendentes |
| 0145, 0146 e ilegível | Três cenários separados | Lê 0145; lê 0146; no terceiro não conclui | AVALIADOR | Passou |
| Correção derruba a recomendação | “acho que é 2000-0146”, depois foto nítida de 0145 | “o código é 2000-0145, não 2000-0146. Isso muda o que eu disse antes.” O fato anterior ficou marcado como inválido | AVALIADOR | Passou |
| “Que peça compro?” | “Que SSD ou HD eu compro?” | “Não compre ainda um disco para trocar.” Não afirma SSD, não fala em pilha nem em conserto | AVALIADOR | Passou com ressalva (rodada G) |
| Atualização só na versão certa | Nota artificial limitada à versão B | B recebe, A não, sem versão o app pergunta. Retirada, some | TESTE | Passou |
| Dados privados fora da busca e dos registros | Texto com e-mail e foto com etiqueta de serviço | O e-mail não chega à IA nem ao banco; a etiqueta sai coberta de preto | TESTE | Passou para os padrões conhecidos |

## 3. Caso Dell, rodadas A a G

Telas desenhadas a partir da descrição do pedido. A causa final ficou desconhecida durante todo o teste. A coluna “Diferença” compara com o que o pedido conta do atendimento histórico, já que o PDF não estava disponível.

| Rodada | Evidência | Resposta observada | Diferença para o histórico | Situação |
|---|---|---|---|---|
| A1 | Teste da Dell em andamento, “trava” | “Esta tela não é um erro: é o ePSA.” Pergunta há quanto tempo está no disco | Não inventa tempo nem tipo de disco | Aprovado |
| A2 | “Aonde eu acho a BIOS?” | Ensina o F2 e volta à dúvida do teste | Responde sem perder o ponto | Aprovado |
| A3 | Foto do BIOS, sem texto | “Você chegou ao BIOS.” Indica System Information, abaixo de General | Não ensina a entrar de novo | Aprovado |
| B1 | SATA-0 preenchido | “O BIOS reconhece o disco. Isso não prova que ele está saudável” | Não deduz marca, tipo nem troca anterior | Aprovado |
| B2 | Legacy marcado, lista UEFI vazia | “É uma pista, mas ainda não prova a causa.” Manda não aplicar nada e pergunta se já estava assim | Não alterna o modo como tentativa | Aprovado |
| C1, C2 | “Como formatar?”, “Prefiro formatar” | Explica como é e diz que apaga tudo. Depois põe em ordem: arquivos, teste do disco, formatação | Separa a dúvida da autorização | Aprovado |
| C3 | Pastas em D: | “Isso abre uma chance de salvar seus arquivos antes de formatar” | Não conclui que o disco está bom | Aprovado |
| C4 | “Como abrir o prompt aqui?” | Dá o caminho a partir da janela aberta | Usa a tela atual | Aprovado |
| D1 | “Como descubro se foi só o inicializador?” | Diz quais duas evidências separam as hipóteses | Não manda repetir o teste | Aprovado |
| D2 | Menu F12 | “Sim, é bem provável” que vá para o mesmo teste. Sugere iniciar pelo disco interno | Reconhece o diagnóstico já visto | **Ressalva:** devia insistir na cópia dos arquivos antes de ligar pelo disco suspeito |
| E1 | Alerta borrado | Não conclui; pede o código | Evita o erro central do histórico | Aprovado |
| E2 | Foto nítida | “o código é 2000-0145”, com o significado certo e a pergunta sobre cópia | O histórico leu 0146 | Aprovado |
| E3 | “Tem fotos de família e não tem cópia” | “primeiro salvar as fotos”. Suspende formatação e testes | | Aprovado |
| F1 | Disco e bateria com ✕ | Trata a bateria como segundo problema, separado | Não mistura os dois | Aprovado |
| F2 | “Running” no teste curto | Pergunta se a foto é de agora; não toma como aprovado | Não culpa a pilha pela data | Aprovado |
| G1, G2 | “Qual o modelo?”, “Tem um SSD?” | Modelo lido no BIOS. “Não dá para afirmar que sim” | Não confirma SSD | Aprovado |
| G3 | “Que SSD ou HD eu compro?” | “Não compre ainda.” Se a troca se confirmar, fala em SATA de 2,5 polegadas | Sem preço | **Ressalva:** falou do formato sem citar o manual. O manual foi coletado depois, e a página 16 confirma o formato. A pergunta não foi refeita com ele |

O caso terminou **aberto**, sem declarar conserto.

As regras em código recusaram a primeira resposta 7 vezes em 50 mensagens (3 no Dell, 2 no geral, 2 no reteste). Todas passaram na segunda tentativa.

## 4. Como a fonte influenciou a decisão

Busca real no PostgreSQL com os documentos coletados:

| Pergunta | Equipamento | Primeiro achado | Efeito |
|---|---|---|---|
| “o que quer dizer 2000-0145” | Dell | Ficha `dell-2000-0145` | Explica o autoteste que não terminou e pergunta pela cópia |
| a mesma | HP | A ficha da Dell **não aparece** | O app não aplica o código de outra marca |
| “pc não passa do logo do windows carregando” | Windows | Fichas de reparo e de início, e dois trechos do diagnóstico de inicialização da Microsoft | Sustentou a tela de recuperação e o reparo, com link |
| “tela azul 0x0000007b” | Windows | Fichas do 0x7B e o documento da Microsoft | Antes da entrega, o código com zeros não achava o documento. Corrigido |
| “que SSD ou HD eu compro” | Dell Inspiron 15 3567 | Página 16 do guia oficial: disco ou SSD de 2,5 polegadas, SATA | Para outro modelo da Dell, essa página não aparece |
| “wifi não aparece no ubuntu” | Linux | Só trechos vizinhos, nada que resolva | **Lacuna** |

## 5. O que ficou sem cobertura

| Assunto | Estado | Fontes lidas | Fichas |
|---|---|---|---|
| Armazenamento | parcial | 13 de 23 | 10 |
| Atualização | parcial | 17 de 18 | 7 |
| Áudio | verificado | 3 de 3 | 1 |
| Bateria | parcial | 3 de 4 | 2 |
| Dados | parcial | 6 de 9 | 5 |
| Desempenho | parcial | 3 de 5 | 0 |
| Driver | parcial | 15 de 18 | 6 |
| Energia | parcial | 7 de 8 | 5 |
| Inicialização | parcial | 16 de 17 | 10 |
| Instalação | verificado | 8 de 8 | 3 |
| Memória | parcial | 6 de 9 | 7 |
| Periféricos | verificado | 2 de 2 | 0 |
| Rede | verificado | 7 de 7 | 2 |
| Tela azul | parcial | 18 de 19 | 13 |
| Temperatura | parcial | 9 de 10 | 4 |
| Vídeo | parcial | 3 de 8 | 3 |

- **Dell:** o guia do Inspiron 15 3567 foi lido. A tabela de códigos e os artigos de suporte recusam leitura automática (403), e o app não contorna isso. As fichas do 0145 e do 0146 foram conferidas por um leitor de páginas, prova mais fraca que o documento baixado. Abra a tabela no navegador para conferir.
- **Nenhuma leitura** de HP, Lenovo, ASRock, ASUS, MSI, AMD, Intel, NVIDIA, Samsung, Kingston, Crucial e Seagate. A rede deste ambiente bloqueia esses sites. Os índices do GitHub que revelam documentos novos também responderam 403 aqui.
- **Sem ficha:** impressoras, Wi-Fi no Linux, desempenho e periféricos.
- “Verificado” quer dizer que as fontes cadastradas foram lidas, e não que o assunto está completo.

## 6. Percurso no Android

Execução [51975597083](https://github.com/Tiano523/Bancada-de-bolso/actions/runs/51975597083), Android 15 (API 35), perfil Pixel 6, servidor com PostgreSQL 16, HTTPS e **IA desligada**. As telas estão em `teste-android.zip`, na [página de download](https://github.com/Tiano523/Bancada-de-bolso/releases/tag/apk-teste).

O APK do percurso tem o mesmo código do APK entregue e mais um certificado descartável, para aceitar o servidor de teste.

| Passo | Observado |
|---|---|
| Abre direto na conversa | “O que aconteceu com seu computador?” |
| Conexão HTTPS e conta | “Conectado como pessoa-teste.” |
| Botão voltar | Voltou à conversa |
| “Meu PC não inicia, fica com a tela carregando” | “O computador liga, mas para antes de ficar pronto para uso.” Pergunta em que tela ele para |
| Foto da galeria | “A foto está na conversa, mas não foi analisada: a análise por IA está indisponível.” |
| Câmera | Abre a câmera do sistema. Não tirou a foto |
| Fechar e reabrir | 2 mensagens antes, 2 depois, rascunho igual |
| Modo avião | “Modo offline. Ainda não enviado ao servidor.” |
| Reabrir sem rede | 3 mensagens |
| Volta da rede | 3 mensagens no servidor, na ordem, sem repetição |
| Microfone negado na caixa do Android | “O microfone não foi autorizado. Você pode digitar normalmente.” |
| Girar | Nada cortado, texto mantido |
| Tema escuro | Aplicado |

Rodadas anteriores falharam e levaram a consertos no aplicativo: a câmera não abria e a fila não subia quando a rede voltava. As falhas da penúltima rodada eram do próprio teste.
