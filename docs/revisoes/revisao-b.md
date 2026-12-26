# Revisão técnica e de segurança: lote B

Revisor: Agente de revisão técnica (IA), sem revisão humana. Data: 26/12/2026.
O revisor não escreveu os guias. Nenhum passo foi executado em computador real: a revisão usou leitura, abertura de fontes e simulação do motor.

| Guia | Decisão |
| --- | --- |
| trocar-sistema | Pendente de dados (teste por uma pessoa) |
| pc-sem-energia | Aprovada |
| superaquecimento | Aprovada |
| reinicializacoes | Aprovada |
| ssd-nao-reconhecido | Pendente de dados (teste por uma pessoa) |
| audio-ausente | Aprovada |

## Limites desta revisão

- As páginas foram lidas pela ferramenta WebFetch, que resume o conteúdo e às vezes usa cópia guardada de semanas antes. Alguns trechos vieram como paráfrase.
- O limite de consultas da ferramenta foi atingido várias vezes. Por isso, nem todas as fontes citadas nos guias foram abertas. As que faltaram estão em cada seção.
- Nomes de menus e serviços em português não foram conferidos em um Windows real.
- A página da HP sobre adaptadores abriu sem texto útil e não foi usada.

## trocar-sistema: pendente de dados

**Justificativa.** A tarefa pode apagar dados. As falhas de lógica encontradas foram corrigidas, mas o caminho completo precisa ser percorrido por uma pessoa em computador de teste.

**Conferido**
- Fim do suporte em 14/10/2025 e atualizações estendidas para uso pessoal até 12/10/2027, na versão 22H2 e na maioria dos mercados: página de fim de suporte da Microsoft (`ms-fim-suporte`). A data está certa.
- Requisitos do Windows 11, app Verificação de integridade do PC e exigência do Windows 10 2004 para atualizar: `ms-requisitos`. O app não verifica placa gráfica nem tela.
- Três opções do que manter, mesma edição e licença ligada à conta: `ms-reinstalar`.
- Opção Voltar: existe e vale por 10 dias; preserva arquivos e remove o que foi instalado depois (`ms-recuperacao`, acrescentada). A fonte anterior não trazia prazo.
- Pendrive de 8 GB, que é apagado: `ms-midia` e `ubuntu-pendrive`. Teste sem instalar não altera o disco: `ubuntu-testar`.
- BitLocker e “instalar ao lado”: `ubuntu-instalar`, `ubuntu-bitlocker` e `ubuntu-desligar-bitlocker`. Com BitLocker ligado, o instalador não consegue instalar ao lado sem perda de dados. **O guia original liberava esse caminho para quem só tinha a chave.**
- Chave de 48 dígitos e impossibilidade de recriá-la: `ms-bitlocker`.

**Explicação alternativa considerada.** “Trocar o sistema” pode ser só uma atualização. O motor trata condição negativa como verdadeira quando o fato é desconhecido. Assim, quem respondia “Não sei” sobre a intenção recebia o passo que apaga.

**As seis exigências do passo que apaga.** Cópia feita, cópia conferida, criptografia, disco identificado, mídia e plano de volta funcionam e estão mantidas. Uma sétima foi acrescentada para dual boot com BitLocker. Limite conhecido: abrir três arquivos em outro aparelho não prova que a cópia está completa.

**Correções**
- `atualizar_windows.quando`: liberava “atualizar” do 11 para o 10 → só libera caminhos possíveis.
- `instalar_apagando`: seis exigências → sete, com BitLocker desligado quando os dois sistemas ficam no mesmo disco.
- Desfecho novo `intencao_indefinida`: sem intenção definida, o guia para antes de apagar.
- Desfecho novo `programa_essencial`: “falta um programa essencial” não tinha efeito → para antes da instalação do zero.
- `quantos_discos` e `disco_alvo`: apareciam para quem só atualiza → só no caminho que apaga.
- `nao_compativel`: mandava ativar TPM → pede antes a chave do BitLocker e a cópia.
- `conferir_arquivos`: mandava copiar tudo de volta sempre → só depois de instalação do zero.
- `intencao`: explica que “passar para outro disco” é instalar do zero e copiar, não clonar.
- Extratores: “não quero formatar” e “sem formatar” viravam instalação do zero → ignorados. “Não quero Linux” e “hd não está falhando” também. “ssd somente” deixou de contar como disco que some.
- Ordem: a lista de programas vem antes da compatibilidade.

**Riscos que ficam.** Escolher o disco errado no instalador e cópia incompleta. O texto avisa sobre os dois, mas nenhum bloqueio elimina erro humano.

**Pendências**
- Uma pessoa testar os caminhos: atualizar, instalar do zero, dual boot e outro disco.
- Migração: o guia serve para instalação nova em outro disco. Clonagem pede um guia próprio.
- Windows 7 ou 8: aqui só há instalação do zero. As etapas de tela não foram conferidas nesses sistemas.
- Quem usa Linux hoje recebe instruções de identificação de disco mais curtas.

## pc-sem-energia: aprovada

**Justificativa.** Os testes são externos e reversíveis, exceto o reencaixe de dois conectores com o cabo fora da tomada.

