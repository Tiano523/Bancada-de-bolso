# Decisões

1. **O motor decide, a IA só ajuda.** O próximo passo sai de regras escritas nos guias (`compartilhado/motor.ts`). A IA interpreta texto e fotos e pesquisa. Assim o atendimento funciona sem internet e pode ser testado por completo.
2. **Etapa destrutiva exige resposta da pessoa.** Um fato vindo de foto, relato ou IA não libera a etapa. Se o disco alvo mudar, a confirmação anterior cai.
3. **O caso é uma lista de eventos.** Corrigir uma resposta recalcula tudo, e a resposta antiga continua no histórico.
4. **Os casos ficam no celular** (IndexedDB). O servidor não recebe histórico nem equipamentos.
5. **A chave de IA fica no servidor**, com limite diário, mensal e de chamadas.
6. **O risco de uma mudança é calculado por código**, nunca pela IA. Risco médio ou alto espera uma pessoa. Dúvida de segurança suspende o guia.
7. **SQLite do próprio Node**, sem outro serviço para instalar. O Node ainda marca esse módulo como experimental.
8. **Fornecedores trocáveis:** IA e fotos pela interface `Ia` (`servidor/ia.ts`), voz por `app/src/nucleo/voz.ts`, transcrição por endereço no `.env`.
9. **Sem porcentagens.** A tela usa suspeita, causa provável e confirmada por teste.

## Pendências

- Um técnico executar `trocar-sistema`, `falha-de-boot` e `ssd-nao-reconhecido` em um computador de teste.
- Testar em celulares reais (câmera, voz, instalação).
- Exportar e importar os casos.
- Conferir os nomes de menus em um Windows em português.
- Corrigir os links que a verificação real apontou como quebrados (ver ESTADO.md).
