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
    grindTol: 0.6, grindMin: 3.5, grindDrag: 0.7, grindBase: 60, grindRate: 90, grindSlideBonus: 1.25,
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

  function build(level) {
    var P = { areas: [], surfaces: [], obbs: [], circles: [], ramps: [], grinds: [], pickups: [], checkers: [] };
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
    var tr = (level.decor && level.decor.trees) || [];
    for (i = 0; i < tr.length; i++) P.circles.push({ x: tr[i].x, z: tr[i].z, r: 0.4, h: 12 });
    var lm = (level.decor && level.decor.lamps) || [];
    for (i = 0; i < lm.length; i++) P.circles.push({ x: lm[i].x, z: lm[i].z, r: tuning.lampRadius, h: lm[i].h || tuning.lampHeight });
    var ft = level.features || [];
    for (i = 0; i < ft.length; i++) {
      var f = ft[i];
      if (f.type === 'ramp') {
        var rr = f.rot || 0, fx = Math.sin(rr), fz = Math.cos(rr);
        P.ramps.push({ kind: 'ramp', id: f.id, x: f.x, z: f.z, fx: fx, fz: fz, lx: fz, lz: -fx,
          hw: f.w / 2, hl: f.len / 2, h: f.h, angle: Math.atan2(f.h, f.len) });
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
      x: sp.x, y: 0, z: sp.z, heading: sp.heading || 0, speed: 0, vy: 0, pitch: 0, lean: 0,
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
      _jb: 0, _tq: 0, _tqKey: 'kickflip', _st: 0, _dT: 0, _coyote: 0, _bailT: 0, _grindCd: 0, _fakieT: 0, _manT: 0, _comboT: 0, _lastKey: '', _time: 0,
      _picked: {}
    };
    for (var ci = 0; ci < s.checkersTotal; ci++) s.checkerTaken.push(false);
    s.surface = surfaceAt(s, s.x, s.z);
    if (maxPen(s, s.x, s.z) > 0.001) relocate(s);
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
    }
    return s.y < o.h - 0.03;
  }

  // Penetración máxima del rider (en x,z a la altura actual) contra sólidos (cajas redondeadas y círculos).
  function maxPen(s, x, z) {
    var P = s._P, R = tuning.radius, w = 0, i;
    for (i = 0; i < P.obbs.length; i++) {
      var o = P.obbs[i];
      if (!solidFor(s, o)) continue;
      var rc = Math.min(tuning.corner, o.hx, o.hy), hx = o.hx - rc, hy = o.hy - rc, Rr = R + rc;
      var dx = x - o.cx, dz = z - o.cz, a = dx * o.ax + dz * o.az, b = dx * o.bx + dz * o.bz;
      var d = Math.hypot(Math.max(Math.abs(a) - hx, 0), Math.max(Math.abs(b) - hy, 0));
      if (Rr - d > w) w = Rr - d;
    }
    for (i = 0; i < P.circles.length; i++) {
      var c = P.circles[i];
      if (s.y >= c.h - 0.03) continue;
      var pen = c.r + R - Math.hypot(x - c.x, z - c.z);
      if (pen > w) w = pen;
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

  // Colisión: cajas con esquinas redondeadas (r≈0.15) y círculos. Empuja por el vector de separación mínimo,
  // desliza (quita sólo la componente normal) y rebota apenas en choques fuertes. Devuelve el impacto normal máximo.
  function resolveObstacles(s) {
    var P = s._P, R = tuning.radius, imp = 0, it, i, any = false;
    var vx = Math.sin(s.dir) * s.speed, vz = Math.cos(s.dir) * s.speed, changed = false;
    for (it = 0; it < 4; it++) {
      any = false;
      for (i = 0; i < P.obbs.length; i++) {
        var o = P.obbs[i];
        var rc = Math.min(tuning.corner, o.hx, o.hy), hx = o.hx - rc, hy = o.hy - rc, Rr = R + rc;
        var dx = s.x - o.cx, dz = s.z - o.cz;
        var a = dx * o.ax + dz * o.az, b = dx * o.bx + dz * o.bz;
        if (Math.abs(a) > hx + Rr || Math.abs(b) > hy + Rr) continue;
        if (!solidFor(s, o)) continue;
        var ca = clamp(a, -hx, hx), cb = clamp(b, -hy, hy);
        var ea = a - ca, eb = b - cb, d2 = ea * ea + eb * eb, nx, nz, pen;
        if (d2 >= Rr * Rr) continue;
        if (d2 > 1e-10) {
          var d = Math.sqrt(d2); pen = Rr - d;
          nx = (ea / d) * o.ax + (eb / d) * o.bx; nz = (ea / d) * o.az + (eb / d) * o.bz;
        } else {
          var pa = hx - Math.abs(a), pb = hy - Math.abs(b);
          if (pa < pb) { var sa = a >= 0 ? 1 : -1; nx = sa * o.ax; nz = sa * o.az; pen = pa + Rr; }
          else { var sb = b >= 0 ? 1 : -1; nx = sb * o.bx; nz = sb * o.bz; pen = pb + Rr; }
        }
        s.x += nx * (pen + 1e-4); s.z += nz * (pen + 1e-4); any = true;
        var vn = vx * nx + vz * nz;
        if (vn < 0) { var k1 = (-vn > tuning.bounceMin) ? 1 + tuning.bounce : 1; vx -= k1 * vn * nx; vz -= k1 * vn * nz; if (-vn > imp) imp = -vn; changed = true; }
      }
      for (i = 0; i < P.circles.length; i++) {
        var c = P.circles[i];
        if (s.y >= c.h - 0.03) continue;
        var cx = s.x - c.x, cz = s.z - c.z, rr = c.r + R, dd = cx * cx + cz * cz;
        if (dd >= rr * rr) continue;
        var dl = Math.sqrt(dd), cnx, cnz;
        if (dl > 1e-6) { cnx = cx / dl; cnz = cz / dl; } else { cnx = -Math.sin(s.dir); cnz = -Math.cos(s.dir); dl = 0; }
        s.x += cnx * (rr - dl + 1e-4); s.z += cnz * (rr - dl + 1e-4); any = true;
        var cvn = vx * cnx + vz * cnz;
        if (cvn < 0) { var k2 = (-cvn > tuning.bounceMin) ? 1 + tuning.bounce : 1; vx -= k2 * cvn * cnx; vz -= k2 * cvn * cnz; if (-cvn > imp) imp = -cvn; changed = true; }
      }
      if (!any) break;
    }
    if (changed) setVel(s, vx, vz);
    if (any && maxPen(s, s.x, s.z) > 0.02) { if (relocate(s)) { s.speed = 0; } }
    return imp;
  }

  function rampLocal(r, x, z) {
    var dx = x - r.x, dz = z - r.z;
    return { u: dx * r.fx + dz * r.fz, v: dx * r.lx + dz * r.lz };
  }
  function rampH(r, u) { return clamp((u + r.hl) / (2 * r.hl), 0, 1) * r.h; }

  // Rampas como sólidos (entrada de piso válida = de frente por el borde bajo). Devuelve impacto.
  function rampCollide(s, x0, z0) {
    var P = s._P, imp = 0;
    for (var i = 0; i < P.ramps.length; i++) {
      var r = P.ramps[i];
      if (s.sup === r) continue;
      var p = rampLocal(r, s.x, s.z);
      var R0 = tuning.radius;
      if (p.u < -r.hl || p.u > r.hl + R0 || Math.abs(p.v) > r.hw + R0) continue;
      var H = rampH(r, p.u);
      if (s.y >= H - 0.05) continue;
      if (s.grounded) {
        var fwd = (Math.sin(s.dir) * r.fx + Math.cos(s.dir) * r.fz) * (s.speed >= 0 ? 1 : -1);
        if (p.u <= r.hl && p.u <= -r.hl + tuning.rampEntryLen && Math.abs(p.v) <= r.hw - 0.05 && fwd > 0.3 && s.speed > 0) {
          s.sup = r; s.y = H; continue;
        }
      }
      var q = rampLocal(r, x0, z0), nx, nz;
      if (Math.abs(q.v) > r.hw) { var sv = q.v >= 0 ? 1 : -1; nx = sv * r.lx; nz = sv * r.lz; }
      else if (q.u < -r.hl) { nx = -r.fx; nz = -r.fz; }
      else { nx = r.fx; nz = r.fz; }
      var mx = s.x - x0, mz = s.z - z0, dn = mx * nx + mz * nz;
      if (dn < 0) { s.x -= dn * nx; s.z -= dn * nz; }
      var vx = Math.sin(s.dir) * s.speed, vz = Math.cos(s.dir) * s.speed, vn = vx * nx + vz * nz;
      if (vn < 0) { var k3 = (-vn > tuning.bounceMin) ? 1 + tuning.bounce : 1; if (-vn > imp) imp = -vn; setVel(s, vx - k3 * vn * nx, vz - k3 * vn * nz); }
    }
    return imp;
  }

  function insideOb(o, x, z, m) {
    var dx = x - o.cx, dz = z - o.cz;
    return Math.abs(dx * o.ax + dz * o.az) <= o.hx + m && Math.abs(dx * o.bx + dz * o.bz) <= o.hy + m;
  }

  // Mayor superficie sobre la que se puede aterrizar en (x,z), viniendo desde prevY.
  function supportAt(s, prevY) {
    var P = s._P, best = { h: 0, ref: null }, i;
    for (i = 0; i < P.grinds.length; i++) {
      var g = P.grinds[i];
      if (g.type !== 'ledge') continue;
      if (g.h > best.h && prevY >= g.h - 0.1 && insideOb(g.ob, s.x, s.z, 0.02)) best = { h: g.h, ref: g };
    }
    for (i = 0; i < P.ramps.length; i++) {
      var r = P.ramps[i], p = rampLocal(r, s.x, s.z);
      if (Math.abs(p.u) > r.hl || Math.abs(p.v) > r.hw) continue;
      var H = rampH(r, p.u);
      if (H > best.h && prevY >= H - 0.35) best = { h: H, ref: r };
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
    if (t.t >= tuning.landTol) { completeFlip(s); return true; }
    return false;
  }

  /* ---------- aterrizaje ---------- */
  function landOn(s, sp) {
    var T = tuning, bailing = s._bailT > 0;
    s.y = sp.h; s.vy = 0; s.grounded = true; s.sup = sp.ref;
    var dd = Math.abs(wrap(s.heading - s.dir));
    var aligned = dd <= T.alignTol, fak = Math.abs(dd - PI) <= T.alignTol;
    var ok = resolveTrickForLanding(s);
    if (!aligned && !fak) ok = false;
    if (s._crash) { ok = false; s._crash = false; }
    s.stats.landings++;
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

  function tryGrind(s) {
    var P = s._P, T = tuning, best = null, bl = 1e9;
    for (var i = 0; i < P.grinds.length; i++) {
      var g = P.grinds[i];
      var dx = s.x - g.x1, dz = s.z - g.z1;
      var sa = dx * g.ux + dz * g.uz, lat = Math.abs(-dx * g.uz + dz * g.ux);
      var tol = Math.max(T.grindTol, (g.type === 'ledge' ? g.w / 2 : 0) + 0.35);
      if (lat > tol || sa < -0.4 || sa > g.len + 0.4) continue;
      if (s.y > g.h + 0.3 || s.y < g.h - 0.35 || s.vy > 1.0) continue;
      if (lat < bl) { bl = lat; best = { g: g, sa: sa }; }
    }
    if (!best) return false;
    var g2 = best.g, air = s._air, tr = s.trick;
    if (isGrab(tr)) endGrab(s);
    else if (tr && !tr.done && tr.t >= T.landTol && air && tr.kind !== 'grind') completeFlip(s);
    var flipped = !!(air && air.list.some(function (it) { return it.kind !== 'grab' && it.kind !== 'nofooter'; }));
    if (air) { if (Math.abs(s.spin) < 0.8 * PI) s.spin = 0; commitAir(s); }
    var sa2 = clamp(best.sa, 0, g2.len);
    var along = Math.sin(s.dir) * g2.ux + Math.cos(s.dir) * g2.uz;
    var sgn = along > 0.05 ? 1 : along < -0.05 ? -1 : (sa2 < g2.len / 2 ? 1 : -1);
    var slot = (s._lastSlot === 1 && s._p1) || (s._lastSlot === 2 && s._p2) || (s._lastSlot === 3 && s._p3) ? s._lastSlot : (s._p1 ? 1 : s._p2 ? 2 : 3);
    var gdef = GRINDS[s.vehicle][slot], name = gdef[1], key = gdef[2];
    s.grind = { id: g2.id, f: g2, pos: sa2, sgn: sgn, pts: 0, time: 0, name: name, key: key, type: gdef[0], mult: gdef[3] };
    s.grinding = { featureId: g2.id, t: sa2 / g2.len, grindType: gdef[0] };
    s.speed = Math.max(T.grindMin, s.speed * Math.max(Math.abs(along), 0.7));
    s.x = g2.x1 + g2.ux * sa2; s.z = g2.z1 + g2.uz * sa2; s.y = g2.h; s.vy = 0;
    s.dir = Math.atan2(sgn * g2.ux, sgn * g2.uz);
    s.trick = { name: name, kind: 'grind', key: key, grindType: gdef[0], t: 0, el: 0, dur: 0.25, done: false, doneT: 0 };
    s._air = null; s.spin = 0; s.grounded = false; s.sup = null; s.grabbing = false; s._tq = 0;
    return true;
  }

  function exitGrind(s, how) {
    var T = tuning, g = s.grind; if (!g) return;
    var pts = Math.round((T.grindBase + g.pts) * g.mult * repMul(s, g.key));
    addCombo(s, g.name, 'grind', pts, g.key);
    s.grind = null; s.grinding = null; s.trick = null;
    var vy = how === 'jump' ? T.jump[s.vehicle] * T.grindJump : how === 'end' ? T.grindPopEnd : T.grindPopRelease;
    releaseToAir(s, how !== 'jump');
    s.vy = vy; s._grindCd = T.grindCooldown;
  }

  function grindStep(s, jp, dt) {
    var T = tuning, g = s.grind, f = g.f;
    g.time += dt;
    if (jp) { exitGrind(s, 'jump'); return; }
    if (!s._th) { exitGrind(s, 'release'); return; }
    g.pos += g.sgn * s.speed * dt;
    s.speed = Math.max(T.grindMin, s.speed - T.grindDrag * dt);
    g.pts += T.grindRate * dt;
    if (g.pos < 0 || g.pos > f.len) {
      g.pos = clamp(g.pos, 0, f.len);
      s.x = f.x1 + f.ux * g.pos; s.z = f.z1 + f.uz * g.pos;
      exitGrind(s, 'end'); return;
    }
    s.x = f.x1 + f.ux * g.pos; s.z = f.z1 + f.uz * g.pos; s.y = f.h;
    s.heading = approachAngle(s.heading, s.dir, T.headEase * dt);
    s.trick.el += dt; s.trick.t = Math.min(1, s.trick.el / s.trick.dur);
    s.grinding.t = g.pos / f.len;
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
    if (s.sup && s.sup.kind === 'ramp') target = s.sup.angle;
    else if (!s.grounded) target = clamp(s.vy * 0.03, -0.35, 0.35);
    s.pitch += (target - s.pitch) * Math.min(1, 12 * dt);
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

    // movimiento (subpasos para no atravesar nada a alta velocidad)
    var nsub = Math.min(8, Math.max(1, Math.ceil(Math.abs(s.speed) * dt / T.maxStepDist)));
    var imp = 0;
    for (var ks = 0; ks < nsub; ks++) {
      var x0 = s.x, z0 = s.z;
      s.x += Math.sin(s.dir) * s.speed * dt / nsub;
      s.z += Math.cos(s.dir) * s.speed * dt / nsub;
      var im1 = rampCollide(s, x0, z0);
      clampArea(s);
      var im2 = resolveObstacles(s);
      if (im1 > imp) imp = im1;
      if (im2 > imp) imp = im2;
    }
    if (imp > T.bailImpact && !bailing) bailOut(s);

    // apoyo
    if (s.sup) {
      var r = s.sup;
      if (r.kind === 'ramp') {
        var p = rampLocal(r, s.x, s.z);
        if (Math.abs(p.v) > r.hw + 0.12) { s.y = rampH(r, p.u); s.vy = 0; releaseToAir(s, true); }
        else if (p.u >= r.hl) { if (s.speed > 0) launch(s, r); else { s.x -= r.fx * 0.02; } }
        else if (p.u < -r.hl) { s.sup = null; s.y = 0; }
        else s.y = rampH(r, p.u);
      } else if (!insideOb(r.ob, s.x, s.z, T.ledgeKeep)) {
        s.vy = 0; releaseToAir(s, true);
      } else s.y = r.h;
    } else s.y = 0;

    // rumbo visual
    var tgt = s._fakieT > 0 ? s.dir + PI : s.dir;
    s.heading = approachAngle(s.heading, wrap(tgt), T.headEase * dt);
  }

  function airStep(s, steer, dt) {
    var T = tuning, air = s._air, bailing = s._bailT > 0;
    if (!air) { air = s._air = { t: 0, maxY: s.y, list: [], flips: 0 }; }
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

      if (s._th && s._grindCd <= 0 && !bailing && tryGrind(s)) return;

      var sp = supportAt(s, prevY);
      if (s.vy <= 0 && s.y <= sp.h) { landOn(s, sp); return; }
      if (s.vy > 0 && sp.ref && sp.ref.kind === 'ramp' && s.y <= sp.h) {
        s.y = sp.h; s.vy = 0; s.grounded = true; s.sup = sp.ref; s.trick = null; s.spin = 0; s._air = null; s.grabbing = false;
        return;
      }

      var aimp = rampCollide(s, x0, z0);
      clampArea(s);
      var aimp2 = resolveObstacles(s);
      if (aimp2 > aimp) aimp = aimp2;
      if (aimp > T.bailImpact) s._crash = true;
      if (s.y < 0) { s.y = 0; landOn(s, { h: 0, ref: null }); return; }
    }
  }

  /* ---------- paso principal ---------- */
  function step(s, input, dt) {
    s.events = [];
    if (s.done) return s;
    input = input || {};
    var T = tuning;
    var steer = clamp(+input.steer || 0, -1, 1), drive = clamp(+input.drive || 0, -1, 1);
    var jh = !!input.jumpHeld;
    var h1 = !!(input.trick1Held || input.trickHeld), h2 = !!input.trick2Held, h3 = !!input.trick3Held;
    var jp = jh && !s._pj;
    var pr1 = h1 && !s._p1, pr2 = h2 && !s._p2, pr3 = h3 && !s._p3;
    if (pr3) s._lastSlot = 3; else if (pr2) s._lastSlot = 2; else if (pr1) s._lastSlot = 1;
    s._pj = jh; s._p1 = h1; s._p2 = h2; s._p3 = h3; s._th1 = h1; s._th = h1 || h2 || h3; s._jh = jh;
    // "flick" vertical: sólo cuenta arriba/abajo si se acaba de empujar
    if (Math.abs(drive) < 0.45) s._dT = 0; else s._dT += dt;
    var flick = s._dT < T.flickTime;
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

    if (s.grind) grindStep(s, jp, dt);
    else if (s.grounded) groundStep(s, steer, drive, dt);
    else airStep(s, steer, dt);

    updatePitch(s, dt);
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
