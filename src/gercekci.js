// Gercekci gorunum: gokyuzu isigi (HDRI, CC0 Poly Haven), PBR dokular (CC0 ambientCG), yuksek cozunurluklu cephe,
// kil kiremit, ortam golgelemesi (GTAO). Butun iller icin goruntuleyicide uygulanir; veri dosyalarina dokunmaz.
import { HAFIF } from "./ayarlar.js";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { N8AOPass } from "n8ao";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { KOK } from "./ayarlar.js";
import { SU_GLSL, ZAMAN } from "./arazi.js";

// Gün saati: bütün malzemelerin paylaştığı değerler (gece pencere ışığı, cam yansıması)
export const U = { uIsik: { value: 0 } };
// Görsel iyileştirme anahtarları (katman listesindeki kutular; 1 açık, 0 kapalı)
export const GORSEL = { grade: { value: 1 }, kir: { value: 1 } };
export const GUNES = new THREE.Vector3(-500, 900, 300);  // hedefe göre güneş konumu (gölge kamerası için)

const TL = new THREE.TextureLoader();
let ANISO = 8;
function doku(ad, renkli, tekrar = 1) {
  const t = TL.load(`${KOK}/doku/${ad}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO;
  if (renkli) t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(tekrar, tekrar); return t;
}
function pbr(ad, o = {}) {
  return new THREE.MeshStandardMaterial({ map: doku(`${ad}_Color`, true), normalMap: doku(`${ad}_NormalGL`), roughnessMap: doku(`${ad}_Roughness`),
    roughness: 1, metalness: 0, normalScale: new THREE.Vector2(o.ns ?? 1, o.ns ?? 1), color: o.renk ?? 0xffffff, ...(o.ek || {}) });
}
const ofs = (m, f, u) => { m.polygonOffset = true; m.polygonOffsetFactor = f; m.polygonOffsetUnits = u; return m; };

// ---- prosedurel (kod uretimi, dis dosya yok) doseme dokulari: tekrarlanabilir deger gurultusu
function gurultu(N, oktavlar) {
  const out = new Float32Array(N * N); let top = 0;
  for (const [hucre, agirlik] of oktavlar) {
    const m = Math.max(1, Math.round(N / hucre)), G = new Float32Array(m * m).map(() => Math.random()); top += agirlik;
    for (let y = 0; y < N; y++) { const fy = y / N * m, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < N; x++) { const fx = x / N * m, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = G[(y0 % m) * m + x0 % m], b = G[(y0 % m) * m + (x0 + 1) % m], c = G[((y0 + 1) % m) * m + x0 % m], d = G[((y0 + 1) % m) * m + (x0 + 1) % m];
        out[y * N + x] += agirlik * ((a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy); } } }
  for (let i = 0; i < N * N; i++) out[i] /= top; return out;
}
function normaldenDoku(H, N, guc) {  // yukseklik dizisinden normal haritasi
  const c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), im = g.createImageData(N, N), at = (x, y) => H[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (at(x + 1, y) - at(x - 1, y)) * guc, dy = (at(x, y + 1) - at(x, y - 1)) * guc, l = Math.hypot(dx, dy, 1), i = 4 * (y * N + x);
    im.data[i] = (-dx / l * .5 + .5) * 255; im.data[i + 1] = (dy / l * .5 + .5) * 255; im.data[i + 2] = (1 / l * .5 + .5) * 255; im.data[i + 3] = 255; }
  g.putImageData(im, 0, 0); return c;
}
function prosedurel(N, renk, H, guc) {  // renk(i, x, y) -> [r,g,b]
  const c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d"), im = g.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x, [R, G_, B_] = renk(i, x, y); im.data[4 * i] = R; im.data[4 * i + 1] = G_; im.data[4 * i + 2] = B_; im.data[4 * i + 3] = 255; }
  g.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c), n = new THREE.CanvasTexture(normaldenDoku(H, N, guc)); t.colorSpace = THREE.SRGBColorSpace;
  for (const x of [t, n]) { x.wrapS = x.wrapT = THREE.RepeatWrapping; x.anisotropy = ANISO; }
  return { map: t, normalMap: n };
}
const karis = (a, b, t) => a.map((v, k) => v + (b[k] - v) * t);
function cimDoku() {  // kisa bakimli cim (trafik adasi)
  const N = 256, ince = gurultu(N, [[2, 1], [4, .6]]), kaba = gurultu(N, [[64, 1], [24, .6]]);
  return prosedurel(N, i => karis(karis([62, 92, 40], [104, 128, 58], kaba[i]), [40, 60, 28], (1 - ince[i]) * .45).map(v => v | 0), ince, 4);
}
function zeminDoku() {  // bos arazi: cim, kuru ot ve toprak lekeleri (temsili; arazi ortusu verisi degil)
  const N = 512, ince = gurultu(N, [[2, 1], [5, .7]]), orta = gurultu(N, [[40, 1], [16, .5]]), kaba = gurultu(N, [[170, 1], [85, .6]]);
  return prosedurel(N, i => { const cim = karis([88, 104, 58], [122, 126, 76], orta[i]), toprak = karis([128, 112, 84], [150, 136, 106], orta[i]);
    const t = Math.min(1, Math.max(0, (kaba[i] - 0.42) * 3.2)); return karis(karis(cim, toprak, t), [58, 64, 40], (1 - ince[i]) * .35).map(v => v | 0); }, ince, 2.5);
}
function membranDoku() {  // duz cati: bitumlu membran rulolari (1 m) + kir
  const N = 256, ince = gurultu(N, [[2, 1], [6, .5]]), kir = gurultu(N, [[64, 1], [32, .5]]), H = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) H[i] = ince[i] * .6 + ((i % N) % 32 < 2 ? .8 : 0);
  return prosedurel(N, (i, x) => { const ek = x % 32 < 2 ? 1 : 0;
    const b = 150 + (ince[i] - .5) * 30 - kir[i] * 40 - ek * 25; return [b, b * .985, b * .955].map(v => v | 0); }, H, 2);
}

// ---- yol malzemeleri (dunya koordinatli UV: olcek metre/tekrar)
export const YOL_OLCEK = { y_ana: 9, y_ara: 9, y_kaldirim: 2.2, y_yaya: 2.2, y_meydan: 2.2, y_merdiven: 1.5, y_bordur: 0.8, y_toprak: 4, y_ada: 3 };
let YOLM = null;
function yolMalzemeleri() {
  if (YOLM) return YOLM;
  YOLM = {
    y_ana: ofs(pbr("Asphalt025C", { renk: 0xffffff, ns: 0.8 }), -2, -4),
    y_ara: null,  // ana ile ayni malzeme: kose dolgusu ve serit birlesimlerinde ton farki (yama) olmasin
    y_kaldirim: ofs(pbr("PavingStones072", { renk: 0xe8e6e2 }), -2, -4),
    y_yaya: ofs(pbr("PavingStones070", { renk: 0xf0ece4 }), -2, -4),
    y_meydan: ofs(pbr("PavingStones070", { renk: 0xf0ece4 }), -2, -4),
    y_merdiven: ofs(pbr("Concrete034", { renk: 0xdedad2 }), -2, -4),
    y_bordur: Object.assign(ofs(pbr("Concrete034", { renk: 0xd0ccc4 }), -2, -4), { side: THREE.DoubleSide }),
    y_toprak: ofs(new THREE.MeshStandardMaterial({ color: 0xa8916b, roughness: 1 }), -2, -4),
    y_ada: ofs(new THREE.MeshStandardMaterial({ ...cimDoku(), roughness: 0.95, metalness: 0 }), -2, -4),
    y_cizgi: ofs(new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.55 }), -3, -6),
    y_kenar: ofs(new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.55 }), -3, -6),
    y_gecit: ofs(new THREE.MeshStandardMaterial({ color: 0xf6f6f2, roughness: 0.5 }), -4, -8),
    y_direk: new THREE.MeshStandardMaterial({ color: 0x3a3d42, roughness: 0.45, metalness: 0.6 }),
    y_isik: new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.4, emissive: 0xffc27a, emissiveIntensity: 0.0 }),
    y_durak: new THREE.MeshPhysicalMaterial({ color: 0x9fb7c9, roughness: 0.1, metalness: 0, transmission: 0.0, transparent: true, opacity: 0.85 }),
  };
  for (const [k, m] of Object.entries(YOLM)) if (m) m.name = k;
  YOLM.y_ana.color.setRGB(2.4, 2.32, 2.2);  // doku çok koyu ve gök ışığında maviye kaçıyordu: güneşte ağarmış asfalt
  YOLM.y_ara = YOLM.y_ana;
  // asfalt aşınması: dünya UV'sinde düşük ve orta frekanslı ton yamaları (yama onarımı, solma) + ince tane; temsilîdir
  YOLM.y_ana.customProgramCacheKey = () => "asfalt_asinma";
  YOLM.y_ana.onBeforeCompile = sh => {
    sh.uniforms.uAs = ASINMA;
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
      uniform float uAs;
      float hA(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vA(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hA(i), hA(i + vec2(1, 0)), f.x), mix(hA(i + vec2(0, 1)), hA(i + vec2(1, 1)), f.x), f.y); }`)
      .replace("#include <map_fragment>", `#include <map_fragment>
      { vec2 q = vMapUv * 3.0; float a = vA(q * 0.35), b = vA(q * 1.9), c = vA(q * 9.0);
        diffuseColor.rgb *= mix(1.0, 0.80 + 0.30 * a + 0.12 * (b - 0.5) + 0.08 * (c - 0.5), uAs);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.78, 0.76, 0.74), smoothstep(0.72, 0.9, vA(q * 0.6 + 7.0)) * uAs); }`); };
  return YOLM;
}
function dunyaUV(o, olcek) {
  const g = o.geometry, p = g.attributes.position; if (!p) return;
  o.updateWorldMatrix(true, false); const M = o.matrixWorld.elements, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    uv[2 * i] = (M[0] * x + M[4] * y + M[8] * z + M[12]) / olcek; uv[2 * i + 1] = (M[2] * x + M[6] * y + M[10] * z + M[14]) / olcek; }
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
}
export const ASINMA = { value: 1 };   // 0 = asfalt aşınması kapalı (katman listesi)
export function yolGercekci(o) {
  const M = yolMalzemeleri(), ad = o.material?.name; o.receiveShadow = true;
  if (!M[ad]) return false;
  if (YOL_OLCEK[ad]) dunyaUV(o, YOL_OLCEK[ad]);
  if (!o.geometry.attributes.normal) o.geometry.computeVertexNormals();  // GLB'de normal yok: yoksa isik sifir (siyah)
  o.material = M[ad]; o.castShadow = ad === "y_direk" || ad === "y_isik" || ad === "y_durak"; return true;
}

