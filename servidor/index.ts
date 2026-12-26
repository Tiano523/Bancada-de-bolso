import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { ligarAgendador } from './agendador';
import { lerConfig } from './config';
import { montar } from './montar';
import { criarApp } from './rotas';

const cfg = lerConfig();
const deps = montar(cfg);
const app = criarApp(deps, cfg);
if (existsSync('dist')) {
  app.use('/*', serveStatic({ root: './dist', onFound: (p, c) => { if (/sw\.js$|index\.html$/.test(p)) c.header('Cache-Control', 'no-cache'); } }));
  app.get('*', serveStatic({ path: './dist/index.html' }));
}
serve({ fetch: app.fetch, port: cfg.porta, hostname: cfg.host }, () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i?.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\nBancada de Bolso no ar
  Neste PC:     http://localhost:${cfg.porta}/#codigo=${cfg.codigo}
${ips.map((ip) => `  Mesma rede:   http://${ip}:${cfg.porta}/#codigo=${cfg.codigo}`).join('\n')}
  Código:       ${cfg.codigo}
  IA:           ${deps.ia ? `ligada (${cfg.modelo}), até US$ ${cfg.limiteDia}/dia e US$ ${cfg.limiteMes}/mês` : 'desligada (defina ANTHROPIC_API_KEY no .env)'}
  Atualização:  ${cfg.agendador ? `todo dia às ${deps.banco.meta('horario') ?? cfg.horario} (${cfg.fuso})` : 'desligada'}
  Para instalar no celular com voz e uso offline é preciso HTTPS. Veja docs/INSTALAR.md.\n`);
});
if (cfg.agendador) ligarAgendador(deps, cfg);
