/* Vans Classic Slip-On damero negro/blanco - modelo medido sobre las fotos de producto (slip-on-checker-*).
   window.VS_Shoe.slipOn({detail:'high'|'mid'|'low', foot:'R'|'L', platform, logoUrl, insoleLogoUrl, gore:'white'|'black', line}) -> THREE.Group, mira a +Z, suela en y=0, 0.30 m.
   Por defecto sigue las fotos: elastico blanco y vira sin linea negra. gore:'black' y line:true dan la otra variante.
   Curvas en PIXELES de slip-on-checker-lateral.png: z = 0.15-(px-36)*PX, y = (547-py)*PX. El corte es un domo continuo D(u,th)
   truncado en la boca; los paneles son parches con offset. El UV del damero es el desarrollo plano de esa superficie.
   Geometria, texturas y materiales se comparten por clave: no hacer dispose de ellos. */
(function (root) {
  'use strict';
  var T = root.THREE;
  if (!T) return;
  var PI = Math.PI, PX = 0.3 / 725, SX = 0.000417, CX = -0.0033, S0 = 56, S1 = 750, ZM = 600, LIFT = 0;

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
  function zPx(px) { return 0.15 - (px - 36) * PX; }
  function yPx(py) { return (547 - py) * PX; }
  function pxZ(z) { return 36 + (0.15 - z) / PX; }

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

  /* ---------------- perfil lateral (slip-on-checker-lateral.png) ---------------- */
  var zh = pchip([[300, 719], [305.6, 720], [308, 724.5], [312, 728], [320, 732.5], [328, 735.5], [346, 740.5], [356, 743], [370, 746], [380, 748], [400, 750], [412, 750], [437, 750], [480, 750]]);
  function sOf(px, py) { return px <= ZM ? px : ZM + (px - ZM) * (S1 - ZM) / (zh(py) - ZM); }
  function pxOf(s, py) { /* talon segun la altura; la lengua se abomba hacia atras */
    if (s > ZM) return ZM + (s - ZM) * (zh(py) - ZM) / (S1 - ZM);
    return s + 11 * Math.sin(PI * clamp((py - fTop(s)) / (334 - Math.min(fTop(s), 320)), 0, 1)) * sstep(385, 447, s) * (1 - sstep(449, 470, s));
  }
  var fYb = pchip([[36, 422], [56, 427], [62, 429.5], [80, 436], [110, 444.5], [156, 451.5], [230, 459.5], [310, 463.5], [400, 464], [504, 462], [570, 458], [640, 453], [718, 443], [761, 437]]);
  var fTop = pchip([[56, 426.2], [60, 424.5], [80, 419], [100, 414.8], [120, 411], [140, 407.2], [160, 403.2], [180, 399], [200, 394.8], [220, 389.8], [240, 383.8], [260, 377.2], [280, 369.5], [300, 361.2], [320, 352.4], [340, 343], [360, 332], [380, 320.4], [400, 308], [420, 294.3], [440, 280.5], [447, 275.5], [470, 266], [500, 260], [560, 256], [640, 262], [700, 268], [750, 272]]);
  var fEd = pchip([[449, 337], [458, 346], [466, 354.5], [470, 360], [480, 363.5], [500, 366], [530, 368.8], [562, 369.6], [590, 367], [630, 358], [670, 341], [690, 330], [710, 314], [716, 308.5], [720, 305.8]].map(function (p) { return [sOf(p[0], p[1]), p[1]]; }));
  var fC = pchip([[56, -0.0040], [235, -0.0010], [300, 0], [500, 0], [600, -0.0012], [750, CX]]);
  var fP = pchip([[56, 2.0], [200, 2.0], [300, 1.85], [400, 1.78], [447, 1.75], [480, 2.0], [540, 3.2], [600, 4], [750, 5]]);
  var fQ = pchip([[56, 2.0], [300, 2.0], [400, 2.05], [447, 2.1], [520, 2.0], [750, 2.0]]);
  function sU(a) { return S0 + (S1 - S0) * (1 - Math.cos(PI * a)) / 2; }
  function uS(s) { return Math.acos(clamp(1 - 2 * (s - S0) / (S1 - S0), -1, 1)) / PI; }
  function wUp(s, sd, f) {
    var d = (s - S0) / (S1 - S0) * 701, k = (sd > 0 ? KL : KM)(d) * SX + 0.0036, c = d > 350 ? 1 : capF(d), q;
    if (d > 350) { var e = lerp(2.3, 2.12, f), kk = sstep(0, 0.65, f) * sstep(400, 500, s); q = lerp(74, 172, Math.sqrt(f)); if (d > 701 - q) c = Math.pow(Math.max(0, 1 - Math.pow((d - 701 + q) / q, e)), 1 / e); k = lerp(k, Math.max(k, 0.0405), kk); }
    return k * c;
  }
  /* domo virtual completo: la capellada lo cubre hasta el filo de la lengua (s=447) y despues queda truncado en la boca */
  function edge(s) { if (s <= 447) return fTop(s); if (s < 449) { var b = fYb(s), t = fTop(s), a0 = Math.asin((b - 337) / (b - t)); return b - (b - t) * Math.sin(lerp(PI / 2, a0, (s - 447) / 2)); } return fEd(s); }
  function D(u, th) {
    u = wrapU(u); var sd = u < 0 ? -1 : 1, s = sU(Math.abs(u)), b, t, f, py, W, c;
    if (th > PI / 2) { th = PI - th; sd = -sd; } if (th < 0) th = 0;
    b = fYb(s); t = fTop(s); f = Math.sin(th); py = lerp(b, t, f);
    W = wUp(s, sd, clamp((b - py) / 125, 0, 1)); c = lerp(CX, fC(s), sstep(0, 0.02, W)); W = Math.max(0, W + sd * (CX - c));
    return [c + sd * W * Math.pow(Math.max(0, 1 - Math.pow(f, fP(s))), 1 / fQ(s)) * (1 + 0.03 * sstep(470, 600, s) * Math.sin(PI * clamp((b - py) / 125, 0, 1))), yPx(py) + LIFT, zPx(pxOf(s, py))];
  }
  function thPy(s, py) { var b = fYb(s), t = fTop(s); return Math.asin(clamp((b - py) / Math.max(0.3, b - t), 0, 1)); }
  function pyPhi(s, phi) { return lerp(fYb(s), edge(s), Math.sin(clamp(phi, 0, 1) * PI / 2)); }
  function phiPy(s, py) { var b = fYb(s), t = edge(s); return Math.asin(clamp((b - py) / Math.max(0.3, b - t), 0, 1)) * 2 / PI; }
  function DN(u, th) {
    var e = 0.0035, n = norm(cross(sub(D(u + e, th), D(u - e, th)), sub(D(u, th + 0.05), D(u, Math.max(0, th - 0.05))))), p = D(u, th), s = sU(Math.abs(wrapU(u)));
    var r = [p[0] - fC(s), (p[1] - LIFT - yPx(fYb(s))) * 0.8 + 0.001, s > 600 ? -(s - 600) / 145 * 0.04 : (s < 180 ? (180 - s) / 120 * 0.03 : 0)];
    return dot(n, r) < 0 ? neg(n) : n;
  }
  function tp(u, phi) { var s = sU(Math.abs(wrapU(u))); return phi >= 1 && s <= 447 ? PI / 2 : thPy(s, pyPhi(s, phi)); }
  function P(u, phi) { return D(u, tp(u, phi)); }
  function N(u, phi) { return DN(u, tp(u, phi)); }
  function curve(pts) { return pchip(pts.map(function (p) { return [sOf(p[0], p[1]), p[1]]; })); }
  function sv(sd, s, py, off) { var u = sd * uS(s), th = thPy(s, py), n = DN(u, th); return { p: add(D(u, th), n, off || 0), n: n }; }

  var cUp = pchip([[370, 390], [374, 381], [380, 377.5], [390, 372], [400, 366], [416, 355.5], [437, 341], [447, 331], [449, 330]]);
  var cLow = pchip([[370, 390], [373, 398], [380, 405.5], [390, 411], [410, 420], [440, 433.5], [470, 445], [490, 456], [500, 463], [505, 466]]);
  var cG = pchip([[372, 400], [390, 393], [430, 376], [467, 360.5], [471, 359]]);
  var cCount = curve([[640, 455], [648, 438], [656, 423], [666, 408], [678, 396], [692, 385], [708, 375], [730, 361.5], [743, 355]]);

  /* ---------------- damero: desarrollo plano de la superficie (relajacion de resortes), en metros, sin deformar ---------------- */
  var SQ = 0.01415, FLAT = {};
  function relax(G, uv, pin, it) {
    var ni = G.length - 1, nj = G[0].length - 1, E = [], i, j, k;
    function e(a, b, c, d) { if (c < 0 || c > ni || d < 0 || d > nj) return; var l = len(sub(G[a][b], G[c][d])); if (l > 1e-5) E.push([uv[a][b], uv[c][d], l, pin(a, b), pin(c, d)]); }
    for (i = 0; i <= ni; i++) for (j = 0; j <= nj; j++) { e(i, j, i + 1, j); e(i, j, i, j + 1); e(i, j, i + 1, j + 1); e(i, j, i + 1, j - 1); }
    for (k = 0; k < it; k++) E.forEach(function (c) { var dx = c[1][0] - c[0][0], dy = c[1][1] - c[0][1], l = Math.sqrt(dx * dx + dy * dy) || 1e-9, m = (l - c[2]) / l * 0.5; if (!c[3]) c[0][0] += dx * m; if (c[3] < 2) c[0][1] += dy * m; if (!c[4]) c[1][0] -= dx * m; if (c[4] < 2) c[1][1] -= dy * m; });
    var s = 0, n = 0; E.forEach(function (c) { var l = Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]); if (c[2] > 0.001) { s += Math.abs(l / c[2] - 1); n++; } });
    return s / n;
  }
  var AM = 72, AJ = 16, A1 = uS(505);
  function flatFront() { /* las dos bandas juntas: j = 0 borde interno, AJ la cresta, 2*AJ borde externo */
    var i, j, G = [], uv = [], L = 0, l, r, sv0 = LIFT, tip; if (FLAT.f) return FLAT.f; LIFT = 0; tip = D(1e-6, PI / 2);
    for (i = 0; i <= AM; i++) {
      G[i] = []; uv[i] = []; for (j = 0; j <= 2 * AJ; j++) G[i][j] = D((j < AJ ? -1 : 1) * (0.004 + (A1 - 0.004) * i / AM), PI / 2 * (1 - Math.abs(j - AJ) / AJ));
      if (i) L += len(sub(G[i][AJ], G[i - 1][AJ])); else L = len(sub(G[0][AJ], tip));
      [1, -1].forEach(function (sd) { l = 0; for (var k = 0; k <= AJ; k++) { var p = G[i][AJ + sd * k]; if (k) l += len(sub(p, G[i][AJ + sd * (k - 1)])); uv[i][AJ + sd * k] = [sd * lerp(Math.abs(p[0] - tip[0]), l, sstep(0.01, 0.05, L)), lerp(tip[2] - p[2], L + l * 0.12, sstep(0.0, 0.06, L))]; } });
    }
    r = relax(G, uv, function () { return 0; }, 1500); LIFT = sv0;
    /* ubicacion: cresta sobre V, origen en la punta */
    var a = uv[16][AJ], b = uv[50][AJ], t = Math.atan2(b[0] - a[0], b[1] - a[1]), c = Math.cos(t), n = Math.sin(t), o = [a[0], a[1]], La = 0; for (i = 1; i <= 16; i++) La += len(sub(G[i][AJ], G[i - 1][AJ]));
    La += len(sub(G[0][AJ], tip)); uv.forEach(function (q) { q.forEach(function (e) { var x = e[0] - o[0], y = e[1] - o[1]; e[0] = x * c - y * n; e[1] = x * n + y * c + La; }); });
    return (FLAT.f = { uv: uv, strain: r });
  }
  function bil(uv, a, b, ni, nj) { var i = clamp(Math.floor(a), 0, ni - 1), j = clamp(Math.floor(b), 0, nj - 1), x = clamp(a - i, 0, 1), y = clamp(b - j, 0, 1), q = [0, 1].map(function (k) { return lerp(lerp(uv[i][j][k], uv[i + 1][j][k], x), lerp(uv[i][j + 1][k], uv[i + 1][j + 1][k], x), y); }); return q; }
  function uvFront(u, th) {
    var sd = u < 0 ? -1 : 1, q = bil(flatFront().uv, (Math.abs(u) - 0.004) / (A1 - 0.004) * AM, AJ + sd * (1 - th / (PI / 2)) * AJ, AM, 2 * AJ), x = q[0] / (2 * SQ), w = (q[1] / SQ + 0.46) / 2 - 3, r = Math.sqrt(x * x + 0.16) - 0.4;
    /* leve sesgo de la tela, ajustado por correlacion con la foto lateral */
    return [x * (0.978 + 0.02 * w) + 0.265 + 0.04 * w, 3.07 + 0.997 * w - 0.10 * r - 0.015 * x * x - 0.025 * w * w];
  }
  var BM = 48, BJ = 10, B0 = uS(sOf(632, 462));
  function flatBack() {
    var i, j, G, uv, L, l; if (FLAT.b) return FLAT.b; var sv0 = LIFT; LIFT = 0; G = []; uv = []; L = 0;
    for (i = 0; i <= BM; i++) { var u = lerp(B0, 2 - B0, i / BM), s = sU(Math.abs(wrapU(u))); G[i] = []; uv[i] = []; for (j = 0; j <= BJ; j++) G[i][j] = D(u, thPy(s, fYb(s) - j / BJ * 92)); if (i) L += len(sub(G[i][3], G[i - 1][3])); l = 0; for (j = 0; j <= BJ; j++) { if (j) l += len(sub(G[i][j], G[i][j - 1])); uv[i][j] = [L, l]; } }
    var mid = L / 2; uv.forEach(function (c) { c.forEach(function (q) { q[0] -= mid; }); });
    var r = relax(G, uv, function (i, j) { return i === BM / 2 && j === 0 ? 2 : 0; }, 500); LIFT = sv0;
    /* fila de la foto: el eje del talon horizontal */
    var a = uv[BM / 2 - 4][2], b = uv[BM / 2 + 4][2], t = Math.atan2(b[1] - a[1], b[0] - a[0]), ct = Math.cos(-t), st = Math.sin(-t); uv.forEach(function (c) { c.forEach(function (q) { var x = q[0], y = q[1]; q[0] = x * ct - y * st; q[1] = x * st + y * ct; }); });
    var base = uv[BM / 2][0]; base = [base[0], base[1]]; uv.forEach(function (c) { c.forEach(function (q) { q[0] -= base[0]; q[1] -= base[1]; }); });
    return (FLAT.b = { uv: uv, strain: r });
  }
  function uvBack(u, py) { var s = sU(Math.abs(wrapU(u))), q = bil(flatBack().uv, (u < 0 ? u + 2 - B0 : u - B0) / (2 - 2 * B0) * BM, (fYb(s) - py) / 92 * BJ, BM, BJ); return [q[0] / (2 * SQ * 0.97) * 0.95 + 0.25, (q[1] / (SQ * 0.97) + 0.53) / 2 * 1.06 + 0.937 - 0.10 * Math.abs(q[0]) / (2 * SQ)]; }

  /* ---------------- suela ---------------- */
  var fBot = pchip([[36, 507], [45, 510], [60, 514], [90, 521.5], [150, 534], [230, 542], [320, 546.4], [400, 547], [550, 546.5], [630, 544.5], [690, 541], [730, 535], [761, 529]]);
  var OFFH = pchip([[0, 0.0012], [0.06, 0.0030], [0.2, 0.0041], [0.5, 0.0048], [0.72, 0.0050], [0.80, 0.0049], [0.91, 0.0044], [1, 0.0036]]);
  function F(u, h, off) {
    var e = 0.002, p = outl(u), a = outl(u - e), b = outl(u + e), tx = b[0] - a[0], tz = b[1] - a[1], l = Math.sqrt(tx * tx + tz * tz) || 1, nx = tz / l, nz = -tx / l;
    if (nx * (p[0] - CX) + nz * p[1] < 0) { nx = -nx; nz = -nz; }
    var px = pxZ(p[1] + nz * 0.004), toe = clamp(nz, 0, 1), heel = clamp(-nz, 0, 1);
    var o = OFFH(h) + 0.0014 * Math.abs(nx) - 0.0010 * toe - 0.0012 * heel - toe * 0.0030 * sstep(0.72, 1, h) - toe * 0.0030 * (1 - sstep(0, 0.3, h)) - heel * 0.0046 * (1 - sstep(0.05, 0.5, h)) - heel * 0.0028 * sstep(0.75, 1, h) + (off || 0);
    return [p[0] + nx * o, lerp(yPx(fBot(px)) * (1 - 0.3 * Math.min(1, LIFT / 0.02)), yPx(fYb(px)) + LIFT, h), p[1] + nz * o];
  }
  function FN(u, h) {
    var e = 0.003, n = norm(cross(sub(F(u + e, h), F(u - e, h)), sub(F(u, Math.min(1, h + 0.02)), F(u, Math.max(0, h - 0.02))))), p = F(u, h);
    return dot(n, [p[0] - CX, 0, p[2]]) < 0 ? neg(n) : n;
  }
  function fh(h) { return 1 - (1 - h) * 0.0343 / (0.0343 + LIFT); } /* fraccion de alto medida en la foto, desde el borde superior */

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

  /* ---------------- construccion ---------------- */
  function build(detail, platform) {
    LIFT = platform ? 0.022 : 0;
    var hi = detail === 'high', mid = detail === 'mid', A = {}, names = ['checker', 'canvas', 'gore', 'binding', 'lining', 'piping', 'foxing', 'groove', 'band', 'bumper', 'gum', 'insole', 'tab', 'label', 'stitch'], i;
    names.forEach(function (n) { A[n] = new Acc(); });
    function Q(a, b, c) { return hi ? a : (mid ? b : c); }
    function surf(u, phi, off) { var n = N(u, phi), p = P(u, phi); return { p: off ? add(p, n, off) : p, n: n, uv: [p[2], p[1] + Math.abs(p[0]) * 0.5] }; }
    function uList(a, b, n) { var r = [], i; for (i = 0; i <= n; i++) r.push(lerp(a, b, i / n)); return r; }
    function sList(a, b, n) { return uList(0, 1, n).map(function (t) { return uS(lerp(a, b, t)); }); }
    function both(fn) { fn(1); fn(-1); }
    function fr(c) { return function (s) { return phiPy(s, c(s)); }; }
    var strip = uList(447, 449, Q(12, 5, 4)).map(uS), uF = uList(0, uS(447), Q(40, 20, 15)).slice(0, -1).concat(strip, sList(449, 505, Q(8, 3, 2)).slice(1));
    var uB = uList(uS(505), 1, Q(34, 16, 12)).slice(1), us = uF.concat(uB), ring = us.slice(1).reverse().map(function (x) { return -x; }).concat(us);

    /* capellada: malla unica con el damero; no se arma donde quedan elastico y cana */
    (function () {
      var rg = uF.slice(1).reverse().map(function (x) { return -x; }).concat(uF), nph = Q(22, 9, 7), ids = [], i, j, U = [], a = A.checker, mg = hi ? 7 : 3;
      for (i = 0; i < rg.length; i++) { ids[i] = []; U[i] = []; for (j = 0; j <= nph; j++) { var u = rg[i] || 1e-6, phi = j / nph, s = sU(Math.abs(u)), o = surf(u, phi, 0), py = pyPhi(s, phi); ids[i][j] = a.v(o.p, o.n, uvFront(u, tp(u, phi))); U[i][j] = s > 380 && py < cLow(s) - mg && (s > 449 || py > cUp(s) + mg); } }
      for (i = 0; i < rg.length - 1; i++) for (j = 0; j < nph; j++) { if (U[i][j] && U[i + 1][j] && U[i][j + 1] && U[i + 1][j + 1]) continue; a.tri(ids[i][j], ids[i + 1][j], ids[i][j + 1]); a.tri(ids[i][j + 1], ids[i + 1][j], ids[i + 1][j + 1]); }
    })();
    function patch(acc, l, fa, fb, nf, off, o) {
      o = o || {}; var ni = l.length - 1, b = o.bev || 0.05, rows = hi ? [[0, -0.0005], [0, off * 0.9], [b, off]] : [[0, off]], j;
      for (j = 1; j < nf; j++) rows.push([j / nf, off]);
      if (hi) rows.push([1 - b, off], [1, off * 0.9], [1, -0.0005]); else if (o.skirt) rows.push([1, off], [1, -0.0008]); else rows.push([1, off]);
      acc.grid(ni + (hi ? 2 : 0), rows.length - 1, function (i, j) {
        var k = hi ? i - 1 : i, u = l[clamp(k, 0, ni)], s = sU(Math.abs(wrapU(u))), a = fa(s), c = Math.max(a, fb(s)), r = rows[j], phi = lerp(a, c, r[0]);
        var q = surf(u, phi, o.offs ? (r[1] < 0 ? r[1] : o.offs(s, r[1], pyPhi(s, phi))) : k < 0 || k > ni ? -0.0005 : r[1]); if (o.uv) q.uv = o.uv(u, pyPhi(s, phi)); return q;
      });
    }
    var DQ = 0.0007, DC = 0.0016;
    both(function (sd) { patch(A.gore, sList(373, 447, Q(16, 6, 4)).slice(0, -1).concat(sList(447.02, 449, 1), sList(449, 470, Q(8, 3, 2)).slice(1)).map(function (u) { return sd * u; }), fr(function (s) { return cG(s) + 3; }), function (s) { return s <= 447.5 ? phiPy(s, cUp(s)) : 1; }, Q(5, 2, 2), hi ? 0.0003 : 0.0009); });
    var qh = sList(377, 447, Q(14, 6, 5)).concat(sList(449, 505, Q(14, 5, 4)), uB.slice(0, -1)), qr = qh.concat([1], qh.slice().reverse().map(function (u) { return 2 - u; }));
    patch(A.canvas, qr, function (s) { return s < 501 ? phiPy(s, cLow(s)) : 0; }, function (s) { return s < 469 ? phiPy(s, cG(s)) : 1; }, Q(12, 6, 4), DQ, { offs: function (s, o, py) { return !hi && s > 600 && py > cCount(s) + 6 ? -0.0016 : o; } });
    var uC = uS(sOf(641, 452)); patch(A.checker, uList(uC, 2 - uC, Q(54, 26, 18)), function () { return 0; }, fr(cCount), Q(8, 4, 3), DC, { uv: uvBack, skirt: 1 });

    /* ---- forro crema y borde de la boca ---- */
    function thick(s) { return s < 449.5 ? lerp(0.0024, 0.0013, sstep(441, 447, s)) : lerp(0.0013, 0.0062, sstep(452, 515, s)); }
    function inner(u, phi) {
      var s = sU(Math.abs(wrapU(u))), n = N(u, phi), t = thick(s), m = N(u, Math.min(phi, 0.6)), hl = Math.sqrt(m[0] * m[0] + m[2] * m[2]) || 1;
      if (s < 150) t = Math.min(t, 0.3 * (yPx(edge(s)) - yPx(fYb(s))) + 0.0002);
      return add(P(u, phi), norm(mix(n, [m[0] / hl, 0, m[2] / hl], sstep(470, 520, s))), -t);
    }
    var nin = Q(12, 5, 3), FLOOR = 0.0275 + LIFT, liA = hi ? ring : ring.filter(function (u) { return sU(Math.abs(u)) > 250; }), liB = hi ? [liA] : [liA.filter(function (u) { return u < 0; }).map(function (u) { return u + 2; }).sort(function (a, b) { return a - b; })];
    if (!hi) liB = [us.filter(function (u) { return sU(u) > 250 && u < 1; }).concat([1], us.filter(function (u) { return sU(u) > 250 && u < 1; }).reverse().map(function (u) { return 2 - u; }))];
    liB.forEach(function (l) {
      A.lining.auto(l.length - 1, nin + 1, function (i, j) { var u = l[i] || 1e-6, b; if (j) return inner(u, (j - 1) / nin); b = inner(u, 0); return [b[0], Math.min(FLOOR - 0.002, b[1]), b[2]]; },
        function (p) { return [p[2], p[1]]; }, function (p, i, j) { return neg(N(l[i] || 1e-6, clamp((j - 1) / nin, 0, 1))); });
    });
    (function () {
      var nk = Q(7, 3, 2), bk = us.filter(function (u) { return sU(u) >= 447.9; }), l = bk.filter(function (u) { return u < 0.99999; }).concat([1], bk.filter(function (u) { return u < 0.99999; }).reverse().map(function (u) { return 2 - u; }));
      A.piping.auto(l.length - 1, nk, function (i, j) { var u = l[i], s = sU(Math.abs(wrapU(u))), k = j / nk, o = add(P(u, 1), N(u, 1), s > 469 ? DQ * 0.9 : 0.0002), m = mix(o, inner(u, 1), (1 - Math.cos(PI * k)) / 2); m[1] += Math.sin(PI * k) * thick(s) * 0.26; return m; },
        function (p) { return [p[2], p[0]]; }, function (p, i, j) { var n = N(l[i], 0.6), c = Math.cos(PI * j / nk); return [n[0] * c, Math.max(0.2, n[1]) * 0.5 + Math.sin(PI * j / nk), n[2] * c]; });
    })();
    (function () {
      var ni = Q(36, 12, 8), nj = Q(8, 4, 2);
      A.insole.grid(ni, nj, function (i, j) {
        var u = lerp(hi ? 0.12 : 0.33, 0.995, i / ni), p = mix(inner(-u, 0), inner(u, 0), lerp(-0.02, 1.02, j / nj)), e = Math.abs(j / nj * 2 - 1);
        p[1] = FLOOR + 0.0018 * e * e * e * e; return { p: p, n: [0, 1, 0], uv: [clamp(0.5 - (p[0] - CX) / 0.09, 0, 1), clamp((p[2] + 0.15) / 0.2, 0, 1)] };
      });
    })();

    /* ---- ribete: un solo tubo continuo, de la goma a la escotadura, por el filo de la lengua y vuelta ---- */
    var rib = (function () {
      var k = [[501, 465], [490, 456.5], [470, 445.5], [440, 433.5], [410, 420], [390, 410.5], [379, 403.5], [372.5, 396], [370, 389], [372.5, 382], [380, 377], [396, 369], [416, 356], [434, 342.5], [443, 334], [447.4, 327]], h = [], i, j, q;
      for (i = 0; i < k.length - 1; i++) for (j = 0; j < 8; j++) { var a = k[Math.max(0, i - 1)], b = k[i], c = k[i + 1], d = k[Math.min(k.length - 1, i + 2)], x = j / 8; q = [0, 1].map(function (m) { return 0.5 * (2 * b[m] + (c[m] - a[m]) * x + (2 * a[m] - 5 * b[m] + 4 * c[m] - d[m]) * x * x + (3 * b[m] - a[m] - 3 * c[m] + d[m]) * x * x * x); }); h.push([q[0], thPy(q[0], q[1])]); }
      var t0 = thPy(447.6, 327); for (i = 0; i <= 24; i++) h.push([447.6, lerp(t0, PI / 2, i / 24)]);
      return h;
    })();
    function ribSide(sd) { return rib.map(function (q) { var u = sd * uS(q[0]), n = DN(u, q[1]); return { p: D(u, q[1]), n: n }; }); }
    var ribAll = ribSide(1).concat(ribSide(-1).reverse().slice(1));
    function resample(pts, n) { var a = [0], i, r = [], k = 0; for (i = 1; i < pts.length; i++) a[i] = a[i - 1] + len(sub(pts[i].p, pts[i - 1].p)); for (i = 0; i <= n; i++) { var d = a[a.length - 1] * i / n; while (k < pts.length - 2 && a[k + 1] < d) k++; var t = (d - a[k]) / ((a[k + 1] - a[k]) || 1); r.push({ p: mix(pts[k].p, pts[k + 1].p, t), n: norm(mix(pts[k].n, pts[k + 1].n, t)), l: d }); } return r; }
    (function () {
      var n = Q(170, 84, 56), m = Q(12, 7, 5), r = resample(ribAll, n); if (hi) r.forEach(function (q, i) { if (i > 1 && i < n - 1) q.n = norm(add(add(r[i - 1].n, q.n, 1), r[i + 1].n, 1)); });
      A.binding.grid(n, m, function (i, j) {
        var q = r[i], t = norm(sub(r[Math.min(n, i + 1)].p, r[Math.max(0, i - 1)].p)), b = norm(cross(t, q.n)), a = j / m * 2 * PI, ca = Math.cos(a), sa = Math.sin(a), k = Math.sqrt(clamp(Math.min(i, n - i) / n * 22 + 0.05, 0, 1)), free = sstep(0.30, 0.36, i / n) * (1 - sstep(0.64, 0.70, i / n)), w = 0.0023 * (0.5 + 0.5 * k), h = 0.0017 * k * (sa < 0 ? lerp(0.4, 1, free) : 1);
        return { p: add(add(q.p, b, Math.sign(ca) * Math.pow(Math.abs(ca), 0.8) * w), q.n, 0.0002 + Math.sign(sa) * Math.pow(Math.abs(sa), 0.8) * h), n: norm(add(add([0, 0, 0], b, ca / w), q.n, sa / h)), uv: [q.l, j / m * 0.011] };
      });
    })();
    /* etiqueta VANS, cosida bajo el ribete del lado externo */
    (function () {
      var ni = Q(12, 4, 2), nj = Q(3, 1, 1);
      A.label.grid(ni + 2, nj + 2, function (i, j) {
        var a = clamp(i - 1, 0, ni) / ni, b = clamp(j - 1, 0, nj) / nj, sk = i === 0 || i === ni + 2 || j === 0 || j === nj + 2, q = sv(1, 411 + a * 51 + b * 9, 412.5 + a * 22 - b * 19, sk ? 0.0005 : 0.0015);
        return { p: q.p, n: q.n, uv: [a, b] };
      });
    })();

    /* ---- suela ---- */
    var nu = Q(112, 60, 44), arc = [0];
    function uo(i) { return -1 + 2 * i / nu; }
    for (i = 1; i <= nu; i++) { var o1 = outl(uo(i - 1)), o2 = outl(uo(i)); arc[i] = arc[i - 1] + Math.hypot(o2[0] - o1[0], o2[1] - o1[1]); }
    function AUo(u) { var x = (u + 1) / 2 * nu, k = clamp(Math.floor(x), 0, nu - 1); return lerp(arc[k], arc[k + 1], x - k); }
    function foxRows(acc, rows) { acc.grid(nu, rows.length - 1, function (i, j) { var u = uo(i), r = rows[j], p = F(u, r[0], r[1] === -0.0085 ? lerp(-0.0085, -0.003, sstep(0.15, 0.4, Math.abs(u))) : r[1] || 0), n = FN(u, r[0]); if (r[2]) n = norm(add(n, r[2], 1.4)); return { p: p, n: n, uv: [arc[i], p[1]] }; }); }
    /* tres lineas de la vira medidas en la foto, en fraccion de alto */
    var g1 = fh(0.700), g2 = fh(0.805), g3 = fh(0.905), bt = fh(0.985), e = 0.0075;
    if (hi) {
      foxRows(A.foxing, [[0, -0.004, [0, -2, 0]], [0, 0, [0, -0.8, 0]], [0.03, 0.0004], [0.12], [0.4], [g1 - e, 0.0006], [g1 - e / 3, 0.0004]]);
      foxRows(A.groove, [[g1 - e / 3, 0.0004], [g1, -0.0004], [g1 + e / 3, 0.0002]]);
      foxRows(A.foxing, [[g1 + e / 3, 0.0002], [g1 + e, 0.0005], [g2 - e, 0.0005], [g2 - e / 3, 0.0002]]);
      foxRows(A.groove, [[g2 - e / 3, 0.0002], [g2, -0.0004], [g2 + e / 3, 0.0002]]);
      foxRows(A.band, [[g2 + e / 3, 0.0002], [g2 + e, 0.0006], [g3 - e, 0.0006], [g3 - e / 3, 0.0002]]);
      foxRows(A.groove, [[g3 - e / 3, 0.0002], [g3, -0.0004], [g3 + e / 3, 0.0002]]);
      foxRows(A.foxing, [[g3 + e / 3, 0.0002], [g3 + e, 0.0003], [fh(0.96), 0.0003], [fh(0.992), -0.0003, [0, 0.7, 0]], [fh(1.004), -0.0016, [0, 2, 0]], [fh(0.99), -0.0085, [0, 2, 0]]]);
    } else {
      foxRows(A.foxing, mid ? [[0, -0.004, [0, -2, 0]], [0, 0], [0.12], [g1, 0.0003], [g2, 0.0003]] : [[0, -0.003, [0, -1, 0]], [0.1], [g2, 0.0003]]);
      foxRows(A.band, [[g2, 0.0003], [g3, 0.0003]]);
      if (mid) [g1, g2, g3].forEach(function (g) { foxRows(A.groove, [[g - 0.006, 0.0005], [g + 0.006, 0.0005]]); });
      foxRows(A.foxing, [[g3, 0.0003], [bt, 0, [0, 0.8, 0]], [fh(0.99), -0.0085, [0, 2, 0]]]);
    }
    if (detail !== 'low') (function () { /* puntera de goma texturada */
      var ni = Q(56, 18, 14), hs = hi ? [0.004, 0.02, 0.2, 0.4, 0.55, 0.64, 0.675, 0.70] : [0.03, 0.12, 0.4, 0.70], eS = pchip([[0, 321], [0.2, 309], [0.4, 293], [0.55, 278], [0.64, 262], [0.69, 240], [0.71, 225]]);
      hs = hs.map(function (h) { return platform ? h / 0.7 * g1 : h; });
      A.bumper.grid(ni + (hi ? 2 : 0), hs.length - 1 + (hi ? 2 : 0), function (i, j) {
        var a = hi ? i - 1 : i, b = hi ? j - 1 : j, h = hs[clamp(b, 0, hs.length - 1)], u = (clamp(a / ni, 0, 1) * 2 - 1) * Math.acos(clamp(zPx(eS(platform ? h / g1 * 0.7 : h)) / 0.146, -1, 1)) / PI, sk = hi && (a < 0 || a > ni || b < 0 || b > hs.length - 1), p = F(u, h, sk ? -0.0004 : hi ? 0.0010 : 0.0017);
        return { p: p, n: FN(u, h), uv: [AUo(u), p[1]] };
      });
    })();
    (function () { /* etiqueta de goma del talon */
      var ni = Q(16, 6, 4), nj = Q(4, 1, 1), ue = 0; while (ue < 0.3 && Math.abs(outl(1 - ue)[0] - CX) < 0.0168) ue += 0.0005;
      A.tab.grid(ni + 2, nj + 2, function (i, j) {
        var ii = clamp(i - 1, 0, ni), jj = clamp(j - 1, 0, nj), sk = ii !== i - 1 || jj !== j - 1, H = 0.0343 + LIFT * 0.4, h = lerp(0.16, 0.60, jj / nj), x = (ii / ni * 2 - 1), uu = 1 - x * ue; h = fh(h) - (platform ? 0.12 : 0);
        return { p: F(uu, h, sk ? -0.0003 : 0.0010), n: FN(uu, h), uv: [1 - ii / ni, jj / nj] };
      });
    })();
    (function () {
      var ni = Q(64, 24, 18), nj = Q(8, 2, 2);
      A.gum.grid(ni, nj, function (i, j) { var a = i / ni, p = mix(F(-a, 0, -0.0018), F(a, 0, -0.0018), j / nj); p[1] += 0.0006; return { p: p, n: [0, -1, 0], uv: [clamp((p[0] - CX) / 0.12 + 0.5, 0, 1), (p[2] + 0.15) / 0.3] }; });
    })();

    /* ---- costuras en relieve (solo high; son negras sobre negro) ---- */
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
    if (hi) {
      var on = function (pts, off, sd) { var f = curve(pts), a = sOf(pts[0][0], pts[0][1]), l = pts[pts.length - 1], b = sOf(l[0], l[1]), r = [], i, s; for (i = 0; i <= 80; i++) { s = lerp(a, b, i / 80); r.push(sv(sd, s, f(s), off)); } return r; };
      both(function (sd) {
        stitchLine(on([[468, 420.5], [500, 421], [540, 420.5], [580, 418], [620, 413], [655, 406]], DQ, sd), { pitch: 0.0041 });
        stitchLine(on([[396, 396], [430, 381.5], [462, 368.5], [475, 368.5]], DQ, sd), { pitch: 0.0041 });
        /* pespunte del ribete, sobre la capellada */
        var r = resample(ribSide(sd), 160), o = []; r.forEach(function (q, i) { if (i < 2 || i > 158) return; var t = norm(sub(r[Math.min(160, i + 1)].p, r[i - 1].p)), b = norm(cross(t, q.n)); if (sd < 0) b = neg(b); o.push({ p: add(add(q.p, b, -0.0030), q.n, 0.0001), n: q.n }); });
        stitchLine(o, { pitch: 0.0038 });
        stitchLine([0, 1, 2, 3, 4, 5, 6, 7, 8].map(function (k) { var u = 1 - sd * 0.014, py = lerp(356, 311, k / 8), n = DN(u, thPy(748, py)); return { p: add(D(u, thPy(748, py)), n, DQ), n: n }; }), { pitch: 0.0036 });
      });
      (function () { var r = [], i, u, s, a = uS(sOf(646, 452)); for (i = 0; i <= 160; i++) { u = lerp(a, 2 - a, i / 160); s = sU(Math.abs(wrapU(u))); var q = thPy(s, Math.min(fYb(s) - 2, cCount(s) + 5)), n = DN(u, q); r.push({ p: add(D(u, q), n, DC), n: n }); } stitchLine(r, { pitch: 0.0038 }); })();
    }
    var out = [], tris = 0;
    names.forEach(function (n) { if (!A[n].i.length) return; out.push({ name: n, acc: A[n] }); tris += A[n].i.length / 3; });
    LIFT = 0;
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
    x.fillStyle = '#a2683c'; x.fillRect(0, 0, W, HH); y.fillStyle = '#fff'; y.fillRect(0, 0, W, HH);
    /* X = px desde el eje (lateral +), d = px desde la punta */
    function cxp(X) { return W / 2 + X * k; } function cyp(d) { return (0.004 / SX + d) * k; }
    function pathIn(g, m) {
      var d; function w(K, d) { return Math.max(1, K(d) * capF((d - m) * 701 / (701 - 2 * m)) - m); }
      g.beginPath(); for (d = m; d <= 701 - m; d += 2) g.lineTo(cxp(w(KL, d)), cyp(d)); for (d = 701 - m; d >= m; d -= 2) g.lineTo(cxp(-w(KM, d)), cyp(d)); g.closePath();
    }
    [x, y].forEach(function (g, q) {
      g.save(); pathIn(g, 11); g.clip(); g.fillStyle = q ? '#ddd' : '#b87a42'; g.fillRect(0, 0, W, HH);
      function pit(pts) {
        g.beginPath(); pts.forEach(function (p) { g.lineTo(cxp(p[0]), cyp(p[1])); }); g.closePath();
        g.fillStyle = q ? '#000' : '#85502f'; g.fill(); if (!q) { g.lineWidth = 2.2 * k; g.strokeStyle = '#bf8449'; g.stroke(); }
      }
      function dia(X, d) { pit([[X - 17.5, d + 1], [X - 2, d - 13.2], [X + 17.5, d - 1], [X + 2, d + 13.2]]); }
      function hex(X, d, R) { var p = [], t; for (t = 0; t < 6; t++) p.push([X + R * Math.sin(t * PI / 3), d + R * Math.cos(t * PI / 3)]); pit(p); }
      for (i = -8; i <= 8; i++) for (j = 0; j < 40; j++) { var X = i * 48 + (j % 2 ? 24 : 0), d = 8 + j * 19.5 + X * 0.10; if (d < 118 - X * 0.05 || d > 338 + X * 0.02) dia(X, d); }
      for (i = -8; i <= 8; i++) for (j = 0; j < 12; j++) {
        var X2 = i * 25.5, d2 = 133 + j * 28 + (i % 2 ? 14 : 0) + X2 * 0.06; if (d2 > 340) continue; hex(X2, d2, 10);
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

  function weaveAt(i, j, S, nn) { var a = i / S * nn, b = j / S * nn, ov = (Math.floor(a) + Math.floor(b)) % 2; return (ov ? 0.65 : 0.35) * Math.sin(PI * (b % 1)) + (ov ? 0.35 : 0.65) * Math.sin(PI * (a % 1)); }
  /* 2x2 cuadros de lona tejida; canto del cuadro apenas irregular, como la trama */
  function checker(S) {
    var c = cv(S, S), x = c.getContext('2d'), d = x.createImageData(S, S), H = new Float32Array(S * S), i, j, r = rng(3), n1 = noise(S, 5, 16), o, nn = 36;
    for (j = 0; j < S; j++) for (i = 0; i < S; i++) {
      var h = weaveAt(i, j, S, nn), jt = 0.004 * S * (((Math.floor(i / S * nn) * 7 + Math.floor(j / S * nn) * 3) % 5) / 2 - 1) * 0.5, w = (Math.floor(((i + jt + S) % S) / (S / 2)) + Math.floor(((j + jt + S) % S) / (S / 2))) % 2 === 1, g = (n1(i, j) - 0.5) * 6 + (r() - 0.5) * 7;
      H[j * S + i] = h; o = (j * S + i) * 4;
      if (w) { d.data[o] = 212 + 34 * h + g; d.data[o + 1] = 209 + 34 * h + g; d.data[o + 2] = 199 + 34 * h + g; } else { d.data[o] = 16 + 26 * h + g * 0.6; d.data[o + 1] = 16 + 26 * h + g * 0.6; d.data[o + 2] = 18 + 26 * h + g * 0.6; }
      d.data[o + 3] = 255;
    }
    x.putImageData(d, 0, 0); return { c: c, H: H, S: S };
  }
  function ribbed(S) { var c = cv(S, S), x = c.getContext('2d'), d = x.createImageData(S, S), H = new Float32Array(S * S), i, j, o, h, v; for (j = 0; j < S; j++) for (i = 0; i < S; i++) { h = Math.abs(Math.sin(PI * (i + j * 0.5) / S * 8)); H[j * S + i] = h; v = 205 + 46 * h; o = (j * S + i) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = v; d.data[o + 3] = 255; } x.putImageData(d, 0, 0); return { c: c, H: H, S: S }; }

  var MAT = {}, GEO = {}, BASE = {}, COL = { canvas: 0x17171a, gore: 0xf1f0ea, goreB: 0x1b1b1d, binding: 0x191a1f, lining: 0xe9e4d3, piping: 0xf2efe4, foxing: 0xf7f5ec, groove: 0xc4c2b8, band: 0x222223, bumper: 0xf3f1e8 };
  function loadImg(url, fn) { return new Promise(function (res) { var im = new Image(); im.onload = function () { fn(im); res(true); }; im.onerror = function () { res(false); }; im.src = url; }); }
  /* dibujos con logos oficiales, en (x,y,w,h) de un canvas: los usan los materiales de high y el atlas de mid/low */
  function art(x, t, X, Y, w, h, u, wait) {
    var r = rng(11), k;
    if (t === 'insole') {
      x.fillStyle = '#e3ddc6'; x.fillRect(X, Y, w, h); for (k = 0; k < w * h / 14; k++) { x.fillStyle = r() > 0.5 ? 'rgba(255,252,235,.14)' : 'rgba(120,110,80,.07)'; x.fillRect(X + r() * (w - 4), Y + r() * (h - 2), r() > 0.5 ? 4 : 1.5, 1.5); }
      wait.push(loadImg(u.ins, function (im) { var mx = w / 0.09, mz = h / 0.2, bw = 0.0285 * mx, bl = 0.0535 * mz; x.save(); x.translate(X + w / 2, Y + h - 0.0735 * mz); x.rotate(PI / 2); x.strokeStyle = '#1d1a17'; x.lineWidth = w * 0.009; x.strokeRect(-bl / 2, -bw / 2, bl, bw); var s = Math.min(bl * 0.92 / im.width, bw * 0.86 / im.height); x.rotate(-0.3); x.drawImage(im, -im.width * s * 0.43, -im.height * s * 0.43, im.width * s * 0.86, im.height * s * 0.86); x.restore(); }));
    } else if (t === 'tab') {
      x.fillStyle = '#efeee6'; x.fillRect(X, Y, w, h); x.strokeStyle = '#dcdad0'; x.lineWidth = w * 0.006; x.strokeRect(X + w * 0.012, Y + w * 0.012, w * 0.976, h - w * 0.024);
      wait.push(loadImg(u.tab, function (im) { var a = w * 0.86, b = a * 286.672 / 648; x.drawImage(im, X + (w - a) / 2, Y + (h - b) / 2, a, b); }));
    } else {
      x.fillStyle = '#141417'; x.fillRect(X, Y, w, h); x.fillStyle = '#55555a'; x.fillRect(X + w * 0.985, Y, w * 0.012, h);
      wait.push(loadImg(u.ins, function (im) { var s = Math.min(w * 0.62 / im.width, h * 0.72 / im.height), a = Math.ceil(im.width * s), b = Math.ceil(im.height * s), c = cv(a, b), y = c.getContext('2d'); y.drawImage(im, 0, 0, a, b); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#d9d9d6'; y.fillRect(0, 0, a, b); x.drawImage(c, X + (w - a) / 2, Y + (h - b) / 2); }));
    }
  }
  var ATL = { gum: [4, 4, 392, 980], insole: [420, 4, 250, 555], tab: [420, 580, 520, 224], label: [420, 830, 420, 148] };
  function std(o) { return new T.MeshStandardMaterial(o); }
  function shared(hi, gore, line, u) {
    var key = [hi, gore, line, u.tab, u.ins].join('|'), M = MAT[key], wait = []; if (M) return M; M = MAT[key] = {};
    var ck = checker(hi ? 1024 : 512); M.checker = std({ map: tex(ck.c, true), roughness: 0.9 });
    if (!hi) {
      M.solid = std({ vertexColors: true, roughness: 0.72, side: T.DoubleSide });
      var c = cv(1024, 1024), x = c.getContext('2d'), t = tex(c, true), o = outsole(false); x.fillStyle = '#b9783f'; x.fillRect(0, 0, 1024, 1024);
      x.drawImage(o.c, ATL.gum[0], ATL.gum[1], ATL.gum[2], ATL.gum[3]);
      [['insole', '#e3ddc6'], ['tab', '#efeee6'], ['label', '#141417']].forEach(function (q) { var a = ATL[q[0]]; x.fillStyle = q[1]; x.fillRect(a[0] - 12, a[1] - 12, a[2] + 24, a[3] + 24); });
      ['insole', 'tab', 'label'].forEach(function (n) { art(x, n, ATL[n][0], ATL[n][1], ATL[n][2], ATL[n][3], u, wait); });
      M.atlas = std({ map: t, roughness: 0.75, side: T.DoubleSide });
      M._ready = Promise.all(wait).then(function () { t.needsUpdate = true; }); return M;
    }
    function tm(tl, mm, col, rough, nk, ns) { return std({ color: col, map: tex(tl.c, true, 1 / mm), roughness: rough, normalMap: tex(nrmFrom(tl.H, tl.S, tl.S, nk), false, 1 / mm), normalScale: new T.Vector2(ns, ns) }); }
    M.checker.normalMap = tex(nrmFrom(ck.H, ck.S, ck.S, 1.4), false); M.checker.normalScale = new T.Vector2(0.8, 0.8);
    M.canvas = tm(tile('weave', 256), 0.016, 0x2e2e30, 0.95, 1.5, 0.9); M.canvas.envMapIntensity = 0.6;
    M.gore = tm(ribbed(256), 0.014, gore === 'black' ? COL.goreB : COL.gore, 0.85, 1.4, 0.9);
    M.binding = tm(tile('leather', 256), 0.012, COL.binding, 0.42, 1.0, 0.4);
    M.lining = std({ color: COL.lining, roughness: 0.85, side: T.DoubleSide }); M.piping = std({ color: COL.piping, roughness: 0.8, side: T.DoubleSide });
    M.foxing = tm(tile('rubber', 256), 0.02, COL.foxing, 0.55, 0.5, 0.3); M.foxing.side = T.DoubleSide; M.groove = std({ color: COL.groove, roughness: 0.7 });
    M.band = line ? std({ color: COL.band, roughness: 0.5 }) : M.foxing; M.bumper = tm(tile('hatch', 256), 0.0135, COL.bumper, 0.55, 2.6, 1.0);
    M.stitch = std({ color: 0x34343a, roughness: 0.8 });
    var os = outsole(true); M.gum = std({ map: tex(os.c, true), normalMap: tex(os.n, false), roughness: 0.6, side: T.DoubleSide });
    [['insole', 512, 1138, 0.95], ['tab', 1024, 440, 0.55], ['label', 512, 180, 0.8]].forEach(function (d) { var c = cv(d[1], d[2]), t = tex(c, true); t.wrapS = t.wrapT = T.ClampToEdgeWrapping; art(c.getContext('2d'), d[0], 0, 0, d[1], d[2], u, wait); M[d[0]] = std({ map: t, roughness: d[3] }); M['_' + d[0]] = t; });
    M._ready = Promise.all(wait).then(function () { ['insole', 'tab', 'label'].forEach(function (n) { M['_' + n].needsUpdate = true; }); }); return M;
  }
  /* geometrias compartidas (sin materiales): [{name, geo}] */
  function parts(detail, foot, platform, gore, line) {
    var hi = detail === 'high', key = [detail, foot, !!platform, hi ? '' : gore + line].join('|'), G = GEO[key], bk, B, L;
    if (G) return G;
    bk = detail + !!platform; B = BASE[bk] || (BASE[bk] = build(detail, platform)); L = [];
    var mir = foot === 'R';
    function push(dst, a, name, col) {
      var b = dst.p.length / 3, n = a.p.length / 3, k, r = ATL[name];
      for (k = 0; k < n; k++) {
        dst.p.push(mir ? -a.p[k * 3] : a.p[k * 3], a.p[k * 3 + 1], a.p[k * 3 + 2]); dst.n.push(mir ? -a.n[k * 3] : a.n[k * 3], a.n[k * 3 + 1], a.n[k * 3 + 2]);
        var U = a.t[k * 2], V = a.t[k * 2 + 1]; if (mir && (name === 'tab' || name === 'insole' || name === 'label')) U = 1 - U;
        if (!hi && r) { U = (r[0] + U * r[2]) / 1024; V = 1 - (r[1] + (1 - V) * r[3]) / 1024; }
        dst.t.push(U, V); if (col) dst.c.push(col.r, col.g, col.b);
      }
      for (k = 0; k < a.i.length; k += 3) dst.i.push(b + a.i[k], b + a.i[k + (mir ? 2 : 1)], b + a.i[k + (mir ? 1 : 2)]);
    }
    function geo(d) { var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(d.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(d.n, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(d.t, 2)); if (d.c.length) g.setAttribute('color', new T.Float32BufferAttribute(d.c, 3)); g.setIndex(d.i); g.computeBoundingSphere(); return g; }
    function nd() { return { p: [], n: [], t: [], c: [], i: [] }; }
    if (hi) B.parts.forEach(function (p) { var d = nd(); push(d, p.acc, p.name); L.push({ name: p.name, geo: geo(d) }); });
    else {
      var D3 = { checker: nd(), solid: nd(), atlas: nd() };
      B.parts.forEach(function (p) { var m = p.name === 'checker' ? 'checker' : ATL[p.name] ? 'atlas' : 'solid', c = p.name === 'gore' && gore === 'black' ? 'goreB' : p.name === 'band' && !line ? 'foxing' : p.name; push(D3[m], p.acc, p.name, m === 'solid' ? new T.Color(COL[c]) : null); });
      ['checker', 'solid', 'atlas'].forEach(function (n) { L.push({ name: n, geo: geo(D3[n]) }); });
    }
    return (GEO[key] = { parts: L, tris: B.tris });
  }
  function slipOn(opts) {
    opts = opts || {};
    var detail = opts.detail === 'low' || opts.detail === 'mid' ? opts.detail : 'high', foot = opts.foot === 'L' ? 'L' : 'R', gore = opts.gore === 'black' ? 'black' : 'white', line = !!opts.line;
    var tab = opts.logoUrl || 'assets/brand/vans-off-the-wall-negro.svg'; tab = tab.replace(/off-the-wall-blanco\.(png|svg)/, 'off-the-wall-negro.svg');
    var M = shared(detail === 'high', gore, line, { tab: tab, ins: opts.insoleLogoUrl || tab.replace(/[^\/]*$/, '') + 'vans-logo-negro.png' });
    var G = parts(detail, foot, opts.platform, gore, line), grp = new T.Group(); grp.name = 'slipon';
    G.parts.forEach(function (p) { var m = new T.Mesh(p.geo, M[p.name]); m.name = p.name; m.castShadow = p.name !== 'stitch'; m.receiveShadow = true; grp.add(m); });
    grp.userData.tris = G.tris; grp.userData.detail = detail; grp.userData.foot = foot; grp.userData.ready = M._ready; grp.userData.strain = [flatFront().strain, flatBack().strain];
    return grp;
  }
  root.VS_Shoe = root.VS_Shoe || {};
  root.VS_Shoe.slipOn = slipOn;
  root.VS_Shoe.slipOnParts = parts;
  root.VS_Shoe._KS = { D: D, DN: DN, uS: uS, thPy: thPy, fYb: fYb, fTop: fTop, cUp: cUp, cLow: cLow, cCount: cCount, sOf: sOf, pxOf: pxOf, uvFront: uvFront, uvBack: uvBack, build: build };
})(window);
