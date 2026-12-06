// Trafik yoğunluğu katmanı (yalnız İstanbul): İBB Saatlik Trafik Yoğunluk Veri Seti (İBB Açık Veri Lisansı), Ekim–Kasım 2024 + Ocak 2025.
// 'Şimdi' kipi: tipik dilim, İBB canlı şehir indeksinin o saatin tipik değerine oranıyla ölçeklenir (tahmin).
// Gerçek ölçüm, ama ~1 km'lik geohash hücresi çözünürlüğünde: hücredeki bütün ana yollar aynı rengi alır. Yollar: OSM (ODbL).
import * as THREE from "three";

const TIP = { int32: Int32Array, float32: Float32Array, uint8: Uint8Array, uint16: Uint16Array };
async function ikili(url) {
  const M = await (await fetch(url + ".json")).json(), buf = await (await fetch(url + ".bin")).arrayBuffer(), D = {};
  for (const d of M.diziler) D[d.ad] = new TIP[d.tip](buf, d.ofset, d.n);
  return [M, D];
}
// yoğunluk 0..1 → yeşil / sarı / turuncu / kırmızı / koyu kırmızı
const DURAK = [[0, [0.18, 0.70, 0.27]], [0.12, [0.55, 0.80, 0.20]], [0.22, [0.98, 0.80, 0.15]], [0.32, [0.97, 0.50, 0.10]], [0.45, [0.86, 0.12, 0.10]], [0.65, [0.45, 0.04, 0.06]]];
function renk(y, c) {
  if (y > 1) { c[0] = c[1] = c[2] = 0.55; return c; }  // veri yok: gri
  for (let i = 1; i < DURAK.length; i++) if (y <= DURAK[i][0] || i === DURAK.length - 1) {
    const [a, ra] = DURAK[i - 1], [b, rb] = DURAK[i], t = Math.min(1, Math.max(0, (y - a) / (b - a)));
    for (let k = 0; k < 3; k++) c[k] = ra[k] + (rb[k] - ra[k]) * t; return c; }
  return c;
}

export async function trafikKur({ sahne, ll2dunya, kot, kok = "" }) {
  const [AM, A] = await ikili(kok + "ag/34_Istanbul"), [TM, T] = await ikili(kok + "trafik/34_Istanbul");
  const H = T.hucre, Y = T.yogunluk, n = TM.hucre_sayisi;
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false,
    polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -12 });
  let mesh = null, quadHucre = null, merkez = new THREE.Vector3(1e9, 0, 0), dilim = 18, oran = 1, gor = true;
  const R = 3500, ANA = new Set(["motorway", "trunk", "primary"].map(s => AM.sinif.indexOf(s)));

  function kur(h) {
    if (mesh) { sahne.remove(mesh); mesh.geometry.dispose(); }
    merkez.copy(h); const P = [], Q = [], gxy = A.geo_xy, b = AM.base_lonlat, s = AM.olcek;
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < T.kenar.length; i++) {
      const e = T.kenar[i], g0 = A.g0[e], gn = A.gn[e], u = A.u[e], v = A.v[e];
      const zu = A.dugum_z[u] / AM.z_olcek, zv = A.dugum_z[v] / AM.z_olcek, gen = ANA.has(A.cls[e]) ? 3.4 : 2.4;
      // nokta dizisi: u düğümü + (gn-2) ara nokta (geo_xy, g0'dan) + v düğümü
      const dx = A.dugum_xy, nokta = k => k === 0 ? [dx[2 * u], dx[2 * u + 1]] : k === gn - 1 ? [dx[2 * v], dx[2 * v + 1]] : [gxy[2 * (g0 + k - 1)], gxy[2 * (g0 + k - 1) + 1]];
      const [x0, y0] = nokta(0), ilk = ll2dunya(b[0] + x0 / s, b[1] + y0 / s, 0);
      if (Math.hypot(ilk.x - h.x, ilk.z - h.z) > R) continue;
      let onc = null;
      for (let k = 0; k < gn; k++) {
        const [px, py] = nokta(k), z = zu + (zv - zu) * (gn > 1 ? k / (gn - 1) : 0);
        const w = ll2dunya(b[0] + px / s, b[1] + py / s, z);
        const yk = kot(w.x, w.z); w.y = (yk != null ? yk : w.y) + 0.35;
        if (onc) { const dx = w.x - onc.x, dz = w.z - onc.z, l = Math.hypot(dx, dz); if (l > 0.3) {
          const nx = -dz / l * gen, nz = dx / l * gen;
          P.push(onc.x + nx, onc.y, onc.z + nz, onc.x - nx, onc.y, onc.z - nz, w.x - nx, w.y, w.z - nz,
                 onc.x + nx, onc.y, onc.z + nz, w.x - nx, w.y, w.z - nz, w.x + nx, w.y, w.z + nz); Q.push(H[i]); } }
        onc = w; } }
    const geo = new THREE.BufferGeometry(); geo.setAttribute("position", new THREE.Float32BufferAttribute(P, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(P.length), 3));
    quadHucre = Uint16Array.from(Q); mesh = new THREE.Mesh(geo, mat); mesh.renderOrder = 3; mesh.frustumCulled = false; mesh.visible = gor;
    sahne.add(mesh); boya();
  }
  function boya() {
    if (!mesh) return; const C = mesh.geometry.attributes.color.array, c = [0, 0, 0];
    for (let i = 0; i < quadHucre.length; i++) { const y = Y[quadHucre[i] * 72 + dilim]; renk(y === 255 ? 2 : Math.min(1, y / 250 * oran), c);
      for (let k = 0; k < 6; k++) C.set(c, (i * 6 + k) * 3); }
    mesh.geometry.attributes.color.needsUpdate = true;
  }
  return {
    meta: TM,
    guncelle(h) { if (gor && Math.hypot(h.x - merkez.x, h.z - merkez.z) > 1200) kur(h); },
    dilim(gunTuru, saat, o = 1) { dilim = gunTuru * 24 + saat; oran = o; boya(); },  // o: 'şimdi' kipinde canlı indeks / tipik indeks
    gorunur(v, h) { gor = v; if (v && h) this.guncelle(h); if (mesh) mesh.visible = v; },
  };
}
