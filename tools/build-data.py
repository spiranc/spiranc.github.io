#!/usr/bin/env python3
"""
Spiroweb – Snapshot-Builder
---------------------------
Holt die öffentlichen Portal-Inhalte der Datenquelle (Nachrichten-XML, Radio-API,
TV-Liste, RSS-Feeds, Wetter-Fallback) und legt
sie als statische Datendateien + Bilder im Projekt ab. So läuft die Seite komplett
ohne Werbung, ohne Tracker und ohne Server. Das eigene Branding (Logo, Icons,
OG-Bild) wird NICHT von der Quelle geladen, sondern liegt in images/.

Aufruf:  python3 tools/build-data.py
"""
import json
import os
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://www.shkabaj.net"
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE


def fetch(url, timeout=25, retries=2):
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(url, headers={
                "User-Agent": UA,
                "Accept": "*/*",
                "Accept-Language": "sq,en;q=0.8",
            })
            with urllib.request.urlopen(req, timeout=timeout, context=CTX) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(1 + attempt)
    raise last


def fetch_text(url, **kw):
    return fetch(url, **kw).decode("utf-8", "ignore")


def save_binary(url, dest, max_bytes=None):
    try:
        data = fetch(url, timeout=25)
    except Exception as e:  # noqa: BLE001
        print(f"   ! {url} -> {type(e).__name__}: {str(e)[:70]}")
        return False
    if max_bytes and len(data) > max_bytes:
        print(f"   ! {url} zu groß ({len(data)} bytes), übersprungen")
        return False
    with open(dest, "wb") as fh:
        fh.write(data)
    return True


