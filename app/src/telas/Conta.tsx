import { useState } from 'react';
import { Dialogo } from '../componentes/Dialogo';
import { Topo } from '../componentes/Topo';
import * as arm from '../nucleo/armazenamento';
import { pendencias, type Conversa } from '../nucleo/conversas';
import { conversaAtual, useLoja } from '../nucleo/loja';
import { api, endereco, NATIVO, normalizarEndereco, token } from '../nucleo/ponte';

const SITUACAO = { verificando: 'Procurando o servidor', ligado: 'Conectado', sem_conta: 'Você ainda não entrou na conta', desligado: 'Sem conexão com o servidor' } as const;

export function TelaConta() {
  const { servidor, conexao, conta, casos, equipamentos, sincronizar, limparTudo, voz } = useLoja();
  const [end, setEnd] = useState(endereco.ler());
  const [modo, setModo] = useState<'entrar' | 'criar'>('entrar');
  const [msg, setMsg] = useState<{ t: string; erro?: boolean } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [dialogo, setDialogo] = useState<'local' | 'conta' | null>(null);
  const [senha, setSenha] = useState('');
  const fazer = async (f: () => Promise<string>) => { setOcupado(true); setMsg(null); try { setMsg({ t: await f() }); } catch (e) { setMsg({ t: (e as Error).message, erro: true }); } setOcupado(false); };
  const testar = () => fazer(async () => {
    endereco.gravar(normalizarEndereco(end)); setEnd(endereco.ler());
    const s = await api.saude();
    if (s.app !== 'FaroPC') throw new Error('O endereço respondeu, mas não é um servidor FaroPC.');
    await sincronizar();
    return `Conexão funcionando. ${s.ia ? 'A IA está ligada.' : 'A IA ainda não foi configurada no servidor.'}`;
  });
  const acesso = (d: FormData) => fazer(async () => {
    const login = String(d.get('login')).trim(), s = String(d.get('senha'));
    const r = modo === 'criar' ? await api.criarConta(login, s, String(d.get('convite')).trim()) : await api.entrar(login, s);
    // Outra pessoa neste aparelho não pode herdar nem enviar as conversas da anterior.
    const dono = localStorage.getItem('faropc-dono');
    if (dono && dono !== r.usuario.id) { await limparTudo(); conversaAtual.gravar(''); }
    localStorage.setItem('faropc-dono', r.usuario.id);
    token.gravar(r.token); await sincronizar();
    return 'Você entrou.';
  });
  const sair = () => fazer(async () => {
    const presas = (await arm.listar<Conversa>('conversas')).reduce((n, c) => n + pendencias(c), 0);
    if (presas) throw new Error(`${presas === 1 ? 'Há 1 mensagem que não chegou' : `Há ${presas} mensagens que não chegaram`} ao servidor. Conecte e espere o envio, ou abra a conversa no Histórico para tentar de novo ou apagar.`);
    await api.sair().catch(() => {}); token.gravar(''); localStorage.removeItem('faropc-dono'); await limparTudo(); conversaAtual.gravar(''); await sincronizar();
    return 'Você saiu. As conversas continuam no servidor e foram retiradas deste aparelho.';
  });
  const baixarArquivo = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({ formato: 'faropc-exportacao-1', exportadoEm: new Date().toISOString(), casos, equipamentos }, null, 1)], { type: 'application/json' }));
    a.download = `faropc-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };
  const importar = (f: File) => fazer(async () => {
    const r = await api.importar(JSON.parse(await f.text())); await sincronizar();
    return `Importados: ${r.casos} casos e ${r.equipamentos} equipamentos. ${r.repetidos} já existiam e ${r.recusados} não puderam ser lidos.`;
  });
  return <><Topo titulo="Conta e servidor" volta="menu" /><div className="pagina">
    <p role="status">{SITUACAO[conexao]}{conta ? ` como ${conta.login}` : ''}.</p>
    {msg && <p className={msg.erro ? 'erro' : 'dica'} role={msg.erro ? 'alert' : 'status'}>{msg.t}</p>}
    {NATIVO && <form className="livre" onSubmit={(e) => { e.preventDefault(); void testar(); }}><label>Endereço do servidor<input inputMode="url" autoCapitalize="none" autoComplete="off" required value={end} placeholder="faropc.exemplo.com" onChange={(e) => setEnd(e.target.value)} /></label><button className="secundario cheio" disabled={ocupado}>Testar conexão</button></form>}
    {!conta && <section><div className="alternar" role="group" aria-label="Acesso"><button aria-pressed={modo === 'entrar'} onClick={() => setModo('entrar')}>Entrar</button><button aria-pressed={modo === 'criar'} onClick={() => setModo('criar')}>Criar conta</button></div>
      <form className="livre" onSubmit={(e) => { e.preventDefault(); void acesso(new FormData(e.currentTarget)); }}>
        <label>Nome de usuário<input name="login" required minLength={3} autoCapitalize="none" autoComplete="username" /></label>
        <label>Senha<input name="senha" type="password" required minLength={modo === 'criar' ? 10 : 1} autoComplete={modo === 'criar' ? 'new-password' : 'current-password'} />{modo === 'criar' && <small>Pelo menos 10 caracteres</small>}</label>
        {modo === 'criar' && <label>Código de convite<input name="convite" required autoCapitalize="none" autoComplete="off" /><small>Aparece no terminal quando o servidor inicia</small></label>}
        <button className="principal cheio" disabled={ocupado}>{modo === 'criar' ? 'Criar conta' : 'Entrar'}</button></form></section>}
    {servidor?.ia && <section><h2>Uso da IA no servidor</h2><p>US$ {servidor.uso.hoje.usd.toFixed(3)} hoje, de {servidor.uso.limiteDia.toFixed(2)}. US$ {servidor.uso.mes.usd.toFixed(2)} no mês, de {servidor.uso.limiteMes.toFixed(2)}. Valores estimados.</p></section>}
    <section><h2>Privacidade</h2><ul>
      <li>Conversas ficam no seu servidor e em cópia neste aparelho. Só a sua conta as vê.</li>
      <li>Fotos são apagadas do servidor em até 24 horas, a não ser que você marque para guardar.</li>
      <li>{servidor?.ia ? 'O texto e as fotos que você envia passam pela IA Claude, da Anthropic.' : 'Com a IA desligada, nada é enviado para fora do seu servidor.'}</li>
      <li>{voz ? `A fala vai para ${voz.destino}. O áudio não é guardado pelo app.` : 'A voz não está disponível neste aparelho. O microfone do teclado funciona.'}</li></ul>
      {!arm.persistente && <p className="alerta">Este navegador não deixou guardar dados. Ao fechar, o que não subiu para o servidor some.</p>}</section>
    <section><h2>Dados da versão anterior</h2><p>{casos.length} casos e {equipamentos.length} equipamentos neste aparelho.</p>
      <div className="linha"><button className="secundario" onClick={baixarArquivo}>Exportar</button>{conta && <label className="secundario arquivo">Importar<input type="file" accept="application/json" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importar(f); e.target.value = ''; }} /></label>}</div></section>
    <section><h2>Sair e apagar</h2>{conta && <button className="secundario cheio" disabled={ocupado} onClick={() => void sair()}>Sair da conta</button>}<button className="secundario cheio" onClick={() => setDialogo('local')}>Apagar dados deste aparelho</button>{conta && <button className="link" onClick={() => setDialogo('conta')}>Apagar minha conta</button>}</section>
    {dialogo === 'local' && <Dialogo titulo="Apagar dados do aparelho" fechar={() => setDialogo(null)}><p>Conversas, fotos, equipamentos e estudos saem deste aparelho. O que ainda não subiu para o servidor se perde. Não há como desfazer.</p><button className="perigo cheio" onClick={() => void limparTudo().then(() => { conversaAtual.gravar(''); setDialogo(null); return sincronizar(); })}>Apagar deste aparelho</button></Dialogo>}
    {dialogo === 'conta' && <Dialogo titulo="Apagar minha conta" fechar={() => setDialogo(null)}><p>Apaga a conta e todas as conversas, fotos e equipamentos dela no servidor e neste aparelho. Não há como desfazer.</p><label>Digite sua senha para confirmar<input type="password" autoComplete="current-password" value={senha} onChange={(e) => setSenha(e.target.value)} /></label>
      <button className="perigo cheio" disabled={!senha || ocupado} onClick={() => void fazer(async () => { await api.apagarConta(senha); token.gravar(''); localStorage.removeItem('faropc-dono'); await limparTudo(); conversaAtual.gravar(''); await sincronizar(); setDialogo(null); return 'Conta apagada.'; })}>Apagar conta e dados</button>{msg?.erro && <p className="erro" role="alert">{msg.t}</p>}</Dialogo>}
  </div></>;
}
