/* Vans Old Skool negra/blanca - modelo medido sobre las fotos de producto (11995038..41).
   window.VS_Shoe.oldSkool({detail:'high'|'low', foot:'R'|'L', logoUrl, insoleLogoUrl}) -> THREE.Group, mira a +Z, suela en y=0, 0.30 m.
   Las curvas estan en PIXELES de la foto 40 (lateral): z = 0.15-(px-43)*PX, y = (554-py)*PX; el contorno de la suela, en
   pixeles de la foto 39. El corte es una unica superficie P(u,phi): u da la vuelta (0 punta, +-1 talon), phi sube de la
   foxing (0) al borde (1). Todos los paneles son parches de P con offset, asi que no hay grietas ni z-fighting.
   Geometria y materiales se comparten por (detail, foot): no hacer dispose de ellos. */
(function (root) {
  'use strict';
  var T = root.THREE;
  if (!T) return;
  var PI = Math.PI, PX = 0.3 / 714, SX = 0.000417, CX = -0.0033, S0 = 61, S1 = 745.5, ZM = 600;

  /* ---------------- utilidades ---------------- */
  function clamp(x, a, b) { return x < a ? a : (x > b ? b : x); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function add(a, b, k) { return [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k]; }
  function sub(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
  function mix(a, b, k) { return [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)]; }
  function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function len(a) { return Math.sqrt(dot(a, a)); }
  function norm(a) { var l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }
  function neg(a) { return [-a[0], -a[1], -a[2]]; }
  function pchip(pts) {
    var n = pts.length, xs = [], ys = [], d = [], m = [], i;
    for (i = 0; i < n; i++) { xs[i] = pts[i][0]; ys[i] = pts[i][1]; }
    for (i = 0; i < n - 1; i++) d[i] = (ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]);
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (i = 1; i < n - 1; i++) m[i] = (d[i - 1] * d[i] <= 0) ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
    return function (x) {
      if (x <= xs[0]) return ys[0];
      if (x >= xs[n - 1]) return ys[n - 1];
      var lo = 0, hi = n - 1, mid;
      while (hi - lo > 1) { mid = (lo + hi) >> 1; if (xs[mid] > x) hi = mid; else lo = mid; }
      var h = xs[hi] - xs[lo], t = (x - xs[lo]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * ys[lo] + (t3 - 2 * t2 + t) * h * m[lo] + (-2 * t3 + 3 * t2) * ys[hi] + (t3 - t2) * h * m[hi];
    };
  }
  function rng(seed) {
    return function () {
      seed |= 0; seed = seed + 0x6D2B79F5 | 0;
      var t = Math.imul(seed ^ seed >>> 15, 1 | seed);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function zPx(px) { return 0.15 - (px - 43) * PX; }
  function yPx(py) { return (554 - py) * PX; }
  function pxZ(z) { return 43 + (0.15 - z) / PX; }

  /* ---------------- planta (foto 39): semianchos de la goma por distancia a la punta ---------------- */
  var KM = pchip([[0, 104], [23, 104], [55, 100], [87, 99.5], [119, 102], [151, 105], [183, 107], [215, 106], [247, 103], [279, 97], [311, 89], [343, 80], [375, 73], [407, 69], [439, 67.5], [471, 68], [503, 70], [535, 72], [567, 74], [599, 75.5], [631, 76], [655, 75.5], [679, 76], [701, 78]]);
  var KL = pchip([[0, 99], [23, 100], [55, 104], [87, 110], [119, 118], [151, 127], [183, 133], [215, 136], [247, 137], [279, 135], [311, 130], [343, 123.5], [375, 115], [407, 107.5], [439, 101], [471, 96], [503, 93], [535, 91.5], [567, 91], [599, 90], [631, 87], [655, 85], [679, 84], [701, 86]]);
  function capF(d) {
    var r = 1;
    if (d < 150) r = Math.pow(Math.max(0, 1 - Math.pow(1 - d / 150, 2.3)), 1 / 2.3);
    if (d > 631) r = Math.pow(Math.max(0, 1 - Math.pow((d - 631) / 70, 2.3)), 1 / 2.3);
    return r;
  }
  function half(z, sd, extra) { var d = clamp((0.146 - z) / 0.292 * 701, 0, 701); return ((sd > 0 ? KL : KM)(d) * SX + (extra || 0)) * capF(d); }
  function wrapU(u) { while (u > 1) u -= 2; while (u < -1) u += 2; return u; }
  function outl(u) { u = wrapU(u); var sd = u < 0 ? -1 : 1, z = 0.146 * Math.cos(PI * Math.abs(u)); return [CX + sd * half(z, sd), z]; }

  /* ---------------- perfil lateral (foto 40) ---------------- */
  var zh = pchip([[310, 712], [316, 712.2], [319, 719], [325, 724.5], [331, 727.5], [340, 730.5], [350, 732.5], [360, 733.5], [370, 735], [385, 738.8], [405, 742], [425, 744.5], [440, 745.5], [490, 745.5]]);
  function sOf(px, py) { return px <= ZM ? px : ZM + (px - ZM) * (S1 - ZM) / (zh(py) - ZM); }
  function pxOf(s, py) { return s <= ZM ? s : ZM + (s - ZM) * (zh(py) - ZM) / (S1 - ZM); }
  var fYb = pchip([[43, 446], [61, 447.2], [68, 449.2], [80, 452.2], [100, 456.3], [140, 462], [180, 465], [232, 467.5], [260, 469.5], [320, 471], [400, 472], [500, 472], [560, 469], [600, 466.5], [650, 463.5], [700, 461], [757, 459.5]]);
  var TOP = [[61, 446.2], [64, 443], [70, 443], [78, 441], [100, 436.7], [124, 432.2], [148, 427.2], [172, 420.2], [196, 413.2], [208, 408.7], [220, 403.7], [232, 398.7], [244, 393.2], [260, 383], [300, 360], [340, 337], [380, 315], [413, 298], [440, 286], [460, 279], [478, 273.5], [490, 270], [497, 269.5], [502, 275], [508, 284], [514, 293.5], [520, 302.5], [532, 321], [544, 334], [556, 342.5], [568, 349], [580, 354], [592, 357.6], [604, 360], [616, 361], [628, 360.4], [640, 358.4], [652, 354.5], [664, 349], [676, 342], [688, 332.5], [698, 324.5], [705, 320.5], [712.2, 318.6]];
  var fYt = pchip(TOP.map(function (p) { return [sOf(p[0], p[1]), p[1]]; }));
  var fG = pchip([[237, 0], [241, 0.004], [246, 0.0085], [254, 0.0112], [270, 0.0130], [300, 0.0150], [380, 0.0190], [440, 0.0232], [497, 0.0278], [515, 0.0300], [540, 0.0325], [590, 0.0345], [660, 0.0345], [745, 0.0345]]);
  var fC = pchip([[61, -0.0040], [235, -0.0010], [300, 0], [500, 0], [600, -0.0012], [745, CX]]);
  var fP = pchip([[61, 2.0], [225, 2.1], [270, 1.9], [400, 2.1], [490, 2.5], [540, 4.2], [600, 5.5], [745, 6]]);
  var fQ = pchip([[61, 2.0], [225, 1.9], [262, 1.3], [400, 1.15], [490, 1.2], [560, 1.7], [745, 2.0]]);
  function sU(a) { return S0 + (S1 - S0) * (1 - Math.cos(PI * a)) / 2; }
  function uS(s) { return Math.acos(clamp(1 - 2 * (s - S0) / (S1 - S0), -1, 1)) / PI; }
  /* semiancho del corte; el talon del corte es mas redondo que la goma (foto 39: vista superior) y mas aun arriba */
  function wUp(s, sd, f) {
    var d = (s - S0) / (S1 - S0) * 701, k = (sd > 0 ? KL : KM)(d) * SX + 0.0036, c = d > 350 ? 1 : capF(d), q;
    if (d > 350) { f = f || 0; var e = lerp(2.3, 2.02, f), kk = sstep(0, 0.65, f) * sstep(400, 500, s); q = lerp(74, 132, Math.sqrt(f)); if (d > 701 - q) c = Math.pow(Math.max(0, 1 - Math.pow((d - 701 + q) / q, e)), 1 / e); k = lerp(k, Math.max(k, 0.0405), kk); }
    return k * c;
  }
  function P(u, phi) {
    var s, sd, f, W, c, g, py, b, t, prof, x, k;
    u = wrapU(u); sd = u < 0 ? -1 : 1; s = sU(Math.abs(u));
    if (phi > 1) { if (fG(s) < 1e-5) { phi = 2 - phi; sd = -sd; } else phi = 1; }
    if (phi < 0) phi = 0;
    f = Math.sin(phi * PI / 2); b = fYb(s); t = fYt(s); py = lerp(b, t, f);
    W = wUp(s, sd, f); k = sstep(0, 0.02, W); c = lerp(CX, fC(s), k); W = Math.max(0, W + sd * (CX - c));
    g = fG(s);
    if (s > 520) { var gm = W * 0.84; k = clamp(0.5 + 0.5 * (gm - g) / 0.004, 0, 1); g = clamp(lerp(gm, g, k) - 0.004 * k * (1 - k), 0, W); }
    prof = Math.pow(Math.max(0, 1 - Math.pow(f, fP(s))), 1 / fQ(s));
    x = (g + (W - g) * prof) * (1 + 0.045 * sstep(470, 600, s) * Math.sin(PI * Math.min(1, f * 1.05)));
    return [c + sd * x, yPx(py), zPx(pxOf(s, py))];
  }
  function N(u, phi) {
    var e = 0.0035, s = sU(Math.abs(wrapU(u))), open = fG(s) > 1e-5;
    var p0 = P(u, open ? Math.max(0, Math.min(phi - 0.01, 0.975)) : phi - 0.012), p1 = P(u, open ? Math.min(phi + 0.01, 1) : phi + 0.012);
    var n = norm(cross(sub(P(u + e, phi), P(u - e, phi)), sub(p1, p0))), p = P(u, phi);
    var r = [p[0] - fC(s), (p[1] - yPx(fYb(s))) * 0.8 + 0.001, s > 600 ? -(s - 600) / 145 * 0.04 : (s < 180 ? (180 - s) / 120 * 0.03 : 0)];
    return dot(n, r) < 0 ? neg(n) : n;
  }
  function phiPy(s, py) { var b = fYb(s), t = fYt(s); return Math.asin(clamp((b - py) / Math.max(0.5, b - t), 0, 1)) * 2 / PI; }
  function S3(u, phi, off) { var p = P(u, phi); return off ? add(p, N(u, phi), off) : p; }
  /* curva en (s,py) a partir de puntos de la foto */
  function curve(pts) { return pchip(pts.map(function (p) { return [sOf(p[0], p[1]), p[1]]; })); }

  var cEye = curve([[230, 425.5], [240, 421.5], [260, 413], [300, 396], [350, 374.5], [400, 353.5], [450, 332], [500, 311.5], [521, 303.5]]);
  var cCount = curve([[619, 466], [626, 449], [634, 438], [644, 426], [655, 411], [667, 397], [680, 388.5], [700, 377], [720, 364.5], [733.4, 355]]);
  var cStT = curve([[250, 418], [262, 410], [280, 400], [285, 402.5], [290, 406], [297, 410], [307, 411.5], [320, 409.8], [340, 402.5], [360, 395], [380, 387.5], [400, 379.5], [420, 370.5], [440, 362], [455, 357], [470, 354.8], [482, 355.2], [490, 357], [500, 360.5], [520, 371], [540, 381], [560, 389], [580, 394], [600, 397], [620, 398.3], [640, 398.6], [672, 398.6]]);
  var cStB = curve([[250, 418.1], [256, 415.5], [262, 416.5], [270, 421.5], [280, 428], [288, 432], [298, 434.5], [310, 435], [325, 432], [340, 427], [360, 419.5], [380, 412], [400, 404], [420, 397], [440, 390], [460, 384], [470, 381.5], [478, 380.6], [486, 382], [500, 389], [520, 400], [540, 410], [560, 417], [580, 421.5], [600, 424], [620, 425.5], [640, 426.2], [672, 426.2]]);
  var cQ = curve([[232, 429], [258, 436.5], [284, 445.5], [310, 441.5], [340, 437.5], [357, 436.5], [380, 437.5], [400, 440.5], [420, 444.5], [440, 450.5], [460, 459.5], [480, 471]]);

  /* ---------------- suela ---------------- */
  var fBot = pchip([[43, 517], [48, 520], [54, 525], [60, 528.5], [80, 535], [100, 539.5], [140, 545.5], [180, 549], [230, 552.5], [300, 554], [560, 553.5], [640, 552], [700, 549.5], [730, 547], [745, 543.5], [757, 541]]);
  var OFFH = pchip([[0, 0.0012], [0.06, 0.0030], [0.2, 0.0041], [0.5, 0.0048], [0.72, 0.0050], [0.80, 0.0049], [0.91, 0.0044], [1, 0.0036]]);
  var FH = { a: 0.830, b: 0.903 }; /* banda negra (fraccion de alto) */
  function F(u, h, off) {
    var e = 0.002, p = outl(u), a = outl(u - e), b = outl(u + e), tx = b[0] - a[0], tz = b[1] - a[1], l = Math.sqrt(tx * tx + tz * tz) || 1, nx = tz / l, nz = -tx / l;
    if (nx * (p[0] - CX) + nz * p[1] < 0) { nx = -nx; nz = -nz; }
    var px = pxZ(p[1] + nz * 0.004), toe = clamp(nz, 0, 1), heel = clamp(-nz, 0, 1);
    var o = OFFH(h) + 0.0014 * Math.abs(nx) - 0.0010 * toe - 0.0012 * heel - toe * 0.0030 * sstep(0.72, 1, h) - toe * 0.0008 * (1 - sstep(0, 0.3, h)) - heel * 0.0032 * (1 - sstep(0.05, 0.5, h)) - heel * 0.0028 * sstep(0.75, 1, h) + (off || 0);
    return [p[0] + nx * o, lerp(yPx(fBot(px)), yPx(fYb(px)), h), p[1] + nz * o];
  }
  function FN(u, h) {
    var e = 0.003, n = norm(cross(sub(F(u + e, h), F(u - e, h)), sub(F(u, Math.min(1, h + 0.02)), F(u, Math.max(0, h - 0.02))))), p = F(u, h);
    return dot(n, [p[0] - CX, 0, p[2]]) < 0 ? neg(n) : n;
  }

  /* ---------------- acumulador de geometria ---------------- */
  function Acc() { this.p = []; this.n = []; this.t = []; this.i = []; }
  Acc.prototype.v = function (p, n, uv) { this.p.push(p[0], p[1], p[2]); this.n.push(n[0], n[1], n[2]); this.t.push(uv[0], uv[1]); return this.p.length / 3 - 1; };
  Acc.prototype.tri = function (a, b, c) {
    var p = this.p, n = this.n, A = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]], B = [p[b * 3], p[b * 3 + 1], p[b * 3 + 2]], C = [p[c * 3], p[c * 3 + 1], p[c * 3 + 2]], k = cross(sub(B, A), sub(C, A));
    if (dot(k, k) < 1e-22) return;
    var m = [n[a * 3] + n[b * 3] + n[c * 3], n[a * 3 + 1] + n[b * 3 + 1] + n[c * 3 + 1], n[a * 3 + 2] + n[b * 3 + 2] + n[c * 3 + 2]];
    if (dot(k, m) < 0) this.i.push(a, c, b); else this.i.push(a, b, c);
  };
  /* grilla (ni+1)x(nj+1); fn(i,j) -> {p,n,uv} */
  Acc.prototype.grid = function (ni, nj, fn) {
    var ids = [], i, j, o;
    for (i = 0; i <= ni; i++) for (j = 0; j <= nj; j++) { o = fn(i, j); ids.push(this.v(o.p, o.n, o.uv || [0, 0])); }
    /* sentido de los triangulos: uno solo para toda la grilla (voto por area), asi los faldones nunca quedan dados vuelta */
    var p = this.p, n = this.n, T3 = [], vote = 0;
    function V(a, k) { return [a[k * 3], a[k * 3 + 1], a[k * 3 + 2]]; }
    function tri(a, b, c) { var A = V(p, a), k = cross(sub(V(p, b), A), sub(V(p, c), A)), l = len(k); if (l < 1e-12) return; T3.push(a, b, c); vote += dot(k, add(add(V(n, a), V(n, b), 1), V(n, c), 1)); }
    for (i = 0; i < ni; i++) for (j = 0; j < nj; j++) { var a = ids[i * (nj + 1) + j], b = ids[i * (nj + 1) + j + 1], c = ids[(i + 1) * (nj + 1) + j], d = ids[(i + 1) * (nj + 1) + j + 1]; tri(a, c, b); tri(b, c, d); }
    for (i = 0; i < T3.length; i += 3) if (vote < 0) this.i.push(T3[i], T3[i + 2], T3[i + 1]); else this.i.push(T3[i], T3[i + 1], T3[i + 2]);
  };
  /* grilla con normales calculadas, orientadas por ref(p) */
  Acc.prototype.auto = function (ni, nj, pos, uvf, ref, closeJ) {
    var G = [], i, j;
    for (i = 0; i <= ni; i++) { G[i] = []; for (j = 0; j <= nj; j++) G[i][j] = pos(i, j); }
    this.grid(ni, nj, function (i, j) {
      var jm = closeJ && j === 0 ? nj - 1 : Math.max(0, j - 1), jp = closeJ && j === nj ? 1 : Math.min(nj, j + 1);
      var a = sub(G[Math.min(ni, i + 1)][j], G[Math.max(0, i - 1)][j]), b = sub(G[i][jp], G[i][jm]);
      if (len(b) < 1e-7) { var q = i > ni / 2 ? i - 1 : i + 1; b = sub(G[q][jp], G[q][jm]); }
      var n = norm(cross(a, b)); if (dot(n, ref(G[i][j], i, j)) < 0) n = neg(n);
      return { p: G[i][j], n: n, uv: uvf(G[i][j], i, j) };
    });
  };
  Acc.prototype.build = function () {
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(this.t, 2));
    g.setIndex(this.i); g.computeBoundingSphere(); return g;
  };

  /* longitudes para UV en metros */
  var AU = (function () { var t = [], n = 240, i, p = null, q, l = 0; for (i = 0; i <= n; i++) { q = P(i / n, 0.3); if (p) l += len(sub(q, p)); t.push(l); p = q; } return function (u) { var a = Math.abs(wrapU(u)) * n, k = Math.min(n - 1, Math.floor(a)); return lerp(t[k], t[k + 1], a - k) * (u < 0 ? -1 : 1); }; })();
  var AVc = {};
  function AV(u, phi) {
    var k = Math.round(Math.abs(wrapU(u)) * 200), t = AVc[k], i, p, q, l;
    if (!t) { t = []; l = 0; p = null; for (i = 0; i <= 20; i++) { q = P(k / 200, i / 20); if (p) l += len(sub(q, p)); t.push(l); p = q; } AVc[k] = t; }
    var a = clamp(phi, 0, 1) * 20; k = Math.min(19, Math.floor(a)); return lerp(t[k], t[k + 1], a - k);
  }

  /* ---------------- construccion ---------------- */
  function build(detail) {
    var hi = detail === 'high', A = {}, names = ['canvas', 'suede', 'collar', 'lining', 'cream', 'stripe', 'tongue', 'insole', 'foxing', 'bumper', 'band', 'gum', 'tab', 'lace', 'hole', 'stitch', 'perf'], i;
    names.forEach(function (n) { A[n] = new Acc(); });
    var mid = detail === 'mid'; /* mid: grilla intermedia, para el personaje en pantalla */
    function Q(a, b) { return hi ? a : (mid ? Math.max(b, Math.round(b + (a - b) * 0.16)) : b); }
    function surf(u, phi, off) { var n = N(u, phi), p = P(u, phi); return { p: off ? add(p, n, off) : p, n: n, uv: [AU(u), AV(u, phi)] }; }
    function uList(a, b, n) { var r = [], i; for (i = 0; i <= n; i++) r.push(lerp(a, b, i / n)); return r; }

    /* corte base: anillo completo, con columnas extra donde la silueta cambia rapido */
    var us = uList(0, 1, Q(76, 16));
    (hi ? [237, 239, 241, 243.5, 246, 250, 497, 499.5, 505] : [237, 246, 270, 497, 520]).forEach(function (s) { us.push(uS(s)); });
    us.sort(function (a, b) { return a - b; });
    var ring = us.slice(1).reverse().map(function (x) { return -x; }).concat(us), nph = Q(20, 4);
    A.canvas.grid(ring.length - 1, nph, function (i, j) { var u = ring[i] || 1e-6, s = sU(Math.abs(u)); return surf(u, j / nph, -0.0008 * (1 - sstep(515, 600, s)) * (fG(s) < 1e-5 ? 1 : Math.min(1, (1 - j / nph) * 8))); });

    /* parche de P: u en la lista, phi entre fa(s) y fb(s), borde redondeado y faldon que se hunde en la base */
    function patch(acc, l, fa, fb, nf, off, o) {
      o = o || {}; var ni = l.length - 1, b = o.bev || 0.05, rows = [[0, -0.0007], [0, off * 0.9]], j;
      if (hi) rows.push([b, off]);
      for (j = 1; j < nf; j++) rows.push([j / nf, off]);
      if (hi) rows.push([1 - b, off]);
      rows.push([1, off * 0.9]); rows.push([1, -0.0007]);
      if (o.ridge) { rows = [[0, off]]; for (j = 1; j <= nf; j++) rows.push([j / nf, off]); }
      acc.grid(ni + 2, rows.length - 1, function (i, j) {
        var u = l[clamp(i - 1, 0, ni)], s = sU(Math.abs(wrapU(u))), a = fa(s), c = Math.max(a, fb(s)), r = rows[j];
        return surf(u, lerp(a, c, r[0]), i === 0 || i === ni + 2 ? -0.0007 : r[1]);
      });
    }
    function zero() { return 0; } function one() { return 1; }
    function both(fn) { fn(1); fn(-1); }
    function uRange(s0, s1, n, sd) { return uList(0, 1, n).map(function (t) { return sd * uS(lerp(s0, s1, t)); }); }
    function fr(c) { return function (s) { return phiPy(s, c(s)); }; }
    var D = { q: 0.0005, st: 0.0009, eye: 0.0015, cap: 0.0012, ct: 0.0016 }, uC = uS(sOf(619, 466));
    both(function (sd) { patch(A.suede, uList(sd * 1e-5, sd * uS(236.5), Q(26, 7)), zero, one, Q(12, 4), D.cap, { ridge: 1 }); });
    patch(A.suede, uList(uC, 2 - uC, Q(54, 14)), zero, fr(cCount), Q(8, 2), D.ct);
    both(function (sd) {
      patch(A.suede, uRange(234, 521, Q(52, 10), sd), fr(cEye), one, Q(6, 2), D.eye, { bev: 0.04 });
      patch(A.stripe, uRange(256, sOf(671, 412), Q(64, 16), sd), fr(cStB), fr(cStT), Q(3, 1), D.st, { bev: 0.07 });
      patch(A.canvas, uRange(234, 480, Q(32, 6), sd), zero, fr(cQ), Q(3, 1), D.q);
    });

    /* ---- forro: anillo interior cerrado y borde acolchado ---- */
    function thick(s) { return lerp(0.0020, 0.0078, sstep(488, 560, s)); }
    function inner(u, phi) {
      var s = sU(Math.abs(wrapU(u))), n = N(u, phi), t = thick(s), m = N(u, Math.min(phi, 0.6)), hl = Math.sqrt(m[0] * m[0] + m[2] * m[2]) || 1;
      if (s < 150) t = Math.min(t, 0.3 * (yPx(fYt(s)) - yPx(fYb(s))) + 0.0002);
      return add(P(u, phi), norm(mix(n, [m[0] / hl, 0, m[2] / hl], sstep(485, 540, s))), -t);
    }
    var nin = Q(10, 2), FLOOR = 0.0275, liA = ring;
    A.lining.auto(liA.length - 1, nin + 1, function (i, j) {
      var u = liA[i] || 1e-6, b; if (j) return inner(u, (j - 1) / nin); b = inner(u, 0); return [b[0], Math.min(FLOOR - 0.002, b[1]), b[2]];
    }, function (p) { return [p[2], p[1]]; }, function (p, i, j) { return neg(N(liA[i] || 1e-6, clamp((j - 1) / nin, 0, 1))); });
    (function () {
      var nk = Q(6, 2), l1 = us.filter(function (u) { return sU(u) >= 236.9 && sU(u) <= 505.1; }), bk = us.filter(function (u) { return sU(u) >= 504.9; });
      if (!hi) bk = us.filter(function (u) { return sU(u) >= 496.9; });
      function rim(acc, l) {
        acc.auto(l.length - 1, nk, function (i, j) { var u = l[i], s = sU(Math.abs(wrapU(u))), k = j / nk, m = mix(P(u, 1), inner(u, 1), (1 - Math.cos(PI * k)) / 2); m[1] += Math.sin(PI * k) * thick(s) * lerp(0.1, 0.24, sstep(500, 560, s)); return m; },
          function (p) { return [p[2], p[0]]; }, function (p, i, j) { var n = N(l[i], 0.6), c = Math.cos(PI * j / nk); return [n[0] * c, Math.max(0.2, n[1]) * 0.5 + Math.sin(PI * j / nk), n[2] * c]; });
      }
      rim(A.cream, l1); rim(A.cream, l1.map(function (u) { return -u; }));
      rim(A.collar, bk.concat(bk.slice(0, -1).reverse().map(function (u) { return 2 - u; })));
    })();
    /* plantilla */
    (function () {
      var ni = Q(36, 10), nj = Q(8, 2);
      A.insole.grid(ni, nj, function (i, j) {
        var u = lerp(0.12, 0.995, i / ni), p = mix(inner(-u, 0), inner(u, 0), lerp(-0.02, 1.02, j / nj)), e = Math.abs(j / nj * 2 - 1);
        p[1] = FLOOR + 0.0018 * e * e * e * e; return { p: p, n: [0, 1, 0], uv: [0.5 - (p[0] - CX) / 0.09, (p[2] + 0.15) / 0.2] };
      });
    })();

    /* ---- lengueta: bloque cerrado con espesor, arqueado ---- */
    var tC = pchip([[226, 412], [250, 397], [300, 361.5], [340, 336.5], [380, 311], [400, 293], [412, 278.5], [424, 265.5], [436, 255], [448, 246.5], [460, 240.2], [468, 236], [474, 233.6], [478, 234.4]]);
    var tW = pchip([[226, 0.013], [250, 0.0165], [300, 0.0200], [380, 0.0235], [440, 0.0262], [478, 0.0262]]), tDr = pchip([[226, 0.0035], [300, 0.0075], [380, 0.0095], [420, 0.0125], [450, 0.0145], [478, 0.0150]]), tTh = 0.0042;
    function tong(v, w) {
      var px = lerp(226, 478, v), r = sstep(0.93, 1, v), d = Math.pow(Math.abs(w), 2.1);
      return [w * tW(px) * (1 - 0.10 * r * r), yPx(tC(px)) - tDr(px) * d, zPx(px) - 0.0070 * d * sstep(395, 470, px)];
    }
    function tongN(v, w) { var e = 0.01, n = norm(cross(sub(tong(Math.min(1, v + e), w), tong(Math.max(0, v - e), w)), sub(tong(v, w + e), tong(v, w - e)))); return n[1] < 0 ? neg(n) : n; }
    (function () {
      var nv = Q(28, 5), nw = Q(12, 4), nr = Q(4, 2), col = 2 * (nw + nr), ns = nv + Q(4, 2);
      function sec(v, j, capk) {
        var w, t = 0, a = null, n, p, th = tTh * capk;
        if (j <= nw) w = -1 + 2 * j / nw; else if (j < nw + nr) { w = 1; a = (j - nw) / nr * PI; } else if (j <= 2 * nw + nr) { w = 1 - 2 * (j - nw - nr) / nw; t = 1; } else { w = -1; a = (2 * nw + 2 * nr - j) / nr * PI; }
        n = tongN(v, clamp(w, -0.97, 0.97)); p = tong(v, w * 0.93);
        if (a === null) return add(p, n, t ? -tTh / 2 - th / 2 : -tTh / 2 + th / 2);
        return add(add(p, n, -tTh / 2 + Math.cos(a) * th / 2), norm(sub(tong(v, w), tong(v, w * 0.9))), Math.sin(a) * tTh * 0.5 * capk);
      }
      A.tongue.auto(ns, col, function (i, j) {
        if (i <= nv) return sec(i / nv, j, 1);
        var q = (i - nv) / (ns - nv), d = norm(sub(tong(1, 0), tong(0.97, 0)));
        return add(sec(1, j, Math.cos(q * PI / 2)), [0, d[1], d[2]], Math.sin(q * PI / 2) * tTh * 0.5);
      }, function (p) { return [p[0], p[2] * 1.3]; }, function (p, i) {
        var v = Math.min(1, i / nv), w = clamp(p[0] / tW(lerp(226, 478, v)), -0.93, 0.93), r = sub(p, add(tong(v, w), tongN(v, w), -tTh / 2));
        return i > nv ? add(r, sub(tong(1, w), tong(0.96, w)), 0.2 * (i - nv)) : r;
      }, true);
    })();

    /* ---- cordones ---- */
    var EY = [[262, 393], [290, 380], [319, 366], [349, 352.5], [379, 339.5], [411, 327], [444, 311.5], [478, 294]];
    function ribbon(acc, pts, nrms, w0, t0, seg, sides) { /* puntas redondeadas: la cinta se afina al entrar al ojal */
      var n = pts.length, f = [], i, L = 0;
      function at(k) { return pts[clamp(k, 0, n - 1)]; }
      function cr(a, b, c, d, x) { return [0, 1, 2].map(function (q) { return 0.5 * (2 * b[q] + (c[q] - a[q]) * x + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * x * x + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * x * x * x); }); }
      for (i = 0; i <= seg; i++) { var q = i / seg, x = (q - (seg > 10 ? 0.11 : 0) * Math.sin(2 * PI * q)) * (n - 1), k = Math.min(n - 2, Math.floor(x)); f.push({ c: cr(at(k - 1), at(k), at(k + 1), at(k + 2), x - k), n: norm(mix(nrms[k], nrms[k + 1], sstep(0, 1, x - k))) }); }
      for (i = 0; i <= seg; i++) { var tg = norm(sub(f[Math.min(seg, i + 1)].c, f[Math.max(0, i - 1)].c)), b = norm(cross(tg, f[i].n)); f[i].b = b; f[i].n = norm(cross(b, tg)); if (i) L += len(sub(f[i].c, f[i - 1].c)); f[i].l = L; }
      acc.grid(seg, sides, function (i, j) {
        var a = j / sides * 2 * PI, en = clamp(Math.min(i, seg - i) / seg * 11, 0, 1), k = Math.sqrt(1 - (1 - en) * (1 - en)), w = w0 * (0.15 + 0.85 * k), t = t0 * (0.1 + 0.9 * k), ca = Math.cos(a), sa = Math.sin(a), q = f[i], cx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.62) * w / 2, cy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.8) * t / 2;
        return { p: add(add(q.c, q.b, cx), q.n, cy), n: norm(add(add([0, 0, 0], q.b, ca * 0.45), q.n, sa)), uv: [q.l, j / sides * 0.016] };
      });
    }
    function laceCtr(px, up) { var v = clamp((px - 226) / 252, 0, 1); return add(tong(v, 0), tongN(v, 0), up); }
    (function () {
      var LW = 0.0084, LT = 0.0021, seg = Q(20, 6), sides = Q(8, 4), k;
      function eye(k, sd) { var s = EY[k][0], u = sd * uS(s), ph = phiPy(s, EY[k][1]); return { u: u, p: P(u, ph), n: N(u, ph), e: N(u, 0.93) }; }
      function edge(px, sd, up, inn) { var u = sd * uS(px), p = add(P(u, 1), N(u, 0.93), up); p[0] -= sd * inn; return p; }
      for (k = 0; k < 7; k++) both(function (sd) {
        var px = EY[k][0], a = eye(k, sd), b = eye(Math.max(0, k - 1), -sd), ti = tongN(clamp((px - 226) / 252, 0, 1), 0), hole = add(a.p, a.n, 0.0022), out = add(a.p, a.n, 0.0031);
        if (!k) { /* barra recta de abajo */
          if (sd < 0) return;
          ribbon(A.lace, [hole, out, edge(px - 3, 1, 0.0036, 0), laceCtr(px - 7, 0.0030), edge(px - 3, -1, 0.0036, 0), add(b.p, b.n, 0.0031), add(b.p, b.n, 0.0022)], [a.n, a.n, a.e, ti, b.e, b.n, b.n], LW, LT, seg + 8, sides); return;
        }
        /* entra al ojal k por arriba, cruza el centro y pasa por debajo de la ojalera opuesta a la altura de k-1 */
        var over = (k % 2 ? sd : -sd) > 0 ? 0.0024 : 0, px2 = Math.max(247, px - 35), ed = edge(px - 11, sd, 0.0036, 0), mid = laceCtr(px - 27, 0.0024 + over), m3 = mix(ed, mid, 0.55); m3[1] += 0.0006;
        ribbon(A.lace, [hole, out, ed, m3, mid, edge(px2 + 4, -sd, 0.0006, 0.0046), edge(px2, -sd, -0.0034, 0.0005)], [a.n, a.n, a.e, norm(mix(a.e, ti, 0.6)), ti, norm(mix(b.e, ti, 0.6)), norm(mix(b.e, ti, 0.5))], LW, LT, seg, sides);
      });
      both(function (sd) {
        var e = eye(7, sd), p = add(e.p, e.n, D.eye + 0.00015), a = norm(cross(e.n, [0, 1, 0])), b = cross(a, e.n), m = Q(12, 6);
        A.hole.grid(2, m, function (i, j) { var t = j / m * 2 * PI, r = [0, 0.0017, 0.0027][i]; return { p: add(add(add(p, a, Math.cos(t) * r), b, Math.sin(t) * r), e.n, [0, 0.0002, -0.0003][i]), n: e.n }; });
      });
    })();

    /* ---- suela ---- */
    var nu = Q(112, 30), arc = [0];
    function uo(i) { return -1 + 2 * i / nu; }
    for (i = 1; i <= nu; i++) { var o1 = outl(uo(i - 1)), o2 = outl(uo(i)); arc[i] = arc[i - 1] + Math.hypot(o2[0] - o1[0], o2[1] - o1[1]); }
    function AUo(u) { var x = (u + 1) / 2 * nu, k = clamp(Math.floor(x), 0, nu - 1); return lerp(arc[k], arc[k + 1], x - k); }
    function foxRows(acc, rows) { acc.grid(nu, rows.length - 1, function (i, j) { var u = uo(i), r = rows[j], p = F(u, r[0], r[1] === -0.0085 ? lerp(-0.0085, -0.003, sstep(0.15, 0.4, Math.abs(u))) : r[1] || 0), n = FN(u, r[0]); if (r[2]) n = norm(add(n, r[2], 1.4)); return { p: p, n: n, uv: [arc[i], p[1]] }; }); }
    foxRows(A.foxing, hi ? [[0, -0.004, [0, -2, 0]], [0, 0, [0, -0.8, 0]], [0.03, 0.0004], [0.12], [0.4], [0.7], [0.77], [0.79, 0.0004], [0.82, 0.0004], [FH.a, 0.0001]] : [[0, -0.004, [0, -2, 0]], [0, 0], [0.3], [FH.a, 0.0001]]);
    foxRows(A.band, hi ? [[FH.a, 0.0001], [FH.a, 0.0005], [FH.b, 0.0005], [FH.b, 0.0001]] : [[FH.a, 0.0001], [FH.b, 0.0001]]);
    foxRows(A.foxing, hi ? [[FH.b, 0.0001], [0.915, 0.0003], [0.96, 0.0003], [0.992, -0.0003, [0, 0.7, 0]], [1.004, -0.0016, [0, 2, 0]], [0.99, -0.0085, [0, 2, 0]]] : [[FH.b, 0.0001], [0.99, 0, [0, 0.8, 0]], [0.99, -0.0085, [0, 2, 0]]]);
    if (hi || mid) (function () { /* puntera de goma texturada */
      var ni = Q(56, 14), hs = hi ? [0.004, 0.02, 0.2, 0.4, 0.58, 0.72, 0.79, 0.815] : [0.01, 0.4, 0.815], eS = pchip([[0, 305], [0.2, 299], [0.4, 291], [0.58, 282], [0.72, 265], [0.80, 242], [0.82, 236]]);
      A.bumper.grid(ni + 2, hs.length + 1, function (i, j) {
        var h = hs[clamp(j - 1, 0, hs.length - 1)], u = (clamp((i - 1) / ni, 0, 1) * 2 - 1) * Math.acos(clamp(zPx(eS(h)) / 0.146, -1, 1)) / PI, sk = i === 0 || i === ni + 2 || j === 0 || j === hs.length + 1, p = F(u, h, sk ? -0.0004 : 0.0010);
        return { p: p, n: FN(u, h), uv: [AUo(u), p[1]] };
      });
    })();
    (function () { /* etiqueta roja del talon */
      var ni = Q(16, 4), nj = Q(4, 1), ue = 0; while (ue < 0.3 && Math.abs(outl(1 - ue)[0] - CX) < 0.0160) ue += 0.0005;
      A.tab.grid(ni + 2, nj + 2, function (i, j) {
        var ii = clamp(i - 1, 0, ni), jj = clamp(j - 1, 0, nj), sk = ii !== i - 1 || jj !== j - 1, h = lerp(0.16, 0.60, jj / nj), x = (ii / ni * 2 - 1), uu = 1 - x * ue;
        return { p: F(uu, h, sk ? -0.0003 : 0.0009), n: FN(uu, h), uv: [1 - ii / ni, jj / nj] };
      });
    })();
    (function () { /* goma de abajo */
      var ni = Q(64, 16), nj = Q(8, 2);
      A.gum.grid(ni, nj, function (i, j) {
        var a = i / ni, p = mix(F(-a, 0, -0.0018), F(a, 0, -0.0018), j / nj); p[1] += 0.0006;
        return { p: p, n: [0, -1, 0], uv: [(p[0] - CX) / 0.12 + 0.5, (p[2] + 0.15) / 0.3] };
      });
    })();

    /* ---- costuras: puntadas en relieve (high) o cinta punteada (low) ---- */
    function stitchLine(pts, o) {
      o = o || {}; var acc = o.acc || A.stitch, pitch = o.pitch || 0.0034, L = o.len || 0.0025, w = o.w || 0.0009, h = o.h || 0.0005, i, acu = [0];
      for (i = 1; i < pts.length; i++) acu[i] = acu[i - 1] + len(sub(pts[i].p, pts[i - 1].p));
      var tot = acu[acu.length - 1], n = Math.max(1, Math.round(tot / pitch));
      function at(d) { var k = 0, t; d = clamp(d, 0, tot); while (k < pts.length - 2 && acu[k + 1] < d) k++; t = (d - acu[k]) / ((acu[k + 1] - acu[k]) || 1); return { p: mix(pts[k].p, pts[k + 1].p, t), n: norm(mix(pts[k].n, pts[k + 1].n, t)) }; }
      if (!hi) {
        var m = o.low || 6;
        acc.grid(m, 1, function (i, j) { var d = tot * i / m, a = at(d), t = norm(sub(at(Math.min(tot, d + 0.001)).p, at(Math.max(0, d - 0.001)).p)); return { p: add(add(a.p, a.n, 0.0006), norm(cross(a.n, t)), (j - 0.5) * w * 1.1), n: a.n, uv: [d / pitch, j] }; });
        return;
      }
      for (i = 0; i < n; i++) {
        var d = (i + 0.5) * tot / n, c = at(d), a = at(d - L / 2), b = at(d + L / 2), t = norm(sub(b.p, a.p)), s = norm(cross(c.n, t)), id = [], q;
        for (q = 0; q < 2; q++) [[-1, 0], [-0.5, 1], [0.5, 1], [1, 0]].forEach(function (z) { id.push(acc.v(add(add(add((q ? b : a).p, s, z[0] * w / 2), c.n, z[1] ? h : -0.0002), t, z[1] ? (q ? -1 : 1) * 0.0003 : 0), norm(add(add(c.n, s, z[1] ? z[0] * 0.5 : z[0] * 0.9), t, (q ? 1 : -1) * 0.3)), [0.5, 0.5])); });
        for (q = 0; q < 3; q++) { acc.tri(id[q], id[q + 1], id[q + 4]); acc.tri(id[q + 1], id[q + 5], id[q + 4]); }
        acc.tri(id[0], id[1], id[2]); acc.tri(id[0], id[2], id[3]); acc.tri(id[4], id[5], id[6]); acc.tri(id[4], id[6], id[7]);
      }
    }
    function onS(fn, off, m) { var r = [], i, q; for (i = 0; i <= m; i++) { q = fn(i / m); r.push({ p: S3(q[0], q[1], off), n: N(q[0], q[1]) }); } return r; }
    function sideLine(pts, off, sd, o) { var f = curve(pts), a = sOf(pts[0][0], pts[0][1]), l = pts[pts.length - 1], b = sOf(l[0], l[1]); stitchLine(onS(function (t) { var s = lerp(a, b, t); return [sd * uS(s), phiPy(s, f(s))]; }, off, 80), o); }
    [[222.5, 228], [231, 233.5]].forEach(function (c) { /* puntera: dos filas que cruzan por arriba */
      stitchLine(onS(function (t) { var ph = 0.03 + 0.97 * (1 - Math.abs(2 * t - 1)); return [(t < 0.5 ? 1 : -1) * uS(lerp(c[0], c[1], sstep(0.6, 1, ph))), ph]; }, D.cap, 100), { low: 10 });
    });
    both(function (sd) {
      sideLine([[237, 421], [260, 411], [300, 394], [350, 372.5], [400, 351], [450, 329.5], [500, 308], [514, 302]], D.eye, sd, { low: 10 });
      if (hi) {
        stitchLine(onS(function (t) { var s = lerp(252, 497, t); return [sd * uS(s), phiPy(s, fYt(s) + 4.5 + (s < 300 ? 2 : 0))]; }, D.eye, 90));
        stitchLine(onS(function (t) { var s = lerp(498, 515, t); return [sd * uS(s), phiPy(s, lerp(276, 299, t))]; }, D.eye, 20));
        [[cStT, 5.2, 290, 664], [cStB, -5.2, 272, 648]].forEach(function (c) { stitchLine(onS(function (t) { var s = lerp(c[2], sOf(c[3], 410), t); return [sd * uS(s), phiPy(s, c[0](s) + c[1])]; }, D.st - 0.0002, 110), { acc: A.perf, pitch: 0.0062, len: 0.0016, w: 0.0007, h: 0.0003 }); });
      }
      sideLine([[237, 434], [260, 441], [284, 450], [310, 446], [340, 442], [357, 441], [380, 442], [400, 445], [420, 449], [440, 455], [460, 464], [474, 471]], D.q, sd, { low: 6 });
      sideLine([[237, 440.5], [260, 448], [283, 455.5], [310, 451.5], [340, 448], [357, 447.3], [380, 449], [400, 453], [430, 460], [458, 471]], D.q, sd, { low: 6 });
      sideLine([[475, 322], [488, 341], [500, 358]], 0.0001, sd, { low: 2 });
      stitchLine(onS(function (t) { return [1 - sd * 0.0135, phiPy(744, lerp(350, 323, t))]; }, 0.0001, 16), { low: 2 });
    });
    [[[627, 464], [640, 440], [655, 420.5], [668, 403.5], [680, 395], [700, 383], [720, 370.5], [734, 361]], [[636.5, 464], [650, 440], [662, 424], [672, 410.5], [685, 400], [700, 391], [720, 378], [735, 369.5]]].forEach(function (c) { /* talonera: doble fila corrida */
      var f = curve(c), a = uS(sOf(c[0][0], c[0][1]));
      stitchLine(onS(function (t) { var u = lerp(a, 2 - a, t), s = sU(Math.abs(wrapU(u))); return [u, phiPy(s, f(s))]; }, D.ct, 160), { low: 12 });
    });
    if (hi) {
      stitchLine((function () { var r = [], i, u, n, a = uS(530); for (i = 0; i <= 120; i++) { u = lerp(a, 2 - a, i / 120); n = N(u, 0.8); r.push({ p: add(inner(u, 0.8), n, -0.0002), n: neg(n) }); } return r; })());
      [1, -1].forEach(function (f) { var r = [], i, w, n; for (i = 0; i <= 70; i++) { w = lerp(-0.86, 0.86, i / 70); n = tongN(0.955, w); r.push({ p: add(tong(0.955, w), n, f > 0 ? 0 : -tTh), n: f > 0 ? n : neg(n) }); } stitchLine(r); });
      both(function (sd) { var r = [], i, v, n; for (i = 0; i <= 30; i++) { v = lerp(0.5, 0.95, i / 30); n = tongN(v, sd * 0.84); r.push({ p: add(tong(v, sd * 0.84), n, -tTh), n: neg(n) }); } stitchLine(r); });
    }

    var out = [], tris = 0;
    names.forEach(function (n) { if (!A[n].i.length) return; out.push({ name: n, geo: A[n].build() }); tris += A[n].i.length / 3; });
    return { parts: out, tris: tris };
  }

  /* ---------------- texturas ---------------- */
  function cv(w, h) { var c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function tex(c, srgb, r) { var t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (srgb) t.colorSpace = T.SRGBColorSpace; if (r) t.repeat.set(r, r); return t; }
  function nrmFrom(H, w, h, k) {
    var c = cv(w, h), x = c.getContext('2d'), d = x.createImageData(w, h), i, j;
    for (j = 0; j < h; j++) for (i = 0; i < w; i++) {
      var dx = (H[j * w + (i + 1) % w] - H[j * w + (i + w - 1) % w]) * k, dy = (H[((j + 1) % h) * w + i] - H[((j + h - 1) % h) * w + i]) * k, l = Math.sqrt(dx * dx + dy * dy + 1), o = (j * w + i) * 4;
      d.data[o] = 127.5 - 127.5 * dx / l; d.data[o + 1] = 127.5 + 127.5 * dy / l; d.data[o + 2] = 127.5 + 127.5 / l; d.data[o + 3] = 255;
    }
    x.putImageData(d, 0, 0); return c;
  }
  function noise(w, seed, n) {
    var r = rng(seed), g = [], i; for (i = 0; i < n * n; i++) g.push(r());
    function q(a, b) { return g[((b % n + n) % n) * n + (a % n + n) % n]; }
    return function (x, y) { x = x / w * n; y = y / w * n; var i0 = Math.floor(x), j0 = Math.floor(y), fx = x - i0, fy = y - j0; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); return lerp(lerp(q(i0, j0), q(i0 + 1, j0), fx), lerp(q(i0, j0 + 1), q(i0 + 1, j0 + 1), fx), fy); };
  }
  function tile(kind, S) {
    var H = new Float32Array(S * S), c = cv(S, S), x = c.getContext('2d'), d = x.createImageData(S, S), i, j, r = rng(7), n1 = noise(S, 3, 8), n2 = noise(S, 5, 32), n3 = noise(S, 9, 96), v, h, o;
    for (j = 0; j < S; j++) for (i = 0; i < S; i++) {
      if (kind === 'weave') { var a = i / S * 32, b = j / S * 32, ov = (Math.floor(a) + Math.floor(b)) % 2; h = (ov ? 0.65 : 0.35) * Math.sin(PI * (b % 1)) + (ov ? 0.35 : 0.65) * Math.sin(PI * (a % 1)); v = 168 + 62 * h + 22 * (n1(i, j) - 0.5) + 18 * (r() - 0.5); }
      else if (kind === 'suede') { var f = n2(i, j) * 0.35 + n3(i, j) * 0.45 + n1(i, j) * 0.2; h = f + 0.5 * r(); v = 105 + 230 * (f - 0.5) + 120 * (r() - 0.4); }
      else if (kind === 'leather') { h = n2(i, j) * 0.5 + n3(i, j) * 0.5; v = 246 + 8 * (h - 0.5); }
      else if (kind === 'rubber') { h = n3(i, j) * 0.6 + 0.4 * r(); v = 250 + 4 * (h - 0.5); }
      else if (kind === 'hatch') { var m = S / 8, p1 = Math.abs((((i + j) / m) % 1) - 0.5) * 2, p2 = Math.abs((((i - j + S) / m) % 1) - 0.5) * 2; h = Math.min(1, Math.min(p1, p2) * 2.2); v = 218 + 34 * h; }
      else { var b2 = S / 8, k = Math.floor(j / b2), q = (i / b2 + (k % 2 ? 0.5 : 0) + (j % b2) / b2 * 0.5) % 1; h = Math.sin(PI * q) * 0.7 + 0.3 * Math.sin(PI * (j % b2) / b2); v = 232 + 20 * h; }
      H[j * S + i] = h; v = clamp(v, 0, 255); o = (j * S + i) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = v; d.data[o + 3] = 255;
    }
    x.putImageData(d, 0, 0); return { c: c, H: H, S: S };
  }
  function outsole(hi) {
    var W = hi ? 820 : 410, HH = W * 2.5, k = W / (0.12 / SX), c = cv(W, HH), x = c.getContext('2d'), hc = cv(W, HH), y = hc.getContext('2d'), r = rng(4), i, j;
    x.fillStyle = '#a85a29'; x.fillRect(0, 0, W, HH); y.fillStyle = '#fff'; y.fillRect(0, 0, W, HH);
    /* X = px desde el eje (lateral +), d = px desde la punta */
    function cxp(X) { return W / 2 + X * k; } function cyp(d) { return (0.004 / SX + d) * k; }
    function pathIn(g, m) {
      var d; function w(K, d) { return Math.max(1, K(d) * capF((d - m) * 701 / (701 - 2 * m)) - m); }
      g.beginPath(); for (d = m; d <= 701 - m; d += 2) g.lineTo(cxp(w(KL, d)), cyp(d)); for (d = 701 - m; d >= m; d -= 2) g.lineTo(cxp(-w(KM, d)), cyp(d)); g.closePath();
    }
    [x, y].forEach(function (g, q) {
      g.save(); pathIn(g, 11); g.clip(); g.fillStyle = q ? '#ddd' : '#b4632c'; g.fillRect(0, 0, W, HH);
      function pit(pts) {
        g.beginPath(); pts.forEach(function (p) { g.lineTo(cxp(p[0]), cyp(p[1])); }); g.closePath();
        g.fillStyle = q ? '#000' : '#742f12'; g.fill(); if (!q) { g.lineWidth = 2.2 * k; g.strokeStyle = '#a9622f'; g.stroke(); }
      }
      function dia(X, d) { pit([[X - 17.5, d + 1], [X - 2, d - 13.2], [X + 17.5, d - 1], [X + 2, d + 13.2]]); }
      function hex(X, d, R) { var p = [], t; for (t = 0; t < 6; t++) p.push([X + R * Math.sin(t * PI / 3), d + R * Math.cos(t * PI / 3)]); pit(p); }
      for (i = -8; i <= 8; i++) for (j = 0; j < 40; j++) { var X = i * 48 + (j % 2 ? 24 : 0), d = 8 + j * 19.5 + X * 0.10; if (d < 118 - X * 0.05 || d > 338 + X * 0.02) dia(X, d); }
      for (i = -8; i <= 8; i++) for (j = 0; j < 12; j++) {
        var X2 = i * 25.5, d2 = 133 + j * 28 + (i % 2 ? 14 : 0) + X2 * 0.06; if (d2 > 340) continue; hex(X2, d2, 8.6);
        [-8.5, 8.5].forEach(function (o) { pit([[X2 + o, d2 + 9.4], [X2 + o - 3.6, d2 + 16.4], [X2 + o + 3.6, d2 + 16.4]]); });
      }
      g.restore();
    });
    var im = y.getImageData(0, 0, W, HH).data, H = new Float32Array(W * HH), B = new Float32Array(W * HH), a, b, s, R = hi ? 2 : 1, n;
    for (a = 0; a < H.length; a++) H[a] = im[a * 4] / 255;
    for (b = R; b < HH - R; b++) for (a = R; a < W - R; a++) { s = 0; n = 0; for (i = -R; i <= R; i++) for (j = -R; j <= R; j++) { s += H[(b + j) * W + a + i]; n++; } B[b * W + a] = s / n; }
    var id = x.getImageData(0, 0, W, HH); /* luz horneada suave en las paredes del relieve */
    for (b = 3; b < HH - 3; b++) for (a = 3; a < W - 3; a++) { var sh = (B[(b - 3) * W + a - 1] - B[(b + 3) * W + a + 1]) * 60 + (r() - 0.5) * 8, o = (b * W + a) * 4; id.data[o] -= sh; id.data[o + 1] -= sh * 0.8; id.data[o + 2] -= sh * 0.6; }
    x.putImageData(id, 0, 0);
    return { c: c, n: nrmFrom(B, W, HH, 2.6) };
  }

  var MAT = {}, GEO = {};
  function loadImg(url, fn) { return new Promise(function (res) { var im = new Image(); im.onload = function () { fn(im); res(true); }; im.onerror = function () { res(false); }; im.src = url; }); }
  function shared(detail, logoUrl, insUrl) {
    if (MAT[detail]) return MAT[detail];
    var hi = detail === 'high', M = {}, wait = [];
    logoUrl = (logoUrl || 'assets/brand/vans-off-the-wall-blanco.svg').replace('off-the-wall-blanco.png', 'off-the-wall-blanco.svg');
    insUrl = insUrl || logoUrl.replace(/[^\/]*$/, '') + 'vans-logo-negro.png';
    function std(o) { return new T.MeshStandardMaterial(o); }
    function tm(kind, mm, col, rough, nk, ns) { var t = tile(kind, hi ? (kind === 'suede' ? 512 : 256) : 128), o = { color: col, map: tex(t.c, true, 1 / mm), roughness: rough, metalness: 0 }; if (hi) { o.normalMap = tex(nrmFrom(t.H, t.S, t.S, nk), false, 1 / mm); o.normalScale = new T.Vector2(ns, ns); } return std(o); }
    M.canvas = M.collar = M.tongue = tm('weave', 0.020, 0x2f2f30, 0.88, 1.5, 0.9);
    M.suede = tm('suede', 0.030, 0x303031, 1.0, 2.2, 1.0); M.suede.envMapIntensity = 0.5;
    M.lining = std({ color: 0x121213, roughness: 0.62, side: T.DoubleSide });
    M.cream = std({ color: 0x3a3833, roughness: 0.8 });
    M.stripe = tm('leather', 0.012, 0xf1f1ee, 0.5, 0.8, 0.35);
    M.foxing = tm('rubber', 0.02, 0xf3f4f6, 0.55, 0.5, 0.3); M.foxing.side = T.DoubleSide;
    M.bumper = tm('hatch', 0.0135, 0xeef0f3, 0.55, 1.2, 0.8);
    M.band = std({ color: 0x2a2a2b, roughness: 0.5 });
    M.lace = tm('lace', 0.006, 0xf6f6f4, 0.85, 1.0, 0.6);
    M.hole = std({ color: 0x050505, roughness: 0.6 });
    M.perf = std({ color: 0xc9c9c4, roughness: 0.8 });
    if (hi) M.stitch = std({ color: 0xefeee6, roughness: 0.8 });
    else { var sc = cv(32, 4), sx = sc.getContext('2d'); sx.fillStyle = '#efeee6'; sx.fillRect(4, 0, 22, 4); M.stitch = std({ map: tex(sc, true), alphaTest: 0.4, roughness: 0.8, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }); }
    var os = outsole(hi); M.gum = std({ map: tex(os.c, true), roughness: 0.62, side: T.DoubleSide }); if (hi) M.gum.normalMap = tex(os.n, false);
    /* etiqueta: rojo + logo oficial (SVG) */
    var tc = cv(hi ? 1024 : 256, hi ? 440 : 110), tx = tc.getContext('2d'), tt = tex(tc, true); tx.fillStyle = '#d8202f'; tx.fillRect(0, 0, tc.width, tc.height); tt.wrapS = tt.wrapT = T.ClampToEdgeWrapping;
    M.tab = std({ map: tt, roughness: 0.55 });
    wait.push(loadImg(logoUrl, function (im) { var w = tc.width * 0.86, h = w * 286.672 / 648; tx.drawImage(im, (tc.width - w) / 2, (tc.height - h) / 2, w, h); tt.needsUpdate = true; }));
    /* plantilla: lona crema + marca impresa girada */
    var iw = hi ? 512 : 128, ih = Math.round(iw * 0.2 / 0.09), ic = cv(iw, ih), ix = ic.getContext('2d'), q, rr = rng(11), it = tex(ic, true); ix.fillStyle = '#c9bf9c'; ix.fillRect(0, 0, iw, ih);
    for (q = 0; q < iw * ih / 12; q++) { ix.fillStyle = rr() > 0.5 ? 'rgba(255,250,220,.10)' : 'rgba(90,80,50,.10)'; ix.fillRect(rr() * iw, rr() * ih, rr() > 0.5 ? 4 : 1.5, 1.5); }
    M.insole = std({ map: it, roughness: 0.95 });
    wait.push(loadImg(insUrl, function (im) {
      var mx = iw / 0.09, mz = ih / 0.2, bw = 0.026 * mx, bl = 0.049 * mz;
      ix.save(); ix.translate(iw / 2, ih - (0.15 - 0.085) * mz); ix.rotate(-PI / 2); ix.strokeStyle = '#1d1a17'; ix.lineWidth = iw * 0.0075; ix.strokeRect(-bl / 2, -bw / 2, bl, bw);
      var s = Math.min(bl * 0.92 / im.width, bw * 0.86 / im.height); ix.rotate(-0.3); ix.drawImage(im, -im.width * s * 0.43, -im.height * s * 0.43, im.width * s * 0.86, im.height * s * 0.86); ix.restore(); it.needsUpdate = true;
    }));
    M._ready = Promise.all(wait); MAT[detail] = M; return M;
  }

  /* geometrias compartidas (sin materiales): [{name, geo}] */
  function parts(detail, foot) {
    var key = detail + foot;
    if (!GEO[key]) {
      var base = GEO[detail + 'L'] || (GEO[detail + 'L'] = build(detail));
      if (foot === 'R') GEO[key] = { tris: base.tris, parts: base.parts.map(function (p) {
        var g = p.geo.clone(), pa = g.attributes.position.array, na = g.attributes.normal.array, ua = g.attributes.uv.array, ia = g.index.array, q, t;
        for (q = 0; q < pa.length; q += 3) { pa[q] = -pa[q]; na[q] = -na[q]; }
        for (q = 0; q < ia.length; q += 3) { t = ia[q + 1]; ia[q + 1] = ia[q + 2]; ia[q + 2] = t; }
        if (p.name === 'tab' || p.name === 'insole') for (q = 0; q < ua.length; q += 2) ua[q] = 1 - ua[q];
        return { name: p.name, geo: g };
      }) };
    }
    return GEO[key];
  }

  function oldSkool(opts) {
    opts = opts || {};
    var detail = opts.detail === 'low' || opts.detail === 'mid' ? opts.detail : 'high', foot = opts.foot === 'L' ? 'L' : 'R';
    var M = shared(detail === 'mid' ? 'low' : detail, opts.logoUrl, opts.insoleLogoUrl);
    var G = parts(detail, foot), grp = new T.Group(); grp.name = 'oldskool';
    G.parts.forEach(function (p) { var m = new T.Mesh(p.geo, M[p.name]); m.name = p.name; m.castShadow = p.name !== 'stitch' && p.name !== 'perf'; m.receiveShadow = true; grp.add(m); });
    grp.userData.tris = G.tris; grp.userData.detail = detail; grp.userData.foot = foot; grp.userData.ready = M._ready;
    return grp;
  }
  root.VS_Shoe = root.VS_Shoe || {};
  root.VS_Shoe.oldSkool = oldSkool;
  root.VS_Shoe.parts = parts;
  root.VS_Shoe._K = { P: P, N: N, F: F, uS: uS, sOf: sOf, phiPy: phiPy };
})(window);
