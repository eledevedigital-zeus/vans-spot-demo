/* main.js — une todo: arranque, loop fijo a 1/60, input, eventos, fin de pasada y cupón. */
(function () {
  'use strict';

  var STEP = 1 / 60;
  var DEFAULT_LEVEL = 'buenos-aires';

  var mode = 'boot';        // 'boot' | 'menu' | 'play' | 'ended'
  var paused = false;
  var worldOK = false;
  var sim = null, rider = null, cam = null, level = null, lastSel = null;
  var acc = 0, lastT = 0, showT = 0, endShown = false, runId = null;
  // interpolación de render: snapshots de la sim a 60 Hz (objetos reutilizados, sin basura)
  var snapPrev = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, lean: 0, speed: 0, spin: 0, vy: 0 };
  var snapCur = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, lean: 0, speed: 0, spin: 0, vy: 0 };
  var view = {};
  var MAX_STEPS = 5;

  function snap(o, s) {
    o.x = s.x; o.y = s.y; o.z = s.z; o.heading = s.heading; o.pitch = s.pitch; o.lean = s.lean; o.speed = s.speed; o.spin = s.spin; o.vy = s.vy;
  }
  function wrapAng(a) { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; }
  // estado de render: copia (por referencia) el estado de la sim e interpola lo continuo entre el paso anterior y el actual
  function makeView(alpha) {
    for (var k in sim) view[k] = sim[k];
    var a = snapPrev, b = snapCur;
    var dx = b.x - a.x, dz = b.z - a.z;
    if (dx * dx + dz * dz > 6.25 || !(alpha > 0)) alpha = alpha > 0 ? 1 : 0; // teletransporte (relocate): sin interpolar
    if (alpha >= 1) { snap(view, snapCur); view.heading = b.heading; return view; }
    view.x = a.x + dx * alpha;
    view.y = a.y + (b.y - a.y) * alpha;
    view.z = a.z + dz * alpha;
    view.heading = a.heading + wrapAng(b.heading - a.heading) * alpha;
    view.pitch = a.pitch + (b.pitch - a.pitch) * alpha;
    view.lean = a.lean + (b.lean - a.lean) * alpha;
    view.speed = a.speed + (b.speed - a.speed) * alpha;
    view.spin = a.spin + (b.spin - a.spin) * alpha;
    view.vy = a.vy + (b.vy - a.vy) * alpha;
    return view;
  }

  /* ---------- input de teclado ---------- */
  var keys = {};
  var GAME_KEYS = {
    ArrowLeft: 1, ArrowRight: 1, ArrowUp: 1, ArrowDown: 1, KeyA: 1, KeyD: 1, KeyW: 1, KeyS: 1,
    Space: 1, ShiftLeft: 1, ShiftRight: 1, KeyX: 1, KeyC: 1, KeyZ: 1
  };

  function down(a) { for (var i = 0; i < a.length; i++) if (keys[a[i]]) return true; return false; }

  function readInput() {
    var steer = (down(['ArrowLeft', 'KeyA']) ? 1 : 0) - (down(['ArrowRight', 'KeyD']) ? 1 : 0);
    var drive = (down(['ArrowUp', 'KeyW']) ? 1 : 0) - (down(['ArrowDown', 'KeyS']) ? 1 : 0);
    var jump = down(['Space']);
    var k1 = down(['ShiftLeft', 'ShiftRight', 'KeyX']), k2 = down(['KeyC']), k3 = down(['KeyZ']);
    var t = (window.VS_UI && VS_UI.touchInput && VS_UI.touchInput()) || {};
    var m = (typeof Motion !== 'undefined' && Motion && Motion.active) ? Motion.input() : null;
    var assist = !!m && !steer && !t.steer;   // manejando con la inclinación
    if (!steer) steer = t.steer || (m && m.steer) || 0;
    if (!drive) drive = t.drive || (m && m.drive) || 0;
    var t1 = k1 || !!t.trick1Held || !!t.trickHeld;
    if (assist && (t.jumpHeld || t.trick1Held || t.trick2Held || t.trick3Held) && Motion.touching) Motion.touching();
    return { steer: steer, drive: drive, assist: assist, jumpHeld: jump || !!t.jumpHeld, trickHeld: t1, trick1Held: t1, trick2Held: k2 || !!t.trick2Held, trick3Held: k3 || !!t.trick3Held };
  }

  window.addEventListener('keydown', function (e) {
    if (mode !== 'play') return;
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (e.repeat) return;
      e.preventDefault();
      if (paused) { if (window.VS_UI) VS_UI.screen('play'); resume(); } else { if (window.VS_UI) VS_UI.screen('pause'); pause(); }
      return;
    }
    if (paused) return;
    if (GAME_KEYS[e.code]) { keys[e.code] = true; e.preventDefault(); }
  });
  window.addEventListener('keyup', function (e) { if (GAME_KEYS[e.code]) keys[e.code] = false; });
  window.addEventListener('blur', function () { keys = {}; if (mode === 'play' && !paused) autoPause(); });
  document.addEventListener('visibilitychange', function () { if (document.hidden) { keys = {}; if (mode === 'play' && !paused) autoPause(); } });

  function autoPause() { if (window.VS_UI) VS_UI.screen('pause'); pause(); }
  function pause() { paused = true; keys = {}; if (window.VS_Audio) VS_Audio.pause(true); }
  function resume() {
    if (window.VS_Audio) VS_Audio.pause(false);
    paused = false; acc = 0; lastT = 0; keys = {};
    if (typeof Motion !== 'undefined' && Motion && Motion.active && Motion.recenter) Motion.recenter();
  }

  /* ---------- helpers ---------- */
  function tiers() { return (window.VS_CONFIG && VS_CONFIG.couponTiers) || []; }
  function tierFor(score) {
    var t = tiers(), best = null;
    for (var i = 0; i < t.length; i++) if (t[i].points <= score && (!best || t[i].points > best.points)) best = t[i];
    return best;
  }
  function nextTierFor(score) {
    var t = tiers(), nx = null;
    for (var i = 0; i < t.length; i++) if (t[i].points > score && (!nx || t[i].points < nx.points)) nx = t[i];
    return nx;
  }
  function getLevel(id) {
    var L = window.VS_LEVELS || {};
    return L[id] || L[DEFAULT_LEVEL] || null;
  }

  function showFatal(msg) {
    var done = false;
    ['fatal', 'error', 'showError', 'message'].forEach(function (k) {
      if (!done && window.VS_UI && typeof VS_UI[k] === 'function') { try { VS_UI[k](msg); done = true; } catch (e) { /* sigue */ } }
    });
    if (done) return;
    var host = document.getElementById('ui') || document.body;
    var d = document.createElement('div');
    d.setAttribute('role', 'alert');
    d.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;padding:24px;text-align:center;background:#111;color:#fff;font:600 18px/1.4 system-ui,sans-serif;z-index:99';
    d.textContent = msg;
    host.appendChild(d);
  }
  function i18nMsg(key, fb_es, fb_en) {
    var lang = (window.VS_UI && VS_UI.lang) || (window.VS_I18N && VS_I18N.lang) || 'es';
    var r = window.VS_I18N && VS_I18N.t ? VS_I18N.t(key) : null;
    if (r && r !== key) return r;
    return lang === 'en' ? fb_en : fb_es;
  }

  /* ---------- sesión de juego ---------- */
  function disposeRider() {
    if (rider && rider.dispose) { try { rider.dispose(); } catch (e) { /* nada */ } }
    rider = null; cam = null;
  }

  function startPlay(sel) {
    lastSel = sel || lastSel || {};
    level = getLevel(lastSel.levelId);
    if (!level) { showFatal(i18nMsg('error.level', 'No se pudo cargar el nivel.', 'The level could not be loaded.')); return; }
    var vehicle = lastSel.vehicle === 'bmx' ? 'bmx' : 'skate';
    disposeRider();
    if (worldOK && window.VS_World) {
      try { VS_World.load(level); } catch (e) { console.error('VS_World.load', e); }
      if (window.VS_Riders && VS_World.scene) {
        try { rider = VS_Riders.create(VS_World.scene, { vehicle: vehicle, outfitId: lastSel.outfitId, character: lastSel.character, site: (window.VS_CONFIG && VS_CONFIG.siteFor) ? VS_CONFIG.siteFor(lastSel.countryId) : 'www.vans.com.ar' }); } catch (e) { console.error('VS_Riders.create', e); }
      }
      if (window.VS_Camera && VS_World.camera) {
        try { cam = VS_Camera.create(VS_World.camera); } catch (e) { console.error('VS_Camera.create', e); }
      }
    }
    sim = VS_Sim.create(level, { vehicle: vehicle });
    if (cam && cam.reset) cam.reset(sim);
    snap(snapPrev, sim); snap(snapCur, sim);
    if (rider && rider.update) rider.update(sim, 0);
    keys = {}; paused = false; acc = 0; lastT = 0; endShown = false;
    if (window.VS_UI && VS_UI.resetTouch) VS_UI.resetTouch();
    if (window.VS_UI && VS_UI.current !== 'play') VS_UI.screen('play');
    try { if (worldOK && window.VS_World && VS_World.setPlayer) VS_World.setPlayer({ name: ((window.VS_Leads && VS_Leads.current && VS_Leads.current()) || {}).name, outfitId: lastSel.outfitId, vehicle: vehicle, gender: (lastSel.character || {}).gender, lang: (window.VS_UI && VS_UI.lang) || 'es', countryId: lastSel.countryId }); } catch (e) { console.error('VS_World.setPlayer', e); }
    mode = 'play';
    if (window.VS_Audio) VS_Audio.play(level);
    // runStart / runEnd / claim con el servidor los hace VS_UI (dueño del flujo de cupones).
  }

  function toMenu() {
    disposeRider();
    sim = null; mode = 'menu'; paused = false; keys = {};
    if (window.VS_Audio) VS_Audio.menu();
    if (worldOK && window.VS_World) {
      var lv = level || getLevel(DEFAULT_LEVEL);
      if (lv) { try { VS_World.load(lv); } catch (e) { console.error('VS_World.load', e); } }
    }
  }

  function finishRun() {
    if (endShown) return;
    endShown = true; mode = 'ended';
    keys = {};
    if (window.VS_Audio) VS_Audio.menu();
    var score = Math.round(sim.score), vehicle = sim.vehicle, lid = (level && level.id) || lastSel.levelId;
    var prev = 0, L = window.VS_Leads;
    try { prev = (L && L.best && L.best(lid, vehicle)) || 0; if (prev && typeof prev === 'object') prev = prev.score || 0; } catch (e) { prev = 0; }
    try { if (L && L.saveBest) L.saveBest(lid, vehicle, score); } catch (e) { /* nada */ }
    var best = Math.max(prev, score);
    var m = sim.mission || {};
    var st = Object.assign({}, sim.stats, { checkers: sim.checkers, letters: sim.letters, vehicle: vehicle });
    // VS_UI elige el beneficio, llama a runEnd/claim y muestra el cupón (o DEMO sin servidor).
    if (window.VS_UI) VS_UI.showEnd({ score: score, best: best, time: m.time || 0, completed: !!m.completed, mission: sim.mission || null, stats: st });
  }

  /* ---------- audio ---------- */
  var _camDir = null;
  function camHeading() {
    try {
      var c = window.VS_World && VS_World.camera;
      if (!c || !window.THREE) return sim ? sim.heading : 0;
      if (!_camDir) _camDir = new THREE.Vector3();
      c.getWorldDirection(_camDir);
      return Math.atan2(_camDir.x, _camDir.z);
    } catch (e) { return sim ? sim.heading : 0; }
  }
  // los navegadores bloquean el audio hasta el primer gesto: se activa al primer toque / tecla
  function unlockAudio() { if (window.VS_Audio) VS_Audio.init(); }
  ['pointerdown', 'touchend', 'keydown', 'click'].forEach(function (n) { window.addEventListener(n, unlockAudio, { passive: true }); });

  /* ---------- loop ---------- */
  function frame(now) {
    requestAnimationFrame(frame);
    now = performance.now();
    var dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0;
    lastT = now;
    var W = worldOK ? window.VS_World : null;

    if (mode === 'play' && sim) {
      if (!paused) {
        acc += dt;
        var guard = 0;
        while (acc >= STEP && guard++ < MAX_STEPS) {
          snap(snapPrev, sim);
          VS_Sim.step(sim, readInput(), STEP);
          snap(snapCur, sim);
          for (var i = 0; i < sim.events.length; i++) {
            var ev = sim.events[i];
            if (window.VS_UI) VS_UI.event(ev);
            if (window.VS_Audio) VS_Audio.event(ev);
            if (W && W.cheer) {
              if (ev.type === 'pickup' || ev.type === 'letterNext') W.cheer(0.5);
              else if (ev.type === 'vans' || (ev.type === 'combo' && (ev.points || 0) >= 300) || (ev.type === 'trick' && (ev.points || 0) >= 250)) W.cheer(1);
            }
          }
          acc -= STEP;
          if (sim.done) break;
        }
        if (acc >= STEP) acc = 0; // se atrasó demasiado: no acumular pasos
        var rs = sim.done ? makeView(1) : makeView(acc / STEP);
        if (rider && rider.update) rider.update(rs, dt);
        if (cam && cam.update) cam.update(rs, dt);
        if (W && W.setMission && sim.mission) W.setMission(sim.mission);
        if (W && W.update) W.update(dt, rs);
        if (window.VS_Audio) VS_Audio.update(sim, dt, camHeading());
        if (window.VS_UI) VS_UI.hud(sim, { nextTier: nextTierFor(sim.score) });
        if (sim.done) finishRun();
      }
    } else if (mode === 'ended' && sim) {
      if (rider && rider.update) rider.update(sim, dt);
      if (cam && cam.update) cam.update(sim, dt);
      if (W && W.update) W.update(dt, sim);
    } else if (mode === 'menu') {
      showT += dt;
      if (W && W.update) W.update(dt, null);
      if (W && W.showcase) W.showcase(showT);
    }
    if (W && W.render) W.render();
  }

  /* ---------- arranque ---------- */
  function boot() {
    var canvas = document.getElementById('scene');
    var info = null;
    try { info = window.VS_World && VS_World.init ? VS_World.init(canvas) : null; } catch (e) { console.error('VS_World.init', e); }
    worldOK = !!(info && info.available);

    if (window.VS_UI) {
      VS_UI.init({
        onPlay: function (sel) { startPlay(sel); },
        onPause: function () { pause(); },
        onResume: function () { resume(); },
        onQuit: function () { toMenu(); },
        onRetry: function () { startPlay(lastSel); }
      });
    }

    if (!worldOK) {
      showFatal(i18nMsg('error.webgl', 'Tu navegador no puede mostrar el juego en 3D. Probá con otro navegador o actualizalo.',
        'Your browser cannot show the 3D game. Try another browser or update it.'));
      return;
    }

    level = getLevel(DEFAULT_LEVEL);
    if (level) { try { VS_World.load(level); } catch (e) { console.error('VS_World.load', e); } }
    mode = 'menu';
    if (window.VS_Audio) VS_Audio.menu();
    if (window.VS_UI) VS_UI.screen('lang');
    requestAnimationFrame(frame);
  }

  window.VS_Main = { get sim() { return sim; }, get mode() { return mode; }, get paused() { return paused; } };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
