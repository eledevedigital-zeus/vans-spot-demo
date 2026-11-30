// Vans Spot · Montevideo (Plaza Independencia) — hitos, fachadas, árboles y modelos propios.
// Se registra sobre VS_World (js/render/world.js) sin tocarlo:
//   landmarks 'palacio-salvo', 'artigas', 'ciudadela', 'torre-ejecutiva', 'mvd-extras'
//   facades 'mvd-eclectic', 'mvd-deco', 'mvd-rambla' · trees 'platano', 'lapacho'
//   models 'palma', 'mate', 'omnibus' · promoSpots / shopsCfg de 'montevideo'
// Cargar DESPUÉS de js/render/world.js. Todo procedural, geometría fusionada (unos 15 draw calls extra).
(function () {
  'use strict';
  var W = window.VS_World, T = window.THREE;
  if (!W || !T) return;
  var ID = 'montevideo', PI = Math.PI;

  // ------------------------------------------------------------------ utilidades
  var _v = new T.Vector3();
  function lp(F, x, y, z) { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function mk(c) { return c.__mvd || (c.__mvd = { sg: new c.Builder(), sgUsed: false }); }
  function hasText(c) { return typeof c.canvasTex === 'function' && c.b('signs') !== c.b('solid'); }   // false dentro del "shim" del tráfico
  // 4 paredes de un rectángulo local (hx, hz) con normales hacia afuera
  function walls(b, F, hx, hz, y0, y1, color, tw, th) {
    var A = lp(F, -hx, 0, -hz), B = lp(F, hx, 0, -hz), C = lp(F, hx, 0, hz), D = lp(F, -hx, 0, hz);
    b.wall(B[0], B[2], A[0], A[2], y0, y1, color, tw, th);
    b.wall(D[0], D[2], C[0], C[2], y0, y1, color, tw, th);
    b.wall(C[0], C[2], B[0], B[2], y0, y1, color, tw, th);
    b.wall(A[0], A[2], D[0], D[2], y0, y1, color, tw, th);
  }
  function fq(b, F, x0, y0, x1, y1, z, color, uvs) {
    b.quad(lp(F, x0, y0, z), lp(F, x1, y0, z), lp(F, x1, y1, z), lp(F, x0, y1, z), color, uvs);
  }
  function cap(c, F, x, y, z, w, h, d, color) { c.box(c.b('landmark'), F, x, y, z, w, h, d, color); }

  // ------------------------------------------------------------------ atlas de carteles propios (1 draw call)
  var CELLS = [
    ['AV. 18 DE JULIO', '#1d4f9c', '#ffffff', ''], ['SARANDÍ', '#1d4f9c', '#ffffff', 'PEATONAL'],
    ['PLAZA INDEPENDENCIA', '#1d4f9c', '#ffffff', ''], ['FLORIDA', '#1d4f9c', '#ffffff', 'PEATONAL'],
    ['RAMBLA', '#1d4f9c', '#ffffff', 'MONTEVIDEO'], ['ÓMNIBUS · CIUDAD VIEJA', '#14181c', '#ffb830', 'LÍNEA 121'],
    ['MATE · TERMO', '#e8f0f6', '#1d4f9c', 'BIZCOCHOS CALIENTES'], ['PALACIO SALVO', '#1a1612', '#e7c46a', 'AÑO 1928'],
    ['TORRE EJECUTIVA', '#10161c', '#cfe6f6', ''], ['PUERTA DE LA CIUDADELA', '#cdb48a', '#4a3a22', 'AÑO 1746'],
    ['CIUDAD VIEJA', '#1d4f9c', '#ffffff', 'A 400 M'], ['¡VAMO ARRIBA!', '#d3202f', '#ffffff', 'VANS · MONTEVIDEO'],
  ];
  function atlasTex(c) {
    return c.canvasTex(1024, 1024, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      CELLS.forEach(function (cl, i) {
        var x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
        g.fillStyle = cl[1]; g.fillRect(x + 2, y + 2, 508, 124);
        g.strokeStyle = cl[2]; g.lineWidth = 5; g.strokeRect(x + 10, y + 10, 492, 108);
        g.fillStyle = cl[2]; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = (cl[3] ? '58px ' : '74px ') + c.FONT; g.fillText(cl[0], x + 256, y + (cl[3] ? 50 : 66), 470);
        if (cl[3]) { g.font = 'bold 28px Arial, sans-serif'; g.fillText(cl[3], x + 256, y + 98, 460); }
      });
    }, { text: true });
  }
  function cellUV(i) {
    var u0 = (i % 2) * 0.5, u1 = u0 + 0.5, row = Math.floor(i / 2), v1 = 1 - row / 8, v0 = 1 - (row + 1) / 8;
    return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  }
  // placa en un marco local (doble faz si both)
  function plate(c, cell, F, x0, y0, x1, y1, z, both) {
    if (!hasText(c)) return;
    var m = mk(c), uv = cellUV(cell); m.sgUsed = true;
    fq(m.sg, F, x0, y0, x1, y1, z, '#ffffff', uv);
    if (both) fq(m.sg, new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(PI)), -x1, y0, -x0, y1, z, '#ffffff', uv);
  }

  // ------------------------------------------------------------------ fachadas
  var PAL_E = ['#e4dccb', '#d8cfc0', '#e2d3b8', '#ddd2c0', '#cfd6d8', '#e7d2c6', '#d9d4c4', '#e8e0d0', '#efe6d4', '#d6c9ae'];
  var PAL_D = ['#f1ece0', '#e8dfcf', '#dccdb4', '#f0d6c8', '#d4dee0', '#e9e1c8', '#ccd6c8'];
  W.facades['mvd-eclectic'] = function (c, lot, fr, opts) {
    var o = Object.assign({ palette: PAL_E }, opts || {});
    if (!o.far) o.noDome = lot.rnd() < 0.75;
    return W.facades.classic(c, lot, fr, o);
  };
  W.facades['mvd-deco'] = function (c, lot, fr, opts) {
    var o = Object.assign({ palette: PAL_D, noMansard: true }, opts || {});
    var color = W.facades.classic(c, lot, fr, o);
    if (o.far || !fr || lot.h < 22 || lot.rnd() > 0.5) return color;
    // remate escalonado art déco (los edificios de 18 de Julio)
    var sb = c.b('solid'), H = lot.h, F = fr.F, L = fr.L, tone = c.col(color || '#e8dfcf').clone().lerp(c.col('#ffffff'), 0.3);
    c.box(sb, F, 0, H + 2.4, -2.6, L * 0.55, 3.2, 4.4, tone);
    c.box(sb, F, 0, H + 4.9, -2.6, L * 0.34, 2.0, 3.2, tone);
    c.box(sb, F, 0, H + 6.5, -2.6, L * 0.14, 1.6, 2.0, '#d9c7a0');
    return color;
  };
  W.facades['mvd-estevez'] = function (c, lot, fr, opts) {   // Palacio Estévez: neoclásico claro junto a la Torre
    return W.facades.classic(c, lot, fr, Object.assign({ palette: ['#efe9db', '#e8e0cd'], noDome: true, noMansard: true }, opts || {}));
  };
  W.facades['mvd-rambla'] = function (c, lot, fr, opts) {
    if (opts && opts.far) return;
    var sb = c.b('solid'), w = lot.x2 - lot.x1, d = lot.z2 - lot.z1, cx = (lot.x1 + lot.x2) / 2, cz = (lot.z1 + lot.z2) / 2;
    c.box(sb, null, cx, 0.55, cz, w, 1.1, d, '#bdb5a4');
    c.box(sb, null, cx, 1.17, cz, w + 0.1, 0.16, d + 0.1, '#d8d1c1');
  };
  // el relleno lejano no debe levantar edificios sobre el río (al sur de la Rambla)
  ['classic', 'modern'].forEach(function (k) {
    var orig = W.facades[k];
    if (!orig || orig.__mvd) return;
    var f = function (c, lot, fr, opts) {
      if (opts && opts.far && c && c.level && c.level.id === ID && (lot.z1 + lot.z2) / 2 < -134) return;
      return orig.apply(this, arguments);
    };
    f.__mvd = true; W.facades[k] = f;
  });

  // ------------------------------------------------------------------ árboles
  W.trees.platano = { trunk: '#8a8071', canopy: ['#6f9a47', '#7aa84f', '#5f8c3d', '#86b25a', '#6a9644'], height: 4.6, spread: 2.7 };
  W.trees.lapacho = { trunk: '#6b5446', canopy: ['#e690b8', '#f2a6c8', '#d9729f', '#f6bcd6', '#e27eaa'], height: 4.2, spread: 2.4 };

  // ------------------------------------------------------------------ modelos
  // Palmera de la plaza (Phoenix): tronco con anillos, corona y 11 hojas arqueadas.
  W.models.palma = function (c, k) {
    var sb = c.b('solid'), rnd = c.rng(hashStr('palma' + k.x + ':' + k.z)), H = 7.4 + rnd() * 1.4, lean = (rnd() - 0.5) * 0.5, la = rnd() * 6.28;
    var N = 7, prev = [k.x, 0, k.z];
    c.cyl(sb, null, k.x, 0.25, k.z, 0.5, 0.5, '#9a8a70', c.G.cyl);
    for (var i = 1; i <= N; i++) {
      var t = i / N, p = [k.x + Math.cos(la) * lean * t * t * 2.2, H * t, k.z + Math.sin(la) * lean * t * t * 2.2];
      c.rod(sb, null, prev, p, lerp(0.36, 0.22, t), i % 2 ? '#8d7b62' : '#7c6b55');
      prev = p;
    }
    var top = prev, cr = c.rod, g = [k.x, 0, k.z];
    cr(sb, null, [top[0], top[1] - 0.2, top[2]], [top[0], top[1] + 0.9, top[2]], 0.27, '#7a9a45');
    var greens = ['#4f7a3a', '#5a8a42', '#487335', '#5f8f45'], nF = 11;
    for (var f = 0; f < nF; f++) {
      var a = f / nF * Math.PI * 2 + rnd() * 0.3, ca = Math.cos(a), sa = Math.sin(a), len = 3.2 + rnd() * 0.8, base = top[1] + 0.8;
      var pts = [[0, 0], [0.55 * len, 0.5], [0.8 * len, 0.18], [1.0 * len, -0.75]];
      var P = pts.map(function (q) { return [top[0] + ca * q[0], base + q[1], top[2] + sa * q[0]]; });
      var colr = greens[f % greens.length];
      for (var s = 0; s < 3; s++) {
        var A = P[s], B = P[s + 1], wA = s === 0 ? 0.12 : 0.55 - s * 0.12, wB = s === 2 ? 0.02 : 0.55 - (s + 1) * 0.12;
        var px = -sa, pz = ca, q1 = [A[0] + px * wA, A[1], A[2] + pz * wA], q2 = [B[0] + px * wB, B[1], B[2] + pz * wB], q3 = [B[0] - px * wB, B[1], B[2] - pz * wB], q4 = [A[0] - px * wA, A[1], A[2] - pz * wA];
        sb.quad(q4, q3, q2, q1, colr); sb.quad(q1, q2, q3, q4, colr);
      }
      cr(sb, null, P[0], P[1], 0.03, '#6b8a3a'); cr(sb, null, P[1], P[2], 0.025, '#6b8a3a'); cr(sb, null, P[2], P[3], 0.02, '#6b8a3a');
    }
    void g;
  };
  function lerp(a, b, t) { return a + (b - a) * t; }

  // Puesto de mate y termo (mira a +Z)
  W.models.mate = function (c, k) {
    var F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), mb = c.b('metal'), rnd = c.rng(hashStr('mate' + k.x));
    c.box(sb, F, 0, 0.62, 0, 2.0, 0.9, 1.0, '#e9eef2');                      // carro
    c.box(sb, F, 0, 0.95, 0.52, 2.04, 0.12, 0.08, '#1d4f9c');
    c.box(sb, F, 0, 0.3, 0.52, 2.04, 0.1, 0.08, '#1d4f9c');
    c.box(sb, F, 0, 1.12, 0.1, 2.2, 0.08, 1.2, '#a9774a');                   // mostrador
    for (var s = -1; s <= 1; s += 2) {
      c.rod(mb, F, [s * 0.82, 0.3, 0.55], [s * 0.82, 0.3, 0.65], 0.3, '#2a2a2a', c.G.cyl16);   // ruedas
      c.rod(mb, F, [s * 0.95, 1.2, -0.45], [s * 0.95, 2.4, -0.45], 0.04, '#6b6f72');             // parantes
    }
    for (var i = 0; i < 8; i++) c.box(sb, F, -0.96 + i * 0.275, 2.5, 0.0, 0.27, 0.05, 1.5, i % 2 ? '#ffffff' : '#1d4f9c', 0, 0.0);   // toldo a rayas
    c.box(sb, F, 0, 2.45, 0.08, 2.3, 0.05, 1.4, '#ffffff');
    var caps = ['#d3202f', '#1d4f9c', '#1a1a1a', '#e8b630'];
    for (var t = 0; t < 6; t++) {                                              // termos
      var x = -0.8 + t * 0.22;
      c.cyl(mb, F, x, 1.36, 0.1, 0.085, 0.4, '#c8ced2'); c.cyl(sb, F, x, 1.6, 0.1, 0.09, 0.08, caps[t % 4]);
    }
    for (var m = 0; m < 4; m++) {                                              // mates y bombillas
      var mx = 0.5 + m * 0.2;
      sb.addGeo(c.G.sphere, c.place(F, mx, 1.28, 0.15, 0.17, 0.17, 0.17), '#7a4a26');
      c.rod(mb, F, [mx, 1.3, 0.15], [mx + 0.03, 1.5, 0.18], 0.012, '#d4d8da');
    }
    c.box(sb, F, 0.55, 1.22, -0.12, 0.3, 0.2, 0.18, '#2f8f4a'); c.box(sb, F, 0.9, 1.22, -0.1, 0.3, 0.2, 0.18, '#d3202f');   // yerba
    // el mateador: cuerpo, campera, gorra
    var body = pick2(rnd, ['#2c3e66', '#6a3d2a', '#3b5d3a']);
    c.box(sb, F, -0.2, 0.9, -0.62, 0.5, 0.9, 0.3, body);
    sb.addGeo(c.G.sphere, c.place(F, -0.2, 1.56, -0.62, 0.26, 0.28, 0.26), '#c28a64');
    c.box(sb, F, -0.2, 1.7, -0.58, 0.32, 0.1, 0.32, '#1a1a1a');
    c.box(sb, F, -0.2, 0.28, -0.62, 0.42, 0.56, 0.24, '#2a2a30');
    if (hasText(c)) plate(c, 6, F, -1.0, 2.62, 1.0, 3.2, 0.72, false);
  };
  function pick2(r, a) { return a[Math.floor(r() * a.length) % a.length]; }

  // Ómnibus urbano (mira a +Z): blanco con franja azul y roja
  W.models.omnibus = function (c, k) {
    var F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), mb = c.b('metal');
    var w = k.w || 2.6, d = k.d || 12;
    c.box(sb, F, 0, 0.5, 0, w - 0.1, 0.5, d - 0.3, '#262a2e');
    c.box(sb, F, 0, 1.0, 0, w, 0.7, d, '#f4f4f1');
    c.box(sb, F, 0, 0.78, 0, w + 0.02, 0.3, d + 0.02, '#1d4f9c');
    c.box(sb, F, 0, 1.02, 0, w + 0.025, 0.07, d + 0.025, '#d3202f');
    c.box(sb, F, 0, 1.95, 0, w - 0.04, 1.05, d - 0.2, '#22303a');
    for (var z = -d / 2 + 1.2; z < d / 2 - 0.5; z += 1.6) c.box(sb, F, 0, 1.95, z, w + 0.01, 1.05, 0.1, '#f4f4f1');
    c.box(sb, F, 0, 2.6, 0, w, 0.28, d, '#f4f4f1');
    c.box(sb, F, 0, 2.78, -d / 4, 1.5, 0.22, 2.6, '#cfd2d4');
    c.box(sb, F, 0, 2.0, d / 2 + 0.01, w - 0.2, 1.3, 0.06, '#1c2831');
    c.box(sb, F, 0, 2.62, d / 2 + 0.03, w - 0.5, 0.34, 0.05, '#0c0c0c');
    if (hasText(c)) plate(c, 5, F, -(w - 0.6) / 2, 2.47, (w - 0.6) / 2, 2.77, d / 2 + 0.065, false);
    for (var s = -1; s <= 1; s += 2) {
      c.box(gb, F, s * (w / 2 - 0.3), 0.85, d / 2 + 0.02, 0.3, 0.2, 0.04, '#fff3cf');
      c.box(gb, F, s * (w / 2 - 0.3), 0.95, -d / 2 - 0.02, 0.25, 0.3, 0.04, '#ff3b30');
      c.rod(mb, F, [s * (w / 2), 2.4, d / 2 - 0.1], [s * (w / 2 + 0.3), 2.2, d / 2 + 0.2], 0.025, '#333');
    }
    c.box(sb, F, w / 2 + 0.01, 1.5, d / 2 - 2.6, 0.04, 1.8, 1.0, '#1c2d38');     // puerta
    [d / 2 - 2.4, -d / 2 + 2.6].forEach(function (zz) { c.rod(sb, F, [-w / 2 + 0.05, 0.5, zz], [w / 2 - 0.05, 0.5, zz], 0.5, '#1c1c1c', c.G.cyl16); });
  };

  // ------------------------------------------------------------------ Palacio Salvo
  W.landmarks['palacio-salvo'] = function (c, lm) {
    var F0 = c.frameAt(lm.x, lm.z, lm.rot || 0), s = c.b('landmark'), fb = c.b('facadeC'), g = c.b('glow'), m = c.b('metal'), box = c.box, cyl = c.cyl, rod = c.rod, G = c.G;
    var SAND = '#d8cfc0', STONE = '#e6e0d3', DARK = '#bdb3a0', VERD = '#6e9c8e';
    // cuerpo bajo 26 x 26 m: zócalo rústico y 10 pisos con balcones
    walls(s, F0, 13, 13, 0, 5.2, '#b9ae9a', 1, 1);
    walls(fb, F0, 13, 13, 5.2, 36, '#d8cfc0', 7.2, 6.8);
    s.floor(-13 + lm.x, -13 + lm.z, 13 + lm.x, 13 + lm.z, 36, '#8d857c');
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { box(s, F0, q[0] * 12.3, 20.6, q[1] * 12.3, 1.9, 31, 1.9, DARK); });
    box(s, F0, 0, 36.5, 0, 28.0, 1.4, 28.0, STONE); box(s, F0, 0, 37.5, 0, 26.6, 0.6, 26.6, '#d6c7a8');
    box(s, F0, 0, 18.2, 0, 26.8, 0.6, 26.8, STONE); box(s, F0, 0, 5.3, 0, 26.6, 0.5, 26.6, STONE);
    for (var side = 0; side < 4; side++) {                                   // balaustrada de la cornisa
      var Fb = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(side * PI / 2));
      for (var bx = -12.2; bx <= 12.3; bx += 1.22) box(s, Fb, bx, 38.4, 12.8, 0.36, 1.2, 0.36, STONE);
      box(s, Fb, 0, 39.1, 12.8, 26.2, 0.22, 0.5, STONE);
    }
    // frentes oeste (a la plaza) y sur (a 18 de Julio): arcadas con vidrieras encendidas, balcones, cartel
    [[-13, 0, -PI / 2], [0, -13, PI]].forEach(function (fc) {
      var F = c.frameAt(lm.x + fc[0], lm.z + fc[1], fc[2]);
      for (var i = -2; i <= 2; i++) {
        var x = i * 4.9;
        box(s, F, x, 2.0, 0.12, 2.7, 4.0, 0.3, '#251b12');
        box(g, F, x, 1.55, 0.3, 2.1, 2.3, 0.03, '#ffd9a0');                 // vidriera iluminada
        for (var sx = -1; sx <= 1; sx += 2) box(s, F, x + sx * 1.6, 2.5, 0.18, 0.5, 5.0, 0.4, STONE);
        box(s, F, x, 4.55, 0.18, 3.8, 0.5, 0.4, STONE);
      }
      [11, 19.2, 27.4].forEach(function (y) {
        box(s, F, 0, y, 0.55, 23.6, 0.26, 1.1, STONE);
        rod(m, F, [-11.8, y + 0.95, 1.07], [11.8, y + 0.95, 1.07], 0.04, '#2a2a2a');
        for (var px = -11.5; px <= 11.6; px += 2.3) rod(m, F, [px, y + 0.1, 1.07], [px, y + 0.95, 1.07], 0.025, '#2a2a2a');
      });
      plate(c, 7, F, -4.5, 6.0, 4.5, 7.2, 0.6, false);
    });
    // pabellones de las esquinas con techo verdoso
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) {
      box(s, F0, q[0] * 11.2, 40.3, q[1] * 11.2, 3.8, 5.2, 3.8, SAND);
      box(s, F0, q[0] * 11.2, 43.1, q[1] * 11.2, 4.4, 0.5, 4.4, STONE);
      s.addGeo(G.cone4, c.place(F0, q[0] * 11.2, 46.0, q[1] * 11.2, 5.4, 5.4, 5.4, PI / 4), VERD);
      rod(m, F0, [q[0] * 11.2, 48.5, q[1] * 11.2], [q[0] * 11.2, 50.0, q[1] * 11.2], 0.04, '#6c7275');
    });
    // torre: cuerpo medio 17,6 m
    walls(fb, F0, 8.8, 8.8, 37.8, 58, '#d6cdbd', 7.2, 6.8);
    s.floor(lm.x - 8.8, lm.z - 8.8, lm.x + 8.8, lm.z + 8.8, 58, '#8d857c');
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { box(s, F0, q[0] * 8.5, 48, q[1] * 8.5, 1.5, 20.2, 1.5, DARK); });
    box(s, F0, 0, 47.8, 0, 18.6, 0.5, 18.6, STONE); box(s, F0, 0, 58.3, 0, 19.4, 1.0, 19.4, STONE);
    for (var s2 = 0; s2 < 4; s2++) {
      var Fc = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(s2 * PI / 2));
      box(s, Fc, 0, 46, 8.9, 3.2, 2.2, 0.4, STONE); box(s, Fc, 0, 52.4, 8.95, 2.2, 3.0, 0.3, '#2a2018');
      for (var bx2 = -7.4; bx2 <= 7.5; bx2 += 1.85) box(s, Fc, bx2, 59.2, 8.4, 0.3, 1.0, 0.3, STONE);
    }
    // loggia con columnas (pérgola del piso 17)
    walls(s, F0, 4.9, 4.9, 59, 69.2, '#cdb48a', 1, 1);
    for (var s3 = 0; s3 < 4; s3++) {
      var Fl = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(s3 * PI / 2));
      for (var cx = -5.6; cx <= 5.7; cx += 2.24) { cyl(s, Fl, cx, 64.2, 6.2, 0.36, 10.4, '#efe6d2', G.cyl16); box(s, Fl, cx, 69.3, 6.2, 0.9, 0.3, 0.9, STONE); box(s, Fl, cx, 59.15, 6.2, 0.9, 0.3, 0.9, STONE); }
      box(s, Fl, 0, 64.2, 4.9, 5.0, 6.6, 0.1, '#251b12'); box(g, Fl, 0, 63.5, 4.96, 4.2, 3.4, 0.02, '#ffd9a0');
    }
    box(s, F0, 0, 69.7, 0, 14.6, 0.9, 14.6, STONE); box(s, F0, 0, 70.4, 0, 15.4, 0.4, 15.4, SAND);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) {
      cyl(s, F0, q[0] * 6.6, 72.4, q[1] * 6.6, 0.95, 3.8, SAND, G.cyl16);
      s.addGeo(G.cone4, c.place(F0, q[0] * 6.6, 75.5, q[1] * 6.6, 2.4, 2.8, 2.4, PI / 4), VERD);
    });
    // cuerpo alto 8,8 m
    walls(fb, F0, 4.4, 4.4, 70.6, 78, '#d9d0c1', 7.2, 6.8);
    s.floor(lm.x - 4.4, lm.z - 4.4, lm.x + 4.4, lm.z + 4.4, 78, '#8d857c');
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { box(s, F0, q[0] * 4.3, 74.3, q[1] * 4.3, 1.1, 7.6, 1.1, DARK); });
    box(s, F0, 0, 78.4, 0, 10.2, 0.9, 10.2, STONE);
    // linterna: tambor con columnas, cúpula, farol y aguja
    cyl(s, F0, 0, 82.2, 0, 3.0, 7.2, '#e0d8c8', G.cyl16);
    cyl(g, F0, 0, 82.2, 0, 2.7, 6.4, '#ffe3b0', G.cyl16);
    for (var k = 0; k < 12; k++) { var ak = k / 12 * PI * 2; cyl(s, F0, Math.cos(ak) * 3.25, 82.2, Math.sin(ak) * 3.25, 0.2, 7.2, '#efe6d2', G.cyl6); }
    cyl(s, F0, 0, 86.2, 0, 4.1, 0.9, STONE, G.cyl16); cyl(s, F0, 0, 78.8, 0, 3.7, 0.7, STONE, G.cyl16);
    s.addGeo(G.dome, c.place(F0, 0, 86.5, 0, 7.4, 6.2, 7.4), VERD);
    cyl(s, F0, 0, 92.9, 0, 1.0, 2.4, '#e0d8c8', G.cyl16);
    cyl(g, F0, 0, 93.1, 0, 1.08, 0.9, '#fff0c0', G.cyl16);
    s.addGeo(G.cone4, c.place(F0, 0, 95.6, 0, 2.2, 3.4, 2.2, PI / 4), VERD);
    rod(m, F0, [0, 97.0, 0], [0, 101.5, 0], 0.07, '#6c7275');
    g.phase = c.LIGHT.beacon; box(g, F0, 0, 101.6, 0, 0.4, 0.4, 0.4, '#ff4136'); g.phase = c.LIGHT.steady;
    var hp = lp(F0, 0, 93.2, 0); c.halo(hp[0], hp[1], hp[2], '#ffe1a0');
    var pp = lp(F0, -13.4, 3, 0); c.halo(pp[0], pp[1], pp[2], '#ffd9a0');
    c.hero = { x: 0, z: 0, h: 60 };   // la órbita del menú gira dentro de la plaza (rect 116x104) mirando al centro: se ven Artigas y el Salvo
  };

  // ------------------------------------------------------------------ Monumento a Artigas
  W.landmarks.artigas = function (c, lm) {
    var F0 = c.frameAt(lm.x, lm.z, lm.rot || 0), s = c.b('landmark'), m = c.b('metal'), g = c.b('glow'), box = c.box, G = c.G, rod = c.rod;
    var GR = '#6e6a62', GL = '#7d786f', BR = '#5a4a30', BRG = '#6f8a66';
    box(s, F0, 0, 0.25, 0, 9.4, 0.5, 9.4, GR); box(s, F0, 0, 0.75, 0, 8.6, 0.5, 8.6, GL); box(s, F0, 0, 1.25, 0, 7.8, 0.5, 7.8, GR);
    box(s, F0, 0, 5.6, 0, 5.6, 8.6, 5.6, GL);                                  // pedestal de granito
    box(s, F0, 0, 9.95, 0, 6.4, 0.7, 6.4, GR); box(s, F0, 0, 1.9, 0, 6.2, 0.8, 6.2, GR);
    for (var k = 0; k < 4; k++) {                                              // relieves de bronce en las cuatro caras
      var Fk = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(k * PI / 2));
      box(m, Fk, 0, 6.2, 2.85, 3.4, 3.8, 0.18, BR); box(s, Fk, 0, 6.2, 2.82, 3.8, 4.2, 0.1, GR);
      box(m, Fk, -1.0, 6.2, 2.96, 0.5, 2.6, 0.08, '#7a6440'); box(m, Fk, 0.4, 6.4, 2.96, 1.2, 1.6, 0.08, '#7a6440');
    }
    // mausoleo: puerta de bronce en la cara sur, con antorchas
    var Fs = c.frameAt(lm.x, lm.z, PI);
    box(s, Fs, 0, 2.6, 3.2, 2.9, 3.8, 0.6, '#8d887f'); box(m, Fs, 0, 2.2, 3.52, 2.0, 3.0, 0.12, '#3a2f1e'); box(g, Fs, 0, 2.2, 3.6, 1.2, 2.2, 0.02, '#ffcf80');
    for (var sx = -1; sx <= 1; sx += 2) { box(m, Fs, sx * 1.9, 1.6, 3.4, 0.14, 1.3, 0.14, '#2c2c2c'); box(g, Fs, sx * 1.9, 2.4, 3.4, 0.24, 0.3, 0.24, '#ffb040'); var tp = lp(Fs, sx * 1.9, 2.4, 3.5); c.halo(tp[0], tp[1], tp[2], '#ffb860'); }
    // escalinatas de granito hacia el mausoleo y guardia de honor (uniforme azul, sombrero negro)
    for (var gx = -1; gx <= 1; gx += 2) {
      for (var st = 0; st < 3; st++) box(s, Fs, gx * 2.5, 1.62 + st * 0.12, 3.3 + st * 0.0 + (2 - st) * 0.25, 1.6, 0.24, 0.5 + (2 - st) * 0.0, st % 2 ? GL : GR);
      box(m, Fs, gx * 0.95, 2.0, 3.6, 0.36, 1.0, 0.26, '#1d3a7a'); m.addGeo(G.sphere, c.place(Fs, gx * 0.95, 2.62, 3.6, 0.24, 0.26, 0.24), '#c28a64');
      box(m, Fs, gx * 0.95, 2.82, 3.6, 0.3, 0.14, 0.3, '#111111'); rod(m, Fs, [gx * 0.95 + 0.22, 1.6, 3.7], [gx * 0.95 + 0.22, 2.9, 3.7], 0.025, '#2a2a2a');
    }
    // estatua ecuestre de bronce: ancho (x), alto (y), caballo mirando a +Z local, girado al este
    var FS = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(PI / 2)), y0 = 10.3;
    function sp(x, y, z, w, h, d, color, rx, rz) { m.addGeo(G.sphere, c.place(FS, x, y, z, w, h, d, 0, rx || 0, rz || 0), color); }
    sp(0, y0 + 1.5, 0, 1.55, 1.7, 3.5, BR); sp(0, y0 + 1.75, 1.45, 1.4, 1.8, 1.7, BR); sp(0, y0 + 1.5, -1.2, 1.55, 1.8, 1.7, BR);
    rod(m, FS, [0, y0 + 2.2, 1.9], [0, y0 + 3.3, 2.5], 0.38, BR);
    sp(0, y0 + 3.5, 2.95, 0.55, 0.6, 1.25, BR, 0.5);
    for (var e = -1; e <= 1; e += 2) m.addGeo(G.cone4, c.place(FS, e * 0.18, y0 + 3.95, 2.55, 0.16, 0.34, 0.16), BR);
    [[-0.45, 1.5], [0.45, 1.5], [-0.45, -1.3], [0.45, -1.3]].forEach(function (lg, i) {
      var lift = i === 1 ? 0.5 : 0;
      rod(m, FS, [lg[0], y0 + 1.3, lg[1]], [lg[0], y0 + 0.1 + lift, lg[1] + (lift ? 0.5 : 0)], 0.13, BR);
    });
    rod(m, FS, [0, y0 + 1.9, -1.9], [0, y0 + 0.5, -2.6], 0.12, '#4b3d28');
    box(m, FS, 0, y0 + 3.0, -0.15, 0.55, 1.2, 0.5, BRG);                         // Artigas: torso con capa
    box(m, FS, 0, y0 + 3.05, -0.55, 0.9, 1.5, 0.1, BRG);
    sp(0, y0 + 4.0, -0.1, 0.32, 0.34, 0.32, '#6b5a3a');
    m.addGeo(G.sphere, c.place(FS, 0, y0 + 4.32, -0.1, 0.9, 0.22, 0.38), '#4b3d28');   // sombrero
    rod(m, FS, [0.28, y0 + 3.5, 0.1], [0.95, y0 + 3.6, 0.95], 0.09, BR);
    for (var lx = -1; lx <= 1; lx += 2) rod(m, FS, [lx * 0.3, y0 + 2.5, 0.0], [lx * 0.5, y0 + 1.6, 0.35], 0.12, BRG);
    var hp = lp(F0, 0, 12, 0); void hp;
  };

  // ------------------------------------------------------------------ Puerta de la Ciudadela
  W.landmarks.ciudadela = function (c, lm) {
    var F0 = c.frameAt(lm.x, lm.z, 0), s = c.b('landmark'), m = c.b('metal'), box = c.box, G = c.G, STONE = '#d1b78d', BAND = '#bfa273', LIGHT = '#e0cba2';
    // arco: forma en U extruida (u = z del mundo, v = y), 3,2 m de profundidad en x
    var sh = new T.Shape();
    sh.moveTo(-5.7, 0); sh.lineTo(-2.5, 0); sh.lineTo(-2.5, 4.6); sh.absarc(0, 4.6, 2.5, PI, 0, true); sh.lineTo(2.5, 0); sh.lineTo(5.7, 0); sh.lineTo(5.7, 8.2); sh.lineTo(-5.7, 8.2); sh.closePath();
    var geo = new T.ExtrudeGeometry(sh, { depth: 3.2, bevelEnabled: false, curveSegments: 14 }); geo.translate(0, 0, -1.6); c.track(geo);
    s.addGeo(geo, c.place(F0, 0, 0, 0, 1, 1, 1, PI / 2), STONE);
    // cornisa, frontón escalonado y escudo
    box(s, F0, 0, 8.4, 0, 3.9, 0.5, 12.1, LIGHT); box(s, F0, 0, 9.05, 0, 3.4, 0.8, 9.2, STONE); box(s, F0, 0, 9.75, 0, 3.0, 0.6, 5.2, LIGHT); box(s, F0, 0, 10.25, 0, 2.6, 0.5, 2.4, STONE);
    for (var sd = -1; sd <= 1; sd += 2) {
      m.addGeo(G.cyl16, c.place(F0, sd * 1.62, 7.75, 0, 1.2, 0.12, 1.2, 0, 0, PI / 2), '#8a6a3a');          // escudo en cada cara
      for (var p = -1; p <= 1; p += 2) {
        c.cyl(s, F0, sd * 1.75, 3.4, p * 4.2, 0.38, 6.2, LIGHT, G.cyl16);                                // columnas dóricas adosadas
        box(s, F0, sd * 1.75, 6.6, p * 4.2, 1.0, 0.4, 1.0, STONE); box(s, F0, sd * 1.75, 0.2, p * 4.2, 1.0, 0.4, 1.0, STONE);
      }
      box(s, F0, sd * 1.65, 4.6, 0, 0.2, 0.3, 5.6, BAND);                                                // imposta del arco
    }
    // alas bajas con remate de bolas de piedra
    [-1, 1].forEach(function (q) {
      box(s, F0, 0, 2.2, q * 8.8, 2.4, 4.4, 5.8, STONE); box(s, F0, 0, 4.7, q * 8.8, 2.9, 0.5, 6.2, LIGHT);
      for (var z = -2; z <= 2; z += 2) s.addGeo(G.sphere, c.place(F0, 0, 5.3, q * 8.8 + z, 0.7, 0.7, 0.7), BAND);
    });
    box(s, F0, 0, 4.1, 5.8, 3.2, 0.4, 0.6, BAND);
    plate(c, 9, new T.Matrix4().multiplyMatrices(F0, c.frameAt(-1.65, 0, -PI / 2)), -1.4, 7.45, 1.4, 8.15, 0, false);
    plate(c, 9, new T.Matrix4().multiplyMatrices(F0, c.frameAt(1.65, 0, PI / 2)), -1.4, 7.45, 1.4, 8.15, 0, false);
  };

  // ------------------------------------------------------------------ Torre Ejecutiva (vidrio)
  W.landmarks['torre-ejecutiva'] = function (c, lm) {
    var F0 = c.frameAt(lm.x, lm.z, lm.rot || 0), s = c.b('landmark'), fm = c.b('facadeM'), g = c.b('glow'), m = c.b('metal'), box = c.box, rod = c.rod;
    walls(s, F0, 11, 6.5, 0, 9, '#b9b4a8', 1, 1); s.floor(lm.x - 11, lm.z - 6.5, lm.x + 11, lm.z + 6.5, 9, '#7d8a93');
    box(s, F0, 0, 9.3, 0, 22.6, 0.6, 13.6, '#d9dcdc'); box(s, F0, 0, 0.5, 0, 22.4, 1.0, 13.4, '#5f6a72');
    walls(s, F0, 9.4, 5.2, 9.6, 66, '#c9c4b8', 1, 1); s.floor(lm.x - 9.4, lm.z - 5.2, lm.x + 9.4, lm.z + 5.2, 66, '#8a8d90');
    for (var wy = 12.6; wy < 65; wy += 3.6) {                                   // sede oficial: hormigón con cintas de ventanas
      box(s, F0, 0, wy, 5.22, 17.4, 1.5, 0.08, '#35444f'); box(s, F0, 0, wy, -5.22, 17.4, 1.5, 0.08, '#35444f');
      box(s, F0, 9.42, wy, 0, 0.08, 1.5, 9.6, '#35444f'); box(s, F0, -9.42, wy, 0, 0.08, 1.5, 9.6, '#35444f');
    }
    box(s, F0, 0, 66.5, 0, 20.2, 1.2, 11.8, '#d3d7d8');
    walls(s, F0, 6.8, 3.6, 67.2, 73, '#c0bbaf', 1, 1); box(s, F0, 0, 73.4, 0, 14.6, 0.8, 8.4, '#d3d7d8');
    box(s, F0, 2, 75.4, 0, 5, 3.4, 4.4, '#b7b9b8');
    box(g, F0, 0, 4.2, 6.7, 14, 3.4, 0.03, '#d8f0ff');                                                    // hall iluminado
    for (var i = 0; i < 2; i++) { var q = i ? 1 : -1; box(s, F0, q * 4, 5.0, 7.0, 0.8, 5, 1.0, '#cfd3d4'); }  // pilotis de entrada
    rod(m, F0, [-3, 76, 0], [-3, 90, 0], 0.1, '#9aa3a8'); rod(m, F0, [2, 77, 0], [2, 83, 0], 0.08, '#9aa3a8');
    g.phase = c.LIGHT.beacon; box(g, F0, -3, 90.1, 0, 0.35, 0.35, 0.35, '#ff3b30'); g.phase = c.LIGHT.steady;
    var Fp = c.frameAt(lm.x + 11.05, lm.z, PI / 2);
    plate(c, 8, Fp, -4.5, 6.0, 4.5, 7.2, 0.02, false);
  };

  // ------------------------------------------------------------------ extras: carteles, banderas, murales, río
  function flagTex(c) {
    return c.canvasTex(256, 171, function (g, w, h) {
      var bh = h / 9, i;
      for (i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#2b5fb0' : '#f7f7f2'; g.fillRect(0, i * bh, w, bh + 0.6); }
      var cs = bh * 4; g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, cs, cs);
      var cx = cs / 2, cy = cs / 2;
      g.fillStyle = '#f6c01e'; g.strokeStyle = '#f6c01e'; g.lineWidth = 1.6;
      for (i = 0; i < 16; i++) {
        var a = i / 16 * Math.PI * 2; g.beginPath(); g.moveTo(cx + Math.cos(a - 0.1) * cs * 0.2, cy + Math.sin(a - 0.1) * cs * 0.2);
        g.lineTo(cx + Math.cos(a) * cs * (i % 2 ? 0.42 : 0.47), cy + Math.sin(a) * cs * (i % 2 ? 0.42 : 0.47)); g.lineTo(cx + Math.cos(a + 0.1) * cs * 0.2, cy + Math.sin(a + 0.1) * cs * 0.2); g.fill();
      }
      g.beginPath(); g.arc(cx, cy, cs * 0.22, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#d98d12'; g.beginPath(); g.arc(cx - cs * 0.05, cy - cs * 0.03, cs * 0.03, 0, Math.PI * 2); g.arc(cx + cs * 0.06, cy - cs * 0.03, cs * 0.03, 0, Math.PI * 2); g.fill();
    }, { text: true });
  }
  // mural de candombe (arte original): tambores chico, repique y piano, tamborileros y sol
  function muralTex(c, variant) {
    return c.canvasTex(1024, 512, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, variant ? '#1d3b7a' : '#f2a03c'); gr.addColorStop(0.55, variant ? '#d3578a' : '#e0524a'); gr.addColorStop(1, variant ? '#f2a03c' : '#6a2a6e');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,236,170,.9)'; g.beginPath(); g.arc(w * 0.5, h * 0.7, 190, 0, Math.PI * 2); g.fill();      // sol grande
      for (var r = 0; r < 14; r++) { g.save(); g.translate(w * 0.5, h * 0.7); g.rotate(r / 14 * Math.PI * 2); g.fillStyle = 'rgba(255,236,170,.55)'; g.fillRect(190, -7, 90, 14); g.restore(); }
      for (var i = 0; i < 18; i++) { g.fillStyle = i % 2 ? '#14213d' : '#f7f7f2'; g.fillRect(i * 57, h - 28, 57, 28); }   // cenefa
      function drum(x, y, rw, rh, body, band) {
        g.fillStyle = body; g.beginPath(); g.moveTo(x - rw, y - rh); g.quadraticCurveTo(x - rw * 1.25, y, x - rw, y + rh); g.lineTo(x + rw, y + rh); g.quadraticCurveTo(x + rw * 1.25, y, x + rw, y - rh); g.closePath(); g.fill();
        g.fillStyle = band; g.beginPath(); g.ellipse(x, y - rh, rw, rw * 0.28, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#f4ead0'; g.beginPath(); g.ellipse(x, y - rh, rw * 0.85, rw * 0.2, 0, 0, Math.PI * 2); g.fill();
        g.strokeStyle = '#f4ead0'; g.lineWidth = 4;
        for (var k = -3; k <= 3; k++) { g.beginPath(); g.moveTo(x + k * rw * 0.3, y - rh + 8); g.lineTo(x + (k + 1) * rw * 0.3, y + rh - 4); g.stroke(); }
      }
      var specs = [[190, 330, 70, 100, '#1d4f9c', '#d3202f'], [350, 320, 62, 112, '#d3202f', '#f6c01e'], [670, 320, 62, 112, '#f6c01e', '#1d4f9c'], [840, 330, 70, 100, '#2f8f4a', '#d3202f']];
      specs.forEach(function (sp) {
        g.fillStyle = '#1a1230'; g.beginPath(); g.arc(sp[0], sp[1] - sp[3] - 62, 32, 0, Math.PI * 2); g.fill();        // cabeza
        g.fillStyle = sp[5]; g.fillRect(sp[0] - 34, sp[1] - sp[3] - 92, 68, 16);                                         // pañuelo
        g.fillStyle = '#f7f7f2'; g.fillRect(sp[0] - 46, sp[1] - sp[3] - 32, 92, 76);                                   // remera
        g.fillStyle = '#1a1230'; g.fillRect(sp[0] - 80, sp[1] - sp[3] - 24, 40, 14); g.fillRect(sp[0] + 40, sp[1] - sp[3] - 24, 40, 14);   // brazos
        drum(sp[0], sp[1], sp[2], sp[3], sp[4], sp[5]);
      });
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '92px ' + c.FONT; g.shadowColor = 'rgba(20,10,40,.8)'; g.shadowBlur = 8;
      g.fillText('SUENA EL TAMBOR', w / 2, 92, 940); g.shadowBlur = 0;
      g.font = 'bold 30px Arial, sans-serif'; g.fillStyle = '#fbe9b0'; g.fillText('CANDOMBE · BARRIO SUR · PALERMO', w / 2, 140, 800);
    }, { text: true });
  }
  function waterTex(c) {
    return c.canvasTex(256, 256, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#4b8fbf'); gr.addColorStop(1, '#3c7fb1'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      var r = c.rng(5);
      for (var i = 0; i < 160; i++) {
        var x = r() * w, y = r() * h, l = 10 + r() * 26; g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,.17)' : 'rgba(20,60,110,.18)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 2, x + l, y); g.stroke(); g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w + l / 2, y - 2, x - w + l, y); g.stroke();
      }
    }, { text: false });
  }
  var T_RGB = function (hex) { return new T.Color(hex); };
  void T_RGB;

  W.landmarks['mvd-extras'] = function (c, lm) {
    var sb = c.b('solid'), mb = c.b('metal'), fb = c.b('flat'), M = mk(c), rnd = c.rng(hashStr('mvd-extras')), R = c.rod, box = c.box, cyl = c.cyl, G = c.G;
    var level = c.level;
    // --- postes con placas de calle (los postes son colliders del nivel)
    var poles = [
      [60, 12.3, [0, 2]], [-57.4, -6.6, [1, 2]], [8.4, 52.8, [3, 2]], [-28, -52.8, [4, 2]], [0, -111.5, [4, 10]], [14.5, 20, [2, 10]],
    ];
    poles.forEach(function (p) {
      R(mb, null, [p[0], 0, p[1]], [p[0], 3.4, p[1]], 0.05, '#2b2e30'); cyl(mb, null, p[0], 0.03, p[1], 0.14, 0.06, '#2b2e30', G.cyl16);
      p[2].forEach(function (cell, i) {
        var F = c.frameAt(p[0], p[1], i ? PI / 2 : 0), y = 3.12 - i * 0.42;
        box(mb, F, 0, y + 0.16, 0, 1.28, 0.34, 0.03, '#0b0b0b');
        plate(c, cell, F, -0.6, y + 0.0, 0.6, y + 0.32, 0.02, true);
      });
    });
    // --- banderas de Uruguay en mástiles que salen de las fachadas (una malla con onda animada)
    // [x, z, normal x, normal z]: pared de donde sale el mástil y hacia dónde apunta (plaza / calle)
    var wallFlags = [];   // sin banderas fijas en los edificios (pedido de relevamiento)
    var flags = [];
    wallFlags.forEach(function (w, i) {
      var nx = w[2], nz = w[3], y = 7.5 + (i % 3) * 0.6, W0 = [w[0] + nx * 0.1, y, w[1] + nz * 0.1], W1 = [W0[0] + nx * 2.7, y + 0.9, W0[2] + nz * 2.7];
      R(mb, null, W0, W1, 0.04, '#d8dadb');
      flags.push({ a: W0, b: W1, nx: nx, nz: nz, ph: i * 1.3 });
    });
    var fbld = new c.Builder(), NU = 6, FH = 1.25, fdata = [];
    flags.forEach(function (f) {
      var tx = -f.nz, tz = f.nx, base = fbld.n;                                  // tangente horizontal perpendicular al mástil
      void tx; void tz;
      for (var side = 0; side < 2; side++) for (var v = 0; v < 2; v++) for (var u = 0; u <= NU; u++) {
        var t = (u / NU) * 0.92 + 0.04, px = f.a[0] + (f.b[0] - f.a[0]) * t, py = f.a[1] + (f.b[1] - f.a[1]) * t - v * FH * (side ? 1 : 1) - 0.04, pz = f.a[2] + (f.b[2] - f.a[2]) * t;
        fbld.pos.push(px, py, pz); fbld.nor.push(0, 1, 0); fbld.uv.push(side ? 1 - u / NU : u / NU, 1 - v); fbld.col.push(1, 1, 1); fbld.ph.push(-1);
        fdata.push(px, py, pz, u / NU, f.nz, f.nx, f.ph);
      }
      fbld.n += 2 * 2 * (NU + 1);
      for (var sd = 0; sd < 2; sd++) {
        var b0 = base + sd * 2 * (NU + 1);
        for (var u2 = 0; u2 < NU; u2++) { var i0 = b0 + u2, i1 = i0 + NU + 1; if (sd) fbld.idx.push(i0, i0 + 1, i1, i0 + 1, i1 + 1, i1); else fbld.idx.push(i0, i1, i0 + 1, i0 + 1, i1, i1 + 1); }
      }
    });
    if (flags.length && hasText(c)) {
      var ftex = flagTex(c), fmat = c.track(new T.MeshLambertMaterial({ map: ftex })), fmesh = fbld.build(fmat, { cast: false, receive: false });
      if (fmesh) {
        c.track(fmesh.geometry); fmesh.frustumCulled = false; fmesh.matrixAutoUpdate = true; c.add(fmesh);
        var pa = fmesh.geometry.attributes.position, arr = pa.array, base0 = new Float32Array(arr);
        pa.setUsage(T.DynamicDrawUsage);
        c.onUpdate(function (dt, t) {
          t = t || 0;
          for (var i = 0, n = fdata.length / 7; i < n; i++) {
            var u = fdata[i * 7 + 3], nz = fdata[i * 7 + 4], nx = fdata[i * 7 + 5], ph = fdata[i * 7 + 6], wv = Math.sin(t * 3.2 + u * 5 + ph) * 0.16 * u, wy = Math.cos(t * 2.4 + u * 4 + ph) * 0.05 * u;
            arr[i * 3] = base0[i * 3] + nz * wv; arr[i * 3 + 1] = base0[i * 3 + 1] + wy; arr[i * 3 + 2] = base0[i * 3 + 2] - nx * wv;
          }
          pa.needsUpdate = true;
        });
      }
    }
    // --- murales de candombe (obra original) sobre las fachadas altas
    if (hasText(c)) [[93, -12.1, 0, 0], [-72, -5.1, 0, 1]].forEach(function (mp) {
      var mat = c.track(new T.MeshBasicMaterial({ map: muralTex(c, mp[3]), toneMapped: false })), geo = c.track(new T.PlaneGeometry(16, 8));
      var mesh = new T.Mesh(geo, mat); mesh.position.set(mp[0], 8.6, mp[1]); mesh.rotation.y = mp[2]; c.add(mesh);
      c.box(c.b('metal'), c.frameAt(mp[0], mp[1], mp[2]), 0, 8.6, -0.04, 16.5, 8.5, 0.08, '#2a2a2a');
    });
    // --- canteros floridos en los cuatro jardines de la plaza
    var flor = ['#d3202f', '#f2c230', '#f4f1ea', '#e07cb0', '#9b6bd6'];
    [[26, 26], [-26, 26], [26, -26], [-26, -26]].forEach(function (q) {
      for (var i = 0; i < 22; i++) fb.addGeo(G.ico0, c.place(null, q[0] + (rnd() - 0.5) * 8.6, 0.12, q[1] + (rnd() - 0.5) * 8.6, 0.3, 0.22, 0.3, rnd() * 6), c.pick(rnd, flor));
      for (var h = -4.9; h <= 4.95; h += 0.7) for (var e = 0; e < 4; e++) {
        var hx = e < 2 ? q[0] + (e ? 4.9 : -4.9) : q[0] + h, hz = e < 2 ? q[1] + h : q[1] + (e === 2 ? 4.9 : -4.9);
        fb.addGeo(G.ico0, c.place(null, hx, 0.22, hz, 0.8, 0.5, 0.8, rnd() * 6), '#3f7a3a');
      }
    });
    // --- Rambla: barandita, farolitos y el río con barcos lejanos
    var lampSolid = [];
    for (var x = -68; x <= 68; x += 4) { R(mb, null, [x, 1.3, -130.3], [x, 2.1, -130.3], 0.03, '#2b2e30'); }
    R(mb, null, [-69, 2.1, -130.3], [69, 2.1, -130.3], 0.035, '#2b2e30');
    void lampSolid;
    var wtex = waterTex(c); wtex.wrapS = wtex.wrapT = T.RepeatWrapping; wtex.repeat.set(70, 24);
    var wmat = c.track(new T.MeshLambertMaterial({ map: wtex, color: '#cfe4f4', emissive: '#16405f', emissiveIntensity: 0.55 }));
    var wmesh = new T.Mesh(c.track(new T.PlaneGeometry(900, 300)), wmat); wmesh.rotation.x = -PI / 2; wmesh.position.set(0, 0.06, -288); wmesh.receiveShadow = false; c.add(wmesh);
    c.onUpdate(function (dt) { wtex.offset.x += (dt || 0) * 0.012; wtex.offset.y += (dt || 0) * 0.02; });
    [[70, -330, 150, 1], [-170, -410, 110, -1]].forEach(function (sh) {
      var F = c.frameAt(sh[0], sh[1], sh[3] > 0 ? PI / 2 : -PI / 2), L = sh[2], hh = c.col('#2a3640');
      box(sb, F, 0, 5, 0, 22, 10, L, hh); box(sb, F, 0, 11, L * 0.3, 20, 14, L * 0.2, '#e8e4dc');
      for (var i = 0; i < 9; i++) box(sb, F, ((i % 3) - 1) * 6.6, 11.6 + Math.floor(i / 3) * 2.2, -L * 0.12 + (i % 3) * 0, 6, 2.2, L * 0.4, ['#d3202f', '#1d4f9c', '#f2c230', '#2f8f4a', '#e8e4dc'][i % 5]);
    });
    if (M.sgUsed && hasText(c)) {                                                // el atlas de carteles se cierra al final
      var amat = c.track(new T.MeshBasicMaterial({ map: atlasTex(c), toneMapped: false, transparent: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      var amesh = M.sg.build(amat, { cast: false, receive: false });
      if (amesh) { c.track(amesh.geometry); c.add(amesh); }
    }
  };

  // ------------------------------------------------------------------ vidrieras Vans y avisos por id de nivel
  W.shopsCfg = W.shopsCfg || {};
  W.shopsCfg[ID] = { flagship: { x: 9, z: 76 }, cycle: ['vans', 'cafe', 'skate', 'farmacia', 'libreria', 'kiosco', 'vans', 'skate'] };
  W.promoSpots = W.promoSpots || {};
  W.promoSpots[ID] = {
    posters: [{ x: 9, z: 100, rot: -PI / 2, y: 7.5 }, { x: -9, z: 66, rot: PI / 2, y: 7.5 }, { x: -58, z: -62, rot: PI / 2, y: 7.5 }, { x: 22, z: -84, rot: -PI / 2, y: 7.5 }],
    store: { x: 106, z: 13, rot: PI, w: 12 },
  };
  W.aFrameSpots = W.aFrameSpots || {};
  if (!W.aFrameSpots[ID]) W.aFrameSpots[ID] = [];
})();
