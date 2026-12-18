// Türetilmiş IFC modelini three.js nesnelerine çevirir: malzemeler, cam, kubbe/minare, kat bilgisi, coğrafi konum.
// Turns a derived IFC model into three.js meshes (materials, glass, dome/minaret, storeys, geographic origin).
// bim.html (tek yapı) ve katmanlar/bim.js (3B şehirde yerinde) aynı malzemeyi kullanır.
//
// Modelin yerel başlangıcı taban çokgeninin ilk köşesidir (IfcSite RefLatitude/RefLongitude), eksenler UTM ızgarası
// (x doğu, y kuzey, metre). web-ifc bunu y yukarı çevirir: three'de x doğu, y yukarı, z −kuzey (ızgara). Görüntüleyici
// gerçek kuzeye göre çizdiği için yerleştirirken UTM yakınsama açısı kadar döndürülür (yerlestir()).
import * as THREE from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import { KOK } from "./ayarlar.js";

export const SINIF = { IfcWall: ["Duvar ve parapet", 0xe6dfd3], IfcSlab: ["Döşeme ve kat silmesi", 0xb9bec4], IfcWindow: ["Pencere", 0x5aa0d8],
  IfcDoor: ["Kapı", 0x8a5a3b], IfcRoof: ["Çatı", 0xb5533c], IfcRailing: ["Korkuluk", 0x3a3f45], IfcCovering: ["Kaide ve harpuşta", 0x938f88],
  IfcBuildingElementProxy: ["Denizlik", 0x938f88], Kubbe: ["Kubbe", 0x8d9aa5], Minare: ["Minare", 0xf1ede4] };
const SINIF_C = { IfcWall: [0.90, 0.87, 0.80, 1], IfcSlab: [0.95, 0.95, 0.93, 1], IfcWindow: [0.2, 0.27, 0.33, 0.3], IfcDoor: [0.24, 0.26, 0.28, 1],
  IfcRoof: [0.64, 0.31, 0.22, 1], Kubbe: [0.47, 0.50, 0.54, 1], Minare: [0.90, 0.88, 0.82, 1] };

