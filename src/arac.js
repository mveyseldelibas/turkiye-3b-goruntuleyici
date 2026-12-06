// Temsili arac ve yaya modelleri (prosedurel; dis kaynakli model yok). Arac ekseni: +x ileri, y yukari, +z sag.
// govde: tek malzeme, ornek rengi (boya). detay: koselere renk (cam, lastik, jant, far, stop, tampon, plaka...).
import * as THREE from "three";
import { mergeGeometries, toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";

function boya(g, hex) {  // tum koselere tek renk (vertex color)
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[3 * i] = c.r; a[3 * i + 1] = c.g; a[3 * i + 2] = c.b; }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3)); return g;
}
const temiz = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!["position", "normal", "color"].includes(k)) g.deleteAttribute(k); return g; };
const B = (g, hex) => boya(temiz(g), hex);
// yan profil (x,y) -> z boyunca ekstrude (ortalanmis). pts: [[x,y],...] ya da hazir THREE.Shape
function profil(pts, gen, bevel = 0.05, seg = 3) {
  const s = pts instanceof THREE.Shape ? pts : new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.01, gen - 2 * bevel), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: seg, curveSegments: 10 });
  g.translate(0, 0, -(gen - 2 * bevel) / 2); return g;
}
// bicim: koseleri (x,y,z) -> z carpani; plan gorunusunde yuvarlak burun ve uste dogru daralan kabin (tumblehome)
function bicim(g, f) {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * f(p.getX(i), p.getY(i)));
  g.deleteAttribute("normal"); return toCreasedNormals(g, 0.6);  // kavisli yuzler yumusak, keskin kenarlar keskin
}
// alt kenarinda tekerlek kemeri olan yan profil. ust: [[x,y],...] onden arkaya ust cizgi (on alt koseden baslayip arka alt koseye)
function kemerliProfil(ust, taban, tekerler, R, rc) {
  const s = new THREE.Shape(); const [x0, y0] = ust[0]; s.moveTo(x0, y0);
  for (let i = 1; i < ust.length; i++) s.lineTo(ust[i][0], ust[i][1]);
  // arka alt koseden one dogru taban, tekerlek kemerleri ile
  for (const xc of [...tekerler].sort((a, b) => a - b)) {
    s.lineTo(xc - R, taban); s.lineTo(xc - R, rc); s.absarc(xc, rc, R, Math.PI, 0, true); s.lineTo(xc + R, taban);
  }
  s.closePath(); return s;
}
function teker(x, z, r = 0.31, w = 0.21) {
  const lastik = new THREE.CylinderGeometry(r, r, w, 18); lastik.rotateX(Math.PI / 2); lastik.translate(x, r, z);
  const s = Math.sign(z) || 1, jant = new THREE.CylinderGeometry(r * 0.62, r * 0.62, 0.02, 14); jant.rotateX(Math.PI / 2); jant.translate(x, r, z + s * (w / 2 + 0.005));
  const gobek = new THREE.CylinderGeometry(r * 0.2, r * 0.2, 0.03, 8); gobek.rotateX(Math.PI / 2); gobek.translate(x, r, z + s * (w / 2 + 0.015));
  return [B(lastik, 0x161616), B(jant, 0xb9bec4), B(gobek, 0x6d7177)];
}
const kutu = (sx, sy, sz, x, y, z) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z);
const ciftZ = (z, f) => [f(z), f(-z)];

