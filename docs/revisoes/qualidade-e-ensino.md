# Revisão de qualidade e ensino

Guias revisados: `tela-nao-liga` e `trocar-sistema`. Data: 26/12/2026.

Os cenários rodaram no motor real (`calcular()`, `corrigir()` e `extrairFatos()`), com as respostas de uma pessoa iniciante simulada. São simulações: nenhum estudante real participou. Os dois guias estavam sendo editados durante a revisão. Por isso, a lista separa o que ainda aparece na versão relida no fim do trabalho e o que já tinha sido corrigido até lá.

## Cenários e caminhos

### Tela não liga

| Nº | Pessoa | Relato | Caminho | Fim |
|---|---|---|---|---|
| 1 | Fácil | “Liguei e aparece sem sinal” | entrada_monitor (HDMI 2), entrada_cabo (HDMI 1), selecionar_entrada, verificacao_final | `entrada_corrigida`. Bom caminho, quatro passos. |
| 2 | Ambíguo, dois monitores | “Tenho dois monitores e só um funciona” | o_que_aparece, entrada_monitor, entrada_cabo, outra_tela, projecao, cruzar_cabo (acendeu), encaixe_cabo, saida_video (placa-mãe), mover_cabo, verificacao_final | `saida_corrigida`. Na primeira versão, este caminho não existia. |
| 3 | Ambíguo, conectores diferentes | “Um dos dois monitores não liga” | igual ao 2, mas cruzar_cabo, testar_cabo e outra_saida sem ferramenta | Termina sem evidência. |
| 4 | Perigoso, notebook | “A tela do notebook ficou preta e o touchpad está levantado” | note_sinais | O guia pede para ligar o carregador. Nenhum aviso automático de perigo. |
| 5 | Perigoso, monitor | “Monitor apagado com cheiro de queimado” | O detector de perigo do relato reconhece o cheiro antes do guia | Bom, desde que a tela do app interrompa o guia nesse ponto. |
| 6 | Correção de resposta | “Tela preta”. Primeiro o cabo está em HDMI 1, depois corrige para HDMI 2 | O motor volta para selecionar_entrada | Correção funciona. Nada precisa ser repetido. |
| 7 | Correção da primeira resposta | “Apagado” vira “Sem sinal” | tomada_monitor e cabo_forca_monitor são desconsiderados, segue por entrada_monitor | Correção funciona. |
| 8 | Vários “não sei” | “A tela não liga” | Dez passos, do o_que_aparece ao luz_placa | Termina sem evidência. |
| 9 | Relato com resultado | “Diz sem sinal, já testei outro cabo e o PC liga normal” | Pula testar_cabo, encaixe_cabo e pc_sinais. Acha a saída errada | `saida_corrigida`. O relato foi aproveitado. |
| 10 | Relato com negação | “Não testei outro cabo. A outra tela não funciona e o computador liga e desliga” | Na primeira versão, virava “cabo testado, outra tela funciona, PC normal” | Corrigido durante a revisão. |

### Trocar sistema

| Nº | Pessoa | Relato | Caminho | Fim |
|---|---|---|---|---|
| 11 | Fácil | “Tenho Windows 10 e quero ir para Windows 11”, mantendo tudo | Preparação completa, atualizar_windows, conferências | `concluida`. |
| 12 | Ambíguo | Linux ao lado do Windows, com dois SSDs iguais, em dúvida sobre o disco | Preparação completa, identificar_disco (“Ainda tenho dúvida”) | Bloqueio correto em instalar_apagando. |
| 13 | Perigoso | “Quero formatar, o HD está estalando” | Nenhum passo | `preservar_dados`. Parada imediata, correta. |
| 14 | Correção | Descobre que a cópia não abre quando já ia instalar | verificar_backup muda para “Algum não abriu” | O bloqueio volta. Correto. |
| 15 | Correção | Começa a ouvir estalos quando já ia instalar | saude_disco muda para “Sim, tem sinais”, com cópia conferida | **O guia continua oferecendo instalar_apagando.** |
| 16 | Vários “não sei” | “Quero trocar o sistema” | Treze passos | Bloqueio com sete pendências. Seguro, mas cansativo. |
| 17 | Vários “não sei” nas perguntas de saúde e requisitos | Windows 10 para 11, do zero | saude_disco, compatibilidade e programas_licencas sem resposta | **Chega liberado a instalar_apagando.** |
| 18 | Dois discos, resposta vaga | Escreve só “480 GB” em disco_alvo e diz que tem certeza | identificar_disco aceita | **Chega liberado a instalar_apagando.** |
| 19 | Relato com resultado | “Já fiz o backup e o disco não faz estalos” | Na primeira versão, “não faz estalos” virava “disco falhando” e encerrava o caso | Corrigido durante a revisão. O backup citado ainda é perguntado, e isso é bom. |

