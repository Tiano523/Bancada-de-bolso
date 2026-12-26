import { useState } from 'react';
import { Dialogo } from '../componentes/Dialogo';
import { Topo } from '../componentes/Topo';
import { persistente } from '../nucleo/armazenamento';
import { ir, useLoja } from '../nucleo/loja';
import { DEMO, gravarCodigo, lerCodigo } from '../nucleo/ponte';

export function TelaMais() {
  const { servidor, conexao, sincronizar, limparTudo, ponte, voz } = useLoja();
  const [cod, setCod] = useState(lerCodigo());
  const [apagar, setApagar] = useState(false);
  const seguro = globalThis.isSecureContext;
  return <><Topo titulo="Mais" /><div className="pagina">
    <div className="lista"><button className="cartao" onClick={() => ir('equipamentos')}><b>Equipamentos</b><span>Computadores que você atende</span></button><button className="cartao" onClick={() => ir('atualizacao')}><b>Atualização dos guias</b><span>Verificação diária, propostas e versões</span></button><button className="cartao" onClick={() => ir('treinar')}><b>Meus estudos</b><span>Treinos feitos e o que revisar</span></button></div>
    {!DEMO && <section><h2>Servidor</h2><p>{conexao === 'ligado' ? 'Conectado.' : conexao === 'sem_codigo' ? 'O código não confere.' : 'Sem conexão com o servidor.'} O código aparece no terminal quando o servidor inicia.</p>
      <form className="livre" onSubmit={(e) => { e.preventDefault(); gravarCodigo(cod); void sincronizar(); }}><label>Código de acesso<input type="password" autoComplete="off" value={cod} onChange={(e) => setCod(e.target.value)} /></label><button className="secundario cheio">Conectar e sincronizar</button></form>
      {servidor?.ia && <p>Uso estimado da IA: US$ {servidor.uso.hoje.usd.toFixed(3)} hoje (limite {servidor.uso.limiteDia.toFixed(2)}) e US$ {servidor.uso.mes.usd.toFixed(2)} no mês (limite {servidor.uso.limiteMes.toFixed(2)}). {servidor.uso.hoje.chamadas} de {servidor.uso.chamadasDia} chamadas hoje.</p>}</section>}
    <section><h2>O que funciona onde</h2><table><thead><tr><th>Função</th><th>Precisa de</th><th>Agora</th></tr></thead><tbody>
      <tr><td>Guias, casos, busca, treino</td><td>Nada, é local</td><td>Sim</td></tr>
      <tr><td>Abrir sem internet</td><td>{DEMO ? 'Versão instalada' : 'HTTPS na instalação'}</td><td>{!DEMO && seguro ? 'Sim' : 'Não'}</td></tr>
      <tr><td>Voz</td><td>Internet e navegador compatível</td><td>{voz ? 'Sim' : 'Não'}</td></tr>
      <tr><td>Ler fotos e relatos</td><td>Internet e IA {DEMO ? '(sua conta Claude)' : '(cobrada por uso)'}</td><td>{ponte ? 'Sim' : 'Não'}</td></tr>
      <tr><td>Pesquisa na internet</td><td>Internet e IA {DEMO ? '(sua conta Claude)' : '(cobrada por uso)'}</td><td>{ponte ? 'Sim' : 'Não'}</td></tr></tbody></table>
      {!voz && <p className="dica">Voz indisponível aqui. {!DEMO && !seguro ? 'O navegador só libera o microfone com HTTPS.' : 'Use o microfone do próprio teclado do celular.'}</p>}</section>
    <section><h2>Privacidade</h2><ul><li>Casos, fotos guardadas e equipamentos ficam só neste aparelho.</li><li>Áudio nunca é guardado pelo app. Fotos só são guardadas se você marcar.</li><li>{ponte ? `Relato, fotos e pesquisas só saem quando você toca em enviar, para ${ponte.destino}. No atendimento, o texto de “Contar mais” também é lido pela IA.` : 'Nada é enviado enquanto a IA estiver desligada.'}</li><li>O app não lê sensores nem executa testes no computador.</li></ul>
      {!persistente && <p className="alerta">Este navegador não deixou guardar dados. Ao fechar, os casos somem.</p>}
      <button className="secundario cheio" onClick={() => setApagar(true)}>Apagar todos os meus dados</button></section>
    {apagar && <Dialogo titulo="Apagar todos os dados?" fechar={() => setApagar(false)}><p>Casos, fotos, equipamentos e estudos serão apagados deste aparelho. Os guias ficam. Não há como desfazer.</p><button className="perigo cheio" onClick={() => void limparTudo().then(() => setApagar(false))}>Apagar tudo</button><button className="secundario cheio" onClick={() => setApagar(false)}>Manter</button></Dialogo>}
  </div></>;
}
