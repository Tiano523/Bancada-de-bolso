/**
 * DEMONSTRAÇÃO com páginas simuladas. Usa um banco temporário e não acessa a internet nem altera os seus dados.
 * Mostra três dias: sem mudanças, falha de conexão e mudança com dúvida de segurança.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { executarVerificacao, type Deps } from '../servidor/atualizador';
import { Banco } from '../servidor/banco';
import type { Ia } from '../servidor/ia';

const pasta = mkdtempSync(join(tmpdir(), 'demo-'));
const banco = new Banco(join(pasta, 'demo.db'));
banco.semear('conteudo/guias');
const alvo = banco.guia('trocar-sistema')!;
let cai = false, mudou = false;
const deps: Deps = {
  banco, pausaMs: 0,
  buscar: async (u) => {
    if (u.endsWith('/robots.txt')) return new Response('', { status: 404 });
    if (cai) throw new Error('sem conexão (simulado)');
    const linha = mudou && u === alvo.fontes[0]!.url ? 'Aviso simulado: a opção de manter arquivos deixou de existir nesta versão.' : 'Conteúdo simulado e estável desta página.';
    return new Response(`<main><p>${linha}</p><p>${'Texto de preenchimento da página simulada. '.repeat(8)}</p></main>`, { headers: { 'content-type': 'text/html' } });
  },
  ia: {
    curar: async () => ({ afeta_guia: true, resumo: 'A fonte simulada diz que uma opção de manter arquivos sumiu.', duvida_seguranca: true, alteracoes: [] }),
    revisar: async () => ({ decisao: 'pendente', justificativa: 'Envolve risco de perda de dados.', explicacao_alternativa: 'Pode valer só para uma versão.', riscos: 'Perda de arquivos.', duvida_seguranca: true }),
  } as unknown as Ia,
};
const mostrar = async (dia: string) => {
  const e = await executarVerificacao(deps, 'demonstracao');
  console.log(`\n${dia}\n  resultado: ${e.resultado}\n  ${e.detalhe}\n  último sucesso: ${banco.meta('ultimo_sucesso') ?? 'nunca'} | última publicação: ${banco.meta('ultima_publicacao') ?? 'nunca'}\n  “${alvo.titulo}”: ${banco.guia(alvo.id)!.revisao.situacao}, versão ${banco.guia(alvo.id)!.versao}`);
};
console.log('DEMONSTRAÇÃO: páginas, falha e pareceres abaixo são simulados.');
await mostrar('Dia 0: primeiro retrato das páginas');
await mostrar('Dia 1: nada mudou');
cai = true; await mostrar('Dia 2: sem conexão');
cai = false; mudou = true; await mostrar('Dia 3: fonte mudou e há dúvida de segurança');
console.log(`\nPropostas à espera de uma pessoa: ${banco.pendentes()}. Nada foi publicado.`);
banco.fechar(); rmSync(pasta, { recursive: true });
