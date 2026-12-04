// Vans Spot · Los Ángeles (Venice Beach) — piezas propias de la ciudad, registradas en VS_World.
// Cargar DESPUÉS de js/render/world.js. No toca world.js: usa sus registros y, donde falta algo, lo resuelve acá encima de THREE.
//   VS_World.landmarks['venice-beach']     mar + espuma + brillo del sol, muelle de Santa Monica con rueda de la fortuna, palmeras
//                                          instanciadas, farolas, sombrillas, pintura de bici-senda y de Muscle Beach, skyline propio
//   VS_World.landmarks['venice-skatepark'] rueda Vans de damero en el piso del skatepark, cartel "VENICE SKATE PARK", curvas de la snake run
//   VS_World.landmarks['venice-sign']      arco/cartel luminoso VENICE sobre Windward Ave
//   VS_World.facades.venice / .sea         casitas de colores de Venice (el estilo 'sea' no dibuja nada: es el mar)
//   VS_World.models: vans-popup, lifeguard, foodstand, weights, gwall (pared de grafiti), trash
//   VS_World.trees: ficus, palm-fan · VS_World.surfaceStyles: sand, concrete, bikepath, boardwalk
// Datos del nivel que lee: level.ocean.edge, level.decor.palms / .poles, colliders con model.
(function () {
  'use strict';
  const W = window.VS_World, T = window.THREE;
  if (!W || !T || !W.landmarks) return;
  const PI = Math.PI;
  const FOG_DEFAULT = '#e8dcc4';

  // ------------------------------------------------------------------ registros simples
  Object.assign(W.surfaceStyles, {
    sand: { tex: 'grass', tile: 6, color: '#f2dfb8' },
    concrete: { tex: 'plaza', tile: 4.2, color: '#a4a4a4' },
    bikepath: { tex: 'plaza', tile: 5, color: '#a9a49b' },
    boardwalk: { tex: 'plaza', tile: 2.8, color: '#c4beb2' },
  });
  W.trees.ficus = { trunk: '#7a6a58', canopy: ['#2f6b34', '#3d7d3c', '#2a5e30', '#4a8a41'], height: 3.8, spread: 3.1 };
  W.trees['palm-fan'] = { trunk: '#8a7660', canopy: ['#3f7f35', '#4d8f3a', '#356f2f'], height: 7.5, spread: 1.3 };

  // ------------------------------------------------------------------ utilidades locales
  const _v = new T.Vector3();
  const lp = (F, x, y, z) => { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; };
  // quad en el marco local F (x a lo largo, y arriba, z hacia afuera)
  const fq = (b, F, x0, y0, x1, y1, z, color, uvs) => b.quad(lp(F, x0, y0, z), lp(F, x1, y0, z), lp(F, x1, y1, z), lp(F, x0, y1, z), color, uvs);
  const rowUV = (i, n) => { const v1 = 1 - i / n, v0 = 1 - (i + 1) / n; return [[0, v0], [1, v0], [1, v1], [0, v1]]; };
  const sUV = (i) => rowUV(i, 16);
  const hazy = (hex, amt, fogHex) => new T.Color(hex).lerp(new T.Color(fogHex || FOG_DEFAULT), amt);
  const safe = (name, fn) => (...a) => { try { return fn(...a); } catch (e) { console.error('[los-angeles] ' + name, e); } };

  // ------------------------------------------------------------------ estado por nivel cargado
  const SHOP_ROWS = [
    ['VENICE SURF SHOP', '#1f6f8b', '#ffe9a8'], ['TACOS · CERVEZA', '#e0452f', '#fff3d6'], ['POKE BOWL', '#2b8c7b', '#ffffff'], ['SKATE & SURF', '#111111', '#ffd23f'],
    ['PIZZA SLICE', '#f2c230', '#7a1f1f'], ['INK · TATTOO', '#1c1c24', '#ff5ea8'], ['SUNGLASSES', '#f4f1e8', '#1a1a1a'], ['ICE CREAM', '#f7a8c8', '#5a2a4a'],
    ['VINTAGE', '#6a4c93', '#ffe7a1'], ['BIKE RENTAL', '#2a9d8f', '#ffffff'], ['JUICE BAR', '#f4a261', '#2b4a2f'], ['ART GALLERY', '#e9e4d8', '#222222'],
    ['T-SHIRTS', '#d3202f', '#ffffff'], ['LIFEGUARD', '#e0452f', '#ffffff'], ['VENICE SKATE PARK', '#111111', '#ffffff'], ['VANS', '#d3202f', '#ffffff'],
  ];
  const STREET_ROWS = ['OCEAN FRONT WALK', 'WINDWARD AVE', 'MARKET ST', 'MAIN ST'];

  function drawShopAtlas(c) {
    return (g, w, h) => {
      const rh = h / 16;
      SHOP_ROWS.forEach(([t, bg, fg], i) => {
        const y = i * rh;
        g.fillStyle = bg; g.fillRect(0, y, w, rh);
        g.strokeStyle = fg; g.globalAlpha = 0.55; g.lineWidth = 5; g.strokeRect(8, y + 8, w - 16, rh - 16); g.globalAlpha = 1;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (i === 15) {                                                   // tienda Vans: logo + Venice
          const lw = 330; W.drawVansLogo(g, 36, y + (rh - lw * 0.4424) / 2, lw, { fg: 'white' });
          g.fillStyle = '#fff'; g.font = '76px ' + c.FONT; g.fillText('VENICE BEACH', 690, y + rh / 2 + 3, 560);
        } else if (i === 14) {                                            // cartel del skatepark con damero
          for (let k = 0; k < 34; k++) { g.fillStyle = k % 2 ? '#fff' : '#d3202f'; g.fillRect(14 + k * 29.4, y + 14, 29.4, 14); g.fillRect(14 + k * 29.4, y + rh - 28, 29.4, 14); }
          g.fillStyle = '#fff'; g.font = '82px ' + c.FONT; g.fillText(t, w / 2, y + rh / 2, 940);
        } else {
          g.fillStyle = fg; g.font = '88px ' + c.FONT; g.fillText(t, w / 2, y + rh / 2 + 4, 940);
        }
      });
    };
  }
  function drawStreetAtlas(c) {
    return (g, w, h) => {
      const rh = h / 4;
      STREET_ROWS.forEach((t, i) => {
        const y = i * rh; g.fillStyle = '#1f7a3b'; g.fillRect(0, y, w, rh);
        g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(5, y + 5, w - 10, rh - 10);
        g.fillStyle = '#fff'; g.font = '54px ' + c.FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, w / 2, y + rh / 2 + 2, w - 40);
      });
    };
  }
  // 4 paneles de arte original (skate / Vans / Venice), 2048 x 256 cada uno
  function drawArtAtlas(c) {
    return (g, w, h) => {
      const ph = h / 4, FONT = c.FONT;
      const drips = (r, x0, x1, y, col, n) => { g.strokeStyle = col; g.lineCap = 'round'; for (let k = 0; k < n; k++) { const x = x0 + r() * (x1 - x0); g.lineWidth = 3 + r() * 5; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 8 + r() * 36); g.stroke(); } };
      const spray = (r, col, n) => { g.fillStyle = col; for (let k = 0; k < n; k++) { g.globalAlpha = 0.1 + r() * 0.3; g.beginPath(); g.arc(r() * w, r() * ph, 1 + r() * 3, 0, 7); g.fill(); } g.globalAlpha = 1; };
      const outlined = (t, x, y, size, fill, line, maxW) => { g.font = size + 'px ' + FONT; g.lineJoin = 'round'; g.lineWidth = size * 0.12; g.strokeStyle = line; g.strokeText(t, x, y, maxW); g.fillStyle = fill; g.fillText(t, x, y, maxW); };
      for (let i = 0; i < 4; i++) {
        const r = c.rng(300 + i); g.save(); g.translate(0, i * ph); g.beginPath(); g.rect(0, 0, w, ph); g.clip(); g.textAlign = 'center'; g.textBaseline = 'middle';
        if (i === 0) {                                                     // atardecer de Venice
          const gr = g.createLinearGradient(0, 0, 0, ph); gr.addColorStop(0, '#ff7e5f'); gr.addColorStop(0.55, '#feb47b'); gr.addColorStop(1, '#8e5aa8'); g.fillStyle = gr; g.fillRect(0, 0, w, ph);
          g.fillStyle = '#ffd166'; g.beginPath(); g.arc(1130, 150, 84, 0, 7); g.fill();
          for (let k = 0; k < 5; k++) { g.strokeStyle = k % 2 ? '#1d6f8f' : '#35b0c4'; g.lineWidth = 9; g.beginPath(); for (let x = 0; x <= w; x += 16) g.lineTo(x, 190 + k * 15 + Math.sin(x / 50 + k) * 8); g.stroke(); }
          for (const px of [160, 1830]) { g.strokeStyle = '#2a1a3a'; g.lineWidth = 9; g.beginPath(); g.moveTo(px, 256); g.quadraticCurveTo(px + 30, 130, px + 8, 50); g.stroke(); for (let k = 0; k < 7; k++) { const a = -PI / 2 + (k - 3) * 0.5; g.lineWidth = 6; g.beginPath(); g.moveTo(px + 8, 50); g.quadraticCurveTo(px + 8 + Math.cos(a) * 60, 50 + Math.sin(a) * 60 - 12, px + 8 + Math.cos(a) * 100, 50 + Math.sin(a) * 100 + 28); g.stroke(); } }
          outlined('VENICE', 560, 100, 176, '#fff', '#c2185b', 640);
          g.save(); g.translate(1660, 130); g.rotate(-0.35); g.fillStyle = '#111'; g.beginPath(); g.roundRect ? g.roundRect(-150, -26, 300, 52, 26) : g.rect(-150, -26, 300, 52); g.fill(); g.fillStyle = '#d3202f'; g.fillRect(-60, -26, 18, 52); g.fillRect(40, -26, 18, 52); g.restore();
          drips(r, 380, 760, 150, '#fff', 8); spray(r, '#fff', 90);
        } else if (i === 1) {                                              // damero + ojos
          g.fillStyle = '#16b5c9'; g.fillRect(0, 0, w, ph);
          for (let y = 0; y < 8; y++) for (let x = 0; x < 22; x++) { g.fillStyle = (x + y) % 2 ? '#fff' : '#111'; g.fillRect(1260 + x * 36, y * 32, 36, 32); }
          for (const [ex, ey] of [[210, 120], [420, 140], [640, 112]]) { g.fillStyle = '#fff'; g.beginPath(); g.ellipse(ex, ey, 74, 58, 0, 0, 7); g.fill(); g.lineWidth = 8; g.strokeStyle = '#111'; g.stroke(); g.fillStyle = '#d3202f'; g.beginPath(); g.arc(ex + 14, ey + 4, 26, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(ex + 16, ey + 4, 11, 0, 7); g.fill(); }
          outlined('OFF THE WALL', 1000, 196, 100, '#ffe14a', '#111', 780);
          drips(r, 780, 1200, 230, '#ffe14a', 8); spray(r, '#111', 80);
        } else if (i === 2) {                                              // formas + SKATE
          g.fillStyle = '#f3e9d6'; g.fillRect(0, 0, w, ph);
          const cols = ['#d3202f', '#111', '#1d6fb8', '#f2c230', '#2b8c7b', '#e86fa8'];
          for (let k = 0; k < 20; k++) { g.fillStyle = cols[k % cols.length]; const x = r() * w, y = r() * ph, s = 30 + r() * 70; g.beginPath(); if (k % 3 === 0) g.arc(x, y, s / 2, 0, 7); else if (k % 3 === 1) { g.moveTo(x, y - s / 2); g.lineTo(x + s / 2, y + s / 2); g.lineTo(x - s / 2, y + s / 2); g.closePath(); } else g.rect(x - s / 2, y - s / 2, s, s * 0.7); g.fill(); }
          outlined('SKATE', 430, 130, 200, '#f2c230', '#111', 600); outlined('VENICE', 1230, 130, 200, '#fff', '#d3202f', 700); outlined('BEACH', 1760, 130, 150, '#1d6fb8', '#fff', 400);
          drips(r, 200, 1900, 205, '#111', 14); spray(r, '#111', 70);
        } else {                                                           // neón nocturno
          g.fillStyle = '#1b1b2f'; g.fillRect(0, 0, w, ph);
          const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#ff3cac'); gr.addColorStop(0.5, '#784ba0'); gr.addColorStop(1, '#2b86c5'); g.globalAlpha = 0.5; g.fillStyle = gr; g.fillRect(0, 0, w, ph); g.globalAlpha = 1;
          outlined('WAVES · WHEELS · VANS', 1024, 120, 150, '#fff6a8', '#ff3cac', 1700);
          for (let k = 0; k < 14; k++) { g.strokeStyle = ['#7ee0ff', '#ffe14a', '#ff6ec7'][k % 3]; g.lineWidth = 6; g.beginPath(); const x = 80 + k * 140; g.moveTo(x, 214); g.lineTo(x + 30, 236); g.lineTo(x + 60, 214); g.stroke(); }
          drips(r, 220, 1800, 170, '#ff3cac', 16); spray(r, '#fff', 100);
        }
        g.restore();
      }
    };
  }

  // Materiales + builders de la ciudad (uno por nivel cargado). Se vuelcan a la escena justo antes de c.flush().
  function LA(c) {
    if (c.__la) return c.__la;
    const A = c.__la = { shop: new c.Builder(), art: new c.Builder(), street: new c.Builder(), paint: new c.Builder(), beach: new c.Builder() };
    A.shopTex = c.canvasTex(1024, 2048, drawShopAtlas(c), { text: true });
    A.artTex = c.canvasTex(2048, 1024, drawArtAtlas(c), { text: true });
    A.streetTex = c.canvasTex(1024, 256, drawStreetAtlas(c), { text: true });
    const orig = c.flush;
    c.flush = function () {
      try { finish(c, A); } catch (e) { console.error('[los-angeles] finish', e); }
      return orig.apply(c, arguments);
    };
    return A;
  }
  function addMesh(c, b, mat, o) {
    if (!b || !b.n) return null;
    const m = b.build(mat, o); if (!m) return null;
    c.track(m.geometry); c.track(mat); c.add(m); return m;
  }
  function finish(c, A) {
    const lv = c.level;
    addMesh(c, A.shop, new T.MeshBasicMaterial({ map: A.shopTex, toneMapped: false }), { cast: false, receive: false });
    addMesh(c, A.art, new T.MeshBasicMaterial({ map: A.artTex, toneMapped: false }), { cast: false, receive: false });
    addMesh(c, A.street, new T.MeshBasicMaterial({ map: A.streetTex, toneMapped: false, side: T.DoubleSide }), { cast: false, receive: false });
    addMesh(c, A.paint, new T.MeshLambertMaterial({ vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { renderOrder: -380, cast: false });
    addMesh(c, A.beach, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), { cast: true });
    // el relleno de ciudad lejana no puede quedar dentro del mar: se recortan sus triángulos al oeste de la costa
    const edge = lv.ocean && lv.ocean.edge != null ? lv.ocean.edge : null;
    if (edge != null) for (const key of ['farC', 'farM', 'farSolid']) cullBuilder(c.b(key), edge + 6);
  }
  // saca de un Builder fusionado los triángulos cuyo centro cae en x < xMax
  function cullBuilder(b, xMax) {
    if (!b || !b.n) return;
    const P = b.pos, N = b.nor, U = b.uv, C = b.col, H = b.ph, I = b.idx, map = new Int32Array(b.n).fill(-1);
    const np = [], nn = [], nu = [], nc = [], nh = [], ni = []; let n = 0;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t], bb = I[t + 1], cc = I[t + 2];
      if ((P[a * 3] + P[bb * 3] + P[cc * 3]) / 3 < xMax) continue;
      for (const v of [a, bb, cc]) {
        if (map[v] < 0) { map[v] = n++; np.push(P[v * 3], P[v * 3 + 1], P[v * 3 + 2]); nn.push(N[v * 3], N[v * 3 + 1], N[v * 3 + 2]); nu.push(U[v * 2], U[v * 2 + 1]); nc.push(C[v * 3], C[v * 3 + 1], C[v * 3 + 2]); nh.push(H[v]); }
        ni.push(map[v]);
      }
    }
    b.pos = np; b.nor = nn; b.uv = nu; b.col = nc; b.ph = nh; b.idx = ni; b.n = n;
  }

  // ------------------------------------------------------------------ fachadas
  const PAL = ['#f4d9a6', '#f2b8a0', '#9fd3c7', '#e9c46a', '#f0a6ca', '#b8d8f0', '#f7e3c3', '#e6a15c', '#8fc9b4', '#d9c2f0', '#f6e27a'];
  const AWN = [['#d3202f', '#ffffff'], ['#1f6f8b', '#f4f1e8'], ['#2b8c7b', '#ffffff'], ['#f2c230', '#ffffff'], ['#111111', '#f4f1e8']];
  W.facades.sea = function () { /* mar: no se dibuja nada */ };
  W.facades.venice = safe('facade', function (c, lot, fr) {
    const A = LA(c), rnd = lot.rnd, H = lot.h, r = lot, sb = c.b('solid'), gb = c.b('glow');
    const color = c.jitter(c.pick(rnd, PAL), rnd, 0.02, 0.06, 0.04), trim = new T.Color(color).lerp(new T.Color('#ffffff'), 0.55), dark = new T.Color(color).multiplyScalar(0.72);
    sb.wall(r.x2, r.z1, r.x1, r.z1, 0, H, color); sb.wall(r.x1, r.z2, r.x2, r.z2, 0, H, color);
    sb.wall(r.x2, r.z2, r.x2, r.z1, 0, H, color); sb.wall(r.x1, r.z1, r.x1, r.z2, 0, H, color);
    const cx = (r.x1 + r.x2) / 2, cz = (r.z1 + r.z2) / 2, w = r.x2 - r.x1, d = r.z2 - r.z1;
    sb.floor(r.x1, r.z1, r.x2, r.z2, H, '#8d867c');
    c.box(sb, null, cx, H + 0.3, r.z1 + 0.15, w, 0.6, 0.3, trim); c.box(sb, null, cx, H + 0.3, r.z2 - 0.15, w, 0.6, 0.3, trim);
    c.box(sb, null, r.x1 + 0.15, H + 0.3, cz, 0.3, 0.6, d, trim); c.box(sb, null, r.x2 - 0.15, H + 0.3, cz, 0.3, 0.6, d, trim);
    c.box(sb, null, cx + (rnd() - 0.5) * (w - 4), H + 0.9, cz + (rnd() - 0.5) * (d - 4), 2.2, 1.2, 1.6, '#c9ccc9');                 // aire acondicionado
    if (rnd() < 0.5) c.cyl(sb, null, cx + (rnd() - 0.5) * (w - 5), H + 1.4, cz + (rnd() - 0.5) * (d - 5), 1.0, 2.2, '#a7773f', c.G.cyl16);   // tanque de agua de madera
    if (rnd() < 0.3) { c.box(sb, null, cx, H + 1.4, cz, Math.min(5, w - 3), 2.2, Math.min(5, d - 3), trim); c.box(sb, null, cx, H + 2.6, cz, Math.min(5.4, w - 2.6), 0.2, Math.min(5.4, d - 2.6), dark); }   // casilla de la escalera
    if (!fr) return;
    const F = fr.F, L = fr.L;
    // cornisa y zócalo
    c.box(sb, F, 0, H - 0.15, 0.2, L, 0.3, 0.4, trim);
    const mural = lot.onPlay && H >= 9.5 && rnd() < 0.3 && L > 7;
    if (mural) { fq(A.art, F, -L / 2 + 0.4, 4.7, L / 2 - 0.4, H - 0.7, 0.06, '#ffffff', rowUV(Math.floor(rnd() * 4), 4)); c.box(sb, F, 0, H - 0.6, 0.08, L - 0.6, 0.1, 0.1, trim); }
    // ventanas de los pisos altos (balcón en algunas)
    const n = Math.max(1, Math.floor((L - 1.2) / 3.0)), step = (L - 1.2) / n;
    for (let y = 4.9; !mural && y + 1.9 < H - 0.5; y += 3.2) {
      for (let k = 0; k < n; k++) {
        const x = -L / 2 + 0.6 + step * (k + 0.5), lit = rnd() < 0.3;
        c.box(sb, F, x, y + 0.9, 0.05, 1.3, 1.9, 0.1, trim);
        if (W.windowGlass) W.windowGlass(c, F, x - 0.5, y + 0.1, x + 0.5, y + 1.7, 0.11); else fq(lit ? gb : sb, F, x - 0.5, y + 0.1, x + 0.5, y + 1.7, 0.11, lit ? '#ffd98f' : '#2a3f52');
        if (lot.onPlay) { c.box(sb, F, x, y + 1.92, 0.12, 1.5, 0.14, 0.2, trim); c.box(sb, F, x, y - 0.02, 0.14, 1.5, 0.1, 0.24, trim); c.box(sb, F, x, y + 0.5, 0.125, 0.04, 0.8, 0.03, trim); }
        c.box(sb, F, x, y + 0.9, 0.12, 1.1, 0.06, 0.04, trim);
        if (lot.onPlay && rnd() < 0.35) { c.box(sb, F, x, y + 0.05, 0.55, 1.5, 0.1, 1.0, trim); c.box(sb, F, x, y + 0.6, 1.0, 1.5, 0.06, 0.06, '#262a2d'); }   // balconcito con baranda
      }
    }
    // molduras de piso, pilastras, caño de bajada y medianeras con ventanas
    for (let y = 4.55; y < H - 1; y += 3.2) c.box(sb, F, 0, y, 0.06, L, 0.12, 0.14, trim);
    for (const sx of [-1, 1]) c.box(sb, F, sx * (L / 2 - 0.14), H / 2, 0.07, 0.28, H, 0.16, trim);
    c.rod(c.b('metal'), F, [L / 2 - 0.5, 0.2, 0.16], [L / 2 - 0.5, H - 0.2, 0.16], 0.05, '#8d8a84');
    if (fr.sideWin !== 0) { const al = lot.front === 'W' || lot.front === 'E';
      for (const s of [-1, 1]) { const sx = al ? cx : (s < 0 ? r.x1 : r.x2), sz = al ? (s < 0 ? r.z1 : r.z2) : cz, SF = c.frameAt(sx, sz, al ? (s < 0 ? Math.PI : 0) : s * Math.PI / 2), SL = al ? w : d;
        for (let y = 4.9; y + 1.9 < H - 0.4; y += 3.2) for (let x = -SL / 2 + 2; x < SL / 2 - 1.4; x += 3.4) { c.box(sb, SF, x, y + 0.8, 0.04, 1.2, 1.7, 0.1, trim); if (W.windowGlass) W.windowGlass(c, SF, x - 0.46, y + 0.08, x + 0.46, y + 1.52, 0.1); } } }
    if (!lot.onPlay) return;
    // planta baja: vidriera iluminada, toldo a rayas y cartel
    const gw = L - 1.6, hue = c.pick(rnd, ['#ffe2b0', '#ffd9a0', '#fff0c8', '#f6d6c0']);
    c.box(sb, F, 0, 2.2, 0.04, L - 0.4, 4.4, 0.08, dark);
    W.shopGlass(c, F, -gw / 2, 0.4, gw / 2, 2.9, 0.09, hue);
    for (let x = -gw / 2; x <= gw / 2 + 0.01; x += 3.0) c.box(sb, F, x, 1.65, 0.12, 0.16, 2.6, 0.1, '#1c1c1c');
    const [ca, cb] = c.pick(rnd, AWN), aw = gw - 0.4, ns = Math.max(4, Math.round(aw / 0.55)), sw = aw / ns;
    for (let k = 0; k < ns; k++) { const x0 = -aw / 2 + k * sw; sb.quad(lp(F, x0, 3.35, 0.08), lp(F, x0 + sw, 3.35, 0.08), lp(F, x0 + sw, 2.8, 1.5), lp(F, x0, 2.8, 1.5), k % 2 ? cb : ca); }
    const sg = Math.min(L - 1.2, 5.6), row = Math.floor(rnd() * 13);
    fq(A.shop, F, -sg / 2, 3.5, sg / 2, 4.5, 0.12, '#ffffff', sUV(row));
    for (const sx of [-1, 1]) c.box(sb, F, sx * sg / 2, 3.95, 0.1, 0.1, 1.0, 0.1, '#222');
    if (rnd() < 0.5) { const p = lp(F, 0, 2.6, 0.8); c.halo(p[0], p[1], p[2], '#ffd9a0'); }
  });

  // ------------------------------------------------------------------ modelos de colliders
  // Local Vans del Boardwalk: el mismo frente que el resto de las ciudades (W.vansStore: cartel rojo Off The Wall, vidriera con zapatillas,
  // entrada con pared waffle) sobre una casita de Venice: revoque claro, franja roja, deck de madera, tablas de surf y guirnalda de luces.
  W.models['vans-popup'] = safe('vans-popup', function (c, k) {
    const A = LA(c), F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), w = k.w, d = k.d, zf = d / 2, D = 0.85, H = 5.2, WALL = '#efe6d2', RED = '#d3202f';
    c.box(sb, F, 0, H / 2, -D / 2, w, H, d - D, WALL);                                                              // cuerpo (el frente lo arma vansStore)
    c.box(sb, F, 0, 4.25, -D / 2 - 0.02, w + 0.05, 0.42, d - D + 0.06, RED);                                        // franja roja que da la vuelta
    c.box(sb, F, 0, H + 0.06, -D / 2, w + 0.3, 0.12, d - D + 0.3, '#2a2c2e'); c.box(sb, F, -w * 0.2, H + 0.4, -0.6, w * 0.3, 0.6, d * 0.3, '#c9ccc9');
    const Fs = new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeTranslation(0, 0, zf - D)), p0 = lp(Fs, 0, 0, 0), p1 = lp(Fs, 0, 0, 1);
    if (W.vansStore) W.vansStore(c, { rnd: c.rng(4242) }, { F: Fs, L: w, x: p0[0], z: p0[2], n: [p1[0] - p0[0], p1[2] - p0[2]] }, c.rng(4243), false, { wall: WALL, lite: true });
    c.box(sb, F, 0, 0.04, zf + 0.9, w + 1.0, 0.08, 1.7, '#7a5638');                                                // deck de madera
    for (let i = 0; i <= 4; i++) c.box(sb, F, -w / 2 - 0.5 + i * (w + 1.0) / 4, 0.085, zf + 0.9, 0.03, 0.01, 1.7, '#5f4129');
    for (const sx of [-1, 1]) {                                                                                    // cartel VANS · VENICE BEACH en los dos laterales
      const Fb = new T.Matrix4().multiplyMatrices(F, c.frameAt(sx * (w / 2 + 0.03), -D / 2, sx * PI / 2));
      c.box(sb, Fb, 0, 3.2, 0, 4.5, 0.66, 0.04, '#17181a'); fq(A.shop, Fb, -2.16, 2.93, 2.16, 3.47, 0.03, '#ffffff', sUV(15));
    }
    [['#f2c230', '#d3202f'], ['#1f6f8b', '#f4f1e8'], ['#f4f1e8', '#111111']].forEach(([a, b], i) => {                  // tablas de surf contra el lateral
      const z = zf - 1.5 - i * 0.62, x = w / 2 + 0.1 + i * 0.015;
      c.box(sb, F, x, 1.2, z, 0.07, 2.0, 0.46, a); c.box(sb, F, x, 2.32, z, 0.07, 0.26, 0.32, a); c.box(sb, F, x + 0.005, 1.2, z, 0.075, 2.0, 0.07, b);
    });
    for (let i = 0, n = Math.round(w / 0.55); i <= n; i++) { const t = i / n, x = -w / 2 + t * w, sag = Math.sin((t * 3 % 1) * PI) * 0.16;   // guirnalda de luces
      c.box(gb, F, x, 3.93 - sag * 0.5, zf + 0.9, 0.075, 0.075, 0.075, i % 3 ? '#ffe9a8' : '#ff8a7a'); }
    const p2 = lp(F, 0, 4.6, zf + 0.5); c.halo(p2[0], p2[1], p2[2], '#ff5a5a');
  });

  W.models.lifeguard = safe('lifeguard', function (c, k) {
    const A = LA(c), F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), mb = c.b('metal'), gb = c.b('glow');
    const wood = '#b98b5e', white = '#f6f1e6', red = '#e0452f';
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) c.rod(sb, F, [sx * 1.3, 0, sz * 1.3], [sx * 1.05, 2.6, sz * 1.05], 0.1, wood);
    for (const sz of [-1, 1]) { c.rod(sb, F, [-1.3, 0.5, sz * 1.3], [1.05, 2.4, sz * 1.05], 0.045, wood); c.rod(sb, F, [1.3, 0.5, sz * 1.3], [-1.05, 2.4, sz * 1.05], 0.045, wood); }
    c.box(sb, F, 0, 2.66, 0, 3.0, 0.14, 3.0, '#d8cdb8');
    c.box(sb, F, 0, 3.7, -0.15, 2.3, 2.0, 2.2, white); c.box(sb, F, 0, 2.95, -0.15, 2.34, 0.55, 2.24, red);
    c.box(sb, F, 0, 4.85, -0.15, 3.0, 0.14, 2.9, red); c.box(sb, F, 0, 4.78, -0.15, 2.6, 0.1, 2.5, '#ffffff');
    fq(sb, F, -0.9, 3.5, 0.9, 4.4, 0.97, '#26394a'); fq(gb, F, -0.8, 3.6, -0.1, 4.3, 0.98, '#8fd3ff');
    fq(A.shop, F, -0.95, 2.97, 0.95, 3.45, 0.98, '#ffffff', sUV(13));
    c.box(sb, F, 0, 2.95, 1.45, 3.0, 0.9, 0.06, '#d8cdb8');
    for (let i = 0; i < 6; i++) c.rod(sb, F, [-1.4 - i * 0.05, 0.4 * i + 0.1, -1.5], [-1.4 - i * 0.05, 0.4 * i + 0.1, -1.1], 0.05, wood);   // escalera atrás
    c.rod(mb, F, [1.3, 4.9, -1.4], [1.3, 6.8, -1.4], 0.04, '#9aa0a3');
    fq(sb, F, 1.3, 6.1, 2.3, 6.75, -1.4, '#d3202f'); sb.quad(lp(F, 2.3, 6.1, -1.4), lp(F, 1.3, 6.1, -1.4), lp(F, 1.3, 6.75, -1.4), lp(F, 2.3, 6.75, -1.4), '#d3202f');   // bandera
    c.box(sb, F, -0.4, 0.2, 1.55, 1.8, 0.28, 0.5, '#e0452f');                                                          // tabla de rescate
  });

  W.models.foodstand = safe('foodstand', function (c, k) {
    const A = LA(c), F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), zf = k.d / 2;
    const info = { TACOS: ['#e0452f', 1], POKE: ['#2b8c7b', 2], 'ICE CREAM': ['#f7a8c8', 7], 'JUICE BAR': ['#f4a261', 10] }[k.sign] || ['#f2c230', 3];
    c.box(sb, F, 0, 1.1, 0, k.w, 2.2, k.d, info[0]);
    c.box(sb, F, 0, 2.3, 0.1, k.w + 0.4, 0.16, k.d + 0.6, '#f4f1e8');
    fq(sb, F, -1.1, 0.95, 1.1, 2.0, zf + 0.02, '#1c1c1c'); fq(gb, F, -1.0, 1.05, 1.0, 1.95, zf + 0.03, '#ffe0a8');
    c.box(sb, F, 0, 0.98, zf + 0.25, 2.5, 0.1, 0.5, '#8a5a32');
    for (let i = 0; i < 8; i++) sb.quad(lp(F, -1.6 + i * 0.4, 2.2, zf + 0.05), lp(F, -1.2 + i * 0.4, 2.2, zf + 0.05), lp(F, -1.2 + i * 0.4, 1.9, zf + 0.75), lp(F, -1.6 + i * 0.4, 1.9, zf + 0.75), i % 2 ? '#ffffff' : info[0]);
    fq(A.shop, F, -1.5, 2.5, 1.5, 3.05, zf + 0.04, '#ffffff', sUV(info[1]));
    const p = lp(F, 0, 1.6, zf + 0.4); c.halo(p[0], p[1], p[2], '#ffd9a0');
  });

  W.models.weights = safe('weights', function (c, k) {
    const F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), mb = c.b('metal');
    c.box(sb, F, 0, 0.45, 0, 0.5, 0.12, 1.6, '#222'); c.box(sb, F, 0, 0.22, 0.4, 0.4, 0.44, 0.1, '#444'); c.box(sb, F, 0, 0.22, -0.4, 0.4, 0.44, 0.1, '#444');
    for (const sx of [-1, 1]) c.rod(mb, F, [sx * 0.7, 0, 0.2], [sx * 0.7, 1.35, 0.2], 0.05, '#9aa0a3');
    c.rod(mb, F, [-1.5, 1.25, 0.2], [1.5, 1.25, 0.2], 0.035, '#cfd5d8');
    for (const sx of [-1, 1]) for (const o of [0, 1]) c.cyl(sb, F, sx * (1.15 + o * 0.12), 1.25, 0.2, 0.3 - o * 0.06, 0.1, o ? '#d3202f' : '#1a1a1a', c.G.cyl16);
    for (const sx of [-1, 1]) c.cyl(sb, F, sx * 1.1, 0.12, -0.55, 0.28, 0.24, '#2b2b2b', c.G.cyl16);
  });

  W.models.trash = safe('trash', function (c, k) {
    const sb = c.b('solid'); c.cyl(sb, null, k.x, 0.45, k.z, 0.3, 0.9, '#3b4a40', c.G.cyl6); c.cyl(sb, null, k.x, 0.93, k.z, 0.34, 0.08, '#27312b', c.G.cyl6);
  });

  W.models.gwall = safe('gwall', function (c, k) {
    const A = LA(c), F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), w = k.w, h = k.h, d = k.d;
    c.box(sb, F, 0, h / 2, 0, w, h, d, '#cfcac0'); c.box(sb, F, 0, h + 0.06, 0, w + 0.2, 0.14, d + 0.2, '#9b968c');
    fq(A.art, F, -w / 2 + 0.12, 0.15, w / 2 - 0.12, h - 0.1, d / 2 + 0.012, '#ffffff', rowUV(k.art || 0, 4));
  });

  // ------------------------------------------------------------------ landmark: arco / cartel VENICE sobre Windward
  W.landmarks['venice-sign'] = safe('venice-sign', function (c, lm) {
    const x = lm.x, zc = lm.z, F = c.frameAt(x, zc, 0), sb = c.b('solid'), mb = c.b('metal'), gb = c.b('glow');
    const Bw = 14.4, Bh = 4.6, y0 = 8.2, zN = 41, zS = 19;
    for (const z of [zS, zN]) {
      c.box(sb, null, x, 6.1, z, 0.95, 12.2, 0.95, '#f4f1e8'); c.box(sb, null, x, 0.35, z, 1.5, 0.7, 1.5, '#cfc9bc'); c.box(sb, null, x, 12.3, z, 1.25, 0.3, 1.25, '#2f6f86');
      for (let y = 1.6; y < 11.5; y += 1.4) c.box(sb, null, x, y, z, 1.05, 0.12, 1.05, '#2f6f86');
    }
    c.box(mb, null, x, y0 - 0.15, zc, 0.5, 0.3, zN - zS, '#2a2f33'); c.box(mb, null, x, y0 + Bh + 0.15, zc, 0.5, 0.3, zN - zS, '#2a2f33');
    const tex = c.canvasTex(2048, 640, (g, w, h) => {
      g.fillStyle = '#0c0c0c'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffffff'; g.lineWidth = 12; g.strokeRect(22, 22, w - 44, h - 44);
      g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
      g.font = '420px ' + c.FONT; g.shadowColor = '#ffffff'; g.shadowBlur = 18; g.fillStyle = '#ffffff'; g.fillText('VENICE', w / 2, h * 0.46, 1760); g.shadowBlur = 0;
      g.font = '80px ' + c.FONT; g.fillStyle = '#ffffff'; g.fillText('WINDWARD AVE  ·  CALIFORNIA', w / 2, h * 0.86, 1500);
    }, { text: true, aniso: 4 });
    const mat = c.track(new T.MeshBasicMaterial({ map: tex, toneMapped: false })), geo = c.track(new T.PlaneGeometry(Bw, Bh));
    for (const s of [-1, 1]) { const m = new T.Mesh(geo, mat); m.position.set(x + s * 0.3, y0 + Bh / 2, zc); m.rotation.y = s < 0 ? -PI / 2 : PI / 2; c.add(m); }
    c.box(sb, null, x, y0 + Bh / 2, zc, 0.5, Bh, Bw + 0.2, '#1a1a22');
    // foquitos que corren alrededor del marco (a los dos lados)
    let k = 0;
    for (const s of [-1, 1]) for (let zz = -Bw / 2; zz <= Bw / 2; zz += 0.6, k++) for (const yy of [y0 + 0.05, y0 + Bh - 0.05]) { gb.phase = k * 0.25; c.box(gb, null, x + s * 0.34, yy, zc + zz, 0.14, 0.14, 0.14, '#ffe6a3'); }
    for (const s of [-1, 1]) for (let yy = y0 + 0.5; yy < y0 + Bh - 0.3; yy += 0.6, k++) for (const zz of [-Bw / 2 + 0.05, Bw / 2 - 0.05]) { gb.phase = k * 0.25; c.box(gb, null, x + s * 0.34, yy, zc + zz, 0.14, 0.14, 0.14, '#ffe6a3'); }
    gb.phase = c.LIGHT.steady;
    for (const s of [-1, 1]) { c.halo(x + s * 0.5, y0 + Bh / 2, zc - 4, '#fff0cc'); c.halo(x + s * 0.5, y0 + Bh / 2, zc + 4, '#fff0cc'); }
  });

  // ------------------------------------------------------------------ landmark: Venice Skatepark (pintura del piso, cartel)
  W.landmarks['venice-skatepark'] = safe('venice-skatepark', function (c, lm) {
    const A = LA(c), P = A.paint, sb = c.b('solid');
    c.hero = { x: lm.x, z: lm.z, h: 40 };   // showcase: orbita en la franja abierta playa/Boardwalk mirando al skatepark
    // rueda de damero Vans en el centro del skatepark
    const cx = lm.x, cz = lm.z + 4, rings = [1.5, 3.0, 4.6], secs = 20, y = 0.03;
    for (let r = 0; r < rings.length; r++) for (let s = 0; s < secs; s++) {
      const a0 = s / secs * PI * 2, a1 = (s + 1) / secs * PI * 2, r0 = r ? rings[r - 1] : 0.0, r1 = rings[r];
      const color = (s + r) % 2 ? '#f4f1e8' : '#1b1b1b';
      P.quad([cx + Math.cos(a0) * r0, y, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r0, y, cz + Math.sin(a1) * r0], [cx + Math.cos(a1) * r1, y, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r1, y, cz + Math.sin(a0) * r1], color);
    }
    for (let s = 0; s < 40; s++) { const a0 = s / 40 * PI * 2, a1 = (s + 1) / 40 * PI * 2, r0 = 4.7, r1 = 5.2; P.quad([cx + Math.cos(a0) * r0, y, cz + Math.sin(a0) * r0], [cx + Math.cos(a1) * r0, y, cz + Math.sin(a1) * r0], [cx + Math.cos(a1) * r1, y, cz + Math.sin(a1) * r1], [cx + Math.cos(a0) * r1, y, cz + Math.sin(a0) * r1], '#d3202f'); }
    for (const [bx, bz, rx, rz] of [[-64.5, -82, 2.4, 7], [-89, -80, 2.4, 6], [-80, -92.5, 5, 1.8]]) {   // cuencos (bowls) pintados: borde claro + fondo oscuro
      for (const [k, col2] of [[1, '#d8d8d8'], [0.86, '#6a6a6a']]) for (let s2 = 0; s2 < 24; s2++) { const a0 = s2 / 24 * PI * 2, a1 = (s2 + 1) / 24 * PI * 2; P.tri([bx, y + k * 0.002, bz], [bx + Math.cos(a1) * rx * k, y + k * 0.002, bz + Math.sin(a1) * rz * k], [bx + Math.cos(a0) * rx * k, y + k * 0.002, bz + Math.sin(a0) * rz * k], col2); }
    }
    { const rr = c.rng(61), gcols = ['#e0452f', '#2b8c7b', '#f2c230', '#1d6fb8', '#e86fa8', '#111']; for (let k = 0; k < 26; k++) { const gx = lm.x - 14 + rr() * 28, gz = lm.z - 22 + rr() * 44, s3 = 0.5 + rr() * 1.6; P.floor(gx, gz, gx + s3, gz + s3 * (0.5 + rr()), 0.031, gcols[k % gcols.length]); } }
    // línea de la "snake run": trazo serpenteante y discontinuo
    for (let t = 0; t < 60; t += 1) {
      const u0 = t / 60, u1 = (t + 0.55) / 60, X = (u) => lm.x - 13 + u * 26, Z = (u) => lm.z + 2 + Math.sin(u * PI * 3) * 6 - 2;
      const a = [X(u0), Z(u0)], b = [X(u1), Z(u1)], nx = -(b[1] - a[1]), nz = b[0] - a[0], l = Math.hypot(nx, nz) || 1, ww = 0.18;
      P.quad([a[0] - nx / l * ww, y, a[1] - nz / l * ww], [a[0] + nx / l * ww, y, a[1] + nz / l * ww], [b[0] + nx / l * ww, y, b[1] + nz / l * ww], [b[0] - nx / l * ww, y, b[1] - nz / l * ww], '#8c867e');
    }
    // cartel "VENICE SKATE PARK" sobre dos postes (los colliders están en el nivel)
    const sxA = -61, sxB = -53, sz = -47.6, F = c.frameAt((sxA + sxB) / 2, sz, 0);
    for (const px of [sxA, sxB]) c.rod(c.b('metal'), null, [px, 0, sz], [px, 3.2, sz], 0.07, '#3a3f43');
    c.box(sb, F, 0, 2.55, 0, 8.4, 1.0, 0.1, '#111');
    fq(A.shop, F, -4.1, 2.1, 4.1, 3.0, 0.06, '#ffffff', sUV(14)); fq(A.shop, new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(PI)), -4.1, 2.1, 4.1, 3.0, 0.06, '#ffffff', sUV(14));
  });

  // ------------------------------------------------------------------ landmark: mar, muelle, palmeras, farolas, playa
  function ocean(c, lv, A) {
    const edge = lv.ocean && lv.ocean.edge != null ? lv.ocean.edge : -106, fog = (lv.theme && lv.theme.fog) || FOG_DEFAULT;
    // agua: gradiente costa -> mar adentro
    const gradTex = c.canvasTex(256, 4, (g, w, h) => {
      const gr = g.createLinearGradient(0, 0, w, 0);
      gr.addColorStop(0, '#7fd6c4'); gr.addColorStop(0.04, '#4cb8b8'); gr.addColorStop(0.2, '#2e7fa6'); gr.addColorStop(0.6, '#2a6f9c'); gr.addColorStop(1, '#4a86ae');
      g.fillStyle = gr; g.fillRect(0, 0, w, h);
    }, { aniso: 1 });
    gradTex.wrapS = gradTex.wrapT = T.ClampToEdgeWrapping;
    const wb = new c.Builder(), y = 0.05, far = -900;
    wb.quad([far, y, -900], [far, y, 900], [edge, y, 900], [edge, y, -900], '#ffffff', [[1, 0], [1, 1], [0, 1], [0, 0]]);
    addMesh(c, wb, window.VS_FX && VS_FX.on ? new T.MeshLambertMaterial({ map: gradTex, name: 'agua' }) : new T.MeshBasicMaterial({ map: gradTex }), { receive: false, renderOrder: -200 });
    // ondas que se mueven (aditivo)
    const rip = c.canvasTex(256, 256, (g, w, h) => {
      const r = c.rng(5); g.clearRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(255,255,255,${0.08 + r() * 0.2})`; g.lineWidth = 1 + r() * 2; const x = r() * w, yy = r() * h, l = 12 + r() * 40; g.beginPath(); g.moveTo(x, yy); g.quadraticCurveTo(x + l / 2, yy - 3, x + l, yy); g.stroke(); }
    }, { repeat: true, aniso: 2 });
    const rb = new c.Builder(), s = 1 / 36;
    rb.quad([-520, y + 0.01, -700], [-520, y + 0.01, 700], [edge, y + 0.01, 700], [edge, y + 0.01, -700], '#ffffff', [[-520 * s, -700 * s], [-520 * s, 700 * s], [edge * s, 700 * s], [edge * s, -700 * s]]);
    addMesh(c, rb, new T.MeshBasicMaterial({ map: rip, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.55 }), { receive: false, renderOrder: -190 });
    c.onUpdate((dt) => { rip.offset.x += dt * 0.012; rip.offset.y += dt * 0.006; });
    // brillo del sol sobre el agua (camino de luz hacia el poniente)
    const glt = c.canvasTex(128, 256, (g, w, h) => {
      const r = c.rng(9); const gr = g.createRadialGradient(w / 2, h / 2, 4, w / 2, h / 2, h / 2); gr.addColorStop(0, 'rgba(255,214,150,.85)'); gr.addColorStop(1, 'rgba(255,170,90,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(255,248,220,${0.3 + r() * 0.6})`; g.fillRect(r() * w, r() * h, 2 + r() * 6, 1); }
    }, { repeat: true, aniso: 1 });
    const gb2 = new c.Builder();
    gb2.quad([-640, y + 0.02, -150], [-640, y + 0.02, 150], [edge - 4, y + 0.02, 52], [edge - 4, y + 0.02, -26], '#ffffff', [[8, -0.5], [8, 1.5], [0, 1], [0, 0]]);
    addMesh(c, gb2, new T.MeshBasicMaterial({ map: glt, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.7, fog: false }), { receive: false, renderOrder: -185 });
    c.onUpdate((dt, t) => { glt.offset.y = Math.sin(t * 0.6) * 0.05; glt.offset.x += dt * 0.01; });
    // espuma y arena mojada
    const foamTex = c.canvasTex(256, 32, (g, w, h) => {
      const r = c.rng(11); const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.55, 'rgba(255,255,255,.85)'); gr.addColorStop(0.7, 'rgba(255,255,255,.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 140; i++) { g.fillStyle = `rgba(0,0,0,${0.2 + r() * 0.5})`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 3, 0, 7); g.fill(); }
    }, { aniso: 1 });
    foamTex.wrapS = T.ClampToEdgeWrapping;
    const foams = [];
    for (let i = 0; i < 2; i++) {
      const fb = new c.Builder(); fb.quad([edge - 6, y + 0.03, -700], [edge - 6, y + 0.03, 700], [edge + 3, y + 0.03, 700], [edge + 3, y + 0.03, -700], '#ffffff', [[0, 0], [0, 1], [1, 1], [1, 0]]);
      const m = addMesh(c, fb, new T.MeshBasicMaterial({ map: foamTex, transparent: true, depthWrite: false, opacity: 0.7 }), { receive: false, renderOrder: -180 + i });
      if (m) { m.matrixAutoUpdate = true; foams.push(m); }
    }
    const wet = new c.Builder(); wet.quad([edge + 2, 0.02, -700], [edge + 2, 0.02, 700], [edge + 9, 0.02, 700], [edge + 9, 0.02, -700], '#7d6040');
    addMesh(c, wet, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.22, depthWrite: false }), { receive: false, renderOrder: -300 });
    c.onUpdate((dt, t) => foams.forEach((m, i) => { const ph = t * 0.35 + i * 3.1, s = Math.sin(ph); m.position.x = s * 3.4; m.material.opacity = 0.35 + 0.45 * (0.5 + 0.5 * Math.cos(ph)); }));
  }

  function pier(c, lv) {
    const edge = lv.ocean && lv.ocean.edge != null ? lv.ocean.edge : -106, z0 = 300, x0 = edge, x1 = edge - 230, fog = (lv.theme && lv.theme.fog) || FOG_DEFAULT;
    const b = new c.Builder();
    c.box(b, null, (x0 + x1) / 2, 4.4, z0, x0 - x1, 0.4, 11, '#8d7a68');
    for (let x = x0 - 4; x > x1; x -= 9) for (const dz of [-4.6, 4.6]) c.box(b, null, x, 2.2, z0 + dz, 0.6, 4.4, 0.6, '#5b4a3c');
    for (const dz of [-5.4, 5.4]) c.box(b, null, (x0 + x1) / 2, 5.0, z0 + dz, x0 - x1, 0.12, 0.12, '#e8e2d6');
    c.box(b, null, x0 - 22, 8.4, z0 - 1, 30, 7.6, 8, '#d9c7a8'); c.box(b, null, x0 - 22, 12.6, z0 - 1, 31, 0.8, 9, '#2f8f9d');           // arcade con techo turquesa
    c.box(b, null, x0 - 60, 7.2, z0 + 2, 12, 5.0, 6, '#e9a3a3'); c.box(b, null, x0 - 60, 10.1, z0 + 2, 13, 0.7, 7, '#d3202f');
    c.box(b, null, x1 + 8, 7.2, z0, 12, 5.0, 8, '#cfd6dd'); c.box(b, null, x1 + 8, 10.1, z0, 13, 0.7, 9, '#2a4d7a');
    // montaña rusa: arco de listones
    for (let i = 0; i < 12; i++) { const xx = x0 - 90 - i * 3.2, hh = 6 + Math.sin(i / 11 * PI) * 9; c.box(b, null, xx, 4.4 + hh / 2, z0 - 3.5, 0.4, hh, 0.4, '#b7442e'); c.box(b, null, xx, 4.4 + hh, z0 - 3.5, 3.4, 0.35, 0.8, '#e8e2d6'); }
    const body = addMesh(c, b, new T.MeshBasicMaterial({ vertexColors: true }), { receive: false });
    // rueda de la fortuna
    const R = 17, cy = 26, wx = x0 - 42, N = 40, wb = new c.Builder(), cols = ['#ffe9a0', '#ff8fd0', '#7ee0ff', '#c8ff9a', '#ffb066'];
    const pt = (i, r = R) => [Math.cos(i / N * PI * 2) * r, Math.sin(i / N * PI * 2) * r, 0];
    for (let i = 0; i < N; i++) {
      c.rod(wb, null, pt(i), pt(i + 1), 0.32, '#f0f0f8'); c.rod(wb, null, pt(i, R * 0.62), pt(i + 1, R * 0.62), 0.2, '#d8d8e4');
      if (i % 2 === 0) { c.rod(wb, null, [0, 0, 0], pt(i), 0.12, '#cfcfdc'); c.box(wb, null, pt(i)[0], pt(i)[1] - 1.1, 0, 1.7, 1.5, 1.7, cols[(i / 2) % cols.length | 0]); }
      else c.box(wb, null, pt(i)[0], pt(i)[1], 0.35, 0.55, 0.55, 0.55, '#fff6c8');
    }
        wb.addGeo(c.G.cyl, c.place(null, 0, 0, 0, 2.8, 1.2, 2.8, 0, PI / 2), '#cfcfdc');
    const wheel = addMesh(c, wb, new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }), { receive: false });
    if (wheel) { wheel.matrixAutoUpdate = true; wheel.position.set(wx, cy, z0); c.onUpdate((dt) => { wheel.rotation.z += dt * 0.07; }); }
    const lb = new c.Builder();
    for (const s of [-1, 1]) { c.rod(lb, null, [wx + s * 0.1, cy, z0 + s * 0.8], [wx - 9, 4.6, z0 + s * 5], 0.45, '#e8e2d6'); c.rod(lb, null, [wx + s * 0.1, cy, z0 + s * 0.8], [wx + 9, 4.6, z0 + s * 5], 0.45, '#e8e2d6'); }
    addMesh(c, lb, new T.MeshBasicMaterial({ vertexColors: true }), { receive: false });
    return body;
  }

  function skyline(c, lv) {
    const fog = (lv.theme && lv.theme.fog) || FOG_DEFAULT, rnd = c.rng(4242), b = new c.Builder();
    for (const o of c.root.children.filter(o => o.isMesh && o.renderOrder === -900)) { c.root.remove(o); if (o.geometry) o.geometry.dispose(); }
    const ridge = (a0, a1, r, hBase, hVar, seed, tone, amt) => {
      const n = Math.ceil((a1 - a0) / 0.02), f = (a) => hBase + hVar * (0.5 + 0.5 * Math.sin(a * 9 + seed) * Math.sin(a * 3.7 + seed * 1.7) + 0.25 * Math.sin(a * 23 + seed * 3));
      for (let i = 0; i < n; i++) {
        const u0 = a0 + i * 0.02, u1 = u0 + 0.02, x0 = Math.cos(u0) * r, z0 = Math.sin(u0) * r, x1 = Math.cos(u1) * r, z1 = Math.sin(u1) * r, h0 = f(u0), h1 = f(u1);
        const cb = hazy(tone, amt + 0.1, fog), ct = hazy(tone, amt - 0.05, fog);
        b.quad([x0, -8, z0], [x1, -8, z1], [x1, h1, z1], [x0, h0, z0], '#fff', null, [cb, cb, ct, ct]);
      }
    };
    ridge(0.05, 2.1, 760, 38, 46, 1.3, '#7b6a82', 0.52);          // Montañas de Santa Mónica, al norte y noreste
    ridge(-1.9, -1.15, 740, 18, 30, 4.1, '#7a6f6a', 0.6);          // Palos Verdes, al sur
    ridge(PI + 0.12, PI + 0.3, 790, 10, 12, 2.2, '#8a8aa0', 0.72); // Catalina en el horizonte
    for (let i = 0; i < 90; i++) {                                   // cuenca de LA hacia el este (sin nada sobre el mar)
      const a = -0.9 + rnd() * 1.9, r = 560 + rnd() * 160, w = 14 + rnd() * 30, tall = a > 0.05 && a < 0.4 && rnd() < 0.25, h = tall ? 70 + rnd() * 90 : 14 + rnd() * 30;
      c.box(b, null, Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r, w, h, w * (0.7 + rnd() * 0.5), hazy(tall ? '#8d95a8' : '#8a7a78', 0.48 + rnd() * 0.18, fog), -a);
    }
    const m = b.build(c.track(new T.MeshBasicMaterial({ vertexColors: true, fog: false, side: T.DoubleSide })), { cast: false, receive: false });
    if (m) { m.renderOrder = -900; c.track(m.geometry); c.add(m); }
  }

  function palms(c, lv) {
    const list = (lv.decor && lv.decor.palms) || []; if (!list.length) return;
    const n = list.length, rnd = c.rng(777);
    const tg = new T.CylinderGeometry(0.1, 0.2, 1, 6, 8); tg.translate(0, 0.5, 0);
    const tp = tg.attributes.position, tc = new Float32Array(tp.count * 3);
    for (let i = 0; i < tp.count; i++) { const t = tp.getY(i); tp.setX(i, tp.getX(i) + 0.9 * t * t); const sh = Math.floor(t * 34) % 2 ? 0.86 : 1.0; tc[i * 3] = sh; tc[i * 3 + 1] = sh; tc[i * 3 + 2] = sh; }
    tg.setAttribute('color', new T.BufferAttribute(tc, 3)); tg.computeVertexNormals();
    // copa: 12 hojas curvas + cocos
    const cb = new c.Builder(), FR = 12;
    for (let k = 0; k < FR; k++) {
      const a = k / FR * PI * 2 + rnd() * 0.3, len = 3.1 + rnd() * 1.1, S = 6, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, up = 0.7 + rnd() * 0.5;
      const st = (t) => { const hw = 0.62 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.1)) * (1 - 0.35 * t), r = len * t, y = up * t * 2.0 - 2.1 * t * t; return { x: dx * r, y, z: dz * r, hw }; };
      for (let i = 0; i < S; i++) {
        const A0 = st(i / S), A1 = st((i + 1) / S), c0 = new T.Color('#3a6a2c').lerp(new T.Color('#7ea24f'), i / S), c1 = new T.Color('#3a6a2c').lerp(new T.Color('#7ea24f'), (i + 1) / S);
        cb.quad([A0.x - px * A0.hw, A0.y, A0.z - pz * A0.hw], [A0.x + px * A0.hw, A0.y, A0.z + pz * A0.hw], [A1.x + px * A1.hw, A1.y, A1.z + pz * A1.hw], [A1.x - px * A1.hw, A1.y, A1.z - pz * A1.hw], '#fff', null, [c0, c0, c1, c1]);
      }
    }
    for (let k = 0; k < 4; k++) cb.addGeo(c.G.ico0, c.place(null, Math.cos(k * 1.6) * 0.3, -0.25, Math.sin(k * 1.6) * 0.3, 0.3, 0.3, 0.3), '#6b4a2a');
    const cg = c.track(cb.build(null, {}).geometry);
    const tmat = c.track(new T.MeshLambertMaterial({ vertexColors: true })), cmat = c.track(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }));
    const trunks = new T.InstancedMesh(c.track(tg), tmat, n), crowns = new T.InstancedMesh(cg, cmat, n);
    const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), S = new T.Vector3(), C = new T.Color(), data = [];
    list.forEach((p, i) => {
      const yaw = rnd() * PI * 2, sx = 0.8 + rnd() * 0.5, H = p.h || 12, ph = rnd() * 6.28, cs = H / 12 * (0.95 + rnd() * 0.2);
      data.push({ x: p.x, z: p.z, yaw, sx, H, ph, cs, ox: Math.cos(yaw) * 0.9 * sx, oz: -Math.sin(yaw) * 0.9 * sx });
      E.set(0, yaw, 0); Q.setFromEuler(E); M.compose(P.set(p.x, 0, p.z), Q, S.set(sx, H, 1)); trunks.setMatrixAt(i, M);
      trunks.setColorAt(i, C.set('#8a7765').offsetHSL((rnd() - 0.5) * 0.03, 0, (rnd() - 0.5) * 0.08));
      crowns.setColorAt(i, C.setRGB(0.88 + 0.12 * rnd(), 0.94 + 0.06 * rnd(), 0.8 + 0.2 * rnd()));
    });
    const place = (t) => data.forEach((d, i) => {
      E.set(Math.sin(t * 0.7 + d.ph) * 0.035, d.yaw, Math.cos(t * 0.55 + d.ph) * 0.035, 'YXZ'); Q.setFromEuler(E);
      M.compose(P.set(d.x + d.ox, d.H, d.z + d.oz), Q, S.setScalar(d.cs)); crowns.setMatrixAt(i, M);
    });
    place(0);
    for (const m of [trunks, crowns]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; c.add(m); }
    crowns.instanceMatrix.setUsage(T.DynamicDrawUsage);
    c.onUpdate((dt, t) => { place(t); crowns.instanceMatrix.needsUpdate = true; });
  }

  function lampPoles(c, lv) {
    const poles = (lv.decor && lv.decor.poles) || [], mb = c.b('metal'), gb = c.b('glow');
    poles.forEach((p, i) => {
      const dx = p.x < -50 ? 1 : p.x < -26 ? -1 : 0, dz = Math.abs(p.z) > 30 && p.x > -26 ? (p.z > 0 ? -1 : 1) : 0, H = 8.2;
      const F = c.frameAt(p.x, p.z, Math.atan2(dx, dz || 0.0001));
      c.cyl(mb, null, p.x, 0.4, p.z, 0.22, 0.8, '#2d3236', c.G.cyl6); c.rod(mb, null, [p.x, 0, p.z], [p.x, H, p.z], 0.085, '#3a4247');
      c.rod(mb, F, [0, H - 0.3, 0], [0, H + 0.3, 1.5], 0.06, '#3a4247');
      c.box(mb, F, 0, H + 0.35, 1.7, 0.4, 0.14, 0.9, '#2a2f33'); c.box(gb, F, 0, H + 0.26, 1.7, 0.3, 0.05, 0.7, '#ffe2a8');
      if (i % 3 === 0) { const q = lp(F, 0, H + 0.2, 1.7); c.halo(q[0], q[1], q[2], '#ffc880'); }
    });
  }

  function beachDetails(c, lv, A) {
    const B = A.beach, P = A.paint, rnd = c.rng(31), edge = lv.ocean && lv.ocean.edge != null ? lv.ocean.edge : -106;
    const cone = c.track(new T.ConeGeometry(0.5, 1, 8, 1)), cols = ['#d3202f', '#f4f1e8', '#1f6f8b', '#f2c230', '#2b8c7b', '#e86fa8'];
    for (let i = 0; i < 18; i++) {                              // sombrillas y toallas sobre la franja de arena fuera de la pista
      const x = -104 + rnd() * 6.5, z = -95 + i * 10.5 + rnd() * 4, cc = cols[i % cols.length];
      B.addGeo(c.G.cyl6, c.place(null, x, 1.15, z, 0.06, 2.3, 0.06), '#e8e2d6'); B.addGeo(cone, c.place(null, x, 2.35, z, 2.6, 0.7, 2.6, rnd() * 3), cc);
      const tc = cols[(i + 2) % cols.length]; P.floor(x - 0.9, z + 1.4, x + 0.9, z + 3.1, 0.035, tc);
    }
    for (let i = 0; i < 10; i++) { const x = -103 + rnd() * 4, z = -90 + i * 19 + rnd() * 6; P.floor(x - 0.6, z, x + 0.6, z + 1.7, 0.036, cols[(i + 4) % cols.length]); }
    for (const [vx, vz] of [[-100, 45], [-100, -20]]) {         // red de voley (afuera de la pista)
      for (const s of [-1, 1]) B.addGeo(c.G.cyl6, c.place(null, vx, 1.25, vz + s * 4.5, 0.08, 2.5, 0.08), '#e8e2d6');
      for (let k = 0; k < 8; k++) B.addGeo(c.G.box, c.place(null, vx, 1.9 - (k % 2) * 0.35, vz - 4.5 + k * 9 / 7 + 0.0, 0.03, 0.04, 9 / 7), k % 2 ? '#f4f1e8' : '#d3202f');
      B.addGeo(c.G.box, c.place(null, vx, 1.75, vz, 0.03, 0.9, 9), '#f4f1e8');
    }
    // pintura de la bici-senda: línea central discontinua y bordes
    for (let z = -108; z < 108; z += 8) P.floor(-57.07, z, -56.93, z + 3.2, 0.03, '#f4f0e6');
    for (const x of [-59.55, -54.45]) P.floor(x - 0.07, -108, x + 0.07, 108, 0.03, '#f4f0e6');
    for (let z = -100; z < 100; z += 30) { P.floor(-58, z, -56.4, z + 1.6, 0.032, '#4aa3df'); }
    // borde amarillo del Ocean Front Walk y plataforma de goma de Muscle Beach
    P.floor(-54.4, -108, -54.2, 108, 0.03, '#f2c230');
    P.floor(-51, 41, -38, 62.5, 0.028, '#4a4e56');
    // placas de calle con su poste (los colliders están en el nivel)
    const S = A.street, mb = c.b('metal');
    const blades = [[-27.5, 17.4, [[0, 0], [1, 1]]], [-27.5, -17.4, [[0, 0], [2, 1]]], [50.8, -17.4, [[2, 1], [3, 0]]]];
    for (const [px, pz, bl] of blades) {
      mb.addGeo(c.G.cyl6, c.place(null, px, 1.7, pz, 0.1, 3.4, 0.1), '#3a3f43');
      for (const [row, alongX] of bl) {                             // alongX 1 = la placa se extiende a lo largo de X
        const F = c.frameAt(px, pz, alongX ? 0 : PI / 2), y0 = 3.3 - (alongX ? 0.38 : 0);
        for (const side of [0, 1]) { const G2 = side ? new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(PI)) : F; fq(S, G2, -0.8, y0, 0.8, y0 + 0.3, 0.07, '#ffffff', rowUV(row, 4)); }
      }
    }
  }

  function gymDecal(c) {
    const tex = c.canvasTex(1024, 320, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '190px ' + c.FONT; g.lineWidth = 14; g.strokeStyle = '#111'; g.strokeText('MUSCLE BEACH', w / 2, h * 0.42, 980);
      g.fillStyle = '#ffe14a'; g.fillText('MUSCLE BEACH', w / 2, h * 0.42, 980); g.font = '70px ' + c.FONT; g.fillStyle = '#fff'; g.fillText('OUTDOOR GYM · VENICE', w / 2, h * 0.88, 800);
    }, { text: true });
    const b = new c.Builder(); b.quad([-50, 0.034, 63.8], [-50, 0.034, 67.4], [-39, 0.034, 67.4], [-39, 0.034, 63.8], '#ffffff', [[1, 0], [1, 1], [0, 1], [0, 0]]);
    // la letra queda legible para quien viene del sur: se dibuja con el borde de arriba hacia +z
    addMesh(c, b, new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), { receive: false, renderOrder: -370 });
  }

  W.landmarks['venice-beach'] = safe('venice-beach', function (c, lm) {
    const lv = c.level, A = LA(c);
    ocean(c, lv, A); pier(c, lv); skyline(c, lv); palms(c, lv); lampPoles(c, lv); beachDetails(c, lv, A); gymDecal(c);
  });
})();
