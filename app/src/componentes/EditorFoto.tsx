import { useEffect, useRef, useState, type PointerEvent } from 'react';

type Ret = { x: number; y: number; w: number; h: number };
const MAX = 1600;

/** Recorte e tarja no próprio aparelho. Gerar um JPEG novo também remove localização e outros metadados. */
export function EditorFoto({ arquivo, indice, total, pronto, cancelar }: { arquivo: File; indice: number; total: number; pronto: (b: Blob) => void; cancelar: () => void }) {
  const tela = useRef<HTMLCanvasElement>(null);
  const base = useRef<HTMLCanvasElement | null>(null);
  const [modo, setModo] = useState<'tarja' | 'recorte'>('tarja');
  const [tarjas, setTarjas] = useState<Ret[]>([]);
  const [corte, setCorte] = useState<Ret | null>(null);
  const [atual, setAtual] = useState<Ret | null>(null);
  const [erro, setErro] = useState(false);
  const ini = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    let vivo = true;
    base.current = null; setTarjas([]); setCorte(null); setErro(false);
    createImageBitmap(arquivo, { imageOrientation: 'from-image' }).then((im) => {
      if (!vivo) return;
      const k = Math.min(1, MAX / Math.max(im.width, im.height));
      const c = document.createElement('canvas');
      c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
      c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
      im.close(); base.current = c; setAtual(null);
      setTarjas((t) => [...t]);
    }, () => vivo && setErro(true));
    return () => { vivo = false; };
  }, [arquivo]);

  useEffect(() => {
    const b = base.current, t = tela.current;
    if (!b || !t) return;
    t.width = b.width; t.height = b.height;
    const x = t.getContext('2d')!;
    x.drawImage(b, 0, 0);
    x.fillStyle = '#000';
    for (const r of [...tarjas, ...(atual && modo === 'tarja' ? [atual] : [])]) x.fillRect(r.x, r.y, r.w, r.h);
    const c = modo === 'recorte' && atual ? atual : corte;
    if (c) {
      x.fillStyle = 'rgba(0,0,0,.6)';
      x.fillRect(0, 0, t.width, c.y); x.fillRect(0, c.y + c.h, t.width, t.height); x.fillRect(0, c.y, c.x, c.h); x.fillRect(c.x + c.w, c.y, t.width, c.h);
    }
  }, [tarjas, atual, corte, modo]);

  const pos = (e: PointerEvent) => { const t = tela.current!, r = t.getBoundingClientRect(); return { x: Math.max(0, Math.min(t.width, (e.clientX - r.left) * t.width / r.width)), y: Math.max(0, Math.min(t.height, (e.clientY - r.top) * t.height / r.height)) }; };
  const ret = (e: PointerEvent): Ret => { const a = ini.current!, b = pos(e); return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) }; };
  const solta = (e: PointerEvent) => {
    if (!ini.current) return;
    const r = ret(e); ini.current = null; setAtual(null);
    if (r.w < 12 || r.h < 12) return;
    if (modo === 'tarja') setTarjas((t) => [...t, r]); else setCorte(r);
  };
  const usar = () => {
    const b = base.current!, r = corte ?? { x: 0, y: 0, w: b.width, h: b.height };
    const s = document.createElement('canvas');
    s.width = Math.round(r.w); s.height = Math.round(r.h);
    const x = s.getContext('2d')!;
    x.drawImage(b, -r.x, -r.y);
    x.fillStyle = '#000';
    for (const t of tarjas) x.fillRect(t.x - r.x, t.y - r.y, t.w, t.h);
    s.toBlob((f) => f && pronto(f), 'image/jpeg', 0.85);
  };

  if (erro) return <><p className="erro">Este arquivo não abriu como imagem. Tente JPG, PNG ou WebP, ou tire uma nova foto.</p><button className="secundario" onClick={cancelar}>Voltar</button></>;
  return (
    <div className="editor">
      <p>Foto {indice} de {total}. Arraste sobre senhas, chaves, etiquetas, QR codes e dados pessoais para cobrir.</p>
      <div className="alternar" role="group" aria-label="Ferramenta">
        <button aria-pressed={modo === 'tarja'} onClick={() => setModo('tarja')}>Cobrir</button>
        <button aria-pressed={modo === 'recorte'} onClick={() => setModo('recorte')}>Recortar</button>
        <button onClick={() => { setTarjas([]); setCorte(null); }}>Desfazer tudo</button>
      </div>
      <canvas ref={tela} aria-label="Foto para revisar" onPointerDown={(e) => { ini.current = pos(e); e.currentTarget.setPointerCapture(e.pointerId); }} onPointerMove={(e) => ini.current && setAtual(ret(e))} onPointerUp={solta} onPointerCancel={() => { ini.current = null; setAtual(null); }} />
      <div className="linha"><button className="secundario" onClick={cancelar}>Cancelar</button><button className="principal" onClick={usar}>Usar esta foto</button></div>
    </div>
  );
}
