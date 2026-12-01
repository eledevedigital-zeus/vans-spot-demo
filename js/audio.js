/* audio.js — VS_Audio: todo el sonido de Vans Spot, sintetizado con Web Audio (sin archivos externos).
   La música es ORIGINAL y generada proceduralmente en código (jazz-hop / lo-fi): sin samples ni citas de temas existentes.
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
  var DEFAULT_VOL = { master: 0.6, music: 0.16, sfx: 0.48, amb: 0.4, crowd: 0.45 };   // preset "soft" (por defecto)
  var vol = { master: DEFAULT_VOL.master, music: DEFAULT_VOL.music, sfx: DEFAULT_VOL.sfx, amb: DEFAULT_VOL.amb, crowd: DEFAULT_VOL.crowd };
  var BUS_ALIAS = { ambience: 'amb', ambient: 'amb' };

  var ctx = null, A = {}, L = {}, built = false, failed = false, gestured = false;
  var muted = false, paused = false, mode = null, want = null;
  var voices = 0, mvoices = 0;
  var areas = null;
  var LS_VOL = 'vans_spot_vol_soft';
  try { muted = localStorage.getItem(LS_KEY) === '1'; } catch (e) { /* nada */ }
  try { var sv = JSON.parse(localStorage.getItem(LS_VOL) || 'null'); if (sv) for (var vk in vol) if (typeof sv[vk] === 'number') vol[vk] = Math.max(0, Math.min(1.5, sv[vk])); } catch (e) { /* nada */ }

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
    A.busComp.threshold.value = -24; A.busComp.knee.value = 30; A.busComp.ratio.value = 3;
    A.busComp.attack.value = 0.02; A.busComp.release.value = 0.3;
    A.busComp.connect(A.master);
    var pk = ctx.createBiquadFilter(); pk.type = 'peaking'; pk.frequency.value = 5000; pk.Q.value = 0.7; pk.gain.value = -4;
    var hs = ctx.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 6500; hs.gain.value = -4;
    var mlp = ctx.createBiquadFilter(); mlp.type = 'lowpass'; mlp.frequency.value = 10000; mlp.Q.value = 0.5;
    A.master.connect(pk); pk.connect(hs); hs.connect(mlp); mlp.connect(A.limiter); A.limiter.connect(ctx.destination);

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
    A.musicShelf = ctx.createBiquadFilter(); A.musicShelf.type = 'highshelf'; A.musicShelf.frequency.value = 3500; A.musicShelf.gain.value = -7;
    A.duck.connect(A.musicLP); A.musicLP.connect(A.musicShelf); A.musicShelf.connect(A.music);
    // wow de cinta: vibrato lento de afinacion compartido por la musica
    A.wowG = ctx.createGain(); A.wowG.gain.value = 7;
    var w1 = ctx.createOscillator(); w1.frequency.value = 0.43; w1.connect(A.wowG); w1.start();
    var w2 = ctx.createOscillator(); w2.frequency.value = 1.3; var w2g = ctx.createGain(); w2g.gain.value = 0.3; w2.connect(w2g); w2g.connect(A.wowG); w2.start();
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
        var t = (i - pre) / sr, env_ = Math.exp(-t * 9.0);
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

    // aplauso (3 s): palmas sueltas y graves (muchas y agudas suenan a lluvia)
    b = mkBuf(sr * 3); d = b.getChannelData(0);
    for (i = 0; i < 46; i++) {
      var s1 = Math.floor(Math.random() * (d.length - sr * 0.06)), am2 = rnd(0.25, 1), f2 = rnd(650, 1150), lp2 = 0;
      for (k = 0; k < sr * 0.05; k++) {
        lp2 += ((Math.random() * 2 - 1) - lp2) * 0.25;
        d[s1 + k] += am2 * (Math.sin(2 * PI * f2 * k / sr) * 0.6 + lp2 * 0.5) * Math.exp(-k / (sr * 0.007)) * Math.min(1, k / 30);
      }
    }
    A.clap = norm(b, 0.7);

    // gente (4 s): voces con tono y vocales, sin ruido blanco
    b = mkBuf(sr * 4); d = b.getChannelData(0);
    var m, VOW = [[700, 1150], [450, 1900], [400, 800], [600, 1700]];
    for (c = 0; c < 22; c++) {
      var f0 = c % 2 ? rnd(95, 150) : rnd(170, 250), pos = Math.random() * 0.4;
      while (pos < 3.7) {
        var dur_ = rnd(0.14, 0.34), vw = VOW[Math.floor(Math.random() * 4)], ff = f0 * rnd(0.92, 1.12), st = Math.floor(pos * sr), nn2 = Math.floor(dur_ * sr);
        for (m = 1; m <= 9; m++) {
          var fh = ff * m, ga = 0;
          for (k = 0; k < 2; k++) { var dz = (fh - vw[k]) / 220; ga += Math.exp(-dz * dz) * (k ? 0.45 : 1); }
          ga = (ga + 0.12 / m) * 0.05; var ph0 = Math.random() * 6.28;
          for (i = 0; i < nn2 && st + i < d.length; i++) d[st + i] += ga * Math.sin(2 * PI * fh * i / sr + ph0) * Math.sin(PI * i / nn2);
        }
        pos += dur_ + rnd(0.03, 0.5);
      }
    }
    A.babble = norm(b, 0.8);

    // vinilo (4 s)
    b = mkBuf(sr * 4); d = b.getChannelData(0);
    var lpv = 0;
    for (i = 0; i < 9; i++) {
      var s2 = Math.floor(Math.random() * (d.length - 100)), am3 = rnd(0.05, 0.25);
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
    var a = Math.max(o.a || 0, 0.008), dur = a + o.d + 0.04;
    if (o.type === 'highpass') { o.type = 'bandpass'; o.q = 0.6; }
    if (o.type !== 'lowpass') { o.f = Math.min(o.f, 2200); if (o.f2) o.f2 = Math.min(o.f2, 2200); }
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
    var a = Math.max(o.a || 0, 0.008), node = s;
    if (o.f > 4500) return null;
    if ((o.type === 'sawtooth' || o.type === 'square') && (!o.lp || o.lp > 1600)) o.lp = 1500;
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
    depth = clamp(depth * 1.6 + 0.1, 0, 0.85);
    g.setTargetAtTime(1 - depth, t, 0.012);
    g.setTargetAtTime(1, t + hold, 0.18);
  }

  /* =====================================================================
     Efectos de sonido
     ===================================================================== */
  function popSkate(st) {      // "tok" de madera, cuerpo grave, sin crujido
    var t = now() + 0.004;
    O(t, { f: 230, f2: 130, g: 0.26 * st + 0.1, d: 0.11, a: 0.008 });
    O(t, { type: 'triangle', f: 150, f2: 90, g: 0.18 * st + 0.06, d: 0.14, a: 0.01 });
    N(t, { f: 700, q: 0.8, g: 0.12 * st + 0.04, d: 0.06, a: 0.008 });
  }
  function popBmx(st) {
    var t = now() + 0.004;
    O(t, { f: 100, f2: 60, g: 0.22 * st + 0.08, d: 0.14, a: 0.01 });
    N(t, { type: 'lowpass', f: 600, g: 0.16 * st + 0.05, d: 0.1, a: 0.01 });
  }
  function whoosh(kind, vehicle) {
    if (!can(false)) return;
    var t = now() + 0.003;
    var bike = vehicle === 'bmx' || /whip|barspin|xup|superman|nohander/.test(kind || '');
    var dir = Math.random() < 0.5 ? -1 : 1;
    var f0 = bike ? 260 : 380, f1 = bike ? 900 : 1300, dur = bike ? 0.36 : 0.3;
    var s = ctx.createBufferSource(); s.buffer = A.noise;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.45); f.frequency.exponentialRampToValueAtTime(f0 * 0.8, t + dur);
    var e = ctx.createGain(); env(e.gain, t, 0.15, dur * 0.4, dur * 0.65);
    s.connect(f); f.connect(e); route(e, A.sfx, 0.01, 0.1);
    if (e._pan) { e._pan.pan.setValueAtTime(-0.5 * dir, t); e._pan.pan.linearRampToValueAtTime(0.5 * dir, t + dur); }
    s.start(t, Math.random() * 1.5); s.stop(t + dur + 0.06); track(s);
  }
  function swish(strength) {
    if (!can(false)) return;
    var t = now() + 0.003, dir = Math.random() < 0.5 ? -1 : 1;
    var s = ctx.createBufferSource(); s.buffer = A.noise;
    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(1000, t + 0.13); f.frequency.exponentialRampToValueAtTime(450, t + 0.28);
    var e = ctx.createGain(); env(e.gain, t, 0.05 * strength, 0.1, 0.18);
    s.connect(f); f.connect(e); route(e, A.sfx, 0.01, 0.08);
    if (e._pan) { e._pan.pan.setValueAtTime(-0.35 * dir, t); e._pan.pan.linearRampToValueAtTime(0.35 * dir, t + 0.28); }
    s.start(t, Math.random() * 1.5); s.stop(t + 0.34); track(s);
  }
  function landing(st, ok, surf, vehicle) {   // golpe sordo, varía con el impacto
    var t = now() + 0.004, grass = surf === 'grass', k = clamp(st, 0, 1), cl = grass ? 0.5 : 1, v = rnd(0.92, 1.08);
    if (k < 0.3) {                         // aterrizaje liviano: toc corto
      O(t, { f: 150 * v, f2: 80, g: 0.12 + 0.2 * k, d: 0.1, a: 0.008, prio: true });
      N(t, { type: 'lowpass', f: 380, g: 0.1 + 0.15 * k, d: 0.08, a: 0.008 });
      O(t, { type: 'triangle', f: 240 * v, f2: 170, g: 0.07 * cl, d: 0.06, a: 0.008 });
    } else if (k < 0.7) {                  // medio
      O(t, { f: 105 * v, f2: 48, g: 0.2 + 0.25 * k, d: 0.2, a: 0.008, prio: true });
      N(t, { type: 'lowpass', f: grass ? 220 : 320, g: 0.18 + 0.2 * k, d: 0.15, a: 0.008, prio: true, send: 0.08 });
      O(t, { type: 'triangle', f: 210 * v, f2: 140, g: 0.08 * cl, d: 0.07, a: 0.008 });
    } else {                               // fuerte: grave, con un rebote
      O(t, { f: 88 * v, f2: 38, g: 0.4, d: 0.32, a: 0.01, prio: true });
      N(t, { type: 'lowpass', f: 240, g: 0.3, d: 0.28, a: 0.01, prio: true, send: 0.15 });
      O(t + 0.11, { f: 78 * v, f2: 40, g: 0.16, d: 0.18, a: 0.01 });
    }
    if (!ok) N(t + 0.02, { f: 700, q: 0.6, f2: 400, g: 0.08, d: 0.2, a: 0.012 });
    duck(0.08 + 0.1 * k, 0.1);
  }

  function grindClank(kind, vehicle) {
    var t = now() + 0.004;
    if (kind === 'ledge') {
      N(t, { type: 'lowpass', f: 500, g: 0.2, d: 0.12, a: 0.01, prio: true });
      O(t, { f: 120, f2: 70, g: 0.16, d: 0.1, a: 0.01 });
    } else {
      O(t, { f: vehicle === 'bmx' ? 800 : 1000, g: 0.04, d: 0.16, a: 0.01, send: 0.12, prio: true });
      N(t, { f: 1600, q: 1, g: 0.05, d: 0.07, a: 0.01 });
      O(t, { f: 100, f2: 60, g: 0.14, d: 0.1, a: 0.01 });
    }
  }
  function mTick(up) {
    var t = now() + 0.003;
    N(t, { f: 1100, q: 1, g: 0.04, d: 0.03, a: 0.008, pan: 0.1 });
    O(t, { f: up ? 620 : 480, f2: 400, g: 0.035, d: 0.06, a: 0.008 });
  }
  function bail() {            // golpe de cuerpo + roce de tela + 1-2 golpes suaves de tabla/bici, distinto cada vez
    var t = now() + 0.004, v = rnd(0.88, 1.12);
    O(t, { f: 74 * v, f2: 36, g: 0.32, d: 0.3, a: 0.012, prio: true });
    N(t, { type: 'lowpass', f: 230 * v, g: 0.22, d: 0.25, a: 0.012, prio: true, send: 0.1 });
    N(t + 0.05, { f: rnd(700, 1100), f2: 450, q: 0.6, g: 0.06, d: rnd(0.16, 0.28), a: 0.03, pan: rnd(-0.3, 0.3) });   // roce de tela
    var n = Math.random() < 0.5 ? 1 : 2, tt = t + rnd(0.13, 0.2);
    for (var i = 0; i < n; i++) {
      var f0 = rnd(170, 260);
      O(tt, { type: 'triangle', f: f0, f2: f0 * 0.6, g: 0.07 - i * 0.02, d: 0.1, a: 0.01, pan: rnd(-0.35, 0.35), send: 0.1 });
      tt += rnd(0.12, 0.2);
    }
    duck(0.18, 0.35);
  }

  /* campanitas suaves (marimba / vibráfono) */
  var CHECK_STEPS = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
  var lastCheckT = 0, checkStreak = 0, checkSide = 1;
  function bell(t, midi, g, pan, d, send) {
    var f = mtof(midi), sd = send == null ? 0.2 : send;
    if (f > 1500) return;
    O(t, { f: f, g: g, d: d, a: 0.008, pan: pan, send: sd });
    O(t, { f: f * 4, g: g * 0.18, d: d * 0.15, a: 0.008, pan: pan });          // golpe de marimba
    O(t, { f: f * 1.004, g: g * 0.4, d: d * 0.8, a: 0.01, pan: pan });         // batido suave
  }
  function checker() {
    var tn = performance.now();
    if (tn - lastCheckT < 1600) checkStreak++; else checkStreak = 0;
    lastCheckT = tn; checkSide = -checkSide;
    var i = Math.min(checkStreak, CHECK_STEPS.length - 1), midi = 72 + CHECK_STEPS[i];
    var t = now() + 0.003, pan = 0.3 * checkSide, vr = Math.floor(Math.random() * 3);
    if (vr === 1) bell(t, midi - 5, 0.05, pan, 0.25);                 // nota de adorno previa
    var t2 = vr === 1 ? t + 0.06 : t;
    bell(t2, midi, 0.1, pan, 0.3 + Math.random() * 0.15);
    bell(t2 + 0.012, midi, 0.03, -pan, 0.28);
    if (vr === 2) bell(t2 + 0.05, midi + 12, 0.035, pan * 0.5, 0.3); // octava suave
    duck(0.04, 0.1);
  }

  function checkerBonus() {
    var t = now() + 0.005, ch = [72, 76, 79, 84];
    for (var i = 0; i < ch.length; i++) bell(t + i * 0.07, ch[i], 0.08, -0.4 + i * 0.27, 0.6, 0.25);
    duck(0.1, 0.4);
  }
  var LETTER_ROOT = { V: 60, A: 62, N: 64, S: 67 };
  function softTone(t, midi, g, pan, d, send) {     // tono cálido tipo Rhodes: seno + triángulo
    var f = mtof(midi);
    O(t, { f: f, g: g, d: d, a: 0.012, pan: pan, send: send });
    O(t, { type: 'triangle', f: f, g: g * 0.3, d: d * 0.6, a: 0.012, pan: pan, lp: 1400 });
  }
  function letter(ch) {      // "collect" cálido: arpegio ascendente en Rhodes/vibráfono, crece V -> A -> N -> S
    var idx = { V: 0, A: 1, N: 2, S: 3 }[ch]; if (idx == null) idx = 0;
    var r = LETTER_ROOT[ch] || 60, t = now() + 0.004, scale = [0, 4, 7, 12, 16, 19, 24], n = 3 + idx, g = 0.06 + idx * 0.012;
    for (var i = 0; i < n; i++) {
      softTone(t + i * 0.065, r + scale[i], g * (0.85 + 0.15 * i / n), -0.35 + (0.7 * i / Math.max(1, n - 1)), 0.7 + idx * 0.1, 0.22);
    }
    var top = r + scale[n - 1] + 12, ts = t + n * 0.065;
    if (top < 100) {          // brillo suave
      bell(ts, top, 0.03 + idx * 0.006, 0.2, 0.9, 0.35);
      O(ts, { f: mtof(top - 12) * 1.004, g: 0.015, d: 1.0, a: 0.03, pan: -0.25, send: 0.3 });
    }
    O(t, { f: mtof(r - 12), f2: mtof(r - 12) * 0.98, g: 0.14 + idx * 0.02, d: 0.35, a: 0.012 });
    if (idx === 3) {          // la S resuelve en un acorde suave
      var cs = ts + 0.08, ch2 = [60, 64, 67, 71, 76];
      for (var j = 0; j < ch2.length; j++) softTone(cs + j * 0.02, ch2[j], 0.05, -0.4 + j * 0.2, 1.5, 0.3);
      bell(cs, 88, 0.025, 0, 1.4, 0.4);
    }
    duck(0.15 + idx * 0.03, 0.5);
  }

  function letterNext() {
    var t = now() + 0.2;
    bell(t, 79, 0.03, 0.25, 0.25, 0.15);
  }
  function comboCash(points, mult) {   // cobro satisfactorio: arpegio suave ascendente
    var t = now() + 0.004, k = clamp((points || 100) / 600, 0, 1), g = 0.06 + 0.06 * k;
    var notes = [72, 76, 79]; if (mult >= 2) notes.push(84); if (mult >= 4) notes.push(88);
    for (var i = 0; i < notes.length; i++) bell(t + i * 0.07, notes[i], g * (0.9 + 0.1 * i / notes.length), -0.2 + i * 0.12, 0.35 + i * 0.1, 0.2);
    O(t, { f: 130, f2: 90, g: 0.1 + 0.08 * k, d: 0.18, a: 0.01 });
    bell(t + notes.length * 0.07, notes[notes.length - 1] + 12, g * 0.4, 0.2, 0.7, 0.3);
    duck(0.08 + 0.08 * k, 0.25);
  }

  function trickBlip(points) {
    var t = now() + 0.004, f = 520 * (1 + clamp((points || 0) / 700, 0, 1) * 0.5);
    O(t, { f: f, f2: f * 1.25, g: 0.03, d: 0.1, a: 0.01, pan: rnd(-0.2, 0.2), send: 0.1 });
  }
  function timeBonus(sec) {
    var n = clamp(Math.round(sec || 1), 1, 3), t = now() + 0.004;
    for (var i = 0; i < n; i++) O(t + i * 0.09, { f: 700 + i * 90, f2: 600, g: 0.05, d: 0.08, a: 0.01, pan: 0.1 });
  }
  function fanfare() {      // cálido: Rhodes/vibráfono, nada metálico
    var t = now() + 0.01;
    var hits = [[0, [60, 64, 67, 72], 0.5], [0.3, [65, 69, 72, 77], 0.5], [0.6, [67, 71, 74, 79], 0.5], [0.95, [72, 76, 79, 84], 1.6]];
    for (var h = 0; h < hits.length; h++) {
      var ns = hits[h][1];
      for (var i = 0; i < ns.length; i++) softTone(t + hits[h][0] + i * 0.03, ns[i], 0.06, (i - (ns.length - 1) / 2) * 0.3, hits[h][2], 0.28);
      O(t + hits[h][0], { f: 90, f2: 55, g: 0.18, d: 0.3, a: 0.012 });
    }
    for (var b = 0; b < 4; b++) bell(t + 0.95 + b * 0.08, 84 + [0, 4, 7, 12][b], 0.05, -0.4 + b * 0.27, 1.0, 0.35);
    duck(0.25, 1.6);
  }
  function uiSound(name) {
    if (!built || muted || !ctx) return;
    var t = now() + 0.003;
    if (name === 'confirm') { O(t, { f: 560, g: 0.05, d: 0.1, a: 0.008 }); O(t + 0.08, { f: 840, g: 0.05, d: 0.16, a: 0.008, send: 0.12 }); }
    else if (name === 'back') O(t, { f: 480, f2: 340, g: 0.05, d: 0.1, a: 0.008 });
    else O(t, { f: 700, f2: 620, g: 0.04, d: 0.06, a: 0.008 });
  }

  /* gente: lejana, suave */
  function cheer(level) {
    if (!can(false)) return;
    var t = now() + 0.01, big = level >= 1, g = big ? 0.2 : 0.09;
    /* cuanto más cerca del vallado, más fuerte, más nítida y más de ese lado */
    var near = clamp(Math.max(crowdL, crowdR), 0, 1), k = 0.22 + 0.98 * near, side = (crowdR - crowdL) / Math.max(0.25, crowdR + crowdL);
    g *= k;
    duck(big ? 0.3 : 0.15, big ? 1.4 : 0.7);
    var sides = [-0.7, 0.7];
    for (var i = 0; i < 2; i++) {
      var s = ctx.createBufferSource(); s.buffer = A.babble; s.loop = true;
      var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = (i ? 900 : 700) * (0.6 + 0.55 * near); f.Q.value = 0.6;
      var e = ctx.createGain(); env(e.gain, t, g, 0.7, big ? 1.8 : 1.1);
      s.connect(f); f.connect(e); route(e, A.crowd, clamp(sides[i] * 0.7 + side * 0.6 * near, -1, 1), 0.34 - 0.2 * near);
      s.start(t, Math.random() * 3); s.stop(t + 3); track(s);
    }
    if (big) N(t, { buf: A.clap, type: 'bandpass', f: 1400, q: 0.5, g: 0.1 * k, a: 0.5, d: 2.0, bus: A.crowd, pan: clamp(0.2 + side * 0.6, -1, 1), send: 0.34 - 0.2 * near });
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
    L.rollOsc = ctx.createOscillator(); L.rollOsc.type = 'triangle'; L.rollOsc.frequency.value = 55;
    L.rumble = bq('lowpass', 170, 0.7); L.rumbleG = gain0(A.sfx); L.rollOsc.connect(L.rumble); L.rumble.connect(L.rumbleG); L.rollOsc.start();
    L.tileSrc = loopSrc(A.tile, 0); L.tileHP = bq('lowpass', 800, 0.6); L.tileG = gain0(A.sfx); L.tileSrc.connect(L.tileHP); L.tileHP.connect(L.tileG);
    // BMX
    L.hum = bq('bandpass', 420, 1.1); L.humG = gain0(A.sfx); n0.connect(L.hum); L.hum.connect(L.humG);
    L.tickSrc = loopSrc(A.tick, 0); L.tickHP = bq('lowpass', 1800, 0.6); L.tickG = gain0(A.sfx, 0.1); L.tickSrc.connect(L.tickHP); L.tickHP.connect(L.tickG);
    // viento
    L.windF = bq('bandpass', 500, 0.6); L.windG = gain0(A.sfx); n0.connect(L.windF); L.windF.connect(L.windG);
    // grind: metal (dos resonancias) + chispas + grit de concreto
    L.m1 = bq('bandpass', 1200, 2.5); L.m2 = bq('bandpass', 2400, 2); L.metalG = gain0(A.sfx, 0.05);
    n0.connect(L.m1); n0.connect(L.m2); L.m1.connect(L.metalG); L.m2.connect(L.metalG);
    L.mHi = bq('lowpass', 2800, 0.6); L.sparkG = gain0(A.sfx, -0.05);
    L.sparkSrc = loopSrc(A.sparks, 0.2); L.sparkSrc.connect(L.mHi); L.mHi.connect(L.sparkG);
    L.gritLP = bq('lowpass', 1300, 0.9); L.gritHP = bq('highpass', 160, 0.7); L.gritG = gain0(A.sfx);
    n0.connect(L.gritLP); L.gritLP.connect(L.gritHP); L.gritHP.connect(L.gritG);
    var sp2 = loopSrc(A.sparks, 0.9); sp2.playbackRate.value = 0.55; L.gritCr = bq('lowpass', 2400, 0.7); L.gritCrG = gain0(A.sfx);
    sp2.connect(L.gritCr); L.gritCr.connect(L.gritCrG);
    // manual: zumbido suave
    L.manF = bq('bandpass', 900, 1.5); L.manG = gain0(A.sfx); n0.connect(L.manF); L.manF.connect(L.manG);

    // ambiente: tráfico a los lados + zumbido de ciudad
    var tL = loopSrc(A.noise, 0.7), tR = loopSrc(A.noise, 1.4);
    L.trL = bq('lowpass', 160, 0.7); L.trR = bq('lowpass', 190, 0.7);
    L.trLG = gain0(A.amb, -0.7); L.trRG = gain0(A.amb, 0.7);
    tL.connect(L.trL); L.trL.connect(L.trLG); tR.connect(L.trR); L.trR.connect(L.trRG);
    L.trHL = bq('bandpass', 900, 0.6); L.trHLG = gain0(A.amb, -0.5); tL.connect(L.trHL); L.trHL.connect(L.trHLG);
    L.trHR = bq('bandpass', 1100, 0.6); L.trHRG = gain0(A.amb, 0.5); tR.connect(L.trHR); L.trHR.connect(L.trHRG);
    L.cityLP = bq('lowpass', 110, 0.7); L.cityG = gain0(A.amb); n0.connect(L.cityLP); L.cityLP.connect(L.cityG);
    // LFO lentos sobre el tráfico (oleadas de autos): profundidad < nivel base
    [[L.trLG, 0.07, 0.025], [L.trRG, 0.11, 0.025]].forEach(function (a) {
      var lfo = ctx.createOscillator(); lfo.frequency.value = a[1]; var lg = ctx.createGain(); lg.gain.value = a[2];
      lfo.connect(lg);   // apagado: no se suma al volumen
    });
    // gente en los bordes (estéreo): dos pistas de murmullo, izquierda y derecha
    L.crowd = [];
    [[-0.85, 0.2], [0.85, 2.3]].forEach(function (c) {
      var s = loopSrc(A.babble, c[1]);
      var f1 = bq('bandpass', 380, 0.8), f2 = bq('bandpass', 900, 0.8), g = gain0(A.crowd, c[0]);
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
  function ambOff() {
    [L.trLG, L.trRG, L.trHLG, L.trHRG, L.cityG].forEach(function (g) { setT(g.gain, 0, 0.15); });
  }
  function ambBase() {
    setT(L.trLG.gain, 0, 0.6); setT(L.trRG.gain, 0, 0.6);   // sin ruido de fondo continuo
    setT(L.trHLG.gain, 0, 0.6); setT(L.trHRG.gain, 0, 0.6);
    setT(L.cityG.gain, 0, 0.6);
  }

  /* =====================================================================
     Instrumentos de la música (jazz-hop original, generado en código)
     ===================================================================== */
  function mroute(node, d, pan, send, rsend) {
    var tail = node;
    if (pan && ctx.createStereoPanner) { var p = ctx.createStereoPanner(); p.pan.value = pan; node.connect(p); tail = p; }
    tail.connect(d);
    if (send > 0) { var s = ctx.createGain(); s.gain.value = send; tail.connect(s); s.connect(A.delayIn); }
    if (rsend > 0) { var r = ctx.createGain(); r.gain.value = rsend; tail.connect(r); r.connect(A.revIn); }
  }
  function wowOn(s) {
    if (!A.wowG) return;
    A.wowG.connect(s.detune);
    var prevEnd = s.onended;
    s.onended = function () { try { A.wowG.disconnect(s.detune); } catch (e) { /* nada */ } if (prevEnd) prevEnd(); };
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
    node.connect(e); mroute(e, d, o.pan, o.dsend, o.rsend);
    if (o.vib) { var lfo = ctx.createOscillator(); lfo.frequency.value = 5.2; var lg = ctx.createGain(); lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(o.vib, t + a + o.d * 0.5); lfo.connect(lg); lg.connect(s.detune); lfo.start(t); lfo.stop(t + a + o.d + 0.05); }
    s.start(t); s.stop(t + a + o.d + 0.05);
    mvoices++; s.onended = function () { mvoices--; };
    if (!o.nowow) wowOn(s);
  }
  function mNoise(d, t, o) {
    if (mvoices > MAX_MUSIC) return;
    var s = ctx.createBufferSource(); s.buffer = A.noise;
    var f = ctx.createBiquadFilter(); f.type = o.type || 'bandpass'; f.frequency.value = o.f; f.Q.value = o.q || 1;
    var a = o.a || 0.002, e = ctx.createGain(); env(e.gain, t, o.g, a, o.d);
    s.connect(f); f.connect(e); mroute(e, d, o.pan, 0, o.rsend);
    var dur = a + o.d + 0.05;
    s.start(t, Math.random() * (A.noise.duration - dur - 0.05)); s.stop(t + dur);
    mvoices++; s.onended = function () { mvoices--; };
  }
  // boom-bap polvoriento
  function kick(d, t, v) {
    mOsc(d, t, { f: 100, f2: 47, glide: 0.08, g: 0.8 * v, d: 0.3, a: 0.003, nowow: 1 });
    mNoise(d, t, { type: 'lowpass', f: 900, q: 0.7, g: 0.14 * v, d: 0.025 });
  }
  function snare(d, t, v, ghost) {
    mNoise(d, t, { f: 1700, q: 0.8, g: 0.4 * v, d: ghost ? 0.06 : 0.17, rsend: ghost ? 0.1 : 0.4 });
    mOsc(d, t, { type: 'triangle', f: 185, f2: 140, g: 0.28 * v, d: ghost ? 0.05 : 0.1, nowow: 1 });
    mNoise(d, t, { type: 'highpass', f: 5000, g: 0.05 * v, d: 0.08 });
  }
  function hat(d, t, v, open, pan) {
    mNoise(d, t, { type: 'highpass', f: 7500, q: 0.7, g: 0.11 * v, d: open ? 0.16 : 0.03, pan: pan });
  }
  function bass(d, t, midi, len, v) {      // contrabajo / eléctrico cálido
    var f = mtof(midi);
    mOsc(d, t, { f: f, g: 0.5 * v, d: len, a: 0.006 });
    mOsc(d, t, { type: 'triangle', f: f * 1.012, f2: f, glide: 0.03, g: 0.2 * v, d: len * 0.8, lp: 700, lp2: 300, a: 0.006 });
    mNoise(d, t, { type: 'lowpass', f: 1300, g: 0.05 * v, d: 0.02 });
  }
  function rhodes(d, t, midi, len, v, pan) {   // piano eléctrico FM con "barking" de la púa
    if (mvoices > MAX_MUSIC - 4) return;
    var f = mtof(midi), c = ctx.createOscillator(), m1 = ctx.createOscillator(), m2 = ctx.createOscillator();
    c.frequency.value = f; m1.frequency.value = f; m2.frequency.value = f * 14;
    var i1 = ctx.createGain(); i1.gain.setValueAtTime(f * 0.8, t); i1.gain.exponentialRampToValueAtTime(f * 0.1, t + len * 0.7);
    var i2 = ctx.createGain(); i2.gain.setValueAtTime(f * 0.35, t); i2.gain.exponentialRampToValueAtTime(1, t + 0.06);
    m1.connect(i1); i1.connect(c.frequency); m2.connect(i2); i2.connect(c.frequency);
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2800;
    var e = ctx.createGain(); env(e.gain, t, 0.1 * v, 0.006, len);
    c.connect(lp); lp.connect(e); mroute(e, d.keys || d, pan, 0, 0.16);
    var end = t + len + 0.08;
    c.start(t); m1.start(t); m2.start(t); c.stop(end); m1.stop(end); m2.stop(end);
    mvoices++; c.onended = function () { mvoices--; };
    wowOn(c);
  }
  function rhodesChord(d, t, notes, len, v, roll, pan) {
    for (var i = 0; i < notes.length; i++) rhodes(d, t + i * roll, notes[i], len, v * (0.85 + 0.15 * (i % 2)), pan + (i - (notes.length - 1) / 2) * 0.14);
  }
  function vibes(d, t, midi, v, pan) {
    var f = mtof(midi);
    mOsc(d, t, { f: f, g: 0.09 * v, d: 1.6, a: 0.003, pan: pan, dsend: 0.3, rsend: 0.3 });
    mOsc(d, t, { f: f * 4, g: 0.025 * v, d: 0.35, a: 0.002, pan: pan });
    mOsc(d, t, { f: f * 1.004, g: 0.05 * v, d: 1.2, a: 0.003, pan: pan });
  }
  function trumpet(d, t, midi, len, v) {   // trompeta con sordina (aditiva)
    var f = mtof(midi);
    mOsc(d, t, { type: 'sawtooth', f: f, g: 0.045 * v, d: len, a: 0.05, lp: 2000, lp2: 1300, lpq: 2.5, vib: 9, pan: 0.2, dsend: 0.22, rsend: 0.3 });
    mOsc(d, t, { type: 'square', f: f, g: 0.018 * v, d: len, a: 0.05, lp: 1100, pan: 0.2, vib: 9 });
  }
  function makeKeysBus(tr) {
    var g = ctx.createGain(); g.gain.value = 0.86;
    var lfo = ctx.createOscillator(); lfo.frequency.value = 4.6;
    var lg = ctx.createGain(); lg.gain.value = 0.14; lfo.connect(lg); lg.connect(g.gain); lfo.start();
    g.connect(tr.g); tr.keys = g;
  }

  /* ---------- progresiones (originales) ---------- */
  var DM9 = [53, 57, 60, 64], G13 = [53, 59, 64, 69], CM9 = [59, 62, 64, 67], AM9 = [60, 64, 67, 71];
  var D7B9 = [54, 60, 64, 69], FM9 = [57, 60, 64, 67], EM7 = [55, 59, 62, 67], A7 = [55, 61, 64, 67];
  // [bajo, acorde, (bajo2, acorde2 desde el paso 8)]
  var SEC_A = [[38, DM9], [43, G13], [36, CM9], [33, AM9, 38, D7B9], [38, DM9], [43, G13], [36, CM9, 43, G13], [40, EM7, 33, A7]];
  var SEC_B = [[41, FM9], [40, EM7, 33, A7], [38, DM9], [43, G13], [41, FM9], [40, EM7, 33, A7], [38, DM9, 43, G13], [36, CM9, 38, D7B9]];
  var SCALE_D = [62, 65, 67, 69, 72, 74, 76, 77, 79];
  var LEAD_A = [
    [[2, 69, 3], [6, 72, 2], [9, 74, 5]], [], [[0, 76, 4], [6, 74, 2], [10, 71, 3]], [[2, 72, 2], [5, 69, 3], [10, 67, 4]],
    [[0, 69, 2], [3, 72, 2], [6, 76, 4], [12, 74, 3]], [], [[2, 79, 4], [8, 76, 3], [12, 74, 2]], [[0, 71, 3], [4, 69, 8]]
  ];
  var LEAD_B = [
    [[0, 72, 5], [8, 69, 3]], [[2, 71, 3], [6, 67, 3], [10, 64, 5]], [[0, 65, 2], [3, 69, 3], [8, 72, 5]], [],
    [[2, 76, 4], [8, 72, 3], [12, 69, 3]], [[0, 71, 2], [3, 69, 2], [6, 67, 6]], [[2, 69, 3], [6, 72, 2], [10, 74, 4]], [[0, 74, 3], [4, 72, 3], [8, 69, 8]]
  ];

  function makePlayTrack() {
    var tr = { name: 'play', bpm: 90, active: false, next: 0, step: 0, stopAt: 0, g: ctx.createGain() };
    tr.g.gain.value = 0; tr.g.connect(A.duck); makeKeysBus(tr);
    tr.fn = function (step, t, sd) {
      var d = tr.g, bar = Math.floor(step / 16) % 32, s = step % 16, b8 = bar % 8;
      var secIdx = Math.floor(bar / 8), isB = secIdx % 2 === 1, hot = secIdx >= 2;  // 0 A · 1 B · 2 A' · 3 B'
      var tt = t + (s % 2 === 1 ? sd * 0.4 : 0), swing4 = (s % 4 === 2) ? sd * 0.12 : 0, i;
      var prog = isB ? SEC_B : SEC_A, cb = prog[b8], two = cb.length > 2;
      var ch = (s >= 8 && two) ? [cb[2], cb[3]] : [cb[0], cb[1]];
      // batería boom-bap
      var kk = isB ? (b8 % 4 === 3 ? [0, 6, 10, 14] : [0, 3, 10, 13]) : (b8 % 2 ? [0, 7, 10] : [0, 10]);
      if (kk.indexOf(s) >= 0) kick(d, t + swing4, hot ? 0.95 : 0.85);
      if (s === 4 || s === 12) snare(d, t, hot ? 0.85 : 0.72, false);
      else if ((s === 7 && b8 % 2) || (s === 15 && b8 % 4 === 3) || (s === 14 && b8 === 7)) snare(d, tt, 0.22, true);
      if (s % 2 === 0) hat(d, t + swing4, s % 4 === 0 ? 0.55 : 0.34, s === 14 && b8 % 4 === 3, s % 4 === 0 ? -0.25 : 0.25);
      else if (hot || b8 % 4 === 3) hat(d, tt, 0.14, false, 0.3);
      // bajo caminante
      var br = ch[0];
      if (s === 0) bass(d, t, br, sd * 5, 0.9);
      else if (s === 6) bass(d, tt, br + 7, sd * 2, 0.6);
      else if (s === 8) bass(d, t, br, sd * 3, 0.8);
      else if (s === 14) bass(d, tt, prog[(b8 + 1) % 8][0] + (b8 % 2 ? -1 : 1), sd * 2, 0.7);
      // piano eléctrico
      if (s === 0) rhodesChord(d, t, ch[1], sd * 10, 1, 0.02, -0.05);
      else if (s === 8 && two) rhodesChord(d, t, ch[1], sd * 7, 0.8, 0.015, 0.05);
      else if (s === 6 || (s === 11 && b8 % 2)) rhodesChord(d, tt, ch[1].slice(1), sd * 2.5, 0.55, 0.01, 0.12);
      // vibráfono (A, B) y trompeta con sordina (A' y B')
      if (!hot && (s === 2 || s === 10) && b8 % 2 === 0 && Math.random() < 0.6) vibes(d, tt, SCALE_D[Math.floor(Math.random() * SCALE_D.length)] + 12, 0.8, rnd(-0.4, 0.4));
      if (hot) {
        var ph = (isB ? LEAD_B : LEAD_A)[b8];
        for (i = 0; i < ph.length; i++) if (ph[i][0] === s) trumpet(d, tt, ph[i][1], ph[i][2] * sd * 0.95, 0.9);
      }
    };
    return tr;
  }

  var M_BARS = [[36, CM9], [33, AM9], [38, DM9], [43, G13], [41, FM9], [40, EM7, 33, A7], [38, DM9], [36, CM9]];
  function makeMenuTrack() {
    var tr = { name: 'menu', bpm: 72, active: false, next: 0, step: 0, stopAt: 0, g: ctx.createGain() };
    tr.g.gain.value = 0; tr.g.connect(A.duck); makeKeysBus(tr);
    tr.fn = function (step, t, sd) {
      var d = tr.g, bar = Math.floor(step / 16) % 8, s = step % 16, c = M_BARS[bar];
      var tt = t + (s % 2 === 1 ? sd * 0.4 : 0);
      var ch = s >= 8 && c.length > 2 ? [c[2], c[3]] : [c[0], c[1]];
      if (s === 0 || (s === 10 && bar % 2)) kick(d, t, 0.5);
      if (s === 12) snare(d, t, 0.26, true);
      if (s % 4 === 2) hat(d, t, 0.3, false, s % 8 === 2 ? -0.3 : 0.3);
      if (s === 0) { rhodesChord(d, t, ch[1], sd * 15, 0.9, 0.05, 0); bass(d, t, ch[0], sd * 9, 0.7); }
      if (s === 8 && c.length > 2) { rhodesChord(d, t, ch[1], sd * 7, 0.7, 0.05, 0); bass(d, t, ch[0], sd * 6, 0.6); }
      if (s === 10) rhodes(d, tt, ch[1][3], sd * 4, 0.5, 0.2);
      if ((s === 2 || s === 6 || s === 10 || s === 14) && Math.random() < 0.4) vibes(d, tt, SCALE_D[Math.floor(Math.random() * SCALE_D.length)] + 12, 0.7, rnd(-0.5, 0.5));
    };
    return tr;
  }

  /* ---------- transporte de la música ---------- */
  var LOOKAHEAD = 0.28;
  var MUSIC_ON = false;   // pedido de Lucho (29/11): sin música, solo efectos
  function startTrack(name) {
    if (!MUSIC_ON) { setT(L.vinylG.gain, 0, 0.1); return; }
    var tr = A.tracks[name], other = A.tracks[name === 'menu' ? 'play' : 'menu'], t = now();
    if (!tr.active) { tr.active = true; tr.step = 0; tr.next = t + 0.08; }
    tr.stopAt = 0;
    setT(tr.g.gain, 1, 0.5);
    if (other.active) { setT(other.g.gain, 0, 0.45); other.stopAt = t + 2.8; }
    var spb = 60 / tr.bpm; A.dl.delayTime.value = spb * 0.75; A.dr.delayTime.value = spb * 0.75;
    setT(L.vinylG.gain, name === 'menu' ? 0.12 : 0, 0.6);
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
  }
  function bird(t) {
    var pan = rnd(-0.8, 0.8), n = 2 + Math.floor(Math.random() * 4), base = rnd(2800, 4600);
    for (var i = 0; i < n; i++) {
      var f = base * rnd(0.9, 1.25);
      O(t + i * 0.085, { f: f, f2: f * rnd(1.15, 1.5), glide: 0.05, g: 0.012, a: 0.012, d: 0.07, bus: A.amb, pan: pan, send: 0.3 });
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
    setT(L.hiss.frequency, grass ? 300 : 380 + sp * 320, 0.12);
    setT(L.rollOsc.frequency, 46 + sp * 44, 0.15);
    setT(L.hissG.gain, 0, 0.2);   // sin siseo continuo
    setT(L.rumbleG.gain, (skate ? (asph ? 0.2 : plaza ? 0.14 : 0.12) : 0.1) * rv * sp, 0.2);
    L.tileSrc.playbackRate.setTargetAtTime(clamp((speed / 2.1) / 5, 0.05, 3), snow, 0.05);   // un golpe cada ~2 m
    var tileV = rv * clamp(speed / 3, 0, 1);
    setT(L.tileG.gain, skate ? tileV * (plaza ? 0.07 : side ? 0.03 : 0) : tileV * (plaza ? 0.03 : side ? 0.015 : 0), 0.15);
    // BMX
    setT(L.hum.frequency, 260 + sp * 500, 0.1);
    setT(L.humG.gain, 0, 0.2);
    var accel = (speed - lastSpeed) / step; lastSpeed = speed;
    var coast = accel < 0.3;
    L.tickSrc.playbackRate.setTargetAtTime(clamp(speed * 2.4 / 10, 0.05, 3), snow, 0.05);
    setT(L.tickG.gain, bmx ? rv * (coast ? 0.05 : 0.015) * clamp(speed / 2, 0, 1) : 0, 0.15);
    if (bmx && rv && !coast && speed > 1.2) {
      pedalT -= step;
      if (pedalT <= 0) { pedalT = 1 / (1.1 + sp * 1.6); pedalThunk(); }
    }
    // viento (sensación de velocidad, más en el aire)
    setT(L.windF.frequency, 400 + sp * 1400, 0.1);
    setT(L.windG.gain, 0, 0.2);
    // grind
    var metal = grinding && gkind === 'rail', grit = grinding && gkind === 'ledge', jt = 0.8 + Math.random() * 0.4;
    setT(L.m1.frequency, 900 + speed * 60, 0.1);
    setT(L.m2.frequency, 1900 + speed * 90, 0.1);
    setT(L.metalG.gain, metal ? (bmx ? 0.045 : 0.06) * (0.4 + 0.6 * sp) : 0, 0.08);
    setT(L.sparkG.gain, 0, 0.1);
    L.sparkSrc.playbackRate.setTargetAtTime(0.8 + sp * 0.8, snow, 0.1);
    setT(L.gritG.gain, grit ? 0.07 * (0.4 + 0.6 * sp) : 0, 0.1);
    setT(L.gritCrG.gain, 0, 0.1);
    setT(L.manG.gain, 0, 0.15);
    // gente en los bordes
    if (edgeT > 0.15) { edgeT = 0; crowdTick(s, camH); }
    setT(L.crowd[0].gain, crowdL * 0.02, 0.5);
    setT(L.crowd[1].gain, crowdR * 0.02, 0.5);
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
  var RATE = { checker: 120, trick: 150, combo: 200, timeBonus: 200, land: 100, bail: 500, pickup: 200, letterNext: 300, checkerBonus: 300 }, lastEv = {};
  function event(ev) {
    if (!built || muted || paused || !ev || mode !== 'play' || !ctx) return;
    var tn = performance.now(), gap = RATE[ev.type] || 0;
    if (gap && tn - (lastEv[ev.type] || -1e9) < gap) return;
    lastEv[ev.type] = tn;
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
    if (m === 'play' && !paused) ambBase(); else ambOff();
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
      if (paused) { silenceLoops(0.05); ambOff(); } else if (mode === 'play') ambBase();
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
      try { localStorage.setItem(LS_VOL, JSON.stringify(vol)); } catch (e) { /* nada */ }
      applyVols();
    },
    preset: function (name) {
      var P = name === 'normal' ? { master: 0.85, music: 0.2, sfx: 0.95, amb: 0.5, crowd: 0.6 } : DEFAULT_VOL;
      for (var k in P) vol[k] = P[k];
      try { localStorage.setItem(LS_VOL, JSON.stringify(vol)); } catch (e) { /* nada */ }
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
