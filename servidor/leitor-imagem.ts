/** Preparo de fotos no servidor: gira, limita o tamanho, remove metadados, cobre dados identificáveis e faz uma segunda leitura de códigos. */
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import jsQR from 'jsqr';
import sharp from 'sharp';
import { codigosEm } from '../compartilhado/politica';

const req = createRequire(import.meta.url);
const SENSIVEL = /service ?tag|express service|serial|\bs\/?n\b|n[úu]mero de s[ée]rie|validation ?:?|product key|recovery key|chave de recupera|\b\d{6}(-\d{6}){3,}/i;
type Leitor = Awaited<ReturnType<(typeof import('tesseract.js'))['createWorker']>>;
let leitor: Promise<Leitor> | null = null;
async function criar(): Promise<Leitor> {
  const { createWorker } = await import('tesseract.js');
  return createWorker('eng', 1, { langPath: join(dirname(req.resolve('@tesseract.js-data/eng/package.json')), '4.0.0_best_int'), gzip: true, cacheMethod: 'none' });
}
export async function fecharLeitor() { if (leitor) await (await leitor).terminate(); leitor = null; }

export interface FotoPronta { jpeg: Buffer; codigos: string[] | null; cobertas: number }
type Caixa = { left: number; top: number; width: number; height: number };

export async function prepararFoto(entrada: Buffer): Promise<FotoPronta> {
  const base = await sharp(entrada, { limitInputPixels: 60_000_000 }).rotate().resize(2000, 2000, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).toBuffer({ resolveWithObject: true });
  const { width: w, height: h } = base.info;
  const caixas: Caixa[] = [];
  let codigos: string[] | null = null;
  const rgba = await sharp(base.data).ensureAlpha().raw().toBuffer();
  const qr = jsQR(new Uint8ClampedArray(rgba), w, h);
  if (qr) { const ps = Object.values(qr.location) as { x: number; y: number }[]; caixas.push(caixa(Math.min(...ps.map((p) => p.x)) - 8, Math.min(...ps.map((p) => p.y)) - 8, Math.max(...ps.map((p) => p.x)) + 8, Math.max(...ps.map((p) => p.y)) + 8, w, h)); }
  try {
    // Fonte pequena fotografada de tela lê melhor ampliada e em cinza.
    const k = Math.max(1, Math.min(3, 2600 / Math.max(w, h)));
    const cinza = await sharp(base.data).resize(Math.round(w * k)).greyscale().normalise().png().toBuffer();
    leitor ??= criar();
    const { data } = await (await leitor).recognize(cinza, {}, { text: true, blocks: true });
    codigos = codigosEm(data.text);
    for (const l of (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))) {
      const m = SENSIVEL.exec(l.text);
      if (!m || codigosEm(l.text).length) continue;
      // Cobre do rótulo até o fim da linha; o restante da tela continua legível.
      const ini = l.words.find((_, i) => l.text.indexOf(l.words[i]!.text) >= m.index) ?? l.words[0];
      caixas.push(caixa((ini?.bbox.x0 ?? l.bbox.x0) / k - 4, l.bbox.y0 / k - 4, l.bbox.x1 / k + 4, l.bbox.y1 / k + 4, w, h));
    }
  } catch (e) { leitor = null; console.error('[ocr]', (e as Error).message); }
  const jpeg = await sharp(base.data).composite(caixas.map((c) => ({ input: { create: { width: c.width, height: c.height, channels: 3 as const, background: '#000' } }, left: c.left, top: c.top }))).jpeg({ quality: 88 }).toBuffer();
  return { jpeg, codigos, cobertas: caixas.length };
}
function caixa(x0: number, y0: number, x1: number, y1: number, w: number, h: number): Caixa {
  const left = Math.max(0, Math.floor(x0)), top = Math.max(0, Math.floor(y0));
  return { left, top, width: Math.max(1, Math.min(w, Math.ceil(x1)) - left), height: Math.max(1, Math.min(h, Math.ceil(y1)) - top) };
}
