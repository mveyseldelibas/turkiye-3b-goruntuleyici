// Arazi: binaları çizilen zemine oturtma, deniz ve göl yüzeyi, karoların dışında ufka kadar uzanan kaba arazi.
// Terrain: seats buildings on the drawn ground, sea and lake surface, coarse terrain out to the horizon.
//
// - Oturtma: karolarda bina kotu 30 m'lik yükseklik verisinden, zemin ağı 60 m'lik ızgaradan gelir; ikisi birkaç metre
//   ayrışabildiği için bina ya gömülü ya havada kalıyordu. Burada her binanın giriş katı, çizilen zeminin bina
//   kenarındaki en yüksek noktasına alınır, duvar dibi en alçak noktanın altına uzatılır. Veri dosyası değişmez.
// - Deniz: OSM kıyı çizgisinden (zemin maskesi sınıf 16). Maskede deniz olan zemin çizilmez, altındaki su yüzeyi görünür.
// - Uzak arazi: arazi/<il>.bin (Copernicus DEM + WorldCover, ~150 m); karo yüklü yerde çizilmez.
import * as THREE from "three";

export const DENIZ_KOT = -1.2;      // su yüzeyi (mutlak m); kıyıdaki zemin −0,3 m'de biter
const GIRIS_PAYI = 0.45;            // giriş katı zeminin üstünde (kaldırım üstü +0,55)
export const ZAMAN = { value: 0 };

// ---------- çizilen zeminin ızgarası (karo yerel koordinatı): hücre a-b-c / a-c-d üçgenleri
function zeminIzgara(sc) {
  const zm = [], X = new Map(), Z = new Map(), yz = v => Math.round(v * 20);
  sc.traverse(o => { if (o.isMesh && (o.material?.name === "zemin" || o.material?.name === "su")) zm.push(o); });
  if (!zm.length) return null;
  for (const o of zm) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { X.set(yz(p.getX(i)), p.getX(i)); Z.set(yz(p.getZ(i)), p.getZ(i)); } }
  const xs = [...X.values()].sort((a, b) => a - b), zs = [...Z.values()].sort((a, b) => b - a);  // z: güneyden (büyük) kuzeye
  const nx = xs.length, ny = zs.length; if (nx < 2 || ny < 2) return null;
  const ix = new Map(xs.map((v, i) => [yz(v), i])), iz = new Map(zs.map((v, i) => [yz(v), i])), H = new Float32Array(nx * ny).fill(NaN);
  for (const o of zm.sort((a, b) => (a.material.name === "su" ? -1 : 1))) { const p = o.geometry.attributes.position;  // zemin, suyun üstüne yazar
    for (let i = 0; i < p.count; i++) H[iz.get(yz(p.getZ(i))) * nx + ix.get(yz(p.getX(i)))] = p.getY(i); }
  const x0 = xs[0], dx = (xs[nx - 1] - x0) / (nx - 1), z0 = zs[0], dz = (zs[ny - 1] - z0) / (ny - 1);
  return (x, z) => {
    const fx = Math.min(Math.max((x - x0) / dx, 0), nx - 1.000001), fz = Math.min(Math.max((z - z0) / dz, 0), ny - 1.000001);
    const j = fx | 0, i = fz | 0, u = fx - j, v = fz - i, a = H[i * nx + j], b = H[i * nx + j + 1], c = H[(i + 1) * nx + j + 1], d = H[(i + 1) * nx + j];
    return u >= v ? a + u * (b - a) + v * (c - b) : a + v * (d - a) + u * (c - d); };
}
function kenarKotu(kot, halka) {  // halka: [x0,z0,x1,z1,...]; köşeler + en çok 6 m arayla kenar noktaları
  let en = -Infinity, al = Infinity; const n = halka.length / 2;
  for (let i = 0; i < n; i++) { const x = halka[2 * i], z = halka[2 * i + 1], k = (i + 1) % n, dx = halka[2 * k] - x, dz = halka[2 * k + 1] - z;
    const m = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 6));
    for (let t = 0; t < m; t++) { const y = kot(x + dx * t / m, z + dz * t / m); if (y === y) { if (y > en) en = y; if (y < al) al = y; } } }
  return en === -Infinity ? null : [en, al];
}

