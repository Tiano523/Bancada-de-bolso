# Bancada de Bolso

Assistente de suporte em informática para usar no celular, ao lado do computador com defeito. Você conta o que aconteceu, e o app sugere **um teste seguro por vez**, explica o motivo e só fala em causa confirmada quando um teste confirma.

Funciona sem internet e sem IA. Com uma chave de IA no servidor, também lê fotos, entende o relato e pesquisa com links.

## Rodar no computador

Precisa do [Node.js](https://nodejs.org) 22.13 ou mais novo.

```bash
npm install
npm run build
npm start
```

O terminal mostra um endereço com o código de acesso. Abra no navegador do computador ou, na mesma rede Wi-Fi, no celular. Para instalar no celular, usar voz e abrir sem internet é preciso HTTPS: veja [docs/INSTALAR.md](docs/INSTALAR.md).

## Ligar a IA (opcional e cobrada por uso)

```bash
cp .env.exemplo .env
```

Preencha `ANTHROPIC_API_KEY` no `.env` e reinicie. A chave fica só no servidor e nunca vai para o celular nem para o GitHub. Os limites de gasto ficam no mesmo arquivo. O modelo padrão, Claude Opus 5.6, exige que a conta aceite retenção de dados por 30 dias.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor e telas com recarga automática |
| `npm test` | Testes automáticos |
| `npm run validar` | Percorre todos os caminhos dos guias |
| `npm run verificar` | Tipos, guias e testes |
| `npm run atualizar` | Faz agora a verificação diária das fontes |
| `npm run demo:atualizacao` | Demonstra a atualização com páginas **simuladas** |
| `npm run build:demo` | Gera a demonstração em um arquivo só |

## Documentos

- [Instalar no celular](docs/INSTALAR.md)
- [O que funcionou, o que foi simulado e o que falta](docs/ESTADO.md)
- [Roteiro de demonstração](docs/DEMONSTRACAO.md)
- [Decisões de arquitetura](docs/DECISOES.md)
- [Agentes e responsabilidades](docs/AGENTES.md)
- [Fontes](docs/FONTES.md)
- [Como escrever um guia](docs/COMO-ESCREVER-GUIAS.md)

## Pastas

- `app/`: telas (PWA)
- `servidor/`: API, IA, atualização diária e banco SQLite
- `compartilhado/`: regras do atendimento, usadas pelo app, pelo servidor e pelos testes
- `conteudo/`: guias e casos de treino, em JSON
- `testes/`: testes automáticos
