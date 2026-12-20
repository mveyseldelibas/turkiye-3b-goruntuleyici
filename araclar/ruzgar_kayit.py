"""Rüzgâr kısa kaydı: başsız Chrome (CDP) ile kare dizisi alır / records a short wind clip as a PNG frame sequence.

    python araclar/sunucu.py 8815 &
    python araclar/ruzgar_kayit.py http://localhost:8815 kareler/ [sure_sn] [siddet] [gelen_yon]
    # sonra: python araclar/ruzgar_video.py kareler/ cikti/ruzgar

Rüzgâr zamanı window.RZ_SABIT ile kareye sabitlenir, kamera sabit kalır; kareler makine hızından bağımsızdır (15 kare/sn).
Gerekenler: Google Chrome, `pip install aiohttp`.
"""
import asyncio, base64, json, os, subprocess, sys, tempfile
import aiohttp

CHROME = os.environ.get("CHROME", r"C:\Program Files\Google\Chrome\Application\chrome.exe")
FPS, G, Y = 15, 1280, 720
YOL = "/?il=54&lon=30.3948&lat=40.7569&panel=0&saat=ikindi"
KAM = "const h=kontrol.target;h.set(60,6,-200);kamera.position.set(10,14,-130);kontrol.update();guncelle();"


async def ana(kok, cikti, sure=8.0, siddet=1.0, yon=315):
    os.makedirs(cikti, exist_ok=True); profil = tempfile.mkdtemp(prefix="tr3b_chrome_")
    p = subprocess.Popen([CHROME, "--headless=new", "--remote-debugging-port=0", f"--user-data-dir={profil}", f"--window-size={G},{Y}",
                          "--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist", "--no-first-run", "about:blank"],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        async with aiohttp.ClientSession() as s:
            dosya = os.path.join(profil, "DevToolsActivePort")
            for _ in range(100):
                if os.path.exists(dosya) and open(dosya).read().strip(): break
                await asyncio.sleep(0.2)
            port = int(open(dosya).read().split()[0])
            h = await (await s.get(f"http://127.0.0.1:{port}/json")).json()
            async with s.ws_connect([x for x in h if x["type"] == "page"][0]["webSocketDebuggerUrl"], max_msg_size=0) as ws:
                n = [0]

                async def cmd(m, **pr):
                    n[0] += 1; i = n[0]; await ws.send_str(json.dumps({"id": i, "method": m, "params": pr}))
                    async for msg in ws:
                        d = json.loads(msg.data)
                        if d.get("id") == i: return d

                async def ev(js):
                    d = await cmd("Runtime.evaluate", expression=js, awaitPromise=True, returnByValue=True)
                    r = d.get("result", {})
                    if "exceptionDetails" in r: print("JS hata:", str(r["exceptionDetails"])[:300])
                    return r.get("result", {}).get("value")

                async def bekle(kosul, sn=120):
                    return await ev(f"new Promise(r=>{{const t0=Date.now();const f=()=>({kosul})||Date.now()-t0>{sn * 1000}?r(!!({kosul})):setTimeout(f,300);f()}})")

                await cmd("Page.enable"); await cmd("Runtime.enable")
                await cmd("Emulation.setDeviceMetricsOverride", width=G, height=Y, deviceScaleFactor=1, mobile=False)
                await cmd("Page.navigate", url=kok + YOL + f"&ruzgar={siddet}&ruzgaryon={yon}"); await asyncio.sleep(2)
                print("yükleniyor", await bekle("window.hazir && window.hazir()"))
                await ev(KAM); await asyncio.sleep(5); await bekle("window.hazir && window.hazir()", 60)
                adet = int(sure * FPS)
                for i in range(adet):
                    await ev(f"window.RZ_SABIT={i / FPS};ciz();1"); await asyncio.sleep(0.05)
                    d = await cmd("Page.captureScreenshot", format="png")
                    open(os.path.join(cikti, f"ruzgar_{i:04d}.png"), "wb").write(base64.b64decode(d["result"]["data"]))
                print(adet, "kare")
    finally:
        p.terminate(); import shutil, time; time.sleep(1.5); shutil.rmtree(profil, ignore_errors=True)


if __name__ == "__main__":
    a = sys.argv
    asyncio.run(ana(a[1].rstrip("/"), a[2], float(a[3]) if len(a) > 3 else 8.0, float(a[4]) if len(a) > 4 else 1.0, int(a[5]) if len(a) > 5 else 315))
