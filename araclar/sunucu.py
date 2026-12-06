"""Yerel deneme sunucusu / local dev server (yalnız standart kütüphane / stdlib only).

    python araclar/sunucu.py            # http://localhost:8810
    python araclar/sunucu.py 9000

`python -m http.server` da çalışır; ama bazı Windows kurulumlarında .js dosyaları text/plain olarak gider ve
tarayıcı ES modüllerini açmaz. Bu betik türleri sabitler. Veri sunmaz: veri Hugging Face'ten okunur.
On some Windows setups `python -m http.server` serves .js as text/plain, which browsers refuse for ES modules.
"""
import functools
import http.server
import pathlib
import sys

KOK = pathlib.Path(__file__).resolve().parent.parent
TURLER = {".js": "text/javascript", ".mjs": "text/javascript", ".json": "application/json",
          ".geojson": "application/geo+json", ".html": "text/html; charset=utf-8", ".wasm": "application/wasm"}


class Isleyici(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TURLER}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8810
    sunucu = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Isleyici, directory=str(KOK)))
    print(f"http://localhost:{port}/  (Ctrl+C ile durdur)")
    sunucu.serve_forever()
