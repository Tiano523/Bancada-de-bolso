import type { Fatos, Guia } from './tipos';

export const normalizar = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[“”"'’]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Negação que alcança o sinal de perigo. Só vale se, entre ela e o sinal, houver apenas palavras de ligação.
 * Assim "não tem cheiro" é negação, mas "não liga e saiu fumaça" continua sendo perigo. Na dúvida, avisa.
 */
const NEG = String.raw`\b(?:sem|nem|nunca|nenhum|nenhuma|nada de|nao(?: e)?)(?: (?:tem|ha|havia|houve|teve|tinha|esta|ta|estava|ficou|fica|foi|era|parece|sinto|senti|sente|vi|vejo|viu|percebi|notei|apareceu|existe|sai|saiu|saindo|solta|soltou|deu|da|sinal de|sinais de|cheiro|de|nenhum|nenhuma|qualquer|algum|alguma|um|uma|pouco|muito|o|a|fumaca|faisca|queimado|ou))*`;
const NEGACAO = new RegExp(`${NEG} $`);
/** Impede casar um adjetivo negado dentro da frase: "a bateria não está estufada". */
const SEM_NEG = `(?<!${NEG} )`;
const perigo = (nome: string, padrao: string) => ({ nome, re: new RegExp(padrao, 'g') });

const LIQUIDO = String.raw`\b(agua|cafe|suco|refrigerante|cerveja|vinho|leite|chuva|liquido|cha)\b`;
const APARELHO = String.raw`(computador|notebook|laptop|pc|teclado|gabinete|monitor)\b`;
const PERIGOS: { re: RegExp; nome: string }[] = [
  perigo('fumaça', String.raw`fumaca|fumegando|soltando fumo`),
  perigo('faísca', String.raw`faisca|faiscou|faiscando|curto[- ]circuito`),
  perigo('cheiro de queimado', String.raw`\b(cheiro|cheirando|fedor|odor)( [a-z]+){0,4}? ${SEM_NEG}(queimad|queimand|plastico|borracha)|pegou fogo|pegando fogo`),
  perigo('líquido no equipamento', String.raw`\b(derram|derrub|joguei|jogou|virei|virou|caiu|cairam|cair|entrou|molh|respingou)[^.;!?]{0,30}${SEM_NEG}${LIQUIDO}|\b(molhei|molhou|molharam) (o |a |meu |todo o )?${APARELHO}|\b${APARELHO}[^.;!?]{0,20}${SEM_NEG}(molhad|molhou)`),
  perigo('bateria estufada', String.raw`bateria[^.;!?]{0,40}${SEM_NEG}(estufad|estufou|estufando|inchad|inchou|inchando|inflad|vazando)|(estufou|inchou)[^.;!?]{0,15}bateria`),
  perigo('possível bateria estufada', String.raw`(touchpad|carcaca|base do note\w*|tampa do note\w*)[^.;!?]{0,40}${SEM_NEG}(levantad|abaulad|inchad|estufad)|\btampa[^.;!?]{0,25}${SEM_NEG}(abaulad|inchad|estufad)`),
  perigo('choque elétrico', String.raw`\b(tomei|levei|deu|da|dando|levando|tomando) (um )?choque`),
];

/** Procura sinais de perigo no relato, ignorando "sem cheiro de queimado" e parecidos. */
export function perigoNoTexto(texto: string): string | null {
  const t = normalizar(texto);
  for (const { re, nome } of PERIGOS) {
    for (const m of t.matchAll(re)) if (!NEGACAO.test(t.slice(0, m.index))) return nome;
  }
  return null;
}

/** Extração local de fatos, sem internet. */
export function extrairFatos(guia: Guia, texto: string): Fatos {
  const t = normalizar(texto);
  const out: Fatos = {};
  for (const e of guia.extratores) if (new RegExp(e.padrao).test(t)) Object.assign(out, e.fatos);
  return out;
}

const VAZIAS = new Set('a o e de do da dos das um uma no na nos nas em que se com por para pra meu minha meus minhas eu ele ela esta ta estou isso mais muito ao os as ou quando depois antes tem ter foi so ja quero preciso como fazer pc computador'.split(' '));
const SINONIMOS: Record<string, string> = {
  monitor: 'tela', video: 'tela', imagem: 'tela', visor: 'tela', internet: 'rede', wifi: 'rede', 'wi-fi': 'rede',
  devagar: 'lento', lerdo: 'lento', lenta: 'lento', lentidao: 'lento', travando: 'lento', trava: 'lento',
  som: 'audio', barulho: 'ruido', formatar: 'sistema', windows: 'sistema', linux: 'sistema', ubuntu: 'sistema',
  hd: 'disco', ssd: 'disco', nvme: 'disco', esquenta: 'quente', esquentando: 'quente', superaquecendo: 'quente', superaquecimento: 'quente', temperatura: 'quente',
  reinicia: 'reiniciar', reiniciando: 'reiniciar', reiniciou: 'reiniciar', desliga: 'desligar', desligando: 'desligar', liga: 'ligar', ligando: 'ligar', ligou: 'ligar',
  arquivo: 'arquivos', trocar: 'mudar', migrar: 'mudar',
};
export const palavras = (s: string) =>
  normalizar(s).split(/[^a-z0-9-]+/).filter((w) => w.length > 1 && !VAZIAS.has(w)).map((w) => SINONIMOS[w] ?? w);

export interface Achado { guia: Guia; pontos: number }

/** Busca local por sintoma, tarefa, componente, modelo ou código. */
export function buscarGuias(guias: Guia[], consulta: string): Achado[] {
  const bruto = normalizar(consulta);
  const q = [...new Set(palavras(consulta))];
  if (!bruto) return [];
  return guias.map((guia) => {
    let pontos = 0;
    for (const c of guia.codigos) if (bruto.includes(normalizar(c))) pontos += 12;
    for (const s of guia.sintomas) {
      const ns = normalizar(s);
      if (bruto.includes(ns) || (bruto.length > 6 && ns.includes(bruto))) { pontos += 10; continue; }
      const ps = new Set(palavras(s));
      const comuns = q.filter((w) => ps.has(w)).length;
      if (comuns >= 2) pontos = Math.max(pontos, comuns * 2 + comuns / ps.size);
    }
    const t = new Set(palavras(`${guia.titulo} ${guia.componentes.join(' ')}`));
    pontos += q.filter((w) => t.has(w)).length * 1.5;
    return { guia, pontos };
  }).filter((r) => r.pontos >= 1.5).sort((a, b) => b.pontos - a.pontos);
}

const PESSOAIS: [RegExp, string][] = [
  [/\b(\d{6}-){7}\d{6}\b/g, '[chave de recuperação oculta]'],
  [/\b([A-Z0-9]{5}-){4}[A-Z0-9]{5}\b/gi, '[chave de produto oculta]'],
  [/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, '[e-mail oculto]'],
  [/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/g, '[CPF oculto]'],
  [/(?:\+?55\s?)?\(?\b\d{2}\)?\s?9\d{4}[-\s]?\d{4}\b/g, '[telefone oculto]'],
  [/\b(?:[0-9a-f]{2}[:-]){5}[0-9a-f]{2}\b/gi, '[endereço MAC oculto]'],
  [/\b((?:senha|password|pin|serial|s\/n|service tag|n[uú]mero de s[eé]rie)\s*(?:é|e|eh|:|=|-)?\s*)([^\s,.;]*\d[^\s,.;]*)/gi, '$1[oculto]'],
];
/** Remove dados pessoais comuns antes de qualquer envio para fora do aparelho. */
export const ocultarDados = (s: string) => PESSOAIS.reduce((t, [re, por]) => t.replace(re, por), s);

/** Códigos em que a leitura de O/0, I/1, B/8, S/5 pode enganar. */
export function codigosAmbiguos(texto: string): string[] {
  const achados = texto.toUpperCase().match(/\b(?=[A-Z0-9-]*\d)(?=[A-Z0-9-]*[A-Z])[A-Z0-9-]{4,}\b/g) ?? [];
  return [...new Set(achados)].filter((c) => !/^(0X[0-9A-F]+|(HDMI|USB|DP|DDR|PCIE|SATA|WIFI|WIN|WINDOWS)-?\d[\w-]*)$/.test(c) && /[OISB]/.test(c) && /[0158]/.test(c));
}
