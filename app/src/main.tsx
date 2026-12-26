import '@fontsource/barlow/latin-400.css';
import '@fontsource/barlow/latin-500.css';
import '@fontsource/barlow/latin-600.css';
import '@fontsource/barlow/latin-700.css';
import './estilo.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { NATIVO } from './nucleo/ponte';
import { Provedor } from './nucleo/loja';

if (!NATIVO && import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* sem HTTPS não há modo offline na web; a tela Menu explica */ });

createRoot(document.getElementById('raiz')!).render(<Provedor><App /></Provedor>);
