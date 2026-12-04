// Vans Spot · VS_World — renderer, escena, ciudad procedural y landmarks.
// Three.js r150-r159 global (solo core). Todo procedural: geometrías fusionadas,
// InstancedMesh para lo repetido y texturas de canvas compartidas.
// Contrato: ver docs/SPEC.md. VS_World.load(level) funciona con cualquier nivel: todo lo propio de una ciudad
// sale de los datos del nivel o de registros por id de nivel (js/render/cities/<id>.js puede llenarlos).
//
// REGISTROS (ctx = contexto de construcción, ver abajo)
//   VS_World.landmarks[id]        = (ctx, lm) => {}            lm = level.landmarks[i] {id,x,z,rot}; usar ctx.b('landmark'|'solid'...)
//   VS_World.models[name]         = (ctx, collider) => {}      collider con `model` (colectivo, kiosco, bolardo, semaforo, metrobus...)
//   VS_World.facades[style]       = (ctx, lot, fr, opts) => {} lot {x1,z1,x2,z2,h,front:'N'|'S'|'E'|'W',onPlay,corner,rnd,block};
//                                                              fr = {F (Matrix4 local: x a lo largo, +z hacia la calle), L, n, x, z}; opts.far = ciudad lejana
//   VS_World.featureBuilders[type]= (ctx, feature) => {}       rail | ledge | ramp (se puede agregar otro tipo)
//   VS_World.trees[kind]          = {trunk, canopy:[colores], height, spread, petals?}
//   VS_World.surfaceStyles[type]  = {tex:'asphalt'|'sidewalk'|'plaza'|'grass'|'crosswalk', tile, color}
// CONFIG POR NIVEL (clave = level.id; si falta, esa capa no se dibuja)
//   shoeAdsDefaults[id] = [{x,y,z,rot,w,h,pole?,shoe3d?,shoe,text,sub,photo?,image?}]   (o level.decor.shoeAds)
//   promoSpots[id] = {posters:[{x,z,rot,y}], store:{x,z,rot,w}}      aFrameSpots[id] = [{x,z,rot}]  (atriles: sólidos)
//   shopsCfg[id]   = {flagship:{x,z}, cycle:['vans','cafe','skate','farmacia','libreria','kiosco']}
//   cityLife[id]   = {murals:[{x,z,rot,w,h,i}], bar:{x,z,rot,L,tables:[[x,z]]}}
//   nomenCfg[id]   = {lateral(x)->i, cross(x,z)->i, poles:[[x,z]]}   (placas de calles; atlas NOMEN)
//   bikeLanes[id]  = [{x1,x2,z1,z2}]
// DATOS DEL NIVEL QUE SE USAN ADEMÁS DEL SPEC
//   level.theme: {sky:[horizonte,cenit], fog, sun, sunDir?, hemiSky?, hemiGround?, fogDensity?, streetTree?, flag?:{stripes:[c,c,c], sun?}|false, bus?:'colectivo'|false}
//   level.site (sitio en carteles; si falta, VS_CONFIG por país; si no, www.vans.com.ar)
//   level.cheer = {es:'¡VAMOS {nombre}!', en:'GO {nombre}!'} (banderas de la hinchada)   level.checkers = [{x,y,z,gold?}]
// ctx: {T, W, level, root, M (materiales), rnd, b(key)->Builder fusionado por material ('solid','metal','glow','flat','signs',
//   'promo','vinyl','decal','glass','shows','landmark','obelisco'...), add(obj), track(disposable), onUpdate(fn(dt,t,sim)),
//   canvasTex(w,h,draw,opts), halo(x,y,z,color), box/cyl/rod/place/frameAt/col/jitter/pick/lerp/clamp/rng, G (geometrías unitarias)}
// API extra: setFocus(x,z), tune({exposure,sun,hemi,fog}), resize(), setPlayer({name}), cheer(n), boostFx(v), drawVansLogo(ctx,x,y,w,o),
//   drawMalignoM, siteFor(level), openEdges(level), stationSolids(level), trafficLights(level), shoeAds(level), hero(), stats
window.VS_World = (() => {
  'use strict';
  const T = window.THREE;
  const W = {
    available: false, scene: null, camera: null, renderer: null,
    landmarks: {}, models: {}, facades: {}, trees: {}, surfaceStyles: {},
    lights: {}, stats: { drawCalls: 0, triangles: 0 },
  };
  if (!T) { W.init = () => ({ available: false }); W.load = W.update = W.render = W.showcase = W.setFocus = () => {}; return W; }

  // ---------------------------------------------------------------- utilidades
  const V3 = (x, y, z) => new T.Vector3(x, y, z);
  const _m = new T.Matrix4(), _q = new T.Quaternion(), _e = new T.Euler(), _s = new T.Vector3(), _p = new T.Vector3();
  const UP = V3(0, 1, 0);
  const colorCache = new Map();
  function col(c) {
    if (c && c.isColor) return c;
    if (!colorCache.has(c)) colorCache.set(c, new T.Color(c));
    return colorCache.get(c);
  }
  function jitter(c, rnd, dh = 0.02, ds = 0.06, dl = 0.06) {
    const out = new T.Color().copy(col(c));
    out.offsetHSL((rnd() - 0.5) * dh, (rnd() - 0.5) * ds, (rnd() - 0.5) * dl);
    return out;
  }
  function rng(seed) { // mulberry32
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function hash(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length) % arr.length];
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const isTouch = () => (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window);
  // Matriz local: M * T(x,y,z) * Ry(ry) * S(w,h,d)
  function place(M, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
    _e.set(rx, ry, rz, 'YXZ'); _q.setFromEuler(_e); _p.set(x, y, z); _s.set(w, h, d);
    const m = new T.Matrix4().compose(_p, _q, _s);
    return M ? new T.Matrix4().multiplyMatrices(M, m) : m;
  }
  function frameAt(x, z, rot, y = 0) { return new T.Matrix4().makeRotationY(rot || 0).setPosition(x, y, z); }

  // ---------------------------------------------------------------- Builder (geometría fusionada)
  // Junta cajas, cilindros, quads y triángulos en un único BufferGeometry con color por vértice.
  class Builder {
    constructor() { this.pos = []; this.nor = []; this.uv = []; this.col = []; this.idx = []; this.ph = []; this.phase = -1; this.n = 0; }
    addGeo(geo, M, color, uvScale) {
      const p = geo.attributes.position, nm = geo.attributes.normal, uv = geo.attributes.uv;
      const N = new T.Matrix3().getNormalMatrix(M), ca = (color == null && geo.attributes.color) ? geo.attributes.color : null, c = col(color == null ? '#ffffff' : color), v = new T.Vector3(), base = this.n;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(M); this.pos.push(v.x, v.y, v.z);
        if (nm) { v.fromBufferAttribute(nm, i).applyMatrix3(N).normalize(); this.nor.push(v.x, v.y, v.z); } else this.nor.push(0, 1, 0);
        if (uv) this.uv.push(uv.getX(i) * (uvScale ? uvScale[0] : 1), uv.getY(i) * (uvScale ? uvScale[1] : 1)); else this.uv.push(0, 0);
        if (ca) this.col.push(ca.getX(i), ca.getY(i), ca.getZ(i)); else this.col.push(c.r, c.g, c.b);
        this.ph.push(this.phase);
      }
      if (geo.index) { const ix = geo.index.array; for (let i = 0; i < ix.length; i++) this.idx.push(ix[i] + base); }
      else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
      this.n += p.count;
    }
    // quad a,b,c,d en sentido antihorario visto de frente (a abajo-izq, b abajo-der, c arriba-der, d arriba-izq)
    quad(a, b, c, d, color, uvs, colors) {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = d[0] - a[0], by = d[1] - a[1], bz = d[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const base = this.n, pts = [a, b, c, d], u = uvs || [[0, 0], [1, 0], [1, 1], [0, 1]];
      for (let i = 0; i < 4; i++) {
        this.pos.push(pts[i][0], pts[i][1], pts[i][2]); this.nor.push(nx, ny, nz); this.uv.push(u[i][0], u[i][1]);
        const cc = col(colors ? colors[i] : color); this.col.push(cc.r, cc.g, cc.b); this.ph.push(this.phase);
      }
      this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3); this.n += 4;
    }
    tri(a, b, c, color, uvs) {
      const ax = b[0] - a[0], ay = b[1] - a[1], az = b[2] - a[2], bx = c[0] - a[0], by = c[1] - a[1], bz = c[2] - a[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1;
      const base = this.n, cc = col(color), u = uvs || [[0, 0], [1, 0], [0.5, 1]];
      [a, b, c].forEach((p, i) => { this.pos.push(p[0], p[1], p[2]); this.nor.push(nx / l, ny / l, nz / l); this.uv.push(u[i][0], u[i][1]); this.col.push(cc.r, cc.g, cc.b); this.ph.push(this.phase); });
      this.idx.push(base, base + 1, base + 2); this.n += 3;
    }
    // rectángulo horizontal con UV en metros / tile
    floor(x1, z1, x2, z2, y, color, tile = 1, rotUV = false) {
      const uv = (x, z) => rotUV ? [z / tile, x / tile] : [x / tile, z / tile];
      this.quad([x1, y, z1], [x1, y, z2], [x2, y, z2], [x2, y, z1], color, [uv(x1, z1), uv(x1, z2), uv(x2, z2), uv(x2, z1)]);
    }
    disc(cx, cz, r, y, color, tile = 1, seg = 64) {
      const base = this.n, c = col(color);
      this.pos.push(cx, y, cz); this.nor.push(0, 1, 0); this.uv.push(cx / tile, cz / tile); this.col.push(c.r, c.g, c.b); this.ph.push(this.phase);
      for (let i = 0; i <= seg; i++) {
        const a = i / seg * Math.PI * 2, x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
        this.pos.push(x, y, z); this.nor.push(0, 1, 0); this.uv.push(x / tile, z / tile); this.col.push(c.r, c.g, c.b); this.ph.push(this.phase);
      }
      for (let i = 0; i < seg; i++) this.idx.push(base, base + 2 + i, base + 1 + i);
      this.n += seg + 2;
    }
    // pared vertical de (x1,z1) a (x2,z2); normal hacia (-dz, 0, dx). UV en metros / tile.
    wall(x1, z1, x2, z2, y0, y1, color, tw = 1, th = 1, u0 = 0) {
      const L = Math.hypot(x2 - x1, z2 - z1), u1 = u0 + L / tw;
      this.quad([x1, y0, z1], [x2, y0, z2], [x2, y1, z2], [x1, y1, z1], color, [[u0, y0 / th], [u1, y0 / th], [u1, y1 / th], [u0, y1 / th]]);
    }
    build(material, opts = {}) {
      if (!this.n) return null;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(this.nor, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(this.uv, 2));
      g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3));
      if (opts.phase) g.setAttribute('phase', new T.Float32BufferAttribute(this.ph, 1));
      g.setIndex(this.n > 65535 ? new T.Uint32BufferAttribute(this.idx, 1) : new T.Uint16BufferAttribute(this.idx, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const mesh = new T.Mesh(g, material);
      mesh.castShadow = !!opts.cast; mesh.receiveShadow = opts.receive !== false;
      if (opts.renderOrder != null) mesh.renderOrder = opts.renderOrder;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      return mesh;
    }
  }

  // Geometrías unitarias compartidas (para los builders; no se agregan a la escena)
  const G = {
    box: new T.BoxGeometry(1, 1, 1),
    cyl: new T.CylinderGeometry(0.5, 0.5, 1, 10, 1),
    cyl4: new T.CylinderGeometry(0.5, 0.5, 1, 4, 1),
    cyl6: new T.CylinderGeometry(0.5, 0.5, 1, 6, 1),
    cyl16: new T.CylinderGeometry(0.5, 0.5, 1, 16, 1),
    cone4: new T.ConeGeometry(0.5, 1, 4, 1),
    sphere: new T.SphereGeometry(0.5, 12, 8),
    dome: new T.SphereGeometry(0.5, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2),
    ico: new T.IcosahedronGeometry(1, 1),
    ico0: new T.IcosahedronGeometry(1, 0),
  };
  function box(b, M, x, y, z, w, h, d, color, ry = 0, rx = 0) { b.addGeo(G.box, place(M, x, y, z, w, h, d, ry, rx), color); }
  let LITE = false;   // celular: caños de menos lados y cajas sin bisel
  function cyl(b, M, x, y, z, r, h, color, geo = G.cyl) { if (LITE && r < 0.3) geo = G.cyl6; b.addGeo(geo, place(M, x, y, z, r * 2, h, r * 2), color); }
  // cilindro entre dos puntos (arrays [x,y,z]) en coordenadas de M
  function rod(b, M, a, c, r, color, geo = G.cyl) {
    if (LITE) geo = r < 0.06 ? G.cyl4 : G.cyl6;
    const A = V3(a[0], a[1], a[2]), C = V3(c[0], c[1], c[2]), d = C.clone().sub(A), L = d.length();
    if (L < 1e-4) return;
    const q = new T.Quaternion().setFromUnitVectors(UP, d.normalize());
    const m = new T.Matrix4().compose(A.add(C).multiplyScalar(0.5), q, V3(r * 2, L, r * 2));
    b.addGeo(geo, M ? new T.Matrix4().multiplyMatrices(M, m) : m, color);
  }

  // ---------------------------------------------------------------- texturas de canvas
  let maxAniso = 4;
  const redrawOnFonts = [];
  const FONT = "'Anton','Archivo Black',Impact,'Arial Black',sans-serif";

  // Logo oficial Vans "OFF THE WALL" (assets/brand/*.svg, 648 x 286.672). Se carga una vez; cuando llega,
  // se redibujan todas las texturas de canvas que lo usan. Sin imagen: "VANS" en tipografía gruesa.
  // drawVansLogo(ctx, x, y, w, {fg:'white'|'black'|'#color', bg, neon, glow}) devuelve el alto dibujado.
  const LOGO_AR = 286.672 / 648;
  const LOGO_SRC = { white: 'assets/brand/vans-off-the-wall-blanco.svg', black: 'assets/brand/vans-off-the-wall-negro.svg' };
  const logoImg = {}, tintCache = {};
  function loadLogos() {
    if (typeof Image === 'undefined') return;
    for (const k in LOGO_SRC) {
      const im = new Image();
      im.onload = () => { logoImg[k] = im; for (const key in tintCache) delete tintCache[key]; redrawOnFonts.forEach(f => { try { f(); } catch (e) { /* */ } }); };
      im.onerror = () => { /* queda el texto de respaldo */ };
      im.src = LOGO_SRC[k];
    }
  }
  function tintedLogo(color) {                       // versión del logo blanco teñida de cualquier color
    if (tintCache[color]) return tintCache[color];
    const src = logoImg.white; if (!src) return null;
    const cv = document.createElement('canvas'); cv.width = 1296; cv.height = Math.round(1296 * LOGO_AR);
    const g = cv.getContext('2d'); g.drawImage(src, 0, 0, cv.width, cv.height);
    g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, cv.width, cv.height);
    return (tintCache[color] = cv);
  }
  function drawVansLogo(g, x, y, w, o = {}) {
    const h = w * LOGO_AR, fg = o.fg || 'white';
    if (o.bg) { g.fillStyle = o.bg; g.fillRect(x - w * 0.06, y - h * 0.1, w * 1.12, h * 1.2); }
    const img = o.neon ? (tintedLogo(o.color || '#ff2a3a') || null) : (fg === 'white' || fg === 'black') ? logoImg[fg] : tintedLogo(fg);
    g.save();
    if (img) {
      if (o.neon) {
        g.shadowColor = o.glow || '#ff0022'; g.shadowBlur = w * 0.05; g.drawImage(img, x, y, w, h); g.drawImage(img, x, y, w, h);
        g.shadowBlur = w * 0.012; g.globalAlpha = 0.55; g.drawImage(logoImg.white || img, x + w * 0.004, y + h * 0.006, w * 0.992, h * 0.988);
      } else g.drawImage(img, x, y, w, h);
    } else {
      g.fillStyle = o.neon ? (o.color || '#ff2a3a') : (fg === 'black' ? '#111' : fg === 'white' ? '#fff' : fg);
      if (o.neon) { g.shadowColor = o.glow || '#ff0022'; g.shadowBlur = w * 0.05; }
      g.textAlign = 'center'; g.textBaseline = 'alphabetic';
      g.font = `${Math.floor(h * 0.62)}px ${FONT}`; g.fillText('VANS', x + w / 2, y + h * 0.62, w * 0.9);
      g.font = `bold ${Math.floor(h * 0.2)}px Arial, sans-serif`; g.fillText('"OFF THE WALL"', x + w / 2, y + h * 0.95, w * 0.95);
    }
    g.restore();
    return h;
  }
  loadLogos();
  W.drawVansLogo = drawVansLogo;
  // "M" de Maligno: M gótica crema con dos cuernos arriba (caja 100 x 116).
  const MALIGNO_M = [[2, 26], [18, 24], [24, 14], [38, 0], [34, 24], [50, 64], [66, 24], [62, 0], [76, 14], [82, 24], [98, 26], [90, 34], [90, 100], [84, 116], [78, 106], [78, 52], [56, 98], [44, 98], [22, 52], [22, 106], [16, 116], [10, 100], [10, 34]];
  function drawMalignoM(g, x, y, h, color = '#efe3c4') {
    const s = h / 116; g.save(); g.translate(x, y); g.scale(s, s);
    g.beginPath(); MALIGNO_M.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.closePath();
    g.fillStyle = color; g.fill(); g.restore(); return h * 100 / 116;
  }
  W.drawMalignoM = drawMalignoM;
  // Sitio de la tienda: level.site > país (VS_CONFIG) > www.vans.com.ar
  let SITE = 'www.vans.com.ar';
  function siteFor(lv) {
    try {
      if (lv && lv.site) return lv.site;
      const C = window.VS_CONFIG;
      if (C) {
        let country = (C.findCountry && lv && lv.countryId) ? C.findCountry(lv.countryId) : null;
        if (!country && Array.isArray(C.countries) && lv) country = C.countries.find(k => (k.cities || []).some(ci => ci.id === lv.cityId));
        if (country && country.site && !/confirmar/i.test(country.site)) return country.site;
      }
    } catch (e) { /* usar el de Argentina */ }
    return 'www.vans.com.ar';
  }
  W.siteFor = siteFor;
  function canvasTex(w, h, draw, opts = {}) {
    const el = document.createElement('canvas'); el.width = w; el.height = h;
    const g = el.getContext('2d'); draw(g, w, h);
    const tex = new T.CanvasTexture(el);
    if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace; else tex.encoding = T.sRGBEncoding;
    tex.anisotropy = opts.aniso != null ? opts.aniso : maxAniso;
    if (opts.repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
    if (opts.text) redrawOnFonts.push(() => { g.clearRect(0, 0, w, h); draw(g, w, h); tex.needsUpdate = true; });
    return tex;
  }
  function noise(g, w, h, n, rnd, dark, light) {
    for (let i = 0; i < n; i++) { g.fillStyle = rnd() > 0.5 ? dark : light; g.fillRect(rnd() * w, rnd() * h, 1 + rnd() * 2, 1 + rnd() * 1.5); }
  }
  const TEX = {
    asphalt: () => canvasTex(256, 256, (g, w, h) => {
      const r = rng(11); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      noise(g, w, h, 9000, r, 'rgba(0,0,0,.10)', 'rgba(255,255,255,.35)');
      for (let i = 0; i < 6; i++) { g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = 1 + r() * 2; g.beginPath(); let x = r() * w, y = r() * h; g.moveTo(x, y); for (let k = 0; k < 5; k++) { x += (r() - 0.5) * 60; y += (r() - 0.5) * 60; g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 5; i++) { g.fillStyle = 'rgba(0,0,0,.05)'; g.beginPath(); g.ellipse(r() * w, r() * h, 10 + r() * 30, 6 + r() * 20, r() * 3, 0, 7); g.fill(); }
      for (let i = 0; i < 3; i++) { const x = r() * w, y = r() * h, pw = 30 + r() * 50, ph = 20 + r() * 40; g.fillStyle = `rgba(${r() > 0.5 ? '0,0,0,.12' : '255,255,255,.12'})`; g.fillRect(x, y, pw, ph); g.strokeStyle = 'rgba(0,0,0,.18)'; g.lineWidth = 1.5; g.strokeRect(x, y, pw, ph); }
      for (let i = 0; i < 10; i++) { g.strokeStyle = 'rgba(0,0,0,.22)'; g.lineWidth = 0.8 + r(); g.beginPath(); let x = r() * w, y = r() * h; g.moveTo(x, y); for (let k = 0; k < 7; k++) { x += (r() - 0.5) * 26; y += (r() - 0.5) * 26; g.lineTo(x, y); } g.stroke(); }
      for (let i = 0; i < 4; i++) { const rg = g.createRadialGradient(0, 0, 0, 0, 0, 18); rg.addColorStop(0, 'rgba(10,10,20,.16)'); rg.addColorStop(1, 'rgba(10,10,20,0)'); g.save(); g.translate(r() * w, r() * h); g.scale(1, 0.6); g.fillStyle = rg; g.fillRect(-18, -18, 36, 36); g.restore(); }
    }, { repeat: true }),
    // vereda porteña: baldosa "vainilla" de 9 panes, color crema
    sidewalk: () => canvasTex(256, 256, (g, w, h) => {
      const r = rng(23); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      for (let ty = 0; ty < 2; ty++) for (let tx = 0; tx < 2; tx++) {
        const x0 = tx * 128, y0 = ty * 128;
        g.fillStyle = `rgba(120,100,70,${0.04 + r() * 0.08})`; g.fillRect(x0 + 2, y0 + 2, 124, 124);
        g.strokeStyle = 'rgba(90,75,55,.30)'; g.lineWidth = 3; g.strokeRect(x0 + 1.5, y0 + 1.5, 125, 125);
        g.strokeStyle = 'rgba(90,75,55,.14)'; g.lineWidth = 2;
        for (let k = 1; k < 3; k++) { g.beginPath(); g.moveTo(x0 + k * 42.6, y0 + 6); g.lineTo(x0 + k * 42.6, y0 + 122); g.moveTo(x0 + 6, y0 + k * 42.6); g.lineTo(x0 + 122, y0 + k * 42.6); g.stroke(); }
        if (tx === 1 && ty === 0) { g.strokeStyle = 'rgba(90,75,55,.16)'; g.lineWidth = 1.5; for (let k = 1; k < 8; k++) { g.beginPath(); g.moveTo(x0 + k * 16, y0 + 4); g.lineTo(x0 + k * 16, y0 + 124); g.moveTo(x0 + 4, y0 + k * 16); g.lineTo(x0 + 124, y0 + k * 16); g.stroke(); } continue; }
        if (tx === 0 && ty === 1) { for (let a = 0; a < 4; a++) for (let b2 = 0; b2 < 4; b2++) { g.fillStyle = (a + b2) % 2 ? 'rgba(150,70,45,.20)' : 'rgba(230,200,120,.16)'; g.fillRect(x0 + 4 + a * 30, y0 + 4 + b2 * 30, 30, 30); } continue; }
        g.fillStyle = 'rgba(90,75,55,.12)';
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let a = 0; a < 4; a++) for (let c2 = 0; c2 < 4; c2++) { g.beginPath(); g.arc(x0 + i * 42.6 + 8 + a * 9, y0 + j * 42.6 + 8 + c2 * 9, 2.2, 0, 7); g.fill(); }
      }
      noise(g, w, h, 3000, r, 'rgba(60,50,40,.08)', 'rgba(255,255,255,.4)');
    }, { repeat: true }),
    // plaza: lajas grandes con juntas desfasadas
    plaza: () => canvasTex(256, 256, (g, w, h) => {
      const r = rng(37); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      for (let row = 0; row < 4; row++) for (let c2 = -1; c2 < 3; c2++) {
        const x = c2 * 128 + (row % 2) * 64, y = row * 64;
        g.fillStyle = `rgba(140,110,90,${0.04 + r() * 0.12})`; g.fillRect(x + 1, y + 1, 126, 62);
        g.strokeStyle = 'rgba(100,80,65,.35)'; g.lineWidth = 2; g.strokeRect(x, y, 128, 64);
      }
      noise(g, w, h, 5000, r, 'rgba(50,40,35,.08)', 'rgba(255,255,255,.45)');
    }, { repeat: true }),
    grass: () => canvasTex(256, 256, (g, w, h) => {
      const r = rng(41); g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 30; i++) { g.fillStyle = `rgba(${r() > 0.5 ? '40,70,10' : '255,250,200'},.07)`; g.beginPath(); g.arc(r() * w, r() * h, 10 + r() * 40, 0, 7); g.fill(); }
      for (let i = 0; i < 7000; i++) { g.fillStyle = r() > 0.5 ? 'rgba(20,60,0,.16)' : 'rgba(255,255,190,.22)'; g.fillRect(r() * w, r() * h, 1, 2 + r() * 3); }
    }, { repeat: true }),
    // senda peatonal: franjas blancas; u = eje largo (1 m por franja+hueco)
    crosswalk: () => canvasTex(128, 64, (g, w, h) => {
      g.fillStyle = '#4a4744'; g.fillRect(0, 0, w, h); g.fillStyle = '#f3efe6'; g.fillRect(16, 2, 64, h - 4);
      { const rr = rng(9); for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(74,71,68,${0.35 + rr() * 0.5})`; g.beginPath(); g.ellipse(16 + rr() * 64, rr() * h, 3 + rr() * 10, 2 + rr() * 5, rr() * 3, 0, 7); g.fill(); } }
      const r = rng(5); noise(g, w, h, 600, r, 'rgba(0,0,0,.15)', 'rgba(255,255,255,.2)');
    }, { repeat: true }),
  };

  // Fachada clásica porteña: 2x2 módulos (3.6 m x 3.4 m) con ventanales, balcones y molduras.
  const FACADE = { get classic() { return window.VS_Tex && GFX !== 'baja' ? { tw: 14.4, th: 13.6 } : { tw: 7.2, th: 6.8 }; }, get modern() { return window.VS_Tex && GFX !== 'baja' ? { tw: 12.8, th: 14.4 } : { tw: 6.4, th: 7.2 }; } };
  function facadeClassicTex() {
    return canvasTex(256, 256, (g) => {
      const r = rng(77);
      g.fillStyle = '#f4efe6'; g.fillRect(0, 0, 256, 256);
      noise(g, 256, 256, 2500, r, 'rgba(90,70,50,.06)', 'rgba(255,255,255,.5)');
      for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) {
        const x0 = cx * 128, y0 = cy * 128, lit = cx === 1 && cy === 0;
        // pilastras y moldura de piso
        g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x0, y0, 10, 128); g.fillRect(x0 + 118, y0, 10, 128);
        g.fillStyle = 'rgba(90,70,50,.18)'; g.fillRect(x0, y0 + 120, 128, 8);
        g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x0, y0 + 116, 128, 4);
        // ventanal francés con arco
        const wx = x0 + 40, wy = y0 + 26, ww = 48, wh = 68;
        g.fillStyle = 'rgba(80,60,40,.22)'; g.fillRect(wx - 6, wy - 8, ww + 12, wh + 12);
        g.fillStyle = '#fbf7ee'; g.beginPath(); g.moveTo(wx - 4, wy + wh + 2); g.lineTo(wx - 4, wy + 8); g.arc(wx + ww / 2, wy + 8, ww / 2 + 4, Math.PI, 0); g.lineTo(wx + ww + 4, wy + wh + 2); g.fill();
        const grd = g.createLinearGradient(0, wy, 0, wy + wh);
        if (lit) { grd.addColorStop(0, '#ffd98f'); grd.addColorStop(1, '#e89a4c'); }
        else { grd.addColorStop(0, '#5f7f97'); grd.addColorStop(0.5, '#2c3d4c'); grd.addColorStop(1, '#1d2731'); }
        g.fillStyle = grd; g.beginPath(); g.moveTo(wx, wy + wh); g.lineTo(wx, wy + 8); g.arc(wx + ww / 2, wy + 8, ww / 2, Math.PI, 0); g.lineTo(wx + ww, wy + wh); g.fill();
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(wx, wy + 6, 5, wh - 6); g.fillRect(wx, wy + 6, ww, 4);          // sombra del vano
        g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(wx - 6, wy + wh, ww + 12, 4);                                   // alféizar
        g.fillStyle = 'rgba(60,45,35,.25)'; g.fillRect(wx - 6, wy + wh + 4, ww + 12, 3);
        g.strokeStyle = '#efe7d8'; g.lineWidth = 2; g.beginPath(); g.moveTo(wx + ww / 2, wy - 14); g.lineTo(wx + ww / 2, wy + wh); g.moveTo(wx, wy + 30); g.lineTo(wx + ww, wy + 30); g.stroke();
        // dintel / clave
        g.fillStyle = 'rgba(255,255,255,.9)'; g.fillRect(wx + ww / 2 - 5, wy - 20, 10, 10);
        // balcón: losa + baranda de hierro
        g.fillStyle = 'rgba(70,55,45,.35)'; g.fillRect(wx - 14, wy + wh + 4, ww + 28, 6);
        g.fillStyle = '#26282a'; g.fillRect(wx - 12, wy + wh - 16, ww + 24, 3);
        for (let k = 0; k <= 12; k++) g.fillRect(wx - 12 + k * (ww + 24) / 12, wy + wh - 16, 2, 20);
      }
    }, { repeat: true });
  }
  // Fachada moderna: muro cortina con antepechos de hormigón
  function facadeModernTex() {
    return canvasTex(256, 256, (g) => {
      const r = rng(91);
      g.fillStyle = '#e9edf0'; g.fillRect(0, 0, 256, 256);
      for (let cy = 0; cy < 2; cy++) for (let cx = 0; cx < 2; cx++) {
        const x0 = cx * 128, y0 = cy * 128, lit = cx === 1 && cy === 0;
        const grd = g.createLinearGradient(x0, y0, x0 + 128, y0 + 100);
        if (lit) { grd.addColorStop(0, '#fff0c4'); grd.addColorStop(1, '#f0b86a'); }
        else { grd.addColorStop(0, '#a9c4d6'); grd.addColorStop(0.45, '#56758c'); grd.addColorStop(1, '#33475a'); }
        g.fillStyle = grd; g.fillRect(x0 + 3, y0 + 4, 122, 92);
        g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.moveTo(x0 + 20, y0 + 4); g.lineTo(x0 + 60, y0 + 4); g.lineTo(x0 + 30, y0 + 96); g.lineTo(x0 + 3, y0 + 96); g.fill();
        g.fillStyle = '#2b3138'; for (let k = 0; k < 4; k++) g.fillRect(x0 + k * 42, y0, 3, 100);
        g.fillStyle = '#d7dadc'; g.fillRect(x0, y0 + 96, 128, 32);
        g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(x0, y0 + 96, 128, 3);
      }
      noise(g, 256, 256, 1200, r, 'rgba(0,0,0,.05)', 'rgba(255,255,255,.3)');
    }, { repeat: true });
  }
  function obeliscoTex() {
    return canvasTex(256, 256, (g) => {
      const r = rng(67); g.fillStyle = '#f3efe6'; g.fillRect(0, 0, 256, 256);
      for (let row = 0; row < 4; row++) for (let k = -1; k < 3; k++) {
        const x = k * 128 + (row % 2) * 64, y = row * 64;
        g.fillStyle = `rgba(${150 + r() * 30 | 0},${135 + r() * 25 | 0},${110 + r() * 20 | 0},${0.06 + r() * 0.1})`; g.fillRect(x + 1, y + 1, 126, 62);
        g.strokeStyle = 'rgba(120,105,85,.45)'; g.lineWidth = 2; g.strokeRect(x, y, 128, 64);
        g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 1; g.strokeRect(x + 2, y + 2, 124, 60);
      }
      noise(g, 256, 256, 4000, r, 'rgba(90,80,65,.08)', 'rgba(255,255,255,.4)');
      for (let i = 0; i < 9; i++) { const x = r() * 256, gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(110,95,80,0)'); gr.addColorStop(1, 'rgba(110,95,80,.16)'); g.fillStyle = gr; g.fillRect(x, 0, 3 + r() * 8, 256); }
    }, { repeat: true });
  }
  // tapa de registro y rejilla de fundición: marco, hundido, dibujo en relieve, óxido y brillo del desgaste
  function drawIron(g) {
    const r = rng(404), X = 576, Y = 64;
    const disc = (rad, c) => { g.fillStyle = c; g.beginPath(); g.arc(X, Y, rad, 0, 7); g.fill(); };
    g.clearRect(512, 0, 128, 128);
    disc(62, 'rgba(30,29,28,.55)'); disc(59, '#4c4a47'); disc(54, '#141312'); disc(52, '#3d3b39');
    g.save(); g.beginPath(); g.arc(X, Y, 45, 0, 7); g.clip();
    for (let a = -5; a <= 5; a++) for (let b = -5; b <= 5; b++) { const x = X + a * 9.4, y = Y + b * 9.4, s = (a + b) & 1; g.fillStyle = '#1c1b1a'; g.fillRect(x - 3.6 + 0.7, y - 3.6 + 0.8, 7.2, 7.2); g.fillStyle = s ? '#5a5754' : '#504d4a'; g.fillRect(x - 3.6, y - 3.6, 7, 7); g.fillStyle = 'rgba(255,245,230,.16)'; g.fillRect(x - 3.6, y - 3.6, 7, 1.1); }
    g.restore();
    g.strokeStyle = '#5c5955'; g.lineWidth = 2.4; g.beginPath(); g.arc(X, Y, 47.5, 0, 7); g.stroke(); g.strokeStyle = '#171615'; g.lineWidth = 1.2; g.beginPath(); g.arc(X, Y, 45.6, 0, 7); g.stroke();
    g.fillStyle = '#403d3a'; g.fillRect(X - 25, Y - 8, 50, 16); g.strokeStyle = '#6a6661'; g.lineWidth = 1.2; g.strokeRect(X - 25, Y - 8, 50, 16);
    g.fillStyle = '#7d7871'; g.font = 'bold 11px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('DESAGÜE', X, Y + 0.5, 44);
    for (const s of [-1, 1]) { g.fillStyle = '#0c0b0b'; g.fillRect(X + s * 36 - 4, Y - 2, 8, 4); }
    for (let i = 0; i < 70; i++) { const a = r() * 7, d = Math.sqrt(r()) * 56; g.fillStyle = r() < 0.5 ? `rgba(110,62,30,${r() * 0.22})` : `rgba(150,140,125,${r() * 0.12})`; g.beginPath(); g.ellipse(X + Math.cos(a) * d, Y + Math.sin(a) * d, 2 + r() * 8, 1 + r() * 4, r() * 3, 0, 7); g.fill(); }
    // rejilla junto al cordón
    g.clearRect(1024, 0, 128, 128);
    g.fillStyle = 'rgba(40,38,36,.5)'; g.fillRect(1026, 16, 124, 96); g.fillStyle = '#4a4744'; g.fillRect(1029, 20, 118, 88); g.fillStyle = '#0a0909'; g.fillRect(1035, 27, 106, 74);
    for (let x = 1037; x < 1140; x += 9.6) { g.fillStyle = '#57534f'; g.fillRect(x, 27, 5.2, 74); g.fillStyle = 'rgba(255,245,230,.22)'; g.fillRect(x, 27, 1.2, 74); g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x + 4.4, 27, 0.9, 74); }
    g.fillStyle = '#4f4b48'; g.fillRect(1035, 60, 106, 8); g.fillStyle = 'rgba(255,245,230,.18)'; g.fillRect(1035, 60, 106, 1.4);
    g.strokeStyle = '#6a6560'; g.lineWidth = 1.5; g.strokeRect(1030.5, 21.5, 115, 85);
    for (let i = 0; i < 46; i++) { g.fillStyle = `rgba(112,66,34,${r() * 0.22})`; g.beginPath(); g.ellipse(1032 + r() * 112, 22 + r() * 84, 2 + r() * 7, 1 + r() * 3, r() * 3, 0, 7); g.fill(); }
    for (let i = 0; i < 9; i++) { g.fillStyle = ['#7a6a35', '#8a5a2c', '#5f6a36'][i % 3]; g.beginPath(); g.ellipse(1040 + r() * 96, 30 + r() * 68, 3, 1.5, r() * 3, 0, 7); g.fill(); }
  }
  function drawGrates(g) {
    // celda 8: rejilla de desagüe junto al cordón
    g.fillStyle = 'rgba(40,40,42,.95)'; g.fillRect(1030, 40, 100, 48); g.strokeStyle = 'rgba(110,110,112,.95)'; g.lineWidth = 6;
    for (let x = 1038; x < 1128; x += 12) { g.beginPath(); g.moveTo(x, 44); g.lineTo(x, 84); g.stroke(); }
    g.strokeStyle = 'rgba(20,20,20,.9)'; g.lineWidth = 4; g.strokeRect(1030, 40, 100, 48);
    // celda 9: casilla del árbol con reja de fundición
    g.fillStyle = 'rgba(70,52,38,.95)'; g.fillRect(1152, 0, 128, 128);
    g.fillStyle = 'rgba(52,54,56,.95)'; g.fillRect(1156, 4, 120, 120); g.fillStyle = 'rgba(70,52,38,1)'; g.beginPath(); g.arc(1216, 64, 26, 0, 7); g.fill();
    g.strokeStyle = 'rgba(30,30,32,.9)'; g.lineWidth = 3;
    for (let a = 0; a < 16; a++) { const an = a / 16 * Math.PI * 2; g.beginPath(); g.moveTo(1216 + Math.cos(an) * 30, 64 + Math.sin(an) * 30); g.lineTo(1216 + Math.cos(an) * 58, 64 + Math.sin(an) * 58); g.stroke(); }
    for (const r of [38, 48]) { g.beginPath(); g.arc(1216, 64, r, 0, 7); g.stroke(); }
  }
  // Atlas de calcos del piso: [damero | flecha chevron | pétalos de jacarandá]
  function decalAtlas() {
    const DS = isTouch() ? 1 : 3;
    return canvasTex(1280 * DS, 128 * DS, (g) => {
      g.setTransform(DS, 0, 0, DS, 0, 0); g.clearRect(0, 0, 1280, 128);
      drawGrates(g);
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + j) % 2 ? 'rgba(20,20,20,.9)' : 'rgba(250,248,240,.95)'; g.fillRect(i * 32, j * 32, 32, 32); }
      g.fillStyle = 'rgba(255,250,235,.95)'; g.strokeStyle = 'rgba(211,32,47,.95)'; g.lineWidth = 6;
      for (const y of [8, 58]) { g.beginPath(); g.moveTo(142, y + 40); g.lineTo(192, y); g.lineTo(242, y + 40); g.lineTo(242, y + 60); g.lineTo(192, y + 22); g.lineTo(142, y + 60); g.closePath(); g.fill(); g.stroke(); }
      const r = rng(3);
      for (let i = 0; i < 260; i++) { const a = r() * 7, d = Math.sqrt(r()) * 58; g.fillStyle = `rgba(${150 + r() * 40 | 0},${100 + r() * 40 | 0},${210 + r() * 40 | 0},${0.35 + r() * 0.5})`; g.beginPath(); g.ellipse(320 + Math.cos(a) * d, 64 + Math.sin(a) * d, 3, 2, r() * 3, 0, 7); g.fill(); }
      { const rg = g.createRadialGradient(448, 64, 4, 448, 64, 62); rg.addColorStop(0, 'rgba(20,14,10,.62)'); rg.addColorStop(0.55, 'rgba(20,14,10,.34)'); rg.addColorStop(1, 'rgba(20,14,10,0)'); g.fillStyle = rg; g.fillRect(384, 0, 128, 128); }
      g.fillStyle = 'rgba(70,72,74,.95)'; g.beginPath(); g.arc(576, 64, 58, 0, 7); g.fill(); g.strokeStyle = 'rgba(30,30,32,.9)'; g.lineWidth = 6; g.stroke();
      g.strokeStyle = 'rgba(120,122,124,.9)'; g.lineWidth = 3; for (let k = -40; k <= 40; k += 13) { g.beginPath(); g.moveTo(576 + k, 64 - Math.sqrt(2500 - k * k)); g.lineTo(576 + k, 64 + Math.sqrt(2500 - k * k)); g.stroke(); }
      for (const ox of [812, 852]) { g.strokeStyle = 'rgba(12,10,10,.38)'; g.lineWidth = 12; g.beginPath(); g.moveTo(ox, 124); g.bezierCurveTo(ox + 4, 80, ox - 10, 40, ox + 6, 4); g.stroke(); }
      { const rg = g.createRadialGradient(960, 64, 6, 960, 64, 60); rg.addColorStop(0, 'rgba(25,30,42,.42)'); rg.addColorStop(0.7, 'rgba(25,30,42,.28)'); rg.addColorStop(1, 'rgba(25,30,42,0)'); g.fillStyle = rg; g.beginPath(); g.ellipse(960, 64, 60, 44, 0.4, 0, 7); g.fill();
        g.fillStyle = 'rgba(255,225,190,.16)'; g.beginPath(); g.ellipse(945, 52, 26, 8, 0.4, 0, 7); g.fill(); }
      { const lg = g.createLinearGradient(0, 128, 0, 0); lg.addColorStop(0, 'rgba(20,14,10,.5)'); lg.addColorStop(1, 'rgba(20,14,10,0)'); g.fillStyle = lg; g.fillRect(640, 0, 128, 128); }
      drawIron(g);
    }, { aniso: isTouch() ? 4 : maxAniso });
  }

  // ---------------------------------------------------------------- renderer, cámara, luces, cielo
  let renderer = null, scene = null, camera = null, canvas = null, sky = null, sun = null, hemi = null;
  let lastW = 0, lastH = 0, lastDpr = 0, time = 0, skipNextRender = false;
  const sunDir = V3(-0.74, 0.36, -0.57).normalize();   // atardecer de verano porteño: sol al sudoeste
  const focus = V3(0, 0, 0);
  const SHADOW = { size: 1024, half: 42, dist: 160 };
  // colores del tema en sRGB directo para el shader del cielo (sin conversión)
  const hexRGB = (c) => { const h = typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16); return V3(((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255); };

  function makeSky() {
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, depthTest: false, fog: false,
      uniforms: {
        horizon: { value: V3(0.96, 0.78, 0.6) }, zenith: { value: V3(0.37, 0.66, 0.83) },
        fogC: { value: V3(0.91, 0.8, 0.69) }, sunC: { value: V3(1, 0.85, 0.66) }, sunDir: { value: sunDir.clone() }, uTime: glowTime, uLin: { value: 0 },
      },
      vertexShader: 'varying vec3 vP;void main(){vP=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: [
        'uniform vec3 horizon,zenith,fogC,sunC,sunDir;uniform float uTime,uLin;varying vec3 vP;',
        'float hs(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}',
        'float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}',
        'float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*ns(p);p=p*2.03+vec2(1.7,9.2);a*=.5;}return v;}',
        'void main(){vec3 p=normalize(vP);float h=p.y;',
        'float t=smoothstep(0.0,0.62,h);vec3 c=mix(horizon,zenith,pow(t,0.75));',
        'float d=max(dot(p,normalize(sunDir)),0.);',
        'c=mix(c,mix(horizon,vec3(1.,.62,.42),.55),pow(d,3.)*.55*(1.-t));',
        'c+=sunC*(pow(d,8.)*.42+pow(d,90.)*.7);',
        'if(h>0.){vec2 q=p.xz/(h+.12)*1.4+vec2(uTime*.004,uTime*.0015);float cl=smoothstep(.44,.8,fbm(q))*smoothstep(.0,.14,h)*(1.-smoothstep(.45,.85,h));',
        'vec3 cc=mix(vec3(.98,.72,.62),vec3(1.,.9,.78),pow(d,4.));cc=mix(cc,vec3(.78,.62,.66),.35*(1.-d));c=mix(c,cc,cl*.9);}',
        'c=mix(c,vec3(1.,.97,.88),smoothstep(.9986,.9993,d));',
        'c=mix(fogC,c,smoothstep(-.02,.09,h));',
        'if(uLin>.5){if(uLin>1.5){float lm=dot(c,vec3(.3,.6,.1));c=mix(c,vec3(lm)*vec3(1.02,1.,.97),.62);}c=pow(clamp(c,0.,1.),vec3(2.2));c=c*(1.+.55*c*c);c+=sunC*smoothstep(.9985,.9994,d)*7.;}',
        'gl_FragColor=vec4(c,1.);}',
      ].join('\n'),
    });
    const m = new T.Mesh(new T.SphereGeometry(900, 32, 16), mat);
    m.renderOrder = -1000; m.frustumCulled = false;
    return m;
  }

  function resize(force) {
    if (!renderer) return;
    const w = (canvas && canvas.clientWidth) || window.innerWidth, h = (canvas && canvas.clientHeight) || window.innerHeight;
    if (!w || !h) return;   // pestaña oculta / layout todavía sin tamaño: se reintenta en el próximo render
    const dpr = Math.min(window.devicePixelRatio || 1, isTouch() ? 1.5 : 2, W.quality.dprCap);
    if (!force && w === lastW && h === lastH && dpr === lastDpr) return;
    lastW = w; lastH = h; lastDpr = dpr;
    renderer.setPixelRatio(dpr); renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  }
  W.resize = () => resize(true);

  W.init = function (canvasEl) {
    if (renderer) return { available: true };
    canvas = canvasEl || document.getElementById('scene');
    try {
      renderer = new T.WebGLRenderer({ canvas, antialias: !isTouch() || (window.devicePixelRatio || 1) < 2, alpha: false, powerPreference: 'high-performance', stencil: false });
    } catch (err) { console.warn('[VS_World] WebGL no disponible', err); renderer = null; return { available: false }; }
    if ('useLegacyLights' in renderer) renderer.useLegacyLights = false; else renderer.physicallyCorrectLights = true;
    if ('outputColorSpace' in renderer) renderer.outputColorSpace = T.SRGBColorSpace; else renderer.outputEncoding = T.sRGBEncoding;
    renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
    renderer.shadowMap.enabled = !isTouch() || GFX === 'alta'; renderer.shadowMap.type = T.PCFSoftShadowMap;
    maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());
    SHADOW.size = isTouch() ? 1024 : 2048;
    if (renderer.capabilities.maxTextureSize < 4096) SHADOW.size = 1024;
    if (window.VS_FX && !isTouch() && GFX !== 'baja' && renderer.capabilities.maxTextureSize >= 8192) { SHADOW.size = 3072; SHADOW.half = 54; maxAniso = Math.min(12, renderer.capabilities.getMaxAnisotropy()); }

    scene = new T.Scene();
    scene.background = new T.Color('#e8cdb0');
    scene.fog = new T.FogExp2('#e8cdb0', 0.0026);
    camera = new T.PerspectiveCamera(60, 1, 0.25, isTouch() ? 650 : 1400);   // celular: menos distancia de dibujo
    camera.position.set(0, 3, -70); camera.lookAt(0, 2, 0);

    hemi = new T.HemisphereLight('#cfe3f2', '#b48e6e', 2.1); scene.add(hemi);
    sun = new T.DirectionalLight('#ffd9a8', 3.9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(SHADOW.size, SHADOW.size);
    const sc = sun.shadow.camera; sc.left = -SHADOW.half; sc.right = SHADOW.half; sc.top = SHADOW.half; sc.bottom = -SHADOW.half; sc.near = 1; sc.far = SHADOW.dist * 2.2; sc.updateProjectionMatrix();
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    scene.add(sun); scene.add(sun.target);
    sky = makeSky(); scene.add(sky);
    W.lights = { sun, hemi }; W.scene = scene; W.camera = camera; W.renderer = renderer; W.available = true;
    if (window.VS_FX) VS_FX.init(renderer, scene, camera, isTouch(), GFX);
    resize(true);
    window.addEventListener('resize', () => resize());
    window.addEventListener('orientationchange', () => setTimeout(() => resize(true), 250));
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => redrawOnFonts.forEach(f => f())).catch(() => {});
    setFocus(0, 0);
    return { available: true };
  };

  // Sombra que sigue al foco (rider o landmark), ajustada a la grilla de texels para que no titile.
  const _lr = V3(), _lu = V3(), _f = V3();
  function setFocus(x, z) {
    if (!sun) return;
    focus.set(x, 0, z);
    _lr.crossVectors(UP, sunDir).normalize(); _lu.crossVectors(sunDir, _lr).normalize();
    const texel = (SHADOW.half * 2) / SHADOW.size;
    const a = Math.round(focus.dot(_lr) / texel) * texel, b = Math.round(focus.dot(_lu) / texel) * texel, c = focus.dot(sunDir);
    _f.copy(_lr).multiplyScalar(a).addScaledVector(_lu, b).addScaledVector(sunDir, c);
    sun.target.position.copy(_f); sun.position.copy(_f).addScaledVector(sunDir, SHADOW.dist);
    sun.target.updateMatrixWorld();
  }
  W.setFocus = setFocus;

  // Ajuste fino para el coordinador: VS_World.tune({exposure, sun, hemi, fog})
  W.tune = function (o = {}) {
    if (!renderer) return;
    if (o.exposure != null) renderer.toneMappingExposure = o.exposure;
    if (o.sun != null) sun.intensity = o.sun;
    if (o.hemi != null) hemi.intensity = o.hemi;
    if (o.fog != null && scene.fog) scene.fog.density = o.fog;
  };

  function applyTheme(theme = {}) {
    const skyC = theme.sky || ['#f6c79a', '#5fa8d3'], fogC = theme.fog || '#e8cdb0', sunC = theme.sun || '#ffd9a8';
    scene.background.set(fogC); scene.fog.color.set(fogC);
    if (theme.fogDensity) scene.fog.density = theme.fogDensity;
    const u = sky.material.uniforms;
    u.horizon.value.copy(hexRGB(skyC[0])); u.zenith.value.copy(hexRGB(skyC[1])); u.fogC.value.copy(hexRGB(fogC)); u.sunC.value.copy(hexRGB(sunC));
    if (theme.sunDir) sunDir.set(theme.sunDir[0], theme.sunDir[1], theme.sunDir[2]).normalize();
    u.sunDir.value.copy(sunDir);
    sun.color.set(sunC).lerp(new T.Color('#ffb36a'), theme.sunWarm != null ? theme.sunWarm : 0.28);
    hemi.color.set(theme.hemiSky || '#9dbbe2'); hemi.groundColor.set(theme.hemiGround || '#c4946a'); if (FXON()) scene.fog.density = (theme.fogDensity || 0.0026) * 0.62; if (FXON()) renderer.toneMappingExposure = ({ 'los-angeles': 0.82, cdmx: 1.04, montevideo: 1.08, cordoba: 1.14, rosario: 1.2, 'buenos-aires': 1.3 })[level && level.id] || 1; hemi.intensity = FXON() ? 1.5 : 2.35; if (FXON()) { hemi.color.lerp(new T.Color('#e6e2dc'), 0.72); hemi.groundColor.lerp(new T.Color('#8f857a'), 0.5); }
  }

  // ---------------------------------------------------------------- materiales y contexto de nivel
  let mission = null;
  let level = null, root = null, disposables = [], updaters = [], pickups = [], ctx = null, halos = [], neon = null, beacon = null, beaconPos = null;

  function FXON() { return !!(window.VS_FX && VS_FX.on); }
  function makeMaterials() {
    const tr = (m) => { disposables.push(m); return m; };
    const tx = (t) => { disposables.push(t); return t; };
    const M = {};
    M.solid = tr(new T.MeshLambertMaterial({ vertexColors: true }));
    M.flat = tr(new T.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    M.metal = tr(new T.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: new T.Color('#9a8f86') }));
    M.glow = tr(glowMaterial());
    M.signs = tr(new T.MeshBasicMaterial({ map: tx(signsAtlas()), toneMapped: false }));
    M.promo = tr(new T.MeshBasicMaterial({ map: tx(promoAtlas()), toneMapped: false }));
    nameTex = tx(nameBannerTex()); M.names = tr(new T.MeshBasicMaterial({ map: nameTex, toneMapped: false }));
    storeTex = tx(storeAtlas()); M.store = tr(new T.MeshBasicMaterial({ map: storeTex, alphaTest: 0.4, side: T.DoubleSide, toneMapped: false }));
    M.vinyl = tr(new T.MeshBasicMaterial({ map: tx(vinylAtlas()), transparent: true, depthWrite: false, toneMapped: false }));
    M.nomen = tr(new T.MeshLambertMaterial({ map: tx(nomenAtlas()), emissive: '#1a1a1a' }));
    M.glass = tr(new T.MeshPhongMaterial({ color: '#d6eef5', transparent: true, opacity: 0.16, shininess: 140, specular: new T.Color('#ffffff'), depthWrite: false, side: T.FrontSide }));
    M.shows = tr(new T.MeshBasicMaterial({ map: tx(showsAtlas()), alphaTest: 0.5, side: T.DoubleSide, toneMapped: false }));
    if (FXON() && window.VS_Tex) { const a = VS_Tex.classic(maxAniso), b = VS_Tex.modern(maxAniso); for (const q of [a, b]) { tx(q.map); tx(q.data); } M.facadeC = tr(VS_FX.facade(a.map, a.data, 4, false)); M.facadeM = tr(VS_FX.facade(b.map, b.data, 4, true)); M.interior = tr(VS_FX.shop()); M.winglass = tr(VS_FX.shop(true)); M.stone = tr(VS_FX.stone(level && level.id === 'cordoba' ? 0.08 : 0.2)); } else { M.interior = M.glow; M.winglass = M.solid; }
    if (!M.facadeC) { const hd = window.VS_Tex && GFX !== 'baja' ? VS_Tex.classic(4, 1024) : null; if (hd) hd.data.dispose(); const ft = tx(hd ? hd.map : facadeClassicTex()); if (hd) { M.facadeC = tr(new T.MeshLambertMaterial({ vertexColors: true, map: ft })); } else M.facadeC = tr(new T.MeshLambertMaterial({ vertexColors: true, map: ft, bumpMap: ft, bumpScale: 1.2 })); }
    { const ot = tx(obeliscoTex()); M.obelisco = tr(new T.MeshLambertMaterial({ vertexColors: true, map: ot, bumpMap: ot, bumpScale: 1.5 })); }
    if (!M.facadeM) { const hd = window.VS_Tex && GFX !== 'baja' ? VS_Tex.modern(4, 1024) : null; if (hd) hd.data.dispose(); const mt = tx(hd ? hd.map : facadeModernTex()); if (hd) M.facadeM = tr(new T.MeshLambertMaterial({ vertexColors: true, map: mt })); else M.facadeM = tr(new T.MeshPhongMaterial({ vertexColors: true, map: mt, bumpMap: mt, bumpScale: 0.8, shininess: 110, specular: new T.Color('#d2bd98') })); }
    M.decal = tr(new T.MeshLambertMaterial({ map: tx(decalAtlas()), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    M.marquee = tr(new T.MeshBasicMaterial({ map: tx(marqueeAtlas()), toneMapped: false }));
    return M;
  }
  // claves de builder -> material + opciones de malla
  const BUILDERS = {
    solid: { mat: 'solid', cast: true }, flat: { mat: 'flat', cast: true }, metal: { mat: 'metal', cast: true },
    winglass: { mat: 'winglass', cast: false }, interior: { mat: 'interior', cast: false, phase: true }, glow: { mat: 'glow', cast: false, receive: false, phase: true }, signs: { mat: 'signs', cast: false, receive: false }, landmark: { mat: 'stone', cast: true },
    facadeC: { mat: 'facadeC', cast: true }, facadeM: { mat: 'facadeM', cast: true },
    farC: { mat: 'facadeC', cast: false }, obelisco: { mat: 'obelisco', cast: true }, farM: { mat: 'facadeM', cast: false }, farSolid: { mat: 'solid', cast: false },
    decal: { mat: 'decal', cast: false, renderOrder: 5 }, promo: { mat: 'promo', cast: false, receive: false }, names: { mat: 'names', cast: false, receive: false }, store: { mat: 'store', cast: false, receive: false }, vinyl: { mat: 'vinyl', cast: false, receive: false, renderOrder: 6 }, nomen: { mat: 'nomen', cast: false }, glass: { mat: 'glass', cast: false, receive: false }, shows: { mat: 'shows', cast: false, receive: false }, marquee: { mat: 'marquee', cast: false, receive: false },
  };

  // Modos de luz por vértice (atributo phase): >=0 persecución (marquesinas), -1 fija, -2 baliza,
  // -3 neón con parpadeo, -4/-5/-6 semáforo rojo/amarillo/verde (ciclo de 20 s).
  const glowTime = { value: 0 };
  const LIGHT = { steady: -1, beacon: -2, neon: -3, red: -4, yellow: -5, green: -6 };
  function glowMaterial() {
    const m = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = glowTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float phase;\nvarying float vPhase;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPhase = phase;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', [
        '#include <common>', 'uniform float uTime;', 'varying float vPhase;',
        'float vsGlow(float p,float t){',
        ' if(p>=0.0) return mix(0.2,1.45,step(0.5,fract(p-t*1.7)));',
        ' if(p>-1.5) return 1.0;',
        ' if(p>-2.5) return mix(0.1,1.7,step(0.72,fract(t*0.75)));',
        ' if(p>-3.5){float n=fract(sin(floor(t*13.0))*43758.5453);return n>0.94?0.3:1.15;}',
        ' float c=fract(t/20.0);',
        ' if(p>-4.5) return c<0.5?1.5:0.12;',
        ' if(p>-5.5) return c>=0.9?1.5:0.12;',
        ' return (c>=0.5&&c<0.9)?1.5:0.12;}',
      ].join('\n')).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb*=vsGlow(vPhase,uTime);');
    };
    m.customProgramCacheKey = () => 'vs-glow';
    return m;
  }
  // Atlas de carteles chicos (8 filas): kiosco fileteado, recorridos y números de colectivo, Metrobus.
  const SIGN_ROWS = ['DIARIOS · REVISTAS', '152 · PALERMO', '60 · CONSTITUCIÓN', '7 · OBELISCO', '152', '60', '7', 'METROBUS', 'LOGO', 'SITE', 'SHOES', '', 'CAFE', '', 'NAMES', ''];
  function filete(g, x, y, s, dir) {   // voluta de fileteado porteño
    g.save(); g.translate(x, y); g.scale(dir * s, s);
    g.lineWidth = 5; g.strokeStyle = '#e8b93c';
    g.beginPath(); for (let a = 0; a < 9.5; a += 0.15) { const r = 26 - a * 2.6; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.stroke();
    g.strokeStyle = '#d3202f'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 30); g.bezierCurveTo(40, 34, 60, 10, 90, 18); g.stroke();
    g.fillStyle = '#3fa66b'; g.beginPath(); g.ellipse(64, 30, 14, 6, -0.4, 0, 7); g.fill();
    g.restore();
  }
  // Cartel de comercio. Se dibuja pre-compensado para el cuadro donde va (NAME_AR = ancho/alto en metros): la letra conserva su proporción.
  // El texto se mide en el canvas y se achica hasta entrar; fondo con luz interior (cartel retroiluminado), doble borde y sombra.
  const NAME_AR = 3.6, SERIF = "Georgia,'Times New Roman',serif";
  function fitFont(g, text, face, size, maxW, weight = '') { let s = size; for (; s > 10; s -= 2) { g.font = `${weight}${s}px ${face}`; if (g.measureText(text).width <= maxW) break; } return s; }
  function shopSign(g, x, y, w, h, text, o) {
    const dw = h * NAME_AR;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x, y); g.scale(w / dw, 1);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, o.bg2 || o.bg); gr.addColorStop(1, o.bg); g.fillStyle = gr; g.fillRect(0, 0, dw, h);
    const rg = g.createRadialGradient(dw / 2, h * 0.45, h * 0.1, dw / 2, h * 0.45, dw * 0.55); rg.addColorStop(0, 'rgba(255,255,255,.26)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, dw, h);
    g.lineJoin = 'round'; g.strokeStyle = o.line || o.fg; g.lineWidth = h * 0.05; g.strokeRect(h * 0.075, h * 0.075, dw - h * 0.15, h - h * 0.15);
    g.globalAlpha = 0.5; g.lineWidth = h * 0.016; g.strokeRect(h * 0.15, h * 0.15, dw - h * 0.3, h - h * 0.3); g.globalAlpha = 1;
    const pad = o.icon ? h * 0.92 : h * 0.36;
    fitFont(g, text, o.face || FONT, Math.round(h * (o.size || 0.56)), dw - pad * 2, o.weight || '');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = o.shadow || 'rgba(0,0,0,.32)'; g.fillText(text, dw / 2 + h * 0.022, h * 0.53 + h * 0.028);
    g.fillStyle = o.fg; g.fillText(text, dw / 2, h * 0.53);
    if (o.icon === 'cross') for (const cx of [h * 0.56, dw - h * 0.56]) { g.fillRect(cx - h * 0.17, h / 2 - h * 0.058, h * 0.34, h * 0.116); g.fillRect(cx - h * 0.058, h / 2 - h * 0.17, h * 0.116, h * 0.34); }
    if (o.icon === 'flag') for (const [k, cx] of [[0, h * 0.2], [1, dw - h * 0.2 - h * 0.3]]) ['#1e8449', '#f4f1ea', '#c0392b'].forEach((cc, q) => { g.fillStyle = cc; g.fillRect(cx + q * h * 0.1, h * 0.3, h * 0.1, h * 0.4); });
    g.restore();
  }
  const SHOP_SIGNS = {
    vans: ['VANS STORE', { bg: '#c81a29', bg2: '#e2303f', fg: '#ffffff' }], cafe: ['CAFÉ', { bg: '#ecdcb6', bg2: '#f8efd6', fg: '#4a2c1d', face: SERIF, weight: 'italic 700 ', size: 0.62, shadow: 'rgba(74,44,29,.2)' }],
    farmacia: ['FARMACIA', { bg: '#eef5f0', bg2: '#ffffff', fg: '#0f7a45', icon: 'cross', shadow: 'rgba(15,122,69,.2)' }], pizzeria: ['PIZZERÍA', { bg: '#6b1218', bg2: '#8c1d24', fg: '#ffd98f', icon: 'flag' }],
    skate: ['SKATE SHOP', { bg: '#c81a29', bg2: '#e2303f', fg: '#ffffff' }], libreria: ['LIBRERÍA', { bg: '#eedfb9', bg2: '#f8efd6', fg: '#22324f', face: SERIF, weight: '700 ', size: 0.54, shadow: 'rgba(34,50,79,.2)' }],
    kiosco: ['KIOSCO', { bg: '#ecbb35', bg2: '#f8d86a', fg: '#8a1f2b', shadow: 'rgba(138,31,43,.22)' }],
  };
  function signsAtlas() {
    return canvasTex(1024, 2048, (g) => {
      SIGN_ROWS.forEach((t, i) => {
        const y = i * 128; g.textAlign = 'center'; g.textBaseline = 'middle';
        if (i >= 8) { drawSignRow(g, i, y); return; }
        if (i === 0) {
          g.fillStyle = '#10261a'; g.fillRect(0, y, 1024, 128);
          g.strokeStyle = '#e8b93c'; g.lineWidth = 6; g.strokeRect(8, y + 8, 1008, 112);
          g.strokeStyle = '#d3202f'; g.lineWidth = 3; g.strokeRect(18, y + 18, 988, 92);
          filete(g, 70, y + 62, 1, 1); filete(g, 954, y + 62, 1, -1);
          g.font = `64px ${FONT}`; g.fillStyle = '#7a1218'; g.fillText(t, 516, y + 68, 720);
          g.fillStyle = '#fbe7b5'; g.fillText(t, 512, y + 64, 720);
        } else if (i < 4) {
          g.fillStyle = '#111'; g.fillRect(0, y, 1024, 128);
          g.font = `84px ${FONT}`; g.fillStyle = '#ffb43a'; g.shadowColor = '#ff8a00'; g.shadowBlur = 14;
          g.fillText(t, 512, y + 66, 980); g.shadowBlur = 0;
        } else if (i < 7) {
          g.fillStyle = '#f4f1e8'; g.fillRect(0, y, 1024, 128); g.fillStyle = '#111'; g.fillRect(380, y + 6, 264, 116);
          g.font = `96px ${FONT}`; g.fillStyle = '#ffffff'; g.fillText(t, 512, y + 66, 240);
          g.strokeStyle = '#d3202f'; g.lineWidth = 8; g.strokeRect(4, y + 4, 1016, 120);
        } else {
          g.fillStyle = '#c8322d'; g.fillRect(0, y, 1024, 128);
          g.font = `86px ${FONT}`; g.fillStyle = '#ffffff'; g.fillText(t, 512, y + 66, 900);
        }
      });
    }, { text: true });
  }
  const signUV = (i, u0 = 0, u1 = 1, rows = 1) => { const v1 = 1 - i / 16, v0 = 1 - (i + rows) / 16; return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; };
  const LOGO_U = Math.round(118 / LOGO_AR) / 1024;
  function drawShelves(g, y, h, wall, items) {
    const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, wall[0]); gr.addColorStop(1, wall[1]); g.fillStyle = gr; g.fillRect(0, y, 1024, h);
    g.fillStyle = 'rgba(60,35,20,.55)'; g.fillRect(0, y + h - 40, 1024, 40);                     // piso
    for (let k = 0; k < 6; k++) { const r = g.createRadialGradient(90 + k * 170, y + 6, 2, 90 + k * 170, y + 6, 70); r.addColorStop(0, 'rgba(255,250,225,.9)'); r.addColorStop(1, 'rgba(255,250,225,0)'); g.fillStyle = r; g.fillRect(k * 170, y, 180, 80); }
    for (let row = 0; row < 3; row++) {
      const sy = y + 62 + row * 58; g.fillStyle = 'rgba(70,45,30,.85)'; g.fillRect(20, sy, 984, 6);
      for (let x = 34; x < 990; x += 46) items(g, x, sy, row);
    }
  }
  function drawSignRow(g, i, y) {
    const R = rng(900 + i);
    if (i === 8) { g.fillStyle = '#0d0d0d'; g.fillRect(0, y, 1024, 128); drawVansLogo(g, 8, y + 5, LOGO_U * 1024 - 16); g.fillStyle = '#0d0d0d'; g.fillRect(240, y, 784, 128); g.fillStyle = '#fff'; g.font = `70px ${FONT}`; g.fillText('OFF THE WALL', 632, y + 66, 740); }
    else if (i === 9) { g.fillStyle = '#0d0d0d'; g.fillRect(0, y, 1024, 128); g.fillStyle = '#D3202F'; g.fillRect(0, y + 116, 1024, 12); g.fillStyle = '#fff'; g.font = 'bold 74px Arial, Helvetica, sans-serif'; g.fillText(SITE, 512, y + 60, 980); }
    else if (i === 10) {   // zapatería: estantes con zapatillas (filas 10-11)
      drawShelves(g, y, 256, ['#f9e6c2', '#e5b072'], (gg, x, sy, row) => {
        const kind = Math.floor(R() * 4); gg.fillStyle = '#f4f1ea'; gg.fillRect(x, sy - 8, 34, 7);
        if (kind === 0) { for (let a = 0; a < 4; a++) for (let b = 0; b < 2; b++) { gg.fillStyle = (a + b) % 2 ? '#111' : '#f4f1ea'; gg.fillRect(x + 2 + a * 8, sy - 24 + b * 8, 8, 8); } }
        else { gg.fillStyle = ['#151515', '#6b1d24', '#1f3b73', '#2f5d3a'][kind]; gg.beginPath(); gg.moveTo(x + 2, sy - 8); gg.lineTo(x + 2, sy - 26); gg.lineTo(x + 14, sy - 26); gg.lineTo(x + 34, sy - 14); gg.lineTo(x + 34, sy - 8); gg.fill(); gg.strokeStyle = '#f4f1ea'; gg.lineWidth = 2.5; gg.beginPath(); gg.moveTo(x + 6, sy - 12); gg.quadraticCurveTo(x + 16, sy - 22, x + 26, sy - 14); gg.stroke(); }
      });
      drawVansLogo(g, 436, y + 10, 150, { fg: 'black' });
    } else if (i === 12) { // café / bar: botellas, mesitas, lámparas (filas 12-13)
      drawShelves(g, y, 256, ['#f2c48a', '#b8693a'], (gg, x, sy) => { for (let k = 0; k < 4; k++) { gg.fillStyle = ['#3d6b3a', '#7a2b22', '#c9a227', '#ece4d6', '#2b3c5a'][Math.floor(R() * 5)]; gg.fillRect(x + k * 10, sy - 22 - R() * 8, 7, 22); } });
      g.fillStyle = 'rgba(40,25,15,.85)'; for (let x = 60; x < 1000; x += 160) { g.beginPath(); g.ellipse(x, y + 226, 46, 9, 0, 0, 7); g.fill(); g.fillRect(x - 3, y + 226, 6, 28); }
    } else if (i === 15) { // cinta de vallado
      g.fillStyle = '#0d0d0d'; g.fillRect(0, y, 1024, 128); g.fillStyle = '#D3202F'; g.fillRect(0, y, 1024, 14); g.fillRect(0, y + 114, 1024, 14);
      for (let k = 0; k < 4; k++) {
        if (k % 2 === 0) drawVansLogo(g, k * 256 + 28, y + 22, 200);
        else { g.fillStyle = '#ffffff'; g.font = 'bold 34px Arial, Helvetica, sans-serif'; g.fillText(SITE, k * 256 + 128, y + 66, 240); }
      }
    } else if (i === 14) { // nombres de locales en cuartos
      ['vans', 'cafe', 'farmacia', 'pizzeria'].forEach((id, k) => shopSign(g, k * 256, y, 256, 128, SHOP_SIGNS[id][0], SHOP_SIGNS[id][1]));
    }
  }

  // atlas de marquesinas de Corrientes (8 filas de texto)
  const MARQUEE_WORDS = ['GRAN MUSICAL', 'TANGO SHOW', 'COMEDIA · ESTRENO', 'CINE CONTINUADO', 'PIZZERÍA', 'VARIETÉ', 'MILONGA', 'TEATRO'];
  function marqueeAtlas() {
    return canvasTex(512, 512, (g) => {
      MARQUEE_WORDS.forEach((wd, i) => {
        const y = i * 64, hue = [356, 20, 210, 330, 45, 280, 150, 5][i];
        const gr = g.createLinearGradient(0, y, 0, y + 64); gr.addColorStop(0, `hsl(${hue},72%,27%)`); gr.addColorStop(1, `hsl(${hue},70%,17%)`); g.fillStyle = gr; g.fillRect(0, y, 512, 64);
        g.fillStyle = '#ffe9a8'; for (let k = 0; k < 32; k++) { g.beginPath(); g.arc(8 + k * 16, y + 6, 3, 0, 7); g.arc(8 + k * 16, y + 58, 3, 0, 7); g.fill(); }
        g.fillStyle = `hsl(${hue},60%,10%)`; g.fillRect(48, y + 13, 416, 38); g.strokeStyle = '#ffd98a'; g.lineWidth = 2; g.strokeRect(49, y + 14, 414, 36);     // tablero de letras
        fitFont(g, wd, FONT, 34, 384); g.fillStyle = '#fff3d6'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = '#ffb347'; g.shadowBlur = 9; g.fillText(wd, 256, y + 34); g.shadowBlur = 0;
      });
    }, { text: true });
  }
  const marqueeUV = (i, u0 = 0, u1 = 1) => { const r = i % MARQUEE_WORDS.length, v1 = 1 - r / 8, v0 = 1 - (r + 1) / 8; return [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]; };
  // Frente de marquesina sin estirar la letra: el tablero va al centro con su proporción (8:1) y los costados se completan con tramos de lamparitas.
  function marqueeFront(b, F, mw, y0, y1, z, word) {
    const cw = (y1 - y0) * 8;
    if (mw <= cw) { const u = Math.max(0.42, mw / cw / 2); fquad(b, F, -mw / 2, y0, mw / 2, y1, z, '#ffffff', marqueeUV(word, 0.5 - u, 0.5 + u)); return; }
    fquad(b, F, -cw / 2, y0, cw / 2, y1, z, '#ffffff', marqueeUV(word));
    const ws = (mw - cw) / 2, n = Math.max(1, Math.round(ws / (cw / 16))), sw = ws / n, uv = marqueeUV(word, 0, 1 / 16);
    for (const sx of [-1, 1]) for (let i = 0; i < n; i++) { const x = sx * (cw / 2 + i * sw + sw / 2); fquad(b, F, x - sw / 2, y0, x + sw / 2, y1, z, '#ffffff', uv); }
  }

  function makeContext(lv) {
    const M = makeMaterials(), bs = {};
    return {
      T, W, level: lv, root, M, rnd: rng(hash(lv.id || 'level')),
      b(key) { if (key === 'farSolid') key = 'solid'; if (!bs[key]) bs[key] = new Builder(); return bs[key]; },
      add(obj) { root.add(obj); return obj; },
      track(x) { disposables.push(x); return x; },
      onUpdate(fn) { updaters.push(fn); },
      canvasTex: (w, h, draw, o) => { const t = canvasTex(w, h, draw, o); disposables.push(t); return t; },
      box, cyl, rod, place, frameAt, col, jitter, pick, lerp, clamp, rng, G, Builder, marqueeUV, signUV, LIGHT, FONT, MARQUEE_WORDS,
      halo(x, y, z, color) { halos.push([x, y, z, color || '#ffd9a0']); },
      flush() {
        if (GRD && DEP) for (const key in bs) {           // lo que está parado en la calle se apoya en ella: la base se extiende hacia abajo
          const P = bs[key].pos, all = key === 'decal';
          for (let i = 0; i < P.length; i += 3) if (all || Math.abs(P[i + 1]) <= 0.003) { const h = GRD.height(lv, P[i], P[i + 2]); if (h < 0) P[i + 1] += h; }
        }
        for (const key in bs) {
          const spec = BUILDERS[key] || BUILDERS.solid, mesh = bs[key].build(M[spec.mat] || M.solid, spec);
          if (mesh) { disposables.push(mesh.geometry); mesh.name = 'batch:' + key; root.add(mesh); }
          delete bs[key];
        }
      },
    };
  }

  const sharedGeos = new Set(Object.values(G));
  function disposeLevel() {
    if (root) {
      scene.remove(root);
      root.traverse(o => { if (o.geometry && !sharedGeos.has(o.geometry)) o.geometry.dispose(); if (o.dispose && o.isInstancedMesh) o.dispose(); });
    }
    disposables.forEach(d => { try { d.dispose(); } catch (e) { /* ya liberado */ } });
    if (crowd && crowd.live) { try { crowd.dispose(); } catch (e) { /* */ } crowd = null; }
    disposables = []; updaters = []; pickups = []; halos = []; root = null; ctx = null; neon = null; beacon = null; beaconPos = null; traffic = null; flora = null; checkers = null; streaks = null; kioscoCount = 0; mission = null; crowd = null; nameTex = null; shopCount = 0; W.vansStores = []; shoeSpots = []; shoeLOD = []; heroSpots = []; heroMeshes = {}; storeTex = null; screenTex = null; flagSpots = []; life = null; buses = []; jacarandas = [];
    redrawOnFonts.length = 0;
  }

  W.load = function (lv) {
    if (!renderer) W.init();
    if (!renderer || !lv) return;
    disposeLevel();
    level = lv; root = new T.Group(); root.name = 'level:' + (lv.id || ''); scene.add(root);
    applyTheme(lv.theme);
    SITE = siteFor(lv);
    ctx = makeContext(lv);
    LITE = isTouch() && GFX !== 'alta';
    const steps = [buildGround, buildGrassTufts, buildMarkings, buildCurbs, buildBlocks, buildFiller, buildSkyline, buildFeatures, buildAO, buildHints,
      buildColliders, buildTrees, buildLamps, buildBillboards, buildLandmarks, buildPickups, buildTraffic, buildExtras, buildShoeAds, buildCheckers, buildPromos, buildEdges, buildCityLife, buildShopShoes, buildNomenclatura, buildScuffs, buildPlaza, buildScreens, buildProps];
    for (const step of steps) { try { step(ctx, lv); } catch (err) { console.error('[VS_World] error en', step.name, err); } }
    ctx.flush();
    if (FXON()) { VS_FX.setSun(sun.color); const map = VS_FX.upgrade(root, (m) => { disposables.push(m); }); VS_FX.environment(sky, sunDir, scene.fog.color); if (mission) for (const k of ['on', 'off']) mission.mats[k] = mission.mats[k].map(m => map.get(m) || m); }
    root.updateMatrixWorld(true);
    setFocus(lv.spawn ? lv.spawn.x : 0, lv.spawn ? lv.spawn.z : 0);
    computeOrbit(lv);
    if (renderer.compile) { try { renderer.compile(scene, camera); } catch (e) { /* opcional */ } }
  };

  // ---------------------------------------------------------------- piso: superficies, cordones, demarcación
  const FAR = 430;   // hasta dónde se extiende la ciudad de relleno
  const GRD = window.VS_Ground || null, DEP = GRD ? GRD.DEPTH : 0;   // la calle está DEP más abajo que la vereda (js/ground.js)
  const groundH = (lv, x, z) => GRD ? GRD.height(lv, x, z) : 0;
  W.surfaceStyles = {
    asphalt: { tex: 'asphalt', tile: 7, color: '#6b6661' },
    sidewalk: { tex: 'sidewalk', tile: 0.8, color: '#e6d9c0' },
    plaza: { tex: 'plaza', tile: 3.2, color: '#ddc8ad' },
    grass: { tex: 'grass', tile: 5, color: '#86ad55' },
    crosswalk: { tex: 'crosswalk', tile: 1, color: '#ffffff' },
    base: { tex: 'asphalt', tile: 9, color: '#77716b' },
  };
  // Ajustes de color/material por ciudad (relevamiento-ciudades.md). Clave = level.id.
  W.cityLook = {
    'buenos-aires': {
      surfaces: { sidewalk: '#cfccc5', asphalt: '#55524f', base: '#5d5a56' },
      palette: { classic: ['#d9d2c3', '#e4dccb', '#cfc6b4', '#a85a3c', '#b5684a', '#9c5538', '#e8dfcf', '#d2c7b2', '#c9bfae'], theater: ['#d9d2c3', '#a85a3c', '#e6c9a0', '#c9b3a0', '#b5684a', '#e8dfcf'] },
      maxFloors: { classic: 12, theater: 12, modern: 15 },
      taxi: { body: '#111111', roof: '#F2C200', share: 0.45 },
      kiosco: { body: '#1D3557', roof: '#14233a', awning: '#E63946' },
      obelisco: ['#efebe1', '#ece7da'],
      // pantallas LED en las fachadas que rodean la plaza (en altura, no sólidas)
      screens: [{ x: 47.9, z: 14, rot: -Math.PI / 2, y: 18, w: 9, h: 5.4 }, { x: -47.9, z: -18, rot: Math.PI / 2, y: 18, w: 9, h: 5.4 }, { x: 47.9, z: -18, rot: -Math.PI / 2, y: 19, w: 8, h: 4.8 }],
    },
  };
  const look = (lv) => (lv && W.cityLook[lv.id]) || {};
  function levelBounds(lv) {
    const bb = { x1: Infinity, z1: Infinity, x2: -Infinity, z2: -Infinity };
    const eat = (r) => { bb.x1 = Math.min(bb.x1, r.x1); bb.z1 = Math.min(bb.z1, r.z1); bb.x2 = Math.max(bb.x2, r.x2); bb.z2 = Math.max(bb.z2, r.z2); };
    (lv.blocks || []).forEach(eat); if (!isFinite(bb.x1)) (lv.playArea || []).forEach(eat);
    if (!isFinite(bb.x1)) { bb.x1 = bb.z1 = -100; bb.x2 = bb.z2 = 100; }
    return bb;
  }
  // Las superficies que tocan el borde del nivel se prolongan hasta el horizonte (la avenida "sigue").
  function extendedSurfaces(lv) {
    if (lv.__vsSurf) return lv.__vsSurf;
    const bb = levelBounds(lv), out = [];
    for (const s of lv.surfaces || []) {
      out.push(s);
      if (!s.rect) continue;
      const r = s.rect;
      if (r.z2 >= bb.z2 - 6) out.push({ type: s.type, ext: true, rect: { x1: r.x1, x2: r.x2, z1: r.z2, z2: FAR } });
      if (r.z1 <= bb.z1 + 6) out.push({ type: s.type, ext: true, rect: { x1: r.x1, x2: r.x2, z1: -FAR, z2: r.z1 } });
      if (r.x2 >= bb.x2 - 6) out.push({ type: s.type, ext: true, rect: { x1: r.x2, x2: FAR, z1: r.z1, z2: r.z2 } });
      if (r.x1 <= bb.x1 + 6) out.push({ type: s.type, ext: true, rect: { x1: -FAR, x2: r.x1, z1: r.z1, z2: r.z2 } });
    }
    Object.defineProperty(lv, '__vsSurf', { value: out, enumerable: false, configurable: true });
    return out;
  }
  // tramos de una línea (eje 'x' => z fija, recorre x) que no caen dentro de los rects dados
  function lineSegments(axis, coord, a0, a1, rects) {
    let segs = [[a0, a1]];
    for (const r of rects) {
      const inside = axis === 'x' ? (coord > r.z1 + 0.05 && coord < r.z2 - 0.05) : (coord > r.x1 + 0.05 && coord < r.x2 - 0.05);
      if (!inside) continue;
      const c0 = axis === 'x' ? r.x1 : r.z1, c1 = axis === 'x' ? r.x2 : r.z2, next = [];
      for (const [s0, s1] of segs) {
        if (c1 <= s0 || c0 >= s1) { next.push([s0, s1]); continue; }
        if (c0 > s0) next.push([s0, c0]);
        if (c1 < s1) next.push([c1, s1]);
      }
      segs = next;
    }
    return segs.filter(([s0, s1]) => s1 - s0 > 0.3);
  }
  // franja horizontal a lo largo de un eje
  function strip(b, axis, coord, s0, s1, width, y, color, tile) {
    if (axis === 'x') b.floor(s0, coord - width / 2, s1, coord + width / 2, y, color, tile || 1);
    else b.floor(coord - width / 2, s0, coord + width / 2, s1, y, color, tile || 1);
  }

  // Materiales fotográficos CC0 (assets/tex/LICENCIAS.md). Se cargan después y reemplazan al dibujado; si fallan, queda el dibujado.
  // ?graficos=baja los apaga, ?graficos=alta fuerza el relieve también en celulares.
  const GFX = ((typeof location !== 'undefined' && /[?&]graficos=(alta|baja)/.exec(location.search)) || [])[1] || '';
  W.photoGroundCfg = {
    'buenos-aires': {
      asphalt: { f: 'asfalto', m: 3.2, color: '#cdc7c0', k: 2.29, n: 0.6 }, base: { f: 'asfalto', m: 4.5, color: '#c9c3bc', k: 2.05, n: 0.5 },
      sidewalk: { f: 'vereda', m: 3, color: '#f0ebe0', k: 2.13, n: 0.6 }, plaza: { f: 'plaza', m: 3.4, color: '#f0e8da', k: 2.13, n: 0.6 }, grass: { f: 'pasto', m: 3, color: '#cfe3a0', k: 1.7, n: 0.6 },
    },
    // CDMX: asfalto gris frio, vereda y plaza de piedra clara
    cdmx: {
      asphalt: { f: 'asfalto', m: 3.2, color: '#cbc7c2', k: 2.17, n: 0.6 }, base: { f: 'asfalto', m: 4.5, color: '#c8c4bf', k: 1.98, n: 0.5 },
      sidewalk: { f: 'vereda', m: 3, color: '#ece5d6', k: 2.13, n: 0.6 }, plaza: { f: 'plaza', m: 3.4, color: '#ebe3d2', k: 2.13, n: 0.6 }, grass: { f: 'pasto', m: 3, color: '#c8dd98', k: 1.7, n: 0.6 },
    },
    // Montevideo: asfalto gris oscuro, veredas de baldosa gris, plaza de granito claro
    montevideo: {
      asphalt: { f: 'asfalto', m: 3.2, color: '#c3c1bf', k: 2.11, n: 0.6 }, base: { f: 'asfalto', m: 4.5, color: '#bdbbb9', k: 1.92, n: 0.5 },
      sidewalk: { f: 'vereda', m: 3, color: '#dedbd4', k: 2.07, n: 0.6 }, plaza: { f: 'plaza', m: 3.4, color: '#e4ddcf', k: 2.13, n: 0.6 }, grass: { f: 'pasto', m: 3, color: '#cde29c', k: 1.7, n: 0.6 },
    },
    // Los Angeles: hormigon claro y soleado (arena queda dibujada)
    'los-angeles': {
      asphalt: { f: 'asfalto', m: 3.2, color: '#cfcac3', k: 2.17, n: 0.6 }, base: { f: 'asfalto', m: 4.5, color: '#cbc6bf', k: 1.98, n: 0.5 },
      sidewalk: { f: 'vereda', m: 3, color: '#f3eee5', k: 2.13, n: 0.6 }, plaza: { f: 'plaza', m: 3.4, color: '#efe8da', k: 2.13, n: 0.6 }, grass: { f: 'pasto', m: 3, color: '#d2e29c', k: 1.7, n: 0.6 },
      concrete: { f: 'vereda', m: 3.4, color: '#e4e1db', k: 2.02, n: 0.5 }, boardwalk: { f: 'vereda', m: 3, color: '#dcd4c6', k: 2.07, n: 0.5 },
    },
  };
  // Cordones por ciudad: granito/hormigon en piezas de ~1 m + linea de cuneta oscura del lado de la calle.
  W.curbCfg = {
    default: { c: ['#c9c3b8', '#bfb9ae'], gutter: '#3a3836', w: 0.3 },
    'buenos-aires': { c: ['#d6d2c8', '#c8c4ba'], gutter: '#26251f', w: 0.38, face: 0.5, yellow: '#e6b422', yellowAt: (axis, edge, s) => axis === 'z' && Math.abs(Math.abs(edge) - 40) < 1.5 && Math.abs(s) > 36 && Math.abs(s) < 48 },
    'los-angeles': { c: ['#dedbd3', '#d2cfc6'], gutter: '#45423e', w: 0.3 },
    cdmx: { c: ['#dcd3c0', '#d0c6b2'], gutter: '#3d3a36', w: 0.3 },
    montevideo: { c: ['#a1a09c', '#95948f'], gutter: '#34332f', w: 0.3 },
  };
  W.streetMix = { 'buenos-aires': ['jacaranda', 'tipa', 'lapacho', 'palo-borracho', 'jacaranda', 'default'], cdmx: ['fresno', 'jacaranda', 'ahuehuete', 'fresno'] };
  function photoGround(c, lv, type, st, m) {
    const cfg = (W.photoGroundCfg[lv.id] || {})[type]; if (!cfg || GFX === 'baja' || !T.TextureLoader) return;
    const put = (url, srgb, done) => { try { new T.TextureLoader().load(url, (t) => {
      if (ctx !== c) { t.dispose(); return; }
      t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.setScalar(st.tile / cfg.m); t.anisotropy = isTouch() ? 4 : 8; if (srgb) t.colorSpace = T.SRGBColorSpace;
      c.track(t); done(t); m.needsUpdate = true;
    }, undefined, () => {}); } catch (e) { /* sin carga de imagenes (pruebas en node): queda el dibujado */ } };
    put('assets/tex/' + cfg.f + '.jpg', true, (t) => { m.map = t; m.bumpMap = null; m.color.set(cfg.color).multiplyScalar(cfg.k || 1); });
    if ((GFX === 'alta' || !isTouch()) && W.quality.normals) put('assets/tex/' + cfg.f + '_n.jpg', false, (t) => { m.normalMap = t; m.normalScale.setScalar(cfg.n); });
  }

  let groundOrderAfterAsphalt = -400;
  function buildGround(c, lv) {
    const texCache = {}, matCache = {};
    const mat = (type) => {
      const st = W.surfaceStyles[type] || W.surfaceStyles.plaza;
      if (!matCache[type]) {
        if (!texCache[st.tex]) texCache[st.tex] = c.track((TEX[st.tex] || TEX.plaza)());
        matCache[type] = c.track(((o) => FXON() ? VS_FX.ground(o, type) : new T.MeshLambertMaterial(o))({ map: texCache[st.tex], bumpMap: texCache[st.tex], bumpScale: type === 'grass' ? 2 : 1, color: ((look(lv).surfaces || {})[type]) || st.color, depthWrite: false }));
        photoGround(c, lv, type, st, matCache[type]);
      }
      return matCache[type];
    };
    // base: asfalto de todas las calles de la ciudad
    const base = new Builder(); base.floor(-FAR - 200, -FAR - 200, FAR + 200, FAR + 200, -DEP, '#ffffff', W.surfaceStyles.base.tile);
    const bm = base.build(mat('base'), { renderOrder: -600 }); c.track(bm.geometry); c.add(bm);

    const surfs = extendedSurfaces(lv), asphaltRects = surfs.filter(s => s.type === 'asphalt' && s.rect).map(s => s.rect);
    let order = -500, i = 0;
    while (i < surfs.length) {
      const type = surfs[i].type, b = new Builder(), st = W.surfaceStyles[type] || W.surfaceStyles.plaza;
      const curbs = [], yT = (type === 'asphalt' || type === 'crosswalk') ? -DEP : 0;
      while (i < surfs.length && surfs[i].type === type) {
        const s = surfs[i++];
        if (s.circle) {
          b.disc(s.circle.x, s.circle.z, s.circle.r, yT, '#ffffff', st.tile, 72);
          if (type === 'grass') curbs.push({ circle: s.circle });
        } else if (s.rect) {
          const r = s.rect;
          if (type === 'crosswalk') {
            const alongX = (r.x2 - r.x1) >= (r.z2 - r.z1);
            const L = alongX ? r.x2 - r.x1 : r.z2 - r.z1, cutRec = (GRD ? GRD.cuts(lv) : []).find(q => q.r === r || (q.r.x1 === r.x1 && q.r.z1 === r.z1 && q.r.x2 === r.x2 && q.r.z2 === r.z2));
            // estaciones a lo largo de la senda: las puntas que dan a la vereda suben a ras (rebaje de cordón)
            const st0 = [[0, cutRec && cutRec.lo ? 0 : -DEP]], cl = GRD ? GRD.CUT : 0;
            if (cutRec && cutRec.lo) st0.push([cl, -DEP]);
            if (cutRec && cutRec.hi) st0.push([L - cl, -DEP]);
            st0.push([L, cutRec && cutRec.hi ? 0 : -DEP]);
            for (let k = 0; k + 1 < st0.length; k++) {
              const [a0, ya] = st0[k], [a1, yb] = st0[k + 1];
              if (alongX) b.quad([r.x1 + a0, ya, r.z1], [r.x1 + a0, ya, r.z2], [r.x1 + a1, yb, r.z2], [r.x1 + a1, yb, r.z1], '#ffffff', [[a0, 0], [a0, 1], [a1, 1], [a1, 0]]);
              else b.quad([r.x1, ya, r.z1 + a0], [r.x1, yb, r.z1 + a1], [r.x2, yb, r.z1 + a1], [r.x2, ya, r.z1 + a0], '#ffffff', [[a0, 0], [a1, 0], [a1, 1], [a0, 1]]);
            }
          } else b.floor(r.x1, r.z1, r.x2, r.z2, yT, '#ffffff', st.tile);
          if (type === 'plaza' || type === 'asphalt') curbs.push({ rect: r, ext: s.ext });
        }
      }
      // cordones: borde de hormigón claro alrededor de plazoletas y del asfalto
      for (const cb of curbs) {
        if (cb.circle) {
          const { x, z, r } = cb.circle, seg = 72;
          for (let k = 0; k < seg; k++) {
            const a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, r0 = r - 0.35;
            b.quad([x + Math.cos(a0) * r0, 0, z + Math.sin(a0) * r0], [x + Math.cos(a1) * r0, 0, z + Math.sin(a1) * r0], [x + Math.cos(a1) * r, 0, z + Math.sin(a1) * r], [x + Math.cos(a0) * r, 0, z + Math.sin(a0) * r], '#e9e3d3');
          }
        } else if (type === 'plaza') {
          const r = cb.rect, cc = '#f2ece0', wv = 0.3;
          strip(b, 'x', r.z1 + wv / 2, r.x1, r.x2, wv, 0, cc); strip(b, 'x', r.z2 - wv / 2, r.x1, r.x2, wv, 0, cc);
          strip(b, 'z', r.x1 + wv / 2, r.z1, r.z2, wv, 0, cc); strip(b, 'z', r.x2 - wv / 2, r.z1, r.z2, wv, 0, cc);
        }   // cordones del asfalto: ver buildMarkings
      }
      const mesh = b.build(mat(type), { renderOrder: order });
      if (mesh) { c.track(mesh.geometry); c.add(mesh); }
      if (type === 'asphalt') groundOrderAfterAsphalt = order + 0.5;
      order += 1;
    }
  }

  // Demarcación: carriles discontinuos, líneas de borde y "BUS" en el carril central.
  function buildGrassTufts(c, lv) {
    const fb = c.b('flat'), rnd = rng(hash((lv.id || '') + ':tufts'));
    for (const sf of lv.surfaces || []) {
      if (sf.type !== 'grass' || !sf.circle) continue;
      const { x, z, r } = sf.circle, n = Math.floor(Math.PI * 2 * r / 1.1);
      for (let i = 0; i < n; i++) {
        const a = i / n * Math.PI * 2, rr = r - 0.7 - rnd() * 0.5;
        fb.addGeo(G.ico0, place(null, x + Math.cos(a) * rr, 0.06, z + Math.sin(a) * rr, 0.5 + rnd() * 0.3, 0.18, 0.5 + rnd() * 0.3, rnd() * 6), pick(rnd, ['#5e8c3a', '#6c9a41', '#557f33', '#7aa84a']));
      }
    }
  }
  W.bikeLanes = { 'buenos-aires': [{ x1: -38.9, x2: -36.7, z1: -110, z2: 110 }] };
  // Cordones: cara vertical de granito (de la calle a la vereda), tapa de 30 cm del lado alto y cuneta oscura del lado bajo.
  // Todo con depthWrite apagado, igual que el piso, y dibujado al final del piso: la tapa tapa el borde de la calle que la vereda esconde.
  function buildCurbs(c, lv) {
    if (!GRD) return;
    const cc = GRD.curbs(lv), cfgc = Object.assign({}, W.curbCfg.default, W.curbCfg[lv.id]), cr = rng(hash((lv.id || '') + ':curb')), wv = cfgc.w, b = new Builder();
    const tone = (hex, k) => new T.Color(hex).multiplyScalar((0.94 + cr() * 0.1) * k);
    for (const p0 of cc.pieces) {
      let p = p0; const L = Math.hypot(p.x2 - p.x1, p.z2 - p.z1); if (L < 0.02) continue;
      if (-(p.z2 - p.z1) * p.nx + (p.x2 - p.x1) * p.nz < 0) p = { x1: p.x2, z1: p.z2, x2: p.x1, z2: p.z1, nx: p.nx, nz: p.nz, circle: p.circle };   // que la cara mire a la calle
      const ux = (p.x2 - p.x1) / L, uz = (p.z2 - p.z1) / L, n = [p.nx, p.nz];
      const mid = Math.hypot((p.x1 + p.x2) / 2, (p.z1 + p.z2) / 2), near = mid < 150, step = p.circle ? L : (near ? 1 : 20);
      const axis = Math.abs(ux) > 0.5 ? 'x' : 'z', edge = axis === 'x' ? p.z1 : p.x1;
      for (let t = 0, k = 0; t < L - 0.02; k++) {
        const e = Math.min(L, t + step), yl = !p.circle && cfgc.yellowAt && cfgc.yellowAt(axis, edge, axis === 'x' ? p.x1 + ux * t : p.z1 + uz * t);
        const col0 = yl ? new T.Color(cfgc.yellow) : tone(cfgc.c[k & 1], 1), j = near || p.circle ? 0.04 : 0;
        const A = [p.x1 + ux * t, p.z1 + uz * t], B = [p.x1 + ux * (e - j), p.z1 + uz * (e - j)];
        // cara (mira a la calle): del fondo de la calle (-DEP) al borde alto (0)
        b.quad([A[0], -DEP, A[1]], [B[0], -DEP, B[1]], [B[0], 0, B[1]], [A[0], 0, A[1]], null, undefined, [col0.clone().multiplyScalar(cfgc.face || 0.62), col0.clone().multiplyScalar(cfgc.face || 0.62), col0.clone().multiplyScalar(0.86), col0.clone().multiplyScalar(0.86)]);
        const A2 = [A[0] - n[0] * wv, A[1] - n[1] * wv], B2 = [B[0] - n[0] * wv, B[1] - n[1] * wv];   // tapa: hacia el lado alto
        b.quad([A2[0], 0, A2[1]], [B2[0], 0, B2[1]], [B[0], 0, B[1]], [A[0], 0, A[1]], col0.getHex());
        // cuneta oscura sobre la calle, al pie
        const gq = (o0, o1, hex) => b.quad([A[0] + n[0] * o0, -DEP, A[1] + n[1] * o0], [B[0] + n[0] * o0, -DEP, B[1] + n[1] * o0], [B[0] + n[0] * o1, -DEP, B[1] + n[1] * o1], [A[0] + n[0] * o1, -DEP, A[1] + n[1] * o1], hex);
        gq(0, 0.12, '#141413'); gq(0.12, 0.5, '#7d7a74');                     // sombra al pie y cuneta de hormigón
        // canto vivo claro en la arista y junta oscura contra la baldosa: se lee el escalón desde lejos
        const cq = (o0, o1, hex) => b.quad([A[0] - n[0] * o1, 0, A[1] - n[1] * o1], [B[0] - n[0] * o1, 0, B[1] - n[1] * o1], [B[0] - n[0] * o0, 0, B[1] - n[1] * o0], [A[0] - n[0] * o0, 0, A[1] - n[1] * o0], hex);
        cq(0, 0.07, '#f2efe6'); cq(wv, wv + 0.05, '#4a4742');
        t = e;
      }
    }
    // flancos de cada rebaje de cordón (triángulo vertical al costado del tramo inclinado)
    for (const w of cc.wedges) {
      const sx = w.alongX ? 0 : w.sn, sz = w.alongX ? w.sn : 0, P = (a, y) => w.alongX ? [a, y, w.side] : [w.side, y, a];
      const a0 = P(w.end, 0), a1 = P(w.end, -DEP), a2 = P(w.end + w.dir * GRD.CUT, -DEP);
      const fx = (a1[1] - a0[1]) * (a2[2] - a0[2]) - (a1[2] - a0[2]) * (a2[1] - a0[1]), fz = (a1[0] - a0[0]) * (a2[1] - a0[1]) - (a1[1] - a0[1]) * (a2[0] - a0[0]);
      if (fx * sx + fz * sz >= 0) b.tri(a0, a1, a2, '#b9b4aa'); else b.tri(a0, a2, a1, '#b9b4aa');
    }
    const mesh = b.build(c.track(new T.MeshLambertMaterial({ vertexColors: true, depthWrite: false })), { renderOrder: -250 });
    if (mesh) { c.track(mesh.geometry); c.add(mesh); }
  }

  const stripL = (b, axis, coord, s0, s1, width, y, color, tile) => strip(b, axis, coord, s0, s1, width, y - DEP, color, tile);   // sobre la calle
  function buildMarkings(c, lv) {
    const surfs = extendedSurfaces(lv), rects = surfs.filter(s => s.type === 'asphalt' && s.rect).map(s => s.rect);
    const b = new Builder(), white = '#f4f0e6', yellow = '#f2c230', fr = rng(17), fade = (cc) => new T.Color(cc).lerp(col('#77716b'), fr() * 0.4);
    // carriles de Metrobus: hormigon claro a cada lado de la parada, con tramos pintados de rojo al llegar
    for (const f of lv.features || []) if (lv.id === 'buenos-aires' && f.type === 'rail' && /(^|-)mb(-|$)|metrobus/i.test(f.id || '') && Math.abs(f.x2 - f.x1) < 0.01) {
      const z0 = Math.min(f.z1, f.z2) - 4, z1 = Math.max(f.z1, f.z2) + 4;
      for (const sd of [-1, 1]) { const xc = f.x1 + sd * 5.1; stripL(b, 'z', xc, z0, z1, 3.6, 0, '#aeaaa2'); stripL(b, 'z', xc, z0, z0 + 8, 3.6, 0, '#a23a33'); stripL(b, 'z', xc, z1 - 8, z1, 3.6, 0, '#a23a33'); }
    }
    // cordones: ver buildCurbs (salen de VS_Ground.curbs, la misma fuente que usa la física)
    for (const r of rects) {
      const others = rects.filter(o => o !== r);
      const alongX = (r.x2 - r.x1) >= (r.z2 - r.z1), axis = alongX ? 'x' : 'z';
      const w0 = alongX ? r.z1 : r.x1, w1 = alongX ? r.z2 : r.x2, a0 = alongX ? r.x1 : r.z1, a1 = alongX ? r.x2 : r.z2;
      const width = w1 - w0, n = Math.max(1, Math.round(width / 3.5)), sp = width / n;
      // líneas de borde continuas
      for (const e of [w0 + 0.75, w1 - 0.75]) lineSegments(axis, e, a0, a1, others).forEach(([s0, s1]) => stripL(b, axis, e, s0, s1, 0.14, 0, white));
      // carriles: trazos de 3 m cada 8 m
      for (let k = 1; k < n; k++) {
        const e = w0 + k * sp;
        for (const [s0, s1] of lineSegments(axis, e, a0, a1, others)) {
          for (let s = s0 + 2; s + 3 < s1 - 1; s += 8) stripL(b, axis, e, s, s + 3, 0.13, 0, fade(k % 5 === 0 ? yellow : white));
        }
      }
    }
    for (const bl of (W.bikeLanes[lv.id] || [])) {                         // bicisenda: verde, bordes amarillos, eje discontinuo
      const others = rects.filter(r => !(bl.x1 >= r.x1 && bl.x2 <= r.x2 && bl.z1 >= r.z1 && bl.z2 <= r.z2) || (r.z2 - r.z1) < (r.x2 - r.x1));
      const cut = others.filter(r => (r.z2 - r.z1) < (r.x2 - r.x1)), xc = (bl.x1 + bl.x2) / 2, w = bl.x2 - bl.x1;
      for (const [s0, s1] of lineSegments('z', xc, bl.z1, bl.z2, cut)) {
        stripL(b, 'z', xc, s0, s1, w, 0, '#3f8a57');
        stripL(b, 'z', bl.x1 + 0.06, s0, s1, 0.12, 0, '#f2c230'); stripL(b, 'z', bl.x2 - 0.06, s0, s1, 0.12, 0, '#f2c230');
        for (let z = s0 + 1; z + 1.5 < s1; z += 4) stripL(b, 'z', xc, z, z + 1.5, 0.08, 0, '#f4f0e6');
      }
    }
    const mesh = b.build(c.track(new T.MeshLambertMaterial({ vertexColors: true, depthWrite: false })), { renderOrder: groundOrderAfterAsphalt });
    if (mesh) { c.track(mesh.geometry); c.add(mesh); }
  }

  // ---------------------------------------------------------------- edificios: manzanas subdivididas en lotes
  const PALETTE = {
    classic: ['#efe4d2', '#e8d5b5', '#f1e0c8', '#dccbb0', '#e9d0b8', '#d8d2c8', '#f0d9c4', '#e6c9a8', '#e2d9cc'],
    theater: ['#ecb9a2', '#f0d08a', '#dba7b9', '#a9c9c1', '#f2c39f', '#c9b3da', '#e8a98f'],
    modern: ['#bcd4e6', '#a9c0cc', '#c9c4b8', '#9fb8c9', '#d6cfc2', '#b4c7c2', '#c2cbd6'],
    roofs: ['#8d857c', '#7d776f', '#958b80', '#6f6a64'],
    mansard: ['#5d6670', '#59636b', '#6e9c8e', '#7b8085', '#4f5860'],
    awnings: ['#b8312f', '#2f6b4f', '#1f4e79', '#d98b2b', '#6b2d5c', '#3a3a3a', '#c9a227'],
  };
  const FRONT_N = { W: [-1, 0], E: [1, 0], S: [0, -1], N: [0, 1] };
  function lotFrame(lot) {
    const n = FRONT_N[lot.front];
    let x, z, L;
    if (lot.front === 'W') { x = lot.x1; z = (lot.z1 + lot.z2) / 2; L = lot.z2 - lot.z1; }
    else if (lot.front === 'E') { x = lot.x2; z = (lot.z1 + lot.z2) / 2; L = lot.z2 - lot.z1; }
    else if (lot.front === 'S') { x = (lot.x1 + lot.x2) / 2; z = lot.z1; L = lot.x2 - lot.x1; }
    else { x = (lot.x1 + lot.x2) / 2; z = lot.z2; L = lot.x2 - lot.x1; }
    return { F: frameAt(x, z, Math.atan2(n[0], n[1])), L, n, x, z };
  }
  // 4 paredes de un rect (normales hacia afuera)
  function rectWalls(b, r, y0, y1, color, tw = 1, th = 1) {
    b.wall(r.x2, r.z1, r.x1, r.z1, y0, y1, color, tw, th);
    b.wall(r.x1, r.z2, r.x2, r.z2, y0, y1, color, tw, th);
    b.wall(r.x2, r.z2, r.x2, r.z1, y0, y1, color, tw, th);
    b.wall(r.x1, r.z1, r.x1, r.z2, y0, y1, color, tw, th);
  }
  // techo a la Mansard: anillo inclinado + tapa
  function mansard(b, r, y0, y1, inset, color, topColor) {
    const cx = (r.x1 + r.x2) / 2, cz = (r.z1 + r.z2) / 2;
    const ins = (x, z) => [x + Math.sign(cx - x) * inset, y1, z + Math.sign(cz - z) * inset];
    const edges = [[r.x2, r.z1, r.x1, r.z1], [r.x1, r.z2, r.x2, r.z2], [r.x2, r.z2, r.x2, r.z1], [r.x1, r.z1, r.x1, r.z2]];
    for (const [ax, az, bx, bz] of edges) b.quad([ax, y0, az], [bx, y0, bz], ins(bx, bz), ins(ax, az), color);
    b.floor(r.x1 + inset, r.z1 + inset, r.x2 - inset, r.z2 - inset, y1, topColor || color);
  }
  // quad en coordenadas locales del marco F (x a lo largo de la fachada, y arriba, z hacia la calle)
  const _v = new T.Vector3();
  function fquad(b, F, x0, y0, x1, y1, z, color, uvs) {
    const p = (x, y) => { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; };
    b.quad(p(x0, y0), p(x1, y0), p(x1, y1), p(x0, y1), color, uvs);
  }
  const insidePlay = (lv, x, z) => (lv.playArea || []).some(r => x >= r.x1 && x <= r.x2 && z >= r.z1 && z <= r.z2);

  function splitLength(rnd, a0, a1, minW, maxW) {
    const out = []; let a = a0;
    while (a1 - a > 0.01) {
      let w = lerp(minW, maxW, rnd()); w = Math.round(w / 3.6) * 3.6 || 3.6;
      if (a1 - (a + w) < minW * 0.6) w = a1 - a;
      out.push([a, a + w]); a += w;
    }
    return out;
  }
  function floorsHeight(h, floorH, rnd, lo = 0.62, hi = 1.18) {
    const f = Math.max(3, Math.round(h * lerp(lo, hi, rnd()) / floorH));
    return f * floorH + 1.0;
  }

  function buildBlocks(c, lv) {
    (lv.blocks || []).forEach((bl, bi) => {
      const rnd = rng(hash((lv.id || '') + ':b' + bi)), style = bl.style || 'classic';
      const D = Math.min(15, (bl.x2 - bl.x1) / 2 - 1, (bl.z2 - bl.z1) / 2 - 1);
      const lots = [];
      const mk = (x1, z1, x2, z2, front, corner) => lots.push({ x1, z1, x2, z2, front, corner, style, block: bl, rnd: rng(hash(`${bi}:${x1}:${z1}:${front}`)) });
      const zs = splitLength(rnd, bl.z1, bl.z2, 8, 15), xs = splitLength(rnd, bl.x1 + D, bl.x2 - D, 8, 15);
      zs.forEach(([a, b2], k) => { mk(bl.x1, a, bl.x1 + D, b2, 'W', k === 0 || k === zs.length - 1); mk(bl.x2 - D, a, bl.x2, b2, 'E', k === 0 || k === zs.length - 1); });
      xs.forEach(([a, b2]) => { mk(a, bl.z1, b2, bl.z1 + D, 'S', false); mk(a, bl.z2 - D, b2, bl.z2, 'N', false); });
      for (const lot of lots) {
        const fr = lotFrame(lot);
        lot.onPlay = insidePlay(lv, fr.x + fr.n[0] * 4, fr.z + fr.n[1] * 4);
        // la fachada principal (sobre la avenida o Corrientes) es la más alta
        lot.h = floorsHeight(bl.h, style === 'modern' ? 3.6 : 3.4, lot.rnd, lot.onPlay ? 0.75 : 0.55, lot.onPlay ? 1.2 : 0.95);
        { const mf = (look(lv).maxFloors || {})[style]; if (mf) lot.h = Math.min(lot.h, mf * (style === 'modern' ? 3.6 : 3.4) + 1); }
        (W.facades[style] || W.facades.classic)(c, lot, fr);
      }
      // corazón de manzana (no se ve casi nunca, tapa los huecos desde arriba)
      const core = { x1: bl.x1 + D - 0.2, z1: bl.z1 + D - 0.2, x2: bl.x2 - D + 0.2, z2: bl.z2 - D + 0.2 };
      if (core.x2 > core.x1 && core.z2 > core.z1) {
        const hC = bl.h * 0.55, sb = c.b('solid');
        rectWalls(sb, core, 0, hC, '#b9ab9a'); sb.floor(core.x1, core.z1, core.x2, core.z2, hC, '#857d74');
      }
    });
  }

  // Toldo de lona a rayas: caída curva con sombreado hacia el borde, faldón festoneado con ribete, cajón contra la pared, barra de frente y brazos.
  function awning(c, F, w, colr, y = 3.42, out = 1.35) {
    const sb = c.b('solid'), mb = c.b('metal'), N = 6, DL = detailLevel(c), P = (k) => { const a = k / N * Math.PI / 2; return [y - (1 - Math.cos(a)) * 0.5, 0.06 + Math.sin(a) * out]; };
    const c1 = new T.Color(col(colr)), c2 = c1.clone().lerp(col('#f4f1ea'), 0.82), dk = c1.clone().multiplyScalar(0.62), m = Math.max(4, Math.round(w / 0.55)), sw = w / m;
    const sh = [c1, c2].map(q => { const o = []; for (let k = 0; k <= N; k++) o.push(q.clone().multiplyScalar(1.04 - 0.24 * k / N)); return o; });
    const e = P(N), q = (x, yy, dz = 0.004) => lp(F, x, yy, e[1] + dz);
    for (let j = 0; j < m; j++) {
      const x0 = -w / 2 + j * sw, x1 = x0 + sw, S = sh[j % 2];
      for (let k = 0; k < N; k++) { const a = P(k), b = P(k + 1); sb.quad(lp(F, x0, b[0], b[1]), lp(F, x1, b[0], b[1]), lp(F, x1, a[0], a[1]), lp(F, x0, a[0], a[1]), S[k]); }
      const xm = (x0 + x1) / 2, cc = S[N];
      sb.quad(q(x0, e[0] - 0.16), q(x1, e[0] - 0.16), q(x1, e[0]), q(x0, e[0]), cc); sb.tri(q(x0, e[0] - 0.16), q(xm, e[0] - 0.27), q(x1, e[0] - 0.16), cc);
      if (DL > 0) sb.tri(q(x0 + sw * 0.16, e[0] - 0.175, 0.007), q(xm, e[0] - 0.235, 0.007), q(x1 - sw * 0.16, e[0] - 0.175, 0.007), j % 2 ? c1 : c2);   // festón con el color cruzado
    }
    sb.quad(q(-w / 2, e[0] - 0.165, 0.007), q(w / 2, e[0] - 0.165, 0.007), q(w / 2, e[0] - 0.135, 0.007), q(-w / 2, e[0] - 0.135, 0.007), dk);                    // ribete del faldón
    sb.quad(q(-w / 2, e[0] - 0.022, 0.007), q(w / 2, e[0] - 0.022, 0.007), q(w / 2, e[0] + 0.004, 0.007), q(-w / 2, e[0] + 0.004, 0.007), dk);
    for (const sx of [-1, 1]) rod(mb, F, [sx * w * 0.47, y - 0.55, 0.05], [sx * w * 0.47, e[0], e[1]], 0.02, '#8d9599', G.cyl6);
    if (DL > 0) box(sb, F, 0, y + 0.05, 0.1, w + 0.08, 0.12, 0.16, dk);                                                                              // cajón
    if (DL > 1) {                                                                                         // laterales de lona, barra de frente y brazo del medio
      for (const sx of [-1, 1]) for (let k = 0; k < N; k++) { const a = P(k), b = P(k + 1), x = sx * w / 2; sb.tri(lp(F, x, a[0], a[1]), lp(F, x, b[0], b[1]), lp(F, x, y + 0.02, 0.06), dk); }
      rod(mb, F, [-w / 2, e[0] - 0.01, e[1] - 0.02], [w / 2, e[0] - 0.01, e[1] - 0.02], 0.018, '#aab1b5', G.cyl6);
      if (w > 5) rod(mb, F, [0, y - 0.55, 0.05], [0, e[0], e[1]], 0.018, '#8d9599', G.cyl6);
    }
  }
  const flatQ = (b, F, x0, y0, x1, y1, z, hex) => b.quad(lp(F, x0, y0, z), lp(F, x1, y0, z), lp(F, x1, y1, z), lp(F, x0, y1, z), hex);
  // Marquesina: caja saliente con cornisa, zócalo iluminado, laterales, tensores y faroles. Devuelve la z del frente para el cartel.
  function marquee(c, F, w, o) {
    const sb = c.b('solid'), gb = c.b('glow'), mb = c.b('metal'), y = o.y || 3.92, h = o.h || 0.86, d = o.d || 0.46, body = o.body || '#17191b', trim = o.trim || '#c9a25a', zf = 0.1 + d, D = detailLevel(c);
    box(sb, F, 0, y, 0.1 + d / 2, w, h, d, body);
    box(sb, F, 0, y + h / 2 + 0.05, 0.12 + d / 2, w + 0.2, 0.1, d + 0.12, trim); box(sb, F, 0, y - h / 2 - 0.03, 0.11 + d / 2, w + 0.1, 0.06, d + 0.06, trim);   // cornisa y zócalo
    box(gb, F, 0, y - h / 2 - 0.07, 0.1 + d * 0.62, w - 0.3, 0.03, 0.12, o.light || '#ffe7b8');                                                             // tira de luz hacia la vereda
    for (const sx of [-1, 1]) { box(sb, F, sx * (w / 2 + 0.02), y, 0.11 + d / 2, 0.06, h + 0.04, d + 0.04, trim); if (D > 0) rod(mb, F, [sx * w * 0.38, y + h / 2 + 0.7, 0.06], [sx * w * 0.38, y + h / 2 + 0.08, zf - 0.06], 0.016, '#2b2e30', G.cyl6); }
    if (o.bulbs && D > 0) { const n = Math.max(6, Math.round(w / (D > 1 ? 0.28 : 0.6))); for (let i = 0; i <= n; i++) for (const yy of [y + h / 2 - 0.06, y - h / 2 + 0.06]) { const bx = -w / 2 + 0.1 + (w - 0.2) * i / n; flatQ(gb, F, bx - 0.025, yy - 0.025, bx + 0.025, yy + 0.025, zf + 0.012, '#ffd98a'); } }
    if (o.spots && D > 1) for (let k = -1; k <= 1; k++) { rod(mb, F, [k * w * 0.3, y + h / 2 + 0.1, zf - 0.05], [k * w * 0.3, y + h / 2 + 0.26, zf + 0.3], 0.014, '#1b1d1f', G.cyl6); cyl(mb, F, k * w * 0.3, y + h / 2 + 0.24, zf + 0.34, 0.06, 0.12, '#1b1d1f', G.cyl6); box(gb, F, k * w * 0.3, y + h / 2 + 0.17, zf + 0.34, 0.08, 0.02, 0.08, '#fff0cf'); }
    if (o.check) { const n = Math.max(6, Math.round(w / 0.2)); for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) flatQ(sb, F, -w / 2 + w * i / n, y - h / 2 + j * 0.1, -w / 2 + w * (i + 1) / n, y - h / 2 + (j + 1) * 0.1, zf + 0.008, (i + j) & 1 ? '#f4f1ea' : '#111111'); }
    return zf;
  }
  // Cartel sobre la marquesina: cuadro de proporción fija (NAME_AR) con chapa de respaldo y filete luminoso alrededor.
  function nameQuad(c, b, F, mw, yc, zm, uv, o) {
    const w = Math.min(2.6, mw - 0.36), h = w / NAME_AR, x = w / 2, y0 = yc - h / 2, y1 = yc + h / 2, z = zm + 0.014;
    fquad(b, F, -x, y0, x, y1, z, '#fff', uv);
    if (detailLevel(c) < 1) return;
    const gb = c.b('glow'), t = 0.024, lt = (o && o.light) || '#ffe7b8';
    flatQ(gb, F, -x - t, y1, x + t, y1 + t, z, lt); flatQ(gb, F, -x - t, y0 - t, x + t, y0, z, lt); flatQ(gb, F, -x - t, y0, -x, y1, z, lt); flatQ(gb, F, x, y0, x + t, y1, z, lt);
    box(c.b('solid'), F, 0, yc, zm + 0.004, w + 0.14, h + 0.14, 0.012, (o && o.trim) || '#c9a25a');
  }
  const MARQ = { cafe: { body: '#4a2c1d', trim: '#d8b071', spots: 1 }, farmacia: { body: '#0f5c3c', trim: '#e9f3ec', light: '#d8ffe6', spots: 1 }, libreria: { body: '#22324f', trim: '#caa765', spots: 1 }, pizzeria: { body: '#22352a', trim: '#e6c46a', bulbs: 1 }, kiosco: { body: '#8a1f2b', trim: '#f0c64a', bulbs: 1 }, skate: { body: '#0d0d0d', trim: '#f4f1ea', check: 1, h: 1.06, y: 3.86 }, vans: { body: '#0d0d0d', trim: '#D3202F', check: 1, h: 1.06, y: 3.86 } };
  // vidriera: en calidad alta se ve el interior con profundidad; en celular, un panel luminoso liso
  W.shopGlass = function (c, F, x0, y0, x1, y1, z, color) {
    const b = c.b('interior'), n = Math.max(1, Math.round((x1 - x0) / 2.6)), o = Math.floor(Math.abs(F.elements[12] * 3 + F.elements[14] * 5)); b.phase = LIGHT.steady;
    fquad(b, F, x0, y0, x1, y1, z, color, [[o, 0.001], [o + n, 0.001], [o + n, 0.999], [o, 0.999]]);
  };
  // ventana con interior (piso alto); en celular, vidrio oscuro liso
  W.windowGlass = function (c, F, x0, y0, x1, y1, z) {
    const b = c.b('winglass'), p = lp(F, (x0 + x1) / 2, y0, z), o = Math.floor(Math.abs(p[0] * 3.1 + p[2] * 5.3) * 2), k = Math.floor(y0 * 1.7);
    fquad(b, F, x0, y0, x1, y1, z, '#2a3f52', [[o + 0.24, k + 0.1], [o + 0.76, k + 0.1], [o + 0.76, k + 0.9], [o + 0.24, k + 0.9]]);
  };
  function shopfront(c, lot, fr, base, rnd) {
    const sb = c.b('solid'), F = fr.F, L = fr.L;
    let kind = rnd(); const sg = c.b('signs'), half = L >= 9 ? 1 : 0.5, u0 = rnd() < 0.5 ? 0 : 1 - half;
    box(sb, F, 0, 1.6, 0.04, L - 0.7, 3.1, 0.08, '#1d2328');                                        // marco
    if ((lot.front === 'W' || lot.front === 'E') && lot.onPlay && avenueShop(c, lot, fr, base, rnd)) kind = 2;
    if (kind < 0.3) { fquad(sg, F, -(L - 0.9) / 2, 0.12, (L - 0.9) / 2, 3.08, 0.09, '#fff', signUV(10, u0, u0 + half, 2)); const mw = Math.min(L - 0.5, L * 0.6 + 1.2), zm = marquee(c, F, mw, MARQ.skate); nameQuad(c, sg, F, mw, 3.97, zm, signUV(14, 0, 0.25), MARQ.skate); }
    else if (kind < 0.6) { fquad(sg, F, -(L - 0.9) / 2, 0.12, (L - 0.9) / 2, 3.08, 0.09, '#fff', signUV(12, u0, u0 + half, 2)); const q = 1 + Math.floor(rnd() * 3), mq = [MARQ.cafe, MARQ.cafe, MARQ.farmacia, MARQ.pizzeria][q], mw = Math.min(L - 0.5, L * 0.56 + 1.2), zm = marquee(c, F, mw, mq); nameQuad(c, sg, F, mw, 3.92, zm, signUV(14, q * 0.25, q * 0.25 + 0.25), mq); }
    else if (kind < 0.85) W.shopGlass(c, F, -(L - 0.9) / 2, 0.1, (L - 0.9) / 2, 3.1, 0.14, pick(rnd, ['#e9b56a', '#f2cf8c', '#d99a55', '#f6e2b8', '#c9dbe6']));
    else if (kind < 1) box(sb, F, 0, 1.6, 0.06, L - 0.9, 3.0, 0.14, '#2a333a');
    if (lot.h > 9) for (let x = -L / 2 + 1.8; x < L / 2 - 1; x += 3.6) if (rnd() < 0.22) {           // aire acondicionado bajo una ventana
      const f = 1 + Math.floor(rnd() * Math.max(1, (lot.h - 8) / 3.4)), y = 4.4 + (f - 1) * 3.4 + 0.75;
      box(sb, F, x + 0.6, y, 0.28, 0.82, 0.55, 0.5, '#d8d8d4'); box(sb, F, x + 0.6, y, 0.54, 0.6, 0.4, 0.02, '#8d918f');
    }
    if (!lot.vansStore) for (let x = -L / 2 + 0.45; x <= L / 2 - 0.4; x += 3.6) box(sb, F, x, 2.0, 0.12, 0.35, 4.0, 0.26, base); // pilares
    if (!lot.vansStore && kind < 1 && detailLevel(c) > 1 && L > 4) {                                      // marco de vidriera, zócalo, puerta con manija
      const fr2 = '#15191c', dx = L * 0.28 * (rnd() < 0.5 ? -1 : 1);
      box(sb, F, 0, 0.2, 0.13, L - 0.7, 0.4, 0.06, '#2a3238');                                                // zócalo
      box(sb, F, dx, 1.12, 0.14, 1.04, 2.16, 0.05, fr2); box(sb, F, dx, 1.12, 0.17, 0.9, 2.04, 0.03, '#34424c');       // marco y hoja de la puerta
      box(c.b('metal'), F, dx + 0.34, 1.05, 0.2, 0.04, 0.34, 0.04, '#c4cacd');                                  // manija
    }
    if (kind < 1 && rnd() < 0.65) awning(c, F, L * 0.88, pick(rnd, PALETTE.awnings)); // toldo
  }

  // ---------------------------------------------------------------- locales de la 9 de Julio (vidrieras en 3D)
  W.shopsCfg = { 'buenos-aires': { flagship: { x: -48, z: -14 }, cycle: ['vans', 'cafe', 'skate', 'farmacia', 'vans', 'libreria', 'kiosco', 'skate'] } };
  let shopCount = 0, shoeSpots = [], shoeLOD = [], shoeLODt = 0;
  // LOD: sólo se dibujan las zapatillas de vidriera a menos de 26 m, 24 por modelo de la cámara (se recalcula 4 veces por segundo).
  function stepShoes(dt) {
    if (!shoeLOD.length || (shoeLODt -= dt) > 0) return;
    shoeLODt = 0.25;
    const cp = camera.position, hn = heroSpots.map(M => ({ M, d: _v.setFromMatrixPosition(M).distanceToSquared(cp) })).filter(o => o.d < 24 * 24).sort((a, b) => a.d - b.d).slice(0, 3);
    for (const k in heroMeshes) { const m = heroMeshes[k]; for (const q of m.hi || [m]) { hn.forEach((o, i) => q.setMatrixAt(i, o.M)); q.count = hn.length; q.instanceMatrix.needsUpdate = true; } }
    for (const L of shoeLOD) {
      const near = [];
      for (const sp of L.spots) { sp.d = sp.p.distanceToSquared(cp); if (sp.d < 26 * 26) near.push(sp); }
      near.sort((a, b) => a.d - b.d);
      // las más cercanas (a menos de 9 m) usan el modelo aprobado; el resto, la malla liviana
      let k0 = 0;
      if (L.hi) {
        while (k0 < near.length && k0 < (isTouch() ? 2 : 4) && near[k0].d < 81) k0++;
        for (const m of L.hi) { for (let i = 0; i < k0; i++) m.setMatrixAt(i, near[i].M); m.count = k0; m.instanceMatrix.needsUpdate = true; }
        near.splice(0, k0);
      }
      const n = Math.min(near.length, 24);
      for (let i = 0; i < n; i++) L.im.setMatrixAt(i, near[i].M);
      L.im.count = n; L.im.instanceMatrix.needsUpdate = true;
    }
  }
  const SHOE_MODELS = ['old-skool', 'sk8-hi', 'slip-on-checker', 'knu-skool'];
  function vinUV(kind, i = 0) {
    const r = (x0, y0, x1, y1) => [[x0 / 1024, 1 - y1 / 512], [x1 / 1024, 1 - y1 / 512], [x1 / 1024, 1 - y0 / 512], [x0 / 1024, 1 - y0 / 512]];
    if (kind === 'logo') return r(0, 0, 512, 226); if (kind === 'hours') return r(512, 0, 1024, 226);
    if (kind === 'otw') return r(512, 226, 1024, 256);
    if (kind === 'streak') return r(0, 256, 256, 512); return r(261 + i * 256, 301, 507 + i * 256, 467);
  }
  function vinylAtlas() {
    return canvasTex(1024, 512, (g) => {
      g.clearRect(0, 0, 1024, 512);
      drawVansLogo(g, 6, 2, 500);
      g.fillStyle = 'rgba(255,255,255,.92)'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = 'bold 52px Arial, sans-serif';
      g.fillText('LUN A SÁB  10 A 20 H', 768, 70, 480); g.fillText('DOM  12 A 19 H', 768, 140, 480); g.font = 'bold 34px Arial, sans-serif'; g.fillText(SITE, 768, 192, 480);
      g.font = `28px ${FONT}`; g.fillText('O F F   T H E   W A L L', 768, 242, 500);
      const gr = g.createLinearGradient(0, 256, 256, 512); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.35, 'rgba(255,255,255,.22)'); gr.addColorStop(0.42, 'rgba(255,255,255,.05)'); gr.addColorStop(0.6, 'rgba(255,255,255,.16)'); gr.addColorStop(0.66, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 256, 256, 256);
      ['skate', 'libreria', 'kiosco'].forEach((id, i) => shopSign(g, 260 + i * 256, 300, 248, 168, SHOP_SIGNS[id][0], SHOP_SIGNS[id][1]));
    }, { text: true });
  }
  // Vidriera completa (frente sobre la avenida): fondo iluminado, estantes y plintos con zapatillas 3D (instanciadas),
  // torsos con remeras, pared de tablas, vinilos con el logo, horarios, reflejo del vidrio y toldo con logo.
  function avenueShop(c, lot, fr, base, rnd) {
    const cfg = W.shopsCfg[c.level.id]; if (!cfg) return false;
    const F = fr.F, L = fr.L, sb = c.b('solid'), gb = c.b('glow'), sg = c.b('signs'), vb = c.b('vinyl'), pb = c.b('promo');
    const flagship = cfg.flagship && Math.hypot(fr.x - cfg.flagship.x, fr.z - cfg.flagship.z) < L / 2 + 1;
    const type = flagship ? 'flagship' : cfg.cycle[(shopCount++) % cfg.cycle.length];
    if ((type === 'vans' || type === 'flagship') && L >= 6) { vansStore(c, lot, fr, rnd, type === 'flagship'); return true; }
    const Wd = L - 0.9, x0 = -Wd / 2, x1 = Wd / 2, vans = type === 'vans' || type === 'skate' || type === 'flagship';
    // fondo
    if (vans) fquad(sg, F, x0, 0.15, x1, 3.1, 0.085, '#fff', signUV(10, 0, Math.min(1, Wd / 10), 2));
    else if (type === 'cafe') fquad(sg, F, x0, 0.15, x1, 3.1, 0.085, '#fff', signUV(12, 0, Math.min(1, Wd / 10), 2));
    else box(gb, F, 0, 1.62, 0.07, Wd, 2.95, 0.03, type === 'farmacia' ? '#bfdccd' : type === 'kiosco' ? '#f6e2b8' : '#f2d8a8');
    box(gb, F, 0, 3.02, 0.25, Wd - 0.2, 0.05, 0.12, '#fff6de');                              // tira de luz
    if (vans) {
      const n = Math.max(2, Math.floor(Wd / 1.7));
      for (let i = 0; i < n; i++) {                                                         // plintos con una zapatilla cada uno
        const x = x0 + (i + 0.5) * Wd / n, hP = 0.35 + (i % 2) * 0.3;
        box(sb, F, x, hP / 2 + 0.15, 0.3, 0.55, hP, 0.36, '#f2f0ea');
        shoeSpots.push({ model: SHOE_MODELS[(i + shopCount) % 4], M: place(F, x, hP + 0.15, 0.3, 1.5, 1.5, 1.5, (i % 2 ? 1 : -1) * Math.PI / 2 + (rnd() - 0.5) * 0.4) });
      }
      for (const y of [1.45, 2.15]) {                                                       // estantes de vidrio con zapatillas
        box(sb, F, 0, y, 0.27, Wd - 0.4, 0.03, 0.32, '#cfe3ea');
        for (let x = x0 + 0.6; x < x1 - 0.3; x += 0.95) shoeSpots.push({ model: SHOE_MODELS[Math.floor(rnd() * 4)], M: place(F, x, y + 0.016, 0.27, 1.4, 1.4, 1.4, Math.PI / 2 + (rnd() - 0.5) * 0.3) });
      }
      // torsos con remeras / buzos Vans
      for (const tx of [x0 + 1.55, x1 - 1.95]) {
        const tee = rnd() < 0.5 ? '#111111' : '#f4f1ea';
        rod(c.b('metal'), F, [tx, 0.15, 0.32], [tx, 1.0, 0.32], 0.02, '#8d9396');
        box(sb, F, tx, 1.25, 0.32, 0.42, 0.52, 0.22, tee); box(sb, F, tx, 1.53, 0.32, 0.5, 0.08, 0.22, tee);
        sb.addGeo(G.sphere, place(F, tx, 1.6, 0.32, 0.14, 0.12, 0.14), '#e9e4da');
        fquad(tee === '#111111' ? vb : sg, F, tx - 0.14, 1.27, tx + 0.14, 1.4, 0.435, '#fff', tee === '#111111' ? vinUV('logo') : signUV(8, 0, LOGO_U));
      }
      if (type !== 'vans') for (let k = 0; k < 5; k++) {                                   // pared de tablas
        const dx = x1 - 1.4 - k * 0.27, col1 = ['#D3202F', '#111', '#f4f1ea', '#1f3b73', '#f2c230'][k];
        box(sb, F, dx, 2.55, 0.15, 0.21, 0.82, 0.03, col1); box(sb, F, dx, 2.55, 0.17, 0.21, 0.12, 0.01, (k % 2) ? '#f4f1ea' : '#111');
      }
      fquad(vb, F, -1.1, 2.35, 1.1, 2.82, 0.5, '#fff', vinUV('logo'));                      // vinilo con el logo
      shopDetails(c, F, x0, x1, type, rnd);
      for (const sx of [x0 - 0.06, x1 + 0.06]) box(sb, F, sx, 1.62, 0.3, 0.12, 3.0, 0.42, '#24282b');                   // jambas
      box(sb, F, 0, 3.16, 0.3, x1 - x0 + 0.24, 0.1, 0.42, '#24282b');
      { const bx = x1 + 0.1; rod(c.b('metal'), F, [bx, 3.75, 0.1], [bx, 3.75, 0.95], 0.025, '#2b2e30'); box(sb, F, bx, 3.32, 0.62, 0.06, 0.62, 0.62, '#0d0d0d');
        const Fb = new T.Matrix4().multiplyMatrices(F, frameAt(bx, 0.62, Math.PI / 2));
        fquad(sg, Fb, -0.28, 3.06, 0.28, 3.06 + 0.56 * LOGO_AR, 0.035, '#fff', signUV(8, 0, LOGO_U)); fquad(sg, new T.Matrix4().multiplyMatrices(Fb, new T.Matrix4().makeRotationY(Math.PI)), -0.28, 3.06, 0.28, 3.06 + 0.56 * LOGO_AR, 0.035, '#fff', signUV(8, 0, LOGO_U)); }
      fquad(vb, F, x1 - 1.3, 0.35, x1 - 0.2, 0.83, 0.5, '#fff', vinUV('hours'));
      // toldo negro con faldón impreso
      awning(c, F, L * 0.88, '#111111', 3.42, 0.9);
      fquad(sg, F, -L * 0.44, 2.78, L * 0.44, 2.92, 0.975, '#fff', signUV(15));
      if (type === 'vans' || type === 'flagship') { box(sb, F, 0, 3.92, 0.22, Math.min(L - 0.4, 7.4), 0.72, 0.1, '#0d0d0d'); fquad(pb, F, -Math.min(L - 0.6, 7.2) / 2, 3.6, Math.min(L - 0.6, 7.2) / 2, 4.25, 0.28, '#fff', promoUV('store')); }
      else { const mw = Math.min(L - 0.4, 4.6), zm = marquee(c, F, mw, MARQ.skate); nameQuad(c, vb, F, mw, 3.97, zm, vinUV('name', 0), MARQ.skate); }
      if (type === 'flagship') {                                                            // flagship: pilares de damero y logo gigante
        for (const sx of [-1, 1]) for (let j = 0; j < 8; j++) box(sb, F, sx * (L / 2 - 0.25), 0.28 + j * 0.52, 0.3, 0.45, 0.52, 0.12, j % 2 ? '#111' : '#f4f1ea');
        { const lw = Math.min(L - 1.2, 4.4), lh = lw * LOGO_AR; box(sb, F, 0, 4.95 + lh / 2, 0.25, lw + 0.5, lh + 0.4, 0.12, '#0d0d0d'); fquad(vb, F, -lw / 2, 4.95, lw / 2, 4.95 + lh, 0.32, '#fff', vinUV('logo')); }
        { const p = lp(F, 0, 6.6, 0.6); c.halo(p[0], p[1], p[2], '#ffffff'); }
      }
    } else {
      if (type === 'libreria' || type === 'kiosco') for (const y of [0.9, 1.6, 2.3]) {      // estantes con libros / golosinas
        box(sb, F, 0, y, 0.22, Wd - 0.3, 0.03, 0.26, '#8a5a3a');
        for (let x = x0 + 0.25; x < x1 - 0.2; x += 0.09 + rnd() * 0.05) box(sb, F, x, y + 0.13, 0.22, 0.06, 0.2 + rnd() * 0.08, 0.18, pick(rnd, ['#c0392b', '#2471a3', '#d4ac0d', '#1e8449', '#ecf0f1', '#6c3483', '#e67e22']));
      }
      if (type === 'farmacia') {                                                            // góndolas blancas con cajas y frascos, mostrador con cruz
        for (const y of [0.75, 1.3, 1.85, 2.4]) {
          box(sb, F, 0, y, 0.22, Wd - 0.3, 0.03, 0.26, '#f7f9f8');
          for (let x = x0 + 0.28; x < x1 - 0.22; x += 0.15 + rnd() * 0.07) { const hh = 0.12 + rnd() * 0.14; box(sb, F, x, y + 0.015 + hh / 2, 0.22, 0.1 + rnd() * 0.03, hh, 0.16, pick(rnd, ['#ffffff', '#2e9e62', '#1e6fb8', '#e3efe9', '#d94a4a', '#f2c230', '#7fc8a9', '#ffffff'])); }
        }
        box(sb, F, x0 + 1.0, 0.55, 0.36, 1.5, 0.9, 0.2, '#f4f6f5'); box(sb, F, x0 + 1.0, 1.02, 0.36, 1.56, 0.04, 0.24, '#2e9e62');
        box(sb, F, x0 + 1.0, 0.58, 0.465, 0.34, 0.11, 0.005, '#2e9e62'); box(sb, F, x0 + 1.0, 0.58, 0.465, 0.11, 0.34, 0.005, '#2e9e62');
      }
      if (type === 'farmacia') { const gb2 = c.b('glow'); box(gb2, F, x1 - 0.3, 4.75, 0.35, 0.6, 0.2, 0.06, '#2ecc71'); box(gb2, F, x1 - 0.3, 4.75, 0.35, 0.2, 0.6, 0.06, '#2ecc71'); }
      const nm = { cafe: [14, 1], farmacia: [14, 2], libreria: ['v', 1], kiosco: ['v', 2] }[type];
      const mq = MARQ[type] || MARQ.cafe, mw = Math.min(L - 0.4, 4.8), zm = nm ? marquee(c, F, mw, mq) : 0.2;
      if (nm) nameQuad(c, nm[0] === 'v' ? vb : sg, F, mw, 3.92, zm, nm[0] === 'v' ? vinUV('name', nm[1]) : signUV(14, nm[1] * 0.25, nm[1] * 0.25 + 0.25), mq);
      awning(c, F, L * 0.88, pick(rnd, PALETTE.awnings), 3.42, 0.9);
    }
    for (let x = x0; x <= x1 + 0.01; x += Wd / Math.max(1, Math.round(Wd / 2.2))) bevelBox(sb, F, x, 1.62, 0.5, 0.08, 2.95, 0.09, 0.02, '#1b1f22');   // carpintería
    box(sb, F, 0, 0.12, 0.5, Wd + 0.1, 0.12, 0.1, '#1b1f22'); box(sb, F, 0, 3.12, 0.5, Wd + 0.1, 0.08, 0.1, '#1b1f22');
    fquad(vb, F, x0, 0.18, x1, 3.08, 0.53, '#fff', vinUV('streak'));                       // reflejo del vidrio
    return true;
  }
  // Detalle extra de las vidrieras Vans / skate: pared del fondo con afiches y tablas, pilas de cajas,
  // gorras, mochilas y medias, etiquetas de precio, mostrador, puerta con manija y cartel ABIERTO, vinilos.
  function shopDetails(c, F, x0, x1, type, rnd) {
    const sb = c.b('solid'), mb = c.b('metal'), sh = c.b('shows'), pb = c.b('promo'), gb = c.b('glow');
    // fondo: dos afiches de producto y tablas colgadas
    fquad(pb, F, x0 + 0.9, 2.3, x0 + 1.6, 3.0, 0.095, '#fff', promoUV('poster', Math.floor(rnd() * 4)));
    fquad(pb, F, x1 - 2.4, 2.3, x1 - 1.7, 3.0, 0.095, '#fff', promoUV('poster', Math.floor(rnd() * 4)));
    for (let k = 0; k < 4; k++) { const dx = (k - 1.5) * 0.3; box(sb, F, dx, 2.62, 0.11, 0.22, 0.78, 0.025, ['#111', '#D3202F', '#f4f1ea', '#2b3a55'][k]); box(sb, F, dx, 2.4, 0.125, 0.22, 0.14, 0.01, k % 2 ? '#111' : '#f4f1ea'); }
    // pilas de cajas de zapatillas (negras con banda blanca y tapa roja)
    for (const bx of (x1 - x0 >= 7.5 ? [x0 + 2.75] : [])) for (let r = 0; r < 4; r++) for (let k = 0; k <= 3 - r; k++) {
      const x = bx + (k - (3 - r) / 2) * 0.36, y = 0.21 + r * 0.13;
      box(sb, F, x, y, 0.36, 0.34, 0.12, 0.22, '#141414'); box(sb, F, x, y + 0.05, 0.36, 0.345, 0.02, 0.225, '#D3202F'); box(sb, F, x, y - 0.01, 0.472, 0.2, 0.03, 0.005, '#f4f1ea');
    }
    // estante bajo: gorras, mochilas y medias
    box(sb, F, 0, 0.98, 0.27, x1 - x0 - 0.5, 0.03, 0.3, '#d9c7a6');
    for (let x = x0 + 0.5, k = 0; x < x1 - 0.4; x += 0.42, k++) {
      const kind = k % 3, cc = pick(rnd, ['#111111', '#f4f1ea', '#D3202F', '#2b3a55']);
      if (kind === 0) { sb.addGeo(G.dome, place(F, x, 1.0, 0.27, 0.22, 0.14, 0.24), cc); box(sb, F, x, 1.0, 0.41, 0.2, 0.015, 0.1, cc); }
      else if (kind === 1) { bevelBox(sb, F, x, 1.17, 0.27, 0.26, 0.34, 0.14, 0.04, cc); box(sb, F, x, 1.12, 0.345, 0.16, 0.12, 0.01, '#D3202F'); }
      else for (const dx of [-0.05, 0.05]) { box(sb, F, x + dx, 1.08, 0.3, 0.07, 0.2, 0.02, cc); box(sb, F, x + dx, 0.99, 0.31, 0.09, 0.04, 0.02, cc); }
      box(sb, F, x, 0.955, 0.43, 0.07, 0.04, 0.005, '#ffffff');                                    // etiqueta de precio
    }
    for (const y of [1.45, 2.15]) for (let x = x0 + 0.6; x < x1 - 0.3; x += 0.95) box(sb, F, x, y - 0.03, 0.44, 0.08, 0.04, 0.005, '#ffffff');
    // mostrador con logo
    box(sb, F, x1 - 0.75, 0.55, 0.2, 1.1, 0.9, 0.22, '#1b1b1b'); box(sb, F, x1 - 0.75, 1.02, 0.22, 1.16, 0.05, 0.28, '#d9c7a6');
    fquad(c.b('vinyl'), F, x1 - 1.15, 0.5, x1 - 0.35, 0.5 + 0.8 * LOGO_AR, 0.315, '#fff', vinUV('logo'));
    // puerta: hoja con manija y cartel ABIERTO (en el primer tramo de la vidriera)
    const dx0 = x0 + 0.05, dx1 = x0 + 1.05;
    box(mb, F, dx0 + 0.04, 1.6, 0.52, 0.05, 2.9, 0.05, '#1b1f22'); box(mb, F, dx1 - 0.04, 1.6, 0.52, 0.05, 2.9, 0.05, '#1b1f22');
    rod(mb, F, [dx1 - 0.16, 0.9, 0.58], [dx1 - 0.16, 1.6, 0.58], 0.018, '#c9ced1');
    fquad(sh, F, dx0 + 0.18, 1.85, dx1 - 0.18, 2.12, 0.535, '#fff', showsUV('abierto'));
    // vinilos del vidrio
    fquad(sh, F, x0 + 1.2, 2.86, x0 + 1.2 + 1.75, 3.06, 0.535, '#fff', showsUV(type === 'skate' ? 'skate' : 'nueva'));
    // luz cálida del interior
    for (const lx of [x0 + 1.2, x1 - 1.2]) { const p = lp(F, lx, 2.95, 0.35); c.halo(p[0], p[1], p[2], '#ffe0a8'); }
    box(gb, F, 0, 0.17, 0.2, x1 - x0 - 0.2, 0.02, 0.2, '#fff1d0');
  }
  // ---------------------------------------------------------------- local Vans (inspirado en los locales reales)
  // Fachada de paneles negros, logo VANS retroiluminado, vidriera de piso a techo con afiche y plintos blancos
  // (zapatilla héroe = la del jugador), interior de multilaminado con tiras LED, spots en riel, pared de suela
  // waffle con zapatillas, piso y panel de damero en la entrada. Mensajes inspiracionales personalizados.
  let PINFO = {}, storeTex = null, heroSpots = [], heroMeshes = {};
  const SHOE_NAME = { 'old-skool': 'OLD SKOOL', 'sk8-hi': 'SK8-HI', 'slip-on-checker': 'SLIP-ON', 'knu-skool': 'KNU SKOOL' };
  const SHOE_PHOTO = { 'old-skool': 'assets/ads/old-skool-checker-lateral.png', 'sk8-hi': 'assets/ads/sk8-hi-colgadas.png', 'slip-on-checker': 'assets/ads/slip-on-checker-lateral.png', 'knu-skool': 'assets/ads/knu-skool-lateral.png' };
  const photoCache = {};
  function heroModel() {
    let id = PINFO.outfitId || 'old-skool';
    try { const C = window.VS_CONFIG; const o = C && C.findOutfit && C.findOutfit(id); if (o && o.shoe) id = o.shoe; } catch (e) { /* */ }
    id = String(id);
    return /sk8/.test(id) ? 'sk8-hi' : /slip/.test(id) ? 'slip-on-checker' : /knu/.test(id) ? 'knu-skool' : 'old-skool';
  }
  function storeMsgs() {
    const lang = String(PINFO.lang || (window.VS_UI && VS_UI.lang) || 'es'), en = /^en/i.test(lang), mx = /mx/i.test(PINFO.countryId || '') || /mx/i.test(lang);
    const N = PLAYER ? PLAYER.toUpperCase() : '', m = heroModel(), withN = (t) => N ? `${t}, ${N}` : t;
    const lines = en ? { 'sk8-hi': 'THIS IS THE SK8-HI', 'old-skool': 'CLASSIC SINCE DAY ONE', 'knu-skool': 'MADE TO SKATE', 'slip-on-checker': 'YOUR STYLE, YOUR WAY' }
      : { 'sk8-hi': 'ESTA ES LA SK8-HI', 'old-skool': 'CLASSIC DESDE SIEMPRE', 'knu-skool': 'HECHO PARA RODAR', 'slip-on-checker': 'TU ESTILO, TU CAMINO' };
    return {
      main: withN(en ? 'THIS IS FOR YOU' : mx ? 'ESTO ES PARA TI' : 'ESTO ES PARA VOS'),
      second: withN(en ? 'SILHOUETTES INSPIRED BY WHAT YOU LOVE' : 'SILUETAS INSPIRADAS EN LO QUE TE GUSTA'),
      label: (en ? 'YOUR ' : 'TU ') + SHOE_NAME[m], poster: lines[m], model: m,
    };
  }
  // atlas 1024x1024: A mensaje (0-1024 x 0-256), B segunda línea (0-1024 x 256-512), C afiche (0-384 x 512-1024),
  // D suela waffle (384-640 x 512-1024), E etiqueta del plinto (640-1024 x 512-768), F logo retroiluminado (640-1024 x 768-1024)
  function stUV(k) {
    const r = (x0, y0, x1, y1) => [[x0 / 1024, 1 - y1 / 1024], [x1 / 1024, 1 - y1 / 1024], [x1 / 1024, 1 - y0 / 1024], [x0 / 1024, 1 - y0 / 1024]];
    return { A: r(0, 0, 1024, 256), B: r(0, 256, 1024, 512), C: r(0, 512, 384, 1024), D: r(384, 512, 640, 1024), E: r(640, 512, 1024, 768), F: r(644, 798, 1020, 994) }[k];
  }
  function storeDraw(g) {
    const t = storeMsgs();
    g.clearRect(0, 0, 1024, 1024); g.textAlign = 'center'; g.textBaseline = 'middle';
    // A: vinilo blanco sobre el vidrio
    g.fillStyle = '#ffffff'; g.font = `96px ${FONT}`; g.fillText(t.main, 512, 104, 980); g.font = 'bold 34px Arial, sans-serif'; g.fillText('OFF THE WALL', 512, 200, 600);
    // B: segunda línea (cartel negro)
    g.fillStyle = '#0d0d0d'; g.fillRect(0, 300, 1024, 168); g.fillStyle = '#ffffff'; g.font = `58px ${FONT}`; g.fillText(t.second, 512, 384, 980);
    // C: afiche de estilo de vida con la silueta del jugador
    { const x = 0, y = 512; const gr = g.createLinearGradient(0, y, 0, y + 512); gr.addColorStop(0, '#2a2d3a'); gr.addColorStop(1, '#0c0d12'); g.fillStyle = gr; g.fillRect(x, y, 384, 512);
      const img = photoCache[t.model];
      if (img && img.width) { g.fillStyle = '#f4f1ea'; g.fillRect(x + 24, y + 150, 336, 250); fitImage(g, img, x + 24, y + 150, 336, 250); }
      g.fillStyle = '#ffffff'; g.font = `50px ${FONT}`; const words = t.poster.split(' '), half = Math.ceil(words.length / 2);
      g.fillText(words.slice(0, half).join(' '), x + 192, y + 58, 350); g.fillText(words.slice(half).join(' '), x + 192, y + 112, 350);
      drawVansLogo(g, x + 122, y + 418, 140); g.font = 'bold 18px Arial, sans-serif'; g.fillText(SITE, x + 192, y + 492, 340); }
    // D: suela waffle (forma de suela con rombos) para la pared de zapatillas
    { const x = 384, y = 512; g.save(); g.beginPath(); g.ellipse(x + 128, y + 150, 110, 140, 0, Math.PI, 0); g.lineTo(x + 238, y + 330); g.quadraticCurveTo(x + 236, y + 470, x + 128, y + 500); g.quadraticCurveTo(x + 20, y + 470, x + 18, y + 330); g.closePath();
      g.fillStyle = '#c8935a'; g.fill(); g.clip(); g.strokeStyle = 'rgba(90,55,25,.55)'; g.lineWidth = 5;
      for (let k = -14; k < 14; k++) { g.beginPath(); g.moveTo(x + k * 26, y); g.lineTo(x + k * 26 + 520, y + 520); g.stroke(); g.beginPath(); g.moveTo(x + k * 26 + 520, y); g.lineTo(x + k * 26, y + 520); g.stroke(); }
      g.restore(); g.strokeStyle = '#7a4e26'; g.lineWidth = 8; g.beginPath(); g.ellipse(x + 128, y + 150, 110, 140, 0, Math.PI, 0); g.stroke(); }
    // E: etiqueta del plinto
    g.fillStyle = '#ffffff'; g.fillRect(640, 512, 384, 256); g.fillStyle = '#111'; g.font = `64px ${FONT}`; g.fillText(t.label, 832, 600, 360); g.font = 'bold 26px Arial, sans-serif'; g.fillText(PLAYER ? PLAYER.toUpperCase() : 'OFF THE WALL', 832, 690, 340);
    // F: placa roja con el logo blanco (cartel de la fachada)
    g.fillStyle = '#D3202F'; g.fillRect(640, 768, 384, 256); g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 5; g.strokeRect(653, 807, 358, 178); drawVansLogo(g, 682, 830, 300);
  }
  function storeAtlas() {
    const tex = canvasTex(1024, 1024, storeDraw, { text: true });
    for (const k in SHOE_PHOTO) if (!photoCache[k]) {
      photoCache[k] = {};
      try { new T.ImageLoader().load(SHOE_PHOTO[k], (im) => { photoCache[k] = im; redrawStore(); }, undefined, () => {}); } catch (e) { /* */ }
    }
    return tex;
  }
  function redrawStore() {
    if (screenTex && screenTex.image) { screenDraw(screenTex.image.getContext('2d')); screenTex.needsUpdate = true; }
    if (storeTex && storeTex.image) { const g = storeTex.image.getContext('2d'); storeDraw(g); storeTex.needsUpdate = true; }
    if (nameTex && nameTex.image) { const g = nameTex.image.getContext('2d'); g.clearRect(0, 0, 1024, 256); nameDraw(g); nameTex.needsUpdate = true; }
  }
  // Pantallas LED de las fachadas de la plaza: 4 placas en una textura; todas pasan de placa juntas cada 5 s.
  let screenTex = null, screenT = 0, screenSlide = 0;
  function screenDraw(g) {
    const t = storeMsgs();
    g.clearRect(0, 0, 1024, 2048); g.textAlign = 'center'; g.textBaseline = 'middle';
    // 0: logo
    g.fillStyle = '#0b0b0b'; g.fillRect(0, 0, 1024, 512); drawVansLogo(g, 212, 90, 600);
    for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0b0b0b' : '#f5f5f0'; g.fillRect(i * 32, 448 + j * 32, 32, 32); }
    // 1: silueta del jugador con foto
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 512, 1024, 512); const img = photoCache[t.model];
    if (img && img.width) fitImage(g, img, 420, 560, 580, 420);
    g.fillStyle = '#111'; g.font = `90px ${FONT}`; g.textAlign = 'left'; g.fillText(t.poster, 40, 700, 520); g.font = 'bold 40px Arial, sans-serif'; g.fillText(SITE, 44, 830, 400);
    // 2: mensaje personalizado
    g.textAlign = 'center'; g.fillStyle = '#D3202F'; g.fillRect(0, 1024, 1024, 512); g.fillStyle = '#fff'; g.font = `92px ${FONT}`; g.fillText(t.main, 512, 1230, 960); drawVansLogo(g, 397, 1340, 230);
    // 3: OFF THE WALL en la ciudad
    g.fillStyle = '#121212'; g.fillRect(0, 1536, 1024, 512); g.fillStyle = '#fff'; g.font = `120px ${FONT}`; g.fillText('OFF THE WALL', 512, 1740, 940);
    g.font = `52px ${FONT}`; g.fillStyle = '#f2c230'; g.fillText((level && level.name && (level.name.es || level.name.en) || '').toUpperCase().split('·')[0].trim() || 'SKATE · BMX', 512, 1870, 900);
  }
  function buildScreens(c, lv) {
    const list = look(lv).screens || []; if (!list.length) return;
    screenTex = c.canvasTex(1024, 2048, screenDraw, { text: true }); screenTex.repeat.set(1, 0.25); screenTex.offset.set(0, 0.75);
    const mat = c.track(new T.MeshBasicMaterial({ map: screenTex, toneMapped: false })), b = new Builder(), mb = c.b('metal'), gb = c.b('glow');
    for (const sc of list) {
      const F = frameAt(sc.x, sc.z, sc.rot);
      box(mb, F, 0, sc.y, 0.12, sc.w + 0.5, sc.h + 0.5, 0.25, '#0d0d0f');
      fquad(b, F, -sc.w / 2, sc.y - sc.h / 2, sc.w / 2, sc.y + sc.h / 2, 0.26, '#fff');
      for (const sy of [-1, 1]) box(gb, F, 0, sc.y + sy * (sc.h / 2 + 0.22), 0.26, sc.w + 0.5, 0.05, 0.04, '#5ad7ff');
      const p = lp(F, 0, sc.y, 1.2); c.halo(p[0], p[1], p[2], '#9fe8ff');
    }
    const m = b.build(mat, { cast: false, receive: false }); c.track(m.geometry); c.add(m);
    screenT = 0; screenSlide = 0;
  }
  function stepScreens(dt) {
    if (!screenTex) return;
    screenT += dt; if (screenT < 5) return; screenT = 0;
    screenSlide = (screenSlide + 1) % 4; screenTex.offset.y = 0.75 - screenSlide * 0.25;
  }
  // o.wall: color del frente (por defecto negro). o.lite: todo lo impreso sale del atlas del local (sin vinilos, vidrio, afiche de vereda ni cartelito),
  // para no sumar mallas en una ciudad que no las tenía. Lo usa el local de Venice, que llama a esta misma función desde su modelo.
  function vansStore(c, lot, fr, rnd, flagship, o = {}) {
    lot.vansStore = true;
    (W.vansStores = W.vansStores || []).push({ x: fr.x, z: fr.z, nx: fr.n[0], nz: fr.n[1], L: fr.L, flagship: !!flagship });
    const F = fr.F, L = fr.L, sb = c.b('solid'), mb = c.b('metal'), gb = c.b('glow'), st = c.b('store'), gl = c.b('glass'), vb = c.b('vinyl'), sg = c.b('signs'), pb = c.b('promo'), sh = c.b('shows');
    const D = 0.85, BLK = '#141516', WALL = o.wall || BLK, lite = !!o.lite, PLY = '#c8935a', RED = '#D3202F', DL = detailLevel(c);
    const dw = Math.min(2.6, L * 0.3), dx1 = L / 2 - 0.5, dx0 = dx1 - dw, wx0 = -L / 2 + 0.4, wx1 = dx0 - 0.3, wc = (wx0 + wx1) / 2, ww = wx1 - wx0, ec = (dx0 + dx1) / 2;
    // ---- fachada de paneles negros con remate y juntas
    box(sb, F, 0, 4.4, D / 2, L, 1.6, D + 0.05, WALL);
    box(sb, F, 0, 5.24, D / 2 + 0.03, L + 0.08, 0.09, D + 0.14, '#232527'); box(sb, F, 0, 3.78, D + 0.035, L - 0.3, 0.025, 0.02, '#f4f1ea');
    for (let x = -L / 2 + 1.5; x < L / 2; x += 1.5) box(mb, F, x, 4.5, D + 0.03, 0.02, 1.4, 0.01, o.wall ? '#b9ad94' : '#0a0a0a');
    // ---- alero: losa negra con frente de damero, filete rojo, luz por debajo y tensores
    { const out = 0.95, n = Math.max(8, Math.round((L - 0.1) / 0.15)), w = L - 0.1;
      box(sb, F, 0, 3.66, D + out / 2, w, 0.1, out, '#111111'); box(sb, F, 0, 3.6, D + out - 0.03, w, 0.3, 0.06, '#111111');
      for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) if ((i + j) & 1) flatQ(sb, F, -w / 2 + w * i / n, 3.46 + j * 0.14, -w / 2 + w * (i + 1) / n, 3.6 + j * 0.14, D + out + 0.004, '#f4f1ea');
      box(sb, F, 0, 3.765, D + out - 0.02, w + 0.04, 0.035, 0.09, RED);
      box(gb, F, 0, 3.6, D + out * 0.5, L - 0.8, 0.02, 0.16, '#fff2d6');
      if (DL > 0) for (let x = -L / 2 + 0.9; x < L / 2 - 0.5; x += 1.3) { cyl(mb, F, x, 3.585, D + out * 0.5, 0.07, 0.03, '#1b1d1f', G.cyl6); box(gb, F, x, 3.565, D + out * 0.5, 0.09, 0.012, 0.09, '#fff6e0'); }   // spots embutidos
      for (const sx of [-1, 1]) rod(mb, F, [sx * L * 0.4, 4.95, D + 0.04], [sx * L * 0.4, 3.72, D + out - 0.1], 0.018, '#2b2e30', G.cyl6); }
    // ---- pilares, zócalo y dintel
    box(sb, F, -L / 2 + 0.2, 1.8, D / 2, 0.4, 3.6, D, WALL); box(sb, F, L / 2 - 0.25, 1.8, D / 2, 0.5, 3.6, D, WALL); box(sb, F, dx0 - 0.15, 1.8, D / 2, 0.3, 3.6, D, WALL);
    box(sb, F, wc, 0.15, D / 2, ww, 0.3, D, BLK); box(mb, F, wc, 0.31, D - 0.01, ww, 0.025, 0.03, '#8d9599');
    // ---- cartel: placa roja con el logo blanco (se lee de lejos), sobre la entrada o centrado en el flagship; y bandera lateral
    { const lw = Math.min(flagship ? 2.85 : 2.6, L * 0.4), lh = lw * 196 / 376, cx = clamp(flagship ? 0 : ec - 0.2, -L / 2 + lw / 2 + 0.25, L / 2 - lw / 2 - 0.25);
      box(sb, F, cx, 4.5, D + 0.07, lw + 0.06, lh + 0.06, 0.1, '#8f141e');
      fquad(st, F, cx - lw / 2, 4.5 - lh / 2, cx + lw / 2, 4.5 + lh / 2, D + 0.125, '#fff', stUV('F'));
      if (DL > 0) for (const k of [-0.32, 0.32]) { rod(mb, F, [cx + k * lw, 5.2, D + 0.05], [cx + k * lw, 5.34, D + 0.5], 0.014, '#1b1d1f', G.cyl6); cyl(mb, F, cx + k * lw, 5.31, D + 0.52, 0.055, 0.12, '#1b1d1f', G.cyl6); }
      const ox = flagship ? wx0 + 0.2 : wc, tw = Math.min(ww - 0.6, 3.6);
      if (!flagship && !o.wall && tw > 1.6) fquad(vb, F, ox - tw / 2, 4.5 - tw * 15 / 512, ox + tw / 2, 4.5 + tw * 15 / 512, D + 0.04, '#fff', vinUV('otw'));
      const bx = -L / 2 + 0.12, Fb = new T.Matrix4().multiplyMatrices(F, frameAt(bx, D + 0.62, Math.PI / 2));
      rod(mb, F, [bx, 4.86, D], [bx, 4.86, D + 1.0], 0.022, '#2b2e30', G.cyl6); rod(mb, F, [bx, 4.02, D], [bx, 4.02, D + 1.0], 0.022, '#2b2e30', G.cyl6);
      box(sb, F, bx, 4.44, D + 0.62, 0.07, 0.8, 0.72, RED);
      for (const R of [Fb, new T.Matrix4().multiplyMatrices(Fb, new T.Matrix4().makeRotationY(Math.PI))]) { if (lite) fquad(st, R, -0.33, 4.44 - 0.172, 0.33, 4.44 + 0.172, 0.037, '#fff', stUV('F')); else fquad(vb, R, -0.3, 4.44 - 0.3 * LOGO_AR, 0.3, 4.44 + 0.3 * LOGO_AR, 0.037, '#fff', vinUV('logo')); } }
    // ---- interior: fondo de multilaminado, cielorraso con riel de spots, tira LED y piso claro
    box(sb, F, 0, 1.78, 0.11, L - 0.5, 3.4, 0.04, PLY);
    box(sb, F, 0, 3.57, D / 2, L - 0.4, 0.06, D, '#1c1d1f'); box(sb, F, wc, 0.31, D / 2 - 0.05, ww, 0.02, D - 0.2, '#d8d2c6');
    box(mb, F, 0, 3.48, D * 0.55, L - 0.6, 0.04, 0.04, '#111');
    for (let x = -L / 2 + 0.6; x < L / 2 - 0.4; x += 0.8) cyl(mb, F, x, 3.4, D * 0.55, 0.05, 0.14, '#111', G.cyl6);
    box(gb, F, 0, 3.32, 0.15, L - 0.6, 0.03, 0.03, '#fff2d6'); box(gb, F, wc, 0.335, D - 0.12, ww - 0.2, 0.012, 0.05, '#fff1d0');
    // ---- vidriera: afiche, exhibidor retroiluminado con las cuatro siluetas en fila, plintos (héroe al centro) y mensaje arriba
    { const ph = 2.7, pw = Math.min(ww * 0.34, ph * 0.75), px = wx0 + pw / 2 + 0.18;
      box(sb, F, px, 0.42 + ph / 2, 0.135, pw + 0.08, ph + 0.08, 0.02, '#0d0d0d'); fquad(st, F, px - pw / 2, 0.42, px + pw / 2, 0.42 + ph, 0.15, '#fff', stUV('C'));
      const sx0 = px + pw / 2 + 0.3, sx1 = wx1 - 0.2, sw = sx1 - sx0;
      if (sw > 1.2) {
        const n = Math.max(2, Math.floor(sw / 0.74)), step = sw / n, S = 1.5, rows = [1.36, 1.98, 2.6];
        box(sb, F, (sx0 + sx1) / 2, 2.2, 0.15, sw + 0.16, 2.02, 0.04, '#17181a'); box(gb, F, (sx0 + sx1) / 2, 2.2, 0.165, sw + 0.04, 1.9, 0.02, '#efe3cb');     // caja de luz
        rows.forEach((y, r) => {
          box(sb, F, (sx0 + sx1) / 2, y - 0.015, 0.31, sw, 0.03, 0.3, '#f6f1e6'); box(sb, F, (sx0 + sx1) / 2, y - 0.015, 0.462, sw, 0.034, 0.012, '#17181a');
          for (let i = 0; i < n; i++) {
            const x = sx0 + (i + 0.5) * step;
            shoeSpots.push({ model: SHOE_MODELS[(i + r) % 4], M: place(F, x, y, 0.31, S, S, S, (r % 2 ? -1 : 1) * Math.PI / 2 + (rnd() - 0.5) * 0.16) });
            if (DL > 1) box(sb, F, x, y - 0.014, 0.47, 0.11, 0.03, 0.004, '#ffffff');                                         // precio
          }
        });
        for (let i = 0; i <= n; i += 2) box(sb, F, Math.min(sx1, sx0 + i * step), 2.2, 0.3, 0.03, 1.9, 0.28, '#17181a');             // parantes
      }
      const hx = clamp(wc + ww * 0.12, sx0 + 0.5, wx1 - 1.2), ps = [[sx0 + 0.25, 0.42, 1.55], [hx, 0.62, 1.95], [wx1 - 0.5, 0.42, 1.55]];
      ps.forEach(([x, h, S], i) => {
        if (i !== 1 && Math.abs(x - hx) < 0.9) return;
        bevelBox(sb, F, x, h / 2 + 0.32, 0.56, 0.52, h, 0.4, 0.015, '#f4f3ef');
        const M = place(F, x, h + 0.32, 0.56, S, S, S, Math.PI / 2 + (i - 1) * 0.4 + 0.25);
        if (i === 1) { heroSpots.push(M); fquad(st, F, x - 0.22, h - 0.02, x + 0.22, h + 0.27, 0.765, '#fff', stUV('E')); }
        else shoeSpots.push({ model: SHOE_MODELS[i ? 3 : 2], M });
      });
      if (DL > 0 && sw > 3.2) for (let r = 0; r < 3; r++) for (let k = 0; k <= 2 - r; k++) {                                         // pila de cajas
        const x = hx + 1.05 + (k - (2 - r) / 2) * 0.4, y = 0.39 + r * 0.14; if (x > wx1 - 1.0) continue;
        box(sb, F, x, y, 0.5, 0.38, 0.13, 0.24, '#141414'); box(sb, F, x, y + 0.055, 0.5, 0.385, 0.022, 0.245, RED); box(sb, F, x, y - 0.01, 0.623, 0.2, 0.035, 0.004, '#f4f1ea');
      }
      const mw = Math.min(ww - 0.5, 4.2); fquad(st, F, wc - mw / 2, 3.0, wc + mw / 2, 3.0 + mw / 4 * 0.55, D - 0.01, '#fff', stUV('A'));
      // vidrio, carpintería negra y reflejo suave arriba (no tapa las zapatillas)
      if (!lite) box(gl, F, wc, 1.92, D - 0.03, ww, 3.2, 0.03, '#fff');
      box(mb, F, wc, 3.52, D - 0.03, ww, 0.07, 0.07, BLK);
      { const np = Math.max(1, Math.round(ww / 2.6)); for (let i = 0; i <= np; i++) box(mb, F, wx0 + ww * i / np, 1.92, D - 0.02, 0.06, 3.2, 0.07, BLK);
        if (DL > 1 && !lite) for (let i = 0; i < np; i++) { const a = wx0 + ww * i / np, b = a + ww / np; fquad(vb, F, a + (b - a) * 0.5, 2.3, b - 0.05, 3.5, D - 0.008, '#fff', vinUV('streak')); } }
      if (DL > 1 && !lite) fquad(vb, F, wx1 - 1.25, 0.42, wx1 - 0.15, 0.9, D - 0.008, '#fff', vinUV('hours')); }
    // ---- entrada: portal, hojas de vidrio corridas, pared de suela waffle con zapatillas, estantes con LED, damero
    { fquad(st, F, ec - 0.7, 0.35, ec + 0.7, 3.15, 0.14, '#fff', stUV('D'));
      for (let r = 0; r < 4; r++) for (const sx of [-0.33, 0.33]) {
        const y = 0.85 + r * 0.58;
        box(sb, F, ec + sx, y - 0.013, 0.27, 0.5, 0.025, 0.22, '#f1e4cb'); box(gb, F, ec + sx, y - 0.03, 0.33, 0.46, 0.008, 0.02, '#fff6e0');
        shoeSpots.push({ model: SHOE_MODELS[(r + (sx > 0 ? 2 : 0)) % 4], M: place(F, ec + sx, y, 0.27, 1.35, 1.35, 1.35, (sx > 0 ? 1 : -1) * Math.PI / 2) });
      }
      for (const sx of [dx0 + 0.25, dx1 - 0.25]) for (let r = 0; r < 3; r++) {
        const y = 1.1 + r * 0.7; box(sb, F, sx, y, 0.3, 0.4, 0.03, 0.3, PLY); box(gb, F, sx, y - 0.02, 0.26, 0.38, 0.008, 0.02, '#fff6e0');
        if (r === 1) { sb.addGeo(G.dome, place(F, sx, y + 0.02, 0.3, 0.22, 0.14, 0.24), pick(rnd, ['#111', RED, '#f4f1ea'])); }
        else bevelBox(sb, F, sx, y + 0.19, 0.3, 0.26, 0.34, 0.14, 0.04, pick(rnd, ['#111111', RED, '#2b3a55', '#f4f1ea']));
      }
      fquad(st, F, dx0 + 0.1, 3.0, dx1 - 0.1, 3.0 + (dw - 0.2) / 4 * 0.66, 0.15, '#fff', stUV('B'));
      box(mb, F, ec, 3.52, D - 0.03, dw, 0.07, 0.07, BLK);
      { const lw2 = dw * 0.26; for (const sd of [-1, 1]) { const x = ec + sd * (dw / 2 - lw2 / 2 - 0.02);                           // hojas corridas a los costados
          if (!lite) box(gl, F, x, 1.76, D - 0.06, lw2, 3.44, 0.025, '#fff'); for (const e of [-1, 1]) box(mb, F, x + e * lw2 / 2, 1.76, D - 0.06, 0.045, 3.44, 0.05, BLK);
          box(mb, F, x, 0.07, D - 0.06, lw2, 0.1, 0.05, BLK); rod(mb, F, [x - sd * (lw2 / 2 - 0.12), 0.95, D], [x - sd * (lw2 / 2 - 0.12), 1.65, D], 0.02, '#c9ced1', G.cyl6); }
        if (DL > 0 && !lite) fquad(sh, F, ec + dw / 2 - lw2 + 0.04, 1.75, ec + dw / 2 - 0.08, 1.75 + (lw2 - 0.12) * 0.25, D - 0.04, '#fff', showsUV('abierto')); }
      // piso de damero que sale a la vereda, felpudo con el logo y panel de damero en el lateral
      for (let i = 0; i * 0.3 < dw - 0.01; i++) for (let j = 0; j < 5; j++) box(sb, F, dx0 + i * 0.3 + 0.15, 0.006, j * 0.3 + 0.15, 0.3, 0.012, 0.3, (i + j) % 2 ? '#111111' : '#f4f1ea');
      box(sb, F, ec, 0.016, D + 1.02, Math.min(1.5, dw - 0.5), 0.03, 0.7, '#161616');
      if (!lite) { const a = lp(F, ec - 0.5, 0.034, D + 1.24), b = lp(F, ec + 0.5, 0.034, D + 1.24), d = lp(F, ec + 0.5, 0.034, D + 1.24 - LOGO_AR), e = lp(F, ec - 0.5, 0.034, D + 1.24 - LOGO_AR); vb.quad(a, b, d, e, '#fff', vinUV('logo')); }
      for (let j = 0; j < 11; j++) for (let i = 0; i < 2; i++) box(sb, F, L / 2 - 0.4 + i * 0.25, 0.17 + j * 0.31, D + 0.005, 0.25, 0.31, 0.01, (i + j) % 2 ? '#111111' : '#f4f1ea'); }
    // ---- vereda del local: macetas negras con plantas, banco de multilaminado y cartel de vereda (pegados al frente)
    if (DL > 0) {
      const fb = c.b('solid'), PL = (x) => { bevelBox(sb, F, x, 0.3, D + 0.36, 0.5, 0.6, 0.5, 0.03, '#17181a'); box(sb, F, x, 0.6, D + 0.36, 0.44, 0.02, 0.44, '#3b2a1e');
        for (let k = 0; k < 5; k++) { const a = k * 1.26 + x; fb.addGeo(G.ico0, place(F, x + Math.cos(a) * 0.1, 0.78 + (k % 2) * 0.16 + (k === 4 ? 0.2 : 0), D + 0.36 + Math.sin(a) * 0.1, 0.19, 0.19, 0.19, a), k % 2 ? '#3f7d3a' : '#2f6a33'); } };
      PL(wx0 - 0.02); PL(dx0 - 0.15);
      if (ww > 5) { const bxc = wx0 + 1.25;                                                                                    // banco
        bevelBox(sb, F, bxc, 0.44, D + 0.34, 1.5, 0.07, 0.4, 0.02, '#d9b17c'); for (const sx of [-0.6, 0.6]) box(sb, F, bxc + sx, 0.2, D + 0.34, 0.06, 0.4, 0.36, '#17181a'); box(sb, F, bxc, 0.408, D + 0.535, 1.5, 0.012, 0.012, RED); }
      if (ww > 5 && !lite) { const ax = dx0 - 0.15 - 0.85, Fa = new T.Matrix4().multiplyMatrices(F, frameAt(ax, D + 0.5, -0.25));                       // cartel de vereda
        for (const sd of [-1, 1]) { const Fs = new T.Matrix4().multiplyMatrices(Fa, place(null, 0, 0, sd * 0.19, 1, 1, 1, sd < 0 ? Math.PI : 0, 0.19));
          box(sb, Fs, 0, 0.5, 0, 0.6, 0.98, 0.035, '#151515'); fquad(pb, Fs, -0.26, 0.3, 0.26, 0.82, 0.02, '#fff', promoUV('poster', (Math.abs(Math.round(fr.x + fr.z)) + (sd > 0 ? 1 : 0)) % 4)); fquad(vb, Fs, -0.13, 0.845, 0.13, 0.845 + 0.26 * LOGO_AR, 0.02, '#fff', vinUV('logo')); } }
    }
    { const p = lp(F, ec, 3.2, D + 0.5); c.halo(p[0], p[1], p[2], '#ffe9c4'); }
  }
  W.vansStore = vansStore;
  // Una malla instanciada por modelo de zapatilla (detalle alto de VS_Riders si está disponible).
  // Simplifica por agrupamiento de vértices (celda en metros): para lo que se ve chico y repetido.
  function decimate(c, geo, cell) {
    const p = geo.attributes.position, k = geo.attributes.color, ix = geo.index.array, map = new Map(), id = new Int32Array(p.count), P = [], C = [], N = [];
    for (let i = 0; i < p.count; i++) {
      const key = Math.round(p.getX(i) / cell) + ',' + Math.round(p.getY(i) / cell) + ',' + Math.round(p.getZ(i) / cell) + (k.getX(i) > 0.35 ? 'w' : 'k');
      let j = map.get(key); if (j === undefined) { j = N.length; map.set(key, j); N.push(0); P.push(0, 0, 0); C.push(0, 0, 0); }
      id[i] = j; N[j]++; P[j * 3] += p.getX(i); P[j * 3 + 1] += p.getY(i); P[j * 3 + 2] += p.getZ(i); C[j * 3] += k.getX(i); C[j * 3 + 1] += k.getY(i); C[j * 3 + 2] += k.getZ(i);
    }
    for (let j = 0; j < N.length; j++) for (let q = 0; q < 3; q++) { P[j * 3 + q] /= N[j]; C[j * 3 + q] /= N[j]; }
    const I = [], seen = new Set();
    for (let t = 0; t < ix.length; t += 3) { const a = id[ix[t]], b = id[ix[t + 1]], d = id[ix[t + 2]]; if (a === b || b === d || a === d) continue; const key = [a, b, d].sort((x, y) => x - y).join(); if (seen.has(key)) continue; seen.add(key); I.push(a, b, d); }
    const g = c.track(new T.BufferGeometry()); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
  }
  function shoeGeometry(c, model) {
    const b = new Builder(), R = window.VS_Riders;
    let ok = false;
    if (R && typeof R.buildShoe === 'function') {
      try {
        const obj = R.buildShoe(model, { color: '#141414', accent: '#f4f1ea', legacy: true });
        obj.updateMatrixWorld(true);
        const bb = new T.Box3().setFromObject(obj), size = bb.getSize(V3()), Lm = Math.max(size.x, size.z) || 1, k = 0.3 / Lm;
        const N = new T.Matrix4().makeScale(k, k, k).multiply(new T.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2));
        obj.traverse(o => {
          if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
          let g = o.geometry; const m = Array.isArray(o.material) ? o.material[0] : o.material;
          if (m && m.map && g.attributes.uv) {                                        // damero: color por vértice desde la UV
            g = g.clone(); const uv = g.attributes.uv, cc = new Float32Array(uv.count * 3);
            for (let i = 0; i < uv.count; i++) { const v = ((Math.floor(uv.getX(i) * 8) + Math.floor(uv.getY(i) * 8)) % 2) ? 0.08 : 0.95; cc[i * 3] = cc[i * 3 + 1] = cc[i * 3 + 2] = v; }
            g.setAttribute('color', new T.BufferAttribute(cc, 3)); b.addGeo(g, new T.Matrix4().multiplyMatrices(N, o.matrixWorld), null); g.dispose();
          } else b.addGeo(g, new T.Matrix4().multiplyMatrices(N, o.matrixWorld), (m && m.vertexColors && g.attributes.color) ? null : (m && m.color ? m.color : '#888'));
          ok = true;
        });
      } catch (e) { ok = false; }
    }
    if (!ok) fallbackShoe(b, place(null, 0, 0, 0, 0.3, 0.3, 0.3), model, /checker/.test(model) ? '#eeeeee' : '#141414', '#f4f1ea');
    return c.track(b.build(null, {}).geometry);
  }
  // Modelo aprobado (js/render/shoe-*.js) instanciado con sus propios materiales: [InstancedMesh] de largo 0.3, o null si no está.
  function approvedMeshes(model, accent) {
    const R = window.VS_Riders; if (!R || !window.VS_Shoe || model === 'old-skool') return null;
    const obj = R.buildShoe(model, { color: '#141414', accent: accent || '#f4f1ea', detail: 'low' }); obj.updateMatrixWorld(true);
    const bb = new T.Box3().setFromObject(obj), size = bb.getSize(V3()), k = 0.3 / (Math.max(size.x, size.z) || 1), out = [];
    const N = new T.Matrix4().makeScale(k, k, k).multiply(new T.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2));
    obj.traverse(o => { if (o.isMesh && o.userData.shared) out.push({ geo: o.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(N, o.matrixWorld)), mat: o.material }); });
    return out.length && out.length < 5 ? out : null;
  }
  function approvedShoe(c, model, max) {
    let L = null; try { L = approvedMeshes(model); } catch (e) { L = null; }
    return L && L.map(p => {
      const im = new T.InstancedMesh(c.track(p.geo), p.mat, max); im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true;
      im.instanceMatrix.setUsage(T.DynamicDrawUsage); c.add(im); return im;
    });
  }
  function buildShopShoes(c) {
    if (!shoeSpots.length) return;
    const mat = c.track(new T.MeshLambertMaterial({ vertexColors: true }));
    for (const model of SHOE_MODELS) {
      const spots = shoeSpots.filter(sp => sp.model === model); if (!spots.length) continue;
      const im = new T.InstancedMesh(decimate(c, shoeGeometry(c, model), 0.013), mat, spots.length);
      im.count = 0; im.frustumCulled = false; im.castShadow = false; im.receiveShadow = true; im.instanceMatrix.setUsage(T.DynamicDrawUsage); c.add(im);
      spots.forEach(sp => { sp.p = V3().setFromMatrixPosition(sp.M); });
      shoeLOD.push({ im, spots, hi: approvedShoe(c, model, 4) });
    }
    shoeLODt = 0;
    if (heroSpots.length) for (const model of SHOE_MODELS) {
      const im = new T.InstancedMesh(shoeGeometry(c, model), mat, heroSpots.length);
      const hi = approvedShoe(c, model, 3);
      if (hi) { hi.forEach(m => { m.visible = model === heroModel(); }); heroMeshes[model] = { hi, set visible(v) { hi.forEach(m => { m.visible = v; }); } }; continue; }
      heroSpots.forEach((M, i) => im.setMatrixAt(i, M)); im.instanceMatrix.needsUpdate = true; im.frustumCulled = false; im.visible = model === heroModel(); c.add(im);
      heroMeshes[model] = im;
    }
  }

  // ---------------------------------------------------------------- nomenclatura porteña
  const NOMEN = ['AV. 9 DE JULIO', 'AV. CORRIENTES|900', 'AV. CORRIENTES|1100', 'CARLOS PELLEGRINI|400', 'CERRITO|400', 'LAVALLE|900', 'LAVALLE|1100', 'SARMIENTO|900', 'SARMIENTO|1100', 'TUCUMÁN|1100', '>', '<',
    'CARLOS PELLEGRINI|300', 'CERRITO|300', 'CARLOS PELLEGRINI|500', 'CERRITO|500', 'CARLOS PELLEGRINI|200', 'CERRITO|200', 'TUCUMÁN|900', 'TTE. GRAL. PERÓN|900', 'TTE. GRAL. PERÓN|1100'];
  function nomUV(i) { const cx = i % 3, cy = Math.floor(i / 3), x0 = cx * 341 / 1024, x1 = (cx * 341 + 341) / 1024, y0 = 1 - (cy * 85 + 85) / 1024, y1 = 1 - cy * 85 / 1024; return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]; }
  function nomenAtlas() {
    return canvasTex(1024, 1024, (g) => {
      g.fillStyle = '#111'; g.fillRect(0, 0, 1024, 1024);
      NOMEN.forEach((t, i) => {
        const x = (i % 3) * 341, y = Math.floor(i / 3) * 85;
        g.fillStyle = '#0c0c0c'; g.fillRect(x, y, 341, 85); g.strokeStyle = '#f2f2f2'; g.lineWidth = 3; g.strokeRect(x + 5, y + 5, 331, 75);
        g.fillStyle = '#ffffff'; g.textBaseline = 'middle';
        if (t === '>' || t === '<') {
          g.save(); g.translate(x + 170, y + 42); if (t === '<') g.scale(-1, 1);
          g.fillRect(-110, -7, 180, 14); g.beginPath(); g.moveTo(70, -24); g.lineTo(118, 0); g.lineTo(70, 24); g.fill(); g.restore();
          return;
        }
        const [name, num] = t.split('|');
        g.textAlign = 'left'; g.font = "bold 36px 'Arial Narrow', Arial, Helvetica, sans-serif"; g.fillText(name, x + 16, y + 44, num ? 230 : 310);
        if (num) { g.textAlign = 'right'; g.font = "bold 26px Arial, sans-serif"; g.fillText(num, x + 326, y + 46, 80); }
      });
    }, { text: true });
  }
  // Calles transversales por z (norte = +z) y laterales por lado de la avenida.
  W.nomenCfg = {
    'buenos-aires': {
      // Altura real: Pellegrini y Cerrito suben hacia el norte desde Rivadavia (Sarmiento 300, Corrientes 400, Lavalle 500); las que cruzan van de 900 (este) a 1100 (oeste)
      lateral: (x, zc) => (zc > 60 ? 14 : zc > 0 ? 3 : zc > -60 ? 12 : 16) + (x > 0 ? 0 : 1),
      cross: (x, z) => Math.abs(z) < 12 ? (x > 0 ? 1 : 2) : Math.abs(z) < 70 ? (z > 0 ? (x > 0 ? 5 : 6) : (x > 0 ? 7 : 8)) : (z > 0 ? (x > 0 ? 18 : 9) : (x > 0 ? 19 : 20)),
      // postes en las esquinas de Corrientes y 9 de Julio (SÓLIDOS: circle r 0.15, h 3.4)
      poles: [[45.6, 9.6], [-45.6, 9.6], [45.6, -9.6], [-45.6, -9.6]],
    },
  };
  function plate(b, F, y, i, both = true) {
    fquad(b, F, -0.62, y, 0.62, y + 0.31, 0.012, '#fff', nomUV(i));
    if (both) fquad(b, new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(Math.PI)), -0.62, y, 0.62, y + 0.31, 0.012, '#fff', nomUV(i));
  }
  function buildNomenclatura(c, lv) {
    const cfg = W.nomenCfg[lv.id]; if (!cfg) return;
    const nb = c.b('nomen'), mb = c.b('metal');
    // placas en esquinas de edificio que dan a la avenida: dos a 90°
    for (const bl of lv.blocks || []) for (const cx of [bl.x1, bl.x2]) {
      if (Math.abs(cx) > 60) continue;
      const nx = cx === bl.x1 ? -1 : 1;
      for (const cz of [bl.z1, bl.z2]) {
        if (Math.abs(cz) > 105) continue;
        const nz = cz === bl.z1 ? -1 : 1, crossI = cfg.cross(cx, cz);
        const Fa = frameAt(cx + nx * 0.34, cz - nz * 1.0, Math.atan2(nx, 0));
        box(mb, Fa, 0, 5.36, -0.03, 1.3, 0.38, 0.04, '#0b0b0b'); plate(nb, Fa, 5.2, cfg.lateral(cx, (bl.z1 + bl.z2) / 2), false);
        if (crossI >= 0) { const Fb = frameAt(cx - nx * 1.0, cz + nz * 0.34, Math.atan2(0, nz)); box(mb, Fb, 0, 5.36, -0.03, 1.3, 0.38, 0.04, '#0b0b0b'); plate(nb, Fb, 5.2, crossI, false); }
      }
    }
    // postes de esquina: AV. 9 DE JULIO + calle que cruza, a 90°, y flecha de mano única
    for (const [x, z] of cfg.poles || []) {
      rod(mb, null, [x, 0, z], [x, 3.4, z], 0.05, '#2b2e30'); cyl(mb, null, x, 0.03, z, 0.14, 0.06, '#2b2e30', G.cyl16);
      const F1 = frameAt(x, z, Math.PI / 2), F2 = frameAt(x, z, 0), crossI = cfg.cross(x, z);
      box(mb, F1, 0, 3.15, 0, 1.28, 0.33, 0.03, '#0b0b0b'); plate(nb, F1, 3.0, 0);
      if (crossI >= 0) { box(mb, F2, 0, 2.78, 0, 1.28, 0.33, 0.03, '#0b0b0b'); plate(nb, F2, 2.63, crossI); }
      box(mb, F1, 0, 2.4, 0, 1.28, 0.33, 0.03, '#0b0b0b'); plate(nb, F1, 2.25, x > 0 ? 10 : 11);
      c.halo; blob(c.b('decal'), x, z, 0.8, 0.8);
    }
  }
  // Rayones de cera y marcas de ruedas cerca de las líneas de juego.
  function buildScuffs(c, lv) {
    const b = c.b('decal'), rnd = rng(hash((lv.id || '') + ':scuff')), surfs = lv.surfaces || [];
    surfs.forEach((sf, si) => {                                              // rejillas de desagüe junto al cordón
      if (sf.type !== 'asphalt' || !sf.rect) return;
      const r = sf.rect, alongZ = (r.z2 - r.z1) > (r.x2 - r.x1);
      const a0 = alongZ ? r.z1 : r.x1, a1 = alongZ ? r.z2 : r.x2;
      for (const e of alongZ ? [r.x1 + 0.6, r.x2 - 0.6] : [r.z1 + 0.6, r.z2 - 0.6]) for (let a = a0 + 6; a < a1 - 3; a += 22) {
        const x = alongZ ? e : a, z = alongZ ? a : e;
        const covered = surfs.some((o, j) => j !== si && (o.type === 'asphalt' ? (o.rect && x > o.rect.x1 && x < o.rect.x2 && z > o.rect.z1 && z < o.rect.z2 && j < si) : j > si && (o.rect ? x > o.rect.x1 - 0.5 && x < o.rect.x2 + 0.5 && z > o.rect.z1 - 0.5 && z < o.rect.z2 + 0.5 : Math.hypot(x - o.circle.x, z - o.circle.z) < o.circle.r + 0.5)));
        if (!covered) dquad(b, frameAt(x, z, alongZ ? Math.PI / 2 : 0), -0.62, -0.46, 0.62, 0.46, DEC.drain, 0.014);
      }
    });
    for (const f of lv.features || []) {
      if (f.type === 'rail' || f.type === 'ledge') {
        const dx = f.x2 - f.x1, dz = f.z2 - f.z1, L = Math.hypot(dx, dz) || 1, rot = Math.atan2(dx, dz);
        for (const sd of [-1, 1]) for (let k = 0; k < 2; k++) {
          const t = 0.25 + k * 0.5 + (rnd() - 0.5) * 0.2, off = sd * ((f.w || 0.1) / 2 + 0.35);
          dquad(b, frameAt(f.x1 + dx * t + Math.cos(rot) * off, f.z1 + dz * t - Math.sin(rot) * off, rot + (rnd() - 0.5) * 0.15), -0.35, -L * 0.18, 0.35, L * 0.18, DEC.tyre, 0.016);
        }
      } else if (f.type === 'ramp') {
        const F = frameAt(f.x, f.z, f.rot || 0);
        for (const zz of [f.len / 2 + 2.5, f.len / 2 + 4.5]) { const p = lp(F, (rnd() - 0.5) * f.w * 0.5, 0, zz); dquad(b, frameAt(p[0], p[2], (f.rot || 0) + (rnd() - 0.5) * 0.4), -0.5, -1.4, 0.5, 1.4, DEC.tyre, 0.016); }
        const p = lp(F, 0, 0, -f.len / 2 - 2.2); dquad(b, frameAt(p[0], p[2], f.rot || 0), -f.w * 0.4, -0.8, f.w * 0.4, 0.8, DEC.wet, 0.015);
      }
    }
  }
  // Caja con aristas redondeadas (bancos, canteros, kioscos).
  const bevCache = new Map();
  function bevelBox(b, M, x, y, z, w, h, d, r, color, ry = 0) {
    if (LITE) return box(b, M, x, y, z, w, h, d, color, ry);
    const key = [w, h, d, r].map(v => v.toFixed(3)).join(':');
    let g = bevCache.get(key);
    if (!g) {
      g = new T.BoxGeometry(w, h, d, 3, 3, 3); const pos = g.attributes.position, nor = g.attributes.normal, p = V3(), core = V3(), n = V3();
      const lim = V3(Math.max(0, w / 2 - r), Math.max(0, h / 2 - r), Math.max(0, d / 2 - r)), low = lim.clone().negate();
      for (let i = 0; i < pos.count; i++) {
        p.fromBufferAttribute(pos, i);
        if (Math.abs(p.x) < w / 2 - 1e-4) p.x = Math.sign(p.x) * lim.x; if (Math.abs(p.y) < h / 2 - 1e-4) p.y = Math.sign(p.y) * lim.y; if (Math.abs(p.z) < d / 2 - 1e-4) p.z = Math.sign(p.z) * lim.z;
        pos.setXYZ(i, p.x, p.y, p.z); core.copy(p).clamp(low, lim); n.subVectors(p, core);
        if (n.lengthSq() > 1e-9) { n.normalize(); p.copy(core).addScaledVector(n, r); pos.setXYZ(i, p.x, p.y, p.z); nor.setXYZ(i, n.x, n.y, n.z); }
      }
      bevCache.set(key, g);
    }
    b.addGeo(g, place(M, x, y, z, 1, 1, 1, ry), color);
  }

  // 1024 x 512: arriba 6 afiches de 170x256; abajo placa (0-512 x 256-384), baranda (512-1024 x 256-320) y plano (0-512 x 384-512)
  const SHOWS = [['LA NOCHE', 'DEL TANGO', '#7a1020', '#f3d27a'], ['COMEDIA', 'DE ENREDOS', '#f2c230', '#1b1b1b'], ['EL GRAN', 'MUSICAL', '#1f3b73', '#ffffff'], ['MAGIA', 'EN VIVO', '#4a1a5c', '#e8b93c'], ['STAND', 'UP', '#111111', '#ff4d5e'], ['ÓPERA', 'ROCK', '#0f5c4d', '#ffffff']];
  function showsUV(kind, i = 0) {
    const r = (x0, y0, x1, y1) => [[x0 / 1024, 1 - y1 / 512], [x1 / 1024, 1 - y1 / 512], [x1 / 1024, 1 - y0 / 512], [x0 / 1024, 1 - y0 / 512]];
    if (kind === 'poster') return r(i * 170, 0, i * 170 + 170, 256);
    if (kind === 'plaque') return r(0, 256, 512, 384);
    if (kind === 'map') return r(0, 384, 512, 512);
    if (kind === 'abierto') return r(512, 320, 768, 384);
    if (kind === 'nueva') return r(512, 384, 1024, 448);
    if (kind === 'skate') return r(512, 448, 1024, 512);
    return r(512, 256, 1024, 320);                                                     // baranda
  }
  function showsAtlas() {
    const tex = canvasTex(1024, 512, (g) => {
      g.clearRect(0, 0, 1024, 512); g.textAlign = 'center'; g.textBaseline = 'middle';
      SHOWS.forEach(([a, b2, bg, fg], i) => {
        const x = i * 170; g.fillStyle = bg; g.fillRect(x, 0, 170, 256);
        const R = rng(31 + i); for (let k = 0; k < 6; k++) { g.fillStyle = `rgba(255,255,255,${0.05 + R() * 0.1})`; g.beginPath(); g.arc(x + R() * 170, 60 + R() * 120, 20 + R() * 40, 0, 7); g.fill(); }
        g.fillStyle = fg; g.beginPath(); g.arc(x + 85, 112, 34, 0, 7); g.fill(); g.fillStyle = bg; g.beginPath(); g.arc(x + 85, 112, 24, 0, 7); g.fill();
        g.fillStyle = fg; g.font = `30px ${FONT}`; g.fillText(a, x + 85, 34, 150); g.fillText(b2, x + 85, 66, 150);
        g.font = 'bold 15px Arial, sans-serif'; g.fillText('JUEVES A DOMINGO', x + 85, 186, 150); g.fillText('21 H', x + 85, 206, 150);
        g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(x + 6, 6, 158, 244);
      });
      // placa de bronce (texto genérico)
      { const gr = g.createLinearGradient(0, 256, 0, 384); gr.addColorStop(0, '#b08a4c'); gr.addColorStop(1, '#7a5a2e'); g.fillStyle = gr; g.fillRect(0, 256, 512, 128);
        g.strokeStyle = '#4e3a1e'; g.lineWidth = 6; g.strokeRect(8, 264, 496, 112); g.fillStyle = '#3e2c14'; g.font = "bold 30px Georgia, 'Times New Roman', serif";
        g.fillText('CIUDAD DE BUENOS AIRES', 256, 300, 470); g.font = "22px Georgia, serif"; g.fillText('OBELISCO · 1936', 256, 340, 470); }
      // baranda de hierro (recorte con alpha)
      g.fillStyle = '#16181a'; g.fillRect(512, 256, 512, 8); g.fillRect(512, 312, 512, 8);
      for (let x = 512; x < 1024; x += 16) g.fillRect(x + 6, 256, 4, 64);
      for (let x = 512; x < 1024; x += 64) { g.beginPath(); g.ellipse(x + 32, 288, 14, 18, 0, 0, 7); g.lineWidth = 4; g.strokeStyle = '#16181a'; g.stroke(); }
      g.fillStyle = '#c0392b'; g.fillRect(516, 324, 248, 56); g.strokeStyle = '#fff'; g.lineWidth = 4; g.strokeRect(522, 330, 236, 44);
      g.fillStyle = '#fff'; g.font = 'bold 34px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ABIERTO', 640, 353, 220);
      g.font = `52px ${FONT}`; g.fillStyle = '#ffffff'; g.fillText('NUEVA COLECCIÓN', 768, 417, 500); g.fillText('SKATEBOARDING', 768, 481, 500);
      // plano de recorrido del Metrobus (genérico)
      g.fillStyle = '#f4f4f0'; g.fillRect(0, 384, 512, 128); g.fillStyle = '#c8322d'; g.fillRect(0, 384, 512, 26);
      g.fillStyle = '#fff'; g.font = 'bold 18px Arial, sans-serif'; g.fillText('METROBUS · RECORRIDO', 256, 398, 480);
      g.strokeStyle = '#c8322d'; g.lineWidth = 8; g.beginPath(); g.moveTo(30, 460); g.lineTo(482, 460); g.stroke();
      ['RETIRO', 'TRIBUNALES', 'OBELISCO', 'AV. DE MAYO', 'CONSTITUCIÓN'].forEach((n, i) => { const x = 40 + i * 108; g.fillStyle = i === 2 ? '#c8322d' : '#fff'; g.beginPath(); g.arc(x, 460, 9, 0, 7); g.fill(); g.strokeStyle = '#333'; g.lineWidth = 3; g.stroke(); g.fillStyle = '#222'; g.font = 'bold 12px Arial, sans-serif'; g.fillText(n, x, 488, 104); });
    }, { text: true });
    tex.wrapS = T.ClampToEdgeWrapping;
    return tex;
  }

  // ---------------------------------------------------------------- Plaza de la República: senderos y canteros de flores
  function buildPlaza(c, lv) {
    const lm = (lv.landmarks || [])[0]; if (!lm) return;
    const grass = (lv.surfaces || []).find(sf => sf.type === 'grass' && sf.circle && Math.hypot(sf.circle.x - lm.x, sf.circle.z - lm.z) < 2);
    if (!grass) return;
    const st = W.surfaceStyles.plaza, tile = st.tile, b = new Builder(), R0 = 7.4, R1 = grass.circle.r - 0.1, wv = 1.1;
    const uvp = (p) => [p[0] / tile, p[2] / tile];
    for (let k = 0; k < 4; k++) {                                               // senderos en diagonal
      const a = Math.PI / 4 + k * Math.PI / 2, ux = Math.cos(a), uz = Math.sin(a), px = -uz, pz = ux;
      const P = (r, o) => [lm.x + ux * r + px * o, 0, lm.z + uz * r + pz * o];
      const A = P(R0, wv), B = P(R0, -wv), Cc = P(R1, -wv), D = P(R1, wv);
      b.quad(A, B, Cc, D, '#ffffff', [uvp(A), uvp(B), uvp(Cc), uvp(D)]);
      for (const o of [wv, -wv]) { const E0 = P(R0, o), E1 = P(R0, o - Math.sign(o) * 0.22), E2 = P(R1, o - Math.sign(o) * 0.22), E3 = P(R1, o); b.quad(o > 0 ? E1 : E0, o > 0 ? E0 : E1, o > 0 ? E3 : E2, o > 0 ? E2 : E3, '#f3eee3', [uvp(E0), uvp(E1), uvp(E2), uvp(E3)]); }
    }
    const mat = c.track(new T.MeshLambertMaterial({ map: c.track(TEX.plaza()), color: st.color, depthWrite: false, side: T.DoubleSide }));
    const mesh = b.build(mat, { renderOrder: -460 }); c.track(mesh.geometry); c.add(mesh);
    // canteros de flores (no sólidos, 0.25 m) entre los senderos + borde de ligustrina baja
    const fb = c.b('flat'), rnd = rng(hash((lv.id || '') + ':flores'));
    for (let k = 0; k < 4; k++) {
      const a0 = k * Math.PI / 2 + 0.28, a1 = (k + 1) * Math.PI / 2 - 0.28 - Math.PI / 2 + Math.PI / 2;
      for (let a = k * Math.PI / 2 + 0.25; a < k * Math.PI / 2 + Math.PI / 2 - 0.25; a += 0.045) for (const rr of [12.2, 12.9, 13.6]) {
        const x = lm.x + Math.cos(a) * rr, z = lm.z + Math.sin(a) * rr;
        fb.addGeo(G.ico0, place(null, x, 0.1, z, 0.26, 0.2, 0.26, a), rr === 12.9 ? pick(rnd, ['#d3202f', '#f2c230', '#f4f1ea', '#9b6bd6']) : '#4f7d3a');
      }
      void a0; void a1;
    }
  }

  const HAZE = new T.Color('#b4b4c2');
  function haze(color, lot) { const d = Math.hypot((lot.x1 + lot.x2) / 2, (lot.z1 + lot.z2) / 2); color.lerp(HAZE, clamp((d - 110) / 380, 0, 0.6)); }
  W.facades.classic = function (c, lot, fr, opts = {}) {
    const rnd = lot.rnd, H = lot.h, lp0 = (look(c.level).palette || {}), pal = (opts.palette === PALETTE.theater ? lp0.theater : null) || opts.palette || lp0.classic || PALETTE.classic;
    const color = jitter(pick(rnd, pal), rnd, 0.02, 0.08, 0.05), base = new T.Color(color).multiplyScalar(0.78);
    if (opts.far) haze(color, lot);
    const fb = c.b(opts.far ? 'farC' : 'facadeC'), sb = c.b(opts.far ? 'farSolid' : 'solid');
    const r = lot, tw = FACADE.classic.tw, th = FACADE.classic.th, g0 = opts.far ? 0 : 4.4;
    if (g0 > 0) rectWalls(sb, r, 0, g0, base);
    rectWalls(fb, r, g0, H, color, tw, th);
    if (opts.far) { sb.floor(r.x1, r.z1, r.x2, r.z2, H, pick(rnd, PALETTE.roofs)); return; }
    const w = r.x2 - r.x1, d = r.z2 - r.z1, cx = (r.x1 + r.x2) / 2, cz = (r.z1 + r.z2) / 2;
    const trim = new T.Color(color).lerp(col('#ffffff'), 0.45);
    box(sb, null, cx, H + 0.05, cz, w + 0.5, 0.5, d + 0.5, trim);                     // cornisa
    box(sb, null, cx, g0 + 0.1, cz, w + 0.3, 0.3, d + 0.3, trim);                     // moldura sobre planta baja
    if (H > 18) box(sb, null, cx, H - 6.9, cz, w + 0.25, 0.22, d + 0.25, trim);
    if (fr && lot.onPlay) for (let y = g0 + 3.4; y < H - 4; y += 6.8) {                          // balcón corrido con baranda
      box(sb, fr.F, 0, y + 0.02, 0.38, fr.L - 0.8, 0.14, 0.76, trim);
      box(sb, fr.F, 0, y - 0.1, 0.36, fr.L - 0.9, 0.1, 0.6, new T.Color(trim).multiplyScalar(0.8));
      for (let x = -(fr.L - 0.8) / 2; x < (fr.L - 0.8) / 2 - 0.01; x += 7.28) { const e = Math.min((fr.L - 0.8) / 2, x + 7.28), q = showsUV('rail'), u1 = q[0][0] + (q[1][0] - q[0][0]) * (e - x) / 7.28; fquad(c.b('shows'), fr.F, x, y + 0.09, e, y + 1.0, 0.75, '#fff', [q[0], [u1, q[1][1]], [u1, q[2][1]], q[3]]); }
      box(c.b('metal'), fr.F, 0, y + 1.02, 0.75, fr.L - 0.8, 0.05, 0.06, '#1c1c1c');
    }
    const roofC = pick(rnd, PALETTE.mansard);
    if (!opts.noMansard && rnd() < 0.7) {
      mansard(sb, { x1: r.x1 - 0.1, z1: r.z1 - 0.1, x2: r.x2 + 0.1, z2: r.z2 + 0.1 }, H + 0.3, H + 3.4, 1.7, roofC, '#77716a');
      for (let x = -fr.L / 2 + 1.8; x < fr.L / 2 - 1; x += 3.6) {                   // buhardillas
        box(sb, fr.F, x, H + 1.5, -0.9, 1.1, 1.5, 1.2, color);
        box(sb, fr.F, x, H + 2.35, -0.9, 1.3, 0.25, 1.4, roofC);
        box(sb, fr.F, x, H + 1.4, -0.28, 0.6, 0.9, 0.05, '#2b3641');
      }
    } else {
      sb.floor(r.x1, r.z1, r.x2, r.z2, H + 0.3, pick(rnd, PALETTE.roofs));
      for (let x = -fr.L / 2 + 0.35; x < fr.L / 2 - 0.2; x += 0.55) box(sb, fr.F, x, H + 0.68, -0.3, 0.13, 0.62, 0.13, trim);   // balaustrada
      box(sb, fr.F, 0, H + 1.03, -0.3, fr.L, 0.12, 0.3, trim);
      if (rnd() < 0.35) {                                                                                       // coronamiento art déco
        const dc = new T.Color(color).lerp(col('#ffffff'), 0.2);
        box(sb, fr.F, 0, H + 1.6, -3.2, fr.L * 0.5, 2.6, 4, dc); box(sb, fr.F, 0, H + 3.6, -3.2, fr.L * 0.3, 1.5, 3, dc); box(sb, fr.F, 0, H + 4.6, -3.2, fr.L * 0.14, 0.9, 2, trim);
        for (let x = -fr.L / 2 + 1.8; x < fr.L / 2 - 1; x += 3.6) box(sb, fr.F, x, (g0 + H) / 2 + 0.5, 0.1, 0.22, H - g0 - 1, 0.2, trim);
      }
      if (rnd() < 0.6) { const tx = cx + (rnd() - 0.5) * 2, tz = cz + (rnd() - 0.5) * 2; cyl(sb, null, tx, H + 1.7, tz, 1.1, 2.4, '#9aa0a3', G.cyl16); cyl(sb, null, tx, H + 2.95, tz, 1.15, 0.12, '#7d8386', G.cyl16); for (const a of [0.8, 2.4, 3.9, 5.5]) rod(c.b('metal'), null, [tx + Math.cos(a) * 0.9, H + 0.3, tz + Math.sin(a) * 0.9], [tx + Math.cos(a) * 0.9, H + 0.6, tz + Math.sin(a) * 0.9], 0.05, '#4b4f52'); }      // tanque de agua
      if (rnd() < 0.45) { const ax = cx + (rnd() - 0.5) * (w - 2), az = cz + (rnd() - 0.5) * (d - 2), mb2 = c.b('metal'); rod(mb2, null, [ax, H + 0.3, az], [ax, H + 4.2, az], 0.035, '#8e9599'); for (const [yy, ll] of [[3.4, 1.2], [3.9, 0.8]]) rod(mb2, null, [ax - ll / 2, H + yy, az], [ax + ll / 2, H + yy, az], 0.02, '#8e9599'); }   // antena
    }
    // cúpula de esquina (Diagonal Norte / Av. de Mayo)
    if (lot.corner && rnd() < 0.65 && !opts.noDome) {
      const bl = lot.block, cxr = lot.front === 'W' ? r.x1 + 3.2 : r.x2 - 3.2;
      const czr = Math.abs(r.z1 - bl.z1) < 0.1 ? r.z1 + 3.2 : r.z2 - 3.2, dc = pick(rnd, ['#6e9c8e', '#5f8f86', '#59636b']);
      cyl(sb, null, cxr, H + 2.0, czr, 2.7, 3.6, trim, G.cyl16);
      sb.addGeo(G.dome, place(null, cxr, H + 3.8, czr, 5.4, 6.2, 5.4), dc);
      cyl(sb, null, cxr, H + 7.3, czr, 0.55, 1.4, trim);
      sb.addGeo(G.cone4, place(null, cxr, H + 8.9, czr, 0.7, 1.9, 0.7), dc);
    }
    shopfront(c, lot, fr, base, rnd);
    if (lot.onPlay && rnd() < 0.16) { const p = lp(fr.F, -fr.L / 2 + 1.2, H + 0.4, 0.35); flagSpots.push({ x: p[0], y: p[1], z: p[2], rot: Math.atan2(fr.n[0], fr.n[1]) }); }
    return color;
  };

  W.facades.theater = function (c, lot, fr) {
    const rnd = lot.rnd;
    W.facades.classic(c, lot, fr, { palette: PALETTE.theater, noDome: rnd() < 0.5 });
    if (!lot.onPlay) return;
    const barCfg = (W.cityLife[c.level.id] || {}).bar;
    if (barCfg && Math.hypot(fr.x - barCfg.x, fr.z - barCfg.z) < barCfg.L / 2 + fr.L / 2) return;   // el bar notable ocupa esa fachada
    if (lot.vansStore) return;                                                        // el local Vans ocupa la planta baja: sin marquesina que le tape el cartel
    const F = fr.F, L = fr.L, sb = c.b('solid'), gb = c.b('glow'), mb = c.b('marquee');
    const mw = Math.min(L * 0.82, 12), word = Math.floor(rnd() * 8);
    box(sb, F, 0, 4.75, 1.3, mw, 0.75, 2.6, '#5a1f22');                               // marquesina
    box(sb, F, 0, 5.2, 1.3, mw + 0.2, 0.12, 2.8, '#c9a24a');
    marqueeFront(mb, F, mw, 4.38, 5.12, 2.62, word);
    const bulb = '#ffe6a3';
    let k = 0;
    for (let x = -mw / 2 + 0.2; x <= mw / 2 - 0.2; x += 0.45, k++) { gb.phase = k * 0.25; box(gb, F, x, 4.33, 2.62, 0.13, 0.13, 0.13, bulb); gb.phase = 0.5 - k * 0.25; box(gb, F, x, 5.17, 2.62, 0.13, 0.13, 0.13, bulb); }
    k = 0; for (let z = 0.3; z <= 2.5; z += 0.45, k++) for (const sx of [-1, 1]) { gb.phase = k * 0.25; box(gb, F, sx * mw / 2, 4.33, z, 0.13, 0.13, 0.13, bulb); }
    gb.phase = LIGHT.steady;
    for (const sx of [-1, 1]) { const p = lp(F, sx * mw / 2, 4.75, 2.65); c.halo(p[0], p[1], p[2], '#ffd27a'); }
    for (const sx of [-1, 1]) {                                                            // afiches de cartelera
      const px = sx * Math.min(L / 2 - 0.9, mw / 2 + 0.2), pi = Math.floor(rnd() * 6);
      box(sb, F, px, 1.85, 0.12, 1.25, 1.85, 0.08, '#2a1a12');
      fquad(c.b('shows'), F, px - 0.55, 1.0, px + 0.55, 2.7, 0.17, '#fff', showsUV('poster', pi));
      box(gb, F, px, 2.82, 0.17, 1.25, 0.05, 0.05, '#ffe6a3'); box(gb, F, px, 0.9, 0.17, 1.25, 0.05, 0.05, '#ffe6a3');
    }
    // cartel vertical luminoso, salvo que choque con un billboard
    const bx = (rnd() < 0.5 ? -1 : 1) * (L / 2 - 1.6);
    _v.set(bx, 10, 1).applyMatrix4(F);
    const clash = (((c.level.decor || {}).billboards || []).concat(shoeAdsFor(c.level), look(c.level).screens || [])).some(bb => Math.hypot(bb.x - _v.x, bb.z - _v.z) < bb.w / 2 + 2.5 && Math.abs(bb.y - 10) < bb.h / 2 + 5);
    if (!clash && lot.h > 16) {
      const hue = pick(rnd, ['#ff5a4e', '#ffd166', '#7ee0ff', '#ff8fd8', '#9dff8a']);
      box(sb, F, bx, 10, 1.05, 0.45, 9, 1.7, '#2b1b1c');
      for (const s of [-1, 1]) {
        box(gb, F, bx + s * 0.24, 10, 1.05, 0.03, 8.2, 0.18, hue);
        for (let y = 6.2; y <= 13.8; y += 1.25) box(gb, F, bx + s * 0.24, y, 1.05, 0.03, 0.55, 1.1, '#fff4d8');
      }
    }
  };

  W.facades.modern = function (c, lot, fr, opts = {}) {
    const rnd = lot.rnd, H = lot.h, color = jitter(pick(rnd, PALETTE.modern), rnd, 0.02, 0.06, 0.05);
    if (opts.far) haze(color, lot);
    const fb = c.b(opts.far ? 'farM' : 'facadeM'), sb = c.b(opts.far ? 'farSolid' : 'solid');
    const r = lot, tw = FACADE.modern.tw, th = FACADE.modern.th;
    if (opts.far) { rectWalls(fb, r, 0, H, color, tw, th); sb.floor(r.x1, r.z1, r.x2, r.z2, H, '#7e8388'); return; }
    const tower = H > 30 && rnd() < 0.55, inset = 1.8;
    const top = tower ? { x1: r.x1 + inset, z1: r.z1 + inset, x2: r.x2 - inset, z2: r.z2 - inset } : r;
    const podH = tower ? Math.round(H * 0.32 / 3.6) * 3.6 + 0.4 : H;
    rectWalls(fb, r, 0, podH, color, tw, th);
    if (tower) { sb.floor(r.x1, r.z1, r.x2, r.z2, podH, '#a7a9a8'); rectWalls(fb, top, podH, H, new T.Color(color).offsetHSL(0, 0, -0.04), tw, th); }
    const cx = (top.x1 + top.x2) / 2, cz = (top.z1 + top.z2) / 2;
    sb.floor(top.x1, top.z1, top.x2, top.z2, H, '#8a8d90');
    box(sb, null, cx, H + 0.3, cz, top.x2 - top.x1 + 0.3, 0.6, top.z2 - top.z1 + 0.3, '#d9dcdc');  // coronamiento
    box(sb, null, cx + (rnd() - 0.5) * 3, H + 1.8, cz + (rnd() - 0.5) * 3, 4, 2.6, 3.4, '#b7b9b8');
    if (rnd() < 0.5) { const tx = cx - 3, tz = cz + 2; cyl(sb, null, tx, H + 1.4, tz, 1.0, 2.2, '#c4c8ca', G.cyl16); } // sala de máquinas
    if (rnd() < 0.5) {
      const mb = c.b('metal'); rod(mb, null, [cx, H + 3, cz], [cx, H + 11, cz], 0.12, '#9aa3a8');
      box(c.b('glow'), null, cx, H + 11.1, cz, 0.35, 0.35, 0.35, '#ff3b30');
    }
    box(sb, fr.F, 0, 4.0, 1.0, fr.L * 0.7, 0.25, 2.0, '#cfd2d1');                    // marquesina de acceso
  };

  // ---------------------------------------------------------------- ciudad de relleno y skyline lejano
  function lattice(ranges, lo, hi, step = 58, width = 52) {
    const out = ranges.slice();
    for (let a = hi + 6; a < FAR; a += step) out.push([a, a + width]);
    for (let a = lo - 6; a > -FAR; a -= step) out.push([a - width, a]);
    return out;
  }
  function buildFiller(c, lv) {
    const bb = levelBounds(lv), blocks = lv.blocks || [];
    const uniq = (arr) => arr.filter((r, i) => arr.findIndex(o => o[0] === r[0] && o[1] === r[1]) === i);
    const cols = lattice(uniq(blocks.map(b => [b.x1, b.x2])), bb.x1, bb.x2), rows = lattice(uniq(blocks.map(b => [b.z1, b.z2])), bb.z1, bb.z2);
    const corridors = (lv.playArea || []).map(r => ((r.x2 - r.x1) < (r.z2 - r.z1)) ? { x1: r.x1 - 1, x2: r.x2 + 1, z1: -1e9, z2: 1e9 } : { x1: -1e9, x2: 1e9, z1: r.z1 - 1, z2: r.z2 + 1 });
    const hit = (a, r) => a.x1 < r.x2 && a.x2 > r.x1 && a.z1 < r.z2 && a.z2 > r.z1;
    const rnd = rng(hash((lv.id || '') + ':filler'));
    for (const [x1, x2] of cols) for (const [z1, z2] of rows) {
      const cell = { x1, x2, z1, z2 };
      if (blocks.some(b => hit({ x1: x1 + 0.5, x2: x2 - 0.5, z1: z1 + 0.5, z2: z2 - 0.5 }, b))) continue;
      if (corridors.some(r => hit(cell, r))) continue;
      if (hit(cell, { x1: bb.x1 + 1, x2: bb.x2 - 1, z1: bb.z1 + 1, z2: bb.z2 - 1 })) continue;
      const dist = Math.hypot((x1 + x2) / 2, (z1 + z2) / 2), mx = (x1 + x2) / 2 + (rnd() - 0.5) * 10, mz = (z1 + z2) / 2 + (rnd() - 0.5) * 10;
      const tall = rnd() < 0.18;
      for (const [a0, a1] of [[x1, mx], [mx, x2]]) for (const [b0, b1] of [[z1, mz], [mz, z2]]) {
        const modern = tall || rnd() < 0.35;
        const h = (tall ? lerp(55, 110, rnd()) : lerp(16, 46, rnd())) * (dist > 300 ? 0.9 : 1);
        const lot = { x1: a0, x2: a1, z1: b0, z2: b1, h, rnd: rng(hash(`${a0}:${b0}`)), front: 'N' };
        (modern ? W.facades.modern : W.facades.classic)(c, lot, null, { far: true });
      }
    }
  }
  function buildSkyline(c, lv) {
    const rnd = rng(hash((lv.id || '') + ':sky')), fogC = new T.Color((lv.theme && lv.theme.fog) || '#e8cdb0');
    const b = new Builder(), N = 150;
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2 + rnd() * 0.02, r = lerp(620, 760, rnd()), w = lerp(18, 46, rnd()), h = rnd() < 0.15 ? lerp(90, 170, rnd()) : lerp(25, 80, rnd());
      if (lv.skySkipX != null && Math.cos(a) * r > lv.skySkipX) continue;   // río o mar de ese lado: sin torres
      const shade = new T.Color('#6f5d5a').lerp(fogC, lerp(0.45, 0.7, rnd()));
      box(b, null, Math.cos(a) * r, h / 2 - 2, Math.sin(a) * r, w, h, w * lerp(0.6, 1.2, rnd()), shade, -a);
    }
    const m = b.build(c.track(new T.MeshBasicMaterial({ vertexColors: true, fog: false })), { cast: false, receive: false });
    m.renderOrder = -900; c.track(m.geometry); c.add(m);
  }

  // ---------------------------------------------------------------- elementos de juego: barandas, canteros, rampas
  const lp = (F, x, y, z) => { _v.set(x, y, z).applyMatrix4(F); return [_v.x, _v.y, _v.z]; };
  function segFrame(f) { const dx = f.x2 - f.x1, dz = f.z2 - f.z1; return { F: frameAt((f.x1 + f.x2) / 2, (f.z1 + f.z2) / 2, Math.atan2(dx, dz)), L: Math.hypot(dx, dz) }; }

  W.featureBuilders = {
    // Baranda / caño de grind: caño redondo pulido, monturas, patas con pie atornillado, tramos pelados por el uso
    // y cinta amarilla y negra en las puntas (se lee de lejos que es «para trucos»).
    rail(c, f) {
      const mb = c.b('metal'), sb = c.b('solid'), { F, L } = segFrame(f), h = f.h, rnd = rng(hash('rail' + f.id));
      const tone = f.color || (/corrientes/i.test(f.id || '') ? '#d3202f' : '#c9d1d6'), r = 0.05, yc = h - r * 0.85;
      rod(mb, F, [0, yc, -L / 2], [0, yc, L / 2], r, tone, G.cyl16);
      if (!LITE) for (let z = -L / 2 + 1.1; z < L / 2 - 1.8; z += 2.4 + rnd() * 2.6) { const l = 0.5 + rnd() * 1.1; rod(mb, F, [0, yc + 0.003, z], [0, yc + 0.003, z + l], r * 1.012, '#f1f4f6', G.cyl16); }
      const nb = LITE ? 2 : 4, bw = 0.1;
      for (const s of [-1, 1]) {
        for (let k = 0; k < nb; k++) rod(mb, F, [0, yc, s * (L / 2 - 0.02 - k * bw)], [0, yc, s * (L / 2 - 0.02 - (k + 1) * bw)], r * 1.07, k % 2 ? '#141414' : '#f5c518', G.cyl16);
        mb.addGeo(G.sphere, place(F, 0, yc, s * L / 2, r * 2.2, r * 2.2, r * 2.2), '#f5c518');
      }
      const n = Math.max(2, Math.ceil(L / 2.6));
      for (let i = 0; i <= n; i++) {
        const z = -L / 2 + 0.22 + (L - 0.44) * i / n, p = lp(F, 0, 0, z), gy = Math.min(0, groundH(c.level, p[0], p[2]));
        rod(mb, F, [0, gy, z], [0, yc - r * 0.5, z], 0.032, '#7d878c');
        box(mb, F, 0, yc - r - 0.008, z, 0.075, 0.03, 0.18, '#98a2a7');
        box(sb, F, 0, gy + 0.02, z, 0.52, 0.04, 0.13, '#565c60');
        if (!LITE) for (const sx of [-1, 1]) cyl(mb, F, sx * 0.21, gy + 0.046, z, 0.02, 0.012, '#dfe4e7', G.cyl6);
      }
      if (h >= 0.85 && !LITE) rod(mb, F, [0, h * 0.46, -L / 2 + 0.22], [0, h * 0.46, L / 2 - 0.22], 0.02, '#8f999e', G.cyl6);
    },
    // Banco de plaza (madera y hierro) o cantero / cordón de hormigón pintado tipo skate, con cantonera de acero encerada.
    ledge(c, f) {
      const sb = c.b('solid'), mb = c.b('metal'), { F, L } = segFrame(f), w = f.w || 0.6, h = f.h, rnd = rng(hash('ledge' + f.id));
      const wood = f.style === 'bench' || /banco/i.test(f.id || '');
      if (wood) {
        const n = Math.max(1, Math.round(L / 2.2)), IRON = '#24262a';
        for (let i = 0; i <= n; i++) {
          const z = -L / 2 + 0.14 + (L - 0.28) * i / n;
          for (const sx of [-1, 1]) { bevelBox(sb, F, sx * (w / 2 - 0.07), (h - 0.06) / 2, z, 0.07, h - 0.06, 0.11, 0.02, IRON); box(sb, F, sx * (w / 2 - 0.07), 0.02, z, 0.14, 0.04, 0.22, '#1a1b1d'); }
          box(sb, F, 0, h - 0.085, z, w - 0.12, 0.05, 0.08, IRON);
          if (!LITE) box(sb, F, 0, h * 0.32, z, w - 0.16, 0.035, 0.05, IRON);
        }
        box(sb, F, 0, h - 0.1, 0, 0.06, 0.05, L - 0.24, '#2c2e31');
        const ns = 5, sw = (w + 0.05) / ns, tones = ['#b27b52', '#a06c45', '#b98558', '#9c6841', '#ad774d'];
        for (let k = 0; k < ns; k++) bevelBox(sb, F, -w / 2 - 0.025 + sw * (k + 0.5), h - 0.02, 0, sw - 0.024, 0.04, L, 0.012, tones[k]);
        for (const sx of [-1, 1]) bevelBox(sb, F, sx * (w / 2 + 0.012), h - 0.1, 0, 0.028, 0.1, L, 0.008, '#8f5f3c');
        for (const sx of [-1, 1]) box(mb, F, sx * (w / 2 + 0.018), h - 0.008, 0, 0.04, 0.028, L + 0.02, '#d2d8db');
        if (!LITE) for (let z = -L / 2 + 0.6; z < L / 2 - 0.3; z += 2.2) for (let k = 0; k < ns; k++) cyl(mb, F, -w / 2 - 0.025 + sw * (k + 0.5), h + 0.001, z, 0.012, 0.004, '#3a3c3f', G.cyl6);
      } else {
        bevelBox(sb, F, 0, (h - 0.08) / 2, 0, w * 0.96, h - 0.08, L, 0.05, '#bdb5a9');
        bevelBox(sb, F, 0, h - 0.04, 0, w + 0.06, 0.08, L + 0.06, 0.03, '#ddd6cc');
        if (!LITE) for (let z = -L / 2 + 2; z < L / 2 - 0.5; z += 2) box(sb, F, 0, h / 2 - 0.045, z, w * 0.97, h - 0.09, 0.02, '#8f887d');
        for (const sx of [-1, 1]) for (let z = -L / 2 + 0.46, k = 0; z < L / 2 - 0.47; z += 1, k++) { const l = Math.min(1, L / 2 - 0.46 - z); box(sb, F, sx * (w / 2 + 0.032), h - 0.046, z + l / 2, 0.012, 0.07, l - 0.012, k % 2 ? '#f2efe8' : '#d3202f'); }
        for (const sx of [-1, 1]) box(mb, F, sx * (w / 2 + 0.022), h - 0.004, 0, 0.05, 0.022, L - 0.9, '#cfd5d8');
      }
      // cera y raspones sobre el borde
      if (!LITE) for (const sx of [-1, 1]) for (let z = -L / 2 + 0.8 + rnd() * 2; z < L / 2 - 2; z += 2.4 + rnd() * 3) { const l = 0.6 + rnd() * 1.2; box(mb, F, sx * (w / 2 + 0.02), h + 0.0085, z + l / 2, 0.05, 0.004, l, rnd() < 0.55 ? '#f6f8f9' : '#62676b'); }
      // cinta amarilla y negra en las puntas
      const nb = LITE ? 2 : 4, bw = 0.1;
      for (const s of [-1, 1]) for (let k = 0; k < nb; k++) box(sb, F, 0, h - 0.036, s * (L / 2 + 0.032 - (k + 0.5) * bw), w + 0.085, 0.1, bw, k % 2 ? '#141414' : '#f5c518');
      // canteros de la plaza: flores al pie del lado de adentro
      if (/plaza/i.test(f.id || '')) {
        const fb = c.b('flat');
        const lm = (c.level.landmarks || [])[0] || { x: 0, z: 0 };
        const pa = lp(F, -(w / 2 + 0.4), 0, 0), pb = lp(F, w / 2 + 0.4, 0, 0);
        const s = Math.hypot(pa[0] - lm.x, pa[2] - lm.z) < Math.hypot(pb[0] - lm.x, pb[2] - lm.z) ? -1 : 1;  // lado del pasto
        for (let z = -L / 2 + 0.6; z < L / 2 - 0.4; z += 0.9) {
          const p = lp(F, s * (w / 2 + 0.32), 0.12, z);
          fb.addGeo(G.ico0, place(null, p[0], p[1], p[2], 0.3, 0.18, 0.3, z), pick(c.rnd, ['#4f7d3a', '#5d8c40', '#c0487a', '#e7b23a', '#d9d2e9']));
        }
      }
    },
    ramp(c, f) {
      const sb = c.b('solid'), mb = c.b('metal'), F = frameAt(f.x, f.z, f.rot || 0), w = f.w, L = f.len, h = f.h, N = 18, hw = w / 2;
      const bank = h >= 1.8 || w > 10, rnd = rng(hash('ramp' + f.id + f.x));
      const fx0 = Math.sin(f.rot || 0), fz0 = Math.cos(f.rot || 0), y0 = groundH(c.level, f.x - fx0 * L / 2, f.z - fz0 * L / 2);   // la rampa arranca a nivel de la calle
      const Y = (t) => W.rampProfile(f, t) + y0 * (1 - (GRD ? GRD.rampK(t) : t)), Z = (t) => -L / 2 + L * t;
      const base = col(bank ? '#c4bcb1' : '#cf9c68'), frame = bank ? '#8f877c' : '#6f4a2c';
      const pB = lp(F, 0, 0, L / 2), yb = Math.min(0, y0, groundH(c.level, pB[0], pB[2])), side = bank ? '#a79f94' : '#b5864f';
      // superficie curva con normales suaves y desgaste en la huella central
      const cols = Math.max(4, Math.round(w / 1.2)), n0 = sb.n, N3 = new T.Matrix3().getNormalMatrix(F), nv = V3();
      for (let i = 0; i <= N; i++) {
        const t = i / N, e = 0.01, dy = (Y(Math.min(1, t + e)) - Y(Math.max(0, t - e))) / ((Math.min(1, t + e) - Math.max(0, t - e)) * L);
        for (let j = 0; j <= cols; j++) {
          const x = hw - w * j / cols, p = lp(F, x, Y(t), Z(t)), wear = 1 - 0.16 * Math.exp(-Math.pow(x / (w * 0.22), 2)) * (0.5 + 0.5 * t) - rnd() * 0.045 - (t < 0.12 ? 0.05 : 0);
          sb.pos.push(p[0], p[1], p[2]); nv.set(0, 1, -dy).applyMatrix3(N3).normalize(); sb.nor.push(nv.x, nv.y, nv.z); sb.uv.push(0, 0);
          sb.col.push(base.r * wear, base.g * wear, base.b * wear); sb.ph.push(-1); sb.n++;
        }
      }
      for (let i = 0; i < N; i++) for (let j = 0; j < cols; j++) { const a = n0 + i * (cols + 1) + j, b = a + 1, d = a + cols + 1; sb.idx.push(a, b, d + 1, a, d + 1, d); }
      // gráfica sobre la superficie: guardas de damero a los costados y franja clara
      const wS = bank ? 0.55 : 0.34, nS = bank ? 12 : 10, stripQ = (xa, xb, ta, tb, hex, up) => sb.quad(lp(F, xb, Y(ta) + up, Z(ta)), lp(F, xa, Y(ta) + up, Z(ta)), lp(F, xa, Y(tb) + up, Z(tb)), lp(F, xb, Y(tb) + up, Z(tb)), hex);
      for (const sx of [-1, 1]) for (let i = 0; i < nS * 2; i++) for (let j = 0; j < 2; j++) {
        const xa = sx > 0 ? hw - 0.06 - (j + 1) * wS / 2 : -hw + 0.06 + j * wS / 2; stripQ(xa, xa + wS / 2, 0.14 + 0.86 * i / (nS * 2), 0.14 + 0.86 * (i + 1) / (nS * 2), (i + j) & 1 ? '#f2efe8' : '#151515', 0.006);
      }
      for (let i = 0; i < N; i++) for (const sx of [-1, 1]) { const xa = sx > 0 ? hw - 0.16 - wS : -hw + 0.1 + wS; stripQ(xa, xa + 0.06, 0.14 + 0.86 * i / N, 0.14 + 0.86 * (i + 1) / N, '#D3202F', 0.006); }
      // logo en el centro, acompañando la curva
      { const lw0 = Math.min(w * 0.42, 4.2), tA = 0.36, tB = Math.min(0.9, tA + lw0 * LOGO_AR / L), uv = signUV(8, 0, LOGO_U), sgb = c.b('signs');
        for (let i = 0; i < 6; i++) { const a = i / 6, b2 = (i + 1) / 6, ta = lerp(tA, tB, a), tb = lerp(tA, tB, b2), mix = (p, q, k) => [lerp(p[0], q[0], k), lerp(p[1], q[1], k)];
          sgb.quad(lp(F, lw0 / 2, Y(ta) + 0.009, Z(ta)), lp(F, -lw0 / 2, Y(ta) + 0.009, Z(ta)), lp(F, -lw0 / 2, Y(tb) + 0.009, Z(tb)), lp(F, lw0 / 2, Y(tb) + 0.009, Z(tb)), '#fff', [mix(uv[0], uv[3], a), mix(uv[1], uv[2], a), mix(uv[1], uv[2], b2), mix(uv[0], uv[3], b2)]); } }
      // juntas de placas
      const sheet = bank ? 3 : 1.2;
      for (let x = -hw + sheet; x < hw - 0.2; x += sheet) for (let i = 0; i < N; i++) sb.quad(lp(F, x + 0.008, Y(i / N) + 0.004, Z(i / N)), lp(F, x - 0.008, Y(i / N) + 0.004, Z(i / N)), lp(F, x - 0.008, Y((i + 1) / N) + 0.004, Z((i + 1) / N)), lp(F, x + 0.008, Y((i + 1) / N) + 0.004, Z((i + 1) / N)), bank ? '#988f83' : '#9c7145');
      // costados: panel que sigue la curva + bastidor (listón superior y montantes)
      for (const sx of [-1, 1]) {
        for (let i = 0; i < N; i++) {
          const a = lp(F, sx * hw, yb, Z(i / N)), b = lp(F, sx * hw, yb, Z((i + 1) / N)), d = lp(F, sx * hw, Y((i + 1) / N), Z((i + 1) / N)), e = lp(F, sx * hw, Y(i / N), Z(i / N));
          if (sx > 0) sb.quad(b, a, e, d, side); else sb.quad(a, b, d, e, side);
          // diseño del costado: canto de multilaminado y franja blanca que sigue la curva
          const t0 = i / N, t1 = (i + 1) / N, xs = sx * (hw + 0.006), band = (f0, f1, hex) => {
            const lo = (t) => y0 + (Y(t) - y0) * f0(t), hi = (t) => y0 + (Y(t) - y0) * f1(t), A = lp(F, xs, lo(t0), Z(t0)), B = lp(F, xs, lo(t1), Z(t1)), C = lp(F, xs, hi(t1), Z(t1)), D = lp(F, xs, hi(t0), Z(t0));
            if (sx > 0) sb.quad(B, A, D, C, hex); else sb.quad(A, B, C, D, hex);
          };
          band(() => 0.9, () => 0.955, '#d9a86c'); band(() => 0.955, () => 1, '#b9824a');
          const wv = (t) => 0.4 + 0.16 * Math.sin(t * 5.2 - 0.9);
          if (t0 >= 0.22) band((t) => wv(t) - 0.06, (t) => wv(t) + 0.08, '#f4f1ea');
          if (t0 >= 0.1) band(() => 0, () => 0.1, bank ? '#8a8379' : '#7c5632');                     // zócalo gastado
        }
        for (let i = 0; i < N; i += 2) rod(mb, F, [sx * (hw + 0.012), Y(i / N) - 0.03, Z(i / N)], [sx * (hw + 0.012), Y((i + 2) / N) - 0.03, Z((i + 2) / N)], 0.028, bank ? '#6f767b' : '#8d959a', G.cyl6);
        for (let t = 0.3; t <= 1.001; t += 0.7 / Math.max(2, Math.round(L / 1.2))) { const y = Y(Math.min(1, t)); box(sb, F, sx * (hw + 0.02), (y + y0) / 2 - 0.01, Z(Math.min(1, t)) - 0.04, 0.05, y - y0 - 0.02, 0.08, frame); }
        box(sb, F, sx * (hw + 0.02), yb + 0.05, L * 0.1, 0.05, 0.1, L * 0.78, frame);
        // estructura a la vista: diagonales, cabezas de tornillo y cinta amarilla y negra junto al labio
        if (!bank) { rod(sb, F, [sx * (hw + 0.022), yb + 0.08, Z(0.42)], [sx * (hw + 0.022), Y(0.98) - 0.1, Z(0.98)], 0.03, frame, G.cyl4); if (L > 2.4) rod(sb, F, [sx * (hw + 0.022), yb + 0.08, Z(0.98)], [sx * (hw + 0.022), Y(0.6) - 0.08, Z(0.6)], 0.026, frame, G.cyl4); }
        if (!LITE) for (let t = 0.2; t <= 0.96; t += 0.6 / Math.max(2, L)) cyl(mb, F, sx * (hw + 0.012), Y(t) - (Y(t) - y0) * 0.075, Z(t), 0.016, 0.02, '#e3e7e9', G.cyl6);
        for (let k = 0; k < (LITE ? 2 : 4); k++) box(sb, F, sx * (hw + 0.02), h - 0.06, L / 2 - 0.06 - k * 0.12, 0.062, 0.13, 0.12, k % 2 ? '#141414' : '#f5c518');
      }
      // superficie: juntas transversales de las placas con su fila de tornillos, huellas de ruedas y raspones cerca del labio
      { const rows = Math.max(2, Math.round(L / 1.2)), dark = bank ? '#8f867a' : '#8f6539';
        for (let k = 1; k < rows; k++) { const t = k / rows, e = 0.012 / L; sb.quad(lp(F, hw * 0.97, Y(t - e) + 0.005, Z(t - e)), lp(F, -hw * 0.97, Y(t - e) + 0.005, Z(t - e)), lp(F, -hw * 0.97, Y(t + e) + 0.005, Z(t + e)), lp(F, hw * 0.97, Y(t + e) + 0.005, Z(t + e)), dark);
          if (!LITE) for (let x = -hw + 0.3; x < hw - 0.2; x += bank ? 1.0 : 0.6) { const tt = t + 0.06 / L, q = 0.022; sb.quad(lp(F, x + q, Y(tt) + 0.007, Z(tt) - q), lp(F, x - q, Y(tt) + 0.007, Z(tt) - q), lp(F, x - q, Y(tt) + 0.007, Z(tt) + q), lp(F, x + q, Y(tt) + 0.007, Z(tt) + q), '#4c4f52'); } }
        if (!LITE) for (let k = 0, m = Math.max(4, Math.round(w * 1.3)); k < m; k++) { const x = (rnd() - 0.5) * w * 0.62, t0 = 0.08 + rnd() * 0.35, t1 = Math.min(0.99, t0 + 0.25 + rnd() * 0.4), ww = 0.025 + rnd() * 0.02, nseg = 4, dx = (rnd() - 0.5) * 0.25;
          for (let i = 0; i < nseg; i++) { const ta = lerp(t0, t1, i / nseg), tb = lerp(t0, t1, (i + 1) / nseg), xa = x + dx * i / nseg, xb = x + dx * (i + 1) / nseg; sb.quad(lp(F, xa + ww, Y(ta) + 0.0075, Z(ta)), lp(F, xa - ww, Y(ta) + 0.0075, Z(ta)), lp(F, xb - ww, Y(tb) + 0.0075, Z(tb)), lp(F, xb + ww, Y(tb) + 0.0075, Z(tb)), bank ? '#6f6a63' : '#6e4d2c'); } }
      }
      // cara trasera con bastidor y damero
      sb.quad(lp(F, -hw, yb, L / 2), lp(F, hw, yb, L / 2), lp(F, hw, h, L / 2), lp(F, -hw, h, L / 2), bank ? '#8f877c' : '#8a6040');
      for (let k = 0, m = Math.max(2, Math.round(w / 1.6)); k <= m; k++) bevelBox(sb, F, -hw + 0.05 + (w - 0.1) * k / m, (h + yb) / 2, L / 2 + 0.03, 0.09, h - yb - 0.05, 0.07, 0.015, frame);
      box(sb, F, 0, yb + 0.06, L / 2 + 0.03, w, 0.12, 0.075, frame); box(sb, F, 0, h * 0.52, L / 2 + 0.03, w, 0.08, 0.072, frame);                 // travesaños de la espalda
      const n = Math.max(4, Math.floor(w / 0.3)), cw = w / n;
      for (let i = 0; i < n; i++) sb.quad(lp(F, -hw + i * cw, h - (i % 2 ? 0.3 : 0.17), L / 2 + 0.07), lp(F, -hw + (i + 1) * cw, h - (i % 2 ? 0.3 : 0.17), L / 2 + 0.07), lp(F, -hw + (i + 1) * cw, h - (i % 2 ? 0.17 : 0.04), L / 2 + 0.07), lp(F, -hw + i * cw, h - (i % 2 ? 0.17 : 0.04), L / 2 + 0.07), '#161616');
      const lh = Math.min(h * 0.45, w * 0.6 * LOGO_AR), lw = lh / LOGO_AR;
      fquad(c.b('signs'), F, -lw / 2, h * 0.14, lw / 2, h * 0.14 + lh, L / 2 + 0.075, '#fff', signUV(8, 0, LOGO_U));
      // caño de acero con tapas y ménsulas en el labio (al ras: no suma altura jugable)
      const cr = bank ? 0.065 : 0.048;
      { const tA = 1 - Math.min(0.2, 0.34 / L), tM = (tA + 1) / 2;
        mb.quad(lp(F, hw * 0.992, Y(tA) + 0.008, Z(tA)), lp(F, -hw * 0.992, Y(tA) + 0.008, Z(tA)), lp(F, -hw * 0.992, Y(tM) + 0.008, Z(tM)), lp(F, hw * 0.992, Y(tM) + 0.008, Z(tM)), '#b9c1c6');
        mb.quad(lp(F, hw * 0.992, Y(tM) + 0.008, Z(tM)), lp(F, -hw * 0.992, Y(tM) + 0.008, Z(tM)), lp(F, -hw * 0.992, Y(1) + 0.008, Z(1)), lp(F, hw * 0.992, Y(1) + 0.008, Z(1)), '#c9d0d4');
        if (!LITE) for (let x = -hw + 0.2; x < hw - 0.1; x += bank ? 0.9 : 0.45) cyl(mb, F, x, Y(tA + 0.25 * (1 - tA)) + 0.011, Z(tA + 0.25 * (1 - tA)), 0.018, 0.006, '#eef1f2', G.cyl6); }
      rod(mb, F, [-hw - 0.03, h - cr * 0.6, L / 2], [hw + 0.03, h - cr * 0.6, L / 2], cr, '#dfe4e7', G.cyl16);
      for (const sx of [-1, 1]) rod(mb, F, [sx * (hw + 0.03), h - cr * 0.6, L / 2], [sx * (hw + 0.045), h - cr * 0.6, L / 2], cr * 1.15, '#8f989d', G.cyl16);
      // chapa metálica de entrada, biselada y con tornillos
      const tp = Math.min(0.16, 0.45 / L);
      for (let i = 0; i < 3; i++) { const a = tp * i / 3, b = tp * (i + 1) / 3; mb.quad(lp(F, hw * 0.985, Y(a) + 0.007, Z(a)), lp(F, -hw * 0.985, Y(a) + 0.007, Z(a)), lp(F, -hw * 0.985, Y(b) + 0.007, Z(b)), lp(F, hw * 0.985, Y(b) + 0.007, Z(b)), '#aab2b7'); }
      for (let x = -hw + 0.25; x < hw - 0.1; x += bank ? 1.1 : 0.5) cyl(mb, F, x, Y(tp * 0.75) + 0.01, Z(tp * 0.75), 0.02, 0.006, '#e6eaec', G.cyl6);
    },
  };
  // Perfil de la rampa (t 0..1): curva compartida con la física (VS_Ground.rampK).
  W.rampProfile = (f, t) => f.h * (GRD ? GRD.rampK(t) : t);
  function buildFeatures(c, lv) {
    for (const f of lv.features || []) { const fn = W.featureBuilders[f.type]; if (fn) fn(c, f); }
  }

  // Calcos de pista en el piso: damero antes de las rampas y chevrons apuntando a barandas y canteros.
  function dquad(b, F, x0, z0, x1, z1, cell, y = 0.02) {
    const u0 = cell / 10 + 0.003, u1 = (cell + 1) / 10 - 0.003;
    b.quad(lp(F, x0, y, z0), lp(F, x0, y, z1), lp(F, x1, y, z1), lp(F, x1, y, z0), '#ffffff', [[u0, 0], [u0, 1], [u1, 1], [u1, 0]]);
  }
  const DEC = { checker: 0, chevron: 1, petals: 2, blob: 3, manhole: 4, edge: 5, tyre: 6, wet: 7, drain: 8, pit: 9 };
  function blob(b, x, z, w, d, rot = 0, y = 0.012) { dquad(b, frameAt(x, z, rot), -w / 2, -d / 2, w / 2, d / 2, DEC.blob, y); }
  function buildAO(c, lv) {
    const b = c.b('decal');
    for (const bl of lv.blocks || []) {                                    // oscurecido al pie de las fachadas
      const sides = [[bl.x1, (bl.z1 + bl.z2) / 2, -Math.PI / 2, bl.z2 - bl.z1], [bl.x2, (bl.z1 + bl.z2) / 2, Math.PI / 2, bl.z2 - bl.z1], [(bl.x1 + bl.x2) / 2, bl.z1, Math.PI, bl.x2 - bl.x1], [(bl.x1 + bl.x2) / 2, bl.z2, 0, bl.x2 - bl.x1]];
      for (const [x, z, rot, L] of sides) dquad(b, frameAt(x, z, rot), -L / 2, 0, L / 2, 1.6, DEC.edge, 0.01);
    }
    for (const k of lv.colliders || []) {
      if (k.model === 'obelisco-base') blob(b, k.x, k.z, 12, 12);
      else if (k.kind === 'box') blob(b, k.x, k.z, (k.w || 1) + 1.4, (k.d || 1) + 1.4, k.rot || 0);
      else blob(b, k.x, k.z, (k.r || 0.3) * 4 + 0.6, (k.r || 0.3) * 4 + 0.6);
    }
    for (const f of lv.features || []) {
      if (f.type === 'ramp') blob(b, f.x, f.z, f.w + 1.2, f.len + 1.4, f.rot || 0);
      else if (f.type === 'ledge') { const { L } = segFrame(f); blob(b, (f.x1 + f.x2) / 2, (f.z1 + f.z2) / 2, (f.w || 0.6) + 0.9, L + 0.8, Math.atan2(f.x2 - f.x1, f.z2 - f.z1)); }
    }
    for (const l of (lv.decor || {}).lamps || []) blob(b, l.x, l.z, 1.3, 1.3);
    for (const k of trafficLightSpots(lv)) blob(b, k.x, k.z, 1, 1);
    for (const ad of shoeAdsFor(lv)) if (ad.pole) blob(b, ad.x - Math.sin(ad.rot || 0) * 0.35, ad.z - Math.cos(ad.rot || 0) * 0.35, 2.2, 2.2);
    // tapas de registro sobre el asfalto (fuera de plazas y piezas)
    const rnd = rng(hash((lv.id || '') + ':mh')), surfs = lv.surfaces || [];
    surfs.forEach((sf, si) => {
      if (sf.type !== 'asphalt' || !sf.rect) return;
      const r = sf.rect, n = Math.min(14, Math.floor((r.x2 - r.x1) * (r.z2 - r.z1) / 450));
      for (let i = 0; i < n; i++) {
        const x = lerp(r.x1 + 2, r.x2 - 2, rnd()), z = lerp(r.z1 + 2, r.z2 - 2, rnd());
        const covered = surfs.some((o, j) => j > si && o.type !== 'asphalt' && (o.rect ? x > o.rect.x1 - 1 && x < o.rect.x2 + 1 && z > o.rect.z1 - 1 && z < o.rect.z2 + 1 : Math.hypot(x - o.circle.x, z - o.circle.z) < o.circle.r + 1));
        const near = (lv.features || []).some(f => Math.hypot(x - (f.x != null ? f.x : (f.x1 + f.x2) / 2), z - (f.z != null ? f.z : (f.z1 + f.z2) / 2)) < 8);
        if (!covered && !near) dquad(b, frameAt(x, z, rnd() * 6), -0.45, -0.45, 0.45, 0.45, DEC.manhole, 0.014);
      }
      const along = (r.z2 - r.z1) > (r.x2 - r.x1) ? 0 : Math.PI / 2;
      for (let i = 0; i < n + 4; i++) {                                     // marcas de frenadas y charcos
        const x = lerp(r.x1 + 3, r.x2 - 3, rnd()), z = lerp(r.z1 + 3, r.z2 - 3, rnd());
        const covered = surfs.some((o, j) => j > si && o.type !== 'asphalt' && (o.rect ? x > o.rect.x1 - 1 && x < o.rect.x2 + 1 && z > o.rect.z1 - 1 && z < o.rect.z2 + 1 : Math.hypot(x - o.circle.x, z - o.circle.z) < o.circle.r + 1));
        if (covered) continue;
        if (i % 3) dquad(b, frameAt(x, z, along + (rnd() - 0.5) * 0.3), -0.9, -3.5, 0.9, 3.5, DEC.tyre, 0.013);
        else { const w = 2 + rnd() * 3; dquad(b, frameAt(x, z, rnd() * 3), -w, -w * 0.7, w, w * 0.7, DEC.wet, 0.0125); }
      }
    });
  }
  function buildHints(c, lv) {
    const b = c.b('decal');
    for (const f of lv.features || []) {
      if (f.type === 'ramp') {
        const F = frameAt(f.x, f.z, f.rot || 0), w = f.w, z0 = -f.len / 2;
        const n = Math.max(1, Math.round(w / 1.2)), cw = w / n;
        for (let i = 0; i < n; i++) dquad(b, F, -w / 2 + i * cw, z0 - 1.5, -w / 2 + (i + 1) * cw, z0 - 0.3, DEC.checker);
        for (const d of [3.4, 6.2]) dquad(b, F, -0.8, z0 - d - 1.6, 0.8, z0 - d, 1);
      } else if (f.type === 'rail' || f.type === 'ledge') {
        const dx = f.x2 - f.x1, dz = f.z2 - f.z1, L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
        // chevrons en cada punta apuntando hacia la pieza
        for (const [px, pz, s] of [[f.x1, f.z1, 1], [f.x2, f.z2, -1]]) {
          for (const d of [2.2, 4.4]) {
            const F = frameAt(px - ux * s * d, pz - uz * s * d, Math.atan2(ux * s, uz * s));
            dquad(b, F, -0.6, -0.6, 0.6, 0.6, 1);
          }
        }
      }
    }
  }

  // ---------------------------------------------------------------- modelos de colliders
  const LIVERIES = [
    ['#1f6fb2', '#f2c230', '#f4efe4'], ['#2e8b57', '#ffd23f', '#f6f1e7'], ['#c0392b', '#f4d03f', '#fbf6ea'],
    ['#6c3483', '#f39c12', '#f8f4ec'], ['#0f7c80', '#ff7043', '#f7f2e6'],
  ];
  // Colectivo porteño clásico (mira a +Z): pollera, franja, ventanas con parantes, techo crema y cartel de recorrido.
  W.models.colectivo = function (c, k) {
    const F = frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), gb = c.b('glow'), mb = c.b('metal');
    const w = k.w || 2.6, d = k.d || 12, rnd = rng(hash(`bus${k.x}:${k.z}`)), [lo, st, up] = pick(rnd, LIVERIES);
    box(sb, F, 0, 0.45, 0, w - 0.12, 0.4, d - 0.25, '#2b2d2f');                      // pollera
    box(sb, F, 0, 1.05, 0, w, 0.95, d, lo);                                           // carrocería baja
    box(sb, F, 0, 1.58, 0, w + 0.02, 0.16, d + 0.02, st);                             // franja
    box(sb, F, 0, 1.7, 0, w + 0.025, 0.05, d + 0.025, '#d3202f');
    box(sb, F, 0, 2.2, 0, w - 0.05, 0.95, d - 0.3, '#24313a');                        // vidrios
    for (let z = -d / 2 + 0.9; z < d / 2 - 0.5; z += 1.25) box(sb, F, 0, 2.2, z, w + 0.01, 0.95, 0.12, up);
    box(sb, F, 0, 2.93, 0, w, 0.55, d, up);                                           // parte alta
    box(sb, F, 0, 3.23, 0, w - 0.25, 0.1, d - 0.7, '#f7f4ee');                        // techo
    box(sb, F, 0, 3.32, -d / 4, 1.2, 0.18, 1.6, '#d9d6cf');                           // equipo de techo
    // frente
    box(sb, F, 0, 2.15, d / 2 + 0.01, w - 0.25, 1.15, 0.05, '#1d272e');
    const route = Math.floor(rnd() * 3), sg = c.b('signs');
    box(sb, F, 0, 2.95, d / 2 + 0.02, w - 0.5, 0.4, 0.04, '#111');
    fquad(sg, F, -(w - 0.6) / 2, 2.79, (w - 0.6) / 2, 3.11, d / 2 + 0.045, '#fff', signUV(1 + route));   // cartel de recorrido
    for (const s of [-1, 1]) {
      box(gb, F, s * (w / 2 - 0.35), 0.85, d / 2 + 0.02, 0.32, 0.2, 0.04, '#fff3cf');  // faros
      box(sb, F, s * (w / 2 - 0.35), 1.25, d / 2 + 0.03, 0.4, 0.06, 0.03, st);        // fileteado
      rod(mb, F, [s * (w / 2), 2.6, d / 2 - 0.1], [s * (w / 2 + 0.35), 2.4, d / 2 + 0.25], 0.025, '#333');
      box(sb, F, s * (w / 2 + 0.36), 2.15, d / 2 + 0.25, 0.08, 0.38, 0.22, '#222');
      box(gb, F, s * (w / 2 - 0.3), 0.95, -d / 2 - 0.02, 0.25, 0.3, 0.04, '#ff3b30');  // luces traseras
    }
    box(sb, F, 0, 0.55, d / 2 + 0.06, w, 0.3, 0.14, '#3b3d3f'); box(sb, F, 0, 0.55, -d / 2 - 0.06, w, 0.3, 0.14, '#3b3d3f');
    if (detailLevel(c) > 1) {
      for (const z of [d / 2 - 2.4, -d / 2 + 2.9]) for (const s of [-1, 1]) { box(sb, F, s * (w / 2 + 0.004), 0.55, z, 0.02, 1.08, 1.24, '#0d0e0f'); box(sb, F, s * (w / 2 + 0.005), 1.08, z, 0.02, 0.07, 1.34, '#2b2d2f'); }  // pasarruedas
      for (const s of [-1, 1]) { for (let i = 0; i < 6; i++) { const a = i / 6 * 6.2832, y = 0.5 + Math.sin(a) * 0.17, zz = Math.cos(a) * 0.17; for (const z of [d / 2 - 2.4, -d / 2 + 2.9]) box(mb, F, s * (w / 2 + 0.02), y, z + zz, 0.03, 0.05, 0.05, '#e2e6e8'); } }       // tuercas de la llanta
      box(sb, F, 0, 0.5, d / 2 + 0.15, 0.55, 0.16, 0.02, '#ecebe4'); box(sb, F, 0, 0.5, -d / 2 - 0.15, 0.55, 0.16, 0.02, '#ecebe4');                                  // patentes (sin texto)
      for (const s of [-1, 1]) { box(gb, F, s * (w / 2 - 0.1), 0.63, d / 2 + 0.145, 0.16, 0.08, 0.02, '#ffb43a'); box(sb, F, s * (w / 2 - 0.5), 0.68, d / 2 + 0.145, 0.5, 0.04, 0.02, '#1b1c1d'); }
      box(sb, F, w / 2 - 0.62, 1.4, d / 2 - 0.05, 0.03, 1.8, 0.05, '#15191c'); box(sb, F, w / 2 + 0.005, 1.15, d / 2 - 1.1, 0.02, 1.7, 0.9, '#1d272e');                    // puerta delantera
      for (const sx of [-0.45, 0.45]) { rod(mb, F, [sx, 2.85, d / 2 + 0.02], [sx + 0.28, 1.75, d / 2 + 0.03], 0.012, '#15191c', G.cyl6); }                          // limpiaparabrisas
    }
    box(sb, F, 0, 1.0, d / 2 + 0.02, w * 0.6, 0.05, 0.03, '#2f9e5b'); box(sb, F, 0, 1.08, d / 2 + 0.02, w * 0.5, 0.05, 0.03, '#ffffff');
    for (const s of [-1, 1]) {                                                       // chapa con el número de línea
      const Fs = new T.Matrix4().multiplyMatrices(F, frameAt(s * (w / 2 + 0.03), d / 2 - 1.4, s * Math.PI / 2));
      fquad(sg, Fs, -0.55, 2.68, 0.55, 3.02, 0, '#fff', signUV(4 + route, 0.33, 0.67));
    }
    fquad(sg, new T.Matrix4().multiplyMatrices(F, frameAt(0, -d / 2 - 0.04, Math.PI)), -0.5, 2.7, 0.5, 3.04, 0, '#fff', signUV(4 + route, 0.33, 0.67));
    for (const z of [d / 2 - 2.4, -d / 2 + 2.9]) {
      rod(sb, F, [-w / 2 + 0.05, 0.5, z], [w / 2 - 0.05, 0.5, z], 0.5, '#1c1c1c', G.cyl16);
      rod(mb, F, [-w / 2 - 0.0, 0.5, z], [w / 2 + 0.0, 0.5, z], 0.24, '#b9bec1');
    }
  };
  // Kiosco de diarios: chapa verde, revistas colgadas y toldo
  W.models.kiosco = function (c, k) {
    const F = frameAt(k.x, k.z, k.rot || 0), sb = c.b('solid'), w = k.w || 2.4, d = k.d || 2.2, rnd = rng(hash(`k${k.x}:${k.z}`));
    const kl = look(c.level).kiosco || {};
    bevelBox(sb, F, 0, 1.15, 0, w, 2.3, d, 0.07, kl.body || '#2f5d3a');
    bevelBox(sb, F, 0, 2.42, 0, w + 0.7, 0.14, d + 0.7, 0.05, kl.roof || '#1f3d27');
    box(sb, F, 0, 2.75, d / 2 + 0.05, w + 0.2, 0.45, 0.1, '#f1e6c8');
    fquad(c.b('signs'), F, -(w + 0.2) / 2, 2.53, (w + 0.2) / 2, 2.97, d / 2 + 0.105, '#fff', signUV(0));   // cartel fileteado
    box(sb, F, 0, 2.2, d / 2 + 0.55, w + 0.5, 0.06, 1.0, kl.awning || '#c0392b', 0, 0.3);
    if (detailLevel(c) > 1) {                                                                            // toldo con borde grueso y festón, postes y zócalo
      const ac = new T.Color(col(kl.awning || '#c0392b')).multiplyScalar(0.82);
      box(sb, F, 0, 2.06, d / 2 + 1.03, w + 0.5, 0.11, 0.05, ac, 0, 0.3);
      for (let i = 0, m = Math.round((w + 0.5) / 0.3); i < m; i++) sb.tri(lp(F, -(w + 0.5) / 2 + i * (w + 0.5) / m, 2.02, d / 2 + 1.04), lp(F, -(w + 0.5) / 2 + (i + 1) * (w + 0.5) / m, 2.02, d / 2 + 1.04), lp(F, -(w + 0.5) / 2 + (i + 0.5) * (w + 0.5) / m, 1.9, d / 2 + 1.05), i % 2 ? '#f1e6c8' : ac);
      for (const sx of [-1, 1]) rod(c.b('metal'), F, [sx * (w / 2 + 0.2), 0, d / 2 + 1.0], [sx * (w / 2 + 0.2), 2.1, d / 2 + 1.0], 0.025, '#7b8286', G.cyl6);
      box(sb, F, 0, 0.06, 0, w + 0.1, 0.12, d + 0.1, '#23332a');
    }
    const mags = ['#e74c3c', '#f1c40f', '#3498db', '#ecf0f1', '#9b59b6', '#1abc9c', '#e67e22', '#2c3e50'];
    for (const face of [0, Math.PI / 2, -Math.PI / 2]) {
      const Fm = new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(face)), half = face === 0 ? d / 2 : w / 2, span = face === 0 ? w : d;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) box(sb, Fm, -span / 2 + 0.28 + i * (span - 0.5) / 4, 0.7 + j * 0.52, half + 0.03, 0.34, 0.44, 0.03, pick(rnd, mags));
    }
    // póster cuadrado en el dorso (foto oficial si está)
    const kp = W.kioscoPosters || [], url = kp.length ? kp[(kioscoCount++) % kp.length] : null;
    const pm = c.track(new T.MeshBasicMaterial({ toneMapped: false, map: photoTex(c, 256, 256, (g, cw, ch, img) => {
      g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, cw, ch);
      if (img) { g.fillStyle = '#ece4d6'; g.fillRect(10, 10, cw - 20, ch - 52); fitImage(g, img, 10, 10, cw - 20, ch - 52); }
      else drawVansLogo(g, 28, 70, 200);
      if (img) drawVansLogo(g, cw - 96, 16, 80, { fg: 'black' });
      g.fillStyle = '#0d0d0d'; g.fillRect(0, ch - 52, cw, 20); g.fillStyle = '#ffffff'; g.font = 'bold 16px Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(SITE, cw / 2, ch - 42);
      for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0d0d0d' : '#f5f5f0'; g.fillRect(i * 16, ch - 32 + j * 16, 16, 16); }
      g.strokeStyle = '#D3202F'; g.lineWidth = 8; g.strokeRect(4, 4, cw - 8, ch - 8);
    }, url) }));
    const pq = new T.Mesh(c.track(new T.PlaneGeometry(1.5, 1.5)), pm);
    pq.position.copy(V3(...lp(F, 0, 1.25, -d / 2 - 0.03))); pq.rotation.y = (k.rot || 0) + Math.PI; c.add(pq);
  };
  let kioscoCount = 0;
  W.models.bolardo = function (c, k) {
    const sb = c.b('solid'), r = k.r || 0.25, h = k.h || 1;
    cyl(sb, null, k.x, h / 2, k.z, r, h, '#55595c', G.cyl16);
    cyl(sb, null, k.x, h * 0.78, k.z, r + 0.01, 0.12, '#f2c230', G.cyl16);
    sb.addGeo(G.dome, place(null, k.x, h, k.z, r * 2, r * 0.9, r * 2), '#55595c');
    if (detailLevel(c) > 1) { cyl(sb, null, k.x, 0.03, k.z, r + 0.07, 0.06, '#3f4346', G.cyl16); cyl(sb, null, k.x, h * 0.9, k.z, r + 0.012, 0.05, '#e8e6df', G.cyl16); }
  };
  W.models['obelisco-base'] = function () { /* lo dibuja el landmark */ };
  W.models.none = function () {}; // collider invisible: la geometría ya la dibuja otra parte del mundo
  W.models.generic = function (c, k) {
    const sb = c.b('solid');
    if (k.kind === 'circle') cyl(sb, null, k.x, (k.h || 1) / 2, k.z, k.r || 0.5, k.h || 1, '#8b8680');
    else box(sb, null, k.x, (k.h || 1) / 2, k.z, k.w || 1, k.h || 1, k.d || 1, '#8b8680', k.rot || 0);
  };
  // Paradas de Metrobus: techo largo sobre las barandas con id "-mb-"
  const mbRoofY = (x) => 3.75 + 0.8 * Math.min(1, Math.abs(x) / 3.85);   // techo en V: baja al eje, sube hacia los bordes
  W.models.metrobus = function (c, f) {
    const { F, L } = segFrame(f), sb = c.b('solid'), mb = c.b('metal'), fb = c.b('flat'), half = 3.3, H = 3.7, hw = 3.85, Lz = L / 2 + 0.75, ST = '#2e343a', ST2 = '#23282c', yC = mbRoofY(0), yE = mbRoofY(hw);
    for (const s of [-1, 1]) {
      const P = (x, y, z) => lp(F, s * x, y, z);
      sb.quad(P(0, yC, -Lz), P(0, yC, Lz), P(hw, yE, Lz), P(hw, yE, -Lz), ST); sb.quad(P(hw, yE, -Lz), P(hw, yE, Lz), P(0, yC, Lz), P(0, yC, -Lz), ST);
      sb.quad(P(0, yC - 0.1, -Lz), P(hw, yE - 0.1, -Lz), P(hw, yE - 0.1, Lz), P(0, yC - 0.1, Lz), '#3b4147'); sb.quad(P(0, yC - 0.1, Lz), P(hw, yE - 0.1, Lz), P(hw, yE - 0.1, -Lz), P(0, yC - 0.1, -Lz), '#3b4147');
      box(sb, F, s * hw, yE - 0.1, 0, 0.1, 0.34, Lz * 2, ST2);
      fquad(c.b('signs'), new T.Matrix4().multiplyMatrices(F, frameAt(s * (hw + 0.06), 0, s * Math.PI / 2)), -3, yE - 0.33, 3, yE + 0.05, 0, '#fff', signUV(7));
      for (let z = -L / 2; z <= L / 2 + 0.01; z += L / Math.max(1, Math.round(L / 7))) rod(mb, F, [s * half, 0, z], [s * half, mbRoofY(half) - 0.05, z], 0.06, ST2);
    }
    for (let z = -L / 2; z <= L / 2 + 0.01; z += L / Math.max(1, Math.round(L / 7))) rod(mb, F, [0, 0, z], [0, yC, z], 0.13, ST2);          // columnas centrales
    const Q4 = (x0, z0, x1, z1, y, cc) => { fb.quad(lp(F, x0, y, z0), lp(F, x0, y, z1), lp(F, x1, y, z1), lp(F, x1, y, z0), cc); fb.quad(lp(F, x1, y, z0), lp(F, x1, y, z1), lp(F, x0, y, z1), lp(F, x0, y, z0), cc); };
    Q4(-half, -L / 2, half, L / 2, 0.03, '#33383c'); Q4(-0.3, -L / 2, 0.3, L / 2, 0.035, '#474d52');                                     // solado oscuro con guia podotactil
    Q4(-half, -L / 2, -half + 0.35, L / 2, 0.04, '#e3b21f'); Q4(half - 0.35, -L / 2, half, L / 2, 0.04, '#e3b21f');                       // borde amarillo
    for (const e of [-1, 1]) {
      box(sb, F, half - 0.2, H + 0.75, e * (L / 2 + 0.4), 0.16, 1.2, 1.6, ST2);
      for (const sd of [-1, 1]) {
        const Fp = new T.Matrix4().multiplyMatrices(F, frameAt(half - 0.2 + sd * 0.085, e * (L / 2 + 0.4), sd * Math.PI / 2)), sg = c.b('signs');
        fquad(sg, Fp, -0.75, H + 0.48, 0.75, H + 1.32, 0.005, '#fff', signUV(8, 0, LOGO_U));
        fquad(sg, Fp, -0.75, H + 0.25, 0.75, H + 0.44, 0.005, '#fff', signUV(9));
      }
    }
  };
  // Paneles de vidrio + banco + validador en dos tramos de 4 m del lado exterior de cada parada (SÓLIDOS: ver W.stationSolids).
  function stationSegments(f) {
    const { F, L } = segFrame(f), half = 3.3, pa = lp(F, half, 0, 0), pb = lp(F, -half, 0, 0);
    const sd = Math.abs(pa[0]) > Math.abs(pb[0]) ? 1 : -1;
    return { F, L, half, sd, segs: [-L / 4, L / 4] };
  }
  W.stationSolids = (lv) => {
    const out = [];
    for (const f of (lv || level || {}).features || []) if (f.type === 'rail' && /(^|-)mb(-|$)|metrobus/i.test(f.id || '')) {
      const { F, half, sd, segs } = stationSegments(f);
      for (const zc of segs) { const p = lp(F, sd * (half - 0.3), 0, zc); out.push({ kind: 'box', x: +p[0].toFixed(2), z: +p[2].toFixed(2), w: 0.9, d: 4.0, h: 2.4, rot: Math.atan2(f.x2 - f.x1, f.z2 - f.z1) }); }
    }
    return out;
  };
  function metrobusExtra(c, f) {
    const { F, L, half, sd, segs } = stationSegments(f), sb = c.b('solid'), mb = c.b('metal'), gl = c.b('glass'), gb = c.b('glow'), sh = c.b('shows'), H = 3.7;
    for (let z = -L / 2; z <= L / 2 + 0.01; z += 3.5) for (const s3 of [-1, 1]) rod(mb, F, [0, mbRoofY(0) - 0.3, z], [s3 * half, mbRoofY(half) - 0.12, z], 0.045, '#23282c');   // tensores en V
    for (const s2 of [-1, 1]) box(mb, F, s2 * (half + 0.42), mbRoofY(half + 0.42) - 0.3, 0, 0.12, 0.1, L + 1.5, '#23282c');                // canaletas
    for (const zc of segs) {
      box(gl, F, sd * half, 1.35, zc, 0.04, 2.1, 4.0, '#4a5862');
      for (const y of [0.28, 2.42]) box(mb, F, sd * half, y, zc, 0.07, 0.07, 4.0, '#2a2f33');
      for (const z of [-2, 2]) box(mb, F, sd * half, 1.35, zc + z, 0.08, 2.2, 0.08, '#2a2f33');
      bevelBox(sb, F, sd * (half - 0.38), 0.46, zc - 0.3, 0.42, 0.06, 3.0, 0.02, '#c9cfd3');                            // banco
      for (const z of [-1.2, 1.2]) box(mb, F, sd * (half - 0.38), 0.22, zc - 0.3 + z, 0.36, 0.44, 0.06, '#2a2f33');
      if (detailLevel(c) > 1) {                                                                          // respaldo, listones, parantes del vidrio y zócalo
        box(sb, F, sd * (half - 0.2), 0.92, zc - 0.3, 0.06, 0.44, 2.9, '#c9cfd3'); for (const z of [-1.2, 1.2]) box(mb, F, sd * (half - 0.26), 0.7, zc - 0.3 + z, 0.05, 0.5, 0.05, '#2a2f33');
        for (const z of [-0.95, -0.3, 0.35, 1.0]) box(mb, F, sd * (half - 0.37), 0.495, zc - 0.3 + z, 0.36, 0.02, 0.02, '#8a9399');
        box(mb, F, sd * half, 0.12, zc, 0.09, 0.24, 4.0, '#23282c');
      }
      box(sb, F, sd * (half - 0.32), 0.62, zc + 1.6, 0.22, 1.24, 0.16, '#2a2d30');                                       // validador
      box(gb, F, sd * (half - 0.32) - sd * 0.12, 1.08, zc + 1.6, 0.02, 0.16, 0.12, '#58d68d');
      const Fp = new T.Matrix4().multiplyMatrices(F, frameAt(sd * (half - 0.03), zc - 1.0, -sd * Math.PI / 2));
      fquad(sh, Fp, -0.8, 1.2, 0.8, 2.2, 0, '#fff', showsUV('map'));                                                      // plano de recorrido
    }
  }
  function buildColliders(c, lv) {
    for (const k of lv.colliders || []) (W.models[k.model] || W.models.generic)(c, k);
    for (const f of lv.features || []) if (f.type === 'rail' && /(^|-)mb(-|$)|metrobus/i.test(f.id || '')) { W.models.metrobus(c, f); metrobusExtra(c, f); }
  }

  // ---------------------------------------------------------------- landmarks
  let hero = { x: 0, z: 0, h: 60 };
  // Obelisco de Buenos Aires: 67,5 m, base de 6,8 m, fuste piramidal cuadrado, piramidión y ventanita arriba.
  W.landmarks.obelisco = function (c, lm) {
    const F0 = frameAt(lm.x, lm.z, lm.rot || 0), b = c.b('obelisco'), mb = c.b('metal'), gb = c.b('glow');
    const H = 67.5, y0 = 0.75, a0 = 3.4, yTop = 63.6, a1 = 1.75;
    box(b, F0, 0, 0.25, 0, 7.5, 0.5, 7.5, '#c7beae');
    box(b, F0, 0, 0.62, 0, 7.05, 0.25, 7.05, '#d8cfbf');
    for (let k = 0; k < 4; k++) {                                                        // placas con inscripción
      const Fk = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(k * Math.PI / 2)), hz = lerp(3.4, 1.75, (2.2 - 0.75) / (63.6 - 0.75));
      box(c.b('metal'), Fk, 0, 2.2, hz + 0.02, 1.9, 1.15, 0.06, '#6e5230');
      fquad(c.b('shows'), Fk, -0.88, 1.68, 0.88, 2.72, hz + 0.055, '#fff', showsUV('plaque'));
      box(b, Fk, 0, 0.5, 3.76, 1.2, 0.3, 0.02, '#7b5a34');
    }
    const half = (y) => lerp(a0, a1, (y - y0) / (yTop - y0));
    const N = 16;
    for (let k = 0; k < 4; k++) {
      const F = new T.Matrix4().multiplyMatrices(F0, new T.Matrix4().makeRotationY(k * Math.PI / 2));
      for (let i = 0; i < N; i++) {
        const ya = lerp(y0, yTop, i / N), yb = lerp(y0, yTop, (i + 1) / N), ha = half(ya), hb = half(yb);
        const ta = 0.82 + 0.18 * Math.min(1, ya / 25), tb = 0.82 + 0.18 * Math.min(1, yb / 25), tone = i % 2 ? ((look(c.level).obelisco || [])[0] || '#f0eadf') : ((look(c.level).obelisco || [])[1] || '#ece5d8');
        const ca = new T.Color(tone).multiplyScalar(ta), cb = new T.Color(tone).multiplyScalar(tb);
        b.quad(lp(F, -ha, ya, ha), lp(F, ha, ya, ha), lp(F, hb, yb, hb), lp(F, -hb, yb, hb), null, [[-ha / 3.4, ya / 4.8], [ha / 3.4, ya / 4.8], [hb / 3.4, yb / 4.8], [-hb / 3.4, yb / 4.8]], [ca, ca, cb, cb]);
      }
      b.tri(lp(F, -a1, yTop, a1), lp(F, a1, yTop, a1), lp(F, 0, H, 0), '#f3eee4');
      const yw = 61.3, hw = half(yw);
      box(b, F, 0, yw, hw - 0.04, 0.75, 1.15, 0.14, '#2a2622');                       // ventanita
      box(b, F, 0, yw - 0.65, hw + 0.01, 1.0, 0.1, 0.12, '#f6f1e8');
    }
    rod(mb, F0, [0, H - 0.2, 0], [0, H + 1.6, 0], 0.045, '#6c7275');                   // pararrayos
    gb.phase = LIGHT.beacon; box(gb, F0, 0, H + 0.05, 0, 0.34, 0.28, 0.34, '#ff4136'); gb.phase = LIGHT.steady;   // baliza
    { const p = lp(F0, 0, H + 0.1, 0); beaconPos = p; }
    hero = { x: lm.x, z: lm.z, h: H };
  };
  function buildLandmarks(c, lv) {
    hero = { x: 0, z: 0, h: 40 };
    for (const lm of lv.landmarks || []) {
      const fn = W.landmarks[lm.id];
      if (fn) { c.hero = null; fn(c, lm); if (c.hero) hero = c.hero; } else console.warn('[VS_World] landmark sin builder:', lm.id);
    }
  }

  // ---------------------------------------------------------------- árboles (instanciados), faroles, carteles
  W.trees.jacaranda = { trunk: '#6b5446', canopy: ['#8d6bc8', '#a07fd8', '#7a5bb8', '#b494e0', '#9a76d0'], height: 4.0, spread: 2.3, petals: true };
  W.trees.tipa = { trunk: '#6e5a45', canopy: ['#7c9a3e', '#8fae48', '#6d8a36', '#a5b84f'], height: 4.8, spread: 3.0 };
  W.trees.default = { trunk: '#6a5848', canopy: ['#5f8f3e', '#6fa04a', '#4f7d35'], height: 4.2, spread: 2.4 };
  W.trees.lapacho = W.trees.lapacho || { trunk: '#6b5446', canopy: ['#e690b8', '#f2a6c8', '#d9729f', '#f6bcd6', '#e27eaa'], height: 4.2, spread: 2.4 };
  W.trees['palo-borracho'] = { trunk: '#7d8a66', canopy: ['#7fa05a', '#8db062', '#6f9450', '#e8a6c4'], height: 5.2, spread: 3.0, girth: 2.1, flat: 0.55 };   // tronco en botella, copa chata
  // Setos recortados, canteros de flores y macetones de hormigon en piramide baja (decorativos, sin colision).
  W.hedgeBeds = { cdmx: { x: 47.2, zs: [-91, -77, -63, -49, -35, 35, 49, 63, 77, 91] } };
  function buildBeds(c, lv) {
    const cfg = W.hedgeBeds[lv.id]; if (!cfg) return;
    const fb = c.b('flat'), rnd = rng(4242);
    for (const z of cfg.zs) for (const sx of [-1, 1]) {
      const x = sx * cfg.x;
      box(fb, null, x, 0.42, z, 0.9, 0.84, 5.6, '#2f6b34'); box(fb, null, x - sx * 0.5, 0.2, z, 0.5, 0.4, 5.6, '#3b7a3a');
      for (const q of [-1, 1]) {
        fb.addGeo(G.cone4, place(null, x, 0.3, z + q * 4.6, 1.5, 0.6, 1.5, Math.PI / 4), '#cdc8bd');
        for (let k = 0; k < 4; k++) fb.addGeo(G.ico0, place(null, x + (rnd() - 0.5) * 1.6, 0.14, z + q * (3.2 + k * 0.45), 0.24, 0.2, 0.24), k % 2 ? '#e8892b' : '#f2c230');
      }
    }
  }
  function buildTrees(c, lv) {
    buildBeds(c, lv);
    const list = ((lv.decor || {}).trees || []).slice(), streetKind = (lv.theme && lv.theme.streetTree) || 'jacaranda', mix = W.streetMix[lv.id];
    let mixN = 0;
    for (const s of extendedSurfaces(lv)) {
      if (!s.ext || s.type !== 'sidewalk' || !s.rect) continue;
      const r = s.rect, alongX = (r.x2 - r.x1) >= (r.z2 - r.z1), width = alongX ? r.z2 - r.z1 : r.x2 - r.x1;
      if (width < 6) continue;
      const a0 = alongX ? r.x1 : r.z1, a1 = alongX ? r.x2 : r.z2;
      for (let a = a0 + 7; a < a1 - 4; a += 14) for (const e of alongX ? [r.z1 + 4, r.z2 - 4] : [r.x1 + 4, r.x2 - 4]) {
        const kd = mix ? mix[mixN++ % mix.length] : streetKind; list.push(alongX ? { x: a, z: e, kind: kd } : { x: e, z: a, kind: kd });
      }
    }
    if (!list.length) return;
    const db = c.b('decal'), rnd = rng(hash((lv.id || '') + ':trees')), isPalm = (t) => /palm/i.test(t.kind || '') || (W.trees[t.kind] || {}).palm;
    const g = floraGeos(c), leafy = list.filter(t => !isPalm(t)), palms = list.filter(isPalm), tc = new T.Color(), PER = isTouch() ? 3 : FXON() ? 8 : 6;
    const inst = (geo, mat, n, cast) => { if (!n) return null; const m = new T.InstancedMesh(geo, mat, n); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; c.add(m); return m; };
    const trunks = inst(g.trunk, g.bark, leafy.length, true), cans = inst(g.cluster, g.leaf, leafy.length * PER, true);
    leafy.forEach((t, i) => {
      const k = W.trees[t.kind] || W.trees.default, s = lerp(0.85, 1.2, rnd()), H = k.height * s, yaw = rnd() * 6.28;
      trunks.setMatrixAt(i, place(null, t.x, 0, t.z, s * (0.75 + k.spread * 0.12) * (k.girth || 1), H, s * (0.75 + k.spread * 0.12) * (k.girth || 1), yaw)); trunks.setColorAt(i, jitter(k.trunk, rnd, 0.01, 0.04, 0.05));
      const th = (rnd() - 0.5) * 0.04, tl = (rnd() - 0.5) * 0.08;
      for (let j = 0; j < PER; j++) {
        const a = yaw + j / (PER - 1) * Math.PI * 2 + rnd() * 0.5, d = j ? k.spread * 0.6 * s : 0, r = k.spread * s * (j ? lerp(0.62, 0.82, rnd()) : 0.85);
        cans.setMatrixAt(i * PER + j, place(null, t.x + Math.cos(a) * d, H + (j ? lerp(0.0, 0.75, rnd()) : 1.15) * s, t.z + Math.sin(a) * d, r, r * (k.flat || 0.8), r, rnd() * 6));
        { const cc = jitter(pick(rnd, k.canopy), rnd, 0.025, 0.06, 0.08).offsetHSL(th, 0, tl + (j ? 0 : 0.03)); if (FXON()) { const l = cc.r * 0.3 + cc.g * 0.59 + cc.b * 0.11; cc.lerp(tc.setRGB(l, l, l), k.petals || cc.b > cc.g ? 0.34 : 0.22).multiplyScalar(2.05); } cans.setColorAt(i * PER + j, cc); }
      }
      blob(db, t.x, t.z, k.spread * s * 1.6, k.spread * s * 1.6, 0, 0.011); dquad(db, frameAt(t.x, t.z, 0), -0.85, -0.85, 0.85, 0.85, DEC.pit, 0.0115);
      if (k.petals) {
        jacarandas.push([t.x, H + 0.6 * s, t.z]); const R = k.spread * s * 1.5;
        dquad(db, frameAt(t.x, t.z, rnd() * 6), -R, -R, R, R, DEC.petals, 0.015);
        if (rnd() < 0.6) dquad(db, frameAt(t.x + (rnd() - 0.5) * R, t.z + (rnd() - 0.5) * R, rnd() * 6), -R * 0.6, -R * 0.6, R * 0.6, R * 0.6, DEC.petals, 0.016);
      }
    });
    if (palms.length) {
      const pt = inst(g.palmTrunk, g.bark, palms.length, true), pf = inst(g.fronds, g.palmLeaf, palms.length, true);
      palms.forEach((t, i) => {
        const k = W.trees[t.kind] || W.trees.default, s = lerp(0.85, 1.25, rnd()), H = (k.height || 6.4) * s, yaw = rnd() * 6.28, sp = Math.max(1.5, k.spread || 1.5) * s;
        pt.setMatrixAt(i, place(null, t.x, 0, t.z, 1, H, 1, yaw)); pt.setColorAt(i, jitter(k.trunk, rnd, 0.01, 0.04, 0.05));
        // la punta del tronco curvo queda corrida 0.35 m en su +x local
        pf.setMatrixAt(i, place(null, t.x + Math.cos(yaw) * 0.35, H, t.z - Math.sin(yaw) * 0.35, sp, sp, sp, rnd() * 6)); pf.setColorAt(i, jitter(pick(rnd, k.canopy), rnd, 0.02, 0.05, 0.06));
        blob(db, t.x, t.z, 1.6, 1.6, 0, 0.011);
      });
    }
  }
  // Geometrías de vegetación, compartidas por todas las instancias del nivel.
  function mergedGeo(c, fn) { const b = new Builder(); fn(b); return c.track(b.build(null, {}).geometry); }
  function wind(m, amp) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = glowTime;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
float wp=instanceMatrix[3][0]*.21+instanceMatrix[3][2]*.17;
transformed.x+=(sin(uTime*1.3+wp)+.45*sin(uTime*3.1+wp*2.+position.y*3.))*${amp.toFixed(3)}*(.4+length(position));
transformed.z+=cos(uTime*1.1+wp*1.3)*${(amp * 0.7).toFixed(3)}*(.4+length(position));
#endif`);
    };
    m.customProgramCacheKey = () => 'vs-wind-' + amp; return m;
  }
  function floraGeos(c) {
    const fx = FXON(), leafTex = fx ? c.canvasTex(512, 512, (g) => {
      const r = rng(8); g.clearRect(0, 0, 512, 512);
      for (let k = 0; k < 9; k++) { g.strokeStyle = 'rgb(70,58,46)'; g.lineWidth = 3; g.beginPath(); g.moveTo(256, 256); g.quadraticCurveTo(256 + (r() - 0.5) * 220, 256 + (r() - 0.5) * 220, 256 + Math.cos(k * 0.7) * 190, 256 + Math.sin(k * 0.7) * 190); g.stroke(); }
      for (let i = 0; i < 620; i++) {
        const a = r() * 6.28, d = Math.pow(r(), 0.62) * 226 * (0.72 + 0.28 * Math.sin(a * 5 + 1)), v = 120 + r() * 135 | 0, s = 0.75 + r() * 0.6; g.save(); g.translate(256 + Math.cos(a) * d, 256 + Math.sin(a) * d); g.rotate(r() * 6.28); g.scale(s, s);
        const lg = g.createLinearGradient(0, -6, 0, 6); lg.addColorStop(0, `rgb(${v},${v},${v * 0.94 | 0})`); lg.addColorStop(1, `rgb(${v * 0.7 | 0},${v * 0.72 | 0},${v * 0.66 | 0})`); g.fillStyle = lg;
        g.beginPath(); g.moveTo(-14, 0); g.quadraticCurveTo(-3, -9, 15, 0); g.quadraticCurveTo(-3, 9, -14, 0); g.fill(); g.strokeStyle = 'rgba(60,60,50,.35)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-12, 0); g.lineTo(13, 0); g.stroke(); g.restore();
      }
    }) : c.canvasTex(256, 256, (g) => {
      const r = rng(8); g.clearRect(0, 0, 256, 256);
      for (let i = 0; i < 190; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 100, v = 170 + r() * 85 | 0; g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(r() * 6.28); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.ellipse(0, 0, 16, 7, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(90,90,90,.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-14, 0); g.lineTo(14, 0); g.stroke(); g.restore(); }
    });
    const taper = (b, a, d, r0, r1, sides = 7) => { const A = V3(...a), D = V3(...d), dir = D.clone().sub(A), L = dir.length(), q = new T.Quaternion().setFromUnitVectors(UP, dir.normalize()); b.addGeo(new T.CylinderGeometry(r1, r0, L, sides, 1, true), new T.Matrix4().compose(A.add(D).multiplyScalar(0.5), q, V3(1, 1, 1)), '#ffffff'); };
    return {
      bark: c.track(new T.MeshLambertMaterial({ vertexColors: true })),
      leaf: c.track(wind(new T.MeshLambertMaterial({ map: leafTex, alphaTest: 0.45, vertexColors: true, side: T.DoubleSide }), 0.025)),
      palmLeaf: c.track(wind(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 0.02)),
      trunk: mergedGeo(c, (b) => {
        taper(b, [0, 0, 0], [0.02, 0.12, 0], 0.4, 0.25, 9); taper(b, [0.02, 0.12, 0], [0.06, 0.55, 0.02], 0.25, 0.17, 9); taper(b, [0.06, 0.55, 0.02], [-0.02, 1.12, 0], 0.17, 0.07);
        for (let i = 0; i < 5; i++) { const a = i * 1.257, e = [Math.cos(a) * 1.05, 0.98 + (i % 2) * 0.1, Math.sin(a) * 1.05], m = [Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5]; taper(b, [0.04, 0.5 + i * 0.03, 0.01], m, 0.1, 0.07, 6); taper(b, m, e, 0.07, 0.03, 6); }
      }),
      cluster: mergedGeo(c, (b) => {          // 20 tarjetas sobre una esfera, con normales radiales (se ilumina como volumen)
        const N = fx ? 34 : 20, e = new T.Euler(), q = new T.Quaternion();
        for (let i = 0; i < N; i++) {
          const y = 1 - 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y), a = i * 2.39996, n = V3(Math.cos(a) * r, y, Math.sin(a) * r), ctr = n.clone().multiplyScalar(fx ? 0.34 + 0.42 * ((i * 7) % 5) / 4 : 0.55), n0 = b.n;
          q.setFromUnitVectors(V3(0, 0, 1), n).multiply(new T.Quaternion().setFromEuler(e.set(0.45 * Math.sin(i * 7), 0.45 * Math.cos(i * 5), i)));
          const P = (x, yy) => { const v = V3(x, yy, 0).applyQuaternion(q).add(ctr); return [v.x, v.y, v.z]; }, sh = fx ? (0.55 + 0.45 * (y * 0.5 + 0.5)) * (0.7 + 0.3 * ((i * 7) % 5) / 4) : 0.72 + 0.28 * (y * 0.5 + 0.5);
          b.quad(P(-0.55, -0.55), P(0.55, -0.55), P(0.55, 0.55), P(-0.55, 0.55), new T.Color(sh, sh, sh));
          for (let k = 0; k < 4; k++) { const v = V3(b.pos[(n0 + k) * 3], b.pos[(n0 + k) * 3 + 1], b.pos[(n0 + k) * 3 + 2]).normalize(); b.nor[(n0 + k) * 3] = v.x; b.nor[(n0 + k) * 3 + 1] = v.y; b.nor[(n0 + k) * 3 + 2] = v.z; }
        }
      }),
      palmTrunk: mergedGeo(c, (b) => { const p = (t) => [0.35 * t * t, t, 0]; for (let i = 0; i < 9; i++) { const t = i / 9; taper(b, p(t), p(t + 1 / 9), 0.2 - t * 0.07 + (i ? 0 : 0.1), 0.175 - t * 0.07, 8); } }),
      fronds: mergedGeo(c, (b) => {            // 13 frondas arqueadas con folíolos
        for (let i = 0; i < 13; i++) {
          const a = i * 2.39996, up = 0.55 - (i / 13) * 0.75, ca = Math.cos(a), sa = Math.sin(a), R = (t) => [ca * t * (1 - t * 0.12), up * t - 0.75 * t * t, sa * t * (1 - t * 0.12)], g0 = new T.Color(1, 1, 1).multiplyScalar(0.7 + 0.3 * (i % 3) / 2);
          for (let k = 1; k < 9; k++) { const t = k / 9, p = R(t), p2 = R(Math.min(1, t + 0.06)), len = 0.34 * Math.sin(Math.PI * Math.min(0.96, t * 0.85 + 0.12)); for (const sd of [-1, 1]) b.tri(p, p2, [p2[0] - sa * sd * len + ca * 0.1, p2[1] - len * 0.45, p2[2] + ca * sd * len + sa * 0.1], g0); }
        }
      }),
    };
  }

  // Farol porteño: columna alta verde oscura con doble brazo y luminarias encendidas al atardecer.
  W.streetProps = { 'buenos-aires': [['bin', 46.4, 22], ['bin', -46.4, 34], ['bin', 46.4, -50], ['bin', -46.4, -50], ['planter', 46.2, 49], ['planter', -46.2, 49], ['planter', 46.2, -36], ['planter', -46.2, -36], ['rack', 46.3, 77], ['rack', -46.3, 77]] };
  const PROP_R = { bin: 0.4, planter: 0.75, rack: 0.9 };
  W.propSolids = (lv) => ((W.streetProps[(lv || level || {}).id]) || []).map(([t, x, z]) => ({ kind: 'circle', x, z, r: PROP_R[t], h: t === 'bin' ? 1.05 : t === 'rack' ? 0.85 : 0.6, model: t }));
  function buildProps(c, lv) {
    const dl = detailLevel(c), sb = c.b('solid'), mb = c.b('metal'), fb = c.b('flat'), db = c.b('decal'), rnd = rng(55);
    for (const [t, x, z] of W.streetProps[lv.id] || []) {
      blob(db, x, z, PROP_R[t] * 2.6, PROP_R[t] * 2.6);
      if (t === 'bin') { sb.addGeo(new T.CylinderGeometry(0.34, 0.27, 0.86, 18), place(null, x, 0.47, z, 1, 1, 1), '#2f6b4f'); for (const y of [0.24, 0.66, 0.9]) cyl(mb, null, x, y, z, 0.345, 0.035, '#c3c9cc', G.cyl16); sb.addGeo(G.dome, place(null, x, 0.92, z, 0.7, 0.26, 0.7), '#234f3b');
        if (dl > 1) {                                                                                       // base, boca de la bolsa, agarradera y desgaste
          cyl(sb, null, x, 0.03, z, 0.33, 0.06, '#1f2a25', G.cyl16);
          sb.addGeo(G.sphere, place(null, x, 1.06, z, 0.09, 0.07, 0.09), '#c3c9cc'); cyl(sb, null, x, 0.12, z, 0.275, 0.2, '#285a42', G.cyl16);
        } }
      else if (t === 'planter') {
        sb.addGeo(new T.CylinderGeometry(0.72, 0.54, 0.5, 22), place(null, x, 0.25, z, 1, 1, 1), '#cbc3b6'); cyl(sb, null, x, 0.51, z, 0.75, 0.08, '#ddd6cb', G.cyl16); cyl(sb, null, x, 0.545, z, 0.64, 0.03, '#4a3526', G.cyl16);
        for (let k = 0; k < 16; k++) { const a = k * 2.4, r = 0.56 * Math.sqrt(k / 16); fb.addGeo(G.ico0, place(null, x + Math.cos(a) * r, 0.66 + rnd() * 0.1, z + Math.sin(a) * r, 0.17, 0.16, 0.17, a), '#4f7d3a'); if (k % 2) fb.addGeo(G.ico0, place(null, x + Math.cos(a) * r, 0.84 + rnd() * 0.08, z + Math.sin(a) * r, 0.085, 0.07, 0.085), pick(rnd, ['#d3202f', '#f2c230', '#f4f1ea', '#9b6bd6'])); }
      } else for (const k of [-0.6, 0, 0.6]) { let a0 = null; for (let i = 0; i <= 10; i++) { const a = i / 10 * Math.PI, p = [x + Math.cos(a) * 0.3, 0.5 + Math.sin(a) * 0.32, z + k]; if (a0) rod(mb, null, a0, p, 0.028, '#b9c1c5'); a0 = p; } for (const sx of [-0.3, 0.3]) { rod(mb, null, [x + sx, 0, z + k], [x + sx, 0.5, z + k], 0.028, '#b9c1c5'); if (dl > 1) cyl(mb, null, x + sx, 0.012, z + k, 0.07, 0.024, '#7f898e', G.cyl6); } }
    }
  }

  function buildLamps(c, lv) {
    const mb = c.b('metal'), gb = c.b('glow'), dl = detailLevel(c);
    for (const l of (lv.decor || {}).lamps || []) {
      const F = frameAt(l.x, l.z, l.rot || 0), H = l.h || 8.5;
      cyl(mb, F, 0, 0.5, 0, 0.22, 1.0, '#2c3a33', G.cyl6);
      rod(mb, F, [0, 0, 0], [0, H, 0], 0.09, '#33433b');
      if (dl > 1) {                                                                                    // zócalo moldurado, trampa de mantenimiento, anillos y remate
        cyl(mb, F, 0, 0.04, 0, 0.36, 0.08, '#242e29', G.cyl6); cyl(mb, F, 0, 1.06, 0, 0.26, 0.08, '#3d4f45', G.cyl6);
        box(mb, F, 0, 0.55, 0.205, 0.16, 0.34, 0.03, '#1d2622');
      }
      for (const s of [-1, 1]) {
        rod(mb, F, [0, H - 0.4, 0], [s * 1.6, H + 0.25, 0], 0.05, '#33433b');
        box(mb, F, s * 1.75, H + 0.18, 0, 0.75, 0.2, 0.42, '#2a302d'); if (dl > 1) box(mb, F, s * 1.75, H + 0.3, 0, 0.5, 0.05, 0.3, '#3a413d');
        box(gb, F, s * 1.75, H + 0.06, 0, 0.6, 0.06, 0.32, '#ffe2a8');
        { const p = lp(F, s * 1.75, H - 0.05, 0); c.halo(p[0], p[1], p[2], '#ffc880'); }
      }
      box(mb, F, 0, H + 0.1, 0, 0.18, 0.4, 0.18, '#2a302d');
      const pb = c.b('promo'), li = (lv.decor.lamps || []).indexOf(l);
      for (const sx of [-1, 1]) {                                                       // pendones Vans
        rod(mb, F, [0, 6.95, 0], [sx * 0.85, 6.95, 0], 0.025, '#33433b'); rod(mb, F, [0, 4.55, 0], [sx * 0.85, 4.55, 0], 0.02, '#33433b');
        const uv = promoUV('pendon', (li + (sx > 0 ? 1 : 0)) % 2);
        fquad(pb, F, sx > 0 ? 0.12 : -0.82, 4.6, sx > 0 ? 0.82 : -0.12, 6.9, 0.012, '#fff', uv);
        fquad(pb, new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(Math.PI)), sx > 0 ? -0.82 : 0.12, 4.6, sx > 0 ? -0.12 : 0.82, 6.9, 0.012, '#fff', uv);
      }
    }
  }

  function drawBillboard(text, cw, ch) {
    return (g) => {
      const t = String(text || ''), vans = /VANS/i.test(t), theater = /TEATRO|CORRIENTES|CINE/i.test(t), collab = /MALIGNO/i.test(t);
      const parts = t.split('·').map(s => s.trim()).filter(Boolean), title = parts[0] || t, sub = parts.slice(1).join(' · ');
      g.textBaseline = 'middle';
      if (collab) {
        g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, cw, ch);
        g.fillStyle = '#1c1c1c'; for (let i = 0; i < 14; i++) g.fillRect(cw * 0.55 + i * 40, 0, 16, ch);
        const lw = ch * 0.5 / LOGO_AR, x0 = cw * 0.04; drawVansLogo(g, x0, ch * 0.2, lw);
        g.fillStyle = '#ffffff'; g.font = `${Math.floor(ch * 0.3)}px ${FONT}`; g.textAlign = 'center'; g.fillText('×', x0 + lw + ch * 0.14, ch * 0.45);
        const mx = x0 + lw + ch * 0.28, mw = drawMalignoM(g, mx, ch * 0.14, ch * 0.6), tx = mx + mw + ch * 0.06;
        g.textAlign = 'left'; g.fillStyle = '#efe3c4'; g.font = `${Math.floor(ch * 0.17)}px ${FONT}`; g.fillText('MALIGNO', tx, ch * 0.36, cw - tx - cw * 0.03);
        g.fillStyle = '#D3202F'; g.font = `${Math.floor(ch * 0.09)}px ${FONT}`; g.fillText('BMX · COLAB', tx, ch * 0.55, cw - tx - cw * 0.03);
        g.fillStyle = '#ffffff'; g.font = `bold ${Math.floor(ch * 0.075)}px Arial, sans-serif`; g.textAlign = 'right'; g.fillText(SITE, cw * 0.97, ch * 0.9);
        g.strokeStyle = '#D3202F'; g.lineWidth = ch * 0.02; g.strokeRect(ch * 0.01, ch * 0.01, cw - ch * 0.02, ch - ch * 0.02);
      } else if (vans) {
        g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, cw, ch);
        const band = ch * 0.2, sq = band / 2;
        for (let i = 0; i * sq < cw; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0d0d0d' : '#f5f5f0'; g.fillRect(i * sq, ch - band + j * sq, sq, sq); }
        g.fillStyle = '#D3202F'; g.fillRect(0, ch - band - ch * 0.05, cw, ch * 0.05);
        const lh = (ch - band) * 0.55, lw = lh / LOGO_AR; drawVansLogo(g, cw * 0.04, (ch - band - lh) / 2 - ch * 0.02, lw);
        const rest = [title, sub].filter(p => p && !/^VANS$/i.test(p)).join(' · ').replace(/^VANS\s*/i, '') || 'OFF THE WALL';
        g.fillStyle = '#ffffff'; g.font = `${Math.floor(ch * 0.2)}px ${FONT}`; g.textAlign = 'right'; g.fillText(rest, cw * 0.95, ch * 0.3, cw * 0.95 - lw - cw * 0.1);
        g.fillStyle = '#ffffff'; g.font = `bold ${Math.floor(ch * 0.075)}px Arial, sans-serif`; g.fillText(SITE, cw * 0.95, ch * 0.58, cw * 0.4);
        g.strokeStyle = '#ffffff'; g.lineWidth = ch * 0.02; g.strokeRect(ch * 0.02, ch * 0.02, cw - ch * 0.04, ch - band - ch * 0.08);
      } else if (theater) {
        g.fillStyle = '#5a1418'; g.fillRect(0, 0, cw, ch);
        g.strokeStyle = '#d9b15a'; g.lineWidth = ch * 0.06; g.strokeRect(ch * 0.06, ch * 0.06, cw - ch * 0.12, ch - ch * 0.12);
        g.fillStyle = '#ffe9a8'; const n = Math.floor(cw / (ch * 0.12));
        for (let i = 0; i < n; i++) { const x = (i + 0.5) * cw / n; g.beginPath(); g.arc(x, ch * 0.06, ch * 0.025, 0, 7); g.arc(x, ch * 0.94, ch * 0.025, 0, 7); g.fill(); }
        g.fillStyle = '#fff3d6'; g.font = `${Math.floor(ch * 0.46)}px ${FONT}`; g.textAlign = 'center';
        g.shadowColor = '#ffb347'; g.shadowBlur = ch * 0.08; g.fillText(t.replace(/·/g, '•'), cw / 2, ch * 0.53, cw * 0.88); g.shadowBlur = 0;
      } else {
        g.fillStyle = '#f2ead8'; g.fillRect(0, 0, cw, ch);
        g.fillStyle = '#D3202F'; g.fillRect(0, 0, ch * 0.25, ch);
        g.fillStyle = '#1b1b1b'; g.font = `${Math.floor(ch * 0.42)}px ${FONT}`; g.textAlign = 'center';
        g.fillText(t, cw / 2 + ch * 0.12, ch * 0.53, cw * 0.82);
      }
    };
  }
  function buildBillboards(c, lv) {
    const mb = c.b('metal'), gb = c.b('glow'), geo = c.track(new T.PlaneGeometry(1, 1));
    for (const bb of (lv.decor || {}).billboards || []) {
      const cw = 1024, ch = clamp(Math.round(1024 * bb.h / bb.w), 128, 1024);
      const tex = c.canvasTex(cw, ch, drawBillboard(bb.text, cw, ch), { text: true });
      const mat = c.track(new T.MeshBasicMaterial({ map: tex, toneMapped: false }));
      if (bb.image) loadPoster(c, mat, bb.image);
      const fx = Math.sin(bb.rot || 0), fz = Math.cos(bb.rot || 0);
      const m = new T.Mesh(geo, mat); m.scale.set(bb.w, bb.h, 1); m.rotation.y = bb.rot || 0;
      m.position.set(bb.x + fx * 0.16, bb.y, bb.z + fz * 0.16); c.add(m);
      const F = frameAt(bb.x, bb.z, bb.rot || 0);
      box(mb, F, 0, bb.y, 0.04, bb.w + 0.35, bb.h + 0.35, 0.2, '#222527');
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * bb.w / 3;
        rod(mb, F, [x, bb.y - bb.h / 2 - 0.15, 0.1], [x, bb.y - bb.h / 2 - 0.1, 1.1], 0.03, '#3a3d40');
        box(gb, F, x, bb.y - bb.h / 2 - 0.05, 1.15, 0.5, 0.12, 0.25, '#fff4d6');
        { const p = lp(F, x, bb.y - bb.h / 2 - 0.1, 1.15); c.halo(p[0], p[1], p[2], '#fff0cc'); }
      }
      const edge = /VANS/i.test(bb.text || '') ? '#ff3344' : '#ffe3a0';
      for (const sy of [-1, 1]) box(gb, F, 0, bb.y + sy * (bb.h / 2 + 0.14), 0.16, bb.w + 0.4, 0.07, 0.05, edge);
      for (const sx of [-1, 1]) box(gb, F, sx * (bb.w / 2 + 0.14), bb.y, 0.16, 0.07, bb.h + 0.35, 0.05, edge);
      {
      }
    }
  }

  // ---------------------------------------------------------------- letras V A N S (pickups)
  const LETTERS = {
    V: [[[-0.58, 0.7], [-0.27, 0.7], [0, -0.22], [0.27, 0.7], [0.58, 0.7], [0.16, -0.7], [-0.16, -0.7]]],
    A: [[[-0.62, -0.7], [-0.16, 0.7], [0.16, 0.7], [0.62, -0.7], [0.31, -0.7], [0.21, -0.38], [-0.21, -0.38], [-0.31, -0.7]], [[-0.12, -0.1], [0.12, -0.1], [0, 0.3]]],
    N: [[[-0.56, -0.7], [-0.56, 0.7], [-0.26, 0.7], [0.26, -0.12], [0.26, 0.7], [0.56, 0.7], [0.56, -0.7], [0.26, -0.7], [-0.26, 0.12], [-0.26, -0.7]]],
    S: [[[-0.55, -0.7], [0.4, -0.7], [0.55, -0.55], [0.55, 0.0], [0.4, 0.15], [-0.25, 0.15], [-0.25, 0.4], [0.55, 0.4], [0.55, 0.7], [-0.4, 0.7], [-0.55, 0.55], [-0.55, 0.0], [-0.4, -0.15], [0.25, -0.15], [0.25, -0.4], [-0.55, -0.4]]],
  };
  function letterGeo(ch) {
    const def = LETTERS[ch] || LETTERS.V, shape = new T.Shape(def[0].map(p => new T.Vector2(p[0], p[1])));
    for (let i = 1; i < def.length; i++) shape.holes.push(new T.Path(def[i].map(p => new T.Vector2(p[0], p[1]))));
    const g = new T.ExtrudeGeometry(shape, { depth: 0.28, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 2 });
    g.center(); g.computeVertexNormals(); return g;
  }
  function buildPickups(c, lv) {
    const front = c.track(new T.MeshLambertMaterial({ color: '#D3202F', emissive: '#7a0d16' }));
    const side = c.track(new T.MeshLambertMaterial({ color: '#ffffff', emissive: '#3a3a3a' }));
    const ghostF = c.track(new T.MeshLambertMaterial({ color: '#c9b9b9', emissive: '#222', transparent: true, opacity: 0.28, depthWrite: false }));
    const ghostS = c.track(new T.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.18, depthWrite: false }));
    const beamTex = c.canvasTex(8, 128, (g) => { const gr = g.createLinearGradient(0, 128, 0, 0); gr.addColorStop(0, 'rgba(255,255,255,.9)'); gr.addColorStop(0.15, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 8, 128); }, { aniso: 1 });
    const beam = new T.Mesh(c.track(new T.CylinderGeometry(0.55, 0.9, 70, 16, 1, true)), c.track(new T.MeshBasicMaterial({ map: beamTex, color: '#ff4a55', transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, fog: false, toneMapped: false })));
    beam.position.y = 35; beam.visible = false; beam.renderOrder = 12;
    const gring = new T.Mesh(c.track(new T.RingGeometry(1.3, 1.75, 40)), c.track(new T.MeshBasicMaterial({ color: '#ff3344', transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false })));
    gring.rotation.x = -Math.PI / 2; gring.position.y = 0.03; gring.visible = false; gring.renderOrder = 12;
    c.add(beam); c.add(gring); mission = { beam, gring, mats: { on: [front, side], off: [ghostF, ghostS] } };
    const ringGeo = c.track(new T.TorusGeometry(1.05, 0.045, 6, 40)), ringMat = c.track(new T.MeshBasicMaterial({ color: '#fff4dc', toneMapped: false }));
    const cache = {};
    (lv.pickups || []).forEach((p, i) => {
      const L = String(p.letter || 'V').toUpperCase();
      if (!cache[L]) cache[L] = c.track(letterGeo(L));
      const grp = new T.Group(), m = new T.Mesh(cache[L], [front, side]); m.scale.setScalar(1.25); m.castShadow = true;
      const ring = new T.Mesh(ringGeo, ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = -1.05;
      grp.add(m); grp.add(ring); grp.position.set(p.x, p.y, p.z); c.add(grp);
      pickups.push({ grp, m, ring, letter: L, x: p.x, z: p.z, y: p.y, phase: i * 1.7 });
    });
  }

  // ---------------------------------------------------------------- tránsito de fondo (fuera del área de juego)
  let traffic = null;

  // Detalle de calle: 0 = nada (Montevideo en celular, que ya es el nivel más pesado), 1 = liviano (celular), 2 = completo (escritorio)
  function detailLevel(c) { return !isTouch() ? 2 : (c.level && c.level.id === 'montevideo') ? 0 : 1; }
  // Casco que une anillos de puntos [x,y,z] (todos con la misma cantidad): caras planas, orientadas hacia afuera.
  function hullGeo(rings) {
    const cen = V3(); let n = 0; for (const r of rings) for (const p of r) { cen.add(V3(p[0], p[1], p[2])); n++; } cen.multiplyScalar(1 / n);
    const pos = [], tri = (a, b, d) => {
      const ab = V3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), ad = V3(d[0] - a[0], d[1] - a[1], d[2] - a[2]), nm = ab.cross(ad), mid = V3((a[0] + b[0] + d[0]) / 3 - cen.x, (a[1] + b[1] + d[1]) / 3 - cen.y, (a[2] + b[2] + d[2]) / 3 - cen.z);
      if (nm.dot(mid) < 0) { const t = b; b = d; d = t; }
      pos.push(...a, ...b, ...d);
    };
    for (let i = 0; i < rings.length - 1; i++) for (let k = 0; k < rings[i].length; k++) {
      const k2 = (k + 1) % rings[i].length, a = rings[i][k], b = rings[i][k2], d = rings[i + 1][k2], e = rings[i + 1][k]; tri(a, b, d); tri(a, d, e);
    }
    for (const r of [rings[0], rings[rings.length - 1]]) for (let k = 1; k < r.length - 1; k++) tri(r[0], r[k], r[k + 1]);
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
  // Auto liviano e instanciado: casco con capó y baúl (cuerpo), cabina inclinada (vidrios), techo y, en escritorio, ruedas, luces y patente sin texto.
  function carGeos(c, lod) {
    const bx = (x0, x1, y0, y1, z0, z1) => [[[-x0, y0, z0], [x0, y0, z0], [x0, y1, z0], [-x0, y1, z0]], [[-x0, y0, z1], [x0, y0, z1], [x0, y1, z1], [-x0, y1, z1]]];
    if (lod < 1) return { body: c.track(hullGeo(bx(0.9, 0, 0.245, 0.995, -2.15, 2.15))), cab: c.track(hullGeo(bx(0.8, 0, 0.97, 1.47, -1.35, 0.85))), roof: c.track(hullGeo(bx(0.75, 0, 1.465, 1.535, -1.25, 0.75))) };
    const ring = (z, hw, y0, ys, y1, tw) => [[-hw, y0, z], [hw, y0, z], [hw, ys, z], [tw, y1, z], [-tw, y1, z], [-hw, ys, z]];
    const st = lod > 1 ? [ring(-2.15, 0.78, 0.32, 0.68, 0.84, 0.62), ring(-1.8, 0.9, 0.25, 0.8, 0.99, 0.8), ring(1.2, 0.9, 0.25, 0.8, 1.0, 0.82), ring(1.8, 0.86, 0.25, 0.72, 0.88, 0.74), ring(2.15, 0.76, 0.32, 0.58, 0.72, 0.62)]
      : [ring(-2.15, 0.78, 0.32, 0.68, 0.84, 0.62), ring(-1.6, 0.9, 0.25, 0.8, 1.0, 0.82), ring(1.5, 0.9, 0.25, 0.8, 1.0, 0.82), ring(2.15, 0.76, 0.32, 0.58, 0.72, 0.62)];
    const out = { body: c.track(hullGeo(st)) };
    const cb = (z0, z1, y, hw, yt, tw, zt0, zt1) => [[[-hw, y, z0], [hw, y, z0], [tw, yt, zt0], [-tw, yt, zt0]], [[-hw, y, z1], [hw, y, z1], [tw, yt, zt1], [-tw, yt, zt1]]];
    out.cab = c.track(hullGeo(cb(-1.35, 0.85, 0.97, 0.8, 1.45, 0.66, -1.05, 0.45)));
    out.roof = c.track(hullGeo(cb(-1.05, 0.45, 1.44, 0.68, 1.5, 0.64, -1.0, 0.4)));
    if (lod < 2) return out;
    out.det = mergedGeo(c, (b) => {
      const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]];
      const oq = (a, bb, cc, dd, color, ref) => {                                  // quad orientado hacia afuera de ref
        const n = V3(...sub(bb, a)).cross(V3(...sub(dd, a))), m = V3((a[0] + cc[0]) / 2 - ref[0], (a[1] + cc[1]) / 2 - ref[1], (a[2] + cc[2]) / 2 - ref[2]);
        if (n.dot(m) < 0) b.quad(dd, cc, bb, a, color); else b.quad(a, bb, cc, dd, color);
      };
      const fan = (pts, color, s) => {                                              // abanico en el plano de la rueda, mirando hacia +x*s
        for (let k = 1; k < pts.length - 1; k++) { const t = [pts[0], pts[k], pts[k + 1]], nn = V3(...sub(t[1], t[0])).cross(V3(...sub(t[2], t[0]))); if (nn.x * s < 0) b.tri(t[0], t[2], t[1], color); else b.tri(t[0], t[1], t[2], color); }
      };
      for (const s of [-1, 1]) for (const z of [1.38, -1.38]) {                    // ruedas: neumático octogonal + llanta hexagonal
        const ring8 = [], ring6 = [];
        for (let k = 0; k < 8; k++) ring8.push([s * 0.912, 0.31 + Math.sin(k / 8 * 6.2832) * 0.31, z + Math.cos(k / 8 * 6.2832) * 0.31]);
        for (let k = 0; k < 6; k++) ring6.push([s * 0.918, 0.31 + Math.sin(k / 6 * 6.2832) * 0.18, z + Math.cos(k / 6 * 6.2832) * 0.18]);
        fan(ring8, '#171819', s); fan(ring6, '#b4bbc0', s);
      }
      for (const s of [-1, 1]) {
        oq([s * 0.62, 0.62, 2.16], [s * 0.3, 0.62, 2.16], [s * 0.3, 0.76, 2.16], [s * 0.62, 0.76, 2.16], '#f4eed2', [0, 0.6, 0]);   // faros
        oq([s * 0.3, 0.6, -2.16], [s * 0.64, 0.6, -2.16], [s * 0.64, 0.74, -2.16], [s * 0.3, 0.74, -2.16], '#c4221d', [0, 0.6, 0]);   // luces traseras
      }
      oq([-0.25, 0.4, 2.17], [0.25, 0.4, 2.17], [0.25, 0.52, 2.17], [-0.25, 0.52, 2.17], '#e6e2d2', [0, 0.5, 0]);                   // patente (sin texto)
    });
    return out;
  }
  function buildTraffic(c, lv) {
    traffic = null;
    const lanes = [], parked = [], surfs = extendedSurfaces(lv), bb = levelBounds(lv), rnd = rng(hash((lv.id || '') + ':cars'));
    const covers = (axis, e, r) => axis === 'x' ? (e > r.z1 && e < r.z2) : (e > r.x1 && e < r.x2);
    surfs.forEach((s, si) => {
      if (!s.ext || s.type !== 'asphalt' || !s.rect) return;
      const r = s.rect, alongX = (r.x2 - r.x1) >= (r.z2 - r.z1), axis = alongX ? 'x' : 'z';
      const w0 = alongX ? r.z1 : r.x1, w1 = alongX ? r.z2 : r.x2, a0 = alongX ? r.x1 : r.z1, a1 = alongX ? r.x2 : r.z2;
      const blockers = surfs.filter((o, j) => j > si && o.rect && o.type !== 'asphalt');
      const mid = (w0 + w1) / 2, cand = [];
      for (let e = w0 + 4.2; e < w1 - 4; e += 3.5) if (!blockers.some(o => covers(axis, e, o.rect) && (alongX ? o.rect.x2 > a0 && o.rect.x1 < a1 : o.rect.z2 > a0 && o.rect.z1 < a1))) cand.push(e);
      for (const e of [w0 + 1.15, w1 - 1.15]) {
        if (blockers.some(o => covers(axis, e, o.rect))) continue;
        for (let p = a0 + 14; p < a1 - 14; p += 6.4) if (rnd() < 0.62) parked.push({ ln: { axis, e, a0: -1e9, a1: 1e9, dir: rnd() < 0.5 ? 1 : -1 }, s: p, v: 0, taxi: rnd() < 0.2 });
      }
      cand.sort(() => rnd() - 0.5).slice(0, 4).forEach(e => lanes.push({ axis, e, a0: a0 + 10, a1: a1 - 10, dir: e < mid ? 1 : -1 }));
    });
    // calles transversales entre manzanas (fuera del área jugable)
    const blocks = lv.blocks || [];
    for (const A of blocks) for (const B of blocks) {
      if (A === B || A.x1 !== B.x1 || A.x2 !== B.x2 || B.z1 <= A.z2 || B.z1 - A.z2 > 14) continue;
      const z = (A.z2 + B.z1) / 2, east = A.x1 >= 0;
      for (const s of [-1, 1]) lanes.push({ axis: 'x', e: z + s * 1.4, a0: east ? A.x1 + 12 : -FAR, a1: east ? FAR : A.x2 - 12, dir: s });
    }
    if (!lanes.length) return;
    const cars = [];
    for (const ln of lanes) {
      const len = ln.a1 - ln.a0, n = clamp(Math.floor(len / 45), 1, 8);
      for (let i = 0; i < n; i++) cars.push({ ln, s: ln.a0 + (i + rnd()) * len / n, v: lerp(8, 15, rnd()), taxi: rnd() < ((look(lv).taxi || {}).share || 0.35) });
    }
    cars.length = Math.min(cars.length, 100);
    parked.sort(() => rnd() - 0.5); cars.push(...parked.slice(0, 80));
    const N = cars.length;
    // dos colectivos que circulan por la avenida (fuera del área de juego), una malla cada uno
    buses = [];
    const busModel = lv.theme && lv.theme.bus !== undefined ? lv.theme.bus : 'colectivo';
    if (busModel && W.models[busModel]) lanes.filter(l => l.axis === 'z').slice(0, 2).forEach((ln, i) => {
      const tmp = new Builder(), shim = Object.assign({}, c, { b: () => tmp });
      W.models[busModel](shim, { x: 0.01 * (i + 3), z: 0, rot: 0, w: 2.6, d: 12 });
      const m = tmp.build(c.M.solid, { cast: true }); m.matrixAutoUpdate = true; c.track(m.geometry); c.add(m);
      buses.push({ mesh: m, ln, s: lerp(ln.a0, ln.a1, 0.3 + i * 0.4), v: 9 + i * 2 });
    });
    const mat = c.track(new T.MeshLambertMaterial()), lod = detailLevel(c), cg = carGeos(c, lod);
    const body = new T.InstancedMesh(cg.body, mat, N), cab = new T.InstancedMesh(cg.cab, mat, N), roof = new T.InstancedMesh(cg.roof, mat, N);
    const det = cg.det ? new T.InstancedMesh(cg.det, c.track(new T.MeshLambertMaterial({ vertexColors: true })), N) : null;
    const paints = ['#c0392b', '#ecf0f1', '#7f8c8d', '#2c3e50', '#2471a3', '#d4ac0d', '#1e8449', '#bdc3c7', '#922b21'];
    const tc = new T.Color();
    cars.forEach((cr, i) => {
      const tx = look(lv).taxi || {}, paint = cr.taxi ? (tx.body || '#161616') : pick(rnd, paints);
      body.setColorAt(i, tc.set(paint)); cab.setColorAt(i, tc.set('#27323a')); roof.setColorAt(i, tc.set(cr.taxi ? (tx.roof || '#f4c20d') : paint));
    });
    [body, cab, roof, det].forEach(m => { if (!m) return; m.castShadow = m !== det; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage); c.add(m); });
    traffic = { cars, body, cab, roof, det };
    stepTraffic(0);
  }
  const _tm = new T.Matrix4(), _tq = new T.Quaternion(), _tp = new T.Vector3(), _ts = new T.Vector3();
  let buses = [];
  function stepTraffic(dt) {
    for (const b of buses) {
      const ln = b.ln, len = ln.a1 - ln.a0; b.s += b.v * dt * ln.dir; if (b.s > ln.a1) b.s -= len; if (b.s < ln.a0) b.s += len;
      b.mesh.position.set(ln.axis === 'x' ? b.s : ln.e, 0, ln.axis === 'x' ? ln.e : b.s);
      b.mesh.rotation.y = ln.axis === 'x' ? (ln.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (ln.dir > 0 ? 0 : Math.PI);
    }
    if (!traffic) return;
    const { cars, body, cab, roof, det } = traffic;
    cars.forEach((cr, i) => {
      const ln = cr.ln, len = ln.a1 - ln.a0;
      cr.s += cr.v * dt * ln.dir; if (cr.s > ln.a1) cr.s -= len; if (cr.s < ln.a0) cr.s += len;
      const x = ln.axis === 'x' ? cr.s : ln.e, z = ln.axis === 'x' ? ln.e : cr.s;
      const yaw = ln.axis === 'x' ? (ln.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (ln.dir > 0 ? 0 : Math.PI);
      _tq.setFromAxisAngle(UP, yaw);
      const fx = Math.sin(yaw), fz = Math.cos(yaw);
      _tm.compose(_tp.set(x, -DEP, z), _tq, _ts.set(1, 1, 1)); body.setMatrixAt(i, _tm); cab.setMatrixAt(i, _tm); roof.setMatrixAt(i, _tm); if (det) det.setMatrixAt(i, _tm);
    });
    body.instanceMatrix.needsUpdate = cab.instanceMatrix.needsUpdate = roof.instanceMatrix.needsUpdate = true; if (det) det.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- loop público
  let lastUpdateAt = -1e9, lastShowT = null;
  function animate(dt, s) {
    time += dt;
    const got = s && typeof s.letters === 'string' ? s.letters.toUpperCase() : '';
    const ms = s && s.mission, next = ms ? (ms.next || null) : ('VANS'.split('').find(ch => !got.includes(ch)) || null);
    let active = null;
    for (const p of pickups) {
      const taken = got.includes(p.letter);
      p.grp.visible = !taken;
      if (taken) continue;
      const on = !next || p.letter === next;
      if (mission) p.m.material = on ? mission.mats.on : mission.mats.off;
      p.ring.visible = on;
      if (on && next) active = p;
      const k = on ? 1 : 0.45;
      p.grp.position.y = p.y + Math.sin(time * 2.2 + p.phase) * 0.18 * k;
      p.m.rotation.y = time * (on ? 1.6 : 0.5) + p.phase;
      p.m.scale.setScalar(on ? 1.25 + Math.sin(time * 4) * 0.05 : 1.05);
      p.ring.rotation.z = -time * 0.8; p.ring.scale.setScalar(1 + Math.sin(time * 3 + p.phase) * 0.06);
    }
    if (mission) {
      mission.beam.visible = mission.gring.visible = !!active;
      if (active) {
        mission.beam.position.x = mission.gring.position.x = active.x; mission.beam.position.z = mission.gring.position.z = active.z; mission.gring.position.y = 0.03 + groundH(level, active.x, active.z);
        mission.beam.material.opacity = 0.36 + Math.sin(time * 3) * 0.1;
        const pu = 1 + ((time * 0.9) % 1) * 0.6; mission.gring.scale.set(pu, pu, 1); mission.gring.material.opacity = 1.4 - pu * 0.85;
      }
    }
    stepTraffic(dt);
    glowTime.value = time;
    stepCheckers(dt, s);
    stepCrowd(dt);
    stepCityLife(dt, s);
    stepShoes(dt);
    stepScreens(dt);
    if (neon) neon.material.opacity = (Math.sin(time * 37) > 0.97 || (time % 7.3) < 0.08) ? 0.35 : 1;
    if (beacon) beacon.material.opacity = (time * 0.75) % 1 > 0.72 ? 1 : 0.08;
    for (const fn of updaters) fn(dt, time, s);
  }
  let boostExt = 0, streaks = null;
  W.boostFx = function (v) { boostExt = clamp(+v || 0, 0, 1); };
  function stepStreaks(dt, s) {
    const v = Math.max(boostExt, s && s.boost > 0 ? Math.min(1, s.boost > 1 ? 1 : s.boost) : 0);
    if (!root) return;
    if (!streaks) {
      const N = 36, pos = new Float32Array(N * 6), g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.attributes.position.setUsage(T.DynamicDrawUsage);
      const m = new T.LineSegments(g, new T.LineBasicMaterial({ color: '#fff3d6', transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
      m.frustumCulled = false; m.renderOrder = 13; root.add(m); disposables.push(g, m.material);
      streaks = { m, g, N, p: Array.from({ length: N }, () => ({ t: Math.random(), ox: 0, oy: 0, oz: 0 })) };
    }
    const st = streaks; st.m.visible = v > 0.01 && !!s;
    if (!st.m.visible) return;
    st.m.material.opacity = 0.55 * v;
    const h = s.heading || 0, fx = Math.sin(h), fz = Math.cos(h), rx = fz, rz = -fx, a = st.g.attributes.position.array;
    st.p.forEach((p, i) => {
      p.t += dt * 3.2;
      if (p.t > 1) { p.t = 0; const ang = Math.random() * 6.283, r = 0.9 + Math.random() * 1.4; p.ox = Math.cos(ang) * r; p.oy = 0.5 + Math.abs(Math.sin(ang)) * 1.6; p.oz = 2 + Math.random() * 2; }
      const back = p.oz - p.t * 6, len = 0.8 + v * 1.4;
      const bx = s.x + rx * p.ox + fx * back, by = (s.y || 0) + p.oy, bz = s.z + rz * p.ox + fz * back;
      a.set([bx, by, bz, bx - fx * len, by, bz - fz * len], i * 6);
    });
    st.g.attributes.position.needsUpdate = true;
  }
  // Aviso de truco: brillo sobre la baranda / banco que está a tiro (más fuerte cuando ya engancha al caer) y cartel con el
  // nombre del grind y los puntos que va sumando. Un solo objeto de cada uno, reutilizado: no pesa en celular.
  let HF = null;
  function stepHint(dt, s) {
    if (!scene) return;
    if (!HF) {
      const mat = new T.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
      const bar = new T.Mesh(G.box, mat); bar.visible = false; bar.frustumCulled = false; bar.renderOrder = 40; bar.castShadow = bar.receiveShadow = false;
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      const tex = new T.CanvasTexture(cv); if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace || tex.colorSpace;
      const sm = new T.SpriteMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false });
      const sp = new T.Sprite(sm); sp.visible = false; sp.renderOrder = 60; sp.scale.set(3.4, 0.85, 1);
      HF = { bar, mat, sp, sm, tex, cv, g2: cv.getContext('2d'), a: 0, t: 0, g: null, txt: '', la: 0, lt: 0, hold: 0, cA: new T.Color('#ffc400'), cB: new T.Color('#fff6c2') };
    }
    if (HF.bar.parent !== scene) { scene.add(HF.bar); scene.add(HF.sp); }
    HF.t += dt;
    const P = s && s._P, id = s ? s.hint : null; let g = null;
    if (id && P && P.grinds) for (let i = 0; i < P.grinds.length; i++) if (P.grinds[i].id === id) { g = P.grinds[i]; break; }
    const grinding = !!(s && s.grind), ready = !!(s && s.hintReady), tgt = g ? (grinding ? 0.5 : ready ? 1 : 0.42) : 0;
    HF.a += (tgt - HF.a) * Math.min(1, dt * (tgt > HF.a ? 14 : 5));
    if (g) HF.g = g;
    if (HF.a < 0.02 || !HF.g) HF.bar.visible = false;
    else {
      const q = HF.g, w = q.type === 'ledge' ? q.w + 0.16 : 0.22, pulse = 0.62 + 0.38 * Math.sin(HF.t * (ready && !grinding ? 15 : 6));
      HF.bar.visible = true;
      HF.bar.position.set(q.x1 + q.ux * q.len / 2, q.h + 0.035, q.z1 + q.uz * q.len / 2);
      HF.bar.rotation.y = Math.atan2(q.ux, q.uz); HF.bar.scale.set(w, 0.07, q.len + 0.12);
      HF.mat.color.copy(HF.cA).lerp(HF.cB, ready ? 1 : 0.2); HF.mat.opacity = HF.a * pulse * 0.6;
    }
    // cartel del grind
    if (grinding) {
      HF.hold = 0.7; HF.lt -= dt;
      const pts = s.grind.live || 0, name = String(s.grind.name || 'Grind').toUpperCase();
      if (name !== HF.name || HF.lt <= 0) {
        HF.name = name; HF.lt = 0.1;
        const c2 = HF.g2; c2.clearRect(0, 0, 512, 128); c2.textAlign = 'center'; c2.textBaseline = 'middle'; c2.lineJoin = 'round';
        c2.font = "400 58px Anton, 'Archivo Black', Impact, 'Arial Black', sans-serif"; c2.lineWidth = 10; c2.strokeStyle = '#111'; c2.strokeText(name, 256, 40); c2.fillStyle = '#fff'; c2.fillText(name, 256, 40);
        c2.font = "400 46px Anton, 'Archivo Black', Impact, 'Arial Black', sans-serif"; c2.lineWidth = 9; c2.strokeText('+' + pts, 256, 98); c2.fillStyle = '#ffd23f'; c2.fillText('+' + pts, 256, 98);
        HF.tex.needsUpdate = true;
      }
      HF.sp.position.set(s.x, (s.y || 0) + 2.45, s.z);
    } else if (HF.hold > 0) { HF.hold -= dt; HF.sp.position.y += dt * 0.9; HF.name = ''; }
    const la = grinding ? 1 : HF.hold > 0 ? Math.min(1, HF.hold / 0.4) : 0;
    HF.la += (la - HF.la) * Math.min(1, dt * 14);
    HF.sp.visible = HF.la > 0.03; HF.sm.opacity = HF.la;
    const k = 1 + 0.25 * Math.max(0, 1 - (s && s.grind ? s.grind.time : 1) / 0.18); HF.sp.scale.set(3.4 * k, 0.85 * k, 1);
  }
  W.update = function (dt, s) {
    if (!renderer) return;
    dt = clamp(dt || 0, 0, 0.1);
    lastUpdateAt = performance.now();
    if (s && isFinite(s.x) && isFinite(s.z)) {
      const h = s.heading || 0;
      setFocus(s.x + Math.sin(h) * 12, s.z + Math.cos(h) * 12);
    }
    animate(dt, s || null);
    stepStreaks(dt, s || null);
    stepHint(dt, s || null);
  };
  W.render = function () {
    if (!renderer) return;
    if (skipNextRender) { skipNextRender = false; return; }
    draw();
  };
  // Calidad adaptativa: si el promedio movil de cuadro pasa de 22 ms durante ~2 s, baja un escalon
  // (pixel ratio 1.25 -> 1, sombras fuera, relieve y viento fuera). Sube a lo sumo una vez por corrida.
  const Q = W.quality = { level: 0, ms: 16, slow: 0, fast: 0, ups: 0, t0: 0, last: 0, dprCap: 9, shadows: true, normals: true, wind: true };
  function applyQuality() {
    const L = Q.level;
    Q.dprCap = L >= 2 ? 1 : L >= 1 ? 1.25 : 9; Q.shadows = L < 3; if (window.VS_FX) { VS_FX.ao = L >= 1 ? 0 : 1; if (L >= 3) VS_FX.post = false; } if (L >= 4) Q.normals = Q.wind = false;
    if (sun) sun.castShadow = Q.shadows;
    if (scene && !Q.normals) scene.traverse((o) => {
      const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of ms) {
        if (m.normalMap) { m.normalMap = null; m.needsUpdate = true; }
        if (!Q.wind && m.customProgramCacheKey && /vs-wind/.test(m.customProgramCacheKey())) { m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => 'vs-nowind'; m.needsUpdate = true; }
      }
    });
    resize(true);
  }
  let qCtx = null;
  function qualityTick(now) {
    if (qCtx !== ctx) { qCtx = ctx; Q.t0 = now; Q.last = 0; Q.slow = Q.fast = 0; if (Q.level) applyQuality(); }
    const playing = now - lastUpdateAt < 300;
    if (Q.last && playing && now - Q.t0 > 2000) {
      const dt = now - Q.last;
      if (dt < 250) {
        Q.ms += (dt - Q.ms) * 0.08;
        if (Q.ms > 22) { Q.fast = 0; Q.slow += dt; if (Q.slow > 2000 && Q.level < 4) { Q.level++; Q.slow = 0; Q.ms = 17; applyQuality(); } }
        else { Q.slow = 0; if (Q.ms < 13 && Q.level > 0 && Q.ups < 1) { Q.fast += dt; if (Q.fast > 8000) { Q.level--; Q.ups++; Q.fast = 0; applyQuality(); } } else Q.fast = 0; }
      }
    }
    Q.last = now;
  }
  function draw() {
    qualityTick(performance.now());
    if (window.VS_FX && VS_FX.time) VS_FX.time.value = glowTime.value;
    resize();
    sky.position.copy(camera.position);
    if (window.VS_FX) VS_FX.render(sky); else renderer.render(scene, camera);
    const info = renderer.info.render; W.stats.drawCalls = info.calls; W.stats.triangles = info.triangles;
  }
  // Órbita cinematográfica alrededor del landmark (fondo de los menús). Renderiza el cuadro;
  // si main.js llama luego a render() en el mismo cuadro, ese render se omite.
  // La órbita es una elipse dentro del espacio abierto (avenida + plaza): calcula sus semiejes
  // a partir de playArea y manzanas para no meterse nunca en una fachada.
  let orbit = null;
  function computeOrbit(lv) {
    const pa = (lv.playArea || []).filter(r => r.x1 <= hero.x && r.x2 >= hero.x && r.z1 <= hero.z && r.z2 >= hero.z);
    const main = pa.sort((a, b) => (b.z2 - b.z1) * (b.x2 - b.x1) - (a.z2 - a.z1) * (a.x2 - a.x1))[0] || { x1: -40, x2: 40, z1: -90, z2: 90 };
    const alongZ = (main.z2 - main.z1) >= (main.x2 - main.x1);
    const half = (alongZ ? main.x2 - main.x1 : main.z2 - main.z1) / 2, len = (alongZ ? main.z2 - main.z1 : main.x2 - main.x1) / 2;
    orbit = { alongZ, across: Math.max(8, half * 0.72), along: Math.max(20, len * 0.8), cx: (main.x1 + main.x2) / 2, cz: (main.z1 + main.z2) / 2 };
  }
  W.showcase = function (t) {
    if (!renderer) return;
    t = t || 0;
    if (performance.now() - lastUpdateAt > 120) { const dt = lastShowT == null ? 0 : clamp(t - lastShowT, 0, 0.1); animate(dt, null); }
    lastShowT = t;
    if (!orbit) computeOrbit(level || {});
    const a = t * 0.06 + 0.9, u = Math.sin(a) * orbit.across, v = Math.cos(a) * orbit.along;
    const x = orbit.alongZ ? orbit.cx + u : orbit.cx + v, z = orbit.alongZ ? orbit.cz + v : orbit.cz + u;
    const dist = Math.hypot(x - hero.x, z - hero.z), tall = camera.aspect < 1;
    camera.position.set(x, 7 + Math.sin(t * 0.13) * 3 + (tall ? 4 : 0) + dist * 0.06, z);
    camera.lookAt(hero.x, clamp(dist * (tall ? 0.55 : 0.4), 12, hero.h * 0.55), hero.z);
    setFocus(lerp(x, hero.x, 0.6), lerp(z, hero.z, 0.6));
    draw(); skipNextRender = true;
  };
  W.hero = () => ({ ...hero });

  // Semáforo en la punta exterior de cada senda peatonal (sólido: ver colliders informados al coordinador).
  function trafficLightSpots(lv) {
    const out = [];
    for (const sf of lv.surfaces || []) {
      if (sf.type !== 'crosswalk' || !sf.rect) continue;
      const r = sf.rect, alongX = (r.x2 - r.x1) >= (r.z2 - r.z1);
      if (alongX) { const e = Math.abs(r.x2) >= Math.abs(r.x1) ? r.x2 : r.x1; out.push({ x: e + Math.sign(e || 1) * 0.8, z: r.z1 - 0.6, rot: 0 }); }
      else { const e = Math.abs(r.z2) >= Math.abs(r.z1) ? r.z2 : r.z1; out.push({ x: r.x1 - 0.6, z: e + Math.sign(e || 1) * 0.8, rot: Math.PI / 2 }); }
    }
    return out;
  }
  W.trafficLights = (lv) => trafficLightSpots(lv || level || {});
  W.models.semaforo = function (c, k) {
    const F = frameAt(k.x, k.z, k.rot || 0), mb = c.b('metal'), gb = c.b('glow');
    rod(mb, F, [0, 0, 0], [0, 4.2, 0], 0.07, '#2e3236');
    cyl(mb, F, 0, 0.15, 0, 0.16, 0.3, '#2e3236', G.cyl6);
    const dl = detailLevel(c);
    if (dl > 1) { cyl(mb, F, 0, 0.03, 0, 0.26, 0.06, '#23282c', G.cyl6); cyl(mb, F, 0, 0.34, 0, 0.11, 0.08, '#3b4147', G.cyl6); cyl(mb, F, 0, 3.0, 0, 0.1, 0.06, '#3b4147', G.cyl6); }
    for (const s of [-1, 1]) {
      box(mb, F, 0, 3.35, s * 0.2, 0.34, 1.0, 0.24, '#151719');
      [[LIGHT.red, '#ff2d2d', 3.68], [LIGHT.yellow, '#ffc21a', 3.35], [LIGHT.green, '#2dff7a', 3.02]].forEach(([ph, cc, y]) => {
        gb.phase = ph; box(gb, F, 0, y, s * 0.33, 0.2, 0.2, 0.03, cc);
        if (dl > 1) box(mb, F, 0, y + 0.13, s * 0.37, 0.24, 0.03, 0.12, '#0e1011');                     // visera
      });
      gb.phase = LIGHT.steady;
      box(mb, F, 0, 3.92, s * 0.36, 0.3, 0.05, 0.14, '#151719');
    }
    gb.phase = LIGHT.green; box(gb, F, 0.14, 2.3, 0, 0.04, 0.22, 0.16, '#2dff7a'); gb.phase = LIGHT.steady;
    box(c.b('metal'), F, 0.12, 2.62, 0, 0.06, 0.26, 0.3, '#151719'); gb.phase = LIGHT.red; box(gb, F, 0.155, 2.62, -0.06, 0.01, 0.16, 0.07, '#ff9a2e'); box(gb, F, 0.155, 2.62, 0.06, 0.01, 0.16, 0.07, '#ff9a2e'); gb.phase = LIGHT.steady;   // cuenta regresiva   // peatonal
  };
  // Neón "VANS · OFF THE WALL" sobre el techo de la parada NO del Metrobus, de frente al spawn.
  function neonSpot(lv) {
    const sp = lv.spawn || { x: 0, z: -60 };
    const rails = (lv.features || []).filter(f => f.type === 'rail' && /(^|-)mb(-|$)|metrobus/i.test(f.id || ''));
    if (!rails.length) return null;
    const f = rails.slice().sort((a, b) => Math.abs(Math.atan2(a.x1 - sp.x, Math.min(a.z1, a.z2) - sp.z)) - Math.abs(Math.atan2(b.x1 - sp.x, Math.min(b.z1, b.z2) - sp.z)))
      .find(r => Math.min(r.z1, r.z2) > sp.z) || rails[0];
    const zNear = Math.min(f.z1, f.z2) > sp.z ? Math.min(f.z1, f.z2) : Math.max(f.z1, f.z2);
    return { x: (f.x1 + f.x2) / 2, z: zNear + (zNear > sp.z ? -0.5 : 0.5), rot: zNear > sp.z ? Math.PI : 0, y: 3.85 };
  }
  function buildExtras(c, lv) {
    for (const k of trafficLightSpots(lv)) W.models.semaforo(c, k);
    const ns = neonSpot(lv);
    if (ns) {
      const F = frameAt(ns.x, ns.z, ns.rot), mb = c.b('metal'), W2 = 7, H2 = 2.4;
      for (const sx of [-1, 1]) rod(mb, F, [sx * 2.6, ns.y, 0.6], [sx * 2.6, ns.y + 0.5, 0.15], 0.05, '#2b2e31');
      box(mb, F, 0, ns.y + 0.5 + H2 / 2, 0.08, W2 + 0.2, H2 + 0.2, 0.08, '#121315');
      const tex = c.canvasTex(1024, 352, (g) => {
        g.clearRect(0, 0, 1024, 352); g.textAlign = 'center'; g.textBaseline = 'middle';
        for (let i = 0; i < 32; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2 === 0) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(i * 32, 320 + j * 16, 32, 16); }
        const tube = (txt, y, px, colr, glow) => { g.font = `${px}px ${FONT}`; g.shadowColor = glow; g.shadowBlur = 28; g.strokeStyle = colr; g.lineWidth = 7; g.strokeText(txt, 512, y, 940); g.shadowBlur = 12; g.fillStyle = 'rgba(255,255,255,.9)'; g.fillText(txt, 512, y, 940); };
        void tube; drawVansLogo(g, 192, 14, 640, { neon: true });
      }, { text: true });
      const mat = c.track(new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false }));
      neon = new T.Mesh(c.track(new T.PlaneGeometry(W2, H2)), mat);
      neon.position.copy(V3(...lp(F, 0, ns.y + 0.5 + H2 / 2, 0.14))); neon.rotation.y = ns.rot; c.add(neon);
      c.halo(...lp(F, 0, ns.y + 0.5 + H2 * 0.62, 0.5), '#ff3a4a');
    }
    if (halos.length) {
      const pos = [], cols = [];
      halos.forEach(([x, y, z, cc]) => { pos.push(x, y, z); const k = col(cc); cols.push(k.r, k.g, k.b); });
      const g = c.track(new T.BufferGeometry());
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(cols, 3));
      const pm = c.track(new T.PointsMaterial({ size: 3.2, map: haloTex(c), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, opacity: 0.75, toneMapped: false }));
      const pts = new T.Points(g, pm); pts.renderOrder = 10; c.add(pts);
    }
    if (beaconPos) {
      beacon = new T.Sprite(c.track(new T.SpriteMaterial({ map: haloTex(c), color: '#ff4136', transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })));
      beacon.position.set(beaconPos[0], beaconPos[1], beaconPos[2]); beacon.scale.set(4, 4, 1); c.add(beacon);
    }
  }
  // ---------------------------------------------------------------- foto oficial opcional para carteles
  function loadPoster(c, mat, url) {
    try {
      new T.TextureLoader().load(url, (tex) => {
        if (!root || !mat) return;
        if ('colorSpace' in tex) tex.colorSpace = T.SRGBColorSpace; else tex.encoding = T.sRGBEncoding;
        tex.anisotropy = maxAniso; disposables.push(tex); mat.map = tex; mat.needsUpdate = true;
      }, undefined, () => { /* sin foto: queda el cartel dibujado */ });
    } catch (e) { /* ignorar */ }
  }

  // ---------------------------------------------------------------- publicidades con zapatillas 3D que salen del marco
  // Por nivel: level.decor.shoeAds (si existe) o estos valores por defecto. Todas van en altura (y >= 9 m) sobre
  // fachadas, salvo la torre (unipole) de la plazoleta NE, que tiene un poste sólido (collider informado).
  W.shoeAdsDefaults = {
    'buenos-aires': [
      { x: 12.6, y: 13, z: 76, rot: Math.PI, w: 14, h: 7, pole: true, shoe3d: true, shoe: 'knu-skool', color: '#151515', accent: '#ffffff', text: 'KNU SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/knu-skool-lateral.png' },
      { x: 47.9, y: 15, z: -40, rot: -Math.PI / 2, w: 14, h: 7, shoe: 'old-skool', text: 'OLD SKOOL', sub: 'OFF THE WALL', photo: 'assets/ads/old-skool-checker-lateral.png' },
      { x: 86, y: 12, z: 8.9, rot: Math.PI, w: 12, h: 6, shoe: 'sk8-hi', text: 'SK8-HI', sub: 'OFF THE WALL', photo: 'assets/ads/sk8-hi-colgadas.png' },
      { x: -47.9, y: 15, z: 40, rot: Math.PI / 2, w: 13, h: 6.5, shoe: 'slip-on-checker', text: 'SLIP-ON', sub: 'CHECKERBOARD', photo: 'assets/ads/slip-on-checker-lateral.png' },
    ],
  };
  // pósters cuadrados en el dorso de los kioscos
  W.kioscoPosters = ['assets/ads/knu-skool-1.jpg', 'assets/ads/knu-skool-2.jpg', 'assets/ads/knu-skool-3.jpg'];
  // Carga una foto y la compone dentro de un cartel de canvas (sin foto, queda el diseño tipográfico).
  function composePhoto(tex, state, url) {
    try {
      new T.ImageLoader().load(url, (img) => {
        if (!root) return;
        state.img = img; const cv = tex.image, g = cv.getContext('2d');
        g.clearRect(0, 0, cv.width, cv.height); state.draw(g, cv.width, cv.height); tex.needsUpdate = true;
      }, undefined, () => { /* sin foto */ });
    } catch (e) { /* ignorar */ }
  }
  function photoTex(c, cw, ch, drawWith, url) {
    const state = { img: null };
    state.draw = (g, w, h) => drawWith(g, w, h, state.img);
    const tex = c.canvasTex(cw, ch, (g, w, h) => state.draw(g, w, h), { text: true });
    if (url) composePhoto(tex, state, url);
    return tex;
  }
  function fitImage(g, img, x, y, w, h) {
    const s = Math.min(w / img.width, h / img.height), iw = img.width * s, ih = img.height * s;
    g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  }
  function shoeAdsFor(lv) { const d = lv && lv.decor; return (d && d.shoeAds) || W.shoeAdsDefaults[lv && lv.id] || []; }
  W.shoeAds = (lv) => shoeAdsFor(lv || level);

  function adPoster(ad) {
    return (g, cw, ch, img) => {
      if (img) {   // foto oficial: encabezado Vans + foto sobre fondo beige + damero, con marco rojo/negro
        g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, cw, ch);
        const head = ch * 0.24, band = ch * 0.1, pad = ch * 0.03;
        g.fillStyle = '#ffffff'; g.fillRect(pad, head, cw - pad * 2, ch - head - band - pad);
        fitImage(g, img, pad, head, cw - pad * 2, ch - head - band - pad);
        const sq = band / 2;
        for (let i = 0; i * sq < cw; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0d0d0d' : '#f5f5f0'; g.fillRect(i * sq, ch - band + j * sq, sq, sq); }
        g.fillStyle = '#D3202F'; g.fillRect(0, head - ch * 0.025, cw, ch * 0.025);
        g.textBaseline = 'middle'; g.fillStyle = '#ffffff'; g.textAlign = 'left';
        g.font = `${Math.floor(head * 0.72)}px ${FONT}`; g.fillText(ad.text || 'VANS', cw * 0.035, head * 0.52, cw * 0.6);
        { const lw = head * 0.84 / LOGO_AR; drawVansLogo(g, cw - pad - lw, head * 0.06, lw); }
        g.fillStyle = '#0d0d0d'; g.fillRect(cw * 0.62, ch - band - ch * 0.11, cw * 0.38 - pad, ch * 0.09);
        g.textAlign = 'right'; g.fillStyle = '#ffffff'; g.font = `bold ${Math.floor(ch * 0.06)}px Arial, sans-serif`; g.fillText(SITE, cw - pad * 2.5, ch - band - ch * 0.065);
        g.strokeStyle = '#D3202F'; g.lineWidth = ch * 0.02; g.strokeRect(ch * 0.01, ch * 0.01, cw - ch * 0.02, ch - ch * 0.02);
        return;
      }
      g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, cw, ch);
      const band = ch * 0.14, sq = band / 2;
      for (let i = 0; i * sq < cw; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#0d0d0d' : '#f5f5f0'; g.fillRect(i * sq, ch - band + j * sq, sq, sq); }
      g.fillStyle = '#D3202F'; g.fillRect(0, ch - band - ch * 0.04, cw, ch * 0.04);
      g.fillStyle = '#D3202F'; g.beginPath(); g.moveTo(cw * 0.52, 0); g.lineTo(cw, 0); g.lineTo(cw, ch - band); g.lineTo(cw * 0.32, ch - band); g.fill();
      g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#ffffff';
      g.font = `${Math.floor(ch * 0.3)}px ${FONT}`; g.fillText(ad.text || 'VANS', cw * 0.04, ch * 0.24, cw * 0.62);
      g.font = `${Math.floor(ch * 0.1)}px ${FONT}`; g.fillText(ad.sub || 'OFF THE WALL', cw * 0.045, ch * 0.47, cw * 0.5);
      { const lw = ch * 0.2 / LOGO_AR; drawVansLogo(g, cw * 0.96 - lw, ch * 0.03, lw); }
      g.fillStyle = '#ffffff'; g.font = `bold ${Math.floor(ch * 0.06)}px Arial, sans-serif`; g.textAlign = 'right'; g.fillText(SITE, cw * 0.96, ch * 0.78);
    };
  }
  // Zapatilla de respaldo (si VS_Riders.buildShoe no está): mira a +Z, suela en y=0, largo 1.
  function fallbackShoe(b, M, model, color, accent) {
    const hi = model === 'sk8-hi', knu = model === 'knu-skool', low = model === 'authentic' || model === 'era' || /slip/.test(model);
    const white = '#f4f1e8', sole = knu ? 0.13 : 0.09;
    box(b, M, 0, sole / 2, 0, 0.38, sole, 1.0, white);                                        // suela
    box(b, M, 0, sole + 0.012, 0, 0.385, 0.025, 1.005, '#c9c2b4');                             // franja de la suela
    b.addGeo(G.sphere, place(M, 0, sole + 0.07, 0.3, 0.36, 0.2, 0.42), color);                 // puntera
    box(b, M, 0, sole + 0.12, -0.1, 0.36, low ? 0.2 : 0.26, 0.62, color);                     // capellada
    const collarY = hi ? 0.62 : (knu ? 0.4 : 0.34);
    box(b, M, 0, (sole + collarY) / 2 + 0.04, -0.36, 0.36, collarY - sole, 0.3, color);        // talón / caña
    b.addGeo(G.sphere, place(M, 0, collarY + 0.02, -0.33, knu ? 0.46 : 0.38, knu ? 0.16 : 0.08, 0.34), knu ? color : white); // cuello acolchado
    b.addGeo(G.sphere, place(M, 0, collarY + 0.02, 0.0, 0.26, knu ? 0.4 : 0.26, 0.14, 0, -0.5), color);  // lengüeta
    for (let i = 0; i < 4; i++) box(b, M, 0, sole + 0.27 + i * 0.04, 0.12 - i * 0.07, 0.2, 0.015, 0.03, white); // cordones
    if (!low) for (const sx of [-1, 1]) {                                                    // jazz stripe
      const r = knu ? 0.045 : 0.022, x = sx * 0.19;
      rod(b, M, [x, sole + 0.05, 0.2], [x, sole + 0.2, -0.08], r, accent);
      rod(b, M, [x, sole + 0.2, -0.08], [x, sole + 0.12, -0.36], r, accent);
    }
    if (low) for (const sx of [-1, 1]) box(b, M, sx * 0.182, sole + 0.13, -0.05, 0.02, 0.05, 0.3, accent);
  }
  // Hornea la zapatilla del módulo de riders en el batch sólido (0 draw calls extra).
  function bakeShoe(b, M, model, ad) {
    const R = window.VS_Riders;
    if (!R || typeof R.buildShoe !== 'function') return false;
    let obj = null;
    try { obj = R.buildShoe(model, { color: ad.color, accent: ad.accent, scale: 1, legacy: true }); } catch (e) { return false; }
    if (!obj || !obj.isObject3D) return false;
    obj.updateMatrixWorld(true);
    const bb = new T.Box3().setFromObject(obj), size = bb.getSize(V3()), L = Math.max(size.x, size.z) || 1;
    const N = new T.Matrix4().makeScale(1 / L, 1 / L, 1 / L).multiply(new T.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2));
    const base = new T.Matrix4().multiplyMatrices(M, N);
    let ok = false;
    obj.traverse(o => {
      if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
      const g = o.geometry; if (!g.attributes.normal) g.computeVertexNormals();
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      const colr = (m && m.vertexColors && g.attributes.color) ? null : (m && m.color) ? m.color.clone() : new T.Color('#888');
      b.addGeo(g, new T.Matrix4().multiplyMatrices(base, o.matrixWorld), colr); ok = true;
    });
    // no se libera nada: materiales y geometrías pueden ser compartidos por el módulo de riders (la copia horneada es nuestra)
    return ok;
  }
  function buildShoeAds(c, lv) {
    const sb = c.b('solid'), mb = c.b('metal'), gb = c.b('glow'), geo = c.track(new T.PlaneGeometry(1, 1));
    shoeAdsFor(lv).forEach((ad, i) => {
      const F = frameAt(ad.x, ad.z, ad.rot || 0), w = ad.w || 12, h = ad.h || 6;
      if (ad.pole) {                                                                         // torre unipolar
        rod(mb, F, [0, 0, -0.35], [0, ad.y - h / 2, -0.35], 0.35, '#3a3f43', G.cyl16);
        cyl(mb, F, 0, 0.2, -0.35, 0.6, 0.4, '#2e3236', G.cyl16);
        box(mb, F, 0, ad.y - h / 2 - 0.3, 0.3, w + 0.6, 0.12, 1.4, '#2e3236');               // pasarela
        box(sb, F, 0, ad.y, -0.35, w + 0.3, h + 0.3, 0.5, '#1b1d1f');                        // dorso
      }
      box(mb, F, 0, ad.y, 0.04, w + 0.4, h + 0.4, 0.22, '#1a1c1e');                          // marco
      for (const sy of [-1, 1]) box(gb, F, 0, ad.y + sy * (h / 2 + 0.17), 0.17, w + 0.45, 0.08, 0.05, '#ff3344');
      for (const sx of [-1, 1]) box(gb, F, sx * (w / 2 + 0.17), ad.y, 0.17, 0.08, h + 0.4, 0.05, '#ff3344');
      for (let k = 0; k < 3; k++) {                                                          // reflectores
        const x = (k - 1) * w / 3;
        rod(mb, F, [x, ad.y + h / 2 + 0.2, 0.1], [x, ad.y + h / 2 + 0.3, 1.2], 0.03, '#3a3d40');
        box(gb, F, x, ad.y + h / 2 + 0.25, 1.25, 0.5, 0.12, 0.25, '#fff4d6');
        { const p = lp(F, x, ad.y + h / 2 + 0.15, 1.25); c.halo(p[0], p[1], p[2], '#fff0cc'); }
      }
      const cw = 1024, ch = clamp(Math.round(1024 * h / w), 128, 1024);
      const mat = c.track(new T.MeshBasicMaterial({ map: photoTex(c, cw, ch, adPoster(ad), ad.photo), toneMapped: false }));
      if (ad.image) loadPoster(c, mat, ad.image);   // afiche completo ya diseñado (reemplaza todo)
      const m = new T.Mesh(geo, mat); m.scale.set(w, h, 1); m.rotation.y = ad.rot || 0;
      m.position.copy(V3(...lp(F, 0, ad.y, 0.16))); c.add(m);
      // zapatilla gigante saliendo del marco: de perfil, puntera cruzando el borde derecho
      if (!ad.shoe3d) return;
      const L = w * 0.62, model = ad.shoe || 'knu-skool';
      const S = place(F, w * 0.16, ad.y - h * 0.42, 1.0 + L * 0.12, L, L, L, Math.PI / 2, 0, 0.12);
      let ap = null; try { ap = approvedMeshes(model, ad.accent); } catch (e) { ap = null; }
      if (ap) { ap.forEach(p => { const q = new T.Mesh(c.track(p.geo.applyMatrix4(new T.Matrix4().multiplyMatrices(S, new T.Matrix4().makeScale(1 / 0.3, 1 / 0.3, 1 / 0.3)))), p.mat); c.add(q); }); }
      else if (!bakeShoe(sb, S, model, ad)) fallbackShoe(sb, S, model, ad.color || '#151515', ad.accent || '#ffffff');
    });
  }

  // ---------------------------------------------------------------- fichas de damero coleccionables
  let checkers = null;
  function buildCheckers(c, lv) {
    checkers = null;
    const list = lv.checkers || [];
    if (!list.length) return;
    const geo = c.track(new T.CylinderGeometry(0.34, 0.34, 0.09, 24, 1)); geo.rotateX(Math.PI / 2);
    const face = c.canvasTex(64, 64, (g) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + j) % 2 ? '#111111' : '#f6f4ee'; g.fillRect(i * 16, j * 16, 16, 16); } }, { aniso: 2 });
    const rim = c.track(new T.MeshLambertMaterial({ color: '#D3202F', emissive: '#4a070c' }));
    const faceM = c.track(new T.MeshLambertMaterial({ map: face, emissive: '#2a2a2a' }));
    const goldIdx = [], slot = new Int32Array(list.length);
    let nN = 0; list.forEach((ck, i) => { if (ck.gold) { slot[i] = goldIdx.length; goldIdx.push(i); } else slot[i] = nN++; });
    const mesh = new T.InstancedMesh(geo, [rim, faceM, faceM], Math.max(1, nN)); mesh.count = nN;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage); mesh.castShadow = false; mesh.frustumCulled = false; c.add(mesh);
    let gmesh = null, gHalo = null;
    if (goldIdx.length) {
      const gface = c.canvasTex(64, 64, (g) => { for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { g.fillStyle = (i + j) % 2 ? '#5a3a08' : '#ffe6a0'; g.fillRect(i * 16, j * 16, 16, 16); } }, { aniso: 2 });
      const grim = c.track(new T.MeshPhongMaterial({ color: '#d9a426', emissive: '#6a4300', specular: new T.Color('#fff2c0'), shininess: 90 }));
      const gfaceM = c.track(new T.MeshPhongMaterial({ map: gface, color: '#ffe08a', emissive: '#4a3000', specular: new T.Color('#fff2c0'), shininess: 80 }));
      gmesh = new T.InstancedMesh(geo, [grim, gfaceM, gfaceM], goldIdx.length);
      gmesh.instanceMatrix.setUsage(T.DynamicDrawUsage); gmesh.castShadow = false; gmesh.frustumCulled = false; c.add(gmesh);
      const hp = new Float32Array(goldIdx.length * 3), hg = c.track(new T.BufferGeometry()); hg.setAttribute('position', new T.BufferAttribute(hp, 3));
      gHalo = new T.Points(hg, c.track(new T.PointsMaterial({ size: 2.2, map: haloTex(c), color: '#ffc94a', transparent: true, opacity: 0.8, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })));
      gHalo.frustumCulled = false; gHalo.renderOrder = 11; c.add(gHalo);
    }
    // chispas al juntar: un solo Points con pool fijo
    const P = 96, pos = new Float32Array(P * 3).fill(-1000), cols = new Float32Array(P * 3);
    for (let i = 0; i < P; i++) { const k = col(i % 3 ? '#ffffff' : '#ff3344'); cols.set([k.r, k.g, k.b], i * 3); }
    const pg = c.track(new T.BufferGeometry()); pg.setAttribute('position', new T.BufferAttribute(pos, 3)); pg.setAttribute('color', new T.BufferAttribute(cols, 3));
    const pts = new T.Points(pg, c.track(new T.PointsMaterial({ size: 0.45, map: haloTex(c), vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, toneMapped: false })));
    pts.frustumCulled = false; pts.renderOrder = 11; c.add(pts);
    checkers = { list, mesh, gmesh, gHalo, slot, sparkT: 0, taken: new Uint8Array(list.length), pop: new Float32Array(list.length), parts: Array.from({ length: P }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 })), pg, next: 0 };
    stepCheckers(0, null);
  }
  const _cq = new T.Quaternion(), _cp = new T.Vector3(), _cs = new T.Vector3(), _cm = new T.Matrix4();
  function stepCheckers(dt, s) {
    if (!checkers) return;
    const { list, mesh, gmesh, gHalo, slot, taken, pop, parts, pg } = checkers, tk = s && s.checkerTaken;
    const hArr = gHalo ? gHalo.geometry.attributes.position.array : null;
    for (let i = 0; i < list.length; i++) {
      const now = tk ? !!tk[i] : (s ? false : !!taken[i] && false);
      if (now && !taken[i]) {                                                            // ¡pop!
        taken[i] = 1; pop[i] = 0.28;
        for (let k = 0; k < (list[i].gold ? 22 : 10); k++) {
          const p = parts[checkers.next = (checkers.next + 1) % parts.length], a = Math.random() * 6.283, sp = 1.5 + Math.random() * 2.5;
          Object.assign(p, { life: 0.6 + Math.random() * 0.3, x: list[i].x, y: list[i].y, z: list[i].z, vx: Math.cos(a) * sp, vy: 1.5 + Math.random() * 3, vz: Math.sin(a) * sp });
        }
      } else if (!now && taken[i] && (tk || !s)) { taken[i] = 0; pop[i] = 0; }
      const ck = list[i];
      let sc = 1, spin = time * 2.4 + i * 0.7;
      if (taken[i]) {
        if (pop[i] > 0) { pop[i] = Math.max(0, pop[i] - dt); const u = 1 - pop[i] / 0.28; sc = 1 + u * 0.9; spin += u * 12; if (pop[i] === 0) sc = 0; }
        else sc = 0;
      }
      if (ck.gold) { sc *= 1.35; spin *= 1.3; }
      _cq.setFromAxisAngle(UP, spin);
      const cy = (ck.y != null ? ck.y : 1) + Math.sin(time * 2.6 + i) * 0.12;
      _cm.compose(_cp.set(ck.x, cy, ck.z), _cq, _cs.setScalar(sc || 1e-4));
      if (ck.gold && gmesh) { gmesh.setMatrixAt(slot[i], _cm); const h = slot[i] * 3; hArr[h] = ck.x; hArr[h + 1] = taken[i] && !pop[i] ? -1000 : cy; hArr[h + 2] = ck.z; }
      else mesh.setMatrixAt(slot[i], _cm);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (gmesh) {
      gmesh.instanceMatrix.needsUpdate = true; gHalo.geometry.attributes.position.needsUpdate = true;
      gHalo.material.opacity = 0.55 + Math.sin(time * 5) * 0.25; gHalo.material.size = 2 + Math.sin(time * 3.3) * 0.35;
      checkers.sparkT -= dt;
      if (checkers.sparkT < 0) {                                                         // destellos sueltos en las doradas visibles
        checkers.sparkT = 0.12;
        const gi = list.findIndex((ck, i) => ck.gold && !taken[i] && Math.random() < 0.35);
        if (gi >= 0) { const p = parts[checkers.next = (checkers.next + 1) % parts.length], a = Math.random() * 6.283; Object.assign(p, { life: 0.45, x: list[gi].x + Math.cos(a) * 0.4, y: list[gi].y + 0.4, z: list[gi].z + Math.sin(a) * 0.4, vx: 0, vy: 1.2, vz: 0 }); }
      }
    }
    const arr = pg.attributes.position.array; let live = false;
    parts.forEach((p, k) => {
      if (p.life > 0) {
        p.life -= dt; p.vy -= 9 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; live = true;
        arr[k * 3] = p.x; arr[k * 3 + 1] = p.life > 0 ? p.y : -1000; arr[k * 3 + 2] = p.z;
      } else if (arr[k * 3 + 1] !== -1000) { arr[k * 3 + 1] = -1000; live = true; }
    });
    if (live || dt === 0) pg.attributes.position.needsUpdate = true;
  }

  // ---------------------------------------------------------------- atlas promocional (afiches con fotos, frente de local, pendones)
  // 2048 x 1280: 4 afiches de 512x512 arriba; fachada "VANS STORE" (2048x192); 2 pendones de 186x576.
  const PROMO_PHOTOS = ['assets/ads/modelo-old-skool.jpg', 'assets/ads/modelo-sk8-hi.jpg', 'assets/ads/modelo-slip-on.jpg', 'assets/ads/knu-skool-2.jpg'];
  const PROMO_TITLES = ['OLD SKOOL', 'SK8-HI', 'SLIP-ON', 'KNU SKOOL'];
  function promoUV(kind, i = 0) {
    const W2 = 2048, H2 = 1280, r = (x0, y0, x1, y1) => [[x0 / W2, 1 - y1 / H2], [x1 / W2, 1 - y1 / H2], [x1 / W2, 1 - y0 / H2], [x0 / W2, 1 - y0 / H2]];
    if (kind === 'poster') return r(i * 512, 0, i * 512 + 512, 512);
    if (kind === 'store') return r(0, 512, 2048, 704);
    if (kind === 'mural') return r(372 + i * 838, 704, 372 + i * 838 + 838, 1152);
    if (kind === 'street') return r(372 + i * 335, 1152, 372 + i * 335 + 335, 1280);
    return r(i * 186, 704, i * 186 + 186, 1280);
  }
  const STREETS = ['AV. 9 DE JULIO', 'AV. CORRIENTES', 'CARLOS PELLEGRINI', 'CERRITO', 'BAR NOTABLE'];
  function drawExtras(g) {
    const R = rng(5150);
    // mural 0: checker y skate
    { const x = 372, y = 704, w = 838, h = 448, gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#5b2a86'); gr.addColorStop(0.55, '#d3202f'); gr.addColorStop(1, '#f39c12'); g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.translate(x + w / 2, y + h * 0.75); g.rotate(-0.25);
      for (let i = -14; i < 14; i++) for (let j = 0; j < 3; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f5f5f0'; g.fillRect(i * 40, j * 40 - 60, 40, 40); }
      g.restore();
      g.save(); g.translate(x + 600, y + 170); g.rotate(-0.5); g.fillStyle = '#111'; g.beginPath(); g.ellipse(0, 0, 150, 34, 0, 0, 7); g.fill(); g.fillStyle = '#f2c230'; g.fillRect(-110, 26, 26, 26); g.fillRect(84, 26, 26, 26); g.restore();
      g.font = `96px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 10; g.strokeStyle = '#111'; g.strokeText('OFF THE WALL', x + 30, y + 90, 520); g.fillStyle = '#fff'; g.fillText('OFF THE WALL', x + 30, y + 90, 520);
      for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + R() * 0.6})`; g.beginPath(); g.arc(x + R() * w, y + R() * h, 1 + R() * 4, 0, 7); g.fill(); }
      for (let i = 0; i < 12; i++) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x + 40 + i * 22 + R() * 8, y + 130, 4, 20 + R() * 40); }
      drawVansLogo(g, x + 40, y + 300, 220); }
    // mural 1: Buenos Aires al atardecer
    { const x = 1210, y = 704, w = 838, h = 448, gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#1f6f8b'); gr.addColorStop(0.6, '#f6a35c'); gr.addColorStop(1, '#f4d58d'); g.fillStyle = gr; g.fillRect(x, y, w, h);
      g.fillStyle = '#fff6e8'; g.beginPath(); g.moveTo(x + 400, y + 360); g.lineTo(x + 420, y + 70); g.lineTo(x + 430, y + 40); g.lineTo(x + 440, y + 70); g.lineTo(x + 460, y + 360); g.fill();
      for (let i = 0; i < 26; i++) { g.fillStyle = ['#8d6bc8', '#a07fd8', '#b494e0'][i % 3]; g.beginPath(); g.arc(x + (i < 13 ? 60 + i * 22 : 520 + (i - 13) * 22), y + 300 + R() * 40, 30 + R() * 20, 0, 7); g.fill(); }
      for (let i = 0; i < 21; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#f5f5f0'; g.fillRect(x + i * 40, y + 368 + j * 40, 40, 40); }
      g.font = `84px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 9; g.strokeStyle = '#2a1430'; g.strokeText('BUENOS AIRES', x + w / 2, y + 120, 760); g.fillStyle = '#ffe9c4'; g.fillText('BUENOS AIRES', x + w / 2, y + 120, 760);
      g.font = `46px ${FONT}`; g.fillStyle = '#d3202f'; g.fillText('SKATE · BMX', x + w / 2, y + 190, 400); }
    // carteles de calles (placa negra, letras blancas) y cartel del bar notable con fileteado
    STREETS.forEach((t, i) => {
      const x = 372 + i * 335, y = 1152;
      if (i < 4) { g.fillStyle = '#121416'; g.fillRect(x, y, 335, 128); g.strokeStyle = '#e9e6dc'; g.lineWidth = 5; g.strokeRect(x + 8, y + 8, 319, 112); g.fillStyle = '#ffffff'; g.font = `50px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, x + 167, y + 66, 300); }
      else { g.fillStyle = '#2b1810'; g.fillRect(x, y, 335, 128); g.strokeStyle = '#e8b93c'; g.lineWidth = 4; g.strokeRect(x + 6, y + 6, 323, 116); filete(g, x + 30, y + 64, 0.55, 1); filete(g, x + 305, y + 64, 0.55, -1); g.fillStyle = '#f3d27a'; g.font = `44px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('BAR NOTABLE', x + 167, y + 52, 220); g.font = 'bold 20px Georgia, serif'; g.fillText('CAFÉ · CONFITERÍA', x + 167, y + 96, 220); }
    });
  }
  function promoAtlas() {
    const imgs = [];
    const draw = (g) => {
      g.clearRect(0, 0, 2048, 1280);
      for (let i = 0; i < 4; i++) {
        const x = i * 512; g.fillStyle = '#0d0d0d'; g.fillRect(x, 0, 512, 512);
        g.fillStyle = '#ffffff'; g.fillRect(x + 16, 110, 480, 300);
        if (imgs[i]) fitImage(g, imgs[i], x + 16, 110, 480, 300);
        g.fillStyle = '#ffffff'; g.textAlign = 'left'; g.textBaseline = 'middle'; g.font = `64px ${FONT}`; g.fillText(PROMO_TITLES[i], x + 24, 58, 290);
        drawVansLogo(g, x + 340, 18, 150);
        for (let k = 0; k < 16; k++) for (let j = 0; j < 2; j++) { g.fillStyle = (k + j) % 2 ? '#0d0d0d' : '#f5f5f0'; g.fillRect(x + k * 32, 452 + j * 30, 32, 30); }
        g.fillStyle = '#D3202F'; g.fillRect(x, 412, 512, 40); g.fillStyle = '#fff'; g.font = 'bold 28px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(SITE, x + 256, 433);
      }
      // fachada del local
      g.fillStyle = '#0d0d0d'; g.fillRect(0, 512, 2048, 192); g.fillStyle = '#D3202F'; g.fillRect(0, 512, 2048, 12); g.fillRect(0, 692, 2048, 12);
      drawVansLogo(g, 60, 540, 300); g.fillStyle = '#fff'; g.textAlign = 'left'; g.font = `110px ${FONT}`; g.fillText('VANS STORE', 420, 612, 900);
      g.font = 'bold 64px Arial, sans-serif'; g.fillStyle = '#ffffff'; g.textAlign = 'right'; g.fillText(SITE, 1990, 612, 640);
      // pendones: negro con damero y rojo con logo
      for (let d = 0; d < 2; d++) {
        const x = d * 186, y = 704; g.fillStyle = d ? '#D3202F' : '#0d0d0d'; g.fillRect(x, y, 186, 576);
        drawVansLogo(g, x + 13, y + 40, 160);
        for (let k = 0; k < 6; k++) for (let j = 0; j < 8; j++) { g.fillStyle = (k + j) % 2 ? (d ? '#D3202F' : '#0d0d0d') : '#f5f5f0'; g.fillRect(x + k * 31, y + 150 + j * 31, 31, 31); }
        g.save(); g.translate(x + 93, y + 520); g.fillStyle = '#fff'; g.font = 'bold 22px Arial, sans-serif'; g.textAlign = 'center'; g.fillText(SITE, 0, 0, 176); g.restore();
        g.fillStyle = '#fff'; g.font = `40px ${FONT}`; g.textAlign = 'center'; g.fillText('OFF THE', x + 93, y + 430, 170); g.fillText('WALL', x + 93, y + 472, 170);
      }
    };
    const draw0 = draw; const drawAll = (g) => { draw0(g); drawExtras(g); };
    const tex = canvasTex(2048, 1280, drawAll, { text: true });
    PROMO_PHOTOS.forEach((url, i) => {
      try { new T.ImageLoader().load(url, (im) => { imgs[i] = im; const g = tex.image.getContext('2d'); drawAll(g); tex.needsUpdate = true; }, undefined, () => {}); } catch (e) { /* sin foto */ }
    });
    return tex;
  }
  // Atriles (A-frame) en veredas de Corrientes: SÓLIDOS (collider box 0.7 x 0.55, h 1.0) — informados al coordinador.
  W.aFrameSpots = { 'buenos-aires': [{ x: 52, z: 7.9, rot: Math.PI }, { x: 59.5, z: 7.9, rot: Math.PI }, { x: -60, z: -7.9, rot: 0 }, { x: -78, z: 7.9, rot: Math.PI }] };
  // Afiches luminosos en fachadas (en altura, no sólidos para el juego) y local Vans en la esquina de Corrientes.
  W.promoSpots = {
    'buenos-aires': {
      posters: [{ x: -48, z: -82, rot: Math.PI / 2, y: 7.5 }, { x: 48, z: 82, rot: -Math.PI / 2, y: 7.5 }, { x: 48, z: -82, rot: -Math.PI / 2, y: 7.5 }, { x: -48, z: 84, rot: Math.PI / 2, y: 7.5 }, { x: -75, z: -9, rot: 0, y: 7 }],
      store: { x: 55.5, z: 9, rot: Math.PI, w: 12 },
    },
  };
  function buildPromos(c, lv) {
    const pb = c.b('promo'), sb = c.b('solid'), mb = c.b('metal'), sg = c.b('signs'), gb = c.b('glow'), spots = W.promoSpots[lv.id] || {};
    (spots.posters || []).forEach((p, i) => {
      const F = frameAt(p.x, p.z, p.rot), sz = 4;
      box(sb, F, 0, p.y, 0.3, sz + 0.3, sz + 0.3, 0.6, '#1a1c1e');
      fquad(pb, F, -sz / 2, p.y - sz / 2, sz / 2, p.y + sz / 2, 0.62, '#fff', promoUV('poster', i % 4));
      for (const sy of [-1, 1]) box(gb, F, 0, p.y + sy * (sz / 2 + 0.12), 0.62, sz + 0.3, 0.06, 0.04, '#ff3344');
    });
    const st = spots.store;
    if (st) {
      const F = frameAt(st.x, st.z, st.rot), w = st.w;
      box(sb, F, 0, 4.1, 0.2, w + 0.4, 1.4, 0.4, '#0d0d0d');
      fquad(pb, F, -w / 2, 3.55, w / 2, 4.65, 0.41, '#fff', promoUV('store'));
      box(sb, F, 0, 1.65, 0.12, w, 3.3, 0.24, '#151515');
      fquad(sg, F, -w / 2 + 0.3, 0.15, w / 2 - 0.3, 3.15, 0.25, '#fff', signUV(10, 0, 1, 2));
      for (const x of [-w / 2 + 0.15, -1.3, 1.3, w / 2 - 0.15]) box(sb, F, x, 1.65, 0.3, 0.22, 3.3, 0.14, '#222');
      for (let x = -w / 2; x < w / 2; x += 0.5) box(sb, F, x + 0.25, 0.02, 0.9, 0.48, 0.02, 0.5, ((Math.round((x + w) / 0.5)) % 2) ? '#111' : '#f4f1ea'); // alfombra damero
      { const p = lp(F, 0, 4.9, 0.8); c.halo(p[0], p[1], p[2], '#ffffff'); }
    }
    for (const a of W.aFrameSpots[lv.id] || []) {
      const F = frameAt(a.x, a.z, a.rot);
      for (const sd of [-1, 1]) {
        const Fs = new T.Matrix4().multiplyMatrices(F, place(null, 0, 0, sd * 0.2, 1, 1, 1, sd < 0 ? Math.PI : 0, 0.2));
        box(sb, Fs, 0, 0.5, 0, 0.62, 0.98, 0.04, '#1b1b1b');
        fquad(pb, Fs, -0.27, 0.32, 0.27, 0.86, 0.025, '#fff', promoUV('poster', (Math.abs(Math.round(a.x)) + (sd > 0 ? 1 : 0)) % 4));
      }
    }
  }

  // ---------------------------------------------------------------- bordes del mapa: vallado con cinta + hinchada
  let PLAYER = '';
  function cleanName(n) {
    let t = String(n == null ? '' : n).replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufe0f]/g, '');
    try { t = t.replace(/[^\p{L}\p{M}'’\- ]/gu, ''); } catch (e) { t = t.replace(/[^A-Za-zÀ-ÿ'’\- ]/g, ''); }
    t = (t.trim().split(/\s+/)[0] || '').slice(0, 14);
    return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
  }
  let nameTex = null;
  function nameBannerTex() {
    return canvasTex(1024, 256, nameDraw, { text: true });
  }
  function nameDraw(g) {
    {
      g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, 1024, 256);
      g.strokeStyle = '#D3202F'; g.lineWidth = 14; g.strokeRect(7, 7, 1010, 242);
      for (let k = 0; k < 32; k++) { g.fillStyle = k % 2 ? '#0d0d0d' : '#f5f5f0'; g.fillRect(k * 32, 222, 32, 20); }
      g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `110px ${FONT}`; g.fillText(cheerText(), 512, 96, 960);
      drawVansLogo(g, 250, 162, 120); g.font = 'bold 40px Arial, sans-serif'; g.textAlign = 'left'; g.fillText(SITE, 400, 188, 480);
    }
  }
  function cheerText() {
    const lang = PINFO.lang || (window.VS_UI && VS_UI.lang) || 'es', ch = level && level.cheer;
    const tpl = (ch && (ch[lang] || ch.es || ch.en)) || (lang === 'en' ? 'GO {nombre}!' : '¡VAMOS {nombre}!');
    return tpl.replace(/\{(nombre|name)\}/g, PLAYER || 'RIDER').toUpperCase();
  }
  W.setPlayer = function (p) {
    PLAYER = cleanName(p && (p.name != null ? p.name : p));
    if (p && typeof p === 'object') PINFO = { outfitId: p.outfitId, lang: p.lang, countryId: p.countryId, vehicle: p.vehicle, gender: p.gender };
    redrawStore();
    for (const k in heroMeshes) heroMeshes[k].visible = k === heroModel();
    if (nameTex && nameTex.image) { const g = nameTex.image.getContext('2d'); g.clearRect(0, 0, 1024, 256); nameDraw(g); nameTex.needsUpdate = true; }
    return PLAYER;
  };
  let cheerLevel = 0;
  W.cheer = function (amount) { cheerLevel = Math.min(1.6, cheerLevel + (amount == null ? 1 : amount)); };

  // Tramos abiertos del borde de playArea (no tapados por otra zona jugable ni por manzanas).
  function openEdges(lv) {
    const pa = lv.playArea || [], blocks = lv.blocks || [], out = [];
    const inRect = (r, x, z, m = 0) => x > r.x1 - m && x < r.x2 + m && z > r.z1 - m && z < r.z2 + m;
    const free = (x, z) => !pa.some(r => inRect(r, x, z)) && !blocks.some(b => inRect(b, x, z, 0.6));
    for (const r of pa) {
      const sides = [[r.x1, r.z1, r.x2, r.z1, 0, -1], [r.x2, r.z2, r.x1, r.z2, 0, 1], [r.x2, r.z1, r.x2, r.z2, 1, 0], [r.x1, r.z2, r.x1, r.z1, -1, 0]];
      for (const [ax, az, bx, bz, nx, nz] of sides) {
        const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L); let start = null;
        for (let i = 0; i <= n; i++) {
          const t = Math.min(1, (i + 0.5) / n), x = lerp(ax, bx, t) + nx * 1.5, z = lerp(az, bz, t) + nz * 1.5, ok = i < n && free(x, z);
          if (ok && start == null) start = i;
          if ((!ok || i === n) && start != null) {
            const t0 = start / n, t1 = Math.min(1, i / n);
            if ((t1 - t0) * L >= 2.5) out.push({ x0: lerp(ax, bx, t0), z0: lerp(az, bz, t0), x1: lerp(ax, bx, t1), z1: lerp(az, bz, t1), nx, nz, L: (t1 - t0) * L });
            start = null;
          }
        }
      }
    }
    return out;
  }
  W.openEdges = (lv) => openEdges(lv || level || {});

  let crowd = null;
  function personGeos(c) {
    const body = new Builder();
    box(body, null, -0.1, 0.42, 0, 0.15, 0.84, 0.17, '#3b3b3b'); box(body, null, 0.1, 0.42, 0, 0.15, 0.84, 0.17, '#3b3b3b');
    box(body, null, 0, 1.12, 0, 0.46, 0.6, 0.26, '#ffffff'); box(body, null, 0, 1.44, 0, 0.2, 0.08, 0.16, '#ffffff');
    box(body, null, -0.1, 0.04, 0.04, 0.16, 0.08, 0.26, '#d8d8d8'); box(body, null, 0.1, 0.04, 0.04, 0.16, 0.08, 0.26, '#d8d8d8');
    const head = new Builder(); head.addGeo(G.ico0, place(null, 0, 0, 0, 0.14, 0.16, 0.14), '#ffffff');
    box(head, null, 0, 0.07, -0.02, 0.27, 0.12, 0.27, '#3a2a20');                                             // pelo / gorra
    const arms = new Builder();
    for (const sx of [-1, 1]) arms.addGeo(G.box, place(null, sx * 0.3, 0.3, 0, 0.11, 0.62, 0.12, 0, 0, -sx * 0.28), '#ffffff');
    const geo = (b) => { const m = b.build(null, {}); return c.track(m.geometry); };
    return { body: geo(body), head: geo(head), arms: geo(arms) };
  }
  function buildEdges(c, lv) {
    crowd = null;
    const edges = openEdges(lv);
    if (!edges.length) return;
    const mb = c.b('metal'), sg = c.b('signs'), nb = c.b('names'), rnd = rng(hash((lv.id || '') + ':crowd'));
    const tapeUV = signUV(15), total = edges.reduce((a, e) => a + e.L, 0), MAXP = 280;
    const spacing = Math.max(0.75, total * 2 / MAXP), people = [];
    for (const e of edges) {
      const ux = (e.x1 - e.x0) / e.L, uz = (e.z1 - e.z0) / e.L, rot = Math.atan2(e.nx, e.nz);
      // postes cada ~3 m y cinta a dos alturas, impresa de los dos lados
      const nP = Math.max(1, Math.round(e.L / 3));
      for (let i = 0; i <= nP; i++) {
        const x = lerp(e.x0, e.x1, i / nP) + e.nx * 0.3, z = lerp(e.z0, e.z1, i / nP) + e.nz * 0.3;
        rod(mb, null, [x, 0, z], [x, 1.12, z], 0.035, '#c9ced1'); cyl(mb, null, x, 0.02, z, 0.18, 0.04, '#2a2d30', G.cyl16);
        if (i === nP) break;
        const x2 = lerp(e.x0, e.x1, (i + 1) / nP) + e.nx * 0.3, z2 = lerp(e.z0, e.z1, (i + 1) / nP) + e.nz * 0.3;
        for (const y of [0.78, 1.05]) {
          sg.quad([x2, y - 0.11, z2], [x, y - 0.11, z], [x, y + 0.11, z], [x2, y + 0.11, z2], '#fff', tapeUV);   // mira al juego
          sg.quad([x, y - 0.11, z], [x2, y - 0.11, z2], [x2, y + 0.11, z2], [x, y + 0.11, z], '#fff', tapeUV);   // mira afuera
        }
      }
      // hinchada: 2-3 filas detrás de la cinta
      for (let row = 0; row < 3; row++) for (let a = 0.6 + (row % 2) * spacing / 2; a < e.L - 0.4; a += spacing * (row === 2 ? 1.6 : 1)) {
        const d = 1.3 + row * 0.95 + rnd() * 0.3, x = e.x0 + ux * (a + (rnd() - 0.5) * 0.3) + e.nx * d, z = e.z0 + uz * (a + (rnd() - 0.5) * 0.3) + e.nz * d;
        if (people.length >= MAXP) break;
        people.push({ x, z, yaw: Math.atan2(-e.nx, -e.nz) + (rnd() - 0.5) * 0.5, ph: rnd() * 6.28, sc: lerp(0.88, 1.12, rnd()), kind: rnd() < 0.14 ? 1 : (rnd() < 0.35 ? 2 : 0) });
      }
      // banderas con el nombre del jugador
      if (e.L >= 10) {
        const nB = Math.max(1, Math.floor(e.L / 32));
        for (let k = 0; k < nB; k++) {
          const t = (k + 0.5) / nB, cx = lerp(e.x0, e.x1, t) + e.nx * 2.4, cz = lerp(e.z0, e.z1, t) + e.nz * 2.4, F = frameAt(cx, cz, rot + Math.PI), bw = Math.min(5, e.L * 0.6);
          for (const sx of [-1, 1]) rod(mb, F, [sx * bw / 2, 0, 0], [sx * bw / 2, 3.6, 0], 0.03, '#d0d4d6');
          if (window.VS_Crowd) people.push(...VS_Crowd.bannerBearers({ x: cx, z: cz, rot: rot + Math.PI, bw }));
          fquad(nb, F, -bw / 2, 2.35, bw / 2, 2.35 + bw / 4, 0.03, '#fff');
          fquad(nb, new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(Math.PI)), -bw / 2, 2.35, bw / 2, 2.35 + bw / 4, 0.03, '#fff');
        }
      }
    }
    if (!people.length) return;
    if (window.VS_Crowd) {
      const low = isTouch() && GFX !== 'alta', lvv = lv, gy = (x, z) => (GRD ? GRD.height(lvv, x, z) : 0);
      crowd = VS_Crowd.create({ T, people, low, signMaterial: c.M.signs, signUV: signUV(8, 0, LOGO_U), seed: hash(lv.id || ''), groundY: gy });
      crowd.live = true; c.add(crowd.group); stepCrowd(0); return;
    }
    const geos = personGeos(c), N = people.length;
    const mat = c.track(new T.MeshLambertMaterial({ vertexColors: true }));
    const body = new T.InstancedMesh(geos.body, mat, N), head = new T.InstancedMesh(geos.head, mat, N), arms = new T.InstancedMesh(geos.arms, mat, N);
    const holders = people.filter(p => p.kind === 1);
    const signGeo = c.track(new T.PlaneGeometry(1.0, 0.44)); { const uv = signGeo.attributes.uv, q = signUV(8, 0, LOGO_U); uv.setXY(0, q[3][0], q[3][1]); uv.setXY(1, q[2][0], q[2][1]); uv.setXY(2, q[0][0], q[0][1]); uv.setXY(3, q[1][0], q[1][1]); }
    const signs = new T.InstancedMesh(signGeo, c.M.signs, Math.max(1, holders.length)); signs.count = holders.length;
    const clothes = ['#111111', '#f4f1ea', '#D3202F', '#1d1d1d', '#e8e2d6', '#b81d2a', '#2b3a55', '#6b6b6b', '#3a5a40', '#111111', '#f4f1ea'];
    const skins = ['#f1c7a5', '#e0ac85', '#c68863', '#a86b4a', '#7d4a30', '#5a3522'], tc = new T.Color();
    people.forEach((p, i) => { body.setColorAt(i, tc.set(pick(rnd, clothes))); const sk = pick(rnd, skins); head.setColorAt(i, tc.set(sk)); arms.setColorAt(i, rnd() < 0.5 ? tc.set(sk) : body.instanceColor ? tc.fromArray(body.instanceColor.array, i * 3) : tc.set(sk)); });
    [body, head, arms, signs].forEach(m => { m.frustumCulled = false; m.castShadow = false; m.receiveShadow = false; m.instanceMatrix.setUsage(T.DynamicDrawUsage); c.add(m); });
    crowd = { people, holders, body, head, arms, signs };
    stepCrowd(0);
  }
  const _ce = new T.Euler(), _cq2 = new T.Quaternion(), _cp2 = new T.Vector3(), _cs2 = new T.Vector3(), _cm2 = new T.Matrix4();
  function stepCrowd(dt) {
    cheerLevel *= Math.exp(-dt * 0.7);
    if (!crowd) return;
    if (crowd.live) { crowd.setFocus(camera.position.x, camera.position.z); crowd.step(dt, time, cheerLevel); return; }
    const { people, body, head, arms, signs } = crowd, e = 0.3 + cheerLevel;
    let si = 0;
    people.forEach((p, i) => {
      const fr = p.kind === 2 ? 5.5 : 3.2 + cheerLevel * 2, jmp = Math.max(0, Math.sin(time * fr + p.ph)) * (p.kind === 2 ? 0.12 + 0.3 * e : 0.03 + 0.18 * cheerLevel);
      _ce.set(0, p.yaw, Math.sin(time * 1.7 + p.ph) * 0.05, 'YXZ'); _cq2.setFromEuler(_ce);
      _cm2.compose(_cp2.set(p.x, jmp, p.z), _cq2, _cs2.setScalar(p.sc)); body.setMatrixAt(i, _cm2);
      _cm2.compose(_cp2.set(p.x, jmp + 1.62 * p.sc, p.z), _cq2, _cs2.setScalar(p.sc)); head.setMatrixAt(i, _cm2);
      const raise = p.kind ? 1 : clamp(0.35 + 0.6 * Math.sin(time * 0.6 + p.ph) + cheerLevel, 0, 1);
      const wave = p.kind === 1 ? Math.sin(time * 1.5 + p.ph) * 0.08 : Math.sin(time * (3 + cheerLevel * 3) + p.ph) * (0.15 + 0.35 * e);
      _ce.set((1 - raise) * 2.7, p.yaw, wave, 'YXZ'); _cq2.setFromEuler(_ce);
      _cm2.compose(_cp2.set(p.x, jmp + 1.36 * p.sc, p.z), _cq2, _cs2.setScalar(p.sc)); arms.setMatrixAt(i, _cm2);
      if (p.kind === 1) {
        _ce.set(0, p.yaw, Math.sin(time * 1.5 + p.ph) * 0.1, 'YXZ'); _cq2.setFromEuler(_ce);
        _cm2.compose(_cp2.set(p.x, jmp + 2.12 * p.sc, p.z), _cq2, _cs2.setScalar(1)); signs.setMatrixAt(si++, _cm2);
      }
    });
    body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = arms.instanceMatrix.needsUpdate = signs.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------- vida urbana (ola 5)
  let flagSpots = [], life = null, jacarandas = [], flora = null;
  W.birds = { 'buenos-aires': { pigeons: 26 }, cdmx: { pigeons: 22, r0: 9, dr: 4 }, montevideo: { pigeons: 18, gulls: 8, r0: 8, dr: 4 }, 'los-angeles': { gulls: 14, at: { x: -60, z: 0 } } };
  W.cityLife = {
    'buenos-aires': {
      murals: [{ x: 93, z: -9, rot: 0, w: 9, h: 4.8, i: 0 }, { x: -93, z: 9, rot: Math.PI, w: 9, h: 4.8, i: 1 }],
      streetSignsOld: [
        { x: 48, z: 10.4, rot: -Math.PI / 2, i: 2 }, { x: 49.4, z: 9, rot: Math.PI, i: 1 }, { x: 48, z: -10.4, rot: -Math.PI / 2, i: 2 }, { x: 49.4, z: -9, rot: 0, i: 1 },
        { x: -48, z: -10.4, rot: Math.PI / 2, i: 3 }, { x: -49.4, z: -9, rot: 0, i: 1 }, { x: -48, z: 10.4, rot: Math.PI / 2, i: 3 }, { x: -49.4, z: 9, rot: Math.PI, i: 1 },
      ],
      avenueSigns: [],
      // bar notable en la esquina Cerrito y Corrientes; mesas SÓLIDAS (collider circle r 0.8, h 0.9)
      bar: { x: -48, z: 15, rot: Math.PI / 2, L: 11, tables: [[-44.5, 11.6], [-44.5, 15], [-44.5, 18.4]] },
    },
  };
  function buildCityLife(c, lv) {
    const cfg = W.cityLife[lv.id] || {}, pb = c.b('promo'), sb = c.b('solid'), mb = c.b('metal'), gb = c.b('glow'), db = c.b('decal');
    for (const m of cfg.murals || []) { const F = frameAt(m.x, m.z, m.rot); fquad(pb, F, -m.w / 2, 0.25, m.w / 2, 0.25 + m.h, 0.06, '#fff', promoUV('mural', m.i)); }
    for (const sgn of cfg.streetSigns || []) { const F = frameAt(sgn.x, sgn.z, sgn.rot); box(sb, F, 0, 5.4, 0.3, 1.5, 0.52, 0.06, '#0b0c0d'); fquad(pb, F, -0.72, 5.16, 0.72, 5.64, 0.335, '#fff', promoUV('street', sgn.i)); }
    for (const a of cfg.avenueSigns || []) {
      const F = frameAt(a.x, a.z, 0);
      for (const sd of [0, Math.PI]) { const Fs = new T.Matrix4().multiplyMatrices(F, new T.Matrix4().makeRotationY(sd)); fquad(pb, Fs, -0.75, 3.05, 0.75, 3.55, 0.12, '#fff', promoUV('street', 0)); }
      box(mb, F, 0, 3.3, 0, 1.56, 0.56, 0.2, '#0b0c0d');
    }
    const bar = cfg.bar;
    if (bar) {
      const F = frameAt(bar.x, bar.z, bar.rot), L = bar.L, wood = '#3a2216';
      box(sb, F, 0, 2.0, 0.18, L, 4.0, 0.3, wood);
      box(gb, F, 0, 1.75, 0.35, L - 0.8, 2.7, 0.04, '#f0b766');
      for (let x = -L / 2 + 0.4; x <= L / 2 - 0.3; x += 1.1) box(sb, F, x, 1.75, 0.4, 0.1, 2.8, 0.08, wood);
      box(sb, F, 0, 2.2, 0.42, L - 0.6, 0.08, 0.08, wood);
      fquad(pb, F, -3.2, 3.3, 3.2, 4.2, 0.36, '#fff', promoUV('street', 4));
      for (const sx of [-1, 1]) { box(gb, F, sx * 3.8, 3.75, 0.5, 0.25, 0.35, 0.25, '#ffd58a'); const p = lp(F, sx * 3.8, 3.75, 0.6); c.halo(p[0], p[1], p[2], '#ffcf80'); }
      for (const [tx, tz] of bar.tables) {
        cyl(sb, null, tx, 0.74, tz, 0.4, 0.04, '#d9d4c7', G.cyl16); rod(mb, null, [tx, 0, tz], [tx, 0.74, tz], 0.04, '#2c2c2c'); cyl(mb, null, tx, 0.02, tz, 0.22, 0.04, '#2c2c2c', G.cyl16);
        for (const sz of [-1, 1]) { box(sb, null, tx, 0.45, tz + sz * 0.55, 0.4, 0.05, 0.4, '#6b3e26'); box(sb, null, tx, 0.7, tz + sz * 0.74, 0.4, 0.5, 0.04, '#6b3e26'); for (const lx of [-0.17, 0.17]) box(sb, null, tx + lx, 0.22, tz + sz * 0.55, 0.04, 0.44, 0.04, '#3d2417'); }
        blob(db, tx, tz, 1.8, 1.8);
      }
    }
    // banderas argentinas flameando (una malla dinámica)
    const flagCfg = lv.theme && lv.theme.flag !== undefined ? lv.theme.flag : (/^ar$|argentin/i.test(lv.countryId || '') || /buenos|rosario|cordoba|córdoba|mendoza/i.test(lv.cityId || lv.id || '') ? { stripes: ['#74acdf', '#f7f7f2', '#74acdf'], sun: '#f6b40e' } : null);
    // mástiles pedidos por el nivel: decor.flags = [{x, z, rot, y?}] (y = altura de la base; el mástil mide 4.2 m)
    for (const fl of (lv.decor && lv.decor.flags) || []) flagSpots.unshift({ x: fl.x, y: fl.y || 0, z: fl.z, rot: fl.rot || 0 });
    if (flagSpots.length && flagCfg) {
      const spots = flagSpots.slice(0, 7), mbm = c.b('metal'), pos = [], colr = [], base = [], idx = [], info = [];
      // flagCfg.draw(ctx, w, h): bandera dibujada en canvas (p. ej. EE.UU.); si no, franjas + sol por color de vértice
      const TEXF = typeof flagCfg.draw === 'function', uvs = [];
      const STR = TEXF ? [col('#ffffff')] : (flagCfg.stripes || ['#74acdf', '#f7f7f2', '#74acdf']).map(x => col(x)), SUN = !TEXF && flagCfg.sun ? col(flagCfg.sun) : null, NU = 8, FW = 1.9, FH = 1.2;
      for (const f of spots) {
        const F = frameAt(f.x, f.z, f.rot, f.y); rod(mbm, F, [0, 0, 0], [0, 4.2, 0], 0.04, '#d8dadb');
        const start = pos.length / 3;
        for (let band = 0; band < 3; band++) for (let v = 0; v < 2; v++) for (let u = 0; u <= NU; u++) {
          const p = lp(F, u / NU * FW, 4.1 - (band + v) / 3 * FH, 0); pos.push(...p); base.push(...p); const cc = STR[band % STR.length]; colr.push(cc.r, cc.g, cc.b);
          info.push(u / NU, Math.cos(f.rot), -Math.sin(f.rot)); uvs.push(u / NU, 1 - (band + v) / 3);
        }
        for (let band = 0; band < 3; band++) for (let u = 0; u < NU; u++) { const r0 = start + band * 2 * (NU + 1) + u, r1 = r0 + NU + 1; idx.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1); }
        if (!SUN) continue;
        const sStart = pos.length / 3;
        for (const [du, dv] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = lp(F, FW / 2 + du * 0.13, 4.1 - FH / 2 + dv * 0.13, 0.01); pos.push(...p); base.push(...p); colr.push(SUN.r, SUN.g, SUN.b); info.push(0.5, Math.cos(f.rot), -Math.sin(f.rot)); uvs.push(0.5, 0.5); }
        idx.push(sStart, sStart + 1, sStart + 2, sStart, sStart + 2, sStart + 3);
      }
      const g = c.track(new T.BufferGeometry());
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(colr, 3)); g.setIndex(idx); g.computeVertexNormals();
      g.attributes.position.setUsage(T.DynamicDrawUsage);
      g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2));
      let fmap = null;
      if (TEXF) {
        const cv = document.createElement('canvas'); cv.width = 380; cv.height = 240;
        try { flagCfg.draw(cv.getContext('2d'), cv.width, cv.height); } catch (e) { console.warn('[VS_World] bandera:', e); }
        fmap = c.track(new T.CanvasTexture(cv)); fmap.colorSpace = T.SRGBColorSpace;
      }
      const fm = new T.Mesh(g, c.track(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, map: fmap }))); fm.frustumCulled = false; c.add(fm);
      life = Object.assign(life || {}, { flag: { g, base: new Float32Array(base), info: new Float32Array(info) } });
    }
    // aves (instanciadas: cuerpo + alas)
    const bc = W.birds[lv.id] || {};
    if (bc.pigeons || bc.gulls) {
      const rnd = rng(77), tk = isTouch() ? 0.5 : 1, gull = Math.round((bc.gulls || 0) * tk), nP = Math.round((bc.pigeons || 0) * tk), N = nP + gull, at = bc.at || hero;
      const bodyG = mergedGeo(c, (b) => { b.addGeo(G.sphere, place(null, 0, 0.12, 0, 0.15, 0.15, 0.3, 0, -0.18), '#ffffff'); b.addGeo(G.sphere, place(null, 0, 0.2, 0.12, 0.085, 0.15, 0.09, 0, 0.35), '#9fb3a6'); b.addGeo(G.sphere, place(null, 0, 0.27, 0.16, 0.085, 0.085, 0.1), '#e2e2ea'); b.addGeo(G.cone4, place(null, 0, 0.26, 0.23, 0.028, 0.07, 0.028, 0, Math.PI / 2), '#e0a33a'); b.quad([-0.07, 0.1, -0.28], [0.07, 0.1, -0.28], [0.035, 0.14, -0.12], [-0.035, 0.14, -0.12], '#7c7c86'); for (const sx of [-1, 1]) rod(b, null, [sx * 0.035, 0, 0.01], [sx * 0.035, 0.07, 0], 0.008, '#d06a5a', G.cyl6); });
      const wingG = mergedGeo(c, (b) => { for (let i = 0; i < 4; i++) { const x0 = i / 4, x1 = (i + 1) / 4, ch = (t) => 0.2 * (1 - t * t * 0.8), cc = i === 3 ? '#4a4a54' : i === 2 ? '#8e8e9a' : '#ffffff', y = (t) => Math.sin(t * 2.4) * 0.07; b.quad([x0 * 0.42, y(x0), -ch(x0) - x0 * 0.06], [x0 * 0.42, y(x0), ch(x0) * 0.35 - x0 * 0.05], [x1 * 0.42, y(x1), ch(x1) * 0.35 - x1 * 0.05], [x1 * 0.42, y(x1), -ch(x1) - x1 * 0.06], cc); } });
      const bm = c.track(new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })), im = new T.InstancedMesh(bodyG, bm, N), wm = new T.InstancedMesh(wingG, bm, N * 2), birds = [];
      for (let i = 0; i < N; i++) {
        const a = rnd() * 6.283, g = i >= nP, r = g ? 14 + rnd() * 26 : (bc.r0 || 5.4) + rnd() * (bc.dr || 1.6), x = at.x + Math.cos(a) * r, z = at.z + Math.sin(a) * r;
        birds.push({ gull: g, a, r, h: 9 + rnd() * 9, w: (rnd() < 0.5 ? -1 : 1) * (0.12 + rnd() * 0.08), hx: x, hz: z, x, y: 0, z, yaw: rnd() * 6.3, vx: 0, vy: 0, vz: 0, mode: 0, t: rnd() * 3, walk: rnd() < 0.5, ph: rnd() * 6 });
        const cc = g ? new T.Color('#f2f2f2') : new T.Color().setHSL(0.62, 0.06, 0.34 + rnd() * 0.26); im.setColorAt(i, cc); wm.setColorAt(i * 2, cc); wm.setColorAt(i * 2 + 1, cc);
      }
      for (const m of [im, wm]) { m.instanceMatrix.setUsage(T.DynamicDrawUsage); m.frustumCulled = false; c.add(m); }
      life = Object.assign(life || {}, { birds, birdMesh: im, wingMesh: wm, at: { x: at.x, z: at.z }, scatterT: 0 });
    }
    // pétalos de jacarandá cayendo cerca del foco
    if (jacarandas.length) {
      const P = 170, pos = new Float32Array(P * 3).fill(-1000), g = c.track(new T.BufferGeometry()); g.setAttribute('position', new T.BufferAttribute(pos, 3));
      g.attributes.position.setUsage(T.DynamicDrawUsage);
      const pm = new T.Points(g, c.track(new T.PointsMaterial({ color: '#b48ce6', size: 0.14, map: haloTex(c), transparent: true, depthWrite: false })));
      pm.frustumCulled = false; c.add(pm);
      life = Object.assign(life || {}, { petals: { g, n: P, v: new Float32Array(P * 3), ph: new Float32Array(P).map(() => Math.random() * 6) } });
    }
  }
  const _lm = new T.Matrix4(), _lq = new T.Quaternion(), _lp = new T.Vector3(), _ls = new T.Vector3(), _le = new T.Euler();
  function stepCityLife(dt, s) {
    if (!life) return;
    if (life.flag) {
      const { g, base, info } = life.flag, a = g.attributes.position.array;
      for (let i = 0; i < a.length / 3; i++) {
        const u = info[i * 3], w = Math.sin(time * 5.5 - u * 5 + i * 0.002) * 0.16 * u + Math.sin(time * 9 - u * 9) * 0.04 * u;
        a[i * 3] = base[i * 3] + info[i * 3 + 2] * w * 0; a[i * 3 + 1] = base[i * 3 + 1] - u * u * 0.05; a[i * 3 + 2] = base[i * 3 + 2];
        a[i * 3] += -info[i * 3 + 2] * w; a[i * 3 + 2] += info[i * 3 + 1] * w;
      }
      g.attributes.position.needsUpdate = true;
    }
    if (life.birds) {
      const at = life.at, near = s && isFinite(s.x) && Math.hypot(s.x - at.x, s.z - at.z) < 10;
      life.scatterT -= dt;
      if (near && life.scatterT <= 0) {
        life.scatterT = 8;
        for (const b of life.birds) if (!b.gull && b.mode === 0) { const a = Math.atan2(b.z - s.z, b.x - s.x) + (Math.random() - 0.5); b.mode = 1; b.t = -Math.random() * 0.25; b.vx = Math.cos(a) * (3 + Math.random() * 3); b.vz = Math.sin(a) * (3 + Math.random() * 3); b.vy = 2.4 + Math.random() * 2; }
      }
      life.birds.forEach((b, i) => {
        b.t += dt; let pitch = 0, roll = 0, flap = 0, fold = 0, sc = 1;
        if (b.gull) { b.a += b.w * dt; b.x = at.x + Math.cos(b.a) * b.r; b.z = at.z + Math.sin(b.a) * b.r; b.y = b.h + Math.sin(time * 0.5 + b.ph); b.yaw = Math.atan2(-Math.sin(b.a) * b.w, Math.cos(b.a) * b.w); roll = -Math.sign(b.w) * 0.3; flap = Math.sin(time * 0.6 + b.ph) > 0.75 ? Math.sin(time * 9 + b.ph) * 0.5 : 0.1; sc = 1.9; }
        else if (b.mode === 0) {                                              // camina un rato, picotea otro
          fold = 1;
          if (b.t > 1.6) { b.t = 0; b.walk = Math.random() < 0.55; const back = Math.hypot(b.x - b.hx, b.z - b.hz) > 1.2; b.yaw = back ? Math.atan2(b.hx - b.x, b.hz - b.z) : b.yaw + (Math.random() - 0.5) * 2.4; }
          if (b.walk) { b.x += Math.sin(b.yaw) * 0.32 * dt; b.z += Math.cos(b.yaw) * 0.32 * dt; pitch = Math.sin(time * 13 + b.ph) * 0.1; } else pitch = Math.pow(Math.max(0, Math.sin(time * 5 + b.ph)), 3) * 0.85;
        } else if (b.mode === 1) {
          if (b.t < 0) fold = 1; else { b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= 0.35 * dt; b.yaw = Math.atan2(b.vx, b.vz); pitch = -0.3; flap = Math.sin(time * 26 + b.ph) * 0.95; }
          if (b.t > 4) { b.mode = 2; b.t = 0; b.sx = b.x; b.sy = b.y; b.sz = b.z; }
        } else { const k = Math.min(1, b.t / 4), e = k * k * (3 - 2 * k); b.yaw = Math.atan2(b.hx - b.sx, b.hz - b.sz); b.x = lerp(b.sx, b.hx, e); b.y = lerp(b.sy, 0, e); b.z = lerp(b.sz, b.hz, e); flap = Math.sin(time * 20 + b.ph) * 0.7; if (k >= 1) { b.mode = 0; b.t = 0; } }
        const M = place(null, b.x, b.y, b.z, sc, sc, sc, b.yaw, pitch, roll); life.birdMesh.setMatrixAt(i, M);
        for (const sd of [0, 1]) life.wingMesh.setMatrixAt(i * 2 + sd, fold ? place(M, (sd ? -1 : 1) * 0.07, 0.17, 0.06, sd ? -0.5 : 0.5, 0.6, 0.75, (sd ? -1 : 1) * 1.15, 0, (sd ? 1 : -1) * 0.5) : place(M, (sd ? -1 : 1) * 0.05, 0.16, 0.02, sd ? -1 : 1, 1, 1, 0, 0, (sd ? -1 : 1) * flap));
      });
      life.birdMesh.instanceMatrix.needsUpdate = life.wingMesh.instanceMatrix.needsUpdate = true;
    }
    if (life.petals && jacarandas.length) {
      const { g, n, v, ph } = life.petals, a = g.attributes.position.array, fx = focus.x, fz = focus.z;
      for (let i = 0; i < n; i++) {
        if (a[i * 3 + 1] < 0.05) {
          let t = null; for (let k = 0; k < 6; k++) { const c2 = jacarandas[(Math.random() * jacarandas.length) | 0]; if (Math.hypot(c2[0] - fx, c2[2] - fz) < 55) { t = c2; break; } }
          if (!t) { a[i * 3 + 1] = -1000; continue; }
          a[i * 3] = t[0] + (Math.random() - 0.5) * 4; a[i * 3 + 1] = t[1] + Math.random() * 1.5; a[i * 3 + 2] = t[2] + (Math.random() - 0.5) * 4;
          v[i * 3] = 0.3 + Math.random() * 0.4; v[i * 3 + 1] = -(0.45 + Math.random() * 0.4); v[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
        }
        a[i * 3] += (v[i * 3] + Math.sin(time * 2 + ph[i]) * 0.5) * dt; a[i * 3 + 1] += v[i * 3 + 1] * dt; a[i * 3 + 2] += (v[i * 3 + 2] + Math.cos(time * 1.7 + ph[i]) * 0.4) * dt;
      }
      g.attributes.position.needsUpdate = true;
    }
  }

  let haloCache = null;
  function haloTex(c) {
    if (haloCache && haloCache.owner === root) return haloCache.tex;
    const tex = c.canvasTex(64, 64, (g) => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); }, { aniso: 1 });
    haloCache = { owner: root, tex }; return tex;
  }

  return W;
})();
