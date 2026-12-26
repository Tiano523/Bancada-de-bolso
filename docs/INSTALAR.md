# Instalar no celular

O navegador só libera microfone, instalação e uso sem internet em endereços **HTTPS**. O endereço da rede local (`http://192.168...`) serve para guias, fotos e casos, mas não para essas três funções.

## Opção 1: Tailscale (recomendada para uso pessoal)

Deixa o app acessível só para os seus aparelhos. O plano pessoal era gratuito quando este texto foi escrito; confira no site.

1. Instale o Tailscale no computador e no celular e entre com a mesma conta.
2. Ligue HTTPS nas configurações de DNS da sua rede no site do Tailscale.
3. No computador, com o app rodando: `tailscale serve --bg 8787`
4. Abra no celular o endereço `https://...ts.net` que aparecer.
5. Em **Mais**, digite o código de acesso mostrado no terminal.

## Opção 2: Cloudflare Tunnel (teste rápido)

`cloudflared tunnel --url http://localhost:8787` cria um endereço HTTPS temporário. Ele é **público**: quem tiver o endereço chega à tela, e só o código de acesso protege os dados do servidor. Desligue depois do teste.

## Colocar na tela inicial

- **Android (Chrome):** menu de três pontos, "Adicionar à tela inicial" ou "Instalar app".
- **iPhone (Safari):** botão Compartilhar, "Adicionar à Tela de Início".

Abra uma vez com internet. Depois disso os guias, a busca e os casos abrem sem conexão.

## Deixar o servidor ligado

A verificação diária roda às 6h, no fuso America/Bahia, enquanto o servidor estiver ligado. Se o computador estava desligado nessa hora, ela roda quando ele voltar. Mude o horário em **Mais > Atualização dos guias**.

## Seus dados

- **No celular:** casos, fotos que você mandou guardar, equipamentos e estudos. Limpar os dados do navegador apaga tudo. O app ainda não faz cópia de segurança.
- **No servidor, pasta `dados/`:** guias, versões, propostas, consumo da IA e código de acesso. Copie essa pasta para fazer backup.

## Transcrição própria (opcional)

Sem configuração, a voz usa o reconhecimento do navegador, que pode enviar o áudio ao fabricante dele. Para usar outro serviço compatível com `/v1/audio/transcriptions`, inclusive um local, preencha `TRANSCRICAO_URL` no `.env`.
