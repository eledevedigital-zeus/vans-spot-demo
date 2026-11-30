// Vans Spot · Ciudad de México — Paseo de la Reforma en la Glorieta del Ángel de la Independencia.
// Registra en VS_World (cargar DESPUÉS de js/render/world.js):
//   landmarks['angel-independencia']  el monumento (columna de ~36 m + Victoria alada dorada, ~43 m en total)
//   landmarks['cdmx-callejero']       estaciones de Metrobús, papel picado, banderas, murales, carteles de calle
//   models: 'angel-base', 'metrobus-bus', 'pesero', 'puesto-tacos', 'carrito-elote', 'ecobici'
//   facades: 'porfirio' (edificios porfirianos) y 'reforma' (torres de cristal con remate)
//   trees: 'fresno', 'ahuehuete'     shopsCfg.cdmx (la tienda Vans con vidrieras)
// Todo lo que se dibuja va a los lotes compartidos (solid / metal / glow) más UNA malla con un atlas de carteles:
// ~1 draw call extra. Los sólidos tienen collider en js/levels/cdmx.js.
(function () {
  'use strict';
  var W = window.VS_World, T = window.THREE;
  if (!W || !T) { if (window.console) console.warn('[cdmx] cargar después de three.min.js y js/render/world.js'); return; }
  var PI = Math.PI;
  var _v = new T.Vector3();

  // ---------------------------------------------------------------- atlas de carteles (una sola malla)
  var AW = 2048, AH = 1792;
  var CELLS = {
    mural0: [0, 0, 1024, 310], mural1: [1024, 0, 1024, 310], mural2: [0, 320, 1024, 310], mural3: [1024, 320, 1024, 310],
    sReforma: [0, 640, 512, 192], sTiber: [512, 640, 512, 192], sFlorencia: [1024, 640, 512, 192], sLerma: [1536, 640, 512, 192],
    metro: [0, 832, 1024, 128], pesero: [1024, 832, 1024, 128],
    tacos: [0, 960, 1024, 192], elote: [1024, 960, 1024, 192],
    flag: [0, 1152, 512, 320], bici: [512, 1152, 512, 128], metrobus: [1024, 1152, 1024, 128],
  };
  for (var pi = 0; pi < 8; pi++) CELLS['pap' + pi] = [pi * 256, 1488, 256, 192];

  function uvOf(name, u0, u1) {
    var c = CELLS[name], x = c[0], y = c[1], w = c[2], h = c[3], a = u0 == null ? 0 : u0, b = u1 == null ? 1 : u1;
    var xa = (x + w * a) / AW, xb = (x + w * b) / AW, yb = 1 - (y + h) / AH, yt = 1 - y / AH;
    return [[xa, yb], [xb, yb], [xb, yt], [xa, yt]];
  }
  // quad en el marco F (x a lo largo, y arriba, z hacia quien mira)
  function fq(b, F, x0, y0, x1, y1, z, cell, u0, u1) {
    var p = function (x, y) { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; };
    b.quad(p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1), '#ffffff', uvOf(cell, u0, u1));
  }
  function lp(F, x, y, z) { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; }

  function rrect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
    g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function skaterSil(g, cx, cy, s, color) {            // silueta de skater en un ollie (arte original)
    g.save(); g.strokeStyle = color; g.fillStyle = color; g.lineCap = 'round'; g.lineJoin = 'round';
    g.save(); g.translate(cx, cy + 40 * s); g.rotate(-0.28); rrect(g, -50 * s, -5 * s, 100 * s, 10 * s, 5 * s); g.fill();
    g.beginPath(); g.arc(-32 * s, 12 * s, 7 * s, 0, 7); g.arc(32 * s, 12 * s, 7 * s, 0, 7); g.fill(); g.restore();
    g.lineWidth = 12 * s;
    g.beginPath(); g.moveTo(cx, cy - 30 * s); g.lineTo(cx + 3 * s, cy); g.stroke();
    g.beginPath(); g.moveTo(cx, cy - 24 * s); g.lineTo(cx - 34 * s, cy - 38 * s); g.moveTo(cx, cy - 24 * s); g.lineTo(cx + 38 * s, cy - 12 * s); g.stroke();
    g.beginPath(); g.moveTo(cx + 3 * s, cy); g.lineTo(cx - 14 * s, cy + 18 * s); g.lineTo(cx - 24 * s, cy + 34 * s); g.moveTo(cx + 3 * s, cy); g.lineTo(cx + 18 * s, cy + 16 * s); g.lineTo(cx + 32 * s, cy + 30 * s); g.stroke();
    g.beginPath(); g.arc(cx + 5 * s, cy - 46 * s, 12 * s, 0, 7); g.fill();
    g.restore();
  }
  function checkerBand(g, x, y, w, sq, rows) {
    for (var j = 0; j < rows; j++) for (var i = 0; i * sq < w; i++) { g.fillStyle = (i + j) % 2 ? '#111111' : '#f5f5f0'; g.fillRect(x + i * sq, y + j * sq, sq, sq); }
  }

  function drawMural0(g, x, y, w, h, FONT) {            // "Salto sobre el sol": sol de rayos geométricos + skater + jacarandas
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    var gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#1b9aaa'); gr.addColorStop(0.55, '#ef476f'); gr.addColorStop(1, '#ffd166'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    var sx = x + w * 0.5, sy = y + h * 0.66;
    for (var i = 0; i < 28; i++) { var a0 = i / 28 * PI * 2, a1 = (i + 0.5) / 28 * PI * 2; g.fillStyle = i % 2 ? '#ffe08a' : '#ff9f1c'; g.beginPath(); g.moveTo(sx + Math.cos(a0) * 112, sy + Math.sin(a0) * 112); g.lineTo(sx + Math.cos((a0 + a1) / 2) * 235, sy + Math.sin((a0 + a1) / 2) * 235); g.lineTo(sx + Math.cos(a1) * 112, sy + Math.sin(a1) * 112); g.fill(); }
    ['#f77f00', '#fcbf49', '#d62828', '#ffd166', '#f77f00'].forEach(function (cc, k) { g.fillStyle = cc; g.beginPath(); g.arc(sx, sy, 112 - k * 20, 0, 7); g.fill(); });
    for (var k = 0; k < 2; k++) for (var t = 0; t < 7; t++) {                  // jacarandas a los costados
      var bx = x + (k ? w - 130 : 130) + (t - 3) * 14, by = y + 70 + Math.abs(t - 3) * 18;
      g.fillStyle = t % 2 ? '#8e6bd1' : '#b494e0'; g.beginPath(); g.arc(bx, by + 60, 44 - Math.abs(t - 3) * 4, 0, 7); g.fill();
    }
    g.fillStyle = '#3b2a4a'; g.fillRect(x + 126, y + 150, 10, 150); g.fillRect(x + w - 136, y + 150, 10, 150);
    skaterSil(g, sx, sy - 26, 1.55, '#151515');
    g.font = '84px ' + FONT; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.lineWidth = 5; g.strokeStyle = '#ffffff'; g.strokeText('CDMX', x + 190, y + 210);
    g.fillStyle = '#ff4fa3'; for (var s = 0; s < 33; s++) { g.beginPath(); g.arc(x + 16 + s * 31, y, 16, 0, PI); g.fill(); }
    checkerBand(g, x, y + h - 36, w, 18, 2);
    g.restore();
  }
  function drawMural1(g, x, y, w, h, FONT) {            // alebrije: jaguar de colores sobre un tablón
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = '#14213d'; g.fillRect(x, y, w, h);
    for (var i = 0; i < 160; i++) { g.fillStyle = i % 3 ? '#fca311' : '#e5e5e5'; g.beginPath(); g.arc(x + (i * 73) % w, y + (i * 41) % h, 2.5, 0, 7); g.fill(); }
    var cx = x + w * 0.5, cy = y + h * 0.5;
    var petals = ['#ef476f', '#06d6a0', '#ffd166', '#118ab2', '#8e6bd1'];
    for (var p = 0; p < 15; p++) { var a = p / 15 * PI * 2; g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = petals[p % 5]; g.beginPath(); g.ellipse(190, 0, 70, 20, 0, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(232, 0, 7, 0, 7); g.fill(); g.restore(); }
    g.fillStyle = '#fca311'; g.beginPath(); g.arc(cx, cy, 118, 0, 7); g.fill();
    [[-88, -92], [88, -92]].forEach(function (e) { g.fillStyle = '#fca311'; g.beginPath(); g.arc(cx + e[0], cy + e[1], 38, 0, 7); g.fill(); g.fillStyle = '#ef476f'; g.beginPath(); g.arc(cx + e[0], cy + e[1], 20, 0, 7); g.fill(); });
    for (var s = 0; s < 14; s++) { var aa = s * 1.7, rr = 40 + (s % 4) * 18; g.strokeStyle = s % 2 ? '#14213d' : '#d62828'; g.lineWidth = 6; g.beginPath(); g.arc(cx + Math.cos(aa) * rr, cy + Math.sin(aa) * rr * 0.8 + 6, 9 + s % 3 * 3, 0, 7); g.stroke(); }
    [-46, 46].forEach(function (ex) { g.fillStyle = '#fff'; g.beginPath(); g.arc(cx + ex, cy - 22, 24, 0, 7); g.fill(); g.fillStyle = '#06d6a0'; g.beginPath(); g.arc(cx + ex, cy - 22, 14, 0, 7); g.fill(); g.fillStyle = '#111'; g.beginPath(); g.arc(cx + ex, cy - 22, 7, 0, 7); g.fill(); });
    g.fillStyle = '#ef476f'; g.beginPath(); g.moveTo(cx - 18, cy + 18); g.lineTo(cx + 18, cy + 18); g.lineTo(cx, cy + 40); g.fill();
    g.strokeStyle = '#14213d'; g.lineWidth = 5; for (var m = -1; m <= 1; m += 2) for (var q = 0; q < 3; q++) { g.beginPath(); g.moveTo(cx + m * 30, cy + 44); g.lineTo(cx + m * (110 + q * 14), cy + 30 + q * 20); g.stroke(); }
    g.save(); g.translate(cx, y + h - 34); g.rotate(-0.04); g.fillStyle = '#e63946'; rrect(g, -190, -12, 380, 24, 12); g.fill(); checkerBand(g, -150, -6, 300, 12, 1); g.restore();
    g.font = '40px ' + FONT; g.fillStyle = '#ffd166'; g.textAlign = 'left'; g.fillText('ALEBRIJE', x + 18, y + 50); g.textAlign = 'right'; g.fillText('SKATE', x + w - 18, y + 50);
    g.restore();
  }
  function drawMural2(g, x, y, w, h, FONT) {            // ola de damero Vans con jacarandas en flor
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    var gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#fbe3f0'); gr.addColorStop(1, '#fff3d6'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    var sq = 26;
    for (var j = 0; j < 4; j++) for (var i = 0; i * sq < w + sq; i++) { var off = Math.sin(i * 0.28 + j * 0.2) * 34; g.fillStyle = (i + j) % 2 ? '#111' : '#f8f8f4'; g.fillRect(x + i * sq, y + 142 + j * sq + off, sq, sq); }
    g.fillStyle = '#d3202f'; g.fillRect(x, y + h - 52, w, 52);
    g.fillStyle = '#fff'; g.font = '64px ' + FONT; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('OFF THE WALL', x + w / 2, y + h - 24);
    g.strokeStyle = '#5b3a29'; g.lineWidth = 9; g.beginPath(); g.moveTo(x, y + 20); g.quadraticCurveTo(x + w * 0.25, y + 70, x + w * 0.5, y + 28); g.quadraticCurveTo(x + w * 0.75, y - 10, x + w, y + 46); g.stroke();
    for (var b = 0; b < 120; b++) { var bx = x + b / 120 * w, by = y + 28 + Math.sin(b * 0.31) * 28 + (b % 5) * 6; g.fillStyle = b % 3 ? '#8e6bd1' : '#b494e0'; g.beginPath(); g.arc(bx, by, 9 + (b % 4) * 2, 0, 7); g.fill(); }
    g.restore();
  }
  function drawMural3(g, x, y, w, h, FONT) {            // el Ángel entre rayos y dos skaters
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    var gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#ff7eb6'); gr.addColorStop(0.6, '#ffb88c'); gr.addColorStop(1, '#ffe29a'); g.fillStyle = gr; g.fillRect(x, y, w, h);
    var cx = x + w * 0.5;
    for (var i = 0; i < 22; i++) { var a = -PI + i / 21 * PI; g.fillStyle = i % 2 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.06)'; g.beginPath(); g.moveTo(cx, y + h * 0.95); g.arc(cx, y + h * 0.95, 520, a, a + PI / 21); g.closePath(); g.fill(); }
    g.fillStyle = '#f4e9cf'; g.fillRect(cx - 18, y + 70, 36, h - 96); g.fillRect(cx - 34, y + 56, 68, 18); g.fillRect(cx - 54, y + h - 56, 108, 40);
    g.fillStyle = '#c99a2e'; g.fillRect(cx - 24, y + 48, 48, 12);
    g.fillStyle = '#e2b53f'; g.beginPath(); g.arc(cx, y + 24, 9, 0, 7); g.fill(); g.fillRect(cx - 6, y + 30, 12, 20);
    g.strokeStyle = '#e2b53f'; g.lineWidth = 5; [-1, 1].forEach(function (s) { for (var k = 0; k < 4; k++) { g.beginPath(); g.moveTo(cx + s * 4, y + 36); g.lineTo(cx + s * (24 + k * 9), y + 6 + k * 7); g.stroke(); } });
    skaterSil(g, x + w * 0.2, y + h * 0.5, 1.35, '#2a1b3d'); skaterSil(g, x + w * 0.8, y + h * 0.45, 1.35, '#2a1b3d');
    g.font = '88px ' + FONT; g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.strokeStyle = '#d3202f'; g.lineWidth = 8; g.strokeText('CDMX', cx, y + h - 70); g.fillText('CDMX', cx, y + h - 70);
    for (var f = 0; f < 18; f++) { g.fillStyle = f % 2 ? '#ff9f1c' : '#f77f00'; g.beginPath(); g.arc(x + 14 + f * 12, y + h - 12 - (f % 3) * 6, 11, 0, 7); g.arc(x + w - 14 - f * 12, y + h - 12 - (f % 3) * 6, 11, 0, 7); g.fill(); }
    checkerBand(g, x, y, w, 14, 1);
    g.restore();
  }
  function drawStreetSign(g, cell, name, sub, tag, FONT) {
    var x = cell[0], y = cell[1], w = cell[2], h = cell[3];
    g.fillStyle = '#0a3d91'; g.fillRect(x, y, w, h); g.strokeStyle = '#ffffff'; g.lineWidth = 8; g.strokeRect(x + 8, y + 8, w - 16, h - 16);
    g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
    var big = name.length > 12 ? 56 : 74; g.font = "bold " + big + "px 'Arial Narrow', Arial, Helvetica, sans-serif"; g.fillText(name, x + w / 2, y + h * 0.4, w - 50);
    g.font = "bold 30px Arial, Helvetica, sans-serif"; g.fillStyle = '#cfe3ff'; g.fillText(sub, x + w / 2, y + h * 0.74, w - 50);
    if (tag) { g.font = "bold 22px Arial, Helvetica, sans-serif"; g.textAlign = 'right'; g.fillText(tag, x + w - 26, y + h - 26); }
  }
  function drawFlagMx(g, cell) {
    var x = cell[0], y = cell[1], w = cell[2], h = cell[3], bw = w / 3;
    g.fillStyle = '#006847'; g.fillRect(x, y, bw, h); g.fillStyle = '#f7f7f2'; g.fillRect(x + bw, y, bw, h); g.fillStyle = '#ce1126'; g.fillRect(x + 2 * bw, y, bw + 1, h);
    var cx = x + w / 2, cy = y + h / 2;                                           // escudo simplificado: nopal y águila en un círculo
    g.fillStyle = '#9c6b30'; g.beginPath(); g.ellipse(cx, cy, 38, 30, 0, 0, 7); g.fill();
    g.fillStyle = '#4c8a3a'; g.beginPath(); g.ellipse(cx, cy + 34, 40, 11, 0, 0, 7); g.fill();
    g.strokeStyle = '#2f7a3a'; g.lineWidth = 7; g.beginPath(); g.arc(cx, cy + 4, 50, 0.5, PI - 0.5); g.stroke();
    g.strokeStyle = '#8c5a2b'; g.beginPath(); g.arc(cx, cy + 4, 50, PI + 0.5, PI * 2 - 0.5); g.stroke();
  }
  function drawPapel(g, cell, color) {
    var x = cell[0], y = cell[1];
    g.fillStyle = color; g.fillRect(x + 6, y, 244, 148);
    for (var i = 0; i < 8; i++) { g.beginPath(); g.arc(x + 6 + 15.25 + i * 30.5, y + 148, 15.25, 0, PI, false); g.fill(); }
    g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000';
    for (var k = 0; k < 7; k++) {                                                  // rombos y círculos calados
      var px = x + 24 + k * 33; g.beginPath(); g.moveTo(px, y + 34); g.lineTo(px + 9, y + 44); g.lineTo(px, y + 54); g.lineTo(px - 9, y + 44); g.closePath(); g.fill();
      g.beginPath(); g.arc(px, y + 124, 6, 0, 7); g.fill();
    }
    for (var m = 0; m < 3; m++) { g.beginPath(); g.arc(x + 128, y + 88, 30 - m * 9, 0, 7); g.fill(); g.globalCompositeOperation = m % 2 ? 'destination-out' : 'source-over'; if (m % 2 === 0) { g.fillStyle = color; g.beginPath(); g.arc(x + 128, y + 88, 24 - m * 9, 0, 7); g.fill(); g.fillStyle = '#000'; } }
    g.globalCompositeOperation = 'destination-out';
    for (var t = 0; t < 8; t++) { var tx = x + 22 + t * 30; g.beginPath(); g.moveTo(tx, y + 70); g.lineTo(tx + 8, y + 86); g.lineTo(tx - 8, y + 86); g.closePath(); g.fill(); }
    g.restore();
  }
  function drawAtlas(g, FONT) {
    g.clearRect(0, 0, AW, AH);
    var m = CELLS;
    drawMural0(g, m.mural0[0], m.mural0[1], m.mural0[2], m.mural0[3], FONT);
    drawMural1(g, m.mural1[0], m.mural1[1], m.mural1[2], m.mural1[3], FONT);
    drawMural2(g, m.mural2[0], m.mural2[1], m.mural2[2], m.mural2[3], FONT);
    drawMural3(g, m.mural3[0], m.mural3[1], m.mural3[2], m.mural3[3], FONT);
    drawStreetSign(g, m.sReforma, 'PASEO DE LA REFORMA', 'COL. JUÁREZ · CUAUHTÉMOC', 'C.P. 06600', FONT);
    drawStreetSign(g, m.sTiber, 'RÍO TÍBER', 'COL. CUAUHTÉMOC', 'C.P. 06500', FONT);
    drawStreetSign(g, m.sFlorencia, 'FLORENCIA', 'COL. JUÁREZ', 'C.P. 06600', FONT);
    drawStreetSign(g, m.sLerma, 'RÍO LERMA', 'COL. CUAUHTÉMOC', 'C.P. 06500', FONT);
    var c = m.metro; g.fillStyle = '#d71920'; g.fillRect(c[0], c[1], c[2], c[3]); g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = '86px ' + FONT; g.fillText('METROBÚS', c[0] + 24, c[1] + 68, 560);
    g.textAlign = 'right'; g.font = 'bold 44px Arial, Helvetica, sans-serif'; g.fillText('REFORMA', c[0] + c[2] - 28, c[1] + 70, 340);
    c = m.pesero; g.fillStyle = '#17181a'; g.fillRect(c[0], c[1], c[2], c[3]); g.fillStyle = '#ffb43a'; g.textAlign = 'center'; g.font = '78px ' + FONT; g.fillText('RUTA 2 · ÁNGEL — CHAPULTEPEC', c[0] + c[2] / 2, c[1] + 68, 980);
    c = m.tacos; g.fillStyle = '#ffd23f'; g.fillRect(c[0], c[1], c[2], c[3]); g.strokeStyle = '#c1121f'; g.lineWidth = 12; g.strokeRect(c[0] + 6, c[1] + 6, c[2] - 12, c[3] - 12);
    g.fillStyle = '#c1121f'; g.textAlign = 'center'; g.font = '112px ' + FONT; g.fillText('TACOS AL PASTOR', c[0] + c[2] / 2, c[1] + 92, 940);
    g.fillStyle = '#006847'; g.font = 'bold 40px Arial, Helvetica, sans-serif'; g.fillText('¡CON TODO! · SALSA VERDE · SALSA ROJA', c[0] + c[2] / 2, c[1] + 156, 940);
    c = m.elote; g.fillStyle = '#1f9d55'; g.fillRect(c[0], c[1], c[2], c[3]); g.strokeStyle = '#fff3b0'; g.lineWidth = 10; g.strokeRect(c[0] + 6, c[1] + 6, c[2] - 12, c[3] - 12);
    g.fillStyle = '#fff3b0'; g.font = '112px ' + FONT; g.fillText('ELOTES · ESQUITES', c[0] + c[2] / 2, c[1] + 92, 940);
    g.fillStyle = '#fff'; g.font = 'bold 40px Arial, Helvetica, sans-serif'; g.fillText('MAYONESA · QUESO · CHILE · LIMÓN', c[0] + c[2] / 2, c[1] + 156, 940);
    drawFlagMx(g, m.flag);
    c = m.bici; g.fillStyle = '#d71920'; g.fillRect(c[0], c[1], c[2], c[3]); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '64px ' + FONT; g.fillText('BICI PÚBLICA', c[0] + c[2] / 2, c[1] + 68, 470);
    c = m.metrobus; g.fillStyle = '#d71920'; g.fillRect(c[0], c[1], c[2], c[3]); g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = '92px ' + FONT; g.fillText('METROBÚS', c[0] + 30, c[1] + 70, 600);
    g.textAlign = 'right'; g.font = 'bold 48px Arial, Helvetica, sans-serif'; g.fillText('LÍNEA 7 · REFORMA', c[0] + c[2] - 30, c[1] + 70, 380);
    var cols = ['#ff2e93', '#ff8a00', '#00b3a4', '#ffd400', '#7bc043', '#8e44ad', '#e53935', '#1e88e5'];
    for (var i = 0; i < 8; i++) drawPapel(g, m['pap' + i], cols[i]);
  }

  // estado por carga de nivel: un solo atlas / un solo builder para toda la ciudad
  function S(c) {
    if (c.__cdmx) return c.__cdmx;
    var st = { ab: new c.Builder(), mesh: null };
    var tex = c.canvasTex(AW, AH, function (g) { drawAtlas(g, c.FONT); }, { text: true });
    st.mat = c.track(new T.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: T.DoubleSide, toneMapped: false }));
    st.flush = function () {
      var mesh = st.ab.build(st.mat, { cast: false, receive: false });
      if (mesh) { c.track(mesh.geometry); mesh.name = 'batch:cdmx-atlas'; c.add(mesh); }
      st.ab = new c.Builder();
    };
    c.__cdmx = st;
    return st;
  }

  // ---------------------------------------------------------------- utilidades de modelado
  function taper(b, F, x, y, z, rTop, rBot, h, color, seg) {
    b.addGeo(new T.CylinderGeometry(rTop, rBot, 1, seg || 16), _c.place(F, x, y, z, 1, h, 1), color);
  }
  var _c = null;                                                                 // ctx vigente (para place/frameAt)
  function ball(b, F, x, y, z, r, color, sy) { b.addGeo(_c.G.sphere, _c.place(F, x, y, z, r * 2, (sy || 1) * r * 2, r * 2), color); }

  // ---------------------------------------------------------------- el Ángel de la Independencia
  W.models['angel-base'] = function () { /* lo dibuja el landmark */ };
  W.landmarks['angel-independencia'] = function (c, lm) {
    _c = c;
    var F0 = c.frameAt(lm.x, lm.z, lm.rot || 0), st = c.b('landmark'), mt = c.b('metal');
    var box = c.box, rod = c.rod, cyl = c.cyl, place = c.place, G = c.G;
    var STONE = '#ebe2cd', STONE2 = '#d8cdb3', STONE3 = '#c7bba0', BRONZE = '#7a5c28', BRONZE2 = '#b48a38', GOLD = '#dcb034', GOLD2 = '#b98a1c', GOLD3 = '#f3d363', GREEN = '#6c7a5a';
    // plataforma escalonada (10 x 10) y pedestal
    box(st, F0, 0, 0.09, 0, 10, 0.18, 10, STONE3);
    box(st, F0, 0, 0.27, 0, 9.4, 0.18, 9.4, STONE2);
    box(st, F0, 0, 0.45, 0, 8.8, 0.18, 8.8, STONE);
    box(st, F0, 0, 2.07, 0, 6.0, 3.06, 6.0, STONE);                 // zócalo
    box(st, F0, 0, 3.8, 0, 6.5, 0.4, 6.5, STONE2);                  // cornisa
    box(st, F0, 0, 6.0, 0, 5.0, 4.0, 5.0, STONE);                   // cuerpo
    box(st, F0, 0, 8.2, 0, 5.6, 0.4, 5.6, STONE2);                  // cornisa alta
    box(st, F0, 0, 8.7, 0, 4.0, 0.6, 4.0, STONE);                   // plinto
    for (var sx = -1; sx <= 1; sx += 2) for (var sz = -1; sz <= 1; sz += 2) cyl(st, F0, sx * 2.35, 6.0, sz * 2.35, 0.3, 4.0, STONE2, G.cyl16);   // columnillas de esquina
    for (var k = 0; k < 4; k++) {                                   // placas de bronce con marco dorado en cada cara
      var Fk = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(k * PI / 2));
      box(mt, Fk, 0, 6.0, 2.53, 3.2, 2.2, 0.08, GOLD2);
      box(mt, Fk, 0, 6.0, 2.58, 2.9, 1.9, 0.06, BRONZE);
      box(mt, Fk, 0, 4.95, 2.6, 2.2, 0.12, 0.05, GOLD3);
      for (var q = 0; q < 5; q++) ball(mt, Fk, -1.0 + q * 0.5, 6.0 + (q % 2 ? 0.25 : -0.1), 2.64, 0.14, GOLD);   // guirnalda de laurel
    }
    // grupos escultóricos de bronce en las esquinas: Ley, Justicia, Guerra y Paz
    var corners = [[-3.7, -3.7, 0], [3.7, -3.7, 1], [-3.7, 3.7, 2], [3.7, 3.7, 3]];
    corners.forEach(function (cn) {
      var Fc = new T.Matrix4().multiplyMatrices(F0, c.frameAt(cn[0], cn[1], Math.atan2(cn[0], cn[1])));
      box(st, Fc, 0, 1.04, 0, 1.3, 1.0, 1.3, STONE2); box(st, Fc, 0, 1.58, 0, 1.45, 0.14, 1.45, STONE);
      var y0 = 1.65;
      taper(mt, Fc, 0, y0 + 0.65, 0, 0.26, 0.5, 1.3, BRONZE, 10);
      taper(mt, Fc, 0, y0 + 1.6, 0, 0.22, 0.28, 0.7, BRONZE2, 10);
      ball(mt, Fc, 0, y0 + 2.12, 0, 0.2, BRONZE2);
      rod(mt, Fc, [0.2, y0 + 1.8, 0], [0.55, y0 + 1.2, 0.2], 0.06, BRONZE2);
      if (cn[2] === 0) { box(mt, Fc, -0.4, y0 + 1.2, 0.2, 0.5, 0.08, 0.4, GOLD2); rod(mt, Fc, [-0.2, y0 + 1.8, 0], [-0.4, y0 + 1.25, 0.2], 0.06, BRONZE2); }                    // la Ley: tablas
      else if (cn[2] === 1) { rod(mt, Fc, [0.55, y0 + 0.9, 0.2], [0.55, y0 + 2.7, 0.2], 0.04, GOLD); box(mt, Fc, 0.55, y0 + 2.72, 0.2, 0.5, 0.05, 0.05, GOLD2); }       // la Justicia: espada y balanza
      else if (cn[2] === 2) { cyl(mt, Fc, -0.55, y0 + 1.3, 0.25, 0.4, 0.07, GOLD2, G.cyl16); rod(mt, Fc, [0.55, y0 + 0.8, 0.2], [0.55, y0 + 2.4, 0.2], 0.05, GOLD); }       // la Guerra: escudo y espada
      else { box(mt, Fc, -0.5, y0 + 0.28, 0.3, 0.95, 0.5, 0.42, BRONZE2); ball(mt, Fc, -0.5, y0 + 0.62, 0.55, 0.3, BRONZE2); ball(mt, Fc, -0.5, y0 + 0.62, 0.5, 0.42, BRONZE, 0.85); rod(mt, Fc, [0.55, y0 + 1.2, 0.2], [0.55, y0 + 2.1, 0.2], 0.03, GREEN); }   // la Paz: león y olivo
    });
    // base de la columna, fuste, bandas de laurel, capitel
    cyl(st, F0, 0, 9.15, 0, 2.0, 0.3, STONE2, G.cyl16); cyl(st, F0, 0, 9.45, 0, 1.75, 0.3, STONE, G.cyl16);
    taper(st, F0, 0, 21.9, 0, 1.2, 1.55, 24.6, STONE, 16);
    [13.5, 20.5, 27.5].forEach(function (y) { cyl(mt, F0, 0, y, 0, 1.52 - (y - 13.5) * 0.0125, 0.55, GREEN, G.cyl16); cyl(mt, F0, 0, y + 0.3, 0, 1.46 - (y - 13.5) * 0.0125, 0.12, GOLD2, G.cyl16); });
    taper(mt, F0, 0, 35.0, 0, 1.95, 1.2, 1.6, BRONZE2, 16);
    for (var lf = 0; lf < 8; lf++) { var la = lf / 8 * PI * 2; ball(mt, F0, Math.cos(la) * 1.55, 34.9, Math.sin(la) * 1.55, 0.24, GOLD2, 1.6); }
    box(st, F0, 0, 35.9, 0, 4.0, 0.2, 4.0, STONE);
    taper(mt, F0, 0, 36.6, 0, 0.9, 1.1, 1.2, GOLD2, 14);
    // Victoria alada (dorada, ~6,7 m): túnica, torso, cabeza con corona de laurel, brazo en alto con la corona, cadena rota y alas
    var y = 37.2;
    taper(mt, F0, 0, y + 1.5, 0, 0.42, 0.85, 3.0, GOLD, 14);
    for (var rb = 0; rb < 8; rb++) { var ra = rb / 8 * PI * 2; rod(mt, F0, [Math.cos(ra) * 0.46, y + 2.9, Math.sin(ra) * 0.46], [Math.cos(ra) * 0.84, y + 0.15, Math.sin(ra) * 0.84], 0.045, GOLD2); }
    taper(mt, F0, 0, y + 3.6, 0, 0.36, 0.42, 1.2, GOLD, 12);
    box(mt, F0, 0, y + 4.1, 0, 1.0, 0.26, 0.46, GOLD);
    ball(mt, F0, 0.05, y + 4.72, 0.02, 0.3, GOLD3);
    for (var cr = 0; cr < 9; cr++) { var ca = cr / 9 * PI * 2; ball(mt, F0, Math.cos(ca) * 0.34, y + 4.98, Math.sin(ca) * 0.34, 0.07, GOLD2); }
    rod(mt, F0, [0.5, y + 4.1, 0], [1.35, y + 5.7, 0.1], 0.13, GOLD);                       // brazo derecho en alto
    for (var wr = 0; wr < 10; wr++) { var wa = wr / 10 * PI * 2; ball(mt, F0, 1.5 + Math.cos(wa) * 0.46, y + 6.15 + Math.sin(wa) * 0.46, 0.1, 0.1, wr % 2 ? GOLD3 : GOLD2); }   // corona de laurel
    rod(mt, F0, [-0.5, y + 4.1, 0], [-1.1, y + 3.4, 0.45], 0.13, GOLD);                      // brazo izquierdo
    for (var ch = 0; ch < 5; ch++) box(mt, F0, -1.1 + ch * 0.02, y + 3.25 - ch * 0.24, 0.5, ch % 2 ? 0.07 : 0.16, 0.16, ch % 2 ? 0.16 : 0.07, GOLD2);   // cadena rota
    [-1, 1].forEach(function (s) {                                                           // alas: plumas en abanico
      var lens = [3.0, 3.25, 3.1, 2.85, 2.55, 2.2, 1.85];
      for (var f = 0; f < 7; f++) {
        var th = (16 + f * 10) * PI / 180, L = lens[f], lean = 0.28, tx = s * Math.sin(th) * L / 2, ty = Math.cos(th) * L / 2 * Math.cos(lean), tz = -Math.cos(th) * L / 2 * Math.sin(lean);
        mt.addGeo(G.box, place(F0, s * 0.36 + tx, y + 4.15 + ty, -0.25 + tz, 0.36, L, 0.07, 0, -lean, -s * th), f % 2 ? GOLD3 : GOLD);
        mt.addGeo(G.box, place(F0, s * 0.36 + tx * 0.55, y + 4.15 + ty * 0.55, -0.2 + tz * 0.55, 0.3, L * 0.5, 0.06, 0, -lean, -s * th), f % 2 ? GOLD2 : GOLD3);
      }
    });
  };

  // ---------------------------------------------------------------- modelos de colliders
  function wheel(b, F, x, z, r, w) { c2rod(b, F, [x - w / 2, r, z], [x + w / 2, r, z], r, '#1b1b1b'); }
  function c2rod(b, F, a, d, r, color) { _c.rod(b, F, a, d, r, color, _c.G.cyl16); }

  // Metrobús rojo articulado (mira a +Z)
  W.models['metrobus-bus'] = function (c, k) {
    _c = c;
    var F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), mb = c.b('metal'), A = S(c).ab, box = c.box;
    var w = k.w || 2.6, d = k.d || 18, RED = '#d71920', WH = '#f2f2ee', DK = '#1f2a31';
    var secs = [[-d / 2, -0.9], [0.9, d / 2]];
    secs.forEach(function (s, si) {
      var len = s[1] - s[0], zc = (s[0] + s[1]) / 2;
      box(sb, F, 0, 0.95, zc, w, 1.2, len, RED);
      box(sb, F, 0, 1.6, zc, w + 0.02, 0.1, len, WH);
      box(sb, F, 0, 2.15, zc, w - 0.04, 1.0, len - 0.2, DK);
      box(sb, F, 0, 2.85, zc, w, 0.4, len, WH);
      box(sb, F, 0, 3.1, zc, w - 0.3, 0.12, len - 0.5, '#d9dcdd');
      for (var z = s[0] + 0.9; z < s[1] - 0.4; z += 1.5) box(sb, F, 0, 2.15, z, w + 0.01, 1.0, 0.1, WH);
      [-1, 1].forEach(function (sd) {
        for (var dd = 0; dd < 3; dd++) { var zd = s[0] + len * (0.2 + dd * 0.3); box(sb, F, sd * (w / 2 + 0.005), 1.55, zd, 0.04, 2.3, 1.25, '#26343d'); }
        var Fs = new T.Matrix4().multiplyMatrices(F, c.frameAt(sd * (w / 2 + 0.012), zc, sd * PI / 2));
        fq(A, Fs, -2.0, 0.55, 2.0, 1.05, 0, 'metrobus');
      });
    });
    box(sb, F, 0, 1.9, 0, w - 0.25, 2.4, 1.8, '#1f2326');
    for (var rb = -0.8; rb <= 0.8; rb += 0.2) box(sb, F, 0, 1.9, rb, w - 0.2, 2.45, 0.04, '#0e1012');
    [-5.4, 0, 5.4].forEach(function (z) { wheel(mb, F, 0, z, 0.5, w - 0.1); c2rod(mb, F, [-w / 2, 0.5, z], [w / 2, 0.5, z], 0.24, '#b9bec1'); });
    box(sb, F, 0, 2.2, d / 2 + 0.01, w - 0.2, 1.25, 0.05, DK);                                // parabrisas
    fq(A, F, -0.9, 2.82, 0.9, 3.02, d / 2 + 0.02, 'metro');
    [-1, 1].forEach(function (s) {
      box(gb, F, s * (w / 2 - 0.35), 0.85, d / 2 + 0.02, 0.32, 0.2, 0.04, '#fff3cf');
      box(gb, F, s * (w / 2 - 0.3), 0.95, -d / 2 - 0.02, 0.25, 0.3, 0.04, '#ff3b30');
      c.rod(mb, F, [s * (w / 2), 2.4, d / 2 - 0.1], [s * (w / 2 + 0.3), 2.2, d / 2 + 0.2], 0.025, '#333');
    });
    box(sb, F, 0, 0.55, d / 2 + 0.06, w, 0.3, 0.14, '#3b3d3f'); box(sb, F, 0, 0.55, -d / 2 - 0.06, w, 0.3, 0.14, '#3b3d3f');
  };

  // Pesero (microbús): carrocería blanca y verde con franja roja y letrero de ruta
  W.models.pesero = function (c, k) {
    _c = c;
    var F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), mb = c.b('metal'), A = S(c).ab, box = c.box;
    var w = k.w || 2.2, d = k.d || 7;
    box(sb, F, 0, 0.78, 0, w, 0.85, d, '#2f9e5b');
    box(sb, F, 0, 1.28, 0, w + 0.02, 0.16, d + 0.02, '#d71920');
    box(sb, F, 0, 1.38, 0, w, 0.06, d, '#ffffff');
    box(sb, F, 0, 1.9, 0, w - 0.04, 0.95, d - 0.15, '#22313b');
    for (var z = -d / 2 + 0.7; z < d / 2 - 0.5; z += 1.3) box(sb, F, 0, 1.9, z, w + 0.01, 0.95, 0.09, '#f4f4f0');
    box(sb, F, 0, 2.5, 0, w, 0.32, d, '#f4f4f0');
    box(sb, F, 0, 2.7, -0.4, 1.0, 0.14, 1.6, '#d9d6cf');
    box(sb, F, 0, 1.9, d / 2 + 0.01, w - 0.2, 1.0, 0.05, '#1d272e');
    box(sb, F, 0, 0.55, d / 2 + 0.06, w, 0.28, 0.14, '#3b3d3f'); box(sb, F, 0, 0.55, -d / 2 - 0.06, w, 0.28, 0.14, '#3b3d3f');
    [-1, 1].forEach(function (s) {
      box(sb, F, s * (w / 2 + 0.005), 1.75, d / 2 - 1.2, 0.04, 1.5, 1.0, '#26343d');
      box(gb, F, s * (w / 2 - 0.35), 0.8, d / 2 + 0.02, 0.28, 0.18, 0.04, '#fff3cf');
      box(gb, F, s * (w / 2 - 0.3), 0.92, -d / 2 - 0.02, 0.22, 0.26, 0.04, '#ff3b30');
      var Fs = new T.Matrix4().multiplyMatrices(F, c.frameAt(s * (w / 2 + 0.02), -0.4, s * PI / 2));
      fq(A, Fs, -1.7, 2.3, 1.7, 2.7, 0, 'pesero');
    });
    fq(A, F, -0.95, 2.42, 0.95, 2.62, d / 2 + 0.03, 'pesero');
    [-2.2, 2.2].forEach(function (z) { wheel(mb, F, 0, z, 0.38, w - 0.1); c2rod(mb, F, [-w / 2, 0.38, z], [w / 2, 0.38, z], 0.18, '#b9bec1'); });
  };

  // Puesto de tacos al pastor: trompo, lona tricolor, salsas y letrero (frente a +Z)
  W.models['puesto-tacos'] = function (c, k) {
    _c = c;
    var F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), mb = c.b('metal'), A = S(c).ab, box = c.box, cyl = c.cyl, G = c.G;
    box(sb, F, 0, 0.55, 0.2, 2.4, 1.1, 1.0, '#d9d1c0');
    box(mb, F, 0, 1.12, 0.2, 2.5, 0.06, 1.1, '#98a0a5');
    box(sb, F, 0, 1.3, -0.88, 2.5, 2.2, 0.06, '#2e6fa8');                          // lona azul del fondo
    cyl(sb, F, -0.7, 1.58, 0.15, 0.24, 0.86, '#b0482a', G.cyl);                    // trompo de pastor
    cyl(sb, F, -0.7, 1.58, 0.15, 0.255, 0.1, '#7d2c18', G.cyl); cyl(sb, F, -0.7, 1.88, 0.15, 0.255, 0.1, '#7d2c18', G.cyl);
    sb.addGeo(G.sphere, c.place(F, -0.7, 2.1, 0.15, 0.3, 0.28, 0.3), '#f2c230');   // piña
    box(gb, F, -0.7, 1.4, -0.12, 0.55, 0.8, 0.05, '#ff8a20');                      // brasa
    [['#c1121f', -0.1], ['#1f9d55', 0.2], ['#f77f00', 0.5]].forEach(function (s2) { cyl(sb, F, s2[1], 1.18, 0.5, 0.11, 0.08, s2[0], G.cyl); });   // salsas
    box(sb, F, 0.85, 1.2, 0.35, 0.5, 0.1, 0.4, '#e9e4d6');
    cyl(sb, F, 1.0, 0.45, -0.55, 0.2, 0.8, '#c9a227', G.cyl);                      // tanque de gas
    [-0.9, 0.9].forEach(function (x) { cyl(sb, F, x, 0.23, -0.55, 0.17, 0.45, '#8a8f93', G.cyl); });  // bancos
    var cols = ['#1f9d55', '#f7f7f2', '#d6262c'];
    for (var i = 0; i < 3; i++) sb.addGeo(G.box, c.place(F, -0.84 + i * 0.84, 2.28, 0.18, 0.84, 0.05, 1.9, 0, 0.14), cols[i]);   // lona tricolor
    [[-1.2, -0.9], [1.2, -0.9], [-1.2, 0.95], [1.2, 0.95]].forEach(function (p, j) { c.rod(mb, F, [p[0], 0, p[1]], [p[0], j < 2 ? 2.15 : 2.0, p[1]], 0.035, '#6d7479'); });
    fq(A, F, -1.1, 1.62, 1.1, 2.03, 1.09, 'tacos');
  };

  // Carrito de elotes y esquites con sombrilla (frente a +Z)
  W.models['carrito-elote'] = function (c, k) {
    _c = c;
    var F = c.frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), mb = c.b('metal'), A = S(c).ab, box = c.box, cyl = c.cyl, G = c.G;
    box(sb, F, 0, 0.7, 0, 1.6, 0.7, 0.85, '#a67c52');
    box(sb, F, 0, 1.08, 0, 1.7, 0.06, 0.95, '#d8cdb8');
    cyl(mb, F, 0.35, 1.38, 0, 0.3, 0.5, '#c4c9cc', G.cyl16);                      // olla de esquites
    cyl(mb, F, 0.35, 1.65, 0, 0.32, 0.05, '#9aa1a5', G.cyl16);
    for (var i = 0; i < 6; i++) cyl(sb, F, -0.7 + i * 0.12, 1.22, 0.05, 0.05, 0.2, '#f2c230', G.cyl);       // elotes
    [-0.75, 0.75].forEach(function (x) { c.rod(mb, F, [x, 0.36, -0.06], [x, 0.36, 0.06], 0.36, '#1b1b1b', G.cyl16); });
    c.rod(mb, F, [0.85, 0.9, -0.3], [1.2, 1.15, -0.3], 0.03, '#444'); c.rod(mb, F, [0.85, 0.9, 0.3], [1.2, 1.15, 0.3], 0.03, '#444');
    c.rod(mb, F, [-0.3, 1.1, 0], [-0.3, 2.15, 0], 0.03, '#555');
    sb.addGeo(G.dome, c.place(F, -0.3, 2.1, 0, 1.4, 0.5, 1.4), '#f4c430');
    cyl(sb, F, -0.3, 2.1, 0, 0.7, 0.05, '#d6262c', G.cyl16);
    fq(A, F, -0.7, 0.5, 0.7, 0.76, 0.435, 'elote');
  };

  // Estación de bici pública: docks rojos con bicis estacionadas
  W.models.ecobici = function (c, k) {
    _c = c;
    var F = new T.Matrix4().multiplyMatrices(c.frameAt(k.x, k.z, k.rot || 0), c.frameAt(0, -0.44, 0)), sb = c.b('solid'), mb = c.b('metal'), A = S(c).ab, box = c.box, rod = c.rod, G = c.G;
    var w = k.w || 6;
    box(sb, F, 0, 0.07, -0.55, w, 0.14, 0.5, '#4a5258');
    for (var i = 0; i < 6; i++) {
      var x = -w / 2 + 0.55 + i * 1.0;
      box(sb, F, x, 0.55, -0.55, 0.22, 0.95, 0.22, '#5a666d'); box(sb, F, x, 1.02, -0.55, 0.24, 0.1, 0.24, '#d71920');
      if (i === 2) continue;
      rod(mb, F, [x - 0.03, 0.33, 0.35], [x + 0.03, 0.33, 0.35], 0.33, '#1d1d1d', G.cyl16); rod(mb, F, [x - 0.03, 0.33, 1.35], [x + 0.03, 0.33, 1.35], 0.33, '#1d1d1d', G.cyl16);
      var R = [x, 0.33, 0.35], Fh = [x, 0.33, 1.35], BB = [x, 0.3, 0.75], Sx = [x, 0.9, 0.6], H = [x, 0.85, 1.2];
      [[R, BB], [BB, Sx], [R, Sx], [Sx, H], [BB, H], [H, Fh]].forEach(function (p) { rod(mb, F, p[0], p[1], 0.025, '#d71920'); });
      box(sb, F, x, 0.96, 0.58, 0.16, 0.05, 0.28, '#222'); box(mb, F, x, 1.0, 1.22, 0.55, 0.04, 0.04, '#333'); box(sb, F, x, 0.9, 1.48, 0.36, 0.2, 0.3, '#2a2a2a');
    }
    [-1, 1].forEach(function (s) { rod(mb, F, [s * (w / 2 - 0.2), 0, -0.8], [s * (w / 2 - 0.2), 1.75, -0.8], 0.04, '#5a666d'); });
    box(sb, F, 0, 1.55, -0.8, w - 0.4, 0.5, 0.05, '#d71920');
    fq(A, F, -1.6, 1.3, 1.6, 1.8, -0.774, 'bici');
    fq(A, new T.Matrix4().multiplyMatrices(F, c.frameAt(0, 0, PI)), -1.6, 1.3, 1.6, 1.8, 0.826, 'bici');
  };

  // ---------------------------------------------------------------- árboles de la Reforma
  W.trees.fresno = { trunk: '#7a6a55', canopy: ['#5f8f3e', '#6fa04a', '#7bae52', '#4f7d35'], height: 4.6, spread: 2.6 };
  W.trees.ahuehuete = { trunk: '#5b4a3a', canopy: ['#2f6b3c', '#3a7a45', '#2b5f38', '#468a4c'], height: 5.2, spread: 3.2 };

  // ---------------------------------------------------------------- fachadas
  var PORFI = ['#e9d8b8', '#dfc4a0', '#efdcc2', '#d9b99a', '#e7cfb8', '#d6c2a6', '#cfa88a'];
  function banner(c, lot, fr) {                                                  // bandera de México colgada de la fachada
    if (!fr || !lot.onPlay || lot.h < 16 || fr.L < 6 || lot.rnd() > 0.4) return;
    _c = c;
    var y = 10 + Math.floor(lot.rnd() * 3) * 3.4, A = S(c).ab;
    if (y + 2.2 > lot.h - 2) return;
    fq(A, fr.F, -1.5, y, 1.5, y + 1.875, 0.95, 'flag');
    c.rod(c.b('metal'), fr.F, [-1.55, y + 1.92, 0.93], [1.55, y + 1.92, 0.93], 0.03, '#333333');
  }
  W.facades.porfirio = function (c, lot, fr, opts) {
    var o = {}; for (var kk in (opts || {})) o[kk] = opts[kk]; if (!o.palette) o.palette = PORFI;
    var r = W.facades.classic(c, lot, fr, o);
    if (!o.far) banner(c, lot, fr);
    return r;
  };
  W.facades.reforma = function (c, lot, fr, opts) {
    var o = opts || {};
    var r = W.facades.modern(c, lot, fr, o);
    if (o.far || !fr) return r;
    _c = c;
    var H = lot.h, cx = (lot.x1 + lot.x2) / 2, cz = (lot.z1 + lot.z2) / 2, sb = c.b('solid'), mb = c.b('metal');
    if (H > 40 && lot.rnd() < 0.7) {                                             // remate tipo Torre Reforma: prisma, aguja y baliza
      var bw = Math.min(lot.x2 - lot.x1, lot.z2 - lot.z1) * 0.35;
      c.box(sb, null, cx, H + 2.4, cz, bw, 4.4, bw, '#cfd6da');
      c.box(sb, null, cx, H + 5.4, cz, bw * 0.55, 2.4, bw * 0.55, '#b7c0c5');
      c.rod(mb, null, [cx, H + 6.4, cz], [cx, H + 16, cz], 0.14, '#9aa3a8');
      c.box(c.b('glow'), null, cx, H + 16.2, cz, 0.4, 0.4, 0.4, '#ff3b30');
    }
    banner(c, lot, fr);
    return r;
  };

  // la tienda Vans (con vidrieras iluminadas) en la manzana oeste-sur; usa el sistema de locales de world.js
  if (W.shopsCfg) W.shopsCfg.cdmx = { flagship: { x: -48, z: -14 }, cycle: ['vans', 'cafe', 'skate', 'farmacia', 'vans', 'libreria', 'kiosco', 'skate'] };

  // ---------------------------------------------------------------- callejero: estaciones, papel picado, banderas, murales, carteles
  W.landmarks['cdmx-callejero'] = function (c, lm) {
    _c = c;
    var lv = c.level, st = S(c), A = st.ab, sb = c.b('solid'), mb = c.b('metal'), gb = c.b('glow'), box = c.box, rod = c.rod;
    // estaciones de Metrobús sobre las barandas 'R-est-*'
    (lv.features || []).forEach(function (f) {
      if (f.type !== 'rail' || !/^R-est-/.test(f.id || '')) return;
      var dx = f.x2 - f.x1, dz = f.z2 - f.z1, L = Math.hypot(dx, dz), F = c.frameAt((f.x1 + f.x2) / 2, (f.z1 + f.z2) / 2, Math.atan2(dx, dz));
      box(sb, F, 0, 3.74, 0, 7.0, 0.16, L + 1.0, '#eceeef');
      box(gb, F, 0, 3.64, 0, 0.3, 0.04, L - 1.0, '#fff6dc');
      for (var z = -L / 2; z <= L / 2 + 0.01; z += 3.5) box(mb, F, 0, 3.55, z, 7.0, 0.1, 0.1, '#59636a');
      [-1, 1].forEach(function (s) {
        box(sb, F, s * 3.5, 3.6, 0, 0.12, 0.46, L + 1.0, '#d71920');
        var Fs = new T.Matrix4().multiplyMatrices(F, c.frameAt(s * 3.57, 0, s * PI / 2));
        [-L / 4, L / 4].forEach(function (u) { fq(A, Fs, u - 1.75, 3.38, u + 1.75, 3.82, 0, 'metro'); });
        [-1, 0, 1].forEach(function (m) { var pz = m * (L / 2 - 1); rod(mb, F, [s * 3.1, 0, pz], [s * 3.1, 3.66, pz], 0.07, '#5a666d'); });
      });
    });
    // papel picado sobre Río Tíber (de fachada a fachada), con cordeles caídos
    [54, 63, 72, 81, 90].forEach(function (x, si) {
      var prev = null, N = 12;
      for (var i = 0; i <= N; i++) {
        var t = i / N, z = -8.8 + 17.6 * t, y = 8.7 - 1.3 * (1 - Math.pow(2 * t - 1, 2));
        if (prev) rod(mb, null, prev, [x, y, z], 0.014, '#e8d9a8');
        prev = [x, y, z];
      }
      for (var j = 0; j < 17; j++) {
        var tj = (j + 0.5) / 17, zj = -8.8 + 17.6 * tj, yj = 8.7 - 1.3 * (1 - Math.pow(2 * tj - 1, 2)), cell = 'pap' + ((j + si * 3) % 8);
        A.quad([x, yj - 0.66, zj - 0.43], [x, yj - 0.66, zj + 0.43], [x, yj, zj + 0.43], [x, yj, zj - 0.43], '#ffffff', uvOf(cell));
      }
    });
    // banderas de México en la glorieta (astas sólidas en las esquinas)
    [[15.5, 15.5], [-15.5, 15.5], [15.5, -15.5], [-15.5, -15.5]].forEach(function (p, pi2) {
      rod(mb, null, [p[0], 0, p[1]], [p[0], 9, p[1]], 0.06, '#c9ced1'); c.cyl(mb, null, p[0], 0.15, p[1], 0.22, 0.3, '#59636a', c.G.cyl16);
      mb.addGeo(c.G.sphere, c.place(null, p[0], 9.1, p[1], 0.3, 0.3, 0.3), '#d9b13b');
      var N = 6, fw = 3.2, fh = 2.0, y1 = 8.9, y0 = y1 - fh;
      for (var i = 0; i < N; i++) {
        var a0 = i / N, a1 = (i + 1) / N, d0 = Math.sin(a0 * 5 + pi2) * 0.22 * a0, d1 = Math.sin(a1 * 5 + pi2) * 0.22 * a1;
        A.quad([p[0] + a0 * fw, y0, p[1] + d0], [p[0] + a1 * fw, y0, p[1] + d1], [p[0] + a1 * fw, y1, p[1] + d1], [p[0] + a0 * fw, y1, p[1] + d0], '#ffffff', uvOf('flag', a0, a1));
      }
    });
    // carteles de calle (placas de dos caras sobre postes sólidos)
    function plate(x, y, z, rot, cell) {
      var Fp = c.frameAt(x, z, rot);
      box(sb, Fp, 0, y, 0, 1.5, 0.56, 0.04, '#0a3d91');
      fq(A, Fp, -0.75, y - 0.28, 0.75, y + 0.28, 0.022, cell);
      fq(A, c.frameAt(x, z, rot + PI), -0.75, y - 0.28, 0.75, y + 0.28, 0.022, cell);
    }
    [[41.4, 10.4, 'sTiber'], [-41.4, 10.4, 'sFlorencia'], [41.4, -10.4, 'sTiber'], [-41.4, -10.4, 'sFlorencia']].forEach(function (p) {
      rod(mb, null, [p[0], 0, p[1]], [p[0], 3.4, p[1]], 0.05, '#2b2e30');
      plate(p[0], 3.05, p[1], 0, 'sReforma'); plate(p[0], 2.4, p[1], PI / 2, p[2]);
    });
    [[46.6, 61], [-46.6, -61]].forEach(function (p) {
      rod(mb, null, [p[0], 0, p[1]], [p[0], 3.4, p[1]], 0.05, '#2b2e30');
      plate(p[0], 3.05, p[1], 0, 'sLerma'); plate(p[0], 2.4, p[1], PI / 2, 'sLerma');
    });
    // murales: muros de cierre de Río Tíber (este) y Florencia (oeste), con arte de skate en ambas caras
    [[99.4, 1], [-99.4, -1]].forEach(function (p) {
      var x = p[0], s = p[1];
      box(sb, null, x, 2.2, 0, 0.5, 4.4, 13, '#e4dac6'); box(sb, null, x, 4.46, 0, 0.62, 0.12, 13.2, '#cfc4ad');
      for (var z = -6.2; z <= 6.3; z += 12.4) box(sb, null, x, 2.2, z, 0.62, 4.4, 0.3, '#cfc4ad');
      var Fin = c.frameAt(x - s * 0.26, 0, -s * PI / 2), Fout = c.frameAt(x + s * 0.26, 0, s * PI / 2);
      fq(A, Fin, -6.1, 0.3, 6.1, 4.0, 0, s > 0 ? 'mural0' : 'mural3');
      fq(A, Fout, -6.1, 0.3, 6.1, 4.0, 0, s > 0 ? 'mural1' : 'mural2');
    });
    st.flush();
  };
})();
