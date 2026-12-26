import { useCallback, useEffect, useState } from 'react';
import type { Mudanca } from '../../../servidor/banco';
import { Topo } from '../componentes/Topo';
import { dataBr, ir, useLoja } from '../nucleo/loja';
import { api } from '../nucleo/ponte';

type Dados = Awaited<ReturnType<typeof api.acervo>>;
const ABAS = [['mudou', 'Mudanças'], ['cobertura', 'Cobertura'], ['fontes', 'Fontes'], ['fichas', 'Fichas']] as const;
const LEITURA = { nunca: 'ainda não lida', verificado: 'lida', falhou: 'falhou', manual: 'conferir à mão', quebrado: 'endereço quebrado', pendente: 'esperando liberação' } as const;

/** Acervo técnico: o que mudou, o que está coberto e o que falta. */
export function TelaAcervo() {
  const { servidor, conta, sincronizar } = useLoja();
  const [aba, setAba] = useState<(typeof ABAS)[number][0]>('mudou');
  const [d, setD] = useState<Dados | null>(null), [m, setM] = useState<Mudanca[]>([]);
  const [erro, setErro] = useState<string | null>(null), [rodando, setRodando] = useState(false);
  const carregar = useCallback(() => Promise.all([api.acervo().then(setD), api.mudancas().then(setM)]).catch((e: Error) => setErro(e.message)), []);
  useEffect(() => { if (conta) void carregar(); }, [carregar, conta]);
  if (!servidor || !conta) return <><Topo titulo="O que mudou" volta="menu" /><div className="pagina"><p>A atualização diária roda no servidor. Sem conexão com ele, o app usa a última cópia baixada, que pode estar desatualizada.</p><button className="secundario cheio" onClick={() => ir('conta')}>Abrir conta e servidor</button></div></>;
  const b = servidor.base;
  const mudar = (f: (motivo: string) => Promise<unknown>) => { const motivo = prompt('Motivo (fica registrado)')?.trim(); if (motivo && motivo.length >= 5) f(motivo).then(() => { void carregar(); void sincronizar(); }, (e: Error) => setErro(e.message)); };
  return <><Topo titulo="O que mudou" volta="menu" /><div className="pagina">
    <dl className="datas"><dt>Última verificação</dt><dd>{dataBr(b.ultimaTentativa, true, b.fuso)}</dd><dt>Última completa</dt><dd>{dataBr(b.ultimoSucesso, true, b.fuso)}</dd><dt>Próxima</dt><dd>{dataBr(b.proximaExecucao, true, b.fuso)}</dd></dl>
    {conta.curador && <button className="secundario cheio" disabled={rodando} onClick={() => { setRodando(true); setErro(null); api.verificarAgora().then(async () => { await carregar(); await sincronizar(); }, (e: Error) => setErro(e.message)).finally(() => setRodando(false)); }}>{rodando ? 'Verificando as fontes, pode levar minutos' : 'Verificar agora'}</button>}
    {erro && <p className="erro" role="alert">{erro}</p>}
    <div className="alternar" role="group" aria-label="Acervo">{ABAS.map(([k, t]) => <button key={k} aria-pressed={aba === k} onClick={() => setAba(k)}>{t}</button>)}</div>
    {aba === 'mudou' && <>{m.length === 0 && <p>Nenhuma mudança registrada até agora.</p>}<ul className="linhas">{m.map((x) => <li key={x.id}><a href={x.url} target="_blank" rel="noopener noreferrer">{x.fonte}</a><p>{x.resumo}</p>{x.impacto.length > 0 && <p>Afeta: {x.impacto.join(', ')}</p>}<small>{dataBr(x.em, true, b.fuso)}{x.versao ? `, versão ${x.versao}` : ''}</small>{x.diferenca && <details><summary>Ver a diferença</summary><pre>{x.diferenca}</pre></details>}</li>)}</ul></>}
    {d && aba === 'cobertura' && <><ul className="linhas">{d.cobertura.map((x) => <li key={x.assunto}><b>{x.assunto}</b><small>{x.estado}. {x.lidas} de {x.total} fontes lidas, {x.fichas} fichas em uso{x.maisAntiga ? `, leitura mais antiga em ${dataBr(x.maisAntiga, false)}` : ''}</small></li>)}</ul>
      {d.lacunas.length > 0 && <section><h2>Procurado e não encontrado</h2><ul>{d.lacunas.map((x) => <li key={x.termo}>{x.termo}, {x.vezes === 1 ? '1 vez' : `${x.vezes} vezes`}</li>)}</ul></section>}</>}
    {d && aba === 'fontes' && <ul className="linhas">{[...d.fontes].sort((x, y) => Number(x.situacao === 'verificado') - Number(y.situacao === 'verificado') || x.titulo.localeCompare(y.titulo, 'pt')).map((f) => <li key={f.id}><a href={f.pagina} target="_blank" rel="noopener noreferrer">{f.titulo}</a><small>{f.suspensa ? 'suspensa' : LEITURA[f.situacao]}{f.ultimaLeitura ? `, lida em ${dataBr(f.ultimaLeitura, false)}` : ''}. {f.responsavel}</small>{f.situacao !== 'verificado' && f.motivo && <p>{f.motivo}</p>}
      {conta.curador && <button className="link" onClick={() => mudar((x) => api.fonte(f.id, f.suspensa || f.situacao === 'pendente' ? 'liberar' : 'suspender', x))}>{f.suspensa || f.situacao === 'pendente' ? 'Liberar' : 'Suspender'}</button>}</li>)}</ul>}
    {d && aba === 'fichas' && <ul className="linhas">{d.fichas.map((f) => <li key={f.id}><b>{f.titulo}</b><small>{f.estado}{f.motivoEstado ? `. ${f.motivoEstado}` : ''}</small><p>“{f.citacao}”</p>{conta.curador && <button className="link" onClick={() => mudar((x) => api.ficha(f.id, f.estado === 'revisado' ? 'suspender' : 'liberar', x))}>{f.estado === 'revisado' ? 'Suspender' : 'Liberar'}</button>}</li>)}</ul>}
    <button className="link" onClick={() => ir('atualizacao')}>Propostas e versões dos guias</button>
  </div></>;
}
