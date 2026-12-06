// Rota bulucu (Web Worker): ag/<il>.bin + .json okur, A* ile en dusuk maliyetli yolu bulur.
// Maliyet saniye cinsindendir; tercih agirliklari (0-1) cezayi buyutur. Kaynak: OpenStreetMap (ODbL), DEM: Copernicus.
let M, X, Y, Z, U, V, L, C, OW, LN, SP, FL, G0, GN, GXY, BAS, BIT, ADJ, ADJE, IZG, IZGB;
const KOR = 0.1;  // izgara hucresi (derece) en yakin dugum icin
self.onmessage = async e => {
  const m = e.data;
  if (m.tip === "yukle") {
    M = await (await fetch(m.url + ".json")).json();
    const buf = await (await fetch(m.url + ".bin")).arrayBuffer();
    const D = {}; for (const d of M.diziler) {
      const T = { int32: Int32Array, float32: Float32Array, uint8: Uint8Array, uint16: Uint16Array }[d.tip];
      D[d.ad] = new T(buf, d.ofset, d.n); }
    const xy = D.dugum_xy, n = M.dugum; X = new Float64Array(n); Y = new Float64Array(n); Z = new Float32Array(n);
    for (let i = 0; i < n; i++) { X[i] = M.base_lonlat[0] + xy[2 * i] / M.olcek; Y[i] = M.base_lonlat[1] + xy[2 * i + 1] / M.olcek; Z[i] = D.dugum_z[i] / M.z_olcek; }
    ({ u: U, v: V, len: L, cls: C, ow: OW, lanes: LN, spd: SP, flg: FL, g0: G0, gn: GN, geo_xy: GXY } = D);
    // CSR komsuluk: her kenar iki yonde (tek yon kurali maliyette)
    const deg = new Int32Array(n + 1); for (let k = 0; k < U.length; k++) { deg[U[k] + 1]++; deg[V[k] + 1]++; }
    for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
    ADJ = new Int32Array(deg[n]); ADJE = new Int32Array(deg[n]); const p = deg.slice(0, n);
    for (let k = 0; k < U.length; k++) { ADJ[p[U[k]]] = V[k]; ADJE[p[U[k]]++] = k; ADJ[p[V[k]]] = U[k]; ADJE[p[V[k]]++] = ~k; }
    BAS = deg;
    IZG = new Map(); for (let i = 0; i < n; i++) { const h = Math.floor(X[i] / KOR) * 100000 + Math.floor(Y[i] / KOR); (IZG.get(h) || IZG.set(h, []).get(h)).push(i); }
    postMessage({ tip: "hazir", dugum: n, kenar: U.length }); return;
  }
  if (m.tip === "rota") postMessage({ tip: "rota", ...rota(m) });
  if (m.tip === "akis") postMessage({ tip: "akis", istek: m.istek, yollar: akis(m) });
};
// Temsili akis (canlandirma): merkez cevresinde rastgele baslangic, kurala uyan rastgele yuruyus.
// Arac: tek yon ve ozel yol kurali; yaya: otoyol/tunel yasak. Gercek trafik DEGILDIR.
const AGIR_ARAC = { motorway: 1, trunk: 1, primary: 0.9, secondary: 0.75, tertiary: 0.5, motorway_link: 0.6, trunk_link: 0.6,
  primary_link: 0.6, secondary_link: 0.5, tertiary_link: 0.4, unclassified: 0.25, residential: 0.15, living_street: 0.05, service: 0.05 };
const AGIR_YAYA = { pedestrian: 1, footway: 0.8, living_street: 0.7, primary: 0.6, secondary: 0.6, tertiary: 0.5, steps: 0.4,
  residential: 0.35, path: 0.2, unclassified: 0.2, service: 0.1 };
