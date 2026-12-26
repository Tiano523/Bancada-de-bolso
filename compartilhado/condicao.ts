import type { Condicao, Fatos } from './tipos';

/**
 * Mini linguagem de condições. "|" separa alternativas, "&" exige todas (o "&" liga mais forte).
 *   a=x        fato conhecido e igual a x        a=x,y     igual a um deles
 *   a!=x,y     desconhecido OU diferente          a?        conhecido          !a?   desconhecido
 *   a=$b       ambos conhecidos e iguais          a!=$b     ambos conhecidos e diferentes
 *   p.passo=r  a resposta dada ao passo (inclui nao_sei e sem_ferramenta)
 */
export function avaliar(c: Condicao | undefined, f: Fatos): boolean {
  if (!c || !c.trim()) return true;
  return c.split('|').some((alt) => alt.split('&').every((t) => atomo(t.trim(), f)));
}

const RE = /^(!)?([\w.]+)(?:(\?)|(!?=)(\$?)([\w.,\-]+))$/;

function atomo(t: string, f: Fatos): boolean {
  const m = RE.exec(t);
  if (!m) throw new Error(`Condição inválida: "${t}"`);
  const [, nao, chave, existe, op, ref, val] = m;
  const atual = f[chave!];
  if (existe) return nao ? atual === undefined : atual !== undefined;
  if (nao) throw new Error(`Use a!=x em vez de !a=x: "${t}"`);
  if (ref) {
    const outro = f[val!];
    if (atual === undefined || outro === undefined) return false;
    return op === '=' ? atual === outro : atual !== outro;
  }
  const igual = atual !== undefined && val!.split(',').includes(atual);
  return op === '=' ? igual : !igual;
}

/** Fatos e valores citados, para o validador. */
export function referencias(c: Condicao | undefined): { chave: string; valores: string[] }[] {
  if (!c || !c.trim()) return [];
  return c.split(/[|&]/).flatMap((t) => {
    const m = RE.exec(t.trim());
    if (!m) throw new Error(`Condição inválida: "${t.trim()}"`);
    const r = [{ chave: m[2]!, valores: m[6] && !m[5] ? m[6].split(',') : [] }];
    if (m[5]) r.push({ chave: m[6]!, valores: [] });
    return r;
  });
}
