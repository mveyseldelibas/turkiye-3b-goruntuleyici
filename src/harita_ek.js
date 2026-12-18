// Harita katmanları (Mapbox benzeri görünüm için): zemin örtüsü maskesi, Şehir Ağaçları, yer ve sokak adları.
// Map layers for a Mapbox-like look: land-cover mask, city trees, place and street names.
//
// - Zemin örtüsü: zemin/<il>/15_x_y.png (OSM arazi kullanımından, sınıf başına renk gercekci.js ZEMIN_SINIF'ta).
// - Ağaçlar: mvdelibas/tr-sehir-agaclari (81 il, 8,6 M nokta; 1 m kanopi yükseklik modelinden ÇIKARIM, tür doğrulanmamış).
//   İlin parquet dosyasından yalnız gereken sütunlar HTTP Range ile okunur, z15 karolarına bölünür.
// - Adlar: etiket/<il>/15_x_y.json (OSM: mahalle/semt, sokak ve önemli yer adları), ekranda çakışmasız yerleştirilir.
import { zeminMaskesi } from "./gercekci.js";
import { karoListesi, ekDosya } from "./veri.js";

const N15 = 2 ** 15;
const lonX = x => (x / N15) * 360 - 180;
const latY = y => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N15))) * 180) / Math.PI;

// ---------- zemin örtüsü
export function zeminKur({ KOK, il, M0, kx, ky, V_EK = "" }) {
  const liste = karoListesi("zemin", il);  // Set ya da null (liste yok: dosya denenir)
  return async (t, sc) => {
    const b = await ekDosya("zemin", il, `15_${t[0]}_${t[1]}.png`), l = b ? null : await liste; if (l && !l.has(`${t[0]}_${t[1]}`)) return false;
    // karo sınırları dünya metresinde (sahne kökü = karo merkezi; maske dünya koordinatıyla örneklenir)
    const bx = (lonX(t[0]) - M0[2]) * kx, dx = (lonX(t[0] + 1) - M0[2]) * kx;
    const kz = -(latY(t[1]) - M0[3]) * ky, gz = -(latY(t[1] + 1) - M0[3]) * ky;
    const THREE = await import("three");
    const u = b && URL.createObjectURL(new Blob([b], { type: "image/png" }));
    const s = await zeminMaskesi(sc, u || `${KOK}/zemin/${il}/15_${t[0]}_${t[1]}.png${V_EK}`, new THREE.Vector4(bx, kz, dx - bx, gz - kz));
    if (u) URL.revokeObjectURL(u); return s;
  };
}
export function zeminBirak(sc) {
  sc.traverse(o => { const u = o.material?.userData?.zemin; if (u && u.uMaskeVar.value) { u.uMaske.value.dispose(); o.material.dispose(); } });
}

// ---------- Şehir Ağaçları
export const AGAC_SETI = il => `https://huggingface.co/datasets/mvdelibas/tr-sehir-agaclari/resolve/main/data/${il.slice(0, 2)}.parquet`;
let _agac = null;
// Map("x_y" → [[lon, lat, zemin_m, boy_m, tac_r_m, bicim], ...]); biçim kodu görüntüleyicinin ağaç modelleri için
// (0 yuvarlak, 1 oval, 3 dar konik): veri setinde tür ya da taç biçimi yok, boy/taç oranından ve konumdan TEMSİLÎ seçilir.
export function sehirAgaclari(il) {
  if (_agac) return _agac;
  return (_agac = (async () => {
    const [{ parquetRead, asyncBufferFromUrl }, { compressors }] = await Promise.all([
      import("https://cdn.jsdelivr.net/npm/hyparquet@1.17.1/src/index.js"), import("https://cdn.jsdelivr.net/npm/hyparquet-compressors@1.1.5/+esm")]);  // veri seti ZSTD sıkıştırmalı
    const file = await asyncBufferFromUrl({ url: AGAC_SETI(il) });
    const S = {};
    await parquetRead({ file, compressors, columns: ["lon", "lat", "boy_m", "tac_cap_m", "rakim_m"], onChunk: c => {
      const a = S[c.columnName] ??= []; a.push([c.rowStart, c.columnData]); } });
    const sut = ad => { const p = S[ad].sort((a, b) => a[0] - b[0]); return p.length === 1 ? p[0][1] : p.flatMap(x => Array.from(x[1])); };
    const lon = sut("lon"), lat = sut("lat"), boy = sut("boy_m"), cap = sut("tac_cap_m"), rak = sut("rakim_m"), m = new Map();
    for (let i = 0; i < lon.length; i++) {
      const lo = lon[i], la = lat[i], x = Math.floor(((lo + 180) / 360) * N15);
      const y = Math.floor(((1 - Math.log(Math.tan((la * Math.PI) / 180) + 1 / Math.cos((la * Math.PI) / 180)) / Math.PI) / 2) * N15);
      const h = Number(boy[i]), r = Number(cap[i]) / 2, z = Number(rak[i]);
      const s = Math.abs(Math.sin(lo * 12.9898e4 + la * 78.233e4) * 43758.5453) % 1;
      const b = h >= 8 && h / Math.max(1, 2 * r) >= 2.2 ? 3 : s < 0.7 ? 0 : 1;
      const k = x + "_" + y; let l = m.get(k); if (!l) m.set(k, l = []); l.push([lo, la, z, h, r, b]);
    }
    return m;
  })());
}

