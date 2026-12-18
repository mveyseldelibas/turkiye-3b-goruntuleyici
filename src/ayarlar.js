// Veri kaynakları. Depoda veri yok: her şey Hugging Face'teki açık veri setlerinden ve demo Space'ten HTTP ile okunur.
// Data sources. No data is bundled: everything is fetched over HTTP from open Hugging Face datasets and the demo Space.
//
// URL parametreleri / URL parameters
//   ?kok=<url>   Space yerine kendi aynanız (aynı klasör düzeni) / your own mirror with the Space's folder layout
//   ?il=34       il: plaka, "34_Istanbul" ya da "istanbul" / province by plate number, id or name
//   ?lon=..&lat=..  başlangıç noktası / start position
//   ?katman=geojson&geojson=<url>  ek katman / extra plug-in layer (katmanlar/<ad>.js)

const Q = new URLSearchParams(location.search);
export const HF = "https://huggingface.co";
export const SPACE_ADI = "mvdelibas/turkiye-3b-sehir-demo";
const SPACE_KOK = `${HF}/spaces/${SPACE_ADI}/resolve/main`;

// Tek tek dosyalar (karo dizini, gerçek yollar, yol ağı, ağaçlar, önemli yapılar, trafik, dokular, araç modelleri)
export const KOK = (Q.get("kok") || SPACE_KOK).replace(/\/$/, "");
export const VARSAYILAN_KOK = KOK === SPACE_KOK;
// Hangi ilde hangi katmanın dosyası var: Space'in dosya listesi (HF API). Kendi aynanızda bu yoksa dosyalar denenir, 404 sessizce atlanır.
export const KATALOG_API = VARSAYILAN_KOK ? `${HF}/api/spaces/${SPACE_ADI}/tree/main` : null;

// 81 ilin bina karoları: il başına bir ZIP (mvdelibas/turkiye-3b-sehir-karolari, ODbL). Karo, HTTP Range ile ZIP'in içinden okunur.
export const KARO_ZIP = il => `${HF}/datasets/mvdelibas/turkiye-3b-sehir-karolari/resolve/main/tiles/${il}.zip`;
// Ayrıntılı yollar, zemin örtüsü + deniz maskesi, yer adları ve uzak arazi: il başına ZIP (mvdelibas/turkiye-3b-yol-zemin, ODbL)
// Hafif çizim: telefon ve tablette kendiliğinden (?kalite=tam kapatır, ?kalite=hafif açar)
export const HAFIF = Q.get("kalite") === "hafif" || (Q.get("kalite") !== "tam" && matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 900);
export const EK_KOK = (Q.get("ek") || `${HF}/datasets/mvdelibas/turkiye-3b-yol-zemin/resolve/main`).replace(/\/$/, "");
// Önemli yapıların türetilmiş BIM modelleri (mvdelibas/tr-onemli-yapilar-bim, ODbL): il ZIP'i + bütün yapıların tablosu
export const BIM_ZIP = il => `${HF}/datasets/mvdelibas/tr-onemli-yapilar-bim/resolve/main/ifc_${il}.zip`;
export const BIM_TABLO = `${HF}/datasets/mvdelibas/tr-onemli-yapilar-bim/resolve/main/yapilar.parquet`;
export const BIM_SAYFA = `${HF}/datasets/mvdelibas/tr-onemli-yapilar-bim`;
// İstanbul "Şimdi" kipi: İBB canlı trafik indeksinin saatlik kopyası (Türkiye'deki bir bilgisayardan yazılır)
export const CANLI_INDEKS = "https://raw.githubusercontent.com/mveyseldelibas/ibb-trafik-indeks/main/canli.json";
export const IBB_CANLI = "https://api.ibb.gov.tr/tkmservices/api/TrafficData/v1/TrafficIndex_Sc1_Cont";

export const ILLER = ["01_Adana", "02_Adiyaman", "03_Afyonkarahisar", "04_Agri", "05_Amasya", "06_Ankara", "07_Antalya", "08_Artvin", "09_Aydin",
  "10_Balikesir", "11_Bilecik", "12_Bingol", "13_Bitlis", "14_Bolu", "15_Burdur", "16_Bursa", "17_Canakkale", "18_Cankiri", "19_Corum",
  "20_Denizli", "21_Diyarbakir", "22_Edirne", "23_Elazig", "24_Erzincan", "25_Erzurum", "26_Eskisehir", "27_Gaziantep", "28_Giresun",
  "29_Gumushane", "30_Hakkari", "31_Hatay", "32_Isparta", "33_Mersin", "34_Istanbul", "35_Izmir", "36_Kars", "37_Kastamonu", "38_Kayseri",
  "39_Kirklareli", "40_Kirsehir", "41_Kocaeli", "42_Konya", "43_Kutahya", "44_Malatya", "45_Manisa", "46_Kahramanmaras", "47_Mardin",
  "48_Mugla", "49_Mus", "50_Nevsehir", "51_Nigde", "52_Ordu", "53_Rize", "54_Sakarya", "55_Samsun", "56_Siirt", "57_Sinop", "58_Sivas",
  "59_Tekirdag", "60_Tokat", "61_Trabzon", "62_Tunceli", "63_Sanliurfa", "64_Usak", "65_Van", "66_Yozgat", "67_Zonguldak", "68_Aksaray",
  "69_Bayburt", "70_Karaman", "71_Kirikkale", "72_Batman", "73_Sirnak", "74_Bartin", "75_Ardahan", "76_Igdir", "77_Yalova", "78_Karabuk",
  "79_Kilis", "80_Osmaniye", "81_Duzce"];

// Görünen adlar (Türkçe karakterli)
export const IL_AD = { "02_Adiyaman": "Adıyaman", "04_Agri": "Ağrı", "09_Aydin": "Aydın", "10_Balikesir": "Balıkesir", "12_Bingol": "Bingöl", "17_Canakkale": "Çanakkale",
  "18_Cankiri": "Çankırı", "19_Corum": "Çorum", "21_Diyarbakir": "Diyarbakır", "23_Elazig": "Elazığ", "26_Eskisehir": "Eskişehir",
  "29_Gumushane": "Gümüşhane", "34_Istanbul": "İstanbul", "35_Izmir": "İzmir", "39_Kirklareli": "Kırklareli", "40_Kirsehir": "Kırşehir",
  "43_Kutahya": "Kütahya", "46_Kahramanmaras": "Kahramanmaraş", "48_Mugla": "Muğla", "49_Mus": "Muş", "50_Nevsehir": "Nevşehir", "51_Nigde": "Niğde",
  "59_Tekirdag": "Tekirdağ", "63_Sanliurfa": "Şanlıurfa", "64_Usak": "Uşak", "71_Kirikkale": "Kırıkkale", "73_Sirnak": "Şırnak",
  "74_Bartin": "Bartın", "76_Igdir": "Iğdır", "78_Karabuk": "Karabük", "81_Duzce": "Düzce" };
export const ilAd = il => IL_AD[il] || il.slice(3);

// "34", "34_Istanbul", "istanbul", "İstanbul" → "34_Istanbul"
export function ilBul(s) {
  if (!s) return null;
  const sade = x => x.toLocaleLowerCase("tr").replace(/[ıi̇]/g, "i").normalize("NFD").replace(/[̀-ͯ]/g, "");
  const n = sade(String(s).trim());
  return ILLER.find(il => il === s || il.slice(0, 2) === n.padStart(2, "0") || sade(il.slice(3)) === n || sade(ilAd(il)) === n) || null;
}
