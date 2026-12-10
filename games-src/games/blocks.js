// Serenity Blok — düşen dört hücreli blokları yerleştir, sıraları tamamla.
// @sounds click,toggle,drop,glass,powerBig,levelup,error,pluck,twoTone,threeTone,coin,zap,woodHeavy,lowDown,maximize,soft,back,sparkle,fairy,coinWin
// @bg mountain-night
// @fx star6, star4, circle5, light1
(function () {
  'use strict';
  var C = S.C;
  var COLS = 10, ROWS = 22, HIDDEN = 2, VR = ROWS - HIDDEN;
  var DAS = 0.17, ARR = 0.05, SOFT_DAS = 0.1, SOFT_ARR = 0.04;
  var LOCK_DELAY = 0.5, MAX_RESETS = 15;
  var FLASH_DUR = 0.1, CLEAR_DUR = 0.32;
  var TYPES = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
  // marka renklerinden türetilmiş 7 renk (yeşil, koyu panelde görünsün diye bir tık açıldı)
  var COLORS = ['#3E8E7E', '#C5A46D', '#8B5E3C', '#78936A', '#C8553D', '#3A7030', '#F7F3EA'];
  var GRAY = '#56605A';

  // ---------- şekiller (y aşağı) ve SRS döndürmeleri ----------
  var BASE = [
    { n: 4, c: [[0, 1], [1, 1], [2, 1], [3, 1]] }, // I
    { n: 2, c: [[0, 0], [1, 0], [0, 1], [1, 1]] }, // O
    { n: 3, c: [[1, 0], [0, 1], [1, 1], [2, 1]] }, // T
    { n: 3, c: [[1, 0], [2, 0], [0, 1], [1, 1]] }, // S
    { n: 3, c: [[0, 0], [1, 0], [1, 1], [2, 1]] }, // Z
    { n: 3, c: [[0, 0], [0, 1], [1, 1], [2, 1]] }, // J
    { n: 3, c: [[2, 0], [0, 1], [1, 1], [2, 1]] }  // L
  ];
  var SHAPES = BASE.map(function (b) {
    var rots = [b.c], cur = b.c;
    for (var r = 1; r < 4; r++) {
      cur = cur.map(function (p) { return [b.n - 1 - p[1], p[0]]; });
      rots.push(cur);
    }
    return rots;
  });
  // SRS duvar tekmeleri (x sağa, y YUKARI pozitif — uygularken y ters çevrilir)
  var KJ = {
    '0>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '1>0': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '1>2': [[0, 0], [1, 0], [1, -1], [0, 2], [1, 2]],
    '2>1': [[0, 0], [-1, 0], [-1, 1], [0, -2], [-1, -2]],
    '2>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]],
    '3>2': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '3>0': [[0, 0], [-1, 0], [-1, -1], [0, 2], [-1, 2]],
    '0>3': [[0, 0], [1, 0], [1, 1], [0, -2], [1, -2]]
  };
  var KI = {
    '0>1': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '1>0': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '1>2': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]],
    '2>1': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '2>3': [[0, 0], [2, 0], [-1, 0], [2, 1], [-1, -2]],
    '3>2': [[0, 0], [-2, 0], [1, 0], [-2, -1], [1, 2]],
    '3>0': [[0, 0], [1, 0], [-2, 0], [1, -2], [-2, 1]],
    '0>3': [[0, 0], [-1, 0], [2, 0], [-1, 2], [2, -1]]
  };

  // ---------- durum ----------
  var grid, bag, queue, piece, holdT, canHold, score, lines, level, quads, combo, b2b, maxCombo;
  var gAcc, lockT, resets, lowest, clearing, dead, deadT, pieces, lastKick;
  var lockFlash, lockFlashT, trail, toastQ, toastCd, levelGlow, holdPulse, holdDeny, offX, offY;
  var lastRot, tspins, b2bChain, pcs, danger, clearGlow;
  var held = null, ptr = null, btnFlash = {};
  // yerleşim
  var cell = 24, bx = 0, by = 0, px = 0, py = 0, pw = 0, ph = 0, side = false, mini = 12;
  var holdBox, nextBox, holdSlot, nextSlots, buttons = [], barX, barY, barW, barH;
  // paralaks gece dağları: tahtanın arkasında, karartılmış, yavaş kayan yıldızlar.
  // Not: mountain-night/2.png opak olduğundan 1. katman (kuzey ışığı) görünmez; set yine de 3 katman çizer.
  var sky = null, skyBox = { x: -20, y: -20, w: 1, h: 1 };
  function fitSize(text, size) {
    var c = S.ctx; c.save(); c.font = S.font(size, 800, true); var w = c.measureText(text).width; c.restore();
    var max = S.W * 0.82; return w > max ? Math.floor(size * max / w) : size;
  }
  var bgCan = null, sprites = [], ghosts = [], graySpr = null, spriteSize = 0;

  // Yerçekimi: saniye/hücre. Sv1 0.80 sn → Sv10 ~0.10 sn → Sv15 ~0.03 sn, taban 0.025 sn (Sv16+).
  // Kilit gecikmesi her seviyede 0.5 sn (15 hareket sıfırlaması) kalır: hız artar ama yerleştirme adil kalır.
  function gravity(l) { return Math.max(0.025, 0.8 * Math.pow(0.79, l - 1)); }
  // Puan tabloları (× seviye)
  var PTS_LINES = [0, 100, 300, 500, 800];
  var PTS_TSPIN = [400, 800, 1200, 1600];
  var PTS_MINI = [100, 200, 400, 400];
  var PTS_PC = [0, 800, 1200, 1800, 2000];
  function emptyRow() { var r = []; for (var i = 0; i < COLS; i++) r.push(0); return r; }
  function newGrid() { grid = []; for (var y = 0; y < ROWS; y++) grid.push(emptyRow()); }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function refill() {
    while (queue.length < 6) {
      if (!bag.length) bag = shuffle([0, 1, 2, 3, 4, 5, 6]);
      queue.push(bag.pop());
    }
  }
  function fits(t, r, x, y) {
    var cs = SHAPES[t][r];
    for (var i = 0; i < 4; i++) {
      var gx = x + cs[i][0], gy = y + cs[i][1];
      if (gx < 0 || gx >= COLS || gy >= ROWS) return false;
      if (gy >= 0 && grid[gy][gx]) return false;
    }
    return true;
  }
  function grounded() { return piece && !fits(piece.t, piece.r, piece.x, piece.y + 1); }
  function ghostY() { var d = 0; while (fits(piece.t, piece.r, piece.x, piece.y + d + 1)) d++; return piece.y + d; }
  function setScore(pop) { S.setScore(score, pop); }
  function updateHud() { S.hud('SEVİYE ' + level + ' · ' + lines + ' SATIR'); }
  // büyük duyurular üst üste binmesin: sıraya alınır (fonksiyon olarak)
  function pushToast(fn) { if (toastCd <= 0 && !toastQ.length) { fn(); toastCd = 1.3; } else toastQ.push(fn); }

  function reset() {
    newGrid();
    bag = []; queue = []; refill();
    holdT = null; canHold = true;
    score = 0; lines = 0; level = 1; quads = 0; combo = -1; b2b = false; maxCombo = 0;
    lastRot = false; tspins = 0; b2bChain = 0; pcs = 0; danger = false; clearGlow = 0;
    clearing = null; dead = false; deadT = 0; pieces = 0; lastKick = -1;
    lockFlash = []; lockFlashT = 0; trail = null; toastQ = []; toastCd = 0;
    levelGlow = 0; holdPulse = 0; holdDeny = 0; held = null; ptr = null; btnFlash = {};
    spawn();
    setScore(false);
    updateHud();
  }

  // yığın tehlike bölgesine girince bir kez uyar (alçalan ses + 'warning' haptik)
  function checkDanger() {
    var topRow = ROWS;
    for (var y = 0; y < ROWS && topRow === ROWS; y++) for (var x = 0; x < COLS; x++) if (grid[y][x]) { topRow = y; break; }
    if (!danger && topRow < HIDDEN + 5) { danger = true; S.sfx('lowDown', { vol: 0.3, rate: 1.15 }); S.haptic('warning'); }
    else if (danger && topRow >= HIDDEN + 7) danger = false;
  }

  function spawn(t) {
    if (t == null) { t = queue.shift(); refill(); checkDanger(); }
    piece = { t: t, r: 0, x: t === 1 ? 4 : 3, y: 0 };
    gAcc = 0; lockT = 0; resets = 0; offX = 0; offY = 0; lastRot = false;
    if (!fits(t, 0, piece.x, piece.y)) { die(); return false; }
    if (fits(t, 0, piece.x, 1)) piece.y = 1; // görünür alana bir adım in
    lowest = piece.y;
    return true;
  }

  function lockReset(wasGrounded) {
    if (piece.y > lowest) { lowest = piece.y; resets = 0; }
    if ((wasGrounded || grounded()) && resets < MAX_RESETS) { lockT = 0; resets++; }
  }

  function moveH(dx, quiet) {
    if (!piece || dead) return false;
    var g0 = grounded();
    if (!fits(piece.t, piece.r, piece.x + dx, piece.y)) {
      // duvara/bloğa dayandı: alçak tık (tekrarlarda sessiz)
      if (!quiet) { S.sfx('tick', { vol: 0.14, rate: 0.7 }); offX = S.clamp(offX + dx * 0.18, -1, 1); }
      return false;
    }
    piece.x += dx;
    offX = S.clamp(offX - dx, -1, 1);
    lockReset(g0);
    lastRot = false;
    S.sfx('tick', { vol: quiet ? 0.16 : 0.26, rate: S.rand(0.96, 1.08) });
    S.haptic(quiet ? 'light' : 'select');
    return true;
  }

  function softDrop(quiet) {
    if (!piece || dead) return false;
    if (!fits(piece.t, piece.r, piece.x, piece.y + 1)) return false;
    piece.y++;
    lastRot = false;
    S.sfx('tick', { vol: quiet ? 0.07 : 0.16, rate: 0.82 });
    if (!quiet) S.haptic('light');
    offY = Math.max(-1, offY - 1);
    gAcc = 0;
    if (piece.y > lowest) { lowest = piece.y; resets = 0; }
    score += 1; setScore(false);
    return true;
  }

  function rotate(dir) {
    if (!piece || dead) return false;
    if (piece.t === 1) { S.sfx('toggle', { vol: 0.25, rate: 1.2 }); S.haptic('light'); return true; } // O dönmez
    var from = piece.r, to = (from + dir + 4) % 4, tbl = piece.t === 0 ? KI : KJ, ks = tbl[from + '>' + to];
    var g0 = grounded();
    for (var i = 0; i < ks.length; i++) {
      var nx = piece.x + ks[i][0], ny = piece.y - ks[i][1];
      if (fits(piece.t, to, nx, ny)) {
        piece.x = nx; piece.y = ny; piece.r = to; lastKick = i;
        offX = 0; offY = 0;
        lockReset(g0);
        lastRot = true;
        S.sfx('toggle', { vol: 0.4, rate: i ? 1.12 : 1 });
        S.haptic('select');
        return true;
      }
    }
    // dönemedi: boğuk tık
    S.sfx('tick', { vol: 0.14, rate: 0.66 }); S.haptic('light');
    return false;
  }

  function hardDrop() {
    if (!piece || dead) return;
    var gy = ghostY(), d = gy - piece.y;
    var cs = SHAPES[piece.t][piece.r], colsTop = {};
    for (var i = 0; i < 4; i++) {
      var x = piece.x + cs[i][0], y = piece.y + cs[i][1];
      if (colsTop[x] == null || y < colsTop[x]) colsTop[x] = y;
    }
    if (d > 0) trail = { cols: colsTop, d: d, t: 0.22, col: COLORS[piece.t] };
    piece.y = gy; offX = 0; offY = 0;
    score += 2 * d; setScore(false);
    lock(true);
  }

  function doHold() {
    if (!piece || dead || clearing) return;
    if (!canHold) {
      S.sfx('back', { vol: 0.4 }); S.haptic('warning'); holdDeny = 0.3;
      return;
    }
    var cur = piece.t;
    canHold = false;
    holdPulse = 1;
    S.sfx('pluck', { vol: 0.7 }); S.haptic('soft');
    if (holdT == null) { holdT = cur; spawn(); } else { var h = holdT; holdT = cur; spawn(h); }
  }

  function cellCenter(x, y) { return [bx + (x + 0.5) * cell, by + (y - HIDDEN + 0.5) * cell]; }

  // T-dönüşü (3 köşe kuralı): son başarılı hareket döndürme olmalı
  function tSpinKind(t, r, x, y) {
    if (t !== 2 || !lastRot) return 0;
    var cx = x + 1, cy = y + 1;
    function occ(dx, dy) { var gx = cx + dx, gy = cy + dy; return gx < 0 || gx >= COLS || gy >= ROWS || (gy >= 0 && !!grid[gy][gx]); }
    var corners = [occ(-1, -1), occ(1, -1), occ(1, 1), occ(-1, 1)]; // sol-üst, sağ-üst, sağ-alt, sol-alt
    var n = 0; for (var i = 0; i < 4; i++) if (corners[i]) n++;
    if (n < 3) return 0;
    var front = [[0, 1], [1, 2], [2, 3], [3, 0]][r];
    if (corners[front[0]] && corners[front[1]]) return 2; // tam T-dönüşü
    return lastKick === 4 ? 2 : 1; // mini
  }

  function lock(hard) {
    var cs = SHAPES[piece.t][piece.r], col = piece.t + 1, above = true, out = false;
    var ts = tSpinKind(piece.t, piece.r, piece.x, piece.y); // kilitlemeden önce ölç (köşeler henüz boş/dolu)
    lockFlash = [];
    for (var i = 0; i < 4; i++) {
      var gx = piece.x + cs[i][0], gy = piece.y + cs[i][1];
      if (gy < 0) { out = true; continue; }
      grid[gy][gx] = col;
      if (gy >= HIDDEN) above = false;
      lockFlash.push([gx, gy]);
    }
    lockFlashT = 0.16;
    var lt = piece.t, lx = piece.x, ly = piece.y;
    piece = null;
    canHold = true;
    pieces++;
    if (out) { die(); return; }
    var full = [];
    for (var y = 0; y < ROWS; y++) {
      var f = true;
      for (var x = 0; x < COLS; x++) if (!grid[y][x]) { f = false; break; }
      if (f) full.push(y);
    }
    if (above && !full.length) { die(); return; }
    if (hard) {
      // sert bırakma: tok gümleme + 'rigid' haptik
      S.sfx('drop', { vol: 0.8, rate: 0.95 });
      S.sfx('woodHeavy', { vol: 0.35, rate: S.rand(0.92, 1.05) });
      S.haptic('rigid');
      S.shake(2.5, 0.12);
      var c0 = cellCenter(lx + 1, ly + 2);
      S.burst(c0[0], c0[1], { n: 8, colors: [C.cream, COLORS[lt]], speed: 140, gravity: 260, life: 0.4, size: 3, angle: -Math.PI / 2, spread: 1.2 });
    } else {
      S.sfx('drop', { vol: 0.42, rate: 1.15 });
      S.haptic('soft');
    }
    var lc = cellCenter(lx + 1, ly + 1);
    if (full.length) clearRows(full, ts, lc);
    else {
      if (combo > 0) S.floatText(lc[0], lc[1] - 10, 'kombo bitti', 'rgba(247,243,234,0.7)', 13);
      combo = -1;
      if (ts) {
        // satırsız T-dönüşü: küçük ödül, B2B zincirini bozmaz
        var tp = (ts === 2 ? PTS_TSPIN[0] : PTS_MINI[0]) * level;
        score += tp; setScore(true); tspins++;
        S.sfx('zap', { vol: 0.4, rate: 1.2 }); S.haptic('medium');
        S.floatText(lc[0], lc[1] - 10, (ts === 2 ? 'T-DÖNÜŞÜ' : 'MİNİ T') + ' +' + tp, C.goldLight, 18);
      }
      spawn();
    }
  }

  function clearRows(full, ts, lc) {
    var n = full.length, lvl = level;
    combo++;
    maxCombo = Math.max(maxCombo, combo);
    var hard = n === 4 || ts > 0; // B2B'ye sayılan zor temizlikler
    var base = ts === 2 ? PTS_TSPIN[n] : ts === 1 ? PTS_MINI[n] : PTS_LINES[n];
    base *= lvl;
    var b2bHit = false;
    if (hard) {
      if (b2b) { base = Math.floor(base * 1.5); b2bHit = true; b2bChain++; }
      b2b = true;
    } else { b2b = false; b2bChain = 0; }
    if (n === 4) quads++;
    if (ts) tspins++;
    var comboPts = combo > 0 ? 50 * combo * lvl : 0;
    // tam temizlik: tahtada hiç blok kalmadı mı?
    var pc = true;
    for (var yy = 0; yy < ROWS && pc; yy++) {
      if (full.indexOf(yy) >= 0) continue;
      for (var xx = 0; xx < COLS; xx++) if (grid[yy][xx]) { pc = false; break; }
    }
    var pcPts = pc ? Math.floor(PTS_PC[n] * lvl * (b2bHit && n === 4 ? 1.6 : 1)) : 0;
    if (pc) pcs++;
    var pts = base + comboPts + pcPts;
    score += pts; setScore(true);
    lines += n;
    clearing = { rows: full, t: 0 };
    clearGlow = Math.min(1, 0.35 + n * 0.18);

    // efektler
    var midY = 0;
    for (var i = 0; i < n; i++) {
      var r = full[i];
      midY += r;
      for (var x = 0; x < COLS; x++) {
        var p = cellCenter(x, r), v = grid[r][x];
        S.burst(p[0], p[1], { n: n >= 3 ? 3 : 2, colors: [C.gold, C.cream, '#FFFFFF', COLORS[v - 1]], speed: 150 + n * 25, gravity: 320, life: 0.65, size: 3.4, shape: x % 2 ? 'rect' : 'circle' });
      }
    }
    var cy = by + (midY / n - HIDDEN + 0.5) * cell, cx = bx + COLS * cell / 2;
    var label = ts === 2 ? 'T-DÖNÜŞÜ ' : ts === 1 ? 'MİNİ T ' : '';
    S.floatText(cx, cy - 4, (label ? label : '') + '+' + pts, n === 4 || ts ? C.goldLight : C.cream, n === 4 || ts ? 28 : 22 + n);
    // küçük kombo (×1) yerinde kalır; büyük anlar ekranın ortasında (aşağıda, sıraya alınarak)
    if (combo === 1 && n < 4 && !ts) S.floatText(cx, cy - 34, 'KOMBO ×1', C.goldLight, 18);

    // satır sayısına göre yükselen ses + haptik
    if (n === 1) { S.sfx('glass', { vol: 0.7 }); S.haptic('medium'); S.shake(2.5, 0.18); }
    else if (n === 2) { S.sfx('glass', { vol: 0.55, rate: 1.12 }); S.sfx('twoTone', { vol: 0.5 }); S.haptic('medium'); S.shake(3.5, 0.2); }
    else if (n === 3) { S.sfx('threeTone', { vol: 0.6 }); S.haptic('success'); S.shake(5, 0.25); S.flash(C.cream, 0.12); }
    else {
      S.sfx('powerBig', { vol: 0.75 });
      setTimeout(function () { S.sfx('sparkle', { vol: 0.45 }); }, 120);
      S.buzz(['heavy', 90, 'success', 110, 'rigid']);
      S.shake(11, 0.45); S.flash(C.cream, 0.28);
      S.burst(cx, cy, { n: 28, colors: [C.gold, C.goldLight, C.cream], speed: 380, gravity: 240, life: 1, size: 6, shape: 'leaf', drag: 1.2 });
      // 4 satır: temizlenen satırlar boyunca ışıltı
      for (var q = 0; q < 3; q++) S.sparkle(bx + COLS * cell * (0.18 + q * 0.32), cy + (q - 1) * cell, { color: q === 1 ? C.goldLight : '#FFF1C9', n: 6, size: q === 1 ? 1.3 : 0.9, glow: q === 1 });
    }
    if (ts) {
      S.sfx('zap', { vol: 0.45, rate: 1.1 }); S.buzz(['medium', 70, 'rigid']);
      S.burst(lc[0], lc[1], { n: 16, colors: [COLORS[2], C.goldLight, C.cream], speed: 260, gravity: 120, life: 0.7, size: 4, shape: 'leaf', drag: 1.2 });
      if (n) S.sparkle(lc[0], lc[1], { color: C.goldLight, n: 7, size: 1 });
    }
    if (b2bHit) setTimeout(function () { S.sfx('maximize', { vol: 0.5, rate: Math.min(1.5, 1 + b2bChain * 0.06) }); }, 140);
    // kombo: art arda temizliklerde perdesi yükselen ses
    if (combo > 0) setTimeout(function () { S.comboSfx('coin', combo, { vol: 0.45 }); if (combo >= 3) S.haptic('rigid'); }, 90);

    // büyük duyurular (sıraya alınır)
    // ekranın ortasında kombo yazıları (S.callout); sıraya alınır, böylece seviye duyurusuyla üst üste binmez
    var cmb = combo, chain = b2bChain;
    function co(t, sub, col) { S.callout(t, { sub: sub, size: fitSize(t, 40), color: col }); }
    if (n === 4) pushToast(function () { co('4 SATIR!', b2bHit ? 'ARKA ARKAYA ×' + (chain + 1) : cmb > 0 ? 'KOMBO ×' + cmb : 'MÜKEMMEL'); });
    else if (ts && n) pushToast(function () { co(ts === 2 ? 'T-DÖNÜŞÜ' : 'MİNİ T-DÖNÜŞÜ', ['', 'TEK', 'ÇİFT', 'ÜÇLÜ'][n] + (b2bHit ? ' · ARKA ARKAYA ×' + (chain + 1) : '')); });
    else if (cmb >= 2) pushToast(function () {
      co(cmb >= 6 ? 'DURDURULAMAZ' : cmb >= 4 ? 'SICAK SERİ' : 'KOMBO ×' + cmb, cmb >= 4 ? 'KOMBO ×' + cmb : n > 1 ? ['', '', 'ÇİFT', 'ÜÇLÜ'][n] + ' SATIR' : 'DEVAM ET');
      if (cmb >= 4 && cmb % 2 === 0) { S.sfx('coinWin', { vol: 0.38 }); S.buzz(['light', 60, 'medium', 80, 'success']); S.sparkle(S.W / 2, S.H * 0.42, { color: C.goldLight, n: 8, size: 1, glow: false }); }
    });
    if (pc) pushToast(function () {
      co('TAM TEMİZLİK!', '+' + pcPts, C.goldLight);
      S.sfx('win', { vol: 0.5 }); S.sfx('fairy', { vol: 0.45 }); S.buzz(['success', 100, 'heavy', 120, 'success']); S.flash(C.goldLight, 0.3);
      S.sparkle(S.W / 2, by + VR * cell / 2, { color: C.goldLight, n: 12, size: 1.6, speed: 230 });
      S.burst(cx, by + VR * cell / 2, { n: 32, colors: [C.gold, C.goldLight, C.cream, C.greenLight], speed: 420, gravity: 200, life: 1.1, size: 6, shape: 'leaf', drag: 1 });
    });

    var nl = 1 + Math.floor(lines / 10);
    if (nl > level) {
      level = nl;
      var lv = level;
      pushToast(function () { levelGlow = 1; S.levelUp(lv, null, 'Bloklar hızlanıyor'); });
    }
    updateHud();
  }

  function finishClear() {
    var rows = clearing.rows;
    grid = grid.filter(function (r, i) { return rows.indexOf(i) < 0; });
    while (grid.length < ROWS) grid.unshift(emptyRow());
    clearing = null;
    spawn();
  }

  function die() {
    if (dead) return;
    dead = true; deadT = 0; piece = null; held = null; ptr = null; toastQ = [];
    S.sfx('error', { vol: 0.6 });
    S.sfx('lowDown', { vol: 0.4 });
    S.haptic('heavy');
    setTimeout(function () { S.haptic('error'); }, 170);
    S.shake(8, 0.4);
    S.flash(C.red, 0.14);
    S.gameOver({ stats: [['Satır', lines], ['Seviye', level], ['En uzun kombo', Math.max(0, maxCombo)]], delay: 1150 });
  }

  // ---------- eylemler ----------
  function act(id, repeat) {
    if (id === 'left') return moveH(-1, repeat);
    if (id === 'right') return moveH(1, repeat);
    if (id === 'soft') return softDrop(repeat);
    if (id === 'rot') return rotate(1);
    if (id === 'hard') return hardDrop();
    if (id === 'hold') return doHold();
  }
  function press(id) {
    btnFlash[id] = 0.14;
    act(id, false);
    if (id === 'left' || id === 'right') held = { id: id, timer: DAS };
    else if (id === 'soft') held = { id: id, timer: SOFT_DAS };
    else held = { id: id, timer: Infinity };
  }
  function hitButton(x, y) {
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i];
      if (x >= b.x - 3 && x <= b.x + b.w + 3 && y >= b.y - 6 && y <= b.y + b.h + 10) return b;
    }
    return null;
  }
  function inBox(b, x, y) { return b && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h; }

  // ---------- dokunma ----------
  function onDown(x, y) {
    held = null;
    if (dead) return;
    var b = hitButton(x, y);
    if (b) { press(b.id); ptr = { mode: 'btn' }; return; }
    var now = performance.now();
    ptr = { mode: 'board', x0: x, y0: y, ax: x, ay: y, t0: now, lt: now, ly: y, vy: 0, h: 0, v: 0, done: false };
  }
  function onMove(x, y) {
    var p = ptr;
    if (!p || p.mode !== 'board' || p.done || dead) return;
    var now = performance.now(), dtm = Math.max(1, now - p.lt);
    p.vy = p.vy * 0.4 + ((y - p.ly) / dtm) * 0.6;
    p.lt = now; p.ly = y;
    var step = cell * 0.9;
    var tdx = x - p.x0, tdy = y - p.y0;
    // hızlı aşağı fiske: sert bırakma
    if (tdy > cell * 1.6 && p.vy > 1.1 && tdy > Math.abs(tdx) * 1.4) { hardDrop(); p.done = true; return; }
    // hızlı yukarı fiske: sakla
    if (-tdy > cell * 2 && p.vy < -1.0 && -tdy > Math.abs(tdx) * 1.4 && p.h === 0) { doHold(); p.done = true; return; }
    var dx = x - p.ax;
    while (dx >= step) { moveH(1); p.ax += step; dx -= step; p.h++; }
    while (dx <= -step) { moveH(-1); p.ax -= step; dx += step; p.h++; }
    // yavaş aşağı sürükleme: yumuşak düşüş (dikey baskınsa)
    if (tdy > Math.abs(tdx) * 1.1) {
      var dy = y - p.ay;
      while (dy >= step) { softDrop(p.v > 0); p.ay += step; dy -= step; p.v++; }
    } else p.ay = Math.max(p.ay, y);
  }
  function onUp(x, y) {
    var p = ptr;
    ptr = null; held = null;
    if (!p || p.mode !== 'board' || p.done || dead) return;
    var dt = performance.now() - p.t0, dist = Math.hypot(x - p.x0, y - p.y0);
    if (p.h === 0 && p.v === 0 && dist < 16 && dt < 350) {
      if (inBox(holdBox, x, y)) doHold(); else rotate(1);
      return;
    }
    var tdy = y - p.y0;
    if (dt < 220 && tdy > cell * 1.4 && tdy > Math.abs(x - p.x0) * 1.4) hardDrop();
  }

  // ---------- yerleşim ve önbellekler ----------
  function layout() {
    var W = S.W, H = S.H;
    var mx = Math.max(10, Math.round(W * 0.03));
    barH = Math.round(S.clamp(H * 0.082, 52, 74));
    barW = Math.min(W - 2 * mx, 540);
    barX = Math.round((W - barW) / 2);
    barY = Math.round(H - S.insetBottom - 12 - barH);
    var top = S.hudH + 4, bottom = barY - 12, availH = bottom - top;
    var pad = 6, gap = 8;
    var sideW = Math.round(S.clamp(W * 0.2, 66, 120));
    var cA = Math.floor(Math.min((W - 2 * mx - gap - sideW - 2 * pad) / COLS, (availH - 2 * pad) / VR));
    var stripH = Math.round(S.clamp(availH * 0.105, 56, 84));
    var cB = Math.floor(Math.min((W - 2 * mx - 2 * pad) / COLS, (availH - stripH - gap - 2 * pad) / VR));
    side = cA > cB;
    cell = Math.max(8, side ? cA : cB);
    pw = COLS * cell + 2 * pad; ph = VR * cell + 2 * pad;
    var labelH = 18;
    if (side) {
      var gw = pw + gap + sideW;
      px = Math.round((W - gw) / 2); py = Math.round(top + (availH - ph) / 2);
      var sx = px + pw + gap, holdH = Math.round(sideW * 0.85);
      holdBox = { x: sx, y: py, w: sideW, h: holdH };
      var nh = Math.min(ph - holdH - gap, Math.round(sideW * 0.72 * 3 + labelH + 8));
      nextBox = { x: sx, y: py + holdH + gap, w: sideW, h: nh };
      var slotH = (nh - labelH - 6) / 3;
      mini = Math.floor(Math.min(sideW / 5, (holdH - labelH - 8) / 2.4, slotH / 2.5));
      holdSlot = { cx: sx + sideW / 2, cy: py + labelH + (holdH - labelH) / 2 - 2 };
      nextSlots = [0, 1, 2].map(function (i) { return { cx: sx + sideW / 2, cy: nextBox.y + labelH + slotH * (i + 0.5) }; });
    } else {
      var gh = stripH + gap + ph;
      px = Math.round((W - pw) / 2);
      var sy = Math.round(top + (availH - gh) / 2);
      py = sy + stripH + gap;
      var holdW = Math.round(Math.min(stripH * 1.2, pw * 0.26));
      holdBox = { x: px, y: sy, w: holdW, h: stripH };
      nextBox = { x: px + holdW + gap, y: sy, w: pw - holdW - gap, h: stripH };
      var sw = (nextBox.w - 8) / 3;
      mini = Math.floor(Math.min((stripH - labelH - 8) / 2.2, holdW / 5, sw / 4.8));
      holdSlot = { cx: px + holdW / 2, cy: sy + labelH + (stripH - labelH) / 2 - 1 };
      nextSlots = [0, 1, 2].map(function (i) { return { cx: nextBox.x + 4 + sw * (i + 0.5), cy: holdSlot.cy }; });
    }
    bx = px + pad; by = py + pad;

    // kontrol çubuğu
    var defs = [['left', 1], ['soft', 0.9], ['right', 1], ['hold', 1], ['rot', 1.15], ['hard', 1.15]];
    var bgap = 7, ggap = 16, tw = 0;
    defs.forEach(function (d) { tw += d[1]; });
    var unit = (barW - 5 * bgap - (ggap - bgap)) / tw, xx = barX;
    buttons = defs.map(function (d, i) {
      var w = unit * d[1], b = { id: d[0], x: xx, y: barY, w: w, h: barH };
      xx += w + (i === 2 ? ggap : bgap);
      return b;
    });
    buildCaches();
  }

  function rng(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }
  function laurel(c, x, y, len, ang) {
    c.save(); c.translate(x, y); c.rotate(ang);
    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(len * 0.5, -len * 0.16, len, 0); c.stroke();
    for (var i = 1; i <= 6; i++) {
      var t = i / 7, lx = len * t, ly = -len * 0.16 * 2 * t * (1 - t) * 1.0, sz = len * (0.1 - t * 0.03);
      for (var s = -1; s <= 1; s += 2) {
        c.save(); c.translate(lx, ly); c.rotate(s * 0.75 - 0.25);
        c.beginPath(); c.ellipse(sz * 0.9, 0, sz, sz * 0.38, 0, 0, Math.PI * 2); c.fill();
        c.restore();
      }
    }
    c.beginPath(); c.ellipse(len + len * 0.07, -len * 0.01, len * 0.08, len * 0.03, -0.1, 0, Math.PI * 2); c.fill();
    c.restore();
  }

  function lightHex(hex, a) {
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    r = Math.round(r + (255 - r) * a); g = Math.round(g + (255 - g) * a); b = Math.round(b + (255 - b) * a);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  }
  function makeBlock(col, size, kind) {
    var d = S.dpr || 1, cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(size * d);
    var c = cv.getContext('2d');
    c.scale(d, d);
    var m = Math.max(0.8, size * 0.04), s = size - 2 * m, r = Math.max(2, size * 0.2);
    if (kind === 'ghost') {
      var lc = lightHex(col, 0.35);
      S.rr(c, m + 0.75, m + 0.75, s - 1.5, s - 1.5, r);
      c.fillStyle = S.alpha(lc, 0.16); c.fill();
      c.lineWidth = 1.5; c.strokeStyle = S.alpha(lc, 0.7); c.stroke();
      return cv;
    }
    // koyu kenar (alt bevel)
    S.rr(c, m, m, s, s, r);
    c.fillStyle = S.shade(col, -0.36); c.fill();
    // yüz
    var g = c.createLinearGradient(0, m, 0, m + s);
    g.addColorStop(0, S.shade(col, 0.22)); g.addColorStop(1, S.shade(col, -0.06));
    S.rr(c, m, m, s, s - size * 0.1, r);
    c.fillStyle = g; c.fill();
    // üst parlaklık
    S.rr(c, m + size * 0.13, m + size * 0.08, s - size * 0.26, size * 0.15, size * 0.075);
    c.fillStyle = 'rgba(255,255,255,0.3)'; c.fill();
    // ince çerçeve
    S.rr(c, m + 0.5, m + 0.5, s - 1, s - 1, r);
    c.lineWidth = 1; c.strokeStyle = 'rgba(255,255,255,0.16)'; c.stroke();
    return cv;
  }

  function buildCaches() {
    var d = S.dpr || 1;
    // blok sprite'ları
    if (spriteSize !== cell * d) {
      spriteSize = cell * d;
      sprites = COLORS.map(function (c0) { return makeBlock(c0, cell); });
      ghosts = COLORS.map(function (c0) { return makeBlock(c0, cell, 'ghost'); });
      graySpr = makeBlock(GRAY, cell);
    }
    // arka plan + paneller
    var W = S.W + 40, H = S.H + 40;
    bgCan = bgCan || document.createElement('canvas');
    bgCan.width = Math.round(W * d); bgCan.height = Math.round(H * d);
    var c = bgCan.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    c.translate(20, 20);
    // gökyüzünü karart (tahta ve paneller net okunsun), üstte hafif altın ışık, kenarlarda vinyet
    if (!sky) sky = S.parallax('mountain-night', { fit: 'cover', align: 'bottom', factors: [0, 0, 0], drift: [0, 3, 7] });
    skyBox.w = S.W + 40; skyBox.h = S.H + 40;
    c.fillStyle = 'rgba(6,14,22,0.2)'; c.fillRect(-20, -20, W, H);
    var rg = c.createRadialGradient(S.W / 2, S.H * 0.25, 10, S.W / 2, S.H * 0.25, Math.max(S.W, S.H) * 0.7);
    rg.addColorStop(0, 'rgba(197,164,109,0.10)'); rg.addColorStop(1, 'rgba(197,164,109,0)');
    c.fillStyle = rg; c.fillRect(-20, -20, W, H);
    var vg = c.createRadialGradient(S.W / 2, S.H * 0.45, Math.min(S.W, S.H) * 0.35, S.W / 2, S.H * 0.45, Math.max(S.W, S.H) * 0.8);
    vg.addColorStop(0, 'rgba(3,8,14,0)'); vg.addColorStop(1, 'rgba(3,8,14,0.45)');
    c.fillStyle = vg; c.fillRect(-20, -20, W, H);
    // tahta paneli
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.38)'; c.shadowBlur = 26; c.shadowOffsetY = 10;
    S.rr(c, px, py, pw, ph, 16);
    c.fillStyle = 'rgba(11,30,18,0.74)'; c.fill();
    c.restore();
    var pg = c.createLinearGradient(0, py, 0, py + ph);
    pg.addColorStop(0, 'rgba(247,243,234,0.07)'); pg.addColorStop(0.4, 'rgba(247,243,234,0.02)'); pg.addColorStop(1, 'rgba(120,147,106,0.06)');
    S.rr(c, px, py, pw, ph, 16); c.fillStyle = pg; c.fill();
    c.lineWidth = 1; c.strokeStyle = 'rgba(247,243,234,0.17)'; c.stroke();
    // ızgara
    c.save();
    S.rr(c, bx, by, COLS * cell, VR * cell, 10); c.clip();
    c.fillStyle = 'rgba(4,16,9,0.32)'; c.fillRect(bx, by, COLS * cell, VR * cell);
    c.strokeStyle = 'rgba(247,243,234,0.05)'; c.lineWidth = 1;
    c.beginPath();
    for (var gx = 1; gx < COLS; gx++) { c.moveTo(bx + gx * cell + 0.5, by); c.lineTo(bx + gx * cell + 0.5, by + VR * cell); }
    for (var gy = 1; gy < VR; gy++) { c.moveTo(bx, by + gy * cell + 0.5); c.lineTo(bx + COLS * cell, by + gy * cell + 0.5); }
    c.stroke();
    c.fillStyle = 'rgba(247,243,234,0.09)';
    for (gx = 1; gx < COLS; gx++) for (gy = 1; gy < VR; gy++) c.fillRect(bx + gx * cell - 0.5, by + gy * cell - 0.5, 2, 2);
    c.restore();
    // sakla / sıradaki kutuları
    [holdBox, nextBox].forEach(function (b, i) {
      S.rr(c, b.x, b.y, b.w, b.h, 12);
      c.fillStyle = 'rgba(11,30,18,0.62)'; c.fill();
      c.strokeStyle = i === 0 ? 'rgba(197,164,109,0.35)' : 'rgba(247,243,234,0.15)'; c.stroke();
      c.font = S.font(9.5, 800); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = i === 0 ? C.gold : 'rgba(247,243,234,0.6)';
      c.fillText(i === 0 ? 'SAKLA' : 'SIRADAKİ', b.x + b.w / 2, b.y + 11);
    });
    // kontrol çubuğu zemini
    S.rr(c, barX - 6, barY - 6, barW + 12, barH + 12, 22);
    c.fillStyle = 'rgba(8,24,14,0.45)'; c.fill();
    c.strokeStyle = 'rgba(247,243,234,0.08)'; c.stroke();
  }

  // ---------- çizim ----------
  function drawMini(c, t, cx, cy, sz, alpha) {
    var cs = SHAPES[t][0], minx = 9, maxx = -9, miny = 9, maxy = -9;
    for (var i = 0; i < 4; i++) { minx = Math.min(minx, cs[i][0]); maxx = Math.max(maxx, cs[i][0]); miny = Math.min(miny, cs[i][1]); maxy = Math.max(maxy, cs[i][1]); }
    var ox = cx - (maxx - minx + 1) * sz / 2, oy = cy - (maxy - miny + 1) * sz / 2;
    c.globalAlpha = alpha;
    for (i = 0; i < 4; i++) c.drawImage(sprites[t], ox + (cs[i][0] - minx) * sz, oy + (cs[i][1] - miny) * sz, sz, sz);
    c.globalAlpha = 1;
  }

  function icon(c, id, cx, cy, s) {
    c.lineCap = 'round'; c.lineJoin = 'round';
    c.beginPath();
    if (id === 'left' || id === 'right') {
      var k = id === 'left' ? 1 : -1;
      c.moveTo(cx + k * s * 0.32, cy - s * 0.42); c.lineTo(cx - k * s * 0.36, cy); c.lineTo(cx + k * s * 0.32, cy + s * 0.42); c.closePath();
      c.lineWidth = 4; c.stroke(); c.fill();
    } else if (id === 'soft') {
      c.moveTo(cx - s * 0.36, cy - s * 0.16); c.lineTo(cx, cy + s * 0.2); c.lineTo(cx + s * 0.36, cy - s * 0.16);
      c.lineWidth = 3.4; c.stroke();
    } else if (id === 'hard') {
      c.moveTo(cx - s * 0.34, cy - s * 0.42); c.lineTo(cx, cy - s * 0.1); c.lineTo(cx + s * 0.34, cy - s * 0.42);
      c.moveTo(cx - s * 0.34, cy - s * 0.12); c.lineTo(cx, cy + s * 0.2); c.lineTo(cx + s * 0.34, cy - s * 0.12);
      c.moveTo(cx - s * 0.4, cy + s * 0.42); c.lineTo(cx + s * 0.4, cy + s * 0.42);
      c.lineWidth = 3.2; c.stroke();
    } else if (id === 'rot') {
      var r = s * 0.38, a0 = -Math.PI * 1.05, a1 = Math.PI * 0.32;
      c.arc(cx, cy, r, a0, a1); c.lineWidth = 3.2; c.stroke();
      var ex = cx + Math.cos(a1) * r, ey = cy + Math.sin(a1) * r, tx = -Math.sin(a1), ty = Math.cos(a1), nx = Math.cos(a1), ny = Math.sin(a1), h = s * 0.22;
      c.beginPath();
      c.moveTo(ex + tx * h, ey + ty * h);
      c.lineTo(ex - tx * h * 0.2 + nx * h * 0.75, ey - ty * h * 0.2 + ny * h * 0.75);
      c.lineTo(ex - tx * h * 0.2 - nx * h * 0.75, ey - ty * h * 0.2 - ny * h * 0.75);
      c.closePath(); c.fill();
    }
  }

  function drawButtons(c) {
    for (var i = 0; i < buttons.length; i++) {
      var b = buttons[i], on = (held && held.id === b.id) || (btnFlash[b.id] > 0);
      var sc = on ? 0.94 : 1, w = b.w * sc, h = b.h * sc, x = b.x + (b.w - w) / 2, y = b.y + (b.h - h) / 2;
      S.rr(c, x, y, w, h, 16);
      if (b.id === 'hard') c.fillStyle = on ? '#3B7230' : C.green;
      else if (b.id === 'hold') c.fillStyle = on ? 'rgba(197,164,109,0.34)' : 'rgba(197,164,109,0.14)';
      else c.fillStyle = on ? 'rgba(247,243,234,0.24)' : 'rgba(247,243,234,0.09)';
      c.fill();
      c.lineWidth = 1;
      c.strokeStyle = b.id === 'hold' ? 'rgba(197,164,109,0.55)' : b.id === 'hard' ? 'rgba(120,147,106,0.8)' : 'rgba(247,243,234,0.18)';
      c.stroke();
      var col = b.id === 'hold' ? (canHold ? C.goldLight : 'rgba(227,203,154,0.4)') : C.cream;
      c.fillStyle = col; c.strokeStyle = col;
      if (b.id === 'hold') {
        c.font = S.font(Math.min(13, w * 0.21), 800); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('SAKLA', x + w / 2, y + h / 2);
      } else icon(c, b.id, x + w / 2, y + h / 2, Math.min(w, h) * 0.5);
    }
  }

  function draw(c) {
    if (!bgCan) return;
    if (sky) sky.draw(c, skyBox);
    c.drawImage(bgCan, -20, -20, S.W + 40, S.H + 40);
    if (S.state !== 'play') { held = null; ptr = S.state === 'over' ? null : ptr; }
    var t = S.t;

    // panel kenar parlamaları
    var topRow = ROWS;
    for (var yy = 0; yy < ROWS && topRow === ROWS; yy++) for (var xx = 0; xx < COLS; xx++) if (grid[yy][xx]) { topRow = yy; break; }
    if (!dead && topRow < HIDDEN + 5) {
      c.globalAlpha = 0.35 + 0.3 * Math.sin(t * 7);
      S.rr(c, px - 1, py - 1, pw + 2, ph + 2, 17); c.lineWidth = 2; c.strokeStyle = C.red; c.stroke();
      c.globalAlpha = 1;
    }
    var glow = Math.max(levelGlow, clearGlow * 0.8);
    if (glow > 0) {
      c.globalAlpha = glow;
      S.rr(c, px - 2, py - 2, pw + 4, ph + 4, 18); c.lineWidth = 3; c.strokeStyle = C.gold; c.stroke();
      c.globalAlpha = 1;
    }

    c.save();
    c.beginPath(); c.rect(bx, by, COLS * cell, VR * cell); c.clip();

    // yerleşmiş bloklar
    var e = 0, cl = clearing;
    if (cl) e = cl.t < FLASH_DUR ? 0 : S.ease.inOut(Math.min(1, (cl.t - FLASH_DUR) / (CLEAR_DUR - FLASH_DUR)));
    var grayRows = dead ? Math.floor(deadT / 0.035) : -1;
    for (var r = HIDDEN; r < ROWS; r++) {
      var isClr = cl && cl.rows.indexOf(r) >= 0;
      if (isClr && cl.t >= FLASH_DUR) continue;
      var shift = 0;
      if (cl && !isClr) for (var k = 0; k < cl.rows.length; k++) if (cl.rows[k] > r) shift++;
      var ry = by + (r - HIDDEN + shift * e) * cell;
      var gray = dead && (ROWS - 1 - r) < grayRows;
      var row = grid[r];
      for (var x = 0; x < COLS; x++) {
        var v = row[x];
        if (!v) continue;
        c.drawImage(gray ? graySpr : sprites[v - 1], bx + x * cell, ry, cell, cell);
      }
    }
    // temizlenen sıralar: beyaz parlama, sonra büzülme
    if (cl) {
      for (var i = 0; i < cl.rows.length; i++) {
        var cy = by + (cl.rows[i] - HIDDEN + 0.5) * cell;
        if (cl.t < FLASH_DUR) {
          c.globalAlpha = 0.55 + 0.4 * Math.sin(cl.t / FLASH_DUR * Math.PI);
          c.fillStyle = '#FFFFFF';
          c.fillRect(bx, cy - cell / 2, COLS * cell, cell);
        } else {
          var hh = cell * (1 - e), ww = COLS * cell * (1 - e * 0.5);
          c.globalAlpha = 0.9 * (1 - e);
          c.fillStyle = i % 2 ? C.goldLight : '#FFFFFF';
          c.fillRect(bx + (COLS * cell - ww) / 2, cy - hh / 2, ww, hh);
        }
      }
      c.globalAlpha = 1;
    }
    if (dead && grayRows >= 0 && grayRows < VR + 4) {
      // dolma çizgisi
      var ly = by + (VR - Math.min(VR, grayRows)) * cell;
      c.fillStyle = 'rgba(247,243,234,0.18)'; c.fillRect(bx, ly - 2, COLS * cell, 3);
    }

    // sert bırakma izi
    if (trail) {
      var ta = trail.t / 0.22;
      c.fillStyle = S.alpha(trail.col === COLORS[6] ? '#F7F3EA' : trail.col, 0.28 * ta);
      for (var tx in trail.cols) {
        var ty = trail.cols[tx];
        var top = by + (ty - HIDDEN) * cell, bot = by + (ty + trail.d - HIDDEN) * cell;
        c.fillRect(bx + tx * cell + cell * 0.15, top, cell * 0.7, bot - top);
      }
    }

    // hayalet ve aktif parça
    if (piece && !dead) {
      var cs = SHAPES[piece.t][piece.r], gy = ghostY();
      if (gy !== piece.y) for (i = 0; i < 4; i++) c.drawImage(ghosts[piece.t], bx + (piece.x + cs[i][0]) * cell, by + (gy + cs[i][1] - HIDDEN) * cell, cell, cell);
      var ox = bx + (piece.x + offX) * cell, oy = by + (piece.y + offY - HIDDEN) * cell;
      for (i = 0; i < 4; i++) c.drawImage(sprites[piece.t], ox + cs[i][0] * cell, oy + cs[i][1] * cell, cell, cell);
      if (lockT > 0) {
        c.globalAlpha = 0.28 * Math.min(1, lockT / LOCK_DELAY);
        c.fillStyle = '#FFFFFF';
        for (i = 0; i < 4; i++) { S.rr(c, ox + cs[i][0] * cell + 1, oy + cs[i][1] * cell + 1, cell - 2, cell - 2, cell * 0.2); c.fill(); }
        c.globalAlpha = 1;
      }
    }
    // kilitlenme parlaması
    if (lockFlashT > 0 && !dead) {
      c.globalAlpha = 0.6 * (lockFlashT / 0.16);
      c.fillStyle = '#FFFFFF';
      for (i = 0; i < lockFlash.length; i++) {
        var lf = lockFlash[i];
        if (cl && cl.t >= FLASH_DUR) continue;
        S.rr(c, bx + lf[0] * cell + 1, by + (lf[1] - HIDDEN) * cell + 1, cell - 2, cell - 2, cell * 0.2); c.fill();
      }
      c.globalAlpha = 1;
    }
    if (dead) {
      c.fillStyle = 'rgba(11,30,18,' + Math.min(0.35, deadT * 0.4) + ')';
      c.fillRect(bx, by, COLS * cell, VR * cell);
    }
    c.restore();

    // sakla ve sıradaki
    if (holdT != null) {
      var hp = holdPulse > 0 ? 1 + 0.18 * Math.sin(holdPulse * Math.PI) : 1;
      var hx = holdDeny > 0 ? Math.sin(holdDeny * 60) * 3 : 0;
      drawMini(c, holdT, holdSlot.cx + hx, holdSlot.cy, mini * hp, canHold ? 1 : 0.35);
    }
    for (i = 0; i < 3 && i < queue.length; i++) drawMini(c, queue[i], nextSlots[i].cx, nextSlots[i].cy, mini * (i === 0 ? 1 : 0.86), i === 0 ? 1 : 0.62);

    drawButtons(c);
  }

  function update(dt) {
    if (sky) sky.update(dt);
    // görsel zamanlayıcılar
    if (lockFlashT > 0) lockFlashT -= dt;
    if (trail) { trail.t -= dt; if (trail.t <= 0) trail = null; }
    if (levelGlow > 0) levelGlow = Math.max(0, levelGlow - dt * 1.2);
    if (holdPulse > 0) holdPulse = Math.max(0, holdPulse - dt * 4);
    if (holdDeny > 0) holdDeny = Math.max(0, holdDeny - dt);
    for (var k in btnFlash) if (btnFlash[k] > 0) btnFlash[k] -= dt;
    var dec = Math.min(1, dt * 28);
    offX -= offX * dec; offY -= offY * dec;
    if (toastCd > 0) toastCd -= dt;
    if (toastCd <= 0 && toastQ.length) { var tq = toastQ.shift(); tq(); toastCd = 1.3; }
    if (clearGlow > 0) clearGlow = Math.max(0, clearGlow - dt * 2.2);

    if (dead) { deadT += dt; return; }
    if (S.state !== 'play') return;
    if (clearing) {
      clearing.t += dt;
      if (clearing.t >= CLEAR_DUR) finishClear();
      return;
    }
    if (!piece) return;

    // basılı tutulan düğme: DAS / ARR
    if (held && held.timer !== Infinity) {
      held.timer -= dt;
      var guard = 0;
      while (held && held.timer <= 0 && piece && guard++ < 20) {
        act(held.id, true);
        if (held) held.timer += held.id === 'soft' ? SOFT_ARR : ARR;
      }
      if (!piece) return;
    }

    // yerçekimi
    var gi = gravity(level);
    gAcc += dt;
    while (gAcc >= gi) {
      gAcc -= gi;
      if (fits(piece.t, piece.r, piece.x, piece.y + 1)) {
        piece.y++;
        lastRot = false;
        offY = Math.max(-1, offY - 1);
        if (piece.y > lowest) { lowest = piece.y; resets = 0; }
      } else { gAcc = 0; break; }
    }
    // kilit gecikmesi
    if (grounded()) {
      lockT += dt;
      if (lockT >= LOCK_DELAY) lock(false);
    } else lockT = 0;
  }

  S.register({
    id: 'blocks',
    title: 'Serenity Blok',
    eyebrow: 'BULMACA & REFLEKS',
    tagline: 'Düşen blokları yerleştir, sıraları tamamla, huzuru koru.',
    howto: [
      'Tahtada sağa-sola sürükle: blok hücre hücre kayar. Dokun: döndür.',
      'Hızlıca aşağı kaydır: anında bırak. Yavaşça sürükle: yumuşak düşüş.',
      'Dolan sıra silinir. Çoklu satır, art arda kombo ve T-dönüşü büyük bonus verir. SAKLA ile bir bloğu sonraya ayır.'
    ],
    init: function () { reset(); layout(); },
    idle: function (dt) { if (sky) sky.update(dt); },
    resize: function () { if (grid) layout(); },
    reset: function () { reset(); },
    updateAfterOver: true,
    update: update,
    draw: draw,
    down: onDown,
    move: onMove,
    up: onUp,
    key: function (k) {
      if (dead) return;
      if (k === 'ArrowLeft') { btnFlash.left = 0.1; moveH(-1); }
      else if (k === 'ArrowRight') { btnFlash.right = 0.1; moveH(1); }
      else if (k === 'ArrowDown') { btnFlash.soft = 0.1; softDrop(); }
      else if (k === 'ArrowUp' || k === 'x' || k === 'X') { btnFlash.rot = 0.1; rotate(1); }
      else if (k === 'z' || k === 'Z') { btnFlash.rot = 0.1; rotate(-1); }
      else if (k === ' ') { btnFlash.hard = 0.1; hardDrop(); }
      else if (k === 'c' || k === 'C' || k === 'Shift') { btnFlash.hold = 0.1; doHold(); }
    },
    // test botu için: durum okuma ve senaryo kurma
    debug: function (cmd, a) {
      if (cmd === 'grid') {
        newGrid();
        for (var i = 0; i < a.length; i++) {
          var y = ROWS - a.length + i;
          for (var x = 0; x < COLS; x++) if (a[i][x] === '#') grid[y][x] = ((x + y) % 7) + 1;
        }
        return true;
      }
      if (cmd === 'piece') { spawn(TYPES.indexOf(a)); return true; }
      if (cmd === 'lines') { lines = a; level = 1 + Math.floor(lines / 10); updateHud(); return true; }
      if (cmd === 'place') { piece.x = a[0]; piece.y = a[1]; piece.r = a[2] || 0; return fits(piece.t, piece.r, piece.x, piece.y); }
      return {
        piece: piece && { t: TYPES[piece.t], r: piece.r, x: piece.x, y: piece.y },
        hold: holdT == null ? null : TYPES[holdT], canHold: canHold,
        next: queue.slice(0, 3).map(function (q) { return TYPES[q]; }),
        lines: lines, level: level, score: score, quads: quads, combo: combo, b2b: b2b,
        clearing: !!clearing, dead: dead, pieces: pieces, lastKick: lastKick, resets: resets, lockT: lockT,
        gravity: gravity(level), cell: cell, board: [bx, by], side: side,
        buttons: buttons.map(function (b) { return [b.id, Math.round(b.x + b.w / 2), Math.round(b.y + b.h / 2)]; }),
        grid: grid.slice(HIDDEN).map(function (r) { return r.map(function (v) { return v ? '#' : '.'; }).join(''); })
      };
    }
  });
})();
