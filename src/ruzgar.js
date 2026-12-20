// Ağaçlarda rüzgâr: tepe gölgelendiricisi eki (örnekli ağlar). Yalnız görsel; veri değişmez.
// Üç katman: (1) esinti dalgası: yön boyunca ilerleyen, tüm şehirde birlikte görünen sallanma (ağaçlar aynı yöne eğilip toparlanır),
// (2) her ağacın kendi faz farkı ve boyuna göre doğal salınımı (uzun ağaç yavaş, kısa ağaç hızlı), (3) yaprak titremesi (taç üstünde, küçük genlik).
// Yer değiştirme model metresinde hesaplanır: tepe, boyunun yaklaşık %4-9'u kadar eğilir (şiddete göre); gövde dibi oynamaz.
import * as THREE from "three";
export const RZ = { value: 0 };                       // zaman (sn)
export const RK = { value: 1 };                       // 0 = rüzgâr kapalı (katman listesindeki onay kutusu)
export const RY = { value: new THREE.Vector2(0.7071, 0.7071) };   // rüzgârın ESTİĞİ yön (dünya x = doğu, z = güney); varsayılan kuzeybatıdan
export const RS = { value: 1 };                       // şiddet 0..2 (1 = hafif-orta esinti)
export function ruzgarYonu(geldigiDerece) {          // pusula derecesi: rüzgârın GELDİĞİ yön (0 = kuzeyden, 90 = doğudan)
  const r = (geldigiDerece + 180) * Math.PI / 180; RY.value.set(Math.sin(r), -Math.cos(r)); }
export const TG = { value: 1 };                       // 1 = taç gölgelemesi açık (katman listesi: Şehir Ağaçları altında)
// o.taban: geometri orijininin zeminden yüksekliği (ölçek birimiyle; yuvarlak taç merkezi ~2,2, konik ~0,8, gövde ve glTF ağaçlar 0);
// o.yaprak: yaprak titremesi ve taç gölgelemesi (yaprak/taç malzemeleri); o.genlik: 0,03 = tam
export function ruzgarUygula(m, o = {}) {
  if (!m || m.userData.ruzgar) return; m.userData.ruzgar = true;
  const eski = m.onBeforeCompile, taban = (o.taban ?? 0).toFixed(2), yaprak = o.yaprak ? 1 : 0, g = ((o.genlik ?? 0.03) / 0.03).toFixed(3);
  m.onBeforeCompile = function (sh, r) {
    if (eski) eski.call(this, sh, r);
    sh.uniforms.uRz = RZ; sh.uniforms.uRk = RK; sh.uniforms.uRy = RY; sh.uniforms.uRs = RS; sh.uniforms.uTg = TG;
    const pv = THREE.ShaderChunk.project_vertex.replace("mvPosition = modelViewMatrix * mvPosition;", `
      #ifdef USE_INSTANCING
      { float sc = max(length(instanceMatrix[1].xyz), 1e-3);
        float hw = max(transformed.y + ${taban}, 0.0) * sc;           // zemin üstü yükseklik (m, yaklaşık)
        vTy = clamp(hw / 12.0, 0.0, 1.0); vLp = transformed;
        float bn = clamp(hw / 9.0, 0.0, 1.6);                         // 9 m ağaç = 1
        float b = pow(bn, 1.5) * uRk * uRs * ${g};
        vec2 ip = vec2(instanceMatrix[3].x, instanceMatrix[3].z);
        float ph = dot(ip, vec2(0.37, 0.53));
        float ypos = dot(ip, uRy);                                    // esinti dalgası rüzgâr yönünde ilerler
        float gust = 0.5 + 0.5 * sin(ypos * 0.035 - uRz * (0.9 + 0.7 * uRs) + sin(ip.x * 0.004) * 2.0);
        gust = gust * gust;
        float dogal = sin(uRz * (2.4 - 0.08 * min(sc * 9.0, 14.0)) * (0.8 + 0.4 * uRs) + ph);   // boya göre doğal salınım
        float egim = 0.35 + 1.15 * gust + 0.35 * dogal * (0.4 + 0.6 * gust);                    // rüzgâr yönünde eğilme
        vec2 yan = vec2(-uRy.y, uRy.x);
        float yanSal = sin(uRz * 1.9 + ph * 1.7 + ypos * 0.05) * 0.28 * (0.3 + gust);
        float yaprak = sin(uRz * 9.0 + ph * 3.0 + transformed.x * 7.0 + transformed.z * 5.0 + transformed.y * 11.0) * 0.025 * uRk * uRs * ${g} * smoothstep(0.3, 1.0, bn) * ${yaprak}.0;
        vec2 d = (uRy * egim + yan * yanSal) * b * 0.9 * 9.0 * 0.06 + vec2(yaprak, yaprak * 0.7);
        mvPosition.x += d.x; mvPosition.z += d.y; mvPosition.y -= length(d) * 0.12 * step(0.0, hw);     // eğilirken tepe hafif alçalır
      }
      #endif
      mvPosition = modelViewMatrix * mvPosition;`);
    sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nuniform float uRz, uRk, uRs;\nuniform vec2 uRy;\nvarying float vTy; varying vec3 vLp;")
      .replace("#include <project_vertex>", pv);
    // taç gölgelemesi: alttan üste koyudan aydınlığa (iç gölge), yaprak kümesi başına ton ve güneş alan tepede sarımsı yeşil
    if (yaprak) sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uTg; varying float vTy; varying vec3 vLp;\nfloat tH(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }")
      .replace("#include <color_fragment>", `#include <color_fragment>
      { vec3 q = floor(vLp * 5.0); float k = tH(q) * 0.5 + tH(floor(vLp * 11.0)) * 0.5;
        float ic = mix(0.68, 1.22, smoothstep(0.0, 0.85, vTy));
        vec3 ton = mix(vec3(1.0), vec3(1.10, 1.06, 0.82), smoothstep(0.55, 1.0, vTy) * (0.4 + 0.6 * k));
        diffuseColor.rgb *= mix(vec3(1.0), ton * ic * (0.86 + 0.28 * k), uTg); }`);
  };
  m.customProgramCacheKey = () => "ruzgar3_" + g + "_" + taban + "_" + yaprak; m.needsUpdate = true;
}