// ---- binek (sedan / hatchback / SUV / taksi)
function binek({ L = 4.45, W = 1.79, H = 1.46, tip = "sedan", taksi = false } = {}) {
  const suv = tip === "suv", hb = tip === "hb";
  const r = suv ? 0.36 : 0.31, taban = suv ? 0.24 : 0.17, R = r + 0.05;
  const kh = suv ? 1.02 : 0.9;                    // bel cizgisi
  const burun = suv ? 0.86 : 0.72;                 // on kaput ucu
  const xa = L / 2 - (suv ? 0.88 : 0.86), xr = -L / 2 + (suv ? 0.82 : 0.8); // aks
  const xws = L / 2 - (suv ? 1.05 : 1.2);          // on cam tabani
  const xarka = suv || hb ? -L / 2 + 0.12 : -L / 2 + 0.22;
  // alt govde: on alt -> on yuz -> kaput -> bel -> bagaj -> arka yuz -> arka alt
  const ust = [[L / 2 - 0.12, taban], [L / 2 - 0.02, taban + 0.12], [L / 2, burun - 0.2], [L / 2 - 0.06, burun - 0.05], [L / 2 - 0.25, burun],
    [xws + 0.2, kh - 0.03], [xws, kh], [xarka + 0.15, kh], [xarka, kh - 0.06], [-L / 2 + 0.01, kh - 0.3], [-L / 2, taban + 0.14], [-L / 2 + 0.12, taban]];
  const govde = bicim(profil(kemerliProfil(ust, taban, [xa, xr], R, r), W, 0.07, 3),
    (x, y) => (1 - 0.1 * Math.pow(Math.abs(x) / (L / 2), 6)) * (y > kh - 0.15 ? 1 - 0.05 * (y - kh + 0.15) / 0.15 : 1));
  // cam kabin (koyu cam) ve tavan (govde rengi)
  const tv0 = xws - (suv ? 0.62 : 0.78), tv1 = suv || hb ? -L / 2 + 0.3 : -L / 2 + 1.15; // tavan on/arka
  const arkaCamAlt = suv || hb ? -L / 2 + 0.16 : -L / 2 + 0.6;
  const kabin = [[xws + 0.02, kh - 0.02], [tv0, H - 0.06], [tv1, H - 0.06], [arkaCamAlt, kh - 0.02]];
  const daral = (x, y) => 1 - 0.2 * Math.max(0, (y - kh) / (H - kh));
  const cam = bicim(profil(kabin, W - 0.12, 0.03, 2), daral);
  const tavan = bicim(profil([[tv0 - 0.04, H - 0.08], [tv1 + 0.03, H - 0.08], [tv1 + 0.12, H - 0.01], [tv0 - 0.12, H - 0.01]], W - 0.1, 0.03, 2), () => 0.8);
  // direkler (B direk siyah, C direk govde rengi sedanda)
  const parca = [temiz(govde), temiz(tavan)];
  const det = [B(cam, 0x1b2631)];
  const bx = (tv0 + tv1) / 2 + 0.1;  // B direk
  det.push(...ciftZ(1, s => B(kutu(0.08, H - kh - 0.1, 0.02, bx, (H + kh) / 2 - 0.04, s * ((W - 0.12) / 2) * (1 - 0.1)), 0x121417)));
  for (const x of [xa, xr]) for (const z of [W / 2 - 0.13, -(W / 2 - 0.13)]) det.push(...teker(x, z, r));
  det.push(B(kutu(L - 1.6, 0.36, W - 0.5, 0, taban + 0.2, 0), 0x0e0f10));  // alt sasi (kemer icinden gorunen)
  // on: farlar, izgara, tampon alti; arka: stoplar, tampon; plakalar
  det.push(...ciftZ(1, s => B(kutu(0.06, 0.1, 0.36, L / 2 - 0.02, burun - 0.13, s * (W / 2 - 0.3)), 0xeef2f4)));
  det.push(B(kutu(0.05, 0.14, W - 1.0, L / 2 + 0.005, burun - 0.27, 0), 0x16181b));
  det.push(B(kutu(0.1, 0.13, W - 0.1, L / 2 - 0.03, taban + 0.1, 0), 0x202225), B(kutu(0.1, 0.13, W - 0.1, -L / 2 + 0.03, taban + 0.1, 0), 0x202225));
  det.push(...ciftZ(1, s => B(kutu(0.06, 0.12, 0.38, -L / 2 + 0.01, kh - 0.16, s * (W / 2 - 0.26)), 0xb01a1a)));
  det.push(B(kutu(0.03, 0.11, 0.52, L / 2 + 0.02, taban + 0.27, 0), 0xf4f4f4), B(kutu(0.03, 0.11, 0.52, -L / 2 - 0.01, taban + 0.3, 0), 0xf4f4f4));
  det.push(B(kutu(0.03, 0.11, 0.06, L / 2 + 0.035, taban + 0.27, 0.23), 0x1e4fa3), B(kutu(0.03, 0.11, 0.06, -L / 2 - 0.025, taban + 0.3, -0.23), 0x1e4fa3)); // TR seridi
  det.push(...ciftZ(1, s => B(kutu(0.16, 0.1, 0.14, xws - 0.08, kh + 0.04, s * (W / 2 + 0.03)), 0x1a1c1f)));  // aynalar
  det.push(...ciftZ(1, s => B(kutu(0.18, 0.025, 0.02, 0.15, kh - 0.12, s * (W / 2 - 0.035)), 0x9da2a8)), ...ciftZ(1, s => B(kutu(0.18, 0.025, 0.02, -0.85, kh - 0.12, s * (W / 2 - 0.04)), 0x9da2a8))); // kapi kollari
  if (taksi) { det.push(B(kutu(0.32, 0.17, 0.62, (tv0 + tv1) / 2, H + 0.06, 0), 0xf6f6f0), B(kutu(0.33, 0.06, 0.63, (tv0 + tv1) / 2, H + 0.05, 0), 0x16181b));
    det.push(...ciftZ(1, s => B(kutu(L * 0.5, 0.08, 0.012, 0, kh - 0.28, s * (W / 2 + 0.002)), 0x16181b))); } // dama seridi
  return { govde: mergeGeometries(parca), detay: mergeGeometries(det), uzun: L, gen: W };
}

