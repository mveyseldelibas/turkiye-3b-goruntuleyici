"""Tanıtım videosunun karelerini başsız Chrome ile alır / records demo-video frames with headless Chrome (CDP).

    python araclar/sunucu.py &                      # önce yerel sunucu / start the local server first
    python araclar/kayit.py http://localhost:8810 kareler/ [c_trabzon,d_erzurum]   # isteğe bağlı: yalnız bu sahneler

Gerekenler / needs: Google Chrome, `pip install aiohttp`. Kareler kareler/<sahne>_NNNN.png olarak yazılır;
videoya çevirmek için araclar/video.py. Kamera her karede koddan konur ve sahne window.ciz() ile çizilir,
bu yüzden kareler makinenin hızından bağımsızdır (15 kare/sn).
"""
import asyncio
import base64
import json
import math
import os
import subprocess
import sys
import tempfile

import aiohttp

CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
FPS = 15
G, Y = 1280, 720

# (sahne, adres, süre sn, kamera yolu); kamera: t (0..1) -> (açı, uzaklık, yükseklik)
SAHNELER = [
    ("a_istanbul", "/?il=34&lon=28.9775&lat=41.0070&panel=0&saat=ikindi", 6.0, lambda t: (2.2 + 0.9 * t, 520 - 120 * t, 300 - 60 * t)),
    ("b_bim", "/bim.html?il=34&bid={bid}", 5.0, None),
    ("c_trabzon", "/?il=61&lon=39.7262&lat=41.0050&panel=0&saat=ogle", 6.0, lambda t: (3.6 + 0.5 * t, 330, 170)),
    ("d_erzurum", "/?il=25&panel=0&saat=ikindi", 4.5, lambda t: (0.8 + 0.7 * t, 700, 420)),
    ("e_gece", "/?il=34&lon=28.9740&lat=41.0256&panel=0&saat=gece", 4.5, lambda t: (4.0 + 0.6 * t, 480, 230)),
]


async def ana(kok, cikti, sadece=None):
    os.makedirs(cikti, exist_ok=True)
    profil = tempfile.mkdtemp(prefix="tr3b_chrome_")
    p = subprocess.Popen([CHROME, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={profil}",
                          f"--window-size={G},{Y}", "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist",
                          "--no-first-run", "about:blank"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        async with aiohttp.ClientSession() as s:
            # Chrome boş bir port seçip profil klasörüne yazar: başka bir Chrome'a bağlanma riski yok
            dosya = os.path.join(profil, "DevToolsActivePort")
            for _ in range(100):
                if os.path.exists(dosya) and open(dosya).read().strip():
                    break
                await asyncio.sleep(0.2)
            port = int(open(dosya).read().split()[0])
            h = await (await s.get(f"http://127.0.0.1:{port}/json")).json()
            ws_url = [x for x in h if x["type"] == "page"][0]["webSocketDebuggerUrl"]
            async with s.ws_connect(ws_url, max_msg_size=0) as ws:
                n = [0]

                async def cmd(m, **pr):
                    n[0] += 1; i = n[0]; await ws.send_str(json.dumps({"id": i, "method": m, "params": pr}))
                    async for msg in ws:
                        d = json.loads(msg.data)
                        if d.get("id") == i:
                            return d

                async def ev(js):
                    d = await cmd("Runtime.evaluate", expression=js, awaitPromise=True, returnByValue=True)
                    r = d.get("result", {})
                    if "exceptionDetails" in r:
                        print("JS hata:", r["exceptionDetails"].get("exception", {}).get("description", r["exceptionDetails"])[:300])
                    return r.get("result", {}).get("value")

                async def bekle(kosul, sn=90):
                    return await ev(f"new Promise(r=>{{const t0=Date.now();const f=()=>({kosul})||Date.now()-t0>{sn * 1000}?r(!!({kosul})):setTimeout(f,300);f()}})")

                async def kare(ad, i):
                    d = await cmd("Page.captureScreenshot", format="png")
                    open(os.path.join(cikti, f"{ad}_{i:04d}.png"), "wb").write(base64.b64decode(d["result"]["data"]))

                await cmd("Page.enable"); await cmd("Runtime.enable")
                await cmd("Emulation.setDeviceMetricsOverride", width=G, height=Y, deviceScaleFactor=1, mobile=False)
                bid = None
                for ad, yol, sure, kam in SAHNELER:
                    if sadece and ad not in sadece:
                        continue
                    if ad == "b_bim":
                        if not bid:
                            continue
                        yol = yol.format(bid=bid)
                    await cmd("Page.navigate", url=kok + yol); await asyncio.sleep(2)
                    adet = int(sure * FPS)
                    if ad == "b_bim":
                        print(ad, await bekle("document.getElementById('durum')?.textContent.includes('çizildi')", 120))
                        await asyncio.sleep(4)
                        for i in range(adet):  # bim.html'in kendi kamerası: hedef etrafında döndür
                            await ev(f"(()=>{{const k=window.kontrol_,c=window.kamera_;const d=c.position.clone().sub(k.target);"
                                     f"d.applyAxisAngle({{x:0,y:1,z:0,isVector3:true}},{0.6 / adet});"
                                     f"c.position.copy(k.target).add(d);window.ciz();return 1}})()")
                            await asyncio.sleep(0.03); await kare(ad, i)
                        continue
                    print(ad, "yükleniyor", await bekle("window.hazir && window.hazir()", 120))
                    if ad == "a_istanbul":  # BIM sahnesi için ekrandaki adı olan en büyük önemli yapı
                        await bekle("window.ONEMLI && window.ONEMLI.yapilar.length > 0", 60)
                        bid = await ev("(()=>{const h=kontrol.target;const L=ONEMLI.yapilar.filter(y=>y.ad&&y.ad.length>3&&y.tur!=='ibadet');"
                                       "const d=y=>{const p=[(y.lon-28.9775)*84000,(y.lat-41.007)*111000];return Math.hypot(...p)};"
                                       "L.sort((a,b)=>(d(a)<1500?0:1)-(d(b)<1500?0:1)||b.alan-a.alan);return L[0]?.bid})()")
                        print(" BIM için:", bid)
                    if ad == "c_trabzon":  # temsilî araç ve yaya
                        await ev("document.querySelector('#katman input[data-k=\"canli\"]').click()")
                        await bekle("window.canli && window.canli.ajan.length > 50 && window.canli.tum", 60)
                        for _ in range(60):
                            await ev("canliAdim(0.1)")
                    for i in range(adet):
                        a, r, y = kam(i / max(1, adet - 1))
                        await ev(f"(()=>{{const h=kontrol.target;kamera.position.set(h.x+Math.cos({a})*{r},h.y+{y},h.z+Math.sin({a})*{r});"
                                 f"kontrol.update();guncelle();{'canliAdim(1/15);' if ad == 'c_trabzon' else ''}ciz();return 1}})()")
                        if i == 0:
                            await bekle("window.hazir && window.hazir()", 60); await asyncio.sleep(4); await ev("ciz()")
                        await kare(ad, i)
                    print(ad, adet, "kare")
    finally:
        p.terminate()


if __name__ == "__main__":
    asyncio.run(ana(sys.argv[1].rstrip("/"), sys.argv[2], sys.argv[3].split(",") if len(sys.argv) > 3 else None))
