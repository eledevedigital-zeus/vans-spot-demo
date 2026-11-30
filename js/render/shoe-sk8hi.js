/* Vans Sk8-Hi negra/blanca - modelo medido sobre assets/ads/modelo-sk8-hi.jpg (lateral, 640x400) y las fotos de atras/arriba/suela.
   VS_Shoe.sk8Hi({detail:'high'|'mid'|'low', foot:'R'|'L', accent, platform, logoUrl, insoleLogoUrl}) -> THREE.Group, mira a +Z, suela y=0, 0.30 m.
   Curvas en px de la foto espejada: X = 640 - x (punta 61, talon 571). z = 0.15-(X-61)*PX, y = (324-py)*PX.
   El corte es una sola superficie P(u,phi); en high los paneles son parches de P con offset, en mid/low van horneados en un atlas (1 draw).
   Geometria, texturas y materiales compartidos por clave: no hacer dispose de ellos. */
(function (root) {
  'use strict';
  var T = root.THREE;
  if (!T) return;
  var PI = Math.PI, PX = 0.3 / 510, SX = 0.000417, CX = -0.0033, S0 = 75, S1 = 564.2, ZM = 440;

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
  function zPx(X) { return 0.15 - (X - 61) * PX; }
  function yPx(py) { return (324 - py) * PX; }
  function pxZ(z) { return 61 + (0.15 - z) / PX; }
  /* puntos en x de la foto -> X creciente */
  function mir(a) { return a.map(function (p) { return [640 - p[0], p[1]]; }).sort(function (p, q) { return p[0] - q[0]; }); }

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

  /* ---------------- perfil lateral ---------------- */
  var zh = pchip([[57, 544.2], [60, 548.2], [64, 551.2], [70, 553.0], [78, 553.2], [88, 551.8], [95, 550.2], [100, 549.2], [106, 550.8], [113, 551.8], [121, 550.8], [128, 548.8], [134, 550.0], [142, 551.4], [150, 553.2], [155, 554.0], [160, 554.0], [170, 554.8], [180, 556.2], [200, 558.7], [220, 561.2], [240, 563.2], [252, 564.2], [262, 564.2]]);
  function sOf(X, py) { return X <= ZM ? X : ZM + (X - ZM) * (S1 - ZM) / (zh(py) - ZM); }
  function pxOf(s, py) { return s <= ZM ? s : ZM + (s - ZM) * (zh(py) - ZM) / (S1 - ZM); }
  var fYb = pchip(mir([[579, 239.4], [572, 240.4], [565, 242.4], [560, 244.8], [550, 249.2], [540, 252.8], [520, 258.6], [500, 262], [480, 264.7], [460, 266.6], [440, 267.8], [400, 269.2], [340, 270.2], [280, 270.6], [220, 270.6], [180, 270.6], [140, 269.2], [120, 267.8], [100, 265.6], [85, 262.8], [74, 260.8], [69, 260.5]]));
  var TOP = mir([[565, 240.2], [560, 238.8], [550, 236.2], [540, 233.8], [530, 231.2], [520, 229], [510, 227.2], [500, 225.8], [490, 224], [480, 222], [470, 219.5], [460, 217.2], [453, 215.5], [448, 213.5], [440, 210.5], [425, 203.5], [405, 195], [375, 184.5], [350, 174], [325, 160.5], [310, 149], [295, 134], [280, 115], [266, 96], [255, 80], [247, 69.5], [241, 64.8], [234, 62], [226, 60.6], [215, 60.4], [200, 63.8], [180, 66.4], [160, 67.6], [140, 67.2], [120, 66], [105, 64], [92, 62], [74, 62]]);
  var fYt = pchip(TOP);
  var fG = pchip([[186, 0], [188, 0.004], [191, 0.0075], [197, 0.0105], [205, 0.0130], [215, 0.0148], [235, 0.0165], [265, 0.0188], [300, 0.0215], [330, 0.0242], [360, 0.0272], [385, 0.0302], [400, 0.0322], [420, 0.0350], [450, 0.0382], [480, 0.0402], [520, 0.0415], [566, 0.0420]]);
  var fC = pchip([[75, -0.0040], [185, -0.0010], [240, 0], [380, 0], [440, -0.0012], [566, CX]]);
  var fP = pchip([[75, 2.0], [180, 2.1], [215, 1.9], [290, 2.1], [360, 2.2], [400, 2.4], [450, 4], [566, 6]]);
  var fQ = pchip([[75, 2.0], [180, 1.9], [212, 1.3], [290, 1.12], [360, 1.1], [420, 1.1], [480, 1.4], [566, 1.7]]);
  function sU(a) { return S0 + (S1 - S0) * (1 - Math.cos(PI * a)) / 2; }
  function uS(s) { return Math.acos(clamp(1 - 2 * (s - S0) / (S1 - S0), -1, 1)) / PI; }
  function wUp(s, sd, f) {
    var d = (s - S0) / (S1 - S0) * 701, k = (sd > 0 ? KL : KM)(d) * SX + 0.0036, c = d > 350 ? 1 : capF(d), q;
    if (d > 350) { f = f || 0; var e = lerp(2.3, 2.02, f), kk = sstep(0, 0.6, f) * sstep(330, 440, s); q = lerp(84, 150, Math.sqrt(f)); if (d > 701 - q) c = Math.pow(Math.max(0, 1 - Math.pow((d - 701 + q) / q, e)), 1 / e); k = lerp(k, Math.max(k, 0.0430), kk); }
    return k * c;
  }
  /* bordes de panel */
  var cE = pchip([[300, 213], [306, 210.5], [327, 200.5], [348, 190], [362, 179], [382, 159.5], [397, 140], [410, 120], [421, 100], [430, 80], [434.5, 66], [436, 60]]);
  var L1 = pchip(mir([[85, 100.3], [110, 100.6], [140, 102], [180, 104.6], [222, 104]])), L2 = pchip(mir([[85, 127.6], [100, 128.2], [140, 131.4], [180, 132.5], [240, 132.5]])), L3 = pchip(mir([[84, 159.6], [110, 161.2], [150, 159.6], [200, 158.6], [262, 160]]));
  function bulge(s, py) { /* acolchado: cuatro camaras horizontales entre costuras */
    if (s < 360) return 0;
    var X = pxOf(s, py), y = [fYt(s) - 1, L1(X), L2(X), L3(X), L3(X) + 62], i, t, A = [0.0026, 0.0027, 0.0026, 0.0013];
    for (i = 0; i < 4; i++) if (py <= y[i + 1]) {
      t = clamp((py - y[i]) / (y[i + 1] - y[i]), 0, 1);
      t = i === 3 ? Math.pow(1 - t, 1.6) * Math.pow(Math.sin(PI * clamp(t * 4, 0, 0.5)), 0.6) : Math.pow(Math.sin(PI * t), i ? 0.55 : 0.5);
      return A[i] * t * (s > 436 ? 1 : sstep(-3, 12, py - cE(s)));
    }
    return 0;
  }
  function P(u, phi, flat) {
    var s, sd, f, W, c, g, py, b, t, prof, x, k;
    u = wrapU(u); sd = u < 0 ? -1 : 1; s = sU(Math.abs(u));
    if (phi > 1) { if (fG(s) < 1e-5) { phi = 2 - phi; sd = -sd; } else phi = 1; }
    if (phi < 0) phi = 0;
    f = Math.sin(phi * PI / 2); b = fYb(s); t = fYt(s); py = lerp(b, t, f);
    W = wUp(s, sd, f); k = sstep(0, 0.02, W); c = lerp(CX, fC(s), k); W = Math.max(0, W + sd * (CX - c));
    g = fG(s);
    if (s > 380) g = lerp(g, Math.min(g, W * 0.955), sstep(380, 425, s));
    prof = Math.pow(Math.max(0, 1 - Math.pow(f, fP(s))), 1 / fQ(s));
    x = g + (W - g) * prof;
    x *= 1 - 0.035 * sstep(400, 520, s) * Math.sin(PI * clamp(f / 0.75, 0, 1)); /* cintura del tobillo */
    if (!flat) x += bulge(s, py) * sstep(0, 0.022, W);
    return [c + sd * x, yPx(py), zPx(pxOf(s, py))];
  }
  function N(u, phi) {
    var e = 0.0035, s = sU(Math.abs(wrapU(u))), open = fG(s) > 1e-5;
    var p0 = P(u, open ? Math.max(0, Math.min(phi - 0.007, 0.982)) : phi - 0.012), p1 = P(u, open ? Math.min(phi + 0.007, 1) : phi + 0.012);
    var n = norm(cross(sub(P(u + e, phi), P(u - e, phi)), sub(p1, p0))), p = P(u, phi);
    var r = [p[0] - lerp(fC(s), CX, sstep(430, 560, s)), s > 420 ? 0 : (p[1] - yPx(fYb(s))) * 0.5 + 0.001, s > 430 ? -(s - 430) / 136 * 0.06 : (s < 170 ? (170 - s) / 100 * 0.03 : 0.012 * sstep(170, 250, s) * (1 - sstep(330, 430, s)))];
    return dot(n, r) < 0 ? neg(n) : n;
  }
  function phiPy(s, py) { var b = fYb(s), t = fYt(s); return Math.asin(clamp((b - py) / Math.max(0.5, b - t), 0, 1)) * 2 / PI; }
  function S3(u, phi, off) { var p = P(u, phi); return off ? add(p, N(u, phi), off) : p; }
  function curve(pts) { return pchip(mir(pts).map(function (p) { return [sOf(p[0], p[1]), p[1]]; })); }
  var cStT = curve([[95, 190.5], [103, 190], [120, 189], [140, 186.8], [160, 182], [180, 177], [200, 171.6], [210, 170], [222, 170], [232, 172.6], [240, 176.2], [260, 188], [280, 200], [300, 213.2], [312, 220], [322, 223.2], [332, 222.8], [344, 219.5]]);
  var cStB = curve([[95, 214.5], [113, 213.6], [140, 211.4], [160, 208], [180, 203.6], [200, 197.6], [210, 195.2], [220, 195], [230, 198], [240, 204], [260, 217], [280, 230], [300, 241], [312, 246], [322, 247.6], [332, 247], [344, 243.5]]);
  var cV = pchip([[181, 266], [182, 250], [183.5, 239], [187, 229], [193, 219.5], [200, 212], [208, 206.5], [215, 203], [230, 190]]);
  var cA = pchip([[117, 226], [118.6, 229.2], [120, 229.8], [122, 230.8], [126, 232.2], [132, 233.4], [140, 234.4], [152, 235], [160, 235], [184, 234]]);
  var cB = pchip([[99.5, 230], [101.5, 232.2], [104, 234], [109, 236.8], [116, 239.2], [126, 241.2], [142, 243.1], [160, 244.3], [184, 244.8]]);
  /* talonera: semiancho en u segun phi */
  var uCt = (function () {
    var r = [];
    [[267, 133], [248, 125], [225, 115], [205, 105.5], [190, 99], [178, 94.2]].forEach(function (p) { var s = sOf(640 - p[1], p[0]); r.push([phiPy(s, p[0]), 1 - uS(s)]); });
    [[160, 0.0150], [145, 0.0142], [128, 0.0137], [100, 0.0135], [80, 0.0135], [60, 0.0135]].forEach(function (p) { var e, ph = phiPy(560, p[0]); for (e = 0; e < 0.4; e += 0.0005) if (Math.abs(P(1 - e, ph, 1)[0] - CX) > p[1]) break; r.push([ph, e]); });
    r[0][0] = 0; r[r.length - 1][0] = 1; return pchip(r);
  })();

  /* ---------------- suela ---------------- */
  var PLAT = 0.0235;
  var fBot = pchip(mir([[579, 291], [576, 294.5], [572, 297], [565, 299.6], [540, 305], [520, 309], [500, 312.6], [480, 316], [460, 319.2], [440, 321.6], [420, 323.2], [400, 324], [135, 324], [110, 323.6], [96, 322.6], [86, 321], [69, 319.6]]));
  var OFFH = pchip([[0, 0.0026], [0.05, 0.0036], [0.2, 0.0045], [0.5, 0.0052], [0.74, 0.0054], [0.80, 0.0049], [0.91, 0.0044], [1, 0.0036]]);
  var FH = { a: 0.826, b: 0.918 };
  function mkF(pl) {
    var r = 54 / (54 + pl / PX);
    function F(u, h, off) {
      var e = 0.002, p = outl(u), a = outl(u - e), b = outl(u + e), tx = b[0] - a[0], tz = b[1] - a[1], l = Math.sqrt(tx * tx + tz * tz) || 1, nx = tz / l, nz = -tx / l;
      if (nx * (p[0] - CX) + nz * p[1] < 0) { nx = -nx; nz = -nz; }
      var X = pxZ(p[1] + nz * 0.004), toe = clamp(nz, 0, 1), heel = clamp(-nz, 0, 1), h0 = clamp(1 - (1 - h) / r, 0, 1), side = Math.abs(nx), hs = sstep(0.05, 0.12, -p[1]);
      var o = OFFH(h0) + 0.0012 * side - 0.0008 * toe - 0.0006 * heel + 0.0014 * hs * side - toe * 0.0034 * sstep(0.72, 1, h0) - heel * (pl ? 0.0075 : 0.0055) * (1 - sstep(0, 0.66, pl ? h : h0)) - heel * 0.0022 * sstep(0.75, 1, h0) + (off || 0);
      var yb = fBot(X); if (pl) yb = lerp(yb, 324, 0.55);
      return [p[0] + nx * o, lerp(yPx(yb) - pl, yPx(fYb(X)), h), p[1] + nz * o];
    }
    F.hm = function (h) { return 1 - (1 - h) * r; }; return F;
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

  var AU = (function () { var t = [], n = 240, i, p = null, q, l = 0; for (i = 0; i <= n; i++) { q = P(i / n, 0.3, 1); if (p) l += len(sub(q, p)); t.push(l); p = q; } return function (u) { var a = Math.abs(wrapU(u)) * n, k = Math.min(n - 1, Math.floor(a)); return lerp(t[k], t[k + 1], a - k) * (u < 0 ? -1 : 1); }; })();
  var AVc = {};
  function AV(u, phi) {
    var k = Math.round(Math.abs(wrapU(u)) * 200), t = AVc[k], i, p, q, l;
    if (!t) { t = []; l = 0; p = null; for (i = 0; i <= 20; i++) { q = P(k / 200, i / 20, 1); if (p) l += len(sub(q, p)); t.push(l); p = q; } AVc[k] = t; }
    var a = clamp(phi, 0, 1) * 20; k = Math.min(19, Math.floor(a)); return lerp(t[k], t[k + 1], a - k);
  }
  function uList(a, b, n) { var r = [], i; for (i = 0; i <= n; i++) r.push(lerp(a, b, i / n)); return r; }
  var D = { eye: 0.0012, ct: 0.0014, st: 0.0009, mg: 0.0008 };

  /* ---------------- costuras: lista unica (u,phi); high = relieve, mid/low = horneadas en el atlas ---------------- */
  function lines() {
    var R = [];
    function add1(fn, m, off, k, o) { var p = [], i; for (i = 0; i <= m; i++) p.push(fn(i / m)); R.push({ p: p, off: off, k: k || 'stitch', o: o || {} }); }
    function sd2(fn, m, off, k, o) { [1, -1].forEach(function (sd) { add1(function (t) { var q = fn(t); return [sd * q[0], q[1]]; }, m, off, k, o); }); }
    function poly(a, off, k, o) { /* polilinea suave sobre puntos de la foto */
      var q = a.map(function (p) { return [640 - p[0], p[1]]; }), n = q.length;
      function cr(b, c, d, e, x) { return 0.5 * (2 * c + (d - b) * x + (2 * b - 5 * c + 4 * d - e) * x * x + (3 * c - b - 3 * d + e) * x * x * x); }
      sd2(function (t) { var x = t * (n - 1), i = Math.min(n - 2, Math.floor(x)), f = x - i, A = q[Math.max(0, i - 1)], B = q[i], C = q[i + 1], E = q[Math.min(n - 1, i + 2)], X = cr(A[0], B[0], C[0], E[0], f), y = cr(A[1], B[1], C[1], E[1], f), s = sOf(X, y); return [uS(s), phiPy(s, y)]; }, n * 10, off, k, o);
    }
    /* ojalera: borde de atras y borde de adelante */
    poly([[337.5, 266], [341, 252], [344, 240], [346, 229], [346, 222], [342.5, 216.5], [332, 209], [320, 201.5], [300, 193], [290, 188.5], [281, 183], [270, 171], [259, 157], [249, 143.5], [240, 130.5], [229, 113.5], [219.5, 96], [213, 82], [209.6, 70.5]], D.eye);
    poly([[210, 68], [218, 66.8], [226, 66.4], [233, 67.6], [239.5, 71.5], [245, 78], [253, 89], [262, 101.5], [275, 119.5], [290, 138.8], [305, 153.2], [320, 164.2], [345, 178.6], [370, 189.2], [400, 199.6], [415, 205.2], [427, 211], [437, 219.2], [445, 228.6]], D.eye);
    /* borde de la ojalera sobre la capellada: doble fila y ganchito */
    poly([[445, 228.6], [450, 235.5], [453.6, 244], [455.4, 254], [456, 264]], D.eye);
    poly([[445, 228.4], [436, 228.6], [431.5, 230], [430, 232.6], [431.6, 235], [436, 235.4], [441, 235], [444.6, 237], [447, 243], [449.4, 252], [450.4, 264]], D.eye);
    /* capellada: doble U */
    [[cA, 119, 2.0], [cB, 100.8, 0.6]].forEach(function (c) {
      add1(function (t) { var a = 2 * t - 1, s = lerp(c[1], 180.5, Math.pow(Math.abs(a), 1.9)), ph = Math.abs(a) < 0.02 ? 1 : phiPy(s, c[0](s) + c[2]); return [(a < 0 ? -1 : 1) * uS(s), ph]; }, 160, D.mg);
    });
    /* costura diagonal del cuarto, por debajo de la banda */
    poly([[223, 267], [228.5, 257], [235, 246], [245, 231.5], [256.5, 216]], 0.0001);
    poly([[270, 196], [275.5, 189.5], [281, 184]], 0.0001);
    /* canaletas del cuello: rodean el talon */
    [[L1, 219], [L2, 237], [L3, 258]].forEach(function (c) {
      var a = uS(640 - c[1]);
      add1(function (t) { var u = lerp(a, 2 - a, t), s = sU(Math.abs(wrapU(u))), py = c[0](s), i; for (i = 0; i < 3; i++) py = c[0](pxOf(s, py)); return [u, phiPy(s, py)]; }, 220, -1);
    });
    /* talonera y tira del talon */
    [1, -1].forEach(function (sd) { add1(function (t) { var ph = lerp(0.01, 0.985, t); return [1 - sd * (uCt(ph) - 0.0042 - 0.0035 * sstep(0.45, 0.2, ph)), ph]; }, 150, D.ct); });
    /* banda: costura perforada tono sobre tono */
    [[cStT, 4.2], [cStB, -4.2]].forEach(function (c) { sd2(function (t) { var s = lerp(302, sOf(640 - (c[1] > 0 ? 105 : 113), 200), t); return [uS(s), phiPy(s, c[0](s) + c[1])]; }, 120, D.st, 'perf', { pitch: 0.0027, len: 0.0013, w: 0.00062, h: 0.00025 }); });
    /* ribete del cuello: pespunte prolijo tono sobre tono */
    (function () { var a = uS(440); add1(function (t) { var u = lerp(a, 2 - a, t), s = sU(Math.abs(wrapU(u))); return [u, phiPy(s, fYt(s) + 4.2)]; }, 150, -1, 'seam', { pitch: 0.0030, len: 0.0021, w: 0.0005, h: 0.0003 }); })();
    return R;
  }
  function ctOff(q) { return 1 - Math.abs(wrapU(q[0])) < uCt(clamp(q[1], 0, 1)) ? D.ct + 0.0002 : 0.0004; }
  var PERF = [[113, 236], [119.5, 237.2], [128, 238.6], [139, 239.8]];

  /* ---------------- construccion ---------------- */
  var NAMES = ['upper', 'canvas', 'suede', 'collar', 'lining', 'cream', 'stripe', 'tongue', 'insole', 'foxing', 'bumper', 'band', 'gum', 'tab', 'label', 'back', 'lace', 'hole', 'metal', 'stitch', 'perf', 'seam'];
  function build(detail, pl) {
    var hi = detail === 'high', mid = detail === 'mid', A = {}, i, F = mkF(pl), hm = F.hm;
    NAMES.forEach(function (n) { A[n] = new Acc(); });
    function Q(a, b, c) { return hi ? a : (mid ? b : c); }
    function FN(u, h) { var e = 0.003, n = norm(cross(sub(F(u + e, h), F(u - e, h)), sub(F(u, Math.min(1, h + 0.02)), F(u, Math.max(0, h - 0.02))))), p = F(u, h); return dot(n, [p[0] - CX, 0, p[2]]) < 0 ? neg(n) : n; }
    function surf(u, phi, off) { var n = N(u, phi), p = P(u, phi); return { p: off ? add(p, n, off) : p, n: n, uv: hi ? [AU(u), AV(u, phi)] : [Math.abs(wrapU(u)), phi] }; }

    /* corte base */
    var us = uList(0, 1, Q(66, 38, 26));
    (hi ? [186.2, 187, 188.2, 190, 193, 197, 204, 215, 425, 436] : mid ? [186.5, 190, 197, 215, 392, 412] : [186.5, 192, 208, 395]).forEach(function (s) { us.push(uS(s)); });
    us.sort(function (a, b) { return a - b; });
    var ring = us.slice(1).reverse().map(function (x) { return -x; }).concat(us), nb = Q([14, 8, 7, 7], [7, 3, 3, 3], [4, 2, 2, 2]), nph = nb[0] + nb[1] + nb[2] + nb[3];
    /* hay filas exactas sobre las tres canaletas, asi la costura apoya en el fondo del acolchado */
    var bp0 = [0, phiPy(445, 160), phiPy(445, 132), phiPy(445, 103.5), 1];
    function rowPhi(j, s) {
      var q = 0, k, t, X = s, i, b = bp0.slice(), w = sstep(350, 394, s);
      if (w) [L3, L2, L1].forEach(function (c, m) { var y = c(s); for (i = 0; i < 3; i++) y = c(pxOf(s, y)); b[m + 1] = lerp(bp0[m + 1], phiPy(s, y), w); });
      for (k = 0; k < 3 && j > nb[k]; k++) j -= nb[k];
      t = j / nb[k]; return lerp(b[k], b[k + 1], lerp(t, (1 - Math.cos(PI * t)) / 2, k ? 0.5 : 0.25));
    }
    var uB = uS(215) + 1e-9;
    function base(acc, l) { acc.grid(l.length - 1, nph, function (i, j) { var u = l[i] || 1e-6; return surf(u, rowPhi(j, sU(Math.abs(wrapU(u)))), 0); }); }
    if (hi) {
      var bk0 = us.filter(function (u) { return u >= uB - 1e-8; });
      base(A.suede, ring.filter(function (u) { return Math.abs(u) <= uB; }));
      base(A.canvas, bk0.concat(bk0.slice(0, -1).reverse().map(function (u) { return 2 - u; })));
    } else base(A.upper, ring);

    /* parche general: fn(a,b) -> [u,phi], borde redondeado y faldon hundido */
    function patch(acc, ni, nj, fn, off, bev) {
      function ax(n) { var b = bev || 0.06, r = [0, 0, b / n], i; for (i = 1; i < n; i++) r.push(i / n); r.push(1 - b / n, 1, 1); return r; }
      var a = ax(ni), b = ax(nj);
      acc.grid(a.length - 1, b.length - 1, function (i, j) {
        var q = fn(a[i], b[j]), sk = i === 0 || j === 0 || i === a.length - 1 || j === b.length - 1, ed = i === 1 || j === 1 || i === a.length - 2 || j === b.length - 2;
        return surf(q[0], q[1], sk ? -0.0006 : (ed ? off * 0.82 : off));
      });
    }
    function disk(acc, c, n, r, m) { var a = norm(cross(n, Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0])), b = cross(a, n); acc.grid(1, m, function (i, j) { var t = j / m * 2 * PI; return { p: add(add(add(c, a, Math.cos(t) * r * i), b, Math.sin(t) * r * i), n, 0.0001), n: n }; }); }
    function ringTorus(acc, c, n, R, r, m, k) { var a = norm(cross(n, [0, 1, 0])), b = cross(a, n); acc.grid(m, k, function (i, j) { var t = i / m * 2 * PI, q = j / k * 2 * PI, d = add(add([0, 0, 0], a, Math.cos(t)), b, Math.sin(t)), nn = add(add([0, 0, 0], d, Math.cos(q)), n, Math.sin(q)); return { p: add(add(c, d, R + r * Math.cos(q)), n, r * 0.7 * Math.sin(q)), n: nn }; }); }
    if (hi) {
      [1, -1].forEach(function (sd) {
        patch(A.suede, 32, 7, function (a, b) { var s = lerp(299.5, 436, a); return [sd * uS(s), lerp(phiPy(s, cE(s)), 1, b)]; }, D.eye);
        patch(A.suede, 24, 11, function (a, b) { a = 1 - Math.pow(1 - a, 1.9); var st = lerp(300.5, 181, a), sb = lerp(305.5, 181.5, a), s = lerp(st, sb, 1 - Math.sin(b * PI / 2)), pt = st > 215 ? 1 : phiPy(st, cV(st)); return [sd * uS(s), b * pt]; }, D.eye);
        patch(A.stripe, 72, 4, function (a, b) { var s = lerp(297, lerp(sOf(640 - 108, 214), sOf(640 - 96, 190), b), a); return [sd * uS(s), lerp(phiPy(s, cStB(s)), phiPy(s, cStT(s)), b)]; }, D.st, 0.12);
      });
      patch(A.suede, 12, nph, function (a, b) { var j = b * nph, f = Math.floor(j); b = lerp(rowPhi(f, 560), rowPhi(Math.min(nph, f + 1), 560), j - f); return [1 + (2 * a - 1) * uCt(b), b]; }, D.ct);
      patch(A.suede, 46, 6, function (a, b) { var t = 2 * a - 1, s = lerp(S0 + 0.02, 183, Math.pow(Math.abs(t), 1.35)); return [(t < 0 ? -1 : 1) * Math.max(1e-5, uS(s)), b * phiPy(s, cA(s))]; }, D.mg, 0.1);
      PERF.forEach(function (p) { [1, -1].forEach(function (sd) { var u = sd * uS(p[0]), ph = phiPy(p[0], p[1]); disk(A.hole, S3(u, ph, D.mg + 0.0001), N(u, ph), 0.00085, 10); }); });
    }

    /* ---- forro y borde acolchado ---- */
    function thick(s) { return lerp(0.0022, 0.0078, sstep(385, 470, s)); }
    function inner(u, phi) {
      var s = sU(Math.abs(wrapU(u))), p = P(u, phi, 1), t = thick(s), c = lerp(fC(s), CX, sstep(430, 560, s)), n, l, m;
      if (s < 170) t = Math.min(t, 0.3 * (yPx(fYt(s)) - yPx(fYb(s))) + 0.0002);
      if (s < 380) return add(p, N(u, phi), -t);
      n = [(p[0] - c) / 0.04, 0, -sstep(440, 566, s)]; l = Math.sqrt(n[0] * n[0] + n[2] * n[2]) || 1;
      m = norm(mix(N(u, phi), [n[0] / l, 0, n[2] / l], sstep(380, 420, s))); t *= lerp(0.6, 1, sstep(0.2, 0.7, phi)); return add(p, m, -t);
    }
    var nin = Q(8, 3, 2), FLOOR = 0.0300, liA = hi ? ring : ring.filter(function (u, i) { return i % 2 === 0 || Math.abs(u) > 0.96; });
    A.lining.auto(liA.length - 1, nin + 1, function (i, j) {
      var u = liA[i] || 1e-6, b; if (j) return inner(u, (j - 1) / nin); b = inner(u, 0); return [b[0], Math.min(FLOOR - 0.002, b[1]), b[2]];
    }, function (p) { return [p[2], p[1]]; }, function (p, i, j) { return neg(N(liA[i] || 1e-6, clamp((j - 1) / nin, 0, 0.7))); });
    (function () {
      var nk = Q(8, 3, 3), ub = uS(425), l1 = us.filter(function (u) { return u >= uS(186.1) && u <= ub + 1e-9; }), bk = us.filter(function (u) { return u >= ub - 1e-9; });
      if (!hi) bk.unshift(l1[l1.length - 1]);
      if (detail === 'low') l1 = l1.filter(function (u, i) { return i % 2 === 0 || i === l1.length - 1; });
      function rim(acc, l) {
        acc.auto(l.length - 1, nk, function (i, j) { var u = l[i], s = sU(Math.abs(wrapU(u))), k = j / nk, m = mix(P(u, 1), inner(u, 1), (1 - Math.cos(PI * k)) / 2); m[1] += Math.sin(PI * k) * thick(s) * lerp(0.1, 0.26, sstep(400, 480, s)); return m; },
          function (p) { return [p[2], p[0]]; }, function (p, i, j) { var n = N(l[i], 0.6), c = Math.cos(PI * j / nk); return [n[0] * c, Math.max(0.2, n[1]) * 0.5 + Math.sin(PI * j / nk), n[2] * c]; });
      }
      rim(A.cream, l1); rim(A.cream, l1.map(function (u) { return -u; }));
      rim(A.collar, bk.concat(bk.slice(0, -1).reverse().map(function (u) { return 2 - u; })));
    })();
    (function () {
      var ni = Q(36, 10, 6), nj = Q(8, 2, 2);
      A.insole.grid(ni, nj, function (i, j) {
        var u = lerp(0.12, 0.992, i / ni), p = mix(inner(-u, 0), inner(u, 0), lerp(-0.02, 1.02, j / nj)), e = Math.abs(j / nj * 2 - 1);
        p[1] = FLOOR + 0.0018 * e * e * e * e; return { p: p, n: [0, 1, 0], uv: [0.5 - (p[0] - CX) / 0.09, (p[2] + 0.15) / 0.2] };
      });
    })();

    /* ---- lengueta: bloque cerrado, caida de lados segun la normal ---- */
    var tC = pchip(mir([[454, 216.5], [448, 211], [440, 204.8], [425, 196.6], [400, 187.4], [370, 174.6], [340, 154.6], [313, 130.4], [300, 118.6], [280, 99.2], [262, 76.6], [250, 58.6], [241, 44.4], [237, 38.4]]));
    var tW = pchip([[186, 0.0125], [215, 0.0195], [260, 0.0225], [300, 0.0245], [340, 0.0262], [380, 0.0282], [403, 0.0285]]), tDr = pchip([[186, 0.0035], [215, 0.0065], [260, 0.0085], [320, 0.0100], [360, 0.0118], [403, 0.0108]]), tTh = 0.0052;
    function tc(v) { var X = lerp(186, 403, v); return [0, yPx(tC(X)), zPx(X)]; }
    function tcN(v) { var d = sub(tc(Math.min(1, v + 0.02)), tc(Math.max(0, v - 0.02))); return norm([0, -d[2], d[1]]); }
    function tong(v, w) { var X = lerp(186, 403, v), r = sstep(0.9, 1, v), d = Math.pow(Math.abs(w), 2.1), p = add(tc(v), tcN(v), -tDr(X) * d); p[0] += w * tW(X) * (1 - 0.07 * r * r); return p; }
    function tongN(v, w) { var e = 0.01, n = norm(cross(sub(tong(Math.min(1, v + e), w), tong(Math.max(0, v - e), w)), sub(tong(v, w + e), tong(v, w - e)))); return dot(n, tcN(v)) < 0 ? neg(n) : n; }
    (function () {
      var nv = Q(34, 9, 6), nw = Q(14, 4, 4), nr = Q(4, 2, 1), col = 2 * (nw + nr), ns = nv + Q(4, 2, 1);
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
        return add(sec(1, j, Math.cos(q * PI / 2)), d, Math.sin(q * PI / 2) * tTh * 0.5);
      }, function (p) { return [p[0], p[2] * 1.3]; }, function (p, i) {
        var v = Math.min(1, i / nv), w = clamp(p[0] / tW(lerp(186, 403, v)), -0.93, 0.93), r = sub(p, add(tong(v, w), tongN(v, w), -tTh / 2));
        return i > nv ? add(r, sub(tong(1, w), tong(0.96, w)), 0.2 * (i - nv)) : r;
      }, true);
      function lab(acc, v0, v1, w0, off, dz) { /* etiqueta: frente y dorso */
        var a = Q(10, 2, 1), b = Q(8, 2, 2); acc.grid(a, b, function (i, j) { var v = lerp(v0, v1, i / a), w = lerp(-w0, w0, j / b), n = tongN(v, w); return { p: add(tong(v, w * 0.93), n, off), n: dz > 0 ? n : neg(n), uv: [dz > 0 ? j / b : 1 - j / b, i / a] }; });
      }
      lab(A.label, 0.800, 0.985, 0.48, 0.0006, 1);
      lab(A.back, 0.860, 0.985, 0.48, -tTh - 0.0006, -1);
    })();

    /* ---- cordones cruzados ---- */
    var EY = [[233, 216], [265, 207], [293, 197], [322, 183], [350, 162.5], [371, 137.5], [390, 112.5], [404, 88]];
    function near(fn, a, b, z, y) { var best = 1e9, r = a, x, d, e; for (x = a; x <= b; x += 0.5) { d = zPx(x) - z; e = yPx(fn(x)) - y; d = d * d + e * e; if (d < best) { best = d; r = x; } } return r; }
    var sE = EY.map(function (e) { return near(fYt, 195, 425, zPx(e[0]), yPx(e[1])); });
    function edgeS(k, f) { var r = k ? sE[k] - sE[k - 1] : 26; return Math.max(191, sE[k] - f * r); }
    function tV(s) { return clamp((near(tC, 187, 402, zPx(s), yPx(fYt(s))) - 186) / 217, 0, 1); }
    function ribbon(acc, pts, nrms, w0, t0, seg, sides) {
      var n = pts.length, f = [], i, L = 0;
      function at(k) { return pts[clamp(k, 0, n - 1)]; }
      function cr(a, b, c, d, x) { return [0, 1, 2].map(function (q) { return 0.5 * (2 * b[q] + (c[q] - a[q]) * x + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * x * x + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * x * x * x); }); }
      for (i = 0; i <= seg; i++) { var q = i / seg, x = (q - (seg > 10 ? 0.10 : 0.06) * Math.sin(2 * PI * q)) * (n - 1), k = Math.min(n - 2, Math.floor(x)); f.push({ c: cr(at(k - 1), at(k), at(k + 1), at(k + 2), x - k), n: norm(mix(nrms[k], nrms[k + 1], sstep(0, 1, x - k))) }); }
      for (i = 0; i <= seg; i++) { var tg = norm(sub(f[Math.min(seg, i + 1)].c, f[Math.max(0, i - 1)].c)), b = norm(cross(tg, f[i].n)); f[i].b = b; f[i].n = norm(cross(b, tg)); if (i) L += len(sub(f[i].c, f[i - 1].c)); f[i].l = L; }
      acc.grid(seg, sides, function (i, j) {
        var a = j / sides * 2 * PI + (sides === 4 ? PI / 4 : 0), en = clamp(Math.min(f[i].l, L - f[i].l) / 0.0046, 0, 1), k = Math.sqrt(1 - (1 - en) * (1 - en)), w = w0 * (0.12 + 0.88 * k), t = t0 * (0.3 + 0.7 * k), ca = Math.cos(a), sa = Math.sin(a), q = f[i], cx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.7) * w / 2, cy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.85) * t / 2;
        return { p: add(add(q.c, q.b, cx), q.n, cy), n: norm(add(add([0, 0, 0], q.b, ca * (hi ? 0.5 : 0.35)), q.n, sa)), uv: [q.l, j / sides * 0.016] };
      });
    }
    (function () {
      var LW = 0.0094, LT = 0.0022, seg = Q(22, 9, 6), sides = Q(8, 4, 4), k;
      function eye(k, sd) { var s = EY[k][0], u = sd * uS(s), ph = phiPy(s, EY[k][1]); return { p: P(u, ph), n: N(u, ph) }; }
      function edge(s, sd, up, inn) { var u = sd * uS(s), n = N(u, 0.93), p = add(P(u, 1), n, up); p[0] -= sd * inn; return { p: p, n: n }; }
      function ctr(s, up) { var v = tV(s), n = tcN(v); return { p: add(tc(v), n, up), n: n }; }
      function hd(p, n, to) { return add(add(p, n, 0.0031), norm(sub(to, p)), 0.0012); }
      function nd(a, to) { return norm(add(a.n, norm(sub(to, a.p)), -1.0)); } /* la cinta se dobla y entra al ojal */
      for (k = 0; k < 7; k++) [1, -1].forEach(function (sd) {
        var a = eye(k, sd), b = eye(k, -sd);
        if (!k) {
          if (sd < 0) return; var e1 = edge(edgeS(0, 0.15), 1, 0.0034, 0), e2 = edge(edgeS(0, 0.15), -1, 0.0034, 0), m = ctr(edgeS(0, 0.15), 0.0034);
          ribbon(A.lace, [add(a.p, a.n, 0.0002), hd(a.p, a.n, e1.p), e1.p, m.p, e2.p, hd(b.p, b.n, e2.p), add(b.p, b.n, 0.0002)], [nd(a, e1.p), a.n, e1.n, m.n, e2.n, b.n, nd(b, e2.p)], LW, LT, seg + 2, sides); return;
        }
        var over = (k % 2 ? sd : -sd) > 0 ? 0.0027 : 0, ed = edge(edgeS(k, 0.36), sd, 0.0034, 0), c = ctr(edgeS(k, 0.86), 0.0024 + over), m3 = mix(ed.p, c.p, 0.55), z = edge(edgeS(k, 1.05), -sd, 0.0008, 0.0048), z2 = edge(edgeS(k, 1.15), -sd, -0.0034, 0.0002);
        m3 = add(m3, norm(mix(ed.n, c.n, 0.6)), 0.0008 + over * 0.2);
        ribbon(A.lace, [add(a.p, a.n, 0.0002), hd(a.p, a.n, ed.p), ed.p, m3, c.p, z.p, z2.p], [nd(a, ed.p), a.n, ed.n, norm(mix(ed.n, c.n, 0.6)), c.n, norm(mix(z.n, c.n, 0.6)), norm(mix(z.n, c.n, 0.5))], LW, LT, seg, sides);
      });
      [1, -1].forEach(function (sd) {
        var e = eye(7, sd), p = add(e.p, e.n, D.eye * (hi ? 1 : 0.2)); if (detail === 'low') return;
        disk(A.hole, add(p, e.n, 0.0001), e.n, 0.0025, Q(16, 8)); ringTorus(A.metal, add(p, e.n, 0.0003), e.n, 0.0029, 0.0010, Q(22, 8), Q(6, 3));
        if (hi) for (k = 0; k < 7; k++) { e = eye(k, sd); disk(A.hole, add(e.p, e.n, D.eye + 0.0001), e.n, 0.0026, 12); }
      });
    })();

    /* ---- suela ---- */
    var nu = Q(104, 56, 36), arc = [0];
    function uo(i) { return -1 + 2 * i / nu; }
    for (i = 1; i <= nu; i++) { var o1 = outl(uo(i - 1)), o2 = outl(uo(i)); arc[i] = arc[i - 1] + Math.hypot(o2[0] - o1[0], o2[1] - o1[1]); }
    function AUo(u) { var x = (u + 1) / 2 * nu, k = clamp(Math.floor(x), 0, nu - 1); return lerp(arc[k], arc[k + 1], x - k); }
    function foxRows(acc, rows) { acc.grid(nu, rows.length - 1, function (i, j) { var u = uo(i), r = rows[j], h = r[3] !== undefined ? 0 : hm(r[0]), p = F(u, h, r[1] === -0.0085 ? lerp(-0.0085, -0.003, sstep(0.15, 0.4, Math.abs(u))) : r[1] || 0), n = FN(u, h); if (r[3] !== undefined) p[1] += r[3]; if (r[2]) n = norm(add(n, r[2], 1.4)); return { p: p, n: n, uv: [arc[i], p[1]] }; }); }
    /* base plana con canto de 2 mm: goma gruesa que apoya entera */
    var hb = hi ? [[0, -0.0070, [0, -9, 0], 0], [0, -0.0012, [0, -9, 0], 0], [0, -0.0004, [0, -0.7, 0], 0.0005], [0, 0.0001, null, 0.0020]] : [[0, -0.0070, [0, -9, 0], 0], [0, -0.0006, [0, -1.2, 0], 0]];
    if (pl) hb = hb.concat(hi ? [[-0.25, 0.0002], [0, 0.0002]] : [[-0.1, 0.0002]]);
    foxRows(A.foxing, hb.concat(hi ? [[0.12, 0.0002], [0.3], [0.5], [0.66], [0.742], [0.752, -0.0004], [0.765, 0.0004], [0.82, 0.0004], [FH.a, 0.0001]] : mid ? [[0.3], [0.7], [FH.a, 0.0001]] : [[0.45], [FH.a, 0.0001]]));
    foxRows(A.band, hi ? [[FH.a, 0.0001], [FH.a, 0.0005], [FH.b, 0.0005], [FH.b, 0.0001]] : [[FH.a, 0.0001], [FH.b, 0.0001]]);
    foxRows(A.foxing, hi ? [[FH.b, 0.0001], [0.925, 0.0003], [0.965, 0.0003], [0.992, -0.0003, [0, 0.7, 0]], [1.004, -0.0016, [0, 2, 0]], [0.99, -0.0085, [0, 2, 0]]] : [[FH.b, 0.0001], [0.995, 0, [0, 0.9, 0]], [0.99, -0.0085, [0, 2, 0]]]);
    if (hi) (function () {
      var ni = 56, hs = [0.06, 0.2, 0.4, 0.58, 0.70, 0.735].map(function (h) { return pl ? lerp(-0.6, 0.735, (h - 0.06) / 0.675) : h; }), eS = pchip([[0, 262], [0.2, 256], [0.35, 249], [0.5, 240], [0.65, 230], [0.74, 219]]);
      A.bumper.grid(ni + 2, hs.length + 1, function (i, j) {
        var h = hs[clamp(j - 1, 0, hs.length - 1)], u = (clamp((i - 1) / ni, 0, 1) * 2 - 1) * Math.acos(clamp(zPx(eS(h)) / 0.146, -1, 1)) / PI, sk = i === 0 || i === ni + 2 || j === 0 || j === hs.length + 1, p = F(u, hm(h), sk ? -0.0004 : 0.0008);
        return { p: p, n: FN(u, hm(h)), uv: [AUo(u), p[1]] };
      });
    })();
    (function () { /* etiqueta del talon */
      var ni = Q(16, 4, 2), nj = Q(4, 1, 1), ue = 0, h0 = pl ? 0.36 : 0.18, h1 = pl ? 0.74 : 0.70; function ueAt(h) { for (ue = 0; ue < 0.3 && Math.abs(F(1 - ue, h)[0] - CX) < 0.0170; ue += 0.0005); return ue; }
      A.tab.grid(ni + 2, nj + 2, function (i, j) {
        var ii = clamp(i - 1, 0, ni), jj = clamp(j - 1, 0, nj), sk = ii !== i - 1 || jj !== j - 1, h = lerp(h0, h1, jj / nj), uu = 1 - (ii / ni * 2 - 1) * ueAt(h);
        return { p: F(uu, h, sk ? -0.0003 : (hi ? 0.0009 : 0.0017)), n: FN(uu, h), uv: [1 - ii / ni, jj / nj] };
      });
    })();
    (function () {
      var ni = Q(44, 26, 18), nj = Q(6, 2, 2);
      A.gum.grid(ni, nj, function (i, j) { var a = i / ni, p = mix(F(-a, 0, -0.0062), F(a, 0, -0.0062), j / nj); p[1] += 0.0003; return { p: p, n: [0, -1, 0], uv: [(p[0] - CX) / 0.12 + 0.5, (p[2] + 0.15) / 0.3] }; });
    })();

    /* ---- puntadas en relieve (solo high) ---- */
    function stitchLine(pts, o, acc) {
      o = o || {}; acc = acc || A.stitch; var pitch = o.pitch || 0.0036, L = o.len || 0.0027, w = o.w || 0.00085, h = o.h || 0.00045, i, acu = [0], fine = !o.w, nz = fine ? 4 : 3;
      for (i = 1; i < pts.length; i++) acu[i] = acu[i - 1] + len(sub(pts[i].p, pts[i - 1].p));
      var tot = acu[acu.length - 1], n = Math.max(1, Math.round(tot / pitch));
      function at(d) { var k = 0, t; d = clamp(d, 0, tot); while (k < pts.length - 2 && acu[k + 1] < d) k++; t = (d - acu[k]) / ((acu[k + 1] - acu[k]) || 1); return { p: mix(pts[k].p, pts[k + 1].p, t), n: norm(mix(pts[k].n, pts[k + 1].n, t)) }; }
      for (i = 0; i < n; i++) {
        var d = (i + 0.5) * tot / n, c = at(d), a = at(d - L / 2), b = at(d + L / 2), t = norm(sub(b.p, a.p)), s = norm(cross(c.n, t)), id = [], q;
        for (q = 0; q < 2; q++) (fine ? [[-1, 0], [-0.45, 1], [0.45, 1], [1, 0]] : [[-1, 0], [0, 1], [1, 0]]).forEach(function (z) { id.push(acc.v(add(add(add((q ? b : a).p, s, z[0] * w / 2), c.n, z[1] ? h : -0.0002), t, z[1] ? (q ? -1 : 1) * 0.0002 : 0), norm(add(add(c.n, s, z[1] ? z[0] * 0.5 : z[0] * 0.9), t, (q ? 1 : -1) * 0.3)), [0.5, 0.5])); });
        for (q = 0; q < nz - 1; q++) { acc.tri(id[q], id[q + 1], id[q + nz]); acc.tri(id[q + 1], id[q + nz + 1], id[q + nz]); }
      }
    }
    if (hi) {
      lines().forEach(function (l) { stitchLine(l.p.map(function (q) { return { p: S3(q[0], q[1], l.off < 0 ? ctOff(q) : l.off), n: N(q[0], q[1]) }; }), l.o, A[l.k]); });
      var tl = function (m, fn, f, o, k, lift) { var r = [], i, q, n; for (i = 0; i <= m; i++) { q = fn(i / m); n = tongN(q[0], q[1]); r.push({ p: add(tong(q[0], q[1] * 0.93), n, f > 0 ? (lift || 0) : -tTh), n: f > 0 ? n : neg(n) }); } stitchLine(r, o, A[k || 'stitch']); };
      [1, -1].forEach(function (f) { [1, -1].forEach(function (sd) {
        tl(20, function (t) { return [0.955, sd * lerp(0.52, 0.86, t)]; }, f);
        tl(30, function (t) { return [lerp(0.62, 0.95, t), sd * 0.86]; }, f);
      }); });
      tl(20, function (t) { return [0.808, lerp(-0.45, 0.45, t)]; }, 1, { w: 0.0006, pitch: 0.0028, len: 0.002 }, 'seam', 0.0007);
      (function () { var r = [], i, u, n, a = uS(440); for (i = 0; i <= 120; i++) { u = lerp(a, 2 - a, i / 120); n = neg(N(u, 0.7)); r.push({ p: add(inner(u, 0.82), n, 0.0001), n: n }); } stitchLine(r, { w: 0.0006, pitch: 0.0032, len: 0.0022, h: 0.0003 }, A.seam); })();
    }
    if (pl) NAMES.forEach(function (n) { var p = A[n].p, q; for (q = 1; q < p.length; q += 3) p[q] += pl; });
    return A;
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

  /* ---------------- atlas de mid/low: corte horneado en (|u|,phi) + suela + etiquetas + plantilla + muestras de color ---------------- */
  var AW = 2048, AH = 1536, RECT = { upper: [0, 0, 2048, 1024], gum: [8, 1040, 480, 480], insole: [500, 1040, 230, 480], tab: [740, 1040, 420, 180], label: [740, 1230, 240, 280], back: [990, 1230, 240, 200] };
  var SW = { canvas: '#2c2927', suede: '#141415', collar: '#1d1d1e', lining: '#0f0f10', cream: '#25231f', tongue: '#222121', foxing: '#f0f1f3', band: '#1d1d1e', lace: '#f3f3f1', hole: '#050505', metal: '#8d8d8d', stitch: '#efeee6' };
  var SWK = Object.keys(SW);
  function drawUpper(x, accent) {
    var W = RECT.upper[2], H = RECT.upper[3], r = rng(21), i;
    function tx(s, py) { return [uS(s) * W, (1 - phiPy(s, py)) * H]; }
    function path(pts) { x.beginPath(); pts.forEach(function (p, i) { if (i) x.lineTo(p[0], p[1]); else x.moveTo(p[0], p[1]); }); }
    function sh(col, pts, edge) { path(pts); x.closePath(); x.fillStyle = col; x.fill(); x.lineWidth = edge; x.strokeStyle = 'rgba(0,0,0,.45)'; x.stroke(); }
    function rg(a, b, n, f) { return uList(a, b, n).map(f); }
    x.save(); x.beginPath(); x.rect(0, 0, W, H); x.clip();
    x.fillStyle = SW.canvas; x.fillRect(0, 0, W, H);
    for (i = 0; i < H; i += 4) { x.fillStyle = 'rgba(255,255,255,.028)'; x.fillRect(0, i, W, 2); }
    for (i = 0; i < W; i += 4) { x.fillStyle = 'rgba(0,0,0,.06)'; x.fillRect(i, 0, 2, H); }
    [L1, L2, L3].forEach(function (c) { [[16, 0.10], [9, 0.16], [4, 0.3]].forEach(function (q) { path(rg(380, S1, 60, function (s) { return tx(s, c(pxOf(s, c(s)))); })); x.lineWidth = q[0]; x.strokeStyle = 'rgba(0,0,0,' + q[1] + ')'; x.stroke(); }); });
    var sEnd = sOf(544, 200);
    sh(accent, rg(297, sEnd, 80, function (s) { return tx(s, cStT(s)); }).concat(rg(sEnd, 297, 80, function (s) { return tx(s, cStB(s)); })), 4);
    x.fillStyle = SW.suede; x.fillRect(0, 0, uS(215) * W, H);
    sh(SW.suede, rg(0, 1, 40, function (t) { return [(1 - uCt(t)) * W, (1 - t) * H]; }).concat([[W + 20, 0], [W + 20, H]]), 4);
    sh(SW.suede, rg(S0 + 0.01, 183, 70, function (s) { return tx(s, cA(s)); }).concat([[uS(183) * W, H + 9], [-9, H + 9], [-9, -9]]), 4);
    sh(SW.suede, rg(436, 300, 50, function (s) { return tx(s, cE(s)); }).concat([[uS(301) * W, (1 - phiPy(301, 222)) * H], [uS(305) * W, H + 9], [uS(181) * W, H + 9]]).concat(rg(181, 215, 40, function (s) { return tx(s, cV(s)); })).concat([[uS(215) * W, -9], [uS(436) * W, -9]]), 5);
    for (i = 0; i < 26000; i++) { var a = r() * W, b = r() * H; x.fillStyle = r() > 0.55 ? 'rgba(255,255,255,.022)' : 'rgba(0,0,0,.10)'; x.fillRect(a, b, 2 + r() * 5, 2); }
    lines().forEach(function (l) { /* puntadas con su medida real */
      var o = l.o, pitch = o.pitch || 0.0036, L = o.len || 0.0027, w = (o.w || 0.00085) * 1.15, acu = [0], k, pp = l.p.map(function (q) { return P(q[0], q[1], 1); }), tot, n, j;
      for (k = 1; k < pp.length; k++) acu[k] = acu[k - 1] + len(sub(pp[k], pp[k - 1]));
      tot = acu[acu.length - 1]; n = Math.max(1, Math.round(tot / pitch)); x.fillStyle = l.k === 'stitch' ? SW.stitch : l.k === 'perf' ? 'rgba(90,90,88,.75)' : '#3a3a3b';
      function at(d) { var k = 0, t; d = clamp(d, 0, tot); while (k < pp.length - 2 && acu[k + 1] < d) k++; t = (d - acu[k]) / ((acu[k + 1] - acu[k]) || 1); return [lerp(l.p[k][0], l.p[k + 1][0], t), lerp(l.p[k][1], l.p[k + 1][1], t)]; }
      for (j = 0; j < n; j++) {
        var d = (j + 0.5) * tot / n, A = at(d - L / 2), B = at(d + L / 2), m = at(d); if (A[0] < 0 || B[0] < 0 || A[0] > 1 || B[0] > 1) continue;
        var e = 0.003, p1 = Math.min(1, m[1] + e), p0 = Math.max(0, m[1] - e), mu = len(sub(P(m[0] + e, m[1], 1), P(m[0] - e, m[1], 1))) / (2 * e), mv = len(sub(P(m[0], p1, 1), P(m[0], p0, 1))) / (p1 - p0), tu = (B[0] - A[0]) * mu, tv = (B[1] - A[1]) * mv, tl = Math.sqrt(tu * tu + tv * tv) || 1;
        var pu = clamp(-tv / tl * w / 2 / Math.max(mu, 1e-3), -0.004, 0.004) * W, pv = -clamp(tu / tl * w / 2 / Math.max(mv, 1e-3), -0.03, 0.03) * H;
        path([[A[0] * W + pu, (1 - A[1]) * H + pv], [B[0] * W + pu, (1 - B[1]) * H + pv], [B[0] * W - pu, (1 - B[1]) * H - pv], [A[0] * W - pu, (1 - A[1]) * H - pv]]); x.closePath(); x.fill();
      }
    });
    x.restore();
  }

  var MAT = {}, GEO = {}, TEX = {}, IMG = {};
  function img(url) { return IMG[url] || (IMG[url] = new Promise(function (res) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = url; })); }
  function tint(im, w, h, col) { var c = cv(Math.max(2, Math.round(w)), Math.max(2, Math.round(h))), x = c.getContext('2d'); x.drawImage(im, 0, 0, c.width, c.height); x.globalCompositeOperation = 'source-in'; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); return c; }
  /* etiquetas: solo logos oficiales de assets/brand (no hay logo skate, asi que va la marca "off the wall") */
  function logoIn(x, r, bg, im, col, fw, fy, asp) { x.fillStyle = bg; x.fillRect(r[0], r[1], r[2], r[3]); if (!im) return; var w = r[2] * fw, h = w * (asp || im.height / im.width); x.drawImage(tint(im, w, h, col), r[0] + (r[2] - w) / 2, r[1] + r[3] * fy - h / 2, w, h); }
  var LA = 286.672 / 648;
  function drawTab(x, r, pl, im) { logoIn(x, r, pl ? '#f2f2f2' : '#d8202f', im, pl ? '#111111' : '#ffffff', 0.82, 0.5, LA); }
  function drawLabel(x, r, im) { logoIn(x, r, '#f4f3f0', im, '#d8202f', 0.84, 0.42, LA); }
  function drawBack(x, r, im) { logoIn(x, r, '#f4f3f0', im, '#27357c', 0.62, 0.45); }
  function insoleCv(w, im) {
    var h = Math.round(w * 0.2 / 0.09), c = cv(w, h), x = c.getContext('2d'), rr = rng(11), q, m = w / 0.09, bw = 0.026 * m, bl = 0.049 * m; x.fillStyle = '#c9bf9c'; x.fillRect(0, 0, w, h);
    for (q = 0; q < w * h / 14; q++) { x.fillStyle = rr() > 0.5 ? 'rgba(255,250,220,.10)' : 'rgba(90,80,50,.10)'; x.fillRect(rr() * w, rr() * h, rr() > 0.5 ? 4 : 1.5, 1.5); }
    if (im) { x.translate(w / 2, h - 0.065 * m); x.rotate(-PI / 2); x.strokeStyle = '#1d1a17'; x.lineWidth = w * 0.0075; x.strokeRect(-bl / 2, -bw / 2, bl, bw); var s = Math.min(bl * 0.92 / im.width, bw * 0.86 / im.height); x.drawImage(im, -im.width * s / 2, -im.height * s / 2, im.width * s, im.height * s); }
    return c;
  }
  function std(o) { return new T.MeshStandardMaterial(o); }
  /* lona de trama gruesa (hilos ~0.7 mm) y gamuza con pelo: distintas a simple vista */
  function tile2(kind, S) {
    if (kind !== 'duck' && kind !== 'nap') return tile(kind, S);
    var H = new Float32Array(S * S), c = cv(S, S), x = c.getContext('2d'), d = x.createImageData(S, S), r = rng(kind === 'nap' ? 5 : 8), n1 = noise(S, 3, 6), n2 = noise(S, 5, 24), n3 = noise(S, 9, 128), n4 = noise(S, 13, 64), i, j, h, v, o, K = 32;
    for (j = 0; j < S; j++) for (i = 0; i < S; i++) {
      if (kind === 'duck') { var a = i / S * K, b = j / S * K, ov = (Math.floor(a) + Math.floor(b)) % 2, sa = Math.sin(PI * (a % 1)), sb = Math.sin(PI * (b % 1)); h = ov ? sb * (0.6 + 0.4 * sa) : sa * (0.6 + 0.4 * sb); v = 120 + 110 * h + 14 * (r() - 0.5) + 20 * (n1(i, j) - 0.5); }
      else { var f = n3(i, j) * 0.5 + n4(i, j) * 0.3 + n2(i, j) * 0.2; h = f + 0.25 * r(); v = 128 + 190 * (f - 0.5) + 34 * (n1(i, j) - 0.5) + 60 * (r() - 0.5); }
      H[j * S + i] = h; v = clamp(v, 0, 255); o = (j * S + i) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = v; d.data[o + 3] = 255;
    }
    x.putImageData(d, 0, 0); return { c: c, H: H, S: S };
  }
  function tileMat(kind, S, mm, nk) { if (!TEX[kind]) { var t = tile2(kind, S); TEX[kind] = { m: tex(t.c, true, 1 / mm), n: tex(nrmFrom(t.H, t.S, t.S, nk), false, 1 / mm) }; } return TEX[kind]; }
  function urls(o) { var l = (o.logoUrl || 'assets/brand/vans-off-the-wall-blanco.svg').replace('off-the-wall-blanco.png', 'off-the-wall-blanco.svg'); return { l: l, i: o.insoleLogoUrl || l.replace(/[^\/]*$/, '') + 'vans-logo-negro.png' }; }
  function canTex(w, h) { var c = cv(w, h), t = tex(c, true); t.wrapS = t.wrapT = T.ClampToEdgeWrapping; return { c: c, x: c.getContext('2d'), t: t }; }
  function hiCommon(U) { /* todo lo que no depende de accent ni platform */
    var key = 'hi|' + U.l + '|' + U.i; if (MAT[key]) return MAT[key];
    var M = {}, V = function (n) { return new T.Vector2(n, n); };
    var duck = tileMat('duck', 512, 0.024, 2.6), nap = tileMat('nap', 512, 0.034, 2.4), ru = tileMat('rubber', 256, 0.02, 0.5), ha = tileMat('hatch', 256, 0.0135, 1.2), la = tileMat('lace', 256, 0.006, 1.0); tileMat('leather', 256, 0.012, 0.9);
    M.canvas = M.tongue = std({ color: 0x33302e, map: duck.m, normalMap: duck.n, normalScale: V(1.0), roughness: 0.82 });
    M.suede = new T.MeshPhysicalMaterial({ color: 0x39393a, map: nap.m, normalMap: nap.n, normalScale: V(0.55), roughness: 1, specularIntensity: 0.25, sheen: 0.55, sheenRoughness: 0.55, sheenColor: new T.Color(0x3c3c40), envMapIntensity: 0.55 });
    M.collar = std({ color: 0x1c1c1d, roughness: 0.95, map: duck.m, envMapIntensity: 0.6 });
    M.lining = std({ color: 0x151516, roughness: 0.9, side: T.DoubleSide, envMapIntensity: 0.7 });
    M.cream = std({ color: 0x2b2926, roughness: 0.85 });
    M.foxing = std({ color: 0xf3f4f6, map: ru.m, normalMap: ru.n, normalScale: V(0.3), roughness: 0.55, side: T.DoubleSide });
    M.bumper = std({ color: 0xeef0f3, map: ha.m, normalMap: ha.n, normalScale: V(0.8), roughness: 0.55 });
    M.band = std({ color: 0x232324, roughness: 0.5 }); M.lace = std({ color: 0xf6f6f4, map: la.m, normalMap: la.n, normalScale: V(0.6), roughness: 0.85 });
    M.hole = std({ color: 0x050505, roughness: 0.7 }); M.metal = std({ color: 0x8e8c88, roughness: 0.32, metalness: 0.9 });
    M.stitch = std({ color: 0xefeee6, roughness: 0.8 }); M.seam = std({ color: 0x3a3a3c, roughness: 0.8 });
    var os = outsole(true); M.gum = std({ map: tex(os.c, true), normalMap: tex(os.n, false), roughness: 0.62, side: T.DoubleSide });
    var L = canTex(480, 560), B = canTex(480, 400), I = canTex(512, 1138);
    M.label = std({ map: L.t, roughness: 0.7, side: T.DoubleSide }); M.back = std({ map: B.t, roughness: 0.7, side: T.DoubleSide }); M.insole = std({ map: I.t, roughness: 0.95 });
    drawLabel(L.x, [0, 0, 480, 560]); drawBack(B.x, [0, 0, 480, 400]); I.x.drawImage(insoleCv(512), 0, 0);
    M._ready = Promise.all([img(U.l).then(function (im) { drawLabel(L.x, [0, 0, 480, 560], im); L.t.needsUpdate = true; }), img(U.i).then(function (im) { drawBack(B.x, [0, 0, 480, 400], im); I.x.drawImage(insoleCv(512, im), 0, 0); B.t.needsUpdate = I.t.needsUpdate = true; })]);
    MAT[key] = M; return M;
  }
  function matHi(accent, pl, U) {
    var key = 'H|' + accent + '|' + pl + '|' + U.l + '|' + U.i; if (MAT[key]) return MAT[key];
    var C = hiCommon(U), M = {}, k, le = TEX.leather, sk = 'st|' + accent, pk = 'pf|' + accent, tk = 'tb|' + pl + U.l; for (k in C) M[k] = C[k];
    M.stripe = MAT[sk] || (MAT[sk] = std({ color: new T.Color(accent), map: le.m, normalMap: le.n, normalScale: new T.Vector2(0.45, 0.45), roughness: 0.42 }));
    M.perf = MAT[pk] || (MAT[pk] = std({ color: new T.Color(accent).multiplyScalar(0.42), roughness: 0.8 }));
    if (!MAT[tk]) { var t = canTex(1024, 440), R = [0, 0, 1024, 440]; drawTab(t.x, R, pl); MAT[tk] = std({ map: t.t, roughness: 0.55 }); MAT[tk]._rd = img(U.l).then(function (im) { drawTab(t.x, R, pl, im); t.t.needsUpdate = true; }); }
    M.tab = MAT[tk]; M._ready = Promise.all([C._ready, M.tab._rd]); MAT[key] = M; return M;
  }
  function matLo(detail, accent, pl, U) {
    var key = 'L|' + detail + '|' + accent + '|' + pl + '|' + U.l + '|' + U.i; if (MAT[key]) return MAT[key];
    var k = detail === 'mid' ? 1 : 0.5, A = canTex(AW * k, AH * k), x = A.x, os = outsole(false), r = RECT.insole; x.scale(k, k);
    x.fillStyle = '#222'; x.fillRect(0, 0, AW, AH); drawUpper(x, accent);
    x.drawImage(os.c, RECT.gum[0], RECT.gum[1], RECT.gum[2], RECT.gum[3]);
    SWK.forEach(function (n, i) { x.fillStyle = SW[n]; x.fillRect(1260 + (i % 4) * 64, 1040 + Math.floor(i / 4) * 64, 64, 64); });
    function labels(a, b) { drawTab(x, RECT.tab, pl, a); drawLabel(x, RECT.label, a); drawBack(x, RECT.back, b); x.drawImage(insoleCv(256, b), r[0], r[1], r[2], r[3]); }
    labels();
    var M = { all: std({ map: A.t, roughness: 0.78, side: T.DoubleSide }), _ready: Promise.all([img(U.l), img(U.i)]).then(function (a) { labels(a[0], a[1]); A.t.needsUpdate = true; }) };
    MAT[key] = M; return M;
  }

  /* geometrias compartidas: [{name, geo}] */
  function parts(detail, foot, pl) {
    var bk = detail + (pl ? 'P' : ''), key = bk + foot, A, out = [], tris = 0, R = foot === 'R', ALL = new Acc();
    if (GEO[key]) return GEO[key];
    A = GEO[bk] || (GEO[bk] = build(detail, pl ? PLAT : 0));
    NAMES.forEach(function (n) {
      var a = A[n], b = new Acc(), q, t, lab = n === 'tab' || n === 'insole' || n === 'label' || n === 'back'; if (!a.i.length) return;
      b.p = a.p.slice(); b.n = a.n.slice(); b.t = a.t.slice(); b.i = a.i.slice();
      if (R) { for (q = 0; q < b.p.length; q += 3) { b.p[q] = -b.p[q]; b.n[q] = -b.n[q]; } for (q = 0; q < b.i.length; q += 3) { t = b.i[q + 1]; b.i[q + 1] = b.i[q + 2]; b.i[q + 2] = t; } if (lab) for (q = 0; q < b.t.length; q += 2) b.t[q] = 1 - b.t[q]; }
      tris += b.i.length / 3;
      if (detail === 'high') { out.push({ name: n, geo: b.build() }); return; }
      var r = RECT[n], o = ALL.p.length / 3, si = SWK.indexOf(n), sx = 1292 + (si % 4) * 64, sy = 1072 + Math.floor(si / 4) * 64;
      for (q = 0; q < b.t.length; q += 2) { if (r) { var u = clamp(b.t[q], 0.002, 0.998), v = clamp(b.t[q + 1], 0.002, 0.998); b.t[q] = (r[0] + u * r[2]) / AW; b.t[q + 1] = 1 - (r[1] + (1 - v) * r[3]) / AH; } else { b.t[q] = sx / AW; b.t[q + 1] = 1 - sy / AH; } }
      for (q = 0; q < b.p.length; q++) { ALL.p.push(b.p[q]); ALL.n.push(b.n[q]); }
      for (q = 0; q < b.t.length; q++) ALL.t.push(b.t[q]);
      for (q = 0; q < b.i.length; q++) ALL.i.push(b.i[q] + o);
    });
    if (detail !== 'high') out.push({ name: 'all', geo: ALL.build() });
    return (GEO[key] = { parts: out, tris: tris });
  }
  function sk8Hi(opts) {
    opts = opts || {};
    var detail = opts.detail === 'low' || opts.detail === 'mid' ? opts.detail : 'high', foot = opts.foot === 'L' ? 'L' : 'R', pl = !!opts.platform, U = urls(opts);
    var accent = '#' + new T.Color(opts.accent === undefined || opts.accent === null ? '#f1f1ee' : opts.accent).getHexString();
    var M = detail === 'high' ? matHi(accent, pl, U) : matLo(detail, accent, pl, U), G = parts(detail, foot, pl), grp = new T.Group(); grp.name = 'sk8hi';
    G.parts.forEach(function (p) { var m = new T.Mesh(p.geo, M[p.name]); m.name = p.name; m.castShadow = p.name !== 'stitch' && p.name !== 'perf' && p.name !== 'seam'; m.receiveShadow = true; grp.add(m); });
    grp.userData.tris = G.tris; grp.userData.detail = detail; grp.userData.foot = foot; grp.userData.platform = pl; grp.userData.ready = M._ready;
    return grp;
  }
  root.VS_Shoe = root.VS_Shoe || {};
  root.VS_Shoe.sk8Hi = sk8Hi;
  root.VS_Shoe.sk8HiParts = parts;
})(window);
