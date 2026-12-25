/* ==========================================================================
   Spiroweb – Fillo Këtu
   Portal-Logik + Design-Interaktionen aus dem Silvester-Design
   (Header, Mobile-Menü, Countdown, WebGL/Canvas-Partikelfeld)
   Keine Tracker, keine Werbung, keine externen Skripte.
   ========================================================================== */
(function () {
  'use strict';

  var DATA = window.SPIROWEB_DATA || {};
  var LINKS = window.SPIROWEB_LINKS || [];

  /** Aktuelle Seiten-URL ohne Sprungmarke (für Teilen-Links). */
  function pageUrl() {
    return window.location.href.split('#')[0];
  }

  /* ------------------------------------------------------------------------
     Helfer
     ------------------------------------------------------------------------ */
  function $(selector, root) {
    return (root || document).querySelector(selector);
  }

  function $all(selector, root) {
    return Array.prototype.slice.call((root || document).querySelectorAll(selector));
  }

  function esc(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Nur harmlose URLs zulassen (http/https/mailto/interne Anker). */
  function safeUrl(url) {
    var u = String(url == null ? '' : url).trim();
    if (/^#[A-Za-z][\w:-]*$/.test(u)) return u;
    if (/^https?:\/\//i.test(u)) return u;
    if (/^mailto:/i.test(u)) return u;
    return '';
  }

  function linkAttrs(url, extra) {
    var u = safeUrl(url);
    if (!u) return '';
    var attrs = ' href="' + esc(u) + '"';
    if (u.charAt(0) !== '#') attrs += ' target="_blank" rel="noopener noreferrer"';
    if (extra) attrs += ' ' + extra;
    return attrs;
  }

  /** "www.seite.com" -> "https://www.seite.com" */
  function normalizeSite(url) {
    var u = String(url == null ? '' : url).trim();
    if (!u) return '';
    if (u.indexOf('//') === 0) return 'https:' + u;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = 'https://' + u;
    return safeUrl(u);
  }

  /** 199162 -> "199.162" (albanische Tausenderpunkte) */
  function fmtNum(n) {
    var num = Math.round(Number(n) || 0);
    return String(num).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function normText(s) {
    return String(s == null ? '' : s).toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }

  function storageGet(key) {
    try { return window.localStorage.getItem(key); } catch (e) { return null; }
  }

  function storageSet(key, value) {
    try { window.localStorage.setItem(key, value); } catch (e) { /* egal */ }
  }

  /* ------------------------------------------------------------------------
     Header, Mobile-Menü, Countdown, Jahr
     ------------------------------------------------------------------------ */
  function initFooterYear() {
    var year = document.getElementById('year');
    if (year) year.textContent = String(new Date().getFullYear());
  }

  function newYearTarget() {
    var now = new Date();
    var year = now.getFullYear();
    var target = new Date(year + '-01-01T00:00:00+01:00');
    if (target.getTime() <= now.getTime()) {
      target = new Date((year + 1) + '-01-01T00:00:00+01:00');
    }
    return target;
  }

  function initNewYearCountdown() {
    var daysNode = document.getElementById('countdown-days');
    var hoursNode = document.getElementById('countdown-hours');
    var minutesNode = document.getElementById('countdown-minutes');
    var secondsNode = document.getElementById('countdown-seconds');
    if (!daysNode || !hoursNode || !minutesNode || !secondsNode) return;
    var target = newYearTarget().getTime();
    $all('[data-countdown-year]').forEach(function (node) {
      node.textContent = String(new Date(target).getFullYear());
    });
    function update() {
      var remaining = Math.max(0, target - Date.now());
      var totalSeconds = Math.floor(remaining / 1000);
      daysNode.textContent = String(Math.floor(totalSeconds / 86400)).padStart(2, '0');
      hoursNode.textContent = String(Math.floor((totalSeconds % 86400) / 3600)).padStart(2, '0');
      minutesNode.textContent = String(Math.floor((totalSeconds % 3600) / 60)).padStart(2, '0');
      secondsNode.textContent = String(totalSeconds % 60).padStart(2, '0');
    }
    update();
    window.setInterval(update, 1000);
  }

  function initHeader() {
    var header = document.getElementById('main-header');
    if (header) {
      var onScroll = function () {
        header.classList.toggle('scrolled', window.scrollY > 50);
      };
      window.addEventListener('scroll', onScroll, { passive: true });
      onScroll();
    }

    var logoHome = document.getElementById('logo-home');
    if (logoHome) {
      logoHome.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        if (window.history && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      });
    }
  }

  function initMobileMenu() {
    var menuToggle = document.getElementById('menu-toggle');
    var mobileMenu = document.getElementById('mobile-menu');
    var iconMenu = document.getElementById('icon-menu');
    var iconClose = document.getElementById('icon-close');
    var navLinks = $all('.nav-mobile');
    if (!menuToggle || !mobileMenu || !iconMenu || !iconClose) return;

    function setMenuOpen(isOpen) {
      mobileMenu.classList.toggle('open', isOpen);
      mobileMenu.setAttribute('aria-hidden', String(!isOpen));
      menuToggle.setAttribute('aria-expanded', String(isOpen));
      menuToggle.setAttribute('aria-label', isOpen ? 'Mbyll menunë' : 'Hap menunë');
      iconMenu.classList.toggle('is-hidden', isOpen);
      iconClose.classList.toggle('is-hidden', !isOpen);
    }

    menuToggle.addEventListener('click', function () {
      setMenuOpen(!mobileMenu.classList.contains('open'));
    });
    navLinks.forEach(function (link) {
      link.addEventListener('click', function () { setMenuOpen(false); });
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') setMenuOpen(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth >= 1060) setMenuOpen(false);
    });
  }

  /** Hebt den aktuellen Menüpunkt passend zur Scrollposition hervor. */
  function initScrollSpy() {
    var links = $all('.nav-main a[href^="#"]');
    if (!links.length) return;
    var entries = [];
    links.forEach(function (link) {
      var id = link.getAttribute('href').slice(1);
      var section = document.getElementById(id);
      if (section) entries.push({ id: id, link: link, section: section });
    });
    if (!entries.length) return;

    var ticking = false;
    function update() {
      ticking = false;
      var line = window.scrollY + window.innerHeight * 0.4;
      var current = null;
      entries.forEach(function (entry) {
        var top = entry.section.getBoundingClientRect().top + window.scrollY;
        if (top <= line) current = entry.id;
      });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) {
        current = entries[entries.length - 1].id;
      }
      entries.forEach(function (entry) {
        entry.link.classList.toggle('is-current', entry.id === current);
      });
    }
    function requestUpdate() {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(update);
    }
    window.addEventListener('scroll', requestUpdate, { passive: true });
    window.addEventListener('resize', requestUpdate);
    update();
  }

  /* ------------------------------------------------------------------------
     Hilfsdaten: Radio-Zähler im Hero
     ------------------------------------------------------------------------ */
  function renderHeroCounts() {
    var radios = (DATA.radios || []).length;
    var cameras = (DATA.cameras || []).length;
    $all('[data-radio-count]').forEach(function (node) { node.textContent = String(radios); });
    $all('[data-webcam-count]').forEach(function (node) { node.textContent = String(cameras); });
  }

  /* ------------------------------------------------------------------------
     01 · Top-News (Snapshot aus dem Nachrichten-Feed)
     ------------------------------------------------------------------------ */
  function newsHref(item) {
    return normalizeSite(item.articleURI) || normalizeSite(item.webURI) ||
      normalizeSite(item.videoURI) || '#lajme';
  }

  function newsMedia(item, lazy) {
    if (item.image) {
      return '<img src="' + esc(item.image) + '" alt="" ' +
        (lazy === false ? '' : 'loading="lazy" ') + 'decoding="async" />';
    }
    return '<span class="no-img" aria-hidden="true">Spiroweb</span>';
  }

  function newsSource(item) {
    var name = item.sourceName || 'Spiroweb';
    var logo = item.sourceLogo
      ? '<img src="' + esc(item.sourceLogo) + '" alt="" width="16" height="16" loading="lazy" />'
      : '';
    return '<span class="news-source">' + logo + esc(name) + '</span>';
  }

  function renderNews() {
    var news = DATA.news || {};
    var all = (news.items || []).slice();
    var leadEl = document.getElementById('news-lead');
    var gridEl = document.getElementById('news-grid');
    var moreEl = document.getElementById('news-more');
    var tickerEl = document.getElementById('news-ticker-track');
    var updatedEl = document.getElementById('news-updated');
    if (!leadEl || !gridEl || !moreEl) return;

    if (!all.length) {
      leadEl.innerHTML = '<p class="loading-line">Lajmet nuk mund të ngarkohen për momentin. Provo përsëri më vonë.</p>';
      return;
    }

    /* Laufband */
    if (tickerEl) {
      function half(items, hidden) {
        return '<div class="ticker-half"' + (hidden ? ' aria-hidden="true"' : '') + '>' + items.map(function (item) {
          return '<a class="ticker-item"' + linkAttrs(newsHref(item), hidden ? 'tabindex="-1"' : '') + '><i></i>' +
            esc(item.title) + '</a>';
        }).join('') + '</div>';
      }
      tickerEl.innerHTML = half(all, false) + half(all, true);
      tickerEl.style.animationDuration = Math.max(45, all.length * 6) + 's';
    }

    /* Aufmacher */
    var items = all.slice();
    var leadIdx = 0;
    for (var i = 0; i < items.length; i++) {
      if (items[i].image) { leadIdx = i; break; }
    }
    var lead = items.splice(leadIdx, 1)[0];
    var grid = items.splice(0, 6);
    var rest = items;

    var leadHref = newsHref(lead);
    leadEl.innerHTML =
      '<article class="news-lead">' +
        '<a class="news-lead-media" ' + linkAttrs(leadHref) + ' tabindex="-1" aria-hidden="true">' +
          newsMedia(lead, false) +
        '</a>' +
        '<div class="news-lead-body">' +
          '<div class="news-meta">' + newsSource(lead) +
            (lead.time ? '<span>' + esc(lead.time) + '</span>' : '') +
          '</div>' +
          '<h3 class="news-title"><a ' + linkAttrs(leadHref) + '>' + esc(lead.title) + '</a></h3>' +
          (lead.description ? '<p class="news-desc">' + esc(lead.description) + '</p>' : '') +
          '<a class="news-link" ' + linkAttrs(leadHref) + '>Lexo më shumë <span aria-hidden="true">↗</span></a>' +
        '</div>' +
      '</article>';

    /* Karten */
    gridEl.innerHTML = grid.map(function (item) {
      var href = newsHref(item);
      return '<article class="news-card">' +
        '<a class="news-card-media" ' + linkAttrs(href) + ' tabindex="-1" aria-hidden="true">' +
          newsMedia(item, true) +
        '</a>' +
        '<div class="news-card-body">' +
          '<div class="news-meta">' + newsSource(item) +
            (item.time ? '<span>' + esc(item.time) + '</span>' : '') +
          '</div>' +
          '<h3 class="news-title"><a ' + linkAttrs(href) + '>' + esc(item.title) + '</a></h3>' +
          (item.description ? '<p class="news-desc">' + esc(item.description) + '</p>' : '') +
          '<a class="news-link" ' + linkAttrs(href) + '>Lexo më shumë <span aria-hidden="true">↗</span></a>' +
        '</div>' +
      '</article>';
    }).join('');

    /* Weitere Meldungen als kompakte Liste */
    moreEl.innerHTML = rest.map(function (item) {
      var href = newsHref(item);
      return '<div class="news-row">' +
        '<span class="news-row-time">' + esc(item.time || '—') + '</span>' +
        '<a class="news-row-title" ' + linkAttrs(href) + '>' + esc(item.title) + '</a>' +
        '<span class="news-row-source">' + esc(item.sourceName || 'Spiroweb') + '</span>' +
      '</div>';
    }).join('');

    if (updatedEl) {
      updatedEl.textContent = 'Titujt më të fundit nga mediat shqiptare · Përditësuar: ' +
        (news.timestamp || '—') + ' · ' + all.length + ' tituj';
    }
  }

  /* ------------------------------------------------------------------------
     01b · Live-Aktualisierung der Nachrichten (über tools/serve.py)
     ------------------------------------------------------------------------ */
  function initLiveNews() {
    if (!/^https?:$/.test(window.location.protocol)) return;

    var INTERVAL_MS = 3 * 60 * 1000;
    var inFlight = false;
    var lastFetch = 0;
    var lastSignature = '';
    var news = DATA.news || {};
    lastSignature = (news.timestamp || '') + '|' + (news.items || []).map(function (item) {
      return item.articleURI || item.title;
    }).join('|');

    function fetchJson(url) {
      return fetch(url, { cache: 'no-store' }).then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      });
    }

    function applyPayload(payload) {
      lastFetch = Date.now();
      if (!payload || !Array.isArray(payload.items) || !payload.items.length) return;
      var signature = (payload.timestamp || '') + '|' + payload.items.map(function (item) {
        return item.articleURI || item.title;
      }).join('|');
      if (signature === lastSignature) return;
      lastSignature = signature;
      DATA.news = payload;
      renderNews();
    }

    /* GitHub Pages ist rein statisch: Dort aktualisiert ein GitHub-Action-Job
       data/news.json; auf PHP-Hosting übernimmt api/news.php, lokal serve.py. */
    var isGithubPages = /\.github\.io$/i.test(window.location.hostname);
    var sources = isGithubPages
      ? ['data/news.json', 'api/news.json', 'api/news.php']
      : ['api/news.json', 'api/news.php', 'data/news.json'];

    function refresh() {
      if (inFlight) return;
      inFlight = true;
      var index = 0;
      function tryNext() {
        if (index >= sources.length) return Promise.reject(new Error('no live source'));
        return fetchJson(sources[index++]).then(applyPayload).catch(tryNext);
      }
      tryNext()
        .catch(function () { /* rein statisches Hosting oder file://: Snapshot bleibt aktiv */ })
        .then(function () { inFlight = false; });
    }

    refresh();
    window.setInterval(refresh, INTERVAL_MS);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Date.now() - lastFetch >= INTERVAL_MS) refresh();
    });
  }

  /* ------------------------------------------------------------------------
     02 · Rubrikat (Tabs mit gebackten RSS-Schlagzeilen)
     ------------------------------------------------------------------------ */
  function initCategoryTabs() {
    var tabsEl = document.getElementById('category-tabs');
    var panelsEl = document.getElementById('category-panels');
    var cats = DATA.categories || [];
    if (!tabsEl || !panelsEl || !cats.length) return;

    tabsEl.innerHTML = cats.map(function (cat, index) {
      return '<button type="button" class="tab-btn" role="tab" id="tab-' + esc(cat.id) + '" ' +
        'aria-controls="panel-' + esc(cat.id) + '" aria-selected="' + (index === 0 ? 'true' : 'false') + '" ' +
        'tabindex="' + (index === 0 ? '0' : '-1') + '" data-cat="' + esc(cat.id) + '">' +
        esc(cat.name) + '</button>';
    }).join('');

    var totalItems = 0;
    panelsEl.innerHTML = cats.map(function (cat, index) {
      var feeds = cat.feeds || [];
      var body;
      if (!feeds.length) {
        body = '<p class="feed-empty">Nuk ka tituj për momentin.</p>';
      } else {
        body = '<div class="feed-grid">' + feeds.map(function (feed) {
          totalItems += (feed.items || []).length;
          var site = normalizeSite(feed.site);
          return '<article class="feed-card">' +
            '<div class="feed-head">' +
              '<h3 class="feed-source">' + esc(feed.name) + '</h3>' +
              (site ? '<a class="feed-visit"' + linkAttrs(site) + '>Faqja ↗</a>' : '') +
            '</div>' +
            '<ul class="feed-list">' + (feed.items || []).map(function (item) {
              return '<li><a' + linkAttrs(item.link) + '>' + esc(item.title) + '</a></li>';
            }).join('') + '</ul>' +
          '</article>';
        }).join('') + '</div>';
      }
      return '<div class="category-panel" role="tabpanel" id="panel-' + esc(cat.id) + '" ' +
        'aria-labelledby="tab-' + esc(cat.id) + '"' + (index === 0 ? '' : ' hidden') + '>' + body + '</div>';
    }).join('');

    var note = document.createElement('p');
    note.className = 'data-note';
    note.textContent = 'Titujt rrjedhin nga ' + cats.reduce(function (sum, cat) {
      return sum + (cat.feeds || []).length;
    }, 0) + ' burime zyrtare (RSS) · ' + totalItems + ' tituj gjithsej';
    panelsEl.parentNode.insertBefore(note, panelsEl.nextSibling);

    var buttons = $all('.tab-btn', tabsEl);
    function activate(button, focus) {
      buttons.forEach(function (btn) {
        var selected = btn === button;
        btn.setAttribute('aria-selected', String(selected));
        btn.setAttribute('tabindex', selected ? '0' : '-1');
        var panel = document.getElementById('panel-' + btn.getAttribute('data-cat'));
        if (panel) panel.hidden = !selected;
      });
      if (focus) button.focus();
    }
    tabsEl.addEventListener('click', function (event) {
      var button = event.target.closest('.tab-btn');
      if (button) activate(button, false);
    });
    tabsEl.addEventListener('keydown', function (event) {
      var idx = buttons.indexOf(document.activeElement);
      if (idx === -1) return;
      var next = null;
      if (event.key === 'ArrowRight') next = buttons[(idx + 1) % buttons.length];
      else if (event.key === 'ArrowLeft') next = buttons[(idx - 1 + buttons.length) % buttons.length];
      else if (event.key === 'Home') next = buttons[0];
      else if (event.key === 'End') next = buttons[buttons.length - 1];
      if (next) {
        event.preventDefault();
        activate(next, true);
      }
    });
  }

  /* ------------------------------------------------------------------------
     03 · Radio Live (HTML5-Audio statt jPlayer/SoundManager)
     ------------------------------------------------------------------------ */
  function withStreamSuffix(raw) {
    var m = raw.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
    if (!m) return raw;
    var base = m[1] || '';
    if (!/\/$/.test(base)) base += '/';
    return base + ';stream/1' + (m[2] || '');
  }

  /** Kandidaten-URLs: Shoutcast bekommt ;stream/1, danach Basis-URL, auf HTTPS zuerst https. */
  function radioCandidates(station) {
    var raw = String(station.stream || '').trim();
    if (!raw) return [];
    var list = [];
    function add(url) {
      if (!url) return;
      if (window.location.protocol === 'https:' && /^http:\/\//i.test(url)) {
        var upgraded = 'https://' + url.slice(7);
        if (list.indexOf(upgraded) === -1) list.push(upgraded);
      }
      if (list.indexOf(url) === -1) list.push(url);
    }
    var isShoutcast = /shoutcast/i.test(station.type || '');
    if (isShoutcast && raw.indexOf(';stream') === -1) add(withStreamSuffix(raw));
    add(raw);
    return list;
  }

  function initRadio() {
    var stations = DATA.radios || [];
    var listEl = document.getElementById('radio-list');
    if (!listEl) return;
    var countEl = document.getElementById('radio-count');

    if (!stations.length) {
      listEl.innerHTML = '<p class="loading-line">Lista e radiove nuk mund të ngarkohet për momentin.</p>';
      return;
    }

    var audio = new Audio();
    audio.preload = 'none';

    var els = {
      cover: document.getElementById('radio-cover'),
      name: document.getElementById('station-name'),
      location: document.getElementById('station-location'),
      toggle: document.getElementById('radio-toggle'),
      iconPlay: document.getElementById('icon-play'),
      iconPause: document.getElementById('icon-pause'),
      volume: document.getElementById('volume-slider'),
      mute: document.getElementById('volume-mute'),
      volOn: document.getElementById('icon-vol-on'),
      volOff: document.getElementById('icon-vol-off'),
      status: document.getElementById('radio-status'),
      place: document.getElementById('station-place'),
      listenings: document.getElementById('station-listenings'),
      site: document.getElementById('station-site'),
      shareFb: document.getElementById('share-facebook'),
      shareX: document.getElementById('share-x'),
      mini: document.getElementById('mini-player'),
      miniName: document.getElementById('mini-name'),
      miniStatus: document.getElementById('mini-status'),
      miniToggle: document.getElementById('mini-toggle'),
      miniIconPlay: document.getElementById('mini-icon-play'),
      miniIconPause: document.getElementById('mini-icon-pause'),
      miniClose: document.getElementById('mini-close')
    };
    var panelEl = document.querySelector('.radio-player');

    var sortMode = 'default';
    var query = '';
    var active = null;
    var candidates = [];
    var candIndex = 0;
    var attemptId = 0;
    var failureHandled = true;
    var playState = 'idle';
    var expectedSrc = '';
    var miniDismissed = false;
    var radioInView = false;
    var byId = {};
    stations.forEach(function (st) { byId[String(st.id)] = st; });

    /* ---- Liste ---- */
    function filteredStations() {
      var q = normText(query).trim();
      var list = stations.filter(function (st) {
        if (!q) return true;
        return normText(st.name).indexOf(q) !== -1 || normText(st.location).indexOf(q) !== -1;
      });
      if (sortMode === 'name') {
        list.sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'sq', { sensitivity: 'base' }); });
      } else if (sortMode === 'listenings') {
        list.sort(function (a, b) { return (b.listenings || 0) - (a.listenings || 0); });
      }
      return list;
    }

    function renderList() {
      var list = filteredStations();
      listEl.innerHTML = list.map(function (st) {
        var letter = String(st.name || '?').trim().charAt(0).toUpperCase() || '?';
        var isActive = active && active.id === st.id;
        var meta = [st.location, st.type].filter(Boolean).join(' · ');
        return '<button type="button" class="radio-item' + (isActive ? ' is-active' : '') + '" data-id="' + esc(st.id) + '" ' +
          'aria-pressed="' + (isActive ? 'true' : 'false') + '" title="' + esc(st.name) + '">' +
          (st.logo
            ? '<img class="radio-item-logo" src="' + esc(st.logo) + '" alt="" width="38" height="38" loading="lazy" data-letter="' + esc(letter) + '" />'
            : '<span class="radio-item-logo radio-logo-fallback" aria-hidden="true">' + esc(letter) + '</span>') +
          '<span class="radio-item-info">' +
            '<span class="radio-item-name">' + esc(st.name) + '</span>' +
            '<span class="radio-item-meta">' + esc(meta) + '</span>' +
          '</span>' +
          '<span class="radio-item-listenings" title="Dëgjime">' + fmtNum(st.listenings) + '</span>' +
        '</button>';
      }).join('');

      if (countEl) {
        var q = query.trim();
        countEl.textContent = q
          ? stations.length + ' stacione · ' + list.length + (list.length === 1 ? ' rezultat për “' : ' rezultate për “') + q + '”'
          : stations.length + ' stacione shqiptare · renditja: ' +
            (sortMode === 'name' ? 'sipas alfabetit' : sortMode === 'listenings' ? 'më të dëgjuarat' : 'e parazgjedhur');
      }
      if (!list.length) {
        listEl.innerHTML = '<p class="feed-empty">Asnjë stacion nuk përputhet me “' + esc(query.trim()) + '”. Provo një term tjetër.</p>';
      }
    }

    function highlightActive() {
      $all('.radio-item', listEl).forEach(function (btn) {
        var isActive = !!active && btn.getAttribute('data-id') === String(active.id);
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
    }

    /* ---- Stationsanzeige ---- */
    function renderStation(st) {
      var letter = String(st.name || '?').trim().charAt(0).toUpperCase() || '?';
      els.cover.innerHTML = (st.logo ? '<img src="' + esc(st.logo) + '" alt="" width="86" height="86" />' : '') +
        '<span>LIVE</span>';
      if (!st.logo) {
        var b = document.createElement('b');
        b.className = 'radio-cover-letter';
        b.textContent = letter;
        els.cover.insertBefore(b, els.cover.firstChild);
      } else {
        var img = els.cover.querySelector('img');
        if (img) {
          img.addEventListener('error', function () {
            if (!img.parentNode) return;
            var fb = document.createElement('b');
            fb.className = 'radio-cover-letter';
            fb.textContent = letter;
            img.replaceWith(fb);
          });
        }
      }
      els.name.textContent = st.name;
      els.location.textContent = [st.location, st.type].filter(Boolean).join(' · ') || 'Radio shqiptare live';
      els.place.textContent = st.location || '—';
      els.listenings.textContent = fmtNum(st.listenings);
      var site = normalizeSite(st.url);
      if (site) {
        els.site.innerHTML = '<a' + linkAttrs(site) + '>' + esc(site.replace(/^https?:\/\//i, '').replace(/\/$/, '')) + '</a>';
      } else {
        els.site.textContent = '—';
      }
      if (els.shareFb) {
        els.shareFb.href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(site || pageUrl());
      }
      if (els.shareX) {
        els.shareX.href = 'https://twitter.com/intent/tweet?url=' + encodeURIComponent(site || pageUrl()) +
          '&text=' + encodeURIComponent('Dëgjo ' + st.name + ' live – Spiroweb');
      }
    }

    /* ---- Player-Zustand ---- */
    function setState(state, message) {
      playState = state;
      if (els.status) {
        els.status.textContent = message;
        els.status.className = 'radio-status' +
          (state === 'playing' || state === 'loading' ? ' is-live' : '') +
          (state === 'error' ? ' is-error' : '');
      }
      updateToggleButton();
      updateMini();
    }

    function updateToggleButton() {
      var hasActive = !!active;
      var showPause = hasActive && (playState === 'playing' || playState === 'loading');
      if (els.toggle) {
        els.toggle.disabled = !hasActive;
        els.toggle.setAttribute('aria-label', showPause ? 'Ndalo ose pauzë' : 'Luaj stacionin');
        els.toggle.title = showPause ? 'Pauzë' : 'Luaj';
      }
      if (els.iconPlay) els.iconPlay.classList.toggle('is-hidden', showPause);
      if (els.iconPause) els.iconPause.classList.toggle('is-hidden', !showPause);
      if (active) els.name.classList.toggle('is-live', playState === 'playing');
    }

    function updateMini() {
      if (!els.mini) return;
      var show = !!active && !miniDismissed && !radioInView && playState !== 'idle';
      els.mini.hidden = !show;
      document.body.classList.toggle('has-mini-player', show);
      if (!active) return;
      els.miniName.textContent = active.name;
      var labels = { playing: 'Live tani', loading: 'Duke u lidhur…', paused: 'Pauzë', error: 'Gabim lidhjeje' };
      els.miniStatus.textContent = labels[playState] || '';
      var busy = playState === 'playing' || playState === 'loading';
      els.miniIconPlay.classList.toggle('is-hidden', busy);
      els.miniIconPause.classList.toggle('is-hidden', !busy);
      els.miniToggle.setAttribute('aria-label', busy ? 'Pauzë' : 'Luaj');
      els.mini.classList.toggle('is-paused', playState !== 'playing');
      els.mini.classList.toggle('is-error', playState === 'error');
    }

    /* ---- Wiedergabe ---- */
    function onPlayReject(err, id) {
      if (id !== attemptId) return;
      if (err && err.name === 'AbortError') return;
      if (err && err.name === 'NotAllowedError') {
        setState('paused', 'Shtyp butonin ▶ për të filluar dëgjimin.');
        return;
      }
      handleFailure(id);
    }

    function startAttempt(src) {
      if (!active) return;
      var id = ++attemptId;
      failureHandled = false;
      expectedSrc = src;
      setState('loading', 'Duke u lidhur me ' + active.name + '…');
      audio.src = src;
      audio.load();
      var promise = audio.play();
      if (promise && typeof promise.then === 'function') {
        promise.catch(function (err) { onPlayReject(err, id); });
      }
    }

    function handleFailure(id) {
      if (!active) return;
      if (id !== undefined && id !== attemptId) return;
      if (failureHandled) return;
      failureHandled = true;
      candIndex++;
      var token = attemptId;
      if (candIndex < candidates.length) {
        window.setTimeout(function () {
          if (token !== attemptId || !active) return;
          startCandidate();
        }, 200);
      } else {
        setState('error', 'Nuk mund të lidhemi me “' + active.name + '”. Provo një stacion tjetër ose kontrollo lidhjen me internetin.');
      }
    }

    function startCandidate() {
      if (!active) return;
      if (candIndex >= candidates.length) {
        setState('error', 'Nuk mund të lidhemi me “' + active.name + '”. Provo një stacion tjetër.');
        return;
      }
      startAttempt(candidates[candIndex]);
    }

    function resumePlayback() {
      if (!active) return;
      var id = ++attemptId;
      failureHandled = false;
      setState('loading', 'Duke u lidhur me ' + active.name + '…');
      var promise = audio.play();
      if (promise && typeof promise.then === 'function') {
        promise.catch(function (err) { onPlayReject(err, id); });
      }
    }

    function selectStation(st) {
      if (active && active.id === st.id) {
        togglePlayback();
        return;
      }
      attemptId++;
      failureHandled = true;
      audio.pause();
      audio.removeAttribute('src');
      try { audio.load(); } catch (e) { /* egal */ }
      expectedSrc = '';
      active = st;
      candidates = radioCandidates(st);
      candIndex = 0;
      miniDismissed = false;
      renderStation(st);
      highlightActive();
      updateMini();
      if (!candidates.length) {
        setState('error', 'Ky stacion nuk ka link transmetimi.');
        return;
      }
      startCandidate();
    }

    function togglePlayback() {
      if (!active) return;
      if (playState === 'playing' || playState === 'loading') {
        attemptId++;
        failureHandled = true;
        audio.pause();
        setState('paused', 'Pauzë · ' + active.name);
        return;
      }
      if (playState === 'paused' && audio.src && candidates[candIndex]) {
        resumePlayback();
        return;
      }
      candIndex = 0;
      startCandidate();
    }

    function resetPlayer() {
      attemptId++;
      failureHandled = true;
      audio.pause();
      audio.removeAttribute('src');
      try { audio.load(); } catch (e) { /* egal */ }
      expectedSrc = '';
      active = null;
      candidates = [];
      candIndex = 0;
      miniDismissed = true;
      els.cover.innerHTML = '<span>LIVE</span>';
      els.name.textContent = 'Zgjidh një stacion';
      els.location.textContent = stations.length + ' stacione shqiptare presin ty';
      els.place.textContent = '—';
      els.listenings.textContent = '—';
      els.site.textContent = '—';
      highlightActive();
      setState('idle', 'Zgjidh një radio nga lista për të filluar.');
    }

    /* ---- Audio-Ereignisse ---- */
    audio.addEventListener('playing', function () {
      if (!active) return;
      failureHandled = false;
      setState('playing', 'Po luan live · ' + active.name);
    });
    audio.addEventListener('waiting', function () {
      if (!active || playState !== 'playing') return;
      els.status.textContent = 'Duke u ngarkuar transmetimi…';
    });
    audio.addEventListener('pause', function () {
      if (!active) return;
      if (playState === 'playing') setState('paused', 'Pauzë · ' + active.name);
    });
    audio.addEventListener('error', function () {
      if (!active || !expectedSrc) return;
      if (!audio.error) return;
      handleFailure();
    });

    /* ---- Volume ---- */
    function applyVolume(value, persist) {
      var v = Math.min(1, Math.max(0, value));
      audio.volume = v;
      audio.muted = v === 0;
      if (els.volume) els.volume.value = String(Math.round(v * 100));
      if (els.volOn) els.volOn.classList.toggle('is-hidden', v === 0);
      if (els.volOff) els.volOff.classList.toggle('is-hidden', v !== 0);
      if (els.mute) els.mute.setAttribute('aria-label', v === 0 ? 'Aktivizo volumin' : 'Fik volumin');
      if (persist) storageSet('spiroweb.radio.volume', String(v));
    }
    var storedVolume = parseFloat(storageGet('spiroweb.radio.volume'));
    applyVolume(isFinite(storedVolume) ? storedVolume : 0.7, false);

    if (els.volume) {
      els.volume.addEventListener('input', function () {
        applyVolume(Number(els.volume.value) / 100, true);
      });
    }
    if (els.mute) {
      els.mute.addEventListener('click', function () {
        applyVolume(audio.muted || audio.volume === 0 ? 0.7 : 0, true);
      });
    }

    /* ---- UI-Ereignisse ---- */
    listEl.addEventListener('click', function (event) {
      var btn = event.target.closest('.radio-item');
      if (!btn) return;
      var st = byId[btn.getAttribute('data-id')];
      if (st) selectStation(st);
    });
    listEl.addEventListener('error', function (event) {
      var img = event.target;
      if (!img || img.tagName !== 'IMG' || !img.classList.contains('radio-item-logo')) return;
      var fb = document.createElement('span');
      fb.className = 'radio-item-logo radio-logo-fallback';
      fb.setAttribute('aria-hidden', 'true');
      fb.textContent = img.getAttribute('data-letter') || '?';
      img.replaceWith(fb);
    }, true);

    var searchEl = document.getElementById('radio-search');
    if (searchEl) {
      searchEl.addEventListener('input', function () {
        query = searchEl.value || '';
        renderList();
        listEl.scrollTop = 0;
      });
    }

    $all('.sort-btn').forEach(function (btn) {
      btn.addEventListener('click', function () {
        sortMode = btn.getAttribute('data-sort') || 'default';
        $all('.sort-btn').forEach(function (other) {
          var on = other === btn;
          other.classList.toggle('is-active', on);
          other.setAttribute('aria-pressed', String(on));
        });
        renderList();
        listEl.scrollTop = 0;
      });
    });

    if (els.toggle) els.toggle.addEventListener('click', togglePlayback);
    if (els.miniToggle) els.miniToggle.addEventListener('click', togglePlayback);
    if (els.miniClose) els.miniClose.addEventListener('click', resetPlayer);

    if ('IntersectionObserver' in window && panelEl) {
      var io = new IntersectionObserver(function (entries) {
        var entry = entries[0];
        radioInView = !!entry && entry.isIntersecting && entry.intersectionRatio >= 0.25;
        updateMini();
      }, { threshold: [0, 0.25, 0.6] });
      io.observe(panelEl);
    } else {
      radioInView = true;
    }

    renderList();
    updateToggleButton();
    updateMini();
  }

  /* ------------------------------------------------------------------------
     04 · Webcam Live (nur Kameras aus al.m3u, HLS über hls.js / Safari nativ)
     ------------------------------------------------------------------------ */
  function initWebcam() {
    var cameras = DATA.cameras || [];
    var gridEl = document.getElementById('webcam-grid');
    if (!gridEl) return;
    var countEl = document.getElementById('webcam-count');
    var filtersEl = document.getElementById('webcam-filters');
    var searchEl = document.getElementById('webcam-search');
    var playerEl = document.getElementById('webcam-player');
    var video = document.getElementById('webcam-video');
    var placeholder = document.getElementById('webcam-placeholder');
    var placeholderText = document.getElementById('webcam-placeholder-text');
    var liveBadge = document.getElementById('webcam-live-badge');
    var nameEl = document.getElementById('webcam-name');
    var locEl = document.getElementById('webcam-location');
    var toggleBtn = document.getElementById('webcam-toggle');
    var iconPlay = document.getElementById('webcam-icon-play');
    var iconPause = document.getElementById('webcam-icon-pause');
    var muteBtn = document.getElementById('webcam-mute');
    var iconVolOn = document.getElementById('webcam-icon-vol-on');
    var iconVolOff = document.getElementById('webcam-icon-vol-off');
    var volumeEl = document.getElementById('webcam-volume');
    var fullBtn = document.getElementById('webcam-fullscreen');
    var statusEl = document.getElementById('webcam-status');

    if (!video || !statusEl) return;

    var CAMERA_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m22 8-6 4 6 4V8Z"/><rect width="14" height="12" x="2" y="6" rx="2"/></svg>';

    function start(cameras) {
    var region = 'all';
    var query = '';
    var active = null;
    var hls = null;
    var streamKind = '';
    var loadToken = 0;

    video.volume = 0.7;
    video.muted = false;

    function setStatus(text, cls) {
      statusEl.textContent = text;
      statusEl.className = 'radio-status' + (cls ? ' ' + cls : '');
    }

    function showPlaceholder(text) {
      if (!placeholder) return;
      placeholder.hidden = false;
      if (placeholderText) placeholderText.textContent = text;
      if (liveBadge) liveBadge.hidden = true;
    }

    function hidePlaceholder() {
      if (placeholder) placeholder.hidden = true;
    }

    function destroyStream() {
      streamKind = '';
      if (hls) {
        try { hls.destroy(); } catch (e) { /* ignorieren */ }
        hls = null;
      }
      try { video.pause(); } catch (e) { /* ignorieren */ }
      video.removeAttribute('src');
      try { video.load(); } catch (e) { /* ignorieren */ }
    }

    function syncPlayButton() {
      if (!toggleBtn) return;
      var playing = !video.paused && !video.ended;
      toggleBtn.disabled = !active;
      if (iconPlay) iconPlay.classList.toggle('is-hidden', playing);
      if (iconPause) iconPause.classList.toggle('is-hidden', !playing);
      toggleBtn.setAttribute('aria-label', playing ? 'Pauzë kamera' : 'Luaj kamerën');
    }

    function syncVolume() {
      var silent = video.muted || video.volume === 0;
      if (muteBtn) muteBtn.setAttribute('aria-label', silent ? 'Aktivizo volumin' : 'Fik volum-in');
      if (iconVolOn) iconVolOn.classList.toggle('is-hidden', silent);
      if (iconVolOff) iconVolOff.classList.toggle('is-hidden', !silent);
      if (volumeEl && document.activeElement !== volumeEl) {
        volumeEl.value = String(Math.round(video.volume * 100));
      }
    }

    function updateControlsEnabled() {
      var has = !!active;
      if (toggleBtn) toggleBtn.disabled = !has;
      if (muteBtn) muteBtn.disabled = !has;
      if (volumeEl) volumeEl.disabled = !has;
      if (fullBtn) fullBtn.disabled = !has;
    }

    function playCurrent() {
      if (!active) return;
      var promise;
      try { promise = video.play(); } catch (e) { return; }
      if (promise && typeof promise.catch === 'function') {
        promise.catch(function (err) {
          if (!err || err.name !== 'NotAllowedError') return;
          /* Autoplay mit Ton blockiert: stumm starten, Nutzer kann Ton einschalten */
          video.muted = true;
          syncVolume();
          var retry = video.play();
          if (retry && typeof retry.catch === 'function') retry.catch(function () {});
        });
      }
    }

    function failStream(message) {
      setStatus(message || 'Kamera nuk është e disponueshme tani. Provo një kamerë tjetër.', 'is-error');
      showPlaceholder('Kamera nuk është e disponueshme tani');
      syncPlayButton();
    }

    function placeText(cam) {
      return [cam.city, cam.region].filter(function (v, i, arr) {
        return v && arr.indexOf(v) === i;
      }).join(' · ');
    }

    function highlightActive() {
      $all('.webcam-item', gridEl).forEach(function (btn) {
        var on = !!active && btn.getAttribute('data-id') === String(active.id);
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }

    function loadCamera(cam) {
      var token = ++loadToken;
      active = cam;
      highlightActive();
      if (nameEl) nameEl.textContent = cam.name;
      if (locEl) locEl.textContent = placeText(cam) || 'Kosovë';
      hidePlaceholder();
      if (liveBadge) liveBadge.hidden = true;
      setStatus('Duke ngarkuar kamerën ' + cam.name + ' …');
      destroyStream();
      updateControlsEnabled();
      syncPlayButton();

      var url = cam.url;
      var HlsCtor = window.Hls;
      var canNative = video.canPlayType && video.canPlayType('application/vnd.apple.mpegurl');

      if (HlsCtor && HlsCtor.isSupported()) {
        streamKind = 'hls';
        hls = new HlsCtor({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 30,
          maxBufferLength: 12,
          manifestLoadingTimeOut: 12000,
          manifestLoadingMaxRetry: 1,
          manifestLoadingRetryDelay: 500,
          levelLoadingMaxRetry: 1,
          fragLoadingMaxRetry: 1
        });
        hls.on(HlsCtor.Events.MANIFEST_PARSED, function () {
          if (token !== loadToken) return;
          setStatus('Kamera u ngarkua · ' + cam.name);
          playCurrent();
        });
        hls.on(HlsCtor.Events.ERROR, function (event, data) {
          if (token !== loadToken) return;
          if (data && data.fatal) {
            failStream();
            destroyStream();
          }
        });
        hls.loadSource(url);
        hls.attachMedia(video);
      } else if (canNative) {
        streamKind = 'native';
        video.src = url;
        try { video.load(); } catch (e) { /* ignorieren */ }
        playCurrent();
      } else {
        setStatus('Shfletuesi nuk e mbështet transmetimin HLS.', 'is-error');
        showPlaceholder('Ky shfletues nuk mbështet pamjen live HLS');
      }
    }

    /* Video-Ereignisse */
    video.addEventListener('playing', function () {
      if (!active || !streamKind) return;
      hidePlaceholder();
      if (liveBadge) liveBadge.hidden = false;
      setStatus('Po luan live · ' + active.name, 'is-live');
      syncPlayButton();
    });
    video.addEventListener('pause', function () {
      if (active && streamKind && !video.ended && !video.error) {
        setStatus('Pauzë · ' + active.name);
      }
      if (liveBadge) liveBadge.hidden = true;
      syncPlayButton();
    });
    video.addEventListener('waiting', function () {
      if (active && streamKind) setStatus('Duke u ngarkuar …');
    });
    video.addEventListener('error', function () {
      if (!active || streamKind !== 'native') return;
      failStream();
    });
    video.addEventListener('volumechange', syncVolume);
    video.addEventListener('click', function () {
      if (!active) return;
      if (video.paused) playCurrent(); else video.pause();
    });

    if (toggleBtn) toggleBtn.addEventListener('click', function () {
      if (!active) return;
      if (video.paused) playCurrent(); else video.pause();
    });
    if (muteBtn) muteBtn.addEventListener('click', function () {
      if (!active) return;
      video.muted = !video.muted;
      if (!video.muted && video.volume === 0) video.volume = 0.7;
      syncVolume();
    });
    if (volumeEl) volumeEl.addEventListener('input', function () {
      if (!active) return;
      var val = Number(volumeEl.value) / 100;
      video.volume = isFinite(val) ? Math.max(0, Math.min(1, val)) : 0.7;
      if (video.volume > 0) video.muted = false;
      syncVolume();
    });
    if (fullBtn) fullBtn.addEventListener('click', function () {
      if (!active) return;
      if (document.fullscreenElement) {
        if (document.exitFullscreen) document.exitFullscreen();
        return;
      }
      if (playerEl && playerEl.requestFullscreen) {
        playerEl.requestFullscreen().catch(function () {});
      } else if (video.webkitEnterFullscreen) {
        video.webkitEnterFullscreen();
      } else if (video.requestFullscreen) {
        video.requestFullscreen();
      }
    });
    document.addEventListener('fullscreenchange', function () {
      if (fullBtn) fullBtn.setAttribute('aria-label', document.fullscreenElement ? 'Dil nga ekrani i plotë' : 'Ekran i plotë');
    });

    /* Liste, Filter und Suche */
    function filteredCameras() {
      var q = normText(query).trim();
      return cameras.filter(function (cam) {
        if (region !== 'all' && cam.region !== region) return false;
        if (!q) return true;
        return normText(cam.name).indexOf(q) !== -1 ||
          normText(cam.city).indexOf(q) !== -1 ||
          normText(cam.region).indexOf(q) !== -1;
      });
    }

    function renderFilters() {
      if (!filtersEl) return;
      var regions = [];
      cameras.forEach(function (cam) {
        if (cam.region && regions.indexOf(cam.region) === -1) regions.push(cam.region);
      });
      var html = '<button type="button" class="webcam-filter' + (region === 'all' ? ' is-active' : '') + '" data-region="all" aria-pressed="' + (region === 'all') + '">Të gjitha</button>';
      html += regions.map(function (r) {
        return '<button type="button" class="webcam-filter' + (region === r ? ' is-active' : '') + '" data-region="' + esc(r) + '" aria-pressed="' + (region === r) + '">' + esc(r) + '</button>';
      }).join('');
      filtersEl.innerHTML = html;
    }

    function renderGrid() {
      var list = filteredCameras();
      gridEl.innerHTML = list.map(function (cam) {
        var on = !!active && active.id === cam.id;
        return '<button type="button" class="webcam-item' + (on ? ' is-active' : '') + '" data-id="' + esc(cam.id) + '" ' +
          'aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(cam.name) + '">' +
          '<span class="webcam-thumb">' + CAMERA_ICON + '</span>' +
          '<span class="webcam-item-info">' +
            '<span class="webcam-item-name">' + esc(cam.name) + '</span>' +
            '<span class="webcam-item-meta">' + esc(placeText(cam) || 'Kosovë') + '</span>' +
          '</span>' +
        '</button>';
      }).join('');
      if (!list.length) {
        gridEl.innerHTML = '<p class="feed-empty">Asnjë kamerë nuk përputhet me kërkimin. Provo një term tjetër.</p>';
      }
      if (countEl) {
        var q = query.trim();
        if (q) {
          countEl.textContent = cameras.length + ' kamera publike · ' + list.length + (list.length === 1 ? ' rezultat për “' : ' rezultate për “') + q + '”';
        } else if (region !== 'all') {
          countEl.textContent = cameras.length + ' kamera publike · rajoni: ' + region + ' (' + list.length + ')';
        } else {
          countEl.textContent = cameras.length + ' kamera publike në Kosovë · pa TV, pa reklama';
        }
      }
    }

    gridEl.addEventListener('click', function (event) {
      var btn = event.target.closest('.webcam-item');
      if (!btn) return;
      var cam = null;
      cameras.forEach(function (c) { if (String(c.id) === btn.getAttribute('data-id')) cam = c; });
      if (cam) loadCamera(cam);
    });

    if (filtersEl) {
      filtersEl.addEventListener('click', function (event) {
        var btn = event.target.closest('.webcam-filter');
        if (!btn) return;
        region = btn.getAttribute('data-region') || 'all';
        renderFilters();
        renderGrid();
        gridEl.scrollTop = 0;
      });
    }

    if (searchEl) {
      searchEl.addEventListener('input', function () {
        query = searchEl.value || '';
        renderGrid();
        gridEl.scrollTop = 0;
      });
    }

    syncVolume();
    updateControlsEnabled();
    renderFilters();
    renderGrid();
    syncPlayButton();
    showPlaceholder('Zgjidh një kamerë për të nisur pamjen live');
    }

    if (cameras.length) {
      start(cameras);
      return;
    }

    /* Fallback: Kameraliste direkt aus al.m3u lesen (nur Abschnitt „Cameras“) */
    gridEl.innerHTML = '<p class="loading-line">Duke ngarkuar kamerat…</p>';
    if (countEl) countEl.textContent = 'Duke ngarkuar kamerat…';
    fetch('al.m3u', { cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.text();
      })
      .then(function (text) {
        var list = parseCamerasM3u(text);
        if (!list.length) throw new Error('empty');
        start(list);
      })
      .catch(function () {
        gridEl.innerHTML = '<p class="loading-line">Lista e kamerave nuk mund të ngarkohet për momentin.</p>';
        if (countEl) countEl.textContent = '0 kamera';
      });
  }

  /* Nur der Cameras-Abschnitt aus al.m3u (wie in tools/build-data.py) */
  function parseCamerasM3u(text) {
    var src = String(text || '');
    var marker = src.search(/^\s*#?\s*Cameras\s*$/im);
    if (marker !== -1) src = src.slice(marker);
    src = src.replace(/^(\s*)EXTINF:/gm, '$1#EXTINF:');
    var lines = src.split(/\r?\n/).map(function (line) { return line.trim(); });
    var fixes = {
      'Station i Autobusave': 'Stacioni i Autobusave',
      'Rethi i Çagllavices': 'Rrethi i Çagllavicës',
      'Rethi i Arabeve': 'Rrethi i Arabeve',
      'Magjistralja Vushtrri-Mitrovicë': 'Magjistralja Vushtrri–Mitrovicë',
      'Magjistralja Vushtrri-Mitrovice': 'Magjistralja Vushtrri–Mitrovicë',
      'Fushë Kosov': 'Fushë Kosovë',
      'Rr.Tirana, Prizren': 'Rr. Tirana, Prizren'
    };
    var rules = [
      [['autobusave', 'tokbashqe', 'ulpian', 'bregu i diellit', 'bill clinton', 'pejton', 'veternik', 'arabeve'], 'Prishtinë', 'Prishtinë'],
      [['çagllavic', 'cagllavic'], 'Çagllavicë', 'Prishtinë'],
      [['fushë kosov', 'fushe kosov'], 'Fushë Kosovë', 'Prishtinë'],
      [['batllav'], 'Batllavë', 'Prishtinë'],
      [['gjakov'], 'Gjakovë', 'Gjakovë'],
      [['vushtrri', 'mitrovic'], 'Vushtrri–Mitrovicë', 'Mitrovicë'],
      [['brezovic'], 'Brezovicë', 'Prizren'],
      [['vërmic', 'vermic'], 'Vërmicë', 'Prizren'],
      [['prizren', 'tirana', 'wesley clark'], 'Prizren', 'Prizren'],
      [['ferizaj'], 'Ferizaj', 'Ferizaj'],
      [['gjilan'], 'Gjilan', 'Gjilan']
    ];
    var out = [];
    var seen = {};
    function addEntry(raw, url) {
      if (!raw || !/^https?:\/\//i.test(url)) return;
      var name = fixes[raw] || raw;
      var low = name.toLowerCase();
      var city = 'Kosovë';
      var region = 'Kosovë';
      for (var k = 0; k < rules.length; k++) {
        var keys = rules[k][0];
        var hit = false;
        for (var n = 0; n < keys.length; n++) {
          if (low.indexOf(keys[n]) !== -1) { hit = true; break; }
        }
        if (hit) {
          city = rules[k][1];
          region = rules[k][2];
          break;
        }
      }
      var m = url.match(/\/([^/]+)\/index\.m3u8/);
      var id = m ? m[1] : 'cam-' + (out.length + 1);
      if (seen[id]) return;
      seen[id] = true;
      out.push({ id: id, name: name, city: city, region: region, url: url });
    }
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i];
      if (line.indexOf('#EXTINF') !== 0) continue;
      var comma = line.indexOf(',');
      var raw = comma !== -1 ? line.slice(comma + 1).replace(/\s+/g, ' ').trim() : '';
      for (var j = i + 1; j < lines.length; j++) {
        var next = lines[j];
        if (!next || next.charAt(0) === '#') continue;
        addEntry(raw, next);
        break;
      }
    }
    return out;
  }

  /* ------------------------------------------------------------------------
     05 · Moti (live über Open-Meteo, kein API-Key nötig)
     ------------------------------------------------------------------------ */
  var WEATHER_CITIES = [
    {
      country: 'Kosovë',
      cities: [
        { name: 'Prishtinë', lat: 42.6629, lon: 21.1655 },
        { name: 'Prizren', lat: 42.2139, lon: 20.7397 },
        { name: 'Pejë', lat: 42.6593, lon: 20.2887 },
        { name: 'Gjakovë', lat: 42.3803, lon: 20.4308 },
        { name: 'Mitrovicë', lat: 42.8914, lon: 20.8660 },
        { name: 'Ferizaj', lat: 42.3702, lon: 21.1553 },
        { name: 'Gjilan', lat: 42.4635, lon: 21.4694 }
      ]
    },
    {
      country: 'Shqipëri',
      cities: [
        { name: 'Tiranë', lat: 41.3275, lon: 19.8187 },
        { name: 'Durrës', lat: 41.3246, lon: 19.4565 },
        { name: 'Vlorë', lat: 40.4667, lon: 19.4897 },
        { name: 'Shkodër', lat: 42.0683, lon: 19.5126 },
        { name: 'Elbasan', lat: 41.1125, lon: 20.0822 },
        { name: 'Korçë', lat: 40.6186, lon: 20.7808 }
      ]
    },
    {
      country: 'Maqedoni',
      cities: [
        { name: 'Shkup', lat: 41.9981, lon: 21.4254 },
        { name: 'Tetovë', lat: 41.9987, lon: 20.9714 },
        { name: 'Gostivar', lat: 41.7961, lon: 20.9082 },
        { name: 'Dibër', lat: 41.5244, lon: 20.5242 },
        { name: 'Strugë', lat: 41.1778, lon: 20.6783 },
        { name: 'Manastir', lat: 41.0297, lon: 21.3292 }
      ]
    }
  ];

  var WEATHER_CODES = {
    0: ['Kthjellët', '☀️', '🌙'],
    1: ['Kryesisht kthjellët', '🌤️', '🌙'],
    2: ['Pjesërisht me re', '⛅', '⛅'],
    3: ['Me re', '☁️', '☁️'],
    45: ['Mjegull', '🌫️', '🌫️'],
    48: ['Mjegull me ngricë', '🌫️', '🌫️'],
    51: ['Vesë e lehtë', '🌦️', '🌦️'],
    53: ['Vesë', '🌦️', '🌦️'],
    55: ['Vesë e dendur', '🌦️', '🌦️'],
    56: ['Vesë që ngrin', '🌧️', '🌧️'],
    57: ['Vesë e dendur që ngrin', '🌧️', '🌧️'],
    61: ['Shi i lehtë', '🌦️', '🌦️'],
    63: ['Shi', '🌧️', '🌧️'],
    65: ['Shi i dendur', '🌧️', '🌧️'],
    66: ['Shi që ngrin', '🌧️', '🌧️'],
    67: ['Shi i dendur që ngrin', '🌧️', '🌧️'],
    71: ['Dëborë e lehtë', '🌨️', '🌨️'],
    73: ['Dëborë', '🌨️', '🌨️'],
    75: ['Dëborë e dendur', '❄️', '❄️'],
    77: ['Kokrra dëbore', '❄️', '❄️'],
    80: ['Rrebesh i lehtë shiu', '🌦️', '🌦️'],
    81: ['Rrebeshe shiu', '🌧️', '🌧️'],
    82: ['Rrebeshe të fuqishme shiu', '⛈️', '⛈️'],
    85: ['Rrebeshe dëbore', '🌨️', '🌨️'],
    86: ['Rrebeshe të dendura dëbore', '🌨️', '🌨️'],
    95: ['Stuhi me bubullima', '⛈️', '⛈️'],
    96: ['Stuhi me breshër', '⛈️', '⛈️'],
    99: ['Stuhi e fortë me breshër', '⛈️', '⛈️']
  };

  function weatherInfo(code, isDay) {
    var entry = WEATHER_CODES[Number(code)] || ['Kushte të panjohura', '🌡️', '🌙'];
    return { label: entry[0], icon: isDay === false ? entry[2] : entry[1] };
  }

  var WEEKDAYS = ['Die', 'Hën', 'Mar', 'Mër', 'Enj', 'Pre', 'Sht'];

  function initWeather() {
    var tabsEl = document.getElementById('weather-countries');
    var citySel = document.getElementById('weather-city');
    var panel = document.getElementById('weather-panel');
    if (!tabsEl || !citySel || !panel || !WEATHER_CITIES.length) return;

    var countryIdx = 0;
    var cityIdx = 0;
    var cache = {};
    var requestId = 0;
    var controller = null;

    function currentCity() {
      return WEATHER_CITIES[countryIdx].cities[cityIdx];
    }

    function renderCountryTabs() {
      tabsEl.innerHTML = WEATHER_CITIES.map(function (country, index) {
        return '<button type="button" class="pill-btn" role="tab" data-country="' + index + '" ' +
          'aria-selected="' + (index === countryIdx ? 'true' : 'false') + '">' + esc(country.country) + '</button>';
      }).join('');
    }

    function renderCityOptions() {
      var cities = WEATHER_CITIES[countryIdx].cities;
      if (cityIdx >= cities.length) cityIdx = 0;
      citySel.innerHTML = cities.map(function (city, index) {
        return '<option value="' + index + '"' + (index === cityIdx ? ' selected' : '') + '>' + esc(city.name) + '</option>';
      }).join('');
    }

    function renderWeather(city, countryName, data, stale) {
      var cur = data.current || {};
      var daily = data.daily || {};
      var isDay = cur.is_day !== 0;
      var info = weatherInfo(cur.weather_code, isDay);
      var temp = Math.round(Number(cur.temperature_2m));
      var feels = Math.round(Number(cur.apparent_temperature));
      var humidity = cur.relative_humidity_2m != null ? Math.round(Number(cur.relative_humidity_2m)) + '%' : '—';
      var wind = cur.wind_speed_10m != null ? Math.round(Number(cur.wind_speed_10m)) + ' km/h' : '—';

      var rainMax = null;
      (daily.precipitation_probability_max || []).forEach(function (value) {
        if (value != null) rainMax = rainMax === null ? value : Math.max(rainMax, value);
      });

      var days = [];
      var times = daily.time || [];
      var codes = daily.weather_code || [];
      var tMax = daily.temperature_2m_max || [];
      var tMin = daily.temperature_2m_min || [];
      var rain = daily.precipitation_probability_max || [];
      for (var i = 0; i < times.length; i++) {
        var d = new Date(times[i] + 'T12:00:00');
        var dayInfo = weatherInfo(codes[i], true);
        var name = i === 0 ? 'Sot' : WEEKDAYS[d.getDay()];
        var dateLabel = String(d.getDate()) + '.' + String(d.getMonth() + 1) + '.';
        days.push(
          '<div class="forecast-day">' +
            '<span class="forecast-name">' + esc(name) + ' <i>' + esc(dateLabel) + '</i></span>' +
            '<span class="forecast-icon" aria-hidden="true" title="' + esc(dayInfo.label) + '">' + dayInfo.icon + '</span>' +
            '<span class="forecast-temps">' + Math.round(Number(tMax[i])) + '° <i>' + Math.round(Number(tMin[i])) + '°</i></span>' +
            '<span class="forecast-rain">' + esc(dayInfo.label) + (rain[i] != null ? ' · ' + Math.round(Number(rain[i])) + '%' : '') + '</span>' +
          '</div>'
        );
      }

      var stamp = '';
      if (cur.time) {
        var parts = String(cur.time).split('T');
        stamp = ' · Përditësuar: ' + parts[1].slice(0, 5) + (parts[0] ? ' (' + parts[0] + ')' : '');
      }

      panel.innerHTML =
        '<div class="weather-now">' +
          '<div class="weather-main">' +
            '<div class="weather-icon" aria-hidden="true">' + info.icon + '</div>' +
            '<div>' +
              '<p class="weather-city">' + esc(city.name) + ' · ' + esc(countryName) + '</p>' +
              '<p class="weather-temp">' + temp + '<span>°C</span></p>' +
              '<p class="weather-desc">' + esc(info.label) + ' · Ndjehet si ' + feels + '°C</p>' +
            '</div>' +
          '</div>' +
          '<div class="weather-details">' +
            '<div class="weather-detail"><span>Ndjehet si</span><b>' + feels + ' °C</b></div>' +
            '<div class="weather-detail"><span>Lagështia</span><b>' + esc(humidity) + '</b></div>' +
            '<div class="weather-detail"><span>Era</span><b>' + esc(wind) + '</b></div>' +
            '<div class="weather-detail"><span>Shi (5 ditë)</span><b>' + (rainMax != null ? Math.round(Number(rainMax)) + '%' : '—') + '</b></div>' +
          '</div>' +
        '</div>' +
        (days.length ? '<div class="forecast-grid">' + days.join('') + '</div>' : '') +
        '<p class="data-note">Të dhëna: Open-Meteo.com' + esc(stamp) +
          (stale ? ' · Snapshot i ruajtur (lidhja live me internetin nuk u arrit)' : '') + '</p>';
    }

    function renderWeatherError(city, countryName) {
      panel.innerHTML =
        '<div class="weather-error" role="alert">' +
          'Moti për ' + esc(city.name) + ' (' + esc(countryName) + ') nuk mund të ngarkohet tani. ' +
          'Kontrollo lidhjen me internetin dhe provo përsëri.' +
          '<button type="button" class="retry-btn" id="weather-retry">Riprovo</button>' +
        '</div>';
      var retry = document.getElementById('weather-retry');
      if (retry) retry.addEventListener('click', function () { loadWeather(true); });
    }

    function loadWeather(force) {
      var country = WEATHER_CITIES[countryIdx];
      var city = currentCity();
      var key = city.lat + ',' + city.lon;
      if (!force && cache[key]) {
        renderWeather(city, country.country, cache[key]);
        return;
      }
      panel.innerHTML = '<p class="loading-line">Duke ngarkuar motin për ' + esc(city.name) + '…</p>';
      var rid = ++requestId;
      if (controller) { try { controller.abort(); } catch (e) { /* egal */ } }
      controller = new AbortController();
      var timer = window.setTimeout(function () { try { controller.abort(); } catch (e) { /* egal */ } }, 12000);
      var url = 'https://api.open-meteo.com/v1/forecast?latitude=' + city.lat + '&longitude=' + city.lon +
        '&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m' +
        '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max' +
        '&timezone=auto&forecast_days=5&wind_speed_unit=kmh';
      fetch(url, { signal: controller.signal })
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(function (json) {
          window.clearTimeout(timer);
          if (rid !== requestId) return;
          cache[key] = json;
          renderWeather(city, country.country, json);
        })
        .catch(function () {
          window.clearTimeout(timer);
          if (rid !== requestId) return;
          var baked = (DATA.weather || {})[key];
          if (baked) renderWeather(city, country.country, baked, true);
          else renderWeatherError(city, country.country);
        });
    }

    tabsEl.addEventListener('click', function (event) {
      var btn = event.target.closest('[data-country]');
      if (!btn) return;
      var idx = Number(btn.getAttribute('data-country'));
      if (!isFinite(idx) || idx === countryIdx) return;
      countryIdx = idx;
      cityIdx = 0;
      renderCountryTabs();
      renderCityOptions();
      loadWeather(false);
    });
    citySel.addEventListener('change', function () {
      cityIdx = Number(citySel.value) || 0;
      loadWeather(false);
    });

    renderCountryTabs();
    renderCityOptions();
    loadWeather(false);
  }

  /* ------------------------------------------------------------------------
     05 · Lidhje të rekomanduara
     ------------------------------------------------------------------------ */
  function linkIcon(name) {
    var open = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
    var paths = {
      music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
      sport: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4a2 2 0 0 0 2 4h1M17 6h3a2 2 0 0 1-2 4h-1"/>',
      chat: '<path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/>',
      download: '<path d="M12 3v12m0 0l-4-4m4 4l4-4M4 19h16"/>',
      cloud: '<path d="M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z"/>',
      image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
      plane: '<path d="M17.8 19.2L16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2z"/>',
      bank: '<path d="M3 21h18M5 21V10M9 21V10M15 21V10M19 21V10M12 3l9 5H3l9-5z"/>',
      university: '<path d="M22 10L12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
      globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'
    };
    return open + (paths[name] || paths.globe) + '</svg>';
  }

  function renderLinks() {
    var grid = document.getElementById('links-grid');
    if (!grid) return;
    grid.innerHTML = LINKS.map(function (group, index) {
      var links = group.links || [];
      var items = links.map(function (pair) {
        var url = safeUrl(pair[1]);
        if (!url) return '';
        if (url.charAt(0) === '#') {
          return '<li class="is-internal"><a href="' + esc(url) + '">' + esc(pair[0]) + '</a></li>';
        }
        return '<li><a' + linkAttrs(url) + '>' + esc(pair[0]) + '</a></li>';
      }).join('');
      return '<details class="link-group"' + (index === 0 ? ' open' : '') + '>' +
        '<summary>' +
          '<span class="link-group-icon">' + linkIcon(group.icon) + '</span>' +
          '<span class="link-group-title">' + esc(group.title) + '</span>' +
          '<span class="link-group-count">' + links.length + '</span>' +
        '</summary>' +
        '<ul class="link-group-list">' + items + '</ul>' +
      '</details>';
    }).join('');
  }

  /* ------------------------------------------------------------------------
     06 · Mediat Shqiptare („më shumë“ / „më pak“)
     ------------------------------------------------------------------------ */
  function initMedia() {
    var btn = document.getElementById('media-more');
    var grid = document.getElementById('media-grid');
    if (!btn || !grid) return;
    var extras = $all('.media-extra', grid);
    var countEl = document.getElementById('media-count');
    var total = $all('li', grid).length;
    if (countEl) countEl.textContent = total + ' media shqiptare';
    if (!extras.length) { btn.hidden = true; return; }
    btn.addEventListener('click', function () {
      var open = btn.getAttribute('aria-expanded') === 'true';
      extras.forEach(function (li) { li.hidden = open; });
      btn.setAttribute('aria-expanded', String(!open));
      btn.innerHTML = (open ? 'më shumë' : 'më pak') + ' <span aria-hidden="true">' + (open ? '＋' : '−') + '</span>';
    });
  }

  /* ------------------------------------------------------------------------
     Hero-Partikelfeld (WebGL mit Canvas-Fallback) – aus dem Silvester-Design
     ------------------------------------------------------------------------ */
  function initWebGLField(canvas) {
    var gl = canvas.getContext('webgl', { alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return false;

    var vertexSource = [
      'precision highp float;',
      'attribute vec3 a_particle;',
      'uniform vec2 u_resolution, u_mouse, u_pulsePoint;',
      'uniform float u_time, u_amount, u_mode, u_pulse;',
      'varying float v_alpha;',
      'varying vec3 v_color;',
      'mat2 rot(float a){return mat2(cos(a),-sin(a),sin(a),cos(a));}',
      'void main(){',
      ' float id=a_particle.x, az=a_particle.y*6.283185, zz=a_particle.z*2.0-1.0;',
      ' float rr=sqrt(max(0.0,1.0-zz*zz));',
      ' vec3 sphere=vec3(cos(az)*rr,zz,sin(az)*rr);',
      ' float lane=mod(floor(id*18000.0),3.0);',
      ' float radius=sqrt(id);',
      ' float spiralAngle=radius*8.1+lane*2.094395+(a_particle.y-.5)*1.25;',
      ' vec3 nebula=vec3(cos(spiralAngle)*radius,sin(spiralAngle)*radius*.72,(a_particle.z-.5)*.24);',
      ' vec3 helix=vec3(cos(zz*8.0+lane*2.1)*(.70+(a_particle.y-.5)*.13),zz*1.15,sin(zz*8.0+lane*2.1)*(.70+(a_particle.y-.5)*.13));',
      ' vec2 ripple=vec2(cos(az),sin(az))*(.18+radius*.84+sin(radius*18.0-u_time*1.4)*.035);',
      ' vec3 form=u_mode<.5?sphere:(u_mode<1.5?nebula:(u_mode<2.5?helix:vec3(ripple, sin(radius*18.0-u_time)*.08)));',
      ' form.xy=rot(u_time*.018)*form.xy;',
      ' float aspect=u_resolution.x/u_resolution.y;',
      ' float fitScale=min(1.0,aspect);',
      ' float sceneScale=u_mode<.5?(aspect<.8?.76:1.02):(aspect<.8?1.05:1.42);',
      ' vec2 pos=form.xy*vec2(1.0/max(aspect,.01),1.0)*fitScale*sceneScale;',
      ' pos.x+= (aspect>.8?.2:.05)*fitScale;',
      ' if(aspect<.8) pos.y+=.62;',
      ' vec2 mouse=u_mouse;',
      ' vec2 away=pos-mouse;',
      ' float influence=exp(-dot(away,away)*11.0)*u_amount;',
      ' pos+=away/max(length(away),.001)*(influence*.12);',
      ' pos+=u_mouse*vec2(.018,-.018);',
      ' float pulseDistance=length(pos-u_pulsePoint);',
      ' float pulseEdge=(pulseDistance-u_pulse*1.65)*18.0;',
      ' float heat=exp(-pulseEdge*pulseEdge)*step(0.001,u_pulse)*(1.0-u_pulse*.48);',
      ' float breath=.94+sin(u_time*.55+id*14.0)*.035;',
      ' float perspective=1.0/(1.0-form.z*.12);',
      ' gl_Position=vec4(pos*breath*perspective,form.z*.22,1.0);',
      ' gl_PointSize=clamp((1.0+influence*2.5+heat*2.4)*(1.65+(.5+form.z)*1.1),1.0,7.5);',
      ' v_alpha=(.24+(.5+.5*sin(id*61.0+u_time*.24))*.52+influence*.28+heat*.8)*(1.0-smoothstep(.88,1.48,length(form.xy))*.7);',
      ' vec3 cyan=vec3(.49,.83,.99), violet=vec3(.65,.55,.98);',
      ' v_color=mix(violet,cyan,clamp(.5+.5*sin(az+id*8.0),0.0,1.0))+vec3(heat*.28);',
      '}'
    ].join('\n');
    var fragmentSource = [
      'precision mediump float;',
      'varying float v_alpha;',
      'varying vec3 v_color;',
      'void main(){',
      ' vec2 p=gl_PointCoord-.5;',
      ' float r=length(p)*2.0;',
      ' float glow=exp(-r*r*5.5)*(1.0-smoothstep(.72,1.0,r));',
      ' if(glow<.015) discard;',
      ' gl_FragColor=vec4(v_color,glow*clamp(v_alpha,0.0,1.0));',
      '}'
    ].join('\n');

    function compile(type, source) {
      var shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        gl.deleteShader(shader);
        return null;
      }
      return shader;
    }
    var vertex = compile(gl.VERTEX_SHADER, vertexSource);
    var fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
    if (!vertex || !fragment) return false;
    var program = gl.createProgram();
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;

    var count = window.innerWidth < 700 ? 8000 : 18000;
    var particles = new Float32Array(count * 3);
    for (var i = 0; i < count; i++) {
      particles[i * 3] = (i + .5) / count;
      particles[i * 3 + 1] = Math.random();
      particles[i * 3 + 2] = Math.random();
    }
    var buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, particles, gl.STATIC_DRAW);
    gl.useProgram(program);
    var particleLocation = gl.getAttribLocation(program, 'a_particle');
    gl.enableVertexAttribArray(particleLocation);
    gl.vertexAttribPointer(particleLocation, 3, gl.FLOAT, false, 0, 0);
    var uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      mouse: gl.getUniformLocation(program, 'u_mouse'),
      time: gl.getUniformLocation(program, 'u_time'),
      amount: gl.getUniformLocation(program, 'u_amount'),
      mode: gl.getUniformLocation(program, 'u_mode'),
      pulse: gl.getUniformLocation(program, 'u_pulse'),
      pulsePoint: gl.getUniformLocation(program, 'u_pulsePoint')
    };
    var mouseX = 0, mouseY = 0, pulseX = 0, pulseY = 0, pulseStart = -Infinity;
    var lastFrame = 0;
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var mode = 0;
    var hero = canvas.closest('.ember-hero');
    if (!hero) return false;

    function resize() {
      var rect = hero.getBoundingClientRect();
      var dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(rect.width * dpr));
      canvas.height = Math.max(1, Math.round(rect.height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
    }
    function draw(now) {
      if (document.hidden) return;
      if (!reducedMotion && now - lastFrame < 32) {
        window.requestAnimationFrame(draw);
        return;
      }
      lastFrame = now;
      var pulse = Math.min(1, Math.max(0, (now - pulseStart) / 1800));
      var pulseRunning = pulse < 1 && pulseStart > 0;
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform2f(uniforms.mouse, mouseX, mouseY);
      gl.uniform1f(uniforms.time, reducedMotion ? 0 : now * .001);
      gl.uniform1f(uniforms.amount, reducedMotion ? 0 : .9);
      gl.uniform1f(uniforms.mode, mode);
      gl.uniform1f(uniforms.pulse, pulseRunning ? pulse : 0);
      gl.uniform2f(uniforms.pulsePoint, pulseX, pulseY);
      gl.drawArrays(gl.POINTS, 0, count);
      if (!reducedMotion || pulseRunning) window.requestAnimationFrame(draw);
    }
    hero.addEventListener('pointermove', function (event) {
      var rect = hero.getBoundingClientRect();
      mouseX = ((event.clientX - rect.left) / rect.width - .5) * 2;
      mouseY = -((event.clientY - rect.top) / rect.height - .5) * 2;
    });
    hero.addEventListener('pointerleave', function () { mouseX = 0; mouseY = 0; });
    hero.querySelectorAll('[data-field-mode]').forEach(function (button) {
      button.addEventListener('click', function () {
        mode = Number(button.getAttribute('data-field-mode'));
        hero.querySelectorAll('[data-field-mode]').forEach(function (item) {
          item.setAttribute('aria-pressed', String(item === button));
        });
        if (reducedMotion) draw(performance.now());
      });
    });
    hero.addEventListener('click', function (event) {
      if (event.target.closest('a, button')) return;
      var rect = hero.getBoundingClientRect();
      pulseX = ((event.clientX - rect.left) / rect.width - .5) * 2;
      pulseY = -((event.clientY - rect.top) / rect.height - .5) * 2;
      pulseStart = performance.now();
      if (reducedMotion) draw(performance.now());
    });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) window.requestAnimationFrame(draw);
    });
    resize();
    hero.classList.add('field-active');
    window.requestAnimationFrame(draw);
    return true;
  }

  function initEmberField() {
    var canvas = document.getElementById('ember-field');
    if (canvas && initWebGLField(canvas)) return;
    var hero = document.querySelector('.ember-hero');
    var orb = hero && hero.querySelector('.ember-orb');
    var pulseLayer = document.getElementById('ember-pulse');
    var context = canvas && canvas.getContext('2d');
    if (!hero) return;

    var width = 0;
    var height = 0;
    var pixelRatio = 1;
    var pointerX = 0;
    var pointerY = 0;
    var leanX = 0;
    var leanY = 0;
    var pulseStarted = -Infinity;
    var pulseX = 0;
    var pulseY = 0;
    var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var points = [];
    var pointCount = window.innerWidth < 700 ? 8000 : 18000;

    for (var i = 0; i < pointCount; i++) {
      var arm = i % 3;
      var radial = Math.sqrt(Math.random());
      var spiral = Math.random() > .18;
      var angle = spiral
        ? radial * 8.1 + arm * (Math.PI * 2 / 3) + (Math.random() - .5) * (.25 + radial * .8)
        : Math.random() * Math.PI * 2;
      var spread = radial * (.78 + Math.random() * .34);
      points.push({
        x: Math.cos(angle) * spread,
        y: Math.sin(angle) * spread * (.58 + Math.random() * .22),
        z: (Math.random() - .5) * .72,
        radius: .92 + Math.random() * .16,
        phase: Math.random() * Math.PI * 2,
        size: .55 + Math.random() * 1.05
      });
    }

    function resize() {
      if (!canvas || !context) return;
      var rect = hero.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    }

    function render(now) {
      if (!canvas || !context) return;
      var time = reducedMotion ? 0 : now * .001;
      var pulseAge = (now - pulseStarted) / 1000;
      var pulseActive = pulseAge >= 0 && pulseAge < 1.7;
      var pulseFront = pulseActive ? Math.min(1.55, pulseAge * 1.18) : 0;
      var centerX = width * (width < 700 ? .69 : .57);
      var centerY = height * .51;
      var sphereRadius = Math.min(width * (width < 700 ? .82 : .7), height * (width < 700 ? .58 : .9));
      leanX += (pointerY * -.42 - leanX) * .065;
      leanY += (pointerX * .62 - leanY) * .065;
      var breath = 1 + (reducedMotion ? 0 : Math.sin(time * .42) * .012);
      var rotateY = time * .055 + leanY;
      var rotateX = leanX + (reducedMotion ? 0 : Math.sin(time * .22) * .025);
      var cosY = Math.cos(rotateY);
      var sinY = Math.sin(rotateY);
      var cosX = Math.cos(rotateX);
      var sinX = Math.sin(rotateX);
      var projected = [];

      if (width < 1 || height < 1) return;
      context.clearRect(0, 0, width, height);

      var glow = context.createRadialGradient(centerX, centerY, sphereRadius * .06, centerX, centerY, sphereRadius * 1.1);
      glow.addColorStop(0, 'rgba(62, 154, 201, .16)');
      glow.addColorStop(.42, 'rgba(104, 86, 176, .1)');
      glow.addColorStop(1, 'rgba(25, 17, 17, 0)');
      context.fillStyle = glow;
      context.beginPath();
      context.arc(centerX, centerY, sphereRadius * 1.1, 0, Math.PI * 2);
      context.fill();

      for (var j = 0; j < points.length; j++) {
        var point = points[j];
        var flowPhase = point.phase + time * .38 + point.y * 4.2;
        var flow = reducedMotion ? 0 : Math.sin(flowPhase) * .018;
        var flowX = point.x + Math.cos(flowPhase * .7) * flow;
        var flowZ = point.z + Math.sin(flowPhase * .7) * flow;
        var x1 = point.x * cosY + point.z * sinY;
        var z1 = -point.x * sinY + point.z * cosY;
        var y1 = point.y * cosX - z1 * sinX;
        var z2 = point.y * sinX + z1 * cosX;
        var ripple = 1 + (reducedMotion ? 0 : Math.sin(flowPhase * 1.8) * .012);
        var depth = 1 / (1 - z2 * .28);
        var radialSpread = sphereRadius * breath * point.radius * ripple;
        var screenX = centerX + x1 * radialSpread * depth;
        var screenY = centerY + y1 * radialSpread * depth;
        var cursorDX = screenX - (centerX + pointerX * sphereRadius * .72);
        var cursorDY = screenY - (centerY + pointerY * sphereRadius * .72);
        var cursorDistance = Math.hypot(cursorDX, cursorDY);
        var cursorForce = reducedMotion ? 0 : Math.exp(-Math.pow(cursorDistance / (sphereRadius * .24), 2));
        var cursorPush = cursorForce * sphereRadius * .075;
        projected.push({
          x: screenX + (cursorDistance ? cursorDX / cursorDistance * cursorPush : 0),
          y: screenY + (cursorDistance ? cursorDY / cursorDistance * cursorPush : 0),
          z: z2,
          size: point.size * depth * (1 + cursorForce * .7),
          phase: point.phase,
          y: point.y,
          cursorForce: cursorForce,
          pulseDistance: pulseActive ? Math.hypot(centerX + x1 * radialSpread * depth - pulseX, centerY + y1 * radialSpread * depth - pulseY) / sphereRadius : 10
        });
      }

      projected.sort(function (a, b) { return a.z - b.z; });
      for (var k = 0; k < projected.length; k++) {
        var particle = projected[k];
        var depthAlpha = .22 + ((particle.z + 1) * .5) * .7;
        var warm = (Math.sin(particle.phase + time * .25 + particle.y * 2) + 1) * .5;
        var heat = pulseActive
          ? Math.exp(-Math.pow((particle.pulseDistance - pulseFront) / .055, 2)) * Math.max(0, 1 - pulseAge / 1.7)
          : 0;
        var alpha = Math.min(1, depthAlpha * (.54 + warm * .42) + heat * .86 + particle.cursorForce * .24);
        var radius = particle.size * (.48 + warm * .4 + heat * 1.25);
        context.fillStyle = heat > .42 || particle.cursorForce > .3 || warm > .84
          ? 'rgba(125, 211, 252, ' + alpha + ')'
          : 'rgba(167, 139, 250, ' + alpha + ')';
        context.shadowBlur = heat > .55 ? 11 : (warm > .96 ? 4 : 0);
        context.shadowColor = heat > .55 ? 'rgba(103, 232, 249, .9)' : 'rgba(167, 139, 250, .55)';
        context.beginPath();
        context.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
        context.fill();
      }
      context.shadowBlur = 0;

      if (pulseActive) {
        var pulseAlpha = Math.max(0, 1 - pulseAge / 1.7);
        context.beginPath();
        context.arc(pulseX, pulseY, pulseFront * sphereRadius, 0, Math.PI * 2);
        context.strokeStyle = 'rgba(103, 232, 249, ' + (pulseAlpha * .48) + ')';
        context.lineWidth = 1.4;
        context.shadowBlur = 18;
        context.shadowColor = 'rgba(167, 139, 250, ' + (pulseAlpha * .7) + ')';
        context.stroke();
        context.shadowBlur = 0;
      }

      if (!reducedMotion && !document.hidden) window.requestAnimationFrame(render);
    }

    hero.addEventListener('pointermove', function (event) {
      var rect = hero.getBoundingClientRect();
      pointerX = ((event.clientX - rect.left) / rect.width - .5) * 2;
      pointerY = ((event.clientY - rect.top) / rect.height - .5) * 2;
      if (orb) {
        orb.style.setProperty('--orb-x', (pointerX * Math.min(width * .075, 84)) + 'px');
        orb.style.setProperty('--orb-y', (pointerY * Math.min(height * .06, 54)) + 'px');
        orb.style.setProperty('--orb-tilt-x', (pointerX * 12) + 'deg');
        orb.style.setProperty('--orb-tilt-y', (pointerY * -10) + 'deg');
      }
    });
    hero.addEventListener('pointerleave', function () {
      pointerX = 0;
      pointerY = 0;
      if (orb) {
        orb.style.setProperty('--orb-x', '0px');
        orb.style.setProperty('--orb-y', '0px');
        orb.style.setProperty('--orb-tilt-x', '0deg');
        orb.style.setProperty('--orb-tilt-y', '0deg');
      }
    });
    hero.addEventListener('click', function (event) {
      if (!event.target.closest('a, button')) {
        pulseStarted = performance.now();
        var rect = hero.getBoundingClientRect();
        pulseX = event.clientX - rect.left;
        pulseY = event.clientY - rect.top;
        if (pulseLayer && !reducedMotion) {
          var wave = document.createElement('span');
          wave.className = 'heat-wave';
          wave.style.left = pulseX + 'px';
          wave.style.top = pulseY + 'px';
          pulseLayer.appendChild(wave);
          window.setTimeout(function () { wave.remove(); }, 1550);
        }
        if (reducedMotion) render(performance.now());
      }
    });
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && !reducedMotion) window.requestAnimationFrame(render);
    });

    resize();
    if (context) {
      hero.classList.add('field-active');
      window.requestAnimationFrame(render);
    }
  }

  /* ------------------------------------------------------------------------
     Start
     ------------------------------------------------------------------------ */
  document.addEventListener('DOMContentLoaded', function () {
    initHeader();
    initMobileMenu();
    initEmberField();
    initNewYearCountdown();
    initFooterYear();
    initScrollSpy();
    renderHeroCounts();
    renderNews();
    initLiveNews();
    initCategoryTabs();
    initRadio();
    initWebcam();
    initWeather();
    renderLinks();
    initMedia();
  });
})();
