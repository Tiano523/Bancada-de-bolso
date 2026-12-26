import { useEffect, useMemo, useRef, useState } from 'react';
import {
  contextoPesquisa, corrigirRelato, corrigirResposta, escolherGuia, gerarResumo, juntarFatos, lembreteEquipamento, NOMES_DESFECHO, NOMES_SITUACAO, oQueSabemos, refazer, responder, respostaTexto,
} from '../../../compartilhado/casos';
import { calcular, passoQueResolve, preencher, principais, type Estado } from '../../../compartilhado/motor';
import { buscarGuias, codigosAmbiguos, extrairFatos, perigoNoTexto } from '../../../compartilhado/texto';
import type { Atendimento, Equipamento, Evento, Fatos, Fonte, Guia, Passo } from '../../../compartilhado/tipos';
import { Dialogo } from '../componentes/Dialogo';
import { Entrada } from '../componentes/Entrada';
import { FluxoFotos } from '../componentes/FluxoFotos';
import { Icone } from '../componentes/Icone';
import { dataBr, fotosDaSessao, ir, useLoja } from '../nucleo/loja';
import { falar, podeFalar } from '../nucleo/voz';

/** Fotos escolhidas na tela inicial, à espera do guia. */
export const fotosIniciais = new Map<string, File[]>();

export function TelaCaso({ id }: { id: string }) {
  const { casos, guia, salvarCaso } = useLoja();
  const c = casos.find((x) => x.id === id);
  if (!c) return <div className="vazio"><p>Este atendimento não está neste aparelho.</p><button className="principal" onClick={() => ir('')}>Ir para o início</button></div>;
  const g = guia(c.guiaId);
  return <>
    <header className="topo caso">
      <button className="icone" aria-label="Voltar ao início" onClick={() => ir('')}><Icone n="voltar" /></button>
      <h1>{g?.titulo ?? 'Novo atendimento'}</h1>
      <button className="perigo" onClick={() => salvarCaso({ ...c, emergencia: 'sinal de perigo informado por você' })}><Icone n="perigo" t={20} />Perigo</button>
    </header>
    {c.emergencia ? <Emergencia c={c} salvar={salvarCaso} /> : !g ? <Triagem c={c} /> : <Atender c={c} g={g} />}
  </>;
}

function Emergencia({ c, salvar }: { c: Atendimento; salvar: (c: Atendimento) => void }) {
  const [certeza, setCerteza] = useState(false);
  useEffect(() => { void scrollTo(0, 0); }, []);
  return (
    <section className="emergencia" role="alert">
      <h2>Pare os testes agora</h2>
      <p>Motivo: {c.emergencia}.</p>
      <ol>
        <li>Afaste-se se houver fumaça, fogo ou bateria estufada. Não toque no equipamento molhado.</li>
        <li>Só se for seguro alcançar sem tocar no aparelho, desligue o disjuntor ou tire o cabo da tomada.</li>
        <li>Não ligue de novo para “ver se passou”. Não carregue, não aperte e não fure a bateria.</li>
        <li>Se houver fogo, saia do local e ligue 193 (Bombeiros). Não jogue água em equipamento ligado na tomada.</li>
        <li>Leve a uma assistência técnica qualificada. Conte o que viu e quando aconteceu.</li>
      </ol>
      <p>O atendimento comum está interrompido. O que você já registrou foi salvo.</p>
      <label className="opcao"><input type="checkbox" checked={certeza} onChange={(e) => setCerteza(e.target.checked)} />Foi um engano: não há fumaça, faísca, cheiro de queimado, líquido, choque nem bateria estufada.</label>
      <button className="secundario cheio" disabled={!certeza} onClick={() => salvar({ ...c, emergencia: null })}>Voltar ao atendimento</button>
    </section>
  );
}

