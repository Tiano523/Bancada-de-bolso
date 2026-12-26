import { useCallback, useEffect, useState } from 'react';
import type { Execucao, Proposta } from '../../../compartilhado/tipos';
import { Topo } from '../componentes/Topo';
import { dataBr, useLoja } from '../nucleo/loja';
import { api, DEMO } from '../nucleo/ponte';

export const TEXTO_RESULTADO: Record<NonNullable<Execucao['resultado']>, string> = {
  sem_mudancas: 'Tudo verificado, sem mudanças', com_novidades: 'Há novidades para revisar', parcial: 'Algumas fontes falharam', falhou: 'A verificação falhou. O conteúdo válido foi mantido',
};

export function TelaAtualizacao() {
  const { servidor, sincronizar, guias, conexao } = useLoja();
  const [props, setProps] = useState<Proposta[]>([]);
  const [rodando, setRodando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [vers, setVers] = useState<{ id: string; l: Awaited<ReturnType<typeof api.versoes>> } | null>(null);
  const carregar = useCallback(() => { if (!DEMO) api.propostas().then(setProps, () => {}); }, []);
  useEffect(carregar, [carregar]);
  const fazer = async (f: () => Promise<unknown>) => { setErro(null); try { await f(); } catch (e) { setErro((e as Error).message); } await sincronizar(); carregar(); };
  if (DEMO) return <><Topo titulo="Atualização dos guias" volta="mais" /><div className="pagina"><p>A verificação diária roda no servidor do projeto, que não faz parte desta demonstração. Os guias aqui são os do pacote inicial, com fontes consultadas em 26/12/2026.</p></div></>;
  if (!servidor) return <><Topo titulo="Atualização dos guias" volta="mais" /><div className="pagina"><p>{conexao === 'sem_codigo' ? 'Informe o código de acesso em Mais.' : 'Sem conexão com o servidor.'} Os guias baixados continuam valendo, mas podem estar desatualizados.</p></div></>;
  const b = servidor.base, u = b.execucoes[0];
  const atrasada = !b.ultimoSucesso || Date.now() - Date.parse(b.ultimoSucesso) > 2 * 86_400_000;
  return <><Topo titulo="Atualização dos guias" volta="mais" /><div className="pagina">
    {b.suspensos.length > 0 && <p className="alerta">Suspenso por segurança: {b.suspensos.map((i) => guias.find((g) => g.id === i)?.titulo ?? i).join(', ')}.</p>}
    {u?.resultado && <p className={`resultado ${u.resultado}`} role="status"><b>{TEXTO_RESULTADO[u.resultado]}</b><span>{u.detalhe}</span></p>}
    {atrasada && <p className="dica">A base está sem verificação completa há mais de dois dias. Confira a fonte antes de passos importantes.</p>}
    <dl className="datas"><dt>Última tentativa</dt><dd>{dataBr(b.ultimaTentativa, true, b.fuso)}</dd><dt>Última verificação bem-sucedida</dt><dd>{dataBr(b.ultimoSucesso, true, b.fuso)}</dd><dt>Última alteração publicada</dt><dd>{dataBr(b.ultimaPublicacao, true, b.fuso)}</dd><dt>Próxima automática</dt><dd>{dataBr(b.proximaExecucao, true, b.fuso)}</dd></dl>
    <button className="principal cheio" disabled={rodando} onClick={() => { setRodando(true); void fazer(api.verificarAgora).finally(() => setRodando(false)); }}>{rodando ? 'Verificando as fontes. Pode levar minutos…' : 'Verificar agora'}</button>
    <label>Horário diário ({b.fuso})<input type="time" defaultValue={b.horario} onBlur={(e) => { if (e.target.value && e.target.value !== b.horario) void fazer(() => api.horario(e.target.value)); }} /></label>
    {erro && <p className="erro" role="alert">{erro}</p>}
    {u && (u.falhas.length > 0 || u.manuais.length > 0) && <details><summary>Fontes com problema ({u.falhas.length}) ou para conferir à mão ({u.manuais.length})</summary><ul>{[...u.falhas, ...u.manuais].map((f, i) => <li key={i}>{f.fonteId}: {f.motivo}</li>)}</ul></details>}
    <h2>Propostas</h2>{props.length === 0 && <p>Nenhuma mudança encontrada até agora.</p>}
    {props.map((p) => <CartaoProposta key={p.id} p={p} titulo={guias.find((g) => g.id === p.guiaId)?.titulo ?? p.guiaId} decidir={(d, j) => fazer(() => api.decidir(p.id, d, j))} />)}
    <h2>Versões</h2>{guias.map((g) => <div key={g.id} className="versao"><button className="link" onClick={() => void api.versoes(g.id).then((l) => setVers({ id: g.id, l }), (e: Error) => setErro(e.message))}>{g.titulo}: versão {g.versao}</button>
      {vers?.id === g.id && <ul>{vers.l.map((v) => <li key={v.versao}>Versão {v.versao}, {dataBr(v.em)}. {v.motivo} {v.atual ? <b>Em uso.</b> : <button className="link" onClick={() => void fazer(() => api.restaurar(g.id, v.versao)).then(() => setVers(null))}>Restaurar</button>}</li>)}</ul>}</div>)}
  </div></>;
}

function CartaoProposta({ p, titulo, decidir }: { p: Proposta; titulo: string; decidir: (d: 'aprovar' | 'rejeitar', j: string) => Promise<void> }) {
  const [j, setJ] = useState('');
  return <article className={`proposta ${p.situacao}`}><small>{{ pendente: 'Pendente', publicada: 'Publicada', rejeitada: 'Descartada', bloqueada: 'Bloqueada' }[p.situacao]} · {dataBr(p.criadaEm)}{p.simulada && ' · SIMULADA'}</small><h3>{titulo}</h3><p>{p.resumo}</p>
    <p>Risco {{ baixo: 'baixo', medio: 'médio', alto: 'alto' }[p.risco]}.{p.exigeHumano && ' Só uma pessoa pode publicar.'}</p>
    {p.alteracoes.map((a) => <div key={a.caminho} className="dif"><small>{a.caminho}</small><del>{a.antes}</del><ins>{a.depois}</ins></div>)}
    <details><summary>Evidência e pareceres</summary><p><a href={p.evidencia.url} target="_blank" rel="noopener noreferrer">Abrir a fonte</a>, lida em {dataBr(p.evidencia.consultadoEm)}.</p><pre>{p.evidencia.trecho}</pre>{p.pareceres.map((x, i) => <p key={i}><b>{x.revisor}: {x.decisao}.</b> {x.justificativa}</p>)}</details>
    {p.situacao === 'pendente' && <div className="livre"><label>Justificativa da decisão<textarea rows={2} value={j} onChange={(e) => setJ(e.target.value)} placeholder="Ex.: conferi na página oficial" /></label><div className="linha"><button className="secundario" disabled={j.trim().length < 5} onClick={() => void decidir('rejeitar', j)}>Rejeitar</button><button className="principal" disabled={j.trim().length < 5} onClick={() => void decidir('aprovar', j)}>{p.alteracoes.length ? 'Aprovar e publicar' : 'Conferi, segue válido'}</button></div></div>}</article>;
}
