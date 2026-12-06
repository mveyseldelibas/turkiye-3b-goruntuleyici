// Trafik olayları katmanı (yalnız İstanbul): İBB Ulaşım Yönetim Merkezi Trafik Duyuruları Verisi (İBB Açık Veri Lisansı).
// İğneler: son 30 günün kaza, arıza, yol çalışması ve kapama duyuruları (gerçek kayıt, konumu İBB'nin verdiği nokta).
// Kara noktalar: 2024'ten bu yana kaza duyurularının ~150 m hücre sayımı. Sayımdır, risk oranı değil (yoğun yolda daha çok kaza bildirilir).
import * as THREE from "three";

export const TUR_RENK = [0xe53935, 0xfb8c00, 0xfdd835, 0x8e24aa, 0x1e88e5];

export async function olayKur({ sahne, ll2dunya, kot, kok = "" }) {
  const D = await (await fetch(kok + "trafik/34_Istanbul_olay.json")).json(), N = D.nokta, KN = D.kara;
  const nN = N.lon.length, nK = KN.lon.length, R = 9000;
  // iğne: ince gövde + baş; can kaybı / yaralanmalı kazada baş büyük
  const govdeG = new THREE.CylinderGeometry(0.9, 0.9, 1, 6).translate(0, 0.5, 0), basG = new THREE.SphereGeometry(1, 12, 8);
  const mat = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
  const govde = new THREE.InstancedMesh(govdeG, mat, nN), bas = new THREE.InstancedMesh(basG, mat, nN);
  // kara nokta: yarı saydam silindir, yükseklik √sayı ile
  const karaG = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0);
  const karaM = new THREE.MeshBasicMaterial({ color: 0xc62828, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false });
  const kapakM = new THREE.MeshBasicMaterial({ color: 0xff5252, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, fog: false });
  const kara = new THREE.InstancedMesh(karaG, karaM, nK), kapak = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), kapakM, nK);
  for (const m of [govde, bas, kara, kapak]) { m.frustumCulled = false; m.renderOrder = 4; sahne.add(m); }
  const c = new THREE.Color();
  for (let i = 0; i < nN; i++) { c.setHex(TUR_RENK[N.tur[i]]); govde.setColorAt(i, c); bas.setColorAt(i, c); }
  const nMax = Math.max(...KN.n);
  for (let i = 0; i < nK; i++) { const t = Math.min(1, KN.n[i] / 60); c.setRGB(0.75 + 0.25 * t, 0.35 * (1 - t), 0.25 * (1 - t)); kapak.setColorAt(i, c); }
  const yerN = new Float32Array(nN * 3), yerK = new Float32Array(nK * 3), mt = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
  let merkez = new THREE.Vector3(1e9, 0, 0), gorN = false, gorK = false, olcek = 1;

  function yerlestir(h) {
    merkez.copy(h); let gizli = 0;
    const koy = (lon, lat, dizi, i) => { const w = ll2dunya(lon, lat, 0); const dx = w.x - h.x, dz = w.z - h.z;
      if (dx * dx + dz * dz > R * R) { dizi[3 * i + 1] = NaN; return false; }
      const y = kot(w.x, w.z); dizi[3 * i] = w.x; dizi[3 * i + 1] = y == null ? (h.y || 0) : y; dizi[3 * i + 2] = w.z; if (y == null) gizli++; return true; };
    for (let i = 0; i < nN; i++) koy(N.lon[i], N.lat[i], yerN, i);
    for (let i = 0; i < nK; i++) koy(KN.lon[i], KN.lat[i], yerK, i);
    boyut(); return gizli;
  }
  // kamera uzaklaştıkça iğneler büyür (uzaktan da seçilsin)
  function boyut() {
    for (let i = 0; i < nN; i++) { const y = yerN[3 * i + 1]; if (Number.isNaN(y)) { mt.makeScale(0, 0, 0); govde.setMatrixAt(i, mt); bas.setMatrixAt(i, mt); continue; }
      const H = 16 * olcek, B = (N.tur[i] === 0 && N.alt[i] >= 2 && N.alt[i] !== 3 ? 5.5 : 3.8) * olcek;
      p.set(yerN[3 * i], y, yerN[3 * i + 2]); mt.compose(p, q, s.set(olcek, H, olcek)); govde.setMatrixAt(i, mt);
      p.y += H + B * 0.6; mt.compose(p, q, s.set(B, B, B)); bas.setMatrixAt(i, mt); }
    for (let i = 0; i < nK; i++) { const y = yerK[3 * i + 1]; if (Number.isNaN(y)) { mt.makeScale(0, 0, 0); kara.setMatrixAt(i, mt); kapak.setMatrixAt(i, mt); continue; }
      const r = 38, H = 12 + 9 * Math.sqrt(KN.n[i]) * Math.max(1, olcek * 0.6);
      p.set(yerK[3 * i], y, yerK[3 * i + 2]); mt.compose(p, q, s.set(r, H, r)); kara.setMatrixAt(i, mt);
      p.y += H; mt.compose(p, q, s.set(r, 1, r)); kapak.setMatrixAt(i, mt); }
    for (const m of [govde, bas, kara, kapak]) m.instanceMatrix.needsUpdate = true;
    if (govde.instanceColor) { govde.instanceColor.needsUpdate = bas.instanceColor.needsUpdate = true; }
    if (kapak.instanceColor) kapak.instanceColor.needsUpdate = true;
  }
  function gor() { govde.visible = bas.visible = gorN; kara.visible = kapak.visible = gorK; }
  gor();
  // ekrandaki en yakın olayı bul (tıklama)
  const v = new THREE.Vector3();
  function sec(px, py, kamera, W, Hh) {
    let en = null, ed = 18 * 18;
    const bak = (dizi, n, tur, yuk) => { for (let i = 0; i < n; i++) { const y = dizi[3 * i + 1]; if (Number.isNaN(y)) continue;
      v.set(dizi[3 * i], y + yuk(i), dizi[3 * i + 2]).project(kamera); if (v.z > 1) continue;
      const dx = (v.x + 1) / 2 * W - px, dy = (1 - v.y) / 2 * Hh - py, d = dx * dx + dy * dy; if (d < ed) { ed = d; en = { tur, i }; } } };
    if (gorN) bak(yerN, nN, "nokta", () => 16 * olcek + 3);
    if (gorK && !en) bak(yerK, nK, "kara", i => 12 + 9 * Math.sqrt(KN.n[i]) * Math.max(1, olcek * 0.6));
    if (!en) return null;
    const i = en.i;
    if (en.tur === "nokta") { const alt = D.alt_ad[N.alt[i]], sr = N.serit[i];
      return { baslik: D.tur_ad[N.tur[i]] + (alt ? ` (${alt})` : ""), metin: N.baslik[i], ek: `${N.zaman[i]}` + (N.sure_dk[i] >= 0 ? ` · ${N.sure_dk[i]} dk sürdü` : "") +
        (sr > 0 && sr < 5 ? ` · ${sr} şerit kapandı` : sr === 5 ? " · yol kapandı" : ""), renk: TUR_RENK[N.tur[i]] }; }
    return { baslik: `Kaza kara noktası: ${KN.n[i]} kaza bildirimi`, metin: KN.yer[i], renk: 0xc62828,
      ek: `${D.kara_donem[0]} – ${D.kara_donem[1]} · yaralanmalı ${KN.yarali[i]}, zincirleme ${KN.zincir[i]}, can kaybı ${KN.olum[i]} · en sık saat ${String(KN.en_sik_saat[i]).padStart(2, "0")}:00` };
  }
  return {
    meta: D, sec,
    guncelle(h, kamUzak) { if (!gorN && !gorK) return; const yeniO = Math.min(12, Math.max(1, kamUzak / 450));
      if (Math.hypot(h.x - merkez.x, h.z - merkez.z) > 1500) yerlestir(h); else if (Math.abs(yeniO - olcek) / olcek > 0.2) { olcek = yeniO; boyut(); } },
    yenidenYerlestir(h) { return yerlestir(h); },
    gorunur(n, k, h) { gorN = n; gorK = k; gor(); if ((n || k) && h) this.guncelle(h, olcek * 450); },
  };
}
