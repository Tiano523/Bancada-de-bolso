import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Atendimento, CasoTreino, Equipamento, Guia } from '../../../compartilhado/tipos';
import * as arm from './armazenamento';
import type { FichaTecnica } from '../../../compartilhado/guiado';
import type { Usuario } from '../../../servidor/contas';
import { subirTudo } from './conversas';
import { api, ErroPonte, ponteServidor, token, type EstadoServidor, type PonteIa } from './ponte';
import { escolherVoz, type Voz } from './voz';

export interface Progresso { id: string; casoId: string; titulo: string; assunto: string; em: string; otimas: number; uteis: number; desperdicios: number; perigosas: number; acertouRevisao: boolean }
export interface Ajustes { nivel: 'rapido' | 'entender'; sincronizadoEm: string | null }
type Conexao = 'verificando' | 'ligado' | 'sem_conta' | 'desligado';

const embutidos = Object.values(import.meta.glob<Guia>('../../../conteudo/guias/*.json', { eager: true, import: 'default' }));
const treinosEmb = Object.values(import.meta.glob<CasoTreino>('../../../conteudo/treinos/*.json', { eager: true, import: 'default' }));

type FichaPacote = FichaTecnica & { revisao?: { estado: string } };
const fichasEmb = Object.values(import.meta.glob<FichaPacote[]>('../../../conteudo/acervo/fichas.json', { eager: true, import: 'default' })).flat().filter((f) => f.revisao?.estado === 'revisado');

