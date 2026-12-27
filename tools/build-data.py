#!/usr/bin/env python3
"""
Spiroweb – Snapshot-Builder
---------------------------
Holt die öffentlichen Portal-Inhalte der Datenquelle (Nachrichten-XML, Radio-API,
RSS-Feeds, Wetter-Fallback) und legt
sie als statische Datendateien + Bilder im Projekt ab. So läuft die Seite komplett
ohne Werbung, ohne Tracker und ohne Server. Das eigene Branding (Logo, Icons,
OG-Bild) wird NICHT von der Quelle geladen, sondern liegt in images/.

Aufruf:  python3 tools/build-data.py
"""
import hashlib
import html as html_lib
import json
import os
import re
import ssl
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

try:
    from zoneinfo import ZoneInfo
    LOCAL_TZ = ZoneInfo("Europe/Belgrade")
except Exception:  # noqa: BLE001
    LOCAL_TZ = timezone(timedelta(hours=1))

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "https://www.shkabaj.net"
UA = ("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/124.0 Safari/537.36")

CTX = ssl.create_default_context()
CTX.check_hostname = False
CTX.verify_mode = ssl.CERT_NONE


def _ascii_url(url):
    """Kodiert Nicht-ASCII-Zeichen in URLs (z. B. 'ë' bei DW-Artikeln) percent-kodiert."""
    parts = urllib.parse.urlsplit(url)
    netloc = parts.netloc
    try:
        netloc.encode("ascii")
    except UnicodeEncodeError:
        userinfo, _, hostport = netloc.rpartition("@")
        host, colon, port = hostport.partition(":")
        host = host.encode("idna").decode("ascii")
        netloc = (userinfo + "@" if userinfo else "") + host + (colon + port if colon else "")
    path = urllib.parse.quote(parts.path, safe="/%:@!$&'()*+,;=-._~")
    query = urllib.parse.quote(parts.query, safe="=&%/:?@!$'()*+,;[]-._~")
    return urllib.parse.urlunsplit((parts.scheme, netloc, path, query, parts.fragment))


