/* VS_CONFIG — países, ciudades, outfits, cupones y ajustes de Vans Spot */
(function () {
  'use strict';

  /* Una ciudad está lista solo si su nivel existe en runtime (window.VS_LEVELS[levelId]). */
  function readyLevel(id) { return id && window.VS_LEVELS && window.VS_LEVELS[id] ? 'ready' : 'soon'; }

  var countries = [
    {
      id: 'ar', flag: 'ar', name: { es: 'Argentina', en: 'Argentina' },
      site: 'www.vans.com.ar', storeUrl: 'https://www.vans.com.ar/',
      cities: [
        { id: 'buenos-aires', name: { es: 'Buenos Aires', en: 'Buenos Aires' }, landmark: { es: 'Obelisco', en: 'Obelisco' }, icon: 'obelisk', get status() { return readyLevel(this.levelId); }, levelId: 'buenos-aires' },
        { id: 'rosario', name: { es: 'Rosario', en: 'Rosario' }, landmark: { es: 'Monumento a la Bandera', en: 'Flag Memorial' }, icon: 'monument', get status() { return readyLevel(this.levelId); }, levelId: 'rosario' },
        { id: 'cordoba', name: { es: 'Córdoba', en: 'Córdoba' }, landmark: { es: 'Cabildo y Catedral', en: 'Cabildo & Cathedral' }, icon: 'cabildo', get status() { return readyLevel(this.levelId); }, levelId: 'cordoba' }
      ]
    },
    {
      id: 'uy', flag: 'uy', name: { es: 'Uruguay', en: 'Uruguay' },
      // TODO: confirmar el sitio oficial de Vans Uruguay antes de publicar (por ahora www.vans.com.uy).
      site: 'www.vans.com.uy', storeUrl: 'https://www.vans.com.uy/',
      cities: [
        { id: 'montevideo', name: { es: 'Montevideo', en: 'Montevideo' }, landmark: { es: 'Palacio Salvo', en: 'Palacio Salvo' }, icon: 'palace', get status() { return readyLevel(this.levelId); }, levelId: 'montevideo' },
        { id: 'punta-del-este', name: { es: 'Punta del Este', en: 'Punta del Este' }, landmark: { es: 'Los Dedos', en: 'The Hand (Los Dedos)' }, icon: 'fingers', status: 'soon', levelId: null },
        { id: 'colonia', name: { es: 'Colonia del Sacramento', en: 'Colonia del Sacramento' }, landmark: { es: 'El Faro', en: 'The Lighthouse' }, icon: 'lighthouse', status: 'soon', levelId: null }
      ]
    },
    {
      id: 'mx', flag: 'mx', name: { es: 'México', en: 'Mexico' },
      // TODO: confirmar el sitio oficial de Vans México antes de publicar (por ahora www.vans.com.mx).
      site: 'www.vans.com.mx', storeUrl: 'https://www.vans.com.mx/',
      cities: [
        { id: 'cdmx', name: { es: 'Ciudad de México', en: 'Mexico City' }, landmark: { es: 'Ángel de la Independencia', en: 'Angel of Independence' }, icon: 'angel', get status() { return readyLevel(this.levelId); }, levelId: 'cdmx' },
        { id: 'guadalajara', name: { es: 'Guadalajara', en: 'Guadalajara' }, landmark: { es: 'Catedral', en: 'Cathedral' }, icon: 'cathedral', status: 'soon', levelId: null },
        { id: 'monterrey', name: { es: 'Monterrey', en: 'Monterrey' }, landmark: { es: 'Cerro de la Silla', en: 'Cerro de la Silla' }, icon: 'mountain', status: 'soon', levelId: null }
      ]
    },
    {
      id: 'us', flag: 'us', name: { es: 'Estados Unidos', en: 'United States' },
      site: 'www.vans.com', storeUrl: 'https://www.vans.com/',
      cities: [
        { id: 'new-york', name: { es: 'New York', en: 'New York' }, landmark: { es: 'Puente de Brooklyn', en: 'Brooklyn Bridge' }, icon: 'bridge', status: 'soon', levelId: null },
        { id: 'los-angeles', name: { es: 'Los Ángeles', en: 'Los Angeles' }, landmark: { es: 'Skatepark de Venice Beach', en: 'Venice Beach Skatepark' }, icon: 'skatepark', get status() { return readyLevel(this.levelId); }, levelId: 'los-angeles' },
        { id: 'san-francisco', name: { es: 'San Francisco', en: 'San Francisco' }, landmark: { es: 'Golden Gate', en: 'Golden Gate' }, icon: 'gate', status: 'soon', levelId: null }
      ]
    }
  ];

  /* Clásicos de la pantalla final, en orden de aparición. url = ficha del producto en la tienda de cada país;
     sin ficha, el botón lleva a la tienda del país. Links y fotos verificados en vans.com.ar el 1/12/2026. */
  var classics = [
    { id: 'authentic', year: '1966', name: 'Authentic', img: 'assets/clasicos/authentic.jpg', url: { ar: 'https://www.vans.com.ar/Product/Detail/VN000EE3BLK' } },
    { id: 'old-skool', year: '1977', name: 'Old Skool', img: 'assets/clasicos/old-skool.jpg', url: { ar: 'https://www.vans.com.ar/Product/Detail/VN000D3HY28' } },
    { id: 'slip-on', year: '1977', name: 'Classic Slip-On', img: 'assets/clasicos/slip-on.jpg', url: { ar: 'https://www.vans.com.ar/Product/Detail/VN000EYEBWW' } },
    { id: 'sk8-hi', year: '1978', name: 'Sk8-Hi', img: 'assets/clasicos/sk8-hi.jpg', url: { ar: 'https://www.vans.com.ar/Product/Detail/VN000D5IB8C' } },
    { id: 'knu-skool', year: '1998', name: 'Knu Skool', img: 'assets/clasicos/knu-skool.jpg', url: { ar: 'https://www.vans.com.ar/Product/Detail/VN0009QC6BT' } }
  ];

  var outfits = [
    {
      id: 'old-skool', shoe: 'old-skool',
      name: { es: 'Old Skool', en: 'Old Skool' },
      shoeColors: { upper: '#111111', accent: '#ffffff', sole: '#f4f1ea' },
      clothes: { top: '#121214', pants: '#1b1b1f', cap: '#111111' }
    },
    {
      id: 'slip-on-checker', shoe: 'slip-on-checker',
      name: { es: 'Slip-On Checkerboard', en: 'Slip-On Checkerboard' },
      shoeColors: { upper: '#111111', accent: '#ffffff', sole: '#f4f1ea' },
      clothes: { top: '#f2f2f2', pants: '#2b3a55', cap: '#121214' }
    },
    {
      id: 'knu-skool', shoe: 'knu-skool',
      name: { es: 'Knu Skool', en: 'Knu Skool' },
      shoeColors: { upper: '#111111', accent: '#ffffff', sole: '#f4f1ea' },
      clothes: { top: '#e9e4d8', pants: '#14141a', cap: '#111111' }
    },
    {
      id: 'sk8-hi', shoe: 'sk8-hi',
      name: { es: 'Sk8-Hi', en: 'Sk8-Hi' },
      shoeColors: { upper: '#1a1a1a', accent: '#ffffff', sole: '#f4f1ea' },
      clothes: { top: '#1a1a1a', pants: '#5b6b4a', cap: '#f2f2f2' }
    }
  ];

  /* Datos de producto (parafraseados; verificados en vans.com.ar el 29/11/2026).
     tag = rótulo corto para la tarjeta · info = una línea para el pie del plato giratorio.
     m = versión estándar · f = versión plataforma (rider femenino). */
  var PRODUCT_INFO = {
    // Fuente: https://www.vans.com.ar/zapatillas/skate (categoría Skateboarding; lista «Skate Old Skool — Clásicas para Skate»
    // y dice que los modelos de skate llevan refuerzos DURACAP, suela Wafflecup, plantilla PopCush y goma SickStick).
    // Old Skool lona/gamuza, puntera reforzada, cuello acolchado, suela waffle, primer modelo con Sidestripe: https://www.vans.com.ar/oldskool/
    // Plataforma: https://www.vans.com.ar/oldskool-platform (lona resistente, puntera reforzada, suela de goma vulcanizada elevada).
    'old-skool': {
      m: {
        tag: { es: 'Skateboarding · PopCush', en: 'Skateboarding · PopCush' },
        info: { es: 'Colección Skateboarding · Plantilla PopCush que absorbe impactos para caer más cómodo, con refuerzos Duracap y suela Wafflecup.', en: 'Skateboarding collection · PopCush insole that absorbs impacts for softer landings, plus Duracap reinforcements and a Wafflecup sole.' }
      },
      f: {
        tag: { es: 'Plataforma · lona', en: 'Platform · canvas' },
        info: { es: 'Versión plataforma · Lona resistente, puntera reforzada y suela de goma vulcanizada más alta.', en: 'Platform version · Tough canvas, reinforced toe and a taller vulcanized rubber sole.' }
      }
    },
    // Fuente: https://www.vans.com.ar/slipon (solo muestra colores/talles dentro de Classics; no hay Skate Slip-On en el sitio AR).
    // La línea Classics se describe con lona, gamuza y suela de goma waffle: https://www.vans.com.ar/classics
    'slip-on-checker': {
      m: {
        tag: { es: 'Classics · sin cordones', en: 'Classics · laceless' },
        info: { es: 'Línea Classics · Sin cordones: te la ponés y salís rodando, con suela de goma waffle.', en: 'Classics line · Laceless: slip them on and roll, with a waffle rubber sole.' }
      },
      f: {
        tag: { es: 'Plataforma', en: 'Platform' },
        info: { es: 'Versión plataforma del clásico sin cordones: suela más alta y el mismo damero.', en: 'Platform take on the laceless classic: a taller sole and the same checkerboard.' }
      }
    },
    // Fuente: https://www.vans.com.ar/classics (Sk8-Hi: caña alta, amortiguación en el talón, cuello acolchado, «Confort y Estilo con Caña Alta»).
    // Plataforma: https://www.vans.com.ar/sk8hi-platform (lona y gamuza, cuello acolchado, suela waffle de plataforma).
    'sk8-hi': {
      m: {
        tag: { es: 'Classics · caña alta', en: 'Classics · high-top' },
        info: { es: 'Línea Classics · Caña alta con cuello acolchado y amortiguación en el talón para más protección.', en: 'Classics line · High-top with a padded collar and heel cushioning for extra protection.' }
      },
      f: {
        tag: { es: 'Plataforma · caña alta', en: 'Platform · high-top' },
        info: { es: 'Versión plataforma · Lona y gamuza, cuello acolchado y suela waffle más alta para más estabilidad.', en: 'Platform version · Canvas and suede, padded collar and a taller waffle sole for stability.' }
      }
    },
    // Fuente: https://www.vans.com.ar/knu-skool/ (reinterpreta la Old Skool: silueta más robusta, Sidestripe 3D inflada,
    // lengüeta acolchada, cuello grueso, tiradores en el talón, suela waffle).
    'knu-skool': {
      m: {
        tag: { es: 'Sidestripe 3D inflada', en: 'Inflated 3D Sidestripe' },
        info: { es: 'Silueta robusta de espíritu noventoso, con la Sidestripe inflada en 3D, lengüeta acolchada y suela waffle con buen agarre.', en: 'Chunky 90s-skate silhouette with an inflated 3D Sidestripe, padded tongue and a grippy waffle sole.' }
      }
    }
  };
  var PHOTOS = {
    'old-skool': 'assets/ads/vistas/old-skool-lado.jpg',
    'slip-on-checker': 'assets/ads/slip-on-checker-lateral.png',
    'sk8-hi': 'assets/ads/modelo-sk8-hi.jpg',
    'knu-skool': 'assets/ads/modelo-knu-skool.jpg'
  };
  // Fotos de producto cuya punta mira a la IZQUIERDA (se espejan para que todas miren a la derecha).
  var PHOTO_TOE_LEFT = { 'old-skool': true, 'knu-skool': true, 'slip-on-checker': true };
  // Vistas extra (recortadas en assets/ads/vistas/) para proyectar sobre el modelo 3D:
  // arriba, suela y atrás. m = versión estándar, f = plataforma (stackform / knu-stack donde hay foto).
  var VIEWS = {
    'old-skool': { m: { top: 'old-skool-arriba', sole: 'old-skool-suela', back: 'old-skool-atras' } },
    'slip-on-checker': { m: { top: 'slip-on-checker-arriba', sole: 'slip-on-checker-suela', back: 'slip-on-checker-atras' } },
    'sk8-hi': {
      m: { top: 'sk8-hi-arriba', sole: 'sk8-hi-suela', back: 'sk8-hi-atras' },
      f: { top: 'sk8-hi-arriba', sole: 'sk8-hi-suela', back: 'sk8-hi-stackform-atras' }
    },
    'knu-skool': {
      m: { top: 'knu-skool-arriba', sole: 'knu-skool-suela', back: 'knu-skool-atras' },
      f: { top: 'knu-stack-arriba', sole: 'knu-stack-suela', back: 'knu-stack-atras' }
    }
  };
  outfits.forEach(function (o) { o.views = VIEWS[o.id] || null; });
  outfits.forEach(function (o) { o.photo = PHOTOS[o.id] || null; o.photoFlip = !!PHOTO_TOE_LEFT[o.id]; });
  outfits.forEach(function (o) {
    var p = PRODUCT_INFO[o.id];
    if (!p) return;
    o.tag = p.m.tag; o.info = p.m.info;
    o.tagF = (p.f || p.m).tag; o.infoF = (p.f || p.m).info;
  });

  var characters = {
    maligno: {
      id: 'maligno', name: 'Maligno', vehicle: 'bmx',
      skin: '#b9825a', hair: '#141414', top: '#121214', pants: '#17171a', cap: '#0d0d0d'
    }
  };

  function findCountry(id) {
    for (var i = 0; i < countries.length; i++) if (countries[i].id === id) return countries[i];
    return null;
  }
  function findCity(id) {
    for (var i = 0; i < countries.length; i++) {
      for (var j = 0; j < countries[i].cities.length; j++) {
        if (countries[i].cities[j].id === id) return countries[i].cities[j];
      }
    }
    return null;
  }
  /* Sitio de la tienda del país elegido. Si todavía está "por confirmar", se usa el de Argentina (storeUrl global). */
  function siteFor(countryId) {
    var c = findCountry(countryId);
    if (c && c.storeUrl && c.site && c.site !== 'por confirmar') return { site: c.site, url: c.storeUrl };
    return { site: countries[0].site, url: window.VS_CONFIG ? window.VS_CONFIG.storeUrl : countries[0].storeUrl };
  }
  function findOutfit(id) {
    for (var i = 0; i < outfits.length; i++) if (outfits[i].id === id) return outfits[i];
    return outfits[0];
  }

  /* Beneficios por país (de menor a mayor). El servidor puede pisarlos con VS_API.config(country). */
  function defaultBenefits() {
    return [
      { level: 1, points: 2000, name: { es: 'Envío gratis', en: 'Free shipping' }, desc: { es: 'Envío gratis en tu compra.', en: 'Free shipping on your order.' } },
      { level: 2, points: 4000, name: { es: '5% OFF pagando con transferencia', en: '5% OFF paying by bank transfer' }, desc: { es: 'Descuento en tu compra si pagás con transferencia.', en: 'Discount on your order when you pay by bank transfer.' } },
      { level: 3, points: 6000, name: { es: '10% OFF en toda la compra', en: '10% OFF your whole purchase' }, desc: { es: 'Descuento en todo tu carrito.', en: 'Discount on your whole cart.' } }
    ];
  }
  var benefitsByCountry = {};
  countries.forEach(function (c) { benefitsByCountry[c.id] = defaultBenefits(); });
  // México: tuteo. Estados Unidos: inglés (con versión en español).
  benefitsByCountry.mx[0].name = { es: 'Envío gratis', en: 'Free shipping' };
  benefitsByCountry.mx[1].name = { es: '5% de descuento pagando por transferencia', en: '5% off with bank transfer' };
  benefitsByCountry.mx[2].name = { es: '10% de descuento en toda tu compra', en: '10% off your whole order' };
  benefitsByCountry.us[0].name = { es: 'Envío gratis', en: 'Free shipping' };
  benefitsByCountry.us[1].name = { es: '5% de descuento con transferencia bancaria', en: '5% off with bank transfer' };
  benefitsByCountry.us[2].name = { es: '10% de descuento en toda tu compra', en: '10% off your order' };
  var couponTiers = benefitsByCountry.ar.slice();

  function benefitsFor(countryId) { return benefitsByCountry[countryId] || benefitsByCountry.ar; }
  function useCountry(countryId) {
    var list = benefitsFor(countryId);
    couponTiers.length = 0;
    list.forEach(function (b) { couponTiers.push(b); });
  }
  function setBenefits(countryId, list, extra) {
    if (list) {
      list = list.slice().sort(function (a, b) { return a.points - b.points; });
      benefitsByCountry[countryId] = list;
    }
    var c = findCountry(countryId);
    if (c && extra && extra.site) {
      c.site = String(extra.site).replace(/^https?:\/\//, '').replace(/\/.*$/, '');
      c.storeUrl = 'https://' + c.site + '/';
    }
    useCountry(countryId);
  }

  window.VS_CONFIG = {
    brand: 'Vans',
    countries: countries,
    outfits: outfits,
    characters: characters,
    couponTiers: couponTiers,
    benefitsFor: benefitsFor,
    useCountry: useCountry,
    setBenefits: setBenefits,
    minAge: 13,
    leadsEndpoint: null,
    couponEndpoint: null,
    classics: classics,
    /* Premio único de la campaña: el mismo cupón para todos, sin importar el puntaje.
       Para cambiar el código o la fecha, se edita SOLO este bloque. */
    coupon: {
      code: 'VANS-GAME',
      benefit: { es: 'Envío gratis', en: 'Free shipping' },
      note: { es: 'Acumulable con los beneficios del sitio', en: 'Stacks with other offers on the site' },
      validUntil: { es: 'Válido hasta el 1 de febrero', en: 'Valid until February 1' },
      site: 'www.vans.com.ar',
      url: 'https://www.vans.com.ar/'
    },
    storeUrl: 'https://www.vans.com.ar/',
    privacyUrl: '#',
    termsUrl: '#',
    defaultLang: 'es',
    findCountry: findCountry,
    findCity: findCity,
    findOutfit: findOutfit,
    siteFor: siteFor
  };
})();