// Karodaki bütün binaları zemine oturtur (doku ve gölgelendirme uygulanmadan önce, karo başına bir kez)
// kaldir(x, z, halka): bina çizilmeyecekse true (köprü kulesi ve köprü tabliyesi gibi bina olmayan ayak izleri)
export function oturt(sc, kaldir = null) {
  if (sc.userData.oturdu) return; sc.userData.oturdu = true;
  const kot = zeminIzgara(sc); if (!kot) return;
  const A = new Map(), M = new Map(), hepsi = [], ak = (x, z, x2, z2) => `${x},${z},${x2},${z2}`, cati = {}, duvar = [];
  sc.traverse(o => { if (!o.isMesh) return; const ad = o.material?.name || "";
    if (ad.startsWith("cephe_") && o.geometry.attributes.uv) duvar.push(o); else if (ad === "cati_duz" || ad === "cati_egik") cati[ad] = o; });
  // duvarlar: her kenar 4 köşe (alt, alt, üst, üst); kenarlar kapanınca bina biter
  for (const o of duvar) { const p = o.geometry.attributes.position, uv = o.geometry.attributes.uv, nq = p.count >> 2;
    for (let q = 0; q < nq;) { const bx = p.getX(4 * q), bz = p.getZ(4 * q), by = p.getY(4 * q), halka = []; let e = q;
      for (; e < nq; e++) { halka.push(p.getX(4 * e), p.getZ(4 * e)); if (p.getX(4 * e + 1) === bx && p.getZ(4 * e + 1) === bz) { e++; break; } if (p.getY(4 * e) !== by) { e++; break; } }
      const y1 = p.getY(4 * q + 2), v0 = uv.getY(4 * q), v1 = uv.getY(4 * q + 2), kh = (y1 - by) / Math.max(1e-6, v0 - v1);
      const k = ak(halka[0], halka[1], halka[2], halka[3]); let b = A.get(k);
      if (!b || b.n !== halka.length / 2) { b = { n: halka.length / 2, halka, parca: [], y0: Infinity }; A.set(k, b); hepsi.push(b);  // aynı kenarı paylaşan bitişik bina A'da ötekinin yerini alır; liste ikisini de tutar
       
        let mx = 0, mz = 0; for (let i = 0; i < b.n; i++) { mx += halka[2 * i]; mz += halka[2 * i + 1]; }
        M.set(`${Math.round(mx / b.n * 4)},${Math.round(mz / b.n * 4)},${b.n}`, b); }
      b.parca.push({ o, q, e, kh, y0: by }); if (by < b.y0) { b.y0 = by; b.ref = by + v0 * kh; }
      q = e; } }
  // kaldırılacak binanın bütün köşeleri yerin altında tek noktaya toplanır (üçgenleri sıfır alanlı olur)
  if (kaldir) for (const b of hepsi) { let x = 0, z = 0; for (let i = 0; i < b.n; i++) { x += b.halka[2 * i] / b.n; z += b.halka[2 * i + 1] / b.n; } if (kaldir(x, z, b.halka)) b.sil = [x, z]; }
  const topla = (P, i, b) => { P[3 * i] = b.sil[0]; P[3 * i + 1] = -50; P[3 * i + 2] = b.sil[1]; };
  for (const b of hepsi) { const g = kenarKotu(kot, b.halka); b.dy = g ? g[0] + GIRIS_PAYI - b.ref : 0; if (!g) continue;
    const taban = Math.min(g[1] - 1, b.y0 + b.dy);
    for (const { o, q, e, kh, y0 } of b.parca) { const P = o.geometry.attributes.position.array, V = o.geometry.attributes.uv.array;
      for (let i = 4 * q; i < 4 * e; i++) { const alt = (i & 3) < 2, yeni = alt && y0 === b.y0 ? taban : P[3 * i + 1] + b.dy;
        V[2 * i + 1] -= (yeni - P[3 * i + 1] - b.dy) / kh; P[3 * i + 1] = yeni; if (b.sil) topla(P, i, b); } } }
  // çatılar: düz çatı halkanın kendisi (aynı ilk kenar), kırma çatı halka + tepe noktası (ortalama)
  if (cati.cati_duz) { const p = cati.cati_duz.geometry.attributes.position, P = p.array;
    for (let i = 0; i + 1 < p.count;) { const b = A.get(ak(p.getX(i), p.getZ(i), p.getX(i + 1), p.getZ(i + 1)));
      if (!b) { i++; continue; } for (let k = 0; k < b.n && i + k < p.count; k++) P[3 * (i + k) + 1] += b.dy; i += b.n; } }
  const SK = new Map(); for (const b of hepsi) if (b.sil) { const k = ak(...b.halka.slice(0, 4)); (SK.get(k) || SK.set(k, []).get(k)).push(b); }
  if (cati.cati_duz && SK.size) { const p = cati.cati_duz.geometry.attributes.position, P = p.array;  // bitişik ya da parçalı izlerde A başka binayı tutabilir: halkanın tamamı eşleşmeli
    for (let i = 0; i + 1 < p.count; i++) for (const b of SK.get(ak(p.getX(i), p.getZ(i), p.getX(i + 1), p.getZ(i + 1))) || []) { let k = 0; while (k < b.n && i + k < p.count && p.getX(i + k) === b.halka[2 * k] && p.getZ(i + k) === b.halka[2 * k + 1]) k++;
      if (k === b.n) { for (k = 0; k < b.n; k++) topla(P, i + k, b); break; } } }
  if (cati.cati_egik) { const g = cati.cati_egik.geometry, p = g.attributes.position, P = p.array, I = g.index.array;
    for (let t = 0; t < I.length;) { const tepe = I[t + 2], o = I[t], n = tepe - o; if (n < 3) { t += 3; continue; }
      const cx = Math.round(p.getX(tepe) * 4), cz = Math.round(p.getZ(tepe) * 4); let b = null;
      for (let i = -1; i < 2 && !b; i++) for (let j = -1; j < 2 && !b; j++) b = M.get(`${cx + i},${cz + j},${n}`);
      if (b) for (let k = o; k <= tepe; k++) { P[3 * k + 1] += b.dy; if (b.sil) topla(P, k, b); }
      t += 3 * n; } }
  for (const o of [...duvar, ...Object.values(cati)]) { o.geometry.attributes.position.needsUpdate = true; o.geometry.computeBoundingBox(); o.geometry.computeBoundingSphere(); }
  etek(sc);
}
// karo kenarına aşağı inen perde: komşu karo ya da uzak arazi birkaç metre alçaksa arada boşluk görünmesin
function etek(sc) {
  let z = null; sc.traverse(o => { if (o.isMesh && o.material?.name === "zemin") z = o; }); if (!z) return;
  const g = z.geometry, p = g.attributes.position, I = g.index.array, say = new Map(); g.computeVertexNormals();  // yumuşak arazi (karo ağı köşeli görünmesin)
  for (let t = 0; t < I.length; t += 3) for (let j = 0; j < 3; j++) { const a = I[t + j], b = I[t + (j + 1) % 3], k = a < b ? a * 65536 + b : b * 65536 + a; const e = say.get(k); if (e) e[2]++; else say.set(k, [a, b, 1]); }
  const V = [], F = []; let n = 0;
  for (const [a, b, c] of say.values()) { if (c !== 1) continue;
    V.push(p.getX(a), p.getY(a), p.getZ(a), p.getX(b), p.getY(b), p.getZ(b), p.getX(b), p.getY(b) - 12, p.getZ(b), p.getX(a), p.getY(a) - 12, p.getZ(a));
    F.push(n, n + 2, n + 1, n, n + 3, n + 2, n, n + 1, n + 2, n, n + 2, n + 3); n += 4; }  // iki yüzlü
  const yg = new THREE.BufferGeometry(), eski = p.array, yeni = new Float32Array(eski.length + V.length); yeni.set(eski); yeni.set(V, eski.length);
  const ofs = p.count, ix = new Uint32Array(I.length + F.length); ix.set(I); F.forEach((f, i) => ix[I.length + i] = f + ofs);
  yg.setAttribute("position", new THREE.BufferAttribute(yeni, 3)); yg.setIndex(new THREE.BufferAttribute(ix, 1));
  const nr = new Float32Array(yeni.length); nr.set(g.attributes.normal.array); for (let i = eski.length; i < nr.length; i += 3) nr[i + 1] = 1;
  yg.setAttribute("normal", new THREE.BufferAttribute(nr, 3)); if (z.material.flatShading) { z.material.flatShading = false; z.material.needsUpdate = true; }
  z.geometry = yg; g.dispose();
}

