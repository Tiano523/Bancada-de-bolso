# Estado do FaroPC 3.0.1

Situação em 26/12/2026. As provas, com entrada e saída de cada teste, estão em [ACEITE.md](ACEITE.md).

**Resumo:** a conversa, o banco, o acervo e o aplicativo Android funcionam. A correção **ainda não pode ser dada como concluída**: falta uma conversa com a IA de verdade, falta abrir no seu celular e falta avaliar com as fotos reais do Dell. A fase 2 não começou.

## Validado de verdade

- **Android 15 emulado**, com o APK instalado e servidor HTTPS: abre na conversa, cria conta, entende a frase que falhava, recebe foto da galeria, abre a câmera, guarda rascunho ao fechar, responde sem internet, envia a fila sem repetir, aceita microfone negado, gira e usa tema escuro. Nesse percurso a IA estava desligada.
- **PostgreSQL 16**: contas, conversa que volta depois de reiniciar o servidor e em outra sessão, outra conta sem acesso, reenvio sem duplicar, foto que vence em 24 horas.
- **Navegador** (Chrome, 390 x 844) com PostgreSQL: conversa, foto, resposta sem internet, reabertura e envio da fila.
- **Coleta das fontes:** duas vezes seguidas, sem duplicar. Na última, 142 de 196 lidas, 34 falhas e 20 para conferir à mão, porque o site recusa leitura automática. Resultado registrado como “parcial”.
- **Busca** nos 146 documentos coletados, com filtro por marca, modelo e versão.
- 140 testes automáticos com banco embutido, e os 38 que usam banco repetidos no PostgreSQL 16. Os testes provam o código, não a qualidade da conversa.

## Testado com simulação

- **Conversa com foto, tentativa, falha, nova orientação, confirmação e encerramento.** Quem respondeu foi um avaliador automático que recebeu os mesmos pedidos por arquivo, sem passar pela API.
- **Caso Dell, A a G**, com telas desenhadas. Duas rodadas ficaram com ressalva (D2 e G3).
- Mudança em documento, queda, bloqueio, reversão e suspensão, com fontes artificiais.
- IA fora do ar, IA que insiste em passo proibido e OCR que discorda da IA.

## Implementado sem validação

- Chamada à API da Anthropic, limites de gasto e pesquisa na web durante a conversa.
- Curadoria e revisão automáticas por IA na atualização diária.
- Voz convertida em texto. Só a recusa do microfone foi testada.
- Servidor de transcrição próprio.
- `docker-compose.yml`: a configuração foi conferida, mas o banco não foi iniciado por ele. O PostgreSQL usado nos testes foi instalado direto.
- Importar os casos de um navegador real da versão anterior. O formato foi testado com casos artificiais.
- Endereço HTTPS por Tailscale e Cloudflare.

## Pendente

| O quê | Depende de |
|---|---|
| Conversa real com a IA, com custo e demora medidos | Chave no `.env` do seu servidor |
| Instalar e usar em aparelho físico: câmera, voz, Xiaomi | Seu celular |
| Avaliação com as 15 fotos do Dell | O PDF, que não chegou ao projeto |
| Ler HP, Lenovo, ASUS, MSI, AMD, Intel, NVIDIA e fabricantes de SSD | O servidor rodando no seu computador, ou mais sites liberados aqui |
| Conferir a tabela de códigos da Dell no original | Uma pessoa abrir a página, porque o site recusa programas |
| Ver a execução automática das 6h acontecer | Servidor ligado nesse horário |
| Um técnico executar os guias `trocar-sistema`, `falha-de-boot` e `ssd-nao-reconhecido` | Computador de teste |
| Fichas de impressora, Wi-Fi no Linux, desempenho e periféricos | Próxima carga do acervo |
| Aplicativo de computador e pareamento | Fase 2, suspensa |

## Limites conhecidos

- O APK é assinado com chave de teste. Não serve para a loja.
- O servidor precisa ficar ligado para sincronizar, usar a IA e atualizar as fontes. Sem ele, o celular segue no modo offline.
- A cobertura de dados pessoais em fotos depende de o OCR ler a etiqueta. Cubra você também antes de enviar.
