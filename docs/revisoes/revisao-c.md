# Revisão técnica e de segurança C: itens escritos depois da primeira revisão

- Data: 2026-12-26
- Revisor: segunda revisão automática do Faro, separada de quem escreveu os itens. Sem revisão humana.
- Método: leitura dos itens, três fontes abertas (Dell, energia em notebook; Microsoft, restaurar o PC; Microsoft, drivers) e simulação de percursos com respostas sorteadas, correções e fatos injetados. As demais fontes não foram reabertas. Nada foi executado em equipamento real.

## Decisão por guia

| Guia | Situação | Motivo |
|---|---|---|
| tela-nao-liga | aprovado | Seguro e coerente, com ressalvas escritas |
| problemas-de-driver | aprovado | Passo novo reversível e apoiado em fonte |
| trocar-sistema | pendente | Pode apagar dados, ninguém executou, e há uma falha no motor (pendência 1) |
| falha-de-boot | pendente | Pode apagar dados e ninguém executou |

`ssd-nao-reconhecido` continua pendente e não foi alterado.

## Resultado das simulações

- **Respostas e correções, 40 mil percursos:** `instalar_apagando` foi liberado 2.652 vezes, nenhuma com exigência em falta.
- **Fatos injetados, antes da correção:** um conjunto de fatos aceito por `filtrarFatos`, como viria da IA, preenchia cópia, disco e chave sem a pessoa responder. Era uma falha real.
- **Fatos injetados, depois da correção:** 5.853 liberações em `trocar-sistema` e 50 em `falha-de-boot`, nenhuma sem as respostas da pessoa. A amostra de `falha-de-boot` é pequena.
- **Bateria suspeita, 40 mil percursos:** nenhum recebeu instrução de carregar. Corrigir a resposta para “estufada” ou “não sei” encerra na hora.

## Decisão por item

### tela-nao-liga

| Item | Decisão | Justificativa e correção |
|---|---|---|
| `olhar_bateria` | aprovado com correção | Não tinha fonte. Incluída `dell-notebook`, que também cita o notebook balançando na mesa. A resposta “normal” deixou de ser um fato: o relato ou a IA não podem mais pular este passo. |
| `note_sinais` | aprovado com correção | Só abre com a resposta “Está tudo reto” dada pela pessoa. `note_externa` e `atalho_video` seguem a mesma regra no notebook. |
| `descarga` | aprovado | Tenta o desligamento normal antes de segurar o botão e avisa sobre atualização. |
| `cruzar_cabo`, `encaixe_cabo` | aprovados | Dizem para devolver o cabo e qual cabo mexer. |
| `monitor_outra_fonte` | aprovado | Quando a pessoa não conseguia cruzar o cabo, o caminho podia acabar sem conclusão. `caminho_da_tela` agora cobre esse caso, com texto ajustado. |
| `entrada_monitor`, `entrada_cabo`, `selecionar_entrada` | aprovados | Dez combinações testadas. HDMI sem número combina com HDMI 1 e 2. “Automático” leva a escolher a entrada à mão. |
| `bateria_suspeita` | aprovado com correção | Não dizia o que fazer com o carregador já ligado. Agora manda tirar da tomada, se for seguro. |
| `falta_cabo_forca`, `monitor_sem_energia` | aprovados | Só há suspeita do monitor depois de testar outro cabo de força. |
| `windows_video` | aprovado | O texto separa “testei” de “não consegui testar”. |
| Extrator de touchpad | aprovado com correção | “Touchpad não está levantado” era lido como bateria estufada. Agora respeita negações, ignora a base do monitor e reconhece “bateria estufada”. |

### trocar-sistema

| Item | Decisão | Justificativa e correção |
|---|---|---|
| `diferenciar_discos` | aprovado | “Iguais” e “não sei” mantêm o bloqueio. |
| `instalar_apagando` | aprovado com correção | As 12 exigências funcionam. As que dependem de uma resposta agora pedem também a resposta ao passo. A mesma regra vale para `atualizar_windows`. |
| `disco_avaliar` | aprovado | Separa a cópia salva do disco ruim e impede a instalação. |
| `instalacao_pausada` | aprovado | Manda cancelar antes de confirmar e não desligar depois de começar. |

### falha-de-boot: `manter_arquivos`

Aprovado no conteúdo. A Microsoft confirma que a opção mantém arquivos pessoais, remove aplicativos e configurações, pode pedir a chave do BitLocker e pode deixar a tela preta por mais de quinze minutos. Correções: o aviso da tela preta passou para o texto visível, a chave entrou no alerta e as exigências pedem resposta da pessoa, também em `remover_tudo`.

### problemas-de-driver: `desinstalar_video`

Aprovado. A Microsoft confirma o caminho e informa que o Windows tenta reinstalar o driver ao reiniciar. Correção: o texto avisa que, se a tela apagar de novo, o mesmo driver pode ter voltado.

### texto.ts: `perigoNoTexto`

Aprovado com correção. A negação antiga alcançava qualquer “não” próximo, e “a tela não liga e saiu fumaça” não gerava aviso. Agora a negação só vale quando há apenas palavras de ligação até o sinal.

| Frase | Antes | Agora |
|---|---|---|
| não tem cheiro de queimado | sem aviso | sem aviso |
| a tela não liga e saiu fumaça | **sem aviso** | fumaça |
| sem fumaça mas com cheiro de queimado | **sem aviso** | cheiro de queimado |
| caiu água no notebook | líquido | líquido |
| touchpad não está levantado | aviso indevido | sem aviso |

Também passaram a ser reconhecidos “molhei o notebook”, “derrubei água”, “joguei café”, “a bateria inchou”, “a tampa está estufada” e “cheiro muito forte de queimado”.

## Pendências

1. **Alta, no motor.** Corrigir o texto de `disco_alvo` depois de `identificar_disco` mantém a confirmação antiga, e a instalação segue liberada para um disco que a pessoa não confirmou. O JSON não resolve isso. Sugestão: em `calcular` ou `corrigir`, invalidar `identificar_disco` e `diferenciar_discos` quando `disco_alvo` mudar. Um fato novo vindo da IA tem o mesmo efeito.
2. **Alta, na tela.** Um fato citado no relato não dispensa mais a resposta. O bloqueio precisa abrir o passo que falta e aceitar a resposta. O motor já aceita; a tela não foi testada.
3. **Humana.** Executar `trocar-sistema`, `falha-de-boot` e `ssd-nao-reconhecido` em computador de teste, com e sem BitLocker.
4. **Média.** `ssd-nao-reconhecido` não foi avaliado quanto a fatos injetados.
5. **Baixa.** Falta HDMI 3. Alguns caminhos com vários “não sei” terminam sem conclusão, inclusive em notebook.
6. **Baixa.** O detector ainda dá aviso a mais em listas com vírgula (“não tem fumaça, cheiro de queimado ou faísca”) e em “a energia caiu e a água acabou”. “Fez um estouro” não é reconhecido.
