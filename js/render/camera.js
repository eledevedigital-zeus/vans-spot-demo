/* VS_Camera — cámara de seguimiento en tercera persona para Vans Spot.  v2
 * VS_Camera.create(threeCamera) -> cam;  cam.reset(simState);  cam.update(simState, dt)
 * Detrás y arriba del rider; en el aire se aleja y sube; en grinds se corre al costado;
 * FOV 62–68 según velocidad; en pantallas verticales toma más distancia.
 * Usa la dirección real de avance (no el rumbo) mientras el rider gira en el aire, así los 360 no marean.
 * v2: foco con amortiguación de 2.º orden (sin tirones), sigue más lento durante los trucos para encuadrarlos,
 *     acompaña al cuerpo cuando rueda en una caída (VS_Riders.focus) y tiembla apenas en aterrizajes fuertes y caídas.
 */
(function (global) {
  'use strict';
  var T = global.THREE;
  if (!T) { if (global.console) console.error('[VS_Camera] THREE no está cargado'); return; }
  var PI = Math.PI, TAU = PI * 2;

  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function damp(cur, target, k, dt) { return cur + (target - cur) * (1 - Math.exp(-k * dt)); }
  function angDiff(a, b) { var d = (b - a) % TAU; if (d > PI) d -= TAU; if (d < -PI) d += TAU; return d; }
  function hash(s) { var h = 0; s = String(s || ''); for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return h; }
  // amortiguación crítica (posición + velocidad): arranca y frena suave
  function smooth(o, key, target, time, dt) {
    var w = 2 / Math.max(1e-4, time), x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    var ch = o[key] - target, vk = key + 'V', tmp = ((o[vk] || 0) + w * ch) * dt;
    o[vk] = ((o[vk] || 0) - w * tmp) * e;
    o[key] = target + (ch + tmp) * e;
  }

  var CFG = {
    back: 3.1, up: 1.55, ahead: 1.4, lookUp: 0.95,
    airBack: 0.5, airUp: 0.45,
    trickBack: 0.2, trickUp: 0.1, trickSide: 0.45,
    grindSide: 1.5,
    fovBase: 54, fovMax: 60,
    maxSpeed: 12,
    shakeLand: 0.07, shakeBail: 0.15
  };

  function create(camera) {
    var S = {
      init: false, yaw: 0, yawV: 0, course: 0, hasCourse: false,
      fx: 0, fy: 0, fz: 0,            // punto de foco (rider con retraso)
      lx: 0, ly: 0, lz: 0,            // punto al que mira
      px: 0, py: 0, pz: 0, ox: 0, oy: 0, oz: 0,
      air: 0, grind: 0, trick: 0, side: 0, sideSign: 1, trickSign: 1, spdN: 0, hv: 0,
      fov: CFG.fovBase, pf: 1, shake: 0, t: 0, wasAir: false, airVy: 0, wasBail: false,
      chainN: 0, chainKey: '', chain: 0, airTime: 0
    };
    var pos = new T.Vector3(), look = new T.Vector3();

    function portraitFactor() {
      var a = camera.aspect || 1;
      return a < 1 ? clamp(1 + (1 - a) * 0.75, 1, 1.45) : 1;
    }

    function compute(st, dt, snap) {
      var x = st.x || 0, y = st.y || 0, z = st.z || 0, hd = st.heading || 0;
      var grounded = !!st.grounded, grinding = !!st.grinding, bailing = (st.bail || 0) > 0;
      var air = !grounded && !grinding;
      var tricking = air && !!st.trick && !bailing;
      S.t += dt;
      // trucos encadenados en el mismo salto: la cámara se abre un poco más para encuadrarlos
      if (air) {
        S.airTime += dt;
        var tk = st.trick ? (st.trick.kind || '') + '|' + (st.trick.name || '') : '';
        if (tk && tk !== S.chainKey) S.chainN++;
        S.chainKey = tk;
      } else { S.airTime = 0; S.chainN = 0; S.chainKey = ''; }
      var chainT = air ? Math.min(2, Math.max(0, S.chainN - 1)) * 0.5 + 0.5 * clamp((S.airTime - 0.6) / 0.7, 0, 1) : 0;
      S.chain = snap ? chainT : damp(S.chain, chainT, air ? 3 : 1.6, dt);

      // velocidad real en el plano
      var vx = 0, vz = 0;
      if (!snap) { vx = (x - S.px) / dt; vz = (z - S.pz) / dt; }
      var hv = Math.sqrt(vx * vx + vz * vz);
      S.hv = snap ? Math.abs(st.speed || 0) : damp(S.hv, hv, 8, dt);
      var sp = Math.max(S.hv, Math.abs(st.speed || 0));
      S.spdN = snap ? clamp(sp / CFG.maxSpeed, 0, 1) : damp(S.spdN, clamp(sp / CFG.maxSpeed, 0, 1), 2.5, dt);
      S.px = x; S.py = y; S.pz = z;

      // rumbo de avance (course) suavizado
      if (hv > 1.5) {
        var c = Math.atan2(vx, vz);
        if (!S.hasCourse) { S.course = c; S.hasCourse = true; }
        else S.course += angDiff(S.course, c) * (1 - Math.exp(-6 * dt));
      }
      var target = hd;
      if (S.hasCourse && hv > 1.5) {
        if (air) target = S.course;
        else if (hv > 2.5 && Math.abs(angDiff(hd, S.course)) > 1.9 && (st.speed || 0) >= 0) target = S.course; // fakie / rolling al revés
      }
      if (bailing) target = S.yaw;                       // en la caída la cámara no gira: mira la rodada
      if (snap) { S.yaw = hd; S.yawV = 0; S.course = hd; S.hasCourse = false; }
      else {
        // giro con velocidad angular amortiguada (sin escalones al cambiar de estado)
        var diff = angDiff(S.yaw, target);
        var rate = tricking ? 1.5 : (air ? 2.2 : 4.5);
        var want = clamp(diff * rate, -3.2, 3.2);
        S.yawV = damp(S.yawV, want, 10, dt);
        S.yaw += S.yawV * dt;
      }

      // estados suavizados
      if (snap) { S.air = air ? 1 : 0; S.grind = grinding ? 1 : 0; S.trick = tricking ? 1 : 0; }
      else {
        S.air = damp(S.air, air ? 1 : 0, air ? 3.2 : 2.2, dt); S.grind = damp(S.grind, grinding ? 1 : 0, 3, dt);
        S.trick = damp(S.trick, tricking ? 1 : 0, tricking ? 5 : 1.6, dt);
      }
      if (grinding && st.grinding && st.grinding.featureId != null) S.sideSign = (hash(st.grinding.featureId) & 1) ? 1 : -1;
      if (tricking && S.trick < 0.15) S.trickSign = (st.lean || 0) < -0.2 ? -1 : 1;
      var sideT = S.grind * CFG.grindSide * S.sideSign + S.trick * (1 - S.grind) * CFG.trickSide * S.trickSign;
      S.side = snap ? sideT : damp(S.side, sideT, 2.6, dt);

      // el cuerpo visible puede ir adelante de la simulación (rodada de la caída): la cámara lo acompaña
      var F = global.VS_Riders && global.VS_Riders.focus, tox = 0, toy = 0, toz = 0;
      if (F) { tox = F.ox || 0; toy = F.oy || 0; toz = F.oz || 0; }
      if (snap) { S.ox = tox; S.oy = toy; S.oz = toz; }
      else { S.ox = damp(S.ox, tox, 5, dt); S.oy = damp(S.oy, toy, 8, dt); S.oz = damp(S.oz, toz, 5, dt); }
      var tx0 = x + S.ox * 0.8, ty0 = y + S.oy, tz0 = z + S.oz * 0.8;

      // foco con retraso proporcional a la velocidad (más rápido = cámara más "colgada")
      var lag = lerp(0.045, 0.09, S.spdN) + 0.03 * S.trick;
      if (snap) { S.fx = tx0; S.fy = ty0; S.fz = tz0; S.fxV = S.fyV = S.fzV = 0; }
      else {
        smooth(S, 'fx', tx0, lag, dt); smooth(S, 'fz', tz0, lag, dt);
        smooth(S, 'fy', ty0, air ? 0.34 : 0.16, dt);
      }

      // aterrizajes fuertes y caídas: temblor corto y sutil
      if (S.wasAir && !air && !snap) {
        var imp = clamp((-S.airVy - 5) / 9, 0, 1);
        if (imp > 0) S.shake = Math.max(S.shake, CFG.shakeLand * (0.35 + 0.65 * imp));
      }
      if (bailing && !S.wasBail && !snap) S.shake = Math.max(S.shake, CFG.shakeBail);
      if (st.events && st.events.length) {
        for (var i = 0; i < st.events.length; i++) { var ev = st.events[i]; if (ev && ev.type === 'bail') S.shake = Math.max(S.shake, CFG.shakeBail); }
      }
      if (air) S.airVy = st.vy || 0;
      S.wasAir = air; S.wasBail = bailing;
      S.shake = snap ? 0 : damp(S.shake, 0, 6.5, dt);
      var shY = S.shake * (Math.sin(S.t * 41) * 0.6 + Math.sin(S.t * 67 + 1.3) * 0.4);
      var shX = S.shake * 0.6 * (Math.sin(S.t * 53 + 0.7) * 0.6 + Math.sin(S.t * 31 + 2.1) * 0.4);

      S.pf = portraitFactor();
      var pf = S.pf;
      var back = (CFG.back + S.spdN * 0.45 + CFG.airBack * S.air + CFG.trickBack * S.trick + 0.7 * S.chain) * pf;
      var up = (CFG.up + CFG.airUp * S.air + CFG.trickUp * S.trick + S.spdN * 0.15 + 0.25 * S.chain) * (1 + (pf - 1) * 0.55);

      var sy = Math.sin(S.yaw), cy = Math.cos(S.yaw);
      var rx = -cy, rz = sy;        // derecha del rider
      pos.set(S.fx - sy * back + rx * (S.side + shX), S.fy + up + shY, S.fz - cy * back + rz * (S.side + shX));
      if (pos.y < 0.6) pos.y = 0.6;

      var ahead = (CFG.ahead + S.spdN * 2.0) * (1 - 0.45 * S.trick);
      var lookY = CFG.lookUp + 0.25 * S.air - 0.2 * S.trick;
      var tx = tx0 + sy * ahead - rx * S.side * 0.35, ty = ty0 + lookY, tz = tz0 + cy * ahead - rz * S.side * 0.35;
      if (snap) { S.lx = tx; S.ly = ty; S.lz = tz; S.lxV = S.lyV = S.lzV = 0; }
      else { smooth(S, 'lx', tx, 0.11, dt); smooth(S, 'ly', ty, air ? 0.22 : 0.13, dt); smooth(S, 'lz', tz, 0.11, dt); }
      look.set(S.lx, S.ly + shY * 0.5, S.lz);

      camera.position.copy(pos);
      camera.lookAt(look);
      if (S.shake > 0.002) camera.rotateZ(S.shake * 0.12 * Math.sin(S.t * 47 + 0.4));

      var fovT = CFG.fovBase + (CFG.fovMax - CFG.fovBase) * S.spdN - 1.5 * S.trick;
      S.fov = snap ? fovT : damp(S.fov, fovT, 3, dt);
      if (Math.abs(camera.fov - S.fov) > 0.02) { camera.fov = S.fov; camera.updateProjectionMatrix(); }
    }

    var cam = {
      camera: camera,
      reset: function (st) {
        if (!st) return;
        S.init = true; S.hasCourse = false; S.px = st.x || 0; S.pz = st.z || 0; S.shake = 0; S.t = 0;
        S.wasAir = false; S.wasBail = false; S.airVy = 0; S.side = 0;
        compute(st, 1 / 60, true);
      },
      update: function (st, dt) {
        if (!st) return;
        if (!S.init) { cam.reset(st); return; }
        dt = clamp(dt > 0 ? dt : 1 / 60, 1 / 240, 0.1);
        compute(st, dt, false);
      },
      config: CFG
    };
    return cam;
  }

  global.VS_Camera = { create: create, version: '2.0' };
})(typeof window !== 'undefined' ? window : globalThis);
