/** Percurso no aplicativo instalado: conta, frase que falhava, foto, fechar e reabrir, sem rede, microfone negado, câmera, girar e modo escuro. */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { _android } from 'playwright-core';

const PKG = 'app.faropc';
const adb = (...a) => execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 5e7 });
const sh = (c) => adb('shell', c);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const resultados = [];
const ok = (nome, passou, obtido) => { resultados.push({ nome, passou: Boolean(passou), obtido }); console.log(passou ? 'PASSOU' : 'FALHOU', nome, '|', String(obtido).slice(0, 300)); };
const foto = (n) => writeFileSync(`saida-teste/${n}.png`, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 5e7 }));

const [aparelho] = await _android.devices();
let p;
async function abrir() {
  sh(`am start -n ${PKG}/.MainActivity`);
  p = await (await aparelho.webView({ pkg: PKG }, { timeout: 60000 })).page();
  p.setDefaultTimeout(30000);
  await p.emulateMedia({ colorScheme: null }); // sem isto o Playwright força o tema claro
}
const respostas = () => p.locator('.faro-diz').count();
const enviar = async () => { const n = await respostas(); await p.click('.ferramentas-msg .principal'); await p.waitForFunction((k) => document.querySelectorAll('.faro-diz').length > k, n); };
async function etapa(nome, f) { try { await f(); } catch (e) { ok(nome, false, e.message.split('\n')[0]); foto(`erro-${resultados.length}`); } }

await abrir();
await etapa('Abre direto na conversa', async () => { await p.waitForSelector('.abertura h2'); ok('Abre direto na conversa', (await p.innerText('.abertura h2')).includes('O que aconteceu'), await p.innerText('.abertura h2')); await espera(1500); foto('01-abertura'); });
await etapa('Conexão HTTPS e conta', async () => {
  await p.click('[aria-label=Menu]'); await p.click('text=Conta e servidor');
  await p.fill('input[inputmode=url]', 'https://10.0.2.2:8443'); 
  // A rede do emulador pode demorar a subir depois da partida. Tenta de novo, como a pessoa faria.
  for (let i = 0; ; i++) { await p.click('text=Testar conexão'); try { await p.waitForSelector('text=Conexão funcionando', { timeout: 15000 }); break; } catch (e) { if (i === 7) throw e; } }
  await p.click('text=Criar conta'); await p.fill('[name=login]', 'pessoa-teste'); await p.fill('[name=senha]', 'senha-de-teste-1'); await p.fill('[name=convite]', 'convite-de-teste');
  await p.click('form:has([name=login]) .principal'); await p.waitForSelector('text=Conectado como');
  ok('Conexão HTTPS e conta', true, await p.innerText('.pagina > p')); foto('02-conta');
});
await etapa('Botão voltar do Android', async () => { // O primeiro toque pode só fechar o teclado.
  let n = 0; while (n < 4 && !(await p.locator('.escrever').count())) { sh('input keyevent 4'); n++; await espera(1200); }
  ok('Botão voltar do Android', await p.locator('.escrever').count(), `voltou à conversa em ${n} toques`); });
