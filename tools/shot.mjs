// node tools/shot.mjs out.png '{"p":[..],"l":[..]}' ... [--q=high] [--size=960x540]
import { createRequire } from 'module'; import http from 'http'; import fs from 'fs'; import path from 'path'; import { fileURLToPath, pathToFileURL } from 'url';
const require = createRequire(process.env.PW || import.meta.url); const { chromium } = require('playwright');
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url))), T = { html: 'text/html', js: 'text/javascript', css: 'text/css', woff2: 'font/woff2', md: 'text/plain' };
const srv = http.createServer((q, s) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { if (e) { s.writeHead(404); s.end(); } else { s.writeHead(200, { 'cache-control': 'no-store', 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); s.end(d); } }); }).listen(0);
const port = await new Promise(r => srv.on('listening', () => r(srv.address().port)));
const a = process.argv.slice(2), opt = Object.fromEntries(a.filter(x => x.startsWith('--')).map(x => x.slice(2).split('='))), pos = a.filter(x => !x.startsWith('--'));
const [w, h] = (opt.size || '960x540').split('x').map(Number);
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('console', m => console.log('[c]', m.text().slice(0, 1500))); p.on('pageerror', e => { console.log('[err]', e.message, (e.stack || '').slice(0, 900)); process.exit(1); });
await p.goto(`http://localhost:${port}/tools/${opt.page || 'preview.html'}?q=${opt.q || 'high'}`); await p.waitForFunction('window.ready', null, { timeout: 240000 });
for (let i = 0; i < pos.length; i += 2) { const t = Date.now(); console.log(pos[i], JSON.stringify(await p.evaluate(o => window.shot(o), JSON.parse(pos[i + 1]))), Date.now() - t, 'ms'); const u = await p.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', .9)); fs.writeFileSync(pos[i], Buffer.from(u.split(',')[1], 'base64')); }
await b.close(); srv.close();