// ---- minibus / dolmus (panelvan tabanli)
function minibus(L = 5.95, W = 2.02, H = 2.5) {
  const r = 0.36, R = r + 0.06, taban = 0.26, xa = L / 2 - 1.0, xr = -L / 2 + 1.25;
  const ust = [[L / 2 - 0.1, taban], [L / 2, taban + 0.2], [L / 2, 0.95], [L / 2 - 0.25, 1.15], [L / 2 - 0.6, 1.22], [L / 2 - 1.15, H - 0.08],
    [L / 2 - 1.3, H], [-L / 2 + 0.08, H], [-L / 2, H - 0.1], [-L / 2, taban + 0.15], [-L / 2 + 0.1, taban]];
  const govde = bicim(profil(kemerliProfil(ust, taban, [xa, xr], R, r), W, 0.07, 3),
    (x, y) => (1 - 0.06 * Math.pow(Math.abs(x) / (L / 2), 8)) * (1 - 0.06 * Math.max(0, (y - 1.3) / (H - 1.3))));
  const det = [B(profil([[L / 2 - 0.58, 1.26], [L / 2 - 1.12, H - 0.14], [L / 2 - 1.25, H - 0.08], [-L / 2 + 0.25, H - 0.08], [-L / 2 + 0.25, 1.32], [L / 2 - 0.9, 1.32]], W + 0.03, 0.02, 1), 0x1b2631)];
  det[0] = bicim(det[0], (x, y) => 1 - 0.06 * Math.max(0, (y - 1.3) / (H - 1.3)));
  det.push(B(kutu(0.02, 0.62, W - 0.5, -L / 2 - 0.005, H - 0.55, 0), 0x1b2631)); // arka cam
  for (const x of [xa, xr]) for (const z of [W / 2 - 0.14, -(W / 2 - 0.14)]) det.push(...teker(x, z, r, 0.22));
  det.push(B(kutu(L - 2.0, 0.4, W - 0.55, 0, taban + 0.22, 0), 0x0e0f10));
  det.push(...ciftZ(1, s => B(kutu(0.06, 0.12, 0.34, L / 2 - 0.02, 0.86, s * (W / 2 - 0.3)), 0xeef2f4)), B(kutu(0.05, 0.2, W - 1.0, L / 2 + 0.005, 0.72, 0), 0x16181b));
  det.push(B(kutu(0.12, 0.16, W - 0.08, L / 2 - 0.03, taban + 0.12, 0), 0x202225), B(kutu(0.12, 0.16, W - 0.08, -L / 2 + 0.03, taban + 0.12, 0), 0x202225));
  det.push(...ciftZ(1, s => B(kutu(0.06, 0.28, 0.14, -L / 2 + 0.01, 1.05, s * (W / 2 - 0.12)), 0xb01a1a)));
  det.push(B(kutu(0.03, 0.11, 0.52, L / 2 + 0.02, taban + 0.32, 0), 0xf4f4f4), B(kutu(0.03, 0.11, 0.52, -L / 2 - 0.01, taban + 0.32, 0), 0xf4f4f4));
  det.push(...ciftZ(1, s => B(kutu(0.18, 0.2, 0.12, L / 2 - 0.65, 1.32, s * (W / 2 + 0.05)), 0x1a1c1f)));
  det.push(B(kutu(L * 0.45, 0.012, 0.012, -0.2, 1.24, W / 2 + 0.002), 0x5a5f66)); // surgulu kapi rayi
  det.push(B(kutu(0.25, 0.14, 0.7, L / 2 - 1.5, H + 0.07, 0), 0xf2f2ea)); // hat tabelasi
  return { govde: temiz(govde), detay: mergeGeometries(det), uzun: L, gen: W };
}

