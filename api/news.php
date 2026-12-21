<?php
/**
 * Spiroweb – Live-Nachrichten für Webhosting mit PHP
 * ---------------------------------------------------
 * Holt die aktuellsten Meldungen aus denselben öffentlichen RSS-Feeds wie
 * tools/build-data.py, speichert sie 5 Minuten im Cache (data/news-cache.json)
 * und liefert JSON für die automatische Aktualisierung auf der Seite.
 *
 * Aufruf:  https://deine-domain.tld/api/news.php
 * Voraussetzung: PHP 7.4+ (auf fast jedem Shared Hosting vorhanden), cURL empfohlen.
 * Keine externen Dienste, keine Tracker – die Feeds werden direkt vom Hoster geladen.
 */

ini_set('display_errors', '0');
error_reporting(E_ALL);
if (function_exists('set_time_limit')) {
    @set_time_limit(60);
}

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Content-Type-Options: nosniff');

define('SP_ROOT', dirname(__DIR__));
define('SP_CACHE_TTL', 300);
define('SP_UA', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36');

define('SP_SOURCE_LOGOS', array(
    'Telegrafi' => 'images/sources/telegrafi.png',
    'Ekonomia Online' => 'images/sources/eo.png',
    'Kallxo' => 'images/sources/kallxo.png',
    'Kallxo.com' => 'images/sources/kallxo.png',
    'KosovaPress' => 'images/sources/kp.png',
    'Evropa e Lirë' => 'images/sources/rel.png',
    'Radio Evropa e Lirë' => 'images/sources/rel.png',
));

/* Nur die allgemeinen Nachrichten-Ressorts für die Top-News */
$SP_FEEDS = array(
    array('Evropa e Lirë', 'https://www.evropaelire.org/api/zkmioem$im'),
    array('Telegrafi', 'https://www.telegrafi.com/category/lajme/kosove/feed/'),
    array('Ekonomia Online', 'https://ekonomiaonline.com/category/politike/feed/'),
    array('Kallxo', 'https://kallxo.com/feed/'),
    array('KosovaPress', 'https://kosovapress.com/category/lajme/feed/'),
    array('BalkanWeb', 'https://www.balkanweb.com/kategoria/shqiperi/feed/'),
    array('Vizion Plus', 'https://www.vizionplus.tv/lajme/vendi/feed/'),
    array('ABC News', 'http://abcnews.al/kategoria/aktualitet/feed/'),
    array('Telegrafi', 'https://telegrafi.com/category/lajme/maqedoni/feed/'),
    array('TV 21', 'https://tv21.tv/category/maqedoni/feed/'),
    array('Albinfo', 'https://www.albinfo.ch/e-diaspora/feed/'),
    array('Evropa e Lirë', 'https://www.evropaelire.org/api/zq_itek$iq'),
    array('Deutsche Welle', 'https://rss.dw.com/syndication/feeds/TB_alb_shkabj.5655-mrss.xml'),
);

function sp_curl_opts($timeout)
{
    return array(
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_FOLLOWLOCATION => true,
        CURLOPT_MAXREDIRS => 5,
        CURLOPT_CONNECTTIMEOUT => 8,
        CURLOPT_TIMEOUT => $timeout,
        CURLOPT_USERAGENT => SP_UA,
        CURLOPT_HTTPHEADER => array('Accept: */*', 'Accept-Language: sq,en;q=0.8'),
        CURLOPT_ENCODING => '',
        CURLOPT_SSL_VERIFYPEER => true,
        CURLOPT_SSL_VERIFYHOST => 2,
    );
}

function sp_fetch($url, $timeout = 15, $maxBytes = 0)
{
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        curl_setopt_array($ch, sp_curl_opts($timeout));
        $data = curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if (PHP_VERSION_ID < 80500) {
            curl_close($ch);
        }
        if (!is_string($data) || $code < 200 || $code >= 300) {
            return null;
        }
        if ($maxBytes > 0 && strlen($data) > $maxBytes) {
            return null;
        }
        return $data;
    }

    $ctx = stream_context_create(array(
        'http' => array(
            'timeout' => $timeout,
            'user_agent' => SP_UA,
            'follow_location' => 1,
            'max_redirects' => 5,
            'header' => "Accept: */*\r\nAccept-Language: sq,en;q=0.8\r\n",
        ),
        'ssl' => array('verify_peer' => true, 'verify_peer_name' => true),
    ));
    $data = @file_get_contents($url, false, $ctx);
    if (!is_string($data)) {
        return null;
    }
    if ($maxBytes > 0 && strlen($data) > $maxBytes) {
        return null;
    }
    return $data;
}