await etapa('Frase que falhava', async () => {
  await p.fill('.escrever textarea', 'Meu PC não inicia, fica com a tela carregando'); await enviar();
  const t = await p.innerText('.faro-diz'); ok('Frase que falhava', !/áudio|som\b/i.test(t) && /tela ele fica|parado/i.test(t), t.replace(/\n+/g, ' ')); await espera(500); foto('03-frase');
});
await etapa('Foto da galeria', async () => {
  const png = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 400; const x = c.getContext('2d'); x.fillRect(0, 0, 640, 400); x.fillStyle = '#0078d7'; for (const [a, b] of [[270, 120], [322, 120], [270, 172], [322, 172]]) x.fillRect(a, b, 48, 48); return c.toDataURL('image/png').split(',')[1]; });
  await p.setInputFiles('[data-origem=galeria]', { name: 'tela.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await p.waitForSelector('.anexos img'); await espera(800); foto('04-rascunho'); await enviar();
  const t = await p.locator('.troca').last().innerText(); ok('Foto da galeria', /não foi analisada/.test(t), t.replace(/\n+/g, ' ')); foto('05-foto');
});
await etapa('Câmera abre', async () => {
  await espera(1500);
  // A câmera do sistema só abre com toque de verdade. O lugar do botão vem da árvore de acessibilidade do Android.
  const jan = () => sh('dumpsys activity activities | grep -E "topResumedActivity" | head -1').trim();
  let m = null;
  for (let i = 0; i < 4 && !m; i++) { sh('uiautomator dump /sdcard/j.xml'); m = /="Tirar foto"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(sh('cat /sdcard/j.xml')); if (!m) await espera(1500); }
  if (!m) throw new Error('botão da câmera não apareceu na acessibilidade');
  sh(`input tap ${(+m[1] + +m[3]) / 2 | 0} ${(+m[2] + +m[4]) / 2 | 0}`); await espera(5000);
  const j = jan();
  foto('06-camera'); ok('Câmera abre', !j.includes(PKG), j); sh('input keyevent 4'); await espera(1500); if (!jan().includes(PKG)) sh('input keyevent 4'); await espera(1000);
});
await etapa('Fechar e reabrir', async () => {
  const antes = await p.locator('.troca').count();
  await p.fill('.escrever textarea', 'rascunho que não pode sumir'); await espera(700);
  sh(`am force-stop ${PKG}`); await espera(1500); await abrir(); await p.waitForSelector('.troca'); await espera(1500);
  const depois = await p.locator('.troca').count(), r = await p.inputValue('.escrever textarea');
  ok('Fechar e reabrir', antes === depois && r === 'rascunho que não pode sumir', `${antes} mensagens antes, ${depois} depois; rascunho: ${r}`); foto('07-reaberto');
});
await etapa('Sem rede e volta', async () => {
  sh('cmd connectivity airplane-mode enable'); await espera(3000);
  await p.fill('.escrever textarea', 'continua carregando no símbolo do Windows'); await enviar();
  const t = await p.locator('.troca').last().innerText(); foto('08-sem-rede');
  ok('Sem rede responde', /Modo offline/.test(t) && /Ainda não enviado/.test(t), t.replace(/\n+/g, ' '));
  sh(`am force-stop ${PKG}`); await espera(1500); await abrir(); await p.waitForSelector('.troca'); ok('Reabre sem rede', (await p.locator('.troca').count()) === 3, await p.locator('.troca').count());
  sh('cmd connectivity airplane-mode disable'); await p.waitForFunction(() => !document.body.innerText.includes('Ainda não enviado'), null, { timeout: 60000 });
  const s = await p.evaluate(async () => { const r = await fetch(`${localStorage.getItem('faropc-servidor')}/api/atendimentos/${localStorage.getItem('faropc-conversa')}`, { headers: { authorization: `Bearer ${localStorage.getItem('faropc-sessao')}` } }); return (await r.json()).mensagens.map((m) => m.envio.texto || 'foto'); });
  ok('Fila sobe sem duplicar', s.length === 3, JSON.stringify(s));
});
await etapa('Microfone negado', async () => {
  await p.click('[aria-label=Falar]'); await espera(2500); foto('09-microfone');
  sh('uiautomator dump /sdcard/j.xml'); const x = sh('cat /sdcard/j.xml');
  const m = /permission_deny[a-z_]*button"[^>]*bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/.exec(x);
  if (m) { sh(`input tap ${(+m[1] + +m[3]) / 2 | 0} ${(+m[2] + +m[4]) / 2 | 0}`); await espera(1500); }
  const t = await p.innerText('.escrever'); await p.fill('.escrever textarea', 'ainda consigo digitar');
  ok('Microfone negado', /não foi autorizado|não está disponível/.test(t), `${m ? 'negado na caixa do Android' : 'sem caixa de permissão'}: ${t.replace(/\n+/g, ' ')}`);
});
await etapa('Girar', async () => {
  await p.evaluate(() => document.activeElement.blur()); sh('settings put system accelerometer_rotation 0'); sh('settings put system user_rotation 1'); await espera(3500); foto('10-deitado');
  const l = await p.evaluate(() => ({ sobra: document.documentElement.scrollWidth - innerWidth, fundo: innerHeight - document.querySelector('.escrever').getBoundingClientRect().bottom, texto: document.querySelector('.escrever textarea').value }));
  ok('Girar', l.sobra <= 0 && Math.abs(l.fundo) < 2 && l.texto === 'ainda consigo digitar', JSON.stringify(l)); sh('settings put system user_rotation 0'); await espera(1500);
});
await etapa('Modo escuro', async () => {
  sh('cmd uimode night yes'); sh(`am force-stop ${PKG}`); await espera(1500); await abrir(); await p.waitForSelector('.troca'); await espera(1500); foto('11-escuro');
  const cor = await p.evaluate(() => getComputedStyle(document.body).backgroundColor); ok('Modo escuro', cor === 'rgb(9, 23, 41)', cor);
});
writeFileSync('saida-teste/resultados.json', JSON.stringify(resultados, null, 1));
await aparelho.close();
process.exit(resultados.every((r) => r.passou) ? 0 : 1);
