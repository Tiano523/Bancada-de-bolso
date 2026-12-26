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

/** Demonstração: junta tudo em um único HTML, sem arquivos externos. */
function arquivoUnico(): Plugin {
  return {
    name: 'arquivo-unico', apply: 'build', enforce: 'post',
    generateBundle(_o, pacote) {
      const html = Object.values(pacote).find((f) => f.fileName.endsWith('.html'));
      if (html?.type !== 'asset') return;
      let js = '', css = '';
      for (const [nome, f] of Object.entries(pacote)) {
        if (f.type === 'chunk') js += f.code; else if (nome.endsWith('.css')) css += f.source; else continue;
        delete pacote[nome];
      }
      html.source = String(html.source)
        .replace(/<link rel="(manifest|icon|apple-touch-icon|stylesheet)"[^>]*>\s*/g, '').replace(/<script type="module"[^>]*><\/script>\s*/g, '')
        .replace('</title>', '</title>\n<meta name="claude:search" content="Assistente de bancada para suporte em informática, em português. A pessoa descreve um problema ou tarefa e recebe um teste seguro por vez, com hipóteses, bloqueio antes de apagar dados e resumo editável. Tem guias, busca, histórico e casos de treino. Tela azul-cobalto, pensada para celular.">')
        .replace('</head>', () => `<style>${css}</style>\n</head>`)
        .replace('</body>', () => `<script type="module">${js.replaceAll('</script', '<\\/script')}</script></body>`);
    },
  };
}

const demo = process.env.VITE_DEMO === '1';
export default defineConfig({
  root: 'app', base: './',
  plugins: [react(), demo ? arquivoUnico() : semInternet()],
  publicDir: demo ? false : 'public',
  build: { outDir: demo ? '../dist-demo' : '../dist', emptyOutDir: true, chunkSizeWarningLimit: 2000, assetsInlineLimit: demo ? 1e8 : 4096, rolldownOptions: demo ? { output: { codeSplitting: false } } : {} },
  server: { host: true, fs: { allow: ['..'] }, proxy: { '/api': 'http://localhost:8787' } },
  test: { root: '.', include: ['testes/**/*.test.ts'], environment: 'node' },
} as Parameters<typeof defineConfig>[0]);
