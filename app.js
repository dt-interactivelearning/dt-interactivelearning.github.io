/* The textbook as an app, and small conveniences.
   1. Offline copy: registers sw.js so every page opens without the internet once visited.
   2. "Install the app" button on the home page, where the browser offers one (Chrome, Edge).
   3. Opened straight from files (a copy on a USB drive): YouTube refuses to play embedded video on a
      page with no web address, so each player becomes a link that opens the video on YouTube.
   4. The top bar: Map opens the course map over the page, Sections jumps to this chapter's parts;
      on the home page the map can be arranged by strand or by unit.
   5. Printing: folded sections (model answers, teacher's notes) open while the page prints.
   6-9. Where you were, Today on the home page (H1), this week, the essentials view.
   10-12. Search landings, the book menu (with the colour mode), the way back to Check what I know.
   13. My notes: a box at the end of each statement section, kept on this device. */
(() => {
  'use strict';

  const book = document.querySelector('.book');
  const offline = book && book.dataset.offline !== 'off';
  const standalone = navigator.standalone === true ||
    (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);

  // 1. offline copy
  if (offline && 'serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('sw.js').catch(() => {}); });
  }

  // 2. install button
  const getApp = document.getElementById('get-app');
  if (getApp && standalone) getApp.hidden = true;
  const installBtn = document.getElementById('install-app');
  let offer = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    offer = e;
    if (installBtn) installBtn.hidden = false;
  });
  if (installBtn) installBtn.addEventListener('click', () => {
    if (!offer) return;
    offer.prompt();
    offer.userChoice.then(() => { offer = null; installBtn.hidden = true; });
  });
  window.addEventListener('appinstalled', () => { if (installBtn) installBtn.hidden = true; });

  // 3. videos as links when opened from files
  if (location.protocol === 'file:') {
    document.querySelectorAll('figure.video .video-frame').forEach((frame) => {
      const fig = frame.closest('figure');
      const id = fig && fig.dataset.video;
      if (!id) return;
      const a = document.createElement('a');
      a.className = 'video-link';
      a.href = `https://www.youtube.com/watch?v=${id}`;
      a.target = '_blank';
      a.rel = 'noopener';
      a.innerHTML = '<span class="video-play" aria-hidden="true"></span><span class="video-link-text">'
        + '<span class="video-kicker">Video on YouTube</span><span class="video-title"></span></span>';
      a.querySelector('.video-title').textContent = fig.dataset.caption || 'Watch the video';
      frame.replaceWith(a);
    });
  }

  // 4. the top bar. Map opens the course map (the drawer after the page) over the page; Escape, the button
  //    again, or a click outside closes it. The drawer is the page's only chapter list, so nothing else changes.
  const mapBtn = document.querySelector('.tb-map[aria-expanded]');
  const drawer = document.getElementById('book-nav');
  if (mapBtn && drawer && book) {
    const setMap = (open, focusBack) => {
      book.classList.toggle('map-open', open);
      mapBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        const here = drawer.querySelector('.map-tile[aria-current="page"]') || drawer.querySelector('.map-tile:not([hidden])');
        drawer.scrollTop = 0;
        if (here) { here.focus({ preventScroll: true }); here.scrollIntoView({ block: 'nearest' }); }
      } else if (focusBack) mapBtn.focus();
    };
    mapBtn.addEventListener('click', (e) => { e.preventDefault(); setMap(!book.classList.contains('map-open'), false); });
    if (location.hash === '#book-nav') setMap(true, false);          // an old bookmark to the chapter list
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && book.classList.contains('map-open')) setMap(false, true); });
    document.addEventListener('click', (e) => {
      if (book.classList.contains('map-open') && !drawer.contains(e.target) && !mapBtn.contains(e.target)) setMap(false, false);
    });
    drawer.addEventListener('focusout', (e) => {       // tabbing out of the open map closes it
      if (book.classList.contains('map-open') && e.relatedTarget && !drawer.contains(e.relatedTarget) && !mapBtn.contains(e.relatedTarget)) setMap(false, false);
    });
    document.addEventListener('focusin', (e) => {      // ... and so does focus coming back to the page from the browser's own bar
      if (book.classList.contains('map-open') && !drawer.contains(e.target) && !mapBtn.contains(e.target)) setMap(false, false);
    });
  }
  // the course map, on the home page and in the Map drawer: by column (the guide's columns and rows) or by unit
  // (this cohort's teaching order). One choice for every map, kept on this device.
  const MAPVIEW_KEY = 'dt-textbook-mapview';
  const maps = Array.from(document.querySelectorAll('.cmap')).filter((m) => m.querySelector('.cmap-switch'));
  if (maps.length) {
    const show = (v) => maps.forEach((m) => {
      m.querySelector('.cmap-strand').hidden = v === 'unit';
      m.querySelector('.cmap-units').hidden = v !== 'unit';
      m.querySelectorAll('.cmap-switch button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === v ? 'true' : 'false'));
    });
    let v = 'strand';
    try { v = localStorage.getItem(MAPVIEW_KEY) === 'unit' ? 'unit' : 'strand'; } catch (e) { /* default */ }
    show(v);
    maps.forEach((m) => {
      const sw = m.querySelector('.cmap-switch');
      sw.hidden = false;
      sw.addEventListener('click', (e) => {
        const b = e.target.closest('button[data-view]');
        if (!b) return;
        show(b.dataset.view);
        try { localStorage.setItem(MAPVIEW_KEY, b.dataset.view); } catch (err) { /* this visit only */ }
      });
    });
  }

  // 6. Where you were: remember the chapter and statement last read, and offer it on the home page.
  const LAST_KEY = 'dt-textbook-last';
  const kind = book ? book.dataset.page : '';
  const calOn = !book || book.dataset.calendar !== 'off';     // book.yaml calendar: false hides This week and Next deadline
  const readLast = () => { try { return JSON.parse(localStorage.getItem(LAST_KEY)); } catch (e) { return null; } };
  if (kind === 'chapter') {
    const heads = Array.from(document.querySelectorAll('h3.stmt'));
    const h1 = document.querySelector('.chapter-head h1');
    const code = (document.querySelector('.chapter-code') || {}).textContent || '';
    let timer = null;
    const remember = () => {
      let current = null;
      for (const h of heads) { if (h.getBoundingClientRect().top < window.innerHeight * 0.4) current = h; else break; }
      const stmt = current ? current.id : '';
      const label = current ? current.textContent.trim() : '';
      try {
        localStorage.setItem(LAST_KEY, JSON.stringify({ href: location.pathname.split('/').pop(), stmt, label,
          title: (code.replace(/HL/, '').trim() + ' ' + (h1 ? h1.textContent.trim() : '')).trim(), t: Date.now() }));
      } catch (e) { /* ignore */ }
    };
    window.addEventListener('scroll', () => { clearTimeout(timer); timer = setTimeout(remember, 400); }, { passive: true });
    remember();

    // the top bar's Sections button: open this chapter's list of parts and go to it
    const toc = document.getElementById('chapter-toc');
    const secBtn = document.querySelector('.tb-sections');
    if (toc) {
      if (secBtn) {
        secBtn.addEventListener('click', () => {     // a link to #chapter-toc: the browser's Back returns to where you were
          toc.open = true;
          setTimeout(() => { const s = toc.querySelector('summary'); if (s) s.focus({ preventScroll: true }); }, 0);
        });
      }
      // jumping to a part closes the list on a phone so the text is not pushed down
      toc.addEventListener('click', (e) => { if (e.target.closest('a[href^="#"]') && !window.matchMedia('(min-width: 60rem)').matches) toc.open = false; });
    } else if (secBtn) secBtn.hidden = true;
  }

  // 7. Home: Today (H1). At most three cards: where you left off (or how to start), the next deadline, and
  //    this week from the calendar (with any list your teacher set). Days left only in the last 7 days.
  //    The level setting governs the calendar as it does the map: an SL student sees no HL-only lesson or event.
  const mk = (tag, cls, text) => {
    const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text;
    if (cls === 't-kick') { n.setAttribute('role', 'heading'); n.setAttribute('aria-level', '3'); }
    return n;
  };
  const todayCards = kind === 'index' ? document.getElementById('today-cards') : null;
  let weekMount = null;          // where part 8 puts the teacher's list on the home page
  let levelPending = false;      // part 8 does not scroll a student past the level question
  if (todayCards) {
    const api = window.dtProgress;
    todayCards.textContent = '';
    const last = readLast();
    const first = document.querySelector('.book-nav a[data-code]');
    const chosen = () => !!(api && !api.isNew());
    // the level question stays on the first card until a level is chosen
    const levelAsk = (after) => {
      const box = mk('div', 'home-level-ask');
      box.appendChild(mk('p', 't-sub', 'Which level are you taking?'));
      const seg = mk('div', 'pg-seg home-level');
      seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Your level');
      ['SL', 'HL'].forEach((l) => {
        const b = mk('button', '', l === 'SL' ? 'Standard (SL)' : 'Higher (HL)');
        b.type = 'button'; b.dataset.l = l; b.setAttribute('aria-pressed', chosen() && api.level() === l ? 'true' : 'false');
        b.addEventListener('click', () => {
          if (api) api.setLevel(l);
          seg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b ? 'true' : 'false'));
          said.textContent = l === 'SL' ? 'Saved: standard level. HL-only chapters and lessons are hidden; you can change this at the foot of this page.'
            : 'Saved: higher level. Every chapter and lesson is shown; you can change this at the foot of this page.';
          if (after) after();
        });
        seg.appendChild(b);
      });
      box.appendChild(seg);
      const said = mk('p', 't-sub t-said');
      said.setAttribute('aria-live', 'polite');
      box.appendChild(said);
      return box;
    };
    let go = null;                 // the start card's button: today's reading once the calendar is in
    if (last && last.href) {
      const card = mk('section', 't-card t-continue');
      card.setAttribute('aria-label', 'Continue where you left off');
      const m = /^([ABC])\d/.exec(last.title || '');
      if (m) card.dataset.strand = m[1];
      card.appendChild(mk('p', 't-kick', 'Continue'));
      card.appendChild(mk('p', 't-big', last.title || 'Your last chapter'));
      if (last.label) card.appendChild(mk('p', 't-sub', 'You were at ' + last.label));
      // how far through the chapter: its sections ticked, or its mark once Studied or Confident
      const code = (/^([ABC]\d\.\d)/.exec(last.title || '') || [])[1];
      const pt = code && api && api.topic ? api.topic(code) : null;
      if (pt && (pt.s || (pt.n && pt.done))) {
        const pct = pt.s ? 100 : Math.round(pt.done / pt.n * 100);
        const bar = mk('div', 't-bar'); bar.setAttribute('aria-hidden', 'true');
        const fill = mk('i'); fill.style.width = pct + '%'; bar.appendChild(fill);
        card.appendChild(bar);
        card.appendChild(mk('p', 't-sub', pt.s === 2 ? 'Marked Confident' : pt.s === 1 ? 'Marked Studied' : `${pt.done} of ${pt.n} sections done`));
      }
      const a = mk('a', 't-go', 'Carry on reading');
      a.href = last.href + (last.stmt ? '#' + last.stmt : '');
      a.setAttribute('aria-label', 'Carry on reading ' + (last.title || 'your last chapter'));
      card.appendChild(a);
      if (!chosen()) card.appendChild(levelAsk(null));
      todayCards.appendChild(card);
    } else {
      const card = mk('section', 't-card t-start');
      card.setAttribute('aria-label', 'Start here');
      card.appendChild(mk('p', 't-kick', 'Start here'));
      const step2 = mk('div', 'home-step2'); step2.hidden = !chosen();
      card.appendChild(levelAsk(() => { step2.hidden = false; }));
      step2.appendChild(mk('p', 't-sub', calOn ? 'Then open the chapter your class is on: this week’s lessons link to it.' : 'Then open the chapter your class is on from the course map below.'));
      go = mk('a', 't-go', first ? 'Or start with ' + first.dataset.code : 'Open the first chapter');
      go.href = first ? first.getAttribute('href') : '00-introduction.html';
      step2.appendChild(go);
      card.appendChild(step2);
      todayCards.appendChild(card);
      levelPending = !chosen();
    }
    const dueCard = mk('section', 't-card t-due');
    dueCard.setAttribute('aria-label', 'Next deadline');
    dueCard.hidden = true;
    todayCards.appendChild(dueCard);
    todayCards.classList.add('is-loading');
    weekMount = mk('section', 't-card t-setc');          // part 8 fills it when a teacher's list is saved
    weekMount.setAttribute('aria-label', 'Set by your teacher');
    weekMount.hidden = true;
    todayCards.appendChild(weekMount);
    const weekCard = mk('section', 't-card t-week');
    weekCard.setAttribute('aria-label', 'This week');
    weekCard.hidden = true;
    todayCards.appendChild(weekCard);
    // your progress: one square per chapter, in its column's colour (H1, 8 December 2026)
    const progCard = mk('section', 't-card t-prog');
    progCard.setAttribute('aria-label', 'Your progress');
    todayCards.appendChild(progCard);

    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    let T = iso(new Date());
    const day = (s, opts) => new Date(s + 'T00:00:00').toLocaleDateString('en-GB', opts);
    const short = (s) => day(s, { weekday: 'short', day: 'numeric', month: 'short' });
    const long = (s) => day(s, { weekday: 'long', day: 'numeric', month: 'long' });
    const add = (s, n) => { const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + n); return iso(d); };
    const gap = (s) => Math.round((new Date(s + 'T00:00:00') - new Date(T + 'T00:00:00')) / 864e5);
    const monday = (s) => add(s, -((new Date(s + 'T00:00:00').getDay() + 6) % 7));
    const weekend = (s) => { const g = new Date(s + 'T00:00:00').getDay(); return g === 0 || g === 6; };
    const left = (s) => { const n = gap(s); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n > 1 && n <= 7 ? `in ${n} days` : ''; };
    const sl = () => !!(api && api.level() === 'SL');
    const forMe = (x) => !(x && x.level === 'HL' && sl());
    const KIND = { test: 'test', exam: 'exam', timed: 'timed set', due: 'due', project: 'design project', holiday: 'no school', event: '' };
    const RANK = { exam: 0, test: 1, due: 2, timed: 3, project: 4, event: 5 };
    const rank = (e) => (e.kind in RANK ? RANK[e.kind] : 9);
    const DEAD = ['exam', 'test', 'due', 'timed', 'project'];
    const words = (s) => String(s || '').toLowerCase().replace(/\b[abc]\d\.\d(?:\.\d+)?\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    const chapterLink = (code) => {
      const ch = code.split('.').slice(0, 2).join('.');
      const nav = document.querySelector(`.book-nav a[data-code="${ch}"]`);
      if (!nav) return null;
      const a = mk('a', null, code);
      a.href = nav.getAttribute('href') + (code === ch ? '' : '#' + code);
      a.setAttribute('aria-label', code + ' ' + (nav.dataset.title || ''));
      return a;
    };
    // holidays as breaks: single days joined when only a weekend lies between them ("Camps", "Camps")
    const breaksOf = (events) => {
      const out = [];
      events.filter((e) => e.kind === 'holiday').map((e) => ({ date: e.date, end: e.end || e.date, titles: [e.title] }))
        .sort((a, b) => (a.date < b.date ? -1 : 1)).forEach((h) => {
          const p = out[out.length - 1];
          let joined = false;
          if (p && h.date <= add(p.end, 4)) {
            joined = true;
            for (let d = add(p.end, 1); d < h.date; d = add(d, 1)) if (!weekend(d)) joined = false;
          }
          if (!joined) { out.push(h); return; }
          if (h.end > p.end) p.end = h.end;
          h.titles.forEach((t) => { if (!p.titles.includes(t)) p.titles.push(t); });
        });
      out.forEach((b) => { b.title = b.titles.join(' and '); });
      return out;
    };
    // a tag reads "(due)" to a screen reader, not a run-on word
    const tagged = (text) => { const t = mk('span', 't-tag'); t.appendChild(mk('span', 'pg-sr', ' (')); t.appendChild(document.createTextNode(text)); t.appendChild(mk('span', 'pg-sr', ')')); return t; };
    const tag = (kindName) => (KIND[kindName] ? tagged(KIND[kindName]) : null);

    const fillWeek = (c) => {
      const weeks = c.weeks || [], events = c.events || [], units = {};
      (c.units || []).forEach((u) => { units[u.n] = u; });
      const breaks = breaksOf(events);
      const off = breaks.find((b) => b.date <= T && T <= b.end);
      // a week runs from its Monday (a lesson can sit on the Monday before a Tuesday start) to its last day
      const lastDay = (x) => (x.days || []).reduce((e, d) => (d.date > e ? d.date : e), x.end);
      let w = weeks.find((x) => monday(x.start) <= T && T <= lastDay(x));
      const now = !!w;
      if (!w) w = weeks.find((x) => monday(x.start) > T);
      if (!w) return false;
      const from = monday(w.start), to = add(monday(lastDay(w)), 6);
      const g = gap(from);
      weekCard.appendChild(mk('p', 't-kick', `${now ? 'This week' : g <= 7 ? 'Next week' : 'Coming up'} · Week ${w.n}${w.year === 2 ? ', Year 2' : ''}`));
      const u = units[w.unit];
      weekCard.appendChild(mk('p', 't-big', u ? `Unit ${u.n} · ${u.title}` : (w.block || '')));
      if (off && !now) weekCard.appendChild(mk('p', 't-sub', `${off.title} until ${long(off.end)}. Lessons start again with week ${w.n}.`));
      else if (!now) weekCard.appendChild(mk('p', 't-sub', `Starts ${long(w.start)}.`));
      if (w.sl && sl()) weekCard.appendChild(mk('p', 't-sub t-sl', `For SL: ${w.sl}.`));
      if (w.provisional) weekCard.appendChild(mk('p', 't-sub', 'Provisional dates: they may move when next year’s calendar is set.'));
      const rows = {};
      const row = (d) => (rows[d] || (rows[d] = { events: [] }));
      (w.days || []).filter(forMe).forEach((d) => { row(d.date).lesson = d; });
      events.filter((e) => e.kind !== 'holiday' && forMe(e) && e.date >= from && e.date <= to).forEach((e) => row(e.date).events.push(e));
      breaks.forEach((b) => { if (b.end >= from && b.date <= to) row(b.date < from ? from : b.date).off = b; });
      const ul = mk('ul', 't-days'), early = mk('ul', 't-days');
      // the five-day strip (the calendar's place on the home page): today filled, a dot for each kind of item
      const strip = mk('ol', 't-strip');
      strip.setAttribute('aria-label', 'Days this week');
      for (let i = 0; i < 5; i++) {
        const dt = add(from, i), r = rows[dt];
        const li = mk('li');
        const kinds = [];
        if (r && r.lesson && forMe(r.lesson)) kinds.push('lesson');
        if (r) r.events.forEach((e) => { if (!kinds.includes(e.kind)) kinds.push(e.kind); });
        const said = [];
        if (r && r.off) said.push(r.off.title + ', no school');
        if (r && r.lesson) said.push('a lesson');
        if (r) r.events.forEach((e) => said.push(e.title + (KIND[e.kind] ? ` (${KIND[e.kind]})` : '')));
        const cell = mk(r ? 'a' : 'span', 't-sday' + (dt === T ? ' is-today' : '') + (r && r.off ? ' is-off' : ''));
        if (r) cell.href = '#day-' + dt;
        const wd = day(dt, { weekday: 'short' }), dn = String(+dt.slice(8));
        cell.appendChild(mk('small', null, wd));
        cell.appendChild(document.createTextNode(' '));
        cell.appendChild(mk('b', null, dn));
        const dots = mk('span', 't-dots');
        dots.setAttribute('aria-hidden', 'true');
        kinds.slice(0, 4).forEach((k) => dots.appendChild(mk('i', 'k-' + k)));
        cell.appendChild(dots);
        // the name starts with what is shown ("Tue 8"), then says what is on
        const rest = ` ${day(dt, { month: 'long' })}${dt === T ? ', today' : ''}: ${said.length ? said.join('; ') : 'nothing listed'}`;
        if (r) cell.setAttribute('aria-label', `${wd} ${dn}${rest}`);
        else cell.appendChild(mk('span', 'pg-sr', rest));
        if (r) cell.addEventListener('click', () => { const d = weekCard.querySelector('.t-earlier'); if (d && d.querySelector('#day-' + dt)) d.open = true; });
        li.appendChild(cell);
        strip.appendChild(li);
      }
      weekCard.appendChild(strip);
      Object.keys(rows).sort().forEach((dt) => {
        const r = rows[dt], li = mk('li', dt === T ? 'is-today' : '');
        li.id = 'day-' + dt;
        li.appendChild(mk('span', 't-day', dt === T ? 'Today' : day(dt, { weekday: 'short', day: 'numeric' })));
        const body = mk('div');
        if (r.off) {
          const line = mk('div', null, r.off.date < dt || r.off.end > dt ? `${r.off.title}, until ${short(r.off.end)}` : r.off.title);
          line.appendChild(tag('holiday'));
          body.appendChild(line);
        }
        let lessonLine = null;
        if (r.lesson && !(r.off && words(r.lesson.label) === words(r.off.title))) {
          lessonLine = mk('div', 't-lesson', r.lesson.label);
          if (r.lesson.level === 'HL') lessonLine.appendChild(tagged('HL'));
          body.appendChild(lessonLine);
          const links = mk('span', 't-links');
          (r.lesson.topics || []).slice(0, 4).forEach((code) => { const a = chapterLink(code); if (a) links.appendChild(a); });
          if (links.childNodes.length) body.appendChild(links);
        }
        r.events.sort((a, b) => rank(a) - rank(b)).forEach((e) => {
          const lw = lessonLine ? words(r.lesson.label) : '', ew = words(e.title);
          if (lw.length >= 8 && ew.length >= 8 && (lw.includes(ew) || ew.includes(lw))) {   // the lesson already says it: keep its tag
            const t = tag(e.kind);
            if (t && !Array.from(lessonLine.querySelectorAll('.t-tag')).some((x) => x.textContent === t.textContent)) lessonLine.appendChild(t);
            return;
          }
          const line = mk('div', null, e.title);
          const t = tag(e.kind); if (t) line.appendChild(t);
          if (e.level === 'HL') line.appendChild(tagged('HL'));
          body.appendChild(line);
        });
        if (!body.childNodes.length) return;
        li.appendChild(body);
        (now && dt < T ? early : ul).appendChild(li);
      });
      if (ul.childNodes.length) weekCard.appendChild(ul);
      if (early.childNodes.length) {
        const det = mk('details', 't-earlier');
        det.appendChild(mk('summary', null, 'Earlier this week'));
        det.appendChild(early);
        weekCard.appendChild(det);
      }
      if (!(w.days || []).length && w.summary) weekCard.insertBefore(mk('p', 't-sub', w.summary), weekCard.querySelector('.t-days, .t-earlier'));   // Year 2: the planner's outline
      const all = mk('a', 't-all', 'Open the calendar: week, month and the whole course');
      all.href = 'calendar.html';
      weekCard.appendChild(all);
      return true;
    };
    const fillDue = (c) => {
      const next = (c.events || []).filter((e) => (e.end || e.date) >= T && DEAD.includes(e.kind) && forMe(e))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : rank(a) - rank(b)));
      if (!next.length) return false;
      const e = next[0];
      dueCard.appendChild(mk('p', 't-kick', 'Next deadline'));
      const n = e.date < T ? -1 : gap(e.date);
      if (n >= 0 && n <= 30) {
        const big = mk('p', 't-count');
        big.appendChild(mk('b', null, n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : String(n)));
        if (n > 1) big.appendChild(mk('span', null, ' days'));
        dueCard.appendChild(big);
      }
      dueCard.appendChild(mk('p', 't-big', e.title));
      const when = mk('p', 't-when', e.date < T ? `Until ${short(e.end)}` : short(e.date));
      const l = e.date < T || (n >= 0 && n <= 30) ? '' : left(e.date);
      if (l) when.appendChild(document.createTextNode(` · ${l}`));
      const t = tag(e.kind); if (t) when.appendChild(t);
      dueCard.appendChild(when);
      const same = next.filter((x) => x !== e && x.date === e.date);
      if (same.length) dueCard.appendChild(mk('p', 't-more', `Same day: ${same.map((x) => x.title).join('; ')}.`));
      if (e.provisional || e.year === 2) dueCard.appendChild(mk('p', 't-sub', 'Provisional date.'));
      // the next test, whenever one falls within two weeks; otherwise simply what comes next
      const isTest = (x) => x.kind === 'test' || x.kind === 'exam';
      const test = isTest(e) ? null : next.find((x) => isTest(x) && x.date !== e.date && gap(x.date) <= 14);
      const then = test || next.find((x) => x.date !== e.date);
      if (then) dueCard.appendChild(mk('p', 't-more', `${test ? (test.kind === 'exam' ? 'Exam' : 'Test') : 'Then'}: ${then.title}, ${short(then.date)}`));
      return true;
    };
    // the start card's button opens the next lesson's reading, when there is one this week or next
    const aimGo = (c) => {
      if (!go) return;
      const d = [].concat(...(c.weeks || []).map((x) => x.days || [])).filter((x) => forMe(x) && x.date >= T && (x.topics || []).length)
        .sort((a, b) => (a.date < b.date ? -1 : 1))[0];
      const a = d && gap(d.date) <= 7 ? chapterLink(d.topics[0]) : null;
      if (!a) return;
      go.href = a.getAttribute('href');
      go.textContent = `${d.date === T ? 'Open today’s reading' : 'Open the next lesson’s reading'}: ${d.topics[0]}`;
    };
    const fillProg = (c) => {
      progCard.textContent = '';
      const tiles = Array.from(document.querySelectorAll('.book-nav a[data-code]')).filter((a) => !(sl() && a.dataset.hl === '1'));
      if (!tiles.length || !api || !api.topic) { progCard.hidden = true; return; }
      progCard.hidden = false;
      const now = new Set();
      const u = c && (c.units || []).find((x) => x.start <= T && T <= x.end);
      if (u) (u.topics || []).forEach((x) => now.add(x));
      let studied = 0;
      const said = [];
      progCard.appendChild(mk('p', 't-kick', 'Your progress'));
      const head = mk('p', 't-big');
      progCard.appendChild(head);
      const grid = mk('div', 't-sq');
      grid.setAttribute('aria-hidden', 'true');
      ['A', 'B', 'C'].forEach((col) => {
        const mine = tiles.filter((a) => a.dataset.code[0] === col);
        if (!mine.length) return;
        grid.appendChild(mk('b', null, col));
        const row = mk('span'); row.dataset.strand = col;
        const n = [0, 0, 0];
        mine.forEach((a) => {
          const s = api.topic(a.dataset.code).s || 0;
          n[s]++; if (s) studied++;
          row.appendChild(mk('i', 's' + s + (now.has(a.dataset.code) ? ' is-now' : '')));
        });
        grid.appendChild(row);
        said.push(`Column ${col}: ${n[2]} confident, ${n[1]} studied, ${n[0]} not yet`);
      });
      head.textContent = studied ? `${studied} of ${tiles.length} chapters studied` : 'Nothing marked yet';
      if (!studied) progCard.insertBefore(mk('p', 't-sub', 'Mark a chapter Studied at its end and its square fills in here.'), head.nextSibling);
      progCard.appendChild(grid);
      progCard.appendChild(mk('p', 'pg-sr', said.join('. ') + '.' + (u ? ` Ringed: the chapters of Unit ${u.n}, this unit.` : '')));
      const key = mk('p', 't-key'); key.setAttribute('aria-hidden', 'true');
      [['s2', 'confident'], ['s1', 'studied'], ['s0', 'not yet']].concat(u ? [['is-now', 'this unit']] : []).forEach(([k, t]) => {
        const sp = mk('span'); sp.appendChild(mk('i', k)); sp.appendChild(document.createTextNode(t)); key.appendChild(sp);
      });
      progCard.appendChild(key);
      const go = mk('a', 't-all', 'Open the course map');
      go.href = '#map';
      progCard.appendChild(go);
    };
    let course = null, failed = false;
    const draw = () => {
      todayCards.classList.remove('is-loading');
      T = iso(new Date());
      weekCard.textContent = ''; dueCard.textContent = '';
      weekCard.hidden = true; dueCard.hidden = true;
      if (course) {
        if (calOn) {
          weekCard.hidden = !fillWeek(course);
          dueCard.hidden = !fillDue(course);
          aimGo(course);
        }
        fillProg(course);
      } else if (failed && calOn) {
        weekCard.appendChild(mk('p', 't-kick', 'This week'));
        weekCard.appendChild(mk('p', 't-sub', 'The calendar could not load just now. Your chapters and saved work are all here; try again when you are online.'));
        weekCard.hidden = false;
      }
      if (!course) fillProg(null);
      weekMount.hidden = !weekMount.childNodes.length;
      todayCards.classList.toggle('has-set', !weekMount.hidden);
    };
    if (/^https?:$/.test(location.protocol)) {
      fetch('data/course.json').then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((c) => { course = c; draw(); })
        .catch(() => { failed = true; draw(); });
    } else setTimeout(draw, 0);
    // a page left open past midnight, or a level changed, redraws the cards
    document.addEventListener('visibilitychange', () => { if (!document.hidden && iso(new Date()) !== T) draw(); });
    window.addEventListener('focus', () => { if (iso(new Date()) !== T) draw(); });
    window.addEventListener('dt-levelchange', draw);
    window.addEventListener('storage', (e) => { if (e.key === 'dt-textbook-progress') fillProg(course); });
  }

  // 8. This week. A teacher's link (made on the Teacher view: index.html?set=A1.1.3,B2.1&due=2026-11-28&note=…)
  //    saves the parts set for the class on this device. The home page lists them with what is done,
  //    the course map marks their chapters, and a chapter highlights its set parts. A newer link replaces the
  //    list; the student can clear it; it stops showing a week after the date it is due.
  const WEEK_KEY = 'dt-textbook-week';
  const SET_RE = /^[A-C]\d\.\d(?:\.\d{1,2})?$/;
  const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
  const pad = (n) => (n < 10 ? '0' : '') + n;
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const dayDiff = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
  const chapterOf = (c) => c.split('.').slice(0, 2).join('.');
  const navLinks = {};
  document.querySelectorAll('.book-nav a[data-code]').forEach((a) => { navLinks[a.dataset.code] = a; });
  const weekEl = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

  function cleanWeek(w) {
    if (!w || !Array.isArray(w.set)) return null;
    const set = [];
    w.set.forEach((c) => { c = String(c).trim(); if (SET_RE.test(c) && navLinks[chapterOf(c)] && !set.includes(c)) set.push(c); });
    if (!set.length) return null;
    const realDay = (s) => {        // a real calendar day: 2026-02-30 and 2026-13-01 are not
      if (!DAY_RE.test(s)) return false;
      const d = new Date(s + 'T00:00:00');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` === s;
    };
    return { set: set.slice(0, 200), due: realDay(w.due) ? w.due : '', note: String(w.note || '').replace(/\s+/g, ' ').trim().slice(0, 200),
      t: DAY_RE.test(w.t) ? w.t : '' };
  }
  let week = null, weekNew = false, weekSaved = true;
  try { week = cleanWeek(JSON.parse(localStorage.getItem(WEEK_KEY))); } catch (e) { week = null; }
  const params = new URLSearchParams(location.search);
  if (params.has('set') && Object.keys(navLinks).length) {
    const w = cleanWeek({ set: (params.get('set') || '').split(','), due: params.get('due'), note: params.get('note'), t: todayStr() });
    if (w) {
      week = w; weekNew = true;
      try { localStorage.setItem(WEEK_KEY, JSON.stringify(w)); } catch (e) { weekSaved = false; }
    }
    if (weekSaved) {      // once saved, a reload or a bookmark should not set it again; unsaved, keep the link so a reload still works
      ['set', 'due', 'note'].forEach((k) => params.delete(k));
      const rest = params.toString();
      try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch (e) { /* ignore */ }
    }
  }
  const weekLive = week && (!week.due || dayDiff(week.due, todayStr()) <= 7);

  function niceDay(s) {
    const d = new Date(s + 'T00:00:00');
    return d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  function itemDone(code) {
    try {
      if (code.split('.').length === 3) return !!(JSON.parse(localStorage.getItem('dt-textbook-checks') || '{}')[code]);
      const t = (JSON.parse(localStorage.getItem('dt-textbook-progress') || '{}').topics || {})[code];
      return !!(t && t.s >= 1);
    } catch (e) { return false; }
  }
  // the h3 that teaches a statement (a merged heading carries the later codes as empty anchors before it)
  function headingFor(code) {
    let n = document.getElementById(code);
    while (n && !(n.matches && n.matches('h3.stmt'))) n = n.nextElementSibling;
    return n;
  }

  if (weekLive) {
    const chapters = new Set(week.set.map(chapterOf));
    // the course map: a "Set" mark on each tile of a chapter with set work (both views of the home map)
    chapters.forEach((c) => {
      document.querySelectorAll(`.map-tile[data-c="${c}"]`).forEach((a) => {
        if (a.querySelector('.nav-set')) return;
        const tag = weekEl('span', 'nav-set', 'Set');
        tag.setAttribute('aria-hidden', 'true');
        tag.title = 'Set by your teacher this week';
        a.appendChild(tag);
        a.appendChild(weekEl('span', 'pg-sr', ', set this week'));
      });
    });

    // a chapter page: a note under the title, and each set part highlighted
    const here = document.querySelector('.book-nav a[data-code][aria-current="page"]');
    if (kind === 'chapter' && here && chapters.has(here.dataset.code)) {
      const code = here.dataset.code;
      // a statement with no heading on this page (a hand-edited code) is left out; a later code of a
      // merged heading becomes that heading's first code, so it is listed once
      const mine = [];
      week.set.filter((c) => chapterOf(c) === code).forEach((c) => {
        if (c === code) { mine.push(c); return; }
        const h = headingFor(c);
        if (h && !mine.includes(h.id)) mine.push(h.id);
      });
      const whole = mine.includes(code);
      const box = weekEl('div', 'week-here');
      box.setAttribute('role', 'note');
      const p = weekEl('p', null);
      p.appendChild(weekEl('strong', null, 'Set this week: '));
      if (whole) p.appendChild(document.createTextNode('the whole chapter.'));
      const parts = mine.filter((c) => c !== code);
      parts.forEach((c, i) => {
        const a = weekEl('a', null, c);
        a.href = '#' + c;
        if (i || whole) p.appendChild(document.createTextNode(i ? ', ' : ' Start with '));
        p.appendChild(a);
      });
      if (parts.length) p.appendChild(document.createTextNode('.'));
      if (week.due) p.appendChild(document.createTextNode(` Due ${niceDay(week.due)}.`));
      box.appendChild(p);
      const head = document.querySelector('main .chapter-head');
      if (head) head.after(box);
      parts.forEach((c) => {
        const h = headingFor(c);
        if (!h || h.classList.contains('stmt-set')) return;
        h.classList.add('stmt-set');
        const flag = weekEl('p', 'set-flag', 'Set this week');
        h.before(flag);
        const li = document.querySelector(`#chapter-toc a[href="#${h.id}"]`);
        if (li) { li.classList.add('toc-set'); li.appendChild(weekEl('span', 'pg-sr', ' (set this week)')); }
      });
    }

    // the home page: the list, with what is done, folded into the This week card
    if (kind === 'index') {
      const main = document.querySelector('main');
      if (weekMount) {
        const card = weekEl('details', 'home-week t-set');
        card.id = 'this-week';
        const kick = weekEl('summary', null, 'Set by your teacher');
        const kickMore = weekEl('span', 'week-kick-more');
        kick.appendChild(kickMore);
        card.appendChild(kick);
        if (week.note) card.appendChild(weekEl('p', 'week-note', week.note));        // the teacher's note, always shown
        const ol = weekEl('ol', 'week-list');
        const rows = [];
        week.set.forEach((c) => {
          const nav = navLinks[chapterOf(c)];
          const isPart = c.split('.').length === 3;
          const li = weekEl('li', null);
          const a = weekEl('a', null);
          a.href = nav.getAttribute('href') + (isPart ? '#' + c : '');
          a.appendChild(weekEl('span', 'week-code', c));
          const label = weekEl('span', null, isPart ? (nav.dataset.title || '') : (nav.dataset.title || '') + ' (whole chapter)');
          a.appendChild(label);
          li.appendChild(a);
          if (nav.dataset.hl === '1') li.appendChild(weekEl('span', 'week-hl', 'HL only'));
          const st = weekEl('span', 'week-state');
          li.appendChild(st);
          ol.appendChild(li);
          rows.push({ c, key: c, label, isPart, li, st, a, hl: nav.dataset.hl === '1' });
        });
        card.appendChild(ol);
        const sub = weekEl('p', 'home-sub');
        // done marks: a tick when done and nothing when not (calm rule 3: no score). The list stays open until all of
        // it is done; an SL student's HL-only rows do not count. `key` is the code the quick check is saved under.
        const isSL = () => !!(window.dtProgress && window.dtProgress.level() === 'SL');
        let firstTally = true;
        const tally = () => {
          let open = 0, done = 0;
          rows.forEach((r) => {
            if (!r.li.parentNode) return;        // a row taken out (no such statement)
            const ok = itemDone(r.key);
            if (!ok && !(r.hl && isSL())) open++;
            if (ok && !(r.hl && isSL())) done++;
            r.st.className = 'week-state' + (ok ? ' is-done' : '');
            r.st.textContent = ok ? (r.isPart ? '✓ Quick check answered' : '✓ Studied') : '';
          });
          const due = week.due && dayDiff(week.due, todayStr()) <= 0 ? ` · due ${niceDay(week.due)}` : '';
          kickMore.textContent = open ? ` · ${done} of ${done + open} done${due}` : ' · all done ✓';
          if (firstTally) { card.open = weekNew || open > 0 || location.hash === '#this-week'; firstTally = false; }
          sub.textContent = 'A part counts as done once you answer its quick check; a whole chapter once you mark it Studied.';
        };
        tally();
        window.addEventListener('dt-levelchange', tally);
        window.addEventListener('pageshow', (e) => { if (e.persisted) tally(); });    // back from a chapter: show what changed
        card.appendChild(sub);
        if (weekNew) card.appendChild(weekEl('p', 'home-sub', weekSaved ? 'Saved from your teacher’s link, on this device only.'
          : 'This browser is not letting the page save the list, so it shows only while this link is open. Keep the link.'));
        const clearBtn = weekEl('button', 'pg-btn', 'Clear this list');
        clearBtn.type = 'button';
        clearBtn.addEventListener('click', () => {
          try { localStorage.removeItem(WEEK_KEY); } catch (e) { /* ignore */ }
          document.querySelectorAll('.nav-set').forEach((n) => { const a = n.closest('a'); n.remove(); if (a) a.querySelectorAll('.pg-sr').forEach((s) => { if (s.textContent === ', set this week') s.remove(); }); });
          card.remove();
          weekMount.hidden = true;
          const cards = document.getElementById('today-cards'); if (cards) cards.classList.remove('has-set');
          const h = main.querySelector('h1'); if (h) { h.setAttribute('tabindex', '-1'); h.focus(); }
        });
        const acts = weekEl('div', 'pg-acts week-acts');
        acts.appendChild(clearBtn);
        card.appendChild(acts);
        weekMount.appendChild(card);
        weekMount.hidden = false;
        const cards = document.getElementById('today-cards'); if (cards) cards.classList.add('has-set');
        // the statement titles, from the book's data (the codes alone still work without it)
        if (rows.some((r) => r.isPart) && /^https?:$/.test(location.protocol)) {
          fetch('data/chapters.json').then((r) => (r.ok ? r.json() : [])).then((chs) => {
            const titles = {}, first = {};
            chs.forEach((ch) => {
              const byTitle = {};
              (ch.s || []).forEach(([sc, st]) => { titles[sc] = st; first[sc] = byTitle[st] || (byTitle[st] = sc); });
            });
            if (!chs.length) return;
            const shown = new Set();
            rows.forEach((r) => {
              if (!r.isPart) return;
              if (!titles[r.c]) { r.li.remove(); return; }                 // no such statement in the book
              r.key = first[r.c];                                          // merged heading: one row, under its first code
              if (shown.has(r.key)) { r.li.remove(); return; }
              shown.add(r.key);
              r.label.textContent = titles[r.c];
              if (r.key !== r.c) { r.a.firstChild.textContent = r.key + '–' + r.c.split('.').pop(); r.a.href = r.a.href.replace(/#.*$/, '#' + r.key); }
            });
            tally();
          }).catch(() => {});
        }
        if ((weekNew && !levelPending) || location.hash === '#this-week') setTimeout(() => card.scrollIntoView({ block: 'center' }), 300);
      }
    }
  }

  // 9. Essentials or full chapter, on the chapters whose header says "essentials: true" (the 2-hour
  //    topics). Essentials keeps each statement's heading, its "In short" box, its core tool and its
  //    quick check; the full chapter is the default. The choice is kept per chapter on this device, and
  //    a link ending ?view=essentials (or ?view=full) sets it.
  const VIEW_KEY = 'dt-textbook-view';
  const viewSwitch = document.getElementById('view-switch');
  if (kind === 'chapter' && viewSwitch && book) {
    const vcode = ((document.querySelector('.book-nav a[data-code][aria-current="page"]') || {}).dataset || {}).code || location.pathname;
    const readViews = () => {
      try { const v = JSON.parse(localStorage.getItem(VIEW_KEY)); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
    };
    const note = viewSwitch.querySelector('.view-note');
    const apply = (v, announce) => {
      book.classList.toggle('view-essentials', v === 'essentials');
      viewSwitch.querySelectorAll('button[data-view]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === v ? 'true' : 'false'));
      if (note) note.textContent = v === 'essentials'
        ? 'Showing the essentials: each statement in short, its core tool and its quick check. Switch to the full chapter for the explanations, examples and case studies.'
        : (announce ? 'Showing the full chapter.' : '');
      window.dispatchEvent(new Event('dt-viewchange'));
    };
    const remember = (v) => { const all = readViews(); all[vcode] = v; try { localStorage.setItem(VIEW_KEY, JSON.stringify(all)); } catch (e) { /* this visit only */ } };
    const query = new URLSearchParams(location.search);
    const asked = query.get('view');
    const showFull = query.get('show') === 'full';      // a search hit: the full chapter for this visit only, not remembered
    let view = asked === 'essentials' || asked === 'full' ? asked : (readViews()[vcode] === 'essentials' ? 'essentials' : 'full');
    if (showFull) view = 'full';
    if (asked || showFull) {      // a link sets the choice once; after that the student's own choice wins, so the address forgets it
      if (asked && asked === view) remember(view);
      query.delete('view'); query.delete('show');
      const rest = query.toString();
      try { history.replaceState(null, '', location.pathname + (rest ? '?' + rest : '') + location.hash); } catch (e) { /* ignore */ }
    }
    apply(view, false);
    viewSwitch.hidden = false;
    // a link to something the essentials view hides (a case study, a search hit in the prose) shows the full chapter for this visit
    const reveal = () => {
      if (view !== 'essentials' || !location.hash) return;
      let target = null;
      try { target = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch (e) { target = null; }
      if (!target || target.getClientRects().length) return;
      view = 'full';
      apply('full', false);
      if (note) note.textContent = 'Showing the full chapter, because the link points to a part the essentials view leaves out.';
      target.scrollIntoView({ block: 'start' });
    };
    reveal();
    window.addEventListener('hashchange', reveal);
    viewSwitch.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-view]');
      if (!b || b.dataset.view === view) return;
      // keep the reader on the statement they were reading, since the text above it changes length
      const heads = Array.from(document.querySelectorAll('h3.stmt'));
      let at = null;
      for (const h of heads) { if (h.getBoundingClientRect().top < window.innerHeight * 0.4) at = h; else break; }
      view = b.dataset.view;
      remember(view);
      apply(view, true);
      if (at && window.scrollY > 0) at.scrollIntoView({ block: 'start' });
    });
  }

  if (!viewSwitch && new URLSearchParams(location.search).get('show') === 'full') {   // a search link on a chapter with no essentials view
    const q2 = new URLSearchParams(location.search); q2.delete('show');
    try { history.replaceState(null, '', location.pathname + (q2.toString() ? '?' + q2 : '') + location.hash); } catch (e) { /* ignore */ }
  }

  // 10. A search hit (search.html links chapter.html?q=word#section) lands on the first place the word is used in
  //     that section, marked with the highlighter, not at the top of a long section. The address then forgets q.
  const landQ = kind === 'chapter' ? (new URLSearchParams(location.search).get('q') || '').trim().toLowerCase() : '';
  if (landQ.length > 1) {
    const q3 = new URLSearchParams(location.search); q3.delete('q');
    try { history.replaceState(null, '', location.pathname + (q3.toString() ? '?' + q3 : '') + location.hash); } catch (e) { /* ignore */ }
    const land = () => {
      let root = null;
      try { root = location.hash ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null; } catch (e) { root = null; }
      root = root || document.querySelector('main .chapter-body') || document.querySelector('main');
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = walker.nextNode())) {
        const host = n.parentElement;
        if (!host || host.closest('script, style, .widget, .quick-check, button, summary, [hidden]') || !host.getClientRects().length) continue;
        const i = n.textContent.toLowerCase().indexOf(landQ);
        if (i < 0) continue;
        const r = document.createRange();
        r.setStart(n, i); r.setEnd(n, i + landQ.length);
        const m = document.createElement('mark');
        m.className = 'sr-land';
        try { r.surroundContents(m); } catch (e) { return; }
        m.scrollIntoView({ block: 'center' });
        return;
      }
    };
    setTimeout(land, 250);         // after the view switch (part 9) has settled what is shown
  }

  // 11. The book menu (LOOK-SWITCH-BRIEF.md, stage 1): the button at the left of the top bar opens a panel with Home,
  //     Continue, the previous and next section of a chapter, the look, the colour mode, the level, sending progress,
  //     and the reference pages. Escape, the button again, a click outside or tabbing out closes it. The colour mode
  //     (dt-textbook-theme) and the look (dt-textbook-look) are kept on this device and set before the page draws
  //     (a line in each page's head), so nothing flashes; neither is in the progress code.
  const THEME_KEY = 'dt-textbook-theme';
  const LOOK_KEY = 'dt-textbook-look';
  const root = document.documentElement;
  const menuBtn = document.querySelector('.tb-menu');
  const menu = document.getElementById('book-menu');
  if (menuBtn && menu) {
    const q = (sel) => menu.querySelector(sel);
    const themeNow = () => { const t = root.dataset.theme; return t === 'light' || t === 'dark' ? t : 'auto'; };
    const lookNow = () => (root.dataset.look === 'studio' ? 'studio' : 'workshop');
    const press = (key, value) => menu.querySelectorAll(`button[data-${key}]`).forEach((b) => {
      b.setAttribute('aria-pressed', b.dataset[key] === value ? 'true' : 'false');
    });
    const msg = q('.bm-msg');
    const say = (text) => { msg.textContent = text; };
    const file = location.pathname.split('/').pop() || 'index.html';
    menu.querySelectorAll('.bm-more a').forEach((a) => { if (a.getAttribute('href') === file) a.setAttribute('aria-current', 'page'); });

    // the chapter's parts in order, from its own list (statements, then Case studies, Glossary, Check your understanding)
    const steps = q('.bm-steps');
    const parts = steps ? Array.from(document.querySelectorAll('#chapter-toc ol a[href^="#"]')).map((a) => ({
      id: decodeURIComponent(a.getAttribute('href').slice(1)), label: a.textContent.replace(/\s+/g, ' ').trim()
    })) : [];
    const setStep = (link, part) => {
      link.hidden = !part;
      if (!part) return;
      link.href = '#' + part.id;
      link.querySelector('.bm-sub').textContent = part.label;
    };
    const fillSteps = () => {
      if (!steps) return;
      const shown = parts.filter((p) => { const t = document.getElementById(p.id); return t && t.getClientRects().length; });
      let at = -1;
      shown.forEach((p, i) => { if (document.getElementById(p.id).getBoundingClientRect().top < window.innerHeight * 0.4) at = i; });
      setStep(q('.bm-prev'), at > 0 ? shown[at - 1] : null);
      setStep(q('.bm-next'), shown[at + 1] || null);
      steps.hidden = !shown.length;
    };
    const fillContinue = () => {
      const li = q('.bm-continue');
      const last = readLast();
      const ok = last && typeof last.href === 'string' && /^[\w.-]+\.html$/.test(last.href) && last.href !== file;
      li.hidden = !ok;
      if (!ok) return;
      li.querySelector('a').href = last.href + (last.stmt ? '#' + encodeURIComponent(last.stmt) : '');
      li.querySelector('.bm-sub').textContent = [last.title, last.label].filter(Boolean).join(' · ');
    };
    const fillLevel = () => {
      const p = window.dtProgress;
      const row = q('button[data-level]').closest('.bm-row');
      row.hidden = !p;
      if (p) press('level', p.isNew() ? '' : p.level());
    };
    const fill = () => {
      fillContinue(); fillSteps(); fillLevel();
      press('theme', themeNow()); press('look', lookNow());
      say('');
    };

    const isOpen = () => !menu.hidden;
    const setMenu = (open, focusBack) => {
      if (open) fill();
      menu.hidden = !open;
      menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (!open && focusBack) menuBtn.focus();
    };
    menuBtn.hidden = false;
    menuBtn.addEventListener('click', () => setMenu(!isOpen(), false));    // the map closes itself on a click outside it
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && isOpen()) setMenu(false, true); });
    document.addEventListener('click', (e) => { if (isOpen() && !menu.contains(e.target) && !menuBtn.contains(e.target)) setMenu(false, false); });
    menu.addEventListener('focusout', (e) => {
      if (isOpen() && e.relatedTarget && !menu.contains(e.relatedTarget) && e.relatedTarget !== menuBtn) setMenu(false, false);
    });
    menu.addEventListener('click', (e) => {
      const link = e.target.closest('a');
      if (link) { setMenu(false, false); return; }        // going somewhere: the menu gets out of the way
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.theme) {
        const t = b.dataset.theme;
        if (t === 'auto') delete root.dataset.theme; else root.dataset.theme = t;
        try { if (t === 'auto') localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, t); } catch (err) { /* this page only */ }
        press('theme', t);
      } else if (b.dataset.look) {
        const l = b.dataset.look;
        if (l === 'studio') root.dataset.look = 'studio'; else delete root.dataset.look;
        try { if (l === 'studio') localStorage.setItem(LOOK_KEY, l); else localStorage.removeItem(LOOK_KEY); } catch (err) { /* this page only */ }
        press('look', l);
      } else if (b.dataset.level && window.dtProgress) {
        window.dtProgress.setLevel(b.dataset.level);
        press('level', b.dataset.level);
        say(b.dataset.level === 'SL' ? 'Saved: standard level.' : 'Saved: higher level.');
      } else if (b.classList.contains('bm-send') && window.dtProgress) {
        const name = window.dtProgress.sendFile();
        say('Saved to your downloads as ' + name + '. Send it to your teacher the way your teacher asks.');
      }
    });
    window.addEventListener('storage', (e) => {      // another open page changed the colour mode or the look
      if (e.key === THEME_KEY) {
        if (e.newValue === 'light' || e.newValue === 'dark') root.dataset.theme = e.newValue; else delete root.dataset.theme;
        press('theme', themeNow());
      } else if (e.key === LOOK_KEY) {
        if (e.newValue === 'studio') root.dataset.look = 'studio'; else delete root.dataset.look;
        press('look', lookNow());
      }
    });
  }

  // 12. From Check what I know: a chapter opened from a question's "Read this part" link (?from=check) shows a way
  //     back. The check page keeps the run for this browser session, so it carries on at the same question.
  if (kind === 'chapter' && new URLSearchParams(location.search).get('from') === 'check') {
    const q4 = new URLSearchParams(location.search); q4.delete('from');
    try { history.replaceState(null, '', location.pathname + (q4.toString() ? '?' + q4 : '') + location.hash); } catch (e) { /* ignore */ }
    const main = document.querySelector('main');
    if (main) {
      const bar = document.createElement('p');
      bar.className = 'from-check';
      const a = document.createElement('a');
      a.href = 'check.html';
      a.textContent = 'Back to Check what I know';
      bar.appendChild(a);
      main.insertBefore(bar, main.firstChild);
    }
  }

  // 13. My notes (LOOK-SWITCH-BRIEF.md, stage 4): a folded box at the end of each statement section (build.py writes
  //     an empty .my-notes with the statement's code and title). What a student writes stays on this device only
  //     (dt-textbook-notes: { 'A1.1.3': { t: text, h: heading, d: day } }); it is not in the progress code, which goes
  //     to the teacher. "Download all my notes" saves every note, in syllabus order, as a text file.
  const NOTES_KEY = 'dt-textbook-notes';
  const readNotes = () => {
    try { const o = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
  };
  const writeNotes = (o) => {
    try { if (Object.keys(o).length) localStorage.setItem(NOTES_KEY, JSON.stringify(o)); else localStorage.removeItem(NOTES_KEY); return true; } catch (e) { return false; }
  };
  const noteDay = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  const written = (n) => n && typeof n.t === 'string' && n.t.trim() !== '';
  const codeOrder = (c) => c.replace(/\d+/g, (n) => n.padStart(3, '0'));
  function downloadNotes() {
    const o = readNotes();
    const codes = Object.keys(o).filter((c) => written(o[c])).sort((a, b) => (codeOrder(a) < codeOrder(b) ? -1 : 1));
    if (!codes.length) return 0;
    const lines = ['My notes: DT Textbook', 'Downloaded ' + noteDay() + '. The notes are kept in the browser where you wrote them; this file is your copy.', ''];
    codes.forEach((c) => {
      const head = c + (o[c].h ? ' ' + o[c].h : '');
      lines.push(head, '-'.repeat(Math.min(head.length, 60)), o[c].t.trim(), '');
    });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }));
    a.download = 'DT-notes-' + noteDay() + '.txt';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return codes.length;
  }
  const notesSaved = (n) => (n ? 'Saved ' + n + (n === 1 ? ' note' : ' notes') + ' to your downloads as DT-notes-' + noteDay() + '.txt.'
    : 'You have not written any notes yet.');
  window.dtNotes = { download: downloadNotes, message: notesSaved };     // the home page's backup panel (progress.js) uses these

  document.querySelectorAll('.my-notes[data-stmt]').forEach((host) => {
    const code = host.dataset.stmt, title = host.dataset.title || '';
    const make = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };
    const det = make('details', 'mn');
    const sum = make('summary', null, 'My notes');
    sum.appendChild(make('span', 'w-sr', ' on ' + code));     // each box has its own name for a screen reader's list
    const flag = make('span', 'mn-flag');
    sum.appendChild(flag);
    const ta = make('textarea', 'mn-text');
    ta.rows = 4;
    ta.setAttribute('aria-label', 'My notes on ' + code + (title ? ' ' + title : ''));
    ta.placeholder = 'In your own words: the idea, an example, a question to ask in class. Kept on this device only.';
    const foot = make('p', 'mn-foot');
    const status = make('span', 'mn-status');
    status.setAttribute('role', 'status');
    const dl = make('button', 'btn-quiet mn-dl', 'Download all my notes');
    dl.type = 'button';
    foot.append(status, dl);
    det.append(sum, ta, foot);
    host.appendChild(det);

    const showFlag = () => { flag.textContent = ta.value.trim() ? ' · written' : ''; };
    const mine = readNotes()[code];
    if (written(mine)) { ta.value = mine.t; det.open = true; }
    showFlag();

    let timer = 0;
    const save = () => {
      clearTimeout(timer); timer = 0;
      const o = readNotes(), text = ta.value;
      if (text.trim()) o[code] = { t: text, h: title, d: noteDay() }; else delete o[code];
      const ok = writeNotes(o);
      status.textContent = !ok ? 'Not saved: this browser is not keeping data for this page.'
        : (text.trim() ? 'Saved on this device.' : 'Note deleted.');
      showFlag();
    };
    ta.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(save, 600); });
    ta.addEventListener('blur', () => { if (timer) save(); });
    window.addEventListener('pagehide', () => { if (timer) save(); });
    dl.addEventListener('click', () => { if (timer) save(); status.textContent = notesSaved(downloadNotes()); });
  });

  // 14. Back, in the installed app (8 December 2026). Opened from the home screen the book has no browser bar, so no
  //     Back button (and an iPhone has no Back gesture for it). The top bar gets one on every page but the home page;
  //     on a phone it takes Home's place (Home stays in the menu). It goes back within the book, or else home.
  if (standalone && kind !== 'index') {
    document.documentElement.classList.add('is-app');
    const bar = document.querySelector('.topbar-links');
    if (bar) {
      const back = document.createElement('button');
      back.type = 'button';
      back.className = 'tb-btn tb-back';
      back.textContent = 'Back';
      back.setAttribute('aria-label', 'Back to the previous page');
      back.addEventListener('click', () => {
        let inBook = false;
        try { inBook = !!document.referrer && new URL(document.referrer).origin === location.origin; } catch (e) { inBook = false; }
        if (inBook && history.length > 1) history.back(); else location.href = 'index.html';
      });
      bar.insertBefore(back, bar.firstChild);
    }
  }

  // 15. Back to where you were. A link to another part of the same page (a glossary term, a question's statement,
  //     a part the teacher set) leaves a small button that returns to the exact place, then goes away.
  {
    let from = null, link = null, to = '';
    const pill = document.createElement('p');
    pill.className = 'jump-back';
    pill.hidden = true;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = 'Back to where you were';
    pill.appendChild(btn);
    document.body.appendChild(pill);
    const hide = () => { pill.hidden = true; from = null; link = null; to = ''; };
    btn.addEventListener('click', () => {
      const y = from, a = link;
      hide();
      if (y === null) return;
      window.scrollTo({ top: y, behavior: 'auto' });
      if (a && a.isConnected) a.focus({ preventScroll: true });
    });
    document.addEventListener('click', (e) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = e.target.closest && e.target.closest('a[href^="#"]');
      if (!a || a.closest('.book-menu, .book-nav, #chapter-toc, .topbar, .skip-link, .from-check, .t-strip, .jump-back, .pager, .cmap-quick')) return;
      const id = decodeURIComponent(a.getAttribute('href').slice(1));
      if (!id || !document.getElementById(id)) return;
      from = window.scrollY; link = a; to = '#' + id;
      pill.classList.toggle('is-raised', !!document.querySelector('.from-check'));   // above the check page's Back
      pill.hidden = false;
    });
    // the jump itself changes the address; the browser's own Back changes it again, and then the button has done its job
    window.addEventListener('popstate', () => { if (from !== null && decodeURIComponent(location.hash) !== to) hide(); });
  }

  // 5. open folded sections for printing, then fold them again
  const folded = [];
  window.addEventListener('beforeprint', () => {
    document.querySelectorAll('details:not([open])').forEach((d) => { d.open = true; folded.push(d); });
  });
  window.addEventListener('afterprint', () => {
    folded.splice(0).forEach((d) => { d.open = false; });
  });
})();