function Triagem({ c }: { c: Atendimento }) {
  const { guias, ponte, salvarCaso, guia } = useLoja();
  const [lendo, setLendo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ia, setIa] = useState<{ guia: string | null; fatos: Fatos; confirmar: string[]; sistema: string; ultima: string; mudancas: string } | null>(null);
  const [relato, setRelato] = useState(c.relato);
  const [editando, setEditando] = useState(!c.relato);
  const fotos = fotosIniciais.get(c.id);
  const vivos = guias.filter((g) => g.revisao.situacao !== 'suspenso');
  const locais = useMemo(() => buscarGuias(vivos, relato).filter((r, _i, l) => r.pontos >= l[0]!.pontos / 3).map((r) => r.guia), [relato, guias]);
  const sugeridos = [...new Map([guia(ia?.guia ?? null), ...locais].filter((g): g is Guia => Boolean(g)).map((g) => [g.id, g])).values()].slice(0, 3);
  const outros = vivos.filter((g) => !sugeridos.includes(g));
  const [verTodos, setVerTodos] = useState(false);
  const [janela, setJanela] = useState<'pesquisa' | 'resumo' | 'ficha' | null>(null);

  const interpretar = async (t: string) => {
    setLendo(true); setErro(null);
    try {
      const r = await ponte!.interpretar(vivos, t, null, {});
      if (r.perigo) { salvarCaso({ ...c, relato: t, emergencia: r.perigo }); return; }
      setIa({ guia: r.guia, fatos: r.fatosAceitos, confirmar: r.confirmar, sistema: r.sistema ?? '', ultima: r.ultima_vez_ok ?? '', mudancas: r.mudancas ?? '' });
    } catch (e) { setErro((e as Error).message); }
    setLendo(false);
  };
  const entrar = (g: Guia) => salvarCaso({
    ...escolherGuia({ ...c, relato, sistema: ia?.sistema ?? '', ultimaVezOk: ia?.ultima ?? '', mudancas: ia?.mudancas ?? '' }, g, ia?.guia === g.id ? ia.fatos : undefined), modo: g.tipo === 'tarefa' ? 'tarefa' : 'problema',
  });
  const atualizar = (t: string) => { setRelato(t); setEditando(false); setIa(null); salvarCaso({ ...c, relato: t, emergencia: perigoNoTexto(t) }); };

  return (
    <div className="pagina">
      {editando ? <Entrada rotulo={c.modo === 'tarefa' ? 'O que você quer fazer?' : 'O que está acontecendo?'} exemplo={c.modo === 'tarefa' ? 'Ex.: trocar o Windows 10 pelo Linux sem perder fotos' : 'Ex.: o PC liga, mas aparece sem sinal'} acao="Continuar" inicial={relato} enviar={atualizar} />
        : <div className="fala"><p>{relato}</p><button className="link" onClick={() => setEditando(true)}><Icone n="lapis" t={16} />Corrigir texto</button></div>}
      {!editando && codigosAmbiguos(relato).length > 0 && <p className="dica">Confira letra por letra: {codigosAmbiguos(relato).join(', ')}.</p>}
      {ia && ia.confirmar.length > 0 && <p className="dica">Confira se está certo: {ia.confirmar.join(', ')}.</p>}
      {fotos && <p className="dica">{fotos.length === 1 ? 'Sua foto será analisada' : 'Suas fotos serão analisadas'} depois que você escolher o assunto.</p>}
      {!editando && ponte && !ia && <div className="bloco"><button className="secundario cheio" disabled={lendo} onClick={() => void interpretar(relato)}>{lendo ? 'Lendo o relato…' : 'Entender melhor com a IA'}</button><small>O texto vai para {ponte.destino}. Senhas, chaves e telefones são ocultados antes.</small></div>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      {(sugeridos.length > 0 || !editando || c.modo === 'tarefa' || fotos) && <section>
        <h2>{sugeridos.length ? 'Isso parece ser sobre' : 'Qual assunto chega mais perto?'}</h2>
        {!sugeridos.length && !editando && <p>Não achei um guia que combine com o relato. Escolha o mais próximo ou corrija o texto.</p>}
        <div className="lista">{sugeridos.map((g) => <CartaoGuia key={g.id} g={g} abrir={() => entrar(g)} />)}</div>
        {sugeridos.length > 0 && !verTodos && <button className="link" onClick={() => setVerTodos(true)}>Nenhum desses. Ver todos</button>}
        {(verTodos || !sugeridos.length) && <div className="lista">{outros.filter((g) => c.modo !== 'tarefa' || relato || g.tipo === 'tarefa').map((g) => <CartaoGuia key={g.id} g={g} abrir={() => entrar(g)} />)}</div>}
      </section>}
      {!editando && <section><h2>Nenhum guia serve?</h2><p>Registre o que você sabe e pesquise. Sem guia, o app não sugere testes.</p><div className="linha"><button className="secundario" onClick={() => setJanela('ficha')}>Anotar</button><button className="secundario" onClick={() => setJanela('pesquisa')}>Pesquisar</button><button className="secundario" onClick={() => setJanela('resumo')}>Resumo</button></div></section>}
      {janela === 'pesquisa' && <Pesquisa c={c} g={null} salvar={salvarCaso} fechar={() => setJanela(null)} />}
      {janela === 'resumo' && <Resumo c={c} g={null} eq={null} salvar={salvarCaso} fechar={() => setJanela(null)} />}
      {janela === 'ficha' && <Ficha c={c} salvar={salvarCaso} fechar={() => setJanela(null)} />}
    </div>
  );
}
const CartaoGuia = ({ g, abrir }: { g: Guia; abrir: () => void }) => <button className="cartao" onClick={abrir}><b>{g.titulo}</b><span>{g.resumo}</span></button>;

function Atender({ c, g }: { c: Atendimento; g: Guia }) {
  const { salvarCaso, equipamentos, ajustes, mudarAjustes, ponte, guia, apagarCaso } = useLoja();
  const est = useMemo(() => calcular(g, c.eventos), [g, c.eventos]);
  const [janela, setJanela] = useState<'historico' | 'pesquisa' | 'resumo' | 'ficha' | 'equipamento' | 'apagar' | null>(null);
  const [fotos, setFotos] = useState<File[] | null>(() => { const f = fotosIniciais.get(c.id) ?? null; fotosIniciais.delete(c.id); return f; });
  const [ajuda, setAjuda] = useState<{ passo: Passo; tipo: 'nao_sei' | 'sem_ferramenta' } | null>(null);
  const [aberto, setAberto] = useState<string | null>(null);
  const [lendo, setLendo] = useState(false);
  const arq = useRef<HTMLInputElement>(null);
  const eq = equipamentos.find((e) => e.id === c.equipamentoId) ?? null;
  const suspenso = g.revisao.situacao === 'suspenso';
  const passoAberto = est.proximo.tipo === 'bloqueio' && aberto ? g.passos.find((x) => x.id === aberto) : undefined;
  // Durante um bloqueio, a pessoa pode abrir a etapa que falta e responder de novo.
  const p = passoAberto ? { tipo: 'passo' as const, passo: passoAberto } : est.proximo;
  const naoSeis = c.eventos.slice(-3).filter((e) => e.tipo === 'resposta' && e.respostaId === 'nao_sei').length;

  const contar = async (t: string) => {
    let fatosIa: Fatos = {};
    let perigo: string | null = null;
    if (ponte) { setLendo(true); try { const r = await ponte.interpretar([g], t, g, est.fatos); fatosIa = r.fatosAceitos; perigo = r.perigo; } catch { /* a leitura local abaixo continua valendo */ } setLendo(false); }
    const n = juntarFatos(c, 'relato', { ...extrairFatos(g, t), ...fatosIa }, t);
    salvarCaso({ ...n, emergencia: n.emergencia ?? perigo });
  };
  const dar = (passo: Passo, r: string, texto?: string) => { setAjuda(null); setAberto(null); salvarCaso(responder(c, passo.id, r, texto)); };

  return (
    <div className="pagina atender">
      <button className="equip" onClick={() => setJanela('equipamento')}>{eq ? <>Atendendo: <b>{eq.apelido}</b></> : 'Qual computador é este? Toque para escolher'}<Icone n="lapis" t={16} /></button>
      {g.revisao.situacao === 'pendente' && <p className="dica">Este guia passou por revisão automática, mas ainda não foi testado por uma pessoa. Redobre a atenção nos passos de risco.</p>}
      {suspenso ? <div className="alerta"><h2>Guia suspenso por segurança</h2><p>{g.revisao.observacoes}</p><p>Os passos ficam ocultos até a revisão. O que você registrou continua salvo.</p></div> : <>
        <Sabemos c={c} g={g} est={est} abrir={() => setJanela('historico')} />
        {g.hipoteses.length > 0 && p.tipo !== 'desfecho' && <Hipoteses est={est} />}
        {g.tipo === 'tarefa' && <Fases g={g} est={est} />}
        {est.desconsiderados.length > 0 && <p className="dica">{est.desconsiderados.length === 1 ? 'Uma resposta antiga não vale mais' : `${est.desconsiderados.length} respostas antigas não valem mais`}, porque você mudou algo depois.</p>}

        {p.tipo === 'passo' && <CartaoPasso key={p.passo.id + c.eventos.length} g={g} passo={p.passo} est={est} eq={eq} nivel={ajustes.nivel} mudarNivel={(n) => mudarAjustes({ nivel: n })}
          responder={(r, t) => dar(p.passo, r, t)} ajuda={(tipo) => setAjuda({ passo: p.passo, tipo })} foto={() => arq.current!.click()} />}
        {p.tipo === 'bloqueio' && <Bloqueio g={g} passo={p.passo} faltas={p.faltas} est={est} abrir={setAberto} />}
        {p.tipo === 'desfecho' && <Fim g={g} est={est} c={c} salvar={salvarCaso} resumo={() => setJanela('resumo')} seguinte={guia(p.desfecho.seguirPara ?? null)} />}
        {p.tipo === 'sem_evidencia' && <section className="passo"><h2>As evidências não bastam para concluir</h2><p>Os testes seguros deste guia acabaram sem provar uma causa. Nenhuma peça deve ser condenada ou comprada com o que temos.</p><p>Você pode rever uma resposta “Não sei”, pesquisar o modelo na internet ou levar o resumo a um técnico.</p>
          <button className="principal cheio" onClick={() => setJanela('historico')}>Rever respostas</button><button className="secundario cheio" onClick={() => setJanela('resumo')}>Ver resumo</button></section>}
        {naoSeis === 3 && p.tipo === 'passo' && <p className="dica">Foram três “Não sei” seguidos. Tudo bem parar: mande uma foto, chame o dono do computador ou abra o resumo para mostrar a alguém.</p>}
      </>}

      <section className="mesa">
        <Entrada compacta rotulo={lendo ? 'Lendo…' : 'Contar mais alguma coisa'} exemplo="Ex.: já troquei o cabo e não mudou" acao="Incluir" enviar={(t) => void contar(t)} fotos={setFotos} />
        <div className="ferramentas">
          <button onClick={() => setJanela('historico')}>Respostas</button>
          <button onClick={() => setJanela('ficha')}>Ficha</button>
          <button onClick={() => setJanela('pesquisa')}>Pesquisar</button>
          <button onClick={() => setJanela('resumo')}>Resumo</button>
          <button onClick={() => setJanela('apagar')}>Apagar</button>
        </div>
      </section>
      <input ref={arq} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files?.length) setFotos([...e.target.files].slice(0, 4)); e.target.value = ''; }} />

      {fotos && <FluxoFotos arquivos={fotos} caso={c} guia={g} estado={est} salvar={salvarCaso} fechar={() => setFotos(null)} />}
      {ajuda && <Dialogo titulo={ajuda.tipo === 'nao_sei' ? 'Sem problema' : 'Sem essa ferramenta'} fechar={() => setAjuda(null)}><p>{ajuda.tipo === 'nao_sei' ? ajuda.passo.naoSei : ajuda.passo.semFerramenta}</p><button className="principal cheio" onClick={() => setAjuda(null)}>Voltar e tentar</button><button className="secundario cheio" onClick={() => dar(ajuda.passo, ajuda.tipo)}>Seguir sem isso</button></Dialogo>}
      {janela === 'historico' && <Historico c={c} g={g} est={est} salvar={salvarCaso} fechar={() => setJanela(null)} />}
      {janela === 'pesquisa' && <Pesquisa c={c} g={g} salvar={salvarCaso} fechar={() => setJanela(null)} />}
      {janela === 'resumo' && <Resumo c={c} g={g} eq={eq} salvar={salvarCaso} fechar={() => setJanela(null)} />}
      {janela === 'ficha' && <Ficha c={c} salvar={salvarCaso} fechar={() => setJanela(null)} />}
      {janela === 'equipamento' && <Dialogo titulo="Qual computador é este?" fechar={() => setJanela(null)}><p>A configuração cadastrada só aparece como lembrete. O app nunca supõe que este computador é o seu.</p>
        <div className="respostas">{equipamentos.map((e) => <button key={e.id} aria-pressed={e.id === c.equipamentoId} onClick={() => { salvarCaso({ ...c, equipamentoId: e.id, sistema: c.sistema || e.config.sistema || '' }); setJanela(null); }}>{e.apelido}<small>{e.dono === 'meu' ? 'meu' : 'de outra pessoa'}</small></button>)}
          <button onClick={() => { salvarCaso({ ...c, equipamentoId: null }); setJanela(null); }}>Outro, sem cadastro</button></div>
        <button className="link" onClick={() => ir('equipamentos')}>Cadastrar um equipamento</button></Dialogo>}
      {janela === 'apagar' && <Dialogo titulo="Apagar este atendimento?" fechar={() => setJanela(null)}><p>As respostas, o resumo e as fotos guardadas deste caso serão apagados deste aparelho. Não há como desfazer.</p><button className="perigo cheio" onClick={() => { c.anexos.forEach((a) => fotosDaSessao.delete(a.id)); ir(''); apagarCaso(c.id); }}>Apagar tudo deste caso</button><button className="secundario cheio" onClick={() => setJanela(null)}>Manter</button></Dialogo>}
    </div>
  );
}

