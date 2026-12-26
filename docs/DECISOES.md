# Decisões

1. **A conversa manda, os guias ajudam.** Na primeira versão, escolher um guia controlava o atendimento, e a frase “fica na tela de início carregando” caía em áudio. Agora a mensagem vira sinais e fatos, e eles decidem o que consultar.
2. **Uma ficha por caso.** Fatos, hipóteses e tentativas têm origem e estado. Recomendar não conta como feito. Corrigir um fato derruba o que dependia dele, e o antigo continua registrado.
3. **As regras de segurança ficam em código** (`compartilhado/politica.ts`), fora da IA. Uma resposta que viola volta para a IA com o motivo, uma vez. Se insistir, o código troca o passo.
4. **O mesmo motor no app e no servidor.** O modo guiado (`compartilhado/guiado.ts`) responde sem internet no celular. Quando a mensagem sobe, o servidor refaz a resposta com o mesmo código, então o banco e o celular não discordam.
5. **PostgreSQL**, separado ou embutido (PGlite). As mesmas migrações rodam nos dois.
6. **IndexedDB é cache e fila.** O que o servidor não recebeu nunca é apagado por uma sincronização. Uma recusa definitiva vira erro visível e não trava as outras conversas.
7. **O identificador da mensagem nasce no celular.** Reenviar o mesmo identificador devolve a mesma resposta.
8. **Fotos:** até 24 horas no servidor, a não ser que a pessoa peça para guardar. Antes de ir para a IA, o servidor cobre etiqueta de serviço, número de série e QR code que conseguir ler.
9. **Código de erro tem duas leituras.** A IA lê, e um OCR separado confere. Se discordarem, o app pede confirmação.
10. **O acervo guarda o texto das fontes, mas só publica o que a licença permite.** Sem licença aberta, sai um trecho curto com o link.
11. **O risco de uma mudança é calculado por código.** Médio ou alto espera uma pessoa.
12. **Android com Capacitor**, para reaproveitar a tela. O APK é compilado no GitHub Actions porque a máquina de desenvolvimento não alcança os servidores do Android.
13. **Sem porcentagens.** A tela diz o que apoia e o que enfraquece cada hipótese.
14. **Fase 2 suspensa:** aplicativo de computador e pareamento não foram iniciados.
15. **Identidade definida pela pessoa:** laranja, azul-marinho e branco. O urso foi traçado da imagem enviada e vale para o ícone e para o rosto do Faro. No ícone do Android ele fica menor que no original, para as orelhas não serem cortadas. Texto laranja sobre branco usa um tom mais escuro, para dar leitura.
