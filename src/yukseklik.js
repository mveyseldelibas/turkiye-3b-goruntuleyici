// Yuzey yukseklik dizini: yuklenen karolarin (yol, kaldirim, zemin) ucgenlerinden xz izgarasi (CSR). Arac ve yayalar
// yol agi dugum kotu yerine cizilen yuzeye oturur (dugum kotu DEM'den kaba; yuzeyden +-5 m sapabiliyordu).
const C = 4;  // hucre (m)
const dizinler = { yolA: new Map(), yolY: new Map(), zem: new Map(), bina: new Map() };  // tur -> anahtar -> [{x0,z0,nx,nz,bas,ucg,P,I}]

function kur(o, adlar, maxH = 400) {
  const g = o.geometry, pos = g.attributes.position; if (!pos) return null;
  o.updateWorldMatrix(true, false); const M = o.matrixWorld.elements, n = pos.count, P = new Float32Array(n * 3);
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let i = 0; i < n; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const X = M[0] * x + M[4] * y + M[8] * z + M[12], Y = M[1] * x + M[5] * y + M[9] * z + M[13], Z = M[2] * x + M[6] * y + M[10] * z + M[14];
    P[3 * i] = X; P[3 * i + 1] = Y; P[3 * i + 2] = Z; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Z < z0) z0 = Z; if (Z > z1) z1 = Z; }
  const I = g.index ? g.index.array : null, t = I ? I.length / 3 : n / 3; if (!t) return null;
  const nx = Math.max(1, Math.ceil((x1 - x0) / C) + 1), nz = Math.max(1, Math.ceil((z1 - z0) / C) + 1);
  const say = new Int32Array(nx * nz + 1), ix = k => I ? I[k] : k;
  const gez = (f) => { for (let k = 0; k < t; k++) { const a = ix(3 * k), b = ix(3 * k + 1), c = ix(3 * k + 2);
    const ax = P[3 * a], bx = P[3 * b], cx = P[3 * c], az = P[3 * a + 2], bz = P[3 * b + 2], cz = P[3 * c + 2];
    const i0 = ((Math.min(ax, bx, cx) - x0) / C) | 0, i1 = ((Math.max(ax, bx, cx) - x0) / C) | 0, j0 = ((Math.min(az, bz, cz) - z0) / C) | 0, j1 = ((Math.max(az, bz, cz) - z0) / C) | 0;
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > maxH) continue;  // dik yuz / dev ucgen (bordur, duvar) atla
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) f(j * nx + i, k); } };
  gez(h => say[h + 1]++); for (let h = 0; h < nx * nz; h++) say[h + 1] += say[h];
  const ucg = new Int32Array(say[nx * nz]), dol = say.slice(0, nx * nz); gez((h, k) => { ucg[dol[h]++] = k; });
  return { x0, z0, nx, nz, bas: say, ucg, P, I };
}
export function ekle(tur, anahtar, grup, adlar, maxH) {
  const L = []; grup.traverse(o => { if (o.isMesh && !o.isInstancedMesh && adlar.has(o.material?.name)) { const d = kur(o, adlar, maxH); if (d) L.push(d); } });
  if (L.length) dizinler[tur].set(anahtar, L); else dizinler[tur].delete(anahtar);
}
export function sil(anahtar) { for (const m of Object.values(dizinler)) m.delete(anahtar); }
// (x,z) noktasindaki en ust yuzey kotu (tur: yolA arac yuzeyi, yolY yaya yuzeyi, zem zemin); yoksa null
export function kot(x, z, tur, yakin = null) {  // yakin: üst üste yüzeylerde (köprü altı) bu kota en yakın olan seçilir
  let en = -Infinity, fark = Infinity;
  for (const L of dizinler[tur].values()) {
    for (const d of L) { const i = ((x - d.x0) / C) | 0, j = ((z - d.z0) / C) | 0; if (i < 0 || j < 0 || i >= d.nx || j >= d.nz || x < d.x0 || z < d.z0) continue;
      const h = j * d.nx + i, P = d.P, I = d.I;
      for (let q = d.bas[h]; q < d.bas[h + 1]; q++) { const k3 = 3 * d.ucg[q], a = I ? I[k3] : k3, b = I ? I[k3 + 1] : k3 + 1, c = I ? I[k3 + 2] : k3 + 2;
        const ax = P[3 * a], az = P[3 * a + 2], bx = P[3 * b], bz = P[3 * b + 2], cx = P[3 * c], cz = P[3 * c + 2];
        const den = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(den) < 1e-9) continue;
        const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / den, v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / den, w = 1 - u - v;
        if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const y = u * P[3 * a + 1] + v * P[3 * b + 1] + w * P[3 * c + 1]; if (yakin == null) { if (y > en) en = y; } else if (Math.abs(y - yakin) < fark) { fark = Math.abs(y - yakin); en = y; } } } }
  return en === -Infinity ? null : en;
}
