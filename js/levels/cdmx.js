// Ciudad de México · Paseo de la Reforma en la Glorieta del Ángel de la Independencia. El Ángel está en (0,0).
// Reforma corre a lo largo de Z (norte = +Z). Río Tíber (este) y Florencia (oeste) cruzan a lo largo de X.
// Escala comprimida para que sea jugable; las proporciones evocan el lugar real.
// Dibuja el mundo: js/render/cities/cdmx.js (landmarks 'angel-independencia' y 'cdmx-callejero', modelos, fachadas y árboles).
window.VS_LEVELS = window.VS_LEVELS || {};
window.VS_LEVELS['cdmx'] = (function () {
  var PI = Math.PI;

  // Paradas de Metrobús (isla central de 7 m con baranda al medio). Los postes del techo son SÓLIDOS
  // y los dibuja js/render/cities/cdmx.js con la misma fórmula: x = cx ± 3.1, z = z1+1, medio, z2-1.
  var STATIONS = [
    { id: 'R-est-nw', x: -11.5, z1: 34, z2: 62 },
    { id: 'R-est-ne', x: 11.5, z1: 34, z2: 62 },
    { id: 'R-est-sw', x: -11.5, z1: -62, z2: -34 },
    { id: 'R-est-se', x: 11.5, z1: -62, z2: -34 },
  ];
  var crosswalks = [
    { x1: -40, z1: 12, x2: -31, z2: 16 },
    { x1: 31, z1: -16, x2: 40, z2: -12 },
    { x1: -4, z1: 34, x2: 4, z2: 38 },
    { x1: -4, z1: -38, x2: 4, z2: -34 },
  ];

  var colliders = [
    // El Ángel: plataforma de 10 x 10 con el pedestal y la columna encima
    { kind: 'box', x: 0, z: 0, w: 10, d: 10, h: 45, rot: 0, model: 'angel-base' },
    // Metrobús rojo detenido junto a la isla (carril de buses) y peseros en los laterales
    { kind: 'box', x: 17, z: 80, w: 2.6, d: 12, h: 4.4, rot: 0, model: 'metrobus-bus' },
    { kind: 'box', x: -17, z: -76, w: 2.6, d: 12, h: 4.4, rot: PI, model: 'metrobus-bus' },
    { kind: 'box', x: -33, z: -70, w: 2.2, d: 7, h: 2.8, rot: PI, model: 'pesero' },
    { kind: 'box', x: -33, z: 74, w: 2.2, d: 7, h: 2.8, rot: 0, model: 'pesero' },
    // puesto de tacos, carrito de elotes y ecobici sobre las veredas de Reforma
    { kind: 'box', x: -42.6, z: -44, w: 2.6, d: 2.0, h: 2.6, rot: PI / 2, model: 'puesto-tacos' },
    { kind: 'box', x: 43.2, z: 52, w: 2.6, d: 2.0, h: 2.6, rot: -PI / 2, model: 'puesto-tacos' },
    { kind: 'box', x: 42.8, z: 32, w: 1.9, d: 1.5, h: 2.4, rot: -PI / 2, model: 'carrito-elote' },
    { kind: 'box', x: -43, z: 22, w: 6, d: 2.5, h: 1.1, rot: PI / 2, model: 'ecobici' },
    { kind: 'box', x: 43, z: -22, w: 6, d: 2.5, h: 1.1, rot: -PI / 2, model: 'ecobici' },
    // murales: muros de cierre de Río Tíber y Florencia (los dibuja cdmx.js)
    { kind: 'box', x: 99.4, z: 0, w: 0.5, d: 13, h: 4.4, rot: 0, model: 'none' },
    { kind: 'box', x: -99.4, z: 0, w: 0.5, d: 13, h: 4.4, rot: 0, model: 'none' },
    // astas de las banderas de México en la glorieta
    { kind: 'circle', x: 15.5, z: 15.5, r: 0.12, h: 9, model: 'none' },
    { kind: 'circle', x: -15.5, z: 15.5, r: 0.12, h: 9, model: 'none' },
    { kind: 'circle', x: 15.5, z: -15.5, r: 0.12, h: 9, model: 'none' },
    { kind: 'circle', x: -15.5, z: -15.5, r: 0.12, h: 9, model: 'none' },
    // postes con carteles de calle (Paseo de la Reforma / Río Tíber / Florencia / Río Lerma)
    { kind: 'circle', x: 41.4, z: 10.4, r: 0.12, h: 3.4, model: 'none' },
    { kind: 'circle', x: -41.4, z: 10.4, r: 0.12, h: 3.4, model: 'none' },
    { kind: 'circle', x: 41.4, z: -10.4, r: 0.12, h: 3.4, model: 'none' },
    { kind: 'circle', x: -41.4, z: -10.4, r: 0.12, h: 3.4, model: 'none' },
    { kind: 'circle', x: 46.6, z: 61, r: 0.12, h: 3.4, model: 'none' },
    { kind: 'circle', x: -46.6, z: -61, r: 0.12, h: 3.4, model: 'none' },
  ];
  // semáforos que dibuja world.js en la punta exterior de cada senda peatonal
  crosswalks.forEach(function (r) {
    var alongX = (r.x2 - r.x1) >= (r.z2 - r.z1), x, z;
    if (alongX) { var e = Math.abs(r.x2) >= Math.abs(r.x1) ? r.x2 : r.x1; x = e + (e < 0 ? -1 : 1) * 0.8; z = r.z1 - 0.6; }
    else { var e2 = Math.abs(r.z2) >= Math.abs(r.z1) ? r.z2 : r.z1; x = r.x1 - 0.6; z = e2 + (e2 < 0 ? -1 : 1) * 0.8; }
    colliders.push({ kind: 'circle', x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r: 0.15, h: 4.2, model: 'none' });
  });
  // postes del techo de cada parada de Metrobús
  STATIONS.forEach(function (s) {
    [s.x - 3.1, s.x + 3.1].forEach(function (px) {
      [s.z1 + 1, (s.z1 + s.z2) / 2, s.z2 - 1].forEach(function (pz) {
        colliders.push({ kind: 'circle', x: Math.round(px * 100) / 100, z: pz, r: 0.12, h: 3.7, model: 'none' });
      });
    });
  });

  var features = [
    // canteros alrededor de la glorieta del Ángel (cuatro lados)
    { type: 'ledge', id: 'L-plaza-n', x1: -9, z1: 22, x2: 9, z2: 22, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-plaza-s', x1: -9, z1: -22, x2: 9, z2: -22, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-plaza-e', x1: 22, z1: -9, x2: 22, z2: 9, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-plaza-w', x1: -22, z1: -9, x2: -22, z2: 9, h: 0.5, w: 0.7 },
    // barandas de las paradas del Metrobús (techo y postes los dibuja cdmx.js)
    { type: 'rail', id: 'R-est-nw', x1: -11.5, z1: 34, x2: -11.5, z2: 62, h: 0.9 },
    { type: 'rail', id: 'R-est-ne', x1: 11.5, z1: 34, x2: 11.5, z2: 62, h: 0.9 },
    { type: 'rail', id: 'R-est-sw', x1: -11.5, z1: -62, x2: -11.5, z2: -34, h: 0.9 },
    { type: 'rail', id: 'R-est-se', x1: 11.5, z1: -62, x2: 11.5, z2: -34, h: 0.9 },
    // bancos largos en las islas del Metrobús
    { type: 'ledge', id: 'L-banco-n', x1: -11.5, z1: 68, x2: -11.5, z2: 86, h: 0.45, w: 0.6 },
    { type: 'ledge', id: 'L-banco-s', x1: 11.5, z1: -86, x2: 11.5, z2: -68, h: 0.45, w: 0.6 },
    // macetones largos del camellón
    { type: 'ledge', id: 'L-camellon-w', x1: -19.6, z1: 40, x2: -19.6, z2: 70, h: 0.5, w: 0.8 },
    { type: 'ledge', id: 'L-camellon-e', x1: 19.6, z1: -70, x2: 19.6, z2: -40, h: 0.5, w: 0.8 },
    // Río Tíber: baranda al este; Florencia: cantero al oeste
    { type: 'rail', id: 'R-rio-tiber', x1: 55, z1: -5, x2: 85, z2: -5, h: 0.8 },
    { type: 'ledge', id: 'L-florencia', x1: -85, z1: 5, x2: -55, z2: 5, h: 0.5, w: 0.7 },
    // kickers mirando hacia el Ángel
    { type: 'ramp', id: 'K-sur', x: 4, z: -46, rot: 0, w: 4, len: 3, h: 1.2 },
    { type: 'ramp', id: 'K-norte', x: -4, z: 46, rot: PI, w: 4, len: 3, h: 1.2 },
    { type: 'ramp', id: 'K-oeste', x: -36, z: 14, rot: PI / 2, w: 4, len: 3, h: 1.1 },
    { type: 'ramp', id: 'K-este', x: 36, z: -14, rot: -PI / 2, w: 4, len: 3, h: 1.1 },
    // banks en las puntas de Reforma y de las calles cruzadas, para pegar la vuelta en el aire
    { type: 'ramp', id: 'B-norte', x: 0, z: 92, rot: PI, w: 22, len: 6, h: 2.6 },
    { type: 'ramp', id: 'B-sur', x: 0, z: -92, rot: 0, w: 22, len: 6, h: 2.6 },
    { type: 'ramp', id: 'B-este', x: 87, z: 0, rot: -PI / 2, w: 14, len: 5, h: 2.2 },
    { type: 'ramp', id: 'B-oeste', x: -87, z: 0, rot: PI / 2, w: 14, len: 5, h: 2.2 },
  ];

  // Damiselas Vans: sendas que enseñan líneas (se validan con dev/check-level.cjs).
  var checkers = [
    // kickers
    { x: 4, y: 0.9, z: -55.5 }, { x: 4, y: 1.1, z: -47 }, { x: 4, y: 3.6, z: -38.7 },
    { x: -4, y: 0.9, z: 55.5 }, { x: -4, y: 1.1, z: 47 }, { x: -4, y: 3.6, z: 38.7 },
    { x: -45.5, y: 0.9, z: 14 }, { x: -37, y: 1.1, z: 15.1 },
    { x: 45.5, y: 0.9, z: -14 }, { x: 37, y: 1.1, z: -14 }, { x: 28.7, y: 3.4, z: -14 },
    // banks
    { x: 0, y: 0.9, z: 103 }, { x: 0, y: 1.1, z: 94.5 }, { x: 0, y: 5.5, z: 87 }, { x: 0, y: 2.7, z: 78.9 },
    { x: 0, y: 0.9, z: -103 }, { x: 0, y: 1.1, z: -94.5 }, { x: 0, y: 5.5, z: -87 }, { x: 0, y: 2.7, z: -78.9 },
    { x: 97.5, y: 0.9, z: 0 }, { x: 89, y: 1.1, z: 0 }, { x: 81.5, y: 5.5, z: 0 }, { x: 74.2, y: 1.2, z: 0 },
    { x: -97.5, y: 0.9, z: 0 }, { x: -89, y: 1.1, z: 0 }, { x: -81.5, y: 5.5, z: 0 }, { x: -74.2, y: 1.2, z: 0 },
    // barandas del Metrobús
    { x: -11.5, y: 1.8, z: 35 }, { x: -11.5, y: 1.8, z: 61 }, { x: 11.5, y: 1.8, z: 35 }, { x: 11.5, y: 1.8, z: 61 },
    { x: -11.5, y: 1.8, z: -61 }, { x: -11.5, y: 1.8, z: -35 }, { x: 11.5, y: 1.8, z: -61 }, { x: 11.5, y: 1.8, z: -35 },
    // bancos, macetones del camellón y canteros de la glorieta
    { x: -11.5, y: 1.4, z: 77 }, { x: 11.5, y: 1.4, z: -77 },
    { x: -19.6, y: 1.4, z: 55 }, { x: 19.6, y: 1.4, z: -55 },
    { x: 0, y: 1.4, z: 22 }, { x: 0, y: 1.4, z: -22 }, { x: 22, y: 1.4, z: 0 }, { x: -22, y: 1.4, z: 0 },
    // Río Tíber y Florencia
    { x: 56, y: 1.7, z: -5 }, { x: 84, y: 1.7, z: -5 }, { x: -70, y: 1.4, z: 5 },
    // sendas a nivel del piso
    { x: 30, y: 0.9, z: -30 }, { x: 30, y: 0.9, z: 0 }, { x: 30, y: 0.9, z: 20 },
    { x: 11.5, y: 0.9, z: 27 }, { x: 11.5, y: 0.9, z: 66 },
    { x: 30, y: 0.9, z: 62 }, { x: 30, y: 0.9, z: 38 }, { x: 30, y: 0.9, z: 14 },
    { x: 42, y: 0.9, z: 4 }, { x: 56, y: 0.9, z: 1.5 }, { x: 66, y: 0.9, z: 1.5 },
    { x: 30, y: 0.9, z: 50 }, { x: 28, y: 0.9, z: 98 }, { x: 6, y: 0.9, z: 102 },
    { x: 20.2, y: 0.9, z: 20.2 }, { x: -20.2, y: 0.9, z: -20.2 },
    { x: 10, y: 0.9, z: -27, gold: true }, { x: 38, y: 0.9, z: 23, gold: true }, { x: 62, y: 0.9, z: 6, gold: true },
    { x: -9, y: 0.9, z: 99, gold: true }, { x: -22, y: 0.9, z: 66, gold: true },
  ];

  var sidewalkZ = [-98, -84, -70, -56, -42, -28, 28, 42, 56, 70, 84, 98];
  var trees = [];
  sidewalkZ.forEach(function (z, i) { var K = ['fresno', 'jacaranda', 'ahuehuete', 'fresno', 'jacaranda']; trees.push({ x: -45.5, z: z, kind: K[i % 5] }, { x: 45.5, z: z, kind: K[(i + 2) % 5] }); });
  var camKinds = ['fresno', 'jacaranda', 'ahuehuete', 'jacaranda'];
  [40, 54, 68, 82].forEach(function (z, i) {
    [[-23, z], [23, z], [-23, -z], [23, -z]].forEach(function (p, j) { trees.push({ x: p[0], z: p[1], kind: camKinds[(i + j) % 4] }); });
  });

  return {
    id: 'cdmx',
    cityId: 'cdmx',
    name: { es: 'Ciudad de México · Ángel de la Independencia', en: 'Mexico City · Angel of Independence' },
    site: 'www.vans.com.mx',
    cheer: { es: '¡Vamos, {nombre}!', en: 'Go {nombre}!' },
    // tarde soleada de altura: cielo celeste profundo, sol casi blanco y poca bruma
    theme: { sky: ['#cfe7f5', '#8fb8d9'], fog: '#dbe8ee', sun: '#fff1d0', sunWarm: 0.1, fogDensity: 0.0015, hemiSky: '#a8cdf3', hemiGround: '#c8b48f', sunDir: [-0.5, 0.78, -0.4], streetTree: 'jacaranda', flag: null, time: 'afternoon' },
    spawn: { x: 0, z: -60, heading: 0 },
    session: { seconds: 90 },

    playArea: [
      { x1: -47, z1: -105, x2: 47, z2: 105 },   // Paseo de la Reforma (laterales, camellones, carriles centrales y veredas)
      { x1: -100, z1: -9, x2: 100, z2: 9 },     // Río Tíber hacia el este y Florencia hacia el oeste
    ],

    surfaces: [
      { type: 'sidewalk', rect: { x1: -48, z1: -110, x2: 48, z2: 110 } },
      { type: 'asphalt', rect: { x1: -40, z1: -110, x2: 40, z2: 110 } },
      { type: 'asphalt', rect: { x1: -100, z1: -7, x2: 100, z2: 7 } },
      { type: 'sidewalk', rect: { x1: -100, z1: 7, x2: -40, z2: 9 } },
      { type: 'sidewalk', rect: { x1: 40, z1: 7, x2: 100, z2: 9 } },
      { type: 'sidewalk', rect: { x1: -100, z1: -9, x2: -40, z2: -7 } },
      { type: 'sidewalk', rect: { x1: 40, z1: -9, x2: 100, z2: -7 } },
      // islas de las estaciones del Metrobús y marco de piedra de los camellones
      { type: 'plaza', rect: { x1: -15, z1: 27, x2: -8, z2: 105 } },
      { type: 'plaza', rect: { x1: 8, z1: 27, x2: 15, z2: 105 } },
      { type: 'plaza', rect: { x1: -15, z1: -105, x2: -8, z2: -27 } },
      { type: 'plaza', rect: { x1: 8, z1: -105, x2: 15, z2: -27 } },
      { type: 'plaza', rect: { x1: -27, z1: 30, x2: -19, z2: 105 } },
      { type: 'plaza', rect: { x1: 19, z1: 30, x2: 27, z2: 105 } },
      { type: 'plaza', rect: { x1: -27, z1: -105, x2: -19, z2: -30 } },
      { type: 'plaza', rect: { x1: 19, z1: -105, x2: 27, z2: -30 } },
      // glorieta: anillo de baldosas y óvalo de pasto con senderos
      { type: 'plaza', circle: { x: 0, z: 0, r: 26 } },
      { type: 'grass', circle: { x: 0, z: 0, r: 16 } },
      { type: 'grass', rect: { x1: -25.8, z1: 31, x2: -20.2, z2: 104 } },
      { type: 'grass', rect: { x1: 20.2, z1: 31, x2: 25.8, z2: 104 } },
      { type: 'grass', rect: { x1: -25.8, z1: -104, x2: -20.2, z2: -31 } },
      { type: 'grass', rect: { x1: 20.2, z1: -104, x2: 25.8, z2: -31 } },
      { type: 'plaza', circle: { x: 0, z: 0, r: 9 } },
      // sendas peatonales
      { type: 'crosswalk', rect: crosswalks[0] },
      { type: 'crosswalk', rect: crosswalks[1] },
      { type: 'crosswalk', rect: crosswalks[2] },
      { type: 'crosswalk', rect: crosswalks[3] },
    ],

    // manzanas: torres de cristal sobre Reforma (estilo 'reforma') y edificios porfirianos (estilo 'porfirio')
    blocks: [
      { x1: 48, z1: 9, x2: 100, z2: 58, h: 34, style: 'porfirio' },
      { x1: 48, z1: 64, x2: 100, z2: 110, h: 80, style: 'reforma' },
      { x1: 48, z1: -58, x2: 100, z2: -9, h: 66, style: 'reforma' },
      { x1: 48, z1: -110, x2: 100, z2: -64, h: 36, style: 'porfirio' },
      { x1: -100, z1: 9, x2: -48, z2: 58, h: 72, style: 'reforma' },
      { x1: -100, z1: 64, x2: -48, z2: 110, h: 32, style: 'porfirio' },
      { x1: -100, z1: -58, x2: -48, z2: -9, h: 32, style: 'porfirio' },   // acá está la tienda Vans (flagship)
      { x1: -100, z1: -110, x2: -48, z2: -64, h: 82, style: 'reforma' },
    ],

    colliders: colliders,
    features: features,
    checkers: checkers,

    // Misión: V -> A -> N -> S en orden (la ruta recorre el mapa).
    pickups: [
      { x: 4, y: 1.0, z: -53, letter: 'V' },      // al sur, justo antes del kicker K-sur
      { x: 11.5, y: 1.9, z: 48, letter: 'A' },    // sobre la baranda de la estación NE del Metrobús
      { x: 70, y: 1.6, z: 0, letter: 'N' },       // Río Tíber al este
      { x: 0, y: 4.6, z: 86, letter: 'S' },       // alto sobre el bank norte (se salta hacia el Ángel)
    ],

    landmarks: [
      { id: 'angel-independencia', x: 0, z: 0, rot: 0 },
      { id: 'cdmx-callejero', x: 0, z: 0, rot: 0 },
    ],

    decor: {
      trees: trees,
      // faroles en los camellones (con pendones Vans)
      lamps: [-84, -60, -36, 36, 60, 84].flatMap(function (z) { return [{ x: -21.2, z: z }, { x: 21.2, z: z }]; }),
      billboards: [
        { x: 47.9, y: 27, z: -30, rot: -PI / 2, w: 16, h: 7, text: 'VANS · QUÉ ONDA CDMX' },
        { x: -47.9, y: 27, z: 30, rot: PI / 2, w: 16, h: 7, text: 'VANS · OFF THE WALL' },
        { x: 70, y: 12, z: -8.9, rot: 0, w: 18, h: 4, text: 'RÍO TÍBER · REFORMA' },
        { x: -70, y: 12, z: 8.9, rot: PI, w: 18, h: 4, text: 'FLORENCIA · ZONA ROSA' },
      ],
      // carteles de zapatillas sobre fachadas altas (y >= 9)
      shoeAds: [
        { x: 47.9, y: 15, z: -42, rot: -PI / 2, w: 14, h: 7, shoe: 'old-skool', text: 'OLD SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/old-skool-checker-lateral.png' },
        { x: 47.9, y: 14, z: 38, rot: -PI / 2, w: 12, h: 6, shoe: 'sk8-hi', text: 'SK8-HI', sub: 'OFF THE WALL', photo: 'assets/ads/sk8-hi-colgadas.png' },
        { x: -47.9, y: 16, z: 40, rot: PI / 2, w: 13, h: 6.5, shoe: 'slip-on-checker', text: 'SLIP-ON', sub: 'CHECKERBOARD', photo: 'assets/ads/slip-on-checker-lateral.png' },
        { x: -47.9, y: 16, z: -36, rot: PI / 2, w: 14, h: 7, shoe3d: true, shoe: 'knu-skool', color: '#151515', accent: '#ffffff', text: 'KNU SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/knu-skool-lateral.png' },
      ],
    },
  };
})();
