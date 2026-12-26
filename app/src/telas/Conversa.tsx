import { useCallback, useEffect, useState } from 'react';
import { RESULTADOS, tentativaAtual, validos, type Resultado, type Turno } from '../../../compartilhado/conversa';
import { rotuloOpcao } from '../../../compartilhado/guiado';
import { rotuloResposta } from '../../../compartilhado/politica';
import { resumoTecnico } from '../../../compartilhado/resumo';
import { Dialogo } from '../componentes/Dialogo';
import { Escrever, Miniatura } from '../componentes/Escrever';
import { Faro } from '../componentes/Faro';
import { Icone } from '../componentes/Icone';
import * as arm from '../nucleo/armazenamento';
import { abrirConversa, baixar, falar, novaConversa, pendencias, tentar, textoDaPessoa, type Conversa, type Mensagem, type NovaMensagem } from '../nucleo/conversas';
import { conversaAtual, dataBr, ir, useLoja } from '../nucleo/loja';
import { api } from '../nucleo/ponte';
import { falar as lerEmVoz, podeFalar } from '../nucleo/voz';

const SITUACAO = { suspeita: 'possível', provavel: 'provável', confirmada: 'confirmada', descartada: 'descartada' } as const;
const FIM: Record<string, string> = { resolvido: 'Problema resolvido', resolvido_causa_incerta: 'Voltou a funcionar, mas a causa não foi confirmada', encaminhado: 'Caso encaminhado para assistência' };

/** Abre uma conversa vazia. */
const outra = () => { const n = novaConversa().id; conversaAtual.gravar(n); ir(`conversa-${n}`); };

export function TelaConversa({ id }: { id: string }) {
  const { guias, fichas, conexao, servidor, conta } = useLoja();
  const [c, setC] = useState<Conversa | null>(null);
  const [falta, setFalta] = useState(false);
  const [ficha, setFicha] = useState(false);
  const ocupado = Boolean(c?.mensagens.some((m) => m.estado === 'enviando'));

  useEffect(() => {
    let vivo = true;
    const carregar = async (primeira: boolean) => {
      let l = await abrirConversa(id);
      // O aplicativo fechou no meio do envio: a mensagem está salva e pode ser reenviada com o mesmo identificador.
      if (l && primeira) l = { ...l, mensagens: l.mensagens.map((m) => (m.estado === 'enviando' ? { ...m, estado: 'erro' as const, erro: 'O envio foi interrompido.' } : m)) };
      if (vivo && l) setC(l);
      if (conta) { const s = await baixar(id).catch(() => null); if (vivo && s && !(l && pendencias(l))) { setC(s); return; } if (s) return; }
      if (vivo && !l) { if (conversaAtual.ler() === id && primeira) setC({ ...novaConversa(), id }); else if (primeira) setFalta(true); }
    };
    void carregar(true);
    const f = () => void carregar(false);
    addEventListener('faropc-subiu', f);
    return () => { vivo = false; removeEventListener('faropc-subiu', f); };
  }, [id, conta]);

  const total = c?.mensagens.length ?? 0, ultima = c?.mensagens.at(-1);
  // A pergunta da pessoa fica no topo da tela e a resposta aparece logo abaixo, sem saltar para o fim.
  useEffect(() => { if (total) document.getElementById(`m-${ultima!.id}`)?.scrollIntoView({ block: 'start' }); }, [total, ultima?.id, ultima?.turno]);

  const dizer = useCallback((n: NovaMensagem) => { if (c && !c.mensagens.some((m) => m.estado === 'enviando')) { conversaAtual.gravar(c.id); void falar(c, n, { guias, fichas }, setC); } }, [c, guias, fichas]);

  if (falta) return <div className="vazio"><p>Esta conversa não está neste aparelho.</p><button className="principal" onClick={outra}>Começar outra</button></div>;
  if (!c) return <p className="espera">Abrindo a conversa</p>;
  const offline = conexao === 'desligado' || conexao === 'sem_conta';
  return (
    <div className="conversa">
      <header className="topo">
        {total > 0 && <Faro t={36} examinando={ocupado} />}
        <h1>{c.titulo || 'FaroPC'}</h1>
        {total > 0 && <button className="icone" aria-label="Resumo do caso" onClick={() => setFicha(true)}><Icone n="ficha" /></button>}
        {total > 0 && <button className="icone" aria-label="Nova conversa" onClick={outra}><Icone n="nova" /></button>}
        <button className="icone" aria-label="Menu" onClick={() => ir('menu')}><Icone n="mais" /></button>
      </header>
      {conexao !== 'verificando' && (offline || !servidor?.ia) && <button className="situacao" onClick={() => ir('conta')}>
        {conexao === 'sem_conta' ? 'Modo offline. Entre na conta para usar o servidor' : offline ? 'Modo offline. O que você enviar sobe quando a conexão voltar' : 'Análise por IA indisponível. Respondendo com guias e fichas conferidas'}
      </button>}
      <div className="mensagens" aria-live="polite">
        {total === 0 && <section className="abertura"><Faro t={104} /><h2>O que aconteceu com seu computador?</h2><p>Conte do seu jeito, mande uma foto da tela ou fale. Eu sou o Faro e vou passo a passo com você.</p></section>}
        {c.mensagens.map((m, i) => <Troca key={m.id} m={m} c={c} ultima={i === total - 1} ocupado={ocupado} dizer={dizer} deNovo={() => void tentar(c, m, { guias, fichas }, setC)} />)}
        {FIM[c.ficha.estado] && <p className="nota">{FIM[c.ficha.estado]}. Se algo voltar, é só escrever aqui.</p>}
      </div>
      <Escrever id={c.id} primeira={total === 0} ocupado={ocupado} enviar={(texto, fotos, reter) => dizer({ texto, fotos, reter })} />
      {ficha && <FichaDoCaso c={c} fechar={() => setFicha(false)} />}
    </div>
  );
}

