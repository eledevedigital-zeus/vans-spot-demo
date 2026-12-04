/* VS_UI — pantallas, formulario, HUD, controles táctiles y popups de Vans Spot */
(function () {
  'use strict';

  var C = window.VS_CONFIG, I = window.VS_I18N, L = window.VS_Leads;
  var ui = null, cbs = {}, cur = '', initialized = false;
  var MENUS = ['lang', 'lead', 'country', 'city', 'rider', 'brief', 'pause', 'end', 'classics'];
  var secs = {};
  var isTouch = false;
  var copyTimer = null;

  var S = {
    lang: 'es',
    locale: 'es',
    lead: null,
    editing: false,
    form: { name: '', email: '', age: '', consent: false, optin: false },
    countryId: null,
    cityId: null,
    vehicle: 'skate',
    outfitId: C.outfits[0].id,
    seed: 0,
    levelId: null,
    runId: null,
    runPromise: null,
    simHints: false,
    gender: 'male',
    platform: false,
    platChosen: false,
    character: null,
    tilt: false,
    tiltMsg: '',
    end: null,
    lastScore: 0
  };

  /* ---------- utilidades ---------- */
  /* Variante regional según el país elegido: es-UY, es-MX, en-US (Argentina = es / en base). */
  function computeLocale() {
    var c = S.countryId;
    if (S.lang === 'es') return c === 'uy' ? 'es-UY' : (c === 'mx' ? 'es-MX' : 'es');
    return c === 'us' ? 'en-US' : 'en';
  }
  function t(key, vars) { return I.get(S.locale || S.lang, key, vars); }
  function h(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function loc(obj) { return obj && typeof obj === 'object' ? (obj[S.locale] || obj[S.lang] || obj.es || obj.en || '') : (obj || ''); }
  function $(sel, root) { return (root || ui).querySelector(sel); }
  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function fmt(n) { return Math.round(n).toLocaleString(S.locale && S.locale.indexOf('-') > 0 ? S.locale : (S.lang === 'es' ? 'es-AR' : 'en-US')); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }

  function storedLang() {
    var l = safe(function () { return window.localStorage.getItem('vansspot.lang'); });
    if (l === 'es' || l === 'en') return l;
    var n = (navigator.language || 'es').toLowerCase();
    return n.indexOf('es') === 0 ? 'es' : (n.indexOf('en') === 0 ? 'en' : (C.defaultLang || 'es'));
  }
  function setLang(l) {
    if (l !== 'es' && l !== 'en') return;
    S.lang = l;
    S.locale = computeLocale();
    I.lang = l;
    document.documentElement.lang = l;
    safe(function () { window.localStorage.setItem('vansspot.lang', l); });
  }

  /* ---------- rider aleatorio (respaldo si VS_Riders no existe) ---------- */
  function rng(seed) {
    var a = seed >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var x = a;
      x = Math.imul(x ^ (x >>> 15), x | 1);
      x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
      return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
    };
  }
  function fallbackSkater(seed, gender) {
    var r = rng(seed);
    var pick = function (a) { return a[Math.floor(r() * a.length)]; };
    return {
      id: 'skater-' + gender + '-' + seed, name: 'Skater', vehicle: 'skate', seed: seed, gender: gender,
      skin: pick(['#f1c8a5', '#e0a982', '#c68642', '#a06a45', '#7a4b2e', '#5a3622']),
      hair: pick(['#141414', '#3b2314', '#7a4a1e', '#c9a227', '#8a1c1c']), hairLong: gender === 'female',
      top: pick(['#d3202f', '#f2f2f2', '#1a1a1a', '#2b5db3', '#e0a21b', '#2f8f5b']),
      pants: pick(['#1b1b1f', '#2b3a55', '#5b6b4a', '#6b5a49', '#3a3a3a']),
      cap: pick(['#111111', '#f2f2f2', '#d3202f', null])
    };
  }
  function ensureChar() {
    if (S.vehicle === 'bmx') return C.characters.maligno;
    if (!S.character) {
      var ch = null;
      if (window.VS_Riders && typeof window.VS_Riders.randomSkater === 'function') {
        ch = safe(function () { return window.VS_Riders.randomSkater(S.seed, { gender: S.gender }); });
      }
      S.character = ch || fallbackSkater(S.seed, S.gender);
      S.character.gender = S.gender;
    }
    S.character.platform = S.platform;
    return S.character;
  }
  function setGender(g) {
    S.gender = g === 'female' ? 'female' : 'male';
    safe(function () { window.localStorage.setItem('vansspot.gender', S.gender); });
    if (!S.platChosen) S.platform = S.gender === 'female';
    S.character = null;
  }
  function setPlatform(on) {
    S.platform = !!on; S.platChosen = true;
    safe(function () { window.localStorage.setItem('vansspot.platform', S.platform ? '1' : '0'); });
    if (S.character) S.character.platform = S.platform;
  }
  function newSeed() { S.seed = Math.floor(Math.random() * 4294967295) + 1; S.character = null; }

  function selection() {
    var city = C.findCity(S.cityId);
    S.levelId = city ? city.levelId : null;
    return {
      lang: S.lang,
      lead: S.lead,
      countryId: S.countryId,
      cityId: S.cityId,
      levelId: city ? city.levelId : null,
      vehicle: S.vehicle,
      outfitId: S.outfitId,
      character: ensureChar()
    };
  }

  /* ---------- muletillas locales (sin repetir seguido) ---------- */
  var cheerLast = '', cheerT = 0;
  function cheer(kind, gap) {
    var now = Date.now();
    if (gap && now - cheerT < gap) return '';
    var list = I.cheers(S.locale || S.lang, kind || 'pop');
    if (!list || !list.length) return '';
    var pick = list[Math.floor(Math.random() * list.length)], tries = 0;
    while (pick === cheerLast && list.length > 1 && tries++ < 8) pick = list[Math.floor(Math.random() * list.length)];
    cheerLast = pick;
    if (gap) cheerT = now;
    return pick;
  }

  /* ---------- beneficios y carrera (VS_API) ---------- */
  /* Sitio vigente: el del nivel (level.site) si lo define; si no, el del país elegido. */
  function curSite() {
    var lv = window.VS_LEVELS && S.levelId ? window.VS_LEVELS[S.levelId] : null;
    if (lv && lv.site) {
      var host = String(lv.site).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      return { site: host, url: 'https://' + host + '/' };
    }
    var C = window.VS_CONFIG;
    if (C && C.siteFor) return C.siteFor(S.countryId);
    return { site: 'www.vans.com.ar', url: 'https://www.vans.com.ar/' };
  }
  function levelCheer() {
    var lv = window.VS_LEVELS && S.levelId ? window.VS_LEVELS[S.levelId] : null;
    return lv && lv.cheer ? loc(lv.cheer) : '';
  }
  function benefitName(b) {
    if (!b) return '';
    if (typeof b === 'string') return b;
    if (b.name) return typeof b.name === 'string' ? b.name : loc(b.name);
    if (b.es || b.en) return loc(b);
    return '';
  }
  function benefitDesc(b) { return b && b.desc ? (typeof b.desc === 'string' ? b.desc : loc(b.desc)) : ''; }
  function benefitByLevel(l) {
    for (var i = 0; i < C.couponTiers.length; i++) if (C.couponTiers[i].level === l) return C.couponTiers[i];
    return null;
  }
  function benefitByPoints(p) {
    for (var i = 0; i < C.couponTiers.length; i++) if (C.couponTiers[i].points === p) return C.couponTiers[i];
    return null;
  }
  function normBenefits(cfg) {
    var arr = cfg && (cfg.benefits || cfg.tiers || cfg.levels);
    if (!arr || !arr.length) return null;
    return arr.map(function (it, i) {
      var nm = it.name, ds = it.desc || it.description;
      if (!nm || typeof nm === 'string') nm = { es: it.name_es || nm || '', en: it.name_en || nm || it.name_es || '' };
      if (!ds || typeof ds === 'string') ds = { es: it.desc_es || ds || '', en: it.desc_en || ds || it.desc_es || '' };
      return { level: it.level || it.tier || i + 1, points: it.points || it.pts || 0, name: nm, desc: ds, url: it.url || it.link || '' };
    }).filter(function (b) { return b.points > 0; });
  }
  function applyCountry(id) {
    C.useCountry(id || 'ar');
    cache = {};
    var API = window.VS_API;
    if (!API || typeof API.config !== 'function') return;
    try {
      Promise.resolve(API.config(id || 'ar')).then(function (cfg) {
        var list = normBenefits(cfg);
        var site = cfg && cfg.country && cfg.country.site;
        if (list || (cfg && Array.isArray(cfg.tiers))) { C.setBenefits(id || 'ar', list || [], { site: site }); cache = {}; }
        if (cur === 'end' || cur === 'rider') render(cur);
      }, function () { /* modo demo */ });
    } catch (e) { /* nada */ }
  }
  /* lo que eligió para su personaje: se guarda en la ficha del jugador */
  function avatarData() {
    var ch = S.vehicle === 'bmx' ? null : S.character;
    return { gender: S.vehicle === 'bmx' ? 'maligno' : S.gender, sole: S.vehicle === 'bmx' ? null : (S.platform ? 'plataforma' : 'clasica'), shoe: S.outfitId, rider: ch ? String(ch.id || ch.seed || S.seed) : 'maligno' };
  }
  function startRun() {
    var API = window.VS_API;
    S.runId = null;
    if (API && typeof API.runStart === 'function') {
      S.runPromise = Promise.resolve(API.runStart({ email: S.lead && S.lead.email, country: S.countryId, levelId: S.levelId, vehicle: S.vehicle, avatar: avatarData() }))
        .then(function (r) { S.runId = (r && r.runId) || null; return r; }, function () { return null; });
    } else S.runPromise = Promise.resolve(null);
  }

  /* ---------- iconos y dibujos ---------- */
  var ICONS = {
    obelisk: '<path d="M20 42 22.5 12 24 5 25.5 12 28 42Z"/><path d="M15 42h18M17 38h14"/>',
    monument: '<path d="M18 42V16h12v26M14 42h20M20 16l4-9 4 9M24 7V3"/><path d="M18 24h12"/>',
    cabildo: '<path d="M6 42V26h36v16M6 26 24 18 42 26M20 18v-8h8v8M24 10V5M19 42v-8a5 5 0 0 1 10 0v8"/>',
    palace: '<path d="M16 42V20h16v22M19 20l5-9 5 9M24 11V4M12 42h24M20 28h8M20 35h8"/>',
    fingers: '<path d="M11 40V27M18 40V15M25 40V9M32 40V15M39 40V28" stroke-width="5" stroke-linecap="round"/><path d="M6 43h36"/>',
    lighthouse: '<path d="M19 42l2-24h6l2 24M20 18h8l-1-6h-6zM21.5 12V7h5v5M13 42h22M24 7V3M17 8l-5-2M31 8l5-2"/>',
    angel: '<path d="M20 42V20h8v22M15 42h18M24 20V13M24 13a3 3 0 1 0 0-6 3 3 0 0 0 0 6M13 11l7 4M35 11l-7 4"/>',
    cathedral: '<path d="M7 42V27h34v15M7 27l7-9h20l7 9M16 18V7M32 18V7M13 42h22M20 42v-7h8v7"/>',
    mountain: '<path d="M4 42 14 20l5 7 6-14 5 11 14 18Z"/>',
    bridge: '<path d="M9 42V10h4v32M35 42V10h4v32M11 10Q24 32 37 10M3 37Q7 26 11 14M37 14Q41 26 45 37M3 42h42"/>',
    skatepark: '<path d="M6 14v8a18 16 0 0 0 36 0v-8M3 14h10M35 14h10M14 41h20"/>',
    gate: '<path d="M10 42V6h4v36M34 42V6h4v36M12 6Q24 34 36 6M2 36Q8 30 12 26M36 26Q40 30 46 36M10 16h4M34 16h4M10 26h4M34 26h4M2 42h44"/>'
  };
  function icon(name) {
    return '<svg class="ico" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || ICONS.obelisk) + '</svg>';
  }

  function shoeSvg(o, plat) {
    var c = o.shoeColors, id = 'chk-' + o.id, hi = o.shoe === 'sk8-hi';
    var upperPath = hi
      ? 'M10 48V8Q10 4 16 4H40L43 25Q52 31 62 33Q86 36 106 40Q116 42 116 48Z'
      : 'M10 48V22Q10 18 16 18H38Q44 27 56 31Q80 36 106 40Q116 42 116 48Z';
    var fill = o.shoe === 'slip-on-checker' ? 'url(#' + id + ')' : c.upper;
    var defs = o.shoe === 'slip-on-checker'
      ? '<defs><pattern id="' + id + '" width="12" height="12" patternUnits="userSpaceOnUse"><rect width="12" height="12" fill="#fff"/><rect width="6" height="6" fill="#111"/><rect x="6" y="6" width="6" height="6" fill="#111"/></pattern></defs>'
      : '';
    var detail = '';
    if (o.shoe === 'old-skool') detail = '<path d="M20 42Q52 22 92 36" stroke="' + c.accent + '" stroke-width="5" fill="none" stroke-linecap="round"/>';
    if (o.shoe === 'knu-skool') detail = '<path d="M16 42Q50 20 98 38" stroke="' + c.accent + '" stroke-width="11" fill="none" stroke-linecap="round"/><path d="M38 18Q44 12 54 16" stroke="#333" stroke-width="5" fill="none" stroke-linecap="round"/>';
    if (o.shoe === 'sk8-hi') detail = '<path d="M20 42Q52 26 94 37" stroke="' + c.accent + '" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M12 14H40" stroke="' + c.accent + '" stroke-width="3"/>';
    var laces = '<path d="M46 29l6-5M54 32l6-5M62 34l6-5" stroke="#8a8a8a" stroke-width="2.4" stroke-linecap="round"/>';
    var sole = plat
      ? '<path d="M6 46H118Q122 46 122 54V60Q122 66 116 66H12Q6 66 6 60Z" fill="' + c.sole + '" stroke="#000" stroke-width="2"/><path d="M8 56H120" stroke="#cfc8b8" stroke-width="2"/>'
      : '<path d="M6 46H118Q122 46 122 52V54Q122 58 118 58H10Q6 58 6 54Z" fill="' + c.sole + '" stroke="#000" stroke-width="2"/><path d="M8 53H120" stroke="#cfc8b8" stroke-width="2"/>';
    return '<svg class="shoe" viewBox="0 0 124 ' + (plat ? 70 : 62) + '" aria-hidden="true">' + defs +
      '<path d="' + upperPath + '" fill="' + fill + '" stroke="#000" stroke-width="2" stroke-linejoin="round"/>' + detail + laces +
      sole + '</svg>';
  }

  function pick(c, keys, def) {
    for (var i = 0; i < keys.length; i++) if (c && c[keys[i]]) return c[keys[i]];
    return def;
  }
  function riderSvg(c, vehicle) {
    var fem = c && c.gender === 'female' && vehicle !== 'bmx';
    var skin = pick(c, ['skin', 'skinColor'], '#d9a77f');
    var top = pick(c, ['top', 'shirt', 'shirtColor'], '#d3202f');
    var pants = pick(c, ['pants', 'pantsColor'], '#222');
    var cap = pick(c, ['cap', 'hat', 'beanie', 'capColor'], null);
    var hair = pick(c, ['hair', 'hairColor'], '#222');
    var vh = vehicle === 'bmx'
      ? '<circle cx="14" cy="66" r="9" fill="none" stroke="#fff" stroke-width="3"/><circle cx="46" cy="66" r="9" fill="none" stroke="#fff" stroke-width="3"/><path d="M14 66 26 54H40L46 66M26 54l-2-6h-5M40 54l-2-10" stroke="#d3202f" stroke-width="3" fill="none" stroke-linecap="round"/>'
      : '<rect x="8" y="68" width="44" height="5" rx="2.5" fill="#f2f2f2"/><circle cx="16" cy="76" r="3" fill="#d3202f"/><circle cx="44" cy="76" r="3" fill="#d3202f"/>';
    return '<svg class="rider-fig" viewBox="0 0 60 82" aria-hidden="true">' + vh +
      (fem ? '<rect x="21" y="60" width="9" height="7" rx="2" fill="#fff" stroke="#000"/><rect x="30" y="60" width="9" height="7" rx="2" fill="#fff" stroke="#000"/>' : '') +
      '<rect x="22" y="40" width="7" height="22" rx="3" fill="' + pants + '"/><rect x="31" y="40" width="7" height="22" rx="3" fill="' + pants + '"/>' +
      '<rect x="19" y="22" width="22" height="22" rx="6" fill="' + top + '"/>' +
      '<circle cx="30" cy="14" r="8.5" fill="' + skin + '"/>' +
      (fem ? '<path d="M20 16Q17 30 22 34L25 22Z M40 16Q43 30 38 34L35 22Z" fill="' + hair + '"/>' : '') +
      (fem ? '<path d="M19 12a11 8 0 0 1 22 0z" fill="#fff"/><path d="M16 13H44" stroke="#111" stroke-width="3" stroke-linecap="round"/><path d="M22 6h4v3h-4zM30 4h4v3h-4zM26 9h4v3h-4zM34 9h4v3h-4z" fill="#111"/>' : cap ? '<path d="M21 13a9 9 0 0 1 18 0z" fill="' + cap + '"/><rect x="29" y="11" width="13" height="3.5" rx="1.7" fill="' + cap + '"/>' : '<path d="M21 12a9 9 0 0 1 18 0Q30 7 21 12z" fill="' + hair + '"/>') +
      '</svg>';
  }

  /* Logo oficial Vans Off The Wall (SVG de la marca, versión blanca para paneles oscuros). */
  function vansLogo() {
    return '<img class="vlogo" src="assets/brand/vans-off-the-wall-blanco.svg" alt="Vans Off The Wall" draggable="false">';
  }
  function brand(small) {
    return '<div class="brand' + (small ? ' small' : '') + '">' + vansLogo() + '</div>';
  }
  function backBtn(to) {
    return '<button type="button" class="back" data-act="back" data-to="' + to + '"><span aria-hidden="true">‹</span> ' + h(t('nav.back')) + '</button>';
  }

  /* ---------- render por pantalla ---------- */
  var R = {};

  R.lang = function () {
    return '<div class="panel center">' + brand(false) +
      '<h1 class="h1" tabindex="-1">' + h(I.get('es', 'lang.pick')) + '<small>' + h(I.get('en', 'lang.pickAlt')) + '</small></h1>' +
      '<div class="lang-row">' +
      '<button type="button" class="btn big" data-act="lang" data-v="es"><span class="lcode">ES</span> Español</button>' +
      '<button type="button" class="btn big" data-act="lang" data-v="en"><span class="lcode">EN</span> English</button>' +
      '</div></div>';
  };

  R.lead = function () {
    var lead = S.lead;
    if (lead && !S.editing) {
      return '<div class="panel center">' + backBtn('lang') + brand(true) +
        '<h1 class="h1" tabindex="-1">' + h(t('lead.welcomeBack', { name: lead.name })) + '</h1>' +
        '<p class="intro">' + h(t('lead.welcomeSub')) + '</p>' +
        '<div class="stack">' +
        '<button type="button" class="btn primary big" data-act="leadContinue">' + h(t('lead.continueAs', { name: lead.name })) + '</button>' +
        '<button type="button" class="btn ghost" data-act="notYou">' + h(t('lead.notYou')) + '</button>' +
        '</div></div>';
    }
    var f = S.form;
    var terms = '<a href="' + h(C.termsUrl) + '"' + (C.termsUrl !== '#' ? ' target="_blank" rel="noopener"' : '') + '>' + h(t('lead.terms')) + '</a>';
    var priv = '<a href="' + h(C.privacyUrl) + '"' + (C.privacyUrl !== '#' ? ' target="_blank" rel="noopener"' : '') + '>' + h(t('lead.privacy')) + '</a>';
    var consent = h(t('lead.consent', { terms: '{terms}', privacy: '{privacy}' })).replace('{terms}', terms).replace('{privacy}', priv);
    return '<form class="panel" id="lead-form" novalidate>' + backBtn('lang') + brand(true) +
      '<h1 class="h1" tabindex="-1">' + h(t('lead.title')) + '</h1>' +
      '<p class="intro">' + h(t('lead.intro')) + '</p>' +
      '<div class="field"><label for="f-name">' + h(t('lead.name')) + '</label>' +
      '<input id="f-name" name="name" type="text" autocomplete="name" maxlength="60" placeholder="' + h(t('lead.name.ph')) + '" value="' + h(f.name) + '" aria-describedby="e-name">' +
      '<div class="err" id="e-name" role="alert"></div></div>' +
      '<div class="field"><label for="f-email">' + h(t('lead.email')) + '</label>' +
      '<input id="f-email" name="email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" maxlength="120" placeholder="' + h(t('lead.email.ph')) + '" value="' + h(f.email) + '" aria-describedby="e-email">' +
      '<div class="err" id="e-email" role="alert"></div></div>' +
      '<div class="field"><label for="f-age">' + h(t('lead.age')) + '</label>' +
      '<input id="f-age" name="age" type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" maxlength="3" placeholder="' + h(t('lead.age.ph')) + '" value="' + h(f.age) + '" aria-describedby="e-age">' +
      '<div class="err" id="e-age" role="alert"></div></div>' +
      '<label class="check"><input type="checkbox" name="consent" id="f-consent"' + (f.consent ? ' checked' : '') + ' aria-describedby="e-consent"><span class="box" aria-hidden="true"></span><span class="ctext">' + consent + '</span></label>' +
      '<div class="err" id="e-consent" role="alert"></div>' +
      '<label class="check"><input type="checkbox" name="optin" id="f-optin"' + (f.optin ? ' checked' : '') + '><span class="box" aria-hidden="true"></span><span class="ctext">' + h(t('lead.optin')) + '</span></label>' +
      '<p class="note">' + h(t('lead.dataNote')) + '</p>' +
      '<div class="err" id="e-form" role="alert"></div>' +
      '<button type="submit" class="btn primary big" id="lead-submit">' + h(t('lead.submit')) + '</button>' +
      '</form>';
  };

  R.country = function () {
    var cards = C.countries.map(function (c) {
      var ready = c.cities.some(function (x) { return x.status === 'ready'; });
      return '<button type="button" class="card country" data-act="country" data-v="' + c.id + '">' +
        '<span class="flag flag-' + c.flag + '" aria-hidden="true"></span>' +
        '<span class="cname">' + h(loc(c.name)) + '</span>' +
        '<span class="csub">' + h(t('country.cities', { n: c.cities.length })) + '</span>' +
        '<span class="tag' + (ready ? ' ok' : '') + '">' + h(ready ? t('country.playable') : t('country.soon')) + '</span>' +
        '</button>';
    }).join('');
    return '<div class="panel wide">' + backBtn('lead') + brand(true) +
      '<h1 class="h1" tabindex="-1">' + h(t('country.title')) + '</h1>' +
      '<p class="intro">' + h(t('country.intro')) + '</p>' +
      '<div class="grid g4">' + cards + '</div>' +
      '<p class="note center-t">' + h(t('country.soonNote')) + '</p></div>';
  };

  R.city = function () {
    var country = C.findCountry(S.countryId) || C.countries[0];
    var cards = country.cities.map(function (c) {
      var ready = c.status === 'ready';
      return '<button type="button" class="card city' + (ready ? '' : ' locked') + '" data-act="city" data-v="' + c.id + '"' + (ready ? '' : ' aria-disabled="true" aria-label="' + h(loc(c.name) + ', ' + loc(c.landmark) + '. ' + t('city.locked')) + '"') + '>' +
        icon(c.icon) +
        '<span class="cname">' + h(loc(c.name)) + '</span>' +
        '<span class="csub">' + h(loc(c.landmark)) + '</span>' +
        '<span class="tag' + (ready ? ' ok' : '') + '">' + (ready ? '' : '<svg class="lock" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 7V5a4 4 0 0 1 8 0v2h1v8H3V7zm2 0h4V5a2 2 0 0 0-4 0z" fill="currentColor"/></svg> ') + h(ready ? t('city.ready') : t('city.soon')) + '</span>' +
        '</button>';
    }).join('');
    return '<div class="panel wide">' + backBtn('country') + brand(true) +
      '<h1 class="h1" tabindex="-1">' + h(t('city.title')) + ' <small class="inl">' + h(loc(country.name)) + '</small></h1>' +
      '<p class="intro">' + h(t('city.intro')) + '</p>' +
      '<div class="grid g3">' + cards + '</div></div>';
  };

  /* ---------- miniaturas 3D de las zapatillas (render en vivo con VS_Riders.buildShoe) ---------- */
  /* ---------- zapatilla moldeada en 3D con la foto del producto proyectada ---------- */
  var MOLD = { r: null, items: [], cache: {}, raf: 0, last: 0, failed: false };
  var SOLE_FRAC = { 'old-skool': 0.27, 'slip-on-checker': 0.3, 'sk8-hi': 0.17, 'knu-skool': 0.29 };
  function moldMarkup(o, plat) {
    return '<canvas class="shoe-cv" width="400" height="250" data-oid="' + h(o.id) + '" data-plat="' + (plat ? 1 : 0) + '" role="img" aria-label="' + h(o.id) + '"></canvas>';
  }
  /* Colores dominantes de la foto lateral (ya sin fondo) para pintar las vistas estimadas. */
  function lum255(r, g, b) { return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
  function cssRgb(a) { return 'rgb(' + Math.round(a[0]) + ',' + Math.round(a[1]) + ',' + Math.round(a[2]) + ')'; }
  function samplePhoto(cv) {
    var w = cv.width, hh = cv.height, d = cv.getContext('2d').getImageData(0, 0, w, hh).data;
    var avg = function (x0, x1, y0, y1, pred) {
      var r = 0, g = 0, b = 0, n = 0;
      for (var y = Math.floor(y0); y < y1; y++) for (var x = Math.floor(x0); x < x1; x++) {
        var i = (y * w + x) * 4;
        if (d[i + 3] < 220) continue;
        if (pred(lum255(d[i], d[i + 1], d[i + 2]))) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; }
      }
      return n > 20 ? [r / n, g / n, b / n] : null;
    };
    var dark = avg(w * 0.3, w * 0.7, hh * 0.12, hh * 0.5, function (l) { return l < 0.4; });
    var light = avg(w * 0.3, w * 0.7, hh * 0.12, hh * 0.5, function (l) { return l > 0.6; });
    var sole = avg(w * 0.2, w * 0.8, hh * 0.8, hh * 0.97, function (l) { return l > 0.6; });
    return { dark: cssRgb(dark || [20, 20, 22]), light: cssRgb(light || [240, 236, 225]), sole: cssRgb(sole || [244, 241, 234]) };
  }
  function rrect(g, x, y, w, h, r) {
    g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r);
    g.lineTo(x + w, y + h - r); g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h);
    g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
  }
  function paintSole(g, W, H, sy, col) {
    g.fillStyle = col.sole; g.fillRect(0, sy, W, H - sy);
    var gr = g.createLinearGradient(0, sy, 0, H); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,.18)');
    g.fillStyle = gr; g.fillRect(0, sy, W, H - sy);
    g.fillStyle = '#16161a'; g.fillRect(0, sy - H * 0.012, W, H * 0.026);          // línea negra del foxing (misma altura que en la foto lateral)
  }
  // Vista frontal estimada: capellada con el color dominante, puntera de goma, costuras, cordones o damero.
  function synthFront(o, cvp, lenX, hgt, soleF) {
    var S = 2600, W = Math.max(128, Math.round(lenX * S)), H = Math.max(96, Math.round(hgt * S));
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), col = samplePhoto(cvp), sy = H * (1 - soleF), laced = o.id !== 'slip-on-checker';
    g.fillStyle = col.dark; g.fillRect(0, 0, W, H);
    if (o.id === 'slip-on-checker') {
      var cell = H * 0.16;                                                          // mismo tamaño de cuadrado que en la foto lateral
      for (var yy = 0, r = 0; yy < sy; yy += cell, r++) for (var xx = -cell / 2, k = 0; xx < W; xx += cell, k++) {
        g.fillStyle = (r + k) % 2 ? col.light : col.dark; g.fillRect(xx, sy - yy - cell, cell, cell);
      }
    }
    // puntera de goma
    g.fillStyle = col.sole; rrect(g, W * 0.05, sy - H * 0.13, W * 0.9, H * 0.15, H * 0.07); g.fill();
    g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = Math.max(1, H * 0.008); g.stroke();
    // costura de la caña / empeine
    g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = Math.max(1, H * 0.007); g.setLineDash([H * 0.028, H * 0.022]);
    g.beginPath(); g.moveTo(W * 0.1, sy - H * 0.16); g.quadraticCurveTo(W * 0.5, sy - H * 0.34, W * 0.9, sy - H * 0.16); g.stroke();
    g.setLineDash([]);
    if (laced) {                                                                     // filas de cordones vistas de frente
      var rows = o.id === 'sk8-hi' ? 6 : 4, top = o.id === 'sk8-hi' ? H * 0.1 : sy - H * 0.5, bot = sy - H * 0.2;
      for (var i = 0; i < rows; i++) {
        var y = top + (bot - top) * (i / (rows - 1)), wv = W * (0.3 + 0.04 * (i / rows));
        g.fillStyle = 'rgba(0,0,0,.35)'; rrect(g, W / 2 - wv / 2, y + H * 0.012, wv, H * 0.05, H * 0.025); g.fill();
        g.fillStyle = '#f4f4f0'; rrect(g, W / 2 - wv / 2, y, wv, H * 0.05, H * 0.025); g.fill();
      }
    }
    paintSole(g, W, H, sy, col);
    return c;
  }
  // Talón estimado (cuando no hay foto trasera): contrafuerte, costura central y etiqueta roja.
  function synthBack(o, cvp, lenX, hgt, soleF) {
    var S = 2600, W = Math.max(128, Math.round(lenX * S)), H = Math.max(96, Math.round(hgt * S));
    var c = document.createElement('canvas'); c.width = W; c.height = H;
    var g = c.getContext('2d'), col = samplePhoto(cvp), sy = H * (1 - soleF);
    g.fillStyle = col.dark; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.5)'; g.lineWidth = Math.max(1, H * 0.007); g.setLineDash([H * 0.028, H * 0.022]);
    g.beginPath(); g.moveTo(W * 0.06, H * 0.1); g.lineTo(W * 0.94, H * 0.1); g.stroke();                       // borde del cuello
    g.beginPath(); g.moveTo(W / 2, H * 0.16); g.lineTo(W / 2, sy - H * 0.04); g.stroke();                       // costura central
    g.beginPath(); g.moveTo(W * 0.12, sy - H * 0.03); g.quadraticCurveTo(W / 2, sy - H * 0.3, W * 0.88, sy - H * 0.03); g.stroke();
    g.setLineDash([]);
    paintSole(g, W, H, sy, col);
    var th = (H - sy) * 0.58, ty = sy + (H - sy) * 0.18;                                                       // etiqueta roja
    g.fillStyle = '#d3202f'; rrect(g, W * 0.37, ty, W * 0.26, th, th * 0.18); g.fill();
    g.fillStyle = '#fff'; g.fillRect(W * 0.4, ty + th * 0.3, W * 0.2, th * 0.1); g.fillRect(W * 0.43, ty + th * 0.58, W * 0.14, th * 0.1);
    return c;
  }

  function moldRenderer() {
    if (MOLD.r) return MOLD.r;
    var T = window.THREE;
    var r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setPixelRatio(1); r.setSize(400, 250, false); r.setClearColor(0x000000, 0);
    if ('outputColorSpace' in r && T.SRGBColorSpace) r.outputColorSpace = T.SRGBColorSpace; else if (T.sRGBEncoding) r.outputEncoding = T.sRGBEncoding;
    MOLD.r = r;
    return r;
  }
  var tileCache = {};
  function loadTile(name) {
    if (!name) return Promise.resolve(null);
    if (!tileCache[name]) tileCache[name] = new Promise(function (res) {
      var im = new Image();
      im.onload = function () { res(im); };
      im.onerror = function () { res(null); };
      im.src = 'assets/ads/vistas/' + name + '.png';
    });
    return tileCache[name];
  }
  function viewsFor(o, plat) { var v = o.views; return v ? ((plat && v.f) ? v.f : v.m) : null; }
  function buildMold(o, plat, tiles) {
    var T = window.THREE, R3 = window.VS_Riders, cvp = photoCv[o.id];
    if (!T || !R3 || !R3.buildShoe || !cvp) throw new Error('sin datos');
    var g = R3.buildShoe(o.shoe, { detail: window.matchMedia && window.matchMedia('(pointer: coarse)').matches ? 'mid' : 'high', platform: !!plat, color: o.shoeColors.upper, accent: o.shoeColors.accent });
    g.updateMatrixWorld(true);
    var P = [], N = [], i;
    g.traverse(function (m) {
      if (!m.isMesh) return;
      var geo = m.geometry.clone();
      geo.applyMatrix4(m.matrixWorld);
      if (geo.index) geo = geo.toNonIndexed();
      var p = geo.attributes.position.array, n = geo.attributes.normal ? geo.attributes.normal.array : null;
      for (i = 0; i < p.length; i++) { P.push(p[i]); N.push(n ? n[i] : 0); }
      geo.dispose();
    });
    var cnt = P.length / 3, mnx = 1e9, mxx = -1e9, mny = 1e9, mxy = -1e9, mnz = 1e9, mxz = -1e9;
    for (i = 0; i < cnt; i++) {
      var x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (x < mnx) mnx = x; if (x > mxx) mxx = x; if (y < mny) mny = y; if (y > mxy) mxy = y; if (z < mnz) mnz = z; if (z > mxz) mxz = z;
    }
    var cx = (mnx + mxx) / 2, cz = (mnz + mxz) / 2, lenX = mxx - mnx, lenZ = mxz - mnz, hgt = mxy - mny;
    var W = cvp.width, H = cvp.height, pu = 6 / W, pv = 6 / H;
    var pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), uv = new Float32Array(cnt * 2), fy = new Float32Array(cnt);
    var uvB = new Float32Array(cnt * 2), uvT = new Float32Array(cnt * 2), uvU = new Float32Array(cnt * 2);
    for (i = 0; i < cnt; i++) {
      var px = P[i * 3], py = P[i * 3 + 1], pz = P[i * 3 + 2], fz = (pz - mnz) / lenZ, ffy = (py - mny) / hgt, fx = (px - mnx) / lenX;
      pos[i * 3] = px - cx; pos[i * 3 + 1] = py - mny; pos[i * 3 + 2] = pz - cz;
      nor[i * 3] = N[i * 3]; nor[i * 3 + 1] = N[i * 3 + 1]; nor[i * 3 + 2] = N[i * 3 + 2];
      // lateral: u por z (punta a la derecha), v por altura
      uv[i * 2] = pu + fz * (1 - 2 * pu); uv[i * 2 + 1] = pv + ffy * (1 - 2 * pv);
      // arriba: punta hacia abajo de la imagen; suela: igual pero espejada en x; atrás: visto desde el talón
      uvT[i * 2] = fx; uvT[i * 2 + 1] = 1 - fz;
      uvU[i * 2] = 1 - fx; uvU[i * 2 + 1] = 1 - fz;
      uvB[i * 2] = 1 - fx; uvB[i * 2 + 1] = ffy;
      fy[i] = ffy;
    }
    var geoM = new T.BufferGeometry();
    geoM.setAttribute('position', new T.BufferAttribute(pos, 3));
    geoM.setAttribute('normal', new T.BufferAttribute(nor, 3));
    geoM.setAttribute('uv', new T.BufferAttribute(uv, 2));
    geoM.setAttribute('tuv', new T.BufferAttribute(uv, 2));
    geoM.setAttribute('uvB', new T.BufferAttribute(uvB, 2));
    geoM.setAttribute('uvT', new T.BufferAttribute(uvT, 2));
    geoM.setAttribute('uvU', new T.BufferAttribute(uvU, 2));
    geoM.setAttribute('fy', new T.BufferAttribute(fy, 1));
    var texs = [];
    var mkTex = function (src) {
      var t = new T.Texture(src);
      if (src instanceof HTMLCanvasElement || src instanceof HTMLImageElement) t.needsUpdate = true;
      if (T.SRGBColorSpace) t.colorSpace = T.SRGBColorSpace; else if (T.sRGBEncoding) t.encoding = T.sRGBEncoding;
      t.anisotropy = 4;
      texs.push(t);
      return t;
    };
    var blank = document.createElement('canvas'); blank.width = blank.height = 2;
    var tex = new T.CanvasTexture(cvp);
    if (T.SRGBColorSpace) tex.colorSpace = T.SRGBColorSpace; else if (T.sRGBEncoding) tex.encoding = T.sRGBEncoding;
    tex.anisotropy = 4; texs.push(tex);
    var soleF = (SOLE_FRAC[o.id] || 0.27) * (plat ? 0.85 : 1);
    var tF = mkTex(synthFront(o, cvp, lenX, hgt, soleF));
    var tB = mkTex(tiles && tiles.back || synthBack(o, cvp, lenX, hgt, soleF)), tT = mkTex(tiles && tiles.top || blank), tU = mkTex(tiles && tiles.sole || blank);
    var hasF = 1, hasB = 1, hasT = tiles && tiles.top ? 1 : 0, hasU = tiles && tiles.sole ? 1 : 0;
    var mat = new T.MeshStandardMaterial({ map: tex, roughness: 0.72, metalness: 0 });
    mat.onBeforeCompile = function (sh) {
      sh.uniforms.soleF = { value: soleF };
      sh.uniforms.texB = { value: tB }; sh.uniforms.texT = { value: tT }; sh.uniforms.texU = { value: tU };
      sh.uniforms.texF = { value: tF }; sh.uniforms.hasF = { value: hasF }; sh.uniforms.hasB = { value: hasB }; sh.uniforms.hasT = { value: hasT }; sh.uniforms.hasU = { value: hasU };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec2 tuv;\nattribute vec2 uvB;\nattribute vec2 uvT;\nattribute vec2 uvU;\nattribute float fy;\nvarying vec2 vTuv;\nvarying vec2 vUvB;\nvarying vec2 vUvT;\nvarying vec2 vUvU;\nvarying float vFy;\nvarying vec3 vN;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTuv = tuv; vUvB = uvB; vUvT = uvT; vUvU = uvU; vFy = fy; vN = normal;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vTuv;\nvarying vec2 vUvB;\nvarying vec2 vUvT;\nvarying vec2 vUvU;\nvarying float vFy;\nvarying vec3 vN;\nuniform sampler2D texF;\nuniform sampler2D texB;\nuniform sampler2D texT;\nuniform sampler2D texU;\nuniform float hasF;\nuniform float hasB;\nuniform float hasT;\nuniform float hasU;\nuniform float soleF;')
        .replace('#include <map_fragment>',
          'vec4 cs = texture2D(map, vTuv);\n' +
          'vec4 cf = texture2D(texF, vUvB);\n' +
          'vec4 cb = texture2D(texB, vUvB);\n' +
          'vec4 ct = texture2D(texT, vUvT);\n' +
          'vec4 cu = texture2D(texU, vUvU);\n' +
          'float soleK = 1.0 - smoothstep(soleF - 0.04, soleF + 0.04, vFy);\n' +
          'vec3 baseC = mix(vec3(0.05), vec3(0.8), soleK);\n' +
          'vec3 nn = normalize(vN);\n' +
          'float wS = pow(abs(nn.x), 4.0), wF = pow(max(nn.z, 0.0), 4.0), wB = pow(max(-nn.z, 0.0), 4.0), wT = pow(max(nn.y, 0.0), 4.0), wU = pow(max(-nn.y, 0.0), 4.0);\n' +
          'float aS = cs.a, aF = cf.a * hasF, aB = cb.a * hasB, aT = ct.a * hasT, aU = cu.a * hasU;\n' +
          'vec3 col = wS * (aS * cs.rgb + (1.0 - aS) * baseC) + wF * (aF * cf.rgb + (1.0 - aF) * baseC) + wB * (aB * cb.rgb + (1.0 - aB) * baseC) + wT * (aT * ct.rgb + (1.0 - aT) * baseC) + wU * (aU * cu.rgb + (1.0 - aU) * baseC);\n' +
          'col /= (wS + wF + wB + wT + wU + 0.0001);\n' +
          'diffuseColor.rgb *= col;');
    };
    var mesh = new T.Mesh(geoM, mat);
    var pivot = new T.Group();
    // con los modelos aprobados (js/render/shoe-*.js) se ve el modelo mismo, sin proyectarle la foto
    if (window.VS_Shoe) { g.position.x -= cx; g.position.y -= mny; g.position.z -= cz; pivot.add(g); } else pivot.add(mesh);
    var scene = new T.Scene();
    scene.add(pivot);
    // sombra de contacto
    var sc = document.createElement('canvas'); sc.width = sc.height = 128;
    var sg = sc.getContext('2d'), gr = sg.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(0,0,0,.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    var stex = new T.CanvasTexture(sc);
    var shadow = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: stex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2; shadow.position.y = -0.002; shadow.scale.set(lenZ * 1.45, lenZ * 0.8, 1);
    scene.add(shadow);
    scene.add(new T.HemisphereLight(0xffffff, 0x8c8f99, 1.15));
    var key = new T.DirectionalLight(0xfff3e0, 2.1); key.position.set(-0.6, 1.4, 1.2); scene.add(key);
    var rim = new T.DirectionalLight(0xb8ccff, 1.3); rim.position.set(1.2, 0.8, -1.4); scene.add(rim);
    var fill = new T.DirectionalLight(0xffffff, 0.6); fill.position.set(0.8, 0.3, 1.2); scene.add(fill);
    var cam = new T.PerspectiveCamera(24, 400 / 250, 0.01, 10);
    var d = Math.max(lenZ, hgt * 1.7) * 1.32 / 0.683;
    cam.position.set(0, hgt * 0.5 + d * 0.2, d);
    cam.lookAt(0, hgt * 0.42, 0);
    return { scene: scene, cam: cam, pivot: pivot, geo: geoM, mat: mat, tex: tex, texs: texs, stex: stex, shadow: shadow, ang: Math.PI / 2 - 0.55 };
  }
  function moldDispose(m) {
    safe(function () { m.geo.dispose(); m.mat.dispose(); m.texs.forEach(function (t) { t.dispose(); }); m.stex.dispose(); m.shadow.geometry.dispose(); m.shadow.material.dispose(); });
  }
  function moldFallback() {
    MOLD.failed = true;
    ui.querySelectorAll('canvas.shoe-cv').forEach(function (cv) {
      var w = cv.parentNode, id = cv.getAttribute('data-oid');
      if (photos[id]) w.innerHTML = spinHtml(photos[id]);
    });
    moldStop(true);
  }
  function moldStop(full) {
    if (MOLD.raf) { cancelAnimationFrame(MOLD.raf); MOLD.raf = 0; }
    if (!full) return;
    Object.keys(MOLD.cache).forEach(function (k) { moldDispose(MOLD.cache[k]); });
    MOLD.cache = {}; MOLD.items = [];
    if (MOLD.r) { safe(function () { MOLD.r.dispose(); if (MOLD.r.forceContextLoss) MOLD.r.forceContextLoss(); }); MOLD.r = null; }
  }
  function moldLoop(ts) {
    if (cur !== 'rider' || !MOLD.items.length) { MOLD.raf = 0; return; }
    MOLD.raf = requestAnimationFrame(moldLoop);
    if (ts - MOLD.last < 33) return;
    var dt = MOLD.last ? Math.min(0.06, (ts - MOLD.last) / 1000) : 0.033;
    MOLD.last = ts;
    var reduce = safe(function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; });
    try {
      MOLD.items.forEach(function (it) {
        if (!it.cv.isConnected) return;
        var sel = it.cv.closest('.card') && it.cv.closest('.card').classList.contains('sel');
        if (MOLD.fixed != null) it.m.ang = MOLD.fixed;
        else if (!reduce) it.m.ang += dt * (Math.PI * 2 / (sel ? 5.5 : 9));
        it.m.pivot.rotation.y = it.m.ang;
        MOLD.r.render(it.m.scene, it.m.cam);
        it.ctx.clearRect(0, 0, 400, 250);
        it.ctx.drawImage(MOLD.r.domElement, 0, 0);
      });
    } catch (e) { moldFallback(); }
  }
  function moldAttach() {
    if (MOLD.failed || !ui) return;
    var cvs = [].slice.call(ui.querySelectorAll('canvas.shoe-cv'));
    if (!cvs.length) return;
    try { moldRenderer(); } catch (e) { moldFallback(); return; }
    Promise.all(cvs.map(function (cv) {
      var id = cv.getAttribute('data-oid'), plat = cv.getAttribute('data-plat') === '1', o = C.findOutfit(id), k = id + (plat ? ':p' : '');
      if (MOLD.cache[k]) return null;
      var v = viewsFor(o, plat) || {};
      return Promise.all([loadTile(v.top), loadTile(v.sole), loadTile(v.back)]).then(function (tl) {
        if (!MOLD.cache[k] && MOLD.r) MOLD.cache[k] = buildMold(o, plat, { top: tl[0], sole: tl[1], back: tl[2] });
      });
    })).then(function () {
      if (cur !== 'rider' || !MOLD.r) return;
      MOLD.items = [];
      [].slice.call(ui.querySelectorAll('canvas.shoe-cv')).forEach(function (cv) {
        var k = cv.getAttribute('data-oid') + (cv.getAttribute('data-plat') === '1' ? ':p' : '');
        if (MOLD.cache[k]) MOLD.items.push({ cv: cv, ctx: cv.getContext('2d'), m: MOLD.cache[k] });
      });
      if (MOLD.items.length && !MOLD.raf) { MOLD.last = 0; MOLD.raf = requestAnimationFrame(moldLoop); }
    }).catch(function () { moldFallback(); });
  }

  var thumbs = {}, thumbPending = [], thumbTimer = null, thumbsFailed = false;
  function thumbKey(o, plat) { return o.id + (plat ? ':p' : '') + ':' + o.shoeColors.upper + o.shoeColors.accent; }
  /* ---------- fotos reales del producto (se les quita el fondo beige en el navegador) ---------- */
  var photos = {}, photoCv = {}, photoFail = {}, photoBusy = {};
  // plato giratorio CSS 3D: cara frontal = foto, cara trasera = la misma foto espejada
  function spinHtml(url) {
    return '<span class="spin"><img class="face front" alt="" src="' + url + '"><img class="face back" alt="" src="' + url + '"></span>';
  }
  function processPhoto(src, flip) {
    return new Promise(function (resolve, reject) {
      var im = new Image();
      im.onerror = function () { reject(new Error('img')); };
      im.onload = function () {
        try {
          var w = im.naturalWidth, hh = im.naturalHeight;
          var cv = document.createElement('canvas'); cv.width = w; cv.height = hh;
          var g = cv.getContext('2d', { willReadFrequently: true });
          g.drawImage(im, 0, 0);
          var id = g.getImageData(0, 0, w, hh), px = id.data, N = w * hh, i, x, y;
          // color de fondo = promedio de las cuatro esquinas
          var br = 0, bg = 0, bb = 0, n = 0, cs = [[0, 0], [w - 6, 0], [0, hh - 6], [w - 6, hh - 6]];
          cs.forEach(function (c) {
            for (y = c[1]; y < c[1] + 6; y++) for (x = c[0]; x < c[0] + 6; x++) { var o = (y * w + x) * 4; br += px[o]; bg += px[o + 1]; bb += px[o + 2]; n++; }
          });
          br /= n; bg /= n; bb /= n;
          var T1 = 6, T2 = 12;
          var dist = function (p) { var dr = px[p] - br, dg = px[p + 1] - bg, db = px[p + 2] - bb; return Math.sqrt(dr * dr + dg * dg + db * db); };
          var seen = new Uint8Array(N), stack = new Int32Array(N), sp = 0;
          // pasa si es casi el color del fondo, o si es una sombra beige (más oscura y con tinte cálido) pegada al fondo
          var okPx = function (p) {
            var dd = dist(p);
            if (dd < T2) return true;
            var r = px[p], g2 = px[p + 1], b2 = px[p + 2];
            return r - b2 >= 6 && r >= g2 && g2 >= b2 && dd < 70 && r <= br + 2;
          };
          var push = function (idx) { if (!seen[idx] && okPx(idx * 4)) { seen[idx] = 1; stack[sp++] = idx; } };
          for (x = 0; x < w; x++) { push(x); push((hh - 1) * w + x); }
          for (y = 0; y < hh; y++) { push(y * w); push(y * w + w - 1); }
          while (sp) {
            i = stack[--sp];
            var p = i * 4, d = dist(p), a = d <= T1 ? 0 : (d < T2 ? (d - T1) / (T2 - T1) : 0);
            if (a > 0) {
              // quita el aporte del fondo en los bordes suavizados
              px[p] = clamp((px[p] - br * (1 - a)) / a, 0, 255); px[p + 1] = clamp((px[p + 1] - bg * (1 - a)) / a, 0, 255); px[p + 2] = clamp((px[p + 2] - bb * (1 - a)) / a, 0, 255);
            }
            px[p + 3] = Math.round(a * 255);
            x = i % w; y = (i - x) / w;
            if (x > 0) push(i - 1);
            if (x < w - 1) push(i + 1);
            if (y > 0) push(i - w);
            if (y < hh - 1) push(i + w);
          }
          g.putImageData(id, 0, 0);
          // recorte al contenido
          var x0 = w, x1 = 0, y0 = hh, y1 = 0;
          for (y = 0; y < hh; y++) for (x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3] > 20) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (x1 <= x0 || y1 <= y0) throw new Error('vacío');
          var pad = 6; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(hh - 1, y1 + pad);
          var out = document.createElement('canvas'); out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
          var octx = out.getContext('2d');
          if (flip) { octx.translate(out.width, 0); octx.scale(-1, 1); }
          octx.drawImage(cv, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
          resolve({ url: out.toDataURL('image/png'), cv: out });
        } catch (e) { reject(e); }
      };
      im.src = src;
    });
  }
  function queuePhoto(o) {
    if (photoBusy[o.id] || photos[o.id] || photoFail[o.id] || !o.photo) return;
    photoBusy[o.id] = true;
    processPhoto(o.photo, o.photoFlip).then(function (res) {
      var url = res.url;
      photos[o.id] = url; photoCv[o.id] = res.cv; photoBusy[o.id] = false;
      ui.querySelectorAll('[data-shoeid="' + o.id + '"]').forEach(function (el) {
        if (el.classList.contains('mini')) el.innerHTML = '<img class="shoe3d photo" alt="" src="' + url + '">';
        else el.innerHTML = MOLD.failed ? spinHtml(url) : moldMarkup(o, el.getAttribute('data-plat') === '1');
      });
      if (cur === 'rider') moldAttach();
    }, function () {
      photoFail[o.id] = true; photoBusy[o.id] = false;
      if (cur === 'rider') render('rider');
    });
  }
  function photoBlock(o) {
    queuePhoto(o);
    return '<span class="shoewrap mini" data-shoeid="' + h(o.id) + '">' + (photos[o.id] ? '<img class="shoe3d photo" alt="" src="' + photos[o.id] + '">' : '') + '</span>';
  }

  var thumbs = {}, thumbPending = [], thumbTimer = null, thumbsFailed = false;
  function thumbKey(o, plat) { return o.id + (plat ? ':p' : '') + ':' + o.shoeColors.upper + o.shoeColors.accent; }
  function shoeBlock(o, plat) {
    var k = thumbKey(o, plat);
    if (photos[o.id]) return '<span class="shoewrap" data-plat="' + (plat ? 1 : 0) + '" data-shoeid="' + h(o.id) + '">' + (MOLD.failed ? spinHtml(photos[o.id]) : moldMarkup(o, plat)) + '</span>';
    if (o.photo && !photoFail[o.id]) { queuePhoto(o); return '<span class="shoewrap" data-plat="' + (plat ? 1 : 0) + '" data-shoeid="' + h(o.id) + '">' + shoeSvg(o, plat) + '</span>'; }
    if (thumbs[k]) return '<span class="shoewrap" data-shoek="' + h(k) + '"><img class="shoe3d" alt="" src="' + thumbs[k] + '"></span>';
    if (!thumbsFailed) {
      if (!thumbPending.some(function (p) { return p.k === k; })) thumbPending.push({ k: k, o: o, plat: plat });
      if (!thumbTimer) thumbTimer = setTimeout(makeThumbs, 40);
    }
    return '<span class="shoewrap" data-shoek="' + h(k) + '">' + shoeSvg(o, plat) + '</span>';
  }
  function makeThumbs() {
    thumbTimer = null;
    var list = thumbPending.splice(0);
    if (!list.length) return;
    var T = window.THREE, R3 = window.VS_Riders, r = null;
    if (!T || !R3 || typeof R3.buildShoe !== 'function') { thumbsFailed = true; return; }
    try {
      var cv = document.createElement('canvas');
      cv.width = 480; cv.height = 300;
      r = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true, preserveDrawingBuffer: true });
      r.setPixelRatio(1); r.setSize(480, 300, false); r.setClearColor(0x000000, 0);
      if ('outputColorSpace' in r && T.SRGBColorSpace) r.outputColorSpace = T.SRGBColorSpace;
      else if (T.sRGBEncoding) r.outputEncoding = T.sRGBEncoding;
      list.forEach(function (it) {
        var scene = new T.Scene();
        scene.add(new T.HemisphereLight(0xffffff, 0x8a93a6, 0.95));
        var sun = new T.DirectionalLight(0xfff1dc, 1.7); sun.position.set(-1.2, 1.8, 1.0); scene.add(sun);
        var fill = new T.DirectionalLight(0xbcd0ff, 0.6); fill.position.set(1, 0.4, -1); scene.add(fill);
        var rim = new T.DirectionalLight(0xffffff, 0.9); rim.position.set(0.2, 1.2, -1.6); scene.add(rim);
        var front = new T.DirectionalLight(0xffffff, 0.5); front.position.set(-0.4, 0.5, 1.8); scene.add(front);
        var shoe = R3.buildShoe(it.o.shoe, { platform: !!it.plat, color: it.o.shoeColors.upper, accent: it.o.shoeColors.accent, scale: 1, detail: 'high' });
        scene.add(shoe);
        var box = new T.Box3().setFromObject(shoe), sph = box.getBoundingSphere(new T.Sphere()), cam = new T.PerspectiveCamera(24, 480 / 300, 0.01, 20);
        var dir = new T.Vector3(-0.82, 0.46, 0.88).normalize();
        var dist = sph.radius / Math.sin(24 * Math.PI / 360) * 0.92;
        cam.position.copy(sph.center).addScaledVector(dir, dist);
        cam.lookAt(sph.center);
        r.render(scene, cam);
        thumbs[it.k] = cv.toDataURL('image/png');
        ui.querySelectorAll('[data-shoek="' + it.k + '"]').forEach(function (el) { el.innerHTML = '<img class="shoe3d" alt="" src="' + thumbs[it.k] + '">'; });
      });
    } catch (e) { thumbsFailed = true; }
    safe(function () { if (r) { r.dispose(); if (r.forceContextLoss) r.forceContextLoss(); } });
  }

  /* ---------- plato giratorio 3D del personaje (render en vivo) ---------- */
  var TT = { r: null, canvas: null, scene: null, cam: null, rider: null, raf: 0, key: '', ang: 0.6, last: 0, failed: false };
  function ttDisposeRider() {
    if (TT.rider) { safe(function () { TT.scene.remove(TT.rider.root); TT.rider.dispose(); }); TT.rider = null; }
  }
  function ttStop(full) {
    if (TT.raf) { cancelAnimationFrame(TT.raf); TT.raf = 0; }
    if (!full) return;
    ttDisposeRider();
    if (TT.r) { safe(function () { TT.r.dispose(); if (TT.r.forceContextLoss) TT.r.forceContextLoss(); }); }
    TT.r = null; TT.canvas = null; TT.scene = null; TT.key = '';
  }
  function ttLoop(ts) {
    if (cur !== 'rider' || !TT.rider) { TT.raf = 0; return; }
    TT.raf = requestAnimationFrame(ttLoop);
    if (ts - TT.last < 32) return;
    var dt = TT.last ? Math.min(0.05, (ts - TT.last) / 1000) : 0.033;
    TT.last = ts;
    var reduce = safe(function () { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; });
    if (!reduce) TT.ang += dt * 0.7;
    try {
      TT.rider.update({ x: 0, y: 0, z: 0, heading: TT.ang, speed: 0, vy: 0, pitch: 0, lean: 0, grounded: true, surface: 'plaza', grinding: null, manual: false, trick: null, spin: 0, bail: 0 }, dt);
      TT.r.render(TT.scene, TT.cam);
    } catch (e) { TT.failed = true; ttStop(true); var host = $('#tt-host'); if (host) host.innerHTML = riderSvg(ensureChar(), S.vehicle); }
  }
  function ttAttach() {
    var host = $('#tt-host');
    if (!host || TT.failed) return;
    var T = window.THREE, R3 = window.VS_Riders;
    if (!T || !R3 || typeof R3.create !== 'function') { TT.failed = true; return; }
    try {
      if (!TT.r) {
        var cv = document.createElement('canvas'); cv.className = 'tt-canvas'; cv.setAttribute('aria-hidden', 'true');
        var r = new T.WebGLRenderer({ canvas: cv, alpha: true, antialias: true });
        r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.setSize(200, 250, false); r.setClearColor(0x000000, 0);
        if ('outputColorSpace' in r && T.SRGBColorSpace) r.outputColorSpace = T.SRGBColorSpace; else if (T.sRGBEncoding) r.outputEncoding = T.sRGBEncoding;
        r.toneMapping = T.ACESFilmicToneMapping; r.toneMappingExposure = 1.1;
        var sc = new T.Scene();
        sc.add(new T.HemisphereLight(0xffffff, 0x7d8697, 0.9));
        var key = new T.DirectionalLight(0xfff0d8, 1.8); key.position.set(-2, 3.5, 3); sc.add(key);
        var rim = new T.DirectionalLight(0xaec8ff, 1.0); rim.position.set(2.5, 2, -3); sc.add(rim);
        var cam = new T.PerspectiveCamera(30, 200 / 250, 0.1, 40);
        cam.position.set(0, 1.12, 4.6); cam.lookAt(0, 0.88, 0);
        TT.r = r; TT.canvas = cv; TT.scene = sc; TT.cam = cam;
      }
      host.innerHTML = '';
      host.appendChild(TT.canvas);
      var ch = ensureChar();
      var key2 = [S.vehicle, S.gender, S.platform ? 'p' : 's', S.outfitId, ch && (ch.id || ch.seed)].join('|');
      if (key2 !== TT.key || !TT.rider) {
        ttDisposeRider();
        TT.rider = R3.create(TT.scene, { vehicle: S.vehicle, outfitId: S.outfitId, character: ch, helmet: false });
        TT.key = key2;
      }
      if (!TT.raf) { TT.last = 0; TT.raf = requestAnimationFrame(ttLoop); }
    } catch (e) {
      TT.failed = true; ttStop(true);
      host.innerHTML = riderSvg(ensureChar(), S.vehicle);
    }
  }

  /* ---------- trucos por vehículo ---------- */
  var TRICKS = {
    skate: { x: 'Kickflip', xu: 'Varial kickflip', xd: 'Tre flip', c: 'Heelflip', z: 'Pop shove-it', hold: 'Grab indy', manual: 'Manual', rail: '50-50 / Boardslide' },
    bmx: { x: 'Barspin', xu: 'Superman', xd: 'No-hander', c: 'Tailwhip', z: 'X-up', hold: 'No-footer', manual: 'Manual', rail: 'Peg grind' }
  };

  function helpHtml() {
    var rows = isTouch
      ? [['help.t.joy', 'help.t.joy.d'], ['help.t.jump', 'help.t.jump.d'], ['help.t.trick', 'help.t.trick.d'], ['help.t.tilt', 'help.t.tilt.d']]
      : [['help.kb.move', 'help.kb.move.d'], ['help.kb.jump', 'help.kb.jump.d'], ['help.kb.trick', 'help.kb.trick.d'], ['help.kb.pause', 'help.kb.pause.d']];
    return '<div class="help"><h2 class="h2">' + h(t('help.title')) + '</h2><dl>' +
      rows.map(function (r) { return '<div><dt>' + h(t(r[0])) + '</dt><dd>' + h(t(r[1])) + '</dd></div>'; }).join('') +
      '</dl><p class="note">' + h(t('help.tip')) + '</p></div>';
  }

  function slotsHtml(cls) {
    return '<div class="slots ' + (cls || '') + '" aria-hidden="true"><span>V</span><span>A</span><span>N</span><span>S</span></div>';
  }

  R.rider = function () {
    var ch = ensureChar();
    var bmx = S.vehicle === 'bmx';
    var fem = !bmx && S.gender === 'female', plat = !bmx && S.platform;
    var outfits = C.outfits.map(function (o) {
      var sel = o.id === S.outfitId;
      return '<button type="button" class="card outfit' + (sel ? ' sel' : '') + '" role="radio" aria-checked="' + sel + '" data-act="outfit" data-v="' + o.id + '">' +
        shoeBlock(o, plat) +
        '<span class="cname">' + h(plat ? t('outfit.f.' + o.id) : loc(o.name)) + '</span>' +
        (o.tag ? '<span class="ptag">' + h(loc(plat ? o.tagF : o.tag)) + '</span>' : '') +
        '<span class="dots" aria-hidden="true"><i style="background:' + o.clothes.top + '"></i><i style="background:' + o.clothes.pants + '"></i><i style="background:' + o.clothes.cap + '"></i></span>' +
        '</button>';
    }).join('');
    var cur_o = C.findOutfit(S.outfitId), capTxt = loc(plat ? cur_o.infoF : cur_o.info);
    var seg = bmx ? '' : '<div class="optrow"><span class="optlbl">' + h(t('rider.who')) + '</span><div class="seg" role="radiogroup" aria-label="' + h(t('rider.who')) + '">' +
      '<button type="button" role="radio" aria-checked="' + fem + '" data-act="gender" data-v="female">' + h(t('rider.female')) + '</button>' +
      '<button type="button" role="radio" aria-checked="' + !fem + '" data-act="gender" data-v="male">' + h(t('rider.male')) + '</button></div></div>' +
      '<div class="optrow"><span class="optlbl">' + h(t('rider.sole')) + '</span><div class="seg" role="radiogroup" aria-label="' + h(t('rider.sole')) + '">' +
      '<button type="button" role="radio" aria-checked="' + !plat + '" data-act="sole" data-v="std">' + h(t('rider.soleStd')) + '</button>' +
      '<button type="button" role="radio" aria-checked="' + plat + '" data-act="sole" data-v="plat">' + h(t('rider.solePlat')) + '</button></div></div>';
    return '<div class="panel wide">' + backBtn('city') + brand(true) +
      '<h1 class="h1" tabindex="-1">' + h(t('rider.title')) + '</h1>' +
      '<p class="mission-line">' + h(t('mission.short')) + '</p>' +
      '<h2 class="h2">' + h(t('rider.discipline')) + '</h2>' +
      '<div class="grid g2" role="radiogroup" aria-label="' + h(t('rider.discipline')) + '">' +
      '<button type="button" class="card disc' + (bmx ? '' : ' sel') + '" role="radio" aria-checked="' + !bmx + '" data-act="vehicle" data-v="skate"><span class="cname">' + h(t('rider.skate')) + '</span><span class="csub">' + h(t('rider.skateDesc')) + '</span></button>' +
      '<button type="button" class="card disc' + (bmx ? ' sel' : '') + '" role="radio" aria-checked="' + bmx + '" data-act="vehicle" data-v="bmx"><span class="cname">' + h(t('rider.bmx')) + '</span><span class="csub">' + h(t('rider.bmxDesc')) + '</span></button>' +
      '</div>' +
      '<div class="rider-card"><div class="tt-host" id="tt-host">' + riderSvg(ch, S.vehicle) + '</div>' +
      '<div class="rinfo"><span class="cname">' + h(bmx ? C.characters.maligno.name : t('rider.random')) + '</span>' + seg +
      (bmx ? '' : '<button type="button" class="btn ghost small" data-act="reroll"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M16 10a6 6 0 1 1-2-4.5M16 3v4h-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg> ' + h(t('rider.reroll')) + '</button><span class="rhint">' + h(t('rider.rerollHint')) + '</span>') +
      '</div></div>' +
      (capTxt ? '<div class="pcap" id="pcap">' + (cur_o.photo && !photoFail[cur_o.id] ? photoBlock(cur_o) : '') + '<p>' + h(capTxt) + '</p></div>' : '') +
      '<h2 class="h2">' + h(t('rider.outfit')) + '</h2>' +
      '<div class="grid g3 outfits" role="radiogroup" aria-label="' + h(t('rider.outfit')) + '">' + outfits + '</div>' +
      helpHtml() +
      '<button type="button" class="btn primary big play" data-act="play">' + h(t('rider.go')) + '</button></div>';
  };

  var startTimer = null;
  function armStart() {
    clearTimeout(startTimer);
    startTimer = setTimeout(function () {
      var b = $('#start-btn');
      if (b) { b.disabled = false; b.classList.add('ready'); }
    }, 1000);
  }
  R.brief = function () {
    var site = curSite().site, cheerTxt = levelCheer() || cheer('pop');
    return '<div class="panel center narrow">' + backBtn('rider') + brand(true) +
      '<h1 class="h1" tabindex="-1">' + h(t('mission.title')) + '</h1>' +
      slotsHtml('big on-all') +
      (cheerTxt ? '<p class="cheer">' + h(cheerTxt) + '</p>' : '') +
      '<p class="intro mission-txt">' + h(t('mission.body')) + '</p>' +
      '<p class="mprize">' + h(t('mission.prize')) + '</p>' +
      '<ol class="msteps"><li>' + h(t('mission.step1')) + '</li><li>' + h(t('mission.step2')) + '</li><li>' + h(t('mission.step3')) + '</li></ol>' +
      '<p class="note center-t">' + h(t('mission.looks', { site: site })) + '</p>' +
      '<p class="note center-t">' + h(t('mission.invite')) + '</p>' +
      '<div class="stack">' + shareBlock() +
      '<button type="button" class="btn primary big startbtn" id="start-btn" data-act="start" disabled><i class="fill"></i><span>' + h(t('mission.start')) + '</span></button></div></div>';
  };

  function guideHtml() {
    var veh = S.vehicle === 'bmx' ? 'bmx' : 'skate', T = TRICKS[veh];
    var diagram = isTouch
      ? '<div class="gd gd-touch" aria-hidden="true"><div class="gd-l"><span class="gb big">' + h(t('touch.jump')) + '</span><span class="gbrow"><span class="gb">X</span><span class="gb">C</span><span class="gb">Z</span></span></div><div class="gd-r"><span class="gj"><i></i></span></div></div>' +
        '<p class="gd-cap">' + h(t('guide.touch.left')) + '<br>' + h(t('guide.touch.right')) + '</p>'
      : '<div class="gd gd-kb" aria-hidden="true"><div class="keys"><kbd class="up">↑</kbd><kbd class="lf">←</kbd><kbd class="dn">↓</kbd><kbd class="rt">→</kbd></div><div class="keys2"><kbd class="wide">' + (S.lang === 'es' ? 'Espacio' : 'Space') + '</kbd><span class="krow"><kbd>X</kbd><kbd>C</kbd><kbd>Z</kbd></span></div></div>' +
        '<p class="gd-cap">← ↑ ↓ → ' + h(t('guide.kb.arrows')) + ' · ' + h(t('guide.kb.space')) + ': ' + (S.lang === 'es' ? 'Espacio' : 'Space') + ' · ' + h(t('guide.kb.x')) + ': X / C / Z</p>';
    var rows = [['guide.k.x', T.x], ['guide.k.xu', T.xu], ['guide.k.xd', T.xd], ['guide.k.c', T.c], ['guide.k.z', T.z], ['guide.hold', T.hold], ['guide.manual', T.manual], ['guide.rail', t('guide.railVal.' + veh)]];
    return '<div class="guide"><h2 class="h2">' + h(t('guide.title')) + '</h2>' + diagram +
      '<p class="note center-t">' + h(t('guide.how')) + '</p>' +
      '<h3 class="h3">' + h(t('guide.tricks', { vehicle: t(veh === 'bmx' ? 'rider.bmx' : 'rider.skate') })) + '</h3>' +
      '<table class="tricks"><tbody>' + rows.map(function (r) { return '<tr><th scope="row">' + h(t(r[0])) + '</th><td>' + h(r[1]) + '</td></tr>'; }).join('') + '</tbody></table>' +
      '<p class="note center-t">' + h(t('guide.combo')) + '</p>' +
      '<p class="note center-t">' + h(t('guide.boost')) + '</p></div>';
  }

  var MIX = [['sfx', 0.48], ['amb', 0.4], ['crowd', 0.45]];   // volumen normal de cada grupo: el control va de 0 a 200 % de ese valor
  function mixHtml() {
    var A = window.VS_Audio; if (!A || !A.getVolume) return '';
    return '<fieldset class="mix"><legend>' + h(t('audio.title')) + '</legend>' + MIX.map(function (m) {
      var p = Math.round(Math.min(2, A.getVolume(m[0]) / m[1]) * 50);
      return '<label><span>' + h(t('audio.' + m[0])) + '</span><input type="range" name="mix-' + m[0] + '" min="0" max="100" step="5" value="' + p + '"></label>';
    }).join('') + '</fieldset>';
  }

  R.pause = function () {
    var showTilt = isTouch || ('DeviceOrientationEvent' in window && /Mobi|Android|iPhone|iPad/i.test(navigator.userAgent));
    return '<div class="panel wide">' + brand(true) +
      '<h1 class="h1" tabindex="-1">' + h(t('pause.title')) + '</h1>' +
      '<div class="pause-grid"><div class="stack">' +
      '<button type="button" class="btn primary big" data-act="resume">' + h(t('pause.resume')) + '</button>' +
      '<button type="button" class="btn" data-act="restart">' + h(t('pause.restart')) + '</button>' +
      '<button type="button" class="btn" data-act="quit">' + h(t('pause.city')) + '</button>' +
      shareBlock() +
      (showTilt ? '<button type="button" class="btn ghost" data-act="tilt" aria-pressed="' + S.tilt + '">' + h(S.tilt ? t('pause.tiltOff') : t('pause.tilt')) + '</button>' : '') +
      (showTilt && S.tilt ? '<button type="button" class="btn ghost small" data-act="recenter">' + h(t('pause.recenter')) + '</button>' : '') +
      '<p class="note center-t" id="tilt-msg" role="status" aria-live="polite">' + h(S.tiltMsg) + '</p>' + mixHtml() + '</div>' +
      guideHtml() + '</div></div>';
  };

  function fmtTimeD(sec) {
    sec = Math.max(0, sec || 0);
    var m = Math.floor(sec / 60), r = sec - m * 60;
    return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1);
  }

  function chooseHtml(e) {
    var lv = e.eligible.slice(0, 3);
    var cards = lv.map(function (l) {
      var b = benefitByLevel(l), sel = e.picked === l;
      return '<button type="button" class="card bcard' + (sel ? ' sel' : '') + '" role="radio" aria-checked="' + sel + '" data-act="pickTier" data-v="' + l + '"' + (e.claiming ? ' disabled' : '') + '>' +
        '<span class="lvl">' + h(t('end.level', { n: l })) + '</span>' +
        '<span class="cname">' + h(benefitName(b)) + '</span>' +
        (benefitDesc(b) ? '<span class="csub">' + h(benefitDesc(b)) + '</span>' : '') +
        '<span class="tag">' + h(t('end.pts', { n: b ? fmt(b.points) : '' })) + '</span></button>';
    }).join('');
    return '<div class="coupon pick"><div class="cp-top">' + h(t('end.choose')) + '</div>' +
      '<div class="bcards n' + lv.length + '" role="radiogroup" aria-label="' + h(t('end.reached')) + '">' + cards + '</div>' +
      '<p class="note center-t"><b>' + h(t('end.chooseNote')) + '</b></p>' +
      (e.err ? '<p class="err show">' + h(e.err) + '</p>' : '') +
      '<button type="button" class="btn primary big" data-act="claim"' + (!e.picked || e.claiming ? ' disabled' : '') + '>' + h(t(e.claiming ? 'end.claiming' : 'end.seeCoupon')) + '</button></div>';
  }
  function couponHtml(e) {
    var c = e.coupon, url = (benefitByLevel(c.tier) && benefitByLevel(c.tier).url) || curSite().url;
    var email = S.lead && S.lead.email;
    return '<div class="coupon"><div class="cp-top">' + h(t('end.yourBenefit')) + '</div>' +
      '<div class="cp-off long">' + h(c.benefit) + '</div>' +
      (c.already ? '<p class="note center-t"><b>' + h(t('end.already')) + '</b></p>' : '') +
      '<div class="cp-label">' + h(t('end.code')) + (c.demo ? ' <span class="demo">' + h(t('end.demo')) + '</span>' : '') + '</div>' +
      '<div class="cp-code" id="cp-code">' + h(c.code) + '</div>' +
      '<div class="row"><button type="button" class="btn" id="cp-copy" data-act="copy">' + h(t('end.copy')) + '</button>' +
      '<a class="btn primary" href="' + h(url) + '" target="_blank" rel="noopener">' + h(t('end.use', { site: curSite().site })) + '</a></div>' +
      '<div class="note center-t" id="cp-msg" role="status" aria-live="polite"></div>' +
      (c.emailSent && email ? '<p class="note center-t">' + h(t('end.sentTo', { email: email })) + '</p>' : '') +
      (c.demo ? '<p class="note center-t">' + h(t('end.demoNote')) + '</p>' : '') + '</div>';
  }

  R.end = function () {
    var e = S.end || { score: 0, best: 0, eligible: [], loading: false };
    var tiers = C.couponTiers;
    var mis = e.time != null;
    var html = '<div class="panel center mid' + (e.loading ? '' : ' e2') + '"><div class="e-main">' + brand(true) +
      '<h1 class="h1" tabindex="-1">' + h(mis ? t(e.completed ? 'end.missionDone' : 'end.missionFail') : t('end.title')) + '</h1>' +
      (levelCheer() || e.cheer ? '<p class="cheer">' + h(levelCheer() || e.cheer) + '</p>' : '');
    if (mis) {
      html += '<p class="intro">' + h(t(e.completed ? 'end.missionDoneSub' : 'end.missionFailSub', { time: fmtTimeD(e.time) })) + '</p>' +
        '<div class="scoreline"><div><span class="lbl">' + h(t('end.time')) + '</span><b class="big-n">' + fmtTimeD(e.time) + '</b></div>' +
        '<div><span class="lbl">' + h(t('end.score')) + '</span><b class="big-n">' + fmt(e.score) + '</b></div></div>' +
        '<p class="note center-t">' + h(t('end.best')) + ': <b>' + fmt(e.best) + '</b></p>';
    } else {
      html += '<div class="scoreline"><div><span class="lbl">' + h(t('end.score')) + '</span><b class="big-n">' + fmt(e.score) + '</b></div>' +
        '<div><span class="lbl">' + h(t('end.best')) + '</span><b class="mid-n">' + fmt(e.best) + '</b></div></div>';
    }
    if (e.score > 0 && e.score >= e.best) html += '<div class="newbest">' + h(t('end.newBest')) + '</div>';

    // regla de la campaña: el cupón es solo para quien completa VANS dentro del tiempo
    var win = !!e.completed;
    if (win) html += '<div class="prize"><span class="pz-kick">' + h(t('end.prizeKick')) + '</span><b class="pz-t">' + h(t('end.prizeLine')) + '</b>' +
      '<button type="button" class="btn pz-btn" data-act="toTicket">' + h(t('end.prizeBtn')) + ' <span aria-hidden="true">↓</span></button></div>';
    else html += '<div class="prize miss"><span class="pz-kick">' + h(t('end.missKick')) + '</span><b class="pz-t">' + h(t('end.missLine')) + '</b>' +
      '<span class="pz-sub">' + h(t('end.missSub')) + '</span>' +
      '<button type="button" class="btn pz-btn" data-act="retry">' + h(t('end.retry')) + '</button></div>';

    var notDone = mis && !e.completed;
    if (notDone) html += '<div class="sharecall"><p>' + h(t('end.shareCall')) + '</p></div>';
    html += '</div>' + carrHtml(win) + '<div class="stack e-acc">' + (notDone ? shareBlock(false) : '') +
      (win ? '<button type="button" class="btn" data-act="retry">' + h(t('end.retry')) + '</button>' : '') +
      (notDone ? '' : shareBlock()) +
      '<button type="button" class="btn ghost" data-act="change">' + h(t('end.change')) + '</button></div></div>';
    return html;
  };

  /* ---------- carrusel de clásicos, a la vista en el resultado ---------- */
  function carrHtml(win) {
    var L2 = C.classics.map(function (m, k) { return [m, k]; });
    L2.sort(function (a, b) { return (clMine(b[0]) ? 1 : 0) - (clMine(a[0]) ? 1 : 0) || a[1] - b[1]; });
    return '<section class="e-carr" aria-label="' + h(t('cl.title')) + '"><span class="cl-kick">' + h(t('cl.kicker')) + '</span>' +
      '<div class="ca-head"><h2>' + h(t('cl.title')) + '</h2><span class="ca-num" id="ca-num"></span></div>' +
      '<div class="ca-box"><button type="button" class="cl-nav prev" data-act="caPrev" aria-label="' + h(t('cl.prev')) + '">‹</button><ul class="ca-list" id="ca-list">' +
      L2.map(function (x) {
        var m = x[0];
        return '<li><a href="' + h(clUrl(m)) + '" target="_blank" rel="noopener" draggable="false" title="' + h(t('cl.new')) + '"><i><img src="' + h(m.img) + '" alt="" width="800" height="800" draggable="false">' + (clMine(m) ? '<em>' + h(t('cl.yours')) + '</em>' : '') + '</i>' +
          '<small>' + h(m.year) + ' · ' + h(t('cl.' + m.id + '.t')) + '</small><b>' + h(m.name.replace('Classic ', '')) + '</b><span class="btn primary">' + h(t('cl.shop')) + '</span></a></li>';
      }).join('') + '</ul><button type="button" class="cl-nav next" data-act="caNext" aria-label="' + h(t('cl.next')) + '">›</button></div>' +
      '<button type="button" class="ca-story" data-act="classics">' + h(t('end.classics')) + '</button>' + (win ? ticketHtml() : '') + '</section>';
  }
  /* ---------- cupón único: ticket plateado debajo del carrusel ---------- */
  function ticketHtml() {
    var cp = C.coupon;
    return '<div class="ticket" role="group" aria-label="' + h(t('tk.aria')) + '">' +
      '<div class="tk-l"><span class="tk-kick">' + h(t('tk.kicker')) + '</span><b class="tk-ben">' + h(loc(cp.benefit)) + '</b>' +
      '<span class="tk-sub">' + h(loc(cp.note)) + '</span><span class="tk-date">' + h(loc(cp.validUntil)) + ' · ' + h(cp.site) + '</span></div>' +
      '<div class="tk-r"><span class="tk-lbl">' + h(t('tk.code')) + '</span><b class="tk-code" id="cp-code">' + h(cp.code) + '</b>' +
      '<div class="tk-btns"><button type="button" class="btn tk-copy" id="cp-copy" data-act="copy">' + h(t('end.copy')) + '</button>' +
      '<a class="btn primary tk-go" href="' + h(cp.url) + '" target="_blank" rel="noopener">' + h(t('tk.go', { site: cp.site.replace(/^www[.]/, '') })) + '</a></div>' +
      '<span class="tk-msg" id="cp-msg" role="status"></span></div></div>';
  }
  function caPasos() {
    var u = document.getElementById('ca-list'); if (!u || !u.firstElementChild) return;
    var w = u.firstElementChild.offsetWidth + 12, n = u.children.length, v = Math.max(1, Math.floor((u.clientWidth + 12) / w)), max = u.scrollWidth - u.clientWidth;
    var k = u.scrollLeft > max - 8 ? n - v + 1 : Math.min(n - v + 1, Math.round(u.scrollLeft / w) + 1);
    var box = u.parentNode; box.querySelector('.prev').disabled = u.scrollLeft < 8; box.querySelector('.next').disabled = u.scrollLeft > max - 8;
    document.getElementById('ca-num').textContent = (v > 1 ? k + '–' + (k + v - 1) : k) + ' / ' + n;
  }
  function caMove(d) {
    var u = document.getElementById('ca-list'); if (!u || !u.firstElementChild) return;
    var w = u.firstElementChild.offsetWidth + 12, v = Math.max(1, Math.floor((u.clientWidth + 12) / w));
    var calm = safe(function () { return matchMedia('(prefers-reduced-motion: reduce)').matches; });
    u.scrollTo({ left: (Math.round(u.scrollLeft / w) + d * v) * w, behavior: calm ? 'auto' : 'smooth' });
  }

  /* ---------- clásicos: cierre con los modelos que hicieron historia ---------- */
  function clIndex() { var n = C.classics.length; return ((S.cl || 0) % n + n) % n; }
  function clUrl(m) { return (m.url && m.url[S.countryId || 'ar']) || curSite().url; }
  function clMine(m) { return String(S.outfitId || '').indexOf(m.id) === 0; }
  function clBody() {
    var i = clIndex(), m = C.classics[i];
    return '<figure class="cl-fig" data-dir="' + (S.clDir || 1) + '"><span class="cl-year" aria-hidden="true">' + h(m.year) + '</span><img src="' + h(m.img) + '" alt="' + h(m.name) + '" width="800" height="800" draggable="false">' +
      (clMine(m) ? '<span class="cl-mine">' + h(t('cl.yours')) + '</span>' : '') + '</figure>' +
      '<div class="cl-txt" aria-live="polite"><span class="cl-tag">' + h(m.year) + ' · ' + h(t('cl.' + m.id + '.t')) + '</span><h2 class="cl-name">' + h(m.name.replace('Classic ', '')) + '</h2><p>' + h(t('cl.' + m.id + '.d')) + '</p>' +
      '<a class="btn primary big" href="' + h(clUrl(m)) + '" target="_blank" rel="noopener" title="' + h(t('cl.new')) + '">' + h(t('cl.shop')) + '</a></div>';
  }
  function clGo(i, dir) {
    S.clDir = dir || (i > clIndex() ? 1 : -1); S.cl = i;
    var b = document.getElementById('cl-body'); if (!b) return;
    b.innerHTML = clBody();
    secs.classics.querySelectorAll('.cl-line button').forEach(function (x, k) { x.setAttribute('aria-current', String(k === clIndex())); });
    safe(function () { if (window.VS_Audio && VS_Audio.ui) VS_Audio.ui('tap'); });
  }
  R.classics = function () {
    var c = S.end && S.end.coupon, cityN = '';
    safe(function () { var ct = (C.countries || []).filter(function (x) { return x.id === S.countryId; })[0]; var ci = ct.cities.filter(function (x) { return x.id === S.cityId; })[0]; cityN = loc(ci.name); });
    return '<div class="panel cl">' + '<header class="cl-head"><span class="cl-kick">' + h(t('cl.kicker')) + '</span><h1 class="h1" tabindex="-1">' + h(t('cl.title')) + '</h1>' +
      (cityN ? '<p class="note">' + h(t('cl.intro', { city: cityN })) + '</p>' : '') +
      (c ? '<button type="button" class="cl-code" data-act="copy">' + h(t('cl.code')) + ' <b>' + h(c.code) + '</b></button><span id="cp-copy" class="cl-ok" role="status"></span><span id="cp-msg" hidden></span>' : '') + '</header>' +
      '<div class="cl-stage"><button type="button" class="cl-nav prev" data-act="clPrev" aria-label="' + h(t('cl.prev')) + '">‹</button><div id="cl-body">' + clBody() + '</div><button type="button" class="cl-nav next" data-act="clNext" aria-label="' + h(t('cl.next')) + '">›</button></div>' +
      '<nav class="cl-line" aria-label="' + h(t('cl.title')) + '">' + C.classics.map(function (m, k) { return '<button type="button" data-act="clTo" data-v="' + k + '" aria-current="' + (k === clIndex()) + '"><i></i><b>' + h(m.year) + '</b><span>' + h(m.name.replace('Classic ', '')) + '</span></button>'; }).join('') + '</nav>' +
      '<div class="cl-foot"><button type="button" class="btn" data-act="retry">' + h(t('end.retry')) + '</button><button type="button" class="btn ghost" data-act="clBack">' + h(t('cl.back')) + '</button></div></div>';
  };

  function doClaim() {
    var e = S.end;
    if (!e || !e.picked || e.claiming) return;
    e.claiming = true; e.err = '';
    render('end', '[data-act="claim"]');
    var level = e.picked, b = benefitByLevel(level), API = window.VS_API;
    var req = (API && typeof API.claim === 'function' && S.runId) ? API.claim({ runId: S.runId, tier: level }) : Promise.resolve({ demo: true });
    Promise.resolve(req).then(function (r) {
      r = r || { demo: true };
      var got = r.tier || level;
      var bn = benefitName(r.benefit) || benefitName(benefitByLevel(got));
      var already = !!(r.already || r.existing || r.alreadyClaimed || r.alreadyHad);
      if (r.code) return { code: String(r.code), tier: got, benefit: bn, emailSent: !!r.emailSent, already: already, demo: !!r.demo };
      return L.issueCoupon(S.lead, { level: level, points: b ? b.points : 0, name: b ? b.name : null }, e.score).then(function (c) {
        return { code: c.code, tier: level, benefit: benefitName(b), emailSent: false, already: false, demo: true };
      });
    }).then(function (c) {
      e.coupon = c; e.claiming = false;
      if (cur === 'end') render('end');
    }, function () {
      e.claiming = false; e.err = t('end.claimErr');
      if (cur === 'end') render('end', '[data-act="claim"]');
    });
  }

  function shareBlock(hl) {
    return '<button type="button" class="btn ' + (hl ? 'primary big pulse' : 'ghost') + '" data-act="share"><svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M14 7a2.5 2.5 0 1 0-2.4-3.2L7 6.5a2.5 2.5 0 1 0 0 3.5l4.6 2.7A2.5 2.5 0 1 0 12.4 11L7.8 8.3" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg> ' + h(t('share.btn')) + '</button>' +
      '<div class="sharebox" id="share-box" hidden><a class="btn small" id="share-wa" target="_blank" rel="noopener" href="#">' + h(t('share.whatsapp')) + '</a>' +
      '<button type="button" class="btn small" data-act="copyLink">' + h(t('share.copyLink')) + '</button>' +
      '<div class="note center-t" id="share-msg" role="status" aria-live="polite"></div></div>';
  }
  function shareUrl() {
    var base = window.location.origin && window.location.origin !== 'null' ? window.location.origin + window.location.pathname : window.location.href.split(/[?#]/)[0];
    return base + '?ref=share';
  }
  function shareText() {
    var city = C.findCity(S.cityId);
    var score = cur === 'end' && S.end ? S.end.score : S.lastScore;
    var pre = cheer('pop');
    if (cur === 'brief' || (cur !== 'end' && !score)) return (pre ? pre + ' ' : '') + t('share.invite', { city: city ? loc(city.name) : '', site: curSite().site }).replace(/\s{2,}/g, ' ').trim();
    return (pre ? pre + ' ' : '') + t('share.text', { score: fmt(score), city: city ? loc(city.name) : '', site: curSite().site }).replace(/\s{2,}/g, ' ').trim();
  }
  function doShare() {
    var url = shareUrl(), text = shareText();
    var data = { title: t('share.title'), text: text, url: url };
    if (navigator.share) {
      navigator.share(data).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        openShareBox(url, text);
      });
    } else openShareBox(url, text);
  }
  function openShareBox(url, text) {
    var box = $('#share-box');
    if (!box) return;
    box.hidden = false;
    $('#share-wa').href = 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url);
  }
  function copyLink() {
    var url = shareUrl(), msg = $('#share-msg');
    var ok = function (v) { if (msg) msg.textContent = v ? t('share.copied') : t('share.copyFail'); };
    var fb = function () {
      var good = false;
      safe(function () {
        var ta = document.createElement('textarea');
        ta.value = url; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(ta); ta.select(); good = document.execCommand('copy'); document.body.removeChild(ta);
      });
      ok(good);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(url).then(function () { ok(true); }, fb); else fb();
  }

  function render(name, keepFocusSel) {
    if (!R[name] || !secs[name]) return;
    secs[name].innerHTML = R[name]();
    secs[name].scrollTop = 0;
    if (name === 'rider') { ttAttach(); moldAttach(); }
    if (name === 'brief') armStart();
    if (keepFocusSel) {
      var el = $(keepFocusSel, secs[name]);
      if (el) { el.focus({ preventScroll: true }); return; }
    }
    var head = $('.h1', secs[name]);
    if (head) head.focus({ preventScroll: true });
  }

  /* ---------- validación del formulario ---------- */
  function validateField(name, silent) {
    var f = S.form, msg = '';
    if (name === 'name') { if (f.name.trim().split(/\s+/).filter(Boolean).length < 2) msg = t('lead.err.name'); }
    else if (name === 'email') { if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) msg = t('lead.err.email'); }
    else if (name === 'age') {
      var a = parseInt(f.age, 10);
      if (!/^\d{1,3}$/.test(String(f.age).trim()) || a < 1 || a > 120) msg = t('lead.err.age');
      else if (a < C.minAge) msg = t('lead.underage', { minAge: C.minAge });
    } else if (name === 'consent') { if (!f.consent) msg = t('lead.err.consent'); }
    if (!silent) setErr(name, msg);
    return msg;
  }
  function setErr(name, msg) {
    var box = $('#e-' + name);
    if (box) { box.textContent = msg; box.classList.toggle('show', !!msg); }
    var inp = $('#f-' + name);
    if (inp) {
      if (msg) inp.setAttribute('aria-invalid', 'true'); else inp.removeAttribute('aria-invalid');
    }
  }
  function submitLead() {
    var order = ['name', 'email', 'age', 'consent'], first = null;
    order.forEach(function (n) { var m = validateField(n); if (m && !first) first = n; });
    if (first) { var el = $('#f-' + first); if (el) el.focus(); return; }
    var btn = $('#lead-submit');
    btn.disabled = true; btn.textContent = t('lead.saving');
    L.submit({
      name: S.form.name, email: S.form.email, age: S.form.age, lang: S.locale || S.lang,
      consent: S.form.consent, marketingOptIn: S.form.optin, country: S.countryId
    }).then(function (lead) {
      S.lead = lead; S.editing = false; api.screen('country');
    }).catch(function (err) {
      var code = err && err.code;
      if (code === 'underage') setErr('age', t('lead.underage', { minAge: C.minAge }));
      else if (code && ['name', 'email', 'age', 'consent'].indexOf(code) >= 0) setErr(code, t('lead.err.' + code));
      else setErr('form', t('lead.err.generic'));
      btn.disabled = false; btn.textContent = t('lead.submit');
    });
  }

  /* ---------- copiar ---------- */
  function copyCode() {
    var code = C.coupon && C.coupon.code;
    if (!code) return;
    var done = function (ok) {
      var btn = $('#cp-copy'), msg = $('#cp-msg');
      if (btn) btn.textContent = ok ? t('end.copied') : t('end.copy');
      if (msg) msg.textContent = ok ? '' : t('end.copyFail');
      clearTimeout(copyTimer);
      copyTimer = setTimeout(function () { var b = $('#cp-copy'); if (b) b.textContent = t('end.copy'); }, 2200);
    };
    var fallback = function () {
      var ok = false;
      safe(function () {
        var ta = document.createElement('textarea');
        ta.value = code; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
        document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, code.length);
        ok = document.execCommand('copy');
        document.body.removeChild(ta);
      });
      if (!ok) {
        var el = $('#cp-code');
        if (el && window.getSelection) {
          var r = document.createRange(); r.selectNodeContents(el);
          var s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
        }
      }
      done(ok);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function () { done(true); }, fallback);
    } else fallback();
  }

  /* ---------- inclinación ---------- */
  function toggleTilt() {
    if (typeof Motion === 'undefined') { S.tiltMsg = t('pause.tilt.missing'); render('pause', '[data-act="tilt"]'); return; }
    if (S.tilt) {
      safe(function () { Motion.stop(); });
      S.tilt = false; S.tiltMsg = t('pause.tilt.off');
      render('pause', '[data-act="tilt"]');
      return;
    }
    var p = Motion.enable();
    Promise.resolve(p).then(function (res) {
      S.tilt = res === 'on';
      S.tiltMsg = t('pause.tilt.' + (['on', 'https', 'missing', 'denied'].indexOf(res) >= 0 ? res : 'missing'));
      render('pause', '[data-act="tilt"]');
    });
  }

  /* ---------- clicks ---------- */
  function onClick(e) {
    var b = e.target.closest ? e.target.closest('[data-act]') : null;
    if (!b || !ui.contains(b)) return;
    var act = b.getAttribute('data-act'), v = b.getAttribute('data-v');
    switch (act) {
      case 'lang': setLang(v); api.screen('lead'); break;
      case 'toggleLang': setLang(S.lang === 'es' ? 'en' : 'es'); updateLangTog(); if (MENUS.indexOf(cur) >= 0 && cur !== 'lang') render(cur); applyStaticText(); break;
      case 'back': api.screen(b.getAttribute('data-to')); break;
      case 'leadContinue': api.screen('country'); break;
      case 'notYou':
        L.forget(); S.lead = null; S.editing = true;
        S.form = { name: '', email: '', age: '', consent: false, optin: false };
        render('lead'); break;
      case 'country':
        S.countryId = v; S.locale = computeLocale(); applyCountry(v); updateLangTog();
        if (S.lead) safe(function () { L.update({ country: v }); });
        api.screen('city'); break;
      case 'city':
        if (b.getAttribute('aria-disabled') === 'true') { b.classList.remove('shake'); void b.offsetWidth; b.classList.add('shake'); break; }
        S.cityId = v; api.screen('rider'); break;
      case 'vehicle': S.vehicle = v; render('rider', '[data-act="vehicle"][data-v="' + v + '"]'); break;
      case 'gender': setGender(v); render('rider', '[data-act="gender"][data-v="' + v + '"]'); break;
      case 'sole': setPlatform(v === 'plat'); render('rider', '[data-act="sole"][data-v="' + v + '"]'); break;
      case 'reroll': newSeed(); render('rider', '[data-act="reroll"]'); break;
      case 'outfit': S.outfitId = v; render('rider', '[data-act="outfit"][data-v="' + v + '"]'); break;
      case 'play': api.screen('brief'); break;
      case 'start':
        if (b.disabled) break;
        var sel = selection(); startRun();
        if (cbs.onPlay) cbs.onPlay(sel); break;
      case 'pickTier':
        if (S.end && !S.end.claiming && !S.end.coupon) { S.end.picked = parseInt(v, 10); render('end', '[data-act="pickTier"][data-v="' + v + '"]'); }
        break;
      case 'claim': doClaim(); break;
      case 'pause': api.screen('pause'); if (cbs.onPause) cbs.onPause(); break;
      case 'resume': api.screen('play'); if (cbs.onResume) cbs.onResume(); break;
      case 'restart': case 'retry': selection(); startRun(); api.screen('play'); if (cbs.onRetry) cbs.onRetry(); break;
      case 'quit': case 'change': api.screen('city'); if (cbs.onQuit) cbs.onQuit(); break;
      case 'tilt': toggleTilt(); break;
      case 'recenter': if (typeof Motion !== 'undefined') safe(function () { Motion.recenter(); }); break;
      case 'copy': copyCode(); break;
      case 'toTicket': safe(function () { var tk = document.querySelector('.ticket'); if (tk) { tk.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'center' }); tk.classList.remove('flash-tk'); void tk.offsetWidth; tk.classList.add('flash-tk'); } }); break;
      case 'share': doShare(); break;
      case 'mute': safe(function () { if (window.VS_Audio && VS_Audio.toggle) VS_Audio.toggle(); }); updateMute(); break;
      case 'classics': S.cl = 0; safe(function () { C.classics.forEach(function (m, k) { if (clMine(m)) S.cl = k; }); }); api.screen('classics'); break;
      case 'caPrev': caMove(-1); break;
      case 'caNext': caMove(1); break;
      case 'clPrev': clGo(clIndex() - 1, -1); break;
      case 'clNext': clGo(clIndex() + 1, 1); break;
      case 'clTo': clGo(parseInt(v, 10)); break;
      case 'clBack': api.screen('end'); break;
      case 'tutSkip': tutEnd(); break;
      case 'copyLink': copyLink(); break;
    }
  }

  function onInput(e) {
    var el = e.target;
    if (!el || !el.name) return;
    if (el.name.indexOf('mix-') === 0) { MIX.forEach(function (m) { if (el.name === 'mix-' + m[0]) safe(function () { VS_Audio.setVolume(m[0], el.value / 50 * m[1]); }); }); return; }
    var f = S.form;
    if (el.name === 'name' || el.name === 'email' || el.name === 'age') {
      if (el.name === 'age') { var cleaned = el.value.replace(/\D/g, '').slice(0, 3); if (cleaned !== el.value) el.value = cleaned; }
      f[el.name] = el.value;
      var box = $('#e-' + el.name);
      if (box && box.classList.contains('show')) validateField(el.name);
      if (el.name === 'age' && /^\d{1,3}$/.test(el.value) && parseInt(el.value, 10) < C.minAge && parseInt(el.value, 10) > 0 && el.value.length >= 2) validateField('age');
    } else if (el.name === 'consent') { f.consent = el.checked; if (el.checked) setErr('consent', ''); }
    else if (el.name === 'optin') { f.optin = el.checked; }
  }
  function onFocusOut(e) {
    var el = e.target;
    if (el && (el.name === 'name' || el.name === 'email' || el.name === 'age') && el.value) validateField(el.name);
  }

  /* ---------- HUD ---------- */
  var hud = {};
  var cache = {};
  function buildHud() {
    var h1 = '<div id="hud" class="hud" hidden>' +
      '<div class="hud-top">' +
      '<div class="hud-l"><div class="hud-box"><span class="lbl" data-t="hud.score"></span><b id="h-score">0</b></div><div id="h-combo" class="hud-combo" hidden><b id="h-mult"></b><span id="h-pend"></span></div>' +
      '<div id="h-boost" class="boost" hidden><b data-t="hud.boost"></b><i><u id="h-boostbar"></u></i></div></div>' +
      '<div class="hud-c"><div class="hud-box" id="h-timebox"><span class="lbl" data-t="hud.time"></span><b id="h-time">0:00</b></div></div>' +
      '<div class="hud-r"><div class="hud-btns"><button type="button" class="pause-btn mute-btn" data-act="mute" aria-pressed="false"></button><button type="button" class="pause-btn" id="h-pause" data-act="pause" data-tl="hud.pause"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg></button></div></div>' +
      '</div>' +
      '<div class="hud-mid"><div class="lrow"><div class="slots letters" id="h-letters"><span>V</span><span>A</span><span>N</span><span>S</span></div>' +
      '<div class="chk" id="h-chk" hidden><i class="checker" aria-hidden="true"></i><b id="h-chkn">0/0</b></div></div>' +
      '<div class="compass" id="h-comp" hidden><svg id="h-arr" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2 20 20 12 15 4 20Z"/></svg><b id="h-compl"></b><span id="h-dist"></span></div>' +
      '</div>' +
      '<div class="tier"><div class="tier-bar"><i id="h-fill"></i></div><div class="tier-lbl" id="h-tier"></div></div>' +
      '<div class="live" id="h-live" aria-hidden="true"></div>' +
      '<div class="pops" id="h-pops" aria-live="polite"></div>' +
      '<div class="pops-b" id="h-bonus" aria-hidden="true"></div>' +
      '<div class="legend" id="h-legend" hidden aria-hidden="true"><span data-t="legend.move"></span><span data-t="legend.jump"></span><span data-t="legend.trick"></span><span data-t="legend.mute"></span></div>' +
      '<div class="tut" id="tut" hidden role="status" aria-live="polite"><div class="tut-card"><b id="tut-t"></b><p id="tut-p"></p><div class="tut-dots" id="tut-d"><i></i><i></i><i></i></div></div><button type="button" class="tut-skip" data-act="tutSkip" data-t="tut.skip"></button></div>' +
      '</div>';
    var tc = '<div id="touch" class="touch" hidden>' +
      '<div class="tz" id="t-zone" aria-hidden="true"><div class="joy" id="t-joy"><i id="t-knob"></i></div></div>' +
      '<button type="button" class="tbtn tk t1" id="t-t1"><span class="tl">X</span><small id="t-h1"></small></button>' +
      '<button type="button" class="tbtn tk t2" id="t-t2"><span class="tl">C</span><small id="t-h2"></small></button>' +
      '<button type="button" class="tbtn tk t3" id="t-t3"><span class="tl">Z</span><small id="t-h3"></small></button>' +
      '<button type="button" class="tbtn jump" id="t-jump"><span class="tl" data-t="touch.jump"></span><small data-t="touch.jumpHint"></small></button>' +
      '</div>';
    return h1 + tc + '<div id="flash" class="flash" aria-hidden="true"></div>';
  }
  function cacheHud() {
    ['h-score', 'h-time', 'h-timebox', 'h-combo', 'h-mult', 'h-pend', 'h-letters', 'h-fill', 'h-tier', 'h-live', 'h-pops', 'hud', 'touch', 'flash', 't-zone', 't-joy', 't-knob', 't-jump', 't-trick', 'h-pause', 'h-chk', 'h-chkn', 'h-comp', 'h-arr', 'h-compl', 'h-dist', 'h-legend', 't-t1', 't-t2', 't-t3', 't-h1', 't-h2', 't-h3', 'tut', 'tut-t', 'tut-p', 'tut-d', 'h-boost', 'h-boostbar', 'h-bonus'].forEach(function (id) {
      hud[id] = document.getElementById(id);
    });
  }
  function applyStaticText() {
    ui.querySelectorAll('[data-t]').forEach(function (el) { el.textContent = t(el.getAttribute('data-t')); });
    ui.querySelectorAll('[data-tl]').forEach(function (el) { el.setAttribute('aria-label', t(el.getAttribute('data-tl'))); });
    cache = {};
    updateMute();
  }

  function fmtTime(s) {
    s = Math.max(0, Math.ceil(s));
    var m = Math.floor(s / 60), r = s % 60;
    return m + ':' + (r < 10 ? '0' : '') + r;
  }

  function hudUpdate(st, opts) {
    if (!initialized || !st) return;
    opts = opts || {};
    var score = Math.floor(st.score || 0);
    S.lastScore = score;
    if (cache.score !== score) {
      if (cache.score !== undefined && score > cache.score) { hud['h-score'].classList.remove('bump'); void hud['h-score'].offsetWidth; hud['h-score'].classList.add('bump'); }
      cache.score = score; hud['h-score'].textContent = fmt(score);
    }
    var ms = st.mission || null;
    if (ms) {
      var tv = ms.completed && ms.time != null ? ms.time : Math.max(0, (ms.elapsed || 0) - (ms.bonusTime || 0));
      var tl2 = fmtTimeD(tv);
      if (cache.time !== tl2) {
        cache.time = tl2; hud['h-time'].textContent = tl2;
        hud['h-timebox'].classList.toggle('urgent', tv >= 150);
      }
      var bt = ms.bonusTime || 0;
      if (cache.bonus !== undefined && bt - cache.bonus > 0.05) pop('bonus', t('ev.bonusTime', { s: (bt - cache.bonus).toFixed(1) }));
      cache.bonus = bt;
    } else {
      var tl = fmtTime(st.timeLeft);
      if (cache.time !== tl) {
        cache.time = tl; hud['h-time'].textContent = tl;
        hud['h-timebox'].classList.toggle('urgent', st.timeLeft <= 10);
      }
    }
    var cb = st.combo || {};
    var key = (cb.count || 0) + '|' + (cb.multiplier || 1) + '|' + Math.round(cb.pending || 0);
    if (cache.combo !== key) {
      cache.combo = key;
      var on = (cb.count || 0) > 0;
      hud['h-combo'].hidden = !on;
      if (on) { hud['h-mult'].textContent = '×' + (cb.multiplier || 1); hud['h-pend'].textContent = '+' + fmt(cb.pending || 0); }
    }
    var letters = st.letters || '';
    var nextL = ms ? (ms.next || '') : '';
    var lkey = ms ? 'm' + nextL : 'l' + letters;
    if (cache.letters !== lkey) {
      cache.letters = lkey;
      var sp = hud['h-letters'].children, doneN = ms ? (nextL ? 'VANS'.indexOf(nextL) : 4) : 0, got = '';
      for (var i = 0; i < sp.length; i++) {
        var L1 = sp[i].textContent, on = ms ? i < doneN : letters.indexOf(L1) >= 0;
        if (on) got += L1;
        sp[i].classList.toggle('on', on);
        sp[i].classList.toggle('next', !!ms && L1 === nextL);
      }
      hud['h-letters'].setAttribute('aria-label', got ? t('hud.letters', { letters: got.split('').join(' ') }) : t('hud.lettersNone'));
    }
    var comp = hud['h-comp'];
    var lv = window.VS_LEVELS && S.levelId ? window.VS_LEVELS[S.levelId] : null, tg = null;
    if (nextL && lv && lv.pickups) {
      for (var pi = 0; pi < lv.pickups.length; pi++) if (lv.pickups[pi].letter === nextL) { tg = lv.pickups[pi]; break; }
    }
    if (tg) {
      var dx = tg.x - st.x, dz = tg.z - st.z;
      var ang = Math.atan2(dx, dz) - (st.heading || 0);
      ang = Math.atan2(Math.sin(ang), Math.cos(ang));
      var deg = Math.round(-ang * 180 / Math.PI);
      if (cache.arr !== deg) { cache.arr = deg; hud['h-arr'].style.transform = 'rotate(' + deg + 'deg)'; }
      var dm = Math.round(Math.sqrt(dx * dx + dz * dz));
      if (cache.dist !== dm) { cache.dist = dm; hud['h-dist'].textContent = dm + ' m'; }
      if (cache.compL !== nextL) { cache.compL = nextL; hud['h-compl'].textContent = nextL; comp.setAttribute('aria-label', t('hud.compass', { letter: nextL })); }
      if (comp.hidden) comp.hidden = false;
    } else if (!comp.hidden) comp.hidden = true;
    if (st.trickHints) {
      S.simHints = true;
      var th = st.trickHints;
      setHints(I.trick(S.lang, th.t1 || ''), I.trick(S.lang, th.t2 || ''), I.trick(S.lang, th.t3 || ''));
    }
    var bo = st.boost > 0 ? Math.min(1, st.boost) : 0, bk = Math.round(bo * 50);
    if (cache.boost !== bk) {
      cache.boost = bk;
      hud['h-boost'].hidden = bo <= 0;
      hud['h-boostbar'].style.width = (bk * 2) + '%';
    }
    var ct = st.checkersTotal | 0, cn = st.checkers | 0;
    var ck = ct ? cn + '/' + ct : '';
    if (cache.chk !== ck) {
      cache.chk = ck;
      hud['h-chk'].hidden = !ct;
      if (ct) {
        hud['h-chkn'].textContent = ck;
        hud['h-chk'].setAttribute('aria-label', t('hud.checkers', { n: cn, total: ct }));
      }
    }
    var nt = opts.nextTier || null;
    var tk = nt ? nt.points + ':' + Math.floor(score / 10) : 'done';
    if (cache.tier !== tk) {
      cache.tier = tk;
      if (C.coupon) {
        hud['h-fill'].style.width = '100%';
        hud['h-tier'].textContent = t('hud.prize');
      } else if (nt) {
        var base = 0, tiers = C.couponTiers;
        for (var j = 0; j < tiers.length; j++) if (tiers[j].points < nt.points) base = tiers[j].points;
        hud['h-fill'].style.width = (clamp((score - base) / Math.max(1, nt.points - base), 0, 1) * 100).toFixed(1) + '%';
        hud['h-tier'].textContent = t('hud.nextBenefit', { name: benefitName(nt) || benefitName(benefitByPoints(nt.points)), points: fmt(nt.points) });
      } else {
        hud['h-fill'].style.width = '100%';
        hud['h-tier'].textContent = t('hud.allCoupons');
      }
    }
    var tr = st.trick && (st.trick.name || '');
    if (cache.live !== tr) {
      cache.live = tr;
      hud['h-live'].textContent = tr ? I.trick(S.lang, tr) : '';
      hud['h-live'].classList.toggle('show', !!tr);
    }
  }

  /* Cola de popups: de a uno por vez para que no se pisen. Los de tiempo ganado (bonus) van en su propio carril. */
  var popQ = [], popBusy = false, popTimer = null;
  function popShow() {
    var box = hud['h-pops'];
    if (!box) return;
    if (!popQ.length) { popBusy = false; return; }
    popBusy = true;
    var it = popQ.shift();
    box.innerHTML = '';
    var d = document.createElement('div');
    d.className = 'pop ' + it.cls;
    d.style.animationDuration = it.dur + 'ms';
    d.innerHTML = '<b>' + h(it.main) + '</b>' + (it.sub ? '<span>' + h(it.sub) + '</span>' : '') + (it.extra ? '<em>' + h(it.extra) + '</em>' : '');
    box.appendChild(d);
    popTimer = setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); popShow(); }, it.dur);
  }
  function pop(cls, main, sub, extra) {
    var box = hud['h-pops'];
    if (!box) return;
    if (cls === 'bonus') {
      var lane = hud['h-bonus'];
      var bd = document.createElement('div');
      bd.className = 'pop bonus'; bd.innerHTML = '<b>' + h(main) + '</b>';
      lane.appendChild(bd);
      while (lane.children.length > 2) lane.removeChild(lane.firstChild);
      setTimeout(function () { if (bd.parentNode) bd.parentNode.removeChild(bd); }, 1000);
      return;
    }
    var dur = cls === 'trick' ? 950 : (cls === 'combo' ? 1150 : (cls === 'cheer' ? 1100 : 1300));
    var item = { cls: cls, main: main, sub: sub, extra: extra, dur: dur };
    if (cls === 'bail' || cls === 'vans') {            // prioridad: corta lo que se esté mostrando
      popQ = [item]; clearTimeout(popTimer); popShow(); return;
    }
    popQ.push(item);
    while (popQ.length > 3) popQ.shift();
    if (!popBusy) popShow();
  }

  function hudEvent(ev) {
    if (!initialized || !ev) return;
    switch (ev.type) {
      case 'trick': pop('trick', I.trick(S.lang, ev.name), ev.points ? '+' + fmt(ev.points) : '', cheer('pop', 3000)); break;
      case 'combo': pop('combo', t('ev.combo', { mult: ev.multiplier || 1 }), ev.points ? '+' + fmt(ev.points) : '', cheer('pop', 3000)); break;
      case 'bail':
        pop('bail', t('ev.bail'));
        hud.flash.classList.remove('on'); void hud.flash.offsetWidth; hud.flash.classList.add('on');
        break;
      case 'pickup': pop('letter', t('ev.letter', { letter: ev.letter || '' }), ev.points ? '+' + fmt(ev.points) : '', cheer('pop')); break;
      case 'letterNext': pop('letter', t('ev.nextLetter', { letter: ev.letter || '' })); break;
      case 'boost': pop('boost', t('ev.boost')); break;
      case 'checker':
        if (hud['h-chk']) { hud['h-chk'].classList.remove('bump'); void hud['h-chk'].offsetWidth; hud['h-chk'].classList.add('bump'); }
        break;
      case 'checkerBonus':
        pop('combo', t('ev.checkerBonus', { n: ev.count || ev.n || ev.checkers || '' }).replace(/\s+/g, ' '), ev.points ? '+' + fmt(ev.points) : '');
        break;
      case 'vans': pop('vans', t('ev.vans'), ev.points ? '+' + fmt(ev.points) : ''); break;
    }
  }

  /* ---------- controles táctiles ---------- */
  var touch = { steer: 0, drive: 0, jumpHeld: false, trick1Held: false, trick2Held: false, trick3Held: false };
  var joyId = null, joyOx = 0, joyOy = 0, JOY_R = 56;

  var hintKey = null;
  function setHints(a, b, c) {
    var k = a + '|' + b + '|' + c;
    if (k === hintKey || !hud['t-h1']) return;
    hintKey = k;
    hud['t-h1'].textContent = a; hud['t-h2'].textContent = b; hud['t-h3'].textContent = c;
  }
  function trickHint() {
    if (S.simHints) return;
    var ax = touch.steer, ay = touch.drive, d = 'x';
    if (Math.max(Math.abs(ax), Math.abs(ay)) >= 0.45 && Math.abs(ay) >= Math.abs(ax)) d = ay > 0 ? 'xu' : 'xd';
    var T = TRICKS[S.vehicle === 'bmx' ? 'bmx' : 'skate'];
    setHints(T[d], T.c, T.z);
  }
  function resetTouch() {
    touch.steer = 0; touch.drive = 0; touch.jumpHeld = false; touch.trick1Held = false; touch.trick2Held = false; touch.trick3Held = false;
    joyId = null;
    if (hud['t-knob']) hud['t-knob'].style.transform = '';
    if (hud['t-joy']) { hud['t-joy'].classList.remove('active'); hud['t-joy'].style.left = ''; hud['t-joy'].style.top = ''; }
    if (hud['t-jump']) hud['t-jump'].classList.remove('on');
    ['t-t1', 't-t2', 't-t3'].forEach(function (id) { if (hud[id]) hud[id].classList.remove('on'); });
    trickHint();
  }
  function buzz() { safe(function () { if (navigator.vibrate) navigator.vibrate(8); }); }

  function bindHold(btn, prop) {
    var pid = null;
    btn.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (pid !== null) return;
      pid = e.pointerId; touch[prop] = true; btn.classList.add('on');
      safe(function () { btn.setPointerCapture(pid); });
      buzz();
    });
    var up = function (e) {
      if (e.pointerId !== pid) return;
      pid = null; touch[prop] = false; btn.classList.remove('on');
    };
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('lostpointercapture', up);
  }

  function bindTouch() {
    var zone = hud['t-zone'], joy = hud['t-joy'], knob = hud['t-knob'];
    zone.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      if (joyId !== null) return;
      joyId = e.pointerId;
      var r = zone.getBoundingClientRect();
      joyOx = e.clientX; joyOy = e.clientY;
      JOY_R = clamp(Math.min(window.innerWidth, window.innerHeight) * 0.14, 44, 64);
      joy.style.left = (joyOx - r.left) + 'px'; joy.style.top = (joyOy - r.top) + 'px';
      joy.classList.add('active');
      safe(function () { zone.setPointerCapture(joyId); });
    });
    zone.addEventListener('pointermove', function (e) {
      if (e.pointerId !== joyId) return;
      var dx = e.clientX - joyOx, dy = e.clientY - joyOy;
      var d = Math.sqrt(dx * dx + dy * dy);
      if (d > JOY_R) { dx = dx / d * JOY_R; dy = dy / d * JOY_R; }
      knob.style.transform = 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px)';
      var nx = dx / JOY_R, ny = dy / JOY_R, dz = 0.12;
      var dead = function (v) { var a = Math.abs(v); return a < dz ? 0 : Math.sign(v) * (a - dz) / (1 - dz); };
      touch.steer = clamp(-dead(nx), -1, 1);
      touch.drive = clamp(-dead(ny), -1, 1);
      trickHint();
    });
    var end = function (e) {
      if (e.pointerId !== joyId) return;
      joyId = null; touch.steer = 0; touch.drive = 0;
      knob.style.transform = ''; joy.classList.remove('active'); joy.style.left = ''; joy.style.top = '';
      trickHint();
    };
    zone.addEventListener('pointerup', end);
    zone.addEventListener('pointercancel', end);
    zone.addEventListener('lostpointercapture', end);
    bindHold(hud['t-jump'], 'jumpHeld');
    bindHold(hud['t-t1'], 'trick1Held');
    bindHold(hud['t-t2'], 'trick2Held');
    bindHold(hud['t-t3'], 'trick3Held');
  }

  /* ---------- silencio ---------- */
  var ICON_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  var ICON_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M17 9l5 6M22 9l-5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  function updateMute() {
    var A = window.VS_Audio, has = !!(A && typeof A.toggle === 'function'), muted = !!(A && A.muted);
    if (!ui) return;
    ui.querySelectorAll('[data-act="mute"]').forEach(function (b) {
      b.hidden = !has && b.id === 'mutetog' ? true : b.hidden;
      b.style.display = has ? '' : 'none';
      b.innerHTML = muted ? ICON_OFF : ICON_ON;
      b.setAttribute('aria-pressed', String(muted));
      b.setAttribute('aria-label', t(muted ? 'audio.unmute' : 'audio.mute'));
      b.title = t(muted ? 'audio.unmute' : 'audio.mute');
    });
  }

  /* ---------- tutorial de la primera partida (una sola vez, máx. 10 s) ---------- */
  var tut = { timer: null, i: 0 };
  function tutSeen() { return safe(function () { return window.localStorage.getItem('vansspot.tutorial.v1') === '1'; }) === true; }
  function tutMark() { safe(function () { window.localStorage.setItem('vansspot.tutorial.v1', '1'); }); }
  function tutShow(i) {
    tut.i = i;
    var kb = !isTouch;
    var cards = [
      [t('tut.1.title'), t(kb ? 'tut.1.kb' : 'tut.1.touch')],
      [t('tut.2.title'), t(kb ? 'tut.2.kb' : 'tut.2.touch')],
      [t('tut.3.title'), t('tut.3.text')]
    ];
    hud['tut-t'].textContent = cards[i][0];
    hud['tut-p'].textContent = cards[i][1];
    var dots = hud['tut-d'].children;
    for (var k = 0; k < dots.length; k++) dots[k].classList.toggle('on', k === i);
    var card = hud.tut.firstChild;
    card.classList.remove('in'); void card.offsetWidth; card.classList.add('in');
  }
  function tutEnd() {
    clearTimeout(tut.timer); tut.timer = null;
    if (hud.tut) hud.tut.hidden = true;
  }
  function tutStart() {
    if (tutSeen()) return;
    tutMark();
    hud.tut.hidden = false;
    tutShow(0);
    var step = function () {
      if (tut.i >= 2) { tut.timer = setTimeout(tutEnd, 3300); return; }
      tut.timer = setTimeout(function () { tutShow(tut.i + 1); step(); }, 3300);
    };
    step();
  }

  /* ---------- selector de idioma ---------- */
  function updateLangTog() {
    var el = document.getElementById('langtog');
    if (!el) return;
    el.innerHTML = '<b class="' + (S.lang === 'es' ? 'on' : '') + '">ES</b><i>/</i><b class="' + (S.lang === 'en' ? 'on' : '') + '">EN</b>';
    el.setAttribute('aria-label', t('lang.toggle'));
  }

  /* ---------- API ---------- */
  var api = {
    init: function (callbacks) {
      cbs = callbacks || {};
      ui = document.getElementById('ui');
      setLang(storedLang());
      S.lead = L.current();
      if (S.lead && S.lead.lang && !safe(function () { return window.localStorage.getItem('vansspot.lang'); })) setLang(S.lead.lang);
      S.gender = safe(function () { return window.localStorage.getItem('vansspot.gender'); }) === 'female' ? 'female' : 'male';
      var sp0 = safe(function () { return window.localStorage.getItem('vansspot.platform'); });
      S.platChosen = sp0 === '1' || sp0 === '0'; S.platform = S.platChosen ? sp0 === '1' : S.gender === 'female';
      newSeed();
      var coarse = safe(function () { return window.matchMedia('(pointer: coarse)').matches; });
      isTouch = !!coarse || (navigator.maxTouchPoints > 0 && !safe(function () { return window.matchMedia('(pointer: fine)').matches; }));

      ui.innerHTML = MENUS.map(function (n) {
        return '<section class="screen" data-screen="' + n + '" hidden></section>';
      }).join('') + buildHud() + '<button type="button" id="mutetog" class="langtog mutetog" data-act="mute" aria-pressed="false" hidden></button><button type="button" id="langtog" class="langtog" data-act="toggleLang" hidden></button><div id="foot" class="foot" hidden><span class="foot-site">' + h(C.countries[0].site) + '</span><span class="foot-author">Autor: Luciano De Vita · Gerente de Negocios Digitales ARG/UY</span></div>';
      MENUS.forEach(function (n) { secs[n] = ui.querySelector('[data-screen="' + n + '"]'); });
      cacheHud();
      applyStaticText();
      updateLangTog();
      bindTouch();

      ui.addEventListener('click', onClick);
      ui.addEventListener('input', onInput);
      ui.addEventListener('change', onInput);
      ui.addEventListener('focusout', onFocusOut);
      ui.addEventListener('submit', function (e) { e.preventDefault(); if (e.target && e.target.id === 'lead-form') submitLead(); });
      ui.addEventListener('contextmenu', function (e) { if (cur === 'play' || cur === 'pause') e.preventDefault(); });
      ui.addEventListener('touchmove', function (e) { if (cur === 'play') e.preventDefault(); }, { passive: false });
      document.addEventListener('gesturestart', function (e) { e.preventDefault(); });
      document.addEventListener('dblclick', function (e) { if (cur === 'play') e.preventDefault(); });
      window.addEventListener('touchstart', function onFirstTouch() {
        window.removeEventListener('touchstart', onFirstTouch, true);
        if (!isTouch) { isTouch = true; if (cur === 'rider') render('rider'); if (cur === 'play') { hud.touch.hidden = false; hud['h-legend'].hidden = true; hintKey = null; S.simHints = false; trickHint(); } }
      }, { capture: true, passive: true });
      window.addEventListener('blur', resetTouch);
      document.addEventListener('visibilitychange', function () { if (document.hidden) resetTouch(); });
      window.addEventListener('audiochange', updateMute);
      window.addEventListener('keydown', function (ev) { if (cur === 'classics' && (ev.key === 'ArrowLeft' || ev.key === 'ArrowRight')) { ev.preventDefault(); clGo(clIndex() + (ev.key === 'ArrowRight' ? 1 : -1), ev.key === 'ArrowRight' ? 1 : -1); } });
      var sx = null, sy = 0;
      ui.addEventListener('pointerdown', function (ev) { sx = cur === 'classics' && ev.target.closest && ev.target.closest('.cl-stage') && !ev.target.closest('a,button') ? ev.clientX : null; sy = ev.clientY; });
      ui.addEventListener('pointerup', function (ev) { if (sx == null || cur !== 'classics') return; var dx = ev.clientX - sx, dy = ev.clientY - sy; sx = null; if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) clGo(clIndex() + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1); });
      ui.addEventListener('scroll', function (ev) { if (ev.target && ev.target.id === 'ca-list') caPasos(); }, { capture: true, passive: true });
      window.addEventListener('resize', caPasos);
      new MutationObserver(caPasos).observe(secs.end, { childList: true });
      new ResizeObserver(caPasos).observe(secs.end);
      updateMute();
      initialized = true;
      applyCountry('ar');
    },

    screen: function (name) {
      if (!initialized) return;
      var prev = cur;
      cur = name;
      if (name !== 'rider') { ttStop(true); moldStop(true); }
      var menu = MENUS.indexOf(name) >= 0;
      MENUS.forEach(function (n) { secs[n].hidden = n !== name; });
      if (menu) render(name);
      var inGame = name === 'play' || name === 'pause';
      hud.hud.hidden = !inGame;
      hud.hud.classList.toggle('dim', name === 'pause');
      hud.touch.hidden = !(name === 'play' && isTouch);
      hud['h-legend'].hidden = isTouch;
      if (name === 'play') { hintKey = null; S.simHints = false; trickHint(); }
      if (name !== 'play') resetTouch();
      if (name === 'play' && prev !== 'pause') { applyStaticText(); hud['h-pops'].innerHTML = ''; hud['h-bonus'].innerHTML = ''; popQ = []; popBusy = false; clearTimeout(popTimer); hud['h-live'].classList.remove('show'); cache = {};
        setTimeout(function () { if (cur === 'play') { var c0 = cheer('pop'); if (c0) pop('cheer', c0); } }, 450); }
      var tog = document.getElementById('langtog');
      tog.hidden = !(menu && name !== 'pause' && name !== 'lang');
      document.getElementById('foot').hidden = !menu;
      try { document.querySelector('#foot .foot-site').textContent = curSite().site; } catch (e) { /* nada */ }
      document.getElementById('mutetog').hidden = !menu;
      updateMute();
      if (name !== 'play') { if (name !== 'pause') tutEnd(); else if (hud.tut) hud.tut.hidden = true; }
      if (name === 'play' && prev !== 'pause') tutStart();
      if (name === 'lang') updateLangTog();
      if (!menu && prev !== name) safe(function () { var a = document.activeElement; if (a && a.blur && ui.contains(a)) a.blur(); });
    },

    hud: hudUpdate,
    event: hudEvent,

    showEnd: function (data) {
      data = data || {};
      var e = S.end = {
        score: data.score || 0, best: data.best || 0,
        time: data.time != null ? data.time : null, completed: !!data.completed,
        eligible: null, picked: null, coupon: null, claiming: false, err: '', loading: true, cheer: ''
      };
      e.cheer = cheer(e.completed ? 'pop' : 'retry');
      api.screen('end');
      var API = window.VS_API;
      var local = function () {
        var out = [];
        C.couponTiers.forEach(function (b) { if (e.score >= b.points) out.push(b.level); });
        return out;
      };
      (S.runPromise || Promise.resolve(null)).then(function () {
        if (API && typeof API.runEnd === 'function' && S.runId) {
          return Promise.resolve(API.runEnd({ runId: S.runId, score: e.score, time: e.time, completed: e.completed, stats: data.stats || {} })).catch(function () { return null; });
        }
        return null;
      }).then(function (res) {
        var el = res && res.eligibleTiers && res.eligibleTiers.length ? res.eligibleTiers.slice() : (res && !res.demo && res.eligibleTiers ? [] : local());
        e.eligible = el.sort(function (a, b) { return a - b; });
        if (res && res.claimed && res.claimed.code) {
          var b = benefitByLevel(res.claimed.tier);
          e.coupon = { code: String(res.claimed.code), tier: res.claimed.tier, benefit: benefitName(res.claimed.benefit) || benefitName(b), emailSent: false, already: true, demo: !!res.demo };
        }
        e.loading = false;
        if (cur === 'end' && S.end === e) render('end');
      });
    },

    touchInput: function () {
      return { steer: touch.steer, drive: touch.drive, jumpHeld: touch.jumpHeld, trick1Held: touch.trick1Held, trick2Held: touch.trick2Held, trick3Held: touch.trick3Held, trickHeld: touch.trick1Held };
    },

    t: t,
    selection: selection,
    resetTouch: resetTouch,
    moldAngle: function (a) { MOLD.fixed = a == null ? null : a; },   // depuración: fija el ángulo de las zapatillas 3D
    setLang: function (l) { setLang(l); updateLangTog(); applyStaticText(); if (MENUS.indexOf(cur) >= 0) render(cur); },
    get lang() { return S.lang; },
    get isTouch() { return isTouch; },
    get current() { return cur; }
  };

  window.VS_UI = api;
})();
