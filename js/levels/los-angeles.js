// Los Angeles · Venice Beach. Escala comprimida; norte = +Z, el océano queda al oeste (-X).
//   x -108..-60  arena (la playa) · x -92..-62 Venice Skatepark (z -96..-44) · x -60..-54 bici-senda
//   x -54..-26   Ocean Front Walk (el "boardwalk" de hormigón) · x -26..100 Windward Ave (z 30) y Market St (z -30)
//   Main St (x 60) une las dos calles: circuito Boardwalk -> Windward -> Main -> Market -> Boardwalk.
// Landmarks: 'venice-skatepark', 'venice-sign' (arco VENICE sobre Windward) y 'venice-beach' (mar, muelle con
// rueda de la fortuna, palmeras instanciadas, murales, farolas).  Ver js/render/cities/los-angeles.js.
window.VS_LEVELS = window.VS_LEVELS || {};
(function () {
  const PI = Math.PI;

  // Palmeras altas (las dibuja el landmark 'venice-beach'; acá se arman también sus colliders)
  const palms = [];
  for (let z = -90; z <= 96; z += 14) palms.push({ x: -52.5, z: z + ((z / 14) % 2 ? 2 : 0), h: 11 + ((z / 14 + 9) % 4) * 1.3 });
  for (let x = -12; x <= 72; x += 18) { if (!(x > 50 && x < 70)) palms.push({ x, z: 21.8, h: 12 + (x % 5 + 5) % 3 }); palms.push({ x: x + 6, z: 38.2, h: 10.5 + (x % 4 + 4) % 3 }); }
  for (let x = -12; x <= 60; x += 24) { palms.push({ x: x + 4, z: -38.2, h: 11.5 }); if (!(x + 10 > 50 && x + 10 < 70)) palms.push({ x: x + 10, z: -21.8, h: 12.5 }); }
  const palmColliders = palms.map(p => ({ kind: 'circle', x: p.x, z: p.z, r: 0.34, h: 14, model: 'none' }));

  // Farolas "cobra" de Venice (las dibuja el landmark 'venice-beach'; sólidas y finas)
  const poles = [];
  for (let z = -84; z <= 90; z += 28) poles.push({ x: -29.2, z });
  for (let x = 6; x <= 94; x += 29) { poles.push({ x, z: 38.6 }); poles.push({ x, z: -38.6 }); }
  poles.push({ x: -57, z: -20 }, { x: -57, z: 22 }, { x: -57, z: 64 });
  const poleColliders = poles.map(p => ({ kind: 'circle', x: p.x, z: p.z, r: 0.2, h: 8, model: 'none' }));

  window.VS_LEVELS['los-angeles'] = {
    id: 'los-angeles',
    cityId: 'los-angeles',
    name: { es: 'Los Ángeles · Venice Beach', en: 'Los Angeles · Venice Beach' },
    site: 'www.vans.com',
    cheer: { es: '¡Vamos, {nombre}!', en: "Let's go, {nombre}!" },
    // sol fuerte de la tarde sobre el Pacífico, cielo claro (relevamiento: arena clara, mar azul-verde)
    theme: {
      sky: ['#cfe6f2', '#7fb6d9'], fog: '#e8dcc4', sun: '#fff0d0', time: 'day', fogDensity: 0.0018,
      sunDir: [-0.62, 0.6, 0.2], sunWarm: 0.12, hemiSky: '#bcd8ee', hemiGround: '#d9c3a0', streetTree: 'ficus',
      // bandera de EE.UU. dibujada en canvas (13 franjas + cantón con estrellas)
      flag: { draw: function (g, w, h) {
        var sh = h / 13; for (var i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#ffffff' : '#b22234'; g.fillRect(0, i * sh, w, sh + 0.5); }
        var cw = w * 0.4, ch = sh * 7; g.fillStyle = '#3c3b6e'; g.fillRect(0, 0, cw, ch); g.fillStyle = '#ffffff';
        for (var r = 0; r < 9; r++) for (var c = 0; c < (r % 2 ? 5 : 6); c++) { var x = (c + (r % 2 ? 1 : 0.5)) * cw / 6, y = (r + 0.5) * ch / 9; g.beginPath(); g.arc(x, y, Math.max(2, ch / 30), 0, Math.PI * 2); g.fill(); }
      } },
    },
    spawn: { x: -46, z: -58, heading: -PI / 2 },
    session: { seconds: 90 },
    // pistas para world.js / el coordinador: el mar empieza en x = ocean.edge y todo lo de afuera es agua
    ocean: { edge: -106, side: 'west' },

    playArea: [
      { x1: -95, z1: -105, x2: -26, z2: 105 },   // playa + skatepark + bici-senda + Ocean Front Walk
      { x1: -26, z1: 21, x2: 100, z2: 39 },      // Windward Ave
      { x1: -26, z1: -39, x2: 100, z2: -21 },    // Market St
      { x1: 52, z1: -21, x2: 68, z2: 21 },       // Main St (une las dos)
    ],

    surfaces: [
      { type: 'sand', rect: { x1: -108, z1: -340, x2: -60, z2: 340 } },
      { type: 'concrete', rect: { x1: -92, z1: -96, x2: -62, z2: -44 } },           // Venice Skatepark
      { type: 'bikepath', rect: { x1: -60, z1: -340, x2: -54, z2: 340 } },
      { type: 'boardwalk', rect: { x1: -54, z1: -340, x2: -26, z2: 340 } },         // Ocean Front Walk
      { type: 'asphalt', rect: { x1: -26, z1: 23, x2: 100, z2: 37 } },              // Windward
      { type: 'sidewalk', rect: { x1: -26, z1: 21, x2: 100, z2: 23 } },
      { type: 'sidewalk', rect: { x1: -26, z1: 37, x2: 100, z2: 39 } },
      { type: 'asphalt', rect: { x1: -26, z1: -37, x2: 100, z2: -23 } },            // Market
      { type: 'sidewalk', rect: { x1: -26, z1: -23, x2: 100, z2: -21 } },
      { type: 'sidewalk', rect: { x1: -26, z1: -39, x2: 100, z2: -37 } },
      { type: 'asphalt', rect: { x1: 54, z1: -23, x2: 66, z2: 23 } },               // Main St
      { type: 'sidewalk', rect: { x1: 52, z1: -21, x2: 54, z2: 21 } },
      { type: 'sidewalk', rect: { x1: 66, z1: -21, x2: 68, z2: 21 } },
      { type: 'crosswalk', rect: { x1: 54, z1: 24, x2: 66, z2: 28 } },
      { type: 'crosswalk', rect: { x1: 54, z1: -28, x2: 66, z2: -24 } },
      { type: 'crosswalk', rect: { x1: -22, z1: 23, x2: -18, z2: 37 } },
    ],

    // manzanas: casitas de colores de 2-3 pisos frente al Ocean Front Walk y a las calles. 'sea' = el mar (no dibuja nada)
    blocks: [
      { x1: -26, z1: 39, x2: 60, z2: 330, h: 12, style: 'venice' },
      { x1: 60, z1: 39, x2: 100, z2: 330, h: 12, style: 'venice' },
      { x1: -26, z1: -21, x2: 52, z2: 21, h: 13, style: 'venice' },
      { x1: 68, z1: -21, x2: 100, z2: 21, h: 12, style: 'venice' },
      { x1: -26, z1: -330, x2: 60, z2: -39, h: 12, style: 'venice' },
      { x1: 60, z1: -330, x2: 100, z2: -39, h: 12, style: 'venice' },
      { x1: -140, z1: -330, x2: -94.5, z2: 330, h: 0.04, style: 'sea' },
    ],

    colliders: [
      // Vans pop-up store sobre el Boardwalk: mira al oeste (hacia el mar), ventanas encendidas
      { kind: 'box', x: -34.5, z: -6, w: 10, d: 6.4, h: 4.6, rot: -PI / 2, model: 'vans-popup' },
      // torres de guardavidas en la arena
      { kind: 'box', x: -82, z: -20, w: 3.4, d: 3.4, h: 5.4, rot: -PI / 2, model: 'lifeguard' },
      { kind: 'box', x: -84, z: 34, w: 3.4, d: 3.4, h: 5.4, rot: -PI / 2, model: 'lifeguard' },
      { kind: 'box', x: -80, z: 82, w: 3.4, d: 3.4, h: 5.4, rot: -PI / 2, model: 'lifeguard' },
      // puestos de comida sobre el borde este del Boardwalk
      { kind: 'box', x: -30.2, z: 12, w: 3.2, d: 2.4, h: 3.1, rot: -PI / 2, model: 'foodstand', sign: 'TACOS' },
      { kind: 'box', x: -30.2, z: 50, w: 3.2, d: 2.4, h: 3.1, rot: -PI / 2, model: 'foodstand', sign: 'POKE' },
      { kind: 'box', x: -30.2, z: 76, w: 3.2, d: 2.4, h: 3.1, rot: -PI / 2, model: 'foodstand', sign: 'ICE CREAM' },
      { kind: 'box', x: -30.2, z: -50, w: 3.2, d: 2.4, h: 3.1, rot: -PI / 2, model: 'foodstand', sign: 'JUICE BAR' },
      // Muscle Beach: bancos de pesas
      { kind: 'box', x: -49.5, z: 67, w: 3.0, d: 1.4, h: 1.4, rot: 0, model: 'weights' },
      { kind: 'box', x: -38, z: 67, w: 3.0, d: 1.4, h: 1.4, rot: 0, model: 'weights' },
      // paredes de grafiti (arte original): fondo del skatepark, costado de la playa, pared del Boardwalk
      { kind: 'box', x: -77, z: -101, w: 24, d: 0.5, h: 3.4, rot: 0, model: 'gwall', art: 0 },
      { kind: 'box', x: -93.8, z: -70, w: 28, d: 0.5, h: 3.4, rot: PI / 2, model: 'gwall', art: 1 },
      { kind: 'box', x: -77, z: 100, w: 22, d: 0.5, h: 3.4, rot: PI, model: 'gwall', art: 2 },
      { kind: 'box', x: -44, z: -101, w: 16, d: 0.5, h: 3.4, rot: 0, model: 'gwall', art: 3 },
      // letrero "VENICE SKATE PARK" (postes) y postes del arco VENICE
      { kind: 'circle', x: -61, z: -47.6, r: 0.15, h: 3.2, model: 'none' },
      { kind: 'circle', x: -53, z: -47.6, r: 0.15, h: 3.2, model: 'none' },
      { kind: 'circle', x: -18, z: 22, r: 0.55, h: 12, model: 'none' },
      { kind: 'circle', x: -18, z: 38, r: 0.55, h: 12, model: 'none' },
      // carteles de calle (Ocean Front Walk / Windward Ave / Market St)
      { kind: 'circle', x: -27.5, z: 20.4, r: 0.12, h: 3.4, model: 'none' },
      { kind: 'circle', x: -27.5, z: -20.4, r: 0.12, h: 3.4, model: 'none' },
      { kind: 'circle', x: 50.8, z: -20.4, r: 0.12, h: 3.4, model: 'none' },
      // tachos
      { kind: 'circle', x: -48, z: 30, r: 0.35, h: 0.95, model: 'trash' },
      { kind: 'circle', x: -48, z: -30, r: 0.35, h: 0.95, model: 'trash' },
      { kind: 'circle', x: -34, z: 62, r: 0.35, h: 0.95, model: 'trash' },
    ].concat(palmColliders, poleColliders),

    features: [
      // ---------- Venice Skatepark: bancos que lanzan hacia adentro, rampas y canteros ----------
      { type: 'ramp', id: 'K-entrada', x: -64, z: -58, rot: -PI / 2, w: 12, len: 4, h: 1.4 },       // desde el Boardwalk hacia el oeste
      { type: 'ramp', id: 'B-park-sur', x: -77, z: -88, rot: 0, w: 18, len: 5, h: 2.4 },             // pared del fondo (sube hacia el norte)
      { type: 'ramp', id: 'B-park-norte', x: -77, z: -50, rot: PI, w: 18, len: 5, h: 2.2 },          // pared del frente (sube hacia el sur)
      { type: 'ramp', id: 'K-park-a', x: -83, z: -68, rot: PI, w: 5, len: 3, h: 1.0 },
      { type: 'ramp', id: 'K-park-b', x: -71, z: -76, rot: 0, w: 5, len: 3, h: 1.0 },
      { type: 'ramp', id: 'K-park-w', x: -89, z: -62, rot: PI / 2, w: 6, len: 3, h: 0.9 },
      { type: 'ledge', id: 'L-snake-1', x1: -86, z1: -74, x2: -76, z2: -74, h: 0.5, w: 0.6 },
      { type: 'ledge', id: 'L-snake-2', x1: -68, z1: -73, x2: -68, z2: -65, h: 0.8, w: 0.7 },
      { type: 'rail', id: 'R-park-1', x1: -86, z1: -81, x2: -78, z2: -81, h: 0.9 },
      { type: 'rail', id: 'R-park-2', x1: -76, z1: -73, x2: -76, z2: -65, h: 0.8 },
      // ---------- bancos de madera y canteros del Ocean Front Walk ----------
      { type: 'ledge', id: 'L-banco-1', x1: -50, z1: -16, x2: -50, z2: -4, h: 0.45, w: 0.6, style: 'bench' },
      { type: 'ledge', id: 'L-banco-2', x1: -50, z1: 22, x2: -50, z2: 36, h: 0.45, w: 0.6, style: 'bench' },
      { type: 'ledge', id: 'L-banco-3', x1: -50, z1: 44, x2: -50, z2: 52, h: 0.45, w: 0.6, style: 'bench' },
      // Muscle Beach: barras paralelas y de dominadas (rails)
      { type: 'rail', id: 'R-gym-1', x1: -45, z1: 44, x2: -45, z2: 58, h: 1.0 },
      { type: 'rail', id: 'R-gym-2', x1: -42, z1: 44, x2: -42, z2: 58, h: 1.1 },
      { type: 'ledge', id: 'L-gym', x1: -48, z1: 62, x2: -39, z2: 62, h: 0.6, w: 0.8 },
      // kickers del Boardwalk y de la bici-senda (de a pares, mirando hacia adentro del circuito)
      { type: 'ramp', id: 'K-bw-1', x: -44, z: -30, rot: 0, w: 5, len: 3, h: 1.1 },
      { type: 'ramp', id: 'K-bw-2', x: -44, z: 12, rot: 0, w: 5, len: 3, h: 1.1 },
      { type: 'ramp', id: 'K-bici-1', x: -57, z: 4, rot: PI, w: 4, len: 3, h: 1.0 },
      { type: 'ramp', id: 'K-bici-2', x: -57, z: 44, rot: PI, w: 4, len: 3, h: 1.0 },
      { type: 'ramp', id: 'K-arena-1', x: -70, z: 20, rot: PI / 2, w: 5, len: 3, h: 1.0 },
      // bancos grandes en las puntas del Boardwalk
      { type: 'ramp', id: 'B-bw-norte', x: -44, z: 95, rot: PI, w: 20, len: 6, h: 2.4 },
      { type: 'ramp', id: 'B-bw-sur', x: -44, z: -95, rot: 0, w: 20, len: 6, h: 2.4 },
      // ---------- Windward Ave ----------
      { type: 'rail', id: 'R-windward-n', x1: 4, z1: 37.7, x2: 22, z2: 37.7, h: 0.85 },
      { type: 'ledge', id: 'L-windward-s', x1: 30, z1: 22.3, x2: 44, z2: 22.3, h: 0.5, w: 0.7 },
      { type: 'ramp', id: 'K-windward', x: 12, z: 28, rot: 0, w: 4, len: 3, h: 1.1 },
      { type: 'ramp', id: 'B-windward-este', x: 88, z: 30, rot: -PI / 2, w: 10, len: 5, h: 2.4 },
      // ---------- Main St ----------
      { type: 'ledge', id: 'L-main', x1: 67.2, z1: -12, x2: 67.2, z2: 4, h: 0.5, w: 0.6 },
      { type: 'ramp', id: 'K-main', x: 60, z: 8, rot: PI, w: 5, len: 3, h: 1.1 },
      // ---------- Market St ----------
      { type: 'rail', id: 'R-market', x1: 14, z1: -22.2, x2: 32, z2: -22.2, h: 0.8 },
      { type: 'ledge', id: 'L-market', x1: -12, z1: -37.8, x2: 2, z2: -37.8, h: 0.5, w: 0.6 },
      { type: 'ramp', id: 'B-market-este', x: 88, z: -30, rot: -PI / 2, w: 10, len: 5, h: 2.6 },
    ],

    // <checkers>
    // Damiselas Vans: sendas que enseñan lineas por el skatepark, el Boardwalk y el circuito de calles.
    checkers: [
      // entrada al skatepark: Boardwalk -> K-entrada -> vuelo hacia adentro
      { x: -50, y: 0.9, z: -58 }, { x: -53.5, y: 0.9, z: -58 }, { x: -57, y: 0.9, z: -58 }, { x: -60, y: 0.9, z: -58 },
      { x: -62.4, y: 1.1, z: -58 }, { x: -65, y: 2.3, z: -58 }, { x: -69, y: 3.6, z: -58 }, { x: -74, y: 3.3, z: -58 },
      // snake run: baja al K-park-a y salta hacia el banco del fondo
      { x: -79, y: 0.9, z: -60.5 }, { x: -83, y: 0.9, z: -63 }, { x: -83, y: 1.1, z: -66.2 }, { x: -83, y: 2.1, z: -69.6 },
      { x: -83, y: 3.3, z: -74 }, { x: -83, y: 0.9, z: -79 },
      { x: -82, y: 1.0, z: -83.5 }, { x: -82, y: 1.7, z: -91.5 },
      // vuelta por el borde y banco del fondo B-park-sur (sube al norte)
      { x: -66, y: 0.9, z: -80 }, { x: -66, y: 0.9, z: -92 }, { x: -73, y: 0.9, z: -95.5 },
      { x: -77, y: 1.1, z: -90.2 }, { x: -77, y: 2.6, z: -87.6 }, { x: -77, y: 4.5, z: -82 }, { x: -77, y: 3.4, z: -77 },
      // K-park-b y rails del skatepark
      { x: -71, y: 1.0, z: -78 }, { x: -71, y: 2.0, z: -73.2 }, { x: -78, y: 1.9, z: -81 }, { x: -86, y: 1.9, z: -81 },
      // pared del frente B-park-norte (se entra desde el Boardwalk bajando al sur)
      { x: -77, y: 0.9, z: -32 }, { x: -77, y: 0.9, z: -42 }, { x: -77, y: 1.0, z: -47 }, { x: -77, y: 2.3, z: -50 }, { x: -77, y: 4.2, z: -56 },
      // Boardwalk hacia el norte: bancos, kickers K-bw
      { x: -44, y: 0.9, z: -38 }, { x: -44, y: 1.0, z: -32 }, { x: -44, y: 3.0, z: -25 }, { x: -44, y: 0.9, z: -8 },
      { x: -50, y: 1.4, z: -10 }, { x: -44, y: 1.0, z: 7 }, { x: -44, y: 3.0, z: 18 },
      // bici-senda y arena
      { x: -57, y: 0.9, z: -10 }, { x: -57, y: 0.9, z: 14 }, { x: -57, y: 0.9, z: 28 }, { x: -57, y: 3.0, z: 38 },
      // Muscle Beach: barras
      { x: -45, y: 2.0, z: 46 }, { x: -45, y: 2.0, z: 52 }, { x: -45, y: 2.0, z: 57 }, { x: -42, y: 2.1, z: 46 }, { x: -42, y: 2.1, z: 57 },
      // Windward Ave hacia el este, Main St al sur y Market St de vuelta
      { x: -10, y: 0.9, z: 28 }, { x: 4, y: 0.9, z: 33 }, { x: 14, y: 2.9, z: 31 }, { x: 28, y: 0.9, z: 30 },
      { x: 46, y: 0.9, z: 30 }, { x: 60, y: 0.9, z: 18 }, { x: 60, y: 0.9, z: 0 }, { x: 60, y: 2.6, z: 14 },
      { x: 60, y: 0.9, z: -16 }, { x: 70, y: 0.9, z: -30 }, { x: 84, y: 0.9, z: 30 },
      { x: 20, y: 1.8, z: -22.2 }, { x: 14, y: 0.9, z: -30 }, { x: -6, y: 1.4, z: -37.8 },
      // dorados: tramos difíciles o escondidos
      { x: -77, y: 5.2, z: -70, gold: true }, { x: -83, y: 4.6, z: -79, gold: true }, { x: -44, y: 5.4, z: 86, gold: true },
      { x: 82, y: 5.2, z: 30, gold: true }, { x: 82, y: 5.6, z: -30, gold: true },
    ],
    // </checkers>

    // Misión: V -> A -> N -> S en orden (la ruta recorre el mapa).
    pickups: [
      { x: -57, y: 1.0, z: -58, letter: 'V' },   // Boardwalk, justo antes de K-entrada
      { x: -43.5, y: 2.0, z: 51, letter: 'A' },  // entre las barras de Muscle Beach (se junta con grind o pasando en medio)
      { x: 74, y: 1.6, z: 30, letter: 'N' },     // Windward Ave al este
      { x: 82.5, y: 4.6, z: -30, letter: 'S' },  // alto sobre el banco de Market St (se salta hacia el centro)
    ],

    landmarks: [
      { id: 'venice-beach', x: 0, z: 0, rot: 0 },
      { id: 'venice-skatepark', x: -77, z: -70, rot: 0 },
      { id: 'venice-sign', x: -18, z: 30, rot: 0 },
    ],

    decor: {
      // mástiles con bandera: sobre las torres de guardavidas y a lo largo del Ocean Front Walk
      flags: [
        { x: -82, y: 5.4, z: -18.6, rot: -PI / 2 }, { x: -84, y: 5.4, z: 35.4, rot: -PI / 2 }, { x: -80, y: 5.4, z: 83.4, rot: -PI / 2 },
        { x: -24.5, z: 0, rot: PI / 2 }, { x: -24.5, z: -62, rot: PI / 2 }, { x: -24.5, z: 62, rot: PI / 2 },
      ],
      palms,                                   // las dibuja 'venice-beach'
      poles,                                   // idem (farolas)
      // las palmeras altas son propias; acá van árboles bajos de vereda (fichus y palmeras abanico)
      trees: [
        { x: -12, z: -22, kind: 'ficus' }, { x: 30, z: -22, kind: 'ficus' }, { x: 80, z: 22, kind: 'ficus' }, { x: 80, z: -22, kind: 'ficus' },
        { x: 40, z: 38, kind: 'jacaranda' }, { x: 58, z: -38, kind: 'jacaranda' }, { x: 10, z: -38.2, kind: 'jacaranda' },
        { x: -52.8, z: -60, kind: 'palm-fan' }, { x: -52.8, z: 30, kind: 'palm-fan' }, { x: -28.4, z: -64, kind: 'palm-fan' }, { x: -28.4, z: 90, kind: 'palm-fan' },
      ],
      lamps: [],
      billboards: [
        { x: 40, y: 7, z: 38.9, rot: PI, w: 12, h: 3.8, text: 'VANS · OFF THE WALL', image: 'assets/ads/modelo-old-skool.jpg' },
        { x: 80, y: 7, z: -38.9, rot: 0, w: 12, h: 3.8, text: 'VANS x VENICE', image: 'assets/ads/modelo-slip-on.jpg' },
        { x: -26.1, y: 7, z: 60, rot: -PI / 2, w: 12, h: 3.8, text: 'WELCOME TO VENICE · VANS', image: 'assets/ads/modelo-sk8-hi.jpg' },
        { x: -26.1, y: 7, z: -64, rot: -PI / 2, w: 12, h: 3.8, text: 'SKATE VENICE · VANS', image: 'assets/ads/modelo-knu-skool.jpg' },
        { x: 20, y: 7, z: 21.1, rot: 0, w: 12, h: 3.8, text: 'OFF THE WALL SINCE 1966', image: 'assets/ads/modelo-authentic.jpg' },
      ],
    },
  };
})();
