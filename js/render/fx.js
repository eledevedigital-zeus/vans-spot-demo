/* VS_FX — calidad de imagen de Vans Spot (compu): materiales físicos con reflejo del cielo, interiores con profundidad
 * detrás de los vidrios, desgaste de superficies, oclusión ambiental, resplandor y corrección de color.
 * En celular queda apagado (VS_FX.on = false) y el mundo usa los materiales simples de siempre.
 * ?graficos=baja lo apaga; ?graficos=alta lo prende también en celular.
 */
(function (root) {
  'use strict';
  const T = root.THREE, FX = root.VS_FX = { on: false, post: false, ao: 1, bloom: 1 };
  if (!T) return;
  let R = null, scene = null, cam = null, pm = null, envRT = null;
  const uSun = { value: new T.Vector3(0, 1, 0) }, uSunC = { value: new T.Color('#ffd9a8') };

  FX.init = function (renderer, sc, camera, touch, gfx) {
    R = renderer; scene = sc; cam = camera;
    FX.on = gfx !== 'baja' && (!touch || gfx === 'alta') && !!(R.capabilities && R.capabilities.isWebGL2);
    FX.post = FX.on && !!R.extensions.get('EXT_color_buffer_float');
  };

  // ---------------------------------------------------------------- ruido y ganchos de shader
  const NOISE = `
float fh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float fn2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1,1)),f.x),f.y);}
uniform sampler2D fxN;
float ff(vec2 p){return texture2D(fxN,p*.03125).r;}`;
  // ruido precalculado en una textura repetible: mucho más liviano que calcularlo por píxel
  const uN = { value: null };
  function noiseTex() {
    const S = 256, d = new Uint8Array(S * S * 4), rnd = []; for (let i = 0; i < 4096; i++) { const x = Math.sin(i * 127.1 + 3.7) * 43758.5453; rnd.push(x - Math.floor(x)); }
    const v = (x, y, n) => rnd[((x % n + n) % n + ((y % n + n) % n) * 131 + n * 17) % 4096], s = (t) => t * t * (3 - 2 * t);
    const at = (u, w, n) => { const X = u * n, Y = w * n, i = Math.floor(X), j = Math.floor(Y), a = s(X - i), b = s(Y - j); return (v(i, j, n) * (1 - a) + v(i + 1, j, n) * a) * (1 - b) + (v(i, j + 1, n) * (1 - a) + v(i + 1, j + 1, n) * a) * b; };
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const u = x / S, w = y / S, q = at(u, w, 32) * 0.55 + at(u, w, 64) * 0.28 + at(u, w, 128) * 0.17, k = (y * S + x) * 4; d[k] = d[k + 1] = d[k + 2] = q * 255; d[k + 3] = 255; }
    const t = new T.DataTexture(d, S, S, T.RGBAFormat); t.wrapS = t.wrapT = T.RepeatWrapping; t.magFilter = T.LinearFilter; t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
  }
  const VARY = 'varying vec3 vFP;varying vec3 vFN;\n', VERT_B = `
{vec4 fp=vec4(transformed,1.);vec3 fN=objectNormal;
#ifdef USE_INSTANCING
fp=instanceMatrix*fp;fN=mat3(instanceMatrix)*fN;
#endif
vFP=(modelMatrix*fp).xyz;vFN=mat3(modelMatrix)*fN;}`;
  function hook(m, key, frag) {
    const prev = m.onBeforeCompile, pk = m.customProgramCacheKey ? m.customProgramCacheKey.bind(m) : null, had = m.__fxPrev;
    m.onBeforeCompile = (sh, r) => {
      if (had && prev) prev.call(m, sh, r);
      if (!uN.value) uN.value = noiseTex(); sh.uniforms.fxN = uN;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + VARY).replace('#include <project_vertex>', VERT_B + '\n#include <project_vertex>');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + VARY + NOISE);
      frag(sh);
    };
    m.customProgramCacheKey = () => 'fx-' + key + (had && pk ? pk() : '');
    return m;
  }
  // desgaste: manchas, chorreaduras en paredes, zócalo sucio y variación de brillo
  const WEAR = `
{vec3 nW=normalize(vFN);float up=abs(nW.y);vec2 wp=up>.6?vFP.xz:(abs(nW.x)>abs(nW.z)?vFP.zy:vFP.xy);
float far=1.-smoothstep(50.,160.,length(vFP-cameraPosition));
float a=ff(wp*.9),g=ff(wp*9.);float w=1.-up;
float streak=ff(vec2((abs(nW.x)>abs(nW.z)?vFP.z:vFP.x)*2.4,vFP.y*.13+3.));
float grime=w*smoothstep(1.1,0.,vFP.y+a*.7)*.30;
fxR=(a-.5)*.22+(g-.5)*.14;
diffuseColor.rgb*=1.+(a-.5)*.20*AMT+(g-.5)*.16*far*AMT-w*smoothstep(.55,.85,streak)*.16*AMT-grime*AMT;}`;
  const wearGL = (amt) => WEAR.replace(/AMT/g, amt.toFixed(2));
  function wear(m, amt) {
    return hook(m, 'wear' + amt, (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\nfloat fxR=0.;' + wearGL(amt))
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(roughnessFactor+fxR,.05,1.);');
    });
  }
  // habitación detrás del vidrio (interior mapping). p = coordenadas de módulo, N = normal de mundo.
  const ROOM = `
vec3 fxRoom(vec2 p,vec3 N,float shop){
 vec2 c=floor(p),f=fract(p);vec3 v=normalize(vFP-cameraPosition);vec3 Tn=vec3(N.z,0.,-N.x);
 vec3 d=vec3(dot(v,Tn),v.y,-dot(v,N));d.z=max(d.z,.02);float D=shop>.5?1.15:.95;
 vec2 s=sign(d.xy)+vec2(1e-4);vec2 tx=((s*.5+.5)-f)/(d.xy+s*1e-4);float tz=D/d.z;float t=min(min(tx.x,tx.y),tz);
 vec3 q=vec3(f,0.)+d*t;float h=fh(c+3.1),h2=fh(c+41.7);
 vec3 wall=mix(vec3(.62,.54,.44),mix(vec3(.50,.55,.58),vec3(.60,.42,.34),h2),step(.45,h));vec3 col;
 if(t==tz){col=wall*.85;
  if(shop>.5){vec2 g=vec2(q.x*(7.+floor(h2*8.)),q.y*(4.+floor(h*3.)));vec2 gi=floor(g),gf=fract(g);float it=fh(gi+c*17.);
   float bk=step(.5,fh(gi+c*5.3+2.));float item=step(.18,it)*step(.08,gf.x)*step(gf.x,.55+it*.4)*step(.12,gf.y)*step(gf.y,.5+it*.4);item*=.35+.65*bk;
   vec3 ic=mix(vec3(.85,.82,.76),mix(vec3(.10,.11,.12),mix(vec3(.72,.14,.12),vec3(.15,.30,.45),step(.5,fract(it*9.))),step(.35,it)),step(.22,it));
   col=mix(wall*.55,ic,item);col=mix(col,vec3(.34,.22,.14),step(gf.y,.11));}
  else{float pic=step(.28,q.x)*step(q.x,.62)*step(.45,q.y)*step(q.y,.75);col=mix(col,vec3(.22,.24,.26)+h2*.25,pic);col=mix(col,vec3(.25,.17,.12),step(q.y,.3)*step(.15,q.x)*step(q.x,.15+.6*h));}}
 else if(t==tx.y){col=d.y>0.?vec3(.80,.77,.70):vec3(.30,.21,.15);}
 else col=wall*.66;
 float lit=shop>.5?.9:step(.66,h2)*(.35+.65*h);
 float fall=1.-.55*q.z/D;vec3 lamp=mix(vec3(1.,.80,.55),vec3(.95,.97,1.),step(.75,h));
 col*=lamp*lit*(shop>.5?1.35:1.25)*fall+vec3(.13,.16,.20)*(1.-.7*q.z/D);
 if(shop<.5){float cw=.06+.26*h;float side=min(f.x-.24,.76-f.x);float cur=smoothstep(cw+.012,cw-.012,side)*step(.25,h2);
  col=mix(col,vec3(.74,.70,.62)*(.30+.10*sin(f.x*160.)+lit*.32),cur*.88);}
 return col;}`;
  FX.time = { value: 0 };
  // piedra de los monumentos: sillares con junta, vetas y tono desparejo
  FX.stone = function (joint) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMapIntensity: 0.65 }); m.__fx = true;
    return hook(m, 'piedra' + joint, (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>'+String.fromCharCode(10)+'float fxR=0.;' + wearGL(0.9) + `
{vec3 q=abs(normalize(vFN));vec2 p=q.y>.6?vFP.xz:(q.x>q.z?vFP.zy:vFP.xy);p/=vec2(1.5,.75);float r=floor(p.y);p.x+=mod(r,2.)*.5;vec2 f=fract(p),w=fwidth(p)+.008;
float l=min(smoothstep(0.,w.x*1.6,min(f.x,1.-f.x)),smoothstep(0.,w.y*1.6,min(f.y,1.-f.y)));float fade=1.-smoothstep(.12,.5,max(w.x,w.y));
float id=fh(vec2(floor(p.x),r));float vein=smoothstep(.10,.0,abs(ff(p*1.7+ff(p*.9)*3.)-.5));
diffuseColor.rgb*=1.-(1.-l)*fade*${joint.toFixed(2)};diffuseColor.rgb*=1.+(id-.5)*.05*fade-vein*.06;fxR+=(id-.5)*.1;}`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>'+String.fromCharCode(10)+'roughnessFactor=clamp(roughnessFactor+fxR,.2,1.);');
    });
  };
  FX.facade = function (map, data, n, modern) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, map, bumpMap: data, bumpScale: modern ? 1.2 : 2.6, roughness: 0.85, metalness: 0, envMapIntensity: 0.75 });
    m.__fx = true;
    return hook(m, 'fac' + n, (sh) => {
      sh.uniforms.fxData = { value: data };
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D fxData;\n' + ROOM + '\nvoid main() {')
        .replace('#include <map_fragment>', '#include <map_fragment>\nfloat fxG=texture2D(fxData,vMapUv).b;vec3 fxE=vec3(0.);float fxR=0.;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n' + wearGL(0.75) + `
{vec2 p=vMapUv*${n.toFixed(1)};float det=1.-smoothstep(.18,.6,max(fwidth(p.x),fwidth(p.y)));
 vec3 room=mix(vec3(.10,.11,.12),fxRoom(p,normalize(vFN),0.),det);
 vec3 V=normalize(cameraPosition-vFP);float fr=pow(1.-clamp(dot(normalize(vFN),V),0.,1.),4.);
 fxE=room*fxG*(1.-.75*fr)*.62;diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.015,.02,.025),fxG);}`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(clamp(roughness+fxR,.3,1.),.06+fh(floor(vMapUv*' + n.toFixed(1) + '))*.05,fxG);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=fxE;');
    });
  };
  FX.shop = function (win) {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.06, envMapIntensity: 0.8 });
    m.defines = Object.assign({}, m.defines, { USE_UV: '' }); m.__fx = true;
    return hook(m, win ? 'win' : 'shop', (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', ROOM + '\nvoid main() {')
        .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 fxE;{vec3 V=normalize(cameraPosition-vFP);float fr=pow(1.-clamp(dot(normalize(vFN),V),0.,1.),4.);' + (win ? 'fxE=fxRoom(vUv,normalize(vFN),0.)*.62*(1.-.75*fr);' : 'fxE=fxRoom(vUv,normalize(vFN),1.)*mix(vec3(1.),diffuseColor.rgb*1.15,.6)*(1.-.75*fr);') + 'vec2 e=abs(fract(vUv)-.5);fxE*=1.-.8*step(.487,e.x);diffuseColor.rgb=vec3(.015);}')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance+=fxE;');
    });
  };
  const KEEP = ['name', 'color', 'map', 'vertexColors', 'side', 'alphaTest', 'transparent', 'opacity', 'depthWrite', 'depthTest', 'polygonOffset', 'polygonOffsetFactor', 'polygonOffsetUnits', 'emissiveIntensity', 'emissiveMap', 'bumpMap', 'bumpScale', 'normalMap', 'flatShading', 'fog', 'visible', 'blending', 'toneMapped'];
  // piso: material físico (la foto y el relieve se cargan después sobre el mismo objeto)
  FX.ground = function (o, type) {
    const m = new T.MeshStandardMaterial(Object.assign({ roughness: type === 'grass' ? 1 : /asphalt|base|crosswalk/.test(type) ? 0.82 : 0.74, envMapIntensity: 0.55 }, o));
    m.__fx = true;
    if (type === 'crosswalk' && T.TextureLoader) {   // senda: pintura gastada sobre el mismo asfalto fotográfico
      const tA = { value: m.map }, kA = { value: 1 }; new T.TextureLoader().load('assets/tex/asfalto.jpg', (t) => { t.wrapS = t.wrapT = T.RepeatWrapping; t.colorSpace = T.SRGBColorSpace; t.anisotropy = 8; tA.value = t; kA.value = 1.75; });
      return hook(m, 'senda', (sh) => {
        sh.uniforms.tA = tA; sh.uniforms.kA = kA;
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D tA;uniform float kA;'+String.fromCharCode(10)+'void main() {')
          .replace('#include <map_fragment>', 'vec3 as=texture2D(tA,vFP.xz/3.2).rgb;float fw=fwidth(vMapUv.x)*.7+.012;float e=abs(fract(vMapUv.x)-.375);float pt=smoothstep(.25+fw,.25-fw,e+(ff(vFP.xz*14.)-.5)*.02);float wn=smoothstep(.30,.62,ff(vFP.xz*5.)*.6+dot(as,vec3(.33))*1.5);pt*=mix(.28,.97,wn);diffuseColor.rgb=mix(as*kA*vec3(.95,.93,.9),vec3(.80,.78,.73)*(.75+dot(as,vec3(.5))),pt);');
      });
    }
    return wear(m, type === 'grass' ? 0.7 : 0.9);
  };
  // hojas: luz que atraviesa la copa a contraluz
  function leaf(n, m) {
    n.roughness = 0.9; n.envMapIntensity = 0.35;
    n.onBeforeCompile = (sh, r) => {
      m.onBeforeCompile(sh, r); sh.uniforms.fxS = uSun; sh.uniforms.fxC = uSunC;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFP;').replace('#include <project_vertex>', '{vec4 fp=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nfp=instanceMatrix*fp;\n#endif\nvFP=(modelMatrix*fp).xyz;}\n#include <project_vertex>');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFP;uniform vec3 fxS,fxC;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n{float b=pow(max(dot(normalize(vFP-cameraPosition),fxS),0.),3.);totalEmissiveRadiance+=diffuseColor.rgb*fxC*(.05+.55*b);}');
    };
    n.customProgramCacheKey = () => 'fx-leaf' + m.customProgramCacheKey();
    return n;
  }
  // agua: olitas con relieve que se mueven, reflejo del cielo y brillo del sol
  function water(n) {
    n.roughness = 0.14; n.metalness = 0; n.envMapIntensity = 1; n.emissiveIntensity *= 0.35;
    return hook(n, 'agua', (sh) => {
      sh.uniforms.uTime = FX.time;
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uTime;' + String.fromCharCode(10) + 'float wv(vec2 p){return ff(p*.55+vec2(uTime*.5,uTime*.18))*.5+ff(p*1.5-vec2(uTime*.3,-uTime*.6))*.3+ff(p*4.+vec2(uTime*.9,uTime*.4))*.12;}' + String.fromCharCode(10) + 'void main() {')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>' + String.fromCharCode(10) + '{vec2 p=vFP.xz;float e=.09,h=wv(p);vec2 g=vec2(wv(p+vec2(e,0.))-h,wv(p+vec2(0.,e))-h)/e;float k=1.-smoothstep(20.,160.,length(vFP-cameraPosition));normal=normalize((viewMatrix*vec4(normalize(vec3(-g.x,2.2/(.15+.85*k),-g.y)),0.)).xyz);diffuseColor.rgb*=.55+.5*h;}');
    });
  }
  function conv(m) {
    const o = {}; for (const k of KEEP) if (m[k] !== undefined && m[k] !== null) o[k] = m[k];
    if (m.emissive) o.emissive = m.emissive;
    const metal = m.isMeshPhongMaterial, glass = metal && m.transparent;
    const n = new T.MeshStandardMaterial(Object.assign(o, glass ? { roughness: 0.04, metalness: 0, envMapIntensity: 1.1 } : metal ? { roughness: 0.42, metalness: 0.55, envMapIntensity: 1.1 } : { roughness: 0.82, metalness: 0, envMapIntensity: 0.6 }));
    n.userData = Object.assign({}, m.userData); n.__fx = true;
    const custom = Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile');
    if (custom) { n.onBeforeCompile = m.onBeforeCompile; n.customProgramCacheKey = () => 'std-' + m.customProgramCacheKey(); n.__fxPrev = true; }
    if (m.name === 'agua') return water(n);
    if (m.alphaTest && custom) return leaf(n, m);
    if (m.alphaTest || glass || custom) return n;
    return wear(n, m.transparent ? 0.4 : metal ? 0.6 : 1);
  }
  // convierte los materiales simples del nivel ya armado
  FX.upgrade = function (rootObj, track) {
    const cache = new Map(); if (!FX.on) return cache;
    const up = (m) => { if (!m || m.__fx || m.userData.noFx || !(m.isMeshLambertMaterial || m.isMeshPhongMaterial)) return m; if (!cache.has(m)) { const n = conv(m); cache.set(m, n); track(n); } return cache.get(m); };
    rootObj.traverse((o) => { if (o.material) o.material = Array.isArray(o.material) ? o.material.map(up) : up(o.material); });
    return cache;
  };
  // reflejo del cielo + silueta de ciudad, una vez por nivel
  FX.environment = function (sky, sunDir, fogC) {
    if (!FX.on) return;
    if (!pm) pm = new T.PMREMGenerator(R);
    const s = new T.Scene(), k = new T.Mesh(sky.geometry, sky.material); k.frustumCulled = false; s.add(k);
    const base = new T.Color().copy(fogC);
    const gm = new T.MeshBasicMaterial({ color: base.clone().multiplyScalar(0.34), side: T.DoubleSide, toneMapped: false }), floor = new T.Mesh(new T.CircleGeometry(80, 32), gm); floor.rotation.x = -Math.PI / 2; floor.position.y = -2; s.add(floor);
    const bm = new T.MeshBasicMaterial({ color: base.clone().multiplyScalar(0.42), toneMapped: false }), geo = new T.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, h = 10 + ((i * 37) % 17), b = new T.Mesh(geo, bm); b.position.set(Math.cos(a) * 50, h / 2 - 2, Math.sin(a) * 50); b.scale.set(9, h, 9); b.lookAt(0, h / 2 - 2, 0); s.add(b); }
    const u = sky.material.uniforms, old = u.uLin.value; u.uLin.value = 2;
    if (envRT) envRT.dispose();
    envRT = pm.fromScene(s, 0.02, 0.1, 2000); u.uLin.value = old;
    scene.environment = envRT.texture; gm.dispose(); bm.dispose(); geo.dispose(); floor.geometry.dispose();
    uSun.value.copy(sunDir);
  };
  FX.setSun = (c) => uSunC.value.copy(c);

  // ---------------------------------------------------------------- posprocesado
  const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
  let P = null;
  const mat = (frag, u) => new T.ShaderMaterial({ vertexShader: VS, fragmentShader: frag, uniforms: u, depthTest: false, depthWrite: false, toneMapped: false });
  function build() {
    const v = (x) => ({ value: x }), hf = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, stencilBuffer: false };
    const main = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, samples: 4, stencilBuffer: false });
    main.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType);
    const rt8 = () => new T.WebGLRenderTarget(4, 4, Object.assign({}, hf, { type: T.UnsignedByteType }));
    P = { w: 0, h: 0, main, ao: rt8(), ao2: rt8(), b: [0, 1, 2, 3, 4, 5].map(() => new T.WebGLRenderTarget(4, 4, hf)), sc: new T.Scene(), cam: new T.Camera() };
    P.quad = new T.Mesh(new T.PlaneGeometry(2, 2)); P.quad.frustumCulled = false; P.sc.add(P.quad);
    const DEP = 'uniform sampler2D tD;uniform float cn,cf;float lin(vec2 u){float z=texture2D(tD,u).x*2.-1.;return 2.*cn*cf/(cf+cn-z*(cf-cn));}';
    P.mAO = mat(DEP + `varying vec2 vUv;uniform vec2 px;uniform vec2 tf;