// ---------- su yüzeyi: dalga normali + gökyüzü yansıması (ortam ışığından); derinlik rengi kıyıya uzaklıktan
export const SU_GLSL = `
uniform float uZaman;
float sh1(vec2 p){ p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sh1(i), sh1(i + vec2(1, 0)), f.x), mix(sh1(i + vec2(0, 1)), sh1(i + vec2(1, 1)), f.x), f.y); }
float dalgaH(vec2 p){ float t = uZaman; return 0.55 * sn(p / 9.0 + vec2(t * 0.10, t * 0.06)) + 0.28 * sn(p.yx / 3.7 - vec2(t * 0.16, t * 0.11)) + 0.12 * sn(p / 1.3 + vec2(-t * 0.35, t * 0.3)); }
vec3 dalgaN(vec3 wp, float uzak){ float s = 1.0 / (1.0 + uzak / 260.0), e = 0.35 + uzak * 0.0015; vec2 p = wp.xz;
  float h = dalgaH(p); return normalize(vec3((h - dalgaH(p + vec2(e, 0.0))) / e * s, 1.0, (h - dalgaH(p + vec2(0.0, e))) / e * s)); }
vec3 suRenk(vec3 wp, float derin){ float l = sn(wp.xz / 420.0) * 0.6 + sn(wp.xz / 130.0 + 5.0) * 0.4;
  return mix(vec3(0.055, 0.155, 0.165), vec3(0.012, 0.050, 0.085), derin) * (0.85 + 0.3 * l); }`;