// ---- belediye otobusu (alcak tabanli, 12 m)
function otobus(L = 12, W = 2.55, H = 3.15) {
  const r = 0.5, R = r + 0.07, taban = 0.3, xa = L / 2 - 2.6, xr = -L / 2 + 3.3;
  const ust = [[L / 2 - 0.15, taban], [L / 2, taban + 0.25], [L / 2, H - 0.45], [L / 2 - 0.12, H - 0.12], [L / 2 - 0.35, H], [-L / 2 + 0.3, H], [-L / 2 + 0.05, H - 0.2],
    [-L / 2, taban + 0.2], [-L / 2 + 0.12, taban]];
  const govde = bicim(profil(kemerliProfil(ust, taban, [xa, xr], R, r), W, 0.08, 3), (x, y) => 1 - 0.04 * Math.pow(Math.abs(x) / (L / 2), 10));
  const det = [];
  // yan cam bandi (sag/sol), on cam, arka cam
  det.push(B(profil([[L / 2 - 0.7, 1.05], [L / 2 - 0.7, H - 0.3], [-L / 2 + 0.5, H - 0.3], [-L / 2 + 0.5, 1.05]], W + 0.02, 0, 1), 0x1d2833));
  det.push(B(kutu(0.04, 1.65, W - 0.3, L / 2 + 0.01, 1.575, 0), 0x1b2631));
  det.push(B(kutu(0.04, 1.0, W - 0.6, -L / 2 - 0.01, H - 0.95, 0), 0x1b2631));
  det.push(B(kutu(0.05, 0.26, W - 0.7, L / 2 + 0.02, H - 0.58, 0), 0x16181b), B(kutu(0.055, 0.14, W - 1.0, L / 2 + 0.025, H - 0.58, 0), 0xff9a1a)); // hat gostergesi
  for (const [x, w] of [[L / 2 - 1.2, 1.15], [0.3, 1.25], [-L / 2 + 1.6, 1.15]])   // sag kapilar (koyu cam)
    det.push(B(kutu(w, H - 0.75, 0.02, x, 0.35 + (H - 0.75) / 2, W / 2 + 0.012), 0x1f2a33), B(kutu(0.04, H - 0.75, 0.025, x, 0.35 + (H - 0.75) / 2, W / 2 + 0.014), 0x8a9096));
  for (const x of [xa, xr]) for (const z of [W / 2 - 0.17, -(W / 2 - 0.17)]) det.push(...teker(x, z, r, 0.3));
  det.push(B(kutu(L - 3, 0.5, W - 0.75, 0, taban + 0.25, 0), 0x0e0f10));
  det.push(...ciftZ(1, s => B(kutu(0.06, 0.12, 0.38, L / 2 + 0.005, 0.62, s * (W / 2 - 0.3)), 0xeef2f4)));
  det.push(...ciftZ(1, s => B(kutu(0.06, 0.4, 0.14, -L / 2 - 0.005, 0.75, s * (W / 2 - 0.2)), 0xb01a1a)));
  det.push(B(kutu(0.14, 0.32, W - 0.05, L / 2 - 0.02, taban + 0.16, 0), 0x202225), B(kutu(0.14, 0.32, W - 0.05, -L / 2 + 0.02, taban + 0.16, 0), 0x202225));
  det.push(B(kutu(3.2, 0.3, 1.7, 1.0, H + 0.15, 0), 0xd8dade)); // tavan klimasi
  det.push(...ciftZ(1, s => B(kutu(0.1, 0.4, 0.06, L / 2 + 0.1, H - 0.7, s * (W / 2 + 0.12)), 0x1a1c1f)));
  return { govde: temiz(govde), detay: mergeGeometries(det), uzun: L, gen: W };
}

