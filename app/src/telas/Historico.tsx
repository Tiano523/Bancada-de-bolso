import { useState } from 'react';
import { calcular } from '../../../compartilhado/motor';
import { NOMES_DESFECHO } from '../../../compartilhado/casos';
import type { Atendimento } from '../../../compartilhado/tipos';
import { Topo } from '../componentes/Topo';
import { dataBr, ir, useLoja } from '../nucleo/loja';
import { normalizar } from '../../../compartilhado/texto';

export function TelaHistorico() {
  const { casos, guia, equipamentos } = useLoja();
  const [q, setQ] = useState('');
  const situacao = (c: Atendimento) => { const g = guia(c.guiaId); if (c.emergencia) return 'Interrompido por perigo'; if (!g) return 'Sem guia escolhido'; const p = calcular(g, c.eventos).proximo; return p.tipo === 'desfecho' ? NOMES_DESFECHO[p.desfecho.situacao] : c.encerradoEm ? 'Encerrado' : 'Em andamento'; };
  const l = casos.filter((c) => normalizar(`${c.relato} ${guia(c.guiaId)?.titulo ?? ''} ${equipamentos.find((e) => e.id === c.equipamentoId)?.apelido ?? ''}`).includes(normalizar(q))).sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm));
  return <><Topo titulo="Histórico" /><div className="pagina">
    {casos.length > 4 && <label className="buscar">Procurar<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Relato, guia ou equipamento" /></label>}
    {casos.length === 0 && <div className="vazio"><p>Os atendimentos ficam aqui, só neste aparelho.</p><button className="principal" onClick={() => ir('')}>Começar o primeiro</button></div>}
    <div className="lista">{l.map((c) => <button key={c.id} className="cartao" onClick={() => ir(`caso-${c.id}`)}><b>{c.relato || guia(c.guiaId)?.titulo || 'Sem relato'}</b><span>{situacao(c)}</span><small>{equipamentos.find((e) => e.id === c.equipamentoId)?.apelido ?? 'Equipamento não informado'} · {dataBr(c.atualizadoEm)}</small></button>)}</div></div></>;
}