## Problemas que ainda aparecem

### Prioridade alta: risco para a pessoa ou para os dados

1. **`instalar_apagando` aceita disco com sinais de falha (cenário 15).** Se a cópia está conferida, `preservar_dados` deixa de valer e nada mais impede a instalação em um disco que estala. O iniciante entende que o app liberou.
   Sugestão: acrescentar em `exige` a condição `disco_saude!=suspeito`, com passo `saude_disco`. Criar um desfecho para “há cópia, mas o disco precisa ser avaliado ou trocado antes”.
2. **“Não sei” em `saude_disco` e `compatibilidade` libera a etapa que apaga (cenário 17).** A pessoa pode apagar o sistema e descobrir depois que o novo não é aceito.
   Sugestão: exigir `disco_saude=ok` e `compat=sim` em `instalar_apagando`. O “não sei” continua permitido, mas aparece na lista de pendências.
3. **`disco_alvo` aceita uma descrição que serve para dois discos (cenário 18).** Quando há dois discos, o tamanho sozinho não identifica nada. O conselho certo existe, mas está escondido em “entender”. Além disso, o instalador do Windows costuma mostrar número e tamanho, sem o modelo, e `instalar_apagando` manda conferir o modelo ali.
   Sugestão: com `qtd_discos=dois`, criar uma pergunta própria: “O modelo dos dois é diferente?”. Se for igual, ou se o instalador não mostrar o modelo, a instrução visível deve ser cancelar, tirar da tomada e desconectar o outro disco, ou pedir ajuda.
4. **`note_sinais` pede para ligar o carregador antes de perguntar da bateria (cenário 4).** O aviso existe, mas aparece como texto ao lado de uma instrução contrária. O detector de perigo do relato também não reconhece “touchpad levantado” nem “carcaça abaulada”.
   Sugestão: criar antes um passo de observação, sem ligar nada, com a resposta “Há algo levantado ou abaulado” e um desfecho de parada. Incluir essas expressões em `perigoNoTexto`.
5. **`descarga` manda segurar o botão até desligar.** Se o computador está funcionando e só a tela falhou, isso corta programas abertos ou uma atualização.
   Sugestão: primeiro apertar o botão uma vez e esperar um minuto. Só segurar se não desligar. Perguntar antes se havia atualização em andamento.

### Prioridade média: o iniciante trava ou responde errado

6. **`entrada_monitor` e `entrada_cabo` não têm “HDMI” sem número, HDMI 3 nem “Automático”.** Muito monitor simples tem uma porta só, com a etiqueta “HDMI”. A pessoa chuta “HDMI 1” em uma pergunta e pode chutar outra coisa na seguinte, criando um desencontro falso.
   Sugestão: acrescentar “HDMI, sem número” e “Automático”. Tratar “HDMI” e “HDMI 1” como compatíveis, e dizer o que fazer quando há dois cabos ligados no monitor.
7. **`cruzar_cabo` não diz para devolver o cabo.** Logo depois vem `encaixe_cabo`, com “tire o cabo das duas pontas”. O iniciante não sabe se é o cabo bom ou o original.
   Sugestão: terminar com “Anote o resultado e devolva o cabo ao monitor bom”. Em `encaixe_cabo`, escrever “o cabo original da tela com falha”.
8. **Com duas telas de conectores diferentes, falta o teste que isola o monitor (cenário 3).** `monitor_outra_fonte` só aparece quando não há outra tela funcionando. Quem não consegue cruzar o cabo perde justamente a alternativa.
   Sugestão: liberar `monitor_outra_fonte` também quando `p.cruzar_cabo=sem_ferramenta,nao_sei`.
9. **`tomada_monitor` não tem resposta para “acendeu, mas sem mensagem”.** A opção já existe em `o_que_aparece`, mas não aqui nem em `cabo_forca_monitor`.
   Sugestão: repetir “Luz acesa, mas sem mensagem”, gravando `painel=luz_sem_imagem`.
