import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Atendimento, CasoTreino, Equipamento, Guia } from '../../../compartilhado/tipos';
import * as arm from './armazenamento';
import { api, DEMO, ErroPonte, ponteDemo, ponteServidor, type EstadoServidor, type PonteIa } from './ponte';
import { escolherVoz, type Voz } from './voz';

export interface Progresso { id: string; casoId: string; titulo: string; assunto: string; em: string; otimas: number; uteis: number; desperdicios: number; perigosas: number; acertouRevisao: boolean }
export interface Ajustes { nivel: 'rapido' | 'entender'; sincronizadoEm: string | null }
type Conexao = 'verificando' | 'ligado' | 'sem_codigo' | 'desligado' | 'demo';

const embutidos = Object.values(import.meta.glob<Guia>('../../../conteudo/guias/*.json', { eager: true, import: 'default' }));
const treinosEmb = Object.values(import.meta.glob<CasoTreino>('../../../conteudo/treinos/*.json', { eager: true, import: 'default' }));

function useDados() {
  const [pronto, setPronto] = useState(false);
  const [casos, setCasos] = useState<Atendimento[]>([]);
  const [equipamentos, setEquip] = useState<Equipamento[]>([]);
  const [guias, setGuias] = useState<Guia[]>(embutidos);
  const [treinos, setTreinos] = useState<CasoTreino[]>(treinosEmb);
  const [progresso, setProgresso] = useState<Progresso[]>([]);
  const [ajustes, setAjustes] = useState<Ajustes>({ nivel: 'rapido', sincronizadoEm: null });
  const [servidor, setServidor] = useState<EstadoServidor | null>(null);
  const [conexao, setConexao] = useState<Conexao>(DEMO ? 'demo' : 'verificando');
  const [ponte, setPonte] = useState<PonteIa | null>(null);
  const [voz, setVoz] = useState<Voz | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const ajRef = useRef(ajustes);

  const guardar = useCallback((c: arm.Colecao, id: string, v: unknown) => { arm.gravar(c, id, v).catch(() => setAviso('Não consegui salvar no aparelho. Verifique o espaço livre.')); }, []);
  const mudarAjustes = useCallback((m: Partial<Ajustes>) => { ajRef.current = { ...ajRef.current, ...m }; setAjustes(ajRef.current); guardar('ajustes', 'geral', ajRef.current); }, [guardar]);

  const sincronizar = useCallback(async () => {
    if (DEMO) return;
    try {
      const e = await api.estado();
      setServidor(e); setConexao('ligado'); setPonte(e.ia ? ponteServidor : null);
      setVoz(await escolherVoz(e.transcricaoDestino));
      const r = await api.guias();
      setGuias(r.guias); if (r.treinos.length) setTreinos(r.treinos);
      r.guias.forEach((g) => guardar('guias', g.id, g));
      mudarAjustes({ sincronizadoEm: new Date().toISOString() });
    } catch (x) {
      setServidor(null); setPonte(null);
      setConexao(x instanceof ErroPonte && x.codigo === 'acesso' ? 'sem_codigo' : 'desligado');
    }
  }, [guardar, mudarAjustes]);

  useEffect(() => {
    void (async () => {
      try {
        const [c, e, g, p, a] = await Promise.all([arm.listar<Atendimento>('casos'), arm.listar<Equipamento>('equipamentos'), arm.listar<Guia>('guias'), arm.listar<Progresso>('progresso'), arm.listar<Ajustes>('ajustes')]);
        setCasos(c); setEquip(e); setProgresso(p);
        if (a[0]) { ajRef.current = a[0]; setAjustes(a[0]); }
        const m = new Map(embutidos.map((x) => [x.id, x]));
        for (const x of g) if (x.versao >= (m.get(x.id)?.versao ?? 0)) m.set(x.id, x);
        setGuias([...m.values()]);
      } catch { setAviso('Não consegui abrir os dados salvos neste aparelho.'); }
      setPronto(true);
      setVoz(await escolherVoz(null));
      if (DEMO) setPonte(await ponteDemo()); else await sincronizar();
    })();
    const f = () => void sincronizar();
    addEventListener('online', f);
    return () => removeEventListener('online', f);
  }, [sincronizar]);

  return useMemo(() => ({
    pronto, casos, equipamentos, guias, treinos, progresso, ajustes, servidor, conexao, ponte, voz, aviso, setAviso, sincronizar, mudarAjustes,
    guia: (id: string | null) => guias.find((g) => g.id === id) ?? null,
    salvarCaso: (c: Atendimento) => { setCasos((l) => [...l.filter((x) => x.id !== c.id), c]); guardar('casos', c.id, c); },
    apagarCaso: (id: string) => { setCasos((l) => l.filter((x) => x.id !== id)); void arm.apagar('casos', id); },
    salvarEquip: (e: Equipamento) => { setEquip((l) => [...l.filter((x) => x.id !== e.id), e]); guardar('equipamentos', e.id, e); },
    apagarEquip: (id: string) => { setEquip((l) => l.filter((x) => x.id !== id)); void arm.apagar('equipamentos', id); },
    salvarProgresso: (p: Progresso) => { setProgresso((l) => [...l, p]); guardar('progresso', p.id, p); },
    limparTudo: async () => { await arm.apagarTudo(); setCasos([]); setEquip([]); setProgresso([]); },
  }), [pronto, casos, equipamentos, guias, treinos, progresso, ajustes, servidor, conexao, ponte, voz, aviso, sincronizar, mudarAjustes, guardar]);
}

type Loja = ReturnType<typeof useDados>;
const Ctx = createContext<Loja | null>(null);
export function Provedor({ children }: { children: ReactNode }) { return <Ctx value={useDados()}>{children}</Ctx>; }
export const useLoja = () => use(Ctx)!;

/** Fotos ficam só na memória desta sessão, a menos que a pessoa mande guardar. */
export const fotosDaSessao = new Map<string, Blob>();

export const ir = (rota: string) => { location.hash = rota; };
export function useRota(): string {
  const [r, set] = useState(() => location.hash.slice(1));
  useEffect(() => { const f = () => { set(location.hash.slice(1)); scrollTo(0, 0); }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}
export const dataBr = (s: string | null | undefined, hora = true, fuso?: string) => (s ? new Date(s.length === 10 ? `${s}T12:00:00` : s).toLocaleString('pt-BR', hora && s.length > 10 ? { dateStyle: 'short', timeStyle: 'short', timeZone: fuso } : { dateStyle: 'short' }) : 'nunca');
