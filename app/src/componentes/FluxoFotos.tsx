import { useState } from 'react';
import { contradicoes, filtrarFatos, rotuloValor, type Estado } from '../../../compartilhado/motor';
import { juntarFatos, novoId } from '../../../compartilhado/casos';
import { codigosAmbiguos } from '../../../compartilhado/texto';
import type { Anexo, Atendimento, Fatos, Guia, LeituraFoto } from '../../../compartilhado/tipos';
import { fotosDaSessao, useLoja } from '../nucleo/loja';
import type { Momento } from '../nucleo/ponte';
import { Dialogo } from './Dialogo';
import { EditorFoto } from './EditorFoto';

const dataUrl = (b: Blob) => new Promise<string>((ok) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.readAsDataURL(b); });
type Etapa = { t: 'editar'; i: number } | { t: 'revisar' } | { t: 'lendo' } | { t: 'resultado'; l: LeituraFoto } | { t: 'manual'; motivo: string };

export function FluxoFotos({ arquivos, caso, guia, estado, salvar, fechar }: { arquivos: File[]; caso: Atendimento; guia: Guia; estado: Estado; salvar: (c: Atendimento) => void; fechar: () => void }) {
  const { ponte } = useLoja();
  const [etapa, setEtapa] = useState<Etapa>({ t: 'editar', i: 0 });
  const [fotos, setFotos] = useState<Blob[]>([]);
  const [momento, setMomento] = useState<Momento>(caso.anexos.length ? 'indefinido' : 'antes');
  const [guardar, setGuardar] = useState(false);
  const [recusados, setRecusados] = useState<Set<string>>(new Set());
  const [conflito, setConflito] = useState<'atual' | 'antiga' | 'outro' | null>(null);
  const [nota, setNota] = useState('');
  const [ids] = useState(() => arquivos.map(() => novoId()));

  const anteriores = momento === 'depois' ? caso.anexos.filter((a) => fotosDaSessao.has(a.id)).slice(-1) : [];
  const anexar = async (c: Atendimento): Promise<Atendimento> => {
    const novos: Anexo[] = await Promise.all(fotos.map(async (f, i) => { fotosDaSessao.set(ids[i]!, f); return { id: ids[i]!, nome: `Foto ${c.anexos.length + i + 1}`, momento, em: new Date().toISOString(), ...(guardar ? { dados: await dataUrl(f) } : {}) }; }));
    return { ...c, anexos: [...c.anexos, ...novos] };
  };
  const analisar = async () => {
    setEtapa({ t: 'lendo' });
    try {
      const l = await ponte!.lerFotos([...anteriores.map((a) => fotosDaSessao.get(a.id)!), ...fotos], guia, estado.fatos, momento);
      setEtapa({ t: 'resultado', l });
    } catch (e) { setEtapa({ t: 'manual', motivo: (e as Error).message }); }
  };
  const nomeFoto = (n: number) => (n <= anteriores.length ? 'foto anterior' : `foto ${caso.anexos.length + n - anteriores.length}`);

  if (etapa.t === 'editar') return (
    <Dialogo titulo="Revisar foto" fechar={fechar}>
      <EditorFoto arquivo={arquivos[etapa.i]!} indice={etapa.i + 1} total={arquivos.length} cancelar={fechar}
        pronto={(b) => { setFotos((f) => [...f, b]); setEtapa(etapa.i + 1 < arquivos.length ? { t: 'editar', i: etapa.i + 1 } : { t: 'revisar' }); }} />
    </Dialogo>
  );

  if (etapa.t === 'revisar') return (
    <Dialogo titulo="Antes de enviar" fechar={fechar}>
      <div className="miniaturas">{fotos.map((f, i) => <img key={i} src={URL.createObjectURL(f)} alt={`Foto ${i + 1} revisada`} />)}</div>
      <fieldset><legend>Esta foto foi tirada</legend>
        {([['antes', 'Antes do teste'], ['depois', 'Depois do teste'], ['indefinido', 'Tanto faz']] as const).map(([v, r]) => <label key={v} className="opcao"><input type="radio" name="momento" checked={momento === v} onChange={() => setMomento(v)} />{r}</label>)}
      </fieldset>
      <label className="opcao"><input type="checkbox" checked={guardar} onChange={(e) => setGuardar(e.target.checked)} />Guardar a foto neste aparelho, junto do caso</label>
      {ponte ? <>
        <p className="dica">Ao analisar, {fotos.length > 1 ? 'as fotos vão' : 'a foto vai'} para {ponte.destino}. Sem marcar a opção acima, ela some do app quando você fechar.{anteriores.length > 0 && ' A foto anterior vai junto, para comparar.'}</p>
        <button className="principal cheio" onClick={() => void analisar()}>Enviar e analisar</button>
        <button className="secundario cheio" onClick={() => setEtapa({ t: 'manual', motivo: 'A foto fica só neste aparelho.' })}>Não enviar, vou anotar à mão</button>
      </> : <button className="principal cheio" onClick={() => setEtapa({ t: 'manual', motivo: 'A análise de fotos precisa da IA, que não está disponível agora. A foto não saiu do aparelho.' })}>Continuar sem análise</button>}
    </Dialogo>
  );

  if (etapa.t === 'lendo') return <Dialogo titulo="Analisando" fechar={fechar}><p role="status" className="espera">Lendo a imagem. Isso leva alguns segundos.</p></Dialogo>;

  if (etapa.t === 'manual') {
    const p = estado.proximo.tipo === 'passo' ? estado.proximo.passo : null;
    return (
      <Dialogo titulo="Anotar o que a foto mostra" fechar={fechar}>
        <p>{etapa.motivo}</p>
        {p && p.respostas.length > 0 && <><p>Olhe a foto e responda à etapa atual: <b>{p.titulo}</b>.</p>
          <div className="respostas">{p.respostas.map((r) => <button key={r.id} onClick={() => void anexar(caso).then((c) => { salvar(juntarFatos(c, 'manual', r.fatos, `Visto por você na foto: ${r.rotulo}`, ids)); fechar(); })}>{r.rotulo}</button>)}</div></>}
        <label>Outra observação<textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} /></label>
        <button className="secundario cheio" onClick={() => void anexar(caso).then((c) => { salvar({ ...c, anotacoes: [c.anotacoes, nota.trim()].filter(Boolean).join('\n') }); fechar(); })}>Salvar anotação</button>
      </Dialogo>
    );
  }

  const l = etapa.l;
  const aceitos: Fatos = filtrarFatos(guia, l.fatos.filter((f) => !recusados.has(f.chave)));
  const briga = contradicoes(estado, aceitos);
  const ambiguos = codigosAmbiguos(l.textos.map((t) => t.literal).join(' '));
  const aplicar = async () => {
    let c = { ...(await anexar(caso)), leituras: [...caso.leituras, { em: new Date().toISOString(), anexos: ids, leitura: l }] };
    if (l.perigo) c = { ...c, emergencia: l.perigo };
    const usa = briga.length === 0 || conflito === 'atual';
    if (usa && Object.keys(aceitos).length) c = juntarFatos(c, 'foto', aceitos, l.fatos.filter((f) => aceitos[f.chave]).map((f) => f.evidencia).join('; '), ids);
    if (!usa) c = { ...c, anotacoes: [c.anotacoes, conflito === 'antiga' ? 'Uma foto antiga mostrou uma situação diferente da atual.' : 'Uma foto era de outro equipamento e não foi usada.'].filter(Boolean).join('\n') };
    salvar(c); fechar();
  };
  return (
    <Dialogo titulo="O que a foto mostra" fechar={fechar}>
      {l.perigo && <p className="alerta">Parece haver sinal de perigo: {l.perigo}. Ao continuar, o app mostra o que fazer.</p>}
      {l.qualidade === 'insuficiente' ? <div className="bloco"><h3>Não dá para concluir com esta foto</h3><p>{l.pedirFoto ?? 'Tire outra com mais luz e sem tremer.'}</p><p>Nada foi registrado a partir dela.</p></div> : <>
        {l.visivel.length > 0 && <section><h3>Visível</h3><ul>{l.visivel.map((v, i) => <li key={i}>{v.texto} <small>({nomeFoto(v.foto)}, {v.regiao})</small></li>)}</ul></section>}
        {l.textos.length > 0 && <section><h3>Textos lidos</h3><ul>{l.textos.map((t, i) => <li key={i}><q>{t.literal}</q> <small>({nomeFoto(t.foto)}, {t.regiao})</small>{t.legibilidade !== 'legivel' && <b> {t.legibilidade === 'duvidoso' ? 'confira' : 'ilegível'}</b>}</li>)}</ul>
          {ambiguos.length > 0 && <p className="dica">Compare com a peça antes de pesquisar: {ambiguos.join(', ')}. O e 0, I e 1, B e 8 se confundem.</p>}</section>}
        {l.interpretacao.length > 0 && <section><h3>O que isso pode indicar</h3><ul>{l.interpretacao.map((t, i) => <li key={i}>{t}</li>)}</ul></section>}
        {l.comparacao && <section><h3>Antes e depois</h3><p>{l.comparacao}</p></section>}
        {l.pedirFoto && <p className="dica">Uma foto que ajudaria: {l.pedirFoto}</p>}
        {l.fatos.length > 0 && <fieldset><legend>Registrar no caso</legend>{l.fatos.map((f) => <label key={f.chave} className="opcao"><input type="checkbox" checked={!recusados.has(f.chave)} onChange={() => setRecusados((s) => { const n = new Set(s); if (!n.delete(f.chave)) n.add(f.chave); return n; })} /><span>{guia.fatos[f.chave]!.rotulo}: <b>{rotuloValor(guia, f.chave, f.valor)}</b><small> {f.evidencia}</small></span></label>)}</fieldset>}
        {briga.length > 0 && <fieldset className="alerta"><legend>A foto não combina com o que está registrado</legend>
          {briga.map((b) => <p key={b.chave}>{guia.fatos[b.chave]!.rotulo}: estava “{rotuloValor(guia, b.chave, b.antes)}”, e a foto mostra “{rotuloValor(guia, b.chave, b.novo)}”.</p>)}
          <p>Esta imagem é de agora e deste equipamento?</p>
          {([['atual', 'Sim, use a foto'], ['antiga', 'É uma foto antiga'], ['outro', 'É de outro equipamento']] as const).map(([v, r]) => <label key={v} className="opcao"><input type="radio" name="conflito" checked={conflito === v} onChange={() => setConflito(v)} />{r}</label>)}
        </fieldset>}
      </>}
      <button className="principal cheio" disabled={briga.length > 0 && !conflito} onClick={() => void aplicar()}>{l.qualidade === 'insuficiente' ? 'Entendi' : 'Confirmar e continuar'}</button>
    </Dialogo>
  );
}
