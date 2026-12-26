import { useEffect, useRef, useState } from 'react';
import { codigosAmbiguos } from '../../../compartilhado/texto';
import * as arm from '../nucleo/armazenamento';
import type { Rascunho } from '../nucleo/conversas';
import { useLoja } from '../nucleo/loja';
import type { Escuta } from '../nucleo/voz';
import { Dialogo } from './Dialogo';
import { EditorFoto } from './EditorFoto';
import { Icone } from './Icone';

const MAX_FOTOS = 4;
/** Gera um JPEG novo e menor. Isso também remove localização e outros metadados. */
async function limpar(f: Blob): Promise<Blob> {
  const im = await createImageBitmap(f, { imageOrientation: 'from-image' });
  const k = Math.min(1, 2000 / Math.max(im.width, im.height)), c = document.createElement('canvas');
  c.width = Math.round(im.width * k); c.height = Math.round(im.height * k);
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height); im.close();
  return new Promise((ok, erro) => c.toBlob((b) => (b ? ok(b) : erro(new Error())), 'image/jpeg', 0.88));
}
export function Miniatura({ b, alt }: { b: Blob; alt: string }) {
  const [u, setU] = useState('');
  useEffect(() => { const x = URL.createObjectURL(b); setU(x); return () => URL.revokeObjectURL(x); }, [b]);
  return u ? <img src={u} alt={alt} /> : null;
}