function Sabemos({ c, g, est, abrir }: { c: Atendimento; g: Guia; est: Estado; abrir: () => void }) {
  const itens = oQueSabemos(g, est, c.eventos);
  if (!itens.length) return null;
  return <section className="sabemos"><h2>O que sabemos</h2><ul>{itens.slice(-3).map((i) => <li key={i.chave}><span>{i.rotulo}:</span> <b>{i.valor}</b>{i.origem !== 'teste ou resposta' && <small> ({i.origem})</small>}</li>)}</ul><button className="link" onClick={abrir}>{itens.length > 3 ? `Ver tudo (${itens.length}) e corrigir` : 'Corrigir'}</button></section>;
}
function Hipoteses({ est }: { est: Estado }) {
  return <section className="podeser"><h2>O que pode ser</h2>{principais(est).map((h) => <details key={h.id}><summary><b>{h.titulo}</b><small className={h.situacao}>{NOMES_SITUACAO[h.situacao]}</small></summary>
    {h.aFavor.length > 0 && <><h4>A favor</h4><ul>{h.aFavor.map((t) => <li key={t}>{t}</li>)}</ul></>}{h.contra.length > 0 && <><h4>Contra</h4><ul>{h.contra.map((t) => <li key={t}>{t}</li>)}</ul></>}{!h.aFavor.length && !h.contra.length && <p>Ainda sem evidência. O próximo passo ajuda a separar.</p>}</details>)}</section>;
}
function Fases({ g, est }: { g: Guia; est: Estado }) {
  const fases = [...new Set(g.passos.map((p) => p.fase).filter((f): f is string => Boolean(f)))];
  const px = est.proximo.tipo === 'passo' || est.proximo.tipo === 'bloqueio' ? est.proximo.passo.fase : null;
  return <ol className="fases" aria-label="Etapas da tarefa">{fases.map((f) => { const ps = g.passos.filter((p) => p.fase === f); const n = ps.filter((p) => est.respondidos.includes(p.id)).length; return <li key={f} aria-current={f === px ? 'step' : undefined} className={f !== px && n > 0 ? 'feita' : undefined}>{f}</li>; })}</ol>;
}

