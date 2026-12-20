# Türkiye 3D Viewer (Türkiye 3B Görüntüleyici)

A browser-based 3D city viewer for all 81 provinces of Türkiye: 22.5 million buildings on terrain, detailed roads, land cover and city trees, landmark buildings that
open as derived BIM (IFC) models, routing, and a small plug-in system for your own layers. Plain ES modules and three.js, no build
step and no tile server: every tile is read straight out of a per-province ZIP on Hugging Face with HTTP range requests.

[Türkçe aşağıda](#türkçe)

![Istanbul, Trabzon, a derived BIM model and Erzurum in the viewer](docs/turkiye-3b-goruntuleyici.gif)

> **Read this first:** almost every building height is a model estimate, not a measurement (within ±1 floor for about 63% of
> buildings in photo checks). Facades, roof colours, BIM details, cars and pedestrians are representative. Use it for
> visualisation, planning studies and teaching, not for engineering, insurance, safety or legal decisions.

## Quick start

```bash
git clone https://github.com/mveyseldelibas/turkiye-3b-goruntuleyici
cd turkiye-3b-goruntuleyici
python araclar/sunucu.py          # or any static file server
# open http://localhost:8810/?il=34
```

There is nothing to install. The page needs an internet connection: three.js comes from a CDN and the data from Hugging Face.
Tested in desktop Chrome; it needs WebGL 2 and `DecompressionStream("deflate-raw")` (Chrome/Edge 103+, Firefox 113+, Safari 16.4+).
The interface text is in Turkish.

| URL parameter | What it does |
|---|---|
| `il=34`, `il=istanbul`, `il=34_Istanbul` | province by plate number or name |
| `lon=28.977&lat=41.008` | start at a point (nearest tile) |
| `x=19015&y=12285` | start at a z15 tile |
| `saat=ogle` / `ikindi` / `batim` / `gece` | lighting: noon, afternoon, sunset, night (representative) |
| `gercek=0` | plain rendering (no textures, sky light or ambient occlusion; faster) |
| `ao=0` | realistic rendering without ambient occlusion |
| `panel=0` | start with the layer panel collapsed |
| `kalite=hafif` / `tam` | lighter rendering (on by default on phones and tablets) / full rendering |
| `katman=bim` | show the derived BIM models in place inside the city (`bim=<id>` goes to one building) |
| `katman=geojson&geojson=<url>` | load plug-in layers, here the GeoJSON example with your file |
| `kok=<url>` | read the per-file data from your own mirror instead of the demo Space |
| `ek=<url>` | read roads and ground from your own mirror of the roads-and-ground dataset |

## What you get

| Layer | Coverage | Source |
|---|---|---|
| Buildings, terrain, sea and lakes | all 81 provinces, 507,789 tiles | [turkiye-3b-sehir-karolari](https://huggingface.co/datasets/mvdelibas/turkiye-3b-sehir-karolari) |
| Detailed roads (carriageway, sidewalks, footpaths, squares; lane markings, crossings and signals in dense tiles), bridges and flyovers | all 81 provinces | [turkiye-3b-yol-zemin](https://huggingface.co/datasets/mvdelibas/turkiye-3b-yol-zemin) |
| Land cover, coastline and sea, place and street names, coarse terrain out to the horizon | all 81 provinces | [turkiye-3b-yol-zemin](https://huggingface.co/datasets/mvdelibas/turkiye-3b-yol-zemin) |
| Landmark buildings → derived BIM viewer (IFC4) | 70,514 public and landmark buildings in all 81 provinces | [tr-onemli-yapilar-bim](https://huggingface.co/datasets/mvdelibas/tr-onemli-yapilar-bim) |
| Routing (A\*, walking/driving, preference sliders, Turkish free-text preferences) | Istanbul, Ankara, İzmir, Sakarya, Trabzon | OSM network in the demo Space; [tr-rota-tercih-minilm](https://huggingface.co/mvdelibas/tr-rota-tercih-minilm) |
| Cars and pedestrians (**representative animation**, not real traffic) | same 5 provinces | [tr-arac-3b](https://huggingface.co/datasets/mvdelibas/tr-arac-3b) models |
| Trees (positions and heights inferred from a 1 m canopy model; species not verified) | all 81 provinces, 8.6 million trees | [tr-sehir-agaclari](https://huggingface.co/datasets/mvdelibas/tr-sehir-agaclari) |
| Traffic density by hour, incidents, accident hotspots | Istanbul | [tr-ibb-trafik-saatlik](https://huggingface.co/datasets/mvdelibas/tr-ibb-trafik-saatlik), IBB Open Data |

A layer with no data for the open province is greyed out with "(bu ilde veri yok)", "no data in this province".

## Realistic look (in the main viewer, every province)

No walking, drone, avatar or collision mode: the viewer stays a map-style 3D view. The realism items are layer-list boxes, each tied to its project layer,
and all of them can be switched off: trees swaying in the wind with a strength and direction setting (Şehir Ağaçları), crown shading (Şehir Ağaçları),
worn-asphalt tone patches and the kerb / traffic-island height fix (Yol Detay), wall plaster stains and rain streaks (3B bina), colour grading and vignette.
Phone layout (safe areas, `100dvh`, no pinch zoom, "full window" button); the light mode skips colour grading. Status and limits: [GERCEKCI_DURUM.md](GERCEKCI_DURUM.md).
`?ruzgar=1.5&ruzgaryon=270` sets wind strength (0-2) and the compass direction it comes from; `?grade=0` turns colour grading off.

Optional `?cephe=foto` (off by default) loads wall tiles from the [OpenGeoWorld](https://github.com/perezjoan/opengeoworld) facade library
(Joan Perez / Urban Geo Analytics, MIT, also usable as CC0). **These tiles are AI-generated images** (Qwen-Image-Edit, Apache-2.0), not photos of real buildings.
They are fetched at run time from GitHub; nothing is bundled. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Architecture

```
index.html            viewer: scene, camera, tile manager, built-in layers, panel
bim.html              derived BIM (IFC) viewer, opened in a frame when you click a landmark pin
src/ayarlar.js        data addresses, the 81 provinces, URL parameters
src/veri.js           data access: Space file catalogue, ZIP reader (HTTP Range), tile index, landmark table
src/katman.js         plug-in layer registry
src/gercekci.js       realistic rendering: PBR materials, sky and image-based light, N8AO, time of day
src/yukseklik.js      height lookup on loaded tiles (ground, roads, sidewalks) for draping and agents
src/arazi.js          seats buildings on the drawn ground, sea and lake surface, coarse terrain to the horizon
src/harita_ek.js      land-cover mask, city trees, place and street names
src/kopru.js          bridges and flyovers: raised decks in place of the flat road surface
src/ifc3b.js          derived IFC model to three.js meshes, shared by bim.html and katmanlar/bim.js
src/rota.js           Web Worker: routing graph, A*, random trips for the animation
src/arac.js, doga.js  fallback car/pedestrian meshes, instanced tree models
src/trafik.js, olay.js  Istanbul traffic density and incident layers
katmanlar/            plug-in layers (geojson.js is the example; bim.js shows the BIM models in the city)
araclar/              local server, demo-video recorder and encoder
```

**Tile streaming.** Each province is one ZIP in the dataset (25 MB to 420 MB). On start the viewer reads only the ZIP's central
directory (a range request at the end of the file: 0.4 MB for Istanbul's 5,340 tiles, 1.6 MB for Konya's 21,548) and turns the file names
`15_<x>_<y>.glb` into tile centres. Then it loads up to 49 tiles within 1.5 km of the camera target, each with one range request,
inflates it with the browser's `DecompressionStream`, and unloads tiles beyond 2.4 km. A tile's ground elevation and building
count are stored in the GLB's scene extras (`origin_elev_m`, `buildings`), so no separate index is needed. Where the demo Space
has a tile as a separate file (city centres of 5 provinces) that copy is used instead.

**Coordinates.** Metres, y up. The scene origin is the centre of the start tile; a tile is placed at
`((lon − lon0)·kx, elev − elev0, −(lat − lat0)·ky)` with an equirectangular approximation around the start tile, which is
accurate to well under a metre within the few kilometres the viewer keeps loaded. `ll2dunya(lon, lat, h)` and `dunya2ll(v)`
convert both ways.

**Layer catalogue.** Which province has which optional file (roads, trees, routing graph, landmark list) comes from the Space's
file listing through the Hugging Face API, so adding files to the Space makes them appear without a code change. With your own
mirror (`?kok=`) there is no listing; the viewer then simply tries the files and skips missing ones.

**Derived BIM.** Landmark pins come from the dataset's `yapilar.parquet` (read in the browser with hyparquet) or, for Istanbul and
Trabzon, from a JSON list in the Space. Clicking a pin opens `bim.html`, which pulls that one building's IFC file out of the
province ZIP (again one range request) and draws it with web-ifc: storeys, walls, windows, doors, roof, and for mosques domes and
minarets, each marked as OSM-tagged or representative.

## Adding a layer

Put a module in `katmanlar/` and list it in the URL: `index.html?il=34&katman=mylayer`. It gets a checkbox in the panel and is
set up the first time it is switched on.

```js
// katmanlar/mylayer.js
export default {
  ad: "My layer",                      // label in the panel
  acik: false,                         // on at start?
  async kur(ctx) {                     // called once, on first switch-on
    const { THREE, sahne, ll2dunya, kot, il, Q, kutu } = ctx;
    const data = await fetch("https://example.org/points.json").then(r => r.json());
    const group = new THREE.Group(); sahne.add(group);
    const mesh = () => new THREE.Mesh(new THREE.SphereGeometry(3), new THREE.MeshStandardMaterial({ color: 0x1565ff }));
    const items = data.map(([lon, lat]) => { const m = mesh(); group.add(m); return { m, lon, lat }; });
    const place = () => items.forEach(({ m, lon, lat }) => {
      const v = ll2dunya(lon, lat, 0);
      v.y = (kot(v.x, v.z) ?? v.y) + 3;   // sit on the ground where tiles are loaded
      m.position.copy(v);
    });
    kutu.innerHTML = `<small>${items.length} points</small>`;  // your own controls under the checkbox
    return {
      gorunur(on) { group.visible = on; },
      guncelle(target) { place(); },    // camera target moved (throttled)
      kare(dt) {},                       // every frame, dt in seconds
    };
  },
};
```

The context `ctx` holds `THREE`, `sahne` (scene), `kamera`, `kontrol` (OrbitControls), `il` (province id), `M0` (start tile:
`[x, y, lon, lat, elev, ...]`), `ll2dunya`, `dunya2ll`, `kot(x, z)` (ground or road height at a scene point, `null` where no tile is
loaded), `Q` (URL parameters) and `kutu` (a panel element for your controls). See `katmanlar/geojson.js` for a complete example
that drapes points, lines and polygon outlines from any GeoJSON:

```
http://localhost:8810/?il=34&lon=28.977&lat=41.008&katman=geojson
http://localhost:8810/?il=6&katman=geojson&geojson=https://example.org/my.geojson
```

The built-in layers in `index.html` follow the same pattern (a checkbox with `data-k`, a loader that runs when tiles arrive, and a
visibility switch), if you would rather change the core.

## Hosting your own data

Copy the demo Space's folder layout (`idx/`, `tiles/`, `veri/yollar*/`, `ag/`, `agac/`, `onemli/`, `trafik/`, `doku/`, `doga/`,
`arac3b/`) to any static host with CORS and open the viewer with `?kok=https://your.host/path`. Tiles that are not there are read
from the dataset ZIPs as usual. To regenerate tiles for a province, see the dataset cards; this repository holds only the viewer.

## Recording the demo video

```bash
python araclar/sunucu.py &
python araclar/kayit.py http://localhost:8810 kareler/      # headless Chrome; pip install aiohttp
python araclar/video.py kareler/ cikti/ en                  # MP4 and GIF; pip install pillow imageio-ffmpeg
```

The camera is set from code for every frame, so the result does not depend on the machine's frame rate.

## Data sources and licences

| Data | Licence / attribution |
|---|---|
| Building footprints | Microsoft Global ML Building Footprints (ODbL) and © OpenStreetMap contributors (ODbL) |
| Roads, routing graph, landmark selection, mosque minarets and domes where tagged | © OpenStreetMap contributors (ODbL) |
| Land cover where OpenStreetMap has none | © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium (CC BY 4.0) |
| Terrain | Copernicus DEM GLO-30 (GLO-90 for five 1° cells on the eastern border). Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved |
| Floor-count model features | GHSL, European Commission Joint Research Centre |
| Tree positions and heights | High Resolution Canopy Height Maps, Meta and World Resources Institute (CC BY 4.0) |
| Tree models | Quaternius, Stylized Nature MegaKit (CC0) |
| Textures | ambientCG (CC0) |
| Car and pedestrian models | TR-Araç-3B, generated by code (CC0) |
| Istanbul traffic and incidents | Istanbul Metropolitan Municipality, [IBB Open Data Portal](https://data.ibb.gov.tr), IBB Open Data Licence |
| Route-preference model | tr-rota-tercih-minilm (Apache-2.0), based on paraphrase-multilingual-MiniLM-L12-v2 (Apache-2.0) |

The tiles and the derived BIM models are published under ODbL as
[turkiye-3b-sehir-karolari](https://huggingface.co/datasets/mvdelibas/turkiye-3b-sehir-karolari),
[turkiye-3b-yol-zemin](https://huggingface.co/datasets/mvdelibas/turkiye-3b-yol-zemin) and
[tr-onemli-yapilar-bim](https://huggingface.co/datasets/mvdelibas/tr-onemli-yapilar-bim); the trees as [tr-sehir-agaclari](https://huggingface.co/datasets/mvdelibas/tr-sehir-agaclari).

Libraries loaded from CDNs at run time: three.js 0.160 (MIT), postprocessing 6.35 (Zlib), N8AO 1.9 (ISC), web-ifc 0.0.66 (MPL-2.0),
transformers.js 4.3 (Apache-2.0), hyparquet 1.17 (MIT), hyparquet-compressors 1.1 (MIT).

The code in this repository is MIT licensed. This project is not affiliated with Microsoft, OpenStreetMap, the European Space
Agency or the Istanbul Metropolitan Municipality.

## Limits

- Heights: 0.8% of buildings have a height or floor count in OpenStreetMap; the rest come from a statistical model, off by 1.5 floors
  on average in photo checks (279 buildings in 7 provinces). Facades are a repeating texture per building type.
- Routing and the animation cover five city centres; traffic data only Istanbul.
- Lane counts, road widths and most sidewalks are inferred, not measured. Bridge deck heights come from the ground at both ends;
  there are no tunnels.
- The derived BIM models are generated by rules from a footprint and an estimated floor count. They are not surveyed.
- The realistic mode with the animation is heavy on the GPU. Use `?gercek=0` (or `?ao=0`) on weak machines.

---

## Türkçe

# Türkiye 3B Görüntüleyici

Türkiye'nin 81 ili için tarayıcıda çalışan 3B şehir görüntüleyicisi. Arazinin üstünde 22,5 milyon bina, ayrıntılı yollar, zemin örtüsü,
şehir ağaçları ve tıklayınca türetilmiş BIM (IFC) modeli açılan önemli yapılar var. Rota bulma ve kendi katmanını eklemek için küçük bir eklenti sistemi de
içinde. Saf ES modülleri ve three.js ile yazıldı: derleme adımı ve karo sunucusu gerekmez. Her karo, Hugging Face'teki il ZIP'inin
içinden HTTP Range isteğiyle doğrudan okunur.

> **Önce bunu okuyun:** bina yüksekliklerinin neredeyse tamamı ölçüm değil, model tahminidir. Fotoğrafla sınamada binaların
> ~%63'ünde ±1 kat içinde kalıyor. Cepheler, çatı renkleri, BIM ayrıntıları, araçlar ve yayalar temsilîdir. Görselleştirme, planlama
> çalışması ve eğitim için uygundur. Mühendislik, sigorta, güvenlik ya da hukuki karar için kullanılmamalı.

### Hızlı başlangıç

```bash
git clone https://github.com/mveyseldelibas/turkiye-3b-goruntuleyici
cd turkiye-3b-goruntuleyici
python araclar/sunucu.py          # ya da herhangi bir statik sunucu
# tarayıcıda: http://localhost:8810/?il=34
```

Kurulacak bir şey yok. Sayfa internet bağlantısı ister: three.js CDN'den, veri Hugging Face'ten gelir. Masaüstü Chrome'da
denendi. WebGL 2 ve `DecompressionStream("deflate-raw")` gerekir (Chrome/Edge 103+, Firefox 113+, Safari 16.4+).

| URL parametresi | Ne yapar |
|---|---|
| `il=34`, `il=istanbul`, `il=34_Istanbul` | plaka ya da adla il |
| `lon=28.977&lat=41.008` | bu noktadan başla (en yakın karo) |
| `x=19015&y=12285` | z15 karodan başla |
| `saat=ogle` / `ikindi` / `batim` / `gece` | ışık (temsilî) |
| `gercek=0` | sade çizim (doku, gök ışığı, ortam gölgesi yok; daha hızlı) |
| `ao=0` | gerçekçi çizim, ortam gölgesi kapalı |
| `panel=0` | katman paneli daraltılmış başlar |
| `kalite=hafif` / `tam` | hafif çizim (telefon ve tablette kendiliğinden açık) / tam çizim |
| `katman=bim` | türetilmiş BIM modellerini şehrin içinde yerinde göster (`bim=<kimlik>` o yapıya gider) |
| `katman=geojson&geojson=<url>` | ek katman yükle (burada kendi dosyanla GeoJSON örneği) |
| `kok=<url>` | tek tek dosyaları demo Space yerine kendi aynandan oku |
| `ek=<url>` | yol ve zemini kendi aynandan oku |

### Neler var

| Katman | Kapsam | Kaynak |
|---|---|---|
| Binalar, arazi, deniz ve göller | 81 il, 507.789 karo | [turkiye-3b-sehir-karolari](https://huggingface.co/datasets/mvdelibas/turkiye-3b-sehir-karolari) |
| Ayrıntılı yollar (yol yüzeyi, kaldırım, yaya yolu, meydan; yoğun karolarda şerit çizgisi, geçit ve ışık), köprü ve üst geçitler | 81 il | [turkiye-3b-yol-zemin](https://huggingface.co/datasets/mvdelibas/turkiye-3b-yol-zemin) |
| Zemin örtüsü, kıyı ve deniz, yer ve sokak adları, ufka kadar kaba arazi | 81 il | [turkiye-3b-yol-zemin](https://huggingface.co/datasets/mvdelibas/turkiye-3b-yol-zemin) |
| Önemli yapılar → türetilmiş BIM görünümü (IFC4) | 81 ilde 70.514 kamu yapısı ve simge yapı | [tr-onemli-yapilar-bim](https://huggingface.co/datasets/mvdelibas/tr-onemli-yapilar-bim) |
| Rota (A\*, yaya/araç, tercih sürgüleri, Türkçe serbest metinle tercih) | İstanbul, Ankara, İzmir, Sakarya, Trabzon | demo Space'teki OSM ağı; [tr-rota-tercih-minilm](https://huggingface.co/mvdelibas/tr-rota-tercih-minilm) |
| Araç ve yaya (**temsilî canlandırma**, gerçek trafik değil) | aynı 5 il | [tr-arac-3b](https://huggingface.co/datasets/mvdelibas/tr-arac-3b) modelleri |
| Ağaçlar (konum ve boy 1 m kanopi modelinden çıkarım; tür doğrulanmamış) | 81 il, 8,6 milyon ağaç | [tr-sehir-agaclari](https://huggingface.co/datasets/mvdelibas/tr-sehir-agaclari) |
| Saatlik trafik yoğunluğu, olaylar, kaza kara noktaları | İstanbul | [tr-ibb-trafik-saatlik](https://huggingface.co/datasets/mvdelibas/tr-ibb-trafik-saatlik), İBB Açık Veri |

Açık ildeki verisi olmayan katmanın kutusu pasifleşir ve yanında "(bu ilde veri yok)" yazar.

### Mimari

```
index.html            görüntüleyici: sahne, kamera, karo yöneticisi, yerleşik katmanlar, panel
bim.html              türetilmiş BIM (IFC) görünümü; önemli yapı iğnesine tıklayınca çerçevede açılır
src/ayarlar.js        veri adresleri, 81 il, URL parametreleri
src/veri.js           veri erişimi: Space dosya kataloğu, ZIP okuyucu (HTTP Range), karo dizini, önemli yapı tablosu
src/katman.js         ek katman (eklenti) kaydı
src/gercekci.js       gerçekçi çizim: PBR malzeme, gök ve görüntü tabanlı ışık, N8AO, gün saati
src/yukseklik.js      yüklü karolarda yükseklik sorgusu (zemin, yol, kaldırım)
src/arazi.js          binaları çizilen zemine oturtma, deniz ve göl yüzeyi, ufka kadar kaba arazi
src/harita_ek.js      zemin örtüsü maskesi, şehir ağaçları, yer ve sokak adları
src/kopru.js          köprü ve üst geçit: düz yol yüzeyi yerine yükseltilmiş tabliye
src/ifc3b.js          türetilmiş IFC modelini three.js nesnelerine çevirir (bim.html ve katmanlar/bim.js ortak)
src/rota.js           Web Worker: yol ağı, A*, canlandırma için rastgele yolculuklar
src/arac.js, doga.js  yedek araç/yaya modelleri, örneklenmiş ağaç modelleri
src/trafik.js, olay.js  İstanbul trafik yoğunluğu ve olay katmanları
katmanlar/            ek katmanlar (örnek: geojson.js; bim.js BIM modellerini şehirde gösterir)
araclar/              yerel sunucu, tanıtım videosu kaydı ve kurgusu
```

**Karo akışı.** Her il, veri setinde tek bir ZIP'tir (25–420 MB). Görüntüleyici açılışta yalnız ZIP'in merkez dizinini okur.
Bunun için dosyanın sonuna bir Range isteği yeter: İstanbul'un 5.340 karosu için 0,4 MB, Konya'nın 21.548 karosu için 1,6 MB. `15_<x>_<y>.glb` adlarından karo
merkezlerini çıkarır. Sonra kamera hedefinin 1,5 km yakınındaki en çok 49 karoyu ayrı ayrı Range isteğiyle alır ve tarayıcının
`DecompressionStream`'i ile açar. 2,4 km'den uzaklaşan karoları bırakır. Karonun zemin kotu ve bina sayısı GLB'nin sahne
ekstralarında durur (`origin_elev_m`, `buildings`), bu yüzden ayrı bir dizin dosyası gerekmez. Demo Space'te ayrı dosyası olan
karolar (5 ilin merkezi) oradan okunur.

**Koordinatlar.** Metre, y yukarı. Sahnenin sıfırı başlangıç karosunun merkezidir. Karo
`((lon − lon0)·kx, kot − kot0, −(lat − lat0)·ky)` noktasına konur. Başlangıç karosu çevresinde eşdikdörtgen yaklaşım kullanılır;
görüntüleyicinin yüklü tuttuğu birkaç kilometrede hata metrenin çok altındadır. `ll2dunya(lon, lat, h)` ve `dunya2ll(v)` iki yönde
çevirir.

**Katman kataloğu.** Hangi ilde hangi ek dosyanın (yol, ağaç, rota ağı, önemli yapı listesi) olduğu, Space'in dosya listesinden
Hugging Face API'siyle okunur. Space'e dosya eklenince kod değişmeden görünür. Kendi aynanda (`?kok=`) liste yoksa görüntüleyici
dosyaları dener, olmayanı atlar.

**Türetilmiş BIM.** Önemli yapı iğneleri veri setinin `yapilar.parquet` tablosundan gelir; tablo tarayıcıda hyparquet ile okunur.
İstanbul ve Trabzon'da Space'teki JSON listesi kullanılır. İğneye tıklayınca `bim.html` açılır: o tek yapının IFC dosyasını il
ZIP'inden (yine tek Range isteğiyle) alır ve web-ifc ile çizer. Kat, duvar, pencere, kapı ve çatı vardır; camilerde kubbe ve minare
de çizilir. Her birinin OSM etiketinden mi geldiği, yoksa temsilî mi olduğu yazılıdır.

### Katman ekleme

`katmanlar/` klasörüne bir modül koy ve adresle çağır: `index.html?il=34&katman=katmanim`. Panelde bir onay kutusu alır ve ilk
açıldığında kurulur. Yukarıdaki İngilizce örnek kodun aynısı geçerli: modül `{ ad, acik, kur(ctx) }` döndürür, `kur` da
`{ gorunur(acik), guncelle(hedef), kare(dt) }` nesnesini döndürür.

`ctx` içinde şunlar var: `THREE`, `sahne`, `kamera`, `kontrol` (OrbitControls), `il`, `M0` (başlangıç karosu), `ll2dunya`,
`dunya2ll`, `kot(x, z)` (sahnedeki bir noktada zemin ya da yol yüksekliği; karo yüklü değilse `null`), `Q` (URL parametreleri) ve
`kutu` (kendi denetimlerin için panel öğesi). Eksiksiz örnek `katmanlar/geojson.js`: herhangi bir GeoJSON'daki noktaları, çizgileri
ve alan sınırlarını zemine oturtur.

```
http://localhost:8810/?il=34&lon=28.977&lat=41.008&katman=geojson
http://localhost:8810/?il=6&katman=geojson&geojson=https://ornek.org/verim.geojson
```

Çekirdeği değiştirmek istersen `index.html`'deki yerleşik katmanlar da aynı düzende: `data-k` özellikli bir onay kutusu, karo
gelince çalışan bir yükleyici ve görünürlük anahtarı.

### Kendi verini sunmak

Demo Space'in klasör düzenini (`idx/`, `tiles/`, `veri/yollar*/`, `ag/`, `agac/`, `onemli/`, `trafik/`, `doku/`, `doga/`,
`arac3b/`) CORS açık herhangi bir statik sunucuya koy, görüntüleyiciyi `?kok=https://sunucun/yol` ile aç. Orada olmayan karolar
her zamanki gibi veri setinin ZIP'lerinden okunur. Karoları yeniden üretmek için veri seti kartlarına bakın; bu depoda yalnız
görüntüleyici var.

### Tanıtım videosu

```bash
python araclar/sunucu.py &
python araclar/kayit.py http://localhost:8810 kareler/      # başsız Chrome; pip install aiohttp
python araclar/video.py kareler/ cikti/ tr                  # MP4 ve GIF; pip install pillow imageio-ffmpeg
```

Kamera her karede koddan konur; sonuç makinenin kare hızına bağlı değildir.

### Veri kaynakları ve lisanslar

| Veri | Lisans / atıf |
|---|---|
| Bina tabanları | Microsoft Global ML Building Footprints (ODbL) ve © OpenStreetMap katkıcıları (ODbL) |
| Yollar, rota ağı, önemli yapı seçimi, etiketli minare ve kubbeler | © OpenStreetMap katkıcıları (ODbL) |
| OSM'nin boş bıraktığı yerde zemin örtüsü | © ESA WorldCover project 2021, contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium (CC BY 4.0) |
| Arazi | Copernicus DEM GLO-30 (doğu sınırındaki beş 1° hücrede GLO-90). Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved |
| Kat modeli öznitelikleri | GHSL, Avrupa Komisyonu Ortak Araştırma Merkezi |
| Ağaç konum ve boyları | High Resolution Canopy Height Maps, Meta ve World Resources Institute (CC BY 4.0) |
| Ağaç modelleri | Quaternius, Stylized Nature MegaKit (CC0) |
| Dokular | ambientCG (CC0) |
| Araç ve yaya modelleri | TR-Araç-3B, kodla üretildi (CC0) |
| İstanbul trafik ve olay verisi | İstanbul Büyükşehir Belediyesi, [İBB Açık Veri Portalı](https://data.ibb.gov.tr), İBB Açık Veri Lisansı |
| Rota tercih modeli | tr-rota-tercih-minilm (Apache-2.0), temel model paraphrase-multilingual-MiniLM-L12-v2 (Apache-2.0) |

Çalışırken CDN'den yüklenen kütüphaneler: three.js 0.160 (MIT), postprocessing 6.35 (Zlib), N8AO 1.9 (ISC), web-ifc 0.0.66
(MPL-2.0), transformers.js 4.3 (Apache-2.0), hyparquet 1.17 (MIT), hyparquet-compressors 1.1 (MIT).

Bu depodaki kod MIT lisanslıdır. Proje Microsoft, OpenStreetMap, Avrupa Uzay Ajansı ya da İstanbul Büyükşehir Belediyesi ile
bağlantılı değildir.

### Sınırlar

- Yükseklik: binaların %0,8'inin OpenStreetMap'te yükseklik ya da kat bilgisi var. Kalanı istatistik modelden geliyor; fotoğrafla
  sınamada ortalama 1,5 kat sapıyor (7 ilde 279 bina). Cephe, bina türüne göre tekrar eden bir dokudur.
- Rota ve canlandırma beş şehir merkezinde var, trafik verisi yalnız İstanbul'da.
- Şerit sayısı, yol genişliği ve kaldırımların çoğu ölçüm değil çıkarımdır. Köprü tabliyesinin kotu iki ucun zemininden hesaplanır;
  tünel yok.
- Türetilmiş BIM modelleri taban alanı ve tahmini kat sayısından kurallarla üretildi. Ölçülmüş değildir.
- Canlandırma açıkken gerçekçi kip ekran kartını yorar. Zayıf makinede `?gercek=0` (ya da `?ao=0`) kullanın.
