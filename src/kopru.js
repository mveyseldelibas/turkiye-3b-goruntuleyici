// Köprü ve üst geçitler: yol karolarında zemine serili olan köprüyü kaldırır, yerine yükseltilmiş tabliye çizer.
// Bridges and flyovers: removes the flat bridge surface from road tiles and draws a raised deck instead.
// Veri: kopru/<il>.json (mvdelibas/turkiye-3b-yol-zemin veri seti). Kot zemin ve OSM'den hesaplanır; ayak aralığı,
// korkuluk ve kablo eğrisi temsilîdir. Kule yeri ve yüksekliği OSM bridge:support=pylon etiketindendir.
import * as THREE from "three";

const H = 60;  // arama hücresi (m)
const BETON = new THREE.MeshStandardMaterial({ color: 0xb9b5ac, roughness: 0.9, side: THREE.DoubleSide, name: "k_beton" });
const CELIK = new THREE.MeshStandardMaterial({ color: 0xaab0b4, roughness: 0.55, metalness: 0.25, side: THREE.DoubleSide, name: "k_celik" });

export function kopruKur({ sahne, veri, M0, kx, ky, yolMalzeme, yk, yuzler, yakin: YAKIN = 2300 }) {  // yakin: çizim yarıçapı (m)
  const X = lo => (lo - M0[2]) * kx, Zz = la => -(la - M0[3]) * ky, Y = h => h - M0[4];
  const L = [], G = new Map(), hk = (a, b) => a * 73856093 ^ b * 19349663;
  const kablo = new Map(veri.kablo.map(k => [k[0], k]));
  for (const v of veri.y) {
    const n = (v.length - 6) / 4, P = new Float64Array(n * 4); let s = 0; const S = new Float64Array(n);
    for (let i = 0; i < n; i++) { const j = 6 + 4 * i; P[4 * i] = X(v[j]); P[4 * i + 1] = Y(v[j + 2]); P[4 * i + 2] = Zz(v[j + 1]); P[4 * i + 3] = Y(v[j + 3]);
      if (i) s += Math.hypot(P[4 * i] - P[4 * i - 4], P[4 * i + 2] - P[4 * i - 2]); S[i] = s; }
    const k = { id: v[0], yaya: !!v[1], kop: !!v[2], w: v[3], kl: v[4], kr: v[5], P, S, n }; k.no = L.push(k) - 1; k.sol = k.w / 2 + k.kl; k.sag = k.w / 2 + k.kr;
    for (let i = 0; i + 1 < n; i++) { const p = 14, x0 = Math.min(P[4 * i], P[4 * i + 4]) - p, x1 = Math.max(P[4 * i], P[4 * i + 4]) + p, z0 = Math.min(P[4 * i + 2], P[4 * i + 6]) - p, z1 = Math.max(P[4 * i + 2], P[4 * i + 6]) + p;
      for (let a = Math.floor(x0 / H); a <= Math.floor(x1 / H); a++) for (let b = Math.floor(z0 / H); b <= Math.floor(z1 / H); b++) { const h = hk(a, b); let l = G.get(h); if (!l) G.set(h, l = []); l.push(k.no, i); } }
  }
  const AG = new Map(); for (const g of veri.g) { const q = [X(g[0]), Zz(g[1]), X(g[2]), Zz(g[3]), g[4]]; const a0 = Math.floor((q[0] + q[2]) / 2 / H), b0 = Math.floor((q[1] + q[3]) / 2 / H);
    for (let a = a0 - 1; a <= a0 + 1; a++) for (let b = b0 - 1; b <= b0 + 1; b++) { const h = hk(a, b); let l = AG.get(h); if (!l) AG.set(h, l = []); l.push(q); } }
  // (x,z) noktasındaki tabliyeler: f(yol, kot, zeminKot, yanal uzaklık)
  function tabliye(x, z, pay, f) { const l = G.get(hk(Math.floor(x / H), Math.floor(z / H))); if (!l) return false;
    for (let q = 0; q < l.length; q += 2) { const k = L[l[q]], i = 4 * l[q + 1], P = k.P, dx = P[i + 4] - P[i], dz = P[i + 6] - P[i + 2], u2 = dx * dx + dz * dz || 1;
      const t = ((x - P[i]) * dx + (z - P[i + 2]) * dz) / u2; if (t < -0.02 || t > 1.02) continue;
      const yan = ((x - P[i]) * -dz + (z - P[i + 2]) * dx) / Math.sqrt(u2);  // + sağ
      if (yan > k.sag + pay || -yan > k.sol + pay) continue;
      if (f(k, P[i + 1] + t * (P[i + 5] - P[i + 1]), P[i + 3] + t * (P[i + 7] - P[i + 3]), yan)) return true; }
    return false; }
  function altYol(x, z) { const l = AG.get(hk(Math.floor(x / H), Math.floor(z / H))); if (!l) return false;
    for (const q of l) { const dx = q[2] - q[0], dz = q[3] - q[1], u2 = dx * dx + dz * dz || 1, t = ((x - q[0]) * dx + (z - q[1]) * dz) / u2;
      if (t >= 0 && t <= 1 && Math.abs((x - q[0]) * dz - (z - q[1]) * dx) / Math.sqrt(u2) < q[4]) return true; } return false; }

  // Yol karosundan yükseltilmiş yolun yerdeki izini çıkarır (alttan geçen yol kalır)
  function ayikla(grup) { grup.updateMatrixWorld(true);
    grup.traverse(o => { if (!o.isMesh) return; const g = o.geometry, p = g.attributes.position, M = o.matrixWorld.elements, I = g.index?.array, pay = o.material?.name === "y_ada" ? 9 : 0.6, kaldirim = o.material?.name === "y_kaldirim"; if (!I) return; const yeni = [];  // refüj iki tabliyenin arasında, yüksek köprünün kaldırım izi tabliyenin biraz dışında kalır
      for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2], x = (p.getX(a) + p.getX(b) + p.getX(c)) / 3 + M[12], z = (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3 + M[14];
        if ((tabliye(x, z, pay, (k, h, ze) => h - ze > 0.35) || (kaldirim && tabliye(x, z, 7, (k, h, ze) => h - ze > 12))) && !altYol(x, z)) continue; yeni.push(a, b, c); }
      if (yeni.length !== I.length) g.setIndex(yeni); }); }

  function ciz(k, A) {
    const { P, S, n, w, kl, kr } = k, N = [];
    for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), dx = P[4 * b] - P[4 * a], dz = P[4 * b + 2] - P[4 * a + 2], l = Math.hypot(dx, dz) || 1; N.push([-dz / l, dx / l]); }
    const nok = (i, yan, dy) => [P[4 * i] + N[i][0] * yan, P[4 * i + 1] + dy, P[4 * i + 2] + N[i][1] * yan], zem = (i, yan) => [P[4 * i] + N[i][0] * yan, P[4 * i + 3] - 0.6, P[4 * i + 2] + N[i][1] * yan];
    const dort = (ad, a, b, c, d) => { const q = A[ad] ||= { V: [], F: [] }, o = q.V.length / 3; q.V.push(...a, ...b, ...c, ...d); q.F.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const dz = k.yaya ? 0.14 : 0.12, kal = k.kop ? (k.yaya ? 0.5 : 1.2) : 0, park = 1.0, dis = { sol: -(w / 2 + kl), sag: w / 2 + kr };
    const bos = (i, y_, s) => { const yx = y_ + s * 0.45, x = (P[4 * i] + P[4 * i + 4]) / 2 + N[i][0] * yx, z = (P[4 * i + 2] + P[4 * i + 6]) / 2 + N[i][1] * yx, h0 = (P[4 * i + 1] + P[4 * i + 5]) / 2;
      return !tabliye(x, z, 0, (m, h) => m !== k && Math.abs(h - h0) < 1.6); };  // komşu tabliyeye bitişik kenarda korkuluk yok
    for (let i = 0; i + 1 < n; i++) { const j = i + 1, f = Math.max(P[4 * i + 1] - P[4 * i + 3], P[4 * j + 1] - P[4 * j + 3]);
      dort(k.yaya ? "y_yaya" : "y_ana", nok(i, w / 2, dz), nok(j, w / 2, dz), nok(j, -w / 2, dz), nok(i, -w / 2, dz));
      for (const [g, a, b] of [[kl, -w / 2, dis.sol], [kr, w / 2, dis.sag]]) if (g > 0.4 && bos(i, b, b < 0 ? -1 : 1)) { const u = Math.max(a, b), v = Math.min(a, b);
        dort("y_kaldirim", nok(i, u, 0.28), nok(j, u, 0.28), nok(j, v, 0.28), nok(i, v, 0.28)); dort("k_beton", nok(i, a, 0.28), nok(j, a, 0.28), nok(j, a, 0.05), nok(i, a, 0.05)); }
      if (f < 0.35) continue;
      for (const [y_, s] of [[dis.sol, -1], [dis.sag, 1]]) { const ust = f > 1 && bos(i, y_, s) ? park : 0.1, d = y_ + s * 0.25;
        if (k.kop) dort("k_beton", nok(i, d, ust), nok(j, d, ust), nok(j, d, -kal), nok(i, d, -kal)); else dort("k_beton", nok(i, d, ust), nok(j, d, ust), zem(j, d), zem(i, d));
        if (ust === park) { dort("k_beton", nok(i, y_, park), nok(j, y_, park), nok(j, y_, 0.1), nok(i, y_, 0.1)); dort("k_beton", nok(i, Math.max(d, y_), park), nok(j, Math.max(d, y_), park), nok(j, Math.min(d, y_), park), nok(i, Math.min(d, y_), park)); } }
      if (k.kop) dort("k_beton", nok(i, dis.sol - 0.25, -kal), nok(j, dis.sol - 0.25, -kal), nok(j, dis.sag + 0.25, -kal), nok(i, dis.sag + 0.25, -kal)); }
    if (!k.yaya && w >= 6) {  // kenar ve orta çizgi
      for (let i = 0; i + 1 < n; i++) for (const c of [-w / 2 + 0.35, w / 2 - 0.35]) dort("y_kenar", nok(i, c + 0.07, dz + 0.03), nok(i + 1, c + 0.07, dz + 0.03), nok(i + 1, c - 0.07, dz + 0.03), nok(i, c - 0.07, dz + 0.03));
      const ser = Math.max(2, Math.round(w / 3.5)); for (let c = 1; c < ser; c++) { const y_ = -w / 2 + w * c / ser; for (let s = 2; s + 3 < S[n - 1]; s += 9) { const a = ara(k, s, y_ + 0.07, dz + 0.03, N), b = ara(k, s + 3, y_ + 0.07, dz + 0.03, N), c2 = ara(k, s + 3, y_ - 0.07, dz + 0.03, N), d = ara(k, s, y_ - 0.07, dz + 0.03, N); dort("y_cizgi", a, b, c2, d); } } }
    const kb = kablo.get(k.id), T = kb ? kb[2] : null;
    if (k.kop && S[n - 1] > 24) for (let s = 14, adim = k.yaya ? 18 : 30; s < S[n - 1] - 10; s += adim) {  // ayaklar (karada; kuleler arasında yok)
      if (T && T.length > 1 && s > T[0][0] - 5 && s < T[T.length - 1][0] + 5) continue;
      const a = ara(k, s, 0, -kal, N), z0 = yerKot(k, s); if (a[1] - z0 < 2.6 || z0 + M0[4] < 0.4 || altYol(a[0], a[2])) continue;
      const i = bul(S, s), nx = N[i][0], nz = N[i][1], gw = k.yaya ? 0.35 : Math.min(3.2, (dis.sag - dis.sol) * 0.28), gl = k.yaya ? 0.35 : 0.8, o = (dis.sag + dis.sol) / 2;
      kutu(dort, a[0] + nx * o, a[2] + nz * o, nx, nz, gw, gl, z0 - 1, a[1]); if (!k.yaya) kutu(dort, a[0] + nx * o, a[2] + nz * o, nx, nz, (dis.sag - dis.sol) / 2 * 0.9, gl * 1.1, a[1] - 0.9, a[1]); }
    if (T) {  // ana kablo ve askılar: temsilî eğri, sağ (dış) kenarda
      const y_ = dis.sag + 0.6, cubuk = (a, b, r) => { const dx = b[0] - a[0], dy = b[1] - a[1], dz_ = b[2] - a[2], l = Math.hypot(dx, dz_) || 1, nx = -dz_ / l * r, nz = dx / l * r;
        dort("k_celik", [a[0] + nx, a[1], a[2] + nz], [b[0] + nx, b[1], b[2] + nz], [b[0] - nx, b[1], b[2] - nz], [a[0] - nx, a[1], a[2] - nz]); dort("k_celik", [a[0], a[1] + r, a[2]], [b[0], b[1] + r, b[2]], [b[0], b[1] - r, b[2]], [a[0], a[1] - r, a[2]]); };
      const us = s => { const d = ara(k, s, y_, 0, N); let h; const t0 = T[0], t1 = T[T.length - 1];
        if (T.length > 1 && s >= t0[0] && s <= t1[0]) { const u = (s - t0[0]) / (t1[0] - t0[0]), orta = ara(k, (t0[0] + t1[0]) / 2, 0, 0, N)[1] + 3, u_ = Y(t0[1] + (t1[1] - t0[1]) * u) - 2; h = orta + (u_ - orta) * (2 * u - 1) ** 2; }
        else { const k0 = s < t0[0] ? t0 : t1, son = s < t0[0] ? Math.max(0, t0[0] - 320) : Math.min(S[n - 1], t1[0] + 320), u = (s - son) / (k0[0] - son); if (u < 0 || u > 1 || Math.abs(k0[0] - son) < 40) return null; h = d[1] + 0.5 + (Y(k0[1]) - 2 - d[1]) * u; }
        d[1] = h; return d; };
      if (T.length > 1) { let o = null; for (let s = 0; s <= S[n - 1]; s += 12) { const a = us(s); if (a && o) cubuk(o, a, 0.45); if (a) { const t = ara(k, s, y_, 0, N); if (a[1] - t[1] > 1) cubuk(t, [a[0], a[1], a[2]], 0.08); } o = a; } }
      else { const t0 = T[0], tp = ara(k, t0[0], y_, 0, N); tp[1] = Y(t0[1]) - 2; for (let s = Math.max(6, t0[0] - 320); s < Math.min(S[n - 1], t0[0] + 320); s += 16) if (Math.abs(s - t0[0]) > 18) cubuk(ara(k, s, y_, 0, N), tp, 0.14); } }
  }
  function bul(S, s) { let i = 0; while (i + 2 < S.length && S[i + 1] < s) i++; return i; }
  function ara(k, s, yan, dy, N) { const i = bul(k.S, s), t = Math.min(1, Math.max(0, (s - k.S[i]) / Math.max(1e-6, k.S[i + 1] - k.S[i]))), P = k.P, j = 4 * i, nx = N[i][0] + t * (N[i + 1][0] - N[i][0]), nz = N[i][1] + t * (N[i + 1][1] - N[i][1]);
    return [P[j] + t * (P[j + 4] - P[j]) + nx * yan, P[j + 1] + t * (P[j + 5] - P[j + 1]) + dy, P[j + 2] + t * (P[j + 6] - P[j + 2]) + nz * yan]; }
  function yerKot(k, s) { const i = bul(k.S, s), t = (s - k.S[i]) / Math.max(1e-6, k.S[i + 1] - k.S[i]); return k.P[4 * i + 3] + t * (k.P[4 * i + 7] - k.P[4 * i + 3]); }
  function kutu(dort, x, z, nx, nz, a, b, y0, y1, ad = "k_beton") { const q = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, r]) => [x + nx * a * p + nz * b * r, z + nz * a * p - nx * b * r]);
    for (let i = 0; i < 4; i++) { const c = q[i], d = q[(i + 1) % 4]; dort(ad, [c[0], y1, c[1]], [d[0], y1, d[1]], [d[0], y0, d[1]], [c[0], y0, c[1]]); }
    for (const y of [y0, y1]) dort(ad, ...q.map(c => [c[0], y, c[1]])); }

  // kuleler: OSM ayak poligonu, tabandan tepeye
  const kuleler = veri.kule.map(k => { const r = []; for (let i = 2; i < k.length; i += 2) r.push([X(k[i]), Zz(k[i + 1])]); const c = r.reduce((a, b) => [a[0] + b[0] / r.length, a[1] + b[1] / r.length], [0, 0]);
    let u = [1, 0], en = 0; for (let i = 0; i < r.length; i++) { const b = r[(i + 1) % r.length], l = Math.hypot(b[0] - r[i][0], b[1] - r[i][1]); if (l > en) { en = l; u = [(b[0] - r[i][0]) / l, (b[1] - r[i][1]) / l]; } }
    const a = r.map(p => (p[0] - c[0]) * u[0] + (p[1] - c[1]) * u[1]), e = r.map(p => -(p[0] - c[0]) * u[1] + (p[1] - c[1]) * u[0]);
    return { y0: Y(k[0]) - 3, y1: Y(k[1]), r, c, u, boy: Math.max(...a.map(Math.abs)), en: Math.max(...e.map(Math.abs)) }; });
  const kuleMi = (x, z) => kuleler.some(k => { const dx = x - k.c[0], dz = z - k.c[1]; return Math.abs(dx * k.u[0] + dz * k.u[1]) < k.boy + 6 && Math.abs(-dx * k.u[1] + dz * k.u[0]) < k.en + 6; });

  // Bina tabanı verisi köprü tabliyesini bazen bina sanıyor: kenarının çoğu yükseltilmiş yolun izindeyse bina değildir
  const SIL = new Map(); for (const q of veri.sil || []) { const a = X(q[0]), b = Zz(q[1]); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) SIL.set(`${Math.round(a / 4) + i},${Math.round(b / 4) + j}`, [a, b]); }
  function sahteBina(x, z, halka, ox, oz) { if (kuleMi(x, z)) return true;
    const q = SIL.get(`${Math.round(x / 4)},${Math.round(z / 4)}`); if (q && Math.hypot(q[0] - x, q[1] - z) < 4) return true; let n = 0, ic = 0; const m = halka.length / 2;
    const var_ = (a, b) => tabliye(a, b, 5, (k, h, ze) => h - ze > 0.35);
    if (!G.get(hk(Math.floor(x / H), Math.floor(z / H))) && !var_(halka[0] + ox, halka[1] + oz)) return false;
    for (let i = 0; i < m; i++) { const j = (i + 1) % m, dx = halka[2 * j] - halka[2 * i], dz = halka[2 * j + 1] - halka[2 * i + 1], a = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 8));
      for (let t = 0; t < a; t++) { n++; if (var_(halka[2 * i] + dx * t / a + ox, halka[2 * i + 1] + dz * t / a + oz)) ic++; } }
    return ic > 0.6 * n; }
  let grup = null, mer = null;
  function guncelle(h) {
    if (mer && Math.hypot(h.x - mer.x, h.z - mer.z) < 350) return; mer = { x: h.x, z: h.z };
    if (grup) { sahne.remove(grup); grup.traverse(o => o.geometry?.dispose()); yk.sil("kopru"); }
    const A = {}; let say = 0;
    for (const k of L) { let y = false; for (let i = 0; i < k.n && !y; i += 4) y = Math.hypot(k.P[4 * i] - h.x, k.P[4 * i + 2] - h.z) < YAKIN; if (y) { ciz(k, A); say++; } }
    const dort = (ad, a, b, c, d) => { const q = A[ad] ||= { V: [], F: [] }, o = q.V.length / 3; q.V.push(...a, ...b, ...c, ...d); q.F.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    for (const k of kuleler) { if (Math.hypot(k.c[0] - h.x, k.c[1] - h.z) > YAKIN * 1.5) continue; const n = k.r.length;
      if (k.boy > 9) {  // ayak izi tabliyenin enini kaplıyor: iki ayak ve enine kirişler (kiriş sayısı temsilî)
        const [ux, uz] = k.u, a = 2.6, e = Math.max(2, k.en); for (const s of [-1, 1]) kutu(dort, k.c[0] + ux * s * (k.boy - a), k.c[1] + uz * s * (k.boy - a), ux, uz, a, e, k.y0, k.y1, "k_celik");
        for (const t of [0.36, 0.68, 0.985]) { const y = k.y0 + (k.y1 - k.y0) * t; kutu(dort, k.c[0], k.c[1], ux, uz, k.boy - a, e * 0.8, y - 2.5, y + 2, "k_celik"); } continue; }
      for (let i = 0; i < n; i++) { const a = k.r[i], b = k.r[(i + 1) % n]; dort("k_celik", [a[0], k.y1, a[1]], [b[0], k.y1, b[1]], [b[0], k.y0, b[1]], [a[0], k.y0, a[1]]); }
      const t = k.r; for (let i = 1; i + 1 < n; i++) dort("k_celik", [t[0][0], k.y1, t[0][1]], [t[i][0], k.y1, t[i][1]], [t[i + 1][0], k.y1, t[i + 1][1]], [t[i + 1][0], k.y1, t[i + 1][1]]); }
    grup = new THREE.Group(); grup.name = "kopru";
    for (const [ad, q] of Object.entries(A)) { const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(q.V, 3)); g.setIndex(q.F); g.computeVertexNormals();
      const m = new THREE.Mesh(g, ad === "k_beton" ? BETON : ad === "k_celik" ? CELIK : new THREE.MeshStandardMaterial({ name: ad, color: 0x9a9a98 })); m.receiveShadow = true; if (!ad.startsWith("k_")) yolMalzeme(m); m.castShadow = ad.startsWith("k_");  /* üst üste binen şeritler birbirini gölgelemesin; gölgeyi beton gövde verir */ grup.add(m); }
    sahne.add(grup); yk.ekle("yolA", "kopru", grup, yuzler.arac); yk.ekle("yolY", "kopru", grup, yuzler.yaya); grup.userData.say = say; grup.visible = acik;
  }
  let acik = true;
  return { guncelle, ayikla, sahteBina, gorunur: v => { acik = v; if (grup) grup.visible = v; }, say: () => grup?.userData.say ?? 0 };
}
