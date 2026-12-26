/** Valida todos os guias (ou só os ids passados) e casos de treino. */
import { readdirSync, readFileSync } from 'node:fs';
import { validarGuia } from '../compartilhado/validador';
import type { CasoTreino, Guia } from '../compartilhado/tipos';

const ler = <T,>(dir: string): T[] =>
  readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')) as T);

const alvo = process.argv.slice(2);
const guias = ler<Guia>('conteudo/guias');
const ids = guias.map((g) => g.id);
let erros = 0;
for (const g of guias) {
  if (alvo.length && !alvo.includes(g.id)) continue;
  const e = validarGuia(g, alvo.length ? [] : ids);
  erros += e.length;
  console.log(`${e.length ? 'ERRO' : 'ok  '} ${g.id} (${g.passos.length} passos)`);
  e.forEach((x) => console.log(`     - ${x}`));
}
if (!alvo.length) for (const c of ler<CasoTreino>('conteudo/treinos')) {
  const e: string[] = [];
  const et = new Set(c.etapas.map((x) => x.id));
  if (!et.has(c.inicio)) e.push('início inexistente');
  if (!ids.includes(c.guiaId)) e.push(`guia ${c.guiaId} inexistente`);
  for (const x of c.etapas) for (const o of x.opcoes) if (o.vaiPara && o.vaiPara !== 'fim' && !et.has(o.vaiPara)) e.push(`${x.id}/${o.id} aponta para ${o.vaiPara}`);
  if (!c.etapas.some((x) => x.opcoes.some((o) => o.vaiPara === 'fim'))) e.push('nenhum caminho chega ao fim');
  if (c.revisao.opcoes.filter((o) => o.correta).length !== 1) e.push('revisão precisa de uma resposta certa');
  erros += e.length;
  console.log(`${e.length ? 'ERRO' : 'ok  '} treino ${c.id}`);
  e.forEach((x) => console.log(`     - ${x}`));
}
process.exit(erros ? 1 : 0);
