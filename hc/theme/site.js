// Comportements du centre d'aide Planzone (repris du thème Zendesk, sans jQuery) et recherche locale.
document.addEventListener('DOMContentLoaded', function () {
  var ESCAPE = 27;
  var lang = document.documentElement.lang || 'fr';

  // Menu utilisateur (mobile)
  var burger = document.querySelector('.header .menu-button');
  var userMenu = document.querySelector('#user-nav');
  function toggleNav(toggle, menu) {
    var open = menu.getAttribute('aria-expanded') === 'true';
    menu.setAttribute('aria-expanded', !open); toggle.setAttribute('aria-expanded', !open);
  }
  if (burger && userMenu) {
    burger.addEventListener('click', function (e) { e.stopPropagation(); toggleNav(burger, userMenu); });
    userMenu.addEventListener('keyup', function (e) { if (e.keyCode === ESCAPE) { toggleNav(burger, userMenu); burger.focus(); } });
  }

  // Barres latérales repliables
  document.querySelectorAll('.collapsible-nav, .collapsible-sidebar').forEach(function (el) {
    var toggle = el.querySelector('.collapsible-nav-toggle, .collapsible-sidebar-toggle');
    if (toggle) el.addEventListener('click', function () { toggleNav(toggle, el); });
  });

  // Sélecteur de langue
  document.querySelectorAll('.dropdown').forEach(function (d) {
    var toggle = d.querySelector('.dropdown-toggle'), menu = d.querySelector('.dropdown-menu');
    if (!toggle || !menu) return;
    toggle.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = menu.getAttribute('aria-expanded') === 'true';
      menu.setAttribute('aria-expanded', !open); toggle.setAttribute('aria-expanded', !open);
    });
    document.addEventListener('click', function () { menu.setAttribute('aria-expanded', false); toggle.setAttribute('aria-expanded', false); });
    menu.addEventListener('keydown', function (e) { if (e.keyCode === ESCAPE) { menu.setAttribute('aria-expanded', false); toggle.focus(); } });
  });

  // En-tête qui se masque au défilement (grands écrans)
  var header = document.querySelector('.cd-header');
  if (header && window.innerWidth > 1170) {
    var previousTop = 0, headerHeight = header.offsetHeight;
    window.addEventListener('scroll', function () {
      var top = window.scrollY;
      if (top < previousTop) {
        if (top > 0 && header.classList.contains('is-fixed')) header.classList.add('is-visible');
        else header.classList.remove('is-visible', 'is-fixed');
      } else {
        header.classList.remove('is-visible');
        if (top > headerHeight && !header.classList.contains('is-fixed')) header.classList.add('is-fixed');
      }
      previousTop = top;
    }, { passive: true });
  }

  // Menu principal plein écran
  var trigger = document.querySelector('.cd-primary-nav-trigger'), primary = document.querySelector('.cd-primary-nav');
  if (trigger && primary) trigger.addEventListener('click', function (e) {
    e.preventDefault();
    document.querySelector('.cd-menu-icon').classList.toggle('is-clicked');
    header.classList.toggle('menu-is-open');
    var visible = primary.classList.toggle('is-visible');
    document.body.classList.toggle('overflow-hidden', visible);
  });

  // Dates relatives (« il y a 8 jours »)
  var rtf = window.Intl && Intl.RelativeTimeFormat ? new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }) : null;
  document.querySelectorAll('time[data-datetime="relative"]').forEach(function (t) {
    if (!rtf) return;
    var s = (new Date(t.getAttribute('datetime')) - Date.now()) / 1000, a = Math.abs(s);
    var u = a < 60 ? ['second', s] : a < 3600 ? ['minute', s / 60] : a < 86400 ? ['hour', s / 3600] : a < 2592000 ? ['day', s / 86400] : a < 31536000 ? ['month', s / 2592000] : ['year', s / 31536000];
    t.textContent = rtf.format(Math.round(u[1]), u[0]);
  });

  // Recherche locale
  var root = document.querySelector('[data-search-page]');
  if (!root) return;
  var locale = root.getAttribute('data-locale'), i18n = JSON.parse(root.getAttribute('data-i18n'));
  var q = (new URLSearchParams(location.search).get('query') || '').trim();
  document.querySelectorAll('input[name="query"]').forEach(function (i) { i.value = q; });
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var norm = function (s) { return s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); };
  var heading = root.querySelector('.search-results-subheading'), list = root.querySelector('.search-results-list'), side = root.querySelector('.search-results-sidebar');
  if (!q) { heading.innerHTML = esc(i18n.noneHelp); return; }
  fetch('/hc/' + locale + '/search-index.json').then(function (r) { return r.json(); }).then(function (items) {
    var STOP = ' le la les un une des de du et ou en au aux a pour par sur dans avec son sa ses ce cet cette qui que est sont ne pas plus mon ma mes the an of to in on for and or is are with how what my your '.split(' ');
    var terms = norm(q).split(/[^a-z0-9]+/).filter(function (w) { return w.length > 1 && STOP.indexOf(w) < 0; });
    if (!terms.length) terms = [norm(q)];
    var score = function (it, all) {
      var ti = norm(it.t), tx = norm(it.x), sc = 0, hit = 0;
      terms.forEach(function (w) { var re = new RegExp('(^|[^a-z0-9])' + w, 'g'), inT = re.test(ti), n = (tx.match(re) || []).length; if (inT || n) hit++; sc += (inT ? 10 : 0) + Math.min(n, 5); });
      return all ? (hit === terms.length ? sc : 0) : sc;
    };
    var found = items.map(function (it) { return [score(it, true), it]; }).filter(function (p) { return p[0] > 0; });
    if (!found.length) found = items.map(function (it) { return [score(it, false), it]; }).filter(function (p) { return p[0] > 0; });
    found.sort(function (a, b) { return b[0] - a[0]; });
    var n = found.length, per = 25, pageNo = Math.max(1, parseInt(new URLSearchParams(location.search).get('page') || '1', 10)), pages = Math.ceil(n / per);
    var shown = found.slice((pageNo - 1) * per, pageNo * per);
    side.innerHTML = '<section class="filters-in-section collapsible-sidebar" aria-expanded="false"><button type="button" class="collapsible-sidebar-toggle" aria-expanded="false" aria-label="' + esc(i18n.byType) + '"><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" focusable="false" viewBox="0 0 12 12" class="collapsible-sidebar-toggle-icon chevron-icon"><path fill="none" stroke="currentColor" stroke-linecap="round" d="M3 4.5l2.6 2.6c.2.2.5.2.7 0L9 4.5"/></svg><svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" focusable="false" viewBox="0 0 12 12" class="collapsible-sidebar-toggle-icon x-icon"><path stroke="currentColor" stroke-linecap="round" d="M3 9l6-6m0 6L3 3"/></svg></button><h3 class="collapsible-sidebar-title sidenav-title">' + esc(i18n.byType) + '</h3><ul class="multibrand-filter-list"><li><a href="#" class="sidenav-item current" aria-current="page"><span class="sidenav-subitem filter-name">' + esc(i18n.allTypes) + '</span> <span class="sidenav-subitem doc-count">(' + n + ')</span></a></li><li><a href="#" class="sidenav-item"><span class="sidenav-subitem filter-name">' + esc(i18n.articles) + '</span> <span class="sidenav-subitem doc-count">(' + n + ')</span></a></li></ul></section>';
    var sec = side.querySelector('.collapsible-sidebar'); sec.addEventListener('click', function () { var o = sec.getAttribute('aria-expanded') === 'true'; sec.setAttribute('aria-expanded', !o); });
    if (!n) { heading.innerHTML = esc(i18n.none).replace('§', esc(q)) + '<p class="search-results-description">' + esc(i18n.noneHelp) + '</p>'; return; }
    heading.innerHTML = (n === 1 ? i18n.count1 : i18n.countN.replace('#', n)).replace('§', esc(q));
    var fmt = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' });
    list.innerHTML = shown.map(function (p) {
      var it = p[1], tx = it.x, nt = norm(tx), pos = -1;
      var at = function (h, w, from) { var re = new RegExp('(^|[^a-z0-9])' + w, 'g'); re.lastIndex = from || 0; var m = re.exec(h); return m ? m.index + m[1].length : -1; };
      terms.forEach(function (w) { var i = at(nt, w); if (i >= 0 && (pos < 0 || i < pos)) pos = i; });
      var start = Math.max(0, pos - 60), ex = (start ? '…' : '') + tx.slice(start, start + 200) + (start + 200 < tx.length ? '…' : '');
      var html = esc(ex);
      terms.forEach(function (w) {
        var nh = norm(html), out = '', i = 0, k;
        while ((k = at(nh, w, i)) >= 0) { out += html.slice(i, k) + '<em>' + html.slice(k, k + w.length) + '</em>'; i = k + w.length; }
        html = out + html.slice(i);
      });
      return '<li class="search-result-list-item result-article"><h2 class="search-result-title"><a href="' + it.u + '" class="results-list-item-link">' + esc(it.t) + '</a></h2><div class="search-result-icons"></div><article><ul class="meta-group"><li><ol class="breadcrumbs search-result-breadcrumbs"><li title="' + esc(it.c) + '"><a href="' + it.cu + '">' + esc(it.c) + '</a></li><li title="' + esc(it.s) + '"><a href="' + it.su + '">' + esc(it.s) + '</a></li></ol></li><li class="meta-data"><time datetime="' + it.d + '">' + fmt.format(new Date(it.d)) + '</time></li></ul><div class="search-results-description">' + html + '</div></article></li>';
    }).join('');
    if (pages > 1) {
      var link = function (n) { var u = new URLSearchParams(location.search); u.set('page', n); return '?' + u.toString(); };
      var nav = document.createElement('nav'); nav.className = 'pagination';
      var items = [];
      if (pageNo > 1) items.push('<li class="pagination-prev"><a href="' + link(pageNo - 1) + '" rel="prev">‹</a></li>');
      for (var k = 1; k <= pages; k++) items.push(k === pageNo ? '<li class="pagination-current"><span>' + k + '</span></li>' : '<li><a href="' + link(k) + '">' + k + '</a></li>');
      if (pageNo < pages) items.push('<li class="pagination-next"><a href="' + link(pageNo + 1) + '" rel="next">›</a></li>');
      nav.innerHTML = '<ul>' + items.join('') + '</ul>';
      list.after(nav);
    }
  });
});

// Parcours certifiant : mémorise les tutoriels lus pour la page /hc/fr/certification.
(function () {
  var el = document.querySelector('[data-article-id]');
  if (!el) return;
  try {
    var key = 'pzCertification', s = JSON.parse(localStorage.getItem(key) || '{}'), id = el.getAttribute('data-article-id');
    s.read = s.read || [];
    if (s.read.indexOf(id) < 0) { s.read.push(id); localStorage.setItem(key, JSON.stringify(s)); }
    // Barre de parcours d'une leçon : les leçons déjà lues du module sont marquées.
    document.querySelectorAll('.pzc-lesson-steps [data-lesson]').forEach(function (li) {
      if (s.read.map(String).indexOf(li.getAttribute('data-lesson')) >= 0) li.classList.add('is-read');
    });
  } catch (e) {}
})();
