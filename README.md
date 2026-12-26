# FaroPC

Conversa de suporte em informática. Você conta o que aconteceu com o computador, ou manda uma foto, e o Faro sugere **um passo seguro por vez**, pergunta o que aconteceu e muda de caminho conforme a resposta. O caso só fecha quando você confirma que resolveu.

São três partes neste repositório: o aplicativo Android, a mesma tela no navegador e o servidor, que guarda as conversas e fala com a IA.

O que já foi provado e o que falta está em [docs/ESTADO.md](docs/ESTADO.md).

## Rodar no computador

Precisa do [Node.js](https://nodejs.org) 22.13 ou mais novo.

```bash
npm install
npm run build
npm start
```

O terminal mostra o endereço e um código de convite. Abra o endereço, toque em **Menu > Conta e servidor** e crie sua conta com o convite.

Sem configurar nada, o banco é um PostgreSQL embutido, gravado em `dados/pg`. Para usar um PostgreSQL separado, com Docker:

```bash
cp .env.exemplo .env          # preencha SENHA_BANCO e DATABASE_URL
docker compose up -d
npm start                     # as migrações rodam sozinhas
```

## Colocar no celular

[docs/INSTALAR.md](docs/INSTALAR.md) mostra como baixar o APK, instalar em um Xiaomi, ligar o HTTPS e testar a conexão.

## Ligar a IA

Preencha `ANTHROPIC_API_KEY` no `.env` e reinicie. A chave fica só no servidor. O uso é cobrado, e os limites de gasto estão no mesmo arquivo. O modelo padrão, Claude Opus 5.6, exige que a conta aceite retenção de dados por 30 dias.

Sem a chave, a tela mostra “Análise por IA indisponível”. A conversa segue por perguntas e guias locais, e nenhuma foto é descrita.

## Comandos

| Comando | O que faz |
|---|---|
| `npm run dev` | Servidor e telas com recarga automática |
| `npm run verificar` | Tipos, validação dos guias e testes |
| `npm run atualizar` | Faz agora a verificação das fontes |
| `npm run android` | Leva a tela para o projeto Android (Node 24) |
| `npx tsx testes/avaliacao/rodar.ts dell` | Repete a avaliação do caso Dell com a IA de verdade (cobra uso) |

Para testar em um PostgreSQL de verdade, crie um banco **só para isso** (os testes apagam tudo nele) e rode `TESTE_DATABASE_URL=postgres://... npx vitest run --no-file-parallelism`.

## Pastas

- `app/`: telas
- `android/`: projeto Android (Capacitor)
- `servidor/`: API, contas, IA, acervo, atualização diária e migrações
- `compartilhado/`: regras da conversa, usadas pelo app e pelo servidor
- `conteudo/`: guias, fichas do acervo, lista de fontes e treinos
- `testes/`: testes automáticos, percurso Android e avaliação da conversa

## Documentos

[Estado](docs/ESTADO.md) · [Critérios de aceite](docs/ACEITE.md) · [Instalar](docs/INSTALAR.md) · [Decisões](docs/DECISOES.md) · [Componentes e revisões](docs/AGENTES.md) · [Fontes](docs/FONTES.md) · [Escrever guias](docs/COMO-ESCREVER-GUIAS.md) · [Ferramentas](docs/FERRAMENTAS.md)
