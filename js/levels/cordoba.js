// Córdoba · Plaza San Martín. Escala comprimida, igual que Buenos Aires (no es el plano real).
// La Catedral y el Cabildo cierran el lado OESTE de la plaza (frente hacia +X). La plaza es un rectángulo con canteros
// y un monumento ecuestre; la rodean calles al norte, al sur y al este. Desde el frente de la Catedral salen dos peatonales
// (norte y sur, con el dibujo de la Catedral en el piso). Hacia el este, una avenida cruza La Cañada (canal de piedra con
// tres puentes) y sigue hasta un bank. Al fondo, las sierras. Los hitos los dibuja js/render/cities/cordoba.js.
window.VS_LEVELS = window.VS_LEVELS || {};
(function () {
  var PI = Math.PI;
  var range = function (a, b, s) { var o = []; for (var v = a; v <= b + 1e-6; v += s) o.push(v); return o; };
  var flat = function (a) { return [].concat.apply([], a); };

  // Cañada: paredes de piedra entre x 78.5 y 91.5; puentes (calzada y peatonales) a z 0, +61 y -61
  var CW = 78.5, CE = 91.5;

  var features = [
    // ---- Plaza San Martín: canteros de piedra y bancos alrededor de los jardines
    { type: 'ledge', id: 'L-plaza-ne-s', x1: 2, z1: 7.6, x2: 22, z2: 7.6, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-banco-se-n', x1: 2, z1: -7.6, x2: 22, z2: -7.6, h: 0.45, w: 0.6 },
    { type: 'ledge', id: 'L-plaza-nw-s', x1: -34, z1: 7.6, x2: -18, z2: 7.6, h: 0.55, w: 0.7 },
    { type: 'ledge', id: 'L-banco-sw-n', x1: -34, z1: -7.6, x2: -18, z2: -7.6, h: 0.45, w: 0.6 },
    { type: 'ledge', id: 'L-plaza-ne-w', x1: 1.6, z1: 10, x2: 1.6, z2: 24, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-plaza-se-w', x1: 1.6, z1: -24, x2: 1.6, z2: -10, h: 0.5, w: 0.7 },
    // cadenas y pilares frente al Cabildo y a la Catedral
    { type: 'rail', id: 'R-cabildo', x1: -48.2, z1: -42, x2: -48.2, z2: -10, h: 0.8 },
    { type: 'rail', id: 'R-catedral', x1: -48.2, z1: 13, x2: -48.2, z2: 36, h: 0.8 },
    // kickers de la plaza, mirando hacia adentro
    { type: 'ramp', id: 'K-plaza-e', x: 25, z: 0, rot: -PI / 2, w: 5, len: 3, h: 1.1 },
    { type: 'ramp', id: 'K-plaza-n', x: -2, z: 27.5, rot: PI, w: 4, len: 3, h: 1.2 },
    { type: 'ramp', id: 'K-plaza-s', x: -2, z: -27.5, rot: 0, w: 4, len: 3, h: 1.2 },
    // ---- peatonal norte y sur (frente de la Catedral)
    { type: 'rail', id: 'R-peat-n', x1: -41, z1: 54, x2: -41, z2: 86, h: 0.9 },
    { type: 'ledge', id: 'L-peat-n', x1: -46, z1: 58, x2: -46, z2: 84, h: 0.5, w: 0.7 },
    { type: 'ramp', id: 'B-peat-n', x: -42, z: 96, rot: PI, w: 10, len: 5, h: 2.4 },
    { type: 'rail', id: 'R-peat-s', x1: -41, z1: -86, x2: -41, z2: -54, h: 0.9 },
    { type: 'ledge', id: 'L-peat-s', x1: -46, z1: -84, x2: -46, z2: -58, h: 0.5, w: 0.7 },
    { type: 'ramp', id: 'B-peat-s', x: -42, z: -96, rot: 0, w: 10, len: 5, h: 2.4 },
    // ---- avenida norte-sur del este
    { type: 'ledge', id: 'L-av-n', x1: 45.3, z1: 64, x2: 45.3, z2: 78, h: 0.5, w: 0.7 },
    { type: 'rail', id: 'R-av-s', x1: 46.4, z1: -84, x2: 46.4, z2: -58, h: 0.9 },
    { type: 'ramp', id: 'B-av-n', x: 38, z: 96, rot: PI, w: 10, len: 5, h: 2.4 },
    { type: 'ramp', id: 'B-av-s', x: 38, z: -96, rot: 0, w: 10, len: 5, h: 2.4 },
    // ---- avenida este-oeste: baranda al norte, cantero al sur, kicker antes del puente y bank al final
    { type: 'rail', id: 'R-av-ew', x1: 54, z1: 9.2, x2: 76, z2: 9.2, h: 0.9 },
    { type: 'ledge', id: 'L-av-ew', x1: 54, z1: -9.2, x2: 74, z2: -9.2, h: 0.5, w: 0.7 },
    { type: 'ramp', id: 'K-av', x: 60, z: -2, rot: PI / 2, w: 4, len: 3, h: 1.1 },
    { type: 'ramp', id: 'B-este', x: 144, z: 0, rot: -PI / 2, w: 12, len: 5, h: 2.2 },
    { type: 'rail', id: 'R-av-este', x1: 100, z1: -9.2, x2: 130, z2: -9.2, h: 0.8 },
    { type: 'ledge', id: 'L-av-este', x1: 108, z1: 9.2, x2: 136, z2: 9.2, h: 0.55, w: 0.7 },
    // ---- La Cañada: barandas de hierro junto a la pared de piedra, cantero y kickers en las puntas
    { type: 'rail', id: 'R-canal-w', x1: 77.1, z1: 16, x2: 77.1, z2: 50, h: 0.9 },
    { type: 'rail', id: 'R-canal-w2', x1: 77.1, z1: -50, x2: 77.1, z2: -16, h: 0.9 },
    { type: 'rail', id: 'R-canal-e', x1: 93, z1: -50, x2: 93, z2: -16, h: 0.9 },
    { type: 'ledge', id: 'L-canal-e', x1: 96, z1: 70, x2: 96, z2: 100, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-canal-w', x1: 74, z1: -100, x2: 74, z2: -70, h: 0.5, w: 0.7 },
    { type: 'ramp', id: 'K-canal-n', x: 72, z: 100, rot: PI, w: 4, len: 3, h: 1.1 },
    { type: 'ramp', id: 'K-canal-s', x: 98, z: -100, rot: 0, w: 4, len: 3, h: 1.1 },
    // ---- pasajes peatonales que cruzan La Cañada por los puentes de arcos
    { type: 'ledge', id: 'L-pasaje-n', x1: 104, z1: 58.5, x2: 134, z2: 58.5, h: 0.5, w: 0.7 },
    { type: 'rail', id: 'R-pasaje-s', x1: 104, z1: -63.5, x2: 134, z2: -63.5, h: 0.9 },
    { type: 'ramp', id: 'K-pasaje-n', x: 146, z: 61, rot: -PI / 2, w: 4, len: 3, h: 1.1 },
    { type: 'ramp', id: 'K-pasaje-s', x: 64, z: -61, rot: PI / 2, w: 4, len: 3, h: 1.1 },
  ];

  // Damiselas: antes del labio, sobre el labio y al aterrizar de cada rampa; sobre barandas y cantos; y líneas de piso
  var checkers = [];
  var addC = function (x, y, z, g) { var o = { x: +x.toFixed(1), y: +y.toFixed(1), z: +z.toFixed(1) }; if (g) o.gold = true; checkers.push(o); };
  features.forEach(function (f) {
    if (f.type === 'ramp') {
      var fx = Math.sin(f.rot), fz = Math.cos(f.rot), lx = f.x + fx * f.len / 2, lz = f.z + fz * f.len / 2;
      addC(lx - fx * 11, 0.9, lz - fz * 11); addC(lx + fx * 0.1, f.h + 0.9, lz + fz * 0.1); addC(lx + fx * 11.1, 0.9, lz + fz * 11.1);
    } else {
      var dx = f.x2 - f.x1, dz = f.z2 - f.z1, L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, y = f.h + 0.9;
      addC(f.x1 + dx / 2, y, f.z1 + dz / 2);
    }
  });
  // piso: eje de la plaza hacia el Cabildo, peatonales, avenida y puentes
  [[10, 0], [-14, 3], [-30, 0]].forEach(function (p) { addC(p[0], 0.9, p[1]); });
  [[-42, 70], [-42, 108], [-42, -70], [-42, -108]].forEach(function (p) { addC(p[0], 0.9, p[1]); });
  [[38, 70], [38, 108], [38, -70], [38, -108]].forEach(function (p) { addC(p[0], 0.9, p[1]); });
  [[52, 3], [72, 0], [118, 3], [132, 0]].forEach(function (p) { addC(p[0], 0.9, p[1]); });
  [[84, 61], [84, -61], [70, 62]].forEach(function (p) { addC(p[0], 0.9, p[1]); });
  [[72, 30], [100, -30]].forEach(function (p) { addC(p[0], 0.9, p[1]); });
  // doradas: frente de la Catedral, centro del puente grande, bank del este, peatonal norte, pasaje sur
  addC(-36, 0.9, 20, true); addC(85, 0.9, 0, true); addC(133, 0.9, 0, true); addC(-42, 0.9, 80, true); addC(120, 0.9, -61, true);

  window.VS_LEVELS['cordoba'] = {
    id: 'cordoba',
    cityId: 'cordoba',
    countryId: 'ar',
    name: { es: 'Córdoba · Plaza San Martín', en: 'Córdoba · San Martín Square' },
    site: 'www.vans.com.ar',
    cheer: { es: '¡Dale que va, {nombre}!', en: 'Go {nombre}!' },
    // tarde clara de sierras: cielo celeste profundo, horizonte cálido, sol bajo y dorado
    theme: {
      sky: ['#f8dcae', '#3e86da'], fog: '#e6dcc8', sun: '#ffe2b0', sunWarm: 0.24,
      hemiSky: '#aac8ec', hemiGround: '#cfae84', streetTree: 'tipa', bus: 'bus-cba',
      flag: { stripes: ['#74acdf', '#f7f7f2', '#74acdf'], sun: '#f6b40e' },
      time: 'afternoon',
    },
    spawn: { x: 18, z: 0, heading: -PI / 2 },
    session: { seconds: 90 },

    playArea: [
      { x1: -49.5, z1: -48, x2: 48, z2: 48 },       // plaza San Martín + calles que la rodean
      { x1: 30, z1: -112, x2: 48, z2: 112 },        // avenida norte-sur
      { x1: 48, z1: -11, x2: 158, z2: 11 },         // avenida este-oeste (el puente grande va de x 78,5 a 91,5)
      { x1: 48, z1: 56, x2: 158, z2: 66 },          // pasaje norte (puente de arcos)
      { x1: 48, z1: -66, x2: 158, z2: -56 },        // pasaje sur (puente de arcos)
      { x1: 66, z1: -112, x2: CW, z2: 112 },        // margen oeste de La Cañada
      { x1: CE, z1: -112, x2: 104, z2: 112 },       // margen este
      { x1: -49.5, z1: 30, x2: -35, z2: 112 },      // peatonal norte
      { x1: -49.5, z1: -112, x2: -35, z2: -30 },    // peatonal sur
    ],

    surfaces: [
      { type: 'sidewalk', rect: { x1: -50, z1: -114, x2: CW, z2: 114 } },
      { type: 'sidewalk', rect: { x1: CE, z1: -114, x2: 160, z2: 114 } },
      { type: 'sidewalk', rect: { x1: CW, z1: -11, x2: CE, z2: 11 } },                 // tablero del puente grande
      { type: 'asphalt', rect: { x1: -34, z1: 32, x2: 44, z2: 44 } },
      { type: 'asphalt', rect: { x1: -34, z1: -44, x2: 44, z2: -32 } },
      { type: 'asphalt', rect: { x1: 32, z1: -114, x2: 44, z2: 114 } },
      { type: 'asphalt', rect: { x1: 44, z1: -7, x2: 160, z2: 7 } },
      // la plaza y las peatonales: baldosa clara
      { type: 'plaza', rect: { x1: -50, z1: -30, x2: 30, z2: 30 } },
      { type: 'plaza', rect: { x1: -50, z1: 30, x2: -35, z2: 114 } },
      { type: 'plaza', rect: { x1: -50, z1: -114, x2: -35, z2: -30 } },
      { type: 'plaza', rect: { x1: 48, z1: 56, x2: 160, z2: 66 } },
      { type: 'plaza', rect: { x1: 48, z1: -66, x2: 160, z2: -56 } },
      { type: 'plaza', rect: { x1: 66, z1: -114, x2: CW, z2: 114 } },
      { type: 'plaza', rect: { x1: CE, z1: -114, x2: 104, z2: 114 } },
      // jardines de la plaza
      { type: 'grass', rect: { x1: 2, z1: 8, x2: 22, z2: 26 } },
      { type: 'grass', rect: { x1: 2, z1: -26, x2: 22, z2: -8 } },
      { type: 'grass', rect: { x1: -34, z1: 8, x2: -18, z2: 26 } },
      { type: 'grass', rect: { x1: -34, z1: -26, x2: -18, z2: -8 } },
      // franjas de pasto con tipas a lo largo de La Cañada (salteando los pasajes)
      { type: 'grass', rect: { x1: 67.5, z1: -110, x2: 71, z2: -68 } }, { type: 'grass', rect: { x1: 67.5, z1: -54, x2: 71, z2: -13 } },
      { type: 'grass', rect: { x1: 67.5, z1: 13, x2: 71, z2: 54 } }, { type: 'grass', rect: { x1: 67.5, z1: 68, x2: 71, z2: 110 } },
      { type: 'grass', rect: { x1: 99, z1: -110, x2: 102.5, z2: -68 } }, { type: 'grass', rect: { x1: 99, z1: -54, x2: 102.5, z2: -13 } },
      { type: 'grass', rect: { x1: 99, z1: 13, x2: 102.5, z2: 54 } }, { type: 'grass', rect: { x1: 99, z1: 68, x2: 102.5, z2: 110 } },
      // sendas
      { type: 'crosswalk', rect: { x1: 32, z1: -22, x2: 44, z2: -18 } },
      { type: 'crosswalk', rect: { x1: -22, z1: 32, x2: -18, z2: 44 } },
      { type: 'crosswalk', rect: { x1: 54, z1: -7, x2: 58, z2: 7 } },
    ],

    blocks: [
      { x1: -102, z1: 40, x2: -50, z2: 112, h: 34, style: 'cba-eclectic' },      // oeste norte
      { x1: -102, z1: -112, x2: -50, z2: -46, h: 30, style: 'cba-eclectic' },    // oeste sur
      { x1: -102, z1: -46, x2: -64, z2: 8, h: 22, style: 'cba-colonial' },       // detrás del Cabildo
      { x1: -102, z1: 8, x2: -92, z2: 40, h: 26, style: 'cba-eclectic' },        // detrás de la Catedral
      { x1: -35, z1: 48, x2: 30, z2: 112, h: 44, style: 'cba-torre' },           // torres al norte de la plaza
      { x1: -35, z1: -112, x2: 30, z2: -48, h: 48, style: 'cba-torre' },         // torres al sur de la plaza
      { x1: 48, z1: 11, x2: 66, z2: 56, h: 30, style: 'cba-eclectic', shops: true },
      { x1: 48, z1: 66, x2: 66, z2: 112, h: 40, style: 'cba-torre' },
      { x1: 48, z1: -56, x2: 66, z2: -11, h: 34, style: 'cba-eclectic' },
      { x1: 48, z1: -112, x2: 66, z2: -66, h: 44, style: 'cba-torre' },
      { x1: 104, z1: 11, x2: 160, z2: 56, h: 36, style: 'cba-eclectic', shops: true },
      { x1: 104, z1: 66, x2: 160, z2: 112, h: 62, style: 'cba-torre' },
      { x1: 104, z1: -56, x2: 160, z2: -11, h: 54, style: 'cba-torre' },
      { x1: 104, z1: -112, x2: 160, z2: -66, h: 40, style: 'cba-eclectic' },
      // la Catedral y el Cabildo (los dibujan los hitos): bloques bajitos sin fachada, para que el borde no lleve vallado ni público
      { x1: -92, z1: 8, x2: -50, z2: 40, h: 0.05, style: 'cba-canal' },
      { x1: -64.6, z1: -46, x2: -50, z2: 8, h: 0.05, style: 'cba-canal' },
      // dos bloques mínimos lejos del mapa: agrandan los límites del nivel (así el piso no se prolonga al horizonte llenándolo de árboles de vereda)
      { x1: -131, z1: -131, x2: -129, z2: -129, h: 0.05, style: 'cba-canal' },
      { x1: 179, z1: 129, x2: 181, z2: 131, h: 0.05, style: 'cba-canal' },
      // el canal: bloques bajitos sin fachada (los muros de piedra y el agua los dibuja el hito 'cba-canada')
      { x1: CW, z1: -112, x2: CE, z2: -66, h: 0.05, style: 'cba-canal' },
      { x1: CW, z1: -56, x2: CE, z2: -11, h: 0.05, style: 'cba-canal' },
      { x1: CW, z1: 11, x2: CE, z2: 56, h: 0.05, style: 'cba-canal' },
      { x1: CW, z1: 66, x2: CE, z2: 112, h: 0.05, style: 'cba-canal' },
    ],

    colliders: [
      // mástiles de bandera (los dibuja world.js desde decor.flags)
      { kind: 'circle', x: 27.5, z: 27.5, r: 0.15, h: 4.3, model: 'none' }, { kind: 'circle', x: 27.5, z: -27.5, r: 0.15, h: 4.3, model: 'none' },
      { kind: 'circle', x: -45, z: 5, r: 0.15, h: 4.3, model: 'none' }, { kind: 'circle', x: -45, z: -34, r: 0.15, h: 4.3, model: 'none' },
      // hitos (model 'none': los dibujan los landmarks)
      { kind: 'box', x: -71.1, z: 24, w: 42, d: 32.8, h: 50, rot: 0, model: 'none' },             // Catedral
      { kind: 'box', x: -57.1, z: -19, w: 15, d: 56, h: 14, rot: 0, model: 'none' },      // Cabildo
      { kind: 'box', x: -8, z: 0, w: 7.4, d: 7.4, h: 9, rot: 0, model: 'none' },              // pedestal del monumento
      // parapetos de los tres puentes (los dibuja el hito 'cba-canada')
      { kind: 'box', x: 85, z: 11.6, w: 13, d: 1.2, h: 1.2, rot: 0, model: 'none' }, { kind: 'box', x: 85, z: -11.6, w: 13, d: 1.2, h: 1.2, rot: 0, model: 'none' },
      { kind: 'box', x: 85, z: 55.4, w: 13, d: 1.2, h: 1.2, rot: 0, model: 'none' }, { kind: 'box', x: 85, z: 66.6, w: 13, d: 1.2, h: 1.2, rot: 0, model: 'none' },
      { kind: 'box', x: 85, z: -55.4, w: 13, d: 1.2, h: 1.2, rot: 0, model: 'none' }, { kind: 'box', x: 85, z: -66.6, w: 13, d: 1.2, h: 1.2, rot: 0, model: 'none' },
      // ómnibus estacionados
      { kind: 'box', x: 6, z: 40, w: 2.6, d: 12, h: 3.2, rot: PI / 2, model: 'bus-cba' },
      { kind: 'box', x: 41, z: -84, w: 2.6, d: 12, h: 3.2, rot: PI, model: 'bus-cba' },
    ],

    features: features,

    // <checkers>
    checkers: checkers,
    // </checkers>

    // Misión V -> A -> N -> S. Todas las letras en piso llano y despejado (y 1,0; a más de 6 m de rampas, barandas y objetos):
    // V frente a la Catedral, A en la avenida al sur de la plaza, N en la avenida al norte, S al comienzo de la peatonal norte.
    pickups: [
      { x: -38, y: 1.0, z: 0, letter: 'V' },
      { x: 38, y: 1.0, z: -24, letter: 'A' },
      { x: 38, y: 1.0, z: 52, letter: 'N' },
      { x: -42, y: 1.0, z: 44, letter: 'S' },
    ],

    landmarks: [
      { id: 'catedral-cba', x: -52.6, z: 24, rot: PI / 2 },
      { id: 'cabildo-cba', x: -50.6, z: -19, rot: PI / 2 },
      { id: 'cba-plaza', x: -8, z: 0, rot: 0 },
      { id: 'cba-canada', x: 85, z: 0, rot: 0 },
    ],

    decor: {
      // mástiles con la bandera argentina en las esquinas de la plaza y frente al Cabildo
      flags: [{ x: 27.5, z: 27.5, rot: PI }, { x: 27.5, z: -27.5, rot: 0 }, { x: -45, z: 5, rot: PI / 2 }, { x: -45, z: -34, rot: PI / 2 }],
      trees: [].concat(
        // plaza: árboles oscuros en los jardines, palmeras en los bordes
        [[6, 12], [16, 22], [8, 22], [18, 12], [6, -12], [16, -22], [10, -16], [19, -10], [-30, 12], [-22, 22], [-31, 22], [-23, 12], [-30, -12], [-22, -22], [-31, -22]].map(function (p) { return { x: p[0], z: p[1], kind: 'arbol-plaza' }; }),
        [[-14, 22], [-14, -22], [-30, 28], [-14, 28], [8, 28], [22, 28], [8, -28], [22, -28], [-14, -28], [-30, -28], [28, 0], [-45, 29], [-45, -2]].map(function (p) { return { x: p[0], z: p[1], kind: 'palmera' }; }),
        // peatonales: jacarandá y palo borracho
        range(60, 100, 20).map(function (z) { return { x: -37, z: z, kind: z % 40 ? 'palo-borracho' : 'jacaranda' }; }),
        range(-100, -60, 20).map(function (z) { return { x: -37, z: z, kind: z % 40 ? 'jacaranda' : 'palo-borracho' }; }),
        // La Cañada: tipas en las dos márgenes
        flat([[-104, -72], [-52, -16], [16, 52], [70, 104]].map(function (r) { return range(r[0], r[1], 16).map(function (z) { return { x: 69, z: z, kind: 'tipa-cba' }; }); })),
        flat([[-104, -72], [-52, -16], [16, 52], [70, 104]].map(function (r) { return range(r[0], r[1], 16).map(function (z) { return { x: 101, z: z, kind: 'tipa-cba' }; }); })),
        // avenidas: algarrobos y jacarandás
        range(60, 100, 20).map(function (z) { return { x: 46.2, z: z, kind: 'algarrobo' }; }),
        range(-100, -60, 20).map(function (z) { return { x: 31, z: z, kind: 'jacaranda' }; }),
        [[112, 9.6], [124, 9.6], [140, 9.6], [112, -9.6], [124, -9.6], [140, -9.6]].map(function (p) { return { x: p[0], z: p[1], kind: p[0] % 24 ? 'palo-borracho' : 'algarrobo' }; })
      ),
      lamps: [
        { x: 10, z: 6.4 }, { x: -26, z: -6.4 }, { x: 26, z: 14 }, { x: -26, z: 6.4 },
        { x: -38.5, z: 70 }, { x: -38.5, z: -70 },
        { x: 46, z: -30 }, { x: 46, z: 30 }, { x: 46, z: -80 },
        { x: 74, z: 40 }, { x: 96, z: -40 },
        { x: 64, z: 9.8 }, { x: 118, z: -9.8 },
      ],
      billboards: [
        { x: -12, y: 13, z: 47.9, rot: PI, w: 16, h: 7, text: 'VANS · OFF THE WALL', image: 'assets/ads/modelo-authentic.jpg' },
        { x: 47.9, y: 12, z: 34, rot: -PI / 2, w: 14, h: 6, text: 'VANS · CÓRDOBA', image: 'assets/ads/modelo-old-skool.jpg' },
        { x: 103.9, y: 12, z: -34, rot: -PI / 2, w: 14, h: 6, text: 'VANS · LA CAÑADA', image: 'assets/ads/modelo-sk8-hi.jpg' },
        { x: 0, y: 12, z: -47.9, rot: 0, w: 16, h: 6.5, text: 'VANS · CENTRO', image: 'assets/ads/modelo-slip-on.jpg' },
        { x: 103.9, y: 14, z: 90, rot: -PI / 2, w: 14, h: 6, text: 'VANS · CHECKERBOARD' },
        { x: -49.9, y: 12, z: 80, rot: PI / 2, w: 14, h: 6, text: 'VANS · PEATONAL' },
      ],
      // zapatillas 3D que salen del marco, siempre en altura
      shoeAds: [
        { x: 14, y: 17, z: 47.9, rot: PI, w: 14, h: 7, shoe: 'old-skool', text: 'OLD SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/old-skool-checker-lateral.png' },
        { x: 47.9, y: 17, z: 92, rot: -PI / 2, w: 14, h: 7, shoe: 'sk8-hi', text: 'SK8-HI', sub: 'OFF THE WALL', photo: 'assets/ads/sk8-hi-colgadas.png' },
        { x: 103.9, y: 17, z: 28, rot: -PI / 2, w: 13, h: 6.5, shoe: 'slip-on-checker', text: 'SLIP-ON', sub: 'CHECKERBOARD', photo: 'assets/ads/slip-on-checker-lateral.png' },
        { x: 103.9, y: 17, z: -90, rot: -PI / 2, w: 13, h: 6.5, shoe: 'knu-skool', text: 'KNU SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/knu-skool-lateral.png' },
      ],
    },
  };
})();