// ---------- yer ve sokak adları
// Karo dosyası: { s: [[ad, sınıf, [lon, lat, lon, lat, ...]], ...], p: [[ad, tür, lon, lat, önem], ...] }
// sokak sınıfı: 0 ana (trunk/primary), 1 ikincil, 2 yerel, 3 yaya. Nokta türü: mahalle, semt, ilce, koy, cami, okul, hastane, park, istasyon, muze, ...
const STIL = `
#panel, #kutu, #atif, #canliNot, #bimKatman { z-index: 5; }
#etiketler { position: fixed; inset: 0; z-index: 1; pointer-events: none; overflow: hidden; font-family: system-ui, "Segoe UI", sans-serif; }
#etiketler div { position: absolute; left: 0; top: 0; white-space: nowrap; transform-origin: 0 0; will-change: transform;
  color: #3a3f47; text-shadow: 0 0 2px #fff, 0 0 2px #fff, 0 0 3px #fff, 0 0 4px rgba(255,255,255,.9); }
#etiketler .sokak { font-size: 11px; color: #4d535c; }
#etiketler .sokak.s0 { font-size: 12px; font-weight: 600; color: #3c4149; }
#etiketler .mahalle { font-size: 11px; letter-spacing: .14em; text-transform: uppercase; color: #5d6470; font-weight: 600; }
#etiketler .semt { font-size: 13px; letter-spacing: .12em; text-transform: uppercase; color: #4a515c; font-weight: 700; }
#etiketler .yer { font-size: 11.5px; color: #2f5d3a; font-weight: 600; }
#etiketler .yer i { display: inline-block; width: 7px; height: 7px; border-radius: 50%; margin-right: 4px; vertical-align: 1px; box-shadow: 0 0 0 1.5px #fff; }
body.gece #etiketler div { color: #e8ecf2; text-shadow: 0 0 3px #000, 0 0 4px rgba(0,0,0,.85); }
`;
const YER_RENK = { cami: "#2e8b57", ibadet: "#2e8b57", okul: "#2f6fd0", universite: "#2f6fd0", hastane: "#d23c3c", park: "#3d9a46", istasyon: "#8a4fc4",
  muze: "#b0761c", tarihi: "#b0761c", avm: "#c05a9a", stadyum: "#1d9aa0", belediye: "#e08a1e" };