function CartaoPasso({ g, passo, est, eq, nivel, mudarNivel, responder: dar, ajuda, foto }: { g: Guia; passo: Passo; est: Estado; eq: Equipamento | null; nivel: 'rapido' | 'entender'; mudarNivel: (n: 'rapido' | 'entender') => void; responder: (r: string, t?: string) => void; ajuda: (t: 'nao_sei' | 'sem_ferramenta') => void; foto: () => void }) {
  const t = (s: string) => preencher(g, s, est.fatos);
  const [livre, setLivre] = useState('');
  const [ciente, setCiente] = useState(false);
  const topo = useRef<HTMLElement>(null);
  // Depois de uma resposta, a etapa nova sobe para perto do polegar.
  useEffect(() => { if (est.respondidos.length) topo.current?.scrollIntoView({ block: 'start' }); }, []);
  const lembrete = lembreteEquipamento(eq, passo.id);
  const trava = Boolean(passo.irreversivel) && !ciente;
  return (
    <section className="passo" aria-live="polite" ref={topo}>
      <div className="alternar" role="group" aria-label="Nível da explicação"><button aria-pressed={nivel === 'rapido'} onClick={() => mudarNivel('rapido')}>Atendimento rápido</button><button aria-pressed={nivel === 'entender'} onClick={() => mudarNivel('entender')}>Quero entender</button></div>
      <small>{{ pergunta: 'Próximo passo: pergunta', teste: 'Próximo passo: teste', acao: 'Próximo passo: ação', verificacao: 'Conferência' }[passo.tipo]}{passo.risco !== 'baixo' && <b className={`risco ${passo.risco}`}>Risco {passo.risco === 'medio' ? 'médio' : 'alto'}</b>}</small>
      <h2>{t(passo.titulo)}</h2>
      {passo.irreversivel && <div className="alerta"><h3>Esta ação não tem volta</h3><p>{passo.impacto}</p><p><b>Se der errado:</b> {passo.recuperacao}</p><p><b>Alvo:</b> {est.fatos.disco_alvo ?? 'confira antes de continuar'}</p><label className="opcao"><input type="checkbox" checked={ciente} onChange={(e) => setCiente(e.target.checked)} />Conferi a cópia e o alvo. Quero ver a orientação.</label></div>}
      {!trava && <>
        <p className="instrucao">{t(passo.instrucao)}</p>
        {passo.observar && <p><b>Observe:</b> {t(passo.observar)}</p>}
        {passo.alerta && <p className="alerta">{passo.alerta}</p>}
        {lembrete && <p className="dica">{lembrete}</p>}
        {passo.comando && <Comando k={passo.comando} />}
        {podeFalar() && <button className="link" onClick={() => falar(`${t(passo.titulo)}. ${t(passo.instrucao)} ${passo.alerta ?? ''}`)}><Icone n="som" t={18} />Ouvir</button>}
        <details className="porque" open={nivel === 'entender'}><summary>Por que testar</summary><p>{t(passo.porque)}</p>
          {nivel === 'entender' && <><h3>O conceito</h3><p>{passo.entender.conceito}</p><h3>O que dá para descartar</h3><p>{passo.entender.descarta}</p><h3>Erro comum</h3><p>{passo.entender.erroComum}</p></>}
        </details>
        <h3>Resultado</h3>
        {passo.campoLivre && <form className="livre" onSubmit={(e) => { e.preventDefault(); if (livre.trim()) dar('texto', livre); }}><label>{passo.campoLivre.rotulo}<input value={livre} onChange={(e) => setLivre(e.target.value)} placeholder={`Ex.: ${passo.campoLivre.exemplo}`} autoCapitalize="characters" /></label>{codigosAmbiguos(livre).length > 0 && <p className="dica">Confira O e 0, I e 1, B e 8 antes de confirmar.</p>}<button className="principal" disabled={!livre.trim()}>Confirmar</button></form>}
        <div className="respostas">{passo.respostas.map((r) => <button key={r.id} onClick={() => dar(r.id)}>{r.rotulo}</button>)}</div>
      </>}
      <div className="gerais"><button onClick={() => ajuda('nao_sei')}>Não sei</button>{passo.semFerramenta && <button onClick={() => ajuda('sem_ferramenta')}>Não tenho essa ferramenta</button>}<button onClick={foto}>Enviar foto</button></div>
      {passo.foto && <p className="dica"><b>Foto que ajuda:</b> {passo.foto}</p>}
      <Fontes l={g.fontes.filter((f) => passo.fontes.includes(f.id))} />
    </section>
  );
}
function Comando({ k }: { k: NonNullable<Passo['comando']> }) {
  return <div className="comando"><pre>{k.texto}</pre><dl><dt>Sistema</dt><dd>{k.sistema}</dd><dt>Para que serve</dt><dd>{k.finalidade}</dd><dt>Permissão</dt><dd>{k.privilegio}</dd><dt>Efeito</dt><dd>{k.efeito}</dd><dt>Resultado esperado</dt><dd>{k.esperado}</dd><dt>Como desfazer</dt><dd>{k.desfazer}</dd></dl></div>;
}
export function Fontes({ l }: { l: Fonte[] }) {
  if (!l.length) return null;
  return <details className="fontes"><summary>Fontes deste passo ({l.length})</summary><ul>{l.map((f) => <li key={f.id}><a href={f.url} target="_blank" rel="noopener noreferrer">{f.titulo}</a><small>{f.responsavel}. Vale para: {f.aplicaA}. {f.publicadoEm ? `Publicado em ${dataBr(f.publicadoEm)}. ` : 'Data de publicação não informada. '}Consultado em {dataBr(f.consultadoEm)}.</small></li>)}</ul></details>;
}

