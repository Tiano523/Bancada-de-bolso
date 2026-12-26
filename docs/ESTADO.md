# O que funcionou, o que foi simulado e o que falta

Situação em 26/12/2026.

## Funcionou de verdade

- 60 testes automáticos, a checagem de tipos e a validação de 12 guias e 8 treinos.
- Casos A e B percorridos no Chrome, em janela de 390 x 844, com servidor real e sem IA.
- Reabrir guias e casos sem conexão, no Chrome do computador.
- Editor de foto, aviso de microfone negado e continuação por texto com a IA fora do ar.
- Uma verificação real das fontes: **9 de 101 abriram**. As demais falharam, quase todas porque a rede do ambiente de desenvolvimento bloqueia os sites. O app registrou "parcial" e manteve os guias. Duas responderam 404 e precisam de conferência:
  - Comunidade Ubuntu: WifiDocs/WirelessTroubleShootingGuide/Commands: link quebrado (404)
  - Comunidade Ubuntu: WifiDocs/WirelessTroubleShootingGuide/Drivers: link quebrado (404)

## Só foi simulado

- Respostas da IA para relato, foto escura, foto que contradiz o relato e pesquisa.
- Mudanças nas páginas, aprovação, suspensão e publicação automática.
- Todos os casos de treino.

## Depende de você ou de um aparelho real

- Chave de IA: nenhuma chamada real foi feita, então qualidade e custo não foram medidos.
- HTTPS: necessário para instalar, usar voz e abrir sem internet no celular.
- Celular real: câmera, voz e instalação não foram testadas em Android nem iPhone.
- Servidor ligado para a verificação diária.
- Teste humano dos guias `trocar-sistema`, `falha-de-boot` e `ssd-nao-reconhecido`, marcados como pendentes no app.