// ---- bina: yuksek cozunurluklu cephe (ayni UV duzeni: 1 tekrar = 1 pencere modulu x 1 kat), kil kiremit
const CEPHE = { apartman: [.28, .72, .27, .73, "balkon"], site: [.18, .82, .27, .73, "bant"], mustakil: [.34, .66, .30, .70, "panjur"],
  kamu: [.22, .78, .2, .8, "kamu"], sanayi: [.08, .92, .78, .90, "sac"], dukkan: [.07, .93, .06, .70, "vitrin"] };
function cepheDoku(k) {
  const [x0, x1, y0, y1, tur] = CEPHE[k], N = 512;
  const c = document.createElement("canvas"); c.width = c.height = N; const g = c.getContext("2d");
  const h = document.createElement("canvas"); h.width = h.height = N; const hg = h.getContext("2d");   // yukseklik (normal icin)
  const rr = document.createElement("canvas"); rr.width = rr.height = N; const rg = rr.getContext("2d"); // puruzluluk
  // duvar: hafif siva gurultusu (renk COLOR_0 ile carpilir)
  const im = g.createImageData(N, N);
  for (let i = 0; i < N * N; i++) { const v = 232 + (Math.random() * 18 - 9) | 0; im.data[4 * i] = im.data[4 * i + 1] = im.data[4 * i + 2] = v; im.data[4 * i + 3] = 255; }
  g.putImageData(im, 0, 0);
  hg.fillStyle = "#808080"; hg.fillRect(0, 0, N, N); rg.fillStyle = "#e6e6e6"; rg.fillRect(0, 0, N, N);
  if (tur === "sac") { for (let x = 0; x < N; x++) { const d = Math.sin(x / N * Math.PI * 2 * 40);
      g.fillStyle = d > 0 ? `rgba(255,255,255,${.07 * d})` : `rgba(0,0,0,${-.12 * d})`; g.fillRect(x, 0, 1, N);
      const hv = 128 + d * 60 | 0; hg.fillStyle = `rgb(${hv},${hv},${hv})`; hg.fillRect(x, 0, 1, N); }
    g.fillStyle = "rgba(0,0,0,.25)"; g.fillRect(0, 0, 4, N); hg.fillStyle = "#505050"; hg.fillRect(0, 0, 4, N); }
  const X0 = x0 * N, X1 = x1 * N, Y0 = (1 - y1) * N, Y1 = (1 - y0) * N, F = N * 0.018;
  // cerceve ve denizlik
  g.fillStyle = "#e9e6df"; g.fillRect(X0 - F, Y0 - F, X1 - X0 + 2 * F, Y1 - Y0 + 2 * F); hg.fillStyle = "#9a9a9a"; hg.fillRect(X0 - F, Y0 - F, X1 - X0 + 2 * F, Y1 - Y0 + 2 * F);
  if (tur !== "vitrin" && tur !== "sac") { g.fillStyle = "#cfc9bd"; g.fillRect(X0 - 2 * F, Y1 + F, X1 - X0 + 4 * F, F * 1.6); hg.fillStyle = "#b0b0b0"; hg.fillRect(X0 - 2 * F, Y1 + F, X1 - X0 + 4 * F, F * 1.6); }
  // cam: gokyuzu yansimasi gradyani
  const gr = g.createLinearGradient(0, Y0, 0, Y1); gr.addColorStop(0, "#8fa6b8"); gr.addColorStop(0.45, "#4d6577"); gr.addColorStop(1, "#2b3a46");
  g.fillStyle = gr; g.fillRect(X0, Y0, X1 - X0, Y1 - Y0); hg.fillStyle = "#3c3c3c"; hg.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  rg.fillStyle = "#1c1c1c"; rg.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  g.fillStyle = "rgba(255,255,255,.18)"; g.beginPath(); g.moveTo(X0 + (X1 - X0) * .15, Y0); g.lineTo(X0 + (X1 - X0) * .35, Y0); g.lineTo(X0 + (X1 - X0) * .05, Y1); g.lineTo(X0, Y1); g.closePath(); g.fill();
  // kayit (dikey/yatay)
  g.fillStyle = "#dcd8d0"; hg.fillStyle = "#909090";
  if (tur !== "sac") { const mx = (X0 + X1) / 2; g.fillRect(mx - F / 2, Y0, F, Y1 - Y0); hg.fillRect(mx - F / 2, Y0, F, Y1 - Y0); }
  if (tur === "kamu") { const my = Y0 + (Y1 - Y0) * .22; g.fillRect(X0, my, X1 - X0, F * .8); hg.fillRect(X0, my, X1 - X0, F * .8); }
  if (tur === "vitrin" || tur === "bant") { const my = Y0 + (Y1 - Y0) * .3; g.fillRect(X0, my, X1 - X0, F * .8); hg.fillRect(X0, my, X1 - X0, F * .8); }
  if (tur === "panjur") { g.fillStyle = "#6d5a45"; for (const xx of [X0 - F - (X1 - X0) * .32, X1 + F]) { g.fillRect(xx, Y0 - F, (X1 - X0) * .32, Y1 - Y0 + 2 * F);
    for (let y = Y0; y < Y1; y += 7) { g.fillStyle = "rgba(0,0,0,.18)"; g.fillRect(xx, y, (X1 - X0) * .32, 2); } g.fillStyle = "#6d5a45"; } }
  if (tur === "balkon") {  // balkon korkulugu (cam alt yarisi)
    const by = Y0 + (Y1 - Y0) * .58; g.fillStyle = "rgba(40,44,50,.85)"; g.fillRect(X0 - 2 * F, by, X1 - X0 + 4 * F, F * .9);
    for (let x = X0 - 2 * F; x < X1 + 2 * F; x += N * .02) g.fillRect(x, by, 2, Y1 + F - by);
    hg.fillStyle = "#c0c0c0"; hg.fillRect(X0 - 2 * F, by, X1 - X0 + 4 * F, F * .9); }
  if (tur === "vitrin") { const tb = N * 0.05; const hue = 0; g.fillStyle = "#2b3138"; g.fillRect(0, tb * .2, N, tb * 2.2);   // tabela bandi
    g.fillStyle = "rgba(255,255,255,.75)"; g.font = `bold ${tb * 1.2}px sans-serif`; g.fillText("", N * .1, tb * 1.8); }
  const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace;
  // normal haritasi: yukseklikten sobel
  const H = hg.getImageData(0, 0, N, N).data, nm = hg.createImageData(N, N), at = (x, y) => H[4 * (((y + N) % N) * N + ((x + N) % N))] / 255;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const dx = (at(x + 1, y) - at(x - 1, y)) * 3, dy = (at(x, y + 1) - at(x, y - 1)) * 3, l = Math.hypot(dx, dy, 1), i = 4 * (y * N + x);
    nm.data[i] = (-dx / l * .5 + .5) * 255; nm.data[i + 1] = (dy / l * .5 + .5) * 255; nm.data[i + 2] = (1 / l * .5 + .5) * 255; nm.data[i + 3] = 255; }
  const nc = document.createElement("canvas"); nc.width = nc.height = N; nc.getContext("2d").putImageData(nm, 0, 0);
  const ntx = new THREE.CanvasTexture(nc), rtx = new THREE.CanvasTexture(rr);
  for (const t of [tx, ntx, rtx]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = ANISO; }
  return { map: tx, normalMap: ntx, roughnessMap: rtx };
}
// Sahte oda: pencere modülü x kat hücresinde kutu; bakış ışını yüzey türevlerinden cephe eksenine çevrilir (dünya ölçüsü)
const ODA_GLSL = `
float h1(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h1(i), h1(i + vec3(1, 0, 0)), f.x), mix(h1(i + vec3(0, 1, 0)), h1(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(h1(i + vec3(0, 0, 1)), h1(i + vec3(1, 0, 1)), f.x), mix(h1(i + vec3(0, 1, 1)), h1(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
vec3 odaRenk(vec3 wp, vec2 uv) {
  vec3 dp1 = dFdx(wp), dp2 = dFdy(wp); vec2 du1 = dFdx(uv), du2 = dFdy(uv);
  float det = du1.x * du2.y - du1.y * du2.x; if (abs(det) < 1e-9) return vec3(0.0);
  vec3 T = (dp1 * du2.y - dp2 * du1.y) / det, Bv = (dp2 * du1.x - dp1 * du2.x) / det;
  float W = length(T), H = length(Bv); if (W < 1e-5 || H < 1e-5) return vec3(0.0); vec3 Tn = T / W, Bn = Bv / H;
  vec3 n = normalize(cross(Tn, Bn)); if (dot(cameraPosition - wp, n) < 0.0) n = -n;
  vec3 V = normalize(wp - cameraPosition);
  vec3 d = vec3(dot(V, Tn), dot(V, Bn), dot(V, -n)); float D = 4.0;
  vec2 c = floor(uv); vec3 p = vec3(fract(uv.x) * W, fract(uv.y) * H, 0.0);
  float tX = (d.x > 0.0 ? W - p.x : -p.x) / d.x, tY = (d.y > 0.0 ? H - p.y : -p.y) / d.y, tZ = D / max(d.z, 1e-3);
  float t = min(tX, min(tY, tZ)); float r = h1(vec3(c, floor(dot(wp, n))));
  vec3 duvar = mix(vec3(0.78, 0.74, 0.66), vec3(0.70, 0.76, 0.80), step(0.6, r)), renk;
  if (t == tZ) renk = duvar * 0.9; else if (t == tX) renk = duvar * 0.72;
  else if (V.y < 0.0) renk = mix(vec3(0.42, 0.30, 0.20), vec3(0.55, 0.55, 0.52), step(0.5, fract(r * 7.0)));
  else renk = vec3(0.92) * (1.0 + 0.6 * step(0.55, r));
  renk *= mix(1.0, 0.45, clamp(t / (D * 1.4), 0.0, 1.0));
  float u = p.x / W, perde = step(0.35, fract(r * 13.0)) * (smoothstep(0.30, 0.22, u) + smoothstep(0.70, 0.78, u));
  renk = mix(renk, mix(vec3(0.85, 0.80, 0.70), vec3(0.60, 0.42, 0.35), step(0.7, fract(r * 29.0))), clamp(perde, 0.0, 1.0) * 0.85);
  renk *= mix(0.13, 0.42, step(0.82, r));
  return (abs(renk.r) < 1e20 && abs(renk.g) < 1e20 && abs(renk.b) < 1e20) ? clamp(renk, 0.0, 4.0) : vec3(0.0);
}`;
const CAM_TUR = new Set(["apartman", "site", "kamu", "dukkan"]), CAM_KAT = 14;  // 15+ kat: cam giydirme cephe (temsilî)
let BINAM = null;
function binaMalzemeleri() {
  if (BINAM) return BINAM; BINAM = {};
  for (const k of Object.keys(CEPHE)) { const d = cepheDoku(k);
    const m = BINAM[`cephe_${k}`] = new THREE.MeshStandardMaterial({ ...d, vertexColors: true, roughness: 1, metalness: 0, flatShading: true, name: `cephe_${k}` });
    if (k === "sanayi") continue;
    const [gx0, gx1, gy0, gy1] = CEPHE[k], yuz = k !== "dukkan";
    m.customProgramCacheKey = () => `cephe2_${k}`;
    m.onBeforeCompile = sh => {
      sh.uniforms.uIsik = U.uIsik; sh.uniforms.uKir = GORSEL.kir;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; attribute float aKat; varying float vKatTop;")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vKatTop = aKat;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP; varying float vKatTop; uniform float uIsik, uKir;\n" + ODA_GLSL)
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.05 + 0.05 * camH, camK);")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.85, camK);")
        .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      if (camK > 0.5) { vec3 nn = nonPerturbedNormal + vec3(camH - 0.5, fract(camH * 7.13) - 0.5, 0.0) * 0.045; if (dot(nn, nn) > 1e-6) normal = normalize(nn); }`)
        .replace("#include <map_fragment>", `#include <map_fragment>
      float camK = 0.0, camH = 0.0;
      ${CAM_TUR.has(k) ? `if (vKatTop > ${CAM_KAT}.5 && -vMapUv.y > 0.98) {   // giydirme cephe (temsilî): ince dikme, kat döşemesi bandı, panel başına ton
        vec2 f = fract(vMapUv); vec2 c = floor(vMapUv);
        camH = h1(vec3(c, floor(dot(vWP, vec3(0.37, 0.0, 0.61)) / 40.0)));
        float dikme = step(f.x, 0.025) + step(0.975, f.x), bant = step(fract(-vMapUv.y), 0.13);
        if (dikme + bant > 0.5) { diffuseColor.rgb = mix(vec3(0.16, 0.18, 0.20), vec3(0.10, 0.12, 0.13), bant); }
        else { camK = 1.0;
          diffuseColor.rgb = mix(vec3(0.20, 0.30, 0.38), vec3(0.34, 0.44, 0.50), camH) * (0.8 + 0.35 * step(0.92, camH));
          vec3 ic = odaRenk(vWP, vMapUv) * 0.55;
          float yan = step(0.62, fract(camH * 3.7));
          totalEmissiveRadiance += ic * (0.12 + uIsik * 0.3) + uIsik * yan * vec3(1.0, 0.62, 0.30) * (0.45 + ic.r * 0.9); }
      } else ` : ""}{ float kat = -vMapUv.y;
        ${yuz ? "if (kat < 0.2) diffuseColor.rgb *= vec3(0.62, 0.6, 0.57);" : ""}
        ${k === "kamu" ? "if (fract(vMapUv.x / 4.0) < 0.08) diffuseColor.rgb *= 0.86; if (fract(kat) > 0.9) diffuseColor.rgb *= 0.9;" : ""}
        vec2 f = fract(vMapUv);
        if (f.x > ${gx0.toFixed(3)} && f.x < ${gx1.toFixed(3)} && f.y > ${gy0.toFixed(3)} && f.y < ${gy1.toFixed(3)}) {
          vec3 ic = odaRenk(vWP, vMapUv);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.03), 0.85);
          float yan = step(0.64, fract(h1(vec3(floor(vMapUv), 3.0)) * 5.3));
          totalEmissiveRadiance += ic * (${k === "dukkan" ? "1.6" : "1.0"}) * (1.0 - 0.5 * uIsik) + uIsik * yan * vec3(1.0, 0.64, 0.32) * (0.4 + ic.r * 1.0);
        } else {
          diffuseColor.rgb *= 1.0 - 0.18 * smoothstep(${k === "dukkan" ? "0.0" : "1.2"}, 0.0, kat);
          // sıva çeşitliliği (leke) + pencere altı yağmur izi + zemine doğru kirlenme: desen tekrarını kırar; temsilîdir
          float leke = vn3(vWP * vec3(0.30, 0.55, 0.30)) * 0.6 + vn3(vWP * 1.7) * 0.4;
          float alt = smoothstep(${gy0.toFixed(3)} + 0.04, 0.0, f.y) * step(${gx0.toFixed(3)} - 0.04, f.x) * step(f.x, ${gx1.toFixed(3)} + 0.04);
          float iz = smoothstep(0.45, 0.9, vn3(vec3(vMapUv.x * 11.0, floor(vMapUv.y), vWP.x * 0.0 + dot(vWP.xz, vec2(0.01)))));
          diffuseColor.rgb *= mix(1.0, (0.90 + 0.20 * leke) * (1.0 - 0.22 * alt * iz), uKir);
        } }`); }; }
  // çatı: dokunun kendi kızıl rengi büyük ölçüde griye çekilir, ton binaya göre köşe renginden gelir (catiRenk)
  BINAM.cati_egik = Object.assign(pbr("RoofingTiles006", { renk: 0xffffff, ns: 1.2 }), { name: "cati_egik", side: THREE.DoubleSide, flatShading: true, vertexColors: true });
  BINAM.cati_egik.customProgramCacheKey = () => "cati_egik2";
  BINAM.cati_egik.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace("#include <map_fragment>", `#include <map_fragment>
    { float l = dot(diffuseColor.rgb, vec3(0.30, 0.59, 0.11)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(l), 0.85) * 3.4; }`); };
  BINAM.cati_duz = new THREE.MeshStandardMaterial({ ...membranDoku(), roughness: 0.92, metalness: 0, name: "cati_duz", flatShading: true, vertexColors: true });
  BINAM.zemin = Object.assign(pbr("Grass004", { renk: 0xf4f8e4, ns: 0.9 }), { name: "zemin" });  // ambientCG Grass004 (CC0)
  zeminGolgelendirici(BINAM.zemin, null);
  BINAM.parapet = new THREE.MeshStandardMaterial({ color: 0xd2cdc3, roughness: 0.9, metalness: 0, side: THREE.DoubleSide, name: "parapet" });
  return BINAM;
}
// ---- zemin örtüsü: karo başına OSM arazi kullanımı maskesi (zemin/<il>/15_x_y.png, 512 px, piksel = sınıf no).
// Maske yoksa ya da sınıf 0 ise eski doğal zemin (çim/kuru ot karışımı) kalır. Renkler TEMSİLÎDİR, sınıf OSM'dendir.
export const ZEMIN_SINIF = [  // [renk (sRGB), çim dokusu payı]
  [0x000000, 1],   // 0 sınıf yok: doğal zemin
  [0x8cab66, 1],   // 1 park, bahçe, çim, oyun alanı
  [0x587a43, 1],   // 2 orman, koru
  [0xa4a874, 0.8], // 3 çalılık, otlak, fundalık
  [0xb8b07f, 0.6], // 4 tarla, bağ, bahçe tarımı
  [0xdccfae, 0],   // 5 kum, plaj, kaya
  [0x8fb3c2, 0],   // 6 su, sulak alan
  [0xb3ab99, 0.3], // 7 konut alanı
  [0xb8b0a2, 0],   // 8 ticaret
  [0xaeaaa0, 0],   // 9 sanayi, demiryolu, inşaat
  [0x9c9da0, 0],   // 10 otopark
  [0xd3cabb, 0],   // 11 yaya meydanı
  [0x9fae86, 0.9], // 12 mezarlık
  [0x6f9e55, 0.5], // 13 spor sahası
  [0xd2c9b8, 0.15],// 14 okul, hastane, üniversite alanı
  [0xbcbca8, 0.3], // 15 askerî alan
];
const _bos = new THREE.DataTexture(new Uint8Array(4), 1, 1); _bos.needsUpdate = true;
const _pal = ZEMIN_SINIF.map(([c]) => new THREE.Color(c)), _palY = ZEMIN_SINIF.map(([, y]) => y);
function zeminGolgelendirici(m, maske) {
  const U2 = { uMaske: { value: maske?.tex || _bos }, uMaskeVar: { value: maske ? 1 : 0 }, uKaro: { value: maske?.karo || new THREE.Vector4(0, 0, 1, 1) },
    uMaskeN: { value: maske?.n || 1 }, uPal: { value: _pal }, uPalY: { value: _palY } };
  m.userData.zemin = U2;
  m.customProgramCacheKey = () => "zemin4";
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U2); sh.uniforms.uZaman = ZAMAN;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vWP;")
      .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vWP;
uniform sampler2D uMaske; uniform float uMaskeVar, uMaskeN; uniform vec4 uKaro; uniform vec3 uPal[16]; uniform float uPalY[16];
float suPay = 0.0; float sinifNo(vec2 t){ return floor(texture2D(uMaske, (t + 0.5) / uMaskeN).r * 255.0 + 0.5); }
${SU_GLSL}
float zh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float zn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(zh(i), zh(i + vec2(1, 0)), f.x), mix(zh(i + vec2(0, 1)), zh(i + vec2(1, 1)), f.x), f.y); }
vec3 sinifRenk(vec2 t, vec3 dogal, vec3 doku, float a) {
  int i = int(texture2D(uMaske, (t + 0.5) / uMaskeN).r * 255.0 + 0.5); if (i <= 0 || i > 15) return dogal;
  float l = clamp(dot(doku, vec3(0.30, 0.59, 0.11)) / 0.16, 0.45, 1.7), y = uPalY[i];
  float iz = i == 2 ? 0.75 + 0.5 * zn(vWP.xz / 7.0) : 1.0;  // orman: taç lekeleri
  vec3 c = uPal[i];
  if (i == 7 || i == 14) { float b = zn(vWP.xz / 17.0 + 3.0) * 0.6 + zn(vWP.xz / 5.5) * 0.4; float g = smoothstep(0.50, 0.62, b); c = mix(c, uPal[1] * 0.82, g * 0.8); y = mix(y, 1.0, g); }  // bahçe ve boş arsa lekeleri (temsilî)
  return c * mix(0.93 + 0.14 * a, l, y) * iz;
}`)
      .replace("#include <map_fragment>", `#include <map_fragment>
      { vec3 doku = diffuseColor.rgb;
        float a = zn(vWP.xz / 90.0) * 0.6 + zn(vWP.xz / 23.0) * 0.4, b = zn(vWP.xz / 260.0 + 7.0);
        vec3 yesil = vec3(0.86, 1.08, 0.80), kuru = vec3(1.12, 1.0, 0.82);
        diffuseColor.rgb *= mix(yesil, kuru, smoothstep(0.35, 0.75, b)) * (0.82 + 0.36 * a);
        if (uMaskeVar > 0.5) {
          vec2 uv = (vWP.xz - uKaro.xy) / uKaro.zw;
          if (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) {
            vec2 px = uv * uMaskeN - 0.5, i0 = floor(px), f = px - i0; f = f * f * (3.0 - 2.0 * f);
            i0 = clamp(i0, vec2(0.0), vec2(uMaskeN - 2.0));
            vec3 d = diffuseColor.rgb;
            diffuseColor.rgb = mix(mix(sinifRenk(i0, d, doku, a), sinifRenk(i0 + vec2(1, 0), d, doku, a), f.x),
                                   mix(sinifRenk(i0 + vec2(0, 1), d, doku, a), sinifRenk(i0 + vec2(1, 1), d, doku, a), f.x), f.y);
            vec4 s4 = vec4(sinifNo(i0), sinifNo(i0 + vec2(1, 0)), sinifNo(i0 + vec2(0, 1)), sinifNo(i0 + vec2(1, 1)));
            vec4 w4 = vec4((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
            float dz = dot(w4, step(15.5, s4)); if (dz > 0.5) discard;  // deniz: alttaki su yüzeyi görünür
            if (dz > 0.0) diffuseColor.rgb = mix(uPal[5] * 0.8, uPal[5] * 0.45, dz * 2.0);  // kıyı: ıslak taş/kum
            suPay = smoothstep(0.35, 0.65, dot(w4, step(5.5, s4) * step(s4, vec4(6.5))));  // göl, havuz, geniş dere
            diffuseColor.rgb = mix(diffuseColor.rgb, suRenk(vWP, 0.35), suPay);
          } } }`)
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.16, suPay);")
      .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\nif (suPay > 0.01) normal = normalize(mix(normal, normalize((viewMatrix * vec4(dalgaN(vWP, length(vViewPosition)), 0.0)).xyz), suPay));"); };
}
// karonun zemin ağına maske bağla: karo = (batı x, kuzey z, genişlik, yükseklik) dünya metresi
const _maskeYukleyici = new THREE.TextureLoader();
export function zeminMaskesi(sc, url, karo) {
  return new Promise(ok => _maskeYukleyici.load(url, tex => {
    tex.flipY = false; tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true;
    const n = tex.image.width;
    sc.traverse(o => { if (!o.isMesh || (o.material?.name !== "zemin" && o.material?.name !== "su")) return;
      if (o.material.name === "su" && !o.userData.kiyi) { o.userData.kiyi = true; o.position.y += 0.2; o.geometry.computeVertexNormals(); dunyaUV(o, 3.5); }  // su hücresinde kalan kara (maske böler)
      const z = BINAM.zemin, m = new THREE.MeshStandardMaterial({ map: z.map, normalMap: z.normalMap, roughnessMap: z.roughnessMap, roughness: 1, metalness: 0,
        normalScale: z.normalScale, color: z.color, name: "zemin" });
      zeminGolgelendirici(m, { tex, karo, n }); o.material = m; });
    ok(true); }, undefined, () => ok(false)));
}
// duz cati kenarina 0,8 m parapet: cati agindaki sinir kenarlarindan (tek ucgene ait kenar) dikey duvar
function parapet(o) {
  const p = o.geometry.attributes.position, I = o.geometry.index ? o.geometry.index.array : null, n = I ? I.length : p.count;
  const id = new Map(), kod = i => { const k = Math.round(p.getX(i) * 20) + "," + Math.round(p.getY(i) * 20) + "," + Math.round(p.getZ(i) * 20); let v = id.get(k); if (v == null) id.set(k, v = i); return v; };
  const kenar = new Map();
  for (let t = 0; t < n; t += 3) { const v = [0, 1, 2].map(j => kod(I ? I[t + j] : t + j));
    for (let j = 0; j < 3; j++) { const a = v[j], b = v[(j + 1) % 3], k = a < b ? a + "_" + b : b + "_" + a; const e = kenar.get(k); if (e) e[2]++; else kenar.set(k, [a, b, 1]); } }
  const V = [];
  for (const [a, b, c] of kenar.values()) { if (c !== 1) continue;
    const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a), bx = p.getX(b), by = p.getY(b), bz = p.getZ(b);
    if (Math.hypot(bx - ax, bz - az) < 0.3) continue;
    V.push(ax, ay, az, bx, by, bz, bx, by + 0.8, bz, ax, ay, az, bx, by + 0.8, bz, ax, ay + 0.8, az); }
  if (!V.length) return;
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(V, 3)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, BINAM.parapet); m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
  m.castShadow = true; m.receiveShadow = true; o.parent.add(m);
}
function katOzniteligi(g) {  // her köşeye, ait olduğu üçgenlerdeki en büyük kat sayısı (-uv.y): binanın toplam kat sayısı
  const uv = g.attributes.uv; if (!uv || g.attributes.aKat) return;
  const n = uv.count, a = new Float32Array(n), I = g.index ? g.index.array : null, m = I ? I.length : n;
  for (let t = 0; t < m; t += 3) { const i0 = I ? I[t] : t, i1 = I ? I[t + 1] : t + 1, i2 = I ? I[t + 2] : t + 2;
    const k = Math.max(-uv.getY(i0), -uv.getY(i1), -uv.getY(i2)); if (k > a[i0]) a[i0] = k; if (k > a[i1]) a[i1] = k; if (k > a[i2]) a[i2] = k; }
  g.setAttribute("aKat", new THREE.BufferAttribute(a, 1));
}
// Çatı tonu bina başına: çatı ağındaki bağlı parçalar (ortak köşe) bir bina sayılır, konumundan türeyen sabit
// bir tonla boyanır. Ton TEMSİLÎDİR (gerçek çatı rengi ölçülmedi); amaç tek tip kızıl yerine kentin olağan karışımı.
const CATI_TON = {
  cati_egik: [[0xd99a7c, 26], [0xc9846a, 22], [0xb87a64, 14], [0xa97660, 10], [0xd6ab8c, 8], [0xa39a92, 9], [0x847d78, 7], [0x6f7478, 4]],
  cati_duz: [[0xdcd8d0, 30], [0xc6c1b8, 28], [0xb0aca5, 18], [0xd2c8b6, 14], [0x9a9ea2, 10]] };