function Bloqueio({ g, passo, faltas, est, abrir }: { g: Guia; passo: Passo; faltas: { falta: string; passo: string }[]; est: Estado; abrir: (id: string) => void }) {
  const resolver = (id: string) => { const alvo = passoQueResolve(g, id, est.fatos); if (alvo) abrir(alvo.id); };
  return <section className="passo bloqueio"><small><Icone n="cadeado" t={18} />Etapa bloqueada</small><h2>{preencher(g, passo.titulo, est.fatos)}</h2><p>Esta etapa {passo.irreversivel ? 'pode apagar dados e ' : ''}só abre quando tudo abaixo estiver resolvido. Nada foi alterado até aqui.</p>
    <ul>{faltas.map((f, i) => <li key={i}><p>{f.falta}</p><button className="secundario" onClick={() => resolver(f.passo)}>Resolver isto</button></li>)}</ul></section>;
}

function Fim({ g, est, c, salvar, resumo, seguinte }: { g: Guia; est: Estado; c: Atendimento; salvar: (c: Atendimento) => void; resumo: () => void; seguinte: Guia | null }) {
  if (est.proximo.tipo !== 'desfecho') return null;
  const d = est.proximo.desfecho;
  const bom = d.situacao === 'confirmada' || d.situacao === 'concluida' || d.situacao === 'resolvido_incerto' || est.fatos.verificacao_final === 'ok';
  return <section className={bom ? 'passo fim bom' : 'passo fim'}><small>{NOMES_DESFECHO[d.situacao]}</small><h2>{d.titulo}</h2><p>{preencher(g, d.texto, est.fatos)}</p>
    {d.pendencias && d.pendencias.length > 0 && <><h3>Ainda falta</h3><ul>{d.pendencias.map((x) => <li key={x}>{x}</li>)}</ul></>}
    <h3>Para explicar ao dono</h3><p>{d.paraDono}</p>
    {seguinte && <button className="principal cheio" onClick={() => salvar(escolherGuia(c, seguinte))}>Continuar em “{seguinte.titulo}”</button>}
    <button className={seguinte ? 'secundario cheio' : 'principal cheio'} onClick={resumo}>Ver e editar o resumo</button>
    {!c.encerradoEm && !seguinte && <button className="secundario cheio" onClick={() => { salvar({ ...c, encerradoEm: new Date().toISOString() }); ir('historico'); }}>Encerrar atendimento</button>}</section>;
}

