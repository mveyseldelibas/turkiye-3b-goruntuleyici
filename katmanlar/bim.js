// BIM katmanı: önemli yapıların türetilmiş IFC modellerini 3B şehirde yerinde gösterir.
// BIM layer: shows the derived IFC models of landmark buildings in place inside the 3D city.
//
//  - Uzakta: her yapının üstünde türüne göre renkli bir elmas ve zeminde halka (BIM olan yapı belli olsun).
//  - Yakında: kameranın baktığı yere en yakın yapıların IFC'si il ZIP'inden HTTP Range ile okunur (en çok ?bimn=8 yapı),
//    karodaki aynı bina gölgelendiricide kırpılır, model mavi ana hatla çizilir.
//  - Tıklayınca: ad, tür, kat (tahmin) ve kaynağı, kubbe/minare kaynağı, IFC eleman sayıları, katman aç/kapa ve kat kesiti.
//  - Yapı arama: 81 ilde ada göre; başka ildeki yapı seçilince sayfa o ille açılır.
// Adres: ?katman=bim  ·  ?bim=<yapı kimliği> (o yapıya git ve seç)  ·  ?bimn=8  ·  ?harita=<Türkiye haritası adresi>
import * as THREE from "three";
import * as W from "https://cdn.jsdelivr.net/npm/web-ifc@0.0.66/web-ifc-api.js";
import { BIM_ZIP, BIM_SAYFA, KOK, ILLER, ilAd } from "../src/ayarlar.js";
import { onemliYapilar, zipDosya, bimTablosu } from "../src/veri.js";
import { ifcCevir, yakinsama, anaHat, SINIF } from "../src/ifc3b.js";

const TUR_RENK = { ibadet: 0x2e7d6b, egitim: 0xe0a030, saglik: 0xd64545, kamu: 0x4a5bc4, spor: 0x8e44ad, ulasim: 0x6b7480 };  // Türkiye haritasıyla aynı
const TUR_AD = { ibadet: "ibadet", egitim: "eğitim", saglik: "sağlık", ulasim: "ulaşım", spor: "spor", kamu: "kamu" };
const KK_AD = { cami_kural: "cami kuralı: tek yüksek ibadet hacmi, 2 kat eşdeğeri (tahmin)", osm: "OpenStreetMap etiketi", model: "uydu modeli (tahmin)",
  eksi1: "uydu modeli − 1 kat (tahmin)", tip: "bina tipi ortancası (tahmin)", foto: "sokak fotoğrafından sayıldı" };
const DURUM_AD = { osm: "var (OSM kaydı)", temsili: "temsilî (kanıt yok, kurala göre eklendi)", var: "var (kanıtlı)", fotografta_yok: "fotoğrafta görülmedi (kesin değil)",
  bilinmiyor: "bilinmiyor" };
const ISARET_R = 3000, IFC_R = 520, IFC_KAM = 1600, KES_MAX = 16, KENAR_MAX = 4096;
const VURGU = 0x1f6feb, SECILI = 0xffb000;
const k = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

