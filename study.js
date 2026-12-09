/* Study tools built from the book's own data (written by build.py into data/):
   flashcards from the glossary, practice mode from the end-of-chapter questions, search across
   the chapters, and "needs work" marks on the syllabus map from quick-check results.
   Each tool mounts only where its container exists. All state is per device, in localStorage. */
(function () {
  'use strict';
  var W = window.DTW;
  if (!W) return;
  var el = W.el, clear = W.clear;

  function store(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; } }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* ignore */ } }
  function fetchJson(path) { return fetch(path, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); }); }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function today() { var d = new Date(); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }   // local calendar day
  function addDays(d, n) { var t = new Date(d + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); }   // calendar arithmetic, no time-zone shift
  function level() { var p = store('dt-textbook-progress', {}); return p && p.level === 'SL' ? 'SL' : 'HL'; }
  function strandOf(code) { return code ? code[0] : ''; }
  function fail(mount, what) { clear(mount); mount.appendChild(el('p', { class: 'widget-fallback', text: 'The ' + what + ' could not load. If you opened this page as a file, serve the book from a web server or use the installed app.' })); }

  // ------------------------------------------------------------------ flashcards
  var CARD_KEY = 'dt-textbook-cards';
  function flashcards(mount) {
    fetchJson('data/glossary.json').then(function (rows) {
      // one card per term; merge definitions that differ
      var byTerm = {}, order = [];
      rows.forEach(function (r) {
        var k = r.t.toLowerCase();
        if (!byTerm[k]) { byTerm[k] = { t: r.t, defs: [], codes: [], hl: false }; order.push(k); }
        if (byTerm[k].defs.indexOf(r.d) === -1) byTerm[k].defs.push(r.d);
        if (byTerm[k].codes.indexOf(r.c) === -1) byTerm[k].codes.push(r.c);
      });
      // an SL student's deck leaves out terms found only in HL-only chapters
      var hlCh = {}; document.querySelectorAll('.book-nav a[data-code][data-hl="1"]').forEach(function (a) { hlCh[a.dataset.code] = true; });
      var mine = function (c) { return level() !== 'SL' || c.codes.some(function (x) { return !hlCh[x]; }); };
      var cards = order.map(function (k) { return byTerm[k]; });
      var chapters = []; rows.forEach(function (r) { if (chapters.indexOf(r.c) === -1 && (level() !== 'SL' || !hlCh[r.c])) chapters.push(r.c); });
      var state = store(CARD_KEY, {});
      var filter = 'due', chapter = 'all', queue = [], i = 0, flipped = false, done = 0;

      var controls = el('div', { class: 'fc-controls' });
      var sel = el('select', { class: 'fc-select', 'aria-label': 'Chapter' });
      sel.appendChild(el('option', { value: 'all', text: 'All chapters' }));
      ['A', 'B', 'C'].forEach(function (s) { sel.appendChild(el('option', { value: 'strand-' + s, text: 'Column ' + s })); });
      chapters.forEach(function (c) { sel.appendChild(el('option', { value: c, text: c })); });
      sel.addEventListener('change', function () { chapter = sel.value; build(); });
      var seg = W.segmented('Which cards', [['due', 'Due for review'], ['all', 'All'], ['new', 'Not yet seen']], filter, function (v) { filter = v; seg.update(v); build(); });
      controls.appendChild(sel); controls.appendChild(seg);

      var count = el('p', { class: 'w-progress' });
      var card = el('button', { type: 'button', class: 'fc-card', 'aria-live': 'polite' });
      var actions = el('div', { class: 'w-actions fc-actions' });
      var summary = el('p', { class: 'fc-summary' });
      card.addEventListener('click', function () { flipped = !flipped; render(); });
      card.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flipped = !flipped; render(); } });
      clear(mount); W.append(mount, [controls, count, card, actions, summary]);

      function inScope(c) {
        if (chapter === 'all') return true;
        if (chapter.indexOf('strand-') === 0) return c.codes.some(function (x) { return strandOf(x) === chapter.slice(-1); });
        return c.codes.indexOf(chapter) !== -1;
      }
      function status(c) { return state[c.t.toLowerCase()] || null; }
      function build() {
        var t = today();
        queue = cards.filter(mine).filter(inScope).filter(function (c) {
          var s = status(c);
          if (filter === 'all') return true;
          if (filter === 'new') return !s;
          return !s || s.due <= t;
        });
        queue = W.shuffle(queue); i = 0; flipped = false; done = 0; render();
      }
      function grade(ok) {
        var c = queue[i], k = c.t.toLowerCase(), s = state[k] || { box: 0 };
        s.box = ok ? Math.min(5, s.box + 1) : 0;
        s.due = addDays(today(), [1, 2, 4, 8, 16, 32][s.box]);
        state[k] = s; save(CARD_KEY, state);
        done++; i++; flipped = false; render();
      }
      function render() {
        clear(actions); clear(card);
        if (!queue.length || i >= queue.length) {
          count.textContent = '';
          card.className = 'fc-card is-empty';
          card.appendChild(el('span', { class: 'fc-term', text: queue.length ? 'Done for now.' : 'Nothing to review here.' }));
          card.appendChild(el('span', { class: 'fc-def', text: queue.length ? done + ' cards reviewed. Cards you knew come back later; cards you missed come back tomorrow.' : 'Choose "All" to practise every term, or come back when cards are due.' }));
          actions.appendChild(el('button', { type: 'button', class: 'btn-quiet', text: 'Start again', on: { click: build } }));
          return;
        }
        var c = queue[i];
        count.textContent = 'Card ' + (i + 1) + ' of ' + queue.length + (status(c) ? '' : ' · new');
        card.className = 'fc-card' + (flipped ? ' is-flipped' : '');
        card.removeAttribute('aria-label');        // the card is named by what it shows (WCAG 2.5.3)
        if (!flipped) {
          card.appendChild(el('span', { class: 'fc-term', text: c.t }));
          card.appendChild(el('span', { class: 'fc-hint', text: 'Say the definition, then tap to check' }));
          actions.appendChild(el('button', { type: 'button', class: 'btn-primary', text: 'Show definition', on: { click: function (e) { e.stopPropagation(); flipped = true; render(); } } }));
        } else {
          card.appendChild(el('span', { class: 'fc-term fc-term-small', text: c.t }));
          c.defs.forEach(function (d) { card.appendChild(el('span', { class: 'fc-def', text: d })); });
          card.appendChild(el('span', { class: 'fc-codes', text: c.codes.join(' · ') }));
          actions.appendChild(el('button', { type: 'button', class: 'btn-quiet fc-again', text: 'Again', on: { click: function () { grade(false); } } }));
          actions.appendChild(el('button', { type: 'button', class: 'btn-primary fc-got', text: 'Got it', on: { click: function () { grade(true); } } }));
        }
        var seen = Object.keys(state).length;
        summary.textContent = seen ? seen + ' of ' + cards.length + ' terms seen so far on this device.' : cards.length + ' terms in the book.';
      }
      build();
    }).catch(function () { fail(mount, 'flashcards'); });
  }

  // ------------------------------------------------------------------ practice mode
  var PRACTICE_KEY = 'dt-textbook-practice';
  function practice(mount) {
    fetchJson('data/questions.json').then(function (all) {
      var chapters = []; all.forEach(function (q) { if (!chapters.some(function (c) { return c.c === q.c; })) chapters.push({ c: q.c, title: q.title, hl: q.hl }); });
      var cfg = { scope: 'all', kind: 'both', n: 10, timer: true };
      var setup = el('div', { class: 'pr-setup' });
      var run = el('div', { class: 'pr-run', hidden: true });
      clear(mount); W.append(mount, [setup, run]);

      // setup
      var picked = {};
      var chips = el('div', { class: 'pr-chips' });
      function chipsRender() {
        clear(chips);
        chips.appendChild(W.chip('All chapters' + (level() === 'SL' ? ' (SL)' : ''), function () { picked = {}; chipsRender(); }, Object.keys(picked).length ? '' : 'is-right'));
        ['A', 'B', 'C'].forEach(function (s) {
          chips.appendChild(W.chip('Column ' + s, function () {
            picked = {}; chapters.forEach(function (c) { if (c.c[0] === s && (level() === 'HL' || !c.hl)) picked[c.c] = true; }); chipsRender();
          }));
        });
        chapters.forEach(function (c) {
          if (level() === 'SL' && c.hl) return;
          chips.appendChild(W.chip(c.c, function () { if (picked[c.c]) delete picked[c.c]; else picked[c.c] = true; chipsRender(); }, picked[c.c] ? 'is-right' : ''));
        });
      }
      chipsRender();
      var kindSeg = W.segmented('Question type', [['both', 'Mixed'], ['mcq', 'Multiple choice'], ['long', 'Written answers']], cfg.kind, function (v) { cfg.kind = v; kindSeg.update(v); });
      var nSeg = W.segmented('How many', [['5', '5'], ['10', '10'], ['20', '20']], String(cfg.n), function (v) { cfg.n = Number(v); nSeg.update(v); });
      var timerSeg = W.segmented('Timer', [['on', 'Timed (2 min a mark)'], ['off', 'Untimed']], 'on', function (v) { cfg.timer = v === 'on'; timerSeg.update(v); });
      var start = el('button', { type: 'button', class: 'btn-primary', text: 'Start' });
      var hist = store(PRACTICE_KEY, []);
      var histP = el('p', { class: 'pr-hist' });
      if (hist.length) {
        var last = hist[hist.length - 1];
        histP.textContent = 'Last session: ' + last.score + ' of ' + last.marks + ' marks (' + Math.round(last.score / last.marks * 100) + '%) on ' + last.date + '. ' + hist.length + ' session' + (hist.length > 1 ? 's' : '') + ' on this device.';
      }
      W.append(setup, [
        el('p', { class: 'pr-label', text: 'Chapters' }), chips,
        el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Questions' }), kindSeg]),
        el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'How many' }), nSeg]),
        el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Timer' }), timerSeg]),
        el('div', { class: 'w-actions' }, start), histP
      ]);
      start.addEventListener('click', begin);

      // run
      var queue = [], qi = 0, score = 0, total = 0, results = [], timerId = null, remaining = 0;
      function begin() {
        var pool = all.filter(function (q) {
          if (level() === 'SL' && q.hl) return false;
          if (Object.keys(picked).length && !picked[q.c]) return false;
          var mcq = q.options && q.options.length;
          return cfg.kind === 'both' || (cfg.kind === 'mcq' ? mcq : !mcq);
        });
        if (!pool.length) { start.textContent = 'No questions match; change the filters'; return; }
        queue = W.shuffle(pool).slice(0, cfg.n); qi = 0; score = 0; total = 0; results = [];
        setup.hidden = true; run.hidden = false; show();
      }
      function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
      function show() {
        stopTimer(); clear(run);
        if (qi >= queue.length) return finish();
        var q = queue[qi], mcq = q.options && q.options.length, answered = false;
        var head = el('p', { class: 'w-progress', text: 'Question ' + (qi + 1) + ' of ' + queue.length + ' · ' + q.c + ' ' + q.title + ' · [' + q.marks + ']' });
        var clock = el('p', { class: 'pr-clock' });
        var body = el('div', { class: 'pr-q' }, [el('p', { class: 'pr-qtext', html: '<strong>' + q.q + '</strong> [' + q.marks + ']' })]);
        var answerBox = el('div', { class: 'pr-answer' });
        var actions = el('div', { class: 'w-actions' });
        W.append(run, [head, cfg.timer ? clock : null, body, answerBox, actions]);

        if (cfg.timer) {
          remaining = q.marks * 120;
          var tick = function () {
            var m = Math.floor(remaining / 60), s = remaining % 60;
            clock.textContent = (remaining <= 0 ? 'Time. ' : '') + m + ':' + (s < 10 ? '0' : '') + s + ' left at two minutes a mark';
            clock.className = 'pr-clock' + (remaining <= 0 ? ' is-over' : remaining <= 20 ? ' is-low' : '');
            if (remaining <= 0) stopTimer(); else remaining--;
          };
          tick(); timerId = setInterval(tick, 1000);
        }
        if (mcq) {
          var ol = el('ol', { class: 'qc-options' });
          var correctLetter = (/^(?:<p>)?\s*<strong>([A-D])\./.exec(q.answer) || [])[1] || (/\b([A-D])\./.exec(W.el('div', { html: q.answer }).textContent) || [])[1];
          q.options.forEach(function (o) {
            var letter = o.trim().charAt(0);
            var b = el('button', { type: 'button', class: 'qc-option' }, [el('span', { class: 'qc-letter', text: letter }), el('span', { class: 'qc-text', html: o.replace(/^[A-D]\.\s*/, '') })]);
            b.addEventListener('click', function () {
              if (answered) return; answered = true; stopTimer();
              var ok = letter === correctLetter;
              b.classList.add(ok ? 'is-right' : 'is-wrong');
              Array.prototype.forEach.call(ol.querySelectorAll('.qc-option'), function (x) { x.setAttribute('aria-disabled', 'true'); if (x.querySelector('.qc-letter').textContent === correctLetter) x.classList.add('is-right'); });
              record(q, ok ? q.marks : 0);
              answerBox.appendChild(el('div', { class: 'answer-body', html: q.answer }));
              nextButton(actions);
            });
            ol.appendChild(el('li', null, b));
          });
          body.appendChild(ol);
        } else {
          var ta = el('textarea', { class: 'pr-textarea', rows: Math.min(12, 3 + q.marks * 2), placeholder: 'Write your answer here, as you would in the exam. Aim for ' + q.marks + ' distinct, relevant points.', 'aria-label': 'Your answer' });
          body.appendChild(ta);
          var reveal = el('button', { type: 'button', class: 'btn-primary', text: 'Show model answer and mark myself' });
          reveal.addEventListener('click', function () {
            if (answered) return; answered = true; stopTimer(); reveal.remove();
            answerBox.appendChild(el('p', { class: 'pr-label', text: 'Model answer' }));
            answerBox.appendChild(el('div', { class: 'answer-body', html: q.answer }));
            answerBox.appendChild(el('p', { class: 'pr-label', text: 'How many of the ' + q.marks + ' marks would you give yourself? Be strict: a point scores only if it is specific and answers the command term.' }));
            var marks = el('div', { class: 'pr-marks' }), marked = false;
            for (var k = 0; k <= q.marks; k++) (function (k) {
              marks.appendChild(W.chip(String(k), function () {
                if (marked) return; marked = true;
                Array.prototype.forEach.call(marks.children, function (c) { c.classList.remove('is-right'); c.setAttribute('aria-disabled', 'true'); });
                this.classList.add('is-right');
                record(q, k); nextButton(actions);
              }));
            })(k);
            answerBox.appendChild(marks);
          });
          actions.appendChild(reveal);
        }
      }
      function record(q, got) { score += got; total += q.marks; results.push({ c: q.c, got: got, marks: q.marks }); }
      function nextButton(actions) {
        clear(actions);
        actions.appendChild(el('button', { type: 'button', class: 'btn-primary', text: qi + 1 < queue.length ? 'Next question' : 'See results', on: { click: function () { qi++; show(); } } }));
      }
      function finish() {
        var byC = {};
        results.forEach(function (r) { var b = byC[r.c] || (byC[r.c] = { got: 0, marks: 0 }); b.got += r.got; b.marks += r.marks; });
        var pct = total ? Math.round(score / total * 100) : 0;
        hist.push({ date: today(), score: score, marks: total }); if (hist.length > 50) hist.shift(); save(PRACTICE_KEY, hist);
        W.append(run, [
          el('h3', { text: 'Results' }),
          el('p', { class: 'pr-big', text: score + ' of ' + total + ' marks (' + pct + '%)' }),
          el('table', { class: 'w-table' }, [el('thead', null, el('tr', null, [el('th', { text: 'Chapter' }), el('th', { class: 'num', text: 'Marks' })])),
            el('tbody', null, Object.keys(byC).sort().map(function (c) { return el('tr', null, [el('td', { text: c }), el('td', { class: 'num', text: byC[c].got + ' / ' + byC[c].marks })]); }))]),
          el('p', { class: 'pr-note', text: pct >= 80 ? 'Strong. Try a written-answer set with the timer on.' : pct >= 50 ? 'Solid. Reread the model answers you lost marks on and note which command term each one answers.' : 'Go back to the chapters with the lowest scores above; read the Key idea boxes and redo the quick checks before trying again.' }),
          el('div', { class: 'w-actions' }, [el('button', { type: 'button', class: 'btn-primary', text: 'Another set', on: { click: function () { run.hidden = true; setup.hidden = false; } } })])
        ]);
      }
    }).catch(function () { fail(mount, 'practice questions'); });
  }

  // ------------------------------------------------------------------ search
  function search(mount) {
    var input = el('input', { type: 'search', class: 'sr-input', placeholder: 'Search the book: a term, a product, a statement code', 'aria-label': 'Search the book', autocomplete: 'off' });
    var results = el('div', { class: 'sr-results', role: 'region', 'aria-live': 'polite' });
    clear(mount); W.append(mount, [input, results]);
    var index = null, pending = null, hlHref = {};
    document.querySelectorAll('.book-nav a[data-code][data-hl="1"]').forEach(function (a) { hlHref[a.getAttribute('href')] = true; });
    function hlPage(h) { return !!hlHref[String(h).split(/[?#]/)[0]]; }
    fetchJson('data/search.json').then(function (ix) { index = ix; if (pending !== null) go(pending); }).catch(function () { fail(mount, 'search index'); });
    function esc(t) { return t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
    function norm(s) { return s.toLowerCase().replace(/[\u2018\u2019]/g, "'"); }
    function tokens(s) { return (norm(s).match(/[a-z0-9][a-z0-9.'-]*/g) || []).filter(function (t) { return t.length > 1; }); }
    function go(q) {
      if (!index) { pending = q; return; }
      var ts = tokens(q); clear(results);
      if (!ts.length) return;
      var scored = [], sl = level() === 'SL';
      index.forEach(function (r) {
        var head = norm(r.p + ' ' + r.s), body = norm(r.t), sc = 0;
        ts.forEach(function (t) {
          if (head.indexOf(t) !== -1) sc += 6;
          var n = 0, pos = body.indexOf(t); while (pos !== -1 && n < 10) { n++; pos = body.indexOf(t, pos + 1); }
          sc += Math.min(n, 5);
          if (t === norm(q).trim() && new RegExp('(^|[^a-z0-9.])' + esc(t) + '(?![0-9])').test(head)) sc += 4;   // whole-word match, so A3.4.1 beats A3.4.10
        });
        if (ts.every(function (t) { return head.indexOf(t) !== -1 || body.indexOf(t) !== -1; })) sc += 5;
        if (sc && sl && hlPage(r.h)) sc = sc / 3;          // an SL student's own chapters first
        if (sc) scored.push([sc, r]);
      });
      scored.sort(function (a, b) { return b[0] - a[0]; });
      var seen = {}, shown = 0;
      scored.forEach(function (pair) {
        var r = pair[1]; if (seen[r.h] || shown >= 25) return; seen[r.h] = true; shown++;
        var body = r.t, pos = -1; ts.forEach(function (t) { var p = norm(body).indexOf(t); if (p !== -1 && (pos === -1 || p < pos)) pos = p; });
        var start = Math.max(0, pos - 80), snip = (start ? '… ' : '') + body.slice(start, start + 220) + (start + 220 < body.length ? ' …' : '');
        var safe = snip.replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
        ts.forEach(function (t) { safe = safe.replace(new RegExp('(' + esc(t).replace(/'/g, "['\u2019]") + ')', 'ig'), '<mark>$1</mark>'); });
        var land = body ? r.h.replace('#', '?show=full&q=' + encodeURIComponent(ts[0]) + '#') : r.h;     // the chapter scrolls to the words
        results.appendChild(el('a', { class: 'sr-hit', href: land }, [el('span', { class: 'sr-page', text: r.p }, hlPage(r.h) ? [' ', el('span', { class: 'nav-hl', text: 'HL only' })] : null), el('span', { class: 'sr-section', text: r.s }), body ? el('span', { class: 'sr-snip', html: safe }) : null]));
      });
      if (!shown) results.appendChild(el('p', { class: 'sr-none', text: 'Nothing found for "' + q + '". Try a shorter word, or a statement code like B3.3.2.' }));
    }
    var t = null;
    input.addEventListener('input', function () { clearTimeout(t); t = setTimeout(function () { go(input.value); }, 120); });
    var q0 = new URLSearchParams(location.search).get('q');
    if (q0) { input.value = q0; go(q0); }
    input.focus();
  }

  // ------------------------------------------------------------------ "worth another look" on the syllabus map
  function mapMarks() {
    var res = W.checkResults(); var weak = [];
    Object.keys(res).forEach(function (k) {
      var r = res[k]; if (!/^[A-C]\d\.\d\.\d+$/.test(k)) return;
      if (W.isWeak(r)) weak.push({ code: k, r: r });
    });
    if (!weak.length) return;
    weak.forEach(function (w) {
      document.querySelectorAll('.syl-stmts a[href$="#' + w.code + '"]').forEach(function (a) {
        a.appendChild(el('span', { class: 'syl-weak', title: w.r.wrong + ' wrong, ' + w.r.right + ' right on the quick check', text: 'worth another look' }));
        var d = a.closest('details'); if (d) d.open = true;
      });
    });
    var box = document.querySelector('.syl-map');
    if (box) {
      var list = el('div', { class: 'callout callout-tip' }, [el('p', { class: 'callout-title' }, [el('span', { class: 'callout-kind', text: 'Worth another look' }), ' Statements whose quick check is worth another try:']),
        el('p', null, weak.sort(function (a, b) { return (b.r.wrong - b.r.right) - (a.r.wrong - a.r.right); }).slice(0, 8).map(function (w) {
          var a = document.querySelector('.syl-stmts a[href$="#' + w.code + '"]');
          return el('a', { class: 'chip', href: a ? a.getAttribute('href') : '#', text: w.code });
        }))]);
      box.parentNode.insertBefore(list, box);
    }
  }


  // ------------------------------------------------------------------ check what I know
  function checkApp(mount) {
    Promise.all([fetchJson('data/checks.json'), fetchJson('data/chapters.json').catch(function () { return []; })]).then(function (data) {
      var all = data[0], stTitle = {};
      (data[1] || []).forEach(function (c) { (c.s || []).forEach(function (s) { stTitle[s[0]] = s[1]; }); });
      // "Read this part": the statement the question tests, in the full chapter. ?from=check gives the chapter a way back.
      var partLink = function (q) { return q.h + '?show=full&from=check#' + (q.s || 'check-your-understanding'); };
      var partText = function (q) { return q.s ? q.s + ' ' + (stTitle[q.s] || q.title) : q.c + ' ' + q.title; };
      var chapters = []; all.forEach(function (q) { if (!chapters.some(function (c) { return c.c === q.c; })) chapters.push({ c: q.c, title: q.title, hl: q.hl, h: q.h, n: 0 }); });
      // Items: each first check, with its ":::check alt" partner if it has one (a partner follows its first check in
      // checks.json). A run asks the one the chapter would show now, so that the chapter then shows the other.
      // Two first checks under one merged heading stay two items.
      var items = [];
      all.forEach(function (q) { if (q.alt && items.length && items[items.length - 1].c === q.c) items[items.length - 1].alt = q; else items.push({ c: q.c, first: q, alt: null }); });
      var itemsOf = function (code) { return items.filter(function (it) { return it.c === code; }); };
      var keyOf = function (q) { return q.s || (q.h + '#' + q.id); };
      chapters.forEach(function (c) { c.n = itemsOf(c.c).length; });
      var setup = el('div', { class: 'pr-setup' }), run = el('div', { class: 'pr-run', hidden: true });
      clear(mount); W.append(mount, [setup, run]);
      var picked = {};
      var chips = el('div', { class: 'pr-chips' });
      var count = el('p', { class: 'pr-hist' });
      var start = el('button', { type: 'button', class: 'btn-primary', text: 'Start' });
      function renderChips() {
        clear(chips);
        var res = W.checkResults();
        chapters.forEach(function (c) {
          if (level() === 'SL' && c.hl) return;
          var tried = itemsOf(c.c).filter(function (it) { return res[keyOf(it.first)]; }).length;
          var b = W.chip(c.c + (tried ? ' · ' + tried + '/' + c.n : ''), function () { if (picked[c.c]) delete picked[c.c]; else picked[c.c] = true; renderChips(); }, picked[c.c] ? 'is-right' : '');
          b.setAttribute('title', c.title); b.setAttribute('aria-pressed', picked[c.c] ? 'true' : 'false');
          chips.appendChild(b);
        });
        var n = Object.keys(picked).reduce(function (t, c) { return t + itemsOf(c).length; }, 0);
        count.textContent = n ? n + ' questions, about ' + Math.max(1, Math.round(n * 0.75)) + ' minutes.' : 'Choose one or more chapters. A number after a chapter shows how many of its checks you have already tried.';
        start.disabled = !n;
      }
      var q0 = new URLSearchParams(location.search).get('c');
      if (q0) q0.split(',').forEach(function (c) { if (chapters.some(function (x) { return x.c === c; })) picked[c] = true; });
      renderChips();
      W.append(setup, [el('p', { class: 'pr-label', text: 'Chapters to check' }), chips, count, el('div', { class: 'w-actions' }, start)]);
      start.addEventListener('click', begin);

      var queue = [], i = 0, results = [];
      // The run is kept for this browser session (dt-check-run), so a student who opens a "Read this part" link
      // comes back to the same question. Questions are named chapter|id; a run that no longer matches is dropped.
      var RUN_KEY = 'dt-check-run';
      var qKey = function (q) { return q.c + '|' + q.id; };
      var byKey = {}; all.forEach(function (q) { byKey[qKey(q)] = q; });
      function saveRun(answered) {
        try {
          if (i >= queue.length) { sessionStorage.removeItem(RUN_KEY); return; }
          sessionStorage.setItem(RUN_KEY, JSON.stringify({ q: queue.map(qKey), i: i, r: results.map(function (r) { return r.ok ? 1 : 0; }), done: !!answered }));
        } catch (e) { /* this page only */ }
      }
      function loadRun() {
        try {
          var s = JSON.parse(sessionStorage.getItem(RUN_KEY) || 'null');
          if (!s || !s.q || !s.q.length) return null;
          var qs = s.q.map(function (k) { return byKey[k]; });
          if (qs.some(function (q) { return !q; }) || s.i >= qs.length) return null;
          return { queue: qs, i: s.i, results: s.r.map(function (ok, k) { return { q: qs[k], ok: ok === 1 }; }), done: s.done };
        } catch (e) { return null; }
      }
      var saved = loadRun();
      if (saved) {
        var resume = el('button', { type: 'button', class: 'btn-primary', text: (function () { var at = saved.done ? saved.i + 1 : saved.i; return at < saved.queue.length ? 'Carry on: question ' + (at + 1) + ' of ' + saved.queue.length : 'See your results'; })() });
        var drop = el('button', { type: 'button', class: 'btn-quiet', text: 'Start again' });
        var box = el('div', { class: 'ck-resume' }, [el('p', { class: 'pr-note', text: 'You were part way through a check.' }), el('div', { class: 'w-actions' }, [resume, drop])]);
        setup.insertBefore(box, setup.firstChild);
        resume.addEventListener('click', function () {
          queue = saved.queue; results = saved.results;
          i = saved.done ? saved.i + 1 : saved.i;            // an answered question moves on; an unanswered one is asked
          box.remove(); setup.hidden = true; run.hidden = false; show();
        });
        drop.addEventListener('click', function () { try { sessionStorage.removeItem(RUN_KEY); } catch (e) { /* ignore */ } box.remove(); });
      }
      function begin() {
        var res = W.checkResults();
        queue = items.filter(function (it) { return picked[it.c]; }).map(function (it) {
          if (!it.alt) return it.first;
          var r = res[keyOf(it.first)] || {};
          return (r.a || 0) % 2 === 1 ? it.alt : it.first;      // the same rule as core.js pairChecks
        }); i = 0; results = [];
        setup.hidden = true; run.hidden = false; saveRun(false); show();
      }
      function show() {
        clear(run);
        if (i >= queue.length) { saveRun(false); return finish(); }
        saveRun(false);
        var q = queue[i], answered = false;
        var feedback = W.status('w-feedback'), actions = el('div', { class: 'w-actions' });
        var ol = el('ol', { class: 'qc-options' });
        W.shuffle(q.o.map(function (o, k) { return k; })).forEach(function (k, pos) {
          var o = q.o[k];
          var b = el('button', { type: 'button', class: 'qc-option' }, [el('span', { class: 'qc-letter', text: 'ABCDEFGH'[pos] }), el('span', { class: 'qc-text', html: o[0] })]);
          b.addEventListener('click', function () {
            if (answered) return; answered = true;
            var ok = o[1] === 1;
            W.record(q.s || (q.h + '#' + q.id), ok, true);
            results.push({ q: q, ok: ok });
            b.classList.add(ok ? 'is-right' : 'is-wrong');
            Array.prototype.forEach.call(ol.querySelectorAll('.qc-option'), function (x, xi) { x.setAttribute('aria-disabled', 'true'); });
            // show the right answer and the reason
            Array.prototype.forEach.call(ol.children, function (li) { var btn = li.firstChild; if (btn.getAttribute('data-ok') === '1') btn.classList.add('is-right'); });
            feedback.className = 'w-feedback ' + (ok ? 'is-right' : 'is-wrong');
            feedback.innerHTML = '<strong>' + (ok ? 'Correct.' : 'Not this time.') + '</strong> ' + q.w;
            feedback.appendChild(el('p', { class: 'ck-read' }, [ok ? 'Read more: ' : 'Read this part: ', el('a', { href: partLink(q), text: partText(q) })]));
            saveRun(true);
            actions.appendChild(el('button', { type: 'button', class: 'btn-primary', text: i + 1 < queue.length ? 'Next' : 'See results', on: { click: function () { i++; show(); } } }));
          });
          b.setAttribute('data-ok', String(o[1]));
          ol.appendChild(el('li', null, b));
        });
        W.append(run, [
          el('p', { class: 'w-progress', text: 'Question ' + (i + 1) + ' of ' + queue.length + ' · ' + (q.s || q.c) }),
          el('div', { class: 'pr-q' }, [el('p', { class: 'pr-qtext', html: '<strong>' + q.q + '</strong>' }), ol]),
          feedback, actions
        ]);
      }
      function finish() {
        var right = results.filter(function (r) { return r.ok; }).length;
        var missed = results.filter(function (r) { return !r.ok; });
        W.append(run, [
          el('h3', { text: 'Result' }),
          el('p', { class: 'pr-big', text: right + ' of ' + results.length + ' right first time' }),
          missed.length ? el('p', { class: 'pr-label', text: 'Read these parts next (' + missed.length + '):' }) : el('p', { class: 'pr-note', text: 'Nothing missed. Mark these chapters Studied, and come back to them in a few weeks.' }),
          missed.length ? el('ul', { class: 'ck-missed' }, missed.map(function (r) { return el('li', null, el('a', { href: partLink(r.q), text: partText(r.q) })); })) : null,
          el('div', { class: 'w-actions' }, [
            el('button', { type: 'button', class: 'btn-primary', text: 'Check other chapters', on: { click: function () { run.hidden = true; setup.hidden = false; renderChips(); } } }),
            el('a', { class: 'btn-quiet', href: 'syllabus-map.html', text: 'Open the syllabus map' })
          ])
        ]);
      }
    }).catch(function () { fail(mount, 'quick checks'); });
  }

  // ------------------------------------------------------------------ practice papers (docs/briefs/QUESTION-BANK-BRIEF.md)
  // Paper 1: multiple choice, marked by the page. Paper 2: two products (one for a half paper), self-marked,
  // run by product-analysis.js (window.DTPA). Results in dt-textbook-papers: { r: [results], seen: [question ids] }.
  var PAPERS_KEY = 'dt-textbook-papers';
  var PAPER = { p1: { SL: [30, 60], HL: [40, 90] }, p2: { SL: [50, 90], HL: [80, 150] } };   // marks, minutes (guide, printed pages 60 to 63)
  function paperStore() { var v = store(PAPERS_KEY, {}); return { r: Array.isArray(v.r) ? v.r : [], seen: Array.isArray(v.seen) ? v.seen : [], st0: v.st0 || null }; }
  function paperSave(v) { save(PAPERS_KEY, { r: v.r.slice(-30), seen: v.seen.slice(-500), st0: v.st0 }); }   // st0: Paper 1 answers restored from a code (progress.js)
  // Each chapter's share of Paper 1: the average of its share of the teaching hours and of the statements
  function shares(chs, n, minOne) {
    var H = 0, S = 0;
    chs.forEach(function (c) { H += c.hrs || 0; S += c.stm; });
    var raw = chs.map(function (c) { return n * (((c.hrs || 0) / (H || 1)) + c.stm / (S || 1)) / 2; });
    var got = raw.map(function (x) { return minOne ? Math.max(1, Math.floor(x)) : Math.floor(x); });
    var left = n - got.reduce(function (a, b) { return a + b; }, 0);
    // spare questions go to the chapters furthest below their exact share, counted after the minimum of one
    while (left > 0) {
      var up = 0; got.forEach(function (g, k) { if (raw[k] - g > raw[up] - got[up]) up = k; });
      got[up]++; left--;
    }
    while (left < 0) {      // the minimum of one pushed the total over: take back where a chapter is furthest above its share
      var down = -1; got.forEach(function (g, k) { if (g > (minOne ? 1 : 0) && (down < 0 || g - raw[k] > got[down] - raw[down])) down = k; });
      got[down]--; left++;
    }
    return got;
  }
  function letterOf(answer) { var m = /<strong>\s*([A-D])\s*[.)]/.exec(answer || ''); return m ? m[1] : ''; }
  function mins(ms) { return Math.max(1, Math.round(ms / 60000)); }

  function papers(mount) {
    Promise.all([fetchJson('data/questions.json'), fetchJson('data/chapters.json')]).then(function (data) {
      var qs = data[0], chs = data[1];
      var mcq = qs.filter(function (q) { return q.options && q.options.length === 4 && q.marks === 1 && letterOf(q.answer); });
      chs.forEach(function (c) { var seenS = {}; (c.s || []).forEach(function (x) { seenS[x[0]] = 1; }); c.stm = Object.keys(seenS).length; });
      var cfg = { kind: 'p1', level: level(), half: false, timer: true };
      var box = el('div', { class: 'pp-app' });
      clear(mount); mount.appendChild(box);
      var timerId = null;
      function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }
      function clock(minutes, node) {
        var end = Date.now() + minutes * 60000, warned = false;
        var say = el('p', { class: 'pg-sr', role: 'status' });       // announced once at five minutes and once at time, not every second
        node.parentNode.insertBefore(say, node.nextSibling);
        function tick() {
          var left = Math.round((end - Date.now()) / 1000), m = Math.floor(Math.abs(left) / 60), sec = Math.abs(left) % 60;
          node.textContent = left > 0 ? m + ':' + (sec < 10 ? '0' : '') + sec + ' left' : 'Time is up. Finish the question you are on, then hand in.';
          node.className = 'pr-clock pp-clock' + (left <= 0 ? ' is-over' : left <= 300 ? ' is-low' : '');
          if (left <= 300 && left > 0 && !warned) { warned = true; say.textContent = 'Five minutes left.'; }
          if (left <= 0) { say.textContent = 'Time is up.'; stopTimer(); }
        }
        tick(); timerId = setInterval(tick, 1000);
      }

      // ---------------------------------------------------------------- choose a paper
      function setup() {
        stopTimer(); clear(box);
        var dims = PAPER[cfg.kind][cfg.level], marks = cfg.half ? dims[0] / 2 : dims[0], minutes = cfg.half ? dims[1] / 2 : dims[1];
        var kindSeg = W.segmented('Paper', [['p1', 'Paper 1 · multiple choice'], ['p2', 'Paper 2 · product analysis']], cfg.kind, function (v) { cfg.kind = v; setup(); });
        var levelSeg = W.segmented('Level', [['SL', 'SL'], ['HL', 'HL']], cfg.level, function (v) { cfg.level = v; setup(); });
        var sizeSeg = W.segmented('Length', [['full', 'Full paper'], ['half', 'Half paper']], cfg.half ? 'half' : 'full', function (v) { cfg.half = v === 'half'; setup(); });
        var timerSeg = W.segmented('Timer', [['on', 'Timed'], ['off', 'Untimed']], cfg.timer ? 'on' : 'off', function (v) { cfg.timer = v === 'on'; timerSeg.update(v); });
        var what = cfg.kind === 'p1'
          ? (cfg.half ? (marks) + ' multiple-choice questions' : marks + ' multiple-choice questions') + ' (one mark each in this book), ' + (cfg.level === 'SL' ? 'from SL chapters only' : 'from SL and HL chapters') + '. Marked by the page.'
          : (cfg.half ? 'One product' : 'Two products') + ', ' + marks + ' marks of short-answer and extended-response parts' + (cfg.level === 'SL' ? ' on SL chapters' : ', SL and HL') + '. You write every answer, then mark them all against the mark schemes.';
        var past = paperStore().r.slice(-5).reverse();
        W.append(box, [
          el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Paper' }), kindSeg]),
          el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Level' }), levelSeg]),
          el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Length' }), sizeSeg]),
          el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Timer' }), timerSeg]),
          el('p', { class: 'pp-what', text: what + ' Allow ' + minutes + ' minutes.' }),
          el('div', { class: 'w-actions' }, el('button', { type: 'button', class: 'btn-primary', text: 'Start the paper', on: { click: function () { if (cfg.kind === 'p1') paper1(); else paper2(); } } })),
          past.length ? el('div', { class: 'pp-past' }, [el('p', { class: 'pr-label', text: 'Your last papers' }), el('ul', null, past.map(function (r) {
            return el('li', { text: r.d + ' · ' + (r.k === 'p1' ? 'Paper 1' : 'Paper 2') + ' ' + r.l + (r.f ? '' : ' (half)') + ' · ' + r.s + ' / ' + r.m + ' (' + Math.round(100 * r.s / r.m) + '%)' + (r.k === 'p2' ? ', self-marked' : '') + ' · ' + r.t + ' min' });
          }))]) : null
        ]);
      }

      // ---------------------------------------------------------------- Paper 1
      function paper1() {
        stopTimer(); clear(box);
        var dims = PAPER.p1[cfg.level], n = cfg.half ? dims[0] / 2 : dims[0], minutes = cfg.half ? dims[1] / 2 : dims[1];
        var elig = chs.filter(function (c) { return cfg.level === 'HL' || !c.hl; });
        var want = shares(elig, n, !cfg.half);
        var st = paperStore(), seen = {}; st.seen.forEach(function (id) { seen[id] = 1; });
        var chosen = [], short = 0;
        elig.forEach(function (c, i) {
          var pool = W.shuffle(mcq.filter(function (q) { return q.c === c.c; }));
          pool.sort(function (a, b) { return (seen[a.id] ? 1 : 0) - (seen[b.id] ? 1 : 0); });   // questions not yet met in a paper first
          var take = pool.slice(0, want[i]); chosen = chosen.concat(take); short += want[i] - take.length;
        });
        if (short > 0) {      // a chapter without enough questions: fill from the rest, unseen first
          var have = {}; chosen.forEach(function (q) { have[q.id] = 1; });
          var rest = W.shuffle(mcq.filter(function (q) { return !have[q.id] && (cfg.level === 'HL' || !q.hl); }));
          rest.sort(function (a, b) { return (seen[a.id] ? 1 : 0) - (seen[b.id] ? 1 : 0); });
          chosen = chosen.concat(rest.slice(0, short));
        }
        var order = {}; chs.forEach(function (c, i) { order[c.c] = i; });
        chosen.sort(function (a, b) { return order[a.c] - order[b.c] || a.id.localeCompare(b.id); });
        var answers = {}, started = Date.now();
        var clockP = el('p', { class: 'pr-clock', 'aria-live': 'off' });
        var count = el('p', { class: 'pp-count', 'aria-live': 'polite' });
        var list = el('ol', { class: 'pp-list' });
        chosen.forEach(function (q, i) {
          var name = 'pp-q' + i;
          var opts = el('div', { class: 'pp-opts', role: 'radiogroup', 'aria-labelledby': name + '-t' });
          q.options.forEach(function (o, k) {
            var letter = 'ABCD'[k];
            var input = el('input', { type: 'radio', name: name, value: letter, id: name + '-' + letter });
            input.addEventListener('change', function () { answers[i] = letter; updateCount(); });
            opts.appendChild(el('label', { class: 'pp-opt', for: name + '-' + letter }, [input, el('span', { html: o })]));
          });
          list.appendChild(el('li', { class: 'pp-q', 'data-q': q.id }, [el('p', { class: 'pp-qtext', id: name + '-t', html: q.q + ' <span class="pp-marks">[1]</span>' }), opts]));
        });
        function updateCount() { var a = Object.keys(answers).length; count.textContent = a + ' of ' + chosen.length + ' answered'; }
        var hand = el('button', { type: 'button', class: 'btn-primary', text: 'Hand in' });
        var confirmBox = el('div', { class: 'pp-confirm' });
        hand.addEventListener('click', function () {
          var missing = chosen.length - Object.keys(answers).length;
          clear(confirmBox);
          if (missing) {
            W.append(confirmBox, [el('p', { text: missing + (missing === 1 ? ' question has' : ' questions have') + ' no answer. Hand in anyway?' }),
              el('div', { class: 'w-actions' }, [el('button', { type: 'button', class: 'btn-primary', text: 'Hand in', on: { click: finish } }),
                el('button', { type: 'button', class: 'btn-quiet', text: 'Keep going', on: { click: function () { clear(confirmBox); } } })])]);
            confirmBox.querySelector('button').focus();
          } else finish();
        });
        W.append(box, [el('p', { class: 'w-progress', text: 'Paper 1 · ' + cfg.level + (cfg.half ? ' · half paper' : '') + ' · ' + chosen.length + ' questions · ' + minutes + ' minutes' }),
          cfg.timer ? clockP : null, el('p', { class: 'pr-note', text: 'Answer in any order and change any answer until you hand in. Calculators are allowed.' }),
          list, count, el('div', { class: 'w-actions' }, hand), confirmBox]);
        updateCount();
        if (cfg.timer) clock(minutes, clockP);
        box.scrollIntoView({ block: 'start' });

        function finish() {
          stopTimer();
          var got = 0, byCh = {}, bySt = {};
          chosen.forEach(function (q, i) {
            var ok = answers[i] === letterOf(q.answer);
            if (ok) got++;
            var c = byCh[q.c] || (byCh[q.c] = [0, 0]); c[1]++; if (ok) c[0]++;
            if (q.s) { var t = bySt[q.s] || (bySt[q.s] = [0, 0]); t[1]++; if (ok) t[0]++; }
          });
          var rec = { d: today(), k: 'p1', l: cfg.level, f: cfg.half ? 0 : 1, s: got, m: chosen.length, t: mins(Date.now() - started), ch: byCh, st: bySt };
          var st2 = paperStore(); st2.r.push(rec); chosen.forEach(function (q) { if (st2.seen.indexOf(q.id) === -1) st2.seen.push(q.id); }); paperSave(st2);
          results1(rec, chosen, answers);
        }
      }
      function results1(rec, chosen, answers) {
        clear(box);
        var title = {}; chs.forEach(function (c) { title[c.c] = c; });
        var rows = Object.keys(rec.ch).map(function (c) { return el('tr', null, [el('td', null, el('a', { href: title[c] ? title[c].h : '#', text: c + (title[c] ? ' ' + title[c].t : '') })),
          el('td', { class: 'num', text: rec.ch[c][0] + ' / ' + rec.ch[c][1] })]); });
        var missedSt = Object.keys(rec.st).filter(function (k) { return rec.st[k][0] < rec.st[k][1]; });
        var review = el('ol', { class: 'pp-review' }, chosen.map(function (q, i) {
          var right = letterOf(q.answer), mine = answers[i] || '–', ok = mine === right;
          return el('li', { class: 'pp-rq ' + (ok ? 'is-right' : 'is-wrong') }, [
            el('p', { class: 'pp-qtext', html: q.q }),
            el('p', { class: 'pp-verdict', text: (ok ? 'Right: ' : 'Your answer ' + mine + '; the answer is ') + right + '.' + (q.s ? ' Statement ' + q.s + '.' : '') }),
            el('details', { class: 'answer' }, [el('summary', { text: 'Show the reasoning' }), el('div', { class: 'answer-body', html: q.answer })])
          ]);
        }));
        W.append(box, [
          el('p', { class: 'w-progress', text: 'Paper 1 · ' + rec.l + (rec.f ? '' : ' · half paper') + ' · results' }),
          el('p', { class: 'pr-big', text: rec.s + ' / ' + rec.m + ' (' + Math.round(100 * rec.s / rec.m) + '%)' }),
          el('p', { class: 'pr-note', text: 'Marked by the page, in ' + rec.t + ' minute' + (rec.t === 1 ? '' : 's') + '. Saved on this device with your other papers.' }),
          el('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Results by chapter' }, el('table', { class: 'w-table' }, [
            el('thead', null, el('tr', null, [el('th', { text: 'Chapter' }), el('th', { class: 'num', text: 'Right' })])), el('tbody', null, rows)])),
          missedSt.length ? el('p', { class: 'pr-note' }, ['Statements to revise: '].concat(missedSt.map(function (k, j) {
            var c = title[k.split('.').slice(0, 2).join('.')];
            return el('span', null, [j ? ', ' : '', el('a', { href: (c ? c.h : '#') + '#' + k, text: k })]);
          }))) : null,
          el('h3', { text: 'Every question' }), review,
          el('div', { class: 'w-actions' }, [el('button', { type: 'button', class: 'btn-primary', text: 'Choose another paper', on: { click: setup } })])
        ]);
        box.scrollIntoView({ block: 'start' });
      }

      // ---------------------------------------------------------------- Paper 2 (products from product-analysis.js)
      function paper2() {
        stopTimer(); clear(box);
        var api = window.DTPA;
        if (!api) { box.appendChild(el('p', { class: 'widget-fallback', text: 'The products could not load.' })); return; }
        var dims = PAPER.p2[cfg.level], minutes = cfg.half ? dims[1] / 2 : dims[1], need = cfg.half ? 1 : 2;   // minutes may shrink below
        var done = {}; paperStore().r.forEach(function (r) { (r.pr || []).forEach(function (id) { done[id] = (done[id] || 0) + 1; }); });
        var all = api.products(cfg.level);
        var byUse = function (a, b) { return (done[a.id] || 0) - (done[b.id] || 0); };
        var full = W.shuffle(all.filter(function (p) { return p.full; })).sort(byUse);
        var rest = W.shuffle(all.filter(function (p) { return !p.full; })).sort(byUse);
        var pick = full.concat(rest).slice(0, need);           // paper-length products first, the least tried first
        var marks = pick.reduce(function (a, p) { return a + p.marks; }, 0), target = cfg.half ? dims[0] / 2 : dims[0];
        if (marks !== target) minutes = Math.round(marks * dims[1] / dims[0]);   // the guide's time per mark, for a shorter paper
        var started = Date.now(), wrote = null;
        var clockP = el('p', { class: 'pr-clock' });
        var stage = el('div');
        W.append(box, [el('p', { class: 'w-progress', text: 'Paper 2 · ' + cfg.level + (cfg.half ? ' · half paper' : '') + ' · ' + pick.map(function (p) { return p.name; }).join(' and ') + ' · ' + marks + ' marks · ' + minutes + ' minutes' }),
          marks !== target ? el('p', { class: 'pr-note', text: 'This paper has ' + marks + ' marks, not ' + target + ', because the products chosen do not add up to a full paper. The time is cut to match, at the guide\u2019s rate of minutes per mark.' }) : null,
          cfg.timer ? clockP : null, stage]);
        if (cfg.timer) clock(minutes, clockP);
        box.scrollIntoView({ block: 'start' });
        api.paper(stage, { ids: pick.map(function (p) { return p.id; }), level: cfg.level, onWritten: function () { stopTimer(); wrote = Date.now(); }, onDone: function (res) {
          var rec = { d: today(), k: 'p2', l: cfg.level, f: cfg.half ? 0 : 1, s: res.s, m: res.m, t: mins((wrote || Date.now()) - started), ch: res.ch, pr: pick.map(function (p) { return p.id; }) };
          var st = paperStore(); st.r.push(rec); paperSave(st);
          stage.appendChild(el('div', { class: 'w-actions' }, el('button', { type: 'button', class: 'btn-primary', text: 'Choose another paper', on: { click: setup } })));
        } });
      }
      setup();
    }).catch(function () { fail(mount, 'practice papers'); });
  }

  // ------------------------------------------------------------------ teacher view
  var CLASS_KEY = 'dt-textbook-class';
  function decodeCode(text) {
    var m = /((?:DTBOOK[12]|IBDT1)\.[A-Za-z0-9+/=]+)/.exec((text || '').replace(/[\r\n\t ]+/g, ''));
    if (!m) return null;
    var s = m[1], prefix = s.slice(0, s.indexOf('.') + 1);
    try {
      var raw = JSON.parse(decodeURIComponent(escape(atob(s.slice(prefix.length)))));
      // tl and pa (tool use, product-analysis results) exist only in codes made since they were recorded: null means "not in this code"
      var api = window.dtProgress || {};
      var tl = raw.tl && typeof raw.tl === 'object' && !Array.isArray(raw.tl) ? (api.cleanTools ? api.cleanTools(raw.tl) : {}) : null;
      var pa = Array.isArray(raw.pa) ? (api.cleanPa ? api.cleanPa(raw.pa) : []) : null;
      var pp = api.cleanPp ? api.cleanPp(raw.pp) : null;
      if (prefix === 'DTBOOK2.') return { p: raw.p || {}, c: raw.c || {}, pr: Array.isArray(raw.pr) ? raw.pr : [], fc: raw.fc || null, n: raw.n || '', cl: raw.cl || '', t: raw.t || '', tl: tl, pa: pa, pp: pp };
      return { p: raw, c: {}, pr: [], fc: null, n: '', cl: '', t: '', tl: null, pa: null, pp: null };
    } catch (e) { return null; }
  }
  // core tools of the chapters at the student's level (an SL student is not counted on HL-only chapters)
  function coreFor(level, tools) { return tools.filter(function (t) { return t.t === 'core' && (level !== 'SL' || !t.hl); }); }
  function summarise(d, topics, tools) {
    tools = tools || [];
    var studied = 0, confident = 0, started = 0;
    topics.forEach(function (t) { var e = (d.p.topics || {})[t.code] || {}; if (e.s === 2) { confident++; studied++; } else if (e.s === 1) studied++; else if (e.x && e.x.length) started++; });
    var a = 0, fr = 0, tried = 0;
    Object.keys(d.c || {}).forEach(function (k) { if (!/^[A-C]\d\.\d\.\d+$/.test(k)) return; var r = d.c[k]; tried++; if (r.a) { a += r.a; fr += r.fr || 0; } else { a += 1; fr += r.right > r.wrong ? 1 : 0; } });
    var pm = 0, ps = 0; (d.pr || []).forEach(function (x) { pm += x.marks || 0; ps += x.score || 0; });
    return { level: d.p.level || '', studied: studied, confident: confident, started: started, checksTried: tried, firstRight: a ? Math.round(fr / a * 100) : null,
      practiceSessions: (d.pr || []).length, practicePct: pm ? Math.round(ps / pm * 100) : null, cardsKnown: d.fc ? d.fc.known : null, cardsSeen: d.fc ? d.fc.seen : null,
      coreUsed: d.tl && tools.length ? coreFor(d.p.level, tools).filter(function (t) { return d.tl[t.n]; }).length : null,
      coreTotal: tools.length ? coreFor(d.p.level, tools).length : null,
      paProducts: d.pa ? Object.keys(d.pa.reduce(function (o, x) { o[x[1]] = 1; return o; }, {})).length : null,
      paPct: d.pa && d.pa.length ? Math.round(100 * d.pa.reduce(function (a, x) { return a + x[3]; }, 0) / d.pa.reduce(function (a, x) { return a + x[4]; }, 0)) : null,
      papers: d.pp ? d.pp.r.length : null,
      lastP1: d.pp ? (function () { var x = d.pp.r.filter(function (y) { return y[1] === 'p1'; }).pop(); return x ? Math.round(100 * x[4] / x[5]) : null; })() : null };
  }
  function teacher(mount) {
    var topics = [], tools = [];
    var toolsReady = fetchJson('data/tools.json').then(function (t) { tools = Array.isArray(t) ? t : []; }).catch(function () { tools = []; });
    document.querySelectorAll('.book-nav a[data-code]').forEach(function (a) { topics.push({ code: a.dataset.code, title: a.dataset.title, hl: a.dataset.hl === '1', href: a.getAttribute('href') }); });
    var ord = function (c) { return c.split(/\D+/).filter(Boolean).map(Number).concat([c.charCodeAt(0)]); };
    topics.sort(function (a, b) { if (a.code[0] !== b.code[0]) return a.code < b.code ? -1 : 1; var x = ord(a.code), y = ord(b.code); return x[0] - y[0] || x[1] - y[1]; });
    var box = el('textarea', { class: 'pr-textarea', rows: 6, 'aria-label': 'Progress codes', placeholder: 'Add the files your students sent, or paste codes one per line.\nTo label a pasted code, type  Name, CODE' });
    var file = el('input', { type: 'file', accept: '.txt,text/plain', multiple: true, 'aria-label': 'Add progress files', class: 'tv-file' });
    var go = el('button', { type: 'button', class: 'btn-primary', text: 'Build the class view' });
    var out = el('div', { class: 'tv-out' });
    var history = el('div', { class: 'tv-history' });
    clear(mount);
    W.append(mount, [box, el('div', { class: 'w-actions' }, [go, el('label', { class: 'btn-quiet tv-file-label' }, ['Add files…', file])]), history, out]);
    file.addEventListener('change', function () {
      // codes carry no name: a file is labelled by its name, less the standard "DT-progress-<date>" part,
      // unless the line inside it already starts with a name (files from older versions)
      Array.prototype.forEach.call(file.files, function (f) {
        var label = f.name.replace(/\.[^.]*$/, '').replace(/^DT-progress-?/i, '').replace(/\d{4}-\d{2}-\d{2}/, '')
          .replace(/\s*\(\d+\)\s*$/, '').replace(/[-_\s]+/g, ' ').replace(/[,:]/g, ' ').trim();
        var r = new FileReader();
        r.onload = function () {
          var text = String(r.result).trim();
          if (label && /^(?:DTBOOK[12]|IBDT1)\./.test(text)) text = label + ', ' + text;
          box.value += (box.value && !/\n$/.test(box.value) ? '\n' : '') + text + '\n';
        };
        r.readAsText(f);
      });
      file.value = '';
    });
    function snapshots() { return store(CLASS_KEY, []); }
    function renderHistory() {
      clear(history);
      var snaps = snapshots();
      if (!snaps.length) return;
      history.appendChild(el('p', { class: 'pr-hist', text: 'Saved on this device: ' + snaps.map(function (s) { return s.date + ' (' + s.rows.length + ')'; }).join(', ') + '.' }));
      history.appendChild(el('button', { type: 'button', class: 'btn-quiet', text: 'Clear saved snapshots', on: { click: function () { save(CLASS_KEY, []); renderHistory(); } } }));
    }
    renderHistory();
    go.addEventListener('click', function () { toolsReady.then(build); });   // the class view needs the list of tools first
    function build() {
      clear(out);
      var rows = [], bad = 0, seen = {};
      box.value.split('\n').forEach(function (line) {
        line = line.trim(); if (!line) return;
        var d = decodeCode(line);
        if (!d) { bad++; return; }
        var typed = line.slice(0, line.search(/(?:DTBOOK[12]|IBDT1)\./)).replace(/[,:\t ]+$/, '').trim();
        var name = typed || (d.n ? d.n + (d.cl ? ' (' + d.cl + ')' : '') : 'Student ' + (rows.length + 1));
        if (seen[name]) { rows = rows.filter(function (r) { return r.name !== name; }); }     // a newer code for the same student replaces the older
        seen[name] = true;
        rows.push({ name: name, d: d, sum: summarise(d, topics, tools) });
      });
      if (!rows.length) { out.appendChild(el('p', { class: 'sr-none', text: bad ? 'None of those lines held a valid progress code.' : 'Paste at least one code first.' })); return; }
      rows.sort(function (a, b) { return a.name.localeCompare(b.name); });
      // previous snapshot, to show change
      var snaps = snapshots(), prev = snaps.length ? snaps[snaps.length - 1] : null, prevBy = {};
      if (prev && prev.date === today()) prev = snaps.length > 1 ? snaps[snaps.length - 2] : null;
      if (prev) prev.rows.forEach(function (r) { prevBy[r.name] = r.sum; });
      function delta(now, was) { if (was === undefined || was === null || now === null) return ''; var d = now - was; return d ? ' (' + (d > 0 ? '+' : '') + d + ')' : ''; }

      // 1. summary per student
      out.appendChild(el('h3', { text: 'Students' + (prev ? ' · change since ' + prev.date : '') }));
      var cols = ['Student', 'Level', 'Studied', 'Confident', 'Checks tried', 'Right first time', 'Practice sets', 'Practice score', 'Flashcards known', 'Core tools used', 'Product analysis', 'Practice papers'];
      var tb = el('tbody');
      rows.forEach(function (r) {
        var s = r.sum, p = prevBy[r.name] || {};
        tb.appendChild(el('tr', null, [
          el('td', { text: r.name }), el('td', { text: s.level }),
          el('td', { class: 'num', text: s.studied + delta(s.studied, p.studied) }), el('td', { class: 'num', text: s.confident + delta(s.confident, p.confident) }),
          el('td', { class: 'num', text: s.checksTried + delta(s.checksTried, p.checksTried) }),
          el('td', { class: 'num' + (s.firstRight !== null && s.firstRight < 50 ? ' tv-low' : ''), text: s.firstRight === null ? '–' : s.firstRight + '%' + delta(s.firstRight, p.firstRight) }),
          el('td', { class: 'num', text: String(s.practiceSessions) }), el('td', { class: 'num', text: s.practicePct === null ? '–' : s.practicePct + '%' }),
          el('td', { class: 'num', text: !s.cardsSeen ? '–' : s.cardsKnown + ' of ' + s.cardsSeen }),
          el('td', { class: 'num', text: s.coreUsed === null || s.coreUsed === undefined ? '–' : s.coreUsed + ' of ' + s.coreTotal + delta(s.coreUsed, p.coreUsed) }),
          el('td', { class: 'num', text: s.paProducts === null || s.paProducts === undefined ? '–' : s.paProducts + (s.paProducts === 1 ? ' product' : ' products') + (s.paPct === null ? '' : ', ' + s.paPct + '%') }),
          el('td', { class: 'num' + (s.lastP1 !== null && s.lastP1 !== undefined && s.lastP1 < 50 ? ' tv-low' : ''), text: s.papers === null || s.papers === undefined ? '–' : s.papers + (s.lastP1 === null ? '' : ', last Paper 1 ' + s.lastP1 + '%') })
        ]));
      });
      out.appendChild(el('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Students' }, el('table', { class: 'w-table' }, [el('thead', null, el('tr', null, cols.map(function (c, k) { return el('th', { class: k > 1 ? 'num' : '', text: c }); }))), tb])));
      out.appendChild(el('p', { class: 'w-source', text: '"Right first time" is the share of quick checks answered correctly on the first tap: the most reliable figure here. Studied and Confident are the student’s own marks. Practice scores on written questions are self-marked, and so are product-analysis marks. "Core tools used" counts the core tools of the chapters at the student’s level that they have acted on at least once: it shows that a student touched a tool, not that they understood it. Practice papers counts the papers in the code (its last 10) and gives the last Paper 1 score, which the page marked. A dash means the code was made before the book recorded it.' }));

      // 2. chapter grid
      var head = el('tr', null, [el('th', { text: 'Student' })].concat(topics.map(function (t) { return el('th', { class: 'tv-th', title: t.title, text: t.code }); })));
      var body = el('tbody'), sums = topics.map(function () { return { studied: 0, confident: 0 }; });
      rows.forEach(function (r) {
        var tr = el('tr', null, el('td', { text: r.name }));
        topics.forEach(function (t, k) {
          var e = (r.d.p.topics || {})[t.code] || {};
          var st = e.s === 2 ? 2 : e.s === 1 ? 1 : (e.x && e.x.length ? 0.5 : 0);
          if (st >= 1) sums[k].studied++; if (st === 2) sums[k].confident++;
          var label = ['Not started', 'Started', 'Studied', 'Confident'][st === 0.5 ? 1 : st === 0 ? 0 : st + 1];
          tr.appendChild(el('td', { class: 'tv-cell' }, el('span', { class: 'pg-dot tv-dot-' + String(st).replace('.', '_'), title: label, role: 'img', 'aria-label': label })));
        });
        body.appendChild(tr);
      });
      var foot = el('tr', { class: 'tv-sum' }, [el('td', { text: 'Studied / confident' })].concat(topics.map(function (t, k) { return el('td', { class: 'tv-cell', text: sums[k].studied + '/' + sums[k].confident }); })));
      out.appendChild(el('h3', { text: 'Chapter progress' }));
      out.appendChild(el('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Chapter progress' }, el('table', { class: 'w-table tv-table' }, [el('thead', null, head), body, el('tfoot', null, foot)])));

      // 3. statements the class finds hardest (first-attempt results)
      var agg = {};
      rows.forEach(function (r) { Object.keys(r.d.c || {}).forEach(function (k) {
        if (!/^[A-C]\d\.\d\.\d+$/.test(k)) return;
        var c = r.d.c[k], a = agg[k] || (agg[k] = { a: 0, fr: 0, students: 0, missed: [] });
        var att = c.a || 1, fr = c.a ? (c.fr || 0) : (c.right > c.wrong ? 1 : 0);
        a.a += att; a.fr += fr; a.students++; if (fr / att < 0.5) a.missed.push(r.name);
      }); });
      // Paper 1 answers count like first attempts at a quick check on the same statement
      rows.forEach(function (r) { var st = r.d.pp ? r.d.pp.st : null; if (!st) return; Object.keys(st).forEach(function (k) {
        var a = agg[k] || (agg[k] = { a: 0, fr: 0, students: 0, missed: [] }), v = st[k];
        var had = r.d.c && r.d.c[k];
        a.a += v[1]; a.fr += v[0]; if (!had) a.students++;
        if (v[0] / v[1] < 0.5 && a.missed.indexOf(r.name) === -1) a.missed.push(r.name);
      }); });
      var weak = Object.keys(agg).map(function (k) { var a = agg[k]; return { code: k, pct: Math.round(a.fr / a.a * 100), a: a }; }).sort(function (x, y) { return x.pct - y.pct || y.a.students - x.a.students; }).slice(0, 15);
      out.appendChild(el('h3', { text: 'Statements the class finds hardest' }));
      out.appendChild(el('p', { class: 'pr-note', text: 'From first attempts at quick checks and from answers in practice Paper 1, which the page marks.' }));
      if (!weak.length) out.appendChild(el('p', { class: 'sr-none', text: 'No quick-check results in these codes yet.' }));
      else out.appendChild(el('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Hardest statements' }, el('table', { class: 'w-table' }, [el('thead', null, el('tr', null, [el('th', { text: 'Statement' }), el('th', { class: 'num', text: 'Right first time' }), el('th', { class: 'num', text: 'Students' }), el('th', { text: 'Who missed it' })])),
        el('tbody', null, weak.map(function (w) {
          var chapter = w.code.split('.').slice(0, 2).join('.'), t = topics.filter(function (x) { return x.code === chapter; })[0];
          return el('tr', null, [el('td', null, el('a', { href: (t ? t.href : '#') + '#' + w.code, text: w.code })), el('td', { class: 'num' + (w.pct < 50 ? ' tv-low' : ''), text: w.pct + '%' }), el('td', { class: 'num', text: String(w.a.students) }), el('td', { text: w.a.missed.slice(0, 8).join(', ') + (w.a.missed.length > 8 ? '…' : '') })]);
        }))])));

      // 4. tools and product analysis
      out.appendChild(el('h3', { text: 'Tools and product analysis' }));
      var withTl = rows.filter(function (r) { return r.d.tl; });
      if (!tools.length) out.appendChild(el('p', { class: 'sr-none', text: 'The list of tools could not load, so tool use is not shown.' }));
      else if (!withTl.length) out.appendChild(el('p', { class: 'sr-none', text: 'None of these codes records tool use yet. Codes made from now on will.' }));
      else {
        var low = [];
        tools.forEach(function (t) {
          if (t.t !== 'core') return;
          var eligible = withTl.filter(function (r) { return r.d.p.level !== 'SL' || !t.hl; });
          if (!eligible.length) return;
          var n = eligible.filter(function (r) { return r.d.tl[t.n]; }).length;
          if (n < eligible.length / 2) low.push({ t: t, n: n, of: eligible.length });
        });
        out.appendChild(el('p', { class: 'pr-note', text: 'Core tools fewer than half of these students have used (' + withTl.length + ' code' + (withTl.length === 1 ? '' : 's') + ' record tool use), in syllabus order: the tools worth opening together in a lesson.' }));
        if (!low.length) out.appendChild(el('p', { class: 'sr-none', text: 'Every core tool has been used by at least half of these students.' }));
        else {
          var shownLow = low.slice(0, 30);
          out.appendChild(el('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Core tools few students have used' }, el('table', { class: 'w-table' }, [
            el('thead', null, el('tr', null, [el('th', { text: 'Statement' }), el('th', { text: 'Tool' }), el('th', { class: 'num', text: 'Used by' })])),
            el('tbody', null, shownLow.map(function (x) {
              return el('tr', null, [el('td', null, el('a', { href: x.t.h + '#' + x.t.s, text: x.t.s })), el('td', { text: x.t.l }), el('td', { class: 'num', text: x.n + ' of ' + x.of })]);
            }))])));
          if (low.length > shownLow.length) out.appendChild(el('p', { class: 'w-source', text: 'And ' + (low.length - shownLow.length) + ' more core tools, later in the syllabus.' }));
        }
      }
      var withPa = rows.filter(function (r) { return r.d.pa && r.d.pa.length; }), byCh = {};
      withPa.forEach(function (r) {
        var mine = {};
        r.d.pa.forEach(function (x) { Object.keys(x[5] || {}).forEach(function (c) { var m = mine[c] || (mine[c] = [0, 0]); m[0] += x[5][c][0]; m[1] += x[5][c][1]; }); });
        Object.keys(mine).forEach(function (c) {
          var a = byCh[c] || (byCh[c] = { s: 0, m: 0, below: [] });
          a.s += mine[c][0]; a.m += mine[c][1];
          if (mine[c][0] < mine[c][1] / 2) a.below.push(r.name);
        });
      });
      var paRows = Object.keys(byCh).map(function (c) { return { c: c, pct: Math.round(100 * byCh[c].s / byCh[c].m), a: byCh[c] }; })
        .sort(function (x, y) { return x.pct - y.pct; });
      out.appendChild(el('p', { class: 'pr-note', text: 'Product-analysis marks by chapter, lowest first, from ' + withPa.length + ' student' + (withPa.length === 1 ? '' : 's') + ' with results. The marks are self-marked.' }));
      if (!paRows.length) out.appendChild(el('p', { class: 'sr-none', text: 'No product-analysis results in these codes yet.' }));
      else out.appendChild(el('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Product-analysis marks by chapter' }, el('table', { class: 'w-table' }, [
        el('thead', null, el('tr', null, [el('th', { text: 'Chapter' }), el('th', { class: 'num', text: 'Marks' }), el('th', { class: 'num', text: '%' }), el('th', { text: 'Below half marks' })])),
        el('tbody', null, paRows.map(function (x) {
          var t = topics.filter(function (y) { return y.code === x.c; })[0];
          return el('tr', null, [el('td', null, el('a', { href: t ? t.href : '#', text: x.c + (t ? ' ' + t.title : '') })), el('td', { class: 'num', text: x.a.s + ' of ' + x.a.m }),
            el('td', { class: 'num' + (x.pct < 50 ? ' tv-low' : ''), text: x.pct + '%' }), el('td', { text: x.a.below.slice(0, 8).join(', ') + (x.a.below.length > 8 ? ' and ' + (x.a.below.length - 8) + ' more' : '') })]);
        }))])));

      // save a snapshot (summaries only) and offer a spreadsheet
      var snap = { date: today(), rows: rows.map(function (r) { return { name: r.name, sum: r.sum }; }) };
      snaps = snaps.filter(function (s) { return s.date !== snap.date; }); snaps.push(snap); if (snaps.length > 40) snaps.shift();
      save(CLASS_KEY, snaps); renderHistory();
      var csvCols = cols.slice(0, 9).concat(['Core tools used', 'Core tools available', 'Products tried', 'Product analysis %', 'Practice papers', 'Last Paper 1 %']);
      var csv = [csvCols.concat(topics.map(function (t) { return t.code; })).join(',')].concat(rows.map(function (r) {
        var s = r.sum, blank = function (v) { return v === null || v === undefined ? '' : v; };
        var cells = ['"' + r.name.replace(/"/g, '""') + '"', s.level, s.studied, s.confident, s.checksTried, blank(s.firstRight), s.practiceSessions, blank(s.practicePct), blank(s.cardsKnown),
          blank(s.coreUsed), s.coreUsed === null ? '' : blank(s.coreTotal), blank(s.paProducts), blank(s.paPct), blank(s.papers), blank(s.lastP1)];
        topics.forEach(function (t) { var e = (r.d.p.topics || {})[t.code] || {}; cells.push(e.s === 2 ? 'confident' : e.s === 1 ? 'studied' : (e.x && e.x.length ? 'started' : '')); });
        return cells.join(',');
      })).join('\n');
      out.appendChild(el('div', { class: 'w-actions' }, el('button', { type: 'button', class: 'btn-quiet', text: 'Download as a spreadsheet (CSV)', on: { click: function () {
        var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = 'DT-class-' + today() + '.csv'; document.body.appendChild(a); a.click(); a.remove();
      } } })));
      if (bad) out.appendChild(el('p', { class: 'sr-none', text: bad + ' line' + (bad > 1 ? 's' : '') + ' could not be read.' }));
    }
  }

  // ------------------------------------------------------------------ this week's link (teacher)
  // Pick chapters or statements; the link opens the home page, which saves the list on the
  // student's device (app.js, part 8). Nothing is sent anywhere: the list travels inside the link.
  function weekLink(mount) {
    fetchJson('data/chapters.json').then(function (chs) {
      var chosen = {};       // code -> true
      var boxes = {};        // code -> checkbox
      var pick = el('div', { class: 'wk-pick' });
      chs.forEach(function (ch) {
        var count = el('span', { class: 'wk-count' });
        var det = el('details', { class: 'wk-ch' }, [el('summary', null, [el('span', { class: 'nav-code', text: ch.c }), ' ' + ch.t + (ch.hl ? ' (HL)' : ''), count])]);
        var list = el('div', { class: 'wk-stmts' });
        function row(code, label, whole, last) {
          var cb = el('input', { type: 'checkbox', value: code });
          boxes[code] = cb;
          cb.addEventListener('change', function () { if (cb.checked) chosen[code] = true; else delete chosen[code]; update(); });
          var n = whole ? 'All' : code.split('.').pop() + (last ? '–' + last.split('.').pop() : '');
          return el('label', { class: 'wk-row' + (whole ? ' wk-whole' : '') }, [cb, el('span', { class: 'wk-code', text: n }), el('span', { text: label })]);
        }
        list.appendChild(row(ch.c, 'The whole chapter', true));
        // statements taught under one merged heading (B3.4.3–4) share a title and a quick check: one row, under the first code
        var heads = [], byTitle = {};
        (ch.s || []).forEach(function (s) {
          if (byTitle[s[1]]) { byTitle[s[1]].last = s[0]; return; }
          byTitle[s[1]] = { code: s[0], title: s[1], last: '' }; heads.push(byTitle[s[1]]);
        });
        heads.forEach(function (h) { list.appendChild(row(h.code, h.title, false, h.last)); });
        det.appendChild(list);
        det._count = count; det._code = ch.c; det._codes = heads.map(function (h) { return h.code; });
        pick.appendChild(det);
      });

      var due = el('input', { type: 'date', class: 'wk-input', id: 'wk-due' });
      var note = el('input', { type: 'text', class: 'wk-input wk-note', id: 'wk-note', maxlength: '200', placeholder: 'For example: read before Thursday’s lesson and try each quick check' });
      var fields = el('div', { class: 'wk-fields' }, [
        el('label', { class: 'wk-field', for: 'wk-due' }, [el('span', { text: 'Due (optional)' }), due]),
        el('label', { class: 'wk-field wk-field-wide', for: 'wk-note' }, [el('span', { text: 'A note for the class (optional)' }), note])
      ]);
      var summary = el('p', { class: 'wk-summary', 'aria-live': 'polite' });
      var linkBox = el('input', { type: 'text', class: 'wk-input wk-link', readonly: 'readonly', 'aria-label': 'The link to share' });
      var msg = el('p', { class: 'wk-msg', role: 'status' });
      var copy = el('button', { type: 'button', class: 'btn-primary', text: 'Copy the link' });
      var open = el('a', { class: 'btn-quiet', target: '_blank', rel: 'noopener', text: 'Open it to check' });
      var reset = el('button', { type: 'button', class: 'btn-quiet', text: 'Start again' });
      var out = el('div', { class: 'wk-out' }, [summary, linkBox, el('div', { class: 'w-actions' }, [copy, open, reset]), msg]);
      clear(mount);
      W.append(mount, [el('p', { class: 'wk-step', text: '1. Tick what is set. Open a chapter to choose single statements.' }), pick,
        el('p', { class: 'wk-step', text: '2. Add a date and a note if you like.' }), fields,
        el('p', { class: 'wk-step', text: '3. Share the link with the class.' }), out]);
      due.addEventListener('input', update); note.addEventListener('input', update);

      function codes() {
        var list = [];
        chs.forEach(function (ch) {
          if (chosen[ch.c]) { list.push(ch.c); return; }       // a whole chapter covers its statements
          var seen = {};
          (ch.s || []).forEach(function (s) { if (chosen[s[0]] && !seen[s[0]]) { seen[s[0]] = true; list.push(s[0]); } });
        });
        return list;
      }
      function link(list) {
        var base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, '') + 'index.html';
        var q = 'set=' + list.join(',');
        if (/^\d{4}-\d{2}-\d{2}$/.test(due.value)) q += '&due=' + due.value;   // a browser without a date picker may give free text: leave it out
        var n = note.value.replace(/\s+/g, ' ').trim();
        if (n) q += '&note=' + encodeURIComponent(n);
        return base + '?' + q;
      }
      function update() {
        Array.prototype.forEach.call(pick.children, function (det) {
          var whole = !!chosen[det._code], n = det._codes.filter(function (c) { return chosen[c]; }).length;
          det._codes.forEach(function (c) { if (boxes[c]) boxes[c].disabled = whole; });
          det._count.textContent = whole ? 'whole chapter' : n ? n + ' set' : '';
          det.classList.toggle('wk-has', whole || n > 0);
        });
        var list = codes();
        out.hidden = !list.length;
        msg.textContent = '';
        if (!list.length) return;
        summary.textContent = list.length + (list.length === 1 ? ' item: ' : ' items: ') + list.join(', ');
        linkBox.value = link(list);
        open.href = linkBox.value;
      }
      copy.addEventListener('click', function () {
        var shown = function () { linkBox.focus(); linkBox.select(); msg.textContent = 'The link is selected: copy it and paste it where your class will see it.'; };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(linkBox.value).then(function () { msg.textContent = 'Copied. Paste it in your class page, email or message.'; }, shown);
        else shown();
      });
      reset.addEventListener('click', function () {
        Object.keys(chosen).forEach(function (k) { delete chosen[k]; });
        Object.keys(boxes).forEach(function (k) { boxes[k].checked = false; });
        due.value = ''; note.value = '';
        Array.prototype.forEach.call(pick.children, function (det) { det.open = false; });
        update();
        var first = pick.querySelector('summary'); if (first) first.focus();
      });
      update();
    }).catch(function () {
      if (location.protocol !== 'file:') { fail(mount, 'link maker'); return; }
      clear(mount);
      mount.appendChild(el('p', { class: 'widget-fallback', text: 'This copy of the book is open from files, so the link maker cannot load, and a link made here would work only on this computer. Make the link from the published book.' }));
    });
  }

  // ------------------------------------------------------------------ calendar (UNITS-CALENDAR-REDESIGN-BRIEF.md, Part B 5)
  // One page, three views of data/course.json (the department's planner): Week (the default), Month and the
  // whole course. The level setting governs it as it does the home page: at SL no HL-only lesson or event shows.
  // The view and the week or month shown are in the address (#week-2026-12-07, #month-2027-03, #year), so a link
  // or the back button returns to the same place.
  function calendarApp(mount) {
    var KIND = { test: 'test', exam: 'exam', timed: 'timed set', due: 'due', project: 'design project', holiday: 'no school', event: '' };
    var RANK = { exam: 0, test: 1, due: 2, timed: 3, project: 4, event: 5 };
    var DEAD = ['exam', 'test', 'due', 'timed', 'project'];
    var DOW = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    function dow(s) { return (new Date(s + 'T00:00:00Z').getUTCDay() + 6) % 7; }          // Monday 0
    function monday(s) { return addDays(s, -dow(s)); }
    function fmt(s, o) { o = o || {}; o.timeZone = 'UTC'; return new Date(s + 'T00:00:00Z').toLocaleDateString('en-GB', o); }
    function dayLong(s) { return fmt(s, { weekday: 'long', day: 'numeric', month: 'long' }); }
    function dayShort(s) { return fmt(s, { weekday: 'short', day: 'numeric', month: 'short' }); }
    function monthName(ym) { return fmt(ym + '-01', { month: 'long', year: 'numeric' }); }
    function range(a, b) {                       // "7 to 11 December 2026", "28 December 2026 to 1 January 2027"
      var A = new Date(a + 'T00:00:00Z'), B = new Date(b + 'T00:00:00Z');
      if (A.getUTCFullYear() !== B.getUTCFullYear()) return fmt(a, { day: 'numeric', month: 'long', year: 'numeric' }) + ' to ' + fmt(b, { day: 'numeric', month: 'long', year: 'numeric' });
      if (A.getUTCMonth() !== B.getUTCMonth()) return fmt(a, { day: 'numeric', month: 'long' }) + ' to ' + fmt(b, { day: 'numeric', month: 'long', year: 'numeric' });
      return A.getUTCDate() + ' to ' + fmt(b, { day: 'numeric', month: 'long', year: 'numeric' });
    }
    function sl() { return level() === 'SL'; }
    function words(t) { return String(t || '').toLowerCase().replace(/\b[abc]\d\.\d(?:\.\d+)?\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
    function forMe(x) { return !(x && x.level === 'HL' && sl()); }
    function tag(text, kind) {                   // reads "(test)" to a screen reader, not a run-on word
      var t = el('span', { class: 'cal-tag' + (kind ? ' k-' + kind : '') });
      W.append(t, [el('span', { class: 'pg-sr', text: ' (' }), text, el('span', { class: 'pg-sr', text: ')' })]);
      return t;
    }

    Promise.all([fetchJson('data/course.json'), fetchJson('data/chapters.json').catch(function () { return []; })]).then(function (data) {
      var c = data[0] || {}, chs = data[1] || [];
      var chap = {}, stTitle = {};
      chs.forEach(function (x) { chap[x.c] = x; (x.s || []).forEach(function (s) { stTitle[s[0]] = s[1]; }); });
      var units = {}; (c.units || []).forEach(function (u) { units[u.n] = u; });
      var weeks = (c.weeks || []).slice().sort(function (a, b) { return a.start < b.start ? -1 : 1; });
      var events = c.events || [], phases = c.project || [];
      var provFrom = (c.cohort && c.cohort.provisional_from) || '9999';

      // a day's contents: lessons, events, the holiday it falls in. Rebuilt when the level changes.
      var byDate, first, last;
      function index() {
        byDate = {};
        var at = function (d) { return byDate[d] || (byDate[d] = { lessons: [], events: [], off: null }); };
        weeks.forEach(function (w) {
          (w.days || []).filter(forMe).forEach(function (d) { at(d.date).lessons.push({ d: d, w: w }); });
        });
        events.forEach(function (e) {
          if (!forMe(e)) return;
          if (e.kind === 'holiday') {
            for (var d = e.date; d <= (e.end || e.date); d = addDays(d, 1)) {
              var h = at(d);
              h.off = h.off ? (h.off.title === e.title ? h.off : { title: h.off.title + ' and ' + e.title, date: h.off.date, end: e.end || e.date }) : e;
            }
          } else at(e.date).events.push(e);
        });
        Object.keys(byDate).forEach(function (d) { byDate[d].events.sort(function (a, b) { return (RANK[a.kind] || 9) - (RANK[b.kind] || 9); }); });
        first = monday(weeks.length ? weeks[0].start : today());
        var ends = weeks.map(function (w) { return w.end; }).concat(events.map(function (e) { return e.end || e.date; }));
        last = ends.sort().pop() || today();
      }
      index();

      // How much to say about a lesson (the lead, 8 December 2026): in full once taught, this week and next;
      // further ahead only its topic codes, since the plan for later weeks can still change.
      function lastOf(w) { return (w.days || []).reduce(function (e, d) { return d.date > e ? d.date : e; }, w.end); }
      function detailEnd() {
        var mon = monday(today());
        var ws = weeks.filter(function (w) { return (w.days || []).length && lastOf(w) >= mon; });
        return ws.length > 1 ? lastOf(ws[1]) : ws.length ? lastOf(ws[0]) : mon;
      }
      function detailed(d) { return d <= detailEnd(); }

      function weekOf(start) {                 // the course week whose Monday is this one, if any
        for (var i = 0; i < weeks.length; i++) {
          var w = weeks[i], lastDay = (w.days || []).reduce(function (e, d) { return d.date > e ? d.date : e; }, w.end);
          if (monday(w.start) <= start && start <= lastDay && addDays(start, 6) >= w.start) return w;
        }
        return null;
      }
      function unitOn(d) { return (c.units || []).filter(function (u) { return u.start <= d && d <= u.end; })[0] || null; }
      function phaseOn(d) { return phases.filter(function (p) { return p.start <= d && d <= p.end; })[0] || null; }
      function codeLink(code) {
        var ch = chap[code.split('.').slice(0, 2).join('.')];
        if (!ch) return null;
        if (ch.hl && sl()) return null;
        var a = el('a', { class: 'cal-code', href: ch.h + (code.split('.').length > 2 ? '#' + code : ''), text: code });
        a.setAttribute('aria-label', code + ' ' + (stTitle[code] || ch.t));
        return a;
      }
      function dayBody(d) {                    // the list of what is on one day (shared by the week view and the month's day panel)
        var r = byDate[d], box = el('div', { class: 'cal-items' });
        if (!r) return box;
        if (r.off) box.appendChild(el('p', { class: 'cal-off' }, [r.off.title + (r.off.end && r.off.end !== r.off.date ? ', ' + fmt(r.off.date, { day: 'numeric', month: 'short' }) + ' to ' + fmt(r.off.end, { day: 'numeric', month: 'short' }) : ''), tag('no school', 'holiday')]));
        var lessonPs = [];
        r.lessons.forEach(function (x) {
          var p = el('p', { class: 'cal-lesson' + (detailed(d) ? '' : ' is-brief') }, [detailed(d) ? x.d.label : 'Lesson']);
          if (x.d.level === 'HL') p.appendChild(tag('HL'));
          box.appendChild(p);
          lessonPs.push({ p: p, w: words(x.d.label) });
          var links = (x.d.topics || []).map(codeLink).filter(Boolean);
          if (links.length) box.appendChild(el('p', { class: 'cal-codes' }, links));
        });
        r.events.forEach(function (e) {
          var ew = words(e.title);                 // the lesson already says it: keep only its tag on the lesson
          var same = ew.length >= 8 && lessonPs.filter(function (l) { return l.w.length >= 8 && (l.w.indexOf(ew) >= 0 || ew.indexOf(l.w) >= 0); })[0];
          if (same) { if (KIND[e.kind] && !same.p.querySelector('.k-' + e.kind)) same.p.appendChild(tag(KIND[e.kind], e.kind)); return; }
          var p = el('p', { class: 'cal-event k-' + e.kind }, [e.title + (e.end ? ', until ' + dayShort(e.end) : '')]);
          if (KIND[e.kind]) p.appendChild(tag(KIND[e.kind], e.kind));
          if (e.level === 'HL') p.appendChild(tag('HL'));
          box.appendChild(p);
        });
        return box;
      }
      function has(d) { var r = byDate[d]; return !!(r && (r.off || r.lessons.length || r.events.length)); }

      // ---- the frame: view switch, then the view
      var state = { view: 'week', week: null, month: null, pick: null };
      var bar = el('div', { class: 'cal-bar' });
      var seg = el('div', { class: 'pg-seg cal-views', role: 'group', 'aria-label': 'Calendar view' });
      [['week', 'Week'], ['month', 'Month'], ['year', 'Whole course']].forEach(function (v) {
        seg.appendChild(el('button', { type: 'button', 'data-l': v[0], 'aria-pressed': 'false', text: v[1], on: { click: function () { state.view = v[0]; draw(true); } } }));
      });
      var nav = el('div', { class: 'cal-nav' });
      var prev = el('button', { type: 'button', class: 'btn-quiet cal-step', text: '‹' });
      var next = el('button', { type: 'button', class: 'btn-quiet cal-step', text: '›' });
      var now = el('button', { type: 'button', class: 'btn-quiet', text: 'Today' });
      W.append(nav, [prev, now, next]);
      W.append(bar, [seg, nav]);
      var head = el('div', { class: 'cal-head', 'aria-live': 'polite' });
      var body = el('div', { class: 'cal-body' });
      clear(mount); W.append(mount, [bar, head, body]);

      function clampWeek(s) { return s < first ? first : s > monday(last) ? monday(last) : s; }
      function clampMonth(m) { var a = first.slice(0, 7), b = last.slice(0, 7); return m < a ? a : m > b ? b : m; }
      function homeWeek() { var t = today(); return clampWeek(dow(t) >= 5 ? addDays(monday(t), 7) : monday(t)); }   // at the weekend, the week ahead
      function stepMonth(m, n) { var y = +m.slice(0, 4), mo = +m.slice(5, 7) - 1 + n; y += Math.floor(mo / 12); mo = ((mo % 12) + 12) % 12; return y + '-' + pad(mo + 1); }
      prev.addEventListener('click', function () { if (state.view === 'week') state.week = clampWeek(addDays(state.week, -7)); else state.month = clampMonth(stepMonth(state.month, -1)); state.pick = null; draw(); });
      next.addEventListener('click', function () { if (state.view === 'week') state.week = clampWeek(addDays(state.week, 7)); else state.month = clampMonth(stepMonth(state.month, 1)); state.pick = null; draw(); });
      now.addEventListener('click', function () { state.week = homeWeek(); state.month = clampMonth(today().slice(0, 7)); state.pick = null; draw(); });

      function readHash() {
        var h = location.hash.slice(1), m;
        if ((m = /^week-(\d{4}-\d{2}-\d{2})$/.exec(h))) { state.view = 'week'; state.week = clampWeek(monday(m[1])); }
        else if ((m = /^month-(\d{4}-\d{2})$/.exec(h))) { state.view = 'month'; state.month = clampMonth(m[1]); }
        else if (h === 'year') state.view = 'year';
        else if (h === 'month') state.view = 'month';
        if (!state.week) state.week = homeWeek();
        if (!state.month) state.month = clampMonth(today().slice(0, 7));
      }
      function writeHash() {
        var h = state.view === 'week' ? 'week-' + state.week : state.view === 'month' ? 'month-' + state.month : 'year';
        if (location.hash.slice(1) !== h) { try { history.replaceState(null, '', '#' + h); } catch (e) { /* ignore */ } }
      }

      function draw(focusView) {
        Array.prototype.forEach.call(seg.children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-l') === state.view)); });
        nav.hidden = state.view === 'year';
        prev.setAttribute('aria-label', state.view === 'week' ? 'Previous week' : 'Previous month');
        next.setAttribute('aria-label', state.view === 'week' ? 'Next week' : 'Next month');
        clear(head); clear(body);
        mount.setAttribute('data-view', state.view);
        if (state.view === 'week') drawWeek(); else if (state.view === 'month') drawMonth(); else drawYear();
        prev.disabled = state.view === 'week' ? state.week <= first : state.month <= first.slice(0, 7);
        next.disabled = state.view === 'week' ? state.week >= monday(last) : state.month >= last.slice(0, 7);
        writeHash();
        if (focusView) { var b = seg.querySelector('[aria-pressed="true"]'); if (b) b.focus(); }
      }

      // ---- week: Monday to Friday (and a weekend day that has something), then what comes after
      function drawWeek() {
        var s = state.week, e = addDays(s, 6), w = weekOf(s), T = today();
        var u = w && units[w.unit];
        head.appendChild(el('h3', { class: 'cal-title', text: (w ? 'Week ' + w.n + (w.year === 2 ? ', Year 2' : '') + ' · ' : '') + range(s, addDays(s, 4)) }));
        var sub = [];
        if (u) sub.push('Unit ' + u.n + ' · ' + u.title);
        else if (w && w.block) sub.push(w.block);
        var ph = phaseOn(addDays(s, 2));
        if (ph) sub.push('Design project: ' + ph.phase.replace(/^[0IVX]+ · /, '') + ' (until ' + fmt(ph.end, { day: 'numeric', month: 'short' }) + ')');
        if (sub.length) head.appendChild(el('p', { class: 'cal-sub', text: sub.join(' · ') }));
        if (w && w.sl && sl()) head.appendChild(el('p', { class: 'cal-sub', text: 'For SL: ' + w.sl + '.' }));
        if ((w && w.provisional) || s >= provFrom) head.appendChild(el('p', { class: 'cal-prov', text: 'Provisional dates: they may move when next year’s calendar is set.' }));
        var list = el('ol', { class: 'cal-week' }), any = false;
        for (var i = 0; i < 7; i++) {
          var d = addDays(s, i);
          if (i >= 5 && !has(d)) continue;
          var li = el('li', { class: 'cal-day' + (d === T ? ' is-today' : '') + (byDate[d] && byDate[d].off ? ' is-off' : '') });
          li.appendChild(el('p', { class: 'cal-date' }, [d === T ? el('strong', { text: 'Today' }) : null, d === T ? ' · ' : '', DOW[i] + ' ' + fmt(d, { day: 'numeric' })]));
          if (has(d)) { li.appendChild(dayBody(d)); any = true; }
          else li.appendChild(el('p', { class: 'cal-none', text: 'No DT lesson listed' }));
          list.appendChild(li);
        }
        if (any && !detailed(s)) head.appendChild(el('p', { class: 'cal-sub', text: 'Each lesson’s details appear the week before it; the codes show what it covers.' }));
        if (!any && w && (w.summary || (w.topics || []).length)) {
          if (w.summary && detailed(s)) body.appendChild(el('p', { class: 'cal-summary', text: w.summary }));
          else if ((w.topics || []).length) body.appendChild(el('p', { class: 'cal-summary', text: 'Topics planned for this week:' }));
          var links = (w.topics || []).map(codeLink).filter(Boolean);
          if (links.length) body.appendChild(el('p', { class: 'cal-codes' }, links));
        }
        body.appendChild(list);
        // what comes after this week: the next four dated deadlines
        var after = events.filter(function (x) { return x.date > e && DEAD.indexOf(x.kind) >= 0 && forMe(x); })
          .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : (RANK[a.kind] || 9) - (RANK[b.kind] || 9); }).slice(0, 4);
        if (after.length) {
          var box = el('section', { class: 'cal-after', 'aria-labelledby': 'cal-after-h' });
          box.appendChild(el('h3', { class: 'cal-kick', id: 'cal-after-h', text: 'After this week' }));
          var ul = el('ul', { class: 'cal-list' });
          after.forEach(function (x) {
            var li = el('li', null, [el('span', { class: 'cal-when', text: dayShort(x.date) }), el('span', null, [x.title, KIND[x.kind] ? tag(KIND[x.kind], x.kind) : null, x.level === 'HL' ? tag('HL') : null])]);
            ul.appendChild(li);
          });
          box.appendChild(ul);
          body.appendChild(box);
        }
      }

      // ---- month: a grid from Monday, each day a button; the chosen day's detail below, then the month's key dates
      function drawMonth() {
        var m = state.month, T = today(), firstDay = m + '-01';
        var lastDay = addDays(stepMonth(m, 1) + '-01', -1);
        head.appendChild(el('h3', { class: 'cal-title', text: monthName(m) }));
        var units_ = (c.units || []).filter(function (u) { return u.start <= lastDay && u.end >= firstDay; });
        if (units_.length) head.appendChild(el('p', { class: 'cal-sub', text: units_.map(function (u) { return 'Unit ' + u.n + ' · ' + u.title; }).join('; ') }));
        if (lastDay >= provFrom) head.appendChild(el('p', { class: 'cal-prov', text: 'Provisional dates: they may move when next year’s calendar is set.' }));
        if (!state.pick || state.pick.slice(0, 7) !== m) {
          state.pick = T.slice(0, 7) === m ? T : null;
          for (var d0 = firstDay; !state.pick && d0 <= lastDay; d0 = addDays(d0, 1)) if (has(d0) && !(byDate[d0].off && !byDate[d0].lessons.length && !byDate[d0].events.length && d0 !== firstDay)) state.pick = d0;
          state.pick = state.pick || firstDay;
        }
        var grid = el('div', { class: 'cal-grid', role: 'group', 'aria-label': monthName(m) });
        DOW.forEach(function (n) { grid.appendChild(el('span', { class: 'cal-dow', 'aria-hidden': 'true', text: n })); });
        for (var k = 0; k < dow(firstDay); k++) grid.appendChild(el('span', { class: 'cal-blank', 'aria-hidden': 'true' }));
        var panel = el('section', { class: 'cal-panel', 'aria-live': 'polite' });
        var cells = [];
        function showDay(d) {
          clear(panel);
          panel.appendChild(el('h4', { class: 'cal-kick', text: d === T ? 'Today · ' + dayLong(d) : dayLong(d) }));
          if (has(d)) panel.appendChild(dayBody(d));
          else panel.appendChild(el('p', { class: 'cal-none', text: dow(d) >= 5 ? 'Weekend.' : 'No DT lesson listed.' }));
          cells.forEach(function (b) { b.setAttribute('aria-pressed', String(b._d === d)); });
        }
        for (var d = firstDay; d <= lastDay; d = addDays(d, 1)) {
          var r = byDate[d], marks = el('span', { class: 'cal-marks', 'aria-hidden': 'true' }), said = [];
          if (r && r.off) { marks.appendChild(el('span', { class: 'cal-chip k-holiday', 'data-t': r.off.title })); said.push(r.off.title + ', no school'); }
          if (r && r.lessons.length) { marks.appendChild(el('span', { class: 'cal-chip k-lesson', 'data-t': r.lessons.length > 1 ? r.lessons.length + ' lessons' : 'Lesson' })); said.push(r.lessons.length > 1 ? r.lessons.length + ' lessons' : 'a lesson'); }
          if (r) r.events.forEach(function (e) { marks.appendChild(el('span', { class: 'cal-chip k-' + e.kind, 'data-t': e.title })); said.push(e.title + (KIND[e.kind] ? ' (' + KIND[e.kind] + ')' : '')); });
          var b = el('button', { type: 'button', class: 'cal-cell' + (d === T ? ' is-today' : '') + (dow(d) >= 5 ? ' is-weekend' : '') + (r && r.off ? ' is-off' : ''), 'aria-pressed': 'false' },
            [el('span', { class: 'cal-num', text: String(+d.slice(8)) }), marks]);
          b.setAttribute('aria-label', dayLong(d) + (d === T ? ', today' : '') + (said.length ? ': ' + said.join('; ') : ': nothing listed'));
          b._d = d;
          b.addEventListener('click', (function (dd) { return function () { state.pick = dd; showDay(dd); }; })(d));
          cells.push(b); grid.appendChild(b);
        }
        body.appendChild(grid);
        body.appendChild(panel);
        showDay(state.pick);
        // the month's key dates, as a list (the whole month at a glance on a phone, and in print)
        var key = events.filter(function (x) { return forMe(x) && (x.end || x.date) >= firstDay && x.date <= lastDay && x.kind !== 'event'; })
          .sort(function (a, b) { return a.date < b.date ? -1 : 1; });
        if (key.length) {
          var sec = el('section', { class: 'cal-after', 'aria-labelledby': 'cal-key-h' });
          sec.appendChild(el('h3', { class: 'cal-kick', id: 'cal-key-h', text: 'Key dates in ' + fmt(firstDay, { month: 'long' }) }));
          var ul = el('ul', { class: 'cal-list' });
          key.forEach(function (x) {
            ul.appendChild(el('li', null, [el('span', { class: 'cal-when', text: x.end && x.end !== x.date ? fmt(x.date, { day: 'numeric', month: 'short' }) + ' to ' + fmt(x.end, { day: 'numeric', month: 'short' }) : dayShort(x.date) }),
              el('span', null, [x.title, KIND[x.kind] ? tag(KIND[x.kind], x.kind) : null, x.level === 'HL' ? tag('HL') : null])]));
          });
          sec.appendChild(ul);
          body.appendChild(sec);
        }
      }

      // ---- the whole course: a two-year strip with a "now" marker, the units, the design project, then month by month
      function drawYear() {
        var T = today();
        head.appendChild(el('h3', { class: 'cal-title', text: 'The whole course' }));
        head.appendChild(el('p', { class: 'cal-sub', text: range(weeks.length ? weeks[0].start : first, last) + (c.cohort && c.cohort.exams ? ' · IB exams ' + c.cohort.exams : '') }));
        var months = [];
        for (var m = first.slice(0, 7); m <= last.slice(0, 7); m = stepMonth(m, 1)) months.push(m);
        var strip = el('div', { class: 'cal-strip', role: 'img' });
        var nowM = T.slice(0, 7), stripSaid = [];
        months.forEach(function (mm) {
          var u = unitOn(mm + '-15') || (c.units || []).filter(function (x) { return x.start.slice(0, 7) === mm; })[0];
          var cell = el('span', { class: 'cal-sm' + (u ? ' u' + u.n : '') + (mm === nowM ? ' is-now' : '') + (mm + '-01' >= provFrom ? ' is-prov' : '') });
          cell.appendChild(el('span', { class: 'cal-sm-m', text: fmt(mm + '-01', { month: 'narrow' }) }));
          var starts = (c.units || []).filter(function (x) { return x.start.slice(0, 7) === mm; })[0];
          if (starts) cell.appendChild(el('span', { class: 'cal-sm-u', text: String(starts.n) }));
          strip.appendChild(cell);
        });
        var nowUnit = unitOn(T);
        strip.setAttribute('aria-label', 'The course from ' + monthName(months[0]) + ' to ' + monthName(months[months.length - 1]) + (nowM >= months[0] && nowM <= months[months.length - 1] ? '; now ' + monthName(nowM) + (nowUnit ? ', Unit ' + nowUnit.n : '') : ''));
        body.appendChild(strip);

        var us = el('section', { class: 'cal-units', 'aria-labelledby': 'cal-u-h' });
        us.appendChild(el('h3', { class: 'cal-kick', id: 'cal-u-h', text: 'Units' }));
        var ul = el('ul', { class: 'cal-list cal-ulist' });
        (c.units || []).forEach(function (u) {
          var topics = (u.topics || []).map(codeLink).filter(Boolean);
          var state_ = T > u.end ? 'done' : T >= u.start ? 'now' : '';
          ul.appendChild(el('li', { class: 'u' + u.n + (state_ ? ' is-' + state_ : '') }, [
            el('span', { class: 'cal-when', text: range(u.start, u.end) }),
            el('span', null, [el('strong', { text: 'Unit ' + u.n + ' · ' + u.title }), state_ === 'now' ? tag('now', 'now') : null, u.provisional ? tag('provisional') : null,
              topics.length ? el('span', { class: 'cal-codes' }, topics) : null])]));
        });
        us.appendChild(ul);
        body.appendChild(us);

        if (phases.length) {
          var ps = el('section', { class: 'cal-units', 'aria-labelledby': 'cal-p-h' });
          ps.appendChild(el('h3', { class: 'cal-kick', id: 'cal-p-h', text: 'Design project (IA)' }));
          var pl = el('ul', { class: 'cal-list' });
          phases.forEach(function (p) {
            pl.appendChild(el('li', { class: T >= p.start && T <= p.end ? 'is-now' : '' }, [el('span', { class: 'cal-when', text: range(p.start, p.end) }),
              el('span', null, [p.phase + (p.criterion ? ' · criterion ' + p.criterion : ''), T >= p.start && T <= p.end ? tag('now', 'now') : null, p.provisional ? tag('provisional') : null])]));
          });
          ps.appendChild(pl);
          body.appendChild(ps);
        }

        var ms = el('section', { class: 'cal-months', 'aria-labelledby': 'cal-m-h' });
        ms.appendChild(el('h3', { class: 'cal-kick', id: 'cal-m-h', text: 'Month by month' }));
        months.forEach(function (mm) {
          var a = mm + '-01', z = addDays(stepMonth(mm, 1) + '-01', -1);
          var key = events.filter(function (x) { return forMe(x) && x.date >= a && x.date <= z && x.kind !== 'event'; }).sort(function (p, q) { return p.date < q.date ? -1 : 1; });
          var row = el('div', { class: 'cal-mrow' + (mm === nowM ? ' is-now' : '') });
          var btn = el('button', { type: 'button', class: 'cal-mname', text: monthName(mm) });
          btn.addEventListener('click', function () { state.view = 'month'; state.month = mm; state.pick = null; draw(); window.scrollTo(0, mount.offsetTop - 80); });
          row.appendChild(btn);
          if (mm === nowM) row.appendChild(tag('now', 'now'));
          var inner = el('ul', { class: 'cal-list' });
          key.forEach(function (x) {
            inner.appendChild(el('li', null, [el('span', { class: 'cal-when', text: x.end && x.end !== x.date ? fmt(x.date, { day: 'numeric' }) + '–' + fmt(x.end, { day: 'numeric', month: 'short' }) : fmt(x.date, { weekday: 'short', day: 'numeric' }) }),
              el('span', null, [x.title, KIND[x.kind] ? tag(KIND[x.kind], x.kind) : null, x.level === 'HL' ? tag('HL') : null])]));
          });
          if (!key.length) inner.appendChild(el('li', { class: 'cal-none' }, [el('span', { class: 'cal-when', text: '' }), el('span', { text: 'No tests or deadlines listed' })]));
          row.appendChild(inner);
          ms.appendChild(row);
        });
        body.appendChild(ms);
      }

      readHash();
      draw();
      window.addEventListener('hashchange', function () { readHash(); draw(); });
      window.addEventListener('dt-levelchange', function () { index(); draw(); });
    }).catch(function () { fail(mount, 'calendar'); });
  }

  function init() {
    var m;
    if ((m = document.getElementById('week-app'))) weekLink(m);
    if ((m = document.getElementById('teacher-app'))) teacher(m);
    if ((m = document.getElementById('check-app'))) checkApp(m);
    if ((m = document.getElementById('calendar-app'))) calendarApp(m);
    if ((m = document.getElementById('flashcards-app'))) flashcards(m);
    if ((m = document.getElementById('practice-app'))) practice(m);
    if ((m = document.getElementById('papers-app'))) papers(m);
    if ((m = document.getElementById('search-app'))) search(m);
    if (document.querySelector('.syl-map')) mapMarks();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