const _tonRenk = {};
function tonSec(ad, h) {
  const L = CATI_TON[ad], top = L.reduce((a, [, w]) => a + w, 0); let z = h * top;
  for (const [c, w] of L) { z -= w; if (z <= 0) return (_tonRenk[c] ??= new THREE.Color(c)); }
  return (_tonRenk[L[0][0]] ??= new THREE.Color(L[0][0]));
}
function catiRenk(o, ad) {
  const g = o.geometry, p = g.attributes.position; if (!p || g.attributes.color) return;
  const n = p.count, ata = new Int32Array(n).map((_, i) => i), bul = i => { while (ata[i] !== i) i = ata[i] = ata[ata[i]]; return i; };
  const birles = (a, b) => { a = bul(a); b = bul(b); if (a !== b) ata[a] = b; };
  const ayni = new Map();  // aynı konumdaki köşeler (ayrık yüzlerde) tek düğüm
  for (let i = 0; i < n; i++) { const k = Math.round(p.getX(i) * 10) + "," + Math.round(p.getY(i) * 10) + "," + Math.round(p.getZ(i) * 10);
    const j = ayni.get(k); if (j == null) ayni.set(k, i); else birles(i, j); }
  const I = g.index ? g.index.array : null, m = I ? I.length : n;
  for (let t = 0; t < m; t += 3) { const a = I ? I[t] : t; birles(a, I ? I[t + 1] : t + 1); birles(a, I ? I[t + 2] : t + 2); }
  o.updateWorldMatrix(true, false); const E = o.matrixWorld.elements, kok = new Map(), renk = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const r = bul(i); let c = kok.get(r);
    if (!c) { const x = p.getX(r), z = p.getZ(r), wx = E[0] * x + E[8] * z + E[12], wz = E[2] * x + E[10] * z + E[14];
      const h = Math.abs(Math.sin(Math.round(wx * 2) * 12.9898 + Math.round(wz * 2) * 78.233) * 43758.5453) % 1;
      c = tonSec(ad, h); kok.set(r, c); }
    renk[3 * i] = c.r; renk[3 * i + 1] = c.g; renk[3 * i + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(renk, 3));
}
export function binaGercekci(o) {
  const ad = o.material?.name, M = binaMalzemeleri(); if (!M[ad]) return;
  if (ad.startsWith("cephe_")) katOzniteligi(o.geometry);
  if (ad.startsWith("cati")) { dunyaUV(o, ad === "cati_egik" ? 2.6 : 8); catiRenk(o, ad); }
  if (ad === "zemin" || ad === "su") dunyaUV(o, 3.5);
  if (ad === "cati_duz" && o.parent) parapet(o);
  o.material = M[ad];
}

