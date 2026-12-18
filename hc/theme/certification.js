// Certifications Planzone : parcours Utilisateur et Administrateur, quiz de module, examen blanc, examen final et certificat.
// Le programme est rendu à la génération (certification-page.mjs) : ce script y ajoute la progression du lecteur,
// enregistrée dans ce navigateur (localStorage). L'examen final est tiré, corrigé et signé par /hc/api/certification.php :
// la page ne connaît pas ses bonnes réponses, et seul le serveur peut émettre un certificat dont le lien est valide.
(function () {
  'use strict';
  var root = document.querySelector('[data-certification]');
  var dataEl = document.getElementById('pzc-data');
  if (!root || !dataEl) return;
  var D = JSON.parse(dataEl.textContent);
  var STATIC = root.innerHTML; // programme généré, réaffiché à chaque retour au parcours
  var KEY = 'pzCertification';
  var PAGE = '/hc/fr/certification';
  var TRACKS = {}; D.tracks.forEach(function (t) { TRACKS[t.id] = t; });
  var keyHandler = null;

  // ---------- État ----------
  function normalize(s) {
    s = s && typeof s === 'object' ? s : {};
    s.read = (Array.isArray(s.read) ? s.read : []).map(String);
    ['modules', 'practice', 'certs', 'exams', 'mastered', 'mock'].forEach(function (k) { if (!s[k] || typeof s[k] !== 'object') s[k] = {}; });
    return s;
  }
  function load() {
    var s;
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { s = {}; }
    s = normalize(s);
    if (s.v !== 2) { // progression de la première version : modules 1 à 5, certificat non signé
      Object.keys(s.modules).forEach(function (k) { if (/^\d+$/.test(k)) { s.modules['u' + k] = s.modules[k]; delete s.modules[k]; } });
      if (s.cert) { s.legacyCert = true; delete s.cert; }
      delete s.exam; s.v = 2; save(s);
    }
    return s;
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function isRead(s, a) { return s.read.indexOf(a.id) >= 0; }
  function moduleDone(s, m) { return !!(s.modules[m.id] && s.modules[m.id].passed); }
  function readCount(s, m) { return m.articles.filter(function (a) { return isRead(s, a); }).length; }
  function doneCount(s, t) { return t.modules.filter(function (m) { return moduleDone(s, m); }).length; }
  function masteredCount(s, m) { return m.quiz.filter(function (q) { return s.mastered[q.id]; }).length; }
  function hasProgress(s) { return s.read.length > 0 || Object.keys(s.modules).length > 0 || Object.keys(s.certs).length > 0; }
  function findModule(id) { for (var i = 0; i < D.tracks.length; i++) for (var j = 0; j < D.tracks[i].modules.length; j++) if (D.tracks[i].modules[j].id === id) return { track: D.tracks[i], module: D.tracks[i].modules[j] }; return null; }

  // ---------- Outils ----------
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function shuffle(list) { var a = list.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function longDate(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function isoDate(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function today() { return isoDate(new Date()); }
  function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }
  function setKeys(fn) { if (keyHandler) document.removeEventListener('keydown', keyHandler); keyHandler = fn; if (fn) document.addEventListener('keydown', fn); }
  function focusTop() { var h = root.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } window.scrollTo(0, 0); }
  function trackOf(id) { return TRACKS[id] || D.tracks[0]; }
  function slot(scope, name) { return scope.querySelector('[data-slot="' + name + '"]'); }
  function certNumber(c) { return 'PZC-' + (c.t === 'administrateur' ? 'A' : 'U') + c.d.replace(/-/g, '') + '-' + (c.specimen ? 'EXEMPLE' : c.code.split('.')[1].slice(0, 6).toUpperCase()); }
  function verifyUrl(c) { return D.site + PAGE + '?verifier=' + c.code; }
  function head(kicker, title, rest) { return '<header class="pzc-head"><p class="pzc-kicker">' + kicker + '</p><h1>' + title + '</h1>' + (rest || '') + '</header>'; }
  function api(action, body) {
    var opts = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {};
    return fetch(D.api + '?action=' + action, opts).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'http_' + r.status); e.code = j.error; throw e; } return j; });
    });
  }
  function apiError(e) {
    return ({ too_fast: 'Prenez le temps de lire les questions avant de terminer l’examen.', expired: 'Cette session d’examen a expiré. Recommencez l’examen.', draw: 'Cette session d’examen n’est plus valable. Recommencez l’examen.', pass: 'Votre réussite n’a pas pu être confirmée. Repassez l’examen.', name: 'Indiquez un prénom et un nom composés de lettres, d’espaces, d’apostrophes ou de tirets.' })[e.code] ||
      'Le service de certification ne répond pas. Vérifiez votre connexion, puis réessayez.';
  }
  function nextStep(s, t) {
    if (s.certs[t.id]) return { label: 'Voir mon certificat', href: '#certificat-' + t.id };
    for (var i = 0; i < t.modules.length; i++) {
      var m = t.modules[i];
      if (moduleDone(s, m)) continue;
      for (var j = 0; j < m.articles.length; j++) if (!isRead(s, m.articles[j])) return { label: (hasProgress(s) ? 'Continuer' : 'Commencer') + ' : leçon « ' + m.articles[j].t + ' »', href: m.articles[j].u, module: m };
      return { label: 'Continuer : quiz du module ' + m.n, href: '#quiz-' + m.id, module: m };
    }
    return { label: 'Passer l’examen final', href: '#examen-' + t.id };
  }
  // Tirage d'un quiz : d'abord les questions pas encore réussies, pour parcourir toute la banque au fil des essais.
  function draw(s, bank, n) {
    var fresh = shuffle(bank.filter(function (q) { return !s.mastered[q.id]; })), known = shuffle(bank.filter(function (q) { return s.mastered[q.id]; }));
    return shuffle(fresh.concat(known).slice(0, n));
  }
  function remember(results, qs) {
    var s = load();
    qs.forEach(function (q, i) { if (results[i]) s.mastered[q.id] = 1; else delete s.mastered[q.id]; });
    save(s); return s;
  }

  // ---------- Vue d'ensemble : le programme généré, complété par la progression ----------
  function overview(trackId, focusId) {
    setKeys(null);
    var s = load(); var t = trackOf(trackId); s.track = t.id; save(s);
    root.innerHTML = STATIC;
    root.classList.toggle('is-returning', hasProgress(s));
    var how = root.querySelector('.pzc-how'); if (how) how.open = !hasProgress(s); // étapes illustrées : dépliées à la première visite

    root.querySelectorAll('[data-track-tab]').forEach(function (tab) {
      var x = TRACKS[tab.getAttribute('data-track-tab')], cur = x.id === t.id, st = slot(tab, 'track-state');
      tab.classList.toggle('is-current', cur); if (cur) tab.setAttribute('aria-current', 'page');
      if (s.certs[x.id]) { st.textContent = 'Certifié'; st.classList.add('is-ok'); }
      else if (doneCount(s, x)) st.textContent = doneCount(s, x) + ' sur ' + x.modules.length + ' modules validés';
    });
    root.querySelectorAll('.pzc-panel').forEach(function (p) { p.hidden = p.getAttribute('data-track') !== t.id; });
    var panel = root.querySelector('.pzc-panel[data-track="' + t.id + '"]');
    var done = doneCount(s, t), total = t.modules.length, examOpen = done === total, cert = s.certs[t.id], step = nextStep(s, t);
    var lessonsRead = t.modules.reduce(function (n, m) { return n + readCount(s, m); }, 0);

    var rec = slot(panel, 'recommended'); if (rec && s.certs[t.recommended]) rec.remove();
    slot(panel, 'progress').innerHTML = '<section class="pzc-progress" aria-label="Votre progression">' +
      '<div class="pzc-progress-text"><strong>' + (cert ? 'Certification obtenue le ' + longDate(cert.d) : plural(done, 'module validé', 'modules validés') + ' sur ' + total) + '</strong><span>' + plural(lessonsRead, 'leçon lue', 'leçons lues') + ' sur ' + t.totals.tutos + '</span></div>' +
      '<div class="pzc-bar" role="progressbar" aria-label="Progression" aria-valuemin="0" aria-valuemax="' + (total + 1) + '" aria-valuenow="' + (done + (cert ? 1 : 0)) + '"><span style="width:' + Math.round((done + (cert ? 1 : 0)) / (total + 1) * 100) + '%"></span></div>' +
      '<p class="pzc-next"><a class="pzc-button" href="' + step.href + '">' + esc(step.label) + '</a></p></section>' +
      (s.legacyCert && t.id === 'utilisateur' && !cert ? '<p class="pzc-notice">Les certificats sont désormais signés par le serveur, pour que leur lien de vérification ne puisse pas être falsifié. Votre certificat précédent n’est plus vérifiable : vos modules restent validés, repassez l’examen final pour obtenir un certificat signé.</p>' : '');

    t.modules.forEach(function (m) {
      var li = panel.querySelector('[data-module="' + m.id + '"]'), r = readCount(s, m), st = s.modules[m.id], ok = moduleDone(s, m);
      li.classList.toggle('is-done', ok);
      li.classList.toggle('is-next', !cert && step.module === m);
      slot(li, 'read').textContent = ' · ' + r + ' sur ' + m.articles.length + ' lues';
      m.articles.forEach(function (a) {
        if (!isRead(s, a)) return;
        var item = li.querySelector('[data-lesson="' + a.id + '"]');
        item.classList.add('is-read'); item.querySelector('.pzc-check').textContent = '✓';
        item.insertAdjacentHTML('beforeend', '<span class="visibility-hidden"> (lue)</span>');
      });
      li.querySelectorAll('[data-practice]').forEach(function (box) {
        var k = box.getAttribute('data-practice'); box.checked = !!s.practice[k];
        box.addEventListener('change', function () { var cur = load(); if (box.checked) cur.practice[k] = true; else delete cur.practice[k]; save(cur); });
      });
      var status = slot(li, 'status'), actions = slot(li, 'actions');
      if (ok) {
        status.classList.add('is-ok');
        status.textContent = 'Module validé · ' + masteredCount(s, m) + ' questions réussies sur les ' + m.quiz.length + ' de la banque';
        actions.innerHTML = '<a class="pzc-link-button" href="#quiz-' + m.id + '">Refaire un quiz</a>';
      } else if (st) status.textContent = 'Dernier essai : ' + st.last + ' sur ' + t.quizDraw + '. Il faut ' + t.moduleThreshold + ' bonnes réponses.';
      else if (r >= m.articles.length) status.textContent = 'Leçons lues : vous pouvez valider le module.';
    });

    var mock = s.mock[t.id];
    if (mock) slot(panel, 'mock-status').textContent = 'Dernier examen blanc : ' + mock.last + ' sur ' + t.mockSize + ' · meilleur score ' + mock.best + ' sur ' + t.mockSize + '.';
    var ex = s.exams[t.id], final = panel.querySelector('#examen-final-' + t.id);
    final.classList.toggle('is-locked', !examOpen && !cert);
    if (cert) slot(final, 'exam-mark').textContent = '✓';
    slot(final, 'exam').innerHTML = cert ? '<p class="pzc-status is-ok">Réussi le ' + longDate(cert.d) + ' · ' + cert.s + ' sur ' + cert.m + '</p><a class="pzc-button" href="#certificat-' + t.id + '">Voir mon certificat</a>'
      : examOpen ? (ex ? '<p class="pzc-status">Dernier essai : ' + ex.last + ' sur ' + t.totals.exam + '.</p>' : '<p class="pzc-status">Tous les modules sont validés.</p>') + '<a class="pzc-button" href="#examen-' + t.id + '">Passer l’examen final</a>'
      : '<p class="pzc-status">Disponible quand les ' + total + ' modules sont validés (encore ' + (total - done) + ').</p>';

    var spec = slot(root, 'specimen');
    if (cert) spec.innerHTML = '<p class="pzc-actions"><a class="pzc-button pzc-button-secondary" href="#certificat-' + t.id + '">Voir mon certificat ' + esc(t.name) + '</a></p>';
    else { var x = new Date(); x.setFullYear(x.getFullYear() + D.validityYears); spec.innerHTML = '<p class="pzc-hint">Exemple de certificat :</p>' + certificateHtml({ t: t.id, n: 'Camille Martin', d: today(), x: isoDate(x), s: t.examThreshold + 1, m: t.totals.exam, specimen: true }); }

    slot(root, 'tools').innerHTML = '<section class="pzc-section pzc-tools"><h2>Votre progression</h2>' +
      '<p>Elle est enregistrée dans ce navigateur, sans compte. Pour continuer sur un autre appareil ou un autre navigateur, copiez votre lien de reprise et ouvrez-le là-bas.</p>' +
      '<p class="pzc-actions"><button type="button" class="pzc-button pzc-button-secondary" data-export>Copier mon lien de reprise</button> <button type="button" class="pzc-link-button" data-reset>Effacer ma progression</button></p>' +
      '<p class="pzc-copied" aria-live="polite"></p></section>';
    root.querySelector('[data-export]').addEventListener('click', function () {
      var out = root.querySelector('.pzc-tools .pzc-copied'), url = exportUrl(load());
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { out.textContent = 'Lien copié. Ouvrez-le sur l’autre appareil pour y retrouver votre progression.'; },
        function () { out.innerHTML = '<label>Votre lien de reprise, à copier : <input type="text" readonly value="' + esc(url) + '"></label>'; var inp = out.querySelector('input'); inp.focus(); inp.select(); });
    });
    root.querySelector('[data-reset]').addEventListener('click', function () {
      if (confirm('Effacer votre progression et vos certificats enregistrés dans ce navigateur ? Les liens de vérification déjà partagés resteront valables.')) {
        localStorage.removeItem(KEY); Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('pzcExam-') === 0) sessionStorage.removeItem(k); }); location.hash = t.id; overview(t.id);
      }
    });
    if (focusId) { var el = document.getElementById(focusId); if (el) { el.scrollIntoView(); return; } }
    window.scrollTo(0, 0);
  }

  // ---------- Reprise sur un autre appareil : la progression voyage dans le lien ----------
  function b64e(str) { return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function b64d(code) { return decodeURIComponent(escape(atob(code.replace(/-/g, '+').replace(/_/g, '/')))); }
  function exportUrl(s) {
    var p = { v: 2, read: s.read, modules: s.modules, practice: s.practice, certs: s.certs, exams: s.exams, mastered: s.mastered, mock: s.mock, track: s.track };
    return location.origin + PAGE + '#reprendre=' + b64e(JSON.stringify(p));
  }
  function merge(s, p) {
    p.read.forEach(function (id) { if (s.read.indexOf(id) < 0) s.read.push(id); });
    ['practice', 'mastered'].forEach(function (k) { Object.keys(p[k]).forEach(function (x) { s[k][x] = p[k][x]; }); });
    Object.keys(p.modules).forEach(function (id) { var a = s.modules[id] || {}, b = p.modules[id] || {}; s.modules[id] = { last: a.last != null ? a.last : b.last, best: Math.max(a.best || 0, b.best || 0), passed: !!(a.passed || b.passed), date: a.date || b.date }; });
    ['exams', 'mock'].forEach(function (k) { Object.keys(p[k]).forEach(function (id) { var a = s[k][id] || {}, b = p[k][id] || {}; s[k][id] = { last: a.last != null ? a.last : b.last, best: Math.max(a.best || 0, b.best || 0), date: a.date || b.date }; }); });
    Object.keys(p.certs).forEach(function (id) { if (!s.certs[id] && TRACKS[id] && p.certs[id] && p.certs[id].code) s.certs[id] = p.certs[id]; });
    if (!s.track && TRACKS[p.track]) s.track = p.track;
    return s;
  }
  function resume(code) {
    setKeys(null);
    var p;
    try { p = normalize(JSON.parse(b64d(code))); } catch (e) { p = null; }
    if (!p) {
      root.innerHTML = head('Reprise', 'Lien de reprise illisible', '<p class="pzc-lead">Ce lien est incomplet ou abîmé. Copiez-le de nouveau depuis l’appareil d’origine.</p>') + '<p class="pzc-actions"><a class="pzc-button" href="#' + trackOf(load().track).id + '">Aller au parcours</a></p>';
      focusTop(); return;
    }
    var passed = D.tracks.map(function (t) { return t.name + ' : ' + plural(doneCount(p, t), 'module validé', 'modules validés') + ' sur ' + t.modules.length + (p.certs[t.id] ? ', certificat obtenu' : ''); });
    root.innerHTML = head('Reprise', 'Reprendre votre progression', '<p class="pzc-lead">Ce lien contient une progression enregistrée sur un autre appareil. Elle sera ajoutée à celle de ce navigateur, sans rien effacer.</p>') +
      '<ul class="pzc-ticks">' + passed.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '<li>' + plural(p.read.length, 'leçon lue', 'leçons lues') + '</li></ul>' +
      '<p class="pzc-actions"><button type="button" class="pzc-button" data-import>Reprendre ici</button> <a class="pzc-link-button" href="#' + trackOf(load().track).id + '">Ne pas importer</a></p>';
    focusTop();
    root.querySelector('[data-import]').addEventListener('click', function () { var s = merge(load(), p); save(s); location.hash = trackOf(s.track).id; });
  }

  // ---------- Série de questions corrigées une à une : quiz de module, révision des erreurs, examen blanc ----------
  function session(o) {
    var qs = o.questions.map(function (q) { return Object.assign({}, q, { order: shuffle(q.a.map(function (_, i) { return i; })) }); });
    var idx = 0, results = [];
    function renderQuestion() {
      var q = qs[idx];
      root.innerHTML = head(o.kicker, esc(o.title), '<div class="pzc-steps" aria-hidden="true">' + qs.map(function (_, i) { var r = results[i]; return '<span class="' + (i === idx ? 'is-current' : r === true ? 'is-right' : r === false ? 'is-wrong' : '') + '"></span>'; }).join('') + '</div>') +
        '<form class="pzc-quiz" novalidate><fieldset class="pzc-q"><legend><span class="pzc-q-num">Question ' + (idx + 1) + ' sur ' + qs.length + (q.module ? ' · module ' + q.module.n : '') + '</span>' + esc(q.q) + '</legend>' +
        q.order.map(function (c, i) { return '<label class="pzc-option"><input type="radio" name="answer" value="' + c + '"><span class="pzc-key" aria-hidden="true">' + (i + 1) + '</span><span>' + esc(q.a[c]) + '</span></label>'; }).join('') +
        '<div class="pzc-feedback" aria-live="polite"></div></fieldset>' +
        '<div class="pzc-quiz-foot"><button type="submit" class="pzc-button" disabled>Valider</button><span class="pzc-hint pzc-keys-hint">Touches 1 à ' + q.a.length + ' pour choisir, Entrée pour valider.</span></div></form>';
      if (idx === 0) focusTop(); else { var lg = root.querySelector('legend'); lg.setAttribute('tabindex', '-1'); lg.focus({ preventScroll: true }); window.scrollTo(0, 0); }
      var form = root.querySelector('form'), btn = form.querySelector('button'), answered = false;
      form.addEventListener('change', function () { if (!answered) btn.disabled = false; });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (answered) { idx++; if (idx < qs.length) renderQuestion(); else { setKeys(null); o.done(results, qs); } return; }
        var picked = form.querySelector('input:checked'); if (!picked) return;
        answered = true;
        var good = +picked.value === q.ok; results[idx] = good;
        form.querySelector('.pzc-q').classList.add(good ? 'is-right' : 'is-wrong');
        form.querySelectorAll('input').forEach(function (inp) { inp.disabled = true; var lab = inp.parentNode; if (+inp.value === q.ok) lab.classList.add('is-answer'); else if (inp.checked) lab.classList.add('is-picked'); });
        form.querySelector('.pzc-feedback').innerHTML = '<strong>' + (good ? 'Bonne réponse.' : 'Ce n’est pas la bonne réponse.') + '</strong> ' + esc(q.why) + ' <a href="' + q.ref.u + '" target="_blank" rel="noopener">Revoir « ' + esc(q.ref.t) + ' »</a>';
        root.querySelectorAll('.pzc-steps span')[idx].className = good ? 'is-right' : 'is-wrong';
        btn.textContent = idx + 1 < qs.length ? 'Question suivante' : 'Voir mon résultat';
        btn.focus();
      });
      setKeys(function (e) {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        var n = parseInt(e.key, 10);
        if (n >= 1 && n <= q.order.length && !answered) { var inp = form.querySelectorAll('input')[n - 1]; inp.checked = true; inp.focus(); btn.disabled = false; e.preventDefault(); }
        else if (e.key === 'Enter' && !btn.disabled && document.activeElement !== btn) { e.preventDefault(); form.requestSubmit ? form.requestSubmit() : btn.click(); }
      });
    }
    renderQuestion();
  }
  function reviewList(qs, results) {
    return '<ol class="pzc-review">' + qs.map(function (q, i) {
      return '<li class="' + (results[i] ? 'is-right' : 'is-wrong') + '"><span class="pzc-review-mark" aria-hidden="true">' + (results[i] ? '✓' : '✗') + '</span><div><p class="pzc-review-q">' + esc(q.q) + '<span class="visibility-hidden">' + (results[i] ? ' : bonne réponse' : ' : mauvaise réponse') + '</span></p>' +
        (results[i] ? '' : '<p class="pzc-review-a">Réponse attendue : ' + esc(q.a[q.ok]) + '. <a href="' + q.ref.u + '">Revoir « ' + esc(q.ref.t) + ' »</a></p>') + '</div></li>';
    }).join('') + '</ol>';
  }
  function wrongOnes(qs, results) { return qs.filter(function (_, i) { return !results[i]; }); }
  function retryMistakes(kicker, backHref, wrong) {
    session({ kicker: kicker, title: 'Révision de vos erreurs', questions: wrong, done: function (results, qs) {
      remember(results, qs);
      var left = wrongOnes(qs, results), score = results.filter(Boolean).length;
      root.innerHTML = head(kicker, left.length ? 'Encore ' + plural(left.length, 'point à revoir', 'points à revoir') : 'Erreurs corrigées', '<p class="pzc-score-big">' + score + '<span> sur ' + qs.length + '</span></p><p class="pzc-lead">Cette révision ne compte pas pour la validation du module : elle sert à fixer les points manqués.</p>') +
        reviewList(qs, results) + '<p class="pzc-actions">' + (left.length ? '<button type="button" class="pzc-button" data-again>' + (left.length > 1 ? 'Revoir ces ' + left.length + ' questions' : 'Revoir cette question') + '</button> ' : '') + '<a class="pzc-' + (left.length ? 'link-' : '') + 'button" href="' + backHref + '">Retour au parcours</a></p>';
      focusTop();
      var again = root.querySelector('[data-again]'); if (again) again.addEventListener('click', function () { retryMistakes(kicker, backHref, left); });
    } });
  }

  // ---------- Quiz d'un module ----------
  function quiz(found) {
    var t = found.track, m = found.module, kicker = '<a href="#module-' + m.id + '">' + esc(t.name) + ' · module ' + m.n + '</a>';
    session({ kicker: kicker, title: m.title, questions: draw(load(), m.quiz, t.quizDraw), done: function (results, qs) {
      var score = results.filter(Boolean).length, passed = score >= t.moduleThreshold;
      var s = remember(results, qs); var prev = s.modules[m.id] || {};
      s.modules[m.id] = { last: score, best: Math.max(score, prev.best || 0), passed: passed || !!prev.passed, date: today() };
      save(s);
      var step = nextStep(s, t), wrong = wrongOnes(qs, results), left = m.quiz.length - masteredCount(s, m);
      root.innerHTML = head(kicker, passed ? 'Module validé' : 'Module pas encore validé', '<p class="pzc-score-big">' + score + '<span> sur ' + qs.length + '</span></p>' +
        '<p class="pzc-lead">' + (passed ? 'Bravo. ' + (step.module ? 'Prochaine étape : module ' + step.module.n + ', ' + esc(step.module.title) + '.' : doneCount(s, t) === t.modules.length && !s.certs[t.id] ? 'Tous les modules sont validés : l’examen final est ouvert.' : '') : 'Il faut ' + t.moduleThreshold + ' bonnes réponses. Relisez les leçons indiquées ci-dessous, puis réessayez : le quiz proposera d’abord les questions que vous n’avez pas encore réussies.') +
        (left ? ' Il vous reste ' + plural(left, 'question à réussir', 'questions à réussir') + ' dans la banque de ce module.' : ' Vous avez réussi toutes les questions de la banque de ce module.') + '</p>') +
        reviewList(qs, results) +
        '<p class="pzc-actions">' + (passed ? '<a class="pzc-button" href="' + step.href + '">' + esc(step.label) + '</a> ' : '<button type="button" class="pzc-button" data-retry>Recommencer le quiz</button> ') +
        (wrong.length ? '<button type="button" class="pzc-button pzc-button-secondary" data-mistakes>' + (wrong.length > 1 ? 'Revoir mes ' + wrong.length + ' erreurs' : 'Revoir mon erreur') + '</button> ' : '') +
        (passed && left ? '<button type="button" class="pzc-link-button" data-retry>Refaire un quiz</button> ' : '') +
        '<a class="pzc-link-button" href="#module-' + m.id + '">Retour au parcours</a></p>';
      focusTop();
      root.querySelectorAll('[data-retry]').forEach(function (b) { b.addEventListener('click', function () { quiz(found); }); });
      var mis = root.querySelector('[data-mistakes]'); if (mis) mis.addEventListener('click', function () { retryMistakes(kicker, '#module-' + m.id, wrong); });
    } });
  }

  // ---------- Examen blanc : questions des quiz de tous les modules, sans effet sur la certification ----------
  function mockExam(t) {
    var s = load(), per = Math.floor(t.mockSize / t.modules.length), extra = t.mockSize - per * t.modules.length, picked = [];
    shuffle(t.modules).forEach(function (m, i) { draw(s, m.quiz, per + (i < extra ? 1 : 0)).forEach(function (q) { picked.push(Object.assign({ module: m }, q)); }); });
    var kicker = '<a href="#entrainement-' + t.id + '">' + esc(t.title) + '</a>';
    session({ kicker: kicker, title: 'Examen blanc', questions: shuffle(picked), done: function (results, qs) {
      var score = results.filter(Boolean).length, st = remember(results, qs), prev = st.mock[t.id] || {};
      st.mock[t.id] = { last: score, best: Math.max(score, prev.best || 0), date: today() }; save(st);
      var ready = score >= Math.ceil(t.mockSize * t.examThreshold / t.totals.exam), wrong = wrongOnes(qs, results), open = doneCount(st, t) === t.modules.length;
      root.innerHTML = head(kicker, ready ? 'Vous êtes prêt pour l’examen final' : 'Encore un peu d’entraînement', '<p class="pzc-score-big">' + score + '<span> sur ' + qs.length + '</span></p>' +
        '<p class="pzc-lead">' + (ready ? 'Ce score correspond au niveau demandé à l’examen final.' : 'L’examen final demande ' + t.examThreshold + ' bonnes réponses sur ' + t.totals.exam + '. Revoyez les modules où vous avez perdu des points.') + ' L’examen blanc ne compte pas pour la certification.</p>') +
        '<section class="pzc-breakdown" aria-label="Résultat par module"><h2>Résultat par module</h2><ul>' + t.modules.map(function (m) {
          var mine = qs.map(function (q, i) { return q.module === m ? results[i] : null; }).filter(function (r) { return r !== null; }), ok = mine.filter(Boolean).length;
          return '<li class="' + (ok === mine.length ? 'is-ok' : '') + '"><a href="#module-' + m.id + '">Module ' + m.n + ' : ' + esc(m.title) + '</a><span>' + ok + ' sur ' + mine.length + '</span></li>';
        }).join('') + '</ul></section>' + reviewList(qs, results) +
        '<p class="pzc-actions">' + (ready && open && !st.certs[t.id] ? '<a class="pzc-button" href="#examen-' + t.id + '">Passer l’examen final</a> ' : '') +
        (wrong.length ? '<button type="button" class="pzc-button' + (ready && open ? ' pzc-button-secondary' : '') + '" data-mistakes>Revoir mes erreurs</button> ' : '') +
        '<button type="button" class="pzc-button pzc-button-secondary" data-retry>Nouvel examen blanc</button> <a class="pzc-link-button" href="#' + t.id + '">Retour au parcours</a></p>';
      focusTop();
      root.querySelector('[data-retry]').addEventListener('click', function () { mockExam(t); });
      var mis = root.querySelector('[data-mistakes]'); if (mis) mis.addEventListener('click', function () { retryMistakes(kicker, '#' + t.id, wrong); });
    } });
  }

  // ---------- Examen final : tiré et corrigé par le serveur ----------
  function exam(t) {
    setKeys(null);
    var s = load();
    if (doneCount(s, t) < t.modules.length) { overview(t.id, 'examen-final-' + t.id); return; }
    var SK = 'pzcExam-' + t.id, session;
    try { session = JSON.parse(sessionStorage.getItem(SK) || 'null'); } catch (e) { session = null; }
    var bank = {}; t.modules.forEach(function (m) { m.exam.forEach(function (q) { bank[q.id] = Object.assign({ module: m }, q); }); });
    if (session && session.questions.every(function (id) { return bank[id]; })) { run(); return; }
    root.innerHTML = head(esc(t.title), 'Examen final', '<p class="pzc-lead">Tous les modules sont validés. Voici comment se déroule l’examen.</p>') +
      '<ul class="pzc-ticks"><li>' + t.totals.exam + ' questions tirées au sort, ' + t.examPerModule + ' par module. Il faut ' + t.examThreshold + ' bonnes réponses.</li>' +
      '<li>Comptez une quinzaine de minutes. La session reste ouverte trois heures.</li>' +
      '<li>Vous pouvez revenir sur vos réponses tant que vous n’avez pas terminé.</li>' +
      '<li>Le résultat est donné par module, sans le détail des réponses.</li>' +
      '<li>En cas d’échec, vous pouvez repasser l’examen, avec un nouveau tirage.</li></ul>' +
      '<p class="pzc-missing" aria-live="polite"></p>' +
      '<p class="pzc-actions"><button type="button" class="pzc-button" data-start>Commencer l’examen</button> <a class="pzc-button pzc-button-secondary" href="#blanc-' + t.id + '">Passer d’abord un examen blanc</a> <a class="pzc-link-button" href="#' + t.id + '">Retour au parcours</a></p>';
    focusTop();
    root.querySelector('[data-start]').addEventListener('click', function () {
      var btn = this; btn.disabled = true; btn.textContent = 'Préparation de votre examen…';
      api('draw', { track: t.id }).then(function (d) {
        session = { draw: d.draw, questions: d.questions, orders: {}, answers: {}, idx: 0 };
        d.questions.forEach(function (id) { session.orders[id] = shuffle(bank[id].a.map(function (_, i) { return i; })); });
        persist(); run();
      }, function (e) { btn.disabled = false; btn.textContent = 'Commencer l’examen'; root.querySelector('.pzc-missing').textContent = apiError(e); });
    });

    function persist() { try { sessionStorage.setItem(SK, JSON.stringify(session)); } catch (e) {} }
    function run() {
      var id = session.questions[session.idx], q = bank[id], n = session.questions.length;
      var answeredCount = session.questions.filter(function (x) { return session.answers[x] !== undefined; }).length;
      root.innerHTML = head(esc(t.title), 'Examen final',
        '<p class="pzc-lead">' + n + ' questions, ' + t.examThreshold + ' bonnes réponses requises. Vous pouvez revenir sur vos réponses avant de terminer.</p>' +
        '<nav class="pzc-qnav" aria-label="Questions de l’examen">' + session.questions.map(function (x, i) {
          return '<button type="button" data-goto="' + i + '" class="' + (i === session.idx ? 'is-current ' : '') + (session.answers[x] !== undefined ? 'is-answered' : '') + '" aria-label="Question ' + (i + 1) + (session.answers[x] !== undefined ? ', répondue' : ', sans réponse') + '"' + (i === session.idx ? ' aria-current="step"' : '') + '>' + (i + 1) + '</button>';
        }).join('') + '</nav>') +
        '<form class="pzc-quiz" novalidate><fieldset class="pzc-q"><legend><span class="pzc-q-num">Question ' + (session.idx + 1) + ' sur ' + n + ' · module ' + q.module.n + '</span>' + esc(q.q) + '</legend>' +
        session.orders[id].map(function (o, i) { return '<label class="pzc-option"><input type="radio" name="answer" value="' + o + '"' + (session.answers[id] === o ? ' checked' : '') + '><span class="pzc-key" aria-hidden="true">' + (i + 1) + '</span><span>' + esc(q.a[o]) + '</span></label>'; }).join('') +
        '</fieldset><div class="pzc-quiz-foot"><p class="pzc-missing" aria-live="polite"></p>' +
        '<button type="button" class="pzc-link-button" data-prev' + (session.idx === 0 ? ' disabled' : '') + '>Question précédente</button> ' +
        (session.idx + 1 < n ? '<button type="submit" class="pzc-button">Question suivante</button>' : '<button type="button" class="pzc-button" data-finish>Terminer l’examen</button>') +
        ' <span class="pzc-hint">' + answeredCount + ' sur ' + n + ' répondues</span></div></form>';
      window.scrollTo(0, 0);
      var form = root.querySelector('form');
      form.addEventListener('change', function () { var p = form.querySelector('input:checked'); session.answers[id] = +p.value; persist(); var b = root.querySelector('[data-goto="' + session.idx + '"]'); b.classList.add('is-answered'); });
      form.addEventListener('submit', function (e) { e.preventDefault(); go(session.idx + 1); });
      root.querySelector('[data-prev]').addEventListener('click', function () { go(session.idx - 1); });
      root.querySelectorAll('[data-goto]').forEach(function (b) { b.addEventListener('click', function () { go(+b.getAttribute('data-goto')); }); });
      var fin = root.querySelector('[data-finish]'); if (fin) fin.addEventListener('click', submit);
      setKeys(function (e) {
        if (e.altKey || e.ctrlKey || e.metaKey || e.target.tagName === 'BUTTON' && e.key === 'Enter') return;
        var k = parseInt(e.key, 10), inputs = form.querySelectorAll('input');
        if (k >= 1 && k <= inputs.length) { inputs[k - 1].checked = true; inputs[k - 1].focus(); form.dispatchEvent(new Event('change')); e.preventDefault(); }
        else if (e.key === 'Enter') { e.preventDefault(); if (fin) submit(); else go(session.idx + 1); }
      });
    }
    function go(i) { if (i < 0 || i >= session.questions.length) return; session.idx = i; persist(); run(); var l = root.querySelector('legend'); l.setAttribute('tabindex', '-1'); l.focus({ preventScroll: true }); }
    function submit() {
      var missing = session.questions.filter(function (x) { return session.answers[x] === undefined; });
      if (missing.length) { go(session.questions.indexOf(missing[0])); root.querySelector('.pzc-missing').textContent = 'Il reste ' + plural(missing.length, 'question', 'questions') + ' sans réponse.'; return; }
      setKeys(null);
      var btn = root.querySelector('[data-finish]'); btn.disabled = true; btn.textContent = 'Correction…';
      api('grade', { draw: session.draw, answers: session.answers }).then(function (r) {
        sessionStorage.removeItem(SK);
        var st = load(); var prev = st.exams[t.id] || {};
        st.exams[t.id] = { last: r.score, best: Math.max(r.score, prev.best || 0), date: today() }; save(st);
        examResult(t, r);
      }, function (e) {
        btn.disabled = false; btn.textContent = 'Terminer l’examen';
        if (e.code === 'expired' || e.code === 'draw') sessionStorage.removeItem(SK);
        root.querySelector('.pzc-missing').textContent = apiError(e);
      });
    }
  }

  function examResult(t, r) {
    var html = head(esc(t.title), r.passed ? 'Félicitations, vous avez réussi l’examen' : 'Pas encore cette fois', '<p class="pzc-score-big">' + r.score + '<span> sur ' + r.total + '</span></p>' +
      '<p class="pzc-lead">' + (r.passed ? 'Indiquez votre nom tel qu’il doit figurer sur le certificat.' : 'Il faut ' + r.threshold + ' bonnes réponses. Refaites le quiz des modules où vous avez perdu des points, puis repassez l’examen : le tirage sera différent.') + '</p>') +
      '<section class="pzc-breakdown" aria-label="Résultat par module"><h2>Résultat par module</h2><ul>' + t.modules.map(function (m) {
        var b = r.byModule[m.id] || { ok: 0, n: 0 };
        return '<li class="' + (b.ok === b.n ? 'is-ok' : '') + '"><a href="#module-' + m.id + '">Module ' + m.n + ' : ' + esc(m.title) + '</a>' + (b.ok < b.n && !r.passed ? '<a class="pzc-breakdown-action" href="#quiz-' + m.id + '">Refaire le quiz</a>' : '') + '<span>' + b.ok + ' sur ' + b.n + '</span></li>';
      }).join('') + '</ul></section>';
    if (r.passed) {
      html += '<form class="pzc-name-form" novalidate><div class="pzc-field"><label for="pzc-first">Prénom</label><input id="pzc-first" name="first" autocomplete="given-name" required maxlength="40"></div>' +
        '<div class="pzc-field"><label for="pzc-last">Nom</label><input id="pzc-last" name="last" autocomplete="family-name" required maxlength="40"></div>' +
        '<p class="pzc-hint">Votre nom est signé par le serveur et inscrit dans le lien de vérification du certificat. Il n’est pas enregistré sur le serveur.</p>' +
        '<p class="pzc-missing" aria-live="polite"></p><button type="submit" class="pzc-button">Obtenir mon certificat</button></form>';
    } else {
      html += '<p class="pzc-actions"><a class="pzc-button" href="#examen-' + t.id + '" data-again>Repasser l’examen</a> <a class="pzc-button pzc-button-secondary" href="#blanc-' + t.id + '">Passer un examen blanc</a> <a class="pzc-link-button" href="#' + t.id + '">Retour au parcours</a></p>';
    }
    root.innerHTML = html;
    focusTop();
    var again = root.querySelector('[data-again]'); if (again) again.addEventListener('click', function (e) { e.preventDefault(); exam(t); });
    var form = root.querySelector('.pzc-name-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var first = form.first.value.replace(/\s+/g, ' ').trim(), last = form.last.value.replace(/\s+/g, ' ').trim(), msg = form.querySelector('.pzc-missing'), btn = form.querySelector('button');
      if (!first || !last) { msg.textContent = 'Indiquez votre prénom et votre nom.'; return; }
      btn.disabled = true; btn.textContent = 'Signature du certificat…';
      api('issue', { pass: r.pass, name: first + ' ' + last }).then(function (res) {
        var st = load(); st.certs[t.id] = Object.assign({ code: res.code }, res.cert); if (t.id === 'utilisateur') delete st.legacyCert; save(st);
        location.hash = 'certificat-' + t.id;
      }, function (err) { btn.disabled = false; btn.textContent = 'Obtenir mon certificat'; msg.textContent = apiError(err); });
    });
  }

  // ---------- Certificat ----------
  function certificateHtml(c) {
    var t = trackOf(c.t);
    return '<div class="pzc-cert' + (c.specimen ? ' is-specimen' : '') + '"' + (c.specimen ? ' aria-label="Exemple de certificat"' : ' id="pzc-cert"') + '><div class="pzc-cert-frame">' +
      '<div class="pzc-cert-top"><img src="/hc/theme/logo.png" alt="Planzone"><span>Centre d’aide Planzone</span></div>' +
      '<p class="pzc-cert-label">Certificat de réussite</p><p class="pzc-cert-intro">Ce certificat atteste que</p>' +
      '<p class="pzc-cert-name' + (c.n.length > 22 ? ' is-long' : '') + '">' + esc(c.n) + '</p>' +
      '<p class="pzc-cert-text">a suivi le parcours ' + esc(t.name) + ' (' + t.modules.length + ' modules) et réussi l’examen final avec ' + c.s + ' bonnes réponses sur ' + c.m + '.</p>' +
      '<p class="pzc-cert-title">' + esc(t.title) + '</p>' +
      '<dl class="pzc-cert-meta"><div><dt>Délivré le</dt><dd>' + longDate(c.d) + '</dd></div><div><dt>Valable jusqu’au</dt><dd>' + longDate(c.x) + '</dd></div><div><dt>Numéro</dt><dd>' + certNumber(c) + '</dd></div><div><dt>Éditeur</dt><dd>Augeo Software</dd></div></dl>' +
      '<p class="pzc-cert-verify">' + (c.specimen ? 'Exemple, sans valeur. Un vrai certificat porte ici son lien de vérification.' : 'Vérifier ce certificat : ' + esc(verifyUrl(c))) + '</p></div></div>';
  }

  function certificate(t) {
    setKeys(null);
    var s = load(), c = s.certs[t.id];
    if (!c) { overview(t.id); return; }
    var d = c.d.split('-'), x = c.x.split('-');
    var linkedin = 'https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=' + encodeURIComponent(t.title) + '&organizationName=' + encodeURIComponent('Planzone') +
      '&issueYear=' + d[0] + '&issueMonth=' + (+d[1]) + '&expirationYear=' + x[0] + '&expirationMonth=' + (+x[1]) + '&certUrl=' + encodeURIComponent(verifyUrl(c)) + '&certId=' + encodeURIComponent(certNumber(c));
    root.innerHTML = '<div class="pzc-no-print">' + head('<a href="#' + t.id + '">' + esc(t.title) + '</a>', 'Votre certificat',
      '<p class="pzc-lead">Téléchargez-le en PDF, ajoutez-le à votre profil LinkedIn ou partagez son lien : toute personne qui l’ouvre peut vérifier qu’il a bien été délivré par Planzone.</p>') + '</div>' +
      certificateHtml(c) +
      '<p class="pzc-actions pzc-no-print"><button type="button" class="pzc-button" data-print>Télécharger en PDF</button> ' +
      '<a class="pzc-button pzc-button-secondary" href="' + linkedin + '" target="_blank" rel="noopener">Ajouter à mon profil LinkedIn</a> ' +
      '<button type="button" class="pzc-button pzc-button-secondary" data-copy>Copier le lien de vérification</button> <span class="pzc-copied" aria-live="polite"></span></p>' +
      '<p class="pzc-hint pzc-no-print">Pour le PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d’impression, en orientation paysage.</p>' +
      '<p class="pzc-actions pzc-no-print"><a class="pzc-link-button" href="#' + t.id + '">Retour au parcours</a>' + D.tracks.filter(function (o) { return o.id !== t.id && !s.certs[o.id]; }).map(function (o) { return ' <a class="pzc-link-button" href="#' + o.id + '">Découvrir la certification ' + esc(o.name) + '</a>'; }).join('') + '</p>';
    focusTop();
    root.querySelector('[data-print]').addEventListener('click', function () { window.print(); });
    root.querySelector('[data-copy]').addEventListener('click', function () {
      var out = root.querySelector('.pzc-copied'), url = verifyUrl(c);
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { out.textContent = 'Lien copié.'; }, function () { out.textContent = url; });
    });
  }

  function verify(code) {
    setKeys(null);
    root.innerHTML = head('Vérification', 'Certificat Planzone', '<p class="pzc-lead" role="status">Vérification du certificat…</p>');
    var cta = '<p class="pzc-actions"><a class="pzc-button" href="' + PAGE + '">Découvrir les certifications Planzone</a></p>';
    api('verify&code=' + encodeURIComponent(code)).then(function (r) {
      if (!r.valid) {
        root.innerHTML = head('Vérification', 'Certificat introuvable', '<p class="pzc-lead">Ce lien ne correspond à aucun certificat délivré par Planzone. Vérifiez qu’il a été copié en entier.</p>') + cta;
      } else {
        var c = Object.assign({ code: code }, r.cert);
        root.innerHTML = head('Vérification', 'Certificat Planzone',
          r.expired ? '<p class="pzc-notice" role="status">Ce certificat a bien été délivré à ' + esc(c.n) + ' le ' + longDate(c.d) + ', mais il a expiré le ' + longDate(c.x) + '.</p>'
                    : '<p class="pzc-verified" role="status">Certificat authentique, délivré par Planzone à ' + esc(c.n) + ' le ' + longDate(c.d) + ' et valable jusqu’au ' + longDate(c.x) + '.</p>') + certificateHtml(c) + cta;
      }
      focusTop();
    }, function () {
      root.innerHTML = head('Vérification', 'Vérification indisponible', '<p class="pzc-lead">Le service de vérification ne répond pas. Réessayez dans quelques instants.</p>') + cta;
      focusTop();
    });
  }

  // ---------- Navigation ----------
  function route() {
    root.classList.remove('is-returning');
    var v = new URLSearchParams(location.search).get('verifier');
    if (v) { verify(v); return; }
    var h = location.hash.replace(/^#/, ''), m, f;
    // Adresses de la première version (un seul parcours, modules numérotés)
    if ((m = h.match(/^(module|quiz)-(\d)$/))) { location.replace('#' + m[1] + '-u' + m[2]); return; }
    if (h === 'examen' || h === 'certificat' || h === 'examen-final') { location.replace('#' + (h === 'examen-final' ? 'utilisateur' : h + '-utilisateur')); return; }
    if ((m = h.match(/^reprendre=([\w-]+)$/))) resume(m[1]);
    else if ((m = h.match(/^quiz-([a-z]\d+)$/)) && (f = findModule(m[1]))) quiz(f);
    else if ((m = h.match(/^blanc-(\w+)$/)) && TRACKS[m[1]]) mockExam(TRACKS[m[1]]);
    else if ((m = h.match(/^examen-(\w+)$/)) && TRACKS[m[1]]) exam(TRACKS[m[1]]);
    else if ((m = h.match(/^certificat-(\w+)$/)) && TRACKS[m[1]]) certificate(TRACKS[m[1]]);
    else if ((m = h.match(/^module-([a-z]\d+)$/)) && (f = findModule(m[1]))) overview(f.track.id, 'module-' + f.module.id);
    else if ((m = h.match(/^(?:entrainement|examen-final)-(\w+)$/)) && TRACKS[m[1]]) overview(m[1], h);
    else if (h === 'le-certificat' || h === 'questions') overview(load().track, h);
    else if (TRACKS[h]) overview(h);
    else overview(load().track);
  }
  window.addEventListener('hashchange', route);
  route();
})();