// ---- dokular (ambientCG CC0, doku/LISANS.md) ve prosedürel sıva
const TL = new THREE.TextureLoader();
const doku = (ad, renk) => { const t = TL.load(`${KOK}/doku/${ad}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (renk) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
export function siva() { const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d"), d = x.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) { const v = 226 + (Math.random() * 29 | 0); d.data.set([v, v, v, 255], i * 4); }
  x.putImageData(d, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; }
let _D = null;
export const D = () => _D ??= { siva: siva(), betonN: doku("Concrete034_NormalGL"), beton: doku("Concrete034_Color", 1),
  kiremit: doku("RoofingTiles006_Color", 1), kiremitN: doku("RoofingTiles006_NormalGL"), kiremitR: doku("RoofingTiles006_Roughness"),
  parke: doku("PavingStones070_Color", 1), parkeN: doku("PavingStones070_NormalGL") };
// dünya koordinatından UV (baskın normal ekseni; 1 birim = 1 m)
export function dunyaUV(g, olcek) { const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)); let u, v;
    if (ay >= ax && ay >= az) { u = p.getX(i); v = p.getZ(i); } else if (ax >= az) { u = p.getZ(i); v = p.getY(i); } else { u = p.getX(i); v = p.getY(i); }
    uv[i * 2] = u / olcek; uv[i * 2 + 1] = v / olcek; }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2)); }

// eskime (temsilî): zemine yakın 1,3 m koyulaşma ve hafif düşey lekeler; modelin kendi y'si (zemin = 0) üstünden
function eskit(m) { m.onBeforeCompile = sh => {
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vYerel; varying vec3 vDunya;")
    .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvYerel = transformed; vDunya = (modelMatrix * vec4(transformed, 1.0)).xyz;");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vYerel; varying vec3 vDunya;\nfloat hs(float n){return fract(sin(n)*43758.5453);}")
    .replace("#include <map_fragment>", `#include <map_fragment>
      float zemin = smoothstep(1.3, 0.0, vYerel.y);
      float serit = hs(floor((vDunya.x + vDunya.z) * 1.7)) * 0.08 * smoothstep(0.0, 6.0, vYerel.y);
      diffuseColor.rgb *= 1.0 - zemin * 0.22 - serit;`); };
  m.customProgramCacheKey = () => "ifc_eskit2"; }

// cam: pencere arkasında temsilî oda (iç mekân paralaksı), perde ve bazı odalarda ışık
export const CAM_IC = new THREE.MeshPhysicalMaterial({ color: 0x0b1016, roughness: 0.03, metalness: 0.0, envMapIntensity: 2.0, ior: 1.52, specularIntensity: 1 });
CAM_IC.customProgramCacheKey = () => "ifc_cam_ic";
CAM_IC.onBeforeCompile = sh => {
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying vec3 vWN;")
    .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);");
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
    varying vec3 vWP; varying vec3 vWN;
    float h1(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
    vec3 oda(vec3 wp, vec3 nn, vec3 cam) {
      vec3 n = normalize(vec3(nn.x, 0.0, nn.z)); if (dot(cam - wp, n) < 0.0) n = -n;
      vec3 tx = normalize(cross(vec3(0.0, 1.0, 0.0), n));
      vec3 V = normalize(wp - cam);
      vec3 p = vec3(dot(wp, tx), wp.y, 0.0), d = vec3(dot(V, tx), V.y, dot(V, -n));
      float W = 3.2, H = 3.2, D = 4.5;
      vec2 c = floor(vec2(p.x / W, (p.y - 0.25) / H)); float x0 = c.x * W, y0 = c.y * H + 0.25;
      float r = h1(vec3(c, floor(dot(wp, n) * 3.0)));
      float tX = (d.x > 0.0 ? x0 + W - p.x : x0 - p.x) / d.x, tY = (d.y > 0.0 ? y0 + H - p.y : y0 - p.y) / d.y, tZ = D / max(d.z, 1e-3);
      float t = min(tX, min(tY, tZ)); vec3 q = p + d * t;
      vec3 duvar = mix(vec3(0.78, 0.74, 0.66), vec3(0.70, 0.76, 0.80), step(0.6, r));
      vec3 renk;
      if (t == tZ) renk = duvar * 0.9;
      else if (t == tX) renk = duvar * 0.75;
      else if (d.y < 0.0) renk = mix(vec3(0.42, 0.30, 0.20), vec3(0.55, 0.55, 0.52), step(0.5, fract(r * 7.0)));
      else renk = vec3(0.92) * (1.0 + 0.6 * step(0.55, r));
      renk *= mix(1.0, 0.45, clamp(t / (D * 1.4), 0.0, 1.0));
      float u = (p.x - x0) / W;
      float perde = step(0.35, fract(r * 13.0)) * (smoothstep(0.30, 0.22, u) + smoothstep(0.70, 0.78, u));
      renk = mix(renk, mix(vec3(0.85, 0.80, 0.70), vec3(0.60, 0.42, 0.35), step(0.7, fract(r * 29.0))), clamp(perde, 0.0, 1.0) * 0.85);
      float isik = mix(0.13, 0.42, step(0.82, r));
      vec3 s = renk * isik;
      return (abs(s.r) < 1e20 && abs(s.g) < 1e20 && abs(s.b) < 1e20) ? clamp(s, 0.0, 4.0) : vec3(0.0);
    }`).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += oda(vWP, vWN, cameraPosition);");
};

