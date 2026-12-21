#!/usr/bin/env python3
"""
Spiroweb – lokaler Server mit automatischer Nachrichten-Aktualisierung
----------------------------------------------------------------------
Liefert die statische Seite aus und stellt unter /api/news.json die
aktuellsten Nachrichten bereit. Ein Hintergrund-Thread holt die RSS-Feeds
regelmäßig neu, damit die Seite beim Öffnen und während des Betriebs
automatisch frische Meldungen anzeigt.

Aufruf:  python3 tools/serve.py            (Port 8765)
         python3 tools/serve.py --open     (öffnet zusätzlich den Browser)
         python3 tools/serve.py --refresh 120
"""
import argparse
import importlib.util
import json
import os
import threading
import time
import webbrowser
from datetime import datetime, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BUILDER = os.path.join(ROOT, "tools", "build-data.py")


def load_builder():
    spec = importlib.util.spec_from_file_location("spiroweb_build_data", BUILDER)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


class NewsFeed:
    def __init__(self, refresh_seconds):
        self.refresh_seconds = max(15, int(refresh_seconds))
        self.lock = threading.Lock()
        self.news = None
        self.fetched_at = 0.0
        self.builder = load_builder()

    def refresh(self, force=False):
        with self.lock:
            now = time.time()
            if not force and self.news is not None and now - self.fetched_at < self.refresh_seconds:
                return self.news
            self.builder.FEED_CACHE.clear()
            news = self.builder.build_news()
            news["updatedAt"] = datetime.now(timezone.utc).isoformat(timespec="seconds")
            self.news = news
            self.fetched_at = time.time()
            print(f"[news] {len(news['items'])} Meldungen · Stand {news['timestamp']}", flush=True)
            return news

    def start(self):
        def initial():
            try:
                self.refresh(force=True)
            except Exception as e:  # noqa: BLE001
                print(f"[news] Erste Aktualisierung fehlgeschlagen: {type(e).__name__}: {e}", flush=True)

        def loop():
            while True:
                time.sleep(self.refresh_seconds)
                try:
                    self.refresh(force=True)
                except Exception as e:  # noqa: BLE001
                    print(f"[news] Aktualisierung fehlgeschlagen: {type(e).__name__}: {e}", flush=True)

        threading.Thread(target=initial, daemon=True).start()
        threading.Thread(target=loop, daemon=True).start()


class Handler(SimpleHTTPRequestHandler):
    feed = None

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        if self.path.split("?", 1)[0].startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def _send_json(self, status, payload):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        route = self.path.split("?", 1)[0]
        if route == "/api/news.json":
            try:
                self._send_json(200, self.feed.refresh())
            except Exception as e:  # noqa: BLE001
                self._send_json(502, {"error": f"{type(e).__name__}: {e}"})
            return
        super().do_GET()


def main():
    parser = argparse.ArgumentParser(description="Spiroweb lokaler Server mit Live-Nachrichten")
    parser.add_argument("--port", type=int, default=8765, help="Port (Standard: 8765)")
    parser.add_argument("--host", default="127.0.0.1", help="Bind-Adresse (Standard: 127.0.0.1)")
    parser.add_argument("--refresh", type=int, default=300,
                        help="Nachrichten-Intervall in Sekunden (Standard: 300 = 5 Minuten)")
    parser.add_argument("--open", action="store_true", help="Browser nach dem Start öffnen")
    args = parser.parse_args()

    feed = NewsFeed(args.refresh)
    Handler.feed = feed

    httpd = None
    port = args.port
    for _ in range(20):
        try:
            httpd = ThreadingHTTPServer((args.host, port), Handler)
            break
        except OSError:
            port += 1
    if httpd is None:
        print("Kein freier Port gefunden.", flush=True)
        return 1

    url = f"http://{args.host}:{port}/"
    minutes = max(1, args.refresh // 60)
    print(f"Spiroweb läuft auf {url}", flush=True)
    print(f"Nachrichten werden alle {minutes} Min. automatisch aktualisiert "
          f"(API: {url}api/news.json). Mit Ctrl+C beenden.", flush=True)

    feed.start()
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nServer beendet.", flush=True)
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