function Historico({ c, g, est, salvar, fechar }: { c: Atendimento; g: Guia; est: Estado; salvar: (c: Atendimento) => void; fechar: () => void }) {
  const [ed, setEd] = useState<Evento | null>(null);
  const [txt, setTxt] = useState('');
  return <Dialogo titulo="Respostas e evidências" fechar={fechar}><p>Ao corrigir, o caminho é refeito a partir dali.</p>
    <ol className="eventos">{c.eventos.map((e) => {
      const p = e.tipo === 'resposta' ? g.passos.find((x) => x.id === e.passoId) : null;
      const fora = est.desconsiderados.includes(e.id);
      return <li key={e.id} className={fora ? 'fora' : undefined}>
        <small>{dataBr(e.em)}{e.corrigido?.length ? ' · corrigido' : ''}{fora ? ' · não vale mais' : ''}</small>
        {e.tipo === 'resposta' ? <p>{preencher(g, p?.titulo ?? e.passoId, est.fatos)}: <b>{respostaTexto(g, e)}</b></p> : <p>{{ relato: 'Você contou', foto: 'Foto', manual: 'Anotação' }[e.origem]}: <b>{e.evidencia || 'sem texto'}</b></p>}
        {ed?.id === e.id ? (e.tipo === 'resposta' && p?.respostas.length ? <div className="respostas">{p.respostas.map((r) => <button key={r.id} aria-pressed={r.id === e.respostaId} onClick={() => { salvar(corrigirResposta(c, e.id, r.id)); setEd(null); }}>{r.rotulo}</button>)}</div>
          : <form className="livre" onSubmit={(x) => { x.preventDefault(); salvar(e.tipo === 'resposta' ? corrigirResposta(c, e.id, 'texto', txt) : corrigirRelato(c, g, e.id, txt)); setEd(null); }}><label>Texto certo<textarea rows={3} value={txt} onChange={(x) => setTxt(x.target.value)} /></label><button className="principal" disabled={!txt.trim()}>Salvar correção</button></form>)
          : <div className="linha">{!(e.tipo === 'fatos' && e.origem === 'foto') && <button className="link" onClick={() => { setEd(e); setTxt(e.tipo === 'resposta' ? e.texto ?? '' : e.evidencia); }}>Corrigir</button>}<button className="link" onClick={() => salvar(refazer(c, e.id))}>Remover</button></div>}
      </li>;
    })}</ol>
    {c.leituras.length > 0 && <><h3>Leituras de fotos</h3>{c.leituras.map((l, i) => <details key={i}><summary>{dataBr(l.em)}: {l.leitura.qualidade === 'insuficiente' ? 'foto insuficiente' : `${l.leitura.visivel.length} observações`}</summary><ul>{l.leitura.visivel.map((v, k) => <li key={k}>{v.texto} <small>({v.regiao})</small></li>)}</ul></details>)}</>}
    {c.anexos.some((a) => a.dados) && <><h3>Fotos guardadas</h3><div className="miniaturas">{c.anexos.filter((a) => a.dados).map((a) => <figure key={a.id}><img src={a.dados} alt={a.nome} /><figcaption>{a.nome}<button className="link" onClick={() => salvar({ ...c, anexos: c.anexos.filter((x) => x.id !== a.id) })}>Apagar</button></figcaption></figure>)}</div></>}
  </Dialogo>;
}