def clean(s):
    if s is None:
        return ""
    s = re.sub(r"<!\[CDATA\[|\]\]>", "", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = (s.replace("&amp;", "&").replace("&quot;", '"').replace("&#039;", "'")
          .replace("&#39;", "'").replace("&lt;", "<").replace("&gt;", ">")
          .replace("&nbsp;", " ").replace("&euml;", "ë").replace("&Euml;", "Ë")
          .replace("&ccedil;", "ç").replace("&Ccedil;", "Ç"))
    return re.sub(r"\s+", " ", s).strip()


def xml_field(block, tag):
    m = re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", block, re.S)
    return clean(m.group(1)) if m else ""


# --------------------------------------------------------------------------
# 1. Top-News (shkabaj.xml)
# --------------------------------------------------------------------------
def build_news():
    print("• Top-News …")
    xml = fetch_text(f"{BASE}/news/updates/shkabaj.xml")
    timestamp = xml_field(xml, "newsTimestamp")
    blocks = re.findall(r"<news\b[^>]*>(.*?)</news>", xml, re.S)
    items = []
    downloaded_src = set()
    for b in blocks:
        title = xml_field(b, "title")
        if not title:
            continue
        img_name = xml_field(b, "imageURI")
        src_logo = xml_field(b, "sourceImageURI")
        t = xml_field(b, "timeUpdated")
        pretty_time = ""
        if re.fullmatch(r"\d{8}", t):
            # MMDDHHMM  ->  DD.MM. · HH:MM
            pretty_time = f"{t[2:4]}.{t[0:2]}. · {t[4:6]}:{t[6:8]}"
        item = {
            "title": title,
            "description": xml_field(b, "description"),
            "articleURI": xml_field(b, "articleURI") or xml_field(b, "internalStoryURI"),
            "sourceName": xml_field(b, "sourceName"),
            "imageCredit": xml_field(b, "imageCredit"),
            "time": pretty_time,
            "image": "",
            "sourceLogo": "",
            "webURI": xml_field(b, "webURI"),
            "videoURI": xml_field(b, "videoURI"),
        }
        if img_name and "/" not in img_name and ".." not in img_name:
            dest = os.path.join(ROOT, "images", "news", img_name)
            if not os.path.exists(dest):
                save_binary(f"{BASE}/news/updates/{urllib.parse.quote(img_name)}", dest, 900_000)
            if os.path.exists(dest):
                item["image"] = f"images/news/{img_name}"
        if src_logo:
            base_name = os.path.basename(src_logo.split("?")[0])
            if base_name and base_name not in downloaded_src:
                downloaded_src.add(base_name)
                dest = os.path.join(ROOT, "images", "sources", base_name)
                save_binary(BASE + src_logo if src_logo.startswith("/") else src_logo, dest, 400_000)
            dest = os.path.join(ROOT, "images", "sources", base_name)
            if os.path.exists(dest):
                item["sourceLogo"] = f"images/sources/{base_name}"
        items.append(item)
    print(f"   {len(items)} Meldungen, {sum(1 for i in items if i['image'])} Bilder")
    return {"timestamp": timestamp, "items": items}


# --------------------------------------------------------------------------
# 2. Radio-API
# --------------------------------------------------------------------------
def build_radios():
    print("• Radio-Liste …")
    data = json.loads(fetch_text(f"{BASE}/radio/api/get_radios.php"))
    radios = []
    for r in data.get("radios", []):
        if str(r.get("ShowOnWeb", "1")) not in ("1", "True", "true"):
            continue
        name = clean(r.get("RadioName"))
        if not name:
            continue
        logo = r.get("Logo") or ""
        if logo.startswith("//"):
            logo = "https:" + logo
        # Logo lokal spiegeln (Fallback: Remote-URL), damit die Liste auch offline hübsch bleibt
        local_logo = ""
        if logo:
            base_name = os.path.basename(logo.split("?")[0])
            if base_name and re.fullmatch(r"[A-Za-z0-9._-]+", base_name):
                radio_dir = os.path.join(ROOT, "images", "radio")
                os.makedirs(radio_dir, exist_ok=True)
                dest = os.path.join(radio_dir, base_name)
                if not os.path.exists(dest):
                    save_binary(logo if logo.startswith("http") else BASE + logo, dest, 300_000)
                if os.path.exists(dest):
                    local_logo = f"images/radio/{base_name}"
        radios.append({
            "id": r.get("id"),
            "name": name,
            "url": clean(r.get("RadioUrl")),
            "location": clean(r.get("RadioLocation")),
            "logo": local_logo or logo,
            "stream": (r.get("StreamingUrl") or "").strip(),
            "type": r.get("StationType") or "",
            "listenings": int(r.get("Listenings") or 0),
            "weight": int(r.get("PositionWeight") or 0),
        })
    print(f"   {len(radios)} Sender")
    return radios


# --------------------------------------------------------------------------
# 3. TV-Sender
# --------------------------------------------------------------------------
def build_tv():
    print("• TV-Sender …")
    page = fetch_text(f"{BASE}/tv.html")
    out = []
    seen = set()
    for m in re.finditer(r'<li class="col-md-3 isotope-item[^"]*">([\s\S]*?)</li>', page):
        b = m.group(1)
        href = (re.search(r'<a href="([^"]+)"', b) or [None, ""])[1]
        img = (re.search(r'<img[^>]*src="([^"]+)"', b) or [None, ""])[1]
        name = clean((re.search(r"<b>([\s\S]*?)</b>", b) or [None, ""])[1])
        city = clean((re.search(r"</b><br>\s*([^<]+)<br>", b) or [None, ""])[1])
        site = (re.search(r'<a href="([^"]+)">www\.', b) or [None, ""])[1]
        if not name or name in seen:
            continue
        seen.add(name)
        local_img = ""
        if img:
            base_name = os.path.basename(img)
            dest = os.path.join(ROOT, "images", "tv", base_name)
            if not os.path.exists(dest):
                save_binary(f"{BASE}/{img}", dest, 500_000)
            if os.path.exists(dest):
                local_img = f"images/tv/{base_name}"
        out.append({"name": name, "city": city, "href": href, "site": site, "logo": local_img})
    print(f"   {len(out)} Sender")
    return out


# --------------------------------------------------------------------------
# 4. RSS-Feeds der Rubriken "Lajmet e fundit"
# --------------------------------------------------------------------------
FEEDS = [
    ("kosove", "Kosovë", [
        ("Evropa e Lirë", "https://www.evropaelire.org/", "https://www.evropaelire.org/api/zkmioem$im"),
        ("Telegrafi", "https://www.telegrafi.com/", "https://www.telegrafi.com/category/lajme/kosove/feed/"),
        ("Ekonomia Online", "https://ekonomiaonline.com/", "https://ekonomiaonline.com/category/politike/feed/"),
        ("Kallxo", "https://www.kallxo.com/", "https://kallxo.com/feed/"),
        ("KosovaPress", "https://www.kosovapress.com/", "https://kosovapress.com/category/lajme/feed/"),
    ]),
    ("shqiperi", "Shqipëri", [
        ("BalkanWeb", "https://www.balkanweb.com/", "https://www.balkanweb.com/kategoria/shqiperia/feed/"),
        ("Vizion Plus", "https://www.vizionplus.tv/", "https://www.vizionplus.tv/lajme/vendi/feed/"),
        ("ABC News", "http://abcnews.al/", "http://abcnews.al/kategoria/aktualitet/feed/"),
    ]),
    ("maqedoni", "Maqedoni", [
        ("Telegrafi", "https://www.telegrafi.com/", "https://telegrafi.com/category/lajme/maqedoni/feed/"),
        ("TV 21", "https://tv21.tv/", "https://tv21.tv/category/maqedoni/feed/"),
    ]),
    ("diaspore", "Diasporë & Botë", [
        ("Albinfo", "https://www.albinfo.ch/", "https://www.albinfo.ch/e-diaspora/feed/"),
        ("Evropa e Lirë", "https://www.evropaelire.org/", "https://www.evropaelire.org/api/zq_itek$iq"),
        ("Deutsche Welle", "https://www.dw.com/sq/fokus/s-10250", "https://rss.dw.com/syndication/feeds/TB_alb_shkabj.5655-mrss.xml"),
    ]),
    ("showbiz", "Showbiz", [
        ("Kosovarja", "https://www.kosovarja-ks.com/", "https://www.kosovarja-ks.com/category/showbiz/feed/"),
        ("Telegrafi Magazina", "https://www.telegrafi.com/", "https://telegrafi.com/category/magazina/feed/"),
        ("Revista Who", "https://revistawho.com/", "https://revistawho.com/feed/"),
    ]),
    ("sport", "Sport", [
        ("Telegrafi Sport", "https://www.telegrafi.com/sport", "https://www.telegrafi.com/category/lajme/sport/feed/"),
        ("Top Channel Sport", "http://top-channel.tv/sport/", "http://top-channel.tv/sport/feed/"),
    ]),
    ("teknologji", "Teknologji", [
        ("Telegrafi Teknologji", "https://www.telegrafi.com/teknologji", "https://www.telegrafi.com/category/lajme/teknologji/feed/"),
        ("PCWorld Albanian", "https://pcworld.al/", "https://pcworld.al/feed/"),
    ]),
]


def parse_rss(text, limit=6):
    items = []
    # RSS <item>
    blocks = re.findall(r"<item\b[^>]*>([\s\S]*?)</item>", text, re.I)
    if blocks:
        for b in blocks[:limit * 2]:
            title = clean(xml_field(b, "title"))
            link = clean(xml_field(b, "link"))
            if not link:
                m = re.search(r'<link[^>]*href="([^"]+)"', b)
                link = m.group(1) if m else ""
            if title and link:
                items.append({"title": title, "link": link})
            if len(items) >= limit:
                break
    else:
        # Atom <entry>
        for b in re.findall(r"<entry\b[^>]*>([\s\S]*?)</entry>", text, re.I):
            title = clean(xml_field(b, "title"))
            m = re.search(r'<link[^>]*rel="alternate"[^>]*href="([^"]+)"', b) or re.search(r'<link[^>]*href="([^"]+)"', b)
            link = m.group(1) if m else ""
            if title and link:
                items.append({"title": title, "link": link})
            if len(items) >= limit:
                break
    return items


def build_feeds():
    print("• Rubriken-Feeds …")
    cats = []
    for cid, cname, feeds in FEEDS:
        fout = []
        for name, site, url in feeds:
            try:
                text = fetch_text(url, timeout=15, retries=1)
                items = parse_rss(text, 6)
            except Exception as e:  # noqa: BLE001
                print(f"   ! {name}: {type(e).__name__} {str(e)[:60]}")
                items = []
            print(f"   {cname} / {name}: {len(items)}")
            if items:
                fout.append({"name": name, "site": site, "items": items})
        cats.append({"id": cid, "name": cname, "feeds": fout})
    return cats


# --------------------------------------------------------------------------
# 5b. Wetter-Snapshot (Fallback, falls Open-Meteo offline/nicht erreichbar ist)
# --------------------------------------------------------------------------
WEATHER_PLACES = [
    ("Kosovë", [("Prishtinë", 42.6629, 21.1655), ("Prizren", 42.2139, 20.7397),
                ("Pejë", 42.6593, 20.2887), ("Gjakovë", 42.3803, 20.4308),
                ("Mitrovicë", 42.8914, 20.866), ("Ferizaj", 42.3702, 21.1553),
                ("Gjilan", 42.4635, 21.4694)]),
    ("Shqipëri", [("Tiranë", 41.3275, 19.8187), ("Durrës", 41.3246, 19.4565),
                  ("Vlorë", 40.4667, 19.4897), ("Shkodër", 42.0683, 19.5126),
                  ("Elbasan", 41.1125, 20.0822), ("Korçë", 40.6186, 20.7808)]),
    ("Maqedoni", [("Shkup", 41.9981, 21.4254), ("Tetovë", 41.9987, 20.9714),
                  ("Gostivar", 41.7961, 20.9082), ("Dibër", 41.5244, 20.5242),
                  ("Strugë", 41.1778, 20.6783), ("Manastir", 41.0297, 21.3292)]),
]


def build_weather():
    print("• Wetter-Snapshot …")
    out = {}
    total = sum(len(cities) for _, cities in WEATHER_PLACES)
    for _country, cities in WEATHER_PLACES:
        for name, lat, lon in cities:
            url = ("https://api.open-meteo.com/v1/forecast?latitude=%s&longitude=%s"
                   "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,"
                   "weather_code,wind_speed_10m"
                   "&daily=weather_code,temperature_2m_max,temperature_2m_min,"
                   "precipitation_probability_max"
                   "&timezone=auto&forecast_days=5&wind_speed_unit=kmh") % (lat, lon)
            try:
                data = json.loads(fetch_text(url, timeout=15, retries=1))
                out[f"{lat},{lon}"] = {"current": data.get("current", {}),
                                       "daily": data.get("daily", {})}
            except Exception as e:  # noqa: BLE001
                print(f"   ! {name}: {type(e).__name__} {str(e)[:60]}")
    print(f"   {len(out)} von {total} Orten")
    return out


def main():
    os.makedirs(os.path.join(ROOT, "data"), exist_ok=True)
    news = build_news()
    radios = build_radios()
    tv = build_tv()
    feeds = build_feeds()
    weather = build_weather()

    payload = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "news": news,
        "radios": radios,
        "tv": tv,
        "categories": feeds,
        "weather": weather,
    }
    js = ("/* Automatisch erzeugt von tools/build-data.py – nicht manuell bearbeiten */\n"
          "window.SPIROWEB_DATA = " + json.dumps(payload, ensure_ascii=False, indent=1) + ";\n")
    with open(os.path.join(ROOT, "data", "site-data.js"), "w", encoding="utf-8") as fh:
        fh.write(js)
    print("Fertig -> data/site-data.js")


if __name__ == "__main__":
    sys.exit(main())
