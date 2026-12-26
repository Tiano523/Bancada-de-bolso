import { useMemo, useState } from 'react';
import { novoId } from '../../../compartilhado/casos';
import type { OpcaoTreino } from '../../../compartilhado/tipos';
import { Topo } from '../componentes/Topo';
import { dataBr, ir, useLoja, type Progresso } from '../nucleo/loja';
import { Fontes } from './Caso';

const NIVEL = { facil: 'Fácil', ambiguo: 'Ambíguo', perigoso: 'Exige cuidado' } as const;
const AVAL = { otima: 'Ótima escolha', util: 'Ajuda, mas havia algo melhor', desperdicio: 'Gasto sem necessidade', perigosa: 'Arriscado' } as const;

/** Assuntos com erro no treino mais recente de cada caso. */
export function aRevisar(l: Progresso[]): string[] {
  const ult = new Map<string, Progresso>();
  for (const p of [...l].sort((a, b) => a.em.localeCompare(b.em))) ult.set(p.casoId, p);
  return [...new Set([...ult.values()].filter((p) => !p.acertouRevisao || p.perigosas > 0 || p.desperdicios > 1).map((p) => p.assunto))];
}

export function TelaTreinar() {
  const { treinos, progresso } = useLoja();
  const rev = aRevisar(progresso);
  return <><Topo titulo="Treinar" volta="" /><div className="pagina"><p>São casos simulados. Você escolhe o próximo teste e vê o que aconteceria. A causa só aparece no fim.</p>
    {rev.length > 0 && <p className="dica"><b>Vale revisar:</b> {rev.join(', ')}.</p>}
    <div className="lista">{treinos.map((t, i) => { const f = progresso.filter((p) => p.casoId === t.id).sort((a, b) => b.em.localeCompare(a.em))[0]; return <button key={t.id} className="cartao" onClick={() => ir(`simulado-${i}`)}><b>{t.titulo}</b><span>“{t.relato}”</span><small>{NIVEL[t.nivel]} · {t.assunto}{f ? ` · feito em ${dataBr(f.em)}` : ''}</small></button>; })}</div>
    {progresso.length > 0 && <><h2>Meus estudos</h2><ul>{[...progresso].sort((a, b) => b.em.localeCompare(a.em)).slice(0, 10).map((p) => <li key={p.id}>{p.titulo}, {dataBr(p.em)}: {p.otimas} ótimas, {p.desperdicios} gastos evitáveis, {p.perigosas} arriscadas. Revisão: {p.acertouRevisao ? 'certa' : 'errada'}.</li>)}</ul></>}</div></>;
}

export function TelaCasoTreino({ n }: { n: number }) {
  const { treinos, salvarProgresso } = useLoja();
  const c = treinos[n];
  const [et, setEt] = useState(c?.inicio ?? '');
  const [feitas, setFeitas] = useState<{ etapa: string; o: OpcaoTreino }[]>([]);
  const [visto, setVisto] = useState<OpcaoTreino | null>(null);
  const [resp, setResp] = useState<number | null>(null);
  const conta = useMemo(() => (a: OpcaoTreino['avaliacao']) => feitas.filter((f) => f.o.avaliacao === a).length, [feitas]);
  if (!c) return <Topo titulo="Caso não encontrado" volta="treinar" />;
  const etapa = c.etapas.find((e) => e.id === et);
  const escolher = (o: OpcaoTreino) => { setFeitas((f) => [...f, { etapa: et, o }]); setVisto(o); };
  const seguir = () => { if (visto?.vaiPara) setEt(visto.vaiPara); setVisto(null); };
  const responder = (i: number) => { setResp(i); salvarProgresso({ id: novoId(), casoId: c.id, titulo: c.titulo, assunto: c.assunto, em: new Date().toISOString(), otimas: conta('otima'), uteis: conta('util'), desperdicios: conta('desperdicio'), perigosas: conta('perigosa'), acertouRevisao: c.revisao.opcoes[i]!.correta }); };
  return <><Topo titulo={c.titulo} volta="treinar"><b className="simulado">Simulado</b></Topo><div className="pagina">
    <div className="fala"><p>“{c.relato}”</p><small>{c.equipamento}</small></div>
    {et !== 'fim' && etapa && <section className="passo"><p className="instrucao">{etapa.situacao}</p>
      {!visto ? <><h3>O que você faz agora?</h3><div className="respostas">{etapa.opcoes.map((o) => { const ja = feitas.some((f) => f.etapa === et && f.o.id === o.id); return <button key={o.id} disabled={ja} onClick={() => escolher(o)}>{o.rotulo}</button>; })}</div></>
        : <div aria-live="polite"><h3 className={visto.avaliacao}>{AVAL[visto.avaliacao]}</h3><p><b>Você escolheu:</b> {visto.rotulo}</p><p><b>O que acontece:</b> {visto.consequencia}</p><p>{visto.comentario}</p><button className="principal cheio" onClick={seguir}>{visto.vaiPara ? 'Continuar' : 'Tentar outra opção'}</button></div>}</section>}
    {et === 'fim' && <section className="passo fim"><h2>O que era</h2><p className="instrucao">{c.causa}</p><p>{c.licao}</p>
      <h3>Sua avaliação</h3><ul><li><b>Raciocínio:</b> {conta('otima')} de {feitas.length} escolhas foram as que mais separavam hipóteses.</li><li><b>Segurança:</b> {conta('perigosa') ? `${conta('perigosa') === 1 ? '1 escolha arriscada' : `${conta('perigosa')} escolhas arriscadas`}. Releia o comentário antes de atender alguém.` : 'nenhuma escolha arriscada.'}</li><li><b>Economia:</b> {conta('desperdicio') ? `${conta('desperdicio') === 1 ? '1 gasto ou repetição' : `${conta('desperdicio')} gastos ou repetições`} que dava para evitar.` : 'nenhuma troca de peça ou repetição sem motivo.'}</li></ul>
      <h3>Pergunta de revisão</h3><p>{c.revisao.pergunta}</p><div className="respostas">{c.revisao.opcoes.map((o, i) => <button key={i} disabled={resp !== null} aria-pressed={resp === i} onClick={() => responder(i)}>{o.texto}</button>)}</div>
      {resp !== null && <div aria-live="polite"><h3 className={c.revisao.opcoes[resp]!.correta ? 'otima' : 'desperdicio'}>{c.revisao.opcoes[resp]!.correta ? 'Certo' : 'Ainda não'}</h3><p>{c.revisao.opcoes[resp]!.correcao}</p>{!c.revisao.opcoes[resp]!.correta && <p><b>Resposta certa:</b> {c.revisao.opcoes.find((o) => o.correta)!.texto}. {c.revisao.opcoes.find((o) => o.correta)!.correcao}</p>}<button className="principal cheio" onClick={() => ir('treinar')}>Ver outros casos</button></div>}
      <Fontes l={c.fontes} /></section>}</div></>;
}