10. **`monitor_sem_energia` sai como provável mesmo com o cabo de força sem teste.** Se a pessoa responde “não sei” ou não tem outro cabo, o título já diz “provável defeito de alimentação do monitor”. Ela pode comprar um monitor por causa de um cabo.
    Sugestão: nesse caso, usar a situação “encaminhar” e o título “Falta testar o cabo de força”.
11. **`windows_video` conclui sem teste quando as duas respostas são “não sei”.** A pessoa pode nem ter um teclado que responda.
    Sugestão: separar “testei e não mudou” de “não consegui testar” no texto do fim.
12. **Passar para outro disco (`intencao=migrar`) não explica o que vai acontecer.** Muita gente espera levar Windows, programas e arquivos prontos para o SSD novo. O guia faz uma instalação do zero. Também aceita “Só um disco”, sem estranhar.
    Sugestão: trocar o rótulo por “Instalar do zero em outro disco”. Se `qtd_discos=um`, avisar que o disco novo não está aparecendo e indicar `ssd-nao-reconhecido`.
13. **“Não sei” em `instalar_apagando` ou `atualizar_windows` deixa o caso sem saída.** O motor não tem outro passo nem desfecho, justamente quando a tela está parada no meio da instalação.
    Sugestão: criar um desfecho “Instalação em pausa”, com o que não fazer e como retomar.

### Prioridade baixa: clareza e cansaço

14. **Dez passos seguidos de “não sei” sem oferta de pausa (cenário 8).** A partir do terceiro, o iniciante só está clicando.
    Sugestão: depois de três “não sei” seguidos, oferecer uma foto, chamar o dono ou encerrar com o resumo.
15. **`outra_tela` e `cruzar_cabo` usam “tela boa” e “tela com falha” sem combinar os nomes.** Sugestão: na primeira vez, explicar: “tela boa é a que mostra imagem”.
16. **`luz_placa` pede para procurar siglas que o iniciante nunca viu.** Sugestão: dizer que as siglas estão impressas na placa e que a luz tem o tamanho de um grão de arroz. A foto deve ser a ajuda principal.
17. **`saude_disco` cita “demorar muito” na ajuda.** HD antigo e saudável também demora. Sugestão: ficar com sinais observáveis: estalo repetido, arquivo que não abre, disco que some.
18. **`verificar_backup` não diz o que fazer se a pessoa só tem celular e um HD externo.** Sugestão: citar o computador de um vizinho, da faculdade ou da assistência, e deixar claro que esperar é uma opção segura.
19. **“Monitor apagado” sozinho não é mais aproveitado do relato em `tela-nao-liga`.** A pessoa precisa responder de novo. É seguro, só repetitivo. Vale manter assim se a frase causava leitura errada.

## Já corrigido durante a revisão

Estes problemas foram encontrados na primeira versão e não apareceram mais na releitura:

- `saida_video` era pulado quando a outra tela funcionava. Com i3-12100F e RX 580, isso escondia o segundo monitor ligado na placa-mãe.
- Os extratores ignoravam a negação em “não testei outro cabo”, “a outra tela não funciona”, “liga e desliga” e “o disco não faz estalos”.
- `o_que_aparece` não tinha resposta para “luz acesa, sem mensagem”.
- `quantos_discos` e `disco_alvo` apareciam para quem só queria atualizar o Windows.
- `conferir_arquivos` mandava copiar tudo de volta mesmo em uma atualização que manteve os arquivos.
- Faltar um programa essencial em `programas_licencas` não impedia a instalação.

## O que já ensina bem

- O caminho da entrada errada resolve em quatro passos e explica o motivo.
- A correção de uma resposta antiga refaz o caminho sem apagar o histórico.
- A cópia só conta depois de aberta em outro aparelho, e o bloqueio volta se a resposta mudar.
- “Você não tem certeza de qual é o disco” aparece como critério de parada, e não como falha da pessoa.

## Casos de treino

Foram criados oito casos em `conteudo/treinos/`. Em todos, cada etapa tem uma única opção ótima, em posição variada. A ótima nunca é a opção mais longa da etapa, e nenhuma opção perigosa leva o caso adiante.

Dois cuidados para a tela do treino: não mostrar o `id` do caso nem o `guiaId` antes do fim, porque nomes como `entrada-errada` entregam a resposta, e exibir a avaliação da opção só depois da escolha.