/** Caixa de mensagem: texto, voz e fotos juntos. O rascunho fica salvo no aparelho até ser enviado. */
export function Escrever({ id, primeira, ocupado, enviar }: { id: string; primeira: boolean; ocupado: boolean; enviar: (texto: string, fotos: Blob[], reter: boolean) => void }) {
  const { voz, ponte } = useLoja();
  const [r, setR] = useState<Rascunho>({ texto: '', fotos: [], reter: false });
  const [parcial, setParcial] = useState('');
  const [ouvindo, setOuvindo] = useState(false);
  const [falado, setFalado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [editando, setEditando] = useState<number | null>(null);
  const escuta = useRef<Escuta | null>(null), carregou = useRef(false);
  const caixa = useRef<HTMLTextAreaElement>(null), camera = useRef<HTMLInputElement>(null), galeria = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void arm.ler<Rascunho>('rascunhos', id).then((x) => { if (x) setR((a) => (a.texto || a.fotos.length ? a : x)); }).finally(() => { carregou.current = true; });
    return () => escuta.current?.parar();
  }, [id]);
  useEffect(() => { if (carregou.current) void (r.texto || r.fotos.length ? arm.gravar('rascunhos', id, r) : arm.apagar('rascunhos', id)).catch(() => {}); }, [id, r]);
  const visivel = r.texto + (parcial ? ` ${parcial}` : '');
  useEffect(() => { const t = caixa.current!; t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight + 2, 160)}px`; }, [visivel]);

  const ouvir = () => {
    if (ouvindo) { escuta.current?.parar(); return; }
    if (!voz) { setErro('A voz não está disponível aqui. O microfone do teclado do celular também funciona.'); return; }
    setErro(null); setOuvindo(true);
    escuta.current = voz.iniciar({
      parcial: setParcial,
      final: (t) => { setR((a) => ({ ...a, texto: `${a.texto} ${t}`.trim().slice(0, 4000) })); setParcial(''); setFalado(true); },
      fim: (e) => { setOuvindo(false); setParcial(''); if (e) setErro(e); },
    });
  };
  const pegar = async (l: FileList | null) => {
    const novas = [...(l ?? [])]; setErro(null);
    if (r.fotos.length + novas.length > MAX_FOTOS) setErro(`Cabem até ${MAX_FOTOS} fotos por mensagem. As outras ficaram de fora.`);
    for (const f of novas.slice(0, MAX_FOTOS - r.fotos.length)) {
      try { const b = await limpar(f); setR((a) => ({ ...a, fotos: [...a.fotos, b] })); } catch { setErro('Um arquivo não abriu como imagem. Tente JPG, PNG ou WebP, ou tire outra foto.'); }
    }
  };
  const manda = () => {
    if (ocupado) return;
    if (!r.texto.trim() && !r.fotos.length) { setErro('Escreva, fale ou junte uma foto.'); caixa.current!.focus(); return; }
    // Recolhe o teclado para a resposta caber na tela.
    caixa.current!.blur();
    escuta.current?.parar(); enviar(r.texto.trim(), r.fotos, r.reter);
    setR({ texto: '', fotos: [], reter: false }); setFalado(false); setErro(null);
  };
  const duvidosos = falado ? codigosAmbiguos(r.texto) : [];

  return (
    <form className="escrever" onSubmit={(e) => { e.preventDefault(); manda(); }}>
      {r.fotos.length > 0 && <div className="anexos">
        <ul>{r.fotos.map((b, i) => <li key={i}>
          <button type="button" aria-label={`Cobrir ou recortar a foto ${i + 1}`} onClick={() => setEditando(i)}><Miniatura b={b} alt="" /></button>
          <button type="button" className="tirar" aria-label={`Remover a foto ${i + 1}`} onClick={() => setR((a) => ({ ...a, fotos: a.fotos.filter((_, k) => k !== i) }))}><Icone n="fechar" t={16} /></button></li>)}</ul>
        <p>Toque na foto para cobrir senhas, etiquetas e dados pessoais.{ponte ? ' Ao enviar, ela vai para o seu servidor e para a IA Claude.' : ''}</p>
        <label className="opcao"><input type="checkbox" checked={r.reter} onChange={(e) => setR({ ...r, reter: e.target.checked })} />Guardar no histórico por mais de 24 horas</label>
      </div>}
      {falado && !ouvindo && <p className="nota" role="status">Confira a transcrição antes de enviar.{duvidosos.length > 0 && <> Pode haver letra trocada por número em {duvidosos.join(', ')}.</>}</p>}
      {ouvindo && <p className="nota" role="status">Ouvindo. A fala vai para {voz!.destino} e o áudio não fica guardado no app.</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="campo">
        <textarea ref={caixa} rows={1} maxLength={4000} aria-label="Mensagem para o Faro" placeholder={primeira ? 'Conte o que aconteceu' : 'Escreva para o Faro'} value={visivel} readOnly={ouvindo} onChange={(e) => { setR({ ...r, texto: e.target.value }); setErro(null); }} />
        <div className="ferramentas-msg">
          <button type="button" className="icone" aria-label="Tirar foto" onClick={() => camera.current!.click()}><Icone n="camera" /></button>
          <button type="button" className="icone" aria-label="Escolher da galeria" onClick={() => galeria.current!.click()}><Icone n="galeria" /></button>
          <button type="button" className={ouvindo ? 'icone gravando' : 'icone'} aria-label={ouvindo ? 'Parar de ouvir' : 'Falar'} aria-pressed={ouvindo} onClick={ouvir}><Icone n={ouvindo ? 'parar' : 'mic'} /></button>
          <button className="principal" disabled={ocupado}>Enviar</button>
        </div>
      </div>
      <input ref={camera} data-origem="camera" type="file" accept="image/*" capture="environment" hidden onChange={(e) => { void pegar(e.target.files).finally(() => { e.target.value = ''; }); }} />
      <input ref={galeria} data-origem="galeria" type="file" accept="image/*" multiple hidden onChange={(e) => { void pegar(e.target.files).finally(() => { e.target.value = ''; }); }} />
      {editando !== null && r.fotos[editando] && <Dialogo titulo="Preparar foto" fechar={() => setEditando(null)}><EditorFoto arquivo={r.fotos[editando]} indice={editando + 1} total={r.fotos.length} cancelar={() => setEditando(null)}
        pronto={(b) => { setR((a) => ({ ...a, fotos: a.fotos.map((x, k) => (k === editando ? b : x)) })); setEditando(null); }} /></Dialogo>}
    </form>
  );
}