function FotoSalva({ id }: { id: string }) {
  const [b, setB] = useState<Blob | null | undefined>();
  useEffect(() => { let v = true; void api.foto(id).then((x) => v && setB(x)); return () => { v = false; }; }, [id]);
  return b ? <Miniatura b={b} alt="Foto enviada" /> : b === null ? <span className="semfoto">Foto não disponível</span> : null;
}

function Troca({ m, c, ultima, ocupado, dizer, deNovo }: { m: Mensagem; c: Conversa; ultima: boolean; ocupado: boolean; dizer: (n: NovaMensagem) => void; deNovo: () => void }) {
  const dito = textoDaPessoa(m.envio);
  const apagadas = m.fotos.filter((f) => !f.disponivel).length;
  return <article className="troca" id={`m-${m.id}`}>
    <div className="pessoa">
      {(m.blobs?.length || m.fotos.some((f) => f.disponivel)) ? <div className="fotos">{m.blobs?.map((b, i) => <Miniatura key={i} b={b} alt="Foto enviada" />) ?? m.fotos.filter((f) => f.disponivel).map((f) => <FotoSalva key={f.id} id={f.id} />)}</div> : null}
      {!m.blobs?.length && apagadas > 0 && <span className="semfoto">{apagadas === 1 ? '1 foto analisada e apagada' : `${apagadas} fotos analisadas e apagadas`}</span>}
      {m.envio.resultado && <p className="res">{RESULTADOS[m.envio.resultado]}</p>}
      {dito && <p>{dito}</p>}
    </div>
    {m.estado === 'enviando' && <p className="examinando-txt" role="status">{m.envio.fotos ? 'Faro está examinando a foto' : 'Faro está pensando no caso'}</p>}
    {m.estado === 'erro' && <div className="falhou" role="alert"><p>{m.erro} Sua mensagem está salva.</p><button className="secundario" onClick={deNovo}>Tentar de novo</button></div>}
    {m.turno && <Resposta m={m} t={m.turno} c={c} viva={ultima && !ocupado} dizer={dizer} />}
  </article>;
}