vec3 vp(vec2 u){float z=lin(u);return vec3((u*2.-1.)*tf*z,-z);}
float rnd(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){vec3 p=vp(vUv);if(-p.z>120.){gl_FragColor=vec4(1.);return;}
 vec3 l=p-vp(vUv-vec2(px.x,0.)),r=vp(vUv+vec2(px.x,0.))-p,d=p-vp(vUv-vec2(0.,px.y)),u=vp(vUv+vec2(0.,px.y))-p;
 vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(u.z)?d:u));
 float a=rnd(gl_FragCoord.xy)*6.2832,occ=0.;float R=.9;float sr=clamp(R/(-p.z*tf.y)*.5,.004,.16);
 for(int i=0;i<14;i++){float f=(float(i)+.5)/14.;float t=a+f*23.6;vec2 o=vec2(cos(t),sin(t))*sr*sqrt(f);o.x*=tf.y/tf.x;
  vec3 q=vp(vUv+o)-p;float L2=dot(q,q);float c=max(dot(q,n)+p.z*.006-.01,0.)/sqrt(L2+.0004);occ+=c*smoothstep(1.,.2,L2/(R*R*1.6));}
 float ao=clamp(1.-occ/14.*2.1,0.,1.);gl_FragColor=vec4(mix(ao,1.,smoothstep(70.,120.,-p.z)));}`, { tD: v(null), cn: v(1), cf: v(1), px: v(new T.Vector2()), tf: v(new T.Vector2()) });
    P.mBlur = mat(DEP + 'varying vec2 vUv;uniform sampler2D tA;uniform vec2 px;void main(){float z=lin(vUv),s=0.,w=0.;for(int x=-2;x<2;x++)for(int y=-2;y<2;y++){vec2 u=vUv+(vec2(x,y)+.5)*px;float k=exp(-abs(lin(u)-z)*6./(1.+z*.12))+1e-4;s+=texture2D(tA,u).x*k;w+=k;}gl_FragColor=vec4(s/w);}', { tD: v(null), tA: v(null), cn: v(1), cf: v(1), px: v(new T.Vector2()) });
    P.mBright = mat('varying vec2 vUv;uniform sampler2D t;uniform vec2 px;void main(){vec3 s=vec3(0.);for(int x=0;x<2;x++)for(int y=0;y<2;y++){vec3 c=min(texture2D(t,vUv+(vec2(x,y)-.5)*px*2.).rgb,vec3(6.));float l=max(c.r,max(c.g,c.b));s+=c*smoothstep(1.0,2.2,l);}gl_FragColor=vec4(s*.25,1.);}', { t: v(null), px: v(new T.Vector2()) });
    P.mGauss = mat('varying vec2 vUv;uniform sampler2D t;uniform vec2 dr;void main(){vec3 s=texture2D(t,vUv).rgb*.227;s+=(texture2D(t,vUv+dr*1.385).rgb+texture2D(t,vUv-dr*1.385).rgb)*.316;s+=(texture2D(t,vUv+dr*3.231).rgb+texture2D(t,vUv-dr*3.231).rgb)*.0703;gl_FragColor=vec4(s,1.);}', { t: v(null), dr: v(new T.Vector2()) });
    P.mOut = mat(DEP + `varying vec2 vUv;uniform sampler2D tC,tA,b0,b1,b2;uniform float ex,kA,kB;uniform vec2 tf;uniform mat4 cw;uniform vec3 sunD,sunC;