// ---- sahne: HDRI ortam isigi + GTAO
export function sahneGercekci(r, sahne, kamera, gunes) {
  ANISO = r.capabilities.getMaxAnisotropy();
  const pm = new THREE.PMREMGenerator(r);
  // gök: yükseklikle maviye dönen gradyan + güneş parıltısı; ortam ışığı (IBL) da aynı gökten (BIM görünümüyle aynı)
  const gy = new THREE.Vector3(-500, 900, 300).normalize();  // index.html'deki güneş yönü
  const GU = { ust: { value: new THREE.Color(0x2f62b8) }, orta: { value: new THREE.Color(0x7fa6d8) }, ufuk: { value: new THREE.Color(0xd8e2ea) }, gy: { value: gy },
    gr: { value: new THREE.Color(1.0, 0.9, 0.75) }, hale: { value: 0.25 } };
  const gok = new THREE.Mesh(new THREE.SphereGeometry(7000, 48, 24), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: GU,
    vertexShader: "varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 ust, orta, ufuk, gy, gr; uniform float hale; varying vec3 vD;
      void main(){ float y = max(vD.y, 0.0); vec3 c = mix(ufuk, orta, smoothstep(0.0, 0.18, y)); c = mix(c, ust, smoothstep(0.18, 0.85, y));
        float g = max(dot(normalize(vD), normalize(gy)), 0.0); c += gr * (pow(g, 600.0) * 6.0 + pow(g, 12.0) * hale + pow(g, 3.0) * hale * 0.5 * (1.0 - smoothstep(0.0, 0.5, y)));
        if (vD.y < 0.0) c = ufuk * 0.9; gl_FragColor = vec4(c, 1.0); }` }));
  gok.frustumCulled = false; gok.renderOrder = -1;
  const gs = new THREE.Scene(); gs.add(gok.clone()); let envRT = pm.fromScene(gs, 0.03, 1, 20000); sahne.environment = envRT.texture; sahne.environmentIntensity = 0.6;
  // gök kamerayla taşınır; sis kamera yüksekliğine göre: yakın sokak net, yüklü karoların dış kenarı pusun içinde kalır
  const zeminY = () => { let y = 0, n = 0; for (const o of sahne.children) if (o.children[0]?.name?.startsWith?.("tile_")) { y += o.position.y; n++; } return n ? y / n : 0; };
  let _zy = 0, _zs = 0;
  sahne.add(gok); gok.onBeforeRender = () => { gok.position.copy(kamera.position); gok.updateMatrixWorld();
    const t = performance.now(); if (t - _zs > 1000) { _zs = t; _zy = zeminY(); }
    if (!sahne.fog) return; const h = Math.max(30, kamera.position.y - _zy); sahne.fog.near = 300 + h * 0.8; sahne.fog.far = 2500 + h * 2.0; };
  r.toneMappingExposure = 1.0; gunes.intensity = 3.2; gunes.shadow.radius = 3; gunes.shadow.normalBias = 0.6;
  sahne.traverse(o => { if (o.isHemisphereLight) o.intensity = 0.3; });
  sahne.background = null; sahne.fog = new THREE.Fog(0xd0dbe5, 600, 2600);
  const rt = new THREE.WebGLRenderTarget(innerWidth * r.getPixelRatio(), innerHeight * r.getPixelRatio(), { type: THREE.HalfFloatType, samples: HAFIF ? 2 : 4 });
  const comp = new EffectComposer(r, rt); comp.addPass(new RenderPass(sahne, kamera));
  if (!HAFIF && new URLSearchParams(location.search).get("ao") !== "0") {
    const ao = new N8AOPass(sahne, kamera, innerWidth, innerHeight);
    Object.assign(ao.configuration, { aoRadius: 4, distanceFalloff: 1.5, intensity: 2.2, halfRes: true, gammaCorrection: false, depthAwareUpsampling: true });
    ao.setQualityMode("Medium"); comp.addPass(ao);
  }
  // NaN/sonsuz piksel temizliği: tek bozuk piksel bloom'un küçültme zincirinde büyük siyah karelere yayılıyordu
  comp.addPass(new ShaderPass({ uniforms: { tDiffuse: { value: null } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: "uniform sampler2D tDiffuse; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); if (!(abs(c.r) < 1e20 && abs(c.g) < 1e20 && abs(c.b) < 1e20)) c = vec4(0.0, 0.0, 0.0, 1.0); gl_FragColor = vec4(min(c.rgb, vec3(64.0)), c.a); }" }));
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.3, 0.4, 0.95); comp.addPass(bloom);
  comp.addPass(new OutputPass());
  // renk derecelendirme + yumuşak vinyet (ekran uzayı, tonlamadan sonra): S eğrisi, gölgede serin / ışıkta sıcak ton, doygunluk. HAFIF kipte yok.
  let gradePass = null;
  if (!HAFIF && new URLSearchParams(location.search).get("grade") !== "0") {
    gradePass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, uG: GORSEL.grade, uEn: { value: innerWidth / innerHeight } },
      vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: `uniform sampler2D tDiffuse; uniform float uG, uEn; varying vec2 vUv;
        void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb; float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          vec3 s = c * c * (3.0 - 2.0 * c); vec3 g = mix(c, s, 0.30);
          g *= mix(vec3(0.965, 0.995, 1.04), vec3(1.035, 1.0, 0.955), smoothstep(0.22, 0.78, l));
          float l2 = dot(g, vec3(0.2126, 0.7152, 0.0722)); g = mix(vec3(l2), g, 1.10);
          vec2 q = (vUv - 0.5) * vec2(uEn, 1.0); g *= 1.0 - 0.26 * smoothstep(0.42, 1.05, length(q));
          gl_FragColor = vec4(mix(c, clamp(g, 0.0, 1.0), uG), t.a); }` });
    comp.addPass(gradePass);
  }
  // ---- gün saati (temsilî ışık; gerçek zaman/hava değil)
  const hemi = []; sahne.traverse(o => { if (o.isHemisphereLight) hemi.push(o); });
  const SAAT = {
    sabah:  { yon: [880, 330, 420], renk: 0xffd6b0, guc: 2.9, ust: 0x4777be, orta: 0x9db8da, ufuk: 0xeed8cc, gr: 0xffc4a0, hale: 0.9, sis: 0xe0d8d4, pz: 1.05, env: 0.55, hem: 0.26, isik: 0.08, bl: 0.3 },
    ogle:   { yon: [-500, 900, 300], renk: 0xfff1dc, guc: 3.2, ust: 0x2f62b8, orta: 0x7fa6d8, ufuk: 0xd8e2ea, gr: 0xffe6bf, hale: 0.25, sis: 0xd0dbe5, pz: 1.0, env: 0.6, hem: 0.3, isik: 0, bl: 0.25 },
    ikindi: { yon: [-850, 430, 420], renk: 0xffd6a0, guc: 3.4, ust: 0x3765b5, orta: 0x92b2d6, ufuk: 0xf2dcc0, gr: 0xffc98a, hale: 0.6, sis: 0xe6d9c8, pz: 1.0, env: 0.55, hem: 0.25, isik: 0.05, bl: 0.3 },
    batim:  { yon: [-950, 120, 380], renk: 0xff9a52, guc: 2.6, ust: 0x2b3f7a, orta: 0x9a88a6, ufuk: 0xffa766, gr: 0xff8a3c, hale: 1.6, sis: 0xd9a88a, pz: 1.15, env: 0.5, hem: 0.18, isik: 0.45, bl: 0.3 },
    gece:   { yon: [600, 800, -400], renk: 0x9fb4ff, guc: 0.22, ust: 0x03060f, orta: 0x0a1226, ufuk: 0x24304c, gr: 0x9fb4ff, hale: 0.05, sis: 0x182033, pz: 1.25, env: 0.22, hem: 0.08, isik: 1, bl: 0.45 } };
  r.saatAyarla = ad => { const S = SAAT[ad] || SAAT.ogle;
    GUNES.set(...S.yon).normalize().multiplyScalar(1100); gy.copy(GUNES).normalize();
    gunes.color.set(S.renk); gunes.intensity = S.guc; GU.ust.value.set(S.ust); GU.orta.value.set(S.orta); GU.ufuk.value.set(S.ufuk); GU.gr.value.set(S.gr); GU.hale.value = S.hale;
    // ortam ışığı için gök rengi kısmen griye çekilir: gerçekte gölgeyi çevredeki yapı ve zeminden dönen ışık da doldurur (saf mavi gölge yapay duruyordu)
    const gri = c => { const l = 0.3 * c.r + 0.59 * c.g + 0.11 * c.b; return new THREE.Color(c.r * 0.4 + l * 0.66, c.g * 0.4 + l * 0.6, c.b * 0.4 + l * 0.54); };
    const om = gs.children[0].material.clone(); om.uniforms = { ...GU, ust: { value: gri(GU.ust.value) }, orta: { value: gri(GU.orta.value) }, ufuk: { value: gri(GU.ufuk.value) } };
    gs.children[0].material = om; envRT.dispose(); envRT = pm.fromScene(gs, 0.03, 1, 20000); sahne.environment = envRT.texture; sahne.environmentIntensity = S.env;
    sahne.fog.color.set(S.sis); r.toneMappingExposure = S.pz; for (const h of hemi) h.intensity = S.hem; U.uIsik.value = S.isik; bloom.strength = S.bl;
    yolMalzemeleri().y_isik.emissiveIntensity = S.isik * 4; };
  r.saatAyarla(new URLSearchParams(location.search).get("saat") || "ikindi");
  addEventListener("resize", () => { comp.setSize(innerWidth, innerHeight); bloom.setSize(innerWidth / 2, innerHeight / 2); if (gradePass) gradePass.uniforms.uEn.value = innerWidth / innerHeight; });
  return comp;
}

// ---- Seçenek: fotoğraf cephe dokusu (?cephe=foto). OpenGeoWorld cephe kitaplığı (MIT, isteğe bağlı CC0; Qwen-Image-Edit ile üretilmiş,
// yani YAPAY ZEKÂ ÜRETİMİ doku; gerçek bina fotoğrafı değil). Çalışma anında GitHub'dan okunur, depoda dosya yok. Varsayılan KAPALI.
// Bu kipte pencere içi "sahte oda" ve gece pencere ışığı yoktur: doku kendi penceresini taşır.
export async function cepheFoto() {
  const T = "https://raw.githubusercontent.com/perezjoan/opengeoworld/main/apps/web/assets/facades/";
  const SEC = { apartman: "render-mena-3b.jpg", site: "modern-1.jpg", mustakil: "house-render-mena-1a.jpg", kamu: "stone-mena-1a.jpg", sanayi: "industrial-2.jpg", dukkan: "shop-mena-1a.jpg" };
  const M = binaMalzemeleri(), L = new THREE.TextureLoader(); L.setCrossOrigin("anonymous");
  await Promise.all(Object.entries(SEC).map(([k, f]) => new Promise(ok => L.load(T + f, t => {
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = ANISO;
    const m = M[`cephe_${k}`]; m.map = t; m.normalMap = null; m.roughnessMap = null; m.roughness = 0.92;
    m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => `cephefoto_${k}`; m.needsUpdate = true; ok();
  }, undefined, () => { console.warn("cephe foto yüklenemedi", f); ok(); }))));
}
