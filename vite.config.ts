import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

/** Gera o sw.js com a lista de arquivos da versão, para abrir sem internet. */
function semInternet(): Plugin {
  return {
    name: 'sem-internet', apply: 'build',
    generateBundle(_o, pacote) {
      const lista = ['./', './manifest.webmanifest', './icone.svg', './icone-192.png', './icone-512.png', ...Object.keys(pacote).filter((f) => !f.endsWith('.html')).map((f) => `./${f}`)];
      const versao = createHash('sha256').update(lista.join() + readFileSync('app/index.html', 'utf8')).digest('hex').slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync('app/sw.modelo.js', 'utf8').replace('__LISTA__', JSON.stringify(lista)).replace('__VERSAO__', versao) });
    },
  };
}

export default defineConfig({
  root: 'app', base: './',
  plugins: [react(), semInternet()],
  publicDir: 'public',
  build: { outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000, assetsInlineLimit: 4096 },
  server: { host: true, fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:8787' } },
  test: { root: '.', include: ['testes/**/*.test.ts'], environment: 'node' },
} as Parameters<typeof defineConfig>[0]);
