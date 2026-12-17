// Parcours certifiant Planzone : progression, quiz des modules, examen final et certificat.
// La progression reste dans le navigateur (localStorage). Le lien de vérification encode le certificat
// avec une somme de contrôle : il détecte une faute de frappe, pas une falsification volontaire.
(function () {
  'use strict';
  var root = document.querySelector('[data-certification]');
  var dataEl = document.getElementById('pzc-data');
  if (!root || !dataEl) return;
  var D = JSON.parse(dataEl.textContent);
  var KEY = 'pzCertification';
  var PAGE = '/hc/fr/certification';

  // ---------- État ----------
  function load() {
    var s;
    try { s = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { s = {}; }
    s.read = s.read || []; s.modules = s.modules || {}; s.exam = s.exam || null; s.cert = s.cert || null;
    return s;
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }
  function moduleDone(s, m) { return !!(s.modules[m.id] && s.modules[m.id].passed); }
  function readCount(s, m) { return m.articles.filter(function (a) { return s.read.indexOf(a.id) >= 0; }).length; }
  function doneCount(s) { return D.modules.filter(function (m) { return moduleDone(s, m); }).length; }

  // ---------- Outils ----------
  function esc(v) { return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function shuffle(list) { var a = list.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function longDate(iso) { var p = iso.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }); }
  function duration(min) { var h = Math.floor(min / 60), r = Math.round((min % 60) / 5) * 5; return (h ? h + '&nbsp;h' : '') + (r ? (h ? '&nbsp;' : '') + ('0' + r).slice(h ? -2 : -String(r).length) + (h ? '' : '&nbsp;min') : ''); }
  function plural(n, one, many) { return n + ' ' + (n > 1 ? many : one); }
  function moduleById(id) { for (var i = 0; i < D.modules.length; i++) if (D.modules[i].id === id) return D.modules[i]; return null; }
  function focusTop() { var h = root.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } window.scrollTo(0, 0); }

  // Code de certificat : charge utile en base64url + somme FNV-1a.
  function b64(str) { return btoa(unescape(encodeURIComponent(str))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function unb64(str) { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; return decodeURIComponent(escape(atob(str))); }
  function fnv(str) { var h = 0x811c9dc5; for (var i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = (h + ((h << 1) + (h << 4) + (h << 7) + (h << 8) + (h << 24))) >>> 0; } return ('0000000' + h.toString(16)).slice(-8); }
  function makeCode(c) { var body = b64(JSON.stringify({ n: c.name, d: c.date, s: c.score, t: c.total })); return body + '.' + fnv('pzc1|' + body); }
  function readCode(code) {
    var parts = String(code || '').split('.');
    if (parts.length !== 2 || fnv('pzc1|' + parts[0]) !== parts[1]) return null;
    try { var p = JSON.parse(unb64(parts[0])); if (!p.n || !/^\d{4}-\d{2}-\d{2}$/.test(p.d)) return null; return { name: p.n, date: p.d, score: p.s, total: p.t, code: code }; } catch (e) { return null; }
  }
  function certNumber(c) { return 'PZC-' + c.date.replace(/-/g, '') + '-' + c.code.split('.')[1].slice(0, 6).toUpperCase(); }
  function verifyUrl(c) { return D.site + PAGE + '?verifier=' + c.code; }

  // ---------- Vues ----------
  function overview(focusModule) {
    var s = load(); var done = doneCount(s); var total = D.modules.length; var examOpen = done === total;
    var html = '<header class="pzc-head">' +
      '<p class="pzc-kicker">Parcours certifiant</p>' +
      '<h1>Devenez utilisateur certifié Planzone</h1>' +
      '<p class="pzc-lead">Suivez les tutoriels de chaque module, validez-le par un quiz, puis passez l’examen final. Avec ' + D.examThreshold + ' bonnes réponses sur ' + D.totals.exam + ', vous obtenez la ' + esc(D.title) + '.</p>' +
      '<ul class="pzc-facts"><li><strong>' + total + '</strong> modules</li><li><strong>' + D.totals.tutos + '</strong> tutoriels</li><li><strong>' + D.totals.quiz + '</strong> questions de quiz</li><li><strong>' + D.totals.exam + '</strong> questions d’examen</li><li>environ <strong>' + duration(D.totals.minutes) + '</strong></li></ul>' +
      '</header>';

    html += '<section class="pzc-progress" aria-label="Votre progression">' +
      '<div class="pzc-progress-text"><strong>' + (s.cert ? 'Certification obtenue' : plural(done, 'module validé', 'modules validés') + ' sur ' + total) + '</strong>' +
      (s.cert ? '<a href="#certificat">Voir mon certificat</a>' : '<span>Votre progression est enregistrée dans ce navigateur.</span>') + '</div>' +
      '<div class="pzc-bar" role="progressbar" aria-valuemin="0" aria-valuemax="' + (total + 1) + '" aria-valuenow="' + (done + (s.cert ? 1 : 0)) + '"><span style="width:' + Math.round((done + (s.cert ? 1 : 0)) / (total + 1) * 100) + '%"></span></div>' +
      '</section>';

    html += '<ol class="pzc-modules">';
    D.modules.forEach(function (m) {
      var r = readCount(s, m); var st = s.modules[m.id]; var ok = moduleDone(s, m);
      html += '<li class="pzc-module' + (ok ? ' is-done' : '') + '" id="module-' + m.id + '">' +
        '<div class="pzc-module-num" aria-hidden="true">' + ('0' + m.id).slice(-2) + '</div>' +
        '<div class="pzc-module-body">' +
        '<h2>' + esc(m.title) + '</h2>' +
        '<p class="pzc-module-summary">' + esc(m.summary) + '</p>' +
        '<p class="pzc-module-meta">' + plural(m.articles.length, 'tutoriel', 'tutoriels') + ' · ' + plural(m.quiz.length, 'question', 'questions') + ' · environ ' + m.minutes + '&nbsp;min · ' + r + ' sur ' + m.articles.length + ' lus</p>' +
        '<ul class="pzc-tutos">' + m.articles.map(function (a) {
          var seen = s.read.indexOf(a.id) >= 0;
          return '<li class="' + (seen ? 'is-read' : '') + '"><span class="pzc-check" aria-hidden="true">' + (seen ? '✓' : '') + '</span><a href="' + a.u + '">' + esc(a.t) + '</a>' + (seen ? '<span class="visibility-hidden"> (lu)</span>' : '') + '</li>';
        }).join('') + '</ul>' +
        '<div class="pzc-module-foot">' +
        (ok ? '<p class="pzc-status is-ok">Module validé · ' + st.best + ' sur ' + m.quiz.length + '</p><a class="pzc-link-button" href="#quiz-' + m.id + '">Repasser le quiz</a>'
            : (st ? '<p class="pzc-status">Dernier essai : ' + st.last + ' sur ' + m.quiz.length + '. Il faut ' + D.moduleThreshold + ' bonnes réponses.</p>' : (r < m.articles.length ? '<p class="pzc-status">Lisez les tutoriels, puis validez le module.</p>' : '<p class="pzc-status">Tutoriels lus : vous pouvez valider le module.</p>')) +
              '<a class="pzc-button" href="#quiz-' + m.id + '">Passer le quiz du module</a>') +
        '</div></div></li>';
    });
    html += '</ol>';

    html += '<section class="pzc-final' + (examOpen ? '' : ' is-locked') + '" id="examen-final">' +
      '<div class="pzc-module-num" aria-hidden="true">' + (s.cert ? '✓' : '★') + '</div><div class="pzc-module-body">' +
      '<h2>Examen final</h2>' +
      '<p class="pzc-module-summary">' + D.totals.exam + ' questions tirées au sort parmi les ' + total + ' modules. Il faut ' + D.examThreshold + ' bonnes réponses pour obtenir la certification. Les réponses ne sont pas corrigées une à une : relisez les modules signalés si besoin.</p>' +
      (s.cert ? '<div class="pzc-module-foot"><p class="pzc-status is-ok">Réussi le ' + longDate(s.cert.date) + ' · ' + s.cert.score + ' sur ' + s.cert.total + '</p><a class="pzc-button" href="#certificat">Voir mon certificat</a></div>'
        : examOpen ? '<div class="pzc-module-foot">' + (s.exam ? '<p class="pzc-status">Dernier essai : ' + s.exam.last + ' sur ' + D.totals.exam + '.</p>' : '') + '<a class="pzc-button" href="#examen">Passer l’examen final</a></div>'
        : '<div class="pzc-module-foot"><p class="pzc-status">Disponible quand les ' + total + ' modules sont validés (encore ' + (total - done) + ').</p></div>') +
      '</div></section>';

    html += '<p class="pzc-reset"><button type="button" data-reset>Effacer ma progression</button></p>';
    root.innerHTML = html;
    root.querySelector('[data-reset]').addEventListener('click', function () {
      if (confirm('Effacer votre progression et votre certificat enregistrés dans ce navigateur ?')) { localStorage.removeItem(KEY); location.hash = ''; overview(); }
    });
    if (focusModule) { var el = document.getElementById('module-' + focusModule); if (el) el.scrollIntoView(); } else window.scrollTo(0, 0);
  }

  // Formulaire de questions commun aux quiz et à l'examen.
  function questionsForm(questions, submitLabel) {
    return '<form class="pzc-quiz" novalidate>' + questions.map(function (q, i) {
      return '<fieldset class="pzc-q" data-q="' + i + '"><legend><span class="pzc-q-num">Question ' + (i + 1) + ' sur ' + questions.length + '</span>' + esc(q.q) + '</legend>' +
        q.order.map(function (o) {
          return '<label class="pzc-option"><input type="radio" name="q' + i + '" value="' + o + '"><span>' + esc(q.a[o]) + '</span></label>';
        }).join('') + '<div class="pzc-feedback" aria-live="polite"></div></fieldset>';
    }).join('') +
      '<div class="pzc-quiz-foot"><p class="pzc-missing" aria-live="polite"></p><button type="submit" class="pzc-button">' + submitLabel + '</button> <a href="' + PAGE + '" class="pzc-link-button" data-back>Retour au parcours</a></div></form>';
  }
  function prepare(list) { return list.map(function (q) { return Object.assign({}, q, { order: shuffle(q.a.map(function (_, i) { return i; })) }); }); }
  function answers(form, questions) {
    var missing = 0;
    var picked = questions.map(function (q, i) { var r = form.querySelector('input[name="q' + i + '"]:checked'); if (!r) missing++; return r ? +r.value : -1; });
    return { picked: picked, missing: missing };
  }

  function quiz(m) {
    var qs = prepare(m.quiz);
    root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker"><a href="' + PAGE + '#module-' + m.id + '">Module ' + m.id + '</a></p><h1>Quiz : ' + esc(m.title) + '</h1>' +
      '<p class="pzc-lead">' + plural(qs.length, 'question', 'questions') + '. Validez le module avec au moins ' + D.moduleThreshold + ' bonnes réponses. Chaque réponse est expliquée après correction.</p></header>' +
      questionsForm(qs, 'Corriger mes réponses');
    focusTop();
    var form = root.querySelector('form');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var r = answers(form, qs);
      if (r.missing) { form.querySelector('.pzc-missing').textContent = 'Répondez à toutes les questions (' + plural(r.missing, 'question restante', 'questions restantes') + ').'; return; }
      var score = 0;
      qs.forEach(function (q, i) {
        var good = r.picked[i] === q.ok; if (good) score++;
        var fs = form.querySelector('[data-q="' + i + '"]');
        fs.classList.add(good ? 'is-right' : 'is-wrong');
        fs.querySelectorAll('input').forEach(function (inp) { inp.disabled = true; var lab = inp.parentNode; if (+inp.value === q.ok) lab.classList.add('is-answer'); else if (inp.checked) lab.classList.add('is-picked'); });
        fs.querySelector('.pzc-feedback').innerHTML = '<strong>' + (good ? 'Bonne réponse.' : 'Ce n’est pas la bonne réponse.') + '</strong> ' + esc(q.why) + ' <a href="' + q.ref.u + '">Revoir « ' + esc(q.ref.t) + ' »</a>';
      });
      var s = load(); var prev = s.modules[m.id] || {}; var passed = score >= D.moduleThreshold;
      s.modules[m.id] = { last: score, best: Math.max(score, prev.best || 0), passed: passed || !!prev.passed, date: today() };
      save(s);
      var next = null; for (var k = 0; k < D.modules.length; k++) if (!moduleDone(s, D.modules[k])) { next = D.modules[k]; break; }
      var foot = form.querySelector('.pzc-quiz-foot');
      foot.innerHTML = '<div class="pzc-result ' + (passed ? 'is-ok' : 'is-ko') + '" role="status"><p class="pzc-score">' + score + ' sur ' + qs.length + '</p><p>' +
        (passed ? 'Module validé. ' + (next ? 'Prochaine étape : module ' + next.id + ', ' + esc(next.title) + '.' : 'Tous les modules sont validés : l’examen final est ouvert.')
                : 'Il faut ' + D.moduleThreshold + ' bonnes réponses pour valider le module. Relisez les tutoriels indiqués, puis réessayez.') + '</p></div>' +
        (passed ? (next ? '<a class="pzc-button" href="' + PAGE + '#module-' + next.id + '">Continuer le parcours</a>' : '<a class="pzc-button" href="#examen">Passer l’examen final</a>') + ' <a class="pzc-link-button" href="' + PAGE + '">Retour au parcours</a>'
                : '<button type="button" class="pzc-button" data-retry>Recommencer le quiz</button> <a class="pzc-link-button" href="' + PAGE + '#module-' + m.id + '">Revoir les tutoriels</a>');
      var retry = foot.querySelector('[data-retry]'); if (retry) retry.addEventListener('click', function () { quiz(m); });
      foot.querySelector('.pzc-result').scrollIntoView({ block: 'center' });
    });
  }

  function exam() {
    var s = load();
    if (doneCount(s) < D.modules.length) { overview(); return; }
    var qs = prepare(shuffle([].concat.apply([], D.modules.map(function (m) {
      return shuffle(m.exam).slice(0, D.examPerModule).map(function (q) { return Object.assign({ module: m.id }, q); });
    }))));
    root.innerHTML = '<header class="pzc-head"><p class="pzc-kicker"><a href="' + PAGE + '#examen-final">Examen final</a></p><h1>Examen final</h1>' +
      '<p class="pzc-lead">' + qs.length + ' questions, ' + D.examPerModule + ' par module. Obtenez au moins ' + D.examThreshold + ' bonnes réponses pour recevoir votre certificat.</p></header>' +
      questionsForm(qs, 'Terminer l’examen');
    focusTop();
    var form = root.querySelector('form');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var r = answers(form, qs);
      if (r.missing) { form.querySelector('.pzc-missing').textContent = 'Répondez à toutes les questions (' + plural(r.missing, 'question restante', 'questions restantes') + ').'; return; }
      var score = 0, byModule = {};
      qs.forEach(function (q, i) { var good = r.picked[i] === q.ok; if (good) score++; byModule[q.module] = byModule[q.module] || { ok: 0, n: 0 }; byModule[q.module].n++; if (good) byModule[q.module].ok++; });
      var st = load(); var passed = score >= D.examThreshold;
      st.exam = { last: score, best: Math.max(score, (st.exam && st.exam.best) || 0), passed: passed || !!(st.exam && st.exam.passed), date: today() };
      save(st);
      examResult(score, qs.length, byModule, passed);
    });
  }

  function examResult(score, total, byModule, passed) {
    var rows = D.modules.map(function (m) { var b = byModule[m.id]; return '<li class="' + (b.ok === b.n ? 'is-ok' : '') + '"><a href="' + PAGE + '#module-' + m.id + '">Module ' + m.id + ' : ' + esc(m.title) + '</a><span>' + b.ok + ' sur ' + b.n + '</span></li>'; }).join('');
    var html = '<header class="pzc-head"><p class="pzc-kicker">Examen final</p><h1>' + (passed ? 'Félicitations, vous avez réussi l’examen' : 'Pas encore cette fois') + '</h1>' +
      '<p class="pzc-score-big">' + score + '<span> sur ' + total + '</span></p>' +
      '<p class="pzc-lead">' + (passed ? 'Indiquez votre nom tel qu’il doit figurer sur le certificat.' : 'Il faut ' + D.examThreshold + ' bonnes réponses. Relisez les modules où vous avez perdu des points, puis repassez l’examen : les questions seront différentes.') + '</p></header>' +
      '<section class="pzc-breakdown" aria-label="Résultat par module"><h2>Résultat par module</h2><ul>' + rows + '</ul></section>';
    if (passed) {
      html += '<form class="pzc-name-form"><div class="pzc-field"><label for="pzc-first">Prénom</label><input id="pzc-first" name="first" autocomplete="given-name" required maxlength="60"></div>' +
        '<div class="pzc-field"><label for="pzc-last">Nom</label><input id="pzc-last" name="last" autocomplete="family-name" required maxlength="60"></div>' +
        '<p class="pzc-hint">Votre nom reste dans ce navigateur et dans le lien de vérification du certificat. Il n’est envoyé à aucun serveur.</p>' +
        '<p class="pzc-missing" aria-live="polite"></p><button type="submit" class="pzc-button">Obtenir mon certificat</button></form>';
    } else {
      html += '<p class="pzc-actions"><a class="pzc-button" href="#examen" data-again>Repasser l’examen</a> <a class="pzc-link-button" href="' + PAGE + '">Retour au parcours</a></p>';
    }
    root.innerHTML = html;
    focusTop();
    var again = root.querySelector('[data-again]'); if (again) again.addEventListener('click', function (e) { e.preventDefault(); exam(); });
    var form = root.querySelector('.pzc-name-form');
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      var first = form.first.value.replace(/\s+/g, ' ').trim(), last = form.last.value.replace(/\s+/g, ' ').trim();
      if (!first || !last) { form.querySelector('.pzc-missing').textContent = 'Indiquez votre prénom et votre nom.'; return; }
      var c = { name: first + ' ' + last, date: today(), score: score, total: total };
      c.code = makeCode(c);
      var s = load(); s.cert = c; save(s);
      location.hash = 'certificat';
    });
  }

  function certificateHtml(c) {
    return '<div class="pzc-cert" id="pzc-cert">' +
      '<div class="pzc-cert-frame">' +
      '<div class="pzc-cert-top"><img src="/hc/theme/logo.png" alt="Planzone"><span>Centre d’aide Planzone</span></div>' +
      '<p class="pzc-cert-label">Certificat de réussite</p>' +
      '<p class="pzc-cert-intro">Ce certificat atteste que</p>' +
      '<p class="pzc-cert-name">' + esc(c.name) + '</p>' +
      '<p class="pzc-cert-text">a suivi le parcours certifiant Planzone (' + D.modules.length + ' modules, ' + D.totals.tutos + ' tutoriels) et réussi l’examen final avec ' + c.score + ' bonnes réponses sur ' + c.total + '.</p>' +
      '<p class="pzc-cert-title">' + esc(D.title) + '</p>' +
      '<dl class="pzc-cert-meta"><div><dt>Délivré le</dt><dd>' + longDate(c.date) + '</dd></div><div><dt>Numéro</dt><dd>' + certNumber(c) + '</dd></div><div><dt>Éditeur</dt><dd>Augeo Software</dd></div></dl>' +
      '<p class="pzc-cert-verify">Vérifier ce certificat : ' + esc(verifyUrl(c)) + '</p>' +
      '</div></div>';
  }

  function certificate() {
    var s = load(); var c = s.cert;
    if (!c) { overview(); return; }
    var d = c.date.split('-');
    var linkedin = 'https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME' +
      '&name=' + encodeURIComponent(D.title) + '&organizationName=' + encodeURIComponent('Planzone') +
      '&issueYear=' + d[0] + '&issueMonth=' + (+d[1]) + '&certUrl=' + encodeURIComponent(verifyUrl(c)) + '&certId=' + encodeURIComponent(certNumber(c));
    root.innerHTML = '<header class="pzc-head pzc-no-print"><p class="pzc-kicker"><a href="' + PAGE + '">Parcours certifiant</a></p><h1>Votre certificat</h1>' +
      '<p class="pzc-lead">Téléchargez-le en PDF, ajoutez-le à votre profil LinkedIn ou partagez son lien de vérification.</p></header>' +
      certificateHtml(c) +
      '<p class="pzc-actions pzc-no-print"><button type="button" class="pzc-button" data-print>Télécharger en PDF</button> ' +
      '<a class="pzc-button pzc-button-secondary" href="' + linkedin + '" target="_blank" rel="noopener">Ajouter à mon profil LinkedIn</a> ' +
      '<button type="button" class="pzc-button pzc-button-secondary" data-copy>Copier le lien de vérification</button> ' +
      '<span class="pzc-copied" aria-live="polite"></span></p>' +
      '<p class="pzc-hint pzc-no-print">Pour le PDF, choisissez « Enregistrer au format PDF » dans la fenêtre d’impression, en orientation paysage.</p>' +
      '<p class="pzc-actions pzc-no-print"><a class="pzc-link-button" href="' + PAGE + '">Retour au parcours</a></p>';
    focusTop();
    root.querySelector('[data-print]').addEventListener('click', function () { window.print(); });
    root.querySelector('[data-copy]').addEventListener('click', function () {
      var out = root.querySelector('.pzc-copied'); var url = verifyUrl(c);
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function () { out.textContent = 'Lien copié.'; }, function () { out.textContent = url; });
    });
  }

  function verify(code) {
    var c = readCode(code);
    root.innerHTML = c
      ? '<header class="pzc-head"><p class="pzc-kicker">Vérification</p><h1>Certificat Planzone</h1><p class="pzc-verified" role="status">Ce lien correspond à un certificat délivré par le centre d’aide Planzone à ' + esc(c.name) + ', le ' + longDate(c.date) + '.</p></header>' + certificateHtml(c) +
        '<p class="pzc-actions"><a class="pzc-button" href="' + PAGE + '">Découvrir le parcours certifiant</a></p>'
      : '<header class="pzc-head"><p class="pzc-kicker">Vérification</p><h1>Lien de vérification invalide</h1><p class="pzc-lead">Ce lien ne correspond à aucun certificat. Vérifiez qu’il a été copié en entier.</p></header>' +
        '<p class="pzc-actions"><a class="pzc-button" href="' + PAGE + '">Découvrir le parcours certifiant</a></p>';
    focusTop();
  }

  // ---------- Navigation ----------
  function route() {
    var v = new URLSearchParams(location.search).get('verifier');
    if (v) { verify(v); return; }
    var h = location.hash.replace(/^#/, ''); var m;
    if ((m = h.match(/^quiz-(\d+)$/)) && moduleById(+m[1])) quiz(moduleById(+m[1]));
    else if (h === 'examen') exam();
    else if (h === 'certificat') certificate();
    else if ((m = h.match(/^module-(\d+)$/))) overview(+m[1]);
    else if (h === 'examen-final') overview('final');
    else overview();
    if (h === 'examen-final') { var f = document.getElementById('examen-final'); if (f) f.scrollIntoView(); }
  }
  window.addEventListener('hashchange', route);
  route();
})();
