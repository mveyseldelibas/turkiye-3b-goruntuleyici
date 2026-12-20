# Gerçekçi görünüm: durum (20.12.2026, ikinci tur)

Sahip kararı: dron, yürüme, avatar ve çarpışma YOK; görünüm Meridian'da da kullanılacak. Her iyileştirme ilgili projenin katmanına bağlı bir kutudur, 81 ilde çalışır,
katman listesinden açılıp kapanır. `?cephe=foto` VARSAYILAN KAPALI; karar sahipte. Uydu görüntüsü yok (Esri kullanılamaz).

## Katman listesi kutuları
| Kutu | Bağlı katman | Ne yapar | Varsayılan |
|---|---|---|---|
| Renk derecelendirme ve vinyet | Gerçekçi görünüm | tonlamadan sonra ekran geçişi: S eğrisi, gölgede serin / ışıkta sıcak ton, doygunluk, hafif vinyet (`src/gercekci.js`) | açık; telefon hafif kipinde yok |
| Cephe: sıva lekesi ve yağmur izi | 3B bina | cephe gölgelendiricisinde sıva lekesi (desen tekrarını kırar), pencere altı yağmur izi | açık; telefon hafif kipinde kapalı başlar |
| Ağaçlarda rüzgâr sallanması + şiddet / gelen yön ayarı | Şehir Ağaçları | örnekli ağaç ağlarında tepe gölgelendiricisi (`src/ruzgar.js`): yön boyunca ilerleyen esinti dalgası, ağaç başına faz, boya göre doğal salınım, yaprak titremesi; tepe boyunun %4-9'u kadar eğilir, gövde dibi oynamaz | açık, şiddet 1, KB |
| Taç gölgelemesi | Şehir Ağaçları | taçta alttan üste iç gölge, yaprak kümesi başına ton, güneşli tepede sarımsı yeşil | açık |
| Asfalt aşınması: ton yamaları | Yol Detay / yol-zemin | `y_ana` asfaltında ton yamaları | açık |
| Kaldırım ve ada köşesi düzeltmesi | Yol Detay / yol-zemin | eski veri için geçici yama (köşe kotunu yüzeye oturtur). Karoda `kaldirim_kot: 2` işareti varsa (yeniden üretilmiş veri) yama atlanır | açık |
| `?cephe=foto` (URL) | 3B bina | OGW cephe kitaplığı (yapay zekâ üretimi doku) | KAPALI |

URL: `?ruzgar=0..2` şiddet, `?ruzgaryon=<derece>` rüzgârın geldiği yön, `?grade=0` derecelendirmeyi kapatır.

## Rüzgâr
Önceki sürüm genliği çok küçüktü (0,02-0,03 birim, yavaş) ve durağan görüntüde fark edilmiyordu. Yeni: model metresinde eğilme, ortak esinti dalgası, şiddet ve yön ayarı.
Kayıt: `basvuru/gorseller/3b-gercekci/ruzgar.mp4` (ve `.gif`), 8 sn, 15 kare/sn, Sakarya Güllük Parkı. Kare farkı ölçümü: kareler arası ortalama 0,3 gri seviye, 5 sn arayla 0,8; sallanma gözle görülür.
Kayıt araçları: `araclar/ruzgar_kayit.py` (başsız Chrome, zaman `window.RZ_SABIT` ile sabitlenir), `araclar/ruzgar_video.py`.
Sınır: gölge haritası ağaç gölgesini sallamaz.

## Kaldırım hatası: kök neden ve kalıcı düzeltme
Kök neden `tr-3b-sehir-glb/kod/yol6.py` (yol v6 üretimi): `y_kaldirim` ve `y_ada` çokgenleri yalnız halka köşelerinde kulak kesmeyle üçgenleniyordu (mapbox_earcut).
Üçgenler çokgenin öbür ucuna uzanan ince yelpaze üçgenleriydi; iç noktalar köşe kotundan doğrusal geliyor, arazi yüzeyinden 0,3 m ile 7-10 m arası sapıyordu. Ayrıca %11 üçgen aşağı bakıyordu (tek taraflı malzemede görünmez).
Düzeltme (`dolgu_ucgen`, `bol`): kısıtlı Delaunay (`shapely.constrained_delaunay_triangles`) + en uzun kenarı bölme (kenar > 6 m ya da kenar ortasında arazi 1,2 cm'den fazla sapıyorsa; 0,3 m'ye kadar),
her köşenin kotu `zemin_kot` ile arazi yüzeyinden, tüm yüzler yukarı. Aynı yol kavşak dolgusu (`y_ana`/`y_ara` köşe dolgusu) için de geçerli. GLB `extras`: `kaldirim_kot: 2`.

