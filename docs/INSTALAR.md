# Instalar no celular

São três etapas: ligar o servidor, dar a ele um endereço HTTPS e instalar o aplicativo.

## 1. Ligar o servidor

No computador, siga “Rodar no computador” do [README](../README.md). Deixe a janela do terminal aberta. Nela aparece o **convite**, pedido ao criar a conta.

## 2. Dar um endereço HTTPS ao servidor

O aplicativo só conversa com endereços HTTPS. `localhost` não serve, porque no celular isso é o próprio celular.

**Tailscale (recomendado).** Só os seus aparelhos acessam. O plano pessoal era gratuito em dezembro de 2026; confira no site.

1. Instale o Tailscale no computador e no celular, com a mesma conta.
2. No site do Tailscale, em DNS, ative **HTTPS Certificates**.
3. No computador: `tailscale serve --bg 8787`
4. Anote o endereço `https://...ts.net` que aparecer.

**Cloudflare Tunnel (teste rápido).** `cloudflared tunnel --url http://localhost:8787` cria um endereço temporário e **público**. Quem tiver o endereço vê a tela de entrada, e só o convite e a sua senha protegem os dados. Desligue depois.

## 3. Instalar o aplicativo Android

**Pelo APK pronto**

1. No celular, abra <https://github.com/Tiano523/Bancada-de-bolso/releases/tag/apk-teste>.
2. Toque em `FaroPC-3.0.0.apk`. O arquivo é assinado com chave de teste, por isso o Android avisa que ele não veio da loja.
3. No Xiaomi, se o Android bloquear: **Configurações > Permitir desta fonte**, para o navegador que você usou. Volte e toque em **Instalar**. Pode aparecer uma verificação de segurança da Xiaomi antes; os nomes mudam conforme a versão do sistema.
4. Depois de instalar, desligue a permissão do navegador.

**Pelo Android Studio**, no seu computador

```bash
npm install
npm run android        # precisa do Node 24
```

Abra a pasta `android` no Android Studio, ligue o celular por USB com a depuração ativada e aperte **Run**.

O APK baixado e o compilado no Android Studio têm assinaturas diferentes. Para trocar um pelo outro é preciso desinstalar, e isso apaga do celular o que ainda não subiu para o servidor.

## 4. Conferir a conexão

1. No aplicativo: **Menu > Conta e servidor**.
2. Em **Endereço do servidor**, coloque o endereço HTTPS e toque em **Testar conexão**.
3. Deve aparecer “Conexão funcionando”, com o aviso de que a IA está ligada ou não configurada.
4. Crie a conta com o convite.
5. Ligue o modo avião e mande uma mensagem. A resposta aparece com “Modo offline” e “Ainda não enviado”.
6. Desligue o modo avião. O “Ainda não enviado” some em até um minuto.

| Se der errado | Confira |
|---|---|
| “Sem conexão com o servidor” | O terminal está aberto? O Tailscale está ligado nos dois aparelhos? |
| O endereço abre no navegador do celular, mas não no aplicativo | Falta `https://localhost` em `ORIGENS_PERMITIDAS` no `.env` |
| “O endereço respondeu, mas não é um servidor FaroPC” | O túnel aponta para outra porta. A do FaroPC é 8787 |

## Usar pelo navegador

O mesmo endereço HTTPS abre no computador ou no celular. No Chrome, **Instalar app** cria um ícone e permite abrir sem internet.

## Trazer os casos da versão anterior

No navegador onde você usava o Bancada de Bolso, abra o FaroPC no **mesmo endereço**, vá em **Conta e servidor > Dados da versão anterior** e toque em **Exportar**. No aplicativo novo, entre na conta e toque em **Importar**. O navegador não deixa ler dados guardados em outro endereço.

## Deixar funcionando

- A verificação das fontes roda às 6h (America/Bahia) enquanto o servidor estiver ligado. Se o computador estava desligado, ela roda quando ele voltar.
- **Cópia de segurança:** com o banco embutido, pare o servidor e copie a pasta `dados/`. Com Docker: `docker compose exec banco pg_dump -U faropc faropc > copia.sql`.
- **Rede com proxy** (empresa ou faculdade): defina `NODE_USE_ENV_PROXY=1` e `HTTPS_PROXY` antes de `npm start`. Sem isso, a coleta das fontes falha com “fetch failed”.
- **Voz:** usa o reconhecimento do aparelho, que pode enviar o áudio ao fabricante. Para outro serviço, preencha `TRANSCRICAO_URL`.