def fetch(url, timeout=25, retries=2):
    last = None
    for attempt in range(retries + 1):
        try:
            req = urllib.request.Request(_ascii_url(url), headers={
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


def save_binary(url, dest, max_bytes=None, timeout=25, retries=2):
    try:
        data = fetch(url, timeout=timeout, retries=retries)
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
    s = html_lib.unescape(s)
    s = (s.replace("\xa0", " ").replace("&nbsp;", " "))
    return re.sub(r"\s+", " ", s).strip()


def xml_field(block, tag):
    m = re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", block, re.S)
    return clean(m.group(1)) if m else ""


# --------------------------------------------------------------------------
# 1. Top-News (aktuellste Meldungen direkt aus den RSS-Feeds)
# --------------------------------------------------------------------------
FEED_CACHE = {}
SOURCE_LOGOS = {
    "Telegrafi": "images/sources/telegrafi.png",
    "Ekonomia Online": "images/sources/eo.png",
    "Kallxo": "images/sources/kallxo.png",
    "Kallxo.com": "images/sources/kallxo.png",
    "KosovaPress": "images/sources/kp.png",
    "Evropa e Lirë": "images/sources/rel.png",
    "Radio Evropa e Lirë": "images/sources/rel.png",
}


def feed_text(url):
    if url in FEED_CACHE:
        return FEED_CACHE[url]
    try:
        text = fetch_text(url, timeout=15, retries=1)
    except Exception as e:  # noqa: BLE001
        print(f"   ! Feed nicht erreichbar: {url.split('/')[2]} ({type(e).__name__})")
        text = None
    FEED_CACHE[url] = text
    return text


def _parse_date(block):
    for tag in ("pubDate", "published", "updated", "dc:date"):
        m = re.search(rf"<{tag}[^>]*>(.*?)</{tag}>", block, re.S | re.I)
        if not m:
            continue
        raw = re.sub(r"<!\[CDATA\[|\]\]>", "", m.group(1)).strip()
        try:
            dt = parsedate_to_datetime(raw)
        except Exception:  # noqa: BLE001
            try:
                dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
            except Exception:  # noqa: BLE001
                continue
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    return None


def _first_image(block):
    m = re.search(r"<enclosure\b[^>]*\burl=\"([^\"]+)\"", block, re.I)
    if m and (re.search(r'type="image/', block, re.I) or not re.search(r"<enclosure\b[^>]*type=", block, re.I)):
        return html_lib.unescape(m.group(1))
    m = re.search(r"<media:content\b[^>]*\burl=\"([^\"]+)\"", block, re.I)
    if m:
        tag = re.search(r"<media:content\b[^>]*>", block, re.I)
        if not tag or not re.search(r'medium="(?!image)', tag.group(0), re.I):
            return html_lib.unescape(m.group(1))
    m = re.search(r"<media:thumbnail\b[^>]*\burl=\"([^\"]+)\"", block, re.I)
    if m:
        return html_lib.unescape(m.group(1))
    for tag in ("description", "summary", "content:encoded", "content"):
        m = re.search(rf"<{tag}[^>]*>([\s\S]*?)</{tag}>", block, re.I)
        if m:
            img = re.search(r"<img[^>]*\bsrc=[\"']([^\"']+)[\"']", m.group(1), re.I)
            if img:
                return html_lib.unescape(img.group(1))
    return ""


def _short_description(block, limit=230):
    for tag in ("description", "summary", "content:encoded", "content"):
        m = re.search(rf"<{tag}[^>]*>([\s\S]*?)</{tag}>", block, re.I)
        if not m:
            continue
        text = clean(m.group(1))
        if text:
            if len(text) > limit:
                text = text[:limit].rsplit(" ", 1)[0].rstrip(" ,.;:") + "…"
            return text
    return ""


def parse_feed_items(text, limit=None):
    """Parst RSS-<item> bzw. Atom-<entry> inkl. Datum, Bild und Beschreibung."""
    out = []
    blocks = re.findall(r"<item\b[^>]*>([\s\S]*?)</item>", text, re.I)
    if blocks:
        for b in blocks:
            title = clean(xml_field(b, "title"))
            link = xml_field(b, "link")
            if not link:
                m = re.search(r'<link[^>]*href="([^"]+)"', b)
                link = html_lib.unescape(m.group(1)) if m else ""
            if not title or not link:
                continue
            out.append({
                "title": title,
                "link": link,
                "dt": _parse_date(b),
                "description": _short_description(b),
                "image": _first_image(b),
            })
            if limit and len(out) >= limit:
                break
    else:
        for b in re.findall(r"<entry\b[^>]*>([\s\S]*?)</entry>", text, re.I):
            title = clean(xml_field(b, "title"))
            m = re.search(r'<link[^>]*rel="alternate"[^>]*href="([^"]+)"', b) or re.search(r'<link[^>]*href="([^"]+)"', b)
            link = html_lib.unescape(m.group(1)) if m else ""
            if not title or not link:
                continue
            out.append({
                "title": title,
                "link": link,
                "dt": _parse_date(b),
                "description": _short_description(b),
                "image": _first_image(b),
            })
            if limit and len(out) >= limit:
                break
    return out


def _og_image(html_text, base_url):
    """Liest das Vorschaubild (og:image / twitter:image) aus einer Artikel-Seite."""
    if not html_text:
        return ""
    patterns = (
        r'<meta[^>]+(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["\'][^>]+content=["\']([^"\']+)["\']',
        r'<meta[^>]+content=["\']([^"\']+)["\'][^>]+(?:property|name)=["\'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["\']',
        r'<link[^>]+rel=["\']image_src["\'][^>]+href=["\']([^"\']+)["\']',
    )
    for pattern in patterns:
        m = re.search(pattern, html_text, re.I)
        if not m:
            continue
        url = html_lib.unescape(m.group(1)).strip()
        if url.startswith("//"):
            url = "https:" + url
        elif url.startswith("/"):
            url = urllib.parse.urljoin(base_url, url)
        if url.startswith("http"):
            return url
    return ""


def _fetch_og_image(item):
    if item.get("image"):
        return
    try:
        html_text = fetch(item["link"], timeout=20, retries=1).decode("utf-8", "ignore")
    except Exception:  # noqa: BLE001
        return
    img = _og_image(html_text, item["link"])
    if img:
        item["image"] = img


def _save_news_image(url):
    if not url or not url.startswith("http"):
        return ""
    parsed = urllib.parse.urlparse(url)
    ext = os.path.splitext(parsed.path)[1].lower()
    if ext not in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
        ext = ".jpg"
    name = "rss_" + hashlib.sha1(url.encode("utf-8")).hexdigest()[:14] + ext
    dest = os.path.join(ROOT, "images", "news", name)
    if not os.path.exists(dest):
        save_binary(url, dest, 2_500_000, timeout=20, retries=1)
    return f"images/news/{name}" if os.path.exists(dest) else ""


def build_news():
    print("• Top-News …")
    general = {"kosove", "shqiperi", "maqedoni", "diaspore"}
    pool = []
    for cid, _cname, feeds in FEEDS:
        if cid not in general:
            continue
        for name, site, url in feeds:
            text = feed_text(url)
            if not text:
                continue
            for it in parse_feed_items(text):
                if not it["dt"]:
                    continue
                it = dict(it)
                it["sourceName"] = name
                it["site"] = site
                pool.append(it)

    pool.sort(key=lambda x: x["dt"], reverse=True)
    selected = []
    seen_titles = set()
    seen_links = set()
    per_source = {}

    promo_re = re.compile(r"\b(AEG|Globe|kupon|zbritje|ofert[ëe]|kursimet|zbuloni botën)\b", re.I)

    def take(item, cap=None):
        key = re.sub(r"[^a-z0-9]+", "", item["title"].lower())[:70]
        if not key or key in seen_titles or item["link"] in seen_links:
            return False
        if promo_re.search(item["title"]):
            return False
        if cap is not None and per_source.get(item["sourceName"], 0) >= cap:
            return False
        seen_titles.add(key)
        seen_links.add(item["link"])
        per_source[item["sourceName"]] = per_source.get(item["sourceName"], 0) + 1
        selected.append(item)
        return True

    for it in pool:
        if take(it, cap=3) and len(selected) >= 18:
            break
    if len(selected) < 18:
        for it in pool:
            if take(it) and len(selected) >= 18:
                break
    selected.sort(key=lambda x: x["dt"], reverse=True)

    # Feeds ohne Bildangabe: Vorschaubild (og:image) von der Artikel-Seite holen
    missing = [it for it in selected if not it.get("image")]
    if missing:
        with ThreadPoolExecutor(max_workers=8) as pool:
            list(pool.map(_fetch_og_image, missing))
        # Zweite Runde, einzeln: manche Seiten blocken parallele Anfragen
        for it in [x for x in selected if not x.get("image")]:
            _fetch_og_image(it)
            time.sleep(0.4)

    def build_item(it):
        dt_local = it["dt"].astimezone(LOCAL_TZ)
        return {
            "title": it["title"],
            "description": it["description"],
            "articleURI": it["link"],
            "sourceName": it["sourceName"],
            "sourceLogo": SOURCE_LOGOS.get(it["sourceName"], ""),
            "imageCredit": "",
            "time": dt_local.strftime("%d.%m. · %H:%M"),
            "image": _save_news_image(it["image"]),
            "webURI": "",
            "videoURI": "",
        }

    with ThreadPoolExecutor(max_workers=6) as pool:
        items = list(pool.map(build_item, selected))
    timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    print(f"   {len(items)} Meldungen, {sum(1 for i in items if i['image'])} Bilder")
    if items:
        print(f"   neueste: {items[0]['time']} · {items[0]['sourceName']} · {items[0]['title'][:60]}")
    return {
        "timestamp": timestamp,
        "updatedAt": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "items": items,
    }


def prune_news_images(news):
    """Entfernt nicht mehr verwendete, automatisch geladene RSS-Bilder."""
    keep = {os.path.basename(it.get("image", "")) for it in news.get("items", []) if it.get("image")}
    folder = os.path.join(ROOT, "images", "news")
    if not os.path.isdir(folder):
        return
    removed = 0
    for name in os.listdir(folder):
        if name.startswith("rss_") and name not in keep:
            try:
                os.remove(os.path.join(folder, name))
                removed += 1
            except OSError:
                pass
    if removed:
        print(f"   {removed} alte RSS-Bilder entfernt")


# --------------------------------------------------------------------------
# 2. Radio-API
# --------------------------------------------------------------------------
# Zusätzliche, manuell gepflegte Sender (unabhängig von der Radio-API).
EXTRA_RADIOS = [
    {
        "id": 9001,
        "name": "Radio Zemra",
        "url": "https://radio.zemra.org/",
        "location": "Ueb Radio",
        "logo": "images/radio/radiozemra.svg",
        "stream": "https://radiozemra.shqipet.ch/listen/radiozemra/radio.mp3",
        "type": "Icecast",
        "listenings": 0,
        "weight": 1001,
    },
]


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
    existing = {r["name"].casefold() for r in radios}
    added = 0
    for extra in EXTRA_RADIOS:
        if extra["name"].casefold() in existing:
            continue
        radios.append(dict(extra))
        existing.add(extra["name"].casefold())
        added += 1
    print(f"   {len(radios)} Sender ({added} manuell ergänzt)")
    return radios


# --------------------------------------------------------------------------
# 2b. Webcams (nur der Cameras-Abschnitt aus al.m3u – keine TV-Kanäle)
# --------------------------------------------------------------------------
CAMERAS_URL = "https://spiranc.github.io/al.m3u"
CAMERAS_FALLBACK = [
    ("Station i Autobusave", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/266-akn-5qn-yn0/index.m3u8"),
    ("Tokbashqe, Prishtinë", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/klg-iqz-39a-4dd/index.m3u8"),
    ("Ulpianë, Prishtinë", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/mc7-cgv-ra3-a61/index.m3u8"),
    ("Bregu i Diellit 1", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/jrl-15u-0vp-6r8/index.m3u8"),
    ("Bill Clinton, Prishtinë", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/gc7-uqp-83k-jfm/index.m3u8"),
    ("Pejton", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/dsh-ipv-i07-bhk/index.m3u8"),
    ("Pejton 2", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/8r3-vis-lpe-q6i/index.m3u8"),
    ("Veternik", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/b67-snx-umr-u3e/index.m3u8"),
    ("Veternik 2", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/fow-fmi-937-dfk/index.m3u8"),
    ("Rethi i Çagllavices", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/0lw-i4w-afw-9pp/index.m3u8"),
    ("Rethi i Arabeve", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/6e1-odv-tb6-izw/index.m3u8"),
    ("Qendra e Gjakovës", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/txu-9qc-kab-9fm/index.m3u8"),
    ("Magjistralja Vushtrri-Mitrovicë", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/zc6-dfj-mel-af4/index.m3u8"),
    ("Brezovicë", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/2ou-jkw-pro-np1/index.m3u8"),
    ("Brezovica 2", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/4ts-tn1-9do-044/index.m3u8"),
    ("Fushë Kosov", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/5zv-jaz-xqj-y20/index.m3u8"),
    ("Qendra e Prizrenit", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/ot9-y9c-qoh-yoi/index.m3u8"),
    ("Rr.Tirana, Prizren", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/2js-h9r-l1y-rwo/index.m3u8"),
    ("Ortakoll: Wesley Clark, Prizren", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/yfv-44d-9m7-6sy/index.m3u8"),
    ("Qendra  Ferizaj", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/6g8-4xi-1f0-x1h/index.m3u8"),
    ("Ferizaj", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/0a9-nwg-woa-8xy/index.m3u8"),
    ("Gjilan", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/zrt-0fr-wyv-9o0/index.m3u8"),
    ("Vërmicë", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/l1z-w6n-4r1-i4i/index.m3u8"),
    ("Batllavë", "https://gjirafa-video-live.gjirafa.net/gjvideo-slow/csp-55q-v2g-cls/index.m3u8"),
]

CAMERA_NAME_FIXES = {
    "Station i Autobusave": "Stacioni i Autobusave",
    "Rethi i Çagllavices": "Rrethi i Çagllavicës",
    "Rethi i Arabeve": "Rrethi i Arabeve",
    "Magjistralja Vushtrri-Mitrovicë": "Magjistralja Vushtrri–Mitrovicë",
    "Magjistralja Vushtrri-Mitrovice": "Magjistralja Vushtrri–Mitrovicë",
    "Fushë Kosov": "Fushë Kosovë",
    "Rr.Tirana, Prizren": "Rr. Tirana, Prizren",
}

CAMERA_CITY_RULES = [
    (("autobusave", "tokbashqe", "ulpian", "bregu i diellit", "bill clinton",
      "pejton", "veternik", "arabeve"), "Prishtinë", "Prishtinë"),
    (("çagllavic", "cagllavic"), "Çagllavicë", "Prishtinë"),
    (("fushë kosov", "fushe kosov"), "Fushë Kosovë", "Prishtinë"),
    (("batllav",), "Batllavë", "Prishtinë"),
    (("gjakov",), "Gjakovë", "Gjakovë"),
    (("vushtrri", "mitrovic"), "Vushtrri–Mitrovicë", "Mitrovicë"),
    (("brezovic",), "Brezovicë", "Prizren"),
    (("vërmic", "vermic"), "Vërmicë", "Prizren"),
    (("prizren", "tirana", "wesley clark"), "Prizren", "Prizren"),
    (("ferizaj",), "Ferizaj", "Ferizaj"),
    (("gjilan",), "Gjilan", "Gjilan"),
]


def parse_camera_entries(text):
    """Liest nur den Abschnitt „Cameras“ aus al.m3u (keine TV-Einträge)."""
    marker = re.search(r"(?im)^\s*#?\s*Cameras\s*$", text)
    if marker:
        text = text[marker.end():]
    # Im M3U fehlt bei einem Eintrag das führende '#'
    text = re.sub(r"(?im)^(\s*)EXTINF:", r"\1#EXTINF:", text)
    lines = [ln.strip() for ln in text.splitlines()]
    entries = []
    for i, line in enumerate(lines):
        if not line.startswith("#EXTINF"):
            continue
        name = line.split(",", 1)[1].strip() if "," in line else ""
        url = ""
        for j in range(i + 1, len(lines)):
            nxt = lines[j]
            if not nxt or nxt.startswith("#"):
                continue
            url = nxt
            break
        if name and re.match(r"https?://", url):
            entries.append((name, url))
    return entries


def _camera_meta(raw_name):
    name = re.sub(r"\s+", " ", raw_name).strip().strip(",").strip()
    name = CAMERA_NAME_FIXES.get(name, name)
    low = name.lower()
    city, region = "Kosovë", "Kosovë"
    for keys, c, r in CAMERA_CITY_RULES:
        if any(k in low for k in keys):
            city, region = c, r
            break
    return name, city, region


def build_cameras():
    print("• Webcams (al.m3u) …")
    text = ""
    try:
        text = fetch_text(CAMERAS_URL, timeout=15, retries=1)
    except Exception as e:  # noqa: BLE001
        print(f"   ! al.m3u nicht erreichbar ({type(e).__name__}), nutze eingebaute Liste")
    entries = parse_camera_entries(text) if text else []
    if not entries:
        entries = list(CAMERAS_FALLBACK)
    cameras = []
    seen = set()
    for raw_name, url in entries:
        name, city, region = _camera_meta(raw_name)
        m = re.search(r"/([^/]+)/index\.m3u8", url)
        cid = m.group(1) if m else "cam-%d" % (len(cameras) + 1)
        if cid in seen:
            continue
        seen.add(cid)
        cameras.append({"id": cid, "name": name, "city": city, "region": region, "url": url})
    print(f"   {len(cameras)} kamera publike (vetëm Webcam, pa TV)")
    return cameras


# --------------------------------------------------------------------------
# 3. RSS-Feeds der Rubriken "Lajmet e fundit"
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
    return [{"title": it["title"], "link": it["link"]} for it in parse_feed_items(text, limit)]


def build_feeds():
    print("• Rubriken-Feeds …")
    cats = []
    for cid, cname, feeds in FEEDS:
        fout = []
        for name, site, url in feeds:
            text = feed_text(url)
            items = parse_rss(text, 6) if text else []
            print(f"   {cname} / {name}: {len(items)}")
            if items:
                fout.append({"name": name, "site": site, "items": items})
        cats.append({"id": cid, "name": cname, "feeds": fout})
    return cats


# --------------------------------------------------------------------------
# 4b. Wetter-Snapshot (Fallback, falls Open-Meteo offline/nicht erreichbar ist)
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
    prune_news_images(news)
    radios = build_radios()
    cameras = build_cameras()
    feeds = build_feeds()
    weather = build_weather()

    payload = {
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC"),
        "news": news,
        "radios": radios,
        "cameras": cameras,
        "categories": feeds,
        "weather": weather,
    }
    js = ("/* Automatisch erzeugt von tools/build-data.py – nicht manuell bearbeiten */\n"
          "window.SPIROWEB_DATA = " + json.dumps(payload, ensure_ascii=False, indent=1) + ";\n")
    with open(os.path.join(ROOT, "data", "site-data.js"), "w", encoding="utf-8") as fh:
        fh.write(js)
    # Statisches Live-JSON für GitHub Pages & Co. (dort läuft kein PHP/Python-Server)
    with open(os.path.join(ROOT, "data", "news.json"), "w", encoding="utf-8") as fh:
        json.dump(news, fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print("Fertig -> data/site-data.js, data/news.json")


if __name__ == "__main__":
    sys.exit(main())
