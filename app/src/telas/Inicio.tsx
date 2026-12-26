import { novoAtendimento } from '../../../compartilhado/casos';
import type { Atendimento } from '../../../compartilhado/tipos';
import { Entrada } from '../componentes/Entrada';
import { Icone } from '../componentes/Icone';
import { dataBr, ir, useLoja } from '../nucleo/loja';
import { fotosIniciais } from './Caso';

export function TelaInicio() {
  const { salvarCaso, casos, guia, conexao, guias } = useLoja();
  const abrir = (modo: Atendimento['modo'], relato: string, fotos?: File[]) => {
    const c = novoAtendimento(modo, relato);
    if (fotos) fotosIniciais.set(c.id, fotos);
    salvarCaso(c); ir(`caso-${c.id}`);
  };
  const ultimo = casos.filter((c) => !c.encerradoEm).sort((a, b) => b.atualizadoEm.localeCompare(a.atualizadoEm))[0];
  return (
    <div className="inicio">
      <section className="tapete">
        <h1>Bancada de Bolso</h1>
        <Entrada rotulo="O que aconteceu ou o que você quer fazer?" exemplo="Ex.: a tela parou de ligar depois da limpeza" acao="Começar"
          enviar={(t) => abrir('problema', t)} fotos={(f) => abrir('problema', '', f)} />
      </section>
      <section className="caminhos" aria-label="Caminhos">
        <button onClick={() => abrir('problema', '')}><b>Resolver um problema</b><span>Algo parou, travou ou não liga</span></button>
        <button onClick={() => abrir('tarefa', '')}><b>Fazer uma tarefa</b><span>Trocar o sistema sem perder arquivos</span></button>
        <button onClick={() => ir('treinar')}><b>Treinar</b><span>Casos simulados com correção</span></button>
      </section>
      <section className="atalhos">
        {ultimo && <button className="retomar" onClick={() => ir(`caso-${ultimo.id}`)}><Icone n="historico" /><span><b>Retomar o último atendimento</b><small>{ultimo.relato || guia(ultimo.guiaId)?.titulo || 'Sem relato'} · {dataBr(ultimo.atualizadoEm)}</small></span></button>}
        <button onClick={() => ir('guias')}><Icone n="guias" /><span><b>Guias baixados</b><small>{guias.length} guias prontos para usar sem internet</small></span></button>
        <button onClick={() => ir('historico')}><Icone n="historico" /><span><b>Histórico</b><small>{casos.length === 1 ? '1 atendimento' : `${casos.length} atendimentos`} neste aparelho</small></span></button>
      </section>
      <p className="estado" role="status">{{ verificando: 'Procurando o servidor…', ligado: 'Conectado ao seu servidor.', sem_codigo: 'O servidor pede o código de acesso. Abra Mais para digitar.', desligado: 'Sem servidor agora. Os guias baixados e os casos continuam funcionando.', demo: 'Versão de demonstração. Casos e guias ficam neste navegador.' }[conexao]}</p>
    </div>
  );
}
