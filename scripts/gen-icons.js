// İkon kaydını üretir: yalnızca kullanılan Lucide ikonları bundle'a girer.
// Yeni ikon gerekirse ICONS listesine ekleyip `node scripts/gen-icons.js` çalıştırın.
const fs = require('fs');
const path = require('path');
const ICONS = `coffee leaf trophy qr-code scan-line gift play hand-heart x chevron-left chevron-right chevron-down chevron-up check check-check
user-plus sun sunset moon message-square-text medal map-pin croissant crown cake-slice cake bell bell-off volume-2 volume-x layout-grid
vibrate route tree-deciduous sprout utensils utensils-crossed share-2 send refresh-cw search log-out lock layers info history heart ghost
pointer flame clock credit-card id-card bird arrow-up-right arrow-right arrow-left circle-user user users phone navigation star sparkles house
gamepad-2 rocket settings cup-soda glass-water citrus cookie award ticket wallet percent calendar-days calendar store minus plus circle-check
triangle-alert inbox flashlight flashlight-off camera smartphone shield-check file-text circle-help mail blocks puzzle timer zap bean milk
ice-cream-cone sandwich soup message-circle thumbs-up external-link badge-check gem hourglass map pen-line eye trash-2 list copy ellipsis
circle-x leafy-green wheat tag receipt party-popper hand-coins coins target keyboard bookmark sparkle flower-2 trees mountain
scan-qr-code beer pizza hamburger ferris-wheel dices rotate-cw ticket-percent
eye-off wifi-off key-round user-x scroll-text at-sign megaphone shield log-in`.split(/\s+/).filter(Boolean);
const pascal = (n) => n.split('-').map((s) => s[0].toUpperCase() + s.slice(1)).join('');
const lines = ICONS.map((n) => `import ${pascal(n)} from 'lucide-react-native/icons/${n}';`);
const out = `// OTOMATİK ÜRETİLDİ — scripts/gen-icons.js
${lines.join('\n')}

export const LUCIDE = {
${ICONS.map((n) => `  '${n}': ${pascal(n)},`).join('\n')}
};
`;
fs.writeFileSync(path.join(__dirname, '../src/components/icons.generated.js'), out);
console.log(ICONS.length, 'ikon');
