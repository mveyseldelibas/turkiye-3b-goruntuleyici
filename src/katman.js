// Ek katman (eklenti) sistemi / plug-in layer system.
//
// Bir katman, katmanlar/<ad>.js içinde varsayılan dışa aktarımı olan bir modüldür:
// A layer is a module in katmanlar/<name>.js whose default export is:
//
//   export default {
//     ad: "GeoJSON",                 // panelde görünen ad / label in the layer panel
//     acik: false,                   // başlangıçta açık mı / on at start
//     async kur(ctx) {               // ilk açılışta bir kez / once, when first switched on
//       ...                          // ctx: THREE, sahne, kamera, kontrol, il, M0, ll2dunya, dunya2ll, kot, Q, kutu (panel öğesi)
//       return {
//         gorunur(acik) {},          // kutu değişince / checkbox toggled
//         guncelle(hedef) {},        // kamera hedefi değişince (en çok 2,5 kez/sn) / camera target moved (throttled)
//         kare(dt) {},               // her karede / every frame (dt saniye)
//       };
//     },
//   };
//
// Hangi katmanlar yüklenir: ?katman=geojson,baska  (yoksa VARSAYILAN listesi).
// Koordinatlar: ll2dunya(lon, lat, kot_m) → THREE.Vector3 (metre; x doğu, y yukarı, z −kuzey; sahne sıfırı merkez karo).
// kot(x, z) → o noktadaki zemin/yol yüksekliği (yalnız yüklü karolarda; yoksa null).

export const VARSAYILAN = [];

export async function katmanlariKur(ctx) {
  const adlar = (ctx.Q.get("katman") || VARSAYILAN.join(",")).split(",").map(s => s.trim()).filter(s => /^[a-z0-9_-]+$/i.test(s));
  const liste = [];
  for (const ad of adlar) {
    try {
      const tanim = (await import(`../katmanlar/${ad}.js`)).default;
      const kutu = document.createElement("div"); kutu.className = "alt"; kutu.hidden = true;
      const etiket = document.createElement("label"), onay = document.createElement("input");
      onay.type = "checkbox"; onay.dataset.ek = ad; onay.checked = !!tanim.acik;
      etiket.append(onay, " " + (tanim.ad || ad)); ctx.panel.append(etiket, kutu);
      const k = { ad, tanim, onay, kutu, nesne: null, kuruluyor: null };
      const ac = async () => {
        kutu.hidden = !onay.checked;
        if (onay.checked && !k.nesne) k.nesne = await (k.kuruluyor ??= Promise.resolve(tanim.kur({ ...ctx, kutu })));
        k.nesne?.gorunur?.(onay.checked);
        if (onay.checked) k.nesne?.guncelle?.(ctx.kontrol.target);
      };
      onay.onchange = () => ac().catch(e => console.warn("katman", ad, e));
      liste.push(k); if (onay.checked) ac().catch(e => console.warn("katman", ad, e));
    } catch (e) { console.warn(`katman yüklenemedi: ${ad}`, e); }
  }
  return {
    liste,
    guncelle(h) { for (const k of liste) if (k.onay.checked) k.nesne?.guncelle?.(h); },
    kare(dt) { for (const k of liste) if (k.onay.checked) k.nesne?.kare?.(dt); },
  };
}