// ---- kamyonet (kapali kasa, hafif ticari)
function kamyonet(L = 6.2, W = 2.1, H = 2.9) {
  const r = 0.38, R = r + 0.06, taban = 0.32, xa = L / 2 - 0.95, xr = -L / 2 + 1.3, kab = L / 2 - 1.75;
  const ust = [[L / 2 - 0.1, taban], [L / 2, taban + 0.25], [L / 2, 1.2], [L / 2 - 0.35, 2.05], [L / 2 - 0.55, 2.2], [kab, 2.2], [kab, taban + 0.4], [kab - 0.1, taban + 0.4],
    [kab - 0.1, H], [-L / 2, H], [-L / 2, taban + 0.4], [-L / 2 + 0.1, taban]];
  const kabin = bicim(profil(kemerliProfil(ust.slice(0, 7).concat([[kab, taban]]), taban, [xa], R, r), W - 0.05, 0.06, 2), (x, y) => 1 - 0.05 * Math.max(0, (y - 1.4) / 0.8));
  const det = [B(profil([[L / 2, 1.3], [L / 2 - 0.3, 1.98], [kab + 0.1, 1.98], [kab + 0.1, 1.3]], W - 0.02, 0.02, 1), 0x1b2631)];
  det.push(B(kutu(L - (L / 2 - kab) - 0.05, H - taban - 0.45, W, -L / 2 + (L - (L / 2 - kab)) / 2, taban + 0.45 + (H - taban - 0.45) / 2, 0), 0xeeeeea)); // kasa
  for (const x of [xa, xr]) for (const z of [W / 2 - 0.16, -(W / 2 - 0.16)]) det.push(...teker(x, z, r, 0.24));
  det.push(B(kutu(L - 0.6, 0.3, W - 0.6, -0.2, taban + 0.2, 0), 0x0e0f10));
  det.push(...ciftZ(1, s => B(kutu(0.06, 0.14, 0.3, L / 2 + 0.005, 1.0, s * (W / 2 - 0.3)), 0xeef2f4)), B(kutu(0.05, 0.25, W - 0.9, L / 2 + 0.005, 0.75, 0), 0x16181b));
  det.push(B(kutu(0.12, 0.18, W, L / 2 - 0.02, taban + 0.12, 0), 0x202225));
  det.push(...ciftZ(1, s => B(kutu(0.05, 0.22, 0.14, -L / 2 - 0.01, 0.7, s * (W / 2 - 0.15)), 0xb01a1a)));
  det.push(...ciftZ(1, s => B(kutu(0.14, 0.24, 0.1, L / 2 - 0.6, 1.75, s * (W / 2 + 0.07)), 0x1a1c1f)));
  return { govde: temiz(kabin), detay: mergeGeometries(det), uzun: L, gen: W };
}