const mat = {};
// IFC yüzey rengi (IfcSurfaceStyle) + sınıfa göre doku; anahtar renk ve sınıftan, modeller arasında paylaşılır
export function malzeme(sinif, c) {
  const anahtar = `${sinif}|${c.x.toFixed(3)}|${c.y.toFixed(3)}|${c.z.toFixed(3)}|${c.w.toFixed(2)}`;
  if (mat[anahtar]) return mat[anahtar];
  const d = D(), renk = new THREE.Color().setRGB(c.x, c.y, c.z, THREE.SRGBColorSpace);
  let m;
  if (c.w < 0.99) m = new THREE.MeshPhysicalMaterial({ color: renk, transparent: true, opacity: Math.max(0.45, c.w), roughness: 0.04, metalness: 0.15,
    envMapIntensity: 1.8, side: THREE.DoubleSide, depthWrite: false });
  // kurşun kaplama mat ve açık gri görünür (cilalı metal değil)
  else if (sinif === "Kurşun") m = new THREE.MeshStandardMaterial({ color: renk.clone().lerp(new THREE.Color(0xc9ccd0), 0.3), metalness: 0.35, roughness: 0.55, map: d.beton, userData: { olcek: 1.5 }, side: THREE.DoubleSide });
  else if (c.x > 0.7 && c.z < 0.4 && c.y > 0.55) m = new THREE.MeshStandardMaterial({ color: renk, metalness: 0.9, roughness: 0.25, side: THREE.DoubleSide });  // alem
  else if (sinif === "IfcRoof" && c.x > 0.5 && c.y < 0.4) m = new THREE.MeshStandardMaterial({ map: d.kiremit, normalMap: d.kiremitN, roughnessMap: d.kiremitR,
    color: 0xffffff, side: THREE.DoubleSide, userData: { olcek: 2.5 } });
  else if (sinif === "IfcWall" || (sinif === "IfcSlab" && c.x > 0.9)) { m = new THREE.MeshStandardMaterial({ color: renk, map: d.siva, normalMap: d.betonN,
    normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.92, side: THREE.DoubleSide, userData: { olcek: 3 } }); eskit(m); }
  // düz çatı: koyu beton dokusu rengi çok karartıyor, açık çakıl/membran tonuna yaklaştır
  else if (sinif === "IfcRoof") m = new THREE.MeshStandardMaterial({ color: renk.clone().lerp(new THREE.Color(0xe3e0d8), 0.5),
    map: d.beton, normalMap: d.betonN, roughness: 0.95, envMapIntensity: 0.5, side: THREE.DoubleSide, userData: { olcek: 2 } });
  else if (sinif === "IfcCovering" || sinif === "IfcBuildingElementProxy") m = new THREE.MeshStandardMaterial({ color: renk,
    map: d.beton, normalMap: d.betonN, roughness: 0.85, side: THREE.DoubleSide, userData: { olcek: 2 } });
  else m = new THREE.MeshStandardMaterial({ color: renk, roughness: sinif === "IfcWindow" || sinif === "IfcDoor" ? 0.45 : 0.8, side: THREE.DoubleSide });
  return mat[anahtar] = m;
}

// IfcCompoundPlaneAngleMeasure [d, m, s, milyonda s] → ondalık derece
const dms = a => { if (!a || !a.length) return null; const v = a.map(x => +(x?.value ?? x)); const s = Math.sign(v[0]) || Math.sign(v[1]) || 1;
  return s * (Math.abs(v[0]) + Math.abs(v[1] || 0) / 60 + (Math.abs(v[2] || 0) + Math.abs(v[3] || 0) / 1e6) / 3600); };

