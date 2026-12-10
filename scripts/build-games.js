#!/usr/bin/env node
/* Oyun HTML derleyicisi.
 * games-src/games/<id>.js  +  games-src/shell.{js,css}  +  seçilen sesler (base64)
 *   → src/games/html/<id>.js   (uygulamanın WebView'e verdiği string)
 *   → games-src/dist/<id>.html (tarayıcıda test için)
 * Kullanım: node scripts/build-games.js [id ...]
 * Her oyun dosyasının ilk satırlarında:  // @sounds click,coin,wood
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'games-src');
const OUT = path.join(ROOT, 'src', 'games', 'html');
const DIST = path.join(SRC, 'dist');
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(DIST, { recursive: true });

// Playfair Display 800 alt kümesi (hizalı rakamlar kalıcı): Georgia'nın eski stil rakamlarına düşmesin
const fontFile = path.join(SRC, 'fonts', 'playfair-800.woff2');
const fontFace = fs.existsSync(fontFile)
  ? `@font-face{font-family:"Playfair Display";font-style:normal;font-weight:100 900;font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(fontFile).toString('base64')}) format("woff2")}\n`
  : '';
const css = fontFace + fs.readFileSync(path.join(SRC, 'shell.css'), 'utf8');
const shell = fs.readFileSync(path.join(SRC, 'shell.js'), 'utf8');
const BASE_SOUNDS = ['click', 'select', 'tick', 'win', 'gameover', 'record'];

const BODY = `
<canvas id="c"></canvas>
<div id="hud" class="hidden">
  <div class="hgroup"><div class="hbtn" id="back"><svg viewBox="0 0 24 24"><path d="M15 18l-6-6 6-6"/></svg></div></div>
  <div id="scorebox"><div id="score">0</div><div id="sub"><span class="chip" id="bestchip">EN İYİ 0</span><span class="chip" id="extrachip" style="display:none"></span></div></div>
  <div class="hgroup"><div class="hbtn" id="mute"></div><div class="hbtn" id="pause"></div></div>
</div>
<div id="toast"></div>
<div id="count"></div>
<div class="ov" id="ov-menu"><div class="card">
  <div class="logo"><svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="#F7F3EA" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19 13 11"/></svg></div>
  <div class="eyebrow" id="m-eyebrow"></div>
  <div class="ttl" id="m-title"></div>
  <div class="tag" id="m-tag"></div>
  <div class="howto" id="m-howto"></div>
  <div class="bestline" id="m-best"></div>
  <button class="btn" id="m-play"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" style="vertical-align:-2px"><path d="M7 4.5v15l12-7.5z"/></svg>&nbsp; Oyna</button>
  <button class="btn ghost" id="m-exit">Oyunlara dön</button>
</div></div>
<div class="ov" id="ov-pause"><div class="card">
  <div class="eyebrow">MOLA</div>
  <div class="ttl">Bir yudum ara</div>
  <div class="tag">Hazır olduğunda kaldığın yerden devam et.</div>
  <button class="btn" id="p-resume">Devam et</button>
  <button class="btn ghost" id="p-restart">Yeniden başla</button>
  <button class="btn ghost" id="p-exit">Oyundan çık</button>
</div></div>
<div class="ov" id="ov-over"><div class="card">
  <div class="eyebrow" id="o-title">Oyun Bitti</div>
  <div class="big" id="o-score">0</div>
  <div class="ribbon" id="o-ribbon">★ YENİ REKOR ★</div>
  <div class="bestline" id="o-best"></div>
  <div class="stats" id="o-stats"></div>
  <div class="reward" id="o-reward"><i><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#E3CB9A" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v2M14 2v2M6 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/></svg></i><span>Her ay bu oyunda <b>1. olan ücretsiz kahve</b> kazanır. Skorun liderlik tablosuna işlendi!</span></div>
  <button class="btn" id="o-again"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>&nbsp; Tekrar oyna</button>
  <button class="btn ghost" id="o-exit">Oyunlara dön</button>
</div></div>`;

function build(id) {
  const file = path.join(SRC, 'games', id + '.js');
  const code = fs.readFileSync(file, 'utf8');
  const m = code.match(/@sounds\s+([\w, ]+)/);
  const names = new Set(BASE_SOUNDS);
  if (m) m[1].split(',').map((s) => s.trim()).filter(Boolean).forEach((s) => names.add(s));
  const snd = {};
  for (const n of names) {
    const p = path.join(SRC, 'sounds', n + '.m4a');
    if (!fs.existsSync(p)) throw new Error(`[${id}] ses bulunamadı: ${n}`);
    snd[n] = fs.readFileSync(p).toString('base64');
  }
  // görseller: // @images ad=klasör/dosya.png, ad2=...   (games-src/images altında)
  const im = code.match(/@images\s+([^\n]+)/);
  const img = {};
  if (im) {
    for (const pair of im[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      const [k, rel] = pair.split('=').map((s) => s.trim());
      const p = path.join(SRC, 'images', rel);
      if (!fs.existsSync(p)) throw new Error(`[${id}] görsel bulunamadı: ${rel}`);
      const ext = path.extname(p).slice(1).toLowerCase();
      img[k] = `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,` + fs.readFileSync(p).toString('base64');
    }
  }
  // paralaks setleri: // @bg forest, sky-day   → images/bg/<set>/1..n.png  → S.img['bg:<set>:<n>']
  const bgm = code.match(/@bg\s+([^\n]+)/);
  if (bgm) {
    for (const set of bgm[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      const dir = path.join(SRC, 'images', 'bg', set);
      if (!fs.existsSync(dir)) throw new Error(`[${id}] arka plan seti bulunamadı: ${set}`);
      fs.readdirSync(dir).filter((f) => /^\d+\.png$/.test(f)).sort((a, b) => parseInt(a, 10) - parseInt(b, 10)).forEach((f) => {
        img[`bg:${set}:${parseInt(f, 10)}`] = 'data:image/png;base64,' + fs.readFileSync(path.join(dir, f)).toString('base64');
      });
    }
  }
  // parçacık dokuları: // @fx star6, circle5   → images/fx/<ad>.png → S.img['fx:<ad>']
  const fxm = code.match(/@fx\s+([^\n]+)/);
  if (fxm) {
    for (const n of fxm[1].split(',').map((s) => s.trim()).filter(Boolean)) {
      const p = path.join(SRC, 'images', 'fx', n + '.png');
      if (!fs.existsSync(p)) throw new Error(`[${id}] efekt dokusu bulunamadı: ${n}`);
      img['fx:' + n] = 'data:image/png;base64,' + fs.readFileSync(p).toString('base64');
    }
  }
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover">
<title>${id}</title><style>${css}</style></head><body>${BODY}
<script>window.__SND=${JSON.stringify(snd)};window.__IMG=${JSON.stringify(img)};window.__INIT=Object.assign({id:${JSON.stringify(id)}},window.__INIT||{});</script>
<script>${shell}</script>
<script>${code}</script>
</body></html>`;
  // RN tarafı __INIT'i en başa enjekte eder: "<!--INIT-->" işaretçisi
  const withMarker = html.replace('<head>', '<head><!--INIT-->');
  fs.writeFileSync(path.join(OUT, id + '.js'), '// OTOMATİK ÜRETİLDİ — düzenleme: games-src/games/' + id + '.js, sonra `npm run build:games`\nexport default ' + JSON.stringify(withMarker) + ';\n');
  fs.writeFileSync(path.join(DIST, id + '.html'), html);
  console.log(`✓ ${id}  (${(withMarker.length / 1024).toFixed(0)} KB, ${names.size} ses, ${Object.keys(img).length} görsel)`);
}

let ids = process.argv.slice(2);
if (!ids.length) ids = fs.readdirSync(path.join(SRC, 'games')).filter((f) => f.endsWith('.js')).map((f) => f.replace(/\.js$/, ''));
let failed = false;
for (const id of ids) {
  try { build(id); } catch (e) { failed = true; console.error('✗', id, e.message); }
}
// index dosyası
const all = fs.readdirSync(OUT).filter((f) => f.endsWith('.js') && f !== 'index.js').map((f) => f.replace(/\.js$/, ''));
const camel = (s) => s.replace(/-(\w)/g, (_, c) => c.toUpperCase());
fs.writeFileSync(path.join(OUT, 'index.js'), '// OTOMATİK ÜRETİLDİ\n' + all.map((id) => `import ${camel(id)} from './${id}';`).join('\n') + '\n\nexport const GAME_HTML = {\n' + all.map((id) => `  '${id}': ${camel(id)},`).join('\n') + '\n};\n');
process.exit(failed ? 1 : 0);
