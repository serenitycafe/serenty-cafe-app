// Oyun afişleri (key-art), müşterinin verdiği görsellerden: assets/games/posters/
// <id>.jpg      750×1000 (3:4) — oyun kartları
// <id>-wide.jpg 1280×720 (16:9) — "Ayın oyunu", ana sayfa Arcade kartı
// Afişlerde metin yok; başlıklar native çizilir (erişilebilirlik + Dynamic Type).
const ids = ['bean-chase', 'blocks', 'jet-barista', 'parrot', 'spoon-hit', 'stack'];

export const GAME_POSTER_ART = {
  'bean-chase': require('../../assets/games/posters/bean-chase.jpg'),
  'blocks': require('../../assets/games/posters/blocks.jpg'),
  'jet-barista': require('../../assets/games/posters/jet-barista.jpg'),
  'parrot': require('../../assets/games/posters/parrot.jpg'),
  'spoon-hit': require('../../assets/games/posters/spoon-hit.jpg'),
  'stack': require('../../assets/games/posters/stack.jpg'),
};

export const GAME_POSTER_ART_WIDE = {
  'bean-chase': require('../../assets/games/posters/bean-chase-wide.jpg'),
  'blocks': require('../../assets/games/posters/blocks-wide.jpg'),
  'jet-barista': require('../../assets/games/posters/jet-barista-wide.jpg'),
  'parrot': require('../../assets/games/posters/parrot-wide.jpg'),
  'spoon-hit': require('../../assets/games/posters/spoon-hit-wide.jpg'),
  'stack': require('../../assets/games/posters/stack-wide.jpg'),
};

// geriye uyum: eski adlar aynı görsellere işaret eder
export const GAME_POSTERS = GAME_POSTER_ART;
export const GAME_POSTERS_WIDE = GAME_POSTER_ART_WIDE;
export const POSTER_IDS = ids;