function Resposta({ m, t, c, viva, dizer }: { m: Mensagem; t: Turno; c: Conversa; viva: boolean; dizer: (n: NovaMensagem) => void }) {
  const causas = t.hipoteses.filter((h) => h.situacao !== 'descartada').slice(0, 3), p = t.passo;
  const emergencia = p.chave === 'emergencia';
  const testavel = p.tipo === 'verificacao' || p.tipo === 'acao';
  const aberta = viva && Boolean(tentativaAtual(c.ficha));
  const fatos = validos(c.ficha).filter((f) => causas.some((h) => h.baseada_em.includes(f.chave)));
  const temMais = t.detalhes.por_que_acontece || t.detalhes.descartar_outras || causas.length > 0 || m.refs.length > 0 || t.textos.length > 0;
  return <div className={emergencia ? 'faro-diz emergencia' : 'faro-diz'}>
    {m.aviso && <small>{m.aviso}{m.estado === 'pendente' ? ' Ainda não enviado ao servidor.' : ''}</small>}
    {t.entendi && <section><h3>O que entendi</h3><p>{t.entendi}</p></section>}
    {t.resposta_direta && <p>{t.resposta_direta}</p>}
    {t.tela.falta_ver && <p className="nota">Para ler melhor: {t.tela.falta_ver}</p>}
    {causas.length > 0 && <section><h3>Causas possíveis</h3><ul className="causas">{causas.map((h) => <li key={h.titulo}><span>{h.titulo}</span><small>{SITUACAO[h.situacao]}</small></li>)}</ul></section>}
    {p.tipo !== 'nenhum' && <section className="proximo">
      <h3>{p.tipo === 'pergunta' ? 'Preciso saber' : p.tipo === 'encaminhar' ? 'O que fazer' : 'Próximo passo'}</h3>
      <p className="acao">{p.titulo}</p>
      {p.instrucoes.length > 1 ? <ol>{p.instrucoes.map((x) => <li key={x}>{x}</li>)}</ol> : p.instrucoes.map((x) => <p key={x}>{x}</p>)}
      {(p.esperado || p.parar_se || p.motivo || p.como_reverter) && <dl>
        {p.esperado && <><dt>{p.esperado.trim().endsWith('?') ? 'Observe' : 'Deve acontecer'}</dt><dd>{p.esperado}</dd></>}
        {p.parar_se && <><dt>Pare se</dt><dd>{p.parar_se}</dd></>}
        {p.motivo && <><dt>Por que este passo</dt><dd>{p.motivo}</dd></>}
        {p.como_reverter && <><dt>Como desfazer</dt><dd>{p.como_reverter}</dd></>}
      </dl>}
    </section>}
    {viva && (aberta || p.respostas.length > 0) && <section className="aconteceu">
      <h3>{testavel ? 'O que aconteceu?' : 'Sua resposta'}</h3>
      {p.respostas.length > 0 && <div className="opcoes">{p.respostas.map((r) => <button key={r} onClick={() => dizer({ texto: '', fotos: [], opcao: r })}>{rotuloResposta(rotuloOpcao(r))}</button>)}</div>}
      {testavel && aberta && <div className="opcoes gerais-msg">{(Object.keys(RESULTADOS) as Resultado[]).map((r) => <button key={r} onClick={() => dizer({ texto: '', fotos: [], resultado: r })}>{RESULTADOS[r]}</button>)}</div>}
      <p className="nota">Se preferir, escreva ou mande outra foto.</p>
    </section>}
    {temMais && <div className="mais-detalhes">
      {t.detalhes.por_que_acontece && <details><summary>Por que isso acontece?</summary><p>{t.detalhes.por_que_acontece}</p></details>}
      {(causas.some((h) => h.a_favor.length || h.contra.length) || t.textos.length > 0) && <details><summary>Ver evidências</summary>
        {t.textos.length > 0 && <><h4>Li na foto</h4><ul>{t.textos.map((x, i) => <li key={i}>“{x.literal}”{x.leitura === 'duvidosa' && ', leitura duvidosa'}</li>)}</ul></>}
        {causas.map((h) => <div key={h.titulo}><h4>{h.titulo}</h4><ul>{h.a_favor.map((x) => <li key={x}>A favor: {x}</li>)}{h.contra.map((x) => <li key={x}>Contra: {x}</li>)}</ul></div>)}
        {viva && fatos.length > 0 && <><h4>Fatos usados</h4><ul>{fatos.map((f) => <li key={f.id}>{f.rotulo}: {f.valor}</li>)}</ul></>}
        {t.detalhes.limites && <p>{t.detalhes.limites}</p>}</details>}
      {t.detalhes.descartar_outras && <details><summary>Como descartar outras causas?</summary><p>{t.detalhes.descartar_outras}</p></details>}
      {m.refs.length > 0 && <details open={m.refs.some((r) => r.revogada)}><summary>Fontes e versões</summary><ul>{m.refs.map((r) => <li key={r.ref}>{r.url ? <a href={r.url} target="_blank" rel="noopener noreferrer">{r.titulo}</a> : r.titulo}<small>{[r.versao && `versão ${r.versao}`, r.lidaEm && `lida em ${dataBr(r.lidaEm, false)}`].filter(Boolean).join(', ')}</small>{r.revogada && <p className="alerta">Esta orientação foi retirada depois deste atendimento. Não siga este passo sem confirmar.</p>}</li>)}</ul></details>}
      {podeFalar() && <button className="link" onClick={() => lerEmVoz([t.entendi, t.resposta_direta, p.titulo, ...p.instrucoes].filter(Boolean).join('. '))}>Ouvir</button>}
    </div>}
  </div>;
}

