// Buduje ikony i podglad.html (wszystko w jednym pliku, z przykładowymi danymi).
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const R = f => fs.readFileSync(f, 'utf8');
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%"><rect width="100" height="100" fill="#1f7a4d"/><path d="M22 69H78" stroke="#9fd3b6" stroke-width="5" stroke-linecap="round"/><path d="M22 34C36 34 40 53 54 53H78" fill="none" stroke="#fff" stroke-width="9" stroke-linecap="round"/></svg>`;
const b = await chromium.launch(), p = await b.newPage();
for (const s of [180, 192, 512]) { await p.setViewportSize({ width: s, height: s }); await p.setContent(`<style>*{margin:0}svg{display:block}</style>${svg}`); await p.screenshot({ path: `icons/icon-${s}.png` }); }
await b.close();
const names = f => [...R(f).matchAll(/^export (?:async )?(?:const|function) (\w+)/gm)].map(m => m[1]);
const strip = f => R(f).replace(/^import .*$/gm, '').replace(/^export /gm, '');
const mod = (f, pre = '') => `(()=>{${pre}\n${strip(f)}\nreturn{${names(f)}}})()`;
const js = `globalThis.ROWNO_DEMO=true;\nconst L=${mod('logic.js')};\nconst {store}=${mod('store.js', 'const{merge}=L;')};\nconst {syncNow,syncSoon,status,exchange,makeCode,readCode,cleanUrl,cleanKey,URL_RE}=${mod('sync.js')};\nconst {drawChart,kg,shortDate}=${mod('chart.js', 'const{dayNum,addDays}=L;')};\nconst {pushSupported,pushOn,deviceId,enablePush,renewPush,disablePush,shareWithWorker}=${mod('push.js')};\n${strip('app.js')}`;
fs.writeFileSync('podglad.html', R('index.html').replace(/<meta http-equiv.*\n/, '').replace(/<link rel="(manifest|icon|apple-touch-icon)".*\n/g, '')
  .replace('<link rel="stylesheet" href="style.css">', () => `<style>${R('style.css')}</style>`)
  .replace('<script type="module" src="app.js"></script>', () => `<script>(()=>{${js.replace(/<\/script/g, '<\\/script')}})()</script>`).replace('<title>Równo', '<title>Równo – podgląd'));
