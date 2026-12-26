import { useState } from 'react';
import { escolherGuia, novoAtendimento } from '../../../compartilhado/casos';
import { buscarGuias } from '../../../compartilhado/texto';
import type { Guia } from '../../../compartilhado/tipos';
import { Topo } from '../componentes/Topo';
import { dataBr, ir, useLoja } from '../nucleo/loja';
import { Fontes } from './Caso';

const SELO = { aprovado: 'Revisado por IA', pendente: 'Falta teste por uma pessoa', suspenso: 'Suspenso' } as const;
const selo = (g: Guia) => (g.revisao.situacao === 'aprovado' && /humana|^Você/.test(g.revisao.revisor) && !/sem revisão humana/.test(g.revisao.revisor) ? 'Revisado por uma pessoa' : SELO[g.revisao.situacao]);

export function TelaGuias() {
  const { guias, ajustes } = useLoja();
  const [q, setQ] = useState('');
  const l = q.trim() ? buscarGuias(guias, q).map((r) => r.guia) : [...guias].sort((a, b) => a.titulo.localeCompare(b.titulo, 'pt'));
  return <><Topo titulo="Guias" volta="menu" /><div className="pagina">
    <label className="buscar">Sintoma, tarefa, peça, modelo ou código<input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex.: dá sinal de vida, mas não dá imagem" /></label>
    {l.length === 0 && <p>Nenhum guia combina com “{q}”. Tente descrever o que aparece na tela.</p>}
    <div className="lista">{l.map((g) => <button key={g.id} className="cartao" onClick={() => ir(`guia-${g.id}`)}><b>{g.titulo}</b><span>{g.resumo}</span><small className={g.revisao.situacao}>{selo(g)}</small></button>)}</div>
    <p className="estado">Última sincronização: {dataBr(ajustes.sincronizadoEm)}.</p></div></>;
}

export function TelaGuia({ id }: { id: string }) {
  const { guia, salvarCaso } = useLoja();
  const g = guia(id);
  if (!g) return <><Topo titulo="Guia não encontrado" volta="guias" /></>;
  const lista = (t: string, l: string[]) => l.length > 0 && <section><h2>{t}</h2><ul>{l.map((x) => <li key={x}>{x}</li>)}</ul></section>;
  const comecar = () => { const c = escolherGuia(novoAtendimento(g.tipo === 'tarefa' ? 'tarefa' : 'problema', ''), g); salvarCaso(c); ir(`caso-${c.id}`); };
  return <><Topo titulo={g.titulo} volta="guias" /><div className="pagina leitura">
    <p>{g.resumo}</p>
    <p><small>Risco {{ baixo: 'baixo', medio: 'médio', alto: 'alto' }[g.risco]} · versão {g.versao} · atualizado em {dataBr(g.atualizadoEm)} · {selo(g)}</small></p>
    {g.revisao.observacoes && <p className={g.revisao.situacao === 'suspenso' ? 'alerta' : 'dica'}>{g.revisao.observacoes}</p>}
    {g.revisao.situacao !== 'suspenso' && <button className="principal cheio" onClick={comecar}>Começar com este guia</button>}
    {lista('Quando parar', g.criteriosDeParada)}
    {g.precisaModelo && <section><h2>Quando o modelo é indispensável</h2><p>{g.precisaModelo}</p></section>}
    {lista('Antes de começar', g.preRequisitos)}{lista('Ferramentas', g.ferramentas)}
    {g.revisao.situacao !== 'suspenso' && <section><h2>Testes deste guia</h2><p>A ordem muda conforme as suas respostas.</p>{g.passos.map((p) => <details key={p.id}><summary>{p.titulo.replace(/\{\w+\}/g, 'a opção certa')}</summary><p>{p.instrucao.replace(/\{\w+\}/g, 'a opção informada')}</p>{p.alerta && <p className="alerta">{p.alerta}</p>}<p><b>Por quê:</b> {p.porque}</p>{p.respostas.length > 0 && <p><b>Resultados possíveis:</b> {p.respostas.map((r) => r.rotulo).join('; ')}.</p>}</details>)}</section>}
    {lista('Verificação final', g.verificacaoFinal)}
    <Fontes l={g.fontes} /></div></>;
}
