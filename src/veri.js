// Veri erişimi / data access.
// - Space'te dosyası olan iller (karo dizini idx/<il>.json, karolar tiles/<il>/15_x_y.glb) tek tek dosyadan okunur.
// - Öteki illerde karolar HF veri setindeki il ZIP'inden HTTP Range ile okunur: önce ZIP'in merkez dizini (karo listesi),
//   sonra yalnız gereken karonun baytları. Karo konumu adından (z15 x/y), yüksekliği GLB'nin içindeki origin_elev_m'den gelir.
import { KOK, KATALOG_API, KARO_ZIP, BIM_TABLO, EK_KOK } from "./ayarlar.js";

// ---------- katalog: hangi ilde hangi katmanın dosyası var
const KLASOR = { idx: "idx", yollar: "veri/yollar", yollar6: "veri/yollar6", agac: "agac", ag: "ag", onemli: "onemli", trafik: "trafik" };
let _katalog = null;
// { idx: Set(il), yollar: Set, ... } ya da null (bilinmiyor: dosyalar denenir)
export function katalog() {
  if (_katalog) return _katalog;
  if (!KATALOG_API) return (_katalog = Promise.resolve(null));
  const il = p => p.split("/").pop().replace(/\.(json|bin)$/, "");
  return (_katalog = Promise.all(Object.entries(KLASOR).map(([k, d]) =>
    fetch(`${KATALOG_API}/${d}`).then(r => (r.ok ? r.json() : [])).then(l => [k, new Set(l.map(x => il(x.path)).filter(s => /^\d\d_/.test(s)))])))
    .then(Object.fromEntries).catch(() => null));
}
// katalog yoksa true (dene), varsa ilin o katmanda olup olmadığı
export async function var_(katman, il) { const k = await katalog(); return !k || !k[katman] || k[katman].has(il); }
// HF dosya listesi (1000'den uzunsa Link başlığıyla sonraki sayfa)
async function listele(url) {
  const hepsi = [];
  while (url) { const r = await fetch(url); if (!r.ok) break; hepsi.push(...(await r.json()));
    url = (r.headers.get("link") || "").match(/<([^>]+)>;\s*rel="next"/)?.[1] || null; }
  return hepsi;
}
// Bir katman klasöründe dosyası olan karolar: Set("x_y"); katalog yoksa null (her karo denenir)
const _karolar = new Map();
export function karoListesi(klasor, il) {
  if (!KATALOG_API) return Promise.resolve(null);
  const k = `${klasor}/${il}`;
  if (!_karolar.has(k)) _karolar.set(k, listele(`${KATALOG_API}/${k}`)
    .then(l => new Set(l.map(x => x.path.match(/15_(\d+_\d+)\./)?.[1]).filter(Boolean))).catch(() => null));
  return _karolar.get(k);
}

// ---------- z15 karo matematiği (web mercator)
const N15 = 2 ** 15;
const lon = x => (x / N15) * 360 - 180;
const lat = y => (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / N15))) * 180) / Math.PI;
export const karoMerkez = (x, y) => [lon(x + 0.5), (lat(y) + lat(y + 1)) / 2];
export const lonlatKaro = (lo, la) => [Math.floor(((lo + 180) / 360) * N15),
  Math.floor(((1 - Math.log(Math.tan((la * Math.PI) / 180) + 1 / Math.cos((la * Math.PI) / 180)) / Math.PI) / 2) * N15)];