**Conferido**
- Tomada testada com outro aparelho, sem régua, troca do cabo e adaptador aprovado: `dell-sem-energia`. Régua que falha sem aviso: `dell-mesa`.
- Botão por 30 a 35 segundos: `dell-mesa` e `dell-sem-energia`.
- Chave I/O e conectores de 24 pinos e do processador: `intel-nao-liga`, `msi-sem-energia`, `msi-liga-desliga`.
- Sinais de bateria estufada: `dell-notebook`.
- Carregador: `dell-carregador` manda usar carregador original do fabricante e cita potência insuficiente ou incompatibilidade.

**Dúvida do carregador.** Não achei fonte oficial aberta que sustente “potência igual ou maior” como regra geral. A orientação passou a ser o carregador indicado pelo fabricante. Tensão, conector e potência viraram conferência adicional. USB-C mostra várias tensões, por isso vale a lista do fabricante; esta observação é conhecimento geral, sem fonte aberta.

**“Não sei” em perigo.** Mantido como “pare”. Errar para o lado seguro custa uma nova checagem, e o texto explica como corrigir a resposta.

**Explicação alternativa considerada.** Trocar de tomada também desliga a máquina por completo, o que pode soltar uma proteção da fonte. Por isso o texto ao dono não afirma mais que o computador “estava bom”. No carregador, pode ter sido só a bateria vazia ou mau contato.

**Correções**
- `carregador.instrucao` e `naoSei`: regra geral → carregador indicado pelo fabricante.
- `carregador_corrigido`: compra direta → testar o antigo mais uma vez antes de comprar.
- `conexoes.quando`: aparecia com tipo desconhecido, inclusive para notebook → só computador de mesa. Alerta para não abrir tudo-em-um.
- Hipótese `botao`: “confirmada” em desacordo com o desfecho incerto → “provável”.
- Extratores: “liguei na tomada e nada” contava como outra tomada testada → exige “outra”, “troquei” ou “direto”. O mesmo para cabo e carregador. “Não senti cheiro de queimado” não aciona mais perigo.

**Não abertas:** `asus-sem-energia`. Não é a única fonte de nenhum passo.

**Pendências.** O modelo exato é necessário para o carregador e para a posição dos conectores.

## superaquecimento: aprovada

**Conferido**
- Desligamento de proteção, poeira, cabo da ventoinha e fixação do cooler: `intel-calor`. A página recomenda procurar o fabricante em computador de marca.
- Limite por modelo, redução de velocidade e desligamento: `intel-limite`. A mesma página diz que ficar no limite durante trabalho pesado não é, necessariamente, motivo de preocupação. `amd-calor` confirma o papel do Tjmax.
- Ar em lata, distância e nada de compressor: `asus-calor`. Lata em pé e sem aspirador: `dell-ventoinha`. Não soprar com a boca: `dell-notebook-ar`.
- Ordenar por CPU e bateria estufada: `dell-calor`. Ruído e outro teste de ventoinha: `intel-ventoinha`.

**Segurar a ventoinha.** Nenhuma fonte aberta manda segurar com o dedo. A Dell orienta jatos curtos e evitar que a ventoinha gire rápido (`dell-limpeza`, acrescentada). A instrução agora diz isso; o dedo de leve ficou só como ajuda.

**Explicação alternativa considerada.** Processador saudável pode encostar no limite em jogo. Reiniciar fecha vários programas ao mesmo tempo. Ventoinha que gira pode soprar pouco.

**Correções**
- Hipótese `contato.provavel`: valia para calor só em uso pesado → exige calor parado ou desligamento.
- `contato_termico`: “o calor é real” → pede confirmar com o fabricante se é normal.
- `fechar`: reiniciar levava a “confirmada” → resposta e desfecho novos, com causa incerta.
- Hipótese `ventoinha.descartada`: bastava girar → só com temperatura normal.
- `poeira.alerta`: ventoinha parada pede só uso leve.
- Extratores: “a ventoinha nunca parou” contava como parada → ignorado.

**Não aberta:** `asus-bios` (PDF). **Pendências.** Limite e forma de leitura dependem do modelo.

## reinicializacoes: aprovada

**Conferido**
- BugcheckCode zero e diferente de zero, botão pressionado, memória, fonte e calor: `ms-evento41`.
- Eventos 1074, 1001, 41 e 6008: `ms-eventos`. A fonte não define ordem de leitura; a ordem é escolha do guia.
- `mdsched` e evento 2001 sem erros: `ms-memoria`.
- Remover atualização e o aviso sobre risco: `ms-remover`. Reverter driver: `ms-driver`.
- `perfmon /rel`: `dell-confiabilidade`. Tirar acessórios e rever mudanças: `dell-quedas`.
- Horário ativo: `ms-horario`, acrescentada. O caminho lido é do Windows 11.

**BugcheckCode é difícil?** Sim, para iniciante. O texto agora diz onde clicar e qual linha procurar. Quem não achar responde “Não sei”, e o guia segue sem inventar energia como causa.