const ESTADO_T = { proposta: 'esperando sua resposta', em_andamento: 'em andamento', feita: 'feito', nao_testada: 'não testado', cancelada: 'cancelado' } as const;
function FichaDoCaso({ c, fechar }: { c: Conversa; fechar: () => void }) {
  const { equipamentos, conta } = useLoja();
  const [copiado, setCopiado] = useState(''), [apagar, setApagar] = useState(false);
  const f = c.ficha, texto = resumoTecnico(c);
  const copiar = async () => {
    try { if (navigator.share) await navigator.share({ text: texto }); else { await navigator.clipboard.writeText(texto); setCopiado('Copiado.'); } }
    catch (e) { if ((e as Error).name !== 'AbortError') setCopiado('Não consegui copiar. Selecione o texto abaixo.'); }
  };
  const sair = () => { conversaAtual.gravar(''); ir('historico'); };
  return <Dialogo titulo="Resumo do caso" fechar={fechar}>
    <section><h3>O que se sabe</h3><ul>{f.fatos.map((x) => <li key={x.id} className={x.estado === 'invalidado' ? 'retirado' : undefined}>{x.rotulo}: {x.valor}{x.estado === 'invalidado' && <small>retirado{x.motivo ? `, ${x.motivo}` : ''}</small>}</li>)}</ul>{f.fatos.length === 0 && <p>Nada registrado ainda.</p>}</section>
    <section><h3>Testes</h3><ul>{f.tentativas.filter((t) => t.tipo !== 'pergunta' && t.estado !== 'cancelada').map((t) => <li key={t.id}>{t.titulo}<small>{t.resultado ? RESULTADOS[t.resultado] : ESTADO_T[t.estado]}</small></li>)}</ul></section>
    {f.hipoteses.some((h) => h.situacao === 'descartada' || h.situacao === 'invalidada') && <section><h3>Causas retiradas</h3><ul>{f.hipoteses.filter((h) => h.situacao === 'descartada' || h.situacao === 'invalidada').map((h) => <li key={h.id}>{h.titulo}{h.mudanca && <small>{h.mudanca}</small>}</li>)}</ul></section>}
    {conta && equipamentos.length > 0 && <label>Computador deste caso<select defaultValue="" onChange={(e) => void api.ligarEquip(c.id, e.target.value || null).then(() => setCopiado('Computador ligado ao caso.'), (x: Error) => setCopiado(x.message))}><option value="">Não informado</option>{equipamentos.map((e) => <option key={e.id} value={e.id}>{e.apelido}</option>)}</select></label>}
    <section><h3>Para levar a um técnico</h3><p>Confira antes de enviar para alguém.</p><button className="secundario cheio" onClick={() => void copiar()}>Compartilhar resumo</button>{copiado && <p role="status">{copiado}</p>}<details><summary>Ver o texto</summary><pre>{texto}</pre></details></section>
    {apagar ? <section><p>Apagar esta conversa e as fotos dela? Não há como desfazer.</p><button className="perigo cheio" onClick={() => void (async () => {
      try { if (conta) await api.apagarCaso(c.id).catch((e: { codigo?: string; message: string }) => { if (!/não encontrad/i.test(e.message)) throw e; }); await arm.apagar('conversas', c.id); await arm.apagar('rascunhos', c.id); sair(); } catch (e) { setCopiado((e as Error).message); setApagar(false); }
    })()}>Apagar conversa</button><button className="secundario cheio" onClick={() => setApagar(false)}>Manter</button></section> : <button className="link" onClick={() => setApagar(true)}>Apagar esta conversa</button>}
  </Dialogo>;
}
