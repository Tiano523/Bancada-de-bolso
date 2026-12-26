import { api, NATIVO } from './ponte';

export interface Escuta { parar(): void }
export interface Ouvinte { parcial(t: string): void; final(t: string): void; fim(erro?: string): void }
export interface Voz { destino: string; iniciar(o: Ouvinte): Escuta }

interface Reconhecedor {
  lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void;
  onresult: ((e: { resultIndex: number; results: { isFinal: boolean; 0: { transcript: string } }[] }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null;
}
const NEGADO = 'O microfone não foi autorizado. Você pode digitar normalmente.';

/** Escolhe o melhor caminho de voz disponível. A permissão só é pedida quando a pessoa toca no microfone. */
export async function escolherVoz(transcricaoServidor: string | null): Promise<Voz | null> {
  if (NATIVO) {
    // O WebView do Android não tem reconhecimento de voz próprio; o plugin usa o serviço do aparelho.
    const { SpeechRecognition: R } = await import('@capacitor-community/speech-recognition');
    if (!(await R.available().catch(() => ({ available: false }))).available) return null;
    return {
      destino: 'o serviço de voz do Android (em geral, o Google)',
      iniciar(o) {
        let ultimo = '', acabou = false;
        const fim = (erro?: string) => { if (acabou) return; acabou = true; void R.removeAllListeners(); if (ultimo) o.final(ultimo); o.fim(erro); };
        void (async () => {
          try {
            if ((await R.requestPermissions()).speechRecognition !== 'granted') return fim(NEGADO);
            await R.addListener('partialResults', (d) => { ultimo = d.matches?.[0] ?? ultimo; o.parcial(ultimo); });
            await R.addListener('listeningState', (d) => { if (d.status === 'stopped') setTimeout(() => fim(), 400); });
            await R.start({ language: 'pt-BR', partialResults: true, popup: false });
          } catch { fim('Não consegui ouvir. Tente de novo ou digite.'); }
        })();
        return { parar: () => { void R.stop().catch(() => {}); setTimeout(() => fim(), 800); } };
      },
    };
  }
  if (transcricaoServidor && typeof MediaRecorder !== 'undefined' && navigator.mediaDevices) {
    return {
      destino: `o seu servidor e ${transcricaoServidor}`,
      iniciar(o) {
        let g: MediaRecorder | null = null, cancelado = false;
        navigator.mediaDevices.getUserMedia({ audio: true }).then((s) => {
          const solta = () => s.getTracks().forEach((t) => t.stop());
          if (cancelado) { solta(); o.fim(); return; }
          const partes: Blob[] = [];
          g = new MediaRecorder(s);
          g.ondataavailable = (e) => partes.push(e.data);
          g.onstop = () => { solta(); api.transcrever(new Blob(partes, { type: g!.mimeType })).then((r) => { o.final(r.texto); o.fim(); }, (e: Error) => o.fim(e.message)); };
          g.start();
        }, () => o.fim(NEGADO));
        return { parar: () => { cancelado = true; if (g?.state === 'recording') g.stop(); } };
      },
    };
  }
  const w = globalThis as unknown as { SpeechRecognition?: new () => Reconhecedor; webkitSpeechRecognition?: new () => Reconhecedor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!C) return null;
  return {
    destino: 'o serviço de voz do navegador (no Chrome, o Google)',
    iniciar(o) {
      const r = new C();
      let erro: string | undefined;
      r.lang = 'pt-BR'; r.continuous = true; r.interimResults = true;
      r.onresult = (e) => { let p = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const x = e.results[i]!; if (x.isFinal) o.final(x[0].transcript); else p += x[0].transcript; } o.parcial(p); };
      r.onerror = (e) => { erro = /not-allowed|service-not-allowed/.test(e.error) ? NEGADO : e.error === 'network' ? 'A voz precisa de internet. Digite o relato e siga.' : e.error === 'no-speech' ? 'Não ouvi nada. Tente de novo ou digite.' : undefined; };
      r.onend = () => o.fim(erro);
      r.start();
      return { parar: () => r.stop() };
    },
  };
}

export const podeFalar = () => typeof speechSynthesis !== 'undefined';
export function falar(t: string) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(t);
  u.lang = 'pt-BR';
  speechSynthesis.speak(u);
}