**Explicação alternativa considerada.** Um 1074 pode ser só a pessoa desligando. Um 41 com código 0 também aparece quando alguém segura o botão. Saída de ar morna não descarta calor: com o cooler solto, o calor não chega lá.

**Correções**
- Hipótese `calor`: descartada com a mão na saída de ar → perde força, mas continua possível.
- `evento`: o 1074 só vale no minuto da queda e sem pedido da pessoa. O 6008 não tem código, e o rótulo foi separado.
- `antes_do_windows`: indica falha de boot se o logotipo do Windows aparece.
- `energia_suspeita`: inclui o botão pressionado como explicação.
- `desinstalar.alerta`: usar só como teste. `sem_causa`: informar peça nova.
- Extratores: “nunca deu tela azul”, “não é só em jogo” e “liguei na tomada” corrigidos.

**Ponto discutível mantido.** `programa_corrigido` segue “confirmada”: a falha começou após a mudança, sumiu ao desfazê-la e a conferência exige passar do maior intervalo entre quedas. Se voltar, vale o desfecho de falha intermitente.

- Atualizações pendentes podem prender o computador em reinícios: `dell-reinicia`. Instalar as atualizações e reverter driver como tentativa: `ms-parada`.

**Fontes:** todas foram abertas. `intel-limite` e `msi-liga-desliga` estão descritas nos guias anteriores.

## ssd-nao-reconhecido: pendente de dados

**Justificativa.** O bloqueio do passo irreversível resistiu aos testes. Falta executar em computador real.

**Conferido**
- Inicializar apaga tudo, GPT é o padrão e sequência do volume: `ms-inicializar`.
- Offline, Não inicializado, Não alocado e RAW, com aviso para não formatar se há arquivos: `ms-disco`.
- Letra da unidade, opção cinza e partições EFI e recuperação: `ms-letra`. O nome do menu foi ajustado ao da página em português.
- “Online” libera leitura e gravação: `ms-online`, acrescentada.
- Lista na BIOS, encaixe e portas divididas: `asus-disco`. Modo SATA e encaixe a 30 graus: `dell-ssd`. Outro computador: `intel-ssd`. Chaves B e M: `kingston-tipos`.
- MSI FAQ 2822: vale só para quatro placas X299 (GAMING M7 ACK, GAMING PRO CARBON AC, X299M-A PRO e GAMING PRO CARBON). O guia já usa como exemplo e manda ler o manual do modelo.

**Caminhos de perda de dados testados no motor.** SSD com dados e não inicializado: para. Conteúdo desconhecido e não alocado: bloqueia. Novo, mas não identificado: bloqueia. Nenhum chegou a inicializar.

**Explicação alternativa considerada.** Disco Offline pode ser cópia de outro. Disco visto na BIOS pode ter mau contato intermitente. O segundo computador pode não aceitar o tipo de SSD; o desfecho já avisa.

**Correções**
- `volume.alerta`: não colocar Online se os arquivos são únicos e o disco dá sinais de falha, ou se é clone.
- `volume.porque`: “não apagam arquivos” → “não formatam o disco”.
- `bios` e `outro_pc`: “descarta” e “está bom” → suspeita menor.
- `encaixe` e `mover`: cuidado com bateria interna. Pré-requisito novo: chave do BitLocker antes de abrir.
- Extrator: “encaixei o ssd” contava como reencaixe → exige recolocar.

**Não abertas:** `kingston-suporte` e `seagate-perda`. O alerta sobre clone é cautela do revisor, sem fonte aberta.

**Pendências.** Teste por uma pessoa dos passos Online e inicializar, fonte oficial sobre disco clonado Offline e manual do modelo exato.

## audio-ausente: aprovada

**Conferido**
- Serviços, atualizar e reverter driver: `ms-atualizacao`. A Microsoft põe o driver antes dos serviços; o guia inverte porque reiniciar serviço é mais reversível.
- Saída, mudo, volume do próprio aparelho e reinício de serviços: `ms-som`. Fone ou caixa em outro aparelho: `dell-sem-som`.
- Mixer e saída por programa: `ms-programa`. Bluetooth: `ms-bluetooth`.
- HDMI só toca em tela com alto-falante: `dell-hdmi`. Cores usuais e portas da frente e de trás: `asus-som`.

**Explicação alternativa considerada.** Reiniciar serviço ou driver não mostra o motivo da parada. Som em outra saída não separa entrada com defeito de driver daquele caminho; o desfecho já diz isso.

**Correções**
- `servico.quando`: aparecia com um só programa mudo → só quando falta som em tudo.
- `software_corrigido.paraDono`: “tinha travado” → causa não provada.
- `saida.observar`: testar outra porta para aparelho USB.
- Extrator: “não é bluetooth” → ignorado.

**Não abertas:** `ms-sem-som`, `dell-conectar` e `dell-monitor`. Nenhum passo depende só delas.

## Observação sobre o validador

O validador sorteia 4.000 percursos. Em `trocar-sistema`, que tem muitas exigências, mudanças válidas podem ser acusadas de “nunca alcançado” por falta de sorteios. Com 30.000 percursos, todos os passos e desfechos dos seis guias foram alcançados. Sugestão ao responsável: aumentar as rodadas nesse guia.
