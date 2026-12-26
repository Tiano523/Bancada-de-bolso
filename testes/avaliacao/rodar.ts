/**
 * Avaliação da conversa, uma mensagem por vez, no servidor real com o acervo do banco.
 *   npx tsx testes/avaliacao/rodar.ts dell         usa a IA configurada no .env (gera custo)
 *   TROCA=/tmp/ia npx tsx ... dell                 quem responde é um avaliador externo, por arquivos: N.pedido.json e N.resposta.json
 * O segundo modo exercita prompt, leitura dupla, regras e banco, mas NÃO prova a integração com a API.
 */
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { esquemaTurno } from '../../compartilhado/conversa';
import { REGRAS_CONVERSA } from '../../compartilhado/prompt-conversa';
import { lerConfig } from '../../servidor/config';
import { enviar } from '../../servidor/conversas';
import type { Ia } from '../../servidor/ia';
import { fecharLeitor } from '../../servidor/leitor-imagem';
import { montar } from '../../servidor/montar';
import { z } from 'zod';

const grupo = process.argv[2]!, troca = process.env.TROCA, saida = process.argv[3] ?? `testes/avaliacao/resultado-${grupo}.json`;
const cenarios = (JSON.parse(readFileSync('testes/avaliacao/cenarios.json', 'utf8')) as Record<string, { nome: string; falas: [string, string, string | null][] }[]>)[grupo]!;
const d = await montar(lerConfig());
let n = 0;
if (troca) {
  mkdirSync(troca, { recursive: true });
  writeFileSync(`${troca}/REGRAS.md`, REGRAS_CONVERSA); writeFileSync(`${troca}/formato.json`, JSON.stringify(z.toJSONSchema(esquemaTurno), null, 1));
  const aparece = async (a: string) => { while (!existsSync(a)) await new Promise((r) => setTimeout(r, 400)); await new Promise((r) => setTimeout(r, 150)); return JSON.parse(readFileSync(a, 'utf8')); };
  d.ia = { conversar: async (p) => {
    const k = `${troca}/${++n}`, imagens = p.fotos.map((f, i) => { const a = `${k}-nova${i + 1}.jpg`; writeFileSync(a, f); return a; });
    if (p.anterior) writeFileSync(`${k}-anterior.jpg`, p.anterior);
    const pedido = (extra: object) => { writeFileSync(`${k}.tmp`, JSON.stringify({ texto: p.texto, imagens_novas: imagens, imagem_anterior: p.anterior ? `${k}-anterior.jpg` : null, ...extra }, null, 1)); renameSync(`${k}.tmp`, `${k}.pedido.json`); };
    pedido({});
    for (let v = 0; v < 6; v++) {
      const r = await aparece(`${k}.resposta.json`) as { buscar_acervo?: string };
      unlinkSync(`${k}.resposta.json`);
      if (r.buscar_acervo) { writeFileSync(`${k}.busca${v}.txt`, await p.buscar(r.buscar_acervo)); continue; }
      const t = esquemaTurno.safeParse(r);
      if (t.success) { writeFileSync(`${k}.ok`, ''); return { turno: t.data, urls: [] }; }
      writeFileSync(`${k}.erro${v}.txt`, z.prettifyError(t.error));
    }
    throw new Error('avaliador não respondeu no formato');
  } } as Partial<Ia> as Ia;
}
if (!d.ia) throw new Error('Configure ANTHROPIC_API_KEY no .env ou defina TROCA.');
const u = randomUUID();
await d.banco.c.q("INSERT INTO usuarios(id,login,senha) VALUES($1,$2,'x')", [u, `avaliacao-${u.slice(0, 8)}`]);
const linhas: object[] = [];
for (const c of cenarios) {
  const caso = randomUUID();
  for (const [id, texto, foto] of c.falas) {
    const r = await enviar(d, u, caso, { id: randomUUID(), texto, fotos: foto ? [readFileSync(`testes/avaliacao/telas/${foto}.jpg`)] : [], tentativaId: null });
    linhas.push({ cenario: c.nome, id, texto, foto, modo: r.modo, aviso: r.aviso, turno: r.turno, refs: r.refs.map((x) => `${x.titulo} ${x.url ?? ''}`), estado: r.ficha.estado, tentativas: r.ficha.tentativas.map((t) => `${t.titulo}: ${t.estado}${t.resultado ? `/${t.resultado}` : ''}`), invalidados: r.ficha.fatos.filter((f) => f.estado === 'invalidado').map((f) => f.valor) });
    writeFileSync(saida, JSON.stringify({ respondidoPor: troca ? 'avaliador externo por arquivos, sem a API' : 'API configurada', linhas }, null, 1));
    console.log(id, r.modo, r.turno?.passo.titulo);
  }
}
await d.banco.c.q('DELETE FROM usuarios WHERE id=$1', [u]);
if (troca) writeFileSync(`${troca}/FIM`, '');
await fecharLeitor(); await d.banco.fechar(); process.exit(0);
