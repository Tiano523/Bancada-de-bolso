import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import './estilo.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { DEMO, gravarCodigo } from './nucleo/ponte';
import { Provedor } from './nucleo/loja';

// O endereço mostrado no terminal traz o código; ele é guardado e some da barra.
const m = /^#codigo=([\w-]+)$/.exec(location.hash);
if (m && !DEMO) { gravarCodigo(m[1]!); history.replaceState(null, '', location.pathname); }
if (!DEMO && import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* sem HTTPS não há modo offline; a tela Mais explica */ });

createRoot(document.getElementById('raiz')!).render(<Provedor><App /></Provedor>);
