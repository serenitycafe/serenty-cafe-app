// assets/games/*.jpg dosyalarından src/games/previews.js üretir
const fs = require('fs');
const path = require('path');
const dir = path.join(__dirname, '..', 'assets', 'games');
const ids = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).map((f) => f.slice(0, -4)) : [];
const body = ids.map((id) => `  '${id}': require('../../assets/games/${id}.jpg'),`).join('\n');
fs.writeFileSync(path.join(__dirname, '..', 'src', 'games', 'previews.js'), `// OTOMATİK ÜRETİLDİ (scripts/write-previews.js) — oyunların kendisinden alınmış önizlemeler\nexport const GAME_PREVIEWS = {\n${body}\n};\n`);
console.log('previews:', ids.join(', '));
