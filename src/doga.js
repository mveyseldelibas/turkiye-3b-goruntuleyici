// Yakın ağaçlar: Quaternius "Stylized Nature MegaKit" (Standard, CC0 1.0) glTF modelleri, örneklenmiş (instanced).
// Konum ve yükseklik atlas ağaç noktalarından (Meta/WRI 1 m kanopi); TÜR DOĞRULANMAMIŞTIR, model seçimi yalnız taç biçimine göre temsilîdir.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// taç biçimi (b): 0 yuvarlak, 1 oval, 2 konik, 3 dar konik, 4 çalı
export const TUR = { 0: ["CommonTree_5", "CommonTree_3", "CommonTree_4"], 1: ["CommonTree_3", "CommonTree_4"],
  2: ["Pine_5", "Pine_4", "Pine_2"], 3: ["Pine_5", "Pine_4"], 4: ["Bush_Common", "Bush_Common_Flowers"] };

export async function dogaYukle(sahne, N = 2500, kok = "doga/") {
  const L = new GLTFLoader(), modeller = {}, c = new THREE.Color();
  const adlar = [...new Set(Object.values(TUR).flat())];
  await Promise.all(adlar.map(ad => L.loadAsync(kok + ad + ".gltf").then(g => {
    g.scene.updateMatrixWorld(true);
    const parcalar = []; let ymax = 0;
    g.scene.traverse(o => { if (!o.isMesh) return;
      const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.computeBoundingBox(); ymax = Math.max(ymax, geo.boundingBox.max.y);
      const m = o.material; if (m.map) m.map.anisotropy = 8;
      if (/Leaves|Leaf|Flowers/i.test(m.name)) { m.transparent = false; m.alphaTest = 0.3; m.side = THREE.DoubleSide; m.roughness = 0.8; }
      const im = new THREE.InstancedMesh(geo, m, N); im.count = 0; im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
      for (let i = 0; i < N; i++) { const k = Math.random(); im.setColorAt(i, c.setRGB(0.82 + k * 0.18, 0.86 + Math.random() * 0.14, 0.72 + k * 0.2)); }  // hafif ton farkı
      sahne.add(im); parcalar.push(im); });
    modeller[ad] = { parcalar, h: ymax, n: 0 };
  })));
  return { modeller, N, gorunur(v) { for (const md of Object.values(modeller)) for (const p of md.parcalar) p.visible = v; } };
}
