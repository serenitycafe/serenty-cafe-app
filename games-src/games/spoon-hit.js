// Kaşık Hit — dönen lezzetlere gümüş kaşık sapla (özgün, bıçak atma türü).
// @sounds wood,plate,metal,glassHit,coin,error,woodHeavy,levelup,powerBig,scratch,tin,pluck,power,sparkle,beanPick,coinWin,levelChime
// @bg sky-peach, sky-night
// @fx star6, star4, circle5, light1
(function () {
  'use strict';
  var C = S.C;
  var TAU = Math.PI * 2, D2R = Math.PI / 180, PI = Math.PI;
  var BOSS_K = 1.06, FLIGHT = 0.105, FAIL_DEG = 5, NEAR_DEG = 9, BEAN_DEG = 10, BLEND = 0.45, ZONE_K = 0.8;

  // ---------- yardımcılar ----------
  function mulberry(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function smooth(k) { k = k < 0 ? 0 : k > 1 ? 1 : k; return k * k * (3 - 2 * k); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function angDiff(a, b) { var d = (a - b) % TAU; if (d < 0) d += TAU; return d > PI ? TAU - d : d; }
  function mk(w, h, dpr) {
    var d = dpr || S.dpr || 1, cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.ceil(w * d)); cv.height = Math.max(1, Math.ceil(h * d));
    var g = cv.getContext('2d'); g.scale(d, d);
    return { cv: cv, g: g, w: w, h: h };
  }
  function circ(c, r) { c.beginPath(); c.arc(0, 0, r, 0, TAU); }
  function leafPath(c, len, wid) {
    c.beginPath(); c.moveTo(0, 0);
    c.quadraticCurveTo(len * 0.45, -wid, len, 0);
    c.quadraticCurveTo(len * 0.45, wid, 0, 0);
    c.closePath();
  }
  function play(list) {
    if (!list) return;
    for (var i = 0; i < list.length; i++) S.sfx(list[i][0], { rate: (list[i][1] || 1) * S.rand(0.96, 1.04), vol: list[i][2] == null ? 0.7 : list[i][2] });
  }

  // ---------- dönüş programları (derece/sn, döngülü, smoothstep geçişli) ----------
  function capv(v) { return clamp(v, -300, 300); }
  function prog(segs) { var tot = 0; for (var i = 0; i < segs.length; i++) tot += segs[i].d; return { segs: segs, total: tot }; }
  function steady(v) { v = capv(v); return prog([{ d: 1, a: v, b: v }]); }
  function flip(v, hold, turn) {
    v = capv(v); hold /= 1000; turn /= 1000;
    return prog([{ d: hold, a: v, b: v }, { d: turn, a: v, b: -v }, { d: hold, a: -v, b: -v }, { d: turn, a: -v, b: v }]);
  }
  function wave(a, b, T) { a = capv(a); b = capv(b); T /= 1000; return prog([{ d: T, a: a, b: b }, { d: T, a: b, b: a }]); }
  function stopgo(v, go, stop, ramp, rev) {
    v = capv(v); go /= 1000; stop /= 1000; ramp /= 1000;
    var v2 = rev ? -v : v;
    var s = [{ d: go, a: v, b: v }, { d: ramp, a: v, b: 0 }, { d: stop, a: 0, b: 0 }, { d: ramp, a: 0, b: v2 }];
    if (rev) s = s.concat([{ d: go, a: -v, b: -v }, { d: ramp, a: -v, b: 0 }, { d: stop, a: 0, b: 0 }, { d: ramp, a: 0, b: v }]);
    return prog(s);
  }
  function pvel(p, t) {
    var tt = t % p.total;
    for (var i = 0; i < p.segs.length; i++) {
      var s = p.segs[i];
      if (tt < s.d || i === p.segs.length - 1) return s.a + (s.b - s.a) * smooth(tt / s.d);
      tt -= s.d;
    }
    return 0;
  }

  // ---------- temalar ----------
  function drawBeanShape(g, hl, hw, gold) {
    var gr = g.createLinearGradient(0, -hw, 0, hw);
    if (gold) { gr.addColorStop(0, '#FBEBC0'); gr.addColorStop(0.5, '#D9B977'); gr.addColorStop(1, '#8D6A2C'); }
    else { gr.addColorStop(0, '#9A6239'); gr.addColorStop(0.55, '#6B3F20'); gr.addColorStop(1, '#3A200F'); }
    g.beginPath(); g.ellipse(0, 0, hl, hw, 0, 0, TAU); g.fillStyle = gr; g.fill();
    g.lineWidth = Math.max(0.8, hw * 0.12); g.strokeStyle = gold ? 'rgba(110,80,25,0.6)' : 'rgba(20,8,2,0.45)'; g.stroke();
    g.beginPath(); g.moveTo(-hl * 0.8, 0); g.bezierCurveTo(-hl * 0.3, -hw * 0.6, hl * 0.3, hw * 0.6, hl * 0.8, 0);
    g.strokeStyle = gold ? '#7A5A22' : '#24110A'; g.lineWidth = hw * 0.24; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.ellipse(-hl * 0.25, -hw * 0.52, hl * 0.42, hw * 0.16, -0.12, 0, TAU);
    g.fillStyle = gold ? 'rgba(255,255,240,0.7)' : 'rgba(255,225,190,0.28)'; g.fill();
  }
  function laurelSprig(c, rad, col, sz) {
    for (var side = -1; side <= 1; side += 2) {
      c.save(); c.scale(side, 1);
      c.strokeStyle = col; c.fillStyle = col; c.lineWidth = Math.max(1, sz * 0.13); c.lineCap = 'round';
      c.beginPath(); c.arc(0, 0, rad, PI * 0.6, PI * 1.3); c.stroke();
      for (var i = 0; i < 7; i++) {
        var a = PI * 0.64 + i * (PI * 0.62 / 6), x = Math.cos(a) * rad, y = Math.sin(a) * rad;
        var l = sz * (1 - i * 0.06);
        c.save(); c.translate(x, y); c.rotate(a + PI / 2 - 0.6); leafPath(c, l, l * 0.34); c.fill(); c.restore();
        c.save(); c.translate(x, y); c.rotate(a + PI / 2 + 0.55); leafPath(c, l * 0.9, l * 0.32); c.fill(); c.restore();
      }
      c.restore();
    }
  }
  function simitDraw(c, r, rnd, big) {
    var hole = r * (big ? 0.3 : 0.34);
    c.beginPath(); c.arc(0, 0, r, 0, TAU); c.arc(0, 0, hole, 0, TAU, true);
    var g = c.createRadialGradient(0, 0, hole, 0, 0, r);
    g.addColorStop(0, '#6E3410'); g.addColorStop(0.18, '#A85E26'); g.addColorStop(0.55, '#C98340'); g.addColorStop(0.85, '#A9622A'); g.addColorStop(1, '#7A3F17');
    c.fillStyle = g; c.fill();
    c.save(); c.beginPath(); c.arc(0, 0, r, 0, TAU); c.arc(0, 0, hole, 0, TAU, true); c.clip('evenodd');
    var n = big ? 30 : 24;
    for (var i = 0; i < n; i++) {
      var a = i / n * TAU;
      c.beginPath();
      c.moveTo(Math.cos(a) * hole * 0.95, Math.sin(a) * hole * 0.95);
      c.quadraticCurveTo(Math.cos(a + 0.28) * (hole + r) * 0.5, Math.sin(a + 0.28) * (hole + r) * 0.5, Math.cos(a + 0.42) * r * 1.02, Math.sin(a + 0.42) * r * 1.02);
      c.strokeStyle = 'rgba(80,34,8,0.42)'; c.lineWidth = r * 0.035; c.stroke();
      c.beginPath();
      c.moveTo(Math.cos(a + 0.07) * hole, Math.sin(a + 0.07) * hole);
      c.quadraticCurveTo(Math.cos(a + 0.34) * (hole + r) * 0.5, Math.sin(a + 0.34) * (hole + r) * 0.5, Math.cos(a + 0.5) * r, Math.sin(a + 0.5) * r);
      c.strokeStyle = 'rgba(255,205,140,0.22)'; c.lineWidth = r * 0.025; c.stroke();
    }
    // şerbet parlaklığı
    var gl = c.createRadialGradient(-r * 0.35, -r * 0.45, 0, -r * 0.35, -r * 0.45, r * 0.9);
    gl.addColorStop(0, 'rgba(255,230,180,0.28)'); gl.addColorStop(1, 'rgba(255,230,180,0)');
    c.fillStyle = gl; c.fillRect(-r, -r, 2 * r, 2 * r);
    var seeds = big ? 230 : 170, ss = r * (big ? 0.026 : 0.024);
    for (var k = 0; k < seeds; k++) {
      var sa = rnd() * TAU, sr = hole * 1.12 + rnd() * (r * 0.92 - hole * 1.12);
      c.save(); c.translate(Math.cos(sa) * sr, Math.sin(sa) * sr); c.rotate(rnd() * PI);
      c.beginPath(); c.ellipse(0.6, 0.8, ss, ss * 0.5, 0, 0, TAU); c.fillStyle = 'rgba(90,45,15,0.35)'; c.fill();
      c.beginPath(); c.ellipse(0, 0, ss, ss * 0.5, 0, 0, TAU); c.fillStyle = rnd() < 0.8 ? '#F6E7C4' : '#E8CF98'; c.fill();
      c.restore();
    }
    c.restore();
    c.beginPath(); c.arc(0, 0, hole, 0, TAU); c.strokeStyle = 'rgba(60,25,5,0.55)'; c.lineWidth = 2; c.stroke();
    c.beginPath(); c.arc(0, 0, r - 1, 0, TAU); c.strokeStyle = 'rgba(70,30,8,0.5)'; c.lineWidth = 2; c.stroke();
  }

  var THEMES = {
    coaster: {
      name: 'Ahşap Altlık', cols: ['#C99A63', '#8A5A32', '#E6C08F'], shape: 'rect',
      hit: [['wood', 1, 0.75]], brk: [['woodHeavy', 1, 0.8], ['wood', 0.8, 0.5]],
      draw: function (c, r, rnd) {
        circ(c, r);
        var g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.1, 0, 0, r);
        g.addColorStop(0, '#DCAE73'); g.addColorStop(0.7, '#B27C47'); g.addColorStop(1, '#7D4F2A');
        c.fillStyle = g; c.fill();
        c.save(); circ(c, r * 0.985); c.clip();
        for (var i = 1; i <= 12; i++) {
          var rr = r * i / 12.4, ph = rnd() * 6;
          c.beginPath();
          for (var k = 0; k <= 60; k++) {
            var a = k / 60 * TAU, j = rr * (1 + 0.02 * Math.sin(a * 3 + ph) + 0.012 * Math.sin(a * 7 + ph * 2));
            if (k) c.lineTo(Math.cos(a) * j, Math.sin(a) * j); else c.moveTo(Math.cos(a) * j, Math.sin(a) * j);
          }
          c.strokeStyle = 'rgba(92,52,22,' + (0.12 + 0.12 * rnd()).toFixed(2) + ')'; c.lineWidth = 0.8 + rnd() * 1.6; c.stroke();
        }
        for (var q = 0; q < 50; q++) { c.fillStyle = 'rgba(70,40,15,0.12)'; c.fillRect((rnd() - 0.5) * 1.8 * r, (rnd() - 0.5) * 1.8 * r, 1 + rnd() * 6, 1); }
        c.restore();
        c.lineWidth = r * 0.06; c.strokeStyle = 'rgba(70,38,16,0.55)'; circ(c, r * 0.97); c.stroke();
        c.lineWidth = 1.5; c.strokeStyle = 'rgba(255,226,180,0.35)'; circ(c, r * 0.9); c.stroke();
        c.lineWidth = 1.2; c.strokeStyle = 'rgba(80,44,18,0.32)'; circ(c, r * 0.6); c.stroke();
        laurelSprig(c, r * 0.43, 'rgba(80,44,18,0.36)', r * 0.13);
        c.font = S.font(Math.round(r * 0.42), 800, true); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = 'rgba(255,225,180,0.25)'; c.fillText('S', 1, r * 0.03 + 1);
        c.fillStyle = 'rgba(80,44,18,0.45)'; c.fillText('S', 0, r * 0.03);
      }
    },
    orange: {
      name: 'Portakal Dilimi', cols: ['#F7931E', '#FFC56B', '#FFF1D6'], shape: 'circle',
      hit: [['pluck', 0.7, 0.55], ['wood', 1.5, 0.35]], brk: [['woodHeavy', 1.3, 0.6], ['pluck', 0.55, 0.6]],
      draw: function (c, r, rnd) {
        circ(c, r);
        var g = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.3, 0, 0, r);
        g.addColorStop(0, '#FFAE45'); g.addColorStop(0.8, '#F08A1C'); g.addColorStop(1, '#C95F12');
        c.fillStyle = g; c.fill();
        for (var d = 0; d < 90; d++) { var da = rnd() * TAU, dr = r * (0.92 + rnd() * 0.07); c.fillStyle = 'rgba(160,70,0,0.25)'; c.beginPath(); c.arc(Math.cos(da) * dr, Math.sin(da) * dr, 0.8, 0, TAU); c.fill(); }
        circ(c, r * 0.9); c.fillStyle = '#FFF4DF'; c.fill();
        var n = 11, gap = 0.04;
        for (var i = 0; i < n; i++) {
          var a0 = i / n * TAU + gap, a1 = (i + 1) / n * TAU - gap, m = (a0 + a1) / 2;
          c.beginPath();
          c.moveTo(Math.cos(m) * r * 0.09, Math.sin(m) * r * 0.09);
          c.lineTo(Math.cos(a0) * r * 0.82, Math.sin(a0) * r * 0.82);
          c.arc(0, 0, r * 0.84, a0 + 0.02, a1 - 0.02);
          c.lineTo(Math.cos(a1) * r * 0.82, Math.sin(a1) * r * 0.82);
          c.closePath();
          var sg = c.createRadialGradient(0, 0, r * 0.08, 0, 0, r * 0.85);
          sg.addColorStop(0, '#FFD98A'); sg.addColorStop(0.6, '#FFAA3A'); sg.addColorStop(1, '#F58A16');
          c.fillStyle = sg; c.fill();
          for (var v = 0; v < 7; v++) {
            var va = a0 + 0.06 + rnd() * (a1 - a0 - 0.12), vr = r * (0.22 + rnd() * 0.55);
            c.save(); c.translate(Math.cos(va) * vr, Math.sin(va) * vr); c.rotate(va);
            leafPath(c, r * 0.13, r * 0.022); c.fillStyle = 'rgba(255,240,200,0.45)'; c.fill(); c.restore();
          }
        }
        circ(c, r * 0.07); c.fillStyle = '#FFF6E6'; c.fill();
        c.beginPath(); c.ellipse(-r * 0.32, -r * 0.4, r * 0.38, r * 0.16, -0.6, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.13)'; c.fill();
      }
    },
    cookie: {
      name: 'Kurabiye', cols: ['#D7A86E', '#4A2C1A', '#F0D3A0'], shape: 'rect',
      hit: [['wood', 1.25, 0.6], ['scratch', 1.4, 0.25]], brk: [['woodHeavy', 1.2, 0.75]],
      draw: function (c, r, rnd) {
        c.beginPath();
        for (var k = 0; k <= 44; k++) {
          var a = k / 44 * TAU, j = r * (0.965 + rnd() * 0.035);
          if (k) c.lineTo(Math.cos(a) * j, Math.sin(a) * j); else c.moveTo(Math.cos(a) * j, Math.sin(a) * j);
        }
        c.closePath();
        var g = c.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.1, 0, 0, r);
        g.addColorStop(0, '#EBC48C'); g.addColorStop(0.7, '#D29E5E'); g.addColorStop(1, '#A8692F');
        c.fillStyle = g; c.fill();
        c.lineWidth = r * 0.04; c.strokeStyle = 'rgba(120,70,25,0.5)'; c.stroke();
        for (var s = 0; s < 120; s++) { var sa = rnd() * TAU, sr = rnd() * r * 0.9; c.fillStyle = rnd() < 0.5 ? 'rgba(120,70,30,0.25)' : 'rgba(255,240,210,0.35)'; c.fillRect(Math.cos(sa) * sr, Math.sin(sa) * sr, 1.4, 1.4); }
        for (var q = 0; q < 6; q++) {
          var qa = rnd() * TAU, qr = r * (0.3 + rnd() * 0.5), x = Math.cos(qa) * qr, y = Math.sin(qa) * qr;
          c.beginPath(); c.moveTo(x, y);
          for (var z = 0; z < 3; z++) { x += (rnd() - 0.5) * r * 0.18; y += (rnd() - 0.5) * r * 0.18; c.lineTo(x, y); }
          c.strokeStyle = 'rgba(110,60,20,0.3)'; c.lineWidth = 1.2; c.stroke();
        }
        var chips = [];
        for (var t = 0; t < 40 && chips.length < 12; t++) {
          var ca = rnd() * TAU, cr = Math.sqrt(rnd()) * r * 0.74, cx2 = Math.cos(ca) * cr, cy2 = Math.sin(ca) * cr, cs = r * (0.07 + rnd() * 0.05), ok = true;
          for (var u = 0; u < chips.length; u++) if (Math.hypot(chips[u][0] - cx2, chips[u][1] - cy2) < chips[u][2] + cs + r * 0.05) ok = false;
          if (!ok) continue;
          chips.push([cx2, cy2, cs]);
          c.beginPath();
          for (var p = 0; p < 8; p++) { var pa = p / 8 * TAU, pr = cs * (0.75 + rnd() * 0.35); if (p) c.lineTo(cx2 + Math.cos(pa) * pr, cy2 + Math.sin(pa) * pr); else c.moveTo(cx2 + Math.cos(pa) * pr, cy2 + Math.sin(pa) * pr); }
          c.closePath(); c.fillStyle = '#4A2A17'; c.fill();
          c.beginPath(); c.arc(cx2 - cs * 0.25, cy2 - cs * 0.3, cs * 0.3, 0, TAU); c.fillStyle = 'rgba(160,110,80,0.45)'; c.fill();
        }
      }
    },
    beans: {
      name: 'Kahve Çekirdeği', cols: ['#5A3420', '#7A4A2A', '#2A180E'], shape: 'leaf',
      hit: [['wood', 0.9, 0.7], ['tin', 1.4, 0.15]], brk: [['woodHeavy', 0.95, 0.8]],
      draw: function (c, r, rnd) {
        circ(c, r);
        var g = c.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
        g.addColorStop(0, '#3A2416'); g.addColorStop(1, '#22130A'); c.fillStyle = g; c.fill();
        c.lineWidth = r * 0.06; c.strokeStyle = '#170C06'; circ(c, r * 0.97); c.stroke();
        c.lineWidth = 1.2; c.strokeStyle = 'rgba(255,220,170,0.16)'; circ(c, r * 0.92); c.stroke();
        var hl = r * 0.085, hw = r * 0.058;
        var rings = [[0, 1], [0.27, 7], [0.52, 13], [0.76, 19]];
        for (var i = 0; i < rings.length; i++) {
          var off = rnd() * TAU;
          for (var k = 0; k < rings[i][1]; k++) {
            var a = off + k / rings[i][1] * TAU, rr = r * rings[i][0];
            c.save(); c.translate(Math.cos(a) * rr, Math.sin(a) * rr); c.rotate(a + PI / 2 + (rnd() - 0.5) * 0.9);
            drawBeanShape(c, hl, hw, false); c.restore();
          }
        }
      }
    },
    latte: {
      name: 'Latte Fincanı', cols: ['#FFFFFF', '#F4E6CF', '#B07A48'], shape: 'rect',
      hit: [['plate', 1, 0.65]], brk: [['glassHit', 0.8, 0.7], ['plate', 0.7, 0.6]],
      draw: function (c, r) {
        circ(c, r);
        var g = c.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
        g.addColorStop(0, '#FFFFFF'); g.addColorStop(0.85, '#F1EBDF'); g.addColorStop(1, '#D8CFBF');
        c.fillStyle = g; c.fill();
        c.lineWidth = 1; c.strokeStyle = 'rgba(120,100,70,0.35)'; circ(c, r - 0.5); c.stroke();
        c.lineWidth = r * 0.035; c.strokeStyle = 'rgba(0,0,0,0.07)'; circ(c, r * 0.84); c.stroke();
        circ(c, r * 0.8);
        var cg = c.createRadialGradient(-r * 0.1, -r * 0.12, 0, 0, 0, r * 0.8);
        cg.addColorStop(0, '#CB9562'); cg.addColorStop(0.65, '#A16A3C'); cg.addColorStop(1, '#6E4224');
        c.fillStyle = cg; c.fill();
        c.save(); circ(c, r * 0.8); c.clip();
        var milk = '#F6EAD6', cof = '#A06A3B';
        // rozet: alttan üste daralan süt hilalleri + ortadan çekilen çizgi
        c.save(); c.translate(0, r * 0.06);
        for (var k = 0; k < 8; k++) {
          var y = r * 0.4 - k * r * 0.115, w = r * 0.5 * (1 - k * 0.095), hh = r * 0.13 * (1 - k * 0.05);
          c.beginPath(); c.ellipse(0, y, w, hh, 0, 0, TAU); c.fillStyle = milk; c.fill();
          c.beginPath(); c.ellipse(0, y - hh * 0.42, w * 0.93, hh * 0.78, 0, 0, TAU); c.fillStyle = k === 7 ? milk : cof; c.fill();
        }
        c.beginPath(); c.moveTo(0, r * 0.56); c.quadraticCurveTo(r * 0.02, 0, 0, -r * 0.5);
        c.strokeStyle = milk; c.lineWidth = r * 0.028; c.lineCap = 'round'; c.stroke();
        c.beginPath(); c.moveTo(0, -r * 0.62);
        c.bezierCurveTo(r * 0.12, -r * 0.55, r * 0.09, -r * 0.44, 0, -r * 0.42);
        c.bezierCurveTo(-r * 0.09, -r * 0.44, -r * 0.12, -r * 0.55, 0, -r * 0.62);
        c.fillStyle = milk; c.fill();
        c.restore();
        c.restore();
        c.lineWidth = 2; c.strokeStyle = 'rgba(70,40,20,0.35)'; circ(c, r * 0.8); c.stroke();
        c.beginPath(); c.arc(0, 0, r * 0.92, PI * 1.05, PI * 1.45); c.strokeStyle = 'rgba(255,255,255,0.95)'; c.lineWidth = r * 0.04; c.lineCap = 'round'; c.stroke();
      }
    },
    cheese: {
      name: 'Tekerlek Peynir', cols: ['#F3CF5C', '#FFE48F', '#D9A63A'], shape: 'rect',
      hit: [['wood', 1.35, 0.55], ['pluck', 0.9, 0.3]], brk: [['woodHeavy', 1.25, 0.7]],
      draw: function (c, r, rnd) {
        circ(c, r);
        var g = c.createRadialGradient(0, 0, r * 0.8, 0, 0, r);
        g.addColorStop(0, '#E2A933'); g.addColorStop(1, '#B07617'); c.fillStyle = g; c.fill();
        circ(c, r * 0.88);
        var f = c.createRadialGradient(-r * 0.25, -r * 0.3, r * 0.1, 0, 0, r * 0.9);
        f.addColorStop(0, '#FFE9A0'); f.addColorStop(1, '#F1C04B'); c.fillStyle = f; c.fill();
        c.setLineDash([3, 4]); c.lineWidth = 1.2; c.strokeStyle = 'rgba(140,90,10,0.35)'; circ(c, r * 0.94); c.stroke(); c.setLineDash([]);
        var holes = [];
        for (var t = 0; t < 60 && holes.length < 11; t++) {
          var hs = r * (0.04 + rnd() * 0.08), ha = rnd() * TAU, hr = Math.sqrt(rnd()) * (r * 0.8 - hs), x = Math.cos(ha) * hr, y = Math.sin(ha) * hr, ok = true;
          for (var u = 0; u < holes.length; u++) if (Math.hypot(holes[u][0] - x, holes[u][1] - y) < holes[u][2] + hs + 4) ok = false;
          if (!ok) continue;
          holes.push([x, y, hs]);
          c.beginPath(); c.arc(x, y, hs, 0, TAU); c.fillStyle = '#E3AC3A'; c.fill();
          c.beginPath(); c.arc(x, y, hs, PI * 0.9, PI * 1.9); c.strokeStyle = 'rgba(150,95,10,0.55)'; c.lineWidth = 2; c.stroke();
          c.beginPath(); c.arc(x, y, hs * 0.9, PI * 0.05, PI * 0.8); c.strokeStyle = 'rgba(255,246,205,0.8)'; c.lineWidth = 1.3; c.stroke();
        }
        c.beginPath(); c.ellipse(-r * 0.3, -r * 0.42, r * 0.32, r * 0.12, -0.5, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.16)'; c.fill();
      }
    },
    simit: {
      name: 'Simit', cols: ['#B86B2C', '#F3E3C0', '#8A4A1C'], shape: 'rect',
      hit: [['wood', 1.1, 0.65], ['scratch', 1.3, 0.2]], brk: [['woodHeavy', 1.1, 0.75]],
      draw: function (c, r, rnd) { simitDraw(c, r, rnd, false); }
    },
    // ---- bosslar ----
    kunefe: {
      boss: true, name: 'Künefe Tepsisi', sub: 'Hatay\'ın şerbetli efsanesi', cols: ['#E09B3D', '#7FA64A', '#F0B860', '#B5652E'], shape: 'rect',
      hit: [['metal', 1, 0.5], ['wood', 1.3, 0.35]], brk: [['metal', 0.7, 0.7], ['woodHeavy', 1, 0.7]],
      draw: function (c, r, rnd) {
        circ(c, r);
        var g = c.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.2, 0, 0, r);
        g.addColorStop(0, '#E09155'); g.addColorStop(0.6, '#B8672F'); g.addColorStop(1, '#6A3313');
        c.fillStyle = g; c.fill();
        for (var h = 0; h < 110; h++) {
          var ha = rnd() * TAU, hr = r * (0.87 + rnd() * 0.11);
          c.beginPath(); c.arc(Math.cos(ha) * hr, Math.sin(ha) * hr, 1 + rnd() * 1.8, 0, TAU);
          c.fillStyle = rnd() < 0.5 ? 'rgba(255,205,160,0.28)' : 'rgba(70,25,5,0.22)'; c.fill();
        }
        c.lineWidth = 2.5; c.strokeStyle = '#5E2F12'; circ(c, r * 0.86); c.stroke();
        c.lineWidth = 1; c.strokeStyle = 'rgba(255,210,170,0.4)'; circ(c, r * 0.885); c.stroke();
        circ(c, r * 0.845);
        var k = c.createRadialGradient(0, 0, r * 0.2, 0, 0, r * 0.85);
        k.addColorStop(0, '#E9A443'); k.addColorStop(0.8, '#D2802A'); k.addColorStop(1, '#9E5418');
        c.fillStyle = k; c.fill();
        c.save(); circ(c, r * 0.84); c.clip();
        var cols = ['#F2B452', '#E49A38', '#C9701F', '#F7C86A', '#B85F17'];
        c.lineCap = 'round';
        for (var s = 0; s < 520; s++) {
          var sa = rnd() * TAU, sr = Math.sqrt(rnd()) * r * 0.84, x = Math.cos(sa) * sr, y = Math.sin(sa) * sr, ang = rnd() * TAU, len = r * (0.05 + rnd() * 0.08);
          c.beginPath(); c.moveTo(x, y);
          c.quadraticCurveTo(x + Math.cos(ang + 0.6) * len * 0.6, y + Math.sin(ang + 0.6) * len * 0.6, x + Math.cos(ang) * len, y + Math.sin(ang) * len);
          c.strokeStyle = cols[(rnd() * cols.length) | 0]; c.lineWidth = 0.9 + rnd() * 0.9; c.stroke();
        }
        var gl = c.createRadialGradient(-r * 0.3, -r * 0.35, 0, -r * 0.3, -r * 0.35, r * 0.7);
        gl.addColorStop(0, 'rgba(255,240,200,0.32)'); gl.addColorStop(1, 'rgba(255,240,200,0)');
        c.fillStyle = gl; c.fillRect(-r, -r, 2 * r, 2 * r);
        c.restore();
        var pc = ['#86B04A', '#6F9A3A', '#A8C66A', '#5C8530'];
        for (var p = 0; p < 140; p++) {
          var pa = rnd() * TAU, pr = Math.pow(rnd(), 1.4) * r * 0.32, ps = 1 + rnd() * r * 0.025;
          c.fillStyle = pc[(rnd() * pc.length) | 0];
          c.beginPath(); c.ellipse(Math.cos(pa) * pr, Math.sin(pa) * pr, ps, ps * 0.7, rnd() * 3, 0, TAU); c.fill();
        }
      }
    },
    laurel: {
      boss: true, name: 'Defne Çelengi', sub: 'Defne\'nin yaprakları seni bekliyor', cols: ['#4E8A3F', '#2D5925', '#78936A', '#C5A46D'], shape: 'leaf',
      hit: [['wood', 1.3, 0.55], ['pluck', 1.2, 0.35]], brk: [['woodHeavy', 1.2, 0.7], ['coin', 0.8, 0.3]],
      draw: function (c, r, rnd) {
        circ(c, r);
        var g = c.createRadialGradient(0, 0, r * 0.2, 0, 0, r);
        g.addColorStop(0, '#2A5A33'); g.addColorStop(1, '#14321D'); c.fillStyle = g; c.fill();
        c.lineWidth = r * 0.04; c.strokeStyle = '#C5A46D'; circ(c, r * 0.97); c.stroke();
        c.lineWidth = 1; c.strokeStyle = 'rgba(227,203,154,0.5)'; circ(c, r * 0.9); c.stroke();
        var cols = ['#4E8A3F', '#5F9A4C', '#3F7A35', '#78936A', '#6B9A55'];
        var n = 30;
        for (var row = 0; row < 2; row++) {
          for (var i = 0; i < n; i++) {
            var a = (i + row * 0.5) / n * TAU, rr = r * (row ? 0.74 : 0.56), tilt = row ? -0.55 : 0.55, len = r * (0.24 + rnd() * 0.05);
            c.save(); c.translate(Math.cos(a) * rr, Math.sin(a) * rr); c.rotate(a + PI / 2 + tilt);
            leafPath(c, len, len * 0.3); c.fillStyle = cols[(rnd() * cols.length) | 0]; c.fill();
            c.lineWidth = 0.8; c.strokeStyle = 'rgba(20,45,25,0.5)'; c.stroke();
            c.beginPath(); c.moveTo(len * 0.08, 0); c.lineTo(len * 0.9, 0); c.strokeStyle = 'rgba(230,240,210,0.4)'; c.stroke();
            c.restore();
          }
        }
        for (var b = 0; b < 10; b++) {
          var ba = b / 10 * TAU + 0.15, br = r * 0.65;
          c.beginPath(); c.arc(Math.cos(ba) * br, Math.sin(ba) * br, r * 0.035, 0, TAU); c.fillStyle = '#2B2440'; c.fill();
          c.beginPath(); c.arc(Math.cos(ba) * br - 1, Math.sin(ba) * br - 1, r * 0.012, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill();
        }
        circ(c, r * 0.32);
        var m = c.createRadialGradient(-r * 0.1, -r * 0.1, 0, 0, 0, r * 0.32);
        m.addColorStop(0, '#F3DFAF'); m.addColorStop(0.7, '#D2B276'); m.addColorStop(1, '#A68446'); c.fillStyle = m; c.fill();
        c.lineWidth = 1.5; c.strokeStyle = 'rgba(110,80,30,0.6)'; c.stroke();
        c.font = S.font(Math.round(r * 0.34), 800, true); c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillStyle = '#193B24'; c.fillText('S', 0, r * 0.02);
      }
    },
    bigsimit: {
      boss: true, name: 'Dev Simit', sub: 'Susamlı, çıtır ve kocaman', cols: ['#B86B2C', '#F3E3C0', '#8A4A1C', '#C98340'], shape: 'rect',
      hit: [['wood', 1, 0.7], ['scratch', 1.2, 0.2]], brk: [['woodHeavy', 0.9, 0.85], ['wood', 0.7, 0.5]],
      draw: function (c, r, rnd) { simitDraw(c, r, rnd, true); }
    },
    goldcup: {
      boss: true, name: 'Altın Fincan', sub: 'Keyfin en huzurlu hali.', cols: ['#E3CB9A', '#C5A46D', '#FFF3D1', '#3B2416'], shape: 'circle',
      hit: [['metal', 1.15, 0.5], ['coin', 1.3, 0.18]], brk: [['metal', 0.75, 0.7], ['glassHit', 0.9, 0.5], ['coin', 1, 0.4]],
      draw: function (c, r, rnd) {
        circ(c, r);
        var g = c.createLinearGradient(-r, -r, r, r);
        g.addColorStop(0, '#F8E3A8'); g.addColorStop(0.45, '#D2B171'); g.addColorStop(0.7, '#A98436'); g.addColorStop(1, '#F1D795');
        c.fillStyle = g; c.fill();
        for (var i = 0; i < 24; i++) {
          var a = i / 24 * TAU, rr = r * 0.905;
          c.save(); c.translate(Math.cos(a) * rr, Math.sin(a) * rr); c.rotate(a);
          c.beginPath(); c.moveTo(-r * 0.045, 0); c.lineTo(0, -r * 0.022); c.lineTo(r * 0.045, 0); c.lineTo(0, r * 0.022); c.closePath();
          c.fillStyle = 'rgba(255,248,220,0.75)'; c.fill(); c.restore();
          var b = a + PI / 24;
          c.beginPath(); c.arc(Math.cos(b) * rr, Math.sin(b) * rr, r * 0.012, 0, TAU); c.fillStyle = 'rgba(110,80,25,0.6)'; c.fill();
        }
        c.lineWidth = 1.5; c.strokeStyle = 'rgba(110,80,25,0.55)'; circ(c, r - 0.8); c.stroke();
        c.lineWidth = r * 0.025; c.strokeStyle = '#6D521F'; circ(c, r * 0.82); c.stroke();
        circ(c, r * 0.8);
        var k = c.createRadialGradient(0, 0, 0, 0, 0, r * 0.8);
        k.addColorStop(0, '#4A2D1A'); k.addColorStop(1, '#1E1109'); c.fillStyle = k; c.fill();
        // Türk kahvesi köpüğü
        var fg = c.createRadialGradient(r * 0.04, r * 0.02, 0, 0, 0, r * 0.74);
        fg.addColorStop(0, 'rgba(176,128,84,0.95)'); fg.addColorStop(0.55, 'rgba(150,102,62,0.85)'); fg.addColorStop(0.85, 'rgba(100,62,34,0.5)'); fg.addColorStop(1, 'rgba(60,35,18,0)');
        circ(c, r * 0.78); c.fillStyle = fg; c.fill();
        for (var f = 0; f < 520; f++) {
          var fa = rnd() * TAU, fr = Math.pow(rnd(), 0.7) * r * 0.66, fs = 0.5 + rnd() * 1.6;
          c.fillStyle = rnd() < 0.55 ? 'rgba(220,180,135,0.55)' : 'rgba(70,40,20,0.45)';
          c.beginPath(); c.arc(Math.cos(fa) * fr, Math.sin(fa) * fr, fs, 0, TAU); c.fill();
        }
        for (var bb = 0; bb < 26; bb++) {
          var ba2 = rnd() * TAU, br2 = Math.sqrt(rnd()) * r * 0.6, bs2 = 1.5 + rnd() * r * 0.035;
          c.beginPath(); c.arc(Math.cos(ba2) * br2, Math.sin(ba2) * br2, bs2, 0, TAU);
          c.strokeStyle = 'rgba(235,205,165,0.5)'; c.lineWidth = 0.9; c.stroke();
          c.beginPath(); c.arc(Math.cos(ba2) * br2 - bs2 * 0.3, Math.sin(ba2) * br2 - bs2 * 0.3, bs2 * 0.3, 0, TAU); c.fillStyle = 'rgba(255,240,215,0.5)'; c.fill();
        }
        c.beginPath(); c.ellipse(-r * 0.25, -r * 0.3, r * 0.28, r * 0.1, -0.6, 0, TAU); c.fillStyle = 'rgba(255,240,220,0.12)'; c.fill();
        c.beginPath(); c.arc(0, 0, r * 0.94, PI * 1.05, PI * 1.5); c.strokeStyle = 'rgba(255,255,240,0.85)'; c.lineWidth = r * 0.035; c.lineCap = 'round'; c.stroke();
      }
    }
  };
  var NORMAL_ORDER = ['coaster', 'orange', 'cookie', 'beans', 'latte', 'cheese', 'simit'];
  var BOSS_ORDER = ['kunefe', 'laurel', 'bigsimit', 'goldcup'];

  // ---------- aşamalar ----------
  // ---------- zorluk eğrisi ----------
  // Normal aşamalar: d = 0..1 (aşama 3 → 33 arası doğrusal), hepsi üst sınırlı.
  //   tepe hız      : 1-3 sabit 100/115/125, sonra 130 + 120·d   (en fazla 250°/sn)
  //   fırlatma      : 6 (1-3) · 7 (4-7) · 8 (8-11) · 9 (12-15) · 10 (16+)
  //   hazır kaşık   : 0 (1-2) · 1 (3) · 2 (4-8) · 3 (9-15) · 4 (16+)
  //   yön değişimi  : flip bekleme 1800 → 1000 ms, dönüş 440 → 320 ms
  //   değişken hız  : wave yarım periyodu 1300-1500 → 800-1000 ms, stopgo 15. aşamadan sonra yön de değiştirir
  // Boss (her 5. aşama, k = n/5): can = min(12, 8+k), hazır = min(3, 1+⌊k/2⌋), 3 faz: tepe hızın %75 / %90 / %100'ü.
  var EARLY = {
    1: { progs: [steady(100)], throws: 6, pre: [], beans: [{ a: 200 }] },
    2: { progs: [steady(-115)], throws: 6, pre: [], beans: [{ a: 90 }, { a: 270 }] },
    3: { progs: [steady(125)], throws: 6, pre: [250], beans: [{ a: 70 }] }
  };
  function diffOf(n) { return clamp((n - 3) / 30, 0, 1); }
  function peakOf(n) { return Math.min(250, 130 + 120 * diffOf(n)); }
  function throwsOf(n) { return n <= 3 ? 6 : n <= 7 ? 7 : n <= 11 ? 8 : n <= 15 ? 9 : 10; }
  function preOf(n) { return n <= 2 ? 0 : n === 3 ? 1 : n <= 8 ? 2 : n <= 15 ? 3 : 4; }
  function genStage(n, boss) {
    var r = mulberry(n * 9973 + 17);
    var d = diffOf(n), peak = peakOf(n);
    function ri(a, b) { return Math.round(a + (b - a) * r()); }
    function mkProg(kind, v) {
      var sg = r() < 0.5 ? -1 : 1; v *= sg;
      if (kind === 'steady') return steady(v);
      if (kind === 'wave') return wave(v * 0.3, v, ri(1500, 1300) - 500 * d);
      if (kind === 'flip') return flip(v * 0.92, 1800 - 800 * d + ri(-100, 100), 440 - 120 * d);
      return stopgo(v, 1150 - 450 * d, 420 - 120 * d, 280 - 60 * d, n >= 15 || r() < 0.3);
    }
    // aşama 4 dalga ile değişken hızı tanıtır; sonrası dönüşümlü, rastgele kaydırmalı
    var kinds = ['wave', 'flip', 'stopgo', 'wave', 'flip', 'steady'];
    var s = {};
    if (boss) {
      var k = n / 5;
      s.throws = Math.min(12, 8 + k);
      var order = [['steady', 'flip', 'wave'], ['wave', 'flip', 'stopgo'], ['flip', 'wave', 'stopgo'], ['stopgo', 'flip', 'wave']][(k - 1) % 4];
      s.progs = [mkProg(order[0], peak * 0.75), mkProg(order[1], peak * 0.9), mkProg(order[2], peak)];
      var pn = Math.min(3, 1 + Math.floor(k / 2));
    } else {
      s.throws = throwsOf(n);
      var kind = n === 4 ? 'wave' : kinds[(n + Math.floor(r() * 3)) % kinds.length];
      s.progs = [mkProg(kind, kind === 'steady' ? Math.min(250, peak * 1.05) : peak)];
      pn = preOf(n);
    }
    s.pre = [];
    var off = r() * 360;
    for (var i = 0; i < pn; i++) s.pre.push(Math.round(off + i * 360 / pn + (r() - 0.5) * 20) % 360);
    s.beans = [];
    var nb = 1 + Math.floor(r() * 3);
    for (var t = 0; t < 40 && s.beans.length < nb; t++) {
      var a = Math.floor(r() * 360), ok = true;
      for (var j = 0; j < s.pre.length; j++) if (angDiff(a * D2R, s.pre[j] * D2R) < 22 * D2R) ok = false;
      for (var q = 0; q < s.beans.length; q++) if (angDiff(a * D2R, s.beans[q].a * D2R) < 28 * D2R) ok = false;
      if (ok) s.beans.push({ a: a, gold: r() < 0.22 ? 1 : 0 });
    }
    return s;
  }
  function getStage(n) {
    var boss = n % 5 === 0;
    var s = EARLY[n] || genStage(n, boss);
    var theme = boss ? BOSS_ORDER[(n / 5 - 1) % BOSS_ORDER.length] : NORMAL_ORDER[(n - 1 - Math.floor((n - 1) / 5)) % NORMAL_ORDER.length];
    return { n: n, boss: boss, theme: theme, progs: s.progs, throws: s.throws, pre: s.pre, beans: s.beans };
  }

  // ---------- durum ----------
  var W, H, top, bot, playH, R, cx, cy, Ls, EMB, SW, readyTipY, BS, bannerY;
  var spoonC, spoonSh, bgN, bgB, leafC, beanN, beanG, haloC, shadowC, glowC;
  var tcache = {};
  // paralaks gökyüzü: normal aşamalar şeftali bulutlar, boss aşamaları gece. Aşama ilerledikçe bulutlar yavaşça aşağı kayar (yükseliyormuş hissi).
  var skyN = null, skyB = null, skyY = 0, skyBox = { x: -14, y: -14, w: 1, h: 1 };
  function skyTarget() { return H * 0.13 * (1 - Math.exp(-(stageN - 1) / 6)); }
  function fitSize(text, size) {
    var c = S.ctx; c.save(); c.font = S.font(size, 800, true); var w = c.measureText(text).width; c.restore();
    var max = S.W * 0.82; return w > max ? Math.floor(size * max / w) : size;
  }
  var leaves = [];
  var stageN = 1, st = null, th = null, tr = 100, rot = 0, progT = 0, prg = null, phaseIdx = 0, blendT = 1, blendFrom = 0;
  var stuck = [], beans = [], flying = null, readyK = 0, buffered = 0, left = 0, hits = 0, lives = 3, beansTotal = 0, beansShown = 0, bossBeat = 0, collected = {};
  var phase = 'intro', phaseT = 0, introDur = 0.5, recoil = 0, recoilV = 0, hitFlash = 0, pulse = 0, scaleIn = 1, warn = 0, warnDir = 1, timeScale = 1, deadT = 0, overCalled = false, shattered = false;
  var streak = 0, bestStreak = 0, stageClock = 0, streakPop = 0;
  var spoonFx = [], wedges = [], beanFx = [], rings = [], banner = null, bossMix = 0, heartFx = [0, 0, 0], heartGain = -1, heartGainT = 0, failShake = 0;

  function layout() {
    W = S.W; H = S.H; top = S.hudH; bot = H - (S.insetBottom || 0);
    playH = bot - top;
    R = Math.min(0.255 * W, 0.135 * H);
    Ls = R * 0.98; EMB = Ls * 0.15;
    var RB = R * BOSS_K;
    cx = W / 2;
    cy = Math.max(top + playH * 0.38, top + 60 + RB + Ls - EMB);
    readyTipY = bot - Math.max(46, playH * 0.085) - Ls;
    if (readyTipY < cy + RB + 50) readyTipY = cy + RB + 50;
    BS = R * 0.19;
    bannerY = (cy + R + 30 + readyTipY) / 2;
    tcache = {};
    buildSpoon(); buildBg(); buildMisc();
  }

  function buildSpoon() {
    var L = Ls, bw = L * 0.215, pad = 3;
    SW = bw + pad * 2;
    var o = mk(SW, L + pad * 2), g = o.g;
    g.translate(SW / 2, pad);
    var grad = g.createLinearGradient(-bw / 2, 0, bw / 2, 0);
    grad.addColorStop(0, '#6F787E'); grad.addColorStop(0.3, '#DDE3E7'); grad.addColorStop(0.45, '#FFFFFF'); grad.addColorStop(0.65, '#B4BDC3'); grad.addColorStop(1, '#646D73');
    g.beginPath();
    g.moveTo(0, 0);
    g.bezierCurveTo(L * 0.035, 0, L * 0.056, L * 0.03, L * 0.053, L * 0.1);
    g.bezierCurveTo(L * 0.05, L * 0.22, L * 0.021, L * 0.45, L * 0.021, L * 0.66);
    g.lineTo(-L * 0.021, L * 0.66);
    g.bezierCurveTo(-L * 0.021, L * 0.45, -L * 0.05, L * 0.22, -L * 0.053, L * 0.1);
    g.bezierCurveTo(-L * 0.056, L * 0.03, -L * 0.035, 0, 0, 0);
    g.closePath();
    g.fillStyle = grad; g.fill();
    g.lineWidth = 0.8; g.strokeStyle = 'rgba(30,40,35,0.5)'; g.stroke();
    var by = L * 0.82, rx = bw / 2 - 0.5, ry = L * 0.175;
    g.beginPath(); g.ellipse(0, by, rx, ry, 0, 0, TAU); g.fillStyle = grad; g.fill(); g.stroke();
    var ig = g.createRadialGradient(-rx * 0.3, by - ry * 0.45, 1, 0, by, ry);
    ig.addColorStop(0, '#FFFFFF'); ig.addColorStop(0.45, '#C3CBD0'); ig.addColorStop(0.85, '#8D979D'); ig.addColorStop(1, '#BAC2C7');
    g.beginPath(); g.ellipse(0, by + ry * 0.04, rx * 0.78, ry * 0.84, 0, 0, TAU); g.fillStyle = ig; g.fill();
    g.beginPath(); g.ellipse(-rx * 0.38, by - ry * 0.1, rx * 0.14, ry * 0.5, 0.08, 0, TAU); g.fillStyle = 'rgba(255,255,255,0.75)'; g.fill();
    g.beginPath(); g.moveTo(-L * 0.006, L * 0.12); g.lineTo(-L * 0.004, L * 0.6); g.strokeStyle = 'rgba(255,255,255,0.7)'; g.lineWidth = 1; g.stroke();
    g.beginPath(); g.arc(0, L * 0.085, L * 0.018, 0, TAU); g.fillStyle = C.gold; g.fill();
    g.lineWidth = 0.6; g.strokeStyle = 'rgba(110,80,25,0.7)'; g.stroke();
    spoonC = o;
    var s = mk(SW, L + pad * 2);
    s.g.drawImage(o.cv, 0, 0, SW, L + pad * 2);
    s.g.globalCompositeOperation = 'source-in'; s.g.fillStyle = '#000'; s.g.fillRect(0, 0, SW, L + pad * 2);
    spoonSh = s;
  }
  // kaşığı merkezinden çiz; ang = 0 iken sap ucu yukarıda, kepçe aşağıda
  function drawSpoon(c, x, y, ang, alpha, shadow) {
    if (shadow) {
      c.globalAlpha = 0.28 * (alpha == null ? 1 : alpha);
      c.save(); c.translate(x + 3, y + 5); c.rotate(ang); c.drawImage(spoonSh.cv, -SW / 2, -spoonSh.h / 2, SW, spoonSh.h); c.restore();
    }
    c.globalAlpha = alpha == null ? 1 : alpha;
    c.save(); c.translate(x, y); c.rotate(ang); c.drawImage(spoonC.cv, -SW / 2, -spoonC.h / 2, SW, spoonC.h); c.restore();
    c.globalAlpha = 1;
  }

  function buildBg() {
    var big = Math.max(W, H);
    if (!skyN) {
      skyN = S.parallax('sky-peach', { fit: 'cover', align: 'bottom', scale: 1.15, factors: [0, 0.3, 0.6, 1], drift: [0, 2, 4, 7] });
      skyB = S.parallax('sky-night', { fit: 'cover', align: 'bottom', scale: 1.15, factors: [0, 0.2, 0.55, 1], drift: [0, 1, 3, 5] });
    }
    skyBox.w = W + 28; skyBox.h = H + 28;
    // normal kaplama (saydam): pastel gökyüzünü hafif koyulaştırır, hedefin çevresinde koyu hale ile gümüş kaşıklar öne çıkar
    bgN = mk(W, H, 1);
    var g = bgN.g;
    g.fillStyle = 'rgba(24,22,48,0.26)'; g.fillRect(0, 0, W, H);
    var rg = g.createRadialGradient(cx, cy, R * 0.6, cx, cy, R * 2.6);
    rg.addColorStop(0, 'rgba(18,20,40,0.42)'); rg.addColorStop(1, 'rgba(18,20,40,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    var lg = g.createLinearGradient(0, H * 0.55, 0, H);
    lg.addColorStop(0, 'rgba(14,18,34,0)'); lg.addColorStop(1, 'rgba(14,18,34,0.55)');
    g.fillStyle = lg; g.fillRect(0, H * 0.55, W, H * 0.45);
    var tg = g.createLinearGradient(0, 0, 0, top + 40);
    tg.addColorStop(0, 'rgba(14,18,34,0.35)'); tg.addColorStop(1, 'rgba(14,18,34,0)');
    g.fillStyle = tg; g.fillRect(0, 0, W, top + 40);
    var vg = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.3, W / 2, H * 0.45, big * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,10,26,0.5)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);

    // boss kaplaması (saydam): gece gökyüzü üstüne altın ışınlar + halkalar
    bgB = mk(W, H, 1);
    g = bgB.g;
    g.fillStyle = 'rgba(6,8,20,0.22)'; g.fillRect(0, 0, W, H);
    g.save(); g.translate(cx, cy);
    for (var k = 0; k < 28; k++) {
      g.rotate(TAU / 28);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(big, -big * 0.035); g.lineTo(big, big * 0.035); g.closePath();
      g.fillStyle = 'rgba(197,164,109,0.04)'; g.fill();
    }
    g.restore();
    rg = g.createRadialGradient(cx, cy, 0, cx, cy, big * 0.5);
    rg.addColorStop(0, 'rgba(197,164,109,0.26)'); rg.addColorStop(0.45, 'rgba(197,164,109,0.07)'); rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg; g.fillRect(0, 0, W, H);
    for (var q = 0; q < 3; q++) {
      g.beginPath(); g.arc(cx, cy, R * (2.05 + q * 0.55), 0, TAU);
      g.strokeStyle = 'rgba(197,164,109,' + (0.16 - q * 0.04) + ')'; g.lineWidth = 1; g.stroke();
    }
    vg = g.createRadialGradient(W / 2, H * 0.45, Math.min(W, H) * 0.25, W / 2, H * 0.45, big * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(2,4,12,0.7)');
    g.fillStyle = vg; g.fillRect(0, 0, W, H);
  }

  function buildMisc() {
    // defne yaprağı
    leafC = mk(30, 14);
    var g = leafC.g; g.translate(2, 7);
    leafPath(g, 26, 6);
    var lg = g.createLinearGradient(0, -6, 0, 6); lg.addColorStop(0, '#8FB08A'); lg.addColorStop(1, '#4E8A3F');
    g.fillStyle = lg; g.fill();
    g.beginPath(); g.moveTo(2, 0); g.lineTo(24, 0); g.strokeStyle = 'rgba(247,243,234,0.55)'; g.lineWidth = 0.8; g.stroke();
    // çekirdekler
    var hl = BS * 0.62, hw = hl * 0.68;
    beanN = mk(hl * 2 + 6, hw * 2 + 6); beanN.g.translate(hl + 3, hw + 3); drawBeanShape(beanN.g, hl, hw, false);
    beanG = mk(hl * 2 + 6, hw * 2 + 6); beanG.g.translate(hl + 3, hw + 3); drawBeanShape(beanG.g, hl, hw, true);
    var hr = BS * 1.25;
    haloC = mk(hr * 2, hr * 2);
    var hg = haloC.g.createRadialGradient(hr, hr, 0, hr, hr, hr);
    hg.addColorStop(0, 'rgba(255,236,190,0.75)'); hg.addColorStop(0.45, 'rgba(227,203,154,0.35)'); hg.addColorStop(1, 'rgba(197,164,109,0)');
    haloC.g.fillStyle = hg; haloC.g.fillRect(0, 0, hr * 2, hr * 2);
    // hedef gölgesi
    var sr = R * BOSS_K * 1.35;
    shadowC = mk(sr * 2, sr * 2);
    g = shadowC.g;
    var sg = g.createRadialGradient(sr, sr, R * 0.6, sr, sr, sr);
    sg.addColorStop(0, 'rgba(0,0,0,0.42)'); sg.addColorStop(0.6, 'rgba(0,0,0,0.18)'); sg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = sg; g.fillRect(0, 0, sr * 2, sr * 2);
    // uyarı halkası
    var gr = R * BOSS_K + 24;
    glowC = mk(gr * 2, gr * 2);
    g = glowC.g;
    var rr = g.createRadialGradient(gr, gr, R * 0.85, gr, gr, gr);
    rr.addColorStop(0, 'rgba(197,164,109,0)'); rr.addColorStop(0.55, 'rgba(227,203,154,0.55)'); rr.addColorStop(1, 'rgba(197,164,109,0)');
    g.fillStyle = rr; g.fillRect(0, 0, gr * 2, gr * 2);
  }

  function targetArt() {
    var key = st.theme + '_' + Math.round(tr);
    if (tcache[key]) return tcache[key];
    var pad = 4, half = tr + pad;
    var o = mk(half * 2, half * 2);
    o.g.translate(half, half);
    THEMES[st.theme].draw(o.g, tr, mulberry(st.theme.length * 131 + 7));
    var f = mk(half * 2, half * 2);
    f.g.drawImage(o.cv, 0, 0, half * 2, half * 2);
    f.g.globalCompositeOperation = 'source-in'; f.g.fillStyle = '#FFFFFF'; f.g.fillRect(0, 0, half * 2, half * 2);
    var res = { img: o, flash: f, half: half };
    tcache[key] = res;
    return res;
  }

  function initLeaves() {
    leaves = [];
    for (var i = 0; i < 13; i++) leaves.push({ x: Math.random() * (W || 390), y: Math.random() * (H || 844), s: S.rand(0.55, 1.15), v: S.rand(9, 22), r: Math.random() * 6, vr: S.rand(-0.8, 0.8), a: S.rand(0.1, 0.26), ph: Math.random() * 6 });
  }
  function updLeaves(dt) {
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      l.y += l.v * dt; l.ph += dt * 0.9; l.x += Math.sin(l.ph) * 14 * dt; l.r += l.vr * dt;
      if (l.y > H + 24) { l.y = -24; l.x = Math.random() * W; }
    }
  }

  // ---------- akış ----------
  function curVel(pt, bt) {
    var v = pvel(prg, pt);
    if (bt < BLEND) v = blendFrom + (v - blendFrom) * smooth(bt / BLEND);
    return v;
  }

  function startStage(n, retry) {
    stageN = n; st = getStage(n); th = THEMES[st.theme];
    tr = st.boss ? R * BOSS_K : R;
    targetArt();
    rot = 0; progT = 0; phaseIdx = 0; prg = st.progs[0]; blendT = BLEND; blendFrom = 0;
    stuck = st.pre.map(function (a) { return { a: a * D2R, pre: true, wob: 0 }; });
    var col = collected[n] || {};
    beans = [];
    for (var i = 0; i < st.beans.length; i++) if (!col[i]) beans.push({ a: st.beans[i].a * D2R, gold: !!st.beans[i].gold, idx: i });
    left = st.throws; hits = 0; flying = null; readyK = 0; buffered = 0;
    phase = 'intro'; phaseT = 0; shattered = false;
    warn = 0; recoil = 0; recoilV = 0; hitFlash = 0; pulse = 0;
    scaleIn = retry ? 1 : 0;
    if (st.boss && !retry) {
      introDur = 1.25;
      banner = { kind: 'boss', t: 0, dur: 2.0 };
      S.sfx('powerBig', { vol: 0.6 }); S.haptic('heavy'); S.shake(6, 0.4);
    } else {
      introDur = retry ? 0.35 : 0.5;
      banner = { kind: 'stage', t: 0, dur: 1.35, retry: retry };
      if (!retry && n > 1 && S.state === 'play') { S.sfx('levelChime', { vol: 0.32 }); S.buzz(['medium', 90, 'light']); S.flash(C.goldLight, 0.1); }
    }
    stageClock = 0;
  }

  function reset() {
    layout();
    lives = 3; beansTotal = 0; beansShown = 0; bossBeat = 0; collected = {}; streak = 0; bestStreak = 0; streakPop = 0;
    spoonFx = []; wedges = []; beanFx = []; rings = [];
    timeScale = 1; overCalled = false; deadT = 0; heartFx = [0, 0, 0]; heartGain = -1; bossMix = 0;
    startStage(1, false);
    S.hud('ÇEKİRDEK 0', true);
  }

  function throwSpoon() {
    if (S.state !== 'play') return;
    if (phase !== 'play' && phase !== 'intro') return;
    if (phase === 'intro' || flying || readyK < 1) { buffered = 0.25; return; }
    if (left <= 0) return;
    left--; buffered = 0;
    flying = { t: 0 };
    readyK = 0;
    S.sfx(Math.random() < 0.5 ? 'scratch' : 'pluck', { vol: 0.32, rate: S.rand(1.1, 1.5) });
    S.haptic('soft');
  }

  function streakMult() { return 1 + Math.min(4, Math.floor(streak / 6)); }
  function hitY() { return cy + recoil + tr - EMB; }

  function failHit(tipY) {
    flying = null;
    lives = Math.max(0, lives - 1);
    heartFx[lives] = 1;
    var side = Math.random() < 0.5 ? -1 : 1;
    spoonFx.push({ x: cx, y: tipY + Ls / 2, ang: 0, vx: side * S.rand(150, 240), vy: S.rand(320, 460), vr: side * S.rand(12, 18), g: 1500, life: 3 });
    S.burst(cx, tipY, { n: 16, colors: ['#FFFFFF', '#DDE3E7', C.goldLight], speed: 340, gravity: 500, life: 0.45, size: 3.5 });
    rings.push({ x: cx, y: tipY, t: 0, c: '#FFFFFF', big: 1 });
    S.sfx('tin', { vol: 0.8, rate: S.rand(0.9, 1.1) }); S.sfx('error', { vol: 0.7 });
    S.haptic('heavy');
    if (streak >= 6) S.floatText(cx, cy + tr + 72, 'SERİ BİTTİ', 'rgba(247,243,234,0.8)', 15);
    streak = 0; S.shake(10, 0.4); S.flash('#C8553D', 0.22);
    hitFlash = 0;
    if (lives <= 0) {
      phase = 'dead'; phaseT = 0; deadT = 0; timeScale = 0.22; banner = null;
      S.floatText(cx, cy + tr + 40, 'OYUN BİTTİ', C.cream, 26);
    } else {
      phase = 'fail'; phaseT = 0;
      S.floatText(cx, cy + tr + 40, 'ÇARPTI!', '#F2A08F', 24);
    }
  }

  function stick(la) {
    flying = null;
    var minD = 999;
    for (var i = 0; i < stuck.length; i++) minD = Math.min(minD, angDiff(la, stuck[i].a) / D2R);
    stuck.push({ a: la, pre: false, wob: 1 });
    hits++;
    streak++; bestStreak = Math.max(bestStreak, streak);
    var mult = streakMult();
    S.addScore(mult);
    var iy = cy + recoil + tr;
    if (streak >= 6 && streak % 6 === 0) {
      streakPop = 1;
      var lbl = mult >= 5 ? 'EFSANE' : mult === 4 ? 'DURDURULAMAZ' : mult === 3 ? 'ALEV ALDI' : 'SICAK SERİ';
      S.callout(lbl, { sub: 'SERİ ' + streak + '  ·  PUAN ×' + mult, size: fitSize(lbl, 40) });
      S.sfx('coinWin', { vol: 0.42, rate: 1 + Math.min(0.25, streak / 120) });
      S.buzz(['rigid', 70, 'medium', 90, 'success']);
      S.sparkle(cx, iy, { color: C.goldLight, n: 8, size: 1 });
    }
    recoilV = -tr * 2.6; pulse = 1; hitFlash = 1;
    S.comboSfx(th.hit[0][0], Math.min(12, streak - 1), { base: th.hit[0][1], vol: th.hit[0][2] });
    play(th.hit.slice(1));
    var notes = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16, 17, 19, 21, 23, 24];
    var ni = Math.min(notes.length - 1, Math.floor((hits - 1) * 12 / Math.max(1, st.throws - 1)));
    S.tone(392 * Math.pow(2, notes[ni] / 12), 0.16, 'triangle', 0.05);
    S.haptic('rigid');
    S.burst(cx, iy, { n: 10, colors: th.cols, speed: 260, angle: PI / 2, spread: 1.0, gravity: 900, life: 0.5, size: 4, shape: th.shape });
    rings.push({ x: cx, y: iy, t: 0, c: '#FFFFFF' });
    if (minD < NEAR_DEG) {
      S.addScore(2);
      S.floatText(cx + 58, iy + 6, 'KIL PAYI +2', C.goldLight, 18);
      S.sfx('coin', { vol: 0.45, rate: 1.5 }); S.tone(1568, 0.18, 'sine', 0.05, 2093); S.haptic('medium');
      S.sparkle(cx, iy, { color: '#FFF1C9', n: 4, size: 0.6, glow: false });
      rings.push({ x: cx, y: iy, t: 0, c: C.goldLight, big: 1.6 });
    }
    for (var b = beans.length - 1; b >= 0; b--) {
      if (angDiff(la, beans[b].a) < BEAN_DEG * D2R) {
        var bn = beans[b], w = bn.a + rot, rr = tr + BS * 0.5;
        var bx = cx + Math.cos(w) * rr, by = cy + recoil + Math.sin(w) * rr;
        beans.splice(b, 1);
        (collected[stageN] = collected[stageN] || {})[bn.idx] = true;
        var val = bn.gold ? 5 : 1;
        beansTotal += val;
        beanFx.push({ x: bx, y: by, t: 0, gold: bn.gold, val: val });
        S.burst(bx, by, { n: bn.gold ? 18 : 10, colors: bn.gold ? [C.gold, C.goldLight, '#FFF6DA'] : ['#7A4A2A', '#C5A46D', '#F7F3EA'], speed: 200, gravity: 200, life: 0.55, size: 3.5 });
        S.floatText(bx, by - 18, bn.gold ? '+5 ÇEKİRDEK' : '+1 ÇEKİRDEK', bn.gold ? C.goldLight : C.cream, bn.gold ? 19 : 16);
        if (bn.gold) {
          S.sfx('sparkle', { vol: 0.5 }); S.sfx('coin', { vol: 0.5, rate: 1.25 });
          S.sparkle(bx, by, { color: C.goldLight, n: 8, size: 0.9 });
          S.buzz(['success', 80, 'light']);
        } else {
          S.sfx('beanPick', { vol: 0.6 });
          S.sparkle(bx, by, { color: '#F7E3C0', n: 5, size: 0.6, ring: false });
          S.haptic('success');
        }
      }
    }
    if (st.boss && st.progs.length > 1) {
      var np = Math.min(st.progs.length - 1, Math.floor(hits * st.progs.length / st.throws));
      if (np > phaseIdx && left > 0) {
        blendFrom = curVel(progT, blendT); blendT = 0; progT = 0;
        phaseIdx = np; prg = st.progs[np];
        S.shake(6, 0.3); S.flash(C.gold, 0.14); S.sfx('power', { vol: 0.45, rate: 0.9 + np * 0.1 }); S.haptic('medium');
        S.callout('FAZ ' + (np + 1), { sub: np + 1 >= st.progs.length ? 'SON FAZ · TAM HIZ' : 'HIZ ARTIYOR', color: C.goldLight, dur: 0.9 });
      }
    }
    if (left <= 0) { phase = 'clear'; phaseT = 0; }
  }

  function shatter() {
    shattered = true;
    var ty = cy + recoil, art = targetArt();
    var rnd = mulberry(stageN * 31 + 7), n = st.boss ? 9 : 7, i, k;
    var angs = [], off = rnd() * TAU;
    for (i = 0; i < n; i++) angs.push(off + (i + (rnd() - 0.5) * 0.5) / n * TAU);
    var cj = [(rnd() - 0.5) * tr * 0.12, (rnd() - 0.5) * tr * 0.12];
    var edges = angs.map(function (a) {
      var e = [];
      for (var q = 1; q <= 3; q++) { var rr = tr * q / 4, aa = a + (rnd() - 0.5) * 0.22; e.push([Math.cos(aa) * rr, Math.sin(aa) * rr]); }
      return e;
    });
    for (i = 0; i < n; i++) {
      var a0 = angs[i], a1 = angs[(i + 1) % n]; if (a1 < a0) a1 += TAU;
      var pts = [cj].concat(edges[i]);
      for (k = 0; k <= 8; k++) { var aa = a0 + (a1 - a0) * k / 8; pts.push([Math.cos(aa) * (tr + 8), Math.sin(aa) * (tr + 8)]); }
      var e2 = edges[(i + 1) % n];
      for (k = e2.length - 1; k >= 0; k--) pts.push(e2[k]);
      var m = (a0 + a1) / 2 + rot, sp = S.rand(170, 320);
      wedges.push({ pts: pts, x: cx + Math.cos(m) * 6, y: ty + Math.sin(m) * 6, rot: rot, vx: Math.cos(m) * sp, vy: Math.sin(m) * sp - 260, vr: S.rand(-5, 5), life: 1.25, art: art });
    }
    for (i = 0; i < stuck.length; i++) {
      var w = stuck[i].a + rot, rr2 = tr - EMB + Ls / 2, sp2 = S.rand(280, 460);
      spoonFx.push({ x: cx + Math.cos(w) * rr2, y: ty + Math.sin(w) * rr2, ang: w - PI / 2, vx: Math.cos(w) * sp2, vy: Math.sin(w) * sp2 - 240, vr: S.rand(-14, 14), g: 1400, life: 2 });
    }
    stuck = [];
    for (i = 0; i < beans.length; i++) {
      var bw = beans[i].a + rot;
      S.burst(cx + Math.cos(bw) * (tr + BS * 0.5), ty + Math.sin(bw) * (tr + BS * 0.5), { n: 6, colors: ['#6B3F20', '#9A6239'], speed: 160, life: 0.5, size: 3 });
    }
    beans = [];
    S.burst(cx, ty, { n: 34, colors: th.cols, speed: 460, gravity: 900, life: 0.8, size: 6, shape: th.shape });
    S.burst(cx, ty, { n: 16, colors: [C.goldLight, '#FFFFFF'], speed: 300, gravity: 120, life: 0.6, size: 3 });
    rings.push({ x: cx, y: ty, t: 0, c: C.goldLight, big: 2.4 });
    play(th.brk);
    S.shake(st.boss ? 12 : 7, st.boss ? 0.5 : 0.3);
    S.flash('#FFFFFF', st.boss ? 0.35 : 0.2);
    var par = st.throws * 0.7 + 0.8, spd = Math.max(0, Math.round(6 * (par - stageClock) / par)) * (st.boss ? 2 : 1);
    if (spd > 0) { S.addScore(spd); setTimeout(function () { S.floatText(cx, ty + (st.boss ? 124 : 88), 'HIZLI +' + spd, '#FFF1C9', 20); }, 220); }
    if (st.boss) {
      S.addScore(10);
      bossBeat++;
      S.sfx('powerBig', { vol: 0.65 }); S.sfx('levelup', { vol: 0.7 });
      [523, 659, 784, 1047, 1319].forEach(function (f, i) { setTimeout(function () { S.tone(f, 0.22, 'triangle', 0.07); if (i === 4) S.sfx('coin', { vol: 0.5, rate: 1.3 }); }, 120 + i * 85); });
      S.buzz(['heavy', 140, 'success', 120, 'rigid', 90, 'success']);
      S.sparkle(cx, ty, { color: C.goldLight, n: 12, size: 1.6, speed: 230 });
      S.flash(C.goldLight, 0.3);
      S.burst(cx, ty, { n: 30, colors: [C.gold, C.goldLight, C.cream], speed: 380, gravity: 260, life: 1.4, size: 6, shape: 'leaf' });
      S.burst(cx, ty, { n: 40, colors: [C.gold, C.goldLight, '#FFF6DA', C.cream], speed: 520, gravity: 420, life: 1.2, size: 5, shape: 'rect' });
      S.floatText(cx, ty + 52, '+10', C.goldLight, 34);
      var gained = lives < 3;
      if (gained) { heartGain = lives; heartGainT = 0; lives++; S.floatText(cx, ty + 90, 'CAN +1', '#F2A08F', 22); }
      banner = { kind: 'win', t: 0, dur: 1.6, gained: gained };
    } else {
      S.addScore(2);
      S.sfx('power', { vol: 0.42, rate: 1.05 });
      S.haptic('success');
      S.sparkle(cx, ty, { color: '#FFF1C9', n: 6, size: 1.1, glow: false });
      S.floatText(cx, ty + 52, '+2', C.goldLight, 30);
    }
  }

  function dropPlayerSpoons() {
    var ty = cy + recoil;
    for (var i = stuck.length - 1; i >= 0; i--) {
      if (stuck[i].pre) continue;
      var w = stuck[i].a + rot, rr = tr - EMB + Ls / 2, sp = S.rand(260, 380);
      spoonFx.push({ x: cx + Math.cos(w) * rr, y: ty + Math.sin(w) * rr, ang: w - PI / 2, vx: Math.cos(w) * sp, vy: Math.sin(w) * sp, vr: S.rand(-1.5, 1.5), g: 500, life: 0.4, fade: 1, behind: 1 });
    }
  }

  // botlar için: şimdi fırlatılırsa çarpma bölgesinde en yakın kaşığa açısal mesafe (derece)
  function predictGap(delay) {
    if (!stuck.length) return 999;
    var zoneK = ZONE_K;
    var pt = progT, bt = blendT, r = rot, t = 0, step = 1 / 480, minD = 999, end = delay + FLIGHT;
    while (t < end) {
      r += curVel(pt, bt) * D2R * step; pt += step; bt += step; t += step;
      if (t >= delay + zoneK * FLIGHT) {
        var la = PI / 2 - r;
        for (var i = 0; i < stuck.length; i++) minD = Math.min(minD, angDiff(la, stuck[i].a) / D2R);
      }
    }
    return minD;
  }

  function update(rdt) {
    var dt = rdt * timeScale;
    updLeaves(rdt); updSky(rdt);
    if (timeScale < 1 && phase !== 'dead') timeScale = Math.min(1, timeScale + rdt * 1.5);
    if (!st) return;
    // dönüş
    if (!shattered) {
      var v = curVel(progT, blendT);
      rot += v * D2R * dt; progT += dt; blendT += dt;
      // yön değişimi uyarısı
      var want = 0;
      if (Math.abs(v) > 8) {
        for (var la = 0.08; la <= 0.48; la += 0.08) {
          var fv = curVel(progT + la, blendT + la);
          if (Math.abs(fv) > 8 && fv * v < 0) { want = 1; warnDir = fv > 0 ? 1 : -1; break; }
        }
      } else if (warn > 0.05) want = 1;
      warn += (want - warn) * Math.min(1, dt * (want ? 9 : 5));
    }
    // yay geri tepme
    recoilV += (-900 * recoil - 22 * recoilV) * dt;
    recoil += recoilV * dt;
    pulse = Math.max(0, pulse - dt * 5);
    streakPop = Math.max(0, streakPop - rdt * 3);
    hitFlash = Math.max(0, hitFlash - dt * 7);
    for (var i = 0; i < stuck.length; i++) if (stuck[i].wob > 0) stuck[i].wob = Math.max(0, stuck[i].wob - dt * 3.2);
    if (heartGain >= 0) { heartGainT += rdt; if (heartGainT > 0.8) heartGain = -1; }
    for (var h = 0; h < 3; h++) heartFx[h] = Math.max(0, heartFx[h] - rdt * 1.6);
    if (banner) { banner.t += rdt; if (banner.t >= banner.dur) banner = null; }
    var wantBoss = st.boss && !shattered ? 1 : 0;
    bossMix += (wantBoss - bossMix) * Math.min(1, rdt * 1.8);

    phaseT += dt;
    if (buffered > 0) buffered -= rdt;
    if (phase === 'intro') {
      scaleIn = Math.min(1, scaleIn + dt / 0.45);
      readyK = Math.min(1, readyK + dt / 0.25);
      if (phaseT >= introDur) { phase = 'play'; scaleIn = 1; }
    } else if (phase === 'play') {
      stageClock += dt;
      if (!flying && left > 0) readyK = Math.min(1, readyK + dt / 0.09);
      if (buffered > 0 && !flying && readyK >= 1) throwSpoon();
    } else if (phase === 'fail') {
      if (phaseT > 1.05) { dropPlayerSpoons(); startStage(stageN, true); }
    } else if (phase === 'clear') {
      if (!shattered && phaseT > 0.16) shatter();
      if (phaseT > (st.boss ? 1.55 : 1.0)) startStage(stageN + 1, false);
    } else if (phase === 'dead') {
      deadT += rdt;
      timeScale = 0.22 + 0.78 * smooth((deadT - 0.25) / 1.1);
      if (deadT > 1.5 && !overCalled) {
        overCalled = true;
        S.gameOver({ stats: [['Aşama', stageN], ['Çekirdek', beansTotal], ['Boss', bossBeat]], delay: 450 });
      }
    }
    if (phase !== 'intro' && phase !== 'play' && phase !== 'clear') readyK = Math.max(0, readyK - dt * 4);
    // uçan kaşık
    if (flying) {
      flying.t += dt;
      var k = Math.min(1, flying.t / FLIGHT), hy = hitY();
      var tipY = readyTipY + (hy - readyTipY) * k;
      flying.y = tipY;
      if (k >= ZONE_K) {
        var lan = PI / 2 - rot, near = 999;
        for (var s = 0; s < stuck.length; s++) near = Math.min(near, angDiff(lan, stuck[s].a) / D2R);
        if (near < FAIL_DEG) failHit(tipY);
        else if (k >= 1) stick(lan);
      }
    }
    // efektler
    for (var f = spoonFx.length - 1; f >= 0; f--) {
      var o = spoonFx[f];
      o.vy += o.g * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.ang += o.vr * dt; o.life -= dt;
      if (o.life <= 0 || o.y > H + Ls) spoonFx.splice(f, 1);
    }
    for (var wI = wedges.length - 1; wI >= 0; wI--) {
      var wd = wedges[wI];
      wd.vy += 1500 * dt; wd.x += wd.vx * dt; wd.y += wd.vy * dt; wd.rot += wd.vr * dt; wd.life -= dt;
      if (wd.life <= 0) wedges.splice(wI, 1);
    }
    for (var b = beanFx.length - 1; b >= 0; b--) {
      var bf = beanFx[b]; bf.t += rdt;
      if (bf.t >= 0.6) {
        beansShown += bf.val; S.hud('ÇEKİRDEK ' + beansShown, true);
        S.sfx('coin', { vol: 0.25, rate: 1.6 });
        beanFx.splice(b, 1);
      }
    }
    for (var r = rings.length - 1; r >= 0; r--) { rings[r].t += rdt; if (rings[r].t > 0.4) rings.splice(r, 1); }
  }

  // ---------- çizim ----------
  function heartPath(c, x, y, s) {
    c.beginPath();
    c.moveTo(x, y + s * 0.8);
    c.bezierCurveTo(x - s * 1.25, y - s * 0.05, x - s * 0.6, y - s * 1.05, x, y - s * 0.38);
    c.bezierCurveTo(x + s * 0.6, y - s * 1.05, x + s * 1.25, y - s * 0.05, x, y + s * 0.8);
    c.closePath();
  }
  function crownPath(c, x, y, s) {
    c.beginPath();
    c.moveTo(x - s, y + s * 0.6); c.lineTo(x - s, y - s * 0.35); c.lineTo(x - s * 0.5, y + s * 0.05);
    c.lineTo(x, y - s * 0.75); c.lineTo(x + s * 0.5, y + s * 0.05); c.lineTo(x + s, y - s * 0.35); c.lineTo(x + s, y + s * 0.6);
    c.closePath();
  }
  function spacing(c, v) { if ('letterSpacing' in c) c.letterSpacing = v; }

  function updSky(dt) {
    if (!skyN) return;
    skyN.update(dt); skyB.update(dt);
    skyY += (skyTarget() - skyY) * Math.min(1, dt * 1.2);
    skyN.y = skyY; skyB.y = skyY * 0.8;
  }
  function drawBg(c) {
    // en fazla iki set (geçişte 8 katman), sonra tek kaplama
    if (bossMix < 0.99) { skyN.alpha = 1; skyN.draw(c, skyBox); }
    if (bossMix > 0.01) { skyB.alpha = bossMix > 0.99 ? 1 : bossMix; skyB.draw(c, skyBox); }
    if (bossMix < 0.99) { c.globalAlpha = 1 - bossMix; c.drawImage(bgN.cv, -14, -14, W + 28, H + 28); }
    if (bossMix > 0.01) { c.globalAlpha = bossMix; c.drawImage(bgB.cv, -14, -14, W + 28, H + 28); }
    c.globalAlpha = 1;
    for (var i = 0; i < leaves.length; i++) {
      var l = leaves[i];
      c.save(); c.translate(l.x, l.y); c.rotate(l.r); c.scale(l.s, l.s); c.globalAlpha = l.a * (1 - bossMix * 0.5);
      c.drawImage(leafC.cv, -15, -7, 30, 14); c.restore();
    }
    c.globalAlpha = 1;
  }

  function drawTarget(c) {
    var ty = cy + recoil, sc = scaleIn < 1 ? S.ease.outBack(scaleIn) : 1 + pulse * 0.03;
    var art = targetArt(), i;
    if (warn > 0.02) {
      var wa = warn * (0.55 + 0.45 * Math.sin(S.t * 18));
      c.globalAlpha = clamp(wa, 0, 1);
      var gh = glowC.w / 2 * (tr / (R * BOSS_K));
      c.drawImage(glowC.cv, cx - gh, ty - gh, gh * 2, gh * 2);
      c.globalAlpha = 1;
    }
    c.globalAlpha = clamp(sc, 0, 1);
    var sh = shadowC.w / 2 * (tr / (R * BOSS_K)) * sc;
    c.drawImage(shadowC.cv, cx - sh, ty - sh + tr * 0.1, sh * 2, sh * 2);
    c.globalAlpha = 1;
    for (i = 0; i < spoonFx.length; i++) if (spoonFx[i].behind) drawSpoon(c, spoonFx[i].x, spoonFx[i].y, spoonFx[i].ang, clamp(spoonFx[i].life * 2.5, 0, 1), false);
    // saplanmış kaşıklar (hedefin altında)
    var rr = tr * sc - EMB + Ls / 2;
    for (i = 0; i < stuck.length; i++) {
      var s = stuck[i], w = s.a + rot + (s.wob > 0 ? Math.sin(s.wob * 30) * 0.05 * s.wob : 0);
      drawSpoon(c, cx + Math.cos(w) * rr, ty + Math.sin(w) * rr, w - PI / 2, clamp(sc, 0, 1), true);
    }
    // hedef
    c.save(); c.translate(cx, ty); c.rotate(rot); c.scale(sc, sc);
    c.drawImage(art.img.cv, -art.half, -art.half, art.half * 2, art.half * 2);
    if (hitFlash > 0) { c.globalAlpha = hitFlash * 0.4; c.drawImage(art.flash.cv, -art.half, -art.half, art.half * 2, art.half * 2); c.globalAlpha = 1; }
    c.restore();
    // yön uyarısı okları
    if (warn > 0.05) {
      c.save(); c.translate(cx, ty);
      c.strokeStyle = C.goldLight; c.lineWidth = 3; c.lineCap = 'round'; c.lineJoin = 'round';
      c.globalAlpha = warn * 0.9;
      var base = S.t * 1.6 * warnDir;
      for (var k = 0; k < 3; k++) {
        var a = base + k * TAU / 3, ar = tr + 9;
        c.save(); c.rotate(a); c.translate(ar, 0); c.rotate(warnDir > 0 ? PI / 2 : -PI / 2);
        c.beginPath(); c.moveTo(-5, -4); c.lineTo(0, 1); c.lineTo(5, -4); c.stroke();
        c.restore();
      }
      c.restore(); c.globalAlpha = 1;
    }
    // çekirdekler
    for (i = 0; i < beans.length; i++) {
      var bn = beans[i], bw = bn.a + rot, br = tr * sc + BS * 0.5, img = bn.gold ? beanG : beanN;
      var bx = cx + Math.cos(bw) * br, by = ty + Math.sin(bw) * br;
      if (bn.gold) {
        c.globalAlpha = 0.65 + 0.35 * Math.sin(S.t * 5 + i);
        c.drawImage(haloC.cv, bx - haloC.w / 2, by - haloC.h / 2, haloC.w, haloC.h);
        c.globalAlpha = 1;
      }
      c.save(); c.translate(bx, by); c.rotate(bw + PI / 2); c.scale(sc, sc);
      c.drawImage(img.cv, -img.w / 2, -img.h / 2, img.w, img.h);
      c.restore();
      if (bn.gold) {
        var tw = Math.max(0, Math.sin(S.t * 3.2 + i * 2));
        if (tw > 0.6) {
          var ts = (tw - 0.6) * 18;
          c.fillStyle = '#FFFFFF'; c.globalAlpha = (tw - 0.6) * 2.5;
          c.beginPath(); c.moveTo(bx + 5, by - 5 - ts); c.lineTo(bx + 6, by - 6); c.lineTo(bx + 5 + ts, by - 5); c.lineTo(bx + 6, by - 4); c.lineTo(bx + 5, by - 5 + ts); c.lineTo(bx + 4, by - 4); c.lineTo(bx + 5 - ts, by - 5); c.lineTo(bx + 4, by - 6); c.closePath(); c.fill();
          c.globalAlpha = 1;
        }
      }
    }
  }

  function drawPlayerSpoons(c) {
    if (flying) {
      var fy = flying.y + Ls / 2;
      c.globalAlpha = 0.18; c.drawImage(spoonC.cv, cx - SW / 2, fy - spoonC.h / 2 + 34, SW, spoonC.h);
      c.globalAlpha = 0.32; c.drawImage(spoonC.cv, cx - SW / 2, fy - spoonC.h / 2 + 16, SW, spoonC.h);
      c.globalAlpha = 1;
      drawSpoon(c, cx, fy, 0, 1, false);
    }
    if (left > 0 && readyK > 0 && !(flying && left <= 0)) {
      var k = S.ease.outBack(clamp(readyK, 0, 1)), y = readyTipY + Ls / 2 + (1 - k) * 70;
      drawSpoon(c, cx, y, 0, clamp(readyK * 1.5, 0, 1), true);
    }
  }

  function drawFx(c) {
    var i;
    for (i = 0; i < wedges.length; i++) {
      var wd = wedges[i], a = clamp(wd.life * 2.2, 0, 1), p = wd.pts;
      c.save(); c.globalAlpha = a; c.translate(wd.x, wd.y); c.rotate(wd.rot);
      c.beginPath(); c.moveTo(p[0][0], p[0][1]);
      for (var k = 1; k < p.length; k++) c.lineTo(p[k][0], p[k][1]);
      c.closePath(); c.clip();
      c.drawImage(wd.art.img.cv, -wd.art.half, -wd.art.half, wd.art.half * 2, wd.art.half * 2);
      c.lineWidth = 2; c.strokeStyle = 'rgba(0,0,0,0.25)'; c.stroke();
      c.restore();
    }
    c.globalAlpha = 1;
    for (i = 0; i < spoonFx.length; i++) {
      var o = spoonFx[i];
      if (!o.behind) drawSpoon(c, o.x, o.y, o.ang, 1, false);
    }
    for (i = 0; i < rings.length; i++) {
      var r = rings[i], q = r.t / 0.4, big = r.big || 1;
      c.globalAlpha = (1 - q) * 0.8; c.strokeStyle = r.c; c.lineWidth = 3 * (1 - q) + 0.5;
      c.beginPath(); c.arc(r.x, r.y, (6 + q * 26) * big, 0, TAU); c.stroke();
    }
    c.globalAlpha = 1;
    for (i = 0; i < beanFx.length; i++) {
      var bf = beanFx[i], t = S.ease.inOut(clamp(bf.t / 0.6, 0, 1));
      var tx = W / 2 + 46, tyy = (S.insetTop || 0) + 66;
      var mx = (bf.x + tx) / 2 + 60, my = Math.min(bf.y, tyy) - 40;
      var x = (1 - t) * (1 - t) * bf.x + 2 * (1 - t) * t * mx + t * t * tx;
      var y = (1 - t) * (1 - t) * bf.y + 2 * (1 - t) * t * my + t * t * tyy;
      var img = bf.gold ? beanG : beanN, s = 1 - t * 0.4;
      c.save(); c.translate(x, y); c.rotate(bf.t * 12); c.scale(s, s); c.drawImage(img.cv, -img.w / 2, -img.h / 2, img.w, img.h); c.restore();
    }
  }

  function drawUI(c) {
    var y0 = top + 14, i;
    var idx = (stageN - 1) % 5;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = S.font(11, 800); spacing(c, '2px');
    c.fillStyle = st.boss ? C.goldLight : 'rgba(247,243,234,0.82)';
    c.fillText(st.boss ? 'AŞAMA ' + stageN + '  ·  BOSS' : 'AŞAMA ' + stageN, cx, y0);
    spacing(c, '0px');
    var dy = y0 + 20, gap = 22;
    c.lineWidth = 1.5; c.strokeStyle = 'rgba(247,243,234,0.18)';
    c.beginPath(); c.moveTo(cx - gap * 2, dy); c.lineTo(cx + gap * 2, dy); c.stroke();
    for (i = 0; i < 5; i++) {
      var x = cx + (i - 2) * gap;
      if (i === 4) {
        crownPath(c, x, dy, 7);
        c.fillStyle = i <= idx ? C.gold : '#193B24'; c.fill();
        c.lineWidth = 1.4; c.strokeStyle = i <= idx ? C.goldLight : 'rgba(197,164,109,0.7)'; c.stroke();
        if (i === idx) { c.globalAlpha = 0.5 + 0.5 * Math.sin(S.t * 5); c.beginPath(); c.arc(x, dy, 12, 0, TAU); c.strokeStyle = C.goldLight; c.lineWidth = 1.5; c.stroke(); c.globalAlpha = 1; }
        continue;
      }
      c.beginPath();
      if (i < idx) { c.arc(x, dy, 4.5, 0, TAU); c.fillStyle = C.sage; c.fill(); }
      else if (i === idx) {
        c.arc(x, dy, 6, 0, TAU); c.fillStyle = C.cream; c.fill();
        c.globalAlpha = 0.45 + 0.4 * Math.sin(S.t * 5); c.beginPath(); c.arc(x, dy, 10, 0, TAU); c.strokeStyle = C.cream; c.lineWidth = 1.2; c.stroke(); c.globalAlpha = 1;
      } else { c.arc(x, dy, 4, 0, TAU); c.fillStyle = '#193B24'; c.fill(); c.strokeStyle = 'rgba(247,243,234,0.4)'; c.lineWidth = 1.2; c.stroke(); }
    }
    if (st.boss && !shattered) {
      var bw = 132, bh = 6, bx = cx - bw / 2, by = dy + 18, frac = (st.throws - hits) / st.throws;
      S.rr(c, bx, by, bw, bh, 3); c.fillStyle = 'rgba(0,0,0,0.35)'; c.fill();
      if (frac > 0) { S.rr(c, bx, by, bw * frac, bh, 3); c.fillStyle = C.gold; c.fill(); }
      c.fillStyle = 'rgba(25,59,36,0.9)';
      for (i = 1; i < st.progs.length; i++) c.fillRect(bx + bw * (1 - i / st.progs.length) - 1, by, 2, bh);
    }
    // kalan kaşıklar
    var n = st.throws, spc = Math.min(16, (playH * 0.3) / n), iw = 34, ks = iw / Ls;
    var colX = 16 + iw / 2, yb = bot - 24;
    for (i = 0; i < n; i++) {
      var yy = yb - i * spc, bright = i < left;
      c.save(); c.translate(colX, yy); c.rotate(-PI / 2 + 0.18); c.scale(ks, ks);
      c.globalAlpha = bright ? 1 : 0.2;
      c.drawImage(spoonC.cv, -SW / 2, -spoonC.h / 2, SW, spoonC.h);
      c.restore();
    }
    c.globalAlpha = 1;
    // canlar
    var pw = 78, ph = 28, px = W - 16 - pw, py = bot - 24 - ph / 2;
    S.rr(c, px, py, pw, ph, 14); c.fillStyle = 'rgba(25,59,36,0.6)'; c.fill();
    c.lineWidth = 1; c.strokeStyle = 'rgba(247,243,234,0.16)'; c.stroke();
    for (i = 0; i < 3; i++) {
      var hx = px + 16 + i * 23, hy = py + ph / 2 + 1, hs = 7.5, alive = i < lives;
      var sc = 1 + heartFx[i] * 0.5;
      if (heartGain === i) sc = 1 + Math.sin(clamp(heartGainT / 0.8, 0, 1) * PI) * 0.6;
      c.save(); c.translate(hx, hy); c.scale(sc, sc);
      heartPath(c, 0, 0, hs);
      if (alive) { c.fillStyle = '#D9604A'; c.fill(); c.beginPath(); c.arc(-hs * 0.4, -hs * 0.35, hs * 0.2, 0, TAU); c.fillStyle = 'rgba(255,255,255,0.5)'; c.fill(); }
      else { c.lineWidth = 1.4; c.strokeStyle = 'rgba(247,243,234,' + (0.35 + heartFx[i] * 0.6) + ')'; c.stroke(); }
      c.restore();
    }
    // seri göstergesi
    if (streak >= 2) {
      var m = streakMult(), sy = Math.min(bot - 14, readyTipY + Ls + 24), ss = 1 + streakPop * 0.35;
      c.save(); c.translate(cx, sy); c.scale(ss, ss);
      c.font = S.font(11, 800); spacing(c, '2px'); c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillStyle = m > 1 ? C.goldLight : 'rgba(247,243,234,0.7)';
      c.fillText('SERİ ' + streak + (m > 1 ? '  ·  x' + m : ''), 0, 0);
      spacing(c, '0px'); c.restore();
    }
  }

  function drawBanner(c) {
    if (!banner) return;
    var b = banner, inK = S.ease.outCubic(clamp(b.t / 0.35, 0, 1)), outK = clamp((b.t - (b.dur - 0.35)) / 0.35, 0, 1);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (b.kind === 'boss' || b.kind === 'win') {
      var off = (1 - inK) * -W + S.ease.inOut(outK) * W, y = bannerY, h = 92;
      c.save(); c.translate(off, 0);
      c.fillStyle = 'rgba(10,24,15,0.9)'; c.fillRect(-10, y - h / 2, W + 20, h);
      c.fillStyle = C.gold; c.fillRect(-10, y - h / 2 + 5, W + 20, 1.5); c.fillRect(-10, y + h / 2 - 6.5, W + 20, 1.5);
      c.font = S.font(11, 800); spacing(c, '3px'); c.fillStyle = C.gold;
      c.fillText(b.kind === 'boss' ? '★  BOSS  ★' : '★  TEBRİKLER  ★', W / 2, y - 26);
      spacing(c, '0px');
      c.font = S.font(30, 800, true); c.fillStyle = C.goldLight;
      c.fillText(b.kind === 'boss' ? th.name : 'Boss Yenildi!', W / 2, y + 2);
      c.font = S.font(12.5, 600); c.fillStyle = 'rgba(247,243,234,0.8)';
      c.fillText(b.kind === 'boss' ? th.sub : (b.gained ? '+10 puan  ·  +1 can' : '+10 puan'), W / 2, y + 28);
      c.restore();
    } else {
      var a = Math.min(inK, 1 - outK), y2 = bannerY + (1 - inK) * 14;
      c.globalAlpha = a;
      c.font = S.font(11, 800); spacing(c, '3px'); c.fillStyle = C.sage;
      c.fillText(b.retry ? 'TEKRAR DENE' : 'AŞAMA ' + stageN, W / 2, y2 - 18);
      spacing(c, '0px');
      c.font = S.font(26, 800, true); c.fillStyle = C.cream;
      c.fillText(th.name, W / 2, y2 + 10);
      c.globalAlpha = 1;
    }
  }

  S.register({
    id: 'spoon-hit',
    title: 'Kaşık Hit',
    eyebrow: 'ZAMANLAMA & REFLEKS',
    tagline: 'Gümüş kaşıkları dönen lezzetlere sapla, birbirine çarptırma.',
    howto: [
      'Ekrana dokun: kaşık dönen hedefe fırlar ve saplanır.',
      'Başka bir kaşığa çarparsan bir can gider; 3 canın var.',
      'Seri yaptıkça puanın katlanır, hızlı bitirene bonus var. Çekirdekleri topla; her 5. aşamada boss!'
    ],
    init: function () { initLeaves(); reset(); banner = null; readyK = 1; scaleIn = 1; phase = 'play'; },
    resize: function () { if (st) { layout(); targetArt(); } },
    reset: reset,
    updateAfterOver: true,
    idle: function (dt) {
      updLeaves(dt); updSky(dt);
      if (st) { rot += 55 * D2R * dt; }
    },
    update: update,
    draw: function (c) {
      drawBg(c);
      if (!st) return;
      if (!shattered) drawTarget(c);
      drawPlayerSpoons(c);
      drawFx(c);
      if (S.state !== 'menu') { drawUI(c); drawBanner(c); }
    },
    down: function () { throwSpoon(); },
    key: function (k) { if (k === ' ' || k === 'Enter' || k === 'ArrowUp') throwSpoon(); },
    debug: function () {
      return {
        phase: phase, stage: stageN, boss: st.boss, warn: warn, lives: lives, left: left, hits: hits, beans: beansTotal, score: S.score,
        ready: phase === 'play' && !flying && readyK >= 1 && left > 0, streak: streak,
        info: st.throws + '/' + st.pre.length + '/' + st.progs.map(function (q) { var m = 0; q.segs.forEach(function (g) { m = Math.max(m, Math.abs(g.a), Math.abs(g.b)); }); return Math.round(m) + (q.segs.length === 1 ? 's' : q.segs.length === 2 ? 'w' : q.segs[2].a === 0 ? 'g' : 'f'); }).join(','),
        g0: predictGap(0), g1: predictGap(0.02), g2: predictGap(0.04)
      };
    },
    debugJump: function (n) { startStage(n, false); }
  });
})();