// ---------- ZIP (HTTP Range)
async function aralik(url, bas, son) {
  const r = await fetch(url, { headers: { Range: son == null ? `bytes=${bas}` : `bytes=${bas}-${son}` } });
  if (r.status !== 206 && r.status !== 200) throw new Error(`HTTP ${r.status}: ${url}`);
  return new DataView(await r.arrayBuffer());
}
const _zip = new Map();
// ZIP merkez dizini → Map(ad → { yontem, boy, sikisik, ofset })
export function zipDizini(url) {
  if (_zip.has(url)) return _zip.get(url);
  const p = (async () => {
    const son = await aralik(url, "-65558");
    let e = -1; for (let i = son.byteLength - 22; i >= 0; i--) if (son.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error("ZIP sonu bulunamadı");
    let cdBoy = son.getUint32(e + 12, true), cdOff = son.getUint32(e + 16, true);
    if (cdOff === 0xffffffff || son.getUint16(e + 10, true) === 0xffff) {  // ZIP64
      const l = e - 20; if (l < 0 || son.getUint32(l, true) !== 0x07064b50) throw new Error("ZIP64 bulucusu yok");
      const z = await aralik(url, Number(son.getBigUint64(l + 8, true)), Number(son.getBigUint64(l + 8, true)) + 55);
      cdBoy = Number(z.getBigUint64(40, true)); cdOff = Number(z.getBigUint64(48, true));
    }
    const cd = await aralik(url, cdOff, cdOff + cdBoy - 1), td = new TextDecoder(), m = new Map();
    for (let i = 0; i + 46 <= cd.byteLength;) {
      if (cd.getUint32(i, true) !== 0x02014b50) break;
      const nl = cd.getUint16(i + 28, true), xl = cd.getUint16(i + 30, true), cl = cd.getUint16(i + 32, true);
      m.set(td.decode(new Uint8Array(cd.buffer, cd.byteOffset + i + 46, nl)),
        { yontem: cd.getUint16(i + 10, true), sikisik: cd.getUint32(i + 20, true), boy: cd.getUint32(i + 24, true), ofset: cd.getUint32(i + 42, true) });
      i += 46 + nl + xl + cl;
    }
    return m;
  })();
  p.catch(() => _zip.delete(url)); _zip.set(url, p); return p;
}
// ZIP'ten tek dosya (yerel başlığın ek alanı için 1 KB pay bırakılır)
export async function zipDosya(url, ad) {
  const g = (await zipDizini(url)).get(ad); if (!g) throw new Error("ZIP içinde yok: " + ad);
  const lh = await aralik(url, g.ofset, g.ofset + 30 + ad.length + 1024 + g.sikisik);
  const bas = 30 + lh.getUint16(26, true) + lh.getUint16(28, true), ham = new Uint8Array(lh.buffer, lh.byteOffset + bas, g.sikisik);
  if (g.yontem === 0) return ham.slice().buffer;
  return new Response(new Blob([ham]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer();
}

// ---------- ek veri ZIP'leri: yol/<il>.zip (ayrıntılı yol GLB), zemin/<il>.zip (maske PNG, adlar JSON, arazi.bin)
// ekDosya → ArrayBuffer; ZIP ya da dosya yoksa null (görüntüleyici eski kaynağa düşer)
export const ekVar = (tur, il) => zipDizini(`${EK_KOK}/${tur}/${il}.zip`).then(m => m, () => null);
const _ekYok = new Set();
export async function ekDosya(tur, il, ad) {
  const url = `${EK_KOK}/${tur}/${il}.zip`; if (_ekYok.has(url)) return null;
  let m; try { m = await zipDizini(url); } catch { _ekYok.add(url); return null; }
  return m.has(`${il}/${ad}`) ? zipDosya(url, `${il}/${ad}`) : null;
}

// ---------- karo dizini: { t: [[x, y, lon, lat, kot|null, bina|null, glbBoyu|null, kaynak], ...], kaynak }
// Tam liste il ZIP'inin merkez dizininden gelir. Space'te dizini olan illerde (yalnız şehir merkezleri) o karolar
// Space'ten, kalanlar ZIP'ten okunur. Kot ve bina sayısı ZIP karolarında karo açılınca GLB'den doldurulur.
export async function karoDizini(il) {
  const [sp, zp] = await Promise.all([
    var_("idx", il).then(v => (v ? fetch(`${KOK}/idx/${il}.json`).then(r => (r.ok ? r.json() : null)) : null)).catch(() => null),
    zipDizini(KARO_ZIP(il)).catch(e => { console.warn("ZIP dizini okunamadı", il, e); return null; }),
  ]);
  const t = new Map();
  if (zp) for (const [ad, g] of zp) { const m = ad.match(/15_(\d+)_(\d+)\.glb$/); if (!m) continue;
    const x = +m[1], y = +m[2]; t.set(`${x}_${y}`, [x, y, ...karoMerkez(x, y), null, null, g.boy, "zip"]); }
  if (sp) for (const s of sp.t) t.set(`${s[0]}_${s[1]}`, [...s.slice(0, 6), t.get(`${s[0]}_${s[1]}`)?.[6] ?? null, "space"]);
  if (!t.size) throw new Error("karo listesi yok (Space dizini ve il ZIP'i okunamadı)");
  return { il, t: [...t.values()], kaynak: sp ? (zp ? "space+zip" : "space") : "zip" };
}
// karonun GLB baytları
export async function karoAl(il, t, ek = "") {
  if (t[7] === "space") {
    const r = await fetch(`${KOK}/tiles/${il}/15_${t[0]}_${t[1]}.glb${ek}`).catch(() => null);
    if (r && r.ok) return r.arrayBuffer();
  }
  return zipDosya(KARO_ZIP(il), `${il}/15_${t[0]}_${t[1]}.glb`);
}

// ---------- önemli yapılar: Space'te il dosyası varsa o, yoksa veri setindeki bütün yapıların tablosu (parquet)
export const ONEMLI_UYARI = "TÜRETİLMİŞ MODEL: taban alanı (Microsoft/OSM, ODbL) + model tahmini kat ve çatıdan kurallı üretildi; ölçülmüş BIM değildir. " +
  "Yapı denetimi, imar, afet ya da mühendislik kararı için kullanılamaz.";
let _tablo = null;
export async function bimTablosu() {
  if (_tablo) return _tablo;
  return (_tablo = (async () => {
    const { parquetReadObjects } = await import("https://cdn.jsdelivr.net/npm/hyparquet@1.17.1/src/index.js");
    const buf = await fetch(BIM_TABLO).then(r => { if (!r.ok) throw new Error("BIM tablosu " + r.status); return r.arrayBuffer(); });
    return parquetReadObjects({ file: buf });
  })());
}
export async function onemliYapilar(il) {
  if (await var_("onemli", il)) {
    const r = await fetch(`${KOK}/onemli/${il}.json`).catch(() => null);
    if (r && r.ok) { const j = await r.json(); return { uyari: j.uyari || ONEMLI_UYARI, yapilar: j.yapilar, kaynak: "space" }; }
  }
  const yapilar = (await bimTablosu()).filter(s => s.il === il).map(tabloKaydi);
  return { uyari: ONEMLI_UYARI, yapilar, kaynak: "tablo" };
}
// yapilar.parquet sütunları → görüntüleyicinin alan adları (Space il dosyalarıyla aynı)
const n = v => (typeof v === "bigint" ? Number(v) : v);
const tabloKaydi = s => ({
  bid: s.bid, ad: s.ad || "", isimli: s.adli, tur: s.tur, osm_building: s.osm_building, kat: n(s.kat), kk: s.kat_kaynagi,
  yukseklik: s.yukseklik_m, h: s.yukseklik_m, alan: n(s.taban_alan_m2), lon: s.lon, lat: s.lat, taban: s.taban_kotu_m, tile: s.karo_z15,
  kb: n(s.ifc_kb), kubbe: n(s.kubbe), minare: n(s.minare), kd: s.kubbe_durum, md: s.minare_durum, surum: n(s.uretim_surumu),
  duvar: n(s.duvar), pencere: n(s.pencere), kapi: n(s.kapi), doseme: n(s.doseme),
});
