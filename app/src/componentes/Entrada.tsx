import { useEffect, useId, useRef, useState } from 'react';
import { codigosAmbiguos } from '../../../compartilhado/texto';
import { useLoja } from '../nucleo/loja';
import type { Escuta } from '../nucleo/voz';
import { Icone } from './Icone';

/** Texto, voz e foto na mesma caixa. A fala vira texto editável antes de ser usada. */
export function Entrada({ rotulo, exemplo, acao, inicial = '', enviar, fotos, compacta }: {
  rotulo: string; exemplo: string; acao: string; inicial?: string; compacta?: boolean;
  enviar: (texto: string) => void; fotos?: (f: File[]) => void;
}) {
  const { voz } = useLoja();
  const id = useId();
  const [texto, setTexto] = useState(inicial);
  const [parcial, setParcial] = useState('');
  const [ouvindo, setOuvindo] = useState(false);
  const [falado, setFalado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const escuta = useRef<Escuta | null>(null);
  const camera = useRef<HTMLInputElement>(null), galeria = useRef<HTMLInputElement>(null);
  useEffect(() => () => escuta.current?.parar(), []);

  const ouvir = () => {
    if (ouvindo) { escuta.current?.parar(); return; }
    setErro(null); setOuvindo(true);
    escuta.current = voz!.iniciar({
      parcial: setParcial,
      final: (t) => { setTexto((a) => `${a} ${t}`.trim()); setParcial(''); setFalado(true); },
      fim: (e) => { setOuvindo(false); setParcial(''); if (e) setErro(e); },
    });
  };
  const pegar = (l: FileList | null) => { if (l?.length) fotos!([...l].slice(0, 4)); };
  const duvidosos = falado ? codigosAmbiguos(texto) : [];
  const manda = () => { if (!texto.trim()) { setErro('Escreva ou fale o que aconteceu.'); return; } escuta.current?.parar(); enviar(texto.trim()); setTexto(''); setFalado(false); };

  return (
    <form className={compacta ? 'entrada compacta' : 'entrada'} onSubmit={(e) => { e.preventDefault(); manda(); }}>
      <label htmlFor={id}>{rotulo}</label>
      <textarea id={id} rows={compacta ? 2 : 3} value={texto + (parcial ? ` ${parcial}` : '')} placeholder={exemplo} readOnly={ouvindo} onChange={(e) => { setTexto(e.target.value); setErro(null); }} />
      {falado && !ouvindo && <p className="dica" role="status">Confira a transcrição antes de continuar, principalmente siglas, modelos e códigos.{duvidosos.length > 0 && <> Pode haver troca de letra por número em: <b>{duvidosos.join(', ')}</b>.</>}</p>}
      {ouvindo && <p className="dica" role="status">Ouvindo. Toque de novo para parar. A fala vai para {voz!.destino} e o áudio não fica guardado no app.</p>}
      {erro && <p className="erro" role="alert">{erro}</p>}
      <div className="barra">
        {voz && <button type="button" className={ouvindo ? 'icone gravando' : 'icone'} aria-label={ouvindo ? 'Parar de ouvir' : 'Falar'} aria-pressed={ouvindo} onClick={ouvir}><Icone n={ouvindo ? 'parar' : 'mic'} /></button>}
        {fotos && <>
          <button type="button" className="icone" aria-label="Tirar foto" onClick={() => camera.current!.click()}><Icone n="camera" /></button>
          <button type="button" className="icone" aria-label="Escolher da galeria" onClick={() => galeria.current!.click()}><Icone n="galeria" /></button>
          <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pegar(e.target.files); e.target.value = ''; }} />
          <input ref={galeria} type="file" accept="image/*" multiple hidden onChange={(e) => { pegar(e.target.files); e.target.value = ''; }} />
        </>}
        <button className="principal">{acao}<Icone n="enviar" /></button>
      </div>
    </form>
  );
}
