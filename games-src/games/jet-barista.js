// Jet Barista — espresso makinesinden jetpack'li barista kafe boyunca uçar (jetpack koşusu).
// @images jbRun0=jet-barista/run0.png, jbRun1=jet-barista/run1.png, jbRun2=jet-barista/run2.png, jbFly=jet-barista/fly.png, jbFall=jet-barista/fall.png, jbHit=jet-barista/hit.png, jbSlide=jet-barista/slide.png
// Karakter: Kenney "Toon Characters 1" (CC0) — yelek/pantolon Serenity renklerine boyandı. Ayrıntı: games-src/images/jet-barista/LICENSE.md
// @sounds laser,zap,coin,metalHeavy,power,phaserDown,footstep,punch,error,spaceTrash,glassBreak,pep,levelup,coinWin,bonus,sparkle
// @bg city-warm
// @fx star6, star4, circle5, light1
(function () {
  'use strict';
  var C = S.C;
  var WH = 720;                    // oyun alanı yüksekliği (dünya birimi): tavan 0, zemin WH
  var PXR = 0.24;                  // oyuncunun ekrandaki x oranı
  var GRAV = 2500, THRUST = 5100, VUP = -820, VDN = 980;
  var P_TOP = 44, P_BOT = 44, P_HALF = 24, P_R = 14, PS = 1.12;
  var SPEED0 = 260, SPEED_MAX = 620;
  var LANES = [70, 186, 302, 418, 534, 650];
  var MSPD = 760;
  // Zorluk kademeleri: [başlangıç metresi, hedef hız, etiket]
  var TIERS = [
    [0, 260, ''],
    [150, 300, 'HIZLANDI'],
    [400, 340, 'FİNCAN YAĞMURU'],
    [650, 385, 'SÜT LAZERLERİ'],
    [900, 430, 'HAREKETLİ LAZER'],
    [1150, 480, 'ÜÇLÜ FİNCAN'],
    [1400, 530, 'TAM GAZ'],
    [1700, 580, 'USTA BARİSTA'],
    [2000, 620, 'ZİRVE HIZI']
  ];
  function tierAt(m) { var t = 0; for (var i = 1; i < TIERS.length; i++) if (m >= TIERS[i][0]) t = i; return t; }                  // uçan fincan hızı (dünyaya göre)
  var PI = Math.PI, TAU = PI * 2;

  var sc = 1, ceilY = 0, floorY = 0, viewW = 400, rs = 1;
  var spr = {};
  var P, camX, startX, speed, beans, shields, zaps, lasers, missiles, items, parts, trig;
  var nextX, lastType, sameRun, tier, nearBonus, thrHapT, eveT, slow, overCalled, holding = false, keyHold = 0, clk = 0;
  var beanStreak, beanT, sfxT, hapT, jagT, lastScore, lastHud, nextShieldM, introT, flameAcc, puffAcc, deadClock;
  // Sprite kareleri (144x192): saçın üst orta noktası ve genişliği (şapka için)
  var FRAMES = {
    jbRun0: [0.590, 0.297, 0.444], jbRun1: [0.573, 0.260, 0.479], jbRun2: [0.583, 0.234, 0.444],
    jbFly: [0.479, 0.229, 0.458], jbFall: [0.531, 0.229, 0.479], jbHit: [0.493, 0.281, 0.486], jbSlide: [0.39, 0.42, 0.18]
  };
  var FW = 86, FH = 114;            // karenin dünya boyutu; ayaklar karenin altında
  var cap = null;                   // ölümde uçan şapka
  var chunkLog = [], builtKey = '', lzT = 0;
  var vignette, tintStr = 'rgb(255,255,255)', tintK = -1;
  // Paralaks şehir (city-warm): yalnızca 1–6. katmanlar. 7.png ve 8.png setin düzleştirilmiş önizlemeleri (opak),
  // S.parallax hepsini çizeceği için burada kendi döngümüzle çiziyoruz (en fazla 6 katman, her biri 1–2 karo).
  var CITY_N = 6, CITY_F = [0, 0.035, 0.09, 0.18, 0.32, 0.52], city = [], cityH = 0, cityK = 1, cityW = 0, cityTop = 0, cityDrift = 0;
  var cityShade = null, lvlClk = -9;
  function fitSize(text, size) {
    var c = S.ctx; c.save(); c.font = S.font(size, 800, true); var w = c.measureText(text).width; c.restore();
    var max = S.W * 0.82; return w > max ? Math.floor(size * max / w) : size;
  }

  // ---------- yardımcılar ----------
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hsh(i, s) { var x = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return x - Math.floor(x); }
  function srnd(seed) { var s = seed >>> 0 || 1; return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
  function mk(w, h, fn) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(w * rs)); c.height = Math.max(1, Math.ceil(h * rs));
    var g = c.getContext('2d'); g.scale(rs, rs); fn(g, w, h); c.w = w; c.h = h; return c;
  }
  function pSeg(px, py, ax, ay, bx, by) {
    var dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy, t = l ? ((px - ax) * dx + (py - ay) * dy) / l : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    var ex = ax + dx * t - px, ey = ay + dy * t - py;
    return Math.sqrt(ex * ex + ey * ey);
  }
  function capDist(x, y) { return pSeg(x, y, P.x, P.y - P_HALF, P.x, P.y + P_HALF); }
  function zapDist(z) {
    var m = 1e9;
    for (var k = -2; k <= 2; k++) { var d = pSeg(P.x, P.y + k * P_HALF / 2, z.ax, z.ay, z.bx, z.by); if (d < m) m = d; }
    return m;
  }
  function sx(x) { return (x - camX) * sc; }
  function sy(y) { return ceilY + y * sc; }

  // ---------- düzen & önbellek ----------
  function layout() {
    var top = S.hudH + 6, bot = S.H - S.insetBottom - 30, avail = bot - top;
    sc = Math.max(0.3, Math.min(S.W / 460, avail / WH));
    var used = WH * sc, extra = Math.max(0, avail - used);
    ceilY = top + extra * 0.3; floorY = ceilY + used; viewW = S.W / sc;
    rs = Math.min(3, sc * (S.dpr || 1));
    var c = S.ctx;
    vignette = c.createRadialGradient(S.W / 2, S.H * 0.5, Math.min(S.W, S.H) * 0.42, S.W / 2, S.H * 0.5, Math.max(S.W, S.H) * 0.78);
    vignette.addColorStop(0, 'rgba(10,25,15,0)'); vignette.addColorStop(1, 'rgba(10,25,15,0.42)');
    // şehir: tavandan (ekran üstünden) zeminin biraz altına kadar, yüksekliğe sığdır
    city.length = 0;
    for (var ci = 1; ci <= CITY_N; ci++) if (S.img['bg:city-warm:' + ci]) city.push(S.img['bg:city-warm:' + ci]);
    cityTop = -16; cityH = floorY + 8 - cityTop;
    cityK = cityH / 324; cityW = Math.ceil(576 * cityK);
    // okunurluk: şehrin üstüne hafif koyu, aşağı doğru yoğunlaşan perde (lazer/fincan/çekirdek öne çıksın)
    cityShade = c.createLinearGradient(0, ceilY, 0, floorY);
    cityShade.addColorStop(0, 'rgba(40,16,24,0.30)'); cityShade.addColorStop(0.55, 'rgba(40,16,24,0.18)'); cityShade.addColorStop(1, 'rgba(30,12,16,0.38)');
    var key = S.W + 'x' + S.H + '@' + rs + ':' + ceilY;
    if (key !== builtKey) { builtKey = key; buildSprites(); }
  }

  function soft(col, a) {
    return mk(64, 64, function (g) {
      var rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      rg.addColorStop(0, 'rgba(' + col + ',' + a + ')'); rg.addColorStop(0.35, 'rgba(' + col + ',' + (a * 0.5) + ')'); rg.addColorStop(1, 'rgba(' + col + ',0)');
      g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    });
  }

  function buildSprites() {
    spr.lamp = mk(84, 70, function (g) {
      var lg = g.createLinearGradient(0, 0, 84, 0); lg.addColorStop(0, '#11281A'); lg.addColorStop(0.45, '#2D5925'); lg.addColorStop(1, '#0F2216');
      g.fillStyle = '#C5A46D'; g.fillRect(36, 0, 12, 10);
      g.fillStyle = lg; g.beginPath(); g.moveTo(32, 8); g.lineTo(52, 8); g.quadraticCurveTo(82, 22, 82, 50); g.lineTo(2, 50); g.quadraticCurveTo(2, 22, 32, 8); g.fill();
      g.fillStyle = '#C5A46D'; g.fillRect(1, 48, 82, 4);
      g.fillStyle = '#FFF3D0'; g.beginPath(); g.ellipse(42, 54, 12, 9, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.beginPath(); g.ellipse(26, 30, 5, 14, 0.5, 0, TAU); g.fill();
    });
    var fh = Math.ceil((S.H - floorY) / sc) + 30;
    spr.floor = mk(300, fh, function (g, w, h) {
      var fg = g.createLinearGradient(0, 0, 0, Math.min(h, 220)); fg.addColorStop(0, '#9C6D46'); fg.addColorStop(1, '#5A3B25');
      g.fillStyle = fg; g.fillRect(0, 0, w, h);
      var y = 8, row = 0, rh = 15, R = srnd(5);
      while (y < h) {
        g.fillStyle = 'rgba(35,18,8,0.5)'; g.fillRect(0, y, w, 1.6);
        var off = (row * 97) % 150;
        for (var x = off; x < w; x += 150) g.fillRect(x, y, 1.6, rh);
        g.fillStyle = 'rgba(255,225,180,0.06)';
        for (var k = 0; k < 4; k++) g.fillRect(R() * (w - 60), y + 3 + R() * (rh - 6), 30 + R() * 30, 1);
        y += rh; rh *= 1.13; row++;
      }
      g.fillStyle = '#C5A46D'; g.fillRect(0, 0, w, 2.5);
      g.fillStyle = 'rgba(255,235,200,0.18)'; g.fillRect(0, 2.5, w, 5);
    });
    spr.bean = mk(32, 38, function (g) {
      var hg = g.createRadialGradient(16, 19, 5, 16, 19, 17);
      hg.addColorStop(0, 'rgba(255,236,190,0.95)'); hg.addColorStop(0.55, 'rgba(255,226,170,0.45)'); hg.addColorStop(1, 'rgba(255,232,180,0)');
      g.fillStyle = hg; g.fillRect(0, 0, 32, 38);
      g.save(); g.translate(16, 19); g.rotate(0.35);
      var bg = g.createLinearGradient(-9, -12, 9, 12); bg.addColorStop(0, '#A8774A'); bg.addColorStop(0.5, '#6B4426'); bg.addColorStop(1, '#3A2414');
      g.fillStyle = bg; g.beginPath(); g.ellipse(0, 0, 9.5, 13, 0, 0, TAU); g.fill();
      g.strokeStyle = '#F7E3B5'; g.lineWidth = 2; g.stroke();
      g.strokeStyle = '#F2DDB0'; g.lineWidth = 1.8; g.lineCap = 'round'; g.beginPath(); g.moveTo(0, -10); g.bezierCurveTo(-4.5, -4, 4.5, 4, 0, 10); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.4)'; g.beginPath(); g.ellipse(-4.2, -5, 2, 4, 0.3, 0, TAU); g.fill();
      g.restore();
    });
    spr.node = mk(44, 44, function (g) {
      var rg = g.createRadialGradient(15, 14, 2, 22, 22, 20); rg.addColorStop(0, '#FFF0C8'); rg.addColorStop(0.35, '#D9B678'); rg.addColorStop(0.8, '#8E6B35'); rg.addColorStop(1, '#5C4220');
      g.fillStyle = rg; g.beginPath(); g.arc(22, 22, 18, 0, TAU); g.fill();
      g.strokeStyle = '#3F2D14'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#1B2620'; g.beginPath(); g.arc(22, 22, 9.5, 0, TAU); g.fill();
      var ig = g.createRadialGradient(22, 22, 1, 22, 22, 8); ig.addColorStop(0, '#FFFFFF'); ig.addColorStop(0.5, '#A8F0FF'); ig.addColorStop(1, 'rgba(80,200,255,0.25)');
      g.fillStyle = ig; g.beginPath(); g.arc(22, 22, 7.5, 0, TAU); g.fill();
      g.fillStyle = '#5C4220'; for (var i = 0; i < 4; i++) { var a = i * PI / 2 + PI / 4; g.beginPath(); g.arc(22 + Math.cos(a) * 13.5, 22 + Math.sin(a) * 13.5, 1.8, 0, TAU); g.fill(); }
    });
    spr.pack = mk(38, 52, function (g) {
      g.fillStyle = '#233026'; g.fillRect(30, 12, 8, 4); g.fillRect(30, 32, 8, 4);
      var bg = g.createLinearGradient(2, 0, 34, 0); bg.addColorStop(0, '#7D868A'); bg.addColorStop(0.35, '#EEF2F3'); bg.addColorStop(0.7, '#B7C0C4'); bg.addColorStop(1, '#646C70');
      g.fillStyle = bg; S.rr(g, 3, 6, 29, 36, 5); g.fill(); g.strokeStyle = '#41494C'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#C5A46D'; S.rr(g, 1, 2, 33, 7, 3); g.fill(); g.strokeStyle = '#7A5D2E'; g.stroke();
      g.fillStyle = '#2D5925'; g.fillRect(3, 26, 29, 6);
      g.fillStyle = '#C5A46D'; g.fillRect(3, 26, 29, 1); g.fillRect(3, 31, 29, 1);
      g.fillStyle = '#7A5D2E'; g.beginPath(); g.arc(17, 16, 6.5, 0, TAU); g.fill();
      g.fillStyle = '#F7F3EA'; g.beginPath(); g.arc(17, 16, 5, 0, TAU); g.fill();
      g.strokeStyle = '#C8553D'; g.lineWidth = 1.3; g.beginPath(); g.moveTo(17, 16); g.lineTo(20, 13); g.stroke();
      g.fillStyle = '#4A5256'; g.fillRect(7, 42, 7, 5); g.fillRect(21, 42, 7, 5);
      g.fillStyle = '#C5A46D'; g.fillRect(6, 46, 9, 4); g.fillRect(20, 46, 9, 4);
      g.strokeStyle = '#9AA2A6'; g.lineWidth = 2; g.beginPath(); g.moveTo(4, 12); g.quadraticCurveTo(-1, 20, 2, 30); g.stroke();
    });
    spr.cup = mk(48, 42, function (g) {
      g.translate(22, 22);
      g.strokeStyle = '#F7F3EA'; g.lineWidth = 4.5; g.beginPath(); g.arc(13, -1, 6.5, -1.3, 1.3); g.stroke();
      var cg = g.createLinearGradient(-14, 0, 14, 0); cg.addColorStop(0, '#D9CDB6'); cg.addColorStop(0.4, '#FFFFFF'); cg.addColorStop(1, '#C9BCA2');
      g.fillStyle = cg; g.beginPath(); g.moveTo(-14, -12); g.lineTo(14, -12); g.quadraticCurveTo(13, 12, 0, 14); g.quadraticCurveTo(-13, 12, -14, -12); g.fill();
      g.strokeStyle = '#8F826A'; g.lineWidth = 1.2; g.stroke();
      g.fillStyle = '#C8553D'; g.fillRect(-13.3, -4, 26.5, 4);
      g.fillStyle = '#4A2E1A'; g.beginPath(); g.ellipse(0, -12, 14, 4, 0, 0, TAU); g.fill();
      g.fillStyle = '#C89A6A'; g.beginPath(); g.ellipse(-1, -12.5, 7, 1.8, 0, 0, TAU); g.fill();
      g.strokeStyle = '#F7F3EA'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, -12, 14, 4, 0, 0, TAU); g.stroke();
    });
    spr.gcup = mk(76, 76, function (g) {
      var rg = g.createRadialGradient(38, 38, 20, 38, 38, 36);
      rg.addColorStop(0, 'rgba(255,240,200,0.08)'); rg.addColorStop(0.8, 'rgba(227,203,154,0.35)'); rg.addColorStop(1, 'rgba(197,164,109,0.9)');
      g.fillStyle = rg; g.beginPath(); g.arc(38, 38, 34, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(255,248,225,0.9)'; g.lineWidth = 1.5; g.beginPath(); g.arc(38, 38, 33, 0, TAU); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.ellipse(26, 24, 7, 4, -0.7, 0, TAU); g.fill();
      g.translate(36, 42);
      g.fillStyle = '#9C7A3E'; g.beginPath(); g.ellipse(0, 12, 18, 4, 0, 0, TAU); g.fill();
      g.strokeStyle = '#E3CB9A'; g.lineWidth = 4; g.beginPath(); g.arc(12, -2, 6, -1.3, 1.3); g.stroke();
      var cg = g.createLinearGradient(-12, 0, 12, 0); cg.addColorStop(0, '#9C7A3E'); cg.addColorStop(0.45, '#FFF0C8'); cg.addColorStop(1, '#B08A4A');
      g.fillStyle = cg; g.beginPath(); g.moveTo(-12, -12); g.lineTo(12, -12); g.quadraticCurveTo(11, 10, 0, 11); g.quadraticCurveTo(-11, 10, -12, -12); g.fill();
      g.fillStyle = '#6B4426'; g.beginPath(); g.ellipse(0, -12, 12, 3.2, 0, 0, TAU); g.fill();
      g.strokeStyle = '#FFF6DF'; g.lineWidth = 1.2; g.stroke();
    });
    spr.bubble = mk(120, 120, function (g) {
      var rg = g.createRadialGradient(60, 60, 30, 60, 60, 58);
      rg.addColorStop(0, 'rgba(227,203,154,0)'); rg.addColorStop(0.75, 'rgba(227,203,154,0.18)'); rg.addColorStop(0.95, 'rgba(197,164,109,0.75)'); rg.addColorStop(1, 'rgba(197,164,109,0)');
      g.fillStyle = rg; g.fillRect(0, 0, 120, 120);
      g.strokeStyle = 'rgba(255,245,220,0.7)'; g.lineWidth = 1.5; g.beginPath(); g.arc(60, 60, 53, -2.6, -1.4); g.stroke();
    });
    spr.emit = mk(50, 36, function (g) {
      g.fillStyle = '#5C4220'; S.rr(g, 0, 2, 10, 32, 3); g.fill();
      var bg = g.createLinearGradient(0, 8, 0, 28); bg.addColorStop(0, '#F3DDAC'); bg.addColorStop(0.5, '#C5A46D'); bg.addColorStop(1, '#6B5128');
      g.fillStyle = bg; S.rr(g, 8, 8, 28, 20, 5); g.fill();
      g.fillStyle = '#9AA2A6'; g.fillRect(34, 12, 10, 12);
      g.fillStyle = '#E2E7E9'; g.fillRect(42, 14, 7, 8);
      g.fillStyle = '#C8553D'; g.beginPath(); g.arc(20, 18, 3, 0, TAU); g.fill();
    });
    spr.beam = mk(32, 64, function (g) {
      var bg = g.createLinearGradient(0, 0, 0, 64);
      bg.addColorStop(0, 'rgba(255,120,90,0)'); bg.addColorStop(0.25, 'rgba(255,140,100,0.28)'); bg.addColorStop(0.4, 'rgba(255,225,180,0.85)');
      bg.addColorStop(0.5, '#FFFFFF'); bg.addColorStop(0.6, 'rgba(255,225,180,0.85)'); bg.addColorStop(0.75, 'rgba(255,140,100,0.28)'); bg.addColorStop(1, 'rgba(255,120,90,0)');
      g.fillStyle = bg; g.fillRect(0, 0, 32, 64);
    });
    spr.puff = soft('255,255,255', 0.85);
    spr.dust = soft('215,190,150', 0.7);
    spr.flame = soft('255,180,80', 0.9);
    spr.blue = soft('130,225,255', 0.9);
    spr.red = soft('235,80,60', 0.85);
    spr.warm = soft('255,210,140', 0.7);
    spr.gold = soft('227,203,154', 0.9);
  }

  // ---------- parçacıklar (dünya koordinatı) ----------
  // tip: 0 buhar, 1 alev(+), 2 kıvılcım(+), 3 toz, 4 kahve damlası, 5 süt damlası
  function addP(x, y, vx, vy, life, size, grow, type, g) {
    if (parts.length > 380) return;
    parts.push({ x: x, y: y, vx: vx, vy: vy, life: life, max: life, s: size, gr: grow, k: type, g: g || 0 });
  }
  function updParts(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
      p.vy += p.g * dt;
      if (p.k === 0 || p.k === 3) { var dr = 1 - 2.6 * dt; p.vx *= dr; p.vy *= dr; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.s += p.gr * dt;
      if (p.y > WH - 3 && p.vy > 0) {
        if (p.k === 4 || p.k === 5) { p.life = Math.min(p.life, 0.05); }
        else { p.y = WH - 3; p.vx += (Math.random() < 0.5 ? -1 : 1) * Math.abs(p.vy) * 0.6; p.vy *= -0.15; }
      }
    }
  }
  function drawParts(c, additive) {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], a = p.life / p.max;
      var add = p.k === 1 || p.k === 2;
      if (add !== additive) continue;
      var s = p.s;
      if (p.k === 0) { c.globalAlpha = a * 0.55; c.drawImage(spr.puff, p.x - s, p.y - s, s * 2, s * 2); }
      else if (p.k === 3) { c.globalAlpha = a * 0.6; c.drawImage(spr.dust, p.x - s, p.y - s, s * 2, s * 2); }
      else if (p.k === 1) { c.globalAlpha = a; c.drawImage(spr.flame, p.x - s, p.y - s, s * 2, s * 2); }
      else if (p.k === 2) { c.globalAlpha = a; c.drawImage(spr.blue, p.x - s, p.y - s, s * 2, s * 2); }
      else { c.globalAlpha = Math.min(1, a * 2); c.fillStyle = p.k === 4 ? '#6B4426' : '#FFF8EC'; c.beginPath(); c.arc(p.x, p.y, s, 0, TAU); c.fill(); }
    }
    c.globalAlpha = 1;
  }

  // ---------- engeller ----------
  function zEnds(z) { var cx = Math.cos(z.ang) * z.len / 2, sn = Math.sin(z.ang) * z.len / 2; z.ax = z.x - cx; z.ay = z.y - sn; z.bx = z.x + cx; z.by = z.y + sn; }
  function zJag(z) { for (var i = 0; i <= z.n; i++) { var e = (i === 0 || i === z.n) ? 0 : 1; z.o1[i] = S.rand(-7, 7) * e; z.o2[i] = S.rand(-10, 10) * e; } }
  function addZap(x, y, len, ang, w) {
    var z = { x: x, y: y, len: len, ang: ang, w: w || 0, ax: 0, ay: 0, bx: 0, by: 0, minD: 1e9, passed: false, o1: [], o2: [], n: Math.max(3, Math.ceil(len / 22)), pf: Math.random() };
    zEnds(z); zJag(z); zaps.push(z); return z;
  }
  function addBean(x, y) { items.push({ x: x, y: y, k: 0, ph: Math.random() * TAU, pull: false }); }
  function beanArc(x, y) { for (var i = 0; i < 5; i++) addBean(x - 64 + i * 32, y - Math.sin(i / 4 * PI) * 26); }

  var BITMAPS = {
    heart: [' XX   XX ', 'XXXX XXXX', 'XXXXXXXXX', ' XXXXXXX ', '  XXXXX  ', '   XXX   ', '    X    '],
    S: [' XXXX', 'X    ', 'X    ', ' XXX ', '    X', '    X', 'XXXX ']
  };
  function pattern(kind) {
    var pts = [], i;
    if (kind === 'line') { var n = S.randi(6, 10); for (i = 0; i < n; i++) pts.push([i * 34, 0]); }
    else if (kind === 'arc') { for (i = 0; i < 9; i++) pts.push([i * 34, -Math.sin(i / 8 * PI) * 110 + 55]); }
    else if (kind === 'wave') { for (i = 0; i < 16; i++) pts.push([i * 32, Math.sin(i * 0.55) * 80]); }
    else if (kind === 'zig') { for (i = 0; i < 14; i++) { var q = (i % 6) / 6; pts.push([i * 32, (i % 12 < 6 ? q : 1 - q) * 180 - 90]); } }
    else if (kind === 'double') { for (i = 0; i < 9; i++) { pts.push([i * 34, -40]); pts.push([i * 34, 40]); } }
    else {
      var bm = BITMAPS[kind], rows = bm.length;
      for (var r = 0; r < rows; r++) for (var c2 = 0; c2 < bm[r].length; c2++) if (bm[r][c2] === 'X') pts.push([c2 * 30, (r - (rows - 1) / 2) * 30]);
    }
    return pts;
  }
  function placePattern(x, kind, yy) {
    var pts = pattern(kind), minY = 1e9, maxY = -1e9, maxX = 0;
    pts.forEach(function (p) { minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1]); maxX = Math.max(maxX, p[0]); });
    var lo = 60 - minY, hi = WH - 60 - maxY;
    var y = yy == null ? S.rand(lo, Math.max(lo, hi)) : clamp(yy, lo, Math.max(lo, hi));
    pts.forEach(function (p) { addBean(x + p[0], y + p[1]); });
    return maxX;
  }

  // --- parçalar (chunk) ---
  function chBeans(x, d, m) {
    var kind = m < 20 ? 'line' : S.pick(['line', 'arc', 'wave', 'zig', 'double', 'heart', 'S', 'wave', 'arc']);
    var w = placePattern(x, kind, m < 20 ? WH - 120 : null);
    if (m >= nextShieldM && !P.shield) {
      items.push({ x: x + w + 130, y: S.rand(180, WH - 180), k: 1, ph: 0, pull: false });
      nextShieldM = m + S.rand(420, 720);
      w += 200;
    }
    return w + 40;
  }
  function chZaps(x, d, T) {
    var n = T === 0 ? 2 : 2 + S.randi(0, 1 + Math.round(d * 2));
    var cx = x + 120, prevY = -1;
    for (var i = 0; i < n; i++) {
      var o = T === 0 ? S.pick(['h', 'v']) : S.pick(['h', 'v', 'v', 'd', 'd']);
      var len = T === 0 ? S.rand(140, 180) : Math.min(300, S.rand(150, 215) + d * 90);
      var ang = o === 'h' ? 0 : o === 'v' ? PI / 2 : (Math.random() < 0.5 ? 1 : -1) * PI / 4;
      var w = 0;
      if (T >= 2 && Math.random() < 0.12 + d * 0.25) w = (Math.random() < 0.5 ? -1 : 1) * S.rand(0.5, 0.9);
      var ext = (w ? len / 2 : Math.abs(Math.sin(ang)) * len / 2) + 18;
      var y = S.rand(ext + 22, WH - ext - 22);
      if (prevY >= 0 && Math.abs(y - prevY) < 130 && Math.random() < 0.65) y = clamp(WH - y, ext + 22, WH - ext - 22);
      addZap(cx, y, len, ang, w);
      var top = y - ext, bot = y + ext;
      var gy = top > WH - bot ? top / 2 + 10 : (bot + WH) / 2 - 10;
      if (Math.random() < 0.7 && !w) beanArc(cx, clamp(gy, 70, WH - 70));
      prevY = y;
      cx += (T === 0 ? S.rand(420, 500) : S.rand(300, 380) - T * 6) + speed * 0.32;
    }
    return cx - x - 120;
  }
  function chCorridor(x, d) {
    var cols = 3 + S.randi(0, 1 + Math.round(d));
    var gap = Math.max(205, 270 - d * 65);
    var gy = S.rand(gap / 2 + 70, WH - gap / 2 - 70);
    var cx = x + 160, spc = 230 + speed * 0.25;
    for (var i = 0; i < cols; i++) {
      var t = gy - gap / 2, b = gy + gap / 2;
      if (t - 20 > 40) addZap(cx, (20 + t) / 2, t - 20, PI / 2);
      if (WH - 20 - b > 40) addZap(cx, (b + WH - 20) / 2, WH - 20 - b, PI / 2);
      addBean(cx, gy);
      var ngy = clamp(gy + S.rand(-1, 1) * 130, gap / 2 + 50, WH - gap / 2 - 50);
      if (i < cols - 1) { addBean(cx + spc * 0.33, gy + (ngy - gy) * 0.33); addBean(cx + spc * 0.66, gy + (ngy - gy) * 0.66); }
      gy = ngy; cx += spc;
    }
    return cx - x - spc + 120;
  }
  function chRotor(x, d, T) {
    var n = 1 + (T >= 5 && Math.random() < 0.6 ? 1 : 0), cx = x + 240;
    for (var i = 0; i < n; i++) {
      var len = S.rand(190, 240), cy = S.rand(len / 2 + 130, WH - len / 2 - 130);
      addZap(cx, cy, len, Math.random() * PI, (Math.random() < 0.5 ? -1 : 1) * S.rand(0.9, 1.35));
      var rr = len / 2 + 62;
      for (var k = 0; k < 12; k++) { var a = k / 12 * TAU, by = cy + Math.sin(a) * rr; if (by > 55 && by < WH - 55) addBean(cx + Math.cos(a) * rr, by); }
      cx += 520 + speed * 0.3;
    }
    return cx - x - 240;
  }
  function chMissiles(x, d, T) {
    var n = T <= 1 ? 1 : T <= 4 ? S.randi(1, 2) : S.randi(2, 3);
    trig.push({ x: x, fn: function () {
      for (var i = 0; i < n; i++) missiles.push({ st: 'wait', t: 0, delay: i * 0.62, y: P.y, x: 0, rot: 0, bl: 0 });
    } });
    var len = speed * (2.0 + 0.62 * (n - 1)) + 80;
    placePattern(x + 120, 'wave', null);
    return len;
  }
  function chLasers(x, d, T) {
    var waves = T >= 4 && Math.random() < 0.55 ? 2 : 1;
    var lastSafe = -1;
    for (var w = 0; w < waves; w++) {
      var s; do { s = S.randi(0, 4); } while (s === lastSafe);
      lastSafe = s;
      var free = [];
      for (var i = 0; i < 6; i++) if (i !== s && i !== s + 1) free.push(i);
      var k = T <= 3 ? S.randi(1, 2) : T <= 5 ? 3 : 4;
      free.sort(function () { return Math.random() - 0.5; });
      var fire = free.slice(0, Math.min(4, k));
      (function (fire, delay) {
        trig.push({ x: x, fn: function () { fire.forEach(function (ln, j) { lasers.push({ y: LANES[ln], st: 'wait', t: 0, delay: delay + j * 0.06, sl: 0 }); }); } });
      })(fire, w * 2.0);
      var sy0 = (LANES[s] + LANES[s + 1]) / 2;
      var x0 = x + 60 + w * speed * 2.0, x1 = x0 + speed * 2.0;
      for (var bx = x0 + 80; bx < x1 - 40; bx += 48) addBean(bx, sy0);
    }
    return speed * (waves === 2 ? 4.4 : 2.5) + 60;
  }

  // Hareketli süt lazeri: tek ışın, belirgin bir bant içinde yavaşça iner-kalkar; bandın dışı hep güvenli
  function chMovingLaser(x, d, T) {
    var n = T >= 6 ? 2 : 1, amp = n === 2 ? 70 : 95 + Math.min(40, T * 5);
    var top = Math.random() < 0.5;
    var bases = n === 2 ? [180, 540] : [top ? 200 : 520];
    trig.push({ x: x, fn: function () {
      bases.forEach(function (b, j) { lasers.push({ y: b, base: b, amp: amp, ph: Math.random() * TAU, w: 1.6 + T * 0.08, mv: true, st: 'wait', t: 0, delay: j * 0.1, sl: 0 }); });
    } });
    var safeY = n === 2 ? 360 : (top ? 520 : 200);
    for (var bx = x + 140; bx < x + speed * 2.6; bx += 52) addBean(bx, safeY + Math.sin(bx * 0.01) * 40);
    return speed * 3.1 + 60;
  }

  function spawnChunk() {
    var m = (nextX - startX) / 40, T = tierAt(m), d = T / (TIERS.length - 1), x = nextX, type;
    if (m < 25) type = 'beans';
    else {
      var opts = [['zaps', 3], ['beans', T === 0 ? 1.6 : Math.max(0.5, 1.2 - d * 0.7)]];
      if (T >= 1) { opts.push(['missiles', 1 + d]); opts.push(['corridor', 0.9 + d]); }
      if (T >= 2) opts.push(['rotor', 0.7 + d]);
      if (T >= 3) opts.push(['lasers', 1.1 + d * 1.2]);
      if (T >= 4) opts.push(['mlaser', 0.8 + d]);
      var tot = 0, i;
      for (i = 0; i < opts.length; i++) if (!(opts[i][0] === lastType && (sameRun >= 1 || opts[i][0] !== 'zaps'))) tot += opts[i][1];
      var r = Math.random() * tot;
      type = 'zaps';
      for (i = 0; i < opts.length; i++) {
        if (opts[i][0] === lastType && (sameRun >= 1 || opts[i][0] !== 'zaps')) continue;
        r -= opts[i][1]; if (r <= 0) { type = opts[i][0]; break; }
      }
    }
    var len;
    if (type === 'beans') len = chBeans(x, d, m);
    else if (type === 'zaps') len = chZaps(x, d, T);
    else if (type === 'corridor') len = chCorridor(x, d);
    else if (type === 'rotor') len = chRotor(x, d, T);
    else if (type === 'missiles') len = chMissiles(x, d, T);
    else if (type === 'mlaser') len = chMovingLaser(x, d, T);
    else len = chLasers(x, d, T);
    chunkLog.push(type + '@' + Math.round(m)); if (chunkLog.length > 30) chunkLog.shift();
    sameRun = type === lastType ? sameRun + 1 : 0;
    lastType = type;
    nextX = x + len + (T === 0 ? S.rand(320, 440) : S.rand(170, 290) * (1 - d * 0.35)) + speed * 0.2;
  }

  // ---------- oyuncu ----------
  function newPlayer() {
    return { x: 0, y: WH - P_BOT, vy: 0, thr: 0, ground: true, run: 0, step: 0, shield: false, inv: 0, dead: false, rot: 0, vr: 0, vx: 0, tilt: 0, wasHold: false, zapT: 0, rest: false, restT: 0 };
  }

  function reset() {
    layout();
    P = newPlayer(); cap = null;
    startX = 0; P.x = 0;
    camX = P.x - PXR * viewW;
    speed = SPEED0; beans = 0; shields = 0;
    zaps = []; lasers = []; missiles = []; items = []; parts = []; trig = [];
    nextX = startX + viewW * 0.9; lastType = ''; sameRun = 0;
    tier = 0; nearBonus = 0; thrHapT = 0; eveT = 0; slow = 0; overCalled = false; holding = false; keyHold = 0;
    beanStreak = 0; beanT = 0; sfxT = 0; hapT = 0; jagT = 0; lastScore = -1; lastHud = ''; nextShieldM = 140; introT = 0.35;
    flameAcc = 0; puffAcc = 0; deadClock = 0;
    S.hud('☕ 0');
  }

  function emitJet(dt, power) {
    var cs = Math.cos(P.tilt), sn = Math.sin(P.tilt);
    var noz = [[-29, 26], [-15, 26]];
    flameAcc += dt * 150 * power; puffAcc += dt * 60 * power;
    while (flameAcc >= 1) {
      flameAcc -= 1;
      var n = noz[(Math.random() * 2) | 0], wx = P.x + n[0] * cs - n[1] * sn, wy = P.y + n[0] * sn + n[1] * cs;
      addP(wx + S.rand(-2, 2), wy, S.rand(-40, 40) - speed * 0.1, S.rand(480, 680), S.rand(0.14, 0.24), S.rand(8, 13), -34, 1, 0);
    }
    while (puffAcc >= 1) {
      puffAcc -= 1;
      var n2 = noz[(Math.random() * 2) | 0], wx2 = P.x + n2[0] * cs - n2[1] * sn, wy2 = P.y + n2[0] * sn + n2[1] * cs + 6;
      addP(wx2, wy2, S.rand(-60, 40) - speed * 0.15, S.rand(260, 420), S.rand(0.5, 0.85), S.rand(8, 12), 46, 0, -120);
    }
  }

  function toast(t, s) { S.toast(t, s, 1100); }

  function collectBean(it) {
    beans++;
    beanStreak = beanT > 0 ? beanStreak + 1 : 1; beanT = 0.55;
    if (sfxT <= 0) { S.comboSfx('coin', beanStreak - 1, { vol: 0.42 }); sfxT = 0.04; }
    S.haptic('light');
    S.burst(sx(it.x), sy(it.y), { n: 5, colors: [C.goldLight, C.cream, '#fff'], speed: 160, gravity: 140, life: 0.4, size: 3.5 });
    if (beanStreak > 0 && beanStreak % 10 === 0 && clk - lvlClk > 1.3) {
      var lbl = beanStreak >= 30 ? 'EFSANE SERİ' : beanStreak >= 20 ? 'ÇEKİRDEK YAĞMURU' : 'SICAK SERİ';
      S.callout(lbl, { sub: beanStreak + ' ÇEKİRDEK ART ARDA', size: fitSize(lbl, 38) });
      S.sparkle(sx(it.x), sy(it.y), { color: C.goldLight, n: 8, size: 1 });
      S.sfx('coinWin', { vol: 0.4 });
      S.buzz(['light', 60, 'medium', 80, 'success']);
    }
  }
  function collectShield(it) {
    P.shield = true; shields++;
    S.sfx('bonus', { vol: 0.55 }); S.sfx('power', { vol: 0.35 });
    S.buzz(['medium', 90, 'success']);
    S.flash(C.gold, 0.28);
    S.burst(sx(it.x), sy(it.y), { n: 14, colors: [C.gold, C.goldLight, '#fff'], speed: 260, gravity: 120, life: 0.7, size: 5 });
    S.sparkle(sx(it.x), sy(it.y), { color: C.goldLight, n: 9, size: 1.2 });
    S.callout('ALTIN FİNCAN', { sub: 'KALKAN · BİR DARBEYİ EMER', size: fitSize('ALTIN FİNCAN', 38) });
  }

  function hit(kind, ref) {
    if (P.dead || P.inv > 0 || S.game.god) return;
    if (P.shield) {
      P.shield = false; P.inv = 1.3;
      S.sfx('glassBreak', { vol: 0.75 }); S.haptic('rigid'); S.shake(8, 0.3); S.flash(C.goldLight, 0.35);
      S.burst(sx(P.x), sy(P.y), { n: 22, colors: [C.gold, C.goldLight, '#fff'], speed: 340, gravity: 300, life: 0.7, size: 5, shape: 'rect' });
      S.floatText(sx(P.x), sy(P.y) - 60, 'KALKAN!', C.goldLight, 24);
      if (kind === 'missile' && ref) { ref.dead = true; popMissile(ref); }
      return;
    }
    P.dead = true; holding = false; keyHold = 0;
    cap = { x: P.x + 6, y: P.y - 46, vx: speed * 0.55 + 140, vy: -560, rot: 0, vr: S.rand(9, 14) };
    P.vx = speed * 0.95; P.vy = Math.min(P.vy, 0) - 380; P.vr = S.rand(7, 10); P.zapT = 0.55;
    slow = 0.32;
    S.flash(kind === 'laser' ? '#FFF4E0' : '#E4FAFF', 0.85); S.shake(16, 0.55); S.haptic('heavy');
    S.sfx(kind === 'missile' ? 'metalHeavy' : kind === 'laser' ? 'laser' : 'zap', { vol: 0.85, rate: kind === 'laser' ? 0.7 : 1 }); S.sfx('phaserDown', { vol: 0.6 }); S.sfx('error', { vol: 0.35 });
    S.burst(sx(P.x), sy(P.y), { n: 26, colors: kind === 'laser' ? ['#fff', C.milk, C.goldLight] : ['#E9FDFF', '#9FE8FF', C.goldLight], speed: 420, gravity: 260, life: 0.8, size: 4.5, shape: 'rect' });
    if (kind === 'missile' && ref) { ref.dead = true; popMissile(ref); }
  }
  function popMissile(mi) {
    S.burst(sx(mi.x), sy(mi.y), { n: 16, colors: ['#F7F3EA', '#EBDDC5', '#6B4426'], speed: 300, gravity: 500, life: 0.7, size: 5, shape: 'rect' });
    for (var i = 0; i < 10; i++) addP(mi.x, mi.y, S.rand(-260, 160), S.rand(-260, 60), S.rand(0.4, 0.8), S.rand(2, 3.5), 0, 4, 1400);
    S.sfx('punch', { vol: 0.6 });
  }

  function updAlive(dt) {
    var tg = TIERS[tier][1] + (tier < TIERS.length - 1 ? Math.min(30, ((P.x - startX) / 40 - TIERS[tier][0]) * 0.1) : 0);
    tg = Math.min(SPEED_MAX, tg);
    speed += clamp(tg - speed, -60 * dt, 45 * dt);
    if (keyHold > 0) keyHold -= dt;
    var hold = holding || keyHold > 0;
    if (hold) P.thr = Math.min(1, P.thr + dt * 5); else P.thr = 0;
    var a = GRAV - (hold ? THRUST * (0.5 + 0.5 * P.thr) : 0);
    P.vy = clamp(P.vy + a * dt, VUP, VDN);
    P.y += P.vy * dt;
    P.x += speed * dt;
    if (P.y >= WH - P_BOT) {
      if (!P.ground && P.vy > 280) {
        S.sfx('footstep', { vol: 0.45, rate: 0.85 }); S.shake(2, 0.12); S.haptic('soft');
        for (var i = 0; i < 6; i++) addP(P.x + S.rand(-12, 12), WH - 4, S.rand(-160, 160), S.rand(-80, -20), S.rand(0.35, 0.6), S.rand(5, 9), 18, 3, 0);
      }
      P.y = WH - P_BOT; if (P.vy > 0) P.vy = 0; P.ground = true;
    } else P.ground = false;
    if (P.y < P_TOP) {
      P.y = P_TOP; if (P.vy < 0) P.vy = 0;
      if (hold && Math.random() < 0.3) addP(P.x + S.rand(-8, 14), 2, S.rand(-80, 40), S.rand(10, 60), 0.3, 2.5, 0, 2, 300);
    }
    if (hold && !P.wasHold) {
      S.haptic('soft'); thrHapT = 0.28;
      S.tone(170, 0.22, 'triangle', 0.05, 480); S.tone(120, 0.18, 'sawtooth', 0.025, 60);
    }
    if (hold) { thrHapT -= dt; if (thrHapT <= 0) { thrHapT = 0.28; S.haptic('select'); } }
    P.wasHold = hold;
    if (hold) emitJet(dt, 0.55 + 0.45 * P.thr);
    else if (Math.random() < dt * 6) addP(P.x - 21, P.y + 26, S.rand(-20, 20), S.rand(-40, -10), 0.6, 4, 14, 0, -40);
    if (P.ground) {
      P.run += dt * (9 + speed / 45);
      var st = Math.floor(P.run / PI);
      if (st !== P.step) {
        P.step = st;
        S.sfx('footstep', { vol: 0.16, rate: S.rand(0.95, 1.2) });
        if (Math.random() < 0.6) addP(P.x - 6, WH - 4, S.rand(-90, -20), S.rand(-50, -10), 0.4, S.rand(3, 6), 14, 3, 0);
      }
    }
    var tt = P.ground ? 0.04 : clamp(-P.vy / 2600, -0.14, 0.22) + 0.04;
    P.tilt += (tt - P.tilt) * Math.min(1, dt * 10);
    if (P.inv > 0) P.inv -= dt;
  }

  function updDead(dt) {
    deadClock += dt;
    P.vy += GRAV * 0.85 * dt;
    P.y += P.vy * dt; P.x += P.vx * dt; P.rot += P.vr * dt;
    if (P.zapT > 0) P.zapT -= dt;
    if (cap) {
      cap.vy += GRAV * 0.8 * dt; cap.x += cap.vx * dt; cap.y += cap.vy * dt; cap.rot += cap.vr * dt;
      if (cap.y > WH - 6) { cap.y = WH - 6; if (cap.vy > 120) { cap.vy *= -0.4; cap.vr *= 0.5; } else { cap.vy = 0; cap.vr *= 0.9; cap.vx *= 0.9; cap.rot += (Math.round(cap.rot / TAU) * TAU - cap.rot) * Math.min(1, dt * 8); } cap.vx *= 0.97; }
    }
    if (P.slide) {
      P.y = WH - P_BOT; P.vy = 0;
      P.vx = Math.max(0, P.vx - 820 * dt);
      P.rot += (Math.round(P.rot / TAU) * TAU - P.rot) * Math.min(1, dt * 14);
      if (P.vx > 40 && Math.random() < 0.7) addP(P.x + S.rand(-18, 18), WH - 4, S.rand(-60, 30), S.rand(-60, -10), 0.5, S.rand(5, 8), 16, 3, 0);
      if (P.vx <= 0) { P.vx = 0; P.restT += dt; }
    } else {
    var rad = 19 + 25 * Math.abs(Math.cos(P.rot));
    if (P.y >= WH - rad) {
      P.y = WH - rad;
      if (P.vy > 230) {
        P.vy = -P.vy * 0.42; P.vr = P.vr * 0.55 + S.rand(-2, 2); P.vx *= 0.8;
        S.sfx(P.vy < -250 ? 'metalHeavy' : 'punch', { vol: 0.55 }); S.haptic('medium'); S.shake(5, 0.18);
        for (var i = 0; i < 8; i++) addP(P.x + S.rand(-16, 16), WH - 4, S.rand(-200, 200), S.rand(-120, -20), S.rand(0.4, 0.7), S.rand(6, 10), 20, 3, 0);
      } else {
        P.vy = 0; P.slide = true; P.vr = 0;
        S.sfx('footstep', { vol: 0.5, rate: 0.7 }); S.haptic('soft');
      }
    } else P.vx = Math.max(0, P.vx - 40 * dt);
    }
    if (!overCalled && (P.restT > 0.45 || deadClock > 5)) {
      overCalled = true;
      var m = Math.floor((P.x - startX) / 40);
      S.gameOver({ stats: [['Mesafe', m + ' m'], ['Çekirdek', beans], ['Kalkan', shields]], delay: 450 });
    }
  }

  function updZaps(dt) {
    jagT -= dt;
    var rej = jagT <= 0; if (rej) jagT = 0.045;
    for (var i = zaps.length - 1; i >= 0; i--) {
      var z = zaps[i];
      if (z.w) { z.ang += z.w * dt; zEnds(z); }
      if (Math.max(z.ax, z.bx) < camX - 80) { zaps[i] = zaps[zaps.length - 1]; zaps.pop(); continue; }
      var vis = Math.min(z.ax, z.bx) < camX + viewW + 40;
      if (!vis) continue;
      if (rej) zJag(z);
      z.pf += dt;
      if (z.pf > 0.22) { z.pf = S.rand(0, 0.1); var e = Math.random() < 0.5; addP(e ? z.ax : z.bx, (e ? z.ay : z.by) - 8, S.rand(-20, 20), S.rand(-70, -30), 0.7, 5, 16, 0, -20); if (Math.random() < 0.5) addP(e ? z.ax : z.bx, e ? z.ay : z.by, S.rand(-160, 160), S.rand(-160, 160), 0.18, 3, 0, 2, 0); }
      if (P.dead) continue;
      var d = zapDist(z);
      if (d < z.minD) z.minD = d;
      if (d < P_R + 8) { hit('zap', z); continue; }
      if (!z.passed && Math.max(z.ax, z.bx) < P.x - 30) {
        z.passed = true;
        if (z.minD < P_R + 34) { nearBonus += 5; S.floatText(sx(P.x) + 10, sy(P.y) - 50, 'KIL PAYI +5', '#BFF4FF', 18); S.sfx('pep', { vol: 0.5, rate: 1.15 }); S.sfx('zap', { vol: 0.15, rate: 1.5 }); S.haptic('rigid'); }
      }
    }
  }

  function updMissiles(dt) {
    for (var i = missiles.length - 1; i >= 0; i--) {
      var mi = missiles[i];
      mi.t += dt;
      if (mi.dead || (P.dead && mi.st !== 'fly')) { missiles.splice(i, 1); continue; }
      if (mi.st === 'wait') { if (mi.t >= mi.delay) { mi.st = 'warn'; mi.t = 0; mi.y = P.y; S.sfx('tick', { vol: 0.5 }); } continue; }
      if (mi.st === 'warn') {
        mi.y += (P.y - mi.y) * Math.min(1, dt * 5);
        mi.bl += dt; if (mi.bl > 0.24) { mi.bl = 0; S.tone(880, 0.05, 'square', 0.025); }
        if (mi.t > 1.0) { mi.st = 'lock'; mi.t = 0; S.tone(1320, 0.12, 'square', 0.03); S.haptic('warning'); }
      } else if (mi.st === 'lock') {
        if (mi.t > 0.32) { mi.st = 'fly'; mi.t = 0; mi.x = camX + viewW + 50; S.sfx('spaceTrash', { vol: 0.55 }); S.haptic('light'); }
      } else {
        mi.x -= MSPD * dt; mi.rot -= dt * 11;
        if (Math.random() < 0.8) addP(mi.x + 18, mi.y + S.rand(-6, 6), S.rand(40, 120), S.rand(-40, 40), S.rand(0.3, 0.55), S.rand(5, 8), 22, 0, -30);
        if (Math.random() < 0.35) addP(mi.x + 14, mi.y, S.rand(60, 160), S.rand(-60, 20), 0.5, S.rand(1.6, 2.8), 0, 4, 900);
        if (!P.dead && capDist(mi.x, mi.y) < P_R + 15) { hit('missile', mi); continue; }
        if (mi.x < camX - 100) missiles.splice(i, 1);
      }
    }
  }

  function updLasers(dt) {
    if (lzT > 0) lzT -= dt;
    for (var i = lasers.length - 1; i >= 0; i--) {
      var l = lasers[i];
      l.t += dt;
      var dur = l.mv ? 2.2 : 1.0;
      if (l.mv && l.st !== 'wait') { l.t2 = (l.t2 || 0) + dt; l.y = l.base + Math.sin(l.ph + l.t2 * l.w) * l.amp; }
      if (P.dead && (l.st === 'wait' || l.st === 'charge')) { l.st = 'off'; l.t = 0; }
      if (l.st === 'wait') { if (l.t >= l.delay) { l.st = 'charge'; l.t = 0; if (lzT <= 0) { lzT = 0.3; S.tone(260, 1.1, 'sine', 0.03, 760); } } }
      else if (l.st === 'charge') {
        l.sl = Math.min(1, l.sl + dt * 4);
        if (l.t >= 1.2) { l.st = 'fire'; l.t = 0; if (lzT <= 0) { lzT = 0.3; S.sfx('laser', { vol: 0.55, rate: S.rand(0.9, 1.1) }); S.shake(4, 0.15); S.haptic('light'); } }
      } else if (l.st === 'fire') {
        if (Math.random() < 0.5) addP(camX + Math.random() * viewW, l.y + S.rand(-6, 6), S.rand(-60, 60), S.rand(-140, -40), 0.5, S.rand(1.5, 3), 0, 5, 700);
        if (!P.dead && l.t > 0.06 && l.t < dur - 0.05 && Math.abs(P.y - l.y) < P_BOT + 6) hit('laser', l);
        if (l.t >= dur) { l.st = 'off'; l.t = 0; }
      } else {
        l.sl = Math.max(0, l.sl - dt * 3.5);
        if (l.t > 0.4) lasers.splice(i, 1);
      }
    }
  }

  function updItems(dt) {
    for (var i = items.length - 1; i >= 0; i--) {
      var it = items[i];
      if (it.x < camX - 60) { items[i] = items[items.length - 1]; items.pop(); continue; }
      if (P.dead || it.x > camX + viewW + 40) continue;
      var d = capDist(it.x, it.y);
      if (it.k === 0 && d < 70) it.pull = true;
      if (it.pull) {
        var dx = P.x - it.x, dy = P.y - it.y, l = Math.sqrt(dx * dx + dy * dy) || 1;
        it.x += dx / l * 900 * dt + speed * dt; it.y += dy / l * 900 * dt;
      }
      if (d < P_R + (it.k ? 26 : 16)) {
        if (it.k === 0) collectBean(it); else collectShield(it);
        items[i] = items[items.length - 1]; items.pop();
      }
    }
  }

  function update(dt) {
    clk += dt; cityDrift += dt * 4;
    if (slow > 0) { slow -= dt; dt *= 0.3; }
    if (introT > 0) { introT -= dt; if (introT <= 0) toast('BASILI TUT', 'UÇMAK İÇİN'); }
    if (!P.dead) updAlive(dt); else updDead(dt);
    camX = P.x - PXR * viewW;
    if (!P.dead) {
      while (nextX < camX + viewW + 500) spawnChunk();
      while (trig.length && trig[0].x <= P.x) trig.shift().fn();
    }
    updZaps(dt); updMissiles(dt); updLasers(dt); updItems(dt); updParts(dt);
    if (beanT > 0) beanT -= dt;
    if (sfxT > 0) sfxT -= dt;
    if (hapT > 0) hapT -= dt;
    var m = Math.floor((P.x - startX) / 40);
    var score = m + beans + nearBonus;
    if (score !== lastScore && !overCalled) { lastScore = score; S.setScore(score, false); }
    var hud = '☕ ' + beans + (P.shield ? '  ·  KALKAN' : '');
    if (hud !== lastHud) { lastHud = hud; S.hud(hud, P.shield); }
    var nt = tierAt(m);
    if (!P.dead && nt > tier) {
      tier = nt;
      S.levelUp(tier + 1, TIERS[tier][2], m + ' m');
      S.buzz([110, 'light', 80, 'success']); lvlClk = clk;
    }
    var e = clamp((m - 60) / 750, 0, 1); eveT = e * e * (3 - 2 * e);
  }

  // ---------- çizim ----------
  function tile(c, s, off, y) {
    var w = s.w, x0 = -(((off % w) + w) % w);
    var cw = s.width - 2;
    for (var x = x0; x < viewW; x += w) c.drawImage(s, 1, 0, cw, s.height, x, y, w + 0.5, s.h);
  }

  function leg(c, hx, hy, a1, a2) {
    var kx = hx + Math.sin(a1) * 13, ky = hy + Math.cos(a1) * 13;
    var fx = kx + Math.sin(a1 - a2) * 13, fy = ky + Math.cos(a1 - a2) * 13;
    c.beginPath(); c.moveTo(hx, hy); c.lineTo(kx, ky); c.lineTo(fx, fy); c.stroke();
    c.fillStyle = '#2A1C12'; c.beginPath(); c.ellipse(fx + 3.5, fy + 1.5, 6.5, 3.4, 0, 0, TAU); c.fill();
  }
  function arm(c, sx0, sy0, a1, a2, col) {
    var ex = sx0 + Math.sin(a1) * 11, ey = sy0 + Math.cos(a1) * 11;
    var hx = ex + Math.sin(a1 + a2) * 10, hy = ey + Math.cos(a1 + a2) * 10;
    c.strokeStyle = col; c.lineWidth = 6; c.beginPath(); c.moveTo(sx0, sy0); c.lineTo(ex, ey); c.lineTo(hx, hy); c.stroke();
    c.fillStyle = '#E3B48A'; c.beginPath(); c.arc(hx, hy, 3.6, 0, TAU); c.fill();
  }

  function drawCap(c, x, y, w, rot) {
    // Serenity barista şapkası: yeşil kubbe, altın şerit ve düğme, sağa bakan siper
    c.save(); c.translate(x, y); if (rot) c.rotate(rot);
    var h = w * 0.36;
    c.fillStyle = '#193B24'; c.beginPath(); c.ellipse(w * 0.5, h * 0.05, w * 0.32, w * 0.075, 0.05, 0, TAU); c.fill();
    c.fillStyle = '#2D5925'; c.beginPath(); c.moveTo(-w * 0.55, h * 0.1); c.lineTo(-w * 0.55, -h * 0.25); c.quadraticCurveTo(-w * 0.5, -h * 1.1, 0, -h * 1.12); c.quadraticCurveTo(w * 0.5, -h * 1.1, w * 0.55, -h * 0.25); c.lineTo(w * 0.55, h * 0.1); c.closePath(); c.fill();
    c.fillStyle = 'rgba(255,255,255,0.14)'; c.beginPath(); c.ellipse(-w * 0.18, -h * 0.62, w * 0.18, h * 0.22, -0.4, 0, TAU); c.fill();
    c.fillStyle = '#C5A46D'; c.fillRect(-w * 0.55, -h * 0.12, w * 1.1, h * 0.2);
    c.beginPath(); c.arc(0, -h * 1.1, w * 0.06, 0, TAU); c.fill();
    c.fillStyle = '#F7F3EA'; c.beginPath(); c.ellipse(-w * 0.05, -h * 0.55, w * 0.06, w * 0.1, -0.6, 0, TAU); c.fill();
    c.restore();
  }

  function drawBarista(c) {
    if (!S.img.jbRun0 || !S.img.jbRun0.naturalWidth) { drawBaristaVec(c); return; }
    var hold = (holding || keyHold > 0) && !P.dead;
    var fr;
    if (P.dead) fr = P.slide ? 'jbSlide' : 'jbHit';
    else if (P.ground) fr = ['jbRun0', 'jbRun1', 'jbRun2', 'jbRun1'][Math.floor(P.run / (PI / 2)) % 4];
    else fr = hold || P.vy < 60 ? 'jbFly' : 'jbFall';
    var meta = FRAMES[fr];
    c.save(); c.translate(P.x, P.y); c.rotate(P.dead ? P.rot : P.tilt);
    if (P.inv > 0 && !P.dead && Math.floor(P.inv * 14) % 2 === 0) c.globalAlpha = 0.45;
    var ga = c.globalAlpha;
    var cy = P_BOT - FH / 2;
    // jet alevi + espresso jetpack (gövdenin arkasında)
    if (!P.dead || !P.slide) {
      var bob = P.ground && !P.dead ? Math.abs(Math.sin(P.run)) * -2 : 0;
      if (P.thr > 0 && !P.dead) {
        c.globalCompositeOperation = 'lighter';
        for (var f = 0; f < 2; f++) {
          var nx = f ? -14 : -28, ny = 22 + bob, L = (18 + 16 * P.thr) * (0.85 + Math.random() * 0.3);
          c.globalAlpha = 0.85;
          c.fillStyle = 'rgba(255,140,60,0.75)'; c.beginPath(); c.moveTo(nx - 5.5, ny); c.quadraticCurveTo(nx - 3, ny + L * 0.6, nx, ny + L); c.quadraticCurveTo(nx + 3, ny + L * 0.6, nx + 5.5, ny); c.closePath(); c.fill();
          c.fillStyle = 'rgba(255,240,200,0.95)'; c.beginPath(); c.moveTo(nx - 2.8, ny); c.quadraticCurveTo(nx - 1.5, ny + L * 0.4, nx, ny + L * 0.62); c.quadraticCurveTo(nx + 1.5, ny + L * 0.4, nx + 2.8, ny); c.closePath(); c.fill();
          c.globalAlpha = 0.6; c.drawImage(spr.flame, nx - 17, ny - 9, 34, 34);
        }
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = ga;
      }
      c.drawImage(spr.pack, -40, -32 + bob, 40, 55);
      // askı kayışları
      c.fillStyle = '#5B3A24'; c.fillRect(-6, -22 + bob, 5, 4); c.fillRect(-6, 4 + bob, 5, 4);
    }
    S.draw(fr, 0, cy, FW, FH);
    if (!P.dead && meta) {
      var hx = (meta[0] - 0.5) * FW, hy = cy - FH / 2 + meta[1] * FH;
      drawCap(c, hx, hy + 5, meta[2] * FW * 1.08, 0);
    }
    c.restore();
    c.globalAlpha = 1;
    if (cap) drawCap(c, cap.x, cap.y, 40, cap.rot);
    if (P.zapT > 0) {
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, P.zapT * 2.2) * (0.6 + 0.4 * Math.random());
      c.drawImage(spr.blue, P.x - 60, P.y - 60, 120, 120);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    if (P.shield) {
      var pul = 1 + Math.sin(clk * 5) * 0.04;
      c.globalAlpha = 0.85; c.drawImage(spr.bubble, P.x - 4 - 64 * pul, P.y - 6 - 64 * pul, 128 * pul, 128 * pul); c.globalAlpha = 1;
    }
  }

  function drawBaristaVec(c) {
    var air = !P.ground || P.dead;
    var r = P.run, sw = Math.sin(r);
    c.save(); c.translate(P.x, P.y); c.rotate(P.dead ? P.rot : P.tilt); c.scale(PS, PS);
    if (P.inv > 0 && !P.dead && Math.floor(P.inv * 14) % 2 === 0) c.globalAlpha = 0.45;
    c.lineCap = 'round'; c.lineJoin = 'round';
    // arka bacak & kol
    c.strokeStyle = '#1B2620'; c.lineWidth = 7;
    if (!air) leg(c, -2, 12, -sw * 0.8, Math.max(0, Math.cos(r)) * 1.1 + 0.15);
    else leg(c, -3, 12, -0.15 + clamp(P.vy / 3000, -0.2, 0.2), 0.9);
    if (!air) arm(c, -1, -9, sw * 0.9, -0.6, '#D8CFBD');
    else arm(c, -1, -9, -0.5, -0.4, '#D8CFBD');
    // jet alevi
    if (P.thr > 0 && !P.dead) {
      c.globalCompositeOperation = 'lighter';
      for (var f = 0; f < 2; f++) {
        var nx = f ? -13.5 : -27.5, L = (16 + 14 * P.thr) * (0.85 + Math.random() * 0.3);
        c.globalAlpha = 0.85;
        c.fillStyle = 'rgba(255,140,60,0.75)'; c.beginPath(); c.moveTo(nx - 5, 23); c.quadraticCurveTo(nx - 3, 23 + L * 0.6, nx, 23 + L); c.quadraticCurveTo(nx + 3, 23 + L * 0.6, nx + 5, 23); c.closePath(); c.fill();
        c.fillStyle = 'rgba(255,240,200,0.95)'; c.beginPath(); c.moveTo(nx - 2.5, 23); c.quadraticCurveTo(nx - 1.5, 23 + L * 0.4, nx, 23 + L * 0.62); c.quadraticCurveTo(nx + 1.5, 23 + L * 0.4, nx + 2.5, 23); c.closePath(); c.fill();
        c.globalAlpha = 0.6; c.drawImage(spr.flame, nx - 16, 14, 32, 32);
      }
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = (P.inv > 0 && Math.floor(P.inv * 14) % 2 === 0) ? 0.45 : 1;
    }
    // jetpack
    c.drawImage(spr.pack, -38, -28, 38, 52);
    // gövde
    c.fillStyle = '#F7F3EA'; S.rr(c, -9, -16, 19, 31, 6); c.fill();
    c.fillStyle = '#2D5925'; c.beginPath(); c.moveTo(1, -13); c.lineTo(9, -13); c.lineTo(10, -3); c.lineTo(12, 18); c.lineTo(-4, 18); c.lineTo(-2, -3); c.lineTo(1, -3); c.closePath(); c.fill();
    c.strokeStyle = '#C5A46D'; c.lineWidth = 1; c.stroke();
    c.strokeStyle = '#2D5925'; c.lineWidth = 2; c.beginPath(); c.moveTo(1, -13); c.lineTo(-3, -17); c.stroke();
    c.fillStyle = '#C5A46D'; c.beginPath(); c.ellipse(5, 5, 2, 3.6, 0.5, 0, TAU); c.fill();
    c.fillStyle = '#1F2B24'; c.fillRect(-8, -1, 3, 3);
    // ön bacak
    c.strokeStyle = '#233026'; c.lineWidth = 7;
    if (!air) leg(c, 2, 12, sw * 0.8, Math.max(0, -Math.cos(r)) * 1.1 + 0.15);
    else leg(c, 2, 12, 0.45 + clamp(P.vy / 2500, -0.25, 0.25), 0.7);
    // baş
    c.fillStyle = '#E9BC93'; c.beginPath(); c.arc(3, -27, 10.5, 0, TAU); c.fill();
    c.fillStyle = '#3A2418'; c.beginPath(); c.arc(1, -28, 10.6, PI * 0.55, PI * 1.25); c.lineTo(1, -28); c.fill();
    c.fillStyle = '#E2AE84'; c.beginPath(); c.arc(-1, -26, 2.6, 0, TAU); c.fill();
    c.fillStyle = '#2D5925'; c.beginPath(); c.arc(3, -30, 11, PI * 1.02, PI * 1.98); c.closePath(); c.fill();
    c.fillStyle = '#193B24'; c.beginPath(); c.ellipse(15, -30.5, 8.5, 2.4, 0.08, 0, TAU); c.fill();
    c.fillStyle = '#C5A46D'; c.beginPath(); c.arc(3, -40.5, 1.8, 0, TAU); c.fill(); c.fillRect(-7, -32, 20, 1.4);
    if (P.dead) {
      c.strokeStyle = '#233026'; c.lineWidth = 1.4;
      c.beginPath(); c.moveTo(6.5, -28.5); c.lineTo(9.5, -25.5); c.moveTo(9.5, -28.5); c.lineTo(6.5, -25.5); c.stroke();
      c.beginPath(); c.arc(9, -20.5, 2.2, PI * 1.1, PI * 1.9); c.stroke();
    } else {
      c.fillStyle = '#233026'; c.beginPath(); c.arc(8.5, -27, 1.5, 0, TAU); c.fill();
      c.strokeStyle = '#8A4A2C'; c.lineWidth = 1.2; c.beginPath(); c.arc(8.5, -23, 3, 0.2, PI * 0.75); c.stroke();
      c.fillStyle = 'rgba(214,120,100,0.35)'; c.beginPath(); c.arc(6, -23, 2.4, 0, TAU); c.fill();
    }
    // ön kol
    if (P.dead) arm(c, 2, -9, 2.4 + Math.sin(clk * 8) * 0.3, 0.5, '#F7F3EA');
    else if (!air) arm(c, 2, -9, -sw * 0.9, -0.7, '#F7F3EA');
    else arm(c, 2, -9, 1.25 + clamp(P.vy / 3000, -0.25, 0.25), 0.35, '#F7F3EA');
    c.restore();
    c.globalAlpha = 1;
    if (P.zapT > 0) {
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = Math.min(1, P.zapT * 2.2) * (0.6 + 0.4 * Math.random());
      c.drawImage(spr.blue, P.x - 60, P.y - 60, 120, 120);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    if (P.shield) {
      var pul = 1 + Math.sin(clk * 5) * 0.04;
      c.globalAlpha = 0.85; c.drawImage(spr.bubble, P.x - 6 - 58 * pul, P.y - 58 * pul, 116 * pul, 116 * pul); c.globalAlpha = 1;
    }
  }

  function zLine(c, z, o) {
    var dx = (z.bx - z.ax) / z.n, dy = (z.by - z.ay) / z.n, l = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / l, ny = dx / l;
    c.moveTo(z.ax, z.ay);
    for (var i = 1; i <= z.n; i++) c.lineTo(z.ax + dx * i + nx * o[i], z.ay + dy * i + ny * o[i]);
  }
  function drawZaps(c) {
    var lo = camX - 60, hi = camX + viewW + 60, vis = [], i, z;
    for (i = 0; i < zaps.length; i++) { z = zaps[i]; if (Math.max(z.ax, z.bx) > lo && Math.min(z.ax, z.bx) < hi) vis.push(z); }
    if (!vis.length) return;
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.strokeStyle = 'rgba(30,50,45,0.55)'; c.lineWidth = 7; c.beginPath();
    for (i = 0; i < vis.length; i++) { z = vis[i]; c.moveTo(z.ax, z.ay); c.lineTo(z.bx, z.by); }
    c.stroke();
    c.globalCompositeOperation = 'lighter';
    var fl = 0.8 + Math.random() * 0.2;
    c.strokeStyle = 'rgba(80,190,255,' + (0.16 * fl) + ')'; c.lineWidth = 26; c.beginPath();
    for (i = 0; i < vis.length; i++) { z = vis[i]; c.moveTo(z.ax, z.ay); c.lineTo(z.bx, z.by); }
    c.stroke();
    c.strokeStyle = 'rgba(130,225,255,0.4)'; c.lineWidth = 8; c.beginPath();
    for (i = 0; i < vis.length; i++) zLine(c, vis[i], vis[i].o1);
    c.stroke();
    c.strokeStyle = 'rgba(190,245,255,0.75)'; c.lineWidth = 1.8; c.beginPath();
    for (i = 0; i < vis.length; i++) zLine(c, vis[i], vis[i].o2);
    c.stroke();
    c.strokeStyle = '#F2FEFF'; c.lineWidth = 2.6; c.beginPath();
    for (i = 0; i < vis.length; i++) zLine(c, vis[i], vis[i].o1);
    c.stroke();
    for (i = 0; i < vis.length; i++) { z = vis[i]; c.drawImage(spr.blue, z.ax - 34, z.ay - 34, 68, 68); c.drawImage(spr.blue, z.bx - 34, z.by - 34, 68, 68); }
    c.globalCompositeOperation = 'source-over';
    for (i = 0; i < vis.length; i++) { z = vis[i]; c.drawImage(spr.node, z.ax - 22, z.ay - 22, 44, 44); c.drawImage(spr.node, z.bx - 22, z.by - 22, 44, 44); }
  }

  function drawItems(c) {
    var lo = camX - 40, hi = camX + viewW + 40;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.x < lo || it.x > hi) continue;
      if (it.k === 0) {
        var w = 32 * (0.55 + 0.45 * Math.abs(Math.cos(clk * 2.6 + it.ph)));
        c.drawImage(spr.bean, it.x - w / 2, it.y - 19 + Math.sin(clk * 3 + it.ph) * 2.5, w, 38);
      } else {
        var bob = Math.sin(clk * 3) * 6;
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.5 + 0.2 * Math.sin(clk * 6);
        c.drawImage(spr.gold, it.x - 60, it.y - 60 + bob, 120, 120);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
        c.drawImage(spr.gcup, it.x - 38, it.y - 38 + bob, 76, 76);
      }
    }
  }

  function drawMissiles(c) {
    for (var i = 0; i < missiles.length; i++) {
      var mi = missiles[i];
      if (mi.st === 'wait') continue;
      if (mi.st === 'fly') {
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.6;
        c.drawImage(spr.red, mi.x - 36, mi.y - 36, 72, 72);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
        c.save(); c.translate(mi.x, mi.y); c.rotate(mi.rot); c.drawImage(spr.cup, -22, -22, 48, 42); c.restore();
      } else {
        var x = camX + viewW - 30, lock = mi.st === 'lock';
        var on = lock ? Math.floor(mi.t * 16) % 2 === 0 : Math.floor(mi.t * 8) % 2 === 0;
        var rr = lock ? 24 - mi.t * 20 : 22 + Math.sin(mi.t * 12) * 2;
        c.globalAlpha = 0.35; c.strokeStyle = '#C8553D'; c.lineWidth = 3; c.beginPath(); c.arc(x, mi.y, rr + 8, 0, TAU); c.stroke();
        c.globalAlpha = on ? 1 : 0.55;
        c.fillStyle = lock ? '#E0503A' : 'rgba(200,85,61,0.92)'; c.beginPath(); c.arc(x, mi.y, 20, 0, TAU); c.fill();
        c.strokeStyle = '#F7F3EA'; c.lineWidth = 2.5; c.stroke();
        c.fillStyle = '#F7F3EA'; c.font = S.font(24, 900); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('!', x, mi.y + 1);
        c.beginPath(); c.moveTo(x - 30, mi.y); c.lineTo(x - 24, mi.y - 6); c.lineTo(x - 24, mi.y + 6); c.closePath(); c.fill();
        c.globalAlpha = 1;
      }
    }
  }

  function drawLasers(c) {
    for (var i = 0; i < lasers.length; i++) {
      var l = lasers[i];
      if (l.st === 'wait') continue;
      var e = S.ease.outCubic(l.sl), lx = -50 + e * 50, rx = viewW + 50 - e * 50;
      if (l.mv && l.st !== 'off') {
        c.fillStyle = 'rgba(232,90,64,' + (l.st === 'charge' ? 0.11 + 0.06 * Math.sin(clk * 10) : 0.09) + ')'; c.fillRect(0, l.base - l.amp - 14, viewW, l.amp * 2 + 28);
        c.fillStyle = 'rgba(232,90,64,0.35)'; c.fillRect(0, l.base - l.amp - 15, viewW, 1.5); c.fillRect(0, l.base + l.amp + 14, viewW, 1.5);
      }
      if (l.st === 'charge') {
        var k = l.t / 1.2;
        c.setLineDash([10, 12]); c.lineDashOffset = -clk * 90;
        c.strokeStyle = 'rgba(232,90,64,' + (0.35 + 0.5 * k * (0.6 + 0.4 * Math.sin(clk * 30))) + ')'; c.lineWidth = 2 + k * 3;
        c.beginPath(); c.moveTo(lx + 48, l.y); c.lineTo(rx - 48, l.y); c.stroke();
        c.setLineDash([]);
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.4 + 0.6 * k;
        var gs = 20 + 50 * k;
        c.drawImage(spr.red, lx + 48 - gs / 2, l.y - gs / 2, gs, gs); c.drawImage(spr.red, rx - 48 - gs / 2, l.y - gs / 2, gs, gs);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      } else if (l.st === 'fire') {
        var ld = l.mv ? 2.2 : 1.0, th = (l.t < 0.08 ? l.t / 0.08 : l.t > ld - 0.1 ? Math.max(0, (ld - l.t) / 0.1) : 1) * (1 + Math.sin(clk * 50) * 0.06);
        var bw = spr.beam.width, bh = spr.beam.height;
        c.drawImage(spr.beam, bw * 0.25, 0, bw * 0.5, bh, lx + 40, l.y - 32 * th, rx - lx - 80, 64 * th);
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = 0.55 * th;
        c.drawImage(spr.beam, bw * 0.25, 0, bw * 0.5, bh, lx + 40, l.y - 52 * th, rx - lx - 80, 104 * th);
        c.drawImage(spr.warm, lx + 10, l.y - 45, 90, 90); c.drawImage(spr.warm, rx - 100, l.y - 45, 90, 90);
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      }
      c.drawImage(spr.emit, lx, l.y - 18, 50, 36);
      c.save(); c.translate(rx, l.y); c.scale(-1, 1); c.drawImage(spr.emit, 0, -18, 50, 36); c.restore();
    }
  }

  function drawCity(c) {
    var W = S.W, n = city.length;
    if (!n) { c.fillStyle = '#132A1B'; c.fillRect(-20, -20, W + 40, S.H + 40); return; }
    var px = camX * sc, prev = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = false;
    for (var i = 0; i < n; i++) {
      var o = (px * CITY_F[i] + (i === 1 ? cityDrift : 0)) % cityW;
      var x = -o; if (x > 0) x -= cityW;
      for (; x < W + 20; x += cityW - 1) c.drawImage(city[i], Math.round(x) - 20, cityTop, cityW, cityH);
    }
    c.imageSmoothingEnabled = prev;
    c.fillStyle = cityShade; c.fillRect(-20, ceilY, W + 40, floorY - ceilY);
  }

  function draw(c) {
    if (!P) return;
    var W = S.W, H = S.H, vw = viewW, i, x0, x1, xx, D;
    drawCity(c);
    c.save();
    c.translate(0, ceilY); c.scale(sc, sc);
    // tavan
    var ctop = -ceilY / sc - 4;
    c.fillStyle = '#21151A'; c.fillRect(-4, ctop, vw + 8, -ctop - 24);
    c.fillStyle = '#3B2A1C'; c.fillRect(-4, -24, vw + 8, 24);
    c.fillStyle = '#C5A46D'; c.fillRect(-4, -3, vw + 8, 3);
    var o1 = camX; D = 220;
    for (xx = -((o1 % D) + D) % D; xx < vw; xx += D) { c.fillStyle = '#160D10'; c.fillRect(xx, ctop, 26, -ctop - 24); c.fillStyle = 'rgba(255,220,170,0.08)'; c.fillRect(xx, ctop, 4, -ctop - 24); }
    // zemin
    tile(c, spr.floor, camX, WH);
    c.restore();
    // akşam tonu
    if (eveT > 0.005) {
      var k = Math.round(eveT * 200);
      if (k !== tintK) { tintK = k; var t = k / 200 * 0.7; tintStr = 'rgb(' + Math.round(255 - 95 * t) + ',' + Math.round(255 - 125 * t) + ',' + Math.round(255 - 100 * t) + ')'; }
      c.globalCompositeOperation = 'multiply'; c.fillStyle = tintStr; c.fillRect(-20, -20, W + 40, H + 40); c.globalCompositeOperation = 'source-over';
    }
    c.save();
    c.translate(0, ceilY); c.scale(sc, sc);
    // lambalar (0.8)
    var o8 = camX * 0.8; D = 330;
    x0 = Math.floor((o8 - 100) / D); x1 = Math.ceil((o8 + vw + 100) / D);
    var glow = 0.28 + 0.62 * eveT;
    for (i = x0; i <= x1; i++) {
      xx = i * D + 80 - o8;
      var cl = 70 + hsh(i, 3) * 90, sw = Math.sin(clk * 1.3 + i) * 3;
      c.strokeStyle = '#0E1F14'; c.lineWidth = 2; c.beginPath(); c.moveTo(xx, -24); c.lineTo(xx + sw, cl); c.stroke();
      c.drawImage(spr.lamp, xx + sw - 42, cl - 2, 84, 70);
      c.globalCompositeOperation = 'lighter'; c.globalAlpha = glow;
      c.drawImage(spr.warm, xx + sw - 120, cl + 52 - 120, 240, 240);
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
    }
    drawLasers(c);
    c.translate(-camX, 0);
    drawZaps(c);
    drawItems(c);
    drawParts(c, false);
    c.globalCompositeOperation = 'lighter'; drawParts(c, true); c.globalCompositeOperation = 'source-over';
    // oyuncu gölgesi
    var hgt = clamp((WH - P.y - P_BOT) / 500, 0, 1);
    c.fillStyle = 'rgba(0,0,0,' + (0.28 * (1 - hgt * 0.7)) + ')'; c.beginPath(); c.ellipse(P.x - 4, WH + 3, 26 * (1 - hgt * 0.5), 5, 0, 0, TAU); c.fill();
    drawBarista(c);
    drawMissiles(c);
    c.restore();
    c.fillStyle = vignette; c.fillRect(0, 0, W, H);
  }

  function idle(dt) {
    clk += dt; cityDrift += dt * 4;
    if (!P) return;
    speed = 230;
    P.x += speed * dt; P.ground = true; P.y = WH - P_BOT;
    P.run += dt * (9 + speed / 45);
    P.tilt = 0.04;
    camX = P.x - PXR * viewW;
    if (Math.random() < dt * 5) addP(P.x - 21, P.y + 26, S.rand(-20, 20), S.rand(-40, -10), 0.6, 4, 14, 0, -40);
    updParts(dt);
  }

  // ---------- kayıt ----------
  S.register({
    id: 'jet-barista',
    title: 'Jet Barista',
    eyebrow: 'UÇ, KAÇ & TOPLA',
    tagline: 'Espresso makinesinden jetpack\'ini ateşle, kafede en uzağa uç!',
    howto: [
      'Basılı tut: buhar jeti seni yukarı iter. Bırak: süzülerek alçal.',
      'Buhar bariyerlerinden, uçan fincanlardan ve süt lazerlerinden kaç.',
      'Çekirdek topla, bariyeri kıl payı geç (+5). Altın Fincan bir darbeyi emer.'
    ],
    init: function () {
      reset();
      var rel = function () { holding = false; };
      window.addEventListener('pointerup', rel); window.addEventListener('pointercancel', rel);
      window.addEventListener('touchend', rel); window.addEventListener('blur', rel);
    },
    resize: function () { if (P) { layout(); camX = P.x - PXR * viewW; } },
    reset: reset,
    update: update,
    idle: idle,
    updateAfterOver: true,
    draw: draw,
    down: function () { if (!P.dead) holding = true; },
    up: function () { holding = false; },
    key: function (k) { if ((k === ' ' || k === 'ArrowUp' || k === 'w') && !P.dead) keyHold = 0.2; },
    dev: function () { return { log: chunkLog, trig: trig, P: P, lasers: lasers, missiles: missiles, zaps: zaps, items: items, addZap: addZap, setX: function (x) { P.x = x; nextX = x + 2000; zaps.length = 0; items.length = 0; lasers.length = 0; missiles.length = 0; trig.length = 0; } }; },
    debug: function () {
      return {
        x: P.x, y: P.y, vy: P.vy, speed: speed, dead: P.dead, m: Math.floor((P.x - startX) / 40), beans: beans, shield: P.shield, WH: WH, viewW: viewW, camX: camX, eve: eveT, parts: parts.length,
        zaps: zaps.filter(function (z) { return Math.min(z.ax, z.bx) < P.x + 700 && Math.max(z.ax, z.bx) > P.x - 60; }).map(function (z) { return [z.ax, z.ay, z.bx, z.by]; }),
        lasers: lasers.map(function (l) { return [l.y, l.st, l.t, l.mv ? l.base : l.y, l.mv ? l.amp : 0]; }),
        missiles: missiles.map(function (mi) { return [mi.x, mi.y, mi.st]; }),
        items: items.filter(function (it) { return it.x > P.x && it.x < P.x + 400; }).map(function (it) { return [it.x, it.y, it.k]; })
      };
    }
  });
})();
