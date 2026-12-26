/** npm run atualizar: executa agora a mesma rotina do agendador. */
import { executarVerificacao } from './atualizador';
import { lerConfig } from './config';
import { montar } from './montar';

const deps = await montar(lerConfig());
const e = await executarVerificacao(deps, 'manual');
console.log(`Resultado: ${e.resultado}\n${e.detalhe}`);
for (const f of e.falhas) console.log(`  falha   ${f.fonteId}: ${f.motivo}`);
for (const f of e.manuais) console.log(`  à mão   ${f.fonteId}: ${f.motivo}`);
for (const id of e.propostas) console.log(`  novo    ${(await deps.banco.proposta(id))?.resumo}`);
await deps.banco.fechar();
