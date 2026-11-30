/* Vans Knu Skool negra/blanca (y Knu Stack con platform:true) - modelo medido sobre las fotos de producto.
   window.VS_Shoe.knuSkool({detail:'high'|'mid'|'low', foot:'R'|'L', platform, logoUrl, insoleLogoUrl}) -> THREE.Group, mira a +Z,
   suela en y=0, 0.30 m. Mismo metodo que shoe-oldskool.js: curvas en PIXELES de assets/ads/knu-skool-lateral.png
   (z = 0.15-(px-42)*PX, y = (551-py)*PX); suela y planta en pixeles de knu-skool-arriba-suela.webp. El corte es una unica
   superficie P(u,phi); en high los paneles son parches con offset, en mid y low van pintados en la textura del mismo corte.
   Geometria, texturas y materiales se comparten por (detail, foot, platform): no hacer dispose de ellos. */
(function (root) {
  'use strict';
  var T = root.THREE;
  if (!T) return;
  var PI = Math.PI, PX = 0.3 / 717, SX = 0.000422, CX = 0, S0 = 78, S1 = 746, ZM = 600, LIFT = 0, STACK = 0.020;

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
  function zPx(px) { return 0.15 - (px - 42) * PX; }
  function yPx(py) { return (551 - py) * PX + LIFT; }
  function pxZ(z) { return 42 + (0.15 - z) / PX; }
  function scale(pts, k) { return pts.map(function (p) { return [p[0], p[1] * k]; }); }

  /* ---------------- planta de la goma (foto de la suela): semianchos por distancia a la punta ---------------- */
  var KM = pchip([[0, 93], [36, 95], [60, 96], [84, 95.6], [108, 98.6], [132, 100.5], [156, 104], [180, 105], [204, 105.5], [228, 102.5], [252, 99.8], [276, 94], [300, 87.4], [324, 80.6], [348, 76], [372, 71.2], [396, 68.5], [420, 66.7], [444, 66], [468, 67.3], [492, 70.5], [516, 72.8], [540, 75], [564, 77.3], [588, 81.5], [612, 83], [636, 84.5], [660, 84], [684, 80], [711, 78]]);
  var KL = pchip([[0, 95], [36, 99.6], [60, 105], [84, 112], [108, 118], [132, 123.5], [156, 131], [180, 135], [204, 137.5], [228, 140.5], [252, 141], [276, 140], [300, 137.6], [324, 133.4], [348, 127], [372, 121.8], [396, 115.5], [420, 109.3], [444, 104], [468, 99.7], [492, 96.5], [516, 94.2], [540, 93], [564, 91.7], [588, 90.4], [612, 90], [636, 89], [660, 87], [684, 82], [711, 79]]);
  function soft(f) { return pchip([0, 18, 36, 54, 72, 90, 108, 126, 144, 162, 180, 198, 216, 234, 252, 270, 288, 306, 324, 342, 360, 378, 396, 414, 432, 450, 468, 486, 504, 522, 540, 558, 576, 594, 612, 630, 648, 666, 684, 702, 711].map(function (d) { var k, s = 0; for (k = -4; k <= 4; k++) s += f(d + k * 8); return [d, s / 9]; })); }
  KM = soft(KM); KL = soft(KL);
  function capF(d) {
    var r = 1;
    if (d < 150) r = Math.pow(Math.max(0, 1 - Math.pow(1 - d / 150, 2.3)), 1 / 2.3);
    if (d > 635) r = Math.pow(Math.max(0, 1 - Math.pow((d - 635) / 76, 2.2)), 1 / 2.2);
    return r;
  }
  var ZT = zPx(42), ZH = zPx(756);
  function wrapU(u) { while (u > 1) u -= 2; while (u < -1) u += 2; return u; }
  function outl(u) { u = wrapU(u); var sd = u < 0 ? -1 : 1, a = (1 - Math.cos(PI * Math.abs(u))) / 2, d = a * 711; return [CX + sd * (sd > 0 ? KL : KM)(d) * SX * capF(d), lerp(ZT, ZH, a)]; }

  /* ---------------- perfil lateral ---------------- */
  var zh = pchip([[300, 722], [318, 727], [325, 731], [332, 736], [338, 740.5], [341, 742.2], [350, 744.5], [380, 745.8], [420, 745.2], [450, 744.2], [475, 744]]);
  function sOf(px, py) { return px <= ZM ? px : ZM + (px - ZM) * (S1 - ZM) / (zh(py) - ZM); }
  function pxOf(s, py) { return s <= ZM ? s : ZM + (s - ZM) * (zh(py) - ZM) / (S1 - ZM); }
  var fYb = pchip([[78, 419.5], [82, 422], [90, 427], [100, 432], [120, 439], [140, 444.5], [160, 449.5], [180, 453.5], [200, 457], [220, 461], [232, 463.5], [240, 465.5], [260, 467.5], [300, 470], [400, 473], [480, 474], [560, 473], [600, 471], [640, 467], [700, 459.5], [740, 452], [749, 449.5]]);
  var TOP = [[78, 418.5], [82, 417.2], [90, 416], [100, 414.5], [120, 412.8], [140, 412.5], [160, 410], [175, 407], [186, 404.5], [200, 402.5], [212, 401.3], [224, 400], [230, 398], [236, 393.5], [240, 390.5], [255, 381.5], [270, 372.5], [303, 355.5], [333, 339], [362, 325.5], [390, 312], [417, 301], [425, 298.5], [440, 296], [455, 295], [475, 297.5], [490, 302.5], [505, 311], [520, 322], [540, 334], [560, 345], [580, 355], [600, 362.5], [612, 365.3], [622, 366.5], [632, 365], [645, 359.5], [655, 353], [660, 347], [664, 338], [670, 325], [676, 311], [682, 304.5], [690, 301.5], [700, 303], [710, 309], [718, 315], [727, 318.5]];
  var fYt = pchip(TOP.map(function (p) { return [sOf(p[0], p[1]), p[1]]; }));
  var fG = pchip([[236, 0], [240, 0.0085], [246, 0.0140], [256, 0.0185], [270, 0.0210], [300, 0.0245], [340, 0.0285], [380, 0.0325], [420, 0.0365], [460, 0.0405], [490, 0.0440], [520, 0.0480], [560, 0.0500], [600, 0.0485], [640, 0.0480], [749, 0.0480]]);
  var fC = pchip([[78, 0], [200, 0.0015], [300, 0.0020], [450, 0.0025], [560, 0.0015], [640, 0], [749, 0]]);
  var fP = pchip([[78, 2.0], [200, 2.2], [270, 2.2], [400, 2.4], [490, 2.8], [540, 4.0], [600, 5.0], [749, 5]]);
  var fQ = pchip([[78, 2.0], [225, 1.95], [262, 1.45], [400, 1.35], [490, 1.4], [560, 1.8], [749, 2.1]]);
  function sU(a) { return S0 + (S1 - S0) * (1 - Math.cos(PI * a)) / 2; }
  function uS(s) { return Math.acos(clamp(1 - 2 * (s - S0) / (S1 - S0), -1, 1)) / PI; }
  /* semiancho en la base (B) y en la panza (M), lateral (L) y medial (M), en mm */
  var WBL = pchip(scale([[78, 44], [93, 43.5], [117, 41.5], [141, 42.3], [166, 43.3], [190, 46], [214, 49.5], [239, 52], [300, 54], [400, 53.5], [496, 52], [600, 47], [650, 42.5], [749, 42]], 0.001)), WBM = pchip(scale([[78, 43], [93, 42], [117, 39.7], [141, 39.5], [166, 40], [190, 41.2], [214, 42.2], [239, 43.2], [300, 43], [400, 41], [496, 40], [600, 42], [650, 41.5], [749, 42]], 0.001));
  var WML = pchip(scale([[78, 44], [93, 43.5], [117, 41.5], [141, 42.3], [166, 43.3], [190, 46], [214, 49.5], [263, 53], [311, 55], [400, 56.5], [457, 57.5], [506, 58.5], [555, 56.2], [603, 52], [652, 48], [700, 45.5], [749, 46]], 0.001)), WMM = pchip(scale([[78, 43], [93, 42], [117, 39.7], [141, 39.5], [166, 40], [190, 41.2], [214, 42.5], [263, 45], [311, 46], [400, 48], [457, 49.5], [506, 51.5], [555, 51.7], [603, 49.7], [652, 47.5], [700, 46], [749, 46]], 0.001));
  function wUp(s, sd, f) {
    var d = s - S0, c = 1, e, q, b = (sd > 0 ? WBL : WBM)(s), m = (sd > 0 ? WML : WMM)(s);
    if (d < 150) c = Math.pow(Math.max(0, 1 - Math.pow(1 - d / 150, 2.3)), 1 / 2.3);
    if (d > 350) { e = lerp(2.3, 2.02, f); q = lerp(98, 124, Math.sqrt(f)); if (d > 668 - q) c = Math.pow(Math.max(0, 1 - Math.pow((d - 668 + q) / q, e)), 1 / e); }
    return lerp(b, m, sstep(0, 0.6, f)) * c;
  }
  function P(u, phi) {
    var s, sd, f, W, c, g, py, b, t, prof, x, k;
    u = wrapU(u); sd = u < 0 ? -1 : 1; s = sU(Math.abs(u));
    if (phi > 1) { if (fG(s) < 1e-5) { phi = 2 - phi; sd = -sd; } else phi = 1; }
    if (phi < 0) phi = 0;
    f = Math.sin(phi * PI / 2); b = fYb(s); t = fYt(s); py = lerp(b, t, f);
    W = wUp(s, sd, f); k = sstep(0, 0.02, W); c = lerp(CX, fC(s), k); W = Math.max(0, W + sd * (CX - c));
    g = fG(s);
    if (s > 500) { var gm = W * 0.875; k = clamp(0.5 + 0.5 * (gm - g) / 0.004, 0, 1); g = clamp(lerp(gm, g, k) - 0.004 * k * (1 - k), 0, W); }
    prof = Math.pow(Math.max(0, 1 - Math.pow(f, fP(s))), 1 / fQ(s));
    x = g + (W - g) * prof;
    return [c + sd * x, yPx(py), zPx(pxOf(s, py))];
  }
  function N(u, phi) {
    var e = 0.0035, s = sU(Math.abs(wrapU(u))), open = fG(s) > 1e-5;
    var p0 = P(u, open ? Math.max(0, Math.min(phi - 0.01, 0.975)) : phi - 0.012), p1 = P(u, open ? Math.min(phi + 0.01, 1) : phi + 0.012);
    var n = norm(cross(sub(P(u + e, phi), P(u - e, phi)), sub(p1, p0))), p = P(u, phi);
    var r = [p[0] - fC(s), (p[1] - yPx(fYb(s))) * 0.8 + 0.001, s > 600 ? -(s - 600) / 145 * 0.04 : (s < 190 ? (190 - s) / 110 * 0.03 : 0)];
    return dot(n, r) < 0 ? neg(n) : n;
  }
  function phiPy(s, py) { var b = fYb(s), t = fYt(s); return Math.asin(clamp((b - py) / Math.max(0.5, b - t), 0, 1)) * 2 / PI; }
  function S3(u, phi, off) { var p = P(u, phi); return off ? add(p, N(u, phi), off) : p; }
  function curve(pts) { return pchip(pts.map(function (p) { return [sOf(p[0], p[1]), p[1]]; })); }

  var cEye = curve([[208, 427], [219, 423.5], [240, 418], [260, 413.5], [280, 410], [300, 402], [320, 396], [340, 390], [360, 384], [380, 376], [400, 368], [420, 360], [440, 350.5], [460, 341], [480, 333], [500, 325.5], [510, 322], [518, 319.5]]);
  var cCount = curve([[580, 472], [583, 466], [590, 455], [602, 440.5], [620, 426], [640, 410], [655, 395], [667, 383], [680, 372.5], [700, 360.5], [720, 350.5], [735, 344.5], [742, 341.5]]);
  var cStT = curve([[279, 410], [290, 406], [300, 402.5], [320, 396.5], [329, 394], [333, 396.5], [337, 399.3], [343, 400.5], [350, 400.5], [362, 399], [380, 394], [400, 388], [420, 380.5], [440, 374], [460, 367], [475, 362.5], [487, 361], [500, 363], [520, 368], [540, 375], [560, 381.5], [580, 387], [600, 389.5], [612, 390], [630, 388.5], [650, 386], [672, 382.5]]);
  var cStB = curve([[279, 410.1], [285, 417], [292, 425], [300, 433], [310, 441], [320, 447], [330, 451], [345, 452.3], [360, 451], [380, 446.5], [400, 441.5], [420, 434.5], [440, 427.5], [460, 421], [475, 416.5], [487, 415], [500, 417.5], [520, 423], [540, 429.5], [560, 434.5], [580, 438.5], [602, 441], [630, 443], [672, 444]]);
  /* borde de la puntera (s segun phi) y su segundo par de costuras */
  var cCap = pchip([[0, 228], [0.06, 223.5], [0.21, 219], [0.38, 217.5], [0.55, 218.5], [0.75, 221], [0.9, 224], [1, 228]]);
  var cA = pchip([[0, 191.5], [0.2, 187], [0.39, 182.5], [0.7, 178.5], [1, 173]]);
  var EY = [[266, 391], [298, 378], [330, 365], [362, 351], [394, 338], [429, 322], [462, 309.5]];
  var VENT = [[407, 457], [429, 448], [453, 439.5], [478, 432], [503, 433], [527, 439.5], [553, 447]];
  function fr(c) { return function (s) { return phiPy(s, c(s)); }; }
  var D = { eye: 0.0014, cap: 0.0020, ct: 0.0019 };

  /* ---------------- suela ---------------- */
  var fBot = pchip([[42, 492], [48, 495], [54, 499], [62, 502], [80, 509], [100, 517], [120, 523], [140, 529], [160, 535], [180, 539.5], [200, 543], [220, 546], [240, 548.5], [280, 550.5], [320, 551], [460, 551], [520, 550], [600, 546.5], [650, 543], [700, 537.5], [730, 532], [757, 526]]);
  var eToe = pchip([[0, 0.13], [0.05, 0.02], [0.12, 0.01], [0.3, 0.08], [0.5, 0.17], [0.7, 0.28], [0.8, 0.36], [0.9, 0.52], [0.96, 0.74], [1, 1]]);
  var BA = 0.803, BB = 0.876;
  function hn(a, b, p) { var tx = b[0] - a[0], tz = b[1] - a[1], l = Math.sqrt(tx * tx + tz * tz) || 1, n = [tz / l, -tx / l]; return n[0] * p[0] + n[1] * p[1] < 0 ? [-n[0], -n[1]] : n; }
  function ob(u) { var p = P(u, 0); return [p[0], p[2]]; }
  function F(u, h, off) {
    var e = 0.002, b = outl(u), n = hn(outl(u - e), outl(u + e), b), toe = clamp(n[1], 0, 1), heel = clamp(-n[1], 0, 1);
    var q = ob(u), m = hn(ob(u - e), ob(u + e), q), tt = clamp(m[1], 0, 1), th = lerp(0.0036, 0.0054, tt) - 0.0026 * clamp(-m[1], 0, 1), t = [q[0] + m[0] * th, q[1] + m[1] * th];
    var k = lerp(h, eToe(clamp(h, 0, 1)), Math.pow(toe, 0.7)), o = Math.sin(PI * clamp(h, 0, 1)) * 0.0012 * (1 - toe) + heel * 0.0012 * sstep(0, 0.4, h) * (1 - sstep(0.6, 1, h)) - 0.0012 * (1 - sstep(0, 0.07, h)) * (1 - toe) + (off || 0);
    var yb = yPx(fBot(pxZ(b[1]))) - LIFT, yt = yPx(fYb(sU(Math.abs(wrapU(u)))));
    return [lerp(b[0], t[0], k) + n[0] * o, lerp(yb, yt, h) + toe * 0.0021 * sstep(0.82, 0.99, h), lerp(b[1], t[1], k) + n[1] * o];
  }
  function FN(u, h) {
    var e = 0.007, n = norm(cross(sub(F(u + e, h), F(u - e, h)), sub(F(u, Math.min(1, h + 0.02)), F(u, Math.max(0, h - 0.02))))), p = F(u, h);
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
  /* ---------------- forro y lengueta (perfiles) ---------------- */
  function thick(s) { return lerp(0.0024, 0.0130, sstep(425, 560, s)); }
  function inner(u, phi) {
    var s = sU(Math.abs(wrapU(u))), n = N(u, phi), t = thick(s), m = N(u, Math.min(phi, 0.6)), hl = Math.sqrt(m[0] * m[0] + m[2] * m[2]) || 1;
    if (s < 160) t = Math.min(t, 0.3 * (yPx(fYt(s)) - yPx(fYb(s))) + 0.0002);
    return add(P(u, phi), norm(mix(n, [m[0] / hl, 0, m[2] / hl], sstep(425, 520, s))), -t);
  }
  var fRim = pchip(scale([[236, 1], [400, 1.5], [415, 4], [440, 7], [470, 9.5], [490, 12.5], [510, 15], [540, 15], [600, 13], [625, 15.5], [645, 15], [668, 13.5], [682, 9.5], [700, 6.5], [720, 7.5], [749, 8.5]], PX));
  var TV0 = 236, tEnd = pchip([[0, 484], [0.4, 485], [0.62, 487], [0.8, 480], [0.92, 468], [1, 455]]);
  var tC = pchip([[236, 396], [252, 382], [282, 361], [310, 340.5], [337, 321.5], [357, 302], [370, 285], [381, 270], [392, 253], [400, 245], [415, 235], [430, 226], [445, 220], [460, 216.5], [474, 214.5], [485, 211.5], [495, 211]]);
  var tW = pchip(scale([[236, 13], [250, 18], [270, 21.5], [300, 26], [340, 30.5], [380, 36], [420, 42.5], [450, 47.5], [470, 50], [495, 50]], 0.001)), tDr = pchip(scale([[236, 3], [270, 5.5], [300, 9], [340, 13], [380, 18.5], [430, 28], [470, 35], [495, 38]], 0.001));
  var tE = pchip([[236, 1.8], [380, 1.75], [420, 2.3], [450, 2.9], [495, 3.1]]);
  function tPx(v, w) { return lerp(TV0, lerp(480, tEnd(Math.min(1, Math.abs(w))), sstep(0.4, 1, v)), v); }
  function tong(v, w) { var px = tPx(v, w), d = Math.pow(Math.abs(w), tE(px)); return [fC(px) * 0.8 + w * tW(px) * (1 - 0.10 * Math.pow(Math.abs(w), 6)), yPx(tC(px)) - tDr(px) * d - 0.0020 * sstep(384, 400, px) * Math.pow(Math.max(0, 1 - w * w / 0.3), 2), zPx(px)]; }
  function tongN(v, w) { var e = 0.012, n = norm(cross(sub(tong(Math.min(1, v + e), w), tong(Math.max(0, v - e), w)), sub(tong(v, w + e), tong(v, w - e)))); return n[1] + n[2] * 0.5 < 0 ? neg(n) : n; }
  function vOf(px) { return clamp((px - TV0) / (480 - TV0), 0, 1); }
  function tTh(v) { return lerp(0.004, 0.0085, sstep(0.3, 0.8, v)); }

  /* lista unica de costuras sobre el corte: high las hace en relieve, mid/low las pinta. put(fn(t)->[u,phi], offset, o) */
  function seams(put) {
    function zig(c, dx) { put(function (t) { var ph = 0.02 + 0.98 * (1 - Math.abs(2 * t - 1)); return [(t < 0.5 ? 1 : -1) * uS(c(ph) + dx(ph)), ph]; }, D.cap, { m: 110 }); }
    zig(cA, function () { return 0; }); zig(cA, function () { return 6.6; });
    zig(cCap, function (p) { return -lerp(7.5, 5, sstep(0, 0.3, p)); }); zig(cCap, function (p) { return -lerp(14.5, 11.5, sstep(0, 0.3, p)); });
    [1, -1].forEach(function (sd) {
      function side(pts, off) { var f = curve(pts), a = sOf(pts[0][0], pts[0][1]), l = pts[pts.length - 1], b = sOf(l[0], l[1]); put(function (t) { var s = lerp(a, b, t); return [sd * uS(s), phiPy(s, f(s))]; }, off, {}); }
      function seg(a, b) { put(function (t) { var px = lerp(a[0], b[0], t); return [sd * uS(px), phiPy(px, lerp(a[1], b[1], t))]; }, D.eye, { m: 10 }); }
      side([[221, 421], [240, 415], [250, 411.5], [272, 407], [290, 400], [320, 391.5], [340, 386], [360, 378], [380, 370], [400, 361.5], [420, 353.5], [440, 344.5], [460, 335.5], [480, 327.5], [500, 319.5], [511, 315.8]], D.eye);
      seg([221, 417], [243, 409.5]); seg([243, 409], [241.3, 393]); seg([248, 411], [246.6, 391]); seg([227, 402], [240, 394.5]);
      put(function (t) { var s = lerp(252, 408, t); return [sd * uS(s), phiPy(s, fYt(s) + 3.6)]; }, D.eye, {});
      [[cStT, 6, 342, 648], [cStB, -6.5, 292, 606]].forEach(function (c) { put(function (t) { var s = lerp(c[2], c[3], t); return [sd * uS(s), phiPy(s, c[0](s) + c[1])]; }, 0.00145, { acc: 'perf', pitch: 0.0031, len: 0.0011, w: 0.0007, h: 0.0002, m: 110 }); });
    });
    [[[587, 471], [600, 454], [620, 434.5], [640, 416.5], [660, 398], [680, 381], [700, 367.5], [720, 357.3], [735, 351], [743.5, 347.5]], [[594.5, 470], [610, 454], [630, 434.5], [650, 416.5], [670, 398.5], [690, 381], [710, 369], [730, 360], [744.5, 354.5]]].forEach(function (c) {
      var f = curve(c), a = uS(sOf(c[0][0], c[0][1]));
      put(function (t) { var u = lerp(a, 2 - a, t), s = sU(Math.abs(wrapU(u))); return [u, phiPy(s, f(s))]; }, D.ct, { m: 170 });
    });
  }

  /* ---------------- construccion ---------------- */
  function build(detail, plat) {
    LIFT = plat ? STACK : 0;
    var hi = detail === 'high', mid = detail === 'mid', A = {}, names = ['canvas', 'suede', 'terry', 'lining', 'rimb', 'stripe', 'tongue', 'label', 'insole', 'foxing', 'bumper', 'band', 'gum', 'tab', 'web', 'lace', 'hole', 'stitch', 'perf', 'vent'], i;
    names.forEach(function (n) { A[n] = new Acc(); });
    function Q(a, m, l) { return hi ? a : (mid ? m : l); }
    function surf(u, phi, off) { var n = N(u, phi), p = P(u, phi); return { p: off ? add(p, n, off) : p, n: n, uv: hi ? [AU(u), AV(u, phi)] : [(u + 1) / 2, phi] }; }
    function uList(a, b, n) { var r = [], i; for (i = 0; i <= n; i++) r.push(lerp(a, b, i / n)); return r; }
    function both(fn) { fn(1); fn(-1); }
    function uRange(s0, s1, n, sd) { return uList(0, 1, n).map(function (t) { return sd * uS(lerp(s0, s1, t)); }); }

    /* corte base: anillo completo */
    var us = uList(0, 1, Q(72, 19, 12));
    (hi ? [80, 236, 238, 240, 243, 246, 251, 412, 660, 664, 668] : mid ? [236, 240, 246, 256, 412, 455, 490, 518, 655, 662, 670, 678, 690] : [236, 241, 256, 412, 455, 500, 655, 664, 678, 692]).forEach(function (s) { us.push(uS(s)); });
    us.sort(function (a, b) { return a - b; });
    var ring = us.slice(1).reverse().map(function (x) { return -x; }).concat(us), nph = Q(20, 8, 5);
    A.canvas.grid(ring.length - 1, nph, function (i, j) { var u = ring[i] || 1e-6, s = sU(Math.abs(u)), r; r = surf(u, j / nph, hi ? -0.0007 * (1 - sstep(515, 600, s)) * (fG(s) < 1e-5 ? 1 : Math.min(1, (1 - j / nph) * 8)) : 0); return r; });

    /* parche de P con borde redondeado y faldon que se hunde en la base */
    function patch(acc, l, fa, fb, nf, off, b) {
      b = b || 0.05; var ni = l.length - 1, rows = [[0, -0.0009], [0, off * 0.75], [b, off]], j;
      for (j = 1; j < nf; j++) rows.push([j / nf, off]);
      rows.push([1 - b, off], [1, off * 0.75], [1, -0.0009]);
      acc.grid(ni + 2, rows.length - 1, function (i, j) {
        var u = l[clamp(i - 1, 0, ni)], s = sU(Math.abs(wrapU(u))), a = fa(s), c = Math.max(a, fb(s)), r = rows[j];
        return surf(u, lerp(a, c, r[0]), i === 0 || i === ni + 2 ? -0.0009 : r[1]);
      });
    }
    function zero() { return 0; } function one() { return 1; }
    if (hi) {
      both(function (sd) { /* puntera: llega hasta la curva cCap */
        var ni = 30, nj = 16; A.suede.grid(ni + 2, nj, function (i, j) {
          var ph = j / nj, u = sd * lerp(1e-5, uS(cCap(ph)), clamp(i / ni, 0, 1)); return surf(u, ph, i <= ni - 1 ? D.cap : i === ni ? D.cap * 0.99 : i === ni + 1 ? D.cap * 0.75 : -0.0009);
        });
        patch(A.suede, uRange(212, 518, 54, sd), fr(cEye), one, 6, D.eye, 0.04);
      });
      var uC = uS(sOf(580, 472)); patch(A.suede, uList(uC, 2 - uC, 60), zero, fr(cCount), 9, D.ct, 0.02);
    }

    /* banda lateral inflada: pestana plana con costura y nucleo moldeado con volumen. fila = [posicion, altura, cuanto del nucleo] */
    both(function (sd) {
      var ni = Q(60, 22, 13), prof = hi ? [[0, -0.0009, 0], [0, 0.0010, 0], [0.03, 0.0014, 0], [0.19, 0.0015, 0], [0.23, 0.0018, 0.06], [0.29, 0.0019, 0.5], [0.36, 0.0019, 0.86], [0.46, 0.0019, 1], [0.58, 0.0019, 0.97], [0.68, 0.0018, 0.72], [0.75, 0.0017, 0.34], [0.8, 0.0016, 0.05], [0.83, 0.0015, 0], [0.97, 0.0014, 0], [1, 0.0010, 0], [1, -0.0009, 0]] : mid ? [[0, 0.0001, 0], [0, 0.0015, 0], [0.22, 0.0018, 0.03], [0.36, 0.0019, 0.86], [0.6, 0.0019, 0.95], [0.8, 0.0016, 0.03], [1, 0.0015, 0], [1, 0.0001, 0]] : [[0, 0.0001, 0], [0.04, 0.0018, 0], [0.38, 0.0019, 0.95], [0.62, 0.0019, 0.95], [0.97, 0.0018, 0], [1, 0.0001, 0]];
      var ends = prof.map(function (r) { var s = 585, f; for (; s < 690; s += 0.5) { f = lerp(cStB(s), cStT(s), r[0]); if (f >= cCount(s)) break; } return s + (hi ? 1 : 0); });
      function at(ii, j) {
        var r = prof[j], x = clamp((ii - 1) / ni, 0, 1), s = lerp(279.2, ends[j], lerp(x, x * x, 0.25)), u = sd * uS(s), ph = phiPy(s, lerp(cStB(s), cStT(s), r[0])), e = sstep(293, 322, s) * (1 - 0.55 * sstep(ends[j] - 22, ends[j], s));
        return { u: u, ph: ph, o: ii === 0 || ii === ni + 2 ? -0.0009 : r[1] + r[2] * 0.0042 * e };
      }
      A.stripe.auto(ni + 2, prof.length - 1, function (i, j) { var q = at(i, j); return S3(q.u, q.ph, q.o); }, function (p, i, j) { var q = at(i, j); return [AU(q.u), AV(q.u, q.ph)]; }, function (p, i, j) { var q = at(i, j); return N(q.u, q.ph); });
    });

    /* ---- forro y cuello acolchado ---- */
    var FLOOR = 0.0260 + LIFT, nin = Q(9, 3, 2);
    A.lining.auto(ring.length - 1, nin + 1, function (i, j) {
      var u = ring[i] || 1e-6, b; if (j) return inner(u, (j - 1) / nin); b = inner(u, 0); return [b[0], Math.min(FLOOR - 0.002, b[1]), b[2]];
    }, function (p) { return [p[2], p[1]]; }, function (p, i, j) { return neg(N(ring[i] || 1e-6, clamp((j - 1) / nin, 0, 1))); });
    (function () {
      var nk = Q(8, 4, 3), l1 = us.filter(function (u) { return sU(u) >= 235.9 && sU(u) <= 412.5; }), sB = sU(l1[l1.length - 1]), bk = us.filter(function (u) { return sU(u) >= sB - 0.1; });
      function up(u) { var e = 0.004, t = norm(sub(P(u + e, 1), P(u - e, 1))), m = N(u, 0.6), y = add([0, 1, 0], t, -t[1]), o = norm([m[0], 0, m[2]]); return norm(add(norm(y), o, 0.10)); }
      function rim(acc, l) {
        acc.auto(l.length - 1, nk, function (i, j) { var u = l[i], s = sU(Math.abs(wrapU(u))), k = j / nk; return add(mix(P(u, 1), inner(u, 1), (1 - Math.cos(PI * k)) / 2), up(u), Math.pow(Math.max(0, Math.sin(PI * k)), 0.8) * fRim(s)); },
          function (p, i, j) { return [AU(l[i]), j / nk * 0.02]; }, function (p, i, j) { var n = N(l[i], 0.6), c = Math.cos(PI * j / nk); return add([n[0] * c, n[1] * 0.3 * c, n[2] * c], up(l[i]), 1.2 * Math.sin(PI * j / nk) + 0.2); });
      }
      rim(A.rimb, l1); rim(A.rimb, l1.map(function (u) { return -u; }));
      rim(A.terry, bk.concat(bk.slice(0, -1).reverse().map(function (u) { return 2 - u; })));
    })();
    (function () { /* plantilla */
      var ni = Q(36, 8, 5), nj = Q(8, 2, 1);
      A.insole.grid(ni, nj, function (i, j) {
        var u = lerp(0.12, 0.995, i / ni), p = mix(inner(-u, 0), inner(u, 0), lerp(-0.02, 1.02, j / nj)), e = Math.abs(j / nj * 2 - 1);
        p[1] = FLOOR + 0.0016 * e * e * e * e; return { p: p, n: [0, 1, 0], uv: [clamp(0.5 - p[0] / 0.09, 0, 1), clamp((p[2] + 0.15) / 0.2, 0, 1)] };
      });
    })();

    /* ---- lengueta acolchada ---- */
    function tEdge(w) { return lerp(1, 0.68, sstep(0.75, 0.93, Math.abs(w))); } /* se afina hacia el borde */
    (function () {
      var nv = Q(26, 8, 7), nw = Q(20, 10, 9), nr = Q(5, 2, 1), nb = Q(20, 4, 4), col = nw + nb + 2 * nr, nc = Q(4, 2, 1), ns = nv + nc;
      function wj(j) { var w = j <= nw ? -1 + 2 * j / nw : j < nw + nr ? 1 : j <= nw + nr + nb ? 1 - 2 * (j - nw - nr) / nb : -1; return (Math.sin(w * PI / 2) * 0.25 + w * 0.75) * 0.93; }
      function sec(v, j, capk) {
        var w = wj(j), T0 = tTh(v), th = T0 * capk * tEdge(w), n = tongN(v, w), p = add(tong(v, w), n, -T0 / 2), sd = w < 0 ? -1 : 1, a;
        if (j <= nw) return add(p, n, th / 2);
        if (j >= nw + nr && j <= nw + nr + nb) return add(p, n, -th / 2);
        a = (j < nw + nr ? j - nw : col - j) / nr * PI;
        return add(add(p, n, Math.cos(a) * th / 2), norm(sub(tong(v, sd), tong(v, sd * 0.9))), Math.sin(a) * T0 * 0.4 * capk);
      }
      A.tongue.auto(ns, col, function (i, j) {
        if (i <= nv) return sec(i / nv, j, 1);
        var q = (i - nv) / nc, w = wj(j), d = norm(sub(tong(1, w), tong(0.96, w)));
        return add(sec(1, j, Math.max(0.001, Math.cos(q * PI / 2))), d, Math.sin(q * PI / 2) * tTh(1) * 0.5);
      }, function (p) { return [p[0], p[2] * 1.3]; }, function (p, i, j) {
        var v = Math.min(1, i / nv), w = wj(j) * 0.97, r = sub(p, add(tong(v, w), tongN(v, w), -tTh(v) / 2));
        return i > nv ? add(r, sub(tong(1, w), tong(0.96, w)), 0.2 * (i - nv)) : r;
      }, true);
      /* forro claro de la lengueta (queda un vivo negro alrededor) */
      var WL = Q(0.87, 0.84, 0.78), mi = Q(16, 5, 4), mj = Q(16, 8, 6); A.terry.auto(mi, mj, function (i, j) { var v = lerp(0.35, 0.97, i / mi), w = lerp(-WL, WL, j / mj); return add(tong(v, w), tongN(v, w), -tTh(v) * (0.5 + 0.5 * tEdge(w)) - Q(0.0005, 0.0022, 0.0034)); }, function (p) { return [p[0], p[2] + p[1]]; }, function (p, i, j) { return neg(tongN(lerp(0.35, 0.95, i / mi), lerp(-0.8, 0.8, j / mj))); });
      /* etiqueta */
      var li = Q(10, 4, 2), lj = Q(8, 4, 2), x0 = 0.0172; A.label.grid(li + 2, lj + 2, function (i, j) {
        var ii = clamp(i - 1, 0, li), jj = clamp(j - 1, 0, lj), sk = ii !== i - 1 || jj !== j - 1, v = lerp(vOf(396), vOf(475), ii / li), w = lerp(-x0, x0, jj / lj) / tW(tPx(v, 0)), n = tongN(v, w); return { p: add(tong(v, w), n, sk ? -0.0004 : Q(0.0009, 0.0014, 0.0018)), n: n, uv: [jj / lj, ii / li] };
      });
    })();

    /* ---- tirador del talon: cinta en lazo ---- */
    (function () {
      var L = [[743.5, 347], [745.6, 330], [747, 310], [747, 290], [744.8, 276], [738.5, 270.6], [730.5, 272.5], [726, 279], [726, 288], [730, 299], [735, 312], [738.5, 325], [740.5, 347]], c = L.map(function (p) { return [0, yPx(p[1]), zPx(p[0])]; }), m = Q(48, 14, 10), n = c.length, X = 0.0106, TH = 0.0009, r = [], i;
      for (i = 0; i <= m; i++) { var x = i / m * (n - 1), k = Math.min(n - 2, Math.floor(x)), t = x - k, g = [c[Math.max(0, k - 1)], c[k], c[k + 1], c[Math.min(n - 1, k + 2)]]; r.push([0, 1, 2].map(function (q) { return 0.5 * (2 * g[1][q] + (g[2][q] - g[0][q]) * t + (2 * g[0][q] - 5 * g[1][q] + 4 * g[2][q] - g[3][q]) * t * t + (3 * g[1][q] - g[0][q] - 3 * g[2][q] + g[3][q]) * t * t * t); })); }
      var al = 0, ac = r.map(function (p, i) { if (i) al += len(sub(p, r[i - 1])); return al; }), nm = r.map(function (p, i) { var t = norm(sub(r[Math.min(m, i + 1)], r[Math.max(0, i - 1)])); return [0, t[2], -t[1]]; });
      [1, -1].forEach(function (f) { A.web.grid(m, 1, function (i, j) { return { p: add([(j ? X : -X), r[i][1], r[i][2]], nm[i], f * TH), n: [0, nm[i][1] * f, nm[i][2] * f], uv: [j * 0.021, ac[i]] }; }); A.web.grid(m, 1, function (i, j) { return { p: add([f * X, r[i][1], r[i][2]], nm[i], (j ? 1 : -1) * TH), n: [f, 0, 0], uv: [0, ac[i]] }; }); });
    })();

    /* ---- cordones gordos ---- */
    function ribbon(acc, pts, nrms, w0, t0, seg, sides) {
      var n = pts.length, f = [], i, L = 0;
      function at(k) { return pts[clamp(k, 0, n - 1)]; }
      function cr(a, b, c, d, x) { return [0, 1, 2].map(function (q) { return 0.5 * (2 * b[q] + (c[q] - a[q]) * x + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * x * x + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * x * x * x); }); }
      for (i = 0; i <= seg; i++) { var q = i / seg, x = (q - (seg > 7 ? 0.10 : 0.05) * Math.sin(2 * PI * q)) * (n - 1), k = Math.min(n - 2, Math.floor(x)); f.push({ c: cr(at(k - 1), at(k), at(k + 1), at(k + 2), x - k), n: norm(mix(nrms[k], nrms[k + 1], sstep(0, 1, x - k))) }); }
      for (i = 0; i <= seg; i++) { var tg = norm(sub(f[Math.min(seg, i + 1)].c, f[Math.max(0, i - 1)].c)), b = norm(cross(tg, f[i].n)); f[i].b = b; f[i].n = norm(cross(b, tg)); if (i) L += len(sub(f[i].c, f[i - 1].c)); f[i].l = L; }
      acc.grid(seg, sides, function (i, j) {
        var a = j / sides * 2 * PI, en = clamp(Math.min(f[i].l, L - f[i].l) / (w0 * 0.75), 0, 1), k = Math.sqrt(1 - (1 - en) * (1 - en)), w = w0 * (0.12 + 0.88 * k), t = t0 * (0.15 + 0.85 * k), ca = Math.cos(a), sa = Math.sin(a), q = f[i], cx = Math.sign(ca) * Math.pow(Math.abs(ca), 0.8) * w / 2, cy = Math.sign(sa) * Math.pow(Math.abs(sa), 0.85) * t / 2;
        return { p: add(add(q.c, q.b, cx), q.n, cy), n: norm(add(add([0, 0, 0], q.b, ca * 0.6), q.n, sa)), uv: [q.l, j / sides * 0.024] };
      });
    }
    (function () {
      var LW = 0.0128, LT = 0.0046, seg = Q(22, 9, 6), sides = Q(10, 6, 4), k, OFF = [12, 19, 25, 34, 45, 62];
      function eye(k, sd) { var s = EY[k][0], u = sd * uS(s), ph = phiPy(s, EY[k][1]); return { u: u, p: P(u, ph), n: N(u, ph), e: N(u, 0.85) }; }
      function edge(px, sd, o, inn) { var u = sd * uS(px), n = N(u, 0.9), p = add(P(u, 1), n, o); p[0] -= sd * inn; return p; }
      function ctr(px, w, o) { var v = vOf(px); return add(tong(v, w), tongN(v, w), o); }
      for (k = 0; k < 6; k++) both(function (sd) {
        var px = EY[k][0], a = eye(k, sd), b = eye(Math.max(0, k - 1), -sd), hole = add(a.p, a.n, -0.0024), out = add(a.p, a.n, 0.0042), c0 = px - OFF[k], ti = tongN(vOf(c0), 0);
        if (!k) { /* barra de abajo */
          if (sd < 0) return;
          ribbon(A.lace, [hole, out, edge(258, 1, 0.0048, 0), ctr(254, 0.4, 0.0050), ctr(251, 0, 0.0052), ctr(254, -0.4, 0.0050), edge(258, -1, 0.0048, 0), add(b.p, b.n, 0.0042), add(b.p, b.n, -0.0024)], [a.n, a.n, a.e, ti, ti, ti, b.e, b.n, b.n], LW, LT, Q(34, 14, 8), sides); return;
        }
        var over = (k % 2 ? sd : -sd) > 0 ? 0.0020 : 0, m1 = lerp(px, c0, 0.62), m2 = lerp(px, c0, 0.78), ed = edge(Math.max(240, lerp(px, c0, 0.36)), sd, 0.0042, 0), w1 = sd * 0.75, w2 = sd * 0.4, pb = EY[k - 1][0] + 4;
        var t1 = tongN(vOf(m1), w1), t2 = tongN(vOf(m2), w2), eb = edge(pb, -sd, 0.0002, 0.0050);
        ribbon(A.lace, [hole, out, ed, ctr(lerp(c0, px, 0.39), sd * 0.75, 0.0038), ctr(lerp(c0, px, 0.11), sd * 0.4, 0.0036 + over), ctr(c0, 0, 0.0034 + over), ctr(lerp(c0, pb, 0.11), -sd * 0.4, 0.0034 + over), ctr(lerp(c0, pb, 0.39), -sd * 0.75, 0.0028), edge(pb, -sd, -0.0052, 0.0040), edge(pb, -sd, -0.0075, -0.001)], [a.n, a.n, norm(mix(a.e, t1, 0.4)), t1, norm(mix(t2, ti, 0.4)), ti, norm(mix(ti, b.e, 0.15)), norm(mix(ti, b.e, 0.5)), b.e, b.e], LW, LT, seg, sides);
      });
      if (hi) both(function (sd) {
        var e = eye(6, sd), p = add(e.p, e.n, D.eye + 0.00015), a = norm(cross(e.n, [0, 1, 0])), b = cross(a, e.n), m = 14;
        A.hole.grid(2, m, function (i, j) { var t = j / m * 2 * PI, r = [0, 0.0018, 0.0029][i]; return { p: add(add(add(p, a, Math.cos(t) * r), b, Math.sin(t) * r), e.n, [0, 0.0002, -0.0003][i]), n: e.n }; });
        VENT.forEach(function (v) { var u = sd * uS(v[0]), ph = phiPy(v[0], v[1]), n = N(u, ph), p = S3(u, ph, 0.00025), a = norm(cross(n, [0, 1, 0])), b = cross(a, n); A.vent.grid(1, 8, function (i, j) { var t = j / 8 * 2 * PI, r = i ? 0.0008 : 0; return { p: add(add(p, a, Math.cos(t) * r), b, Math.sin(t) * r), n: n }; }); });
      });
    })();

    /* ---- suela ---- */
    var nu = Q(116, 44, 32), arc = [0], IN = -0.0072;
    function uo(i) { return -1 + 2 * i / nu; }
    for (i = 1; i <= nu; i++) { var o1 = outl(uo(i - 1)), o2 = outl(uo(i)); arc[i] = arc[i - 1] + Math.hypot(o2[0] - o1[0], o2[1] - o1[1]); }
    function AUo(u) { var x = (u + 1) / 2 * nu, k = clamp(Math.floor(x), 0, nu - 1); return lerp(arc[k], arc[k + 1], x - k); }
    function foxRows(acc, rows) { acc.grid(nu, rows.length - 1, function (i, j) { var u = uo(i), r = rows[j], o = r[1] === IN ? -lerp(0.0075, 0.0052, sstep(0.1, 0.35, Math.abs(u))) : r[1] || 0, p = F(u, r[0], o), n = FN(u, r[0]); if (r[2]) n = norm(add(n, r[2], 1.4)); return { p: p, n: n, uv: [arc[i], p[1]] }; }); }
    var bot = hi ? [[0, -0.003, [0, -2, 0]], [0, 0, [0, -0.6, 0]], [0.03], [0.07], [0.2], [0.4], [0.6], [0.685, 0.0001], [0.69, 0.0005], [0.73, 0.0005]] : mid ? [[0, 0, [0, -0.6, 0]], [0.06], [0.35], [0.68]] : [[0, 0, [0, -0.4, 0]], [0.08], [0.45]];
    var topR = hi ? [[0.90, 0.0003], [0.96, 0.0002], [0.99, 0, [0, 0.4, 0]], [1, -0.0007, [0, 1.2, 0]], [1, -0.0022, [0, 3, 0]], [1, IN, [0, 3, 0]]] : mid ? [[0.95, 0], [1, -0.0005, [0, 0.9, 0]], [1, IN, [0, 2, 0]]] : [[0.96, 0], [1, IN, [0, 1.4, 0]]];
    if (plat) foxRows(A.foxing, bot.concat(hi ? [[0.78, 0.0005], [0.785, 0], [0.80, 0], [0.805, 0.0005], [0.87, 0.0005], [0.88, 0.0001]] : [[0.8]], topR));
    else {
      foxRows(A.foxing, bot.concat([[BA, hi ? 0.0004 : 0]])); foxRows(A.band, hi ? [[BA, 0.0002], [BA, 0.0010], [BB, 0.0010], [BB, 0.0002]] : [[BA, 0], [BB, 0]]); foxRows(A.foxing, [[BB, hi ? 0.0003 : 0]].concat(topR));
    }
    (function () { /* puntera de goma texturada: cubre todo el alto y tapa el vivo */
      var ni = Q(64, 26, 18), hs = hi ? [0.004, 0.03, 0.07, 0.2, 0.4, 0.6, 0.75, 0.85, 0.92, 0.965, 0.99] : mid ? [0.005, 0.06, 0.35, 0.68, 0.87, 0.95, 0.995] : [0.005, 0.08, 0.45, 0.82, 0.96], eS = pchip([[0, 287], [0.3, 269], [0.65, 250], [0.9, 236], [1, 232]]);
      A.bumper.grid(ni + 2, hs.length + 1, function (i, j) {
        var h = hs[clamp(j - 1, 0, hs.length - 1)], u = (clamp((i - 1) / ni, 0, 1) * 2 - 1) * Math.acos(clamp(1 - 2 * (zPx(eS(h)) - ZT) / (ZH - ZT), -1, 1)) / PI, sk = i === 0 || i === ni + 2 || j === 0, ov = j === hs.length + 1, p = F(u, ov ? 1 : h, sk ? -0.0004 : ov ? -0.0012 : Q(0.0016, 0.0014, 0.0016)), n = FN(u, h);
        return { p: ov ? [p[0], p[1] + 0.0004, p[2]] : p, n: ov ? norm(add(n, [0, 1, 0], 1.2)) : n, uv: hi ? [AUo(u), p[1]] : [(i - 1) / ni, h] };
      });
    })();
    if (hi) (function () { /* refuerzo del talon */
      var ni = 40, hs = [0.004, 0.05, 0.3, 0.55, 0.68], eS = pchip([[0, 645], [0.3, 662], [0.55, 680], [0.7, 700]]);
      A.foxing.grid(ni + 2, hs.length + 1, function (i, j) { var h = hs[clamp(j - 1, 0, hs.length - 1)], a = Math.acos(clamp(1 - 2 * (zPx(eS(h)) - ZT) / (ZH - ZT), -1, 1)) / PI, u = lerp(a, 2 - a, clamp((i - 1) / ni, 0, 1)), sk = i === 0 || i === ni + 2 || j === 0 || j === hs.length + 1, p = F(u, h, sk ? -0.0004 : 0.0009); return { p: p, n: FN(u, h), uv: [i * 0.003, p[1]] }; });
    })();
    (function () { /* etiqueta roja del talon */
      var ni = Q(16, 6, 3), nj = Q(4, 2, 1), h0 = plat ? 0.34 : 0.19, h1 = plat ? 0.72 : 0.64; function ueh(h) { var a = 0, b = 0.3, k, m; for (k = 0; k < 14; k++) { m = (a + b) / 2; if (Math.abs(F(1 - m, h)[0]) < 0.0170) a = m; else b = m; } return a; }
      A.tab.grid(ni + 2, nj + 2, function (i, j) {
        var ii = clamp(i - 1, 0, ni), jj = clamp(j - 1, 0, nj), sk = ii !== i - 1 || jj !== j - 1, h = lerp(h0, h1, jj / nj), x = (ii / ni * 2 - 1), uu = 1 - x * ueh(h);
        return { p: F(uu, h, sk ? 0.0002 : 0.0019), n: FN(uu, h), uv: [1 - ii / ni, jj / nj] };
      });
    })();
    (function () { /* goma de abajo */
      var ni = Q(64, 22, 14), nj = Q(8, 2, 1);
      A.gum.grid(ni, nj, function (i, j) {
        var a = i / ni, p = mix(F(-a, 0, hi ? -0.0018 : 0), F(a, 0, hi ? -0.0018 : 0), j / nj); p[1] += hi ? 0.0005 : 0;
        return { p: p, n: [0, -1, 0], uv: [clamp(p[0] / 0.14 + 0.5, 0, 1), clamp(1 - (pxZ(p[2]) - 42) / 717 * (711 / 829.4) - 0.0114, 0, 1)] };
      });
    })();

    /* ---- costuras ---- */
    function stitchLine(pts, o) {
      o = o || {}; var acc = A[o.acc || 'stitch'], pitch = o.pitch || 0.0037, L = o.len || 0.0027, w = o.w || 0.00095, h = o.h || 0.0005, i, acu = [0];
      for (i = 1; i < pts.length; i++) acu[i] = acu[i - 1] + len(sub(pts[i].p, pts[i - 1].p));
      var tot = acu[acu.length - 1], n = Math.max(1, Math.round(tot / pitch));
      function at(d) { var k = 0, t; d = clamp(d, 0, tot); while (k < pts.length - 2 && acu[k + 1] < d) k++; t = (d - acu[k]) / ((acu[k + 1] - acu[k]) || 1); return { p: mix(pts[k].p, pts[k + 1].p, t), n: norm(mix(pts[k].n, pts[k + 1].n, t)) }; }
      for (i = 0; i < n; i++) {
        var d = (i + 0.5) * tot / n, c = at(d), a = at(d - L / 2), b = at(d + L / 2), t = norm(sub(b.p, a.p)), s = norm(cross(c.n, t)), id = [], q;
        if (!hi || o.flat) { [[a, -1], [a, 1], [b, -1], [b, 1]].forEach(function (z) { id.push(acc.v(add(add(z[0].p, s, z[1] * w / 2), c.n, 0.0003), c.n, [0.5, 0.5])); }); acc.tri(id[0], id[1], id[2]); acc.tri(id[1], id[3], id[2]); continue; }
        for (q = 0; q < 2; q++) [[-1, 0], [-0.5, 1], [0.5, 1], [1, 0]].forEach(function (z) { id.push(acc.v(add(add(add((q ? b : a).p, s, z[0] * w / 2), c.n, z[1] ? h : -0.0002), t, z[1] ? (q ? -1 : 1) * 0.0003 : 0), norm(add(add(c.n, s, z[1] ? z[0] * 0.5 : z[0] * 0.9), t, (q ? 1 : -1) * 0.3)), [0.5, 0.5])); });
        for (q = 0; q < 3; q++) { acc.tri(id[q], id[q + 1], id[q + 4]); acc.tri(id[q + 1], id[q + 5], id[q + 4]); }
      }
    }
    if (hi) seams(function (fn, off, o) { var r = [], i, m = o.m || 80, q; for (i = 0; i <= m; i++) { q = fn(i / m); r.push({ p: S3(q[0], q[1], off), n: N(q[0], q[1]) }); } if (o.acc) o.flat = 1; stitchLine(r, o); });
    if (detail !== 'low') (hi ? [1, -1] : [1]).forEach(function (f) { /* pespunte de la lengueta, adelante y atras */
      var r = [], i, n, v, w, t; for (i = 0; i <= 120; i++) { t = i / 120; if (t < 0.28) { v = lerp(0.55, 0.955, t / 0.28); w = -0.93; } else if (t > 0.72) { v = lerp(0.955, 0.55, (t - 0.72) / 0.28); w = 0.93; } else { w = lerp(-0.93, 0.93, (t - 0.28) / 0.44); v = 0.955; }
        n = tongN(v, w); r.push({ p: add(tong(v, w), n, f > 0 ? -tTh(v) * 0.5 * (1 - tEdge(w)) : -tTh(v) * 0.5 * (1 + tEdge(w)) - 0.0005), n: f > 0 ? n : neg(n) }); }
      stitchLine(r, { pitch: hi ? 0.0037 : 0.006, len: hi ? 0.0027 : 0.0042 });
    });

    var parts = [], tris = 0;
    names.forEach(function (n) { if (!A[n].i.length) return; parts.push({ name: n, a: A[n] }); tris += A[n].i.length / 3; });
    LIFT = 0;
    return { parts: parts, tris: tris };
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
      if (kind === 'suede') { var f = n2(i, j) * 0.35 + n3(i, j) * 0.45 + n1(i, j) * 0.2; h = f + 0.5 * r(); v = 105 + 230 * (f - 0.5) + 120 * (r() - 0.4); }
      else if (kind === 'terry') { h = n3(i, j) * 0.55 + r() * 0.45 + 0.35 * Math.abs(Math.sin(i / S * PI * 32)) * Math.abs(Math.sin(j / S * PI * 40 + n2(i, j) * 2)); v = 226 + 34 * (h - 0.5); }
      else if (kind === 'leather') { h = n2(i, j) * 0.5 + n3(i, j) * 0.5; v = 246 + 8 * (h - 0.5); }
      else if (kind === 'rubber') { h = n3(i, j) * 0.6 + 0.4 * r(); v = 250 + 4 * (h - 0.5); }
      else if (kind === 'web') { h = Math.abs(Math.sin(j / S * PI * 8)) * 0.8 + 0.2 * Math.abs(Math.sin(i / S * PI * 24)); v = 110 + 110 * h; }
      else if (kind === 'hatch') { var m = S / 8, p1 = Math.abs((((i + j) / m) % 1) - 0.5) * 2, p2 = Math.abs((((i - j + S) / m) % 1) - 0.5) * 2; h = Math.min(1, Math.min(p1, p2) * 2.2); v = 190 + 62 * h; }
      else { var b2 = S / 8, k = Math.floor(j / b2), q = (i / b2 + (k % 2 ? 0.5 : 0) + (j % b2) / b2 * 0.5) % 1; h = Math.sin(PI * q) * 0.7 + 0.3 * Math.sin(PI * (j % b2) / b2); v = 226 + 26 * h; }
      H[j * S + i] = h; v = clamp(v, 0, 255); o = (j * S + i) * 4; d.data[o] = d.data[o + 1] = d.data[o + 2] = v; d.data[o + 3] = 255;
    }
    x.putImageData(d, 0, 0); return { c: c, H: H, S: S };
  }
  function outsole(hi) {
    var W = hi ? 820 : 410, HH = W * 2.5, k = W / (0.14 / SX), c = cv(W, HH), x = c.getContext('2d'), hc = cv(W, HH), y = hc.getContext('2d'), r = rng(4), i, j;
    x.fillStyle = '#eef0f2'; x.fillRect(0, 0, W, HH); pathIn(x, 4); x.fillStyle = '#b4622c'; x.fill(); y.fillStyle = '#fff'; y.fillRect(0, 0, W, HH);
    /* X = px desde el eje (lateral +), d = px desde la punta */
    function cxp(X) { return W / 2 + X * k; } function cyp(d) { return (0.004 / SX + d) * k; }
    function pathIn(g, m) {
      var d; function w(K, d) { return Math.max(1, K(d) * capF((d - m) * 711 / (711 - 2 * m)) - m); }
      g.beginPath(); for (d = m; d <= 711 - m; d += 2) g.lineTo(cxp(w(KL, d)), cyp(d)); for (d = 711 - m; d >= m; d -= 2) g.lineTo(cxp(-w(KM, d)), cyp(d)); g.closePath();
    }
    [x, y].forEach(function (g, q) {
      g.save(); pathIn(g, 11); g.clip(); g.fillStyle = q ? '#ddd' : '#b4632c'; g.fillRect(0, 0, W, HH);
      function pit(pts) {
        g.beginPath(); pts.forEach(function (p) { g.lineTo(cxp(p[0]), cyp(p[1])); }); g.closePath();
        g.fillStyle = q ? '#000' : '#85401d'; g.fill(); if (!q) { g.lineWidth = 2.2 * k; g.strokeStyle = '#a9622f'; g.stroke(); }
      }
      function dia(X, d) { pit([[X - 17.5, d + 1], [X - 2, d - 13.2], [X + 17.5, d - 1], [X + 2, d + 13.2]]); }
      function hex(X, d, R) { var p = [], t; for (t = 0; t < 6; t++) p.push([X + R * Math.sin(t * PI / 3), d + R * Math.cos(t * PI / 3)]); pit(p); }
      for (i = -8; i <= 8; i++) for (j = 0; j < 40; j++) { var X = i * 48 + (j % 2 ? 24 : 0), d = 8 + j * 19.5 + X * 0.10; if (d < 118 - X * 0.05 || d > 338 + X * 0.02) dia(X, d); }
      for (i = -8; i <= 8; i++) for (j = 0; j < 12; j++) {
        var X2 = i * 25.5, d2 = 126 + j * 28 + (i % 2 ? 14 : 0) + X2 * 0.06; if (d2 > 340) continue; hex(X2, d2, 8.6);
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
  var MAT = {}, GEO = {}, RAW = {}, IMG = {};
  function img(url) { return IMG[url] || (IMG[url] = new Promise(function (res) { var im = new Image(); im.onload = function () { res(im); }; im.onerror = function () { res(null); }; im.src = url; })); }
  function dTab(x, w, h, im) { x.fillStyle = '#d8202f'; x.fillRect(0, 0, w, h); if (im) { var a = w * 0.86, b = a * 286.672 / 648; x.drawImage(im, (w - a) / 2, (h - b) / 2, a, b); } }
  function dLabel(x, w, h, im) {
    x.fillStyle = '#f3f3f1'; x.fillRect(0, 0, w, h); x.strokeStyle = '#c9c9c6'; x.lineWidth = h * 0.012; x.setLineDash([h * 0.03, h * 0.02]); x.beginPath(); x.moveTo(0, h * 0.93); x.lineTo(w, h * 0.93); x.stroke(); x.setLineDash([]);
    if (!im) return; var a = w * 0.9, b = a * 286.672 / 648, c = cv(Math.ceil(a), Math.ceil(b)), y = c.getContext('2d'); y.drawImage(im, 0, 0, c.width, c.height); y.globalCompositeOperation = 'source-in'; y.fillStyle = '#dc1f3c'; y.fillRect(0, 0, c.width, c.height);
    x.save(); x.translate(w * 0.5, h * 0.48); x.rotate(0.33); x.drawImage(c, -a / 2, -b / 2, a, b); x.restore();
  }
  function dInsole(x, w, h, im) {
    var q, rr = rng(11); x.fillStyle = '#d3cba9'; x.fillRect(0, 0, w, h);
    for (q = 0; q < w * h / 12; q++) { x.fillStyle = rr() > 0.5 ? 'rgba(255,250,220,.10)' : 'rgba(90,80,50,.10)'; x.fillRect(rr() * w, rr() * h, rr() > 0.5 ? w * 0.008 : 1.5, 1.5); }
    if (!im) return; var mx = w / 0.09, mz = h / 0.2, bw = 0.026 * mx, bl = 0.049 * mz;
    x.save(); x.translate(w / 2, h - (0.15 - 0.085) * mz); x.rotate(PI / 2); x.strokeStyle = '#1d1a17'; x.lineWidth = w * 0.0075; x.strokeRect(-bl / 2, -bw / 2, bl, bw);
    var s = Math.min(bl * 0.92 / im.width, bw * 0.86 / im.height); x.rotate(-0.3); x.drawImage(im, -im.width * s * 0.43, -im.height * s * 0.43, im.width * s * 0.86, im.height * s * 0.86); x.restore();
  }
  function std(o) { return new T.MeshStandardMaterial(o); }
  function urls(logoUrl, insUrl) { var l = (logoUrl || 'assets/brand/vans-off-the-wall-blanco.svg').replace('off-the-wall-blanco.png', 'off-the-wall-blanco.svg'); return [l, insUrl || l.replace(/[^\/]*$/, '') + 'vans-logo-negro.png']; }
  function sharedHi(U) {
    if (MAT.high) return MAT.high;
    var M = {}, w = [], os, C;
    function tm(kind, mm, col, rough, nk, ns) { var t = tile(kind, kind === 'suede' || kind === 'terry' ? 512 : 256), o = { color: col, map: tex(t.c, true, 1 / mm), roughness: rough, metalness: 0 }; o.normalMap = tex(nrmFrom(t.H, t.S, t.S, nk), false, 1 / mm); o.normalScale = new T.Vector2(ns, ns); return std(o); }
    M.suede = tm('suede', 0.030, 0x303031, 1.0, 2.2, 1.0); M.suede.envMapIntensity = 0.5; M.tongue = M.rimb = M.suede;
    M.canvas = tm('suede', 0.019, 0x393939, 1.0, 1.7, 1.0); M.canvas.envMapIntensity = 0.5;
    M.terry = tm('terry', 0.030, 0xf2f2f0, 1.0, 2.2, 0.9); M.lining = M.terry.clone(); M.lining.side = T.DoubleSide; M.lining.color.set(0xdededc);
    M.stripe = tm('leather', 0.012, 0xf1f1ef, 0.48, 0.8, 0.35);
    M.foxing = tm('rubber', 0.02, 0xf3f4f6, 0.55, 0.5, 0.3); M.foxing.side = T.DoubleSide;
    M.bumper = tm('hatch', 0.0135, 0xeff0f3, 0.55, 1.3, 0.85);
    M.web = tm('web', 0.0085, 0x2a2a2b, 0.85, 1.6, 0.9); M.lace = tm('lace', 0.0075, 0xf6f6f4, 0.9, 1.2, 0.7);
    M.band = std({ color: 0x2a2a2b, roughness: 0.5 }); M.hole = std({ color: 0x050505, roughness: 0.6 }); M.perf = std({ color: 0xa9a9a6, roughness: 0.8 }); M.vent = std({ color: 0xd8d7cf, roughness: 0.9 }); M.stitch = std({ color: 0xefeee6, roughness: 0.8 });
    os = outsole(true); M.gum = std({ map: tex(os.c, true), normalMap: tex(os.n, false), roughness: 0.62, side: T.DoubleSide });
    C = { tab: [1024, 520, dTab, 0], label: [512, 512, dLabel, 0], insole: [512, 1138, dInsole, 1] };
    Object.keys(C).forEach(function (k) { var d = C[k], c = cv(d[0], d[1]), x = c.getContext('2d'), t = tex(c, true); t.wrapS = t.wrapT = T.ClampToEdgeWrapping; d[2](x, d[0], d[1], null); M[k] = std({ map: t, roughness: k === 'tab' ? 0.55 : 0.92 }); w.push(img(U[d[3]]).then(function (im) { if (im) { d[2](x, d[0], d[1], im); t.needsUpdate = true; } })); });
    M._ready = Promise.all(w); return (MAT.high = M);
  }
  /* atlas de mid/low: corte pintado + rotulos + muestras de color. celdas [x,y,w,h] en px de 2048x1024 */
  var CELL = { canvas: [0, 0, 2048, 512], gum: [8, 520, 196, 490], insole: [216, 520, 210, 466], tab: [440, 520, 320, 162], label: [440, 700, 250, 250], bumper: [780, 520, 1000, 300] };
  var SW = { terry: '#ecece9', lining: '#d6d6d3', lace: '#f3f3f1', stripe: '#f1f1ef', rimb: '#19191a', tongue: '#1b1b1c', web: '#171718', stitch: '#eae9e1', foxing: '#f2f3f5', band: '#252526' }, SWN = Object.keys(SW);
  function atlasUV(name, uv) {
    var c = CELL[name];
    if (c) return [(c[0] + 1 + clamp(uv[0], 0, 1) * (c[2] - 2)) / 2048, 1 - (c[1] + 1 + (1 - clamp(uv[1], 0, 1)) * (c[3] - 2)) / 1024];
    return [(800 + Math.max(0, SWN.indexOf(name)) * 64) / 2048, 1 - 900 / 1024];
  }
  function sharedLo(U) {
    if (MAT.lo) return MAT.lo;
    var c = cv(2048, 1024), x = c.getContext('2d'), t = tex(c, true), i, j, q, W = 2048, H = 512;
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping;
    function X(u) { return (wrapU(u) + 1) / 2 * W; } function Y(p) { return (1 - p) * (H - 2) + 1; }
    x.fillStyle = '#1a1a1b'; x.fillRect(0, 0, W, H);
    function poly(pts, col) { x.beginPath(); pts.forEach(function (p) { x.lineTo(X(p[0]), Y(p[1])); }); x.fillStyle = col; x.fill(); x.strokeStyle = '#050505'; x.lineWidth = 2.5; x.stroke(); }
    [1, -1].forEach(function (sd) {
      var p = [], s; for (s = 212; s <= 518; s += 3) p.push([sd * uS(s), phiPy(s, cEye(s))]); for (s = 518; s >= 212; s -= 3) p.push([sd * uS(s), 1]); poly(p, '#1d1d1e');
      p = [[sd * 1e-4, 1], [sd * 1e-4, 0]]; for (j = 0; j <= 40; j++) p.push([sd * uS(cCap(j / 40)), j / 40]); poly(p, '#202021');
      p = [[sd * 0.99999, 0]]; for (s = sOf(580, 472); s < 748.9; s += 2) p.push([sd * uS(s), phiPy(s, cCount(s))]); p.push([sd * 0.99999, phiPy(749, cCount(749))]); poly(p, '#1e1e1f');
      VENT.forEach(function (v) { x.fillStyle = '#c4c3bc'; x.beginPath(); x.arc(X(sd * uS(v[0])), Y(phiPy(v[0], v[1])), 2.2, 0, 7); x.fill(); });
      x.fillStyle = '#020202'; x.beginPath(); x.ellipse(X(sd * uS(462)), Y(phiPy(462, 309.5)), 8, 13, 0, 0, 7); x.fill(); x.strokeStyle = '#3a3a3c'; x.lineWidth = 2; x.stroke();
    });
    var id = x.getImageData(0, 0, W, H), r = rng(5), n2 = noise(512, 5, 64); for (j = 0; j < H; j++) for (i = 0; i < W; i++) { q = (j * W + i) * 4; var g = (n2(i % 512, j) - 0.5) * 9 + (r() - 0.5) * 12; id.data[q] += g; id.data[q + 1] += g; id.data[q + 2] += g; } x.putImageData(id, 0, 0);
    seams(function (fn, off, o) {
      if (o.acc) return; var m = 400, a = [0], p = [], k, d, n; for (k = 0; k <= m; k++) { q = fn(k / m); p.push(q); if (k) a.push(a[k - 1] + len(sub(P(q[0], q[1]), P(p[k - 1][0], p[k - 1][1])))); }
      n = Math.max(1, Math.round(a[m] / 0.0040)); x.strokeStyle = '#e6e5dc'; x.lineWidth = 2.6; x.lineCap = 'butt';
      for (k = 0; k < n; k++) { var on = 0, d0 = k * a[m] / n, d1 = d0 + a[m] / n * 0.68, lx = 0; x.beginPath(); for (d = 0; d <= m; d++) if (a[d] >= d0 && a[d] <= d1) { var xx = X(p[d][0]); if (on && Math.abs(xx - lx) > 200) on = 0; if (on) x.lineTo(xx, Y(p[d][1])); else x.moveTo(xx, Y(p[d][1])); on = 1; lx = xx; } x.stroke(); }
    });
    var os = outsole(false); x.drawImage(os.c, CELL.gum[0], CELL.gum[1], CELL.gum[2], CELL.gum[3]);
    var hp = x.createPattern(tile('hatch', 64).c, 'repeat'), b = CELL.bumper; x.fillStyle = '#f1f2f4'; x.fillRect(b[0] - 4, b[1] - 4, b[2] + 8, b[3] + 8); x.save(); x.globalAlpha = 0.8; x.fillStyle = hp; x.scale(0.6, 0.6); x.fillRect((b[0] - 4) / 0.6, (b[1] - 4) / 0.6, (b[2] + 8) / 0.6, (b[3] + 8) / 0.6); x.restore();
    SWN.forEach(function (n, k) { x.fillStyle = SW[n]; x.fillRect(800 + k * 64 - 32, 900 - 40, 64, 80); });
    function cell(n, fn, im) { var d = CELL[n], k = cv(d[2], d[3]); fn(k.getContext('2d'), d[2], d[3], im); x.drawImage(k, d[0], d[1]); }
    cell('tab', dTab); cell('label', dLabel); cell('insole', dInsole);
    var M = { soft: std({ map: t, roughness: 0.92, side: T.DoubleSide }), rubber: std({ map: t, roughness: 0.55 }) }; M.soft.envMapIntensity = 0.7;
    M._ready = Promise.all([img(U[0]).then(function (im) { cell('tab', dTab, im); cell('label', dLabel, im); t.needsUpdate = true; }), img(U[1]).then(function (im) { cell('insole', dInsole, im); t.needsUpdate = true; })]);
    return (MAT.lo = M);
  }

  /* geometrias compartidas (sin materiales): [{name, geo}] */
  function mirror(a, flip) { var b = new Acc(), q; b.p = a.p.map(function (v, i) { return i % 3 ? v : -v; }); b.n = a.n.map(function (v, i) { return i % 3 ? v : -v; }); b.t = flip ? a.t.map(function (v, i) { return i % 2 ? v : 1 - v; }) : a.t; for (q = 0; q < a.i.length; q += 3) b.i.push(a.i[q], a.i[q + 2], a.i[q + 1]); return b; }
  var RUB = { foxing: 1, band: 1, bumper: 1, gum: 1, tab: 1, stripe: 1 };
  function parts(detail, foot, plat) {
    var rk = detail + (plat ? 'P' : ''), key = rk + foot; if (GEO[key]) return GEO[key];
    var base = RAW[rk] || (RAW[rk] = build(detail, plat)), L = base.parts;
    if (foot === 'R') L = L.map(function (p) { return { name: p.name, a: mirror(p.a, p.name === 'tab' || p.name === 'insole' || p.name === 'label') }; });
    if (detail !== 'high') {
      var G = { soft: new Acc(), rubber: new Acc() };
      L.forEach(function (p) { var o = G[RUB[p.name] ? 'rubber' : 'soft'], b = o.p.length / 3, q, uv; o.p = o.p.concat(p.a.p); o.n = o.n.concat(p.a.n); for (q = 0; q < p.a.t.length; q += 2) { uv = atlasUV(p.name, [p.a.t[q], p.a.t[q + 1]]); o.t.push(uv[0], uv[1]); } p.a.i.forEach(function (k) { o.i.push(k + b); }); });
      L = [{ name: 'soft', a: G.soft }, { name: 'rubber', a: G.rubber }];
    }
    return (GEO[key] = { tris: base.tris, parts: L.map(function (p) { return { name: p.name, geo: p.a.build() }; }) });
  }

  function knuSkool(opts) {
    opts = opts || {};
    var detail = opts.detail === 'low' || opts.detail === 'mid' ? opts.detail : 'high', foot = opts.foot === 'L' ? 'L' : 'R', plat = !!opts.platform, U = urls(opts.logoUrl, opts.insoleLogoUrl);
    var M = detail === 'high' ? sharedHi(U) : sharedLo(U), G = parts(detail, foot, plat), grp = new T.Group(); grp.name = plat ? 'knustack' : 'knuskool';
    G.parts.forEach(function (p) { var m = new T.Mesh(p.geo, M[p.name]); m.name = p.name; m.castShadow = p.name !== 'stitch' && p.name !== 'perf' && p.name !== 'vent'; m.receiveShadow = true; grp.add(m); });
    grp.userData.tris = G.tris; grp.userData.detail = detail; grp.userData.foot = foot; grp.userData.platform = plat; grp.userData.ready = M._ready;
    return grp;
  }
  root.VS_Shoe = root.VS_Shoe || {};
  root.VS_Shoe.knuSkool = knuSkool;
})(window);
