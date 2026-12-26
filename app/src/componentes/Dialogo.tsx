import { useEffect, useRef, type ReactNode } from 'react';
import { Icone } from './Icone';

export function Dialogo({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: ReactNode }) {
  const r = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = r.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={r} aria-label={titulo} onCancel={(e) => { e.preventDefault(); fechar(); }}>
      <header><h2>{titulo}</h2><button className="icone" aria-label="Fechar" onClick={fechar}><Icone n="voltar" /></button></header>
      <div className="corpo">{children}</div>
    </dialog>
  );
}