function suMalzeme() {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.16, metalness: 0, name: "deniz", envMapIntensity: 1.5, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 8 });
  m.onBeforeCompile = sh => { sh.uniforms.uZaman = ZAMAN;
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float derin; varying float vDerin; varying vec3 vSuW;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvDerin = derin; vSuW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vDerin; varying vec3 vSuW;\n" + SU_GLSL)
      .replace("#include <map_fragment>", "diffuseColor.rgb = suRenk(vSuW, vDerin);")
      .replace("#include <normal_fragment_maps>", "normal = normalize((viewMatrix * vec4(dalgaN(vSuW, length(vViewPosition)), 0.0)).xyz);"); };
  return m;
}

// ---------- uzak arazi ve deniz
const WC_RENK = { 10: 0x5d7a4a, 20: 0x98a06c, 30: 0xa3ab74, 40: 0xb6ae80, 50: 0xb9b4a9, 60: 0xbfb193, 70: 0xe8ecef, 80: 0x4f7886, 90: 0x7f9a78, 95: 0x6a8a5a, 100: 0x9aa27c };
export function araziCoz(buf) {
  const d = new DataView(buf); if (d.getUint32(0, false) !== 0x41525a31) throw new Error("arazi dosyası değil");
  const nx = d.getUint32(4, true), ny = d.getUint32(8, true), [w, s, e, n] = [0, 1, 2, 3].map(i => d.getFloat64(12 + 8 * i, true));
  const H = new Int16Array(buf.slice(44, 44 + 2 * nx * ny)), C = new Uint8Array(buf, 44 + 2 * nx * ny, nx * ny); let deniz = false;
  for (let i = 0; i < H.length; i++) if (H[i] < 0) { deniz = true; break; }
  return { nx, ny, w, s, e, n, H, C, deniz };
}
const TN = 64;  // yüklü karo dizini: merkez karonun çevresinde 64 x 64
export function uzakArazi({ sahne, M0, kx, ky, veri }) {
  const N15 = 2 ** 15, la0 = M0[3] * Math.PI / 180, K = N15 / 360, dolu = new Uint8Array(TN * TN * 4), tex = new THREE.DataTexture(dolu, TN, TN);
  tex.magFilter = tex.minFilter = THREE.NearestFilter; tex.needsUpdate = true;
  let gx0 = M0[0] - TN / 2, gy0 = M0[1] - TN / 2; const kok = { value: new THREE.Vector2(TN / 2 + 0.5, TN / 2 + 0.5) };
  const a1 = K / Math.cos(la0) / ky, a2 = K / 2 * (Math.PI / 180) * Math.sin(la0) / Math.cos(la0) ** 2 / (ky * ky);
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, name: "uzak_arazi", flatShading: false });
  m.onBeforeCompile = sh => { Object.assign(sh.uniforms, { uDolu: { value: tex }, uKok: kok, uA: { value: new THREE.Vector3(K / kx, a1, a2) } });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vUW;").replace("#include <project_vertex>", "#include <project_vertex>\nvUW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>
varying vec3 vUW; uniform sampler2D uDolu; uniform vec2 uKok; uniform vec3 uA;
float uh(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float un(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(uh(i), uh(i + vec2(1, 0)), f.x), mix(uh(i + vec2(0, 1)), uh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
      { vec2 k = uKok + vec2(vUW.x * uA.x, vUW.z * uA.y - vUW.z * vUW.z * uA.z);
        if (k.x >= 0.0 && k.y >= 0.0 && k.x < ${TN}.0 && k.y < ${TN}.0 && texelFetch(uDolu, ivec2(k), 0).r > 0.5) discard; }`)
      .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 0.78 + 0.28 * un(vUW.xz / 70.0) + 0.16 * un(vUW.xz / 11.0);"); };
  const su = suMalzeme(), grup = new THREE.Group(); grup.name = "uzak"; sahne.add(grup);
  let ag = null, deniz = null, mer = null; const YARI = 9000;
  const c = new THREE.Color();
  function kur(h) {
    const D = veri, dlo = (D.e - D.w) / D.nx, dla = (D.n - D.s) / D.ny;
    const jc = ((M0[2] + h.x / kx) - D.w) / dlo, ic = (D.n - (M0[3] - h.z / ky)) / dla, rj = Math.ceil(YARI / (dlo * kx)), ri = Math.ceil(YARI / (dla * ky));
    const j0 = Math.max(0, Math.floor(jc - rj)), j1 = Math.min(D.nx - 1, Math.ceil(jc + rj)), i0 = Math.max(0, Math.floor(ic - ri)), i1 = Math.min(D.ny - 1, Math.ceil(ic + ri));
    const nx = j1 - j0 + 1, ny = i1 - i0 + 1; for (const o of [ag, deniz]) if (o) { grup.remove(o); o.geometry.dispose(); } ag = deniz = null;
    if (nx < 2 || ny < 2) return;
    const P = new Float32Array(nx * ny * 3), R = new Float32Array(nx * ny * 3), S = new Float32Array(nx * ny * 3), G = new Float32Array(nx * ny), F = []; let suVar = false;
    for (let i = 0; i < ny; i++) for (let j = 0; j < nx; j++) { const q = (i + i0) * D.nx + j + j0, n = i * nx + j, v = D.H[q];
      const x = (D.w + (j + j0 + 0.5) * dlo - M0[2]) * kx, z = -(D.n - (i + i0 + 0.5) * dla - M0[3]) * ky;
      P[3 * n] = S[3 * n] = x; P[3 * n + 2] = S[3 * n + 2] = z; P[3 * n + 1] = (v < 0 ? -6 : v) - 0.8 - M0[4]; S[3 * n + 1] = DENIZ_KOT - M0[4];
      G[n] = v < 0 ? Math.min(1, (-v - 10) / 60) : 0; if (v < 0) suVar = true;
      c.setHex(v < 0 ? 0xb9ad8c : WC_RENK[D.C[q]] ?? 0xa3ab74); R[3 * n] = c.r; R[3 * n + 1] = c.g; R[3 * n + 2] = c.b;
      if (i + 1 < ny && j + 1 < nx) F.push(n, n + nx, n + 1, n + 1, n + nx, n + nx + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("color", new THREE.BufferAttribute(R, 3)); g.setIndex(F); g.computeVertexNormals();
    ag = new THREE.Mesh(g, m); ag.receiveShadow = true; grup.add(ag);
    if (suVar) { const s = new THREE.BufferGeometry(); s.setAttribute("position", new THREE.BufferAttribute(S, 3)); s.setAttribute("derin", new THREE.BufferAttribute(G, 1)); s.setIndex(F);
      const nr = new Float32Array(nx * ny * 3); for (let i = 1; i < nr.length; i += 3) nr[i] = 1; s.setAttribute("normal", new THREE.BufferAttribute(nr, 3));
      deniz = new THREE.Mesh(s, su); deniz.receiveShadow = true; grup.add(deniz); }
  }
  return { grup, denizVar: veri.deniz,
    guncelle(h, yuklu) {  // yuklu: "x_y" anahtarları
      if (!mer || Math.hypot(h.x - mer.x, h.z - mer.z) > 2500) { mer = h.clone(); kur(h);
        const dx = Math.round(h.x * K / kx), dy = Math.round(h.z * a1); gx0 = M0[0] - TN / 2 + dx; gy0 = M0[1] - TN / 2 + dy; kok.value.set(TN / 2 + 0.5 - dx, TN / 2 + 0.5 - dy); }
      dolu.fill(0); for (const k of yuklu) { const [x, y] = k.split("_"), i = x - gx0, j = y - gy0; if (i >= 0 && j >= 0 && i < TN && j < TN) dolu[4 * (j * TN + i)] = 255; }
      tex.needsUpdate = true; },
    gorunur(a) { grup.visible = a; } };
}
