# Revisão técnica A

Feita em 2026-12-26 por revisão automática do projeto, separada de quem escreveu os guias. Não houve revisão humana nem teste em equipamento real. As páginas foram lidas por uma ferramenta que devolve um resumo e, em geral, usa cópia armazenada, não a página ao vivo.

| Guia | Decisão |
|---|---|
| tela-nao-liga | Aprovada |
| falha-de-boot | Pendente: passo novo precisa de outro revisor |
| tela-azul | Aprovada |
| lentidao | Aprovada |
| wifi-sem-internet | Aprovada |
| problemas-de-driver | Pendente: passo novo e fonte de Linux |

Nenhum guia foi bloqueado.

**Mudança comum aos seis:** uma hipótese não aparece mais como “confirmada” se a verificação final falhou.

**Fontes que não consegui abrir (limite de consultas da sessão):** `ms-inicio` (falha-de-boot), `ms-virus` (lentidao), `dell-wifi` e `ubuntu-wifi-driver` (wifi-sem-internet). Nenhuma delas sustenta sozinha um passo de risco médio ou alto.

## tela-nao-liga: aprovada

**Conferido**
- Dell, monitor que não liga: tomada direta, outro cabo, luz, teste em outro computador.
- Dell, problemas de exibição: entrada no menu, outro cabo, porta da placa-mãe como causa comum de “sem sinal”.
- Microsoft, telas em branco: Windows + Ctrl + Shift + B e Windows + P.
- Intel: final “F” exige placa de vídeo. MSI: três DisplayPort, uma HDMI, uma DVI e 2048 SP.
- A página da Intel sobre falta de vídeo não fala de reencaixar memória com o cabo fora da tomada nem de luzes. A da Microsoft não fala de tirar da tomada. Essas fontes foram trocadas ou complementadas.

**Explicações alternativas**
- Segunda tela sem sinal: pode ser só o modo de projeção ou o cabo na placa-mãe. O guia descartava a saída errada quando a outra tela funcionava.
- Logo e depois tela preta: cabo ou placa podem falhar em resolução mais alta. O guia descartava os dois.
- Monitor sem imagem em outro aparelho: pode ser o cabo, a entrada ou o próprio aparelho.

**Riscos:** o passo de memória exige cabo fora da tomada, descarga pelo botão, toque no metal e cuidado com os contatos e a garantia. Há orientação expressa de não comprar monitor ainda.

**Correções**
- `o_que_aparece.respostas`: faltava “Luz acesa, mas sem mensagem” → incluída, e ela também leva à checagem da entrada.
- `projecao`: só para logo e tela preta → também quando a outra tela funciona, antes de mexer em cabos.
- `saida_video.quando`: pulado se outra tela funciona → perguntado também nesse caso.
- `hipoteses`: “logo e preto” descartava cabo, monitor e computador → virou só evidência contra.
- `cabo_corrigido`: confirmado só pela troca → exige que o reencaixe tenha falhado antes.
- `memoria`, `windows` e `energia do monitor`: “confirmada” → “provável”.
- `monitor_defeito`: sugeria comparar com o preço de um usado → pede repetir o teste em outro computador antes de orçamento.
- `monitor_ou_cabo`: desfecho novo, para quem não tem um segundo cabo.
- `extratores`: “segundo monitor não liga” gravava que a outra tela funciona; “não testei outro cabo” gravava cabo testado; “logo depois ficou preta” virava logotipo; “cabo HDMI 2.0” virava entrada HDMI 2; “cabo na HDMI 1 e monitor em HDMI 2” gravava o cabo na HDMI 2 → corrigidos e testados com frases.

**Pendências:** a dica do Caps Lock e o botão “Detectar” não têm fonte citada que os sustente.

## falha-de-boot: pendente

**Conferido**
- Microsoft, Restaurar o computador: diferença entre manter e remover, chave do BitLocker, tela preta por mais de quinze minutos.
- Microsoft: Reparo de Inicialização, ambiente de recuperação (terceira partida), Restauração do Sistema, opções de recuperação, chave do BitLocker, erro 0x7B.
- Dell: USB, ordem de inicialização, disco na BIOS, modo SATA, estalos.
- Ubuntu, “Try Ubuntu”: não altera o disco e criar o pendrive apaga o pendrive. Não diz que abre arquivos do Windows, como o autor avisou.
- Manual do ntfs-3g no Ubuntu: sustenta a leitura de NTFS e informa que Windows hibernado abre só para leitura.