// ---- karodaki binayı kırpma: BIM modeli yüklü yapıların taban çokgeni (dünya x,z kenarları) bir dokuda
const KES = { tex: null, kutu: { value: Array.from({ length: KES_MAX }, () => new THREE.Vector4(1e9, 1e9, -1e9, -1e9)) },
  aralik: { value: Array.from({ length: KES_MAX }, () => new THREE.Vector2(0, 0)) }, n: { value: 0 } };
{ const d = new Float32Array(1024 * 4 * 4); KES.tex = { value: new THREE.DataTexture(d, 1024, 4, THREE.RGBAFormat, THREE.FloatType) }; KES.tex.value.needsUpdate = true; }
const KES_GLSL = `
uniform sampler2D bkKenar; uniform vec4 bkKutu[${KES_MAX}]; uniform vec2 bkAralik[${KES_MAX}]; uniform int bkN; varying vec3 vBkW;
bool bkIc(vec2 p) {
  for (int b = 0; b < ${KES_MAX}; b++) { if (b >= bkN) break; vec4 q = bkKutu[b];
    if (p.x < q.x || p.y < q.y || p.x > q.z || p.y > q.w) continue;
    int s = int(bkAralik[b].x), n = int(bkAralik[b].y); bool ic = false; float dm = 1e9;
    for (int i = 0; i < 512; i++) { if (i >= n) break; int j = s + i; vec4 e = texelFetch(bkKenar, ivec2(j - (j / 1024) * 1024, j / 1024), 0);
      vec2 a = e.xy, c = e.zw;
      if (((a.y > p.y) != (c.y > p.y)) && (p.x < (c.x - a.x) * (p.y - a.y) / (c.y - a.y) + a.x)) ic = !ic;
      vec2 pa = p - a, ba = c - a; float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); dm = min(dm, length(pa - ba * h)); }
    if (ic || dm < 0.45) return true; }
  return false; }`;
const yamali = new WeakSet();
function kirpmaEkle(m) {
  if (yamali.has(m)) return; yamali.add(m);
  const eski = m.onBeforeCompile, k0 = m.customProgramCacheKey.call(m);
  m.onBeforeCompile = (sh, r) => {
    eski?.call(m, sh, r);
    Object.assign(sh.uniforms, { bkKenar: KES.tex, bkKutu: KES.kutu, bkAralik: KES.aralik, bkN: KES.n });
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vBkW;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvBkW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + KES_GLSL)
      .replace("#include <clipping_planes_fragment>", "#include <clipping_planes_fragment>\nif (bkIc(vBkW.xz)) discard;");
  };
  m.customProgramCacheKey = () => k0 + "|bimkes";
  m.needsUpdate = true;
}
const KARO_BINA = /^(cephe_|cati_|parapet)/;

let api = null;
async function ifcApi() { if (api) return api; const a = new W.IfcAPI(); a.SetWasmPath("https://cdn.jsdelivr.net/npm/web-ifc@0.0.66/", true); await a.Init(); return api = a; }

// 81 il arama listesi: sayfanın yanındaki ya da veri kökündeki noktalar.json (hafif), yoksa veri setinin yapilar.parquet tablosu
let _arama = null;
async function noktalar() {
  for (const u of [new URL("noktalar.json", location.href).href, `${KOK}/noktalar.json`]) {
    try { const r = await fetch(u); if (r.ok) return await r.json(); } catch {} }
  return null;
}
function aramaListesi() {
  return _arama ??= (async () => {
    { const j = await noktalar(); if (j) {
      return j.n.map(s => ({ lon: s[0], lat: s[1], tur: j.tur[s[2]], il: j.iller[s[3]], bid: `${j.iller[s[3]].slice(0, 2)}-${String(s[4]).padStart(7, "0")}`, ad: s[5] || "", kat: s[6] })); } }
    return (await bimTablosu()).map(s => ({ lon: s.lon, lat: s.lat, tur: s.tur, il: s.il, bid: s.bid, ad: s.ad || "", kat: Number(s.kat) }));
  })();
}
const kucuk = s => s.toLocaleLowerCase("tr").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ı/g, "i");

