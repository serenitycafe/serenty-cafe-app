# Serenity Cafe oyunları

Her oyun tek bir HTML5 canvas sayfasıdır. Uygulama bu sayfayı `react-native-webview` ile (web'de iframe ile) açar.

```
games-src/shell.js / shell.css   ortak kabuk: canvas, HUD, menü/mola/bitiş ekranları, ses, efektler, köprü
games-src/games/<id>.js          oyunun kodu (yalnızca bu dosyayı düzenleyin)
games-src/sounds/*.m4a           Kenney (CC0) seslerinden seçilenler
scripts/build-games.js           derleyici: src/games/html/<id>.js ve games-src/dist/<id>.html üretir
```

Derlemek için: `npm run build:games` (tek oyun için: `node scripts/build-games.js stack`)

Referans uygulama: `games-src/games/stack.js`

## Oyun dosyası iskeleti

```js
// Oyun adı — kısa açıklama.
// @sounds wood,coin,error          <- kullanılacak sesler (games-src/sounds içindeki dosya adları)
(function () {
  var C = S.C;
  S.register({
    id: 'stack',                 // dosya adıyla aynı olmalı
    title: 'Latte Kulesi',
    eyebrow: 'DENGE & ZAMANLAMA',
    tagline: 'Tek cümlelik açıklama',
    howto: ['Kural 1', 'Kural 2', 'Kural 3'],
    init: function () {},        // bir kez çağrılır; S.W ve S.H hazırdır
    resize: function () {},      // ekran boyutu değişince
    reset: function () {},       // her yeni oyunda (S.start)
    update: function (dt) {},    // yalnızca S.state === 'play' iken; dt saniye cinsinden, en fazla 0.05
    idle: function (dt) {},      // isteğe bağlı: menü arkasındaki animasyon
    updateAfterOver: true,       // isteğe bağlı: oyun bittikten sonra da update çağrılsın (düşme animasyonu vb.)
    draw: function (ctx) {},     // her karede; tüm ekranı kendiniz boyayın (arka plan dahil)
    down: function (x, y) {}, move: function (x, y) {}, up: function (x, y) {},
    tap: function (x, y) {},     // kısa dokunuş
    swipe: function (dir) {},    // 'left' | 'right' | 'up' | 'down'
    key: function (k) {},        // klavye (web testi için): 'ArrowLeft', ' ' ...
    debug: function () {}        // isteğe bağlı: test botu için durum döndürür
  });
})();
```

## S API

| Ad | Açıklama |
|---|---|
| `S.W`, `S.H` | CSS piksel cinsinden ekran boyutu. ctx zaten DPR'a göre ölçeklenmiş |
| `S.hudH` | Üst HUD'un kapladığı yükseklik (yaklaşık 92 px + çentik). Önemli oyun öğelerini bunun altına yerleştirin |
| `S.insetBottom` | Alt güvenli alan |
| `S.C` | Palet: `green #2D5925`, `forest #193B24`, `sage #78936A`, `gold #C5A46D`, `cream #F7F3EA`, `white`, `olive #233026`, `border #DDE5D8`, `goldLight`, `greenLight`, `red`, `coffee`, `milk` |
| `S.font(px, weight, serif)` | Örnek: `ctx.font = S.font(20, 800, true)` |
| `S.rr(ctx, x, y, w, h, r)` | Köşeleri yuvarlatılmış dikdörtgen yolu (ardından fill/stroke) |
| `S.shade(hex, amt)` | Rengi açar (+) ya da koyulaştırır (−). Değer −1 ile 1 arası; sonuç rgb string |
| `S.alpha(hex, a)` | rgba string |
| `S.rand`, `S.randi`, `S.pick`, `S.clamp`, `S.lerp`, `S.ease.{outCubic,inOut,outBack,outElastic}` | Yardımcılar |
| `S.setScore(n, pop?)`, `S.addScore(d)`, `S.score` | HUD'daki skor. Her karede güncelliyorsanız `pop` için `false` verin |
| `S.hud(text, gold?)` | Skorun altındaki küçük bilgi çipi (ör. 'SEVİYE 3'). Gizlemek için `null` |
| `S.showScore(bool)` | Ortadaki skoru gizler ya da gösterir |
| `S.toast(title, small?, ms?)` | Ortada büyük duyuru (ör. 'SEVİYE 2') |
| `S.sfx(name, {vol, rate})` | Ses çalar. Yalnızca `@sounds` satırında listelenen ve temel sesler (click, select, tick, win, gameover, record) çalar |
| `S.tone(freq, dur, type, vol, slideTo)` | WebAudio ile sentez ses |
| `S.haptic('light' \| 'medium' \| 'heavy' \| 'success' \| 'error')` | Telefonu titretir |
| `S.shake(px, sec)`, `S.flash(color, alpha)` | Ekran sarsıntısı ve ekran parlaması |
| `S.burst(x, y, {n, colors, speed, life, size, gravity, angle, spread, shape:'circle' \| 'rect' \| 'leaf', drag})` | Parçacık patlaması. Koordinatlar ekran koordinatıdır. Parçacıklar `draw`'dan sonra otomatik çizilir |
| `S.floatText(x, y, text, color, size)` | Yukarı süzülen yazı |
| `S.gameOver({title, stats: [['Etiket', değer], ...], delay})` | Oyunu bitirir; skor kaydedilir ve uygulamaya iletilir. En fazla 3 stat verin |
| `S.state` | 'menu' \| 'play' \| 'pause' \| 'count' \| 'over' |
| `S.t` | Oyun süresi (saniye) |

Ses listesi (`games-src/sounds`): click, select, back, confirm, error, drop, tick, pluck, glass, toggle, maximize, scratch, coin, pep, power, powerBig, zap, laser, phaserDown, lowDown, threeTone, twoTone, tone, jump, spaceTrash, wood, woodHeavy, metal, metalHeavy, plate, glassHit, glassBreak, soft, punch, bell, tin, plank, generic, footstep, win, lose, record, levelup, gameover

## Kurallar
- Harici dosya, görsel ya da font yüklemeyin. Her şey canvas üzerinde prosedürel çizilir; çevrimdışı çalışmalıdır.
- Mobilde dikey ekran (yaklaşık 390x844) birincil hedeftir. Tüm ekran boyutlarına göre ölçekleyin.
- 60 fps hedefleyin. Her karede gereksiz gradient ya da shadowBlur oluşturmaktan kaçının; statik katmanları offscreen canvas'ta önbelleğe alın.
- Metinler Türkçedir.

## Görseller (sprite)
- Dosyaları `games-src/images/<oyun-id>/` altına koyun. Lisans bilgisini `games-src/images/LICENSES.md` dosyasına yazın.
- Oyun dosyasının başına şunu ekleyin: `// @images parrot=parrot/fly1.png, parrot2=parrot/fly2.png`
- Derleyici görselleri base64 olarak gömer. Kabuk, `game.init` çalışmadan önce bütün görsellerin yüklenmesini bekler.
- `S.img.<ad>` bir `HTMLImageElement` döndürür.
- `S.draw(ad, x, y, w, h, {rot, flip, alpha, sx, sy, sw, sh})` görseli merkezden çizer. `sx/sy/sw/sh` ile sprite sheet'ten kare seçilebilir.
- Boyut sınırı: her oyun için görsellerin toplamı en fazla ~250 KB olmalı. PNG'leri gereken çözünürlüğe küçültün (2x yeterli).

## Rekabet ve his
- `S.levelUp(seviye, etiket?, alt?)`: toast, levelup sesi, orta haptik ve hafif flaş. Zorluk her arttığında çağırın.
- `S.comboSfx(ses, n)`: art arda başarılarda perdesi yükselen ses.
- Oyun içinde rekor geçilince kabuk kendiliğinden toast, ses, haptik ve konfeti gösterir.
- Haptik türleri: `light`, `medium`, `heavy`, `soft`, `rigid`, `success`, `warning`, `error`, `select`. Hafif haptikler 45 ms'de bire seyreltilir.

## Paralaks arka plan, ışıltı, kombo yazısı, titreşim dizisi

**Başlık yönergeleri** (oyun dosyasının ilk satırlarında):

- `// @bg forest, sky-day`: `games-src/images/bg/<set>/1..n.png` katmanlarını gömer (1 en uzak). Setler: `sky-blue`, `sky-peach`, `sky-night`, `sky-day`, `sky-sunset`, `forest`, `meadow`, `mountain-night`, `city-warm`. Her katman 576×324 piksel sanatı; lisans: `images/bg/LICENSE.md`.
- `// @fx star6, star4, circle5, light1`: Kenney parçacık dokularını gömer (beyaz, 128 px). Ayrıca `spark5` ve `twirl2` var.

**API:**

- `var bg = S.parallax('forest', { factors, fit: 'height'|'cover', align: 'bottom'|'center'|'top', drift: [px/sn...], scale, alpha })`
  - Kaydırmak için `bg.x` (yatay) ya da `bg.y` (dikey) değerini artır.
  - Bulut kayması için her karede `bg.update(dt)` çağır.
  - Çizmek için `bg.draw(ctx[, {x, y, w, h}])`. Piksel sanatı keskin çizilir.
- `S.sparkle(x, y, { color, n, size, speed, ring, glow })`: toplama anı efekti. Parlayan merkez, genişleyen halka ve dönen yıldızlardan oluşur; `lighter` karışımıyla çizilir. `@fx` dokuları yoksa basit parçacığa düşer.
- `S.callout('SICAK SERİ', { sub: '×5', color, size, dur })`: ekranın tam ortasında beliren kombo yazısı. Ölçekle büyüyüp söner. Yalnızca en son yazı görünür, böylece yazılar üst üste binmez.
- `S.buzz(['light', 60, 'medium', 90, 'success'])`: araya milisaniye bekleme koyan titreşim dizisi. Kombo ve seviye anlarında tek titreşimden daha tatmin edici hissettirir.
- `S.tinted(name, color)`: beyaz bir dokunun renklendirilmiş kopyasını önbellekten verir.

**Mixkit sesleri** (`sounds/MIXKIT_LICENSE.md`):

| Ses | Kullanım |
|---|---|
| `flap` | kanat çırpışı |
| `sparkle` | ışıltılı toplama |
| `beanPick` | kısa çekirdek tıkı |
| `fairy` | peri ışıltısı |
| `chirp` | kuş cıvıltısı |
| `squawk` | papağan çığlığı |
| `coinWin` | kombo / ödül |
| `bonus` | bonus |
| `poof` | büyülü patlama |
| `fail` | kaybetme |
| `levelChime` | seviye zili |
