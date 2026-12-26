/**
 * Leitura local da linguagem de bancada, sem IA. Junta raízes de palavras (com um erro de digitação tolerado)
 * em sinais. É um apoio para o modo guiado: com IA, quem interpreta a conversa é o modelo.
 */
import { normalizar } from './texto';
import type { Resultado } from './conversa';

function distancia1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, e = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++e > 1) return false;
    if (a[i] === b[j + 1] && a[i + 1] === b[j]) { i += 2; j += 2; } // letras trocadas de lugar
    else if (a.length > b.length) i++; else if (a.length < b.length) j++; else { i++; j++; }
  }
  return e + (a.length - i) + (b.length - j) <= 1;
}
/** Raízes curtas exigem início exato; raízes longas aceitam um erro. Expressões com espaço são procuradas inteiras. */
function tem(t: string, ws: string[], raizes: string): boolean {
  return raizes.split('|').some((r) => (r.includes(' ') ? ` ${t} `.includes(` ${r}`) : ws.some((w) => w.startsWith(r) || (r.length >= 5 && w.length >= r.length - 1 && [r.length - 1, r.length, r.length + 1].some((n) => distancia1(w.slice(0, n), r))))));
}

const PARADO = 'carreg|girand|gira|rodand|roda|trav|parad|preso|presa|congel|infinit|etern|demor|fica n|nao sai|nao passa|nao avanca|nao entra|nao inici|nao abre|nao vai|nao carrega|pra sempre|horas';
/** Cada sinal exige todas as linhas. `sem` cancela. */
const SINAIS: { id: string; todas: string[]; sem?: string }[] = [
  { id: 'inicio_travado', todas: [PARADO, 'inici|logo|marca|boot|bolinh|circul|windows|win10|win11|ligar|liga e|entrar|sistema'], sem: 'jogo|jogand|programa|navegador|internet|site|wifi|video do|instalador' },
  { id: 'inicio_travado', todas: ['nao inici|nao da boot|nao boota|nao entra no|nao abre o w|nao carrega o'], sem: 'jogo|programa' },
  { id: 'reparo_automatico', todas: ['reparo|repara|recuperac|diagnosticand', 'automat|tela|entrou|apareceu|windows|inicializ|pc'], sem: 'chave' },
  { id: 'pedido_de_chave', todas: ['chave|bitlocker', 'recuper|bitlocker|pede|pedind|azul'] },
  { id: 'atualizacao_andamento', todas: ['atualizand|atualizac|update', '%|porcent|por cento|and|trabalhand|configurand|tela|parad|nao termina'], sem: 'driver|bios|firmware' },
  { id: 'firmware_atualizando', todas: ['bios|firmware|uefi', 'atualizand|atualizac|updat|gravand|flash'] },
  { id: 'sem_video', todas: ['sem sinal|no signal|sem imagem|sem video|tela preta|nao da imagem|nao da video|tela nao liga|tela parou|monitor nao|nao aparece nada|nao mostra nada'] },
  { id: 'nao_liga', todas: ['nao liga|nao acende|morto|morreu|nao da sinal de vida|parou de ligar'], sem: 'tela|monitor|wifi|bluetooth|camera|som' },
  { id: 'desliga_sozinho', todas: ['deslig|reinici', 'sozinh|do nada|toda hora|jogo|jogand|aleator'] },
  { id: 'quente', todas: ['quent|esquent|superaquec|fervend|temperatura'] },
  { id: 'tela_azul', todas: ['tela azul|bsod|codigo de parada|stop code|carinha triste'] },
  { id: 'lento', todas: ['lent|devagar|lerd|demora pra|engasg|travand'], sem: 'inici|internet|wifi' },
  { id: 'sem_som', todas: ['sem som|sem audio|nao sai som|mudo|caixa de som|fone|nao tem som'] },
  { id: 'sem_rede', todas: ['wifi|wi-fi|internet|rede|roteador|cabo de rede', 'nao|sem|cai|lent|cone'] },
  { id: 'driver', todas: ['driver|gerenciador de disp|controlador'] },
  { id: 'disco_nao_detectado', todas: ['ssd|hd|disco|nvme', 'nao aparec|nao reconhec|sumiu|nao detect|nao acha|nao encontr'] },
  { id: 'erro_disco', todas: ['ssd|hd|disco|nvme', 'erro|falha|barulho|estal|smart|ruim|defeito|morrend'] },
  { id: 'instalar_sistema', todas: ['trocar|instal|format|mudar|migrar|passar', 'sistema|windows|linux|ubuntu|mint|pc|note|computador'], sem: 'instalador de|programa|driver|placa' },
  { id: 'impressora', todas: ['impress'] }, { id: 'bateria', todas: ['bateria|nao carrega na tomada|carregador'], sem: 'bios' },
  { id: 'teclado_mouse', todas: ['teclad|mouse|touchpad|tecla'] }, { id: 'usb_nao_reconhecido', todas: ['usb|pendriv', 'nao reconhec|nao aparec|nao funcion|nao le'] },
  { id: 'relogio_errado', todas: ['hora|relogio|data', 'errad|atrasad|volta|zera'] }, { id: 'aplicativo_falha', todas: ['programa|aplicativo|jogo|excel|word|chrome|navegador', 'fecha|nao abre|trav|erro|crash'] },
  { id: 'logo_marca', todas: ['logo da marca|logo da dell|logo da lenovo|logo da asus|logo da acer|logo da hp|logo da samsung|logo do fabricante|tela da marca'] },
  { id: 'windows_carregando', todas: ['logo do windows|bandeira do windows|simbolo do windows|janelinha|tela do windows', 'gira|bolinh|carreg|parad|trav|fica|circul'] },
  { id: 'apos_senha', todas: ['depois da senha|depois que coloco a senha|apos a senha|depois do login|digito a senha|coloco a senha|bem vindo|bem-vindo'] },
];
export function sinais(texto: string): string[] {
  const t = normalizar(texto).replace(/[,.;:!?()]/g, ' ').replace(/\s+/g, ' ').replace(/\b(num|n|naum|ñ)\b/g, 'nao');
  const ws = t.split(' ');
  return [...new Set(SINAIS.filter((s) => s.todas.every((l) => tem(t, ws, l)) && !(s.sem && tem(t, ws, s.sem))).map((s) => s.id))];
}

