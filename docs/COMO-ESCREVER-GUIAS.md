# Como escrever um guia

Um guia é um arquivo JSON em `conteudo/guias/`. O motor (`compartilhado/motor.ts`) lê os fatos conhecidos e escolhe o próximo passo: o primeiro da lista que esteja liberado (`quando`), ainda sem resposta e cuja resposta não seja conhecida pelo relato ou pela foto. A ordem dos passos é a ordem de preferência.

Os tipos estão em `compartilhado/tipos.ts` e a linguagem de condições em `compartilhado/condicao.ts`. Use `conteudo/guias/tela-nao-liga.json` como modelo de falha e `trocar-sistema.json` como modelo de tarefa.

## Regras de conteúdo

1. Uma ação por passo. Mude uma variável por vez. Comece pelo teste mais seguro, barato e reversível que separa hipóteses.
2. `instrucao` tem até três frases curtas, em linguagem de bancada. `observar` diz o que olhar. Um iniciante precisa saber responder.
3. Toda ação ou teste cita ao menos uma fonte que foi **aberta e lida** e que sustenta a orientação. Nunca invente link, título ou data. `consultadoEm` é o dia da leitura.
4. Não conclua defeito de peça sem um teste que isole a peça. Situação `confirmada` só quando o teste corrigiu ou isolou a causa. Nunca recomende compra sem evidência.
5. Proibido: abrir fonte ou monitor, medir circuito energizado, improvisar ligação elétrica, burlar controle de acesso, pedir senha ou chave.
6. Passo que pode apagar dados: `irreversivel: true`, `risco: "alto"`, com `exige` (cópia conferida e alvo identificado), `impacto` e `recuperacao`.
7. Abrir o gabinete é `risco: "medio"`, com o cabo fora da tomada escrito no `alerta`.
8. Comando de terminal vai em `comando`, com todos os campos preenchidos.
9. Todo desfecho resolvido exige `verificacao_final=ok`, gravado por um passo `verificacao_final` do tipo `verificacao`.
10. `naoSei` ajuda a descobrir a resposta. `semFerramenta` só existe quando o passo usa ferramenta, e oferece alternativa. `foto` descreve o enquadramento.
11. `extratores` são expressões regulares sobre texto em minúsculas e sem acento. Cuidado com negações.
12. `enquanto` é a condição para continuar testando, por exemplo `resolvido!=sim`. Passos de verificação ignoram.
13. Português do Brasil, frases completas, sem porcentagens inventadas.

Valide com `npm run validar -- id-do-guia`. O validador percorre o guia e aponta passo ou desfecho que nunca é alcançado.
