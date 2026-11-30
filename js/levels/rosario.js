// Rosario · Monumento Nacional a la Bandera y la costanera del Paraná. Escala comprimida; este (+X) = el río.
//   x -122..-50  casco urbano (fachadas de principios del siglo XX) cortado por el Pasaje (z 0, peatonal adoquinada) y dos calles
//   x -50..-32   Av. Belgrano (corre a lo largo de Z) · x -32..46 el Parque: Plaza Cívica, estanque, escalinata y propileo
//   x 28..40     la proa de la torre (el monumento mira al río) · x 44..84 la costanera: mosaico, farolas, barandas y el Paraná
// Los hitos (monumento y costanera) los dibuja js/render/cities/rosario.js. Anillo de juego: Belgrano - calle norte -
// costanera - calle sur; el Pasaje lleva de la salida a la Plaza Cívica y la escalinata.
window.VS_LEVELS = window.VS_LEVELS || {};
(function () {
  var PI = Math.PI;
  var none = function (x, z, r, h) { return { kind: 'circle', x: x, z: z, r: r, h: h, model: 'none' }; };
  var boxc = function (x1, z1, x2, z2, h) { return { kind: 'box', x: (x1 + x2) / 2, z: (z1 + z2) / 2, w: x2 - x1, d: z2 - z1, h: h, rot: 0, model: 'none' }; };
  var pole = function (x, z) { return none(x, z, 0.15, 3.4); };

  // ---- farolas de brazo curvo: sobre la baranda del río y a lo largo del Pasaje y de Belgrano
  var lamps = [];
  for (var lz = -104; lz <= 104; lz += 16) lamps.push({ x: 81.4, z: lz });
  [-112, -96, -80, -64].forEach(function (x) { lamps.push({ x: x, z: 5.6 }); lamps.push({ x: x, z: -5.6 }); });
  [-96, -80, -64, 80, 96].forEach(function (z) { lamps.push({ x: -47.6, z: z }); });
  [-96, -64, 64, 96].forEach(function (z) { lamps.push({ x: -34.4, z: z }); });
  var lampColliders = lamps.map(function (l) { return none(l.x, l.z, 0.16, 6.6); });

  // ---- árboles nativos: jacarandá, palo borracho, ceibo y lapacho
  var trees = [];
  var tr = function (x, z, kind) { trees.push({ x: x, z: z, kind: kind }); };
  // Belgrano: veredas con arbolado alterno
  [-108, -86, -52, -30, 30, 52, 92, 110].forEach(function (z, i) { tr(-48.2, z, i % 2 ? 'palo-borracho' : 'jacaranda'); });
  [-108, -86, -52, -30, 30, 52, 92, 110].forEach(function (z, i) { tr(-33.8, z, i % 2 ? 'ceibo' : 'lapacho'); });
  // el Parque
  [[-20, 49, 'jacaranda'], [-8, 56, 'palo-borracho'], [4, 58, 'ceibo'], [16, 57, 'lapacho'], [30, 58, 'jacaranda'], [38, 46, 'palo-borracho'],
    [-26, 40, 'lapacho'], [32, 38, 'ceibo'], [-28, 56, 'ceibo'], [8, 40, 'jacaranda'],
    [-20, -49, 'palo-borracho'], [-6, -57, 'jacaranda'], [6, -58, 'ceibo'], [18, -55, 'lapacho'], [30, -57, 'palo-borracho'], [38, -44, 'jacaranda'],
    [-26, -40, 'ceibo'], [32, -38, 'lapacho'], [-28, -57, 'jacaranda'], [10, -40, 'palo-borracho'],
    [-30, 24, 'jacaranda'], [-30, -24, 'jacaranda'], [42, 24, 'ceibo'], [42, -24, 'ceibo'], [44, 12, 'palo-borracho'], [44, -12, 'palo-borracho']
  ].forEach(function (t) { tr(t[0], t[1], t[2]); });
  // costanera: hilera de ceibos y lapachos al pie del parque, palos borrachos al borde
  [-110, -90, -70, -50, -26, 14, 40, 62, 84, 110].forEach(function (z, i) { tr(46.4, z, i % 3 === 0 ? 'lapacho' : i % 3 === 1 ? 'ceibo' : 'palo-borracho'); });
  // calles norte y sur
  [[-104, 63.4], [-80, 83.0], [-100, -63.4], [-76, -83.0]].forEach(function (t, i) { tr(t[0], t[1], ['jacaranda', 'lapacho', 'ceibo', 'palo-borracho'][i]); });

  var LV = window.VS_LEVELS['rosario'] = {
    id: 'rosario', skySkipX: 250,
    cityId: 'rosario',
    countryId: 'ar',
    name: { es: 'Rosario · Monumento a la Bandera', en: 'Rosario · Flag Memorial' },
    site: 'www.vans.com.ar',
    cheer: { es: '¡Dale que podés, {nombre}!', en: 'Go {nombre}!' },
    // tarde clara sobre el Paraná: cielo celeste, horizonte cálido, sol bajo a la izquierda del río
    theme: {
      sky: ['#f4dcb4', '#5a9edf'], fog: '#e9dcc3', sun: '#ffe2b0', sunWarm: 0.24,
      hemiSky: '#aecbee', hemiGround: '#cdb08a', streetTree: 'jacaranda', bus: 'colectivo',
      // bandera argentina: celeste y blanca con el Sol de Mayo
      flag: { stripes: ['#74acdf', '#f7f7f2', '#74acdf'], sun: '#f6b40e' },
      time: 'afternoon',
    },
    spawn: { x: -90, z: 0, heading: PI / 2 },
    session: { seconds: 90 },

    playArea: [
      { x1: -122, z1: -7, x2: -48, z2: 7 },        // Pasaje peatonal
      { x1: -122, z1: 62.5, x2: -48, z2: 83.5 },   // calle norte
      { x1: -122, z1: -83.5, x2: -48, z2: -62.5 }, // calle sur
      { x1: -50, z1: -118, x2: -32, z2: 118 },     // Av. Belgrano
      { x1: -32, z1: -62, x2: 0, z2: 62 },         // Plaza Cívica y parque oeste
      { x1: -4, z1: -62, x2: 46, z2: 62 },         // parque este y monumento
      { x1: -32, z1: 62, x2: 46, z2: 83.5 },       // paseo norte
      { x1: -32, z1: -83.5, x2: 46, z2: -62 },     // paseo sur
      { x1: 44, z1: -118, x2: 84, z2: 118 },       // costanera
    ],

    surfaces: [
      // veredas en tiras finas (menos de 6 m de ancho: así world.js no siembra arbolado de relleno al horizonte)
      { type: 'sidewalk', rect: { x1: -50, z1: -122, x2: -46, z2: 122 } },
      { type: 'sidewalk', rect: { x1: -36, z1: -122, x2: -32, z2: 122 } },
      { type: 'sidewalk', rect: { x1: -124, z1: -7.5, x2: -48, z2: 7.5 } },
      { type: 'sidewalk', rect: { x1: -124, z1: 62.5, x2: -36, z2: 64.5 } },
      { type: 'sidewalk', rect: { x1: -124, z1: 81.5, x2: -36, z2: 84 } },
      { type: 'sidewalk', rect: { x1: -124, z1: -64.5, x2: -36, z2: -62.5 } },
      { type: 'sidewalk', rect: { x1: -124, z1: -84, x2: -36, z2: -81.5 } },
      { type: 'sidewalk', rect: { x1: -36, z1: 62.5, x2: 46, z2: 84 } },
      { type: 'sidewalk', rect: { x1: -36, z1: -84, x2: 46, z2: -62.5 } },
      { type: 'sidewalk', rect: { x1: 42, z1: -122, x2: 46, z2: 122 } },
      { type: 'asphalt', rect: { x1: -46, z1: -124, x2: -36, z2: 124 } },
      { type: 'asphalt', rect: { x1: -124, z1: 64.5, x2: -36, z2: 81.5 } },
      { type: 'asphalt', rect: { x1: -124, z1: -81.5, x2: -36, z2: -64.5 } },
      { type: 'grass', rect: { x1: -32, z1: -62, x2: 46, z2: 62 } },
      // Pasaje adoquinado, Plaza Cívica, terreno del monumento y costanera de adoquín
      { type: 'plaza', rect: { x1: -124, z1: -6.5, x2: -50, z2: 6.5 } },
      { type: 'plaza', rect: { x1: -32, z1: -34, x2: -4, z2: 34 } },
      { type: 'plaza', rect: { x1: -4, z1: -30, x2: 44, z2: 30 } },
      { type: 'plaza', rect: { x1: 46, z1: -122, x2: 84, z2: 122 } },
      // caminos del parque
      { type: 'sidewalk', rect: { x1: -4, z1: 39, x2: 46, z2: 43 } },
      { type: 'sidewalk', rect: { x1: -4, z1: -43, x2: 46, z2: -39 } },
      { type: 'sidewalk', rect: { x1: -32, z1: 44, x2: -28, z2: 62 } },
      { type: 'sidewalk', rect: { x1: -32, z1: -62, x2: -28, z2: -44 } },
      { type: 'crosswalk', rect: { x1: -46, z1: -3.5, x2: -36, z2: 3.5 } },
      { type: 'crosswalk', rect: { x1: -56, z1: 64.5, x2: -52, z2: 81.5 } },
      { type: 'crosswalk', rect: { x1: -56, z1: -81.5, x2: -52, z2: -64.5 } },
    ],

    blocks: [
      { x1: -122, z1: 7.5, x2: -50, z2: 62, h: 30, style: 'ros-belle' },       // casco, norte del Pasaje
      { x1: -122, z1: -62, x2: -50, z2: -7.5, h: 30, style: 'ros-belle' },     // casco, sur del Pasaje
      { x1: -122, z1: 84, x2: -50, z2: 120, h: 34, style: 'ros-belle' },
      { x1: -122, z1: -120, x2: -50, z2: -84, h: 34, style: 'ros-belle' },
      { x1: -31.5, z1: 85, x2: 42, z2: 120, h: 60, style: 'ros-torre' },       // torres de departamentos junto al parque
      { x1: -31.5, z1: -120, x2: 42, z2: -85, h: 48, style: 'ros-torre' },
      { x1: 92, z1: -120, x2: 94, z2: 120, h: 1.2, style: 'ros-muro' },        // el río: nada que dibujar
    ],

    colliders: [
      // mástiles con la bandera argentina (los dibuja world.js desde decor.flags)
      none(-31, 7, 0.15, 4.3), none(-31, -7, 0.15, 4.3), none(-31, 20, 0.15, 4.3), none(-31, -20, 0.15, 4.3), none(-31, 31, 0.15, 4.3), none(-31, -31, 0.15, 4.3),
      // el monumento (lo dibuja el hito 'monumento-bandera')
      boxc(-1.4, -28.5, 28, 28.5, 1.2),          // terraza del propileo
      boxc(-7.8, -15, -1.4, 15, 1.2),            // escalinata central
      boxc(-22.5, -12.5, -10.5, 12.5, 0.5),      // estanque
      boxc(22, -4, 30, 4, 72),                   // fuste de la torre
      boxc(28, -8, 35, 8, 9),                    // proa: cuerpo
      boxc(35, -4.5, 40, 4.5, 9),                // proa: punta
      none(-24.6, 13.4, 1.0, 3.6), none(-24.6, -13.4, 1.0, 3.6), none(-24.6, 5, 1.0, 3.6), none(-24.6, -5, 1.0, 3.6),   // esculturas blancas
      // costanera: baranda del río y farolas de brazo curvo
      boxc(83.5, -118, 84.1, 118, 1.3),
    ].concat(lampColliders).concat([
      // postes de los carteles de calle
      pole(-35.2, 7.8), pole(-47.8, -7.8), pole(45.5, 63.5), pole(45.5, -63.5),
    ]),

    features: [
      // ---- Pasaje (peatonal adoquinada): del arranque a la Plaza Cívica
      { type: 'rail', id: 'R-pasaje', x1: -104, z1: 4.2, x2: -80, z2: 4.2, h: 0.9 },
      { type: 'ledge', id: 'L-pasaje', x1: -100, z1: -4.2, x2: -74, z2: -4.2, h: 0.5, w: 0.7 },
      { type: 'ramp', id: 'K-pasaje', x: -62, z: 0, rot: PI / 2, w: 4.5, len: 3, h: 1.1 },
      { type: 'ramp', id: 'B-oeste', x: -108, z: 0, rot: -PI / 2, w: 6, len: 5, h: 2.0 },
      // ---- Av. Belgrano
      { type: 'ramp', id: 'K-belgrano', x: -41, z: -100, rot: 0, w: 4.5, len: 3, h: 1.2 },
      { type: 'rail', id: 'R-belgrano-e', x1: -34, z1: 22, x2: -34, z2: 52, h: 0.85 },
      { type: 'ledge', id: 'L-belgrano-w', x1: -48, z1: -58, x2: -48, z2: -26, h: 0.45, w: 0.7 },
      { type: 'ramp', id: 'B-belgrano', x: -41, z: 100, rot: PI, w: 8, len: 5, h: 1.8 },
      // ---- calle norte y calle sur
      { type: 'ledge', id: 'L-calle-n', x1: -100, z1: 76, x2: -72, z2: 76, h: 0.5, w: 0.7 },
      { type: 'rail', id: 'R-calle-n', x1: -98, z1: 70, x2: -70, z2: 70, h: 0.85 },
      { type: 'ramp', id: 'B-calle-n', x: -108, z: 73, rot: -PI / 2, w: 10, len: 5, h: 1.9 },
      { type: 'ramp', id: 'K-calle-s', x: -70, z: -73, rot: -PI / 2, w: 4.5, len: 3, h: 1.1 },
      { type: 'rail', id: 'R-calle-s', x1: -110, z1: -68, x2: -84, z2: -68, h: 0.9 },
      { type: 'ledge', id: 'L-calle-s', x1: -118, z1: -78, x2: -90, z2: -78, h: 0.55, w: 0.7 },
      // ---- Plaza Cívica: estanque, escalinata (cuatro escalones que se pican) y bank
      { type: 'ledge', id: 'L-estanque-n', x1: -22, z1: 12.9, x2: -11, z2: 12.9, h: 0.5, w: 0.6 },
      { type: 'ledge', id: 'L-estanque-s', x1: -22, z1: -12.9, x2: -11, z2: -12.9, h: 0.5, w: 0.6 },
      { type: 'ledge', id: 'L-esc-n1', x1: -7, z1: 15.5, x2: -7, z2: 28.5, h: 0.3, w: 1.6 },
      { type: 'ledge', id: 'L-esc-n2', x1: -5.4, z1: 15.5, x2: -5.4, z2: 28.5, h: 0.6, w: 1.6 },
      { type: 'ledge', id: 'L-esc-n3', x1: -3.8, z1: 15.5, x2: -3.8, z2: 28.5, h: 0.9, w: 1.6 },
      { type: 'ledge', id: 'L-esc-n4', x1: -2.2, z1: 15.5, x2: -2.2, z2: 28.5, h: 1.2, w: 1.6 },
      { type: 'ledge', id: 'L-esc-s1', x1: -7, z1: -28.5, x2: -7, z2: -15.5, h: 0.3, w: 1.6 },
      { type: 'ledge', id: 'L-esc-s2', x1: -5.4, z1: -28.5, x2: -5.4, z2: -15.5, h: 0.6, w: 1.6 },
      { type: 'ledge', id: 'L-esc-s3', x1: -3.8, z1: -28.5, x2: -3.8, z2: -15.5, h: 0.9, w: 1.6 },
      { type: 'ledge', id: 'L-esc-s4', x1: -2.2, z1: -28.5, x2: -2.2, z2: -15.5, h: 1.2, w: 1.6 },
      { type: 'ramp', id: 'K-esc-n', x: -16, z: 22, rot: PI / 2, w: 4.5, len: 3, h: 1.0 },
      { type: 'ramp', id: 'B-esc-s', x: -17, z: -22, rot: PI / 2, w: 8, len: 5, h: 1.5 },
      { type: 'rail', id: 'R-civ-n', x1: -29, z1: 29, x2: -19, z2: 29, h: 0.85 },
      { type: 'ledge', id: 'L-banco-civ', x1: -29, z1: -31, x2: -19, z2: -31, h: 0.45, w: 0.7 },
      // ---- el Parque
      { type: 'ledge', id: 'L-cantero-n', x1: -20, z1: 48, x2: -6, z2: 48, h: 0.5, w: 0.7 },
      { type: 'rail', id: 'R-parque-n', x1: 6, z1: 50, x2: 26, z2: 50, h: 0.9 },
      { type: 'ramp', id: 'K-parque-n', x: -18, z: 55, rot: PI / 2, w: 4, len: 3, h: 1.2 },
      { type: 'ledge', id: 'L-parque-s', x1: 0, z1: -50, x2: 20, z2: -50, h: 0.5, w: 0.7 },
      { type: 'rail', id: 'R-parque-s', x1: -24, z1: -46, x2: -8, z2: -46, h: 0.85 },
      { type: 'ramp', id: 'B-parque-s', x: 36, z: -48, rot: PI, w: 6, len: 5, h: 1.6 },
      // ---- paseos norte y sur
      { type: 'rail', id: 'R-ring-n', x1: -14, z1: 70, x2: 14, z2: 70, h: 0.9 },
      { type: 'ledge', id: 'L-ring-n', x1: 18, z1: 76, x2: 42, z2: 76, h: 0.5, w: 0.7 },
      { type: 'ramp', id: 'K-ring-n', x: -20, z: 76, rot: PI / 2, w: 4, len: 3, h: 1.1 },
      { type: 'rail', id: 'R-ring-s', x1: -6, z1: -70, x2: 22, z2: -70, h: 0.85 },
      { type: 'ledge', id: 'L-ring-s', x1: 26, z1: -76, x2: 44, z2: -76, h: 0.55, w: 0.7 },
      { type: 'ramp', id: 'B-ring-s', x: -20, z: -73, rot: PI / 2, w: 6, len: 5, h: 1.5 },
      // ---- costanera
      { type: 'ledge', id: 'L-mosaico-a', x1: 51.2, z1: -72, x2: 51.2, z2: -46, h: 0.35, w: 0.6 },
      { type: 'ledge', id: 'L-mosaico-b', x1: 51.2, z1: -42, x2: 51.2, z2: -16, h: 0.35, w: 0.6 },
      { type: 'rail', id: 'R-costa-rio', x1: 78.5, z1: -12, x2: 78.5, z2: 22, h: 0.9 },
      { type: 'rail', id: 'R-costa-n', x1: 66, z1: 30, x2: 66, z2: 62, h: 0.9 },
      { type: 'ledge', id: 'L-banco-costa-1', x1: 49, z1: 20, x2: 49, z2: 32, h: 0.45, w: 0.7 },
      { type: 'ledge', id: 'L-banco-costa-2', x1: 49, z1: -12, x2: 49, z2: 0, h: 0.45, w: 0.7 },
      { type: 'ramp', id: 'K-costa-1', x: 60, z: -98, rot: 0, w: 4.5, len: 3, h: 1.2 },
      { type: 'ramp', id: 'K-costa-2', x: 56, z: 10, rot: PI / 2, w: 4, len: 3, h: 1.1 },
      { type: 'ramp', id: 'B-costa-n', x: 66, z: 98, rot: 0, w: 10, len: 5, h: 2.0 },
      { type: 'ramp', id: 'B-costa-s', x: 76, z: -108, rot: 0, w: 8, len: 5, h: 1.6 },
    ],

    // <checkers>
    // Damiselas Vans: sendas que enseñan líneas (generadas con la geometría del sim a partir de los features).
    checkers: [
      { x: -110.4, y: 2.9, z: 0, gold: true },
      { x: -2.2, y: 2.1, z: 22, gold: true },
      { x: -2.2, y: 2.1, z: -22, gold: true },
      { x: 0, y: 1.8, z: 70, gold: true },
      { x: 66, y: 1.8, z: 36.4, gold: true },
      { x: -92, y: 1.8, z: 4.2 },
      { x: -87, y: 1.4, z: -4.2 },
      { x: -60.6, y: 2, z: 0 },
      { x: -50, y: 0.9, z: 0 },
      { x: -121, y: 0.9, z: 0 },
      { x: -41, y: 2.1, z: -98.6 },
      { x: -41, y: 0.9, z: -88 },
      { x: -34, y: 1.8, z: 37 },
      { x: -48, y: 1.4, z: -42 },
      { x: -41, y: 2.7, z: 97.6 },
      { x: -41, y: 0.9, z: 87 },
      { x: -86, y: 1.4, z: 76 },
      { x: -84, y: 1.8, z: 70 },
      { x: -110.4, y: 2.8, z: 73 },
      { x: -121, y: 0.9, z: 73 },
      { x: -71.4, y: 2, z: -73 },
      { x: -82, y: 0.9, z: -73 },
      { x: -97, y: 1.8, z: -68 },
      { x: -104, y: 1.5, z: -78 },
      { x: -16.5, y: 1.4, z: 12.9 },
      { x: -16.5, y: 1.4, z: -12.9 },
      { x: -14.6, y: 1.9, z: 22 },
      { x: -14.6, y: 2.4, z: -22 },
      { x: -24, y: 1.8, z: 29 },
      { x: -24, y: 1.4, z: -31 },
      { x: -13, y: 1.4, z: 48 },
      { x: 16, y: 1.8, z: 50 },
      { x: -16.6, y: 2.1, z: 55 },
      { x: -6, y: 0.9, z: 55 },
      { x: 10, y: 1.4, z: -50 },
      { x: -16, y: 1.8, z: -46 },
      { x: 36, y: 2.5, z: -50.4 },
      { x: 36, y: 0.9, z: -61 },
      { x: 30, y: 1.4, z: 76 },
      { x: -18.6, y: 2, z: 76 },
      { x: -8, y: 0.9, z: 76 },
      { x: 8, y: 1.8, z: -70 },
      { x: 35, y: 1.5, z: -76 },
      { x: -17.6, y: 2.4, z: -73 },
      { x: -7, y: 0.9, z: -73 },
      { x: 51.2, y: 1.3, z: -59 },
      { x: 51.2, y: 1.3, z: -29 },
      { x: 78.5, y: 1.8, z: 5 },
      { x: 66, y: 1.8, z: 46 },
      { x: 49, y: 1.4, z: 26 },
      { x: 49, y: 1.4, z: -6 },
      { x: 60, y: 2.1, z: -96.6 },
      { x: 60, y: 0.9, z: -86 },
      { x: 57.4, y: 2, z: 10 },
      { x: 68, y: 0.9, z: 10 },
      { x: 66, y: 2.9, z: 100.4 },
      { x: 66, y: 0.9, z: 111 },
      { x: 76, y: 2.5, z: -105.6 },
      { x: 76, y: 0.9, z: -95 },
      { x: -72, y: 0.9, z: 0 },
      { x: -41, y: 0.9, z: 0 },
      { x: -26, y: 0.9, z: 8 },
      { x: -9.2, y: 0.9, z: 32 },
      { x: 4, y: 0.9, z: 41 },
      { x: 24, y: 0.9, z: 41 },
      { x: 48, y: 0.9, z: 41 },
      { x: 60, y: 0.9, z: 60 },
      { x: 66, y: 0.9, z: 90 },
      { x: 58, y: 0.9, z: 12 },
      { x: 62, y: 0.9, z: -30 },
      { x: -41, y: 0.9, z: -40 },
      { x: -41, y: 0.9, z: 40 },
      { x: -41, y: 0.9, z: 80 },
      { x: -90, y: 0.9, z: 0 },
      { x: -100, y: 0.9, z: 73 },
      { x: -100, y: 0.9, z: -73 },
      { x: 0, y: 0.9, z: 76 },
      { x: 12, y: 0.9, z: -76 },
      { x: 30, y: 0.9, z: 45 },
      { x: 30, y: 0.9, z: -45 },
      { x: 50, y: 0.9, z: -100 },
      { x: 66, y: 0.9, z: -4 },
    ],
    // </checkers>

    // Misión: V -> A -> N -> S, todas en suelo libre (y 1,0). Belgrano (V) -> parque (A) -> costanera norte (N) -> costanera sur (S).
    pickups: [
      { x: -44, y: 1.0, z: -20, letter: 'V' },    // Av. Belgrano, suelo libre
      { x: 16, y: 1.0, z: 36, letter: 'A' },      // el Parque, al norte del monumento, suelo libre
      { x: 52, y: 1.0, z: 70, letter: 'N' },      // costanera norte, suelo libre
      { x: 64, y: 1.0, z: -86, letter: 'S' },     // costanera sur, suelo libre
    ],

    landmarks: [
      { id: 'monumento-bandera', x: 0, z: 0, rot: 0 },
      { id: 'ros-costanera', x: 60, z: 0, rot: 0 },
    ],

    decor: {
      // mástiles con la bandera argentina frente a la Plaza Cívica (el paño flamea hacia el río)
      flags: [{ x: -31, z: 7, rot: 0 }, { x: -31, z: -7, rot: 0 }, { x: -31, z: 20, rot: 0 }, { x: -31, z: -20, rot: 0 }, { x: -31, z: 31, rot: 0 }, { x: -31, z: -31, rot: 0 }],
      trees: trees,
      lamps: [],
      // las farolas de brazo curvo las dibuja el hito 'ros-costanera' (colliders en la lista de arriba)
      curvedLamps: lamps,
      billboards: [
        { x: -49.9, y: 16, z: -48, rot: PI / 2, w: 16, h: 6.5, text: 'VANS · ROSARIO', image: 'assets/ads/modelo-old-skool.jpg' },
        { x: 10, y: 24, z: 84.9, rot: PI, w: 16, h: 7, text: 'VANS · OFF THE WALL', image: 'assets/ads/modelo-authentic.jpg' },
        { x: 14, y: 20, z: -84.9, rot: 0, w: 15, h: 6.5, text: 'VANS · COSTANERA', image: 'assets/ads/modelo-slip-on.jpg' },
        { x: -90, y: 13, z: 7.4, rot: PI, w: 15, h: 5, text: 'VANS · PASAJE' },
        { x: -100, y: 13, z: -7.4, rot: 0, w: 15, h: 5, text: 'VANS · ROSARIO', image: 'assets/ads/modelo-sk8-hi.jpg' },
      ],
      shoeAds: [
        { x: -31.6, y: 26, z: 100, rot: -PI / 2, w: 14, h: 7, shoe: 'old-skool', text: 'OLD SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/old-skool-checker-lateral.png' },
        { x: -31.6, y: 22, z: -100, rot: -PI / 2, w: 13, h: 6.5, shoe: 'sk8-hi', text: 'SK8-HI', sub: 'OFF THE WALL', photo: 'assets/ads/sk8-hi-colgadas.png' },
        { x: -50.1, y: 18, z: 30, rot: PI / 2, w: 13, h: 6.5, shoe: 'slip-on-checker', text: 'SLIP-ON', sub: 'CHECKERBOARD', photo: 'assets/ads/slip-on-checker-lateral.png' },
        { x: 42.1, y: 30, z: 102, rot: PI / 2, w: 13, h: 6.5, shoe: 'knu-skool', text: 'KNU SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/knu-skool-lateral.png' },
      ],
    },
  };

  // los árboles no pisan rampas, barandas, cantos ni sólidos del nivel (2,2 m de colchón; 5 m en las rampas)
  (function () {
    function segDist(px, pz, x1, z1, x2, z2) { var dx = x2 - x1, dz = z2 - z1, l2 = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / l2)); return Math.hypot(px - x1 - t * dx, pz - z1 - t * dz); }
    LV.decor.trees = LV.decor.trees.filter(function (t) {
      for (var i = 0; i < LV.features.length; i++) {
        var f = LV.features[i];
        if (f.type === 'ramp') { if (Math.hypot(t.x - f.x, t.z - f.z) < 7 + f.w / 2) return false; }
        else if (segDist(t.x, t.z, f.x1, f.z1, f.x2, f.z2) < 2.2) return false;
      }
      for (var j = 0; j < LV.colliders.length; j++) {
        var k = LV.colliders[j];
        if (k.kind === 'circle') { if (Math.hypot(t.x - k.x, t.z - k.z) < k.r + 2.0) return false; }
        else if (Math.abs(t.x - k.x) < k.w / 2 + 2.0 && Math.abs(t.z - k.z) < k.d / 2 + 2.0) return false;
      }
      return true;
    });
  })();
})();