function Pesquisa({ c, g, salvar, fechar }: { c: Atendimento; g: Guia | null; salvar: (c: Atendimento) => void; fechar: () => void }) {
  const { ponte } = useLoja();
  const [x, setX] = useState(() => contextoPesquisa(c, g));
  const [per, setPer] = useState('');
  const [estado, setEstado] = useState<'pronto' | 'buscando' | string>('pronto');
  const campo = (k: 'sistema' | 'modelo' | 'codigo', r: string, ex: string) => <label>{r}<input value={x[k]} placeholder={ex} onChange={(e) => setX({ ...x, [k]: e.target.value })} /></label>;
  const buscar = async () => { setEstado('buscando'); try { const r = await ponte!.pesquisar(per, x); salvar({ ...c, pesquisas: [{ em: new Date().toISOString(), termo: [per, x.modelo, x.codigo].filter(Boolean).join(' · '), resposta: r }, ...c.pesquisas] }); setEstado('pronto'); } catch (e) { setEstado((e as Error).message); } };
  return <Dialogo titulo="Pesquisar na internet" fechar={fechar}>
    {!ponte ? <p>A pesquisa precisa de internet e da IA configurada no servidor. Enquanto isso, use os guias baixados e anote modelo e código para pesquisar depois.</p> : <form className="livre" onSubmit={(e) => { e.preventDefault(); void buscar(); }}>
      <label>O que você quer saber?<textarea rows={2} value={per} onChange={(e) => setPer(e.target.value)} placeholder="Ex.: o que significa a luz DRAM acesa" /></label>
      {campo('modelo', 'Modelo da peça ou do computador', 'Ex.: B660M DS3H')}{campo('codigo', 'Código de erro', 'Ex.: 0x0000007B')}{campo('sistema', 'Sistema e versão', 'Ex.: Windows 11 24H2')}
      <p className="dica">Só estes campos são enviados, para {ponte.destino}. Dados pessoais são ocultados.</p>
      <button className="principal cheio" disabled={!per.trim() || estado === 'buscando'}>{estado === 'buscando' ? 'Pesquisando…' : 'Pesquisar'}</button>
      {estado !== 'pronto' && estado !== 'buscando' && <p className="erro" role="alert">{estado}</p>}</form>}
    {c.pesquisas.map((q) => <article key={q.em} className="achado"><small>{dataBr(q.em)} · {q.termo}</small>{q.resposta.texto.split('\n').filter(Boolean).map((l, i) => <p key={i}>{l}</p>)}
      {q.resposta.semFonte ? <p className="alerta">Nenhuma fonte foi citada. Trate como não verificado e não faça nada arriscado com base nisto.</p> : <ul>{q.resposta.links.map((l) => <li key={l.url}><a href={l.url} target="_blank" rel="noopener noreferrer">{l.titulo}</a><small>{l.responsavel} · {l.tipo === 'oficial' ? 'fonte oficial' : 'pista a confirmar'} · {l.data ? `publicação: ${l.data}` : 'sem data de publicação'} · consultado em {dataBr(l.consultadoEm)}</small></li>)}</ul>}</article>)}
  </Dialogo>;
}