export function aracModelleri() {
  const ANA = ["primary", "secondary", "tertiary", "trunk", "motorway", "primary_link", "secondary_link", "trunk_link"];
  return [
    { ad: "sedan", ...binek({}), renkler: [0xf2f2f2, 0x1d1f22, 0x9aa0a6, 0xb3261e, 0x1e4fa3, 0xd9d9d9, 0x5c6066, 0x2f6b3a, 0x7a1f1f, 0xc7c2b8], pay: 0.3, sinif: null },
    { ad: "hatchback", ...binek({ L: 4.1, W: 1.75, H: 1.48, tip: "hb" }), renkler: [0xf2f2f2, 0x9aa0a6, 0xb3261e, 0x1d1f22, 0x3d6fb5, 0xe0dcd2], pay: 0.22, sinif: null },
    { ad: "taksi", ...binek({ L: 4.5, W: 1.8, H: 1.47, taksi: true }), renkler: [0xf2c200], pay: 0.13, sinif: null },
    { ad: "suv", ...binek({ L: 4.6, W: 1.88, H: 1.7, tip: "suv" }), renkler: [0xf2f2f2, 0x1d1f22, 0x8a9096, 0x30343a, 0x6b6f75, 0x7a5c3e], pay: 0.18, sinif: null },
    { ad: "minibus", ...minibus(), renkler: [0xf4f4f4, 0xe8e2d0, 0xf2c200], pay: 0.07, sinif: ANA },
    { ad: "kamyonet", ...kamyonet(), renkler: [0xf4f4f4, 0x1e4fa3, 0xb3261e], pay: 0.05, sinif: ANA },
    { ad: "otobus", ...otobus(), renkler: [0x2a8a3a, 0xf0f0f0, 0x1f5fa8, 0xe0e4e8], pay: 0.05, sinif: ["primary", "secondary", "trunk"] },
  ];
}

// Yaya: ust govde (gomlek rengi = ornek rengi; kol ve govde yuvarlak), bas (ten + sac), bacak (pantolon; ayakkabi koyu)
// Yaya ekseni: +x yuz yonu.
export function yayaModeli() {
  const govde = new THREE.CapsuleGeometry(0.16, 0.38, 4, 10); govde.scale(0.72, 1, 1.12); govde.translate(0, 1.2, 0);
  const kalca = new THREE.CapsuleGeometry(0.14, 0.08, 3, 10); kalca.scale(0.75, 1, 1.15); kalca.translate(0, 0.93, 0);
  const kollar = [0.235, -0.235].map(z => { const k = new THREE.CapsuleGeometry(0.048, 0.5, 3, 6); k.rotateX(z > 0 ? -0.08 : 0.08); k.translate(0, 1.13, z); return k; });
  const eller = [0.25, -0.25].map(z => new THREE.SphereGeometry(0.045, 6, 5).translate(0, 0.83, z));
  const ust = mergeGeometries([B(govde, 0xffffff), B(kalca, 0x9a9a9a), ...kollar.map(k => B(k, 0xffffff))]);
  const bas = mergeGeometries([B(new THREE.SphereGeometry(0.105, 12, 10).scale(1.05, 1.15, 0.95).translate(0, 1.64, 0), 0xffffff),
    B(new THREE.CylinderGeometry(0.05, 0.055, 0.08, 8).translate(0, 1.5, 0), 0xffffff), ...eller.map(e => B(e, 0xffffff)),
    B(new THREE.SphereGeometry(0.112, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1.05, 1.1, 0.97).translate(-0.012, 1.66, 0), 0x3a2a1e)]);
  const bacak = new THREE.CapsuleGeometry(0.068, 0.72, 3, 8); bacak.translate(0, -0.42, 0);
  const ayak = new THREE.BoxGeometry(0.24, 0.08, 0.1); ayak.translate(0.05, -0.86, 0);
  return { ust, bas, bacak: mergeGeometries([B(bacak, 0xffffff), B(ayak, 0x2a2a2a)]) };
}
export const TEN = [0xf1c9a5, 0xe0ac83, 0xc68863, 0x9a6a48, 0xf5d6bd];
export const GIYSI = [0x2b3a55, 0x7a1f1f, 0x2f5d3a, 0xd9d4c9, 0x1d1f22, 0x8a6d3b, 0x4a4f78, 0xb35d2c, 0xe8e8e8, 0x5a5f66, 0x9c2f4f, 0x3f6f8f];