export default {
  ad: "Önemli yapılar (IFC modeli)",
  acik: true,
  async kur(ctx) {
    const { sahne, kamera, kontrol, il, ll2dunya, Q, kutu } = ctx;
    const N = Math.max(1, Math.min(KES_MAX - 2, +(Q.get("bimn") || 8)));
    const tuval = document.querySelector("#sahne canvas") || document.querySelector("canvas");
    // görüntüleyicinin kendi iğneleri kapansın (bu katman onların yerine)
    const ig = document.querySelector('#katman input[data-k="onemli"]');
    const igKapat = () => { if (!window.hazir) return setTimeout(igKapat, 300); if (ig?.checked) { ig.checked = false; try { ig.onchange?.(); } catch (e) { console.warn(e); } } };
    igKapat();
    // ---- panel: durum ve arama
    kutu.innerHTML = `<div class="bimDurum" style="font-size:12px;color:#5b6675;margin:2px 0 4px">Yapı listesi yükleniyor…</div>
      <input class="bimAra" type="search" placeholder="Yapı ara (ad, 81 il)" style="width:100%;box-sizing:border-box;padding:4px 6px;border:1px solid #c9d2dc;border-radius:6px">
      <div class="bimSonuc" style="max-height:200px;overflow:auto;font-size:12px"></div>
      ${Q.get("harita") ? `<div style="margin-top:4px"><a href="${k(Q.get("harita"))}">← Türkiye haritası</a></div>` : ""}`;
    const durum = kutu.querySelector(".bimDurum");
    const liste = await onemliYapilar(il);
    const Y = liste.yapilar.filter(y => Number.isFinite(y.lon) && Number.isFinite(y.lat));
    durum.textContent = `${il.slice(3)}: ${Y.length.toLocaleString("tr")} yapı · yakındakilerin IFC modeli yüklenir`;
    const yer = y => ll2dunya(y.lon, y.lat, (y.taban ?? 0));
    for (const y of Y) y._p = yer(y);
    const taban0 = new Map(Y.map(y => [y, y._p.y]));

    // ---- uzak vurgu: elmas (instanced) + dikey çizgi + zemin halkası
    const grup = new THREE.Group(); grup.name = "bim"; sahne.add(grup);
    const elmasGeo = new THREE.OctahedronGeometry(1, 0); elmasGeo.scale(0.75, 1.25, 0.75);
    const elmas = new THREE.InstancedMesh(elmasGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.5 }), Y.length || 1);
    elmas.count = 0; elmas.frustumCulled = false; grup.add(elmas);
    const cizgi = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7 })); cizgi.frustumCulled = false; grup.add(cizgi);
    const halkaGeo = new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2);
    const halka = new THREE.InstancedMesh(halkaGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -4 }), Y.length || 1);
    halka.count = 0; halka.frustumCulled = false; halka.renderOrder = 2; grup.add(halka);
    let gorunen = [];  // elmas sırası → yapı
    const mt = new THREE.Matrix4(), q0 = new THREE.Quaternion(), s = new THREE.Vector3(), renk = new THREE.Color();
    function isaretKur(h) {
      gorunen = Y.filter(y => Math.hypot(y._p.x - h.x, y._p.z - h.z) < ISARET_R);
      gorunen.forEach(isaretKotu); const L = [], C = [];
      gorunen.forEach((y, i) => {
        renk.setHex(y === secili ? SECILI : (TUR_RENK[y.tur] ?? 0xe08a1e)); elmas.setColorAt(i, renk); halka.setColorAt(i, renk);
        const r0 = Math.sqrt((y.alan || 100) / Math.PI) + 3;
        const hr = yuklu.has(y.bid) ? 1e-4 : r0;  // modeli yüklü yapıda zemin halkası duvarı kesiyordu: gösterilmez
        mt.compose(new THREE.Vector3(y._p.x, y._p.y + 1.2, y._p.z), q0, s.set(hr, 1, hr)); halka.setMatrixAt(i, mt);
        const ust = y._p.y + (y.h ?? y.yukseklik ?? 10) + 2;
        L.push(y._p.x, ust, y._p.z, y._p.x, ust + 14, y._p.z); C.push(renk.r, renk.g, renk.b, renk.r, renk.g, renk.b); });
      elmas.count = halka.count = gorunen.length;
      if (elmas.instanceColor) elmas.instanceColor.needsUpdate = true; if (halka.instanceColor) halka.instanceColor.needsUpdate = true;
      halka.instanceMatrix.needsUpdate = true;
      cizgi.geometry.setAttribute("position", new THREE.Float32BufferAttribute(L, 3)); cizgi.geometry.setAttribute("color", new THREE.Float32BufferAttribute(C, 3));
      elmasBoyut(true);
    }
    let sonBoyut = 0;
    function elmasBoyut(zorla) {  // elmas ekranda okunur kalsın: uzaklıkla büyür
      const t = performance.now(); if (!zorla && t - sonBoyut < 150) return; sonBoyut = t;
      const kp = kamera.position;
      gorunen.forEach((y, i) => { const ust = y._p.y + (y.h ?? y.yukseklik ?? 10) + 2 + 18;
        const d = Math.hypot(y._p.x - kp.x, ust - kp.y, y._p.z - kp.z), b = Math.max(1.6, d * 0.009) * (y === secili ? 1.25 : 1);
        mt.compose(new THREE.Vector3(y._p.x, ust + b * 0.6, y._p.z), q0, s.set(b, b, b)); elmas.setMatrixAt(i, mt); });
      elmas.instanceMatrix.needsUpdate = true;
    }

    // ---- yakın: IFC modelleri
    const yuklu = new Map(), bekleyen = [], hatali = new Set(); let calisiyor = false, secili = null;
    const modelGrup = new THREE.Group(); grup.add(modelGrup);
    function kirpmaGuncelle() {
      const d = KES.tex.value.image.data; let j = 0, b = 0;
      for (const m of yuklu.values()) { if (b >= KES_MAX) break; const e = m.dunyaKenar; if (!e.length || j + e.length > KENAR_MAX) continue;
        let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
        e.forEach((q, i) => { d.set(q, (j + i) * 4); x0 = Math.min(x0, q[0], q[2]); z0 = Math.min(z0, q[1], q[3]); x1 = Math.max(x1, q[0], q[2]); z1 = Math.max(z1, q[1], q[3]); });
        KES.kutu.value[b].set(x0 - 0.6, z0 - 0.6, x1 + 0.6, z1 + 0.6); KES.aralik.value[b].set(j, e.length); j += e.length; b++; }
      KES.n.value = b; KES.tex.value.needsUpdate = true; karoYama();
    }
    function karoYama() { sahne.traverse(o => { if (o.isMesh && o.material && KARO_BINA.test(o.material.name || "")) kirpmaEkle(o.material); }); }
    async function yukle(y) {
      const veri = await zipDosya(BIM_ZIP(il), `${il}/${y.bid}.ifc`);
      const m = ifcCevir(W, await ifcApi(), veri);
      const lon0 = m.lon0 ?? y.lon, lat0 = m.lat0 ?? y.lat;
      m.grup.position.copy(ll2dunya(lon0, lat0, y.taban ?? 0));
      m.grup.rotation.y = -yakinsama(lon0, lat0, m.dilim);
      m.hat = anaHat(m.nesneler, VURGU, 0.5); m.hat.children.forEach(e => e.userData.m0 = e.material); m.grup.add(m.hat);
      m.grup.updateMatrixWorld(true);
      const v = new THREE.Vector3(), w = new THREE.Vector3();
      m.dunyaKenar = m.kenarlar.map(([a, b_, c, d]) => { v.set(a, 0, b_).applyMatrix4(m.grup.matrixWorld); w.set(c, 0, d).applyMatrix4(m.grup.matrixWorld); return [v.x, v.z, w.x, w.z]; });
      m.y = y; m.grup.userData.bim = y; m.nesneler.forEach(o => o.userData.bim = y);
      return m;
    }
    // Zemine oturtma: model, şehir karolarındaki binalarla aynı kuralla (src/arazi.js) giriş katı çevresindeki en yüksek zemine
    // gelecek biçimde konur; eğimde açıkta kalan alt kısım taş subasmanla kapanır. IFC dosyasındaki kot değişmez.
    const SUBASMAN = new THREE.MeshStandardMaterial({ color: 0x9a948a, roughness: 0.95, side: THREE.DoubleSide, flatShading: true });
    function oturtModel(m) {
      let en = -Infinity, al = Infinity;
      for (const [x0, z0, x1, z1] of m.dunyaKenar) { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 6));
        for (let i = 0; i < n; i++) { const y = ctx.zeminKot(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n); if (y == null) continue; en = Math.max(en, y); al = Math.min(al, y); } }
      if (en === -Infinity) return; const ust = en + 0.45; if (m.zemin === ust) return; m.zemin = ust;
      m.grup.position.y = ust; m.y._p.y = ust; m.y._otur = true;
      if (m.etek) { modelGrup.remove(m.etek); m.etek.geometry.dispose(); }
      const V = []; for (const [x0, z0, x1, z1] of m.dunyaKenar) V.push(x0, ust + 0.02, z0, x1, ust + 0.02, z1, x1, al - 1, z1, x0, ust + 0.02, z0, x1, al - 1, z1, x0, al - 1, z0);
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(V, 3)); g.computeVertexNormals();
      m.etek = new THREE.Mesh(g, SUBASMAN); m.etek.castShadow = m.etek.receiveShadow = true; modelGrup.add(m.etek);
    }
    function isaretKotu(y) { if (y._otur) return; const z = ctx.zeminKot?.(y._p.x, y._p.z); y._p.y = z == null ? taban0.get(y) : z + 0.45; }
    function birak(bid) { const m = yuklu.get(bid); if (!m) return; modelGrup.remove(m.grup); if (m.etek) { modelGrup.remove(m.etek); m.etek.geometry.dispose(); }
      m.grup.traverse(o => { if (o.geometry) o.geometry.dispose(); }); yuklu.delete(bid); }
    async function isle() {
      if (calisiyor) return; calisiyor = true;
      try {
        while (bekleyen.length) { const y = bekleyen.shift(); if (yuklu.has(y.bid) || hatali.has(y.bid)) continue;
          durum.textContent = `IFC okunuyor: ${y.ad || TUR_AD[y.tur] || "yapı"}…`;
          try { const m = await yukle(y); yuklu.set(y.bid, m); modelGrup.add(m.grup); oturtModel(m); kirpmaGuncelle(); isaretKur(kontrol.target);
            if (secili === y) seciliModel(); }
          catch (e) { hatali.add(y.bid); console.warn("IFC", y.bid, e); }
          window.ciz?.(); }
        durum.textContent = `${Y.length.toLocaleString("tr")} yapı · ${yuklu.size} model sahnede`;
      } finally { calisiyor = false; }
    }
    function ifcSec(h) {
      const kd = kamera.position.distanceTo(kontrol.target);
      const aday = kd > IFC_KAM ? [] : Y.map(y => [y, Math.hypot(y._p.x - h.x, y._p.z - h.z)]).filter(([, d]) => d < IFC_R).sort((a, b) => a[1] - b[1]).slice(0, N).map(([y]) => y);
      if (secili && !aday.includes(secili)) aday.unshift(secili);
      const set = new Set(aday.map(y => y.bid));
      let birakildi = false;
      for (const bid of [...yuklu.keys()]) if (!set.has(bid) && yuklu.size > N) { birak(bid); birakildi = true; }
      bekleyen.length = 0; for (const y of aday) if (!yuklu.has(y.bid) && !hatali.has(y.bid)) bekleyen.push(y);
      if (birakildi) kirpmaGuncelle(); else karoYama();
      isle();
    }

    // ---- detay paneli
    const stil = document.createElement("style");
    stil.textContent = `#bimPanel{position:fixed;right:12px;top:12px;width:320px;max-height:calc(100vh - 24px);overflow:auto;background:#ffffffee;border-radius:10px;
      box-shadow:0 2px 12px #0003;padding:10px 12px;font:13px/1.45 system-ui,sans-serif;color:#1c2430;z-index:20}
      #bimPanel h3{margin:0 0 2px;font-size:15px} #bimPanel .et{display:inline-block;font-size:11px;padding:1px 6px;border-radius:9px;margin:1px 2px 1px 0;background:#eef2f6}
      #bimPanel .et.t{background:#fff1d6;color:#7a4b00} #bimPanel .et.o{background:#e3f4e8;color:#1d6b3a} #bimPanel table{border-collapse:collapse;width:100%;font-size:12.5px;margin-top:6px}
      #bimPanel td{border-top:1px solid #e3e8ee;padding:3px 4px;vertical-align:top} #bimPanel td:first-child{color:#5b6675;width:42%}
      #bimPanel button{margin:6px 6px 0 0;padding:5px 9px;border:0;border-radius:6px;background:#1f6feb;color:#fff;cursor:pointer;font:inherit}
      #bimPanel button.ik{background:#e9eef4;color:#1c2430} #bimPanel .uy{font-size:11.5px;color:#8a5a00;margin-top:6px}
      #bimPanel .lej label{display:flex;align-items:center;gap:6px;margin:1px 0;cursor:pointer;font-size:12.5px} #bimPanel .lej span{width:11px;height:11px;border-radius:3px;display:inline-block}
      #bimPanel .kapat{position:absolute;right:10px;top:6px;color:#5b6675;text-decoration:none;font-size:18px}
      @media (max-width:700px){#bimPanel{left:10px;right:10px;top:auto;bottom:10px;width:auto;max-height:45vh}}`;
    document.head.append(stil);
    const panel = document.createElement("div"); panel.id = "bimPanel"; panel.hidden = true; document.body.append(panel);
    function seciliModel() {  // seçili yapının modeli: sarı ana hat, katman ve kat kesiti
      for (const m of yuklu.values()) { const sec = m.y === secili; m.hat.children.forEach(e => e.material = sec ? SARI_HAT : e.userData.m0); }
      const m = secili && yuklu.get(secili.bid), yer_ = panel.querySelector(".model"); if (!yer_) return;
      if (!m) { yer_.innerHTML = `<div style="color:#5b6675;font-size:12px;margin-top:6px">Model yükleniyor…</div>`; return; }
      yer_.innerHTML = `<details${innerWidth > 700 ? " open" : ""} style="margin-top:6px"><summary style="cursor:pointer;color:#1f6feb">Katmanlar ve kat kesiti</summary>
        <div class="lej">${Object.keys(m.say).map(s_ => `<label><input type="checkbox" data-s="${s_}" checked><span style="background:${m.lejRenk[s_] ?? "#" + (SINIF[s_]?.[1] ?? 0xcccccc).toString(16).padStart(6, "0")}"></span>${k((SINIF[s_] || [s_])[0])} (${m.say[s_]})</label>`).join("")}</div>
        <div style="margin-top:4px;font-size:12.5px">Kat: <b class="katAd">tümü</b><input class="kat" type="range" min="0" max="${m.katlar.length}" value="${m.katlar.length}" style="width:100%"></div></details>`;
      const gor = () => { const kv = +yer_.querySelector(".kat").value, ks = kv >= m.katlar.length ? -1 : kv;
        yer_.querySelector(".katAd").textContent = ks < 0 ? "tümü" : `${m.katlar[ks].ad} ve altı`;
        const ac = new Set([...yer_.querySelectorAll("[data-s]")].filter(i => i.checked).map(i => i.dataset.s));
        m.nesneler.forEach(o => o.visible = ac.has(o.userData.sinif) && (ks < 0 || o.userData.kat <= ks));
        m.hat.children.forEach(e => e.visible = ac.has(e.userData.sinif) && (ks < 0 || e.userData.kat <= ks)); window.ciz?.(); };
      yer_.querySelectorAll("input").forEach(i => i.oninput = gor);
    }
    const SARI_HAT = new THREE.LineBasicMaterial({ color: SECILI, transparent: true, opacity: 0.95, depthWrite: false });
    function sec(y, git) {
      secili = y; isaretKur(kontrol.target);
      if (!y) { panel.hidden = true; seciliModel(); return; }
      const et = [];
      et.push(`<span class="et">${k(TUR_AD[y.tur] ?? y.tur)}</span>`);
      if (y.osm_building) et.push(`<span class="et o">OSM: ${k(y.osm_building)}</span>`);
      et.push(`<span class="et t">kat: ${k(y.kk === "osm" ? "OSM" : y.kk === "foto" ? "fotoğraf" : "tahmin")}</span>`, `<span class="et t">renk ve ayrıntı temsilî</span>`);
      const satir = [["Kat", `${y.kat} <small>(${k(KK_AD[y.kk] ?? y.kk ?? "tahmin")})</small>`], ["Yükseklik", `${y.h ?? y.yukseklik} m (kattan)`],
        ["Taban alanı", `${(y.alan ?? 0).toLocaleString("tr")} m² (Microsoft/OSM tabanı)`]];
      if (y.tur === "ibadet" && (y.kd || y.md)) satir.push(["Kubbe", k(DURUM_AD[y.kd] ?? y.kd ?? "bilinmiyor")], ["Minare", `${y.minare ? y.minare + " adet, " : ""}${k(DURUM_AD[y.md] ?? y.md ?? "bilinmiyor")}`]);
      if (y.duvar != null) satir.push(["IFC elemanları", `${y.duvar} duvar · ${y.pencere} pencere · ${y.kapi} kapı · ${y.doseme} döşeme`]);
      satir.push(["Yapı kimliği", k(y.bid)], ["IFC dosyası", `<a href="${BIM_SAYFA}" target="_blank" rel="noopener">ifc_${k(il)}.zip</a> içinde ${k(y.bid)}.ifc`]);
      panel.innerHTML = `<a href="#" class="kapat" aria-label="Kapat">×</a><h3>${k(y.ad || "Adsız " + (TUR_AD[y.tur] ?? "yapı"))}</h3>${et.join("")}
        <table>${satir.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join("")}</table>
        <div class="model"></div>
        <button class="bimAc">Ayrıntılı IFC (eleman bilgisi)</button><button class="ik git">Yakınlaş</button><button class="ik ifcIndir">IFC indir${y.kb ? ` (${y.kb} KB)` : ""}</button>
        <div class="uy">${k(String(liste.uyari || "").replace(/ölçülmüş BIM/g, "ölçülmüş bir yapı modeli"))}</div>`;  // veri metni eski adla
      panel.hidden = false;
      panel.querySelector(".kapat").onclick = e => { e.preventDefault(); sec(null); };
      panel.querySelector(".git").onclick = () => git_(y);
      // 15.12: yalnız bu yapının IFC'si il ZIP'inden HTTP Range ile alınıp indirilir (il arşivinin tamamı gerekmez)
      panel.querySelector(".ifcIndir").onclick = async e => { const b = e.currentTarget, ad0 = b.textContent; b.disabled = true; b.textContent = "Hazırlanıyor…";
        try { const v = await zipDosya(BIM_ZIP(il), `${il}/${y.bid}.ifc`), u = URL.createObjectURL(new Blob([v], { type: "application/x-step" }));
          const a = Object.assign(document.createElement("a"), { href: u, download: `${y.bid}.ifc` }); document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(u), 60000); b.textContent = ad0; }
        catch (x) { b.textContent = "İndirilemedi"; console.warn(x); } finally { b.disabled = false; } };
      panel.querySelector(".bimAc").onclick = () => { const c = document.getElementById("bimCerceve");
        const q = new URLSearchParams({ il, bid: y.bid }); if (Q.get("kok")) q.set("kok", Q.get("kok"));
        if (c) { c.src = `bim.html?${q}`; document.getElementById("bimKatman").hidden = false; } else open(`bim.html?${q}`, "_blank"); };
      seciliModel();
      if (git) git_(y);
      ifcSec(kontrol.target);
    }
    function git_(y) {
      const H = Math.max(18, (y.h ?? 12)), d = Math.max(70, Math.sqrt(y.alan || 400) * 2.2 + H * 1.6) * Math.min(2.2, Math.max(1, 1.1 / kamera.aspect));  // dar (telefon) ekranda daha uzaktan
      const yon = kamera.position.clone().sub(kontrol.target).setY(0); if (yon.lengthSq() < 1) yon.set(1, 0, 1); yon.normalize();
      kontrol.target.set(y._p.x, y._p.y + H * 0.4, y._p.z);
      kamera.position.set(y._p.x + yon.x * d, y._p.y + H * 0.4 + d * 0.55, y._p.z + yon.z * d); kontrol.update();
      window.guncelle?.(); isaretKur(kontrol.target); ifcSec(kontrol.target);
    }

    // ---- tıklama
    const isin = new THREE.Raycaster(), fare = new THREE.Vector2(); let bas = null;
    tuval?.addEventListener("pointerdown", e => bas = [e.clientX, e.clientY]);
    tuval?.addEventListener("pointerup", e => {
      if (!bas || Math.hypot(e.clientX - bas[0], e.clientY - bas[1]) > 5 || !grup.visible) return;
      const r = tuval.getBoundingClientRect(); fare.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); isin.setFromCamera(fare, kamera);
      const v = isin.intersectObjects([elmas, ...[...yuklu.values()].flatMap(m => m.nesneler)], false)[0];
      if (!v) return;
      const y = v.object === elmas ? gorunen[v.instanceId] : v.object.userData.bim; if (y) sec(y);
    });

    // ---- arama
    const ara = kutu.querySelector(".bimAra"), sonuc = kutu.querySelector(".bimSonuc");
    let zam = null;
    ara.oninput = () => { clearTimeout(zam); zam = setTimeout(async () => {
      const s_ = kucuk(ara.value.trim()); if (s_.length < 3) { sonuc.innerHTML = ""; return; }
      sonuc.textContent = "aranıyor…";
      const L = await aramaListesi(), bul = [];
      for (const y of L) { if (y.ad && kucuk(y.ad).includes(s_)) { bul.push(y); if (bul.length >= 40) break; } }
      bul.sort((a, b) => (b.il === il) - (a.il === il));
      sonuc.innerHTML = bul.length ? bul.slice(0, 25).map((y, i) => `<div data-i="${i}" style="padding:3px 2px;border-top:1px solid #eef1f4;cursor:pointer">${k(y.ad)} <small style="color:#5b6675">· ${k(ilAd(y.il))}</small></div>`).join("") : "bulunamadı";
      sonuc.querySelectorAll("[data-i]").forEach(d => d.onclick = () => { const y = bul[+d.dataset.i];
        if (y.il === il) { const yy = Y.find(z => z.bid === y.bid); if (yy) sec(yy, true); return; }
        const q = new URLSearchParams(location.search); ["x", "y", "lon", "lat"].forEach(a => q.delete(a));
        q.set("il", y.il.slice(0, 2)); q.set("bim", y.bid); q.set("lon", y.lon); q.set("lat", y.lat); location.search = q.toString(); }); }, 250); };

    // ---- başlangıç: ?bim=<kimlik>
    const ilk = Q.get("bim") && Y.find(y => y.bid === Q.get("bim"));
    isaretKur(kontrol.target);
    if (ilk) sec(ilk, true);
    window.BIM3B = { Y, yuklu, sec, git: git_, KES };
    return {
      gorunur(a) { grup.visible = a; KES.n.value = a ? KES.n.value : 0; if (a) kirpmaGuncelle(); else panel.hidden = true; },
      guncelle(h) { for (const m of yuklu.values()) oturtModel(m); isaretKur(h); ifcSec(h); },
      kare() { elmasBoyut(false); },
    };
  },
};