**Explicações alternativas:** voltar uma peça ou opção não prova “sistema procurado no lugar errado”. O texto foi trocado.

**Riscos:** `remover_tudo` e o novo `manter_arquivos` ficam bloqueados sem cópia feita, cópia conferida, situação do BitLocker e autorização do dono. Simulei quem pula a cópia ou a pergunta do BitLocker, e os dois caminhos param em bloqueio.

**Correções**
- `manter_arquivos`: só citado em um texto → passo próprio antes de `remover_tudo`, com os mesmos bloqueios. `remover_tudo` agora exige que ele tenha falhado.
- `remover_tudo.alerta`: sem aviso sobre outras unidades → pede para escolher só a do Windows.
- `copiar_arquivos`: sem fonte para ler NTFS → fonte incluída, com aviso para só copiar e não forçar disco trancado.
- `reparo_inicializacao.porque`: “não apaga documentos” (a fonte não afirma) → “não é uma reinstalação”.
- `instalacao_falhou`: afirmava que os arquivos copiados estavam a salvo, sem saber se havia cópia → pede para confirmar.
- `ordem_boot.alerta`: inclui o que fazer se a chave do BitLocker for pedida.
- `extratores`: “não pede chave”, “não abre sem o pendrive” e “acabei de instalar um jogo” eram lidos ao contrário → corrigidos.

**Pendências**
- Outro revisor, de preferência humano, precisa avaliar `manter_arquivos`: quem o escreveu foi este revisor.
- A pergunta sobre quais unidades apagar não aparece na fonte aberta. Conferir na tela real.
- Abrir `ms-inicio`.

## tela-azul: aprovada

**Conferido**
- Microsoft, tabela de códigos: os dez nomes e números usados batem.
- Microsoft, SFC: DISM vem antes do SFC, não fechar a janela, usa o Windows Update. Por isso os dois comandos no mesmo passo são aceitáveis: é um só procedimento, e o resultado fica como causa incerta.
- Microsoft, 0x1A, 0xEF, 0xC000021A e guia avançado: driver de terceiros é a causa mais comum, e memória é uma entre várias em MEMORY_MANAGEMENT.
- Dell, tela azul: reverter driver, remover atualização, teste de memória e onde ler o resultado.

**Explicações alternativas:** uma falha rara pode sumir por uma hora por acaso. Um teste de memória limpo não elimina a memória, como o próprio guia dizia.

**Riscos:** chave do BitLocker avisada antes do menu de recuperação. Nenhum passo apaga arquivos. Não há conselho de compra.

**Correções**
- `driver_ok` e `peca_ok`: “confirmada” → “provável”, com observação por uma semana.
- `driver_ok.paraDono`: dizia que voltou a versão, mesmo se atualizou → “Ajustei a versão dele”.
- `hipoteses`: memória descartada por teste limpo, disco descartado pelo nome do código, driver descartado após um só driver testado → descartes removidos.
- `driver_suspeito.alerta`: no modo de segurança, só reverter.
- `extratores`: “depois de atualizar o driver” era lido como atualização do Windows; “o jogo não inicia”, como Windows que não abre → corrigidos.

**Pendências:** nenhuma que bloqueie.

## lentidao: aprovada

**Conferido**
- Microsoft, desempenho: Gerenciador de Tarefas, inicialização, arquivos temporários, verificação de vírus. A página não traz percentual de espaço livre.
- Microsoft, códigos de parada: sustenta os 10% a 15% livres.
- Microsoft, backup: cópia em disco externo e OneDrive.
- Dell: lentidão, superaquecimento, sinais de disco falhando, diferença entre HD e SSD. A Dell confirma que SSD melhora a velocidade e manda conferir compatibilidade antes de comprar.

**Explicações alternativas**
- Um programa que ocupa o processador também esquenta o aparelho. O guia mandava direto para superaquecimento.
- Disco em 100% pode ser falta de memória.
- “Navegador lento” pode ser só a internet.

**Riscos:** com sinais de disco falhando, a cópia vem antes de tudo. SSD e memória aparecem só como opção a avaliar, depois de diagnóstico.

