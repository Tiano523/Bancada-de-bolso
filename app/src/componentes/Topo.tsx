import type { ReactNode } from 'react';
import { ir } from '../nucleo/loja';
import { Icone } from './Icone';
export function Topo({ titulo, volta, children }: { titulo: string; volta?: string; children?: ReactNode }) {
  return <header className="topo">{volta !== undefined && <button className="icone" aria-label="Voltar" onClick={() => ir(volta)}><Icone n="voltar" /></button>}<h1>{titulo}</h1>{children}</header>;
}
