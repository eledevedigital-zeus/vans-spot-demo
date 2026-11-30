// Buenos Aires · Plaza de la República. Obelisco en (0,0).
// Av. 9 de Julio corre a lo largo de Z (norte = +Z). Av. Corrientes corre a lo largo de X.
// Escala comprimida para que sea jugable; las proporciones evocan el lugar real.
window.VS_LEVELS = window.VS_LEVELS || {};
window.VS_LEVELS['buenos-aires'] = {
  id: 'buenos-aires',
  cityId: 'buenos-aires',
  name: { es: 'Buenos Aires · Obelisco', en: 'Buenos Aires · Obelisk' },
  theme: { sky: ['#f6c79a', '#5fa8d3'], fog: '#e8cdb0', sun: '#ffd9a8', time: 'sunset' },
  spawn: { x: 0, z: -60, heading: 0 },
  session: { seconds: 90 },

  playArea: [
    { x1: -47, z1: -105, x2: 47, z2: 105 },   // 9 de Julio (calzadas + plazoletas + veredas)
    { x1: -100, z1: -9, x2: 100, z2: 9 },     // Corrientes hacia el este y el oeste
  ],

  surfaces: [
    { type: 'sidewalk', rect: { x1: -48, z1: -110, x2: 48, z2: 110 } },
    { type: 'asphalt', rect: { x1: -40, z1: -110, x2: 40, z2: 110 } },
    { type: 'asphalt', rect: { x1: -100, z1: -7, x2: 100, z2: 7 } },
    { type: 'sidewalk', rect: { x1: -100, z1: 7, x2: -40, z2: 9 } },
    { type: 'sidewalk', rect: { x1: 40, z1: 7, x2: 100, z2: 9 } },
    { type: 'sidewalk', rect: { x1: -100, z1: -9, x2: -40, z2: -7 } },
    { type: 'sidewalk', rect: { x1: 40, z1: -9, x2: 100, z2: -7 } },
    // plazoletas centrales (Metrobus) a ambos lados del Obelisco
    { type: 'plaza', rect: { x1: -18, z1: 20, x2: -10, z2: 105 } },
    { type: 'plaza', rect: { x1: 10, z1: 20, x2: 18, z2: 105 } },
    { type: 'plaza', rect: { x1: -18, z1: -105, x2: -10, z2: -20 } },
    { type: 'plaza', rect: { x1: 10, z1: -105, x2: 18, z2: -20 } },
    // Plaza de la República: anillo de baldosas y óvalo de pasto
    { type: 'plaza', circle: { x: 0, z: 0, r: 31 } },
    { type: 'grass', circle: { x: 0, z: 0, r: 21 } },
    { type: 'plaza', circle: { x: 0, z: 0, r: 7 } },
    // sendas peatonales
    { type: 'crosswalk', rect: { x1: -40, z1: 12, x2: -31, z2: 16 } },
    { type: 'crosswalk', rect: { x1: 31, z1: -16, x2: 40, z2: -12 } },
    { type: 'crosswalk', rect: { x1: -4, z1: 34, x2: 4, z2: 38 } },
    { type: 'crosswalk', rect: { x1: -4, z1: -38, x2: 4, z2: -34 } },
  ],

  // manzanas de edificios (sólidas). La de Corrientes deja la calle libre entre z -9 y 9.
  blocks: [
    { x1: 48, z1: 9, x2: 100, z2: 58, h: 34, style: 'classic' },
    { x1: 48, z1: 64, x2: 100, z2: 110, h: 46, style: 'modern' },
    { x1: 48, z1: -58, x2: 100, z2: -9, h: 30, style: 'theater' },
    { x1: 48, z1: -110, x2: 100, z2: -64, h: 52, style: 'modern' },
    { x1: -100, z1: 9, x2: -48, z2: 58, h: 28, style: 'theater' },
    { x1: -100, z1: 64, x2: -48, z2: 110, h: 40, style: 'classic' },
    { x1: -100, z1: -58, x2: -48, z2: -9, h: 36, style: 'classic' },
    { x1: -100, z1: -110, x2: -48, z2: -64, h: 44, style: 'modern' },
  ],

  colliders: [
    { kind: 'box', x: 0, z: 0, w: 7.5, d: 7.5, h: 67.5, rot: 0, model: 'obelisco-base' },
    { kind: 'box', x: 26, z: 70, w: 2.6, d: 12, h: 3.2, rot: 0, model: 'colectivo' },
    { kind: 'box', x: -27, z: -46, w: 2.6, d: 12, h: 3.2, rot: Math.PI, model: 'colectivo' },
    { kind: 'box', x: -42, z: -80, w: 2.4, d: 2.2, h: 2.6, rot: Math.PI / 2, model: 'kiosco' },
    { kind: 'box', x: 43, z: 30, w: 2.4, d: 2.2, h: 2.6, rot: -Math.PI / 2, model: 'kiosco' },
    { kind: 'circle', x: 0, z: 34, r: 0.25, h: 1.0, model: 'bolardo' },
    { kind: 'circle', x: 0, z: -34, r: 0.25, h: 1.0, model: 'bolardo' },
    // utileria de calle (la dibuja world.js; model 'none' = sin modelo propio)
    { kind: 'circle', x: 46.4, z: 22, r: 0.4, h: 1.05, model: 'none' },
    { kind: 'circle', x: -46.4, z: 34, r: 0.4, h: 1.05, model: 'none' },
    { kind: 'circle', x: 46.4, z: -50, r: 0.4, h: 1.05, model: 'none' },
    { kind: 'circle', x: -46.4, z: -50, r: 0.4, h: 1.05, model: 'none' },
    { kind: 'circle', x: 46.2, z: 49, r: 0.75, h: 0.6, model: 'none' },
    { kind: 'circle', x: -46.2, z: 49, r: 0.75, h: 0.6, model: 'none' },
    { kind: 'circle', x: 46.2, z: -36, r: 0.75, h: 0.6, model: 'none' },
    { kind: 'circle', x: -46.2, z: -36, r: 0.75, h: 0.6, model: 'none' },
    { kind: 'circle', x: 46.3, z: 77, r: 0.9, h: 0.85, model: 'none' },
    { kind: 'circle', x: -46.3, z: 77, r: 0.9, h: 0.85, model: 'none' },
    // sólidos que dibuja world.js por su cuenta (semáforos y poste del cartel Knu Skool)
    { kind: 'circle', x: -40.8, z: 11.4, r: 0.15, h: 4.2, model: 'none' },
    { kind: 'circle', x: 40.8, z: -16.6, r: 0.15, h: 4.2, model: 'none' },
    { kind: 'circle', x: 4.8, z: 33.4, r: 0.15, h: 4.2, model: 'none' },
    { kind: 'circle', x: 4.8, z: -38.6, r: 0.15, h: 4.2, model: 'none' },
    { kind: 'circle', x: 12.6, z: 76.35, r: 0.6, h: 13, model: 'none' },
    // mesas del bar notable de Cerrito y Corrientes (las dibuja world.js)
    { kind: 'circle', x: -44.5, z: 11.6, r: 0.8, h: 0.75, model: 'none' },
    { kind: 'circle', x: -44.5, z: 15, r: 0.8, h: 0.75, model: 'none' },
    { kind: 'circle', x: -44.5, z: 18.4, r: 0.8, h: 0.75, model: 'none' },
    // postes de los carteles de calle porteños (los dibuja world.js)
    { kind: 'circle', x: 45.6, z: 9.6, r: 0.15, h: 3.4, model: 'none' },
    { kind: 'circle', x: -45.6, z: 9.6, r: 0.15, h: 3.4, model: 'none' },
    { kind: 'circle', x: 45.6, z: -9.6, r: 0.15, h: 3.4, model: 'none' },
    { kind: 'circle', x: -45.6, z: -9.6, r: 0.15, h: 3.4, model: 'none' },
    // vidrios, bancos y validadores de las paradas del Metrobus (los dibuja world.js)
    { kind: 'box', x: 17, z: 39, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    { kind: 'box', x: 17, z: 53, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    { kind: 'box', x: 17, z: -39, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    { kind: 'box', x: 17, z: -53, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    { kind: 'box', x: -17, z: 39, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    { kind: 'box', x: -17, z: 53, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    { kind: 'box', x: -17, z: -39, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    { kind: 'box', x: -17, z: -53, w: 0.9, d: 4.0, h: 2.4, rot: 0, model: 'none' },
    // carteles A de vereda (los dibuja world.js)
    { kind: 'box', x: 52, z: 7.9, w: 0.7, d: 0.55, h: 0.85, rot: 0, model: 'none' },
    { kind: 'box', x: 59.5, z: 7.9, w: 0.7, d: 0.55, h: 0.85, rot: 0, model: 'none' },
    { kind: 'box', x: -60, z: -7.9, w: 0.7, d: 0.55, h: 0.85, rot: 0, model: 'none' },
    { kind: 'box', x: -78, z: 7.9, w: 0.7, d: 0.55, h: 0.85, rot: 0, model: 'none' },
  ],

  features: [
    // canteros alrededor de la plaza (cuatro lados)
    { type: 'ledge', id: 'L-plaza-n', x1: -9, z1: 25, x2: 9, z2: 25, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-plaza-s', x1: -9, z1: -25, x2: 9, z2: -25, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-plaza-e', x1: 25, z1: -9, x2: 25, z2: 9, h: 0.5, w: 0.7 },
    { type: 'ledge', id: 'L-plaza-w', x1: -25, z1: -9, x2: -25, z2: 9, h: 0.5, w: 0.7 },
    // barandas de las paradas del Metrobus
    { type: 'rail', id: 'R-mb-nw', x1: -14, z1: 32, x2: -14, z2: 60, h: 0.9 },
    { type: 'rail', id: 'R-mb-ne', x1: 14, z1: 32, x2: 14, z2: 60, h: 0.9 },
    { type: 'rail', id: 'R-mb-sw', x1: -14, z1: -60, x2: -14, z2: -32, h: 0.9 },
    { type: 'rail', id: 'R-mb-se', x1: 14, z1: -60, x2: 14, z2: -32, h: 0.9 },
    // bancos largos en las plazoletas
    { type: 'ledge', id: 'L-banco-n', x1: -16, z1: 70, x2: -16, z2: 95, h: 0.45, w: 0.6 },
    { type: 'ledge', id: 'L-banco-s', x1: 16, z1: -95, x2: 16, z2: -70, h: 0.45, w: 0.6 },
    // Corrientes: baranda al este, cantero al oeste
    { type: 'rail', id: 'R-corrientes', x1: 55, z1: -5, x2: 85, z2: -5, h: 0.8 },
    { type: 'ledge', id: 'L-corrientes', x1: -85, z1: 5, x2: -55, z2: 5, h: 0.5, w: 0.7 },
    // kickers mirando hacia la plaza
    { type: 'ramp', id: 'K-sur', x: 4, z: -46, rot: 0, w: 4, len: 3, h: 1.2 },
    { type: 'ramp', id: 'K-norte', x: -4, z: 46, rot: Math.PI, w: 4, len: 3, h: 1.2 },
    { type: 'ramp', id: 'K-oeste', x: -36, z: 14, rot: Math.PI / 2, w: 4, len: 3, h: 1.1 },
    { type: 'ramp', id: 'K-este', x: 36, z: -14, rot: -Math.PI / 2, w: 4, len: 3, h: 1.1 },
    // banks en las puntas de la avenida, para pegar la vuelta en el aire
    { type: 'ramp', id: 'B-norte', x: 0, z: 92, rot: Math.PI, w: 22, len: 6, h: 2.6 },
    { type: 'ramp', id: 'B-sur', x: 0, z: -92, rot: 0, w: 22, len: 6, h: 2.6 },
    { type: 'ramp', id: 'B-este', x: 87, z: 0, rot: -Math.PI / 2, w: 14, len: 5, h: 2.2 },
    { type: 'ramp', id: 'B-oeste', x: -87, z: 0, rot: Math.PI / 2, w: 14, len: 5, h: 2.2 },
  ],

  // <checkers>
  // Damiselas Vans: sendas que enseñan lineas (generadas con dev/gen-checkers.cjs a partir de trayectorias reales).
  checkers: [
    { x: 4, y: 0.9, z: -55.5 },
    { x: 4, y: 1.1, z: -47 },
    { x: 4, y: 3.6, z: -38.7 },
    { x: -4, y: 0.9, z: 55.5 },
    { x: -4, y: 1.1, z: 47 },
    { x: -4, y: 3.6, z: 38.7 },
    { x: -45.5, y: 0.9, z: 14 },
    { x: -38.4, y: 0.9, z: 18.9 },
    { x: -35.1, y: 0.9, z: 26.8 },
    { x: 45.5, y: 0.9, z: -14 },
    { x: 37, y: 1.1, z: -14 },
    { x: 28.7, y: 3.4, z: -14 },
    { x: 0, y: 0.9, z: 103 },
    { x: 0, y: 1.1, z: 94.5 },
    { x: 0, y: 5.5, z: 87 },
    { x: 0, y: 2.7, z: 78.9 },
    { x: 0, y: 0.9, z: -103 },
    { x: 0, y: 1.1, z: -94.5 },
    { x: 0, y: 5.5, z: -87 },
    { x: 0, y: 2.7, z: -78.9 },
    { x: 97.5, y: 0.9, z: 0 },
    { x: 89, y: 1.1, z: 0 },
    { x: 81.5, y: 5.5, z: 0 },
    { x: 74.2, y: 1.2, z: 0 },
    { x: -97.5, y: 0.9, z: 0 },
    { x: -89, y: 1.1, z: 0 },
    { x: -81.5, y: 5.5, z: 0 },
    { x: -74.2, y: 1.2, z: 0 },
    { x: -14, y: 1.8, z: 33 },
    { x: -14, y: 1.8, z: 59 },
    { x: 14, y: 1.8, z: 33 },
    { x: 14, y: 1.8, z: 59 },
    { x: -14, y: 1.8, z: -59 },
    { x: -14, y: 1.8, z: -33 },
    { x: 14, y: 1.8, z: -59 },
    { x: 14, y: 1.8, z: -33 },
    { x: -16, y: 1.4, z: 82.5 },
    { x: 16, y: 1.4, z: -82.5 },
    { x: 56, y: 1.7, z: -5 },
    { x: 84, y: 1.7, z: -5 },
    { x: -70, y: 1.4, z: 5 },
    { x: 30, y: 0.9, z: -30 },
    { x: 30, y: 0.9, z: 0 },
    { x: 30, y: 0.9, z: 20 },
    { x: 14, y: 0.9, z: 22 },
    { x: 14, y: 0.9, z: 64 },
    { x: 30, y: 0.9, z: 62 },
    { x: 30, y: 0.9, z: 38 },
    { x: 30, y: 0.9, z: 14 },
    { x: 42, y: 0.9, z: 4 },
    { x: 56, y: 0.9, z: 1.5 },
    { x: 66, y: 0.9, z: 1.5 },
    { x: 32, y: 0.9, z: 32 },
    { x: 30, y: 0.9, z: 50 },
    { x: 22, y: 0.9, z: 98 },
    { x: 6, y: 0.9, z: 102 },
    { x: 20.2, y: 0.9, z: 20.2 },
    { x: -20.2, y: 0.9, z: -20.2 },
    { x: 10, y: 0.9, z: -27, gold: true },
    { x: 38, y: 0.9, z: 23, gold: true },
    { x: 62, y: 0.9, z: 6, gold: true },
    { x: -9, y: 0.9, z: 99, gold: true },
    { x: -22, y: 0.9, z: 66, gold: true },
  ],
  // </checkers>

  // Misión: V -> A -> N -> S en orden (la ruta recorre el mapa).
  pickups: [
    { x: 4, y: 1.0, z: -53, letter: 'V' },     // al sur, justo antes del kicker K-sur
    { x: 14, y: 1.9, z: 46, letter: 'A' },     // sobre la baranda del Metrobus NE (se junta haciendo grind)
    { x: 70, y: 1.6, z: 0, letter: 'N' },      // Corrientes al este
    { x: 0, y: 4.6, z: 86, letter: 'S' },      // alto sobre el bank norte (se salta hacia el centro)
  ],

  landmarks: [
    { id: 'obelisco', x: 0, z: 0, rot: 0 },
  ],

  decor: {
    // jacarandas en las veredas de la 9 de Julio (florecen en noviembre)
    trees: [
      -98, -84, -70, -56, -42, -28, 28, 42, 56, 70, 84, 98,
    ].flatMap((z, i) => { const K = ['jacaranda', 'tipa', 'lapacho', 'jacaranda', 'palo-borracho', 'default']; return [{ x: -44, z, kind: K[i % 6] }, { x: 44, z, kind: K[(i + 3) % 6] }]; })
      .concat([{ x: -22, z: 80, kind: 'tipa' }, { x: 22, z: -80, kind: 'tipa' }, { x: -22, z: -90, kind: 'tipa' }, { x: 22, z: 90, kind: 'tipa' }]),
    lamps: [-90, -60, -30, 30, 60, 90].flatMap(z => [{ x: -20, z }, { x: 20, z }]),
    billboards: [
      { x: 47.9, y: 14, z: 30, rot: -Math.PI / 2, w: 16, h: 7, text: 'VANS · OFF THE WALL' },
      { x: -47.9, y: 12, z: -30, rot: Math.PI / 2, w: 14, h: 6, text: 'VANS x MALIGNO' },
      { x: 70, y: 9, z: -8.9, rot: 0, w: 18, h: 4, text: 'TEATRO · CORRIENTES' },
      { x: -70, y: 9, z: 8.9, rot: Math.PI, w: 18, h: 4, text: 'CALLE CORRIENTES' },
    ],
  },
};