vec3 aces(vec3 c){c*=ex/.6;c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;vec3 a=c*(c+.0245786)-.000090537,b=c*(.983729*c+.4329510)+.238081;c=a/b;return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.);}
void main(){vec3 c=texture2D(tC,vUv).rgb;float z=lin(vUv);float ao=mix(1.,texture2D(tA,vUv).x,kA);
 c*=mix(vec3(.12,.11,.12),vec3(1.),ao);
 vec3 d=normalize(mat3(cw)*vec3((vUv*2.-1.)*tf,-1.));float sd=max(dot(d,sunD),0.);
 c+=sunC*pow(sd,10.)*.07*smoothstep(12.,140.,z)*step(z,900.);
 c+=(texture2D(b0,vUv).rgb*.5+texture2D(b1,vUv).rgb*.3+texture2D(b2,vUv).rgb*.25)*kB*.42;
 c=aces(c);c=mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
 float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.05);c=mix(c,c*c*(3.-2.*c),.32);
 c.g*=.988;c+=vec3(-.002,.0,.003)*(1.-smoothstep(0.,.5,l));
 vec2 q=vUv-.5;c*=1.-dot(q,q)*.34;c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
 gl_FragColor=vec4(c,1.);}`, { tC: v(null), tA: v(null), tD: v(null), b0: v(null), b1: v(null), b2: v(null), cn: v(1), cf: v(1), ex: v(1), kA: v(1), kB: v(1), tf: v(new T.Vector2()), cw: v(new T.Matrix4()), sunD: uSun, sunC: uSunC });
  }
  function size(w, h) {
    if (P.w === w && P.h === h) return; P.w = w; P.h = h;
    P.main.setSize(w, h); const hw = Math.max(2, w >> 1), hh = Math.max(2, h >> 1); P.ao.setSize(hw, hh); P.ao2.setSize(hw, hh);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) P.b[i * 2 + j].setSize(Math.max(2, w >> (2 + i)), Math.max(2, h >> (2 + i)));
  }
  function pass(m, rt) { P.quad.material = m; R.setRenderTarget(rt); R.render(P.sc, P.cam); }
  const sz = new T.Vector2();
  FX.render = function (sky) {
    if (!FX.post) { if (sky) sky.material.uniforms.uLin.value = 0; R.render(scene, cam); return; }
    try {
      if (!P) build();
      R.getDrawingBufferSize(sz); size(sz.x, sz.y);
      if (sky) sky.material.uniforms.uLin.value = 1;
      R.info.autoReset = false; R.info.reset();
      R.setRenderTarget(P.main); R.render(scene, cam);
      const calls = R.info.render.calls, tris = R.info.render.triangles;
      const tf = Math.tan(cam.fov * Math.PI / 360) / (cam.zoom || 1), tx = tf * cam.aspect;
      R.shadowMap.autoUpdate = false;
      const D = P.main.depthTexture, com = (m) => { const u = m.uniforms; if (u.tD) u.tD.value = D; if (u.cn) { u.cn.value = cam.near; u.cf.value = cam.far; } if (u.tf) u.tf.value.set(tx, tf); };
      if (FX.ao > 0) {
        com(P.mAO); P.mAO.uniforms.px.value.set(1 / P.w, 1 / P.h); pass(P.mAO, P.ao);
        com(P.mBlur); P.mBlur.uniforms.tA.value = P.ao.texture; P.mBlur.uniforms.px.value.set(2 / P.w, 2 / P.h); pass(P.mBlur, P.ao2);
      }
      P.mBright.uniforms.t.value = P.main.texture; P.mBright.uniforms.px.value.set(1 / P.w, 1 / P.h); pass(P.mBright, P.b[0]);
      for (let i = 0; i < 3; i++) {
        const a = P.b[i * 2], b = P.b[i * 2 + 1], src = i ? P.b[i * 2 - 2] : a;
        P.mGauss.uniforms.t.value = src.texture; P.mGauss.uniforms.dr.value.set(1 / a.width, 0); pass(P.mGauss, b);
        P.mGauss.uniforms.t.value = b.texture; P.mGauss.uniforms.dr.value.set(0, 1 / a.height); pass(P.mGauss, a);
      }
      const u = P.mOut.uniforms; com(P.mOut); u.tC.value = P.main.texture; u.tA.value = P.ao2.texture; u.b0.value = P.b[0].texture; u.b1.value = P.b[2].texture; u.b2.value = P.b[4].texture;
      u.ex.value = R.toneMappingExposure; u.kA.value = FX.ao; u.kB.value = FX.bloom; u.cw.value.copy(cam.matrixWorld);
      pass(P.mOut, null); R.shadowMap.autoUpdate = true; R.info.autoReset = true; R.info.render.calls = calls; R.info.render.triangles = tris;
    } catch (e) { console.error('[VS_FX] posprocesado apagado', e); FX.post = false; R.setRenderTarget(null); R.shadowMap.autoUpdate = true; R.info.autoReset = true; R.render(scene, cam); }
  };
})(typeof window !== 'undefined' ? window : globalThis);
