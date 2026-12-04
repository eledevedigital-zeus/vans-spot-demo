/* VS_Riders — personajes (skater + Maligno en BMX), tabla / bici y animación de trucos.  v2
 * Contrato: docs/SPEC.md. Todo procedural (THREE core), un solo global: window.VS_Riders.
 *
 * Modelado: superficies suaves (lathe con perfil spline + esculpido por vértice, normales soldadas),
 *   un solo material PBR con atlas de canvas (logos, damero, lija, suela waffle), rugosidad/metal por vértice
 *   y luz de contorno (rim) para que el personaje se despegue de la ciudad.
 * Animación: poses objetivo + resortes de 2.º orden (anticipación, seguimiento, brazos y pelo con retraso),
 *   curvas por truco (trick.t), salto con preparación, aterrizaje con rodillas, caída con rodada y levantada.
 *
 * Qué lee de simState: x,y,z,heading,speed,vy,pitch,lean,grounded,grinding,manual,trick{kind,name,t},bail,spin.
 * Opcionales: crouch / jumpCharge (0..1). Supone que `heading` ya incluye el giro de los 180/360/540.
 */
(function (global) {
  'use strict';
  var T = global.THREE;
  if (!T) { if (global.console) console.error('[VS_Riders] THREE no está cargado'); return; }

  var PI = Math.PI, TAU = PI * 2;
  var RED = '#D3202F';
  var BOARD_Y = 0.098;    // altura del centro de la tabla con las ruedas en el piso

  /* ───────────────────────── utilidades ───────────────────────── */
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function sstep(a, b, x) { var t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }
  function eio(t) { t = clamp(t, 0, 1); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function eo(t) { t = clamp(t, 0, 1); return 1 - (1 - t) * (1 - t); }
  function damp(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }
  function angDiff(a, b) { var d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; }
  function env(t, a, b, c, d) { return sstep(a, b, t) - sstep(c, d, t); }      // trapecio suave
  function bump(t, a, b) { return t <= a || t >= b ? 0 : Math.sin(PI * (t - a) / (b - a)); }
  function gauss(d2) { return Math.exp(-d2); }
  // curva por claves [u0,v0,u1,v1,...] con spline de Catmull-Rom (fluida, sin frenar en cada clave)
  function trk(u, k) {
    var n = k.length >> 1, i;
    if (u <= k[0]) return k[1];
    if (u >= k[2 * n - 2]) return k[2 * n - 1];
    for (i = 1; i < n; i++) if (u < k[2 * i]) break;
    var u0 = k[2 * i - 2], u1 = k[2 * i], p1 = k[2 * i - 1], p2 = k[2 * i + 1];
    var p0 = i > 1 ? k[2 * i - 3] : p1, p3 = i < n - 1 ? k[2 * i + 3] : p2;
    var um = i > 1 ? k[2 * i - 4] : u0 - (u1 - u0), up = i < n - 1 ? k[2 * i + 2] : u1 + (u1 - u0);
    var h = u1 - u0, s = (u - u0) / h;
    var m1 = (p2 - p0) / (u1 - um) * h, m2 = (p3 - p1) / (up - u0) * h;
    var s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * p1 + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * p2 + (s3 - s2) * m2;
  }
  // ruido suave determinístico (suma de senos) para micro-correcciones de equilibrio
  function wob(t, seed) { return 0.55 * Math.sin(t * 2.3 + seed) + 0.3 * Math.sin(t * 5.1 + seed * 2.7) + 0.15 * Math.sin(t * 9.7 + seed * 5.3); }

  function rng(seed) {
    var a = (seed | 0) ^ 0x9e3779b9;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length) % arr.length]; }
  function hashStr(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h | 0; }

  var _c1 = new T.Color(), _c2 = new T.Color();
  function col(hex) { return hex instanceof T.Color ? hex.clone() : new T.Color(hex); }
  function shade(hex, f) { var c = col(hex); c.r *= f; c.g *= f; c.b *= f; return c; }
  function mixc(a, b, t) { return col(a).lerp(col(b), t); }
  // las telas muy oscuras se aclaran apenas para que los pliegues y el volumen se lean
  function cloth(hex) { var c = col(hex), l = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; if (l < 0.03) c.lerp(_c2.setRGB(0.036, 0.036, 0.042), 1 - l / 0.03); return c; }
  // color natural para barba y cejas: nada de azul/rosa, ni colorado sobre piel oscura
  function naturalHair(hc, skin) {
    var h = {}, c = col(hc), sl = lum(skin); c.getHSL(h);
    if ((h.h > 0.2 && h.s > 0.3) || (h.h < 0.09 && h.s > 0.45 && sl < 0.4) || (sl < 0.2 && h.l > 0.45)) c.set('#1c1410');
    if (lum(c) > sl * 0.55) c.multiplyScalar(clamp(sl * 0.55 / Math.max(1e-3, lum(c)), 0.25, 1));
    if (sl < 0.16) c.set('#0e0b09');
    return c;
  }
  function lum(hex) { var c = col(hex); return 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b; }

  /* ───────────────────────── atlas de texturas (un solo canvas) ───────────────────────── */
  var FONT = "'Archivo Black','Anton',Impact,'Arial Black',sans-serif";
  var AW = 1024, AH = 1536, ATLAS = null;
  var BRAND = { w: null, k: null };
  var BASE = (function () { try { var cs = global.document && global.document.currentScript; return cs && cs.src ? cs.src.replace(/js\/render\/riders\.js.*$/, '') : ''; } catch (e) { return ''; } })();
  // reemplaza las marcas VANS dibujadas por el logo oficial cuando las imágenes ya cargaron
  function drawBrand(g) {
    function fit(img, x, y, w, h, pad) { var a = (img.naturalWidth || img.width) / (img.naturalHeight || img.height), dw = w - 2 * pad, dh = dw / a; if (dh > h - 2 * pad) { dh = h - 2 * pad; dw = dh * a; } g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); }
    if (BRAND.w) {
      g.clearRect(32, 848, 256, 112); fit(BRAND.w, 32, 848, 256, 112, 8);
      g.fillStyle = RED; g.fillRect(576, 848, 256, 112); fit(BRAND.w, 576, 848, 256, 112, 14);
      g.fillStyle = RED; g.fillRect(704, 32, 144, 80); fit(BRAND.w, 704, 32, 144, 80, 6);
      g.save(); g.translate(416, 352); g.rotate(-PI / 2); g.fillStyle = RED; g.fillRect(-190, -96, 380, 192); fit(BRAND.w, -180, -80, 360, 160, 0); g.restore();
    }
    if (BRAND.k) { g.clearRect(304, 848, 256, 112); fit(BRAND.k, 304, 848, 256, 112, 8); }
  }
  function loadBrand(g, tex) {
    var D = global.document; if (!D || typeof Image === 'undefined') return;
    function get(urls, key) {
      var i = 0, img = new Image();
      img.onload = function () { if (!(img.naturalWidth > 0)) return img.onerror(); BRAND[key] = img; try { drawBrand(g); tex.needsUpdate = true; } catch (e) { BRAND[key] = null; } };
      img.onerror = function () { i++; if (i < urls.length) img.src = BASE + urls[i]; };
      img.src = BASE + urls[0];
    }
    get(['assets/brand/vans-off-the-wall-blanco.svg', 'assets/brand/vans-off-the-wall-blanco.png'], 'w');
    get(['assets/brand/vans-off-the-wall-negro.svg', 'assets/brand/vans-logo-negro.png'], 'k');
  }
  function rect(x, y, w, h, pad) { pad = pad || 0; return [(x + pad) / AW, 1 - (y + h - pad) / AH, (x + w - pad) / AW, 1 - (y + pad) / AH]; }
  var R_BLANK = [6 / AW, 1 - 10 / AH, 10 / AW, 1 - 6 / AH];
  var R_CHECK = rect(32, 32, 256, 256, 0);        // damero 8×8
  var R_DECK = rect(320, 32, 192, 640, 2);        // gráfica de abajo de la tabla
  var R_GRIP = rect(544, 32, 128, 384, 2);        // lija
  var R_HEEL = rect(704, 32, 144, 80, 1);         // taco rojo VANS OFF THE WALL
  var R_WAFFLE = rect(704, 144, 128, 256, 2);     // suela waffle
  var R_FABRIC = rect(544, 448, 256, 256, 2);     // trama de tela (solo oscurece)
  var R_MAL = rect(32, 704, 512, 128, 0);         // MALIGNO claro
  var R_VANSW = rect(32, 848, 256, 112, 0);       // VANS blanco
  var R_VANSK = rect(304, 848, 256, 112, 0);      // VANS negro
  var R_VANSR = rect(576, 848, 256, 112, 0);      // VANS blanco sobre rojo (asiento, parche)
  var R_NUM = rect(576, 720, 160, 112, 0);        // número de la camiseta
  var R_CHECKF = rect(816, 448, 192, 192, 0);     // damero fino 16×16 (slip-on)
  var R_MLOGO = rect(864, 32, 128, 154, 0);       // M con cuernos (logo de Maligno), crema
  var R_TATTOO = rect(864, 200, 128, 224, 0);     // manga de tatuajes (tinta sobre la piel)
  var R_DENIM = rect(768, 660, 240, 176, 3);      // denim lavado (manchas que oscurecen)
  var R_ROSEW = rect(32, 392, 124, 140, 0), R_ROSEK = rect(164, 392, 124, 140, 0);   // letra manuscrita + rosa (tinta clara / oscura)
  var R_BADGE = rect(32, 540, 144, 144, 0);       // escudo circular con damero y palmeras
  var R_BMXBACK = rect(184, 540, 128, 156, 0);    // espalda de Maligno: rueda de rayos + FIRST IN BMX
  var R_GEAR = rect(230, 586, 36, 36, 0);         // círculo dentado con VANS (centro del panel)
  var R_SITE = rect(32, 340, 256, 40, 0);         // calco con el sitio (www.vans.com.ar)
  var R_FACE = [0, 1, 2, 3, 4].map(function (k) { return rect((k % 4) * 256, 1024 + (k >> 2) * 256, 256, 256, 2); });   // piel y vello facial
  var R_STRAND = rect(256, 1280, 256, 256, 3), R_CURL = rect(512, 1280, 256, 256, 3), R_IRIS = rect(768, 1280, 128, 128, 0);   // hebras, rulo corto, iris
  var SITE = 'www.vans.com.ar', ATLAS_G = null;
  function drawSite(g) { g.clearRect(30, 336, 262, 48); g.save(); g.fillStyle = '#f4f1ea'; g.textAlign = 'center'; g.textBaseline = 'middle'; var fs = 30; g.font = fs + 'px ' + FONT; var mw = g.measureText(SITE).width; if (mw > 248) { fs = Math.floor(fs * 248 / mw); g.font = fs + 'px ' + FONT; } g.fillText(SITE, 160, 361); g.restore(); }
  function setSite(txt) { txt = String(txt || 'www.vans.com.ar'); if (txt === SITE && ATLAS_G) return; SITE = txt; if (ATLAS_G && ATLAS) { drawSite(ATLAS_G); ATLAS.needsUpdate = true; } }

  function drawVans(g, x, y, w, h, fg) {
    g.save(); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    var size = Math.floor(h * 0.66); g.font = size + 'px ' + FONT;
    var mw = g.measureText('VANS').width, sc = Math.min(1, (w * 0.9) / mw);
    g.translate(x + w / 2, y + h * 0.63); g.scale(sc, 1);
    g.fillText('VANS', 0, 0);
    var vw = g.measureText('V').width;
    g.fillRect(-mw / 2 + vw * 0.72, -size * 0.80, mw - vw * 0.72, size * 0.10);    // barra del logo
    g.font = Math.floor(h * 0.17) + 'px ' + FONT;
    g.fillText('"OFF THE WALL"', 0, h * 0.27);
    g.restore();
  }
  function drawAtlas(g) {
    var i, j, s;
    g.clearRect(0, 0, AW, 1024);
    // damero (con sangrado para el mipmapping)
    s = 32;
    for (i = -1; i < 9; i++) for (j = -1; j < 9; j++) { g.fillStyle = ((i + j) & 1) ? '#f6f4ee' : '#141414'; g.fillRect(32 + i * s, 32 + j * s, s, s); }
    g.clearRect(0, 0, AW, 16); g.clearRect(0, 0, 16, 320);
    // tabla: rojo Vans + damero en puntas + wordmark
    g.save(); g.beginPath(); g.rect(320, 32, 192, 640); g.clip();
    g.fillStyle = RED; g.fillRect(320, 32, 192, 640);
    s = 24;
    for (j = 0; j < 5; j++) for (i = 0; i < 8; i++) {
      g.fillStyle = ((i + j) & 1) ? '#f6f4ee' : '#141414';
      g.fillRect(320 + i * s, 32 + j * s, s, s); g.fillRect(320 + i * s, 672 - (j + 1) * s, s, s);
    }
    g.fillStyle = '#141414'; g.fillRect(320, 32 + 5 * s, 192, 6); g.fillRect(320, 672 - 5 * s - 6, 192, 6);
    g.translate(416, 352); g.rotate(-PI / 2);
    drawVans(g, -200, -80, 400, 150, '#ffffff');
    g.restore();
    // lija: casi negra con grano
    g.fillStyle = '#19191b'; g.fillRect(544, 32, 128, 384);
    var r = rng(77);
    for (i = 0; i < 5200; i++) { var v = 18 + Math.floor(r() * 50); g.fillStyle = 'rgb(' + v + ',' + v + ',' + (v + 2) + ')'; g.fillRect(544 + r() * 128, 32 + r() * 384, 1.3, 1.3); }
    g.fillStyle = RED; g.fillRect(544, 216, 128, 5);                               // línea de la lija
    // taco rojo
    g.fillStyle = RED; g.fillRect(704, 32, 144, 80);
    drawVans(g, 708, 34, 136, 76, '#ffffff');
    // suela waffle (goma color caramelo con rombos)
    g.save(); g.beginPath(); g.rect(700, 140, 136, 264); g.clip();
    g.fillStyle = '#b07d4b'; g.fillRect(700, 140, 136, 264);
    g.strokeStyle = '#7d5630'; g.lineWidth = 2.2;
    for (i = -20; i < 24; i++) { g.beginPath(); g.moveTo(704 + i * 14, 144); g.lineTo(704 + i * 14 + 256, 400); g.stroke(); g.beginPath(); g.moveTo(704 + i * 14 + 256, 144); g.lineTo(704 + i * 14, 400); g.stroke(); }
    g.restore();
    // trama de tela: puntitos y vetas que solo oscurecen apenas
    r = rng(5);
    for (i = 0; i < 2600; i++) { g.fillStyle = 'rgba(0,0,0,' + (0.012 + r() * 0.035).toFixed(3) + ')'; g.fillRect(544 + r() * 256, 448 + r() * 256, 1 + r() * 2, 4 + r() * 10); }
    for (i = 0; i < 900; i++) { g.fillStyle = 'rgba(0,0,0,' + (0.012 + r() * 0.03).toFixed(3) + ')'; g.fillRect(544 + r() * 256, 448 + r() * 256, 5 + r() * 8, 1.2); }
    // MALIGNO
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle';
    var size = 96; g.font = 'italic ' + size + 'px ' + FONT;
    var mw = g.measureText('MALIGNO').width; if (mw > 480) { size = Math.floor(size * 480 / mw); g.font = 'italic ' + size + 'px ' + FONT; }
    g.lineJoin = 'round'; g.lineWidth = 12; g.strokeStyle = '#0c0c0c'; g.strokeText('MALIGNO', 288, 762);
    g.fillStyle = '#ffffff'; g.fillText('MALIGNO', 288, 762);
    g.fillStyle = RED; g.fillRect(70, 814, 436, 9); g.fillStyle = '#0c0c0c'; g.fillRect(70, 823, 436, 3);
    g.restore();
    // VANS (blanco, negro, parche rojo)
    drawVans(g, 32, 848, 256, 112, '#ffffff');
    drawVans(g, 304, 848, 256, 112, '#111111');
    g.fillStyle = RED; g.fillRect(576, 848, 256, 112); drawVans(g, 584, 852, 240, 104, '#ffffff');
    // número
    g.save(); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'italic 104px ' + FONT;
    g.lineJoin = 'round'; g.lineWidth = 10; g.strokeStyle = '#0c0c0c'; g.strokeText('13', 656, 780);
    g.fillStyle = '#ffffff'; g.fillText('13', 656, 780); g.restore();
    // logo M con cuernos
    (function () {
      g.save(); g.translate(864 + 14, 32 + 10); g.scale(1.0, 1.1);
      g.fillStyle = '#eadfc8'; g.beginPath();
      g.moveTo(4, 25); g.lineTo(19, 19);
      g.quadraticCurveTo(31, 15, 38, 0); g.quadraticCurveTo(37, 30, 50, 47); g.quadraticCurveTo(63, 30, 62, 0); g.quadraticCurveTo(69, 15, 81, 19);
      g.lineTo(87, 19); g.lineTo(87, 100); g.lineTo(72, 119); g.lineTo(72, 60); g.lineTo(50, 90); g.lineTo(28, 60); g.lineTo(28, 119); g.lineTo(13, 100); g.lineTo(13, 28);
      g.closePath(); g.fill(); g.restore();
    })();
    // espalda de Maligno: marco, rueda de rayos dorados, círculo dentado y FIRST IN BMX
    (function () {
      var x0 = 184, y0 = 540, cx = x0 + 64, cy = y0 + 64, gold = '#b99a5b', cream = '#eadfc8', i, a;
      g.save(); g.beginPath(); g.rect(x0, y0, 128, 156); g.clip();
      g.save(); g.beginPath(); g.rect(x0 + 7, y0 + 5, 114, 118); g.clip();
      g.strokeStyle = gold; g.lineWidth = 1.5; g.lineCap = 'round';
      for (i = 0; i < 18; i++) {
        a = i * PI * 2 / 18 + 0.1;
        var sg = (i & 1) ? 1 : -1, hx = cx + Math.cos(a + sg * 1.25) * 11, hy = cy + Math.sin(a + sg * 1.25) * 11;
        g.beginPath(); g.moveTo(hx, hy); g.lineTo(cx + Math.cos(a) * 110, cy + Math.sin(a) * 110); g.stroke();
        g.beginPath(); g.moveTo(hx + 2.5 * Math.cos(a + 1.57), hy + 2.5 * Math.sin(a + 1.57)); g.lineTo(cx + Math.cos(a + 0.03) * 110, cy + Math.sin(a + 0.03) * 110); g.stroke();
      }
      g.restore();
      g.strokeStyle = cream; g.lineWidth = 1.6; g.strokeRect(x0 + 7, y0 + 5, 114, 118);
      g.fillStyle = cream; g.beginPath();
      for (i = 0; i < 32; i++) { a = i * PI / 16; var rr = (i & 1) ? 17 : 14.5; g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr); }
      g.closePath(); g.fill();
      g.fillStyle = '#121214'; g.beginPath(); g.arc(cx, cy, 12.5, 0, PI * 2); g.fill();
      g.fillStyle = cream; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '9px ' + FONT; g.fillText('VANS', cx, cy + 0.5, 21);
      g.fillStyle = gold; g.font = '17px ' + FONT; g.fillText('FIRST IN BMX', cx, y0 + 141, 114);
      g.restore();
    })();
    // tatuajes: hojas, flores y trazos de tinta
    (function () {
      var r2 = rng(31), k, x0 = 864, y0 = 200, w = 128, h = 224;
      g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
      g.strokeStyle = 'rgba(16,22,26,0.9)'; g.fillStyle = 'rgba(16,22,26,0.74)'; g.lineCap = 'round';
      for (k = 0; k < 64; k++) {
        var cx = x0 + r2() * w, cy = y0 + 8 + r2() * (h - 16), rr = 9 + r2() * 15, a0 = r2() * TAU, n = 5 + Math.floor(r2() * 3), q;
        if (k % 3 === 0) { for (q = 0; q < n; q++) { var aa = a0 + q * TAU / n; g.beginPath(); g.ellipse(cx + Math.cos(aa) * rr * 0.55, cy + Math.sin(aa) * rr * 0.55, rr * 0.5, rr * 0.24, aa, 0, TAU); g.fill(); } g.beginPath(); g.arc(cx, cy, rr * 0.2, 0, TAU); g.fill(); }
        else if (k % 3 === 1) { g.lineWidth = 3.4; g.beginPath(); g.moveTo(cx - rr, cy + rr); g.quadraticCurveTo(cx, cy, cx + rr, cy - rr * 1.4); g.stroke(); for (q = 0; q < 4; q++) { g.beginPath(); g.ellipse(cx - rr + q * rr * 0.5, cy + rr - q * rr * 0.6, rr * 0.36, rr * 0.15, -0.9 + (q & 1 ? 1.2 : 0), 0, TAU); g.fill(); } }
        else { g.lineWidth = 2.5 + r2() * 4; g.beginPath(); g.arc(cx, cy, rr, a0, a0 + 2 + r2() * 2.5); g.stroke(); }
      }
      g.fillStyle = 'rgba(16,22,26,0.3)'; g.fillRect(x0, y0 + 10, w, h - 24);
      g.restore();
      g.clearRect(x0 - 2, y0 - 6, w + 4, 14); g.clearRect(x0 - 2, y0 + h - 12, w + 4, 16);
    })();
    // denim lavado
    (function () {
      var r3 = rng(9), k, x0 = 768, y0 = 660, w = 240, h = 176;
      g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
      for (k = 0; k < 70; k++) { var cx = x0 + r3() * w, cy = y0 + r3() * h, rr = 10 + r3() * 26, gr = g.createRadialGradient(cx, cy, 0, cx, cy, rr); gr.addColorStop(0, 'rgba(0,0,0,' + (0.1 + r3() * 0.16).toFixed(3) + ')'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(cx - rr, cy - rr, rr * 2, rr * 2); }
      for (k = 0; k < 500; k++) { g.fillStyle = 'rgba(0,0,0,' + (0.04 + r3() * 0.1).toFixed(3) + ')'; g.fillRect(x0 + r3() * w, y0 + r3() * h, 1.2, 6 + r3() * 22); }
      g.strokeStyle = 'rgba(0,0,0,0.05)'; g.lineWidth = 1;
      for (k = -h; k < w; k += 4) { g.beginPath(); g.moveTo(x0 + k, y0); g.lineTo(x0 + k + h, y0 + h); g.stroke(); }
      g.restore();
    })();
    // damero fino
    s = 12;
    for (i = -1; i < 17; i++) for (j = -1; j < 17; j++) { g.fillStyle = ((i + j) & 1) ? '#f6f4ee' : '#141414'; g.fillRect(816 + i * s, 448 + j * s, s, s); }
    drawSite(g);
    // estampa de espalda: letra manuscrita + rosa (dibujo propio)
    (function () {
      function rose(x0, y0, ink) {
        g.save(); g.translate(x0, y0); g.strokeStyle = ink; g.fillStyle = ink; g.lineCap = 'round'; g.lineJoin = 'round';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = "italic 40px 'Brush Script MT','Segoe Script','Snell Roundhand',cursive"; g.fillText('Vans', 60, 24);
        g.font = "italic 13px Georgia,'Times New Roman',serif"; g.fillText('off the wall', 62, 47);
        g.lineWidth = 2.4; g.beginPath(); g.moveTo(62, 132); g.bezierCurveTo(54, 112, 70, 100, 62, 84); g.stroke();                      // tallo
        var k; for (k = 0; k < 2; k++) { g.save(); g.translate(62 + (k ? 3 : -3), 112 - k * 10); g.rotate(k ? 0.9 : -0.9); g.beginPath(); g.ellipse(0, -10, 5, 11, 0, 0, TAU); g.stroke(); g.restore(); }   // hojas
        g.lineWidth = 2.2; g.beginPath(); g.arc(62, 70, 15, 0, TAU); g.stroke();
        for (k = 0; k < 5; k++) { var a = k * TAU / 5 + 0.4; g.beginPath(); g.arc(62 + Math.cos(a) * 6, 70 + Math.sin(a) * 6, 9, a - 1.3, a + 1.3); g.stroke(); }                             // pétalos
        g.fillStyle = RED; g.beginPath(); g.arc(62, 70, 3.2, 0, TAU); g.fill();
        g.restore();
      }
      rose(32, 392, '#f2efe8'); rose(164, 392, '#17171a');
      // escudo: damero adentro de un círculo, aro doble y dos palmeras
      g.save(); g.translate(32 + 72, 540 + 72);
      g.save(); g.beginPath(); g.arc(0, 0, 58, 0, TAU); g.clip();
      var q, w2; for (q = -5; q < 5; q++) for (w2 = -5; w2 < 5; w2++) { g.fillStyle = ((q + w2) & 1) ? '#f4f1ea' : '#141414'; g.fillRect(q * 13, w2 * 13, 13, 13); }
      g.restore();
      g.lineWidth = 7; g.strokeStyle = '#f4f1ea'; g.beginPath(); g.arc(0, 0, 61, 0, TAU); g.stroke(); g.lineWidth = 2.5; g.strokeStyle = '#141414'; g.beginPath(); g.arc(0, 0, 66, 0, TAU); g.stroke();
      function palm(px, h, lean) { g.strokeStyle = '#141414'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(px, 50); g.quadraticCurveTo(px + lean, 50 - h * 0.5, px + lean * 1.6, 50 - h); g.stroke(); g.strokeStyle = '#f4f1ea'; g.lineWidth = 2.5; g.beginPath(); g.moveTo(px, 50); g.quadraticCurveTo(px + lean, 50 - h * 0.5, px + lean * 1.6, 50 - h); g.stroke(); var tx = px + lean * 1.6, ty = 50 - h, f; for (f = 0; f < 6; f++) { var fa = -PI + f * PI / 5; g.strokeStyle = '#141414'; g.lineWidth = 5; g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(fa) * 14, ty + Math.sin(fa) * 14 - 6, tx + Math.cos(fa) * 24, ty + Math.sin(fa) * 16 + 6); g.stroke(); g.strokeStyle = '#f4f1ea'; g.lineWidth = 2; g.stroke(); } }
      palm(-14, 70, -6); palm(16, 54, 7);
      g.restore();
    })();
    drawBrand(g);
  }
  function atlas() {
    if (ATLAS) return ATLAS;
    var c = document.createElement('canvas'); c.width = AW; c.height = AH;
    var g = c.getContext('2d');
    drawAtlas(g); drawFaceAtlas(g);
    var tex = new T.CanvasTexture(c);
    if ('colorSpace' in tex && T.SRGBColorSpace !== undefined) tex.colorSpace = T.SRGBColorSpace;
    else if (T.sRGBEncoding !== undefined) tex.encoding = T.sRGBEncoding;
    tex.premultiplyAlpha = true;
    tex.anisotropy = 8;
    ATLAS = tex; ATLAS_G = g;
    loadBrand(g, tex);
    // si la tipografía de marca todavía no cargó, redibujar cuando esté
    try {
      var d = global.document;
      if (d && d.fonts && d.fonts.load && !d.fonts.check("40px 'Archivo Black'")) {
        d.fonts.load("40px 'Archivo Black'").then(function (f) { if (f && f.length) { drawAtlas(g); tex.needsUpdate = true; } }, function () {});
      }
    } catch (e) { /* sin API de fuentes */ }
    return tex;
  }

  /* ───────────────────────── material único ───────────────────────── */
  // aPbr = (rugosidad, metal) por vértice. El atlas se compone por alfa sobre el color del vértice
  // (alfa 0 = color liso; alfa 1 = textura), así un mismo material sirve para tela, piel, goma, metal y logos.
  var FAB = [0.92, 0], SKIN = [0.6, -1], RUB = [0.74, 0], HAIR = [0.46, 0], GLOSS = [0.26, 0.06], METAL = [0.3, 0.42], PAINT = [0.3, 0.2], SUEDE = [0.98, 0], EYE = [0.08, 0], DECAL = [0.26, 2.06], DECALF = [0.92, 2];
  var MAT = null, RIM = { value: new T.Color('#ffe2b8') }, RIMK = { value: 0.55 };
  function material() {
    if (MAT) return MAT;
    var m = new T.MeshStandardMaterial({ map: atlas(), vertexColors: true, roughness: 1, metalness: 0 });
    m.onBeforeCompile = function (sh) {
      var hd = !!(global.VS_FX && global.VS_FX.on); sh.uniforms.uRim = RIM; sh.uniforms.uRimK = hd ? { value: 0.16 } : RIMK;
      sh.vertexShader = 'attribute vec2 aPbr;\nvarying vec2 vPbr;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPbr = aPbr;');
      var f = 'varying vec2 vPbr;\nuniform vec3 uRim;\nuniform float uRimK;\n' + sh.fragmentShader;
      var uvName = (T.ShaderChunk && T.ShaderChunk.map_fragment && T.ShaderChunk.map_fragment.indexOf('vMapUv') >= 0) ? 'vMapUv' : 'vUv';
      f = f.replace('#include <map_fragment>', '');
      f = f.replace('#include <color_fragment>', '#include <color_fragment>\n#ifdef USE_MAP\n vec4 txl = texture2D( map, ' + uvName + ' );\n if ( vPbr.y > 1.5 && txl.a < 0.12 ) discard; diffuseColor.rgb = diffuseColor.rgb * ( 1.0 - txl.a ) + txl.rgb;\n#endif');
      f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = clamp( vPbr.x, 0.04, 1.0 );');
      f = f.replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor = max( vPbr.y > 1.5 ? vPbr.y - 2.0 : vPbr.y, 0.0 );');
      var line = 'vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
      if (f.indexOf(line) >= 0) {
        f = f.replace(line, line + '\n float rimF = 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 );\n rimF = rimF * rimF * rimF * ( 0.35 + 0.65 * clamp( normal.y * 0.5 + 0.5, 0.0, 1.0 ) );\n outgoingLight += uRim * ( 0.3 + 0.7 * diffuseColor.rgb ) * rimF * uRimK;\n float skF = step( vPbr.y, -0.5 );\n outgoingLight += skF * diffuseColor.rgb * vec3( 0.235, 0.078, 0.042 ) * ( 0.75 + 0.6 * ( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ) ) );');
      }
      if (hd) {          // calidad alta: trama y arrugas en la tela, poros y rubor en la piel, mechones en el pelo
        sh.vertexShader = sh.vertexShader.replace('attribute vec2 aPbr;', 'attribute vec2 aPbr;\nvarying vec3 vPO;').replace(' vPbr = aPbr;', ' vPbr = aPbr; vPO = position;');
        f = f.replace('void main() {', ['varying vec3 vPO;',
          'float rh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}',
          'float rn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(rh(i),rh(i+vec3(1,0,0)),f.x),mix(rh(i+vec3(0,1,0)),rh(i+vec3(1,1,0)),f.x),f.y),mix(mix(rh(i+vec3(0,0,1)),rh(i+vec3(1,0,1)),f.x),mix(rh(i+vec3(0,1,1)),rh(i+vec3(1,1,1)),f.x),f.y),f.z);}',
          'float wr(vec3 p){float a=rn(p*vec3(15.,21.,15.)+rn(p*7.)*2.2);float b=rn(p*vec3(40.,52.,40.)+a*2.);return abs(a-.5)*1.5+b*.28;}',
          'vec3 pert(vec3 n,float h){vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec3 r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-g);}', 'void main() {'].join('\n'));
        f = f.replace('#include <normal_fragment_maps>', ['#include <normal_fragment_maps>',
          'float isSk=step(vPbr.y,-.5);float isCl=(1.-isSk)*step(.86,vPbr.x)*step(vPbr.y,1.5);float isHa=(1.-isSk)*step(abs(vPbr.x-.46),.02);float isDen=isCl*step(abs(vPbr.x-.9),.008);',
          '{float w=wr(vPO);vec3 pd=vec3(vPO.x*8.+vPO.y*3.5,vPO.y*5.-abs(vPO.x)*9.,vPO.z*8.);float dr=rn(pd)+.45*rn(pd*2.3+4.);float weave=isDen>.5?sin((vPO.x+vPO.y*1.6+vPO.z)*1500.)*.5+.5:(sin(vPO.x*1300.)*sin(vPO.y*1300.)+sin(vPO.z*1300.)*sin(vPO.y*1300.+1.))*.5;',
          ' float lod=1.-smoothstep(.25,1.,fwidth(vPO.y)*520.);normal=pert(normal,isCl*(mix(dr*.0095,w*.0105,isDen)+weave*.00045*lod)+isSk*rn(vPO*330.)*.00055*lod+isHa*(rn(vec3(vPO.x*300.,vPO.y*10.,vPO.z*300.))*.003));',
          ' float fz=1.-clamp(dot(normalize(vViewPosition),normal),0.,1.);diffuseColor.rgb*=1.-isCl*mix(smoothstep(.55,.15,dr)*.10,smoothstep(.42,.05,w)*.16,isDen)+isCl*weave*.05*lod;',
          ' diffuseColor.rgb+=isCl*diffuseColor.rgb*pow(fz,3.)*.35;',
          ' float bl=rn(vPO*26.)-.5;diffuseColor.rgb*=1.+isSk*vec3(.10,-.03,-.06)*bl*1.6+isSk*(rn(vPO*210.)-.5)*.07;diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.93,1.,1.16),isSk);',
          ' diffuseColor.rgb*=1.+isHa*(rn(vec3(vPO.x*260.,vPO.y*7.,vPO.z*260.))-.5)*.7;roughnessFactor=mix(roughnessFactor,.52+rn(vPO*120.)*.14,isSk);}'].join('\n'));
        f = f.replace('outgoingLight += skF * diffuseColor.rgb * vec3( 0.235, 0.078, 0.042 )', 'outgoingLight += skF * diffuseColor.rgb * vec3( 0.085, 0.026, 0.014 )');
      }
      sh.fragmentShader = f;
    };
    m.envMapIntensity = 0.55;
    m.customProgramCacheKey = function () { return 'vs-rider-v3'; };
    MAT = m;
    return m;
  }
  var MATHI = null;
  function bumpTex() {
    var c = document.createElement('canvas'); c.width = 512; c.height = 512 * AH / AW;
    var g = c.getContext('2d'), r = rng(3), i;
    g.fillStyle = '#808080'; g.fillRect(0, 0, 512, c.height);
    for (i = 0; i < 9000; i++) { var v = 96 + Math.floor(r() * 70); g.fillStyle = 'rgb(' + v + ',' + v + ',' + v + ')'; g.fillRect(272 + r() * 128, 224 + r() * 128, 1.4, 1 + r() * 2.5); }      // gamuza (zona de tela)
    for (i = 0; i < 96; i += 2) { g.fillStyle = 'rgba(40,40,40,0.5)'; g.fillRect(408, 224 + i, 96, 1); g.fillRect(408 + i, 224, 1, 96); }                                                        // trama de lona (damero fino)
    g.strokeStyle = '#383838'; g.lineWidth = 1.4;
    for (i = -20; i < 24; i++) { g.beginPath(); g.moveTo(352 + i * 7, 72); g.lineTo(352 + i * 7 + 128, 200); g.stroke(); g.beginPath(); g.moveTo(352 + i * 7 + 128, 72); g.lineTo(352 + i * 7, 200); g.stroke(); }
    g.fillStyle = '#808080'; g.fillRect(0, 0, 350, 220); g.fillRect(418, 0, 94, 220);
    var t = new T.CanvasTexture(c); return t;
  }
  function materialHi() {
    if (MATHI) return MATHI;
    var base = material(), m = base.clone();
    m.onBeforeCompile = base.onBeforeCompile; m.customProgramCacheKey = function () { return 'vs-rider-v2-hi'; };
    m.bumpMap = bumpTex(); m.bumpScale = 1.6;
    MATHI = m; return m;
  }

  /* ───────────────────────── geometría: constructor con fusión ───────────────────────── */
  var _m4 = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _v = new T.Vector3(), _s = new T.Vector3(), _c = new T.Color();
  var UPV = new T.Vector3(0, 1, 0);

  function Builder() { this.P = []; this.N = []; this.C = []; this.U = []; this.B = []; this.I = []; this.n = 0; }
  // o: {c: color | function(v3, outColor), p:[x,y,z], r:[x,y,z], s:n|[x,y,z], m:Matrix4, pbr:[rug,metal], uv:rect, uvFn:function(v3,out2)}
  Builder.prototype.add = function (g, o) {
    o = o || {};
    if (o.p || o.r || o.s != null) {
      var p = o.p || [0, 0, 0], r = o.r || [0, 0, 0], s = o.s == null ? 1 : o.s;
      if (typeof s === 'number') s = [s, s, s];
      _e.set(r[0], r[1], r[2], 'XYZ'); _q.setFromEuler(_e);
      _m4.compose(_v.set(p[0], p[1], p[2]), _q, _s.set(s[0], s[1], s[2]));
      g.applyMatrix4(_m4);
    }
    if (o.m) g.applyMatrix4(o.m);
    var pa = g.attributes.position.array, na = g.attributes.normal.array, ua = g.attributes.uv ? g.attributes.uv.array : null;
    var n = pa.length / 3, k, base = this.n, pbr = o.pbr || FAB, uv = o.uv, fn = typeof o.c === 'function' ? o.c : null;
    if (o.raw) {          // geometría ya armada por otro Builder: copiar atributos tal cual
      var ca = g.attributes.color.array, ba = g.attributes.aPbr.array;
      for (k = 0; k < n; k++) {
        this.P.push(pa[k * 3], pa[k * 3 + 1], pa[k * 3 + 2]); this.N.push(na[k * 3], na[k * 3 + 1], na[k * 3 + 2]);
        this.C.push(ca[k * 3], ca[k * 3 + 1], ca[k * 3 + 2]); this.U.push(ua[k * 2], ua[k * 2 + 1]); this.B.push(ba[k * 2], ba[k * 2 + 1]);
      }
      var ir = g.index.array; for (k = 0; k < ir.length; k++) this.I.push(base + ir[k]);
      this.n += n; g.dispose(); return this;
    }
    var cr = 1, cg = 1, cb = 1;
    if (!fn) { var cc = o.c instanceof T.Color ? o.c : _c.set(o.c || '#ffffff'); cr = cc.r; cg = cc.g; cb = cc.b; }
    var bu = (R_BLANK[0] + R_BLANK[2]) / 2, bv = (R_BLANK[1] + R_BLANK[3]) / 2;
    for (k = 0; k < n; k++) {
      var x = pa[k * 3], y = pa[k * 3 + 1], z = pa[k * 3 + 2];
      this.P.push(x, y, z); this.N.push(na[k * 3], na[k * 3 + 1], na[k * 3 + 2]);
      if (fn) { _c.setRGB(1, 1, 1); fn(_v.set(x, y, z), _c, ua ? ua[k * 2] : 0, ua ? ua[k * 2 + 1] : 0); this.C.push(_c.r, _c.g, _c.b); }
      else this.C.push(cr, cg, cb);
      if (uv) {
        var uu = ua ? ua[k * 2] : 0, vv = ua ? ua[k * 2 + 1] : 0;
        if (o.uvFn) { var t2 = o.uvFn(_v.set(x, y, z)); uu = t2[0]; vv = t2[1]; }
        this.U.push(uv[0] + (uv[2] - uv[0]) * uu, uv[1] + (uv[3] - uv[1]) * vv);
      } else this.U.push(bu, bv);
      this.B.push(pbr[0], pbr[1]);
    }
    if (g.index) { var ia = g.index.array; for (k = 0; k < ia.length; k++) this.I.push(base + ia[k]); }
    else for (k = 0; k < n; k++) this.I.push(base + k);
    this.n += n;
    g.dispose();
    return this;
  };
  Builder.prototype.build = function () {
    var out = new T.BufferGeometry();
    out.setAttribute('position', new T.Float32BufferAttribute(this.P, 3));
    out.setAttribute('normal', new T.Float32BufferAttribute(this.N, 3));
    out.setAttribute('color', new T.Float32BufferAttribute(this.C, 3));
    out.setAttribute('uv', new T.Float32BufferAttribute(this.U, 2));
    out.setAttribute('aPbr', new T.Float32BufferAttribute(this.B, 2));
    out.setIndex(this.n > 65535 ? new T.Uint32BufferAttribute(this.I, 1) : new T.Uint16BufferAttribute(this.I, 1));
    out.computeBoundingSphere();
    return out;
  };
  Builder.prototype.mesh = function (name) { var m = new T.Mesh(this.build(), material()); m.castShadow = true; m.receiveShadow = false; if (name) m.name = name; return m; };

  // normales suaves soldando vértices coincidentes (costuras de lathe/esfera, polos)
  function smooth(g) {
    g.computeVertexNormals();
    var p = g.attributes.position, n = g.attributes.normal, map = {}, i, key, a, q = 20000;
    for (i = 0; i < p.count; i++) {
      key = Math.round(p.getX(i) * q) + '_' + Math.round(p.getY(i) * q) + '_' + Math.round(p.getZ(i) * q);
      a = map[key]; if (!a) a = map[key] = [0, 0, 0, []];
      a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); a[3].push(i);
    }
    for (key in map) {
      a = map[key];
      var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
      for (i = 0; i < a[3].length; i++) n.setXYZ(a[3][i], a[0] / l, a[1] / l, a[2] / l);
    }
    return g;
  }
  // esculpir: fn(v3, u, v) modifica el vértice; después recalcula normales suaves
  function sculpt(g, fn) {
    var p = g.attributes.position, uv = g.attributes.uv, i;
    for (i = 0; i < p.count; i++) {
      _v.set(p.getX(i), p.getY(i), p.getZ(i));
      fn(_v, uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      p.setXYZ(i, _v.x, _v.y, _v.z);
    }
    return smooth(g);
  }
  function sph(r, ws, hs) { return new T.SphereGeometry(r, ws || 16, hs || 12); }
  function ell(rx, ry, rz, ws, hs) { var g = new T.SphereGeometry(1, ws || 14, hs || 10); g.scale(rx, ry, rz); return g; }
  function cyl(rt, rb, h, s, open) { return new T.CylinderGeometry(rt, rb, h, s || 14, 1, !!open); }
  function tor(r, t, rs, ts, arc) { return new T.TorusGeometry(r, t, rs || 8, ts || 20, arc || TAU); }
  // perfil [[y, r], ...] -> puntos densos (spline) para LatheGeometry
  function prof(pts, rows) {
    var cv = new T.SplineCurve(pts.map(function (p) { return new T.Vector2(p[1], p[0]); }));
    var out = cv.getPoints(rows || 16), i;
    for (i = 0; i < out.length; i++) if (out[i].x < 1e-4) out[i].x = 1e-4;
    out[0].x = pts[0][1] < 1e-3 ? 1e-4 : out[0].x; out[out.length - 1].x = pts[pts.length - 1][1] < 1e-3 ? 1e-4 : out[out.length - 1].x;
    return out;
  }
  function lathe(pts, radial, rows, phi0, phiLen) { return new T.LatheGeometry(prof(pts, rows), radial || 16, phi0 || 0, phiLen == null ? TAU : phiLen); }
  // cápsula a lo largo de +Y desde 0 hasta len, radios r0 (abajo) y r1 (arriba)
  function capsule(len, r0, r1, radial, mid) {
    var pts = [[-r0, 0], [-r0 * 0.72, r0 * 0.70], [0, r0]];
    if (mid) for (var i = 0; i < mid.length; i++) pts.push([len * mid[i][0], mid[i][1]]);
    pts.push([len, r1], [len + r1 * 0.72, r1 * 0.70], [len + r1, 0]);
    return lathe(pts, radial || 14, 14 + (mid ? mid.length * 3 : 0));
  }
  // tubo suave por una lista de puntos; radio fijo o función de t (0..1); con tapas esféricas
  function tubeGeo(points, radius, radial, segs) {
    var cv = new T.CatmullRomCurve3(points.map(function (p) { return p.isVector3 ? p : new T.Vector3(p[0], p[1], p[2]); }), false, 'centripetal');
    segs = segs || points.length * 4; radial = radial || 8;
    var g = new T.TubeGeometry(cv, segs, 1, radial, false);
    var p = g.attributes.position, n = g.attributes.normal, i, j, rf = typeof radius === 'function' ? radius : null;
    var c = new T.Vector3();
    for (i = 0; i <= segs; i++) {
      cv.getPointAt(i / segs, c);
      var rr = rf ? rf(i / segs) : radius;
      for (j = 0; j <= radial; j++) {
        var k = i * (radial + 1) + j;
        p.setXYZ(k, c.x + n.getX(k) * rr, c.y + n.getY(k) * rr, c.z + n.getZ(k) * rr);
      }
    }
    return g;
  }
  function tube(b, points, radius, o, radial, segs, caps) {
    var pts = points.map(function (p) { return p.isVector3 ? p : new T.Vector3(p[0], p[1], p[2]); });
    b.add(tubeGeo(pts, radius, radial, segs), o);
    if (caps !== false) {
      var r0 = typeof radius === 'function' ? radius(0) : radius, r1 = typeof radius === 'function' ? radius(1) : radius;
      var oo = { c: o.c, pbr: o.pbr };
      b.add(sph(r0, Math.min(8, radial || 8), 4), { c: oo.c, pbr: oo.pbr, p: [pts[0].x, pts[0].y, pts[0].z] });
      b.add(sph(r1, Math.min(8, radial || 8), 4), { c: oo.c, pbr: oo.pbr, p: [pts[pts.length - 1].x, pts[pts.length - 1].y, pts[pts.length - 1].z] });
    }
  }
  // tubo recto entre dos puntos (cuadro de la bici, rayos)
  function rod(b, a, c, r, o, radial, r2) {
    var d = new T.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]), l = d.length(); d.normalize();
    var q = new T.Quaternion().setFromUnitVectors(UPV, d), g = new T.CylinderGeometry(r2 == null ? r : r2, r, l, radial || 12, 1, true);
    var m = new T.Matrix4().compose(new T.Vector3((a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2), q, new T.Vector3(1, 1, 1));
    b.add(g, { c: o.c, pbr: o.pbr, m: m, uv: o.uv });
  }
  // caja redondeada (esquinas suaves, normales analíticas)
  function rbox(w, h, d, r, seg) {
    seg = seg || 3;
    var g = new T.BoxGeometry(w, h, d, seg, seg, seg), p = g.attributes.position, n = g.attributes.normal, i;
    var hx = w / 2 - r, hy = h / 2 - r, hz = d / 2 - r;
    for (i = 0; i < p.count; i++) {
      var x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      var cx = clamp(x, -hx, hx), cy = clamp(y, -hy, hy), cz = clamp(z, -hz, hz);
      var dx = x - cx, dy = y - cy, dz = z - cz, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      p.setXYZ(i, cx + dx / l * r, cy + dy / l * r, cz + dz / l * r); n.setXYZ(i, dx / l, dy / l, dz / l);
    }
    return g;
  }
  // parche curvo sobre una superficie de revolución esculpida (para logos): reutiliza perfil + deformación
  function patch(pts, rows, radial, phi0, phiLen, fn, off) {
    var g = new T.LatheGeometry(pts, radial, phi0, phiLen);
    if (fn) sculpt(g, fn);
    var p = g.attributes.position, n = g.attributes.normal, i;
    for (i = 0; i < p.count; i++) p.setXYZ(i, p.getX(i) + n.getX(i) * off, p.getY(i) + n.getY(i) * off, p.getZ(i) + n.getZ(i) * off);
    return g;
  }
  // tramo de un perfil denso entre dos alturas, remuestreado (para parches de logos)
  function bandOf(pf, y0, y1, n) {
    var out = [], i, j;
    for (i = 0; i <= n; i++) {
      var y = y0 + (y1 - y0) * i / n, r = null;
      for (j = 0; j < pf.length - 1; j++) { var a = pf[j], b = pf[j + 1]; if (b.y > a.y && a.y <= y && b.y >= y) r = a.x + (b.x - a.x) * (y - a.y) / (b.y - a.y); }
      out.push(new T.Vector2(r == null ? pf[0].x : r, y));
    }
    return out;
  }
  function flipFaces(g) { var ix = g.index.array, k, t; for (k = 0; k < ix.length; k += 3) { t = ix[k]; ix[k] = ix[k + 1]; ix[k + 1] = t; } g.index.needsUpdate = true; g.computeVertexNormals(); return g; }
  // asegura caras hacia afuera respecto de un centro
  function outward(g, cx, cy, cz) {
    g.computeVertexNormals();
    var p = g.attributes.position, n = g.attributes.normal, s = 0, i;
    for (i = 0; i < p.count; i++) s += n.getX(i) * (p.getX(i) - cx) + n.getY(i) * (p.getY(i) - cy) + n.getZ(i) * (p.getZ(i) - cz);
    if (s < 0) flipFaces(g);
    return g;
  }

  /* ───────────────────────── personajes ───────────────────────── */
  var SKINS = ['#f3cfae', '#e8b98e', '#d9a273', '#c68a55', '#a9703f', '#8b572e', '#6b4226', '#4d2f1c'];
  var HAIRC = ['#17110e', '#2e1c12', '#4f3220', '#7a5230', '#b98a48', '#d9bd72', '#a83a1e', '#2b2b33', '#3b6f8f', '#b0368a', '#e8e2d6'];
  var HAIRS = ['short', 'buzz', 'long', 'curly', 'bun', 'afro', 'short', 'none', 'curly', 'short'];
  var HAIRS_F = ['ponytail', 'braids', 'bob', 'curly', 'long', 'long', 'ponytail', 'braids', 'curly', 'bob'];
  var SHIRTS = ['#16161a', '#f2efe8', '#16161a', '#ffffff', '#9a9fa6', '#e9e4d8', '#1d1d22', '#f2efe8', '#c9ccd1', '#16161a'];
  // color de prenda seguro para la marca: nada de rojo ni colores saturados (el rojo queda para detalles chicos)
  function safeGarment(hex) { var c = col(hex), h = {}; c.getHSL(h); if (h.s < 0.28) return hex; return h.l > 0.5 ? '#f2efe8' : '#16161a'; }
  var PANTS = ['#2b3a55', '#1c1c20', '#5e4c38', '#7d8591', '#3d4f3a', '#141417', '#9a8a70', '#3a4763', '#55606e'];
  var EYES = ['#3b2616', '#4a2f1a', '#2f4f3a', '#3d5f7f', '#1f1611', '#5a3d22'];

  var DEF_SKATER = { skin: '#e0ac7a', hairStyle: 'short', hair: '#2b1d14', shirt: '#D3202F', gender: 'male', shirtStyle: 'tee', pants: '#1c1c1f', pantsFit: 'baggy', hat: 'none', hatColor: '#111111', capBack: false, eyes: '#3b2616' };
  var DEF_MALIGNO = { skin: '#c79a70', hairStyle: 'short', hair: '#17120f', shirt: '#121214', shirtStyle: 'tee', oversized: true, logo: 'M', accent: RED, pants: '#34435e', pantsFit: 'jeans', hat: 'helmet', hatColor: '#0e0e10', glove: '#1a1b22', name: 'Maligno', gender: 'male', beard: 0.35, facial: 'beard', legW: 0.76, earrings: true, tattoo: true, chain: true, brow: 'thick', eyes: '#3a2414', build: 1.04 };

  function randomSkater(seed, opts) {
    if (seed == null) seed = Math.floor(Math.random() * 4294967296);
    var r = rng(typeof seed === 'string' ? hashStr(seed) : seed);
    var gender = opts && opts.gender;
    var gRoll = r();
    if (gender !== 'male' && gender !== 'female') gender = gRoll < 0.5 ? 'male' : 'female';
    var f = gender === 'female';
    var hatRoll = r(), hat;
    if (f) hat = hatRoll < 0.72 ? 'none' : (hatRoll < 0.87 ? 'bucket' : (hatRoll < 0.94 ? 'beanie' : 'cap'));
    else hat = hatRoll < 0.42 ? 'none' : (hatRoll < 0.74 ? 'cap' : 'beanie');
    var c = {
      id: 'skater-' + (seed | 0), name: 'Skater', vehicle: 'skate', gender: gender,
      skin: pick(r, SKINS), hairStyle: pick(r, f ? HAIRS_F : HAIRS), hair: pick(r, HAIRC),
      shirt: pick(r, SHIRTS), shirtStyle: r() < 0.4 ? 'hoodie' : 'tee',
      pants: pick(r, PANTS), pantsFit: r() < 0.6 ? 'baggy' : 'slim',
      hat: hat, hatColor: pick(r, ['#111111', '#f2f2f2', '#111111', '#8a8f96', '#e9e4d8', '#2b3a55']),
      capBack: r() < 0.35
    };
    if (f) {
      c.cropped = c.shirtStyle === 'hoodie' && r() < 0.4;
      c.oversized = c.shirtStyle === 'tee';
      var pr = r();
      c.pantsFit = pr < 0.45 ? 'baggy' : (pr < 0.75 ? 'wide' : 'shorts');
    } else if (r() < 0.22) c.pantsFit = 'shorts';
    c.eyes = pick(r, EYES);
    if (f && c.shirtStyle === 'tee') { var tr0 = r(); if (tr0 < 0.36) { c.shirtStyle = 'tank'; c.oversized = false; c.cropped = r() < 0.6; } else if (tr0 < 0.7) { c.oversized = false; c.cropped = true; } }
    c.brow = pick(r, ['soft', 'thick', 'arched', 'straight']);
    if (!f) { var fr0 = r(); c.facial = fr0 < 0.42 ? 'none' : (fr0 < 0.62 ? 'stubble' : (fr0 < 0.74 ? 'moustache' : (fr0 < 0.9 ? 'beard' : 'goatee'))); if (c.facial !== 'none') c.beard = 0.3; }
    var pf0 = r(); if (c.pantsFit !== 'shorts') { if (pf0 < 0.36) c.pantsFit = 'jeans'; else if (pf0 < 0.6) c.pantsFit = 'jogger'; }
    if (c.pantsFit === 'jeans') c.pants = pick(r, ['#5d6068', '#5b7396', '#3d4d6b', '#7b8794']);
    if (c.pantsFit === 'jogger') c.pants = pick(r, ['#9aa0a6', '#6f757d', '#2a2c33', '#b8b2a4']);
    c.earrings = r() < (f ? 0.88 : 0.15);
    if (f) {
      if (c.shirtStyle === 'hoodie' && r() < 0.55) { c.shirtStyle = r() < 0.5 ? 'tank' : 'tee'; c.oversized = false; c.cropped = true; }
      var fp = r();
      if (c.pantsFit === 'jeans') c.pants = pick(r, ['#8fb0d4', '#a4bedb', '#7d9cc4', '#c9d6e4']);
      else if (c.pantsFit === 'wide' || fp < 0.3) { c.pantsFit = 'wide'; c.pants = pick(r, ['#b59a72', '#c8b08a', '#8a7b66', '#e3d6bd']); c.keepPants = true; }
    }
    c.sock = pick(r, ['#f2efe8', '#f2efe8', '#16161a', '#f2efe8']);
    c.design = pick(r, ['logo', 'rose', 'badge', 'checker', 'logo', 'rose', 'badge']);
    c.freckles = r() < 0.25;
    return c;
  }

  var DEF_OUT = {
    'old-skool': { shoe: 'old-skool', top: '#111111', pants: '#2d3b57' },
    'slip-on-checker': { shoe: 'slip-on', top: '#f1f1f1', pants: '#1d1d1d' },
    'sk8-hi': { shoe: 'sk8-hi', top: '#D3202F', pants: '#242424' },
    'knu-skool': { shoe: 'knu', top: '#e9e4d8', pants: '#14141a' }
  };
  function shoeModel(s) { s = String(s || ''); return s.indexOf('sk8') >= 0 ? 'sk8-hi' : s.indexOf('slip') >= 0 ? 'slip-on' : s.indexOf('knu') >= 0 ? 'knu' : s.indexOf('auth') >= 0 ? 'authentic' : s.indexOf('era') >= 0 ? 'era' : 'old-skool'; }
  function getOutfit(id) {
    var cfg = global.VS_CONFIG && global.VS_CONFIG.outfits, o = null, i;
    if (cfg) {
      if (Array.isArray(cfg)) { for (i = 0; i < cfg.length; i++) if (cfg[i] && cfg[i].id === id) o = cfg[i]; }
      else o = cfg[id] || null;
    }
    var base = DEF_OUT[id] || DEF_OUT['old-skool'];
    var cl = (o && o.clothes) || {}, sc = (o && o.shoeColors) || {};
    return {
      id: id, shoe: shoeModel((o && (o.shoe || o.model)) || id || base.shoe),
      top: (o && (cl.top || o.top || o.shirt)) || null,
      pants: (o && (cl.pants || o.pants)) || null,
      cap: (o && (cl.cap || o.cap)) || null,
      shoeColor: sc.upper || null, shoeAccent: sc.accent || null,
      baseTop: base.top, basePants: base.pants
    };
  }
  function normChar(ch, outfit, vehicle) {
    var base = vehicle === 'bmx' ? DEF_MALIGNO : DEF_SKATER, c = {}, k;
    for (k in base) c[k] = base[k];
    if (ch) for (k in ch) if (ch[k] != null) c[k] = ch[k];
    if (ch) {
      if (ch.top && !ch.shirt) c.shirt = ch.top;
      if (ch.cap && !ch.hatColor) c.hatColor = ch.cap;
    }
    if (outfit.top) c.shirt = outfit.top;
    c.shirt = safeGarment(c.shirt);
    if (outfit.pants && c.pantsFit !== 'jeans' && !c.keepPants) c.pants = outfit.pants;
    if (outfit.cap) { if (c.hat === 'cap' || c.hat === 'beanie') c.hatColor = outfit.cap; }
    if (c.hat !== 'helmet') c.hatColor = safeGarment(c.hatColor);
    if (vehicle === 'bmx') {
      // Maligno: remera negra con la M (o verde petróleo con VANS), jean oscuro, casco negro brillante
      for (k in DEF_MALIGNO) if (k !== 'skin' && k !== 'hair') c[k] = DEF_MALIGNO[k];
      if (ch && ch.skin && ch.skin !== '#b9825a') c.skin = ch.skin;
      if (outfit.id === 'slip-on-checker' || outfit.id === 'knu-skool') { c.shirt = '#ece8de'; c.logo = 'VANS'; }
    }
    if (c.pantsFit === 'jeans' && lum(c.pants) < 0.02) c.pants = '#4a4d55';
    if (c.pantsFit === 'skirt') c.pantsFit = 'shorts';
    return c;
  }

  /* ───────────────────────── cabeza ───────────────────────── */
  var HR = 0.124, HCY = 0.143, HCZ = 0.014;       // radio y centro del cráneo (origen = base del cuello)
  var EYE_Y = -0.004, EYE_X = 0.0315, MOUTH_Y = -0.0815;       // medidas de la cara en metros, desde HCY
  var WID_M = [-1, 0.8, -0.95, 0.75, -0.85, 0.67, -0.65, 0.615, -0.4, 0.635, -0.1, 0.66, 0.2, 0.685, 0.5, 0.7, 1, 0.68];
  var WID_F = [-1, 0.68, -0.95, 0.63, -0.85, 0.565, -0.65, 0.565, -0.4, 0.61, -0.1, 0.642, 0.2, 0.655, 0.5, 0.672, 1, 0.665];
  var NOSE_H = [-0.07, 0, -0.0655, 0.0005, -0.0605, 0.005, -0.0555, 0.0165, -0.049, 0.0212, -0.042, 0.0222, -0.03, 0.0178, -0.015, 0.0118, 0, 0.0068, 0.012, 0.003, 0.026, 0];
  var NOSE_W = [-0.07, 0.009, -0.058, 0.0105, -0.048, 0.0112, -0.038, 0.0098, -0.02, 0.0078, 0, 0.0062, 0.026, 0.007];
  // variaciones de cara (se fijan al armar cada cabeza): ancho de mandíbula, nariz, pómulos
  var FV = { jaw: 0, nw: 1, nh: 1, ck: 1, brow: 1 };
  function g2(a, sa, b, sb) { return Math.exp(-(a * a) / (sa * sa) - (b * b) / (sb * sb)); }
  // superficie de la cabeza para una dirección unitaria; k = factor de radio extra (pelo, gorros)
  function headPoint(nx, ny, nz, fem, out, k) {
    k = k == null ? 1 : k;
    var sg = nx < 0 ? -1 : 1, front = nz > 0 ? nz : 0, low = sstep(0.05, -0.95, ny);
    var sx = trk(ny, fem ? WID_F : WID_M) * (1 + FV.jaw * sstep(-0.2, -0.6, ny)) * (nz < 0 ? 1 - 0.16 * low * Math.min(1, -nz * 1.6) : 1 - 0.05 * sstep(0.35, 0.9, nz) * sstep(-0.7, -0.2, ny));
    var x = nx * HR * sx, y = ny * HR * (ny < 0 ? (fem ? 0.995 : 1.06) : 0.97), z;
    if (nz < 0) z = nz * HR * (0.95 - 0.36 * low);
    else z = HR * 0.8 * Math.pow(nz, lerp(0.8, 0.62, low)) + HR * 0.12 * low * front;
    y += HR * 0.3 * sstep(-0.6, -0.95, ny) * sstep(0.42, -0.35, nz);                                   // la mandíbula sube hacia la oreja
    if (nz > 0.1) {
      var w = sstep(0.1, 0.4, nz), ax = Math.abs(x), yy = y, d = 0;
      d -= (fem ? 0.0085 : 0.0095) * g2(ax - EYE_X, 0.0175, yy - 0.0, 0.0125);                         // cuenca del ojo
      d -= 0.0045 * g2(ax - 0.0155, 0.007, yy - 0.002, 0.011);                                         // rincón junto a la nariz
      d += (fem ? 0.0022 : 0.0058 * FV.brow) * Math.exp(-Math.pow((yy - 0.021 - 0.004 * sstep(0.01, 0.04, ax)) / 0.0085, 2)) * sstep(0.062, 0.035, ax) * (1 - 0.35 * g2(x, 0.011, 0, 1));
      d += 0.0045 * FV.ck * g2(ax - 0.046, 0.017, yy + 0.034, 0.016);                                  // pómulo
      x += sg * (fem ? 0.0022 : 0.0032) * FV.ck * g2(ax - 0.064, 0.02, yy + 0.026, 0.018);
      d -= (fem ? 0.0022 : 0.0038) * g2(ax - 0.044, 0.014, yy + 0.07, 0.018);                          // hueco de la mejilla
      var nh = yy < -0.07 || yy > 0.026 ? 0 : trk(yy, NOSE_H) * (fem ? 0.86 : 1) * FV.nh, nw = trk(clamp(yy, -0.07, 0.026), NOSE_W) * (fem ? 0.86 : 1) * FV.nw;
      if (nh > 0) d += nh * Math.exp(-Math.pow(ax / nw, 2.5));
      d += (fem ? 0.0072 : 0.0088) * g2(ax - (fem ? 0.0112 : 0.0132) * FV.nw, 0.0048, yy + 0.0515, 0.0068);   // aletas
      d -= 0.0012 * g2(ax - (fem ? 0.0185 : 0.021), 0.004, yy + 0.058, 0.012);                                 // surco nasolabial
      d += 0.0062 * g2(x, 0.026, yy + 0.083, 0.02);                                                    // boca
      d -= 0.0016 * g2(x, 0.003, yy + 0.07, 0.004);                                                    // filtrum
      d -= 0.0026 * g2(x, 0.02, yy - MOUTH_Y, 0.004);
      d -= 0.0048 * g2(x, 0.02, yy + 0.1015, 0.0065);                                                  // surco bajo el labio
      d += (fem ? 0.0052 : 0.0082) * g2(x, 0.021, yy + 0.119, 0.013);                                  // mentón
      z += d * w;
    }
    out.set(x * k, HCY + y * k, HCZ + z * k);
    return out;
  }
  function faceDir(yaw, el, out) { var ce = Math.cos(el); return out.set(Math.sin(yaw) * ce, Math.sin(el), Math.cos(yaw) * ce); }
  var _hd = new T.Vector3(), _hp = new T.Vector3();
  function facePt(yaw, el, fem, k) { faceDir(yaw, el, _hd); return headPoint(_hd.x, _hd.y, _hd.z, fem, new T.Vector3(), k); }
  // punto de la cara a partir de x,y en metros (frente)
  function faceAt(x, y, fem, dz) {
    var nx = clamp(x / (HR * 0.64), -0.95, 0.95), ny = clamp(y / HR, -0.98, 0.98), o = new T.Vector3(), i, l;
    for (i = 0; i < 9; i++) {
      l = nx * nx + ny * ny; if (l > 0.985) { l = Math.sqrt(0.985 / l); nx *= l; ny *= l; }
      headPoint(nx, ny, Math.sqrt(1 - nx * nx - ny * ny), fem, o, 1);
      nx += (x - o.x) / (HR * 0.66); ny += (y - (o.y - HCY)) / HR;
    }
    o.x = x; o.y = HCY + y; o.z += dz || 0; return o;
  }
  // línea de nacimiento del pelo (altura de la dirección según el ángulo: 0 = frente, PI = nuca)
  var HLINE = [0, 0.64, 0.3, 0.665, 0.55, 0.7, 0.8, 0.58, 1.0, 0.38, 1.12, 0.2, 1.25, 0.02, 1.36, -0.06, 1.5, 0.2, 1.85, 0.24, 2.05, -0.05, 2.25, -0.38, 2.7, -0.55, PI, -0.6];
  function hairline(az, hs) { az = Math.min(PI, Math.abs(az)); return Math.max(trk(az, HLINE), (hs === 'ponytail' || hs === 'bun' || hs === 'braids') ? lerp(-1, 0.2, sstep(1.95, 1.8, az)) : -1) + 0.012 * Math.sin(az * 31) + 0.008 * Math.sin(az * 57 + 1) - (hs === 'bob' ? 0.04 * sstep(0.8, 0.2, az) : 0); }

  // cáscara de pelo pegada al cráneo: base sobre la que van los mechones
  function hairShell(hs, fem, covered, fade) {
    var afro = hs === 'afro', curly = hs === 'curly', g = sph(1, 56, 38), M = [], Z = [];
    var thick = { buzz: 0.0025, short: 0.009, curly: 0.02, afro: 0.052, long: 0.009, bob: 0.011, ponytail: 0.006, braids: 0.006, bun: 0.006 }[hs] || 0.008;
    if (covered) thick = Math.min(thick, afro || curly ? 0.014 : 0.006);
    var p = g.attributes.position, uvA = g.attributes.uv, i, ix = g.index.array, keep = [];
    for (i = 0; i < p.count; i++) {
      var nx = p.getX(i), ny = p.getY(i), nz = p.getZ(i), az = Math.atan2(nx, nz), yT = hairline(az, hs), m = sstep(yT - 0.05, yT + 0.05, ny), t = thick;
      if (afro || curly) { t *= lerp(0.45, 1, sstep(yT, yT + 0.5, ny)) * (1 + 0.12 * Math.sin(nx * 19 + 3 * ny) * Math.sin(ny * 17 + nz * 4) * Math.sin(nz * 18)); if (!covered) t += (afro ? 0.016 : 0.01) * sstep(0.2, 0.9, ny); }
      else if (hs === 'short') t *= fade ? lerp(0.22, 1.1, sstep(0.0, 0.62, ny)) : lerp(0.6, 1.1, sstep(0, 0.6, ny));
      else if (hs !== 'buzz') t += 0.0012 * Math.sin(Math.atan2(nx, nz) * 28) * sstep(0.95, 0.6, ny);
      if (covered) t = lerp(t, 0.004, sstep(0.18, 0.42, ny));
      headPoint(nx, ny, nz, fem, _v, 0.975 + m * (0.028 + t / HR));
      p.setXYZ(i, _v.x, _v.y, _v.z); M.push(m); Z.push(ny - yT);
      var fu = (az + PI) / TAU * 14; fu -= 2 * Math.floor(fu / 2); if (fu > 1) fu = 2 - fu;
      uvA.setXY(i, fu, clamp((ny + 1) / 2, 0, 1));
    }
    for (i = 0; i < ix.length; i += 3) if (Math.max(M[ix[i]], M[ix[i + 1]], M[ix[i + 2]]) > 0.004) keep.push(ix[i], ix[i + 1], ix[i + 2]);
    g.setIndex(keep); smooth(g); g.userData.z = Z; return g;
  }
  // mechón: cinta gruesa con punta fina; pts = recorrido, normal de afuera desde o.cen
  var _t1 = new T.Vector3(), _t2 = new T.Vector3();
  function lock(b, pts, wd, th, o, segs, rad, u0) {
    var cv = new T.CatmullRomCurve3(pts, false, 'centripetal'), P = [], U = [], I = [], i, j, c = new T.Vector3(), cen = o.cen || new T.Vector3(0, HCY, HCZ);
    rad = rad || 5; segs = segs || 5;
    for (i = 0; i <= segs; i++) {
      var t = i / segs; cv.getPoint(t, c); cv.getTangent(t, _t1);
      _t2.copy(c).sub(cen); _t2.addScaledVector(_t1, -_t2.dot(_t1)).normalize(); _t1.cross(_t2).normalize();
      var w = wd * (o.prof ? o.prof(t) : (0.55 + 0.45 * Math.sin(PI * Math.min(1, t * 1.2 + 0.1))) * (1 - 0.92 * Math.pow(t, 3.2))), h = th * (1 - 0.85 * Math.pow(t, 2.5));
      for (j = 0; j < rad; j++) { var a = j / (rad - 1) * PI, cx = Math.cos(a) * w, sy = Math.sin(a) * h - h * 0.25; P.push(c.x + _t1.x * cx + _t2.x * sy, c.y + _t1.y * cx + _t2.y * sy, c.z + _t1.z * cx + _t2.z * sy); U.push((u0 || 0) + 0.3 * j / (rad - 1), 1 - t); }
    }
    for (i = 0; i < segs; i++) for (j = 0; j < rad - 1; j++) { var q = i * rad + j; I.push(q, q + 1, q + rad, q + 1, q + rad + 1, q + rad); }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    var n = g.attributes.normal, k = (segs >> 1) * rad + (rad >> 1); cv.getPoint((segs >> 1) / segs, c); c.sub(cen);
    if (n.getX(k) * c.x + n.getY(k) * c.y + n.getZ(k) * c.z < 0) flipFaces(g);          // mirar hacia afuera
    b.add(g, { c: o.c, pbr: o.pbr, uv: R_STRAND });
  }
  // punto sobre el cráneo en polares alrededor de la coronilla: th (0 = arriba), az (0 = frente), alt = altura sobre la piel
  function scalp(th, az, fem, alt) { var s = Math.sin(th); return headPoint(s * Math.sin(az), Math.cos(th), s * Math.cos(az), fem, new T.Vector3(), 1 + alt / HR); }

  // máscara de vello facial: a = ángulo alrededor de la cara, y = altura en metros
  function facialMask(kind, a, y) {
    var sa = Math.sin(a), ca = Math.cos(a), x = Math.abs(sa) / Math.sqrt(sa * sa / 0.0067 + ca * ca / 0.0132); a = Math.abs(a);
    var mo = Math.exp(-Math.pow((y + 0.0675 + 0.06 * Math.max(0, x - 0.012)) / 0.0052, 2)) * sstep(0.034, 0.022, x) * (1 - 0.5 * g2(x, 0.0025, 0, 1)) * sstep(1.2, 0.8, a);
    var free = sstep(0.85, 1.25, x * x / 0.00075 + (y + 0.083) * (y + 0.083) / 0.00017);
    var corner = g2(x - 0.0285, 0.0062, y + 0.088, 0.016), soul = g2(x, 0.006, y + 0.1, 0.006), chin = sstep(-0.1, -0.11, y);
    var cheek = sstep(0.008, -0.01, y - lerp(-0.1, -0.052, sstep(0.45, 1.05, a))) * sstep(0.3, 0.5, a), burn = sstep(1.1, 1.18, a) * sstep(1.5, 1.4, a) * sstep(0.012, -0.004, y);
    var lim = sstep(1.62, 1.45, a);
    if (kind === 'beard') return Math.max(Math.max(chin, cheek, burn) * free * lim, mo, corner * 0.95, soul);
    if (kind === 'goatee') return Math.max(chin * sstep(0.62, 0.42, a) * free, mo, corner * 0.9, soul);
    if (kind === 'moustache') return Math.max(mo, corner * 0.35 * sstep(-0.1, -0.085, y));
    if (kind === 'stubble') return Math.max(Math.max(sstep(-0.094, -0.106, y), cheek, burn) * free * lim * 0.75, mo * 0.8, corner * 0.6, soul * 0.6);
    return 0;
  }
  var FACE_A = PI * 0.56, FACE_Y0 = -0.15, FACE_YH = 0.23;
  function faceUV(x, y, z) { return [clamp(0.5 + Math.atan2(x, z + 0.012) / (2 * FACE_A), 0.01, 0.99), clamp((y - FACE_Y0) / FACE_YH, 0.01, 0.99)]; }
  // dibujo de vello, pelo e iris en la franja de abajo del atlas
  function drawFaceAtlas(g) {
    var kinds = ['none', 'stubble', 'beard', 'goatee', 'moustache'], r = rng(91), i, k;
    g.save(); g.clearRect(0, 1024, 1024, 512); g.lineCap = 'round';
    for (k = 0; k < 5; k++) {
      var X = (k % 4) * 256, Y = 1024 + (k >> 2) * 256; g.save(); g.beginPath(); g.rect(X + 2, Y + 2, 252, 252); g.clip();
      for (i = 0; i < 900; i++) { g.fillStyle = r() < 0.5 ? 'rgba(120,40,24,0.05)' : 'rgba(255,226,200,0.05)'; g.fillRect(X + 8 + r() * 240, Y + 8 + r() * 240, 1 + r() * 2.5, 1 + r() * 2); }
      var n = k === 0 ? 0 : 11000;
      for (i = 0; i < n; i++) {
        var u = r(), v = r(), a = (u - 0.5) * 2 * FACE_A, y = FACE_Y0 + v * FACE_YH, m = facialMask(kinds[k], a, y); if (r() > m * 0.95 - 0.04) continue;
        var px = X + u * 256, py = Y + (1 - v) * 256, dx = Math.sin(a) * 1.4 + (y > -0.08 && Math.abs(a) < 0.5 ? (a < 0 ? -1.8 : 1.8) : 0) + (r() - 0.5) * 1.4;
        if (k === 1) { g.fillStyle = 'rgba(28,18,14,' + (0.12 + 0.22 * r()) + ')'; g.fillRect(px, py, 1, 1.1); }
        else { g.strokeStyle = r() < 0.16 ? 'rgba(150,110,84,0.22)' : 'rgba(14,9,7,' + (0.2 + 0.35 * r()) + ')'; g.lineWidth = 0.6 + r() * 0.5; g.beginPath(); g.moveTo(px, py); g.lineTo(px + dx, py + 2.4 + r() * 3); g.stroke(); }
      }
      g.restore();
    }
    // hebras (verticales): oscuras y claras
    g.save(); g.beginPath(); g.rect(256, 1280, 256, 256); g.clip();
    for (i = 0; i < 300; i++) { var sx = 256 + r() * 256, dk = r() < 0.64; g.strokeStyle = dk ? 'rgba(8,5,4,' + (0.12 + 0.3 * r()) + ')' : 'rgba(255,226,190,' + (0.03 + 0.11 * r()) + ')'; g.lineWidth = 0.6 + r() * 1.6; g.beginPath(); g.moveTo(sx, 1280 + (r() < 0.6 ? 0 : r() * 200)); g.bezierCurveTo(sx + (r() - 0.5) * 8, 1360, sx + (r() - 0.5) * 8, 1440, sx + (r() - 0.5) * 10, 1280 + 150 + r() * 120); g.stroke(); }
    g.restore();
    // grano de pelo muy corto / rulo cerrado
    g.save(); g.beginPath(); g.rect(512, 1280, 256, 256); g.clip();
    for (i = 0; i < 5200; i++) { g.strokeStyle = r() < 0.75 ? 'rgba(6,4,3,' + (0.12 + 0.28 * r()) + ')' : 'rgba(255,220,180,' + (0.04 + 0.09 * r()) + ')'; g.lineWidth = 0.9; var ca = r() * 6; g.beginPath(); g.arc(512 + r() * 256, 1280 + r() * 256, 0.8 + r() * 2.2, ca, ca + 2.4); g.stroke(); }
    g.restore();
    // iris: fibras, aro oscuro, pupila y brillo
    var cx = 832, cy = 1344, R = 62, gr = g.createRadialGradient(cx, cy, R * 0.3, cx, cy, R); gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(0.35, 'rgba(0,0,0,0.0)'); gr.addColorStop(0.72, 'rgba(0,0,0,0.12)'); gr.addColorStop(0.9, 'rgba(8,5,4,0.8)'); gr.addColorStop(1, 'rgba(8,5,4,0.9)');
    g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, 64, 0, TAU); g.fill();
    for (i = 0; i < 130; i++) { var an = r() * TAU, r0 = R * (0.34 + 0.1 * r()), r1 = R * (0.55 + 0.35 * r()); g.strokeStyle = r() < 0.5 ? 'rgba(255,240,215,0.2)' : 'rgba(0,0,0,0.22)'; g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.moveTo(cx + Math.cos(an) * r0, cy + Math.sin(an) * r0); g.lineTo(cx + Math.cos(an) * r1, cy + Math.sin(an) * r1); g.stroke(); }
    g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(cx - 64, cy - 64, 128, 40);
    g.fillStyle = '#060404'; g.beginPath(); g.arc(cx, cy, R * 0.4, 0, TAU); g.fill();
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(cx + 15, cy - 17, 7.5, 7, 0, 0, TAU); g.fill();
    g.fillStyle = 'rgba(255,255,255,0.1)'; g.beginPath(); g.ellipse(cx - 18, cy + 24, 13, 7, 0.6, 0, TAU); g.fill();
    g.restore();
  }

  // ojo: globo alargado; ballZ = z del frente del globo en (dx,dy) desde el centro del ojo
  function eyeInfo(sx, fem) {
    var c = faceAt(sx * EYE_X, EYE_Y, fem, 0), rz = 0.0128;
    return { x: c.x, y: c.y, z: c.z + 0.0052 - rz, rx: fem ? 0.0182 : 0.0178, ry: 0.0134, rz: rz, w: fem ? 0.0162 : 0.0155, up: fem ? 0.0068 : 0.0056, lo: fem ? 0.0046 : 0.0042, tilt: fem ? 0.0016 : 0.0006 };
  }
  function ballZ(E, dx, dy, ex) { var q = 1 - Math.pow(dx / (E.rx + ex), 2) - Math.pow(dy / (E.ry + ex), 2); return E.z + (E.rz + ex) * Math.sqrt(Math.max(0, q)); }

  function buildHead(ch, dim) {
    var b = new Builder(), fem = ch.gender === 'female', skin = col(ch.skin), hc = col(ch.hair || '#2b1d14'), hat = ch.hat || 'none';
    var hs = ch.hairStyle || 'short', sway = [], i, j, sx, rr = rng(hashStr(String(ch.id || ch.name || 'h') + hs));
    var vr = rng(hashStr(String(ch.id || ch.name || 'f'))), mal = ch.logo === 'M';
    FV = { jaw: mal ? 0.03 : (vr() - 0.5) * 0.1, nw: mal ? 1.08 : 0.9 + vr() * 0.3, nh: mal ? 1.02 : 0.86 + vr() * 0.26, ck: 0.6 + vr() * 0.8, brow: mal ? 1.25 : 0.7 + vr() * 0.5, mw: mal ? 1 : 0.86 + vr() * 0.3, lu: mal ? 1 : 0.7 + vr() * 0.75, ll: mal ? 1 : 0.72 + vr() * 0.6 };
    var fac = ch.facial || 'none', facC = naturalHair(hc, skin), beard = ch.beard || 0, skinL = lum(skin);
    var blush = mixc(skin, '#c8503f', (fem ? 0.3 : 0.22) * clamp(skinL * 2.2, 0.4, 1)), aoC = mixc(skin, '#3a1410', 0.5), bagC = mixc(skin, '#5a3040', 0.35), hiC = mixc(skin, '#ffe6c8', 0.18);
    var lipC = mixc(skin, skinL < 0.18 ? '#5a2226' : (fem ? '#b04a52' : '#a35a50'), fem ? 0.62 : 0.5), dark = mixc(skin, '#2a0f0c', 0.72);
    var browC = hs === 'none' ? shade(skin, 0.4) : naturalHair(hc, skin), covered = hat !== 'none' && hat !== 'helmet', hasHair = hs !== 'none', fade = hs === 'buzz' || (hs === 'short' && (hashStr(String(ch.id)) & 1) === 0);
    var buzzC = mixc(skin, hc, 0.72), rootC = shade(hc, 0.62);
    // cráneo + cara: malla concentrada al frente (nariz, órbitas, boca y mentón esculpidos en la misma piel)
    var hg = new T.SphereGeometry(1, 64, 56), hp = hg.attributes.position, hN = [];
    for (i = 0; i < hp.count; i++) {
      var s0 = hg.attributes.uv.getX(i) * 2 - 1, th0 = 1 - hg.attributes.uv.getY(i), az = PI * (0.14 * s0 + 0.14 * s0 * Math.abs(s0) + 0.72 * s0 * s0 * s0);
      var ph = PI * trk(th0, [0, 0, 0.14, 0.22, 0.3, 0.4, 0.46, 0.5, 0.66, 0.6, 0.82, 0.72, 0.92, 0.84, 1, 1]), sp = Math.sin(ph), ny = Math.cos(ph);
      hN.push(az, ny); headPoint(Math.sin(az) * sp, ny, Math.cos(az) * sp, fem, _v, 1); hp.setXYZ(i, _v.x, _v.y, _v.z);
    }
    smooth(hg);
    var vi = 0, kindIx = { none: 0, stubble: 1, beard: 2, goatee: 3, moustache: 4 }, fk = kindIx[fac] != null ? fac : 'none'; if (fk === 'none' && beard) fk = 'stubble';
    var stubC = mixc(skin, facC, 0.45);
    b.add(hg, {
      pbr: SKIN, uv: R_FACE[kindIx[fk]], uvFn: function (v) { return faceUV(v.x, v.y - HCY, v.z); },
      c: function (v, c) {
        var az = hN[vi * 2], ny = hN[vi * 2 + 1], x = v.x, ax = Math.abs(x), y = v.y - HCY, z = v.z - HCZ; vi++;
        c.copy(skin);
        if (z > 0.02) {
          c.lerp(hiC, 0.5 * g2(x, 0.03, y - 0.055, 0.03) + 0.45 * g2(x, 0.005, y + 0.025, 0.025));
          c.lerp(blush, 0.6 * g2(ax - 0.045, 0.02, y + 0.042, 0.016) + 0.5 * g2(x, 0.014, y + 0.046, 0.011));
          c.lerp(aoC, 0.42 * g2(ax - 0.02, 0.011, y - 0.004, 0.011));                                   // rincón del ojo
          c.lerp(bagC, 0.28 * g2(ax - 0.03, 0.013, y + 0.018, 0.006));                                  // ojera
          c.lerp(aoC, 0.3 * g2(ax - 0.0185, 0.004, y + 0.05, 0.009));                                   // borde de la aleta
          c.lerp(aoC, 0.62 * g2(x, 0.015, y + 0.0625, 0.0035));                                         // bajo la nariz
          c.lerp(aoC, 0.2 * g2(ax - 0.024 - 0.16 * Math.max(0, -0.058 - y), 0.004, y + 0.07, 0.013));    // surco nasolabial
          c.lerp(aoC, 0.38 * g2(x, 0.02, y + 0.1015, 0.005));                                           // bajo el labio
          c.lerp(aoC, 0.35 * g2(ax - 0.026, 0.004, y - MOUTH_Y, 0.005));                                // comisuras
        }
        c.lerp(aoC, 0.4 * sstep(-0.118, -0.135, y) * sstep(0.09, 0.04, z));
        c.lerp(aoC, 0.3 * g2(Math.abs(az) - 1.36, 0.13, y + 0.02, 0.05));                                // delante de la oreja
        var fm = facialMask(fk, Math.atan2(x, v.z + 0.012), y); if (z > -0.02 && fm > 0) c.lerp(fk === 'stubble' ? stubC : facC, fm * (fk === 'stubble' ? 0.6 : 0.82));
        // raíces: la piel se oscurece hacia el pelo, sin borde de plástico
        if (hasHair && hat !== 'helmet') { var hl = hairline(az, hs); c.lerp(buzzC, 0.75 * sstep(hl - 0.1, hl + 0.02, ny)); }
      }
    });
    // cuello: se ensancha hacia los hombros y se oscurece bajo la mandíbula
    b.add(lathe([[-0.035, dim.neck * 0.96], [-0.015, dim.neck * 0.99], [0.01, dim.neck], [0.06, dim.neck * 1.0], [0.1, dim.neck * 0.9]], 18, 8), { c: function (v, c) { c.copy(skin).lerp(aoC, 0.5 * sstep(0.0, 0.07, v.y) * sstep(-0.05, 0.03, v.z)); }, pbr: SKIN, p: [0, 0, -0.008], s: [1, 1, 0.94] });
    // fosas nasales
    for (i = 0; i < 2; i++) { sx = i ? -1 : 1; var nq = faceAt(sx * (fem ? 0.0058 : 0.0068) * FV.nw, -0.0582, fem, 0.0005); b.add(ell(0.0032 * FV.nw, 0.0016, 0.0034, 8, 4), { c: mixc(skin, '#1a0705', 0.85), pbr: [0.9, 0], p: [nq.x, nq.y, nq.z], r: [0.75, 0, sx * 0.35] }); }
    // orejas: pabellón con hélix, antihélix, concha y lóbulo
    var earP = [];
    [1, -1].forEach(function (sx) {
      var ep = facePt(sx * 1.6, -0.1, fem, 1), es = fem ? 0.92 : 1;
      var EM = new T.Matrix4().makeTranslation(ep.x - sx * 0.001, HCY - 0.016, ep.z - 0.004).multiply(new T.Matrix4().makeRotationY(sx * (PI / 2 - 0.42))).multiply(new T.Matrix4().makeRotationZ(sx * 0.16));
      [0, 1].forEach(function (bk) {
        b.add(gridSurf(16, bk ? 2 : 6, function (u, r, o) {
          var a = u * TAU, c = Math.cos(a), s = Math.sin(a), w = 0.0182 * (1 + 0.16 * s) * (s < -0.5 ? 1 - 0.25 * (-s - 0.5) : 1);
          var rim = Math.exp(-Math.pow((r - 0.88) / 0.1, 2)) * sstep(-0.95, -0.3, s + 0.2 * c), anti = Math.exp(-Math.pow((r - 0.56) / 0.12, 2)) * sstep(0.6, -0.4, c), con = Math.exp(-Math.pow(r / 0.36, 2));
          var h = bk ? -0.006 * (1 - r * r) - 0.001 : 0.0032 + 0.0042 * rim + 0.0026 * anti - 0.0062 * con - 0.002 * sstep(0.9, 1, r);
          o.set(-sx * c * w * r * es, s * 0.0315 * r * es, h + 0.0035 * (1 - c) * r);
        }, [0, 0, bk ? -1 : 1]), { m: EM, pbr: SKIN, c: function (v, c, u, r) { c.copy(skin).lerp(blush, 0.4); if (!bk) c.lerp(aoC, 0.85 * Math.exp(-Math.pow(r / 0.36, 2)) + 0.4 * Math.exp(-Math.pow((r - 0.73) / 0.07, 2))); } });
      });
      earP.push([ep.x + sx * 0.006, HCY - 0.044, ep.z + 0.002]);
    });
    // ojos: globo e iris con textura (fibras, aro, pupila, brillo)
    var eyeC = col(ch.eyes || '#3b2616');
    [1, -1].forEach(function (sx) {
      var E = eyeInfo(sx, fem);
      b.add(gridSurf(12, 8, function (u, v, o) { var dx = (u * 2 - 1) * E.w * 1.12, dy = (v * 2 - 1) * 0.0105; o.set(E.x + dx, E.y + dy, ballZ(E, dx, dy, 0)); }, [0, 0, 1]), { pbr: [0.22, 0], c: function (v, c) { var dx = Math.abs(v.x - E.x) / E.w, dy = (v.y - E.y); c.set('#c9c0b6'); c.lerp(_c2.set('#b98a80'), 0.6 * sstep(0.55, 1, dx)); c.multiplyScalar(1 - 0.42 * sstep(-0.001, 0.0062, dy)); } });
      var ix0 = -sx * 0.0008, iy0 = 0.0006, dg = new T.CircleGeometry(0.0066, 18), dp = dg.attributes.position, j;
      for (j = 0; j < dp.count; j++) { var qx = dp.getX(j) + ix0, qy = dp.getY(j) + iy0; dp.setXYZ(j, E.x + qx, E.y + qy, ballZ(E, qx, qy, 0) + 0.00025); }
      dg.computeVertexNormals();
      b.add(dg, { c: eyeC.clone().multiplyScalar(1.15), pbr: [0.12, 0], uv: R_IRIS });
    });
    if (ch.freckles && fac !== 'beard') { var fr = rng(hashStr(String(ch.id || 'f'))); for (i = 0; i < 34; i++) { var fa = (fr() + fr() - 1) * 0.05, fp = faceAt(fa, -0.04 + (fr() + fr() - 1) * 0.017, fem, 0.0003); b.add(new T.CircleGeometry(0.0005 + fr() * 0.0007, 5), { c: mixc(skin, '#8a4a28', 0.25 + 0.25 * fr()), pbr: SKIN, p: [fp.x, fp.y, fp.z], r: [0, fa * 12, 0] }); } }
    if (ch.earrings) for (i = 0; i < 2; i++) { sx = i ? -1 : 1; b.add(tor(0.0062, 0.0011, 5, 14), { c: '#d9dde2', pbr: METAL, p: [earP[i][0] + sx * 0.001, earP[i][1] - 0.006, earP[i][2]], r: [0, sx * 0.9, 0] }); }
    // bigote y barba con relieve: mechoncitos cortos pegados a la piel
    if (fac === 'beard' || fac === 'goatee' || fac === 'moustache') {
      var tuft = function (x, y, dx, dy, w, l) { var p0 = faceAt(x, y, fem, 0.0002), p1 = faceAt(x + dx * l * 0.5, Math.max(-0.118, y + dy * l * 0.5), fem, 0.0019), p2 = faceAt(x + dx * l, Math.max(-0.1195, y + dy * l), fem, 0.0007); lock(b, [p0, p1, p2], w, w * 0.6, { c: facC.clone().lerp(skin, 0.1 * rr()).multiplyScalar(0.8 + 0.7 * rr()), pbr: [0.85, 0] }, 2, 3, rr() * 0.7); };
      for (i = 0; i < 2; i++) { sx = i ? -1 : 1; for (j = 0; j < 24; j++) { var mt = (j % 12) / 11; tuft(sx * (0.002 + 0.022 * mt + 0.001 * rr()), -0.0642 - 0.0025 * mt * mt - (j > 11 ? 0.0032 : 0) + (rr() - 0.5) * 0.0015, sx * (0.6 + 0.2 * rr()), -0.6 + 0.2 * rr(), mal ? 0.0024 : 0.0019, mal ? 0.0092 : 0.0075); } if (fac !== 'moustache') for (j = 0; j < 14; j++) tuft(sx * (0.0268 + 0.005 * rr()), -0.074 - j * 0.0026, sx * (0.25 - 0.06 * j + 0.3 * (rr() - 0.5)), -1, 0.0015, 0.006); }
      if (fac !== 'moustache') { for (i = 0; i < 44; i++) { var tx = (rr() * 2 - 1) * (fac === 'goatee' ? 0.02 : 0.023); tuft(tx, -0.104 - rr() * 0.012, tx * 8, -1, 0.0019, 0.005 + 0.003 * rr()); } for (i = 0; i < 5; i++) tuft((i - 2) * 0.0016, -0.0965, 0, -1, 0.0012, 0.0045); }
    }
    // ── pelo ──
    var HP = [0.62, 0], b2 = b, tieC = RED, tint = function (a) { var f = 0.86 + 0.3 * rr(); return function (v, c, u, t) { c.copy(hc).multiplyScalar(f * lerp(a == null ? 0.62 : a, 1.12, sstep(0, 0.55, 1 - t))); }; };
    var L = function (pts, w, h, seg, rad, o) { o = o || {}; lock(b2, pts, w, h, { c: o.c || tint(o.root), pbr: HP, prof: o.prof, cen: o.cen }, seg, rad, rr() * 0.7); };
    // rulo: mechoncito enroscado en coma, apoyado sobre el volumen
    var curlLock = function (th, az, alt, R, wd, seg, f, drop) {
      var q = rr() * TAU, s = rr() < 0.5 ? -1 : 1, c0 = scalp(th, az, fem, alt), up = c0.clone().sub(new T.Vector3(0, HCY, HCZ)).normalize(), tx = new T.Vector3(0, 1, 0).cross(up), ty; if (tx.lengthSq() < 1e-4) tx.set(1, 0, 0); tx.normalize(); ty = up.clone().cross(tx); if (drop) c0.add(drop);
      var P = [0, 1.5, 3, 4.4].map(function (a, k) { return c0.clone().addScaledVector(tx, Math.cos(q + s * a) * R * (1 - 0.14 * k)).addScaledVector(ty, Math.sin(q + s * a) * R * (1 - 0.14 * k)).addScaledVector(up, (k === 1 ? 0.5 : k === 2 ? 0.7 : k === 3 ? 0.1 : -0.5) * R); });
      lock(b, P, wd, wd * 0.75, { c: function (v, c, u, t) { c.copy(hc).multiplyScalar(f * (0.55 + 0.6 * Math.sin(PI * (1 - t)))); }, pbr: [0.78, 0], prof: function (t) { return (0.55 + 0.45 * Math.sin(PI * t)) * (1 - 0.6 * t * t * t); } }, seg, 4, rr() * 0.7);
    };
    var n, a0, th, f, g0 = [];
    if (hasHair && hat !== 'helmet') {
      var sh = hairShell(hs, fem, covered, fade), shZ = sh.userData.z, si = 0, curl = hs === 'curly' || hs === 'afro', skinHair = mixc(skin, hc, 0.35);
      b.add(sh, { pbr: [hs === 'buzz' || hs === 'afro' ? 0.9 : 0.66, 0], uv: hs === 'buzz' || curl || fade ? R_CURL : R_STRAND, c: function (v, c) {
        var zz = shZ[si++];
        if (hs === 'buzz') c.copy(buzzC).lerp(skin, 0.62 * sstep(0.45, -0.02, zz) * (v.z < HCZ + 0.04 ? 1 : 0.25));
        else if (fade) c.copy(hc).multiplyScalar(0.8).lerp(skinHair, sstep(0.55, 0.0, zz) * sstep(HCY + 0.085, HCY + 0.02, v.y));
        else c.copy(hc).multiplyScalar(lerp(0.6, 0.85, sstep(0, 0.4, zz))).lerp(buzzC, 0.35 * sstep(0.1, -0.03, zz));
      } });
      if (curl) {
        var big = hs === 'curly'; n = covered ? 190 : (big ? 330 : 520);
        for (i = 0; i < n; i++) {
          var cy0 = covered ? lerp(0.3, -0.6, (i + 0.5) / n) : lerp(0.99, -0.62, (i + 0.5) / n), ca = i * 2.39996 + rr() * 0.2; ca = Math.atan2(Math.sin(ca), Math.cos(ca));
          var chl = hairline(ca, hs); if (cy0 < chl + (Math.abs(ca) > 1.9 ? 0.06 : -0.01)) continue;
          var edge = sstep(chl, chl + 0.5, cy0), topK = sstep(0.2, 0.9, cy0), alt = covered ? 0.013 : (big ? lerp(0.011, 0.024, edge) + 0.01 * topK : lerp(0.02, 0.055, edge) + 0.016 * topK);
          curlLock(Math.acos(clamp(cy0, -1, 1)), ca, alt + (rr() - 0.4) * 0.005, (big ? 0.0105 : 0.0062) * (0.75 + 0.5 * rr()), big ? 0.0062 : 0.0052, big ? 5 : 3, (0.75 + 0.4 * rr()) * lerp(0.8, 1.12, topK));
        }
        if (fem && !covered && big) for (i = 0; i < 120; i++) { a0 = (0.42 + 0.58 * rr()) * PI * (i & 1 ? -1 : 1); var dn = rr(); curlLock(1.5, a0, 0.018 + 0.012 * rr(), 0.012 * (0.8 + 0.5 * rr()), 0.007, 5, 0.65 + 0.4 * rr(), new T.Vector3(0, -0.01 - 0.12 * dn, -0.02 * dn)); }
      } else if (hs === 'short') {
        if (!covered) for (i = 0; i < 74; i++) {           // arriba: mechones peinados hacia adelante y al costado
          a0 = i * 2.39996; a0 = Math.atan2(Math.sin(a0), Math.cos(a0)); th = 0.1 + 0.74 * Math.sqrt((i + 0.5) / 74);
          var fr1 = Math.max(0, Math.cos(a0)) * sstep(0.45, 0.8, th), dz = 0.15 + 0.2 * rr(), X0 = Math.sin(a0) * th, Z0 = Math.cos(a0) * th, sw = 0.13 + (rr() - 0.5) * 0.22, li = 0.013 + 0.009 * rr() + 0.008 * fr1;
          var pol = function (x, z, al) { return scalp(Math.max(0.02, Math.sqrt(x * x + z * z)), Math.atan2(x, z), fem, al); };
          if (fr1 > 0.2 && Z0 + dz > 0.86) dz = 0.86 - Z0 + 0.05 * rr();
          L([pol(X0 - sw * 0.3, Z0 - 0.12, 0.006), pol(X0 + sw * 0.35, Z0 + dz * 0.45, li), pol(X0 + sw, Z0 + dz, li * (0.75 + 0.35 * rr()))], 0.0105 + 0.004 * rr(), 0.0065, 4, 5);
        }
        n = fade ? 22 : 58;
        for (i = 0; i < n; i++) {      // costados y nuca: cortitos y pegados
          var sd0 = i & 1 ? 1 : -1; a0 = (0.28 + 0.72 * (i + rr()) / n) * PI * sd0; var hl1 = Math.acos(clamp(hairline(a0, hs), -1, 1)), st1 = lerp(Math.max(covered ? 1.2 : 0.82, hl1 - 0.75), hl1 - 0.2, fade ? 0.1 * rr() : rr()); if (hl1 - st1 < 0.1) continue;
          L([scalp(st1, a0, fem, 0.003), scalp(st1 + 0.14, a0 + 0.03 * sd0, fem, 0.0075), scalp(st1 + 0.27, a0 + 0.06 * sd0, fem, 0.0025)], 0.0078, 0.003, 3, 4);
        }
      } else if (hs === 'long' || hs === 'bob') {
        var bob = hs === 'bob', yE = bob ? -0.105 : -0.235;
        for (var ly = 0; ly < 2; ly++) for (i = 0; i < 2; i++) {
          sx = i ? -1 : 1; n = ly ? 15 : 17;
          for (j = 0; j < n; j++) {
            f = clamp((j + (ly ? 0.5 : 0) + 0.3 * (rr() - 0.5)) / (n - 1), 0, 1);
            var psi = lerp(bob ? 0.92 : 1.0, PI, f), thr = lerp(0.74, 0.04, sstep(0, 0.75, f)), az0 = 0.16 * (1 - f) + sx * 0.05, alt1 = (ly ? 0.017 : 0.011) + 0.004 * rr(), pts = [];
            if (covered) pts.push(scalp(1.2, sx * psi, fem, 0.004)); else pts.push(scalp(thr, az0, fem, 0.004), scalp(lerp(thr, 1.5, 0.3), lerp(az0, sx * psi, 0.5), fem, alt1 + 0.004), scalp(lerp(thr, 1.5, 0.66), lerp(az0, sx * psi, 0.88), fem, alt1 + 0.001));
            var q0 = scalp(1.55, sx * psi, fem, alt1 + (psi > 1.2 && psi < 2 ? 0.007 : 0)), back1 = sstep(1.5, 2.6, psi), yEnd = HCY + lerp(bob ? -0.1 : -0.165, yE, back1) + (rr() - 0.5) * 0.022;
            pts.push(q0, new T.Vector3(q0.x * lerp(1.0, 1.02, back1), lerp(q0.y, yEnd, 0.5), q0.z - 0.004 - (bob ? 0 : 0.008 * back1)), new T.Vector3(q0.x * (bob ? 0.86 : lerp(0.98, 0.88, back1)), yEnd, q0.z + (bob ? 0.012 * back1 - 0.004 : -0.006 - 0.012 * (1 - back1))));
            L(pts, lerp(0.013, 0.0185, back1) * (0.85 + 0.35 * rr()), 0.0075, covered ? 5 : 8, 5, { root: 0.7, prof: function (t) { return (0.5 + 0.5 * sstep(0, 0.3, t)) * (1 - 0.8 * Math.pow(t, 5)); } });
          }
        }
        if (bob && !covered) for (i = 0; i < 17; i++) { f = (i / 16 - 0.5) * 2; a0 = f * 0.72 + (rr() - 0.5) * 0.06; L([scalp(0.3, a0 * 0.7, fem, 0.011), scalp(0.68, a0, fem, 0.021), scalp(0.98, a0 * 1.04, fem, 0.0125), scalp(1.19 + 0.08 * Math.abs(f) + rr() * 0.04, a0 * 1.06, fem, 0.0085)], 0.0105, 0.0055, 6, 4, { root: 0.8 }); }
        // cortina interior, para que no se vea el hueco
        b.add(gridSurf(14, 4, function (u, v, o) { var a = lerp(1.55, TAU - 1.55, u), q = scalp(1.5, a, fem, 0.006), bk = -Math.cos(a); o.set(q.x * (1 - 0.1 * v), lerp(q.y, HCY + (bob ? -0.085 : -0.15 - 0.06 * Math.max(0, bk)), v), q.z - 0.004 * v); }, [0, 0, 1]), { c: shade(hc, 0.5), pbr: [0.8, 0], uv: R_STRAND });
      } else if (hs === 'ponytail' || hs === 'bun' || hs === 'braids') {
        var br = hs === 'braids', tT = covered ? 1.5 : (hs === 'bun' ? 0.62 : 1.05);
        for (i = 0; i < 58; i++) {           // pelo tirante desde la frente y los costados hasta la atadura
          var sd = i & 1 ? 1 : -1, w2 = (i >> 1) / 28; a0 = sd * (0.05 + w2 * (PI - 0.35)); th = Math.acos(clamp(hairline(a0, hs) + 0.015, -1, 1)); if (covered && th < 1.25) continue; if (th > 1.2 && Math.abs(a0) < 2.25 && Math.abs(a0) > (br ? 0.8 : 1.02)) continue;
          var eP = br ? [1.85, sd * 2.15] : [tT, sd * PI], k1 = function (s, al) { var d = scalp(th, a0, fem, al).lerp(scalp(eP[0], eP[1], fem, al), s).sub(new T.Vector3(0, HCY, HCZ)).normalize(); return headPoint(d.x, d.y, d.z, fem, d, 1 + al / HR); };
          if (br && w2 < 0.3 && !covered) { var bz = 0.9 - w2 * 3.4; L([scalp(Math.abs(bz), bz > 0 ? sd * 0.05 : PI - sd * 0.05, fem, 0.0075), scalp(0.8, sd * 1.5, fem, 0.0115), scalp(1.28, sd * 1.95, fem, 0.012), scalp(1.82, sd * 2.15, fem, 0.009)], 0.011, 0.005, 5, 4); continue; }
          L([k1(0, 0.001), k1(0.12, 0.0065), k1(0.45, 0.0095 + 0.003 * rr()), k1(0.8, 0.01), k1(1, 0.008)], 0.0095 + 0.003 * rr(), 0.0042, 5, 4, { prof: function (t) { return 0.12 + 0.88 * sstep(0, 0.3, t) * (1 - 0.5 * sstep(0.6, 1, t)); } });
        }
        if (!br && !covered) for (i = 0; i < 10; i++) { var s3 = i & 1 ? 1 : -1; a0 = s3 * (0.15 + 0.12 * i); th = Math.acos(hairline(a0, hs)); L([scalp(th, a0, fem, 0.001), scalp(th + 0.03, a0 + 0.1 * s3, fem, 0.004), scalp(th + 0.1 , a0 + 0.12 * s3, fem, 0.0015)], 0.002, 0.0012, 3, 3); }   // pelitos sueltos
        if (hs === 'bun') {
          var bT = covered ? 1.85 : 0.62, bRX = covered ? -PI / 2 : -0.62, bn = scalp(bT, PI, fem, covered ? 0.02 : 0.03), Rn = covered ? 0.03 : 0.039, bx = new T.Matrix4().makeTranslation(bn.x, bn.y, bn.z).multiply(new T.Matrix4().makeRotationX(bRX));
          b.add(ell(Rn * 0.8, Rn * 0.6, Rn * 0.8, 12, 8), { c: rootC, pbr: HP, m: bx, uv: R_STRAND });
          for (i = 0; i < 16; i++) { var pr1 = []; for (j = 0; j < 5; j++) { var ba = i * 0.7 + j * 0.62, bh = (rr() - 0.5) * 0.008 + Rn * 0.42 * Math.sin(j * 0.5 + i), brd = Rn * (0.5 + 0.5 * Math.sin(PI * j / 4)) * Math.sqrt(Math.max(0.12, 1 - Math.pow(bh / (Rn * 0.85), 2))); pr1.push(new T.Vector3(Math.cos(ba) * brd, bh, Math.sin(ba) * brd).applyMatrix4(bx)); } L(pr1, 0.0105, 0.006, 6, 4, { cen: bn, prof: function (t) { return 0.35 + 0.65 * Math.sin(PI * t); } }); }
          var tp = scalp(bT, PI, fem, 0.008); b.add(tor(Rn * 0.62, 0.005, 5, 14), { c: tieC, pbr: FAB, p: [tp.x, tp.y, tp.z], r: [PI / 2 + bRX, 0, 0] });
        } else if (hs === 'ponytail') {
          var pb = scalp(tT, PI, fem, 0.012), pg = new T.Group(); pg.position.copy(pb); b2 = new Builder();
          b2.add(tor(0.016, 0.0065, 6, 14), { c: tieC, pbr: FAB, r: [0.5, 0, 0] });
          tube(b2, [[0, 0, 0], [0, -0.02, -0.05], [0, -0.1, -0.076], [0, -0.2, -0.066]], function (t) { return 0.019 + 0.026 * Math.sin(PI * Math.pow(t, 0.7)) * (1 - 0.4 * t); }, { c: rootC, pbr: HP }, 7, 8);
          for (i = 0; i < 26; i++) { var pa = i * 2.4, pr0 = 0.026 + 0.02 * rr(), pl = 0.8 + 0.3 * rr(); L([[0.2, 0, 0.006], [0.75, -0.018, -0.05], [1, -0.1 * pl, -0.078], [0.75, -0.2 * pl, -0.07], [0.35, -0.29 * pl, -0.046]].map(function (q) { return new T.Vector3(Math.cos(pa) * pr0 * q[0], q[1], q[2] + Math.sin(pa) * pr0 * q[0]); }), 0.0125, 0.007, 7, 4, { cen: new T.Vector3(0, -0.11, -0.05), prof: function (t) { return (0.5 + 0.5 * Math.sin(PI * Math.min(1, t + 0.1))) * (1 - 0.6 * t * t); } }); }
          pg.add(b2.mesh('pony')); b2 = b; g0.push(pg); sway.push({ o: pg, len: 0.24, k: 1 });
        } else for (i = 0; i < 2; i++) {           // trenza: tres cabos que se cruzan
          sx = i ? -1 : 1; var bb = scalp(1.85, sx * 2.12, fem, 0.014), bg = new T.Group(), nb1 = 11; bg.position.copy(bb); b2 = new Builder();
          for (j = 0; j < nb1; j++) [-1, 1].forEach(function (s2) {
            var tt = j / (nb1 - 1), rb = 0.0175 * (1 - 0.35 * tt), M = new T.Matrix4().makeRotationZ(s2 * 0.72), fq = 0.88 + 0.22 * rr(); M.setPosition(s2 * rb * 0.42, -0.004 - (j + (s2 > 0 ? 0.5 : 0)) * 0.0245, -0.016 * tt);
            b2.add(ell(rb * 0.62, rb * 1.3, rb * 0.66, 8, 6), { c: function (v, c, u, t) { c.copy(hc).multiplyScalar(fq * (0.72 + 0.4 * Math.sin(PI * t))); }, pbr: HP, uv: R_STRAND, m: M });
          });
          var yT1 = -0.012 - nb1 * 0.0245; b2.add(tor(0.0095, 0.004, 6, 10), { c: tieC, pbr: FAB, p: [0, yT1, -0.016], r: [PI / 2, 0, 0] });
          for (j = 0; j < 6; j++) L([new T.Vector3(0, yT1, -0.016), new T.Vector3((rr() - 0.5) * 0.018, yT1 - 0.02, -0.016 + (rr() - 0.5) * 0.016), new T.Vector3((rr() - 0.5) * 0.014, yT1 - 0.04, -0.016)], 0.006, 0.004, 3, 4, { cen: new T.Vector3(0, -0.3, -0.05) });
          bg.add(b2.mesh('braid')); b2 = b; g0.push(bg); sway.push({ o: bg, len: 0.3, k: 0.8 });
        }
      }
    } else if (hasHair) {
      // con casco: pelo que asoma en la nuca
      b.add(hairShell('buzz', fem, true, true), { c: buzzC, pbr: HP, uv: R_CURL });
      for (i = 0; i < 22; i++) { a0 = lerp(-1, 1, i / 21) * 0.9 + PI; L([scalp(1.6, a0, fem, 0.003), scalp(1.85, a0, fem, 0.008), scalp(2.12 + 0.06 * rr(), a0, fem, 0.0045)], 0.0085, 0.004, 3, 4); }
    }

    // ── gorros ──
    var hcol = col(ch.hatColor || '#111111');
    if (hat === 'cap') {
      var Rc = HR * 1.085, y0 = HCY + 0.05, bk = !!ch.capBack, cm = new T.Matrix4().makeRotationY(bk ? PI : 0);
      var cb = new Builder();
      cb.add(sculpt(lathe([[-0.012, Rc * 0.985], [0.0, Rc], [0.045, Rc * 0.985], [0.076, Rc * 0.84], [0.101, Rc * 0.55], [0.112, Rc * 0.2], [0.114, 0]], 28, 14), function (v) {
        var a = Math.atan2(v.x, v.z); v.x *= 0.78; v.z *= 0.93; v.z -= 0.004;
        var seam = 1 - 0.012 * Math.pow(Math.abs(Math.sin(a * 3)), 12) * sstep(0.12, 0.02, v.y); v.x *= seam; v.z *= seam;   // gajos
        if (v.z > 0) v.y += 0.012 * sstep(0, 0.1, v.z) * sstep(0.12, 0.0, v.y);                                              // frente más alto
      }), { c: hcol, pbr: FAB, uv: R_FABRIC });
      // visera
      var rin = Rc * 0.9, rout = Rc + 0.082;
      cb.add(sculpt(lathe([[-0.002, rin], [-0.0015, (rin + rout) / 2], [-0.001, rout - 0.003], [0.002, rout], [0.005, rout - 0.003], [0.0065, (rin + rout) / 2], [0.006, rin]], 22, 14, -1.2, 2.4), function (v) {
        var a = Math.atan2(v.x, v.z), rad = Math.sqrt(v.x * v.x + v.z * v.z), t = clamp((rad - rin) / (rout - rin), 0, 1);
        var ro = rin + (rout - rin) * Math.pow(Math.max(0, Math.cos(a * 1.22)), 0.8), nr = rin + t * (ro - rin);
        v.x = Math.sin(a) * nr * 0.8; v.z = Math.cos(a) * nr * 0.96;
        v.y += -0.03 * t * t - 0.045 * Math.sin(a) * Math.sin(a) * t;
      }), { c: shade(hcol, 0.9), pbr: FAB, p: [0, 0.004, 0] });
      cb.add(ell(0.011, 0.005, 0.011, 10, 6), { c: hcol, pbr: FAB, p: [0, 0.114, -0.003] });
      var lightCap = lum(hcol) > 0.35;
      var redCap = hcol.r > 0.5 && hcol.g < 0.12;
      cb.add(patch(prof([[0.022, Rc * 0.995], [0.045, Rc * 0.985], [0.068, Rc * 0.93]], 4), 4, 6, -0.4, 0.8, function (v) { v.x *= 0.78; v.z *= 0.93; v.z -= 0.004; if (v.z > 0) v.y += 0.012 * sstep(0, 0.1, v.z) * sstep(0.12, 0.0, v.y); }, 0.002),
        { c: hcol, pbr: FAB, uv: ch.logo === 'M' ? R_MLOGO : (redCap ? R_VANSW : (lightCap ? R_VANSK : R_VANSR)) });
      if (ch.logo === 'M') cb.add(patch(prof([[0.012, Rc * 0.998], [0.03, Rc * 0.992], [0.048, Rc * 0.98]], 4), 4, 5, 1.32, 0.42, function (v) { v.x *= 0.78; v.z *= 0.93; v.z -= 0.004; }, 0.002), { c: hcol, pbr: FAB, uv: R_GEAR });
      var cg = cb.build(); cg.applyMatrix4(cm); cg.translate(0, y0, HCZ);
      b.add(cg, { raw: true });
    } else if (hat === 'beanie') {
      var Rb2 = HR * 1.1;
      b.add(sculpt(lathe([[-0.006, Rb2 * 0.8], [-0.02, Rb2 * 0.92], [-0.018, Rb2 * 1.0], [0.0, Rb2 * 1.02], [0.026, Rb2 * 1.015], [0.034, Rb2 * 0.97], [0.066, Rb2 * 0.93], [0.1, Rb2 * 0.7], [0.121, Rb2 * 0.34], [0.127, 0]], 30, 18), function (v) {
        var a = Math.atan2(v.x, v.z), rib = v.y < 0.032 ? 0.011 * Math.sin(a * 34) : 0.004 * Math.sin(a * 34) * sstep(0.15, 0.04, v.y);
        var k = 1 + rib; v.x *= 0.74 * k; v.z *= 0.9 * k;
        v.z -= 0.02 * sstep(0.05, 0.127, v.y); v.y -= 0.01 * sstep(0.05, 0.127, v.y);                                     // caída hacia atrás
        v.y += 0.02 * sstep(-0.05, 0.12, v.z) * sstep(0.06, -0.02, v.y);                                                 // deja ver la frente
      }), { c: function (v, c) { c.copy(hcol); if (v.y < HCY + 0.052 + 0.034) c.multiplyScalar(0.9); }, pbr: FAB, uv: R_FABRIC, p: [0, HCY + 0.052, HCZ - 0.004] });
      b.add(rbox(0.03, 0.016, 0.003, 0.0014, 1), { c: RED, pbr: FAB, p: [Rb2 * 1.02 * 0.74 * Math.sin(0.5), HCY + 0.087, HCZ - 0.004 + Rb2 * 1.02 * 0.9 * Math.cos(0.5) + 0.0015], r: [0, 0.42, 0] });
    } else if (hat === 'bucket') {
      var hb = new Builder(), pr = prof([[-0.012, 0.134], [-0.02, 0.155], [-0.04, 0.19], [-0.038, 0.196], [-0.032, 0.188], [-0.008, 0.148], [0.004, 0.137], [0.025, 0.134], [0.05, 0.129], [0.066, 0.114], [0.073, 0.074], [0.075, 0.0]], 20), sI;
      for (sI = 0; sI < 3; sI++) hb.add(new T.LatheGeometry(pr, 12, sI * TAU / 3, TAU / 3), { c: '#8c8b88', pbr: FAB, uv: R_CHECK });
      hb.add(tor(0.1355, 0.0045, 6, 28), { c: '#141414', pbr: FAB, p: [0, 0.006, 0], r: [PI / 2, 0, 0] });
      hb.add(rbox(0.026, 0.014, 0.003, 0.0012, 1), { c: RED, pbr: FAB, p: [0.134 * Math.sin(0.5), 0.03, 0.134 * Math.cos(0.5)], r: [0, 0.5, 0] });
      var hg = hb.build(); hg.scale(0.8, 1, 0.94); hg.rotateX(-0.12); hg.translate(0, HCY + 0.072, HCZ - 0.006);
      b.add(hg, { raw: true });
    } else if (hat === 'helmet') {
      var Rh = HR * 1.19;
      b.add(sculpt(lathe([[-0.072, Rh * 0.93], [-0.078, Rh * 0.985], [-0.066, Rh * 1.02], [-0.02, Rh * 1.03], [0.04, Rh * 0.985], [0.09, Rh * 0.82], [0.125, Rh * 0.5], [0.139, Rh * 0.2], [0.141, 0]], 32, 20), function (v) {
        v.x *= 0.8; v.z *= 0.95;
        if (v.y < 0.05) { var yMin = lerp(-0.078, 0.034, sstep(-0.03, 0.095, v.z)); v.y = yMin + (v.y + 0.078) / 0.128 * (0.05 - yMin); }
      }), { c: hcol, pbr: GLOSS, p: [0, HCY + 0.012, HCZ - 0.006] });
      // acolchado interior: llena el hueco entre la cabeza y el casco
      b.add(gridSurf(20, 3, function (u, v, o) { var a = u * TAU, s = Math.sin(a), c = Math.cos(a), y = lerp(-0.052, 0.046, sstep(-0.1, 0.6, c)); o.set(s * lerp(Rh * 0.8, HR * 0.69, v), HCY + y + 0.02 * v, HCZ - 0.006 + c * lerp(Rh * 0.94, HR * 0.84, v)); }, [0, -1, 0]), { c: '#17171a', pbr: FAB });
      for (i = 0; i < 2; i++) {
        sx = i ? -1 : 1;
        for (var vI = 0; vI < 3; vI++) b.add(ell(0.008, 0.004, 0.019, 8, 6), { c: '#0b0b0c', pbr: RUB, p: [sx * (0.036 + vI * 0.002), HCY + 0.012 + 0.131 - vI * 0.003 - Math.abs(vI - 1) * 0.004, HCZ - 0.05 + vI * 0.052], r: [0.0, 0, sx * -0.3] });
        // correas
        var s1 = [sx * Rh * 0.74, HCY - 0.03, HCZ + 0.03], s2 = [sx * Rh * 0.72, HCY - 0.035, HCZ - 0.05], ch0 = facePt(sx * 0.5, -1.05, fem, 1.03);
        tube(b, [s1, [sx * HR * 0.65, HCY - 0.08, HCZ + 0.02], [ch0.x, ch0.y, ch0.z]], 0.0042, { c: '#141414', pbr: FAB }, 5, 8, false);
        tube(b, [s2, [sx * HR * 0.68, HCY - 0.08, HCZ + 0.0], [ch0.x, ch0.y, ch0.z]], 0.0042, { c: '#141414', pbr: FAB }, 5, 8, false);
        b.add(patch(prof([[-0.035, Rh * 1.028], [-0.005, Rh * 1.026], [0.02, Rh * 1.0]], 4), 4, 6, sx * PI / 2 - 0.42 + 0.25 * sx, 0.84, function (v) { v.x *= 0.8; v.z *= 0.95; }, 0.0018),
          { c: hcol, pbr: DECAL, uv: lum(hcol) > 0.35 ? R_VANSK : R_VANSW, p: [0, HCY + 0.012, HCZ - 0.006] });
      }
      b.add(patch(prof([[0.055, Rh * 0.95], [0.08, Rh * 0.87], [0.105, Rh * 0.7]], 4), 4, 6, 0.12, 0.74, function (v) { v.x *= 0.8; v.z *= 0.95; }, 0.002), { c: hcol, pbr: DECAL, uv: lum(hcol) > 0.35 ? R_VANSK : R_VANSW, p: [0, HCY + 0.012, HCZ - 0.006] });
      b.add(patch(prof([[-0.03, Rh * 1.03], [0.01, Rh * 1.02], [0.045, Rh * 0.975]], 4), 4, 6, PI - 0.27, 0.54, function (v) { v.x *= 0.8; v.z *= 0.95; }, 0.002), { c: hcol, pbr: DECAL, uv: R_MLOGO, p: [0, HCY + 0.012, HCZ - 0.006] });
      var cq = facePt(0, -1.12, fem, 1.03);
      tube(b, [facePt(0.5, -1.05, fem, 1.03), cq, facePt(-0.5, -1.05, fem, 1.03)], 0.0045, { c: '#141414', pbr: FAB }, 5, 8, false);
      b.add(rbox(0.02, 0.012, 0.01, 0.003, 1), { c: '#2a2a2e', pbr: GLOSS, p: [cq.x + 0.03, cq.y + 0.004, cq.z - 0.012] });
    }
    var g = new T.Group(); g.name = 'head';
    g.add(b.mesh('headMesh'));
    var face = buildFace(ch, fem, { skin: skin, lip: lipC, dark: dark, brow: browC, ao: aoC, blush: blush });
    g.add(face); for (i = 0; i < g0.length; i++) g.add(g0[i]);
    return { group: g, sway: sway, face: face };
  }

  /* ───────────────────────── cara animable: párpados, cejas y boca con morphs ───────────────────────── */
  // X: {blink, up, down, open, smile}  → misma topología para cada expresión
  var FACE_KEYS = ['blink', 'up', 'down', 'open', 'smile'];
  function faceBuilder(ch, fem, C, X) {
    var b = new Builder(), style = ch.brow || 'soft', br = rng(hashStr(String(ch.id || 'b')));
    var bw = (fem ? 0.0024 : 0.0033) * (style === 'thick' ? 1.3 : 1), arch = style === 'arched' ? 0.0065 : (style === 'straight' ? 0.0012 : (fem ? 0.0048 : 0.0032));
    [1, -1].forEach(function (sx) {
      var j, E = eyeInfo(sx, fem), sq = Math.max(0.5 * X.smile, 0.35 * X.down), loE = -E.lo * (1 - 0.5 * sq), upE = lerp(E.up * (1 + 0.18 * X.up - 0.16 * X.down - 0.1 * X.smile), loE + 0.0006, X.blink);
      var cur = function (t, h, up) { return h * Math.pow(Math.max(0, 1 - t * t), 0.72) * (1 + (up ? -0.14 : 0.2) * t) + E.tilt * t; };
      var lid = function (up) {           // del borde (pestañas) hacia la órbita
        var out = up ? 0.0118 : 0.0096, eN = up ? [0, 0.085, 0.22, 0.45, 0.6, 0.8, 1] : [0, 0.05, 0.25, 0.55, 1], nv = eN.length - 1;
        b.add(gridSurf(12, nv, function (u, v, o) {
          var t = u * 2 - 1, k = eN[Math.round(v * nv)], y0 = cur(t, up ? upE : loE, up), y1 = (up ? 1 : -1) * out * (0.3 + 0.7 * Math.sqrt(1 - t * t * 0.95)) + E.tilt * t, y = lerp(y0, y1, k), dx = sx * t * E.w * lerp(1, 1.22, k);
          var zs = faceAt(E.x + dx, E.y + y - HCY, fem, 0).z, z;
          if (k === 0) z = ballZ(E, dx, y, 0.0003); else { z = lerp(Math.max(ballZ(E, dx, y, 0.0014), zs + 0.0003), zs + 0.0001, sstep(up ? 0.35 : 0.3, 1, k)); if (up && k === 0.6) z -= 0.0011 * (1 - t * t); }
          o.set(E.x + dx, E.y + y, z);
        }, [0, 0, 1]), { pbr: SKIN, c: function (v, c, u, vv) { var k = eN[Math.round(vv * nv)], e = Math.pow(Math.abs(u * 2 - 1), 3); c.copy(C.skin); if (up) { c.lerp(C.ao, k < 0.5 ? 0.26 : (k === 0.6 ? 0.55 : 0.3 * (1 - k))); if (k < 0.1) c.set(fem ? '#140c0a' : '#2a1812'); } else { c.lerp(C.blush, 0.4 * (1 - k)); if (k < 0.1) c.lerp(_c2.set('#7a3c34'), fem ? 0.55 : 0.4); else c.lerp(C.ao, 0.22 * (1 - k)); } c.lerp(C.ao, 0.3 * e * (1 - k)); } });
      };
      lid(true); lid(false);
      // pestañas
      var nl = fem ? 13 : 9, lP = [], lI = [], lN = [];
      for (j = 0; j < nl; j++) { var t = lerp(-0.75, 0.97, j / (nl - 1)), y = cur(t, upE, true), dx = sx * t * E.w, z = ballZ(E, dx, y, 0.0014), ln = (fem ? 0.0037 : 0.0024) * (0.7 + 0.45 * (t + 0.75) / 1.7), dn = lerp(1, -0.5, X.blink), w = 0.0008, q = lP.length / 3; lP.push(E.x + dx - w, E.y + y, z, E.x + dx + w, E.y + y, z, E.x + dx + sx * t * ln * 0.75, E.y + y + ln * 0.62 * dn, z + ln * 0.72); lN.push(0, 0.5, 0.86, 0, 0.5, 0.86, 0, 0.5, 0.86); lI.push(q, q + 1, q + 2, q + 1, q, q + 2); }
      var lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(lP, 3)); lg.setAttribute('normal', new T.Float32BufferAttribute(lN, 3)); lg.setIndex(lI);
      b.add(lg, { c: '#120a08', pbr: [0.9, 0] });
      // ceja: base difusa sobre la piel + pelos cortos peinados hacia afuera
      var bY = function (t) { return 0.0178 + arch * Math.sin(PI * Math.pow(t, 1.25)) + (fem ? 0.0015 : 0.0008) * t - 0.0025 * t * t * t + 0.007 * X.up * (1 - 0.25 * t) - X.down * (0.0062 * (1 - t) - 0.001 * t); };
      var bX = function (t) { return lerp(0.0125, 0.0515, t) - 0.0015 * X.down * (1 - t); }, bW = function (t) { return bw * (0.75 + 0.35 * Math.sin(PI * Math.min(1, t + 0.22))) * (1 - 0.72 * Math.pow(t, 2.2)); };
      b.add(gridSurf(10, 4, function (u, v, o) { var f = v * 2 - 1; o.copy(faceAt(sx * bX(u), bY(u) + f * bW(u) * 1.9, fem, 0.0009 * (1 - f * f) - 0.0003)); }, [0, 0, 1]), { pbr: [0.85, 0], c: function (v, c, u, vv) { var f = 1 - Math.abs(vv * 2 - 1); c.copy(C.skin).lerp(C.brow, (fem ? 0.5 : 0.62) * sstep(0, 0.9, f) * sstep(-0.02, 0.16, u) * sstep(1.05, 0.8, u)); } });
      var hP = [], hN = [], hI = [], nh = fem ? 34 : 46;
      for (j = 0; j < nh; j++) {
        var ht = j / nh * 0.97, f1 = (br() * 2 - 1) * 0.9, an = lerp(1.15, -0.25, Math.pow(ht, 0.6)) - f1 * 0.35, hl = (0.0052 + 0.0022 * br()) * (1 - 0.25 * ht), hx = bX(ht), hy = bY(ht) + f1 * bW(ht), p0 = faceAt(sx * hx, hy, fem, 0.0007), p1 = faceAt(sx * (hx + Math.cos(an) * hl), hy + Math.sin(an) * hl, fem, 0.0015), wx = -Math.sin(an) * 0.00055, wy = Math.cos(an) * 0.00055, hq = hP.length / 3;
        hP.push(p0.x + sx * wx, p0.y + wy, p0.z, p0.x - sx * wx, p0.y - wy, p0.z, p1.x, p1.y, p1.z); hN.push(sx * 0.2, 0.1, 0.97, sx * 0.2, 0.1, 0.97, sx * 0.2, 0.1, 0.97); hI.push(hq, sx > 0 ? hq + 1 : hq + 2, sx > 0 ? hq + 2 : hq + 1);
      }
      var hg = new T.BufferGeometry(); hg.setAttribute('position', new T.Float32BufferAttribute(hP, 3)); hg.setAttribute('normal', new T.Float32BufferAttribute(hN, 3)); hg.setIndex(hI);
      b.add(hg, { c: shade(C.brow, 0.8), pbr: [0.85, 0] });
    });
    // boca: dos labios con volumen, interior y dientes
    var W = (fem ? 0.0222 : 0.0243) * (FV.mw || 1) + 0.0045 * X.smile - 0.003 * X.open, hU = (fem ? 0.0082 : 0.0062) * (FV.lu || 1), hL = (fem ? 0.0102 : 0.0088) * (FV.ll || 1), cy = MOUTH_Y + 0.0036 + 0.0062 * X.smile - 0.003 * X.down;
    var seam = function (t) { var q = 1 - t * t; return lerp(cy, MOUTH_Y - 0.0015 * X.smile, q) - 0.0007 * Math.cos(t * 7) * q; }, bell = function (t) { return Math.pow(Math.max(0, 1 - t * t), 0.75); };
    [1, 0].forEach(function (up) {
      b.add(gridSurf(16, 6, function (u, v, o) {
        var t = u * 2 - 1, q = bell(t), s0 = seam(t) + (up ? 0.0012 * X.open : -0.0155 * X.open - 0.0005 * X.smile) * q, bow = up ? 1 - 0.16 * Math.exp(-t * t / 0.012) + 0.1 * Math.exp(-Math.pow(Math.abs(t) - 0.24, 2) / 0.02) : 1 - 0.12 * Math.pow(Math.abs(t), 1.5);
        var h = (up ? hU * (1 - 0.18 * X.smile) * Math.max(0, 1 - Math.pow(Math.abs(t), 1.25)) : -hL * (1 - 0.15 * X.smile) * q) * bow;
        var pr = (up ? 0.0027 : 0.0042) * Math.pow(Math.max(0, Math.sin(PI * Math.pow(v, up ? 0.75 : 0.62))), 0.8) * (0.25 + 0.75 * q) + (v < 0.01 ? -0.0012 * q : 0);
        o.copy(faceAt(t * W, s0 + h * v + (up ? 0.0002 : -0.0002), fem, pr + (v > 0.99 ? -0.0004 : 0.0005) - (Math.abs(t) > 0.99 ? 0.0006 : 0)));
      }, [0, 0, 1]), { pbr: [fem ? 0.5 : 0.66, 0], c: function (v, c, u, vv) { var e = sstep(0.78, 1, vv), t = Math.abs(u * 2 - 1); c.copy(C.lip); if (up) c.multiplyScalar(0.86); else c.lerp(_c2.set('#ffd9cc'), 0.07 * Math.sin(PI * vv)); c.lerp(C.skin, e * 0.8); c.lerp(C.dark, 0.85 * sstep(0.3, 0, vv) + 0.3 * sstep(0.85, 1, t) * (1 - e)); } });
    });
    var inner = function (f0, f1, dz, c, pbr) { b.add(gridSurf(8, 1, function (u, v, o) { var t = (u * 2 - 1) * 0.9, q = bell(t); o.copy(faceAt(t * W, lerp(seam(t) + 0.0016 * X.open * q, seam(t) - 0.0165 * X.open * q - 0.0003, lerp(f0, f1, v)), fem, dz)); }, [0, 0, 1]), { c: c, pbr: pbr }); };
    inner(0, 1, 0.0001, '#260b0a', [0.7, 0]); inner(0, 0.42, 0.0005, '#e9e3d6', [0.35, 0]);
    return b.build();
  }
  function buildFace(ch, fem, C) {
    var zero = { blink: 0, up: 0, down: 0, open: 0, smile: 0 }, base = faceBuilder(ch, fem, C, zero), P = [], Nn = [], i;
    for (i = 0; i < FACE_KEYS.length; i++) {
      var E = { blink: 0, up: 0, down: 0, open: 0, smile: 0 }; E[FACE_KEYS[i]] = 1;
      var g = faceBuilder(ch, fem, C, E);
      P.push(new T.Float32BufferAttribute(g.attributes.position.array.slice(), 3)); Nn.push(new T.Float32BufferAttribute(g.attributes.normal.array.slice(), 3));
      g.dispose();
    }
    base.morphAttributes.position = P; base.morphAttributes.normal = Nn;
    var m = new T.Mesh(base, material()); m.castShadow = false; m.name = 'face';
    return m;
  }

  /* ───────────────────────── manos (morph abierto → puño, con normales) ───────────────────────── */
  function chainGeo(pts, radii, ref, radial) {
    radial = radial || 7;
    var n = pts.length, P = [], I = [], i, j, d = new T.Vector3(), xa = new T.Vector3(), ya = new T.Vector3(), rings = [];
    for (i = 0; i < n; i++) {
      if (i === 0) d.subVectors(pts[1], pts[0]); else if (i === n - 1) d.subVectors(pts[n - 1], pts[n - 2]); else d.subVectors(pts[i + 1], pts[i - 1]);
      d.normalize();
      rings.push({ c: pts[i].clone(), d: d.clone(), r: radii[i] });
    }
    var last = rings[n - 1], r = last.r;
    rings.push({ c: last.c.clone().addScaledVector(last.d, r * 0.55), d: last.d, r: r * 0.84 });
    rings.push({ c: last.c.clone().addScaledVector(last.d, r * 0.9), d: last.d, r: r * 0.45 });
    for (i = 0; i < rings.length; i++) {
      var R = rings[i];
      xa.copy(ref).addScaledVector(R.d, -ref.dot(R.d)).normalize(); ya.crossVectors(R.d, xa);
      for (j = 0; j < radial; j++) { var a = j / radial * TAU, ca = Math.cos(a) * R.r, sa = Math.sin(a) * R.r; P.push(R.c.x + xa.x * ca + ya.x * sa, R.c.y + xa.y * ca + ya.y * sa, R.c.z + xa.z * ca + ya.z * sa); }
    }
    var tip = last.c.clone().addScaledVector(last.d, r * 1.02); P.push(tip.x, tip.y, tip.z);
    var base = rings[0].c.clone().addScaledVector(rings[0].d, -rings[0].r * 0.5); P.push(base.x, base.y, base.z);
    var nr = rings.length;
    for (i = 0; i < nr - 1; i++) for (j = 0; j < radial; j++) { var a0 = i * radial + j, a1 = i * radial + (j + 1) % radial, b0 = a0 + radial, b1 = a1 + radial; I.push(a0, a1, b0, a1, b1, b0); }
    for (j = 0; j < radial; j++) { I.push((nr - 1) * radial + j, (nr - 1) * radial + (j + 1) % radial, nr * radial); I.push((j + 1) % radial, j, nr * radial + 1); }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setIndex(I);
    var cc = rings[Math.floor(n / 2)].c;
    return outward(g, cc.x, cc.y, cc.z);
  }
  function handBuilder(side, curl, color, S) {
    var b = new Builder(), o = { c: color, pbr: SKIN }, f, V = function (x, y, z) { return new T.Vector3(x, y, z); };
    b.add(sculpt(sph(1, 14, 10), function (v) { var y = v.y; v.x *= 0.041 * (1 - 0.16 * (y < 0 ? -y : 0)); v.y = 0.05 + y * 0.052; v.z = v.z * (0.0185 + 0.004 * (y < 0 ? -y : 0)) + (curl ? 0.004 * (1 - y * y) : 0); }), o);
    var lens = [0.064, 0.073, 0.068, 0.054], rad = [0.0108, 0.0112, 0.0106, 0.0094];
    var ref = V(1, 0, 0);
    for (f = 0; f < 4; f++) {
      var bx = (f - 1.5) * 0.0222, sp = curl ? (f - 1.5) * 0.02 : (f - 1.5) * 0.11;
      var a1 = curl ? 1.38 : 0.14 + 0.05 * f, a2 = curl ? 1.5 : 0.2, a3 = curl ? 0.95 : 0.14, L = lens[f];
      var p0 = V(bx, 0.086 - Math.abs(f - 1.4) * 0.004, 0.002), th = a1, pts = [p0.clone().add(V(0, -0.016, 0)), p0], p = p0.clone();
      var segs = [0.46, 0.3, 0.24], angs = [a1, a2, a3], k;
      for (k = 0; k < 3; k++) { if (k) th += angs[k]; p = p.clone().add(V(Math.sin(sp) * Math.cos(th), Math.cos(th), Math.sin(th)).multiplyScalar(L * segs[k])); pts.push(p); }
      b.add(chainGeo(pts, [rad[f] * 1.05, rad[f], rad[f] * 0.94, rad[f] * 0.86, rad[f] * 0.78], ref, 5), o);
    }
    var tx = -side, t0 = V(tx * 0.03, 0.028, 0.006);
    var t1 = curl ? V(tx * 0.03, 0.05, 0.03) : V(tx * 0.054, 0.05, 0.016);
    var t2 = curl ? V(tx * 0.012, 0.066, 0.046) : V(tx * 0.068, 0.076, 0.022);
    var t3 = curl ? V(-tx * 0.008, 0.07, 0.05) : V(tx * 0.074, 0.098, 0.025);
    b.add(chainGeo([t0, t1, t2, t3], [0.0155, 0.0135, 0.012, 0.0105], V(0, -0.6, 0.8), 7), o);
    b.add(ell(0.02, 0.026, 0.014, 8, 6), { c: color, pbr: SKIN, p: [tx * 0.026, 0.036, 0.006], r: [0, 0, tx * -0.5] });   // base del pulgar
    b.add(ell(0.03, 0.018, 0.023, 10, 6), { c: color, pbr: SKIN, p: [0, 0.004, 0] });                                    // muñeca
    return b;
  }
  function buildHand(side, color, scale) {
    var open = handBuilder(side, 0, color).build(), fist = handBuilder(side, 1, color).build();
    open.morphAttributes.position = [new T.Float32BufferAttribute(fist.attributes.position.array.slice(), 3)];
    open.morphAttributes.normal = [new T.Float32BufferAttribute(fist.attributes.normal.array.slice(), 3)];
    fist.dispose();
    var m = new T.Mesh(open, material()); m.castShadow = true; m.name = 'hand';
    m.scale.setScalar(scale || 1);
    return m;
  }

  /* ───────────────────────── zapatillas Vans ───────────────────────── */
  // crudo: origen en el tobillo, punta hacia +Z, suela entre y = -0.051 - espesor  y  y = -0.051
  var SOLE_Y = -0.051, ZH = -0.1095, ZT = 0.1895, ZL = ZT - ZH;
  // perfil lateral del borde superior (alto normalizado a la altura total, 40 muestras de talón a punta) medido sobre las fotos de producto
  var SIL_OLD = [0.38, 0.67, 0.74, 0.72, 0.68, 0.65, 0.63, 0.62, 0.62, 0.63, 0.65, 0.68, 0.75, 0.81, 0.89, 0.98, 0.99, 0.96, 0.92, 0.87, 0.83, 0.78, 0.74, 0.71, 0.68, 0.64, 0.61, 0.57, 0.55, 0.50, 0.47, 0.45, 0.44, 0.42, 0.41, 0.39, 0.38, 0.37, 0.35, 0.31];
  var SIL_SLIP = [0.51, 0.79, 0.88, 0.83, 0.80, 0.75, 0.72, 0.69, 0.67, 0.69, 0.68, 0.68, 0.68, 0.69, 0.71, 0.72, 0.93, 1.04, 0.95, 0.87, 0.84, 0.81, 0.76, 0.72, 0.69, 0.67, 0.64, 0.62, 0.60, 0.57, 0.56, 0.54, 0.53, 0.52, 0.51, 0.49, 0.48, 0.47, 0.46, 0.37];
  var SIL_SK8 = [0.32, 0.91, 0.93, 0.92, 0.91, 0.91, 0.91, 0.91, 0.90, 0.91, 0.91, 0.93, 0.98, 0.99, 0.93, 0.86, 0.81, 0.76, 0.71, 0.67, 0.64, 0.60, 0.58, 0.54, 0.52, 0.50, 0.48, 0.47, 0.45, 0.42, 0.39, 0.37, 0.36, 0.35, 0.35, 0.35, 0.34, 0.31, 0.31, 0.27];
  var SIL_KNU = [0.29, 0.84, 0.73, 0.74, 0.75, 0.71, 0.63, 0.60, 0.57, 0.59, 0.61, 0.63, 0.67, 0.74, 0.78, 0.99, 0.98, 0.97, 0.95, 0.91, 0.90, 0.81, 0.72, 0.72, 0.66, 0.64, 0.59, 0.56, 0.52, 0.49, 0.47, 0.46, 0.45, 0.44, 0.43, 0.42, 0.42, 0.42, 0.41, 0.37];
  // ts: grosor de suela bajo SOLE_Y · H/ts0/S: altura total y perfil de la foto · ball: medio ancho en el antepié · zo0/zo1: boca del cuello · rim: radio del borde del cuello
  // path: recorrido de la Sidestripe [z, alto sobre SOLE_Y, ...] trazado sobre la foto lateral
  var SHOE_SPEC = {
    'old-skool': { top: 0.016, ts: 0.030, ts0: 0.030, H: 0.1353, S: SIL_OLD, ball: 0.0585, zo0: -0.092, zo1: 0.0, rim: 0.0048, stripe: 1, lace: 6, path: [-0.075, 0.032, -0.04, 0.042, -0.01, 0.05, 0.02, 0.0515, 0.05, 0.046, 0.075, 0.035, 0.097, 0.0255] },
    'sk8-hi': { top: 0.1, ts: 0.0235, ts0: 0.0235, H: 0.1718, S: SIL_SK8, ball: 0.0585, zo0: -0.094, zo1: 0.0, rim: 0.0085, stripe: 1, lace: 7, hi: true, path: [-0.09, 0.05, -0.05, 0.06, -0.018, 0.0655, 0.015, 0.052, 0.049, 0.0255] },
    'slip-on': { top: 0.011, ts: 0.028, ts0: 0.028, H: 0.1137, S: SIL_SLIP, ball: 0.0585, zo0: -0.088, zo1: 0.022, rim: 0.0032, stripe: 0, lace: 0, slip: true },
    'knu': { top: 0.023, ts: 0.0345, ts0: 0.0345, H: 0.1431, S: SIL_KNU, ball: 0.0635, zo0: -0.092, zo1: -0.004, rim: 0.0105, stripe: 1, lace: 5, puffy: true, path: [-0.08, 0.027, -0.05, 0.032, -0.015, 0.04, 0.01, 0.043, 0.045, 0.034, 0.075, 0.021, 0.095, 0.0125] },
    'authentic': { top: 0.012, ts: 0.028, ts0: 0.030, H: 0.1353, S: SIL_OLD, k: 0.78, ball: 0.0575, zo0: -0.092, zo1: 0.004, rim: 0.0035, stripe: 0, lace: 5 },
    'era': { top: 0.018, ts: 0.03, ts0: 0.030, H: 0.1353, S: SIL_OLD, k: 0.86, ball: 0.0575, zo0: -0.092, zo1: 0.004, rim: 0.0045, stripe: 0, lace: 5 }
  };
  var _WS = 1;
  function subGeo(g, keep) {           // misma malla, solo las caras que pasan el filtro (centroide)
    var p = g.attributes.position, ix = g.index.array, out = [], k, a, b2, c;
    for (k = 0; k < ix.length; k += 3) { a = ix[k]; b2 = ix[k + 1]; c = ix[k + 2]; if (keep((p.getX(a) + p.getX(b2) + p.getX(c)) / 3, (p.getY(a) + p.getY(b2) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b2) + p.getZ(c)) / 3)) out.push(a, b2, c); }
    var n = g.clone(); n.setIndex(out); return n;
  }
  function shoeAnkle(model, platform) { var sp = SHOE_SPEC[model] || SHOE_SPEC['old-skool']; return (0.051 + sp.ts + (platform ? 0.03 : 0)) * 1.12; }
  // contorno de la planta visto desde arriba: talón angosto, antepié ancho y punta redondeada (medio ancho según z)
  function soleHalf(z) {
    var t = clamp((z - ZH) / ZL, 0, 1), w = lerp(0.0425, 0.0565, sstep(0.16, 0.72, t)) - 0.0035 * bump(t, 0.22, 0.58);
    if (t < 0.17) w *= Math.sqrt(Math.max(0, 1 - Math.pow((0.17 - t) / 0.17, 2)));
    if (t > 0.72) w *= Math.pow(Math.max(0, 1 - Math.pow((t - 0.72) / 0.28, 2.3)), 0.5);
    return w * _WS;
  }
  // alto del borde superior (sobre SOLE_Y) en z, desde el perfil medido en la foto
  function silH(z, sp) {
    var S = sp._s, n = 40, i, k;
    if (!S) { S = sp._s = []; for (k = 0; k < n; k++) S.push(k === 0 || k === n - 1 ? sp.S[k] : 0.25 * sp.S[k - 1] + 0.5 * sp.S[k] + 0.25 * sp.S[k + 1]); }
    var x = (z - ZH) / ZL * n - 0.5, v;
    if (x <= 0) v = S[0]; else if (x >= n - 1) v = S[n - 1]; else { i = Math.floor(x); v = S[i] + (S[i + 1] - S[i]) * (x - i); }
    return Math.max(0.005, (v * sp.H - sp.ts0) * (sp.k || 1));
  }
  function loft(rings, N) {               // rings: [{y, k, lift}] sobre el contorno de la planta
    N = N || 32;
    var P = [], I = [], i, j, zs = [], ws = [];
    for (j = 0; j < N; j++) {
      var a = j / N * TAU, z = 0.04 - 0.15 * Math.cos(a);
      zs.push(z); ws.push((Math.sin(a) >= 0 ? 1 : -1) * soleHalf(z) * (Math.abs(Math.sin(a)) < 1e-6 ? 0 : 1));
    }
    var U = [];
    for (i = 0; i < rings.length; i++) for (j = 0; j < N; j++) {
      var R = rings[i], zz = 0.04 + (zs[j] - 0.04) * (1 - (1 - R.k) * 0.6);
      P.push(ws[j] * R.k, R.y + (R.lift || 0) * sstep(0.09, 0.19, zs[j]), zz); U.push(R.c || 0, 0);
    }
    for (i = 0; i < rings.length - 1; i++) for (j = 0; j < N; j++) { var a0 = i * N + j, a1 = i * N + (j + 1) % N; I.push(a0, a0 + N, a1, a1, a0 + N, a1 + N); }
    var cb = P.length / 3; P.push(0, rings[0].y, 0.04); U.push(rings[0].c || 0, 0); var ct = cb + 1; P.push(0, rings[rings.length - 1].y, 0.04); U.push(rings[rings.length - 1].c || 0, 0);
    for (j = 0; j < N; j++) { I.push(cb, j, (j + 1) % N); I.push(ct, (rings.length - 1) * N + (j + 1) % N, (rings.length - 1) * N + j); }
    var g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I);
    return outward(g, 0, (rings[0].y + rings[rings.length - 1].y) / 2, 0.04);
  }
  // Old Skool negra/blanca aprobada (js/render/shoe-oldskool.js). En el personaje y en las vidrieras va horneada en una sola malla
  // con el material común (color por vértice): una llamada por pie y geometría compartida que no se libera nunca.
  var OSK = {}, OSK_C = { canvas: '#252526', suede: '#1a1a1b', collar: '#222223', lining: '#121213', cream: '#3a3833', stripe: '#ecece9', tongue: '#222223', insole: '#c9bf9c', foxing: '#efeff0', bumper: '#e6e8ea', band: '#2a2a2b', gum: '#b07d4b', tab: '#ffffff', lace: '#f0f0ee', hole: '#050505', stitch: '#8f8d86', perf: '#c9c9c4' };
  function newOldSkool(model, platform, o) {
    var S0 = global.VS_Shoe; if (model !== 'old-skool' || !S0 || typeof S0.parts !== 'function') return null;
    if (lum(o.color || '#151515') > 0.03 || lum(o.accent || '#f4f1ea') < 0.6) return null;
    var foot = o.foot === 'L' ? 'L' : 'R', grp = new T.Group(), sp = SHOE_SPEC['old-skool'], g;
    grp.name = 'shoe-old-skool';
    try {
      if (o.detail === 'high') {
        g = S0.oldSkool({ detail: 'high', foot: foot });
        g.traverse(function (m) { m.userData.shared = true; if (platform && m.isMesh) m.geometry = platformGeo('os' + foot + m.name, m.geometry); });
      }
      else {
        if (!OSK[foot + (platform ? 'P' : '')]) {
          var b = new Builder();
          S0.parts('mid', foot).parts.forEach(function (m) {
            var n = m.name, c = OSK_C[n] || '#222223', ge = (platform ? platformGeo('osm' + foot + n, m.geo) : m.geo).clone(), opt = { c: c, pbr: n === 'suede' || n === 'canvas' || n === 'tongue' || n === 'collar' ? SUEDE : (n === 'stripe' ? [0.5, 0] : (n === 'lace' ? FAB : RUB)) };
            if (n === 'gum') { opt.uv = R_WAFFLE; opt.uvFn = function (v) { return [clamp(v.x / 0.12 + 0.5, 0.02, 0.98), clamp((v.z + 0.15) / 0.3, 0.02, 0.98)]; }; }
            if (n === 'tab') opt.uv = R_HEEL;
            if (n === 'suede' || n === 'canvas') { opt.uv = R_FABRIC; opt.uvFn = function (v) { return [clamp((v.z + 0.15) / 0.36, 0.02, 0.84), clamp(v.y / 0.14, 0.2, 0.98)]; }; }
            b.add(ge, opt);
          });
          OSK[foot + (platform ? 'P' : '')] = b.build();
        }
        g = new T.Mesh(OSK[foot + (platform ? 'P' : '')], material()); g.castShadow = true; g.name = 'shoeMesh'; g.userData.shared = true;
      }
    } catch (e) { return null; }
    g.position.set(0, SOLE_Y - sp.ts - (platform ? 0.03 : 0), 0.04); grp.add(g);
    return grp;
  }
  // plataforma: todo lo que está por encima de la suela sube 3 cm y la pared se estira
  var PLG = {};
  function platformGeo(k, g) {
    if (!PLG[k]) { var n = g.clone(), p = n.attributes.position, i; for (i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.03 * sstep(0.02, 0.031, p.getY(i))); p.needsUpdate = true; n.computeBoundingSphere(); PLG[k] = n; }
    return PLG[k];
  }
  // Sk8-Hi, Slip-On y Knu Skool aprobadas (js/render/shoe-*.js): geometría y materiales compartidos, no se liberan.
  var TOUCH = typeof global.matchMedia === 'function' && global.matchMedia('(pointer: coarse)').matches;
  var NEWSH = { 'sk8-hi': 'sk8Hi', 'slip-on': 'slipOn', 'knu': 'knuSkool' };
  function newShoe(model, platform, o) {
    var S0 = global.VS_Shoe, fn = NEWSH[model]; if (!S0 || !fn || o.legacy || typeof S0[fn] !== 'function' || lum(o.color || '#151515') > 0.03) return null;
    try {
      var g = S0[fn]({ detail: o.detail === 'high' ? 'high' : TOUCH || o.detail === 'low' ? 'low' : 'mid', foot: o.foot === 'L' ? 'L' : 'R', platform: !!platform, accent: model === 'sk8-hi' ? o.accent : undefined }), grp = new T.Group(), sp = SHOE_SPEC[model];
      g.traverse(function (m) { m.userData.shared = true; });
      g.position.set(0, SOLE_Y - sp.ts - (platform ? 0.03 : 0), 0.04); grp.name = 'shoe-' + model; grp.add(g); return grp;
    } catch (e) { return null; }
  }
  function buildShoeRaw(model, platform, opts) {
    opts = opts || {};
    var os0 = newOldSkool(model, platform, opts) || newShoe(model, platform, opts); if (os0) return os0;
    var HI = opts.detail === 'high';
    var sp = SHOE_SPEC[model] || SHOE_SPEC['old-skool'];
    _WS = (sp.ball || 0.0585) / 0.0565;
    var b = new Builder(), white = col('#f4f1ea'), upC = col(opts.color || '#151515'), acc = col(opts.accent || '#f4f1ea');
    var slip = !!sp.slip, ts = sp.ts + (platform ? 0.03 : 0), yb = SOLE_Y - ts, e = 0.0004, i, sx;
    var padded = !!(sp.hi || sp.puffy || slip);
    var lining = padded ? col('#ece7da') : shade(upC, lum(upC) > 0.3 ? 0.55 : 1.9), footC = padded ? col('#d8d1c0') : col('#0c0c0e'), gum = col('#b07d4b'), line = col(opts.line || (lum(upC) < 0.2 ? '#17171a' : upC));
    var laceC = col(opts.lace || '#f4f1ea'), upPbr = SUEDE;
    // ── suela: goma blanca con línea de foxing, base caramelo y waffle abajo ──
    var l0 = SOLE_Y - 0.0105, l1 = SOLE_Y - 0.0065, ga = yb + 0.006;
    // c: 0 caramelo, 1 blanco, 2 línea
    var rings = [{ y: yb, k: 0.92, c: 0 }, { y: yb + 0.0035, k: 1.0, c: 0 }, { y: ga, k: 1.005, c: 0 }, { y: ga + e, k: 1.005, c: 1 }, { y: l0, k: 1.012, lift: 0.004, c: 1 }, { y: l0 + e, k: 1.012, lift: 0.004, c: 2 }, { y: l1, k: 1.012, lift: 0.006, c: 2 }, { y: l1 + e, k: 1.012, lift: 0.006, c: 1 }, { y: SOLE_Y + 0.004, k: 1.008, lift: 0.01, c: 1 }, { y: SOLE_Y + 0.008, k: 0.95, lift: 0.01, c: 1 }];
    if (platform) { var pm = yb + ts * 0.45; rings.splice(4, 0, { y: pm, k: 1.012, c: 1 }, { y: pm + e, k: 1.012, c: 2 }, { y: pm + 0.003, k: 1.012, c: 2 }, { y: pm + 0.003 + e, k: 1.012, c: 1 }); }
    var pal = [gum, white, line];
    b.add(smooth(loft(rings, HI ? 64 : 34)), { pbr: RUB, c: function (v, c, u) { c.copy(pal[Math.round(u)] || white); } });
    var sh = new T.Shape(), n = HI ? 64 : 36;
    for (i = 0; i <= n; i++) { var a = i / n * TAU, z = 0.04 - 0.15 * Math.cos(a), x = (Math.sin(a) >= 0 ? 1 : -1) * soleHalf(z) * 0.92; if (i === 0) sh.moveTo(x, z); else sh.lineTo(x, z); }
    var bot = new T.ShapeGeometry(sh, 1); bot.rotateX(PI / 2);
    // ShapeGeometry mira a +Z; con rotateX(90°) mira a -Y y el eje y de la forma pasa a +Z
    b.add(bot, { c: '#b07d4b', pbr: RUB, uv: R_WAFFLE, uvFn: function (v) { return [clamp(v.x / 0.11 + 0.5, 0, 1), clamp((v.z + 0.11) / 0.30, 0, 1)]; }, p: [0, yb - 0.0002, 0] });
    // taco rojo
    b.add(rbox(0.036, Math.min(0.02, ts * 0.55), 0.005, 0.0018, 1), { c: RED, pbr: RUB, uv: R_HEEL, p: [0, yb + ts * 0.56, -0.108], r: [0, PI, 0] });

    // ── capellada: secciones a lo largo de la horma; el alto sale del perfil medido en la foto ──
    var zO0 = sp.zo0, zO1 = sp.zo1, rimK = (sp.hi || sp.puffy) ? 1.15 : 0.7;
    var S0 = 0.8, S0P = Math.pow(S0, 0.85), C0 = Math.sqrt(1 - S0 * S0), U0 = Math.asin(S0) / PI, Y0 = SOLE_Y - 0.004, yFloor = SOLE_Y + 0.0108;
    var open = function (z) { return sstep(zO0 - 0.005, zO0 + 0.005, z) * sstep(zO1 + 0.008, zO1 - 0.002, z); };
    var laceZ = function (z) { return slip ? 0 : sstep(zO1 - 0.03, zO1 - 0.006, z) * sstep(0.125, 0.108, z); };
    var Hh = function (z) { return Math.max(0.006, silH(z, sp) - 0.0065 * laceZ(z) - sp.rim * rimK * open(z)); };
    var Hdome = function (z) { var H = Hh(z), mo = open(z); return mo > 0 ? lerp(H, (H + 0.004) / S0P - 0.004, mo) : H; };
    var Ww = function (z) { return Math.max(0.0015, soleHalf(clamp(z, ZH, ZT)) * 0.955); };
    var Aa = function (z) { return lerp(0.5, 0.86, sstep(-0.02, 0.17, z)); };
    var hiTaper = function (h) { return sp.hi ? 1 - 0.1 * sstep(0.08, 0.16, h) : (sp.puffy ? 1.035 : 1); };
    // punto de la superficie: u = alrededor (0 = costado +x abajo, 0.5 = arriba), z a lo largo; en la boca del cuello la parte de arriba baja hacia la plantilla
    var surf = function (u, z, o) {
      var th = PI * u, c = Math.cos(th), s = Math.sin(th), w = Ww(z), mo = open(z), A = Aa(z), Hd = Hdome(z);
      var x = w * (c < 0 ? -1 : 1) * Math.pow(Math.abs(c), A) * (1 - 0.13 * s * s);
      var y = Y0 + (Hd + 0.004) * Math.pow(s, 0.85);
      x *= hiTaper(y - SOLE_Y);
      if (mo > 0 && u > U0 && u < 1 - U0) {
        var p = (0.5 - u) / (0.5 - U0), yr = Y0 + (Hd + 0.004) * S0P, xr = w * Math.pow(C0, A) * (1 - 0.13 * S0 * S0) * hiTaper(yr - SOLE_Y);
        x = lerp(x, xr * p, mo); y = lerp(y, yFloor + (yr - yFloor) * Math.pow(Math.abs(p), 3), mo);
      }
      return o.set(x, y, z);
    };
    // x del costado a una altura h sobre la suela (para la tira lateral y las costuras)
    var sideAt = function (h, z) {
      var Hd = Hdome(z), s = Math.pow(clamp((h + 0.004) / (Hd + 0.004), 0, 0.999), 1 / 0.85), c = Math.sqrt(1 - s * s);
      return Ww(z) * Math.pow(c, Aa(z)) * (1 - 0.13 * s * s) * hiTaper(h);
    };
    var NU = HI ? 48 : 18, NZ = HI ? 72 : 26;
    var up = gridSurf(NU, NZ, function (u, v, o) { surf(u, ZH + ZL * (0.5 - 0.5 * Math.cos(PI * v)), o); }, [0, 1, 0]);
    var black = col('#0c0c0e'), tY = function (z) { return SOLE_Y + silH(z, sp) - 0.0015; };
    var inBowl = function (z, uu) { return open(z) > 0.35 && uu > U0 + 0.012 && uu < 1 - U0 - 0.012; };
    var upCol = function (v, c, uu) {
      var z = v.z, h = v.y - SOLE_Y;
      c.copy(slip ? _c2.set('#8c8b88') : upC);
      if (HI && !slip) { var k = 0.05 * Math.sin(z * 140 + v.x * 90) * Math.sin(v.y * 170) + 0.1 * sstep(0.12, 0.185, z) * sstep(0.03, 0.01, h); c.lerp(_c2.setRGB(0.5, 0.48, 0.45), clamp(k, 0, 0.14)); }
      if (inBowl(z, uu)) c.copy(lining).lerp(footC, sstep(0.3, 0.95, clamp((Hh(z) - h) / 0.045, 0, 1)));   // interior del cuello y plantilla
      c.multiplyScalar(lerp(0.72, 1, sstep(0.0, 0.014, h)));                                                      // oclusión contra la suela
    };
    var inZ = function (z0, z1) { return function (cx, cy, cz) { return cz >= z0 && cz < z1; }; };
    if (slip) {
      // damero en la pala y el talón; panel lateral negro y elásticos
      var ckT = function (v) { return [clamp(v.x / 0.185 + 0.5, 0.02, 0.98), clamp((v.z - 0.022) / 0.185, 0.02, 0.98)]; };
      var ckS = function (v) { return [clamp((v.z + 0.112) / 0.185, 0.02, 0.98), clamp((v.y + 0.06) / 0.185, 0.02, 0.98)]; };
      b.add(subGeo(up, inZ(zO1 + 0.006, 9)), { c: upCol, pbr: upPbr, uv: R_CHECKF, uvFn: ckT });
      b.add(subGeo(up, inZ(-9, zO0 - 0.02)), { c: upCol, pbr: upPbr, uv: R_CHECKF, uvFn: ckS });
      b.add(subGeo(up, inZ(zO0 - 0.02, zO1 + 0.006)), { c: function (v, c, uu) { upCol(v, c, uu); if (!inBowl(v.z, uu)) c.set('#141416').multiplyScalar(lerp(0.72, 1, sstep(0, 0.014, v.y - SOLE_Y))); }, pbr: upPbr });
      up.dispose();
      for (i = 0; i < 2; i++) { sx = i ? -1 : 1; b.add(ell(0.003, 0.016, 0.012, 8, 6), { c: '#232326', pbr: FAB, p: [sx * (sideAt(0.045, zO1 - 0.006) + 0.0006), SOLE_Y + 0.045, zO1 - 0.006], r: [0.5, 0, 0] }); }
    } else {
      var sueFn = function (v) { return [clamp((v.z + 0.12) / 0.32 + v.x * 0.9, 0.02, 0.98), clamp((v.y + 0.07) / 0.2 + v.x * 1.7 + 0.25, 0.02, 0.98)]; };
      b.add(up, HI ? { c: upCol, pbr: upPbr, uv: R_FABRIC, uvFn: sueFn } : { c: upCol, pbr: upPbr });
    }
    // ── borde del cuello acolchado: un rollo que da la vuelta por el talón, con el forro asomando por dentro ──
    var rr = sp.rim, nr = 8, k2, pR = [], pL = [], z2;
    for (k2 = 0; k2 <= nr; k2++) { z2 = lerp(zO1 - 0.002, zO0 + 0.008, k2 / nr); pR.push(surf(U0, z2, new T.Vector3())); pL.push(surf(1 - U0, z2, new T.Vector3())); }
    var zc = zO0 - 0.012, cB = new T.Vector3(0, SOLE_Y + silH(zc, sp) - sp.rim * rimK, zc), aR = pR[nr];
    var bR = new T.Vector3(aR.x * 0.6, lerp(aR.y, cB.y, 0.55), lerp(aR.z, zc, 0.6)), bL = new T.Vector3(-bR.x, bR.y, bR.z);
    var loop = pR.concat([bR, cB, bL], pL.slice().reverse());
    tube(b, loop, rr, { c: slip ? col('#141416') : upC, pbr: upPbr }, HI ? 8 : 5, loop.length * (HI ? 4 : 2), false);
    if (padded && !slip) {
      var loop2 = loop.map(function (p) { return new T.Vector3(p.x * 0.9, p.y - rr * 0.35, p.z + (p.z < zO0 + 0.01 ? 0.004 : 0)); });
      tube(b, loop2, rr * 0.78, { c: lining, pbr: FAB }, HI ? 8 : 5, loop.length * (HI ? 4 : 2), false);
    }
    if (!slip) {
      // ── lengüeta (asoma por delante del cuello) con etiqueta ──
      var tz0 = zO1 - 0.022, tz1 = 0.112, tw = sp.puffy ? 0.03 : 0.025, tpf = sp.puffy ? 0.017 : 0.004;
      b.add(gridSurf(6, 14, function (u, v, o) {
        var z = lerp(tz0, tz1, v), xx = (u - 0.5) * 2 * tw;
        o.set(xx, tY(z) - tpf * xx * xx / (tw * tw) - 4.5 * xx * xx, z);
      }, [0, 1, 0]), { c: shade(upC, 1.3), pbr: upPbr });
      b.add(rbox(0.016, 0.003, 0.012, 0.0012, 1), { c: RED, pbr: FAB, p: [0, tY(tz0 + 0.008) + 0.0006, tz0 + 0.006], r: [0.2, 0, 0] });
      // ── cordones con espesor, cruzados sobre la lengüeta, y ojales ──
      var LZ = sp.hi ? [0.106, 0.088, 0.07, 0.052, 0.036, 0.024, 0.014, 0.005] : (sp.puffy ? [0.104, 0.084, 0.064, 0.044, 0.026] : [0.106, 0.09, 0.074, 0.058, 0.042, 0.027]);
      var lw = sp.puffy ? 0.0066 : 0.0042, hwL = sp.puffy ? 0.031 : 0.027, j, pz = null, py = 0, pey = 0;
      for (j = 0; j < LZ.length; j++) {
        var lz = LZ[j], ly = tY(lz) + lw * 0.3, ey = tY(lz) - 4.5 * hwL * hwL - tpf * 0.8, cross = (j & 1) ? 1 : -1;
        tube(b, [[-hwL, ey, lz - cross * 0.004], [0, ly, lz], [hwL, ey, lz + cross * 0.004]], lw, { c: laceC, pbr: FAB }, HI ? 8 : 5, HI ? 8 : 4, false);
        if (pz != null && (HI || !(j & 1))) {
          tube(b, [[-hwL, ey, lz], [0, (ly + py) / 2 + 0.0035, (lz + pz) / 2], [hwL, pey, pz]], lw * 0.85, { c: laceC, pbr: FAB }, HI ? 6 : 4, HI ? 6 : 3, false);
          if (HI) tube(b, [[hwL, ey, lz], [0, (ly + py) / 2 + 0.005, (lz + pz) / 2], [-hwL, pey, pz]], lw * 0.85, { c: laceC, pbr: FAB }, 6, 6, false);
        }
        for (i = 0; i < 2; i++) { sx = i ? -1 : 1; b.add(tor(0.0042, 0.0015, HI ? 5 : 4, HI ? 10 : 6), { c: '#a6a6aa', pbr: METAL, p: [sx * (hwL + 0.002), ey + 0.001, lz], r: [PI / 2 - 0.35, 0, sx * 0.55] }); }
        pz = lz; py = ly; pey = ey;
      }
      var bz = LZ[LZ.length - 1] - 0.004, by = tY(bz) + lw * 0.5;                                       // moño
      for (i = 0; i < 2; i++) { sx = i ? -1 : 1; tube(b, [[0, by, bz], [sx * 0.018, by + 0.0035, bz + 0.008], [sx * 0.03, by - 0.004, bz + 0.012], [sx * 0.014, by - 0.006, bz + 0.006], [0, by, bz]], lw * 0.8, { c: laceC, pbr: FAB }, 4, 8, false); }
    }
    // ── Sidestripe: banda en relieve que sigue la curva real ──
    if (sp.stripe) {
      var path = sp.path;
      var sr = sp.puffy ? 0.0108 : 0.0068, flat = sp.puffy ? 0.75 : 0.34, ns = HI ? 30 : 14, z0s = path[0], z1s = path[path.length - 2];
      for (i = 0; i < 2; i++) {
        sx = i ? -1 : 1;
        var pts = [], q;
        for (q = 0; q <= 14; q++) { var zz = lerp(z0s, z1s, q / 14), hq = trk(zz, path); pts.push(new T.Vector3(sx * (sideAt(hq, zz) + 0.0012), SOLE_Y + hq, zz)); }
        var tg = tubeGeo(pts, function (t) { return sr * (0.62 + 0.38 * Math.sin(PI * Math.min(1, 0.15 + t * 1.2))) * (1 - 0.6 * sstep(0.8, 1, t)); }, HI ? 10 : 6, ns);
        var pp = tg.attributes.position;
        for (q = 0; q < pp.count; q++) { var xs = sx * (sideAt(pp.getY(q) - SOLE_Y, pp.getZ(q)) + 0.0004); pp.setX(q, xs + (pp.getX(q) - xs) * flat + sx * 0.001); }
        b.add(smooth(tg), { c: acc, pbr: [0.62, 0] });
      }
    }
    // ── costuras y acolchado ──
    var stC = lum(upC) < 0.25 ? col('#b4b4b4') : shade(upC, 0.55), seam = function (fnH, z0, z1, n) {
      for (var si = 0; si < 2; si++) { var s2 = si ? -1 : 1, P2 = [], k; for (k = 0; k <= n; k++) { var z = lerp(z0, z1, k / n), h = fnH(z); P2.push([s2 * (sideAt(h, z) + 0.0007), SOLE_Y + h, z]); } tube(b, P2, HI ? 0.0008 : 0.001, { c: stC, pbr: FAB }, 4, n * 2, false); }
    };
    if (sp.hi) { [0.55, 0.69, 0.82].forEach(function (f) { seam(function (z) { return silH(z, sp) * f; }, -0.098, 0.0, 8); }); }   // acolchado del tobillo
    if (!slip) {
      seam(function (z) { return 0.012 + 0.03 * sstep(0.118, 0.098, z); }, 0.098, 0.119, 5);                 // puntera
      if (HI) { seam(function () { return 0.008; }, -0.1, 0.17, 12); seam(function (z) { return Hh(z) * 0.8 - 0.004; }, 0.03, 0.105, 8); seam(function (z) { return 0.012 + (z + 0.1) * 0.9; }, -0.1, -0.062, 5); }
    }
    if (sp.puffy) b.add(tor(0.011, 0.003, 5, 10, PI), { c: upC, pbr: FAB, p: [0, SOLE_Y + silH(-0.101, sp) + 0.003, -0.104], r: [0, PI / 2, 0] });   // tirador del talón
    var grp = new T.Group(); grp.name = 'shoe-' + model;
    var msh = b.mesh('shoeMesh'); if (HI) msh.material = materialHi();
    grp.add(msh);
    return grp;
  }
  function buildShoe(model, platform, opts) { var g = buildShoeRaw(model, platform, opts); g.scale.setScalar(1.12); return g; }
  // API pública para el mundo (carteles 3D): suela en y=0, ~0.3 m de largo a escala 1
  function buildShoePublic(model, o) {
    o = o || {};
    var key = shoeModel(model || 'old-skool');
    var raw = buildShoeRaw(key, !!o.platform, o);
    var sp = SHOE_SPEC[key];
    var out = new T.Group(); out.name = 'shoe-' + key;
    raw.position.y = 0.051 + sp.ts + (o.platform ? 0.03 : 0);
    out.add(raw);
    out.scale.setScalar(o.scale || 1);
    return out;
  }

  /* ───────────────────────── cuerpo articulado ───────────────────────── */
  function dims(ch, isB) {
    var f = ch.gender === 'female', k = ch.build || 1;
    return f ? { leg: 0.41, armU: 0.256, armF: 0.238, hipX: 0.1, hipY: -0.05, shX: 0.146, shY: 0.336, neckY: 0.428, neck: 0.041, hand: 0.98, fem: true }
      : { leg: 0.445, armU: 0.29, armF: 0.268, hipX: 0.093, hipY: -0.05, shX: 0.178 * (0.5 + 0.5 * k), shY: 0.378, neckY: 0.47, neck: 0.059 * k, hand: 1.14, fem: false };
  }
  // miembro a lo largo de +Y (0 = articulación de arriba, len = la de abajo). pts: [[t, r], ...]
  function limb(len, pts, radial, fn, capEnd, cap0) {
    cap0 = cap0 == null ? 1 : cap0;
    var r0 = pts[0][1], r1 = pts[pts.length - 1][1], p = [[-r0 * cap0, 0], [-r0 * 0.72 * cap0, r0 * 0.7]], i;
    for (i = 0; i < pts.length; i++) p.push([pts[i][0] * len, pts[i][1]]);
    if (capEnd !== false) p.push([len + r1 * 0.72, r1 * 0.7], [len + r1, 0]);
    var g = lathe(p, radial || 16, 6 + pts.length * 2);
    return fn ? sculpt(g, function (v) { fn(v, v.y / len, Math.atan2(v.x, v.z)); }) : g;
  }
  function folds(v, t, a, amp, mask, freq) { var k = 1 + amp * mask * Math.sin(t * (freq || 34) + 2.2 * Math.sin(a * 2 + 1.3)); v.x *= k; v.z *= k; }

  var COT = [0.97, 0], DEN = [0.9, 0];                           // algodón y denim: mates, sin brillo de plástico
  function foldS(t, a, freq) { return Math.sin(t * freq + 2.2 * Math.sin(a * 2 + 1.3)); }       // mismo patrón que folds(): sirve para hornear luz en los pliegues
  function profR(pf, y) { var j, a, b2; for (j = 0; j < pf.length - 1; j++) { a = pf[j]; b2 = pf[j + 1]; if (b2.y > a.y && a.y <= y && b2.y >= y) return a.x + (b2.x - a.x) * (y - a.y) / (b2.y - a.y); } return y < pf[0].y ? pf[0].x : pf[pf.length - 1].x; }
  // borde del pantalón alrededor del tobillo, calculado sobre la zapatilla real: atrás apoya sobre el cuello y al frente queda por encima de los cordones
  function hemModel(ft, R, contain, slim) {
    var pts = [], N = 32, k, j, v = new T.Vector3(), hy = [];
    ft.updateMatrixWorld(true);
    ft.traverse(function (m) { if (m.isMesh && m.geometry.attributes.position) { var p = m.geometry.attributes.position, q; for (q = 0; q < p.count; q++) { v.fromBufferAttribute(p, q).applyMatrix4(m.matrixWorld); if (v.y > -0.05) pts.push(v.x, v.y, v.z); } } });
    var zb = 0; for (j = 0; j < pts.length; j += 3) if (pts[j + 1] > -0.015 && -pts[j + 2] > zb) zb = -pts[j + 2];
    var Rz = R, ez = 0, cz = 0; if (contain) { var zf = 0.052, zbk = zb + 0.015; Rz = (zf + zbk) / 2; cz = (zf - zbk) / 2; ez = Rz / R - 1; }      // el aro del ruedo se corre hacia atrás: abarca el talón y no avanza sobre los cordones
    for (k = 0; k < N; k++) {
      var ph = k / N * TAU, best = -0.03, cph = Math.cos(ph), fw = sstep(0.25, 0.9, cph);
      for (j = 0; j < pts.length; j += 3) {
        var ex = pts[j] / R, e2 = (pts[j + 2] - cz) / Rz; if (ex * ex + e2 * e2 > 1.1) continue;
        var d = Math.abs(angDiff(ph, Math.atan2(ex, e2))); if (d > 0.7) continue;
        var h = pts[j + 1] - 0.025 * d / 0.35; if (h > best) best = h;
      }
      hy.push(best + (slim ? lerp(0.012, 0.02, fw) : -0.012 + 0.012 * sstep(-0.7, 0.0, cph) + 0.016 * fw));
    }
    for (j = 0; j < 2; j++) hy = hy.map(function (y, i) { return (hy[(i + N - 1) % N] + 2 * y + hy[(i + 1) % N]) / 4; });
    return { N: N, cz: cz, ez: ez, he: hy, at: function (a) { var u = (((a % TAU) + TAU) % TAU) / TAU * this.N, i = Math.floor(u) % this.N, f = u - Math.floor(u); return this.he[i] * (1 - f) + this.he[(i + 1) % this.N] * f; } };
  }
  /* ───────────────────────── prendas con piel (skinning por GPU) ─────────────────────────
     La remera (torso + mangas) y el pantalón (cadera + muslos) son mallas únicas con vértices compartidos en la sisa y en la ingle.
     Cada vértice lleva un nivel de rotación de su articulación: los giros se interpolan como cuaterniones (no pierden volumen). */
  function curveY(tab) {          // interpolación cúbica monótona de [[y, valor], ...]
    var n = tab.length, d = [], m = [], i;
    for (i = 0; i < n - 1; i++) d.push((tab[i + 1][1] - tab[i][1]) / (tab[i + 1][0] - tab[i][0]));
    for (i = 0; i < n; i++) m.push(i === 0 ? d[0] : (i === n - 1 ? d[n - 2] : (d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]))));
    return function (y) {
      if (y <= tab[0][0]) return tab[0][1]; if (y >= tab[n - 1][0]) return tab[n - 1][1];
      var j = 0; while (y > tab[j + 1][0]) j++;
      var h = tab[j + 1][0] - tab[j][0], t = (y - tab[j][0]) / h, t2 = t * t, t3 = t2 * t;
      return (2 * t3 - 3 * t2 + 1) * tab[j][1] + (t3 - 2 * t2 + t) * h * m[j] + (3 * t2 - 2 * t3) * tab[j + 1][1] + (t3 - t2) * h * m[j + 1];
    };
  }
  function spow(v, e) { return v < 0 ? -Math.pow(-v, e) : Math.pow(v, e); }
  var LVL = 9;
  // matrices 3×4 de los niveles 0..LVL-1: giro slerp(identidad, q, f) alrededor de J más un corrimiento (clavícula)
  function levelMats(out, q, J, tx, ty, tz) {
    var sg = q.w < 0 ? -1 : 1, h = Math.acos(Math.min(1, q.w * sg)), s = Math.sin(h), l, f, k, o = 0;
    for (l = 0; l < LVL; l++, o += 12) {
      f = l / (LVL - 1); k = s > 1e-5 ? sg * Math.sin(h * f) / s : 0;
      var x = q.x * k, y = q.y * k, z = q.z * k, c = Math.cos(h * f), g = Math.min(1, f * 2);
      var a = 1 - 2 * (y * y + z * z), b = 2 * (x * y - c * z), d = 2 * (x * z + c * y), e = 2 * (x * y + c * z), i = 1 - 2 * (x * x + z * z), j = 2 * (y * z - c * x), m = 2 * (x * z - c * y), n = 2 * (y * z + c * x), p = 1 - 2 * (x * x + y * y);
      out[o] = a; out[o + 1] = b; out[o + 2] = d; out[o + 3] = J.x + tx * g - (a * J.x + b * J.y + d * J.z);
      out[o + 4] = e; out[o + 5] = i; out[o + 6] = j; out[o + 7] = J.y + ty * g - (e * J.x + i * J.y + j * J.z);
      out[o + 8] = m; out[o + 9] = n; out[o + 10] = p; out[o + 11] = J.z + tz * g - (m * J.x + n * J.y + p * J.z);
    }
  }
  // malla con piel sin objetos Bone: las matrices de los niveles se escriben directo en la textura de huesos (hueso 0 = identidad)
  var MATSK = null, I4 = new T.Matrix4();
  function skinMesh(geo, nB, name) {
    if (!MATSK) { var m0 = material(); MATSK = m0.clone(); MATSK.onBeforeCompile = m0.onBeforeCompile; MATSK.customProgramCacheKey = function () { return 'vs-rider-v2-sk'; }; }
    var n = geo.attributes.position.count, bones = [], i; for (i = 0; i < nB; i++) bones.push(I4);
    geo.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(n * 4), 4)); geo.setAttribute('skinWeight', new T.BufferAttribute(new Float32Array(n * 4), 4));
    var sk = new T.Skeleton([], []); sk.boneMatrices = new Float32Array(nB * 16); for (i = 0; i < nB * 16; i += 5) if (i % 16 === 0) sk.boneMatrices[i] = 1;
    sk.bones = bones; for (i = 0; i < nB; i++) I4.toArray(sk.boneMatrices, i * 16);
    sk.computeBoneTexture();          // de entrada: al crearla three reemplaza el arreglo de matrices
    sk.update = function () { if (this.boneTexture) this.boneTexture.needsUpdate = true; };
    var m = new T.SkinnedMesh(geo, MATSK); m.bindMode = 'detached'; m.bind(sk, I4); m.boundingSphere = new T.Sphere(new T.Vector3(), 1.6); m.boundingBox = new T.Box3(new T.Vector3(-0.6, -0.6, -0.5), new T.Vector3(0.6, 0.6, 0.5)); m.computeBoundingSphere = m.computeBoundingBox = function () {}; m.name = name; m.castShadow = true; m.frustumCulled = false; m.userData.sk = sk; return m;
  }
  function putBones(B, at, M) {          // niveles 3×4 -> columnas 4×4
    var l, o, q; for (l = 0; l < LVL; l++) { o = l * 12; q = (at + l) * 16; B[q] = M[o]; B[q + 4] = M[o + 1]; B[q + 8] = M[o + 2]; B[q + 12] = M[o + 3]; B[q + 1] = M[o + 4]; B[q + 5] = M[o + 5]; B[q + 9] = M[o + 6]; B[q + 13] = M[o + 7]; B[q + 2] = M[o + 8]; B[q + 6] = M[o + 9]; B[q + 10] = M[o + 10]; B[q + 14] = M[o + 11]; }
  }
  function chainLevels(out, M, E) {          // out = M(último nivel) · E(nivel)
    var l, r, c, a = (LVL - 1) * 12; for (l = 0; l < LVL; l++) for (r = 0; r < 3; r++) for (c = 0; c < 4; c++) out[l * 12 + r * 4 + c] = M[a + r * 4] * E[l * 12 + c] + M[a + r * 4 + 1] * E[l * 12 + 4 + c] + M[a + r * 4 + 2] * E[l * 12 + 8 + c] + (c === 3 ? M[a + r * 4 + 3] : 0);
  }
  function setW(mesh, k, slot, at, w, k1) {          // peso continuo: interpola entre dos niveles vecinos
    var f = clamp(w, 0, 1) * (LVL - 1), l = Math.min(LVL - 2, Math.floor(f)), si = mesh.geometry.attributes.skinIndex.array, sw = mesh.geometry.attributes.skinWeight.array, o = k * 4 + slot * 2;
    si[o] = at + l; si[o + 1] = at + l + 1; sw[o] = (1 - f + l) * k1; sw[o + 1] = (f - l) * k1;
  }
  function Surf() { this.P = []; this.U = []; this.I = []; this.n = 0; }
  Surf.prototype.v = function (x, y, z, u, v) { this.P.push(x, y, z); this.U.push(u, v); return this.n++; };
  Surf.prototype.q = function (a, b, c, d, flip) { if (flip) this.I.push(a, c, b, b, c, d); else this.I.push(a, b, c, b, d, c); };      // a b / c d
  Surf.prototype.relax = function (list, it, lam) {
    var nb = {}, i, k, s = {}, I = this.I, P = this.P; list.forEach(function (i) { s[i] = 1; nb[i] = []; });
    for (k = 0; k < I.length; k += 3) for (i = 0; i < 3; i++) { var a = I[k + i], b = I[k + (i + 1) % 3]; if (s[a] && nb[a].indexOf(b) < 0) nb[a].push(b); if (s[b] && nb[b].indexOf(a) < 0) nb[b].push(a); }
    while (it--) {
      var Q = P.slice();
      list.forEach(function (i) { var m = nb[i], c; for (c = 0; c < 3; c++) { var t = 0; m.forEach(function (j) { t += Q[j * 3 + c]; }); P[i * 3 + c] = lerp(Q[i * 3 + c], t / m.length, lam); } });
    }
  };
  // vuelca la malla en un Builder vacío: la prenda queda primero (vértices 0..n-1, normales recalculadas en vivo)
  Surf.prototype.into = function (b, pbr, uvr, color) {
    var i, c = new T.Color(); for (i = 0; i < this.n; i++) {
      var x = this.P[i * 3], y = this.P[i * 3 + 1], z = this.P[i * 3 + 2], sk = color(x, y, z, i, c), p = sk || pbr;
      b.P.push(x, y, z); b.N.push(0, 1, 0); b.C.push(c.r, c.g, c.b); b.B.push(p[0], p[1]);
      b.U.push(uvr[0] + (uvr[2] - uvr[0]) * (0.02 + 0.82 * clamp(this.U[i * 2], 0, 1)), uvr[1] + (uvr[3] - uvr[1]) * clamp(this.U[i * 2 + 1], 0.02, 0.98));
    }
    for (i = 0; i < this.I.length; i++) b.I.push(this.I[i]);
    b.n = this.n;
  };
  // normales suaves de los primeros nv vértices / ni índices; twin = pares [copia, original] (cortes de color)
  function liveNormals(p, n, ix, nv, ni, twin) {
    var k, a, b, c, m = nv * 3, x, y, z; for (k = 0; k < m; k++) n[k] = 0;
    for (k = 0; k < ni; k += 3) {
      a = ix[k] * 3; b = ix[k + 1] * 3; c = ix[k + 2] * 3;
      var ax = p[a], ay = p[a + 1], az = p[a + 2], ux = p[b] - ax, uy = p[b + 1] - ay, uz = p[b + 2] - az, vx = p[c] - ax, vy = p[c + 1] - ay, vz = p[c + 2] - az;
      x = uy * vz - uz * vy; y = uz * vx - ux * vz; z = ux * vy - uy * vx;
      n[a] += x; n[a + 1] += y; n[a + 2] += z; n[b] += x; n[b + 1] += y; n[b + 2] += z; n[c] += x; n[c + 1] += y; n[c + 2] += z;
    }
    for (k = 0; k < twin.length; k += 2) { a = twin[k] * 3; b = twin[k + 1] * 3; n[a] = n[b] = n[a] + n[b]; n[a + 1] = n[b + 1] = n[a + 1] + n[b + 1]; n[a + 2] = n[b + 2] = n[a + 2] + n[b + 2]; }
    for (k = 0; k < m; k += 3) { x = n[k]; y = n[k + 1]; z = n[k + 2]; var l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); n[k] = x * l; n[k + 1] = y * l; n[k + 2] = z * l; }
  }
  var BIND = 0.8;          // apertura del brazo en reposo respecto de la vertical: a mitad de camino entre colgado y en cruz

  /* remera / buzo: grilla del torso con la sisa abierta y la manga cosida a los mismos vértices */
  function buildTop(D, o) {
    var s = D.shY, q = D.neckY - s, hem = o.hem, N = 32, HC = 3, HR = 3, i, j, k, sd, r;
    var nW = o.neckW, cut = function (t) { return [[hem, t[0][1]]].concat(t.filter(function (p, k) { return k > 0 && p[0] > hem + 0.035; })); };
    var fW = curveY(cut([[hem, o.hip], [0.17 * s, lerp(o.hip, o.waist, 0.6)], [0.36 * s, o.waist], [0.6 * s, lerp(o.waist, o.chest, 0.74)], [0.79 * s, o.chest], [0.93 * s, lerp(o.chest, o.sh, 0.35)], [s + 0.12 * q, o.sh], [s + 0.42 * q, o.sh * 0.9], [s + 0.66 * q, lerp(nW, o.sh * 0.9, 0.5)], [s + 0.85 * q, nW * 1.16], [s + q, nW]]));
    var dp = o.depth, fF = curveY(cut([[hem, dp * 0.95], [0.17 * s, dp * 0.9], [0.36 * s, dp * 0.87], [0.6 * s, dp * 0.98], [0.75 * s, dp * 1.06], [0.9 * s, dp * 0.94], [s + 0.1 * q, dp * 0.79], [s + 0.45 * q, dp * 0.66], [s + 0.75 * q, nW], [s + q, nW * 0.93]]));
    var fB = curveY(cut([[hem, dp], [0.17 * s, dp * 0.9], [0.36 * s, dp * 0.83], [0.6 * s, dp * 0.94], [0.82 * s, dp * 1.01], [0.98 * s, dp * 0.93], [s + 0.35 * q, dp * 0.78], [s + 0.7 * q, nW * 1.1], [s + q, nW * 0.95]]));
    var fold = function (phi, y) {          // caída de la tela: pliegues hacia el ruedo y tirones suaves desde la axila
      var m = sstep(0.62 * s, hem + 0.02, y), ax = gauss((y - 0.66 * s) * (y - 0.66 * s) / 0.004), sp = Math.abs(Math.sin(phi));
      return o.fold * (0.8 * Math.sin(phi * 5 + y * 24) * m * (0.5 + 0.5 * sp) + 0.5 * Math.sin(phi * 9 - y * 31 + 1.1) * m * m + 0.55 * ax * sp * sp * Math.sin(y * 95 + Math.cos(phi) * 5));
    };
    var Sf = function (phi, y, off, out) {
      var e = lerp(0.8, 0.94, sstep(s - 0.02, D.neckY, y)), sn = Math.sin(phi), cs = Math.cos(phi), f = fold(phi, y) + (off || 0);
      var x = spow(sn, e) * (fW(y) + f), z = spow(cs, e) * ((cs > 0 ? fF(y) : fB(y)) + f);
      if (D.fem && cs > 0) z += o.bust * gauss((y - 0.75 * s) * (y - 0.75 * s) / 0.0022) * cs * cs;
      return out.set(x, y, z - 0.01 * sstep(0.75 * s, D.neckY, y));
    };
    var G = new Surf(), tv = new T.Vector3(), ts = new T.Vector3(), yb = o.armB, yt = o.armT, yc = (yb + yt) / 2, hh = (yt - yb) / 2;
    var rows = [[hem + 0.1, -0.013], [hem + 0.005, -0.007], [hem - 0.001, -0.002], [hem + 0.006, 0]];          // dobladillo: adentro, canto, afuera
    if (o.rib) rows.push([hem + 0.03, -0.001], [hem + 0.048, 0.007]); else rows.push([hem + 0.02, 0]);
    var y0 = rows[rows.length - 1][0], nb = Math.max(3, Math.round((yb - y0) / 0.036));
    for (i = 1; i < nb; i++) rows.push([lerp(y0, yb, i / nb), 0]);
    var r0 = rows.length; for (i = 0; i <= 2 * HR; i++) rows.push([lerp(yb, yt, i / (2 * HR)), 0]);
    var r1 = rows.length - 1; [0.3, 0.55, 0.8, 1].forEach(function (f) { rows.push([lerp(yt, D.neckY, f), 0]); });
    var dPhi = TAU / N, dA = HC * dPhi, g = [], soft = [];
    for (r = 0; r < rows.length; r++) {
      g.push([]);
      for (i = 0; i < N; i++) {
        var phi = i * dPhi, y = rows[r][0];
        if (r > r0 && r < r1 && (Math.abs(i - N / 4) < HC || Math.abs(i - 3 * N / 4) < HC)) { g[r].push(-1); continue; }
        var ph0 = phi < PI ? PI / 2 : 3 * PI / 2, a = (phi - ph0) / dA, bb = (y - yc) / hh, m = Math.max(Math.abs(a), Math.abs(bb));
        if (m >= 0.999 && m < 2.2) {          // la sisa es ovalada: se redondea la grilla alrededor
          var a1 = a / m, b1 = bb / m, e2 = 1 - sstep(1, 2.2, m);
          phi = ph0 + dA * lerp(a, a1 * Math.sqrt(1 - b1 * b1 / 2) * 1.14 * m, e2); y = yc + hh * lerp(bb, b1 * Math.sqrt(1 - a1 * a1 / 2) * m, e2);
        }
        Sf(phi, y, rows[r][1], tv);
        if (o.rib && r >= 2 && r <= 4) { var rk = 1 + 0.006 * (i & 1 ? 1 : -1); tv.x *= rk; tv.z *= rk; }
        g[r].push(G.v(tv.x, tv.y, tv.z, Math.abs(phi - PI) / PI, (y - hem) / (D.neckY - hem)));
        if (m < 1.75) soft.push(G.n - 1);
      }
    }
    var hole = function (i) { return (i >= N / 4 - HC && i < N / 4 + HC) || (i >= 3 * N / 4 - HC && i < 3 * N / 4 + HC); };
    for (r = 0; r < rows.length - 1; r++) for (i = 0; i < N; i++) { if (r >= r0 && r < r1 && hole(i)) continue; var i2 = (i + 1) % N; G.q(g[r][i], g[r][i2], g[r + 1][i], g[r + 1][i2]); }
    var nTor = G.n, loops = [[], []], th = [], sA = [], sB = [];
    for (i = 0; i <= HC; i++) { sA.push(i); sB.push(HR); }
    for (i = HR - 1; i >= -HR; i--) { sA.push(HC); sB.push(i); }
    for (i = HC - 1; i >= -HC; i--) { sA.push(i); sB.push(-HR); }
    for (i = -HR + 1; i <= HR; i++) { sA.push(-HC); sB.push(i); }
    for (i = -HC + 1; i < 0; i++) { sA.push(i); sB.push(HR); }
    var M = sA.length, twin = [], meta = {}, dir = [], J = [], up = [];
    for (j = 0; j < M; j++) th.push(Math.atan2(sA[j] / HC, sB[j] / HR));
    for (sd = 0; sd < 2; sd++) {
      var sx = sd ? -1 : 1; J.push(new T.Vector3(sx * D.shX, D.shY, 0)); dir.push(new T.Vector3(sx * Math.sin(BIND), -Math.cos(BIND), 0)); up.push(new T.Vector3(sx * Math.cos(BIND), Math.sin(BIND), 0));
      for (j = 0; j < M; j++) loops[sd].push(g[r0 + HR + sB[j]][sd ? 3 * N / 4 - sA[j] : N / 4 + sA[j]]);
    }
    var w0 = th.map(function (t) { return 0.4 + 0.1 * Math.cos(t); }), St = o.st, d1 = St[0][0], nl = 5;
    var ring = function (sd, dd, rr, t, out, sag) {
      var cs = Math.cos(t), sn = Math.sin(t), f = 1 + o.slFold * Math.sin(t * 3 + dd * 40 + sd) * sstep(0.05, 0.14, dd), low = cs < 0 ? -cs : 0;
      out.copy(J[sd]).addScaledVector(dir[sd], dd).addScaledVector(up[sd], rr * f * cs - (sag || 0) * low * low); out.z -= rr * f * sn; return out;
    };
    var p0 = new T.Vector3(), p3 = new T.Vector3(), t0 = new T.Vector3(), pt = new T.Vector3(), cur, j2, id;
    for (sd = 0; sd < 2; sd++) {
      var prev = loops[sd].slice(), sx3 = sd ? -1 : 1;
      if (o.skinSl) prev = prev.map(function (a) { var c = G.v(G.P[a * 3], G.P[a * 3 + 1], G.P[a * 3 + 2], 0.5, 0.5); twin.push(c, a); return c; });
      for (k = 1; k <= nl; k++) {
        cur = [];
        for (j = 0; j < M; j++) {
          var e1 = k / nl, u = 1 - e1, c2 = Math.cos(th[j]), a0 = loops[sd][j] * 3, len;
          p0.set(G.P[a0], G.P[a0 + 1], G.P[a0 + 2]); ring(sd, d1, St[0][1], th[j], p3, St[0][2]); len = p0.distanceTo(p3);
          t0.set(sx3 * lerp(0.6, 0.95, 0.5 + 0.5 * c2), lerp(-0.1, -0.26, 0.5 + 0.5 * c2), -0.12 * Math.sin(th[j])).normalize().multiplyScalar(len * 0.46).add(p0);
          ts.copy(p3).addScaledVector(dir[sd], -len * 0.4);
          pt.set(0, 0, 0).addScaledVector(p0, u * u * u).addScaledVector(t0, 3 * u * u * e1).addScaledVector(ts, 3 * u * e1 * e1).addScaledVector(p3, e1 * e1 * e1);
          ts.copy(pt).sub(J[sd]); var ad = ts.dot(dir[sd]); ts.addScaledVector(dir[sd], -ad); var rl = ts.length(), rm = o.delt * sstep(-0.06, 0.02, ad);
          if (c2 > -0.3 && rl < rm) pt.addScaledVector(ts, rm / rl - 1);          // el deltoides nunca queda más chico que el brazo
          id = G.v(pt.x, pt.y, pt.z, Math.abs(th[j]) / PI, 0.15 + 0.12 * k); cur.push(id); meta[id] = [sd, j, e1, ad];
          if (k < nl) soft.push(id);
        }
        for (j = 0; j < M; j++) { j2 = (j + 1) % M; G.q(prev[j], cur[j], prev[j2], cur[j2], sd === 1); }
        prev = cur;
      }
      for (k = 1; k < St.length; k++) {
        cur = [];
        for (j = 0; j < M; j++) { ring(sd, St[k][0], St[k][1], th[j], pt, St[k][2]); id = G.v(pt.x, pt.y, pt.z, Math.abs(th[j]) / PI, clamp(0.75 + (St[k][0] - d1) * 0.6, 0, 1)); cur.push(id); meta[id] = [sd, j, 2, St[k][0], k]; }
        for (j = 0; j < M; j++) { j2 = (j + 1) % M; G.q(prev[j], cur[j], prev[j2], cur[j2], sd === 1); }
        prev = cur;
      }
    }
    G.relax(soft, 3, 0.45);
    for (k = 0; k < twin.length; k += 2) for (i = 0; i < 3; i++) G.P[twin[k] * 3 + i] = G.P[twin[k + 1] * 3 + i];
    var lp = loops.map(function (L) { return L.map(function (a) { return [G.P[a * 3], G.P[a * 3 + 1], G.P[a * 3 + 2]]; }); });
    // peso del hombro para un punto del torso: cae con la distancia a la sisa, ancho y suave
    var wTor = function (x, y, z) {
      var P = lp[x >= 0 ? 0 : 1], b = 9, bj = 0, j, d;
      for (j = 0; j < M; j++) { d = (P[j][0] - x) * (P[j][0] - x) + (P[j][1] - y) * (P[j][1] - y) + (P[j][2] - z) * (P[j][2] - z); if (d < b) { b = d; bj = j; } }
      d = 1 - Math.sqrt(b) / 0.115; return d > 0 ? w0[bj] * d * d * sstep(0.015, 0.07, Math.abs(x)) : 0;
    };
    var arcTab = function (y, c0, sg) { var t = [0], i, a = new T.Vector3(), b = new T.Vector3(); Sf(c0, y, 0, a); for (i = 1; i <= 40; i++) { Sf(c0 + sg * i / 40 * PI, y, 0, b); t.push(t[i - 1] + a.distanceTo(b)); a.copy(b); } return t; };
    var print = function (b, rc, cy, h, back, xo, nx, ny, off, opt, w) {       // estampa medida por largo de arco: sin estirar
      w = w || h * ((rc[2] - rc[0]) * AW) / ((rc[3] - rc[1]) * AH);
      var tabs = [], c0 = back ? PI : 0;
      b.add(gridSurf(nx, ny, function (u, v, out) {
        var iy = Math.round(v * ny), yy = cy + h * (v - 0.5), T2 = tabs[iy] || (tabs[iy] = [arcTab(yy, c0, 1), arcTab(yy, c0, -1)]);
        var s2 = xo + (u - 0.5) * w, tb = T2[s2 >= 0 ? 0 : 1], i = 0, ab = Math.abs(s2); while (i < 39 && tb[i + 1] < ab) i++;
        var f = (i + (ab - tb[i]) / (tb[i + 1] - tb[i])) / 40 * PI;
        Sf(c0 + (s2 >= 0 ? f : -f), yy, off, out);
      }, [0, 0, back ? -1 : 1]), Object.assign({ pbr: FAB, uv: rc }, opt));
    };
    return { G: G, S: Sf, print: print, wTor: wTor, w0: w0, meta: meta, twin: twin, nTor: nTor, J: J, dir: dir, d1: d1, th: function (j) { return th[j]; } };
  }

  /* pantalón: anillo de la cadera que se abre en dos piernas con la costura de la entrepierna compartida */
  function buildPants(D, o) {
    var G = new Surf(), N = 24, H2 = N / 2, MC = 4, i, j, k, sd, v = new T.Vector3(), L = D.leg, rows = o.rows, g = [], r, yE = rows[rows.length - 1], legs = [[], []];
    for (r = 0; r < rows.length; r++) { g.push([]); for (i = 0; i < N; i++) { var phi = i / N * TAU; o.S(phi, rows[r], v); g[r].push(G.v(v.x, v.y, v.z, Math.abs(phi - PI) / PI, 0.95 - 0.25 * r / rows.length)); } }
    for (r = 0; r < rows.length - 1; r++) for (i = 0; i < N; i++) { var i2 = (i + 1) % N; G.q(g[r + 1][i], g[r + 1][i2], g[r][i], g[r][i2]); }
    var top = G.v(0, rows[0] + 0.004, 0, 0.5, 0.95); for (i = 0; i < N; i++) G.I.push(g[0][i], g[0][(i + 1) % N], top);
    // costura de la entrepierna (de adelante hacia atrás)
    var zf = G.P[g[rows.length - 1][0] * 3 + 2], zb = G.P[g[rows.length - 1][H2] * 3 + 2], cro = [];
    for (k = 1; k <= MC; k++) { var ps = k / (MC + 1) * PI; cro.push(G.v(0, yE - 0.056 * Math.sin(ps), lerp(zf, zb, 0.5 - 0.5 * Math.cos(ps)), 0.5, 0.6)); }
    var M = H2 + 1 + MC, meta = {}, soft = [], cap = [];
    for (i = 0; i < N; i++) soft.push(g[rows.length - 1][i], g[rows.length - 2][i]);
    cro.forEach(function (c) { soft.push(c); });
    for (sd = 0; sd < 2; sd++) {
      var sx = sd ? -1 : 1, loop = [], al = [];
      for (j = 0; j <= H2; j++) { loop.push(g[rows.length - 1][sd ? (N - j) % N : j]); al.push(-0.85 + (PI + 1.7) * j / H2); }          // ángulo: 0 adelante, 90° afuera, 180° atrás
      for (k = MC - 1; k >= 0; k--) { loop.push(cro[k]); al.push(PI + 0.85 + (PI - 1.7) * (MC - k) / (MC + 1)); }
      var ringAt = function (t, a, out, kr) { var rr = o.r(t) * (kr || 1), lx = Math.sin(a), lz = Math.cos(a); out.set(lx * rr, t * L, lz * rr); o.local(out, t, a * 1); out.set(sx * (D.hipX + out.x), D.hipY - out.y, out.z); if (sx * out.x < 0.002 && t < 0.6) out.x = sx * 0.002; return out; };
      var prev = loop, cur, p0 = new T.Vector3(), p3 = new T.Vector3(), t0 = new T.Vector3(), t1 = o.ts[0][0], nl = 4;
      for (k = 1; k <= nl; k++) {
        cur = [];
        for (j = 0; j < M; j++) {
          var a0 = loop[j] * 3, e = k / nl, u = 1 - e, len, cj = j > H2;
          p0.set(G.P[a0], G.P[a0 + 1], G.P[a0 + 2]); ringAt(t1, al[j], p3); len = p0.distanceTo(p3);
          t0.copy(p0); t0.y -= len * (cj ? 0.2 : 0.36); t0.x += sx * (cj ? len * 0.2 : 0);
          v.set(0, 0, 0).addScaledVector(p0, u * u * u).addScaledVector(t0, 3 * u * u * e).addScaledVector(p3, e * e * e); p3.y += len * 0.36; v.addScaledVector(p3, 3 * u * e * e);
          var id = G.v(v.x, v.y, v.z, Math.abs(((al[j] + PI) % TAU) - PI) / PI, 0.7 - 0.06 * k); cur.push(id); meta[id] = sd; if (k < nl) soft.push(id);
        }
        for (j = 0; j < M; j++) { var j2 = (j + 1) % M; G.q(cur[j], cur[j2], prev[j], prev[j2], sd === 1); }
        prev = cur;
      }
      for (k = 1; k < o.ts.length; k++) {
        cur = [];
        for (j = 0; j < M; j++) { ringAt(o.ts[k][0], al[j], v, o.ts[k][1]); var id2 = G.v(v.x, v.y, v.z, Math.abs(((al[j] + PI) % TAU) - PI) / PI, clamp(0.62 - 0.3 * o.ts[k][0], 0, 1)); cur.push(id2); meta[id2] = sd; }
        for (j = 0; j < M; j++) { j2 = (j + 1) % M; G.q(cur[j], cur[j2], prev[j], prev[j2], sd === 1); }
        prev = cur;
      }
    }
    G.relax(soft, 2, 0.4);
    return { G: G, meta: meta };
  }
  function pantW(x, y) { var ax = Math.abs(x); return sstep(0.06, -0.19, y) * lerp(lerp(0.3, 1, sstep(-0.12, -0.24, y)), 1, sstep(0, 0.085, ax)); }
  // deformador del pantalón: cada pierna gira con su hueso; en la entrepierna se promedian las dos
  function pantsSkin(mesh, D, nG, nI, meta, kn) {
    var pa = mesh.geometry.attributes.position, n = pa.count, k, L = D.leg, KJ = [new T.Vector3(D.hipX, D.hipY - L, 0), new T.Vector3(-D.hipX, D.hipY - L, 0)], Js = [new T.Vector3(D.hipX, D.hipY, 0), new T.Vector3(-D.hipX, D.hipY, 0)];
    for (k = 0; k < n; k++) {          // huesos: 1 + pierna·2·LVL (muslo, rodilla)
      var x = pa.getX(k), y = pa.getY(k), lg = k < nG ? meta[k] : null, s = lg != null ? lg : (x >= 0 ? 0 : 1), w = pantW(x, y), b = lerp(0.5 + 0.5 * sstep(0, 0.045, Math.abs(x)), 1, lg != null ? sstep(-0.125, -0.19, y) : 0);
      if (kn && D.hipY - L - y > -0.085) setW(mesh, k, 0, 1 + s * 2 * LVL + LVL, sstep(-0.085, 0.085, D.hipY - L - y), 1);
      else { setW(mesh, k, 0, 1 + s * 2 * LVL, w, b); if (b < 0.999) setW(mesh, k, 1, 1 + (1 - s) * 2 * LVL, w, 1 - b); }
    }
    var M = new Float32Array(LVL * 12), K = new Float32Array(LVL * 12), C = new Float32Array(LVL * 12), qb = new T.Quaternion(0, 0, 1, 0), q = new T.Quaternion(), q2 = new T.Quaternion(), B = mesh.userData.sk.boneMatrices;
    return function (th, sh) {
      for (var s = 0; s < 2; s++) {
        q.copy(th[s].quaternion).multiply(qb); levelMats(M, q, Js[s], 0, 0, 0); putBones(B, 1 + s * 2 * LVL, M);
        if (kn) { q2.copy(sh[s].quaternion).multiply(qb); q.invert().multiply(q2); levelMats(K, q, KJ[s], 0, 0, 0); chainLevels(C, M, K); putBones(B, 1 + s * 2 * LVL + LVL, C); }
      }
    };
  }

  function buildHuman(ch, isB) {
    var D = dims(ch, isB), fem = D.fem, i, sx, b;
    var skin = col(ch.skin), shirt = cloth(ch.shirt), pants = cloth(ch.pants), accent = col(ch.accent || RED);
    var fit = (ch._shoe === 'sk8-hi' && (ch.pantsFit === 'slim' || ch.pantsFit === 'jogger')) ? 'baggy' : (ch.pantsFit || 'baggy'), shorts = fit === 'shorts', jeans = fit === 'jeans', jogger = fit === 'jogger', wide = fit === 'wide' || jeans, baggy = fit === 'baggy';
    var PUV = jeans ? R_DENIM : R_FABRIC;
    var style = ch.shirtStyle || 'tee', hoodie = style === 'hoodie', jersey = style === 'jersey', longS = hoodie || jersey;
    var tank = style === 'tank', over = !!ch.oversized || jersey, crop = fem && !!ch.cropped;
    var shirtD = shade(shirt, 0.84), pantsD = shade(pants, 0.82), sock = col(ch.sock || '#f2efe8');
    var lightShirt = lum(shirt) > 0.3, redShirt = shirt.r > 0.45 && shirt.g < 0.12;
    if (jersey && redShirt) accent = col('#141414');
    var H = { dim: D, thigh: [], shin: [], foot: [], upper: [], fore: [], hand: [], sway: [] };

    // ── pelvis (cintura, pasadores, bolsillos, bragueta) ──
    var hips = new T.Group(); hips.name = 'hips'; H.hips = hips;
    var pw = (fem ? 1.1 : 1.0) * (wide ? 1.08 : (baggy || shorts ? 1.04 : 0.97)), zk = 0.7 * (wide ? 1.06 : 1), PBR = jeans ? DEN : COT, thread = jeans ? mixc(pants, '#d9b46a', 0.4) : shade(pants, 0.86);
    var pelP = prof([[-0.15, 0], [-0.142, 0.06], [-0.1, 0.132], [-0.05, 0.156], [0.0, 0.146], [0.04, 0.132], [0.09, 0.122], [0.135, 0.118], [0.15, 0.117], [0.156, 0.1]], 10);
    var pelF = function (v) { v.x *= pw; v.z *= zk; if (v.z < 0) v.z -= 0.008 * gauss((v.y + 0.06) * (v.y + 0.06) / 0.006) * sstep(0.0, -0.08, v.z); };
    var psf = function (y, phi, off) { var r = profR(pelP, y) + (off || 0); return [r * pw * Math.sin(phi), y, r * zk * Math.cos(phi)]; };
    var crop = fem && !!ch.cropped, pelB = new Builder(), ps, pu;
    b = pelB;
    // pantalón: una sola malla para la cadera y los dos muslos
    var L = D.leg, rH = wide ? 0.104 : (baggy ? 0.094 : (shorts ? 0.09 : (jogger ? 0.087 : 0.08))), rK = wide ? 0.1 : (baggy ? 0.083 : (shorts ? 0.1 : (jogger ? 0.07 : 0.062))), rA = jeans ? 0.1 : (wide ? 0.101 : (baggy ? 0.077 : (jogger ? 0.056 : 0.05)));
    if (ch.legW) { rK *= ch.legW; rA *= ch.legW; rH *= 0.5 + 0.5 * ch.legW; }
    if (fem) { rH *= 0.97; if (!wide) rK *= 0.96; }
    var skK = fem ? 0.052 : 0.056, cotP = jeans ? DEN : COT, light = new T.Color(0.82, 0.86, 0.9), lightK = jeans ? 0.42 : 0;
    var legMask = function (t) { return sstep(0.5, 0.95, t) * sstep(1.27, 1.05, t) + sstep(0.35, 0.15, t) * 0.5; };
    var wearThigh = function (z, t) { return sstep(0.08, 0.42, t) * (z > 0 ? 1 : 0.35) * (0.3 * gauss((t - 0.5) * (t - 0.5) / 0.05) + 0.34 * gauss((t - 0.97) * (t - 0.97) / 0.01)); };
    H.thP = shorts ? [[0, rH], [0.5, rH * 1.01], [0.8, rK], [1, rK]] : [[0, rH], [0.45, lerp(rH, rK, 0.42)], [1, rK]];
    var pelW = curveY([[-0.085, 0.163], [-0.05, 0.157], [0, 0.146], [0.04, 0.133], [0.09, 0.122], [0.135, 0.118], [0.15, 0.117]]);
    var pelS = function (phi, y, out) { var r = pelW(y) * (crop ? 1 : 1 - 0.1 * sstep(0.03, 0.1, y)), z = r * zk * Math.cos(phi) * (y < 0 ? 1 + 1.2 * -y : 1), bt = gauss((y + 0.075) * (y + 0.075) / 0.005); if (z < 0) z -= 0.012 * bt * -Math.cos(phi) * (0.6 + 0.4 * Math.abs(Math.sin(2 * phi))); return out.set(r * pw * Math.sin(phi), y, z); };
    var rT = curveY(shorts ? [[0, rH], [0.5, rH * 1.0], [0.8, rK * 0.99], [0.87, rK * 1.01]] : [[0, rH], [0.45, lerp(rH, rK, 0.42)], [1, rK], [1.3, lerp(rK, rA, jogger ? 0.4 : 0.3) * 1.012]]);
    var foldAmp = baggy || wide || jogger ? 0.038 : 0.018, legFq = shorts ? 26 : 30;
    var pt = buildPants(D, { rows: [0.15, 0.104, 0.06, 0.015, -0.03, -0.072], S: pelS, r: rT, rEnd: rK, open: shorts,
      ts: shorts ? [[0.46, 1], [0.6, 1], [0.74, 1], [0.84, 1], [0.866, 1], [0.872, 0.985], [0.862, 0.95], [0.8, 0.93]] : [[0.46, 1], [0.6, 1], [0.72, 1], [0.82, 1], [0.91, 1], [0.97, 1], [1.03, 1], [1.1, 1], [1.18, 1], [1.28, 1]],
      local: function (v, t, a) { var k = 1 + foldAmp * legMask(t) * foldS(t, a, legFq); v.x *= k; v.z *= k; if (v.z > 0 && !shorts) v.z += 0.006 * gauss((t - 0.96) * (t - 0.96) / 0.012); } });
    pt.G.into(b, cotP, PUV, function (x, y, z, id, c) {
      c.copy(y > 0.118 ? pantsD : pants); var lg = pt.meta[id], t = clamp((D.hipY - y) / L, 0, 1.3), jx = (x >= 0 ? 1 : -1) * D.hipX, a = lg == null ? Math.atan2(x, z) : Math.atan2(Math.abs(x) - D.hipX, z), k = 1;
      if (lg == null) k += 0.05 * Math.sin(a * 6 + y * 40) * sstep(0.12, -0.06, y);
      else k += 0.14 * foldS(t, a, legFq) * legMask(t);
      k *= 1 - 0.16 * sstep(0.06, 0.0, Math.abs(x)) * sstep(-0.06, -0.12, y) * sstep(-0.3, -0.2, y);          // la entrepierna cae en sombra
      var sa = Math.abs(a) - 1.57; k *= 1 - 0.06 * gauss(sa * sa / 0.03);
      if (jeans) c.lerp(light, clamp(t > 1 ? lerp(wearThigh(z, t), (z > 0 ? 1 : 0.4) * 0.24 * gauss((t - 1) * (t - 1) / 0.012), sstep(1, 1.2, t)) : wearThigh(z, t), 0, lightK)); if (shorts && t > 0.845) c.copy(pantsD);
      c.multiplyScalar(k);
    });
    var pG = b.n, pI = b.I.length;
    psf = function (y, phi, off) { var v = pelS(phi, y, new T.Vector3()), o2 = (off || 0) / Math.hypot(v.x, v.z); return [v.x * (1 + o2), y, v.z * (1 + o2)]; };
    if (crop) b.add(patch(bandOf(pelP, 0.104, 0.152, 1), 0, 24, 0, TAU, pelF, 0.0035), { c: pantsD, pbr: PBR, uv: PUV });          // pretina
    if (crop) [0.44, -0.44, 1.5, -1.5, PI].forEach(function (ph) { b.add(new T.BoxGeometry(0.013, 0.036, 0.006), { c: pantsD, pbr: PBR, p: psf(0.128, ph, 0.007), r: [0, ph, 0] }); });   // pasadores del cinturón
    for (i = 0; i < 2; i++) {
      sx = i ? -1 : 1;
      var pk = [];
      for (ps = 0; ps <= 6; ps++) { pu = ps / 6; pk.push(psf(0.03 - 0.055 * pu, sx * (1.04 - 0.6 * Math.pow(pu, 0.85)), 0.0036)); }                // bolsillo oblicuo del frente
      tube(b, pk, 0.0024, { c: shade(pants, 0.78), pbr: PBR }, 4, 8, false);
      if (jeans) {
        var pk2 = []; for (ps = 0; ps <= 6; ps++) { pu = ps / 6; pk2.push(psf(0.016 - 0.05 * pu, sx * (1.0 - 0.6 * Math.pow(pu, 0.85)), 0.0033)); }
        tube(b, pk2, 0.0014, { c: thread, pbr: PBR }, 3, 8, false);
        b.add(ell(0.0042, 0.0042, 0.0018, 6, 4), { c: '#b8b2a4', pbr: METAL, p: pk[0] });
        b.add(ell(0.0042, 0.0042, 0.0018, 6, 4), { c: '#b8b2a4', pbr: METAL, p: pk[6] });
      }
      b.add(gridSurf(4, 4, function (u, v, o) { var p = psf(lerp(0.02, -0.05, v), PI + sx * 0.5 + (u - 0.5) * 0.62, 0.0035); o.set(p[0], p[1], p[2]); }, [0, 0, -1]), { c: pantsD, pbr: PBR });   // bolsillos traseros
    }
    b.add(new T.BoxGeometry(0.012, 0.02, 0.003), { c: RED, pbr: FAB, p: psf(0.005, PI + 0.3, 0.005), r: [0, PI + 0.3, 0] });
    var fl = []; for (ps = 0; ps <= 4; ps++) fl.push(psf(0.012 - 0.05 * ps / 4, 0, 0.0012));                                     // bragueta
    tube(b, fl, 0.0018, { c: shade(pants, 0.8), pbr: PBR }, 4, 6, false);
    if (jeans) b.add(ell(0.0055, 0.0055, 0.002, 8, 4), { c: '#b8b2a4', pbr: METAL, p: psf(0.006, 0, 0.0075) });

    var pantM = skinMesh(pelB.build(), 1 + 4 * LVL, 'pants'); hips.add(pantM);
    liveNormals(pantM.geometry.attributes.position.array, pantM.geometry.attributes.normal.array, pantM.geometry.index.array, pG, pI, []);
    H.pants = pantsSkin(pantM, D, pG, pI, pt.meta, !shorts); H.pantsMesh = pantM; H.pG = pG; H.pI = pI;

    // ── torso ──
    var torso = new T.Group(); torso.name = 'torso'; torso.position.set(0, 0.06, 0); hips.add(torso); H.torso = torso;
    var ws = fem ? 0.92 : (ch.build || 1), loose = (hoodie ? 0.013 : 0) + (over ? 0.012 : 0), nk = D.neck, kY = D.shY / 0.378;
    var hem = crop ? 0.085 : (over ? -0.078 : -0.058), AU = D.armU, AF = D.armF, sR = (fem ? 0.041 : 0.051) * (ch.build || 1), eR = sR * 0.88, wR = fem ? 0.027 : 0.037;
    var slR = sR + (hoodie ? 0.015 : (over ? 0.014 : 0.009)), sl = over ? 0.74 : 0.6, st = [], k;
    var waistW = (fem ? 0.122 : 0.151) * ws + loose, hipW = crop ? waistW * (hoodie ? 1.04 : 1.07) : Math.max(waistW * 1.06, fem ? 0.172 : 0.166), chestW = (fem ? 0.146 : 0.172) * ws + loose;
    if (tank) { st = [[AU * 0.44, sR * 0.98], [AU * 0.62, sR], [AU * 0.82, sR * 0.95], [AU, eR], [AU + eR * 0.5, eR * 0.86], [AU + eR * 0.85, eR * 0.45]]; }
    else if (longS) {
      var cuff = wR + 0.013, fr = slR * 0.84; st = [[AU * 0.44, slR * 1.03, 0.004], [AU * 0.62, slR * 0.98, 0.003], [AU * 0.78, slR * 0.97], [AU - 0.034, slR * 0.97], [AU - 0.014, slR * 0.93], [AU + 0.006, slR * 0.91], [AU + 0.026, slR * 0.93], [AU + 0.05, slR * 0.93], [AU + AF * 0.35, fr * 1.03], [AU + AF * 0.55, fr * 0.97, 0.003], [AU + AF - 0.07, fr * 0.92, 0.004], [AU + AF - 0.052, fr * 0.95, 0.003], [AU + AF - 0.04, cuff], [AU + AF - 0.02, cuff], [AU + AF - 0.004, cuff], [AU + AF, cuff * 0.9], [AU + AF - 0.012, cuff * 0.74]];
    } else st = [[AU * 0.42, slR * 1.04, 0.003], [AU * sl * 0.82, slR * 1.03, 0.003], [AU * sl - 0.012, slR * 1.04, 0.003], [AU * sl - 0.001, slR * 1.045, 0.003], [AU * sl + 0.003, slR * 1.01, 0.003], [AU * sl - 0.003, slR * 0.95, 0.003], [AU * sl - 0.03, slR * 0.93, 0.002]];
    var top = buildTop(D, { hem: hem, hip: hipW, waist: waistW, chest: chestW, sh: D.shX - (fem ? 0.01 : 0.014) + loose * 0.4 - (tank ? 0.012 : 0), depth: (fem ? 0.111 : 0.123) * (0.5 + 0.5 * ws) + loose * 0.8, bust: fem ? 0.016 * (over || hoodie ? 0.6 : 1) : 0, neckW: nk + (hoodie ? 0.02 : 0.016),
      armB: D.shY - (fem ? 0.072 : 0.086) - loose * 0.8, armT: D.shY + (fem ? 0.044 : 0.047) + loose * 0.3, fold: hoodie ? 0.005 : 0.0045, rib: hoodie, skinSl: tank, st: st, slFold: tank ? 0 : (hoodie ? 0.035 : 0.03), delt: tank ? sR * 1.04 : slR * (longS ? 1.05 : 1.06) });
    b = new Builder(); var G = top.G, nST = st.length, hemS = longS || tank ? 99 : 3;
    G.into(b, COT, R_FABRIC, function (x, y, z, id, c) {
      c.copy(shirt); var m = top.meta[id], kf = 1, a = Math.atan2(x, z);
      if (tank && id >= top.nTor) { c.copy(skin); return SKIN; }
      if (!m || m[2] < 0.5) {
        if (jersey) { var a0 = Math.abs(a); if (a0 > 1.2 && a0 < 1.94 && y < D.shY - 0.1) c.copy(accent); if (y < hem + 0.02) c.copy(accent); }
        if (hoodie && y < hem + 0.04) c.copy(shirtD);
        // luz horneada: pliegues, cintura y costura del ruedo (algodón mate)
        var sp = Math.abs(Math.sin(a));
        kf += 0.1 * Math.sin(a * 5 + y * 24) * sstep(0.62 * D.shY, hem + 0.02, y) * (0.5 + 0.5 * sp) + 0.05 * gauss((y - 0.66 * D.shY) * (y - 0.66 * D.shY) / 0.004) * sp * sp * Math.sin(y * 95 + Math.cos(a) * 5);
        kf *= 1 - 0.1 * gauss((y - (hem + 0.02)) * (y - (hem + 0.02)) / 0.00005);
      }
      if (m) {
        var t = top.th(m[1]), low = 0.5 - 0.5 * Math.cos(t);
        kf *= 1 - 0.1 * low * low * (m[2] < 1.5 ? 1 - Math.abs(m[2] - 0.35) : 0.5);
        kf *= 1 + 0.08 * Math.sin(t * 3 + m[3] * 40 + m[0]) * sstep(0.05, 0.14, m[3]);
        if (jersey && m[2] > 0.9) c.copy(accent);
        if (longS && m[4] >= nST - 5) c.copy(shirtD);
        if (m[4] >= hemS) c.copy(shirtD).multiplyScalar(m[4] > hemS + 1 ? 0.7 : 1);
        if (longS && m[3] > AU - 0.05 && m[3] < AU + 0.06) kf *= 1 + 0.07 * Math.sin(m[3] * 150 + t * 2);
      }
      c.multiplyScalar(kf);
    });
    var nG = b.n, nI = b.I.length;
    var P = function (rc, cy, h, back, xo, nx, ny, off, w, c) { top.print(b, rc, cy, h, back, xo || 0, nx, ny, off || 0.003, { c: c || shirt, pbr: DECALF }, w); };
    var ink = redShirt || !lightShirt ? R_VANSW : R_VANSK;
    var backPrint = function () {
      var dsg = ch.design || 'logo';
      if (dsg === 'rose') P(lightShirt ? R_ROSEK : R_ROSEW, 0.25 * kY, crop ? 0.17 : 0.2, 1, 0, 6, 6);
      else if (dsg === 'badge') P(R_BADGE, 0.255 * kY, crop ? 0.17 : 0.19, 1, 0, 6, 6);
      else P(lightShirt ? R_VANSK : R_VANSW, 0.285 * kY, (fem ? 0.086 : 0.1), 1, 0, 8, 4);
      if (dsg === 'checker') {         // guarda de damero en el ruedo
        var cr2 = [R_CHECK[0], R_CHECK[1], R_CHECK[2], R_CHECK[1] + (R_CHECK[3] - R_CHECK[1]) * 0.25], k9, y9 = hem + (hoodie ? 0.07 : 0.026), v9 = new T.Vector3(), w9 = new T.Vector3(), per = 0;
        for (k9 = 0; k9 <= 48; k9++) { top.S(k9 / 48 * TAU, y9, 0, v9); if (k9) per += v9.distanceTo(w9); w9.copy(v9); }
        var nT = Math.round(per / 0.16);
        for (k9 = 0; k9 < nT; k9++) (function (q) { b.add(gridSurf(6, 2, function (u, v, o) { top.S((q + u) / nT * TAU, y9 + 0.04 * (v - 0.5), 0.0028, o); }), { c: '#8c8b88', pbr: FAB, uv: cr2 }); })(k9);
      }
    };
    // cuello
    if (hoodie) {
      b.add(sculpt(sph(1, 18, 12), function (v) {          // capucha con espesor, apoyada en la espalda
        var y = v.y, z = v.z; v.x *= 0.112 * (1 - 0.35 * (y < 0 ? -y : 0)); v.y = y * 0.088; v.z = z * 0.042;
        v.y -= 0.03 * z * z; if (z > 0.2) v.y -= 0.022 * sstep(0.2, 1, z);
      }), { c: shirt, pbr: FAB, uv: R_FABRIC, p: [0, D.neckY - 0.075, -0.088], r: [-0.12, 0, 0] });
      b.add(sculpt(tor(1, 0.3, 7, 20), function (v) { var x = v.x, y = -v.y, z = v.z; v.x = x * (nk + 0.022); v.z = y * (nk + 0.015) - 0.01; v.y = z * 0.075 - 0.022 * sstep(0.2, 1, y); }), { c: shirtD, pbr: FAB, p: [0, D.neckY - 0.008, 0] });
    } else {
      b.add(sculpt(tor(1, 0.15, 6, 22), function (v) { var x = v.x, y = -v.y, z = v.z; v.x = x * (nk + 0.017); v.z = y * (nk + 0.012) - 0.01; v.y = z * 0.07 - 0.012 * sstep(0.2, 1, y); }), { c: jersey ? accent : shirtD, pbr: FAB, p: [0, D.neckY + 0.002, 0] });
    }
    b.add(lathe([[D.neckY - 0.034, nk + 0.004], [D.neckY - 0.018, nk + 0.013], [D.neckY + 0.002, nk + 0.011], [D.neckY + 0.02, nk * 0.96], [D.neckY + 0.032, nk * 0.7]], 14, 4), { c: skin, pbr: SKIN, p: [0, 0, -0.01] });          // base del cuello, fija al pecho
    var prA = b.n;
    // estampas
    if (jersey) { P(R_MAL, 0.265, 0.06, 0, 0, 8, 4); P(R_MAL, 0.315, 0.065, 1, 0, 8, 4); P(R_NUM, 0.15, 0.14, 1, 0, 6, 6); }
    else if (hoodie) {
      P(ink, 0.275 * kY, fem ? 0.08 : 0.095, 0, 0, 8, 5);
      if (!crop) P(R_FABRIC, 0.06, 0.12, 0, 0, 8, 4, 0.007, 0.22, shirtD);      // bolsillo canguro
      backPrint();
    } else if (ch.logo === 'M') { P(R_MLOGO, 0.272, 0.115, 0, 0, 4, 5); P(R_BMXBACK, 0.245, 0.25, 1, 0, 8, 8); P(R_MAL, 0.078, 0.034, 1, 0, 6, 2); }
    else if (ch.logo === 'VANS') { P(lightShirt ? R_VANSK : R_VANSW, 0.275, 0.085, 0, 0, 8, 4); P(R_MLOGO, 0.235, 0.24, 1, 0, 6, 8); }
    else { P(ink, 0.3 * kY, 0.042, 0, 0.068, 4, 2, 0.0028); if (ch.backPrint !== false) backPrint(); }
    var pN0 = b.n, teeMesh = skinMesh(b.build(), 1 + 4 * LVL, 'torso'); torso.add(teeMesh);
    // deformación en vivo: mangas con el brazo, ruedo con la cadera y apartado de los muslos
    (function () {
      var ga = teeMesh.geometry, pa = ga.attributes.position, na = ga.attributes.normal, n = pa.count, ix = ga.index.array, k;
      liveNormals(pa.array, na.array, ix, nG, nI, top.twin);
      for (k = prA; k < pN0; k++) {          // la estampa toma la normal de la tela de abajo: no se nota el recorte
        var b0 = [9, 9, 9], bi = [0, 0, 0], kk, px = pa.array, nn = na.array, k3 = k * 3, q3, d0, w3, N3 = [0, 0, 0], a3;
        for (kk = 0; kk < nG; kk++) {
          q3 = kk * 3; if (Math.abs(px[q3 + 1] - px[k3 + 1]) > 0.06 || nn[q3] * nn[k3] + nn[q3 + 1] * nn[k3 + 1] + nn[q3 + 2] * nn[k3 + 2] < 0.2) continue;
          d0 = (px[q3] - px[k3]) * (px[q3] - px[k3]) + (px[q3 + 1] - px[k3 + 1]) * (px[q3 + 1] - px[k3 + 1]) + (px[q3 + 2] - px[k3 + 2]) * (px[q3 + 2] - px[k3 + 2]);
          w3 = d0 < b0[0] ? 0 : (d0 < b0[1] ? 1 : (d0 < b0[2] ? 2 : 3)); if (w3 < 3) { b0.splice(w3, 0, d0); bi.splice(w3, 0, kk); b0.length = bi.length = 3; }
        }
        for (kk = 0; kk < 3; kk++) if (b0[kk] < 9) for (a3 = 0; a3 < 3; a3++) N3[a3] += nn[bi[kk] * 3 + a3] / (b0[kk] + 1e-5);
        d0 = Math.sqrt(N3[0] * N3[0] + N3[1] * N3[1] + N3[2] * N3[2]); if (d0 > 0) for (a3 = 0; a3 < 3; a3++) nn[k3 + a3] = N3[a3] / d0;
      }
      var rest = pa.array.slice(), rn = na.array.slice(), hl = [], wk = [], cl = [], isC = new Uint8Array(n), HL = 12;
      for (k = 0; k < n; k++) {          // huesos: 1 + lado·2·LVL (hombro, codo); la falda de la remera (cl) la mueve la CPU con el hueso identidad
        var x = rest[k * 3], y = rest[k * 3 + 1], z = rest[k * 3 + 2], m = k < nG ? top.meta[k] : null, sd = m ? m[0] : (x >= 0 ? 0 : 1);
        if (m) {
          if (longS && m[3] > AU - 0.055) setW(teeMesh, k, 0, 1 + sd * 2 * LVL + LVL, sstep(AU - 0.055, AU + 0.055, m[3]), 1);
          else setW(teeMesh, k, 0, 1 + sd * 2 * LVL, m[2] >= 1 ? 1 : lerp(top.w0[m[1]], 1, Math.sin(m[2] * PI / 2)), 1);
        } else if (y < 0.178) { teeMesh.geometry.attributes.skinWeight.array[k * 4] = 1; isC[k] = 1; cl.push(k); hl.push(Math.round(sstep(-0.03, 0.18, y) * (HL - 1))); wk.push(Math.sin(y * 74 + Math.atan2(x, z) * 2) * gauss((y - 0.1) * (y - 0.1) / 0.0025)); }
        else setW(teeMesh, k, 0, 1 + sd * 2 * LVL, top.wTor(x, y, z), 1);
      }
      for (k = 0; k < top.twin.length; k += 2) for (var t4 = 0; t4 < 4; t4++) { teeMesh.geometry.attributes.skinIndex.array[top.twin[k] * 4 + t4] = teeMesh.geometry.attributes.skinIndex.array[top.twin[k + 1] * 4 + t4]; teeMesh.geometry.attributes.skinWeight.array[top.twin[k] * 4 + t4] = teeMesh.geometry.attributes.skinWeight.array[top.twin[k + 1] * 4 + t4]; }
      var tri = []; for (k = 0; k < nI; k += 3) if (isC[ix[k]] || isC[ix[k + 1]] || isC[ix[k + 2]]) tri.push(ix[k], ix[k + 1], ix[k + 2]);
      tri = new Uint16Array(tri); cl = new Uint16Array(cl); hl = new Uint8Array(hl); wk = new Float32Array(wk);
      var nCg = 0, c0 = 1e9, c1 = 0; for (k = 0; k < cl.length; k++) if (cl[k] < nG) nCg = k + 1; else { c0 = Math.min(c0, cl[k]); c1 = Math.max(c1, cl[k]); }
      var rim = {}, rimL = []; for (k = 0; k < tri.length; k++) if (!isC[tri[k]] && !rim[tri[k]]) { rim[tri[k]] = 1; rimL.push(tri[k]); }
      var hm = new Float32Array(HL * 12), A = new Float32Array(LVL * 12), E = new Float32Array(LVL * 12), Ch = new Float32Array(LVL * 12), BM = teeMesh.userData.sk.boneMatrices, EJ = [0, 1].map(function (s) { return top.J[s].clone().addScaledVector(top.dir[s], AU); });
      var eu = new T.Euler(), dm = new T.Object3D(), mt = new T.Matrix4(), im = new T.Matrix4(), q = new T.Quaternion(), qi = new T.Quaternion(), f = new T.Vector3(), last = [9, 9, 9, 9, 9, 9, 9, 9, 9, 9, 9];
      pa.setUsage(T.DynamicDrawUsage); na.setUsage(T.DynamicDrawUsage);
      var TB = H.thP, TN = 24, thT = new Float32Array(TN + 1); for (k = 0; k <= TN; k++) { var tt0 = k / TN, jj = 0; while (jj < TB.length - 2 && tt0 > TB[jj + 1][0]) jj++; thT[k] = lerp(TB[jj][1], TB[jj + 1][1], clamp((tt0 - TB[jj][0]) / (TB[jj + 1][0] - TB[jj][0]), 0, 1)); }
      H.tee = { sway: dm, nG: nG, nI: nI, dU: [new T.Vector3(), new T.Vector3()], dF: [new T.Vector3(), new T.Vector3()], clav: [new T.Vector3(), new T.Vector3()], apply: function (pi, tw, tr, sx, sz, tm, kn) {
        var j, s, k, o, p = pa.array, nr = na.array, wr = 0.014 * clamp(Math.abs(pi) / 0.7, 0, 1);
        for (s = 0; s < 2; s++) {
          q.setFromUnitVectors(top.dir[s], this.dU[s]); levelMats(A, q, top.J[s], this.clav[s].x, this.clav[s].y, this.clav[s].z); putBones(BM, 1 + s * 2 * LVL, A);
          if (longS) { f.copy(this.dF[s]).applyQuaternion(qi.copy(q).invert()); q.setFromUnitVectors(top.dir[s], f); levelMats(E, q, EJ[s], 0, 0, 0); chainLevels(Ch, A, E); putBones(BM, 1 + s * 2 * LVL + LVL, Ch); }
        }
        // la falda solo se recalcula si cambió la cadera, el torso o las rodillas
        var nw = [pi, tw, tr, sx, sz, kn[0].x, kn[0].y, kn[0].z, kn[1].x, kn[1].y, kn[1].z], df = 0; for (k = 0; k < 11; k++) df += Math.abs(nw[k] - last[k]); if (df < 0.012) return; for (k = 0; k < 11; k++) last[k] = nw[k];
        for (j = 0; j < HL; j++) { var g = 1 - j / (HL - 1), e; eu.set(-pi * g + sx * g, -tw * g, -tr * g + sz * g, 'ZXY'); mt.makeRotationFromEuler(eu); e = mt.elements; o = j * 12; hm[o] = e[0]; hm[o + 1] = e[4]; hm[o + 2] = e[8]; hm[o + 4] = e[1]; hm[o + 5] = e[5]; hm[o + 6] = e[9]; hm[o + 8] = e[2]; hm[o + 9] = e[6]; hm[o + 10] = e[10]; }
        for (j = 0; j < cl.length; j++) {
          o = cl[j] * 3; var x = rest[o], y = rest[o + 1], z = rest[o + 2], l = hl[j] * 12, kw = 1 + wr * wk[j]; x *= kw; z *= kw;
          p[o] = hm[l] * x + hm[l + 1] * y + hm[l + 2] * z; p[o + 1] = hm[l + 4] * x + hm[l + 5] * y + hm[l + 6] * z; p[o + 2] = hm[l + 8] * x + hm[l + 9] * y + hm[l + 10] * z;
          if (j >= nCg) { x = rn[o]; y = rn[o + 1]; z = rn[o + 2]; nr[o] = hm[l] * x + hm[l + 1] * y + hm[l + 2] * z; nr[o + 1] = hm[l + 4] * x + hm[l + 5] * y + hm[l + 6] * z; nr[o + 2] = hm[l + 8] * x + hm[l + 9] * y + hm[l + 10] * z; }
        }
        // apartar el ruedo de la cadera y de los muslos (en espacio de la cadera)
        var t = tm.elements; im.copy(tm).invert(); var v = im.elements;
        for (j = 0; j < cl.length; j++) {
          o = cl[j] * 3; x = p[o]; y = p[o + 1]; z = p[o + 2]; if (y > 0.17) continue; var off = cl[j] >= nG ? 0.003 : 0, X = t[0] * x + t[4] * y + t[8] * z + t[12], Y = t[1] * x + t[5] * y + t[9] * z + t[13], Z = t[2] * x + t[6] * y + t[10] * z + t[14], moved = false, fr0 = sstep(-0.15, 0.07, Z) * sstep(0.11, hem, rest[o + 1]);
          if (fr0 > 0) { var mx = sstep(-0.16, 0.16, X), fl = lerp(Math.max(0, kn[1].z), Math.max(0, kn[0].z), mx) / D.leg, ky = lerp(kn[1].y, kn[0].y, mx); fl = sstep(0.25, 0.95, fl) * sstep(D.hipY - D.leg, D.hipY - 0.1, ky); if (fl > 0) { Y += fr0 * fl * 0.085 + fl * sstep(D.hipY - 0.03, D.hipY + 0.08, ky) * 0.085 * sstep(0.11, hem, rest[o + 1]) * sstep(-0.16, -0.06, Z); Z += fr0 * fl * 0.02; moved = true; } }          // el ruedo se junta en la falda al flexionar
          if (Y > -0.15 && Y < 0.17) { var rp = profR(pelP, Y) + 0.013 + off + 0.014 * sstep(0, -0.05, Z) + 0.008 * clamp(kn[X >= 0 ? 0 : 1].z / D.leg, 0, 1) * sstep(0.1, 0.04, Y) * sstep(0.02, 0.1, Math.abs(X)), qx = X / (pw * rp), qz = Z / (zk * rp), qq = qx * qx + qz * qz; if (qq < 1 && qq > 1e-6) { var sc = 1 / Math.sqrt(qq); X *= sc; Z *= sc; moved = true; } }
          for (s = 0; s < 2; s++) {
            var Jx = s ? -D.hipX : D.hipX, sx0 = kn[s].x - Jx, sy0 = kn[s].y - D.hipY, sz0 = kn[s].z, l2 = sx0 * sx0 + sy0 * sy0 + sz0 * sz0, dt = ((X - Jx) * sx0 + (Y - D.hipY) * sy0 + Z * sz0) / l2, tt = dt < 0 ? 0 : (dt > 1 ? 1 : dt), rr = thT[Math.round(tt * TN)];
            if (dt < 0) { var u = -dt * Math.sqrt(l2) / (0.95 * thT[0]); rr *= Math.sqrt(Math.max(0, 1 - u * u)); }
            rr += 0.015 + off; var dx = X - Jx - sx0 * tt, dy = Y - D.hipY - sy0 * tt, dz = Z - sz0 * tt, dd = dx * dx + dy * dy + dz * dz;
            if (dd < rr * rr && dd > 1e-8) { var fk = rr / Math.sqrt(dd) - 1; X += dx * fk; Y += dy * fk; Z += dz * fk; moved = true; }
          }
          if (moved) { p[o] = v[0] * X + v[4] * Y + v[8] * Z + v[12]; p[o + 1] = v[1] * X + v[5] * Y + v[9] * Z + v[13]; p[o + 2] = v[2] * X + v[6] * Y + v[10] * Z + v[14]; }
        }
        for (j = 0; j < nCg; j++) { o = cl[j] * 3; nr[o] = nr[o + 1] = nr[o + 2] = 0; }
        for (k = 0; k < tri.length; k += 3) {
          var a = tri[k] * 3, b1 = tri[k + 1] * 3, c = tri[k + 2] * 3, ax = p[a], ay = p[a + 1], az = p[a + 2], ux = p[b1] - ax, uy = p[b1 + 1] - ay, uz = p[b1 + 2] - az, vx = p[c] - ax, vy = p[c + 1] - ay, vz = p[c + 2] - az, n1 = uy * vz - uz * vy, n2 = uz * vx - ux * vz, n3 = ux * vy - uy * vx;
          nr[a] += n1; nr[a + 1] += n2; nr[a + 2] += n3; nr[b1] += n1; nr[b1 + 1] += n2; nr[b1 + 2] += n3; nr[c] += n1; nr[c + 1] += n2; nr[c + 2] += n3;
        }
        for (j = 0; j < nCg; j++) { o = cl[j] * 3; x = nr[o]; y = nr[o + 1]; z = nr[o + 2]; l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); nr[o] = x * l; nr[o + 1] = y * l; nr[o + 2] = z * l; }
        for (j = 0; j < rimL.length; j++) { o = rimL[j] * 3; nr[o] = rn[o]; nr[o + 1] = rn[o + 1]; nr[o + 2] = rn[o + 2]; }
        if (pa.addUpdateRange) { var gN = (cl[nCg - 1] + 1) * 3; [pa, na].forEach(function (t) { t.clearUpdateRanges(); t.addUpdateRange(0, gN); if (c1) t.addUpdateRange(c0 * 3, (c1 - c0 + 1) * 3); }); }
        pa.needsUpdate = true; na.needsUpdate = true;
      } };
      H.sway.push({ o: dm, len: 0.1, k: 0.9, torso: true });
    })();
    if (ch.chain) {       // cadenita dorada: cuelga del cuello y se balancea sola
      var gold = { c: '#e2b64e', pbr: [0.28, 0.55] }, cg = new T.Group(), cbd = new Builder();
      cg.position.set(0, D.neckY + 0.002, -0.02);
      tube(cbd, [[-0.062, 0, 0], [-0.068, -0.014, 0.065], [-0.045, -0.057, 0.112], [0, -0.107, 0.132], [0.045, -0.057, 0.112], [0.068, -0.014, 0.065], [0.062, 0, 0]], 0.0022, gold, 5, 14, false);
      cbd.add(ell(0.006, 0.009, 0.003, 8, 6), { c: gold.c, pbr: gold.pbr, p: [0, -0.118, 0.134] });
      cg.add(cbd.mesh('chain')); torso.add(cg); H.sway.push({ o: cg, len: 0.12, k: 1.3, torso: true, fwdOnly: true, gain: 0.45 });
    }
    if (hoodie) {          // cordones de la capucha (se mueven solos)
      for (i = 0; i < 2; i++) {
        sx = i ? -1 : 1;
        var sg = new T.Group(); sg.position.set(sx * 0.034, D.neckY - 0.034, top.S(0.45, D.neckY - 0.034, 0, new T.Vector3()).z + 0.006);
        var sb = new Builder();
        tube(sb, [[0, 0, 0], [0, -0.05, 0.004], [0, -0.105, 0.002]], 0.0034, { c: '#f2efe8', pbr: FAB }, 5, 6);
        sb.add(capsule(0.012, 0.0045, 0.0045, 6), { c: '#cfcac0', pbr: GLOSS, p: [0, -0.12, 0.002] });
        sg.add(sb.mesh('string')); torso.add(sg); H.sway.push({ o: sg, len: 0.11, k: 1.5, torso: true });
      }
    }

    // ── cabeza ──
    var hd = buildHead(ch, D); H.head = hd.group; H.face = hd.face; hd.group.position.set(0, D.neckY, 0); hd.group.scale.setScalar(fem ? 1.04 : 1.08); torso.add(hd.group);
    for (i = 0; i < hd.sway.length; i++) H.sway.push(hd.sway[i]);

    // ── piernas ──
    // las dos zapatillas se arman primero: el ruedo del pantalón se calcula sobre su borde real
    var shoeF = ['L', 'R'].map(function (f) { return buildShoe(ch._shoe, !!ch._platform, Object.assign({ foot: f }, ch._shoeOpts)); });
    var hemR = fit === 'slim' ? rA * 1.08 : rA * 1.05, pp, pf, pfH, jB = 9999, hemAO = [];
    var HM = shorts ? null : hemModel(shoeF[0], jogger ? 0.05 : hemR, !jogger && fit !== 'slim', fit === 'slim' || jogger);
    var shinMask = function (t) { return jeans ? sstep(0.55, 0.9, t) + sstep(0.2, 0.02, t) * 0.4 : (jogger ? sstep(0.45, 0.72, t) * sstep(0.8, 0.76, t) + sstep(0.2, 0.02, t) * 0.5 : sstep(0.6, 0.92, t) + sstep(0.2, 0.02, t) * 0.5); };
    var shinFq = jeans ? 56 : (jogger ? 50 : (baggy || wide ? 44 : 36)), shinAmp = jeans ? 0.07 : (jogger ? 0.05 : (baggy || wide ? 0.05 : 0.02));
    // ruedo: sube al frente (arriba de los cordones) y apoya atrás sobre el cuello de la zapatilla; se apila en 2 pliegues blandos
    var Yb = jogger ? L - 0.046 : L, st1 = fit === 'slim' ? 0.028 : (jeans || wide ? 0.075 : 0.065);
    var hemShift = function (v, w) {
      if (!HM) return;
      var a = Math.atan2(v.x, v.z), s = (L - HM.at(a)) - Yb;
      if (jogger) s = Math.min(0, s);
      v.y += s * w; v.z = v.z * (1 + HM.ez * w) + HM.cz * w;
    };
    if (!shorts) {
      if (jeans) pp = [[L * 0.17, rK * 0.9], [L * 0.22, lerp(rK, rA, 0.22) * 0.975], [L * 0.3, lerp(rK, rA, 0.3)], [L * 0.7, rA]];
      else if (jogger) { var cf = 0.05; pp = [[L * 0.17, rK * 0.88], [L * 0.22, lerp(rK, rA, 0.28) * 0.97], [L * 0.35, lerp(rK, rA, 0.4)], [L - 0.14, rA * 1.12], [L - 0.105, rA * 1.2], [L - 0.092, cf], [L - 0.07, cf * 0.98], [L - 0.05, cf], [L - 0.046, cf * 0.9], [L - 0.06, cf * 0.78]]; }
      else pp = [[L * 0.17, rK * 0.9], [L * 0.22, lerp(rK, rA, 0.22) * 0.975], [L * 0.3, lerp(rK, rA, 0.25) * (fit === 'slim' ? 1.04 : 1)], [L * 0.7, lerp(rK, rA, 0.88)]];
      if (!jogger) {
        pp.push([L - 0.15, hemR * 0.995]);
        pf = prof(pp, jeans ? 14 : 12);
        var hp = [[L - 0.15, hemR * 0.995], [L - 0.118, hemR * (1 + st1 * 0.5)], [L - 0.1, hemR * (1 + st1 * 1.25)], [L - 0.083, hemR * (1 + st1 * 0.35)], [L - 0.066, hemR * (1 + st1 * 0.95)], [L - 0.05, hemR * (1 + st1 * 1.1)], [L - 0.034, hemR * (1 + st1 * 0.4)],
          [L - 0.016, hemR * (1 + st1 * 0.6)], [L - 0.004, hemR * (1 + st1 * 0.2)], [L + 0.001, hemR * 0.985], [L - 0.004, hemR * 0.93], [L - 0.03, hemR * 0.88], [L - 0.07, hemR * 0.86]];
        pfH = prof(hp, 14);
        var mxy = -9, jj; for (jj = 0; jj < pfH.length; jj++) if (pfH[jj].y > mxy) { mxy = pfH[jj].y; jB = jj; }
        for (jj = 0; jj < pfH.length; jj++) { var pa0 = pfH[Math.max(0, jj - 1)], pb0 = pfH[Math.min(pfH.length - 1, jj + 1)]; hemAO.push(clamp((pfH[jj].x - 0.5 * (pa0.x + pb0.x)) / (hemR * st1) * 0.07, -0.14, 0.1)); }
      } else { pf = prof(pp, 26); var mxy2 = -9, jk; for (jk = 0; jk < pf.length; jk++) if (pf[jk].y > mxy2) { mxy2 = pf[jk].y; jB = jk; } }
    }
    var wearShin = function (v, t) { return (v.z > 0 ? 1 : 0.4) * 0.24 * gauss(t * t / 0.012) + 0.22 * gauss((t - 0.8) * (t - 0.8) / 0.03); };
    for (i = 0; i < 2; i++) {
      // muslo: la tela es la malla del pantalón; acá solo va la piel que asoma del short
      var th;
      if (shorts) { b = new Builder(); b.add(lathe([[L * 0.4, 0.066], [L * 0.6, 0.066], [L * 0.8, 0.061], [L, skK], [L + skK * 0.72, skK * 0.7], [L + skK, 0]], 14, 9), { c: skin, pbr: SKIN }); th = b.mesh('thigh'); } else th = new T.Object3D();
      hips.add(th); H.thigh.push(th);
      // pantorrilla
      b = new Builder();
      if (shorts) {
        b.add(limb(L, [[0, skK], [0.28, 0.058], [0.7, 0.043], [1, 0.037]], 14, function (v, t) { if (v.z < 0) v.z -= 0.012 * gauss((t - 0.3) * (t - 0.3) / 0.03); }), { c: skin, pbr: SKIN });
        var s0 = L * 0.66;
        b.add(lathe([[s0 - 0.004, 0.036], [s0, 0.0475], [s0 + 0.02, 0.0465], [L * 0.9, 0.043], [L + 0.02, 0.042]], 14, 10), { c: function (v, c) { c.copy(sock); var d = v.y - s0; if ((d > 0.016 && d < 0.027) || (d > 0.036 && d < 0.047)) c.copy(lum(sock) > 0.5 ? (i ? col('#16161a') : col(RED)) : col('#f2efe8')); }, pbr: FAB });
      } else {
        var shinF = function (v) {
          var t = v.y / L, a = Math.atan2(v.x, v.z);
          folds(v, t, a, shinAmp, shinMask(t), shinFq);
          if (jogger && t > 0.79) { var kr = 1 + 0.035 * Math.sin(a * 20); v.x *= kr; v.z *= kr; }
          if (v.z < 0 && fit === 'slim') v.z -= 0.008 * gauss((t - 0.3) * (t - 0.3) / 0.03);
        };
        var shinUV = function (v) { return [0.02 + 0.82 * Math.abs(Math.atan2(v.x, v.z)) / PI, clamp(0.32 - 0.3 * v.y / L, 0.02, 0.98)]; };          // sigue la trama del muslo
        var shinC = function (rows, jBn, ao) {
          return function (v, c, u, vv) {
            var t = v.y / L, a = Math.atan2(v.x, v.z), j = Math.round(vv * (rows - 1));
            c.copy(j > jBn && jBn < 9999 ? pantsD : pants);
            var s = foldS(t, a, shinFq) * shinMask(t), k = 1 + 0.15 * s, sa = Math.abs(a) - 1.57;
            k *= 1 - 0.07 * gauss(sa * sa / 0.03);
            var q = ao ? ao[j] || 0 : 0; k *= 1 + q;
            if (jeans) c.lerp(light, clamp(wearShin(v, t) + (q > 0 ? q * 2.2 : 0), 0, lightK));
            c.r *= k; c.g *= k; c.b *= k;
          };
        };
        if (jogger) {
          b.add(sculpt(new T.LatheGeometry(pf, 14), function (v) { shinF(v); hemShift(v, sstep(L - 0.15, Yb, v.y)); }), { c: shinC(pf.length, jB, null), pbr: cotP, uv: PUV, uvFn: shinUV });
        } else {
          b.add(sculpt(new T.LatheGeometry(pf, 12), shinF), { c: shinC(pf.length, 9999, null), pbr: cotP, uv: PUV, uvFn: shinUV });
          b.add(sculpt(new T.LatheGeometry(pfH, 16), function (v) {
            var t = v.y / L, a = Math.atan2(v.x, v.z); folds(v, t, a, shinAmp * 0.9, 1, shinFq * 0.9);
            if (fit !== 'slim') { var kw = 1 + 0.028 * Math.sin(a * 3 + 1.3) * sstep(L - 0.16, L - 0.03, v.y); v.x *= kw; v.z *= kw; }
            hemShift(v, sstep(L - 0.24, L, v.y));
          }), { c: shinC(pfH.length, jB, hemAO), pbr: cotP, uv: PUV, uvFn: shinUV });
        }
        b.add(capsule(0.09, 0.04, 0.034, 12), { c: sock, pbr: COT, p: [0, L - 0.085, -0.03] });          // el calcetín queda atrás, dentro del cuello: no tapa la lengüeta ni los cordones
      }
      var shn = b.mesh('shin'); hips.add(shn); H.shin.push(shn);
      var ft = shoeF[i]; hips.add(ft); H.foot.push(ft);
    }

    // ── brazos ──
    var handC = col(ch.glove || ch.skin);
    for (i = 0; i < 2; i++) {
      var ua, fa;
      if (longS || tank) ua = new T.Object3D();
      else { b = new Builder(); b.add(lathe([[AU * 0.3, sR * 0.93], [AU * 0.6, sR * 0.98], [AU * 0.8, sR * 0.95], [AU, eR], [AU + eR * 0.72, eR * 0.7], [AU + eR, 0]], 12, 9), { c: skin, pbr: SKIN, uv: ch.tattoo ? R_TATTOO : null }); ua = b.mesh('upperArm'); }
      torso.add(ua); H.upper.push(ua);
      if (longS) fa = new T.Object3D();
      else {
        b = new Builder();
        b.add(limb(AF, [[0, eR], [0.25, eR * 1.04], [0.7, wR * 1.12], [1, wR]], 12, function (v, t) { v.x *= 1 - 0.14 * sstep(0.5, 1, t); }), { c: skin, pbr: SKIN, uv: ch.tattoo ? R_TATTOO : null });
        if (i === 1 && ch.wrist !== false && !ch.glove) b.add(tor(wR + 0.004, 0.0055, 6, 12), { c: '#16161a', pbr: RUB, p: [0, AF - 0.03, 0], r: [PI / 2, 0, 0] });   // pulsera
        if (ch.glove) b.add(lathe([[AF - 0.05, wR + 0.006], [AF - 0.044, wR + 0.011], [AF - 0.01, wR + 0.008], [AF + 0.004, wR + 0.004]], 12, 6), { c: handC, pbr: FAB });      // puño del guante
        fa = b.mesh('foreArm');
      }
      torso.add(fa); H.fore.push(fa);
      var hm = buildHand(i === 0 ? 1 : -1, handC, D.hand); torso.add(hm); H.hand.push(hm);
    }
    return H;
  }

  /* ───────────────────────── skateboard ───────────────────────── */
  function gridSurf(nu, nv, fn, want) {
    var P = [], U = [], I = [], i, j, o = new T.Vector3();
    for (j = 0; j <= nv; j++) for (i = 0; i <= nu; i++) { fn(i / nu, j / nv, o); P.push(o.x, o.y, o.z); U.push(i / nu, j / nv); }
    for (j = 0; j < nv; j++) for (i = 0; i < nu; i++) {
      var a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      I.push(a, c, b, b, c, d);
    }
    var g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(U, 2)); g.setIndex(I); g.computeVertexNormals();
    if (want) {          // orientar las caras hacia `want`
      var n = g.attributes.normal, sum = 0;
      for (i = 0; i < n.count; i++) sum += n.getX(i) * want[0] + n.getY(i) * want[1] + n.getZ(i) * want[2];
      if (sum < 0) flipFaces(g);
    }
    return g;
  }
  var DECK = { L: 0.405, W: 0.104, zs: 0.275, zk: 0.235, th: 0.0115, truck: 0.19, wheelR: 0.03 };
  function deckHalf(z) { var az = Math.abs(z); return az < DECK.zs ? DECK.W : DECK.W * Math.pow(Math.max(0, 1 - Math.pow((az - DECK.zs) / (DECK.L - DECK.zs), 2.2)), 0.5); }
  function deckY(u, z) { var az = Math.abs(z), d = Math.max(0, az - DECK.zk), kick = 0.052 * Math.pow(d / (DECK.L - DECK.zk), 1.75) * (z < 0 ? 1.0 : 1.08); return kick + 0.011 * u * u * (1 - 0.6 * sstep(DECK.zk, DECK.L, az)); }
  function buildBoard() {
    var g = new T.Group(); g.name = 'board';
    var b = new Builder(), L = DECK.L, th = DECK.th, i, s, x;
    var top = function (u, v, o) { var z = -L + 2 * L * v, uu = u * 2 - 1; o.set(uu * deckHalf(z), deckY(uu, z) + th / 2, z); };
    var bot = function (u, v, o) { var z = -L + 2 * L * v, uu = u * 2 - 1; o.set(uu * deckHalf(z) * 0.985, deckY(uu, z) - th / 2, z); };
    b.add(gridSurf(8, 36, top, [0, 1, 0]), { c: '#19191b', pbr: [0.97, 0], uv: R_GRIP });
    b.add(gridSurf(8, 36, bot, [0, -1, 0]), { c: RED, pbr: [0.42, 0], uv: R_DECK });
    for (s = -1; s <= 1; s += 2) {      // canto de madera (capas de maple)
      (function (s) {
        b.add(gridSurf(36, 2, function (u, v, o) { var z = -L + 2 * L * u, hw = deckHalf(z), k = 1 + 0.012 * Math.sin(PI * v); o.set(s * hw * (1 - 0.015 * v) * k, deckY(s, z) + th / 2 - th * v, z); }, [s, 0, 0]),
          { c: function (v, c, u, vv) { c.set(vv > 0.25 && vv < 0.75 ? '#c79a62' : '#e2c392'); }, pbr: [0.6, 0] });
      })(s);
    }
    // tornillos
    for (s = -1; s <= 1; s += 2) for (i = 0; i < 4; i++) {
      x = (i & 1 ? 1 : -1) * 0.021; var bz = s * DECK.truck + (i < 2 ? 1 : -1) * 0.027;
      b.add(cyl(0.0042, 0.0042, 0.0018, 6), { c: '#b9bec6', pbr: METAL, p: [x, deckY(x / DECK.W, bz) + th / 2 + 0.0006, bz] });
    }
    // trucks
    var wy = DECK.wheelR - BOARD_Y, steel = '#c4c8cf';
    for (s = -1; s <= 1; s += 2) {
      var z = s * DECK.truck, by = -th / 2;
      b.add(rbox(0.06, 0.007, 0.088, 0.003, 1), { c: '#1c1c20', pbr: RUB, p: [0, by - 0.0035, z] });                        // elevador
      b.add(rbox(0.056, 0.009, 0.08, 0.004, 1), { c: steel, pbr: METAL, p: [0, by - 0.011, z] });                          // base
      var hang = lathe([[-0.094, 0.0045], [-0.078, 0.0048], [-0.074, 0.0095], [-0.04, 0.0115], [-0.012, 0.017], [0.012, 0.017], [0.04, 0.0115], [0.074, 0.0095], [0.078, 0.0048], [0.094, 0.0045]], 10, 14);
      hang.rotateZ(PI / 2);
      b.add(hang, { c: steel, pbr: METAL, p: [0, wy, z] });
      b.add(sculpt(sph(1, 12, 8), function (v) { v.x *= 0.024; v.y *= 0.022; v.z *= 0.02; }), { c: steel, pbr: METAL, p: [0, wy + 0.014, z - s * 0.006] });   // cuerpo del hanger
      b.add(cyl(0.0125, 0.014, 0.014, 12), { c: RED, pbr: RUB, p: [0, by - 0.024, z - s * 0.012], r: [-s * 0.45, 0, 0] });   // bushing
      b.add(cyl(0.0052, 0.0052, 0.05, 8), { c: '#8d939c', pbr: METAL, p: [0, by - 0.03, z - s * 0.014], r: [-s * 0.45, 0, 0] });   // kingpin
      b.add(ell(0.008, 0.005, 0.008, 8, 6), { c: '#8d939c', pbr: METAL, p: [0, by - 0.052, z - s * 0.0245] });
    }
    g.add(b.mesh('deck'));
    // ruedas: un mesh por eje, giran
    var wheels = [];
    for (s = -1; s <= 1; s += 2) {
      var wb = new Builder();
      for (x = -1; x <= 1; x += 2) {
        var wg = lathe([[-0.0165, 0.011], [-0.017, 0.022], [-0.0135, 0.0285], [-0.006, 0.03], [0.006, 0.03], [0.0135, 0.0285], [0.017, 0.022], [0.0165, 0.011]], 16, 10);
        wg.rotateZ(PI / 2);
        wb.add(wg, { c: '#f3efe4', pbr: [0.5, 0], p: [x * 0.079, 0, 0] });
        wb.add(cyl(0.0125, 0.0125, 0.03, 12), { c: '#2a2a2e', pbr: METAL, p: [x * 0.079, 0, 0], r: [0, 0, PI / 2] });
        wb.add(cyl(0.0058, 0.0058, 0.006, 6), { c: '#9a9ea6', pbr: METAL, p: [x * 0.099, 0, 0], r: [0, 0, PI / 2] });
        wb.add(ell(0.0012, 0.0045, 0.0045, 6, 5), { c: RED, pbr: RUB, p: [x * 0.0958, 0.0185, 0] });                          // marca que deja ver el giro
        wb.add(ell(0.0012, 0.0045, 0.0045, 6, 5), { c: RED, pbr: RUB, p: [x * 0.0958, -0.0185, 0] });
      }
      var wm = wb.mesh('wheels'); wm.position.set(0, wy, s * DECK.truck); g.add(wm); wheels.push(wm);
    }
    return { group: g, wheels: wheels };
  }

  /* ───────────────────────── BMX ───────────────────────── */
  // pegatina curva sobre un tubo: s a lo largo (de A a C), w alrededor, centrada en el costado `side` (±1 en X)
  function tubeDecal(b, A, C, r, side, uvr, f0, f1, o) {
    var a = new T.Vector3(A[0], A[1], A[2]), c = new T.Vector3(C[0], C[1], C[2]), ax = c.clone().sub(a).normalize();
    var sd = new T.Vector3(side, 0, 0), up = new T.Vector3().crossVectors(ax, sd).normalize(); if (up.y < 0) up.negate();
    var ang = 1.25, g = gridSurf(1, 6, function (u, v, out) {
      var w = (v * 2 - 1) * ang, t = lerp(f0, f1, u);
      out.copy(a).lerp(c, t).addScaledVector(sd, Math.cos(w) * r).addScaledVector(up, Math.sin(w) * r);
    }, [side, 0, 0]);
    // que el texto se lea de izquierda a derecha desde ese costado
    var uv = g.attributes.uv, right = new T.Vector3(0, 0, -side), flipU = ax.dot(right) < 0, i;
    for (i = 0; i < uv.count; i++) uv.setXY(i, flipU ? 1 - uv.getX(i) : uv.getX(i), uv.getY(i));
    b.add(g, { c: o.c, pbr: o.pbr, uv: uvr });
  }
  function buildWheel(R) {
    var b = new Builder(), k, black = '#161618';
    var tire = tor(R - 0.028, 0.028, 8, 30); tire.rotateY(PI / 2);
    b.add(tire, { c: function (v, c) { var rr = Math.sqrt(v.y * v.y + v.z * v.z); c.set(rr < R - 0.03 && rr > R - 0.049 && Math.abs(v.x) > 0.012 ? '#b8935f' : black); }, pbr: RUB });
    for (k = 0; k < 32; k++) {
      var a = k * TAU / 32, ox = (k & 1 ? 1 : -1) * 0.011;
      b.add(rbox(0.02, 0.007, 0.022, 0.0025, 1), { c: '#222226', pbr: RUB, p: [ox, Math.cos(a) * (R - 0.0018), Math.sin(a) * (R - 0.0018)], r: [a, 0, 0] });
    }
    var rim = tor(R - 0.064, 0.0125, 6, 24); rim.rotateY(PI / 2); rim.scale(1.5, 1, 1);
    b.add(rim, { c: RED, pbr: PAINT });
    var hub = lathe([[-0.046, 0.007], [-0.034, 0.0075], [-0.031, 0.024], [-0.027, 0.024], [-0.022, 0.014], [0.022, 0.014], [0.027, 0.024], [0.031, 0.024], [0.034, 0.0075], [0.046, 0.007]], 8, 9); hub.rotateZ(PI / 2);
    b.add(hub, { c: '#c4c8cf', pbr: METAL });
    for (k = 0; k < 24; k++) {
      var sd = k & 1 ? 1 : -1, a0 = k * TAU / 24, a1 = a0 + sd * 0.62 * ((k >> 1) & 1 ? 1 : -1) * 1.0, rr = R - 0.074;
      rod(b, [sd * 0.029, Math.cos(a0) * 0.022, Math.sin(a0) * 0.022], [sd * 0.004, Math.cos(a1) * rr, Math.sin(a1) * rr], 0.0016, { c: '#d6dae0', pbr: METAL }, 4);
    }
    b.add(cyl(0.004, 0.004, 0.022, 6), { c: RED, pbr: RUB, p: [0, R - 0.082, 0] });      // válvula
    return b.mesh('wheel');
  }
  function buildBike() {
    var g = new T.Group(); g.name = 'bike';
    var R = 0.254, black = '#17171a', steel = '#c4c8cf', chainC = '#3a3a40', frameC = '#131316', i, s;
    var axis = new T.Vector3(0, 0.961, -0.276).normalize();
    var thM = Math.atan2(axis.z, axis.y);
    var Rq = new T.Quaternion().setFromUnitVectors(UPV, axis);
    var Pc = new T.Vector3(0, 0.615, 0.428);
    var Mm = new T.Matrix4().compose(Pc, Rq, new T.Vector3(1, 1, 1)), Mi = Mm.clone().invert();
    function toM(geo) { geo.applyMatrix4(Mi); return geo; }
    function mp(x, y, z) { return new T.Vector3(x, y, z).applyMatrix4(Mi); }
    var FR = { c: frameC, pbr: PAINT }, BK = { c: black, pbr: PAINT }, ST = { c: steel, pbr: METAL };

    var AXR = [0, R, -0.50], AXF = [0, R, 0.53], BB = [0, 0.285, -0.02], ST_T = [0, 0.600, -0.27];
    var dtA = [0, 0.585, 0.436], ttA = [0, 0.64, 0.416];
    // ── cuadro ──
    var b = new Builder();
    rod(b, ttA, ST_T, 0.0175, FR, 14); rod(b, dtA, BB, 0.022, FR, 14); rod(b, BB, [0, 0.625, -0.281], 0.0195, FR, 14);
    rod(b, [0, 0.548, 0.447], [0, 0.682, 0.4085], 0.029, FR, 16);                                           // tubo de dirección
    b.add(tor(0.029, 0.0045, 6, 16), { c: steel, pbr: METAL, p: [0, 0.682, 0.4085], r: [PI / 2 + thM, 0, 0] });
    b.add(tor(0.029, 0.0045, 6, 16), { c: steel, pbr: METAL, p: [0, 0.548, 0.447], r: [PI / 2 + thM, 0, 0] });
    for (s = -1; s <= 1; s += 2) {
      tube(b, [[s * 0.03, BB[1], BB[2] - 0.02], [s * 0.05, 0.272, -0.2], [s * 0.056, R, -0.5]], 0.0125, FR, 10, 10, false);     // vainas
      tube(b, [[s * 0.012, 0.598, -0.262], [s * 0.046, 0.5, -0.34], [s * 0.056, R, -0.5]], 0.0105, FR, 10, 10, false);        // tirantes
      b.add(rbox(0.008, 0.05, 0.052, 0.003, 1), { c: frameC, pbr: PAINT, p: [s * 0.058, R, -0.502] });                       // punteras
      // pegs traseros
      var pg = lathe([[0, 0.0185], [0.006, 0.0195], [0.1, 0.0195], [0.106, 0.0185], [0.108, 0.01]], 14, 10); pg.rotateZ(-s * PI / 2);
      b.add(pg, { c: steel, pbr: METAL, p: [s * 0.064, R, -0.5] });
      b.add(cyl(0.011, 0.011, 0.012, 6), { c: '#8d939c', pbr: METAL, p: [s * 0.172, R, -0.5], r: [0, 0, PI / 2] });
    }
    b.add(sph(0.027, 12, 8), { c: frameC, pbr: PAINT, p: [0, 0.604, -0.272] });
    b.add(sph(0.031, 12, 8), { c: frameC, pbr: PAINT, p: [0, 0.628, 0.42], s: [0.9, 1, 1] }); b.add(sph(0.031, 12, 8), { c: frameC, pbr: PAINT, p: [0, 0.575, 0.438], s: [0.9, 1, 1] });
    b.add(rbox(0.01, 0.06, 0.075, 0.004, 1), { c: frameC, pbr: PAINT, p: [0, 0.596, 0.392], r: [0.45, 0, 0] });                // refuerzo
    b.add(cyl(0.028, 0.028, 0.075, 16), { c: frameC, pbr: PAINT, p: [0, BB[1], BB[2]], r: [0, 0, PI / 2] });                  // caja pedalera
    // asiento + caño
    rod(b, [0, 0.61, -0.275], [0, 0.705, -0.312], 0.0125, BK, 10);
    b.add(tor(0.0195, 0.006, 6, 12), { c: steel, pbr: METAL, p: [0, 0.628, -0.282], r: [PI / 2 - 0.37, 0, 0] });
    b.add(sculpt(sph(1, 18, 12), function (v) { var z = v.z, y = v.y; v.x *= 0.046 * (1 - 0.48 * sstep(-0.2, 1, z)); v.y = y * (y > 0 ? 0.017 : 0.024) + 0.012 * sstep(0.3, 1, z) + 0.01 * sstep(-0.3, -1, z); v.z = z * 0.115; }),
      { c: black, pbr: [0.66, 0], p: [0, 0.728, -0.325], r: [-0.14, 0, 0] });
    for (s = -1; s <= 1; s += 2) {
      var pl = new T.PlaneGeometry(0.075, 0.033); pl.rotateY(s * PI / 2);
      b.add(pl, { c: RED, pbr: [0.66, 0], uv: R_VANSR, p: [s * 0.0475, 0.716, -0.365], r: [0, 0, s * -0.12] });
      // MALIGNO en caño inferior y superior
      tubeDecal(b, dtA, BB, 0.0232, s, R_MLOGO, 0.1, 0.19, FR);
      tubeDecal(b, dtA, BB, 0.0232, s, R_MAL, 0.26, 0.84, FR);
      tubeDecal(b, ttA, ST_T, 0.0187, s, R_MLOGO, 0.38, 0.445, FR);
      tubeDecal(b, ttA, ST_T, 0.0187, s, R_SITE, 0.5, 0.9, FR);
    }
    // cadena + piñón
    rod(b, [0.064, BB[1] + 0.068, BB[2]], [0.064, R + 0.03, -0.5], 0.0045, { c: chainC, pbr: METAL }, 6);
    rod(b, [0.064, BB[1] - 0.068, BB[2]], [0.064, R - 0.03, -0.5], 0.0045, { c: chainC, pbr: METAL }, 6);
    b.add(cyl(0.031, 0.031, 0.008, 14), { c: '#8d939c', pbr: METAL, p: [0.064, R, -0.5], r: [0, 0, PI / 2] });
    var frameGeo = toM(b.build());

    // ── horquilla ──
    b = new Builder();
    for (s = -1; s <= 1; s += 2) {
      tube(b, [[s * 0.046, 0.552, 0.446], [s * 0.05, 0.42, 0.482], [s * 0.052, R, 0.53]], 0.0145, BK, 10, 8, false);
      b.add(rbox(0.008, 0.048, 0.05, 0.003, 1), { c: black, pbr: PAINT, p: [s * 0.055, R, 0.53] });
      var fp = lathe([[0, 0.0185], [0.006, 0.0195], [0.1, 0.0195], [0.106, 0.0185], [0.108, 0.01]], 14, 10); fp.rotateZ(-s * PI / 2);
      b.add(fp, { c: steel, pbr: METAL, p: [s * 0.06, R, 0.53] });
    }
    b.add(rbox(0.125, 0.03, 0.04, 0.012, 2), { c: black, pbr: PAINT, p: [0, 0.548, 0.447], r: [-thM, 0, 0] });
    rod(b, [0, 0.552, 0.4455], [0, 0.71, 0.4], 0.0155, BK, 10);
    var forkGeo = toM(b.build());

    // ── manubrio ──
    b = new Builder();
    b.add(rbox(0.05, 0.05, 0.062, 0.012, 2), { c: black, pbr: PAINT, p: [0, 0.728, 0.4], r: [-thM, 0, 0] });               // stem
    b.add(rbox(0.056, 0.036, 0.03, 0.01, 2), { c: steel, pbr: METAL, p: [0, 0.752, 0.43], r: [-thM, 0, 0] });
    var bar = [[-0.39, 0.955, 0.352], [-0.26, 0.955, 0.36], [-0.2, 0.94, 0.366], [-0.165, 0.9, 0.378], [-0.09, 0.79, 0.413], [-0.05, 0.762, 0.424], [0, 0.757, 0.427], [0.05, 0.762, 0.424], [0.09, 0.79, 0.413], [0.165, 0.9, 0.378], [0.2, 0.94, 0.366], [0.26, 0.955, 0.36], [0.39, 0.955, 0.352]];
    tube(b, bar, 0.0115, BK, 8, 30, false);
    rod(b, [-0.15, 0.878, 0.385], [0.15, 0.878, 0.385], 0.0105, BK, 10);
    for (s = -1; s <= 1; s += 2) {
      var gp = sculpt(lathe([[0, 0.02], [0.004, 0.0215], [0.008, 0.0165], [0.07, 0.0165], [0.13, 0.0165], [0.134, 0.019], [0.138, 0.012], [0.139, 0]], 10, 22), function (v) { var k = 1 + 0.06 * Math.sin(v.y * 240) * sstep(0.01, 0.02, v.y) * sstep(0.132, 0.125, v.y); v.x *= k; v.z *= k; });
      gp.rotateZ(-s * PI / 2); gp.rotateY(s * -0.06);
      b.add(gp, { c: RED, pbr: RUB, p: [s * 0.262, 0.955, 0.36] });
    }
    var barGeo = toM(b.build());

    var steerPivot = new T.Group(); steerPivot.position.copy(Pc); steerPivot.quaternion.copy(Rq); g.add(steerPivot);
    var steer = new T.Group(); steerPivot.add(steer);
    var mk = function (geo, n) { var m = new T.Mesh(geo, material()); m.castShadow = true; m.name = n; return m; };
    steer.add(mk(forkGeo, 'fork'));
    var fwheel = new T.Group(); fwheel.position.copy(mp(AXF[0], AXF[1], AXF[2])); steer.add(fwheel); fwheel.add(buildWheel(R));
    var bars = new T.Group(); bars.name = 'bars'; steer.add(bars); bars.add(mk(barGeo, 'barsMesh'));

    var whipPivot = new T.Group(); whipPivot.position.copy(Pc); whipPivot.quaternion.copy(Rq); g.add(whipPivot);
    var whip = new T.Group(); whip.name = 'frame'; whipPivot.add(whip);
    whip.add(mk(frameGeo, 'frameMesh'));
    var rwheel = new T.Group(); rwheel.position.copy(mp(AXR[0], AXR[1], AXR[2])); whip.add(rwheel); rwheel.add(buildWheel(R));
    var crank = new T.Group(); crank.position.copy(mp(BB[0], BB[1], BB[2])); whip.add(crank);
    b = new Builder();
    var CL = 0.168;
    tube(b, [[0.05, 0, 0], [0.082, 0, 0.03], [0.086, 0, CL]], 0.0125, ST, 8, 8); tube(b, [[-0.05, 0, 0], [-0.082, 0, -0.03], [-0.086, 0, -CL]], 0.0125, ST, 8, 8);
    b.add(cyl(0.011, 0.011, 0.19, 8), { c: steel, pbr: METAL, r: [0, 0, PI / 2] });
    var ring = lathe([[-0.003, 0.03], [-0.004, 0.066], [0, 0.07], [0.004, 0.066], [0.003, 0.03]], 22, 8); ring.rotateZ(PI / 2);
    b.add(ring, { c: '#1d1d20', pbr: METAL, p: [0.064, 0, 0] });
    for (i = 0; i < 18; i++) { var ta = i * TAU / 18; b.add(rbox(0.006, 0.01, 0.009, 0.002, 1), { c: '#1d1d20', pbr: METAL, p: [0.064, Math.cos(ta) * 0.072, Math.sin(ta) * 0.072], r: [ta, 0, 0] }); }
    for (i = 0; i < 5; i++) { var ha = i * TAU / 5; b.add(cyl(0.011, 0.011, 0.0085, 8), { c: RED, pbr: PAINT, p: [0.064, Math.cos(ha) * 0.046, Math.sin(ha) * 0.046], r: [0, 0, PI / 2] }); }
    crank.add(b.mesh('crank'));
    var pedals = [];
    for (i = 0; i < 2; i++) {
      s = i === 0 ? 1 : -1;
      b = new Builder();
      b.add(rbox(0.1, 0.02, 0.092, 0.007, 2), { c: '#232327', pbr: [0.5, 0.1] });
      b.add(rbox(0.07, 0.022, 0.03, 0.006, 1), { c: RED, pbr: PAINT });
      for (var px = -1; px <= 1; px += 2) for (var pz = -1; pz <= 1; pz += 2) { b.add(cyl(0.003, 0.003, 0.026, 5), { c: '#9a9ea6', pbr: METAL, p: [px * 0.038, 0, pz * 0.034] }); }
      var pd = b.mesh('pedal');
      pd.position.set(s * 0.14, 0, s * CL); crank.add(pd); pedals.push(pd);
    }
    var gripLocal = [mp(0.332, 0.955, 0.356), mp(-0.332, 0.955, 0.356)];
    return { group: g, steer: steer, bars: bars, fwheel: fwheel, whip: whip, rwheel: rwheel, crank: crank, pedals: pedals, gripLocal: gripLocal, thM: thM, R: R, pedalY: 0.012 };
  }

  /* ───────────────────────── IK de 2 huesos ───────────────────────── */
  var _ikd = new T.Vector3(), _ikp = new T.Vector3(), _pb = new T.Vector3(), _px = new T.Vector3(), _pz = new T.Vector3(), _pm = new T.Matrix4();
  function ik(J, F, a, b, pole, K, E) {
    _ikd.subVectors(F, J);
    var L = _ikd.length();
    if (L < 1e-6) { _ikd.set(0, -1, 0); L = 0; } else _ikd.multiplyScalar(1 / L);
    var maxL = a + b - 0.004, minL = Math.abs(a - b) + 0.03;
    var Lc = L > maxL ? maxL : (L < minL ? minL : L);
    E.copy(J).addScaledVector(_ikd, Lc);
    var x = (a * a - b * b + Lc * Lc) / (2 * Lc);
    var h = Math.sqrt(Math.max(0, a * a - x * x));
    _ikp.copy(pole).addScaledVector(_ikd, -pole.dot(_ikd));
    if (_ikp.lengthSq() < 1e-8) { _ikp.set(1, 0, 0).addScaledVector(_ikd, -_ikd.x); if (_ikp.lengthSq() < 1e-8) _ikp.set(0, 0, 1); }
    _ikp.normalize();
    K.copy(J).addScaledVector(_ikd, x).addScaledVector(_ikp, h);
  }
  // hueso de A a B (+Y local), con el +Z local orientado hacia `ref` (evita que el miembro gire sobre su eje)
  function placeBone(m, A, B, ref) {
    m.position.copy(A); _pb.subVectors(B, A);
    var l = _pb.length(); if (l < 1e-6) return;
    _pb.multiplyScalar(1 / l);
    _pz.copy(ref).addScaledVector(_pb, -ref.dot(_pb));
    if (_pz.lengthSq() < 1e-8) { _pz.set(0, 0, 1).addScaledVector(_pb, -_pb.z); if (_pz.lengthSq() < 1e-8) _pz.set(1, 0, 0); }
    _pz.normalize(); _px.crossVectors(_pb, _pz);
    _pm.makeBasis(_px, _pb, _pz); m.quaternion.setFromRotationMatrix(_pm);
  }
  function chainMatrix(obj, top, out) {
    out.copy(obj.matrix);
    var p = obj.parent;
    while (p && p !== top) { out.premultiply(p.matrix); p = p.parent; }
    return out;
  }

  /* ───────────────────────── sombra de contacto + chispas ───────────────────────── */
  var BLOB = null;
  function blobTex() {
    if (BLOB) return BLOB;
    var c = document.createElement('canvas'); c.width = c.height = 64;
    var g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(0,0,0,0.7)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.32)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    BLOB = new T.CanvasTexture(c);
    return BLOB;
  }
  function makeBlob(scene) {
    var geo = new T.PlaneGeometry(1, 1); geo.rotateX(-PI / 2);
    var mat = new T.MeshBasicMaterial({ map: blobTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    var m = new T.Mesh(geo, mat); m.renderOrder = 2; m.frustumCulled = false; scene.add(m);
    return m;
  }
  function makeSparks(scene, rnd) {
    var N = 56, pos = new Float32Array(N * 3), colr = new Float32Array(N * 3), vel = new Float32Array(N * 3), life = new Float32Array(N), i;
    for (i = 0; i < N; i++) pos[i * 3 + 1] = -999;
    var geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(pos, 3));
    geo.setAttribute('color', new T.BufferAttribute(colr, 3));
    var mat = new T.PointsMaterial({ size: 0.07, vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false, sizeAttenuation: true });
    var pts = new T.Points(geo, mat); pts.frustumCulled = false; scene.add(pts);
    var head = 0;
    return {
      points: pts,
      emit: function (x, y, z, vx, vy, vz) {
        var k = head; head = (head + 1) % N;
        pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
        vel[k * 3] = vx; vel[k * 3 + 1] = vy; vel[k * 3 + 2] = vz;
        life[k] = 0.3 + rnd() * 0.35;
      },
      update: function (dt) {
        for (var k = 0; k < N; k++) {
          if (life[k] > 0) {
            life[k] -= dt; vel[k * 3 + 1] -= 9 * dt;
            pos[k * 3] += vel[k * 3] * dt; pos[k * 3 + 1] += vel[k * 3 + 1] * dt; pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
            var f = clamp(life[k] * 2.4, 0, 1);
            colr[k * 3] = f; colr[k * 3 + 1] = f * 0.62; colr[k * 3 + 2] = f * 0.18;
          } else { colr[k * 3] = colr[k * 3 + 1] = colr[k * 3 + 2] = 0; pos[k * 3 + 1] = -999; }
        }
        geo.attributes.position.needsUpdate = true; geo.attributes.color.needsUpdate = true;
      },
      dispose: function () { if (pts.parent) pts.parent.remove(pts); geo.dispose(); mat.dispose(); }
    };
  }

  /* ───────────────────────── RIDER: animación ───────────────────────── */
  // canales de pose con resorte de 2.º orden: [rigidez, amortiguación relativa]
  var CH = {
    drop: [430, 0.82], hx: [300, 0.85], hy: [430, 0.82], hz: [300, 0.85],
    pitch: [230, 0.72], twist: [190, 0.7], roll: [220, 0.75], hipYaw: [210, 0.9], hipRoll: [240, 0.8], hipPitch: [240, 0.8],
    headP: [220, 0.8], headY: [150, 0.85],
    lx: [150, 0.52], ly: [150, 0.52], lz: [150, 0.52], rx: [150, 0.52], ry: [150, 0.52], rz: [150, 0.52],
    ffx: [1100, 1], ffy: [1100, 1], ffz: [1100, 1], ffp: [600, 1], ffw: [320, 1],
    bfx: [1100, 1], bfy: [1100, 1], bfz: [1100, 1], bfp: [600, 1], bfw: [320, 1],
    push: [300, 1], curlL: [300, 1], curlR: [300, 1], gripL: [900, 1], gripR: [900, 1], pedL: [600, 1], pedR: [600, 1],
    bx: [700, 1], by: [700, 1], bz: [700, 1], bpitch: [520, 0.8], broll: [320, 1], byaw: [320, 1], steer: [220, 0.9],
    grab: [260, 0.9], flx: [260, 0.85], fly: [260, 0.85], flz: [260, 0.85], frx: [260, 0.85], fry: [260, 0.85], frz: [260, 0.85]
  };
  var CHK = Object.keys(CH);
  var GRAV = 22;

  function create(scene, o) {
    o = o || {};
    var vehicle = o.vehicle === 'bmx' ? 'bmx' : 'skate';
    var isB = vehicle === 'bmx';
    var outfit = getOutfit(o.outfitId);
    var cfg0 = global.VS_CONFIG;
    var site0 = o.site;
    if (!site0 && cfg0 && typeof cfg0.siteFor === 'function') { try { site0 = cfg0.siteFor(o.countryId); } catch (e) { site0 = null; } }
    if (site0 && typeof site0 === 'object') site0 = site0.site || site0.url;
    site0 = String(site0 || 'www.vans.com.ar').replace(/^https?:\/\//, '').replace(/\/$/, '');
    if (!/^www\./.test(site0) && site0.split('.').length <= 3) site0 = 'www.' + site0;
    setSite(site0);
    var ch = normChar(o.character, outfit, vehicle);
    if (o.helmet === false && ch.hat === 'helmet') { ch.hat = 'cap'; ch.hatColor = '#0e0e10'; ch.capBack = false; }   // menús / giratorio: gorra negra con la M
    ch._shoe = outfit.shoe;
    ch._platform = (ch.platform != null ? !!ch.platform : ch.gender === 'female') && !isB;
    ch._shoeOpts = { color: outfit.shoeColor, accent: outfit.shoeAccent };
    var rnd = rng(hashStr(String(ch.id || ch.name || 'rider') + '|' + vehicle));

    var root = new T.Group(); root.name = 'VS_Rider_' + vehicle;
    var tilt = new T.Group(); tilt.name = 'tilt'; tilt.rotation.order = 'YXZ'; root.add(tilt);
    var human = buildHuman(ch, isB), DM = human.dim;
    var hips = human.hips, torso = human.torso, head = human.head;
    var LEG = DM.leg, ARM_U = DM.armU, ARM_F = DM.armF, HIP_X = DM.hipX, HIP_Y = DM.hipY, SH_X = DM.shX, SH_Y = DM.shY;
    tilt.add(hips);
    var veh = isB ? buildBike() : buildBoard();
    tilt.add(veh.group);
    var vg = veh.group;
    vg.rotation.order = isB ? 'YXZ' : 'XZY';
    scene.add(root);
    var blob = makeBlob(scene);
    var sparks = makeSparks(scene, rnd);
    var ankL = shoeAnkle(ch._shoe, ch._platform);
    var STAND = 2 * LEG - HIP_Y - 0.012;

    // estado
    var S = {
      time: 0, init: false, pHeading: 0, pSpeed: 0, lastAirVy: 0, prevAir: false, prevGrind: false, prevPitch: 0, airT: 0, omega: 0, accel: 0,
      sq: 0, sqv: 0, pushPh: 0, pushOn: 0, groundY: 0, takeY: 0, takeVy: 0, pop: 0, lagY: 0,
      trickKey: '', trickDir: 1, dirTog: 1, crank: 0, manualW: 0, wheel: 0,
      tPitch: 0, tRoll: 0, followYaw: 0, sparkAcc: 0, px: 0, pz: 0, vx: 0, vz: 0,
      bailU: 0, bailPrev: 0, bailSide: 1, bailFast: 1, bailD: 1, bailDirX: 0, bailDirZ: 1, bailAx: 0, bailAz: 0, bailYaw: 0, b0y: 0.85,
      offX: 0, offZ: 0, wB: 0, bodyYaw: 0, seedA: rnd() * 10, seedB: rnd() * 10,
      blinkT: 1 + rnd() * 2, blinkP: 0, grinT: 0, landT: 0, breath: 0
    };
    var FX = { shut: 0, up: 0, down: 0, open: 0, smile: 0 };
    var D = {};
    var P = {}, V = {}, TP = {}, k;
    for (k = 0; k < CHK.length; k++) { P[CHK[k]] = 0; V[CHK[k]] = 0; TP[CHK[k]] = 0; }
    var BT = { roll: 0, yaw: 0, whip: 0, bars: 0, rollOn: false, yawOn: false, whipOn: false, barsOn: false, follow: 0, tail: 0 };
    var B = { roll: 0, yaw: 0, whip: 0, bars: 0 };
    var pushFoot = new T.Vector3(), pushPitch = 0;
    var swayS = human.sway.map(function () { return { x: 0, vx: 0, z: 0, vz: 0 }; });

    // temporales
    var v1 = new T.Vector3(), v2 = new T.Vector3(), v3 = new T.Vector3(), vK = new T.Vector3(), vE = new T.Vector3(), vR = new T.Vector3();
    var qA = new T.Quaternion(), qB = new T.Quaternion(), qC = new T.Quaternion(), eA = new T.Euler();
    var mA = new T.Matrix4(), mI = new T.Matrix4();
    var hp = new T.Vector3(), hq = new T.Quaternion(), hqi = new T.Quaternion();
    var ankle = [new T.Vector3(), new T.Vector3()], footQ = [new T.Quaternion(), new T.Quaternion()], deckFoot = [new T.Vector3(), new T.Vector3()];
    var hand = [new T.Vector3(), new T.Vector3()];
    var poleLeg = isB ? [new T.Vector3(0.32, 0, 1), new T.Vector3(-0.32, 0, 1)] : [new T.Vector3(0.3, 0, 1), new T.Vector3(-0.3, 0, 1)];
    var poleArm = [new T.Vector3(0.75, -0.3, -0.6), new T.Vector3(-0.75, -0.3, -0.6)];
    var vPos = new T.Vector3(), vQuat = new T.Quaternion();
    var bh = { pos: new T.Vector3(), quat: new T.Quaternion(), feet: [new T.Vector3(), new T.Vector3()], hands: [new T.Vector3(), new T.Vector3()], tp: 0, tr: 0, hpch: 0, vp: new T.Vector3(), vq: new T.Quaternion(), grip: 0, ped: 0 };

    /* ── derivados por frame ── */
    function derive(st, dt) {
      var d = D;
      d.air = !st.grounded && !st.grinding;
      d.grind = !!st.grinding;
      d.bail = st.bail || 0;
      d.speed = st.speed || 0; d.speedAbs = Math.abs(d.speed); d.speedN = clamp(d.speedAbs / 12, 0, 1);
      var tr = st.trick;
      d.kind = tr ? (tr.kind || '') : ''; d.gtype = tr && tr.grindType ? String(tr.grindType) : ''; d.name = tr && tr.name ? String(tr.name) : ''; d.t = tr ? clamp(tr.t || 0, 0, 1) : 0;
      d.manual = !!st.manual && !!st.grounded && !st.grinding;
      d.lean = clamp(st.lean || 0, -1, 1); d.vy = st.vy || 0;
      d.crouch = clamp(st.crouch || st.jumpCharge || 0, 0, 1);
      var drv = st.drive != null ? st.drive : (st.input && st.input.drive != null ? st.input.drive : null);
      d.driveIn = drv;
      var hd = st.heading || 0, x = st.x || 0, z = st.z || 0;
      if (!S.init) { S.pHeading = hd; S.pSpeed = d.speed; S.groundY = st.y || 0; S.prevAir = d.air; S.px = x; S.pz = z; S.airT = d.air ? 1 : 0; }
      S.omega = damp(S.omega, angDiff(S.pHeading, hd) / dt, 20, dt);
      S.accel = damp(S.accel, clamp((d.speed - S.pSpeed) / dt, -30, 30), 8, dt);
      S.vx = damp(S.vx, (x - S.px) / dt, 14, dt); S.vz = damp(S.vz, (z - S.pz) / dt, 14, dt);
      S.px = x; S.pz = z;
      d.omega = S.omega; d.accel = S.accel;
      d.driving = !!st.grounded && !st.grinding && !d.bail && d.speed > 0.3 && (d.driveIn != null ? d.driveIn > 0.2 : S.accel > -0.35);
      S.pHeading = hd;
      var key = d.kind + '|' + d.name;
      if (key !== S.trickKey) {
        S.trickKey = key;
        if (d.kind) { if (Math.abs(d.lean) > 0.2) S.trickDir = d.lean > 0 ? 1 : -1; else { S.dirTog = -S.dirTog; S.trickDir = S.dirTog; } }
      }
      d.dir = S.trickDir;
      // despegue / aterrizaje
      if (d.air && !S.prevAir && S.init) {
        S.airT = 0; S.takeY = st.y || 0; S.takeVy = d.vy;
        S.pop = d.bail ? 0 : (S.prevGrind ? (d.vy > 1.5 ? 2 : 0) : (d.vy > 4.2 && Math.abs(S.prevPitch) < 0.1 ? 1 : 0));
      }
      if (d.air) { S.airT += dt; S.lastAirVy = d.vy; }
      if (S.prevAir && !d.air && !d.bail) { S.sqv += clamp(-S.lastAirVy / 6.5, 0.15, 1.15) * 8.5; S.landT = 0.75; S.landHard = clamp((-S.lastAirVy - 7.5) / 5, 0, 1); if (S.airT > 0.3 && !d.grind) S.grinT = 1.2; }
      if (S.landT > 0) S.landT -= dt; if (S.grinT > 0) S.grinT -= dt;
      d.wobL = S.landT > 0 ? wob(S.time * 3.4, S.seedB) * (S.landT / 0.75) : 0;
      d.landK = S.landT > 0 ? Math.sin(PI * clamp(1 - S.landT / 0.75, 0, 1)) : 0;
      if (d.grind && !S.prevGrind) S.grindT = 0; if (d.grind) S.grindT = (S.grindT || 0) + dt;
      d.lock = d.grind ? Math.exp(-5 * S.grindT) : 0;
      S.sqv += (-260 * S.sq - 17 * S.sqv) * dt; S.sq += S.sqv * dt; S.sq = clamp(S.sq, -0.05, 0.42);
      d.sq = S.sq;
      if (!d.air) { S.groundY = st.y || 0; S.pop = 0; }
      // tiempo estimado hasta tocar el piso
      var h = Math.max(0, (st.y || 0) - S.groundY);
      d.tLand = d.air ? (d.vy + Math.sqrt(d.vy * d.vy + 2 * GRAV * h)) / GRAV : 0;
      // retraso visual del despegue: el cuerpo se agacha y recién después sube (anticipación)
      if (d.air && S.pop === 1 && !d.bail) S.lagY = Math.max(0, (st.y || 0) - S.takeY) * (1 - sstep(0.035, 0.2, S.airT));
      else S.lagY = S.lagY > 0.002 ? damp(S.lagY, 0, 28, dt) : 0;
      // caída: fijar variante, dirección y distancia de la rodada al empezar
      if (d.bail > 0 && S.bailPrev <= 0) {
        var sp = Math.sqrt(S.vx * S.vx + S.vz * S.vz), fx = Math.sin(hd), fz = Math.cos(hd);
        if (sp > 0.8) { S.bailDirX = S.vx / sp; S.bailDirZ = S.vz / sp; } else { var sg = d.speed < 0 ? -1 : 1; S.bailDirX = fx * sg; S.bailDirZ = fz * sg; }
        var vv = Math.max(sp, d.speedAbs), bn = st.bailN;
        if (bn && (bn.x || bn.z)) {
          // chocó contra algo: la rodada rebota hacia afuera del obstáculo (nunca termina metido en la rampa o la pared)
          var bvx = S.bailDirX * vv, bvz = S.bailDirZ * vv, bdn = bvx * bn.x + bvz * bn.z;
          if (bdn < 0) { bvx -= 1.45 * bdn * bn.x; bvz -= 1.45 * bdn * bn.z; }
          bvx += bn.x * 1.2; bvz += bn.z * 1.2;
          var bl = Math.sqrt(bvx * bvx + bvz * bvz) || 1; S.bailDirX = bvx / bl; S.bailDirZ = bvz / bl; vv = Math.min(vv, 1.7);
        }
        S.bailYaw = angDiff(hd, Math.atan2(S.bailDirX, S.bailDirZ));
        S.bailD = clamp(vv * 0.85, 0.3, 2.4); S.bailFast = vv > 1.5 ? 1 : 0;
        S.bailSide = rnd() < 0.5 ? -1 : 1; S.bailVar = (st.bailVar != null ? st.bailVar : (rnd() < 0.4 ? 1 : 0));
        S.bailAx = x + (S.offX || 0); S.bailAz = z + (S.offZ || 0);
        S.b0y = hips.position.y || 0.85; S.sq = 0; S.sqv = 0;
      }
      S.bailPrev = d.bail;
      S.bailU = d.bail > 0 ? clamp(d.bail, 0, 1) : 0;
      S.wB = d.bail > 0 ? sstep(0, 0.07, S.bailU) * (1 - sstep(0.9, 1.0, S.bailU)) : 0;
      // corrimiento visual (el cuerpo sigue de largo aunque la simulación frene)
      if (d.bail > 0) {
        var su = S.bailD * eo(Math.min(1, S.bailU / 0.72));
        S.offX = S.bailAx + S.bailDirX * su - x; S.offZ = S.bailAz + S.bailDirZ * su - z;
      } else if (S.offX || S.offZ) {
        var ol = Math.sqrt(S.offX * S.offX + S.offZ * S.offZ), mv = Math.sqrt(S.vx * S.vx + S.vz * S.vz) * dt * 0.85 + 0.35 * dt + ol * 1.2 * dt;
        if (ol <= mv || ol > 6) { S.offX = 0; S.offZ = 0; } else { S.offX *= (ol - mv) / ol; S.offZ *= (ol - mv) / ol; }
      }
      S.prevAir = d.air; S.prevGrind = d.grind; S.prevPitch = st.pitch || 0; S.pSpeed = d.speed;
    }

    function setDefaults() {
      var t = TP;
      t.roll = 0; t.headP = 0; t.headY = 0; t.hx = 0; t.hz = 0; t.hy = 0; t.hipYaw = 0; t.hipRoll = 0; t.hipPitch = 0;
      t.ffx = t.ffy = t.ffz = t.ffp = t.bfx = t.bfy = t.bfz = t.bfp = 0; t.ffw = 0.32; t.bfw = -0.06; t.push = 0;
      t.curlL = t.curlR = 0.35; t.gripL = t.gripR = isB ? 1 : 0; t.pedL = t.pedR = 1; t.grab = 0;
      t.flx = 0.17; t.frx = -0.17; t.fly = t.fry = -0.52; t.flz = t.frz = -0.12;
      t.bx = 0; t.by = isB ? 0 : BOARD_Y; t.bz = 0; t.bpitch = 0; t.steer = 0;
      BT.roll = 0; BT.yaw = 0; BT.whip = 0; BT.bars = 0; BT.rollOn = BT.yawOn = BT.whipOn = BT.barsOn = false; BT.follow = 0; BT.tail = 0;
    }

    /* ── SKATE: poses objetivo ── */
    function skateTargets(st, dt) {
      var t = TP, bt = BT, d = D, kd = d.kind, tt = d.t, tm = S.time, a = S.airT;
      var breath = Math.sin(tm * 1.9 + S.seedA);
      t.drop = 0.13 + 0.03 * d.speedN; t.pitch = 0.13 + 0.05 * d.speedN; t.twist = 0.42;
      t.lx = 0.19; t.ly = -0.43; t.lz = 0.07; t.rx = 0.2; t.ry = -0.41; t.rz = 0.04;
      var spinning = d.air && Math.abs(d.omega) > 2.2;
      var pushing = false;
      if (d.grind) {
        var slide = d.gtype ? d.gtype === 'boardslide' : (/board|lip|slide|nose|tail/i.test(d.name) && !/50/.test(d.name));
        var five0 = d.gtype === '50';
        var amp = 1 + 1.8 * d.lock, w = wob(tm * 1.7, S.seedA) * amp, w2 = wob(tm * 1.3, S.seedB) * amp;
        t.by = slide ? 0.014 : 0.072;
        bt.yaw = slide ? d.dir * PI / 2 : 0; bt.follow = slide ? 1 : 0;
        bt.roll = 0.06 * w;
        t.bpitch = slide ? 0 : 0.03 * w2;
        t.drop = 0.24 + 0.02 * w2; t.pitch = slide ? 0.2 : 0.16; t.hx = -0.035 * w; t.roll = -0.12 * w; t.hipRoll = 0.05 * w;
        t.lx = 0.4; t.ly = -0.04 + 0.2 * w; t.lz = 0.16; t.rx = 0.42; t.ry = -0.1 - 0.2 * w; t.rz = -0.02;
        t.twist = slide ? 0.1 + 0.1 * w2 : 0.5 + 0.1 * w2;
        t.headP = 0.2; t.curlL = t.curlR = 0.08;
        t.drop += 0.15 * d.lock; t.pitch += 0.12 * d.lock; t.lx += 0.08 * d.lock; t.rx += 0.08 * d.lock;
        if (slide) { t.hz = 0; t.hipYaw = 0; t.lx = 0.46; t.rx = 0.46; t.pitch = 0.14; t.drop += 0.03; }
        if (five0) {      // 5-0: solo el truck de atrás en el caño, nose arriba, peso atrás
          var np5 = 0.3 + 0.05 * w2;
          t.bpitch = -np5; t.by = 0.072 + 0.19 * Math.sin(np5); t.bz = 0.19 * (1 - Math.cos(np5));
          t.hz = -0.12 + 0.03 * w2; t.drop = 0.26; t.pitch = 0.08 - 0.08 * w2; t.twist = 0.5;
          t.lx = 0.42; t.ly = 0.02 + 0.2 * w; t.lz = 0.22; t.rx = 0.44; t.ry = -0.08 - 0.2 * w; t.rz = -0.08;
        }
      } else if (d.air) {
        // postura de aire según la fase: recogido arriba, piernas buscan el piso al caer
        var land = sstep(0.3, 0.07, d.tLand) * (d.vy < 0 ? 1 : 0), rise = clamp(d.vy / 7, 0, 1);
        t.drop = lerp(0.38, 0.12, land); t.pitch = 0.14 + 0.12 * (1 - land) + 0.06 * land;
        t.lx = 0.32; t.ly = -0.1 - 0.14 * land + 0.08 * rise; t.lz = 0.2; t.rx = 0.36; t.ry = -0.2 - 0.12 * land + 0.06 * rise; t.rz = -0.06;
        t.headP = 0.22; t.curlL = t.curlR = 0.1;
        t.ffp = t.bfp = 0;
        if (S.pop && a < 0.55 && !kd) {
          // ollie: chasquido de tail, el pie de adelante raspa hasta la nose y nivela
          var pk = S.pop === 2 ? 0.55 : 1;                      // saliendo de un grind: mismo gesto, más corto y sin apoyo en el piso
          t.bpitch = pk * trk(a, [0, -0.1, 0.04, -0.64, 0.11, -0.58, 0.19, -0.22, 0.27, 0.11, 0.36, 0.03, 0.55, 0]);
          bt.tail = S.pop === 1 ? 1 - sstep(0.09, 0.22, a) : 0;
          t.ffz = pk * trk(a, [0, -0.07, 0.04, -0.06, 0.12, 0.06, 0.2, 0.19, 0.3, 0.14, 0.42, 0.04, 0.55, 0]);
          t.bfz = pk * trk(a, [0, -0.09, 0.08, -0.12, 0.2, -0.06, 0.32, -0.01, 0.42, 0]);
          t.ffp = -0.42 * pk * bump(a, 0.03, 0.24); t.ffx = -0.03 * pk * bump(a, 0.05, 0.25); t.bfp = 0.3 * pk * bump(a, 0.0, 0.12);
          t.ffy = 0.03 * bump(a, 0.12, 0.3); t.bfy = 0.05 * bump(a, 0.1, 0.34);
          t.drop = trk(a, [0, 0.3, 0.04, 0.35, 0.11, 0.07, 0.18, 0.2, 0.28, 0.4, 0.42, 0.42, 0.55, 0.38]);
          t.pitch = trk(a, [0, 0.32, 0.05, 0.38, 0.12, 0.04, 0.22, 0.14, 0.32, 0.26, 0.55, 0.24]);
          t.hz = trk(a, [0, -0.06, 0.06, -0.09, 0.14, -0.03, 0.24, 0.05, 0.4, 0.01, 0.55, 0]);
          t.twist = 0.42 + 0.14 * bump(a, 0.02, 0.3); t.hipRoll = -0.05 * bump(a, 0.02, 0.2);
          var up = trk(a, [0, -0.1, 0.045, -0.3, 0.13, 0.55, 0.22, 1.05, 0.34, 0.9, 0.55, 0.7]);     // brazos: bajan para tomar envión y suben
          t.lx = 0.22 + 0.12 * up; t.ly = -0.38 + 0.36 * up; t.lz = 0.1 + 0.14 * up; t.rx = 0.26 + 0.1 * up; t.ry = -0.38 + 0.24 * up; t.rz = -0.02 - 0.08 * up;
          t.headP = 0.3;
        }
        var catchK = bump(tt, 0.74, 0.92);                       // los pies atrapan la tabla
        if (kd === 'kickflip' || kd === 'heelflip' || kd === 'flip' || kd === 'varial' || kd === 'treflip') {
          var sgn = kd === 'heelflip' ? 1 : -1, e = eio((tt - 0.05) / 0.75);
          bt.roll = sgn * TAU * e; bt.rollOn = true;
          if (kd === 'varial') { bt.yaw = d.dir * PI * e; bt.yawOn = true; }
          if (kd === 'treflip') { bt.yaw = d.dir * TAU * e; bt.yawOn = true; }
          t.bpitch = -0.22 * bump(tt, 0, 0.3) + 0.06 * bump(tt, 0.6, 0.95);
          var gap = env(tt, 0.02, 0.2, 0.62, 0.82) * (kd === 'treflip' ? 1.3 : (kd === 'varial' ? 1.15 : 1));
          t.ffy = 0.2 * gap + 0.04 * bump(tt, 0, 0.3); t.bfy = 0.2 * gap;
          if (kd === 'varial' || kd === 'treflip') { t.bfx = d.dir * 0.22 * bump(tt, 0, 0.4); t.bfp = 0.35 * bump(tt, 0, 0.4); t.twist = 0.42 - d.dir * 0.3 * bump(tt, 0, 0.7); }
          t.ffx = -sgn * 0.24 * bump(tt, 0.0, 0.5); t.ffz = 0.12 * bump(tt, 0.0, 0.5); t.ffp = 0.5 * bump(tt, 0.02, 0.42); t.ffw = 0.32 - sgn * 0.3 * bump(tt, 0, 0.45);
          if (kd !== 'varial' && kd !== 'treflip') t.bfx = sgn * 0.04 * bump(tt, 0.1, 0.6);
          t.drop = 0.3 + 0.05 * gap - 0.07 * catchK - 0.1 * sstep(0.86, 1, tt) * land;
          var sw2 = Math.sin(TAU * e) * 0.12;
          t.lx = 0.3; t.ly = -0.1 + 0.12 * bump(tt, 0, 0.5) - 0.1 * sstep(0.7, 1, tt); t.lz = 0.2 + sw2; t.rx = 0.34; t.ry = -0.2 + 0.06 * bump(tt, 0.2, 0.8) - 0.08 * sstep(0.7, 1, tt); t.rz = -0.1 - sw2;
          t.headP = 0.38; t.pitch = 0.24; t.curlL = t.curlR = 0.02;
        } else if (kd === 'shuvit') {
          var e2 = eio((tt - 0.04) / 0.76);
          bt.yaw = d.dir * PI * e2; bt.yawOn = true;
          bt.roll = 0.14 * Math.sin(PI * e2) * d.dir; bt.rollOn = true;
          t.bpitch = -0.2 * bump(tt, 0, 0.32);
          var gap2 = env(tt, 0.02, 0.2, 0.62, 0.82);
          t.ffy = t.bfy = 0.15 * gap2;
          t.bfx = d.dir * 0.2 * bump(tt, 0.0, 0.42); t.bfp = 0.3 * bump(tt, 0, 0.4); t.bfz = 0.05 * bump(tt, 0, 0.4);
          t.drop = 0.29 + 0.04 * gap2 - 0.07 * catchK - 0.1 * sstep(0.86, 1, tt) * land;
          t.lx = 0.36; t.ly = -0.04; t.lz = 0.18; t.rx = 0.4; t.ry = -0.12; t.rz = -0.08;
          t.twist = 0.42 - d.dir * 0.25 * bump(tt, 0, 0.6);
          t.headP = 0.36; t.curlL = t.curlR = 0.02;
        }
        if (kd === 'grab') {
          // indy: rodillas al pecho, la mano de atrás agarra el canto de la tabla entre los pies
          t.grab = 1; t.drop = 0.52; t.pitch = 0.8; t.roll = -0.3; t.twist = 0.3; t.hipPitch = 0.08;
          t.bpitch = -0.14; bt.roll = -0.2; t.ffy = t.bfy = 0;
          t.lx = 0.42; t.ly = 0.02; t.lz = -0.26; t.rx = 0.1; t.ry = -0.5; t.rz = 0.2;
          t.headP = -0.35; t.curlL = 0.05; t.curlR = 0.95;
        }
        if (spinning || kd === 'spin') {
          // giro: brazos pegados al cuerpo, los hombros y la mirada van adelante del giro
          var om = clamp(d.omega * 0.1, -0.85, 0.85), tuck = clamp(Math.abs(d.omega) / 7, 0, 1);
          t.lx = lerp(t.lx, 0.1, tuck); t.ly = lerp(t.ly, -0.22, tuck); t.lz = lerp(t.lz, 0.26, tuck);
          t.rx = lerp(t.rx, 0.1, tuck); t.ry = lerp(t.ry, -0.26, tuck); t.rz = lerp(t.rz, 0.26, tuck);
          t.drop = Math.max(t.drop, lerp(0.2, 0.13, land));
          t.twist = 0.42 + om; t.headY = clamp(d.omega * 0.12, -0.7, 0.7); t.curlL = t.curlR = 0.7;
        }
        t.drop += 0.2 * d.crouch * (1 - sstep(0, 0.2, a));
      } else {
        // en el piso
        var wantPush = d.driving && !d.manual && Math.abs(d.lean) < 0.75 && (d.speedAbs < 8.3 || (S.time % 3.4) < 1.75);     // a fondo, empuja de a tandas
        S.pushOn = damp(S.pushOn, wantPush ? 1 : 0, wantPush ? 9 : 3.2, dt);
        var idle = d.speedAbs < 0.4;
        if (idle) {
          // parado: un pie en el piso, cuerpo abierto, respira y mira alrededor
          t.push = 1; pushFoot.set(-0.3, 0, -0.1); pushPitch = 0;
          t.drop = 0.055 + 0.008 * breath; t.pitch = 0.05 + 0.01 * breath; t.twist = 0.2; t.hipYaw = 0.5; t.hx = -0.07; t.hz = 0.03;
          t.lx = 0.11; t.ly = -0.47; t.lz = 0.09; t.rx = 0.12; t.ry = -0.46; t.rz = 0.05;
          t.headY = 0.45 * Math.sin(tm * 0.6 + S.seedA) ; t.ffw = 0.7; t.curlL = t.curlR = 0.45;
          S.pushPh = 0.9;
        } else if (S.pushOn > 0.5 || wantPush) {
          // empuje: el pie de atrás baja, apoya adelante, empuja hasta atrás, vuelve por el aire
          pushing = true;
          S.pushPh += dt * (1.2 + 0.05 * Math.min(d.speedAbs, 7));
          var ph = S.pushPh % 1, cz, cy, pp = 0, st0 = 0.4;
          if (ph < st0) { var c = ph / st0; cz = lerp(0.24, -0.5, c * c * (3 - 2 * c) * 0.6 + c * 0.4); cy = 0.045 * sstep(0.78, 1, c); pp = 0.75 * sstep(0.55, 1, c) - 0.25 * sstep(0.25, 0, c); }
          else { var r = (ph - st0) / (1 - st0); cz = lerp(-0.5, 0.24, eio(r)); cy = 0.045 + 0.15 * Math.sin(PI * r) - 0.045 * sstep(0.75, 1, r); pp = 0.75 * (1 - sstep(0, 0.4, r)) - 0.25 * sstep(0.7, 1, r); }
          var stroke = ph < st0 ? Math.sin(PI * ph / st0) : 0;
          t.push = 1; pushFoot.set(-0.27, cy, cz); pushPitch = pp;
          t.hipYaw = 0.78; t.twist = 0.2 - 0.3 * (cz + 0.13); t.ffw = 1.05;
          t.drop = 0.17 + 0.07 * stroke; t.pitch = 0.26 + 0.1 * stroke; t.hz = 0.07; t.hx = -0.06;
          t.lx = 0.2; t.ly = -0.34; t.lz = -0.5 * (cz + 0.13); t.rx = 0.24; t.ry = -0.34; t.rz = 0.55 * (cz + 0.13) + 0.06;
          t.headP = 0.05; t.curlL = t.curlR = 0.55;
        } else {
          // rodando: rodillas que absorben, brazos sueltos; en las curvas el torso y la mirada entran primero
          S.pushPh = 0.9;
          var bobN = Math.sin(tm * 7.3 + S.seedA) * 0.5 + Math.sin(tm * 11.9) * 0.5;
          t.drop = 0.14 + 0.04 * d.speedN + 0.012 * bobN * d.speedN + 0.05 * Math.abs(d.lean);
          t.twist = 0.44 + 0.05 * Math.sin(tm * 1.4) + 0.3 * d.lean;
          t.hx = -0.05 * d.lean; t.roll = 0.1 * d.lean; t.headY = 0.3 * d.lean;
          t.lx = 0.24 + 0.1 * Math.abs(d.lean); t.ly = -0.38 + 0.1 * d.lean + 0.03 * Math.sin(tm * 1.7); t.lz = 0.1;
          t.rx = 0.26 + 0.1 * Math.abs(d.lean); t.ry = -0.37 - 0.1 * d.lean - 0.03 * Math.sin(tm * 1.7); t.rz = 0.02;
          // frena: peso atrás y más agachado; acelera: cuerpo adelante
          var dec = clamp(-d.accel / 7, 0, 1), acc2 = clamp(d.accel / 8, 0, 1);
          t.pitch += 0.08 * acc2 - 0.1 * dec; t.hz = 0.04 * acc2 - 0.07 * dec; t.drop += 0.06 * dec + 0.02 * acc2;
          // tic-tac: girando fuerte a poca velocidad levanta la nose y la va llevando de lado a lado
          var tic = clamp((Math.abs(d.omega) - 1.1) / 1.2, 0, 1) * sstep(4.2, 2.2, d.speedAbs);
          if (tic > 0.01) {
            var ts = Math.sin(tm * 8.5), up2 = Math.max(0, ts);
            t.bpitch = -0.2 * up2 * tic; bt.tail = 0.6; bt.yaw = 0.16 * ts * tic * (d.omega > 0 ? 1 : -1);
            t.hz -= 0.06 * tic; t.twist += 0.3 * ts * tic; t.lx += 0.1 * tic; t.rx += 0.1 * tic; t.ly += 0.12 * ts * tic; t.ry -= 0.12 * ts * tic; t.drop += 0.03 * tic;
          }
        }
        if (d.manual) {
          // manual: nose arriba sobre las ruedas de atrás, peso atrás y brazos que corrigen el equilibrio
          var wm2 = wob(tm * 2.2, S.seedB), wm3 = wob(tm * 1.5, S.seedA);
          S.manS = damp(S.manS || 0, 1, 7, dt); var mL2 = sstep(0.3, 1, S.manS);
          t.push = 0; t.hipYaw = 0; t.bpitch = -(0.29 + 0.07 * wm2) * mL2; bt.tail = 0.6;
          t.hz = -0.13 + 0.035 * wm2; t.drop = 0.2 - 0.03 * wm2; t.pitch = 0.1 - 0.1 * wm2; t.twist = 0.5; t.roll = 0.06 * wm3;
          t.lx = 0.38; t.ly = 0.0 + 0.22 * wm2; t.lz = 0.24 + 0.08 * wm3; t.rx = 0.42; t.ry = -0.1 - 0.22 * wm2; t.rz = -0.1 - 0.08 * wm3;
          t.hipRoll = 0.05 * wm3; t.ffz = 0.03; t.headP = 0.15; t.curlL = t.curlR = 0.1; S.pushOn = 0;
        }
        if (!d.manual) S.manS = 0;
        if (d.crouch > 0) { t.drop += 0.22 * d.crouch; t.pitch += 0.15 * d.crouch; }
      }
      if (d.air || d.grind) S.pushOn = 0;
      // aterrizaje: rodillas y brazos absorben
      t.drop += d.sq; t.pitch += 0.55 * d.sq;
      t.ly -= 0.45 * d.sq; t.ry -= 0.45 * d.sq; t.lx += 0.3 * d.sq; t.rx += 0.3 * d.sq; t.headP += 0.5 * d.sq;
      if (d.landK && !d.air) { var lh = (S.landHard || 0) * d.landK; t.hz += 0.05 * d.landK; t.twist += 0.08 * d.landK; t.drop += 0.1 * lh; t.pitch += 0.22 * lh; t.ly -= 0.2 * lh; t.ry -= 0.24 * lh; t.lz += 0.1 * lh; t.headP += 0.15 * lh; }
      if (d.wobL && !d.air) { t.hipRoll += 0.07 * d.wobL; t.roll -= 0.12 * d.wobL; t.ly += 0.14 * d.wobL; t.ry -= 0.14 * d.wobL; t.hx += 0.025 * d.wobL; if (!bt.rollOn) bt.roll += 0.035 * d.wobL; }
    }

    /* ── BMX: poses objetivo ── */
    function bmxTargets(st, dt) {
      var t = TP, bt = BT, d = D, kd = d.kind, tt = d.t, tm = S.time, a = S.airT;
      t.hy = 0.985; t.hz = -0.2; t.hx = 0; t.pitch = 0.6; t.twist = 0; t.drop = 0;
      t.lx = 0.3; t.ly = -0.2; t.lz = 0.3; t.rx = 0.3; t.ry = -0.2; t.rz = 0.3;
      t.curlL = t.curlR = 0.92; t.headP = 0.0;
      var mw = S.manualW;
      var spinning = d.air && Math.abs(d.omega) > 2.2;
      t.steer = (d.bail > 0 || kd === 'tailwhip') ? 0 : d.lean * 0.3;
      if (d.grind) {
        var w = wob(tm * 1.6, S.seedA) * (1 + 1.6 * d.lock);
        t.bx = -0.16; t.by = -0.215; bt.roll = 0.12 + 0.03 * w; bt.yaw = 0.16 * d.dir;
        t.hy = 0.78; t.hx = -0.1 - 0.02 * w; t.pitch = 0.62; t.hz = -0.24; t.roll = -0.08 * w; t.steer = 0.12 * w;
        t.headP = 0.15; t.hy -= 0.1 * d.lock; t.pitch += 0.1 * d.lock;
        if (d.gtype === 'feeble') {          // peg de atrás en el caño, la rueda de adelante cruza y baja del otro lado
          bt.yaw = 0.34 * d.dir; t.bpitch = -0.2 + 0.03 * w; t.by = -0.215 - 0.01; t.bz = -0.03; bt.roll = 0.08 + 0.03 * w;
          t.hy = 0.8; t.hz = -0.3; t.pitch = 0.56; t.steer = -0.25 * d.dir + 0.1 * w; t.twist = -0.12 * d.dir;
        } else if (d.gtype === 'icepick') {  // solo el peg de atrás: rueda delantera bien arriba, cuerpo colgado atrás
          var ip = 0.62 + 0.05 * w;
          t.bpitch = ip; t.by = -0.215 + 0.254 * (1 - Math.cos(ip)); t.bz = 0.254 * Math.sin(ip); bt.yaw = 0.1 * d.dir; bt.roll = 0.1 + 0.03 * w;
          t.hy = 0.86 - 0.03 * w; t.hz = -0.66 + 0.04 * w; t.pitch = -0.05 - 0.06 * w; t.headP = 0.25; t.steer = 0.1 * w;
        }
      } else if (d.air) {
        var land = sstep(0.3, 0.07, d.tLand) * (d.vy < 0 ? 1 : 0);
        t.hy = lerp(0.9, 0.99, land); t.hz = -0.26; t.pitch = 0.52;
        t.bpitch = clamp(d.vy * 0.022, -0.16, 0.2) * (kd ? 0.3 : 1);
        if (S.pop && a < 0.6 && !kd) {
          // bunny hop: precarga, tira del manubrio (rueda delantera arriba), empuja y recoge las piernas
          var pb = S.pop === 2 ? 0.5 : 1;
          t.bpitch = pb * trk(a, [0, -0.03, 0.045, 0.18, 0.13, 0.5, 0.22, 0.34, 0.31, -0.02, 0.39, -0.16, 0.5, -0.06, 0.6, 0.02]);
          t.hy = trk(a, [0, 0.8, 0.045, 0.76, 0.13, 1.14, 0.22, 1.1, 0.33, 0.88, 0.46, 0.86, 0.6, 0.9]);
          t.hz = trk(a, [0, -0.06, 0.045, -0.02, 0.13, -0.4, 0.22, -0.36, 0.33, -0.16, 0.46, -0.22, 0.6, -0.26]);
          t.pitch = trk(a, [0, 0.82, 0.05, 0.9, 0.14, 0.34, 0.24, 0.44, 0.34, 0.66, 0.6, 0.52]);
          t.headP = 0.1 + 0.25 * bump(a, 0.2, 0.5); t.twist = 0.06 * bump(a, 0.1, 0.4);
        }
        if (kd === 'barspin') {
          var e = eio((tt - 0.04) / 0.76), thr = d.dir > 0 ? 1 : 0;
          bt.bars = d.dir * TAU * e; bt.barsOn = true;
          var rel = sstep(0.05, 0.13, tt) * (1 - sstep(0.76, 0.84, tt)), relThrow = sstep(0.1, 0.18, tt) * (1 - sstep(0.76, 0.84, tt));
          t.gripL = 1 - (thr ? rel : relThrow); t.gripR = 1 - (thr ? relThrow : rel);
          t.hy = 0.93; t.hz = -0.3; t.pitch = 0.4;
          t.lx = 0.2; t.ly = -0.16 + 0.08 * bump(tt, 0.1, 0.5); t.lz = 0.3; t.rx = 0.2; t.ry = -0.16 + 0.08 * bump(tt, 0.1, 0.5); t.rz = 0.3;
          t.curlL = t.curlR = 0.08 + 0.87 * (1 - rel); t.headP = 0.3; t.pitch -= 0.1 * bump(tt, 0.76, 0.95);
        } else if (kd === 'tailwhip') {
          var e2 = eio((tt - 0.05) / 0.76);
          bt.whip = d.dir * TAU * e2; bt.whipOn = true;
          var off = env(tt, 0.04, 0.15, 0.72, 0.84);
          t.flx = 0.2; t.frx = -0.2; t.fly = -0.3 + 0.03 * d.dir; t.fry = -0.3 - 0.03 * d.dir; t.flz = -0.02; t.frz = -0.06;
          t.pedL = t.pedR = 1 - off;
          t.hy = 0.99 + 0.15 * off; t.hz = -0.12 + 0.04 * off; t.hx = -d.dir * 0.05 * off; t.pitch = 0.5; t.bpitch = -0.1 * off;
          t.headP = 0.35;
        }
        else if (kd === 'xup') {
          // x-up: el manubrio gira 180° y vuelve, las manos no sueltan (los brazos se cruzan)
          bt.bars = d.dir * PI * 0.8 * (eio(tt / 0.34) - eio((tt - 0.5) / 0.32)); bt.barsOn = true;
          t.hy = 1.0; t.hz = -0.06; t.pitch = 0.66; t.twist = d.dir * 0.12 * bump(tt, 0, 0.84); t.headP = 0.25; t.bpitch = 0.1 * bump(tt, 0, 0.84);
        } else if (kd === 'superman') {
          // superman: suelta los pedales y estira el cuerpo hacia atrás, casi horizontal
          var sw = env(tt, 0.04, 0.32, 0.54, 0.82);
          t.pedL = t.pedR = 1 - sstep(0.03, 0.14, tt) * (1 - sstep(0.72, 0.84, tt));
          t.hy = lerp(0.95, 1.06, sw); t.hz = lerp(-0.24, -0.52, sw); t.pitch = lerp(0.55, 1.3, sw); t.headP = 0.5 * sw; t.bpitch = -0.12 * sw;
          t.flx = 0.13; t.frx = -0.13; t.fly = t.fry = lerp(-0.5, 0.02, sw); t.flz = t.frz = lerp(-0.2, -0.86, sw);
        } else if (kd === 'nohander') {
          // no-hander: suelta el manubrio y abre los brazos; aprieta el asiento con las rodillas
          var nw = env(tt, 0.05, 0.24, 0.58, 0.8);
          t.gripL = t.gripR = 1 - nw; t.curlL = t.curlR = 0.92 - 0.9 * nw;
          t.hy = 0.92; t.hz = -0.32; t.pitch = lerp(0.55, 0.12, nw); t.headP = -0.1 * nw; t.bpitch = 0.12 * nw;
          t.lx = 0.44; t.ly = 0.14; t.lz = -0.04; t.rx = 0.44; t.ry = 0.14; t.rz = -0.04;
        } else if (kd === 'nofooter') {
          // no-footer: los dos pies afuera, piernas abiertas
          t.pedL = t.pedR = 0; t.hy = 0.98; t.hz = -0.22; t.pitch = 0.6;
          t.flx = 0.62; t.frx = -0.62; t.fly = t.fry = -0.3; t.flz = t.frz = 0.16;
        }
        if (spinning || kd === 'spin') {
          t.twist = clamp(d.omega * 0.08, -0.6, 0.6); t.hy = Math.min(t.hy, 0.94); t.headY = clamp(d.omega * 0.12, -0.7, 0.7); t.steer = clamp(d.omega * 0.05, -0.4, 0.4);
        }
        t.hy -= 0.2 * d.crouch * (1 - sstep(0, 0.2, a));
      } else {
        var idle = d.speedAbs < 0.4 && mw < 0.1;
        if (idle) {
          // parado: un pie en el piso, la bici apenas inclinada
          t.pedL = 0; bt.roll = -0.13; t.hx = 0.07; t.hy = 0.9 + 0.006 * Math.sin(tm * 1.9); t.hz = -0.3; t.pitch = 0.45; t.steer = 0.25;
          t.headY = 0.5 * Math.sin(tm * 0.6 + S.seedA);
        } else if (S.pedaling) {
          // parado sobre los pedales cuando acelera fuerte; casi sentado cuando ya va lanzado
          var sprint = clamp(Math.max(d.accel / 5, (6 - d.speedAbs) / 4), 0, 1), sc2 = Math.sin(S.crank), rock = 0.5 + 0.5 * sprint;
          t.hx = 0.04 * sc2 * rock - 0.05 * d.lean; t.hy = lerp(0.9, 1.03, sprint) - 0.02 * (1 - Math.cos(2 * S.crank)) * rock; t.hz = lerp(-0.3, -0.13, sprint);
          bt.roll = -0.06 * sc2 * rock; t.roll = 0.07 * sc2 * rock + 0.08 * d.lean; t.pitch = lerp(0.52, 0.7, sprint); t.headY = 0.3 * d.lean;
          t.twist = 0.05 * sc2 * rock;
        } else {
          // sin pedalear: bielas niveladas; si frena, el peso va atrás y los brazos se estiran
          var brk = clamp(-d.accel / 8, 0, 1);
          t.hy = 0.95 - 0.05 * brk + 0.01 * Math.sin(tm * 8) * d.speedN; t.hz = -0.24 - 0.14 * brk; t.pitch = 0.5 - 0.1 * brk;
          t.hx = -0.06 * d.lean; t.headY = 0.3 * d.lean; t.roll = 0.1 * d.lean; t.bpitch = -0.03 * brk;
        }
        // manual: la bici se para sobre la rueda trasera, el cuerpo cuelga atrás y corrige el equilibrio
        if (mw > 0.001) {
          var wm = wob(tm * 2.1, S.seedB);
          var mB = sstep(0.0, 0.55, mw), mL = sstep(0.25, 1, mw);
          t.bpitch = (0.6 + 0.07 * wm) * mL;
          t.hy = lerp(t.hy, 0.88 - 0.03 * wm - 0.06 * (mB - mL), mB); t.hz = lerp(t.hz, -0.74 + 0.05 * wm, mB); t.pitch = lerp(t.pitch, -0.12 - 0.08 * wm, mL);
          t.headP += 0.2 * mw;
        }
        t.hy -= 0.2 * d.crouch;
      }
      t.hy -= d.sq * 0.75; t.pitch += 0.25 * d.sq; t.headP += 0.4 * d.sq;
      if (d.landK && !d.air) { var lh2 = (S.landHard || 0) * d.landK; t.hz += 0.06 * d.landK; t.bpitch -= 0.04 * d.landK; t.hy -= 0.08 * lh2; t.pitch += 0.15 * lh2; }
      if (d.wobL && !d.air) { bt.roll += 0.04 * d.wobL; t.hx += 0.03 * d.wobL; t.steer += 0.14 * d.wobL; t.roll -= 0.08 * d.wobL; }
    }

    function stepSprings(dt) {
      var n = Math.max(1, Math.ceil(dt / 0.0125)), h = dt / n, i, j, key, c;
      for (i = 0; i < CHK.length; i++) {
        key = CHK[i]; c = CH[key];
        if (!S.init) { P[key] = TP[key]; V[key] = 0; continue; }
        var kk = c[0], cc = 2 * c[1] * Math.sqrt(kk), x = P[key], v = V[key], tg = TP[key];
        for (j = 0; j < n; j++) { v += (kk * (tg - x) - cc * v) * h; x += v * h; }
        P[key] = x; V[key] = v;
      }
    }

    /* ── caída: zambullida, rodada sobre el hombro, queda sentado y se levanta ── */
    function bailPose(liveYaw) {
      var u = S.bailU, side = S.bailSide, fast = S.bailFast, i, y0 = S.b0y;
      var pit, hy, bz, bx, rz, ry, tk, tPit;
      var slideV = fast && S.bailVar === 1;
      if (slideV) {
        // resbalón: los pies se van adelante, cae sentado, patina de espaldas con las piernas arriba, se incorpora y se para
        pit = trk(u, [0, 0, 0.1, -0.45, 0.24, -1.2, 0.34, -1.42, 0.52, -1.3, 0.64, -0.3, 0.74, 0.28, 0.86, 0.14, 1, 0.1]);
        hy = trk(u, [0, y0, 0.1, y0 - 0.12, 0.24, 0.26, 0.3, 0.2, 0.36, 0.24, 0.52, 0.2, 0.64, 0.3, 0.74, 0.5, 0.86, 0.7, 1, 0.84]);
        bz = trk(u, [0, 0, 0.2, 0.2, 0.5, 0.1, 0.75, -0.16, 0.88, -0.12, 1, 0]);
        bx = side * trk(u, [0, 0, 0.3, 0.26, 0.7, 0.46, 0.86, 0.36, 1, 0]);
        rz = side * 0.22 * bump(u, 0.2, 0.7); ry = side * 0.6 * sstep(0.2, 0.5, u) * (1 - sstep(0.7, 0.95, u));
        tk = 0; tPit = trk(u, [0, 0.1, 0.14, 0.5, 0.3, 0.2, 0.5, 0.35, 0.68, 0.75, 0.82, 0.4, 1, 0.2]);
      } else if (fast) {
        pit = trk(u, [0, 0, 0.1, 0.8, 0.22, 1.75, 0.34, 3.2, 0.46, 4.7, 0.58, 5.8, 0.68, 6.5, 0.82, 6.6, 1, 6.45]);
        hy = trk(u, [0, y0, 0.08, y0 + 0.05, 0.2, 0.52, 0.3, 0.5, 0.37, 0.56, 0.47, 0.36, 0.57, 0.2, 0.62, 0.17, 0.68, 0.29, 0.8, 0.5, 0.9, 0.72, 1, 0.84]);
        bz = trk(u, [0, 0, 0.15, 0.12, 0.4, -0.08, 0.7, -0.28, 0.84, -0.2, 1, 0]);
        bx = side * trk(u, [0, 0, 0.3, 0.3, 0.7, 0.5, 0.86, 0.4, 1, 0]);
        rz = side * 0.4 * bump(u, 0.14, 0.7); ry = side * 0.5 * sstep(0.2, 0.55, u) * (1 - sstep(0.72, 0.95, u));
        tk = trk(u, [0, 0.3, 0.12, 0.05, 0.26, 0.55, 0.4, 1, 0.55, 0.92, 0.66, 0.6, 0.8, 0.42, 1, 0.3]);
        tPit = trk(u, [0, 0.2, 0.12, -0.12, 0.3, 0.7, 0.5, 0.95, 0.64, 0.55, 0.8, 0.45, 1, 0.2]);
      } else {
        pit = trk(u, [0, 0, 0.14, 0.7, 0.3, 1.22, 0.55, 1.18, 0.78, 0.5, 1, 0.15]);
        hy = trk(u, [0, y0, 0.3, 0.47, 0.55, 0.44, 0.8, 0.62, 1, 0.84]);
        bz = trk(u, [0, 0, 0.3, 0.3, 0.6, 0.34, 0.85, 0.14, 1, 0]);
        bx = side * trk(u, [0, 0, 0.4, 0.34, 0.8, 0.32, 1, 0]);
        rz = side * 0.12 * bump(u, 0.1, 0.8); ry = side * 0.25 * bump(u, 0.1, 0.9);
        tk = 0; tPit = trk(u, [0, 0.2, 0.3, 0.1, 0.6, 0.15, 1, 0.2]);
      }
      var yawB = lerp(liveYaw, 0, sstep(0, 0.14, u)) + ry;
      bh.pos.set(bx, hy, bz);
      bh.quat.setFromEuler(eA.set(pit, yawB, rz, 'YXZ'));
      bh.tp = tPit; bh.tr = 0; bh.hpch = slideV ? 0.6 * bump(u, 0.12, 0.7) : (fast ? 0.5 * bump(u, 0.2, 0.7) : -0.3 * bump(u, 0.2, 0.7));
      for (i = 0; i < 2; i++) {
        var sg = i === 0 ? 1 : -1, fl = Math.sin(u * 15 + i * 2.4) * (1 - sstep(0.7, 0.9, u));
        if (slideV) { var lg = sstep(0.04, 0.26, u) * (1 - sstep(0.6, 0.8, u)); v1.set(sg * (0.12 + 0.07 * lg), lerp(-0.84, -0.3, lg) + 0.08 * fl * lg, lerp(-0.05, 0.72, lg) + 0.06 * fl); }
        else if (fast) v1.set(sg * lerp(0.11, 0.15, tk), lerp(-0.84, -0.36, tk) + 0.07 * fl, lerp(-0.2, 0.34, tk) + 0.08 * fl);
        else { var kn = sstep(0.1, 0.32, u) * (1 - sstep(0.62, 0.9, u)); v1.set(sg * 0.12, lerp(-0.82, -0.42, kn), lerp(0.0, -0.52, kn) + 0.05 * fl); }
        v1.applyQuaternion(bh.quat).add(bh.pos);
        if (v1.y < ankL * 0.55) v1.y = ankL * 0.55;
        bh.feet[i].copy(v1);
        // manos (espacio del torso): adelante al caer, recogidas al rodar, apoyadas para levantarse
        var reach = sstep(0.02, 0.12, u) * (1 - sstep(0.26, 0.36, u)), sit = fast ? sstep(0.5, 0.6, u) * (1 - sstep(0.76, 0.88, u)) : 0;
        var hold = fast ? 1 - reach - sit : 0;
        if (!fast) reach = sstep(0.04, 0.2, u) * (1 - sstep(0.62, 0.82, u));
        if (slideV) { reach = 0; sit = sstep(0.1, 0.24, u) * (1 - sstep(0.74, 0.88, u)); hold = 0; }
        var hxT = sg * (SH_X + 0.06 * reach + 0.02 * hold + 0.2 * sit + 0.1 * fl * hold);
        var hyT = SH_Y + 0.26 * reach - 0.14 * hold - (slideV ? 0.3 : 0.5) * sit, hzT = 0.44 * reach + 0.33 * hold - (slideV ? 0.26 : 0.12) * sit + 0.08 * fl * (1 - sit);
        bh.hands[i].set(hxT, hyT, hzT);
        bh.handW = clamp(reach + sit + hold, 0, 1);
      }
      // vehículo: sale despedido, rebota y queda quieto donde después se sube el rider
      if (!isB) {
        var by = BOARD_Y + trk(u, [0, 0, 0.1, 0.3, 0.22, 0.36, 0.36, 0.0, 0.45, 0.1, 0.54, 0, 1, 0]);
        bh.vp.set(-side * trk(u, [0, 0, 0.2, 0.3, 0.55, 0.36, 0.86, 0.06, 1, 0]), by, trk(u, [0, 0, 0.14, -0.4, 0.4, -0.85, 0.66, -0.7, 0.88, -0.14, 1, 0]));
        var rl = side * trk(u, [0, 0, 0.18, 5.2, 0.36, 10.6, 0.5, 2 * TAU, 1, 2 * TAU]);
        var yw = side * trk(u, [0, 0, 0.3, 0.9, 0.55, 1.2, 0.75, 0.5, 0.92, 0.05, 1, 0]);
        bh.vq.setFromEuler(eA.set(0.5 * bump(u, 0, 0.4), yw, rl, 'XZY'));
      } else {
        var lie = sstep(0.12, 0.4, u) * (1 - sstep(0.76, 0.95, u));
        var rk = 0.07 * Math.sin(u * 30) * bump(u, 0.38, 0.7);
        bh.vp.set(-side * 0.3 * bump(u, 0.05, 0.95), 0.18 * bump(u, 0.02, 0.3), trk(u, [0, 0, 0.16, -0.3, 0.4, -0.7, 0.66, -0.6, 0.9, -0.08, 1, 0]));
        bh.vq.setFromEuler(eA.set(0.5 * bump(u, 0, 0.3), side * 0.8 * lie, side * (1.16 + rk) * lie, 'YXZ'));
        bh.grip = 1 - sstep(0, 0.07, u) + sstep(0.86, 0.97, u); bh.ped = 1 - sstep(0, 0.05, u) + sstep(0.9, 0.99, u);
      }
      return bh;
    }

    /* ── armado: vehículo, pies, cadera, torso, IK ── */
    function assemble(st, dt) {
      var d = D, i, wB = S.wB, bpx = 0, bpy = 0, bpz = 0;
      stepSprings(dt);
      // giros del vehículo: directos mientras dura el truco, después vuelven suave al múltiplo más cercano
      if (BT.rollOn) B.roll = BT.roll; else { B.roll -= TAU * Math.round(B.roll / TAU); B.roll = damp(B.roll, BT.roll, 16, dt); }
      if (BT.yawOn) B.yaw = BT.yaw; else { if (BT.yaw === 0) B.yaw -= (isB ? TAU : PI) * Math.round(B.yaw / (isB ? TAU : PI)); B.yaw = damp(B.yaw, BT.yaw, isB ? 12 : 16, dt); }
      if (BT.whipOn) B.whip = BT.whip; else { B.whip -= TAU * Math.round(B.whip / TAU); B.whip = damp(B.whip, 0, 16, dt); }
      if (BT.barsOn) B.bars = BT.bars; else { B.bars -= TAU * Math.round(B.bars / TAU); B.bars = damp(B.bars, 0, 16, dt); }
      S.followYaw = damp(S.followYaw, BT.follow ? B.yaw : 0, 14, dt);
      if (!S.init) { B.roll = BT.roll; B.yaw = BT.yaw; S.followYaw = BT.follow ? B.yaw : 0; }

      var bodyYaw = (isB ? 0 : -PI / 2 + S.followYaw) + P.hipYaw;
      var bail = wB > 0.0005 ? bailPose(bodyYaw) : null;
      var gripW = [P.gripL, P.gripR], pedW = [P.pedL, P.pedR];
      if (bail && isB) { gripW[0] = Math.min(gripW[0], bail.grip); gripW[1] = Math.min(gripW[1], bail.grip); pedW[0] = Math.min(pedW[0], bail.ped); pedW[1] = Math.min(pedW[1], bail.ped); }

      // ── vehículo ──
      if (!isB) {
        var np = Math.max(0, -P.bpitch) * BT.tail, sn = Math.sin(np);
        bpx = P.bx; bpy = P.by + 0.3 * sn; bpz = P.bz + 0.05 * sn;
        vPos.set(bpx, bpy, bpz);
        vQuat.setFromEuler(eA.set(P.bpitch, B.yaw, B.roll + P.broll, 'XZY'));
      } else {
        // la bici pivotea sobre el contacto de la rueda trasera
        v1.set(0, 0, -0.5);
        vQuat.setFromEuler(eA.set(-P.bpitch, B.yaw, B.roll, 'YXZ'));
        v2.copy(v1).applyQuaternion(vQuat);
        vPos.set(P.bx + v1.x - v2.x, P.by + v1.y - v2.y, P.bz + v1.z - v2.z);
      }
      if (bail) { vPos.lerp(bail.vp, wB); vQuat.slerp(bail.vq, wB); }
      vg.position.copy(vPos); vg.quaternion.copy(vQuat);
      if (isB) {
        veh.steer.rotation.y = P.steer * (1 - wB) + (bail ? 0.5 * S.bailSide * wB : 0);
        veh.bars.rotation.y = B.bars;
        veh.whip.rotation.y = B.whip;
        veh.crank.rotation.x = S.crank - veh.thM;
        veh.pedals[0].rotation.x = -S.crank; veh.pedals[1].rotation.x = -S.crank;
        veh.fwheel.rotation.x = S.wheel - veh.thM; veh.rwheel.rotation.x = S.wheel - veh.thM;
      } else { veh.wheels[0].rotation.x = S.wheel; veh.wheels[1].rotation.x = S.wheel * 1.03; }
      vg.updateMatrixWorld(true);

      // ── pies ──
      if (!isB) {
        // base de la tabla para los pies: cabeceo y (si acompaña) giro; el flip no arrastra los pies
        qB.setFromEuler(eA.set(P.bpitch, S.followYaw, BT.rollOn ? 0 : clamp(B.roll + P.broll, -0.5, 0.5), 'XZY'));
        var clr = BT.rollOn ? Math.abs(Math.sin(B.roll)) * (0.14 + (BT.yawOn ? 0.24 * Math.abs(Math.sin(B.yaw)) : 0)) + 0.01 : 0;
        if (BT.yawOn && !BT.rollOn) clr = Math.max(clr, 0.05 * Math.abs(Math.sin(B.yaw)));
        for (i = 0; i < 2; i++) {
          var sg = i === 0 ? 1 : -1;
          var ox = i === 0 ? P.ffx : P.bfx, oy = i === 0 ? P.ffy : P.bfy, oz = i === 0 ? P.ffz : P.bfz, fp = i === 0 ? P.ffp : P.bfp, fw = i === 0 ? P.ffw : P.bfw;
          var fz = sg > 0 ? 0.205 : -0.225;
          if (oy < clr) oy = clr;
          v1.set(ox, deckY(0, fz + oz) + DECK.th / 2 + oy, fz + oz).applyQuaternion(qB);
          v1.x += bpx; v1.y += bpy; v1.z += bpz;
          deckFoot[i].copy(v1);
          qC.setFromEuler(eA.set(fp, -PI / 2 + fw, 0, 'YXZ'));
          footQ[i].copy(qB).multiply(qC);
          if (i === 1 && P.push > 0.001) {
            v2.copy(pushFoot);
            var lift = 0.1 * Math.sin(PI * clamp(P.push, 0, 1));                 // arco al subir / bajar de la tabla
            v1.lerp(v2, clamp(P.push, 0, 1)); v1.y += lift;
            qC.setFromEuler(eA.set(pushPitch, -0.12, 0, 'YXZ'));
            footQ[i].slerp(qC, clamp(P.push, 0, 1));
          }
          v2.set(0, ankL, 0).applyQuaternion(footQ[i]);
          ankle[i].copy(v1).add(v2);
        }
        var wf = 0.5 + 0.22 * clamp(P.push, 0, 1);
        hp.set((deckFoot[0].x + deckFoot[1].x) / 2, ankle[0].y * wf + ankle[1].y * (1 - wf) + STAND - P.drop, (deckFoot[0].z + deckFoot[1].z) / 2);
        v1.set(P.hx, 0, P.hz); hp.add(v1);
      } else {
        for (i = 0; i < 2; i++) {
          var sgn = i === 0 ? 1 : -1;
          chainMatrix(veh.pedals[i], tilt, mA);
          v1.set(0, veh.pedalY, 0).applyMatrix4(mA);
          footQ[i].copy(vg.quaternion);
          var pw = pedW[i];
          if (pw < 0.999) {
            if (!D.air && !bail) v3.set(sgn * 0.3 + 0.04, 0, -0.08);                                        // pie en el piso (parado)
            else v3.set((i === 0 ? P.flx : P.frx) + P.hx, P.hy + (i === 0 ? P.fly : P.fry), P.hz + (i === 0 ? P.flz : P.frz));   // pies sueltos (tailwhip, superman, no-footer)
            if (BT.whipOn && D.air) v3.y = Math.max(v3.y, vPos.y + 0.8);
            var fs = S.footS || (S.footS = [null, null]); if (!fs[i]) fs[i] = v3.clone(); else fs[i].lerp(v3, 1 - Math.exp(-11 * dt)); v1.lerp(fs[i], 1 - pw);     // el apoyo pasa del aire al piso sin saltar
            qA.setFromEuler(eA.set(D.air ? (D.kind === 'superman' ? 1.2 : 0.5) : 0, sgn * 0.25, 0, 'YXZ')); footQ[i].slerp(qA, 1 - pw);
          }
          v2.set(0, ankL, 0).applyQuaternion(footQ[i]);
          ankle[i].copy(v1).add(v2);
        }
        hp.set(P.hx, P.hy, P.hz);
      }
      hq.setFromEuler(eA.set(P.hipPitch, bodyYaw, P.hipRoll, 'YXZ'));
      // no estirar las piernas: bajar / acercar la cadera si algún pie queda lejos
      for (var it = 0; it < 2; it++) for (i = 0; i < 2; i++) {
        v1.set((i === 0 ? 1 : -1) * HIP_X, HIP_Y, 0).applyQuaternion(hq).add(hp);
        v2.subVectors(ankle[i], v1);
        var Ld = v2.length(), mx = LEG * 2 - 0.025;
        if (Ld > mx) hp.addScaledVector(v2, (Ld - mx) / Ld);
      }

      // ── torso ──
      var tw = P.twist, pi = P.pitch, tr = P.roll, hdP = P.headP;
      if (bail) {
        hp.lerp(bail.pos, wB); hq.slerp(bail.quat, wB);
        for (i = 0; i < 2; i++) ankle[i].lerp(bail.feet[i], wB);
        pi = lerp(pi, bail.tp, wB); tw = lerp(tw, 0, wB); tr = lerp(tr, 0, wB); hdP = lerp(hdP, bail.hpch, wB);
      }
      hqi.copy(hq).invert();
      if (bail) {
        // que nada atraviese el piso mientras rueda
        var lowest = 1e9;
        v1.set(0, -0.02, 0).applyQuaternion(hq).add(hp); lowest = Math.min(lowest, v1.y - 0.14);
        torso.rotation.set(pi, tw, tr, 'YXZ'); torso.updateMatrix();
        v1.set(0, 0.3, 0).applyMatrix4(torso.matrix).applyQuaternion(hq).add(hp); lowest = Math.min(lowest, v1.y - 0.16);
        v1.set(0, DM.neckY + 0.17, 0.01).applyMatrix4(torso.matrix).applyQuaternion(hq).add(hp); lowest = Math.min(lowest, v1.y - 0.14);
        if (lowest < 0) hp.y -= lowest * Math.min(1, wB * 3);
      }
      hips.position.copy(hp); hips.quaternion.copy(hq);
      if (isB) {
        chainMatrix(veh.bars, tilt, mA);
        grips[0].copy(veh.gripLocal[0]).applyMatrix4(mA); grips[1].copy(veh.gripLocal[1]).applyMatrix4(mA);
        // la muñeca queda apenas arriba y atrás del puño
        v1.set(0, 0.044, -0.024).applyQuaternion(vg.quaternion); grips[0].add(v1); grips[1].add(v1);
        if (Math.min(gripW[0], gripW[1]) > 0.5 && !bail) {
          // inclinar el torso lo justo para llegar al manubrio (bisección → sin saltos)
          var reachMax = ARM_U + ARM_F - 0.035, lo = pi, hi = D.kind === 'xup' ? 0.95 : 1.45;
          if (farDist(lo, tw, tr) > reachMax) { for (var b2 = 0; b2 < 9; b2++) { var mid = (lo + hi) / 2; if (farDist(mid, tw, tr) > reachMax) lo = mid; else hi = mid; } pi = hi; }
        }
      }
      torso.rotation.set(pi, tw, tr, 'YXZ');
      var look = isB ? 0 : -(bodyYaw + tw);
      if (bail) look *= (1 - wB);
      var hyaw = clamp(look, -1.25, 1.25) + P.headY * (1 - wB);
      head.rotation.set((isB ? -pi * 0.72 : -pi * 0.6) * (1 - wB) + hdP, hyaw, -tr * 0.6, 'YXZ');
      torso.updateMatrix();
      S.bodyYaw = bodyYaw;

      // ── piernas (IK en espacio de la cadera) ──
      for (i = 0; i < 2; i++) {
        var sj = i === 0 ? 1 : -1;
        v1.set(sj * HIP_X, HIP_Y, 0);
        v2.copy(ankle[i]).sub(hp).applyQuaternion(hqi);
        ik(v1, v2, LEG, LEG, softPole(2 + i, poleLeg[i], dt), vK, vE); keepPole(2 + i, v1, vK, vE);
        vR.copy(vK).sub(v1).multiplyScalar(2).sub(vE).add(v1);          // dirección de la rodilla respecto de la línea cadera-tobillo
        if (vR.lengthSq() < 1e-5) vR.copy(poleLeg[i]);
        placeBone(human.thigh[i], v1, vK, vR);
        placeBone(human.shin[i], vK, vE, vR);
        kneeH[i].copy(vK);
        human.foot[i].position.copy(vE);
        qA.copy(hqi).multiply(footQ[i]);
        if (bail) { qB.identity(); qA.slerp(qB, wB * 0.85); }
        human.foot[i].quaternion.copy(qA);
      }
      human.pants(human.thigh, human.shin);

      // ── brazos (IK en espacio del torso) ──
      mI.copy(torso.matrix).invert();
      for (i = 0; i < 2; i++) {
        var sa = i === 0 ? 1 : -1;
        var lx = i === 0 ? P.lx : P.rx, ly = i === 0 ? P.ly : P.ry, lz = i === 0 ? P.lz : P.rz;
        hand[i].set(sa * (SH_X + lx), SH_Y + ly, lz);
        var gw = isB ? gripW[i] : 0;
        if (isB && gw > 0.001) { v1.copy(grips[i]).sub(hp).applyQuaternion(hqi).applyMatrix4(mI); hand[i].lerp(v1, gw); }
        if (!isB && i === 1 && P.grab > 0.002) { v1.set(-0.12, bpy + 0.012, bpz - 0.02).sub(hp).applyQuaternion(hqi).applyMatrix4(mI); hand[i].lerp(v1, clamp(P.grab, 0, 1)); gw = clamp(P.grab, 0, 1) * 0.8; }
        if (bail) hand[i].lerp(bail.hands[i], wB * (isB ? 1 - gw : 1));
        // clavícula: el hombro sube y avanza con la mano
        var cv = human.tee.clav[i], aL = ARM_U + ARM_F, upK = sstep(-0.35, 1, (hand[i].y - SH_Y) / aL);
        cv.set(-sa * 0.014 * upK, 0.034 * upK, 0.02 * clamp(hand[i].z / aL, -0.4, 1));
        v1.set(sa * SH_X, SH_Y, 0).add(cv);
        ik(v1, hand[i], ARM_U, ARM_F, softPole(i, poleArm[i], dt), vK, vE); keepPole(i, v1, vK, vE);
        vR.copy(vK).sub(v1).multiplyScalar(2).sub(vE).add(v1).negate();
        if (vR.lengthSq() < 1e-5) vR.set(0, 0, 1);
        placeBone(human.upper[i], v1, vK, vR);
        placeBone(human.fore[i], vK, vE, vR);
        human.tee.dU[i].subVectors(vK, v1).normalize(); human.tee.dF[i].subVectors(vE, vK).normalize();
        placeHand(i, sa, gw, bail ? wB : 0);
      }
      human.tee.apply(pi, tw, tr, clamp(human.tee.sway.rotation.x + 0.9 * P.pitch, -0.5, 0.5) * 0.2, clamp(human.tee.sway.rotation.z, -0.6, 0.6) * 0.18, torso.matrix, kneeH);
    }

    // codos y rodillas: recuerdan hacia dónde apuntaban y giran de a poco, así no se dan vuelta de golpe entre movimientos
    var poleS = [null, null, null, null], _pl = new T.Vector3();
    function softPole(k, base, dt) {
      var p = poleS[k]; if (!p || !S.init) return base;
      _pl.copy(base).normalize(); return p.lerp(_pl, 1 - Math.exp(-(k > 1 ? 16 : 9) * dt));
    }
    function keepPole(k, a, kn, e) {
      var p = poleS[k] || (poleS[k] = new T.Vector3()); _pl.subVectors(e, a); var L2 = Math.max(1e-6, _pl.lengthSq()), q = (kn.x - a.x) * _pl.x + (kn.y - a.y) * _pl.y + (kn.z - a.z) * _pl.z;
      _pl.multiplyScalar(-q / L2).add(kn).sub(a); var l = _pl.length(); if (l > 0.02) p.copy(_pl).multiplyScalar(1 / l);
    }
    var grips = [new T.Vector3(), new T.Vector3()], kneeH = [new T.Vector3(), new T.Vector3()];
    function farDist(p, tw, tr) {
      torso.rotation.set(p, tw, tr, 'YXZ'); torso.updateMatrix(); var w = 0;
      for (var q = 0; q < 2; q++) { v1.set(q === 0 ? SH_X : -SH_X, SH_Y, 0).applyMatrix4(torso.matrix).applyQuaternion(hq).add(hp); w = Math.max(w, v1.distanceTo(grips[q])); }
      return w;
    }
    var _hd2 = new T.Vector3(), _hn = new T.Vector3(), _hx = new T.Vector3(), _hm = new T.Matrix4(), _hm2 = new T.Matrix4(), _hv = new T.Vector3();
    function placeHand(i, sa, gw, wB) {
      var hm = human.hand[i];
      hm.position.copy(vE);
      _hd2.subVectors(vE, vK).normalize();
      // normal de la palma: hacia el cuerpo si va suelta, hacia abajo si agarra o se apoya
      var dn = Math.max(gw, wB * 0.8);
      _hn.set(-sa * (1 - dn) * 0.9, -dn, 0.3 * (1 - dn));
      if (dn > 0.01) { _hv.set(0, -1, 0).applyQuaternion(hqi); _hm2.copy(torso.matrix).invert(); _hv.transformDirection(_hm2); _hn.lerp(_hv, dn); }
      _hn.addScaledVector(_hd2, -_hn.dot(_hd2));
      if (_hn.lengthSq() < 1e-6) _hn.set(0, 0, 1);
      _hn.normalize();
      _hx.crossVectors(_hd2, _hn);
      _hm.makeBasis(_hx, _hd2, _hn);
      hm.quaternion.setFromRotationMatrix(_hm);
      var curl = i === 0 ? P.curlL : P.curlR;
      if (isB) curl = lerp(0.1, curl, gw);
      if (wB > 0) curl = lerp(curl, 0.05, wB);
      hm.morphTargetInfluences[0] = clamp(curl, 0, 1);
    }

    /* ── movimiento secundario: cola de pelo, trenzas, cordones ── */
    function updateSway(dt) {
      if (!human.sway.length) return;
      var d = D, yaw = S.bodyYaw + P.twist, cy = Math.cos(yaw), sy = Math.sin(yaw);
      var az = clamp(d.accel, -14, 14) + (d.bail > 0 ? 10 * Math.sin(S.bailU * 22) : 0), ax = clamp(-d.omega * d.speedAbs * 0.5, -12, 12);
      // aceleración aparente en el marco de la cabeza
      var lx = ax * cy - az * sy, lz = ax * sy + az * cy;
      var fall = d.air ? clamp(-d.vy * 0.06, -0.35, 0.5) : 0;
      for (var i = 0; i < human.sway.length; i++) {
        var s = human.sway[i], q = swayS[i], kk = 70 * s.k, cc = 2 * 0.22 * Math.sqrt(kk);
        var tx = clamp(lz * 0.035 + fall + (s.torso ? -P.pitch * 0.9 : P.pitch * 0.25) + S.sq * 1.5, -1.3, 1.3), tz = clamp(-lx * 0.035 - (s.torso ? P.roll : 0), -1.1, 1.1);
        var n = Math.max(1, Math.ceil(dt / 0.0125)), h = dt / n;
        for (var j = 0; j < n; j++) { q.vx += (kk * (tx - q.x) - cc * q.vx) * h; q.x += q.vx * h; q.vz += (kk * (tz - q.z) - cc * q.vz) * h; q.z += q.vz * h; }
        if (!S.init) { q.x = tx; q.z = tz; q.vx = q.vz = 0; }
        var gq = s.gain || 1;
        s.o.rotation.set(s.fwdOnly ? clamp(q.x * gq, -0.9, 0.03) : clamp(q.x, -1.4, 1.4), 0, clamp(q.z * gq, -1.2, 1.2));
      }
    }

    /* ── expresión: parpadeo + cejas y boca según lo que pasa ── */
    function updateFace(dt) {
      var f = human.face, d = D; if (!f || !f.morphTargetInfluences) return;
      S.blinkT -= dt; if (S.blinkT <= 0) { S.blinkT = 1.8 + rnd() * 3.6; S.blinkP = 0.15; }
      var bl = 0; if (S.blinkP > 0) { S.blinkP -= dt; bl = Math.sin(PI * clamp(1 - S.blinkP / 0.15, 0, 1)); }
      var up = 0, down = 0.1 + 0.3 * d.speedN, open = 0, smile = 0.15, shut = 0, h = Math.max(0, root.position.y - S.groundY);
      if (d.bail > 0) { var u = S.bailU; shut = u < 0.76 ? 1 : 0; down = u < 0.76 ? 1 : 0.1; open = u < 0.28 ? 0.85 : (u < 0.76 ? 0.3 : 0.45); smile = 0; up = u > 0.8 ? 0.7 : 0; }
      else if (d.grind) { down = 0.65; open = 0.14; smile = 0.05; }
      else if (d.air) { var big = sstep(0.45, 1.05, h); up = 0.3 + 0.7 * big; open = 0.2 + 0.6 * big; down = 0; smile = 0.1; }
      else if (S.grinT > 0) { smile = 1; up = 0.35; open = 0.35; down = 0; }
      else if (d.manual) { down = 0.5; open = 0.2; }
      else if (d.speedAbs < 0.4) { down = 0; smile = 0.3; }
      var k = 1 - Math.exp(-(d.bail > 0 ? 22 : 12) * dt);
      if (!S.init) k = 1;
      FX.shut += (shut - FX.shut) * k; FX.up += (up - FX.up) * k; FX.down += (down - FX.down) * k; FX.open += (open - FX.open) * k; FX.smile += (smile - FX.smile) * k;
      var m = f.morphTargetInfluences;
      m[0] = Math.max(bl, FX.shut); m[1] = FX.up; m[2] = FX.down; m[3] = FX.open; m[4] = FX.smile;
    }

    /* ── update principal ── */
    var focus = { x: 0, y: 0, z: 0, ox: 0, oy: 0, oz: 0 };
    function update(st, dt) {
      if (!st) return;
      dt = dt > 0 ? Math.min(dt, 0.05) : 1 / 60;
      S.time += dt;
      derive(st, dt);
      var d = D, first = !S.init, hd = st.heading || 0;

      root.position.set(st.x || 0, (st.y || 0) + (st.lift || 0), st.z || 0);   // lift: apoyo exacto de las ruedas sobre la rampa (sim.js rampFit)
      root.rotation.y = hd;
      var tp = -(st.pitch || 0);
      if (d.air) tp += -clamp(d.vy * 0.025, -0.2, 0.2) * (d.kind ? 0.35 : 1) * (isB ? 0 : 1);
      var trr = -d.lean * (isB ? 0.36 : 0.3) * clamp(d.speedAbs / 3, 0, 1);
      if (d.grind) { tp = -(st.pitch || 0); trr *= 0.3; }
      if (d.bail > 0) { tp = 0; trr = 0; }
      if (first) { S.tPitch = tp; S.tRoll = trr; } else { S.tPitch = damp(S.tPitch, tp, st.fit ? 60 : 13, dt); S.tRoll = damp(S.tRoll, trr, 9, dt); }
      // marco visual: corrimiento de la caída + retraso del despegue
      var sh = Math.sin(hd), chd = Math.cos(hd), wy = sstep(0, 0.14, S.bailU) * (1 - sstep(0.78, 0.98, S.bailU));
      tilt.position.set(S.offX * chd - S.offZ * sh, -S.lagY, S.offX * sh + S.offZ * chd);
      tilt.rotation.set(S.tPitch, d.bail > 0 ? S.bailYaw * wy : 0, S.tRoll);

      // movimientos continuos
      S.wheel += (d.speed / (isB ? 0.254 : DECK.wheelR)) * dt * (d.air ? 0.6 : 1);
      if (isB) {
        S.pedaling = d.driving && !d.air && !d.manual && S.manualW < 0.2;
        S.pedalW = damp(S.pedalW || 0, S.pedaling ? 1 : 0, S.pedaling ? 10 : 4, dt);
        // relación 2,9 vueltas de rueda por vuelta de plato; arriba de cierta velocidad la cadencia se topea para que se lea
        if (S.pedaling) S.crank += Math.min(12.5, d.speedAbs / 0.254 / 2.9) * dt;
        else S.crank = damp(S.crank, Math.round(S.crank / PI) * PI, 6, dt);
        S.manualW = damp(S.manualW, d.manual ? 1 : 0, 8, dt);
      }

      setDefaults();
      if (isB) bmxTargets(st, dt); else skateTargets(st, dt);
      assemble(st, dt);
      updateSway(dt);
      updateFace(dt);
      // respiración: el pecho se abre apenas cuando está quieto
      S.breath = damp(S.breath, d.speedAbs < 0.6 && !d.air && !d.bail ? 1 : 0.3, 3, dt);
      var br = Math.sin(S.time * 1.9 + S.seedA) * S.breath;
      torso.scale.set(1 + 0.012 * br, 1 + 0.004 * br, 1 + 0.03 * br);
      root.updateMatrixWorld(true);

      // foco para la cámara (posición visual de la cadera respecto del punto de la simulación)
      hips.getWorldPosition(v1);
      focus.x = v1.x; focus.y = v1.y; focus.z = v1.z;
      focus.ox = S.offX; focus.oy = -S.lagY; focus.oz = S.offZ;
      API.focus = focus;

      // chispas del grind
      if (d.grind && !d.bail) {
        S.sparkAcc += dt * 70;
        vg.getWorldPosition(v1);
        var sp = Math.max(0.5, d.speedAbs);
        while (S.sparkAcc >= 1) {
          S.sparkAcc -= 1;
          var a = rnd() * TAU, r = 0.6 + rnd() * 1.6;
          var ox = (isB ? 0.14 : (rnd() - 0.5) * 0.3), oz = (rnd() - 0.5) * 0.5 - (isB ? 0.5 : 0);
          sparks.emit(v1.x + ox * chd + oz * sh, (st.y || 0) + 0.06, v1.z - ox * sh + oz * chd,
            -sh * sp * 0.25 + Math.cos(a) * r, 1.2 + rnd() * 2.4, -chd * sp * 0.25 + Math.sin(a) * r);
        }
      } else S.sparkAcc = 0;
      sparks.update(dt);

      // sombra de contacto (sigue al cuerpo visual)
      var gy = d.air ? S.groundY : (st.y || 0);
      var hgt = Math.max(0, (st.y || 0) - S.lagY - gy);
      var sc = 1 / (1 + hgt * 0.7);
      blob.position.set((st.x || 0) + S.offX, gy + 0.03, (st.z || 0) + S.offZ);
      blob.rotation.y = hd;
      blob.scale.set((isB ? 0.85 : 0.8) * (0.6 + 0.4 * sc) * 1.25, 1, (isB ? 1.7 : 1.25) * (0.6 + 0.4 * sc) * 1.25);
      blob.material.opacity = clamp(0.2 + 0.8 * sc, 0, 1);
      S.init = true;
    }

    function reset() { S.pushPh = 0; S.time = 0; S.landT = 0; S.grinT = 0; S.pedalW = 0; S.init = false; S.sq = S.sqv = 0; S.bailPrev = 0; S.crank = 0; S.manualW = 0; S.omega = 0; S.accel = 0; S.offX = S.offZ = 0; S.lagY = 0; S.pushOn = 0; }
    function dispose() {
      if (root.parent) root.parent.remove(root);
      root.traverse(function (n) { if (n.geometry && !n.userData.shared) n.geometry.dispose(); if (n.skeleton && n.skeleton.boneTexture) { n.skeleton.boneTexture.dispose(); n.skeleton.boneTexture = null; } });
      if (blob.parent) blob.parent.remove(blob);
      blob.geometry.dispose(); blob.material.dispose();
      sparks.dispose();
      if (API.focus === focus) API.focus = null;
    }
    function stats() {
      var calls = 2, tris = 2;
      root.traverse(function (n) { if (n.isMesh && n.geometry) { calls++; tris += (n.geometry.index ? n.geometry.index.count : n.geometry.attributes.position.count) / 3; } });
      return { drawCalls: calls, triangles: Math.round(tris) };
    }

    return {
      vehicle: vehicle, character: ch, outfit: outfit, root: root, group: root, human: human, veh: veh,
      update: update, reset: reset, dispose: dispose, stats: stats, focus: focus, _state: S, _pose: P
    };
  }

  var API = {
    create: create,
    buildShoe: buildShoePublic,
    randomSkater: randomSkater,
    focus: null,
    rim: function (color, k) { if (color != null) RIM.value.set(color); if (k != null) RIMK.value = k; },
    version: '2.0'
  };
  global.VS_Riders = API;
})(typeof window !== 'undefined' ? window : globalThis);
