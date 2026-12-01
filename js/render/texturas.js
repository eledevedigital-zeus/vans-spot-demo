/* VS_Tex — texturas de fachada en alta: color + datos (R relieve, B vidrio). 4x4 módulos por repetición. */
(function (root) {
  'use strict';
  const T = root.THREE, VT = root.VS_Tex = {}; if (!T) return;
  function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
  function pair(S, aniso, draw) {
    const a = document.createElement('canvas'), d = document.createElement('canvas'); a.width = a.height = d.width = d.height = S;
    const g = a.getContext('2d'), h = d.getContext('2d');
    // pinta en color y en datos a la vez. alt 0..1 = relieve; vid = vidrio
    const P = {
      g, h,
      rect(x, y, w, hh, c, alt, vid) { if (c && vid && S < 2048) { const q = g.createLinearGradient(x, y, x + w, y + hh); q.addColorStop(0, '#7d95a3'); q.addColorStop(0.45, c); q.addColorStop(1, '#18222a'); g.fillStyle = q; g.fillRect(x, y, w, hh); } else if (c) { g.fillStyle = c; g.fillRect(x, y, w, hh); } if (alt != null) { h.fillStyle = `rgb(${alt * 255 | 0},0,${vid ? 255 : 0})`; h.fillRect(x, y, w, hh); } },
      path(fn, c, alt) { for (const k of [g, h]) { k.fillStyle = k === g ? c : `rgb(${alt * 255 | 0},0,0)`; k.beginPath(); fn(k); k.fill(); } },
    };
    draw(P, S);
    const mk = (cv, srgb) => { const t = new T.CanvasTexture(cv); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = aniso || 8; if (srgb) t.colorSpace = T.SRGBColorSpace; return t; };
    return { map: mk(a, true), data: mk(d, false) };
  }
  function speck(g, S, r, n) { for (let i = 0; i < n; i++) { g.fillStyle = r() < 0.55 ? `rgba(60,48,36,${r() * 0.07})` : `rgba(255,255,250,${r() * 0.12})`; const z = 1 + r() * 2.4; g.fillRect(r() * S, r() * S, z, z); } }
  function drip(g, x, y, w, len, a) { const k = g.createLinearGradient(0, y, 0, y + len); k.addColorStop(0, `rgba(58,48,38,${a})`); k.addColorStop(1, 'rgba(58,48,38,0)'); g.fillStyle = k; g.fillRect(x, y, w, len); }

  // Ecléctica: almohadillado, ventanas con marco moldurado, frontis, cornisas con ménsulas y balcones de hierro
  VT.classic = (aniso, size) => pair(size || 2048, aniso, (P, S) => {
    const g = P.g, r = rng(771), m = S / 4;
    P.rect(0, 0, S, S, '#e9e3d7', 0.5);
    for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
      const X = cx * m, Y = cy * m, K = m / 256, R = (x, y, w, h, c, a, v) => P.rect(X + x * K, Y + y * K, w * K, h * K, c, a, v);
      for (let row = 0; row < 8; row++) for (let k = 0; k < 4; k++) { const o = row % 2 ? 32 : 0; g.fillStyle = `rgba(${r() < 0.5 ? '120,100,78' : '255,252,244'},${r() * 0.10})`; g.fillRect(X + (k * 64 + o) * K, Y + row * 32 * K, 64 * K, 32 * K); }
      for (let row = 0; row < 8; row++) R(0, row * 32, 256, 2.4, 'rgba(92,78,62,.30)', 0.34);
      for (let row = 0; row < 8; row++) for (let k = 0; k < 4; k++) R(k * 64 + (row % 2 ? 32 : 0), row * 32, 2, 32, 'rgba(92,78,62,.22)', 0.36);
      R(0, 0, 13, 256, '#f3ede2', 0.72); R(243, 0, 13, 256, '#f3ede2', 0.72); R(13, 0, 4, 256, 'rgba(70,58,46,.38)', 0.4); R(239, 0, 4, 256, 'rgba(70,58,46,.22)', 0.4);
      for (const px of [5, 248]) R(px, 22, 3, 205, 'rgba(90,76,60,.28)', 0.5);
      R(0, 14, 18, 7, '#faf5ea', 0.85); R(238, 14, 18, 7, '#faf5ea', 0.85);
      const arch = cy === 1, x = 74, w = 108, b = 216;
      R(x - 22, 44 - (arch ? 14 : 0), w + 44, b - 40 + (arch ? 14 : 0), '#f5efe4', 0.74); R(x - 22, b + 2, w + 44, 3, 'rgba(60,48,38,.4)', 0.5);
      R(x - 12, 52 - (arch ? 14 : 0), w + 24, b - 48 + (arch ? 14 : 0), '#e2dacb', 0.62); R(x - 5, 58 - (arch ? 8 : 0), w + 10, b - 56 + (arch ? 8 : 0), '#c9beac', 0.45);
      const wood = ['#4d3b2c', '#e8e2d6', '#2f3f38', '#5a4634'][(cx + cy) % 4], top = arch ? 64 : 58;
      R(x, top, w, b - top, wood, 0.34);
      const gx = x + 7, gw = (w - 22) / 2;
      for (const k of [0, 1]) { const q = gx + k * (gw + 8); R(q, top + 8, gw, 30, '#34444f', 0.15, 1); R(q, top + 46, gw, 46, '#2d3b45', 0.15, 1); R(q, top + 98, gw, b - top - 106, '#26323b', 0.15, 1); R(q + gw / 2 - 1.2, top + 8, 2.4, b - top - 16, wood, 0.28); }
      if (arch) { P.path((k) => { k.moveTo(X + (x - 5) * K, Y + 98 * K); k.lineTo(X + (x - 5) * K, Y + 42 * K); k.lineTo(X + (x + w + 5) * K, Y + 42 * K); k.lineTo(X + (x + w + 5) * K, Y + 98 * K); k.arc(X + (x + w / 2) * K, Y + 98 * K, (w / 2 + 1) * K, 0, Math.PI, true); }, '#efe8dc', 0.66); }
      g.fillStyle = 'rgba(30,22,16,.36)'; g.fillRect(X + x * K, Y + (top - 4) * K, 5 * K, (b - top) * K); if (!arch) g.fillRect(X + (x - 5) * K, Y + (top - 4) * K, (w + 10) * K, 7 * K);
      if ((cx * 3 + cy) % 4 === 0) for (const k of [0, 1]) { const q = k ? x + w - 1 : x - 27; R(q, top + 4, 28, b - top - 8, '#3f5149', 0.6); for (let i = 0; i < 17; i++) R(q + 4, top + 12 + i * 8, 20, 3, 'rgba(0,0,0,.35)', 0.44); }
      if (!arch && (cx + cy * 2) % 5 === 1) { const ph = 36 + ((cx * 29) % 50); R(x + 3, top + 4, w - 6, ph, '#c8b48e', 0.4); for (let i = 0; i < ph / 5; i++) R(x + 3, top + 4 + i * 5, w - 6, 1.4, 'rgba(70,52,30,.5)', 0.32); }
      if (cy === 0 || cy === 2) {
        R(x - 30, 32, w + 60, 10, '#fbf6ec', 0.95); R(x - 30, 42, w + 60, 5, 'rgba(58,46,36,.5)', 0.5); R(x - 24, 20, w + 48, 12, '#eee6d8', 0.8);
        if (cy === 2) { P.path((k) => { k.moveTo(X + (x - 30) * K, Y + 32 * K); k.lineTo(X + (x + w / 2) * K, Y + 6 * K); k.lineTo(X + (x + w + 30) * K, Y + 32 * K); }, '#f7f1e5', 0.9); P.path((k) => { k.moveTo(X + (x - 8) * K, Y + 29 * K); k.lineTo(X + (x + w / 2) * K, Y + 13 * K); k.lineTo(X + (x + w + 8) * K, Y + 29 * K); }, '#cfc5b4', 0.6); }
      } else if (arch) { R(x + w / 2 - 9, 8, 18, 36, '#fbf6ec', 0.95); R(x + w / 2 - 6, 12, 12, 24, '#ddd4c4', 0.8); }
      R(x - 30, b, w + 60, 9, '#f4eee3', 0.92); R(x - 30, b + 9, w + 60, 6, 'rgba(48,38,30,.55)', 0.4); for (const k of [x - 18, x + w + 4]) R(k, b + 9, 14, 20, '#e6ddce', 0.8);
      if (cy % 2 === 0) { R(x - 24, b - 46, w + 48, 4, '#17191b', 0.95); R(x - 24, b - 5, w + 48, 3, '#17191b', 0.95); for (let i = 0; i <= 14; i++) R(x - 24 + i * (w + 46) / 14, b - 46, 2.2, 46, '#1b1d1f', 0.9); g.strokeStyle = '#17191b'; g.lineWidth = 2 * K; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc(X + (x - 13 + i * 22.2) * K, Y + (b - 25) * K, 8 * K, 0, 7); g.stroke(); } }
      R(0, 240, 256, 10, '#f7f1e6', 0.9); R(0, 250, 256, 6, 'rgba(60,48,38,.45)', 0.45); if (cy === 3) for (let k = 0; k < 16; k++) R(k * 16 + 4, 229, 8, 11, '#eae2d3', 0.75);
      for (let i = 0; i < 5; i++) drip(g, X + (x - 28 + r() * (w + 50)) * K, Y + (b + 14) * K, (2 + r() * 5) * K, 26 * K, 0.10 + r() * 0.14);
      if (r() < 0.5) drip(g, X + r() * m, Y, (4 + r() * 14) * K, (60 + r() * 120) * K, 0.07);
    }
    speck(g, S, r, 26000);
  });
  // Moderna: muro cortina con antepechos, parantes y paños opacos
  VT.modern = (aniso, size) => pair(size || 2048, aniso, (P, S) => {
    const g = P.g, r = rng(913), m = S / 4;
    P.rect(0, 0, S, S, '#dfe0de', 0.5);
    for (let cy = 0; cy < 4; cy++) for (let cx = 0; cx < 4; cx++) {
      const X = cx * m, Y = cy * m, K = m / 256, R = (x, y, w, h, c, a, v) => P.rect(X + x * K, Y + y * K, w * K, h * K, c, a, v);
      R(0, 0, 256, 190, '#2a3036', 0.3);
      for (let k = 0; k < 3; k++) { const op = (cx * 5 + cy * 3 + k) % 13 === 4; R(4 + k * 84, 8, 78, 132, op ? '#8b9195' : '#2f3d48', op ? 0.36 : 0.16, !op); R(4 + k * 84, 147, 78, 38, '#27333c', 0.16, 1); }
      for (let k = 0; k <= 3; k++) R(k * 84 - 2, 0, 6, 190, '#70777c', 0.8);
      R(0, 140, 256, 6, '#70777c', 0.7); R(0, 186, 256, 5, '#4a4f52', 0.5);
      R(0, 191, 256, 65, '#dcdcd8', 0.75); R(0, 191, 256, 5, 'rgba(0,0,0,.32)', 0.6); R(0, 250, 256, 6, '#f0f0ec', 0.92); R(0, 222, 256, 2, 'rgba(60,60,60,.28)', 0.55); R(127, 191, 2, 65, 'rgba(60,60,60,.28)', 0.55);
      for (let i = 0; i < 5; i++) drip(g, X + r() * m, Y + 196 * K, (2 + r() * 8) * K, 54 * K, 0.05 + r() * 0.1);
    }
    speck(g, S, r, 14000);
  });
})(typeof window !== 'undefined' ? window : globalThis);
