/* VS_Leads — guarda leads y mejores puntajes; emite cupones (DEMO en esta etapa) */
(function () {
  'use strict';
  var C = window.VS_CONFIG || {};
  var KEY_LEAD = 'vansspot.lead.v1';
  var KEY_BEST = 'vansspot.best.v1';
  var KEY_COUPONS = 'vansspot.coupons.v1';
  var mem = {};

  function read(key) {
    try {
      var raw = window.localStorage.getItem(key);
      if (raw) { var v = JSON.parse(raw); mem[key] = v; return v; }
      return null;
    } catch (e) { return mem[key] || null; }
  }
  function write(key, value) {
    mem[key] = value;
    try { window.localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* modo privado o sin espacio */ }
  }
  function remove(key) {
    delete mem[key];
    try { window.localStorage.removeItem(key); } catch (e) { /* nada */ }
  }

  function randomChars(n) {
    var alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    var out = '';
    var buf = null;
    try {
      buf = new Uint8Array(n);
      (window.crypto || window.msCrypto).getRandomValues(buf);
    } catch (e) { buf = null; }
    for (var i = 0; i < n; i++) {
      var r = buf ? buf[i] : Math.floor(Math.random() * 256);
      out += alphabet.charAt(r % alphabet.length);
    }
    return out;
  }

  function post(url, body) {
    if (!url || typeof fetch !== 'function') return Promise.resolve(null);
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 8000) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined,
      keepalive: true
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      if (!res.ok) throw new Error('http ' + res.status);
      return res.json().catch(function () { return {}; });
    }).catch(function () {
      if (timer) clearTimeout(timer);
      return null;
    });
  }

  /* ---------- origen de la visita (UTM, QR de sucursal, link compartido) ---------- */
  var KEY_TRACK = 'vansspot.track.v1';
  var TRACK_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'src', 'sucursal', 'ref'];

  function captureTracking() {
    var found = {};
    try {
      var qs = new URLSearchParams(window.location.search);
      TRACK_KEYS.forEach(function (k) {
        var v = qs.get(k);
        if (v) found[k] = String(v).trim().slice(0, 80);
      });
    } catch (e) { /* navegador viejo */ }
    var saved = {};
    try { saved = JSON.parse(window.sessionStorage.getItem(KEY_TRACK) || '{}') || {}; } catch (e) { saved = mem[KEY_TRACK] || {}; }
    var merged = {};
    var k;
    for (k in saved) if (Object.prototype.hasOwnProperty.call(saved, k)) merged[k] = saved[k];
    for (k in found) if (Object.prototype.hasOwnProperty.call(found, k)) merged[k] = found[k];
    mem[KEY_TRACK] = merged;
    try { window.sessionStorage.setItem(KEY_TRACK, JSON.stringify(merged)); } catch (e) { /* nada */ }
    return merged;
  }
  var track = captureTracking();
  function tracking() {
    var o = {};
    for (var k in track) if (Object.prototype.hasOwnProperty.call(track, k)) o[k] = track[k];
    return o;
  }

  function current() { return read(KEY_LEAD); }

  function submit(data) {
    data = data || {};
    var name = String(data.name || '').trim();
    var email = String(data.email || '').trim();
    var age = parseInt(data.age, 10);
    var minAge = C.minAge || 13;
    var fail = function (code) { var e = new Error(code); e.code = code; return Promise.reject(e); };

    if (!name) return fail('name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return fail('email');
    if (!isFinite(age) || age < 1 || age > 120) return fail('age');
    if (age < minAge) return fail('underage');
    if (!data.consent) return fail('consent');

    var now = new Date().toISOString();
    var prev = current();
    var lead = {
      id: (prev && prev.email === email && prev.id) ? prev.id : 'ld_' + randomChars(10),
      name: name,
      email: email,
      age: age,
      lang: data.lang || 'es',
      consent: true,
      consentAt: now,
      marketingOptIn: !!data.marketingOptIn,
      country: data.country || (prev && prev.country) || null,
      createdAt: (prev && prev.email === email && prev.createdAt) || now,
      source: 'vans-spot',
      track: tracking(),
      synced: false
    };
    write(KEY_LEAD, lead);

    if (window.VS_API && typeof window.VS_API.lead === 'function') {
      try {
        Promise.resolve(window.VS_API.lead(lead)).then(function (res) {
          if (res && !res.demo) {
            var saved = current();
            if (saved && saved.id === lead.id) { saved.synced = true; write(KEY_LEAD, saved); }
          }
        }, function () { /* sin conexión */ });
      } catch (e) { /* nada */ }
    } else if (C.leadsEndpoint) {
      post(C.leadsEndpoint, lead).then(function (res) {
        if (res) {
          var saved = current();
          if (saved && saved.id === lead.id) { saved.synced = true; write(KEY_LEAD, saved); }
        }
      });
    }
    return Promise.resolve(lead);
  }

  function update(patch) {
    var lead = current();
    if (!lead) return null;
    for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) lead[k] = patch[k];
    write(KEY_LEAD, lead);
    return lead;
  }

  function forget() { remove(KEY_LEAD); }

  function demoCoupon(tier) {
    var tag = tier && tier.level ? 'N' + tier.level : String((tier && tier.discount) || '');
    return { code: 'DEMO-VANS' + tag + '-' + randomChars(4), level: tier && tier.level, discount: tier && tier.discount, demo: true };
  }

  function saveCoupon(lead, coupon, score) {
    var list = read(KEY_COUPONS) || [];
    list.push({ leadId: lead && lead.id, code: coupon.code, discount: coupon.discount, demo: coupon.demo, score: score, track: tracking(), at: new Date().toISOString() });
    write(KEY_COUPONS, list.slice(-50));
  }

  function issueCoupon(lead, tier, score) {
    if (!tier) return Promise.resolve(null);
    var finish = function (coupon) { saveCoupon(lead, coupon, score); return coupon; };
    if (C.couponEndpoint) {
      return post(C.couponEndpoint, { leadId: lead && lead.id, email: lead && lead.email, level: tier.level, discount: tier.discount, points: tier.points, score: score, track: tracking() })
        .then(function (res) {
          if (res && res.code) return finish({ code: String(res.code), level: tier.level, discount: res.discount || tier.discount, demo: false });
          return finish(demoCoupon(tier));
        });
    }
    return Promise.resolve(finish(demoCoupon(tier)));
  }

  function bestKey(levelId, vehicle) { return levelId + ':' + vehicle; }
  function best(levelId, vehicle) {
    var all = read(KEY_BEST) || {};
    return all[bestKey(levelId, vehicle)] || 0;
  }
  function saveBest(levelId, vehicle, score) {
    var all = read(KEY_BEST) || {};
    var k = bestKey(levelId, vehicle);
    if (!(score > (all[k] || 0))) return all[k] || 0;
    all[k] = Math.round(score);
    write(KEY_BEST, all);
    return all[k];
  }

  window.VS_Leads = {
    current: current,
    submit: submit,
    update: update,
    forget: forget,
    issueCoupon: issueCoupon,
    tracking: tracking,
    best: best,
    saveBest: saveBest
  };
})();