**Correções**
- Desfecho `calor`: bastava sinal de calor → exige que nada esteja no limite ou que fechar programas não tenha resolvido.
- `hipoteses`: calor descartado pelo toque, vírus pela verificação rápida, disco por falta de estalo → descartes removidos.
- `limpeza`: também desmarcar instalações anteriores do Windows, que permitem voltar de versão.
- `memoria_pouca`: dizia que a memória ficava no limite com menos programas, o que não foi medido → texto corrigido.
- `extratores`: “programa usa 100% da CPU” virava memória, porque “ram” existe dentro de “programa”; “nem sempre trava” virava sempre → corrigidos.

**Pendências:** abrir `ms-virus`. Achar fonte para “HDD ou SSD” no Gerenciador de Tarefas e para as instalações anteriores do Windows.

## wifi-sem-internet: aprovada

**Conferido**
- Microsoft, Wi-Fi: comandos, trinta segundos no roteador, esquecer rede, comparar aparelhos, redefinição de rede como último recurso.
- Microsoft, `netsh winsock`: o reset devolve o catálogo ao estado limpo e remove componentes de terceiros (LSP). A página não fala em reiniciar o computador nem em reinstalar programas.
- Microsoft, página de login de redes públicas.
- Ubuntu, `rfkill list`: mostra bloqueio por programa e por hardware. Não explica os termos.

**Explicações alternativas:** o celular navegar não descarta bloqueio deste computador no roteador. O cabo funcionar não descarta o Wi-Fi do roteador. O winsock não corrige proxy nem endereço fixo.

**Riscos:** queda em acesso remoto e botão “Reset” já estavam avisados. VPN e antivírus ganharam aviso.

**Correções**
- `qual_sistema`: não havia pergunta de sistema, e usuários de Linux recebiam comandos do Windows → pergunta incluída antes dos comandos.
- `winsock.comando`: efeito vago → informa que VPN, antivírus ou filtro podem parar.
- `hipoteses`: descartes de roteador e de configuração reduzidos ao que os testes mostram.
- `sintoma.descarta`: “senha e sinal estão bons” → o sinal ainda pode estar fraco.
- `extratores`: “nada funciona” virava “outro aparelho também falha”; “celular funciona com 4G” virava Wi-Fi bom → corrigidos.

**Pendências:** abrir `dell-wifi` e `ubuntu-wifi-driver`.

## problemas-de-driver: pendente

**Conferido**
- Microsoft: reverter, atualizar e desinstalar driver, códigos 10, 22, 28, 43 e 45, drivers opcionais, criar ponto de restauração, modo de segurança com a tecla 5.
- Dell, tela azul: com “Reverter Driver” apagado, desinstalar o dispositivo e remover o driver.
- Ubuntu, NVIDIA: “proprietário, testado”, evitar “server”, assinatura e Secure Boot. A página só trata de NVIDIA.

**Explicações alternativas:** imagem estável no modo de segurança não prova que a placa está boa. Não conseguir instalar um driver não é o mesmo que instalar e não resolver.

**Riscos:** a remoção do driver de vídeo deixa o Windows com vídeo básico, em baixa resolução, e isso está avisado. Não há conselho de compra.

**Correções**
- `desinstalar_video`: sem versão anterior, o guia mandava instalar driver no modo de segurança, onde o instalador pode não abrir → passo novo para remover o driver.
- `site_fabricante`: só “funcionou” ou “não mudou” → inclui “não consegui instalar”, que não pesa contra a peça.
- `linux_instalar`: promessa sobre Secure Boot para qualquer driver → limitada a NVIDIA.
- `driver_instalado`: “faltava o driver” → “faltava ou estava errado”.
- Peça que não aparece na lista: pedia um ponto de restauração inútil → vai direto ao desfecho.
- `peca`: ficava descartada mesmo quando a falha voltava → só com a verificação aprovada.
- `extratores`: “atualizei o Windows e o Wi-Fi some” virava tela apagando → corrigido.

**Pendências**
- Outro revisor precisa avaliar `desinstalar_video`: quem o escreveu foi este revisor.
- Falta fonte oficial para “Drivers adicionais” com peças que não sejam NVIDIA.
