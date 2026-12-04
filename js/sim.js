/* VS_Sim — física, trucos y puntaje de Vans Spot.
 * Sin DOM, sin THREE, determinista. Plano de juego XZ, Y arriba.
 * heading (rad): adelante = (sin h, 0, cos h).  steer +1 = izquierda (aumenta el rumbo).
 *
 * Modelo: en el piso `dir` es la dirección de viaje (autoritativa) y `heading` la sigue
 * suavemente; en el aire `dir` se congela (viaje) y `heading` gira libre con el steer.
 * `speed` es velocidad con signo a lo largo de `dir` en el piso (negativa = marcha atrás)
 * y escalar >= 0 en aire / grind.
 */
(function (root) {
  'use strict';

  var PI = Math.PI, TAU = PI * 2;

  var tuning = {
    // movimiento
    maxSpeed: { skate: 9, bmx: 10 },
    accel: { skate: 14, bmx: 11.5 },
    accelTaper: 0.55, accelMin: 1.5,   // la aceleración se suaviza cerca del tope
    steerSmooth: 14,                   // 1/s, filtro del giro en el piso
    ledgeKeep: 0.12,
    // cordón: subir pide velocidad (o salto); bajar es una caída chica y suave
    curbUpSpeed: -1, curbUpLoss: 0,   /* el cordón es sólo estético: nunca frena ni traba */ curbStep: 0.045, curbUpRate: 3.2, curbDownRate: 2.4,
    brake: 17,
    reverseAccel: 6,
    reverseMax: 3,
    coast: 1.1,            // m/s² al soltar el acelerador
    rollDrag: 0.05,        // 1/s, proporcional a la velocidad
    overSpeedDecel: 8,
    grassFactor: 0.75,
    grassDrag: 1.6,
    turnLow: 3.0,          // rad/s a velocidad baja
    turnHigh: 1.9,         // rad/s a velocidad máxima
    radius: 0.35,
    capHalf: { skate: 0.25, bmx: 0.6 },   // semilargo del segmento de la cápsula (largo total = 2·semilargo + 2·radio: skate 1.2 m, BMX 1.9 m)
    corner: 0.15,          // esquinas redondeadas de cajas
    maxStepDist: 0.12,     // subpasos: máximo desplazamiento por subpaso (m)
    boostSpeed: 0.35, boostAccel: 2, boostTime: 4,
    blockInflate: 0.3,     // fachadas: pilares/toldos/zócalos que sobresalen
    bounce: 0.18,          // rebote sobre el componente normal en choques > bounceMin
    bounceMin: 3.5,
    lampRadius: 0.22, lampHeight: 8.5, postRadius: 0.08, postHeight: 3.6, postHalfWidth: 3.3, postSpacing: 7,
    headEase: 16,          // rad/s con que el heading alcanza al dir
    // aire
    gravity: 22,
    jump: { skate: 7.6, bmx: 7.3 },
    jumpBuffer: 0.15,
    trickBuffer: 0.15,
    coyote: 0.10,
    flickTime: 0.35, chainAt: 0.85, maxFlips: 3, chainBonus: 1.25,
    grabDelay: 0.2, grabMin: 0.3, grabBase: 40, grabRate: 70, grabCap: 300,
    stomp: 0.5, stompCap: 1.06, stompAlign: 0.45,
    spinRate: 8.5,         // rad/s con steer pleno
    alignTol: PI * 70 / 180,  // 70°
    // ayuda al manejar inclinando el celular (input.assist)
    tiltAirDead: 0.4, tiltAlignRate: 9, tiltAlignTime: 0.28, tiltLandTol: 0.5, tiltAlignTol: 1.4, tiltImpact: 1.4, airImpact: 1.7,
    landTol: 0.8,          // fracción mínima del truco para no caerse
    fakieTime: 0.5,
    // rampas
    rampBase: 3.5, rampSpeedK: 0.45, rampHeightK: 1.6, rampPop: 1.6, rampSlopeDecel: 0.3,
    rampEntryLen: 0.9,
    // caída
    bailImpact: 6.0,
    bailTime: 1.0,
    bailSlow: 0.3,
    bailDecel: 10,
    // trucos
    trickDirThreshold: 0.4,
    tricks: {
      kickflip: { name: 'Kickflip', dur: 0.5, pts: 80 }, heelflip: { name: 'Heelflip', dur: 0.55, pts: 90 },
      shuvit: { name: 'Pop Shove-it', dur: 0.5, pts: 80 }, varial: { name: 'Varial Kickflip', dur: 0.55, pts: 110 },
      treflip: { name: 'Tre Flip', dur: 0.6, pts: 130 },
      barspin: { name: 'Barspin', dur: 0.45, pts: 80 }, tailwhip: { name: 'Tailwhip', dur: 0.55, pts: 90 },
      xup: { name: 'X-Up', dur: 0.5, pts: 90 }, superman: { name: 'Superman', dur: 0.5, pts: 110 }, nohander: { name: 'No-Hander', dur: 0.5, pts: 100 }
    },
    spinPoints: [0, 60, 150, 300, 500, 700],
    heightBonusPerM: 25, heightBonusFree: 0.5,
    // anti-farmeo: cada repetición del mismo truco vale menos (se recupera de a poco) y tope de puntos por segundo
    repFactor: 0.7, repFloor: 0.2, repRecover: 0.02,
    bucketCap: 800, bucketRate: 60,
    // grind
    grindTol: 0.6, grindMin: 3.5,
    // imán del grind: distancia al costado (sin botón / con botón), margen en las puntas, altura por arriba y por abajo, tirón lateral en el aire
    grindMagLat: 1.15, grindMagLatHeld: 1.7, grindMagEnds: 1.3, grindMagUp: 0.14, grindMagDown: 0.55, grindPullUp: 1.5, grindPull: 6, grindAutoVy: 1.5, grindEase: 16, grindNoGrab: 0.8, grindSideOut: 0.55, grindDrag: 0.7, grindBase: 60, grindRate: 90, grindSlideBonus: 1.25,
    grindPopEnd: 2.2, grindPopRelease: 0.6, grindJump: 0.85, grindCooldown: 0.35,
    // manual (BMX)
    manualMinSpeed: 2.2, manualMin: 0.6, manualBase: 30, manualRate: 40, manualCap: 500, manualDrag: 0.35,
    // combo
    comboWindow: 1.2, multStep: 0.22, multMax: 5,
    // letras
    checkerRadius: 0.9, checkerPoints: 10, checkerBonusEvery: 25, checkerBonus: 250, checkerCenter: 0.9,
    letterPoints: 250,
    // misión
    missionCap: 90, comboTimeMax: 3, comboTimeDiv: 400, checkersPerSecond: 10, completeBonus: 1500, timeBonusPerSec: 30, pickupRadius: 2.4, pickupVTol: 2.0, pickupCenter: 0.9
  };

  /* ---------- utilidades ---------- */
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function wrap(a) { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI; }
  function approachAngle(a, target, maxStep) {
    var d = wrap(target - a);
    if (Math.abs(d) <= maxStep) return target;
    return a + (d > 0 ? maxStep : -maxStep);
  }
  function lerp(a, b, t) { return a + (b - a) * t; }

  /* ---------- precálculo del nivel ---------- */
  function norm4(r) {
    return { x1: Math.min(r.x1, r.x2), z1: Math.min(r.z1, r.z2), x2: Math.max(r.x1, r.x2), z2: Math.max(r.z1, r.z2) };
  }
  function aabb(r, h, id) {
    var q = norm4(r);
    return { cx: (q.x1 + q.x2) / 2, cz: (q.z1 + q.z2) / 2, ax: 1, az: 0, bx: 0, bz: 1,
      hx: (q.x2 - q.x1) / 2, hy: (q.z2 - q.z1) / 2, h: h, id: id || null };
  }

  // altura del piso (calle más baja que la vereda): js/ground.js. Sin él, todo plano.
  function groundH(level, x, z) { var G = root.VS_Ground; return G ? G.height(level, x, z) : 0; }

  function build(level) {
    var P = { level: level, areas: [], surfaces: [], obbs: [], circles: [], ramps: [], grinds: [], pickups: [], checkers: [] };
    var i;
    var pa = level.playArea || [];
    for (i = 0; i < pa.length; i++) P.areas.push(norm4(pa[i]));
    var sf = level.surfaces || [];
    for (i = 0; i < sf.length; i++) {
      var s = sf[i];
      if (s.rect) P.surfaces.push({ type: s.type, r: norm4(s.rect) });
      else if (s.circle) P.surfaces.push({ type: s.type, c: s.circle });
    }
    var bl = level.blocks || [];
    for (i = 0; i < bl.length; i++) {
      var bb = bl[i], k = tuning.blockInflate;
      P.obbs.push(aabb({ x1: bb.x1 - k, z1: bb.z1 - k, x2: bb.x2 + k, z2: bb.z2 + k }, bb.h || 30));
    }
    var co = level.colliders || [];
    for (i = 0; i < co.length; i++) {
      var c = co[i];
      if (c.kind === 'circle') P.circles.push({ x: c.x, z: c.z, r: c.r, h: c.h == null ? 2 : c.h });
      else {
        var r = c.rot || 0, sn = Math.sin(r), cs = Math.cos(r);
        P.obbs.push({ cx: c.x, cz: c.z, ax: cs, az: -sn, bx: sn, bz: cs, hx: c.w / 2, hy: c.d / 2, h: c.h, id: null });
      }
    }
    // utilería pegada al borde del área: se prolonga como caja hasta la pared (sin huecos donde quedar encajado)
    var nc = P.circles.length;
    for (i = 0; i < nc; i++) {
      var pc = P.circles[i], rect = null, ai;
      for (ai = 0; ai < P.areas.length; ai++) { var ar = P.areas[ai]; if (pc.x >= ar.x1 && pc.x <= ar.x2 && pc.z >= ar.z1 && pc.z <= ar.z2) { rect = ar; break; } }
      if (!rect) continue;
      var gap = 2 * tuning.radius + 0.6, ext = 1.0;
      if (rect.x2 - pc.x < pc.r + gap) P.obbs.push(aabb({ x1: pc.x, z1: pc.z - pc.r, x2: rect.x2 + ext, z2: pc.z + pc.r }, pc.h));
      if (pc.x - rect.x1 < pc.r + gap) P.obbs.push(aabb({ x1: rect.x1 - ext, z1: pc.z - pc.r, x2: pc.x, z2: pc.z + pc.r }, pc.h));
      if (rect.z2 - pc.z < pc.r + gap) P.obbs.push(aabb({ x1: pc.x - pc.r, z1: pc.z, x2: pc.x + pc.r, z2: rect.z2 + ext }, pc.h));
      if (pc.z - rect.z1 < pc.r + gap) P.obbs.push(aabb({ x1: pc.x - pc.r, z1: rect.z1 - ext, x2: pc.x + pc.r, z2: pc.z }, pc.h));
    }
    var tr = (level.decor && level.decor.trees) || [];
    for (i = 0; i < tr.length; i++) P.circles.push({ x: tr[i].x, z: tr[i].z, r: 0.4, h: 12 });
    var lm = (level.decor && level.decor.lamps) || [];
    for (i = 0; i < lm.length; i++) P.circles.push({ x: lm[i].x, z: lm[i].z, r: tuning.lampRadius, h: lm[i].h || tuning.lampHeight });
    var ft = level.features || [];
    for (i = 0; i < ft.length; i++) {
      var f = ft[i];
      if (f.type === 'ramp') {
        var rr = f.rot || 0, fx = Math.sin(rr), fz = Math.cos(rr);
        var ry0 = groundH(level, f.x - fx * f.len / 2, f.z - fz * f.len / 2);   // la rampa arranca a nivel de la calle
        P.ramps.push({ kind: 'ramp', id: f.id, x: f.x, z: f.z, fx: fx, fz: fz, lx: fz, lz: -fx,
          hw: f.w / 2, hl: f.len / 2, h: f.h, y0: ry0, angle: Math.atan2(f.h - ry0, f.len) });
      } else if (f.type === 'rail' || f.type === 'ledge') {
        if (f.type === 'rail' && /(^|-)mb(-|$)|metrobus/i.test(f.id || '')) {
          // postes de la parada de Metrobus (como los dibuja world.js)
          var mdx = f.x2 - f.x1, mdz = f.z2 - f.z1, ml = Math.hypot(mdx, mdz) || 1, mux = mdx / ml, muz = mdz / ml;
          var nseg = Math.max(1, Math.round(ml / tuning.postSpacing));
          for (var q = 0; q <= nseg; q++) {
            var along = q / nseg * ml, px = f.x1 + mux * along, pz = f.z1 + muz * along;
            for (var sd = -1; sd <= 1; sd += 2)
              P.circles.push({ x: px - muz * sd * tuning.postHalfWidth, z: pz + mux * sd * tuning.postHalfWidth, r: tuning.postRadius, h: tuning.postHeight });
          }
        }
        var dx = f.x2 - f.x1, dz = f.z2 - f.z1, len = Math.hypot(dx, dz) || 1e-6;
        var ux = dx / len, uz = dz / len;
        var halfW = f.type === 'rail' ? 0.06 : (f.w || 0.6) / 2;
        var ob = { cx: (f.x1 + f.x2) / 2, cz: (f.z1 + f.z2) / 2, ax: ux, az: uz, bx: -uz, bz: ux,
          hx: len / 2 + (f.type === 'rail' ? 0.06 : 0), hy: halfW, h: f.h, id: f.id, kind: f.type };
        P.obbs.push(ob);
        P.grinds.push({ id: f.id, type: f.type, x1: f.x1, z1: f.z1, ux: ux, uz: uz, len: len, h: f.h, w: f.w || 0.1, ob: ob });
      }
    }
    // tramos de cada pieza de grind tapados por algo más alto (árbol, farol, espalda de una rampa): ahí el grind corta solo
    var bc = level.__vsBlk;   // se calcula una sola vez por nivel
    if (!bc) { bc = []; try { Object.defineProperty(level, '__vsBlk', { value: bc, enumerable: false, configurable: true }); } catch (_) { } }
    for (i = 0; i < P.grinds.length; i++) {
      var gg = P.grinds[i], blk = [], cur = null, st = 0.1, m = 0.45;
      if (bc[i]) { gg.blk = bc[i]; continue; }
      for (var a = 0; a <= gg.len + 1e-6; a += st) {
        var bx = gg.x1 + gg.ux * a, bz = gg.z1 + gg.uz * a, hit = false, j;
        for (j = 0; j < P.circles.length && !hit; j++) { var cc = P.circles[j]; if (cc.h > gg.h + 0.2 && Math.hypot(cc.x - bx, cc.z - bz) < cc.r + m) hit = true; }
        for (j = 0; j < P.obbs.length && !hit; j++) { var oo = P.obbs[j]; if (oo === gg.ob || oo.h <= gg.h + 0.2) continue; var ox = bx - oo.cx, oz = bz - oo.cz; if (Math.abs(ox * oo.ax + oz * oo.az) < oo.hx + m && Math.abs(ox * oo.bx + oz * oo.bz) < oo.hy + m) hit = true; }
        for (j = 0; j < P.ramps.length && !hit; j++) { var rp = P.ramps[j], ru = (bx - rp.x) * rp.fx + (bz - rp.z) * rp.fz, rv = (bx - rp.x) * rp.lx + (bz - rp.z) * rp.lz; if (Math.abs(rv) < rp.hw + m && ru > -rp.hl - m && ru < rp.hl + m + 0.5 && rampH(rp, ru) > gg.h + 0.15) hit = true; }
        if (hit) { if (cur) cur[1] = a; else { cur = [a, a]; blk.push(cur); } } else cur = null;
      }
      gg.blk = bc[i] = blk;
    }
    var ck = level.checkers || [];
    for (i = 0; i < ck.length; i++) P.checkers.push({ x: ck[i].x, y: ck[i].y, z: ck[i].z, gold: !!ck[i].gold });
    var pk = level.pickups || [];
    for (i = 0; i < pk.length; i++) P.pickups.push({ x: pk[i].x, y: pk[i].y, z: pk[i].z, letter: pk[i].letter });
    return P;
  }

  /* ---------- estado ---------- */
  function create(level, opts) {
    opts = opts || {};
    var vehicle = opts.vehicle === 'bmx' ? 'bmx' : 'skate';
    var sp = level.spawn || { x: 0, z: 0, heading: 0 };
    var s = {
      vehicle: vehicle,
      x: sp.x, y: groundH(level, sp.x, sp.z), z: sp.z, heading: sp.heading || 0, speed: 0, vy: 0, pitch: 0, lean: 0,
      grounded: true, surface: 'asphalt', grinding: null, manual: false, trick: null, spin: 0, bail: 0,
      score: 0, combo: { count: 0, multiplier: 1, pending: 0, window: 0 },
      timeLeft: 90, done: false,
      mission: { next: 'V', elapsed: 0, bonusTime: 0, time: 0, completed: false },
      trickHint: 'kickflip', trickHints: { t1: 'Kickflip', t2: 'Heelflip', t3: 'Pop Shove-it' }, grabbing: false,
      stats: { tricks: 0, bails: 0, maxCombo: 0, landings: 0 }, boost: 0, _lastSlot: 1, _p1: false,
      letters: '', events: [], fakie: false,
      checkers: 0, checkersTotal: ((level.checkers || []).length), checkerTaken: [],
      // internos
      dir: sp.heading || 0, sup: null, grind: null,
      _P: build(level), _air: null, _pj: false, _pt: false, _p1: false, _p2: false, _p3: false, _th: false, _th1: false, _jh: false, _rep: {}, _bucket: 800,
      _hit: false, _nsx: 0, _nsz: 1, _blockT: 0, _jb: 0, _tq: 0, _tqKey: 'kickflip', _st: 0, _dT: 0, _coyote: 0, _bailT: 0, _grindCd: 0, _fakieT: 0, _manT: 0, _comboT: 0, _lastKey: '', _time: 0,
      _picked: {}, _landT: -9, _gy: 0, _curbT: 0,
      lift: 0, _liftX: 0, fit: false, bailN: null, hint: null, hintReady: false, _impT: -9, _inx: 0, _inz: 0, _noGrab: null, _noGrabT: 0, _ghost: null, _ghostT: 0
    };
    for (var ci = 0; ci < s.checkersTotal; ci++) s.checkerTaken.push(false);
    s.surface = surfaceAt(s, s.x, s.z);
    if (maxPen(s, s.x, s.z) > 0.001) relocate(s);
    s.y = s._gy = groundH(level, s.x, s.z);
    return s;
  }

  function emit(s, ev) { s.events.push(ev); }

  /* ---------- superficies / área ---------- */
  function surfaceAt(s, x, z) {
    var L = s._P.surfaces, t = 'asphalt';
    for (var i = 0; i < L.length; i++) {
      var q = L[i];
      if (q.r) { if (x >= q.r.x1 && x <= q.r.x2 && z >= q.r.z1 && z <= q.r.z2) t = q.type; }
      else { var dx = x - q.c.x, dz = z - q.c.z; if (dx * dx + dz * dz <= q.c.r * q.c.r) t = q.type; }
    }
    return t;
  }

  /* ---------- velocidad vectorial ---------- */
  function setVel(s, vx, vz) {
    var m = Math.hypot(vx, vz);
    if (m < 1e-3) { s.speed = 0; return; }
    if (s.speed >= 0) { s.dir = Math.atan2(vx, vz); s.speed = m; }
    else { s.dir = Math.atan2(-vx, -vz); s.speed = -m; }
  }

  function clampArea(s) {
    var A = s._P.areas;
    if (!A.length) return;
    var best = null, bd = 1e18, i;
    for (i = 0; i < A.length; i++) {
      var r = A[i];
      if (s.x >= r.x1 && s.x <= r.x2 && s.z >= r.z1 && s.z <= r.z2) return;
      var cx = clamp(s.x, r.x1, r.x2), cz = clamp(s.z, r.z1, r.z2);
      var d = (s.x - cx) * (s.x - cx) + (s.z - cz) * (s.z - cz);
      if (d < bd) { bd = d; best = { x: cx, z: cz }; }
    }
    if (!best) return;
    var nx = s.x - best.x, nz = s.z - best.z, nl = Math.hypot(nx, nz);
    s.x = best.x; s.z = best.z;
    if (nl > 1e-6) {
      nx /= nl; nz /= nl;
      var vx = Math.sin(s.dir) * s.speed, vz = Math.cos(s.dir) * s.speed;
      var vn = vx * nx + vz * nz;
      if (vn > 0) setVel(s, vx - vn * nx, vz - vn * nz);
    }
  }

  /* ---------- sólidos ---------- */
  function solidFor(s, o) {
    if (o.id) {
      if (s.sup && s.sup.id === o.id) return false;
      if (s.grind && s.grind.id === o.id) return false;
      if (s._ghostT > 0 && s._ghost === o.id) return false;
    }
    return s.y < o.h - 0.03;
  }

  /* Huella del rider = cápsula orientada al heading (segmento de semilargo capHalf, radio R). */
  var _cn = { x: 0, z: 0, pen: 0 };

  function segHitsRect(a1, b1, a2, b2, hx, hy) {
    var t0 = 0, t1 = 1, da = a2 - a1, db = b2 - b1, tn, tf, tmp;
    if (Math.abs(da) < 1e-9) { if (a1 < -hx || a1 > hx) return false; }
    else { tn = (-hx - a1) / da; tf = (hx - a1) / da; if (tn > tf) { tmp = tn; tn = tf; tf = tmp; } if (tn > t0) t0 = tn; if (tf < t1) t1 = tf; if (t0 > t1) return false; }
    if (Math.abs(db) < 1e-9) { if (b1 < -hy || b1 > hy) return false; }
    else { tn = (-hy - b1) / db; tf = (hy - b1) / db; if (tn > tf) { tmp = tn; tn = tf; tf = tmp; } if (tn > t0) t0 = tn; if (tf < t1) t1 = tf; if (t0 > t1) return false; }
    return true;
  }

  // cápsula (p1-p2) contra caja redondeada: devuelve true y deja normal/penetración en _cn
  function capVsObb(o, p1x, p1z, p2x, p2z, R) {
    var rc = Math.min(tuning.corner, o.hx, o.hy), hx = o.hx - rc, hy = o.hy - rc, Rr = R + rc;
    var d1x = p1x - o.cx, d1z = p1z - o.cz, d2x = p2x - o.cx, d2z = p2z - o.cz;
    var a1 = d1x * o.ax + d1z * o.az, b1 = d1x * o.bx + d1z * o.bz;
    var a2 = d2x * o.ax + d2z * o.az, b2 = d2x * o.bx + d2z * o.bz;
    if (Math.min(a1, a2) > hx + Rr || Math.max(a1, a2) < -hx - Rr || Math.min(b1, b2) > hy + Rr || Math.max(b1, b2) < -hy - Rr) return false;
    var best = 1e18, bqa = 0, bqb = 0, bra = 0, brb = 0, i;
    // ¿el segmento cruza la caja? (p.ej. rail finito atravesado en diagonal) -> traslación mínima por ejes
    if (segHitsRect(a1, b1, a2, b2, hx + 1e-6, hy + 1e-6)) {
      var tbp = hy + Rr - Math.min(b1, b2), tbn = hy + Rr + Math.max(b1, b2), tap = hx + Rr - Math.min(a1, a2), tan = hx + Rr + Math.max(a1, a2);
      var mn = Math.min(tbp, tbn, tap, tan), na = 0, nb = 0;
      if (mn === tbp) nb = 1; else if (mn === tbn) nb = -1; else if (mn === tap) na = 1; else na = -1;
      _cn.x = na * o.ax + nb * o.bx; _cn.z = na * o.az + nb * o.bz; _cn.pen = mn;
      return true;
    }
    // extremos del segmento -> caja
    for (i = 0; i < 2; i++) {
      var qa = i ? a2 : a1, qb = i ? b2 : b1, ra = clamp(qa, -hx, hx), rb = clamp(qb, -hy, hy);
      var dd = (qa - ra) * (qa - ra) + (qb - rb) * (qb - rb);
      if (dd < best) { best = dd; bqa = qa; bqb = qb; bra = ra; brb = rb; }
    }
    // vértices de la caja -> segmento
    var sa = a2 - a1, sb = b2 - b1, len2 = sa * sa + sb * sb;
    for (i = 0; i < 4; i++) {
      var ca = (i & 1) ? hx : -hx, cb = (i & 2) ? hy : -hy;
      var tt = len2 > 1e-12 ? clamp(((ca - a1) * sa + (cb - b1) * sb) / len2, 0, 1) : 0;
      var qa2 = a1 + tt * sa, qb2 = b1 + tt * sb, dd2 = (qa2 - ca) * (qa2 - ca) + (qb2 - cb) * (qb2 - cb);
      if (dd2 < best) { best = dd2; bqa = qa2; bqb = qb2; bra = ca; brb = cb; }
    }
    if (best >= Rr * Rr) return false;
    var nA, nB, pen;
    if (best > 1e-10) { var d = Math.sqrt(best); nA = (bqa - bra) / d; nB = (bqb - brb) / d; pen = Rr - d; }
    else {
      var ma = (a1 + a2) / 2, mb = (b1 + b2) / 2, pa = hx - Math.abs(ma), pb = hy - Math.abs(mb);
      if (pa < pb) { nA = ma >= 0 ? 1 : -1; nB = 0; pen = pa + Rr; } else { nA = 0; nB = mb >= 0 ? 1 : -1; pen = pb + Rr; }
    }
    _cn.x = nA * o.ax + nB * o.bx; _cn.z = nA * o.az + nB * o.bz; _cn.pen = pen;
    return true;
  }

  function capVsCircle(c, p1x, p1z, p2x, p2z, R, dirx, dirz) {
    var sx = p2x - p1x, sz = p2z - p1z, len2 = sx * sx + sz * sz;
    var tt = len2 > 1e-12 ? clamp(((c.x - p1x) * sx + (c.z - p1z) * sz) / len2, 0, 1) : 0;
    var qx = p1x + tt * sx, qz = p1z + tt * sz, dx = qx - c.x, dz = qz - c.z, rr = c.r + R, dd = dx * dx + dz * dz;
    if (dd >= rr * rr) return false;
    var d = Math.sqrt(dd);
    if (d > 1e-6) { _cn.x = dx / d; _cn.z = dz / d; } else { _cn.x = -dirx; _cn.z = -dirz; d = 0; }
    _cn.pen = rr - d;
    return true;
  }

  // Penetración máxima de la cápsula (en x,z, con el heading actual) contra sólidos.
  function maxPen(s, x, z) {
    var P = s._P, R = tuning.radius, hs = tuning.capHalf[s.vehicle], w = 0, i;
    var ax = Math.sin(s.heading) * hs, az = Math.cos(s.heading) * hs;
    var p1x = x - ax, p1z = z - az, p2x = x + ax, p2z = z + az;
    for (i = 0; i < P.obbs.length; i++) {
      var o = P.obbs[i];
      if (!solidFor(s, o)) continue;
      if (capVsObb(o, p1x, p1z, p2x, p2z, R) && _cn.pen > w) w = _cn.pen;
    }
    for (i = 0; i < P.circles.length; i++) {
      var c = P.circles[i];
      if (s.y >= c.h - 0.03) continue;
      if (capVsCircle(c, p1x, p1z, p2x, p2z, R, 0, 1) && _cn.pen > w) w = _cn.pen;
    }
    return w;
  }

  function inArea(s, x, z) {
    var A = s._P.areas;
    if (!A.length) return true;
    for (var i = 0; i < A.length; i++) if (x >= A[i].x1 && x <= A[i].x2 && z >= A[i].z1 && z <= A[i].z2) return true;
    return false;
  }

  // Si quedó atrapado dentro de sólidos, va al punto libre más cercano.
  function relocate(s) {
    for (var r = 0.25; r <= 10; r += 0.25) {
      for (var k = 0; k < 16; k++) {
        var ang = k * PI / 8, x = s.x + Math.sin(ang) * r, z = s.z + Math.cos(ang) * r;
        if (inArea(s, x, z) && maxPen(s, x, z) <= 0.001) { s.x = x; s.z = z; return true; }
      }
    }
    return false;
  }

  // Colisión de la cápsula orientada (heading) contra cajas con esquinas redondeadas y círculos. Empuja por el vector
  // de separación mínimo, desliza (quita sólo la componente normal) y rebota apenas en choques fuertes.
  // Devuelve el impacto normal máximo (m/s).
  function resolveObstacles(s) {
    var P = s._P, R = tuning.radius, hs = tuning.capHalf[s.vehicle], imp = 0, it, i, any = false;
    var vx = Math.sin(s.dir) * s.speed, vz = Math.cos(s.dir) * s.speed, changed = false;
    var hx = Math.sin(s.heading), hz = Math.cos(s.heading), sumx = 0, sumz = 0;
    for (it = 0; it < 5; it++) {
      any = false;
      var p1x = s.x - hx * hs, p1z = s.z - hz * hs, p2x = s.x + hx * hs, p2z = s.z + hz * hs;
      for (i = 0; i < P.obbs.length; i++) {
        var o = P.obbs[i];
        if (!solidFor(s, o)) continue;
        if (!capVsObb(o, p1x, p1z, p2x, p2z, R)) continue;
        var nx = _cn.x, nz = _cn.z, pen = _cn.pen + 1e-4;
        sumx += nx; sumz += nz;
        s.x += nx * pen; s.z += nz * pen; p1x += nx * pen; p1z += nz * pen; p2x += nx * pen; p2z += nz * pen; any = true;
        var vn = vx * nx + vz * nz;
        if (vn < 0) { var k1 = (-vn > tuning.bounceMin) ? 1 + tuning.bounce : 1; vx -= k1 * vn * nx; vz -= k1 * vn * nz; if (-vn > imp) { imp = -vn; s._inx = nx; s._inz = nz; s._impT = s._time; } changed = true; }
      }
      for (i = 0; i < P.circles.length; i++) {
        var c = P.circles[i];
        if (s.y >= c.h - 0.03) continue;
        if (!capVsCircle(c, p1x, p1z, p2x, p2z, R, Math.sin(s.dir), Math.cos(s.dir))) continue;
        var cnx = _cn.x, cnz = _cn.z, cpen = _cn.pen + 1e-4;
        sumx += cnx; sumz += cnz;
        s.x += cnx * cpen; s.z += cnz * cpen; p1x += cnx * cpen; p1z += cnz * cpen; p2x += cnx * cpen; p2z += cnz * cpen; any = true;
        var cvn = vx * cnx + vz * cnz;
        if (cvn < 0) { var k2 = (-cvn > tuning.bounceMin) ? 1 + tuning.bounce : 1; vx -= k2 * cvn * cnx; vz -= k2 * cvn * cnz; if (-cvn > imp) { imp = -cvn; s._inx = cnx; s._inz = cnz; s._impT = s._time; } changed = true; }
      }
      if (!any) break;
    }
    if (sumx !== 0 || sumz !== 0) { s._hit = true; var sl = Math.hypot(sumx, sumz) || 1; s._nsx = sumx / sl; s._nsz = sumz / sl; }
    if (changed) setVel(s, vx, vz);
    if (any && maxPen(s, s.x, s.z) > 0.02) { if (relocate(s)) { s.speed = 0; } }
    return imp;
  }

  function rampLocal(r, x, z) {
    var dx = x - r.x, dz = z - r.z;
    return { u: dx * r.fx + dz * r.fz, v: dx * r.lx + dz * r.lz };
  }
  function rampH(r, u) { var t = clamp((u + r.hl) / (2 * r.hl), 0, 1), G = root.VS_Ground; return r.y0 + (G && G.rampK ? G.rampK(t) : t) * (r.h - r.y0); }

  // Rampas como sólidos (entrada de piso válida = de frente por el borde bajo). Devuelve impacto.
  function rampCollide(s, x0, z0) {
    var P = s._P, imp = 0;
    for (var i = 0; i < P.ramps.length; i++) {
      var r = P.ramps[i];
      if (s.sup === r) continue;
      var p = rampLocal(r, s.x, s.z);
      var R0 = tuning.radius, hs0 = tuning.capHalf[s.vehicle];
      var hdx = Math.sin(s.heading), hdz = Math.cos(s.heading);
      var Mu = R0 + hs0 * Math.abs(hdx * r.fx + hdz * r.fz), Mv = R0 + hs0 * Math.abs(hdx * r.lx + hdz * r.lz);
      if (p.u < -r.hl || p.u > r.hl + Mu || Math.abs(p.v) > r.hw + Mv) continue;
      var H = rampH(r, p.u);
      var Hc = rampH(r, Math.min(r.hl, p.u + hs0 * Math.abs(hdx * r.fx + hdz * r.fz)));
      if (s.y >= Math.max(H, !(p.u <= -r.hl + tuning.rampEntryLen && Math.abs(p.v) <= r.hw - 0.05) ? Hc : H) - 0.02) continue;
      if (s.grounded) {
        var fwd = (Math.sin(s.dir) * r.fx + Math.cos(s.dir) * r.fz) * (s.speed >= 0 ? 1 : -1);
        if (p.u <= r.hl && p.u <= -r.hl + tuning.rampEntryLen && Math.abs(p.v) <= r.hw - 0.05 && fwd > 0.3 && s.speed > 0) {
          s.sup = r; s.y = H; continue;
        }
      }
      var q = rampLocal(r, x0, z0), nx, nz;
      if (Math.abs(q.v) <= r.hw && q.u >= -r.hl && q.u <= r.hl && Math.abs(p.v) <= r.hw && p.u <= r.hl) {
        if (s.y >= H - 0.02) continue;   // va por arriba de la superficie: sólo la punta rozaría, no es choque
        if (s.grounded) { s.sup = r; s.y = H; } else landOn(s, { h: H, ref: r });
        continue;
      }
      if (Math.abs(q.v) > r.hw) { var sv = q.v >= 0 ? 1 : -1; nx = sv * r.lx; nz = sv * r.lz; }
      else if (q.u < -r.hl) { nx = -r.fx; nz = -r.fz; }
      else { nx = r.fx; nz = r.fz; }
      var mx = s.x - x0, mz = s.z - z0, dn = mx * nx + mz * nz;
      if (dn < 0) { s.x -= dn * nx; s.z -= dn * nz; }
      // sacar del margen (la cápsula puede entrar al girar el heading): empuje mínimo por la cara elegida
      var pp = rampLocal(r, s.x, s.z), push = 0;
      if (Math.abs(q.v) > r.hw) { var sg = q.v >= 0 ? 1 : -1; push = Math.max(0, r.hw + Mv - sg * pp.v); }
      else if (q.u < -r.hl) push = Math.max(0, pp.u + r.hl);
      else push = Math.max(0, r.hl + Mu - pp.u);
      if (push > 0) { s.x += nx * (push + 1e-3); s.z += nz * (push + 1e-3); }
      var vx = Math.sin(s.dir) * s.speed, vz = Math.cos(s.dir) * s.speed, vn = vx * nx + vz * nz;
      if (vn < 0) { var k3 = (-vn > tuning.bounceMin) ? 1 + tuning.bounce : 1; if (-vn > imp) { imp = -vn; s._inx = nx; s._inz = nz; s._impT = s._time; } setVel(s, vx - k3 * vn * nx, vz - k3 * vn * nz); }
    }
    return imp;
  }

  function insideOb(o, x, z, m) {
    var dx = x - o.cx, dz = z - o.cz;
    return Math.abs(dx * o.ax + dz * o.az) <= o.hx + m && Math.abs(dx * o.bx + dz * o.bz) <= o.hy + m;
  }

  // Mayor superficie sobre la que se puede aterrizar en (x,z), viniendo desde prevY.
  function supportAt(s, prevY) {
    var P = s._P, best = { h: groundH(P.level, s.x, s.z), ref: null }, i;
    for (i = 0; i < P.grinds.length; i++) {
      var g = P.grinds[i];
      if (g.type !== 'ledge') continue;
      if (g.h > best.h && prevY >= g.h - 0.1 && insideOb(g.ob, s.x, s.z, 0.02)) best = { h: g.h, ref: g };
    }
    for (i = 0; i < P.ramps.length; i++) {
      var r = P.ramps[i], p = rampLocal(r, s.x, s.z);
      if (Math.abs(p.u) > r.hl || Math.abs(p.v) > r.hw) continue;
      var H = rampH(r, p.u), Ht = H, wk = WHEEL[s.vehicle], wx = Math.sin(s.heading) * wk, wz = Math.cos(s.heading) * wk;
      // toca cuando la primera rueda llega a la superficie (así ni la punta ni la cola se hunden en la rampa)
      for (var sg = -1; sg <= 1; sg += 2) { var pw = rampLocal(r, s.x + sg * wx, s.z + sg * wz); if (Math.abs(pw.v) <= r.hw && Math.abs(pw.u) <= r.hl) Ht = Math.max(Ht, rampH(r, pw.u)); }
      Ht = Math.min(Ht, H + 0.5);
      if (Ht > best.h && prevY >= H - 0.35) best = { h: Ht, ref: r, hc: H };
    }
    return best;
  }

  /* ---------- combo / puntos ---------- */
  function multFor(n) { return Math.round(Math.min(tuning.multMax, 1 + (n - 1) * tuning.multStep) * 100) / 100; }

  function addCombo(s, name, kind, base, key) {
    var c = s.combo;
    s.stats.tricks++;
    c.count++; c.multiplier = multFor(c.count); c.pending += base;
    if (c.count > s.stats.maxCombo) s.stats.maxCombo = c.count;
    s._comboT = tuning.comboWindow; c.window = 1;
    emit(s, { type: 'trick', name: name, kind: kind, points: base, multiplier: c.multiplier, count: c.count });
  }

  // Descuenta tiempo de la misión (segundos).
  function giveTime(s, sec, why) {
    if (sec <= 0) return;
    s.mission.bonusTime += sec;
    emit(s, { type: 'timeBonus', seconds: sec, why: why });
  }

  function cashCombo(s) {
    var c = s.combo;
    if (c.count > 0) {
      var pts = Math.round(c.pending * c.multiplier);
      pts = Math.min(pts, Math.max(0, Math.floor(s._bucket)));
      s._bucket -= pts;
      s.score += pts;
      emit(s, { type: 'combo', points: pts, multiplier: c.multiplier, count: c.count });
      giveTime(s, Math.min(tuning.comboTimeMax, pts / tuning.comboTimeDiv), 'combo');
    }
    c.count = 0; c.multiplier = 1; c.pending = 0; c.window = 0; s._comboT = 0; s._lastKey = '';
  }

  function bailOut(s) {
    if (s._bailT > 0) return;
    var c = s.combo;
    c.count = 0; c.multiplier = 1; c.pending = 0; c.window = 0; s._comboT = 0; s._lastKey = '';
    s._bailT = 1e-4 + 1 / 60; s.bail = s._bailT / tuning.bailTime;
    s.bailN = s._time - s._impT < 0.3 ? { x: s._inx, z: s._inz } : null;
    s.trick = null; s.manual = false; s._manT = 0; s.spin = 0; s._air = null; s._tq = 0; s.grabbing = false;
    s.speed *= tuning.bailSlow;
    s.stats.bails++;
    emit(s, { type: 'bail' });
  }

  /* ---------- trucos ---------- */
  var SLOT2 = { skate: 'heelflip', bmx: 'tailwhip' }, SLOT3 = { skate: 'shuvit', bmx: 'xup' };
  var DIR1 = {
    skate: { n: 'kickflip', up: 'varial', down: 'treflip' },
    bmx: { n: 'barspin', up: 'superman', down: 'nohander' }
  };

  // Dirección vertical del stick sólo como "flick" (no si se viene sosteniendo para avanzar).
  function trickDir(drive, flick) {
    if (!flick || Math.abs(drive) < tuning.trickDirThreshold) return 'n';
    return drive > 0 ? 'up' : 'down';
  }
  function slotKey(s, slot, drive, flick) {
    if (slot === 2) return SLOT2[s.vehicle];
    if (slot === 3) return SLOT3[s.vehicle];
    return DIR1[s.vehicle][trickDir(drive, flick)];
  }
  // multiplicador por repetición (y registra el uso)
  function repMul(s, key) {
    var m = s._rep[key] === undefined ? 1 : s._rep[key];
    s._rep[key] = Math.max(tuning.repFloor, m * tuning.repFactor);
    return m;
  }

  function takeoff(s, vy, coyote) {
    s.grounded = false; s.vy = vy; s.sup = null;
    if (s.speed < 0) { s.dir = wrap(s.dir + PI); s.speed = -s.speed; }
    s._air = { t: 0, maxY: s.y, list: [], flips: 0 }; s.spin = 0; s._jb = 0;
    s._coyote = coyote ? tuning.coyote : 0;
  }
  function releaseToAir(s, coyote) { // sale del apoyo sin saltar
    s.grounded = false; s.sup = null;
    s._air = { t: 0, maxY: s.y, list: [], flips: 0 }; s.spin = 0; s._coyote = coyote ? tuning.coyote : 0;
  }

  function pushItem(s, key, name, kind, base) { s._air.list.push({ name: name, kind: kind, key: key, base: base }); }

  // grab (skate) y no-footer (BMX): puntos por tiempo sostenido
  function endGrab(s) {
    var t = s.trick; s.grabbing = false;
    if (!t) return;
    if (t.el >= tuning.grabMin && s._air) pushItem(s, t.key, t.name, t.kind, Math.min(tuning.grabCap, Math.round(tuning.grabBase + tuning.grabRate * t.el)));
    s.trick = null;
  }
  function isGrab(t) { return !!t && (t.kind === 'grab' || t.kind === 'nofooter'); }

  function completeFlip(s) {
    var t = s.trick;
    t.done = true; t.doneT = 0; t.t = 1;
    pushItem(s, t.key, t.name, t.kind, tuning.tricks[t.key].pts);
  }

  function canStartTrick(s) {
    var t = s.trick, air = s._air;
    if (!air || air.flips >= tuning.maxFlips) return false;
    if (!t || t.done || isGrab(t)) return true;
    return t.t >= tuning.chainAt;
  }

  function startTrick(s, key) {
    var def = tuning.tricks[key];
    if (isGrab(s.trick)) endGrab(s);
    else if (s.trick && !s.trick.done) completeFlip(s);
    s.trick = { name: def.name, kind: key, key: key, t: 0, el: 0, dur: def.dur, done: false, doneT: 0 };
    s._air.flips++; s._tq = 0;
  }

  function trickUpdate(s, dt) {
    var t = s.trick;
    if (!t || t.kind === 'grind' || t.kind === 'manual' || isGrab(t)) return;
    if (!t.done) {
      t.el += dt; t.t = Math.min(1, t.el / t.dur);
      if (t.el >= t.dur) completeFlip(s);
    } else {
      t.doneT += dt;
      if (t.doneT > 0.3) s.trick = null;
    }
  }

  // Cobra los trucos hechos en el aire (encadenados = un solo combo, ×1.25 por cada extra).
  function commitAir(s) {
    var air = s._air; if (!air) return;
    var T = tuning, list = air.list, i;
    var cnt = Math.round(Math.abs(s.spin) / PI);
    var spinPts = 0, label = '';
    if (cnt > 0) { spinPts = T.spinPoints[Math.min(cnt, T.spinPoints.length - 1)]; label = String(cnt * 180); }
    if (!list.length && cnt > 0) list.push({ name: label, kind: 'spin', key: 'spin' + cnt, base: 0 });
    else if (label) list[0].name = label + ' ' + list[0].name;
    if (list.length) {
      var names = [], keys = [], base = 0;
      for (i = 0; i < list.length; i++) { names.push(list[i].name); keys.push(list[i].key); base += list[i].base * repMul(s, list[i].key); }
      base = base * Math.pow(T.chainBonus, Math.max(0, list.length - 1)) + spinPts * (label ? repMul(s, 'spin' + cnt) : 1);
      base += Math.max(0, air.maxY - T.heightBonusFree) * T.heightBonusPerM;
      addCombo(s, names.join(' + '), list[0].kind, Math.round(base), keys.join('+') + (label || ''));
    }
    air.list = [];
  }

  // true si el truco en curso permite aterrizar (y lo suma a la lista)
  function resolveTrickForLanding(s) {
    var t = s.trick;
    if (!t) return true;
    if (isGrab(t)) { endGrab(s); return true; }
    if (t.kind === 'grind' || t.kind === 'manual') return true;
    if (t.done) return true;
    if (t.t >= tuning.tiltLandTol) { completeFlip(s); return true; }
    return false;
  }

  /* ---------- aterrizaje ---------- */
  function landOn(s, sp) {
    var T = tuning, bailing = s._bailT > 0;
    s.y = sp.hc != null ? sp.hc : sp.h; s._liftX = sp.hc != null ? sp.h - sp.hc : 0; s.vy = 0; s.grounded = true; s.sup = sp.ref;
    s._gy = sp.ref ? groundH(s._P.level, s.x, s.z) : sp.h;
    var dd = Math.abs(wrap(s.heading - s.dir));
    var atol = T.tiltAlignTol;   // aterrizaje permisivo para todos
    var aligned = dd <= atol, fak = Math.abs(dd - PI) <= atol;
    var ok = resolveTrickForLanding(s);
    if (!aligned && !fak) ok = false;
    if (s._crash) { ok = false; s._crash = false; }
    s.stats.landings++; s._landT = s._time;
    emit(s, { type: 'land', ok: ok && !bailing });
    if (!ok) { if (!bailing) { s.trick = null; bailOut(s); } }
    else if (!bailing) {
      var had = s._air && s._air.list.length > 0;
      commitAir(s);
      if (fak && !aligned) s._fakieT = T.fakieTime;
      else if (had && s.speed > 0 && dd < T.stompAlign) {
        // "stomp": aterrizaje limpio con truco = pequeño envión
        var vm = T.maxSpeed[s.vehicle] * T.stompCap;
        if (s.speed < vm) s.speed = Math.min(vm, s.speed + T.stomp);
      }
    }
    s.trick = null; s.spin = 0; s._air = null; s.grabbing = false;
  }

  /* ---------- grind ---------- */
  var GRINDS = {
    skate: { 1: ['5050', '50-50', 'grind5050', 1.0], 2: ['boardslide', 'Boardslide', 'grindslide', 1.25], 3: ['50', '5-0 Grind', 'grind50', 1.15] },
    bmx: { 1: ['pegs', 'Double Peg Grind', 'grindpegs', 1.0], 2: ['feeble', 'Feeble Grind', 'grindfeeble', 1.25], 3: ['icepick', 'Icepick', 'grindicepick', 1.35] }
  };

  // Pieza de grind más cercana dentro de un margen lateral (medido desde el borde de la pieza). Deja el detalle en _gn.
  var _gn = { sa: 0, lat: 0, al: 0 };
  function grindNear(s, latMax, ends) {
    var P = s._P, best = null, bl = 1e9;
    for (var i = 0; i < P.grinds.length; i++) {
      var g = P.grinds[i], dx = s.x - g.x1, dz = s.z - g.z1;
      var sa = dx * g.ux + dz * g.uz;
      if (sa < -ends || sa > g.len + ends) continue;
      var lat = -dx * g.uz + dz * g.ux, al = Math.abs(lat) - (g.type === 'ledge' ? g.w / 2 : 0);
      if (al < 0) al = 0;
      if (al > latMax || al >= bl) continue;
      bl = al; best = g; _gn.sa = sa; _gn.lat = lat; _gn.al = al;
    }
    return best;
  }

  function grindBlocked(g, a, m) { var b = g.blk; if (b) for (var i = 0; i < b.length; i++) if (a > b[i][0] - m && a < b[i][1] + m) return true; return false; }

  function grindSlot(s) {
    return (s._lastSlot === 1 && s._p1) || (s._lastSlot === 2 && s._p2) || (s._lastSlot === 3 && s._p3) ? s._lastSlot : (s._p1 ? 1 : s._p2 ? 2 : s._p3 ? 3 : 1);
  }

  // Imán: en el aire, cerca de una baranda / banco / cordón, el rider se acerca solo y engancha al caer encima
  // (sin apretar nada). Con un botón de truco el margen es más amplio y elige el tipo de grind.
  function tryGrind(s, sdt) {
    var T = tuning, held = s._th;
    var g2 = grindNear(s, held ? T.grindMagLatHeld : T.grindMagLat, T.grindMagEnds);
    if (!g2) return false;
    if (s.vy > T.grindAutoVy) return false;
    if (!held && s._noGrabT > 0 && s._noGrab === g2.id) return false;
    if (s.y < g2.h - T.grindMagDown) return false;
    var sa = _gn.sa, lat = _gn.lat;
    if (grindBlocked(g2, clamp(sa, 0, g2.len), 0.5)) return false;
    if (s.y > g2.h + T.grindMagUp) {
      // todavía arriba: se va arrimando a la línea de la pieza
      if (s.y < g2.h + T.grindPullUp && sdt) {
        var mv = Math.min(Math.abs(lat), T.grindPull * sdt) * (lat > 0 ? 1 : -1);
        s.x += g2.uz * mv; s.z -= g2.ux * mv;
      }
      return false;
    }
    var air = s._air, tr = s.trick;
    if (isGrab(tr)) endGrab(s);
    else if (tr && !tr.done && tr.t >= T.tiltLandTol && air && tr.kind !== 'grind') completeFlip(s);
    if (air) { if (Math.abs(s.spin) < 0.8 * PI) s.spin = 0; commitAir(s); }
    var sa2 = clamp(sa, 0, g2.len);
    var along = Math.sin(s.dir) * g2.ux + Math.cos(s.dir) * g2.uz;
    var sgn = along > 0.05 ? 1 : along < -0.05 ? -1 : (sa2 < g2.len / 2 ? 1 : -1);
    var gdef = GRINDS[s.vehicle][grindSlot(s)], name = gdef[1], key = gdef[2];
    // off/dy/ds: lo que faltaba para estar justo encima; se achica solo en un instante (sin salto brusco)
    s.grind = { id: g2.id, f: g2, pos: sa2, sgn: sgn, pts: 0, time: 0, name: name, key: key, type: gdef[0], mult: gdef[3], off: lat, dy: s.y - g2.h, ds: sa - sa2, auto: !held };
    s.grinding = { featureId: g2.id, t: sa2 / g2.len, grindType: gdef[0] };
    s.speed = Math.max(T.grindMin, s.speed * Math.max(Math.abs(along), 0.7));
    s.vy = 0;
    s.dir = Math.atan2(sgn * g2.ux, sgn * g2.uz);
    s.trick = { name: name, kind: 'grind', key: key, grindType: gdef[0], t: 0, el: 0, dur: 0.25, done: false, doneT: 0 };
    s._air = null; s.spin = 0; s.grounded = false; s.sup = null; s.grabbing = false; s._tq = 0;
    grindPlace(s);
    emit(s, { type: 'grindStart', name: name, id: g2.id, auto: !held });
    return true;
  }
  function grindPlace(s) {
    var g = s.grind, f = g.f, a = g.pos + g.ds;
    s.x = f.x1 + f.ux * a - f.uz * g.off; s.z = f.z1 + f.uz * a + f.ux * g.off; s.y = f.h + g.dy;
  }

  function exitGrind(s, how, side) {
    var T = tuning, g = s.grind; if (!g) return;
    var pts = Math.round((T.grindBase + g.pts) * g.mult * repMul(s, g.key));
    addCombo(s, g.name, 'grind', pts, g.key);
    g.off = 0; g.dy = 0; g.ds = 0; grindPlace(s);
    s.grind = null; s.grinding = null; s.trick = null;
    var vy = how === 'jump' ? T.jump[s.vehicle] * T.grindJump : how === 'end' ? T.grindPopEnd : T.grindPopRelease;
    releaseToAir(s, how !== 'jump');
    s.vy = vy; s._grindCd = T.grindCooldown;
    // salida limpia: la pieza no traba la cola al bajar; si sale doblando, se abre hacia ese lado y no vuelve a enganchar sola
    s._ghost = g.id; s._ghostT = 0.7;
    if (side) s.dir = wrap(s.dir + side * T.grindSideOut);
    if (how !== 'jump' || side) { s._noGrab = g.id; s._noGrabT = T.grindNoGrab; }
  }

  function grindStep(s, jp, steer, pr, dt) {
    var T = tuning, g = s.grind, f = g.f;
    g.time += dt;
    if (jp) { exitGrind(s, 'jump', Math.abs(steer) > 0.35 ? (steer > 0 ? 1 : -1) : 0); return; }
    // equilibrio asistido: no se cae solo ni hace falta mantener nada; otro botón de truco cambia el tipo de grind
    if (pr) {
      var gd = GRINDS[s.vehicle][s._lastSlot] || GRINDS[s.vehicle][1];
      if (gd[2] !== g.key) {
        g.name = gd[1]; g.key = gd[2]; g.type = gd[0]; g.mult = Math.max(g.mult, gd[3]);
        s.trick = { name: g.name, kind: 'grind', key: g.key, grindType: g.type, t: 0, el: 0, dur: 0.25, done: false, doneT: 0 };
        s.grinding.grindType = g.type;
        emit(s, { type: 'grindStart', name: g.name, id: g.id, auto: false });
      }
    }
    var k = Math.exp(-T.grindEase * dt);
    g.off *= k; g.dy *= k; g.ds *= k;
    if (Math.abs(g.off) < 0.004) g.off = 0; if (Math.abs(g.dy) < 0.004) g.dy = 0; if (Math.abs(g.ds) < 0.004) g.ds = 0;
    g.pos += g.sgn * s.speed * dt;
    s.speed = Math.max(T.grindMin, s.speed - T.grindDrag * dt);
    g.pts += T.grindRate * dt;
    if (g.pos < 0 || g.pos > f.len) {
      g.pos = clamp(g.pos, 0, f.len);
      exitGrind(s, 'end'); return;
    }
    if (grindBlocked(f, g.pos + g.sgn * 0.5, 0.05)) { exitGrind(s, 'end', s._steer > 0.2 ? 1 : s._steer < -0.2 ? -1 : (g.id.length & 1 ? 1 : -1)); return; }
    grindPlace(s);
    s.heading = approachAngle(s.heading, s.dir, T.headEase * dt);
    s.trick.el += dt; s.trick.t = Math.min(1, s.trick.el / s.trick.dur);
    s.grinding.t = g.pos / f.len;
    g.live = Math.round((T.grindBase + g.pts) * g.mult);
  }

  /* ---------- manual ---------- */
  function endManual(s) {
    var T = tuning;
    if (s._manT >= T.manualMin) {
      var pts = Math.round(Math.min(T.manualCap, T.manualBase + Math.round(T.manualRate * s._manT)) * repMul(s, 'manual'));
      addCombo(s, 'Manual', 'manual', pts, 'manual');
    }
    s.manual = false; s._manT = 0; if (s.trick && s.trick.kind === 'manual') s.trick = null;
  }

  /* ---------- pasos por modo ---------- */
  function updatePitch(s, dt) {
    var target = 0;
    if (s.sup && s.sup.kind === 'ramp') { var rr = s.sup, G = root.VS_Ground, pl = rampLocal(rr, s.x, s.z); target = G && G.rampD ? Math.atan(G.rampD((pl.u + rr.hl) / (2 * rr.hl)) * Math.tan(rr.angle)) : rr.angle; }
    else if (!s.grounded) target = clamp(s.vy * 0.03, -0.35, 0.35);
    s.pitch += (target - s.pitch) * Math.min(1, 12 * dt);
  }

  // Apoyo del rodado: altura de la superficie bajo la rueda de adelante y la de atrás. Con eso el rider queda siempre
  // apoyado sobre la rampa (nunca hundido): lift = cuánto sube el dibujo respecto de s.y, pitch = inclinación exacta.
  var WHEEL = { skate: 0.3, bmx: 0.5 };
  function wheelH(s, x, z) {
    var P = s._P, sup = s.sup;
    for (var i = 0; i < P.ramps.length; i++) {
      var r = P.ramps[i], p = rampLocal(r, x, z);
      if (Math.abs(p.v) > r.hw + 0.2) continue;
      if (sup === r) {
        if (p.u < -r.hl) return groundH(P.level, x, z);
        if (p.u > r.hl) { var G = root.VS_Ground; return r.h + (G && G.rampD ? G.rampD(1) : 1) * (r.h - r.y0) / (2 * r.hl) * (p.u - r.hl); }
        return rampH(r, p.u);
      }
      if (!sup && Math.abs(p.v) <= r.hw && p.u >= -r.hl && p.u <= -r.hl + 1.3) return Math.max(s.y, rampH(r, p.u));
    }
    return null;
  }
  function rampFit(s, dt) {
    if (!s.grounded || s.grind || (s.sup && s.sup.kind !== 'ramp')) { s.lift += (0 - s.lift) * Math.min(1, 16 * dt); if (Math.abs(s.lift) < 0.002) s.lift = 0; s.fit = false; return false; }
    var k = WHEEL[s.vehicle], hx = Math.sin(s.heading) * k, hz = Math.cos(s.heading) * k;
    var hf = wheelH(s, s.x + hx, s.z + hz), hr = wheelH(s, s.x - hx, s.z - hz);
    if (hf === null && hr === null) { s.lift += (0 - s.lift) * Math.min(1, 16 * dt); if (Math.abs(s.lift) < 0.002) s.lift = 0; s.fit = false; return false; }
    if (hf === null) hf = s.y; if (hr === null) hr = s.y;
    s._liftX = s._liftX > 0.004 ? s._liftX * Math.exp(-16 * dt) : 0;
    s.lift = Math.max(0, (hf + hr) / 2 - s.y) + s._liftX; s.pitch = Math.atan2(hf - hr, 2 * k); s.fit = true;
    return true;
  }

  function launch(s, r) {
    var T = tuning, sp = Math.max(0, s.speed);
    var k = Math.min(1, 0.3 + sp / 6);
    var vy = (T.rampBase + sp * T.rampSpeedK + r.h * T.rampHeightK) * k;
    if (s._jh || s._jb > 0) { vy += T.rampPop; s._jb = 0; }
    s.y = r.h;
    takeoff(s, vy, true);
  }

  function groundStep(s, steer, drive, dt) {
    var T = tuning, v = s.vehicle, bailing = s._bailT > 0;
    var vmax = T.maxSpeed[v];
    var surf = surfaceAt(s, s.x, s.z); s.surface = surf;
    var vmaxE = surf === 'grass' ? vmax * T.grassFactor : vmax;
    var accMul = 1;
    if (s.boost > 0) { vmaxE *= 1 + T.boostSpeed * Math.min(1, s.boost / 0.12); accMul = T.boostAccel; }

    if (!bailing) {
      // salto
      if (s._jb > 0) {
        if (s.manual) endManual(s);
        takeoff(s, T.jump[v], false);
        return airStep(s, steer, dt);
      }
      // manual (skate y BMX)
      if (s._th1 && s.speed > T.manualMinSpeed) {
        if (!s.manual) { s.manual = true; s._manT = 0; }
        s._manT += dt;
        s.speed -= T.manualDrag * dt;
        s.trick = { name: 'Manual', kind: 'manual', key: 'manual', t: Math.min(1, s._manT / 0.35), el: s._manT, dur: 0.35, done: false, doneT: 0 };
      } else if (s.manual) endManual(s);

      // giro (steer filtrado: curvas más suaves)
      var ratio = Math.min(1, Math.abs(s.speed) / vmax);
      var tr = lerp(T.turnLow, T.turnHigh, ratio) * (0.35 + 0.65 * Math.min(1, Math.abs(s.speed) / 2));
      s.dir = wrap(s.dir + s._st * tr * dt);

      // tracción: arranque rápido, se suaviza cerca del tope
      if (drive > 0.05) {
        if (s.speed < 0) s.speed = Math.min(0, s.speed + T.brake * drive * dt);
        else if (s.speed < vmaxE) {
          var q = s.speed / vmax, a = Math.max(T.accel[v] * (1 - T.accelTaper * q * q), T.accelMin);
          s.speed = Math.min(vmaxE, s.speed + a * accMul * drive * dt);
        }
      } else if (drive < -0.05) {
        if (s.speed > 0.2) s.speed = Math.max(0, s.speed - T.brake * -drive * dt);
        else s.speed = Math.max(-T.reverseMax, s.speed - T.reverseAccel * -drive * dt);
      } else {
        var dec = (T.coast + T.rollDrag * Math.abs(s.speed)) * dt;
        s.speed = Math.abs(s.speed) <= dec ? 0 : s.speed - Math.sign(s.speed) * dec;
      }
    } else {
      var bd = T.bailDecel * dt;
      s.speed = Math.abs(s.speed) <= bd ? 0 : s.speed - Math.sign(s.speed) * bd;
    }
    if (s.speed > vmaxE) s.speed = Math.max(vmaxE, s.speed - (s.boost > 0 ? 3 : T.overSpeedDecel) * dt);
    if (surf === 'grass' && Math.abs(s.speed) > 0.1) s.speed -= Math.sign(s.speed) * T.grassDrag * dt;
    if (s.sup && s.sup.kind === 'ramp') {
      var along = (Math.sin(s.dir) * s.sup.fx + Math.cos(s.dir) * s.sup.fz) * s.speed;
      if (along > 0) s.speed = Math.max(0, s.speed - T.gravity * Math.tan(s.sup.angle) * T.rampSlopeDecel * dt);
    }

    // rumbo visual (antes de mover: la cápsula usa el heading final del paso)
    var tgt = s._fakieT > 0 ? s.dir + PI : s.dir;
    var oldH = s.heading;
    s.heading = approachAngle(s.heading, wrap(tgt), T.headEase * dt);
    if (s.heading !== oldH && maxPen(s, s.x, s.z) > 0.01) s.heading = oldH; // no girar la cápsula hacia adentro de un sólido

    // movimiento (subpasos para no atravesar nada a alta velocidad)
    var nsub = Math.min(8, Math.max(1, Math.ceil(Math.abs(s.speed) * dt / T.maxStepDist)));
    var imp = 0;
    for (var ks = 0; ks < nsub; ks++) {
      var x0 = s.x, z0 = s.z;
      s.x += Math.sin(s.dir) * s.speed * dt / nsub;
      s.z += Math.cos(s.dir) * s.speed * dt / nsub;
      if (!s.sup) curbGate(s, x0, z0);
      var im1 = rampCollide(s, x0, z0);
      clampArea(s);
      var im2 = resolveObstacles(s);
      if (im1 > imp) imp = im1;
      if (im2 > imp) imp = im2;
    }
    if (imp > T.bailImpact * (s._assist || s._time - s._landT < 0.6 ? T.tiltImpact : 1) && !bailing) bailOut(s);
    // ayuda anti-atasco: empujando contra algo casi sin avanzar -> el rider gira para salir (primero por la tangente, luego hacia afuera)
    if (!bailing && s._hit && drive > 0.3 && s.speed < 1.5) s._blockT += dt; else s._blockT = Math.max(0, s._blockT - 2 * dt);
    if (s._blockT > 0.4) {
      var nxs = s._nsx, nzs = s._nsz, dxs = Math.sin(s.dir), dzs = Math.cos(s.dir), tx = -nzs, tz = nxs;
      if (tx * dxs + tz * dzs < 0) { tx = -tx; tz = -tz; }
      if (s._blockT < 0.9) s.dir = approachAngle(s.dir, Math.atan2(tx, tz), 4 * dt);
      else { s.dir = Math.atan2(nxs, nzs); s.speed = Math.max(s.speed, 2.2); s._blockT = 0.5; } // callejón sin salida: se da vuelta y sale por donde pueda
    }

    // apoyo
    if (s.sup) {
      var r = s.sup;
      if (r.kind === 'ramp') {
        var p = rampLocal(r, s.x, s.z);
        if (Math.abs(p.v) > r.hw + 0.12) { s.y = rampH(r, p.u); s.vy = 0; releaseToAir(s, true); }
        else if (p.u >= r.hl) { if (s.speed > 0) launch(s, r); else { s.x -= r.fx * 0.02; } }
        else if (p.u < -r.hl) { s.sup = null; s.y = s._gy = groundH(s._P.level, s.x, s.z); }
        else s.y = rampH(r, p.u);
      } else if (!insideOb(r.ob, s.x, s.z, T.ledgeKeep)) {
        s.vy = 0; releaseToAir(s, true); s._noGrab = r.id; s._noGrabT = T.grindNoGrab;
      } else s.y = r.h;
    } else {
      // piso: sigue la altura del terreno; sube/baja con una rampita corta (sin saltos secos)
      var tg = groundH(s._P.level, s.x, s.z), gy = s._gy;
      if (tg > gy) gy = Math.min(tg, gy + T.curbUpRate * dt); else gy = Math.max(tg, gy - T.curbDownRate * dt);
      s._gy = gy; s.y = gy;
    }
    if (s._curbT > 0) s._curbT -= dt;
  }

  // Cordón: subir un escalón pide velocidad (> curbUpSpeed) y cuesta un poco; más lento, la pared lo frena suave y
  // el rider se desliza a lo largo (sin trabarse ni caerse). Bajar siempre se puede.
  function curbGate(s, x0, z0) {
    var P = s._P, G = root.VS_Ground; if (!G) return;
    var T = tuning, tgt = G.height(P.level, s.x, s.z), cur = s._gy;
    if (tgt <= cur + T.curbStep) return;
    if (Math.abs(s.speed) > T.curbUpSpeed) {
      if (s._curbT <= 0) { s.speed *= 1 - T.curbUpLoss; s._curbT = 0.3; }
      return;
    }
    var dx = s.x - x0, dz = s.z - z0, e = Math.hypot(dx, dz) + 0.1;
    var gx = G.height(P.level, s.x + e, s.z) - G.height(P.level, s.x - e, s.z), gz = G.height(P.level, s.x, s.z + e) - G.height(P.level, s.x, s.z - e);
    var gl = Math.hypot(gx, gz);
    if (gl < 1e-6) { gx = dx; gz = dz; gl = Math.hypot(gx, gz) || 1; }
    var nx = gx / gl, nz = gz / gl, dn = dx * nx + dz * nz;
    if (dn > 0) { s.x -= dn * nx; s.z -= dn * nz; }
    if (G.height(P.level, s.x, s.z) > cur + T.curbStep) { s.x = x0; s.z = z0; }
    var vx = Math.sin(s.dir) * s.speed, vz = Math.cos(s.dir) * s.speed, vn = vx * nx + vz * nz;
    if (vn > 0) setVel(s, vx - vn * nx, vz - vn * nz);
    s._hit = true; s._nsx = -nx; s._nsz = -nz;
  }

  // Inclinando: la inclinación que ya traías al saltar no gira; sólo un movimiento nuevo y claro.
  function tiltAir(s, steer) {
    var a0 = s._steer0 || 0;
    if (a0 > 0) s._steer0 = Math.max(0, Math.min(a0, steer)); else s._steer0 = Math.min(0, Math.max(a0, steer));
    var d = steer - s._steer0, dead = tuning.tiltAirDead, m = Math.abs(d);
    return m <= dead ? 0 : (d > 0 ? 1 : -1) * Math.min(1, (m - dead) / (1 - dead));
  }
  // Cerca del piso y sin girar a propósito, endereza hacia adelante o en fakie (lo más cercano).
  function tiltAlign(s, dt, w) {
    var h = s.y - groundH(s._P.level, s.x, s.z);
    if (s.vy > 0 || h > -s.vy * tuning.tiltAlignTime + 0.6) return;
    if (w && h > 1.1) return;   // girando a propósito: ayuda sólo al final
    var d = wrap(s.heading - s.dir), back = Math.abs(d) > PI / 2, e = back ? wrap(d - PI) : d;
    var k = clamp(-e, -tuning.tiltAlignRate * dt, tuning.tiltAlignRate * dt);
    s.heading = wrap(s.heading + k); s.spin += k;
  }

  function airStep(s, steer, dt) {
    var T = tuning, air = s._air, bailing = s._bailT > 0;
    if (!air) { air = s._air = { t: 0, maxY: s.y, list: [], flips: 0 }; s._steer0 = steer; }
    if (s._assist) steer = tiltAir(s, steer);
    s.surface = surfaceAt(s, s.x, s.z);
    air.t += dt;
    if (s._coyote > 0) {
      s._coyote -= dt;
      if (s._jb > 0 && !bailing) {
        s.vy = s.vy > T.jump[s.vehicle] ? s.vy + T.rampPop : T.jump[s.vehicle];
        s._coyote = 0; s._jb = 0;
      }
    }
    if (!bailing) {
      var w = T.spinRate * steer;
      s.heading = wrap(s.heading + w * dt); s.spin += w * dt;
      tiltAlign(s, dt, w);
      // trucos: buffer de 150 ms + encadenado
      if (s._tq > 0 && canStartTrick(s)) startTrick(s, s._tqKey);
      // grab / no-footer: mantener Saltar en el aire
      var holding = s._jh && air.t > T.grabDelay && s._coyote <= 0;
      if (holding && !s.trick) {
        var gk = s.vehicle === 'bmx' ? ['nofooter', 'No-Footer'] : ['grab', 'Indy Grab'];
        s.trick = { name: gk[1], kind: gk[0], key: gk[0], t: 0, el: 0, dur: 0.25, done: false, doneT: 0 };
        s.grabbing = true;
      }
      if (isGrab(s.trick)) {
        if (holding) { s.trick.el += dt; s.trick.t = Math.min(1, s.trick.el / s.trick.dur); }
        else endGrab(s);
      }
    }
    trickUpdate(s, dt);
    var nsub = Math.min(8, Math.max(1, Math.ceil(Math.max(Math.abs(s.speed), Math.abs(s.vy)) * dt / T.maxStepDist)));
    var sdt = dt / nsub;
    for (var ks = 0; ks < nsub; ks++) {
      var prevY = s.y;
      s.vy -= T.gravity * sdt; s.y += s.vy * sdt;
      var x0 = s.x, z0 = s.z;
      s.x += Math.sin(s.dir) * s.speed * sdt; s.z += Math.cos(s.dir) * s.speed * sdt;
      if (s.y > air.maxY) air.maxY = s.y;

      if (s._grindCd <= 0 && !bailing && tryGrind(s, sdt)) return;

      var sp = supportAt(s, prevY);
      // la rampa «lo alcanza» subiendo (salto bajito sobre la rampa, con un truco a medias): sigue rodando, no es caída
      var soft = s.vy <= 0 && s.vy > -3.5 && sp.ref && sp.ref.kind === 'ramp' && s.y <= sp.h && !bailing && s.trick && !s.trick.done && !isGrab(s.trick) && s.trick.t < T.tiltLandTol &&
        Math.sin(s.dir) * sp.ref.fx + Math.cos(s.dir) * sp.ref.fz > 0.3;
      if (s.vy <= 0 && s.y <= sp.h && !soft) { landOn(s, sp); clampArea(s); resolveObstacles(s); return; }
      if ((s.vy > 0 || soft) && sp.ref && sp.ref.kind === 'ramp' && s.y <= sp.h) {
        s.y = sp.hc != null ? sp.hc : sp.h; s._liftX = sp.hc != null ? sp.h - sp.hc : 0; s.vy = 0; s.grounded = true; s.sup = sp.ref; s.trick = null; s.spin = 0; s._air = null; s.grabbing = false;
        return;
      }

      var aimp = rampCollide(s, x0, z0);
      if (s.grounded) { clampArea(s); resolveObstacles(s); return; }
      clampArea(s);
      var aimp2 = resolveObstacles(s);
      if (aimp2 > aimp) aimp = aimp2;
      if (aimp > T.bailImpact * T.airImpact) s._crash = true;
      var gfl = groundH(s._P.level, s.x, s.z);
      if (s.y < gfl) { s.y = gfl; landOn(s, { h: gfl, ref: null }); clampArea(s); resolveObstacles(s); return; }
    }
  }

  /* ---------- paso principal ---------- */
  function step(s, input, dt) {
    s.events = [];
    if (s.done) return s;
    input = input || {};
    var T = tuning;
    var steer = clamp(+input.steer || 0, -1, 1), drive = clamp(+input.drive || 0, -1, 1);
    s._assist = !!input.assist;
    var jh = !!input.jumpHeld;
    var h1 = !!(input.trick1Held || input.trickHeld), h2 = !!input.trick2Held, h3 = !!input.trick3Held;
    var jp = jh && !s._pj;
    var pr1 = h1 && !s._p1, pr2 = h2 && !s._p2, pr3 = h3 && !s._p3;
    if (pr3) s._lastSlot = 3; else if (pr2) s._lastSlot = 2; else if (pr1) s._lastSlot = 1;
    s._pj = jh; s._p1 = h1; s._p2 = h2; s._p3 = h3; s._th1 = h1; s._th = h1 || h2 || h3; s._jh = jh;
    // "flick" vertical: sólo cuenta arriba/abajo si se acaba de empujar
    if (Math.abs(drive) < 0.45) s._dT = 0; else s._dT += dt;
    var flick = !s._assist && s._dT < T.flickTime;
    var vs = s.vehicle;
    s.trickHints = { t1: T.tricks[slotKey(s, 1, drive, flick)].name, t2: T.tricks[SLOT2[vs]].name, t3: T.tricks[SLOT3[vs]].name };
    s.trickHint = slotKey(s, 1, drive, flick);
    s._steer = steer;
    s._st += (steer - s._st) * Math.min(1, T.steerSmooth * dt);
    if (pr1 || pr2 || pr3) { s._tq = T.trickBuffer; s._tqKey = slotKey(s, pr1 ? 1 : pr2 ? 2 : 3, drive, flick); }
    else s._tq = Math.max(0, s._tq - dt);
    s._jb = jp ? T.jumpBuffer : Math.max(0, s._jb - dt);
    s._time += dt;
    if (s.boost > 0) s.boost = Math.max(0, s.boost - dt / T.boostTime);
    s._bucket = Math.min(T.bucketCap, s._bucket + T.bucketRate * dt);
    for (var rk in s._rep) if (s._rep[rk] < 1) s._rep[rk] = Math.min(1, s._rep[rk] + T.repRecover * dt);
    if (s._grindCd > 0) s._grindCd -= dt;
    if (s._fakieT > 0) { s._fakieT -= dt; s.fakie = s._fakieT > 0; } else s.fakie = false;

    if (s._bailT > 0) {
      s._bailT += dt;
      if (s._bailT >= T.bailTime) { s._bailT = 0; s.bail = 0; } else s.bail = s._bailT / T.bailTime;
    }

    s._hit = false;
    if (s._noGrabT > 0) s._noGrabT -= dt;
    if (s._ghostT > 0) s._ghostT -= dt;
    if (s.grind) grindStep(s, jp, steer, pr1 || pr2 || pr3, dt);
    else if (s.grounded) groundStep(s, steer, drive, dt);
    else airStep(s, steer, dt);

    if (!rampFit(s, dt)) updatePitch(s, dt);
    // aviso para el dibujo: pieza de truco a tiro (hint) y si ya engancharía al caer (hintReady)
    s.hint = null; s.hintReady = false;
    if (!s.grind && s._bailT <= 0) {
      var hg = grindNear(s, 2.4, 3.5);
      if (hg && !(s._noGrabT > 0 && s._noGrab === hg.id)) { s.hint = hg.id; s.hintReady = !s.grounded && _gn.al <= (s._th ? T.grindMagLatHeld : T.grindMagLat) && s.y >= hg.h - T.grindMagDown; }
    } else if (s.grind) { s.hint = s.grind.id; s.hintReady = true; }
    var lt = (s._bailT > 0 || !s.grounded) ? 0 : s._st * Math.min(1, Math.abs(s.speed) / 6);
    s.lean += (lt - s.lean) * Math.min(1, 10 * dt);

    // letras: en orden V → A → N → S
    var m = s.mission, pk = s._P.pickups;
    if (m.next) {
      for (var i = 0; i < pk.length; i++) {
        var p = pk[i];
        if (p.letter !== m.next) continue;
        var dx = s.x - p.x, dz = s.z - p.z;
        if (dx * dx + dz * dz > T.pickupRadius * T.pickupRadius) continue;
        if (Math.abs(p.y - (s.y + T.pickupCenter)) > T.pickupVTol) continue;
        s.letters += p.letter; s.score += T.letterPoints;
        emit(s, { type: 'pickup', letter: p.letter });
        var ix = ORDER.indexOf(p.letter);
        m.next = ix + 1 < ORDER.length ? ORDER[ix + 1] : null;
        if (m.next) emit(s, { type: 'letterNext', letter: m.next });
        break;
      }
    }

    // damiselas (checkers)
    var cks = s._P.checkers;
    if (cks.length) {
      var rr = T.checkerRadius * T.checkerRadius, cy = s.y + T.checkerCenter;
      for (var ki = 0; ki < cks.length; ki++) {
        if (s.checkerTaken[ki]) continue;
        var kc = cks[ki], kx = s.x - kc.x, kz = s.z - kc.z, ky = cy - kc.y;
        if (kx * kx + kz * kz + ky * ky > rr) continue;
        s.checkerTaken[ki] = true; s.checkers++; s.score += T.checkerPoints;
        var cb0 = s.combo;
        if (cb0.count > 0 && (!s.grounded || s.grind)) {
          cb0.count++; cb0.multiplier = multFor(cb0.count); s._comboT = T.comboWindow; cb0.window = 1;
        }
        emit(s, { type: 'checker', count: s.checkers, gold: !!kc.gold });
        if (kc.gold) { s.boost = 1; emit(s, { type: 'boost' }); }
        if (s.checkers % T.checkersPerSecond === 0) giveTime(s, 1, 'checkers');
        if (s.checkers % T.checkerBonusEvery === 0) { s.score += T.checkerBonus; emit(s, { type: 'checkerBonus', count: s.checkers, points: T.checkerBonus }); }
      }
    }

    // ventana de combo: corre solo en el piso, sin grind/manual/caída
    var c = s.combo;
    if (c.count > 0 && s.grounded && !s.grind && !s.manual && s._bailT <= 0) {
      s._comboT -= dt; c.window = Math.max(0, s._comboT / T.comboWindow);
      if (s._comboT <= 0) cashCombo(s);
    }

    // reloj de misión (sube; los descuentos lo bajan)
    m.elapsed = s._time;
    m.time = Math.max(0, m.elapsed - m.bonusTime);
    s.timeLeft = Math.max(0, T.missionCap - m.time);
    if (!m.next) finish(s, true);
    else if (m.time >= T.missionCap) finish(s, false);
    return s;
  }

  function finish(s, completed) {
    if (s.grind) exitGrind(s, 'end');
    if (s.manual) endManual(s);
    cashCombo(s);
    var m = s.mission, T = tuning;
    m.elapsed = s._time; m.time = Math.max(0, m.elapsed - m.bonusTime);
    if (completed) {
      m.completed = true;
      var tb = Math.max(0, Math.round((T.missionCap - m.time) * T.timeBonusPerSec));
      s.score += T.completeBonus + tb;
      emit(s, { type: 'vans', points: T.completeBonus, timeBonus: tb, time: m.time });
    }
    s.timeLeft = Math.max(0, T.missionCap - m.time);
    s.done = true; s.trick = null; s.manual = false; s.grabbing = false;
  }

  var ORDER = ['V', 'A', 'N', 'S'];
  root.VS_Sim = { create: create, step: step, tuning: tuning, version: 2 };
})(typeof window !== 'undefined' ? window : globalThis);
