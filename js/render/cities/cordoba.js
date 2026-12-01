// Vans Spot · Córdoba (Plaza San Martín) — hitos, fachadas, árboles y modelos propios.
// Se registra sobre VS_World (js/render/world.js) sin tocarlo:
//   landmarks 'catedral-cba', 'cabildo-cba', 'cba-plaza', 'cba-canada'
//   facades 'cba-eclectic', 'cba-torre', 'cba-colonial', 'cba-canal' · trees 'tipa-cba', 'algarrobo', 'arbol-plaza', 'palmera'
//   models 'bus-cba' · cityLook / curbCfg / photoGroundCfg / promoSpots / shopsCfg / birds de 'cordoba'
// Cargar DESPUÉS de js/render/world.js. Todo procedural y fusionado (unos 4 draw calls extra: sierras, agua, calcos del piso).
(function () {
  'use strict';
  var W = window.VS_World, T = window.THREE;
  if (!W || !T) return;
  var ID = 'cordoba', PI = Math.PI;

  // ------------------------------------------------------------------ utilidades
  var _v = new T.Vector3();
  function lp(F, x, y, z) { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  var archCache = null;
  // arco de medio punto: ancho w, alto h (el semicírculo de radio w/2 arriba), extruido 1 m en +z (se escala con place)
  function archGeo(c, w, h) {
    if (!archCache || archCache.owner !== c) archCache = { owner: c, map: {} };
    var key = w.toFixed(2) + 'x' + h.toFixed(2);
    if (archCache.map[key]) return archCache.map[key];
    var sh = new T.Shape(), r = w / 2, hy = Math.max(0.01, h - r);
    sh.moveTo(-r, 0); sh.lineTo(-r, hy); sh.absarc(0, hy, r, PI, 0, true); sh.lineTo(r, 0); sh.closePath();
    var g = new T.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false, curveSegments: 8 }); c.track(g);
    return (archCache.map[key] = g);
  }
  function arch(c, b, F, x, y, z, w, h, depth, color, ry) { b.addGeo(archGeo(c, w, h), c.place(F, x, y, z, 1, 1, depth, ry || 0), color); }
  var pedCache = null;
  function pedGeo(c) {   // frontón triangular de 2 m de ancho y 1 de alto, extruido 1 m
    if (pedCache && pedCache.owner === c) return pedCache.g;
    var sh = new T.Shape(); sh.moveTo(-1, 0); sh.lineTo(1, 0); sh.lineTo(0, 1); sh.closePath();
    var g = new T.ExtrudeGeometry(sh, { depth: 1, bevelEnabled: false }); c.track(g); pedCache = { owner: c, g: g }; return g;
  }
  function turn(F, a) { return new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(a)); }

  // ------------------------------------------------------------------ fachadas
  var PAL_E = ['#ecdcb8', '#e6d0a0', '#efe3c8', '#e2c9a4', '#f0e6d2', '#d9b98e', '#e9d8bd', '#f3ead6', '#d8a78a'];
  var PAL_W = ['#f5f2ea', '#ece7dc', '#f1eee5', '#e8e3d6', '#f7f4ee', '#efe9dc'];
  var PAL_C = ['#f6f1e4', '#efe6d0', '#f2ead8'];
  // fachada liviana (pocos triángulos): muros con textura de ventanas, cornisa, balcones corridos, local con toldo y remate retirado.
  function rectWalls(b, r, y0, y1, color, tw, th) {
    b.wall(r.x2, r.z1, r.x1, r.z1, y0, y1, color, tw, th); b.wall(r.x1, r.z2, r.x2, r.z2, y0, y1, color, tw, th);
    b.wall(r.x2, r.z2, r.x2, r.z1, y0, y1, color, tw, th); b.wall(r.x1, r.z1, r.x1, r.z2, y0, y1, color, tw, th);
  }
  var AWN = ['#2d7a58', '#b83a32', '#2c4f86', '#d9a02c', '#5a3b2a'];
  function light(c, lot, fr, pal, o) {
    var rnd = lot.rnd, H = lot.h, color = c.jitter(c.pick(rnd, pal), rnd, 0.02, 0.06, 0.04), base = new T.Color(color).multiplyScalar(0.8), trim = new T.Color(color).lerp(c.col('#ffffff'), 0.45);
    var sb = c.b('solid'), fb = c.b('facadeC'), r = lot, w = r.x2 - r.x1, d = r.z2 - r.z1, cx = (r.x1 + r.x2) / 2, cz = (r.z1 + r.z2) / 2, g0 = 4.4, tall = o.tower && H > 30;
    var podH = tall ? Math.round(H * 0.55 / 3.4) * 3.4 : H, top = tall ? { x1: r.x1 + 1.8, z1: r.z1 + 1.8, x2: r.x2 - 1.8, z2: r.z2 - 1.8 } : r;
    rectWalls(sb, r, 0, g0, base, 1, 1); rectWalls(fb, r, g0, podH, color, 7.2, 6.8);
    c.box(sb, null, cx, g0 + 0.1, cz, w + 0.3, 0.3, d + 0.3, trim);
    if (tall) {
      c.box(sb, null, cx, podH + 0.2, cz, w + 0.4, 0.5, d + 0.4, trim); sb.floor(r.x1, r.z1, r.x2, r.z2, podH + 0.45, '#b9b4a8');
      rectWalls(fb, top, podH + 0.45, H, new T.Color(color).offsetHSL(0, 0, -0.03), 7.2, 6.8);
    }
    var t = tall ? top : r, tcx = (t.x1 + t.x2) / 2, tcz = (t.z1 + t.z2) / 2;
    c.box(sb, null, tcx, H + 0.05, tcz, t.x2 - t.x1 + 0.5, 0.5, t.z2 - t.z1 + 0.5, trim);
    sb.floor(t.x1, t.z1, t.x2, t.z2, H + 0.3, '#8d8880');
    c.box(sb, null, tcx + (rnd() - 0.5) * 3, H + 1.5, tcz + (rnd() - 0.5) * 3, 3.6, 2.4, 3.0, '#c8c4ba');
    if (rnd() < 0.5) c.rod(c.b('metal'), null, [tcx, H + 0.3, tcz], [tcx, H + 4.6, tcz], 0.04, '#8e9599', c.G.cyl6);
    if (o.tower && H > 36 && rnd() < 0.6) { c.box(sb, null, tcx, H + 2.4, tcz, (t.x2 - t.x1) * 0.45, 3.4, (t.z2 - t.z1) * 0.45, '#dcd6c8'); }   // coronamiento retirado
    if (fr && lot.onPlay) {
      var F = fr.F, L = fr.L;
      for (var y = g0 + 3.4; y < H - 4; y += 6.8) c.box(sb, F, 0, y, 0.38, L - 0.8, 0.14, 0.76, trim);                            // balcones corridos
      c.box(sb, F, 0, 1.6, 0.04, L - 0.7, 3.1, 0.08, '#1d2328');
      W.shopGlass(c, F, -(L - 1) / 2, 0.2, (L - 1) / 2, 3.0, 0.1, c.pick(rnd, ['#e9b56a', '#f2cf8c', '#d99a55', '#f6e2b8']));
      for (var x = -L / 2 + 0.45; x <= L / 2 - 0.4; x += 3.6) c.box(sb, F, x, 2.0, 0.12, 0.35, 4.0, 0.26, base);
      c.box(sb, F, 0, 3.55, 0.7, L * 0.88, 0.1, 1.4, c.pick(rnd, AWN));
    }
    return color;
  }
  function viaLight(pal, o0) {
    return function (c, lot, fr, opts) {
      var o = Object.assign({}, o0, opts || {});
      if (o.far) return W.facades.classic(c, lot, fr, Object.assign({ palette: pal, noMansard: true, noDome: true }, opts || {}));
      return light(c, lot, fr, pal, o);
    };
  }
  W.facades['cba-eclectic'] = function (c, lot, fr, opts) {
    var o = Object.assign({ palette: PAL_E, noMansard: true }, opts || {});
    if (!o.far && !(lot.block && lot.block.shops && lot.onPlay && (lot.front === 'W' || lot.front === 'E'))) return light(c, lot, fr, PAL_E, o);   // clásica (con locales y Vans) sólo en las manzanas marcadas `shops`; el resto, liviana
    if (!o.far) o.noDome = lot.rnd() < 0.85;
    return W.facades.classic(c, lot, fr, o);
  };
  W.facades['cba-torre'] = viaLight(PAL_W, { tower: true });   // torres blancas de departamentos
  W.facades['cba-colonial'] = viaLight(PAL_C, {});
  W.facades['cba-canal'] = function () { /* el canal lo dibuja el hito 'cba-canada' */ };

  // ------------------------------------------------------------------ árboles
  W.trees['tipa-cba'] = { trunk: '#6e5a45', canopy: ['#86a444', '#97b34c', '#7a9a3c', '#a9bb52', '#cdbf55'], height: 5.6, spread: 3.5, flat: 0.62 };   // copa ancha con flores amarillas
  W.trees.algarrobo = { trunk: '#5b4636', canopy: ['#7c8c46', '#8a9a50', '#6d7e3c', '#93a05a'], height: 4.6, spread: 3.5, flat: 0.6 };
  W.trees['arbol-plaza'] = { trunk: '#4c3d31', canopy: ['#2f5a36', '#386840', '#27502f', '#3f6e3c', '#2c5532'], height: 5.2, spread: 3.1, flat: 0.78 };   // copa oscura de la plaza
  W.trees.palmera = { palm: true, trunk: '#8b7a62', canopy: ['#4f7a3a', '#5a8a42', '#487335', '#5f8f45'], height: 8.2, spread: 2.5 };

  // ------------------------------------------------------------------ ómnibus urbano (mira a +Z)
  W.models['bus-cba'] = function (c, k) {
    var F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), mb = c.b('metal'), w = k.w || 2.6, d = k.d || 12;
    c.box(sb, F, 0, 0.5, 0, w - 0.1, 0.5, d - 0.3, '#262a2e');
    c.box(sb, F, 0, 1.0, 0, w, 0.7, d, '#f4f4f0');
    c.box(sb, F, 0, 0.78, 0, w + 0.02, 0.3, d + 0.02, '#2d7a58');
    c.box(sb, F, 0, 1.02, 0, w + 0.025, 0.07, d + 0.025, '#f2c230');
    c.box(sb, F, 0, 1.95, 0, w - 0.04, 1.05, d - 0.2, '#22303a');
    for (var z = -d / 2 + 1.2; z < d / 2 - 0.5; z += 1.6) c.box(sb, F, 0, 1.95, z, w + 0.01, 1.05, 0.1, '#f4f4f0');
    c.box(sb, F, 0, 2.6, 0, w, 0.28, d, '#f4f4f0');
    c.box(sb, F, 0, 2.78, -d / 4, 1.5, 0.22, 2.6, '#cfd2d4');
    c.box(sb, F, 0, 2.0, d / 2 + 0.01, w - 0.2, 1.3, 0.06, '#1c2831');
    c.box(sb, F, 0, 2.62, d / 2 + 0.03, w - 0.5, 0.34, 0.05, '#0c0c0c');
    for (var s = -1; s <= 1; s += 2) {
      c.box(gb, F, s * (w / 2 - 0.3), 0.85, d / 2 + 0.02, 0.3, 0.2, 0.04, '#fff3cf');
      c.box(gb, F, s * (w / 2 - 0.3), 0.95, -d / 2 - 0.02, 0.25, 0.3, 0.04, '#ff3b30');
      c.rod(mb, F, [s * (w / 2), 2.4, d / 2 - 0.1], [s * (w / 2 + 0.3), 2.2, d / 2 + 0.2], 0.025, '#333');
    }
    c.box(sb, F, w / 2 + 0.01, 1.5, d / 2 - 2.6, 0.04, 1.8, 1.0, '#1c2d38');
    [d / 2 - 2.4, -d / 2 + 2.6].forEach(function (zz) { c.rod(sb, F, [-w / 2 + 0.05, 0.5, zz], [w / 2 - 0.05, 0.5, zz], 0.5, '#1c1c1c', c.G.cyl16); });
  };

  // ------------------------------------------------------------------ Catedral (frente hacia +z local = plaza)
  W.landmarks['catedral-cba'] = function (c, lm) {
    var F0 = c.frameAt(lm.x, lm.z, lm.rot || 0), s = c.b('landmark'), g = c.b('glow'), m = c.b('metal'), G = c.G, box = c.box, cyl = c.cyl, rod = c.rod;
    var STONE = '#e6cf9c', LIGHT = '#f3e7c4', OCH = '#d6b06c', SHADE = '#b8935a', DARK = '#2a1d12', ROOF = '#a05f3e', WARM = '#ffd9a0', DOME = '#dcc896';
    var rnd = c.rng(hashStr('catedral'));
    // cuerpo de la nave y frente (32 m de ancho, 20 m de alto), techo y aleros
    box(s, F0, 0, 9, -21, 30, 18, 38, STONE);
    box(s, F0, 0, 10, -1, 32, 20, 2, STONE);
    box(s, F0, 0, 0.55, 0.5, 32.4, 1.1, 1.0, SHADE);
    box(s, F0, 0, 18.5, -21, 30.8, 1.0, 38.8, ROOF); box(s, F0, 0, 17.8, -21, 31.4, 0.5, 39.4, LIGHT);
    box(s, F0, 0, 20.4, 0.4, 32.6, 0.8, 1.6, LIGHT); box(s, F0, 0, 21.3, 0.1, 32.2, 1.0, 0.5, STONE);
    for (var bx = -15.4; bx <= 15.5; bx += 1.4) box(s, F0, bx, 22.0, 0.1, 0.4, 0.5, 0.45, LIGHT);
    // portada central: cuerpo que avanza, columnas, arco grande, entablamento, frontón y óculo
    box(s, F0, 0, 8, 1, 12, 16, 2, LIGHT);
    for (var sx = -1; sx <= 1; sx += 2) {
      cyl(s, F0, sx * 6.9, 7.6, 1.5, 0.62, 15.2, STONE, G.cyl16); box(s, F0, sx * 6.9, 15.4, 1.5, 1.7, 0.5, 1.7, LIGHT); box(s, F0, sx * 6.9, 0.4, 1.5, 1.7, 0.5, 1.7, LIGHT);
      cyl(s, F0, sx * 4.9, 7.6, 1.2, 0.46, 15.2, LIGHT, G.cyl16); box(s, F0, sx * 4.9, 15.4, 1.2, 1.2, 0.4, 1.2, STONE);
    }
    arch(c, s, F0, 0, 0.9, 2.0, 7.8, 12.6, 0.3, LIGHT);                    // marco del arco
    arch(c, s, F0, 0, 0.9, 2.28, 6.4, 11.2, 0.12, DARK);                   // el vano
    box(g, F0, 0, 3.4, 2.45, 3.4, 5.0, 0.02, WARM);                        // luz del portal
    box(s, F0, 0, 3.4, 2.5, 0.12, 5.0, 0.04, '#6b4a2a');
    box(s, F0, 0, 15.9, 1.2, 14.8, 1.3, 2.6, LIGHT); box(s, F0, 0, 16.7, 1.2, 15.2, 0.3, 2.8, STONE);
    s.addGeo(pedGeo(c), c.place(F0, 0, 16.85, 0.0, 7.7, 3.6, 2.6), LIGHT);
    s.addGeo(pedGeo(c), c.place(F0, 0, 17.0, 2.62, 6.4, 2.9, 0.05), SHADE);
    g.addGeo(G.cyl16, c.place(F0, 0, 18.1, 2.66, 1.7, 0.06, 1.7, 0, PI / 2), WARM);                       // óculo
    // calles laterales del frente: nichos con estatuas y ventanas de arco
    for (var sd = -1; sd <= 1; sd += 2) {
      arch(c, s, F0, sd * 7.5, 3.2, 0.0, 1.5, 4.2, 0.18, DARK); box(s, F0, sd * 7.5, 2.4, 0.12, 0.6, 1.6, 0.4, '#efe3c6'); s.addGeo(G.sphere, c.place(F0, sd * 7.5, 3.4, 0.12, 0.45, 0.5, 0.4), '#efe3c6');
      arch(c, s, F0, sd * 7.5, 10.2, 0.0, 1.5, 4.0, 0.18, DARK); box(g, F0, sd * 7.5, 11.2, 0.12, 0.8, 2.0, 0.02, WARM);
      arch(c, s, F0, sd * 7.5, 14.6, 0.0, 1.4, 3.2, 0.14, DARK);
      for (var ry = 0.2; ry < 1; ry += 1) box(s, F0, sd * 7.5, 6.6, 0.12, 2.4, 0.3, 0.3, LIGHT);
    }
    // torres de campanas (dos): base con reloj, campanario con arcos, tambor y cúpula con linterna
    for (var tw = -1; tw <= 1; tw += 2) {
      var tx = tw * 11.4, Ft = new T.Matrix4().multiplyMatrices(F0, c.frameAt(tx, -1.5, 0));
      box(s, Ft, 0, 6.5, 0, 6.6, 13, 6.4, STONE);
      for (var qx = -1; qx <= 1; qx += 2) for (var qz = -1; qz <= 1; qz += 2) box(s, Ft, qx * 3.25, 6.5, qz * 3.15, 0.7, 13, 0.7, LIGHT);
      for (var band = 2.4; band < 13; band += 3.2) box(s, Ft, 0, band, 0, 6.9, 0.28, 6.7, OCH);
      arch(c, s, Ft, 0, 3.0, 3.2, 1.7, 4.4, 0.16, DARK);                                       // ventana de arco al frente
      arch(c, s, turn(Ft, tw * PI / 2), 0, 3.0, 3.3, 1.7, 4.4, 0.16, DARK);                    // y al lado
      cyl(s, Ft, 0, 10.0, 3.28, 1.0, 0.18, '#f6f1e2', G.cyl16);                                // reloj
      s.addGeo(G.cyl16, c.place(Ft, 0, 10.0, 3.36, 1.7, 0.04, 1.7, 0, PI / 2), '#f6f1e2');
      rod(m, Ft, [0, 10.0, 3.4], [0, 10.6, 3.4], 0.04, '#222'); rod(m, Ft, [0, 10.0, 3.4], [0.4, 10.0, 3.4], 0.04, '#222');
      box(s, Ft, 0, 13.3, 0, 7.6, 0.6, 7.4, LIGHT); box(s, Ft, 0, 13.75, 0, 7.0, 0.3, 6.8, OCH);
      box(s, Ft, 0, 17.8, 0, 5.2, 8.0, 5.0, STONE);                                             // campanario
      for (var fk = 0; fk < 4; fk++) {
        var Ff = turn(Ft, fk * PI / 2);
        arch(c, s, Ff, 0, 14.9, 2.5, 2.1, 5.0, 0.14, DARK);
        box(s, Ff, -1.7, 17.6, 2.58, 0.4, 7.0, 0.3, LIGHT); box(s, Ff, 1.7, 17.6, 2.58, 0.4, 7.0, 0.3, LIGHT);
        rod(m, Ff, [-0.55, 16.4, 2.1], [0.55, 17.2, 2.1], 0.06, '#7a6a52');                       // la campana
      }
      for (var cx2 = -1; cx2 <= 1; cx2 += 2) for (var cz2 = -1; cz2 <= 1; cz2 += 2) {
        box(s, Ft, cx2 * 2.6, 17.8, cz2 * 2.5, 0.6, 8.0, 0.6, LIGHT);
        cyl(s, Ft, cx2 * 3.0, 22.6, cz2 * 3.0, 0.18, 1.2, LIGHT); s.addGeo(G.sphere, c.place(Ft, cx2 * 3.0, 23.4, cz2 * 3.0, 0.5, 0.5, 0.5), OCH);
      }
      box(s, Ft, 0, 22.0, 0, 6.2, 0.6, 6.0, LIGHT);
      for (var bl = -2.7; bl <= 2.75; bl += 0.9) { box(s, Ft, bl, 22.7, 2.85, 0.3, 0.8, 0.3, STONE); box(s, Ft, bl, 22.7, -2.85, 0.3, 0.8, 0.3, STONE); box(s, Ft, 2.85, 22.7, bl, 0.3, 0.8, 0.3, STONE); box(s, Ft, -2.85, 22.7, bl, 0.3, 0.8, 0.3, STONE); }
      cyl(s, Ft, 0, 24.5, 0, 2.3, 3.4, OCH, G.cyl16);                                           // tambor
      for (var wk = 0; wk < 8; wk++) { var wa = wk / 8 * PI * 2; box(g, Ft, Math.cos(wa) * 2.32, 24.6, Math.sin(wa) * 2.32, 0.5, 1.7, 0.06, '#ffd9a0', PI / 2 - wa); }
      cyl(s, Ft, 0, 26.4, 0, 2.7, 0.5, LIGHT, G.cyl16);
      s.addGeo(G.dome, c.place(Ft, 0, 26.6, 0, 5.4, 5.6, 5.4), DOME);                          // cúpula de la torre
      for (var rb = 0; rb < 8; rb++) { var ra = rb / 8 * PI * 2; rod(s, Ft, [Math.cos(ra) * 2.7, 26.7, Math.sin(ra) * 2.7], [Math.cos(ra) * 0.5, 29.2, Math.sin(ra) * 0.5], 0.09, LIGHT, G.cyl6); }
      cyl(s, Ft, 0, 30.5, 0, 0.72, 2.2, STONE, G.cyl16); box(g, Ft, 0, 30.6, 0, 0.74, 1.0, 0.74, WARM);
      s.addGeo(G.dome, c.place(Ft, 0, 31.6, 0, 2.0, 2.2, 2.0), OCH);
      rod(m, Ft, [0, 32.6, 0], [0, 34.8, 0], 0.07, '#6a5a3a'); rod(m, Ft, [-0.5, 34.0, 0], [0.5, 34.0, 0], 0.06, '#6a5a3a');
    }
    // cúpula grande: tambor con ventanas y contrafuertes, cúpula acanalada con linterna
    var dz = -16;
    void rnd;
    var dc = function (x, y, z) { return [x, y, z + dz]; };
    cyl(s, F0, 0, 22.6, dz, 7.4, 9.2, STONE, G.cyl16); cyl(s, F0, 0, 27.5, dz, 8.0, 0.8, LIGHT, G.cyl16); cyl(s, F0, 0, 18.2, dz, 8.1, 0.6, LIGHT, G.cyl16);
    for (var db = 0; db < 8; db++) {
      var da = db / 8 * PI * 2 + PI / 8;
      box(s, F0, Math.cos(da) * 7.5, 22.8, dz + Math.sin(da) * 7.5, 1.1, 9.0, 1.7, LIGHT, PI / 2 - da);
      var wa2 = da + PI / 8; box(g, F0, Math.cos(wa2) * 7.45, 22.9, dz + Math.sin(wa2) * 7.45, 1.3, 3.8, 0.06, '#ffd9a0', PI / 2 - wa2);
    }
    var prof = [[7.6, 0], [7.8, 0.9], [7.5, 2.4], [6.7, 4.2], [5.5, 6.0], [4.0, 7.6], [2.5, 8.8], [1.6, 9.5], [1.4, 9.9]];
    var pts = prof.map(function (p) { return new T.Vector2(p[0], p[1]); }), lg = new T.LatheGeometry(pts, 20); c.track(lg);
    s.addGeo(lg, c.place(F0, 0, 27.9, dz, 1, 1, 1), DOME);
    for (var rk = 0; rk < 16; rk++) {
      var ang = rk / 16 * PI * 2;
      for (var st = 0; st < prof.length - 1; st++) {
        var p0 = prof[st], p1 = prof[st + 1], k0 = 1.03, a0 = dc(Math.cos(ang) * p0[0] * k0, 27.9 + p0[1], Math.sin(ang) * p0[0] * k0), a1 = dc(Math.cos(ang) * p1[0] * k0, 27.9 + p1[1], Math.sin(ang) * p1[0] * k0);
        rod(s, F0, a0, a1, 0.13, LIGHT, G.cyl6);
      }
    }
    cyl(s, F0, 0, 39.8, dz, 1.5, 0.5, LIGHT, G.cyl16); cyl(s, F0, 0, 41.8, dz, 1.4, 3.6, STONE, G.cyl16); cyl(g, F0, 0, 41.8, dz, 1.46, 2.2, WARM, G.cyl16);
    for (var lk = 0; lk < 8; lk++) { var la = lk / 8 * PI * 2; cyl(s, F0, Math.cos(la) * 1.5, 41.8, dz + Math.sin(la) * 1.5, 0.1, 3.6, LIGHT, G.cyl6); }
    cyl(s, F0, 0, 43.8, dz, 1.7, 0.4, LIGHT, G.cyl16);
    s.addGeo(G.dome, c.place(F0, 0, 44.0, dz, 3.4, 3.4, 3.4), OCH);
    rod(m, F0, [0, 45.6, dz], [0, 48.4, dz], 0.08, '#6a5a3a'); rod(m, F0, [-0.6, 47.6, dz], [0.6, 47.6, dz], 0.07, '#6a5a3a');
    var hp = lp(F0, 0, 41.8, dz); c.halo(hp[0], hp[1], hp[2], '#ffe1a0');
    // costados de la nave: contrafuertes y ventanas de arco
    for (var sw = -1; sw <= 1; sw += 2) {
      for (var zz = -7; zz > -38; zz -= 6) {
        box(s, F0, sw * 15.4, 9, zz - 3, 1.0, 18, 1.4, LIGHT);
        arch(c, s, F0, sw * 15.05, 7.4, zz, 1.6, 5.4, 0.12, DARK, sw * PI / 2);
      }
    }
    var pp = lp(F0, 0, 3, 3.2); c.halo(pp[0], pp[1], pp[2], '#ffd9a0');
    c.hero = { x: -49, z: 10, h: 44 };
  };

  // ------------------------------------------------------------------ Cabildo (arcada, ventanas con postigos, parapeto con urnas)
  W.landmarks['cabildo-cba'] = function (c, lm) {
    var F0 = c.frameAt(lm.x, lm.z, lm.rot || 0), s = c.b('landmark'), g = c.b('glow'), m = c.b('metal'), G = c.G, box = c.box, rod = c.rod;
    var WHITE = '#f4f1e8', TRIM = '#fbf8f0', CREAM = '#e9e2d0', GREEN = '#244c3a', IRON = '#1d1f21', DARK = '#33281d', SHADE = '#d8d1be', ROOF = '#9a6a4a';
    var N = 13, L = 54, bay = L / N, cx = function (i) { return -L / 2 + bay * (i + 0.5); }, pxs = function (j) { return -L / 2 + bay * j; };
    box(s, F0, 0, 6.4, -7, L, 12.8, 14, WHITE);                                                // cuerpo de dos pisos
    box(s, F0, 0, 0.5, 0.15, L + 0.2, 1.0, 0.3, SHADE);                                        // zócalo
    box(s, F0, 0, 5.7, 0.28, L + 0.4, 0.5, 0.56, TRIM);                                        // cornisa entre pisos
    box(s, F0, 0, 11.5, 0.38, L + 0.5, 0.5, 0.76, TRIM);                                       // cornisa alta
    box(s, F0, 0, 12.1, 0.0, L, 0.9, 0.34, WHITE); box(s, F0, 0, 12.7, 0.1, L + 0.2, 0.28, 0.6, TRIM);   // parapeto
    box(s, F0, 0, 11.4, -7, L - 1, 0.3, 12.6, ROOF);
    for (var j = 0; j <= N; j++) {                                                             // pilares de la arcada + pilares del parapeto con urnas
      var x = pxs(j);
      box(s, F0, x, 2.9, 0.18, 1.5, 5.8, 0.36, TRIM); box(s, F0, x, 0.2, 0.2, 1.8, 0.4, 0.5, SHADE);
      box(s, F0, x, 12.5, 0.1, 0.9, 1.5, 0.6, TRIM);
      box(s, F0, x, 13.35, 0.1, 0.62, 0.25, 0.62, TRIM); s.addGeo(G.sphere, c.place(F0, x, 13.95, 0.1, 0.62, 0.8, 0.62), TRIM);
      box(s, F0, x, 14.4, 0.1, 0.16, 0.3, 0.16, TRIM);
    }
    for (var i = 0; i < N; i++) {
      var x0 = cx(i), mid = i === 6;
      var aw = mid ? 3.4 : 2.7, ah = mid ? 5.2 : 4.6;
      arch(c, s, F0, x0, 0.4, 0.28, aw + 0.3, ah + 0.3, 0.08, TRIM);                          // marco del arco
      arch(c, s, F0, x0, 0.4, 0.33, aw - 0.2, ah - 0.05, 0.04, DARK);                          // vano oscuro
      box(g, F0, x0, 3.4, 0.4, 0.3, 0.55, 0.02, '#ffd9a0');                                    // luz de la galería
      // ventana alta con postigos verdes abiertos y balcón de hierro
      box(s, F0, x0, 8.6, 0.03, 1.8, 3.7, 0.06, TRIM);
      box(s, F0, x0, 8.6, 0.07, 1.25, 3.2, 0.04, '#1b2830');
      box(s, F0, x0 - 0.97, 8.6, 0.1, 0.56, 3.3, 0.06, GREEN); box(s, F0, x0 + 0.97, 8.6, 0.1, 0.56, 3.3, 0.06, GREEN);
      for (var sl = -1; sl <= 1; sl += 2) for (var sk = -1; sk <= 1; sk++) box(s, F0, x0 + sl * 0.97, 8.6 + sk * 1.0, 0.145, 0.4, 0.05, 0.02, '#193628');
      var bw = mid ? 3.6 : 2.0;
      box(s, F0, x0, 6.75, 0.34, bw, 0.14, 0.7, TRIM);
      rod(m, F0, [x0 - bw / 2 + 0.05, 7.8, 0.66], [x0 + bw / 2 - 0.05, 7.8, 0.66], 0.025, IRON, G.cyl6);
      for (var bb = -bw / 2 + 0.12; bb <= bw / 2 - 0.08; bb += mid ? 0.3 : 0.26) rod(m, F0, [x0 + bb, 6.82, 0.66], [x0 + bb, 7.8, 0.66], 0.016, IRON, G.cyl6);
      rod(m, F0, [x0 - bw / 2 + 0.05, 7.8, 0.66], [x0 - bw / 2 + 0.05, 7.8, 0.1], 0.025, IRON, G.cyl6); rod(m, F0, [x0 + bw / 2 - 0.05, 7.8, 0.66], [x0 + bw / 2 - 0.05, 7.8, 0.1], 0.025, IRON, G.cyl6);
      if (mid) {                                                                                // portal central con frontón sobre la cornisa
        s.addGeo(pedGeo(c), c.place(F0, x0, 12.95, 0.1, 3.4, 1.5, 0.5), TRIM);
        s.addGeo(pedGeo(c), c.place(F0, x0, 13.15, 0.42, 2.4, 1.0, 0.06), SHADE);
      }
    }
    box(g, F0, -L / 2 - 0.2, 6, -7, 0.1, 10, 11, WHITE);
    var hp = lp(F0, 0, 3, 0.8); c.halo(hp[0], hp[1], hp[2], '#ffd9a0');
  };

  // ------------------------------------------------------------------ plaza: monumento ecuestre y calcos de la Catedral en las peatonales
  function inlayTex(c) {
    return c.canvasTex(512, 512, function (g, w, h) {
      g.clearRect(0, 0, w, h);
      g.fillStyle = 'rgba(247,240,224,.22)'; g.fillRect(34, 34, w - 68, h - 68);               // piedra pálida (el borde del dibujo)
      g.fillStyle = 'rgba(120,104,80,.22)'; g.fillRect(34, 34, w - 68, 6); g.fillRect(34, h - 40, w - 68, 6); g.fillRect(34, 34, 6, h - 68); g.fillRect(w - 40, 34, 6, h - 68);
      var base = 440, cxm = w / 2;
      g.fillStyle = 'rgba(250,244,228,.72)';                                                    // silueta de la Catedral
      g.fillRect(cxm - 130, base - 150, 260, 150);                                              // frente
      g.fillRect(cxm - 160, base - 230, 62, 230); g.fillRect(cxm + 98, base - 230, 62, 230);    // torres
      g.beginPath(); g.moveTo(cxm - 160, base - 230); g.lineTo(cxm - 129, base - 285); g.lineTo(cxm - 98, base - 230); g.fill();
      g.beginPath(); g.moveTo(cxm + 98, base - 230); g.lineTo(cxm + 129, base - 285); g.lineTo(cxm + 160, base - 230); g.fill();
      g.beginPath(); g.moveTo(cxm - 60, base - 150); g.lineTo(cxm, base - 195); g.lineTo(cxm + 60, base - 150); g.fill();
      g.beginPath(); g.arc(cxm, base - 170, 62, PI, 0); g.fill(); g.fillRect(cxm - 12, base - 262, 24, 30);   // cúpula y linterna
      g.fillStyle = 'rgba(120,100,70,.35)'; g.beginPath(); g.moveTo(cxm - 30, base); g.lineTo(cxm - 30, base - 52); g.arc(cxm, base - 52, 30, PI, 0); g.lineTo(cxm + 30, base); g.fill();   // portal
    }, { text: false, aniso: 4 });
  }
  W.landmarks['cba-plaza'] = function (c, lm) {
    var F0 = c.frameAt(lm.x, lm.z, 0), s = c.b('landmark'), m = c.b('metal'), G = c.G, box = c.box, rod = c.rod;
    var GR = '#a89c86', GL = '#bcb09a', BR = '#5c4c33', BRG = '#6f8a66';
    box(s, F0, 0, 0.2, 0, 7.4, 0.4, 7.4, GR); box(s, F0, 0, 0.6, 0, 6.4, 0.4, 6.4, GL); box(s, F0, 0, 1.0, 0, 5.4, 0.4, 5.4, GR);
    box(s, F0, 0, 4.4, 0, 3.6, 6.4, 3.6, GL); box(s, F0, 0, 1.6, 0, 4.4, 0.8, 4.4, GR); box(s, F0, 0, 7.8, 0, 4.4, 0.5, 4.4, GR); box(s, F0, 0, 8.25, 0, 4.0, 0.4, 4.0, GL);
    for (var k = 0; k < 4; k++) { var Fk = turn(F0, k * PI / 2); box(m, Fk, 0, 4.6, 1.84, 2.0, 2.8, 0.12, BR); box(s, Fk, 0, 4.6, 1.8, 2.4, 3.2, 0.08, GR); box(m, Fk, 0, 4.6, 1.92, 0.9, 1.6, 0.06, '#7a6440'); }
    var y0 = 8.5, FS = turn(F0, PI / 2);                                                         // el caballo mira al este (hacia la plaza)
    function sp(x, y, z, w, h, d, color, rx, rz) { m.addGeo(G.sphere, c.place(FS, x, y, z, w, h, d, 0, rx || 0, rz || 0), color); }
    sp(0, y0 + 1.5, 0, 1.2, 1.4, 2.8, BR); sp(0, y0 + 1.6, 1.15, 1.1, 1.5, 1.3, BR); sp(0, y0 + 1.5, -1.0, 1.2, 1.5, 1.4, BR);
    rod(m, FS, [0, y0 + 2.0, 1.6], [0, y0 + 3.0, 2.2], 0.3, BR);
    sp(0, y0 + 3.2, 2.6, 0.42, 0.5, 1.0, BR, 0.5);
    for (var e = -1; e <= 1; e += 2) m.addGeo(G.cone4, c.place(FS, e * 0.14, y0 + 3.6, 2.25, 0.12, 0.28, 0.12), BR);
    [[-0.38, 1.2], [0.38, 1.2], [-0.38, -1.0], [0.38, -1.0]].forEach(function (lg, i) { rod(m, FS, [lg[0], y0 + 1.1, lg[1]], [lg[0], y0 + 0.1 + (i === 1 ? 0.45 : 0), lg[1] + (i === 1 ? 0.4 : 0)], 0.11, BR); });
    rod(m, FS, [0, y0 + 1.7, -1.6], [0, y0 + 0.4, -2.2], 0.1, '#4b3d28');
    box(m, FS, 0, y0 + 2.75, -0.1, 0.5, 1.1, 0.45, BRG); box(m, FS, 0, y0 + 2.8, -0.45, 0.8, 1.3, 0.08, BRG);
    sp(0, y0 + 3.65, -0.08, 0.3, 0.32, 0.3, '#6b5a3a'); sp(0, y0 + 3.95, -0.08, 0.75, 0.18, 0.34, '#4b3d28');
    rod(m, FS, [0.25, y0 + 3.2, 0.1], [0.8, y0 + 3.3, 0.8], 0.08, BR);
    for (var lx = -1; lx <= 1; lx += 2) rod(m, FS, [lx * 0.28, y0 + 2.3, 0.0], [lx * 0.45, y0 + 1.5, 0.3], 0.1, BRG);
    // calco de la Catedral en el piso de las dos peatonales (un solo draw call)
    if (typeof c.canvasTex === 'function') {
      var tex = inlayTex(c), b = new c.Builder();
      [[-42, 43], [-42, -43]].forEach(function (q) {
        var hw = 6.4, hl = 9.2, y = 0.03;
        b.quad([q[0] - hw, y, q[1] - hl], [q[0] - hw, y, q[1] + hl], [q[0] + hw, y, q[1] + hl], [q[0] + hw, y, q[1] - hl], '#ffffff', [[0, 0], [0, 1], [1, 1], [1, 0]]);
      });
      var mesh = b.build(c.track(new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })), { cast: false, receive: false });
      if (mesh) { mesh.renderOrder = 3; c.track(mesh.geometry); c.add(mesh); }
    }
  };

  // ------------------------------------------------------------------ La Cañada, sierras
  function waterTex(c) {
    return c.canvasTex(256, 256, function (g, w, h) {
      var gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#6f7a68'); gr.addColorStop(1, '#5c6858'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      var r = c.rng(9);
      for (var i = 0; i < 170; i++) {
        var x = r() * w, y = r() * h, l = 10 + r() * 28; g.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,.18)' : 'rgba(10,50,60,.2)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 2, x + l, y); g.stroke(); g.beginPath(); g.moveTo(x - w, y); g.quadraticCurveTo(x - w + l / 2, y - 2, x - w + l, y); g.stroke();
      }
    }, { text: false, repeat: true });
  }
  var SEGS = [[-112, -66], [-56, -11], [11, 56], [66, 112]], BR = [0, 61, -61];
  W.landmarks['cba-canada'] = function (c, lm) {
    var s = c.b('landmark'), sb = c.b('solid'), m = c.b('metal'), G = c.G, box = c.box, rod = c.rod, rnd = c.rng(hashStr('canada'));
    var CW = 78.5, CE = 91.5, STONE = ['#a79a82', '#9d9078', '#b0a38a', '#a39680'], COPE = '#cfc4ab', DARKA = '#2a2e2c';
    // paredes de piedra: sillares de 3 m, remate de piedra clara y nichos de arco en la cara interior
    SEGS.forEach(function (sg) {
      for (var z = sg[0]; z < sg[1] - 0.01; z += 3) {
        var len = Math.min(3, sg[1] - z), zc = z + len / 2, tone = STONE[Math.floor(rnd() * STONE.length)];
        box(sb, null, CW + 0.7, 0.75, zc, 1.4, 1.5, len - 0.06, tone); box(sb, null, CE - 0.7, 0.75, zc, 1.4, 1.5, len - 0.06, tone);
        box(sb, null, CW + 0.75, 1.58, zc, 1.5, 0.16, len, COPE); box(sb, null, CE - 0.75, 1.58, zc, 1.5, 0.16, len, COPE);
        if (len > 2.5 && Math.floor(z / 3) % 2 === 0) {
          arch(c, sb, null, CW + 1.5 + 0.01, 0.12, zc, 1.5, 1.05, 0.04, DARKA, PI / 2);   // nichos de arco (miran al agua)
          arch(c, sb, null, CE - 1.5 - 0.01, 0.12, zc, 1.5, 1.05, 0.04, DARKA, -PI / 2);
        }
      }
    });
    // agua en cuatro tramos (no pasa por debajo de los tableros)
    var wtex = waterTex(c); wtex.wrapS = wtex.wrapT = T.RepeatWrapping;
    var wb = new c.Builder();
    SEGS.forEach(function (sg) { wb.floor(CW + 1.5, sg[0], CE - 1.5, sg[1], 0.07, '#ffffff', 6); });
    var wm = wb.build(c.track(new T.MeshLambertMaterial({ map: wtex, color: '#b9bba8', emissive: '#23291f', emissiveIntensity: 0.3, name: 'agua' })), { cast: false, receive: false });
    if (wm) { c.track(wm.geometry); wm.renderOrder = 2; c.add(wm); c.onUpdate(function (dt) { wtex.offset.y += (dt || 0) * 0.03; wtex.offset.x += (dt || 0) * 0.004; }); }
    // puentes de arcos: parapetos de piedra con arcos ciegos, remate y bolas en las puntas
    BR.forEach(function (zc) {
      var edge = zc === 0 ? 11 : 5;   // medio ancho del tablero: 11 m (calzada) o 5 m (pasaje)
      [-1, 1].forEach(function (sd) {
        var zz = zc + sd * (edge + 0.6), F = c.frameAt(85, zz, sd > 0 ? 0 : PI);
        box(sb, null, 85, 0.6, zz, 13, 1.2, 1.2, '#b3a68d'); box(sb, null, 85, 1.27, zz, 13.2, 0.14, 1.4, COPE);
        for (var ax = -5.6; ax <= 5.7; ax += 2.2) {
          arch(c, sb, F, ax, 0.1, 0.62, 1.8, 1.0, 0.04, DARKA);
          box(sb, F, ax + 1.1, 0.6, 0.64, 0.4, 1.1, 0.06, '#c4b89f');
        }
        [-6.1, 6.1].forEach(function (px) { box(sb, null, 85 + px, 1.5, zz, 0.7, 0.5, 0.9, COPE); sb.addGeo(G.sphere, c.place(null, 85 + px, 1.95, zz, 0.55, 0.55, 0.55), COPE); });
      });
    });
    // lámparas y barandas bajas sobre los muros del canal, en los tramos sin tableros (decorativo, dentro del bloque del canal)
    SEGS.forEach(function (sg) { [CW + 0.5, CE - 0.5].forEach(function (x) { [sg[0] + 2, sg[1] - 2].forEach(function (z) { rod(m, null, [x, 1.6, z], [x, 2.5, z], 0.05, '#2b2e30'); sb.addGeo(G.sphere, c.place(null, x, 2.62, z, 0.3, 0.3, 0.3), '#efe4c4'); }); }); });
    // sierras: dos bandas de cerros en el horizonte, las más altas al oeste
    var hb = new c.Builder(), N = 110, cxm = 30, czm = 0;
    [[590, 1.0, '#6f8a6a', '#9fae98', 0], [606, 1.28, '#86a08a', '#b4bfae', 1.7]].forEach(function (L) {
      var R = L[0], K = L[1], hp = L[4];
      var hgt = function (a) {
        var west = 0.5 + 0.5 * Math.cos(a - PI), h = 20 + 85 * west * west + 36 * Math.sin(a * 3 + 1 + hp) + 22 * Math.sin(a * 7 + 2 + hp) + 12 * Math.sin(a * 17 + hp);
        return Math.max(16, h) * K;
      };
      for (var i = 0; i < N; i++) {
        var a0 = i / N * PI * 2, a1 = (i + 1) / N * PI * 2, h0 = hgt(a0), h1 = hgt(a1), x0 = cxm + Math.cos(a0) * R, z0 = czm + Math.sin(a0) * R, x1 = cxm + Math.cos(a1) * R, z1 = czm + Math.sin(a1) * R;
        var top = c.col(L[2]), bot = c.col(L[3]);
        hb.quad([x0, -6, z0], [x1, -6, z1], [x1, h1, z1], [x0, h0, z0], null, undefined, [bot, bot, top, top]);
      }
    });
    var hm = hb.build(c.track(new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide })), { cast: false, receive: false });
    if (hm) { hm.renderOrder = -950; c.track(hm.geometry); c.add(hm); }
  };

  // ------------------------------------------------------------------ vidrieras Vans, avisos y datos por id de nivel
  W.cityLook[ID] = {
    surfaces: { sidewalk: '#dbd5c8', asphalt: '#5a5754', base: '#625f5b' },
    palette: { classic: PAL_E.concat(PAL_W), theater: PAL_E },
    screens: [],
  };
  W.photoGroundCfg[ID] = {
    asphalt: { f: 'asfalto', m: 3.2, color: '#c6c3be', k: 2.17, n: 0.6 }, base: { f: 'asfalto', m: 4.5, color: '#c0bdb8', k: 1.98, n: 0.5 },
    sidewalk: { f: 'vereda', m: 3, color: '#e9e2d2', k: 2.13, n: 0.6 }, plaza: { f: 'plaza', m: 3.4, color: '#efe7d4', k: 2.18, n: 0.6 }, grass: { f: 'pasto', m: 3, color: '#c9de98', k: 1.7, n: 0.6 },
  };
  W.curbCfg[ID] = { c: ['#bdb5a2', '#b0a894'], gutter: '#3a3836', w: 0.3 };
  W.streetMix[ID] = ['tipa-cba', 'jacaranda', 'palo-borracho', 'algarrobo'];
  W.birds[ID] = { pigeons: 26, r0: 5, dr: 3.5, at: { x: -34, z: 0 } };
  W.shopsCfg = W.shopsCfg || {};
  W.shopsCfg[ID] = { flagship: { x: 48, z: 24 }, cycle: ['vans', 'cafe', 'skate', 'libreria', 'vans', 'farmacia', 'kiosco', 'skate'] };
  W.promoSpots = W.promoSpots || {};
  W.promoSpots[ID] = {
    posters: [{ x: -35, z: 70, rot: -PI / 2, y: 7.5 }, { x: 30, z: -70, rot: PI / 2, y: 7.5 }, { x: 66, z: 90, rot: PI / 2, y: 7.5 }, { x: 104, z: -20, rot: -PI / 2, y: 7.5 }],
    store: { x: 128, z: 11, rot: PI, w: 12 },
  };
  W.aFrameSpots = W.aFrameSpots || {};
  if (!W.aFrameSpots[ID]) W.aFrameSpots[ID] = [];
})();
