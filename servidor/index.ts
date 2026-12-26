import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { horarioAtual, ligarAgendador } from './agendador';
import { limparAnexos } from './conversas';
import { lerConfig } from './config';
import { montar } from './montar';
import { criarApp } from './rotas';

const cfg = lerConfig();
const deps = await montar(cfg);
const app = criarApp(deps, cfg);
if (existsSync('dist')) {
  app.use('/*', serveStatic({ root: './dist', onFound: (p, c) => { if (/sw\.js$|index\.html$/.test(p)) c.header('Cache-Control', 'no-cache'); } }));
  app.get('*', serveStatic({ path: './dist/index.html' }));
}
const horario = await horarioAtual(deps, cfg);
serve({ fetch: app.fetch, port: cfg.porta, hostname: cfg.host }, () => {
  const ips = Object.values(networkInterfaces()).flat().filter((i) => i?.family === 'IPv4' && !i.internal).map((i) => i!.address);
  console.log(`\nFaroPC no ar
  Neste PC:     http://localhost:${cfg.porta}
${ips.map((ip) => `  Mesma rede:   http://${ip}:${cfg.porta}`).join('\n')}
  Convite:      ${cfg.codigo}   (pedido uma vez, ao criar a conta)
  Banco:        ${deps.banco.c.tipo === 'postgres' ? 'PostgreSQL' : `PostgreSQL embutido em ${cfg.pasta}/pg`}
  IA:           ${deps.ia ? `ligada (${cfg.modelo}), até US$ ${cfg.limiteDia}/dia e US$ ${cfg.limiteMes}/mês` : 'desligada (defina ANTHROPIC_API_KEY no .env)'}
  Atualização:  ${cfg.agendador ? `todo dia às ${horario} (${cfg.fuso})` : 'desligada'}
  Para instalar no celular com voz e uso offline é preciso HTTPS. Veja docs/INSTALAR.md.\n`);
});
const limpar = () => void limparAnexos(deps.banco.c).catch((e: Error) => console.error('[anexos]', e.message));
limpar(); setInterval(limpar, 600_000);
if (cfg.agendador) ligarAgendador(deps, cfg);