/** Lädt mehrere Feeds parallel (deutlich schneller als sequenziell). */
function sp_fetch_many($urls, $timeout = 15)
{
    $urls = array_values(array_unique($urls));
    $result = array();
    foreach ($urls as $url) {
        $result[$url] = null;
    }

    if (!function_exists('curl_multi_init')) {
        foreach ($urls as $url) {
            $result[$url] = sp_fetch($url, min($timeout, 10));
        }
        return $result;
    }

    $mh = curl_multi_init();
    $handles = array();
    foreach ($urls as $url) {
        $ch = curl_init($url);
        curl_setopt_array($ch, sp_curl_opts($timeout));
        curl_multi_add_handle($mh, $ch);
        $handles[$url] = $ch;
    }

    $running = null;
    do {
        $status = curl_multi_exec($mh, $running);
        if ($running) {
            $selected = curl_multi_select($mh, 0.5);
            if ($selected === -1) {
                usleep(50000);
            }
        }
    } while ($running && $status === CURLM_OK);

    foreach ($handles as $url => $ch) {
        $data = curl_multi_getcontent($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        if (is_string($data) && $code >= 200 && $code < 300) {
            $result[$url] = $data;
        }
        curl_multi_remove_handle($mh, $ch);
        if (PHP_VERSION_ID < 80500) {
            curl_close($ch);
        }
    }
    curl_multi_close($mh);
    return $result;
}

function sp_clean($s)
{
    if ($s === null) {
        return '';
    }
    $s = preg_replace('/<!\[CDATA\[|\]\]>/', '', (string) $s);
    $s = strip_tags((string) $s);
    $s = html_entity_decode($s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    $s = str_replace("\xC2\xA0", ' ', $s);
    $s = preg_replace('/\s+/u', ' ', $s);
    return trim((string) $s);
}

function sp_dec($s)
{
    return html_entity_decode((string) $s, ENT_QUOTES | ENT_HTML5, 'UTF-8');
}

function sp_xml_field($block, $tag)
{
    $q = preg_quote($tag, '/');
    if (preg_match('/<' . $q . '\b[^>]*>(.*?)<\/' . $q . '>/is', $block, $m)) {
        return sp_clean($m[1]);
    }
    return '';
}

function sp_parse_date($block)
{
    foreach (array('pubDate', 'published', 'updated', 'dc:date') as $tag) {
        $q = preg_quote($tag, '/');
        if (!preg_match('/<' . $q . '\b[^>]*>(.*?)<\/' . $q . '>/is', $block, $m)) {
            continue;
        }
        $raw = trim(preg_replace('/<!\[CDATA\[|\]\]>/', '', $m[1]));
        if ($raw === '') {
            continue;
        }
        try {
            $dt = new DateTimeImmutable($raw, new DateTimeZone('UTC'));
            return $dt->setTimezone(new DateTimeZone('UTC'));
        } catch (Throwable $e) {
            continue;
        }
    }
    return null;
}

function sp_first_image($block)
{
    if (preg_match('/<enclosure\b[^>]*\burl="([^"]+)"/i', $block, $m)) {
        $isImage = preg_match('/<enclosure\b[^>]*\btype="image\//i', $block);
        $hasType = preg_match('/<enclosure\b[^>]*\btype="/i', $block);
        if ($isImage || !$hasType) {
            return sp_dec($m[1]);
        }
    }
    if (preg_match('/<media:content\b[^>]*>/i', $block, $mt)
        && preg_match('/\burl="([^"]+)"/i', $mt[0], $m)) {
        if (!preg_match('/\bmedium="(?!image)/i', $mt[0])) {
            return sp_dec($m[1]);
        }
    }
    if (preg_match('/<media:thumbnail\b[^>]*\burl="([^"]+)"/i', $block, $m)) {
        return sp_dec($m[1]);
    }
    foreach (array('description', 'summary', 'content:encoded', 'content') as $tag) {
        $q = preg_quote($tag, '/');
        if (preg_match('/<' . $q . '\b[^>]*>(.*?)<\/' . $q . '>/is', $block, $m)) {
            if (preg_match('/<img[^>]*\bsrc=["\']([^"\']+)["\']/i', $m[1], $im)) {
                return sp_dec($im[1]);
            }
        }
    }
    return '';
}

function sp_truncate($text, $limit = 230)
{
    $len = function_exists('mb_strlen') ? mb_strlen($text, 'UTF-8') : strlen($text);
    if ($len <= $limit) {
        return $text;
    }
    if (function_exists('mb_substr')) {
        $cut = mb_substr($text, 0, $limit, 'UTF-8');
        $sp = mb_strrpos($cut, ' ');
        if ($sp !== false) {
            $cut = mb_substr($cut, 0, $sp, 'UTF-8');
        }
    } else {
        $cut = substr($text, 0, $limit);
        $sp = strrpos($cut, ' ');
        if ($sp !== false) {
            $cut = substr($cut, 0, $sp);
        }
    }
    return rtrim($cut, " ,.;:") . '…';
}

function sp_short_description($block)
{
    foreach (array('description', 'summary', 'content:encoded', 'content') as $tag) {
        $q = preg_quote($tag, '/');
        if (!preg_match('/<' . $q . '\b[^>]*>(.*?)<\/' . $q . '>/is', $block, $m)) {
            continue;
        }
        $text = sp_clean($m[1]);
        if ($text !== '') {
            return sp_truncate($text);
        }
    }
    return '';
}

function sp_parse_feed_items($text)
{
    $out = array();
    if (preg_match_all('/<item\b[^>]*>([\s\S]*?)<\/item>/i', $text, $matches)) {
        $blocks = $matches[1];
    } else {
        $blocks = array();
        if (preg_match_all('/<entry\b[^>]*>([\s\S]*?)<\/entry>/i', $text, $matches)) {
            $blocks = $matches[1];
        }
    }

    $isAtom = (count($blocks) > 0 && stripos($text, '<item') === false);
    foreach ($blocks as $b) {
        $title = sp_clean(sp_xml_field($b, 'title'));
        $link = '';
        if ($isAtom) {
            if (preg_match('/<link\b[^>]*rel="alternate"[^>]*href="([^"]+)"/i', $b, $m)
                || preg_match('/<link\b[^>]*href="([^"]+)"/i', $b, $m)) {
                $link = sp_dec($m[1]);
            }
        } else {
            $link = sp_xml_field($b, 'link');
            if ($link === '' && preg_match('/<link\b[^>]*href="([^"]+)"/i', $b, $m)) {
                $link = sp_dec($m[1]);
            }
        }
        if ($title === '' || $link === '') {
            continue;
        }
        $out[] = array(
            'title' => $title,
            'link' => $link,
            'dt' => sp_parse_date($b),
            'description' => sp_short_description($b),
            'image' => sp_first_image($b),
        );
    }
    return $out;
}

function sp_save_news_image($url)
{
    if (!$url || !preg_match('#^https?://#i', $url)) {
        return '';
    }
    $path = parse_url($url, PHP_URL_PATH);
    $ext = strtolower(pathinfo((string) $path, PATHINFO_EXTENSION));
    if (!in_array($ext, array('jpg', 'jpeg', 'png', 'webp', 'gif'), true)) {
        $ext = 'jpg';
    }
    $name = 'rss_' . substr(sha1($url), 0, 14) . '.' . $ext;
    $dir = SP_ROOT . '/images/news';
    $dest = $dir . '/' . $name;
    if (is_file($dest)) {
        return 'images/news/' . $name;
    }
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    $data = sp_fetch($url, 12, 900000);
    if ($data === null) {
        return $url; /* Remote-Fallback, falls das Bild nicht lokal gespeichert werden kann */
    }
    if (@file_put_contents($dest, $data) === false) {
        return $url;
    }
    return 'images/news/' . $name;
}

function sp_build_news()
{
    global $SP_FEEDS;

    $urls = array();
    foreach ($SP_FEEDS as $feed) {
        $urls[] = $feed[1];
    }
    $bodies = sp_fetch_many($urls, 15);

    $pool = array();
    foreach ($SP_FEEDS as $feed) {
        $name = $feed[0];
        $url = $feed[1];
        if (empty($bodies[$url])) {
            continue;
        }
        foreach (sp_parse_feed_items($bodies[$url]) as $it) {
            if (!$it['dt']) {
                continue;
            }
            $it['sourceName'] = $name;
            $pool[] = $it;
        }
    }

    usort($pool, function ($a, $b) {
        if ($a['dt'] == $b['dt']) {
            return 0;
        }
        return ($a['dt'] > $b['dt']) ? -1 : 1;
    });

    $selected = array();
    $seenTitles = array();
    $seenLinks = array();
    $perSource = array();
    $promoRe = '/\b(AEG|Globe|kupon|zbritje|ofert[ëe]|kursimet|zbuloni botën)\b/iu';

    $take = function ($item, $cap = null) use (&$selected, &$seenTitles, &$seenLinks, &$perSource, $promoRe) {
        $lower = function_exists('mb_strtolower') ? mb_strtolower($item['title'], 'UTF-8') : strtolower($item['title']);
        $key = substr(preg_replace('/[^a-z0-9]+/', '', $lower), 0, 70);
        if ($key === '' || isset($seenTitles[$key]) || isset($seenLinks[$item['link']])) {
            return false;
        }
        if (preg_match($promoRe, $item['title'])) {
            return false;
        }
        if ($cap !== null && isset($perSource[$item['sourceName']]) && $perSource[$item['sourceName']] >= $cap) {
            return false;
        }
        $seenTitles[$key] = true;
        $seenLinks[$item['link']] = true;
        $perSource[$item['sourceName']] = (isset($perSource[$item['sourceName']]) ? $perSource[$item['sourceName']] : 0) + 1;
        $selected[] = $item;
        return true;
    };

    foreach ($pool as $it) {
        if (count($selected) >= 18) {
            break;
        }
        $take($it, 3);
    }
    if (count($selected) < 18) {
        foreach ($pool as $it) {
            if (count($selected) >= 18) {
                break;
            }
            $take($it);
        }
    }

    usort($selected, function ($a, $b) {
        if ($a['dt'] == $b['dt']) {
            return 0;
        }
        return ($a['dt'] > $b['dt']) ? -1 : 1;
    });

    $tz = new DateTimeZone('Europe/Belgrade');
    $items = array();
    foreach ($selected as $it) {
        $local = $it['dt']->setTimezone($tz);
        $items[] = array(
            'title' => $it['title'],
            'description' => $it['description'],
            'articleURI' => $it['link'],
            'sourceName' => $it['sourceName'],
            'sourceLogo' => isset(SP_SOURCE_LOGOS[$it['sourceName']]) ? SP_SOURCE_LOGOS[$it['sourceName']] : '',
            'imageCredit' => '',
            'time' => $local->format('d.m. · H:i'),
            'image' => sp_save_news_image($it['image']),
            'webURI' => '',
            'videoURI' => '',
        );
    }

    return array(
        'timestamp' => gmdate('Y-m-d H:i') . ' UTC',
        'updatedAt' => gmdate('c'),
        'items' => $items,
    );
}

function sp_cache_file()
{
    $dir = SP_ROOT . '/data';
    if (!is_dir($dir)) {
        @mkdir($dir, 0775, true);
    }
    if (is_dir($dir) && is_writable($dir)) {
        return $dir . '/news-cache.json';
    }
    return rtrim(sys_get_temp_dir(), '/\\') . '/spiroweb-news-cache.json';
}

$cacheFile = sp_cache_file();
$lockHandle = @fopen($cacheFile . '.lock', 'c');
if ($lockHandle) {
    @flock($lockHandle, LOCK_EX);
}

try {
    clearstatcache(true, $cacheFile);
    if (is_file($cacheFile) && (time() - (int) @filemtime($cacheFile)) < SP_CACHE_TTL) {
        $cached = @file_get_contents($cacheFile);
        if (is_string($cached) && $cached !== '') {
            $decoded = json_decode($cached, true);
            if (is_array($decoded) && !empty($decoded['items'])) {
                if ($lockHandle) {
                    @flock($lockHandle, LOCK_UN);
                    @fclose($lockHandle);
                }
                echo $cached;
                exit;
            }
        }
    }

    $news = sp_build_news();
    $json = json_encode($news, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE);
    if ($json === false) {
        throw new RuntimeException('JSON-Kodierung fehlgeschlagen');
    }
    @file_put_contents($cacheFile . '.tmp', $json, LOCK_EX);
    @rename($cacheFile . '.tmp', $cacheFile);

    if ($lockHandle) {
        @flock($lockHandle, LOCK_UN);
        @fclose($lockHandle);
    }
    echo $json;
} catch (Throwable $e) {
    if ($lockHandle) {
        @flock($lockHandle, LOCK_UN);
        @fclose($lockHandle);
    }
    http_response_code(502);
    echo json_encode(array('error' => $e->getMessage()), JSON_UNESCAPED_UNICODE);
}
