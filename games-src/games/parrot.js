// Papağan Uçuşu — dokun, kanat çırp; Defne'nin sütunları ve defne ağaçları arasından süzül, kahve çekirdeklerini topla.
// @sounds flap,sparkle,beanPick,chirp,squawk,coinWin,bonus,poof,fail,levelChime,pluck,punch,footstep,maximize,confirm
// @images fly=parrot/fly.png
// @bg forest
// @fx star6, star4, circle5, light1
(function () {
  var C = S.C;
  var TAU = Math.PI * 2;
  // ---------- sabitler (sanal koordinat: yükseklik her zaman 844) ----------
  var VH = 844, GROUND = 78, GY = VH - GROUND, PW = 74, SPACING = 232;
  var GRAV = 2025, FLAP = -610, MAXFALL = 1150, START_VY = -366;
  var HBW = 30, R_HIT = 13; // çarpışma: papağan gövdesinden biraz küçük bir daire
  var PAD = 12, SPW = 104, SPH = 740, SPO = 15; // boru sprite'ı: genişlik, yükseklik, sol taşma
  var TW_G = 192, GH = GROUND + 10;
  // Zonlar: oyun ilerledikçe orman sahnesinin ışığı değişir (renk derecelendirmesi) ve engeller hafifçe renklenir.
  var ZONES = [
    { at: 0, name: 'Serenity Bahçesi', sub: 'ISINMA TURU', amb: 'pollen', tint: null },
    { at: 10, name: 'Defne Ormanı', sub: 'ARALIKLAR DARALIYOR', amb: 'leaf', tint: 'rgba(40,70,30,0.07)' },
    { at: 25, name: 'Harbiye Şelalesi', sub: 'SÜTUNLAR KIPIRDIYOR', amb: 'mist', tint: 'rgba(60,120,130,0.08)' },
    { at: 45, name: 'Gün Batımı', sub: 'DAHA HIZLI, DAHA DAR', amb: 'bird', tint: 'rgba(235,135,55,0.15)' },
    { at: 70, name: 'Yıldızlı Gece', sub: 'ARALIKLAR NEFES ALIYOR', amb: 'fly', tint: 'rgba(8,20,30,0.36)' },
    { at: 100, name: 'Altın Saat', sub: 'EFSANE TEMPO', amb: 'gold', tint: 'rgba(205,160,80,0.18)' }
  ];
  var COMBO_LABELS = { 3: 'COMBO', 6: 'SICAK SERİ', 10: 'KAHVE USTASI', 15: 'KUSURSUZ UÇUŞ' };
  var COMBO_BONUS = { 3: 1, 6: 2, 10: 3, 15: 5 };
  // Papağan sprite sheet'i (images/parrot/fly.png): 5×4 ızgara, 20 kare, her kare 200×204, sağa bakar.
  var FR_W = 200, FR_H = 204, FR_N = 20, FR_COLS = 5;
  var P_SCALE = 0.38;            // kare pikseli → sanal piksel (çizim 76×78)
  var P_AX = 128, P_AY = 102;    // gövde merkezi (kare içinde): çarpışma dairesi ve dönüş bu noktada
  // Çarpışma: (bird.x, bird.y) merkezli R_HIT=13 daire = boyun/gövde çekirdeği. Görünen gövde (baş+göğüs) bunun
  // ~4-7 px dışına taşar; kuyruk, ayaklar ve kanat uçları hiç sayılmaz (hafif affedici).

  // ---------- durum ----------
  var K = 1, VW = 390, RES = 1, hudV = 92;
  var mode, bird, pipes, nSpawn, passed, beans, beanPts, score, combo, bestCombo, speed, lastC, lastAmp, slowT = 0;
  var zone = 0, prevZone = -1, zoneT = 1, scroll = 0, tm = 0, hintA = 1;
  var shakeA = 0, shakeT = 0, landT = 0;
  var amb = [], flyers = [], pops = [], lastFlapHap = 0, callBusy = 0, callQ = null;
  var cache = {}, bg = null, grades = null, haze = null;

  // ---------- yardımcılar ----------
  function rng(seed) {
    return function () {
      seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
      var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function mk(w, h, res) {
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(w * res)); cv.height = Math.max(1, Math.round(h * res));
    var c = cv.getContext('2d');
    c.scale(cv.width / w, cv.height / h);
    return { cv: cv, c: c };
  }
  function get(key, fn) { if (!cache[key]) cache[key] = fn(); return cache[key]; }
  function evict() {
    Object.keys(cache).forEach(function (k) {
      var m = k.match(/@(\d+)$/);
      if (m) { var z = +m[1]; if (z !== zone && z !== prevZone) delete cache[k]; }
    });
  }
  function grad(c, x0, y0, x1, y1, stops) {
    var g = c.createLinearGradient(x0, y0, x1, y1);
    for (var i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
    return g;
  }
  function radial(c, x, y, r, stops) {
    var g = c.createRadialGradient(x, y, 0, x, y, r);
    for (var i = 0; i < stops.length; i += 2) g.addColorStop(stops[i], stops[i + 1]);
    return g;
  }
  function snap(x) { var f = K * (S.dpr || 1); return Math.round(x * f) / f; }
  function wrap(w, x, m, fn) { fn(x); if (x < m) fn(x + w); if (x > w - m) fn(x - w); }
  function leaf(c, x, y, len, ang, col, vein) {
    c.save(); c.translate(x, y); c.rotate(ang);
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.5, -len * 0.3, len, 0);
    c.quadraticCurveTo(len * 0.5, len * 0.3, 0, 0);
    c.fillStyle = col; c.fill();
    if (vein) { c.strokeStyle = vein; c.lineWidth = 0.7; c.beginPath(); c.moveTo(len * 0.12, 0); c.lineTo(len * 0.82, 0); c.stroke(); }
    c.restore();
  }
  // ---------- düzen ----------
  function layout() {
    K = S.H / VH;
    VW = S.W / K;
    RES = K * Math.min(S.dpr || 1, 2);
    hudV = S.hudH / K;
    cache = {};
    buildGrades();
    if (bird) bird.x = Math.round(VW * 0.28);
  }
  // ---------- paralaks orman arka planı ----------
  // images/bg/forest katmanları: 1 gök, 2 bulutlar, 3 uzak ağaçlar ve çayır, 4 yakın çalılar.
  // Her katman dünya hızının farklı bir oranıyla kayar; bulutlar ayrıca yavaşça sürüklenir.
  var BG_H = GY + 6, BG_SCALE = 0.86, skyGrad = null;
  function makeBg() {
    bg = S.parallax('forest', { factors: [0, 0.05, 0.2, 0.42], drift: [0, 5, 0, 0], fit: 'height', align: 'bottom', scale: BG_SCALE });
  }
  function lg(c, y0, y1, stops) { return grad(c, 0, y0, 0, y1, stops); }
  // zon başına renk derecelendirmesi: [karışım, gradient] çiftleri (gradient'ler bir kez oluşturulur)
  function buildGrades() {
    var c = S.ctx, h = BG_H;
    skyGrad = lg(c, 0, h * (1 - BG_SCALE) + 1, [0, '#80A9BD', 1, 'rgb(144,183,198)']); // katman 1'in üst rengiyle birleşir
    // okunabilirlik: koyu yakın çalıları hafifçe açan sis; engeller ve aralıklar öne çıkar
    haze = lg(c, h * 0.32, h, [0, 'rgba(236,240,226,0)', 1, 'rgba(236,240,226,0.3)']);
    grades = [
      [],
      [['multiply', lg(c, 0, h, [0, 'rgb(230,240,214)', 1, 'rgb(208,228,192)'])],
        ['source-over', lg(c, 0, h, [0, 'rgba(255,250,215,0.12)', 0.5, 'rgba(255,250,215,0)'])]],
      [['source-over', lg(c, 0, h, [0, 'rgba(190,230,232,0.12)', 1, 'rgba(205,238,238,0.32)'])]],
      [['multiply', lg(c, 0, h, [0, 'rgb(232,146,116)', 0.5, 'rgb(255,198,148)', 1, 'rgb(228,166,130)'])],
        ['source-over', lg(c, 0, h, [0, 'rgba(255,200,140,0)', 0.6, 'rgba(255,190,120,0.14)', 1, 'rgba(255,170,100,0.06)'])]],
      [['multiply', lg(c, 0, h, [0, 'rgb(36,50,96)', 0.6, 'rgb(58,76,116)', 1, 'rgb(56,74,98)'])]],
      [['multiply', lg(c, 0, h, [0, 'rgb(255,210,146)', 1, 'rgb(250,224,172)'])],
        ['source-over', lg(c, 0, h, [0, 'rgba(255,236,180,0.18)', 1, 'rgba(255,236,180,0.04)'])]]
    ];
  }
  function drawGrade(c, z, a) {
    var g = grades[z];
    if (!g || a <= 0) return;
    for (var i = 0; i < g.length; i++) {
      c.globalCompositeOperation = g[i][0]; c.globalAlpha = a; c.fillStyle = g[i][1];
      c.fillRect(-16, 0, VW + 32, BG_H);
    }
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }
  function drawNight(c, a) {
    var r = rng(77);
    c.fillStyle = '#FFFFFF';
    for (var i = 0; i < 36; i++) {
      var sx = r() * VW, sy = 16 + r() * 190, ph = r() * TAU, sp = 1 + r() * 2, s = r() < 0.2 ? 2.4 : 1.4;
      c.globalAlpha = a * (0.3 + 0.7 * Math.max(0, Math.sin(tm * sp + ph)));
      c.fillRect(Math.round(sx), Math.round(sy), s, s);
    }
    var mx = VW * 0.76, my = 84;
    c.globalAlpha = a * 0.5; c.drawImage(glowCv('rgba(240,240,220,1)'), mx - 60, my - 60, 120, 120);
    c.globalAlpha = a; c.fillStyle = '#F1EEDC'; c.beginPath(); c.arc(mx, my, 15, 0, TAU); c.fill();
    c.fillStyle = 'rgba(180,176,150,0.45)'; c.beginPath(); c.arc(mx - 5, my - 3, 3.5, 0, TAU); c.fill();
    c.beginPath(); c.arc(mx + 5, my + 5, 2.5, 0, TAU); c.fill();
    c.globalAlpha = 1;
  }
  function drawBg(c) {
    // sarsıntı (±12 px) kenarda boşluk bırakmasın diye ekrandan biraz geniş çizilir
    c.fillStyle = skyGrad; c.fillRect(-16, 0, VW + 32, BG_H);
    bg.x = scroll;
    bg.draw(c, { x: -16, y: 0, w: VW + 32, h: BG_H });
    c.fillStyle = haze; c.fillRect(-16, 0, VW + 32, BG_H);
    var e = prevZone >= 0 && zoneT < 1 ? S.ease.inOut(zoneT) : 1;
    if (e < 1) drawGrade(c, prevZone, 1 - e);
    drawGrade(c, zone, e);
    var night = (zone === 4 ? e : 0) + (prevZone === 4 && e < 1 ? 1 - e : 0);
    if (night > 0.02) drawNight(c, night);
  }

  // ---------- küçük sprite'lar ----------
  function glowCv(col) {
    return get('glow' + col, function () {
      var o = mk(64, 64, RES); var c = o.c;
      c.fillStyle = radial(c, 32, 32, 32, [0, col, 0.25, col.replace('1)', '0.45)'), 1, col.replace('1)', '0)')]);
      c.fillRect(0, 0, 64, 64);
      return o.cv;
    });
  }
  function beanCv(gold) {
    return get('bean' + (gold ? 'G' : ''), function () {
      var o = mk(48, 48, RES), c = o.c;
      c.fillStyle = radial(c, 24, 24, 24, gold ? [0, 'rgba(255,226,150,0.95)', 0.45, 'rgba(227,203,154,0.5)', 1, 'rgba(227,203,154,0)'] : [0, 'rgba(247,243,234,0.85)', 0.45, 'rgba(227,203,154,0.4)', 1, 'rgba(227,203,154,0)']);
      c.fillRect(0, 0, 48, 48);
      c.translate(24, 24); c.rotate(0.45);
      c.fillStyle = 'rgba(25,20,10,0.25)'; c.beginPath(); c.ellipse(1.5, 2, 8.6, 11.6, 0, 0, TAU); c.fill();
      c.fillStyle = grad(c, -8, -10, 8, 10, [0, '#9A6A3E', 0.5, '#6B4426', 1, '#4A2E18']);
      c.beginPath(); c.ellipse(0, 0, 8.6, 11.6, 0, 0, TAU); c.fill();
      c.strokeStyle = gold ? '#E3CB9A' : 'rgba(197,164,109,0.8)'; c.lineWidth = 1.1; c.stroke();
      c.strokeStyle = '#2E1B0E'; c.lineWidth = 2; c.lineCap = 'round';
      c.beginPath(); c.moveTo(0, -9.5); c.bezierCurveTo(-4, -3, 4, 3, 0, 9.5); c.stroke();
      c.fillStyle = 'rgba(255,240,220,0.4)'; c.beginPath(); c.ellipse(-4, -4, 2, 4, 0.2, 0, TAU); c.fill();
      return o.cv;
    });
  }

  // ---------- engeller (boru) sprite'ları ----------
  function moss(c, x, y, rad, r, n) {
    var cols = ['#3E6A31', '#4E7A3C', '#5E8A47', '#6E9452'];
    for (var i = 0; i < (n || 8); i++) {
      var a = r() * TAU, d = r() * rad;
      c.fillStyle = cols[(r() * cols.length) | 0];
      c.beginPath(); c.arc(x + Math.cos(a) * d, y + Math.sin(a) * d * 0.7, 1.8 + r() * rad * 0.35, 0, TAU); c.fill();
    }
    c.fillStyle = 'rgba(160,190,120,0.7)';
    for (var j = 0; j < 3; j++) { c.beginPath(); c.arc(x + (r() - 0.5) * rad, y + (r() - 0.6) * rad * 0.6, 1.2, 0, TAU); c.fill(); }
  }
  function ivy(c, x, y0, y1, r, dir) {
    c.strokeStyle = '#3A5A2A'; c.lineWidth = 1.6; c.beginPath();
    var ph = r() * TAU, step = dir || 1;
    for (var y = y0; step > 0 ? y <= y1 : y >= y1; y += 4 * step) { var xx = x + Math.sin(y * 0.05 + ph) * 8; if (y === y0) c.moveTo(xx, y); else c.lineTo(xx, y); }
    c.stroke();
    for (var y2 = y0; step > 0 ? y2 <= y1 : y2 >= y1; y2 += 12 * step) {
      var lx = x + Math.sin(y2 * 0.05 + ph) * 8, side = ((y2 / 12) | 0) % 2 ? 1 : -1;
      leaf(c, lx, y2, 9 + r() * 4, (side > 0 ? 0.4 : Math.PI - 0.4) + (step > 0 ? -0.3 : 0.5) * side, r() < 0.5 ? '#3E6B2F' : '#4E8A3F', 'rgba(20,40,15,0.4)');
    }
  }
  // sütun: başlık y=0'da, gövde +y yönünde
  function column(c, len, r) {
    var x0 = SPO + 2, x1 = SPO + PW - 2, w = x1 - x0;
    c.fillStyle = grad(c, x0, 0, x1, 0, [0, '#A0927A', 0.28, '#E8DFC8', 0.55, '#D6CAAE', 0.85, '#B2A488', 1, '#8C7F66']);
    c.fillRect(x0, 20, w, len);
    for (var i = 1; i < 10; i++) {
      var fx = x0 + i * 7;
      c.fillStyle = 'rgba(80,66,44,0.17)'; c.fillRect(fx - 1, 26, 2, len);
      c.fillStyle = 'rgba(255,250,235,0.2)'; c.fillRect(fx + 1, 26, 1, len);
    }
    for (var y = 120 + r() * 60; y < len; y += 120 + r() * 60) {
      c.fillStyle = 'rgba(70,58,40,0.35)'; c.fillRect(x0, y, w, 2);
      c.fillStyle = 'rgba(255,250,235,0.3)'; c.fillRect(x0, y + 2, w, 1);
      if (r() < 0.6) { c.fillStyle = 'rgba(70,58,40,0.25)'; c.beginPath(); c.moveTo(x0 + r() * 40, y); c.lineTo(x0 + 10 + r() * 50, y + 4); c.lineTo(x0 + 20 + r() * 40, y); c.fill(); }
    }
    c.strokeStyle = 'rgba(60,48,32,0.35)'; c.lineWidth = 1;
    for (var k = 0; k < 4; k++) {
      var cx = x0 + 8 + r() * (w - 16), cy = 60 + r() * (len - 100);
      c.beginPath(); c.moveTo(cx, cy);
      for (var s = 0; s < 4; s++) { cx += (r() - 0.5) * 10; cy += 6 + r() * 10; c.lineTo(cx, cy); }
      c.stroke();
    }
    c.fillStyle = grad(c, 0, 24, 0, 44, [0, 'rgba(40,30,18,0.35)', 1, 'rgba(40,30,18,0)']); c.fillRect(x0, 24, w, 20);
    c.strokeStyle = 'rgba(60,48,32,0.4)'; c.lineWidth = 1.2; c.strokeRect(x0 + 0.5, 20, w - 1, len);
    // boyun halkası
    c.fillStyle = grad(c, x0, 0, x1, 0, [0, '#A49679', 0.3, '#E3D8BF', 1, '#9A8D72']); c.fillRect(x0 - 2, 18, w + 4, 6);
    c.fillStyle = 'rgba(60,48,32,0.4)'; c.fillRect(x0 - 2, 23, w + 4, 1);
    // ekinus
    c.fillStyle = grad(c, 0, 9, 0, 19, [0, '#E9E0CB', 1, '#C3B696']);
    c.beginPath(); c.moveTo(SPO - 6, 10); c.quadraticCurveTo(SPO - 2, 18, x0 - 1, 19); c.lineTo(x1 + 1, 19); c.quadraticCurveTo(SPO + PW + 2, 18, SPO + PW + 6, 10); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(60,48,32,0.35)'; c.stroke();
    // abaküs
    c.fillStyle = grad(c, SPO - 8, 0, SPO + PW + 8, 0, [0, '#BFB194', 0.3, '#F0E8D4', 0.7, '#E2D7BE', 1, '#A99B7E']);
    c.fillRect(SPO - 8, 0, PW + 16, 10);
    c.fillStyle = 'rgba(255,255,255,0.45)'; c.fillRect(SPO - 8, 0, PW + 16, 1.5);
    c.fillStyle = 'rgba(60,48,32,0.35)'; c.fillRect(SPO - 8, 9, PW + 16, 1.2);
    c.strokeStyle = 'rgba(60,48,32,0.4)'; c.strokeRect(SPO - 7.5, 0.5, PW + 15, 9.5);
    // gövde yosunları
    for (var m = 0; m < 6; m++) moss(c, x0 + r() * w, 40 + Math.pow(r(), 1.6) * (len - 60), 7 + r() * 8, r, 9);
  }
  function buildColB() {
    var o = mk(SPW, SPH, RES), c = o.c, r = rng(11);
    c.translate(0, PAD);
    column(c, SPH, r);
    // başlık üstünde yosun yastığı ve damlalar
    for (var x = SPO - 8; x <= SPO + PW + 8; x += 4) { c.fillStyle = r() < 0.5 ? '#4E7A3C' : '#5E8A47'; c.beginPath(); c.arc(x, 1, 2.5 + r() * 3, 0, TAU); c.fill(); }
    c.fillStyle = '#6E9452'; for (var x2 = SPO - 6; x2 <= SPO + PW + 6; x2 += 7) { c.beginPath(); c.arc(x2 + r() * 3, -1, 1.6 + r() * 1.5, 0, TAU); c.fill(); }
    for (var d = 0; d < 7; d++) { var dx = SPO - 6 + r() * (PW + 12), dl = 6 + r() * 16; c.fillStyle = '#4E7A3C'; S.rr(c, dx - 2, 2, 4 + r() * 3, dl, 2.5); c.fill(); }
    ivy(c, SPO + 14 + r() * 20, SPH - 40, 60, r, -1);
    ivy(c, SPO + PW - 12, SPH - 40, 220 + r() * 120, r, -1);
    // defne filizi
    for (var l = 0; l < 7; l++) leaf(c, SPO + PW - 2, 4, 13 + r() * 5, -1.2 + l * 0.32, l % 2 ? '#3E6B2F' : '#4E8A3F', 'rgba(20,40,15,0.4)');
    return o.cv;
  }
  function buildColT() {
    var o = mk(SPW, SPH, RES), c = o.c, r = rng(12), E = SPH - PAD;
    c.save(); c.translate(0, E); c.scale(1, -1); column(c, SPH, r); c.restore();
    // abaküs altında sarkan yosun
    for (var x = SPO - 8; x <= SPO + PW + 8; x += 5) { c.fillStyle = r() < 0.5 ? '#4E7A3C' : '#5E8A47'; c.beginPath(); c.arc(x, E - 1, 2 + r() * 2.5, 0, TAU); c.fill(); }
    // sarmaşıklar aşağı sarkar
    ivy(c, SPO + 10, 0, E - 40 - r() * 60, r, 1);
    ivy(c, SPO + PW - 16, 0, E - 120 - r() * 120, r, 1);
    ivy(c, SPO - 4, E - 160, E + 4, r, 1);
    ivy(c, SPO + PW + 4, E - 100, E + 2, r, 1);
    return o.cv;
  }
  function crown(c, cx, cy, rx, ry, n, r, down) {
    c.fillStyle = '#1F3F1A'; c.beginPath(); c.ellipse(cx, cy, rx * 0.88, ry * 0.85, 0, 0, TAU); c.fill();
    var pts = [];
    for (var i = 0; i < n; i++) {
      var a = r() * TAU, d = Math.sqrt(r());
      pts.push({ x: cx + Math.cos(a) * rx * d * 0.85, y: cy + Math.sin(a) * ry * d * 0.85, a: a });
    }
    pts.sort(function (p, q) { return down ? q.y - p.y : p.y - q.y; });
    var cols = ['#24491E', '#2D5925', '#3B6E2E', '#4E8A3F', '#5E9A4C'];
    for (var j = 0; j < pts.length; j++) {
      var p = pts[j], t = down ? (p.y - (cy - ry)) / (2 * ry) : 1 - (p.y - (cy - ry)) / (2 * ry);
      var ci = Math.max(0, Math.min(4, Math.round(t * 3.2 + r() * 1.6)));
      leaf(c, p.x, p.y, 11 + r() * 6, p.a + (r() - 0.5) * 0.9, cols[ci], 'rgba(15,35,12,0.45)');
    }
    c.fillStyle = '#EDE0A6';
    for (var f = 0; f < 6; f++) { var fa = r() * TAU, fd = r() * 0.7; c.beginPath(); c.arc(cx + Math.cos(fa) * rx * fd, cy + Math.sin(fa) * ry * fd, 1.6, 0, TAU); c.fill(); }
  }
  function buildTree() {
    var o = mk(SPW, SPH, RES), c = o.c, r = rng(13);
    c.translate(0, PAD);
    var x0 = SPO + 5, x1 = SPO + PW - 5, w = x1 - x0;
    c.fillStyle = grad(c, x0, 0, x1, 0, [0, '#4A3322', 0.3, '#8A6646', 0.6, '#6B4E35', 1, '#3E2A1B']);
    c.fillRect(x0, 24, w, SPH);
    c.strokeStyle = 'rgba(35,22,12,0.45)'; c.lineWidth = 1.6;
    for (var i = 0; i < 9; i++) {
      var bx = x0 + 4 + i * (w - 8) / 8, ph = r() * TAU;
      c.beginPath();
      for (var y = 24; y < SPH; y += 6) { var xx = bx + Math.sin(y * 0.04 + ph) * 2.5; if (y === 24) c.moveTo(xx, y); else c.lineTo(xx, y); }
      c.stroke();
    }
    c.strokeStyle = 'rgba(190,150,110,0.25)'; c.lineWidth = 1;
    for (var i2 = 0; i2 < 6; i2++) { var hx = x0 + 6 + r() * (w - 12); c.beginPath(); c.moveTo(hx, 30 + r() * 100); c.lineTo(hx + (r() - 0.5) * 4, 200 + r() * 400); c.stroke(); }
    for (var k = 0; k < 3; k++) {
      var kx = x0 + 12 + r() * (w - 24), ky = 90 + r() * (SPH - 200);
      c.fillStyle = '#3E2A1B'; c.beginPath(); c.ellipse(kx, ky, 5, 8, 0, 0, TAU); c.fill();
      c.strokeStyle = 'rgba(160,120,80,0.5)'; c.beginPath(); c.ellipse(kx, ky, 7, 10.5, 0, 0, TAU); c.stroke();
    }
    for (var m = 0; m < 4; m++) moss(c, x0 + r() * w, 80 + r() * (SPH - 120), 8, r, 8);
    c.strokeStyle = 'rgba(30,18,10,0.5)'; c.lineWidth = 1.2; c.strokeRect(x0 + 0.5, 24, w - 1, SPH);
    // yan filizler
    [[x0, 150, -1], [x1, 260, 1], [x0, 420, -1]].forEach(function (b) {
      c.strokeStyle = '#4A3322'; c.lineWidth = 3; c.beginPath(); c.moveTo(b[0], b[1]); c.lineTo(b[0] + b[2] * 9, b[1] - 12); c.stroke();
      for (var l = 0; l < 5; l++) leaf(c, b[0] + b[2] * 9, b[1] - 12, 12 + r() * 4, (b[2] > 0 ? -0.9 : Math.PI + 0.9) + (l - 2) * 0.35 * b[2], l % 2 ? '#3B6E2E' : '#4E8A3F', 'rgba(15,35,12,0.4)');
    });
    // taç
    c.fillStyle = 'rgba(20,30,15,0.35)'; c.beginPath(); c.ellipse(SPO + PW / 2, 46, 40, 10, 0, 0, TAU); c.fill();
    crown(c, SPO + PW / 2, 24, 50, 25, 150, r, false);
    return o.cv;
  }
  function buildVine() {
    var o = mk(SPW, SPH, RES), c = o.c, r = rng(14), E = SPH - PAD;
    var x0 = SPO + 6, x1 = SPO + PW - 6;
    c.fillStyle = '#22401C'; c.fillRect(x0, 0, x1 - x0, E - 18);
    var cols = ['#4F6334', '#5B7040', '#46592E', '#647A46'];
    for (var i = 0; i < 7; i++) {
      var vx = x0 + 4 + i * (x1 - x0 - 8) / 6, ph = r() * TAU, wd = 8 + r() * 4, end = E - 20 - r() * 30;
      for (var pass = 0; pass < 3; pass++) {
        c.strokeStyle = pass === 0 ? '#2A3A1C' : pass === 1 ? cols[i % 4] : 'rgba(200,210,150,0.25)';
        c.lineWidth = pass === 0 ? wd + 2 : pass === 1 ? wd : 2;
        c.lineCap = 'round'; c.beginPath();
        for (var y = 0; y <= end; y += 5) { var xx = vx + Math.sin(y * 0.03 + ph) * 4 + (pass === 2 ? -wd * 0.25 : 0); if (y === 0) c.moveTo(xx, y); else c.lineTo(xx, y); }
        c.stroke();
      }
    }
    for (var l = 0; l < 70; l++) {
      var ly = r() * (E - 60), side = r() < 0.5 ? -1 : 1, lx = side < 0 ? x0 + r() * 10 : x1 - r() * 10;
      if (r() < 0.4) lx = x0 + r() * (x1 - x0);
      leaf(c, lx, ly, 11 + r() * 5, Math.PI / 2 + side * (0.6 + r() * 0.6), ['#2D5925', '#3B6E2E', '#4E8A3F'][(r() * 3) | 0], 'rgba(15,35,12,0.45)');
    }
    crown(c, SPO + PW / 2, E - 22, 46, 22, 130, r, true);
    // sarkan uçlar
    for (var t = 0; t < 5; t++) leaf(c, SPO + 12 + t * 12 + r() * 4, E - 8, 10 + r() * 4, Math.PI / 2 + (r() - 0.5) * 0.6, t % 2 ? '#3B6E2E' : '#4E8A3F', 'rgba(15,35,12,0.45)');
    return o.cv;
  }
  var BUILDERS = { colB: buildColB, colT: buildColT, tree: buildTree, vine: buildVine, ground: buildGround };
  // engellere koyu kontur: paralaks ormanın önünde sütun/ağaç kenarları ve aralıklar net okunur
  function outlined(cv) {
    var sil = document.createElement('canvas'); sil.width = cv.width; sil.height = cv.height;
    var sc = sil.getContext('2d');
    sc.drawImage(cv, 0, 0); sc.globalCompositeOperation = 'source-in'; sc.fillStyle = 'rgba(14,28,18,0.9)'; sc.fillRect(0, 0, sil.width, sil.height);
    var o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height;
    var c = o.getContext('2d'), d = Math.max(1, 1.7 * RES);
    for (var i = 0; i < 8; i++) { var a = i / 8 * TAU; c.drawImage(sil, Math.cos(a) * d, Math.sin(a) * d); }
    c.drawImage(cv, 0, 0);
    return o;
  }
  function spr(name, z) {
    var base = get(name, function () { var cv = BUILDERS[name](); return name === 'ground' ? cv : outlined(cv); });
    var tint = ZONES[z].tint;
    if (!tint) return base;
    return get(name + '@' + z, function () {
      var cv = document.createElement('canvas'); cv.width = base.width; cv.height = base.height;
      var c = cv.getContext('2d');
      c.drawImage(base, 0, 0);
      c.globalCompositeOperation = 'source-atop'; c.fillStyle = tint; c.fillRect(0, 0, cv.width, cv.height);
      return cv;
    });
  }

  // ---------- zemin ----------
  function buildGround() {
    var o = mk(TW_G, GH, RES), c = o.c, r = rng(31), w = TW_G;
    c.fillStyle = '#B8AA8A'; c.fillRect(0, 20, w, GH);
    var stones = ['#D9CDB1', '#CFC2A4', '#C4B696', '#DED3BA', '#BFB08F'];
    for (var row = 0, y = 26; y < GH + 10; row++, y += 15) {
      var x = row % 2 ? -12 : 0;
      while (x < w) {
        var sw = 20 + r() * 12;
        (function (x, y, sw, col) {
          wrap(w, x + sw / 2, sw, function (cx) {
            c.fillStyle = 'rgba(70,58,40,0.35)'; S.rr(c, cx - sw / 2 + 1, y + 1.5, sw - 2, 13, 5); c.fill();
            c.fillStyle = col; S.rr(c, cx - sw / 2 + 1, y, sw - 2, 12.5, 5); c.fill();
            c.fillStyle = 'rgba(255,255,255,0.28)'; c.fillRect(cx - sw / 2 + 5, y + 1.5, sw - 10, 1.5);
          });
        })(x, y, sw, stones[(r() * stones.length) | 0]);
        x += sw;
      }
    }
    c.fillStyle = '#5C4330'; c.beginPath(); c.moveTo(0, 26);
    for (var sx = 0; sx <= w; sx += 8) c.lineTo(sx, 21 + Math.sin(sx / w * TAU * 6) * 2 + Math.sin(sx / w * TAU * 11) * 1.5);
    c.lineTo(w, 14); c.lineTo(0, 14); c.closePath(); c.fill();
    c.fillStyle = '#4E7A3C'; c.fillRect(0, 7, w, 11);
    c.fillStyle = '#6E9452'; c.fillRect(0, 7, w, 3);
    for (var b = 0; b < 90; b++) {
      var bx = r() * w, bh = 4 + r() * 7, col = ['#4E7A3C', '#5E8A47', '#6E9452', '#78936A'][(r() * 4) | 0];
      (function (bx, bh, col, lean) {
        wrap(w, bx, 8, function (xx) { c.fillStyle = col; c.beginPath(); c.moveTo(xx - 2, 10); c.lineTo(xx + lean, 10 - bh); c.lineTo(xx + 2, 10); c.closePath(); c.fill(); });
      })(bx, bh, col, (r() - 0.5) * 4);
    }
    for (var f = 0; f < 6; f++) { var fx = r() * w; c.fillStyle = f % 2 ? '#F7F3EA' : '#E3CB9A'; c.beginPath(); c.arc(fx, 6 + r() * 4, 1.8, 0, TAU); c.fill(); }
    c.fillStyle = 'rgba(30,20,10,0.18)'; c.fillRect(0, 18, w, 2);
    c.fillStyle = grad(c, 0, 40, 0, GH, [0, 'rgba(25,40,20,0)', 1, 'rgba(25,40,20,0.3)']); c.fillRect(0, 40, w, GH - 40);
    return o.cv;
  }

  // ---------- ortam parçacıkları ----------
  function spawnAmb(a, fresh) {
    var kind = ZONES[zone].amb;
    a.kind = kind; a.ph = Math.random() * TAU; a.t = 0; a.swap = 0;
    a.x = fresh ? Math.random() * VW : VW + 20 + Math.random() * 60;
    a.y = 120 + Math.random() * (GY - 160);
    a.s = S.rand(0.6, 1.2);
    a.vx = -S.rand(10, 30); a.vy = S.rand(-8, 8);
    if (kind === 'leaf') { a.y = fresh ? Math.random() * GY : -20 - Math.random() * 100; a.x = Math.random() * (VW + 100); a.vy = S.rand(30, 55); a.rot = Math.random() * TAU; }
    if (kind === 'bird') { a.y = 130 + Math.random() * 220; a.vx = -S.rand(18, 34); a.s = S.rand(0.7, 1.1); }
    if (kind === 'mist') { a.y = 200 + Math.random() * (GY - 220); a.vy = -S.rand(6, 18); }
  }
  function initAmb() { amb = []; for (var i = 0; i < 22; i++) { var a = {}; spawnAmb(a, true); amb.push(a); } }
  function updAmb(dt, ws) {
    for (var i = 0; i < amb.length; i++) {
      var a = amb[i];
      a.t += dt;
      if (a.swap > 0) { a.swap -= dt; if (a.swap <= 0) { a.swap = 0; spawnAmb(a, true); } }
      var par = a.kind === 'bird' ? 0.08 : a.kind === 'fly' || a.kind === 'gold' ? 0.45 : 0.35;
      a.x += (a.vx - ws * par) * dt;
      if (a.kind === 'leaf') { a.y += a.vy * dt; a.x += Math.sin(a.t * 1.6 + a.ph) * 30 * dt; a.rot += dt * 1.8; }
      else if (a.kind === 'fly') { a.vx += S.rand(-60, 60) * dt; a.vy += S.rand(-60, 60) * dt; a.vx = S.clamp(a.vx, -30, 30); a.vy = S.clamp(a.vy, -24, 24); a.y += a.vy * dt; }
      else a.y += (a.vy + Math.sin(a.t * 1.3 + a.ph) * 10) * dt;
      if (a.x < -40 || a.y > GY + 10 || a.y < 60) spawnAmb(a, false);
    }
  }
  function drawAmb(c) {
    var gw = null;
    for (var i = 0; i < amb.length; i++) {
      var a = amb[i], k = a.kind, fade = Math.min(1, a.t * 1.5) * (a.swap > 0 ? Math.min(1, a.swap * 2) : 1);
      if (k === 'pollen' || k === 'mist') {
        c.globalAlpha = (k === 'mist' ? 0.5 : 0.55) * fade;
        c.fillStyle = k === 'mist' ? '#FFFFFF' : '#FFF6DC';
        c.beginPath(); c.arc(a.x, a.y, 2.2 * a.s, 0, TAU); c.fill();
      } else if (k === 'leaf') {
        c.globalAlpha = 0.75 * fade;
        leaf(c, a.x, a.y, 11 * a.s, a.rot, i % 2 ? '#6E9452' : '#8DAE81');
      } else if (k === 'bird') {
        var f = Math.sin(a.t * 9 + a.ph) * 4 * a.s;
        c.globalAlpha = 0.55 * fade; c.strokeStyle = '#5A4334'; c.lineWidth = 1.6;
        c.beginPath(); c.moveTo(a.x - 7 * a.s, a.y - f); c.quadraticCurveTo(a.x - 3 * a.s, a.y - 2, a.x, a.y); c.quadraticCurveTo(a.x + 3 * a.s, a.y - 2, a.x + 7 * a.s, a.y - f); c.stroke();
      } else if (k === 'fly' || k === 'gold') {
        gw = glowCv(k === 'fly' ? 'rgba(232,245,150,1)' : 'rgba(241,214,150,1)');
        var bl = k === 'fly' ? 0.35 + 0.65 * Math.max(0, Math.sin(a.t * 2.4 + a.ph)) : 0.5 + 0.5 * Math.sin(a.t * 3 + a.ph);
        var sz = (k === 'fly' ? 22 : 14) * a.s;
        c.globalAlpha = bl * fade;
        c.drawImage(gw, a.x - sz / 2, a.y - sz / 2, sz, sz);
        c.fillStyle = k === 'fly' ? '#F6FFC8' : '#FFF3D0';
        c.beginPath(); c.arc(a.x, a.y, 1.4 * a.s, 0, TAU); c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  // ---------- papağan (yandan görünüş, sprite sheet) ----------
  // Kanat döngüsü: 0-2 kanat yukarıda, 3-10 aşağı vuruş, 11-16 yukarı kalkış, 17-19 tekrar yukarıda.
  function drawParrot(c) {
    var b = bird, dead = mode === 'dead' || mode === 'landed', im = S.img.fly;
    c.save(); c.translate(b.x, b.y); c.rotate(b.tilt * Math.PI / 180);
    var sq = b.squash; c.scale(1 + sq * 0.08, 1 - sq * 0.08);
    if (im && im.naturalWidth) {
      var fi = dead ? 5 : Math.floor((((b.ph % 1) + 1) % 1) * FR_N) % FR_N;
      var fw = im.naturalWidth / FR_COLS, fh = im.naturalHeight / Math.ceil(FR_N / FR_COLS);
      c.drawImage(im, (fi % FR_COLS) * fw, Math.floor(fi / FR_COLS) * fh, fw, fh, -P_AX * P_SCALE, -P_AY * P_SCALE, FR_W * P_SCALE, FR_H * P_SCALE);
    } else {
      c.fillStyle = C.greenLight; c.beginPath(); c.arc(0, 0, R_HIT + 3, 0, TAU); c.fill();
    }
    c.restore();
    if (api.showHit) { c.strokeStyle = '#FF2A2A'; c.lineWidth = 1.5; c.beginPath(); c.arc(b.x, b.y, R_HIT, 0, TAU); c.stroke(); }
  }

  // ---------- çekirdek "skora uçuş" efekti (ekran koordinatı) ----------
  function scoreTarget() { return { x: S.W / 2, y: (S.insetTop || 0) + 30 }; }
  function updFlyers(dt) {
    for (var i = flyers.length - 1; i >= 0; i--) {
      var f = flyers[i];
      f.t += dt / f.dur;
      if (f.t >= 1) {
        var tg = scoreTarget();
        S.sparkle(tg.x, tg.y, { color: '#F5B342', n: 4, size: 0.45, ring: false, speed: 90 });
        flyers.splice(i, 1);
      }
    }
  }
  function drawFlyers(c) {
    if (!flyers.length) return;
    var tg = scoreTarget();
    for (var i = 0; i < flyers.length; i++) {
      var f = flyers[i], t = S.clamp(f.t, 0, 1), e = t * t * (3 - 2 * t), u = 1 - e;
      var cx = f.x0 + (tg.x - f.x0) * 0.15 - 60 * K, cy = Math.min(f.y0, tg.y) - 40 * K;
      var x = u * u * f.x0 + 2 * u * e * cx + e * e * tg.x, y = u * u * f.y0 + 2 * u * e * cy + e * e * tg.y;
      var s = (1 - 0.55 * e) * (t < 0.12 ? 1 + (0.12 - t) * 2.5 : 1) * 30 * K;
      c.save(); c.translate(x, y); c.rotate(f.rot + t * 7);
      c.globalAlpha = t > 0.85 ? (1 - t) / 0.15 : 1;
      c.drawImage(beanCv(f.gold), -s, -s, s * 2, s * 2);
      c.restore();
    }
    c.globalAlpha = 1;
  }
  // altın yıldız saçılması: S.sparkle 'lighter' karışımıyla parlar ama açık gökyüzünde beyazlaşır;
  // bu yıldızlar normal karışımla çizilir, böylece her arka planda altın rengi okunur (ekran koordinatı)
  function goldPop(x, y, n, sz) {
    for (var i = 0; i < n; i++) {
      var a = (i / n) * TAU + S.rand(-0.35, 0.35), sp = S.rand(120, 230) * K, life = S.rand(0.5, 0.75);
      pops.push({ x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30 * K, rot: Math.random() * 3, vr: S.rand(-7, 7),
        life: life, max: life, s: S.rand(20, 30) * sz * K, k: i % 2 ? 'fx:star4' : 'fx:star6', c: i % 3 === 2 ? '#FFF1C4' : '#E9A126' });
    }
  }
  function updPops(dt) {
    for (var i = pops.length - 1; i >= 0; i--) {
      var q = pops[i]; q.life -= dt;
      if (q.life <= 0) { pops.splice(i, 1); continue; }
      q.vx *= 1 - 2.6 * dt; q.vy = q.vy * (1 - 2.6 * dt) + 140 * K * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.rot += q.vr * dt;
    }
  }
  function drawPops(c) {
    for (var i = 0; i < pops.length; i++) {
      var q = pops[i], t = 1 - q.life / q.max, img = S.tinted(q.k, q.c);
      if (!img) continue;
      var sz = q.s * (t < 0.12 ? 0.5 + t / 0.12 * 0.5 : 1 - (t - 0.12) * 0.6);
      c.globalAlpha = t > 0.65 ? (1 - t) / 0.35 : 1;
      c.save(); c.translate(q.x, q.y); c.rotate(q.rot); c.drawImage(img, -sz / 2, -sz / 2, sz, sz); c.restore();
    }
    c.globalAlpha = 1;
  }
  // ortadaki duyuru: zon duyurusu sürerken gelen seri yazısı kısa süre bekletilir (üst üste binmesin)
  function centerCall(text, o, prio) {
    if (!prio && S.t < callBusy) { callQ = { text: text, o: o, at: S.t }; return; }
    S.callout(text, o);
    if (prio) callBusy = S.t + (o.dur || 1) * 0.8;
  }

  // ---------- oyun mantığı ----------
  function gapFor(n) {
    var g = 240 - Math.max(0, n - 10) * 2.2;
    var floor = n < 135 ? 155 : Math.max(135, 155 - (n - 135));
    return Math.max(floor, g);
  }
  function speedFor(n) {
    var s = 145 + Math.max(0, n - 10) * 2.05;
    var cap = n < 135 ? 300 : Math.min(330, 300 + (n - 135));
    return Math.min(cap, s);
  }
  // zorluk eğrisi (n = boru sırası): ilk 10 boru sabit ve rahat, sonra kademeli artış, adil bir tavana kadar
  function diff(n) {
    return {
      gap: gapFor(n),
      step: n < 10 ? 90 : n < 35 ? 132 : Math.min(300, 132 + (n - 35) * 1.6),
      moveP: n < 25 ? 0 : n < 45 ? 0.3 : n < 70 ? 0.4 : n < 100 ? 0.5 : 0.6,
      amp: n < 25 ? 0 : Math.min(50, 16 + (n - 25) * 0.45),
      breatheP: n < 70 ? 0 : n < 100 ? 0.3 : 0.4
    };
  }
  function geom(p) {
    p.c = p.c0 + p.amp * Math.sin(p.om * tm + p.ph);
    var half = p.gap / 2 - p.br * (0.5 + 0.5 * Math.sin(p.bom * tm + p.bph));
    p.top = p.c - half; p.bot = p.c + half;
  }
  function spawnPipe(x) {
    var n = nSpawn++, d = diff(n), gap = d.gap;
    var amp = Math.random() < d.moveP ? d.amp * S.rand(0.7, 1) : 0;
    var br = !amp && Math.random() < d.breatheP ? Math.min(14, (gap - 140) / 2) : 0;
    if (br < 6) br = 0;
    var lo = Math.max(92, hudV + 22) + gap / 2 + amp, hi = GY - 30 - gap / 2 - amp;
    // adil olsun: hıza göre fiziksel olarak yetişilebilecek en büyük iniş/çıkış (hareket payı düşülür)
    var tf = (SPACING - PW - HBW) / speedFor(n), mv = amp + (lastAmp || 0);
    var maxDown = Math.max(40, gap / 2 + 0.45 * 0.5 * GRAV * tf * tf - mv), maxUp = Math.max(40, gap / 2 + 400 * tf - mv);
    var c = lastC == null ? S.clamp(S.rand(330, 440), lo, hi) : S.clamp(lastC + S.clamp(S.rand(-d.step, d.step), -maxUp, maxDown), lo, hi);
    lastC = c; lastAmp = amp;
    var ruins = Math.random() < 0.5;
    var pp = {
      x: x, c0: c, c: c, gap: gap, amp: amp, om: S.rand(1.1, 1.7), ph: Math.random() * TAU, br: br, bom: S.rand(1.6, 2.2), bph: Math.random() * TAU,
      passed: false, taken: false, minClear: 1e9, seed: Math.random() * TAU,
      bt: ruins || Math.random() < 0.3 ? 'colB' : 'tree', tt: ruins || Math.random() < 0.3 ? 'colT' : 'vine',
      fb: Math.random() < 0.5, ft: Math.random() < 0.5
    };
    geom(pp);
    pipes.push(pp);
  }
  function updateHud() {
    S.hud('GEÇİŞ ' + passed + (combo >= 2 ? '  ·  SERİ ' + combo : ''), combo >= 3);
  }
  function setZone(z) {
    if (z === zone) return;
    prevZone = zone; zone = z; zoneT = 0;
    evict();
    for (var i = 0; i < amb.length; i++) amb[i].swap = Math.random() * 1.8;
  }
  function checkZone(announce) {
    var z = 0;
    for (var i = 0; i < ZONES.length; i++) if (passed >= ZONES[i].at) z = i;
    if (z !== zone) {
      setZone(z);
      if (announce) {
        centerCall(ZONES[z].name, { sub: 'SEVİYE ' + (z + 1) + ' · ' + ZONES[z].sub, size: 34, dur: 1.7, color: C.goldLight }, true);
        S.sfx('levelChime', { vol: 0.5 });
        setTimeout(function () { S.sfx('chirp', { vol: 0.35, rate: S.rand(0.95, 1.08) }); }, 260);
        S.buzz(['medium', 80, 'success']);
        S.flash(C.goldLight, 0.16);
        S.burst(S.W / 2, S.H * 0.42, { n: 22, colors: [C.gold, C.goldLight, C.cream], speed: 260, gravity: 120, life: 1, size: 4, shape: z <= 1 ? 'leaf' : 'circle' });
      }
    }
  }
  function flap() {
    if (mode === 'ready') {
      mode = 'fly'; bird.vy = START_VY;
      spawnPipe(VW + 40);
      centerCall(ZONES[zone].name, { sub: 'UÇUŞ BAŞLADI', size: 32, dur: 1.3 }, true);
      S.sfx('chirp', { vol: 0.4 });
    } else if (mode === 'fly') {
      bird.vy = FLAP;
    } else return;
    // kanat animasyonu: aşağı vuruşu hızlı oynat; yukarı kalkıştaysa kanadı hemen tepeye al
    var f = ((bird.ph % 1) + 1) % 1;
    if (f >= 0.55 && f < 0.85) bird.ph = Math.floor(bird.ph) + 0.86;
    bird.flapT = 0.42; bird.squash = 1;
    S.sfx('flap', { vol: 0.3, rate: S.rand(0.95, 1.08) });
    if (S.t - lastFlapHap > 0.09) { lastFlapHap = S.t; S.haptic('soft'); }
    S.burst((bird.x - 22) * K, (bird.y + 4) * K, { n: 3, colors: ['rgba(247,243,234,0.8)'], speed: 70, gravity: 40, life: 0.35, size: 3, angle: Math.PI * 0.85, spread: 0.5 });
  }
  function die(byGround) {
    if (mode !== 'fly') return;
    mode = 'dead';
    S.sfx('punch', { vol: 0.7 });
    S.sfx('squawk', { vol: 0.6, rate: S.rand(0.96, 1.04) });
    setTimeout(function () { S.sfx('fail', { vol: 0.38 }); }, 220);
    S.buzz(['heavy', 110, 'error']);
    shakeA = 12; shakeT = 0.45; slowT = 0.55;
    S.flash('#FFFFFF', 0.35);
    callQ = null;
    var sx = bird.x * K, sy = bird.y * K;
    S.burst(sx, sy, { n: 26, colors: [C.green, C.greenLight, C.sage, '#F2C46B', '#3BB54A'], shape: 'leaf', speed: 300, gravity: 240, life: 1.4, size: 6 * K, drag: 1.6 });
    S.burst(sx, sy, { n: 10, colors: [C.cream, C.goldLight], speed: 200, gravity: 0, life: 0.4, size: 3 * K, drag: 3 });
    bird.vy = byGround ? 0 : -240;
    if (byGround) land();
  }
  function land() {
    mode = 'landed'; landT = 0;
    bird.y = Math.min(bird.y, GY - 22); bird.vy = 0;
    S.sfx('footstep', { vol: 0.8 });
    S.haptic('medium');
    S.burst(bird.x * K, GY * K, { n: 12, colors: ['#CFC2A4', '#B8AA8A', '#8A7A5C'], speed: 140, gravity: 500, life: 0.6, size: 3.5 * K, angle: -Math.PI / 2, spread: 1.2 });
    S.gameOver({ stats: [['Geçiş', passed], ['Çekirdek', beans], ['En iyi seri', bestCombo]], delay: 750 });
  }
  function collectBean(p) {
    p.taken = true;
    var v = 1 + Math.min(2, Math.floor(combo / 5)); // 1 → 2 (5'li seri) → 3 (10'lu seri)
    combo++; beans++;
    if (COMBO_BONUS[combo]) v += COMBO_BONUS[combo];
    beanPts += v;
    if (combo > bestCombo) bestCombo = combo;
    score += v; S.setScore(score);
    var gold = combo >= 6;
    var bx = (p.x + PW / 2) * K, by = (p.c + Math.sin(tm * 3 + p.seed) * 4) * K;
    // ışıltı + çekirdek skora uçar
    S.sparkle(bx, by, { color: gold ? '#F5B342' : '#E9B04F', n: 4, size: (gold ? 0.8 : 0.65) * K, speed: 140 * K });
    goldPop(bx, by, gold ? 9 : 7, gold ? 1.15 : 1);
    S.burst(bx, by, { n: 5, colors: ['#6B4426', '#9A6A3E'], speed: 150 * K, gravity: 420, life: 0.45, size: 3 * K, shape: 'leaf' });
    flyers.push({ x0: bx, y0: by, t: 0, dur: 0.55, rot: Math.sin(tm * 2 + p.seed) * 0.25, gold: combo >= 5 });
    S.floatText(bx, by - 22 * K, '+' + v, gold ? C.goldLight : C.cream, Math.round((gold ? 22 : 19) * K));
    S.comboSfx('beanPick', combo - 1, { vol: 0.5 });
    if (combo >= 3) S.sfx('sparkle', { vol: Math.min(0.3, 0.12 + combo * 0.012), rate: 1 + Math.min(combo, 12) * 0.02 });
    S.haptic('light');
    var lbl = COMBO_LABELS[combo];
    if (lbl) {
      centerCall(lbl, { sub: 'SERİ ×' + combo + '  ·  +' + COMBO_BONUS[combo] + ' BONUS', size: combo >= 10 ? 42 : 38, dur: 1.15, color: combo >= 6 ? '#FFD884' : C.goldLight });
      S.sfx(combo >= 6 ? 'coinWin' : 'bonus', { vol: 0.5 });
      if (combo >= 10) setTimeout(function () { S.sfx('chirp', { vol: 0.3, rate: 1.1 }); }, 180);
      S.buzz(combo >= 10 ? ['light', 50, 'medium', 70, 'success'] : ['light', 50, 'medium']);
      S.flash(C.gold, 0.12);
      S.sparkle(S.W / 2, S.H * 0.42, { color: '#F5B342', n: 10, size: 1.3, speed: 230, glow: false });
    }
    updateHud();
  }
  function passPipe(p) {
    p.passed = true;
    passed++; score += 1; S.setScore(score);
    if (!p.taken) {
      if (combo >= 3) {
        S.floatText(bird.x * K, (bird.y + 40) * K, 'seri bitti', 'rgba(247,243,234,0.85)', Math.round(15 * K));
        S.sfx('poof', { vol: 0.22, rate: 1.1 });
      }
      combo = 0;
    }
    S.comboSfx('pluck', combo, { vol: 0.3 });
    if (p.minClear < 18) {
      S.sfx('maximize', { vol: 0.35, rate: S.rand(0.95, 1.1) });
      S.sfx('confirm', { vol: 0.3, rate: 1.15 });
      S.floatText(bird.x * K, (bird.y - 34) * K, 'KIL PAYI', C.cream, Math.round(20 * K));
      S.haptic('rigid');
      S.burst((bird.x - 10) * K, bird.y * K, { n: 8, colors: ['rgba(247,243,234,0.9)'], speed: 160, gravity: 0, life: 0.35, size: 2.5 * K, angle: Math.PI, spread: 0.35 });
    }
    speed = speedFor(passed);
    updateHud();
    checkZone(true);
  }

  function reset() {
    mode = 'ready';
    bird = { x: Math.round(VW * 0.28), y: VH * 0.38, vy: 0, tilt: 0, ph: 0, flapT: 0, squash: 0 };
    pipes = []; nSpawn = 0; passed = 0; beans = 0; beanPts = 0; score = 0; combo = 0; bestCombo = 0; lastC = null; lastAmp = 0; slowT = 0;
    speed = speedFor(0);
    prevZone = -1; zone = 0; zoneT = 1; evict();
    shakeA = 0; shakeT = 0; hintA = 1; landT = 0;
    flyers = []; pops = []; callBusy = 0; callQ = null;
    if (!amb.length) initAmb(); else amb.forEach(function (a) { spawnAmb(a, true); });
    S.hud('GEÇİŞ 0');
  }

  function step(dt) {
    var rdt = dt;
    if (slowT > 0) { slowT -= dt; dt *= 0.3 + 0.7 * S.clamp(1 - slowT / 0.55, 0, 1); }
    tm += dt;
    if (zoneT < 1) { zoneT = Math.min(1, zoneT + dt / 1.8); if (zoneT >= 1) { prevZone = -1; evict(); } }
    if (shakeT > 0) shakeT -= dt;
    var b = bird;
    b.squash = Math.max(0, b.squash - dt * 6);
    var ws = 0;
    if (mode === 'ready') {
      ws = speed;
      b.y = VH * 0.38 + Math.sin(tm * 3.2) * 9;
      b.tilt += (Math.cos(tm * 3.2) * -6 - b.tilt) * Math.min(1, dt * 8);
      b.ph += dt * 1.6;
    } else if (mode === 'fly') {
      ws = speed;
      hintA = Math.max(0, hintA - dt * 4);
      b.vy = Math.min(MAXFALL, b.vy + GRAV * dt);
      b.y += b.vy * dt;
      if (b.y < 14) { b.y = 14; if (b.vy < 0) b.vy = 0; }
      var tgt = S.clamp(b.vy * 0.075, -26, 72);
      b.tilt += (tgt - b.tilt) * Math.min(1, dt * (tgt > b.tilt ? 7 : 16));
      // dokununca hızlı çırpış (~2.9 tur/sn), aksi halde ağır süzülüş (~0.8 tur/sn)
      b.flapT = Math.max(0, b.flapT - dt);
      b.ph += dt * (0.8 + 2.1 * S.clamp(b.flapT / 0.42, 0, 1) + (b.vy < 0 ? 0.3 : 0));
      // borular
      for (var i = 0; i < pipes.length; i++) { pipes[i].x -= speed * dt; geom(pipes[i]); }
      while (pipes.length && pipes[0].x < -PW - 40) pipes.shift();
      var last = pipes[pipes.length - 1];
      if (last && last.x + SPACING < VW + 40) spawnPipe(last.x + SPACING);
      var R = R_HIT, l = b.x - R;
      for (var j = 0; j < pipes.length; j++) {
        var p = pipes[j];
        if (b.x + R > p.x && l < p.x + PW) {
          var dx = b.x - S.clamp(b.x, p.x, p.x + PW), reach = Math.sqrt(Math.max(0, R * R - dx * dx));
          var cT = b.y - p.top - reach, cB = p.bot - b.y - reach;
          p.minClear = Math.min(p.minClear, cT, cB);
          if (cT < 0 || cB < 0) { die(false); break; }
        }
        if (!p.taken) {
          var bx = p.x + PW / 2, by = p.c + Math.sin(tm * 3 + p.seed) * 4;
          if (Math.abs(bx - b.x) < 28 && Math.abs(by - b.y) < 28 && Math.hypot(bx - b.x, by - b.y) < R + 13) collectBean(p);
        }
        if (!p.passed && l > p.x + PW) passPipe(p);
      }
      if (mode === 'fly' && b.y + R_HIT >= GY) die(true);
    } else if (mode === 'dead') {
      b.vy = Math.min(MAXFALL, b.vy + GRAV * dt);
      b.y += b.vy * dt;
      b.tilt += (90 - b.tilt) * Math.min(1, dt * 6);
      if (b.y + 22 >= GY) land();
    } else if (mode === 'landed') {
      landT += dt;
      b.tilt += (90 - b.tilt) * Math.min(1, dt * 10);
      if (b.y < GY - 22) { b.vy = Math.min(MAXFALL, b.vy + GRAV * dt); b.y = Math.min(GY - 22, b.y + b.vy * dt); }
    }
    scroll += ws * dt;
    if (bg) bg.update(dt);
    updAmb(dt, ws);
    updFlyers(rdt);
    updPops(rdt);
    if (callQ && S.t >= callBusy) { if (S.t - callQ.at < 1.2) S.callout(callQ.text, callQ.o); callQ = null; }
  }

  function drawPipes(c, z, a) {
    c.globalAlpha = a;
    for (var i = 0; i < pipes.length; i++) {
      var p = pipes[i];
      if (p.x > VW + 30 || p.x + PW < -30) continue;
      var bs = spr(p.bt, z), ts = spr(p.tt, z), x = p.x - SPO;
      if (p.fb) { c.save(); c.translate(x + SPW / 2, 0); c.scale(-1, 1); c.drawImage(bs, -SPW / 2, p.bot - PAD, SPW, SPH); c.restore(); }
      else c.drawImage(bs, x, p.bot - PAD, SPW, SPH);
      if (p.ft) { c.save(); c.translate(x + SPW / 2, 0); c.scale(-1, 1); c.drawImage(ts, -SPW / 2, p.top + PAD - SPH, SPW, SPH); c.restore(); }
      else c.drawImage(ts, x, p.top + PAD - SPH, SPW, SPH);
    }
    c.globalAlpha = 1;
  }
  function drawBeans(c) {
    var gold = combo >= 5;
    var img = beanCv(gold);
    for (var i = 0; i < pipes.length; i++) {
      var p = pipes[i];
      if (p.taken || p.x > VW + 30 || p.x + PW < -30) continue;
      var bx = p.x + PW / 2, by = p.c + Math.sin(tm * 3 + p.seed) * 4, s = 1 + Math.sin(tm * 5 + p.seed) * 0.05;
      c.save(); c.translate(bx, by); c.rotate(Math.sin(tm * 2 + p.seed) * 0.25); c.scale(s, s);
      c.drawImage(img, -24, -24, 48, 48);
      c.restore();
    }
  }
  function drawGround(c, z, a) {
    c.globalAlpha = a;
    var img = spr('ground', z), ox = -(scroll % TW_G) - 20;
    for (var x = ox; x < VW + 20; x += TW_G) { var gx0 = snap(x); c.drawImage(img, gx0, GY - 10, snap(x + TW_G) - gx0 + 1, GH); }
    c.globalAlpha = 1;
  }
  // zeminin de sahnenin ışığına uyması için derecelendirmenin yumuşak bir kopyası (yalnızca 'multiply' katmanları)
  function gradeGround(c) {
    var e = prevZone >= 0 && zoneT < 1 ? S.ease.inOut(zoneT) : 1;
    [[prevZone, e < 1 ? 1 - e : 0], [zone, e]].forEach(function (q) {
      var g = q[0] >= 0 && grades[q[0]];
      if (!g || q[1] <= 0) return;
      for (var i = 0; i < g.length; i++) {
        if (g[i][0] !== 'multiply') continue;
        c.globalCompositeOperation = 'multiply'; c.globalAlpha = q[1] * 0.6; c.fillStyle = g[i][1];
        c.fillRect(-16, GY - 12, VW + 32, VH - GY + 12);
      }
    });
    c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  }
  function drawHint(c) {
    if (hintA <= 0.01) return;
    var cx = VW / 2, cy = VH * 0.38 + 120, k = (tm * 1.1) % 1;
    c.globalAlpha = hintA;
    // dokunma halkası
    c.strokeStyle = 'rgba(247,243,234,' + (0.9 * (1 - k)).toFixed(3) + ')'; c.lineWidth = 3;
    c.beginPath(); c.arc(cx, cy, 14 + k * 26, 0, TAU); c.stroke();
    c.fillStyle = 'rgba(247,243,234,0.95)'; c.beginPath(); c.arc(cx, cy, 10 - Math.sin(tm * 6.9) * 1.5, 0, TAU); c.fill();
    c.fillStyle = C.gold; c.beginPath(); c.arc(cx, cy, 4, 0, TAU); c.fill();
    c.font = S.font(22, 800, true); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.lineWidth = 5; c.strokeStyle = 'rgba(25,59,36,0.55)'; c.lineJoin = 'round';
    c.strokeText('Dokun ve uç', cx, cy + 52); c.fillStyle = C.cream; c.fillText('Dokun ve uç', cx, cy + 52);
    c.font = S.font(13, 700); c.lineWidth = 4;
    c.strokeText('Kahve çekirdeklerini topla, seriyi koru', cx, cy + 80);
    c.fillStyle = C.goldLight; c.fillText('Kahve çekirdeklerini topla, seriyi koru', cx, cy + 80);
    c.globalAlpha = 1;
  }

  var api = {
    id: 'parrot',
    title: 'Papağan Uçuşu',
    eyebrow: 'REFLEKS & RİTİM',
    tagline: 'Defne\'nin antik sütunları ve defne ağaçları arasından süzül, kahve çekirdeklerini topla.',
    howto: [
      'Kanat çırpmak için ekrana dokun; bırakınca papağan süzülerek alçalır.',
      'Sütunlara, ağaçlara ve zemine çarpma. Her geçiş +1 puan.',
      'Aralıklardaki kahve çekirdeklerini art arda topla: seri büyüdükçe çekirdek değeri artar.'
    ],
    showHit: false, // test için: çarpışma dairesini çizer
    init: function () { makeBg(); layout(); reset(); },
    resize: function () { layout(); },
    reset: reset,
    updateAfterOver: true,
    pausable: true,
    idle: function (dt) { step(dt); },
    update: function (dt) { step(dt); },
    down: function () { flap(); },
    key: function (k) { if (k === ' ' || k === 'ArrowUp' || k === 'Enter' || k === 'w' || k === 'W') flap(); },
    debug: function (cmd) {
      if (cmd && cmd.passed != null) { passed = cmd.passed; nSpawn = Math.max(nSpawn, passed + 2); speed = speedFor(passed); checkZone(true); updateHud(); }
      var nx = null;
      for (var i = 0; i < pipes.length; i++) if (pipes[i].x + PW > bird.x - R_HIT) { nx = pipes[i]; break; }
      var nx2 = nx ? pipes[pipes.indexOf(nx) + 1] : null;
      return { mode: mode, y: bird.y, vy: bird.vy, x: bird.x, passed: passed, zone: zone, score: score, combo: combo, speed: speed, gy: GY,
        next: nx && { x: nx.x, top: nx.top, bot: nx.bot, c: nx.c }, next2: nx2 && { x: nx2.x, top: nx2.top, bot: nx2.bot, c: nx2.c },
        pipes: pipes.map(function (p) { return [p.x, p.top, p.bot, p.c, p.gap, p.c0, p.amp, p.om, p.ph, p.br, p.bom, p.bph]; }), tm: tm, r: R_HIT,
        sprite: S.img.fly && S.img.fly.naturalWidth ? 1 : 0, frame: Math.floor((((bird.ph % 1) + 1) % 1) * FR_N) % FR_N };
    },
    draw: function (c) {
      if (!bird) return;
      c.save();
      c.scale(K, K);
      if (shakeT > 0) c.translate(Math.sin(tm * 95) * shakeA * (shakeT / 0.45), 0);
      drawBg(c);
      drawAmb(c);
      if (prevZone >= 0 && zoneT < 1) { drawPipes(c, prevZone, 1); drawPipes(c, zone, S.ease.inOut(zoneT)); }
      else drawPipes(c, zone, 1);
      drawBeans(c);
      if (prevZone >= 0 && zoneT < 1) { drawGround(c, prevZone, 1); drawGround(c, zone, S.ease.inOut(zoneT)); }
      else drawGround(c, zone, 1);
      gradeGround(c);
      drawParrot(c);
      if (S.state === 'play' && mode === 'ready') drawHint(c);
      else if (hintA > 0.01 && S.state === 'play') drawHint(c);
      c.restore();
      drawPops(c);
      drawFlyers(c);
    }
  };
  S.register(api);
})();
