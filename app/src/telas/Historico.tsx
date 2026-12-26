import { useEffect, useState } from 'react';
import { normalizar } from '../../../compartilhado/texto';
import { Topo } from '../componentes/Topo';
import * as arm from '../nucleo/armazenamento';
import { pendencias, type Conversa } from '../nucleo/conversas';
import { conversaAtual, dataBr, ir, useLoja } from '../nucleo/loja';
import { api } from '../nucleo/ponte';

interface Linha { rota: string; titulo: string; nota: string; em: string }
const ESTADO: Record<string, string> = { aberto: 'Em andamento', confirmando: 'Confirmando a solução', resolvido: 'Resolvido', resolvido_causa_incerta: 'Voltou a funcionar, causa incerta', encaminhado: 'Encaminhado', emergencia: 'Interrompido por perigo' };

export function TelaHistorico() {
  const { casos, guia, conta } = useLoja();
  const [q, setQ] = useState('');
  const [l, setL] = useState<Linha[] | null>(null);
  useEffect(() => { void (async () => {
    const locais = await arm.listar<Conversa>('conversas'), m = new Map<string, Linha>();
    // Casos abertos direto por um guia, da primeira versão ou da tela Guias.
    for (const c of casos) m.set(c.id, { rota: `caso-${c.id}`, titulo: c.relato || guia(c.guiaId)?.titulo || 'Sem relato', nota: 'Roteiro de guia, só neste aparelho', em: c.atualizadoEm });
    if (conta) for (const c of await api.casos().catch(() => [])) if (!m.has(c.id)) m.set(c.id, { rota: `conversa-${c.id}`, titulo: c.titulo || 'Sem relato', nota: ESTADO[c.estado] ?? c.estado, em: c.atualizadoEm });
    for (const c of locais) { const p = pendencias(c); m.set(c.id, { rota: `conversa-${c.id}`, titulo: c.titulo || 'Foto sem relato', nota: p ? `${p} ${p === 1 ? 'mensagem espera' : 'mensagens esperam'} o servidor` : ESTADO[c.ficha.estado]!, em: c.atualizadoEm }); }
    setL([...m.values()].sort((a, b) => b.em.localeCompare(a.em)));
  })(); }, [casos, guia, conta]);
  return <><Topo titulo="Histórico" volta="menu" /><div className="pagina">
    {l && l.length > 4 && <label>Procurar<input type="search" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
    {l?.length === 0 && <p>As conversas com o Faro aparecem aqui.</p>}
    <div className="lista">{l?.filter((x) => normalizar(x.titulo).includes(normalizar(q))).map((x) => <button key={x.rota} className="cartao" onClick={() => { if (x.rota.startsWith('conversa-')) conversaAtual.gravar(x.rota.slice(9)); ir(x.rota); }}><b>{x.titulo}</b><small>{x.nota}, {dataBr(x.em)}</small></button>)}</div></div></>;
}