// yol sinifina gore yogunluk agirligi (temsili): ana yolda cok arac, ara sokakta az; yaya: yaya yolu ve caddelerde cok
const agir = (k, mod) => ((mod === "arac" ? AGIR_ARAC : AGIR_YAYA)[S(C[k])] ?? 0.05);
function dugumAgir(u, mod) { let w = 0; for (let j = BAS[u]; j < BAS[u + 1]; j++) { const k0 = ADJE[j]; w = Math.max(w, agir(k0 >= 0 ? k0 : ~k0, mod)); } return w; }
function akis({ lon, lat, r, n, mod, uzun }) {
  const kl = Math.cos(lat * Math.PI / 180), aday = [];
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const a = IZG.get((Math.floor(lon / KOR) + dx) * 100000 + Math.floor(lat / KOR) + dy); if (!a) continue;
    for (const i of a) if (Math.hypot((X[i] - lon) * 111320 * kl, (Y[i] - lat) * 110574) < r) aday.push(i); }
  const out = []; if (!aday.length) return out;
  for (let t = 0; t < n * 40 && out.length < n; t++) {
    let u = aday[(Math.random() * aday.length) | 0], onceki = -1;
    if (Math.random() > dugumAgir(u, mod)) continue; const pts = [[X[u], Y[u], Z[u]]], bilgi = []; let top = 0;
    for (let adim = 0; adim < 200 && top < uzun; adim++) {
      const sec = [];
      for (let j = BAS[u]; j < BAS[u + 1]; j++) { const k0 = ADJE[j], ileri = k0 >= 0, k = ileri ? k0 : ~k0;
        if (k === onceki) continue;
        const c = maliyet(k, ileri, mod, {}); if (c === Infinity) continue;
        sec.push([k0, ADJ[j], agir(k, mod) + 0.02]); }
      if (!sec.length) break;
      let z = Math.random() * sec.reduce((a, b) => a + b[2], 0), q = 0; while (q < sec.length - 1 && (z -= sec[q][2]) > 0) q++;
      const [k0, v] = sec[q], ileri = k0 >= 0, k = ileri ? k0 : ~k0;
      const ic = []; for (let q = 0; q < GN[k] - 2; q++) ic.push([M.base_lonlat[0] + GXY[2 * (G0[k] + q)] / M.olcek, M.base_lonlat[1] + GXY[2 * (G0[k] + q) + 1] / M.olcek]);
      if (!ileri) ic.reverse();
      const zu = Z[u], zv = Z[v], tum = ic.length + 1;
      ic.forEach((p, q) => { pts.push([p[0], p[1], zu + (zv - zu) * (q + 1) / tum]); bilgi.push([C[k], OW[k], LN[k]]); });
      pts.push([X[v], Y[v], Z[v]]); bilgi.push([C[k], OW[k], LN[k]]);
      top += L[k]; onceki = k; u = v;
    }
    if (top > 60) out.push({ pts, bilgi, sinif: bilgi.map(b => M.sinif[b[0]]) });
  }
  return out;
}
const S = n => M.sinif[n];
const ARAC_HIZ = { motorway: 110, trunk: 90, primary: 65, secondary: 55, tertiary: 45, unclassified: 40, residential: 35, living_street: 15,
  service: 20, motorway_link: 60, trunk_link: 50, primary_link: 45, secondary_link: 40, tertiary_link: 35, track: 15, road: 30, busway: 0 };
