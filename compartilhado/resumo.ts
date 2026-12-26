/** Resumo do caso para levar a um técnico. */
import { tentativaAtual, type Ficha } from './conversa';

export function resumoTecnico(k: { ficha: Ficha; criadoEm: string }): string {
  const f = k.ficha, l = (t: string, xs: string[]) => (xs.length ? `${t}\n${xs.map((x) => `- ${x}`).join('\n')}\n` : '');
  const aberta = tentativaAtual(f);
  const R: Record<string, string> = { funcionou: 'funcionou', igual: 'continuou igual', mudou: 'mudou' };
  return [`RESUMO DO ATENDIMENTO (FaroPC)\nAberto em ${k.criadoEm.slice(0, 10)}. Estado: ${f.estado.replace(/_/g, ' ')}.\n`,
    `Relato: ${f.objetivo || 'não informado'}\n`, l('Computador', Object.entries(f.equipamento).filter(([, v]) => v).map(([a, b]) => `${a}: ${b}`)),
    l('Fatos', f.fatos.filter((x) => x.estado === 'valido').map((x) => `${x.rotulo}: ${x.valor} (${x.origem})`)),
    l('Testes feitos', f.tentativas.filter((t) => t.estado === 'feita' && t.tipo !== 'pergunta').map((t) => `${t.titulo}: ${R[t.resultado ?? ''] ?? 'feito'}${t.nota ? `. ${t.nota}` : ''}`)),
    l('Não testado', f.tentativas.filter((t) => t.estado === 'nao_testada' || t.estado === 'em_andamento' || t === aberta).filter((t) => t.tipo !== 'pergunta').map((t) => t.titulo)),
    l('Hipóteses em aberto', f.hipoteses.filter((h) => ['suspeita', 'provavel', 'confirmada'].includes(h.situacao)).map((h) => `${h.titulo} (${h.situacao})${h.aFavor.length ? `: ${h.aFavor.join('; ')}` : ''}`)),
    l('Descartadas ou retiradas', f.hipoteses.filter((h) => ['descartada', 'invalidada'].includes(h.situacao)).map((h) => `${h.titulo}${h.mudanca ? `: ${h.mudanca}` : ''}`)),
    l('Outros problemas vistos', f.paralelos), `Cópia dos arquivos: ${{ desconhecido: 'não informada', sem_copia: 'há arquivos sem cópia', copia_conferida: 'conferida em outro aparelho', nada_importante: 'nada a salvar' }[f.guardas.dados]}.`].filter(Boolean).join('\n');
}
