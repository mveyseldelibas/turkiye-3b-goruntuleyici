// Örnek ek katman: herhangi bir GeoJSON'u (WGS84) şehrin üstüne çizer.
// Example plug-in layer: draws any GeoJSON (WGS84) on top of the city.
//
//   index.html?il=34&katman=geojson&geojson=https://.../veri.geojson
//
// Noktalar iğne, çizgiler ve alan sınırları zemine oturan şerit olur. Örnek bilerek kısa tutuldu; tıklama, etiket ya da
// renk kuralı eklemek için README'deki "Katman ekleme" bölümüne bakın.
// Points become pins; lines and polygon rings become ribbons draped on the ground (heights from the loaded tiles).

const ORNEK = new URL("./ornek.geojson", import.meta.url).href;

export default {
  ad: "GeoJSON (örnek ek katman)",
  acik: false,
  async kur({ THREE, sahne, ll2dunya, kot, Q, kutu }) {
    const url = Q.get("geojson") || ORNEK;
    const gj = await fetch(url).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
    const ozellikler = gj.type === "FeatureCollection" ? gj.features : [gj];
    const grup = new THREE.Group(); sahne.add(grup);
    const renk = new THREE.Color(Q.get("renk") ? "#" + Q.get("renk") : "#e4572e");
    const igneMat = new THREE.MeshStandardMaterial({ color: renk, emissive: renk, emissiveIntensity: 0.4 });
    const cizgiMat = new THREE.MeshBasicMaterial({ color: renk, transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -16, side: THREE.DoubleSide });
    const igneGeo = new THREE.ConeGeometry(2.5, 8, 12).rotateX(Math.PI).translate(0, 4, 0);
    const nesneler = [];  // { o, pts: [[lon, lat], ...], tur }
    const zemin = (p, kotEk) => { const v = ll2dunya(p[0], p[1], 0); const y = kot(v.x, v.z); v.y = (y ?? v.y) + kotEk; return v; };

    function serit(pts, gen = 3) {  // zemine oturan düz şerit (çizgi kalınlığı WebGL'de 1 px olduğu için)
      const v = pts.map(p => zemin(p, 0.6)), konum = [], dizin = [];
      for (let i = 0; i < v.length; i++) {
        const a = v[Math.max(0, i - 1)], b = v[Math.min(v.length - 1, i + 1)];
        let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        konum.push(v[i].x - dz * gen / 2, v[i].y, v[i].z + dx * gen / 2, v[i].x + dz * gen / 2, v[i].y, v[i].z - dx * gen / 2);
        if (i) { const k = 2 * i; dizin.push(k - 2, k - 1, k, k - 1, k + 1, k); }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(konum, 3)); g.setIndex(dizin); return g;
    }
    function ciz() {
      for (const n of nesneler) {
        if (n.tur === "nokta") { n.o.position.copy(zemin(n.pts[0], 0)); continue; }
        n.o.geometry.dispose(); n.o.geometry = serit(n.pts);
      }
    }
    const ekle = (geo) => {
      if (!geo) return;
      const c = geo.coordinates;
      if (geo.type === "Point") { const o = new THREE.Mesh(igneGeo, igneMat); grup.add(o); nesneler.push({ o, pts: [c], tur: "nokta" }); }
      else if (geo.type === "MultiPoint") c.forEach(p => ekle({ type: "Point", coordinates: p }));
      else if (geo.type === "LineString") { const o = new THREE.Mesh(new THREE.BufferGeometry(), cizgiMat); grup.add(o); nesneler.push({ o, pts: c, tur: "cizgi" }); }
      else if (geo.type === "MultiLineString" || geo.type === "Polygon") c.forEach(l => ekle({ type: "LineString", coordinates: l }));
      else if (geo.type === "MultiPolygon") c.forEach(p => ekle({ type: "Polygon", coordinates: p }));
      else if (geo.type === "GeometryCollection") geo.geometries.forEach(ekle);
    };
    ozellikler.forEach(f => ekle(f.geometry ?? f));
    kutu.innerHTML = `<small>${nesneler.length} nesne · kaynak: ${url === ORNEK ? "katmanlar/ornek.geojson" : new URL(url).host}. ` +
      `Kendi verin için adrese <code>&amp;geojson=&lt;url&gt;</code> ekle.</small>`;
    let sonCizim = 0;
    return {
      gorunur(a) { grup.visible = a; if (a) ciz(); },
      // karolar yüklendikçe yükseklikler değişir: hedef değişince yeniden oturt (en çok saniyede bir)
      guncelle() { const t = performance.now(); if (t - sonCizim > 1000) { sonCizim = t; ciz(); } },
    };
  },
};
