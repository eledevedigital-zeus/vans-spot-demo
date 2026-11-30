// Montevideo · Plaza Independencia. Artigas en (0,0). Av. 18 de Julio corre hacia el este (+X) y arranca al
// lado del Palacio Salvo; la peatonal Sarandí sale hacia el oeste por la Puerta de la Ciudadela; Florida va al
// norte (+Z); al sur hay una avenida corta que baja a la Rambla y al río. Escala comprimida, igual que Buenos Aires.
// Los hitos (Salvo, Artigas, Ciudadela, Torre Ejecutiva) los dibuja js/render/cities/montevideo.js.
window.VS_LEVELS = window.VS_LEVELS || {};
(function () {
  var PI = Math.PI;
  var palm = function (x, z) { return { kind: 'circle', x: x, z: z, r: 0.45, h: 9, model: 'palma' }; };
  var pole = function (x, z) { return { kind: 'circle', x: x, z: z, r: 0.15, h: 3.4, model: 'none' }; };
  var range = function (a, b, s) { var o = []; for (var v = a; v <= b + 1e-6; v += s) o.push(v); return o; };

  window.VS_LEVELS['montevideo'] = {
    id: 'montevideo',
    cityId: 'montevideo',
    countryId: 'uy',
    name: { es: 'Montevideo · Plaza Independencia', en: 'Montevideo · Independence Square' },
    site: 'www.vans.com.uy',
    cheer: { es: '¡Vamo arriba, {nombre}!', en: 'Go {nombre}!' },
    // tarde despejada: horizonte cálido, cenit azul profundo, sol bajo y dorado
    theme: {
      sky: ['#fbdcae', '#3f8fe0'], fog: '#ecdcc2', sun: '#ffe0ae', sunWarm: 0.22,
      hemiSky: '#a8c8ee', hemiGround: '#cfa77a', streetTree: 'platano', bus: 'omnibus',
      // bandera de Uruguay dibujada (9 franjas y Sol de Mayo en el cantón) en mástiles de la plaza (decor.flags)
      flag: { draw: function (g, w, h) {
        var sh = h / 9; for (var i = 0; i < 9; i++) { g.fillStyle = i % 2 ? '#0038a8' : '#ffffff'; g.fillRect(0, i * sh, w, sh + 0.5); }
        var cw = w * 0.36, ch = sh * 5; g.fillStyle = '#ffffff'; g.fillRect(0, 0, cw, ch);
        var cx = cw / 2, cy = ch / 2, r = ch * 0.22; g.fillStyle = '#fcd116'; g.strokeStyle = '#7b3f00'; g.lineWidth = 1.2;
        for (var k = 0; k < 16; k++) { var a = k / 16 * Math.PI * 2, a2 = a + Math.PI / 16; g.beginPath(); g.moveTo(cx + Math.cos(a - 0.12) * r, cy + Math.sin(a - 0.12) * r); g.lineTo(cx + Math.cos(a) * r * 1.75, cy + Math.sin(a) * r * 1.75); g.lineTo(cx + Math.cos(a + 0.12) * r, cy + Math.sin(a + 0.12) * r); g.fill(); }
        g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.stroke();
      } },
      time: 'afternoon',
    },
    spawn: { x: 4, z: -70, heading: 0 },
    session: { seconds: 90 },

    playArea: [
      { x1: -58, z1: -52, x2: 58, z2: 52 },      // Plaza Independencia + calles que la rodean
      { x1: 56, z1: -13, x2: 120, z2: 13 },      // Av. 18 de Julio hacia el este
      { x1: -120, z1: -6, x2: -56, z2: 6 },      // Sarandí peatonal (Ciudad Vieja)
      { x1: -9, z1: 50, x2: 9, z2: 120 },        // peatonal Florida
      { x1: -34, z1: -112, x2: 22, z2: -50 },    // avenida al sur
      { x1: -70, z1: -130, x2: 70, z2: -108 },   // Rambla
    ],

    surfaces: [
      { type: 'sidewalk', rect: { x1: -60, z1: -54, x2: 60, z2: 54 } },
      { type: 'sidewalk', rect: { x1: 56, z1: -14, x2: 122, z2: 14 } },
      { type: 'sidewalk', rect: { x1: -36, z1: -114, x2: 24, z2: -50 } },
      { type: 'sidewalk', rect: { x1: -72, z1: -130, x2: 72, z2: -108 } },
      { type: 'asphalt', rect: { x1: -58, z1: -52, x2: 58, z2: 52 } },
      { type: 'asphalt', rect: { x1: 56, z1: -9.5, x2: 122, z2: 9.5 } },
      { type: 'asphalt', rect: { x1: -30, z1: -114, x2: 20, z2: -50 } },
      // la plaza: granito, adoquín de Sarandí, Florida y paseo de la Rambla
      { type: 'plaza', circle: { x: 0, z: 0, r: 40 } },
      { type: 'plaza', rect: { x1: -122, z1: -7, x2: -54, z2: 7 } },
      { type: 'plaza', rect: { x1: -10, z1: 50, x2: 10, z2: 122 } },
      { type: 'plaza', rect: { x1: -70, z1: -130, x2: 70, z2: -112 } },
      { type: 'sidewalk', circle: { x: 0, z: 0, r: 13 } },
      // canteros de la plaza
      { type: 'grass', rect: { x1: 21, z1: 21, x2: 31, z2: 31 } },
      { type: 'grass', rect: { x1: -31, z1: 21, x2: -21, z2: 31 } },
      { type: 'grass', rect: { x1: 21, z1: -31, x2: 31, z2: -21 } },
      { type: 'grass', rect: { x1: -31, z1: -31, x2: -21, z2: -21 } },
      { type: 'crosswalk', rect: { x1: -30, z1: -64, x2: 20, z2: -60 } },
      { type: 'crosswalk', rect: { x1: 60, z1: -9.5, x2: 64, z2: 9.5 } },
    ],

    blocks: [
      { x1: 9, z1: 52, x2: 58, z2: 120, h: 38, style: 'mvd-eclectic' },      // Florida este
      { x1: -58, z1: 52, x2: -9, z2: 120, h: 34, style: 'mvd-eclectic' },    // Florida oeste
      { x1: 58, z1: 39, x2: 122, z2: 120, h: 42, style: 'mvd-deco' },        // detrás del Salvo
      { x1: 84, z1: 13, x2: 122, z2: 39, h: 30, style: 'mvd-eclectic' },     // 18 de Julio norte
      { x1: 58, z1: -108, x2: 122, z2: -13, h: 36, style: 'mvd-deco' },      // 18 de Julio sur
      { x1: 22, z1: -108, x2: 58, z2: -52, h: 30, style: 'mvd-eclectic' },   // avenida sur, este
      { x1: -120, z1: 6, x2: -58, z2: 120, h: 36, style: 'mvd-eclectic' },   // Sarandí norte
      { x1: -120, z1: -108, x2: -58, z2: -6, h: 36, style: 'mvd-deco' },     // Sarandí sur
      { x1: -58, z1: -108, x2: -34, z2: -93, h: 30, style: 'mvd-eclectic' }, // flanco de la Torre
      { x1: -58, z1: -79, x2: -34, z2: -52, h: 26, style: 'mvd-estevez' },
      { x1: -72, z1: -138, x2: 72, z2: -130, h: 1.2, style: 'mvd-rambla' },  // muro de la Rambla (ya es río del otro lado)
    ],

    colliders: [
      // mástiles de bandera (los dibuja world.js desde decor.flags)
      { kind: 'circle', x: 46, z: 44, r: 0.15, h: 4.3, model: 'none' }, { kind: 'circle', x: -46, z: 44, r: 0.15, h: 4.3, model: 'none' },
      { kind: 'circle', x: 46, z: -44, r: 0.15, h: 4.3, model: 'none' }, { kind: 'circle', x: -46, z: -44, r: 0.15, h: 4.3, model: 'none' },
      // hitos dibujados por los landmarks (model 'none')
      { kind: 'box', x: 0, z: 0, w: 9.5, d: 9.5, h: 16, rot: 0, model: 'none' },            // pedestal de Artigas
      { kind: 'box', x: 71, z: 26, w: 26.6, d: 26.6, h: 100, rot: 0, model: 'none' },           // Palacio Salvo
      { kind: 'box', x: -54, z: 4.1, w: 4.6, d: 3.4, h: 7, rot: 0, model: 'none' },         // pilares de la Ciudadela
      { kind: 'box', x: -54, z: -4.1, w: 4.6, d: 3.4, h: 7, rot: 0, model: 'none' },
      { kind: 'box', x: -54, z: 8.8, w: 3.4, d: 6.2, h: 4.6, rot: 0, model: 'none' },       // alas bajas
      { kind: 'box', x: -54, z: -8.8, w: 3.4, d: 6.2, h: 4.6, rot: 0, model: 'none' },
      { kind: 'box', x: -46, z: -86, w: 22.8, d: 15, h: 72, rot: 0, model: 'none' },          // Torre Ejecutiva
      // palmeras de la plaza (las dibuja el modelo 'palma')
      // 33 palmeras (por los Treinta y Tres Orientales); fuera de la órbita de la cámara del menú
      palm(22, 22), palm(-22, 22), palm(22, -22), palm(-22, -22), palm(50, 24), palm(50, -24), palm(-48, 24), palm(-48, -24), palm(-50, 49.5), palm(-38, 49.5), palm(-26, 49.5), palm(26, 49.5), palm(38, 49.5), palm(50, 49.5), palm(-50, -49.5), palm(-38, -49.5), palm(-26, -49.5), palm(26, -49.5), palm(38, -49.5), palm(50, -49.5), palm(55.5, 16), palm(55.5, -16), palm(55.5, 30), palm(55.5, -30), palm(-55.5, 16), palm(-55.5, -16), palm(-55.5, 30), palm(-55.5, -30), palm(14, 44), palm(-14, 44), palm(14, -44), palm(-14, -44), palm(-44, -34),
      // ómnibus urbanos estacionados (uno en 18 de Julio)
      { kind: 'box', x: 53, z: -46, w: 2.6, d: 12, h: 3.2, rot: 0, model: 'omnibus' },
      { kind: 'box', x: 92, z: 6, w: 2.6, d: 12, h: 3.2, rot: PI / 2, model: 'omnibus' },
      { kind: 'box', x: -53, z: 46, w: 2.6, d: 12, h: 3.2, rot: PI, model: 'omnibus' },
      // postes de los carteles de calle (los dibuja el landmark mvd-extras)
      pole(60, 12.3), pole(-57.4, -6.6), pole(8.4, 52.8), pole(-28, -52.8), pole(0, -111.5), pole(14.5, 20),
    ],

    features: [
      // ---- Plaza: canteros alrededor de Artigas y barandas
      { type: 'ledge', id: 'L-art-n', x1: -8, z1: 16, x2: 8, z2: 16, h: 0.5, w: 0.7 },
      { type: 'ledge', id: 'L-art-s', x1: -8, z1: -16, x2: 8, z2: -16, h: 0.5, w: 0.7 },
      { type: 'ledge', id: 'L-art-e', x1: 16, z1: -8, x2: 16, z2: 8, h: 0.5, w: 0.7 },
      { type: 'ledge', id: 'L-art-w', x1: -16, z1: -8, x2: -16, z2: 8, h: 0.5, w: 0.7 },
      { type: 'rail', id: 'R-plaza-e', x1: 26, z1: 10, x2: 44, z2: 10, h: 0.9 },
      { type: 'rail', id: 'R-plaza-w', x1: -44, z1: -10, x2: -26, z2: -10, h: 0.9 },
      { type: 'rail', id: 'R-plaza-s', x1: 11, z1: -36, x2: 11, z2: -20, h: 0.9 },
      { type: 'rail', id: 'R-plaza-n', x1: -11, z1: 20, x2: -11, z2: 36, h: 0.9 },
      // kickers en las bocas de la plaza, mirando hacia el centro
      { type: 'ramp', id: 'K-sur', x: 4, z: -47, rot: 0, w: 4, len: 3, h: 1.2 },
      { type: 'ramp', id: 'K-norte', x: -4, z: 47, rot: PI, w: 4, len: 3, h: 1.2 },
      { type: 'ramp', id: 'K-este', x: 47, z: -5, rot: -PI / 2, w: 4, len: 3, h: 1.1 },
      { type: 'ramp', id: 'K-oeste', x: -47, z: 20, rot: PI / 2, w: 4, len: 3, h: 1.1 },
      // ---- Av. 18 de Julio
      { type: 'rail', id: 'R-18-n', x1: 66, z1: 11, x2: 94, z2: 11, h: 0.8 },
      { type: 'ledge', id: 'L-18-s', x1: 66, z1: -11, x2: 94, z2: -11, h: 0.5, w: 0.7 },
      { type: 'ramp', id: 'K-18', x: 82, z: -2, rot: -PI / 2, w: 4, len: 3, h: 1.1 },
      { type: 'ramp', id: 'B-este', x: 104, z: 0, rot: -PI / 2, w: 14, len: 5, h: 2.2 },
      // ---- Sarandí
      { type: 'rail', id: 'R-sar', x1: -96, z1: 4.2, x2: -66, z2: 4.2, h: 0.9 },
      { type: 'ledge', id: 'L-sar', x1: -96, z1: -4.2, x2: -66, z2: -4.2, h: 0.5, w: 0.7 },
      { type: 'ramp', id: 'B-oeste', x: -104, z: 0, rot: PI / 2, w: 6, len: 5, h: 2.2 },
      // ---- Florida
      { type: 'rail', id: 'R-flo', x1: 5, z1: 64, x2: 5, z2: 92, h: 0.9 },
      { type: 'ledge', id: 'L-flo', x1: -5, z1: 66, x2: -5, z2: 96, h: 0.45, w: 0.6 },
      { type: 'ramp', id: 'B-norte', x: 0, z: 106, rot: PI, w: 8, len: 5, h: 2.6 },
      // ---- avenida sur
      { type: 'rail', id: 'R-av-e', x1: 16, z1: -100, x2: 16, z2: -64, h: 0.9 },
      { type: 'ledge', id: 'L-av-w', x1: -26, z1: -100, x2: -26, z2: -62, h: 0.5, w: 0.7 },
      { type: 'ramp', id: 'B-sur', x: -8, z: -98, rot: 0, w: 14, len: 5, h: 2.2 },
      // ---- Rambla
      { type: 'ledge', id: 'L-rambla', x1: -50, z1: -126, x2: -12, z2: -126, h: 0.6, w: 0.8 },
      { type: 'rail', id: 'R-rambla', x1: 12, z1: -123, x2: 50, z2: -123, h: 0.9 },
      { type: 'ramp', id: 'K-rambla-w', x: -56, z: -118, rot: PI / 2, w: 4, len: 3, h: 1.1 },
      { type: 'ramp', id: 'K-rambla-e', x: 56, z: -118, rot: -PI / 2, w: 4, len: 3, h: 1.1 },
    ],

    // <checkers>
  // Damiselas Vans: sendas que enseñan lineas (generadas con una sim headless a partir de trayectorias reales).
  checkers: [
    { x: -14, y: 0.9, z: -30, gold: true },
    { x: 36, y: 0.9, z: 18, gold: true },
    { x: 68, y: 0.9, z: -5, gold: true },
    { x: -7, y: 0.9, z: 62, gold: true },
    { x: -80, y: 0.9, z: 3, gold: true },
    { x: 4, y: 0.9, z: -56.5 },
    { x: 4, y: 2.1, z: -45.4 },
    { x: 4, y: 0.9, z: -34.4 },
    { x: -4, y: 2.1, z: 45.4 },
    { x: -4, y: 0.9, z: 34.4 },
    { x: 56.5, y: 0.9, z: -5 },
    { x: 45.4, y: 2, z: -5 },
    { x: 34.4, y: 0.9, z: -5 },
    { x: -56.5, y: 0.9, z: 20 },
    { x: -45.4, y: 2, z: 20 },
    { x: -34.4, y: 0.9, z: 20 },
    { x: 91.5, y: 0.9, z: -2 },
    { x: 80.4, y: 2, z: -2 },
    { x: 114.5, y: 0.9, z: 0 },
    { x: 103.6, y: 2.2, z: 0 },
    { x: -114.5, y: 0.9, z: 0 },
    { x: -103.6, y: 2.2, z: 0 },
    { x: -92.5, y: 3.1, z: 0 },
    { x: 0, y: 0.9, z: 116.5 },
    { x: 0, y: 2.4, z: 105.6 },
    { x: 0, y: 4.3, z: 94.7 },
    { x: -8, y: 0.9, z: -108.5 },
    { x: -8, y: 2.2, z: -97.6 },
    { x: -8, y: 3.1, z: -86.5 },
    { x: -65.5, y: 0.9, z: -118 },
    { x: -54.4, y: 2, z: -118 },
    { x: -43.4, y: 0.9, z: -118 },
    { x: 65.5, y: 0.9, z: -118 },
    { x: 54.4, y: 2, z: -118 },
    { x: 43.4, y: 0.9, z: -118 },
    { x: 27, y: 1.8, z: 10 },
    { x: 43, y: 1.8, z: 10 },
    { x: -43, y: 1.8, z: -10 },
    { x: -27, y: 1.8, z: -10 },
    { x: 11, y: 1.8, z: -21 },
    { x: -11, y: 1.8, z: 21 },
    { x: 67, y: 1.7, z: 11 },
    { x: 93, y: 1.7, z: 11 },
    { x: 80, y: 1.4, z: -11 },
    { x: -67, y: 1.8, z: 4.2 },
    { x: 5, y: 1.8, z: 65 },
    { x: -5, y: 1.4, z: 81 },
    { x: 16, y: 1.8, z: -99 },
    { x: 16, y: 1.8, z: -65 },
    { x: -26, y: 1.4, z: -81 },
    { x: -31, y: 1.5, z: -126 },
    { x: 13, y: 1.8, z: -123 },
    { x: 4, y: 0.9, z: -66 },
    { x: 12, y: 0.9, z: -13 },
    { x: 80, y: 0.9, z: 9 },
    { x: 60, y: 0.9, z: 4 },
    { x: 10, y: 0.9, z: 38 },
    { x: 3, y: 0.9, z: 52 },
    { x: 3, y: 0.9, z: 78 },
    { x: -20, y: 0.9, z: 40 },
    { x: -34, y: 0.9, z: 34 },
    { x: -50, y: 0.9, z: 0 },
    { x: -60, y: 0.9, z: 0 },
  ],
  // </checkers>

    // Misión: V -> A -> N -> S en orden. Sur (V) -> 18 de Julio (A) -> Florida (N) -> Sarandí (S).
    pickups: [
      { x: 4, y: 1.0, z: -56, letter: 'V' },     // justo antes del kicker K-sur
      { x: 80, y: 1.9, z: 11, letter: 'A' },     // sobre la baranda de 18 de Julio (se junta haciendo grind)
      { x: 5, y: 1.9, z: 78, letter: 'N' },      // sobre la baranda de Florida
      { x: -98, y: 4.6, z: 0, letter: 'S' },     // alto, pasando el bank de Sarandí (se salta hacia el centro)
    ],

    landmarks: [
      { id: 'palacio-salvo', x: 71, z: 26, rot: 0 },
      { id: 'artigas', x: 0, z: 0, rot: 0 },
      { id: 'ciudadela', x: -54, z: 0, rot: 0 },
      { id: 'torre-ejecutiva', x: -46, z: -86, rot: 0 },
      { id: 'mvd-extras', x: 0, z: 0, rot: 0 },
    ],

    decor: {
      // mástiles con la bandera de Uruguay en las esquinas de la plaza
      flags: [{ x: 46, z: 44, rot: PI }, { x: -46, z: 44, rot: PI }, { x: 46, z: -44, rot: 0 }, { x: -46, z: -44, rot: 0 }],
      // plátanos en las veredas de 18 de Julio, Florida y la avenida sur (florecen los lapachos en la plaza)
      trees: []
        .concat(range(64, 116, 13).flatMap(function (x) { return [{ x: x, z: 12.3, kind: 'platano' }, { x: x, z: -12.3, kind: 'platano' }]; }))
        .concat(range(58, 98, 13).flatMap(function (z) { return [{ x: -8.2, z: z, kind: 'lapacho' }, { x: 8.2, z: z, kind: 'lapacho' }]; }))
        .concat(range(-108, -58, 14).flatMap(function (z) { return [{ x: -33, z: z, kind: 'platano' }, { x: 21.2, z: z, kind: 'platano' }]; }))
        .concat([{ x: -60.5, z: 18, kind: 'lapacho' }, { x: -60.5, z: -18, kind: 'lapacho' }]),
      lamps: [
        { x: 72, z: 12.6 }, { x: 98, z: 12.6 }, { x: 114, z: -12.6 }, { x: 70, z: -12.6 },
        { x: -22, z: -90 }, { x: -22, z: -66 }, { x: 18.6, z: -90 }, { x: 18.6, z: -80 },
        { x: -8.6, z: 60 }, { x: 8.6, z: 100 }, { x: -8.6, z: 100 },
        { x: -60, z: 5.6 }, { x: -86, z: 5.6 }, { x: -112, z: -5.6 },
        { x: -64, z: -116 }, { x: 0, z: -116 }, { x: 64, z: -116 },
        { x: 40, z: 40 }, { x: -40, z: 40 }, { x: 40, z: -44 }, { x: -40, z: -34 },
      ],
      billboards: [
        { x: -57.9, y: 14, z: -30, rot: PI / 2, w: 16, h: 7, text: 'VANS · OFF THE WALL', image: 'assets/ads/modelo-authentic.jpg' },
        { x: 100, y: 11, z: 12.9, rot: PI, w: 14, h: 6, text: 'VANS · 18 DE JULIO', image: 'assets/ads/modelo-old-skool.jpg' },
        { x: -90, y: 9, z: -5.9, rot: 0, w: 16, h: 4.5, text: 'VANS · SARANDÍ' },
        { x: -8.9, y: 11, z: 92, rot: PI / 2, w: 13, h: 5.5, text: 'VANS · FLORIDA', image: 'assets/ads/modelo-slip-on.jpg' },
        { x: 40, y: 10, z: -108, rot: PI, w: 18, h: 6, text: 'VANS · RAMBLA', image: 'assets/ads/modelo-sk8-hi.jpg' },
      ],
      // zapatillas 3D que salen del marco, siempre en altura
      shoeAds: [
        { x: 34, y: 16, z: 51.9, rot: PI, w: 14, h: 7, shoe: 'old-skool', text: 'OLD SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/old-skool-checker-lateral.png' },
        { x: 57.9, y: 16, z: -32, rot: -PI / 2, w: 14, h: 7, shoe: 'sk8-hi', text: 'SK8-HI', sub: 'OFF THE WALL', photo: 'assets/ads/sk8-hi-colgadas.png' },
        { x: -33, y: 16, z: 51.9, rot: PI, w: 13, h: 6.5, shoe: 'slip-on-checker', text: 'SLIP-ON', sub: 'CHECKERBOARD', photo: 'assets/ads/slip-on-checker-lateral.png' },
        { x: 110, y: 16, z: -12.9, rot: 0, w: 13, h: 6.5, shoe: 'knu-skool', text: 'KNU SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/knu-skool-lateral.png' },
      ],
    },
  };
})();