const ANA = new Set(["motorway", "trunk", "primary", "secondary", "motorway_link", "trunk_link", "primary_link", "secondary_link"]);
const YAYA_YASAK = new Set(["motorway", "trunk", "motorway_link", "trunk_link", "busway"]);
function maliyet(k, ileri, mod, w) {
  const s = S(C[k]), f = FL[k], len = L[k];
  const dz = (Z[V[k]] - Z[U[k]]) * (ileri ? 1 : -1), egim = len > 1 ? dz / len : 0;
  if (mod === "arac") {
    const h = SP[k] || ARAC_HIZ[s]; if (!h || (f & M.bayrak.ozel)) return Infinity;
    if ((OW[k] === 1 && !ileri) || (OW[k] === 2 && ileri)) return Infinity;
    let t = len / (h / 3.6);
    if (ANA.has(s)) t *= 1 + 1.5 * (w.anayol || 0);
    if (f & M.bayrak.toprak) t *= 1 + 2 * (w.toprak || 0);
    if (Math.abs(egim) > 0.06) t *= 1 + 4 * (w.egim || 0) * (Math.abs(egim) - 0.06) * 10;
    return t;
  }
  if (YAYA_YASAK.has(s) || (f & M.bayrak.tunel && !(f & M.bayrak.yaya))) return Infinity;
  const v = 6 * Math.exp(-3.5 * Math.abs(egim + 0.05)) / 3.6;  // Tobler yuruyus hizi (m/sn)
  let t = len / Math.max(v, 0.2);
  if (f & M.bayrak.merdiven) t *= 1.5 + 4 * (w.merdiven || 0);
  if (egim > 0) t *= 1 + 8 * (w.egim || 0) * egim;
  if (ANA.has(s) && !(f & M.bayrak.yaya)) t *= 1 + 1.5 * (w.anayol || 0);
  if (w.isik && !(f & M.bayrak.isik)) t *= 1 + 0.8 * w.isik;
  if (f & M.bayrak.toprak) t *= 1 + 1.5 * (w.toprak || 0);
  return t;
}
function gecilir(i, mod) {  // bu dugumden bu kipte en az bir kenar kullanilabiliyor mu
  for (let j = BAS[i]; j < BAS[i + 1]; j++) { const k0 = ADJE[j], ileri = k0 >= 0, k = ileri ? k0 : ~k0;
    if (maliyet(k, ileri, mod, {}) < Infinity || maliyet(k, !ileri, mod, {}) < Infinity) return true; }
  return false;
}
function enYakin(lon, lat, mod) {
  let en = -1, ed = Infinity;
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    const a = IZG.get((Math.floor(lon / KOR) + dx) * 100000 + Math.floor(lat / KOR) + dy); if (!a) continue;
    for (const i of a) { const d = (X[i] - lon) ** 2 * Math.cos(lat * Math.PI / 180) ** 2 + (Y[i] - lat) ** 2;
      if (d < ed && gecilir(i, mod)) { ed = d; en = i; } } }
  return en;
}
function rota({ bas, son, mod, w }) {
  const a = enYakin(...bas, mod), b = enYakin(...son, mod); if (a < 0 || b < 0) return { hata: "yakında yol yok" };
  const n = X.length, g = new Float64Array(n).fill(Infinity), onc = new Int32Array(n).fill(-1), oncK = new Int32Array(n);
  const vmax = mod === "arac" ? 110 / 3.6 : 1.6, kl = Math.cos(Y[b] * Math.PI / 180);
  const hh = i => Math.hypot((X[i] - X[b]) * 111320 * kl, (Y[i] - Y[b]) * 110574) / vmax;
  const yig = [[hh(a), a]]; g[a] = 0; let acik = 0;
  const it = (h, x) => { yig.push(x); let i = yig.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (yig[p][0] <= yig[i][0]) break; [yig[p], yig[i]] = [yig[i], yig[p]]; i = p; } };
  const al = () => { const t = yig[0], s = yig.pop(); if (yig.length) { yig[0] = s; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
    if (l < yig.length && yig[l][0] < yig[m][0]) m = l; if (r < yig.length && yig[r][0] < yig[m][0]) m = r; if (m === i) break; [yig[m], yig[i]] = [yig[i], yig[m]]; i = m; } } return t; };
  while (yig.length) {
    const [, u] = al(); if (u === b) break; acik++;
    for (let j = BAS[u]; j < BAS[u + 1]; j++) {
      const k0 = ADJE[j], ileri = k0 >= 0, k = ileri ? k0 : ~k0, v = ADJ[j];
      const c = maliyet(k, ileri, mod, w || {}); if (c === Infinity) continue;
      const ng = g[u] + c; if (ng < g[v]) { g[v] = ng; onc[v] = u; oncK[v] = k0; it(null, [ng + hh(v), v]); } }
  }
  if (g[b] === Infinity) return { hata: "rota bulunamadı (bağlantı yok ya da kurallar izin vermiyor)" };
  // yolu kur: kenar ic geometrisiyle
  const pts = []; let i = b, uz = 0, cik = 0, ini = 0, ana = 0, mer = 0;
  const yol = []; while (i !== a) { yol.push([onc[i], i, oncK[i]]); i = onc[i]; } yol.reverse();
  for (const [u, v, k0] of yol) {
    const ileri = k0 >= 0, k = ileri ? k0 : ~k0;
    const ic = []; for (let q = 0; q < GN[k] - 2; q++) ic.push([M.base_lonlat[0] + GXY[2 * (G0[k] + q)] / M.olcek, M.base_lonlat[1] + GXY[2 * (G0[k] + q) + 1] / M.olcek]);
    if (!ileri) ic.reverse();
    if (!pts.length) pts.push([X[u], Y[u], Z[u]]);
    const zu = Z[u], zv = Z[v], tum = ic.length + 1;
    ic.forEach((p, q) => pts.push([p[0], p[1], zu + (zv - zu) * (q + 1) / tum]));
    pts.push([X[v], Y[v], Z[v]]);
    uz += L[k]; const dz = Z[v] - Z[u]; if (dz > 0) cik += dz; else ini -= dz;
    if (ANA.has(S(C[k]))) ana += L[k]; if (FL[k] & M.bayrak.merdiven) mer++;
  }
  return { pts, uzunluk: uz, sure: g[b], cikis: cik, inis: ini, anayolPay: uz ? ana / uz : 0, merdiven: mer, acilan: acik };
}
