import { useLayoutEffect } from 'react';
import { Icone } from './componentes/Icone';
import { ir, useLoja, useRota } from './nucleo/loja';
import { TelaCaso } from './telas/Caso';
import { TelaGuia, TelaGuias } from './telas/Guias';
import { TelaHistorico } from './telas/Historico';
import { TelaInicio } from './telas/Inicio';
import { TelaAtualizacao } from './telas/Atualizacao';
import { TelaEquipamentos } from './telas/Equipamentos';
import { TelaMais } from './telas/Mais';
import { TelaCasoTreino, TelaTreinar } from './telas/Treinar';

const ABAS = [['', 'Início', 'inicio'], ['guias', 'Guias', 'guias'], ['historico', 'Histórico', 'historico'], ['mais', 'Mais', 'mais']] as const;

export function App() {
  const rota = useRota();
  const { pronto, aviso, setAviso } = useLoja();
  useLayoutEffect(() => { void scrollTo(0, 0); }, [rota]);
  if (!pronto) return <p className="espera">Abrindo a bancada…</p>;
  const [nome, ...resto] = rota.split('-');
  const id = resto.join('-');
  const tela = nome === 'caso' ? <TelaCaso key={id} id={id} /> : nome === 'guia' ? <TelaGuia key={id} id={id} /> : nome === 'simulado' ? <TelaCasoTreino key={id} n={Number(id)} />
    : rota === 'guias' ? <TelaGuias /> : rota === 'historico' ? <TelaHistorico /> : rota === 'treinar' ? <TelaTreinar /> : rota === 'mais' ? <TelaMais />
      : rota === 'equipamentos' ? <TelaEquipamentos /> : rota === 'atualizacao' ? <TelaAtualizacao /> : <TelaInicio />;
  const aba = nome === 'guia' ? 'guias' : ['equipamentos', 'atualizacao', 'mais'].includes(rota) ? 'mais' : rota;
  return (
    <>
      {aviso && <div className="faixa" role="alert">{aviso}<button onClick={() => setAviso(null)}>Fechar</button></div>}
      <main className={nome === 'caso' || nome === 'simulado' ? 'sem-abas' : undefined}>{tela}</main>
      {nome !== 'caso' && nome !== 'simulado' && <nav aria-label="Principal">{ABAS.map(([r, t, i]) => <button key={r} aria-current={aba === r ? 'page' : undefined} onClick={() => ir(r)}><Icone n={i} />{t}</button>)}</nav>}
    </>
  );
}