Ölçüm (en yoğun 15 karo; üçgen merkezleri ve kenar ortaları; arazi yüzeyi + 25/22 cm'ye göre):

| il | en büyük sapma (eski → yeni) | p99 | ince üçgen oranı (en küçük açı < 10°) | üçgen sayısı |
|---|---|---|---|---|
| Sakarya | 736 cm → 2,3 cm | 95 → 1,0 cm | %83 → %3,3 | 488 bin → 702 bin |
| İstanbul | 990 cm → 4,9 cm | 165 → 1,1 cm | %81 → %3,5 | 641 bin → 1,22 milyon |
| İzmir | 676 cm → 4,2 cm | 113 → 1,1 cm | %80 → %3,4 | 682 bin → 1,25 milyon |

En uzun kenar 430-595 m → 6,7 m. Görsel: `v4_kaldirim_once.jpg` / `v4_kaldirim_sonra.jpg` (eski veride kaldırım yarı gömülü soluk şeritler, yenisinde sürekli döşeme).

## Yeniden üretim
Betik: `turkiye-3b-harita-katman/kod/yol_duzelt81.py` (önceden v6 olan karo kümesi aynen yeniden üretilir; GLB'ler diske yazılmadan ZIP'e girer; il il paketlenir, `--yukle` ile HF'ye gider; yarıda kalırsa aynı komutla sürer, durum `log/yol_duzelt81*.json`).
Veri durumu aşağıdaki bölümde.

## Denetim (yerel sunucu, başsız Chrome, GPU)
Sakarya, İstanbul, İzmir, Ankara, Muğla: masaüstü 1280x800 ve mobil 375x812; konsolda yakalanmamış hata yok, yatay taşma yok (scrollWidth = pencere genişliği); katman kutuları ikişer kez açılıp kapatıldı, hata yok.
Mobil panel 375 px'e sığıyor. Eski bağlantılar (`?il=`, `?v=`) çalışıyor. Telefon hafif kipinde derecelendirme geçişi yok, cephe lekesi kapalı başlar; gerçek telefonda kare hızı ölçülmedi.
Görseller: `basvuru/gorseller/3b-gercekci/v4_*.jpg`.

## Bilinen
- Pencerelerde uzaktan moiré (sahte oda gölgelendiricisi, düşük kare hızı).
- `?cephe=foto`: pencere içi sahte oda ve gece ışığı yok, desenler tekrar ediyor (yapay zekâ dokusu).
- Yazılım GL'de kare hızı anlamsız; gerçek GPU/iPhone ölçümü yok.
- Eski karolarda (yeniden üretilmemiş iller) geçici yama sürüyor; yama yüzeyin 10-14 cm üstüne oturtur.

## Meridian (salt okunur, dokunulmadı)
GLB ve 3D Tiles çıktısı değişmedi; rüzgâr, taç ve cephe değişiklikleri çalışma anında malzeme / gölgelendirici. Meridian isterse `src/ruzgar.js` ve `src/gercekci.js` ayrı alınabilir.

## Lisanslar
OGW'den kod kopyalanmadı; cephe kitaplığı yalnız `?cephe=foto` seçeneğinde, MIT/CC0 (THIRD_PARTY_NOTICES.md). Uydu görüntüsü yok. Yeni gölgelendirici kodlarının hepsi kendi yazımımız.

## Veri durumu (yol ZIP'leri, HF `mvdelibas/turkiye-3b-yol-zemin`)
- Kod yayında: GitHub `main` c6f8777; HF Space'ler `onemli-yapilar-bim` (797511a) ve `turkiye-3b-sehir-demo` (56a809e) güncellendi, canlı sayfalar masaüstü + mobil denetlendi.
- Sakarya: 491 v6 karosunun hepsi yeniden üretildi, tam paket hazır (4.245 dosya, 277 MB; eski 257 MB, +%7,7); yeni karoda yukarı bakan üçgen %99,97. İzmir paketleniyor. İstanbul'un tam paketi üretilmedi (disk: C boşluğu 2-5 GB), en yoğun 15 karo ölçüldü.
- **81 il HF yüklemesi YAPILMADI**: toplu yazma otomatik izin denetiminde reddedildi (herkese açık veri setinin 81 dosyasını üzerine yazma). Veri değişene kadar görüntüleyicideki geçici yama eski karolarda çalışır.
  Onaydan sonra: `python kod/yol_duzelt81.py --yukle --is=0/3` (ve 1/3, 2/3), ardından `python kod/yayin_kontrol.py`; `HF_README.md` (sürüm notu hazır) yüklenir.
- Ölçüm (ekran görüntüsü, önce → sonra, 6 görünüm ortalaması): doygunluk +%22, kontrast (luma std) +%7, sıcaklık (R-B) +%27, parlaklık -%4.
