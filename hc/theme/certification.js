// Certifications Planzone : parcours Utilisateur et Administrateur, quiz de module, examen final et certificat.
// La progression reste dans ce navigateur (localStorage). L'examen est tiré, corrigé et signé par
// /hc/api/certification.php : la page ne connaît pas ses bonnes réponses, et seul le serveur peut émettre
// un certificat dont le lien de vérification est valide.
(function () {
  'use strict';
  var root = document.querySelector('[data-certification]');
  var dataEl = document.getElementById('pzc-data');
  if (!root || !dataEl) return;
  var D = JSON.parse(dataEl.textContent);
  var KEY = 'pzCertification';
  var PAGE = '/hc/fr/certification';
  var TRACKS = {}; D.tracks.forEach(function (t) { TRACKS[t.id] = t; });
  var keyHandler = null;

  // ---------- État ----------
  function load() {
    var s;
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { s = {}; }
    s.read = s.read || []; s.modules = s.modules || {}; s.practice = s.practice || {}; s.certs = s.certs || {}; s.exams = s.exams || {};
    if (s.v !== 2) { // progression de la première version : modules 1 à 5, certificat non signé
      Object.keys(s.modules).forEach(function (k) { if (/^\d+$/.test(k)) { s.modules['u' + k] = s.modules[k]; delete s.modules[k]; } });
      if (s.cert) { s.legacyCert = true; delete s.cert; }
      delete s.exam; s.v = 2; save(s);
    }
    return s;
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function moduleDone(s, m) { return !!(s.modules[m.id] && s.modules[m.id].passed); }
  function readCount(s, m) { return m.articles.filter(function (a) { return s.read.indexOf(a.id) >= 0; }).length; }
  function doneCount(s, t) { return t.modules.filter(function (m) { return moduleDone(s, m); }).length; }
  function findModule(id) { for (var i = 0; i < D.tracks.length; i++) for (var j = 0; j < D.tracks[i].modules.length; j++) if (D.tracks[i].modules[j].id === id) return { track: D.tracks[i], module: D.tracks[i].modules[j] }; return null; }

  // ---------- Outils ----------
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function shuffle(list) { var a = list.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function longDate(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }
  function duration(min) { var h = Math.floor(min / 60), r = Math.round((min % 60) / 5) * 5; return (h ? h + '&nbsp;h' : '') + (r ? (h ? '&nbsp;' + ('0' + r).slice(-2) : r + '&nbsp;min') : ''); }
  function setKeys(fn) { if (keyHandler) document.removeEventListener('keydown', keyHandler); keyHandler = fn; if (fn) document.addEventListener('keydown', fn); }
  function focusTop() { var h = root.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } window.scrollTo(0, 0); }
  function trackOf(id) { return TRACKS[id] || D.tracks[0]; }
  function certNumber(c) { return 'PZC-' + (c.t === 'administrateur' ? 'A' : 'U') + c.d.replace(/-/g, '') + '-' + c.code.split('.')[1].slice(0, 6).toUpperCase(); }
  function verifyUrl(c) { return D.site + PAGE + '?verifier=' + c.code; }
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
      for (var j = 0; j < m.articles.length; j++) if (s.read.indexOf(m.articles[j].id) < 0) return { label: 'Continuer : lire « ' + m.articles[j].t + ' »', href: m.articles[j].u, module: m };
      return { label: 'Continuer : quiz du module ' + m.n, href: '#quiz-' + m.id, module: m };
    }
    return { label: 'Passer l’examen final', href: '#examen-' + t.id };
  }

  // ---------- Vue d'ensemble d'un parcours ----------
  function overview(trackId, focusId) {
    setKeys(null);
    var s = load(); var t = trackOf(trackId); s.track = t.id; save(s);
    var done = doneCount(s, t), total = t.modules.length, examOpen = done === total, cert = s.certs[t.id];
    var html = '<header class="pzc-head"><p class="pzc-kicker">Certifications Planzone</p><h1>Devenez certifié Planzone</h1>' +
      '<p class="pzc-lead">Deux certifications, chacune construite sur les tutoriels du centre d’aide : lisez-les, validez chaque module par un quiz, puis passez l’examen final pour obtenir un certificat vérifiable.</p></header>';
    html += '<nav class="pzc-tracks" aria-label="Certifications">' + D.tracks.map(function (x) {
      var st = s.certs[x.id] ? 'Certifié' : doneCount(s, x) + ' sur ' + x.modules.length + ' modules';
      return '<a href="#' + x.id + '" class="pzc-track' + (x.id === t.id ? ' is-current' : '') + '"' + (x.id === t.id ? ' aria-current="page"' : '') + '><span class="pzc-track-name">' + esc(x.name) + '</span><span class="pzc-track-audience">' + esc(x.audience) + '</span><span class="pzc-track-state' + (s.certs[x.id] ? ' is-ok' : '') + '">' + st + '</span></a>';
    }).join('') + '</nav>';

    html += '<section class="pzc-track-intro"><h2>' + esc(t.title) + '</h2><p>' + esc(t.pitch) + '</p>';
    if (t.recommended && !s.certs[t.recommended]) html += '<p class="pzc-hint">Conseillé : commencer par la <a href="#' + t.recommended + '">certification ' + esc(trackOf(t.recommended).name) + '</a>.</p>';
    html += '<ul class="pzc-facts"><li><strong>' + total + '</strong> modules</li><li><strong>' + t.totals.tutos + '</strong> tutoriels</li><li><strong>' + t.totals.quiz + '</strong> questions de quiz</li><li><strong>' + t.totals.exam + '</strong> questions d’examen</li><li>environ <strong>' + duration(t.totals.minutes) + '</strong></li></ul></section>';

    var fresh = !s.read.length && !Object.keys(s.modules).length && !Object.keys(s.certs).length;
    if (D.steps) html += '<details class="pzc-how"' + (fresh ? ' open' : '') + '><summary>Comment se déroule une certification</summary><ol class="pzc-home-steps">' + D.steps.map(function (st) {
      return '<li><figure><a href="' + st.img + '" target="_blank" rel="noopener"><img src="' + st.img + '" width="960" height="600" loading="lazy" alt="' + esc(st.alt) + '"></a></figure><p><strong>' + esc(st.verb) + '</strong> ' + esc(st.text) + '</p></li>';
    }).join('') + '</ol></details>';
    var step = nextStep(s, t);
    html += '<section class="pzc-progress" aria-label="Votre progression">' +
      '<div class="pzc-progress-text"><strong>' + (cert ? 'Certification obtenue le ' + longDate(cert.d) : plural(done, 'module validé', 'modules validés') + ' sur ' + total) + '</strong><span>Progression enregistrée dans ce navigateur.</span></div>' +
      '<div class="pzc-bar" role="progressbar" aria-label="Progression" aria-valuemin="0" aria-valuemax="' + (total + 1) + '" aria-valuenow="' + (done + (cert ? 1 : 0)) + '"><span style="width:' + Math.round((done + (cert ? 1 : 0)) / (total + 1) * 100) + '%"></span></div>' +
      '<p class="pzc-next"><a class="pzc-button" href="' + step.href + '">' + esc(step.label) + '</a></p></section>';
    if (s.legacyCert && t.id === 'utilisateur' && !cert) html += '<p class="pzc-notice">Les certificats sont désormais signés par le serveur, pour que leur lien de vérification ne puisse pas être falsifié. Votre certificat précédent n’est plus vérifiable : vos modules restent validés, repassez l’examen final pour obtenir un certificat signé.</p>';

    html += '<ol class="pzc-modules">';
    t.modules.forEach(function (m) {
      var r = readCount(s, m), st = s.modules[m.id], ok = moduleDone(s, m);
      html += '<li class="pzc-module' + (ok ? ' is-done' : '') + '" id="module-' + m.id + '">' +
        '<div class="pzc-module-num" aria-hidden="true">' + ('0' + m.n).slice(-2) + '</div><div class="pzc-module-body">' +
        '<h3>' + esc(m.title) + '</h3><p class="pzc-module-summary">' + esc(m.summary) + '</p>' +
        '<p class="pzc-module-meta">' + plural(m.articles.length, 'tutoriel', 'tutoriels') + ' · ' + plural(m.quiz.length, 'question', 'questions') + ' · environ ' + m.minutes + '&nbsp;min · ' + r + ' sur ' + m.articles.length + ' lus</p>' +
        '<ul class="pzc-tutos">' + m.articles.map(function (a) {
          var seen = s.read.indexOf(a.id) >= 0;
          return '<li class="' + (seen ? 'is-read' : '') + '"><span class="pzc-check" aria-hidden="true">' + (seen ? '✓' : '') + '</span><a href="' + a.u + '">' + esc(a.t) + '</a>' + (seen ? '<span class="visibility-hidden"> (lu)</span>' : '') + '</li>';
        }).join('') + '</ul>' +
        '<details class="pzc-more"><summary>L’essentiel à retenir</summary><ul>' + m.essentials.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></details>' +
        '<details class="pzc-more"><summary>Mise en pratique dans votre Planzone</summary><p class="pzc-hint">À faire selon vos droits, de préférence dans une zone de test. Ces cases vous servent d’aide-mémoire et ne comptent pas pour la certification.</p><ul class="pzc-practice">' +
        m.practice.map(function (p, i) { var k = m.id + '-' + i; return '<li><label><input type="checkbox" data-practice="' + k + '"' + (s.practice[k] ? ' checked' : '') + '> <span>' + esc(p) + '</span></label></li>'; }).join('') + '</ul></details>' +
        '<div class="pzc-module-foot">' +
        (ok ? '<p class="pzc-status is-ok">Module validé · meilleur score ' + st.best + ' sur ' + m.quiz.length + '</p><a class="pzc-link-button" href="#quiz-' + m.id + '">Repasser le quiz</a>'
            : (st ? '<p class="pzc-status">Dernier essai : ' + st.last + ' sur ' + m.quiz.length + '. Il faut ' + t.moduleThreshold + ' bonnes réponses.</p>' : '<p class="pzc-status">' + (r < m.articles.length ? 'Lisez les tutoriels, puis validez le module.' : 'Tutoriels lus : vous pouvez valider le module.') + '</p>') +
              '<a class="pzc-button" href="#quiz-' + m.id + '">Passer le quiz du module</a>') +
        '</div></div></li>';
    });
    html += '</ol>';

    var ex = s.exams[t.id];
    html += '<section class="pzc-final' + (examOpen ? '' : ' is-locked') + '" id="examen-final-' + t.id + '"><div class="pzc-module-num" aria-hidden="true">' + (cert ? '✓' : '★') + '</div><div class="pzc-module-body">' +
      '<h3>Examen final</h3><p class="pzc-module-summary">' + t.totals.exam + ' questions tirées au sort, ' + t.examPerModule + ' par module, parmi une banque différente des quiz. Il faut ' + t.examThreshold + ' bonnes réponses. L’examen est corrigé par le serveur, sans le détail des réponses.</p>' +
      '<div class="pzc-module-foot">' +
      (cert ? '<p class="pzc-status is-ok">Réussi le ' + longDate(cert.d) + ' · ' + cert.s + ' sur ' + cert.m + '</p><a class="pzc-button" href="#certificat-' + t.id + '">Voir mon certificat</a>'
        : examOpen ? (ex ? '<p class="pzc-status">Dernier essai : ' + ex.last + ' sur ' + t.totals.exam + '.</p>' : '<p class="pzc-status">Tous les modules sont validés.</p>') + '<a class="pzc-button" href="#examen-' + t.id + '">Passer l’examen final</a>'
        : '<p class="pzc-status">Disponible quand les ' + total + ' modules sont validés (encore ' + (total - done) + ').</p>') +
      '</div></div></section>';
    html += '<p class="pzc-reset"><button type="button" data-reset>Effacer ma progression</button></p>';
    root.innerHTML = html;

    root.querySelectorAll('[data-practice]').forEach(function (box) {
      box.addEventListener('change', function () { var st = load(); if (box.checked) st.practice[box.getAttribute('data-practice')] = true; else delete st.practice[box.getAttribute('data-practice')]; save(st); });
    });
    root.querySelector('[data-reset]').addEventListener('click', function () {
      if (confirm('Effacer votre progression et vos certificats enregistrés dans ce navigateur ? Les liens de vérification déjà partagés resteront valables.')) {
        localStorage.removeItem(KEY); Object.keys(sessionStorage).forEach(function (k) { if (k.indexOf('pzcExam-') === 0) sessionStorage.removeItem(k); }); location.hash = t.id; overview(t.id);
      }
    });
    if (focusId) { var el = document.getElementById(focusId); if (el) { el.scrollIntoView(); return; } }
    window.scrollTo(0, 0);
  }

  // ---------- Quiz d'un module : une question à la fois, corrigée aussitôt ----------
  function quiz(found) {
    var t = found.track, m = found.module;
    var qs = shuffle(m.quiz).map(function (q) { return Object.assign({}, q, { order: shuffle(q.a.map(function (_, i) { return i; })) }); });
    var idx = 0, results = [];

    function renderQuestion() {
      var q = qs[idx];
      root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker"><a href="#module-' + m.id + '">' + esc(t.name) + ' · module ' + m.n + '</a></p><h1>' + esc(m.title) + '</h1>' +
        '<div class="pzc-steps" aria-hidden="true">' + qs.map(function (_, i) { var r = results[i]; return '<span class="' + (i === idx ? 'is-current' : r === true ? 'is-right' : r === false ? 'is-wrong' : '') + '"></span>'; }).join('') + '</div></header>' +
        '<form class="pzc-quiz" novalidate><fieldset class="pzc-q"><legend><span class="pzc-q-num">Question ' + (idx + 1) + ' sur ' + qs.length + '</span>' + esc(q.q) + '</legend>' +
        q.order.map(function (o, i) { return '<label class="pzc-option"><input type="radio" name="answer" value="' + o + '"><span class="pzc-key" aria-hidden="true">' + (i + 1) + '</span><span>' + esc(q.a[o]) + '</span></label>'; }).join('') +
        '<div class="pzc-feedback" aria-live="polite"></div></fieldset>' +
        '<div class="pzc-quiz-foot"><button type="submit" class="pzc-button" disabled>Valider</button><span class="pzc-hint pzc-keys-hint">Touches 1 à ' + q.a.length + ' pour choisir, Entrée pour valider.</span></div></form>';
      if (idx === 0) focusTop(); else { var lg = root.querySelector('legend'); lg.setAttribute('tabindex', '-1'); lg.focus({ preventScroll: true }); window.scrollTo(0, 0); }
      var form = root.querySelector('form'), btn = form.querySelector('button'), answered = false;
      form.addEventListener('change', function () { if (!answered) btn.disabled = false; });
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        if (answered) { next(); return; }
        var picked = form.querySelector('input:checked'); if (!picked) return;
        answered = true;
        var good = +picked.value === q.ok; results[idx] = good;
        form.querySelector('.pzc-q').classList.add(good ? 'is-right' : 'is-wrong');
        form.querySelectorAll('input').forEach(function (inp) { inp.disabled = true; var lab = inp.parentNode; if (+inp.value === q.ok) lab.classList.add('is-answer'); else if (inp.checked) lab.classList.add('is-picked'); });
        form.querySelector('.pzc-feedback').innerHTML = '<strong>' + (good ? 'Bonne réponse.' : 'Ce n’est pas la bonne réponse.') + '</strong> ' + esc(q.why) + ' <a href="' + q.ref.u + '" target="_blank" rel="noopener">Revoir « ' + esc(q.ref.t) + ' »</a>';
        var dots = root.querySelectorAll('.pzc-steps span'); dots[idx].className = good ? 'is-right' : 'is-wrong';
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
    function next() { idx++; if (idx < qs.length) renderQuestion(); else finish(); }
    function finish() {
      setKeys(null);
      var score = results.filter(Boolean).length, passed = score >= t.moduleThreshold;
      var s = load(); var prev = s.modules[m.id] || {};
      s.modules[m.id] = { last: score, best: Math.max(score, prev.best || 0), passed: passed || !!prev.passed, date: today() };
      save(s);
      var step = nextStep(s, t);
      root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker"><a href="#module-' + m.id + '">' + esc(t.name) + ' · module ' + m.n + '</a></p><h1>' + (passed ? 'Module validé' : 'Module pas encore validé') + '</h1>' +
        '<p class="pzc-score-big">' + score + '<span> sur ' + qs.length + '</span></p>' +
        '<p class="pzc-lead">' + (passed ? 'Bravo. ' + (step.module ? 'Prochaine étape : module ' + step.module.n + ', ' + esc(step.module.title) + '.' : doneCount(s, t) === t.modules.length && !s.certs[t.id] ? 'Tous les modules sont validés : l’examen final est ouvert.' : '') : 'Il faut ' + t.moduleThreshold + ' bonnes réponses. Relisez les tutoriels indiqués ci-dessous, puis réessayez : les questions et les réponses seront mélangées.') + '</p></header>' +
        '<ol class="pzc-review">' + qs.map(function (q, i) {
          return '<li class="' + (results[i] ? 'is-right' : 'is-wrong') + '"><span class="pzc-review-mark" aria-hidden="true">' + (results[i] ? '✓' : '✗') + '</span><div><p class="pzc-review-q">' + esc(q.q) + '<span class="visibility-hidden">' + (results[i] ? ' : bonne réponse' : ' : mauvaise réponse') + '</span></p>' +
            (results[i] ? '' : '<p class="pzc-review-a">Réponse attendue : ' + esc(q.a[q.ok]) + '. <a href="' + q.ref.u + '">Revoir « ' + esc(q.ref.t) + ' »</a></p>') + '</div></li>';
        }).join('') + '</ol>' +
        '<p class="pzc-actions">' + (passed ? '<a class="pzc-button" href="' + step.href + '">' + esc(step.label) + '</a> ' : '<button type="button" class="pzc-button" data-retry>Recommencer le quiz</button> ') +
        '<a class="pzc-link-button" href="#module-' + m.id + '">Retour au parcours</a></p>';
      focusTop();
      var retry = root.querySelector('[data-retry]'); if (retry) retry.addEventListener('click', function () { quiz(found); });
    }
    renderQuestion();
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
    root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker">' + esc(t.title) + '</p><h1>Examen final</h1><p class="pzc-lead" role="status">Préparation de votre examen…</p></header>';
    focusTop();
    api('draw', { track: t.id }).then(function (d) {
      session = { draw: d.draw, questions: d.questions, orders: {}, answers: {}, idx: 0 };
      d.questions.forEach(function (id) { session.orders[id] = shuffle(bank[id].a.map(function (_, i) { return i; })); });
      persist(); run();
    }, function (e) { errorView(t, apiError(e), function () { exam(t); }); });

    function persist() { try { sessionStorage.setItem(SK, JSON.stringify(session)); } catch (e) {} }
    function run() {
      var id = session.questions[session.idx], q = bank[id], n = session.questions.length;
      var answeredCount = session.questions.filter(function (x) { return session.answers[x] !== undefined; }).length;
      root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker">' + esc(t.title) + '</p><h1>Examen final</h1>' +
        '<p class="pzc-lead">' + n + ' questions, ' + t.examThreshold + ' bonnes réponses requises. Vous pouvez revenir sur vos réponses avant de terminer.</p>' +
        '<nav class="pzc-qnav" aria-label="Questions de l’examen">' + session.questions.map(function (x, i) {
          return '<button type="button" data-goto="' + i + '" class="' + (i === session.idx ? 'is-current ' : '') + (session.answers[x] !== undefined ? 'is-answered' : '') + '" aria-label="Question ' + (i + 1) + (session.answers[x] !== undefined ? ', répondue' : ', sans réponse') + '"' + (i === session.idx ? ' aria-current="step"' : '') + '>' + (i + 1) + '</button>';
        }).join('') + '</nav></header>' +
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
      if (missing.length) { root.querySelector('.pzc-missing').textContent = 'Répondez à toutes les questions avant de terminer (' + plural(missing.length, 'question restante', 'questions restantes') + ').'; go(session.questions.indexOf(missing[0])); root.querySelector('.pzc-missing').textContent = 'Il reste ' + plural(missing.length, 'question', 'questions') + ' sans réponse.'; return; }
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
    var html = '<header class="pzc-head"><p class="pzc-kicker">' + esc(t.title) + '</p><h1>' + (r.passed ? 'Félicitations, vous avez réussi l’examen' : 'Pas encore cette fois') + '</h1>' +
      '<p class="pzc-score-big">' + r.score + '<span> sur ' + r.total + '</span></p>' +
      '<p class="pzc-lead">' + (r.passed ? 'Indiquez votre nom tel qu’il doit figurer sur le certificat.' : 'Il faut ' + r.threshold + ' bonnes réponses. Relisez les modules où vous avez perdu des points, puis repassez l’examen : les questions seront différentes.') + '</p></header>' +
      '<section class="pzc-breakdown" aria-label="Résultat par module"><h2>Résultat par module</h2><ul>' + t.modules.map(function (m) {
        var b = r.byModule[m.id] || { ok: 0, n: 0 };
        return '<li class="' + (b.ok === b.n ? 'is-ok' : '') + '"><a href="#module-' + m.id + '">Module ' + m.n + ' : ' + esc(m.title) + '</a><span>' + b.ok + ' sur ' + b.n + '</span></li>';
      }).join('') + '</ul></section>';
    if (r.passed) {
      html += '<form class="pzc-name-form" novalidate><div class="pzc-field"><label for="pzc-first">Prénom</label><input id="pzc-first" name="first" autocomplete="given-name" required maxlength="40"></div>' +
        '<div class="pzc-field"><label for="pzc-last">Nom</label><input id="pzc-last" name="last" autocomplete="family-name" required maxlength="40"></div>' +
        '<p class="pzc-hint">Votre nom est signé par le serveur et inscrit dans le lien de vérification du certificat. Il n’est pas enregistré sur le serveur.</p>' +
        '<p class="pzc-missing" aria-live="polite"></p><button type="submit" class="pzc-button">Obtenir mon certificat</button></form>';
    } else {
      html += '<p class="pzc-actions"><a class="pzc-button" href="#examen-' + t.id + '" data-again>Repasser l’examen</a> <a class="pzc-link-button" href="#' + t.id + '">Retour au parcours</a></p>';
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

  function errorView(t, message, retry) {
    root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker">' + esc(t.title) + '</p><h1>Examen indisponible</h1><p class="pzc-lead">' + esc(message) + '</p></header>' +
      '<p class="pzc-actions"><button type="button" class="pzc-button" data-retry>Réessayer</button> <a class="pzc-link-button" href="#' + t.id + '">Retour au parcours</a></p>';
    focusTop();
    root.querySelector('[data-retry]').addEventListener('click', retry);
  }

  // ---------- Certificat ----------
  function certificateHtml(c) {
    var t = trackOf(c.t);
    return '<div class="pzc-cert" id="pzc-cert"><div class="pzc-cert-frame">' +
      '<div class="pzc-cert-top"><img src="/hc/theme/logo.png" alt="Planzone"><span>Centre d’aide Planzone</span></div>' +
      '<p class="pzc-cert-label">Certificat de réussite</p><p class="pzc-cert-intro">Ce certificat atteste que</p>' +
      '<p class="pzc-cert-name' + (c.n.length > 22 ? ' is-long' : '') + '">' + esc(c.n) + '</p>' +
      '<p class="pzc-cert-text">a suivi le parcours ' + esc(t.name) + ' (' + t.modules.length + ' modules, ' + t.totals.tutos + ' tutoriels) et réussi l’examen final avec ' + c.s + ' bonnes réponses sur ' + c.m + '.</p>' +
      '<p class="pzc-cert-title">' + esc(t.title) + '</p>' +
      '<dl class="pzc-cert-meta"><div><dt>Délivré le</dt><dd>' + longDate(c.d) + '</dd></div><div><dt>Valable jusqu’au</dt><dd>' + longDate(c.x) + '</dd></div><div><dt>Numéro</dt><dd>' + certNumber(c) + '</dd></div><div><dt>Éditeur</dt><dd>Augeo Software</dd></div></dl>' +
      '<p class="pzc-cert-verify">Vérifier ce certificat : ' + esc(verifyUrl(c)) + '</p></div></div>';
  }

  function certificate(t) {
    setKeys(null);
    var s = load(), c = s.certs[t.id];
    if (!c) { overview(t.id); return; }
    var d = c.d.split('-'), x = c.x.split('-');
    var linkedin = 'https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=' + encodeURIComponent(t.title) + '&organizationName=' + encodeURIComponent('Planzone') +
      '&issueYear=' + d[0] + '&issueMonth=' + (+d[1]) + '&expirationYear=' + x[0] + '&expirationMonth=' + (+x[1]) + '&certUrl=' + encodeURIComponent(verifyUrl(c)) + '&certId=' + encodeURIComponent(certNumber(c));
    root.innerHTML = '<header class="pzc-head pzc-no-print"><p class="pzc-kicker"><a href="#' + t.id + '">' + esc(t.title) + '</a></p><h1>Votre certificat</h1>' +
      '<p class="pzc-lead">Téléchargez-le en PDF, ajoutez-le à votre profil LinkedIn ou partagez son lien : toute personne qui l’ouvre peut vérifier qu’il a bien été délivré par Planzone.</p></header>' +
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
    root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker">Vérification</p><h1>Certificat Planzone</h1><p class="pzc-lead" role="status">Vérification du certificat…</p></header>';
    var cta = '<p class="pzc-actions"><a class="pzc-button" href="' + PAGE + '">Découvrir les certifications Planzone</a></p>';
    api('verify&code=' + encodeURIComponent(code)).then(function (r) {
      if (!r.valid) {
        root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker">Vérification</p><h1>Certificat introuvable</h1><p class="pzc-lead">Ce lien ne correspond à aucun certificat délivré par Planzone. Vérifiez qu’il a été copié en entier.</p></header>' + cta;
      } else {
        var c = Object.assign({ code: code }, r.cert);
        root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker">Vérification</p><h1>Certificat Planzone</h1>' +
          (r.expired ? '<p class="pzc-notice" role="status">Ce certificat a bien été délivré à ' + esc(c.n) + ' le ' + longDate(c.d) + ', mais il a expiré le ' + longDate(c.x) + '.</p>'
                     : '<p class="pzc-verified" role="status">Certificat authentique, délivré par Planzone à ' + esc(c.n) + ' le ' + longDate(c.d) + ' et valable jusqu’au ' + longDate(c.x) + '.</p>') +
          '</header>' + certificateHtml(c) + cta;
      }
      focusTop();
    }, function () {
      root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker">Vérification</p><h1>Vérification indisponible</h1><p class="pzc-lead">Le service de vérification ne répond pas. Réessayez dans quelques instants.</p></header>' + cta;
      focusTop();
    });
  }

  // ---------- Navigation ----------
  function route() {
    var v = new URLSearchParams(location.search).get('verifier');
    if (v) { verify(v); return; }
    var h = location.hash.replace(/^#/, ''), m, f;
    // Adresses de la première version (un seul parcours, modules numérotés)
    if ((m = h.match(/^(module|quiz)-(\d)$/))) { location.replace('#' + m[1] + '-u' + m[2]); return; }
    if (h === 'examen' || h === 'certificat' || h === 'examen-final') { location.replace('#' + (h === 'examen-final' ? 'utilisateur' : h + '-utilisateur')); return; }
    if ((m = h.match(/^quiz-([a-z]\d+)$/)) && (f = findModule(m[1]))) quiz(f);
    else if ((m = h.match(/^examen-(\w+)$/)) && TRACKS[m[1]]) exam(TRACKS[m[1]]);
    else if ((m = h.match(/^certificat-(\w+)$/)) && TRACKS[m[1]]) certificate(TRACKS[m[1]]);
    else if ((m = h.match(/^module-([a-z]\d+)$/)) && (f = findModule(m[1]))) overview(f.track.id, 'module-' + f.module.id);
    else if (TRACKS[h]) overview(h);
    else overview(load().track);
  }
  window.addEventListener('hashchange', route);
  route();
})();
