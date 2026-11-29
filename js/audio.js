/* audio.js — VS_Audio: todo el sonido de Vans Spot, sintetizado con Web Audio (sin archivos externos).
   API: init() · menu() · play(level) · pause(on) · update(simState, dt, cameraHeading) · event(ev)
        setMuted(b) · toggle() · muted · setVolume(bus, v) · ui(name)
   Buses: music, sfx, amb (ambience), crowd -> compresor suave -> master -> limitador -> salida.
   Cómo tocar volúmenes: VS_Audio.setVolume('music', 0.4) o editar DEFAULT_VOL abajo. */
(function () {
  'use strict';

  var AC = window.AudioContext || window.webkitAudioContext;
  var LS_KEY = 'vans_spot_muted';
  var MAX_VOICES = 24, MAX_PRIO = 36, MAX_MUSIC = 40;
  var PI = Math.PI;

  /* ===== VOLÚMENES (tocar acá) ===== */
  var DEFAULT_VOL = { master: 0.85, music: 0.5, sfx: 0.9, amb: 0.55, crowd: 0.6 };
  var vol = { master: DEFAULT_VOL.master, music: DEFAULT_VOL.music, sfx: DEFAULT_VOL.sfx, amb: DEFAULT_VOL.amb, crowd: DEFAULT_VOL.crowd };
  var BUS_ALIAS = { ambience: 'amb', ambient: 'amb' };

  var ctx = null, A = {}, L = {}, built = false, failed = false, gestured = false;
  var muted = false, paused = false, mode = null, want = null;
  var voices = 0, mvoices = 0;
  var areas = null;
  try { muted = localStorage.getItem(LS_KEY) === '1'; } catch (e) { /* nada */ }

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function mtof(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  function now() { return ctx.currentTime; }

  /* =====================================================================
     Grafo maestro
     ===================================================================== */
  function build() {
    ctx = new AC({ latencyHint: 'interactive' });
    var sr = ctx.sampleRate;

    A.limiter = ctx.createDynamicsCompressor();
    A.limiter.threshold.value = -4; A.limiter.knee.value = 0; A.limiter.ratio.value = 20;
    A.limiter.attack.value = 0.002; A.limiter.release.value = 0.12;
    A.master = ctx.createGain(); A.master.gain.value = muted ? 0 : vol.master;
    A.busComp = ctx.createDynamicsCompressor();
    A.busComp.threshold.value = -20; A.busComp.knee.value = 18; A.busComp.ratio.value = 2.5;
    A.busComp.attack.value = 0.02; A.busComp.release.value = 0.25;
    A.busComp.connect(A.master); A.master.connect(A.limiter); A.limiter.connect(ctx.destination);

    ['music', 'sfx', 'amb', 'crowd'].forEach(function (k) {
      A[k] = ctx.createGain(); A[k].gain.value = vol[k]; A[k].connect(A.busComp);
    });

    // reverb de calle / plaza (IR generada, estéreo, corta)
    A.revIn = ctx.createGain();
    var rhp = ctx.createBiquadFilter(); rhp.type = 'highpass'; rhp.frequency.value = 220;
    A.conv = ctx.createConvolver(); A.conv.buffer = makeIR(sr);
    A.revOut = ctx.createGain(); A.revOut.gain.value = 0.55;
    A.revIn.connect(rhp); rhp.connect(A.conv); A.conv.connect(A.revOut); A.revOut.connect(A.busComp);

    // música: tracks -> duck (sidechain por SFX) -> lowpass (pausa) -> bus
    A.duck = ctx.createGain();
    A.musicLP = ctx.createBiquadFilter(); A.musicLP.type = 'lowpass'; A.musicLP.frequency.value = 20000; A.musicLP.Q.value = 0.5;
    A.duck.connect(A.musicLP); A.musicLP.connect(A.music);
    var msend = ctx.createGain(); msend.gain.value = 0.1; A.duck.connect(msend); msend.connect(A.revIn);
    // delay ping-pong (lead / campanitas)
    A.delayIn = ctx.createGain(); A.delayIn.gain.value = 1;
    var dl = ctx.createDelay(1.5), dr = ctx.createDelay(1.5), fl = ctx.createGain(), fr = ctx.createGain();
    fl.gain.value = 0.38; fr.gain.value = 0.38; dl.delayTime.value = 0.4; dr.delayTime.value = 0.4;
    var dlp = ctx.createBiquadFilter(); dlp.type = 'lowpass'; dlp.frequency.value = 3200;
    A.delayIn.connect(dlp); dlp.connect(dl); dl.connect(fl); fl.connect(dr); dr.connect(fr); fr.connect(dl);
    A.dl = dl; A.dr = dr;
    pannedTo(dl, -0.7, A.musicLP, 0.5); pannedTo(dr, 0.7, A.musicLP, 0.5);

    makeBuffers(sr);
    makeGuitarChain();
    makeLoops();
    A.tracks = { menu: makeMenuTrack(), play: makePlayTrack() };

    built = true;
    A.timer = setInterval(housekeeping, 30);
  }

  function pannedTo(node, pan, dest, gain) {
    var g = ctx.createGain(); g.gain.value = gain == null ? 1 : gain;
    node.connect(g);
    if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(dest); }
    else g.connect(dest);
  }

  /* ---------- impulso de reverb ---------- */
  function makeIR(sr) {
    var len = Math.floor(sr * 1.35), ir = ctx.createBuffer(2, len, sr), pre = Math.floor(sr * 0.008);
    var taps = [0.011, 0.019, 0.034, 0.057, 0.083, 0.112, 0.147];
    for (var ch = 0; ch < 2; ch++) {
      var d = ir.getChannelData(ch), lp = 0;
      for (var i = pre; i < len; i++) {
        var t = (i - pre) / sr, env_ = Math.exp(-t * 5.0);
        var k = clamp(0.65 * Math.exp(-t * 2.6) + 0.05, 0.05, 0.7);
        lp += ((Math.random() * 2 - 1) - lp) * k;
        d[i] = lp * env_ * 0.9 * Math.min(1, t / 0.02);
      }
      for (var j = 0; j < taps.length; j++) {
        var idx = Math.floor((taps[j] + (ch ? 0.0037 : 0)) * sr);
        d[idx] += (Math.random() < 0.5 ? -1 : 1) * (0.9 - j * 0.1);
      }
    }
    return ir;
  }

  /* ---------- buffers pre-renderizados ---------- */
  function mkBuf(len) { return ctx.createBuffer(1, len, ctx.sampleRate); }
  function norm(buf, peak) {
    var d = buf.getChannelData(0), m = 0, i;
    for (i = 0; i < d.length; i++) { var a = Math.abs(d[i]); if (a > m) m = a; }
    if (m > 0) { var g = peak / m; for (i = 0; i < d.length; i++) d[i] *= g; }
    return buf;
  }
  function makeBuffers(sr) {
    var i, k, b, d;
    b = mkBuf(sr * 2); d = b.getChannelData(0);
    for (i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    A.noise = b;

    // baldosas: 5 golpes/s (2 s), cada golpe = 2 clacks (ruedas delanteras/traseras)
    b = mkBuf(sr * 2); d = b.getChannelData(0);
    for (var c = 0; c < 10; c++) {
      var p0 = Math.floor((c * 0.2 + rnd(-0.008, 0.008) + 0.01) * sr);
      for (var w = 0; w < 2; w++) {
        var p = p0 + w * Math.floor(sr * 0.021), amp = w ? 0.7 : 1, prev_ = 0;
        for (i = 0; i < sr * 0.03 && p + i < d.length; i++) {
          var t = i / sr, n = Math.random() * 2 - 1, hp = n - prev_; prev_ = n;
          d[p + i] += amp * (hp * Math.exp(-t / 0.004) * 0.5 + Math.sin(2 * PI * 950 * t) * Math.exp(-t / 0.007) * 0.55);
        }
      }
    }
    A.tile = norm(b, 0.9);

    // freewheel: 10 ticks/s (1 s)
    b = mkBuf(sr); d = b.getChannelData(0);
    for (c = 0; c < 10; c++) {
      var q = Math.floor((c * 0.1 + rnd(-0.004, 0.004) + 0.005) * sr), a2 = rnd(0.7, 1), pv = 0;
      for (i = 0; i < sr * 0.012 && q + i < d.length; i++) {
        var tt = i / sr, nn = Math.random() * 2 - 1, h = nn - pv; pv = nn;
        d[q + i] += a2 * (h * Math.exp(-tt / 0.002) * 0.6 + Math.sin(2 * PI * 3100 * tt) * Math.exp(-tt / 0.0016) * 0.5);
      }
    }
    A.tick = norm(b, 0.9);

    // chispas / grit: impulsos dispersos
    b = mkBuf(sr * 2); d = b.getChannelData(0);
    for (i = 0; i < 130; i++) {
      var s0 = Math.floor(Math.random() * (d.length - 200)), am = Math.pow(Math.random(), 2.2), pr = 0;
      for (k = 0; k < 60 + Math.random() * 90; k++) { var z = Math.random() * 2 - 1; d[s0 + k] += am * (z - pr) * Math.exp(-k / 25); pr = z; }
    }
    A.sparks = norm(b, 0.9);

    // aplauso (3 s)
    b = mkBuf(sr * 3); d = b.getChannelData(0);
    for (i = 0; i < 900; i++) {
      var s1 = Math.floor(Math.random() * (d.length - 400)), am2 = Math.pow(Math.random(), 1.6), p2 = 0;
      for (k = 0; k < 90; k++) { var z2 = Math.random() * 2 - 1; d[s1 + k] += am2 * (z2 - p2 * 0.6) * Math.exp(-k / 22); p2 = z2; }
    }
    A.clap = norm(b, 0.9);

    // murmullo de gente (4 s, loop perfecto: ciclos enteros)
    b = mkBuf(sr * 4); d = b.getChannelData(0);
    var cyc = [13, 17, 21, 26, 9, 31], ph = [], m;
    for (m = 0; m < cyc.length; m++) ph.push(Math.random());
    for (i = 0; i < d.length; i++) {
      var e = 0;
      for (m = 0; m < cyc.length; m++) { var sn = 0.5 + 0.5 * Math.sin(2 * PI * (cyc[m] * i / d.length + ph[m])); e += sn * sn; }
      d[i] = (Math.random() * 2 - 1) * (0.25 + e / cyc.length);
    }
    A.babble = norm(b, 0.8);

    // vinilo (4 s)
    b = mkBuf(sr * 4); d = b.getChannelData(0);
    var lpv = 0;
    for (i = 0; i < d.length; i++) { lpv += ((Math.random() * 2 - 1) - lpv) * 0.5; d[i] = lpv * 0.015; }
    for (i = 0; i < 28; i++) {
      var s2 = Math.floor(Math.random() * (d.length - 100)), am3 = rnd(0.1, 0.5);
      for (k = 0; k < 40; k++) d[s2 + k] += am3 * (Math.random() * 2 - 1) * Math.exp(-k / 8);
    }
    A.vinyl = b;
  }

  /* =====================================================================
     Primitivas de disparo (voces con tope de polifonía)
     ===================================================================== */
  function can(prio) { return voices < (prio ? MAX_PRIO : MAX_VOICES); }
  function track(node) { voices++; node.onended = function () { voices--; }; }
  function route(node, bus, pan, send) {
    var tail = node;
    if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); node.connect(p); tail = p; node._pan = p; }
    tail.connect(bus || A.sfx);
    if (send > 0) { var s = ctx.createGain(); s.gain.value = send; tail.connect(s); s.connect(A.revIn); }
  }
  function env(g, t, peak, a, d) {
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.exponentialRampToValueAtTime(0.0001, t + a + d);
  }
  // ruido filtrado con envolvente
  function N(t, o) {
    if (!can(o.prio)) return null;
    var s = ctx.createBufferSource(); s.buffer = o.buf || A.noise;
    var a = o.a || 0.002, dur = a + o.d + 0.04;
    var off = o.buf ? 0 : Math.random() * Math.max(0, A.noise.duration - dur - 0.05);
    var f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.setValueAtTime(o.f, t); f.Q.value = o.q || 1;
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sw || o.d));
    var e = ctx.createGain(); env(e.gain, t, o.g, a, o.d);
    s.connect(f); f.connect(e); route(e, o.bus, o.pan, o.send);
    s.start(t, off); s.stop(t + dur); track(s);
    return e;
  }
  // oscilador con envolvente
  function O(t, o) {
    if (!can(o.prio)) return null;
    var s = ctx.createOscillator(); s.type = o.type || 'sine';
    s.frequency.setValueAtTime(o.f, t);
    if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.d));
    if (o.detune) s.detune.value = o.detune;
    var a = o.a || 0.003, node = s;
    if (o.lp) { var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(o.lp, t); if (o.lp2) lp.frequency.exponentialRampToValueAtTime(o.lp2, t + a + o.d); lp.Q.value = o.lpq || 0.7; s.connect(lp); node = lp; }
    var e = ctx.createGain(); env(e.gain, t, o.g, a, o.d);
    node.connect(e); route(e, o.bus, o.pan, o.send);
    s.start(t); s.stop(t + a + o.d + 0.05); track(s);
    return e;
  }
  function duck(depth, hold) {
    if (!A.duck) return;
    var t = now(), g = A.duck.gain;
    g.cancelScheduledValues(t);
    g.setTargetAtTime(1 - depth, t, 0.012);
    g.setTargetAtTime(1, t + hold, 0.18);
  }

  /* =====================================================================
     Efectos de sonido
     ===================================================================== */
  function popSkate(st) {
    var t = now() + 0.004;
    N(t, { f: 2800, q: 1.2, g: 0.5 * st + 0.15, d: 0.035, send: 0.08 });
    N(t, { f: 900, q: 0.8, g: 0.28 * st + 0.08, d: 0.06 });
    O(t, { f: 190, f2: 85, g: 0.4 * st + 0.12, d: 0.1 });
    O(t, { type: 'triangle', f: 130, f2: 62, g: 0.3 * st + 0.08, d: 0.13, a: 0.004 });
    N(t + 0.09, { f: 3400, q: 1, g: 0.14 * st + 0.04, d: 0.02, pan: rnd(-0.1, 0.1) });
  }
  function popBmx(st) {
    var t = now() + 0.004;
    O(t, { f: 105, f2: 55, g: 0.3 * st + 0.1, d: 0.13 });
    N(t, { type: 'lowpass', f: 800, g: 0.28 * st + 0.08, d: 0.1 });
    N(t + 0.02, { f: 4200, q: 3, g: 0.14, d: 0.015, pan: 0.15 });
    N(t + 0.05, { f: 3300, q: 4, g: 0.09, d: 0.012, pan: -0.15 });
  }
  function whoosh(kind, vehicle) {
    if (!can(false)) return;
    var t = now() + 0.003;
    var bike = vehicle === 'bmx' || /whip|barspin|xup|superman|nohander/.test(kind || '');
    var dir = Math.random() < 0.5 ? -1 : 1;
    var f0 = bike ? 380 : 650, f1 = bike ? 1500 : 2400, dur = bike ? 0.34 : 0.28;
    var s = ctx.createBufferSource(); s.buffer = A.noise;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.3;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.45); f.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + dur);
    var e = ctx.createGain(); env(e.gain, t, 0.33, dur * 0.4, dur * 0.65);
    s.connect(f); f.connect(e); route(e, A.sfx, 0.01, 0.12);
    if (e._pan) { e._pan.pan.setValueAtTime(-0.55 * dir, t); e._pan.pan.linearRampToValueAtTime(0.55 * dir, t + dur); }
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.06); track(s);
    if (bike) O(t, { type: 'triangle', f: 1300, f2: 800, g: 0.05, d: 0.2, pan: 0.2 });
  }
  function swish(strength) {
    if (!can(false)) return;
    var t = now() + 0.003, dir = Math.random() < 0.5 ? -1 : 1;
    var s = ctx.createBufferSource(); s.buffer = A.noise;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.9;
    f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(1800, t + 0.12); f.frequency.exponentialRampToValueAtTime(800, t + 0.26);
    var e = ctx.createGain(); env(e.gain, t, 0.12 * strength, 0.09, 0.17);
    s.connect(f); f.connect(e); route(e, A.sfx, 0.01, 0.1);
    if (e._pan) { e._pan.pan.setValueAtTime(-0.4 * dir, t); e._pan.pan.linearRampToValueAtTime(0.4 * dir, t + 0.26); }
    s.start(t, Math.random() * 1.5); s.stop(t + 0.32); track(s);
  }
  function landing(st, ok, surf, vehicle) {
    var t = now() + 0.004, grass = surf === 'grass', k = clamp(st, 0, 1);
    var cl = grass ? 0.25 : 1;
    O(t, { f: 115 - k * 25, f2: 38, g: 0.28 + 0.5 * k, d: 0.16 + 0.12 * k, prio: true });
    N(t, { type: 'lowpass', f: grass ? 260 : 420, g: 0.3 + 0.4 * k, d: 0.12 + 0.1 * k, prio: true, send: 0.1 + 0.2 * k });
    if (vehicle === 'bmx') {
      N(t, { type: 'lowpass', f: 1400, g: 0.2 + 0.2 * k, d: 0.1 });
      N(t + 0.01, { f: 3800, q: 3, g: 0.12 * cl, d: 0.04, pan: 0.2 });
      O(t, { type: 'triangle', f: 520, f2: 300, g: 0.07 * cl, d: 0.12 });
    } else {
      N(t, { f: 2200, q: 1.5, g: (0.22 + 0.2 * k) * cl, d: 0.035, pan: -0.14, prio: true });
      N(t + 0.022, { f: 2000, q: 1.5, g: (0.18 + 0.18 * k) * cl, d: 0.035, pan: 0.14 });
      O(t, { type: 'triangle', f: 330, f2: 190, g: 0.16 * cl, d: 0.07 });
    }
    if (k > 0.55) N(t + 0.02, { type: 'lowpass', f: 180, g: 0.3 * k, d: 0.45, send: 0.2 });
    if (!ok) {
      N(t + 0.02, { f: 1200, q: 0.8, f2: 500, g: 0.25, d: 0.26 });
      N(t + 0.07, { f: 1800, q: 1.5, g: 0.16, d: 0.03, pan: -0.3 });
      N(t + 0.13, { f: 1500, q: 1.5, g: 0.12, d: 0.03, pan: 0.3 });
      O(t, { type: 'sawtooth', f: 70, f2: 50, g: 0.14, d: 0.18, lp: 400 });
    }
    duck(0.1 + 0.15 * k, 0.1);
  }
  function grindClank(kind, vehicle) {
    var t = now() + 0.004;
    if (kind === 'ledge') {
      N(t, { type: 'lowpass', f: 700, g: 0.35, d: 0.12, prio: true });
      N(t, { f: 1500, q: 1.2, g: 0.22, d: 0.05 });
      O(t, { f: 140, f2: 70, g: 0.3, d: 0.1 });
    } else {
      var base = vehicle === 'bmx' ? 1500 : 2050;
      O(t, { f: base, g: 0.14, d: 0.18, send: 0.2, prio: true });
      O(t, { f: base * 1.51, g: 0.1, d: 0.12, pan: 0.15 });
      O(t, { f: base * 2.32, g: 0.06, d: 0.08, pan: -0.15 });
      N(t, { f: 5200, q: 2, g: 0.22, d: 0.04 });
      O(t, { f: 120, f2: 60, g: 0.25, d: 0.1 });
    }
  }
  function mTick(up) {
    var t = now() + 0.003;
    N(t, { f: up ? 3600 : 2600, q: 3, g: 0.12, d: 0.015, pan: 0.1 });
    O(t, { type: 'triangle', f: up ? 900 : 700, f2: 500, g: 0.08, d: 0.04 });
  }
  function bail() {
    var t = now() + 0.004;
    O(t, { f: 82, f2: 32, g: 0.6, d: 0.28, prio: true });
    N(t, { type: 'lowpass', f: 260, g: 0.5, d: 0.22, prio: true, send: 0.2 });
    N(t + 0.06, { f: 600, q: 0.7, g: 0.32, d: 0.12 });
    O(t + 0.02, { type: 'sawtooth', f: 150, f2: 105, g: 0.12, d: 0.26, lp: 900, lpq: 3, prio: true, send: 0.12 }); // quejido breve
    var gap = 0.1, tt = t + 0.08;                                                                                    // tabla rebotando
    for (var i = 0; i < 7; i++) {
      var f0 = rnd(240, 440), pan = rnd(-0.55, 0.55), gg = 0.26 * Math.pow(0.82, i);
      O(tt, { type: 'triangle', f: f0, f2: f0 * 0.5, g: gg, d: 0.07, pan: pan, send: 0.18 });
      N(tt, { f: rnd(1500, 2600), q: 1.4, g: gg * 0.9, d: 0.02, pan: pan });
      tt += gap; gap *= 0.8;
    }
    duck(0.3, 0.35);
  }

  /* campanitas / chimes */
  var CHECK_STEPS = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];
  var lastCheckT = 0, checkStreak = 0, checkSide = 1;
  function bell(t, midi, g, pan, d, send) {
    var f = mtof(midi), sd = send == null ? 0.25 : send;
    O(t, { f: f, g: g, d: d, a: 0.002, pan: pan, send: sd });
    O(t, { f: f * 2.01, g: g * 0.35, d: d * 0.5, a: 0.002, pan: pan, send: sd });
    O(t, { type: 'triangle', f: f * 3, g: g * 0.12, d: d * 0.25, a: 0.001, pan: pan });
  }
  function checker() {
    var tn = performance.now();
    if (tn - lastCheckT < 1600) checkStreak++; else checkStreak = 0;
    lastCheckT = tn; checkSide = -checkSide;
    var i = Math.min(checkStreak, CHECK_STEPS.length - 1), midi = 76 + CHECK_STEPS[i];
    var t = now() + 0.003, pan = 0.35 * checkSide;
    bell(t, midi, 0.2, pan, 0.55);
    bell(t + 0.013, midi, 0.1, -pan, 0.45);        // Haas: ancho estéreo
    if (checkStreak >= 6) bell(t + 0.05, midi + 12, 0.07, 0, 0.4);
    duck(0.07, 0.1);
  }
  function checkerBonus() {
    var t = now() + 0.005, ch = [76, 80, 83, 88];
    for (var i = 0; i < ch.length; i++) bell(t + i * 0.05, ch[i], 0.18, -0.45 + i * 0.3, 0.9, 0.3);
    N(t, { type: 'highpass', f: 6000, g: 0.12, d: 0.35, prio: true });
    duck(0.2, 0.4);
  }
  var LETTER_ROOT = { V: 60, A: 62, N: 64, S: 67 };
  function pluckSaw(t, midi, g, pan, d, send) {
    var f = mtof(midi);
    O(t, { type: 'sawtooth', f: f, g: g, d: d, a: 0.004, lp: 4200, lp2: 600, pan: pan, send: send, detune: -7, prio: true });
    O(t, { type: 'sawtooth', f: f, g: g * 0.8, d: d, a: 0.004, lp: 4200, lp2: 600, pan: -pan, send: send, detune: 7 });
  }
  function letter(ch) {
    var idx = { V: 0, A: 1, N: 2, S: 3 }[ch]; if (idx == null) idx = 0;
    var r = LETTER_ROOT[ch] || 60, t = now() + 0.004, tri = [0, 4, 7, 12];
    for (var i = 0; i < tri.length; i++) pluckSaw(t + i * 0.025, r + 12 + tri[i], 0.1, -0.4 + i * 0.27, 0.55, 0.25);
    bell(t + 0.04, r + 24, 0.18, 0, 0.9, 0.35);
    bell(t + 0.04, r + 31, 0.1, 0.25, 0.8, 0.3);
    N(t, { f: 6000 + idx * 800, f2: 10000, q: 1.5, g: 0.1, d: 0.3, sw: 0.25, prio: true });
    O(t, { f: mtof(r - 12), f2: mtof(r - 12) * 0.98, g: 0.3, d: 0.3 });
    duck(0.25, 0.5);
  }
  function letterNext() {
    var t = now() + 0.18;
    bell(t, 91, 0.07, 0.3, 0.25, 0.2);
    bell(t + 0.07, 95, 0.05, -0.3, 0.25, 0.2);
  }
  function comboCash(points, mult) {
    var t = now() + 0.004, k = clamp((points || 100) / 600, 0, 1), g = 0.14 + 0.16 * k;
    bell(t, 88, g, -0.1, 0.35, 0.18);
    bell(t + 0.075, 93, g * 1.1, 0.1, 0.6, 0.25);
    N(t + 0.07, { f: 7500, q: 1.2, g: 0.08 + 0.08 * k, d: 0.16 });
    if (mult >= 3) bell(t + 0.15, 100, g * 0.6, 0, 0.5, 0.3);
    duck(0.12 + 0.12 * k, 0.2);
  }
  function trickBlip(points) {
    var t = now() + 0.004, f = 660 * (1 + clamp((points || 0) / 700, 0, 1) * 0.8);
    O(t, { type: 'triangle', f: f, f2: f * 1.5, g: 0.08, d: 0.09, pan: rnd(-0.2, 0.2), send: 0.12 });
  }
  function timeBonus(sec) {
    var n = clamp(Math.round(sec || 1), 1, 4), t = now() + 0.004;
    for (var i = 0; i < n; i++) {
      var f = 1100 + i * 140;
      O(t + i * 0.075, { type: 'triangle', f: f, f2: f * 0.8, g: 0.13, d: 0.05, pan: 0.1 });
      N(t + i * 0.075, { f: 4200, q: 3, g: 0.07, d: 0.012 });
    }
  }
  function brass(t, midi, d, g, pan) {
    var f = mtof(midi);
    O(t, { type: 'sawtooth', f: f, g: g, d: d, a: 0.025, lp: 700, lp2: 3000, pan: pan, send: 0.28, detune: -9, prio: true });
    O(t, { type: 'sawtooth', f: f, g: g, d: d, a: 0.025, lp: 700, lp2: 3000, pan: -pan, send: 0.28, detune: 9, prio: true });
    O(t, { type: 'square', f: f / 2, g: g * 0.35, d: d, a: 0.03, lp: 500, pan: 0 });
  }
  function fanfare() {
    var t = now() + 0.01;
    var hits = [
      [0, [60, 64, 67, 72], 0.2], [0.2, [60, 64, 67, 72], 0.2], [0.4, [65, 69, 72, 77], 0.2],
      [0.6, [67, 71, 74, 79], 0.2], [0.82, [72, 76, 79, 84, 60], 1.4]
    ];
    for (var h = 0; h < hits.length; h++) {
      var ns = hits[h][1];
      for (var i = 0; i < ns.length; i++) brass(t + hits[h][0], ns[i], hits[h][2], 0.085, (i - (ns.length - 1) / 2) * 0.28);
      O(t + hits[h][0], { f: 110, f2: 65, g: 0.35, d: 0.28, prio: true });
    }
    N(t + 0.82, { type: 'highpass', f: 5000, g: 0.3, d: 1.9, a: 0.01, prio: true, send: 0.3 });
    for (var b = 0; b < 4; b++) bell(t + 0.82 + b * 0.06, 84 + [0, 4, 7, 12][b], 0.1, -0.5 + b * 0.33, 1.2, 0.4);
    duck(0.45, 1.6);
  }
  function uiSound(name) {
    if (!built || muted || !ctx) return;
    var t = now() + 0.003;
    if (name === 'confirm') { O(t, { type: 'triangle', f: 660, g: 0.1, d: 0.1 }); O(t + 0.07, { type: 'triangle', f: 990, g: 0.1, d: 0.16, send: 0.15 }); }
    else if (name === 'back') O(t, { type: 'triangle', f: 600, f2: 380, g: 0.1, d: 0.1 });
    else O(t, { type: 'triangle', f: 880, f2: 760, g: 0.08, d: 0.05 });
  }

  /* gente */
  function cheer(level) {
    if (!can(false)) return;
    var t = now() + 0.01, big = level >= 1, g = big ? 0.55 : 0.28;
    var sides = [-0.7, 0.7];
    for (var i = 0; i < 2; i++) {
      var s = ctx.createBufferSource(); s.buffer = A.babble; s.loop = true;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = i ? 1500 : 1100; f.Q.value = 0.7;
      var e = ctx.createGain(); env(e.gain, t, g, 0.35, big ? 1.8 : 1.0);
      s.connect(f); f.connect(e); route(e, A.crowd, sides[i], 0.2);
      s.start(t, Math.random() * 3); s.stop(t + 2.8); track(s);
    }
    if (big) N(t, { buf: A.clap, type: 'bandpass', f: 2200, q: 0.6, g: 0.4, a: 0.2, d: 2.2, bus: A.crowd, pan: 0.3, send: 0.2 });
    var w = big ? 3 : 1;
    for (var j = 0; j < w; j++) whoop(t + 0.05 + j * rnd(0.12, 0.3), rnd(-0.8, 0.8));
  }
  function whoop(t, pan) {
    var f = rnd(300, 520);
    O(t, { type: 'sawtooth', f: f, f2: f * 1.6, glide: 0.25, g: 0.09, a: 0.05, d: 0.4, lp: 1800, lpq: 2, bus: A.crowd, pan: pan, send: 0.25 });
  }

  /* =====================================================================
     Loops persistentes (rodar, viento, grind, ambiente, gente)
     ===================================================================== */
  function loopSrc(buf, off) {
    var s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(0, off || 0); return s;
  }
  function bq(type, f, q) { var n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q || 1; return n; }
  function gain0(bus, pan) {
    var g = ctx.createGain(); g.gain.value = 0;
    if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(bus); } else g.connect(bus);
    return g;
  }
  function makeLoops() {
    var n0 = loopSrc(A.noise, 0.3);
    // rodar skate
    L.hiss = bq('bandpass', 1500, 0.8); L.hissG = gain0(A.sfx); n0.connect(L.hiss); L.hiss.connect(L.hissG);
    L.rumble = bq('lowpass', 140, 0.7); L.rumbleG = gain0(A.sfx); n0.connect(L.rumble); L.rumble.connect(L.rumbleG);
    L.tileSrc = loopSrc(A.tile, 0); L.tileHP = bq('highpass', 500, 0.7); L.tileG = gain0(A.sfx); L.tileSrc.connect(L.tileHP); L.tileHP.connect(L.tileG);
    // BMX
    L.hum = bq('bandpass', 420, 1.1); L.humG = gain0(A.sfx); n0.connect(L.hum); L.hum.connect(L.humG);
    L.tickSrc = loopSrc(A.tick, 0); L.tickHP = bq('highpass', 1400, 0.7); L.tickG = gain0(A.sfx, 0.1); L.tickSrc.connect(L.tickHP); L.tickHP.connect(L.tickG);
    // viento
    L.windF = bq('bandpass', 500, 0.6); L.windG = gain0(A.sfx); n0.connect(L.windF); L.windF.connect(L.windG);
    // grind: metal (dos resonancias) + chispas + grit de concreto
    L.m1 = bq('bandpass', 2200, 14); L.m2 = bq('bandpass', 5100, 10); L.metalG = gain0(A.sfx, 0.05);
    n0.connect(L.m1); n0.connect(L.m2); L.m1.connect(L.metalG); L.m2.connect(L.metalG);
    L.mHi = bq('highpass', 3500, 0.7); L.sparkG = gain0(A.sfx, -0.05);
    L.sparkSrc = loopSrc(A.sparks, 0.2); L.sparkSrc.connect(L.mHi); L.mHi.connect(L.sparkG);
    L.gritLP = bq('lowpass', 1300, 0.9); L.gritHP = bq('highpass', 160, 0.7); L.gritG = gain0(A.sfx);
    n0.connect(L.gritLP); L.gritLP.connect(L.gritHP); L.gritHP.connect(L.gritG);
    var sp2 = loopSrc(A.sparks, 0.9); sp2.playbackRate.value = 0.55; L.gritCr = bq('lowpass', 2400, 0.7); L.gritCrG = gain0(A.sfx);
    sp2.connect(L.gritCr); L.gritCr.connect(L.gritCrG);
    // manual: zumbido suave
    L.manF = bq('bandpass', 900, 1.5); L.manG = gain0(A.sfx); n0.connect(L.manF); L.manF.connect(L.manG);

    // ambiente: tráfico a los lados + zumbido de ciudad
    var tL = loopSrc(A.noise, 0.7), tR = loopSrc(A.noise, 1.4);
    L.trL = bq('lowpass', 240, 0.7); L.trR = bq('lowpass', 300, 0.7);
    L.trLG = gain0(A.amb, -0.7); L.trRG = gain0(A.amb, 0.7);
    tL.connect(L.trL); L.trL.connect(L.trLG); tR.connect(L.trR); L.trR.connect(L.trRG);
    L.trHL = bq('bandpass', 900, 0.6); L.trHLG = gain0(A.amb, -0.5); tL.connect(L.trHL); L.trHL.connect(L.trHLG);
    L.trHR = bq('bandpass', 1100, 0.6); L.trHRG = gain0(A.amb, 0.5); tR.connect(L.trHR); L.trHR.connect(L.trHRG);
    L.cityLP = bq('lowpass', 110, 0.7); L.cityG = gain0(A.amb); n0.connect(L.cityLP); L.cityLP.connect(L.cityG);
    // LFO lentos sobre el tráfico (oleadas de autos): profundidad < nivel base
    [[L.trLG, 0.07, 0.3], [L.trRG, 0.11, 0.3], [L.trHLG, 0.09, 0.07], [L.trHRG, 0.13, 0.07]].forEach(function (a) {
      var lfo = ctx.createOscillator(); lfo.frequency.value = a[1]; var lg = ctx.createGain(); lg.gain.value = a[2];
      lfo.connect(lg); lg.connect(a[0].gain); lfo.start();
    });
    // gente en los bordes (estéreo): dos pistas de murmullo, izquierda y derecha
    L.crowd = [];
    [[-0.85, 0.2], [0.85, 2.3]].forEach(function (c) {
      var s = loopSrc(A.babble, c[1]);
      var f1 = bq('bandpass', 520, 1.2), f2 = bq('bandpass', 1500, 1.4), g = gain0(A.crowd, c[0]);
      s.connect(f1); s.connect(f2); f1.connect(g); f2.connect(g);
      L.crowd.push(g);
    });
    // vinilo del menú
    L.vinylG = gain0(A.music); var vs = loopSrc(A.vinyl, 0); vs.connect(L.vinylG);
  }
  function setT(param, v, tc) { param.setTargetAtTime(v, now(), tc || 0.06); }
  function silenceLoops(tc) {
    [L.hissG, L.rumbleG, L.tileG, L.humG, L.tickG, L.windG, L.metalG, L.sparkG, L.gritG, L.gritCrG, L.manG, L.crowd[0], L.crowd[1]]
      .forEach(function (g) { setT(g.gain, 0, tc || 0.05); });
  }
  function ambBase() {
    setT(L.trLG.gain, 0.5, 0.4); setT(L.trRG.gain, 0.5, 0.4);
    setT(L.trHLG.gain, 0.11, 0.4); setT(L.trHRG.gain, 0.11, 0.4);
    setT(L.cityG.gain, 0.45, 0.4);
  }

  /* =====================================================================
     Guitarra (Karplus-Strong pre-renderizada)
     ===================================================================== */
  function ks(freq, dur, damp, bright) {
    var sr = ctx.sampleRate, n = Math.max(2, Math.round(sr / freq)), len = Math.floor(sr * dur);
    var out = new Float32Array(len), ring = new Float32Array(n), prev_ = 0, i;
    for (i = 0; i < n; i++) { prev_ = prev_ * (1 - bright) + (Math.random() * 2 - 1) * bright; ring[i] = prev_; }
    var idx = 0;
    for (i = 0; i < len; i++) {
      var a = ring[idx], b = ring[(idx + 1) % n];
      ring[idx] = (a + b) * 0.5 * damp; out[i] = a; idx = (idx + 1) % n;
    }
    return out;
  }
  function chordBuf(root, dur, damp, mute) {
    var sr = ctx.sampleRate, len = Math.floor(sr * dur), b = ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    var notes = [root, root + 7, root + 12], offs = [0, 0.007, 0.014], gs = [1, 0.8, 0.65];
    for (var n = 0; n < notes.length; n++) {
      var w = ks(mtof(notes[n]), dur, damp, mute ? 0.45 : 0.75), o = Math.floor(offs[n] * sr);
      for (var i = 0; i + o < len; i++) d[i + o] += w[i] * gs[n];
    }
    if (mute) for (var j = 0; j < len; j++) d[j] *= Math.exp(-j / sr / 0.07);
    return norm(b, 0.75);
  }
  var GT_ROOTS = [45, 41, 48, 43];
  function makeGuitarChain() {
    var curve = new Float32Array(1024), i;
    for (i = 0; i < 1024; i++) { var x = i / 512 - 1; curve[i] = Math.tanh(x * 3.2) * 0.85; }
    A.gtr = [];
    [-0.6, 0.6].forEach(function (pan) {
      var inp = ctx.createGain(), ws = ctx.createWaveShaper(); ws.curve = curve; ws.oversample = '2x';
      var lp = bq('lowpass', 3600, 0.7), hp = bq('highpass', 90, 0.7);
      inp.connect(hp); hp.connect(ws); ws.connect(lp);
      var tail = lp;
      if (ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; lp.connect(p); tail = p; }
      var out = ctx.createGain(); out.gain.value = 0.55; tail.connect(out);
      A.gtr.push({ inp: inp, out: out });
    });
    A.gtrBufs = { open: [], mute: [] };
    for (var c = 0; c < 4; c++) {
      A.gtrBufs.open.push(chordBuf(GT_ROOTS[c], 1.3, 0.9965, false));
      A.gtrBufs.mute.push(chordBuf(GT_ROOTS[c], 0.22, 0.978, true));
    }
  }

  /* =====================================================================
     Instrumentos de la música
     ===================================================================== */
  function mroute(node, d, pan, send) {
    var tail = node;
    if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); tail = p; }
    tail.connect(d);
    if (send > 0) { var s = ctx.createGain(); s.gain.value = send; tail.connect(s); s.connect(A.delayIn); }
  }
  function mOsc(d, t, o) {
    if (mvoices > MAX_MUSIC) return;
    var s = ctx.createOscillator(); s.type = o.type || 'sine';
    s.frequency.setValueAtTime(o.f, t);
    if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + (o.glide || o.d));
    if (o.detune) s.detune.value = o.detune;
    var node = s, a = o.a || 0.004;
    if (o.lp) { var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(o.lp, t); if (o.lp2) lp.frequency.exponentialRampToValueAtTime(o.lp2, t + o.d); lp.Q.value = o.lpq || 0.7; s.connect(lp); node = lp; }
    var e = ctx.createGain(); env(e.gain, t, o.g, a, o.d);
    node.connect(e); mroute(e, d, o.pan, o.dsend);
    if (o.vib) { var lfo = ctx.createOscillator(); lfo.frequency.value = 5.5; var lg = ctx.createGain(); lg.gain.value = o.vib; lfo.connect(lg); lg.connect(s.detune); lfo.start(t); lfo.stop(t + a + o.d + 0.05); }
    s.start(t); s.stop(t + a + o.d + 0.05);
    mvoices++; s.onended = function () { mvoices--; };
  }
  function mNoise(d, t, o) {
    if (mvoices > MAX_MUSIC) return;
    var s = ctx.createBufferSource(); s.buffer = A.noise;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.value = o.f; f.Q.value = o.q || 1;
    var a = o.a || 0.002, e = ctx.createGain(); env(e.gain, t, o.g, a, o.d);
    s.connect(f); f.connect(e); mroute(e, d, o.pan, o.dsend);
    var dur = a + o.d + 0.05;
    s.start(t, Math.random() * (A.noise.duration - dur - 0.05)); s.stop(t + dur);
    mvoices++; s.onended = function () { mvoices--; };
  }
  function kick(d, t, v) {
    mOsc(d, t, { f: 135, f2: 46, glide: 0.09, g: 0.85 * v, d: 0.3, a: 0.002 });
    mNoise(d, t, { f: 3800, q: 1, g: 0.25 * v, d: 0.012 });
  }
  function snare(d, t, v, soft) {
    mNoise(d, t, { f: soft ? 1500 : 1900, q: 0.7, g: 0.5 * v, d: soft ? 0.13 : 0.17, pan: 0.05 });
    mOsc(d, t, { type: 'triangle', f: 210, f2: 150, g: 0.36 * v, d: 0.1 });
    mNoise(d, t, { type: 'highpass', f: 6500, g: 0.14 * v, d: 0.1 });
  }
  function hat(d, t, v, open, pan) {
    mNoise(d, t, { type: 'highpass', f: 7200, q: 0.8, g: 0.16 * v, d: open ? 0.22 : 0.035, pan: pan });
  }
  function crash(d, t, v) {
    mNoise(d, t, { type: 'highpass', f: 4500, g: 0.28 * v, d: 1.5, pan: -0.2, a: 0.004 });
  }
  function bassNote(d, t, midi, len, v, punk) {
    var f = mtof(midi);
    if (punk) {
      mOsc(d, t, { type: 'sawtooth', f: f, g: 0.3 * v, d: len, lp: 1100, lp2: 380, a: 0.004 });
      mOsc(d, t, { f: f, g: 0.4 * v, d: len, a: 0.004 });
    } else {
      mOsc(d, t, { type: 'triangle', f: f, g: 0.42 * v, d: len, lp: 600, a: 0.008 });
      mOsc(d, t, { f: f, g: 0.2 * v, d: len, a: 0.008 });
    }
  }
  function guitar(t, ci, kind, v) {
    var buf = A.gtrBufs[kind][ci];
    for (var s = 0; s < 2; s++) {
      if (mvoices > MAX_MUSIC) return;
      var src = ctx.createBufferSource(); src.buffer = buf;
      src.playbackRate.value = s ? 0.9985 : 1.0012;
      var g = ctx.createGain(); g.gain.value = v * (s ? 0.85 : 1);
      src.connect(g); g.connect(A.gtr[s].inp);
      var st = t + (s ? 0.011 : 0);
      src.start(st); src.stop(st + buf.duration + 0.02);
      mvoices++; src.onended = function () { mvoices--; };
    }
  }
  function keys(d, t, notes, len, v, roll, pan) {
    for (var i = 0; i < notes.length; i++) {
      var f = mtof(notes[i]), tt = t + i * roll, p = pan + (i - (notes.length - 1) / 2) * 0.12;
      mOsc(d, tt, { f: f, g: 0.13 * v, d: len, a: 0.006, lp: 2600, pan: p, detune: -4 });
      mOsc(d, tt, { f: f, g: 0.1 * v, d: len, a: 0.006, lp: 2600, pan: -p, detune: 4 });
      mOsc(d, tt, { f: f * 2, g: 0.05 * v, d: len * 0.25, a: 0.002, pan: p });
    }
  }
  function lead(d, t, midi, len, v) {
    var f = mtof(midi);
    mOsc(d, t, { type: 'square', f: f, g: 0.07 * v, d: len, a: 0.01, lp: 3200, lp2: 1200, pan: 0.2, vib: 8, dsend: 0.32 });
    mOsc(d, t, { type: 'triangle', f: f, g: 0.12 * v, d: len, a: 0.01, pan: 0.2, vib: 8, dsend: 0.32 });
  }
  function mbell(d, t, midi, v, pan) {
    var f = mtof(midi);
    mOsc(d, t, { f: f, g: 0.1 * v, d: 1.4, a: 0.003, pan: pan, dsend: 0.5 });
    mOsc(d, t, { type: 'triangle', f: f * 2, g: 0.04 * v, d: 0.5, a: 0.002, pan: pan });
  }

  /* ---------- tracks ---------- */
  var KA = [[0, 10], [0, 7, 10], [0, 10], [0, 6, 10, 14]];
  var KB = [0, 6, 8, 14], KB2 = [0, 2, 6, 8, 10, 14];
  var P_BASS = [33, 29, 36, 31];
  var P_KEYS = [[57, 60, 64, 67], [53, 57, 60, 64], [60, 64, 67, 71], [55, 59, 62, 69]];
  var LEAD1 = [
    [[2, 76, 2], [4, 79, 2], [6, 76, 2], [8, 72, 4], [12, 74, 2]],
    [[0, 72, 3], [4, 77, 2], [6, 76, 2], [8, 72, 4], [13, 69, 2]],
    [[2, 76, 2], [4, 79, 3], [8, 84, 2], [10, 79, 2], [12, 76, 4]],
    [[0, 74, 2], [2, 79, 2], [4, 83, 2], [6, 79, 2], [8, 74, 4], [14, 72, 2]]
  ];
  var LEAD2 = [
    [[0, 81, 2], [3, 79, 2], [6, 76, 2], [8, 79, 3], [12, 76, 2], [14, 72, 2]],
    [[0, 77, 3], [4, 81, 2], [6, 84, 2], [8, 81, 4], [14, 77, 2]],
    [[0, 79, 2], [2, 84, 3], [6, 79, 2], [8, 76, 2], [10, 79, 2], [12, 84, 4]],
    [[0, 83, 2], [3, 79, 2], [6, 74, 2], [8, 79, 2], [10, 83, 2], [12, 86, 4]]
  ];

  function makePlayTrack() {
    var tr = { name: 'play', bpm: 120, active: false, next: 0, step: 0, stopAt: 0, g: ctx.createGain() };
    tr.g.gain.value = 0; tr.g.connect(A.duck);
    A.gtr.forEach(function (c) { c.out.connect(tr.g); });
    tr.fn = function (step, t, sd) {
      var d = tr.g, bar = Math.floor(step / 16) % 16, s = step % 16, ci = bar % 4;
      var loop = Math.floor(step / 256);
      var sec = bar < 4 ? 0 : bar < 8 ? 1 : bar < 12 ? 2 : 3;
      var punk = sec >= 2, tt = t + (s % 2 === 1 ? sd * 0.28 : 0), i;
      var kl = punk ? (sec === 2 ? KB : KB2) : KA[ci];
      if (kl.indexOf(s) >= 0) kick(d, t, punk ? 0.95 : 0.8);
      if (bar === 15 && s >= 8) { if ([8, 10, 12, 13, 14, 15].indexOf(s) >= 0) snare(d, t, 0.5 + (s - 8) * 0.07, false); }
      else if (s === 4 || s === 12) snare(d, t, punk ? 0.9 : 0.62, !punk);
      else if (punk && s === 15 && bar % 2 === 1) snare(d, t, 0.25, false);
      else if (!punk && sec === 1 && s === 7 && bar % 2 === 0) snare(d, tt, 0.18, true);
      if (s % 2 === 0) hat(d, t, (s % 4 === 0 ? 0.65 : 0.4) * (punk ? 1.1 : 1), punk ? (s === 14) : (s === 14 && bar % 2 === 1), (s % 4 === 0 ? -0.25 : 0.25));
      else if (sec === 1 || sec === 3) hat(d, tt, 0.18, false, 0.3);
      if (s === 0 && (bar === 0 || bar === 8)) crash(d, t, bar === 8 ? 0.8 : 0.55);
      // bajo
      var br = P_BASS[ci];
      if (!punk) {
        var bp = [[0, 0, 5], [6, 0, 2], [8, 7, 3], [11, 12, 2]];
        for (i = 0; i < bp.length; i++) if (bp[i][0] === s) bassNote(d, t, br + bp[i][1], bp[i][2] * sd, 0.8, false);
      } else if (s % 2 === 0) {
        bassNote(d, t, br + (s % 8 === 6 ? 12 : 0), sd * 1.7, 0.85, true);
      }
      // teclas (calma) / guitarra y lead (punk)
      if (!punk) {
        if (s === 0) keys(d, t, P_KEYS[ci], sd * 9, 1, 0.018, -0.1);
        if (s === 10) keys(d, tt, P_KEYS[ci].slice(1), sd * 3, 0.6, 0.012, 0.15);
        if (sec === 1 && (s === 0 || s === 6 || s === 10)) guitar(t, ci, 'mute', 0.5);
      } else {
        if (s === 0) guitar(t, ci, 'open', 0.9);
        else if (s === 8 && sec === 3) guitar(t, ci, 'open', 0.75);
        else if (s % 2 === 0) guitar(t, ci, 'mute', 0.7);
        if (sec === 3 && s === 0) keys(d, t, P_KEYS[ci], sd * 8, 0.5, 0.01, 0);
        var ph = (sec === 2 ? (loop % 2 ? LEAD2 : LEAD1) : (loop % 2 ? LEAD1 : LEAD2))[ci];
        for (var j = 0; j < ph.length; j++) if (ph[j][0] === s) lead(d, tt, ph[j][1], ph[j][2] * sd * 0.95, 0.9);
      }
    };
    return tr;
  }

  var M_CH = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59], [53, 57, 60, 64], [55, 59, 64, 67], [52, 55, 59, 62], [57, 60, 64, 71]];
  var M_BASS = [41, 40, 38, 36, 41, 43, 40, 45];
  var M_SCALE = [72, 74, 76, 79, 81, 84, 86];
  function makeMenuTrack() {
    var tr = { name: 'menu', bpm: 76, active: false, next: 0, step: 0, stopAt: 0, g: ctx.createGain() };
    tr.g.gain.value = 0; tr.g.connect(A.duck);
    tr.fn = function (step, t, sd) {
      var d = tr.g, bar = Math.floor(step / 16) % 8, s = step % 16;
      var tt = t + (s % 4 === 2 ? sd * 0.2 : 0);
      if (s === 0 || s === 10 || (s === 7 && bar % 2 === 1)) kick(d, t, 0.55);
      if (s === 4 || s === 12) snare(d, t, 0.38, true);
      if (s % 2 === 0) hat(d, tt, s % 4 === 0 ? 0.35 : 0.22, false, s % 4 === 0 ? -0.3 : 0.3);
      var ch = M_CH[bar];
      if (s === 0) keys(d, t, ch, sd * 14, 1, 0.035, 0);
      if (s === 6 || s === 11) keys(d, tt, [ch[1], ch[2], ch[3]], sd * 3, 0.5, 0.02, s === 6 ? -0.2 : 0.2);
      if (s === 0) bassNote(d, t, M_BASS[bar], sd * 6, 0.85, false);
      if (s === 10) bassNote(d, t, M_BASS[bar], sd * 4, 0.7, false);
      if ((s === 2 || s === 7 || s === 13) && Math.random() < 0.55) mbell(d, tt, M_SCALE[Math.floor(Math.random() * M_SCALE.length)], 0.8, rnd(-0.5, 0.5));
    };
    return tr;
  }

  /* ---------- transporte de la música ---------- */
  var LOOKAHEAD = 0.28;
  function startTrack(name) {
    var tr = A.tracks[name], other = A.tracks[name === 'menu' ? 'play' : 'menu'], t = now();
    if (!tr.active) { tr.active = true; tr.step = 0; tr.next = t + 0.08; }
    tr.stopAt = 0;
    setT(tr.g.gain, 1, 0.5);
    if (other.active) { setT(other.g.gain, 0, 0.45); other.stopAt = t + 2.8; }
    var spb = 60 / tr.bpm; A.dl.delayTime.value = spb * 0.75; A.dr.delayTime.value = spb * 0.75;
    setT(L.vinylG.gain, name === 'menu' ? 0.9 : 0, 0.6);
  }
  function housekeeping() {
    if (!built || muted || !ctx || ctx.state !== 'running') return;
    var t = now(), name;
    for (name in A.tracks) {
      var tr = A.tracks[name];
      if (!tr.active) continue;
      if (tr.stopAt && t > tr.stopAt) { tr.active = false; continue; }
      if (tr.next < t - 0.05) tr.next = t + 0.03;
      var sd = 60 / tr.bpm / 4;
      while (tr.next < t + LOOKAHEAD) { tr.fn(tr.step, tr.next, sd); tr.step++; tr.next += sd; }
    }
    ambienceTick(t);
  }

  /* ---------- pájaros y colectivo ---------- */
  var nextBird = 0, nextHorn = 0;
  function ambienceTick(t) {
    var wall = performance.now();
    if (!nextBird) { nextBird = wall + 2000; nextHorn = wall + rnd(9000, 16000); }
    if (wall > nextBird) { nextBird = wall + rnd(1500, 5000); bird(t + 0.02); }
    if (wall > nextHorn) { nextHorn = wall + rnd(16000, 38000); horn(t + 0.02); }
  }
  function bird(t) {
    var pan = rnd(-0.8, 0.8), n = 2 + Math.floor(Math.random() * 4), base = rnd(2800, 4600);
    for (var i = 0; i < n; i++) {
      var f = base * rnd(0.9, 1.25);
      O(t + i * 0.085, { f: f, f2: f * rnd(1.15, 1.5), glide: 0.05, g: 0.035, a: 0.006, d: 0.06, bus: A.amb, pan: pan, send: 0.3 });
    }
  }
  function horn(t) {
    var pan = rnd(-0.75, 0.75), f = rnd(150, 190), len = rnd(0.45, 0.9);
    [1, 1.26].forEach(function (r) {
      O(t, { type: 'sawtooth', f: f * r, f2: f * r * 0.995, glide: len, g: 0.045, a: 0.04, d: len, lp: 900, lpq: 1.5, bus: A.amb, pan: pan, send: 0.35 });
      O(t, { type: 'square', f: f * r * 2, g: 0.012, a: 0.04, d: len, lp: 1400, bus: A.amb, pan: pan });
    });
  }

  /* =====================================================================
     update() por frame
     ===================================================================== */
  var acc = 0, edgeT = 0, crowdL = 0, crowdR = 0, vehNow = 'skate', surfNow = 'asphalt';
  var prev = null, airMinVy = 0, lastKey = null, lastHalf = 0, pedalT = 0, lastSpeed = 0;
  var WHOOSHY = { treflip: 2 };
  var NOT_WHOOSH = { grab: 1, nofooter: 1, manual: 1, grind: 1, ollie: 1, spin: 1 };

  function insideAreas(x, z) {
    if (!areas) return true;
    for (var i = 0; i < areas.length; i++) { var a = areas[i]; if (x >= a.x1 && x <= a.x2 && z >= a.z1 && z <= a.z2) return true; }
    return false;
  }
  function rayDist(x, z, dx, dz) {
    for (var d = 2; d <= 40; d += 2) if (!insideAreas(x + dx * d, z + dz * d)) return d;
    return 40;
  }
  function update(s, dt, camH) {
    if (!built || muted || paused || mode !== 'play' || !s || !ctx) return;
    var snow = now();
    var veh = s.vehicle === 'bmx' ? 'bmx' : 'skate';
    vehNow = veh; surfNow = s.surface || 'asphalt';
    if (!prev) prev = { grounded: s.grounded, grinding: !!s.grinding, manual: !!s.manual };
    if (!s.grounded && s.vy < airMinVy) airMinVy = s.vy;

    // transiciones por frame (despegue, grind, truco, giro, manual)
    var grinding = !!s.grinding, gkind = (s.grind && s.grind.f && s.grind.f.kind) || 'rail';
    if (!prev.grinding && grinding) grindClank(gkind, veh);
    if (prev.grounded && !s.grounded && !grinding) (veh === 'bmx' ? popBmx : popSkate)(clamp((s.vy || 0) / 6, 0, 1));
    else if (prev.grinding && !grinding && !s.grounded) (veh === 'bmx' ? popBmx : popSkate)(0.35);
    var tr = s.trick, key = tr ? (tr.key || tr.kind) : null;
    if (tr && key !== lastKey && !s.grounded && !grinding && !NOT_WHOOSH[tr.kind] && !NOT_WHOOSH[key]) {
      whoosh(tr.kind || key, veh);
      if ((WHOOSHY[tr.kind] || WHOOSHY[key] || 1) > 1) setTimeout(function () { if (built && !muted && !paused) whoosh('flip', veh); }, 190);
    }
    lastKey = key;
    var half = s.grounded ? 0 : Math.floor(Math.abs(s.spin || 0) / PI);
    if (half > lastHalf) swish(0.9);
    lastHalf = half;
    if (!prev.manual && s.manual && s.grounded) mTick(true);
    if (prev.manual && !s.manual) mTick(false);
    prev.grounded = s.grounded; prev.grinding = grinding; prev.manual = !!s.manual;

    acc += dt; edgeT += dt;
    if (acc < 0.04) return;
    var step = acc; acc = 0;

    var speed = Math.abs(s.speed || 0), sp = clamp(speed / 12, 0, 1);
    var rv = (s.grounded && !grinding && !(s.bail > 0) && speed > 0.3) ? 1 : 0;
    var surf = surfNow, skate = veh === 'skate', bmx = !skate;
    var asph = surf === 'asphalt' || surf === 'crosswalk', plaza = surf === 'plaza', side = surf === 'sidewalk', grass = surf === 'grass';
    // rodar
    var hissLvl = asph ? 0.24 : plaza ? 0.12 : side ? 0.15 : grass ? 0.1 : 0.18;
    setT(L.hiss.frequency, grass ? 500 : (asph ? 900 : 1400) + sp * (asph ? 2300 : 1800), 0.08);
    setT(L.hissG.gain, skate ? rv * hissLvl * Math.pow(sp, 0.8) : rv * hissLvl * 0.3 * sp, 0.07);
    setT(L.rumbleG.gain, skate ? rv * (asph ? 0.3 : plaza ? 0.16 : 0.2) * sp : rv * 0.1 * sp, 0.08);
    L.tileSrc.playbackRate.setTargetAtTime(clamp((speed / 2.1) / 5, 0.05, 3), snow, 0.05);   // un golpe cada ~2 m
    var tileV = rv * clamp(speed / 3, 0, 1);
    setT(L.tileG.gain, skate ? tileV * (plaza ? 0.5 : side ? 0.2 : 0) : tileV * (plaza ? 0.15 : side ? 0.08 : 0), 0.06);
    // BMX
    setT(L.hum.frequency, 260 + sp * 500, 0.1);
    setT(L.humG.gain, bmx ? rv * (grass ? 0.14 : 0.12) * sp : 0, 0.08);
    var accel = (speed - lastSpeed) / step; lastSpeed = speed;
    var coast = accel < 0.3;
    L.tickSrc.playbackRate.setTargetAtTime(clamp(speed * 2.4 / 10, 0.05, 3), snow, 0.05);
    setT(L.tickG.gain, bmx ? rv * (coast ? 0.14 : 0.03) * clamp(speed / 2, 0, 1) : 0, 0.07);
    if (bmx && rv && !coast && speed > 1.2) {
      pedalT -= step;
      if (pedalT <= 0) { pedalT = 1 / (1.1 + sp * 1.6); pedalThunk(); }
    }
    // viento (sensación de velocidad, más en el aire)
    setT(L.windF.frequency, 400 + sp * 1400, 0.1);
    setT(L.windG.gain, (s.grounded ? 0.05 : 0.1) * sp * sp, 0.1);
    // grind
    var metal = grinding && gkind === 'rail', grit = grinding && gkind === 'ledge', jt = 0.8 + Math.random() * 0.4;
    setT(L.m1.frequency, 1700 + speed * 190 + Math.random() * 120, 0.05);
    setT(L.m2.frequency, 4300 + speed * 330 + Math.random() * 200, 0.05);
    setT(L.metalG.gain, metal ? (bmx ? 0.2 : 0.3) * (0.4 + 0.6 * sp) * jt : 0, 0.04);
    setT(L.sparkG.gain, metal ? 0.28 * (0.5 + 0.5 * sp) : 0, 0.05);
    L.sparkSrc.playbackRate.setTargetAtTime(0.8 + sp * 0.8, snow, 0.1);
    setT(L.gritG.gain, grit ? 0.32 * (0.4 + 0.6 * sp) * jt : 0, 0.05);
    setT(L.gritCrG.gain, grit ? 0.25 : 0, 0.05);
    setT(L.manG.gain, s.manual && s.grounded ? 0.04 * sp : 0, 0.08);
    // gente en los bordes
    if (edgeT > 0.15) { edgeT = 0; crowdTick(s, camH); }
    setT(L.crowd[0].gain, crowdL * 0.55, 0.15);
    setT(L.crowd[1].gain, crowdR * 0.55, 0.15);
  }
  function crowdTick(s, camH) {
    var h = camH == null ? s.heading || 0 : camH;
    var rx = -Math.cos(h), rz = Math.sin(h);           // derecha de la cámara (adelante = (sin h, cos h))
    var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], l = 0, r = 0;
    for (var i = 0; i < 4; i++) {
      var d = rayDist(s.x, s.z, dirs[i][0], dirs[i][1]);
      var prox = clamp(1 - (d - 4) / 30, 0, 1); prox *= prox;
      var dot = dirs[i][0] * rx + dirs[i][1] * rz;
      l += prox * (0.5 - 0.5 * dot); r += prox * (0.5 + 0.5 * dot);
    }
    crowdL = clamp(l, 0, 1.2); crowdR = clamp(r, 0, 1.2);
  }
  function pedalThunk() {
    var t = now() + 0.003;
    O(t, { f: 150, f2: 95, g: 0.1, d: 0.06, pan: -0.1 });
    N(t, { f: 2600, q: 2, g: 0.05, d: 0.015, pan: -0.1 });
  }

  /* =====================================================================
     event()
     ===================================================================== */
  function event(ev) {
    if (!built || muted || paused || !ev || mode !== 'play' || !ctx) return;
    switch (ev.type) {
      case 'land': {
        var st = clamp(-airMinVy / 11, 0, 1); airMinVy = 0;
        landing(st, ev.ok !== false, surfNow, vehNow);
        break;
      }
      case 'trick':
        trickBlip(ev.points);
        if ((ev.points || 0) >= 250) cheer(1);
        break;
      case 'combo':
        comboCash(ev.points, ev.multiplier);
        if ((ev.points || 0) >= 300) cheer(1);
        break;
      case 'bail': bail(); break;
      case 'pickup': letter(ev.letter); cheer(0.5); break;
      case 'letterNext': letterNext(); break;
      case 'vans': fanfare(); cheer(1); break;
      case 'checker': checker(); break;
      case 'checkerBonus': checkerBonus(); break;
      case 'timeBonus': timeBonus(ev.seconds); break;
      default: break;
    }
  }

  /* =====================================================================
     Estado público
     ===================================================================== */
  function applyVols() {
    if (!built) return;
    var t = now();
    A.master.gain.setTargetAtTime(muted ? 0 : vol.master, t, muted ? 0.04 : 0.08);
    A.music.gain.setTargetAtTime(vol.music * (paused ? 0.55 : 1), t, 0.2);
    A.sfx.gain.setTargetAtTime(vol.sfx, t, 0.05);
    A.amb.gain.setTargetAtTime(vol.amb * (mode === 'menu' ? 0.35 : paused ? 0.25 : 1), t, 0.3);
    A.crowd.gain.setTargetAtTime(vol.crowd * (mode === 'menu' ? 0.3 : 1), t, 0.2);
  }
  function resumeCtx() {
    if (ctx && ctx.state !== 'running' && ctx.resume) { try { var p = ctx.resume(); if (p && p.catch) p.catch(function () { /* sin gesto aún */ }); } catch (e) { /* nada */ } }
  }
  function ensure() {
    if (built) return true;
    if (!AC || failed) return false;
    try { build(); } catch (e) { failed = true; built = false; console.error('VS_Audio build', e); return false; }
    startMode(want === 'play' ? 'play' : 'menu');
    return true;
  }
  function startMode(m) {
    mode = m;
    prev = null; airMinVy = 0; lastKey = null; lastHalf = 0; lastSpeed = 0; acc = 0;
    A.musicLP.frequency.setTargetAtTime(paused ? 480 : 20000, now(), 0.15);
    silenceLoops(0.08);
    ambBase();
    startTrack(m);
    applyVols();
  }
  function dispatchChange() {
    try { window.dispatchEvent(new CustomEvent('audiochange', { detail: { muted: muted } })); } catch (e) { /* nada */ }
  }
  function setMuted(m) {
    m = !!m;
    if (m === muted) return;
    muted = m;
    try { localStorage.setItem(LS_KEY, m ? '1' : '0'); } catch (e) { /* nada */ }
    if (!built) { if (!m && gestured) { ensure(); resumeCtx(); } }
    else if (m) {
      applyVols();
      setTimeout(function () { if (muted && ctx && ctx.state === 'running' && ctx.suspend) { try { ctx.suspend(); } catch (e) { /* nada */ } } }, 300);
    } else {
      resumeCtx(); applyVols();
      for (var k in A.tracks) A.tracks[k].next = 0;
      if (want && mode !== want) startMode(want);
    }
    dispatchChange();
  }

  var API = {
    init: function () {
      gestured = true;
      if (muted) return false;
      if (!ensure()) return false;
      resumeCtx();
      return ctx.state === 'running';
    },
    menu: function () {
      want = 'menu'; paused = false;
      if (built && !muted) startMode('menu'); else if (built) mode = 'menu';
    },
    play: function (level) {
      want = 'play'; paused = false;
      if (level && level.playArea) areas = level.playArea;
      if (built && !muted) startMode('play'); else if (built) mode = 'play';
    },
    pause: function (on) {
      paused = !!on;
      if (!built) return;
      if (paused) silenceLoops(0.05);
      A.musicLP.frequency.setTargetAtTime(paused ? 480 : 20000, now(), paused ? 0.12 : 0.2);
      applyVols();
    },
    update: update,
    event: event,
    ui: uiSound,
    setMuted: setMuted,
    toggle: function () { setMuted(!muted); return muted; },
    setVolume: function (bus, v) {
      bus = BUS_ALIAS[bus] || bus;
      if (vol[bus] == null) return;
      vol[bus] = clamp(+v, 0, 1.5);
      applyVols();
    },
    getVolume: function (bus) { bus = BUS_ALIAS[bus] || bus; return vol[bus]; },
    get muted() { return muted; },
    get ready() { return !!(built && ctx && ctx.state === 'running'); },
    get voices() { return voices; }
  };
  window.VS_Audio = API;

  // M = mute (salvo escribiendo en un campo)
  window.addEventListener('keydown', function (e) {
    if (e.code !== 'KeyM' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    var tg = e.target, tag = tg && tg.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (tg && tg.isContentEditable)) return;
    gestured = true; API.toggle();
  });
  // ahorrar batería: al ocultar la pestaña se suspende el contexto
  document.addEventListener('visibilitychange', function () {
    if (!ctx) return;
    if (document.hidden) { try { ctx.suspend(); } catch (e) { /* nada */ } }
    else if (!muted) resumeCtx();
  });
})();
