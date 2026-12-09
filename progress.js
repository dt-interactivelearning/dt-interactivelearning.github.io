/* Study progress for the textbook.

   A student can mark each chapter Not started, Studied or Confident, and tick off each section
   of it (every "##" section except Teacher's notes; ticking them all marks the chapter Studied).
   The mark shows on the chapter's tile on the course map (a dimension line filling as sections are
   ticked), and in the chapter's title block. The home page holds the level switch and the backup.

   Everything is saved in this browser only (localStorage). Nothing is sent anywhere, and nobody
   else can see it. A progress code (Copy / Load on the home page) carries it between devices.

   The page tells this script what to track: every course-map tile with a data-code attribute is a
   chapter (.book-nav a[data-code]), and every <section data-tick="1"> on a chapter page is a tickable
   section. Every tile with data-c (the unit view repeats a chapter) shows that chapter's mark. */
(() => {
  'use strict';

  const KEY = 'dt-textbook-progress';
  const EXPORT_PREFIX = 'DTBOOK2.';                 // DTBOOK2 carries progress and quick-check results
  const IMPORT_PREFIXES = ['DTBOOK2.', 'DTBOOK1.', 'IBDT1.'];   // older codes carry progress only
  const LABELS = ['Not started', 'Studied', 'Confident'];

  const CODE_RE = /^[A-Z]\d+\.\d+$/;
  const KEY_RE = /^[a-z0-9-]{1,60}$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

  // ---------------------------------------------------------------- saved state
  // { v, level: 'SL' | 'HL', topics: { 'A1.1': { s: 1|2, d: 'YYYY-MM-DD', x: ['key-concepts', …], n: 4 } } }
  // s/d: chapter mark and the day it was set.  x/n: sections ticked, and how many the chapter has.

  let state = fresh();
  let canSave = true;
  let autoStudied = false;   // the last tick on this visit completed the chapter

  function fresh() { return { v: 1, level: 'HL', topics: {} }; }

  function sanitize(raw) {
    if (!raw || typeof raw !== 'object' || !raw.topics || typeof raw.topics !== 'object') return null;
    const out = fresh();
    out.level = raw.level === 'SL' ? 'SL' : 'HL';
    for (const code of Object.keys(raw.topics)) {
      const t = raw.topics[code];
      if (!CODE_RE.test(code) || !t || typeof t !== 'object') continue;
      const entry = {};
      if (t.s === 1 || t.s === 2) {
        entry.s = t.s;
        entry.d = DAY_RE.test(t.d) ? t.d : today();
      }
      const ticked = Array.isArray(t.x) ? t.x.filter((k) => typeof k === 'string' && KEY_RE.test(k)) : [];
      if (ticked.length) {
        entry.x = ticked;
        entry.n = Math.max(ticked.length, Math.min(50, t.n | 0));
      }
      if (entry.s || entry.x) out.topics[code] = entry;
    }
    return out;
  }

  function load() {
    try {
      const raw = window.localStorage.getItem(KEY);
      state = (raw && sanitize(JSON.parse(raw))) || fresh();
    } catch (err) {
      canSave = false;
    }
  }

  function save() {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(state));
      canSave = true;
    } catch (err) {
      canSave = false;
    }
  }

  const topic = (code) => state.topics[code] || {};
  const statusOf = (code) => topic(code).s || 0;
  const dateOf = (code) => topic(code).d || null;
  const tickedOf = (code) => topic(code).x || [];
  const countOf = (code) => topic(code).n || 0;

  function entry(code) { return state.topics[code] || (state.topics[code] = {}); }
  function tidy(code) { const t = state.topics[code]; if (t && !t.s && !t.x) delete state.topics[code]; }

  function setStatus(code, s) {
    const t = entry(code);
    if (s) { t.s = s; t.d = today(); } else { delete t.s; delete t.d; }
    autoStudied = false;
    tidy(code);
    save();
    render();
  }

  // the sections on show: a chapter's essentials view hides Case studies, which the student cannot tick there
  const shown = () => sections.filter((sec) => sec.el.getClientRects().length > 0);

  function toggleSection(key) {
    const t = entry(here.code);
    const keys = sections.map((sec) => sec.key);
    const ticked = (t.x || []).filter((k) => keys.includes(k));   // forget sections that were renamed
    const i = ticked.indexOf(key);
    if (i >= 0) ticked.splice(i, 1); else ticked.push(key);
    if (ticked.length) { t.x = ticked; t.n = sections.length; } else { delete t.x; delete t.n; }
    autoStudied = false;
    const visible = shown();
    if (!t.s && visible.length && visible.every((sec) => ticked.includes(sec.key))) { t.s = 1; t.d = today(); autoStudied = true; }
    tidy(here.code);
    save();
    render();
  }

  // ---------------------------------------------------------------- dates (local calendar days)

  const pad = (n) => (n < 10 ? '0' : '') + n;
  function today() { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }
  function parseDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
  function daysSince(s) { return Math.round((parseDay(today()) - parseDay(s)) / 86400000); }
  function ago(s) { const n = daysSince(s); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; }
  function niceDate(s) { return parseDay(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }

  // ---------------------------------------------------------------- what the page says to track

  const book = document.querySelector('.book');
  const pageKind = book ? book.dataset.page : '';
  const topics = [];
  let here = null;
  let sections = [];
  let dim = null;
  let summary = null;
  const cards = [];

  const STRAND_NAMES = { A: 'Design in theory', B: 'Design in practice', C: 'Design in context' };

  function readTopics() {
    document.querySelectorAll('.book-nav a[data-code]').forEach((a) => {
      const letter = a.dataset.strand || a.dataset.code.charAt(0);
      const t = {
        code: a.dataset.code,
        title: a.dataset.title || a.textContent.trim(),
        hl: a.dataset.hl === '1',
        href: a.getAttribute('href'),
        group: letter,
        groupLetter: letter,
        groupName: STRAND_NAMES[letter] || '',
        link: a,
        tiles: [],
        dots: [],
        part: null,
      };
      topics.push(t);
      if (a.getAttribute('aria-current') === 'page') here = t;
    });
  }

  const counted = () => topics.filter((t) => state.level === 'HL' || !t.hl);

  function stats(list) {
    let studied = 0, confident = 0;
    for (const t of list) {
      const s = statusOf(t.code);
      if (s >= 1) studied++;
      if (s === 2) confident++;
    }
    return { total: list.length, studied, confident };
  }

  // ---------------------------------------------------------------- small builders

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function makeDot(s, spoken) {
    const d = el('span', 'pg-dot');
    d.setAttribute('aria-hidden', spoken ? 'false' : 'true');
    if (spoken) d.appendChild(el('span', 'pg-sr'));
    setDot(d, s);
    return d;
  }

  function setDot(d, s) {
    d.setAttribute('data-s', s);
    d.title = LABELS[s];
    if (d.firstChild) d.firstChild.textContent = ` (${LABELS[s]})`;
  }

  function button(cls, text, onClick) {
    const b = el('button', cls, text);
    b.type = 'button';
    b.addEventListener('click', onClick);
    return b;
  }

  // An inline "Are you sure?" that replaces the button, since dialogs are not available everywhere.
  function confirmInline(btn, question, onYes) {
    const box = el('span', 'pg-confirm');
    box.appendChild(el('span', null, question));
    const yes = button('pg-btn pg-danger', 'Yes', () => { box.replaceWith(btn); onYes(); });
    const no = button('pg-btn', 'Cancel', () => { box.replaceWith(btn); btn.focus(); });
    box.appendChild(yes);
    box.appendChild(no);
    btn.replaceWith(box);
    yes.focus();
  }

  // ---------------------------------------------------------------- the course map: each tile shows its chapter's mark

  function buildTiles() {
    for (const t of topics) {
      document.querySelectorAll(`.map-tile[data-c="${t.code}"]`).forEach((tile) => {
        const meta = tile.querySelector('.mt-meta');
        const state = el('span', 'mt-state');
        state.setAttribute('aria-hidden', 'true');
        if (meta) meta.appendChild(state);
        const sr = el('span', 'pg-sr');
        tile.appendChild(sr);
        t.tiles.push({ tile, state, sr });
      });
    }
  }

  function renderTiles(t) {
    const s = statusOf(t.code);
    const done = tickedOf(t.code).length, n = countOf(t.code);
    const frac = s >= 1 ? 1 : (n ? Math.min(1, done / n) : 0);
    for (const x of t.tiles) {
      x.tile.setAttribute('data-s', s);
      x.tile.style.setProperty('--p', `${Math.round(frac * 100)}%`);
      x.state.textContent = s === 2 ? 'Confident' : s === 1 ? 'Studied' : (done ? `${done}/${n}` : '');
      x.sr.textContent = s ? ` (${LABELS[s]})` : (done ? ` (${done} of ${n} sections ticked)` : '');
    }
  }

  // ---------------------------------------------------------------- chapter page: marks and ticks

  function buildCard(label, where, extraClass) {
    const box = el('div', 'pg-card' + (extraClass ? ` ${extraClass}` : ''));
    box.setAttribute('role', 'group');
    box.setAttribute('aria-label', `Your progress on ${here.code}`);
    box.appendChild(el('span', 'pg-label', label));
    const seg = el('div', 'pg-seg');
    [0, 1, 2].forEach((s) => {
      const b = button(null, null, () => setStatus(here.code, s));
      b.setAttribute('data-s', s);
      b.appendChild(makeDot(s, false));
      b.appendChild(document.createTextNode(LABELS[s]));
      seg.appendChild(b);
    });
    box.appendChild(seg);
    const note = el('p', 'pg-note');
    note.setAttribute('aria-live', 'polite');
    box.appendChild(note);
    where(box);
    cards.push({ seg, note });
  }

  function buildCards() {
    const head = document.querySelector('main .chapter-head');
    if (!head) return;
    // the title block's dimension line: how much of the chapter is ticked
    dim = document.getElementById('tb-dim');
    if (dim) {
      dim.appendChild(el('span', 'dim-label', 'Progress'));
      const line = el('span', 'dim-line'); line.setAttribute('aria-hidden', 'true'); line.appendChild(el('i'));
      dim.appendChild(line);
      const link = el('a', 'dim-text');
      link.href = '#finished';
      dim.appendChild(link);
      dim.hidden = false;
    } else buildCard('Your progress', (box) => head.after(box));
    const pager = document.querySelector('main .pager') || document.querySelector('main .book-footer');
    if (pager) buildCard('Finished this chapter?', (box) => { box.id = 'finished'; pager.before(box); }, 'pg-end');
  }

  function buildSections() {
    document.querySelectorAll('main section[data-tick="1"]').forEach((sec) => {
      const key = sec.dataset.section;
      const head = sec.querySelector('.section-head');
      const h2 = head && head.querySelector('h2');
      if (!key || !KEY_RE.test(key) || !head || !h2) return;
      const title = h2.textContent.replace(/\s+/g, ' ').trim();
      // the visible words come first in the button's name ("Mark done: Glossary"), as WCAG 2.5.3 asks
      const make = () => {
        const b = button('pg-tick', null, () => toggleSection(key));
        b.appendChild(el('span', 'pg-box'));
        b.appendChild(el('span', 'pg-tick-text'));
        b.appendChild(el('span', 'pg-sr', `: ${title}`));
        return b;
      };
      const btns = [make()];
      head.appendChild(btns[0]);
      // a long section (Key concepts holds every statement) gets the same tick again at its end
      if (sec.querySelectorAll('h3.stmt').length >= 3) {
        const end = el('p', 'pg-tick-end');
        btns.push(make());
        end.appendChild(btns[1]);
        sec.appendChild(end);
      }
      sections.push({ key, btns, el: sec });
    });
  }

  function cardNote() {
    if (!canSave) return 'This browser is not letting the page save, so your marks will be lost when you close it.';
    const s = statusOf(here.code), d = dateOf(here.code);
    const vis = shown(), hidden = sections.length - vis.length;
    const done = tickedOf(here.code).filter((k) => vis.some((sec) => sec.key === k)).length, total = vis.length;
    const part = total ? `${done} of ${total} sections ticked. ` : '';
    let text;
    if (s === 0) {
      text = done
        ? `${part}Tick the rest as you finish them and the chapter is marked Studied.`
        : 'Tick each section as you finish it, or mark the whole chapter Studied. Saved in this browser only.';
    } else if (s === 1) {
      text = (autoStudied ? 'Every section ticked, so the chapter is marked Studied. ' : `Studied ${ago(d)}. ${part}`)
        + 'Mark it Confident once you can answer Check your understanding without opening the model answers.';
    } else {
      text = `Confident since ${niceDate(d)}. Come back to its quick checks now and then: confidence fades.`;
    }
    if (hidden && s === 0) text += ' The essentials view hides the case studies, so ticking the sections shown here marks the chapter Studied.';
    if (here.hl && state.level === 'SL') text += ' This is an HL chapter, so it is not counted in your SL progress.';
    return text;
  }

  // ---------------------------------------------------------------- home page: level and backup (the map shows the rest)

  function buildSummary() {
    const host = document.getElementById('pg-settings');
    if (!host) return;
    summary = el('div', 'pg-settings');
    summary.id = 'progress';
    const levelWrap = el('div', 'pg-level-wrap pg-head');
    levelWrap.appendChild(el('span', 'pg-label', 'Your level'));
    const levels = el('div', 'pg-seg');
    levels.setAttribute('role', 'group');
    levels.setAttribute('aria-label', 'Your level');
    for (const l of ['SL', 'HL']) {
      const b = button(null, l === 'SL' ? 'Standard (SL)' : 'Higher (HL)', () => { state.level = l; save(); render(); });
      b.setAttribute('data-l', l);
      levels.appendChild(b);
    }
    levelWrap.appendChild(levels);
    summary.appendChild(levelWrap);
    const count = el('p', 'pg-count'); count.setAttribute('aria-live', 'polite');
    summary.appendChild(count);
    summary.appendChild(buildBackup());
    host.appendChild(summary);
  }

  // a dot beside each chapter in a contents list or the syllabus map, with "2/4 sections" while part-done
  function decorateLinks() {
    for (const t of topics) {
      document.querySelectorAll('#contents a[data-code]').forEach((a) => {
        if (a.dataset.code !== t.code) return;
        const d = makeDot(0, true);
        const part = el('span', 'pg-part');
        a.after(d, part);
        t.dots.push(d);
        t.part = part;
      });
    }
  }

  function renderSummary(st) {
    summary.querySelectorAll('button[data-l]').forEach((b) => {
      b.setAttribute('aria-pressed', !isNew() && b.dataset.l === state.level ? 'true' : 'false');
    });
    summary.querySelector('.pg-count').textContent = isNew()
      ? 'Not chosen yet: until you choose, the map shows every chapter.'
      : state.level === 'SL'
        ? `Saved: standard level. The map shows the ${st.total} chapters SL students study; HL-only chapters are hidden.`
        : `Saved: higher level. The map shows all ${st.total} chapters; the ones marked HL are for higher level only.`;
  }

  // ---------------------------------------------------------------- moving progress between devices

  function checksRaw() { try { return JSON.parse(window.localStorage.getItem('dt-textbook-checks') || '{}'); } catch (err) { return {}; } }
  function readJson(key, fallback) { try { return JSON.parse(window.localStorage.getItem(key)) || fallback; } catch (err) { return fallback; } }
  function writeJson(key, v) { try { window.localStorage.setItem(key, JSON.stringify(v)); } catch (err) { /* ignore */ } }
  // The book does not ask for or keep a student's name or class (decided 26 November 2026): the student sends
  // the file, so the teacher knows whose it is. A name saved by an earlier version is removed.
  try { window.localStorage.removeItem('dt-textbook-me'); } catch (err) { /* ignore */ }
  function cardSummary() {
    const cards = readJson('dt-textbook-cards', {}); let seen = 0, known = 0;
    Object.keys(cards).forEach((k) => { seen++; if ((cards[k].box || 0) >= 2) known++; });
    return { seen, known };
  }
  // Tool use and product-analysis results, in the compact form a code carries (docs/briefs/TOOL-USE-BRIEF.md):
  // tl { tool: [visits] or [visits, right, total] }; pa [[day, product, level, scored, available, {chapter: [s, a]}], …]
  const TOOL_RE = /^[a-z0-9-]{1,60}$/, PROD_RE = /^[a-z0-9-]{1,30}$/, CH_RE = /^[A-C]\d\.\d$/;
  const int = (v, lo, hi) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
  function cleanTools(tl) {
    const out = {};
    if (!tl || typeof tl !== 'object' || Array.isArray(tl)) return out;
    for (const k of Object.keys(tl).slice(0, 400)) {
      const v = tl[k];
      if (!TOOL_RE.test(k) || !Array.isArray(v)) continue;
      const n = int(v[0], 1, 99999);
      if (n === null) continue;
      const r = v.length >= 3 ? int(v[1], 0, 1000) : null, t = v.length >= 3 ? int(v[2], 1, 1000) : null;
      out[k] = r !== null && t !== null && r <= t ? [n, r, t] : [n];
    }
    return out;
  }
  const realDay = (s) => { if (!DAY_RE.test(s)) return false; const d = parseDay(s); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` === s; };
  function cleanPa(pa) {
    if (!Array.isArray(pa)) return [];
    return pa.slice(-40).map((x) => {
      if (!Array.isArray(x) || !realDay(x[0]) || !PROD_RE.test(String(x[1]))) return null;
      const m = int(x[4], 1, 200), sc = int(x[3], 0, 200);
      if (m === null || sc === null || sc > m) return null;
      const k = {};
      const raw = x[5] && typeof x[5] === 'object' ? x[5] : {};
      for (const c of Object.keys(raw)) {
        const v = raw[c];
        const a = Array.isArray(v) ? int(v[0], 0, 200) : null, b = Array.isArray(v) ? int(v[1], 1, 200) : null;
        if (CH_RE.test(c) && a !== null && b !== null && a <= b) k[c] = [a, b];
      }
      const ks = Object.values(k).reduce((t, v) => [t[0] + v[0], t[1] + v[1]], [0, 0]);
      return [x[0], String(x[1]), x[2] === 'SL' ? 'SL' : 'HL', sc, m, ks[0] <= sc && ks[1] <= m ? k : {}];   // chapter marks that exceed the total are dropped
    }).filter(Boolean);
  }
  function toolsForCode() {
    const raw = readJson('dt-textbook-tools', {}), out = {};
    if (raw && typeof raw === 'object') Object.keys(raw).forEach((k) => { const r = raw[k] || {}; if (r.n) out[k] = r.t ? [r.n, r.r || 0, r.t] : [r.n]; });
    return cleanTools(out);
  }
  function paForCode() {
    const raw = readJson('dt-textbook-pa', []);
    return cleanPa((Array.isArray(raw) ? raw : []).slice(-20).map((r) => [r.d, r.p, r.l, r.s, r.m, r.k]));
  }
  function writeTools(tl) {
    const out = {};
    Object.keys(tl).forEach((k) => { const v = tl[k]; out[k] = v.length === 3 ? { n: v[0], r: v[1], t: v[2] } : { n: v[0] }; });
    writeJson('dt-textbook-tools', out);
  }
  // Practice papers: pp { r: [[day, 'p1'|'p2', level, full 1|0, scored, available, minutes, {chapter: [s, a]}, [product ids]], …]
  //   (last 10), st: { statement: [right, asked] } summed over the Paper 1 answers among them, sn: [question ids met] (last 300) }
  // A device restored from a code keeps the code's st as st0 until the papers it came from have left the last 10.
  const STMT_RE = /^[A-C]\d\.\d\.\d{1,2}$/, QID_RE = /^[A-C]\d\.\d:[qb]\d{1,3}$/;
  function cleanMarks(raw, re, cap) {
    const k = {};
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return k;
    for (const c of Object.keys(raw).slice(0, 200)) {
      const v = raw[c], a = Array.isArray(v) ? int(v[0], 0, cap) : null, b = Array.isArray(v) ? int(v[1], 1, cap) : null;
      if (re.test(c) && a !== null && b !== null && a <= b) k[c] = [a, b];
    }
    return k;
  }
  function cleanPp(pp) {
    if (!pp || typeof pp !== 'object' || Array.isArray(pp)) return null;
    const r = (Array.isArray(pp.r) ? pp.r : []).slice(-10).map((x) => {
      if (!Array.isArray(x) || !realDay(x[0]) || (x[1] !== 'p1' && x[1] !== 'p2')) return null;
      const m = int(x[5], 1, 200), sc = int(x[4], 0, 200), t = int(x[6], 0, 1440);
      if (m === null || sc === null || sc > m || t === null) return null;
      const pr = Array.isArray(x[8]) ? x[8].filter((id) => PROD_RE.test(String(id))).slice(0, 4) : [];
      return [x[0], x[1], x[2] === 'SL' ? 'SL' : 'HL', x[3] ? 1 : 0, sc, m, t, cleanMarks(x[7], CH_RE, 200), pr];
    }).filter(Boolean);
    const sn = (Array.isArray(pp.sn) ? pp.sn : []).filter((id) => QID_RE.test(String(id))).slice(-300);
    return { r, st: cleanMarks(pp.st, STMT_RE, 1000), sn };
  }
  function ppForCode() {
    const raw = readJson('dt-textbook-papers', {}), rs = (raw && Array.isArray(raw.r) ? raw.r : []).slice(-10), st = {};
    const add = (src) => Object.keys(src || {}).forEach((k) => { const a = st[k] || (st[k] = [0, 0]); a[0] += src[k][0] || 0; a[1] += src[k][1] || 0; });
    rs.forEach((x) => { if (x && x.k === 'p1') add(x.st); });
    if (rs.some((x) => x && x.imp)) add(raw.st0);       // answers restored from a code, while their papers are still among the last 10
    return cleanPp({ r: rs.map((x) => [x.d, x.k, x.l, x.f, x.s, x.m, x.t, x.ch, x.pr || []]), st, sn: Array.isArray(raw.seen) ? raw.seen : [] });
  }
  function writePp(pp) {
    writeJson('dt-textbook-papers', {
      r: pp.r.map((x) => ({ d: x[0], k: x[1], l: x[2], f: x[3], s: x[4], m: x[5], t: x[6], ch: x[7], pr: x[8], imp: 1 })),
      seen: pp.sn, st0: pp.st });
  }
  function writePa(pa) { writeJson('dt-textbook-pa', pa.map((x) => ({ d: x[0], p: x[1], l: x[2], s: x[3], m: x[4], k: x[5] }))); }

  // A code carries: p progress, c quick checks, pr practice sessions (last 30), fc flashcard counts,
  // t the date it was made, tl tool use, pa product-analysis results (last 20), pp practice papers.
  // No name or class (codes made before 26 November 2026 may carry n and cl; the Teacher view still reads them).
  // Older readers ignore the fields they do not know.
  function exportCode() {
    const payload = { p: state, c: checksRaw(), pr: readJson('dt-textbook-practice', []).slice(-30), fc: cardSummary(),
      t: today(), tl: toolsForCode(), pa: paForCode(), pp: ppForCode() };
    return EXPORT_PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify(payload))));
  }
  function markBackedUp() { writeJson('dt-textbook-backup', { t: today() }); }
  function daysSinceBackup() {
    const b = readJson('dt-textbook-backup', null);
    if (!b || !DAY_RE.test(b.t)) return null;
    return Math.round((new Date(today() + 'T00:00:00') - new Date(b.t + 'T00:00:00')) / 864e5);
  }
  function downloadName() { return `DT-progress-${today()}.txt`; }
  function downloadCode() {
    const blob = new Blob([exportCode() + '\n'], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = downloadName();
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    markBackedUp();
  }

  // Reads a code without changing anything: { p: progress state, c: quick-check results or null }.
  function parseCode(text) {
    const s = (text || '').replace(/\s+/g, '');
    const prefix = IMPORT_PREFIXES.find((p) => s.startsWith(p));
    if (!prefix) return null;
    try {
      const raw = JSON.parse(decodeURIComponent(escape(atob(s.slice(prefix.length)))));
      if (prefix === 'DTBOOK2.') {
        const p = sanitize(raw.p || {});
        return p ? { p, c: raw.c && typeof raw.c === 'object' ? raw.c : null,
          pr: Array.isArray(raw.pr) ? raw.pr : null,
          tl: raw.tl && typeof raw.tl === 'object' && !Array.isArray(raw.tl) ? cleanTools(raw.tl) : null,   // a missing or damaged field leaves the device alone
          pa: Array.isArray(raw.pa) ? cleanPa(raw.pa) : null, pp: cleanPp(raw.pp) } : null;
      }
      const p = sanitize(raw);
      return p ? { p, c: null } : null;
    } catch (err) { return null; }
  }
  function writeChecks(c) { try { window.localStorage.setItem('dt-textbook-checks', JSON.stringify(c)); } catch (err) { /* ignore */ } }
  // Returns the progress state, and restores quick-check results as a side effect of a DTBOOK2 code.
  function importCode(text) {
    const r = parseCode(text);
    if (!r) return null;
    if (r.c) writeChecks(r.c);
    if (r.tl) writeTools(r.tl);
    if (r.pa) writePa(r.pa);
    if (r.pp) writePp(r.pp);
    return r.p;
  }
  function isNew() { try { return window.localStorage.getItem(KEY) === null; } catch (err) { return false; } }
  window.dtProgress = {
    importCode, exportCode, parseCode, isNew, downloadCode, cleanTools, cleanPa, cleanPp,
    sendFile: () => { downloadCode(); renderBackupNudge(); return downloadName(); },   // the book menu's Send
    level: () => state.level,
    setLevel: (l) => { state.level = l === 'SL' ? 'SL' : 'HL'; save(); render(); },
    started: () => Object.keys(state.topics).length,
    topic: (code) => ({ s: statusOf(code), done: tickedOf(code).length, n: countOf(code) })   // the home page's Continue and progress cards
  };

  function buildBackup() {
    const det = el('details', 'pg-backup');
    det.id = 'pg-backup';
    det.appendChild(el('summary', null, 'Back up, move or send your progress'));
    det.appendChild(el('p', null,
      'Your marks are kept in this browser on this device. Nothing is sent to a server, so nobody else '
      + '(your teachers included) can see them unless you send them. Your progress code holds your chapter '
      + 'marks, quick-check results, practice scores, which tools you have used, your product-analysis marks and your practice papers. '
      + 'It does not hold your name or your notes.'));
    det.appendChild(el('p', null,
      'To send your progress to your teacher, download it as a file and send the file the way your teacher asks '
      + '(by email or on your class page). If you hand it in somewhere that does not show who sent it, add your name '
      + 'to the file name first.'));

    const msg = el('p', 'pg-msg');
    msg.setAttribute('role', 'status');
    const box = el('textarea');
    box.id = 'pg-code';
    box.setAttribute('aria-label', 'Progress code');
    box.placeholder = 'Paste a progress code here';

    const file = button('pg-btn pg-primary', 'Download as a file', () => {
      downloadCode(); renderBackupNudge();
      msg.textContent = 'Saved to your downloads as ' + downloadName() + '. Send it to your teacher, or keep it as a backup.';
    });
    const copy = button('pg-btn', 'Copy progress code', () => {
      const code = exportCode();
      const shown = () => { box.value = code; box.select(); msg.textContent = 'Your code is in the box: select it and copy it.'; };
      markBackedUp(); renderBackupNudge();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(code).then(() => { msg.textContent = 'Copied. Paste it into this page on another device to move your progress there.'; }, shown);
      } else shown();
    });

    const paste = button('pg-btn', 'Load pasted code', () => {
      const o = parseCode(box.value);
      if (!o) { msg.textContent = 'That does not look like a progress code. Copy the whole code and try again.'; return; }
      confirmInline(paste, 'Replace the progress saved in this browser with the pasted code?', () => {
        state = o.p; if (o.c) writeChecks(o.c); if (o.pr) writeJson('dt-textbook-practice', o.pr);
        if (o.tl) writeTools(o.tl); if (o.pa) writePa(o.pa); if (o.pp) writePp(o.pp);      // a code made before tool use was recorded leaves both alone
        save(); render(); box.value = ''; msg.textContent = 'Progress loaded.';
      });
    });

    const reset = button('pg-btn pg-danger', 'Reset all progress', () => {
      confirmInline(reset, 'Clear your chapter marks and section ticks in this browser? Quick checks, tool use, practice, product-analysis, practice-paper and flashcard results stay. This cannot be undone.', () => {
        const level = state.level;
        state = fresh(); state.level = level;
        save(); render(); msg.textContent = 'Progress cleared.';
      });
    });

    // a pasted line may start with a name before the code: keep only the code
    box.addEventListener('paste', () => setTimeout(() => { const m = /((?:DTBOOK[12]|IBDT1)\.\S+)/.exec(box.value); if (m) box.value = m[1]; }, 0));
    const acts = el('div', 'pg-acts'); acts.append(file, copy);
    // My notes (app.js part 13) stay on this device and out of the progress code: a separate download keeps a copy
    const notesP = el('p', 'pg-notes', 'Your notes (the My notes box at the end of each statement in a chapter) are not in the progress code. '
      + 'They stay in this browser; download them to keep a copy as a text file.');
    const notesBtn = button('pg-btn', 'Download my notes', () => {
      msg.textContent = window.dtNotes ? window.dtNotes.message(window.dtNotes.download()) : 'Your notes can be downloaded from any chapter.';
    });
    det.append(acts, box, paste, notesP, notesBtn, reset, msg);
    return det;
  }

  // A reminder on the home page when there is progress to lose and no recent backup.
  let nudge = null;
  function renderBackupNudge() {
    if (!summary) return;
    const need = Object.keys(state.topics).length >= 1;
    const d = daysSinceBackup();
    const show = need && (d === null || d > 30);
    if (!show) { if (nudge) { nudge.remove(); nudge = null; } return; }
    if (nudge) return;
    nudge = el('div', 'pg-nudge');
    nudge.setAttribute('role', 'note');
    nudge.appendChild(el('p', null, d === null
      ? 'Your progress is saved only in this browser. Back it up now so a new phone or a cleared browser does not lose it.'
      : `It is ${d} days since you last backed up your progress.`));
    const row = el('div', 'pg-acts');
    row.append(
      button('pg-btn pg-primary', 'Download a backup file', () => { downloadCode(); renderBackupNudge(); }),
      button('pg-btn', 'More options', () => { const b = document.getElementById('pg-backup'); if (b) { b.open = true; b.scrollIntoView({ block: 'center' }); } })
    );
    nudge.appendChild(row);
    summary.prepend(nudge);
  }

  // ---------------------------------------------------------------- render everything from state

  function render() {
    for (const t of topics) {
      const s = statusOf(t.code);
      t.dots.forEach((d) => setDot(d, s));
      renderTiles(t);
      if (t.part) {
        const done = tickedOf(t.code).length;
        t.part.textContent = s === 0 && done ? `${done}/${countOf(t.code)} sections` : '';
      }
    }
    if (here && sections.length) {
      const ticked = tickedOf(here.code);
      for (const sec of sections) {
        const on = ticked.includes(sec.key);
        sec.btns.forEach((b) => {
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          b.querySelector('.pg-tick-text').textContent = on ? 'Done' : 'Mark done';
        });
      }
    }
    const st = stats(counted());
    if (dim && here) {
      const vis = shown(), n = vis.length;
      const done = tickedOf(here.code).filter((k) => vis.some((sec) => sec.key === k)).length;
      const s = statusOf(here.code);
      dim.querySelector('.dim-line').style.setProperty('--p', `${s >= 1 ? 100 : (n ? Math.round(done / n * 100) : 0)}%`);
      const ess = n < sections.length ? ' (essentials)' : '';
      dim.querySelector('.dim-text').textContent = s ? LABELS[s] : done ? `${done} of ${n} sections${ess}` : 'Mark your progress';
    }
    for (const c of cards) {
      const s = statusOf(here.code);
      c.seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', Number(b.dataset.s) === s ? 'true' : 'false'));
      c.note.textContent = cardNote();
    }
    if (summary) { renderSummary(st); renderBackupNudge(); }
    applyLevel();
  }

  // An SL student does not see HL-only chapters on the course map (strand or unit view) or the syllabus map.
  function applyLevel() {
    const sl = state.level === 'SL';
    if (book) book.classList.toggle('level-sl', sl);
    document.querySelectorAll('.map-tile[data-hl="1"], .syl-tile[data-hl="1"]').forEach((n) => {
      if (n.getAttribute('aria-current') === 'page') return;       // never hide the page you are on
      n.hidden = sl;
    });
    document.querySelectorAll('#contents a[data-hl="1"]').forEach((a) => { const li = a.closest('li'); if (li) li.hidden = sl; });
    document.querySelectorAll('.nav-level-note').forEach((n) => { n.hidden = !sl; });
    // a unit with only HL-only chapters (units 5 and 6 for some cohorts) is left out for SL, not shown empty
    document.querySelectorAll('.cmap-u').forEach((u) => { u.hidden = sl && !u.querySelector('.map-tile:not([hidden])'); });
    // the home title block says the level chosen, with a way to change it
    const lv = document.querySelector('.home-block .tb-lv');
    if (lv && !isNew()) {
      lv.textContent = '';
      const a = el('a', null, sl ? 'SL' : 'HL');
      a.href = '#settings';
      a.setAttribute('aria-label', `Your level: ${sl ? 'standard (SL)' : 'higher (HL)'}. Change it`);
      lv.appendChild(a);
    }
    if (lastLevel !== null && lastLevel !== state.level) window.dispatchEvent(new CustomEvent('dt-levelchange'));
    lastLevel = state.level;
  }
  let lastLevel = null;

  // the chapter's tool count line gains what this student has used of its core tools
  function toolLine() {
    const line = document.querySelector('#chapter-toc .toc-tools');
    if (!line) return;
    const used = readJson('dt-textbook-tools', {});
    const core = Array.from(new Set(Array.from(document.querySelectorAll('main .widget[data-tier="core"]')).map((w) => w.dataset.widget)));
    if (!core.length || !used || typeof used !== 'object') return;
    const n = core.filter((k) => used[k] && used[k].n).length;
    let mine = line.querySelector('.toc-mine');
    if (!mine) { mine = el('span', 'toc-mine'); line.appendChild(document.createTextNode(' ')); line.appendChild(mine); }
    mine.textContent = n ? `You have used ${n} of the ${core.length} core tool${core.length === 1 ? '' : 's'} (one action in a tool counts; the quick checks show what you know).` : '';
  }

  function init() {
    readTopics();
    if (!topics.length) return;
    load();
    buildTiles();
    if (here) { buildSections(); buildCards(); }
    if (pageKind === 'index') buildSummary();
    if (pageKind === 'map') decorateLinks();
    render();
    if (summary && location.hash === '#progress') document.getElementById('settings').scrollIntoView();
    window.addEventListener('dt-viewchange', render);   // the essentials view changes which sections can be ticked
    if (here) { toolLine(); window.addEventListener('dt-tooluse', toolLine); }
    window.addEventListener('storage', (e) => {        // keep other open tabs of the book in step
      if (e.key === KEY || e.key === null) { load(); render(); }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