// IFC baytları → { grup, nesneler, katlar, say, lejRenk, lon0, lat0, dilim, kenarlar }
// W: web-ifc modülü, api: başlatılmış IfcAPI. Model kapatılır (CloseModel) ve bellekte yalnız three geometrisi kalır; kapat=false ise açık kalır.
export function ifcCevir(W, api, veri, { kapat = true } = {}) {
  const bayt = new Uint8Array(veri);
  const mid = api.OpenModel(bayt);
  const metin = new TextDecoder().decode(bayt.subarray(0, Math.min(bayt.length, 400000)));
  const dilim = +(metin.match(/UTM(\d\d)N_orijin/)?.[1] || 0);
  const STILSIZ = api.GetLineIDsWithType(mid, W.IFCSURFACESTYLE).size() === 0;
  // IfcSite: (d,m,s,milyonda s) çiftleri; metinden okunur (web-ifc'nin dönüş biçimi sürüme göre değişiyor)
  let lon0 = null, lat0 = null;
  { const g = metin.match(/IFCSITE\([^;]*?\((-?\d+),(-?\d+),(-?\d+)(?:,(-?\d+))?\),\((-?\d+),(-?\d+),(-?\d+)(?:,(-?\d+))?\)/);
    if (g) { lat0 = dms(g.slice(1, 5).map(x => +(x || 0))); lon0 = dms(g.slice(5, 9).map(x => +(x || 0))); } }
  const katlar = [], elemanKat = new Map();
  const ids = api.GetLineIDsWithType(mid, W.IFCBUILDINGSTOREY);
  for (let i = 0; i < ids.size(); i++) { const s = api.GetLine(mid, ids.get(i)); katlar.push({ id: s.expressID, ad: s.Name?.value, z: s.Elevation?.value ?? 0 }); }
  katlar.sort((a, b) => a.z - b.z);
  const rel = api.GetLineIDsWithType(mid, W.IFCRELCONTAINEDINSPATIALSTRUCTURE);
  for (let i = 0; i < rel.size(); i++) { const l = api.GetLine(mid, rel.get(i)); const ki = katlar.findIndex(k => k.id === l.RelatingStructure.value);
    for (const e of l.RelatedElements) elemanKat.set(e.value, ki); }
  const grup = new THREE.Group(), nesneler = [], say = {}, lejRenk = {}, adlar = new Map();
  api.StreamAllMeshes(mid, m => {
    const l = api.GetLine(mid, m.expressID); const tip = api.GetNameFromTypeCode(l.type);
    const sinif = tip === "IfcRoof" && l.Name?.value === "Kubbe" ? "Kubbe" : (tip === "IfcBuildingElementProxy" && l.ObjectType?.value === "Minare" ? "Minare" : tip);
    adlar.set(m.expressID, l.Name?.value ?? "");
    const pgs = m.geometries;
    for (let i = 0; i < pgs.size(); i++) { const pg = pgs.get(i); const geo = api.GetGeometry(mid, pg.geometryExpressID);
      const v = api.GetVertexArray(geo.GetVertexData(), geo.GetVertexDataSize()), ix = api.GetIndexArray(geo.GetIndexData(), geo.GetIndexDataSize());
      const bg = new THREE.BufferGeometry(); const pos = new Float32Array(v.length / 2), nor = new Float32Array(v.length / 2);
      for (let k = 0; k < v.length / 6; k++) { pos.set(v.subarray(k * 6, k * 6 + 3), k * 3); nor.set(v.subarray(k * 6 + 3, k * 6 + 6), k * 3); }
      bg.setAttribute("position", new THREE.BufferAttribute(pos, 3)); bg.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); bg.setIndex(new THREE.BufferAttribute(ix.slice(), 1));
      bg.applyMatrix4(new THREE.Matrix4().fromArray(pg.flatTransformation));
      if (sinif === "Kubbe" || sinif === "Minare") { const yal = new THREE.BufferGeometry(); yal.setAttribute("position", bg.attributes.position); yal.setIndex(bg.index);
        const yu = mergeVertices(yal, 1e-3); yu.computeVertexNormals(); bg.copy(yu); }
      const c = STILSIZ ? (k => ({ x: k[0], y: k[1], z: k[2], w: k[3] }))(SINIF_C[sinif] ?? [0.8, 0.8, 0.78, 1]) : pg.color;
      const mt = malzeme(sinif === "Kubbe" ? "Kurşun" : sinif === "Minare" ? "IfcCovering" : sinif, c);
      if (mt.userData.olcek) dunyaUV(bg, mt.userData.olcek);
      const camMi = sinif === "IfcWindow" && (c.w < 0.99 || (Math.abs(c.x - 0.20) < 0.03 && Math.abs(c.y - 0.27) < 0.03 && Math.abs(c.z - 0.33) < 0.03));
      const ms = new THREE.Mesh(bg, camMi ? CAM_IC : mt); ms.castShadow = c.w >= 0.99; ms.receiveShadow = true;
      ms.userData = { eid: m.expressID, sinif, kat: elemanKat.get(m.expressID) ?? 0, ad: l.Name?.value ?? "" };
      if (c.w >= 0.99) lejRenk[sinif] ??= `rgb(${c.x * 255 | 0},${c.y * 255 | 0},${c.z * 255 | 0})`;
      grup.add(ms); nesneler.push(ms); geo.delete(); }
    say[sinif] = (say[sinif] || 0) + 1;
  });
  if (kapat) api.CloseModel(mid);
  return { grup, nesneler, katlar, say, lejRenk, lon0, lat0, dilim, mid: kapat ? null : mid, kenarlar: tabanKenarlari(nesneler) };
}

