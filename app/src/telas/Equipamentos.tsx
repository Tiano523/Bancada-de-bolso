import { useState } from 'react';
import { novoId } from '../../../compartilhado/casos';
import type { Equipamento } from '../../../compartilhado/tipos';
import { Topo } from '../componentes/Topo';
import { useLoja } from '../nucleo/loja';

const CAMPOS: [keyof Equipamento['config'], string, string][] = [['sistema', 'Sistema e versão', 'Ex.: Windows 11 24H2'], ['cpu', 'Processador', 'Ex.: Intel Core i3-12100F'], ['gpu', 'Placa de vídeo', 'Ex.: Radeon RX 580 2048 SP'], ['placaMae', 'Placa-mãe e revisão', 'Ex.: H610M rev. 1.0'], ['memoria', 'Memória', 'Ex.: 2x 8 GB DDR4'], ['discos', 'Discos (modelo e tamanho)', 'Ex.: Kingston A400 480 GB'], ['telas', 'Monitores', 'Ex.: dois, 24 polegadas'], ['notas', 'Observações', 'Não escreva senhas nem número de série']];

export function TelaEquipamentos() {
  const { equipamentos, salvarEquip, apagarEquip } = useLoja();
  const [e, setE] = useState<Equipamento | null>(null);
  if (e) return <><Topo titulo={e.apelido || 'Novo equipamento'} volta="mais" /><form className="pagina livre" onSubmit={(x) => { x.preventDefault(); salvarEquip({ ...e, apelido: e.apelido.trim() }); setE(null); }}>
    <label>Apelido<input required value={e.apelido} placeholder="Ex.: PC da bancada, Notebook da tia" onChange={(x) => setE({ ...e, apelido: x.target.value })} /></label>
    <label>De quem é<select value={e.dono} onChange={(x) => setE({ ...e, dono: x.target.value as Equipamento['dono'] })}><option value="meu">Meu</option><option value="outra_pessoa">De outra pessoa</option></select></label>
    <label>Tipo<select value={e.tipo} onChange={(x) => setE({ ...e, tipo: x.target.value as Equipamento['tipo'] })}><option value="desktop">Computador de mesa</option><option value="notebook">Notebook</option><option value="outro">Outro</option></select></label>
    <p>O resto é opcional. Preencha só o que você conferiu.</p>
    {CAMPOS.map(([k, r, ex]) => <label key={k}>{r}<input value={e.config[k] ?? ''} placeholder={ex} onChange={(x) => setE({ ...e, config: { ...e.config, [k]: x.target.value } })} /></label>)}
    <button className="principal cheio">Salvar</button><button type="button" className="secundario cheio" onClick={() => setE(null)}>Cancelar</button>
    {equipamentos.some((x) => x.id === e.id) && <button type="button" className="link" onClick={() => { apagarEquip(e.id); setE(null); }}>Apagar este equipamento</button>}</form></>;
  return <><Topo titulo="Equipamentos" volta="mais" /><div className="pagina">
    <p>Cadastre os computadores que você atende. Em cada caso, o app pergunta qual está na bancada.</p>
    <div className="lista">{equipamentos.map((x) => <button key={x.id} className="cartao" onClick={() => setE(x)}><b>{x.apelido}</b><span>{[x.config.cpu, x.config.gpu, x.config.sistema].filter(Boolean).join(' · ') || 'Sem configuração cadastrada'}</span><small>{x.dono === 'meu' ? 'Meu' : 'De outra pessoa'}</small></button>)}</div>
    <button className="principal cheio" onClick={() => setE({ id: novoId(), apelido: '', dono: 'meu', tipo: 'desktop', config: {} })}>Cadastrar equipamento</button></div></>;
}
