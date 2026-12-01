// Vans Spot · Rosario (Monumento a la Bandera y costanera del Paraná) — hitos, fachadas, árboles y modelos propios.
// Se registra sobre VS_World (js/render/world.js) sin tocarlo:
//   landmarks 'monumento-bandera', 'ros-costanera' · facades 'ros-belle', 'ros-torre', 'ros-muro'
//   trees 'ceibo' (jacarandá, palo borracho y lapacho ya existen) · streetMix / birds / photoGroundCfg / curbCfg / shopsCfg / promoSpots de 'rosario'
// Cargar DESPUÉS de js/render/world.js. Todo procedural, geometría fusionada.
(function () {
  'use strict';
  var W = window.VS_World, T = window.THREE;
  if (!W || !T) return;
  var ID = 'rosario', PI = Math.PI;

  // ------------------------------------------------------------------ utilidades
  var _v = new T.Vector3();
  function lp(F, x, y, z) { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; }
  function mk(c) { return c.__ros || (c.__ros = { sg: new c.Builder(), sgUsed: false }); }
  function hasText(c) { return typeof c.canvasTex === 'function' && c.b('signs') !== c.b('solid'); }   // false dentro del "shim" del tráfico
  function fq(b, F, x0, y0, x1, y1, z, color, uvs) { b.quad(lp(F, x0, y0, z), lp(F, x1, y0, z), lp(F, x1, y1, z), lp(F, x0, y1, z), color, uvs); }
  function rectW(b, r, y0, y1, color, tw, th) {   // 4 paredes de un rectángulo con normales hacia afuera
    b.wall(r.x2, r.z1, r.x1, r.z1, y0, y1, color, tw, th); b.wall(r.x1, r.z2, r.x2, r.z2, y0, y1, color, tw, th);
    b.wall(r.x2, r.z2, r.x2, r.z1, y0, y1, color, tw, th); b.wall(r.x1, r.z1, r.x1, r.z2, y0, y1, color, tw, th);
  }

  // ------------------------------------------------------------------ atlas de carteles propios (1 draw call)
  var CELLS = [
    ['AV. BELGRANO', '#1d4f9c', '#ffffff', ''], ['PASAJE JURAMENTO', '#1d4f9c', '#ffffff', 'PEATONAL'],
    ['PARQUE A LA BANDERA', '#1d4f9c', '#ffffff', ''], ['COSTANERA', '#1d4f9c', '#ffffff', 'RÍO PARANÁ'],
    ['MONUMENTO NACIONAL A LA BANDERA', '#2b2a27', '#e4d6ae', 'ROSARIO'], ['¡DALE QUE PODÉS!', '#d3202f', '#ffffff', 'VANS · ROSARIO'],
  ];
  function atlasTex(c) {
    return c.canvasTex(1024, 1024, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      CELLS.forEach(function (cl, i) {
        var x = (i % 2) * 512, y = Math.floor(i / 2) * 128;
        g.fillStyle = cl[1]; g.fillRect(x + 2, y + 2, 508, 124);
        g.strokeStyle = cl[2]; g.lineWidth = 5; g.strokeRect(x + 10, y + 10, 492, 108);
        g.fillStyle = cl[2]; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = (cl[3] ? '56px ' : '70px ') + c.FONT; g.fillText(cl[0], x + 256, y + (cl[3] ? 50 : 66), 470);
        if (cl[3]) { g.font = 'bold 28px Arial, sans-serif'; g.fillText(cl[3], x + 256, y + 98, 460); }
      });
    }, { text: true });
  }
  function cellUV(i) { var u0 = (i % 2) * 0.5, u1 = u0 + 0.5, row = Math.floor(i / 2), v1 = 1 - row / 8, v0 = 1 - (row + 1) / 8; return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; }
  function plate(c, cell, F, x0, y0, x1, y1, z, both) {
    if (!hasText(c)) return;
    var m = mk(c), uv = cellUV(cell); m.sgUsed = true;
    fq(m.sg, F, x0, y0, x1, y1, z, '#ffffff', uv);
    if (both) fq(m.sg, new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(PI)), -x1, y0, -x0, y1, z, '#ffffff', uv);
  }

  // ------------------------------------------------------------------ fachadas
  var PAL_B = ['#eadfc8', '#e0c9a6', '#e9cdb8', '#d9ddce', '#d0d9d3', '#ebd3a8', '#e6d0c2', '#dcbd9e', '#efe6d2', '#d5cdb8'];   // casco de principios del siglo XX
  var PAL_T = ['#d9d4c6', '#c8cfd4', '#e6dccb', '#bfc9c9', '#d3c8b8', '#cdd2cf'];
  W.facades['ros-belle'] = function (c, lot, fr, opts) {
    var o = Object.assign({ palette: PAL_B }, opts || {});
    if (!o.far) { o.noDome = lot.rnd() < 0.55; o.noMansard = lot.rnd() < 0.4; }
    return W.facades.classic(c, lot, fr, o);
  };
  // torre de departamentos: cuerpo con ventanas, losas de balcón con baranda de vidrio y coronamiento
  W.facades['ros-torre'] = function (c, lot, fr, opts) {
    opts = opts || {};
    if (opts.far || !fr) return W.facades.modern(c, lot, fr, opts);
    var rnd = lot.rnd, H = lot.h, sb = c.b('solid'), fb = c.b('facadeM'), g0 = 4.4, tone = c.jitter(c.pick(rnd, PAL_T), rnd, 0.02, 0.06, 0.05);
    var base = new T.Color('#57534f'), slab = new T.Color(tone).lerp(new T.Color('#ffffff'), 0.5);
    rectW(sb, lot, 0, g0, base, 1, 1);
    rectW(fb, lot, g0, H, tone, 6.4, 7.2);
    var w = lot.x2 - lot.x1, d = lot.z2 - lot.z1, cx = (lot.x1 + lot.x2) / 2, cz = (lot.z1 + lot.z2) / 2;
    sb.floor(lot.x1, lot.z1, lot.x2, lot.z2, H, '#8a8d90');
    c.box(sb, null, cx, g0 + 0.1, cz, w + 0.3, 0.3, d + 0.3, slab);
    c.box(sb, null, cx, H + 0.35, cz, w + 0.3, 0.7, d + 0.3, slab);
    if (lot.onPlay) {
      for (var y = g0 + 3.2; y < H - 3; y += 3.2) {
        c.box(sb, fr.F, 0, y, 0.55, fr.L - 1.0, 0.16, 1.1, slab);
        c.box(c.b('glass'), fr.F, 0, y + 0.55, 1.05, fr.L - 1.1, 0.95, 0.04, '#9cc2cc');
      }
      c.box(sb, fr.F, 0, 3.9, 1.2, fr.L * 0.7, 0.22, 2.4, '#cfd2d1');     // marquesina de acceso
    }
    if (H > 40) { c.box(sb, null, cx, H + 2.0, cz, w * 0.6, 2.6, d * 0.6, slab); if (rnd() < 0.7) c.box(sb, null, cx + 1, H + 4.4, cz, w * 0.3, 2.2, d * 0.3, '#b7b9b8'); }
    if (rnd() < 0.5) { c.rod(c.b('metal'), null, [cx, H + 0.7, cz], [cx, H + 9, cz], 0.1, '#9aa3a8'); c.box(c.b('glow'), null, cx, H + 9.1, cz, 0.35, 0.35, 0.35, '#ff3b30'); }
    return tone;
  };
  W.facades['ros-muro'] = function () { /* el río: no se dibuja nada */ };
  // el relleno lejano no debe levantar edificios sobre el río (al este de la costanera)
  ['classic', 'modern'].forEach(function (k) {
    var orig = W.facades[k];
    if (!orig || orig.__ros) return;
    var f = function (c, lot, fr, opts) {
      if (opts && opts.far && c && c.level && c.level.id === ID && (lot.x1 + lot.x2) / 2 > 86) return;
      return orig.apply(this, arguments);
    };
    f.__ros = true; W.facades[k] = f;
  });

  // ------------------------------------------------------------------ árboles nativos y ajustes por nivel
  W.trees.ceibo = { trunk: '#6b5446', canopy: ['#5f8f3e', '#d63a2c', '#4f7d35', '#e0503a', '#6a9a45'], height: 3.9, spread: 2.5 };   // flor roja
  W.streetMix = W.streetMix || {};
  W.streetMix[ID] = ['jacaranda', 'palo-borracho', 'ceibo', 'lapacho', 'jacaranda'];
  W.birds = W.birds || {};
  W.birds[ID] = { pigeons: 20, gulls: 8, r0: 7, dr: 4, at: { x: 12, z: 46 } };
  W.photoGroundCfg = W.photoGroundCfg || {};
  W.photoGroundCfg[ID] = {   // asfalto gris, veredas de baldosa, adoquín cálido en la costanera y la plaza
    asphalt: { f: 'asfalto', m: 3.2, color: '#c8c5c1', k: 2.17, n: 0.6 }, base: { f: 'asfalto', m: 4.5, color: '#c1beba', k: 1.98, n: 0.5 },
    sidewalk: { f: 'vereda', m: 3, color: '#e2dccf', k: 2.13, n: 0.6 }, plaza: { f: 'plaza', m: 3.4, color: '#d6c9b3', k: 2.07, n: 0.65 }, grass: { f: 'pasto', m: 3, color: '#c9df96', k: 1.7, n: 0.6 },
  };
  W.curbCfg = W.curbCfg || {};
  W.curbCfg[ID] = { c: ['#b9b4a8', '#aca79b'], gutter: '#34332f', w: 0.3 };
  W.shopsCfg = W.shopsCfg || {};
  W.shopsCfg[ID] = { flagship: { x: -50, z: -35 }, cycle: ['vans', 'cafe', 'skate', 'farmacia', 'libreria', 'kiosco', 'vans', 'skate'] };
  W.promoSpots = W.promoSpots || {};
  W.promoSpots[ID] = {
    posters: [{ x: -50, z: 20, rot: PI / 2, y: 7.5 }, { x: -31.4, z: -100, rot: -PI / 2, y: 7.5 }, { x: -10, z: 84.9, rot: PI, y: 7.5 }, { x: 25, z: -84.9, rot: 0, y: 7.5 }],
    store: { x: -50, z: 34, rot: PI / 2, w: 12 },
  };
  W.aFrameSpots = W.aFrameSpots || {};
  if (!W.aFrameSpots[ID]) W.aFrameSpots[ID] = [];

  // ------------------------------------------------------------------ Monumento Nacional a la Bandera
  // Terraza del propileo (x -1,4..28) con columnata, llama eterna en caldero de bronce verde, escalinata, estanque con esculturas blancas
  // y la torre de travertino sobre la proa que mira al río (x 22..40). Mira al este.
  W.landmarks['monumento-bandera'] = function (c, lm) {
    var s = c.b('landmark'), g = c.b('glow'), m = c.b('metal'), box = c.box, cyl = c.cyl, rod = c.rod, G = c.G, i, k;
    var TRAV = '#d8ceb6', TRAV2 = '#e6ddc8', TRAV3 = '#c7bba0', GREEN = '#2e6b5c', MARBLE = '#f3efe6';
    // --- terraza y escalinata central (los cuatro escalones; los de las alas son los 'ledge' del nivel)
    box(s, null, 13.3, 0.6, 0, 29.4, 1.2, 57, TRAV3);
    box(s, null, 13.3, 1.25, 0, 29.4, 0.1, 57, TRAV2);
    for (i = 0; i < 4; i++) { var hh = 0.3 * (i + 1); box(s, null, -7 + i * 1.6, hh / 2, 0, 1.6, hh, 30, i % 2 ? TRAV2 : TRAV); }
    // --- estanque: borde de travertino, agua oscura y reflejos de la columnata y de la torre
    box(s, null, -16.5, 0.25, 12.25, 12, 0.5, 0.5, TRAV2); box(s, null, -16.5, 0.25, -12.25, 12, 0.5, 0.5, TRAV2);
    box(s, null, -22.25, 0.25, 0, 0.5, 0.5, 24.5, TRAV2); box(s, null, -10.75, 0.25, 0, 0.5, 0.5, 24.5, TRAV2);
    s.floor(-22, -12, -11, 12, 0.38, '#35565e');
    for (k = -9; k <= 9; k += 3) s.floor(-21.4, k - 0.35, -11.6, k + 0.35, 0.39, '#5d7f84');
    s.floor(-21.4, -1.3, -11.6, 1.3, 0.395, '#86a1a2');
    // --- esculturas blancas sobre plintos (cuatro grupos junto al estanque)
    [[-24.6, 13.4, 0], [-24.6, 5, 1], [-24.6, -5, 2], [-24.6, -13.4, 3]].forEach(function (p) {
      box(s, null, p[0], 0.35, p[1], 1.3, 0.7, 1.3, TRAV); box(s, null, p[0], 0.9, p[1], 1.0, 0.4, 1.0, TRAV2);
      s.addGeo(G.sphere, c.place(null, p[0], 2.0, p[1], 0.62, 1.7, 0.5), MARBLE);                     // cuerpo con túnica
      s.addGeo(G.sphere, c.place(null, p[0], 3.05, p[1], 0.34, 0.38, 0.34), MARBLE);                  // cabeza
      s.addGeo(G.cone4, c.place(null, p[0], 1.45, p[1], 0.95, 1.2, 0.95, PI / 4), MARBLE);            // pliegues
      var up = p[2] % 2 ? 0.55 : 0.2;
      rod(s, null, [p[0] - 0.3, 2.5, p[1]], [p[0] - 0.62, 2.5 + 0.55 * (1 + up), p[1] + 0.1], 0.07, MARBLE);
      rod(s, null, [p[0] + 0.3, 2.5, p[1]], [p[0] + 0.7, 2.7 + 0.4 * (p[2] < 2 ? 1 : 0), p[1] - 0.15], 0.07, MARBLE);
    });
    // --- propileo: techo, cornisa y dos hileras de columnas cuadradas esbeltas
    box(s, null, 8.5, 12.25, 0, 17, 1.5, 56, TRAV2); box(s, null, 8.5, 13.15, 0, 17.6, 0.3, 56.6, TRAV3);
    box(s, null, 8.5, 11.4, 0, 16, 0.25, 55, TRAV3);
    for (k = -26; k <= 26; k += 4) [1.6, 15.4].forEach(function (cx) {
      box(s, null, cx, 6.35, k, 1.0, 10.3, 1.0, TRAV); box(s, null, cx, 11.6, k, 1.35, 0.3, 1.35, TRAV3); box(s, null, cx, 1.45, k, 1.3, 0.3, 1.3, TRAV3);
    });
    plate(c, 4, c.frameAt(0, 0, -PI / 2), -9, 11.7, 9, 12.75, 0.03, false);
    // --- caldero de bronce verde con la llama eterna, frente a la torre
    box(s, null, 19.5, 1.7, 0, 2.6, 1.0, 2.6, TRAV); box(s, null, 19.5, 2.25, 0, 2.2, 0.1, 2.2, TRAV2);
    cyl(m, null, 19.5, 2.65, 0, 0.8, 0.7, GREEN, G.cyl16); cyl(m, null, 19.5, 3.2, 0, 1.55, 0.5, GREEN, G.cyl16);
    cyl(m, null, 19.5, 3.52, 0, 1.75, 0.14, '#1f4d42', G.cyl16); cyl(s, null, 19.5, 3.5, 0, 1.45, 0.05, '#12110f', G.cyl16);
    g.phase = c.LIGHT.neon;
    g.addGeo(G.cone4, c.place(null, 19.5, 4.85, 0, 1.7, 2.7, 1.7, PI / 4), '#ff8a1c');
    g.addGeo(G.cone4, c.place(null, 19.3, 4.45, 0.2, 1.15, 2.0, 1.15, PI / 7), '#ffcf3a');
    g.addGeo(G.cone4, c.place(null, 19.8, 4.2, -0.3, 0.8, 1.5, 0.8, PI / 3), '#ff6a10');
    g.addGeo(G.cone4, c.place(null, 19.5, 4.4, 0, 0.7, 1.4, 0.7, 0), '#fff1a0');
    g.phase = c.LIGHT.steady;
    c.halo(19.5, 4.8, 0, '#ffb04a');
    // --- torre: fuste de travertino con hiladas, pilastras, ventanas en tira, relieve, remate y baliza
    box(s, null, 26, 29.6, 0, 8, 56.8, 8, TRAV);
    for (k = 3; k < 56; k += 2.6) box(s, null, 26, k, 0, 8.14, 0.12, 8.14, TRAV3);
    [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (q) { box(s, null, 26 + q[0] * 3.9, 29.6, q[1] * 3.9, 0.55, 56.6, 0.55, TRAV2); });
    for (k = 16; k < 56; k += 8) { box(s, null, 21.94, k, 0, 0.1, 4.2, 0.55, '#3a342b'); box(s, null, 30.06, k, 0, 0.1, 4.2, 0.55, '#3a342b'); }
    box(s, null, 21.9, 9.5, 0, 0.2, 7, 5.8, '#bdb299');                                              // relieve en el pie de la torre
    [-1.5, 1.5].forEach(function (zz) {
      box(s, null, 21.7, 7.6, zz, 0.35, 0.5, 1.0, TRAV); s.addGeo(G.sphere, c.place(null, 21.55, 9.1, zz, 0.5, 2.0, 0.45), MARBLE); s.addGeo(G.sphere, c.place(null, 21.55, 10.3, zz, 0.3, 0.32, 0.3), MARBLE);
    });
    box(s, null, 26, 63, 0, 6, 10, 6, TRAV2); box(s, null, 26, 68.3, 0, 7.4, 0.6, 7.4, TRAV3);
    box(s, null, 26, 70.6, 0, 4, 4, 4, TRAV); for (k = 0; k < 4; k++) { var a = k * PI / 2; box(g, null, 26 + Math.cos(a) * 2.02, 70.6, Math.sin(a) * 2.02, Math.abs(Math.cos(a)) > 0.5 ? 0.05 : 2.4, 2.2, Math.abs(Math.cos(a)) > 0.5 ? 2.4 : 0.05, '#ffe3a8'); }
    box(s, null, 26, 73, 0, 4.8, 0.5, 4.8, TRAV3);
    rod(m, null, [26, 73.2, 0], [26, 78, 0], 0.07, '#6c7275');
    g.phase = c.LIGHT.beacon; box(g, null, 26, 78.1, 0, 0.4, 0.4, 0.4, '#ff4136'); g.phase = c.LIGHT.steady;
    // --- proa: dos cuerpos escalonados hacia el río, cubierta con escalones de remate y mástil
    box(s, null, 31.5, 4.5, 0, 7, 9, 16, TRAV); box(s, null, 37.5, 4.5, 0, 5, 9, 9, TRAV2);
    box(s, null, 31, 10.5, 0, 6, 3, 12, TRAV3); box(s, null, 29.4, 13.5, 0, 3.2, 3, 8, TRAV);
    box(s, null, 37.6, 9.2, 0, 4.2, 0.4, 7.4, TRAV3);
    for (i = 0; i < 5; i++) { box(s, null, 29.5 + i * 1.1, 4.6, 8.0, 0.55, 3.6, 0.04, '#3a342b'); box(s, null, 29.5 + i * 1.1, 4.6, -8.0, 0.55, 3.6, 0.04, '#3a342b'); }
    rod(m, null, [37.6, 9.4, 0], [37.6, 17.5, 0], 0.08, '#b9bdbf');
    c.hero = { x: -14, z: 0, h: 60 };   // la órbita del menú gira dentro de la Plaza Cívica mirando al pie del propileo y a la torre
  };

  // ------------------------------------------------------------------ costanera: baranda, farolas de brazo curvo, mosaico, río, islas, buque y puente
  function waterTex(c) {
    return c.canvasTex(256, 256, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#a58862'); gr.addColorStop(1, '#8e7550'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      var r = c.rng(11);
      for (var i = 0; i < 180; i++) {
        var x = r() * w, y = r() * h, l = 10 + r() * 28; g.strokeStyle = r() < 0.5 ? 'rgba(236,214,172,.2)' : 'rgba(70,52,30,.2)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 2, x + l, y); g.stroke(); g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w + l / 2, y - 2, x - w + l, y); g.stroke();
      }
    }, { text: false });
  }
  // mosaico blanco y negro de la costanera: anillos, grillas, diagonales y laberinto (arte original)
  function mosaicTex(c) {
    return c.canvasTex(512, 1024, function (g, w, h) {
      var r = c.rng(23), i, x, y;
      g.fillStyle = '#efece4'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(160,155,145,.45)'; g.lineWidth = 1;
      for (i = 0; i <= w; i += 32) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); }
      for (i = 0; i <= h; i += 32) { g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
      g.strokeStyle = '#161513'; g.fillStyle = '#161513'; g.lineWidth = 14; g.strokeRect(10, 10, w - 20, h - 20);
      g.lineWidth = 5; g.strokeRect(36, 36, w - 72, h - 72);
      function rings(cx, cy, n, r0, dr) { for (var k = 0; k < n; k++) { g.lineWidth = k % 2 ? 6 : 16; g.beginPath(); g.arc(cx, cy, r0 + k * dr, 0, PI * 2); g.stroke(); } }
      rings(256, 230, 6, 24, 30); rings(256, 780, 5, 18, 34);
      g.lineWidth = 18; for (i = 0; i < 5; i++) { g.beginPath(); g.moveTo(60 + i * 90, 420); g.lineTo(150 + i * 90, 520); g.stroke(); g.beginPath(); g.moveTo(60 + i * 90, 520); g.lineTo(150 + i * 90, 420); g.stroke(); }
      g.lineWidth = 12; g.beginPath(); g.moveTo(60, 580); for (i = 0; i < 9; i++) { g.lineTo(60 + (i % 2 ? 0 : 380), 580 + i * 14 + 14); g.lineTo(60 + (i % 2 ? 380 : 0) + (i % 2 ? 0 : 0), 580 + i * 14 + 14); } g.stroke();
      for (i = 0; i < 70; i++) { x = 50 + r() * (w - 100); y = 50 + r() * (h - 100); g.beginPath(); g.arc(x, y, 3 + r() * 7, 0, PI * 2); g.fill(); }
      g.lineWidth = 10; for (i = 0; i < 6; i++) { x = 60 + r() * 380; y = 60 + r() * 880; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() < 0.5 ? 70 : -70), y); g.lineTo(x + (r() < 0.5 ? 70 : -70), y + 70); g.stroke(); }
      g.fillRect(40, 340, 140, 16); g.fillRect(332, 340, 140, 16); g.fillRect(40, 668, 140, 16); g.fillRect(332, 668, 140, 16);
    }, { text: false });
  }

  W.landmarks['ros-costanera'] = function (c, lm) {
    var sb = c.b('solid'), mb = c.b('metal'), fb = c.b('flat'), gb = c.b('glow'), M = mk(c), box = c.box, R = c.rod, G = c.G, level = c.level, rnd = c.rng(4711), i, k;
    var DARK = '#2b2f33', STONE = '#6d675e';
    // --- baranda del río: pretil de granito, parantes y pasamanos oscuros (el collider es un solo cuerpo de 0,6 m)
    box(sb, null, 83.8, 0.3, 0, 0.6, 0.6, 236, STONE);
    for (k = -116; k <= 116; k += 4) R(mb, null, [83.8, 0.6, k], [83.8, 1.25, k], 0.04, DARK, G.cyl6);
    R(mb, null, [83.8, 1.25, -118], [83.8, 1.25, 118], 0.045, DARK, G.cyl6); R(mb, null, [83.8, 0.92, -118], [83.8, 0.92, 118], 0.03, DARK, G.cyl6);
    // --- farolas de brazo curvo (dibujo fiel a la foto: caño alto que se dobla en arco sobre el paseo)
    (level.decor.curvedLamps || []).forEach(function (l) {
      var dx = 0, dz = 0;
      if (l.x > 70) dx = -1; else if (l.x < -60) dz = l.z > 0 ? -1 : 1; else dx = l.x < -40 ? 1 : -1;
      R(mb, null, [l.x, 0, l.z], [l.x, 5.8, l.z], 0.07, '#33383d', G.cyl6);
      c.cyl(mb, null, l.x, 0.14, l.z, 0.14, 0.28, '#33383d', G.cyl6);
      var arc = [[0, 5.8], [0.2, 6.35], [0.7, 6.78], [1.25, 6.88], [1.75, 6.7]], prev = null;
      arc.forEach(function (q) { var p = [l.x + dx * q[0], q[1], l.z + dz * q[0]]; if (prev) R(mb, null, prev, p, 0.05, '#33383d', G.cyl6); prev = p; });
      gb.addGeo(G.ico0, c.place(null, l.x + dx * 1.78, 6.5, l.z + dz * 1.78, 0.28, 0.22, 0.28), '#fff0c4');
    });
    // --- mosaico blanco y negro (un plano con textura)
    if (hasText(c)) {
      var mat = c.track(new T.MeshLambertMaterial({ map: mosaicTex(c), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
      var mm = new T.Mesh(c.track(new T.PlaneGeometry(28, 56)), mat); mm.rotation.x = -PI / 2; mm.position.set(66, 0.025, -44); mm.receiveShadow = true; c.add(mm);
    }
    // --- el Paraná: agua parda hasta el horizonte (a ras, como el resto de las ciudades con río o mar)
    var wtex = waterTex(c); wtex.wrapS = wtex.wrapT = T.RepeatWrapping; wtex.repeat.set(130, 240);
    var wmat = c.track(new T.MeshLambertMaterial({ map: wtex, color: '#c8c6c0', emissive: '#8d8778', emissiveIntensity: 0.55, name: 'agua' }));
    var wmesh = new T.Mesh(c.track(new T.PlaneGeometry(1300, 2400)), wmat); wmesh.rotation.x = -PI / 2; wmesh.position.set(84.7 + 650, 0.04, 0); wmesh.receiveShadow = false; c.add(wmesh);
    c.onUpdate(function (dt) { wtex.offset.x += (dt || 0) * 0.006; wtex.offset.y += (dt || 0) * 0.012; });
    // --- muelle del otro lado de la baranda: ahí se para la hinchada (antes quedaba parada sobre el agua)
    var qb = new c.Builder(); box(qb, null, 91, -0.02, 0, 13.6, 0.16, 900, '#9a948a'); box(qb, null, 97.7, 0.1, 0, 0.5, 0.2, 900, '#6d675e');
    for (k = -112; k <= 112; k += 16) c.cyl(qb, null, 97.1, 0.3, k, 0.16, 0.5, DARK, G.cyl6);
    var quay = qb.build(c.track(new T.MeshLambertMaterial({ vertexColors: true })), { cast: false, receive: false }); if (quay) { c.track(quay.geometry); c.add(quay); }
    // --- islas del Paraná: bancos verdes bajos a lo lejos, con copas de sauces y ceibos
    var ib = new c.Builder(), greens = ['#4f7a3f', '#3f6a38', '#5b8446', '#456f3b'];
    for (i = 0; i < 34; i++) {
      var iz = -520 + i * 31 + (rnd() - 0.5) * 30, ix = 330 + rnd() * 190 + Math.sin(i * 0.7) * 40, wd = 40 + rnd() * 90, ht = 5 + rnd() * 8;
      ib.addGeo(G.ico0, c.place(null, ix, ht * 0.05, iz, wd, ht, wd * (0.5 + rnd() * 0.4), rnd() * 6), c.pick(rnd, greens));
      for (k = 0; k < 4; k++) ib.addGeo(G.ico0, c.place(null, ix + (rnd() - 0.5) * wd * 0.7, ht * 0.7 + 3, iz + (rnd() - 0.5) * wd * 0.4, 9 + rnd() * 6, 7 + rnd() * 4, 9 + rnd() * 6, rnd() * 6), c.pick(rnd, ['#35602f', '#4a7a3a', '#2f5a2c', k === 0 ? '#c9553d' : '#3c6a33']));
    }
    var imesh = ib.build(c.track(new T.MeshLambertMaterial({ vertexColors: true, flatShading: true })), { cast: false, receive: false }); if (imesh) { c.track(imesh.geometry); c.add(imesh); }
    // --- buque de carga que navega despacio por el canal
    var sbld = new c.Builder(), hull = '#222c34', conts = ['#c0392b', '#2e6da4', '#e8e4dc', '#2f8f4a', '#d98b2b', '#7a3f8f'];
    box(sbld, null, 0, 4.5, 0, 22, 9, 120, hull); box(sbld, null, 0, 1.3, 0, 22.2, 2.6, 120.2, '#8f2a22'); box(sbld, null, 0, 4.5, 66, 15.5, 9, 15.5, hull, PI / 4); box(sbld, null, 0, 1.3, 66, 15.7, 2.6, 15.7, '#8f2a22', PI / 4);
    for (var iz2 = 0; iz2 < 8; iz2++) for (var ix2 = 0; ix2 < 5; ix2++) { var st = 1 + Math.floor(rnd() * 3); for (var q = 0; q < st; q++) box(sbld, null, -8.6 + ix2 * 4.3, 10.4 + q * 2.7, -34 + iz2 * 11, 3.9, 2.6, 10.4, c.pick(rnd, conts)); }
    box(sbld, null, 0, 15, -52, 18, 12, 14, '#ecece8'); box(sbld, null, 0, 23, -52, 14, 4, 11, '#ecece8'); box(sbld, null, 0, 27, -52, 3, 4, 3, '#c0392b');
    var ship = sbld.build(c.track(new T.MeshLambertMaterial({ vertexColors: true })), { cast: false, receive: false });
    if (ship) { c.track(ship.geometry); ship.matrixAutoUpdate = true; ship.position.set(235, 0.04, -60); c.add(ship); c.onUpdate(function (dt, t) { ship.position.z = ((((t || 0) * 2.4) % 900) + 900) % 900 - 450; }); }
    // --- puente Rosario-Victoria a lo lejos (atirantado, dos pilonos): sólo silueta, sin pretensión de escala exacta
    var bb = new c.Builder();
    box(bb, null, 410, 13, 420, 600, 2.2, 11, '#d4d6d6');
    for (i = 0; i < 9; i++) box(bb, null, 130 + i * 70, 5, 420, 3.2, 20, 6, '#c2c4c4');
    [370, 500].forEach(function (px) {
      [-5, 5].forEach(function (dz) { R(bb, null, [px, 13, 420 + dz], [px, 82, 420], 1.7, '#e1e2e0', G.cyl6); });
      for (var t = 1; t <= 8; t++) [-1, 1].forEach(function (sd) { R(bb, null, [px, 80 - t * 3.2, 420], [px + sd * (t * 14 + 6), 13.5, 420], 0.18, '#eeeeec', G.cyl6); });
    });
    var bridge = bb.build(c.track(new T.MeshLambertMaterial({ vertexColors: true, fog: true })), { cast: false, receive: false }); if (bridge) { c.track(bridge.geometry); c.add(bridge); }
    // --- el skyline lejano de world.js es un anillo de torres: del lado del río no hay ciudad (hay islas), así que se sacan esas cajas
    (function () {
      var rt = c.root, sky = rt && rt.children.filter(function (o) { return o.isMesh && o.renderOrder === -900; })[0];
      if (!sky || !sky.geometry || !sky.geometry.index) return;
      var g = sky.geometry, P = g.attributes.position, N = g.attributes.normal, U = g.attributes.uv, CC = g.attributes.color, I = g.index.array, per = 24, nBox = P.count / per;
      if (nBox !== Math.floor(nBox)) return;
      var pos = [], nor = [], uv = [], col = [], idx = [], n = 0;
      for (var b = 0; b < nBox; b++) {
        var cx = 0, cz = 0; for (var v = 0; v < per; v++) { cx += P.getX(b * per + v); cz += P.getZ(b * per + v); } cx /= per; cz /= per;
        if (cx > 330 && Math.abs(cz) < 650) continue;
        for (var v2 = 0; v2 < per; v2++) { var q = b * per + v2; pos.push(P.getX(q), P.getY(q), P.getZ(q)); nor.push(N.getX(q), N.getY(q), N.getZ(q)); uv.push(U.getX(q), U.getY(q)); col.push(CC.getX(q), CC.getY(q), CC.getZ(q)); }
        for (var t = 0; t < 36; t++) idx.push(I[b * 36 + t] - b * per + n);
        n += per;
      }
      var g2 = c.track(new T.BufferGeometry());
      g2.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g2.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g2.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g2.setAttribute('color', new T.Float32BufferAttribute(col, 3));
      g2.setIndex(idx); g2.computeBoundingSphere(); sky.geometry = g2; g.dispose();
    })();
    // --- poste con placas de calle (colliders en el nivel)
    [[-35.2, 7.8, [0, 1]], [-47.8, -7.8, [0, 1]], [45.5, 63.5, [2]], [45.5, -63.5, [3]]].forEach(function (p) {
      R(mb, null, [p[0], 0, p[1]], [p[0], 4.1, p[1]], 0.05, DARK, G.cyl6); c.cyl(mb, null, p[0], 0.03, p[1], 0.14, 0.06, DARK, G.cyl6);
      p[2].forEach(function (cell, ii) {
        var F = c.frameAt(p[0], p[1], ii ? PI / 2 : 0), y = 3.55 - ii * 0.4;
        box(mb, F, 0, y + 0.16, 0, 1.28, 0.34, 0.03, '#0b0b0b'); plate(c, cell, F, -0.6, y, 0.6, y + 0.32, 0.02, true);
      });
    });
    // cartel de bienvenida sobre el pretil
    plate(c, 5, c.frameAt(83.6, 40, -PI / 2), -2, 1.0, 2, 1.55, 0.03, false);
    void fb;
    if (M.sgUsed && hasText(c)) {                                                // el atlas de carteles se cierra al final
      var amat = c.track(new T.MeshBasicMaterial({ map: atlasTex(c), toneMapped: false, transparent: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      var amesh = M.sg.build(amat, { cast: false, receive: false });
      if (amesh) { c.track(amesh.geometry); c.add(amesh); }
    }
  };
})();