// zemin kat döşemesinin üst yüzünden taban çokgeninin sınır kenarları (yerel x, z); karodaki aynı binayı kırpmak için
export function tabanKenarlari(nesneler) {
  const d0 = nesneler.filter(o => o.userData.sinif === "IfcSlab" && o.userData.kat === 0 && /^Döşeme 0$/.test(o.userData.ad));
  const kaynak = d0.length ? d0 : nesneler.filter(o => o.userData.sinif === "IfcSlab" && o.userData.kat === 0);
  const say = new Map(), nk = (x, z) => `${Math.round(x * 50)},${Math.round(z * 50)}`;
  for (const o of kaynak) { const g = o.geometry, p = g.attributes.position, I = g.index.array;
    for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2];
      const ux = p.getX(b) - p.getX(a), uy = p.getY(b) - p.getY(a), uz = p.getZ(b) - p.getZ(a), vx = p.getX(c) - p.getX(a), vy = p.getY(c) - p.getY(a), vz = p.getZ(c) - p.getZ(a);
      const ny = uz * vx - ux * vz, nl = Math.hypot(uy * vz - uz * vy, ny, ux * vy - uy * vx); if (nl < 1e-9 || Math.abs(ny / nl) < 0.9) continue;
      for (const [i, j] of [[a, b], [b, c], [c, a]]) { const ka = nk(p.getX(i), p.getZ(i)), kb = nk(p.getX(j), p.getZ(j)); if (ka === kb) continue;
        const k = ka < kb ? ka + "|" + kb : kb + "|" + ka; const e = say.get(k); if (e) e.n++; else say.set(k, { n: 1, x1: p.getX(i), z1: p.getZ(i), x2: p.getX(j), z2: p.getZ(j) }); } } }
  // üst ve alt yüz aynı kenarları verir: bir yüzde tek kez geçen kenar sınırdır; iki yüzden gelince 2 olur
  const kenar = []; for (const e of say.values()) if (e.n <= 2) kenar.push([e.x1, e.z1, e.x2, e.z2]);
  return kenar;
}

// UTM ızgara kuzeyi ile gerçek kuzey arasındaki açı (radyan; ızgara kuzeyi gerçek kuzeyin doğusundaysa pozitif)
export function yakinsama(lon, lat, dilim) {
  const z = dilim || Math.floor((lon + 180) / 6) + 1, l0 = (z - 1) * 6 - 180 + 3;
  return Math.atan(Math.tan((lon - l0) * Math.PI / 180) * Math.sin(lat * Math.PI / 180));
}

// ana hat çizgileri (BIM vurgusu): keskin kenarlar, renkli ve hafif saydam
const CIZGI = new Map();
export function anaHat(nesneler, renk = 0x1f6feb, opaklik = 0.55) {
  const k = `${renk}|${opaklik}`;
  const m = CIZGI.get(k) ?? CIZGI.set(k, new THREE.LineBasicMaterial({ color: renk, transparent: true, opacity: opaklik, depthWrite: false })).get(k);
  const g = new THREE.Group();
  for (const o of nesneler) { const s = o.userData.sinif; if (s === "IfcWindow" || s === "IfcBuildingElementProxy" || s === "IfcRailing") continue;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 35), m); e.position.copy(o.position); e.userData.sinif = s; e.userData.kat = o.userData.kat; g.add(e); }
  return g;
}
