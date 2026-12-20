"""ruzgar_kayit.py karelerini MP4 (H.264) ve GIF'e çevirir.   python araclar/ruzgar_video.py kareler/ cikti/ruzgar
Gerekenler: `pip install pillow imageio-ffmpeg`."""
import subprocess, sys, tempfile
from pathlib import Path
import imageio_ffmpeg
from PIL import Image

kare, cikti = Path(sys.argv[1]), Path(sys.argv[2]); FPS = 15
ff = imageio_ffmpeg.get_ffmpeg_exe()
subprocess.run([ff, "-y", "-loglevel", "error", "-framerate", str(FPS), "-i", str(kare / "ruzgar_%04d.png"), "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20",
                "-movflags", "+faststart", str(cikti.with_suffix(".mp4"))], check=True)
K = sorted(kare.glob("ruzgar_*.png"))[::2]   # GIF: her 2. kare, 800 px genişlik
G = [Image.open(p).convert("RGB").resize((800, 450), Image.LANCZOS).quantize(128, dither=Image.Dither.NONE) for p in K]
G[0].save(cikti.with_suffix(".gif"), save_all=True, append_images=G[1:], duration=int(2000 / FPS), loop=0, optimize=True)
print(cikti.with_suffix(".mp4"), cikti.with_suffix(".gif"))
