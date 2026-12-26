import { useLayoutEffect } from 'react';
import { conversaAtual, useLoja, useRota } from './nucleo/loja';
import { TelaAcervo } from './telas/Acervo';
import { TelaAtualizacao } from './telas/Atualizacao';
import { TelaCaso } from './telas/Caso';
import { TelaConta } from './telas/Conta';
import { TelaConversa } from './telas/Conversa';
import { TelaEquipamentos } from './telas/Equipamentos';
import { TelaGuia, TelaGuias } from './telas/Guias';
import { TelaHistorico } from './telas/Historico';
import { TelaMenu } from './telas/Menu';
import { TelaCasoTreino, TelaTreinar } from './telas/Treinar';

/** A conversa com o Faro é a tela inicial. O resto fica no menu. */
export function App() {
  const rota = useRota();
  const { pronto, aviso, setAviso } = useLoja();
  useLayoutEffect(() => { void scrollTo(0, 0); }, [rota]);
  if (!pronto) return <p className="espera">Abrindo o FaroPC</p>;
  const [nome, ...resto] = rota.split('-');
  const id = resto.join('-');
  const TELAS: Record<string, () => React.ReactNode> = {
    menu: () => <TelaMenu />, conta: () => <TelaConta />, guias: () => <TelaGuias />, historico: () => <TelaHistorico />, treinar: () => <TelaTreinar />, equipamentos: () => <TelaEquipamentos />, acervo: () => <TelaAcervo />, atualizacao: () => <TelaAtualizacao />,
    caso: () => <TelaCaso key={id} id={id} />, guia: () => <TelaGuia key={id} id={id} />, simulado: () => <TelaCasoTreino key={id} n={Number(id)} />,
  };
  const conversa = nome === 'conversa' ? id : conversaAtual.garantir();
  return (
    <>
      {aviso && <div className="faixa" role="alert">{aviso}<button onClick={() => setAviso(null)}>Fechar</button></div>}
      <main>{TELAS[nome!]?.() ?? <TelaConversa key={conversa} id={conversa} />}</main>
    </>
  );
}