function Resumo({ c, g, eq, salvar, fechar }: { c: Atendimento; g: Guia | null; eq: Equipamento | null; salvar: (c: Atendimento) => void; fechar: () => void }) {
  const [t, setT] = useState(c.resumoEditado ?? gerarResumo(c, g, eq));
  const [msg, setMsg] = useState('');
  return <Dialogo titulo="Resumo do atendimento" fechar={() => { if (t !== gerarResumo(c, g, eq)) salvar({ ...c, resumoEditado: t }); fechar(); }}>
    <label className="resumo">Edite o que quiser antes de copiar<textarea rows={18} value={t} onChange={(e) => setT(e.target.value)} /></label>
    <button className="principal cheio" onClick={() => navigator.clipboard.writeText(t).then(() => setMsg('Copiado.'), () => setMsg('Não deu para copiar. Selecione o texto e copie.'))}>Copiar resumo</button>
    <button className="secundario cheio" onClick={() => setT(gerarResumo(c, g, eq))}>Gerar de novo a partir do caso</button><p role="status">{msg}</p></Dialogo>;
}

function Ficha({ c, salvar, fechar }: { c: Atendimento; salvar: (c: Atendimento) => void; fechar: () => void }) {
  const [f, setF] = useState({ sistema: c.sistema, ultimaVezOk: c.ultimaVezOk, mudancas: c.mudancas, anotacoes: c.anotacoes });
  const campo = (k: keyof typeof f, r: string, ex: string, l = 1) => <label>{r}<textarea rows={l} value={f[k]} placeholder={ex} onChange={(e) => setF({ ...f, [k]: e.target.value })} /></label>;
  return <Dialogo titulo="Ficha do atendimento" fechar={fechar}><form className="livre" onSubmit={(e) => { e.preventDefault(); salvar({ ...c, ...f, resumoEditado: null }); fechar(); }}>
    {campo('sistema', 'Sistema e versão', 'Ex.: Windows 11 24H2')}{campo('ultimaVezOk', 'Última vez em que funcionou', 'Ex.: ontem à noite')}{campo('mudancas', 'O que mudou antes da falha', 'Ex.: troquei a mesa de lugar', 2)}{campo('anotacoes', 'Anotações', 'Não escreva senhas nem chaves', 4)}<button className="principal cheio">Salvar ficha</button></form></Dialogo>;
}
