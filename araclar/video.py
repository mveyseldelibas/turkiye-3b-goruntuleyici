"""Kareleri yazılı tanıtım videosuna ve GIF'e çevirir / turns recorded frames into a captioned MP4 and a GIF.

    python araclar/video.py kareler/ cikti/ [tr|en]

Gerekenler / needs: `pip install pillow imageio-ffmpeg` (ya da PATH'te ffmpeg). Kareler araclar/kayit.py'den gelir.
"""
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

try:
    import imageio_ffmpeg
    FF = imageio_ffmpeg.get_ffmpeg_exe()
except ImportError:
    FF = shutil.which("ffmpeg")

FPS = 15


def font(ad, boy):
    for yol in (f"C:/Windows/Fonts/{ad}.ttf", f"/usr/share/fonts/truetype/dejavu/{'DejaVuSans-Bold' if ad.endswith('b') else 'DejaVuSans'}.ttf"):
        if os.path.exists(yol):
            return ImageFont.truetype(yol, boy)
    return ImageFont.load_default()


B, O, S = font("segoeuib", 40), font("segoeui", 26), font("segoeui", 17)
YAZI = {
    "tr": {"baslik": "Türkiye 3B Görüntüleyici", "alt": "81 il · 22,5 milyon bina · tarayıcıda, açık kaynak",
           "atif": "Bina tabanları: Microsoft, © OpenStreetMap katkıcıları (ODbL) · Arazi: Copernicus DEM · Yüksekliklerin çoğu model tahmini",
           "a_istanbul": "İstanbul · Sultanahmet", "b_bim": "Tıkla: türetilmiş BIM (IFC) · renk ve ayrıntı temsilî",
           "c_trabzon": "Trabzon · araç ve yayalar temsilî canlandırma", "d_erzurum": "Erzurum · karolar il ZIP'inden okunuyor",
           "e_gece": "İstanbul · Galata · gece (temsilî ışık)"},
    "en": {"baslik": "Türkiye 3D Viewer", "alt": "81 provinces · 22.5 million buildings · in the browser, open source",
           "atif": "Footprints: Microsoft, © OpenStreetMap contributors (ODbL) · Terrain: Copernicus DEM · Most heights are model estimates",
           "a_istanbul": "Istanbul · Sultanahmet", "b_bim": "Click: derived BIM (IFC) · colours and details are representative",
           "c_trabzon": "Trabzon · cars and people are a simulation, not real traffic", "d_erzurum": "Erzurum · tiles streamed from a ZIP",
           "e_gece": "Istanbul · Galata · night (representative lighting)"},
}


def etiketle(im, dil, sahne):
    y = YAZI[dil]
    im = im.convert("RGBA"); kat = Image.new("RGBA", im.size, (0, 0, 0, 0)); d = ImageDraw.Draw(kat)
    w = max(d.textlength(y["baslik"], font=B), d.textlength(y["alt"], font=O)) + 36
    d.rounded_rectangle((22, 20, 22 + w, 124), 14, fill=(255, 255, 255, 215))
    d.text((40, 28), y["baslik"], font=B, fill=(29, 39, 51, 255)); d.text((40, 82), y["alt"], font=O, fill=(70, 80, 92, 255))
    yer = y[sahne]; w = d.textlength(yer, font=O)
    d.rounded_rectangle((im.width - w - 60, 20, im.width - 22, 70), 12, fill=(255, 255, 255, 215))
    d.text((im.width - w - 41, 28), yer, font=O, fill=(29, 39, 51, 255))
    w = d.textlength(y["atif"], font=S)
    d.rectangle((0, im.height - 32, im.width, im.height), fill=(255, 255, 255, 200))
    d.text(((im.width - w) / 2, im.height - 28), y["atif"], font=S, fill=(50, 60, 72, 255))
    return Image.alpha_composite(im, kat).convert("RGB")


def ana(kare_k, cikti, diller):
    kare_k, cikti = Path(kare_k), Path(cikti); cikti.mkdir(parents=True, exist_ok=True)
    kareler = sorted(kare_k.glob("*_*.png"))
    for dil in diller:
        tmp = Path(tempfile.mkdtemp(prefix="tr3b_video_"))
        for i, k in enumerate(kareler):
            sahne = k.stem.rsplit("_", 1)[0]
            ic = Image.open(k)
            etiketle(ic, dil, sahne).save(tmp / f"k{i:05d}.jpg", quality=92)
        mp4 = cikti / f"turkiye-3b-goruntuleyici-{dil}.mp4"
        subprocess.run([FF, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(tmp / "k%05d.jpg"),
                        "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "23", "-preset", "slow", "-movflags", "+faststart", str(mp4)], check=True)
        print(mp4, round(mp4.stat().st_size / 1e6, 1), "MB")
        if dil == "en":  # README GIF'i: İngilizce yazılı, küçük
            gif = cikti / "turkiye-3b-goruntuleyici.gif"
            subprocess.run([FF, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(tmp / "k%05d.jpg"), "-vf",
                            "fps=6,scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4",
                            str(gif)], check=True)
            print(gif, round(gif.stat().st_size / 1e6, 1), "MB")
        shutil.rmtree(tmp)


if __name__ == "__main__":
    ana(sys.argv[1], sys.argv[2], sys.argv[3:] or ["tr", "en"])
