// Çekirdek Avı — defne çitli labirentte çekirdek topla, buhar ruhlarından kaç (labirent kovalamaca türü).
// @sounds tick,powerBig,coin,levelup,bell,phaserDown,select,win,beanPick,fairy,coinWin,bonus,fail,poof
// @images run=bean-chase/tanuki/run.png, idle=bean-chase/tanuki/idle.png, happy=bean-chase/tanuki/happy.png, dead=bean-chase/tanuki/dead.png
// @bg mountain-night
// @fx star6, star4, circle5, light1
// Kahraman: Fındık, yeşil ceketli tanuki (yatay sprite şeritleri: run 10, idle 6, happy 6, dead 10 kare).
(function () {
  var C = S.C;
  var TAU = Math.PI * 2;
  var COLS = 19;
  // '#' çit, '.' çekirdek, 'o' altın çekirdek, ' ' boş yol, 't' tünel, '-' demlik kapağı, 'P' demlik içi
  var MAZES = [
    {
      name: 'Defne Bahçesi', start: [9, 15],
      rows: [
        '###################',
        '#........#........#',
        '#o##.###.#.###.##o#',
        '#.................#',
        '#.##.#.#####.#.##.#',
        '#....#...#...#....#',
        '####.###.#.###.####',
        '####.#.......#.####',
        '####.#.##-##.#.####',
        'tttt.#.#PPP#.#.tttt',
        '####.#.#####.#.####',
        '####.#.......#.####',
        '####.#.#####.#.####',
        '#........#........#',
        '#.##.###.#.###.##.#',
        '#o.#....   ....#.o#',
        '##.#.#.#####.#.#.##',
        '#....#...#...#....#',
        '#.######.#.######.#',
        '#.................#',
        '###################'
      ]
    },
    {
      name: 'Harbiye Patikası', start: [9, 17],
      rows: [
        '###################',
        '#o..#.........#..o#',
        '#.#.#.###.###.#.#.#',
        '#.#.....#.#.....#.#',
        '#.###.#.#.#.#.###.#',
        '#.....#.....#.....#',
        '###.#.###.###.#.###',
        'tt..#.........#..tt',
        '###.##.##-##.##.###',
        '###.##.#PPP#.##.###',
        '###.##.#####.##.###',
        '#....#.......#....#',
        '#.##.#.#####.#.##.#',
        '#o.......#.......o#',
        '###.#.##.#.##.#.###',
        '#...#....#....#...#',
        '#.#.#.##.#.##.#.#.#',
        '#.#...#.....#...#.#',
        '#.###.#.###.#.###.#',
        '#.................#',
        '###################'
      ]
    }
  ];
  var DIRS = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] };
  var DLIST = [[0, -1], [-1, 0], [0, 1], [1, 0]];
  var SPIRITS = [
    { name: 'Köz', col: '#E07B39', corner: [COLS - 2, -3] },
    { name: 'Duman', col: '#8FA5BB', corner: [1, -3] },
    { name: 'Kakao', col: '#A0704C', corner: [COLS - 1, 24] },
    { name: 'Tarçın', col: '#D27D86', corner: [0, 24] }
  ];
  var ITEMS = [
    { name: 'Künefe' }, { name: 'Kruvasan' }, { name: 'Lokum' }, { name: 'Baklava' }, { name: 'Türk Kahvesi' }
  ];
  // Seviye zorluk eğrisi (8. seviyeden sonra sabit).
  // ps: Fındık hızı (karo/sn), gr: ruh hızı / Fındık hızı, fr: korku süresi (sn), sc: dağılma süresi (sn),
  // el: Köz'ün telaşlandığı kalan çekirdek sayısı, eb: telaş hız çarpanı, bp: ikram puanı, rel: demlikten çıkış süresi çarpanı
  var DIFF = [
    { ps: 7.5, gr: 0.85, fr: 7.0, sc: 7.0, el: 20, eb: 1.05, bp: 100, rel: 1.0 },
    { ps: 7.7, gr: 0.88, fr: 6.0, sc: 6.0, el: 24, eb: 1.06, bp: 300, rel: 0.85 },
    { ps: 7.9, gr: 0.90, fr: 5.0, sc: 5.0, el: 28, eb: 1.07, bp: 500, rel: 0.75 },
    { ps: 8.1, gr: 0.92, fr: 4.0, sc: 4.5, el: 32, eb: 1.08, bp: 700, rel: 0.65 },
    { ps: 8.3, gr: 0.94, fr: 3.0, sc: 4.0, el: 36, eb: 1.09, bp: 1000, rel: 0.55 },
    { ps: 8.5, gr: 0.95, fr: 2.2, sc: 3.5, el: 40, eb: 1.10, bp: 1500, rel: 0.5 },
    { ps: 8.7, gr: 0.96, fr: 1.6, sc: 3.0, el: 44, eb: 1.11, bp: 2000, rel: 0.45 },
    { ps: 8.9, gr: 0.97, fr: 1.0, sc: 2.5, el: 48, eb: 1.12, bp: 3000, rel: 0.4 }
  ];
  function diff() { return DIFF[Math.min(lvl, DIFF.length) - 1]; }
  var PEN_X = 9, PEN_Y = 9, EXIT_Y = 7, BONUS_POS = [9, 11];
  var FRIGHT_COL = '#F3EBDA';
  // tanuki şeritleri: kare sayısı ve kare/sn. Şeritteki karakter sola bakar (SHEET_FACE = -1); sağa giderken aynalanır.
  var TANUKI = { run: { n: 10, fps: 15 }, idle: { n: 6, fps: 8 }, happy: { n: 6, fps: 12 }, dead: { n: 10, fps: 12 } };
  var SHEET_FACE = -1, HERO_AX = 0.42, HERO_AY = 0.875; // ayak çizgisi (kare yüksekliğine oran) ve gövde ekseni

  // durum
  var grid, rows, beans, beansLeft, totalBeans, eyesDist, mazeIdx;
  var P, G, lvl, lives, phase, phaseT, frightT, frightMax, chain, modeIdx, modeT, sched, freezeT, eatShow;
  var bonus, bonusCount, collected, beansLevel, beansTotal, ghostsEaten, extraGiven, lastPep;
  var cs = 20, ox = 0, oy = 0, boardCv = null, boardGold = null, beanSpr = null, powerSpr = null, bgCv = null;
  var T = 0, swipeA = null, livesFx = 0, streak = 0, lastBeanT = -9, bgP = null;

  // ---------- labirent ----------
  function cell(x, y) {
    if (y < 0 || y >= rows) return '#';
    x = ((x % COLS) + COLS) % COLS;
    return grid[y][x];
  }
  function open(x, y) { var ch = cell(x, y); return ch === '.' || ch === 'o' || ch === ' ' || ch === 't'; }
  function isWall(x, y) { if (x < 0 || x >= COLS || y < 0 || y >= rows) return false; return grid[y][x] === '#'; }
  function wrapX(x) { return ((x % COLS) + COLS) % COLS; }

  function loadMaze(i) {
    mazeIdx = i % MAZES.length;
    var src = MAZES[mazeIdx];
    rows = src.rows.length;
    grid = []; beans = new Uint8Array(rows * COLS); beansLeft = 0;
    for (var y = 0; y < rows; y++) {
      var r = [];
      for (var x = 0; x < COLS; x++) {
        var ch = src.rows[y][x];
        if (y >= 8 && y <= 10 && x >= 7 && x <= 11 && ch === '#') ch = 'H';
        if (x === src.start[0] && y === src.start[1]) ch = ' ';
        if (ch === '.') { beans[y * COLS + x] = 1; beansLeft++; }
        if (ch === 'o') { beans[y * COLS + x] = 2; beansLeft++; }
        r.push(ch);
      }
      grid.push(r);
    }
    totalBeans = beansLeft;
    // gözlerin demliğe dönüşü için BFS mesafe haritası
    eyesDist = new Int16Array(rows * COLS).fill(-1);
    var q = [PEN_X, EXIT_Y]; eyesDist[EXIT_Y * COLS + PEN_X] = 0;
    for (var h = 0; h < q.length; h += 2) {
      var cx = q[h], cy = q[h + 1], cd = eyesDist[cy * COLS + cx];
      for (var k = 0; k < 4; k++) {
        var nx = wrapX(cx + DLIST[k][0]), ny = cy + DLIST[k][1];
        if (!open(nx, ny) || eyesDist[ny * COLS + nx] >= 0) continue;
        eyesDist[ny * COLS + nx] = cd + 1; q.push(nx, ny);
      }
    }
    buildBoard();
  }

  // ---------- yerleşim & önbellek ----------
  function mk(w, h) {
    var cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(w * S.dpr)); cv.height = Math.max(1, Math.ceil(h * S.dpr));
    cv.getContext('2d').setTransform(S.dpr, 0, 0, S.dpr, 0, 0);
    return cv;
  }
  function layout() {
    var r = rows || 21;
    var availH = S.H - S.hudH - 64 - S.insetBottom;
    cs = Math.max(8, Math.floor(Math.min((S.W - 10) / COLS, availH / r, 40)));
    var bw = COLS * cs, bh = r * cs;
    ox = Math.round((S.W - bw) / 2);
    oy = Math.round(S.hudH + 6 + Math.max(0, availH - bh) * 0.16);
    // kabuğun ortadaki duyurusu (%40 yükseklik) demliği örtmesin: yer varsa tahtayı biraz aşağı al
    var toastY = S.H * 0.4;
    if (oy + 11 * cs > toastY - 40 && oy + 8 * cs < toastY + 40) {
      var oy2 = Math.ceil(toastY + 42 - 8 * cs);
      if (oy2 + bh + 60 <= S.H - S.insetBottom) oy = oy2;
    }
    // arka plan örtüsü: altındaki gece dağları paralaksını marka yeşiline boyar ve karartır
    bgCv = mk(S.W, S.H);
    var c = bgCv.getContext('2d');
    var g = c.createLinearGradient(0, 0, 0, S.H);
    g.addColorStop(0, 'rgba(30,64,40,0.5)'); g.addColorStop(0.55, 'rgba(18,44,28,0.62)'); g.addColorStop(1, 'rgba(12,30,20,0.4)');
    c.fillStyle = g; c.fillRect(0, 0, S.W, S.H);
    var rg = c.createRadialGradient(S.W / 2, oy + bh * 0.4, 10, S.W / 2, oy + bh * 0.4, S.W * 0.9);
    rg.addColorStop(0, 'rgba(247,243,234,0.10)'); rg.addColorStop(1, 'rgba(247,243,234,0)');
    c.fillStyle = rg; c.fillRect(0, 0, S.W, S.H);
    var seed = 7;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    for (var i = 0; i < 26; i++) {
      c.save(); c.translate(rnd() * S.W, rnd() * S.H); c.rotate(rnd() * 6);
      c.globalAlpha = 0.04 + rnd() * 0.05; c.fillStyle = C.cream;
      var s = 5 + rnd() * 8; c.beginPath(); c.ellipse(0, 0, s, s * 0.42, 0, 0, TAU); c.fill(); c.restore();
    }
    c.globalAlpha = 1;
    buildSprites();
    if (grid) buildBoard();
  }
  function buildSprites() {
    var s = cs;
    beanSpr = mk(s, s);
    var c = beanSpr.getContext('2d');
    c.translate(s / 2, s / 2); c.rotate(-0.6);
    c.fillStyle = '#EBDDC5'; c.beginPath(); c.ellipse(0, 0, s * 0.13, s * 0.095, 0, 0, TAU); c.fill();
    c.strokeStyle = 'rgba(107,68,38,0.75)'; c.lineWidth = Math.max(0.6, s * 0.03);
    c.beginPath(); c.moveTo(-s * 0.09, 0); c.quadraticCurveTo(0, s * 0.03, s * 0.09, 0); c.stroke();
    powerSpr = mk(s * 2, s * 2);
    c = powerSpr.getContext('2d');
    c.translate(s, s);
    c.fillStyle = 'rgba(197,164,109,0.22)'; c.beginPath(); c.arc(0, 0, s * 0.62, 0, TAU); c.fill();
    c.rotate(-0.55);
    c.fillStyle = C.gold; c.beginPath(); c.ellipse(0, 0, s * 0.36, s * 0.27, 0, 0, TAU); c.fill();
    c.strokeStyle = '#8E6E3A'; c.lineWidth = s * 0.04; c.stroke();
    c.fillStyle = 'rgba(255,248,230,0.55)'; c.beginPath(); c.ellipse(-s * 0.1, -s * 0.12, s * 0.14, s * 0.06, 0, 0, TAU); c.fill();
    c.strokeStyle = '#6B4426'; c.lineWidth = s * 0.055; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-s * 0.26, s * 0.02); c.bezierCurveTo(-s * 0.1, -s * 0.06, s * 0.1, s * 0.1, s * 0.26, -s * 0.01); c.stroke();
  }

  function massPath(c, color, dx, dy) {
    var m = cs * 0.15, rad = cs * 0.34;
    c.fillStyle = color;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < COLS; x++) {
        if (!isWall(x, y)) continue;
        var px = x * cs + dx, py = y * cs + dy;
        S.rr(c, px + m, py + m, cs - 2 * m, cs - 2 * m, rad); c.fill();
        if (isWall(x + 1, y)) c.fillRect(px + cs / 2, py + m, cs, cs - 2 * m);
        if (isWall(x, y + 1)) c.fillRect(px + m, py + cs / 2, cs - 2 * m, cs);
        if (isWall(x + 1, y) && isWall(x, y + 1) && isWall(x + 1, y + 1)) c.fillRect(px + cs / 2, py + cs / 2, cs, cs);
      }
    }
  }
  function renderBoard(cv, pal) {
    var w = COLS * cs, h = rows * cs, c = cv.getContext('2d');
    c.fillStyle = pal.floor; S.rr(c, 0, 0, w, h, cs * 0.55); c.fill();
    c.strokeStyle = pal.rim; c.lineWidth = 1.5; S.rr(c, 0.75, 0.75, w - 1.5, h - 1.5, cs * 0.55); c.stroke();
    // zemin dokusu
    var seed = 11;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
    c.fillStyle = pal.speck;
    for (var i = 0; i < 90; i++) { c.beginPath(); c.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 0.9, 0, TAU); c.fill(); }
    // çit katmanı
    var L = mk(w, h), lc = L.getContext('2d');
    massPath(lc, pal.edge, 0, 0);
    lc.globalCompositeOperation = 'source-atop';
    massPath(lc, pal.body, 0, cs * 0.09);
    massPath(lc, pal.deep, 0, cs * 0.42);
    massPath(lc, pal.body, 0, cs * 0.5);
    seed = 3;
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < COLS; x++) {
        if (!isWall(x, y)) continue;
        for (var k = 0; k < 3; k++) {
          lc.save();
          lc.translate(x * cs + cs * (0.2 + rnd() * 0.6), y * cs + cs * (0.2 + rnd() * 0.6));
          lc.rotate(rnd() * 6);
          lc.fillStyle = k === 0 ? pal.leafA : pal.leafB;
          lc.beginPath(); lc.ellipse(0, 0, cs * 0.12, cs * 0.05, 0, 0, TAU); lc.fill();
          lc.restore();
        }
      }
    }
    lc.globalCompositeOperation = 'source-over';
    massPath(c, 'rgba(0,0,0,0.32)', 0, cs * 0.12);
    c.drawImage(L, 0, 0, w, h);
    drawTeapot(c, pal);
  }
  function drawTeapot(c, pal) {
    var x0 = 7 * cs, y0 = 8 * cs, lw = Math.max(1.5, cs * 0.12);
    var bx = x0 + cs * 0.62, by = y0 + cs * 0.42, bw = cs * 3.76, bh = cs * 2.3;
    // kulp
    c.strokeStyle = pal.pot; c.lineWidth = lw; c.lineCap = 'round';
    c.beginPath(); c.moveTo(bx + 2, by + bh * 0.3); c.bezierCurveTo(bx - cs * 0.6, by + bh * 0.25, bx - cs * 0.6, by + bh * 0.8, bx + 2, by + bh * 0.78); c.stroke();
    // emzik
    c.beginPath(); c.moveTo(bx + bw - 2, by + bh * 0.62); c.quadraticCurveTo(bx + bw + cs * 0.3, by + bh * 0.55, bx + bw + cs * 0.45, by + bh * 0.12); c.stroke();
    // gövde
    c.fillStyle = pal.potFill; S.rr(c, bx, by, bw, bh, cs * 0.95); c.fill();
    c.strokeStyle = pal.pot; c.lineWidth = lw; S.rr(c, bx, by, bw, bh, cs * 0.95); c.stroke();
    // altın bant
    c.strokeStyle = pal.band; c.lineWidth = Math.max(1, cs * 0.06);
    c.beginPath(); c.moveTo(bx + cs * 0.35, by + bh - cs * 0.4); c.lineTo(bx + bw - cs * 0.35, by + bh - cs * 0.4); c.stroke();
    // kapak (kapı)
    c.fillStyle = pal.band; S.rr(c, 9 * cs - cs * 0.25, y0 + cs * 0.28, cs * 1.5, cs * 0.24, cs * 0.12); c.fill();
    c.beginPath(); c.arc(9.5 * cs, y0 + cs * 0.2, cs * 0.13, 0, TAU); c.fill();
    c.fillStyle = pal.pot; c.font = S.font(Math.max(7, Math.round(cs * 0.42)), 800);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.globalAlpha = 0.55; c.fillText('DEMLİK', 9.5 * cs, by + bh - cs * 0.68); c.globalAlpha = 1;
  }
  var PAL_N = { floor: 'rgba(22,53,33,0.9)', rim: 'rgba(120,147,106,0.35)', speck: 'rgba(247,243,234,0.05)', edge: '#5E9A4C', body: '#2D5925', deep: '#244B1F', leafA: 'rgba(143,176,138,0.55)', leafB: 'rgba(25,59,36,0.6)', pot: '#EBDDC5', potFill: 'rgba(247,243,234,0.07)', band: C.gold };
  var PAL_G = { floor: 'rgba(42,58,34,0.92)', rim: 'rgba(227,203,154,0.7)', speck: 'rgba(247,243,234,0.08)', edge: '#F3E2BA', body: C.gold, deep: '#AE8C55', leafA: 'rgba(255,248,230,0.6)', leafB: 'rgba(142,110,58,0.6)', pot: '#FFF6E0', potFill: 'rgba(255,246,224,0.12)', band: '#FFF6E0' };
  function buildBoard() {
    if (!S.dpr || !grid) return;
    boardCv = mk(COLS * cs, rows * cs); renderBoard(boardCv, PAL_N);
    boardGold = mk(COLS * cs, rows * cs); renderBoard(boardGold, PAL_G);
  }
  function sx(x) { return ox + (x + 0.5) * cs; }
  function sy(y) { return oy + (y + 0.5) * cs; }

  // ---------- akış ----------
  function levelSpeed() { return diff().ps; }
  function frightDur() { return diff().fr; }
  function elroy() { return beansLeft <= diff().el; }

  function newGame(silent) {
    lvl = 1; lives = 3; beansTotal = 0; ghostsEaten = 0; extraGiven = false; collected = [];
    lastPep = 0; livesFx = 0; streak = 0; lastBeanT = -9;
    loadMaze(0);
    startLife(silent, true);
  }
  function startLife(silent, first) {
    var st = MAZES[mazeIdx].start;
    P = { x: st[0], y: st[1], tx: st[0] - 1, ty: st[1], dx: -1, dy: 0, wx: -1, wy: 0, face: -1, lx: -1, ly: 0, munch: 0, pulse: 0, happyT: 0 };
    var mult = diff().rel;
    G = SPIRITS.map(function (d, i) {
      var g = { i: i, def: d, x: PEN_X, y: PEN_Y, tx: PEN_X, ty: PEN_Y, dx: 0, dy: 0, state: 'pen', fr: false, release: 0, bob: i };
      if (i === 0) { g.x = PEN_X; g.y = EXIT_Y; g.state = 'active'; g.dx = -1; g.tx = PEN_X - 1; g.ty = EXIT_Y; }
      if (i === 1) { g.release = 0.6 * mult; }
      if (i === 2) { g.x = PEN_X - 1; g.release = 3.5 * mult; }
      if (i === 3) { g.x = PEN_X + 1; g.release = 6.5 * mult; }
      return g;
    });
    var scat = diff().sc;
    sched = [scat, 20, scat, 20, Math.min(5, scat), 25, Math.min(5, scat) * 0.6, 1e9];
    modeIdx = 0; modeT = sched[0];
    frightT = 0; frightMax = 1; chain = 0; freezeT = 0; eatShow = null; bonus = bonus && bonus.t > 0 ? bonus : null;
    if (first) { bonus = null; bonusCount = 0; beansLevel = 0; }
    phase = 'ready'; phaseT = first ? 2.0 : 1.5;
    if (!silent) {
      if (first) S.levelUp(lvl, 'SEVİYE ' + lvl, MAZES[mazeIdx].name.toLocaleUpperCase('tr-TR'));
      else { S.tone(523, 0.12, 'triangle', 0.08); setTimeout(function () { S.tone(659, 0.14, 'triangle', 0.08); }, 120); }
      S.hud('SEVİYE ' + lvl);
    }
  }
  function addPts(n) {
    S.addScore(n);
    if (!extraGiven && S.score >= 10000) {
      extraGiven = true; lives++; livesFx = 1;
      S.callout('+1 CAN', { sub: '10.000 PUAN BONUSU', size: 32, dur: 1.2 }); S.sfx('bonus', { vol: 0.55 }); S.sfx('bell', { vol: 0.3, rate: 1.25 }); S.buzz(['light', 60, 'success']);
      S.floatText(sx(P.x), sy(P.y) - cs, '+1 CAN', C.goldLight, 20);
    }
  }

  // ---------- hareket ----------
  function moveActor(a, dist, chooser) {
    var guard = 0;
    while (dist > 1e-6 && guard++ < 12) {
      if (!a.dx && !a.dy) { if (!chooser(a)) return; continue; }
      var rem = Math.abs(a.tx - a.x) + Math.abs(a.ty - a.y);
      if (dist < rem) { a.x += a.dx * dist; a.y += a.dy * dist; dist = 0; }
      else { a.x = a.tx; a.y = a.ty; dist -= rem; wrapA(a); if (!chooser(a)) { wrapA(a); return; } }
      wrapA(a);
    }
  }
  function wrapA(a) {
    if (a.x < -0.5) { a.x += COLS; a.tx += COLS; }
    else if (a.x > COLS - 0.5) { a.x -= COLS; a.tx -= COLS; }
  }
  function playerChoose(a) {
    if ((a.wx || a.wy) && open(a.x + a.wx, a.y + a.wy)) { a.dx = a.wx; a.dy = a.wy; }
    else if (!open(a.x + a.dx, a.y + a.dy)) { a.dx = 0; a.dy = 0; }
    a.tx = a.x + a.dx; a.ty = a.y + a.dy;
    return !!(a.dx || a.dy);
  }
  function setWant(name) {
    var d = DIRS[name]; if (!d || !P) return;
    P.wx = d[0]; P.wy = d[1];
    if (phase !== 'play' && phase !== 'ready') return;
    if (P.dx || P.dy) {
      if (d[0] === -P.dx && d[1] === -P.dy) { // anında geri dönüş
        P.tx -= P.dx; P.ty -= P.dy; P.dx = d[0]; P.dy = d[1];
      } else if (d[0] !== P.dx || d[1] !== P.dy) { // köşeyi az kaçırdıysa geri sar ve dön
        var px = P.tx - P.dx, py = P.ty - P.dy;
        var gone = Math.abs(P.x - px) + Math.abs(P.y - py);
        if (gone < 0.3 && open(px + d[0], py + d[1])) {
          P.x = px; P.y = py; P.dx = d[0]; P.dy = d[1]; P.tx = px + d[0]; P.ty = py + d[1]; wrapA(P);
        }
      }
    }
  }

  function ghostTarget(g) {
    var px = Math.round(P.x), py = Math.round(P.y), fx = P.lx, fy = P.ly;
    var scatter = modeIdx % 2 === 0;
    if (g.i === 0 && elroy()) scatter = false; // Köz telaşlanır
    if (scatter) return g.def.corner;
    if (g.i === 0) return [px, py];
    if (g.i === 1) return [px + fx * 4, py + fy * 4];
    if (g.i === 2) { var k = G[0], ax = px + fx * 2, ay = py + fy * 2; return [ax * 2 - Math.round(k.x), ay * 2 - Math.round(k.y)]; }
    var dx = g.x - P.x, dy = g.y - P.y;
    return dx * dx + dy * dy > 64 ? [px, py] : g.def.corner;
  }
  function ghostChoose(g) {
    if (g.state === 'eyes' && g.x === PEN_X && g.y === EXIT_Y) {
      g.state = 'enter'; g.dx = 0; g.dy = 0; return false;
    }
    var opts = [];
    for (var k = 0; k < 4; k++) {
      var d = DLIST[k];
      if ((g.dx || g.dy) && d[0] === -g.dx && d[1] === -g.dy) continue;
      if (open(g.x + d[0], g.y + d[1])) opts.push(d);
    }
    if (!opts.length) opts.push([-g.dx, -g.dy]);
    var pick = opts[0];
    if (g.state === 'eyes') {
      var bd = 1e9;
      for (var a = 0; a < opts.length; a++) {
        var v = eyesDist[(g.y + opts[a][1]) * COLS + wrapX(g.x + opts[a][0])];
        if (v >= 0 && v < bd) { bd = v; pick = opts[a]; }
      }
    } else if (g.fr) {
      pick = opts[Math.floor(Math.random() * opts.length)];
    } else {
      var t = ghostTarget(g), best = 1e9;
      for (var b = 0; b < opts.length; b++) {
        var nx = g.x + opts[b][0] - t[0], ny = g.y + opts[b][1] - t[1], dd = nx * nx + ny * ny;
        if (dd < best) { best = dd; pick = opts[b]; }
      }
    }
    g.dx = pick[0]; g.dy = pick[1]; g.tx = g.x + g.dx; g.ty = g.y + g.dy;
    return true;
  }
  function reverseGhost(g) {
    if (g.state !== 'active' || (!g.dx && !g.dy)) return;
    g.tx -= g.dx; g.ty -= g.dy; g.dx = -g.dx; g.dy = -g.dy;
  }
  function stepTo(v, target, d) { return v < target ? Math.min(target, v + d) : Math.max(target, v - d); }
  function updGhost(g, dt) {
    var ps = levelSpeed();
    if (g.state === 'pen') {
      g.bob += dt;
      g.y = PEN_Y + Math.sin(g.bob * 5) * 0.16;
      g.release -= dt;
      if (g.release <= 0) g.state = 'leave';
    } else if (g.state === 'leave') {
      var sp = 3.2 * dt;
      if (Math.abs(g.x - PEN_X) > 0.001 || (g.y > PEN_Y - 0.01 && Math.abs(g.y - PEN_Y) > 0.001)) {
        g.x = stepTo(g.x, PEN_X, sp); g.y = stepTo(g.y, PEN_Y, sp);
      } else {
        g.y -= sp;
        if (g.y <= EXIT_Y) {
          g.y = EXIT_Y; g.x = PEN_X; g.state = 'active';
          g.dx = Math.random() < 0.5 ? -1 : 1; g.dy = 0; g.tx = g.x + g.dx; g.ty = g.y;
        }
      }
    } else if (g.state === 'enter') {
      g.y += 7 * dt;
      if (g.y >= PEN_Y) { g.y = PEN_Y; g.state = 'pen'; g.release = 0.5; g.fr = false; g.bob = 0; }
    } else {
      var spd;
      if (g.state === 'eyes') spd = 15;
      else {
        spd = ps * diff().gr;
        if (g.fr) spd = ps * 0.6;
        else if (g.i === 0 && elroy()) spd = Math.min(spd * diff().eb, ps * 1.04); // adil kalsın: en çok %4 hızlı
        if (cell(Math.round(g.x), Math.round(g.y)) === 't') spd *= 0.55;
      }
      moveActor(g, spd * dt, ghostChoose);
    }
  }

  // ---------- olaylar ----------
  function eatAt(x, y) {
    x = wrapX(x);
    if (y < 0 || y >= rows) return;
    var k = y * COLS + x, b = beans[k];
    if (!b) return;
    beans[k] = 0; beansLeft--; beansLevel++; beansTotal++;
    var X = sx(x), Y = sy(y);
    if (b === 1) {
      addPts(10);
      // art arda yenen çekirdekler (aralık < 0,4 sn) bir seri; ses perdesi yumuşakça yükselir (en çok +7 yarım ton)
      streak = T - lastBeanT < 0.4 ? streak + 1 : 0; lastBeanT = T;
      if (S.t - lastPep > 0.05) { lastPep = S.t; S.comboSfx('beanPick', Math.min(streak, 7), { vol: 0.3 }); }
      S.haptic('light');
      P.pulse = 1;
      S.burst(X, Y, { n: 3, colors: ['#EBDDC5', C.goldLight], speed: 70, life: 0.3, size: 2.2, gravity: 0 });
      if (streak > 0 && streak % 10 === 0) {
        S.sparkle(X, Y, { color: '#E9B04F', n: 5, size: 0.45, ring: false, speed: 90 });
        if (streak % 30 === 0) S.sfx('sparkle', { vol: 0.18, rate: 1.15 });
      }
    } else {
      addPts(50);
      frightMax = frightDur(); frightT = frightMax; chain = 0;
      G.forEach(function (g) { if (g.state !== 'eyes' && g.state !== 'enter') { if (!g.fr) reverseGhost(g); g.fr = true; } });
      S.sfx('powerBig', { vol: 0.5 }); S.sfx('fairy', { vol: 0.32 });
      S.buzz(['medium', 70, 'light']); P.pulse = 1.6; P.happyT = 0.5;
      S.shake(3.5, 0.2); S.flash(C.gold, 0.16);
      S.sparkle(X, Y, { color: '#F0B544', n: 9, size: 0.8, speed: 150 });
      S.burst(X, Y, { n: 12, colors: [C.gold, C.goldLight, C.cream], speed: 200, life: 0.5, size: 3, gravity: 0, drag: 2.5 });
      S.callout('ALTIN ÇEKİRDEK', { sub: 'RUHLAR KAÇIYOR · ' + Math.round(frightMax) + ' SN', size: 30, dur: 1.0, color: '#FFD884' });
    }
    if (!bonus && bonusCount < 2 && beansLevel >= (bonusCount === 0 ? 60 : 130)) {
      bonusCount++;
      bonus = { t: 9, type: (lvl - 1) % ITEMS.length, pts: diff().bp, pop: 0 };
      S.sfx('bell', { vol: 0.35 }); S.haptic('soft');
      S.sparkle(sx(BONUS_POS[0]), sy(BONUS_POS[1]), { color: '#E58FA8', n: 6, size: 0.6, ring: false });
    }
    if (beansLeft <= 0) levelClear();
  }
  function eatGhost(g) {
    chain++; ghostsEaten++;
    var pts = 200 * Math.pow(2, Math.min(chain, 4) - 1);
    addPts(pts);
    g.fr = false; g.state = 'eyes';
    // gözler en yakın karo merkezinden yola devam eder
    g.x = Math.round(g.x); g.y = Math.round(g.y); wrapA(g); g.dx = 0; g.dy = 0; g.tx = g.x; g.ty = g.y;
    freezeT = 0.5;
    eatShow = { x: sx(g.x), y: sy(g.y), pts: pts, t: 0.5 };
    S.comboSfx('coin', chain * 2, { vol: 0.6 }); S.shake(4 + chain, 0.22);
    S.sparkle(eatShow.x, eatShow.y, { color: S.shade(g.def.col, 0.15), n: 6 + chain, size: 0.6 + chain * 0.1, speed: 140 });
    S.burst(eatShow.x, eatShow.y, { n: 12, colors: [g.def.col, FRIGHT_COL, C.goldLight], speed: 240, life: 0.5, size: 3.5, gravity: 0, drag: 3, shape: 'leaf' });
    var CH = { 2: 'İKİ RUH!', 3: 'ÜÇ RUH!', 4: 'DÖRTLÜ!' };
    if (CH[Math.min(chain, 4)]) {
      S.callout(CH[Math.min(chain, 4)], { sub: 'KOMBO ×' + chain + ' · +' + pts, size: chain >= 4 ? 38 : 32, dur: 1.0, color: chain >= 4 ? '#FFD884' : C.goldLight });
      S.sfx(chain >= 3 ? 'coinWin' : 'bonus', { vol: 0.45 });
      S.buzz(chain >= 4 ? ['medium', 60, 'medium', 70, 'success'] : ['light', 50, 'medium']);
      if (chain >= 4) S.flash(C.goldLight, 0.18);
    } else S.haptic('rigid');
  }
  function die() {
    phase = 'dying'; phaseT = 0; lives--; livesFx = -1;
    S.sfx('fail', { vol: 0.5 }); S.buzz(['heavy', 120, 'error']); S.shake(8, 0.4);
    bonus = null; streak = 0; P.happyT = 0;
  }
  function levelClear() {
    phase = 'clear'; phaseT = 0; bonus = null;
    S.sfx('win', { vol: 0.55 }); S.buzz(['medium', 80, 'success']); S.flash(C.goldLight, 0.25);
    [523, 659, 784, 1047].forEach(function (f, i) { setTimeout(function () { S.tone(f, 0.18, 'triangle', 0.06); }, 90 * i); });
    S.sparkle(sx(P.x), sy(P.y), { color: '#F0B544', n: 10, size: 1, speed: 180 });
    S.burst(sx(P.x), sy(P.y), { n: 24, colors: [C.gold, C.goldLight, C.cream, '#8FB08A'], speed: 300, life: 0.9, size: 5, gravity: 120, shape: 'leaf' });
    S.callout('TEMİZLENDİ!', { sub: 'SEVİYE ' + lvl + ' TAMAM · ' + MAZES[mazeIdx].name.toLocaleUpperCase('tr-TR'), size: 36, dur: 1.8 });
  }

  function wrapDist(a, b) {
    var dx = Math.abs(a.x - b.x); dx = Math.min(dx, COLS - dx);
    return dx + Math.abs(a.y - b.y);
  }

  function driftBg(dt) { if (bgP) { bgP.x += 4 * dt; bgP.update(dt); } }
  function update(dt) {
    T += dt;
    driftBg(dt);
    if (livesFx) livesFx = livesFx > 0 ? Math.max(0, livesFx - dt * 1.5) : Math.min(0, livesFx + dt * 1.5);
    if (eatShow) { eatShow.t -= dt; if (eatShow.t <= 0) eatShow = null; }
    if (P.pulse > 0) P.pulse = Math.max(0, P.pulse - dt * 7);
    if (P.happyT > 0) P.happyT -= dt;
    if (bonus) bonus.pop = Math.min(1, bonus.pop + dt * 4);
    if (phase === 'ready') {
      phaseT -= dt;
      G.forEach(function (g) { if (g.state === 'pen') { g.bob += dt; g.y = PEN_Y + Math.sin(g.bob * 5) * 0.16; } });
      if (phaseT <= 0) phase = 'play';
      return;
    }
    if (phase === 'dying') {
      phaseT += dt;
      if (phaseT > 1.35 && !P.burst) { // devrildikten sonra yaprak bulutu içinde kaybolur
        P.burst = true;
        S.sfx('poof', { vol: 0.35 });
        S.burst(sx(P.x), sy(P.y), { n: 22, colors: [C.green, '#8FB08A', C.cream, C.greenLight], speed: 200, life: 0.7, size: 4.5, gravity: 120, shape: 'leaf' });
      }
      if (phaseT >= 2) {
        if (lives <= 0) {
          phase = 'over';
          S.gameOver({ stats: [['Seviye', lvl], ['Ruh', ghostsEaten], ['Çekirdek', beansTotal]], delay: 200 });
        } else startLife(false, false);
      }
      return;
    }
    if (phase === 'clear') {
      phaseT += dt;
      if (phaseT >= 2.4) { lvl++; loadMaze(lvl - 1); startLife(false, true); }
      return;
    }
    if (phase !== 'play') return;
    if (freezeT > 0) { freezeT -= dt; return; }

    // korku & mod zamanlayıcısı
    if (frightT > 0) {
      var wasF = frightT;
      frightT -= dt;
      if (wasF >= 2 && frightT < 2 && frightMax > 2.5) S.sfx('tick', { vol: 0.35 });
      if (frightT <= 0) {
        frightT = 0;
        var any = false;
        G.forEach(function (g) { if (g.fr) any = true; g.fr = false; });
        if (any) S.sfx('phaserDown', { vol: 0.3 });
      }
    } else {
      modeT -= dt;
      if (modeT <= 0) { modeIdx = Math.min(modeIdx + 1, sched.length - 1); modeT = sched[modeIdx]; G.forEach(reverseGhost); }
    }
    // oyuncu
    var ps = levelSpeed() * (frightT > 0 ? 1.06 : 1);
    var wasMoving = P.dx || P.dy;
    moveActor(P, ps * dt, playerChoose);
    if (P.dx || P.dy) {
      if (P.dx) P.face = P.dx;
      P.lx = P.dx; P.ly = P.dy;
      P.munch += dt * 15;
    }
    if (wasMoving && !P.dx && !P.dy) P.bump = 0.25;
    if (P.bump > 0) P.bump -= dt;
    var ix = Math.round(P.x), iy = Math.round(P.y);
    if (Math.abs(P.x - ix) + Math.abs(P.y - iy) < 0.42) eatAt(ix, iy);
    if (phase !== 'play') return;
    // bonus
    if (bonus) {
      bonus.t -= dt;
      if (bonus.t <= 0) bonus = null;
      else if (wrapDist(P, { x: BONUS_POS[0], y: BONUS_POS[1] }) < 0.7) {
        addPts(bonus.pts); collected.push(bonus.type); if (collected.length > 6) collected.shift();
        S.sfx('bonus', { vol: 0.55 }); S.sfx('bell', { vol: 0.25 }); S.buzz(['light', 50, 'success']); P.pulse = 1.4; P.happyT = 0.45;
        S.sparkle(sx(BONUS_POS[0]), sy(BONUS_POS[1]), { color: '#F0B544', n: 8, size: 0.75 });
        S.floatText(sx(BONUS_POS[0]), sy(BONUS_POS[1]) - cs * 0.5, ITEMS[bonus.type].name + ' +' + bonus.pts, C.goldLight, 16);
        S.burst(sx(BONUS_POS[0]), sy(BONUS_POS[1]), { n: 16, colors: [C.gold, C.cream, '#E58FA8'], speed: 200, life: 0.6, size: 4, gravity: 0, drag: 2 });
        bonus = null;
      }
    }
    // ruhlar
    for (var i = 0; i < G.length; i++) {
      var g = G[i];
      updGhost(g, dt);
      if (g.state === 'active' || (g.state === 'leave' && g.y < EXIT_Y + 0.6)) {
        if (wrapDist(P, g) < 0.62) {
          if (g.fr) eatGhost(g);
          else if (!api.god) { die(); return; }
        }
      }
    }
  }

  // ---------- çizim ----------
  // Fındık (tanuki). r ≈ karo/2; ayak çizgisi karo merkezinin biraz altında, baş karonun üstüne taşar.
  // o: { anim, frame, face, sx, sy, scale, rot, alpha, mini }
  function drawHero(c, x, y, r, o) {
    var an = TANUKI[o.anim] ? o.anim : 'idle', im = S.img[an], n = TANUKI[an].n;
    var fi = ((o.frame | 0) % n + n) % n;
    c.save(); c.translate(x, y);
    if (!o.mini) { c.fillStyle = 'rgba(0,0,0,0.28)'; c.beginPath(); c.ellipse(0, r * 0.82, r * 0.72 * (o.scale == null ? 1 : o.scale), r * 0.2, 0, 0, TAU); c.fill(); }
    c.translate(0, r * 0.86);
    if (o.rot) c.rotate(o.rot);
    var sc = o.scale == null ? 1 : o.scale, flip = (o.face || SHEET_FACE) !== SHEET_FACE;
    c.scale((flip ? -1 : 1) * (o.sx || 1) * sc, (o.sy || 1) * sc);
    if (o.alpha != null) c.globalAlpha *= o.alpha;
    if (im && im.naturalWidth) {
      var fw = im.naturalWidth / n, fh = im.naturalHeight, h = r * 3.75, w = h * fw / fh;
      c.drawImage(im, fi * fw, 0, fw, fh, -HERO_AX * w, -HERO_AY * h, w, h);
    } else { c.fillStyle = C.green; c.beginPath(); c.arc(0, -r, r, 0, TAU); c.fill(); }
    c.restore();
  }

  function drawSpirit(c, x, y, r, g) {
    var eyesOnly = g.state === 'eyes' || g.state === 'enter';
    var fr = g.fr && !eyesOnly;
    var col = g.def.col, i;
    var lx = g.dx, ly = g.dy;
    if (g.state === 'pen' || g.state === 'leave') { lx = 0; ly = g.state === 'leave' ? -1 : 0; }
    if (fr) {
      var blinkOn = frightT < 2 && Math.floor(frightT * 6) % 2 === 0;
      col = blinkOn ? '#FFFFFF' : FRIGHT_COL;
    }
    c.save(); c.translate(x, y + Math.sin(T * 4 + g.i * 1.7) * r * 0.07);
    if (!eyesOnly) {
      // buhar kıvrımı
      c.strokeStyle = fr ? 'rgba(243,235,218,0.5)' : S.alpha(g.def.col, 0.5);
      c.lineWidth = Math.max(1, r * 0.13); c.lineCap = 'round';
      var sw = Math.sin(T * 3 + g.i) * r * 0.16;
      c.beginPath(); c.moveTo(r * 0.05, -r * 0.82);
      c.quadraticCurveTo(-r * 0.3 + sw, -r * 1.0, r * 0.02 + sw * 0.5, -r * 1.16);
      c.quadraticCurveTo(r * 0.3 + sw, -r * 1.3, sw * 0.3, -r * 1.46); c.stroke();
      c.fillStyle = col;
      c.beginPath(); c.arc(0, -r * 0.36, r * 0.47, 0, TAU); c.fill();
      c.beginPath(); c.arc(-r * 0.45, -r * 0.1, r * 0.41, 0, TAU); c.fill();
      c.beginPath(); c.arc(r * 0.45, -r * 0.1, r * 0.41, 0, TAU); c.fill();
      // aşağı doğru incelen buhar kuyruğu (3 damla uç)
      c.beginPath(); c.moveTo(-r * 0.86, -r * 0.1); c.lineTo(r * 0.86, -r * 0.1);
      c.quadraticCurveTo(r * 0.86, r * 0.36, r * 0.7, r * 0.5);
      for (i = 0; i <= 15; i++) {
        var t = i / 15, sway = Math.sin(T * 6 + g.i + t * 3) * r * 0.07;
        c.lineTo(r * 0.7 - t * r * 1.4 + sway, r * 0.5 + Math.abs(Math.sin(t * Math.PI * 3)) * r * (0.26 + 0.05 * Math.sin(T * 8 + i)));
      }
      c.quadraticCurveTo(-r * 0.86, r * 0.36, -r * 0.86, -r * 0.1);
      c.closePath(); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.22)'; c.beginPath(); c.ellipse(-r * 0.2, -r * 0.58, r * 0.2, r * 0.1, -0.3, 0, TAU); c.fill();
    }
    if (fr) {
      // ürkek yüz
      c.fillStyle = '#6E7F64';
      c.beginPath(); c.arc(-r * 0.24, -r * 0.16, r * 0.09, 0, TAU); c.fill();
      c.beginPath(); c.arc(r * 0.24, -r * 0.16, r * 0.09, 0, TAU); c.fill();
      c.strokeStyle = '#6E7F64'; c.lineWidth = Math.max(1, r * 0.08); c.lineJoin = 'round';
      c.beginPath();
      for (i = 0; i <= 6; i++) c.lineTo(-r * 0.36 + i * r * 0.12, r * 0.2 + (i % 2 ? -1 : 1) * r * 0.06);
      c.stroke();
    } else {
      for (var e = -1; e <= 1; e += 2) {
        var ex = e * r * 0.27 + lx * r * 0.08, ey = -r * 0.14 + ly * r * 0.07;
        c.fillStyle = '#FFFFFF'; c.beginPath(); c.ellipse(ex, ey, r * 0.21, r * 0.26, 0, 0, TAU); c.fill();
        c.fillStyle = C.olive; c.beginPath(); c.arc(ex + lx * r * 0.09, ey + ly * r * 0.11, r * 0.115, 0, TAU); c.fill();
        if (eyesOnly) continue;
        if (g.i === 0) { // Köz: kızgın kaşlar
          c.strokeStyle = '#5A2A12'; c.lineWidth = Math.max(1, r * 0.09); c.lineCap = 'round';
          c.beginPath(); c.moveTo(ex - e * r * 0.2, ey - r * 0.38); c.lineTo(ex + e * r * 0.14, ey - r * 0.26); c.stroke();
        } else if (g.i === 1) { // Duman: uykulu göz kapakları
          c.fillStyle = S.shade(g.def.col, -0.12);
          c.beginPath(); c.ellipse(ex, ey, r * 0.23, r * 0.28, 0, Math.PI, TAU); c.fill();
        } else if (g.i === 3) { // Tarçın: utangaç allık
          c.fillStyle = 'rgba(255,190,190,0.55)';
          c.beginPath(); c.ellipse(e * r * 0.52, r * 0.16, r * 0.13, r * 0.07, 0, 0, TAU); c.fill();
        }
      }
      if (g.i === 2 && !eyesOnly) { // Kakao: tombul gülümseme
        c.strokeStyle = '#4A2C18'; c.lineWidth = Math.max(1, r * 0.08); c.lineCap = 'round';
        c.beginPath(); c.arc(0, r * 0.14, r * 0.14, 0.2, Math.PI - 0.2); c.stroke();
      }
    }
    c.restore();
  }

  function drawItem(c, type, x, y, r) {
    c.save(); c.translate(x, y);
    var i;
    if (type === 0) { // künefe
      c.fillStyle = '#B8692A'; c.beginPath(); c.arc(0, r * 0.08, r * 0.86, 0, TAU); c.fill();
      c.fillStyle = '#E39B45'; c.beginPath(); c.arc(0, 0, r * 0.8, 0, TAU); c.fill();
      c.strokeStyle = '#C9772F'; c.lineWidth = Math.max(0.8, r * 0.07);
      for (i = 0; i < 12; i++) { var a = i / 12 * TAU; c.beginPath(); c.moveTo(Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35); c.lineTo(Math.cos(a + 0.3) * r * 0.74, Math.sin(a + 0.3) * r * 0.74); c.stroke(); }
      c.fillStyle = '#8FB08A';
      for (i = 0; i < 5; i++) { c.beginPath(); c.arc(Math.cos(i * 1.3) * r * 0.2, Math.sin(i * 1.3) * r * 0.2, r * 0.12, 0, TAU); c.fill(); }
    } else if (type === 1) { // kruvasan
      var segs = [[-0.62, 0.12, 0.3, 0.5], [-0.3, -0.06, 0.34, 0.25], [0, -0.12, 0.38, 0], [0.3, -0.06, 0.34, -0.25], [0.62, 0.12, 0.3, -0.5]];
      for (i = 0; i < segs.length; i++) {
        var sg = segs[i];
        c.fillStyle = i % 2 ? '#C98535' : '#DFA04F';
        c.beginPath(); c.ellipse(sg[0] * r, sg[1] * r, sg[2] * r * 0.8, sg[2] * r * 1.25, sg[3], 0, TAU); c.fill();
      }
      c.fillStyle = 'rgba(255,240,210,0.5)'; c.beginPath(); c.ellipse(-r * 0.05, -r * 0.3, r * 0.2, r * 0.07, 0, 0, TAU); c.fill();
    } else if (type === 2) { // lokum
      c.fillStyle = '#D4728E'; S.rr(c, -r * 0.8, -r * 0.2, r * 0.9, r * 0.9, r * 0.2); c.fill();
      c.fillStyle = '#F0AEC0'; S.rr(c, -r * 0.2, -r * 0.7, r * 0.95, r * 0.95, r * 0.2); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.85)';
      for (i = 0; i < 7; i++) { c.beginPath(); c.arc(-r * 0.6 + (i * 0.27 % 1.4) * r, -r * 0.5 + ((i * 0.41) % 1.1) * r, r * 0.05, 0, TAU); c.fill(); }
    } else if (type === 3) { // baklava
      c.rotate(Math.PI / 4);
      c.fillStyle = '#B57A2E'; c.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 1.2);
      c.fillStyle = '#E2AE58'; c.fillRect(-r * 0.6, -r * 0.6, r * 1.2, r * 0.95);
      c.strokeStyle = '#C48A3A'; c.lineWidth = Math.max(0.7, r * 0.05);
      for (i = 1; i < 4; i++) { c.beginPath(); c.moveTo(-r * 0.6, -r * 0.6 + i * r * 0.24); c.lineTo(r * 0.6, -r * 0.6 + i * r * 0.24); c.stroke(); }
      c.rotate(-Math.PI / 4);
      c.fillStyle = '#7FA86A'; c.beginPath(); c.arc(0, -r * 0.18, r * 0.16, 0, TAU); c.fill();
    } else { // türk kahvesi
      c.fillStyle = C.cream; c.beginPath(); c.ellipse(0, r * 0.6, r * 0.9, r * 0.22, 0, 0, TAU); c.fill();
      c.strokeStyle = C.cream; c.lineWidth = Math.max(1, r * 0.14);
      c.beginPath(); c.arc(r * 0.55, r * 0.02, r * 0.22, -1.3, 1.3); c.stroke();
      c.fillStyle = '#FFFFFF'; c.beginPath(); c.moveTo(-r * 0.6, -r * 0.3); c.lineTo(r * 0.6, -r * 0.3); c.lineTo(r * 0.42, r * 0.5); c.lineTo(-r * 0.42, r * 0.5); c.closePath(); c.fill();
      c.fillStyle = C.gold; c.fillRect(-r * 0.52, r * 0.05, r * 1.04, r * 0.08);
      c.fillStyle = '#6B4426'; c.beginPath(); c.ellipse(0, -r * 0.3, r * 0.6, r * 0.13, 0, 0, TAU); c.fill();
    }
    c.restore();
  }

  function drawBoardActors(c) {
    var r = cs * 0.52;
    // ruhlar
    var hideGhosts = phase === 'dying' && phaseT > 0.45 || phase === 'clear';
    if (!hideGhosts) {
      for (var i = G.length - 1; i >= 0; i--) {
        var g = G[i];
        if (freezeT > 0 && eatShow && g.state === 'eyes' && Math.abs(sx(g.x) - eatShow.x) < 1 && Math.abs(sy(g.y) - eatShow.y) < 1) continue;
        drawWrapped(c, g.x, g.y, function (X, Y) { drawSpirit(c, X, Y, r, g); });
      }
    }
    // Fındık
    if (phase === 'over' && phaseT > 1.9) return;
    var moving = !!(P.dx || P.dy) && phase === 'play' && freezeT <= 0;
    var o = { face: P.face, anim: moving ? 'run' : 'idle', frame: moving ? P.munch : T * TANUKI.idle.fps };
    if (P.happyT > 0) { o.anim = 'happy'; o.frame = (0.5 - P.happyT) * TANUKI.happy.fps; }
    var w = 0.05 * Math.sin(P.munch * 2);
    if (moving && P.dx) { o.sx = 1.03 + w; o.sy = 0.97 - w; } else if (moving && P.dy) { o.sx = 0.95 - w; o.sy = 1.05 + w; } // dikeyde hafif uzama
    if (P.pulse > 0) { var pu = 1 + 0.07 * P.pulse; o.sx = (o.sx || 1) * pu; o.sy = (o.sy || 1) * pu; }
    if (P.bump > 0) { var b = P.bump / 0.25 * 0.12; o.sx = (o.sx || 1) + (P.lx ? -b : b); o.sy = (o.sy || 1) + (P.lx ? b : -b); }
    if (phase === 'dying' || phase === 'over') {
      o.anim = 'dead'; o.frame = Math.min(TANUKI.dead.n - 1, Math.max(0, phaseT - 0.15) * TANUKI.dead.fps);
      o.sx = o.sy = 1;
      if (phaseT > 1.35) { o.alpha = Math.max(0, 1 - (phaseT - 1.35) / 0.45); o.scale = 1 + (phaseT - 1.35) * 0.3; }
      if (o.alpha === 0) return;
    }
    if (phase === 'clear') { o.anim = 'happy'; o.frame = phaseT * TANUKI.happy.fps; o.sx = o.sy = 1; }
    drawWrapped(c, P.x, P.y, function (X, Y) { drawHero(c, X, Y, r, o); });
  }
  function drawWrapped(c, x, y, fn) {
    fn(sx(x), sy(y));
    if (x < 0.6) fn(sx(x + COLS), sy(y));
    else if (x > COLS - 1.6) fn(sx(x - COLS), sy(y));
  }

  function draw(c) {
    if (!grid || !bgCv) return;
    // gece dağları paralaksı: soluk, yavaş kayar; üstündeki yeşil örtü tahtayı öne çıkarır
    c.fillStyle = '#0F2418'; c.fillRect(-20, -20, S.W + 40, S.H + 40);
    if (bgP) bgP.draw(c, { x: -20, y: -20, w: S.W + 40, h: S.H + 40 });
    c.drawImage(bgCv, -20, -20, S.W + 40, S.H + 40);
    var bw = COLS * cs, bh = rows * cs;
    var gold = phase === 'clear' && phaseT < 1.8 && Math.floor(phaseT * 6) % 2 === 0;
    c.drawImage(gold ? boardGold : boardCv, ox, oy, bw, bh);
    // demlik buharı
    c.strokeStyle = 'rgba(247,243,234,0.18)'; c.lineWidth = Math.max(1, cs * 0.08); c.lineCap = 'round';
    for (var s = 0; s < 2; s++) {
      var ph = (T * 0.6 + s * 0.5) % 1, bx = ox + 9.5 * cs + (s ? cs * 0.25 : -cs * 0.25), by0 = oy + 8 * cs + cs * 0.1;
      c.globalAlpha = Math.sin(ph * Math.PI);
      c.beginPath(); c.moveTo(bx, by0 - ph * cs * 0.4);
      c.quadraticCurveTo(bx + Math.sin(T * 3 + s) * cs * 0.3, by0 - cs * 0.5 - ph * cs * 0.4, bx, by0 - cs * 0.9 - ph * cs * 0.4); c.stroke();
    }
    c.globalAlpha = 1;
    // çekirdekler
    var pulse = 0.85 + 0.2 * Math.sin(T * 7);
    for (var y = 0; y < rows; y++) {
      for (var x = 0; x < COLS; x++) {
        var b = beans[y * COLS + x];
        if (!b) continue;
        var X = ox + x * cs, Y = oy + y * cs;
        if (b === 1) c.drawImage(beanSpr, X, Y, cs, cs);
        else {
          var ps = cs * 2 * pulse;
          c.drawImage(powerSpr, X + cs / 2 - ps / 2, Y + cs / 2 - ps / 2, ps, ps);
        }
      }
    }
    c.save(); c.beginPath(); c.rect(ox, oy, bw, bh); c.clip();
    // bonus
    if (bonus) {
      var bp = S.ease.outBack(bonus.pop), fade = bonus.t < 2 ? (Math.floor(bonus.t * 8) % 2 ? 0.45 : 1) : 1;
      c.globalAlpha = fade;
      c.fillStyle = 'rgba(197,164,109,0.25)'; c.beginPath(); c.arc(sx(BONUS_POS[0]), sy(BONUS_POS[1]), cs * 0.62 * bp * (1 + 0.08 * Math.sin(T * 6)), 0, TAU); c.fill();
      drawItem(c, bonus.type, sx(BONUS_POS[0]), sy(BONUS_POS[1]) + Math.sin(T * 4) * cs * 0.05, cs * 0.5 * bp);
      c.globalAlpha = 1;
    }
    drawBoardActors(c);
    c.restore();
    if (eatShow) {
      var ek = S.ease.outBack(S.clamp((0.5 - eatShow.t) / 0.18, 0, 1));
      c.save(); c.translate(eatShow.x, eatShow.y); c.scale(0.4 + 0.8 * ek, 0.4 + 0.8 * ek);
      c.font = S.font(Math.round(cs * 0.75), 800, true); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.lineWidth = 3; c.strokeStyle = C.forest; c.strokeText(eatShow.pts, 0, 0);
      c.fillStyle = C.goldLight; c.fillText(eatShow.pts, 0, 0);
      c.restore();
    }
    if (phase === 'ready' && S.state === 'play') { // HAZIR! — demliğin altındaki koridorda
      var rk = S.ease.outBack(S.clamp((2 - phaseT) / 0.3, 0, 1)), hx = sx(9), hy = sy(11);
      c.save(); c.translate(hx, hy); c.scale(rk, rk);
      c.fillStyle = 'rgba(25,59,36,0.88)'; S.rr(c, -cs * 2.6, -cs * 0.62, cs * 5.2, cs * 1.24, cs * 0.62); c.fill();
      c.strokeStyle = C.gold; c.lineWidth = 1.5; c.stroke();
      c.font = S.font(Math.round(cs * 0.82), 800, true); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = C.goldLight; c.fillText('HAZIR!', 0, cs * 0.04);
      c.restore();
    }
    // alt bilgi çubuğu
    var barY = oy + bh + 22;
    for (var l = 0; l < Math.max(lives, 0); l++) {
      var lsc = 1;
      if (livesFx > 0 && l === lives - 1) lsc = 1 + livesFx * 0.6;
      drawHero(c, ox + 14 + l * 24, barY + 4, 6.4, { face: 1, anim: 'idle', frame: 0, scale: lsc, mini: true });
    }
    if (livesFx < 0) drawHero(c, ox + 14 + lives * 24, barY + 4, 6.4, { face: 1, anim: 'dead', frame: 3, scale: -livesFx, rot: (1 + livesFx) * 4, mini: true });
    c.font = S.font(11, 700); c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = 'rgba(247,243,234,0.55)';
    c.fillText(MAZES[mazeIdx].name.toLocaleUpperCase('tr-TR') + ' · SEVİYE ' + lvl, S.W / 2, barY);
    for (var q = 0; q < collected.length; q++) drawItem(c, collected[collected.length - 1 - q], ox + bw - 12 - q * 22, barY, 8);
    // kaydırma ipucu
    var hintY = (barY + 20 + S.H - S.insetBottom) / 2;
    if (S.H - S.insetBottom - barY > 130) {
      c.globalAlpha = 0.13; c.strokeStyle = C.cream; c.lineWidth = 2.5; c.lineCap = 'round'; c.lineJoin = 'round';
      var hr = 34;
      c.beginPath(); c.arc(S.W / 2, hintY, hr, 0, TAU); c.stroke();
      for (var d = 0; d < 4; d++) {
        c.save(); c.translate(S.W / 2, hintY); c.rotate(d * Math.PI / 2);
        c.beginPath(); c.moveTo(-7, -hr - 8); c.lineTo(0, -hr - 15); c.lineTo(7, -hr - 8); c.stroke(); c.restore();
      }
      c.globalAlpha = 0.35; c.fillStyle = C.cream; c.font = S.font(11, 700);
      c.fillText('Yönlendirmek için ekranı kaydır', S.W / 2, hintY);
      c.globalAlpha = 1;
    }
  }

  var api = {
    id: 'bean-chase',
    title: 'Çekirdek Avı',
    eyebrow: 'LABİRENT & KOVALAMACA',
    tagline: 'Fındık ile defne labirentindeki tüm çekirdekleri topla, buhar ruhlarına yakalanma!',
    howto: [
      'Ekranı kaydır ya da ok tuşlarını kullan; dönüşü önceden verebilirsin.',
      'Altın Çekirdek yiyince ruhlar kaçar: yakala, 200→1600 puan kazan.',
      'Künefe, kruvasan, lokum… çıkan ikramları kaçırma. 3 canın var.'
    ],
    god: false,
    init: function () {
      bgP = S.parallax('mountain-night', { fit: 'cover', align: 'bottom', factors: [0.15, 0.5, 1], drift: [2, 0, 0], alpha: 0.85 });
      layout(); newGame(true);
    },
    resize: function () { layout(); },
    reset: function () { T = 0; newGame(false); },
    idle: function (dt) {
      T += dt;
      driftBg(dt);
      if (G) G.forEach(function (g) { if (g.state === 'pen') { g.bob += dt; g.y = PEN_Y + Math.sin(g.bob * 5) * 0.16; } });
    },
    update: update,
    draw: draw,
    swipe: function (d) { setWant(d); },
    down: function (x, y) { swipeA = { x: x, y: y, last: null }; },
    move: function (x, y) {
      if (!swipeA) return;
      var dx = x - swipeA.x, dy = y - swipeA.y;
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 22) return;
      var d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up');
      if (d !== swipeA.last) { swipeA.last = d; setWant(d); }
      swipeA.x = x; swipeA.y = y;
    },
    up: function () { swipeA = null; },
    key: function (k) {
      var m = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', w: 'up', s: 'down', a: 'left', d: 'right' }[k];
      if (m) setWant(m);
    },
    debug: function () {
      return {
        phase: phase, lvl: lvl, lives: lives, left: beansLeft, total: totalBeans, maze: mazeIdx, rows: rows,
        p: { x: P.x, y: P.y, tx: P.tx, ty: P.ty, dx: P.dx, dy: P.dy, wx: P.wx, wy: P.wy }, fright: frightT, mode: modeIdx % 2 ? 'chase' : 'scatter',
        g: G.map(function (g) { return { x: g.x, y: g.y, s: g.state, fr: g.fr }; }),
        eaten: ghostsEaten, beans: beansTotal, streak: streak, phaseT: phaseT, diff: diff(), elroy: elroy(), bonus: bonus ? bonus.type : -1, collected: collected.length, cs: cs
      };
    },
    grid: function () { return { rows: rows, grid: grid.map(function (r) { return r.join(''); }), beans: Array.prototype.slice.call(beans) }; },
    cheat: function (cmd, n) {
      if (cmd === 'leave') { // en yakın n çekirdek dışındakileri sil
        var list = [];
        for (var k = 0; k < beans.length; k++) if (beans[k]) list.push(k);
        list.sort(function (a, b) { return Math.hypot(a % COLS - P.x, Math.floor(a / COLS) - P.y) - Math.hypot(b % COLS - P.x, Math.floor(b / COLS) - P.y); });
        for (var j = n; j < list.length; j++) { beans[list[j]] = 0; beansLeft--; }
      }
    }
  };
  S.register(api);
})();
