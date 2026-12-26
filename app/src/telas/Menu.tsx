import { Icone } from '../componentes/Icone';
import { Topo } from '../componentes/Topo';
import { ir, useLoja } from '../nucleo/loja';

const ITENS = [['historico', 'historico', 'Histórico', 'Conversas e casos anteriores'], ['guias', 'guias', 'Guias', 'Roteiros prontos, também sem internet'], ['equipamentos', 'pc', 'Equipamentos', 'Computadores que você atende'], ['treinar', 'estudo', 'Treinar', 'Casos simulados com correção'], ['acervo', 'relogio', 'O que mudou', 'Atualização diária das fontes'], ['conta', 'pessoa', 'Conta e servidor', 'Acesso, privacidade e dados']] as const;

export function TelaMenu() {
  const { conta } = useLoja();
  return <><Topo titulo="Menu" volta="" /><nav className="menu" aria-label="Menu">{ITENS.map(([r, i, t, d]) => <button key={r} onClick={() => ir(r)}><Icone n={i} /><span>{t}<small>{r === 'conta' && conta ? conta.login : d}</small></span></button>)}</nav></>;
}
