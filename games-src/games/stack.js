// Latte Kulesi — katmanları üst üste hizala (Stack türü).
// @sounds pluck,glass,drop,soft,coin,power,powerBig,error,plate,glassBreak,levelup,wood,sparkle,coinWin
// @bg forest, sky-sunset, sky-night
// @fx star6, star4, circle5, light1
(function () {
  var C = S.C;
  var L0 = 150, LAYER_H = 24;
  // ---------- zorluk eğrisi (n = yerleşen kat sayısı) ----------
  // Hız: 140 → 360 birim/sn, üstel yaklaşım (ilk katlar yumuşak, ~50. katta tavana yakın).
  var SPEED_MIN = 140, SPEED_MAX = 360, SPEED_K = 30, SPEED_HARD_CAP = 400;
  function speedFor(n) { return SPEED_MIN + (SPEED_MAX - SPEED_MIN) * (1 - Math.exp(-n / SPEED_K)); }
  // Mükemmel toleransı: ilk 12 katta cömert (6), 60. kata kadar 4'e iner.
  function tolFor(n) { return n < 12 ? 6 : Math.max(4, 6 - (n - 12) * (2 / 48)); }
  // Kayma mesafesi: 1.35·L0 → 1.6·L0 (50. kat)
  function rangeFor(n) { return L0 * (1.35 + 0.25 * Math.min(1, n / 50)); }
  // Hareket tipi: 20. kattan sonra bazı katlar yumuşak (sinüs) kayar, 35'ten sonra dalgalı hız gelir.
  function pickMode(n) {
    if (n < 20) return 'lin';
    var r = Math.random();
    if (n < 35) return r < 0.3 ? 'ease' : 'lin';
    return r < 0.25 ? 'ease' : r < 0.5 ? 'surge' : 'lin';
  }
  // Kat başına hız sapması: 15. kattan sonra ±%0 → ±%10
  function jitterFor(n) { return n < 15 ? 0 : Math.min(0.1, (n - 15) * 0.004); }
  var LEVEL_SUBS = { 1: 'Tempo artıyor', 2: 'Ritim değişiyor', 3: 'Daha hızlı', 4: 'Dalgalı hız', 5: 'Hassas ayar', 6: 'Usta seviyesi' };
  var COS = Math.cos(Math.PI / 6), SIN = 0.5;
  var PALETTE = ['#F7F3EA', '#EBDDC5', '#E3CB9A', '#C5A46D', '#A67C52', '#7A5235', '#5B3A24', '#78936A', '#4E8A3F', '#2D5925', '#3E6B4E', '#8FB08A', '#DDE5D8'];

  var stack, cur, debris, axis, dir, speed, camY, camTarget, combo, bestCombo, perfects, ripples, sc, ox, oy, dead, deadT, zoom, zoomT;
  var tol, mode, phase, omega, runT, pulse, pulseB, grows, crashT;
  var bgLeaves = [];
  // ---------- gökyüzü: kule yükseldikçe orman → gün batımı → gece ----------
  // h = kamera yüksekliği (kat). Geçişler: 10–18. kat orman→gün batımı, 38–48. kat gün batımı→gece.
  // Her set 'cover' ile çizilir (ekranı tam kaplar), 1.2 ölçekle üstte pay kalır; 1. katman (tam opak gökyüzü)
  // hiç kaymaz, yakın katmanlar kamera yükseldikçe aşağı kayar. Dikey kayma sınırlı (ymax) → üstte kesik/boşluk olmaz.
  var SKIES = [
    { set: 'forest', factors: [0, 0.18, 0.55, 0.95], drift: [0, 5, 0, 0], from: 0, k: 0.85, ymax: 9 },
    { set: 'sky-sunset', factors: [0, 0.3, 0.6, 1], drift: [0, 0, 3, 0], from: 10, k: 0.5, ymax: 0.17 },
    { set: 'sky-night', factors: [0, 0.12, 0.5, 1], drift: [0, 1.5, 0, 0], from: 38, k: 0.5, ymax: 0.17 }
  ];
  var FADES = [[10, 18], [38, 48]];
  var skyBox = { x: 0, y: 0, w: 1, h: 1 }, bgH = 0;
  // kombo yazısı ekrana sığsın (callout ölçekle büyürken taşmasın)
  function fitSize(text, size) {
    var c = S.ctx; c.save(); c.font = S.font(size, 800, true); var w = c.measureText(text).width; c.restore();
    var max = S.W * 0.82; return w > max ? Math.floor(size * max / w) : size;
  }
  var lastLevelT = -9;
  function smooth01(v) { v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); }

  function layerColor(i) {
    var f = i / 5, a = Math.floor(f) % PALETTE.length, b = (a + 1) % PALETTE.length, t = f - Math.floor(f);
    return mix(PALETTE[a], PALETTE[b], t);
  }
  function mix(h1, h2, t) {
    var a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
    var r = Math.round(((a >> 16) * (1 - t)) + ((b >> 16) * t));
    var g = Math.round((((a >> 8) & 255) * (1 - t)) + (((b >> 8) & 255) * t));
    var bl = Math.round(((a & 255) * (1 - t)) + ((b & 255) * t));
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + bl).toString(16).slice(1);
  }

  function layout() {
    sc = Math.min(S.W * 0.6, 300) / (2 * L0 * COS);
    ox = S.W / 2;
    oy = S.H * 0.62;
  }
  function proj(x, y, z) {
    var z2 = zoom * (1 + 0.018 * (pulse || 0));
    return [ox + (x - z) * COS * sc * z2, oy + ((x + z) * SIN - y + camY) * sc * z2];
  }
  function drawBox(c, b, alpha) {
    var x0 = b.x - b.w / 2, x1 = b.x + b.w / 2, z0 = b.z - b.d / 2, z1 = b.z + b.d / 2, y0 = b.y, y1 = b.y + LAYER_H;
    var col = b.c;
    c.globalAlpha = alpha == null ? 1 : alpha;
    var p;
    // sağ yüz (+x)
    c.beginPath();
    p = proj(x1, y1, z0); c.moveTo(p[0], p[1]);
    p = proj(x1, y1, z1); c.lineTo(p[0], p[1]);
    p = proj(x1, y0, z1); c.lineTo(p[0], p[1]);
    p = proj(x1, y0, z0); c.lineTo(p[0], p[1]);
    c.closePath(); c.fillStyle = S.shade(col, -0.28); c.fill();
    // sol yüz (+z)
    c.beginPath();
    p = proj(x0, y1, z1); c.moveTo(p[0], p[1]);
    p = proj(x1, y1, z1); c.lineTo(p[0], p[1]);
    p = proj(x1, y0, z1); c.lineTo(p[0], p[1]);
    p = proj(x0, y0, z1); c.lineTo(p[0], p[1]);
    c.closePath(); c.fillStyle = S.shade(col, -0.14); c.fill();
    // üst yüz
    c.beginPath();
    p = proj(x0, y1, z0); c.moveTo(p[0], p[1]);
    p = proj(x1, y1, z0); c.lineTo(p[0], p[1]);
    p = proj(x1, y1, z1); c.lineTo(p[0], p[1]);
    p = proj(x0, y1, z1); c.lineTo(p[0], p[1]);
    c.closePath(); c.fillStyle = col; c.fill();
    // ince köpük çizgisi
    c.strokeStyle = 'rgba(255,255,255,0.35)'; c.lineWidth = 1; c.stroke();
    c.globalAlpha = 1;
  }

  function newCurrent() {
    var top = stack[stack.length - 1];
    axis = stack.length % 2 === 0 ? 'x' : 'z';
    var n = stack.length - 2;
    var range = rangeFor(n);
    cur = { x: top.x, z: top.z, w: top.w, d: top.d, y: top.y + LAYER_H, c: layerColor(stack.length) };
    cur[axis] = (axis === 'x' ? top.x : top.z) - range;
    dir = 1;
    cur.range = range;
    cur.center = axis === 'x' ? top.x : top.z;
    var j = jitterFor(n);
    speed = speedFor(n) * (j ? S.rand(1 - j, 1 + j) : 1);
    tol = tolFor(n);
    mode = pickMode(n);
    phase = -Math.PI / 2; // sinüs modu: kenardan başlar
    omega = speed * 1.08 / range; // merkezden geçerken doğrusal hızın %108'i
    cur.t = 0;
  }
  // anlık kayma hızı (dalgalı modda zamanla değişir)
  function speedNow() {
    if (mode === 'surge') return Math.min(SPEED_HARD_CAP, speed * (1 + 0.18 * Math.sin(cur.t * 2.6 + 0.7)));
    return Math.min(SPEED_HARD_CAP, speed);
  }
  function slide(dt) {
    cur.t += dt;
    var a = cur.center, r = cur.range;
    if (mode === 'ease') {
      phase += omega * dt;
      cur[axis] = a + r * Math.sin(phase);
      return;
    }
    cur[axis] += dir * speedNow() * dt;
    if (cur[axis] > a + r) { cur[axis] = a + r; dir = -1; }
    if (cur[axis] < a - r) { cur[axis] = a - r; dir = 1; }
  }

  function reset() {
    layout();
    zoom = 1; zoomT = 1;
    stack = [];
    // temel: fincan tabağı gibi geniş ve koyu
    stack.push({ x: 0, z: 0, w: L0, d: L0, y: -LAYER_H * 6, c: '#233026', base: true, h: LAYER_H * 6 });
    stack.push({ x: 0, z: 0, w: L0, d: L0, y: 0, c: layerColor(0) });
    debris = []; ripples = [];
    speed = speedFor(0); combo = 0; bestCombo = 0; perfects = 0; grows = 0;
    camY = 0; camTarget = 0; bgH = 0; dead = false; deadT = 0; runT = 0; lastLevelT = -9; pulse = 0; pulseB = null; crashT = -1;
    newCurrent();
    S.hud('KAT 0');
  }

  function place() {
    if (dead || !cur) return;
    var top = stack[stack.length - 1];
    var size = axis === 'x' ? 'w' : 'd';
    var delta = cur[axis] - top[axis];
    var overlap = top[size] - Math.abs(delta);
    if (overlap <= 0) {
      // ıskaladı: blok düşer
      debris.push({ b: Object.assign({}, cur), vy: 0, vx: (axis === 'x' ? 1 : 0) * Math.sign(delta) * 60, vz: (axis === 'z' ? 1 : 0) * Math.sign(delta) * 60, a: 1 });
      cur = null;
      dead = true;
      crashT = 0.55; // düşen bloğun kırılma sesi
      S.sfx('error', { vol: 0.6 });
      S.haptic('heavy');
      setTimeout(function () { if (dead) S.haptic('error'); }, 160);
      S.shake(9, 0.4);
      S.flash(C.red, 0.12);
      var top2 = stack.length - 2;
      S.gameOver({ stats: [['Kat', top2], ['Mükemmel', perfects], ['En uzun seri', bestCombo]], delay: 1100 });
      return;
    }
    var placed = Object.assign({}, cur);
    delete placed.range; delete placed.center; delete placed.t;
    var pp;
    // her bırakış: yumuşak oturma sesi + 'soft' haptik
    S.sfx('soft', { vol: 0.45, rate: S.rand(0.95, 1.05) });
    S.haptic('soft');
    if (Math.abs(delta) <= tol) {
      // mükemmel
      placed[axis] = top[axis];
      combo++; perfects++;
      bestCombo = Math.max(bestCombo, combo);
      var grew = 0;
      if (combo >= 4) { // seri ödülü: blok hafifçe büyür
        grew = Math.min(10, L0 - placed[size]);
        if (grew > 0) { placed[size] += grew; grows++; }
      }
      ripples.push({ b: placed, t: 0 });
      if (combo >= 3) ripples.push({ b: placed, t: -0.12 });
      pulse = 1; pulseB = placed;
      S.comboSfx('glass', combo - 1, { vol: 0.7 });
      S.haptic('rigid');
      pp = proj(placed.x, placed.y + LAYER_H, placed.z);
      S.burst(pp[0], pp[1], { n: 12 + Math.min(16, combo * 2), colors: [C.gold, C.cream, '#fff'], speed: 220 + Math.min(120, combo * 12), gravity: 200, life: 0.6, size: 4 });
      // ışıltı: seri büyüdükçe daha dolu
      S.sparkle(pp[0], pp[1], { color: C.goldLight, n: 5 + Math.min(7, combo), size: 0.75 + Math.min(0.5, combo * 0.05) });
      // seri yazısı ekranın ortasında (kule tepesinin üstünde kalsın diye 0.3H); 10'luk katta seviye duyurusu öncelikli
      var milestone = (stack.length - 1) % 10 === 0;
      // seviye duyurusu (S.levelUp, ekranın %40'ı) görünürken kombo yazısı çıkmasın: üst üste binmez
      if (combo >= 3 && !milestone && runT - lastLevelT > 1.2) {
        var lbl = combo >= 12 ? 'EFSANE' : combo >= 8 ? 'DURDURULAMAZ' : combo >= 5 ? 'SICAK SERİ' : 'HARİKA';
        S.callout(lbl, { sub: 'MÜKEMMEL ×' + combo + (grew > 0 ? '  ·  GENİŞLEDİ' : ''), y: Math.round(S.H * 0.3), size: fitSize(lbl, combo >= 8 ? 44 : 40) });
      } else if (combo < 3) S.floatText(pp[0], pp[1] - 30, 'MÜKEMMEL', C.goldLight, 20);
      if (combo >= 5) S.flash(C.goldLight, Math.min(0.16, 0.05 + combo * 0.01));
      if (combo >= 5 && combo % 5 === 0) {
        // seri kilometre taşı: ışıltı sesi + titreşim dizisi
        setTimeout(function () { if (!dead) S.sfx('sparkle', { vol: 0.42 }); }, 60);
        S.buzz([70, 'light', 60, 'medium', 90, 'success']);
        S.sparkle(S.W / 2, Math.round(S.H * 0.3), { color: C.goldLight, n: 10, size: 1.1, glow: false });
      }
      if (grew > 0) {
        // büyüme ödülü
        setTimeout(function () {
          if (dead) return;
          S.sfx(combo >= 8 ? 'powerBig' : 'power', { vol: 0.55 });
          S.haptic('success');
        }, 90);
        if (combo < 3 || milestone) S.floatText(pp[0], pp[1] - 58, 'GENİŞLEDİ +', C.cream, 16);
        S.burst(pp[0], pp[1], { n: 18, colors: [C.goldLight, C.gold, C.green], speed: 300, gravity: 120, life: 0.8, size: 5, shape: 'leaf', drag: 1.5 });
      }
    } else {
      var lostStreak = combo;
      combo = 0;
      placed[size] = overlap;
      placed[axis] = top[axis] + delta / 2;
      // kesilen parça
      var cut = Object.assign({}, cur);
      cut[size] = Math.abs(delta);
      cut[axis] = placed[axis] + Math.sign(delta) * (overlap / 2 + Math.abs(delta) / 2);
      delete cut.range; delete cut.center; delete cut.t;
      debris.push({ b: cut, vy: 0, vx: (axis === 'x' ? Math.sign(delta) * 40 : 0), vz: (axis === 'z' ? Math.sign(delta) * 40 : 0), a: 1 });
      // kesilme: farklı ses + biraz gecikmeli hafif haptik (oturma hissinden ayrışsın)
      var big = Math.abs(delta) > top[size] * 0.35;
      S.sfx(big ? 'wood' : 'pluck', { vol: 0.65, rate: S.rand(0.9, 1.1) });
      setTimeout(function () { S.haptic('light'); }, 70);
      if (big) S.shake(3, 0.15);
      pp = proj(placed.x, placed.y + LAYER_H, placed.z);
      if (Math.abs(delta) <= tol * 2.5) S.floatText(pp[0], pp[1] - 30, 'Az kaldı!', C.cream, 15);
      else if (lostStreak >= 3) S.floatText(pp[0], pp[1] - 30, 'Seri bitti', 'rgba(247,243,234,0.8)', 14);
    }
    stack.push(placed);
    var n = stack.length - 2;
    S.addScore(1);
    S.hud('KAT ' + n);
    if (n % 10 === 0) {
      var lv = n / 10 + 1;
      S.levelUp(lv, n + '. KAT', LEVEL_SUBS[lv - 1] || 'Efsane yükseklik');
      S.buzz([120, 'light', 80, 'success']);
      lastLevelT = runT;
      S.burst(S.W / 2, S.hudH + 40, { n: 22, colors: [C.gold, C.goldLight, C.cream], speed: 280, life: 0.9, shape: 'leaf', angle: Math.PI / 2, spread: 1.1 });
    }
    camTarget = Math.max(0, (stack.length - 5) * LAYER_H);
    newCurrent();
  }

  function initLeaves() {
    bgLeaves = [];
    for (var i = 0; i < 14; i++) bgLeaves.push({ x: Math.random() * S.W, y: Math.random() * S.H, s: S.rand(5, 11), v: S.rand(10, 26), r: Math.random() * 6, vr: S.rand(-1, 1), a: S.rand(0.08, 0.2) });
  }
  function updLeaves(dt) {
    for (var i = 0; i < bgLeaves.length; i++) {
      var l = bgLeaves[i];
      l.y += l.v * dt; l.x += Math.sin(S.t * 0.8 + i) * 12 * dt; l.r += l.vr * dt;
      if (l.y > S.H + 20) { l.y = -20; l.x = Math.random() * S.W; }
    }
  }

  function initSkies() {
    for (var i = 0; i < SKIES.length; i++) {
      var k = SKIES[i];
      k.p = S.parallax(k.set, { fit: 'cover', align: 'bottom', scale: 1.2, factors: k.factors, drift: k.drift });
    }
  }
  function drawSky(c, P, h, alpha) {
    // h: kat cinsinden kamera yüksekliği; yerel dikey kayma ekran pikseli
    var local = Math.max(0, h - P.from) * LAYER_H * sc * P.k;
    P.p.y = Math.min(local, P.ymax * S.H);
    P.p.alpha = alpha;
    P.p.draw(c, skyBox);
  }
  function drawBg(c) {
    skyBox.w = S.W; skyBox.h = S.H;
    var h = bgH / LAYER_H, a = 0, b = 0, t = 0;
    // hangi iki set görünür? (en fazla iki set, 8 katman)
    if (h < FADES[0][1]) { a = 0; b = 1; t = smooth01((h - FADES[0][0]) / (FADES[0][1] - FADES[0][0])); }
    else { a = 1; b = 2; t = smooth01((h - FADES[1][0]) / (FADES[1][1] - FADES[1][0])); }
    if (t < 0.999) drawSky(c, SKIES[a], h, 1);
    if (t > 0.001) drawSky(c, SKIES[b], h, t >= 0.999 ? 1 : t);
    for (var i = 0; i < bgLeaves.length; i++) {
      var l = bgLeaves[i];
      c.save(); c.translate(l.x, l.y); c.rotate(l.r); c.globalAlpha = l.a; c.fillStyle = '#F7F3EA';
      c.beginPath(); c.ellipse(0, 0, l.s, l.s * 0.42, 0, 0, Math.PI * 2); c.fill(); c.restore();
    }
    c.globalAlpha = 1;
  }
  function updSkies(dt) {
    for (var i = 0; i < SKIES.length; i++) SKIES[i].p.update(dt);
    if (!dead) bgH = camY; // ölünce kamera kuleyi göstermek için iner; gökyüzü yerinde kalır
  }

  S.register({
    id: 'stack',
    title: 'Latte Kulesi',
    eyebrow: 'DENGE & ZAMANLAMA',
    tagline: 'Katmanları tam üst üste bırak, en yüksek kuleyi sen kur.',
    howto: ['Kayan katmanı bırakmak için ekrana dokun.', 'Taşan kısım kesilir; kule gittikçe daralır.', 'Tam hizalarsan "Mükemmel" seri yaparsın; 4\'lü seriden sonra katman büyür. Her 10 katta tempo artar.'],
    init: function () { layout(); initLeaves(); initSkies(); reset(); },
    resize: function () { layout(); },
    reset: reset,
    // test botu için: d = hedefe uzaklık; ayrıca zorluk parametreleri
    debug: function () {
      if (!cur || !stack) return null;
      return { d: cur[axis] - stack[stack.length - 1][axis], n: stack.length - 2, speed: Math.round(speedNow()), base: Math.round(speedFor(stack.length - 2)), tol: +tol.toFixed(2), range: Math.round(cur.range), mode: mode, size: Math.round(axis === 'x' ? cur.w : cur.d), combo: combo, grows: grows };
    },
    down: function () { place(); },
    key: function (k) { if (k === ' ' || k === 'Enter' || k === 'ArrowUp') place(); },
    updateAfterOver: true,
    idle: function (dt) {
      updLeaves(dt); updSkies(dt);
      if (cur) { cur[axis] += dir * 120 * dt; if (cur[axis] > cur.center + cur.range) dir = -1; if (cur[axis] < cur.center - cur.range) dir = 1; }
    },
    update: function (dt) {
      updLeaves(dt);
      runT += dt;
      if (cur) slide(dt);
      if (pulse > 0) pulse = Math.max(0, pulse - dt / 0.35);
      if (crashT > 0) { crashT -= dt; if (crashT <= 0) { S.sfx('glassBreak', { vol: 0.5 }); S.haptic('medium'); } }
      camY += (camTarget - camY) * Math.min(1, dt * 5);
      updSkies(dt);
      for (var i = debris.length - 1; i >= 0; i--) {
        var d = debris[i];
        d.vy -= 900 * dt;
        d.b.y += d.vy * dt; d.b.x += d.vx * dt; d.b.z += d.vz * dt;
        d.a -= dt * 0.7;
        if (d.a <= 0) debris.splice(i, 1);
      }
      for (var j = ripples.length - 1; j >= 0; j--) { ripples[j].t += dt; if (ripples[j].t > 0.5) ripples.splice(j, 1); }
      if (dead) {
        deadT += dt;
        // kuleyi göstermek için uzaklaş
        var hTotal = (stack.length) * LAYER_H + 140;
        var want = Math.min(1, (S.H * 0.55) / (hTotal * sc));
        zoomT = want;
        zoom += (zoomT - zoom) * Math.min(1, dt * 2.5);
        camTarget = 0;
      }
    },
    draw: function (c) {
      drawBg(c);
      if (!stack) return;
      // gölge
      var sp = proj(0, -LAYER_H * 6, 0);
      c.fillStyle = 'rgba(0,0,0,0.18)';
      c.beginPath(); c.ellipse(sp[0], sp[1] + L0 * SIN * sc * zoom + 10, L0 * COS * sc * zoom * 1.25, L0 * SIN * sc * zoom * 0.9, 0, 0, Math.PI * 2); c.fill();
      for (var i = 0; i < stack.length; i++) {
        var b = stack[i];
        if (b.base) {
          var bb = { x: b.x, z: b.z, w: b.w, d: b.d, y: b.y, c: b.c };
          // tabak: kalın koyu kaide
          for (var k = 0; k < 6; k++) { bb.y = b.y + k * LAYER_H; bb.c = k === 5 ? '#2D5925' : '#233026'; drawBox(c, bb); }
          continue;
        }
        drawBox(c, b);
      }
      for (var r = 0; r < ripples.length; r++) {
        var rp = ripples[r];
        if (rp.t < 0) continue;
        var q = rp.t / 0.5, rb = rp.b, grow = 1 + q * 0.35;
        c.globalAlpha = 1 - q; c.strokeStyle = C.goldLight; c.lineWidth = 3;
        var x0 = rb.x - rb.w / 2 * grow, x1 = rb.x + rb.w / 2 * grow, z0 = rb.z - rb.d / 2 * grow, z1 = rb.z + rb.d / 2 * grow, yy = rb.y + LAYER_H;
        var a1 = proj(x0, yy, z0), a2 = proj(x1, yy, z0), a3 = proj(x1, yy, z1), a4 = proj(x0, yy, z1);
        c.beginPath(); c.moveTo(a1[0], a1[1]); c.lineTo(a2[0], a2[1]); c.lineTo(a3[0], a3[1]); c.lineTo(a4[0], a4[1]); c.closePath(); c.stroke();
        c.globalAlpha = 1;
      }
      if (pulse > 0 && pulseB) {
        // mükemmel bırakışta üst yüzde parlama
        var pb = pulseB, py0 = pb.y + LAYER_H;
        var q1 = proj(pb.x - pb.w / 2, py0, pb.z - pb.d / 2), q2 = proj(pb.x + pb.w / 2, py0, pb.z - pb.d / 2), q3 = proj(pb.x + pb.w / 2, py0, pb.z + pb.d / 2), q4 = proj(pb.x - pb.w / 2, py0, pb.z + pb.d / 2);
        c.globalAlpha = 0.55 * pulse; c.fillStyle = '#FFFFFF';
        c.beginPath(); c.moveTo(q1[0], q1[1]); c.lineTo(q2[0], q2[1]); c.lineTo(q3[0], q3[1]); c.lineTo(q4[0], q4[1]); c.closePath(); c.fill();
        c.globalAlpha = 1;
      }
      if (cur) drawBox(c, cur);
      for (var d = 0; d < debris.length; d++) drawBox(c, debris[d].b, Math.max(0, debris[d].a));
      if (S.state === 'menu') {
        c.fillStyle = 'rgba(247,243,234,0.9)'; c.font = S.font(15, 700); c.textAlign = 'center';
      }
    }
  });
})();