function useDados() {
  const [pronto, setPronto] = useState(false);
  const [casos, setCasos] = useState<Atendimento[]>([]);
  const [equipamentos, setEquip] = useState<Equipamento[]>([]);
  const [guias, setGuias] = useState<Guia[]>(embutidos);
  const [treinos, setTreinos] = useState<CasoTreino[]>(treinosEmb);
  const [progresso, setProgresso] = useState<Progresso[]>([]);
  const [ajustes, setAjustes] = useState<Ajustes>({ nivel: 'rapido', sincronizadoEm: null });
  const [servidor, setServidor] = useState<EstadoServidor | null>(null);
  const [conexao, setConexao] = useState<Conexao>('verificando');
  const [ponte, setPonte] = useState<PonteIa | null>(null);
  const [voz, setVoz] = useState<Voz | null>(null);
  const [fichas, setFichas] = useState<FichaTecnica[]>(fichasEmb);
  const [conta, setConta] = useState<Usuario | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const ajRef = useRef(ajustes);

  const guardar = useCallback((c: arm.Colecao, id: string, v: unknown) => { arm.gravar(c, id, v).catch(() => setAviso('Não consegui salvar no aparelho. Verifique o espaço livre.')); }, []);
  const mudarAjustes = useCallback((m: Partial<Ajustes>) => { ajRef.current = { ...ajRef.current, ...m }; setAjustes(ajRef.current); guardar('ajustes', 'geral', ajRef.current); }, [guardar]);

  const sincronizar = useCallback(async () => {
    if (!token.ler()) { setServidor(null); setPonte(null); setConta(null); setConexao('sem_conta'); return; }
    try {
      const [e, u] = await Promise.all([api.estado(), api.conta()]);
      setConta(u);
      setServidor(e); setConexao('ligado'); setPonte(e.ia ? ponteServidor : null);
      setVoz(await escolherVoz(e.transcricaoDestino));
      const r = await api.guias();
      setGuias(r.guias); if (r.treinos.length) setTreinos(r.treinos);
      r.guias.forEach((g) => guardar('guias', g.id, g));
      // Uma ficha suspensa no servidor some daqui na mesma sincronização.
      setFichas(r.fichas); guardar('fichas', 'todas', r.fichas);
      const remotos = await api.equipamentos(), locais = await arm.listar<Equipamento>('equipamentos');
      const faltam = locais.filter((l) => !remotos.some((x) => x.id === l.id));
      await Promise.all(faltam.map((x) => api.salvarEquip(x)));
      remotos.forEach((x) => guardar('equipamentos', x.id, x)); setEquip([...remotos, ...faltam]);
      if ((await subirTudo()).length) dispatchEvent(new Event('faropc-subiu'));
      mudarAjustes({ sincronizadoEm: new Date().toISOString() });
    } catch (x) {
      setServidor(null); setPonte(null);
      setConexao(x instanceof ErroPonte && x.codigo === 'acesso' ? 'sem_conta' : 'desligado');
    }
  }, [guardar, mudarAjustes]);

  useEffect(() => {
    void (async () => {
      try {
        const [c, e, g, p, a, f] = await Promise.all([arm.listar<Atendimento>('casos'), arm.listar<Equipamento>('equipamentos'), arm.listar<Guia>('guias'), arm.listar<Progresso>('progresso'), arm.listar<Ajustes>('ajustes'), arm.ler<FichaTecnica[]>('fichas', 'todas')]);
        if (f) setFichas(f);
        setCasos(c); setEquip(e); setProgresso(p);
        if (a[0]) { ajRef.current = a[0]; setAjustes(a[0]); }
        const m = new Map(embutidos.map((x) => [x.id, x]));
        for (const x of g) if (x.versao >= (m.get(x.id)?.versao ?? 0)) m.set(x.id, x);
        setGuias([...m.values()]);
      } catch { setAviso('Não consegui abrir os dados salvos neste aparelho.'); }
      setPronto(true);
      setVoz(await escolherVoz(null));
      await sincronizar();
    })();
    const f = () => void sincronizar();
    const v = () => { if (document.visibilityState === 'visible') f(); };
    addEventListener('online', f); document.addEventListener('visibilitychange', v);
    return () => { removeEventListener('online', f); document.removeEventListener('visibilitychange', v); };
  }, [sincronizar]);

  // A rede pode estar boa e o servidor desligado: enquanto isso, tenta de novo a cada 30 segundos.
  useEffect(() => {
    if (conexao !== 'desligado') return;
    const t = setInterval(() => { if (document.visibilityState === 'visible') void sincronizar(); }, 30_000);
    return () => clearInterval(t);
  }, [conexao, sincronizar]);

  return useMemo(() => ({
    pronto, conta, casos, equipamentos, guias, fichas, treinos, progresso, ajustes, servidor, conexao, ponte, voz, aviso, setAviso, sincronizar, mudarAjustes,
    guia: (id: string | null) => guias.find((g) => g.id === id) ?? null,
    salvarCaso: (c: Atendimento) => { setCasos((l) => [...l.filter((x) => x.id !== c.id), c]); guardar('casos', c.id, c); },
    apagarCaso: (id: string) => { setCasos((l) => l.filter((x) => x.id !== id)); void arm.apagar('casos', id); },
    salvarEquip: (e: Equipamento) => { setEquip((l) => [...l.filter((x) => x.id !== e.id), e]); guardar('equipamentos', e.id, e); if (token.ler()) api.salvarEquip(e).catch(() => {}); },
    apagarEquip: (id: string) => { setEquip((l) => l.filter((x) => x.id !== id)); void arm.apagar('equipamentos', id); if (token.ler()) api.apagarEquip(id).catch(() => setAviso('O equipamento volta a aparecer se o servidor não receber a exclusão. Tente de novo com conexão.')); },
    salvarProgresso: (p: Progresso) => { setProgresso((l) => [...l, p]); guardar('progresso', p.id, p); },
    limparTudo: async () => { await arm.apagarTudo(); setCasos([]); setEquip([]); setProgresso([]); },
  }), [pronto, conta, casos, equipamentos, guias, fichas, treinos, progresso, ajustes, servidor, conexao, ponte, voz, aviso, sincronizar, mudarAjustes, guardar]);
}

type Loja = ReturnType<typeof useDados>;
const Ctx = createContext<Loja | null>(null);
export function Provedor({ children }: { children: ReactNode }) { return <Ctx value={useDados()}>{children}</Ctx>; }
export const useLoja = () => use(Ctx)!;

/** Fotos ficam só na memória desta sessão, a menos que a pessoa mande guardar. */
export const fotosDaSessao = new Map<string, Blob>();

/** Conversa que volta a abrir quando o aplicativo reabre. */
export const conversaAtual = {
  ler: () => localStorage.getItem('faropc-conversa') ?? '',
  gravar: (id: string) => { if (id) localStorage.setItem('faropc-conversa', id); else localStorage.removeItem('faropc-conversa'); },
  garantir: () => { let id = conversaAtual.ler(); if (!id) conversaAtual.gravar(id = crypto.randomUUID()); return id; },
};
export const ir = (rota: string) => { location.hash = rota; };
export function useRota(): string {
  const [r, set] = useState(() => location.hash.slice(1));
  useEffect(() => { const f = () => { set(location.hash.slice(1)); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
export const dataBr = (s: string | null | undefined, hora = true, fuso?: string) => (s ? new Date(s.length === 10 ? `${s}T12:00:00` : s).toLocaleString('pt-BR', hora && s.length > 10 ? { dateStyle: 'short', timeStyle: 'short', timeZone: fuso } : { dateStyle: 'short' }) : 'nunca');