const SEMT = new Set(["semt", "ilce", "kasaba"]), MAHALLE = new Set(["mahalle", "koy"]);
export function etiketKur({ THREE, KOK, il, M0, kx, ky, kamera, kot, r, sahne, V_EK = "" }) {
  // Örtme sınaması: sahnenin derinliği küçük bir hedefe çizilir (çeyrek saniyede bir), sokak ve yer adı binanın arkasındaysa gizlenir
  const DW = 256, dRT = r && sahne ? new THREE.WebGLRenderTarget(DW, DW) : null, dMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  const dPx = new Uint8Array(DW * DW * 4); let dZaman = 0, dVar = false;
  function derinlikGuncelle() {
    if (!dRT) return; const t = performance.now(); if (t - dZaman < 250) return; dZaman = t;
    const ob = sahne.overrideMaterial, sis = sahne.fog, ar = sahne.background, eski = r.getRenderTarget();
    const golge = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false;  // derinlik geçişi gölge haritasını yeniden çizmesin
    sahne.overrideMaterial = dMat; sahne.fog = null; sahne.background = null;
    r.setRenderTarget(dRT); r.setClearColor(0xffffff, 1); r.clear(); r.render(sahne, kamera);
    r.readRenderTargetPixels(dRT, 0, 0, DW, DW, dPx); r.setRenderTarget(eski);
    sahne.overrideMaterial = ob; sahne.fog = sis; sahne.background = ar; r.shadowMap.autoUpdate = golge; dVar = true;
  }
  const UN = [1 / (256 ** 3), 1 / (256 ** 2), 1 / 256, 1];  // RGBADepthPacking çözümü (three: unpackRGBAToDepth)
  function ortulu(nx, ny, nz) {  // nx, ny, nz: NDC
    if (!dVar) return false;
    const px = Math.min(DW - 1, Math.max(0, Math.floor((nx * 0.5 + 0.5) * DW))), py = Math.min(DW - 1, Math.max(0, Math.floor((ny * 0.5 + 0.5) * DW)));
    const i = 4 * (py * DW + px), d = (dPx[i] * UN[0] + dPx[i + 1] * UN[1] + dPx[i + 2] * UN[2] + dPx[i + 3] * UN[3]) / 255;
    return nz * 0.5 + 0.5 > d + 0.0008;
  }
  if (!document.getElementById("etiketStil")) { const s = document.createElement("style"); s.id = "etiketStil"; s.textContent = STIL; document.head.appendChild(s); }
  const kap = document.createElement("div"); kap.id = "etiketler"; document.body.appendChild(kap);
  const liste = karoListesi("etiket", il), karo = new Map(), havuz = [];
  let acik = true;
  const dunya = (lon, lat) => [(lon - M0[2]) * kx, -(lat - M0[3]) * ky];
  async function yukle(t) {
    const k = `${t[0]}_${t[1]}`; if (karo.has(k)) return; karo.set(k, null);
    const b = await ekDosya("zemin", il, `15_${k}.json`), l = b ? null : await liste; if (l && !l.has(k)) return;
    const j = b ? JSON.parse(new TextDecoder().decode(b)) : await fetch(`${KOK}/etiket/${il}/15_${k}.json${V_EK}`).then(r => (r.ok ? r.json() : null)).catch(() => null);
    if (!j || !karo.has(k)) return;
    const ogeler = [];
    for (const [ad, sinif, xy] of j.s || []) {  // sokak: en uzun parçanın ortası, yön parçadan
      let en = -1, ei = 0; const P = [];
      for (let i = 0; i < xy.length; i += 2) P.push(dunya(xy[i], xy[i + 1]));
      for (let i = 1; i < P.length; i++) { const d = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (d > en) { en = d; ei = i; } }
      if (en < 25) continue;
      const a = P[ei - 1], b = P[ei];
      ogeler.push({ ad, tur: "sokak", s: sinif, x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, dx: b[0] - a[0], dz: b[1] - a[1], onem: 3 - sinif, mesafe: [700, 520, 380, 260][sinif] ?? 300 });
    }
    for (const [ad, tur, lon, lat, onem] of j.p || []) {
      const [x, z] = dunya(lon, lat);
      const sinif = SEMT.has(tur) ? "semt" : MAHALLE.has(tur) ? "mahalle" : "yer";
      ogeler.push({ ad, tur, sinif, x, z, onem: sinif === "semt" ? 10 : sinif === "mahalle" ? 8 : 4 + (onem || 0),
        mesafe: sinif === "semt" ? 3200 : sinif === "mahalle" ? 1700 : 650 + 150 * (onem || 0) });
    }
    karo.set(k, ogeler);
  }
  function birak(t) { karo.delete(`${t[0]}_${t[1]}`); }
  const v = new THREE.Vector3(), v2 = new THREE.Vector3();
  function ciz(W, H) {
    let n = 0;
    if (acik) { derinlikGuncelle();
      const kp = kamera.position, aday = [];
      // yükseldikçe daha uzak adlar (Mapbox'taki yakınlaştırma düzeyi gibi): yer yüksekliği yüklü karoların ortalaması
      let zy = 0, zn = 0; for (const l of karo.values()) if (l) for (const o of l) if (o.y != null && !o.yDene) { zy += o.y; if (++zn > 200) break; }
      const olc = Math.min(4, Math.max(1, (kp.y - (zn ? zy / zn : 0)) / 130));
      for (const l of karo.values()) if (l) for (const o of l) {
        const d = Math.hypot(o.x - kp.x, o.z - kp.z), md = o.mesafe * (o.sinif === "semt" ? Math.sqrt(olc) : olc); if (d > md) continue;
        if (o.y == null || o.yDene) { const y = kot(o.x, o.z); if (y != null) { o.y = y; o.yDene = false; } else { o.y = o.y ?? 0; o.yDene = true; } }
        aday.push([o.onem * 1000 - d, o, d, md]);
      }
      aday.sort((a, b) => b[0] - a[0]);
      const kutular = [], adlar = new Set();
      for (const [, o, d, md] of aday) {
        if (n >= 90) break;
        if (adlar.has(o.ad)) continue;  // aynı ad ekranda bir kez
        v.set(o.x, o.y + (o.tur === "sokak" ? 1.5 : o.sinif === "yer" ? 6 : 30), o.z).project(kamera);
        if (v.z > 1 || v.x < -1.1 || v.x > 1.1 || v.y < -1.1 || v.y > 1.1) continue;
        if ((o.tur === "sokak" || o.sinif === "yer") && ortulu(v.x, v.y, v.z)) continue;  // binanın arkasında
        const sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H;
        let aci = 0;
        if (o.tur === "sokak") {
          v2.set(o.x + o.dx, o.y + 1.5, o.z + o.dz).project(kamera);
          aci = Math.atan2((-v2.y * 0.5 + 0.5) * H - sy, (v2.x * 0.5 + 0.5) * W - sx);
          if (aci > Math.PI / 2) aci -= Math.PI; if (aci < -Math.PI / 2) aci += Math.PI;
        }
        const g = (o.ad.length * (o.sinif === "semt" ? 10 : o.sinif === "mahalle" ? 9 : 6.3) + (o.sinif === "yer" ? 12 : 0)), h = o.sinif === "semt" ? 18 : 15;
        const c = Math.abs(Math.cos(aci)), s = Math.abs(Math.sin(aci)), gw = g * c + h * s, gh = g * s + h * c;
        const kt = [sx - gw / 2, sy - gh / 2, sx + gw / 2, sy + gh / 2];
        if (kt[0] < 2 || kt[2] > W - 2 || kt[1] < 2 || kt[3] > H - 2) continue;  // ekrandan taşan ad yok
        if (kutular.some(b => kt[0] < b[2] + 4 && kt[2] > b[0] - 4 && kt[1] < b[3] + 2 && kt[3] > b[1] - 2)) continue;
        kutular.push(kt); adlar.add(o.ad);
        let e = havuz[n]; if (!e) { e = havuz[n] = document.createElement("div"); kap.appendChild(e); }
        const sinif = o.tur === "sokak" ? `sokak s${o.s}` : o.sinif;
        if (e._k !== o) { e._k = o; e.className = sinif;
          if (o.sinif === "yer") { e.innerHTML = ""; const i = document.createElement("i"); i.style.background = YER_RENK[o.tur] || "#6b7480"; e.append(i, o.ad); }
          else e.textContent = o.ad; }
        const al = Math.max(0, Math.min(1, (md - d) / (md * 0.25)));
        e.style.opacity = al.toFixed(2); e.style.display = "";
        e.style.transform = `translate(${sx.toFixed(1)}px,${sy.toFixed(1)}px) rotate(${aci.toFixed(3)}rad) translate(-50%,-50%)`;
        n++;
      }
    }
    for (let i = n; i < havuz.length; i++) if (havuz[i].style.display !== "none") { havuz[i].style.display = "none"; havuz[i]._k = null; }
  }
  return { yukle, birak, ciz, gorunur(x) { acik = x; kap.hidden = !x; } };
}
export function zeminGoster(sc, acik) {
  sc.traverse(o => { const u = o.material?.userData?.zemin; if (u && u.uMaske.value.image && u.uMaske.value.image.width > 1) u.uMaskeVar.value = acik ? 1 : 0; });
}
