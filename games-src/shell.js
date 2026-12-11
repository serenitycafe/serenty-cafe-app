/* Serenity Cafe — ortak oyun kabuğu (canvas, HUD, ses, efektler, köprü).
 * Her oyun S.register({...}) ile kendini kaydeder. Ayrıntılı API: games-src/README.md */
(function () {
  'use strict';
  var INIT = window.__INIT || {};
  var S = (window.S = {});
  S.C = {
    green: '#2D5925', forest: '#193B24', sage: '#78936A', gold: '#C5A46D',
    cream: '#F7F3EA', white: '#FFFFFF', olive: '#233026', border: '#DDE5D8',
    goldLight: '#E3CB9A', greenLight: '#4E8A3F', red: '#C8553D', coffee: '#6B4426', milk: '#EBDDC5'
  };
  S.SERIF = '"Playfair Display", Georgia, "Times New Roman", serif';
  S.SANS = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  S.font = function (px, weight, serif) { return (weight || 700) + ' ' + px + 'px ' + (serif ? S.SERIF : S.SANS); };
  S.state = 'menu';
  S.t = 0;
  S.score = 0;
  S.paused = false;
  S.muted = !!INIT.muted;
  S.insetTop = INIT.insetTop || 0;
  S.insetBottom = INIT.insetBottom || 0;
  S.hudH = S.insetTop + 92; // HUD'un kapladığı üst alan (oyun bu alanın altını kullanmalı)

  // ---------- görseller (// @images ad=dosya.png başlığıyla gömülür) ----------
  S.img = {};
  var imgPending = 0, imgWaiters = [];
  (function () {
    var src = window.__IMG || {};
    Object.keys(src).forEach(function (k) {
      var im = new Image();
      imgPending++;
      im.onload = im.onerror = function () { imgPending--; if (!imgPending) { imgWaiters.splice(0).forEach(function (f) { f(); }); } };
      im.src = src[k];
      S.img[k] = im;
    });
  })();
  // Yazı tipi açılışı BEKLETMEZ: gömülü Playfair hemen yüklenmeye başlar, oyun döngüsü her
  // karede yeniden çizdiği için font hazır olunca canvas metni kendiliğinden ona geçer.
  try { if (document.fonts && document.fonts.load) document.fonts.load('800 32px "Playfair Display"').catch(function () {}); } catch (e) {}
  function whenImages(f) { if (!imgPending) f(); else imgWaiters.push(f); }
  // sprite çizimi: S.draw(ad, x, y, w, h, {rot, flip, alpha, sx, sy, sw, sh}) — x,y merkez
  S.draw = function (name, x, y, w, h, o) {
    var im = S.img[name]; if (!im || !im.complete || !im.naturalWidth) return false;
    o = o || {}; var ctx = S.ctx;
    ctx.save(); ctx.translate(x, y);
    if (o.rot) ctx.rotate(o.rot);
    if (o.flip) ctx.scale(-1, 1);
    if (o.alpha != null) ctx.globalAlpha *= o.alpha;
    if (o.sw) ctx.drawImage(im, o.sx || 0, o.sy || 0, o.sw, o.sh, -w / 2, -h / 2, w, h);
    else ctx.drawImage(im, -w / 2, -h / 2, w, h);
    ctx.restore(); return true;
  };

  // ---------- yardımcılar ----------
  S.rand = function (a, b) { return a + Math.random() * (b - a); };
  S.randi = function (a, b) { return Math.floor(a + Math.random() * (b - a + 1)); };
  S.pick = function (arr) { return arr[Math.floor(Math.random() * arr.length)]; };
  S.clamp = function (v, a, b) { return v < a ? a : v > b ? b : v; };
  S.lerp = function (a, b, t) { return a + (b - a) * t; };
  S.ease = {
    outCubic: function (t) { return 1 - Math.pow(1 - t, 3); },
    inOut: function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; },
    outBack: function (t) { var c = 1.70158, c3 = c + 1; return 1 + c3 * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
    outElastic: function (t) { if (t === 0 || t === 1) return t; return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * (2 * Math.PI) / 3) + 1; }
  };
  S.rr = function (ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  };
  S.shade = function (hex, amt) { // amt: -1..1
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var t = amt < 0 ? 0 : 255, p = Math.abs(amt);
    r = Math.round((t - r) * p + r); g = Math.round((t - g) * p + g); b = Math.round((t - b) * p + b);
    return 'rgb(' + r + ',' + g + ',' + b + ')';
  };
  S.alpha = function (hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + (n >> 16) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  };

  // ---------- köprü (React Native WebView / iframe) ----------
  S.post = function (msg) {
    try {
      msg.game = S.game && S.game.id;
      var s = JSON.stringify(msg);
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(s);
      else if (window.parent && window.parent !== window) window.parent.postMessage({ __serenity: true, data: msg }, '*');
    } catch (e) { /* yut */ }
  };
  var lastHap = 0;
  S.haptic = function (style) { var now = performance.now(); if ((style || 'light') === 'light' && now - lastHap < 45) return; lastHap = now; S.post({ type: 'haptic', style: style || 'light' }); if (!window.ReactNativeWebView && navigator.vibrate) { try { navigator.vibrate(style === 'heavy' || style === 'error' ? 30 : 10); } catch (e) {} } };

  // ---------- ses ----------
  var AC = null, buffers = {}, decoding = false, master = null;
  function b64ToBuf(b64) {
    var bin = atob(b64), len = bin.length, bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }
  function unlockAudio() {
    try {
      if (!AC) {
        var Ctor = window.AudioContext || window.webkitAudioContext;
        if (!Ctor) return;
        AC = new Ctor();
        master = AC.createGain();
        master.gain.value = S.muted ? 0 : 0.9;
        master.connect(AC.destination);
      }
      if (AC.state === 'suspended') AC.resume();
      if (!decoding) {
        decoding = true;
        var snd = window.__SND || {};
        Object.keys(snd).forEach(function (k) {
          try {
            var p = AC.decodeAudioData(b64ToBuf(snd[k]), function (b) { buffers[k] = b; }, function () {});
            if (p && p.catch) p.catch(function () {});
          } catch (e) {}
        });
      }
    } catch (e) {}
  }
  S.sfx = function (name, opt) {
    if (S.muted || !AC) return;
    var b = buffers[name];
    if (!b) return;
    opt = opt || {};
    try {
      var src = AC.createBufferSource();
      src.buffer = b;
      src.playbackRate.value = opt.rate || 1;
      var g = AC.createGain();
      g.gain.value = opt.vol == null ? 0.8 : opt.vol;
      src.connect(g); g.connect(master);
      src.start(0);
    } catch (e) {}
  };
  // Basit sentez sesi (ör. müzik notası): S.tone(440, 0.12, 'triangle', 0.15)
  S.tone = function (freq, dur, type, vol, slideTo) {
    if (S.muted || !AC) return;
    try {
      var o = AC.createOscillator(), g = AC.createGain(), now = AC.currentTime;
      o.type = type || 'sine';
      o.frequency.setValueAtTime(freq, now);
      if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, now + dur);
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(vol || 0.15, now + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      o.connect(g); g.connect(master);
      o.start(now); o.stop(now + dur + 0.02);
    } catch (e) {}
  };
  S.setMuted = function (m) {
    S.muted = m;
    if (master) master.gain.value = m ? 0 : 0.9;
    try { localStorage.setItem('serenity_muted', m ? '1' : '0'); } catch (e) {}
    S.post({ type: 'muted', muted: m });
    renderMute();
  };
  try { if (INIT.muted == null && localStorage.getItem('serenity_muted') === '1') S.muted = true; } catch (e) {}

  // ---------- canvas ----------
  var canvas = document.getElementById('c');
  var ctx = canvas.getContext('2d');
  S.canvas = canvas; S.ctx = ctx;
  function resize() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    S.dpr = dpr;
    S.W = window.innerWidth; S.H = window.innerHeight;
    canvas.width = Math.round(S.W * dpr); canvas.height = Math.round(S.H * dpr);
    canvas.style.width = S.W + 'px'; canvas.style.height = S.H + 'px';
    if (S.game && S.game.resize) S.game.resize();
  }
  window.addEventListener('resize', function () { resize(); });
  document.documentElement.style.setProperty('--st', S.insetTop + 'px');

  // ---------- efektler ----------
  var parts = [], floats = [], shakeA = 0, shakeT = 0, shakeD = 1, flashA = 0, flashC = '#fff';
  S.shake = function (amp, dur) { if (amp >= shakeA * (shakeT / shakeD || 0)) { shakeA = amp; shakeT = dur || 0.25; shakeD = shakeT; } };
  S.flash = function (color, a) { flashC = color || '#fff'; flashA = a == null ? 0.5 : a; };
  // S.burst(x, y, {n, colors, speed, life, size, gravity, spread, angle, shape:'circle'|'rect'|'leaf'})
  S.burst = function (x, y, o) {
    o = o || {};
    var n = o.n || 12, cols = o.colors || [S.C.gold, S.C.cream];
    for (var i = 0; i < n && parts.length < 400; i++) {
      var a = o.angle != null ? o.angle + S.rand(-(o.spread != null ? o.spread : Math.PI), o.spread != null ? o.spread : Math.PI) : Math.random() * Math.PI * 2;
      var sp = (o.speed || 220) * S.rand(0.35, 1);
      parts.push({
        x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: o.gravity == null ? 600 : o.gravity,
        life: (o.life || 0.7) * S.rand(0.6, 1), max: 0, size: (o.size || 5) * S.rand(0.6, 1.2),
        c: cols[i % cols.length], rot: Math.random() * 6, vr: S.rand(-10, 10), shape: o.shape || 'circle', drag: o.drag || 0
      });
      parts[parts.length - 1].max = parts[parts.length - 1].life;
    }
  };
  S.floatText = function (x, y, text, color, size) { floats.push({ x: x, y: y, text: text, c: color || '#fff', s: size || 22, life: 0.9 }); };

  // ---------- renklendirilmiş doku önbelleği (Kenney parçacıkları beyazdır) ----------
  var tintCache = {};
  S.tinted = function (name, color) {
    var key = name + '|' + color;
    if (tintCache[key]) return tintCache[key];
    var im = S.img[name]; if (!im || !im.naturalWidth) return null;
    var c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight;
    var x = c.getContext('2d'); x.drawImage(im, 0, 0);
    x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
    tintCache[key] = c; return c;
  };

  // ---------- ışıltı efekti: S.sparkle(x, y, {color, n, size, ring, glow, speed}) ----------
  // Doku tabanlı, 'lighter' karışımlı parçacıklar: parlayan merkez + genişleyen halka + dönen yıldızlar.
  // Oyun // @fx star6, star4, circle5, light1 satırını eklemelidir; dokular yoksa daire parçacığına düşer.
  var sprites = [];
  S.sparkle = function (x, y, o) {
    o = o || {};
    var col = o.color || S.C.goldLight, sz = o.size || 1, n = o.n == null ? 7 : o.n;
    if (S.img['fx:light1'] && o.glow !== false) sprites.push({ k: 'fx:light1', bl: o.blend, c: col, x: x, y: y, vx: 0, vy: 0, s0: 26 * sz, s1: 70 * sz, life: 0.32, max: 0.32, rot: 0, vr: 0, a: 0.9 });
    if (S.img['fx:circle5'] && o.ring !== false) sprites.push({ k: 'fx:circle5', bl: o.blend, c: col, x: x, y: y, vx: 0, vy: 0, s0: 12 * sz, s1: 84 * sz, life: 0.38, max: 0.38, rot: 0, vr: 0, a: 0.85 });
    var stars = ['fx:star6', 'fx:star4'].filter(function (k) { return S.img[k]; });
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2 + S.rand(-0.3, 0.3), sp = (o.speed || 150) * S.rand(0.45, 1);
      if (!stars.length) { S.burst(x, y, { n: 1, colors: [col], speed: sp, gravity: 0, life: 0.5, size: 4 * sz }); continue; }
      var life = S.rand(0.35, 0.6);
      sprites.push({ k: stars[i % stars.length], bl: o.blend, c: i % 3 === 0 ? '#FFFFFF' : col, x: x, y: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, s0: S.rand(16, 26) * sz, s1: 4 * sz, life: life, max: life, rot: Math.random() * 3, vr: S.rand(-6, 6), a: 1, drag: 3.2 });
    }
  };
  function updSprites(dt) {
    for (var i = sprites.length - 1; i >= 0; i--) {
      var p = sprites[i]; p.life -= dt;
      if (p.life <= 0) { sprites.splice(i, 1); continue; }
      if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
  }
  function drawSprites(c) {
    if (!sprites.length) return;
    c.save();
    for (var i = 0; i < sprites.length; i++) {
      var p = sprites[i], t = 1 - p.life / p.max, img = S.tinted(p.k, p.c); if (!img) continue;
      c.globalCompositeOperation = p.bl === 'normal' ? 'source-over' : 'lighter';
      var s = p.s0 + (p.s1 - p.s0) * S.ease.outCubic(t);
      c.globalAlpha = p.a * (t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85);
      c.save(); c.translate(p.x, p.y); if (p.rot) c.rotate(p.rot); c.drawImage(img, -s / 2, -s / 2, s, s); c.restore();
    }
    c.restore(); c.globalAlpha = 1;
  }

  // ---------- ekran ortası kombo yazısı: S.callout('SICAK SERİ', {sub:'x5', color}) ----------
  var callouts = [];
  S.callout = function (text, o) {
    o = o || {};
    callouts.length = 0; // yalnızca en son yazı görünür, üst üste binmez
    callouts.push({ text: text, sub: o.sub || '', c: o.color || S.C.goldLight, s: o.size || 40, life: o.dur || 1.0, max: o.dur || 1.0, y: o.y, g: null });
  };
  function updCallouts(dt) { for (var i = callouts.length - 1; i >= 0; i--) { callouts[i].life -= dt; if (callouts[i].life <= 0) callouts.splice(i, 1); } }
  function drawCallouts(c) {
    for (var i = 0; i < callouts.length; i++) {
      var k = callouts[i], t = 1 - k.life / k.max;
      var sc = t < 0.22 ? S.ease.outBack(t / 0.22) : 1 + (t - 0.22) * 0.08;
      var al = t > 0.72 ? 1 - (t - 0.72) / 0.28 : 1;
      var cy = k.y != null ? k.y : S.H * 0.31 - t * 14;
      c.save(); c.translate(S.W / 2, cy); c.scale(sc, sc); c.globalAlpha = Math.max(0, al);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = S.font(k.s, 800, true);
      c.shadowColor = 'rgba(15,38,23,0.55)'; c.shadowBlur = 18; c.shadowOffsetY = 4;
      c.lineWidth = 6; c.strokeStyle = 'rgba(25,59,36,0.85)'; c.lineJoin = 'round'; c.strokeText(k.text, 0, 0);
      c.shadowBlur = 0; c.shadowOffsetY = 0;
      if (!k.g) { k.g = c.createLinearGradient(0, -k.s / 2, 0, k.s / 2); k.g.addColorStop(0, '#FFFFFF'); k.g.addColorStop(1, k.c); }
      c.fillStyle = k.g; c.fillText(k.text, 0, 0);
      if (k.sub) {
        c.font = S.font(Math.round(k.s * 0.38), 800); c.lineWidth = 4; c.strokeText(k.sub, 0, k.s * 0.78);
        c.fillStyle = '#F7F3EA'; c.fillText(k.sub, 0, k.s * 0.78);
      }
      c.restore();
    }
    c.globalAlpha = 1;
  }

  // ---------- titreşim dizisi: S.buzz(['light', 60, 'medium', 90, 'success']) ----------
  S.buzz = function (seq) {
    var t = 0;
    seq.forEach(function (s) {
      if (typeof s === 'number') { t += s; return; }
      if (!t) S.post({ type: 'haptic', style: s });
      else setTimeout(function () { S.post({ type: 'haptic', style: s }); }, t);
    });
  };

  // ---------- paralaks arka plan ----------
  // var bg = S.parallax('forest', { factors:[0.05,0.2,0.5,1], fit:'height'|'cover', align:'bottom', drift:[8,0,...], alpha })
  // her karede: bg.x += hız*dt (yatay) ya da bg.y (dikey); bg.update(dt); bg.draw(ctx)
  S.parallax = function (set, o) {
    o = o || {};
    var layers = [];
    for (var i = 1; S.img['bg:' + set + ':' + i]; i++) layers.push(S.img['bg:' + set + ':' + i]);
    var n = layers.length;
    var factors = o.factors || layers.map(function (_, i) { return n === 1 ? 1 : 0.06 + (0.94 * i) / (n - 1); });
    var drift = o.drift || layers.map(function () { return 0; });
    var off = layers.map(function () { return 0; });
    var P = { x: 0, y: 0, alpha: o.alpha == null ? 1 : o.alpha, layers: n }, fullBox = { x: 0, y: 0, w: 0, h: 0 };
    P.update = function (dt) { for (var i = 0; i < n; i++) off[i] += (drift[i] || 0) * dt; };
    P.draw = function (c, box) {
      if (!box) { fullBox.w = S.W; fullBox.h = S.H; box = fullBox; }
      if (!n) return;
      var iw = layers[0].naturalWidth || 576, ih = layers[0].naturalHeight || 324;
      var k = o.fit === 'cover' ? Math.max(box.w / iw, box.h / ih) : box.h / ih;
      if (o.scale) k *= o.scale;
      var dw = Math.ceil(iw * k), dh = Math.ceil(ih * k);
      var baseY = o.align === 'top' ? box.y : o.align === 'center' ? box.y + (box.h - dh) / 2 : box.y + box.h - dh;
      var prevSmooth = c.imageSmoothingEnabled;
      c.imageSmoothingEnabled = false;
      c.save(); c.beginPath(); c.rect(box.x, box.y, box.w, box.h); c.clip();
      if (P.alpha < 1) c.globalAlpha = P.alpha;
      for (var i = 0; i < n; i++) {
        var sx = -((P.x * factors[i] + off[i]) % dw); if (sx > 0) sx -= dw;
        var sy = baseY + P.y * factors[i];
        for (var x = box.x + sx; x < box.x + box.w; x += dw - 1) c.drawImage(layers[i], Math.round(x), Math.round(sy), dw, dh);
      }
      c.restore();
      c.imageSmoothingEnabled = prevSmooth;
      c.globalAlpha = 1;
    };
    return P;
  };
  function updFx(dt) {
    for (var i = parts.length - 1; i >= 0; i--) {
      var p = parts[i];
      p.life -= dt;
      if (p.life <= 0) { parts.splice(i, 1); continue; }
      if (p.drag) { p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt; }
      p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    }
    for (var j = floats.length - 1; j >= 0; j--) {
      var f = floats[j]; f.life -= dt; f.y -= 46 * dt;
      if (f.life <= 0) floats.splice(j, 1);
    }
    updSprites(dt); updCallouts(dt);
    if (shakeT > 0) shakeT -= dt;
    if (flashA > 0) flashA = Math.max(0, flashA - dt * 2.4);
  }
  S.drawFx = function (c) {
    drawSprites(c);
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i], a = Math.min(1, p.life / p.max * 1.6);
      c.globalAlpha = a; c.fillStyle = p.c;
      if (p.shape === 'rect') {
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2); c.restore();
      } else if (p.shape === 'leaf') {
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.beginPath(); c.ellipse(0, 0, p.size, p.size * 0.45, 0, 0, Math.PI * 2); c.fill(); c.restore();
      } else {
        c.beginPath(); c.arc(p.x, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2); c.fill();
      }
    }
    c.globalAlpha = 1;
    for (var j = 0; j < floats.length; j++) {
      var f = floats[j], fa = Math.min(1, f.life * 2.5);
      c.globalAlpha = fa; c.font = S.font(f.s, 800, true); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 4; c.strokeStyle = 'rgba(25,59,36,0.55)'; c.strokeText(f.text, f.x, f.y);
      c.fillStyle = f.c; c.fillText(f.text, f.x, f.y);
    }
    c.globalAlpha = 1;
    drawCallouts(c);
  };
  S.clearFx = function () { parts.length = 0; floats.length = 0; sprites.length = 0; callouts.length = 0; shakeT = 0; flashA = 0; };

  // ---------- DOM UI ----------
  var $ = function (id) { return document.getElementById(id); };
  var elScore = $('score'), elBest = $('bestchip'), elExtra = $('extrachip');
  var ICON_PAUSE = '<svg viewBox="0 0 24 24"><path d="M9 6v12M15 6v12"/></svg>';
  var ICON_SOUND = '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  var ICON_MUTE = '<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/></svg>';
  function renderMute() { var b = $('mute'); if (b) b.innerHTML = S.muted ? ICON_MUTE : ICON_SOUND; }
  $('pause').innerHTML = ICON_PAUSE;
  renderMute();

  S.best = 0;
  try { S.best = Math.max(INIT.best || 0, parseInt(localStorage.getItem('serenity_best_' + (INIT.id || '')) || '0', 10) || 0); } catch (e) { S.best = INIT.best || 0; }

  function setText(el, t) { if (el && el.textContent !== String(t)) el.textContent = t; }
  S.setScore = function (n, pop) {
    S.score = n;
    setText(elScore, n);
    if (pop !== false) { elScore.classList.remove('pop'); void elScore.offsetWidth; elScore.classList.add('pop'); setTimeout(function () { elScore.classList.remove('pop'); }, 120); }
    if (S.state === 'play' && !S._recordShown && S.best > 0 && n > S.best) { S._recordShown = true; S.toast('YENİ REKOR', 'Rekorunu geçtin!'); S.sfx('record', { vol: 0.6 }); S.haptic('success'); S.flash(S.C.goldLight, 0.18); S.burst(S.W / 2, S.hudH + 10, { n: 26, colors: [S.C.gold, S.C.goldLight, S.C.cream], speed: 260, life: 0.9, shape: 'leaf', angle: Math.PI / 2, spread: 1.2 }); }
  };
  S.addScore = function (d) { S.setScore(S.score + d); };
  S.hud = function (text, gold) {
    if (!text) { elExtra.style.display = 'none'; return; }
    elExtra.style.display = ''; setText(elExtra, text); elExtra.className = 'chip' + (gold ? ' gold' : '');
  };
  S.showScore = function (v) { $('scorebox').style.visibility = v ? 'visible' : 'hidden'; };
  // Zorluk artışını oyuncuya hissettir: S.levelUp(3) ya da S.levelUp(3, 'HIZLANDI')
  S.levelUp = function (level, label, sub, sound) {
    S.toast(label || ('SEVİYE ' + level), sub || 'Tempo artıyor', 1300);
    S.sfx(sound || 'levelup', { vol: 0.6 }); S.haptic('medium'); S.flash(S.C.goldLight, 0.16);
  };
  // Kombo sesi: art arda başarılarda perde yükselir (dopamin). n = kombo sayısı
  S.comboSfx = function (name, n, opt) { opt = opt || {}; S.sfx(name, { vol: opt.vol == null ? 0.6 : opt.vol, rate: Math.min(2, (opt.base || 1) * Math.pow(1.059463, Math.min(n, 12))) }); };

  var toastTimer = null;
  S.toast = function (title, small, ms) {
    var el = $('toast');
    el.innerHTML = (small ? '<small>' + small + '</small>' : '') + title;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove('show'); }, ms || 1200);
  };

  function showOv(id) { ['ov-menu', 'ov-pause', 'ov-over'].forEach(function (o) { $(o).classList.toggle('show', o === id); }); }
  function esc(s) { return String(s).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; }); }

  function buildMenu() {
    var g = S.game;
    $('m-eyebrow').textContent = g.eyebrow || 'SERENITY OYUN';
    $('m-title').textContent = g.title;
    $('m-tag').textContent = g.tagline || '';
    $('m-howto').innerHTML = (g.howto || []).map(function (h, i) { return '<div><b>' + (i + 1) + '</b><span>' + esc(h) + '</span></div>'; }).join('');
    $('m-best').textContent = S.best > 0 ? 'En iyi skorun: ' + S.best : 'İlk skorunu yap, liderlik tablosuna gir!';
  }

  // ---------- akış ----------
  S.register = function (game) { whenImages(function () { register(game); }); };
  function register(game) {
    S.game = game;
    document.title = game.title;
    resize();
    if (game.init) game.init(S);
    buildMenu();
    setText(elBest, 'EN İYİ ' + S.best);
    S.setScore(0, false);
    $('hud').classList.add('hidden');
    showOv('ov-menu');
    S.post({ type: 'ready' });
    requestAnimationFrame(loop);
    if (/autostart/.test(location.hash)) setTimeout(function () { S.start(); }, 50);
  }
  S.start = function () {
    unlockAudio();
    S.clearFx();
    S._recordShown = false;
    S.setScore(0, false);
    S.hud(null);
    S.showScore(true);
    setText(elBest, 'EN İYİ ' + S.best);
    if (S.game.reset) S.game.reset();
    S.state = 'play'; S.paused = false;
    showOv(null);
    $('hud').classList.remove('hidden');
    S.sfx('select', { vol: 0.5 });
  };
  S.pause = function () {
    if (S.state !== 'play' || S.game.pausable === false) return;
    S.state = 'pause'; showOv('ov-pause'); S.sfx('click', { vol: 0.5 });
  };
  S.resume = function () {
    if (S.state !== 'pause') return;
    showOv(null);
    var n = 3, el = $('count');
    el.style.display = 'flex'; el.textContent = n;
    S.state = 'count';
    var iv = setInterval(function () {
      n--;
      if (n <= 0) { clearInterval(iv); el.style.display = 'none'; if (S.state === 'count') S.state = 'play'; }
      else { el.textContent = n; S.sfx('tick', { vol: 0.4 }); }
    }, 450);
    S.sfx('tick', { vol: 0.4 });
  };
  // S.gameOver({ title, stats: [[etiket, değer], ...], delay })
  S.gameOver = function (opt) {
    if (S.state === 'over') return;
    opt = opt || {};
    S.state = 'over';
    var isRecord = S.score > S.best;
    if (isRecord) { S.best = S.score; try { localStorage.setItem('serenity_best_' + S.game.id, String(S.best)); } catch (e) {} }
    S.post({ type: 'score', score: S.score, best: S.best, isRecord: isRecord });
    sendFrames();
    setTimeout(function () {
      $('o-title').textContent = opt.title || 'Oyun Bitti';
      $('o-score').textContent = S.score;
      $('o-ribbon').classList.toggle('show', isRecord && S.score > 0);
      $('o-best').textContent = 'En iyi: ' + S.best;
      var st = opt.stats || [];
      $('o-stats').innerHTML = st.map(function (s) { return '<div class="stat"><div class="v">' + esc(s[1]) + '</div><div class="l">' + esc(s[0]) + '</div></div>'; }).join('');
      $('o-stats').style.display = st.length ? 'flex' : 'none';
      $('o-reward').style.display = S.score > 0 ? 'flex' : 'none';
      $('hud').classList.add('hidden');
      showOv('ov-over');
      S.sfx(isRecord && S.score > 0 ? 'win' : 'gameover', { vol: 0.55 });
    }, opt.delay == null ? 650 : opt.delay);
  };
  S.exit = function () { sendFrames(); S.post({ type: 'exit' }); };

  // butonlar
  function on(id, fn) { $(id).addEventListener('click', function (e) { e.stopPropagation(); unlockAudio(); fn(); }); }
  on('m-play', function () { S.start(); });
  on('m-exit', function () { S.exit(); });
  on('p-resume', function () { S.resume(); });
  on('p-restart', function () { S.start(); });
  on('p-exit', function () { S.exit(); });
  on('o-again', function () { S.start(); });
  on('o-exit', function () { S.exit(); });
  on('back', function () { if (S.state === 'play') S.pause(); else S.exit(); });
  on('pause', function () { S.pause(); });
  on('mute', function () { S.setMuted(!S.muted); });

  // ---------- giriş ----------
  var down = null;
  function pos(e) { var t = e.changedTouches ? e.changedTouches[0] : e; return { x: t.clientX, y: t.clientY }; }
  function isUi(e) { var t = e.target; return t && t.closest && t.closest('.hbtn,.ov,.card'); }
  function pd(e) {
    if (isUi(e)) return;
    unlockAudio();
    var p = pos(e);
    down = { x: p.x, y: p.y, t: performance.now(), swiped: false };
    if (S.state === 'play' && S.game.down) S.game.down(p.x, p.y);
    if (e.cancelable) e.preventDefault();
  }
  function pm(e) {
    if (!down) return;
    var p = pos(e);
    if (S.state === 'play') {
      if (S.game.move) S.game.move(p.x, p.y);
      if (S.game.swipe && !down.swiped) {
        var dx = p.x - down.x, dy = p.y - down.y;
        if (Math.abs(dx) > 28 || Math.abs(dy) > 28) {
          down.swiped = true;
          S.game.swipe(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
        }
      }
    }
    if (e.cancelable) e.preventDefault();
  }
  function pu(e) {
    if (!down) return;
    var p = pos(e), d = down; down = null;
    if (S.state === 'play') {
      if (S.game.up) S.game.up(p.x, p.y);
      if (S.game.tap && !d.swiped && performance.now() - d.t < 350 && Math.hypot(p.x - d.x, p.y - d.y) < 18) S.game.tap(p.x, p.y);
    }
  }
  if (window.PointerEvent) {
    canvas.addEventListener('pointerdown', pd); window.addEventListener('pointermove', pm); window.addEventListener('pointerup', pu); window.addEventListener('pointercancel', pu);
  } else {
    canvas.addEventListener('touchstart', pd, { passive: false }); window.addEventListener('touchmove', pm, { passive: false }); window.addEventListener('touchend', pu);
    canvas.addEventListener('mousedown', pd); window.addEventListener('mousemove', pm); window.addEventListener('mouseup', pu);
  }
  window.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' || e.key === 'p') { if (S.state === 'play') S.pause(); else if (S.state === 'pause') S.resume(); return; }
    if (S.state === 'menu' && (e.key === 'Enter' || e.key === ' ')) { S.start(); return; }
    if (S.state === 'play' && S.game.key) { S.game.key(e.key); if (e.key.indexOf('Arrow') === 0 || e.key === ' ') e.preventDefault(); }
  });
  // ---------- arka plan: döngü + ses tamamen durur ----------
  // (Koordinat Uygulama Sağlığı: Android, arka planda dönmeye devam eden döngü / ses akışı yüzünden
  // uygulamayı EXCESSIVE_RESOURCE_USAGE ile öldürüyordu.) Gizlenince oyun duraklar, rAF zinciri kesilir,
  // AudioContext askıya alınır; öne dönünce döngü yeniden kurulur (oyun "Mola" ekranında bekler).
  var running = true, sleeping = false;
  function sleep() {
    if (sleeping) return;
    sleeping = true;
    S.pause();
    sendFrames();
    running = false;
    try { if (AC && AC.state === 'running') AC.suspend(); } catch (e) {}
  }
  function wake() {
    if (!sleeping) return;
    sleeping = false;
    if (!running && S.game) { running = true; last = performance.now(); requestAnimationFrame(loop); }
  }
  function host(d) {
    if (!d) return;
    if (d.type === 'pause') S.pause();
    else if (d.type === 'bg') sleep();
    else if (d.type === 'fg') wake();
  }
  window.__host = host;
  document.addEventListener('visibilitychange', function () { if (document.hidden) sleep(); else wake(); });
  window.addEventListener('pagehide', sleep);
  window.addEventListener('message', function (e) {
    var d = e.data;
    if (typeof d === 'string') { try { d = JSON.parse(d); } catch (er) { return; } }
    host(d);
  });
  document.addEventListener('message', function (e) { try { host(JSON.parse(e.data)); } catch (er) {} });

  // ---------- kare ölçümü (Uygulama Sağlığı: fps, kare süresi, takılma, donma) ----------
  // Yalnız oyun oynanırken ve sayfa görünürken ölçülür. Donma: tek kare ≥ 1,2 sn.
  var fr = { n: 0, sum: 0, jank: 0, freezes: 0, hist: new Uint32Array(64) };
  function noteFrame(ms) {
    if (ms <= 0) return;
    fr.n++; fr.sum += ms;
    if (ms > 50) fr.jank++;
    fr.hist[Math.min(63, Math.floor(ms / 2))]++;
    if (ms >= 1200) { fr.freezes++; S.post({ type: 'freeze', ms: Math.round(ms) }); }
  }
  function pct(p) {
    var want = fr.n * p, acc = 0;
    for (var i = 0; i < 64; i++) { acc += fr.hist[i]; if (acc >= want) return i * 2 + 1; }
    return 128;
  }
  function sendFrames() {
    if (fr.n < 30) return;
    S.post({ type: 'frames', frames: fr.n, fps: Math.round(10000 * fr.n / fr.sum) / 10, ft_p50: pct(0.5), ft_p95: pct(0.95), jank: fr.jank, freezes: fr.freezes });
  }

  // ---------- döngü ----------
  var last = performance.now();
  function loop(now) {
    if (!running) return;
    requestAnimationFrame(loop);
    var raw = now - last;
    var dt = Math.min(0.05, Math.max(0, raw / 1000));
    last = now;
    var g = S.game;
    // Mola: oyun durgun, kare değişmez → çizim atlanır (pil / CPU)
    if (S.state === 'pause') return;
    if (S.state === 'play' && !document.hidden) noteFrame(raw);
    try {
      if (S.state === 'play') { S.t += dt; if (g.update) g.update(dt); updFx(dt); }
      else if (S.state === 'over') { if (g.update && g.updateAfterOver) g.update(dt); updFx(dt); }
      else if (S.state === 'menu' && g.idle) { g.idle(dt); updFx(dt); }
      ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
      if (shakeT > 0) {
        var k = shakeA * (shakeT / shakeD);
        ctx.translate(S.rand(-k, k), S.rand(-k, k));
      }
      if (g.draw) g.draw(ctx);
      if (!g.manualFx) S.drawFx(ctx);
      if (flashA > 0) { ctx.setTransform(S.dpr, 0, 0, S.dpr, 0, 0); ctx.globalAlpha = flashA; ctx.fillStyle = flashC; ctx.fillRect(0, 0, S.W, S.H); ctx.globalAlpha = 1; }
    } catch (err) {
      if (!S._errShown) { S._errShown = true; console.error(err); S.post({ type: 'error', message: String(err && err.stack || err) }); }
    }
  }
})();