/** Resultado contado com as próprias palavras. Null quando não dá para saber. */
export function lerResultado(texto: string): Resultado | null {
  const t = normalizar(texto);
  if (/\b(nao (consegui|consigo|achei|encontrei|sei (fazer|onde|como)|tem (essa|esta|esse) opcao|tenho|deu para)|a minha (tela )?(ta|esta|e) diferente)\b/.test(t)) return 'nao_conseguiu';
  if (/\b(continua|ficou|ta|esta|segue|permanece)( (tudo|a|o))? (igual|mesm[ao]|do mesmo jeito)|\bmesma coisa|\bnao (mudou|resolveu|funcionou|adiantou|voltou|deu certo)|\bnada mudou|\bsem mudanca/.test(t)) return 'igual';
  if (/\bnunca (funcionou|resolveu|deu certo|voltou)/.test(t)) return 'igual';
  // “Funcionou por 5 minutos e travou” não é solução.
  if (/\b(funcionou|resolveu|deu certo|voltou a|abriu|ligou)\b.*(?<!nao |nunca )\b(trav(ou|a|ando)|parou(?! de)|desligou|reiniciou sozinh\w|caiu|falhou|tela azul (voltou|de novo)|voltou (o|a) (erro|problema|tela azul)|so por)\b/.test(t)) return 'mudou';
  if (/\b(funcionou|resolveu|deu certo|voltou a (funcionar|ligar)|agora (abriu|ligou|entrou no windows|funciona))\b/.test(t)) return 'funcionou';
  if (/\b(agora (apareceu|aparece|entrou|mostra|deu|esta|ta)|mudou|apareceu (um|uma|outr))\b/.test(t)) return 'mudou';
  return null;
}
/** Testes que a pessoa diz já ter feito, com o resultado contado na mesma frase. */
const FEITOS: { chave: string; titulo: string; re: RegExp }[] = [
  { chave: 'tirar_usb', titulo: 'Tirar pendrives e aparelhos USB', re: /\b(tirei|retirei|removi|desconectei|desliguei|sem) .{0,25}(usb|pendrive|perifericos)/ },
  { chave: 'trocar_cabo_video', titulo: 'Testar outro cabo de vídeo', re: /\b(troquei|testei|usei) .{0,20}cabo( de video| hdmi| do monitor)?/ },
  { chave: 'trocar_tomada', titulo: 'Testar outra tomada', re: /\b(troquei|testei|mudei) .{0,12}tomada/ },
  { chave: 'reiniciar', titulo: 'Reiniciar o computador', re: /\b(ja )?(reiniciei|desliguei e liguei)/ },
  { chave: 'reparo_inicializacao', titulo: 'Usar o Reparo de Inicialização', re: /\b(fiz|tentei|rodei|usei) .{0,20}reparo/ },
];
export function feitosAntes(texto: string): { chave: string; titulo: string; resultado: 'funcionou' | 'igual' | 'mudou' }[] {
  const t = normalizar(texto);
  const r = lerResultado(texto);
  if (!r || r === 'nao_conseguiu') return [];
  return FEITOS.filter((f) => f.re.test(t) && !new RegExp(`\\bnao (ja )?.{0,4}${f.re.source}`).test(t)).map(({ chave, titulo }) => ({ chave, titulo, resultado: r }));
}
