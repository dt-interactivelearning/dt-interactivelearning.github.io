/* Interactive framework for the textbook.
   build.py joins this file with every assets/widgets/<chapter>.js into one widgets.js.

   A chapter file registers its tools:
       DTW.register('lever-lab', 'Lever lab', function (body, W) { ... });
   and a chapter's Markdown places one with  [widget: lever-lab].

   Most tools are instances of six data-driven components, so a chapter file usually just
   supplies data and a small draw() function:
       W.calculator(body, spec)   inputs -> computed results with the formula and substitution shown
       W.sorter(body, spec)       items -> categories, with feedback per item and a score
       W.matcher(body, spec)      scenarios, each with options and a reason (a multi-question check)
       W.sliderChart(body, spec)  parameters -> a live SVG drawn by the chapter's draw()
       W.stepper(body, spec)      a sequence of frames (an animation the student steps through)
       W.drill(body, spec)        recognition practice: prompt -> pick the name (or the reverse)

   No libraries. Colours come from the stylesheet so light and dark both work. Without JavaScript
   the surrounding text still carries the idea. */
(function () {
  'use strict';
  var SVGNS = 'http://www.w3.org/2000/svg';
  var W = {};
  window.DTW = W;

  // ------------------------------------------------------------------ DOM helpers
  function setAttrs(n, attrs) {
    if (!attrs) return;
    Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === 'text') n.textContent = v;
      else if (k === 'html') n.innerHTML = v;
      else if (k === 'on') Object.keys(v).forEach(function (ev) { n.addEventListener(ev, v[ev]); });
      else n.setAttribute(k, v === true ? '' : v);
    });
  }
  function append(n, kids) {
    if (kids === undefined || kids === null) return n;
    (Array.isArray(kids) ? kids : [kids]).forEach(function (k) {
      if (k === null || k === undefined || k === false) return;
      n.appendChild(typeof k === 'string' ? document.createTextNode(k) : k);
    });
    return n;
  }
  W.el = function (tag, attrs, kids) { var n = document.createElement(tag); setAttrs(n, attrs); return append(n, kids); };
  W.svg = function (tag, attrs, kids) { var n = document.createElementNS(SVGNS, tag); setAttrs(n, attrs); return append(n, kids); };
  W.append = append;
  W.clear = function (n) { while (n.firstChild) n.removeChild(n.firstChild); return n; };
  W.fmt = function (n, dp) {
    if (!isFinite(n)) return '–';
    return Number(n).toLocaleString('en-GB', { minimumFractionDigits: dp || 0, maximumFractionDigits: dp || 0 });
  };
  W.sig = function (n, s) {                       // s significant figures, plain string
    if (!isFinite(n) || n === 0) return String(n);
    var d = Math.max(0, (s || 3) - 1 - Math.floor(Math.log10(Math.abs(n))));
    return Number(n.toFixed(Math.min(d, 10))).toLocaleString('en-GB', { maximumFractionDigits: Math.min(d, 10) });
  };
  W.ordinal = function (n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
  W.shuffle = function (a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; };
  W.phi = function (z) {                          // standard normal CDF (Abramowitz & Stegun 7.1.26)
    var t = 1 / (1 + 0.3275911 * Math.abs(z) / Math.SQRT2);
    var y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-z * z / 2);
    return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
  };
  W.density = function (x, mu, sd) { var z = (x - mu) / sd; return Math.exp(-z * z / 2) / (sd * Math.sqrt(2 * Math.PI)); };

  // ------------------------------------------------------------------ small controls
  W.segmented = function (name, options, value, onChange) {
    var group = W.el('div', { class: 'seg', role: 'radiogroup', 'aria-label': name });
    options.forEach(function (o) {
      var b = W.el('button', { type: 'button', class: 'seg-btn', role: 'radio', 'data-value': o[0], text: o[1] });
      b.addEventListener('click', function () { onChange(o[0]); });
      group.appendChild(b);
    });
    group.update = function (v) {
      Array.prototype.forEach.call(group.children, function (b) {
        var on = b.getAttribute('data-value') === String(v);
        b.setAttribute('aria-checked', on ? 'true' : 'false');
        b.classList.toggle('is-on', on);
      });
    };
    group.update(value);
    return group;
  };
  W.chip = function (text, onClick, cls) {
    return W.el('button', { type: 'button', class: 'chip' + (cls ? ' ' + cls : ''), text: text, on: { click: onClick } });
  };
  W.slider = function (p, onInput) {              // p: {key,label,unit,min,max,step,value}
    var input = W.el('input', { type: 'range', min: p.min, max: p.max, step: p.step || 1, value: p.value, 'aria-label': p.label });
    var label = W.el('label', { class: 'w-slider-label' });
    var row = W.el('div', { class: 'w-slider-row' }, [label, input]);
    row.setValue = function (v) { input.value = v; row.refresh(); };
    row.refresh = function () { label.textContent = p.label + ': ' + W.fmt(Number(input.value), p.dp || 0) + (p.unit ? ' ' + p.unit : ''); };
    input.addEventListener('input', function () { row.refresh(); onInput(Number(input.value)); });
    row.refresh();
    return row;
  };
  W.number = function (p, onInput) {              // a typed number input
    var input = W.el('input', { type: 'number', min: p.min, max: p.max, step: p.step || 'any', value: p.value, 'aria-label': p.label, class: 'w-num' });
    var row = W.el('label', { class: 'w-num-row' }, [W.el('span', { class: 'w-num-label', text: p.label }), input, p.unit ? W.el('span', { class: 'w-num-unit', text: p.unit }) : null]);
    row.setValue = function (v) { input.value = v; };
    row.value = function () { return input.value === '' ? NaN : Number(input.value); };
    input.addEventListener('input', function () { onInput(row.value()); });
    return row;
  };
  W.source = function (text) { return text ? W.el('p', { class: 'w-source', text: text }) : null; };
  W.intro = function (text) { return text ? W.el('p', { class: 'w-intro', html: text }) : null; };
  W.status = function (cls) { return W.el('div', { class: cls || 'w-readout', role: 'status', 'aria-live': 'polite' }); };

  // ------------------------------------------------------------------ SVG helpers
  W.arrow = function (root, x1, y1, x2, y2, cls, head) {
    head = head || 8;
    var a = Math.atan2(y2 - y1, x2 - x1);
    var bx = x2 - head * Math.cos(a), by = y2 - head * Math.sin(a);
    root.appendChild(W.svg('line', { x1: x1, y1: y1, x2: bx, y2: by, class: cls || 'w-arrow' }));
    var p = [[x2, y2], [bx - head * 0.6 * Math.sin(a), by + head * 0.6 * Math.cos(a)], [bx + head * 0.6 * Math.sin(a), by - head * 0.6 * Math.cos(a)]];
    root.appendChild(W.svg('polygon', { points: p.map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '), class: (cls || 'w-arrow') + ' w-arrow-head' }));
  };
  W.text = function (root, x, y, str, cls, anchor) {
    return root.appendChild(W.svg('text', { x: x, y: y, class: cls || 'w-text', 'text-anchor': anchor || 'start', text: str }));
  };
  W.chart = function (root, opts) {               // simple x/y axes; returns scale functions
    var Wd = opts.width, H = opts.height, pl = opts.padL || 44, pr = opts.padR || 12, pt = opts.padT || 14, pb = opts.padB || 34;
    var sx = function (x) { return pl + (x - opts.x0) / (opts.x1 - opts.x0) * (Wd - pl - pr); };
    var sy = function (y) { return H - pb - (y - opts.y0) / (opts.y1 - opts.y0) * (H - pt - pb); };
    root.appendChild(W.svg('line', { x1: pl, y1: H - pb, x2: Wd - pr, y2: H - pb, class: 'w-axis' }));
    root.appendChild(W.svg('line', { x1: pl, y1: pt, x2: pl, y2: H - pb, class: 'w-axis' }));
    (opts.xTicks || []).forEach(function (t) {
      root.appendChild(W.svg('line', { x1: sx(t), x2: sx(t), y1: H - pb, y2: H - pb + 5, class: 'w-axis' }));
      W.text(root, sx(t), H - pb + 18, W.fmt(t, opts.xDp || 0), 'w-tick', 'middle');
    });
    (opts.yTicks || []).forEach(function (t) {
      root.appendChild(W.svg('line', { x1: pl - 5, x2: pl, y1: sy(t), y2: sy(t), class: 'w-axis' }));
      W.text(root, pl - 8, sy(t) + 4, W.fmt(t, opts.yDp || 0), 'w-tick', 'end');
    });
    if (opts.xLabel) W.text(root, Wd - pr, H - 2, opts.xLabel, 'w-tick', 'end');
    if (opts.yLabel) W.text(root, pl + 4, pt + 2, opts.yLabel, 'w-tick', 'start');
    return { sx: sx, sy: sy, w: Wd, h: H };
  };

  // ------------------------------------------------------------------ quick checks (built by build.py)
  function initCheck(box) {
    var feedback = box.querySelector('.qc-feedback'), why = box.querySelector('.qc-why');
    var buttons = box.querySelectorAll('.qc-option');
    var first = true;                                  // the first tap of this visit is the honest measure
    // a tick or a cross beside the letter, and the words for screen readers: right and wrong are not colour alone
    function mark(b, ok) {
      var m = document.createElement('span'); m.className = 'qc-mark'; m.setAttribute('aria-hidden', 'true');
      m.textContent = ok ? '\u2713' : '\u2717';
      var t = document.createElement('span'); t.className = 'w-sr'; t.textContent = ok ? ' (correct)' : ' (not right)';
      var l = b.querySelector('.qc-letter');
      if (l && l.nextSibling) b.insertBefore(m, l.nextSibling); else b.appendChild(m);
      b.appendChild(t);
    }
    Array.prototype.forEach.call(buttons, function (b) {
      b.addEventListener('click', function () {
        if (box.classList.contains('is-done')) return;
        var ok = b.getAttribute('data-correct') === '1';
        if (!b.querySelector('.qc-mark')) mark(b, ok);
        W.record(box, ok, first); first = false;
        if (ok) {
          b.classList.add('is-right'); box.classList.add('is-done');
          Array.prototype.forEach.call(buttons, function (o) { o.setAttribute('aria-disabled', 'true'); });
          feedback.textContent = 'Correct.'; feedback.className = 'qc-feedback is-right';
          if (why) why.hidden = false;
        } else {
          b.classList.add('is-wrong'); b.setAttribute('aria-disabled', 'true');
          feedback.textContent = 'Not quite. Think about it again and try another option.'; feedback.className = 'qc-feedback is-wrong';
        }
      });
    });
  }
  // results of quick checks, kept per device for the "weakest statements" view
  var CHECK_KEY = 'dt-textbook-checks';
  // Per statement: right and wrong taps, a = attempts (visits on which it was tried), fr = attempts whose
  // first tap was right, last = date. box is the quick-check element, or a statement code as a string.
  W.record = function (box, ok, first) {
    try {
      var key = typeof box === 'string' ? box : (box.getAttribute('data-stmt') || (location.pathname.split('/').pop() + '#' + box.id));
      var all = JSON.parse(localStorage.getItem(CHECK_KEY) || '{}');
      var r = all[key] || { right: 0, wrong: 0 };
      if (ok) r.right++; else r.wrong++;
      if (first) { r.a = (r.a || 0) + 1; if (ok) r.fr = (r.fr || 0) + 1; }
      var d = new Date(); r.last = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
      all[key] = r;
      localStorage.setItem(CHECK_KEY, JSON.stringify(all));
    } catch (e) { /* storage unavailable: nothing to do */ }
  };
  // true when a statement's results say it needs work: first attempts mostly wrong, or (older data) more wrong than right
  W.isWeak = function (r) {
    if (!r) return false;
    if (r.a) return (r.fr || 0) / r.a < 0.5;
    return r.wrong >= 1 && r.wrong >= r.right;
  };
  W.checkResults = function () { try { return JSON.parse(localStorage.getItem(CHECK_KEY) || '{}'); } catch (e) { return {}; } };

  // ------------------------------------------------------------------ tool use (docs/briefs/TOOL-USE-BRIEF.md)
  // Per tool name: n = visits on which it was used, u = the last day used; for a tool with a score,
  // r of t = the best result right first time, d = the day it was reached. Kept on this device only.
  var TOOL_KEY = 'dt-textbook-tools';
  var usedNow = {};                                   // tools used on this visit, so a visit counts once
  function dayStr() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  W.toolResults = function () {
    try { var v = JSON.parse(localStorage.getItem(TOOL_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; } catch (e) { return {}; }
  };
  function saveTool(name, change) {
    try {
      var all = W.toolResults(), r = all[name] && typeof all[name] === 'object' ? all[name] : {};
      change(r);
      all[name] = r;
      localStorage.setItem(TOOL_KEY, JSON.stringify(all));
      return r;
    } catch (e) { return null; }      // storage unavailable: the tool still works
  }
  function toolName(node) { var w = node && node.closest ? node.closest('.widget[data-widget]') : null; return w ? w.getAttribute('data-widget') : ''; }
  function markTool(name, r) {
    if (!r || !r.n) return;
    var text = r.t ? 'Best: ' + r.r + ' of ' + r.t + ' right first time' : 'Used';
    Array.prototype.forEach.call(document.querySelectorAll('.widget[data-widget="' + name + '"]'), function (w) {
      var kicker = w.querySelector('.widget-kicker'), fold = w.closest('details.widget-extra');
      [kicker, fold && fold.querySelector('summary')].forEach(function (host) {
        if (!host) return;
        var m = host.querySelector('.tool-mark');
        if (!m) { host.appendChild(document.createTextNode(' ')); m = W.el('span', { class: 'tool-mark' }); host.appendChild(m); }
        m.textContent = text;
        m.classList.toggle('has-score', !!r.t);
      });
    });
  }
  // the first real action on a visit: a control changed, a button pressed, a focusable part chosen
  W.toolUsed = function (node) {
    var name = typeof node === 'string' ? node : toolName(node);
    if (!name || usedNow[name]) return;
    usedNow[name] = true;
    markTool(name, saveTool(name, function (r) { r.n = (r.n || 0) + 1; r.u = dayStr(); }));
    try { window.dispatchEvent(new Event('dt-tooluse')); } catch (e) { /* old browser: the count updates on the next visit */ }
  };
  // a tool reached its end: right first time out of total. The best result is kept; a worse run never lowers it.
  W.toolDone = function (node, right, total) {
    var name = typeof node === 'string' ? node : toolName(node);
    right = Math.max(0, Math.round(Number(right) || 0)); total = Math.max(0, Math.round(Number(total) || 0));
    if (!name || !total || right > total) return;
    W.toolUsed(name);
    markTool(name, saveTool(name, function (r) {
      if (!r.t || right / total > r.r / r.t || (right / total === r.r / r.t && total > r.t)) { r.r = right; r.t = total; r.d = dayStr(); }
    }));
  };
  var ACT = 'button, input, select, textarea, [role="button"], [role="slider"], [role="tab"], [tabindex]';
  function listenForUse(w) {
    var body = w.querySelector('.widget-body');
    if (!body) return;
    var used = function (e) { if (e && e.isTrusted === false) return; W.toolUsed(w.getAttribute('data-widget')); };   // only a person's action counts
    body.addEventListener('input', used, true);
    body.addEventListener('change', used, true);
    body.addEventListener('click', function (e) {
      if (e.isTrusted === false) return;
      var t = e.target.closest ? e.target.closest(ACT) : null;
      if (t && body.contains(t) && !t.closest('a[href], summary')) used(e);
    }, true);
    body.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      var t = e.target.closest ? e.target.closest('[tabindex], [role="button"]') : null;
      if (t && body.contains(t) && !t.matches('button, input, select, textarea, a[href], summary')) used(e);   // buttons and inputs already send click or input
    }, true);
  }

  // ------------------------------------------------------------------ component: calculator
  W.calculator = function (body, spec) {
    var values = {};
    var rows = {};
    var out = W.status('w-readout');
    var controls = W.el('div', { class: 'w-calc-inputs' });
    spec.inputs.forEach(function (p) {
      values[p.key] = p.value;
      var row = (p.type === 'number' ? W.number : W.slider)(p, function (v) { values[p.key] = v; draw(); });
      rows[p.key] = row;
      controls.appendChild(row);
    });
    var presets = null;
    if (spec.presets && spec.presets.length) {
      presets = W.el('div', { class: 'w-presets' }, [W.el('span', { class: 'w-presets-label', text: 'Try: ' })]);
      spec.presets.forEach(function (pr) {
        presets.appendChild(W.chip(pr.label, function () {
          Object.keys(pr.values).forEach(function (k) { values[k] = pr.values[k]; if (rows[k]) rows[k].setValue(pr.values[k]); });
          draw();
        }));
      });
    }
    append(body, [W.intro(spec.intro), controls, presets, out, W.source(spec.source)]);
    function draw() {
      var res = spec.compute(values) || [];
      W.clear(out);
      if (spec.formula) out.appendChild(W.el('p', { class: 'w-formula', html: typeof spec.formula === 'function' ? spec.formula(values, res) : spec.formula }));
      res.forEach(function (r) {
        out.appendChild(W.el('p', { class: 'w-result' + (r.cls ? ' ' + r.cls : '') }, [
          r.label ? W.el('span', { class: 'w-result-label', text: r.label + ' ' }) : null,
          W.el('strong', { text: r.value + (r.unit ? ' ' + r.unit : '') }),
          r.note ? W.el('span', { class: 'w-result-note', text: ' ' + r.note }) : null
        ]));
      });
    }
    draw();
    return { redraw: draw, values: values };
  };

  // ------------------------------------------------------------------ component: sorter
  W.sorter = function (body, spec) {
    // The score is shown; a hidden live region speaks each item's reason and the score together, so a
    // screen reader hears why an answer is right or wrong, not only the running score.
    var score = W.el('p', { class: 'w-score' }), list = W.el('ol', { class: 'ds-list' });
    var said = W.el('p', { class: 'w-sr', role: 'status', 'aria-live': 'polite' });
    var answered = 0, right = 0;
    var items = spec.shuffle ? W.shuffle(spec.items) : spec.items;
    append(body, [W.intro(spec.intro), list, score, said, W.source(spec.source)]);
    items.forEach(function (item) {
      var why = W.el('p', { class: 'ds-why', hidden: true });
      var opts = W.el('div', { class: 'ds-opts', role: 'group', 'aria-label': 'Category for: ' + item.text });
      var done = false;
      spec.categories.forEach(function (c) {
        var b = W.chip(c.label, function () {
          if (done) return;
          done = true; answered++;
          var ok = c.key === item.cat;
          if (ok) right++;
          Array.prototype.forEach.call(opts.children, function (o) {
            o.setAttribute('aria-disabled', 'true');
            if (o.getAttribute('data-key') === item.cat) o.classList.add('is-right');
          });
          if (!ok) b.classList.add('is-wrong');
          var catLabel = spec.categories.filter(function (x) { return x.key === item.cat; })[0].label;
          why.textContent = (ok ? 'Correct. ' : 'It is ' + catLabel + '. ') + (item.why || '');
          why.className = 'ds-why ' + (ok ? 'is-right' : 'is-wrong'); why.hidden = false;
          score.textContent = answered === items.length ? 'You scored ' + right + ' out of ' + items.length + '.' : right + ' correct out of ' + answered + ' so far.';
          said.textContent = why.textContent + ' ' + score.textContent;
          if (answered === items.length) W.toolDone(body, right, items.length);
        });
        b.setAttribute('data-key', c.key);
        opts.appendChild(b);
      });
      list.appendChild(W.el('li', { class: 'ds-item' }, [W.el('span', { class: 'ds-text', html: item.text }), opts, why]));
    });
  };

  // ------------------------------------------------------------------ component: matcher (scenarios)
  W.matcher = function (body, spec) {
    var i = 0, right = 0, tries = 0;
    var card = W.el('div', { class: 'w-scenario' });
    var nav = W.el('div', { class: 'w-actions' });
    var progress = W.el('p', { class: 'w-progress' });
    var scenarios = spec.shuffle ? W.shuffle(spec.scenarios) : spec.scenarios;
    append(body, [W.intro(spec.intro), progress, card, nav, W.source(spec.source)]);
    function show() {
      W.clear(card); W.clear(nav);
      if (i >= scenarios.length) {
        card.appendChild(W.el('p', { class: 'w-score', text: 'Finished: ' + right + ' of ' + scenarios.length + ' right first time.' }));
        W.toolDone(body, right, scenarios.length);
        nav.appendChild(W.el('button', { type: 'button', class: 'btn-quiet', text: 'Start again', on: { click: function () { i = 0; right = 0; show(); } } }));
        progress.textContent = '';
        return;
      }
      var s = scenarios[i], done = false, firstTry = true;
      progress.textContent = 'Scenario ' + (i + 1) + ' of ' + scenarios.length;
      card.appendChild(W.el('p', { class: 'w-scenario-prompt', html: s.prompt }));
      if (s.figure) card.appendChild(W.el('div', { class: 'w-scenario-figure', html: s.figure }));
      var feedback = W.status('w-feedback');
      var ol = W.el('ol', { class: 'qc-options' });
      var options = spec.shuffleOptions === false ? s.options : W.shuffle(s.options);
      options.forEach(function (o, k) {
        var b = W.el('button', { type: 'button', class: 'qc-option' }, [W.el('span', { class: 'qc-letter', text: 'ABCDEFGH'[k] }), W.el('span', { class: 'qc-text', html: o.text })]);
        b.addEventListener('click', function () {
          if (done) return;
          if (o.ok) {
            done = true; if (firstTry) right++;
            b.classList.add('is-right');
            Array.prototype.forEach.call(ol.querySelectorAll('.qc-option'), function (x) { x.setAttribute('aria-disabled', 'true'); });
            feedback.className = 'w-feedback is-right'; feedback.innerHTML = '<strong>Correct.</strong> ' + (o.why || s.why || '');
            nav.appendChild(W.el('button', { type: 'button', class: 'btn-primary', text: i + 1 < scenarios.length ? 'Next scenario' : 'Finish', on: { click: function () { i++; show(); } } }));
          } else {
            firstTry = false;
            b.classList.add('is-wrong'); b.setAttribute('aria-disabled', 'true');
            feedback.className = 'w-feedback is-wrong'; feedback.innerHTML = '<strong>Not quite.</strong> ' + (o.why || 'Try another option.');
          }
        });
        ol.appendChild(W.el('li', null, b));
      });
      card.appendChild(ol); card.appendChild(feedback);
    }
    show();
  };

  // ------------------------------------------------------------------ component: slider chart
  W.sliderChart = function (body, spec) {
    var values = {}, rows = {};
    var chart = W.el('div', { class: 'w-chart' });
    var readout = W.status('w-readout');
    var controls = W.el('div', { class: 'w-controls-col' });
    (spec.params || []).forEach(function (p) {
      values[p.key] = p.value;
      var row;
      if (p.type === 'choice') {
        row = W.segmented(p.label, p.options, p.value, function (v) { values[p.key] = v; row.update(v); draw(); });
      } else {
        row = W.slider(p, function (v) { values[p.key] = v; draw(); });
      }
      rows[p.key] = row; controls.appendChild(row);
    });
    var presets = null;
    if (spec.presets && spec.presets.length) {
      presets = W.el('div', { class: 'w-presets' });
      spec.presets.forEach(function (pr) {
        presets.appendChild(W.chip(pr.label, function () {
          Object.keys(pr.values).forEach(function (k) { values[k] = pr.values[k]; if (rows[k] && rows[k].setValue) rows[k].setValue(pr.values[k]); if (rows[k] && rows[k].update) rows[k].update(pr.values[k]); });
          draw();
        }));
      });
    }
    append(body, spec.controlsFirst ? [W.intro(spec.intro), controls, presets, chart, readout, W.source(spec.source)]
                                    : [W.intro(spec.intro), chart, controls, presets, readout, W.source(spec.source)]);
    function draw() {
      var width = Math.max(320, Math.min(spec.width || 640, chart.clientWidth || 640));
      var height = spec.height ? (typeof spec.height === 'function' ? spec.height(width) : spec.height) : Math.round(width * 0.45);
      var root = W.svg('svg', { viewBox: '0 0 ' + width + ' ' + height, class: 'w-svg', role: 'img', 'aria-label': spec.ariaLabel || 'Diagram' });
      spec.draw(root, values, { w: width, h: height, W: W });
      W.clear(chart); chart.appendChild(root);
      if (spec.readout) { W.clear(readout); var r = spec.readout(values); if (typeof r === 'string') readout.innerHTML = r; else if (r) readout.appendChild(r); }
    }
    draw();
    var lastW = chart.clientWidth, timer = null;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { if (chart.clientWidth !== lastW) { lastW = chart.clientWidth; draw(); } }, 150); });
    return { redraw: draw, values: values };
  };

  // ------------------------------------------------------------------ component: stepper
  W.stepper = function (body, spec) {
    var i = 0;
    var stage = W.el('div', { class: 'w-stage' });
    var title = W.el('p', { class: 'w-step-title' });
    var text = W.el('p', { class: 'w-step-text' });
    var dots = W.el('div', { class: 'w-dots', role: 'tablist' });
    var prev = W.el('button', { type: 'button', class: 'btn-quiet', text: 'Back', on: { click: function () { if (i > 0) { i--; show(); } } } });
    var next = W.el('button', { type: 'button', class: 'btn-primary', text: 'Next', on: { click: function () { if (i < spec.steps.length - 1) { i++; show(); } } } });
    spec.steps.forEach(function (s, k) {
      dots.appendChild(W.el('button', { type: 'button', class: 'w-dot', role: 'tab', 'aria-label': 'Step ' + (k + 1), on: { click: function () { i = k; show(); } } }));
    });
    append(body, [W.intro(spec.intro), stage, title, text, W.el('div', { class: 'w-actions' }, [prev, next, dots]), W.source(spec.source)]);
    function show() {
      var s = spec.steps[i];
      var width = Math.max(320, Math.min(spec.width || 560, stage.clientWidth || 560));
      var height = spec.height || Math.round(width * 0.5);
      var root = W.svg('svg', { viewBox: '0 0 ' + width + ' ' + height, class: 'w-svg', role: 'img', 'aria-label': s.title });
      (s.draw || spec.draw)(root, i, { w: width, h: height, W: W });
      W.clear(stage); stage.appendChild(root);
      title.textContent = 'Step ' + (i + 1) + ' of ' + spec.steps.length + ': ' + s.title;
      text.innerHTML = s.text || '';
      prev.disabled = i === 0; next.disabled = i === spec.steps.length - 1;
      Array.prototype.forEach.call(dots.children, function (d, k) { d.classList.toggle('is-on', k === i); d.setAttribute('aria-selected', k === i ? 'true' : 'false'); });
    }
    show();
  };

  // ------------------------------------------------------------------ component: drill
  function hideSvg(node) { Array.prototype.forEach.call(node.querySelectorAll('svg'), function (v) { v.setAttribute('aria-hidden', 'true'); }); }
  W.drill = function (body, spec) {
    // items: [{name, svg (string) or text, hint}]; shows a prompt and four names (or a name and four pictures)
    var mode = spec.mode || 'name';          // 'name': see picture, pick name; 'picture': see name, pick picture; 'both': alternate
    var i = 0, right = 0, order = W.shuffle(spec.items.map(function (_, k) { return k; }));
    var card = W.el('div', { class: 'w-drill' });
    var progress = W.el('p', { class: 'w-progress' });
    var nav = W.el('div', { class: 'w-actions' });
    append(body, [W.intro(spec.intro), progress, card, nav, W.source(spec.source)]);
    function pick(k, n) {
      var pool = spec.items.map(function (_, j) { return j; }).filter(function (j) { return j !== k; });
      var opts = W.shuffle(pool).slice(0, n - 1).concat([k]);
      return W.shuffle(opts);
    }
    function show() {
      W.clear(card); W.clear(nav);
      if (i >= order.length) {
        card.appendChild(W.el('p', { class: 'w-score', text: 'Finished: ' + right + ' of ' + order.length + ' right first time.' }));
        W.toolDone(body, right, order.length);
        nav.appendChild(W.el('button', { type: 'button', class: 'btn-quiet', text: 'Again', on: { click: function () { i = 0; right = 0; order = W.shuffle(order); show(); } } }));
        progress.textContent = ''; return;
      }
      var k = order[i], item = spec.items[k];
      var byName = mode === 'name' || (mode === 'both' && i % 2 === 0);
      progress.textContent = (i + 1) + ' of ' + order.length;
      var first = true, done = false;
      var feedback = W.status('w-feedback');
      if (byName) {
        // item.desc says what a picture shows without naming it ("a wheel with a rope over it, one end fixed"), so the
        // drill can be answered with a screen reader; without it the picture is announced only as a picture.
        var pic = item.svg ? W.el('div', { class: 'w-drill-pic', html: item.svg, role: 'img', 'aria-label': item.desc || 'Picture (no text description)' }) : null;
        if (pic) hideSvg(pic);
        card.appendChild(W.el('div', { class: 'w-drill-prompt' }, pic || W.el('p', { class: 'w-scenario-prompt', html: item.text })));
        card.appendChild(W.el('p', { class: 'w-drill-q', text: spec.question || 'What is this?' }));
      } else {
        card.appendChild(W.el('p', { class: 'w-drill-q', html: (spec.reverseQuestion || 'Which one is') + ' <strong>' + item.name + '</strong>?' }));
      }
      var grid = W.el('div', { class: byName ? 'w-drill-names' : 'w-drill-pics' });
      var choices = pick(k, Math.min(4, spec.items.length));
      choices.forEach(function (j, n) {
        var o = spec.items[j];
        var b = byName ? W.el('button', { type: 'button', class: 'qc-option', html: '<span class="qc-text">' + o.name + '</span>' })
                       : W.el('button', { type: 'button', class: 'w-drill-pic-btn', html: o.svg || o.text,
                                      'aria-label': 'Picture ' + (n + 1) + ' of ' + choices.length + (o.desc ? ': ' + o.desc : '') });
        if (!byName) hideSvg(b);
        b.addEventListener('click', function () {
          if (done) return;
          if (j === k) {
            done = true; if (first) right++;
            b.classList.add('is-right');
            Array.prototype.forEach.call(grid.children, function (x) { x.setAttribute('aria-disabled', 'true'); });
            feedback.className = 'w-feedback is-right'; feedback.innerHTML = '<strong>' + item.name + '.</strong> ' + (item.hint || '');
            nav.appendChild(W.el('button', { type: 'button', class: 'btn-primary', text: 'Next', on: { click: function () { i++; show(); } } }));
          } else {
            first = false; b.classList.add('is-wrong'); b.setAttribute('aria-disabled', 'true');
            feedback.className = 'w-feedback is-wrong'; feedback.textContent = 'No, that is ' + o.name.toLowerCase() + '. Try again.';
          }
        });
        grid.appendChild(b);
      });
      card.appendChild(grid); card.appendChild(feedback);
    }
    show();
  };

  // ------------------------------------------------------------------ registry and start-up
  var REG = {};
  W.register = function (name, label, fn) { REG[name] = { label: label, fn: fn }; };
  function start(w) {
    if (w.classList.contains('is-ready') || w.classList.contains('is-failed')) return;
    var r = REG[w.getAttribute('data-widget')];
    var body = w.querySelector('.widget-body');
    if (!r || !body) return;
    W.clear(body);
    listenForUse(w);
    try { r.fn(body, W); w.classList.add('is-ready'); }
    catch (err) {
      w.classList.add('is-failed');
      body.appendChild(W.el('p', { class: 'widget-fallback', text: 'This interactive could not start.' }));
      if (window.console) console.error('widget ' + w.getAttribute('data-widget') + ':', err);
    }
  }
  // A statement with two quick checks (:::check alt) shows one: the first on attempts 0, 2, 4…, the other on 1, 3, 5…
  // so a student who returns meets a question they have not just answered. Results stay keyed by statement.
  function pairChecks() {
    var res = W.checkResults();
    Array.prototype.forEach.call(document.querySelectorAll('.quick-check[data-alt]'), function (alt) {
      var main = alt.previousElementSibling;
      if (!main || !main.classList.contains('quick-check') || main.getAttribute('data-stmt') !== alt.getAttribute('data-stmt')) { alt.hidden = false; return; }
      var r = res[alt.getAttribute('data-stmt')] || {};
      var second = (r.a || 0) % 2 === 1;
      main.hidden = second; alt.hidden = !second;
      main.setAttribute('data-pair', 'first'); alt.setAttribute('data-pair', 'second');
    });
  }
  W.init = function () {
    pairChecks();
    Array.prototype.forEach.call(document.querySelectorAll('.quick-check'), initCheck);
    var past = W.toolResults();      // what this device already knows: shown on each tool, folded or not
    Object.keys(past).forEach(function (name) { if (/^[\w-]{1,60}$/.test(name)) markTool(name, past[name]); });
    Array.prototype.forEach.call(document.querySelectorAll('.widget[data-widget]'), function (w) {
      // an extra tool waits, folded, until it is first opened: a tool built while hidden measures itself as zero wide
      var fold = w.closest('details.widget-extra');
      if (fold && !fold.open) {
        fold.addEventListener('toggle', function once() {
          if (!fold.open) return;
          fold.removeEventListener('toggle', once);
          start(w);
        });
        return;
      }
      start(w);
    });
  };
})();


/* ---- A1.1.js ---- */
/* A1.1 Ergonomics: percentile explorer, the average pilot, handle size and torque. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear, fmt = W.fmt, ordinal = W.ordinal, phi = W.phi, density = W.density, segmented = W.segmented;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ percentile explorer
  // Figures from Pheasant, Bodyspace (2nd ed.), Table 10.11, US adults aged 19-65 (medians and standard
  // deviations, in mm; the reach row is the standing vertical grip reach). The normal curve is an approximation.
  var BODY = {
    clearance: {
      dim: 'stature', range: [1400, 2100],
      women: { mu: 1625, sd: 64 }, men: { mu: 1755, sd: 71 },
      line: 'Door height', fitWord: 'fit under it', missWord: 'would have to duck'
    },
    reach: {
      dim: 'standing vertical grip reach', range: [1650, 2450],
      women: { mu: 1925, sd: 73 }, men: { mu: 2080, sd: 80 },
      line: 'Shelf height', fitWord: 'can reach it', missWord: 'cannot reach it'
    }
  };

  function initPercentile(body) {
    var state = { task: 'clearance', pop: 'mixed', value: 1872 };
    var chart = el('div', { class: 'pc-chart' });
    var readout = el('div', { class: 'pc-readout', role: 'status', 'aria-live': 'polite' });
    var detail = el('p', { class: 'pc-detail' });
    var slider = el('input', { type: 'range', class: 'pc-slider', min: 1400, max: 2100, step: 5, 'aria-label': 'Design height in millimetres' });
    var sliderLabel = el('label', { class: 'pc-slider-label' });
    var presets = el('div', { class: 'pc-presets' });

    var taskSeg = segmented('Design task', [['clearance', 'Clearance: a doorway'], ['reach', 'Reach: a top shelf']], state.task, function (v) {
      state.task = v;
      var d = BODY[v];
      state.value = v === 'clearance' ? Math.round(d.men.mu + 1.645 * d.men.sd) : Math.round(d.women.mu - 1.645 * d.women.sd);
      draw();
    });
    var popSeg = segmented('Users', [['women', 'Women'], ['men', 'Men'], ['mixed', 'Everyone']], state.pop, function (v) { state.pop = v; draw(); });

    slider.addEventListener('input', function () { state.value = Number(slider.value); draw(); });

    append(body, [
      el('div', { class: 'w-controls' }, [taskSeg, popSeg]),
      chart,
      el('div', { class: 'pc-slider-row' }, [sliderLabel, slider]),
      presets,
      readout,
      detail,
      el('p', { class: 'w-source', text: 'Data: Pheasant, Bodyspace, Table 10.11 (US adults aged 19 to 65), drawn as normal curves. No allowance is made for shoes, hats or a safety margin; Bodyspace suggests adding about 25 mm for men\'s shoes, 45 mm for women\'s, 25 mm for a hat and 35 mm for a protective helmet.' })
    ]);

    function pctFor(g, v) { return phi((v - g.mu) / g.sd); }

    function draw() {
      var d = BODY[state.task], v = state.value;
      taskSeg.update(state.task); popSeg.update(state.pop);
      slider.min = d.range[0]; slider.max = d.range[1]; slider.value = v;
      sliderLabel.textContent = d.line + ': ' + fmt(v) + ' mm';

      // presets
      clear(presets);
      [['5th percentile woman', d.women, -1.645], ['50th percentile woman', d.women, 0],
       ['50th percentile man', d.men, 0], ['95th percentile man', d.men, 1.645]].forEach(function (p) {
        var val = Math.round(p[1].mu + p[2] * p[1].sd);
        presets.appendChild(el('button', { type: 'button', class: 'chip', text: p[0] + ' · ' + fmt(val),
          on: { click: function () { state.value = val; draw(); } } }));
      });

      // who is accommodated
      var groups = state.pop === 'mixed' ? ['women', 'men'] : [state.pop];
      var fitShare = function (g) { var below = pctFor(d[g], v); return state.task === 'clearance' ? below : 1 - below; };
      var total = groups.reduce(function (s, g) { return s + fitShare(g); }, 0) / groups.length;
      var who = state.pop === 'mixed' ? 'everyone' : state.pop;
      clear(readout);
      append(readout, [
        el('span', { class: 'pc-big', text: fmt(total * 100, total > 0.995 || total < 0.005 ? 1 : 0) + '%' }),
        el('span', { class: 'pc-big-label', text: ' of ' + who + ' ' + d.fitWord + '. ' }),
        el('span', { class: 'pc-miss', text: fmt((1 - total) * 100, (1 - total) < 0.005 && total < 1 ? 1 : 0) + '% ' + d.missWord + '.' })
      ]);
      detail.textContent = 'A ' + d.line.toLowerCase() + ' of ' + fmt(v) + ' mm is the ' +
        ['women', 'men'].map(function (g) {
          var p = Math.round(pctFor(d[g], v) * 100);
          p = Math.min(99, Math.max(1, p));
          return ordinal(p) + ' percentile of ' + d.dim + ' for ' + g;
        }).join(' and the ') + '.';

      // chart
      // draw at the box's real width (within limits) so the labels stay readable on a phone
      var W = Math.max(340, Math.min(640, chart.clientWidth || 640)), H = W < 480 ? 210 : 230;
      var padL = 12, padR = 12, padT = 18, padB = 34;
      var x0 = d.range[0], x1 = d.range[1];
      var sx = function (x) { return padL + (x - x0) / (x1 - x0) * (W - padL - padR); };
      var peak = Math.max(density(d.women.mu, d.women.mu, d.women.sd), density(d.men.mu, d.men.mu, d.men.sd));
      var sy = function (y) { return H - padB - y / peak * (H - padT - padB); };
      var root = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, class: 'pc-svg', role: 'img',
        'aria-label': 'Distribution of ' + d.dim + ' for women and men, with the chosen height marked' });

      ['women', 'men'].forEach(function (g) {
        var on = groups.indexOf(g) !== -1, gd = d[g], pts = [], fill = [];
        for (var x = x0; x <= x1; x += 5) pts.push(sx(x).toFixed(1) + ',' + sy(density(x, gd.mu, gd.sd)).toFixed(1));
        // shaded region = the users this design accommodates
        var a = state.task === 'clearance' ? x0 : Math.max(x0, v), b = state.task === 'clearance' ? Math.min(x1, v) : x1;
        if (on && b > a) {
          fill.push(sx(a).toFixed(1) + ',' + sy(0).toFixed(1));
          for (var xx = a; xx <= b; xx += 5) fill.push(sx(xx).toFixed(1) + ',' + sy(density(xx, gd.mu, gd.sd)).toFixed(1));
          fill.push(sx(b).toFixed(1) + ',' + sy(density(b, gd.mu, gd.sd)).toFixed(1));
          fill.push(sx(b).toFixed(1) + ',' + sy(0).toFixed(1));
          root.appendChild(svg('polygon', { points: fill.join(' '), class: 'pc-fill pc-' + g }));
        }
        root.appendChild(svg('polyline', { points: pts.join(' '), class: 'pc-curve pc-' + g + (on ? '' : ' is-off') }));
        var lx = sx(gd.mu), ly = sy(density(gd.mu, gd.mu, gd.sd)) - 6;
        root.appendChild(svg('text', { x: lx, y: ly, class: 'pc-label pc-' + g + (on ? '' : ' is-off'), 'text-anchor': 'middle', text: g === 'women' ? 'Women' : 'Men' }));
      });

      // axis
      root.appendChild(svg('line', { x1: padL, x2: W - padR, y1: sy(0), y2: sy(0), class: 'pc-axis' }));
      for (var t = Math.ceil(x0 / 100) * 100; t <= x1; t += 100) {
        root.appendChild(svg('line', { x1: sx(t), x2: sx(t), y1: sy(0), y2: sy(0) + 5, class: 'pc-axis' }));
        if ((t / 100) % 2 === 0 && Math.abs(sx(t) - (W - padR)) > 40) root.appendChild(svg('text', { x: sx(t), y: sy(0) + 19, class: 'pc-tick', 'text-anchor': 'middle', text: fmt(t) }));
      }
      root.appendChild(svg('text', { x: W - padR, y: H - 2, class: 'pc-tick', 'text-anchor': 'end', text: d.dim + ' (mm)' }));
      // the design line
      root.appendChild(svg('line', { x1: sx(v), x2: sx(v), y1: padT - 8, y2: sy(0), class: 'pc-line' }));
      var anchor = sx(v) > W * 0.8 ? 'end' : (sx(v) < W * 0.2 ? 'start' : 'middle'), ty = padT - 10 + 8;
      var lineLabel = svg('text', { x: sx(v), y: ty, dy: -2, class: 'pc-line-label', 'text-anchor': anchor, text: d.line });
      root.appendChild(lineLabel);
      clear(chart); chart.appendChild(root);
      // keep the line's label clear of the curves' labels (Women, Men): measure, then try the line's left, its right, lower down
      var meet = function (a, b) { return !(a.x > b.x + b.width + 2 || a.x + a.width + 2 < b.x || a.y > b.y + b.height || a.y + a.height < b.y); };
      var curveLabels = Array.prototype.slice.call(root.querySelectorAll('.pc-label'));
      var clear_ = function () { try { var L = lineLabel.getBBox(); if (L.x < 0 || L.x + L.width > W) return false;
        return !curveLabels.some(function (t) { return meet(L, t.getBBox()); }); } catch (e) { return true; } };
      var tries = [[sx(v), anchor, ty], [sx(v) - 4, 'end', ty], [sx(v) + 4, 'start', ty], [sx(v) - 4, 'end', ty + 16], [sx(v) + 4, 'start', ty + 16], [sx(v) - 4, 'end', ty + 32], [sx(v) + 4, 'start', ty + 32]];
      for (var i = 0; i < tries.length; i++) {
        lineLabel.setAttribute('x', tries[i][0]); lineLabel.setAttribute('text-anchor', tries[i][1]); lineLabel.setAttribute('y', tries[i][2]);
        if (clear_()) break;
      }
      if (i === tries.length) { lineLabel.setAttribute('x', sx(v)); lineLabel.setAttribute('text-anchor', anchor); lineLabel.setAttribute('y', ty); }
    }
    draw();
    var lastW = chart.clientWidth, timer = null;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (chart.clientWidth !== lastW) { lastW = chart.clientWidth; draw(); } }, 150);
    });
  }

  // ------------------------------------------------------------------ the average pilot (Daniels 1952)
  // Daniels, G. S. (1952) The "Average Man"? Technical Note WCRD 53-7, Wright Air Development Center.
  // "Average" = the middle 30% or so of the range on that measurement, in Daniels's wording (as the chapter says). It is a quoted band, not a calculation: 0.3 SD either side of the mean would be about 24% of a normal distribution.
  var PILOT_STEPS = [
    ['Stature', 1055], ['Chest circumference', 302], ['Sleeve length', 143], ['Crotch height', 73],
    ['Vertical trunk circumference', 28], ['Hip circumference', 12], ['Neck circumference', 6],
    ['Waist circumference', 3], ['Thigh circumference', 2], ['Crotch length', 0]
  ];

  function initPilot(body) {
    var step = 0, TOTAL = 4063;
    var big = el('div', { class: 'ap-big', role: 'status', 'aria-live': 'polite' });
    var bars = el('ol', { class: 'ap-bars' });
    var addBtn = el('button', { type: 'button', class: 'btn-primary' });
    var resetBtn = el('button', { type: 'button', class: 'btn-quiet', text: 'Start again' });
    var note = el('p', { class: 'ap-note' });
    addBtn.addEventListener('click', function () { if (step < PILOT_STEPS.length) { step++; draw(); } });
    resetBtn.addEventListener('click', function () { step = 0; draw(); });

    append(body, [
      el('p', { class: 'w-intro', text: 'In 1950 the US Air Force measured 4,063 pilots. Gilbert Daniels called a pilot "average" on a measurement if he was within the middle 30% or so of the range. How many pilots are average on every measurement at once?' }),
      big, bars,
      el('div', { class: 'w-actions' }, [addBtn, resetBtn]),
      note,
      el('p', { class: 'w-source', text: 'Data: Daniels (1952), The "Average Man"?, US Air Force Technical Note WCRD 53-7, Table I.' })
    ]);

    function draw() {
      var left = step === 0 ? TOTAL : PILOT_STEPS[step - 1][1];
      clear(big);
      append(big, [el('span', { class: 'ap-num', text: fmt(left) }),
        el('span', { class: 'ap-num-label', text: step === 0 ? ' pilots measured' : ' pilots still "average" on all ' + step + ' measurement' + (step > 1 ? 's' : '') })]);
      clear(bars);
      bars.appendChild(barRow('All pilots measured', TOTAL, true));
      PILOT_STEPS.forEach(function (s, i) { bars.appendChild(barRow('+ ' + s[0], s[1], i < step)); });
      addBtn.textContent = step < PILOT_STEPS.length ? 'Add: ' + PILOT_STEPS[step][0].toLowerCase() : 'All ten added';
      addBtn.disabled = step >= PILOT_STEPS.length;
      note.textContent = step === 0 ? 'Add one measurement at a time.'
        : step === 3 ? 'Three measurements in, only 3.5% of the pilots are still average on all of them.'
        : step === PILOT_STEPS.length ? 'Nobody. A cockpit sized for the average pilot fits none of them, which is why seats, pedals and harnesses became adjustable.'
        : 'Each new measurement removes most of the pilots who were left.';
    }
    function barRow(label, n, shown) {
      var w = shown ? Math.max(n / TOTAL * 100, n > 0 ? 0.6 : 0) : 0;
      return el('li', { class: 'ap-row' + (shown ? '' : ' is-hidden') }, [
        el('span', { class: 'ap-label', text: label }),
        el('span', { class: 'ap-track' }, el('span', { class: 'ap-fill', style: 'width:' + w.toFixed(2) + '%' })),
        el('span', { class: 'ap-count', text: shown ? fmt(n) : '' })
      ]);
    }
    draw();
  }

  // ------------------------------------------------------------------ handle size and torque
  function initTorque(body) {
    var NEEDED = 1.5; // N·m, an example value for a stiff lid
    var state = { d: 40, f: 40 };
    var pic = el('div', { class: 'tq-pic' });
    var out = el('div', { class: 'tq-out', role: 'status', 'aria-live': 'polite' });
    var dIn = el('input', { type: 'range', min: 20, max: 100, step: 1, value: state.d, 'aria-label': 'Lid or handle diameter in millimetres' });
    var fIn = el('input', { type: 'range', min: 10, max: 80, step: 1, value: state.f, 'aria-label': 'Turning force at the rim in newtons' });
    var dLab = el('label', {}), fLab = el('label', {});
    dIn.addEventListener('input', function () { state.d = Number(dIn.value); draw(); });
    fIn.addEventListener('input', function () { state.f = Number(fIn.value); draw(); });

    append(body, [
      el('p', { class: 'w-intro', text: 'A stiff jar lid needs a torque of ' + NEEDED + ' N·m to open (an example value). Torque = force × distance from the axis, and the distance here is the radius: half the diameter.' }),
      el('div', { class: 'tq-grid' }, [pic, el('div', { class: 'tq-controls' }, [
        el('div', { class: 'tq-row' }, [dLab, dIn]),
        el('div', { class: 'tq-row' }, [fLab, fIn]),
        out
      ])]),
      el('p', { class: 'w-source', text: 'A simplified model: it assumes the hand does not slip and that all the force acts at the rim.' })
    ]);

    function draw() {
      var r = state.d / 2 / 1000, T = state.f * r, need = NEEDED / r, ok = T >= NEEDED;
      dLab.textContent = 'Diameter: ' + state.d + ' mm (radius ' + fmt(state.d / 2, state.d % 2 ? 1 : 0) + ' mm)';
      fLab.textContent = 'Turning force at the rim: ' + state.f + ' N';
      clear(out);
      append(out, [
        el('p', { class: 'tq-eq' }, ['T = ' + state.f + ' N × ' + fmt(r, 4) + ' m = ', el('strong', { text: fmt(T, 2) + ' N·m' })]),
        el('p', { class: 'tq-verdict ' + (ok ? 'is-right' : 'is-wrong'), text: ok ? 'The lid opens.' : 'The lid stays shut.' }),
        el('p', { class: 'tq-need', text: 'At this diameter the user needs at least ' + fmt(need, 0) + ' N at the rim.' })
      ]);
      // drawing: lid seen from above, radius and force arrow
      var S = 220, c = S / 2, rad = 18 + (state.d - 20) / 80 * 72;
      var arrowLen = 18 + state.f / 80 * 60;
      var root = svg('svg', { viewBox: '0 0 ' + S + ' ' + S, class: 'tq-svg', role: 'img', 'aria-label': 'Lid of diameter ' + state.d + ' mm with a force at its rim' });
      root.appendChild(svg('circle', { cx: c, cy: c, r: rad, class: 'tq-lid' + (ok ? ' is-open' : '') }));
      for (var i = 0; i < 24; i++) {
        var a = i / 24 * Math.PI * 2;
        root.appendChild(svg('line', { x1: c + Math.cos(a) * (rad - 5), y1: c + Math.sin(a) * (rad - 5), x2: c + Math.cos(a) * rad, y2: c + Math.sin(a) * rad, class: 'tq-knurl' }));
      }
      root.appendChild(svg('circle', { cx: c, cy: c, r: 3, class: 'tq-axis' }));
      root.appendChild(svg('line', { x1: c, y1: c, x2: c + rad, y2: c, class: 'tq-radius' }));
      root.appendChild(svg('text', { x: c + rad / 2, y: c - 6, 'text-anchor': 'middle', class: 'tq-text', text: 'r' }));
      // tangential force arrow at the rim (pointing up = anticlockwise when seen from above)
      var ax = c + rad, ay = c, ay2 = c - arrowLen;
      root.appendChild(svg('line', { x1: ax, y1: ay, x2: ax, y2: ay2 + 6, class: 'tq-force' }));
      root.appendChild(svg('polygon', { points: (ax - 6) + ',' + (ay2 + 8) + ' ' + (ax + 6) + ',' + (ay2 + 8) + ' ' + ax + ',' + ay2, class: 'tq-force-head' }));
      root.appendChild(svg('text', { x: ax + 9, y: ay2 + 12, class: 'tq-text', text: 'F' }));
      clear(pic); pic.appendChild(root);
    }
    draw();
  }


  W.register('percentile', 'Percentile explorer', initPercentile);
  W.register('average-pilot', 'The average pilot', initPilot);
  W.register('torque', 'Handle size and torque', initTorque);
})();


/* ---- A2.1.js ---- */
/* A2.1 User-centred research methods: UCD stages, team roles, choosing a research method, building a persona.
   Every scenario, snippet and figure below is invented for practice (example values); none is real research data. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, clear = W.clear, shuffle = W.shuffle;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ A2.1.2 which stage of UCD?
  W.register('ucd-stages', 'Which stage of UCD?', function (body) {
    var cats = [
      { key: 'research', label: 'Research' }, { key: 'concept', label: 'Concept' },
      { key: 'design', label: 'Design' }, { key: 'implementation', label: 'Implementation' },
      { key: 'launch', label: 'Launch' }
    ];
    W.sorter(body, {
      intro: 'Each line describes a team doing something with users. Choose the stage of the five-stage UCD loop it belongs to. The examples are invented for practice.',
      categories: cats, shuffle: true,
      items: [
        { text: 'A team shadows hospital cleaners for a week to see how they carry their equipment between wards.', cat: 'research', why: 'Watching users in their own setting before any idea exists is research: it feeds the brief.' },
        { text: 'Users are shown three rough card mock-ups of a hand-held scanner and pick the one they would reach for.', cat: 'concept', why: 'Rough models that users react to, so that their feedback selects which ideas go forward, belong to the concept stage.' },
        { text: 'Ten users complete set tasks with a working prototype in the intended plastic, and the handle diameter is changed after each round.', cat: 'design', why: 'Prototypes of rising fidelity, tested on realistic tasks and revised each time, are the design stage.' },
        { text: 'Near-final units are left on a ward for a month and checked against the specification.', cat: 'implementation', why: 'Trialling the refined, near-final product in the users’ own setting and evaluating it against the specification is implementation.' },
        { text: 'Warranty claims and online reviews are analysed to plan the next version.', cat: 'launch', why: 'Once the product is on sale, feedback and usage data begin the next cycle: that is launch.' },
        { text: 'Interviews and a survey are turned into a list of goals and limitations that becomes the first draft of the brief.', cat: 'research', why: 'Turning what was learned about users into the brief is the end of the research stage.' },
        { text: 'A rough sketch of an app screen is shown to a user, who points to where they would tap, and it is redrawn the same afternoon.', cat: 'concept', why: 'A quick sketch that users react to, to test whether they understand the idea, is a concept-stage activity.' },
        { text: 'A user’s first complaint after buying is that the lid cannot be opened with wet hands, and the team logs it for the next model.', cat: 'launch', why: 'Complaints from real use after release are launch-stage feedback; they start the next loop.' }
      ],
      source: 'Stages as set out in A2.1.2 (the guide’s five stages). Scenarios are invented.'
    });
  });

  // ------------------------------------------------------------------ A2.1.3 who contributes?
  W.register('team-roles', 'Who on the team?', function (body) {
    W.sorter(body, {
      intro: 'A multidisciplinary team needs several kinds of expert. Match each contribution to the specialist who would make it.',
      categories: [
        { key: 'anthropologist', label: 'Anthropologist' }, { key: 'ethnographer', label: 'Ethnographer' },
        { key: 'psychologist', label: 'Psychologist' }, { key: 'ergonomist', label: 'Ergonomist' }
      ],
      shuffle: true,
      items: [
        { text: 'Explains why a gift-wrapping colour is lucky in one market and unlucky in another.', cat: 'anthropologist', why: 'Anthropology studies cultures as a whole and how values and customs differ between groups.' },
        { text: 'Spends two weeks in a restaurant kitchen, recording in detail how the cooks really use the equipment.', cat: 'ethnographer', why: 'Spending time with a group in its own setting and recording what people actually do is ethnography.' },
        { text: 'Explains why users miss a warning shown on screen for two seconds.', cat: 'psychologist', why: 'How people perceive, attend, remember and make errors is psychology.' },
        { text: 'Supplies 5th percentile reach and grip strength so that the controls can be placed and sized.', cat: 'ergonomist', why: 'Applying body measurements and capabilities to design is the ergonomist’s contribution (A1.1).' },
        { text: 'Compares how three cultures traditionally share a meal to guide a serving set sold abroad.', cat: 'anthropologist', why: 'A comparison across societies and their customs is anthropology; an ethnographer would study one group at first hand.' },
        { text: 'Records, in field notes, how a family of five fights over and shares one tablet in the living room.', cat: 'ethnographer', why: 'A detailed first-hand account of one group using a product in its own home is ethnography.' },
        { text: 'Advises cutting a setup sequence from nine steps to four because people can hold only a few items in working memory.', cat: 'psychologist', why: 'This is knowledge of memory and error, which is psychology.' },
        { text: 'Checks that a seat height keeps a worker’s joints in a neutral posture over a full shift.', cat: 'ergonomist', why: 'Fit, posture and physical limits are the ergonomist’s field.' }
      ],
      source: 'Roles as defined in A2.1.3. The scenarios are invented.'
    });
  });

  // ------------------------------------------------------------------ A2.1.4 choose the method (scenario generator)
  var GROUPS = ['commuters who cycle to work in winter', 'primary-school teachers', 'residents of care homes', 'hospital porters',
    'farmers in a remote area', 'teenagers who play games on phones', 'airline cabin crew', 'home cooks over seventy'];
  var METHODS = {
    field: { name: 'Field research', does: 'shows what people really do in their own setting, workarounds and surroundings included, but it is slow and covers few people' },
    observe: { name: 'User observation', does: 'records behaviour while a user does a task with a product or prototype, so it shows what happened but needs something to observe and does not say why' },
    interview: { name: 'Interview', does: 'goes deep with one person and lets the interviewer probe, but it covers few people and what they say may not match what they do' },
    survey: { name: 'Survey', does: 'puts the same questions to many people so the answers can be counted, but it only records what people say, in the words the questions allow' },
    focus: { name: 'Focus group', does: 'gets many opinions quickly and lets ideas spark off each other, but it gives opinions, not behaviour, and a dominant voice can sway it' },
    task: { name: 'Task analysis', does: 'breaks a job into its steps, decisions and tools to show where it is slow or error-prone, but it describes the task, not how people feel about it' }
  };
  var VARIANTS = {
    field: [
      ['find out how {g} really use things in the place where they work or live, including the noise, interruptions and workarounds that nobody would think to mention', 'The team can spend several days on site but has no prototype yet.'],
      ['discover what an ordinary day looks like for {g}, in their own surroundings, before any idea has been chosen', 'The brief is still open and the team does not yet know what to ask.']
    ],
    observe: [
      ['see where {g} hesitate, make errors or misuse a working prototype while they complete a set task, whatever they say afterwards', 'A working prototype exists and ten volunteers can each give an hour.'],
      ['check whether what {g} say about a task matches what they actually do with the prototype', 'People tend to describe themselves as more skilful than they are.']
    ],
    interview: [
      ['understand, in depth, one person’s reasons and feelings about a product used by {g}, following up unexpected answers as they arise', 'Six people have each agreed to talk for an hour, one at a time.'],
      ['learn why one person among {g} gave up on an earlier product, asking follow-up questions as the story unfolds', 'Every person’s story is different and the team wants to probe each one.']
    ],
    survey: [
      ['find out how widely a habit or preference is held among {g}, by asking several hundred of them, quickly and cheaply', 'The group is spread across the country and the team has two weeks.'],
      ['put the same questions to a large number of {g} so that the answers can be counted and compared', 'The team needs numbers from a large sample, not stories.']
    ],
    focus: [
      ['gather reactions from {g} to three rough concept sketches, letting them respond to one another’s ideas', 'Eight people can meet in one room for ninety minutes, and the concepts are still rough.'],
      ['hear how the opinions of {g} about a product idea form and clash in discussion', 'A facilitator is available, and quick opinions are wanted rather than measured behaviour.']
    ],
    task: [
      ['list every step, decision and tool {g} use to complete a job, to find which steps are slow, repeated or error-prone', 'The team wants the structure of the task, not opinions about it.'],
      ['break an everyday job done by {g} into its sequence of steps so that unnecessary steps can be removed', 'Experts skip steps, so each action has to be recorded in order.']
    ]
  };
  W.register('choose-method', 'Choose the research method', function (body) {
    var keys = Object.keys(VARIANTS);
    var groups = shuffle(GROUPS);
    var scenarios = keys.map(function (k, i) {
      var v = VARIANTS[k][Math.floor(Math.random() * 2)];
      return {
        prompt: 'A design team needs to ' + v[0].replace('{g}', groups[i]) + '. ' + v[1] + ' Which research method fits best?',
        why: 'The question asks for exactly what ' + METHODS[k].name.toLowerCase() + ' provides: it ' + METHODS[k].does + '.',
        options: keys.map(function (j) {
          return { text: METHODS[j].name, ok: j === k,
            why: j === k ? '' : METHODS[j].name + ' ' + METHODS[j].does + '. That does not answer this question as directly.' };
        })
      };
    });
    W.matcher(body, {
      intro: 'Each scenario pairs a user group with a question the team must answer and a constraint. Choose the method from the guide’s list that answers the question. The groups, questions and constraints are combined at random from invented examples, so you may see different scenarios each time.',
      scenarios: shuffle(scenarios), shuffleOptions: true,
      source: 'Methods and their strengths and limitations as in the A2.1.4 table. Scenarios are generated from invented examples.'
    });
  });

  // ------------------------------------------------------------------ A2.1.5 build a persona from research notes
  // Invented research notes for a rear light for winter cycle commuters (example data).
  var NOTES = [
    { src: 'Observation of 8 commutes', text: 'Riders stop at the kerb, pull off a glove and fumble for the switch; two gave up and rode without the light.', cat: 'limitation',
      why: 'Thick gloves and a few seconds at the kerb restrict what the user can do, so the switch and mount must suit them: a limitation.' },
    { src: 'Survey of 212 commuters', text: '94% said being seen from behind in the dark is the main reason they would buy a light.', cat: 'need',
      why: 'Being seen is the job the product exists to do. Miss it and the product fails: a need.' },
    { src: 'Interview', text: '“It would be great if it charged from my phone cable.”', cat: 'want',
      why: 'A preference that makes the product nicer but is not essential to being seen: a want.' },
    { src: 'Interviews, 6 of 9 riders', text: 'Mounts that need two hands are the ones people stop using.', cat: 'limitation',
      why: 'A rider on a bike often has only one hand free. That restricts how the product can be fitted: a limitation.' },
    { src: 'Survey of 212 commuters', text: '61% prefer a light that matches the colour of their bike.', cat: 'want',
      why: 'A preference about appearance, traded against cost: a want.' },
    { src: 'Field notes, wet weeks', text: 'Two of the lights tested failed after a week of rain and road spray.', cat: 'need',
      why: 'A winter light that fails in rain does not do its job, so water resistance is a requirement: a need.' },
    { src: 'Team assumption, no source', text: '“Young riders want aggressive styling and ride fast.”', cat: 'stereotype',
      why: 'No research stands behind it. It is a lazy assumption about a group of people, so it must stay off the persona.' },
    { src: 'Team assumption, no source', text: '“Older riders are scared of electronics.”', cat: 'stereotype',
      why: 'An assumption about age with no evidence. A persona built on it would exclude the very users research might have found.' },
    { src: 'Team assumption, no source', text: '“Commuters care more about the brand than the price.”', cat: 'stereotype',
      why: 'Nothing in the research says so. It is the team’s guess in a confident voice, and it would make the guess harder to argue with.' }
  ];
  var SLOTS = [['need', 'Needs'], ['want', 'Wants'], ['limitation', 'Limitations'], ['stereotype', 'Not evidence']];

  W.register('build-persona', 'Build a persona', function (body) {
    var placed = {}, done = 0, firstRight = 0;
    var list = el('ol', { class: 'ds-list' });
    var card = el('div', { class: 'w-scenario bp-card' });
    var score = W.status('w-score');
    var order = shuffle(NOTES.map(function (_, i) { return i; }));

    function drawCard() {
      clear(card);
      card.appendChild(el('p', { class: 'w-scenario-prompt', text: 'Primary persona: a winter cycle commuter' }));
      [['need', 'Needs'], ['want', 'Wants'], ['limitation', 'Limitations']].forEach(function (s) {
        var items = NOTES.filter(function (n, i) { return placed[i] === s[0] && n.cat === s[0]; });
        card.appendChild(el('p', { class: 'w-result' }, [el('strong', { text: s[1] + ': ' })]));
        if (!items.length) card.appendChild(el('p', { class: 'w-result-note', text: 'Nothing placed yet.' }));
        items.forEach(function (n) { card.appendChild(el('p', { class: 'w-result-note', text: '• ' + n.text + ' (' + n.src.toLowerCase() + ')' })); });
      });
      var out = NOTES.filter(function (n, i) { return placed[i] === 'stereotype' && n.cat === 'stereotype'; });
      card.appendChild(el('p', { class: 'w-result' }, [el('strong', { text: 'Left off the persona: ' }), el('span', { class: 'w-result-note', text: out.length + ' of 3 assumptions caught.' })]));
    }

    order.forEach(function (idx) {
      var n = NOTES[idx], answered = false, first = true;
      var why = el('p', { class: 'ds-why', hidden: true });
      var opts = el('div', { class: 'ds-opts', role: 'group', 'aria-label': 'Where does this note belong: ' + n.text });
      SLOTS.forEach(function (s) {
        var b = W.chip(s[1], function () {
          if (answered) return;
          if (s[0] === n.cat) {
            answered = true; done++; if (first) firstRight++;
            placed[idx] = n.cat;
            Array.prototype.forEach.call(opts.children, function (o) { o.setAttribute('aria-disabled', 'true'); });
            b.classList.add('is-right');
            why.textContent = 'Correct. ' + n.why; why.className = 'ds-why is-right'; why.hidden = false;
            score.textContent = done === NOTES.length ? 'Done: ' + firstRight + ' of ' + NOTES.length + ' placed correctly first time.' : done + ' of ' + NOTES.length + ' placed.';
            drawCard();
          } else {
            first = false;
            b.classList.add('is-wrong'); b.setAttribute('aria-disabled', 'true');
            why.textContent = 'Not ' + s[1].toLowerCase() + '. Look at the source of the note and what it says the product must do, or whether it has a source at all.';
            why.className = 'ds-why is-wrong'; why.hidden = false;
          }
        });
        opts.appendChild(b);
      });
      list.appendChild(el('li', { class: 'ds-item' }, [
        el('span', { class: 'ds-text' }, [el('em', { text: n.src + ': ' }), n.text]), opts, why]));
    });

    append(body, [
      W.intro('Below are research notes for a rear light for winter cycle commuters. Place each note under the heading it supports on the persona. Notes with no source are assumptions: keep them off the persona. The notes are invented for practice.'),
      list, score, card,
      W.source('Example data written for this book. In a real project each line on the persona would be traced to interviews, observation or survey results.')
    ]);
    drawCard();
  });
})();


/* ---- A2.2.js ---- */
/* A2.2 Prototyping techniques: fidelity picker, which model, which virtual tool, which printer.
   Cost and time figures in the fidelity picker are example values for a small hand-held product; the SLA layer range in the printer
   chooser is from the course textbook (p75); the FDM and SLS layer heights are example values. */
(function () {
  'use strict';
  var W = window.DTW;
  var fmt = W.fmt;

  // ------------------------------------------------------------------ A2.2.1 fidelity picker
  var STAGES = [
    { n: 'Sketch', short: 'Sketch', cost: 1, time: 0.5, costLabel: '£1', timeLabel: '30 min',
      tells: 'whether the idea is worth pursuing, and rough layout and proportion',
      cannot: 'the size in the hand, the weight, or whether anything works' },
    { n: 'Card mock-up', short: 'Card', cost: 5, time: 2, costLabel: '£5', timeLabel: '2 h',
      tells: 'the layout, the flow of screens or controls, and rough size',
      cannot: 'weight, materials, or how the product behaves in real use' },
    { n: 'Foam model', short: 'Foam', cost: 30, time: 8, costLabel: '£30', timeLabel: '8 h',
      tells: 'size, form and grip in the hand, and how it looks in its setting',
      cannot: 'whether a mechanism or the electronics work' },
    { n: 'Working prototype', short: 'Working', cost: 400, time: 40, costLabel: '£400', timeLabel: '40 h',
      tells: 'whether it works, and how users cope with it on realistic tasks',
      cannot: 'durability over thousands of uses, or how it will be mass produced' },
    { n: 'Pre-production unit', short: 'Pre-prod.', cost: 8000, time: 320, costLabel: '£8,000', timeLabel: '320 h',
      tells: 'durability, regulatory tests and manufacturing problems',
      cannot: 'very little, but every change now is expensive' }
  ];
  // verdict per stage 1..5: [kind, sentence]
  var QUESTIONS = {
    idea: { label: 'Do users understand the app menu?', v: [
      ['yes', 'A paper sketch of the screens is enough: users can point to where they would tap.'],
      ['yes', 'A card mock-up is the classic answer: swap the paper screens as the user taps.'],
      ['over', 'It answers the question, but a foam model adds nothing about menus.'],
      ['over', 'It would answer it, but 40 hours of work for a question a paper sketch could answer.'],
      ['over', 'Far too much invested in answering a question a sketch could.']] },
    handle: { label: 'Does the handle fit a small, weak hand?', v: [
      ['no', 'A drawing cannot show how the handle feels in a hand.'],
      ['partly', 'Card gives the size, but not the feel of the surface or the weight.'],
      ['yes', 'A foam model in the right size answers it in an hour.'],
      ['over', 'It answers it, but a foam model would have done so far more cheaply.'],
      ['over', 'It answers it, at many times the cost of foam.']] },
    hinge: { label: 'Will the hinge survive 10,000 openings?', v: [
      ['no', 'A sketch cannot be opened, let alone 10,000 times.'],
      ['no', 'Card will fray long before 10,000 openings and says nothing about the real material.'],
      ['no', 'Foam does not behave like the hinge material at all.'],
      ['partly', 'A prototype in the real material can be cycled, but a handmade one may not match the production part.'],
      ['yes', 'Only a unit made in production materials and processes can be tested to failure with any confidence.']] },
    look: { label: 'Will the client approve the finish and colour?', v: [
      ['no', 'A sketch cannot show how a surface and colour will look in the hand.'],
      ['no', 'Card cannot show a finish or a true colour.'],
      ['partly', 'A painted foam model shows form and colour, but not real materials or texture.'],
      ['yes', 'A prototype in the intended materials and finish shows what the client will get.'],
      ['over', 'It answers it, but the earlier prototype already did and cost far less.']] }
  };
  var VERDICT_CLASS = { yes: 'is-right', over: 'is-right', partly: '', no: 'is-wrong' };
  var VERDICT_LABEL = { yes: 'Yes, and well matched.', over: 'Yes, but over-built.', partly: 'Only partly.', no: 'No.' };

  W.register('fidelity-picker', 'Fidelity picker', function (body) {
    W.sliderChart(body, {
      intro: 'Choose the question a design team needs to answer, then slide through the five prototype stages to see what each costs and whether it can answer that question. The costs and times are example values for a small hand-held product, not measurements.',
      params: [
        { key: 'q', type: 'choice', label: 'Design question', value: 'handle',
          options: Object.keys(QUESTIONS).map(function (k) { return [k, QUESTIONS[k].label]; }) },
        { key: 'stage', label: 'Prototype stage (1 sketch to 5 pre-production)', min: 1, max: 5, step: 1, value: 2 }
      ],
      controlsFirst: true,
      ariaLabel: 'Bar chart of example cost and time for five prototype stages, with the chosen stage highlighted',
      height: function () { return 258; },
      draw: function (root, v, o) {
        var w = o.w, left = 74, maxLen = Math.max(80, w - left - 72);
        W.text(root, 4, 16, 'Example cost (£) and working time (hours), log scales', 'w-text-small', 'start');
        STAGES.forEach(function (s, i) {
          var y = 28 + i * 46, on = i + 1 === v.stage;
          if (on) root.appendChild(W.svg('rect', { x: 0, y: y - 4, width: w, height: 44, rx: 6, class: 'w-fill-accent' }));
          W.text(root, 6, y + 24, s.short, 'w-text', 'start');
          var cl = Math.max(6, (Math.log10(s.cost) + 0.3) / 4.2 * maxLen);
          var tl = Math.max(6, (Math.log10(s.time) + 0.5) / 3.1 * maxLen);
          root.appendChild(W.svg('rect', { x: left, y: y, width: cl, height: 13, class: 'w-solid-accent' }));
          W.text(root, left + cl + 5, y + 11, s.costLabel, 'w-text-small', 'start');
          root.appendChild(W.svg('rect', { x: left, y: y + 18, width: tl, height: 13, class: 'w-solid-warm' }));
          W.text(root, left + tl + 5, y + 29, s.timeLabel, 'w-text-small', 'start');
        });
      },
      readout: function (v) {
        var s = STAGES[v.stage - 1], q = QUESTIONS[v.q], r = q.v[v.stage - 1];
        return '<p class="w-result"><strong>' + s.n + '</strong>: about ' + s.costLabel + ' and ' + s.timeLabel + ' of work.</p>' +
          '<p class="w-result"><span class="w-result-label">It can tell you</span> ' + s.tells + '.</p>' +
          '<p class="w-result"><span class="w-result-label">It cannot tell you</span> ' + s.cannot + '.</p>' +
          '<p class="w-result ' + VERDICT_CLASS[r[0]] + '"><strong>' + VERDICT_LABEL[r[0]] + '</strong> ' + r[1] + '</p>';
      },
      source: 'Example values written for this book: a small hand-held product made by one person. Real costs and times vary widely with the product, the materials and the skills available.'
    });
  });

  // ------------------------------------------------------------------ A2.2.4 which kind of model?
  W.register('which-model', 'Which kind of model?', function (body) {
    W.sorter(body, {
      intro: 'Prototypes are named for the question they answer. Choose the kind of physical model each team has built.',
      categories: [
        { key: 'scale', label: 'Scale model' }, { key: 'aesthetic', label: 'Aesthetic model' }, { key: 'materials', label: 'Materials model' },
        { key: 'functional', label: 'Functional model' }, { key: 'performance', label: 'Performance model' }
      ],
      shuffle: true,
      items: [
        { text: 'A 1:50 card model of a new school hall, placed on a model of the site.', cat: 'scale', why: 'It reproduces the design smaller than life with proportions kept, to judge how it sits in its surroundings.' },
        { text: 'A full-size speaker cabinet in painted, sanded foam with a printed logo. It makes no sound.', cat: 'aesthetic', why: 'It looks like the finished product but does not work: form, colour and finish only.' },
        { text: 'Three stool seats, in ash, beech and moulded plywood, passed round the client meeting.', cat: 'materials', why: 'The same design made in candidate materials to compare weight, surface and flex.' },
        { text: 'A breadboard circuit with a bare motor taped to a card box, to see if the lid-opening idea works.', cat: 'functional', why: 'It shows how the principle works and need not look like the product.' },
        { text: 'A helmet fitted with an accelerometer and dropped onto an anvil, with the peak force logged.', cat: 'performance', why: 'It is tested under realistic load and returns numbers: an instrumented performance model.' },
        { text: 'A mechanism cut from card and dowel to check the gears mesh and the arm swings clear.', cat: 'functional', why: 'It tests whether the parts work and fit together, whatever it looks like.' },
        { text: 'A 2:1 enlarged model of a hearing-aid to judge the proportion of its curve.', cat: 'scale', why: 'Scale models can be larger than life as well as smaller; proportions are kept.' },
        { text: 'A bracket machined in the real alloy and loaded with weights until it bends.', cat: 'performance', why: 'It is made to be tested to failure in the real material, so it is a performance model.' }
      ],
      source: 'Model types as defined in A2.2.4. The examples are invented.'
    });
  });

  // ------------------------------------------------------------------ A2.2.5 which virtual technique?
  W.register('which-virtual', 'Which virtual technique?', function (body) {
    W.sorter(body, {
      intro: 'A designer has a question that a virtual prototype can answer. Choose the technique from the guide’s list that answers it.',
      categories: [
        { key: 'surface', label: 'Surface model' }, { key: 'solid', label: 'Solid model' }, { key: 'generative', label: 'Generative design' },
        { key: 'human', label: 'Digital human' }, { key: 'mocap', label: 'Motion capture' }, { key: 'haptic', label: 'Haptic technology' },
        { key: 'vrar', label: 'VR or AR' }, { key: 'fea', label: 'FEA' }
      ],
      shuffle: true,
      items: [
        { text: 'Check the smooth, sculpted bonnet of a car for flowing curves and reflections.', cat: 'surface', why: 'A surface model defines the skin only, which suits sculpted forms and rendering.' },
        { text: 'Read off the mass and centre of gravity of a kettle and check that no parts collide in the assembly.', cat: 'solid', why: 'Only a solid model encloses a volume with a material, so it can report mass and test interference.' },
        { text: 'Give the software the loads, fixing points and a target weight and let it propose organic shapes.', cat: 'generative', why: 'Generative design reverses the usual order: goals and constraints in, many candidate shapes out.' },
        { text: 'Check that a 5th percentile mechanic can reach a valve behind a panel.', cat: 'human', why: 'A digital human built from anthropometric data tests reach, clearance and access.' },
        { text: 'Record how real cashiers twist and stretch during a shift, then replay the movement in the virtual workstation.', cat: 'mocap', why: 'Motion capture records real movement so that it can drive the model.' },
        { text: 'Let a tester feel the click and resistance of a button before any is made.', cat: 'haptic', why: 'Haptic devices push back, giving a virtual prototype a sense of touch.' },
        { text: 'Put a client inside a full-size model of a building before any of it is built.', cat: 'vrar', why: 'A headset places the viewer inside the model at full scale: virtual reality.' },
        { text: 'Show where a bracket will carry the highest stress, as a colour map, without making one.', cat: 'fea', why: 'FEA meshes the model into elements and predicts stress, strain and deflection.' }
      ],
      source: 'Techniques as listed in A2.2.5. The scenarios are invented.'
    });
  });

  // ------------------------------------------------------------------ A2.2.6 which printer?
  // SLA 0.05 to 0.15 mm (0.05 shown): the course textbook, printed p75. FDM 0.2 mm and SLS 0.1 mm are example values.
  var PROC = {
    SLA: { name: 'SLA', lh: 0.05, rule: {
      detail: { fine: [2, 'it gives the finest detail and smoothest surface of the three'], std: [1, 'its detail is more than good enough'], coarse: [0, 'its fine detail is wasted here'] },
      strength: { looks: [3, 'it is ideal for appearance models'], light: [0, 'resin parts are fairly brittle and weaken in sunlight'], tough: [-2, 'brittle resin will crack under working loads'] },
      size: { small: [2, 'desktop resin machines suit small parts'], med: [1, 'it fits only the larger resin machines'], large: [-2, 'most resin printers have small build volumes'] },
      qty: { one: [1, 'one part is easy, apart from washing and curing'], batch: [-1, 'every part needs supports, washing and curing, which is slow in bulk'] } } },
    FDM: { name: 'FDM', lh: 0.2, rule: {
      detail: { fine: [-3, 'layer lines and lower accuracy limit fine detail'], std: [1, 'its accuracy is good enough'], coarse: [2, 'detail is not needed, so the cheapest and quickest process wins'] },
      strength: { looks: [0, 'layer lines need finishing before it looks like a product'], light: [1, 'tough plastics such as PETG or ABS will do'], tough: [-1, 'tough thermoplastics help, but parts are weak between layers and can split under working loads'] },
      size: { small: [1, 'it prints small parts easily'], med: [2, 'desktop build volumes of about 200 to 300 mm suit it'], large: [1, 'large printers exist, or the part can be printed in sections'] },
      qty: { one: [2, 'it is the cheapest way to make a single part'], batch: [-1, 'one nozzle makes parts one at a time, which is slow for a batch'] } } },
    SLS: { name: 'SLS', lh: 0.1, rule: {
      detail: { fine: [0, 'detail is good, but the surface is grainy'], std: [2, 'it gives good accuracy and strength'], coarse: [1, 'it works but costs more than the job needs'] },
      strength: { looks: [0, 'the grainy surface needs dyeing or smoothing'], light: [1, 'nylon parts are more than adequate'], tough: [4, 'it makes strong, near-uniform nylon parts that take working loads'] },
      size: { small: [1, 'small parts are fine, and many can share a build'], med: [1, 'it fits industrial machines'], large: [0, 'it is limited by the powder bed, so large parts may need splitting'] },
      qty: { one: [-1, 'machine time and powder make a single part costly'], batch: [2, 'many parts nest in the powder bed at once with no supports'] } } }
  };
  W.register('which-printer', 'Which printer?', function (body) {
    W.sliderChart(body, {
      intro: 'Describe the part you want to prototype. The tool ranks the three processes in the guide with a simplified rule of thumb, and draws the layers each one would leave on a sloping surface, magnified.',
      params: [
        { key: 'detail', type: 'choice', label: 'Detail needed', value: 'std', options: [['fine', 'Fine detail'], ['std', 'Standard detail'], ['coarse', 'Detail not needed']] },
        { key: 'strength', type: 'choice', label: 'What the part must do', value: 'light', options: [['looks', 'Looks only'], ['light', 'Light use'], ['tough', 'Tough, working part']] },
        { key: 'size', type: 'choice', label: 'Size', value: 'med', options: [['small', 'Small (under 100 mm)'], ['med', 'Medium'], ['large', 'Large (over 250 mm)']] },
        { key: 'qty', type: 'choice', label: 'Quantity', value: 'one', options: [['one', 'One part'], ['batch', 'A batch of 20 or more']] }
      ],
      controlsFirst: true,
      ariaLabel: 'Three staircase profiles showing the layer step of SLA, FDM and SLS on a 45 degree slope, with the best-fitting process outlined',
      height: function (w) { return 196; },
      draw: function (root, v, o) {
        var w = o.w, colW = w / 3, scores = ranking(v);
        var best = scores[0].k;
        W.text(root, 4, 16, '1 mm of a 45° slope, magnified', 'w-text-small', 'start');
        ['SLA', 'FDM', 'SLS'].forEach(function (k, i) {
          var p = PROC[k], n = Math.round(1 / p.lh), size = 96, x0 = i * colW + (colW - size) / 2 + 2, y0 = 34, step = size / n;
          if (k === best) root.appendChild(W.svg('rect', { x: i * colW + 3, y: 24, width: colW - 6, height: 164, rx: 8, class: 'w-fill-accent' }));
          var d = 'M' + x0 + ',' + (y0 + size);
          for (var j = 0; j < n; j++) {
            d += ' V' + (y0 + size - (j + 1) * step) + ' H' + (x0 + (j + 1) * step);
          }
          d += ' V' + (y0 + size) + ' Z';
          root.appendChild(W.svg('path', { d: d, class: 'w-fill' }));
          root.appendChild(W.svg('line', { x1: x0, y1: y0 + size, x2: x0 + size, y2: y0, class: 'w-line-warm', 'stroke-dasharray': '4 3' }));
          W.text(root, i * colW + colW / 2, y0 + size + 24, p.name, 'w-text', 'middle');
          W.text(root, i * colW + colW / 2, y0 + size + 42, fmt(p.lh, p.lh < 0.1 ? 2 : 1) + ' mm layers', 'w-text-small', 'middle');
        });
      },
      readout: function (v) {
        var rank = ranking(v), top = rank[0].total, html = '';
        rank.forEach(function (r, i) {
          var tag = r.total === top ? 'Best fit' : (r.total >= top - 2 ? 'Workable' : 'Poor fit');
          var good = r.parts.slice().sort(function (a, b) { return b[0] - a[0]; });
          var reason = good[0][1] + (good[1] && good[1][0] > 0 ? ', and ' + good[1][1] : '');
          var bad = r.parts.slice().sort(function (a, b) { return a[0] - b[0]; })[0];
          html += '<p class="w-result' + (i === 0 ? ' is-right' : '') + '"><strong>' + r.k + ': ' + tag + '.</strong> ' +
            reason.charAt(0).toUpperCase() + reason.slice(1) + '.' + (bad[0] < 0 ? ' Against it: ' + bad[1] + '.' : '') + '</p>';
        });
        return html;
      },
      source: 'Layer heights drawn: SLA 0.05 mm, from the 0.05 to 0.15 mm range given in the course textbook (p75); FDM 0.2 mm, SLS 0.1 mm and the build sizes in the rules are example values written for this book. The ranking is a simplified rule of thumb for learning, not a substitute for a quotation from a print service.'
    });
    function ranking(v) {
      var out = ['SLA', 'FDM', 'SLS'].map(function (k) {
        var r = PROC[k].rule, parts = [r.detail[v.detail], r.strength[v.strength], r.size[v.size], r.qty[v.qty]];
        return { k: k, parts: parts, total: parts.reduce(function (s, p) { return s + p[0]; }, 0) };
      });
      out.sort(function (a, b) { return b.total - a.total; });
      return out;
    }
  });
})();


/* ---- A3.1.js ---- */
/* A3.1 Material classification and properties: property explorer, density and stress calculators and four drills.
   The 25 materials are exposed as DTW.materials so that B3.1 can reuse the same data. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear, fmt = W.fmt;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ the data
  // Representative values for common grades, rounded. Part of the set was checked against the course textbook's property tables
  // (the course textbook, printed pp. 144 and 240 to 241); the rest are representative values written for the book (see the footnote). Each of rho (kg/m3), ts (tensile strength, MPa) and E (Young's modulus, GPa) is [typical, low, high],
  // the high and low being the spread across common grades. Timbers and bamboo are along the grain. cost is a class 1 to 5.
  var FAM = {
    metal: { label: 'Metals', mark: '●' }, polymer: { label: 'Polymers', mark: '■' }, natural: { label: 'Timber and bamboo', mark: '▲' },
    composite: { label: 'Composites', mark: '◆' }, ceramic: { label: 'Glass and concrete', mark: '✚' }
  };
  var COST = { 1: 'under about £2 per kg', 2: 'about £2 to £5 per kg', 3: 'about £5 to £15 per kg', 4: 'about £15 to £50 per kg', 5: 'over about £50 per kg' };
  var M = [
    { id: 'mild', name: 'Mild steel', fam: 'metal', rho: [7800, 7750, 7850], ts: [450, 350, 550], E: [205, 200, 210], cost: 1, uses: 'car body panels, girders, food cans' },
    { id: 'spring', name: 'Spring steel', fam: 'metal', rho: [7800, 7750, 7850], ts: [1400, 800, 2000], E: [205, 200, 210], cost: 2, uses: 'coil springs, hacksaw blades, tape measures' },
    { id: 'stainless', name: 'Stainless steel (304)', fam: 'metal', rho: [8000, 7900, 8000], ts: [600, 500, 750], E: [195, 190, 200], cost: 2, uses: 'cutlery, sinks, food-processing equipment' },
    { id: 'castiron', name: 'Grey cast iron', fam: 'metal', rho: [7100, 6800, 7300], ts: [250, 150, 400], E: [110, 80, 170], cost: 1, uses: 'engine blocks, manhole covers, frying pans' },
    { id: 'alu', name: 'Aluminium alloy (6xxx)', fam: 'metal', rho: [2700, 2650, 2800], ts: [300, 240, 340], E: [69, 68, 70], cost: 2, uses: 'bicycle frames, window frames, camera bodies' },
    { id: 'copper', name: 'Copper', fam: 'metal', rho: [8900, 8900, 8960], ts: [250, 200, 400], E: [120, 110, 130], cost: 3, uses: 'electrical wire, plumbing pipe, pan bases' },
    { id: 'brass', name: 'Brass (70/30)', fam: 'metal', rho: [8500, 8400, 8700], ts: [400, 300, 550], E: [100, 95, 110], cost: 3, uses: 'taps, musical instruments, door handles' },
    { id: 'titanium', name: 'Titanium alloy (Ti-6Al-4V)', fam: 'metal', rho: [4430, 4400, 4500], ts: [950, 900, 1100], E: [114, 105, 120], cost: 4, uses: 'jet engine parts, hip implants, premium bicycle frames' },
    { id: 'hdpe', name: 'HDPE', fam: 'polymer', rho: [955, 940, 970], ts: [28, 20, 38], E: [0.9, 0.5, 1.3], cost: 1, uses: 'milk bottles, crates, water pipes' },
    { id: 'pp', name: 'Polypropylene', fam: 'polymer', rho: [905, 890, 920], ts: [35, 28, 42], E: [1.4, 0.9, 1.8], cost: 1, uses: 'food tubs, chairs, living hinges' },
    { id: 'pvc', name: 'Rigid PVC', fam: 'polymer', rho: [1400, 1300, 1450], ts: [50, 40, 60], E: [3.0, 2.4, 4.0], cost: 1, uses: 'window frames, drain pipes, bank cards' },
    { id: 'abs', name: 'ABS', fam: 'polymer', rho: [1050, 1030, 1070], ts: [40, 30, 50], E: [2.2, 1.8, 2.8], cost: 2, uses: 'LEGO bricks, keyboard keys, appliance housings' },
    { id: 'pmma', name: 'Acrylic (PMMA)', fam: 'polymer', rho: [1180, 1160, 1200], ts: [70, 55, 80], E: [3.0, 2.7, 3.5], cost: 2, uses: 'aquarium panels, light diffusers, shop signs' },
    { id: 'nylon', name: 'Nylon 6,6', fam: 'polymer', rho: [1140, 1130, 1150], ts: [80, 60, 90], E: [2.8, 1.8, 3.3], cost: 2, uses: 'gears, cable ties, bearing bushes' },
    { id: 'pc', name: 'Polycarbonate', fam: 'polymer', rho: [1200, 1190, 1220], ts: [65, 55, 75], E: [2.4, 2.2, 2.6], cost: 2, uses: 'safety glasses, discs, riot shields' },
    { id: 'pla', name: 'PLA', fam: 'polymer', rho: [1250, 1210, 1270], ts: [55, 40, 65], E: [3.5, 2.7, 4.0], cost: 2, uses: '3D-printing filament, compostable cups, plant pots' },
    { id: 'epoxy', name: 'Epoxy resin (unfilled)', fam: 'polymer', rho: [1200, 1100, 1400], ts: [60, 35, 100], E: [3.0, 2.4, 4.1], cost: 3, uses: 'adhesives, circuit-board laminates, coatings' },
    { id: 'rubber', name: 'Natural rubber (vulcanised)', fam: 'polymer', rho: [950, 910, 1000], ts: [20, 10, 30], E: [0.03, 0.01, 0.1], cost: 2, uses: 'tyres, gloves, hot-water bottles' },
    { id: 'oak', name: 'Oak (along the grain)', fam: 'natural', rho: [700, 600, 900], ts: [80, 50, 120], E: [11, 10, 14], cost: 2, uses: 'furniture, flooring, barrels' },
    { id: 'pine', name: 'Pine (along the grain)', fam: 'natural', rho: [500, 420, 600], ts: [60, 40, 100], E: [10, 8, 14], cost: 1, uses: 'roof trusses, pallets, budget furniture' },
    { id: 'bamboo', name: 'Bamboo (along the fibres)', fam: 'natural', rho: [700, 600, 800], ts: [150, 100, 250], E: [17, 10, 25], cost: 2, uses: 'scaffolding, flooring, chopsticks' },
    { id: 'gfrp', name: 'Glass-fibre composite (GRP)', fam: 'composite', rho: [1700, 1500, 1900], ts: [200, 80, 500], E: [20, 10, 40], cost: 3, uses: 'boat hulls, canoes, car body panels' },
    { id: 'cfrp', name: 'Carbon-fibre composite (CFRP)', fam: 'composite', rho: [1550, 1500, 1600], ts: [1500, 600, 2000], E: [150, 60, 200], cost: 5, uses: 'racing bicycles, aircraft structures, tennis rackets' },
    { id: 'glass', name: 'Soda-lime glass', fam: 'ceramic', rho: [2500, 2440, 2550], ts: [50, 30, 90], E: [70, 68, 74], cost: 1, uses: 'windows, bottles, jars' },
    { id: 'concrete', name: 'Concrete', fam: 'ceramic', rho: [2400, 2200, 2500], ts: [3, 2, 5], E: [30, 20, 45], cost: 1, uses: 'foundations, bridges, paving' }
  ];
  W.materials = M;
  W.materialFamilies = FAM;
  W.materialCost = COST;

  // ------------------------------------------------------------------ the property explorer (Ashby-style charts)
  var MODES = {
    strength: { label: 'Strength vs density', x: 'rho', y: 'ts', xLab: 'Density (kg/m³, log scale)', yLab: 'Tensile strength (MPa, log scale)',
      xr: [300, 12000], yr: [1, 5000], xt: [500, 1000, 2000, 5000, 10000], yt: [1, 10, 100, 1000] },
    stiffness: { label: 'Stiffness vs density', x: 'rho', y: 'E', xLab: 'Density (kg/m³, log scale)', yLab: 'Young’s modulus (GPa, log scale)',
      xr: [300, 12000], yr: [0.001, 1000], xt: [500, 1000, 2000, 5000, 10000], yt: [0.001, 0.01, 0.1, 1, 10, 100, 1000] },
    cost: { label: 'Stiffness vs cost class', x: 'cost', y: 'E', xLab: 'Cost class (1 cheapest, 5 dearest)', yLab: 'Young’s modulus (GPa, log scale)',
      xr: [0.4, 5.6], yr: [0.001, 1000], xt: [1, 2, 3, 4, 5], yt: [0.001, 0.01, 0.1, 1, 10, 100, 1000] }
  };

  function val(m, key) { return key === 'cost' ? m.cost : m[key][0]; }

  function initExplorer(body) {
    var state = { mode: 'strength', sel: 'alu', fam: 'all' };
    var chart = el('div', { class: 'w-chart' });
    var readout = W.status('w-readout');
    var chips = el('div', { class: 'w-presets', role: 'group', 'aria-label': 'Choose a material' });
    var modeSeg = W.segmented('Chart', Object.keys(MODES).map(function (k) { return [k, MODES[k].label]; }), state.mode, function (v) { state.mode = v; draw(); });
    var famSeg = W.segmented('Show', [['all', 'All']].concat(Object.keys(FAM).map(function (k) { return [k, FAM[k].mark + ' ' + FAM[k].label]; })), state.fam, function (v) { state.fam = v; draw(); });
    var chipEls = {};
    M.forEach(function (m) {
      var b = W.chip(m.name, function () { state.sel = m.id; draw(); });
      b.setAttribute('aria-pressed', 'false');
      chipEls[m.id] = b; chips.appendChild(b);
    });
    append(body, [
      W.intro('Twenty-five common materials plotted on an Ashby-style chart: both axes are logarithmic, so each gridline is ten times the one before. Switch the chart, filter by family, and tap a point (or a name below) to see its properties and typical products.'),
      el('div', { class: 'w-controls' }, [modeSeg, famSeg]),
      chart, readout, el('p', { class: 'w-intro', text: 'All 25 materials:' }), chips,
      W.source('Representative values for common grades, rounded. Checked against the course textbook’s property tables (the course textbook, pp. 144 and 240 to 241, which adapt the ASM Handbook): the Young’s moduli of steel, stainless steel, aluminium, copper, titanium, nylon, oak, glass, rubber (0.01 to 0.1 GPa; the typical 0.03 is a value chosen inside that range) and carbon-fibre composite (150 GPa); the densities of aluminium, brass, grey cast iron, steel, stainless steel, titanium alloy, HDPE, nylon, polycarbonate, glass and concrete, to within about 5%; and tensile strengths that fall inside the spread shown for titanium, stainless steel, concrete, HDPE, grey cast iron and brass. Every other density, strength and cost class is a representative value written for the book, not taken from a table, and the cost classes are a rough guide. The box around the selected point is the spread across common grades and processing, so check a data sheet before using any value in a design. Timber and bamboo are along the grain; glass and concrete are weak in tension and far stronger in compression. Cost class is a rough relative price of the raw material per kilogram: 1 under about £2, 2 about £2 to £5, 3 about £5 to £15, 4 about £15 to £50, 5 over about £50. It moves with grade, form and year.')
    ]);

    function lg(v) { return Math.log10(v); }
    function marker(root, fam, x, y, cls) {
      var g = svg('g', { class: cls });
      if (fam === 'metal') g.appendChild(svg('circle', { cx: x, cy: y, r: 6, class: 'w-solid-accent' }));
      else if (fam === 'polymer') g.appendChild(svg('rect', { x: x - 5.5, y: y - 5.5, width: 11, height: 11, class: 'w-solid-warm' }));
      else if (fam === 'natural') g.appendChild(svg('polygon', { points: x + ',' + (y - 7) + ' ' + (x + 7) + ',' + (y + 5) + ' ' + (x - 7) + ',' + (y + 5), class: 'w-solid-muted' }));
      else if (fam === 'composite') g.appendChild(svg('polygon', { points: x + ',' + (y - 7.5) + ' ' + (x + 7.5) + ',' + y + ' ' + x + ',' + (y + 7.5) + ' ' + (x - 7.5) + ',' + y, class: 'w-solid' }));
      else g.appendChild(svg('path', { d: 'M' + (x - 6) + ',' + y + ' H' + (x + 6) + ' M' + x + ',' + (y - 6) + ' V' + (y + 6), class: 'w-line', 'stroke-width': 3.5 }));
      return g;
    }

    function draw() {
      var md = MODES[state.mode];
      modeSeg.update(state.mode); famSeg.update(state.fam);
      var w = Math.max(320, Math.min(640, chart.clientWidth || 640)), h = w < 480 ? 310 : 350;
      var pl = 52, pr = 14, pt = 26, pb = 44;
      var isLogX = md.x !== 'cost';
      var X0 = isLogX ? lg(md.xr[0]) : md.xr[0], X1 = isLogX ? lg(md.xr[1]) : md.xr[1], Y0 = lg(md.yr[0]), Y1 = lg(md.yr[1]);
      function sx(v) { return pl + ((isLogX ? lg(v) : v) - X0) / (X1 - X0) * (w - pl - pr); }
      function sy(v) { return h - pb - (lg(v) - Y0) / (Y1 - Y0) * (h - pt - pb); }
      var root = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, class: 'w-svg', role: 'group', 'aria-label': md.label + ': twenty-five materials plotted on logarithmic axes; each point is a button' });   // group, not img: it holds buttons
      // grid and ticks
      md.xt.forEach(function (t) {
        root.appendChild(svg('line', { x1: sx(t), x2: sx(t), y1: pt, y2: h - pb, class: 'w-line-soft' }));
        W.text(root, sx(t), h - pb + 16, fmt(t), 'w-tick', 'middle');
      });
      md.yt.forEach(function (t) {
        root.appendChild(svg('line', { x1: pl, x2: w - pr, y1: sy(t), y2: sy(t), class: 'w-line-soft' }));
        W.text(root, pl - 6, sy(t) + 4, t < 1 ? String(t) : fmt(t), 'w-tick', 'end');
      });
      root.appendChild(svg('line', { x1: pl, y1: h - pb, x2: w - pr, y2: h - pb, class: 'w-axis' }));
      root.appendChild(svg('line', { x1: pl, y1: pt, x2: pl, y2: h - pb, class: 'w-axis' }));
      W.text(root, w - pr, h - 6, md.xLab, 'w-tick', 'end');
      W.text(root, 4, 14, md.yLab, 'w-tick', 'start');

      // jitter for the cost chart: spread points that share a cost class sideways
      var seen = {};
      var pos = {};
      M.forEach(function (m) {
        var xv = val(m, md.x), yv = val(m, md.y), dx = 0;
        if (md.x === 'cost') { var n = seen[m.cost] = (seen[m.cost] || 0) + 1; dx = ((n - 1) % 5 - 2) * 13; }
        pos[m.id] = [sx(xv) + dx, sy(yv)];
      });
      var sel = M.filter(function (m) { return m.id === state.sel; })[0];
      // range box of the selected material
      if (md.x === 'rho') {
        var bx0 = sx(sel.rho[1]), bx1 = sx(sel.rho[2]), by0 = sy(sel[md.y][2]), by1 = sy(sel[md.y][1]);
        root.appendChild(svg('rect', { x: bx0 - 2, y: by0, width: Math.max(4, bx1 - bx0 + 4), height: Math.max(4, by1 - by0), rx: 4, class: 'w-fill-accent', opacity: 0.55 }));
      } else {
        root.appendChild(svg('line', { x1: pos[sel.id][0], x2: pos[sel.id][0], y1: sy(sel.E[1]), y2: sy(sel.E[2]), class: 'w-line-accent' }));
      }
      M.forEach(function (m) {
        var p = pos[m.id], on = state.fam === 'all' || state.fam === m.fam;
        var g = marker(root, m.fam, p[0], p[1], 'ex-pt' + (on ? '' : ' is-dim'));
        g.setAttribute('opacity', on ? 1 : 0.18);
        g.style.cursor = 'pointer';
        var hit = svg('circle', { cx: p[0], cy: p[1], r: 13, fill: 'transparent' });
        g.appendChild(hit);
        g.appendChild(svg('title', { text: m.name }));
        // each point is a button: a click or Enter/Space chooses it (and counts as using the tool)
        g.setAttribute('role', 'button');
        g.setAttribute('aria-label', m.name + (m.id === state.sel ? ', selected' : ''));
        if (on) g.setAttribute('tabindex', '0');
        g.setAttribute('data-id', m.id);
        g.addEventListener('click', function () { state.sel = m.id; draw(); });
        g.addEventListener('keydown', function (e) {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault(); state.sel = m.id; state.refocus = true; draw();
        });
        root.appendChild(g);
      });
      var sp = pos[sel.id];
      root.appendChild(svg('circle', { cx: sp[0], cy: sp[1], r: 11, class: 'w-line-accent' }));
      var right = sp[0] < w * 0.6;
      var lab = svg('text', { x: sp[0] + (right ? 15 : -15), y: sp[1] + (sp[1] < pt + 20 ? 16 : -10), class: 'w-text d-halo', 'text-anchor': right ? 'start' : 'end', text: sel.name });
      root.appendChild(lab);
      clear(chart); chart.appendChild(root);
      if (state.refocus) {        // a keyboard choice keeps focus on the point chosen, though the chart was redrawn
        state.refocus = false;
        var back = root.querySelector('[data-id="' + state.sel + '"]'); if (back) back.focus();
      }

      // readout
      var rng = function (a, d) { return a[1] === a[2] ? '' : ' (spread ' + fmtNum(a[1], d) + ' to ' + fmtNum(a[2], d) + ')'; };
      clear(readout);
      readout.innerHTML =
        '<p class="w-result"><strong>' + sel.name + '</strong> <span class="w-result-note">' + FAM[sel.fam].mark + ' ' + FAM[sel.fam].label + '</span></p>' +
        '<p class="w-result"><span class="w-result-label">Density</span> <strong>' + fmtNum(sel.rho[0]) + ' kg/m³</strong><span class="w-result-note">' + rng(sel.rho) + '</span></p>' +
        '<p class="w-result"><span class="w-result-label">Tensile strength</span> <strong>' + fmtNum(sel.ts[0]) + ' MPa</strong><span class="w-result-note">' + rng(sel.ts) + '</span></p>' +
        '<p class="w-result"><span class="w-result-label">Young’s modulus</span> <strong>' + fmtNum(sel.E[0]) + ' GPa</strong><span class="w-result-note">' + rng(sel.E) + '</span></p>' +
        '<p class="w-result"><span class="w-result-label">Cost class</span> <strong>' + sel.cost + ' of 5</strong><span class="w-result-note"> (' + COST[sel.cost] + ')</span></p>' +
        '<p class="w-result"><span class="w-result-label">Found in</span> ' + sel.uses + '.</p>';
      M.forEach(function (m) {
        var on = m.id === state.sel;
        chipEls[m.id].setAttribute('aria-pressed', on ? 'true' : 'false');
        chipEls[m.id].style.borderColor = on ? 'var(--accent)' : '';
        chipEls[m.id].style.background = on ? 'var(--accent-soft)' : '';
        chipEls[m.id].style.fontWeight = on ? '700' : '';
      });
    }
    function fmtNum(v) { return v < 0.01 ? String(v) : (v < 10 ? fmt(v, v < 1 ? 2 : 1).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1') : fmt(v)); }
    draw();
    var lastW = chart.clientWidth, timer = null;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { if (chart.clientWidth !== lastW) { lastW = chart.clientWidth; draw(); } }, 150); });
  }
  W.register('property-explorer', 'Property explorer', initExplorer);

  // ------------------------------------------------------------------ A3.1.1 physical, chemical or mechanical?
  W.register('property-or-not', 'Physical, chemical or mechanical?', function (body) {
    W.sorter(body, {
      intro: 'Each statement describes a property. Put it in the right family with the quick test: if nothing happens to the sample when you measure it, it is physical; if the material turns into something else, it is chemical; if a force is involved, it is mechanical.',
      categories: [{ key: 'physical', label: 'Physical' }, { key: 'chemical', label: 'Chemical' }, { key: 'mechanical', label: 'Mechanical' }],
      shuffle: true,
      items: [
        { text: 'Copper is a good conductor of electricity.', cat: 'physical', why: 'Conductivity is measured without changing the copper.' },
        { text: 'Iron rusts in damp air.', cat: 'chemical', why: 'Rust is not iron: the metal reacts with oxygen and water and becomes something else (corrosion).' },
        { text: 'A glass tumbler shatters when it hits a tile floor.', cat: 'mechanical', why: 'A force breaks it with almost no deformation first: brittleness, a mechanical property.' },
        { text: 'Aluminium melts at 660 °C.', cat: 'physical', why: 'Melting point is a physical property: the metal is still aluminium when it solidifies.' },
        { text: 'A rubber band returns to its length when released.', cat: 'mechanical', why: 'Recovering after a force is removed is elasticity.' },
        { text: 'Nylon absorbs water from damp air.', cat: 'chemical', why: 'Hygroscopy is listed among the chemical properties: the material interacts with moisture and changes.' },
        { text: 'Polystyrene foam is a poor conductor of heat.', cat: 'physical', why: 'Thermal conductivity is measured without changing the foam.' },
        { text: 'Cotton catches fire easily.', cat: 'chemical', why: 'Burning turns the cotton into ash and gas, so flammability is a chemical property.' },
        { text: 'Steel is about three times as dense as aluminium.', cat: 'physical', why: 'Density, mass per unit volume, is a physical property.' },
        { text: 'A copper bar can be drawn out into a thin wire.', cat: 'mechanical', why: 'Being drawn out under tension is ductility, which involves a force.' },
        { text: 'Stainless steel does not stain when it touches acidic food.', cat: 'chemical', why: 'Resisting reaction with acid, and corrosion, is a chemical property (reactivity).' },
        { text: 'A diamond scratches almost anything.', cat: 'mechanical', why: 'Resistance to scratching is hardness, a response to a force at the surface.' },
        { text: 'A steel rail grows slightly longer on a hot day.', cat: 'physical', why: 'Thermal expansion is measured without changing the material.' }
      ],
      source: 'Families as defined in A3.1.1. The statements are invented examples.'
    });
  });

  // ------------------------------------------------------------------ A3.1.2 natural or human-made?
  W.register('origin-sorter', 'Natural or human-made?', function (body) {
    W.sorter(body, {
      intro: 'Classify each material by where it comes from, as the guide does: natural, or human-made.',
      categories: [{ key: 'natural', label: 'Natural' }, { key: 'human', label: 'Human-made' }],
      shuffle: true,
      items: [
        { text: 'Oak timber', cat: 'natural', why: 'Cut from a tree and used with little processing.' },
        { text: 'MDF', cat: 'human', why: 'Wood fibres bonded with resin and pressed into board: manufactured, even though the fibres are natural.' },
        { text: 'Wool', cat: 'natural', why: 'Shorn from sheep and spun: a natural textile.' },
        { text: 'Polyester fleece', cat: 'human', why: 'A polymer made from crude oil, so a human-made textile.' },
        { text: 'Steel', cat: 'human', why: 'Iron ore is natural, but steel is made by refining it and alloying with carbon. Some classifications count a refined metal as natural because its ore is.' },
        { text: 'Natural rubber', cat: 'natural', why: 'Tapped from rubber trees. Natural rubber is one of the few natural polymers.' },
        { text: 'Soda-lime glass', cat: 'human', why: 'Made by melting sand with soda and lime. Obsidian is natural glass, but the glass in a window is made.' },
        { text: 'Leather', cat: 'natural', why: 'An animal hide, tanned: natural in origin.' },
        { text: 'Carbon-fibre composite', cat: 'human', why: 'Fibres and resin engineered into a composite.' },
        { text: 'Cotton', cat: 'natural', why: 'Fibres from the cotton plant.' },
        { text: 'Plywood', cat: 'human', why: 'A composite: veneers glued together. Its parts are natural but the board is an assembly made by people.' },
        { text: 'Acrylic sheet', cat: 'human', why: 'A polymer synthesised from oil-derived chemicals.' }
      ],
      source: 'Classification as in A3.1.2.'
    });
  });

  // ------------------------------------------------------------------ A3.1.4 density calculator
  W.register('density-calc', 'Density calculator', function (body) {
    W.calculator(body, {
      intro: 'Density = mass ÷ volume. Enter the mass and volume of a sample, or try a preset, and compare the result with the materials in the explorer. The presets use typical handbook densities.',
      inputs: [
        { key: 'm', label: 'Mass', unit: 'kg', min: 0.1, max: 20, step: 0.01, value: 2.7, dp: 2 },
        { key: 'v', label: 'Volume', unit: 'cm³', min: 10, max: 5000, step: 10, value: 1000, dp: 0 }
      ],
      presets: [
        { label: 'Aluminium, 100 mm cube', values: { m: 2.7, v: 1000 } },
        { label: 'Steel, 100 mm cube', values: { m: 7.8, v: 1000 } },
        { label: 'Pine, 1 litre block', values: { m: 0.5, v: 1000 } },
        { label: 'HDPE, 1 litre', values: { m: 0.96, v: 1000 } }
      ],
      formula: function (v) {
        var vm = v.v * 1e-6, rho = v.m / vm;
        return 'ρ = m ÷ V = ' + fmt(v.m, 2) + ' kg ÷ ' + vm.toFixed(6).replace(/0+$/, '') + ' m³ = ' + fmt(rho) + ' kg/m³';
      },
      compute: function (v) {
        var rho = v.m / (v.v * 1e-6);
        var best = M.slice().sort(function (a, b) { return Math.abs(Math.log(a.rho[0] / rho)) - Math.abs(Math.log(b.rho[0] / rho)); })[0];
        var close = Math.abs(best.rho[0] - rho) / rho < 0.15;
        return [
          { label: 'Density:', value: fmt(rho), unit: 'kg/m³' },
          { label: 'Closest in the explorer:', value: best.name, note: '(' + fmt(best.rho[0]) + ' kg/m³)' + (close ? '' : ', but not very close') },
          { label: 'In water (1,000 kg/m³):', value: rho < 1000 ? 'floats' : 'sinks' }
        ];
      },
      source: 'Volumes are in cm³ (1 cm³ = 0.000001 m³). A 100 mm cube is 1,000 cm³. Densities of the presets are typical handbook values.'
    });
  });

  // ------------------------------------------------------------------ A3.1.6 stress calculator and mechanical terms
  W.register('stress-calc', 'Stress calculator', function (body) {
    W.calculator(body, {
      intro: 'Stress = force ÷ area. Pull a bar with a force and see the stress in it, then see which materials in the explorer have a typical tensile strength above it. A real design would add a safety factor, which B3.2 covers.',
      inputs: [
        { key: 'f', label: 'Pulling force', unit: 'kN', min: 0.5, max: 100, step: 0.5, value: 12, dp: 1 },
        { key: 'a', label: 'Cross-section area', unit: 'mm²', min: 5, max: 500, step: 5, value: 40, dp: 0 }
      ],
      presets: [
        { label: '12 kN on 40 mm²', values: { f: 12, a: 40 } },
        { label: '10 kN on 200 mm²', values: { f: 10, a: 200 } },
        { label: '50 kN on 100 mm²', values: { f: 50, a: 100 } }
      ],
      formula: function (v) {
        var N = v.f * 1000, s = N / v.a;
        return 'σ = F ÷ A = ' + fmt(N) + ' N ÷ ' + fmt(v.a) + ' mm² = ' + fmt(s, s < 10 ? 2 : 0) + ' N/mm² = ' + fmt(s, s < 10 ? 2 : 0) + ' MPa';
      },
      compute: function (v) {
        var s = v.f * 1000 / v.a;
        var ok = M.filter(function (m) { return m.ts[0] > s; });
        return [
          { label: 'Stress:', value: fmt(s, s < 10 ? 2 : 0), unit: 'MPa' },
          { label: 'Typical tensile strength above this:', value: ok.length + ' of ' + M.length + ' materials',
            note: ok.length && ok.length <= 8 ? ': ' + ok.map(function (m) { return m.name; }).join(', ') : '' }
        ];
      },
      source: '1 N/mm² = 1 MPa. Tensile strengths are the typical values in the property explorer. Using a typical value with no safety factor is for practice only.'
    });
  });

  W.register('mechanical-terms', 'Name the mechanical property', function (body) {
    function opts(correct, wrongs) {
      return [{ text: correct, ok: true }].concat(wrongs.map(function (w) { return { text: w[0], ok: false, why: w[1] }; }));
    }
    W.matcher(body, {
      intro: 'Four of the mechanical properties in A3.1.6 sound alike. Choose the property that explains each situation.',
      shuffle: true,
      scenarios: [
        { prompt: 'A copper bar is pulled through a die to make wire.', why: 'Being drawn out under tension without breaking is ductility.',
          options: opts('Ductility', [['Malleability', 'Malleability is about being hammered or rolled under compression, not drawn out.'], ['Hardness', 'Hardness is resistance to scratching and indentation.'], ['Elasticity', 'Elastic material would spring back rather than stay drawn out.']]) },
        { prompt: 'A pressed steel car door is dented in a minor knock and stays dented.', why: 'Permanent deformation without breaking is plasticity.',
          options: opts('Plasticity', [['Elasticity', 'Elastic deformation would recover when the load is removed.'], ['Brittleness', 'A brittle material would crack rather than dent.'], ['Hardness', 'Hardness resists denting rather than describing a dent that stays.']]) },
        { prompt: 'A ceramic mug shatters on a tile floor without bending first.', why: 'Fracture with little deformation and little energy absorbed is brittleness.',
          options: opts('Brittleness', [['Toughness', 'Toughness is the opposite: absorbing energy without fracturing.'], ['Ductility', 'A ductile material would stretch before it broke.'], ['Malleability', 'Malleable material would flatten rather than shatter.']]) },
        { prompt: 'Two beams of the same size carry the same load. The aluminium beam sags further than the steel one. Which property differs?', why: 'How far a part deflects under load is set by stiffness (Young’s modulus), about 200 GPa for steel against 70 GPa for aluminium.',
          options: opts('Stiffness', [['Hardness', 'Hardness is about the surface, not how far a beam bends.'], ['Ductility', 'Ductility is about being drawn out before breaking.'], ['Toughness', 'Toughness is about absorbing impact energy before fracture.']]) },
        { prompt: 'A cycle helmet shell takes a hard knock and cracks nothing.', why: 'Absorbing energy and deforming without fracturing is toughness.',
          options: opts('Toughness', [['Hardness', 'A hard material resists scratches but can still be brittle.'], ['Stiffness', 'Stiffness is resistance to elastic deformation, not to fracture.'], ['Elasticity', 'Elasticity describes recovery of shape, not surviving an impact.']]) },
        { prompt: 'A bridge deck rests on a concrete column. Which strength matters most for the column?', why: 'A column is squeezed, so it needs compressive strength; concrete is far stronger in compression than in tension.',
          options: opts('Compressive strength', [['Tensile strength', 'Tensile strength is resistance to pulling, which is not what a column does.'], ['Ductility', 'Concrete is not ductile, and the column is not being drawn out.'], ['Malleability', 'The column is not being hammered or rolled.']]) }
      ],
      source: 'Definitions as in the A3.1.6 table.'
    });
  });

  // ------------------------------------------------------------------ A3.1.8 smart materials
  W.register('smart-matcher', 'Match the smart material', function (body) {
    function opts(correct, wrongs) {
      return [{ text: correct, ok: true }].concat(wrongs.map(function (w) { return { text: w[0], ok: false, why: w[1] }; }));
    }
    W.matcher(body, {
      intro: 'A smart material reacts to a stimulus. Read the situation, identify the stimulus and the response, and choose the material.',
      shuffle: true,
      scenarios: [
        { prompt: 'A gas lighter makes a spark when the button is pressed.', why: 'Pressure produces a voltage: that is the piezoelectric effect.',
          options: opts('Piezoelectric material', [['Thermoelectric material', 'A thermoelectric material needs a temperature difference, not a squeeze.'], ['Photochromic material', 'Photochromic materials respond to light with a colour change.'], ['Shape memory alloy', 'A shape memory alloy changes shape with temperature or load, it does not make a spark.']]) },
        { prompt: 'Spectacle lenses darken in bright sun and clear again indoors.', why: 'Ultraviolet light causes a reversible colour change: photochromicity.',
          options: opts('Photochromic material', [['Thermochromic material', 'Thermochromic materials respond to temperature, not light.'], ['Piezoelectric material', 'Piezoelectric materials respond to pressure with a voltage.'], ['Magneto-rheostatic fluid', 'MR fluid responds to a magnetic field by thickening.']]) },
        { prompt: 'A dental archwire bent around crooked teeth keeps pushing them back to a set curve.', why: 'Returning to a remembered shape, and flexing far more than steel, is the behaviour of a shape memory alloy such as nitinol.',
          options: opts('Shape memory alloy', [['Piezoelectric material', 'There is no voltage involved here.'], ['Electro-rheostatic fluid', 'ER fluid changes viscosity in an electric field.'], ['Thermoelectric material', 'The wire is not producing a voltage from a temperature difference.']]) },
        { prompt: 'A car’s damper becomes stiffer within milliseconds when a magnetic field is switched on around the fluid.', why: 'A fluid that thickens in a magnetic field is magneto-rheostatic.',
          options: opts('Magneto-rheostatic fluid', [['Shape memory alloy', 'A shape memory alloy does not change viscosity.'], ['Piezoelectric material', 'The stimulus here is a magnetic field, not pressure.'], ['Photochromic material', 'Nothing in the situation involves light or colour.']]) },
        { prompt: 'A space probe’s generator makes electricity from a temperature difference between a hot source and the cold of space.', why: 'A voltage from a temperature difference across a junction of two conductors is the Seebeck effect: a thermoelectric material.',
          options: opts('Thermoelectric material', [['Piezoelectric material', 'No pressure or squeezing is involved.'], ['Electro-rheostatic fluid', 'ER fluid thickens in an electric field; it does not generate power.'], ['Photochromic material', 'Photochromic materials change colour with light, they do not generate electricity.']]) },
        { prompt: 'A baby’s spoon changes colour when the food on it is too hot.', why: 'A colour change in response to temperature is thermochromic behaviour.',
          options: opts('Thermochromic material', [['Photochromic material', 'Photochromic materials respond to light, not heat.'], ['Thermoelectric material', 'A thermoelectric material produces a voltage rather than a colour change.'], ['Shape memory alloy', 'A shape memory alloy changes shape, not colour.']]) }
      ],
      source: 'Stimulus and response pairs as in the A3.1.8 table. The scenarios are invented.'
    });
  });
})();


/* ---- A3.2.js ---- */
/* A3.2 Structural systems: structure sorter, beam drill, force sorter, stress-strain explorer,
   "Will it stand?" beam lab, and the safety-factor calculator. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, fmt = W.fmt, sig = W.sig;

  // ------------------------------------------------------------------ small SVG string helpers
  function S(vb, inner) { return '<svg viewBox="' + vb + '" role="img" aria-label="Diagram of a structural member">' + inner + '</svg>'; }
  function ln(x1, y1, x2, y2, cls) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="' + (cls || 'w-line') + '"/>'; }
  function poly(pts, cls) { return '<polygon points="' + pts.map(function (p) { return p.join(','); }).join(' ') + '" class="' + (cls || 'w-fill') + '"/>'; }
  function circ(x, y, r) { return '<circle cx="' + x + '" cy="' + y + '" r="' + r + '" class="w-fill"/>'; }
  function rct(x, y, w, h, cls) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" class="' + (cls || 'w-fill') + '"/>'; }
  function hatchH(x1, x2, y) { var o = ''; for (var x = x1; x < x2; x += 8) o += ln(x, y, x - 7, y + 7, 'w-line-soft'); return o; }
  function hatchV(x, y1, y2, side) { var o = ''; for (var y = y1; y < y2; y += 8) o += ln(x, y, x + side * 7, y + 7, 'w-line-soft'); return o; }
  function pinS(x, y) { return poly([[x, y], [x - 11, y + 15], [x + 11, y + 15]]) + ln(x - 18, y + 15, x + 18, y + 15) + hatchH(x - 10, x + 26, y + 15); }
  function rollS(x, y) { return poly([[x, y], [x - 11, y + 14], [x + 11, y + 14]]) + circ(x - 5, y + 18, 3.5) + circ(x + 5, y + 18, 3.5) + ln(x - 18, y + 22, x + 18, y + 22) + hatchH(x - 10, x + 26, y + 22); }
  function wallS(x, y1, y2, side) { return ln(x, y1, x, y2, 'w-line') + '<line x1="' + x + '" y1="' + y1 + '" x2="' + x + '" y2="' + y2 + '" class="w-line" stroke-width="4"/>' + hatchV(x, y1 + 2, y2, side); }
  function downArrow(x, y1, y2) {
    return '<line x1="' + x + '" y1="' + y1 + '" x2="' + x + '" y2="' + (y2 - 7) + '" class="w-arrow-2"/><polygon points="' + x + ',' + y2 + ' ' + (x - 5) + ',' + (y2 - 10) + ' ' + (x + 5) + ',' + (y2 - 10) + '" class="w-arrow-2 w-arrow-head"/>';
  }
  var VB = '0 0 200 110';

  // ------------------------------------------------------------------ structure sorter (A3.2.2)
  W.register('structure-sorter', 'Frame, shell or solid?', function (body, W) {
    W.sorter(body, {
      intro: 'Classify each item by how it carries its load, not by what it is made of. Choose frame, shell or solid.',
      shuffle: true,
      categories: [{ key: 'frame', label: 'Frame' }, { key: 'shell', label: 'Shell' }, { key: 'solid', label: 'Solid' }],
      items: [
        { text: 'A bicycle frame of welded steel tubes', cat: 'frame', why: 'A network of slender members; the arrangement of the tubes carries the rider.' },
        { text: 'The polycarbonate outer layer of a crash helmet', cat: 'shell', why: 'A thin curved surface that spreads an impact over its whole area and encloses a space.' },
        { text: 'A concrete gravity dam', cat: 'solid', why: 'It resists the water by sheer mass, which is why it uses so much material.' },
        { text: 'Scaffolding around a building', cat: 'frame', why: 'Slender poles joined and braced into an open network, light and quick to extend.' },
        { text: 'A plastic drinks bottle', cat: 'shell', why: 'A thin moulded skin; it has no internal framework and its curved walls carry the load.' },
        { text: 'The expanded polystyrene liner inside a cycle helmet', cat: 'solid', why: 'A solid block of foam that crushes in a controlled way; its bulk absorbs the impact.' },
        { text: 'The fuselage skin of an airliner', cat: 'shell', why: 'A thin curved skin carries much of the load (with stiffening ribs inside it), so it is classed as a shell.' },
        { text: 'A roof truss', cat: 'frame', why: 'Slender members joined in triangles; the triangles stop it changing shape.' },
        { text: 'A hammer head', cat: 'solid', why: 'A solid mass of steel; it is too small for saving material to matter, and its weight is useful.' }
      ],
      source: 'Examples chosen for this book; the three classes are those named in the guide (A3.2.2).'
    });
  });

  // ------------------------------------------------------------------ beam drill (A3.2.3)
  W.register('beam-drill', 'Name the beam', function (body, W) {
    var load = downArrow(100, 8, 38);
    var BEAMS = [
      { name: 'Simply supported beam',
        hint: 'A pin at one end and a roller at the other. The ends can rotate and the roller lets the beam slide as it bends; with a central load, bending is greatest at mid-span. A plank across a stream.',
        desc: 'A bar on a triangle at left and a triangle on wheels at right, with one arrow pressing down mid-bar.',
        svg: S(VB, rct(30, 42, 140, 8) + pinS(46, 50) + rollS(154, 50) + load) },
      { name: 'Fixed beam',
        hint: 'Built in rigidly at both ends, so neither end can rotate. Stiffer than a simply supported beam, but it passes bending into the walls. A cast-in-place concrete floor.',
        desc: 'A horizontal bar with a hatched wall at each end and a single arrow pressing down on the middle.',
        svg: S(VB, rct(26, 42, 148, 8) + wallS(26, 22, 78, -1) + wallS(174, 22, 78, 1) + load) },
      { name: 'Cantilever beam',
        hint: 'Built in at one end only. Bending is greatest at the wall and the free end deflects most. A balcony or a diving board.',
        desc: 'A bar fixed into a hatched wall at left, free at right, with an arrow pressing down near the tip.',
        svg: S(VB, rct(26, 42, 140, 8) + wallS(26, 22, 78, -1) + downArrow(160, 8, 38)) },
      { name: 'Continuously supported beam',
        hint: 'Three or more supports, so the load is shared between spans and each span can be lighter. A multi-span bridge deck.',
        desc: 'A long bar on three supports, one plain triangle and two on wheels, with two arrows pressing down between them.',
        svg: S(VB, rct(20, 42, 160, 8) + pinS(36, 50) + rollS(100, 50) + rollS(164, 50) + downArrow(68, 8, 38) + downArrow(132, 8, 38)) },
      { name: 'Column',
        hint: 'A vertical member that carries load along its length in compression and passes it down to the foundation. A long slender column buckles.',
        desc: 'A tall thin upright post with a flat cap on hatched ground, and an arrow pressing down on its top.',
        svg: S(VB, rct(94, 28, 12, 62) + rct(84, 22, 32, 6) + ln(70, 90, 130, 90) + hatchH(76, 136, 90) + downArrow(100, 2, 20)) }
    ];
    W.drill(body, {
      intro: 'Each picture uses the standard support symbols: a triangle for a pin, a triangle on rollers for a roller, and a hatched wall for a fixed support. Name the member, then try it the other way round.',
      mode: 'both', question: 'Which member is this?', reverseQuestion: 'Which picture is the',
      items: BEAMS,
      source: 'Names and definitions as in A3.2.3. Support symbols follow the usual structural-engineering drawing conventions.'
    });
  });

  // ------------------------------------------------------------------ force sorter (A3.2.4)
  W.register('force-sorter', 'Which force?', function (body, W) {
    W.sorter(body, {
      intro: 'Decide which force the highlighted part is <em>mainly</em> carrying.',
      shuffle: true,
      categories: [{ key: 'comp', label: 'Compression' }, { key: 'tens', label: 'Tension' }, { key: 'bend', label: 'Bending' }, { key: 'shear', label: 'Shear' }, { key: 'tors', label: 'Torsion' }],
      items: [
        { text: 'The legs of a stool while someone sits on it', cat: 'comp', why: 'The load pushes down along the legs and tries to shorten them.' },
        { text: 'A bicycle spoke holding the rim to the hub', cat: 'tens', why: 'The spoke is pulled taut along its length; a thin spoke could not carry compression.' },
        { text: 'A shelf sagging under a row of books', cat: 'bend', why: 'The load acts across the shelf: its top face is squashed and its underside stretched.' },
        { text: 'The pin of a hinge carrying a heavy door', cat: 'shear', why: 'The door pulls one way and the frame the other, across the section of the pin, so layers of metal try to slide.' },
        { text: 'A screwdriver blade turning a stiff screw', cat: 'tors', why: 'The blade is twisted about its own axis.' },
        { text: 'The chain of a playground swing', cat: 'tens', why: 'The seat pulls down and the frame pulls up, stretching the links.' },
        { text: 'A fishing rod with a fish pulling on the tip', cat: 'bend', why: 'The pull acts across the length of the rod, bending it into a curve.' },
        { text: 'Paper between the blades of a pair of scissors', cat: 'shear', why: 'The blades push opposite ways on neighbouring layers, which slide past one another until they separate.' },
        { text: 'The shaft that connects a ship’s engine to its propeller', cat: 'tors', why: 'It carries turning effort, so it is twisted about its axis.' },
        { text: 'A stone pillar holding up a temple roof', cat: 'comp', why: 'It carries load along its length, squeezing the stone together; stone is strong in compression.' }
      ],
      source: 'Examples chosen for this book; the five forces are those named in A3.2.4.'
    });
  });

  // ------------------------------------------------------------------ stress-strain explorer (A3.2.5)
  // Curves are SCHEMATIC: the horizontal position along each curve is drawn so that every feature can be seen
  // (for steel the elastic region is only about 0.1 % strain). The strain and stress values read out are the
  // typical handbook figures listed below, interpolated along each segment.
  // E in MPa (N/mm2). Segments: [u0, u1, strain0, strain1, stress0, stress1, shape, region]
  var MATS = {
    steel: {
      name: 'Mild steel', E: 200000, ductile: true,
      blurb: 'Typical: E about 200 GPa, yield strength about 250 MPa, ultimate tensile strength about 400 MPa, fracture at about 25 % strain.',
      segs: [[0, 0.15, 0, 0.00125, 0, 250, 'lin', 'elastic'], [0.15, 0.25, 0.00125, 0.02, 250, 250, 'lin', 'yield'],
             [0.25, 0.75, 0.02, 0.18, 250, 400, 'harden', 'plastic'], [0.75, 1, 0.18, 0.25, 400, 300, 'neck', 'neck']],
      marks: [['Yield', 0.15], ['UTS', 0.75], ['Fracture', 1]]
    },
    alu: {
      name: 'Aluminium alloy (6061-T6)', E: 69000, ductile: true,
      blurb: 'Typical: E about 69 GPa, yield strength about 275 MPa, ultimate tensile strength about 310 MPa, fracture at about 12 % strain. Aluminium has no sharp yield point, so yield strength is taken at 0.2 % permanent strain.',
      segs: [[0, 0.2, 0, 0.00399, 0, 275, 'lin', 'elastic'], [0.2, 0.8, 0.00399, 0.1, 275, 310, 'harden', 'plastic'], [0.8, 1, 0.1, 0.12, 310, 260, 'neck', 'neck']],
      marks: [['Yield', 0.2], ['UTS', 0.8], ['Fracture', 1]]
    },
    pla: {
      name: 'PLA plastic', E: 3500, ductile: false,
      blurb: 'Typical for moulded PLA: E about 3.5 GPa, yield and tensile strength about 55 to 60 MPa, fracture at about 3 to 4 % strain. 3D-printed parts are usually weaker than this because of the gaps between layers.',
      segs: [[0, 0.55, 0, 0.0157, 0, 55, 'lin', 'elastic'], [0.55, 0.85, 0.0157, 0.03, 55, 60, 'harden', 'plastic'], [0.85, 1, 0.03, 0.035, 60, 58, 'lin', 'neck']],
      marks: [['Yield', 0.55], ['UTS', 0.85], ['Fracture', 1]]
    },
    rubber: {
      name: 'Rubber', E: 10, ductile: false, nonlinear: true,
      blurb: 'Typical for a vulcanised rubber compound: initial stiffness about 0.01 GPa (10 MPa), tensile strength about 20 MPa, fracture at about 500 % strain. Rubber has no yield point and no straight line, and it returns to its shape even after a large stretch.',
      segs: [[0, 1, 0, 5, 0, 20, 'table', 'elastic']],
      table: [[0, 0], [0.25, 2.5], [0.5, 3.6], [1, 4.6], [1.5, 5.4], [2, 6.2], [2.5, 7.2], [3, 8.6], [3.5, 10.5], [4, 13.5], [4.5, 16.5], [5, 20]],
      marks: [['Fracture', 1]]
    },
    glass: {
      name: 'Glass (soda-lime)', E: 70000, ductile: false,
      blurb: 'Typical: E about 70 GPa, tensile strength about 50 MPa (it depends on surface scratches), fracture at about 0.07 % strain. Yield, ultimate strength and fracture are all the same point: there is no plastic region.',
      segs: [[0, 1, 0, 0.000714, 0, 50, 'lin', 'elastic']],
      marks: [['Fracture', 1]]
    }
  };
  var REGION_TEXT = {
    elastic: 'Elastic region: stress is proportional to strain, and the specimen springs back to its original length if the load is removed.',
    yield: 'Yield: the metal gives way. Strain grows with almost no increase in stress, and the change is now permanent.',
    plastic: 'Plastic region: the deformation is permanent, and a little more stress is needed for more strain (in a metal this is work-hardening).',
    neck: 'Necking: the specimen narrows at one place, so it carries less force. The stress drawn here is force over the original area, so the curve turns down, and it fractures soon after.'
  };
  function curveAt(m, u) {
    var segs = m.segs, s = segs[segs.length - 1];
    for (var i = 0; i < segs.length; i++) { if (u <= segs[i][1] + 1e-9) { s = segs[i]; break; } }
    var t = s[1] === s[0] ? 0 : Math.max(0, Math.min(1, (u - s[0]) / (s[1] - s[0])));
    var eps = s[2] + (s[3] - s[2]) * t, sig;
    if (s[6] === 'harden') sig = s[4] + (s[5] - s[4]) * (1 - (1 - t) * (1 - t));
    else if (s[6] === 'neck') sig = s[4] + (s[5] - s[4]) * t * t;
    else if (s[6] === 'table') {
      var T = m.table, k = 0; while (k < T.length - 2 && eps > T[k + 1][0]) k++;
      var f = (eps - T[k][0]) / (T[k + 1][0] - T[k][0]); sig = T[k][1] + (T[k + 1][1] - T[k][1]) * f;
    } else sig = s[4] + (s[5] - s[4]) * t;
    return { eps: eps, sig: sig, region: s[7] };
  }
  function niceStep(max) {
    var raw = max / 4, p = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / p;
    return (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p;
  }

  W.register('stress-strain', 'Stress–strain explorer', function (body, W) {
    W.sliderChart(body, {
      intro: 'Choose a material, then drag along its stress–strain curve and read off stress and strain. The curves are <strong>schematic</strong>: the shape is typical and the horizontal scale is stretched so that every feature shows (the elastic region of steel is only about 0.1 % strain). The values in the readout are typical handbook figures.',
      height: function (w) { return Math.round(Math.max(240, w * 0.5)); },
      ariaLabel: 'Schematic stress–strain curve with a moving marker',
      params: [
        { key: 'mat', type: 'choice', label: 'Material', value: 'steel', options: [['steel', 'Mild steel'], ['alu', 'Aluminium'], ['pla', 'PLA'], ['rubber', 'Rubber'], ['glass', 'Glass']] },
        { key: 'pos', label: 'Distance along the curve', unit: '%', min: 0, max: 100, step: 1, value: 10 }
      ],
      draw: function (root, v, o) {
        var m = MATS[v.mat], u = v.pos / 100;
        m.marks.forEach(function (mk) { if (Math.abs(u - mk[1]) <= 0.025) u = mk[1]; });
        var pts = [], peak = 0, i, c;
        for (i = 0; i <= 200; i++) { c = curveAt(m, i / 200); peak = Math.max(peak, c.sig); pts.push(c); }
        var ymax = peak * 1.18, step = niceStep(ymax), ticks = [];
        for (var t = 0; t <= ymax; t += step) ticks.push(t);
        var ch = W.chart(root, { width: o.w, height: o.h, x0: 0, x1: 1, y0: 0, y1: ymax, yTicks: ticks, padL: 50, padR: 16, padT: 20, padB: 30, yLabel: 'Stress (MPa)', xLabel: 'Strain (schematic scale)' });
        var d = pts.map(function (p, k) { return ch.sx(k / 200).toFixed(1) + ',' + ch.sy(p.sig).toFixed(1); }).join(' ');
        root.appendChild(svg('polyline', { points: d, class: 'w-line-accent', fill: 'none' }));
        // elastic region highlighted
        var el0 = m.segs[0][1], eld = [];
        for (i = 0; i <= 40; i++) { var uu = el0 * i / 40; eld.push(ch.sx(uu).toFixed(1) + ',' + ch.sy(curveAt(m, uu).sig).toFixed(1)); }
        if (!m.nonlinear) root.appendChild(svg('polyline', { points: eld.join(' '), class: 'w-line-warm', fill: 'none' }));
        // marks
        m.marks.forEach(function (mk) {
          var p = curveAt(m, mk[1]), x = ch.sx(mk[1]), y = ch.sy(p.sig);
          root.appendChild(svg('circle', { cx: x, cy: y, r: 4, class: 'w-fill' }));
          var right = x > o.w - 70;
          W.text(root, right ? x - 8 : x + 8, y + (mk[0] === 'Yield' ? 18 : (right ? -12 : -9)), mk[0], 'w-text-small', right ? 'end' : 'start');
        });
        // the moving point
        var cur = curveAt(m, u), cx = ch.sx(u), cy = ch.sy(cur.sig);
        root.appendChild(svg('line', { x1: 50, x2: cx, y1: cy, y2: cy, class: 'w-line-soft', 'stroke-dasharray': '4 4' }));
        root.appendChild(svg('line', { x1: cx, x2: cx, y1: cy, y2: o.h - 30, class: 'w-line-soft', 'stroke-dasharray': '4 4' }));
        root.appendChild(svg('circle', { cx: cx, cy: cy, r: 7, class: 'w-solid-warm' }));
        if (!m.nonlinear && m.segs[0][1] > 0.1) W.text(root, ch.sx(el0 / 2) + 10, ch.sy(curveAt(m, el0 / 2).sig) + 14, 'slope = E', 'w-text-small', 'start');
      },
      readout: function (v) {
        var m = MATS[v.mat], u = v.pos / 100, snapped = null;
        m.marks.forEach(function (mk) { if (Math.abs(u - mk[1]) <= 0.025) { u = mk[1]; snapped = mk[0]; } });
        var c = curveAt(m, u), epsPct = c.eps * 100;
        var h = '<p><strong>' + m.name + '.</strong> Strain ' + sig(c.eps, 3) + ' (' + sig(epsPct, 3) + ' %), stress ' + sig(c.sig, 3) + ' MPa.' +
          (snapped ? ' <strong>You are at the ' + (snapped === 'UTS' ? 'ultimate tensile strength' : snapped === 'Yield' ? 'yield point' : 'fracture point') + '.</strong>' : '') + '</p>';
        var reg = c.region;
        if (u >= 1) h += '<p>The specimen breaks here.' + (m.ductile ? ' It stretched a long way first, which gives warning.' : (v.mat === 'glass' ? ' There was no warning: no plastic region at all.' : v.mat === 'rubber' ? ' Rubber stretches enormously before it tears.' : ' It gave little warning.')) + '</p>';
        else if (v.mat === 'rubber') h += '<p>Rubber stays elastic all the way: it returns to its length when released, but stress is not proportional to strain, so there is no single Young’s modulus. The figure of about 10 MPa is its initial stiffness.</p>';
        else h += '<p>' + REGION_TEXT[reg] + '</p>';
        if (reg === 'elastic' && !m.nonlinear && c.eps > 0) h += '<p class="w-formula">Young’s modulus E = stress ÷ strain = ' + sig(c.sig, 3) + ' MPa ÷ ' + sig(c.eps, 3) + ' = ' + fmt(m.E) + ' MPa = ' + sig(m.E / 1000, 3) + ' GPa</p>';
        if (reg !== 'elastic' && !m.nonlinear && u < 1) {
          var perm = c.eps - c.sig / m.E;
          h += '<p>If you unloaded now, the specimen would spring back along the elastic slope and stay permanently stretched by about <strong>' + sig(perm * 100, 2) + ' %</strong> strain.</p>';
        }
        h += '<p class="w-result-note">' + m.blurb + '</p>';
        return h;
      },
      source: 'Schematic curves. Typical room-temperature values from published handbook ranges (mild steel, aluminium 6061-T6, soda-lime glass, moulded PLA, vulcanised rubber); real values vary with grade, temperature, loading rate and how the specimen was made.'
    });
  });

  // ------------------------------------------------------------------ "Will it stand?" (A3.2.8)
  // Beam deflection from standard beam theory: delta = F * L^3 / (k * E * I) for a point load F,
  // k = 48 simply supported (load at mid-span), 192 fixed at both ends (mid-span), 3 cantilever (load at free end).
  // Every section below has the same cross-sectional area, 600 mm2, so the same weight per metre.
  var AREA = 600;
  var rodD = Math.sqrt(4 * AREA / Math.PI);
  var SECTIONS = {
    flat:  { name: 'Flat bar, laid flat', I: 60 * Math.pow(10, 3) / 12, depth: 10,  dims: '60 × 10 mm' },
    edge:  { name: 'Same bar, on edge',   I: 10 * Math.pow(60, 3) / 12, depth: 60,  dims: '10 × 60 mm' },
    rod:   { name: 'Round rod',           I: Math.PI * Math.pow(rodD, 4) / 64, depth: rodD, dims: 'diameter ' + sig(rodD, 3) + ' mm' },
    tube:  { name: 'Square tube',         I: (Math.pow(40, 4) - 1000000) / 12, depth: 40, dims: '40 × 40 mm, wall 4.2 mm' },
    ibeam: { name: 'I-beam',              I: (40 * Math.pow(50, 3) - 35 * Math.pow(40, 3)) / 12, depth: 50, dims: '40 mm flanges 5 mm thick, 5 mm web, 50 mm deep' }
  };
  var SUPPORTS = {
    simple: { name: 'Simply supported', k: 48, Mdesc: 'load at mid-span' },
    fixed:  { name: 'Fixed at both ends', k: 192, Mdesc: 'load at mid-span' },
    cant:   { name: 'Cantilever', k: 3, Mdesc: 'load at the free end' }
  };
  var MATERIALS = { steel: { name: 'Steel', E: 200000 }, alu: { name: 'Aluminium', E: 69000 }, pine: { name: 'Pine (along the grain)', E: 9000 } };

  function shapeAt(kind, xi) {            // normalised deflection shape, 1 at the point of maximum deflection
    if (kind === 'simple') { var a = xi <= 0.5 ? xi : 1 - xi; return 3 * a - 4 * a * a * a; }
    if (kind === 'fixed') { var b = xi <= 0.5 ? xi : 1 - xi; return 4 * b * b * (3 - 4 * b); }
    return xi * xi * (3 - xi) / 2;
  }
  function sectionIcon(root, key, x, y) {      // drawn at 0.9 px per mm, bottom-left at x, y (y = baseline)
    var k = 0.9, g = svg('g', {});
    function r(px, py, w, h, cls) { g.appendChild(svg('rect', { x: x + px * k, y: y - (py + h) * k, width: w * k, height: h * k, class: cls || 'w-fill-accent' })); }
    if (key === 'flat') r(0, 0, 60, 10);
    else if (key === 'edge') r(25, 0, 10, 60);
    else if (key === 'rod') g.appendChild(svg('circle', { cx: x + 30 * k, cy: y - rodD / 2 * k, r: rodD / 2 * k, class: 'w-fill-accent' }));
    else if (key === 'tube') { r(10, 0, 40, 40); g.appendChild(svg('rect', { x: x + (30 - 15.8) * k, y: y - (20 + 15.8) * k, width: 31.6 * k, height: 31.6 * k, class: 'w-fill' })); }
    else { r(10, 0, 40, 5); r(10, 45, 40, 5); r(27.5, 5, 5, 40); }
    root.appendChild(g);
  }

  W.register('will-it-stand', 'Will it stand?', function (body, W) {
    W.sliderChart(body, {
      intro: 'A beam carries a load at its middle (or at the tip, for a cantilever). Every section below uses exactly the same amount of material (600 mm² of cross-section, so the same weight). Change only the <em>shape</em>, the supports, the material or the span, and watch the sag. The sag in the picture is exaggerated; the numbers are not.',
      height: 250,
      ariaLabel: 'A loaded beam drawn bent, with its cross-section shown at the right',
      controlsFirst: false,
      params: [
        { key: 'sec', type: 'choice', label: 'Cross-section', value: 'flat', options: [['flat', 'Flat'], ['edge', 'On edge'], ['rod', 'Round'], ['tube', 'Tube'], ['ibeam', 'I-beam']] },
        { key: 'sup', type: 'choice', label: 'Supports', value: 'simple', options: [['simple', 'Simply supported'], ['fixed', 'Fixed ends'], ['cant', 'Cantilever']] },
        { key: 'mat', type: 'choice', label: 'Material', value: 'steel', options: [['steel', 'Steel'], ['alu', 'Aluminium'], ['pine', 'Pine']] },
        { key: 'L', label: 'Span', unit: 'mm', min: 500, max: 2000, step: 100, value: 1000 },
        { key: 'F', label: 'Load', unit: 'N', min: 20, max: 400, step: 20, value: 100 }
      ],
      draw: function (root, v, o) {
        var sec = SECTIONS[v.sec], sup = SUPPORTS[v.sup], mat = MATERIALS[v.mat];
        var delta = v.F * Math.pow(v.L, 3) / (sup.k * mat.E * sec.I);
        var drawn = 70 * delta / (delta + 4);
        var x0 = 36, x1 = o.w - 36, y0 = 80, n = 60, pts = [];
        for (var i = 0; i <= n; i++) { var xi = i / n; pts.push([x0 + (x1 - x0) * xi, y0 + drawn * shapeAt(v.sup, xi)]); }
        // ground and supports (undeflected ends)
        function hatch(xa, xb, y) { for (var x = xa; x < xb; x += 8) root.appendChild(svg('line', { x1: x, y1: y, x2: x - 7, y2: y + 7, class: 'w-line-soft' })); }
        function wallAt(x, side) { root.appendChild(svg('line', { x1: x, y1: y0 - 28, x2: x, y2: y0 + 34, class: 'w-line', 'stroke-width': 4 })); for (var y = y0 - 26; y < y0 + 34; y += 8) root.appendChild(svg('line', { x1: x, y1: y, x2: x + side * 7, y2: y + 7, class: 'w-line-soft' })); }
        function pinAt(x) { root.appendChild(svg('polygon', { points: x + ',' + (y0 + 4) + ' ' + (x - 11) + ',' + (y0 + 19) + ' ' + (x + 11) + ',' + (y0 + 19), class: 'w-fill' })); root.appendChild(svg('line', { x1: x - 18, y1: y0 + 19, x2: x + 18, y2: y0 + 19, class: 'w-line' })); hatch(x - 10, x + 26, y0 + 19); }
        function rollerAt(x) { root.appendChild(svg('polygon', { points: x + ',' + (y0 + 4) + ' ' + (x - 11) + ',' + (y0 + 18) + ' ' + (x + 11) + ',' + (y0 + 18), class: 'w-fill' })); root.appendChild(svg('circle', { cx: x - 5, cy: y0 + 22, r: 3.5, class: 'w-fill' })); root.appendChild(svg('circle', { cx: x + 5, cy: y0 + 22, r: 3.5, class: 'w-fill' })); root.appendChild(svg('line', { x1: x - 18, y1: y0 + 26, x2: x + 18, y2: y0 + 26, class: 'w-line' })); hatch(x - 10, x + 26, y0 + 26); }
        if (v.sup === 'simple') { pinAt(x0); rollerAt(x1); }
        else if (v.sup === 'fixed') { wallAt(x0, -1); wallAt(x1, 1); }
        else wallAt(x0, -1);
        // undeflected reference line
        root.appendChild(svg('line', { x1: x0, y1: y0, x2: x1, y2: y0, class: 'w-line-soft', 'stroke-dasharray': '5 5' }));
        root.appendChild(svg('polyline', { points: pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '), class: 'w-line-accent', fill: 'none', style: 'stroke-width:7px;stroke-linecap:round;stroke-linejoin:round' }));
        // load arrow at the point of greatest deflection
        var lx = v.sup === 'cant' ? x1 : (x0 + x1) / 2, ly = v.sup === 'cant' ? y0 + drawn : y0 + drawn;
        W.arrow(root, lx, ly - 52, lx, ly - 8, 'w-arrow', 9);
        W.text(root, lx + (v.sup === 'cant' ? -12 : 12), ly - 34, v.F + ' N', 'w-text', v.sup === 'cant' ? 'end' : 'start');
        W.text(root, x0, 16, 'Span ' + fmt(v.L) + ' mm', 'w-text-small', 'start');
        // section icon, bottom right, with 'same area' note
        var ix = o.w - 120, iy = o.h - 10;
        W.text(root, ix + 30, iy - 62, 'Cross-section', 'w-text-small', 'middle');
        sectionIcon(root, v.sec, ix + 16, iy);
        W.text(root, 16, o.h - 38, sec.name, 'w-text', 'start');
        W.text(root, 16, o.h - 20, sec.dims, 'w-text-small', 'start');
        W.text(root, 16, o.h - 4, 'Area 600 mm² in every case', 'w-text-small', 'start');
      },
      readout: function (v) {
        var sec = SECTIONS[v.sec], sup = SUPPORTS[v.sup], mat = MATERIALS[v.mat];
        var delta = v.F * Math.pow(v.L, 3) / (sup.k * mat.E * sec.I);
        var limit = v.L / 250, ok = delta <= limit;
        var stiffer = sec.I / SECTIONS.flat.I;
        var h = '<p class="w-formula">sag = F × L³ ÷ (k × E × I) = ' + v.F + ' × ' + fmt(v.L) + '³ ÷ (' + sup.k + ' × ' + fmt(mat.E) + ' × ' + fmt(Math.round(sec.I)) + ') = ' + sig(delta, 3) + ' mm</p>';
        h += '<p>Second moment of area I = ' + fmt(Math.round(sec.I)) + ' mm⁴. ' + (v.sec === 'flat' ? 'This flat bar is the reference shape.' : 'That is <strong>' + sig(stiffer, 3) + ' times</strong> the flat bar’s, from the same material and weight, so it is ' + sig(stiffer, 3) + ' times as stiff.') + ' The supports matter too: k = ' + sup.k + ' here (' + sup.Mdesc + ').</p>';
        h += '<p class="w-result' + (ok ? ' is-right' : ' is-wrong') + '"><strong>' + (ok ? 'Stands up well' : 'Too bendy') + '</strong> <span class="w-result-note">The sag is ' + sig(delta / v.L * 100, 2) + ' % of the span. As an illustrative limit, span ÷ 250 = ' + sig(limit, 3) + ' mm.</span></p>';
        if (delta > v.L / 10) h += '<p class="w-result-note">The sag is more than a tenth of the span, so the small-sag formula no longer holds: read this as far too bendy, not as an exact figure.</p>';
        h += '<p class="w-result-note">This tool checks stiffness only, not strength. It assumes a small elastic sag and ignores the beam’s own weight.</p>';
        return h;
      },
      source: 'Formula: standard beam theory for a single point load, sag = F·L³ ÷ (k·E·I), with k = 48 (simply supported, load at mid-span), 192 (fixed at both ends, mid-span load) and 3 (cantilever, load at the tip). E values are typical figures (steel 200 GPa, aluminium 69 GPa, pine along the grain about 9 GPa). The span ÷ 250 limit is an illustrative figure, not a code requirement.'
    });
  });

  // ------------------------------------------------------------------ safety factor (A3.2.9)
  W.register('safety-factor', 'Safety factor', function (body, W) {
    W.calculator(body, {
      intro: 'Safety factor = the load at which the structure fails ÷ the load it is allowed to carry. Type your own loads, or try a preset. All the loads here are example values chosen for this book.',
      inputs: [
        { key: 'fail', type: 'number', label: 'Failure load', unit: 'kN', value: 7.2, min: 0, step: 0.1 },
        { key: 'allow', type: 'number', label: 'Allowable (working) load', unit: 'kN', value: 1.2, min: 0, step: 0.1 }
      ],
      presets: [
        { label: 'Swing chain', values: { fail: 7.2, allow: 1.2 } },
        { label: 'TV bracket', values: { fail: 2, allow: 0.5 } },
        { label: 'Shelf bracket, SF 3', values: { fail: 1.8, allow: 0.6 } },
        { label: 'Aircraft structure', values: { fail: 15, allow: 10 } },
        { label: 'No margin', values: { fail: 5, allow: 5 } },
        { label: 'Under-designed', values: { fail: 4, allow: 5 } }
      ],
      formula: function (v) { return 'safety factor = failure load ÷ allowable load = ' + sig(v.fail, 3) + ' ÷ ' + sig(v.allow, 3); },
      compute: function (v) {
        if (!(v.allow > 0) || !(v.fail >= 0)) return [{ label: '', value: 'Enter a failure load and an allowable load above zero.' }];
        var sf = v.fail / v.allow, note, cls = '';
        if (sf < 0.995) { note = 'The structure would fail below its own working load. It is unsafe.'; cls = 'is-wrong'; }
        else if (sf < 1.005) { note = 'SF = 1: it fails at exactly the load it is designed for, so any extra load, flaw or wear breaks it.'; cls = 'is-wrong'; }
        else if (sf < 2) { note = 'A small margin. Buildings and furniture are often designed in this range, and aircraft sit near its lower end, where loads, materials and inspection are tightly controlled. Typical values vary by source and standard.'; }
        else { note = 'A margin of safety. The structure can be overloaded by a factor of ' + sig(sf, 3) + ' before it fails.'; cls = 'is-right'; }
        return [{ label: 'Safety factor =', value: sig(sf, 3), note: note, cls: cls },
                (v.fail >= v.allow ? { label: 'Extra load it can take beyond the allowable load:', value: sig(v.fail - v.allow, 3), unit: 'kN' } : { label: 'Shortfall below the allowable load:', value: sig(v.allow - v.fail, 3), unit: 'kN' })];
      },
      source: 'Definition from the guide (A3.2.9). The aircraft preset uses the 1.5 factor on limit load that transport aircraft are certified to; the other loads are examples.'
    });
  });
})();


/* ---- A3.3.js ---- */
/* A3.3 Mechanical systems: motion and family sorters, lever lab and lever drills, gear-type drill,
   gear-train tools (pair, idler, compound), cam drill and cam follower, linkage drill and lab. */
(function () {
  'use strict';
  var W = window.DTW;
  var sig = W.sig, fmt = W.fmt, svg = W.svg;
  var RAD = Math.PI / 180;

  // ------------------------------------------------------------------ SVG string helpers
  function S(vb, inner) { return '<svg viewBox="' + vb + '" role="img" aria-label="Diagram of a mechanism">' + inner + '</svg>'; }
  function r1(n) { return Math.round(n * 10) / 10; }
  function ln(x1, y1, x2, y2, cls, extra) { return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" class="' + (cls || 'w-line') + '"' + (extra || '') + '/>'; }
  function poly(pts, cls) { return '<polygon points="' + (typeof pts === 'string' ? pts : pts.map(function (p) { return r1(p[0]) + ',' + r1(p[1]); }).join(' ')) + '" class="' + (cls || 'w-fill') + '"/>'; }
  function circ(x, y, r, cls) { return '<circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(r) + '" class="' + (cls || 'w-fill') + '"/>'; }
  function rct(x, y, w, h, cls) { return '<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" class="' + (cls || 'w-fill') + '"/>'; }
  function txt(x, y, s, cls, anchor) { return '<text x="' + r1(x) + '" y="' + r1(y) + '" class="' + (cls || 'w-text-small') + '" text-anchor="' + (anchor || 'middle') + '">' + s + '</text>'; }
  function arrowS(x1, y1, x2, y2, cls) {                 // straight arrow, string
    var a = Math.atan2(y2 - y1, x2 - x1), h = 9, bx = x2 - h * Math.cos(a), by = y2 - h * Math.sin(a);
    return ln(x1, y1, bx, by, cls || 'w-arrow-2') + poly([[x2, y2], [bx - h * 0.55 * Math.sin(a), by + h * 0.55 * Math.cos(a)], [bx + h * 0.55 * Math.sin(a), by - h * 0.55 * Math.cos(a)]], (cls || 'w-arrow-2') + ' w-arrow-head');
  }
  function arcArrow(cx, cy, r, a0, a1, cls) {            // arc from a0 to a1 degrees (SVG angles: clockwise positive)
    var x0 = cx + r * Math.cos(a0 * RAD), y0 = cy + r * Math.sin(a0 * RAD), x1 = cx + r * Math.cos(a1 * RAD), y1 = cy + r * Math.sin(a1 * RAD);
    var cw = a1 > a0, tang = (a1 + (cw ? 90 : -90)) * RAD, h = 8;
    var bx = x1 - h * Math.cos(tang), by = y1 - h * Math.sin(tang);
    return '<path d="M' + r1(x0) + ',' + r1(y0) + ' A' + r1(r) + ',' + r1(r) + ' 0 ' + (Math.abs(a1 - a0) > 180 ? 1 : 0) + ' ' + (cw ? 1 : 0) + ' ' + r1(x1) + ',' + r1(y1) + '" class="' + (cls || 'w-arrow-2') + '"/>' +
      poly([[x1, y1], [bx - h * 0.55 * Math.sin(tang), by + h * 0.55 * Math.cos(tang)], [bx + h * 0.55 * Math.sin(tang), by - h * 0.55 * Math.cos(tang)]], (cls || 'w-arrow-2') + ' w-arrow-head');
  }
  function hatchH(x1, x2, y) { var o = ''; for (var x = x1; x < x2; x += 8) o += ln(x, y, x - 7, y + 7, 'w-line-soft'); return o; }
  function hatchV(x, y1, y2, side) { var o = ''; for (var y = y1; y < y2; y += 8) o += ln(x, y, x + side * 7, y + 7, 'w-line-soft'); return o; }
  function pivotS(x, y) { return circ(x, y, 5, 'w-solid'); }          // fixed pivot (solid)
  function jointS(x, y) { return circ(x, y, 5, 'w-fill'); }           // moving pivot (open)
  function sorterFrom(body, spec) { W.sorter(body, spec); }

  // ------------------------------------------------------------------ gear tooth geometry
  // module m = pitch diameter / teeth, so two gears mesh when they share m. Tooth angles in radians.
  function gearPts(cx, cy, T, m, rot, onlyTooth) {
    var rp = T * m / 2, ra = rp + m * 0.9, rr = rp - m * 1.1, pa = 2 * Math.PI / T, pts = [], k0 = 0, k1 = T - 1;
    if (typeof onlyTooth === 'number') { k0 = k1 = onlyTooth; }
    for (var k = k0; k <= k1; k++) {
      var c = rot + k * pa;
      [[-0.3, rr], [-0.15, ra], [0.15, ra], [0.3, rr]].forEach(function (q) {
        var a = c + q[0] * pa; pts.push(r1(cx + q[1] * Math.cos(a)) + ',' + r1(cy + q[1] * Math.sin(a)));
      });
    }
    return pts.join(' ');
  }
  function gearS(cx, cy, T, m, rot, cls) { return poly(gearPts(cx, cy, T, m, rot), cls || 'w-fill') + circ(cx, cy, Math.max(2.5, m * 1.2), 'w-solid-muted'); }

  // ------------------------------------------------------------------ sorters
  W.register('motion-sorter', 'Which type of motion?', function (body) {
    sorterFrom(body, {
      intro: 'Name the type of motion of the part described. Look at the path it follows: a straight line or an arc, one way or back and forth.',
      shuffle: true,
      categories: [{ key: 'lin', label: 'Linear' }, { key: 'rot', label: 'Rotary' }, { key: 'rec', label: 'Reciprocating' }, { key: 'osc', label: 'Oscillating' }],
      items: [
        { text: 'A drawer sliding out of a desk', cat: 'lin', why: 'A straight line in one direction.' },
        { text: 'A car wheel turning on its axle', cat: 'rot', why: 'A circle about a fixed axis.' },
        { text: 'The needle of a sewing machine moving up and down', cat: 'rec', why: 'It goes backwards and forwards along a straight line.' },
        { text: 'A playground swing', cat: 'osc', why: 'It swings back and forth along an arc about a pivot.' },
        { text: 'The blade of a jigsaw', cat: 'rec', why: 'The blade moves up and down along a straight line, repeatedly.' },
        { text: 'A windscreen wiper blade sweeping across the glass and back', cat: 'osc', why: 'The arm swings about a pivot, so its path is an arc.' },
        { text: 'A lift car rising once from the ground floor to the fifth', cat: 'lin', why: 'One straight-line movement in one direction.' },
        { text: 'The plunger of a bicycle pump', cat: 'rec', why: 'A straight-line back-and-forth stroke.' },
        { text: 'The pendulum of a grandfather clock', cat: 'osc', why: 'It swings about a pivot, so the path is an arc.' },
        { text: 'The blades of a desk fan', cat: 'rot', why: 'Continuous movement in a circle.' }
      ],
      source: 'Definitions from A3.3.1. Examples chosen for this book.'
    });
  });

  W.register('family-sorter', 'Which mechanism family?', function (body) {
    sorterFrom(body, {
      intro: 'Look at what carries the motion in each product and choose the family: toothed wheels, a belt, a shaped rotating profile, a bar on a pivot, or bars joined by pins.',
      shuffle: true,
      categories: [{ key: 'gear', label: 'Gear' }, { key: 'belt', label: 'Belt' }, { key: 'cam', label: 'Cam' }, { key: 'lever', label: 'Lever' }, { key: 'link', label: 'Linkage' }],
      items: [
        { text: 'A wind-up clock in which toothed wheels of different sizes pass the motion along', cat: 'gear', why: 'Toothed wheels meshing: a gear train.' },
        { text: 'A pillar drill whose spindle is turned by a V-belt from the motor', cat: 'belt', why: 'A flexible loop running over pulleys.' },
        { text: 'A car engine valve pushed open by a lobe on a rotating shaft', cat: 'cam', why: 'A shaped rotating profile pushing a follower.' },
        { text: 'A claw hammer pulling out a nail', cat: 'lever', why: 'A rigid bar turning about a fulcrum.' },
        { text: 'A desk lamp arm made of bars joined by pins and a spring', cat: 'link', why: 'Rigid links joined by pivots: a parallel linkage.' },
        { text: 'A hand drill whose handle turns the chuck through meshing toothed wheels', cat: 'gear', why: 'Bevel gears carry the motion round the corner.' },
        { text: 'A toy bird that pecks as a shaped disc turns under its tail', cat: 'cam', why: 'The disc is a cam and the bird’s lever is the follower.' },
        { text: 'A nutcracker', cat: 'lever', why: 'Two bars hinged at one end: a second-class lever.' },
        { text: 'A treadle sewing machine driven by a round leather band', cat: 'belt', why: 'A belt carries the motion from the wheel to the head.' },
        { text: 'A pair of windscreen wiper arms joined by rods to a motor crank', cat: 'link', why: 'Bars and pins turn one rotation into two swinging arms.' }
      ],
      source: 'Families as named in A3.3.4. Examples chosen for this book.'
    });
  });

  // ------------------------------------------------------------------ lever classes: drill, sorter, lab
  function leverPic(cls) {
    // bar from x=20..180 at y=60; fulcrum, load and effort positions depend on class
    var pos = { first: { f: 100, l: 40, e: 160, eDown: true }, second: { f: 30, l: 90, e: 170, eDown: false }, third: { f: 30, l: 170, e: 90, eDown: false } }[cls];
    var o = rct(20, 56, 160, 8) + poly([[pos.f, 64], [pos.f - 12, 84], [pos.f + 12, 84]]) + ln(pos.f - 22, 84, pos.f + 22, 84) + hatchH(pos.f - 20, pos.f + 24, 84);
    o += arrowS(pos.l, 14, pos.l, 52, 'w-arrow') + txt(pos.l + 14, 24, 'L', 'w-text');
    if (pos.eDown) o += arrowS(pos.e, 14, pos.e, 52, 'w-arrow-2') + txt(pos.e + 14, 24, 'E', 'w-text');
    else o += arrowS(pos.e, 108, pos.e, 68, 'w-arrow-2') + txt(pos.e + 14, 104, 'E', 'w-text');
    o += txt(pos.f, 102, 'F', 'w-text');
    return S('0 0 200 120', o);
  }
  W.register('lever-drill', 'Which class of lever?', function (body) {
    W.drill(body, {
      intro: 'F is the fulcrum, L the load and E the effort. The class depends only on which of the three sits in the middle. Name the class, then try the reverse.',
      mode: 'both', question: 'Which class of lever is this?', reverseQuestion: 'Which diagram is a',
      items: [
        { name: 'First-class lever', svg: leverPic('first'), desc: 'A bar on a triangular support in the middle, with a downward arrow at each end: L left, E right.', hint: 'The fulcrum is in the middle, between the effort and the load. Seesaw, crowbar, scissors.' },
        { name: 'Second-class lever', svg: leverPic('second'), desc: 'A bar on a triangle at left, a downward arrow L partway along, an upward arrow E at right.', hint: 'The load is in the middle, between the fulcrum and the effort, so the effort arm is longer and MA is always above 1. Wheelbarrow, nutcracker.' },
        { name: 'Third-class lever', svg: leverPic('third'), desc: 'A bar on a triangle at left, an upward arrow E partway along, a downward arrow L at right.', hint: 'The effort is in the middle, between the fulcrum and the load, so MA is below 1 and the load moves further and faster. Tweezers, fishing rod.' }
      ],
      source: 'Classes as defined in A3.3.9.'
    });
  });

  W.register('lever-sorter', 'Classify the lever', function (body) {
    sorterFrom(body, {
      intro: 'Decide which of fulcrum, load and effort is in the middle.',
      shuffle: true,
      categories: [{ key: 'first', label: 'First class' }, { key: 'second', label: 'Second class' }, { key: 'third', label: 'Third class' }],
      items: [
        { text: 'Scissors, cutting paper', cat: 'first', why: 'The pivot screw (fulcrum) is between the fingers (effort) and the paper (load).' },
        { text: 'A wheelbarrow', cat: 'second', why: 'The wheel axle is the fulcrum at one end, the load is in the tray, and the hands (effort) are at the far end.' },
        { text: 'Tweezers', cat: 'third', why: 'The fulcrum is the joined end and the fingers (effort) squeeze in the middle, with the load at the tips.' },
        { text: 'A claw hammer pulling a nail', cat: 'first', why: 'The head rests on the wood (fulcrum) between the hand (effort) and the nail (load).' },
        { text: 'A nutcracker', cat: 'second', why: 'The hinge is the fulcrum, the nut is in the middle and the hands are at the far ends.' },
        { text: 'A fishing rod lifting a fish', cat: 'third', why: 'The hand on the butt (fulcrum) and the other hand (effort) lift the line, which is at the far tip (load).' },
        { text: 'A bottle opener levering off a cap', cat: 'second', why: 'The tip rests on the cap rim (fulcrum), the cap lifts in the middle (load) and the hand is at the far end.' },
        { text: 'A seesaw with two children', cat: 'first', why: 'The central pivot is between the two weights.' },
        { text: 'Kitchen tongs', cat: 'third', why: 'The hinge is the fulcrum, the hand squeezes in the middle, and the food is at the tips.' }
      ],
      source: 'Classes as defined in A3.3.9.'
    });
  });

  W.register('lever-lab', 'Lever lab', function (body) {
    W.sliderChart(body, {
      intro: 'A 100 cm bar balances level. Move the fulcrum, the load and the effort along it and read the effort needed. The class is decided by which of the three is in the middle. The load is an example value.',
      height: 190,
      ariaLabel: 'A lever with fulcrum, load and effort marked',
      params: [
        { key: 'f', label: 'Fulcrum position', unit: 'cm', min: 0, max: 100, step: 5, value: 50 },
        { key: 'l', label: 'Load position', unit: 'cm', min: 0, max: 100, step: 5, value: 20 },
        { key: 'e', label: 'Effort position', unit: 'cm', min: 0, max: 100, step: 5, value: 90 },
        { key: 'L', label: 'Load', unit: 'N', min: 10, max: 200, step: 10, value: 100 }
      ],
      presets: [
        { label: 'Seesaw', values: { f: 50, l: 20, e: 80, L: 100 } },
        { label: 'Crowbar', values: { f: 20, l: 5, e: 95, L: 100 } },
        { label: 'Wheelbarrow', values: { f: 5, l: 35, e: 95, L: 100 } },
        { label: 'Tongs', values: { f: 5, l: 95, e: 40, L: 100 } }
      ],
      draw: function (root, v, o) {
        var x0 = 36, x1 = o.w - 36, X = function (p) { return x0 + (x1 - x0) * p / 100; }, y = 100;
        var s = rct(x0, y - 5, x1 - x0, 10) + poly([[X(v.f), y + 5], [X(v.f) - 13, y + 27], [X(v.f) + 13, y + 27]]) + ln(X(v.f) - 24, y + 27, X(v.f) + 24, y + 27) + hatchH(X(v.f) - 22, X(v.f) + 26, y + 27);
        var info = leverInfo(v);
        s += arrowS(X(v.l), y - 70, X(v.l), y - 10, 'w-arrow') + txt(X(v.l), y - 76, 'L', 'w-text');
        if (info.ok) {
          if (info.effortDown) s += arrowS(X(v.e), y - 70, X(v.e), y - 10, 'w-arrow-2') + txt(X(v.e), y - 76, 'E', 'w-text');
          else s += arrowS(X(v.e), y + 62, X(v.e), y + 10, 'w-arrow-2') + txt(X(v.e), y + 76, 'E', 'w-text');
        }
        s += txt(X(v.f), y + 44, 'F', 'w-text');
        root.innerHTML = s;
      },
      readout: function (v) {
        var i = leverInfo(v);
        if (!i.ok) return '<p>Move the load and the effort away from the fulcrum, and apart from each other, so that each has an arm.</p>';
        var h = '<p class="w-formula">Moments balance: effort × effort arm = load × load arm, so effort = ' + v.L + ' × ' + sig(i.la, 3) + ' ÷ ' + sig(i.ea, 3) + ' = ' + sig(i.E, 3) + ' N</p>';
        h += '<p><strong>' + i.cls + ' lever.</strong> Mechanical advantage = load ÷ effort = ' + v.L + ' ÷ ' + sig(i.E, 3) + ' = <strong>' + sig(i.MA, 3) + '</strong>. ';
        h += i.MA > 1.001 ? 'The effort is smaller than the load, so the effort moves ' + sig(i.MA, 3) + ' times as far as the load.' : i.MA < 0.999 ? 'The effort is larger than the load, but the load moves ' + sig(1 / i.MA, 3) + ' times as far as the effort: force traded for movement and speed.' : 'The effort equals the load: the lever only changes the direction.';
        h += '</p>';
        return h;
      },
      source: 'Principle of moments, as in A3.3.9 (the calculation itself is B3.3 content). The 100 cm bar and the loads are example values; the bar’s own weight is ignored.'
    });
    function leverInfo(v) {
      var la = Math.abs(v.l - v.f), ea = Math.abs(v.e - v.f);
      if (la < 1 || ea < 1 || v.l === v.e) return { ok: false };
      var cls, effortDown;
      if ((v.l < v.f) !== (v.e < v.f)) { cls = 'First-class'; effortDown = true; }
      else if (la < ea) { cls = 'Second-class'; effortDown = false; }
      else { cls = 'Third-class'; effortDown = false; }
      var E = v.L * la / ea;
      return { ok: true, la: la, ea: ea, E: E, MA: v.L / E, cls: cls, effortDown: effortDown };
    }
  });

  // ------------------------------------------------------------------ gear types drill
  function gearsPic(kind) {
    var o = '';
    if (kind === 'spur') o = gearS(66, 55, 14, 4, 0.1) + gearS(66 + 28 + 44 - 0.5, 55, 22, 4, Math.PI / 22 + 0.1 * -14 / 22 + Math.PI);
    else if (kind === 'bevel') {
      o = poly([[96, 48], [96, 80], [70, 106], [70, 22]], 'w-fill') + poly([[96, 48], [128, 48], [154, 22], [70, 22]], 'w-fill-accent') + ln(22, 64, 70, 64) + ln(112, 22, 112, 4);
      var zz = [];
      for (var i = 0; i <= 6; i++) { var s0 = i / 6, s1 = (i + 0.5) / 6; zz.push([70 + 26 * s0, 22 + 26 * s0]); if (i < 6) zz.push([70 + 26 * s1 - 5, 22 + 26 * s1 + 5]); }
      o += '<polyline points="' + zz.map(function (p) { return r1(p[0]) + ',' + r1(p[1]); }).join(' ') + '" class="w-line" fill="none"/>';
    } else if (kind === 'rack') {
      o = rct(20, 82, 160, 14) ; for (var k = 0; k < 16; k++) o += rct(24 + k * 10, 76, 5, 6);
      o += poly(gearPts(100, 44, 14, 5, 0.2), 'w-fill') + circ(100, 44, 5, 'w-solid-muted');
    } else if (kind === 'worm') {
      o = poly(gearPts(100, 40, 18, 3.4, 0.15), 'w-fill') + circ(100, 40, 5, 'w-solid-muted');
      o += rct(56, 74, 88, 18, 'w-fill-accent'); for (var j = 0; j < 8; j++) o += ln(62 + j * 11, 74, 70 + j * 11, 92, 'w-line');
      o += ln(24, 83, 56, 83) + ln(144, 83, 176, 83);
    } else if (kind === 'ratchet') {
      var pts = [], T = 12, R = 46, rr = 34;
      for (var q = 0; q < T; q++) { var an = q * 2 * Math.PI / T; pts.push([100 + R * Math.cos(an), 62 + R * Math.sin(an)]); pts.push([100 + rr * Math.cos(an + 0.42), 62 + rr * Math.sin(an + 0.42)]); pts.push([100 + R * Math.cos(an + 2 * Math.PI / T), 62 + R * Math.sin(an + 2 * Math.PI / T)]); }
      o = poly(pts, 'w-fill') + circ(100, 62, 5, 'w-solid-muted') + '<line x1="156" y1="14" x2="134" y2="34" class="w-line-accent" style="stroke-width:6px;stroke-linecap:round"/>' + circ(156, 14, 4, 'w-solid');
    } else if (kind === 'idler') {
      o = gearS(36, 60, 14, 4, 0.2) + gearS(100, 60, 18, 4, 3.1606) + gearS(164, 60, 14, 4, 3.3416);   // centres 64 apart (pitch radii 28 + 36), phases from gearAngles
    } else { // compound
      o = gearS(40, 60, 12, 4, 0.1) + poly(gearPts(40 + 24 + 40, 60, 20, 4, 0.3), 'w-fill') + poly(gearPts(104, 60, 10, 4, 0.1), 'w-fill-accent') + circ(104, 60, 5, 'w-solid-muted') + gearS(104 + 20 + 28, 60, 14, 4, 0.5);
    }
    return S('0 0 200 120', o);
  }
  W.register('gear-drill', 'Name the gear system', function (body) {
    W.drill(body, {
      intro: 'Seven gear systems, drawn simply. Look at the arrangement: parallel shafts, shafts at an angle, a straight bar, a screw, a one-way catch, a middle gear, or two gears on one shaft.',
      mode: 'both', question: 'Which gear system is this?', reverseQuestion: 'Which picture is',
      items: [
        { name: 'Spur gears', svg: gearsPic('spur'), desc: 'Two toothed wheels side by side meshing, the left one smaller than the right, each with a small dark hub.', hint: 'Straight teeth on parallel shafts. The two gears turn in opposite directions.' },
        { name: 'Bevel gears', svg: gearsPic('bevel'), desc: 'Two cone-shaped wheels meeting at a right angle, one with a shaft pointing left, the other pointing up.', hint: 'Teeth cut on cones, so the shafts meet at an angle (usually 90°) and the motion turns a corner.' },
        { name: 'Rack and pinion', svg: gearsPic('rack'), desc: 'A long flat bar with small square teeth along its top, and a round toothed wheel meshing above it.', hint: 'A round pinion meshing with a straight toothed rack: rotary motion becomes linear, or the reverse.' },
        { name: 'Worm and wheel', svg: gearsPic('worm'), desc: 'A round toothed disc above a long horizontal screw-thread cylinder with a shaft out of each end.', hint: 'A screw-like worm drives a toothed wheel at 90°: a large reduction in one stage, and it usually cannot be driven backwards.' },
        { name: 'Ratchet and pawl', svg: gearsPic('ratchet'), desc: 'A round wheel with twelve sloping saw-shaped teeth, and a short thick bar pivoted at top right, resting against them.', hint: 'A sloping-toothed wheel and a hinged catch: it turns one way only and holds against reversal.' },
        { name: 'Idler gear', svg: gearsPic('idler'), desc: 'Three toothed wheels meshing in a row: small on the left, larger in the middle, small on the right.', hint: 'A gear between driver and driven. It makes both turn the same way and leaves the ratio unchanged.' },
        { name: 'Compound gear', svg: gearsPic('compound'), desc: 'A small wheel meshes with a large one; a smaller shaded wheel on the same centre meshes with a third.', hint: 'Two gears of different size on one shaft, so the ratios of the two meshes multiply.' }
      ],
      source: 'The seven gear systems named in A3.3.6. Pictures are simplified; tooth numbers are not to be counted.'
    });
  });

  // ------------------------------------------------------------------ gear-train tools
  function frac(x) { return x - Math.floor(x); }
  function makeGearTool(mode) {
    return function (body) {
      var params, labels;
      if (mode === 'pair') { params = [['T1', 'Driver gear A, teeth', 12], ['T2', 'Driven gear B, teeth', 30]]; }
      else if (mode === 'idler') { params = [['T1', 'Driver gear A, teeth', 16], ['T2', 'Idler gear B, teeth', 24], ['T3', 'Driven gear C, teeth', 32]]; }
      else { params = [['T1', 'Gear A (driver), teeth', 12], ['T2', 'Gear B, teeth', 36], ['T3', 'Gear C (on B’s shaft), teeth', 12], ['T4', 'Gear D (driven), teeth', 36]]; }
      var intro = {
        pair: 'Two gears mesh. Change the number of teeth on each and watch how fast each turns and in which direction. The marked tooth on each gear makes the turns easy to count. The animation is slowed down.',
        idler: 'A third gear sits between the driver and the driven gear. Change the idler’s teeth and see what happens to the direction and to the speed of gear C. The animation is slowed down.',
        compound: 'Gears B and C are fixed to the same shaft, so they turn together. Gear A drives B, and C drives D. Change the teeth and see how the two ratios multiply. The animation is slowed down.'
      }[mode];
      var inst = W.sliderChart(body, {
        intro: intro + ' Input speed is an example value.',
        height: function (w) { return mode === 'pair' ? 240 : 270; },
        ariaLabel: 'Meshing gears turning, with direction arrows',
        params: params.map(function (p) { return { key: p[0], label: p[1], min: 8, max: 48, step: 1, value: p[2] }; }).concat([{ key: 'rpm', label: 'Input speed', unit: 'rev/min', min: 10, max: 300, step: 10, value: 60 }]),
        draw: function (root, v, o) {
          var g = gearLayout(mode, v), w = o.w, h = o.h;
          // scale so everything fits
          var Tmax = Math.max.apply(null, g.gears.map(function (q) { return q.T; }));
          var m = Math.min(5, (w - 36) / g.units, (h - 30) / (Tmax + 3));
          var cy = h / 2, x = (w - m * g.units) / 2 + m, out = '', arrows = '';
          g.gears.forEach(function (gr) { gr.cx = x + m * gr.xu; gr.cy = cy; });
          var rotated = gearAngles(g, (v.turn || 0) * RAD);
          g.gears.forEach(function (gr, i) {
            var ang = rotated[i];
            out += poly(gearPts(gr.cx, gr.cy, gr.T, m, ang), gr.cls);
            out += poly(gearPts(gr.cx, gr.cy, gr.T, m, ang, 0), 'w-fill-warm');
            out += ln(gr.cx, gr.cy, gr.cx + (gr.T * m / 2 - m * 1.1) * Math.cos(ang), gr.cy + (gr.T * m / 2 - m * 1.1) * Math.sin(ang), 'w-line-warm');
            out += circ(gr.cx, gr.cy, Math.max(7, m * 1.8), 'w-fill');
            out += txt(gr.cx, gr.cy + 4, gr.letter, 'w-text');
            if (!gr.shared) {
              var rr = gr.T * m / 2 - m * 1.1 - 6;
              if (rr > 12) arrows += gr.dir > 0 ? arcArrow(gr.cx, gr.cy, Math.min(rr, 26), -150, -30, 'w-arrow-2') : arcArrow(gr.cx, gr.cy, Math.min(rr, 26), -30, -150, 'w-arrow-2');
            }
          });
          root.innerHTML = out + arrows;   // arrows drawn last so a gear on the same shaft cannot hide them
        },
        readout: function (v) { return gearReadout(mode, v); },
        source: 'Rule: meshing gears turn in opposite directions, and the speed ratio is driven teeth ÷ driver teeth. Gear ratio calculations are B3.3 content; speeds here ignore friction and slip.'
      });
      // controls: play / pause / step
      var playing = !(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches), last = null, visible = true;
      var btnPlay = W.el('button', { type: 'button', class: 'btn-primary' });
      var btnStep = W.el('button', { type: 'button', class: 'btn-quiet', text: 'Step a little' });
      var btnReset = W.el('button', { type: 'button', class: 'btn-quiet', text: 'Reset' });
      function setLabel() { btnPlay.textContent = playing ? 'Pause' : 'Play'; }
      btnPlay.addEventListener('click', function () { playing = !playing; last = null; setLabel(); if (playing) frame(performance.now()); });
      btnStep.addEventListener('click', function () { playing = false; setLabel(); inst.values.turn = (inst.values.turn || 0) + 12; inst.redraw(); });
      btnReset.addEventListener('click', function () { inst.values.turn = 0; inst.redraw(); });
      body.appendChild(W.el('div', { class: 'w-actions' }, [btnPlay, btnStep, btnReset]));
      setLabel();
      function frame(t) {
        if (!body.isConnected) return;
        if (playing && visible) {
          if (last !== null) { inst.values.turn = (inst.values.turn || 0) + (t - last) * 0.036; inst.redraw(); }
          last = t;
        } else last = null;
        if (playing) requestAnimationFrame(frame);
      }
      if ('IntersectionObserver' in window) {
        new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible && playing) { last = null; requestAnimationFrame(frame); } }).observe(body);
      }
      if (playing) requestAnimationFrame(frame);
    };
  }
  function gearLayout(mode, v) {
    var gears, meshes, units;
    if (mode === 'pair') {
      gears = [{ T: v.T1, letter: 'A', cls: 'w-fill' }, { T: v.T2, letter: 'B', cls: 'w-fill-accent' }]; meshes = [[0, 1]];
    } else if (mode === 'idler') {
      gears = [{ T: v.T1, letter: 'A', cls: 'w-fill' }, { T: v.T2, letter: 'B', cls: 'w-fill-soft' }, { T: v.T3, letter: 'C', cls: 'w-fill-accent' }]; meshes = [[0, 1], [1, 2]];
    } else {
      gears = [{ T: v.T1, letter: 'A', cls: 'w-fill' }, { T: v.T2, letter: 'B', cls: 'w-fill-accent' }, { T: v.T3, letter: 'C', cls: 'w-fill-warm', shared: true, coaxial: 1 }, { T: v.T4, letter: 'D', cls: 'w-fill' }]; meshes = [[0, 1], [2, 3]];
    }
    gears.forEach(function (g) { g.cls = g.cls === 'w-fill-soft' ? 'w-fill' : g.cls; g.r = g.T / 2; });
    // positions in module units (pitch radius = T/2)
    var x = gears[0].r, minx = 0, maxx = gears[0].r * 2;
    gears[0].xu = gears[0].r;
    for (var i = 1; i < gears.length; i++) {
      if (gears[i].coaxial) gears[i].xu = gears[i - 1].xu; else gears[i].xu = gears[i - 1].xu + gears[i - 1].r + gears[i].r;
      maxx = Math.max(maxx, gears[i].xu + gears[i].r + 1);
    }
    // direction: meshing reverses, shared shaft keeps
    gears[0].dir = 1;
    for (var k = 1; k < gears.length; k++) gears[k].dir = gears[k].coaxial ? gears[k - 1].dir : -gears[k - 1].dir;
    return { gears: gears, units: maxx + 2, pad: 0, meshes: meshes };
  }
  function gearAngles(g, turn) {            // angle of each gear (radians) for driver turn (radians clockwise)
    var n = g.gears.length, th0 = [0], th = [turn];
    for (var i = 1; i < n; i++) {
      var A = g.gears[i - 1], B = g.gears[i];
      if (B.coaxial) { th0.push(th0[i - 1]); th.push(th[i - 1]); continue; }
      var pA = 2 * Math.PI / A.T, pB = 2 * Math.PI / B.T;
      var c = Math.PI - pB * (0.5 - frac(-th0[i - 1] / pA));
      th0.push(c); th.push(c - (A.T / B.T) * (th[i - 1] - th0[i - 1]));
    }
    return th;
  }
  function gearReadout(mode, v) {
    var g = gearLayout(mode, v), n = g.gears.length, rpm = [v.rpm], i;
    for (i = 1; i < n; i++) rpm.push(g.gears[i].coaxial ? rpm[i - 1] : rpm[i - 1] * g.gears[i - 1].T / g.gears[i].T);
    var h = '<table class="w-table"><thead><tr><th>Gear</th><th class="num">Teeth</th><th>Turns</th><th class="num">Speed (rev/min)</th></tr></thead><tbody>';
    for (i = 0; i < n; i++) h += '<tr><td>' + g.gears[i].letter + (i === 0 ? ' (driver)' : i === n - 1 ? ' (driven)' : '') + '</td><td class="num">' + g.gears[i].T + '</td><td>' + (g.gears[i].dir > 0 ? 'clockwise' : 'anticlockwise') + '</td><td class="num">' + sig(rpm[i], 3) + '</td></tr>';
    h += '</tbody></table>';
    var f;
    if (mode === 'pair') {
      f = 'gear ratio = driven teeth ÷ driver teeth = ' + g.gears[1].T + ' ÷ ' + g.gears[0].T + ' = ' + sig(g.gears[1].T / g.gears[0].T, 3);
    } else if (mode === 'idler') {
      f = 'gear ratio = C ÷ A = ' + g.gears[2].T + ' ÷ ' + g.gears[0].T + ' = ' + sig(g.gears[2].T / g.gears[0].T, 3) + ' (the idler’s ' + g.gears[1].T + ' teeth cancel: B ÷ A × C ÷ B)';
    } else {
      f = 'gear ratio = (B ÷ A) × (D ÷ C) = (' + g.gears[1].T + ' ÷ ' + g.gears[0].T + ') × (' + g.gears[3].T + ' ÷ ' + g.gears[2].T + ') = ' + sig(g.gears[1].T / g.gears[0].T, 3) + ' × ' + sig(g.gears[3].T / g.gears[2].T, 3) + ' = ' + sig(g.gears[1].T / g.gears[0].T * g.gears[3].T / g.gears[2].T, 3);
    }
    var total = rpm[0] / rpm[n - 1], note;
    if (Math.abs(total - 1) < 0.005) note = 'The output turns at the same speed as the input.';
    else if (total > 1) note = 'The output turns ' + sig(total, 3) + ' times slower than the input (gearing down), with about ' + sig(total, 3) + ' times the torque, less friction.';
    else note = 'The output turns ' + sig(1 / total, 3) + ' times faster than the input (gearing up), with about ' + sig(1 / total, 3) + ' times less torque.';
    var same = g.gears[n - 1].dir === g.gears[0].dir;
    h += '<p class="w-formula">' + f + '</p><p>' + note + ' The output turns ' + (same ? '<strong>the same way as</strong>' : '<strong>the opposite way to</strong>') + ' the input.</p>';
    return h;
  }
  W.register('gear-pair', 'Two meshing gears', makeGearTool('pair'));
  W.register('gear-idler', 'Idler gear', makeGearTool('idler'));
  W.register('gear-compound', 'Compound gear train', makeGearTool('compound'));

  // ------------------------------------------------------------------ cams
  function mod(a, n) { return ((a % n) + n) % n; }
  var CAMS = {
    pear: { name: 'Pear-shaped cam', Rb: 28,
      // A true pear: the convex outline of a 28 mm base circle and a 12 mm nose circle whose centre is 40 mm
      // from the shaft, joined by straight tangent flanks. The hull of two circles is the union of circles
      // swept along the line of centres with linearly changing radius, so the outline's distance from the
      // shaft in any direction is the furthest exit point of a ray through that family of circles.
      r: function (a) {
        var u = a * RAD, ux = Math.cos(u), uy = Math.sin(u), best = 28;
        for (var i = 0; i <= 200; i++) {
          var f = i / 200, cx = 40 * f, rad = 28 + (12 - 28) * f, b = ux * cx, disc = b * b - (cx * cx - rad * rad);
          if (disc >= 0) { var t = b + Math.sqrt(disc); if (t > best) best = t; }
        }
        return best;
      },
      desc: 'A long dwell (about two-thirds of a turn) on the round base, then one rise and fall over the nose. Used where something must stay shut most of the time and open once, such as an engine valve.' },
    circ: { name: 'Circular cam', Rb: 36, r: function () { return 36; },
      desc: 'The disc turns on its true centre, so the follower never moves: a dwell for the whole turn. It acts as a spacer, a roller or a constant-contact surface.' },
    ecc: { name: 'Eccentric cam', Rb: 29,
      r: function (a) { var b = (a - 90) * RAD, e = 11, R = 40; return e * Math.cos(b) + Math.sqrt(R * R - e * e * Math.pow(Math.sin(b), 2)); },
      desc: 'A round disc with the axle off centre: a smooth rise and fall once per turn with no dwell. The stroke is twice the offset of the axle from the centre.' },
    tri: { name: 'Triangular cam', Rb: 30,
      r: function (a) { var d = mod(a - 270 + 60, 120) - 60; return Math.min(46, 30 / Math.cos(d * RAD)); },
      desc: 'Three rises and falls per turn: a quick rise, a short dwell at the top and a quick fall, repeated three times.' },
    oval: { name: 'Oval cam', Rb: 30,
      r: function (a) { var A = 46, B = 30, c = Math.cos(a * RAD), s = Math.sin(a * RAD); return A * B / Math.sqrt(B * B * c * c + A * A * s * s); },
      desc: 'Two rises and falls per turn, with no dwell: two equal actions for each revolution.' },
    snail: { name: 'Snail (drop) cam', Rb: 24,
      r: function (a) { return 24 + 22 * mod(270 - a, 360) / 360; },
      desc: 'A slow steady rise through almost the whole turn, then a sudden drop. It can only turn one way: used for timed releases and strikes.' }
  };
  function camPts(c, phi, cx, cy) {
    var pts = [];
    for (var a = 0; a < 360; a += 3) { var rr = c.r(a), t = (a + phi) * RAD; pts.push([cx + rr * Math.cos(t), cy + rr * Math.sin(t)]); }
    return pts;
  }
  function camMin(c) { var m = 1e9; for (var a = 0; a < 360; a += 1) m = Math.min(m, c.r(a)); return m; }
  function camLift(c, phi) { return c.r(270 - phi) - camMin(c); }
  function camMax(c) { var m = 0; for (var p = 0; p < 360; p += 1) m = Math.max(m, camLift(c, p)); return m; }
  function camPic(key) {
    var c = CAMS[key], cx = 100, cy = 60, pts = camPts(c, 0, cx, cy);
    var o = poly(pts, 'w-fill') + circ(cx, cy, 5, 'w-solid');
    return S('0 0 200 120', o);
  }
  W.register('cam-drill', 'Name the cam', function (body) {
    W.drill(body, {
      intro: 'The dot is the camshaft. Look at where the shaft sits and how the outline rises and falls.',
      mode: 'both', question: 'Which cam is this?', reverseQuestion: 'Which picture is the',
      items: [
        { name: 'Pear-shaped cam', svg: camPic('pear'), desc: 'A rounded shape with one narrower lobe pointing right, and a dot at the centre of the larger round end.', hint: 'Round for most of the turn (a dwell), then one lobe: one smooth rise and fall. Engine valves.' },
        { name: 'Circular cam', svg: camPic('circ'), desc: 'A plain round disc with a dot exactly at its centre.', hint: 'A round disc with the shaft at its centre: the follower does not move at all. (Some sources call the off-centre disc a circular cam; here that is the eccentric cam.)' },
        { name: 'Eccentric cam', svg: camPic('ecc'), desc: 'A plain round disc with a dot placed above its centre, off to one side of the middle.', hint: 'A round disc with the shaft off centre: one smooth rise and fall per turn, no dwell.' },
        { name: 'Triangular cam', svg: camPic('tri'), desc: 'A rounded triangle with one corner pointing down and a flat side on top, with a central dot.', hint: 'A rounded triangle: three rises and falls per turn.' },
        { name: 'Oval cam', svg: camPic('oval'), desc: 'A smooth rounded shape, longer left to right than top to bottom, with a dot at its centre.', hint: 'An ellipse on its centre: two rises and falls per turn.' },
        { name: 'Snail (drop) cam', svg: camPic('snail'), desc: 'A spiral outline growing steadily wider, then stepping sharply back in at the top, with a central dot.', hint: 'A spiral that rises gradually and then drops suddenly at the step. One direction of rotation only.' }
      ],
      source: 'The six cam shapes named in A3.3.8; profiles are drawn schematically.'
    });
  });

  W.register('cam-follower', 'Cam and follower', function (body) {
    var inst = W.sliderChart(body, {
      intro: 'The cam turns clockwise and a follower rests on top of it. Pick a cam and turn it: the graph traces how high the follower is for each angle of the cam. Press Play to watch a full turn. Cam sizes are example values.',
      height: function (w) { return w < 520 ? 400 : 250; },
      ariaLabel: 'A cam with a follower and a graph of follower lift against cam angle',
      params: [
        { key: 'cam', type: 'choice', label: 'Cam', value: 'pear', options: [['pear', 'Pear'], ['circ', 'Circular'], ['ecc', 'Eccentric'], ['tri', 'Triangular'], ['oval', 'Oval'], ['snail', 'Snail']] },
        { key: 'phi', label: 'Cam angle', unit: '°', min: 0, max: 359, step: 1, value: 0 }
      ],
      draw: function (root, v, o) {
        var c = CAMS[v.cam], w = o.w, stacked = w < 520, phi = v.phi;
        var cx = stacked ? w / 2 : Math.min(150, w * 0.28), cy = stacked ? 150 : 150;
        var base = camMin(c), lift = camLift(c, phi), top = cy - (base + lift);
        var s = poly(camPts(c, phi, cx, cy), 'w-fill') + circ(cx, cy, 5, 'w-solid');
        // follower: stem with a knife edge on the cam
        var fy = cy - base - camMax(c) - 40;
        s += ln(cx, cy - base, cx, cy - base, 'w-line-soft');
        s += ln(cx - 30, cy - base, cx + 30, cy - base, 'w-line-soft', ' stroke-dasharray="3 4"') + ln(cx - 30, cy - base - camMax(c), cx + 30, cy - base - camMax(c), 'w-line-soft', ' stroke-dasharray="3 4"');
        s += rct(cx - 5, top - 62, 10, 56, 'w-fill-warm') + poly([[cx - 5, top - 6], [cx + 5, top - 6], [cx, top]], 'w-fill-warm');
        s += rct(cx - 14, top - 74, 28, 12, 'w-fill');
        s += txt(cx, cy + 62, c.name, 'w-text');
        // graph
        var gx = stacked ? 48 : cx + 100, gw = stacked ? w - gx - 16 : w - gx - 16, gy = stacked ? 250 : 40, gh = stacked ? 110 : 150;
        var mx = Math.max(camMax(c), 8);
        var X = function (p) { return gx + gw * p / 360; }, Y = function (d) { return gy + gh - gh * d / mx; };
        s += ln(gx, gy, gx, gy + gh, 'w-axis') + ln(gx, gy + gh, gx + gw, gy + gh, 'w-axis');
        [0, 90, 180, 270, 360].forEach(function (t) { s += ln(X(t), gy + gh, X(t), gy + gh + 5, 'w-axis') + txt(X(t), gy + gh + 19, t + '°', 'w-tick'); });
        s += txt(gx + gw, gy + gh + 36, 'Cam angle', 'w-tick', 'end').replace('class="w-tick"', 'class="w-tick"') + txt(gx + 4, gy - 6, 'Follower lift', 'w-tick', 'start');
        var pts = []; for (var p = 0; p <= 360; p += 2) pts.push(r1(X(p)) + ',' + r1(Y(camLift(c, p % 360))));
        s += '<polyline points="' + pts.join(' ') + '" class="w-line-accent" fill="none"/>';
        s += ln(X(phi), gy, X(phi), gy + gh, 'w-line-soft', ' stroke-dasharray="4 4"') + circ(X(phi), Y(lift), 6, 'w-solid-warm');
        root.innerHTML = s;
      },
      readout: function (v) {
        var c = CAMS[v.cam], mx = camMax(c), lift = camLift(c, v.phi), d1 = camLift(c, v.phi + 2) - camLift(c, v.phi - 2);
        var state = Math.abs(d1) < 0.05 ? 'The follower is <strong>still</strong> (a dwell).' : d1 > 0 ? 'The follower is <strong>rising</strong>.' : 'The follower is <strong>falling</strong>.';
        return '<p><strong>' + c.name + '</strong>, turned to ' + v.phi + '°. Follower lift ' + sig(lift, 3) + ' of a maximum ' + sig(mx, 3) + ' (drawn units). ' + state + '</p><p>' + c.desc + '</p>';
      },
      source: 'Profiles are schematic and drawn for a knife-edge follower. The six cam shapes are those named in A3.3.8.'
    });
    var playing = false, last = null, visible = true;
    var slider = body.querySelector('input[type=range]'), label = slider ? slider.previousSibling : null;
    var btn = W.el('button', { type: 'button', class: 'btn-primary', text: 'Play' });
    var reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function setPhi(p) { p = mod(p, 360); inst.values.phi = p; if (slider) { slider.value = Math.floor(p); if (label) label.textContent = 'Cam angle: ' + Math.floor(p) + ' °'; } inst.redraw(); }
    btn.addEventListener('click', function () { playing = !playing; btn.textContent = playing ? 'Pause' : 'Play'; last = null; if (playing) requestAnimationFrame(frame); });
    body.appendChild(W.el('div', { class: 'w-actions' }, [btn]));
    function frame(t) {
      if (!body.isConnected) return;
      if (playing && visible) { if (last !== null) setPhi(inst.values.phi + (t - last) * 0.04); last = t; } else last = null;
      if (playing) requestAnimationFrame(frame);
    }
    if ('IntersectionObserver' in window) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; if (visible && playing) { last = null; requestAnimationFrame(frame); } }).observe(body);
    if (reduced) btn.textContent = 'Play';
  });

  // ------------------------------------------------------------------ linkages
  // Each drawing is built in a 360 x 200 frame. move is 0..100.
  function linkageDraw(type, ratio, move) {
    var o = '', info = {};
    if (type === 'parallel') {
      var th = (-35 + 70 * move / 100) * RAD, fx = 60, fy = 60, d = 56, Lk = 190;
      var ex = fx + Lk * Math.cos(th), ey1 = fy - Lk * Math.sin(th), ey2 = fy + d - Lk * Math.sin(th);
      o += ln(fx, 20, fx, 150, 'w-line', ' stroke-width="4"') + hatchV(fx, 22, 150, -1);
      o += ln(fx, fy, ex, ey1, 'w-line-accent') + ln(fx, fy + d, ex, ey2, 'w-line-accent') + ln(ex, ey1, ex, ey2, 'w-line-warm');
      o += poly([[ex - 18, ey1 - 6], [ex + 26, ey1 - 6], [ex + 30, ey1 + 14], [ex - 18, ey1 + 14]], 'w-fill-warm') + txt(ex + 6, ey1 - 12, 'stays upright', 'w-text-small');
      o += pivotS(fx, fy) + pivotS(fx, fy + d) + jointS(ex, ey1) + jointS(ex, ey2);
      info = { a: th / RAD };
    } else if (type === 'reverse') {
      var a = 70, b = ratio === 'eq' ? 70 : ratio === 'long' ? 105 : 45, phi = Math.asin(Math.min(1, move / 100 * 40 / a)) , px = 180 - (b - a) / 2 * 0, py = 100;
      px = 150 + (ratio === 'long' ? 0 : 0);
      var lx = px - a * Math.cos(phi), ly = py + a * Math.sin(phi), rx = px + b * Math.cos(phi), ry = py - b * Math.sin(phi);
      o += ln(px - a, py, px + b, py, 'w-line-soft', ' stroke-dasharray="4 4"');
      o += ln(lx, ly, rx, ry, 'w-line-accent', ' style="stroke-width:7px;stroke-linecap:round"');
      o += poly([[px, py + 4], [px - 12, py + 26], [px + 12, py + 26]]) + ln(px - 22, py + 26, px + 22, py + 26) + hatchH(px - 20, px + 24, py + 26);
      o += pivotS(px, py) + jointS(lx, ly) + jointS(rx, ry);
      o += arrowS(lx, ly - 46, lx, ly - 8, 'w-arrow') + txt(lx, ly - 52, 'push', 'w-text-small') + arrowS(rx, ry + 46, rx, ry + 8, 'w-arrow-2') + txt(rx, ry + 62, 'output', 'w-text-small');
      info = { in: a * Math.sin(phi), out: b * Math.sin(phi), a: a, b: b };
    } else {
      var A = 80, B = ratio === 'eq' ? 80 : ratio === 'long' ? 120 : 50, psi = move / 100 * 35 * RAD, cx2 = 190, cy2 = 150;
      function R(x, y) { var t = -psi; return [cx2 + x * Math.cos(t) - y * Math.sin(t), cy2 + x * Math.sin(t) + y * Math.cos(t)]; }
      var p0 = R(-A, 0), p1 = R(0, 0), p2 = R(0, -B), t0 = R(-A, -10), t1 = R(10, -10);
      o += ln(cx2 - A, cy2, cx2, cy2, 'w-line-soft', ' stroke-dasharray="4 4"') + ln(cx2, cy2, cx2, cy2 - B, 'w-line-soft', ' stroke-dasharray="4 4"');
      o += '<polyline points="' + [p0, p1, p2].map(function (p) { return r1(p[0]) + ',' + r1(p[1]); }).join(' ') + '" class="w-line-accent" fill="none" style="stroke-width:8px;stroke-linejoin:round;stroke-linecap:round"/>';
      o += pivotS(cx2, cy2) + jointS(p0[0], p0[1]) + jointS(p2[0], p2[1]);
      o += arrowS(p0[0], p0[1] + 6, p0[0], p0[1] + 52, 'w-arrow') + txt(p0[0], p0[1] + 68, 'pull', 'w-text-small');
      o += arrowS(p2[0] - 6, p2[1], p2[0] - 52, p2[1], 'w-arrow-2') + txt(p2[0] - 58, p2[1] - 8, 'output', 'w-text-small', 'end');
      info = { in: A * Math.sin(psi), out: B * Math.sin(psi), a: A, b: B };
    }
    return { svg: o, info: info };
  }
  function linkPic(type) { var d = linkageDraw(type, 'eq', type === 'parallel' ? 70 : 60); return '<svg viewBox="0 0 360 200" role="img" aria-label="Diagram of a linkage">' + d.svg + '</svg>'; }
  W.register('linkage-drill', 'Name the linkage', function (body) {
    W.drill(body, {
      intro: 'Solid dots are fixed pivots on the frame; open dots move. Look at how many links there are, where the fixed pivots are, and whether the arms form an L.',
      mode: 'both', question: 'Which linkage is this?', reverseQuestion: 'Which picture is the',
      items: [
        { name: 'Parallel linkage', svg: linkPic('parallel'), desc: 'A hatched wall, two equal tilted bars hinged to it, joined at the far end by a short upright.', hint: 'Two equal links and a coupler form a parallelogram, so the far end moves without tilting, and in the same direction as the input. Anglepoise lamp, pantograph.' },
        { name: 'Reverse motion linkage', svg: linkPic('reverse'), desc: 'A tilted bar pivoted at its middle, arrow push over the low left end, arrow output under the high end.', hint: 'A bar pivoted to the frame at its middle: push one end down and the other goes up.' },
        { name: 'Bell crank', svg: linkPic('bell'), desc: 'An L-shaped bar with a dot at its corner, one arm left, one up, arrows pull and output at tips.', hint: 'An L-shaped lever pivoted at its corner, turning a movement through 90°. Bicycle brake arm.' }
      ],
      source: 'The three linkages named in A3.3.10.'
    });
  });
  W.register('linkage-lab', 'Linkage lab', function (body) {
    W.sliderChart(body, {
      intro: 'Choose a linkage and move its input with the slider. Fixed pivots are solid dots. Link lengths are example values.',
      height: 220,
      ariaLabel: 'A linkage drawn at the chosen input position',
      params: [
        { key: 'type', type: 'choice', label: 'Linkage', value: 'parallel', options: [['parallel', 'Parallel'], ['reverse', 'Reverse motion'], ['bell', 'Bell crank']] },
        { key: 'ratio', type: 'choice', label: 'Output arm', value: 'eq', options: [['eq', 'Equal to input arm'], ['long', 'Longer'], ['short', 'Shorter']] },
        { key: 'move', label: 'Input movement', unit: '%', min: 0, max: 100, step: 1, value: 40 }
      ],
      draw: function (root, v, o) {
        var d = linkageDraw(v.type, v.ratio, v.move);
        root.innerHTML = '<g transform="translate(' + r1((o.w - 360) / 2) + ',' + r1((o.h - 200) / 2) + ')">' + d.svg + '</g>';
      },
      readout: function (v) {
        var d = linkageDraw(v.type, v.ratio, v.move).info;
        if (v.type === 'parallel') return '<p>The two links are tilted ' + sig(Math.abs(d.a), 3) + '° ' + (d.a >= 0 ? 'upwards' : 'downwards') + ' from horizontal, but the coupler (and the lamp head) stays <strong>vertical</strong>: opposite sides of a parallelogram stay parallel at any angle. The “Output arm” choice does not apply here.</p>';
        var what = v.type === 'reverse' ? 'Pushing the left end down by ' + sig(d.in, 3) + ' mm moves the right end <strong>up</strong> by ' + sig(d.out, 3) + ' mm: the direction is reversed.' : 'Pulling the left arm down by ' + sig(d.in, 3) + ' mm moves the top arm <strong>sideways</strong> by ' + sig(d.out, 3) + ' mm: the movement is turned through 90°.';
        var rr = d.b / d.a;
        return '<p>' + what + '</p><p>Output arm ÷ input arm = ' + sig(d.b, 3) + ' ÷ ' + sig(d.a, 3) + ' = ' + sig(rr, 3) + ', so the output moves ' + sig(rr, 3) + ' times as far as the input and its force is about ' + sig(1 / rr, 3) + ' times the input’s, as in a lever (friction ignored).</p>';
      },
      source: 'The three linkages named in A3.3.10. Arm lengths of 45 to 120 mm are example values; the movements are small-angle idealisations of the real geometry.'
    });
  });

  // exposed so the chapter figures can be generated from the same geometry (not used by the page)
  W.pics = W.pics || {};
  W.pics.a33 = { gear: gearsPic, cam: camPic, lever: leverPic, link: linkPic, cams: CAMS, camLift: camLift, camMax: camMax };
})();


/* ---- A3.4.js ---- */
/* A3.4 Electronic systems: circuit-symbol drills, sorters, component matcher, units practice,
   Ohm's-law calculator, logic gates, signal viewer and the night-light divider. */
(function () {
  'use strict';
  var W = window.DTW;
  var sig = W.sig, fmt = W.fmt;
  var RAD = Math.PI / 180;

  // ------------------------------------------------------------------ SVG string helpers
  function r1(n) { return Math.round(n * 10) / 10; }
  function S(vb, inner) { return '<svg viewBox="' + vb + '" role="img" aria-label="Circuit symbol or logic gate">' + inner + '</svg>'; }
  function ln(x1, y1, x2, y2, cls, extra) { return '<line x1="' + r1(x1) + '" y1="' + r1(y1) + '" x2="' + r1(x2) + '" y2="' + r1(y2) + '" class="' + (cls || 'w-line') + '"' + (extra || '') + '/>'; }
  function thick(x1, y1, x2, y2, w) { return ln(x1, y1, x2, y2, 'w-line', ' style="stroke-width:' + (w || 4) + 'px"'); }
  function poly(pts, cls) { return '<polygon points="' + pts.map(function (p) { return r1(p[0]) + ',' + r1(p[1]); }).join(' ') + '" class="' + (cls || 'w-line') + '"/>'; }
  function circ(x, y, r, cls) { return '<circle cx="' + r1(x) + '" cy="' + r1(y) + '" r="' + r1(r) + '" class="' + (cls || 'w-line') + '"/>'; }
  function rct(x, y, w, h, cls) { return '<rect x="' + r1(x) + '" y="' + r1(y) + '" width="' + r1(w) + '" height="' + r1(h) + '" class="' + (cls || 'w-line') + '"/>'; }
  function pth(d, cls, extra) { return '<path d="' + d + '" class="' + (cls || 'w-line') + '"' + (extra || '') + '/>'; }
  function txt(x, y, s, cls, anchor) { return '<text x="' + r1(x) + '" y="' + r1(y) + '" class="' + (cls || 'w-text-small') + '" text-anchor="' + (anchor || 'middle') + '">' + s + '</text>'; }
  function head(x, y, ang, size) {                      // solid arrowhead with tip at x,y pointing along ang (radians)
    var h = size || 8, bx = x - h * Math.cos(ang), by = y - h * Math.sin(ang);
    return poly([[x, y], [bx - h * 0.4 * Math.sin(ang), by + h * 0.4 * Math.cos(ang)], [bx + h * 0.4 * Math.sin(ang), by - h * 0.4 * Math.cos(ang)]], 'w-solid');
  }
  function arr(x1, y1, x2, y2) {                        // thin arrow with a solid head
    var a = Math.atan2(y2 - y1, x2 - x1), h = 8;
    return ln(x1, y1, x2 - h * 0.8 * Math.cos(a), y2 - h * 0.8 * Math.sin(a)) + head(x2, y2, a, h);
  }

  // ------------------------------------------------------------------ circuit symbols (IEC / BS 3939 shapes), drawn in a 120 x 80 box
  var SYMS = {
    resistor: function () { return ln(8, 40, 36, 40) + rct(36, 31, 48, 18) + ln(84, 40, 112, 40); },
    variable: function () { return SYMS.resistor() + ln(44, 60, 76, 20) + head(76, 20, -51 * RAD, 10); },
    pot: function () { return SYMS.resistor() + ln(60, 72, 60, 58) + head(60, 49, -90 * RAD, 10) + ln(60, 72, 112, 72); },
    capacitor: function () { return ln(8, 40, 52, 40) + thick(52, 16, 52, 64, 3) + thick(68, 16, 68, 64, 3) + ln(68, 40, 112, 40); },
    polcap: function () { return ln(8, 40, 52, 40) + thick(52, 16, 52, 64, 3) + thick(68, 16, 68, 64, 3) + ln(68, 40, 112, 40) + txt(40, 30, '+', 'w-text', 'middle'); },
    cell: function () { return ln(8, 40, 54, 40) + ln(54, 16, 54, 64) + thick(66, 28, 66, 52, 5) + ln(66, 40, 112, 40) + txt(44, 28, '+', 'w-text', 'middle'); },
    battery: function () { return ln(8, 40, 38, 40) + ln(38, 16, 38, 64) + thick(48, 28, 48, 52, 5) + ln(60, 16, 60, 64) + thick(70, 28, 70, 52, 5) + ln(70, 40, 112, 40) + txt(28, 28, '+', 'w-text', 'middle'); },
    switch: function () { return ln(8, 40, 38, 40) + circ(40, 40, 3, 'w-solid') + ln(40, 40, 78, 18) + circ(82, 40, 3, 'w-solid') + ln(82, 40, 112, 40); },
    push: function () { return ln(8, 40, 36, 40) + circ(38, 40, 3, 'w-solid') + circ(82, 40, 3, 'w-solid') + ln(82, 40, 112, 40) + ln(30, 26, 90, 26) + ln(60, 26, 60, 8) + ln(46, 8, 74, 8); },
    relay: function () { return rct(14, 22, 44, 36) + ln(36, 22, 36, 6) + ln(36, 58, 36, 74) + ln(58, 40, 88, 40, 'w-line', ' stroke-dasharray="4 3"') + ln(96, 6, 96, 24) + circ(96, 26, 3, 'w-solid') + ln(96, 74, 96, 56) + circ(96, 54, 3, 'w-solid') + ln(96, 54, 84, 28); },
    diode: function () { return ln(8, 40, 44, 40) + poly([[44, 22], [44, 58], [76, 40]]) + ln(76, 22, 76, 58) + ln(76, 40, 112, 40); },
    led: function () { return SYMS.diode() + ln(60, 18, 78, 2) + head(78, 2, -42 * RAD, 8) + ln(74, 26, 92, 10) + head(92, 10, -42 * RAD, 8); },
    npn: function () { return transistor(false); },
    pnp: function () { return transistor(true); },
    opamp: function () { return ln(8, 22, 30, 22) + ln(8, 58, 30, 58) + poly([[30, 6], [30, 74], [100, 40]]) + ln(100, 40, 114, 40) + txt(40, 27, '−', 'w-text', 'middle') + txt(40, 63, '+', 'w-text', 'middle'); },
    ldr: function () { return SYMS.resistor() + ln(20, 6, 38, 24) + head(40, 26, 45 * RAD, 8) + ln(36, 2, 54, 20) + head(56, 22, 45 * RAD, 8); },
    thermistor: function () { return SYMS.resistor() + ln(46, 58, 74, 20) + ln(46, 58, 34, 58); },
    mic: function () { return ln(8, 40, 38, 40) + circ(60, 40, 22) + thick(48, 28, 48, 52, 4) + ln(82, 40, 112, 40); },
    lamp: function () { return ln(8, 40, 38, 40) + circ(60, 40, 22) + ln(44.4, 24.4, 75.6, 55.6) + ln(44.4, 55.6, 75.6, 24.4) + ln(82, 40, 112, 40); },
    motor: function () { return ln(8, 40, 38, 40) + circ(60, 40, 22) + txt(60, 47, 'M', 'w-text', 'middle') + ln(82, 40, 112, 40); },
    buzzer: function () { return pth('M38,22 H82 A22,22 0 0 1 38,22 Z', 'w-line', ' fill="none"') + pth('M8,56 H48 V40.4 M72,40.4 V56 H112', 'w-line', ' fill="none"'); },   // both leads meet the curved side; the flat side faces away (the bell has its leads on the flat side)
    speaker: function () { return ln(20, 34, 58, 34) + ln(20, 46, 58, 46) + rct(58, 28, 14, 24) + poly([[72, 28], [94, 14], [94, 66], [72, 52]]); }
  };
  function transistor(pnp) {
    var o = circ(64, 40, 28) + ln(8, 40, 50, 40) + thick(50, 24, 50, 56, 3);
    o += ln(50, 33, 74, 16) + ln(74, 16, 74, 2) + ln(50, 47, 74, 64) + ln(74, 64, 74, 78);
    if (!pnp) o += head(70.5, 61.4, Math.atan2(17, 24), 9);                   // NPN: emitter arrow points out
    else o += head(54, 50, Math.atan2(-17, -24), 9);                           // PNP: arrow points in towards the base
    o += txt(30, 33, 'B', 'w-text-small', 'middle') + txt(92, 12, 'C', 'w-text-small', 'middle') + txt(92, 74, 'E', 'w-text-small', 'middle');
    return o;
  }
  function symPic(k) { return S('0 0 120 80', SYMS[k]()); }

  // ------------------------------------------------------------------ logic gate shapes, 120 x 80
  var GATES = {
    and:  { name: 'AND', f: function (a, b) { return a & b; } },
    or:   { name: 'OR', f: function (a, b) { return a | b; } },
    not:  { name: 'NOT', f: function (a) { return 1 - a; }, one: true },
    nand: { name: 'NAND', f: function (a, b) { return 1 - (a & b); } },
    nor:  { name: 'NOR', f: function (a, b) { return 1 - (a | b); } },
    xor:  { name: 'XOR', f: function (a, b) { return a ^ b; } }
  };
  function gateSvg(k, a, b, withLabels) {
    // a, b are 0/1 or null (null draws plain wires). Output wire follows the gate's logic.
    var g = GATES[k], out = a === null ? null : g.f(a, b), o = '';
    function wire(x1, y1, x2, y2, v) { return ln(x1, y1, x2, y2, v === 1 ? 'w-line-accent' : 'w-line'); }
    var y1 = g.one ? 40 : 26, y2 = 54, xin = 30;
    var body;
    if (k === 'and' || k === 'nand') body = pth('M30,12 H60 A28,28 0 0 1 60,68 H30 Z');
    else if (k === 'or' || k === 'nor') { body = pth('M28,12 Q62,12 90,40 Q62,68 28,68 Q42,40 28,12 Z'); xin = 33; }
    else if (k === 'xor') { body = pth('M34,12 Q66,12 92,40 Q66,68 34,68 Q48,40 34,12 Z') + pth('M24,12 Q38,40 24,68'); xin = 29; }
    else body = poly([[30, 16], [30, 64], [82, 40]]);
    o += body;
    var bubble = (k === 'nand' || k === 'nor' || k === 'not'), xo = k === 'not' ? 82 : (k === 'and' || k === 'nand') ? 88 : (k === 'or' || k === 'nor') ? 90 : 92;
    if (bubble) { o += circ(xo + 4, 40, 4); xo += 8; }
    o += wire(8, y1, xin, y1, a);
    if (!g.one) o += wire(8, y2, xin, y2, b);
    o += wire(xo, 40, 112, 40, out);
    if (withLabels) { o += txt(4, y1 - 5, 'A', 'w-text-small', 'start'); if (!g.one) o += txt(4, y2 + 15, 'B', 'w-text-small', 'start'); o += txt(112, 33, 'Q', 'w-text-small', 'end'); }
    return o;
  }

  // ------------------------------------------------------------------ drills
  var HINTS = {
    resistor: ['Fixed resistor', 'A rectangle in the line. It limits current or sets a voltage.'],
    variable: ['Variable resistor', 'A rectangle with an arrow running through it: its resistance can be changed. A dimmer or rheostat.'],
    pot: ['Potentiometer', 'A resistor with a third terminal, the wiper, drawn as an arrow touching its side. A volume control.'],
    capacitor: ['Capacitor', 'Two parallel plates. It stores charge and passes changing signals.'],
    polcap: ['Polarised capacitor', 'Two straight plates with a + beside one: it must be connected the right way round. American diagrams curve the other plate.'],
    cell: ['Cell', 'A long thin line (positive) and a short thick line (negative).'],
    battery: ['Battery', 'Two or more cells in series, drawn as alternating long and short lines.'],
    switch: ['Switch', 'A hinged blade bridging a gap between two contacts: it makes or breaks the circuit.'],
    push: ['Push switch', 'Contacts closed by a pressed plunger above them; it returns by a spring when released.'],
    relay: ['Relay', 'A coil (the rectangle) joined by a dashed line to a switch it operates: a small current switches a separate circuit.'],
    diode: ['Diode', 'A triangle pointing the way the conventional current flows, with a bar at its tip. It conducts one way only.'],
    led: ['Light-emitting diode (LED)', 'A diode with two arrows pointing away from it: it gives out light.'],
    npn: ['NPN transistor', 'A circle with a base bar and angled collector and emitter. The emitter arrow points out, away from the base.'],
    pnp: ['PNP transistor', 'The same as NPN, but the emitter arrow points in towards the base.'],
    opamp: ['Operational amplifier', 'A triangle with two inputs on the flat side, inverting (−) above and non-inverting (+) below, and one output at the point.'],
    ldr: ['Light-dependent resistor (LDR)', 'A resistor with two arrows pointing at it: light falling on it changes its resistance.'],
    thermistor: ['Thermistor', 'A resistor with a diagonal line through it ending in a foot: its resistance changes with temperature.'],
    mic: ['Microphone', 'A circle with a short bar inside, at the side where sound arrives.'],
    lamp: ['Lamp', 'A circle with a cross inside.'],
    motor: ['Motor', 'A circle containing the letter M.'],
    buzzer: ['Buzzer', 'A half-circle with both leads meeting its curved side and the flat side facing away; it gives a single fixed tone. The bell has its leads on the flat side instead.'],
    speaker: ['Loudspeaker', 'A small rectangle with a flared cone, like a horn; both leads go into the rectangle.']
  };
  var DESCS = {
    resistor: 'A plain empty rectangle in the middle of a straight horizontal wire.',
    variable: 'A rectangle on a horizontal wire with a long diagonal arrow crossing it from lower left to upper right.',
    pot: 'A rectangle on a wire, with an upward arrow touching its underside, its stem bending into a second wire.',
    capacitor: 'Two short parallel vertical bars with a narrow gap between them, a wire running to each.',
    polcap: 'Two short parallel vertical bars with a narrow gap between them, and a small plus sign at the upper left.',
    cell: 'A long thin vertical line beside a short thick one, wires either side, and a small plus sign.',
    battery: 'Four vertical lines in a row, alternating long thin and short thick, long first, with a plus sign.',
    switch: 'A wire with a gap between two dots, and an angled blade from the left dot not reaching the right.',
    push: 'Two dots with a gap in a wire, and above them a flat bar with a stem and cap.',
    relay: 'A rectangle with wires above and below, a dashed line to a separate pair of dots with an angled blade.',
    diode: 'A triangle pointing right with a vertical bar at its tip, on a horizontal wire.',
    led: 'A triangle pointing right with a bar at its tip, and two small arrows above it pointing up and right.',
    npn: 'A circle with a bar at left, two angled lines to the right, the lower with an arrowhead pointing away.',
    pnp: 'A circle with a bar at left, two angled lines right, the lower with an arrowhead pointing towards the bar.',
    opamp: 'A triangle pointing right, two wires into its flat side marked minus and plus, one wire out of the point.',
    ldr: 'A rectangle on a wire with two small arrows above its left side pointing diagonally down towards it.',
    thermistor: 'A rectangle on a wire crossed by a rising diagonal line that starts from a short foot at lower left.',
    mic: 'A circle on a horizontal wire with a short thick vertical bar inside, near its left edge.',
    lamp: 'A circle on a horizontal wire with a diagonal cross inside it.',
    motor: 'A circle on a horizontal wire with the capital letter M in the middle.',
    buzzer: 'A half-circle with its flat edge on top, and two wires rising from below to touch its curved side.',
    speaker: 'A small rectangle with two wires entering its left side and a four-sided flare widening to the right.'
  };
  function drillItems(keys) { return keys.map(function (k) { return { name: HINTS[k][0], svg: symPic(k), desc: DESCS[k], hint: HINTS[k][1] }; }); }
  W.register('symbol-drill', 'Circuit symbol drill', function (body) {
    W.drill(body, {
      intro: 'Recognise the symbol for each component, then try it the other way round, picking the symbol for a name. These are the IEC (UK and European) shapes: the resistor is a rectangle.',
      mode: 'both', question: 'Which component is this symbol?', reverseQuestion: 'Which symbol is the',
      items: drillItems(['resistor', 'variable', 'pot', 'capacitor', 'polcap', 'cell', 'battery', 'switch', 'push', 'relay', 'diode', 'led', 'npn', 'pnp', 'opamp']),
      source: 'Symbols after IEC 60617 / BS EN 60617, as used in UK and European circuit diagrams.'
    });
  });
  W.register('io-symbol-drill', 'Input and output symbols', function (body) {
    W.drill(body, {
      intro: 'The input and output devices have symbols too. Two of them, the LDR and the LED, are told apart from a resistor and a diode by their arrows: arrows pointing in mean light is detected, arrows pointing out mean light is given out.',
      mode: 'both', question: 'Which device is this symbol?', reverseQuestion: 'Which symbol is the',
      items: drillItems(['push', 'ldr', 'thermistor', 'mic', 'led', 'lamp', 'motor', 'buzzer', 'speaker']),
      source: 'Symbols after IEC 60617 / BS EN 60617.'
    });
  });

  // ------------------------------------------------------------------ sorters and matchers
  W.register('block-sorter', 'Input, process or output?', function (body) {
    W.sorter(body, {
      intro: 'Place each component in the stage of an electronic system where it does its main job.',
      shuffle: true,
      categories: [{ key: 'in', label: 'Input' }, { key: 'pr', label: 'Process' }, { key: 'out', label: 'Output' }],
      items: [
        { text: 'A passive infrared (PIR) sensor', cat: 'in', why: 'It detects the movement of a warm body and makes a signal.' },
        { text: 'A microcontroller running a program', cat: 'pr', why: 'It reads the inputs and decides what the outputs should do.' },
        { text: 'A loudspeaker', cat: 'out', why: 'It turns the processed signal into sound.' },
        { text: 'A microphone', cat: 'in', why: 'It turns sound into an electrical signal.' },
        { text: 'An op-amp amplifying a thermistor signal', cat: 'pr', why: 'Signal conditioning is a process stage: it changes the size of the signal.' },
        { text: 'A motor', cat: 'out', why: 'It turns the processed signal into movement.' },
        { text: 'A reed switch on a window frame', cat: 'in', why: 'A magnet moving away opens it, which tells the system the window has opened.' },
        { text: 'A logic gate', cat: 'pr', why: 'It decides an output from its inputs by a fixed rule.' },
        { text: 'An LCD', cat: 'out', why: 'It shows the result to the user.' }
      ],
      source: 'Stages as in A3.4.1; examples chosen for this book.'
    });
  });
  W.register('analogue-digital-sorter', 'Analogue or digital?', function (body) {
    W.sorter(body, {
      intro: 'Is the signal continuously variable, or are there only separate fixed values?',
      shuffle: true,
      categories: [{ key: 'an', label: 'Analogue' }, { key: 'dg', label: 'Digital' }],
      items: [
        { text: 'The voltage from a microphone', cat: 'an', why: 'It follows the sound pressure continuously.' },
        { text: 'A push button read by a microcontroller as HIGH or LOW', cat: 'dg', why: 'Two levels only.' },
        { text: 'The needle of a speedometer', cat: 'an', why: 'It can rest at any position.' },
        { text: 'The pattern of ones and zeros stored on an SD card', cat: 'dg', why: 'Discrete values, so it can be copied exactly.' },
        { text: 'The voltage across a thermistor as the room warms', cat: 'an', why: 'It changes smoothly with the temperature.' },
        { text: 'The on/off signal that switches a traffic light', cat: 'dg', why: 'Two states, on or off.' },
        { text: 'A sine wave from a signal generator', cat: 'an', why: 'Continuously changing, with any value between its peaks.' },
        { text: 'A 10-bit value from an ADC', cat: 'dg', why: 'A number made of ten bits: one of 1,024 separate values.' }
      ],
      source: 'Definitions from A3.4.3.'
    });
  });
  W.register('loop-sorter', 'Open or closed loop?', function (body) {
    W.sorter(body, {
      intro: 'Does the system measure its own output and use that measurement to correct itself?',
      shuffle: true,
      categories: [{ key: 'open', label: 'Open loop' }, { key: 'closed', label: 'Closed loop' }],
      items: [
        { text: 'A toaster that browns for the time set on its dial', cat: 'open', why: 'It never checks how brown the bread is.' },
        { text: 'A room thermostat switching the boiler', cat: 'closed', why: 'It measures the room temperature, which is the result of its own output.' },
        { text: 'Cruise control holding 100 km/h up and down hills', cat: 'closed', why: 'A speed sensor feeds back the result and the throttle is corrected.' },
        { text: 'A basic microwave running for a set time', cat: 'open', why: 'The timer does not know whether the food is hot.' },
        { text: 'A manually set lamp dimmer', cat: 'open', why: 'It does not measure the light it produces.' },
        { text: 'Camera autofocus', cat: 'closed', why: 'It measures sharpness and moves the lens until the error is small.' },
        { text: 'A washing machine that always runs a 40-minute wash, however dirty the load', cat: 'open', why: 'The programme does not respond to the result.' },
        { text: 'An oven with a temperature probe controlling its element', cat: 'closed', why: 'The probe feeds the result back to the controller.' }
      ],
      source: 'Definitions from A3.4.11.'
    });
  });
  W.register('active-passive-sorter', 'Passive or active?', function (body) {
    W.sorter(body, {
      intro: 'A passive component cannot add energy or amplify a signal; an active component uses one current to control another.',
      shuffle: true,
      categories: [{ key: 'pa', label: 'Passive' }, { key: 'ac', label: 'Active' }],
      items: [
        { text: 'A fixed resistor', cat: 'pa', why: 'It only opposes current.' },
        { text: 'An NPN transistor', cat: 'ac', why: 'A small base current controls a much larger collector current.' },
        { text: 'A capacitor', cat: 'pa', why: 'It stores and releases charge; it cannot amplify.' },
        { text: 'A diode', cat: 'ac', why: 'A semiconductor device that steers current, grouped with the active components in the guide.' },
        { text: 'A potentiometer', cat: 'pa', why: 'A resistor whose value is set by a wiper.' },
        { text: 'A relay', cat: 'pa', why: 'A coil operating a mechanical switch: it switches but cannot amplify a signal, so the guide groups it with the passive components.' },
        { text: 'An LED', cat: 'ac', why: 'A diode that gives out light when it conducts.' },
        { text: 'A switch', cat: 'pa', why: 'It makes or breaks a connection and adds no energy.' }
      ],
      source: 'Grouping as in A3.4.6.'
    });
  });
  W.register('component-matcher', 'Which component?', function (body) {
    function opt(t, ok, why) { return { text: t, ok: !!ok, why: why }; }
    W.matcher(body, {
      intro: 'Choose the component with the right purpose for each job, and read why the others do not fit.',
      shuffle: true,
      scenarios: [
        { prompt: 'A red LED must run from a 5 V supply without burning out. What goes in series with it?', options: [
          opt('A fixed resistor', true, 'A resistor limits the current to a safe value.'), opt('A capacitor', false, 'A capacitor blocks a steady current rather than limiting it.'),
          opt('A second LED in parallel', false, 'That shares the current but does not limit it.'), opt('A relay', false, 'A relay is a switch; it does not limit current.')] },
        { prompt: 'A microcontroller pin can supply 20 mA, but a small motor needs 400 mA. What lets the pin switch the motor?', options: [
          opt('A transistor', true, 'A small base current controls a much larger collector current, so it acts as a switch.'), opt('A fixed resistor', false, 'A resistor only reduces current; it cannot supply more.'),
          opt('A capacitor', false, 'A capacitor cannot switch a load on and off.'), opt('A diode', false, 'A diode passes current one way; it cannot control a larger current.')] },
        { prompt: 'A radio needs a volume knob that changes the signal level smoothly. Which component?', options: [
          opt('A variable resistor (potentiometer)', true, 'Turning the knob moves a wiper and changes the resistance.'), opt('A fixed resistor', false, 'Its value cannot be changed.'),
          opt('A diode', false, 'A diode has no adjustable setting.'), opt('A push switch', false, 'It only makes or breaks the circuit.')] },
        { prompt: 'A power supply has ripples on its DC output that must be smoothed. Which component stores charge and releases it between the ripples?', options: [
          opt('A capacitor', true, 'It stores charge and releases it, evening out the voltage.'), opt('A diode', false, 'It can rectify AC but does not smooth by itself.'),
          opt('A transistor', false, 'It switches or amplifies; it does not store charge.'), opt('A fixed resistor', false, 'It only opposes current.')] },
        { prompt: 'A 5 V control circuit must switch a 230 V mains heater with the two circuits kept electrically separate. Which component?', options: [
          opt('A relay', true, 'A coil in the low-voltage circuit closes contacts in the mains circuit, and the two stay separate.'), opt('A diode', false, 'A diode does not isolate or switch.'),
          opt('A capacitor', false, 'It cannot switch a load.'), opt('A potentiometer', false, 'It adjusts a signal; it does not switch a heater.')] },
        { prompt: 'A battery-powered product could be damaged if the user fits the battery the wrong way round. Which component, placed in series with the supply, protects it?', options: [
          opt('A diode', true, 'It conducts one way only, so a reversed battery cannot drive current through the circuit.'), opt('A capacitor', false, 'It would not block a reversed supply.'),
          opt('A potentiometer', false, 'It adjusts resistance; it cannot block reverse current.'), opt('A buzzer', false, 'It is an output, not a protection.')] }
      ],
      source: 'Purposes as in A3.4.6.'
    });
  });
  W.register('multiplier-practice', 'SI multipliers', function (body) {
    function o(t, ok) { return { text: t, ok: !!ok }; }
    W.matcher(body, {
      intro: 'Convert each value to the base unit or to the unit asked. Remember: p, n, µ, m are below 1; k, M, G, T are above.',
      shuffle: true, shuffleOptions: true,
      scenarios: [
        { prompt: 'A resistor is marked 4.7 kΩ. In ohms this is:', why: 'kilo is 10³, so 4.7 × 1,000 = 4,700 Ω.', options: [o('4,700 Ω', true), o('470 Ω'), o('4,700,000 Ω'), o('0.0047 Ω')] },
        { prompt: 'A capacitor is marked 100 nF. In farads this is:', why: 'nano is 10⁻⁹, so 100 × 10⁻⁹ = 10⁻⁷ F.', options: [o('1 × 10⁻⁷ F', true), o('1 × 10⁻⁶ F'), o('1 × 10⁻⁹ F'), o('1 × 10⁻¹¹ F')] },
        { prompt: 'An LED draws 20 mA. In amperes this is:', why: 'milli is 10⁻³, so 20 × 0.001 = 0.02 A.', options: [o('0.02 A', true), o('0.2 A'), o('0.002 A'), o('20,000 A')] },
        { prompt: 'A microcontroller has a 16 MHz clock. How many ticks per second?', why: 'mega is 10⁶, so 16 × 1,000,000 = 16,000,000 ticks per second.', options: [o('16,000,000', true), o('16,000'), o('16,000,000,000'), o('160,000')] },
        { prompt: 'A sensor output is 10 µA. In milliamperes this is:', why: '10 µA = 10 × 10⁻⁶ A = 0.00001 A = 0.01 mA.', options: [o('0.01 mA', true), o('10 mA'), o('0.1 mA'), o('0.001 mA')] },
        { prompt: 'A Wi-Fi radio works at 2.4 GHz. In hertz this is:', why: 'giga is 10⁹, so 2.4 × 10⁹ = 2,400,000,000 Hz.', options: [o('2,400,000,000 Hz', true), o('2,400,000 Hz'), o('2,400 Hz'), o('2.4 × 10¹² Hz')] },
        { prompt: 'A 47 pF capacitor is how many farads?', why: 'pico is 10⁻¹², so 47 pF = 47 × 10⁻¹² F = 4.7 × 10⁻¹¹ F.', options: [o('4.7 × 10⁻¹¹ F', true), o('4.7 × 10⁻⁸ F'), o('4.7 × 10⁻¹³ F'), o('4.7 × 10⁻⁶ F')] }
      ],
      source: 'The eight prefixes named in A3.4.4.'
    });
  });

  // ------------------------------------------------------------------ Ohm's law calculator with SI prefixes
  function siFmt(v, unit) {
    if (!isFinite(v)) return '–';
    if (v === 0) return '0 ' + unit;
    var P = [[1e12, 'T'], [1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']];
    for (var i = 0; i < P.length; i++) if (Math.abs(v) >= P[i][0] * 0.9995) return sig(v / P[i][0], 3) + ' ' + P[i][1] + unit;
    return sig(v / 1e-12, 3) + ' p' + unit;
  }
  W.register('ohms-law', 'V, I, R and P', function (body) {
    W.calculator(body, {
      intro: 'Give a voltage and a resistance; the tool finds the current and the power and writes the answer with the right SI prefix. The values in the presets are typical examples.',
      inputs: [
        { key: 'V', type: 'number', label: 'Voltage', unit: 'V', value: 5, min: 0, step: 0.1 },
        { key: 'R', type: 'number', label: 'Resistance', unit: 'Ω', value: 220, min: 0.001, step: 1 }
      ],
      presets: [
        { label: '5 V USB, 220 Ω', values: { V: 5, R: 220 } },
        { label: '9 V battery, 4.7 kΩ', values: { V: 9, R: 4700 } },
        { label: '3.3 V, 330 Ω', values: { V: 3.3, R: 330 } },
        { label: 'Mains kettle, 23 Ω', values: { V: 230, R: 23 } }
      ],
      formula: function (v) { return 'V = IR, so I = V ÷ R = ' + sig(v.V, 3) + ' ÷ ' + sig(v.R, 3) + '; then P = VI'; },
      compute: function (v) {
        if (!(v.R > 0) || !(v.V >= 0)) return [{ label: '', value: 'Enter a voltage and a resistance above zero.' }];
        var I = v.V / v.R, P = v.V * I;
        return [{ label: 'Current I =', value: siFmt(I, 'A'), note: '(' + sig(v.V, 3) + ' ÷ ' + sig(v.R, 3) + ' = ' + sig(I, 3) + ' A)' },
                { label: 'Power P = V × I =', value: siFmt(P, 'W'), note: '(' + sig(v.V, 3) + ' × ' + sig(I, 3) + ' = ' + sig(P, 3) + ' W)' }];
      },
      source: 'V = IR and P = VI, as used in A3.4.4. Applying them to series and parallel circuits is B3.4 content. The mains kettle (about 2.3 kW at 230 V) is an example value.'
    });
  });

  // ------------------------------------------------------------------ logic gates
  W.register('logic-gates', 'Logic gates', function (body) {
    var visited = {};
    W.sliderChart(body, {
      intro: 'Choose a gate and click its inputs between 0 and 1. The truth table fills in as you try each combination, so see if you can complete all four rows.',
      height: 170, controlsFirst: false,
      ariaLabel: 'A logic gate with its input and output wires coloured by their state',
      params: [
        { key: 'g', type: 'choice', label: 'Gate', value: 'and', options: [['and', 'AND'], ['or', 'OR'], ['not', 'NOT'], ['nand', 'NAND'], ['nor', 'NOR'], ['xor', 'XOR']] },
        { key: 'a', type: 'choice', label: 'Input A', value: '0', options: [['0', 'A = 0'], ['1', 'A = 1']] },
        { key: 'b', type: 'choice', label: 'Input B', value: '0', options: [['0', 'B = 0'], ['1', 'B = 1']] }
      ],
      draw: function (root, v, o) {
        var a = Number(v.a), b = Number(v.b);
        root.innerHTML = '<g transform="translate(' + r1((o.w - 240) / 2) + ',0) scale(2)">' + gateSvg(v.g, a, b, true) + '</g>';
      },
      readout: function (v) {
        var g = GATES[v.g], a = Number(v.a), b = Number(v.b), q = g.f(a, b);
        visited[v.g] = visited[v.g] || {};
        visited[v.g][g.one ? a : a + '' + b] = true;
        var rows = g.one ? [[0], [1]] : [[0, 0], [0, 1], [1, 0], [1, 1]];
        var h = '<p>Wires carrying 1 are coloured. <strong>' + g.name + ': ' + (g.one ? 'NOT ' + a : a + ' ' + g.name + ' ' + b) + ' = ' + q + '</strong></p>';
        h += '<table class="w-table"><thead><tr><th class="num">A</th>' + (g.one ? '' : '<th class="num">B</th>') + '<th class="num">Q</th></tr></thead><tbody>';
        var done = 0;
        rows.forEach(function (r) {
          var key = g.one ? String(r[0]) : r[0] + '' + r[1], seen = visited[v.g][key], cur = g.one ? a === r[0] : (a === r[0] && b === r[1]);
          if (seen) done++;
          h += '<tr' + (cur ? ' style="font-weight:700"' : '') + '><td class="num">' + r[0] + '</td>' + (g.one ? '' : '<td class="num">' + r[1] + '</td>') + '<td class="num">' + (seen ? g.f(r[0], r[1]) : '?') + '</td></tr>';
        });
        h += '</tbody></table><p class="w-result-note">' + (done === rows.length ? 'Truth table complete.' : done + ' of ' + rows.length + ' rows found.') + ' ' + ({
          and: 'AND is 1 only when every input is 1.', or: 'OR is 1 when at least one input is 1.', not: 'NOT inverts its input.',
          nand: 'NAND is AND followed by NOT: 0 only when every input is 1.', nor: 'NOR is OR followed by NOT: 1 only when every input is 0.', xor: 'XOR is 1 only when the inputs differ.' })[v.g] + '</p>';
        return h;
      },
      source: 'Gate rules from A3.4.5; shapes are the common distinctive-shape symbols.'
    });
  });

  // ------------------------------------------------------------------ signal viewer
  W.register('signal-viewer', 'Analogue signal and its digital copy', function (body) {
    W.sliderChart(body, {
      intro: 'The smooth line is an analogue signal between 0 and 5 V. A digital system measures it at regular moments (samples) and stores each as a whole number of steps. Raise the number of bits and the number of samples and watch the digital copy approach the original. The 5 V range is an example value.',
      height: function (w) { return w < 480 ? 230 : 250; },
      ariaLabel: 'An analogue sine wave and its stepped digital copy',
      params: [
        { key: 'bits', label: 'Resolution', unit: 'bits', min: 1, max: 8, step: 1, value: 3 },
        { key: 'n', label: 'Samples per cycle', min: 4, max: 40, step: 1, value: 12 }
      ],
      draw: function (root, v, o) {
        var ch = W.chart(root, { width: o.w, height: o.h, x0: 0, x1: 2, y0: 0, y1: 5, xTicks: [0, 1, 2], yTicks: [0, 1, 2, 3, 4, 5], padL: 36, padB: 30, xLabel: 'Time (cycles)', yLabel: 'Volts' });
        var levels = Math.pow(2, v.bits), step = 5 / levels, pts = [], i;
        function an(t) { return 2.5 + 2.5 * Math.sin(2 * Math.PI * t); }
        for (i = 0; i <= 200; i++) { var t = i / 100; pts.push(ch.sx(t).toFixed(1) + ',' + ch.sy(an(t)).toFixed(1)); }
        var d = [], total = 2 * v.n;
        for (i = 0; i < total; i++) {
          var ts = i / v.n, q = (Math.min(levels - 1, Math.floor(an(ts) / step)) + 0.5) * step, x0 = ch.sx(ts), x1 = ch.sx((i + 1) / v.n);
          d.push(x0.toFixed(1) + ',' + ch.sy(q).toFixed(1)); d.push(x1.toFixed(1) + ',' + ch.sy(q).toFixed(1));
        }
        root.appendChild(W.svg('polyline', { points: d.join(' '), class: 'w-line-warm', fill: 'none' }));
        root.appendChild(W.svg('polyline', { points: pts.join(' '), class: 'w-line-accent', fill: 'none' }));
      },
      readout: function (v) {
        var levels = Math.pow(2, v.bits), step = 5 / levels;
        return '<p class="w-formula">levels = 2^' + v.bits + ' = ' + fmt(levels) + '; step = 5 V ÷ ' + fmt(levels) + ' = ' + siFmt(step, 'V') + '</p>' +
          '<p>Each sample is stored as the middle of one of ' + fmt(levels) + ' equal bands, so the largest error in any sample is half a step, about <strong>' + siFmt(step / 2, 'V') + '</strong>. With ' + v.n + ' samples per cycle, a 1 kHz signal would be sampled ' + v.n + ' thousand times a second. Too few samples lose the shape; too few bits lose the fine detail. Either way the analogue signal is always better described than the digital copy, but the digital copy can be stored and copied without further loss.</p>';
      },
      source: 'Idealised sampling and quantisation of a 0 to 5 V sine wave (A3.4.3 and A3.4.5): step = range ÷ 2^n, as in the chapter text for a 10-bit ADC.'
    });
  });

  // ------------------------------------------------------------------ night-light divider (A3.4.7 and A3.4.14)
  // LDR model: roughly 15 kOhm at 10 lux with R proportional to lux^-0.7, capped at 1 MOhm in the dark (typical small cadmium-sulphide cell).
  function ldrR(lux) { return Math.min(1e6, 15000 * Math.pow(10 / lux, 0.7)); }
  W.register('night-light', 'Night-light divider', function (body) {
    W.sliderChart(body, {
      intro: 'In the night-light circuit a fixed resistor and an LDR form a potential divider across 5 V, and the junction voltage drives the transistor’s base. Slide the light level and the fixed resistor and see when the junction passes about 0.7 V and the LED lights. The LDR values are typical for a small cell, not measured from a particular part.',
      height: function (w) { return w < 480 ? 240 : 260; },
      ariaLabel: 'Junction voltage against light level, with the 0.7 volt switching line',
      params: [
        { key: 'lx', label: 'Light level (log scale: 1 to 10,000 lux)', min: 0, max: 100, step: 1, value: 80 },
        { key: 'R1', type: 'choice', label: 'Fixed resistor', value: '100000', options: [['10000', '10 kΩ'], ['47000', '47 kΩ'], ['100000', '100 kΩ'], ['220000', '220 kΩ']] }
      ],
      draw: function (root, v, o) {
        var R1 = Number(v.R1), ch = W.chart(root, { width: o.w, height: o.h, x0: 0, x1: 4, y0: 0, y1: 5, xTicks: [0, 1, 2, 3, 4], yTicks: [0, 1, 2, 3, 4, 5], padL: 36, padB: 34, xLabel: 'Light (log10 of lux)', yLabel: 'Junction volts', yDp: 0 });
        var pts = [], i;
        for (i = 0; i <= 100; i++) { var lx = Math.pow(10, i / 25), R = ldrR(lx); pts.push(ch.sx(i / 25).toFixed(1) + ',' + ch.sy(5 * R / (R1 + R)).toFixed(1)); }
        root.appendChild(W.svg('line', { x1: ch.sx(0), x2: ch.sx(4), y1: ch.sy(0.7), y2: ch.sy(0.7), class: 'w-line-warm', 'stroke-dasharray': '6 4' }));
        W.text(root, ch.sx(4) - 4, ch.sy(0.7) - 6, '0.7 V: transistor switches on', 'w-text-small', 'end');
        root.appendChild(W.svg('polyline', { points: pts.join(' '), class: 'w-line-accent', fill: 'none' }));
        var cur = v.lx / 25, R = ldrR(Math.pow(10, cur)), vj = 5 * R / (R1 + R), on = vj > 0.7;
        root.appendChild(W.svg('circle', { cx: ch.sx(cur), cy: ch.sy(vj), r: 7, class: on ? 'w-solid-warm' : 'w-solid-muted' }));
      },
      readout: function (v) {
        var R1 = Number(v.R1), lux = Math.pow(10, v.lx / 25), R = ldrR(lux), vj = 5 * R / (R1 + R), on = vj > 0.7;
        return '<p>Light ' + sig(lux, 3) + ' lux. LDR resistance about <strong>' + siFmt(R, 'Ω') + '</strong>.</p>' +
          '<p class="w-formula">junction voltage = 5 V × R(LDR) ÷ (R1 + R(LDR)) = 5 × ' + sig(R, 3) + ' ÷ (' + sig(R1, 3) + ' + ' + sig(R, 3) + ') = ' + sig(vj, 3) + ' V</p>' +
          '<p class="w-result ' + (on ? 'is-right' : 'is-wrong') + '"><strong>' + (on ? 'LED on' : 'LED off') + '</strong> <span class="w-result-note">' + (on ? 'The junction is above about 0.7 V, so the transistor conducts and the LED lights.' : 'The junction is below about 0.7 V, so the transistor is off.') + '</span></p>';
      },
      source: 'Circuit from A3.4.14; B3.4 works divider calculations from V = IR and series resistance. LDR resistance is a typical-curve model (about 15 kΩ at 10 lux, falling as light rises, capped at 1 MΩ). Real parts differ.'
    });
  });

  // exposed so the figures can be generated from the same shapes (not used by the page)
  W.pics = W.pics || {};
  W.pics.a34 = { sym: symPic, gate: function (k) { return S('0 0 120 80', gateSvg(k, null, null, false)); }, HINTS: HINTS };
})();


/* ---- A4.1.js ---- */
/* A4.1 Manufacturing techniques: category sorter, "how was it made?" clues, process choice,
   break-even chart, injection moulding and shape-memory steppers, and sorters for each statement. */
(function () {
  'use strict';
  var W = window.DTW;
  var fmt = W.fmt;
  function o(t, ok, why) { return { text: t, ok: !!ok, why: why }; }

  // ---------------------------------------------------------------- A4.1.1 categories
  W.register('category-sorter', 'Which of the five categories?', function (body) {
    W.sorter(body, {
      intro: 'Ask what the process does to the material: add it, take it away, reshape it, connect parts, or treat the surface. The tool is not what decides the category.',
      shuffle: true,
      categories: [{ key: 'add', label: 'Additive' }, { key: 'sub', label: 'Subtractive' }, { key: 'form', label: 'Forming' }, { key: 'join', label: 'Joining' }, { key: 'fin', label: 'Finishing' }],
      items: [
        { text: 'Selective laser sintering of nylon powder', cat: 'add', why: 'The part is built up layer by layer from powder.' },
        { text: 'Milling a pocket in an aluminium block', cat: 'sub', why: 'Material is cut away and leaves as swarf.' },
        { text: 'Deep drawing a drinks-can body', cat: 'form', why: 'A fixed disc of metal is reshaped by a punch, with nothing added or removed.' },
        { text: 'Riveting two sheets together', cat: 'join', why: 'It connects two components into one assembly.' },
        { text: 'Anodising a torch body', cat: 'fin', why: 'It treats the surface of a part that is already shaped.' },
        { text: 'Laser cutting plywood', cat: 'sub', why: 'Material is burned away along a path.' },
        { text: 'Extruding a window frame section', cat: 'form', why: 'Heated material is forced through a die and reshaped; none is removed.' },
        { text: 'TIG welding two tubes of a bicycle frame', cat: 'join', why: 'The parts are fused into an assembly.' },
        { text: 'Injection moulding a bottle cap', cat: 'form', why: 'Molten plastic is forced into a mould and takes its shape.' },
        { text: 'Powder coating a garden gate', cat: 'fin', why: 'It protects and colours the surface.' },
        { text: 'Stereolithography of a dental model', cat: 'add', why: 'Liquid resin is cured one layer at a time.' },
        { text: 'Grinding a hardened chisel to an edge', cat: 'sub', why: 'Abrasive particles wear material away.' }
      ],
      source: 'Categories as defined in A4.1.1; the examples are chosen for this book.'
    });
  });

  // ---------------------------------------------------------------- A4.1.2 and A4.1.4 printing processes
  W.register('print-process-sorter', 'Which printing process?', function (body) {
    W.sorter(body, {
      intro: 'Each clue belongs to one of the four layer processes. Think about what the material is and how a layer is made.',
      shuffle: true,
      categories: [{ key: 'fdm', label: 'FDM' }, { key: 'sla', label: 'SLA' }, { key: 'sls', label: 'SLS' }, { key: 'lom', label: 'LOM' }],
      items: [
        { text: 'Plastic filament is melted in a heated nozzle and drawn onto a plate', cat: 'fdm', why: 'This is material extrusion.' },
        { text: 'Ultraviolet light cures liquid resin where it strikes', cat: 'sla', why: 'The material is a photopolymer.' },
        { text: 'The unfused powder around the part supports it, so no supports are needed', cat: 'sls', why: 'The powder bed carries every overhang.' },
        { text: 'A sheet is bonded on, then a laser cuts the outline of the layer', cat: 'lom', why: 'The layers are sheets, not liquid or powder.' },
        { text: 'The part comes out wet and must be washed and post-cured', cat: 'sla', why: 'Uncured resin is washed off and the part is hardened under UV.' },
        { text: 'Overhangs need supports drawn in the same melted filament, broken away once the plastic has cooled', cat: 'fdm', why: 'Molten filament cannot hang in the air. (SLA parts have supports too, but they are cured resin, snapped off after washing.)' },
        { text: 'Waste around the outline is cross-hatched and picked away by hand', cat: 'lom', why: 'Decutting the waste is the slow step.' },
        { text: 'Parts can be nested throughout the build volume and printed already assembled', cat: 'sls', why: 'No supports are needed, so parts can sit inside each other.' }
      ],
      source: 'Process descriptions from A4.1.2 and A4.1.4.'
    });
  });

  // ---------------------------------------------------------------- A4.1.5 and A4.1.6 dimensions
  W.register('dimension-sorter', '4D, 5D or neither?', function (body) {
    W.sorter(body, {
      intro: 'The fourth dimension in 4D printing is time. The dimensions in 5D printing are axes of movement. The third group is for things that sound similar but are not.',
      shuffle: true,
      categories: [{ key: '4d', label: '4D printing' }, { key: '5d', label: '5D printing' }, { key: 'no', label: 'Neither' }],
      items: [
        { text: 'A flat printed strip folds itself into a cube when put in water', cat: '4d', why: 'It changes shape after printing in response to a stimulus.' },
        { text: 'A print head that can tilt and rotate so material follows a curved path', cat: '5d', why: 'Two rotational axes are added to X, Y and Z.' },
        { text: 'A stent that is squeezed small and expands at body temperature', cat: '4d', why: 'A shape-memory polymer recovers its printed shape when warmed.' },
        { text: 'A bracket whose material is laid along its load lines, with few layer interfaces', cat: '5d', why: 'Following the load with the toolpath is the point of five-axis printing.' },
        { text: 'The adidas Futurecraft 4D midsole', cat: 'no', why: 'Its 4D is a product name; the lattice is printed by a continuous resin process.' },
        { text: 'A printed panel that opens its vents as the air gets damper', cat: '4d', why: 'A hydrogel swells with water: the material is the mechanism.' },
        { text: 'A curved tube printed with the filament running round the bend', cat: '5d', why: 'Tilting the head lets paths follow the shape.' },
        { text: 'A printer with four motors for four extruders', cat: 'no', why: 'More extruders or materials do not make a dimension.' }
      ],
      source: 'Definitions from A4.1.5 and A4.1.6.'
    });
  });

  // ---------------------------------------------------------------- A4.1.7 subtractive
  W.register('subtractive-sorter', 'Cutting, turning, milling or abrading?', function (body) {
    W.sorter(body, {
      intro: 'In turning the workpiece rotates; in milling the cutter does. Cutting uses a hard edge, abrading uses hard particles.',
      shuffle: true,
      categories: [{ key: 'cut', label: 'Cutting' }, { key: 'turn', label: 'Turning' }, { key: 'mill', label: 'Milling' }, { key: 'abr', label: 'Abrading' }],
      items: [
        { text: 'A steel shaft spins in a lathe while a fixed tool is fed along it', cat: 'turn', why: 'The workpiece rotates against a fixed tool.' },
        { text: 'A rotating multi-toothed cutter moves across a clamped block to cut a slot', cat: 'mill', why: 'The workpiece is clamped and the cutter turns.' },
        { text: 'Sanding a timber shelf', cat: 'abr', why: 'Hard particles wear material away.' },
        { text: 'Drilling a round hole through a plate', cat: 'cut', why: 'A rotating two-edged tool bores the hole.' },
        { text: 'Making a wooden bowl on a lathe', cat: 'turn', why: 'Every surface is a surface of revolution.' },
        { text: 'A ball-nosed cutter shaping a 3D surface on a CNC machine', cat: 'mill', why: 'This is three- or five-axis milling.' },
        { text: 'Grinding a hardened tool on a wheel', cat: 'abr', why: 'Hardened steel is too hard for ordinary cutting tools, so it is ground.' },
        { text: 'Sawing a plank to length', cat: 'cut', why: 'A hard edge is driven through the material.' }
      ],
      source: 'Terms as used in A4.1.7.'
    });
  });

  // ---------------------------------------------------------------- A4.1.8 how was it made
  W.register('how-was-it-made', 'How was it made?', function (body) {
    W.matcher(body, {
      intro: 'Read the evidence on each object and decide how it was made. The marks a process leaves are the quickest clue.',
      shuffle: true, shuffleOptions: true,
      scenarios: [
        { prompt: 'A plastic stacking chair has a faint line round its edge, small round marks on the underside and thin ribs under the seat.', options: [
          o('Injection moulded', true, 'A parting line, ejector-pin marks and ribs are the signs of injection moulding.'), o('Vacuum formed', false, 'A vacuum-formed part is a single sheet and has no ribs or ejector marks.'), o('Rotationally moulded', false, 'That gives hollow, seamless walls with no ribs.'), o('Printed in FDM', false, 'That would show layer lines across the surface.')] },
        { prompt: 'A shampoo bottle has a seam down each side and a pinched seam under its base. Its wall is thin.', options: [
          o('Blow moulded', true, 'The pinched base and side seams come from the split mould closing on the tube.'), o('Injection moulded', false, 'A closed hollow cannot be injection moulded in one piece.'), o('Press formed', false, 'That is for sheet metal and moulding compounds.'), o('Extruded', false, 'Extrusion gives a constant section, not a closed bottle.')] },
        { prompt: 'A water tank is seamless, hollow, thick-walled and slightly soft in detail. About 300 are made a year.', options: [
          o('Rotationally moulded', true, 'Large, thick-walled, seamless hollow parts in small numbers are the rotational moulding case.'), o('Blow moulded', false, 'Blow moulding is for thin walls and high volumes.'), o('Vacuum formed', false, 'That makes open shapes from sheet.'), o('Die cast', false, 'Die casting is for metal and small solid parts.')] },
        { prompt: 'A yoghurt pot is thin and open, thinner at the corners, with a flange trimmed around the top edge.', options: [
          o('Vacuum formed', true, 'A heated sheet drawn onto a mould thins where it stretches and then needs trimming.'), o('Blow moulded', false, 'There would be a base seam and a narrow neck.'), o('Sand cast', false, 'That is for metal.'), o('Turned on a lathe', false, 'A lathe cannot make a thin-walled open pot from sheet.')] },
        { prompt: 'A window frame has the same hollow cross-section all along its length and is cut to length at the ends.', options: [
          o('Extruded', true, 'A shaped die gives a constant section of any length.'), o('Injection moulded', false, 'A long constant section does not need a closed mould.'), o('Milled from solid', false, 'It would waste almost all the material.'), o('Sand cast', false, 'Sand cast surfaces are rough and the section would not be so regular.')] },
        { prompt: 'A steel shaft carries a spiral tool track along its length and a screw thread at one end.', options: [
          o('Turned on a lathe', true, 'A rotating workpiece against a fixed tool gives cylinders, tapers and threads.'), o('Milled on a clamped table', false, 'Milling gives flats, slots and pockets, not a surface of revolution.'), o('Die cast', false, 'Die-cast surfaces do not show tool tracks.'), o('Printed by SLA', false, 'SLA prints resin, not steel shafts.')] },
        { prompt: 'A printed housing shows parallel lines in steps across its curved surface, and breaks easily across them.', options: [
          o('FDM printed', true, 'Visible layer lines and weakness between the layers are the marks of material extrusion.'), o('Injection moulded', false, 'A moulded part has no layer lines and is isotropic.'), o('Vacuum formed', false, 'That is a single stretched sheet.'), o('Rotationally moulded', false, 'That surface is smooth and the walls are uniform.')] },
        { prompt: 'An engine block has a rough, sand-textured outside, with a few faces machined flat.', options: [
          o('Sand cast', true, 'The sand mould leaves the texture and critical faces are machined afterwards.'), o('Extruded', false, 'An extrusion would not form a complex hollow shape.'), o('Blow moulded', false, 'That is for plastic bottles.'), o('Laser cut', false, 'Laser cutting makes flat profiles from sheet.')] }
      ],
      source: 'Evidence marks as described in A4.1.8 and A4.1.11.'
    });
  });

  // ---------------------------------------------------------------- A4.1.8 choosing a forming process
  W.register('process-chooser', 'Choosing a forming process', function (body) {
    W.matcher(body, {
      intro: 'Use the rules from the end of A4.1.8: shape first, then material, then volume. The products and quantities here are examples.',
      shuffle: true, shuffleOptions: true,
      scenarios: [
        { prompt: 'A drinks bottle in PET, a thin-walled hollow shape, five million a year.', options: [
          o('Blow moulding', true, 'Thin-walled and hollow, usually small, in high volume.'), o('Rotational moulding', false, 'It suits large, thick-walled parts in small numbers.'), o('Vacuum forming', false, 'It cannot make a closed hollow.'), o('Extrusion', false, 'Extrusion gives a constant section.')] },
        { prompt: 'A kayak in polyethylene, large, hollow and thick-walled, 800 a year.', options: [
          o('Rotational moulding', true, 'Cheap low-pressure moulds suit the volume and the walls come out thick and seamless.'), o('Blow moulding', false, 'The walls would be thin and the volume too small for the tool.'), o('Injection moulding', false, 'A mould for a hull would cost a fortune and cannot form a closed hollow.'), o('Bending', false, 'Bending is for sheet and tube.')] },
        { prompt: 'A phone case with fine detail in polycarbonate, one million a year.', options: [
          o('Injection moulding', true, 'A solid, detailed plastic part in high volume repays the mould.'), o('Vacuum forming', false, 'It gives thin, simple shapes with no fine detail.'), o('Rotational moulding', false, 'It makes large hollow parts.'), o('Sand casting', false, 'That is for metal.')] },
        { prompt: 'A drinks-can body in aluminium, billions a year.', options: [
          o('Press forming (deep drawing)', true, 'A thin-walled metal cup in enormous volume is the press forming case.'), o('Vacuum forming', false, 'That is for plastic sheet.'), o('Rotational moulding', false, 'That is for plastic powder.'), o('Extrusion', false, 'A can is not a constant section.')] },
        { prompt: 'Aluminium heat sinks with parallel fins, cut to different lengths.', options: [
          o('Extrusion', true, 'A long, constant section is extruded and cut to length.'), o('Blow moulding', false, 'Not a hollow bottle shape.'), o('Injection moulding', false, 'A plastic process; heat sinks need aluminium for its conductivity.'), o('Vacuum forming', false, 'It works on plastic sheet.')] },
        { prompt: 'A one-off bell in bronze.', options: [
          o('Sand casting', true, 'A single-use sand mould is cheap for one or a few.'), o('Die casting', false, 'A steel die costs far more than one bell justifies.'), o('Deep drawing', false, 'Bronze would not be drawn into a bell shape.'), o('Blow moulding', false, 'That is for plastics and glass.')] }
      ],
      source: 'Rules from A4.1.8. Quantities are examples.'
    });
  });

  // ---------------------------------------------------------------- A4.1.3 and A4.1.4 break-even
  W.register('break-even', 'Tooling and break-even', function (body) {
    W.sliderChart(body, {
      intro: 'A mould costs a lot before the first part but each part is cheap. A printed part costs the same whether one or a thousand are made. Change the costs and see where the lines cross. The values are the example figures from the teacher’s notes, not quotations.',
      height: function (w) { return w < 480 ? 250 : 280; },
      ariaLabel: 'Total cost against number of parts for injection moulding and 3D printing, with the break-even marked where they cross',
      params: [
        { key: 'tool', label: 'Mould cost (£)', min: 2000, max: 60000, step: 1000, value: 20000 },
        { key: 'mu', label: 'Moulded part cost (£)', min: 0.2, max: 3, step: 0.1, value: 0.6, dp: 1 },
        { key: 'pu', label: 'Printed part cost (£)', min: 3, max: 20, step: 1, value: 9 }
      ],
      draw: function (root, v, o2) {
        var d = v.pu - v.mu, be = d > 0 ? v.tool / d : Infinity;
        var xmax = isFinite(be) ? Math.max(1000, Math.ceil(be * 1.6 / 500) * 500) : 5000;
        var ymax = Math.max(v.tool + v.mu * xmax, v.pu * xmax), step = Math.pow(10, Math.floor(Math.log(ymax / 4) / Math.LN10));
        var ty = Math.ceil(ymax / (step * 2)) * step * 2, yt = [], k;
        for (k = 0; k <= 4; k++) yt.push(ty / 4 * k);
        var ch = W.chart(root, { width: o2.w, height: o2.h, x0: 0, x1: xmax, y0: 0, y1: ty, xTicks: [0, xmax / 2, xmax], yTicks: yt, padL: 58, padR: 26, padB: 34, xLabel: 'Number of parts', yLabel: 'Total cost (£)' });
        root.appendChild(W.svg('line', { x1: ch.sx(0), y1: ch.sy(v.tool), x2: ch.sx(xmax), y2: ch.sy(v.tool + v.mu * xmax), class: 'w-line-warm' }));
        root.appendChild(W.svg('line', { x1: ch.sx(0), y1: ch.sy(0), x2: ch.sx(xmax), y2: ch.sy(v.pu * xmax), class: 'w-line-accent' }));
        W.text(root, ch.sx(xmax) - 4, ch.sy(v.tool + v.mu * xmax) - 8, 'Moulded', 'w-text-small', 'end');
        W.text(root, ch.sx(xmax) - 4, ch.sy(Math.min(v.pu * xmax, ty)) + 16, 'Printed', 'w-text-small', 'end');
        if (isFinite(be) && be <= xmax) root.appendChild(W.svg('circle', { cx: ch.sx(be), cy: ch.sy(v.pu * be), r: 7, class: 'w-solid' }));
      },
      readout: function (v) {
        var d = v.pu - v.mu;
        if (d <= 0) return '<p class="w-formula">printed part cost (£' + fmt(v.pu, 2) + ') is not above moulded part cost (£' + fmt(v.mu, 2) + ')</p><p>Printing is cheaper at every quantity, because it has no tooling. Raise the printed part cost to see a break-even appear.</p>';
        var be = v.tool / d;
        return '<p class="w-formula">break-even = mould cost ÷ (printed cost − moulded cost) = ' + fmt(v.tool, 0) + ' ÷ (' + fmt(v.pu, 2) + ' − ' + fmt(v.mu, 2) + ') = ' + fmt(be, 0) + ' parts</p>' +
          '<p><strong>Below about ' + fmt(Math.round(be), 0) + ' parts printing is cheaper; above it the mould wins.</strong> A larger mould cost pushes the break-even further right; a cheaper print pulls it right too. Customised parts, where every one is different, stay printed at any volume.</p>';
      },
      source: 'Example figures from the teacher’s notes: a £20,000 mould with £0.60 parts against a £9 SLS print. Real costs vary with size, material and machine.'
    });
  });

  // ---------------------------------------------------------------- stepper drawings (string SVG scaled to 480 x 240)
  function wrap(root, o2, inner) { root.innerHTML = '<g transform="scale(' + (o2.w / 480) + ')">' + inner + '</g>'; }
  function R(x, y, w, h, cls) { return '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" class="' + (cls || 'w-fill') + '"/>'; }
  function L(x1, y1, x2, y2, cls, st) { return '<line x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '" class="' + (cls || 'w-line') + '"' + (st ? ' style="' + st + '"' : '') + '/>'; }
  function Tx(x, y, s, a) { return '<text x="' + x + '" y="' + y + '" class="w-text-small" text-anchor="' + (a || 'middle') + '">' + s + '</text>'; }
  W.register('injection-cycle', 'Injection moulding cycle', function (body) {
    var st = [
      { title: 'The mould closes', text: 'The two halves of the steel mould are clamped shut with a force of many tonnes. Plastic granules wait in the hopper.', gap: 0, cav: 0, screw: 0, rot: false },
      { title: 'Granules melt', text: 'A rotating screw carries the granules along the heated barrel, and friction and heater bands melt them. Melted plastic gathers in front of the screw, pushing it back.', gap: 0, cav: 0, screw: -24, rot: true, melt: true },
      { title: 'The screw injects', text: 'The screw rams forward like a piston and forces the melt through the nozzle, along the sprue and into the cavity at high pressure until it is full.', gap: 0, cav: 2, screw: 14, rot: false, melt: true },
      { title: 'The part cools', text: 'Water channels in the mould cool the plastic, which sets to the shape of the cavity in seconds. A little more melt is packed in to make up for shrinkage.', gap: 0, cav: 3, screw: 14, rot: false },
      { title: 'Open and eject', text: 'The mould opens, ejector pins push the part out, and the mould closes for the next shot. This is why every wall needs a draft angle: the part must slide off the core.', gap: 46, cav: 3, screw: 0, rot: false, out: true }
    ];
    W.stepper(body, {
      intro: 'Step through one cycle of an injection moulding machine. The whole cycle takes seconds, and a mould may run for millions of cycles.',
      height: 240,
      steps: st.map(function (s) { return { title: s.title, text: s.text }; }),
      draw: function (root, i, o2) {
        var s = st[i], m = '';
        m += '<polygon points="70,40 130,40 112,84 88,84" class="w-fill"/>';
        m += R(60, 84, 200, 46, 'w-fill');
        var sx = 70 + s.screw + 24;
        if (s.melt) m += R(sx + 120, 92, 254 - (sx + 120), 30, 'w-fill-warm');
        m += R(sx, 98, 120, 18, 'w-fill-accent');
        for (var k = 0; k < 6; k++) m += L(sx + 6 + k * 19, 98, sx + 16 + k * 19, 116, 'w-line-accent', 'stroke-width:2px');
        m += L(sx, 107, 36, 107, 'w-line', 'stroke-width:5px');
        if (s.rot) m += '<path d="M34,86 A22,22 0 0 1 34,128" class="w-line-warm" fill="none" style="stroke-width:3px"/>';
        m += R(260, 102, 28, 14, 'w-fill');
        var fixedX = 288, mw = 54;
        m += R(fixedX, 50, mw, 120, 'w-fill') + R(fixedX + mw + s.gap, 50, mw, 120, 'w-fill');
        var cavCls = s.cav === 0 ? 'w-fill' : s.cav === 2 ? 'w-fill-warm' : 'w-fill-accent';
        if (!s.out) m += '<rect x="' + (fixedX + mw - 18) + '" y="88" width="36" height="44" class="' + cavCls + '"/>';
        else m += '<rect x="' + (fixedX + mw + s.gap - 36) + '" y="190" width="36" height="30" class="w-fill-accent"/>' + Tx(fixedX + mw + s.gap + 6, 210, 'part', 'start');
        if (s.cav === 2) m += L(fixedX + mw - 18, 109, 288, 109, 'w-line-warm', 'stroke-width:6px');
        if (i === 3) m += '<path d="M300,60 V160 M330,60 V160" class="w-line-accent" fill="none" style="stroke-width:2px" stroke-dasharray="4 4"/>' + Tx(fixedX + mw + 60, 70, 'cooling water', 'start');
        m += Tx(100, 34, 'hopper') + Tx(150, 150, 'screw in heated barrel') + Tx(fixedX + mw / 2, 190, 'fixed') + Tx(fixedX + mw + s.gap + mw / 2, s.out ? 176 : 190, 'moving');
        wrap(root, o2, m);
      },
      source: 'The cycle described in A4.1.8. The drawing is schematic: real machines are much larger and the screw does not appear like this from outside.'
    });
  });

  W.register('smp-cycle', 'Shape-memory cycle', function (body) {
    function strip(pts, cls) { return '<polyline points="' + pts + '" class="' + cls + '" fill="none" style="stroke-width:14px;stroke-linecap:round;stroke-linejoin:round"/>'; }
    var st = [
      { title: 'Printed in the permanent shape', text: 'The strip is printed flat in a shape-memory polymer by FDM or SLA. Its fixed points remember this shape.', pts: '90,130 390,130', cls: 'w-line-accent', cap: 'permanent shape: flat' },
      { title: 'Warmed and deformed', text: 'Heated above its transition temperature, the polymer’s flexible chains soften and the strip is folded into the shape the designer wants.', pts: '90,130 230,130 230,70 300,70', cls: 'w-line-warm', cap: 'above transition temperature: soft' },
      { title: 'Cooled while held', text: 'Cooled while held, the chains freeze and the folded shape is locked in. It stays like this until it is warmed again.', pts: '90,130 230,130 230,70 300,70', cls: 'w-line-accent', cap: 'below transition temperature: locked in the temporary shape' },
      { title: 'Triggered and recovered', text: 'Warmth from the body, hot water, sunlight or a current frees the chains, and the fixed points pull the strip back to its printed shape. No motor or sensor is involved.', pts: '90,130 390,130', cls: 'w-line-warm', cap: 'warmed again: recovers the printed shape' }
    ];
    W.stepper(body, {
      intro: 'A shape-memory polymer remembers the shape it was printed in. Step through the cycle that gives 4D printing its fourth dimension, time.',
      height: 240,
      steps: st.map(function (s) { return { title: s.title, text: s.text }; }),
      draw: function (root, i, o2) {
        var s = st[i];
        wrap(root, o2, L(60, 144, 420, 144, 'w-line-soft') + strip(s.pts, s.cls) + Tx(240, 200, s.cap));
      },
      source: 'The cycle described in A4.1.5. Schematic; real recovery depends on the polymer and its transition temperature.'
    });
  });

  // ---------------------------------------------------------------- A4.1.9 joining
  W.register('joint-sorter', 'Temporary or permanent?', function (body) {
    W.sorter(body, {
      intro: 'Can the joint be undone without damaging the parts? That is the guide’s distinction.',
      shuffle: true,
      categories: [{ key: 'tmp', label: 'Temporary' }, { key: 'perm', label: 'Permanent' }],
      items: [
        { text: 'A machine screw into a threaded insert', cat: 'tmp', why: 'It can be unscrewed and refitted.' },
        { text: 'A welded steel frame', cat: 'perm', why: 'The parts have fused into one.' },
        { text: 'Hook-and-loop fastener on a bag', cat: 'tmp', why: 'It opens and closes repeatedly.' },
        { text: 'A solid rivet in an aircraft skin', cat: 'perm', why: 'The pin’s end is deformed so it cannot withdraw.' },
        { text: 'Epoxy adhesive between two plates', cat: 'perm', why: 'Separating them would destroy the bond or the parts.' },
        { text: 'A nut and bolt', cat: 'tmp', why: 'They can be removed without damage.' },
        { text: 'Solder joining a wire to a circuit board', cat: 'perm', why: 'The filler has bonded to both parts.' },
        { text: 'A knock-down fitting in flat-pack furniture', cat: 'tmp', why: 'It is assembled with one tool and can be taken apart.' }
      ],
      source: 'Temporary and permanent joints as defined in A4.1.9.'
    });
  });
  W.register('joint-chooser', 'Which joining process?', function (body) {
    W.matcher(body, {
      intro: 'Pick the joining process that suits the materials and the way the product will be used.',
      shuffle: true, shuffleOptions: true,
      scenarios: [
        { prompt: 'Two steel plates that must be joined permanently, sealed and strong, with no extra parts.', options: [
          o('Welding', true, 'The parent metal fuses, so the joint is strong, sealed and adds no parts.'), o('Stitching', false, 'Plates cannot be sewn.'), o('Weaving', false, 'Weaving makes a cloth from fibres.'), o('Hook-and-loop', false, 'It is temporary and weak.')] },
        { prompt: 'A phone must be openable so that its battery can be replaced.', options: [
          o('Fastening with screws', true, 'A temporary joint allows repair.'), o('Adhering with epoxy', false, 'A glued casing cannot be opened without damage.'), o('Welding', false, 'It is permanent.'), o('Brazing', false, 'It is permanent.')] },
        { prompt: 'The cotton canvas panels of a backpack, which must stay flexible, follow curves and be repairable.', options: [
          o('Stitching', true, 'A seam joins flexible material and stays flexible.'), o('Welding', false, 'Natural-fibre cloth cannot be welded, and a weld could not be unpicked for repair.'), o('Bolting', false, 'Bolts would tear the fabric and add stiff points.'), o('Casting', false, 'That is a forming process.')] },
        { prompt: 'A wooden table top bonded to an aluminium frame, with no visible fixings.', options: [
          o('Adhering', true, 'Adhesive joins dissimilar materials and shows nothing.'), o('Welding', false, 'Wood cannot be welded to metal.'), o('Soldering', false, 'Solder bonds metals.'), o('Weaving', false, 'Weaving joins fibres.')] },
        { prompt: 'A strap that carries a person’s weight, made without a seam to fail.', options: [
          o('Weaving', true, 'A woven webbing is one continuous structure.'), o('Hot-melt adhesive', false, 'Hot-melt glue softens with heat, so a bonded joint could release under load.'), o('Soldering', false, 'It joins metals.'), o('A single rivet', false, 'It would concentrate the load.')] }
      ],
      source: 'Processes from A4.1.9.'
    });
  });

  // ---------------------------------------------------------------- A4.1.10 finishing
  W.register('finish-chooser', 'Which finish?', function (body) {
    W.matcher(body, {
      intro: 'Choose the finish that suits the material and the job. Read why the others do not fit.',
      shuffle: true, shuffleOptions: true,
      scenarios: [
        { prompt: 'A steel fence post that will stand outside for decades, with little maintenance.', options: [
          o('Galvanising', true, 'A zinc coating bonds to the steel and corrodes in preference to it.'), o('Anodising', false, 'Anodising is for aluminium.'), o('Wax polish', false, 'It would wear off in the weather.'), o('Silicone sealant', false, 'It seals joints; it is not a protective coating for steel.')] },
        { prompt: 'An aluminium torch body that should resist wear and come in a colour.', options: [
          o('Anodising', true, 'It thickens the metal’s own oxide layer, which can be dyed.'), o('Galvanising', false, 'Zinc is for steel.'), o('Linseed oil', false, 'Oil is for timber.'), o('Gold plating', false, 'Costly, and it does not suit a torch body.')] },
        { prompt: 'An oak table where the grain should stay visible, and the user can renew the finish.', options: [
          o('Penetrating oil', true, 'It soaks in, repels water, leaves the surface touchable and can be wiped on again.'), o('Powder coating', false, 'That is for metals and hides the grain.'), o('Galvanising', false, 'Zinc is for steel.'), o('Anodising', false, 'It is for aluminium.')] },
        { prompt: 'A garden chair made of welded steel tube, needing colour and rust protection.', options: [
          o('Powder coating', true, 'An even, hard skin protects the steel, gives the colour and hides the welds.'), o('Wax', false, 'Wax would be rubbed off outdoors.'), o('Silicone', false, 'It fills joints, not a whole frame.'), o('Polishing only', false, 'Polished bare steel would rust.')] },
        { prompt: 'The gap round a bath where it meets the wall must stay waterproof.', options: [
          o('Silicone sealant', true, 'It fills the joint so water cannot reach the materials behind.'), o('Powder coating', false, 'That coats a metal part, not a gap.'), o('Galvanising', false, 'That is for steel.'), o('Polishing', false, 'It does not seal anything.')] }
      ],
      source: 'Finishes and their uses from A4.1.10.'
    });
  });

  // ---------------------------------------------------------------- A4.1.11 routes
  W.register('route-sorter', 'Read the route', function (body) {
    W.sorter(body, {
      intro: 'These are steps in the routes for an aluminium drinks can and an aluminium bicycle frame. Which category is each step?',
      shuffle: true,
      categories: [{ key: 'add', label: 'Additive' }, { key: 'sub', label: 'Subtractive' }, { key: 'form', label: 'Forming' }, { key: 'join', label: 'Joining' }, { key: 'fin', label: 'Finishing' }],
      items: [
        { text: 'The can body is deep drawn from a disc', cat: 'form', why: 'A fixed disc of metal is pushed into a cup.' },
        { text: 'The can is trimmed to height', cat: 'sub', why: 'The uneven top edge is cut away.' },
        { text: 'The inside is lacquered', cat: 'fin', why: 'It stops the aluminium reacting with the drink.' },
        { text: 'The lid is rolled onto the body in a double seam', cat: 'join', why: 'Two separate components become one sealed assembly.' },
        { text: 'The frame tubes are extruded', cat: 'form', why: 'A constant section is forced through a die.' },
        { text: 'The bottom bracket shell is machined to a tight tolerance', cat: 'sub', why: 'Material is cut away to the size the bearings need.' },
        { text: 'The tubes are TIG welded', cat: 'join', why: 'The joint is strong, light and permanent.' },
        { text: 'A custom welding jig is 3D printed', cat: 'add', why: 'A one-off tool is built layer by layer with no mould.' },
        { text: 'The frame is anodised', cat: 'fin', why: 'The surface is treated after shaping.' }
      ],
      source: 'Routes from A4.1.11.'
    });
  });
})();


/* ---- B1.1.js ---- */
/* B1.1 User-centred design: match method to question, test persona lines, score usability, break down a task. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear;

  // ------------------------------------------------------------------ choose the method (B1.1.1)
  var METHODS = ['Field research', 'User observation', 'Interviews', 'Questionnaire', 'Focus group'];
  var WHY_NOT = {
    'Field research': 'Field research studies people in the place where they use a product. That suits questions about setting and habit, not this one.',
    'User observation': 'Observation records what users actually do with a product. It cannot give opinions, reasons or counts across a population.',
    'Interviews': 'An interview is one person at a time, with probing. It is slow and cannot give counts or reactions in a group.',
    'Questionnaire': 'A questionnaire reaches many people cheaply, but only collects what they choose to report; it cannot probe or watch behaviour.',
    'Focus group': 'A focus group gathers opinions from several people who build on each other. It does not show what people do, and a dominant voice can skew it.'
  };
  function methodScenario(prompt, right, why) {
    return {
      prompt: prompt, why: why,
      options: METHODS.map(function (m) { return { text: m, ok: m === right, why: m === right ? why : WHY_NOT[m] }; })
    };
  }
  W.register('method-matcher', 'Choose the method', function (body, W) {
    W.matcher(body, {
      intro: 'A bus company wants to redesign its ticket machines. Each research question below needs a method. Pick the one that answers it best; the feedback explains the match. These questions are examples written for this book.',
      shuffle: true, shuffleOptions: false,
      scenarios: [
        methodScenario('How many of the 20,000 people who ride each month buy from the machine rather than the app, and why do they choose one or the other?', 'Questionnaire', 'It asks a question of a large sample, giving counts (quantitative data) quickly and cheaply, with an open question for the reasons.'),
        methodScenario('Can a passenger with a visual impairment find the card reader and coin slot without help?', 'User observation', 'This is about behaviour with the product. Users cannot reliably report where their hand went; watching an attempt records it directly.'),
        methodScenario('What happened the last time a machine took a passenger’s money and gave no ticket, and how did it feel?', 'Interviews', 'It is personal and sensitive. An interviewer can probe, reassure and follow the story where it leads.'),
        methodScenario('What do drivers, inspectors and passengers think of three layout sketches for the touchscreen?', 'Focus group', 'Several people react to the same sketches and build on each other’s comments, which gives opinions from different roles at once.'),
        methodScenario('Where in the station do passengers queue, put down their bags and use the machine at rush hour?', 'Field research', 'The setting is the evidence. Only by being in the station do you see the crowding, the bags and the workarounds.')
      ],
      source: 'Example scenarios written for this book. The methods are those defined in A2.1; the matching follows the table in B1.1.1.'
    });
  });

  // ------------------------------------------------------------------ evidence or assumption? (B1.1.3)
  W.register('persona-check', 'Evidence or assumption?', function (body, W) {
    W.sorter(body, {
      intro: 'A team is drafting a persona, “Dev”, for a roadside puncture-repair kit. Sort each line of the draft: does it come from the research, is it an assumption that must be tested, or is it a detail that no design decision depends on?',
      shuffle: true,
      categories: [
        { key: 'evidence', label: 'Evidence: keep' },
        { key: 'assumption', label: 'Assumption: test it' },
        { key: 'cut', label: 'Irrelevant: cut' }
      ],
      items: [
        { text: 'Rides 12 km to work in all weathers (logged on nine ride-alongs).', cat: 'evidence', why: 'It traces to observation and it matters: it sets the conditions of use.' },
        { text: 'Has fixed three punctures in the last year, always at the roadside (questionnaire of 60 riders).', cat: 'evidence', why: 'A counted finding from a named method, so it can drive the brief.' },
        { text: 'Loves bright colours. (Nobody was asked.)', cat: 'assumption', why: 'Nothing in the research supports it. Keep it only if marked “to test”, or drop it.' },
        { text: '“By the time I find the leak my hands are numb.” (interview 4)', cat: 'evidence', why: 'A quotation from the research. It gives the persona a voice and points at cold hands.' },
        { text: 'Probably owns an expensive bicycle.', cat: 'assumption', why: '“Probably” is the giveaway. It affects price and must be checked, not assumed.' },
        { text: 'Lives in a flat with a red front door.', cat: 'cut', why: 'A colourful detail, but no design decision depends on it. Detail that decorates the persona without informing the design adds noise.' },
        { text: 'Cannot use tyre levers with cold, gloved hands (observed in 5 of 7 trials).', cat: 'evidence', why: 'Observed behaviour with numbers. This is exactly the sort of line that sets a specification.' },
        { text: 'Would pay extra for a lighter kit.', cat: 'assumption', why: 'It is a claim about what people will pay, which people are poor at predicting. Test it with a price question or a prototype.' }
      ],
      source: 'Example persona lines written for this book. The evidence in brackets is invented for the exercise.'
    });
  });

  // ------------------------------------------------------------------ usability scorer (B1.1.4)
  var OBJ = [
    { key: 'learn', name: 'Learnability', q: 'Can a new user do the basic tasks first time, unaided?', fix: 'familiar conventions, visible controls, one obvious action, immediate feedback' },
    { key: 'eff', name: 'Efficiency', q: 'Once learned, how quickly and easily are tasks done?', fix: 'fewer steps, presets and shortcuts, controls where the hand already is' },
    { key: 'mem', name: 'Memorability', q: 'After weeks away, can the user pick it up again?', fix: 'consistency, no arbitrary sequences, self-explaining labels, or a product that talks the user through' },
    { key: 'err', name: 'Errors', q: 'How many mistakes, how serious, how easily corrected?', fix: 'constraints that make the wrong action impossible, confirmation before irreversible steps, undo' },
    { key: 'sat', name: 'Satisfaction', q: 'Is it pleasant to use?', fix: 'comfort, appearance, sound and feel, a sense of control' }
  ];
  var PRODUCTS = [
    { label: 'Pill organiser (chapter example)', v: { learn: 5, eff: 3, mem: 2, err: 1, sat: 2 }, d: 'Lids spring open two at a time, nothing shows which compartment has been opened, and it looks medical on the worktop.' },
    { label: 'Bike-hire dock', v: { learn: 4, eff: 3, mem: 2, err: 1, sat: 2 }, d: 'Familiar scan-and-beep start, but a bike that is not fully docked looks returned and the mistake appears on the bill.' },
    { label: 'Public defibrillator', v: { learn: 5, eff: 3, mem: 5, err: 4, sat: 3 }, d: 'It talks the user through every step, so it needs no memory of earlier use; speed is limited by the voice prompts.' },
    { label: 'Parcel locker', v: { learn: 3, eff: 4, mem: 2, err: 3, sat: 3 }, d: 'Quick once learned, but occasional users forget the sequence between visits.' }
  ];
  W.register('usability-scorer', 'Usability scorer', function (body, W) {
    W.sliderChart(body, {
      intro: 'Score a product from 1 (poor) to 5 (excellent) on the five usability objectives. The chart shows the shape of its usability and names the weakest objective, which is where a redesign should begin. The preset scores are example judgements for products described in this chapter, not measured results.',
      width: 520,
      height: function (w) { return Math.min(300, Math.round(w * 0.72)); },
      ariaLabel: 'Radar chart of five usability scores',
      params: OBJ.map(function (o) { return { key: o.key, label: o.name, min: 1, max: 5, step: 1, value: 3 }; }),
      presets: PRODUCTS.map(function (p) { return { label: p.label, values: p.v }; }),
      draw: function (root, v, g) {
        var cx = g.w / 2, cy = g.h / 2 + 12, R = Math.min((g.w - 190) / 2, (g.h - 76) / 2);
        function pt(i, val) { var a = -Math.PI / 2 + i * 2 * Math.PI / 5; return [cx + R * val / 5 * Math.cos(a), cy + R * val / 5 * Math.sin(a)]; }
        function poly(val) { return OBJ.map(function (o, i) { return pt(i, val(o)).map(function (n) { return n.toFixed(1); }).join(','); }).join(' '); }
        for (var r = 1; r <= 5; r++) root.appendChild(svg('polygon', { points: poly(function () { return r; }), class: 'w-line-soft' }));
        OBJ.forEach(function (o, i) {
          var e = pt(i, 5); root.appendChild(svg('line', { x1: cx, y1: cy, x2: e[0], y2: e[1], class: 'w-line-soft' }));
          var l = pt(i, 5.9), a = l[0] < cx - 4 ? 'end' : (l[0] > cx + 4 ? 'start' : 'middle');
          W.text(root, l[0], l[1] + (i === 0 ? -2 : 5), o.name, 'w-text', a);
        });
        root.appendChild(svg('polygon', { points: poly(function (o) { return v[o.key]; }), class: 'w-fill-accent', 'fill-opacity': '0.8' }));
        var min = Math.min.apply(null, OBJ.map(function (o) { return v[o.key]; }));
        OBJ.forEach(function (o, i) {
          var p = pt(i, v[o.key]);
          root.appendChild(svg('circle', { cx: p[0], cy: p[1], r: v[o.key] === min ? 7 : 4, class: v[o.key] === min ? 'w-solid-warm' : 'w-solid-accent' }));
        });
      },
      readout: function (v) {
        var min = Math.min.apply(null, OBJ.map(function (o) { return v[o.key]; }));
        var weak = OBJ.filter(function (o) { return v[o.key] === min; });
        var preset = PRODUCTS.filter(function (p) { return OBJ.every(function (o) { return p.v[o.key] === v[o.key]; }); })[0];
        var total = OBJ.reduce(function (s, o) { return s + v[o.key]; }, 0);
        var html = '';
        if (preset) html += '<p><strong>' + preset.label + '.</strong> ' + preset.d + '</p>';
        if (weak.length === OBJ.length) html += '<p>All five objectives score the same, so no single weakness stands out. Look at the product’s context to decide which matters most.</p>';
        else html += '<p>Weakest: <strong>' + weak.map(function (o) { return o.name + ' (' + v[o.key] + ')'; }).join(' and ') + '</strong>. ' +
          weak.map(function (o) { return o.name + ' asks: ' + o.q.charAt(0).toLowerCase() + o.q.slice(1) + ' Raise it with ' + o.fix + '.'; }).join(' ') + '</p>';
        html += '<p class="w-result-note">Total ' + total + ' out of 25. A total hides the shape: the objectives pull against each other, so look at which one the user and context need most.</p>';
        return html;
      },
      source: 'Objectives: the guide’s five, as set out by Jakob Nielsen in Usability Engineering (1993). Scores are the author’s example judgements.'
    });
  });

  // ------------------------------------------------------------------ task breakdown (B1.1.5)
  var TASKS = {
    lock: {
      label: 'Lock a bicycle', goal: 'Goal: leave the bicycle secured to a fixed stand with a D-lock.',
      steps: [
        { t: 'Stop beside a fixed stand or rail', err: 0, pre: [], why: 'Low: nothing to get wrong.' },
        { t: 'Decide what to lock: frame, rear wheel and stand together', err: 6, pre: [0], why: 'A decision that depends on knowledge. Many users lock only a wheel, which a thief can leave behind. A diagram on the lock could carry the knowledge.' },
        { t: 'Take the D-lock out of its holder', err: 1, pre: [0], why: 'Low: a minor delay if the holder is stiff.' },
        { t: 'Unlock the D-lock with the key', err: 1, pre: [2], why: 'Low for most users.' },
        { t: 'Thread the shackle round frame, wheel and stand', err: 7, pre: [1, 3], why: 'Needs a spare hand while holding the bicycle upright, and the gap is tight. A fit problem, so a clear trouble spot.' },
        { t: 'Push the shackle home until it clicks', err: 4, pre: [4], why: 'Users walk away without hearing the click, leaving the lock unlatched. The product does not make its state visible.' },
        { t: 'Pull on the lock to check it, pocket the key', err: 2, pre: [5], why: 'Moderate: keys are sometimes left in the lock.' }
      ]
    },
    tea: {
      label: 'Make a cup of tea', goal: 'Goal: a mug of tea ready to drink.',
      steps: [
        { t: 'Fill the kettle with the water needed', err: 4, pre: [], why: 'Overfilling wastes energy and water; underfilling can trip the cut-out. The gauge is often hard to read.' },
        { t: 'Seat the kettle on its base and switch it on', err: 1, pre: [0], why: 'Low: a familiar action.' },
        { t: 'Wait for the water to boil', err: 3, pre: [1], why: 'A wait with little feedback: users cannot tell how long remains, and restart it by mistake.' },
        { t: 'Put a teabag in the mug', err: 0, pre: [], why: 'Low: no real difficulty.' },
        { t: 'Pour the boiling water into the mug', err: 6, pre: [2, 3], why: 'A hazard. A heavy kettle in one hand with a spout that splashes risks scalds, especially for users with weak grip.' },
        { t: 'Wait, then lift out the bag', err: 2, pre: [4], why: 'Moderate: timing is by guess, and the hot bag drips.' },
        { t: 'Add milk and carry the mug', err: 1, pre: [5], why: 'Low for most users.' }
      ]
    }
  };
  W.register('task-breakdown', 'Task breakdown', function (body, W) {
    var task = 'lock', order = [], phase = 'order', marks = {}, revealed = false;
    var stage = el('div', { class: 'tb-stage' });
    var seg = W.segmented('Task', Object.keys(TASKS).map(function (k) { return [k, TASKS[k].label]; }), task, function (v) { task = v; start(); });
    W.append(body, [
      W.intro('Break a task into its steps, then find the critical points. First put the steps in order with the arrows. Then mark the steps you think are critical points, and compare your marks with what observation of ten users found. The error counts are example figures written for this book.'),
      seg, stage,
      W.source('Example observation data (users out of 10 who erred, hesitated or struggled at each step), invented for illustration.')
    ]);
    function start() {
      seg.update(task);
      var steps = TASKS[task].steps;
      do { order = W.shuffle(steps.map(function (_, i) { return i; })); } while (placed(steps) === steps.length);
      phase = 'order'; marks = {}; revealed = false; render();
    }
    // A step is in a possible place when every step it depends on comes earlier; steps with no dependency can go anywhere.
    function placed(steps) {
      var pos = {};
      order.forEach(function (si, p) { pos[si] = p; });
      return order.filter(function (si) { return steps[si].pre.every(function (q) { return pos[q] < pos[si]; }); }).length;
    }
    function render() {
      clear(stage);
      var T = TASKS[task], list = el('ol', { class: 'ds-list' }), fb = W.status('w-feedback');
      stage.appendChild(el('p', { class: 'w-scenario-prompt', text: T.goal }));
      order.forEach(function (si, pos) {
        var s = T.steps[si], li = el('li', { class: 'ds-item' });
        if (phase === 'order') {
          var up = W.chip('↑', function () { if (pos > 0) { var t = order[pos - 1]; order[pos - 1] = order[pos]; order[pos] = t; render(); } });
          var dn = W.chip('↓', function () { if (pos < order.length - 1) { var t = order[pos + 1]; order[pos + 1] = order[pos]; order[pos] = t; render(); } });
          up.setAttribute('aria-label', 'Move up: ' + s.t); dn.setAttribute('aria-label', 'Move down: ' + s.t);
          W.append(li, [el('span', { class: 'ds-text', text: s.t }), el('div', { class: 'ds-opts' }, [up, dn])]);
        } else {
          var on = !!marks[si];
          var b = W.chip(on ? 'Marked critical' : 'Mark as critical point', function () { if (revealed) return; marks[si] = !marks[si]; render(); }, on ? 'is-right' : '');
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
          if (revealed) b.setAttribute('aria-disabled', 'true');
          W.append(li, [el('span', { class: 'ds-text', text: (pos + 1) + '. ' + s.t }), el('div', { class: 'ds-opts' }, [b])]);
          if (revealed) {
            var crit = s.err >= 4;
            li.appendChild(el('div', { class: 'tb-bar', style: 'height:10px;border-radius:5px;background:' + (crit ? 'var(--studied)' : 'var(--accent)') + ';width:' + (s.err * 10) + '%;min-width:4px;margin:6px 0 2px' }));
            li.appendChild(el('p', { class: 'ds-why ' + (crit === !!marks[si] ? 'is-right' : 'is-wrong'), text: s.err + ' of 10 had trouble. ' + (crit ? 'Critical point. ' : 'Not critical. ') + (crit === !!marks[si] ? 'Your mark agrees. ' : 'Your mark differs. ') + s.why }));
          }
        }
        list.appendChild(li);
      });
      stage.appendChild(list);
      var actions = el('div', { class: 'w-actions' });
      if (phase === 'order') {
        actions.appendChild(el('button', { type: 'button', class: 'btn-primary', text: 'Check the order', on: { click: function () {
          var right = placed(T.steps);
          if (right === order.length) { phase = 'mark'; render(); }
          else { fb.className = 'w-feedback is-wrong'; fb.textContent = right + ' of ' + order.length + ' steps come after the steps they depend on. Think about what must be done before what, then adjust. Steps that do not depend on each other can go in either order.'; }
        } } }));
      } else if (!revealed) {
        actions.appendChild(el('button', { type: 'button', class: 'btn-primary', text: 'Show what observation found', on: { click: function () { revealed = true; render(); } } }));
        fb.className = 'w-feedback'; fb.textContent = 'Order possible. Now mark the steps where you expect users to hesitate, err, struggle with force or skill, or meet a hazard.';
      } else {
        var crit = T.steps.map(function (s, i) { return s.err >= 4 ? i : -1; }).filter(function (i) { return i >= 0; });
        var hit = crit.filter(function (i) { return marks[i]; }).length;
        var extra = Object.keys(marks).filter(function (k) { return marks[k] && T.steps[k].err < 4; }).length;
        fb.className = 'w-feedback ' + (hit === crit.length && !extra ? 'is-right' : 'is-wrong');
        fb.innerHTML = '<strong>You found ' + hit + ' of ' + crit.length + ' critical points' + (extra ? ' and marked ' + extra + ' that were not' : '') + '.</strong> Errors cluster in a few steps. That is where a design change does most good: remove the step, make the wrong action impossible, show the product’s state, or reduce the force or memory needed.';
        actions.appendChild(el('button', { type: 'button', class: 'btn-quiet', text: 'Try again', on: { click: start } }));
      }
      stage.appendChild(fb); stage.appendChild(actions);
    }
    start();
  });
})();


/* ---- B2.1.js ---- */
/* B2.1 The design process: stages, research sources, data scales, the user journey and the specification checker. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ sort the data
  var SCALE_ITEMS = [
    ['Users’ favourite colour for a kettle', 'nominal', 'Named categories with no order.'],
    ['Five grips ranked from most to least comfortable', 'ordinal', 'An order, but the gaps between places are not equal.'],
    ['Comfort rated on a scale of 1 (poor) to 5 (excellent)', 'ordinal', 'A rating scale orders responses; the step from 1 to 2 need not equal the step from 4 to 5.'],
    ['Surface temperature of a handle in °C', 'interval', 'Equal steps, but 0 °C is not “no temperature”, so 20 °C is not twice as hot as 10 °C.'],
    ['The year in which each product was launched', 'interval', 'Equal steps, but year 0 is not the start of time, so ratios mean nothing.'],
    ['Grip force in newtons', 'ratio', 'Equal steps and a true zero: 40 N really is twice 20 N.'],
    ['Time taken to open a lid, in seconds', 'ratio', 'Time has a true zero, so a 6 s task takes twice as long as a 3 s one.'],
    ['Whether each user is left- or right-handed', 'nominal', 'Two named categories with no order.']
  ];

  function initScales(body) {
    var score = el('p', { class: 'ds-score', role: 'status', 'aria-live': 'polite' });
    var list = el('ol', { class: 'ds-list' });
    var answered = 0, right = 0;
    append(body, [el('p', { class: 'w-intro', text: 'Choose the scale for each piece of data a designer might collect.' }), list, score]);
    SCALE_ITEMS.forEach(function (item) {
      var why = el('p', { class: 'ds-why', hidden: true });
      var opts = el('div', { class: 'ds-opts', role: 'group', 'aria-label': 'Scale for: ' + item[0] });
      var done = false;
      ['nominal', 'ordinal', 'interval', 'ratio'].forEach(function (s) {
        var b = el('button', { type: 'button', class: 'chip', text: s });
        b.addEventListener('click', function () {
          if (done) return;
          done = true; answered++;
          var ok = s === item[1];
          if (ok) right++;
          Array.prototype.forEach.call(opts.children, function (o) {
            o.setAttribute('aria-disabled', 'true');
            if (o.textContent === item[1]) o.classList.add('is-right');
          });
          if (!ok) b.classList.add('is-wrong');
          why.textContent = (ok ? 'Correct. ' : 'It is ' + item[1] + '. ') + item[2];
          why.className = 'ds-why ' + (ok ? 'is-right' : 'is-wrong');
          why.hidden = false;
          score.textContent = answered === SCALE_ITEMS.length
            ? 'You scored ' + right + ' out of ' + SCALE_ITEMS.length + '.'
            : right + ' correct out of ' + answered + ' so far.';
        });
        opts.appendChild(b);
      });
      list.appendChild(el('li', { class: 'ds-item' }, [el('span', { class: 'ds-text', text: item[0] }), opts, why]));
    });
  }

  W.register('data-scales', 'Sort the data', initScales);

  // ------------------------------------------------------------------ which section? (B2.1.1)
  W.register('stage-sorter', 'Which section?', function (body, W) {
    W.sorter(body, {
      intro: 'Each activity below belongs mainly to one of the five sections of the design process. Choose the section. The examples follow a school bicycle-lock project.',
      shuffle: true,
      categories: [
        { key: 'emp', label: 'Empathize' },
        { key: 'def', label: 'Defining the project' },
        { key: 'ide', label: 'Ideation and modelling' },
        { key: 'des', label: 'Designing a solution' },
        { key: 'pre', label: 'Presenting a solution' }
      ],
      items: [
        { text: 'Watching a student lock a bicycle at a crowded rack and timing each step.', cat: 'emp', why: 'Observing the user in context is how the empathize section gathers evidence.' },
        { text: 'Writing a sentence that names the user, the problem, the context and why it matters.', cat: 'def', why: 'The problem statement is the first output of defining the project.' },
        { text: 'Listing essential and desirable criteria, each with a test.', cat: 'def', why: 'The design specification is also written in defining the project, before any idea is judged.' },
        { text: 'Sketching twelve different ways a lock could attach to a bicycle.', cat: 'ide', why: 'Generating a range of distinct concepts is ideation.' },
        { text: 'Testing a 3D-printed model with the persona and changing one dimension.', cat: 'des', why: 'Model, test and refine is the iterative core of designing a solution.' },
        { text: 'Drawing an exploded assembly view with a bill of materials.', cat: 'des', why: 'Detailed drawings that let someone make the product belong to designing a solution.' },
        { text: 'Showing the final model beside the original lock, with each specification point marked met or not met.', cat: 'pre', why: 'Communicating how the solution meets the need and the specification is presenting.' },
        { text: 'Taking three competing locks apart to see how they are built.', cat: 'emp', why: 'Product analysis belongs to the empathize section: it shows where existing products fail.' }
      ],
      source: 'Section names as in the IB guide. The activities are example tasks written for this book.'
    });
  });

  // ------------------------------------------------------------------ primary or secondary, qualitative or quantitative (B2.1.2)
  W.register('source-sorter', 'Primary or secondary? Qualitative or quantitative?', function (body, W) {
    W.sorter(body, {
      intro: 'Every piece of research can be placed on two axes at once: who collected it (primary or secondary) and what kind it is (qualitative or quantitative). Choose the box for each item from the bicycle-lock project.',
      shuffle: true,
      categories: [
        { key: 'pq', label: 'Primary, quantitative' },
        { key: 'pl', label: 'Primary, qualitative' },
        { key: 'sq', label: 'Secondary, quantitative' },
        { key: 'sl', label: 'Secondary, qualitative' }
      ],
      items: [
        { text: 'A stopwatch record of 20 students locking their bicycles.', cat: 'pq', why: 'You collected it yourself, and times are numbers.' },
        { text: 'Quotations from five cyclists interviewed about locking up when late.', cat: 'pl', why: 'First-hand, and in the users’ own words rather than numbers.' },
        { text: 'A government travel survey giving the share of pupils who cycle.', cat: 'sq', why: 'Collected by someone else, and it is a set of figures.' },
        { text: 'A magazine review describing why a competing lock is awkward to use.', cat: 'sl', why: 'Written by a third party, and it is description rather than data.' },
        { text: 'The force needed to cut three cable samples, measured in the workshop.', cat: 'pq', why: 'Material testing is primary research, and force is a measured number.' },
        { text: 'Your own notes and photographs from taking three locks apart.', cat: 'pl', why: 'Product analysis you carry out is primary, and notes and photographs are descriptive.' },
        { text: 'An insurer’s published count of bicycle thefts by lock type.', cat: 'sq', why: 'Compiled by a third party, and it is a count.' },
        { text: 'A university paper describing how commuters decide where to leave a bicycle.', cat: 'sl', why: 'Someone else’s research, and it reports behaviour and reasons in words.' }
      ],
      source: 'Example items written for this book. Material testing and product analysis you do yourself count as primary research (guide B2.1.3).'
    });
  });

  // ------------------------------------------------------------------ journey mapper (B2.1.6)
  var JOURNEYS = {
    lock: {
      label: 'Lock a bicycle at school',
      goal: 'A student cycles to school and locks the bicycle at the rack, then unlocks it at the end of the day.',
      frames: [
        { t: 'Arrive at a crowded rack', mood: 3 },
        { t: 'Find a space', mood: 2, note: 'The rack is full, so some riders lock to a railing instead.', opp: 'A lock that secures to any fixed object, not only a rack.' },
        { t: 'Get the lock out of the bag', mood: 3 },
        { t: 'Thread the lock through frame, wheel and rack', mood: 1, note: 'Done one-handed while the bicycle leans, or with the bag on the ground.', opp: 'A shackle that closes one-handed while the other hand holds the bicycle.' },
        { t: 'Lock it and stow the key', mood: 2, note: 'The key is dropped in leaves, and finding it takes 40 seconds.', opp: 'A key that is easy to find by touch, or one that does not need stowing.' },
        { t: 'Unlock at the end of the day', mood: 4 }
      ]
    },
    lunch: {
      label: 'Get lunch in the canteen',
      goal: 'A student queues for lunch, pays, finds a seat, eats and clears the tray.',
      frames: [
        { t: 'Join the queue', mood: 2, note: 'The queue is long and the menu cannot be seen from it.', opp: 'A menu visible from the queue, or pre-ordering.' },
        { t: 'Choose the food', mood: 4 },
        { t: 'Carry tray and bag to the till', mood: 1, note: 'No free hand for the card, and the bag slides off the shoulder.', opp: 'A bag hook at the till, or a tray with a bag rest.' },
        { t: 'Pay', mood: 3 },
        { t: 'Find a seat', mood: 2, note: 'Tables look full, and the student walks round with a hot tray.', opp: 'A way to show which tables are free from the doorway.' },
        { t: 'Clear the tray and bin the waste', mood: 2, note: 'Four bins with unclear labels while others wait behind.', opp: 'Bin labels that match the packaging, arranged in one clear place.' }
      ]
    }
  };
  W.register('journey-mapper', 'Journey mapper', function (body, W) {
    var key = 'lock', marks = {}, revealed = false;
    var stage = el('div', { class: 'jm-stage' });
    var seg = W.segmented('Journey', Object.keys(JOURNEYS).map(function (k) { return [k, JOURNEYS[k].label]; }), key, function (v) { key = v; start(); });
    append(body, [
      W.intro('A storyboard turns a task into frames. Read the six frames, mark the ones you think are pain points, then reveal the observed mood at each frame. A pain point is a dip in the user’s mood, and each one is a design opportunity. The mood scores (1 low, 5 high) are example observations written for this book.'),
      seg, stage,
      W.source('Example journeys written for this book; the bicycle-lock journey follows the project in B2.1.6.')
    ]);
    function start() { seg.update(key); marks = {}; revealed = false; render(); }
    function moodChart(J) {
      var w = Math.max(320, Math.min(520, stage.clientWidth || 520)), h = 190;
      var root = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, class: 'w-svg', role: 'img', 'aria-label': 'Line chart of the user mood across six frames' });
      var c = W.chart(root, { width: w, height: h, x0: 0.5, x1: 6.5, y0: 0.5, y1: 5.5, xTicks: [1, 2, 3, 4, 5, 6], yTicks: [1, 3, 5], padL: 36, xLabel: 'Frame', yLabel: 'Mood' });
      root.appendChild(svg('polyline', { points: J.frames.map(function (f, i) { return c.sx(i + 1).toFixed(1) + ',' + c.sy(f.mood).toFixed(1); }).join(' '), class: 'w-line-accent' }));
      J.frames.forEach(function (f, i) {
        root.appendChild(svg('circle', { cx: c.sx(i + 1), cy: c.sy(f.mood), r: f.mood <= 2 ? 7 : 4.5, class: f.mood <= 2 ? 'w-solid-warm' : 'w-solid-accent' }));
      });
      return root;
    }
    function render() {
      clear(stage);
      var J = JOURNEYS[key], list = el('ol', { class: 'ds-list' }), fb = W.status('w-feedback');
      stage.appendChild(el('p', { class: 'w-scenario-prompt', text: J.goal }));
      J.frames.forEach(function (f, i) {
        var on = !!marks[i], pain = f.mood <= 2;
        var b = W.chip(on ? 'Marked as pain point' : 'Mark as pain point', function () { if (revealed) return; marks[i] = !marks[i]; render(); }, on ? 'is-right' : '');
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
        if (revealed) b.setAttribute('aria-disabled', 'true');
        var li = el('li', { class: 'ds-item' }, [el('span', { class: 'ds-text', text: 'Frame ' + (i + 1) + ': ' + f.t }), el('div', { class: 'ds-opts' }, [b])]);
        if (revealed) {
          li.appendChild(el('p', { class: 'ds-why ' + (pain === on ? 'is-right' : 'is-wrong'), text: pain ? 'Pain point (mood ' + f.mood + '). ' + f.note + ' Opportunity: ' + f.opp : 'Not a pain point (mood ' + f.mood + ').' }));
        }
        list.appendChild(li);
      });
      stage.appendChild(list);
      var actions = el('div', { class: 'w-actions' });
      if (!revealed) {
        actions.appendChild(el('button', { type: 'button', class: 'btn-primary', text: 'Reveal the observed mood', on: { click: function () { revealed = true; render(); } } }));
      } else {
        stage.appendChild(moodChart(J));
        var pains = J.frames.map(function (f, i) { return f.mood <= 2 ? i : -1; }).filter(function (i) { return i >= 0; });
        var hit = pains.filter(function (i) { return marks[i]; }).length;
        var extra = Object.keys(marks).filter(function (k) { return marks[k] && J.frames[k].mood > 2; }).length;
        fb.className = 'w-feedback ' + (hit === pains.length && !extra ? 'is-right' : 'is-wrong');
        fb.innerHTML = '<strong>You found ' + hit + ' of ' + pains.length + ' pain points' + (extra ? ' and marked ' + extra + ' that were not' : '') + '.</strong> The large markers are the dips in the line. Each one becomes a design opportunity written as a need, not a solution.';
        actions.appendChild(el('button', { type: 'button', class: 'btn-quiet', text: 'Try again', on: { click: start } }));
      }
      stage.appendChild(fb); stage.appendChild(actions);
    }
    start();
    var lastW = stage.clientWidth, timer = null;
    window.addEventListener('resize', function () { clearTimeout(timer); timer = setTimeout(function () { if (stage.clientWidth !== lastW) { lastW = stage.clientWidth; if (revealed) render(); } }, 150); });
  });

  // ------------------------------------------------------------------ specification checker (B2.1.9)
  var SPEC_FINDINGS = [
    { label: 'Observation: four of five users needed two hands',
      pri: 'essential', why: 'If the lock cannot be used one-handed it fails the problem the project set out to solve, so it is essential.',
      ex: { c: 'Can be locked to a standard Sheffield stand with one hand in under 20 seconds', e: 'Observation: four of five users needed two hands; survey: 14 of 20 took over a minute', t: 'Timed trial with the persona, five attempts' } },
    { label: 'Survey: 16 of 20 cyclists would pay up to £25',
      pri: 'desirable', why: 'A lock a little above the target price still works, and the price can be traded against function, so it is desirable.',
      ex: { c: 'Retail price under £25', e: 'Survey: 16 of 20 would pay up to £25', t: 'Costed bill of materials' } },
    { label: 'Insurer data: bolt cutters are the usual attack on cable locks',
      pri: 'essential', why: 'A lock that fails the attack it exists to resist fails its main job, so it is essential.',
      ex: { c: 'Shackle resists a 300 mm bolt cutter', e: 'Secondary: insurer security ratings', t: 'Workshop test on a sample of the shackle material' } }
  ];
  var VAGUE = ['easy', 'easily', 'simple', 'good', 'nice', 'strong', 'durable', 'comfortable', 'user-friendly', 'attractive', 'modern', 'quality', 'quick', 'quickly', 'lightweight', 'robust', 'safe', 'secure'];
  var UNIT = /\d\s*(mm|cm|km|m|kg|g|n|newtons?|s|secs?|seconds?|minutes?|mins?|hours?|%|per ?cent|°c|°|degrees?|hz|db|lux|cycles?|times|users?|people|attempts?|steps?|taps?|clicks?|w|v|a|l|ml|mpa|gpa|hands?)\b|[£$€]\s*\d/i;
  W.register('spec-checker', 'Specification checker', function (body, W) {
    var fi = 0, pri = 'essential';
    var finding = el('p', { class: 'w-scenario-prompt' });
    var inputs = {};
    function field(k, label, rows) {
      var ta = el('textarea', { rows: rows || 2, class: 'w-num', 'aria-label': label, style: 'width:100%;font:inherit;box-sizing:border-box' });
      inputs[k] = ta;
      return el('label', { class: 'w-num-row', style: 'display:block' }, [el('span', { class: 'w-num-label', text: label }), ta]);
    }
    var seg = W.segmented('Research finding', SPEC_FINDINGS.map(function (f, i) { return [i, 'Finding ' + (i + 1)]; }), fi, function (v) { fi = Number(v); seg.update(fi); load(); });
    var priSeg = W.segmented('Priority', [['essential', 'Essential'], ['desirable', 'Desirable']], pri, function (v) { pri = v; priSeg.update(v); });
    var out = W.status('w-readout');
    var actions = el('div', { class: 'w-actions' }, [
      el('button', { type: 'button', class: 'btn-primary', text: 'Check my criterion', on: { click: check } }),
      el('button', { type: 'button', class: 'btn-quiet', text: 'Show an example', on: { click: function () { var x = SPEC_FINDINGS[fi].ex; inputs.c.value = x.c; inputs.e.value = x.e; inputs.t.value = x.t; pri = SPEC_FINDINGS[fi].pri; priSeg.update(pri); check(); } } })
    ]);
    append(body, [
      W.intro('Turn a research finding into a specification point. Type a criterion, the evidence it rests on and the test that will check it, choose its priority, then press check. The tool rejects a criterion that a test could not show to be met or not met, and says why. It is a quick check on wording, not a marker.'),
      seg, finding, field('c', 'Criterion (what the product must do, with a number)'), field('e', 'Evidence (the research it rests on)'), field('t', 'Test (how you will check it)'),
      priSeg, actions, out,
      W.source('Findings, counts, prices and criteria are example values written for this book, following the lock specification in B2.1.9. The checker looks for a number with a unit, vague words, and missing evidence or test.')
    ]);
    function load() { finding.textContent = 'Research finding: ' + SPEC_FINDINGS[fi].label; inputs.c.value = ''; inputs.e.value = ''; inputs.t.value = ''; clear(out); }
    function check() {
      var c = inputs.c.value.trim(), e = inputs.e.value.trim(), t = inputs.t.value.trim(), msgs = [], bad = 0;
      function add(ok, text) { if (!ok) bad++; msgs.push('<p class="ds-why ' + (ok ? 'is-right' : 'is-wrong') + '">' + (ok ? 'Good: ' : 'Problem: ') + text + '</p>'); }
      if (!c) { out.innerHTML = '<p class="ds-why is-wrong">Type a criterion first.</p>'; return; }
      var low = c.toLowerCase(), words = low.split(/[^a-z\-]+/);
      var std = /\b(bs|en|iso|iec|astm)[\s-]*\d/.test(low);
      var vague = VAGUE.filter(function (v) { return words.indexOf(v) !== -1 && !(std && (v === 'safe' || v === 'secure')); });
      var num = /\d/.test(c);
      add(num, num ? 'it contains a number, so a test can compare a result with it.' : 'there is no number, so no result could show it met or not met. What quantity (time, force, size, count) would you measure?');
      if (num) add(UNIT.test(c), UNIT.test(c) ? 'the number has a unit or a count of something.' : 'the number has no unit or thing counted. 20 what: seconds, millimetres, users?');
      add(!vague.length, vague.length ? 'the word “' + vague[0] + '” is a judgement, not a measurement. Replace it with the quantity that would show it.' : 'no vague judgement words.');
      if (/\b(faster|lighter|easier|better|cheaper|smaller|stronger|more|less)\b/.test(low) && !/\bthan\b.*\d|\d.*\bthan\b/.test(low)) add(false, 'a comparison (“faster”, “lighter”) needs the thing it is compared with and by how much.');
      add(e.length > 8, e.length > 8 ? 'it names the research it rests on.' : 'no evidence. A criterion with no research behind it is a preference.');
      add(t.length > 8, t.length > 8 ? 'it names a test.' : 'no test. If you cannot say how it will be checked, it is not yet a criterion.');
      var F = SPEC_FINDINGS[fi];
      var verdict = bad ? '<p><strong>Rejected: not yet testable.</strong> Fix the problems above and check again.</p>' : '<p><strong>Accepted as a measurable criterion.</strong></p>';
      var pmsg = pri === F.pri ? '<p class="ds-why is-right">Priority: ' + pri + ' fits this finding. ' + F.why + '</p>' : '<p class="ds-why is-wrong">Priority: you chose ' + pri + ', but the finding points to ' + F.pri + '. ' + F.why + '</p>';
      out.innerHTML = verdict + msgs.join('') + pmsg;
    }
    load();
  });
})();


/* ---- B2.2.js ---- */
/* B2.2 Modelling and prototyping: orthographic trainer, scale calculator, fidelity planner, FEA reader, print check. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear;
  function append(n, kids) { return W.append(n, kids); }

  // =================================================================== voxel objects
  // Built from unit cubes. x runs left to right, y runs front to back, z runs up.
  function obj(name, adds, subs) {
    var set = {}, nx = 0, ny = 0, nz = 0;
    adds.forEach(function (b) {
      for (var x = b[0]; x < b[3]; x++) for (var y = b[1]; y < b[4]; y++) for (var z = b[2]; z < b[5]; z++) set[x + ',' + y + ',' + z] = 1;
      nx = Math.max(nx, b[3]); ny = Math.max(ny, b[4]); nz = Math.max(nz, b[5]);
    });
    (subs || []).forEach(function (b) {
      for (var x = b[0]; x < b[3]; x++) for (var y = b[1]; y < b[4]; y++) for (var z = b[2]; z < b[5]; z++) delete set[x + ',' + y + ',' + z];
    });
    return { name: name, set: set, nx: nx, ny: ny, nz: nz };
  }
  function has(o, x, y, z) { return !!o.set[x + ',' + y + ',' + z]; }
  function mirror(o, axis) {
    var s = {};
    Object.keys(o.set).forEach(function (k) {
      var p = k.split(',').map(Number);
      if (axis === 'x') p[0] = o.nx - 1 - p[0]; else p[1] = o.ny - 1 - p[1];
      s[p.join(',')] = 1;
    });
    return { name: o.name, set: s, nx: o.nx, ny: o.ny, nz: o.nz };
  }
  function toggle(o, x, y, z) {
    var s = {}; Object.keys(o.set).forEach(function (k) { s[k] = 1; });
    var k = x + ',' + y + ',' + z; if (s[k]) delete s[k]; else s[k] = 1;
    return { name: o.name, set: s, nx: o.nx, ny: o.ny, nz: o.nz };
  }
  var OBJECTS = [
    obj('L-bracket', [[0, 0, 0, 4, 2, 1], [0, 0, 1, 1, 2, 3]]),
    obj('Stepped block', [[0, 0, 0, 4, 2, 1], [0, 0, 1, 3, 2, 2], [0, 0, 2, 2, 2, 3]]),
    obj('Block with a tunnel', [[0, 0, 0, 4, 3, 2]], [[1, 0, 0, 3, 3, 1]]),
    obj('Notched block', [[0, 0, 0, 4, 3, 2]], [[2, 0, 1, 4, 2, 2]]),
    obj('Base with a post', [[0, 0, 0, 4, 3, 1], [0, 1, 1, 1, 3, 3]]),
    obj('Walls and posts', [[0, 0, 0, 3, 3, 1], [0, 0, 1, 3, 1, 2], [0, 0, 2, 1, 1, 3], [2, 2, 1, 3, 3, 3]])
  ];

  // =================================================================== orthographic views
  // Each view is a grid of rays. For every ray we keep the nearest depth (or -1 if the ray misses the object)
  // and the full occupancy along the ray. An edge between two neighbouring rays is a visible line if the nearest
  // depths differ and a hidden (dashed) line if only the occupancy further back differs.
  function view(o, kind) {
    var w, h, ray;
    if (kind === 'front') { w = o.nx; h = o.nz; ray = function (i, j) { var a = []; for (var y = 0; y < o.ny; y++) a.push(has(o, i, y, j) ? y : -1); return a; }; }
    else if (kind === 'plan') { w = o.nx; h = o.ny; ray = function (i, j) { var a = []; for (var z = o.nz - 1; z >= 0; z--) a.push(has(o, i, j, z) ? z : -1); return a; }; }
    else { w = o.ny; h = o.nz; ray = function (i, j) { var a = []; for (var x = o.nx - 1; x >= 0; x--) a.push(has(o, x, i, j) ? x : -1); return a; }; }
    var near = [], prof = [];
    for (var i = 0; i < w; i++) {
      near.push([]); prof.push([]);
      for (var j = 0; j < h; j++) {
        var a = ray(i, j), n = -1;
        for (var k = 0; k < a.length; k++) if (a[k] >= 0) { n = a[k]; break; }
        near[i].push(n); prof[i].push(a.join(''));
      }
    }
    return { w: w, h: h, near: near, prof: prof };
  }
  function flipView(v) {
    return { w: v.w, h: v.h, near: v.near.slice().reverse(), prof: v.prof.slice().reverse() };
  }
  function mergeSegs(list) {            // join touching collinear segments so lines have no joints
    var groups = {};
    list.forEach(function (l) {
      var horiz = l[1] === l[3], key = (horiz ? 'h' : 'v') + (horiz ? l[1] : l[0]).toFixed(2);
      (groups[key] = groups[key] || []).push(horiz ? [l[0], l[2]] : [l[1], l[3]]);
    });
    var out = [];
    Object.keys(groups).forEach(function (k) {
      var g = groups[k].map(function (s) { return [Math.min(s[0], s[1]), Math.max(s[0], s[1])]; }).sort(function (a, b) { return a[0] - b[0]; });
      var cur = g[0].slice(), c = parseFloat(k.slice(1));
      function push() { out.push(k[0] === 'h' ? [cur[0], c, cur[1], c] : [c, cur[0], c, cur[1]]); }
      for (var i = 1; i < g.length; i++) { if (g[i][0] <= cur[1] + 0.01) cur[1] = Math.max(cur[1], g[i][1]); else { push(); cur = g[i].slice(); } }
      push();
    });
    return out;
  }
  // draw a view with its top-left corner at (x0, y0), u pixels per cube edge, into group g
  function drawView(g, v, u, x0, y0) {
    function nearAt(i, j) { return (i < 0 || j < 0 || i >= v.w || j >= v.h) ? -1 : v.near[i][j]; }
    function profAt(i, j) { return (i < 0 || j < 0 || i >= v.w || j >= v.h) ? '' : v.prof[i][j]; }
    var X = function (i) { return x0 + i * u; }, Y = function (j) { return y0 + (v.h - j) * u; };
    var vis = [], hid = [], i, j;
    for (i = 0; i < v.w; i++) for (j = 0; j < v.h; j++) if (v.near[i][j] >= 0) {
      g.appendChild(svg('rect', { x: X(i), y: Y(j + 1), width: u + 0.4, height: u + 0.4, class: 'd-soft', style: 'stroke:none', 'shape-rendering': 'crispEdges' }));
    }
    for (i = 0; i <= v.w; i++) for (j = 0; j < v.h; j++) {            // vertical edges between (i-1,j) and (i,j)
      var a = nearAt(i - 1, j), b = nearAt(i, j);
      if (a !== b) vis.push([X(i), Y(j), X(i), Y(j + 1)]);
      else if (a >= 0 && profAt(i - 1, j) !== profAt(i, j)) hid.push([X(i), Y(j), X(i), Y(j + 1)]);
    }
    for (j = 0; j <= v.h; j++) for (i = 0; i < v.w; i++) {            // horizontal edges between (i,j-1) and (i,j)
      var c = nearAt(i, j - 1), d = nearAt(i, j);
      if (c !== d) vis.push([X(i), Y(j), X(i + 1), Y(j)]);
      else if (c >= 0 && profAt(i, j - 1) !== profAt(i, j)) hid.push([X(i), Y(j), X(i + 1), Y(j)]);
    }
    vis = mergeSegs(vis); hid = mergeSegs(hid);
    hid.forEach(function (l) { g.appendChild(svg('line', { x1: l[0], y1: l[1], x2: l[2], y2: l[3], class: 'w-line-soft', 'stroke-dasharray': '4 3', style: 'stroke-width:1.6;stroke:var(--ink-2)' })); });
    vis.forEach(function (l) { g.appendChild(svg('line', { x1: l[0], y1: l[1], x2: l[2], y2: l[3], class: 'w-line', style: 'stroke-width:2;stroke-linecap:round' })); });
  }
  function viewSvg(v, label) {
    var u = 22, pad = 8, w = v.w * u + pad * 2, h = v.h * u + pad * 2;
    var root = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': label || 'An orthographic view', style: 'width:100%;height:auto;max-height:130px' });
    drawView(root, v, u, pad, pad);
    return root.outerHTML;
  }

  // third angle symbol: end view (two circles) on the left, side view of the frustum on the right, narrow end facing the circles
  function drawThirdAngleSymbol(g, x, y) {
    g.appendChild(svg('line', { x1: x - 4, y1: y + 15, x2: x + 90, y2: y + 15, class: 'w-line-soft', 'stroke-dasharray': '8 3 2 3', style: 'stroke-width:1.2' }));
    g.appendChild(svg('circle', { cx: x + 15, cy: y + 15, r: 14, class: 'w-line', style: 'stroke-width:1.8' }));
    g.appendChild(svg('circle', { cx: x + 15, cy: y + 15, r: 7, class: 'w-line', style: 'stroke-width:1.8' }));
    g.appendChild(svg('polygon', { points: [x + 44, y + 8, x + 84, y + 1, x + 84, y + 29, x + 44, y + 22].join(','), class: 'w-line', style: 'stroke-width:1.8;stroke-linejoin:round' }));
  }
  // an object's three views in third angle: front bottom-left, plan directly above it, right side directly to its right
  function thirdAngleSvg(o, width) {
    var gap = 0.9, cols = o.nx + gap + o.ny, rows = o.ny + gap + o.nz;
    var u = Math.min(30, (width - 24) / cols, 150 / rows), pad = 12;
    var w = Math.round(cols * u + pad * 2), h = Math.round(rows * u + pad * 2 + 74);
    var root = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', style: 'width:100%;height:auto;max-width:' + w + 'px', 'aria-label': 'Three views of an object in third angle projection: front view, plan above it and right side view to its right, with the third angle symbol' });
    var fx = pad, fy = pad + (o.ny + gap) * u;
    drawView(root, view(o, 'front'), u, fx, fy);
    drawView(root, view(o, 'plan'), u, fx, pad);
    drawView(root, view(o, 'right'), u, fx + (o.nx + gap) * u, fy);
    W.text(root, fx, fy + o.nz * u + 16, 'Front', 'w-text-small');
    W.text(root, fx + (o.nx + gap) * u, fy + o.nz * u + 16, 'Right side', 'w-text-small');
    drawThirdAngleSymbol(root, w - pad - 92, h - pad - 32);
    W.text(root, w - pad, h - pad - 38, 'Third angle projection', 'w-text-small', 'end');
    return root.outerHTML;
  }

  // isometric drawing from the front, right and above
  function isoSvg(o, label, thumb) {
    var u = 20, c = 0.866 * u;
    var P = function (x, y, z) { return [(x + y) * c, -((y - x) * 0.5 + z) * u]; };
    var cubes = Object.keys(o.set).map(function (k) { return k.split(',').map(Number); });
    cubes.sort(function (a, b) { return (a[0] - a[1] + a[2]) - (b[0] - b[1] + b[2]); });
    var pts = [], xs, ys;
    for (var cx = 0; cx <= o.nx; cx += o.nx) for (var cy = 0; cy <= o.ny; cy += o.ny) for (var cz = 0; cz <= o.nz; cz += o.nz) pts.push(P(cx, cy, cz));
    xs = pts.map(function (p) { return p[0]; }); ys = pts.map(function (p) { return p[1]; });
    var minX = Math.min.apply(null, xs), maxX = Math.max.apply(null, xs), minY = Math.min.apply(null, ys), maxY = Math.max.apply(null, ys);
    var pad = 10, w = Math.round(maxX - minX + pad * 2), h = Math.round(maxY - minY + pad * 2 + (thumb ? 0 : 22));
    var root = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', 'aria-label': label || 'Isometric drawing of an object', style: 'width:100%;height:auto;max-height:' + (thumb ? 150 : 210) + 'px' });
    var g = svg('g', { transform: 'translate(' + (pad - minX).toFixed(1) + ' ' + (pad - minY).toFixed(1) + ')' });
    root.appendChild(g);
    function poly(cls, a, stroke) {
      g.appendChild(svg('polygon', { points: a.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '), class: cls, style: 'stroke:' + stroke + ';stroke-width:0.8;stroke-linejoin:round' }));
    }
    function edge(a, b) { g.appendChild(svg('line', { x1: a[0].toFixed(1), y1: a[1].toFixed(1), x2: b[0].toFixed(1), y2: b[1].toFixed(1), class: 'w-line', style: 'stroke-width:1.8;stroke-linecap:round' })); }
    cubes.forEach(function (q) {
      var x = q[0], y = q[1], z = q[2], faces = [];
      // face: normal, four corners, and its four edges as [direction-of-neighbour, corner a, corner b]
      if (!has(o, x, y, z + 1)) faces.push({ n: [0, 0, 1], cls: 'd-surface', s: 'var(--surface)', c: [[x, y, z + 1], [x + 1, y, z + 1], [x + 1, y + 1, z + 1], [x, y + 1, z + 1]], e: [[[0, -1, 0], 0, 1], [[1, 0, 0], 1, 2], [[0, 1, 0], 2, 3], [[-1, 0, 0], 3, 0]] });
      if (!has(o, x, y - 1, z)) faces.push({ n: [0, -1, 0], cls: 'd-soft', s: 'var(--accent-soft)', c: [[x, y, z], [x + 1, y, z], [x + 1, y, z + 1], [x, y, z + 1]], e: [[[0, 0, -1], 0, 1], [[1, 0, 0], 1, 2], [[0, 0, 1], 2, 3], [[-1, 0, 0], 3, 0]] });
      if (!has(o, x + 1, y, z)) faces.push({ n: [1, 0, 0], cls: 'd-surface2', s: 'var(--surface-2)', c: [[x + 1, y, z], [x + 1, y + 1, z], [x + 1, y + 1, z + 1], [x + 1, y, z + 1]], e: [[[0, 0, -1], 0, 1], [[0, 1, 0], 1, 2], [[0, 0, 1], 2, 3], [[0, -1, 0], 3, 0]] });
      faces.forEach(function (f) {
        var pr = f.c.map(function (p) { return P(p[0], p[1], p[2]); });
        poly(f.cls, pr, f.s);
        f.e.forEach(function (e) {
          var d = e[0], n = f.n;
          var concave = has(o, x + d[0] + n[0], y + d[1] + n[1], z + d[2] + n[2]);
          var coplanar = !concave && has(o, x + d[0], y + d[1], z + d[2]);
          if (!coplanar) edge(pr[e[1]], pr[e[2]]);
        });
      });
    });
    if (!thumb) {
      var f1 = P(o.nx / 2, 0, 0), f2 = P(o.nx, o.ny / 2, 0);
      W.text(g, f1[0] - 6, f1[1] + 18, 'Front', 'w-text-small', 'end');
      W.text(g, f2[0] + 6, f2[1] + 18, 'Right', 'w-text-small', 'start');
    }
    return root.outerHTML;
  }
  function viewKey(o) { return ['front', 'plan', 'right'].map(function (k) { return viewSvg(view(o, k)); }).join('|'); }

  var KINDS = { front: 'front view', plan: 'plan (the view from above)', right: 'right side view' };
  var KIND_SHORT = { front: 'front view', plan: 'plan', right: 'right side view' };
  function pickOne(a) { return a[Math.floor(Math.random() * a.length)]; }

  function questionViews() {
    var o = pickOne(OBJECTS), kind = pickOne(['front', 'plan', 'right']);
    var correctView = view(o, kind), correct = viewSvg(correctView);
    var seen = {}; seen[correct] = 1;
    var cands = [];
    ['front', 'plan', 'right'].filter(function (k) { return k !== kind; }).forEach(function (k) { cands.push({ html: viewSvg(view(o, k)), why: 'That is the ' + KIND_SHORT[k] + ' of this object, not the ' + KIND_SHORT[kind] + '.' }); });
    cands.push({ html: viewSvg(flipView(correctView)), why: 'That is a mirror image. Check which side of the view the features are on.' });
    W.shuffle(OBJECTS.filter(function (x) { return x !== o; })).forEach(function (x) { cands.push({ html: viewSvg(view(x, kind)), why: 'That ' + KIND_SHORT[kind] + ' belongs to a different object.' }); });
    var chosen = [{ html: correct, ok: true }];
    cands.forEach(function (c) { if (chosen.length < 4 && !seen[c.html]) { seen[c.html] = 1; chosen.push({ html: c.html, ok: false, why: c.why }); } });
    return { prompt: 'This object is drawn in isometric. Which drawing is its <strong>' + KINDS[kind] + '</strong> in third angle projection?', figure: isoSvg(o, 'Isometric drawing of the ' + o.name.toLowerCase()), options: W.shuffle(chosen),
      right: 'Correct. ' + (kind === 'front' ? 'The front view looks at the face marked Front, with the left-to-right order unchanged.' : kind === 'plan' ? 'The plan looks straight down; its top edge is the back of the object.' : 'The right side view looks from the right, so the front of the object is on its left.') };
  }
  function questionIso() {
    var o = pickOne(OBJECTS), key = viewKey(o);
    var cands = [{ o: mirror(o, 'x'), why: 'This is a mirror image: the feature is on the wrong end. Compare it with the front view.' }, { o: mirror(o, 'y'), why: 'This has the features at the wrong end front to back. Compare it with the plan.' }];
    var cubes = Object.keys(o.set);
    var rk = pickOne(cubes).split(',').map(Number);
    cands.push({ o: toggle(o, rk[0], rk[1], rk[2]), why: 'One cube is missing or extra. Check every view against it.' });
    W.shuffle(OBJECTS.filter(function (x) { return x !== o; })).forEach(function (x) { cands.push({ o: x, why: 'That is a different object.' }); });
    var chosen = [{ html: isoSvg(o, 'Isometric option', true), ok: true }], seen = {}; seen[chosen[0].html] = 1;
    cands.forEach(function (c) {
      var h = isoSvg(c.o, 'Isometric option', true);
      if (chosen.length < 4 && !seen[h] && viewKey(c.o) !== key && Object.keys(c.o.set).length) { seen[h] = 1; chosen.push({ html: h, ok: false, why: c.why }); }
    });
    return { prompt: 'These three views are in third angle projection. Which isometric drawing shows the object?', figure: thirdAngleSvg(o, 420), options: W.shuffle(chosen), right: 'Correct. The plan gave the length and width, the front the length and height, and the side view settled which end each feature is at.' };
  }

  W.register('ortho-trainer', 'Orthographic trainer', function (body, W) {
    var mode = 'views', q = null, right = 0, asked = 0, firstTry = true, done = false;
    var seg = W.segmented('Direction', [['views', 'Isometric to views'], ['iso', 'Views to isometric']], mode, function (v) { mode = v; seg.update(v); right = 0; asked = 0; next(); });
    var stage = el('div', { class: 'w-scenario' });
    var score = el('p', { class: 'w-progress' });
    var nav = el('div', { class: 'w-actions' });
    append(body, [
      W.intro('Third angle projection puts the <strong>plan above the front view</strong> and the <strong>right side view to the right of it</strong>, as if the object sat inside a glass box and you drew what you saw on each face. The symbol in the corner tells the reader which system is used. Solid lines are visible edges and dashed lines are hidden detail. Objects are made of unit cubes, so every dimension is a whole number of units.'),
      seg, score, stage, nav,
      W.source('Drawings are generated from the objects by projecting each of the three directions. Conventions follow BS 8888 and ISO 5456-2.')
    ]);
    function next() {
      q = mode === 'views' ? questionViews() : questionIso(); firstTry = true; done = false;
      clear(stage); clear(nav);
      stage.appendChild(el('p', { class: 'w-scenario-prompt', html: q.prompt }));
      stage.appendChild(el('div', { class: 'w-scenario-figure', html: q.figure }));
      var fb = W.status('w-feedback'), grid = el('div', { class: 'w-drill-pics' });
      q.options.forEach(function (o, oi) {
        var b = el('button', { type: 'button', class: 'w-drill-pic-btn', html: o.html, 'aria-label': 'Option ' + (oi + 1) });
        b.addEventListener('click', function () {
          if (done) return;
          if (o.ok) {
            done = true; asked++; if (firstTry) right++;
            b.classList.add('is-right');
            Array.prototype.forEach.call(grid.children, function (x) { x.setAttribute('aria-disabled', 'true'); });
            fb.className = 'w-feedback is-right'; fb.innerHTML = q.right;
            nav.appendChild(el('button', { type: 'button', class: 'btn-primary', text: 'Next question', on: { click: next } }));
            score.textContent = right + ' right first time out of ' + asked + '.';
          } else {
            firstTry = false; b.classList.add('is-wrong'); b.setAttribute('aria-disabled', 'true');
            fb.className = 'w-feedback is-wrong'; fb.textContent = o.why;
          }
        });
        grid.appendChild(b);
      });
      stage.appendChild(grid); stage.appendChild(fb);
      if (!asked) score.textContent = 'Choose the correct drawing.';
    }
    next();
  });

  // =================================================================== scale (B2.2.2)
  W.register('scale-calc', 'Scale calculator', function (body, W) {
    W.calculator(body, {
      intro: 'A scale model is made at a ratio 1 : n, so every length on it is n times smaller than the real object. To find the real size, multiply the length you measure on the model by n. Try the presets, then change the numbers. The examples are written for this book.',
      inputs: [
        { key: 'm', label: 'Length measured on the model', unit: 'mm', type: 'number', min: 0, value: 85 },
        { key: 'n', label: 'Scale 1 : n, with n =', type: 'number', min: 1, value: 20 }
      ],
      presets: [
        { label: '1:20 shelter, 85 mm', values: { m: 85, n: 20 } },
        { label: '1:10 chair, 45 mm', values: { m: 45, n: 10 } },
        { label: '1:50 bridge, 240 mm', values: { m: 240, n: 50 } },
        { label: '1:5 handle, 30 mm', values: { m: 30, n: 5 } }
      ],
      formula: function (v) { return 'Real length = length on model × n = ' + W.sig(v.m, 4) + ' mm × ' + W.sig(v.n, 4); },
      compute: function (v) {
        var real = v.m * v.n;
        return [
          { label: 'Real length', value: W.sig(real, 4), unit: 'mm' },
          { label: 'In metres', value: W.sig(real / 1000, 4), unit: 'm', note: real >= 1000 ? '' : '(under a metre)' }
        ];
      },
      source: 'Scale is the ratio of model size to real size (1:20 means one twentieth). Strength, weight and the feel of a space do not scale in proportion, so a scale model cannot show them.'
    });
  });

  // =================================================================== fidelity planner (B2.2.2, B2.2.6)
  var MODELS = [
    { key: 'sketch', name: 'Annotated sketch', info: 'Shows whether an idea is understood and gives early reactions in minutes. It cannot give a measurement of size, force or fit.' },
    { key: 'card', name: 'Full-size card or foam model (low fidelity)', info: 'Shows size, proportion and fit in the hand or the room, cheaply. It says nothing about finish, weight or strength.' },
    { key: 'aesthetic', name: 'Finished appearance model (high fidelity in looks)', info: 'Shows colour, finish and weight so a client can judge appearance. It does not work and costs the most time.' },
    { key: 'print', name: '3D-printed functional prototype (medium fidelity)', info: 'Works like the product, so users can operate it and force or fit can be measured. It is not made of the final material.' },
    { key: 'fea', name: 'CAD solid model with FEA', info: 'Predicts stress and deflection before anything is made and shows where to look. It is only as good as the loads and material data entered, and needs a physical test to confirm.' },
    { key: 'drawing', name: 'Dimensioned orthographic drawing', info: 'Gives a maker exact sizes, tolerances, materials and finishes. It cannot tell you whether a user likes it or can use it.' }
  ];
  function planScenario(prompt, right, why, extra) {
    return { prompt: prompt, why: why, options: MODELS.map(function (m) {
      return { text: m.name, ok: m.key === right, why: m.key === right ? why : ((extra && extra[m.key] ? extra[m.key] + ' ' : '') + m.info) };
    }) };
  }
  W.register('fidelity-planner', 'Fidelity planner', function (body, W) {
    W.matcher(body, {
      intro: 'Every model should be the cheapest one that can answer the question in hand. For each design question, choose the model that will give the data or feedback needed. The feedback says what each model can and cannot show. The scenarios are written for this book.',
      shuffle: true, shuffleOptions: false,
      scenarios: [
        planScenario('A client must approve the colour, finish and weight of a new kettle before it goes ahead.', 'aesthetic', 'A client cannot be asked to imagine. A finished, weighted model lets them judge look and feel, which a card model or a drawing cannot show.'),
        planScenario('Can a person with arthritis open a new lid with one hand, using the force they have?', 'print', 'The lid must work, and the force needed must be measured with real users. A printed functional prototype can be operated and measured; a card model cannot reproduce the opening force.', { card: 'Card has no spring or friction like the real lid.' }),
        planScenario('Will a shelf bracket be strong enough, and where would it crack first?', 'fea', 'A solid CAD model with FEA shows the stress and the weak point before anything is made, and the result can then be checked on a printed or machined part.', { drawing: 'A drawing carries sizes, not predicted stress.' }),
        planScenario('A workshop must make a part that fits another to within 0.1 mm.', 'drawing', 'Only a dimensioned orthographic drawing carries sizes, tolerances, materials and finishes without ambiguity, so the workshop can make the part without the designer present.'),
        planScenario('Is a new handheld device the right size for users with small and large hands?', 'card', 'Fit in the hand is judged at full size. A card or foam model in the hands of users at the 5th and 95th percentiles answers it in an afternoon, and screens mislead about size.', { fea: 'FEA says nothing about how a hand holds a device.' }),
        planScenario('At the start of a project, does a user understand the idea of a lock built into the bicycle rack?', 'sketch', 'The idea is still cheap to change. An annotated sketch, shown to users in minutes, tests whether the idea is understood, which is all the question needs.', { aesthetic: 'A finished model would waste weeks before the idea has been tested.' })
      ],
      source: 'Model types follow A2.2 and B2.2. The rule is to use the lowest fidelity that can answer the question, because the time saved buys more iterations.'
    });
  });

  // =================================================================== FEA reader (B2.2.4)
  // A simplified stand-in for an FEA solution: beam-bending stress along an L-shaped bracket, with a stress
  // concentration at the inside corner that falls as the fillet radius grows. Not a real finite element solve.
  var BR = { L: 100, H: 60, b: 30 };
  var MATS = {
    al: { name: 'Aluminium 6061-T6', yield: 276 },
    steel: { name: 'Mild steel S275', yield: 275 },
    pla: { name: 'PLA, 3D printed', yield: 50 }
  };
  function inBracket(x, y, p) {
    var t = p.t, r = p.r;
    if (x <= t && y <= BR.H) return true;
    if (x > t && x <= BR.L && y <= t) return true;
    if (r > 0 && x > t && x <= t + r && y > t && y <= t + r) { var dx = x - (t + r), dy = y - (t + r); return dx * dx + dy * dy >= r * r; }
    return false;
  }
  function vonMises(x, y, p) {
    var t = p.t, F = p.F, b = BR.b, L = BR.L, H = BR.H, sig, tau;
    if (x <= t) {
      var g = y <= t ? 1 : Math.max(0.15, 1 - 0.85 * (y - t) / (H - t));
      var c = x - t / 2;
      sig = 12 * F * (L - t / 2) * g * c / (b * t * t * t);
      tau = 0.75 * F / (b * t) * (1 - Math.pow(2 * c / t, 2)) * g;
    } else {
      var c2 = Math.min(y, t) - t / 2;
      sig = 12 * F * (L - x) * c2 / (b * t * t * t);
      tau = 1.5 * F / (b * t) * (1 - Math.pow(2 * c2 / t, 2));
    }
    // distance from the stress raiser: the sharp corner point, or with a fillet the curved fillet surface,
    // so the peak sits on the surface of the fillet where a real analysis puts it
    var d = p.r > 0 ? Math.max(0, Math.sqrt((x - t - p.r) * (x - t - p.r) + (y - t - p.r) * (y - t - p.r)) - p.r)
                    : Math.sqrt((x - t) * (x - t) + (y - t) * (y - t));
    var Kt = Math.min(4, 1 + 0.9 * Math.sqrt(t / Math.max(p.r, 1)));
    var ell = Math.max(1.5, 0.3 * t + 0.5 * p.r);
    return Math.sqrt(sig * sig + 3 * tau * tau) * (1 + (Kt - 1) * Math.exp(-d / ell));
  }
  function feaSolve(p) {
    var peak = 0, px = 0, py = 0, cells = [], step = 0.5;
    for (var x = step / 2; x < BR.L; x += step) for (var y = step / 2; y < BR.H; y += step) {
      if (!inBracket(x, y, p)) continue;
      var s = vonMises(x, y, p);
      cells.push([x, y, s]);
      if (s > peak) { peak = s; px = x; py = y; }
    }
    var nominal = 6 * p.F * (BR.L - p.t) / (BR.b * p.t * p.t);
    return { cells: cells, peak: peak, px: px, py: py, nominal: nominal, Kt: Math.min(4, 1 + 0.9 * Math.sqrt(p.t / Math.max(p.r, 1))) };
  }
  function feaColour(f) { f = Math.max(0, Math.min(1, f)); return 'hsl(' + Math.round(240 * (1 - f)) + ',85%,50%)'; }
  function feaDraw(root, p, w, fixed, showLoad) {
    var sol = feaSolve(p), mat = MATS[p.mat];
    var sc = Math.min(3.2, (w - 70) / BR.L), ox = 44, oy = 22 + BR.H * sc;
    var scaleMax = fixed ? mat.yield : sol.peak;
    // wall
    root.appendChild(svg('rect', { x: ox - 16, y: oy - BR.H * sc - 6, width: 16, height: BR.H * sc + 6, class: 'd-surface2' }));
    for (var k = 0; k < BR.H * sc + 6 - 9; k += 9) root.appendChild(svg('line', { x1: ox - 16, y1: oy - BR.H * sc - 6 + k + 8, x2: ox, y2: oy - BR.H * sc - 6 + k, class: 'w-line-soft', style: 'stroke-width:1' }));
    W.text(root, ox - 20, oy - BR.H * sc / 2, 'wall', 'w-text-small', 'end');
    sol.cells.forEach(function (c) {
      root.appendChild(svg('rect', { x: (ox + (c[0] - 0.25) * sc).toFixed(2), y: (oy - (c[1] + 0.25) * sc).toFixed(2), width: (0.5 * sc + 0.4).toFixed(2), height: (0.5 * sc + 0.4).toFixed(2), fill: feaColour(c[2] / scaleMax), 'shape-rendering': 'crispEdges' }));
    });
    // load arrow at the arm tip
    if (showLoad !== false) {
      var lx = ox + (BR.L - 4) * sc, ly = oy - p.t * sc;
      W.arrow(root, lx, ly - 46, lx, ly - 1, 'w-arrow');
      W.text(root, lx, ly - 52, 'F = ' + p.F + ' N', 'w-text-small', 'end');
    }
    // legend
    var lgY = oy + 40, lgW = BR.L * sc, n = 40;
    W.text(root, ox, lgY - 20, 'Von Mises stress (MPa)', 'w-text', 'start');
    W.text(root, ox, lgY - 6, fixed ? 'Scale: 0 to the yield strength' : 'Scale: 0 to this plot’s own maximum', 'w-text-small', 'start');
    for (var i = 0; i < n; i++) root.appendChild(svg('rect', { x: (ox + i * lgW / n).toFixed(2), y: lgY, width: (lgW / n + 0.5).toFixed(2), height: 14, fill: feaColour((i + 0.5) / n) }));
    root.appendChild(svg('rect', { x: ox, y: lgY, width: lgW, height: 14, class: 'w-line', style: 'stroke-width:1' }));
    for (var j = 0; j <= 4; j++) {
      var tx = ox + j / 4 * lgW;
      root.appendChild(svg('line', { x1: tx, y1: lgY + 14, x2: tx, y2: lgY + 19, class: 'w-axis' }));
      W.text(root, tx, lgY + 33, W.fmt(scaleMax * j / 4, scaleMax < 100 ? 1 : 0), 'w-tick', j === 0 ? 'start' : (j === 4 ? 'end' : 'middle'));
    }
    return { sol: sol, mat: mat, scaleMax: scaleMax, height: lgY + 40 };
  }
  function feaSvg(p, w, fixed, showLoad) {
    var sc = Math.min(3.2, (w - 70) / BR.L), h = Math.round(22 + BR.H * sc + 40 + 40);
    var root = svg('svg', { viewBox: '0 0 ' + w + ' ' + h, role: 'img', class: 'w-svg', 'aria-label': 'Colour map of von Mises stress on an L-shaped bracket with its colour legend' });
    feaDraw(root, p, w, fixed, showLoad);
    return root;
  }
  function feaText(p, sol) {
    var mat = MATS[p.mat], sf = mat.yield / sol.peak;
    var where = (Math.abs(sol.px - p.t) < 6 + p.r && Math.abs(sol.py - p.t) < 6 + p.r) ? 'at the inside corner, where the arm meets the plate' : 'on the surface close to the wall';
    var html = '<p><strong>Peak stress ' + W.sig(sol.peak, 3) + ' MPa</strong> ' + where + '. Away from the corner the bending stress is about ' + W.sig(sol.nominal, 3) + ' MPa, so the corner raises it by a factor of about ' + W.sig(sol.peak / sol.nominal, 2) + '.</p>';
    html += '<p class="w-formula">Factor the software reports (yield ÷ peak stress) = ' + mat.yield + ' ÷ ' + W.sig(sol.peak, 3) + ' = <strong>' + W.sig(sf, 3) + '</strong></p>';
    var act;
    if (sf < 1) act = 'Below 1: this part is predicted to yield. Add or enlarge the fillet at the inside corner, thicken the section, reduce the load or choose a stronger material, then run it again.';
    else if (sf < 1.5) act = 'Barely safe. Most designs want more margin than this, so enlarge the corner fillet or thicken the arm.';
    else if (sf > 6) act = 'Far above what is needed. The blue regions carry almost no load, so the part could be thinner or lighter, saving material and cost.';
    else act = 'A reasonable margin for a well-understood part. Check that the load and material data entered are right.';
    return html + '<p>' + act + '</p><p class="w-result-note">Software usually reports a yield-based factor like this one. How a factor is calculated and designed with is HL work in A3.2 and B3.2.</p>';
  }
  W.register('fea-reader', 'Read the FEA', function (body, W) {
    W.sliderChart(body, {
      intro: 'A shelf bracket carries a load F at the tip of its arm. The colour map shows von Mises stress: <strong>red is high, blue is low</strong>, and the legend underneath says what each colour means. Change the load, thickness, corner fillet and material and watch where the red appears. Switch the legend between each plot’s own maximum and a fixed scale up to yield to see why colours alone prove nothing. The stress field here is a simplified calculation (beam bending with a stress concentration at the corner), not a real finite element solve.',
      width: 520,
      height: function (w) { var sc = Math.min(3.2, (w - 70) / BR.L); return Math.round(22 + BR.H * sc + 40 + 40); },
      ariaLabel: 'Colour map of von Mises stress on an L-shaped bracket with its legend',
      params: [
        { key: 'F', label: 'Load F', unit: 'N', min: 50, max: 400, step: 10, value: 150 },
        { key: 't', label: 'Thickness t', unit: 'mm', min: 4, max: 12, step: 1, value: 6 },
        { key: 'r', label: 'Corner fillet radius', unit: 'mm', min: 0, max: 10, step: 1, value: 3 },
        { key: 'mat', type: 'choice', label: 'Material', options: [['al', 'Aluminium'], ['steel', 'Steel'], ['pla', 'Printed PLA']], value: 'al' },
        { key: 'scale', type: 'choice', label: 'Legend scale', options: [['auto', 'Own maximum'], ['fixed', 'Fixed to yield']], value: 'auto' }
      ],
      presets: [
        { label: 'Sharp corner', values: { r: 0 } },
        { label: 'Big fillet', values: { r: 10 } },
        { label: 'Over-built', values: { F: 60, t: 12, r: 8 } },
        { label: 'Printed in PLA', values: { mat: 'pla' } }
      ],
      draw: function (root, v, g) { feaDraw(root, v, g.w, v.scale === 'fixed'); },
      readout: function (v) { return feaText(v, feaSolve(v)); },
      source: 'Bracket: 100 mm arm, 60 mm plate, 30 mm wide. Yield strengths are typical handbook values: 6061-T6 aluminium 276 MPa, S275 steel 275 MPa, printed PLA about 50 MPa (lower across layers). Colour scale: blue (low) to red (high).'
    });
  });

  W.register('fea-quiz', 'Read the plot', function (body, W) {
    function plot(p, fixed, showLoad) { return feaSvg(p, 420, fixed, showLoad).outerHTML; }
    var base = { F: 150, t: 6, r: 3, mat: 'al' };
    var sharp = { F: 150, t: 6, r: 0, mat: 'al' };
    var a = { F: 100, t: 6, r: 3, mat: 'al' }, b = { F: 400, t: 6, r: 3, mat: 'al' };
    var over = { F: 60, t: 12, r: 8, mat: 'al' };
    var pla = { F: 150, t: 6, r: 3, mat: 'pla' };
    var peakA = feaSolve(a).peak, peakB = feaSolve(b).peak, peakPla = feaSolve(pla).peak, peakBase = feaSolve(base).peak;
    var twoPlots = '<div style="display:grid;grid-template-columns:1fr 1fr;gap:6px">' + plot(a, false, false) + plot(b, false, false) + '</div>';
    W.matcher(body, {
      intro: 'Four plots to read, each with a question. The bracket is the one from the reader above. Read the legend before you read the colours.',
      shuffle: false,
      scenarios: [
        { prompt: 'Where will this aluminium bracket start to crack?', figure: plot(sharp, false),
          options: [
            { text: 'At the inside corner where the arm meets the plate', ok: true, why: 'The red is at the sharp inside corner, a stress concentration. Adding a fillet spreads the stress and lowers the peak.' },
            { text: 'At the tip of the arm where the load is applied', ok: false, why: 'The tip is blue: the bending moment there is zero because the load acts at that point. Stress builds up towards the wall.' },
            { text: 'At the top of the plate, far from the arm', ok: false, why: 'That region is blue to green. The red is where the section carries the largest moment, next to the corner.' },
            { text: 'Everywhere equally, because the bracket is one material', ok: false, why: 'Stress depends on shape and load, not only on material. The plot shows it varies widely.' }
          ] },
        { prompt: 'The two plots below show the same bracket with different loads. Their colours look identical. Which statement is correct?', figure: twoPlots,
          options: [
            { text: 'The right-hand bracket is more highly stressed: its legend runs up to about ' + W.sig(peakB, 3) + ' MPa, against ' + W.sig(peakA, 3) + ' MPa on the left.', ok: true, why: 'Each plot is coloured relative to its own maximum, so the legend numbers decide. The peak is ' + W.sig(peakB / peakA, 2) + ' times higher on the right, matching the 4 times larger load.' },
            { text: 'They are equally stressed, because the colours match.', ok: false, why: 'Colours mean nothing without the legend. Both plots run from blue to red, but red means a different number on each.' },
            { text: 'The left-hand bracket is more highly stressed, because its red is brighter.', ok: false, why: 'The reds are the same. Compare the numbers on the legends instead.' },
            { text: 'Neither: FEA colour maps cannot be compared.', ok: false, why: 'They can, once you read the numbers on the legends, or set both to the same fixed scale.' }
          ] },
        { prompt: 'This plot uses a fixed legend from 0 to the yield strength, and the bracket is almost all blue. What should the designer do next?', figure: plot(over, true),
          options: [
            { text: 'Remove material, for example make the arm thinner, then run it again', ok: true, why: 'Blue means stress far below yield, so most of the material is carrying very little. Thinning it saves weight and cost, as long as the safety factor stays adequate.' },
            { text: 'Add a larger fillet to the inside corner', ok: false, why: 'The fillet reduces a concentration, but there is no peak to reduce here: the stress is far below yield.' },
            { text: 'Change to a stronger material', ok: false, why: 'The part is already far stronger than the load needs, so a stronger material would add cost for nothing.' },
            { text: 'Increase the load until it turns red', ok: false, why: 'The load is set by the product’s use, not chosen to colour the plot.' }
          ] },
        { prompt: 'This printed PLA bracket is coloured to its own maximum, so it shows red at the corner. The legend peak is ' + W.sig(peakPla, 3) + ' MPa and the yield strength of printed PLA is about 50 MPa. Is the bracket safe?', figure: plot(pla, false),
          options: [
            { text: 'No: the peak is above yield, so it is predicted to deform or break, and the colour scale hides it', ok: true, why: 'The safety factor is 50 ÷ ' + W.sig(peakPla, 3) + ' = ' + W.sig(50 / peakPla, 2) + ', below 1. Red only means “highest on this plot”, not “dangerous” or “safe”.' },
            { text: 'Yes, because red is the highest colour and the plot has no larger colour.', ok: false, why: 'Red is the top of the plot’s own scale, not a limit of the material. Compare the number with the yield strength.' },
            { text: 'Yes, because the part is printed so it is lighter.', ok: false, why: 'Weight does not make a part safe. Compare the peak stress with the yield strength.' },
            { text: 'It cannot be known without another plot.', ok: false, why: 'The legend peak and the yield strength are enough: ' + W.sig(peakPla, 3) + ' MPa against 50 MPa.' }
          ] }
      ],
      source: 'The same simplified bracket model as in the reader. Peak values in the feedback come from that model, not from a finite element solve.'
    });
  });

  // =================================================================== print check (B2.2.5)
  W.register('print-check', 'Ready to print?', function (body, W) {
    W.sorter(body, {
      intro: 'You are about to send CAD models to an FDM (filament) 3D printer with a 0.4 mm nozzle. For each feature, decide whether it prints as modelled, needs the model fixed, or needs reorienting or supports. The rules follow B2.2.5.',
      shuffle: true,
      categories: [
        { key: 'ok', label: 'Prints as modelled' },
        { key: 'fix', label: 'Fix the model' },
        { key: 'orient', label: 'Reorient or add supports' }
      ],
      items: [
        { text: 'A wall 0.6 mm thick.', cat: 'fix', why: 'Walls thinner than about 1 to 1.2 mm print weak or not at all with a 0.4 mm nozzle. Thicken it.' },
        { text: 'A shelf that sticks out at 70° from the vertical, with nothing beneath.', cat: 'orient', why: 'Overhangs steeper than about 45° from the vertical sag. Reorient the part or plan supports.' },
        { text: 'Two mating parts modelled with 0.3 mm clearance between them.', cat: 'ok', why: '0.2 to 0.5 mm of clearance lets printed parts fit without fusing or binding.' },
        { text: 'A model with a small gap where two faces do not meet.', cat: 'fix', why: 'The slicer needs a closed, watertight solid. Repair the gap or the file may not slice or may print wrongly.' },
        { text: 'A wall leaning 30° from the vertical.', cat: 'ok', why: 'Under about 45° from the vertical a layer is supported well enough by the one below it.' },
        { text: 'A thin hook printed standing up, so the layers run across its root.', cat: 'orient', why: 'A part is weakest between layers. Lay it so the layers run along the hook, not across the root.' },
        { text: 'A peg and its hole both modelled at exactly 5.0 mm.', cat: 'fix', why: 'With no clearance the printed peg will not enter the hole. Model the hole nearer 5.4 mm, or allow 0.2 to 0.5 mm.' },
        { text: 'A closed solid, walls at least 2 mm, flat base on the bed.', cat: 'ok', why: 'It is a watertight solid with sensible walls and a stable base, so it prints as modelled.' }
      ],
      source: 'FDM guidance (B2.2.5): walls of about 1 to 1.2 mm or more and overhangs under about 45° from the vertical, as in the course textbook (p113); the 0.2 to 0.5 mm clearance is an example value written for this book. Limits vary with machine and material.'
    });
  });
})();


/* ---- B3.1.js ---- */
/* B3.1 Material selection: identify a material, sort aesthetic factors, weigh criteria to a ranked shortlist, sort evidence.
   The select-and-justify tool reuses the 25 materials of the A3.1 property explorer (DTW.materials). */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear;

  // ------------------------------------------------------------------ identify the material (B3.1.1)
  function opts(right, why, others) {
    var list = [{ text: right, ok: true, why: why }];
    others.forEach(function (o) { list.push({ text: o[0], ok: false, why: o[1] }); });
    return list;
  }
  W.register('material-matcher', 'Identify the material', function (body, W) {
    W.matcher(body, {
      intro: 'A scenario gives a product and its demands. Screen the four candidates against the constraints, then pick the one that wins. The feedback names the property that puts the winner on top and the one that rules out each rival. The scenarios are written for this book.',
      shuffle: true,
      scenarios: [
        { prompt: 'A camping mug must survive being dropped on rocks, be safe for boiling water, and cost little to make in thousands.',
          options: opts('Stainless steel (304)', 'It is tough, food safe, handles boiling water and does not corrode. It is heavier than a polymer, which is the trade-off.', [
            ['Soda-lime glass', 'Glass is food safe but brittle: a drop on rock breaks it, and boiling water on cold glass can crack it by thermal shock.'],
            ['PLA', 'PLA softens at about 55 to 60 °C, well below the boiling point, so it would deform in a hot drink.'],
            ['Natural rubber', 'Rubber is flexible, not stiff enough to hold shape as a mug, and is not the usual choice for food contact with hot liquid.']]) },
        { prompt: 'A shop-sign panel must be clear, stiff enough to hold its shape outdoors, and easy to cut cleanly with a laser.',
          options: opts('Acrylic (PMMA)', 'It is transparent, stiff and weathers well, and it cuts to a clean polished edge with a laser.', [
            ['HDPE', 'HDPE is flexible, and translucent or opaque at useful thicknesses, so it is not clear.'],
            ['Mild steel', 'Steel is opaque and would rust outdoors without a coating.'],
            ['Glass-fibre composite (GRP)', 'GRP can be translucent but not clear, and it is neither easy nor clean to laser cut.']]) },
        { prompt: 'The frame of a racing bicycle must be as stiff and light as possible, and the budget is generous.',
          options: opts('Carbon-fibre composite (CFRP)', 'It has the highest stiffness and strength for its weight of these four, which is what the brief asks for, and the cost is accepted.', [
            ['Mild steel', 'Steel is strong, but at 7800 kg/m³ it is far too heavy when weight is the objective.'],
            ['Polypropylene', 'Polypropylene is light, but its stiffness is a small fraction of what a frame needs.'],
            ['Natural rubber', 'Rubber is far too flexible to carry a rider.']]) },
        { prompt: 'Small gears for a toy motor must resist wear, run with little friction and be moulded cheaply in large numbers.',
          options: opts('Nylon 6,6', 'Nylon is tough and wear resistant with low friction, and it injection moulds cheaply, which is why it is a standard gear material.', [
            ['Rigid PVC', 'PVC is stiff but brittle at the tooth, and it does not have the low friction and wear resistance of nylon.'],
            ['Soda-lime glass', 'Glass is hard but brittle, and cannot be moulded cheaply into small precise gears.'],
            ['Copper', 'Copper is heavy, costly and soft, and it wears quickly as a gear.']]) }
      ],
      source: 'Property comparisons use the typical values in the A3.1 property explorer. The scenarios are examples written for this book; real selection checks a data sheet.'
    });
  });

  // ------------------------------------------------------------------ aesthetic sorter (B3.1.2)
  W.register('aesthetic-sorter', 'Texture, form, colour or finish?', function (body, W) {
    W.sorter(body, {
      intro: 'The guide names three aesthetic characteristics of a material, texture, form and colour, and says they can be enhanced by finishing techniques. Sort each description.',
      shuffle: true,
      categories: [
        { key: 'texture', label: 'Texture' },
        { key: 'form', label: 'Form' },
        { key: 'colour', label: 'Colour' },
        { key: 'finish', label: 'Finishing technique' }
      ],
      items: [
        { text: 'The warm, visible grain of an oak table top.', cat: 'texture', why: 'Grain and warmth are how a surface feels and looks, which is texture.' },
        { text: 'A polymer that flows into complex curves and snap-fits in one injection-moulding operation.', cat: 'form', why: 'It is about the shapes the material allows cheaply, which is form.' },
        { text: 'Copper’s reddish-brown, which slowly turns green as it ages.', cat: 'colour', why: 'The colour belongs to the material itself (self-colour), so it is a colour characteristic.' },
        { text: 'Anodising an aluminium case so that it is a durable blue.', cat: 'finish', why: 'Anodising is a process applied to the surface to change colour and durability, so it is a finishing technique.' },
        { text: 'The cold, smooth feel of a glass in the hand.', cat: 'texture', why: 'How the surface feels in the hand is texture.' },
        { text: 'Sheet metal that folds into crisp thin edges but cannot be pressed into deep sculpted curves.', cat: 'form', why: 'The limits on the shapes a material can take are about form.' },
        { text: 'Clear acrylic that you can see straight through.', cat: 'colour', why: 'Transparency is part of the material’s own colour appearance (a self-colour), not a surface process.' },
        { text: 'Sandblasting a glass bottle to leave a frosted surface.', cat: 'finish', why: 'Sandblasting is a finishing technique that changes the texture of the surface.' }
      ],
      source: 'Categories follow B3.1.2 in the guide. Items are examples written for this book.'
    });
  });

  // ------------------------------------------------------------------ select and justify (B3.1.3)
  // The same 25 materials as the A3.1 property explorer. Strength, density and cost class come from that data;
  // appearance and sustainability are example judgements on a 1 to 5 scale, not measurements.
  var JUDGE = {
    mild: [2, 3], spring: [2, 3], stainless: [4, 4], castiron: [2, 3], alu: [3, 3], copper: [4, 3], brass: [4, 3], titanium: [4, 2],
    hdpe: [2, 4], pp: [2, 4], pvc: [1, 1], abs: [2, 2], pmma: [3, 2], nylon: [2, 2], pc: [2, 2], pla: [2, 3], epoxy: [2, 1], rubber: [3, 3],
    oak: [5, 5], pine: [4, 5], bamboo: [4, 5], gfrp: [2, 1], cfrp: [3, 1], glass: [4, 3], concrete: [2, 2]
  };
  var CRIT = [
    { key: 'str', name: 'Strength', hint: 'tensile strength, log scale' },
    { key: 'lig', name: 'Lightness', hint: 'low density' },
    { key: 'cos', name: 'Low cost', hint: 'cost class' },
    { key: 'fee', name: 'Feel and look', hint: 'judgement' },
    { key: 'sus', name: 'Sustainability', hint: 'judgement' }
  ];
  function clamp(x) { return Math.max(1, Math.min(5, x)); }
  function ratings(m) {
    var j = JUDGE[m.id] || [3, 3];
    return {
      str: clamp(1 + 4 * (Math.log10(m.ts[0]) - Math.log10(20)) / (Math.log10(1500) - Math.log10(20))),
      lig: clamp(1 + 4 * (Math.log10(8900) - Math.log10(m.rho[0])) / (Math.log10(8900) - Math.log10(500))),
      cos: 6 - m.cost,
      fee: j[0],
      sus: j[1]
    };
  }
  function shortName(m) { return m.name.split(' (')[0].replace(' (along the grain)', ''); }
  var BRIEFS = [
    { label: 'Child’s lunch box', v: { str: 2, lig: 4, cos: 4, fee: 3, sus: 3, fam: 'mp' }, d: 'It is carried every day by a child, so it must be light and cheap; strength matters less.' },
    { label: 'Racing bicycle frame', v: { str: 5, lig: 5, cos: 1, fee: 2, sus: 1, fam: 'mc' }, d: 'Strength and lightness decide it, and the buyer will pay for them.' },
    { label: 'Park bench', v: { str: 4, lig: 1, cos: 3, fee: 4, sus: 5, fam: 'tmc' }, d: 'It stays put, so weight does not matter, but it must last outdoors, look right and be sustainable.' },
    { label: 'Premium watch case', v: { str: 3, lig: 2, cos: 1, fee: 5, sus: 2, fam: 'mp' }, d: 'Feel and look sell it, and the cost is carried by the price.' }
  ];
  W.register('select-and-justify', 'Select and justify', function (body, W) {
    var M = W.materials;
    if (!M || !M.length) { body.appendChild(el('p', { class: 'widget-fallback', text: 'The material data is loaded with chapter A3.1 and was not found.' })); return; }
    W.sliderChart(body, {
      intro: 'Selection screens first and ranks second. The <em>families</em> control stands for the constraints a brief sets before any scoring (a lunch box must be food safe and survive a dishwasher, which this tool treats as ruling out timber and composites). Then set how much each criterion matters (0 means ignore it, 5 means it decides the choice). Each of the 25 materials from the A3.1 property explorer is scored from 1 to 5 on each criterion, multiplied by your weights and ranked. Pick a brief, then change the weights, and watch the winner change. No material wins every brief.',
      width: 560,
      height: function (w) { return 8 * 30 + 34; },
      ariaLabel: 'Bar chart of the eight highest-scoring materials for the chosen weights',
      params: CRIT.map(function (c) { return { key: c.key, label: 'Weight: ' + c.name, min: 0, max: 5, step: 1, value: 3 }; }).concat([
        { key: 'fam', type: 'choice', label: 'Families the brief allows', options: [['all', 'Any'], ['mp', 'Metals, polymers'], ['mc', 'Metals, composites'], ['tmc', 'Timber, metals, stone']], value: 'all' }
      ]),
      presets: BRIEFS.map(function (b) { return { label: b.label, values: b.v }; }),
      draw: function (root, v, g) {
        var rank = rankAll(M, v), top = rank.slice(0, 8), labW = 150, r = 40, bw = g.w - labW - r;
        if (!rank.length) return;
        W.text(root, labW, 14, 'Weighted score out of 5', 'w-text-small', 'start');
        top.forEach(function (x, i) {
          var y = 24 + i * 30;
          W.text(root, labW - 8, y + 16, shortName(x.m), 'w-text-small', 'end');
          root.appendChild(svg('rect', { x: labW, y: y + 3, width: Math.max(2, bw * x.score / 5), height: 18, rx: 3, class: i === 0 ? 'w-fill-accent' : 'w-fill' }));
          W.text(root, labW + Math.max(2, bw * x.score / 5) + 6, y + 17, W.fmt(x.score, 2), 'w-text-small', 'start');
        });
      },
      readout: function (v) {
        var sum = CRIT.reduce(function (s, c) { return s + v[c.key]; }, 0);
        if (!sum) return '<p>Every weight is 0, so nothing separates the materials. Give at least one criterion a weight.</p>';
        var rank = rankAll(M, v), a = rank[0], b = rank[1], r = ratings(a.m);
        var brief = BRIEFS.filter(function (x) { return CRIT.every(function (c) { return x.v[c.key] === v[c.key]; }); })[0];
        var num = CRIT.filter(function (c) { return v[c.key] > 0; }).map(function (c) { return v[c.key] + ' × ' + W.sig(r[c.key], 3); }).join(' + ');
        var html = brief ? '<p><strong>' + brief.label + '.</strong> ' + brief.d + '</p>' : '';
        html += '<p><strong>Top choice: ' + shortName(a.m) + '</strong>, score ' + W.fmt(a.score, 2) + '. Runner-up: ' + shortName(b.m) + ' (' + W.fmt(b.score, 2) + ').</p>';
        html += '<p class="w-formula">Score = Σ (weight × rating) ÷ Σ weights = (' + num + ') ÷ ' + sum + ' = <strong>' + W.fmt(a.score, 2) + '</strong></p>';
        html += '<p class="w-result-note">Ratings for ' + shortName(a.m) + ' (1 to 5): ' + CRIT.map(function (c) { return c.name.toLowerCase() + ' ' + W.sig(r[c.key], 2); }).join(', ') + '. Typical use: ' + a.m.uses + '.</p>';
        if (a.score - b.score < 0.15) html += '<p>This is a close call: a small change in weights would change the winner. In a real project primary tests and user trials would decide between the top two.</p>';
        return html;
      },
      source: 'Strength (tensile, MPa), density (kg/m³) and cost class are the values in the A3.1 property explorer. The course textbook’s property table (pp. 240 to 241) confirms the densities of aluminium, brass, grey cast iron, steel, stainless steel, titanium alloy, HDPE, nylon, polycarbonate, glass and concrete to within about 5%, and puts the strengths of titanium, stainless steel, concrete, HDPE, grey cast iron and brass inside the spread shown; every other value is a representative value written for the book. The table’s bamboo density, brass price and carbon-fibre figures (a fibre, not a composite) were not used. In the ranking, strength is scored on a log scale from 20 to 1500 MPa, lightness on a log scale from 8900 to 500 kg/m³, and cost as 6 minus the cost class. The family screens are example constraints, and the opening state (every weight 3, any family) ranks pine first. Feel and look, and sustainability, are the author’s example judgements from 1 to 5 (renewability, recyclability and embodied energy considered qualitatively); they are not measurements or a life cycle assessment.'
    });
  });
  var ALLOWED = { all: null, mp: ['metal', 'polymer'], mc: ['metal', 'composite'], tmc: ['natural', 'metal', 'ceramic'] };
  function rankAll(M, v) {
    var sum = CRIT.reduce(function (s, c) { return s + v[c.key]; }, 0);
    if (!sum) return [];
    var fams = ALLOWED[v.fam || 'all'];
    return M.filter(function (m) { return !fams || fams.indexOf(m.fam) !== -1; }).map(function (m) {
      var r = ratings(m), t = 0;
      CRIT.forEach(function (c) { t += v[c.key] * r[c.key]; });
      return { m: m, score: t / sum };
    }).sort(function (a, b) { return b.score - a.score; });
  }

  // ------------------------------------------------------------------ evidence sorter (B3.1.4)
  W.register('evidence-sorter', 'Primary, secondary or neither?', function (body, W) {
    W.sorter(body, {
      intro: 'A designer is justifying a material for a reusable bottle. Sort each piece of evidence: is it primary research, secondary research, or not evidence at all? Secondary research is often first, but not always.',
      shuffle: true,
      categories: [
        { key: 'primary', label: 'Primary' },
        { key: 'secondary', label: 'Secondary' },
        { key: 'none', label: 'Not evidence' }
      ],
      items: [
        { text: 'A drop test of three printed bottle samples, carried out in the school workshop.', cat: 'primary', why: 'You generated the data yourself for this product.' },
        { text: 'A manufacturer’s data sheet giving the tensile strength of 6061 aluminium.', cat: 'secondary', why: 'Measured by someone else for another purpose, and it already exists.' },
        { text: 'Eight of ten users preferred the cool feel of the steel prototype in a handling trial.', cat: 'primary', why: 'First-hand feedback from the intended users on your own prototype.' },
        { text: 'An Ashby chart plotting stiffness against density for every material family.', cat: 'secondary', why: 'A published chart compiled by others, used to build a shortlist.' },
        { text: 'A food-contact standard listing the plastics allowed for drinks bottles.', cat: 'secondary', why: 'Standards are published documents that set requirements; you read them rather than generate them.' },
        { text: 'Leaving samples on a windowsill for four weeks to see which fade.', cat: 'primary', why: 'Your own test, under conditions chosen for this product.' },
        { text: 'Taking apart a rival bottle and reading the resin code and stamped grade on its parts.', cat: 'primary', why: 'You gathered it first-hand from a real product. The markings are read by you, not looked up.' },
        { text: '“I think aluminium looks more premium.”', cat: 'none', why: 'An unsupported opinion. It becomes evidence only if users are asked and their answers recorded.' },
        { text: 'A journal article comparing the recyclability of three polymers.', cat: 'secondary', why: 'Published research by others, used to inform the sustainability criterion.' }
      ],
      source: 'Definitions follow B3.1.4 and B2.1.3 to B2.1.4. Items are examples written for this book.'
    });
  });
})();


/* ---- B3.2.js ---- */
/* B3.2 Structural systems application: loads, Young's modulus, failure, beam reactions, safety factors. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, sig = W.sig;
  function append(n, kids) { return W.append(n, kids); }
  function n4(x) { return sig(x, 4); }

  // ------------------------------------------------------------------ shared: practice problems with hidden answers
  function practice(body, spec) {
    var order = W.shuffle(spec.problems.map(function (_, k) { return k; })), pos = 0, p;
    var prompt = el('p', { class: 'w-scenario-prompt' });
    var progress = el('p', { class: 'w-progress' });
    var field = null, fieldBox = el('div');
    var feedback = W.status('w-feedback');
    var working = el('p', { class: 'ds-why', hidden: true });
    var check = el('button', { type: 'button', class: 'btn-primary', text: 'Check my answer' });
    var show = el('button', { type: 'button', class: 'btn-quiet', text: 'Show working' });
    var next = el('button', { type: 'button', class: 'btn-quiet', text: 'Next problem' });
    append(body, [W.intro(spec.intro), progress, prompt, fieldBox, el('div', { class: 'w-actions' }, [check, show, next]), feedback, working, W.source(spec.source)]);
    function load() {
      p = spec.problems[order[pos % order.length]];
      progress.textContent = 'Problem ' + (pos % order.length + 1) + ' of ' + order.length;
      prompt.innerHTML = p.q;
      field = W.number({ label: 'Your answer', unit: p.unit, step: 'any', value: '' }, function () {});
      W.clear(fieldBox); fieldBox.appendChild(field);
      feedback.textContent = ''; feedback.className = 'w-feedback';
      working.hidden = true; working.innerHTML = p.working;
    }
    check.addEventListener('click', function () {
      var v = field.value();
      if (!isFinite(v)) { feedback.className = 'w-feedback is-wrong'; feedback.textContent = 'Type a number first.'; return; }
      var rel = Math.abs(v - p.answer) / Math.abs(p.answer);
      if (rel <= (p.tol || 0.02)) {
        feedback.className = 'w-feedback is-right'; feedback.innerHTML = '<strong>Correct.</strong> ' + n4(p.answer) + (p.unit ? ' ' + p.unit : '') + '.';
        working.hidden = false;
      } else {
        var ratio = v / p.answer, tenfold = [10, 100, 1000, 1e6].some(function (f) { return Math.abs(ratio / f - 1) < 0.03 || Math.abs(ratio * f - 1) < 0.03; });
        feedback.className = 'w-feedback is-wrong';
        feedback.innerHTML = '<strong>Not quite.</strong> ' + (tenfold ? 'Your digits are right but the power of ten is wrong. Check the unit conversion.' : (p.hint || 'Re-read the question, then check which equation you used.'));
      }
    });
    show.addEventListener('click', function () { working.hidden = false; });
    next.addEventListener('click', function () { pos++; load(); });
    load();
  }

  // ------------------------------------------------------------------ B3.2.1: loads inside a product
  W.register('load-sorter', 'Which internal force?', function (body) {
    W.sorter(body, {
      intro: 'Each item is a part of a product under load. Choose the internal force it mainly carries.',
      categories: [{ key: 'compression', label: 'Compression' }, { key: 'tension', label: 'Tension' }, { key: 'bending', label: 'Bending' }, { key: 'shear', label: 'Shear' }, { key: 'torsion', label: 'Torsion' }],
      items: [
        { text: 'The legs of a stool while someone sits on it', cat: 'compression', why: 'The load pushes the leg along its length, squeezing it between seat and floor.' },
        { text: 'The chain of a hanging basket', cat: 'tension', why: 'The weight pulls the chain along its length, stretching it.' },
        { text: 'A shelf spanning two brackets, loaded with books', cat: 'bending', why: 'The load acts across the span: the top face is squeezed and the bottom face is stretched.' },
        { text: 'The rivet at the pivot of a pair of scissors while cutting', cat: 'shear', why: 'The two blades push on the rivet in opposite directions, trying to slice across it.' },
        { text: 'The shaft of a screwdriver tightening a stiff screw', cat: 'torsion', why: 'The handle and the tip try to turn the shaft in opposite directions, twisting it.' },
        { text: 'A diving board with a person standing at its free end', cat: 'bending', why: 'This is a cantilever: the load acts across the board, and the bending is greatest where it is fixed.' }
      ],
      source: 'Classification as in A3.2. The examples are everyday cases chosen for the exercise.'
    });
  });

  // ------------------------------------------------------------------ B3.2.2: Young's modulus calculator
  var MATERIALS = [['steel', 200], ['carbon-fibre composite', 150], ['aluminium or glass', 70], ['concrete', 30], ['timber (along the grain)', 10], ['PLA', 3.5], ['nylon', 2.8], ['polypropylene', 1.5], ['rubber', 0.03]];
  function nearest(gpa) {
    var best = null, d = 1e9;
    MATERIALS.forEach(function (m) { var k = Math.abs(Math.log(gpa / m[1])); if (k < d) { d = k; best = m; } });
    return best[0];
  }
  function youngCompute(v) {
    var A = v.w * v.t, sigma = v.F / A, eps = v.dL / v.L0, E = sigma / eps;
    return { A: A, sigma: sigma, eps: eps, E: E };
  }
  var YOUNG_PRESETS = [
    { label: 'PLA test piece (worked example)', values: { F: 800, w: 10, t: 4, L0: 50, dL: 0.30 } },
    { label: 'Nylon specimen', values: { F: 450, w: 10, t: 3, L0: 60, dL: 0.45 } },
    { label: 'Steel strip', values: { F: 2000, w: 10, t: 2, L0: 100, dL: 0.05 } },
    { label: 'Polypropylene strip', values: { F: 150, w: 5, t: 2, L0: 100, dL: 1.0 } }
  ];
  W.register('young-calc', 'Young’s modulus calculator', function (body) {
    W.calculator(body, {
      intro: 'Enter the results of a tensile test on a rectangular strip. Every value is yours to change; the presets are example test pieces. Keep the load inside the elastic region, or E means nothing.',
      inputs: [
        { key: 'F', label: 'Force F', unit: 'N', type: 'number', value: 800, min: 0 },
        { key: 'w', label: 'Width', unit: 'mm', type: 'number', value: 10, min: 0 },
        { key: 't', label: 'Thickness', unit: 'mm', type: 'number', value: 4, min: 0 },
        { key: 'L0', label: 'Gauge length L₀', unit: 'mm', type: 'number', value: 50, min: 0 },
        { key: 'dL', label: 'Extension ΔL', unit: 'mm', type: 'number', value: 0.3, min: 0 }
      ],
      presets: YOUNG_PRESETS,
      compute: function (v) {
        if (!(v.F > 0 && v.w > 0 && v.t > 0 && v.L0 > 0 && v.dL > 0)) return [{ label: 'Enter a positive value in every box.', value: '' }];
        var r = youngCompute(v);
        return [
          { label: 'Area A =', value: n4(r.A), unit: 'mm²' },
          { label: 'Stress σ =', value: n4(r.sigma), unit: 'MPa (N/mm²)' },
          { label: 'Strain ε =', value: n4(r.eps), note: 'no units' },
          { label: 'Young’s modulus E =', value: n4(r.E / 1000), unit: 'GPa', note: '(' + n4(r.E) + ' MPa) · nearest in the chapter table: ' + nearest(r.E / 1000) }
        ];
      },
      formula: function (v) {
        if (!(v.F > 0 && v.w > 0 && v.t > 0 && v.L0 > 0 && v.dL > 0)) return '';
        var r = youngCompute(v);
        return 'A = ' + n4(v.w) + ' × ' + n4(v.t) + ' = ' + n4(r.A) + ' mm²<br>' +
          'σ = F ÷ A = ' + n4(v.F) + ' ÷ ' + n4(r.A) + ' = ' + n4(r.sigma) + ' N/mm²<br>' +
          'ε = ΔL ÷ L₀ = ' + n4(v.dL) + ' ÷ ' + n4(v.L0) + ' = ' + n4(r.eps) + '<br>' +
          'E = σ ÷ ε = ' + n4(r.sigma) + ' ÷ ' + n4(r.eps) + ' = ' + n4(r.E) + ' N/mm² = ' + n4(r.E / 1000) + ' GPa';
      },
      source: 'E = σ ÷ ε with σ = F ÷ A and ε = ΔL ÷ L₀ (1 N/mm² = 1 MPa; 1,000 MPa = 1 GPa). The test pieces are example values chosen to give typical moduli. The course textbook’s table (p. 144, adapted from the ASM Handbook) agrees with the moduli of steel, carbon-fibre composite, aluminium, glass, nylon and rubber; PLA, polypropylene and concrete are representative values.'
    });
  });

  var YP = [
    function () { var r = youngCompute({ F: 2000, w: 10, t: 2, L0: 100, dL: 0.05 });
      return { q: 'A steel strip 10 mm wide and 2 mm thick has a gauge length of 100 mm. A 2,000 N pull extends it by 0.05 mm, within its elastic range. Calculate Young’s modulus.', answer: r.E / 1000, unit: 'GPa',
        working: 'A = 10 × 2 = 20 mm². σ = 2,000 ÷ 20 = 100 MPa. ε = 0.05 ÷ 100 = 0.0005. E = 100 ÷ 0.0005 = 200,000 MPa = 200 GPa.' }; },
    function () { var r = youngCompute({ F: 150, w: 5, t: 2, L0: 100, dL: 1 });
      return { q: 'A polypropylene strip 5 mm wide and 2 mm thick has a gauge length of 100 mm. A 150 N load extends it by 1.0 mm, still elastic. Calculate Young’s modulus.', answer: r.E / 1000, unit: 'GPa',
        working: 'A = 5 × 2 = 10 mm². σ = 150 ÷ 10 = 15 MPa. ε = 1.0 ÷ 100 = 0.01. E = 15 ÷ 0.01 = 1,500 MPa = 1.5 GPa.' }; },
    function () { return { q: 'A rod with a rectangular section 12 mm by 5 mm is pulled with a force of 3,600 N. Calculate the stress in MPa.', answer: 3600 / 60, unit: 'MPa',
        working: 'A = 12 × 5 = 60 mm². σ = F ÷ A = 3,600 ÷ 60 = 60 N/mm² = 60 MPa.' }; },
    function () { return { q: 'A specimen with a gauge length of 125 mm extends by 0.5 mm. Calculate the strain (no units).', answer: 0.5 / 125, unit: '', tol: 0.02,
        working: 'ε = ΔL ÷ L₀ = 0.5 ÷ 125 = 0.004.' }; },
    function () { return { q: 'An aluminium strip (E = 70 GPa) is 20 mm wide, 3 mm thick and has a gauge length of 200 mm. It carries a 1,260 N load, within its elastic range. Calculate the extension in mm.', answer: (1260 / 60) / 70000 * 200, unit: 'mm',
        hint: 'Rearrange E = σ ÷ ε to ε = σ ÷ E, then ΔL = ε × L₀. Work in MPa: 70 GPa = 70,000 MPa.',
        working: 'A = 20 × 3 = 60 mm². σ = 1,260 ÷ 60 = 21 MPa. ε = σ ÷ E = 21 ÷ 70,000 = 0.0003. ΔL = ε × L₀ = 0.0003 × 200 = 0.06 mm.' }; },
    function () { return { q: 'A force of 900 N acts on a cross-section of 30 mm². Calculate the stress in pascals (Pa).', answer: 900 / (30e-6), unit: 'Pa', tol: 0.01,
        hint: 'Convert the area to square metres first: 1 mm² = 1 × 10⁻⁶ m².',
        working: '30 mm² = 30 × 10⁻⁶ m² = 3.0 × 10⁻⁵ m². σ = 900 ÷ 3.0 × 10⁻⁵ = 3.0 × 10⁷ Pa (the same as 30 MPa).' }; },
    function () { return { q: 'A round steel rod 8 mm in diameter is pulled with a force of 6,000 N. Calculate the stress in MPa.', answer: 6000 / (Math.PI * 16), unit: 'MPa', tol: 0.02,
        hint: 'The area of a circle is π × d² ÷ 4.',
        working: 'A = π × 8² ÷ 4 = 50.27 mm². σ = 6,000 ÷ 50.27 = 119.4 MPa.' }; },
    function () { return { q: 'A plastic specimen is loaded elastically until the stress is 50 MPa, when its strain is 2.5%. Calculate Young’s modulus in GPa.', answer: 2, unit: 'GPa', tol: 0.02,
        hint: 'Convert the percentage to a plain strain first: divide by 100.',
        working: 'ε = 2.5% = 0.025. E = σ ÷ ε = 50 ÷ 0.025 = 2,000 MPa = 2 GPa.' }; }
  ].map(function (f) { return f(); });
  W.register('young-practice', 'Young’s modulus practice', function (body) {
    practice(body, {
      intro: 'Work each problem on paper first, type your answer, then check it. A wrong answer by a power of ten means a unit slip, not a wrong method.',
      problems: YP,
      source: 'Problems written for this book; all values are example values.'
    });
  });

  // ------------------------------------------------------------------ B3.2.2: reading a stress–strain graph
  function axes(x0, y0, x1, y1) {
    return '<line x1="' + x0 + '" y1="' + y0 + '" x2="' + x1 + '" y2="' + y0 + '" class="w-axis"/><line x1="' + x0 + '" y1="' + y0 + '" x2="' + x0 + '" y2="' + y1 + '" class="w-axis"/>';
  }
  function dot(x, y, letter, dx, dy) {
    return '<circle cx="' + x + '" cy="' + y + '" r="4.5" class="w-solid"/><text x="' + (x + dx) + '" y="' + (y + dy) + '" class="w-text">' + letter + '</text>';
  }
  var DUCTILE = '<svg viewBox="0 0 320 200" role="img" aria-label="Stress–strain curve with four labelled points A to D">' + axes(40, 170, 306, 14) +
    '<text x="44" y="12" class="w-tick">Stress</text><text x="306" y="190" text-anchor="end" class="w-tick">Strain</text>' +
    '<path d="M40 170 L80 100 C86 90 94 90 112 84 C160 66 205 38 230 36 C250 35 262 52 272 70" class="w-line"/>' +
    dot(60, 135, 'A', 9, 4) + dot(80, 100, 'B', 10, 14) + dot(230, 36, 'C', -4, -10) + dot(272, 70, 'D', 9, 4) + '</svg>';
  var TWO = '<svg viewBox="0 0 320 200" role="img" aria-label="Stress–strain graph with two straight elastic lines, X steep and Y shallow">' + axes(40, 170, 306, 14) +
    '<text x="44" y="12" class="w-tick">Stress</text><text x="306" y="190" text-anchor="end" class="w-tick">Strain</text>' +
    '<path d="M40 170 L120 40" class="w-line-accent"/><path d="M40 170 L260 90" class="w-line-warm"/>' +
    '<text x="126" y="44" class="w-text">X</text><text x="266" y="94" class="w-text">Y</text></svg>';
  var NUMS = '<svg viewBox="0 0 320 200" role="img" aria-label="Stress in megapascals against strain for a polymer. A point P on the straight part is at strain 0.005 and stress 15 megapascals.">' + axes(50, 170, 306, 14) +
    '<path d="M50 170 L170 58 C185 44 225 36 290 35" class="w-line"/>' +
    '<line x1="50" y1="113.75" x2="110" y2="113.75" class="w-line-soft"/><line x1="110" y1="113.75" x2="110" y2="170" class="w-line-soft"/>' +
    '<circle cx="110" cy="113.75" r="4.5" class="w-solid-warm"/><text x="118" y="110" class="w-text">P</text>' +
    '<text x="46" y="174" text-anchor="end" class="w-tick">0</text><text x="46" y="118" text-anchor="end" class="w-tick">15</text><text x="46" y="58" text-anchor="end" class="w-tick">30</text>' +
    '<text x="110" y="186" text-anchor="middle" class="w-tick">0.005</text><text x="170" y="186" text-anchor="middle" class="w-tick">0.010</text>' +
    '<text x="52" y="12" class="w-tick">Stress (MPa)</text><text x="306" y="196" text-anchor="end" class="w-tick">Strain</text></svg>';
  var LABELS = [{ text: 'A', ok: false }, { text: 'B', ok: false }, { text: 'C', ok: false }, { text: 'D', ok: false }];
  function labelOptions(rightLetter, reasons) {
    return LABELS.map(function (o) { return { text: o.text, ok: o.text === rightLetter, why: reasons[o.text] }; });
  }
  W.register('graph-reader', 'Read the stress–strain graph', function (body) {
    W.matcher(body, {
      intro: 'Six questions about stress–strain graphs. The first three use one schematic ductile curve; the strain axis is not to scale.',
      shuffleOptions: false,
      scenarios: [
        { prompt: 'Which point is the <strong>yield strength</strong>?', figure: DUCTILE,
          options: labelOptions('B', { A: 'A is on the straight part, so the material is still elastic and springs back.', B: 'B is where the curve leaves the straight line. Above it the deformation is permanent.', C: 'C is the highest point, the ultimate strength, not the start of yielding.', D: 'D is where the specimen breaks.' }) },
        { prompt: 'Which point is the <strong>ultimate strength</strong>?', figure: DUCTILE,
          options: labelOptions('C', { A: 'A is far below the highest stress the material reaches.', B: 'B is the yield point. The stress keeps rising after it.', C: 'C is the peak of the curve: the greatest stress the material carries.', D: 'D is fracture. The stress has already fallen by then because the specimen has thinned (necked).' }) },
        { prompt: 'Which point is <strong>fracture</strong>, and what does the gradient of the straight part from the origin to B give?', figure: DUCTILE,
          options: [
            { text: 'D; the gradient is Young’s modulus', ok: true, why: 'Fracture is the end of the curve, and the gradient of the elastic region is σ ÷ ε = E.' },
            { text: 'D; the gradient is the yield strength', ok: false, why: 'Yield strength is a stress (a height on the graph), not a gradient.' },
            { text: 'C; the gradient is Young’s modulus', ok: false, why: 'C is the ultimate strength, the peak. Fracture is at the end of the curve.' },
            { text: 'C; the gradient is the toughness', ok: false, why: 'C is the peak, and toughness is shown by the area under the curve, not by the gradient.' }] },
        { prompt: 'Two materials X and Y are tested on the same axes. Which statement is correct?', figure: TWO, options: [
          { text: 'X is stiffer, because its elastic line is steeper', ok: true, why: 'E is the gradient, so a steeper line means more stress for the same strain.' },
          { text: 'Y is stiffer, because its line extends further to the right', ok: false, why: 'Length along the strain axis shows how far it stretches, not how stiff it is.' },
          { text: 'X is tougher, because its line is steeper', ok: false, why: 'Toughness is the area under the whole curve, and the graph does not show where either material fractures.' },
          { text: 'They have the same modulus, because both lines are straight', ok: false, why: 'Both are elastic, but the gradients differ, so the moduli differ.' }] },
        { prompt: 'Point P lies on the straight part of this polymer’s curve, at strain 0.005 and stress 15 MPa. What is Young’s modulus?', figure: NUMS, options: [
          { text: '3.0 GPa', ok: true, why: 'E = σ ÷ ε = 15 ÷ 0.005 = 3,000 MPa = 3.0 GPa.' },
          { text: '3.0 MPa', ok: false, why: '15 ÷ 0.005 is 3,000, so in MPa the answer is 3,000 MPa, which is 3.0 GPa.' },
          { text: '0.30 GPa', ok: false, why: 'A factor of ten has slipped: 15 ÷ 0.005 = 3,000, not 300.' },
          { text: '30 GPa', ok: false, why: 'A factor of ten the other way. Divide 15 by 0.005 carefully: it is 3,000 MPa.' }] },
        { prompt: 'A stress–strain curve is a straight line that ends suddenly at 120 MPa with no bend before the end. What does this show?', options: [
          { text: 'A brittle material: it fractures with little or no yielding', ok: true, why: 'There is no plastic region to give warning, which is how glass and ceramics behave.' },
          { text: 'A ductile material with a very high yield strength', ok: false, why: 'A ductile material leaves the straight line at its yield point and stretches before it breaks.' },
          { text: 'A material with a Young’s modulus of 120 MPa', ok: false, why: 'The stress where it breaks is a strength, not a modulus. E is the gradient.' },
          { text: 'A material that is tough because the line is straight', ok: false, why: 'Toughness is the area under the curve, and a short straight line has little area.' }] }
      ],
      source: 'Schematic curves drawn for this exercise; the polymer values (E = 3 GPa) are example values.'
    });
  });

  // ------------------------------------------------------------------ B3.2.3: why structures fail
  W.register('failure-sorter', 'Why did it fail?', function (body) {
    W.sorter(body, {
      intro: 'The guide names four causes of structural failure: overloading, material choice, size and shape. Sort each failure by its main cause.',
      categories: [{ key: 'over', label: 'Overloading' }, { key: 'mat', label: 'Material choice' }, { key: 'size', label: 'Size and shape' }],
      items: [
        { text: 'A camping chair rated for 100 kg collapses under a 140 kg adult.', cat: 'over', why: 'The load was beyond the rating the chair was designed for.' },
        { text: 'A toy made of brittle polystyrene snaps in the cold under a small, ordinary push.', cat: 'mat', why: 'The load was normal; the material was too brittle for the conditions.' },
        { text: 'A 6 mm acrylic shelf spanning 800 mm sags under a few books. A 12 mm shelf would not.', cat: 'size', why: 'The material could do the job; the section was too thin (size).' },
        { text: 'A phone case cracks from the sharp corner of its camera cut-out.', cat: 'size', why: 'A sharp corner is a stress concentration, a failure of shape.' },
        { text: 'A bookcase is filled with encyclopaedias and a child climbs it to reach the top shelf.', cat: 'over', why: 'Both loads exceed anything the bookcase was designed for.' },
        { text: 'An untreated mild-steel bracket on a garden gate rusts through and breaks.', cat: 'mat', why: 'The material was wrong for a wet outdoor environment, because corrosion removed its strength.' },
        { text: 'A slender 10 mm dowel table leg buckles under a normal load. A 25 mm leg would not.', cat: 'size', why: 'A long, thin strut in compression buckles: a problem of size and slenderness.' },
        { text: 'An FEA colour map is blue nearly everywhere, but a small red patch at the sharp inside corner of a bracket exceeds the yield strength.', cat: 'size', why: 'The stress is local to the corner, a stress concentration caused by shape; a fillet would fix it.' }
      ],
      source: 'Scenarios written for this book. Real failures usually involve more than one cause; each item here has one clear main cause.'
    });
  });

  // ------------------------------------------------------------------ B3.2.4: reactions on a beam
  W.register('beam-lab', 'Beam reactions', function (body) {
    W.sliderChart(body, {
      intro: 'A beam rests on a support at each end and carries one point load. Move the load and watch the reactions change. The arrows are drawn roughly to scale.',
      ariaLabel: 'A beam on two supports with a point load and two reaction forces',
      params: [
        { key: 'L', label: 'Span between supports', unit: 'm', min: 1, max: 4, step: 0.5, value: 2, dp: 1 },
        { key: 'F', label: 'Load F', unit: 'N', min: 100, max: 1000, step: 50, value: 600 },
        { key: 'x', label: 'Load distance from the left support', unit: 'm', min: 0, max: 4, step: 0.1, value: 0.5, dp: 1 }
      ],
      presets: [
        { label: 'The bench (worked example)', values: { L: 2, F: 600, x: 0.5 } },
        { label: '3 m beam, 900 N at 1 m', values: { L: 3, F: 900, x: 1 } },
        { label: 'Load at the centre', values: { L: 2, F: 400, x: 1 } }
      ],
      height: 230,
      draw: function (root, v, h) {
        var L = v.L, x = Math.min(v.x, L), R2 = v.F * x / L, R1 = v.F - R2, w = h.w;
        var x0 = 50, x1 = w - 50, sx = function (m) { return x0 + (m / L) * (x1 - x0); }, by = 100;
        root.appendChild(W.svg('rect', { x: x0, y: by - 8, width: x1 - x0, height: 14, rx: 2, class: 'w-fill' }));
        [x0, x1].forEach(function (px) { root.appendChild(W.svg('polygon', { points: px + ',' + (by + 6) + ' ' + (px - 12) + ',' + (by + 34) + ' ' + (px + 12) + ',' + (by + 34), class: 'w-fill' })); });
        var k = 70 / v.F;
        W.arrow(root, sx(x), by - 70, sx(x), by - 9, 'w-arrow', 9);
        W.text(root, Math.min(Math.max(sx(x), 70), w - 70), by - 76, 'Load ' + W.fmt(v.F) + ' N', 'w-text', 'middle');
        W.arrow(root, x0, by + 40 + R1 * k + 14, x0, by + 36, 'w-arrow-2', 9);
        W.arrow(root, x1, by + 40 + R2 * k + 14, x1, by + 36, 'w-arrow-2', 9);
        W.text(root, x0 + 14, by + 56 + R1 * k, 'R₁ = ' + n4(R1) + ' N', 'w-text', 'start');
        W.text(root, x1 - 14, by + 56 + R2 * k, 'R₂ = ' + n4(R2) + ' N', 'w-text', 'end');
        W.text(root, (x0 + x1) / 2, h.h - 6, 'Span ' + n4(L) + ' m, load ' + n4(x) + ' m from the left', 'w-text-small', 'middle');
      },
      readout: function (v) {
        var L = v.L, x = Math.min(v.x, L), R2 = v.F * x / L, R1 = v.F - R2;
        return 'Moments about the left support: R₂ × ' + n4(L) + ' = ' + n4(v.F) + ' × ' + n4(x) + ', so R₂ = ' + n4(v.F * x) + ' ÷ ' + n4(L) + ' = <strong>' + n4(R2) + ' N</strong>.<br>' +
          'Forces balance: R₁ = ' + n4(v.F) + ' − ' + n4(R2) + ' = <strong>' + n4(R1) + ' N</strong>.<br>' +
          (v.x > L ? 'The load is placed at the right-hand support. ' : '') +
          (Math.abs(R1 - R2) < 0.5 ? 'The load is central, so the supports share it equally.' : 'The support nearer the load carries more: ' + (R1 > R2 ? 'the left' : 'the right') + ' one.');
      },
      source: 'Statics only: forces and moments in equilibrium. The beam’s own weight is ignored.'
    });
  });

  // ------------------------------------------------------------------ B3.2.5: safety factors
  var SF_PRESETS = [
    { label: 'Climbing anchor', values: { U: 25000, A: 5000, S: 5 } },
    { label: 'Shelf brackets', values: { U: 1800, A: 600, S: 3 } },
    { label: 'Hanging chair, 6 kN rope', values: { U: 6000, A: 1500, S: 4 } },
    { label: 'Hanging chair, 4 kN rope', values: { U: 4000, A: 1500, S: 4 } }
  ];
  W.register('sf-calc', 'Safety factor calculator', function (body) {
    W.calculator(body, {
      intro: 'Enter the ultimate load (what the structure fails at), the load it will be asked to carry, and the factor the standard requires. All three forms of the equation appear below. The presets are example values.',
      inputs: [
        { key: 'U', label: 'Ultimate load', unit: 'N', type: 'number', value: 25000, min: 0 },
        { key: 'A', label: 'Maximum intended (allowable) load', unit: 'N', type: 'number', value: 5000, min: 0 },
        { key: 'S', label: 'Required safety factor', unit: '', type: 'number', value: 5, min: 0 }
      ],
      presets: SF_PRESETS,
      compute: function (v) {
        if (!(v.U > 0 && v.A > 0 && v.S > 0)) return [{ label: 'Enter a positive value in every box.', value: '' }];
        var sf = v.U / v.A, ok = sf >= v.S - 1e-9;
        return [
          { label: 'Safety factor in use =', value: n4(sf) },
          { label: 'Largest allowable load at the required SF =', value: n4(v.U / v.S), unit: 'N' },
          { label: 'Design load (ultimate strength needed) =', value: n4(v.A * v.S), unit: 'N' },
          { label: ok ? 'Meets the required factor.' : 'Does not meet the required factor.', value: '', cls: ok ? 'is-right' : 'is-wrong' }
        ];
      },
      formula: function (v) {
        if (!(v.U > 0 && v.A > 0 && v.S > 0)) return '';
        return 'SF = ultimate ÷ allowable = ' + n4(v.U) + ' ÷ ' + n4(v.A) + ' = ' + n4(v.U / v.A) + '<br>' +
          'allowable = ultimate ÷ SF = ' + n4(v.U) + ' ÷ ' + n4(v.S) + ' = ' + n4(v.U / v.S) + ' N<br>' +
          'design load = expected load × SF = ' + n4(v.A) + ' × ' + n4(v.S) + ' = ' + n4(v.A * v.S) + ' N';
      },
      source: 'SF = ultimate load (or stress) ÷ allowable load (or stress), rearranged. Loads in newtons; the same equation works with stresses.'
    });
  });

  var SFP = [
    { q: 'A tow rope fails at 18 kN in a test. The standard requires a safety factor of 6. What is the maximum allowable load, in kN?', answer: 3, unit: 'kN', working: 'allowable = ultimate ÷ SF = 18 ÷ 6 = 3 kN.' },
    { q: 'A chair’s legs and joints fail at 4,500 N in a test. The heaviest expected user, with misuse, loads it with 1,500 N. What is the safety factor?', answer: 3, unit: '', working: 'SF = ultimate ÷ allowable = 4,500 ÷ 1,500 = 3.' },
    { q: 'A ladder rung must carry an expected maximum load of 1,100 N, including misuse, with a required safety factor of 2.5. What ultimate strength must the rung have, in N?', answer: 2750, unit: 'N', working: 'design load = expected load × SF = 1,100 × 2.5 = 2,750 N.' },
    { q: 'A steel bolt has an ultimate tensile stress of 400 MPa and a working (allowable) stress of 160 MPa. What is its safety factor?', answer: 2.5, unit: '', working: 'SF = ultimate stress ÷ allowable stress = 400 ÷ 160 = 2.5.' },
    { q: 'A wall hook is rated for 25 kg (use 10 N per kg) and fails in a test at 1,000 N. What is its safety factor?', answer: 4, unit: '', hint: 'Convert the rating to newtons first.', working: 'Allowable load = 25 × 10 = 250 N. SF = 1,000 ÷ 250 = 4.' },
    { q: 'A footbridge deck must carry an expected maximum of 240 kN with a safety factor of 3. What ultimate strength is needed, in kN?', answer: 720, unit: 'kN', working: 'design load = 240 × 3 = 720 kN.' },
    { q: 'A steel hanger rod must carry a maximum intended load of 15 kN with a safety factor of 4. The ultimate tensile stress of the steel is 400 MPa. What is the smallest cross-sectional area, in mm²?', answer: 150, unit: 'mm²', hint: 'Find the allowable stress first, then divide the load by it.', working: 'allowable stress = ultimate stress ÷ SF = 400 ÷ 4 = 100 MPa. area = load ÷ allowable stress = 15,000 ÷ 100 = 150 mm².' }
  ];
  W.register('sf-practice', 'Safety factor practice', function (body) {
    practice(body, { intro: 'Choose the right form of the equation, then check. The units are the units of the question.', problems: SFP, source: 'Problems written for this book; all values are example values.' });
  });

  var ROPES = [2, 3, 4, 6, 8, 10, 12, 16];
  W.register('sf-designer', 'Safety-factor designer', function (body) {
    W.sliderChart(body, {
      intro: 'A hanging chair must carry an expected maximum load of 1,500 N. Choose the safety factor and see which example ropes (by minimum breaking strength) are strong enough.',
      ariaLabel: 'Bar chart of example rope strengths against the design load',
      params: [{ key: 'S', label: 'Safety factor', unit: '', min: 1, max: 8, step: 0.5, value: 4, dp: 1 }],
      presets: [{ label: 'SF 1: no margin', values: { S: 1 } }, { label: 'SF 2.5: furniture', values: { S: 2.5 } }, { label: 'SF 4', values: { S: 4 } }, { label: 'SF 5', values: { S: 5 } }],
      height: 250,
      draw: function (root, v, h) {
        var need = 1.5 * v.S, w = h.w, pl = 96, pr = 16, sx = function (k) { return pl + k / 18 * (w - pl - pr); };
        ROPES.forEach(function (r, i) {
          var y = 14 + i * 24, ok = r >= need - 1e-9;
          root.appendChild(W.svg('rect', { x: pl, y: y, width: sx(r) - pl, height: 18, class: ok ? 'w-fill-good' : 'w-fill-bad' }));
          W.text(root, pl - 6, y + 14, r + ' kN ' + (ok ? 'meets' : 'fails'), 'w-tick', 'end');
        });
        root.appendChild(W.svg('line', { x1: sx(need), y1: 6, x2: sx(need), y2: 14 + ROPES.length * 24, class: 'w-line-warm' }));
        var right = sx(need) > w / 2;
        W.text(root, right ? sx(need) - 6 : sx(need) + 6, 238, 'Design load ' + n4(need) + ' kN', 'w-text', right ? 'end' : 'start');
      },
      readout: function (v) {
        var need = 1.5 * v.S, pick = null;
        ROPES.forEach(function (r) { if (pick === null && r >= need - 1e-9) pick = r; });
        var s = 'Design load = expected load × SF = 1,500 × ' + n4(v.S) + ' = <strong>' + W.fmt(1500 * v.S) + ' N</strong> (' + n4(need) + ' kN).<br>';
        if (pick === null) return s + 'No rope in the list is strong enough.';
        return s + 'Smallest rope that meets it: <strong>' + pick + ' kN</strong>, a real safety factor of ' + n4(pick / 1.5) + '.<br>' +
          'That rope is ' + n4(pick / 1.5) + ' times the strength, and roughly that many times the rope material, of one that only just carries 1,500 N. Every unit of safety factor is paid for in material, cost and mass.';
      },
      source: 'Green bars (marked “meets”) carry the design load; red bars (marked “fails”) do not. Rope strengths are example values; treating rope material as proportional to breaking strength is a simplification.'
    });
  });

  var TESTABLE = { YP: YP, SFP: SFP, YOUNG_PRESETS: YOUNG_PRESETS, SF_PRESETS: SF_PRESETS, youngCompute: youngCompute };
})();


/* ---- B3.3.js ---- */
/* B3.3 Mechanical systems application: MA, VR, efficiency, gear and belt trains, cams, levers. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, sig = W.sig;
  function append(n, kids) { return W.append(n, kids); }
  function n4(x) { return sig(x, 4); }
  function pos(v) { return isFinite(v) && v > 0; }

  // ------------------------------------------------------------------ shared: practice problems with hidden answers
  function practice(body, spec) {
    var order = W.shuffle(spec.problems.map(function (_, k) { return k; })), at = 0, p;
    var prompt = el('p', { class: 'w-scenario-prompt' });
    var progress = el('p', { class: 'w-progress' });
    var field = null, fieldBox = el('div');
    var feedback = W.status('w-feedback');
    var working = el('p', { class: 'ds-why', hidden: true });
    var check = el('button', { type: 'button', class: 'btn-primary', text: 'Check my answer' });
    var show = el('button', { type: 'button', class: 'btn-quiet', text: 'Show working' });
    var next = el('button', { type: 'button', class: 'btn-quiet', text: 'Next problem' });
    append(body, [W.intro(spec.intro), progress, prompt, fieldBox, el('div', { class: 'w-actions' }, [check, show, next]), feedback, working, W.source(spec.source)]);
    function load() {
      p = spec.problems[order[at % order.length]];
      progress.textContent = 'Problem ' + (at % order.length + 1) + ' of ' + order.length;
      prompt.innerHTML = p.q;
      field = W.number({ label: 'Your answer', unit: p.unit, step: 'any', value: '' }, function () {});
      W.clear(fieldBox); fieldBox.appendChild(field);
      feedback.textContent = ''; feedback.className = 'w-feedback';
      working.hidden = true; working.innerHTML = p.working;
    }
    check.addEventListener('click', function () {
      var v = field.value();
      if (!isFinite(v)) { feedback.className = 'w-feedback is-wrong'; feedback.textContent = 'Type a number first.'; return; }
      var rel = Math.abs(v - p.answer) / Math.abs(p.answer);
      if (rel <= (p.tol || 0.02)) {
        feedback.className = 'w-feedback is-right'; feedback.innerHTML = '<strong>Correct.</strong> ' + n4(p.answer) + (p.unit ? ' ' + p.unit : '') + '.';
        working.hidden = false;
      } else {
        var flipped = p.inv && Math.abs(v - p.inv) / Math.abs(p.inv) <= 0.02;
        feedback.className = 'w-feedback is-wrong';
        feedback.innerHTML = '<strong>Not quite.</strong> ' + (flipped ? 'It looks as if the ratio has been turned upside down. Check which gear or pulley is the driver and which is driven.' : (p.hint || 'Re-read the question, then check which equation you used and whether the ratio is the right way up.'));
      }
    });
    show.addEventListener('click', function () { working.hidden = false; });
    next.addEventListener('click', function () { at++; load(); });
    load();
  }

  // ------------------------------------------------------------------ B3.3.3 / B3.3.1: MA, VR and efficiency
  function maVr(v) {
    var MA = v.L / v.E, VR = v.dE / v.dL;
    return { MA: MA, VR: VR, eff: MA / VR * 100 };
  }
  var MAVR_PRESETS = [
    { label: 'Pulley block, five strands', values: { L: 600, E: 150, dE: 5, dL: 1 } },
    { label: 'Ideal lever (wheelbarrow arms)', values: { L: 400, E: 100, dE: 0.4, dL: 0.1 } },
    { label: 'Can crusher with friction', values: { L: 500, E: 70, dE: 0.6, dL: 0.06 } },
    { label: 'Four-strand block', values: { L: 500, E: 140, dE: 2, dL: 0.5 } }
  ];
  W.register('ma-vr-calc', 'MA, VR and efficiency', function (body) {
    W.calculator(body, {
      intro: 'Measure the load, the effort and the distance each one moves. The calculator gives the mechanical advantage, the velocity ratio and the efficiency. The presets are example measurements.',
      inputs: [
        { key: 'L', label: 'Load', unit: 'N', type: 'number', value: 600, min: 0 },
        { key: 'E', label: 'Effort needed', unit: 'N', type: 'number', value: 150, min: 0 },
        { key: 'dE', label: 'Distance moved by the effort', unit: 'm', type: 'number', value: 5, min: 0 },
        { key: 'dL', label: 'Distance moved by the load', unit: 'm', type: 'number', value: 1, min: 0 }
      ],
      presets: MAVR_PRESETS,
      compute: function (v) {
        if (!(pos(v.L) && pos(v.E) && pos(v.dE) && pos(v.dL))) return [{ label: 'Enter a positive value in every box.', value: '' }];
        var r = maVr(v), bad = r.eff > 100.0001;
        return [
          { label: 'Mechanical advantage MA =', value: n4(r.MA) },
          { label: 'Velocity ratio VR =', value: n4(r.VR) },
          { label: 'Efficiency =', value: n4(r.eff), unit: '%', cls: bad ? 'is-wrong' : '', note: bad ? 'More than 100% is impossible: check the measurements.' : (r.eff >= 99.99 ? 'An ideal, frictionless machine.' : 'The rest is lost to friction.') }
        ];
      },
      formula: function (v) {
        if (!(pos(v.L) && pos(v.E) && pos(v.dE) && pos(v.dL))) return '';
        var r = maVr(v);
        return 'MA = load ÷ effort = ' + n4(v.L) + ' ÷ ' + n4(v.E) + ' = ' + n4(r.MA) + '<br>' +
          'VR = distance moved by effort ÷ distance moved by load = ' + n4(v.dE) + ' ÷ ' + n4(v.dL) + ' = ' + n4(r.VR) + '<br>' +
          'efficiency = MA ÷ VR × 100% = ' + n4(r.MA) + ' ÷ ' + n4(r.VR) + ' × 100% = ' + n4(r.eff) + '%';
      },
      source: 'MA = load ÷ effort; VR = distance moved by effort ÷ distance moved by load; efficiency = MA ÷ VR × 100%.'
    });
  });

  var EFF_PRESETS = [
    { label: 'Gear train', values: { Pin: 250, Pout: 230 } },
    { label: 'Belt drive to a conveyor', values: { Pin: 1500, Pout: 1290 } },
    { label: 'V-belt drive', values: { Pin: 1200, Pout: 1020 } },
    { label: 'Conveyor drive, motor sized', values: { Pin: 4000, Pout: 3400 } }
  ];
  W.register('efficiency-calc', 'Efficiency from power', function (body) {
    W.calculator(body, {
      intro: 'Enter the power that goes into a drive and the power that comes out. Efficiency is never above 100%, and the difference is lost, mostly as heat. The presets are example drives.',
      inputs: [
        { key: 'Pin', label: 'Input power', unit: 'W', type: 'number', value: 250, min: 0 },
        { key: 'Pout', label: 'Output power', unit: 'W', type: 'number', value: 230, min: 0 }
      ],
      presets: EFF_PRESETS,
      compute: function (v) {
        if (!(pos(v.Pin) && pos(v.Pout))) return [{ label: 'Enter a positive power in both boxes.', value: '' }];
        var eff = v.Pout / v.Pin * 100, bad = eff > 100.0001;
        return [
          { label: 'Efficiency =', value: n4(eff), unit: '%', cls: bad ? 'is-wrong' : '', note: bad ? 'Impossible: output cannot exceed input.' : '' },
          { label: 'Power lost =', value: bad ? '–' : n4(v.Pin - v.Pout), unit: bad ? '' : 'W' }
        ];
      },
      formula: function (v) {
        if (!(pos(v.Pin) && pos(v.Pout))) return '';
        return 'efficiency = output power ÷ input power × 100% = ' + n4(v.Pout) + ' ÷ ' + n4(v.Pin) + ' × 100% = ' + n4(v.Pout / v.Pin * 100) + '%';
      },
      source: 'Efficiency = output power ÷ input power × 100%. Powers are example values.'
    });
  });

  // ------------------------------------------------------------------ B3.3.4: gear trains
  function gearTrain(v) {
    var stages = [], pairs = [[v.d1, v.D1], [v.d2, v.D2], [v.d3, v.D3]], i;
    for (i = 0; i < 3; i++) { if (pos(pairs[i][0]) && pos(pairs[i][1])) stages.push({ d: pairs[i][0], D: pairs[i][1], r: pairs[i][1] / pairs[i][0] }); else break; }
    var speed = v.N, total = 1;
    stages.forEach(function (s) { total *= s.r; speed = speed / s.r; s.speed = speed; });
    var idlers = Math.max(0, Math.round(v.idl || 0)), meshes = stages.length + idlers;
    var eta = Math.pow((v.eta || 100) / 100, meshes);
    return { stages: stages, total: total, out: stages.length ? v.N / total : NaN, meshes: meshes, same: meshes % 2 === 0, eta: eta, torque: v.T * total * eta };
  }
  var GEAR_PRESETS = [
    { label: 'Compound train (worked example)', values: { N: 1800, T: 2, d1: 12, D1: 36, d2: 15, D2: 60, d3: 0, D3: 0, idl: 0, eta: 100 } },
    { label: 'Idler between driver and driven', values: { N: 900, T: 1, d1: 20, D1: 60, d2: 0, D2: 0, d3: 0, D3: 0, idl: 1, eta: 100 } },
    { label: 'Toy car, two stages, 96% per mesh', values: { N: 2400, T: 0.05, d1: 10, D1: 40, d2: 12, D2: 36, d3: 0, D3: 0, idl: 0, eta: 96 } },
    { label: 'Speed-up pair (whisk; axes at 90° in reality)', values: { N: 120, T: 2, d1: 60, D1: 15, d2: 0, D2: 0, d3: 0, D3: 0, idl: 0, eta: 95 } },
    { label: 'Three-stage gearbox', values: { N: 3000, T: 0.1, d1: 10, D1: 30, d2: 12, D2: 36, d3: 10, D3: 40, idl: 0, eta: 100 } }
  ];
  W.register('gear-train', 'Gear train calculator', function (body) {
    W.calculator(body, {
      intro: 'Enter the teeth on the driver and driven gear of each stage. Leave a stage at 0 to leave it out. The calculator follows the speed shaft by shaft and finds the direction and torque at the output. The presets are example trains.',
      inputs: [
        { key: 'N', label: 'Input speed', unit: 'rpm', type: 'number', value: 1800, min: 0 },
        { key: 'T', label: 'Input torque', unit: 'N·m', type: 'number', value: 2, min: 0 },
        { key: 'd1', label: 'Stage 1 driver teeth', type: 'number', value: 12, min: 0 }, { key: 'D1', label: 'Stage 1 driven teeth', type: 'number', value: 36, min: 0 },
        { key: 'd2', label: 'Stage 2 driver teeth', type: 'number', value: 15, min: 0 }, { key: 'D2', label: 'Stage 2 driven teeth', type: 'number', value: 60, min: 0 },
        { key: 'd3', label: 'Stage 3 driver teeth', type: 'number', value: 0, min: 0 }, { key: 'D3', label: 'Stage 3 driven teeth', type: 'number', value: 0, min: 0 },
        { key: 'idl', label: 'Idler gears', type: 'number', value: 0, min: 0, max: 4, step: 1 },
        { key: 'eta', label: 'Efficiency per mesh', unit: '%', type: 'number', value: 100, min: 1, max: 100 }
      ],
      presets: GEAR_PRESETS,
      compute: function (v) {
        if (!(pos(v.N) && pos(v.d1) && pos(v.D1))) return [{ label: 'Enter an input speed and the teeth for stage 1.', value: '' }];
        var g = gearTrain(v), out = [];
        g.stages.forEach(function (s, i) { out.push({ label: 'Shaft ' + (i + 2) + ' speed =', value: n4(s.speed), unit: 'rpm', note: i === g.stages.length - 1 ? '(output)' : '' }); });
        out.push({ label: 'Total gear ratio =', value: n4(g.total) });
        out.push({ label: 'Output direction:', value: g.same ? 'same as the input' : 'opposite to the input', note: '(' + g.meshes + ' mesh' + (g.meshes === 1 ? '' : 'es') + ')' });
        out.push({ label: 'Output torque =', value: n4(g.torque), unit: 'N·m', note: g.total < 1 ? 'speed gained, torque lost' : 'speed lost, torque gained' });
        return out;
      },
      formula: function (v) {
        if (!(pos(v.N) && pos(v.d1) && pos(v.D1))) return '';
        var g = gearTrain(v), s = [], prev = v.N, ratios = [];
        g.stages.forEach(function (st, i) {
          s.push('Stage ' + (i + 1) + ': ratio = driven ÷ driver = ' + st.D + ' ÷ ' + st.d + ' = ' + n4(st.r) + '; speed = ' + n4(prev) + ' ÷ ' + n4(st.r) + ' = ' + n4(st.speed) + ' rpm');
          prev = st.speed; ratios.push(n4(st.r));
        });
        if (g.stages.length > 1) s.push('Total ratio = ' + ratios.join(' × ') + ' = ' + n4(g.total) + '; check: ' + n4(v.N) + ' ÷ ' + n4(g.total) + ' = ' + n4(g.out) + ' rpm');
        s.push('Output torque = input torque × ratio × efficiency<sup>meshes</sup> = ' + n4(v.T) + ' × ' + n4(g.total) + ' × ' + n4((v.eta || 100) / 100) + '<sup>' + g.meshes + '</sup> = ' + n4(g.torque) + ' N·m');
        return s.join('<br>');
      },
      source: 'Gear ratio = driven teeth ÷ driver teeth; stage ratios multiply. Each mesh reverses the direction (an idler adds a mesh but not a ratio). Torque out = torque in × ratio × efficiency per mesh raised to the number of meshes.'
    });
  });

  // ------------------------------------------------------------------ B3.3.2 / B3.3.4: belt drives
  function beltCalc(v) {
    var ratio = v.dn / v.dr, eta = (v.eta || 100) / 100;
    return { ratio: ratio, out: v.N / ratio, same: !(v.crossed >= 0.5), torque: v.T * ratio * eta };
  }
  var BELT_PRESETS = [
    { label: 'Motor to machine', values: { dr: 40, dn: 160, N: 2800, crossed: 0, T: 1, eta: 100 } },
    { label: '50 mm to 125 mm', values: { dr: 50, dn: 125, N: 2800, crossed: 0, T: 1, eta: 100 } },
    { label: 'Crossed belt', values: { dr: 60, dn: 120, N: 1500, crossed: 1, T: 2, eta: 100 } },
    { label: 'Fan speed-up, 95% efficient', values: { dr: 120, dn: 40, N: 1400, crossed: 0, T: 2, eta: 95 } }
  ];
  W.register('belt-calc', 'Belt drive calculator', function (body) {
    W.calculator(body, {
      intro: 'Enter the pulley diameters and the input speed. A ratio above 1 slows the output and raises the torque; below 1 does the reverse. The presets are example drives.',
      inputs: [
        { key: 'dr', label: 'Driver pulley diameter', unit: 'mm', type: 'number', value: 40, min: 0 },
        { key: 'dn', label: 'Driven pulley diameter', unit: 'mm', type: 'number', value: 160, min: 0 },
        { key: 'N', label: 'Input speed', unit: 'rpm', type: 'number', value: 2800, min: 0 },
        { key: 'crossed', label: 'Belt type', type: 'number', value: 0, min: 0, max: 1, step: 1 },
        { key: 'T', label: 'Input torque', unit: 'N·m', type: 'number', value: 1, min: 0 },
        { key: 'eta', label: 'Efficiency', unit: '%', type: 'number', value: 100, min: 1, max: 100 }
      ],
      presets: BELT_PRESETS,
      compute: function (v) {
        if (!(pos(v.dr) && pos(v.dn) && pos(v.N))) return [{ label: 'Enter both diameters and the input speed.', value: '' }];
        var b = beltCalc(v);
        return [
          { label: 'Belt ratio (VR) =', value: n4(b.ratio) },
          { label: 'Output speed =', value: n4(b.out), unit: 'rpm' },
          { label: 'Output direction:', value: b.same ? 'same as the input' : 'opposite to the input' },
          { label: 'Output torque =', value: n4(b.torque), unit: 'N·m', note: b.ratio < 1 ? 'speed gained, torque lost' : 'speed lost, torque gained' }
        ];
      },
      formula: function (v) {
        if (!(pos(v.dr) && pos(v.dn) && pos(v.N))) return '';
        var b = beltCalc(v);
        return 'ratio = driven diameter ÷ driver diameter = ' + n4(v.dn) + ' ÷ ' + n4(v.dr) + ' = ' + n4(b.ratio) + '<br>' +
          'output speed = input speed ÷ ratio = ' + n4(v.N) + ' ÷ ' + n4(b.ratio) + ' = ' + n4(b.out) + ' rpm<br>' +
          'output torque = ' + n4(v.T) + ' × ' + n4(b.ratio) + ' × ' + n4((v.eta || 100) / 100) + ' = ' + n4(b.torque) + ' N·m';
      },
      source: 'Belt ratio = driven diameter ÷ driver diameter. An open belt keeps the direction; a crossed belt reverses it.'
    });
    // the belt type is chosen with two buttons; the number box it replaces stays hidden and keeps the presets working
    var inp = body.querySelector('input[aria-label^="Belt type"]'), nrow = inp && inp.parentNode;
    if (nrow) {
      var seg = W.segmented('Belt type', [['0', 'Open belt'], ['1', 'Crossed belt']], '0', function (v) {
        inp.value = v; inp.dispatchEvent(new Event('input')); seg.update(v);
      });
      nrow.parentNode.insertBefore(seg, nrow); nrow.style.display = 'none';
      body.addEventListener('click', function () { seg.update(Number(inp.value) >= 0.5 ? '1' : '0'); });
    }
  });

  // ------------------------------------------------------------------ B3.3.6: levers
  function solveLever(v) {
    var L = v.L, E = v.E, a = v.a, b = v.b;
    if (v.find === 'E') E = L * b / a;
    else if (v.find === 'L') L = E * a / b;
    else if (v.find === 'a') a = L * b / E;
    else b = E * a / L;
    return { L: L, E: E, a: a, b: b };
  }
  W.register('lever-solver', 'Lever solver', function (body) {
    W.sliderChart(body, {
      intro: 'Choose a class of lever and which quantity to find, then set the other three. The unknown is calculated from the principle of moments, and the diagram redraws to match (arrows grow with force).',
      ariaLabel: 'A lever drawn with its fulcrum, load, effort and the two arms',
      params: [
        { key: 'cls', type: 'choice', label: 'Class of lever', options: [['1', 'First class'], ['2', 'Second class'], ['3', 'Third class']], value: '2' },
        { key: 'find', type: 'choice', label: 'Find', options: [['E', 'Effort'], ['L', 'Load'], ['a', 'Effort arm'], ['b', 'Load arm']], value: 'E' },
        { key: 'L', label: 'Load L', unit: 'N', min: 5, max: 1500, step: 5, value: 400 },
        { key: 'E', label: 'Effort E', unit: 'N', min: 5, max: 500, step: 5, value: 100 },
        { key: 'a', label: 'Effort arm', unit: 'm', min: 0.02, max: 1.5, step: 0.01, value: 1.2, dp: 2 },
        { key: 'b', label: 'Load arm', unit: 'm', min: 0.02, max: 1.5, step: 0.01, value: 0.3, dp: 2 }
      ],
      presets: [
        { label: 'Wheelbarrow', values: { cls: '2', find: 'E', L: 400, E: 100, a: 1.2, b: 0.3 } },
        { label: 'Pry bar', values: { cls: '1', find: 'L', L: 400, E: 150, a: 0.9, b: 0.1 } },
        { label: 'Tweezers', values: { cls: '3', find: 'L', L: 100, E: 10, a: 0.06, b: 0.1 } },
        { label: 'Can crusher: how long?', values: { cls: '2', find: 'a', L: 600, E: 60, a: 0.5, b: 0.06 } },
        { label: 'Nutcracker', values: { cls: '2', find: 'E', L: 240, E: 40, a: 0.18, b: 0.03 } }
      ],
      height: 250,
      draw: function (root, v, h) {
        var s = solveLever(v), w = h.w, by = 112, cls = v.cls;
        // the quantity being solved for is an output, so lock its slider and show the calculated value
        var labels = { L: 'Load L', E: 'Effort E', a: 'Effort arm', b: 'Load arm' }, units = { L: 'N', E: 'N', a: 'm', b: 'm' };
        Array.prototype.forEach.call(body.querySelectorAll('.w-slider-row'), function (row, i) {
          var key = ['L', 'E', 'a', 'b'][i], input = row.querySelector('input'), label = row.querySelector('.w-slider-label');
          if (!input || !label) return;
          var solved = key === v.find;
          input.disabled = solved;
          row.classList.toggle('is-solved', solved);
          if (solved) label.textContent = labels[key] + ': ' + (isFinite(s[key]) ? W.fmt(s[key], key === 'a' || key === 'b' ? 2 : 0) + ' ' + units[key] : '–') + ' (calculated)';
          else label.textContent = labels[key] + ': ' + W.fmt(Number(input.value), key === 'a' || key === 'b' ? 2 : 0) + ' ' + units[key];
        });
        if (!(isFinite(s.L) && isFinite(s.E) && isFinite(s.a) && isFinite(s.b)) || s.a <= 0 || s.b <= 0) return;
        var left = cls === '1' ? s.b : 0, right = cls === '1' ? s.a : Math.max(s.a, s.b);
        var sc = (w - 120) / (left + right), fx = 60 + left * sc;
        var xL = cls === '1' ? fx - s.b * sc : fx + s.b * sc, xE = fx + s.a * sc;
        var x0 = fx - left * sc - (left ? 8 : 0), x1 = fx + right * sc + 8, maxF = Math.max(s.L, s.E);
        root.appendChild(W.svg('rect', { x: x0, y: by, width: x1 - x0, height: 8, rx: 2, class: 'w-fill' }));
        root.appendChild(W.svg('polygon', { points: fx + ',' + (by + 8) + ' ' + (fx - 11) + ',' + (by + 30) + ' ' + (fx + 11) + ',' + (by + 30), class: 'w-fill' }));
        var lenL = 24 + 40 * s.L / maxF, lenE = 24 + 40 * s.E / maxF;
        W.arrow(root, xL, by - 2 - lenL, xL, by - 2, 'w-arrow', 9);
        W.text(root, xL, by - lenL - 8, 'Load ' + n4(s.L) + ' N', 'w-text', xL < 70 ? 'start' : (xL > w - 70 ? 'end' : 'middle'));
        if (cls === '1') {
          W.arrow(root, xE, by - 2 - lenE, xE, by - 2, 'w-arrow-2', 9);
          W.text(root, xE, by - lenE - 8, 'Effort ' + n4(s.E) + ' N', 'w-text', xE > w - 70 ? 'end' : 'middle');
        } else {
          W.arrow(root, xE, by + 10 + lenE, xE, by + 10, 'w-arrow-2', 9);
          W.text(root, xE, by + 10 + lenE + 16, 'Effort ' + n4(s.E) + ' N', 'w-text', xE > w - 70 ? 'end' : 'middle');
        }
        W.text(root, fx, by + 46, 'fulcrum', 'w-text-small', 'middle');
        var yd = 206;
        [[fx, xL, 'load arm ' + n4(s.b) + ' m', yd - 18], [fx, xE, 'effort arm ' + n4(s.a) + ' m', yd + 10]].forEach(function (d) {
          var a = Math.min(d[0], d[1]), b = Math.max(d[0], d[1]);
          root.appendChild(W.svg('line', { x1: a, y1: d[3], x2: b, y2: d[3], class: 'w-line-soft' }));
          if (d[1] === xL || cls === '1') root.appendChild(W.svg('line', { x1: d[1], y1: by + 10, x2: d[1], y2: d[3], class: 'w-line-soft', 'stroke-dasharray': '3 4' }));
          W.text(root, (a + b) / 2, d[3] - 5, d[2], 'w-text-small', 'middle');
        });
      },
      readout: function (v) {
        var s = solveLever(v), f = v.find, sub, ans;
        if (!(isFinite(s.L) && isFinite(s.E) && isFinite(s.a) && isFinite(s.b))) return 'Choose values that are not zero.';
        if (f === 'E') { sub = 'E = L × load arm ÷ effort arm = ' + n4(v.L) + ' × ' + n4(v.b) + ' ÷ ' + n4(v.a) + ' = <strong>' + n4(s.E) + ' N</strong>'; }
        else if (f === 'L') { sub = 'L = E × effort arm ÷ load arm = ' + n4(v.E) + ' × ' + n4(v.a) + ' ÷ ' + n4(v.b) + ' = <strong>' + n4(s.L) + ' N</strong>'; }
        else if (f === 'a') { sub = 'effort arm = L × load arm ÷ E = ' + n4(v.L) + ' × ' + n4(v.b) + ' ÷ ' + n4(v.E) + ' = <strong>' + n4(s.a) + ' m</strong>'; }
        else { sub = 'load arm = E × effort arm ÷ L = ' + n4(v.E) + ' × ' + n4(v.a) + ' ÷ ' + n4(v.L) + ' = <strong>' + n4(s.b) + ' m</strong>'; }
        var note = '';
        if (v.cls === '2' && s.a <= s.b) note = '<br>In a second-class lever the effort arm is the longer one, so these values do not fit that class.';
        if (v.cls === '3' && s.b <= s.a) note = '<br>In a third-class lever the load arm is the longer one, so these values do not fit that class.';
        return 'Principle of moments: effort × effort arm = load × load arm.<br>' + sub + '<br>MA = load ÷ effort = ' + n4(s.L / s.E) + ' (equal to effort arm ÷ load arm = ' + n4(s.a / s.b) + ').' + note;
      },
      source: 'Principle of moments with all forces in newtons and arms measured from the fulcrum. The example values are the products named in the presets.'
    });
  });

  W.register('lever-class-sorter', 'Which class of lever?', function (body) {
    W.sorter(body, {
      intro: 'Find the fulcrum, the load and the effort in each tool, then decide which of the three sits in the middle.',
      categories: [{ key: '1', label: 'First class' }, { key: '2', label: 'Second class' }, { key: '3', label: 'Third class' }],
      items: [
        { text: 'A wheelbarrow', cat: '2', why: 'The wheel (fulcrum) is at one end, the effort at the handles at the other, and the load in between.' },
        { text: 'A pry bar lifting a lid', cat: '1', why: 'The fulcrum is the block under the bar, between the lid and the hand.' },
        { text: 'Tweezers', cat: '3', why: 'The pivot is at the joined end, the load at the tips, and the fingers press in between.' },
        { text: 'A nutcracker', cat: '2', why: 'The hinge is the fulcrum, the nut is in the middle and the hand squeezes at the far end.' },
        { text: 'A pair of scissors, cutting', cat: '1', why: 'The pivot screw lies between the blades (load) and the handles (effort).' },
        { text: 'A bottle opener levering off a cap', cat: '2', why: 'The opener rests on the top of the cap (fulcrum); the cap’s edge (load) lies between that and the hand.' },
        { text: 'A fishing rod lifting a fish', cat: '3', why: 'The bottom hand is the fulcrum, the top hand applies the effort near the middle, and the fish at the tip is the load.' },
        { text: 'A seesaw with two children', cat: '1', why: 'The central pivot sits between the two weights.' }
      ],
      source: 'Classes as defined in A3.3: the middle one of fulcrum, load and effort names the class (fulcrum 1, load 2, effort 3).'
    });
  });

  // ------------------------------------------------------------------ B3.3.5: cam designer
  function camPlan(v) {
    var r = v.rise, d = Math.min(v.dwell, 345 - r), f = Math.min(v.fall, 360 - r - d), low = 360 - r - d - f;
    return { r: r, d: d, f: f, low: low, adj: d !== v.dwell || f !== v.fall };
  }
  function camDisp(c, S, a) {
    a = ((a % 360) + 360) % 360;
    if (a <= c.r) return S * a / c.r;
    if (a <= c.r + c.d) return S;
    if (a <= c.r + c.d + c.f) return S * (1 - (a - c.r - c.d) / c.f);
    return 0;
  }
  W.register('cam-designer', 'Cam designer', function (body) {
    W.sliderChart(body, {
      intro: 'Set the rise, dwell and fall angles and the stroke. The graph shows the follower’s displacement through one turn, and the cam profile is built from it. Whatever angle is left over is a low dwell. Motion here is uniform (straight lines); real cams round the corners.',
      ariaLabel: 'A cam displacement diagram beside the cam profile built from it',
      params: [
        { key: 'rise', label: 'Rise angle', unit: '°', min: 15, max: 180, step: 15, value: 90 },
        { key: 'dwell', label: 'Dwell at the top', unit: '°', min: 0, max: 165, step: 15, value: 90 },
        { key: 'fall', label: 'Fall angle', unit: '°', min: 15, max: 270, step: 15, value: 180 },
        { key: 'S', label: 'Stroke', unit: 'mm', min: 10, max: 40, step: 2, value: 30 },
        { key: 'rpm', label: 'Camshaft speed', unit: 'rpm', min: 30, max: 300, step: 10, value: 120 }
      ],
      presets: [
        { label: 'Labelling machine', values: { rise: 90, dwell: 90, fall: 180, S: 30, rpm: 120 } },
        { label: 'Carton labeller', values: { rise: 120, dwell: 60, fall: 180, S: 24, rpm: 90 } },
        { label: 'Same, rise in 60°', values: { rise: 60, dwell: 60, fall: 240, S: 24, rpm: 90 } }
      ],
      height: function (w) { return w < 500 ? 400 : 230; },
      draw: function (root, v, h) {
        var c = camPlan(v), S = v.S, w = h.w, stacked = w < 500;
        var gw = stacked ? w : w * 0.55, gh = stacked ? 170 : h.h;
        var g = W.svg('g', {}); root.appendChild(g);
        var ax = W.chart(g, { width: gw, height: gh, x0: 0, x1: 360, y0: 0, y1: 40, padL: 40, padB: 36, padT: 24, xTicks: [0, 90, 180, 270, 360], yTicks: [0, 10, 20, 30, 40], xLabel: 'Cam angle (°)', yLabel: 'Follower (mm)' });
        var pts = [[0, 0], [c.r, S], [c.r + c.d, S], [c.r + c.d + c.f, 0], [360, 0]].map(function (p) { return ax.sx(p[0]).toFixed(1) + ',' + ax.sy(p[1]).toFixed(1); }).join(' ');
        g.appendChild(W.svg('polyline', { points: pts, class: 'w-line-accent' }));
        // profile
        var cx = stacked ? w / 2 : gw + (w - gw) / 2, cy = stacked ? 170 + 110 : h.h / 2 + 4;
        var maxpx = stacked ? 92 : Math.min((w - gw) / 2 - 10, h.h / 2 - 22), k = maxpx / 53, poly = [], a;
        for (a = 0; a <= 360; a += 3) {
          var rr = (13 + camDisp(c, S, a)) * k, th = a * Math.PI / 180;
          poly.push((cx - rr * Math.sin(th)).toFixed(1) + ',' + (cy - rr * Math.cos(th)).toFixed(1));
        }
        root.appendChild(W.svg('polygon', { points: poly.join(' '), class: 'w-fill' }));
        root.appendChild(W.svg('circle', { cx: cx, cy: cy, r: 13 * k, class: 'w-line-soft', 'stroke-dasharray': '3 3' }));
        root.appendChild(W.svg('circle', { cx: cx, cy: cy, r: 3, class: 'w-solid' }));
        root.appendChild(W.svg('circle', { cx: cx, cy: cy - 13 * k - 6, r: 6, class: 'w-fill-warm' }));
        root.appendChild(W.svg('line', { x1: cx, y1: cy - 13 * k - 12, x2: cx, y2: cy - 53 * k - 12, class: 'w-line' }));
        // rotation arrow: the cam turns clockwise, as the profile is drawn
        var ar = maxpx + 7, t1 = 35 * Math.PI / 180, t2 = 95 * Math.PI / 180;
        root.appendChild(W.svg('path', { d: 'M' + (cx + ar * Math.sin(t1)).toFixed(1) + ',' + (cy - ar * Math.cos(t1)).toFixed(1) + ' A' + ar.toFixed(1) + ',' + ar.toFixed(1) + ' 0 0 1 ' + (cx + ar * Math.sin(t2)).toFixed(1) + ',' + (cy - ar * Math.cos(t2)).toFixed(1), class: 'w-arrow', fill: 'none' }));
        var hx = cx + ar * Math.sin(t2), hy = cy - ar * Math.cos(t2), tx = Math.cos(t2), ty = Math.sin(t2), nx = -ty, ny = tx;
        root.appendChild(W.svg('polygon', { points: [[hx + tx * 8, hy + ty * 8], [hx + nx * 4, hy + ny * 4], [hx - nx * 4, hy - ny * 4]].map(function (q) { return q[0].toFixed(1) + ',' + q[1].toFixed(1); }).join(' '), class: 'w-arrow w-arrow-head' }));
        W.text(root, cx, cy + maxpx + 18, 'Cam profile (base circle 13 mm)', 'w-text-small', 'middle');
      },
      readout: function (v) {
        var c = camPlan(v), T = 60 / v.rpm, tr = c.r / 360 * T, td = c.d / 360 * T, tf = c.f / 360 * T, vr = v.S / tr, vf = v.S / tf;
        return 'Cycle: rise ' + c.r + '° + dwell ' + c.d + '° + fall ' + c.f + '° + low dwell ' + c.low + '° = 360°' + (c.adj ? ' (angles trimmed so the cycle fits)' : '') + '.<br>' +
          'One turn at ' + v.rpm + ' rpm takes 60 ÷ ' + v.rpm + ' = ' + n4(T) + ' s. The dwell at the top lasts ' + c.d + ' ÷ 360 × ' + n4(T) + ' = <strong>' + n4(td) + ' s</strong>.<br>' +
          'Average follower speed on the rise: ' + v.S + ' mm ÷ ' + n4(tr) + ' s = ' + n4(vr) + ' mm/s; on the fall: ' + v.S + ' ÷ ' + n4(tf) + ' = ' + n4(vf) + ' mm/s. ' +
          (vr > vf * 1.05 ? 'The rise is ' + n4(vr / vf) + ' times as fast as the fall, so expect more force and wear there.' : (vf > vr * 1.05 ? 'The fall is ' + n4(vf / vr) + ' times as fast as the rise.' : 'Rise and fall are equally steep.'));
      },
      source: 'Displacement against cam angle, with the cam radius = base radius + displacement (as in B3.3.5). Dwell time = dwell angle ÷ 360 × time for one revolution. Values are example specifications.'
    });
  });

  // ------------------------------------------------------------------ B3.3.4: choosing the drive
  function opt(text, ok, why) { return { text: text, ok: ok, why: why }; }
  W.register('drive-chooser', 'Choose the drive', function (body) {
    W.matcher(body, {
      intro: 'Choose the drive that suits each brief, using the decision table in B3.3.4.',
      shuffle: true,
      scenarios: [
        { prompt: 'A 3D printer’s carriage must move exactly 0.1 mm for every motor step. The motor shaft is 150 mm from the carriage pulley, and no slip can be tolerated.', options: [
          opt('Timing (synchronous) belt', true, 'Its teeth mesh with the pulleys, so it cannot slip, it spans the distance, and it needs no oil.'),
          opt('V-belt', false, 'A V-belt grips by friction and slips, so the carriage would lose position.'),
          opt('Worm and wheel', false, 'A worm gives a huge reduction in one stage and is not what a carriage on a belt needs.'),
          opt('Bevel gears', false, 'Bevel gears turn rotation through a corner and cannot span 150 mm.')] },
        { prompt: 'A drive on a farm trailer must carry high torque between shafts 600 mm apart, outdoors, in mud, with parts that can be bought anywhere.', options: [
          opt('Chain and sprocket', true, 'A positive drive for high loads over a distance that tolerates dirt, and the parts are standard.'),
          opt('Spur gear train', false, 'It would need a long chain of gears to cover 600 mm, and mud would foul the teeth.'),
          opt('V-belt', false, 'It slips when wet and muddy and is a poor choice for high torque.'),
          opt('Worm and wheel', false, 'It is for large reductions in a compact space, not for spanning a gap.')] },
        { prompt: 'A hand winch needs a 60:1 reduction in a single compact stage, and the load must not run back down when the handle is released.', options: [
          opt('Worm and wheel', true, 'It gives 40:1 or more in one pair and is self-locking, so the load cannot drive it backwards.'),
          opt('Timing belt', false, 'A belt gives a modest ratio and can be back-driven.'),
          opt('Spur gear pair', false, 'A single spur pair rarely exceeds about 6 to 8:1, and it can run backwards.'),
          opt('Chain and sprocket', false, 'A chain drive has no self-locking and cannot reach 60:1 in one stage.')] },
        { prompt: 'In a hand drill the crank handle’s axis is at right angles to the chuck’s axis.', options: [
          opt('Bevel gears', true, 'Bevel gears pass rotation round a corner when the shafts meet at an angle.'),
          opt('Spur gears', false, 'Spur gears need parallel shafts.'),
          opt('V-belt', false, 'A belt between shafts at 90° would need twisting and guiding; bevel gears do it directly.'),
          opt('Chain and sprocket', false, 'A chain needs the sprockets in the same plane, so the shafts must be parallel.')] },
        { prompt: 'A compact gearbox must connect two shafts 40 mm apart with an exact ratio, high torque and no slip.', options: [
          opt('Gear train', true, 'Shafts close together, exact ratio, high torque in a small space: a positive gear drive.'),
          opt('V-belt', false, 'A belt is for shafts further apart, and it slips, so the ratio is not exact.'),
          opt('Chain and sprocket', false, 'A chain is for longer distances and needs room for the sprockets and oil.'),
          opt('Crossed belt', false, 'A crossed belt reverses the direction but still slips and rubs on itself.')] },
        { prompt: 'A pillar drill’s motor is 300 mm from its spindle. It should run quietly at low cost, change speed by moving the drive between steps on the pulleys, and protect the motor if the bit jams.', options: [
          opt('V-belt on stepped pulleys', true, 'It spans the gap cheaply and quietly, and slips rather than stalling the motor when the bit jams.'),
          opt('Spur gear train', false, 'Gears would be noisy, costly over 300 mm, and cannot slip to protect the motor.'),
          opt('Worm and wheel', false, 'It would give a very large reduction that a drill spindle does not need.'),
          opt('Timing belt', false, 'A toothed belt cannot slip, so a jam would stall the motor, and moving between pulley steps is harder.')] }
      ],
      source: 'Decision rules from the table in B3.3.4. The briefs are examples written for this book.'
    });
  });

  // ------------------------------------------------------------------ practice
  var MP = [
    { q: 'A 15-tooth driver gear turning at 1,500 rpm drives a 75-tooth gear. What is the output speed?', answer: 300, unit: 'rpm', inv: 7500, working: 'VR = driven ÷ driver = 75 ÷ 15 = 5. Output speed = 1,500 ÷ 5 = 300 rpm.' },
    { q: 'A block and tackle has five rope strands supporting a 1,000 N load. Ignoring friction, what effort is needed?', answer: 200, unit: 'N', working: 'Ideal MA = number of supporting strands = 5. Effort = load ÷ MA = 1,000 ÷ 5 = 200 N.' },
    { q: 'A gearbox is 90% efficient and must deliver 1.8 kW to its load. What power must the motor supply?', answer: 2, unit: 'kW', hint: 'Efficiency = output ÷ input, so input = output ÷ efficiency. The motor must supply more than the output.', working: 'Efficiency = output ÷ input, so input = 1.8 ÷ 0.90 = 2.0 kW.' },
    { q: 'A machine has a velocity ratio of 8. An effort of 80 N raises a load of 480 N. What is its efficiency?', answer: 75, unit: '%', working: 'MA = load ÷ effort = 480 ÷ 80 = 6. Efficiency = MA ÷ VR × 100% = 6 ÷ 8 × 100% = 75%.' },
    { q: 'A motor turning at 3,600 rpm drives gear A (12 teeth), which meshes with gear B (48 teeth). Gear C (10 teeth) shares B’s shaft and meshes with gear D (50 teeth). What is the speed of D?', answer: 180, unit: 'rpm', working: 'Stage 1 ratio = 48 ÷ 12 = 4, so B and C turn at 3,600 ÷ 4 = 900 rpm. Stage 2 ratio = 50 ÷ 10 = 5, so D turns at 900 ÷ 5 = 180 rpm. Total ratio 4 × 5 = 20; 3,600 ÷ 20 = 180 rpm.' },
    { q: 'A 60 mm pulley on a motor at 1,440 rpm drives a 180 mm pulley by an open belt. What is the speed of the driven pulley?', answer: 480, unit: 'rpm', working: 'Belt ratio = driven ÷ driver = 180 ÷ 60 = 3. Output speed = 1,440 ÷ 3 = 480 rpm.' },
    { q: 'A pry bar is 1.5 m long. The fulcrum is 0.25 m from the load end, and the user pushes at the other end with an effort of 80 N. What load is lifted?', answer: 400, unit: 'N', working: 'Load arm = 0.25 m. Effort arm = 1.5 − 0.25 = 1.25 m. Load = effort × effort arm ÷ load arm = 80 × 1.25 ÷ 0.25 = 400 N.' },
    { q: 'A cam turns at 120 rpm and has a dwell of 54°. For how long does the follower stay still in each revolution?', answer: 0.075, unit: 's', tol: 0.1, working: 'One revolution takes 60 ÷ 120 = 0.5 s. The dwell is 54 ÷ 360 = 0.15 of a revolution, so it lasts 0.15 × 0.5 = 0.075 s.' },
    { q: 'A 40 mm pulley on a motor at 2,400 rpm drives a 120 mm pulley by a belt. A 50 mm pulley on the same shaft as the 120 mm pulley drives a 100 mm pulley by a second belt. What is the speed of the 100 mm pulley?', answer: 400, unit: 'rpm', hint: 'The two belts are two stages, and their ratios multiply. Using only the first and last diameters gives the wrong answer.', working: 'Stage 1 ratio = 120 ÷ 40 = 3, so the shared shaft turns at 2,400 ÷ 3 = 800 rpm. Stage 2 ratio = 100 ÷ 50 = 2, so the last pulley turns at 800 ÷ 2 = 400 rpm. Total ratio 3 × 2 = 6; 2,400 ÷ 6 = 400 rpm.' },
    { q: 'A rope is tied to a ceiling hook, runs under a movable pulley that carries a 500 N load, then up and over a fixed pulley on the ceiling and down to the user’s hands. Ignoring friction, what effort is needed?', answer: 250, unit: 'N', hint: 'Count the rope parts that run to the moving pulley. The free end that leaves the fixed pulley is not counted.', working: 'Two rope parts run to the movable pulley: the one tied to the hook and the one that rises to the fixed pulley. The part pulled down from the fixed pulley is the free end and is not counted. Ideal MA = 2, so effort = 500 ÷ 2 = 250 N.' },
    { q: 'A motor delivers 2 N·m at 1,500 rpm to a gearbox whose output shaft delivers 8 N·m at 300 rpm. What is the efficiency of the gearbox?', answer: 80, unit: '%', hint: 'Power = torque × angular speed. Find the power in and the power out, then divide.', working: 'Power in = 2 N·m × (1,500 × 2π ÷ 60 = 157.1 rad/s) = 314.2 W. Power out = 8 × (300 × 2π ÷ 60 = 31.42 rad/s) = 251.3 W. Efficiency = 251.3 ÷ 314.2 × 100% = 80%.' },
    { q: 'A 60-tooth driver gear at 200 rpm drives a 12-tooth gear. What is the output speed?', answer: 1000, unit: 'rpm', inv: 40, working: 'Gear ratio = driven ÷ driver = 12 ÷ 60 = 0.2. Output speed = 200 ÷ 0.2 = 1,000 rpm. A ratio below 1 gives a faster output.' }
  ];
  W.register('mech-practice', 'Mechanisms practice', function (body) {
    practice(body, { intro: 'Choose the formula, substitute and check. Ratios are always driven ÷ driver; speeds divide by the ratio.', problems: MP, source: 'Problems written for this book; all values are example values.' });
  });

  var TESTABLE = { MP: MP, GEAR_PRESETS: GEAR_PRESETS, BELT_PRESETS: BELT_PRESETS, MAVR_PRESETS: MAVR_PRESETS, EFF_PRESETS: EFF_PRESETS };
})();


/* ---- B3.4.js ---- */
/* B3.4 Electronic systems application: measuring, calculating, describing, selecting. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, sig = W.sig;
  function append(n, kids) { return W.append(n, kids); }
  function n4(x) { return sig(x, 4); }
  function n3(x) { return sig(x, 3); }
  function has(x) { return typeof x === 'number' && isFinite(x) && x > 0; }
  function opt(text, ok, why) { return { text: text, ok: ok, why: why }; }

  // ------------------------------------------------------------------ shared: practice problems with hidden answers
  function practice(body, spec) {
    var order = W.shuffle(spec.problems.map(function (_, k) { return k; })), at = 0, p;
    var prompt = el('p', { class: 'w-scenario-prompt' });
    var progress = el('p', { class: 'w-progress' });
    var field = null, fieldBox = el('div');
    var feedback = W.status('w-feedback');
    var working = el('p', { class: 'ds-why', hidden: true });
    var check = el('button', { type: 'button', class: 'btn-primary', text: 'Check my answer' });
    var show = el('button', { type: 'button', class: 'btn-quiet', text: 'Show working' });
    var next = el('button', { type: 'button', class: 'btn-quiet', text: 'Next problem' });
    append(body, [W.intro(spec.intro), progress, prompt, fieldBox, el('div', { class: 'w-actions' }, [check, show, next]), feedback, working, W.source(spec.source)]);
    function load() {
      p = spec.problems[order[at % order.length]];
      progress.textContent = 'Problem ' + (at % order.length + 1) + ' of ' + order.length;
      prompt.innerHTML = p.q;
      field = W.number({ label: 'Your answer', unit: p.unit, step: 'any', value: '' }, function () {});
      W.clear(fieldBox); fieldBox.appendChild(field);
      feedback.textContent = ''; feedback.className = 'w-feedback';
      working.hidden = true; working.innerHTML = p.working;
    }
    check.addEventListener('click', function () {
      var v = field.value();
      if (!isFinite(v)) { feedback.className = 'w-feedback is-wrong'; feedback.textContent = 'Type a number first.'; return; }
      var rel = Math.abs(v - p.answer) / Math.abs(p.answer);
      if (rel <= (p.tol || 0.02)) {
        feedback.className = 'w-feedback is-right'; feedback.innerHTML = '<strong>Correct.</strong> ' + n4(p.answer) + (p.unit ? ' ' + p.unit : '') + '.';
        working.hidden = false;
      } else {
        var flipped = p.inv && Math.abs(v - p.inv) / Math.abs(p.inv) <= 0.02;
        feedback.className = 'w-feedback is-wrong';
        feedback.innerHTML = '<strong>Not quite.</strong> ' + (flipped ? (p.invHint || 'It looks as if the formula has been turned upside down.') : (p.hint || 'Re-read the question, check which formula applies and whether the units match (amps, not milliamps).'));
      }
    });
    show.addEventListener('click', function () { working.hidden = false; });
    next.addEventListener('click', function () { at++; load(); });
    load();
  }

  // ------------------------------------------------------------------ B3.4.2: which meter connection?
  W.register('meter-sorter', 'Which meter connection?', function (body) {
    W.sorter(body, {
      intro: 'Each task needs the multimeter connected in a particular way. Decide which way before you pick up the probes.',
      categories: [
        { key: 'par', label: 'In parallel, circuit on' },
        { key: 'ser', label: 'In series, circuit broken' },
        { key: 'iso', label: 'Across it, power off' }
      ],
      items: [
        { text: 'Check that a 9 V battery still has 9 V', cat: 'par', why: 'Voltage is measured across the two terminals, in parallel, with the battery working.' },
        { text: 'Find the current a motor draws while it runs', cat: 'ser', why: 'The current has to flow through the meter, so the circuit is opened and the meter put in the gap.' },
        { text: 'Read the value of an unmarked resistor from a drawer', cat: 'iso', why: 'Resistance is measured on a component by itself with no supply, because the meter supplies its own tiny current.' },
        { text: 'See how much voltage is lost across an LED’s series resistor', cat: 'par', why: 'A voltage drop is measured across the component, with probes on both ends and the circuit powered.' },
        { text: 'Measure the current an LED strip takes from its supply', cat: 'ser', why: 'The meter must sit in the supply line so the strip’s current passes through it.' },
        { text: 'Check whether a thermistor has the resistance on its label', cat: 'iso', why: 'Take it out of the circuit (or switch off and lift one leg) so that nothing else is in parallel with it.' },
        { text: 'Find out whether a switch is dropping voltage while it is closed', cat: 'par', why: 'The drop across the closed switch is a voltage, read in parallel while current flows.' }
      ],
      source: 'Connections as in the multimeter table in B3.4.2.'
    });
  });

  // ------------------------------------------------------------------ B3.4.2: oscilloscope reader
  function scopeNums(v) {
    var vdiv = Number(v.vdiv), tdiv = Number(v.tdiv), amp = Number(v.amp), per = Number(v.per);
    var T = per * tdiv;                       // ms
    var r = { T: T, f: 1000 / T };
    if (v.wave === 'sine') { r.peak = amp * vdiv; r.pp = 2 * amp * vdiv; }
    else { r.high = amp * vdiv; r.on = T * v.duty / 100; }
    return r;
  }
  W.register('scope-reader', 'Read the oscilloscope', function (body) {
    W.sliderChart(body, {
      intro: 'Change the settings and the trace. The readout shows how the numbers come from counting divisions: voltage = divisions × volts per division, period = divisions × time per division, frequency = 1 ÷ period. The presets are example signals.',
      ariaLabel: 'An oscilloscope screen with ten by eight divisions showing a sine wave or a pulse train',
      params: [
        { key: 'wave', type: 'choice', label: 'Signal', options: [['sine', 'Sine wave'], ['square', 'Pulse train']], value: 'sine' },
        { key: 'vdiv', type: 'choice', label: 'Volts per division', options: [['0.5', '0.5 V'], ['1', '1 V'], ['2', '2 V'], ['5', '5 V']], value: '2' },
        { key: 'tdiv', type: 'choice', label: 'Time per division', options: [['0.1', '0.1 ms'], ['0.2', '0.2 ms'], ['0.5', '0.5 ms'], ['1', '1 ms']], value: '0.5' },
        { key: 'amp', label: 'Height of the trace', unit: 'div', min: 1, max: 4, step: 0.5, value: 2, dp: 1 },
        { key: 'per', label: 'One period spans', unit: 'div', min: 2, max: 10, step: 0.5, value: 4, dp: 1 },
        { key: 'duty', label: 'Pulse on-time (pulse train only)', unit: '%', min: 10, max: 90, step: 10, value: 40 }
      ],
      presets: [
        { label: '4 V sine', values: { wave: 'sine', vdiv: '2', tdiv: '0.5', amp: 2, per: 4 } },
        { label: 'Slow sensor wave', values: { wave: 'sine', vdiv: '1', tdiv: '1', amp: 2.5, per: 5 } },
        { label: 'PWM pulse train', values: { wave: 'square', vdiv: '2', tdiv: '0.2', amp: 2.5, per: 5, duty: 40 } }
      ],
      height: function (w) { return Math.round(Math.min(w, 520) * 0.62); },
      readout: function (v) {
        var r = scopeNums(v), vd = Number(v.vdiv), td = Number(v.tdiv);
        if (v.wave === 'sine') {
          return 'Peak = ' + n3(v.amp) + ' div × ' + v.vdiv + ' V/div = <strong>' + n3(r.peak) + ' V</strong>.<br>Period T = ' + n3(v.per) + ' div × ' + v.tdiv + ' ms/div = <strong>' + n3(r.T) + ' ms</strong>.<br>Frequency f = 1 ÷ T = 1 ÷ ' + n3(r.T / 1000) + ' s = <strong>' + n3(r.f) + ' Hz</strong>.';
        }
        return 'High level = ' + n3(v.amp) + ' div × ' + v.vdiv + ' V/div = <strong>' + n3(r.high) + ' V</strong>.<br>Period T = ' + n3(v.per) + ' div × ' + v.tdiv + ' ms/div = <strong>' + n3(r.T) + ' ms</strong>, so f = 1 ÷ T = <strong>' + n3(r.f) + ' Hz</strong>.<br>Duty cycle = on-time ÷ period = <strong>' + v.duty + '%</strong> (the signal is high for ' + n3(r.on) + ' ms of each ' + n3(r.T) + ' ms).';
      },
      draw: function (root, v, h) {
        var w = h.w, H = h.h, padX = 6, dw = (w - 2 * padX) / 10, dh = (H - 12) / 8, x0 = padX, y0 = 6, cy = y0 + 4 * dh, i;
        root.appendChild(W.svg('rect', { x: x0, y: y0, width: 10 * dw, height: 8 * dh, rx: 6, class: 'w-fill' }));
        for (i = 1; i < 10; i++) root.appendChild(W.svg('line', { x1: x0 + i * dw, y1: y0, x2: x0 + i * dw, y2: y0 + 8 * dh, class: 'w-line-soft' }));
        for (i = 1; i < 8; i++) root.appendChild(W.svg('line', { x1: x0, y1: y0 + i * dh, x2: x0 + 10 * dw, y2: y0 + i * dh, class: 'w-line-soft' }));
        var per = Number(v.per), amp = Number(v.amp), pts = [], k, t;
        if (v.wave === 'sine') {
          root.appendChild(W.svg('line', { x1: x0, y1: cy, x2: x0 + 10 * dw, y2: cy, class: 'w-line' }));
          for (k = 0; k <= 400; k++) { t = k / 40; pts.push((x0 + t * dw).toFixed(1) + ',' + (cy - amp * dh * Math.sin(2 * Math.PI * t / per)).toFixed(1)); }
        } else {
          var lo = cy + amp * dh / 2, hi = cy - amp * dh / 2, on = per * v.duty / 100;
          root.appendChild(W.svg('line', { x1: x0, y1: lo, x2: x0 + 10 * dw, y2: lo, class: 'w-line-soft' }));
          W.text(root, x0 + 4, lo + 14, '0 V', 'w-text-small');
          var tt = 0, cur = 'hi';
          pts.push((x0).toFixed(1) + ',' + hi.toFixed(1));
          while (tt < 10) {
            var cyc = Math.floor(tt / per) * per;
            var edgeHi = cyc + on, edgeEnd = cyc + per;
            pts.push((x0 + Math.min(edgeHi, 10) * dw).toFixed(1) + ',' + hi.toFixed(1));
            if (edgeHi < 10) { pts.push((x0 + edgeHi * dw).toFixed(1) + ',' + lo.toFixed(1)); pts.push((x0 + Math.min(edgeEnd, 10) * dw).toFixed(1) + ',' + lo.toFixed(1)); }
            if (edgeEnd < 10) pts.push((x0 + edgeEnd * dw).toFixed(1) + ',' + hi.toFixed(1));
            tt = edgeEnd;
          }
        }
        root.appendChild(W.svg('polyline', { points: pts.join(' '), class: 'w-line-accent' }));
        // period bracket
        var by = y0 + 0.9 * dh;
        root.appendChild(W.svg('line', { x1: x0 + (v.wave === 'sine' ? per / 4 : 0) * dw, y1: by, x2: x0 + ((v.wave === 'sine' ? per / 4 : 0) + per) * dw, y2: by, class: 'w-line' }));
        W.text(root, x0 + ((v.wave === 'sine' ? per / 4 : 0) + per / 2) * dw, by - 4, 'one period', 'w-text-small', 'middle');
      }
    });
  });

  // ------------------------------------------------------------------ B3.4.3: Ohm's law and power
  function ohm(v) {
    var V = has(v.V) ? v.V : null, I = has(v.I) ? v.I : null, R = has(v.R) ? v.R : null, P = has(v.P) ? v.P : null;
    var n = (V !== null) + (I !== null) + (R !== null) + (P !== null);
    if (n !== 2) return { n: n };
    var o = { n: n, V: V, I: I, R: R, P: P, how: {} };
    if (V !== null && I !== null) { o.R = V / I; o.P = V * I; o.how.R = 'R = V ÷ I = ' + n4(V) + ' ÷ ' + n4(I); o.how.P = 'P = V × I = ' + n4(V) + ' × ' + n4(I); }
    else if (V !== null && R !== null) { o.I = V / R; o.P = V * V / R; o.how.I = 'I = V ÷ R = ' + n4(V) + ' ÷ ' + n4(R); o.how.P = 'P = V² ÷ R = ' + n4(V) + '² ÷ ' + n4(R); }
    else if (V !== null && P !== null) { o.I = P / V; o.R = V * V / P; o.how.I = 'I = P ÷ V = ' + n4(P) + ' ÷ ' + n4(V); o.how.R = 'R = V² ÷ P = ' + n4(V) + '² ÷ ' + n4(P); }
    else if (I !== null && R !== null) { o.V = I * R; o.P = I * I * R; o.how.V = 'V = I × R = ' + n4(I) + ' × ' + n4(R); o.how.P = 'P = I² × R = ' + n4(I) + '² × ' + n4(R); }
    else if (I !== null && P !== null) { o.V = P / I; o.R = P / (I * I); o.how.V = 'V = P ÷ I = ' + n4(P) + ' ÷ ' + n4(I); o.how.R = 'R = P ÷ I² = ' + n4(P) + ' ÷ ' + n4(I) + '²'; }
    else { o.I = Math.sqrt(P / R); o.V = Math.sqrt(P * R); o.how.I = 'I = √(P ÷ R) = √(' + n4(P) + ' ÷ ' + n4(R) + ')'; o.how.V = 'V = √(P × R) = √(' + n4(P) + ' × ' + n4(R) + ')'; }
    return o;
  }
  var OHM_PRESETS = [
    { label: 'LED resistor: 3 V at 20 mA', values: { V: 3, I: 0.02, R: '', P: '' } },
    { label: 'Desk fan: 12 V at 0.99 A', values: { V: 12, I: 0.99, R: '', P: '' } },
    { label: 'Kettle: 230 V, 2300 W', values: { V: 230, I: '', R: '', P: 2300 } },
    { label: '50 Ω across 5 V', values: { V: 5, I: '', R: 50, P: '' } },
    { label: 'Heater: 5 V at 2 A', values: { V: 5, I: 2, R: '', P: '' } },
    { label: 'Resistor rating: 100 Ω, 0.25 W', values: { V: '', I: '', R: 100, P: 0.25 } }
  ];
  W.register('ohms-law-calc', 'Ohm’s law and power', function (body) {
    W.calculator(body, {
      intro: 'Fill in <strong>any two</strong> of voltage, current, resistance and power, and leave the other two empty. The calculator finds both and shows the substitution. Use amps, not milliamps (20 mA is 0.02 A). The presets are example circuits.',
      inputs: [
        { key: 'V', label: 'Voltage V', unit: 'V', type: 'number', value: 3, min: 0 },
        { key: 'I', label: 'Current I', unit: 'A', type: 'number', value: 0.02, min: 0 },
        { key: 'R', label: 'Resistance R', unit: 'Ω', type: 'number', value: '', min: 0 },
        { key: 'P', label: 'Power P', unit: 'W', type: 'number', value: '', min: 0 }
      ],
      presets: OHM_PRESETS,
      compute: function (v) {
        var o = ohm(v);
        if (o.n < 2) return [{ label: 'Fill in two of the four boxes.', value: '' }];
        if (o.n > 2) return [{ label: 'Leave two boxes empty so the other two can be found.', value: '' }];
        var out = [], names = { V: ['Voltage V =', 'V'], I: ['Current I =', 'A'], R: ['Resistance R =', 'Ω'], P: ['Power P =', 'W'] };
        ['V', 'I', 'R', 'P'].forEach(function (k) {
          if (o.how[k]) out.push({ label: names[k][0], value: n4(o[k]), unit: names[k][1] });
        });
        if (o.P <= 5) out.push({ label: 'If this is a resistor:', value: '', note: 'choose a power rating of at least ' + n3(o.P * 2) + ' W (twice the ' + n3(o.P) + ' W it dissipates).' });
        return out;
      },
      formula: function (v) {
        var o = ohm(v);
        if (o.n !== 2) return '';
        var parts = [];
        ['V', 'I', 'R', 'P'].forEach(function (k) { if (o.how[k]) parts.push(o.how[k] + ' = ' + n4(o[k])); });
        return 'V = I R and P = V I<br>' + parts.join('<br>');
      },
      source: 'V = IR and P = VI, with P = I²R and P = V²/R by substitution (B3.4.3).'
    });
  });

  // ------------------------------------------------------------------ B3.4.4: series and parallel, resistors and capacitors
  function combos(v, keys) {
    var vals = keys.map(function (k) { return v[k]; }).filter(has);
    return vals;
  }
  function seriesParallel(vals, isCap) {
    var sum = 0, recip = 0;
    vals.forEach(function (x) { sum += x; recip += 1 / x; });
    return { sum: sum, recip: 1 / recip, rs: recip };
  }
  function spCalc(body, cfg) {
    W.calculator(body, {
      intro: cfg.intro,
      inputs: [
        { key: 'a', label: cfg.sym + '₁', unit: cfg.unit, type: 'number', value: 100, min: 0 },
        { key: 'b', label: cfg.sym + '₂', unit: cfg.unit, type: 'number', value: 100, min: 0 },
        { key: 'c', label: cfg.sym + '₃ (optional)', unit: cfg.unit, type: 'number', value: '', min: 0 }
      ],
      presets: cfg.presets,
      compute: function (v) {
        var vals = combos(v, ['a', 'b', 'c']);
        if (vals.length < 2) return [{ label: 'Enter at least two values.', value: '' }];
        var r = seriesParallel(vals);
        var small = Math.min.apply(null, vals);
        return [
          { label: cfg.sword + ' in series =', value: n4(cfg.res ? r.sum : r.recip), unit: cfg.unit, note: cfg.res ? 'Larger than the biggest.' : 'Smaller than the smallest.' },
          { label: cfg.sword + ' in parallel =', value: n4(cfg.res ? r.recip : r.sum), unit: cfg.unit, note: cfg.res ? 'Smaller than the smallest (' + n4(small) + ').' : 'Larger than the biggest.' }
        ];
      },
      formula: function (v) {
        var vals = combos(v, ['a', 'b', 'c']);
        if (vals.length < 2) return '';
        var r = seriesParallel(vals), sym = cfg.res ? 'R' : 'C';
        var addTxt = sym + ' = ' + vals.map(n4).join(' + ') + ' = ' + n4(r.sum) + ' ' + cfg.unit;
        var recTxt = '1/' + sym + ' = ' + vals.map(function (x) { return '1/' + n4(x); }).join(' + ') + ' = ' + n4(r.rs) + ', so ' + sym + ' = ' + n4(r.recip) + ' ' + cfg.unit;
        return cfg.res ? ('Series: ' + addTxt + '<br>Parallel: ' + recTxt) : ('Series: ' + recTxt + '<br>Parallel: ' + addTxt);
      },
      source: cfg.source
    });
  }
  var RES_PRESETS = [
    { label: '100 Ω and 100 Ω', values: { a: 100, b: 100, c: '' } },
    { label: '100 Ω and 47 Ω', values: { a: 100, b: 47, c: '' } },
    { label: 'Three: 100, 220, 330 Ω', values: { a: 100, b: 220, c: 330 } },
    { label: 'Two 150 Ω make 75 Ω', values: { a: 150, b: 150, c: '' } }
  ];
  var CAP_PRESETS = [
    { label: 'Two 220 µF', values: { a: 220, b: 220, c: '' } },
    { label: '100 µF and 47 µF', values: { a: 100, b: 47, c: '' } },
    { label: 'Two 100 µF', values: { a: 100, b: 100, c: '' } },
    { label: 'Three: 10, 22, 47 µF', values: { a: 10, b: 22, c: 47 } }
  ];
  W.register('resistors-calc', 'Resistors in series and parallel', function (body) {
    spCalc(body, { res: true, sym: 'R', sword: 'Resistance', unit: 'Ω', presets: RES_PRESETS, intro: 'Enter two or three resistor values to see the total in series and in parallel. Leave the third box empty if you only have two. The presets are example values.', source: 'Series R = R₁ + R₂ + …; parallel 1/R = 1/R₁ + 1/R₂ + … (B3.4.4).' });
  });
  W.register('capacitors-calc', 'Capacitors in series and parallel', function (body) {
    spCalc(body, { res: false, sym: 'C', sword: 'Capacitance', unit: 'µF', presets: CAP_PRESETS, intro: 'Enter two or three capacitor values to see the total in series and in parallel. These rules are the opposite of the resistor rules. The presets are example values.', source: 'Series 1/C = 1/C₁ + 1/C₂ + …; parallel C = C₁ + C₂ + … (B3.4.4).' });
  });

  // ------------------------------------------------------------------ B3.4.3: practice
  W.register('electronics-practice', 'Circuit calculation practice', function (body) {
    practice(body, {
      intro: 'Work each problem on paper first, then type the answer. The next problem is chosen at random. Show working reveals the method.',
      source: 'Formulas: V = IR, P = VI, series and parallel rules, run time = capacity ÷ current, f = 1 ÷ T, τ = RC.',
      problems: PROBLEMS
    });
  });

  var PROBLEMS = [
    { q: 'A red LED drops 2 V and needs 20 mA from a 9 V battery. What series resistor is needed?', unit: 'Ω', answer: 350, hint: 'The resistor takes the voltage the LED does not: 9 V − 2 V = 7 V. Then R = V ÷ I, with I in amps (0.02 A).', working: '<strong>Working.</strong> Voltage across the resistor = 9 − 2 = 7 V. R = V ÷ I = 7 ÷ 0.02 = 350 Ω. In practice the next preferred value up (390 Ω) would be used.' },
    { q: 'A 220 Ω resistor has 12 V across it. What power does it dissipate?', unit: 'W', answer: 0.6545, hint: 'Use P = V² ÷ R, or find I first (I = V ÷ R) and then P = V × I.', working: '<strong>Working.</strong> P = V² ÷ R = 12² ÷ 220 = 144 ÷ 220 = 0.65 W. A 0.25 W resistor would burn; at twice the dissipation the rating should be at least 1.3 W, so a 2 W part is needed.' },
    { q: 'A 330 Ω and a 470 Ω resistor are connected in series. What is the total resistance?', unit: 'Ω', answer: 800, hint: 'In series the resistances simply add.', working: '<strong>Working.</strong> R = 330 + 470 = 800 Ω.' },
    { q: 'A 220 Ω and a 330 Ω resistor are connected in parallel. What is the total resistance?', unit: 'Ω', answer: 132, inv: 550, invHint: 'That is the series total. In parallel the answer must be smaller than the smaller resistor.', working: '<strong>Working.</strong> 1/R = 1/220 + 1/330 = 0.004545 + 0.003030 = 0.007576, so R = 132 Ω. (Shortcut for two: R₁R₂ ÷ (R₁ + R₂) = 72,600 ÷ 550 = 132 Ω.)' },
    { q: 'A 100 µF and a 220 µF capacitor are connected in series. What is the total capacitance?', unit: 'µF', answer: 68.75, inv: 320, invHint: 'That is the parallel total. Capacitors in series combine by reciprocals, so the total is smaller than the smaller capacitor.', working: '<strong>Working.</strong> 1/C = 1/100 + 1/220 = 0.01 + 0.004545 = 0.014545, so C = 68.75 µF (about 68.8 µF).' },
    { q: 'A sensor draws an average of 40 mA from a 2000 mAh battery. How many hours will it run, roughly?', unit: 'hours', answer: 50, hint: 'Run time = capacity ÷ average current, with both in the same units (mAh and mA).', working: '<strong>Working.</strong> Run time = 2000 ÷ 40 = 50 hours.' },
    { q: 'A fan motor draws 0.5 A and its controller 80 mA from a 12 V supply. What power does the supply deliver?', unit: 'W', answer: 6.96, hint: 'Add the currents first (change 80 mA to 0.08 A), then P = V × I.', working: '<strong>Working.</strong> Total current = 0.5 + 0.08 = 0.58 A. P = V × I = 12 × 0.58 = 6.96 W.' },
    { q: 'Convert the 8-bit binary number 11010110 to decimal.', unit: '', answer: 214, hint: 'The place values from the left are 128, 64, 32, 16, 8, 4, 2, 1. Add the places that hold a 1.', working: '<strong>Working.</strong> 128 + 64 + 16 + 4 + 2 = 214.' },
    { q: 'How many different values can a 12-bit analogue-to-digital converter report?', unit: 'values', answer: 4096, hint: 'n bits give 2ⁿ values.', working: '<strong>Working.</strong> 2¹² = 4096 values, from 0 to 4095.' },
    { q: 'A 10-bit ADC measures 0 to 3.3 V. What voltage does one step represent?', unit: 'mV', answer: 3.223, hint: 'Step = reference voltage ÷ number of values, and 10 bits give 1024 values. Give the answer in millivolts.', working: '<strong>Working.</strong> Step = 3.3 ÷ 1024 = 0.003223 V = 3.22 mV.' },
    { q: 'On an oscilloscope set to 2 ms per division, one full cycle of a wave spans 3 divisions. What is the frequency?', unit: 'Hz', answer: 166.7, inv: 0.006, invHint: 'That is the period in seconds. Frequency is 1 divided by the period.', working: '<strong>Working.</strong> Period T = 3 × 2 ms = 6 ms = 0.006 s. f = 1 ÷ T = 1 ÷ 0.006 = 166.7 Hz.' },
    { q: 'A 47 kΩ resistor charges a 22 µF capacitor. What is the time constant τ = RC?', unit: 's', answer: 1.034, hint: 'Convert to ohms and farads first: 47 kΩ = 47,000 Ω and 22 µF = 0.000022 F.', working: '<strong>Working.</strong> τ = RC = 47,000 × 0.000022 = 1.034 s.' }
  ];

  // ------------------------------------------------------------------ B3.4.5: flow-diagram symbols
  var FLOW_SVG = {
    term: '<svg viewBox="0 0 120 56" class="w-svg" role="img" aria-label="rounded rectangle"><rect x="10" y="12" width="100" height="32" rx="16" class="w-fill"/></svg>',
    proc: '<svg viewBox="0 0 120 56" class="w-svg" role="img" aria-label="rectangle"><rect x="10" y="12" width="100" height="32" class="w-fill"/></svg>',
    io: '<svg viewBox="0 0 120 56" class="w-svg" role="img" aria-label="parallelogram"><polygon points="26,12 112,12 94,44 8,44" class="w-fill"/></svg>',
    dec: '<svg viewBox="0 0 120 56" class="w-svg" role="img" aria-label="diamond"><polygon points="60,4 112,28 60,52 8,28" class="w-fill"/></svg>',
    pre: '<svg viewBox="0 0 120 56" class="w-svg" role="img" aria-label="rectangle with double side lines"><rect x="10" y="12" width="100" height="32" class="w-fill"/><line x1="22" y1="12" x2="22" y2="44" class="w-line"/><line x1="98" y1="12" x2="98" y2="44" class="w-line"/></svg>',
    con: '<svg viewBox="0 0 120 56" class="w-svg" role="img" aria-label="small circle"><circle cx="60" cy="28" r="12" class="w-fill"/></svg>',
    flow: '<svg viewBox="0 0 120 56" class="w-svg" role="img" aria-label="arrow"><line x1="14" y1="28" x2="96" y2="28" class="w-line"/><polygon points="108,28 94,21 94,35" class="w-solid"/></svg>'
  };
  W.register('flowchart-symbols', 'Name the flow-diagram symbol', function (body) {
    W.drill(body, {
      intro: 'Name each standard flow-diagram symbol, then find the symbol that matches a name. Rounds alternate between the two.',
      mode: 'both',
      question: 'What is this symbol called?',
      reverseQuestion: 'Which symbol is the',
      items: [
        { name: 'Terminator', svg: FLOW_SVG.term, desc: 'A wide rectangle with fully rounded ends, like a pill.', hint: 'A rounded rectangle marks START, and END where a program ends.' },
        { name: 'Process', svg: FLOW_SVG.proc, desc: 'A plain wide rectangle with square corners.', hint: 'A rectangle holds one action, such as switch the pump on.' },
        { name: 'Input / output', svg: FLOW_SVG.io, desc: 'A four-sided shape with parallel top and bottom edges and slanted sides, leaning to the right.', hint: 'A parallelogram reads a sensor or writes to a display.' },
        { name: 'Decision', svg: FLOW_SVG.dec, desc: 'A diamond with a point at the top, bottom, left and right.', hint: 'A diamond asks a question, with one entry and two exits labelled Yes and No.' },
        { name: 'Predefined process', svg: FLOW_SVG.pre, desc: 'A wide rectangle with an extra vertical line just inside each of its left and right sides.', hint: 'A rectangle with double side lines calls a subroutine used more than once.' },
        { name: 'Connector', svg: FLOW_SVG.con, desc: 'A small circle in the middle of the space.', hint: 'A small circle joins lines that continue on another part of the page.' },
        { name: 'Flow line', svg: FLOW_SVG.flow, desc: 'A short horizontal stroke with a solid triangular arrowhead at its right end.', hint: 'An arrow shows the order of the steps.' }
      ],
      source: 'Symbols as listed in the table in B3.4.5 (standardised in ISO 5807).'
    });
  });

  // ------------------------------------------------------------------ B3.4.5: flow-diagram sequencer
  var BRIEFS = [
    { key: 'night', label: 'Night light', text: 'A night light switches an LED on when the room is dark and off when it is light. Give every card its symbol and its place in the flow diagram.', cards: [
      { t: 'START', short: 'START', sym: 'term', pos: '1', why: 'Every diagram starts once, with a terminator.' },
      { t: 'Read the light sensor', short: 'Read light sensor', sym: 'io', pos: '2', why: 'Reading a sensor is an input, so it takes a parallelogram.' },
      { t: 'Is the light level below the threshold?', short: 'Dark enough?', sym: 'dec', pos: '3', why: 'A comparison with a Yes and a No exit is a decision, a diamond.' },
      { t: 'Switch the LED on', short: 'LED on', sym: 'proc', alt: 'io', pos: 'yes', why: 'It is an action, a process rectangle, and it follows the Yes exit (it is dark).'+' Some books draw an output action in a parallelogram instead; either shape is accepted.' },
      { t: 'Switch the LED off', short: 'LED off', sym: 'proc', alt: 'io', pos: 'no', why: 'It is an action, a process rectangle, and it follows the No exit (it is light).'+' Some books draw an output action in a parallelogram instead; either shape is accepted.' },
      { t: 'END', short: 'END', sym: 'term', pos: 'none', why: 'A controller loops back to read the sensor again for as long as it has power, so this diagram has no END. (An END would also be a terminator.)' }
    ] },
    { key: 'plant', label: 'Plant watering', text: 'A plant pot waters itself when the soil is dry and otherwise tells the user all is well. Give every card its symbol and its place in the flow diagram.', cards: [
      { t: 'START', short: 'START', sym: 'term', pos: '1', why: 'Every diagram starts once, with a terminator.' },
      { t: 'Read the moisture sensor', short: 'Read moisture', sym: 'io', pos: '2', why: 'Reading a sensor is an input, so it takes a parallelogram.' },
      { t: 'Is the moisture below 30%?', short: 'Moisture < 30%?', sym: 'dec', pos: '3', why: 'A comparison with two exits is a decision, a diamond.' },
      { t: 'Run the pump for five seconds', short: 'Pump on 5 s', sym: 'proc', alt: 'io', pos: 'yes', why: 'It is an action (a process) and follows the Yes exit: the soil is dry.'+' Some books draw an output action in a parallelogram instead; either shape is accepted.' },
      { t: 'Show OK on the display', short: 'Show OK', sym: 'io', alt: 'proc', pos: 'no', why: 'Writing to a display is an output, so it takes a parallelogram, and it follows the No exit: the soil is wet enough. A process rectangle is accepted too, as for any output action.' },
      { t: 'END', short: 'END', sym: 'term', pos: 'none', why: 'The controller keeps looping, so the diagram has no END.' }
    ] }
  ];
  var SYM_NAMES = { term: 'Terminator', proc: 'Process', io: 'Input / output', dec: 'Decision' };
  var POS_NAMES = { '1': 'First', '2': 'Second', '3': 'Third', yes: 'Yes exit of the decision', no: 'No exit of the decision', none: 'Not needed' };
  function flowPicture(brief) {
    var byPos = {};
    brief.cards.forEach(function (c) { byPos[c.pos] = c; });
    var svg = W.svg('svg', { viewBox: '0 0 380 300', class: 'w-svg', role: 'img', 'aria-label': 'The finished flow diagram: ' + brief.cards.filter(function (c) { return c.pos !== 'none'; }).map(function (c) { return c.short; }).join(', ') + ', looping back to the first reading' });
    var cx = 135;
    function shape(kind, x, y, w, h, label) {
      if (kind === 'term') svg.appendChild(W.svg('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, rx: h / 2, class: 'w-fill' }));
      else if (kind === 'proc') svg.appendChild(W.svg('rect', { x: x - w / 2, y: y - h / 2, width: w, height: h, class: 'w-fill' }));
      else if (kind === 'io') svg.appendChild(W.svg('polygon', { points: (x - w / 2 + 12) + ',' + (y - h / 2) + ' ' + (x + w / 2 + 12) + ',' + (y - h / 2) + ' ' + (x + w / 2 - 12) + ',' + (y + h / 2) + ' ' + (x - w / 2 - 12) + ',' + (y + h / 2), class: 'w-fill' }));
      else svg.appendChild(W.svg('polygon', { points: x + ',' + (y - h / 2) + ' ' + (x + w / 2) + ',' + y + ' ' + x + ',' + (y + h / 2) + ' ' + (x - w / 2) + ',' + y, class: 'w-fill' }));
      W.text(svg, x, y + 4, label, 'w-text-small', 'middle');
      svg.lastChild.setAttribute('style', 'fill: var(--ink)');
    }
    function down(x, y1, y2) { W.arrow(svg, x, y1, x, y2, 'w-arrow', 8); }
    shape('term', cx, 24, 110, 30, byPos['1'].short);
    down(cx, 39, 62);
    shape('io', cx, 78, 120, 32, byPos['2'].short);
    down(cx, 94, 114);
    shape('dec', cx, 152, 150, 72, byPos['3'].short);
    W.arrow(svg, cx + 75, 152, 232, 152, 'w-arrow', 8);
    W.text(svg, cx + 78, 144, 'Yes', 'w-text-small');
    shape(byPos.yes.sym, 292, 152, 110, 32, byPos.yes.short);
    W.arrow(svg, cx, 188, cx, 220, 'w-arrow', 8);
    W.text(svg, cx + 8, 206, 'No', 'w-text-small');
    shape(byPos.no.sym, cx, 236, 110, 32, byPos.no.short);
    // loop back
    svg.appendChild(W.svg('polyline', { points: '292,168 292,276 24,276 24,78 ' + (cx - 72), class: 'w-line' }));
    svg.appendChild(W.svg('line', { x1: cx, y1: 252, x2: cx, y2: 276, class: 'w-line' }));
    svg.appendChild(W.svg('polygon', { points: (cx - 68) + ',78 ' + (cx - 78) + ',73 ' + (cx - 78) + ',83', class: 'w-solid' }));
    W.text(svg, 200, 292, 'loops back: no END', 'w-text-small');
    return svg;
  }
  W.register('flowchart-sequencer', 'Flow-diagram sequencer', function (body) {
    var which = 0, board = el('div'), picture = el('div'), status = W.status('w-feedback'), selects = [];
    var brief = el('p', { class: 'w-scenario-prompt' });
    var chips = el('div', { class: 'w-presets' }, [el('span', { class: 'w-presets-label', text: 'Brief: ' })]);
    var check = el('button', { type: 'button', class: 'btn-primary', text: 'Check my diagram' });
    var reset = el('button', { type: 'button', class: 'btn-quiet', text: 'Start again' });
    BRIEFS.forEach(function (b, k) { chips.appendChild(W.chip(b.label, function () { which = k; load(); })); });
    append(body, [W.intro('Each card is one step of a controller’s program. For each, choose the standard symbol and where it sits in the diagram. An output action may be drawn as a rectangle or a parallelogram. One card should not be in the diagram at all. The finished diagram is drawn when everything is right.'), chips, brief, board, el('div', { class: 'w-actions' }, [check, reset]), status, picture]);
    function select(options, label) {
      var s = el('select', { class: 'fc-select', 'aria-label': label });
      s.appendChild(el('option', { value: '', text: 'Choose…' }));
      options.forEach(function (o) { s.appendChild(el('option', { value: o[0], text: o[1] })); });
      return s;
    }
    function load() {
      var b = BRIEFS[which];
      brief.textContent = b.text;
      W.clear(board); W.clear(picture); status.textContent = ''; status.className = 'w-feedback'; selects = [];
      W.shuffle(b.cards).forEach(function (c) {
        var sy = select(Object.keys(SYM_NAMES).map(function (k) { return [k, SYM_NAMES[k]]; }), 'Symbol for ' + c.t);
        var po = select(Object.keys(POS_NAMES).map(function (k) { return [k, POS_NAMES[k]]; }), 'Position of ' + c.t);
        var why = el('p', { class: 'ds-why', hidden: true });
        var row = el('div', { class: 'w-scenario' }, [el('p', { class: 'w-scenario-prompt', html: '<strong>' + c.t + '</strong>' }), el('div', { class: 'w-actions' }, [sy, po]), why]);
        board.appendChild(row);
        selects.push({ c: c, sy: sy, po: po, why: why, row: row });
      });
    }
    check.addEventListener('click', function () {
      var right = 0, empty = 0;
      selects.forEach(function (s) {
        if (!s.sy.value || !s.po.value) { empty++; s.why.hidden = true; return; }
        var symOk = s.sy.value === s.c.sym || s.sy.value === s.c.alt, ok = symOk && s.po.value === s.c.pos;
        if (ok) right++;
        s.why.hidden = false;
        s.why.innerHTML = (ok ? '<strong>Right.</strong> ' : '<strong>Not yet.</strong> ' + (!symOk ? 'Check the symbol. ' : '') + (s.po.value !== s.c.pos ? 'Check the position. ' : '')) + (ok ? s.c.why : '');
      });
      if (empty) { status.className = 'w-feedback is-wrong'; status.textContent = 'Choose a symbol and a position for every card first.'; return; }
      if (right === selects.length) {
        status.className = 'w-feedback is-right'; status.textContent = 'All six cards are right. Here is the finished diagram.';
        W.clear(picture); picture.appendChild(flowPicture(BRIEFS[which]));
      } else {
        status.className = 'w-feedback is-wrong'; status.textContent = right + ' of ' + selects.length + ' right. Fix the ones marked Not yet and check again.';
        W.clear(picture);
      }
    });
    reset.addEventListener('click', load);
    load();
  });

  // ------------------------------------------------------------------ B3.4.6: circuit symbols
  var SYM_DATA = [{"name": "Resistor", "desc": "A plain empty rectangle in the middle of a straight horizontal wire.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Resistor symbol\"><path d=\"M-30 0 L-14 0 M14 0 L30 0\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"-14\" y=\"-6\" width=\"28\" height=\"12\" class=\"w-line\" stroke-width=\"2\"/></svg>", "hint": "A rectangle. It limits current; the value is marked beside it."}, {"name": "Variable resistor", "desc": "A rectangle on a horizontal wire with a diagonal arrow crossing it from lower left to upper right.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Variable resistor symbol\"><path d=\"M-30 0 L-14 0 M14 0 L30 0\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"-14\" y=\"-6\" width=\"28\" height=\"12\" class=\"w-line\" stroke-width=\"2\"/><path d=\"M-13 14 L13 -14\" class=\"w-line\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"13,-14 10.5,-6.7 5.9,-11\" class=\"w-solid\"/></svg>", "hint": "A resistor with an arrow through it: the value can be adjusted."}, {"name": "Thermistor", "desc": "A rectangle on a wire crossed by a rising diagonal line that starts from a short foot at lower left.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Thermistor symbol\"><path d=\"M-30 0 L-14 0 M14 0 L30 0\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"-14\" y=\"-6\" width=\"28\" height=\"12\" class=\"w-line\" stroke-width=\"2\"/><path d=\"M-16 12 L-10 12 L10 -12\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", "hint": "A resistor crossed by a line with a foot: its resistance changes with temperature."}, {"name": "Photoresistor (LDR)", "desc": "A rectangle on a wire with two small arrows above its left side pointing diagonally down towards it.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Photoresistor (LDR) symbol\"><path d=\"M-30 0 L-14 0 M14 0 L30 0\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"-14\" y=\"-6\" width=\"28\" height=\"12\" class=\"w-line\" stroke-width=\"2\"/><path d=\"M-16 -26 L-6 -10\" class=\"w-line\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"-6,-10 -11.5,-13.7 -6.9,-16.5\" class=\"w-solid\"/><path d=\"M-4 -28 L6 -12\" class=\"w-line\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"6,-12 0.5,-15.7 5.1,-18.5\" class=\"w-solid\"/></svg>", "hint": "A resistor with two arrows pointing in: light falling on it changes its resistance."}, {"name": "Capacitor", "desc": "Two short parallel vertical lines with a narrow gap between them, a wire running to each.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Capacitor symbol\"><path d=\"M-30 0 L-4 0 M4 0 L30 0 M-4 -13 L-4 13 M4 -13 L4 13\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", "hint": "Two parallel plates with a gap: it stores charge."}, {"name": "Diode", "desc": "A triangle pointing right with a vertical bar at its tip, on a horizontal wire.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Diode symbol\"><path d=\"M-30 0 L-9 0 M9 0 L30 0 M9 -10 L9 10\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"-9,-10 -9,10 9,0\" class=\"w-line\" stroke-width=\"2\" stroke-linejoin=\"round\"/></svg>", "hint": "A triangle pointing at a bar: current flows the way the triangle points."}, {"name": "LED", "desc": "A triangle pointing right with a bar at its tip, and two small arrows above pointing up and right.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"LED symbol\"><path d=\"M-30 0 L-9 0 M9 0 L30 0 M9 -10 L9 10\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"-9,-10 -9,10 9,0\" class=\"w-line\" stroke-width=\"2\" stroke-linejoin=\"round\"/><path d=\"M-4 -14 L6 -24\" class=\"w-line\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"6,-24 3.7,-17.8 -0.2,-21.7\" class=\"w-solid\"/><path d=\"M4 -10 L14 -20\" class=\"w-line\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"14,-20 11.7,-13.8 7.8,-17.7\" class=\"w-solid\"/></svg>", "hint": "A diode with two arrows pointing away: it gives out light."}, {"name": "Switch", "desc": "A wire with a gap between two dots, and an angled blade from the left dot not reaching the right.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Switch symbol\"><path d=\"M-30 0 L-12 0 M12 0 L30 0 M-12 0 L9 -14\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"-12\" cy=\"0\" r=\"2.6\" class=\"w-solid\"/><circle cx=\"12\" cy=\"0\" r=\"2.6\" class=\"w-solid\"/></svg>", "hint": "A lever that opens or closes a gap in the circuit."}, {"name": "Push switch", "desc": "Two dots with a gap in a wire, and above them a flat bar with a stem and cap.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Push switch symbol\"><path d=\"M-30 0 L-12 0 M12 0 L30 0 M-17 -9 L17 -9 M0 -9 L0 -23 M-6 -23 L6 -23\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"-12\" cy=\"0\" r=\"2.6\" class=\"w-solid\"/><circle cx=\"12\" cy=\"0\" r=\"2.6\" class=\"w-solid\"/></svg>", "hint": "Pressing the button closes the contacts; releasing opens them."}, {"name": "Battery", "desc": "Four vertical lines in a row, alternating long and short, the long one first, on a horizontal wire.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Battery symbol\"><path d=\"M-30 0 L-10 0 M10 0 L30 0 M-10 -13 L-10 13 M-4 -7 L-4 7 M4 -13 L4 13 M10 -7 L10 7\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/></svg>", "hint": "Several long and short plates: the long plate is positive."}, {"name": "Fuse", "desc": "A long thin rectangle with the horizontal wire running straight through its whole length.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Fuse symbol\"><path d=\"M-30 0 L30 0\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"-14\" y=\"-5\" width=\"28\" height=\"10\" class=\"w-line\" stroke-width=\"2\"/></svg>", "hint": "A rectangle with a line through it: it breaks the circuit on overload."}, {"name": "Lamp", "desc": "A circle on a horizontal wire with a diagonal cross inside it.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Lamp symbol\"><path d=\"M-30 0 L-11 0 M11 0 L30 0 M-8 -8 L8 8 M-8 8 L8 -8\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"0\" cy=\"0\" r=\"11\" class=\"w-line\" stroke-width=\"2\"/></svg>", "hint": "A circle with a cross: an output that gives light."}, {"name": "Motor", "desc": "A circle on a horizontal wire with the capital letter M in the middle.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Motor symbol\"><path d=\"M-30 0 L-13 0 M13 0 L30 0\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"0\" cy=\"0\" r=\"13\" class=\"w-line\" stroke-width=\"2\"/><text x=\"0\" y=\"5\" text-anchor=\"middle\" class=\"w-text\">M</text></svg>", "hint": "A circle containing M: an output that turns."}, {"name": "NPN transistor", "desc": "A circle with a bar at left, two angled lines to the right, the lower with an arrowhead pointing away.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"NPN transistor symbol\"><circle cx=\"2\" cy=\"0\" r=\"20\" class=\"w-line\" stroke-width=\"1.5\"/><path d=\"M-30 0 L-8 0 M-8 -11 L-8 11 M-8 -4 L8 -15 L8 -30 M-8 4 L8 15 L8 30\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"8,15 -0.6,13.4 3.4,7.5\" class=\"w-solid\"/></svg>", "hint": "Base, collector and emitter, with the emitter arrow pointing out: a small base current switches a larger one."}, {"name": "Operational amplifier", "desc": "A triangle pointing right, two wires into its flat side marked minus and plus, one wire out of the point.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Operational amplifier symbol\"><path d=\"M-30 -10 L-18 -10 M-30 10 L-18 10 M22 0 L34 0\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><polygon points=\"-18,-22 -18,22 22,0\" class=\"w-line\" stroke-width=\"2\" stroke-linejoin=\"round\"/><text x=\"-14\" y=\"-6\" class=\"w-text-small\">−</text><text x=\"-14\" y=\"15\" class=\"w-text-small\">+</text></svg>", "hint": "A triangle with two inputs marked minus and plus and one output."}, {"name": "Relay (coil and contacts)", "desc": "A rectangle with a wire at each end, a dashed line down to a separate gap with two dots.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Relay (coil and contacts) symbol\"><path d=\"M-30 -24 L-20 -24 M20 -24 L30 -24\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"-20\" y=\"-32\" width=\"40\" height=\"16\" class=\"w-line\" stroke-width=\"2\"/><path d=\"M0 -16 L0 10\" class=\"w-line\" stroke-width=\"1.5\" stroke-dasharray=\"3 3\"/><path d=\"M-30 24 L-12 24 M12 24 L30 24 M-12 24 L8 12\" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><circle cx=\"-12\" cy=\"24\" r=\"2.6\" class=\"w-solid\"/><circle cx=\"12\" cy=\"24\" r=\"2.6\" class=\"w-solid\"/></svg>", "hint": "A coil rectangle with a dashed link to a switch: a small current in the coil closes a separate circuit."}, {"name": "Integrated circuit (IC)", "desc": "A tall rectangle with a semicircular notch in its top edge, three wires on each side, and two letters inside.", "svg": "<svg viewBox=\"-36 -36 72 72\" class=\"w-svg\" role=\"img\" aria-label=\"Integrated circuit (IC) symbol\"><path d=\"M-30 -14 L-18 -14 M18 -14 L30 -14 M-30 0 L-18 0 M18 0 L30 0 M-30 14 L-18 14 M18 14 L30 14 \" class=\"w-line\" stroke-width=\"2\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><rect x=\"-18\" y=\"-24\" width=\"36\" height=\"48\" class=\"w-line\" stroke-width=\"2\"/><path d=\"M-6 -24 A6 6 0 0 0 6 -24\" class=\"w-line\" stroke-width=\"1.5\" stroke-linecap=\"round\" stroke-linejoin=\"round\"/><text x=\"0\" y=\"5\" text-anchor=\"middle\" class=\"w-text-small\">IC</text></svg>", "hint": "A rectangle with numbered pins, usually with a notch marking pin 1."}];
  W.register('circuit-symbol-drill', 'Name the circuit symbol', function (body) {
    W.drill(body, {
      intro: 'Name each circuit symbol, then find the symbol that matches a name. Rounds alternate between the two.',
      mode: 'both',
      question: 'What is this symbol?',
      reverseQuestion: 'Which symbol is the',
      items: SYM_DATA,
      source: 'Symbols drawn in the IEC / BS 3939 style, covering the components the guide lists for B3.4.6.'
    });
  });

  // ------------------------------------------------------------------ B3.4.6: parts list for a circuit
  var PARTS = [
    { k: 'thermistor', t: 'Thermistor (NTC)' }, { k: 'ldr', t: 'Photoresistor (LDR)' }, { k: 'vr', t: 'Variable resistor' },
    { k: 'ref', t: 'Two fixed resistors (reference divider)' }, { k: 'opamp', t: 'Op-amp as comparator' }, { k: 'npn', t: 'NPN transistor' },
    { k: 'base', t: 'Base resistor' }, { k: 'relay', t: 'Relay' }, { k: 'flyback', t: 'Flyback diode' }, { k: 'led', t: 'LED with series resistor' },
    { k: 'fuse', t: 'Fuse' }, { k: 'decouple', t: 'Decoupling capacitor' }, { k: 'pulldown', t: 'Pull-down resistor' }, { k: 'motor', t: 'DC motor' },
    { k: 'mic', t: 'Microphone' }, { k: 'hbridge', t: 'H-bridge' }, { k: 'pushsw', t: 'Push switch (test)' }
  ];
  var BUILD_BRIEFS = [
    { key: 'night', label: 'Night light', text: 'A night light must switch an LED lamp on when the room goes dark. It runs from a 9 V battery. Choose the parts the circuit diagram needs.', v: {
      ldr: ['need', 'The sensor: its resistance changes with light.'],
      vr: ['need', 'Sets the switching point in the divider.'],
      ref: ['need', 'The second divider gives the op-amp a fixed reference to compare with.'],
      opamp: ['need', 'Compares the sensing voltage with the reference.'],
      npn: ['need', 'Carries the lamp current so the op-amp does not have to.'],
      base: ['need', 'Limits the current into the transistor’s base.'],
      led: ['need', 'The output, and its series resistor stops it burning out.'],
      fuse: ['ok', 'Not essential in a 9 V toy, but sensible protection, so it is accepted.'],
      decouple: ['ok', 'Good practice across the op-amp’s supply, so it is accepted.'],
      thermistor: ['no', 'A thermistor senses temperature, not light.'],
      relay: ['no', 'There is no mains load to switch, so a relay is not needed.'],
      flyback: ['no', 'An LED is not a coil, so there is no switch-off spike to absorb.'],
      pulldown: ['no', 'There is no switch input to float.'],
      motor: ['no', 'Nothing in this brief turns.'],
      mic: ['no', 'Sound is not the input.'],
      hbridge: ['no', 'Nothing needs to reverse.'],
      pushsw: ['ok', 'Not needed for the light to work; a test switch is accepted.']
    } },
    { key: 'frost', label: 'Frost alarm', text: 'A greenhouse frost alarm must switch a mains heater on when the temperature falls too low, with an indicator light and a button to test it. It runs from a 12 V supply. Choose the parts the circuit diagram needs.', v: {
      thermistor: ['need', 'The sensor: its resistance changes with temperature.'],
      vr: ['need', 'Sets the temperature at which the alarm trips.'],
      ref: ['need', 'The second divider gives the comparator a fixed reference.'],
      opamp: ['need', 'Compares the sensing voltage with the reference.'],
      npn: ['need', 'The op-amp cannot drive a relay coil, so a transistor does.'],
      base: ['need', 'Limits the current into the transistor’s base.'],
      relay: ['need', 'Its contacts switch the mains heater while keeping mains away from the 12 V circuit.'],
      flyback: ['need', 'Absorbs the spike when the coil switches off, which would otherwise destroy the transistor.'],
      led: ['need', 'The indicator, with its series resistor.'],
      fuse: ['need', 'Breaks the supply line on a fault before anything burns.'],
      decouple: ['need', 'Keeps the supply steady at the op-amp when the relay switches.'],
      ldr: ['no', 'Light is not what this alarm senses.'],
      pulldown: ['no', 'There is no switch input that could float.'],
      motor: ['no', 'The heater is switched by a relay; nothing here turns.'],
      mic: ['no', 'Sound is not the input.'],
      hbridge: ['no', 'Nothing needs to reverse.'],
      pushsw: ['need', 'SW1 across the variable resistor pulls the sensing voltage to zero, which trips the alarm as a test.']
    } }
  ];
  W.register('circuit-builder', 'Choose the parts for a circuit', function (body) {
    var which = 0, picked = {}, grid = el('div', { class: 'w-presets' }), status = W.status('w-feedback'), brief = el('p', { class: 'w-scenario-prompt' }), notes = el('div');
    var chips = el('div', { class: 'w-presets' }, [el('span', { class: 'w-presets-label', text: 'Brief: ' })]);
    var check = el('button', { type: 'button', class: 'btn-primary', text: 'Check my parts list' });
    var reset = el('button', { type: 'button', class: 'btn-quiet', text: 'Clear' });
    BUILD_BRIEFS.forEach(function (b, k) { chips.appendChild(W.chip(b.label, function () { which = k; picked = {}; render(); status.textContent = ''; status.className = 'w-feedback'; W.clear(notes); })); });
    append(body, [W.intro('Tap the parts the circuit diagram for the brief must contain, then check. The tool checks that the list is complete and has nothing that does not belong; it does not simulate the circuit.'), chips, brief, grid, el('div', { class: 'w-actions' }, [check, reset]), status, notes]);
    function render() {
      brief.textContent = BUILD_BRIEFS[which].text;
      W.clear(grid);
      PARTS.forEach(function (p) {
        var b = W.chip(p.t, function () { picked[p.k] = !picked[p.k]; render(); });
        b.setAttribute('aria-pressed', picked[p.k] ? 'true' : 'false');
        if (picked[p.k]) b.setAttribute('style', 'background: var(--accent-soft); border-color: var(--accent); font-weight: 600;');
        grid.appendChild(b);
      });
    }
    check.addEventListener('click', function () {
      var v = BUILD_BRIEFS[which].v, missing = [], wrong = [], good = 0, need = 0;
      PARTS.forEach(function (p) {
        var rule = v[p.k];
        if (rule[0] === 'need') { need++; if (picked[p.k]) good++; else missing.push(p.t + ': ' + rule[1]); }
        else if (rule[0] === 'no' && picked[p.k]) wrong.push(p.t + ': ' + rule[1]);
      });
      W.clear(notes);
      if (!missing.length && !wrong.length) {
        status.className = 'w-feedback is-right'; status.textContent = 'Complete: every needed part is there and nothing extra.';
      } else {
        status.className = 'w-feedback is-wrong'; status.textContent = good + ' of ' + need + ' needed parts chosen' + (wrong.length ? ', and ' + wrong.length + ' that do not belong.' : '.');
        if (missing.length) notes.appendChild(el('p', { class: 'ds-why', html: '<strong>Still missing:</strong><br>' + missing.join('<br>') }));
        if (wrong.length) notes.appendChild(el('p', { class: 'ds-why', html: '<strong>Not needed:</strong><br>' + wrong.join('<br>') }));
      }
    });
    reset.addEventListener('click', function () { picked = {}; render(); W.clear(notes); status.textContent = ''; status.className = 'w-feedback'; });
    render();
  });

  // ------------------------------------------------------------------ B3.4.7: choose the sensor
  W.register('sensor-match', 'Choose the sensor', function (body) {
    W.matcher(body, {
      intro: 'Pick the sensor that fits each product best, using range, response, environment and simplicity. Each answer comes with a reason.',
      shuffle: true,
      shuffleOptions: true,
      scenarios: [
        { prompt: 'A pendant for older people must call for help automatically if its wearer falls.', options: [
          opt('Accelerometer', true, 'A fall is a sudden acceleration followed by stillness, and an accelerometer measures exactly that.'),
          opt('Hygrometer', false, 'Humidity says nothing about movement.'),
          opt('Barometric pressure sensor', false, 'Pressure could show a change of floor, but not reliably a fall within a room.'),
          opt('Moisture sensor', false, 'It measures water content, not movement.')] },
        { prompt: 'A garden sprinkler controller must decide whether the lawn needs water.', options: [
          opt('Moisture sensor', true, 'Probes in the soil measure its water content directly.'),
          opt('Ultrasonic sensor', false, 'It measures distance to a surface, not how wet the soil is.'),
          opt('Microphone', false, 'Sound does not show how wet the lawn is.'),
          opt('Accelerometer', false, 'The lawn is not moving.')] },
        { prompt: 'A wall-mounted tap must start the water when a hand is held 5 cm in front of a small window.', options: [
          opt('Infrared (IR) sensor', true, 'A short range, fast response and a small window suit an IR emitter and detector.'),
          opt('Ultrasonic sensor', false, 'It works, but its transducers are larger and its minimum range is about 2 cm; infrared is the simpler fit.'),
          opt('Barometric pressure sensor', false, 'A hand does not change the air pressure measurably.'),
          opt('Photoresistor (LDR)', false, 'Room light changes would trigger it, and it does not give a reliable distance.')] },
        { prompt: 'A tank-level monitor must measure the distance from the lid to the water surface, up to 3 m, in a dark shed.', options: [
          opt('Ultrasonic sensor', true, 'It times an echo, works in the dark and covers the range.'),
          opt('Photoresistor (LDR)', false, 'It measures light level, which is zero in a dark shed.'),
          opt('Hygrometer', false, 'Humidity is not water level.'),
          opt('Microphone', false, 'It listens for sound but does not measure distance by itself.')] },
        { prompt: 'A smart speaker must wake up when it hears its name.', options: [
          opt('Microphone', true, 'It converts sound pressure into a signal the processor can analyse.'),
          opt('Infrared sensor', false, 'It detects heat or infrared light, not speech.'),
          opt('Accelerometer', false, 'Vibration of the case is not the same as speech.'),
          opt('Barometric pressure sensor', false, 'It is far too slow to follow sound pressure.')] },
        { prompt: 'A drone must hold its height above the ground without touching the ground.', options: [
          opt('Barometric pressure sensor', true, 'Air pressure falls with height, so the sensor gives altitude change.'),
          opt('Hygrometer', false, 'Humidity does not give height.'),
          opt('Moisture sensor', false, 'It must touch soil or a surface to work.'),
          opt('Photoresistor (LDR)', false, 'Light level does not give height.')] }
      ],
      source: 'The eight sensors of B3.4.7 and the selection criteria in the table and paragraph that follow it.'
    });
  });

  // ------------------------------------------------------------------ B3.4.9: binary and decimal
  function toBin(n, width) { var s = n.toString(2); while (s.length < width) s = '0' + s; return s; }
  W.register('binary-tool', 'Binary counter', function (body) {
    var bits = [0, 0, 0, 0, 0, 0, 0, 0], places = [128, 64, 32, 16, 8, 4, 2, 1];
    var seg = el('div', { class: 'seg', role: 'group', 'aria-label': 'Eight bits', style: 'display: flex; flex-wrap: nowrap; width: 100%' });
    var btns = [];
    var out = W.status('w-readout');
    var typed = W.number({ label: 'Or type a decimal number (0 to 255)', min: 0, max: 255, step: 1, value: '' }, function (v) {
      if (!isFinite(v)) return;
      v = Math.max(0, Math.min(255, Math.floor(v)));
      for (var i = 0; i < 8; i++) bits[i] = (v & places[i]) ? 1 : 0;
      refresh(false);
    });
    var presets = el('div', { class: 'w-presets' }, [el('span', { class: 'w-presets-label', text: 'Try: ' })]);
    [['0', 0], ['10', 10], ['37', 37], ['128 (half-scale PWM)', 128], ['214', 214], ['255 (the largest)', 255]].forEach(function (p) {
      presets.appendChild(W.chip(p[0], function () { for (var i = 0; i < 8; i++) bits[i] = (p[1] & places[i]) ? 1 : 0; refresh(true); }));
    });
    var labels = el('div', { class: 'seg', 'aria-hidden': 'true', style: 'display: flex; flex-wrap: nowrap; width: 100%; border-bottom: 0; border-radius: 8px 8px 0 0' });
    places.forEach(function (pl) { labels.appendChild(el('span', { class: 'seg-btn', style: 'cursor: default; font-size: 0.72rem; padding: 0.2rem 0; flex: 1 1 0; min-width: 0; text-align: center', text: String(pl) })); });
    places.forEach(function (pl, i) {
      var b = el('button', { type: 'button', class: 'seg-btn', style: 'flex: 1 1 0; min-width: 0; padding: 0.5rem 0; text-align: center; font-variant-numeric: tabular-nums', 'aria-label': 'Bit worth ' + pl });
      b.addEventListener('click', function () { bits[i] = bits[i] ? 0 : 1; refresh(true); });
      btns.push(b); seg.appendChild(b);
    });
    append(body, [W.intro('Each button is one bit; its place value is shown above it. Tap a bit to flip it and watch the decimal value change, or type a decimal number to see its bits. Eight bits make one byte.'), labels, seg, typed, presets, out, W.source('Place values double from right to left (B3.4.9). One byte holds 2⁸ = 256 values, 0 to 255.')]);
    function refresh(clearTyped) {
      var total = 0, parts = [];
      bits.forEach(function (b, i) { btns[i].textContent = b; btns[i].classList.toggle('is-on', !!b); btns[i].setAttribute('aria-pressed', b ? 'true' : 'false'); if (b) { total += places[i]; parts.push(places[i]); } });
      if (clearTyped) typed.setValue('');
      W.clear(out);
      out.appendChild(el('p', { class: 'w-formula', html: 'Binary ' + toBin(total, 8).replace(/(\d{4})(\d{4})/, '$1 $2') + ' = ' + (parts.length ? parts.join(' + ') : '0') + ' = <strong>' + total + '</strong>' }));
      out.appendChild(el('p', { class: 'w-result', html: 'Decimal value: <strong>' + total + '</strong> of a possible 255 (' + Math.round(total / 255 * 100) + '% of full scale).' }));
    }
    refresh(false);
  });

  // ------------------------------------------------------------------ B3.4.8: ADC resolution
  function adcCalc(v) {
    var n = Math.round(v.bits), levels = Math.pow(2, n), step = v.vref / levels;
    var code = Math.min(levels - 1, Math.floor(v.vin / step));
    return { n: n, levels: levels, step: step, code: code };
  }
  W.register('adc-calc', 'ADC resolution', function (body) {
    W.calculator(body, {
      intro: 'An analogue-to-digital converter turns a voltage between 0 V and its reference into a whole number. Set the number of bits, the reference voltage and the input voltage. The presets are example set-ups.',
      inputs: [
        { key: 'bits', label: 'Bits', unit: 'bits', type: 'slider', min: 4, max: 16, step: 1, value: 10 },
        { key: 'vref', label: 'Reference voltage', unit: 'V', type: 'number', value: 5, min: 0 },
        { key: 'vin', label: 'Input voltage', unit: 'V', type: 'number', value: 2.5, min: 0 }
      ],
      presets: [
        { label: '10-bit, 5 V, input 2.5 V', values: { bits: 10, vref: 5, vin: 2.5 } },
        { label: '8-bit, 3.3 V, input 1 V', values: { bits: 8, vref: 3.3, vin: 1 } },
        { label: '12-bit, 3.3 V, input 1.65 V', values: { bits: 12, vref: 3.3, vin: 1.65 } }
      ],
      compute: function (v) {
        if (!(has(v.vref) && v.vin >= 0 && isFinite(v.vin))) return [{ label: 'Enter a positive reference and a voltage of 0 or more.', value: '' }];
        var r = adcCalc(v), over = v.vin > v.vref;
        return [
          { label: 'Number of values =', value: W.fmt(r.levels) },
          { label: 'One step =', value: n3(r.step * 1000), unit: 'mV' },
          { label: 'Reading =', value: W.fmt(r.code), note: over ? 'The input is above the reference, so the converter reads full scale.' : '(binary ' + toBin(r.code, r.n) + ')', cls: over ? 'is-wrong' : '' }
        ];
      },
      formula: function (v) {
        if (!(has(v.vref) && v.vin >= 0 && isFinite(v.vin))) return '';
        var r = adcCalc(v);
        return 'values = 2<sup>' + r.n + '</sup> = ' + W.fmt(r.levels) + '; step = ' + n4(v.vref) + ' V ÷ ' + W.fmt(r.levels) + ' = ' + n3(r.step * 1000) + ' mV<br>reading = ' + n4(v.vin) + ' V ÷ ' + n3(r.step * 1000) + ' mV, rounded down = ' + W.fmt(r.code);
      },
      source: 'n bits give 2ⁿ values and a step of reference voltage ÷ 2ⁿ (B3.4.8). Real converters differ slightly in how they round.'
    });
  });

  // ------------------------------------------------------------------ B3.4.9: truth tables from Boolean expressions
  function tokenizeBool(src) {
    var s = src.toUpperCase().replace(/^\s*[A-Z]\s*=/, ''), toks = [], i = 0, m;
    while (i < s.length) {
      var ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (s.substr(i, 3) === 'NOT') { toks.push('NOT'); i += 3; continue; }
      if (s.substr(i, 3) === 'AND') { toks.push('AND'); i += 3; continue; }
      if (s.substr(i, 2) === 'OR') { toks.push('OR'); i += 2; continue; }
      if (ch === '·' || ch === '*' || ch === '&' || ch === '.' || ch === '∧') { toks.push('AND'); i++; continue; }
      if (ch === '+' || ch === '|' || ch === '∨') { toks.push('OR'); i++; continue; }
      if (ch === '!' || ch === '~' || ch === '¬') { toks.push('NOT'); i++; continue; }
      if (ch === '(' || ch === ')') { toks.push(ch); i++; continue; }
      if (/[A-Z]/.test(ch)) { toks.push(ch); i++; continue; }
      throw new Error('I do not understand “' + ch + '”.');
    }
    return toks;
  }
  function parseBool(src) {
    var t = tokenizeBool(src), i = 0;
    if (!t.length) throw new Error('Type an expression.');
    function orE() { var a = andE(); while (t[i] === 'OR') { i++; a = { op: 'or', a: a, b: andE() }; } return a; }
    function andE() { var a = notE(); while (t[i] === 'AND') { i++; a = { op: 'and', a: a, b: notE() }; } return a; }
    function notE() { if (t[i] === 'NOT') { i++; return { op: 'not', a: notE() }; } return atom(); }
    function atom() {
      var x = t[i];
      if (x === '(') { i++; var e = orE(); if (t[i] !== ')') throw new Error('A bracket is not closed.'); i++; return e; }
      if (x && /^[A-Z]$/.test(x)) { i++; return { op: 'var', n: x }; }
      throw new Error(x ? 'Unexpected “' + x + '”: an operator may be missing.' : 'The expression ends too soon.');
    }
    var tree = orE();
    if (i < t.length) throw new Error('Unexpected “' + t[i] + '”: an operator may be missing.');
    return tree;
  }
  function showBool(n, prec) {
    var s;
    if (n.op === 'var') return n.n;
    if (n.op === 'not') return 'NOT ' + (n.a.op === 'var' || n.a.op === 'not' ? showBool(n.a, 3) : '(' + showBool(n.a, 0) + ')');
    if (n.op === 'and') { s = showBool(n.a, 2) + ' · ' + showBool(n.b, 2); return prec > 2 ? '(' + s + ')' : s; }
    s = showBool(n.a, 1) + ' + ' + showBool(n.b, 1); return prec > 1 ? '(' + s + ')' : s;
  }
  function evalBool(n, env) {
    if (n.op === 'var') return env[n.n];
    if (n.op === 'not') return evalBool(n.a, env) ? 0 : 1;
    if (n.op === 'and') return evalBool(n.a, env) && evalBool(n.b, env) ? 1 : 0;
    return evalBool(n.a, env) || evalBool(n.b, env) ? 1 : 0;
  }
  function boolTable(src) {
    var tree = parseBool(src), vars = [], cols = [], seen = {};
    (function walk(n) {
      if (n.op === 'var') { if (vars.indexOf(n.n) < 0) vars.push(n.n); return; }
      walk(n.a); if (n.b) walk(n.b);
      var key = showBool(n, 0);
      if (n !== tree && !seen[key]) { seen[key] = 1; cols.push({ label: key, node: n }); }
    })(tree);
    if (vars.length > 4) throw new Error('Use at most four different inputs (16 rows).');
    var rows = [], total = Math.pow(2, vars.length), r, k;
    for (r = 0; r < total; r++) {
      var env = {}, ins = [];
      vars.forEach(function (v, j) { var b = (r >> (vars.length - 1 - j)) & 1; env[v] = b; ins.push(b); });
      rows.push({ ins: ins, mids: cols.map(function (c) { return evalBool(c.node, env); }), out: evalBool(tree, env) });
    }
    return { tree: tree, vars: vars, cols: cols, rows: rows, text: showBool(tree, 0), root: tree.op === 'var' };
  }
  W.register('truth-table', 'Boolean expression to truth table', function (body) {
    var input = el('input', { type: 'text', class: 'w-num', value: 'F = (H · NOT R) + M', 'aria-label': 'Boolean expression', style: 'width: 100%; max-width: 28rem; font: inherit' });
    var out = el('div', { style: 'overflow-x: auto' }), msg = W.status('w-feedback');
    var presets = el('div', { class: 'w-presets' }, [el('span', { class: 'w-presets-label', text: 'Try: ' })]);
    [['Greenhouse fan', 'F = (H · NOT R) + M'], ['Reversing alarm', 'Y = (G · O) + T'], ['Two switches, either one (OR)', 'A + B'], ['Both or neither', '(A · B) + (NOT A · NOT B)']].forEach(function (p) {
      presets.appendChild(W.chip(p[0], function () { input.value = p[1]; run(); }));
    });
    append(body, [W.intro('Type a Boolean expression using single-letter inputs. Use · or * for AND, + for OR, and NOT (or !) to invert; brackets work. The table lists every combination of the inputs, with a column for each part of the expression, so you can see where the output comes from.'), el('label', { class: 'w-num-row' }, [el('span', { class: 'w-num-label', text: 'Expression' }), input]), presets, msg, out, W.source('Boolean algebra as defined in B3.4.9: a dot is AND, a plus sign is OR, NOT inverts. n inputs give 2ⁿ rows.')]);
    function run() {
      W.clear(out);
      try {
        var t = boolTable(input.value);
        msg.className = 'w-feedback'; msg.textContent = '';
        var tbl = el('table', { class: 'w-table', style: 'border-collapse: collapse; margin: 0.6rem 0' }), head = el('tr'), ones = 0;
        function cell(tag, txt, strong) { var c = el(tag, { style: 'border: 1px solid var(--line); padding: 0.25rem 0.55rem; text-align: center; font-variant-numeric: tabular-nums' + (strong ? '; font-weight: 700; background: var(--accent-soft)' : '') }); c.textContent = txt; return c; }
        t.vars.forEach(function (v) { head.appendChild(cell('th', v)); });
        t.cols.forEach(function (c) { head.appendChild(cell('th', c.label)); });
        head.appendChild(cell('th', t.root ? t.text : 'Output: ' + t.text));
        tbl.appendChild(head);
        t.rows.forEach(function (r) {
          var tr = el('tr');
          r.ins.forEach(function (b) { tr.appendChild(cell('td', b)); });
          r.mids.forEach(function (b) { tr.appendChild(cell('td', b)); });
          tr.appendChild(cell('td', r.out, r.out === 1)); if (r.out === 1) ones++;
          tbl.appendChild(tr);
        });
        out.appendChild(tbl);
        out.appendChild(el('p', { class: 'w-source', text: t.vars.length + ' input' + (t.vars.length === 1 ? '' : 's') + ' give ' + t.rows.length + ' rows; the output is 1 in ' + ones + ' of them.' }));
      } catch (e) { msg.className = 'w-feedback is-wrong'; msg.textContent = e.message; }
    }
    input.addEventListener('input', run);
    run();
  });

  // ------------------------------------------------------------------ B3.4.9: combinational or sequential?
  W.register('logic-sorter', 'Combinational or sequential?', function (body) {
    W.sorter(body, {
      intro: 'If the output depends only on the inputs right now, the logic is combinational. If it also depends on what happened before, it needs memory and is sequential.',
      categories: [{ key: 'comb', label: 'Combinational' }, { key: 'seq', label: 'Sequential' }],
      shuffle: true,
      items: [
        { text: 'A reversing alarm that sounds when reverse is selected AND an obstacle is detected', cat: 'comb', why: 'The output follows the two inputs at this instant; nothing is remembered.' },
        { text: 'A counter that adds one for every pulse from a bicycle wheel', cat: 'seq', why: 'It must remember how many pulses it has already seen.' },
        { text: 'A night light that is on whenever the sensor reads dark', cat: 'comb', why: 'Dark gives on and light gives off, whatever happened a moment ago.' },
        { text: 'A lamp that toggles on and off with each press of one button', cat: 'seq', why: 'The same press gives a different result depending on whether the lamp is on, so the lamp’s state is remembered.' },
        { text: 'A washing machine moving through wash, rinse and spin', cat: 'seq', why: 'Which stage comes next depends on the stage it is in now.' },
        { text: 'A door alarm that sounds if the door is open AND the system is armed', cat: 'comb', why: 'Two inputs now decide the output; no history is needed.' },
        { text: 'A keypad lock that opens only after four digits are entered one after another in order', cat: 'seq', why: 'It must remember the digits already entered.' },
        { text: 'A seven-segment decoder that turns a 4-bit number into the segments to light', cat: 'comb', why: 'Each input value always gives the same segment pattern.' }
      ],
      source: 'Definitions of combinational and sequential logic from B3.4.9.'
    });
  });

  // ------------------------------------------------------------------ B3.4.10: choose the output
  W.register('output-match', 'Choose the output', function (body) {
    W.matcher(body, {
      intro: 'Choose the output device that suits each job. Name the job first, then the device.',
      shuffle: true,
      shuffleOptions: true,
      scenarios: [
        { prompt: 'A pill dispenser must turn a carousel exactly one compartment at a time with no position sensor.', options: [
          opt('Stepper motor', true, 'It turns a known angle per step, so the position is known without a sensor.'),
          opt('DC motor', false, 'It spins freely, and without a sensor you cannot stop it at the right place.'),
          opt('Buzzer', false, 'It informs; it cannot move anything.'),
          opt('LED', false, 'It shows a state but moves nothing.')] },
        { prompt: 'A fitness band must alert its wearer during a meeting without anyone else hearing.', options: [
          opt('Vibration motor', true, 'It is felt, silent and suits wearables.'),
          opt('Buzzer', false, 'It is heard by everyone in the room.'),
          opt('Servo motor', false, 'It holds an angle; it is not an alert device.'),
          opt('Pump', false, 'It moves liquid, not information.')] },
        { prompt: 'A robot wheel must turn both ways, with its speed set by PWM.', options: [
          opt('DC motor with an H-bridge', true, 'The motor gives continuous rotation, PWM sets speed and the H-bridge reverses the current.'),
          opt('Servo motor', false, 'A servo moves to an angle and holds it; it does not spin continuously.'),
          opt('Relay', false, 'It switches on or off and cannot set speed smoothly.'),
          opt('LCD', false, 'It shows text; it does not move a wheel.')] },
        { prompt: 'A thermostat’s low-voltage controller must switch a 230 V heating element.', options: [
          opt('Relay', true, 'Its contacts switch the mains while keeping it away from the low-voltage circuit.'),
          opt('Buzzer', false, 'It makes sound; it cannot switch mains power.'),
          opt('Stepper motor', false, 'It moves in steps and does not switch a heater.'),
          opt('LED', false, 'It indicates but cannot carry a mains load.')] },
        { prompt: 'A weather station must show temperature and humidity as readable numbers.', options: [
          opt('LCD or OLED display', true, 'Numbers and text need a display.'),
          opt('Single LED', false, 'One light shows only a simple on or off state.'),
          opt('Servo motor', false, 'It could point at a dial but is more complex and less exact than a display.'),
          opt('Vibration motor', false, 'It alerts but cannot show numbers.')] },
        { prompt: 'A hobby robot arm joint must move to 45° and hold it.', options: [
          opt('Servo motor', true, 'A pulse width sets the angle and the servo’s built-in feedback holds it.'),
          opt('Buzzer', false, 'It makes sound only.'),
          opt('Heating element', false, 'It produces heat, not movement.'),
          opt('LED', false, 'It cannot move a joint.')] }
      ],
      source: 'Output devices and their drive needs from the table in B3.4.10.'
    });
  });

  // ------------------------------------------------------------------ B3.4.11: choose the protocol
  W.register('protocol-match', 'Choose the protocol', function (body) {
    W.matcher(body, {
      intro: 'Choose the communication protocol that fits each product. Think about range, data rate, battery life and infrastructure. The guide names Wi-Fi, Bluetooth and 5G; Zigbee, Thread and LoRaWAN are added here.',
      shuffle: true,
      shuffleOptions: true,
      scenarios: [
        { prompt: 'Wireless earbuds streaming audio from a phone in a pocket, running from a tiny battery.', options: [
          opt('Bluetooth', true, 'Short range, low power and enough data rate for audio, with a phone always nearby.'),
          opt('5G', false, 'It needs a SIM and drains a tiny battery far too quickly.'),
          opt('LoRaWAN', false, 'It carries a few bytes per message, nowhere near enough for audio.'),
          opt('Wi-Fi', false, 'It draws too much power for earbuds and needs a router.')] },
        { prompt: 'Soil probes spread over a remote valley, each sending a few readings a day, with no router for kilometres.', options: [
          opt('LoRaWAN', true, 'Several kilometres of range, very low power and small messages suit rare reports.'),
          opt('Bluetooth', false, 'Its range is about 10 m, far too short.'),
          opt('Wi-Fi', false, 'It needs a router within range.'),
          opt('Zigbee', false, 'It reaches only 10 to 100 m per hop and would need a mesh of hubs across the valley.')] },
        { prompt: 'A doorbell camera streaming video, powered from the house mains.', options: [
          opt('Wi-Fi', true, 'It carries video data rates and the mains power pays for its energy cost.'),
          opt('Bluetooth Low Energy', false, 'Its data rate is far too low for video.'),
          opt('LoRaWAN', false, 'It carries a few bytes per message.'),
          opt('Zigbee', false, 'Its 250 kbit/s cannot carry live video.')] },
        { prompt: 'Smart bulbs in every room that relay commands to each other through a single hub.', options: [
          opt('Zigbee or Thread', true, 'A mesh network of low-power nodes reaches further as bulbs are added.'),
          opt('5G', false, 'Each bulb would need a SIM and a subscription.'),
          opt('LoRaWAN', false, 'It is for rare reports over kilometres, not control commands in a house.'),
          opt('Bluetooth with no hub, controlling all fifty bulbs', false, 'Bluetooth reaches only about 10 m and cannot link many bulbs across a house.')] },
        { prompt: 'A rented e-scooter that moves around a city and must report its position and accept a remote lock command.', options: [
          opt('Cellular (5G or similar)', true, 'It works wherever the scooter goes, with network coverage and a contract.'),
          opt('Bluetooth', false, 'It only reaches the nearby phone.'),
          opt('Wi-Fi', false, 'It needs a router, and the scooter moves between places.'),
          opt('Zigbee', false, 'It needs a hub within 10 to 100 m.')] }
      ],
      source: 'Protocol comparison table in B3.4.11.'
    });
  });

  var TESTABLE = { PROBLEMS: PROBLEMS, OHM_PRESETS: OHM_PRESETS, RES_PRESETS: RES_PRESETS, CAP_PRESETS: CAP_PRESETS, boolTable: boolTable, ohm: ohm, adcCalc: adcCalc, scopeNums: scopeNums };
})();


/* ---- B4.1.js ---- */
/* B4.1 Production systems: matching system to product, scale and unit cost, teardown and evidence. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, sig = W.sig;
  function append(n, kids) { return W.append(n, kids); }
  function n4(x) { return sig(x, 4); }
  function money(x) { return '$' + W.fmt(x, x < 10 ? 2 : (x < 1000 ? 2 : 0)); }
  function opt(text, ok, why) { return { text: text, ok: ok, why: why }; }

  // ------------------------------------------------------------------ B4.1.1 / B4.1.2: match the system
  W.register('match-system', 'Match the system', function (body) {
    W.matcher(body, {
      intro: 'For each product, choose the production system that fits its quantity, variety and budget. Each answer explains the trade-offs of the nearest alternatives.',
      shuffle: true,
      shuffleOptions: true,
      scenarios: [
        { prompt: 'A client commissions one wedding dress, cut and sewn to her measurements, with a generous budget and six months.', options: [
          opt('Craft production', true, 'One bespoke item, high skill and a large budget: the maker controls every step and the result is fully individual.'),
          opt('Assembly line production', false, 'A line costs far too much to set up for a single garment, and cannot adapt to one client’s fit.'),
          opt('Automated production', false, 'Automation pays back over many identical units; for one dress its flexibility is too low and its set-up cost too high.'),
          opt('Computer-integrated manufacturing', false, 'CIM is the most expensive system to set up and is justified only by volume or complexity at scale.')] },
        { prompt: 'A company will make 200,000 identical plastic kettles a year for five years, with a fixed design and a tight unit-cost target.', options: [
          opt('Assembly line production (automated where possible)', true, 'Standard product, high volume and a long life for the design: the large set-up cost is spread over very many units, so each is cheap.'),
          opt('Craft production', false, 'Hand making would make each kettle far too expensive and slow for this volume.'),
          opt('Mechanised production', false, 'A mechanised workshop is flexible but still labour-intensive, so it cannot reach the unit cost the target needs.'),
          opt('Hybrid production', false, 'A hybrid adds hand work that a fixed standard design does not need, raising the unit cost.')] },
        { prompt: 'A guitar maker sells about 300 instruments a year. Customers choose the woods and the finish; the maker wants machine accuracy for the bodies and hand skill for the necks.', options: [
          opt('Hybrid production', true, 'CNC machining supplies precision and speed where it matters, and hand finishing supplies the individuality the customer pays for.'),
          opt('Craft production', false, 'All-hand work would keep flexibility but lose the speed and accuracy, and could not reach 300 a year as economically.'),
          opt('Assembly line production', false, 'A line needs a standardised product and a large investment, and would remove the choice of wood and finish.'),
          opt('Automated production', false, 'Automation pays back only over many identical units; here customers choose woods and finishes, so each instrument differs.')] },
        { prompt: 'A furniture workshop makes 40 standard school chairs a month, using a saw bench, a sander and a drill press, with a skilled worker guiding each machine.', options: [
          opt('Mechanised production', true, 'Powered machines do the heavy and repetitive work while a person controls them: faster than craft, but still labour-intensive.'),
          opt('Craft production', false, 'Hand tools alone would be too slow for 40 chairs a month, and the machines are doing much of the work.'),
          opt('Automated production', false, 'Automated machines run themselves under electronic control; here a person guides each machine.'),
          opt('Computer-integrated manufacturing', false, 'CIM links every stage by computer and costs far more than this workshop’s volume could repay.')] },
        { prompt: 'A sports brand lets customers design trainers online from a menu of colours and text. Computer-controlled machines cut and print each order, and much of the assembly is done by hand.', options: [
          opt('Hybrid production', true, 'Computer-controlled cutting and printing give the speed and the variety, and hand assembly supplies the flexibility the machines lack: two methods in one system.'),
          opt('Craft production', false, 'A craft maker controls every step by hand; here the machines do the cutting and printing for every order.'),
          opt('Assembly line production', false, 'A line makes one standard product at each station; here every order is different.'),
          opt('Computer-integrated manufacturing', false, 'CIM links every stage by computer, assembly included; hand assembly means the chain is not fully computer-controlled.')] },
        { prompt: 'A steel mill rolls sheet in huge, steady quantities. Its rolling lines sense thickness and temperature and correct themselves under electronic control, with technicians supervising.', options: [
          opt('Automated production', true, 'The machines run themselves, sensing and correcting, and the people supervise: the balance has tipped to the machine.'),
          opt('Craft production', false, 'Steel sheet cannot be made by hand in these quantities.'),
          opt('Mechanised production', false, 'A mechanised line relies on an operator to guide each machine, which could not hold the thickness or run unattended.'),
          opt('Assembly line production', false, 'A line assembles parts at stations; a mill makes a continuous sheet of one material.')] }
      ],
      source: 'Systems and scales as defined in B4.1.1 to B4.1.3. The products and quantities are invented examples.'
    });
  });

  // ------------------------------------------------------------------ B4.1.2: which system?
  W.register('systems-sorter', 'Name the production system', function (body) {
    W.sorter(body, {
      intro: 'Read where the control and the effort sit in each description, then name the system.',
      shuffle: true,
      categories: [
        { key: 'craft', label: 'Craft' }, { key: 'mech', label: 'Mechanised' }, { key: 'auto', label: 'Automated' },
        { key: 'line', label: 'Assembly line' }, { key: 'hyb', label: 'Hybrid' }, { key: 'cim', label: 'CIM' }
      ],
      items: [
        { text: 'A luthier carves, assembles and finishes a single violin by hand.', cat: 'craft', why: 'One item, made start to finish by hand skill.' },
        { text: 'A tailor guides fabric through an electric sewing machine, controlling every seam.', cat: 'mech', why: 'A powered machine does the repetitive work, but a person operates and guides it.' },
        { text: 'A robot cell welds car doors, senses where each seam is, corrects itself, and a technician supervises.', cat: 'auto', why: 'The machine runs itself under electronic control; the person supervises.' },
        { text: 'Each worker fits one part as the product moves past on a conveyor.', cat: 'line', why: 'Small sequential tasks at stations on a flow line.' },
        { text: 'A CNC router cuts the parts of a chair, then a craftsperson joins and finishes it by hand.', cat: 'hyb', why: 'Two methods combined: machine accuracy where it matters and hand skill where the customer sees it.' },
        { text: 'Design files flow from CAD to planning, machine control, robot handling and inspection without anyone re-entering data.', cat: 'cim', why: 'Computers link every stage into one controlled system.' },
        { text: 'A woodworker feeds timber past the cutters of a spindle moulder and steers each piece.', cat: 'mech', why: 'A powered machine, guided by the operator.' },
        { text: 'A potter throws each bowl on the wheel and glazes it herself.', cat: 'craft', why: 'The person makes and judges every piece; the wheel only turns.' }
      ],
      source: 'Definitions in B4.1.1 and the people-and-machines balance in B4.1.2.'
    });
  });

  // ------------------------------------------------------------------ B4.1.3: which scale?
  W.register('scale-sorter', 'Name the scale of production', function (body) {
    W.sorter(body, {
      intro: 'Decide how many are being made, and whether the line is re-set, never stops, or lets each customer choose.',
      shuffle: true,
      categories: [
        { key: 'one', label: 'One-off' }, { key: 'batch', label: 'Batch' }, { key: 'mass', label: 'Mass' },
        { key: 'cont', label: 'Continuous' }, { key: 'cust', label: 'Mass customisation' }
      ],
      items: [
        { text: 'A footbridge designed for one particular crossing.', cat: 'one', why: 'A single item to one client’s specification.' },
        { text: 'A bakery makes 400 loaves of one dough each morning, then re-sets for another.', cat: 'batch', why: 'A set quantity, then the equipment is re-set for a different product.' },
        { text: 'A phone factory assembles hundreds of thousands of identical phones a month on dedicated lines.', cat: 'mass', why: 'Very large quantities of a standardised product on dedicated lines.' },
        { text: 'A paper machine runs day and night for months without stopping.', cat: 'cont', why: 'Mass production that never stops because starting and stopping is costly.' },
        { text: 'Customers choose the colours and printed name of a trainer online, and it is made to order.', cat: 'cust', why: 'Choice within planned options, made by flexible computer-controlled manufacturing.' },
        { text: 'A 3D-printed prototype housing for a client’s meeting.', cat: 'one', why: 'A single item, with no tooling and no economies of scale.' },
        { text: 'A print shop runs 600 posters of one design, then cleans the screens for the next.', cat: 'batch', why: 'A set quantity, then a re-set.' },
        { text: 'A plant makes plastic stacking chairs from steel moulds, 100,000 at a time, all the same.', cat: 'mass', why: 'A standardised product made on a dedicated line with expensive tooling.' }
      ],
      source: 'The five scales named in B4.1.3. The examples are invented or typical.'
    });
  });

  // ------------------------------------------------------------------ B4.1.3: unit cost
  function unitCost(v) {
    var a = v.f1 / v.n + v.v1, b = v.f2 / v.n + v.v2;
    var dF = v.f2 - v.f1, dV = v.v1 - v.v2;
    var be = (dV !== 0 && dF / dV > 0) ? dF / dV : null;
    return { a: a, b: b, be: be, ta: v.f1 + v.v1 * v.n, tb: v.f2 + v.v2 * v.n };
  }
  var COST_PRESETS = [
    { label: 'Enclosure, 50 units', values: { f1: 200, v1: 14, f2: 18000, v2: 0.9, n: 50 } },
    { label: 'Same, 5,000 units', values: { f1: 200, v1: 14, f2: 18000, v2: 0.9, n: 5000 } },
    { label: 'Same, 200,000 units', values: { f1: 200, v1: 14, f2: 18000, v2: 0.9, n: 200000 } },
    { label: 'Bottle, 300 units', values: { f1: 800, v1: 2.5, f2: 60000, v2: 0.12, n: 300 } },
    { label: 'Bottle, 50,000 units', values: { f1: 800, v1: 2.5, f2: 60000, v2: 0.12, n: 50000 } }
  ];
  W.register('unit-cost-calc', 'Unit cost and break-even', function (body) {
    W.calculator(body, {
      intro: 'Compare two ways of making a part. Each has a one-off cost before the first unit (tooling, programming, set-up) and a cost for every unit made. The calculator spreads the set-up cost over the quantity, which is what economies of scale means. The break-even quantity is where the two processes cost the same, not where sales cover costs. All the costs in the presets are invented example values.',
      inputs: [
        { key: 'f1', label: 'Process A: set-up cost', unit: '$', type: 'number', value: 200, min: 0 },
        { key: 'v1', label: 'Process A: cost per unit', unit: '$', type: 'number', value: 14, min: 0 },
        { key: 'f2', label: 'Process B: set-up cost', unit: '$', type: 'number', value: 18000, min: 0 },
        { key: 'v2', label: 'Process B: cost per unit', unit: '$', type: 'number', value: 0.9, min: 0 },
        { key: 'n', label: 'Number of units made', unit: 'units', type: 'number', value: 50, min: 1 }
      ],
      presets: COST_PRESETS,
      compute: function (v) {
        if (!(v.n >= 1 && v.f1 >= 0 && v.f2 >= 0 && v.v1 >= 0 && v.v2 >= 0)) return [{ label: 'Enter numbers of 0 or more, and at least one unit.', value: '' }];
        var r = unitCost(v), cheaper = r.a < r.b ? 'A' : (r.b < r.a ? 'B' : 'neither');
        return [
          { label: 'Process A unit cost =', value: money(r.a) },
          { label: 'Process B unit cost =', value: money(r.b) },
          { label: 'Cheaper at this quantity:', value: cheaper === 'neither' ? 'equal' : 'Process ' + cheaper },
          { label: 'Break-even quantity =', value: r.be ? W.fmt(Math.round(r.be)) + ' units' : 'none', note: r.be ? 'Above this, the process with the larger set-up cost is cheaper per unit.' : 'One process is cheaper at every quantity.' }
        ];
      },
      formula: function (v) {
        if (!(v.n >= 1 && v.f1 >= 0 && v.f2 >= 0 && v.v1 >= 0 && v.v2 >= 0)) return '';
        var r = unitCost(v);
        return 'unit cost = set-up cost ÷ units + cost per unit<br>A: ' + W.fmt(v.f1) + ' ÷ ' + W.fmt(v.n) + ' + ' + n4(v.v1) + ' = ' + money(r.a) + '<br>B: ' + W.fmt(v.f2) + ' ÷ ' + W.fmt(v.n) + ' + ' + n4(v.v2) + ' = ' + money(r.b) + '<br>break-even = difference in set-up ÷ difference in unit cost = ' + (r.be ? W.fmt(Math.abs(v.f2 - v.f1)) + ' ÷ ' + n4(Math.abs(v.v1 - v.v2)) + ' = ' + W.fmt(Math.round(r.be)) : 'none');
      },
      source: 'Unit cost = fixed cost ÷ quantity + variable cost per unit. Example values only; real quotes vary widely.'
    });
  });

  // ------------------------------------------------------------------ B4.1.4: which factor?
  W.register('factor-sorter', 'Which factor drove the choice?', function (body) {
    W.sorter(body, {
      intro: 'Each statement justifies a choice of manufacturing technique. Name the factor it answers: a strong justification links a decision to one of the six.',
      shuffle: true,
      categories: [
        { key: 'type', label: 'Type of product' }, { key: 'mat', label: 'Material' }, { key: 'scale', label: 'Scale' },
        { key: 'sys', label: 'Production system' }, { key: 'cost', label: 'Cost' }, { key: 'env', label: 'Environment' }
      ],
      items: [
        { text: 'At 40 units no steel tool can be justified, so the bracket is laser cut from sheet.', cat: 'scale', why: 'Whether tooling can be afforded depends on how many are made.' },
        { text: 'The part is a thermoset, which cannot be re-melted, so vacuum forming is ruled out.', cat: 'mat', why: 'The material decides which processes can work on it.' },
        { text: 'The housing has internal ribs, bosses and clips that have to be formed in one shot.', cat: 'type', why: 'The shape and complexity of the part decide what the technique must achieve.' },
        { text: 'The line has no operators and takes its instructions from CAD data, so only machine-based processes can run on it.', cat: 'sys', why: 'The production system must be able to run the technique.' },
        { text: 'The swarf from machining can go straight back into recycled aluminium stock.', cat: 'env', why: 'Waste, energy and recyclability are environmental considerations.' },
        { text: 'The firm can only afford $3,000 of set-up this year, so the cheaper process is chosen even though the unit cost is higher.', cat: 'cost', why: 'It weighs set-up cost against unit cost within a budget.' },
        { text: 'The lid must hold ±0.05 mm where it seals, so a process that can hold that tolerance is chosen.', cat: 'type', why: 'Tolerance and finish are requirements of the part itself.' }
      ],
      source: 'The six factors listed in B4.1.4.'
    });
  });

  // ------------------------------------------------------------------ B4.1.5: teardown of a torch
  var TORCH = [
    { key: 'lens', name: 'Lens', x: 14, w: 14, y: 42, h: 66, how: 'Clear polycarbonate, injection moulded.', evidence: 'A faint raised line round the edge and a small gate mark on the rim, away from the part that light passes through.', why: 'It must be transparent and identical every time, and one steel mould makes thousands a day, so the tool cost spreads thinly.', join: 'Held against the reflector by the bezel ring.' },
    { key: 'refl', name: 'Reflector', x: 44, w: 54, y: 34, h: 82, how: 'ABS plastic injection moulded, then vacuum-metallised with a thin aluminium coating.', evidence: 'Round ejector-pin marks on the back, and a mirror surface on the front.', why: 'Moulding forms the exact curve in seconds; the vapour coating gives a mirror finish without a metal part.', join: 'Snaps into the barrel.' },
    { key: 'led', name: 'LED board', x: 112, w: 10, y: 54, h: 42, how: 'A small printed circuit board, with the LED and resistor placed by a pick-and-place machine and soldered in a reflow oven.', evidence: 'Identical, tidy solder joints and printed component outlines.', why: 'Automated placement is fast and repeatable at this volume; hand soldering would cost more and vary.', join: 'Pressed into the head and wired to the switch and spring.' },
    { key: 'barrel', name: 'Barrel', x: 136, w: 180, y: 56, h: 38, how: 'Extruded aluminium tube cut to length, threaded at the ends on a CNC lathe and anodised.', evidence: 'Fine straight lines along its length, and cut threads at the ends.', why: 'Extrusion makes a constant profile continuously and cheaply, so one die serves millions; only the threads need machining.', join: 'Threads at each end take the head and the tail cap.' },
    { key: 'switch', name: 'Switch', x: 206, w: 40, y: 38, h: 18, how: 'A moulded rubber boot over a contact strip stamped from brass sheet.', evidence: 'Sheared edges and a sharp bend on the metal strip.', why: 'A press stamps and bends a contact in one stroke, thousands an hour, at a fraction of a cent each.', join: 'Pushed into a hole in the barrel.' },
    { key: 'spring', name: 'Spring', x: 330, w: 34, y: 68, h: 14, how: 'Steel wire coiled on an automatic coiling machine.', evidence: 'Even coils and cleanly cut ends.', why: 'Spring wire is already strong; coiling is a fast automatic process that costs almost nothing per part.', join: 'Held between the battery and the tail cap.' },
    { key: 'cap', name: 'Tail cap', x: 378, w: 58, y: 52, h: 46, how: 'ABS injection moulded with the thread formed in the mould.', evidence: 'A parting line across the thread and a round gate mark on the end.', why: 'A moulded-in thread saves a machining step, and the same tool makes the part in seconds.', join: 'Screws onto the barrel.' }
  ];
  W.register('teardown', 'Torch teardown', function (body) {
    var sel = 0, chart = el('div'), info = el('div', { class: 'w-readout', role: 'status', 'aria-live': 'polite' });
    var chips = el('div', { class: 'w-presets' }, [el('span', { class: 'w-presets-label', text: 'Part: ' })]);
    append(body, [W.intro('An LED torch taken apart, with its parts spread out in assembly order. Tap a part, or choose it below, to see how it was made, the evidence on the part that shows it, and why that technique suits the volume. The volume is assumed to be 100,000 torches a year, and the details are typical of a low-cost torch.'), chart, chips, info, W.source('Typical processes for a low-cost aluminium LED torch; a particular model will differ. Read the evidence by looking for parting lines, gate and ejector marks, extrusion lines and sheared edges.')]);
    function draw() {
      var svg = W.svg('svg', { viewBox: '0 20 450 110', class: 'w-svg', role: 'group', 'aria-label': 'An LED torch with its parts spread out: lens, reflector, LED board, barrel with switch, spring and tail cap' });
      svg.appendChild(W.svg('line', { x1: 8, y1: 75, x2: 442, y2: 75, class: 'w-line-soft', 'stroke-dasharray': '4 4' }));
      TORCH.forEach(function (p, i) {
        var g = W.svg('g', { tabindex: 0, role: 'button', 'aria-label': p.name, style: 'cursor: pointer' });
        var cls = i === sel ? 'w-fill-accent' : 'w-fill';
        if (p.key === 'refl') g.appendChild(W.svg('polygon', { points: p.x + ',' + (p.y + p.h) + ' ' + (p.x + p.w) + ',' + (p.y + p.h) + ' ' + (p.x + p.w) + ',' + p.y + ' ' + p.x + ',' + (p.y + 30) + ' ' + p.x + ',' + (p.y + p.h - 30), class: cls }));
        else if (p.key === 'spring') {
          var pts = [], k;
          for (k = 0; k <= 8; k++) pts.push((p.x + k * p.w / 8) + ',' + (p.y + (k % 2 ? 0 : p.h)));
          g.appendChild(W.svg('polyline', { points: pts.join(' '), class: i === sel ? 'w-line-accent' : 'w-line' }));
          g.appendChild(W.svg('rect', { x: p.x, y: p.y - 4, width: p.w, height: p.h + 8, fill: 'transparent' }));
        } else g.appendChild(W.svg('rect', { x: p.x, y: p.y, width: p.w, height: p.h, rx: p.key === 'barrel' || p.key === 'cap' ? 8 : 3, class: cls }));
        g.addEventListener('click', function () { sel = i; show(); });
        g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); sel = i; show(); } });
        svg.appendChild(g);
      });
      W.clear(chart); chart.appendChild(svg);
    }
    function show() {
      var p = TORCH[sel];
      draw();
      Array.prototype.forEach.call(chips.querySelectorAll('.chip'), function (c, i) { c.setAttribute('style', i === sel ? 'background: var(--accent-soft); border-color: var(--accent); font-weight: 600;' : ''); });
      info.innerHTML = '<p class="w-result"><strong>' + p.name + '.</strong> ' + p.how + '</p><p class="w-result"><span class="w-result-label">Evidence you can see:</span> ' + p.evidence + '</p><p class="w-result"><span class="w-result-label">Why this technique at this volume:</span> ' + p.why + '</p><p class="w-result"><span class="w-result-label">Joined by:</span> ' + p.join + '</p>';
    }
    TORCH.forEach(function (p, i) { chips.appendChild(W.chip(p.name, function () { sel = i; show(); })); });
    show();
  });

  // ------------------------------------------------------------------ B4.1.5: read the evidence
  W.register('evidence-matcher', 'Read the evidence', function (body) {
    W.matcher(body, {
      intro: 'Work out how each part was made from what you can see on it. Each answer says which clue gives it away.',
      shuffle: true,
      shuffleOptions: true,
      scenarios: [
        { prompt: 'A plastic bin lid has a fine raised line round its edge and small circular marks on the inside face.', options: [
          opt('Injection moulding', true, 'The raised line is where the two halves of the mould met, and the circles are left by ejector pins pushing the part out.'),
          opt('Vacuum forming', false, 'A vacuum-formed part has a wall that thins towards its corners and no ejector marks; it is stretched over one mould, not made between two.'),
          opt('CNC machining', false, 'Machining leaves tool paths, not a parting line.'),
          opt('Sand casting', false, 'A casting is metal, with a rough grainy surface.')] },
        { prompt: 'A small metal bracket has a rough, grainy surface, tapered sides, and a faint line where two mould halves met.', options: [
          opt('Sand casting', true, 'The rough surface from the sand mould and the draft on the sides are typical of casting.'),
          opt('Injection moulding', false, 'It is a metal part with a sand-grain surface; injection moulding makes plastic parts with smooth moulded surfaces.'),
          opt('Vacuum forming', false, 'Vacuum forming is for thermoplastic sheet.'),
          opt('Laser cutting', false, 'A laser-cut part is flat with clean edges and no draft angle.')] },
        { prompt: 'A flat aluminium face carries very fine parallel curved lines, and its inside corners are rounded to the radius of a cutter.', options: [
          opt('CNC machining', true, 'Tool paths and cutter-radius internal corners show that material was cut away from a solid block.'),
          opt('Die casting', false, 'A die casting has a parting line and ejector marks and would not show tool paths.'),
          opt('Vacuum forming', false, 'Vacuum forming gives thin-walled plastic parts; this is metal.'),
          opt('Blow moulding', false, 'Blow moulding makes hollow plastic bottles.')] },
        { prompt: 'A white plastic tray has a thin wall that is thinnest at the corners, rounded corners and no sharp internal edges. Its underside is open and hollow.', options: [
          opt('Vacuum forming', true, 'Heated sheet stretched over a mould gives a thin wall that thins further at the corners, rounded shapes and an open underside.'),
          opt('Injection moulding', false, 'Injection moulded parts show a gate, a parting line and ejector marks, and usually ribs.'),
          opt('CNC machining', false, 'A machined part would show tool marks and sharp internal edges.'),
          opt('Sand casting', false, 'Sand casting makes solid metal parts.')] },
        { prompt: 'A steel clip has sheared edges on one side, a sharp bend line, and a small hole punched near each end.', options: [
          opt('Stamping and bending', true, 'Sheared edges, punched holes and crisp bends are the marks of a press tool working on sheet metal.'),
          opt('Sand casting', false, 'A casting would have a rough surface and draft, not sheared edges.'),
          opt('Injection moulding', false, 'It is a metal sheet part with no parting line or ejector marks.'),
          opt('3D printing', false, 'A printed part shows layer lines, not sheared edges.')] }
      ],
      source: 'Clues from the evidence list in B4.1.5, shown also in the teardown map.'
    });
  });

  // ------------------------------------------------------------------ B4.1.6: the process shapes the product
  W.register('process-matcher', 'What the process invites', function (body) {
    W.matcher(body, {
      intro: 'A production system invites some features and rules out others. Pick the system or process that makes each design feature natural.',
      shuffle: true,
      shuffleOptions: true,
      scenarios: [
        { prompt: 'A designer wants a lid with its own snap-fits and a living hinge, formed in one piece with the body.', options: [
          opt('Injection moulding', true, 'A mould forms ribs, clips and living hinges in the same shot as the body, so screws and hinges can be designed away.'),
          opt('Folded sheet metal', false, 'A folded sheet can bend and press, but cannot form moulded snap-fits or a living hinge in the same piece as the body.'),
          opt('Craft production by hand', false, 'Hand work could make a hinge but not cheaply and identically at volume.'),
          opt('Continuous extrusion', false, 'Extrusion makes a constant profile; it cannot form clips along the length.')] },
        { prompt: 'A designer is drawing a chair seat with soft rounded edges and a thin shell, to be made in a few hundred units.', options: [
          opt('Vacuum forming', true, 'It stretches heated sheet over a cheap mould, giving rounded forms and thin walls that suit a few hundred units.'),
          opt('Die casting', false, 'A die casting needs an expensive tool that a few hundred units cannot repay.'),
          opt('CNC machining from solid', false, 'It would waste most of the block and cost far more per unit.'),
          opt('Stamping from steel', false, 'A stamping tool is costly and gives a metal pressing, not a soft plastic form.')] },
        { prompt: 'A product is to be assembled on a fast line, so the designer reduces it from 40 parts to 12 that locate themselves and can be fastened from one side.', options: [
          opt('Assembly line production', true, 'A line needs parts that go together quickly and unambiguously, which pushes the design towards fewer parts and self-locating features.'),
          opt('Craft production', false, 'A craft maker can fit awkward parts by hand and has no need for this simplification.'),
          opt('One-off production', false, 'A single item gains little from design for assembly.'),
          opt('Continuous production', false, 'Continuous production makes a material or commodity, not a product assembled from parts.')] },
        { prompt: 'A designer expects each unit to be fitted by hand, so leaves generous clearances and lets the joints show.', options: [
          opt('Craft production', true, 'A hand-made product needs more generous clearances, and visible joints become part of its character.'),
          opt('Automated production', false, 'An automated line holds tight tolerances and expects repeatable geometry, so generous clearances are not needed.'),
          opt('Computer-integrated manufacturing', false, 'CIM demands precise geometry described in data, not hand-fitting.'),
          opt('Assembly line production', false, 'A line will not tolerate hand-fitting, because each station expects parts that fit first time.')] }
      ],
      source: 'The links between production system and design in B4.1.6.'
    });
  });

  var TESTABLE = { unitCost: unitCost, COST_PRESETS: COST_PRESETS };
})();


/* ---- C1.1.js ---- */
/* C1.1 Responsibility of the designer: spot the decision, standards sorter, obsolescence sorter.
   Every scenario is an invented example written for this book; the three real cases in the matcher
   (leaded petrol, Ford Pinto, Hippo Water Roller) are described in the chapter text. */
(function () {
  'use strict';
  var W = window.DTW;

  // ------------------------------------------------------------------ spot the decision (C1.1.1)
  function initDecision(body) {
    W.matcher(body, {
      intro: 'An impact is the result; the <strong>decision</strong> is the cause. For each outcome, choose the design decision that produced it. These are the three cases in this chapter: leaded petrol, the Ford Pinto and the Hippo Water Roller.',
      shuffle: false,
      scenarios: [
        {
          prompt: 'Outcome: children in a village with no tap can now bring home four times as much water in one trip, with far less strain.',
          options: [
            { text: 'The container was redesigned as a drum that rolls along the ground.', ok: true, why: 'The designers changed the form so that the container is also the wheel. That decision, not new technology, produced a positive impact on a community.' },
            { text: 'The village was connected to a piped water supply.', why: 'Nothing was piped. The point of the case is that a decision about the shape of one product changed what a child could carry.' },
            { text: 'A stronger plastic was invented for buckets.', why: 'The material is not what changed. A stronger bucket is still carried on the head; the gain came from rolling the load instead.' },
            { text: 'Children were taught to carry water more efficiently.', why: 'Responsibility in design means changing the product, not asking people to cope. The load was made easier by the container itself.' }
          ]
        },
        {
          prompt: 'Outcome: for most of a century, lead from car exhausts raised the blood-lead levels of children who grew up near busy roads.',
          options: [
            { text: 'Tetraethyl lead was chosen as an anti-knock additive because it was cheap and could be patented.', ok: true, why: 'A material was chosen at the design stage for commercial reasons, and the nerve poison it released landed on every community near traffic. This is a decision with a negative impact.' },
            { text: 'Drivers drove too many miles.', why: 'That blames use. The lead was released because of what was put in the fuel, which was a decision made before any driver touched a pedal.' },
            { text: 'Cars were made faster than roads allowed.', why: 'Speed does not release lead. The harm came from the additive in the petrol, not from how fast the cars went.' },
            { text: 'Governments did not build enough public transport.', why: 'That may be true, but it is not the design decision. The question asks which choice by the designers put lead into the air.' }
          ]
        },
        {
          prompt: 'Outcome: in rear-end collisions, a popular small car could burst into flames, leading to deaths, lawsuits and a recall.',
          options: [
            { text: 'The fuel tank was placed behind the rear axle close to the bumper, a position chosen to keep the car short, light and cheap.', ok: true, why: 'Position and cost were decided in the studio. The company was criticised for treating the risk as a cost to weigh against a fix, which is why the case is often used as an example of irresponsible design.' },
            { text: 'Drivers did not leave enough space behind the car in front.', why: 'Rear-end collisions are foreseeable. A responsible design expects them and keeps the fuel away from the crush zone.' },
            { text: 'The paint was too flammable.', why: 'Paint was not the issue. The danger came from where the fuel was stored and how little protection it had.' },
            { text: 'The car was sold at too low a price.', why: 'Price mattered only because cost drove the decision about the tank. The price itself did not cause the fires.' }
          ]
        }
      ],
      source: 'Cases from the chapter text: leaded petrol (General Motors, 1920s), Ford Pinto (1971), Hippo Water Roller (South Africa, 1991).'
    });
  }

  // ------------------------------------------------------------------ standards sorter (C1.1.2)
  function initStandards(body) {
    W.sorter(body, {
      intro: 'A <strong>standard</strong> says what a product must achieve. A <strong>testing protocol</strong> is the fixed procedure that proves it. <strong>Designing for misuse</strong> goes beyond the standard. A <strong>recall</strong> happens after a hazard reaches the market. Sort each situation.',
      shuffle: true,
      categories: [
        { key: 'standard', label: 'Standard' },
        { key: 'protocol', label: 'Testing protocol' },
        { key: 'misuse', label: 'Designing for misuse' },
        { key: 'recall', label: 'Product recall' }
      ],
      items: [
        { text: 'A rule says toys for under-threes must not have any part that can detach and be smaller than a set size.', cat: 'standard', why: 'It states a minimum requirement that a product has to meet. It does not say how to check it; that is the testing protocol.' },
        { text: 'A lab pulls on a toy’s eye with a fixed force for ten seconds and checks that it stays on.', cat: 'protocol', why: 'This is a fixed procedure whose only job is to prove the product meets the requirement. The requirement itself, how strong the eye must be, is the standard.' },
        { text: 'A hair straightener switches itself off after thirty minutes in case someone forgets it, although the law does not ask for this.', cat: 'misuse', why: 'The designer has anticipated a tired, forgetful user and made the result harmless. Meeting the standard is the floor; this goes above it.' },
        { text: 'A power-bank company contacts owners of one batch that overheated, tells them to stop using it and sends refunds.', cat: 'recall', why: 'The hazard has already reached the market, so the maker withdraws the product. Standards and tests try to prevent this; a recall is what happens when they fail.' },
        { text: 'A cleaning-liquid bottle has a cap that needs a push-and-turn that small children cannot manage but adults can.', cat: 'misuse', why: 'A curious child is a foreseeable misuse, so the cap makes the consequence not an injury. The design response comes from imagining the worst case, not from a rule.' },
        { text: 'Every plug sold in a country must have insulated sleeves on the live and neutral pins.', cat: 'standard', why: 'It is a published minimum requirement agreed by a body and applied to every product. How the insulation is tested would be written in a separate protocol.' },
        { text: 'A cycle helmet is dropped onto a steel anvil at a stated speed, and the force reaching a head-shaped dummy is measured.', cat: 'protocol', why: 'The stated speed, the anvil and the measurement make a procedure that anyone can repeat. The limit on the force reaching the head would belong to the standard.' },
        { text: 'The maker of an electric scooter finds that its brakes can fail, tells owners to stop riding and sends free replacement parts.', cat: 'recall', why: 'Withdrawing or correcting a product that is already in use because of a safety defect is a recall. The key difference from a protocol is timing: this is after sale.' }
      ],
      source: 'Invented examples to practise the four terms in C1.1.2.'
    });
  }

  // ------------------------------------------------------------------ obsolescence sorter (C1.1.3)
  function initObsolescence(body) {
    W.sorter(body, {
      intro: 'Ask two questions of each story. Is the product still working? And who or what made it unwanted: the maker, wear, a new technology, fashion or the people around you? Then read which account of the triple bottom line takes the cost.',
      shuffle: true,
      categories: [
        { key: 'planned', label: 'Planned' },
        { key: 'functional', label: 'Functional' },
        { key: 'technological', label: 'Technological' },
        { key: 'style', label: 'Style' },
        { key: 'social', label: 'Social' }
      ],
      items: [
        { text: 'The zip on your school bag has split for the third time and will no longer close.', cat: 'functional', why: 'The bag has worn out and can no longer do its job. If the maker had chosen a weak zip on purpose so you would buy another, it would be planned. Cost: mainly planet, from the bag in landfill.' },
        { text: 'The glued-in battery in your earbuds fades after two years, and the company sells no replacement and the case cannot be opened.', cat: 'planned', why: 'The maker’s decision to seal the battery and withhold spares limits the life of the product. Intent is the difference from functional: wear alone would not make it planned. Cost: people pay again, and the planet gets e-waste.' },
        { text: 'Your wired headphones work perfectly, but your new phone has no headphone socket.', cat: 'technological', why: 'A newer technology has made a working product inferior or incompatible. Nothing has worn out and no one limited its life. Cost: planet, because sound products are discarded while still working.' },
        { text: 'Your jeans still fit and have no holes, but the leg shape is last year’s and you stop wearing them.', cat: 'style', why: 'Only fashion has changed, so the product looks dated. Performance, technology and your friends’ opinions are not involved. Cost: planet, from textile waste, and people, who spend again.' },
        { text: 'Your phone is fine and looks fine, but everyone at school upgrades and you feel awkward being the only one with the old one.', cat: 'social', why: 'The pressure comes from the people around you rather than from how the product looks (style) or performs (functional). Cost: people, who pay for status, and planet.' },
        { text: 'A printer refuses to print because a chip says the cartridge is empty, although there is still ink inside.', cat: 'planned', why: 'The limit was designed in so that you must buy a new cartridge, so it is deliberate rather than accidental. Cost: people pay for ink they do not use, and the cartridge becomes waste early.' },
        { text: 'Your old MP3 player works, but all your music is now streamed and the player cannot connect to the internet.', cat: 'technological', why: 'Streaming is a newer technology that makes the old player inferior. It is not broken (functional), not out of fashion (style) and nobody has limited it on purpose (planned).' },
        { text: 'You stop wearing a bag from a budget shop after classmates tease you about the brand.', cat: 'social', why: 'Changing social norms and expectations make the bag undesirable, even though it works. Style would be a bag that simply looks old; here it is the judgement of others that matters.' },
        { text: 'A company stops sending updates to a phone that still runs well, and its banking app will no longer install.', cat: 'planned', why: 'Withdrawing software support is a decision by the maker that ends the useful life of working hardware. That makes it planned. A battery that simply wears out would be functional.' },
        { text: 'The battery in your school laptop has worn down so far that it shuts off after twenty minutes off the mains.', cat: 'functional', why: 'Through ordinary wear it can no longer do its job well enough. This is functional obsolescence, and a replaceable battery would solve it, which is why design for repair matters.' }
      ],
      source: 'Invented examples to practise the five types in C1.1.3. The cost notes name the account of the triple bottom line most directly affected; real cases often affect more than one.'
    });
  }

  W.register('decision-spotter', 'Spot the decision', initDecision);
  W.register('standards-sorter', 'Standards, tests, misuse and recalls', initStandards);
  W.register('obsolescence-sorter', 'Obsolescence sorter', initObsolescence);
})();


/* ---- C1.2.js ---- */
/* C1.2 Inclusive design: who is excluded, the average trap, and four design strategies.
   All products and scenarios are invented examples written for this book. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, clear = W.clear, append = W.append;

  // ------------------------------------------------------------------ who is excluded? (C1.2.1)
  var FEATURES = [
    { text: 'The only way to order is a flat touchscreen: no buttons and no audio.',
      ex: { physical: 'Anyone who cannot make fine finger movements, from a user with a tremor to a user with a hand in a cast.',
            sensory: 'Blind users: a flat screen gives nothing to find by touch or by sound.', cognitive: null },
      alt: 'Add raised keys or a headphone socket with spoken menus, and keep the touchscreen.',
      also: 'Anyone with greasy hands or a noisy restaurant around them.' },
    { text: 'The menu is in small, light grey text on a white background.',
      ex: { physical: null, sensory: 'People with low vision, and everyone using the screen in bright light.',
            cognitive: 'People with dyslexia, for whom small low-contrast text is much harder to read.' },
      alt: 'Large, high-contrast text, with a button to make it larger still.',
      also: 'Anyone without their glasses, and every user in a hurry.' },
    { text: 'The screen is fixed so that its top row is 170 cm from the floor.',
      ex: { physical: 'Wheelchair users, children and short adults cannot reach the top rows.', sensory: null, cognitive: null },
      alt: 'Put the main controls within the reach of the smallest user, or let the screen tilt or lower.',
      also: 'Parents holding a child, and anyone carrying a tray.' },
    { text: 'Payment needs a four-digit PIN to be entered within ten seconds.',
      ex: { physical: 'Slow or shaky fingers can run out of time.', sensory: null,
            cognitive: 'People with memory or attention difficulties, and anyone who is stressed or distracted.' },
      alt: 'Remove the time limit, or offer payment by phone or at the counter.',
      also: 'A user who is chatting, or looking after a toddler.' },
    { text: 'The order is called only by a flashing green light.',
      ex: { physical: null, sensory: 'A blind user cannot see the light at all, and a user with low vision may miss a single small light.', cognitive: null },
      alt: 'Show an order number on screen and add a spoken or buzzer call as well as the light.',
      also: 'Anyone looking at their phone, or standing behind a crowd.' },
    { text: 'Ordering takes six screens, with no back button and no summary at the end.',
      ex: { physical: null, sensory: null,
            cognitive: 'People who lose track of a long sequence, or who make a mistake and cannot undo it.' },
      alt: 'Fewer steps, a visible progress bar, a back button and a final review screen.',
      also: 'Anyone ordering for a group of friends, or who changes their mind.' }
  ];
  var GROUPS = [['physical', 'Physical'], ['sensory', 'Sensory'], ['cognitive', 'Cognitive']];

  function initExcluded(body) {
    var group = 'physical';
    var seg = W.segmented('Kind of impairment', GROUPS, group, function (v) { group = v; seg.update(v); draw(); });
    var list = el('ol', { class: 'ie-list', style: 'list-style:none;margin:0;padding:0;display:grid;gap:0.6rem' });
    var tally = W.status('w-readout');
    append(body, [
      W.intro('A fast-food chain has installed a self-service ordering kiosk. Choose a kind of impairment and see which features shut those users out. Then reveal the inclusive alternative.'),
      el('div', { class: 'w-controls' }, seg), list, tally,
      W.source('An invented product, with features that match the three kinds of impairment in C1.2.1 (physical, sensory, cognitive).')
    ]);
    var open = {};
    function draw() {
      clear(list);
      var n = 0;
      FEATURES.forEach(function (f, i) {
        var why = f.ex[group];
        if (why) n++;
        var li = el('li', { class: 'ie-item' + (why ? ' is-excluded' : ''), style: 'padding:0.6rem 0.8rem;border-radius:8px;background:var(--surface-2);border-left:4px solid ' + (why ? 'var(--studied)' : 'var(--line)') }, [
          el('p', { class: 'ie-feature', style: 'margin:0 0 0.2rem;font-weight:600', text: f.text }),
          el('p', { class: 'ie-verdict', style: 'margin:0;font-size:0.9rem;color:' + (why ? 'var(--ink)' : 'var(--muted)'), text: why ? 'Excludes: ' + why : 'Not a barrier for this group (check the other two groups).' })
        ]);
        if (why) {
          var alt = el('p', { class: 'ie-alt', style: 'margin:0.4rem 0 0;font-size:0.9rem', hidden: !open[i] }, [el('strong', { text: 'More inclusive: ' }), f.alt + ' Who else benefits: ' + f.also]);
          var btn = el('button', { type: 'button', class: 'chip', text: open[i] ? 'Hide the alternative' : 'Show the alternative' });
          btn.addEventListener('click', function () {
            open[i] = !open[i]; alt.hidden = !open[i];
            btn.textContent = open[i] ? 'Hide the alternative' : 'Show the alternative';
          });
          li.appendChild(el('div', { class: 'ie-actions', style: 'margin-top:0.4rem' }, btn));
          li.appendChild(alt);
        }
        list.appendChild(li);
      });
      var label = group;
      tally.textContent = n + ' of ' + FEATURES.length + ' features exclude users with ' + label + ' impairments. ' +
        (n === 0 ? 'Try another kind.' : 'Look for the same feature under another heading: one change often removes several barriers.');
    }
    draw();
  }

  // ------------------------------------------------------------------ the average trap (C1.2.2)
  function initAverage(body) {
    W.matcher(body, {
      intro: 'The 50th percentile is the median of one measurement, and it is not a person. For each situation, choose the data that would give the best result.',
      shuffle: false,
      scenarios: [
        {
          prompt: 'A primary school (pupils aged 5 to 11) is buying hand basins. Which data should set the basin heights?',
          options: [
            { text: 'Reach data for each age band of the pupils, so that the basins suit the youngest and the oldest.', ok: true, why: 'The median child is a different figure at every age band, so a school of mixed ages needs data by age, usually with basins at more than one height.' },
            { text: 'The 50th percentile adult.', why: 'The adult median stands far above the reach of a five-year-old. Child dimensions are not a smaller copy of adult ones, so adult data cannot be scaled down.' },
            { text: 'The 50th percentile of one age, such as 8 years.', why: 'This fits some eight-year-olds and excludes most of the school, because the five-year-olds are too short and the eleven-year-olds have to stoop.' },
            { text: 'The mean of all the pupils’ heights.', why: 'The mean is the arithmetic average, not the same as the median, and it is still one number for a range of users. It has the same fault as any single target.' }
          ]
        },
        {
          prompt: 'A cycle shop sells only one frame size, designed so that it fits the median rider in height, arm reach and leg length. Why will it fit very few customers?',
          options: [
            { text: 'Nobody is at the median on every measurement at once, so a frame that is median on all of them matches almost no real rider.', ok: true, why: 'This is the lesson of the 1950 cockpit study. Someone of median height can easily have longer legs and shorter arms than the median, so a frame set to the median on every measurement matches almost nobody.' },
            { text: 'The median is always too small for adults.', why: 'The median is neither too big nor too small as a rule. The fault is treating one number as if it were a person.' },
            { text: 'Percentiles cannot be used for bicycles.', why: 'Percentiles work for any measured dimension. The fault is in using a single percentile for a product that must fit a range of bodies.' },
            { text: 'Riders will not buy frames they cannot customise.', why: 'This is about marketing. The question is about fit, and the fit fails because of how the dimensions combine.' }
          ]
        },
        {
          prompt: 'A lift control panel will be used by adults, children and wheelchair users. Which approach is most inclusive?',
          options: [
            { text: 'Place every button within the reach of the smallest user, including a seated one, and keep them large and well spaced.', ok: true, why: 'Designing for the extreme at the small end means that everyone taller can reach too. This is design for extremes, not for the middle.' },
            { text: 'Put the panel at the standing height of the 50th percentile adult.', why: 'The middle height is out of reach of seated users and of most children. The ends of the distribution are excluded by construction.' },
            { text: 'Fit a second, low panel for wheelchair users on the far wall.', why: 'That is an adapted add-on that separates users. A single well-placed panel that everyone can use is what a universally acceptable product asks for.' },
            { text: 'Use the mean standing height of passengers, since it is accurate.', why: 'A mean standing height ignores seated users completely and still gives only one target. Accuracy about the wrong group does not help.' }
          ]
        }
      ],
      source: 'Invented scenarios based on the argument in C1.2.2; the 1950 cockpit study is described in A1.1.'
    });
  }

  // ------------------------------------------------------------------ four strategies sorter (C1.2.3)
  function initStrategies(body) {
    W.sorter(body, {
      intro: 'Decide which approach each example shows. <strong>Design for extremes</strong> builds the product around the most demanding user so that the whole population benefits. <strong>Adjustability</strong> keeps the fixed parts for the main range and lets the user adapt the rest. <strong>Designing for the average</strong> aims at the middle. A <strong>separate adapted product</strong> sets the impaired user apart.',
      shuffle: true,
      categories: [
        { key: 'extremes', label: 'Design for extremes' },
        { key: 'adjust', label: 'Adjustability' },
        { key: 'average', label: 'For the average' },
        { key: 'separate', label: 'Separate product' }
      ],
      items: [
        { text: 'A lift announces every floor aloud and on its display, for all passengers.', cat: 'extremes', why: 'The feature began with an edge user, a passenger who cannot see the display, and now helps the middle too: the curb-cut effect. There is one product, and nothing has to be set.' },
        { text: 'Round door knobs in a school corridor are replaced with lever handles that a weak hand can push down.', cat: 'extremes', why: 'The handle was redesigned around the weakest grip and a single design now serves everyone. Nothing has to be set or chosen by the user.' },
        { text: 'A desk raises and lowers by a button, from child height to tall-adult height.', cat: 'adjust', why: 'The product changes to fit each user, which is adjustability. The difference from design for extremes is that the user has to set it, and a mechanism adds cost.' },
        { text: 'A phone lets you choose the text size, from small to very large.', cat: 'adjust', why: 'Normal-sized fixed parts, with a setting that reaches the extremes without burdening the majority, is the balanced way to include everybody.' },
        { text: 'Thirty chairs of the same height are bought for a class of 11- to 16-year-olds, chosen to suit the middle of the group.', cat: 'average', why: 'A single median is a statistic and not a user. The smallest have dangling feet and the tallest cramped knees: the ends of the distribution are excluded by construction.' },
        { text: 'A cinema sets every seat width to fit the average adult hip.', cat: 'average', why: 'Fitting the median squeezes everyone larger than the middle. A clearance dimension such as seat width needs the 95th percentile, not the 50th.' },
        { text: 'A building has a step-free entrance for wheelchairs round the back, beside the bins.', cat: 'separate', why: 'The user can get in, but apart from everyone else, so in this book\'s terms it is accessible without being inclusive. A universally acceptable product is one that all would choose to use.' },
        { text: 'A phone with huge buttons, sold only in specialist shops and styled to look like a medical device.', cat: 'separate', why: 'It can be used, but nobody else would want it and nobody wants to be seen with it. Inclusive design aims at one mainstream product that works for all.' }
      ],
      source: 'Invented examples. A lift that announces its floors and lever handles are the kind of curb-cut effect described in C1.2.3.'
    });
  }

  W.register('who-excluded', 'Who is excluded?', initExcluded);
  W.register('average-trap', 'The average trap', initAverage);
  W.register('strategy-sorter', 'Which strategy?', initStrategies);
})();


/* ---- C1.3.js ---- */
/* C1.3 Beyond usability: the four pleasures, the three ACT stages, and where a product loses its user.
   All products and scenarios are invented examples written for this book. */
(function () {
  'use strict';
  var W = window.DTW;

  // ------------------------------------------------------------------ four-pleasure sorter (C1.3.1)
  function initPleasure(body) {
    W.sorter(body, {
      intro: 'Each feature gives the user one main pleasure. Ask where the pleasure comes from: the <strong>body and senses</strong> (physio), <strong>other people</strong> (socio), <strong>the mind</strong> (psycho) or <strong>values and ideas</strong> (ideo).',
      shuffle: true,
      categories: [
        { key: 'physio', label: 'Physio' },
        { key: 'socio', label: 'Socio' },
        { key: 'psycho', label: 'Psycho' },
        { key: 'ideo', label: 'Ideo' }
      ],
      items: [
        { text: 'A laptop lid that lifts with one finger and closes with a quiet, soft thud.', cat: 'physio', why: 'The pleasure comes through touch, movement and sound, which are the body and the senses. Nothing here is about people, learning or values.' },
        { text: 'A running app that posts your route and time to your club’s group chat.', cat: 'socio', why: 'The pleasure comes from sharing and belonging to a group. The route data itself would be psycho if the point were beating your own best time.' },
        { text: 'A language app that sets harder questions as you improve and shows a 30-day streak.', cat: 'psycho', why: 'Challenge, mastery and reward are pleasures of the mind. The group is not involved and no sense is being pleased; the user is being rewarded for learning.' },
        { text: 'A trainer made from recycled ocean plastic, with the story of where it was collected printed on the box.', cat: 'ideo', why: 'The appeal is that the product agrees with the buyer’s values about waste. A material that simply feels nice would be physio; here the meaning is what matters.' },
        { text: 'A school hoodie with the team crest that makes the wearer feel part of the squad.', cat: 'socio', why: 'It marks membership of a group. Warmth and softness would be physio, but the reason people want the crest is belonging.' },
        { text: 'A game controller that rumbles in your palms when your car hits gravel.', cat: 'physio', why: 'Haptic feedback is a sensation in the hands, so it is a pleasure of the body and senses. It is not about mastery, even though it also gives information.' },
        { text: 'A puzzle box that takes several tries to open and clicks when you work out the sequence.', cat: 'psycho', why: 'The click is a physio detail, but the main pleasure is solving the puzzle. Ask what the user would miss most if it were removed: here, the challenge.' },
        { text: 'A handmade ceramic mug with an uneven glaze, chosen because it says something about how the owner wants to live.', cat: 'ideo', why: 'The owner values what the object stands for: craft, slowness, taste. A designer would check whether the meaning is real, because ideo-pleasure depends on the buyer’s own values.' }
      ],
      source: 'Invented examples. The four pleasures are Patrick Jordan’s, as described in C1.3.1.'
    });
  }

  // ------------------------------------------------------------------ ACT stage sorter (C1.3.2)
  function initActSorter(body) {
    W.sorter(body, {
      intro: 'A pair of wireless earbuds builds a relationship in three stages. For each feature decide whether it works at <strong>attract</strong> (desirability), <strong>converse</strong> (usability) or <strong>transact</strong> (usefulness).',
      shuffle: true,
      categories: [
        { key: 'attract', label: 'Attract' },
        { key: 'converse', label: 'Converse' },
        { key: 'transact', label: 'Transact' }
      ],
      items: [
        { text: 'The case has a matt finish and a soft colour range that make you pick it up in the shop.', cat: 'attract', why: 'It works before the user knows what the product does: a visceral reaction to form, colour and finish. This is desirability.' },
        { text: 'When you open the lid, the earbuds connect at once and a short chime confirms it.', cat: 'converse', why: 'The product is answering the user’s action with clear feedback, which is the exchange of the converse stage. The pleasure is confidence, and the goal is usability.' },
        { text: 'The first time you tap an earbud, a plain-language message explains what each tap does.', cat: 'converse', why: 'It teaches the user while they are using the product, so it belongs to converse. An error or a mystery here would break the exchange.' },
        { text: 'The app builds a hearing profile that tunes the sound to your ears and grows richer over months, a reason to keep these earbuds rather than start again.', cat: 'transact', why: 'It adds value that grows with use, a lasting reason to keep the earbuds. That is usefulness, the goal of the transact stage.' },
        { text: 'The box opens with a satisfying slide and the earbuds sit in the case like jewellery.', cat: 'attract', why: 'This is part of the first encounter, an impression of quality formed before any real use. Tidy packaging cannot rescue a bad conversation later, but it does attract.' },
        { text: 'You can replace the ear tips and the battery cheaply, so you keep them for years.', cat: 'transact', why: 'It gives a lasting reason to keep the product and to trust the brand, which is usefulness over time. The stage is about commitment, not first impressions.' }
      ],
      source: 'Invented product. Stage names and goals are from the ACT model (Van Gorp and Adams), as described in C1.3.2.'
    });
  }

  // ------------------------------------------------------------------ where does the relationship break? (C1.3.2)
  function initBreakpoint(body) {
    W.matcher(body, {
      intro: 'The ACT model shows <em>where</em> a relationship fails. For each product, name the stage at which it loses its user.',
      shuffle: false,
      scenarios: [
        { prompt: 'A smart water bottle looks great and sells out in the shop. At home, the app takes ten minutes to pair and half the owners never connect it.',
          options: [
            { text: 'Attract', why: 'It did attract: it sold out. A failure at this stage would mean that nobody picked it up.' },
            { text: 'Converse', ok: true, why: 'The product won the buyer, then the exchange broke. Slow pairing is a usability failure, so the user feels frustration instead of confidence.' },
            { text: 'Transact', why: 'Transact is about lasting value. Half the owners never got far enough to judge the value, because the exchange failed first.' },
            { text: 'None, the product is fine', why: 'Half the owners never use it properly, so something has clearly broken.' }
          ] },
        { prompt: 'A free budgeting app is quick and clear, and reviewers like using it, but its icon is a plain grey square and few people ever open it.',
          options: [
            { text: 'Attract', ok: true, why: 'People never reach the product, so the first stage fails. Good usability cannot help when nobody wants to find out more.' },
            { text: 'Converse', why: 'The exchange is good: reviewers who used it liked it. The problem is that almost no one starts it.' },
            { text: 'Transact', why: 'Transact comes after use, and hardly anyone has tried it, so users cannot yet judge its lasting value.' },
            { text: 'None, the product is fine', why: 'Few people open it, which is a failure however easy it is to use.' }
          ] },
        { prompt: 'A phone case lights up when a message arrives. It is easy to fit and fun to look at, but after a fortnight most owners put it in a drawer because it adds nothing to their day.',
          options: [
            { text: 'Attract', why: 'It looked fun and people bought it, so the first stage worked.' },
            { text: 'Converse', why: 'It is easy to fit and use, so there is no problem in the exchange between user and product.' },
            { text: 'Transact', ok: true, why: 'It attracted and was easy to use, but it never became useful, so it earned no attachment or loyalty. It remains a novelty.' },
            { text: 'None, the product is fine', why: 'It ends up in a drawer after two weeks, so its value did not last.' }
          ] },
        { prompt: 'A hearing aid is styled like a medical appliance in beige plastic, and many people who could benefit refuse even to try one.',
          options: [
            { text: 'Attract', ok: true, why: 'The form says "this is not for you" at first sight, so users are lost before they try it. An inclusive design aims to attract everyone who might benefit.' },
            { text: 'Converse', why: 'People refuse to try it, so the exchange never begins. The failure is in the first impression.' },
            { text: 'Transact', why: 'Transact follows use. Here the refusal comes before any use, so there is no experience to judge.' },
            { text: 'None, the product is fine', why: 'People who need the product refuse it, which is a design failure that also excludes them.' }
          ] }
      ],
      source: 'Invented examples to practise the ACT model; the hearing-aid case follows the discussion of ACT and inclusive design in C1.3.2.'
    });
  }

  W.register('pleasure-sorter', 'Which pleasure?', initPleasure);
  W.register('act-sorter', 'ACT stage sorter', initActSorter);
  W.register('act-breakpoint', 'Where does it break?', initBreakpoint);
})();


/* ---- C2.1.js ---- */
/* C2.1 Design for sustainability: waste, pollution or energy; Datchefski scorer; triple-bottom-line trade-off.
   All products, scores and prices are invented example values written for this book; none is a measurement. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, fmt = W.fmt;

  // ------------------------------------------------------------------ waste, pollution or energy? (C2.1.1)
  function initIssues(body) {
    W.sorter(body, {
      intro: 'The syllabus names three issues for sustainable design decisions. Ask what the decision stops: <strong>waste</strong> (material or energy leaving the life cycle unused), <strong>pollution</strong> (a harmful substance released into air, water or soil) or <strong>energy consumption</strong> (how much energy is needed to make or use the product).',
      shuffle: true,
      categories: [
        { key: 'waste', label: 'Waste' },
        { key: 'pollution', label: 'Pollution' },
        { key: 'energy', label: 'Energy consumption' }
      ],
      items: [
        { text: 'A company sells earbuds in one cardboard sleeve instead of a plastic tray, a film wrap and a box.', cat: 'waste', why: 'Less material is made and thrown away. Nothing harmful is released and no energy is saved directly, so the issue is waste.' },
        { text: 'A skateboard maker swaps a solvent-based lacquer for a water-based one.', cat: 'pollution', why: 'Solvent vapour is a harmful release to the air during application and drying. The change removes that source, which is pollution. The amount of lacquer used is the same.' },
        { text: 'A speaker’s standby power is cut from 2 W to 0.1 W.', cat: 'energy', why: 'The decision changes how much electricity the product draws while it is owned. Because standby runs all day, it is energy consumption in use.' },
        { text: 'A T-shirt maker nests the pattern pieces tightly so that less fabric is cut away as offcuts.', cat: 'waste', why: 'The offcuts are material that never becomes a product. Smarter nesting keeps more of the fabric in the product, which cuts waste at manufacture.' },
        { text: 'A dye works adds a closed loop so that no coloured water runs into the river.', cat: 'pollution', why: 'The loop stops dye being released into water, which is pollution. Recycling the water also saves some, but the harmful release is the point.' },
        { text: 'A lamp gives the same light from a 9 W LED instead of a 60 W filament bulb.', cat: 'energy', why: 'The same task needs much less power. Over the life of the lamp the saving is in energy consumption, not in material or release.' },
        { text: 'A laptop uses screws instead of glue, so that parts can be separated and recycled.', cat: 'waste', why: 'Separable parts can be repaired and recycled instead of the whole product being discarded. It is a design-for-disassembly strategy against waste.' },
        { text: 'A circuit board uses lead-free solder, so that nothing toxic leaches out when it is landfilled.', cat: 'pollution', why: 'A toxic material no longer reaches the soil and water. The board still exists and is still thrown away, so the gain is less pollution, not less waste.' },
        { text: 'A washing machine heats less water for each wash while still cleaning clothes.', cat: 'energy', why: 'Heating water takes most of the electricity in a wash, so using less lowers energy consumption in use for every cycle.' }
      ],
      source: 'Invented examples to practise the three issues named in C2.1.1.'
    });
  }

  // ------------------------------------------------------------------ Datchefski scorer (C2.1.2)
  var PRINCIPLES = [
    { key: 'cyclic', label: 'Cyclic', guide: 'create no waste', ask: 'Can every material go back into a loop, composted or recycled?' },
    { key: 'solar', label: 'Solar', guide: 'use clean energy', ask: 'Is the energy to make it and to run it renewable?' },
    { key: 'safe', label: 'Safe', guide: 'cause no harm', ask: 'Does anything toxic reach air, water, land or people?' },
    { key: 'efficient', label: 'Efficient', guide: 'use the least amount of energy and materials as possible', ask: 'Is there more material, energy or water than the job needs?' },
    { key: 'social', label: 'Social', guide: 'support basic human rights', ask: 'Were people treated fairly, safely and paid properly?' }
  ];

  function initScorer(body) {
    W.sliderChart(body, {
      intro: 'Score a product from 0 (fails badly) to 10 (fully meets) on each of Datchefski’s five principles. The shape shows where it is weak. Start from an example, then change the sliders as the evidence changes.',
      ariaLabel: 'Five-sided chart of the scores for cyclic, solar, safe, efficient and social',
      controlsFirst: true,
      height: function (w) { return Math.round(Math.min(w * 0.7, 300)); },
      params: PRINCIPLES.map(function (p) {
        return { key: p.key, label: p.label + ' (' + p.guide + ')', min: 0, max: 10, step: 1, value: 5 };
      }),
      presets: [
        { label: 'Disposable razor', values: { cyclic: 1, solar: 2, safe: 4, efficient: 2, social: 5 } },
        { label: 'Refillable steel bottle', values: { cyclic: 7, solar: 5, safe: 8, efficient: 7, social: 6 } },
        { label: 'Solar garden light in mixed plastic', values: { cyclic: 2, solar: 9, safe: 5, efficient: 5, social: 4 } },
        { label: 'Compostable cup, poorly paid makers', values: { cyclic: 9, solar: 3, safe: 8, efficient: 6, social: 2 } }
      ],
      draw: function (root, v, h) {
        var cx = h.w / 2, cy = h.h / 2 + 4, R = Math.min(h.w * 0.27, h.h * 0.33);
        var pt = function (i, f) { var a = (-90 + 72 * i) * Math.PI / 180; return [cx + R * f * Math.cos(a), cy + R * f * Math.sin(a)]; };
        var ring = function (f) { return PRINCIPLES.map(function (_, i) { return pt(i, f).map(function (n) { return n.toFixed(1); }).join(','); }).join(' '); };
        var low = Math.min.apply(null, PRINCIPLES.map(function (p) { return v[p.key]; }));
        [1, 0.5].forEach(function (f) { root.appendChild(svg('polygon', { points: ring(f), class: 'w-line-soft' })); });
        PRINCIPLES.forEach(function (_, i) { var q = pt(i, 1); root.appendChild(svg('line', { x1: cx, y1: cy, x2: q[0], y2: q[1], class: 'w-line-soft' })); });
        var data = PRINCIPLES.map(function (p, i) { return pt(i, Math.max(v[p.key], 0.4) / 10).map(function (n) { return n.toFixed(1); }).join(','); }).join(' ');
        root.appendChild(svg('polygon', { points: data, class: 'w-fill-accent' }));
        PRINCIPLES.forEach(function (p, i) {
          var q = pt(i, Math.max(v[p.key], 0.4) / 10), o = pt(i, 1.0);
          root.appendChild(svg('circle', { cx: q[0], cy: q[1], r: v[p.key] === low ? 6 : 4, class: v[p.key] === low ? 'w-solid-warm' : 'w-solid-accent' }));
          var lx = cx + (o[0] - cx) * 1.28, ly = cy + (o[1] - cy) * 1.2 + 4;
          W.text(root, lx, ly, p.label + ' ' + v[p.key], v[p.key] === low ? 'w-text' : 'w-text-small', 'middle');
        });
      },
      readout: function (v) {
        var total = 0, weakest = PRINCIPLES[0], low = 11, tied = [];
        PRINCIPLES.forEach(function (p) { total += v[p.key]; if (v[p.key] < low) { low = v[p.key]; weakest = p; } });
        PRINCIPLES.forEach(function (p) { if (v[p.key] === low) tied.push(p.label); });
        return '<p class="w-formula">' + PRINCIPLES.map(function (p) { return v[p.key]; }).join(' + ') + ' = ' + total + ' out of 50</p>' +
          (tied.length === PRINCIPLES.length ?
            '<p class="w-result"><span class="w-result-label">Weakest principle:</span> <strong>none, all five tie (' + low + ')</strong></p><p class="w-result-note">With equal scores the tool cannot pick a weakness. Give evidence for each score, then decide which principle matters most for this product.</p>' :
            '<p class="w-result"><span class="w-result-label">' + (tied.length > 1 ? 'Weakest (joint):' : 'Weakest principle:') + '</span> <strong>' + tied.join(', ') + ' (' + low + ')</strong></p>' +
            '<p class="w-result-note">Guide wording: ' + PRINCIPLES.filter(function (p) { return v[p.key] === low; }).map(function (p) { return p.label + ', “' + p.guide + '”'; }).join('; ') + '. Ask of the product: ' + PRINCIPLES.filter(function (p) { return v[p.key] === low; }).map(function (p) { return p.ask; }).join(' ') + ' An analysis ends by naming that weakness and the change that would fix it.</p>');
      },
      source: 'The five principles are Datchefski’s, in the wording of the IB guide. The scores in the presets are example values chosen to show the tool, not measurements; when you analyse a real product, give evidence for every score.'
    });
  }

  // ------------------------------------------------------------------ triple bottom line trade-off (C2.1.3 and C2.1.4)
  // Example model of a pair of canvas trainers. All figures are invented example values.
  var BASE_PRICE = 40, BASE_SALES = 10000, ELASTICITY = 3, LIVING_WAGE = 6, HOURS = 1.5, OTHER_COST = 12;
  function model(v) {
    var materials = 8 + 0.04 * v.recycled, labour = v.wage * HOURS, cost = materials + labour + OTHER_COST;
    var margin = v.price - cost, sales = BASE_SALES * Math.pow(BASE_PRICE / v.price, ELASTICITY);
    var profit = margin * sales;
    return {
      materials: materials, labour: labour, cost: cost, margin: margin, sales: sales, profit: profit,
      people: Math.max(0, Math.min(10, (v.wage - 1) / (LIVING_WAGE - 1) * 10)),
      planet: v.recycled / 10,
      money: Math.max(0, Math.min(10, profit / 160000 * 10))
    };
  }

  function initTrade(body) {
    W.sliderChart(body, {
      intro: 'You are pricing a pair of canvas trainers. Choose how much <strong>recycled material</strong> goes in, what the <strong>factory workers are paid</strong> and the <strong>price</strong> you charge. The three bars show the people, planet and profit accounts, each scored from 0 to 10, and the readout names the conflicts. All numbers are invented example values.',
      ariaLabel: 'Three bars scoring people, planet and profit for the chosen decisions',
      controlsFirst: true,
      height: 150,
      params: [
        { key: 'recycled', label: 'Recycled material in the upper', unit: '%', min: 0, max: 100, step: 5, value: 20 },
        { key: 'wage', label: 'Wage paid to sewing workers (£ per hour)', min: 1, max: 8, step: 0.5, value: 2, dp: 1 },
        { key: 'price', label: 'Price the maker receives per pair (£)', min: 25, max: 70, step: 1, value: 40 }
      ],
      presets: [
        { label: 'Cheapest', values: { recycled: 0, wage: 1, price: 40 } },
        { label: 'Planet first', values: { recycled: 100, wage: 2, price: 40 } },
        { label: 'People first', values: { recycled: 20, wage: 6, price: 40 } },
        { label: 'Everything, same price', values: { recycled: 100, wage: 6, price: 40 } },
        { label: 'A compromise', values: { recycled: 60, wage: 5, price: 45 } }
      ],
      draw: function (root, v, h) {
        var m = model(v), rows = [['People', m.people], ['Planet', m.planet], ['Profit', m.money]];
        var x0 = 70, x1 = h.w - 40;
        rows.forEach(function (r, i) {
          var y = 18 + i * 44;
          W.text(root, x0 - 10, y + 17, r[0], 'w-text', 'end');
          root.appendChild(svg('rect', { x: x0, y: y, width: x1 - x0, height: 26, rx: 4, class: 'w-line-soft' }));
          root.appendChild(svg('rect', { x: x0, y: y, width: Math.max(2, (x1 - x0) * r[1] / 10), height: 26, rx: 4, class: r[1] >= 6 ? 'w-fill-good' : (r[1] >= 4 ? 'w-fill-warm' : 'w-fill-bad') }));
          W.text(root, x1 + 8, y + 18, fmt(r[1], 1), 'w-text', 'start');
        });
      },
      readout: function (v) {
        var m = model(v), out = '';
        out += '<p class="w-formula">Cost per pair = £' + fmt(m.materials, 2) + ' materials + £' + fmt(m.labour, 2) + ' labour (£' + fmt(v.wage, 1) + ' × ' + HOURS + ' h) + £' + OTHER_COST + ' other = £' + fmt(m.cost, 2) + '</p>';
        out += '<p class="w-formula">Profit = margin × pairs sold = £' + fmt(m.margin, 2) + ' × ' + fmt(m.sales) + ' = £' + fmt(m.profit) + '</p>';
        var notes = [];
        if (m.people >= 8 && m.money < 6) notes.push('<strong>People against profit.</strong> A living wage adds £' + fmt((LIVING_WAGE - 1) * HOURS, 2) + ' per pair compared with £1 an hour, and that comes out of the margin.');
        if (m.planet >= 8 && m.money < 6) notes.push('<strong>Planet against profit.</strong> Recycled material adds up to £4 per pair, which lowers the margin.');
        if (v.price > 50 && m.money < 6) notes.push('<strong>Price against sales.</strong> A higher price raises the margin on each pair but the pairs sold fall, which can lower total profit.');
        if (m.people >= 8 && m.planet < 4) notes.push('<strong>People ahead of planet.</strong> The wage is at or near the living wage, but the recycled share is low, so the planet bar lags. Recycled material costs up to £4 per pair, so raising it takes margin from the same budget.');
        if (m.money >= 8 && (m.people < 4 || m.planet < 4)) notes.push('<strong>Profit is high only because another account is low.</strong> Ask who is paying the cost, and whether it can last.');
        if (m.people >= 6 && m.planet >= 6 && m.money >= 6) notes.push('<strong>All three accounts score 6 or more.</strong> That is the sustainable zone, reached by a compromise where each account gave something up.');
        if (!notes.length) notes.push('No sharp conflict at this setting. Try a preset, and notice which bar drops when another rises.');
        return out + notes.map(function (n) { return '<p class="w-result-note">' + n + '</p>'; }).join('');
      },
      source: 'A model with invented example values: materials £8 plus £4 at 100% recycled; 1.5 working hours per pair; £12 other costs; a living wage of £6 an hour; 10,000 pairs sold at £40, with sales falling as the price rises (a price elasticity of 3, so a 10% price rise loses about 25% of sales). Scores: people from the wage, planet from the recycled share, profit as £160,000 = 10.'
    });
  }

  W.register('issue-sorter', 'Waste, pollution or energy?', initIssues);
  W.register('datchefski-scorer', 'Datchefski scorer', initScorer);
  W.register('tbl-tradeoff', 'Triple bottom line trade-off', initTrade);
})();


/* ---- C2.2.js ---- */
/* C2.2 Design for a circular economy: close the loop, and sort the energy sources. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear, fmt = W.fmt;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ close the loop
  // An illustrative model of one product's flows. All the factors below are example values chosen to show
  // direction, not measurements of any real product.
  var STRATS = [
    { key: 'longevity', label: 'Design for longevity', note: 'lasts longer, so less material is used per year of service' },
    { key: 'upgrade', label: 'Design for upgradability', note: 'modules are swapped, so the whole product is kept' },
    { key: 'demat', label: 'Dematerialisation', note: 'less material in every unit' },
    { key: 'disassembly', label: 'Design for disassembly', note: 'parts and materials can be separated' },
    { key: 'takeback', label: 'Take-back scheme', note: 'the maker collects the product at end of life' }
  ];

  function model(on) {
    var input = 100;                      // index: materials needed for one linear product life
    if (on.longevity) input *= 0.6;
    if (on.upgrade) input *= 0.85;
    if (on.demat) input *= 0.75;
    var recovered = 0;                    // share of the end-of-life material that returns to use
    if (on.disassembly && on.takeback) recovered = 0.8;
    else if (on.takeback) recovered = 0.3;          // collected, but shredded: only some materials recovered
    // disassembly without take-back recovers nothing: nobody collects the product
    var virgin = input * (1 - recovered);
    var waste = input * (1 - recovered);
    return { input: input, recovered: recovered, virgin: virgin, waste: waste };
  }

  function initLoop(body) {
    var on = { longevity: false, upgrade: false, demat: false, disassembly: false, takeback: false };
    var chart = el('div', { class: 'w-chart' });
    var readout = W.status('w-readout');
    var buttons = el('div', { class: 'w-presets' });
    var btns = {};
    STRATS.forEach(function (s) {
      var b = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', text: s.label });
      b.addEventListener('click', function () { on[s.key] = !on[s.key]; draw(); });
      btns[s.key] = b; buttons.appendChild(b);
    });
    var reset = el('button', { type: 'button', class: 'btn-quiet', text: 'Switch all off', on: { click: function () {
      Object.keys(on).forEach(function (k) { on[k] = false; }); draw(); } } });
    append(body, [
      el('p', { class: 'w-intro', text: 'This is a product’s life drawn as a line: take, make, use, dispose. Switch on the design strategies one at a time and watch the line bend. The numbers are an index where 100 is the linear product, and the factors behind them are example values chosen to show direction, not measurements.' }),
      buttons, chart, readout, el('div', { class: 'w-actions' }, reset),
      el('p', { class: 'w-source', text: 'Illustrative model. Example factors: longevity × 0.6, upgradability × 0.85, dematerialisation × 0.75 on material input; recovery 80% with disassembly and take-back together, 30% with take-back alone (the product is shredded), 0% with disassembly alone (nobody collects it).' })
    ]);

    function draw() {
      var m = model(on);
      STRATS.forEach(function (s) {
        var p = on[s.key];
        btns[s.key].setAttribute('aria-pressed', p ? 'true' : 'false');
        btns[s.key].classList.toggle('is-right', p);
      });
      var width = Math.max(320, Math.min(560, chart.clientWidth || 560)), H = 205;
      var root = svg('svg', { viewBox: '0 0 ' + width + ' ' + H, class: 'w-svg', role: 'img',
        'aria-label': 'The product life as a flow. Material index in ' + fmt(m.input) + ', waste to landfill ' + fmt(m.waste) + '.' });
      var nodes = ['Take', 'Make', 'Use', 'Dispose'];
      var bw = Math.min(92, (width - 40) / 4 - 8), gap = (width - 20 - bw * 4) / 3, y = 76, h = 40;
      var X = function (i) { return 10 + i * (bw + gap); };
      // flow thickness follows the material index
      var thick = function (v) { return Math.max(2, v / 100 * 12); };
      nodes.forEach(function (n, i) {
        var cls = (n === 'Use' && on.longevity) ? 'w-fill-good' : (n === 'Dispose' ? 'w-fill-warm' : 'w-fill');
        root.appendChild(svg('rect', { x: X(i), y: y, width: bw, height: h, rx: 6, class: cls }));
        W.text(root, X(i) + bw / 2, y + 25, n, 'w-text', 'middle');
        if (i < 3) root.appendChild(svg('line', { x1: X(i) + bw + 2, x2: X(i + 1) - 2, y1: y + h / 2, y2: y + h / 2, class: 'w-line', 'stroke-width': thick(m.input) }));
      });
      W.text(root, X(0) + bw / 2, y - 8, 'index ' + fmt(m.input), 'w-text-small', 'middle');
      if (on.longevity) W.text(root, X(2) + bw / 2, y + h + 16, 'lasts longer', 'w-text-small', 'middle');
      if (on.demat) W.text(root, X(1) + bw / 2, y + h + 16, 'less material', 'w-text-small', 'middle');
      // upgrade loop above Use
      if (on.upgrade) {
        var ux = X(2) + bw / 2;
        root.appendChild(svg('path', { d: 'M ' + (ux - 14) + ' ' + y + ' C ' + (ux - 30) + ' ' + (y - 40) + ', ' + (ux + 30) + ' ' + (y - 40) + ', ' + (ux + 14) + ' ' + (y - 2), class: 'w-line-accent', fill: 'none' }));
        W.text(root, ux, y - 48, 'swap a module', 'w-text-small', 'middle');
      }
      // waste out of Dispose
      var wx = X(3) + bw * 0.78;
      root.appendChild(svg('line', { x1: wx, x2: wx, y1: y + h + 2, y2: y + h + 60, class: 'w-line-warm', 'stroke-width': thick(m.waste) }));
      W.text(root, width - 8, y + h + 78, 'to landfill: ' + fmt(m.waste), 'w-text-small', 'end');
      // recovery loop back from Dispose to Make (solid) or dashed hint
      var loopY = y + h + 40;
      if (m.recovered > 0) {
        var x1 = X(3) + bw * 0.25, x2 = X(1) + bw / 2;
        root.appendChild(svg('path', { d: 'M ' + x1 + ' ' + (y + h + 2) + ' L ' + x1 + ' ' + loopY + ' L ' + x2 + ' ' + loopY + ' L ' + x2 + ' ' + (y + h + 4),
          class: 'w-line-accent', fill: 'none', 'stroke-width': Math.max(2, m.recovered * 6) }));
        W.text(root, (x1 + x2) / 2, loopY + 16, 'recovered ' + fmt(m.recovered * 100) + '% of material', 'w-text-small', 'middle');
      } else if (on.disassembly || on.takeback) {
        var xa = X(3) + bw * 0.25, xb = X(1) + bw / 2;
        root.appendChild(svg('path', { d: 'M ' + xa + ' ' + (y + h + 2) + ' L ' + xa + ' ' + loopY + ' L ' + xb + ' ' + loopY + ' L ' + xb + ' ' + (y + h + 4),
          class: 'w-line-soft', fill: 'none', 'stroke-dasharray': '5 4' }));
        W.text(root, (xa + xb) / 2, loopY + 16, 'loop open', 'w-text-small', 'middle');
      }
      clear(chart); chart.appendChild(root);

      clear(readout);
      var msg;
      if (on.disassembly && !on.takeback) msg = 'The product can be taken apart, but nobody collects it, so the materials still end up in landfill. Disassembly needs a route back.';
      else if (on.takeback && !on.disassembly) msg = 'The product comes back, but it is hard to separate, so it is shredded and only part of the material is recovered. Add disassembly to close the loop.';
      else if (on.takeback && on.disassembly) msg = 'The loop closes: the product is collected, taken apart and its materials return to Make.';
      else if (on.longevity || on.upgrade || on.demat) msg = 'The line is slower and thinner, but it is still a line. Less goes in and less comes out, but everything that goes in is still thrown away.';
      else msg = 'A linear product: every unit takes fresh material and ends in landfill.';
      append(readout, [
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Material taken from the ground:' }), el('strong', { text: ' ' + fmt(m.virgin) })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Waste sent to landfill:' }), el('strong', { text: ' ' + fmt(m.waste) })]),
        el('p', { class: 'w-result-note', text: msg })
      ]);
    }
    draw();
    var lastW = chart.clientWidth, timer = null;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (chart.clientWidth !== lastW) { lastW = chart.clientWidth; draw(); } }, 150);
    });
  }

  // ------------------------------------------------------------------ energy source sorter
  function initEnergy(body) {
    W.sorter(body, {
      shuffle: true,
      intro: 'Sort each energy source. Then think about why a circular economy cannot run on the non-renewable ones: every loop in it uses energy.',
      categories: [
        { key: 'renew', label: 'Renewable' },
        { key: 'managed', label: 'Renewable only if managed' },
        { key: 'non', label: 'Non-renewable' }
      ],
      items: [
        { text: 'Solar photovoltaic panels', cat: 'renew', why: 'Sunlight arrives whatever we do with it, so use does not deplete it.' },
        { text: 'Wind turbines', cat: 'renew', why: 'Moving air is driven by the sun and the planet’s rotation and is replenished continually.' },
        { text: 'Hydroelectric dam', cat: 'managed', why: 'The water cycle refills the reservoir, but only if the dam is managed so it is not drawn down faster than it refills. Flooded land is a further cost.' },
        { text: 'Tidal barrage', cat: 'renew', why: 'Tides are caused by the Moon and Sun and will keep coming. The limit is cost and effect on estuaries.' },
        { text: 'Wave energy converter', cat: 'renew', why: 'Waves are driven by wind and are replenished as fast as they are used.' },
        { text: 'Geothermal well', cat: 'managed', why: 'Heat from deep underground is renewed from within the Earth, but a well that draws heat faster than it is renewed runs down, so it needs careful management.' },
        { text: 'Wood from a forest that is replanted as fast as it is cut', cat: 'managed', why: 'Biomass is renewable only if regrown as fast as it is harvested. Cut faster, and it is used up.' },
        { text: 'Crops grown as fuel on land that could grow food', cat: 'managed', why: 'The crop regrows, so it is biomass. Whether it is a sound renewable source depends on management, because the land and water may be needed for food.' },
        { text: 'Coal', cat: 'non', why: 'Formed over millions of years, so it cannot be replaced on a human timescale.' },
        { text: 'Crude oil and petrol', cat: 'non', why: 'A fossil fuel in a fixed quantity. Burning it also adds carbon dioxide to the air.' },
        { text: 'Nuclear fission (uranium)', cat: 'non', why: 'Uranium is mined in a fixed quantity and cannot be replaced on a human timescale, so the fuel is non-renewable, although a working reactor burns no fossil fuel.' },
        { text: 'Natural gas', cat: 'non', why: 'A fossil fuel, formed over geological time and not replaced as fast as it is used.' }
      ],
      source: 'Classification used in this chapter (the guide asks students to identify renewable sources but gives no list): solar, wind, tidal and wave are renewable; hydroelectric, geothermal and biomass are renewable only if managed (the course textbook, 2025, treats geothermal, plantation timber and water this way); the non-renewable sources are the fossil fuels (coal, oil and natural gas) and uranium.'
    });
  }

  W.register('close-the-loop', 'Close the loop', initLoop);
  W.register('energy-sorter', 'Energy source sorter', initEnergy);
})();


/* ---- C3.1.js ---- */
/* C3.1 Product analysis and evaluation: SWOT builder, read the test data, constructive discontent. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, clear = W.clear, fmt = W.fmt;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ SWOT builder
  // TravelBoil is an invented product used for practice. Its details are example values.
  function initSwot(body) {
    W.sorter(body, {
      shuffle: true,
      intro: '<strong>The brief.</strong> TravelBoil is an invented 500 ml foldable electric kettle for people who travel with hand luggage only. It has a silicone body, a heating base and a dual-voltage plug. Sort each statement into the right box of its SWOT grid. Remember the test: could the designer fix it by changing the product? If so, it is internal.',
      categories: [
        { key: 'S', label: 'Strength' },
        { key: 'W', label: 'Weakness' },
        { key: 'O', label: 'Opportunity' },
        { key: 'T', label: 'Threat' }
      ],
      items: [
        { text: 'It boils 500 ml in 3 minutes when tested.', cat: 'S', why: 'A measured property of the product itself that works in its favour, so an internal strength.' },
        { text: 'It folds down to 4 cm thick and fits in a suitcase.', cat: 'S', why: 'An internal feature of the product that meets the user’s need to pack light.' },
        { text: 'The silicone body stays cool enough to hold when full.', cat: 'S', why: 'A property of the material and design that makes it safer, so internal and helpful.' },
        { text: 'The voltage switch is stiff and hard to turn with one hand.', cat: 'W', why: 'A usability fault in the product itself, and the designer can change the switch. Internal and harmful.' },
        { text: 'The heating base alone weighs 220 g.', cat: 'W', why: 'A property of the product that works against a user who wants to travel light. Internal and harmful.' },
        { text: 'The silicone lid seal keeps a taste of coffee after six months of use.', cat: 'W', why: 'A material weakness found in use, and the designer could choose a different material or seal.' },
        { text: 'More people are now travelling with hand luggage only.', cat: 'O', why: 'A trend in the world outside the product that makes its strength more valuable. External and helpful.' },
        { text: 'Many hotels are removing in-room kettles to save energy.', cat: 'O', why: 'An external change that creates demand for a travel kettle. The designer cannot cause it but can exploit it.' },
        { text: 'A new standard requires clearer labelling of heating products sold online; TravelBoil already carries full test labels.', cat: 'O', why: 'An external condition. A product with clear labels and tests already in place can use it as an advantage.' },
        { text: 'A rival launches a similar foldable kettle 80 g lighter at a lower price.', cat: 'T', why: 'It is the rival’s product, not yours, and outside your control. External and harmful. Your own 220 g base is the internal weakness.' },
        { text: 'Some airlines may restrict electrical heating items in cabin baggage.', cat: 'T', why: 'A possible rule change outside the designer’s control that could harm sales. External and harmful.' },
        { text: 'The price of food-grade silicone has risen sharply this year.', cat: 'T', why: 'A market condition the designer cannot change, though they must respond to it. External and harmful.' }
      ],
      source: 'TravelBoil and every statement about it are invented for practice. In your own analysis each statement would come from a test, a teardown or a stakeholder.'
    });
  }

  // ------------------------------------------------------------------ read the test data
  // Example values for two electric kettles tested by the same method. Rated power and boil time are
  // consistent with each other (energy = power x time), and the rest are illustrative.
  var KETTLES = [
    ['Rated power', '1.8 kW', '3.0 kW', ''],
    ['Time to boil 1 L from 20 °C', '215 s', '130 s', 'Function and performance'],
    ['Handle temperature at the boil', '48 °C', '71 °C', 'Safety'],
    ['Mass when empty', '1.1 kg', '0.9 kg', ''],
    ['Time for a first-time user to fill and switch on (median)', '14 s', '22 s', 'Usability'],
    ['Users, out of 10, who could pour one-handed without spilling', '9', '6', 'Usability'],
    ['Parts counted in a teardown', '24', '31', 'Reverse engineering'],
    ['Retail price', '£28', '£35', '']
  ];

  function initData(body) {
    var tbl = el('table', { class: 'w-table' });
    tbl.appendChild(el('thead', null, el('tr', null, [el('th', { text: 'Measure' }), el('th', { text: 'Kettle A' }), el('th', { text: 'Kettle B' })])));
    var tb = el('tbody');
    KETTLES.forEach(function (r) { tb.appendChild(el('tr', null, [el('td', { text: r[0] }), el('td', { text: r[1] }), el('td', { text: r[2] })])); });
    tbl.appendChild(tb);
    var wrap = el('div', { style: 'overflow-x:auto;margin:0 0 0.8rem' }, tbl);
    append(body, [
      el('p', { class: 'w-intro', text: 'Two competing kettles were tested by the same method. The values are examples, written to behave like real test results. Answer each question by working with the numbers, not by guessing from the table.' }),
      wrap
    ]);
    var host = el('div');
    body.appendChild(host);
    W.matcher(host, {
      shuffle: false,
      scenarios: [
        { prompt: 'How many seconds faster does kettle B boil 1 L than kettle A?',
          why: 'Subtract: 215 s − 130 s = 85 s.',
          options: [
            { text: '85 seconds', ok: true },
            { text: '45 seconds', why: '45 is not the difference between any pair of values here. Subtract the smaller time from the larger: 215 − 130.' },
            { text: '130 seconds', why: '130 s is B’s own boil time, not the gap between the two kettles.' },
            { text: '345 seconds', why: 'That adds the two times. A difference needs a subtraction.' }
          ] },
        { prompt: 'How many times as long does kettle A take to boil 1 L as kettle B?',
          why: 'Divide: 215 s ÷ 130 s = 1.65, so A takes about 1.65 times as long.',
          options: [
            { text: 'About 1.65 times', ok: true },
            { text: 'About 0.6 times', why: 'That is B divided by A (130 ÷ 215). The question asks how many times as long A takes, so A goes on top.' },
            { text: 'About 85 times', why: '85 is the difference in seconds. A ratio divides one time by the other.' },
            { text: 'About 1.2 times', why: 'Check the division: 215 ÷ 130 is well above 1.2.' }
          ] },
        { prompt: 'The brief says a handle must stay below 60 °C so that a child can pick the kettle up safely. Which statement is correct?',
          why: 'A reaches 48 °C, which is 12 °C below the limit (60 − 48 = 12). B reaches 71 °C, which is 11 °C above it (71 − 60 = 11).',
          options: [
            { text: 'A passes with 12 °C to spare; B fails by 11 °C', ok: true },
            { text: 'A passes with 12 °C to spare; B passes by 11 °C', why: 'B’s handle is hotter than 60 °C, so it is above the limit, not below it.' },
            { text: 'Both fail, A by 12 °C and B by 11 °C', why: 'A’s 48 °C is below 60 °C, so A meets the criterion.' },
            { text: 'B passes because it boils faster', why: 'Speed is a different measure. A pass or fail on safety is decided by the handle temperature alone.' }
          ] },
        { prompt: 'Kettle B costs £7 more than A and boils 1 L 85 s faster. About how many seconds are saved per extra pound spent?',
          why: 'Divide the gain by the extra cost: 85 s ÷ £7 = 12.1 s per pound.',
          options: [
            { text: 'About 12 seconds per pound', ok: true },
            { text: 'About 85 seconds per pound', why: '85 s is the total saving. Divide it by the £7 extra to get a rate.' },
            { text: 'About 0.08 seconds per pound', why: 'That divides the wrong way round (7 ÷ 85). You want seconds saved for each pound, so seconds go on top.' },
            { text: 'About 7 seconds per pound', why: '7 is the extra price in pounds, not a rate of time saved.' }
          ] },
        { prompt: 'Leave out rated power, which is a specification rather than a test result. Divide B’s figure by A’s for each remaining measure. Which measure gives the largest ratio?',
          why: 'B ÷ A is 0.60 for boil time, 1.48 for handle temperature, 0.82 for mass, 1.57 for fill time (22 ÷ 14), 0.67 for one-handed users, 1.29 for parts and 1.25 for price. 1.57 is the largest.',
          options: [
            { text: 'Time to fill and switch on (22 s against 14 s)', ok: true },
            { text: 'Time to boil (130 s against 215 s)', why: 'B ÷ A is 130 ÷ 215 = 0.60, which is less than 1, so it is the smallest ratio, not the largest. (A ÷ B would be 1.65; the question asks for B ÷ A.)' },
            { text: 'Handle temperature (71 °C against 48 °C)', why: 'B ÷ A is 1.48, smaller than the fill-time ratio of 1.57.' },
            { text: 'Retail price (£35 against £28)', why: 'B ÷ A is 1.25, smaller than the fill-time ratio of 1.57.' }
          ] },
        { prompt: 'Energy = power × time. Kettle B is rated at 3.0 kW and boils 1 L in 130 s. How much electrical energy does it use, in kWh?',
          why: 'Change seconds to hours first: 130 s ÷ 3600 = 0.0361 h. Then 3.0 kW × 0.0361 h = 0.108 kWh. Kettle A (1.8 kW × 215 s ÷ 3600) uses 0.1075 kWh, so the faster kettle is not wasteful, it just delivers the same heat sooner.',
          options: [
            { text: 'About 0.108 kWh', ok: true },
            { text: 'About 390 kWh', why: 'That multiplies 3.0 by 130 without converting seconds to hours. A kettle boil cannot use 390 kWh.' },
            { text: 'About 0.39 kWh', why: 'That is 3.0 kW × 130 ÷ 1000. The time must be converted to hours by dividing by 3600, not 1000.' },
            { text: 'About 0.0108 kWh', why: 'The decimal point is one place out. Check 130 ÷ 3600 × 3.0.' }
          ] }
      ],
      source: 'Example values written for this exercise, not measurements of real products. Rated power and boil time are chosen so that energy = power × time gives about 0.11 kWh for each kettle, which is the right size for boiling a litre.'
    });
  }

  // ------------------------------------------------------------------ constructive discontent
  var UMBRELLA = [
    { name: 'Turns inside out in the wind', words: ['windy', 'the wind ', 'strong wind', 'in wind ', 'wind blow', 'invert', 'inside out', 'blow', 'flip', ' gust'],
      need: 'To keep the user dry in the weather they actually walk in.', root: 'Thin ribs and a canopy that does not release air pressure. A vented canopy or flexible ribs address it.' },
    { name: 'Drips on the floor and bag once folded', words: ['drip', 'wet floor', 'puddle', 'soak'],
      need: 'To be carried or stored indoors without wetting things.', root: 'The wet canopy has nowhere to drain after closing. A sleeve, a reverse-folding canopy or a drip tray would answer it.' },
    { name: 'Hard to open with one hand while carrying bags', words: ['one hand', 'one-hand', 'hard to open', 'opening it', 'push button', 'carrying', 'hands full', 'two hands', 'both hands', 'difficult to open', 'cant open', 'one handed'],
      need: 'To be used while the other hand is busy.', root: 'A manual slider needs both hands. An auto-open button needs a different mechanism, and costs more.' },
    { name: 'Handle becomes slippery when wet', words: ['slippery', 'slips out', 'grip', 'wet hand', 'handle is slip', 'handle slip'],
      need: 'To be held securely with cold, wet hands.', root: 'A smooth plastic or lacquered handle. A textured, softer material would raise friction.' },
    { name: 'Folds too long to fit in a bag', words: ['too long', 'bulky', 'fit in a bag', 'fit in my bag', 'compact', 'too big', 'folded length', 'folds too'],
      need: 'To be carried when not needed.', root: 'The shaft and ribs set a minimum folded length. Telescopic sections would shorten it.' },
    { name: 'Cannot tell which is yours at the door', words: [' mine', 'which is yours', 'identify', ' lost', 'forget', 'forgot', 'look the same', 'looks the same', 'all the same', 'look alike', 'left behind', 'leave it'],
      need: 'To be recognised and kept by its owner.', root: 'Most are plain black. A visible mark or colour would help, and a tether would stop it being left behind.' },
    { name: 'Spokes bend and break and cannot be mended', words: ['break', 'broke', 'bend', 'snap', ' rib', ' spoke ', ' spokes ', 'repair', 'cheap', 'throw'],
      need: 'To last for more than a season.', root: 'Thin parts that are riveted rather than screwed, so a failed rib means the whole umbrella is thrown away.' },
    { name: 'Hard to see where you are walking in front', words: ['cannot see', 'can not see', 'cant see', 'hard to see', 'see where', 'see ahead', ' view ', 'visib', 'vision', 'blind', 'collid', 'bump'],
      need: 'To keep the user aware of other people.', root: 'An opaque canopy that blocks sight lines. A transparent panel would change that.' }
  ];

  function initDiscontent(body) {
    var ta = el('textarea', { class: 'pr-textarea', rows: 5, 'aria-label': 'Your list of what an ordinary umbrella fails to do for its user',
      placeholder: 'e.g. it does not ...' });
    var go = el('button', { type: 'button', class: 'btn-primary', text: 'Compare with the model list' });
    var result = el('div', { class: 'cd-result', role: 'status', 'aria-live': 'polite' });
    append(body, [
      el('p', { class: 'w-intro', text: 'Think of an ordinary folding umbrella. Write down every way it fails to meet the needs of the person using it, one per line, as you would from watching people use one on a wet day. Aim for at least five. Then compare your list with a model list.' }),
      ta, el('div', { class: 'w-actions' }, go), result,
      el('p', { class: 'w-source', text: 'The model list is written for this exercise. It is a starting point for a product analysis, not an exhaustive survey. The matching is by keyword, so tick or untick any line yourself.' })
    ]);
    go.addEventListener('click', function () {
      var text = ' ' + ta.value.toLowerCase().replace(/[\u2018\u2019']/g, '').replace(/[^a-z0-9]+/g, ' ') + ' ';
      clear(result);
      var found = 0, rows = [];
      var summary = el('p', { class: 'w-score' });
      UMBRELLA.forEach(function (u) {
        var hit = text.trim() !== '' && u.words.some(function (w) { return text.indexOf(w) !== -1; });
        var on = hit;
        var chip = el('button', { type: 'button', class: 'chip' + (on ? ' is-right' : ''), 'aria-pressed': on ? 'true' : 'false', text: on ? 'You had this' : 'You missed this' });
        function refresh() { chip.textContent = on ? 'You had this' : 'You missed this'; chip.setAttribute('aria-pressed', on ? 'true' : 'false'); chip.classList.toggle('is-right', on); count(); }
        chip.addEventListener('click', function () { on = !on; refresh(); });
        rows.push(function () { return on; });
        result.appendChild(el('div', { class: 'cd-item', style: 'margin:0.9rem 0;padding-top:0.6rem;border-top:1px solid var(--line-soft)' }, [
          el('p', { class: 'ds-text', text: u.name }), chip,
          el('p', { class: 'ds-why', html: '<strong>Need it fails:</strong> ' + u.need + '<br><strong>Root cause and a route to improvement:</strong> ' + u.root })
        ]));
      });
      function count() {
        found = rows.filter(function (f) { return f(); }).length;
        summary.textContent = 'You covered ' + found + ' of ' + UMBRELLA.length + ' on the model list.';
      }
      result.insertBefore(summary, result.firstChild);
      count();
      result.appendChild(el('p', { class: 'w-result-note', text: 'A line that only says “it is bad” is a complaint. A line that says what the user needs and why the product misses it is constructive discontent, because it points to something a designer can change.' }));
    });
  }

  W.register('swot-builder', 'SWOT builder', initSwot);
  W.register('read-the-data', 'Read the test data', initData);
  W.register('constructive-discontent', 'Constructive discontent', initDiscontent);
})();


/* ---- C3.2.js ---- */
/* C3.2 Life-cycle analysis: where does the impact fall, and the kettle inventory. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, svg = W.svg, clear = W.clear, fmt = W.fmt;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ where does the impact fall?
  var STAGES = ['Raw material extraction', 'Manufacture', 'Distribution and transport', 'Use and maintenance', 'Disposal and recycling'];
  var SHORT = ['Extraction', 'Manufacture', 'Transport', 'Use', 'Disposal'];

  // Shares of each category's cradle-to-grave impact, in percent, in stage order. Jeans: computed from the
  // amounts by phase in Levi Strauss & Co., "The Life Cycle of a Jean" (2015), appendix table, for the 501
  // medium stone wash jean: fibre = extraction; fabric assembly + cut, sew and finish = manufacture;
  // sundries and packaging + transport, logistics and retail = the third row; consumer care = use; end of life.
  // The other products are the author's rounded example values, not measurements from any named study.
  var CATS = [['gwp', 'Global warming'], ['water', 'Water use'], ['eco', 'Ecotoxicity'], ['res', 'Resource depletion']];
  var PRODUCTS = {
    jeans: { label: 'Jeans (Levi\u2019s 501)', sourced: true, hide: ['eco'], stage2: 'Sundries, packaging, transport, retail',
      // transport, logistics and retail as a fraction of the joined third row, from the same table: 3.8/5.5, 10/87, 4.4/122.9
      transFrac: { gwp: 0.69, water: 0.115, res: 0.036 },
      life: 'Levi Strauss \u0026 Co. study (2015): a 501 medium stone wash jean, 2012 production year, cradle to grave, with care over a typical lifetime in the US, UK, France and China.',
      shares: { gwp: [9, 35, 16, 37, 3], water: [68, 7, 2, 23, 0], res: [11.7, 5.4, 72.3, 10.5, 0.1] } },
    kettle: { label: 'Electric kettle', life: 'Used for about five years, three boils a day.',
      shares: { gwp: [5, 2, 1, 91, 1], water: [30, 10, 1, 56, 3], eco: [40, 15, 3, 30, 12], res: [15, 5, 2, 77, 1] } },
    car: { label: 'Petrol car', life: 'Driven about 200,000 km.',
      shares: { gwp: [8, 10, 2, 78, 2], water: [30, 28, 1, 39, 2], eco: [38, 22, 1, 34, 5], res: [18, 8, 1, 71, 2] } },
    cup: { label: 'Paper cup', life: 'Used once, with a plastic lining.',
      shares: { gwp: [52, 24, 7, 0, 17], water: [70, 22, 1, 0, 7], eco: [50, 20, 3, 0, 27], res: [60, 22, 6, 0, 12] } }
  };

  // Design changes, as stage multipliers. These are clearly labelled example amounts chosen to show the
  // direction of each change, not measured effects. Order: extraction, manufacture, transport, use, disposal.
  var CHANGES = [
    { key: 'light', label: 'Lighter: 20% less material', f: [0.8, 0.85, 0.9, 1, 0.85],
      carUse: 0.9, note: 'less material to extract, make, ship and dispose of (a lighter car also burns less fuel, taken here as 10% less in use)' },
    { key: 'recycled', label: 'Recycled content: 50%', f: [0.6, 1, 1, 1, 1],
      note: 'recycled input cuts the extraction impact by 40% in this example' },
    { key: 'efficient', label: 'Efficient use: 30% less in use', f: [1, 1, 1, 0.7, 1],
      note: 'cooler washes and line drying, a lower-energy element, a more efficient engine' },
    { key: 'local', label: 'Local manufacture: 60% less transport', f: [1, 1, 0.4, 1, 1],
      note: 'a shorter journey from factory to shop' }
  ];

  function initImpact(body) {
    var st = { product: 'jeans', cat: 'gwp', on: { light: false, recycled: false, efficient: false, local: false } };
    var prodSeg = W.segmented('Product', Object.keys(PRODUCTS).map(function (k) { return [k, PRODUCTS[k].label]; }), st.product, function (v) { st.product = v; buildCat(); draw(); });
    var catBox = el('div', { class: 'w-controls' }), catSeg = null;
    function buildCat() {
      var hide = PRODUCTS[st.product].hide || [];
      if (hide.indexOf(st.cat) >= 0) st.cat = 'gwp';
      catSeg = W.segmented('Impact category', CATS.filter(function (c) { return hide.indexOf(c[0]) < 0; }), st.cat, function (v) { st.cat = v; draw(); });
      clear(catBox); catBox.appendChild(catSeg);
    }
    buildCat();
    var toggles = el('div', { class: 'w-presets' }, [el('span', { class: 'w-presets-label', text: 'Design changes: ' })]);
    var btns = {};
    CHANGES.forEach(function (c) {
      var b = el('button', { type: 'button', class: 'chip', 'aria-pressed': 'false', text: c.label });
      b.addEventListener('click', function () { st.on[c.key] = !st.on[c.key]; draw(); });
      btns[c.key] = b; toggles.appendChild(b);
    });
    var chart = el('div', { class: 'w-chart' });
    var readout = W.status('w-readout');
    var reset = el('button', { type: 'button', class: 'btn-quiet', text: 'Undo all changes', on: { click: function () {
      Object.keys(st.on).forEach(function (k) { st.on[k] = false; }); draw(); } } });
    append(body, [
      el('p', { class: 'w-intro', text: 'Choose a product and an impact category. Each bar shows the share of that impact that falls at one stage of the life cycle, with the total set to 100. Then switch on design changes and see which stages move. The amount each change removes is an example value, labelled on its button.' }),
      el('div', { class: 'w-controls' }, [prodSeg]), catBox,
      chart, toggles, readout, el('div', { class: 'w-actions' }, reset),
      el('p', { class: 'w-source', text: 'Jeans: the shares are computed from the amounts by phase in Levi Strauss & Co., The Life Cycle of a Jean (2015), the appendix table for the 501 medium stone wash jean. Fibre is taken as extraction; fabric assembly and cut, sew and finish as manufacture; the study\u2019s \u201csundries and packaging\u201d and \u201ctransport, logistics and retail\u201d phases are joined in the third row, and \u201cLocal manufacture\u201d cuts only the transport part of that row (about 69% of it for global warming, 11% for water and 4% for resource depletion); consumer care is use; end of life is disposal. The study reports no ecotoxicity, so that category is hidden for jeans rather than estimated. Its water figure is water consumed (net of water returned) and its resource figure is abiotic depletion. In the abiotic row the printed total (29.1) does not match the phases (which add to 169.9); the shares here come from the phases and agree with the study\u2019s printed percentages, which show 70% in sundries and packaging, a reason the study does not give. Other products: example values, the author\u2019s rounded estimates of the pattern that published studies of each type of product typically show, not measurements and not figures from any named study. Use them to compare hotspots, not to quote. The kettle\u2019s global warming shares match the worked inventory in this chapter, adjusted by a point so that they total 100. The design-change amounts are example values chosen to show the direction of each change. \u201cWater use\u201d is consumption, which the chapter counts under resource depletion; it is not the guide\u2019s water pollution.' })
    ]);

    // multiplier for one change at one stage; for jeans the joined third row is cut only by its transport part
    function fac(c, i) {
      var f = c.f[i], P = PRODUCTS[st.product];
      if (i === 3 && c.carUse && st.product === 'car') f = c.carUse;
      if (c.key === 'local' && i === 2 && P.transFrac) f = 1 - (1 - f) * P.transFrac[st.cat];
      return f;
    }
    function draw() {
      prodSeg.update(st.product); catSeg.update(st.cat);
      var P = PRODUCTS[st.product], base = P.shares[st.cat], vals = [];
      CHANGES.forEach(function (c) { btns[c.key].setAttribute('aria-pressed', st.on[c.key] ? 'true' : 'false'); btns[c.key].classList.toggle('is-right', st.on[c.key]); });
      base.forEach(function (b, i) {
        var m = 1;
        CHANGES.forEach(function (c) {
          if (!st.on[c.key]) return;
          m *= fac(c, i);
        });
        vals.push(b * m);
      });
      var total = vals.reduce(function (a, b) { return a + b; }, 0);
      var hot = base.indexOf(Math.max.apply(null, base));

      var width = Math.max(320, Math.min(600, chart.clientWidth || 600)), rowH = 38, H = 20 + 5 * rowH + 8;
      var labW = width < 480 ? 104 : 150, padR = 54, x0 = labW + 6, bw = width - x0 - padR;
      var root = svg('svg', { viewBox: '0 0 ' + width + ' ' + H, class: 'w-svg', role: 'img',
        'aria-label': P.label + ', ' + CATS.filter(function (c) { return c[0] === st.cat; })[0][1] + ': impact by life-cycle stage. Total ' + fmt(total) + ' compared with 100 before the changes.' });
      // scale so that the largest baseline bar fills the width
      var maxBase = Math.max.apply(null, base);
      var scale = function (v) { return v / maxBase * bw; };
      for (var i = 0; i < 5; i++) {
        var y = 14 + i * rowH;
        W.text(root, 4, y + 21, width < 480 ? (i === 2 && P.stage2 ? 'Sundries etc.' : SHORT[i]) : (i === 2 && P.stage2 ? P.stage2 : STAGES[i]), i === hot ? 'w-text' : 'w-text-small', 'start');
        root.appendChild(svg('rect', { x: x0, y: y + 6, width: Math.max(1, scale(base[i])), height: 22, rx: 3, class: 'w-line-soft', fill: 'none' }));
        if (vals[i] > 0.05) root.appendChild(svg('rect', { x: x0, y: y + 6, width: Math.max(1, scale(vals[i])), height: 22, rx: 3, class: i === hot ? 'w-solid-warm' : 'w-solid-accent' }));
        W.text(root, x0 + Math.max(scale(base[i]), scale(vals[i])) + 6, y + 22, fmt(vals[i], vals[i] < 10 && vals[i] % 1 ? 1 : 0), 'w-text-small', 'start');
      }
      root.appendChild(svg('line', { x1: x0, x2: x0, y1: 14, y2: 14 + 5 * rowH, class: 'w-axis' }));
      clear(chart); chart.appendChild(root);

      clear(readout);
      var pct = (total - 100);
      var any = Object.keys(st.on).some(function (k) { return st.on[k]; });
      var msg;
      if (base[3] === 0) msg = 'A single-use cup has no impact from use, so the whole impact falls on the other four stages. Efficiency in use cannot help it.';
      else msg = '';
      var hotName = (hot === 2 && P.stage2 ? P.stage2 : STAGES[hot]).toLowerCase();
      var lines = [
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Hotspot before any change:' }), el('strong', { text: ' ' + hotName + ' (' + fmt(base[hot]) + '% of the total)' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Total impact now:' }), el('strong', { text: ' ' + fmt(total, 1) + (any ? ' (' + fmt(pct, 1) + '% against 100)' : '') })])
      ];
      if (any) {
        var changed = CHANGES.filter(function (c) { return st.on[c.key]; });
        // find each change's own saving on this product and category, to say which ones matter
        var effects = changed.map(function (c) {
          var s = 0;
          base.forEach(function (b, i) { s += b * (1 - fac(c, i)); });
          return { c: c, s: s };
        });
        var small = effects.filter(function (e) { return e.s < 3; });
        if (small.length) lines.push(el('p', { class: 'w-result-note', text: 'Little effect: ' + small.map(function (e) { return e.c.label.split(':')[0].toLowerCase(); }).join(', ') + ', because what it acts on is a small share of this impact.' }));
        if (vals[hot] / total > 0.5) lines.push(el('p', { class: 'w-result-note', text: 'The ' + hotName + ' stage is still more than half the total, so it is still where to look next.' }));
      } else if (msg) lines.push(el('p', { class: 'w-result-note', text: msg }));
      else lines.push(el('p', { class: 'w-result-note', text: P.life + ' The stage in bold is the hotspot. Switch on the changes and see which ones act on it.' }));
      append(readout, lines);
    }
    draw();
    var lastW = chart.clientWidth, timer = null;
    window.addEventListener('resize', function () {
      clearTimeout(timer);
      timer = setTimeout(function () { if (chart.clientWidth !== lastW) { lastW = chart.clientWidth; draw(); } }, 150);
    });
  }

  // ------------------------------------------------------------------ the kettle inventory
  function initKettle(body) {
    var FIXED = 10; // kg CO2e for extraction, manufacture, transport and disposal together (6 + 2 + 1 + 1)
    var EXTRACTION = 6; // the largest of the four fixed stages, so use is the hotspot only while it exceeds this
    W.calculator(body, {
      intro: 'This is the use stage of the kettle in the worked inventory. The other four stages together are fixed at 10 kg CO₂e (6 + 2 + 1 + 1). Change the habits and the grid and see when the hotspot moves.',
      inputs: [
        { key: 'boils', label: 'Boils per day', min: 1, max: 10, step: 1, value: 3 },
        { key: 'years', label: 'Years of use', unit: 'years', min: 1, max: 12, step: 1, value: 5 },
        { key: 'kwh', label: 'Energy per boil of 1 litre', unit: 'kWh', min: 0.04, max: 0.15, step: 0.005, value: 0.1, dp: 3 },
        { key: 'grid', label: 'Grid emission factor', unit: 'kg CO₂e per kWh', min: 0.02, max: 0.8, step: 0.01, value: 0.2, dp: 2 }
      ],
      presets: [
        { label: 'Worked example', values: { boils: 3, years: 5, kwh: 0.1, grid: 0.2 } },
        { label: 'Low-carbon grid', values: { boils: 3, years: 5, kwh: 0.1, grid: 0.05 } },
        { label: 'Coal-heavy grid', values: { boils: 3, years: 5, kwh: 0.1, grid: 0.7 } },
        { label: 'Only boil what you need', values: { boils: 3, years: 5, kwh: 0.05, grid: 0.2 } }
      ],
      formula: function (v) {
        var n = v.boils * 365 * v.years, e = n * v.kwh;
        return 'GWP (use) = boils × energy per boil × emission factor = ' + fmt(n) + ' × ' + fmt(v.kwh, 3) + ' kWh × ' + fmt(v.grid, 2) + ' = ' + fmt(e * v.grid, 1) + ' kg CO₂e';
      },
      compute: function (v) {
        var n = v.boils * 365 * v.years, e = n * v.kwh, use = e * v.grid, total = use + FIXED;
        var share = use / total * 100;
        return [
          { label: 'Electricity used:', value: fmt(e, 0), unit: 'kWh' },
          { label: 'Use-stage GWP:', value: fmt(use, 1), unit: 'kg CO₂e' },
          { label: 'Whole life, all five stages:', value: fmt(total, 1), unit: 'kg CO₂e' },
          { label: 'Share from use:', value: fmt(share, 0), unit: '%', note: use > EXTRACTION ? (share >= 50 ? 'Use is the hotspot.' : 'Use is still the largest single stage, but the other four stages together now count for more.') : 'Use is no longer the hotspot: extraction (6 kg CO₂e) now counts for more than use.', cls: use > EXTRACTION ? '' : 'is-right' },
          { label: 'Per year of service:', value: fmt(total / v.years, 1), unit: 'kg CO₂e a year' }
        ];
      },
      source: 'Example values. The 10 kg for the other four stages and the 0.1 kWh per litre are the rounded figures used in this chapter’s worked inventory. The grid factors are round numbers in the range of national electricity grids: about 0.05 for a mostly low-carbon grid, 0.2 for a mixed grid and 0.7 for a coal-heavy one.'
    });
  }

  W.register('where-impact-falls', 'Where does the impact fall?', initImpact);
  W.register('kettle-inventory', 'The kettle inventory', initKettle);
})();


/* ---- C4.1.js ---- */
/* C4.1 Design for manufacture strategies: the DfA counter and the DfD choice. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, clear = W.clear, fmt = W.fmt;
  function append(n, kids) { return W.append(n, kids); }

  // ------------------------------------------------------------------ DfA counter
  // An invented torch used for practice. The three questions are the standard test of whether a part must
  // stay separate in design-for-assembly methods (Boothroyd and Dewhurst): does it move relative to its
  // neighbours, is it a different material, does it need to be separate for assembly or service?
  // Example handling times: 4 s to place a part, 8 s to place and drive a fastener.
  var T_PART = 4, T_FAST = 8;

  var DFA_ROWS = [
    { id: 'lens', name: 'Lens', qty: 1, kind: 'part', facts: 'moves: no, different material: yes (clear polycarbonate), separate for service: no',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It is a different, transparent material, so it must be its own part.' },
                { label: 'Combine into another part', ok: false, why: 'The housing is opaque polymer. The lens is clear and cannot be merged with it.' }] },
    { id: 'reflector', name: 'Reflector', qty: 1, kind: 'part', facts: 'moves: no, different material: yes (metallised coating), separate for service: no',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'Its mirror finish is a different material from the housing, so it stays separate.' },
                { label: 'Combine into another part', ok: false, why: 'The housing cannot be mirror-coated in the same operation without changing its material.' }] },
    { id: 'led', name: 'LED module', qty: 1, kind: 'part', facts: 'moves: no, different material: yes (electronics), separate for service: yes',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It is a different material and a likely replacement part.' },
                { label: 'Combine into another part', ok: false, why: 'Electronics cannot be moulded into a polymer part and a failed module would then scrap the whole torch.' }] },
    { id: 'head', name: 'Head housing', qty: 1, kind: 'part', facts: 'the base part that other parts are added to',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It is the base part of the assembly.' },
                { label: 'Combine into another part', ok: false, why: 'It is the part everything else is built on. Merging it with the body would make the torch impossible to assemble.' }] },
    { id: 'bezel', name: 'Bezel ring (screws on to hold the lens)', qty: 1, kind: 'part', facts: 'moves: no, different material: no (same polymer as the housing), separate for service: no',
      choices: [{ label: 'Keep', ok: false, why: 'All three questions are answered no, so this part has no reason to be separate.' },
                { label: 'Combine into another part', ok: true, effect: 'combine', why: 'Mould a retaining lip into the head housing instead. The part, and the screws that held it, both go.' }] },
    { id: 'body', name: 'Body tube', qty: 1, kind: 'part', facts: 'the main structure, holds the batteries',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It is the main structural part.' },
                { label: 'Combine into another part', ok: false, why: 'It is joined to the head and cap, which have to come apart for the batteries and for service.' }] },
    { id: 'spacer', name: 'Internal spacer (holds the circuit board in place)', qty: 1, kind: 'part', facts: 'moves: no, different material: no (same polymer as the body), separate for service: no',
      choices: [{ label: 'Keep', ok: false, why: 'Nothing requires it to be separate. It is a plain polymer part fixed to the body.' },
                { label: 'Combine into another part', ok: true, effect: 'combine', why: 'Mould it as ribs inside the body tube. One fewer part to make, stock and place.' }] },
    { id: 'button', name: 'Switch button', qty: 1, kind: 'part', facts: 'moves: yes',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It moves relative to the body, so it has to be separate.' },
                { label: 'Combine into another part', ok: false, why: 'It moves relative to its neighbours, which is the first reason a part must stay separate.' }] },
    { id: 'spring', name: 'Switch spring', qty: 1, kind: 'part', facts: 'moves: yes, different material: yes (steel)',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It moves and it is steel, so it stays separate.' },
                { label: 'Combine into another part', ok: false, why: 'A steel spring cannot be merged with a moulded polymer part.' }] },
    { id: 'plate', name: 'Switch contact plate', qty: 1, kind: 'part', facts: 'moves: no, different material: yes (brass)',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It is a conductor, a different material from everything around it.' },
                { label: 'Combine into another part', ok: false, why: 'A brass contact cannot be part of a polymer moulding.' }] },
    { id: 'bspring', name: 'Battery spring', qty: 1, kind: 'part', facts: 'moves: yes, different material: yes (steel)',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'It is a moving steel part that also carries current.' },
                { label: 'Combine into another part', ok: false, why: 'It is steel and it moves.' }] },
    { id: 'cap', name: 'Rear cap', qty: 1, kind: 'part', facts: 'moves: no, different material: no, separate for service: yes (batteries are changed through it)',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'The user must open it to change the batteries, so it has to be separate.' },
                { label: 'Combine into another part', ok: false, why: 'Merging it with the body would close the battery compartment for good.' }] },
    { id: 'oring', name: 'O-ring seal', qty: 1, kind: 'part', facts: 'different material: yes (rubber)',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'A rubber seal is a different material from the polymer around it.' },
                { label: 'Combine into another part', ok: false, why: 'A seal cannot be part of a rigid moulding.' }] },
    { id: 'strap', name: 'Strap anchor (a separate polymer loop)', qty: 1, kind: 'part', facts: 'moves: no, different material: no (same polymer as the cap), separate for service: no',
      choices: [{ label: 'Keep', ok: false, why: 'It meets none of the three tests for being separate.' },
                { label: 'Combine into another part', ok: true, effect: 'combine', why: 'Mould the loop into the rear cap in the same shot.' }] },
    { id: 'f-bezel', name: 'Bezel screws, M2.5 pan head', qty: 4, kind: 'fastener', ftype: 'M2.5 pan', facts: 'hold the bezel ring on',
      choices: [{ label: 'Keep', ok: true, best: false, effect: 'keep', why: 'This keeps the screws, but they are only needed because of the bezel ring, so removing them is better.' },
                { label: 'Replace with a snap-fit or moulded feature', ok: true, effect: 'remove', why: 'With the bezel ring combined into the housing, these four screws are not needed at all.', needs: 'bezel' },
                { label: 'Standardise to the common screw (M3 pan head)', ok: false, why: 'Standardising helps, but a fastener that is not needed at all is better removed.' }] },
    { id: 'f-board', name: 'Circuit board screws, M3 countersunk', qty: 2, kind: 'fastener', ftype: 'M3 countersunk', facts: 'hold the board in the body tube',
      choices: [{ label: 'Keep', ok: true, best: false, effect: 'keep', why: 'They work, but they add a second screw type to stock and a second driver bit, so standardising is better.' },
                { label: 'Replace with a snap-fit or moulded feature', ok: false, why: 'A snap-fit for a board is possible, but here the board is held by these two screws and standardising them is the simpler first step.' },
                { label: 'Standardise to the common screw (M3 pan head)', ok: true, effect: 'standardise', why: 'The same number of screws, but one type and one tool, so no sorting and no wrong screw.' }] },
    { id: 'f-cap', name: 'Rear cap screws, M3 pan head', qty: 3, kind: 'fastener', ftype: 'M3 pan', facts: 'hold the rear cap on, and the cap has to open for batteries',
      choices: [{ label: 'Keep', ok: true, effect: 'keep', why: 'This is the common screw. The cap needs a reversible joint, and a screw is a sensible one.' },
                { label: 'Replace with a snap-fit or moulded feature', ok: false, why: 'A snap-fit that the user presses open might work, but three screws are a safe seal for a waterproof torch. This is a judgement.' },
                { label: 'Standardise to the common screw (M3 pan head)', ok: false, why: 'They already are the common screw.' }] },
    { id: 'f-plate', name: 'Switch plate rivet', qty: 1, kind: 'fastener', ftype: 'rivet', facts: 'holds the contact plate in the body',
      choices: [{ label: 'Keep', ok: true, best: false, effect: 'keep', why: 'A rivet is permanent and adds another fastener type, so a moulded feature is better.' },
                { label: 'Replace with a snap-fit or moulded feature', ok: true, effect: 'remove', why: 'Mould a slot and a pair of crush ribs so the plate presses in and stays put. No fastener, no extra type, and the plate can still be removed.' },
                { label: 'Standardise to the common screw (M3 pan head)', ok: false, why: 'A screw would work, but a moulded slot removes the fastener altogether.' }] }
  ];

  function initDfa(body) {
    var pick = {};       // row id -> index of chosen choice
    var replaced = {};   // row id -> true when the tool changed the student's choice for them
    var list = el('div', { class: 'dfa-list' });
    var out = W.status('w-readout');
    var reset = el('button', { type: 'button', class: 'btn-quiet', text: 'Start again', on: { click: function () { pick = {}; replaced = {}; build(); } } });
    append(body, [
      el('p', { class: 'w-intro', text: 'This invented torch has 14 parts and 10 fasteners. For each line, decide what a designer should do. The readout counts parts, fasteners, fastener types and assembly steps after your changes. A part may be combined only if it fails all three tests: it does not move against its neighbours, it is not a different material, and it need not be separate for assembly or service.' }),
      list, out, el('div', { class: 'w-actions' }, reset),
      el('p', { class: 'w-source', text: 'Example values. The torch and its parts are invented. The three tests for a separate part follow the standard design-for-assembly method of Boothroyd and Dewhurst. Assembly steps count one for each part placed and one for each fastener driven, with example times of 4 s per part and 8 s per fastener.' })
    ]);

    function effectOf(row) {
      var i = pick[row.id];
      if (i === undefined) return null;
      var c = row.choices[i];
      return c.ok ? c : null;
    }
    function totals() {
      var parts = 0, fast = 0, types = {};
      DFA_ROWS.forEach(function (r) {
        var c = effectOf(r), eff = c ? c.effect : 'keep';
        if (r.kind === 'part') { if (eff !== 'combine') parts += r.qty; }
        else {
          if (eff === 'remove') { /* gone */ }
          else {
            fast += r.qty;
            types[eff === 'standardise' ? 'M3 pan' : r.ftype] = true;
          }
        }
      });
      // bezel screws only disappear with the bezel; if the bezel is kept the screws are still needed
      return { parts: parts, fast: fast, types: Object.keys(types).length };
    }
    function adjust() {
      // the bezel screws need the bezel to be combined first
      var bez = DFA_ROWS.filter(function (r) { return r.id === 'bezel'; })[0];
      var bezelGone = effectOf(bez) && effectOf(bez).effect === 'combine';
      DFA_ROWS.forEach(function (r) {
        if (r.id !== 'f-bezel') return;
        // once the bezel ring is combined away, the screws that held it go with it; if it is put back, they are undecided again
        if (bezelGone) { if (pick[r.id] !== undefined && pick[r.id] !== 1) replaced[r.id] = true; pick[r.id] = 1; }
        else { replaced[r.id] = false; if (pick[r.id] !== undefined && r.choices[pick[r.id]].effect === 'remove') { pick[r.id] = undefined; } }
      });
    }

    function build() {
      clear(list);
      DFA_ROWS.forEach(function (r) {
        var why = el('p', { class: 'ds-why', hidden: true });
        var opts = el('div', { class: 'ds-opts', role: 'group', 'aria-label': 'Decision for ' + r.name });
        var chips = [];
        r.choices.forEach(function (c, k) {
          var b = W.chip(c.label, function () {
            if (r.id === 'f-bezel' && c.effect === 'remove') {
              var bez = DFA_ROWS.filter(function (x) { return x.id === 'bezel'; })[0];
              var e = effectOf(bez);
              if (!e || e.effect !== 'combine') {
                pick[r.id] = undefined;
                refresh();
                why.textContent = 'Not yet. These screws only hold the bezel ring, so they can go only once the bezel is combined into the housing. Decide the bezel first.';
                why.className = 'ds-why is-wrong'; why.hidden = false;
                return;
              }
            }
            replaced[r.id] = false; pick[r.id] = k; adjust();
            refresh();
          });
          chips.push(b); opts.appendChild(b);
        });
        function show() {
          var i = pick[r.id];
          if (i === undefined) { why.hidden = true; return; }
          var c = r.choices[i];
          why.textContent = (replaced[r.id] ? 'Your earlier choice for these screws has been replaced: they go with the bezel. ' : '') + (c.ok ? (c.best === false ? 'Possible, but not the best. ' : 'Good. ') : 'Not this one. ') + c.why;
          why.className = 'ds-why ' + (c.ok ? (c.best === false ? '' : 'is-right') : 'is-wrong'); why.hidden = false;
        }
        r._chips = chips; r._show = show;
        list.appendChild(el('div', { class: 'dfa-row', style: 'margin:0.7rem 0;padding-top:0.5rem;border-top:1px solid var(--line-soft)' }, [
          el('span', { class: 'ds-text', text: r.name + (r.qty > 1 ? ' × ' + r.qty : '') }),
          el('p', { class: 'w-result-note', style: 'margin:0 0 0.3rem', text: r.facts }),
          opts, why
        ]));
      });
      refresh();
    }
    function refresh() {
      DFA_ROWS.forEach(function (r) {
        var i = pick[r.id];
        (r._chips || []).forEach(function (b, k) {
          var on = i === k;
          b.classList.toggle('is-right', on && r.choices[k].ok && r.choices[k].best !== false);
          b.classList.toggle('is-wrong', on && !r.choices[k].ok);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        if (r._show) r._show();
      });
      var base = { parts: 14, fast: 10, types: 4 }, now = totals();
      var stepsBase = base.parts + base.fast, stepsNow = now.parts + now.fast;
      var tBase = base.parts * T_PART + base.fast * T_FAST, tNow = now.parts * T_PART + now.fast * T_FAST;
      clear(out);
      append(out, [
        el('p', { class: 'w-formula', text: 'Assembly steps = parts placed + fasteners driven = ' + now.parts + ' + ' + now.fast + ' = ' + stepsNow }),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Parts:' }), el('strong', { text: ' ' + now.parts + ' (was 14)' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Fasteners:' }), el('strong', { text: ' ' + now.fast + ' (was 10)' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Fastener types:' }), el('strong', { text: ' ' + now.types + ' (was 4)' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Assembly steps:' }), el('strong', { text: ' ' + stepsNow + ' (was ' + stepsBase + ')' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Example assembly time:' }), el('strong', { text: ' ' + tNow + ' s (was ' + tBase + ' s, a saving of ' + fmt((tBase - tNow) / tBase * 100, 0) + '%)' })])
      ]);
    }
    build();
  }

  // ------------------------------------------------------------------ DfD choice
  // An invented torch. Masses are example values. Times are example values for one joint, chosen to show the
  // order of magnitude of each joining method; they are not measurements.
  var JOINTS = [
    { id: 'j1', name: 'Lens to head housing', a: 'lens', b: 'head', allowed: ['snap', 'screw', 'adhesive'], sealed: true },
    { id: 'j2', name: 'Head housing to body tube', a: 'head', b: 'body', allowed: ['snap', 'screw', 'adhesive', 'weld'] },
    { id: 'j3', name: 'Circuit board to body tube', a: 'board', b: 'body', allowed: ['snap', 'screw', 'adhesive'] },
    { id: 'j4', name: 'Rear cap to body tube', a: 'cap', b: 'body', allowed: ['snap', 'screw', 'adhesive', 'weld'], sealed: true }
  ];
  var PARTS = {
    lens: { name: 'Lens', g: 10, mat: 'polycarbonate' },
    head: { name: 'Head housing', g: 25, mat: 'polypropylene' },
    body: { name: 'Body tube', g: 55, mat: 'polypropylene' },
    cap: { name: 'Rear cap', g: 15, mat: 'polypropylene' },
    board: { name: 'Circuit board', g: 8, mat: 'electronics' }
  };
  // assembly seconds, disassembly seconds, and what happens to the parts at end of life
  var METHODS = {
    // tool: one-off cost added to the moulds or the line; unit: cost per torch; seals: waterproof without an extra part
    snap: { label: 'Snap-fit', asm: 3, dis: 4, status: 'reuse', tool: 2500, unit: 0, seals: false, note: 'released with a thin tool; both parts survive' },
    screw: { label: 'Screws', asm: 16, dis: 10, status: 'reuse', tool: 0, unit: 0.06, seals: false, note: 'two screws, driven at 8 s each as in the DfA counter, and one screwdriver; both parts survive' },
    adhesive: { label: 'Adhesive', asm: 6, dis: 90, status: 'lost', tool: 0, unit: 0.03, seals: true, note: 'prised or heated apart; the parts stay stuck or are damaged, so they leave as mixed waste' },
    weld: { label: 'Ultrasonic weld', asm: 4, dis: 45, status: 'recycle', tool: 1500, unit: 0.01, seals: true, note: 'cut apart; the parts are damaged, but both are polypropylene, so they can be recycled as one clean material' }
  };
  var RANK = { lost: 0, recycle: 1, reuse: 2 };

  function initDfd(body) {
    var choice = { j1: 'adhesive', j2: 'adhesive', j3: 'adhesive', j4: 'adhesive' };
    var rows = el('div', { class: 'dfd-rows' });
    var out = W.status('w-readout');
    var segs = {};
    JOINTS.forEach(function (j) {
      var opts = j.allowed.map(function (m) { return [m, METHODS[m].label]; });
      segs[j.id] = W.segmented('Joining method for ' + j.name, opts, choice[j.id], function (v) { choice[j.id] = v; segs[j.id].update(v); draw(); });
      rows.appendChild(el('div', { style: 'margin:0.6rem 0' }, [el('span', { class: 'ds-text', text: j.name }), segs[j.id]]));
    });
    append(body, [
      el('p', { class: 'w-intro', text: 'A torch (113 g) has four joints. Choose a joining method for each and see how long it takes to put together, how long it takes to take apart, and how much of its mass comes out in a form that can be reused or recycled. Welding is offered only where both parts are the same polymer. Every joint starts as adhesive, the usual choice for a sealed product.' }),
      rows, out,
      el('p', { class: 'w-source', text: 'Example values. The torch, its masses, the times and the costs per joint are invented to show the order of magnitude of each method, not measurements of a real product. A part counts as reusable only if every joint on it releases it undamaged, and as recyclable if it can be recovered as a single clean material.' })
    ]);

    function draw() {
      Object.keys(segs).forEach(function (k) { segs[k].update(choice[k]); });
      var asm = 0, dis = 0, status = {}, tool = 0, unit = 0, seals = 0;
      Object.keys(PARTS).forEach(function (k) { status[k] = 'reuse'; });
      JOINTS.forEach(function (j) {
        var m = METHODS[choice[j.id]];
        asm += m.asm; dis += m.dis; tool += m.tool; unit += m.unit;
        if (j.sealed && !m.seals) { seals++; asm += 2; unit += 0.05; }   // an O-ring is needed to keep water out
        [j.a, j.b].forEach(function (p) { if (RANK[m.status] < RANK[status[p]]) status[p] = m.status; });
      });
      var nsnap = JOINTS.filter(function (j) { return choice[j.id] === 'snap'; }).length;
      var total = 0, g = { reuse: 0, recycle: 0, lost: 0 };
      Object.keys(PARTS).forEach(function (k) { total += PARTS[k].g; g[status[k]] += PARTS[k].g; });
      var pct = function (v) { return fmt(v / total * 100, 0); };
      clear(out);
      var partsLine = Object.keys(PARTS).map(function (k) {
        var s = status[k];
        return PARTS[k].name + ': ' + (s === 'reuse' ? 'reusable' : s === 'recycle' ? 'recyclable only' : 'lost as mixed waste');
      }).join('; ');
      append(out, [
        el('p', { class: 'w-formula', text: 'Time to take apart = sum of the four joints = ' + dis + ' s' }),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Time to assemble:' }), el('strong', { text: ' ' + asm + ' s' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Time to take apart:' }), el('strong', { text: ' ' + dis + ' s' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Extra tooling (one-off):' }), el('strong', { text: ' £' + fmt(tool) }), el('span', { class: 'w-result-note', text: ' plus £' + fmt(unit, 2) + ' a torch in fasteners, adhesive and seals' + (seals ? ' (' + seals + ' O-ring' + (seals > 1 ? 's' : '') + ' needed, because a snap-fit or screwed joint is not waterproof on its own)' : '') })]),
        el('p', { class: 'w-result-note', text: 'Cost of the joining choices over a run of 10,000 torches: £' + fmt(tool + unit * 10000) + ' (£' + fmt((tool + unit * 10000) / 10000, 2) + ' a torch).' }),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Reusable parts:' }), el('strong', { text: ' ' + g.reuse + ' g (' + pct(g.reuse) + '%)' })]),
        el('p', { class: 'w-result' }, [el('span', { class: 'w-result-label', text: 'Recyclable as clean material:' }), el('strong', { text: ' ' + g.recycle + ' g (' + pct(g.recycle) + '%)' })]),
        el('p', { class: 'w-result' + (g.lost > 0 ? ' is-wrong' : ' is-right') }, [el('span', { class: 'w-result-label', text: 'Lost as mixed waste:' }), el('strong', { text: ' ' + g.lost + ' g (' + pct(g.lost) + '%)' })]),
        el('p', { class: 'w-result-note', text: partsLine + '.' }),
        el('p', { class: 'w-result-note', text: dis > 60 ? 'Quick to build, slow and destructive to take apart. This is design for assembly at the expense of design for disassembly.' : (g.lost === 0 ? (nsnap > 0 ? 'Everything comes out intact or clean. Now look at the cost line: snap-fits are quick both ways, but each one adds mould tooling and, on the two waterproof joints, an O-ring. That is the trade-off between design for disassembly and design for process.' : 'Everything comes out intact or clean. Now look at the time and cost lines: each choice buys that result with assembly time, tooling or seals. That is the trade-off between design for disassembly and design for process.') : 'Better, but at least one joint still sends material to waste.') })
      ]);
    }
    draw();
  }

  W.register('dfa-counter', 'DfA counter', initDfa);
  W.register('dfd-choice', 'DfD choice', initDfd);
})();


/* ---- design-project.js ---- */
/* Design project (internal assessment) tools: a page and word budget, criterion checklists, a
   timeline planner and a "which criterion?" sorter. Page and word guidance from the Design
   technology guide (first assessment 2027), internal assessment table 4 and the criterion
   clarifications. The timeline proportions are the department's plan for one cohort.
   Budget, checklists and timeline dates are kept on this device in localStorage 'dt-textbook-ia'. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el;
  var KEY = 'dt-textbook-ia';
  var SOURCE = 'Source: IB Design technology guide, internal assessment section (table 4 and the clarifications for each criterion).';

  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || '{}'); return s && typeof s === 'object' ? s : {}; }
    catch (e) { return {}; }
  }
  function save(part, value) {
    try { var s = load(); s[part] = value; localStorage.setItem(KEY, JSON.stringify(s)); }
    catch (e) { /* storage unavailable: the tool still works for this visit */ }
  }

  var CRITERIA = [
    { key: 'A', name: 'A Empathize', pages: 9, words: 900 },
    { key: 'B', name: 'B Defining the project', pages: 4, words: 1200 },
    { key: 'C', name: 'C Ideation and modelling', pages: 8, words: 900 },
    { key: 'D', name: 'D Designing a solution', pages: 10, words: 300 },
    { key: 'E', name: 'E Presenting a solution', pages: 4, words: 200 }
  ];
  var MAX_PAGES = 35, MAX_WORDS = 3500;

  // ------------------------------------------------------------------ page and word budget
  W.register('ia-budget', 'Page and word budget', function (body) {
    var saved = load().budget || {};
    var values = {};
    var table = el('table', { class: 'w-table' });
    var thead = el('thead', null, el('tr', null, [
      el('th', { text: 'Criterion' }), el('th', { class: 'num', text: 'Pages used' }), el('th', { class: 'num', text: 'Guide' }),
      el('th', { class: 'num', text: 'Words used' }), el('th', { class: 'num', text: 'Guide' }), el('th', { text: 'Status' })
    ]));
    var tbody = el('tbody');
    var statusCells = {};
    function numInput(label, val, onInput) {
      var inp = el('input', { type: 'number', min: 0, step: 1, class: 'w-num', 'aria-label': label, value: val === undefined || val === null ? '' : val });
      inp.addEventListener('input', function () { onInput(inp.value === '' ? null : Math.max(0, Number(inp.value))); });
      return inp;
    }
    CRITERIA.forEach(function (c) {
      var v = saved[c.key] || {};
      values[c.key] = { p: isFinite(v.p) ? v.p : null, w: isFinite(v.w) ? v.w : null };
      statusCells[c.key] = el('td');
      tbody.appendChild(el('tr', null, [
        el('th', { scope: 'row', text: c.name }),
        el('td', { class: 'num' }, numInput('Pages used for criterion ' + c.key, values[c.key].p, function (n) { values[c.key].p = n; update(); })),
        el('td', { class: 'num', text: String(c.pages) }),
        el('td', { class: 'num' }, numInput('Words used for criterion ' + c.key, values[c.key].w, function (n) { values[c.key].w = n; update(); })),
        el('td', { class: 'num', text: W.fmt(c.words) }),
        statusCells[c.key]
      ]));
    });
    table.appendChild(thead); table.appendChild(tbody);
    var out = W.status('w-readout');
    var reset = el('button', { type: 'button', class: 'btn-quiet', text: 'Clear the budget', on: { click: function () {
      CRITERIA.forEach(function (c) { values[c.key] = { p: null, w: null }; });
      Array.prototype.forEach.call(tbody.querySelectorAll('input'), function (i) { i.value = ''; });
      update();
    } } });
    W.append(body, [
      W.intro('Enter the A4 pages and the words (not counting annotations of ten words or fewer, or footnote references) you have used in each criterion. The guidance per criterion is approximate and words may be moved between criteria; the totals of <strong>35 pages</strong> and <strong>3,500 words</strong> are limits, and nothing beyond them is read.'),
      el('div', { style: 'overflow-x:auto' }, table), out, el('div', { class: 'w-actions' }, reset), W.source(SOURCE)
    ]);
    function update() {
      var tp = 0, tw = 0;
      CRITERIA.forEach(function (c) {
        var v = values[c.key], notes = [];
        tp += v.p || 0; tw += v.w || 0;
        if (v.p !== null && v.p > c.pages) notes.push('pages +' + W.fmt(v.p - c.pages, 1).replace(/\.0$/, ''));
        if (v.w !== null && v.w > c.words) notes.push('words +' + W.fmt(v.w - c.words));
        var cell = statusCells[c.key]; W.clear(cell);
        if (v.p === null && v.w === null) cell.textContent = '–';
        else if (notes.length) cell.appendChild(el('span', { class: 'w-result is-wrong' }, el('strong', { text: 'Above guidance: ' + notes.join(', ') })));
        else cell.appendChild(el('span', { class: 'w-result is-right' }, el('strong', { text: 'Within guidance' })));
      });
      W.clear(out);
      var pOver = tp > MAX_PAGES, wOver = tw > MAX_WORDS;
      out.appendChild(el('p', { class: 'w-result' + (pOver ? ' is-wrong' : ' is-right') }, [
        el('span', { class: 'w-result-label', text: 'Total pages ' }), el('strong', { text: W.fmt(tp, 1).replace(/\.0$/, '') + ' of 35' }),
        el('span', { class: 'w-result-note', text: pOver ? ' Over the limit by ' + W.fmt(tp - MAX_PAGES, 1).replace(/\.0$/, '') + ': the last pages would not be read.' : ' ' + W.fmt(MAX_PAGES - tp, 1).replace(/\.0$/, '') + ' left.' })
      ]));
      out.appendChild(el('p', { class: 'w-result' + (wOver ? ' is-wrong' : ' is-right') }, [
        el('span', { class: 'w-result-label', text: 'Total words ' }), el('strong', { text: W.fmt(tw) + ' of 3,500' }),
        el('span', { class: 'w-result-note', text: wOver ? ' Over the limit by ' + W.fmt(tw - MAX_WORDS) + ': the words beyond 3,500 would not be read.' : ' ' + W.fmt(MAX_WORDS - tw) + ' left.' })
      ]));
      var store = {};
      CRITERIA.forEach(function (c) { store[c.key] = values[c.key]; });
      save('budget', store);
    }
    update();
  });

  // ------------------------------------------------------------------ criterion checklists
  var CHECKS = {
    A: [
      ['a1', 'Photographs of my real persona having trouble with the existing product'],
      ['a2', 'Persona explained: characteristics, context, preferences, motivations and requirements'],
      ['a3', 'Interview, survey or observation evidence, both qualitative and quantitative'],
      ['a4', 'Task analysis that measures (times, forces, sizes, counts), not only describes'],
      ['a5', 'Storyboard of the task showing the issues, with no extended writing'],
      ['a6', 'Four to six existing products tested, with annotated images of the testing'],
      ['a7', 'Successes and weaknesses identified for every key feature'],
      ['a8', 'Short summary of findings across features (materials, size, adjustability, joining, aesthetics)']
    ],
    B: [
      ['b1', 'Problem statement gives the current situation'],
      ['b2', 'Problem statement gives the current problem'],
      ['b3', 'Summary of the research that shows the problem is real'],
      ['b4', 'Problem statement does not name or design the solution'],
      ['b5', 'Every requirement marked essential or desirable'],
      ['b6', 'Every requirement measurable, so a test could show it met'],
      ['b7', 'Every requirement tied to a piece of research, sources footnoted'],
      ['b8', 'User experience findings included; no requirement points at one predetermined answer']
    ],
    C: [
      ['c1', 'Three best ideas, each answering the problem statement'],
      ['c2', 'Ideas genuinely different, about one to two pages each'],
      ['c3', 'Sketches, drawings, CAD or images, annotated in ten words or fewer each'],
      ['c4', 'Each idea modelled and tested with the user'],
      ['c5', 'Further research or feedback shown driving development'],
      ['c6', 'Differences between ideas explained in words against the specification'],
      ['c7', 'Annotated presentation drawing of the idea taken forward, and why it was chosen']
    ],
    D: [
      ['d1', 'Several model, test, refine cycles shown'],
      ['d2', 'Every iteration tested with the real user against named requirements'],
      ['d3', 'What changed after each test, and why, is visible'],
      ['d4', 'Formal orthographic drawings with dimensions for every component'],
      ['d5', 'Assembled and exploded drawings showing how the parts go together'],
      ['d6', 'Parts list, and every part in it appears in a drawing'],
      ['d7', 'About one to two images per page; only dimension drawings in landscape']
    ],
    E: [
      ['e1', 'Redesign presented as though to a third-party manufacturer'],
      ['e2', 'Key features annotated comprehensively, about two to three images per page'],
      ['e3', 'Original and redesign shown together, annotated'],
      ['e4', 'Each improvement tied to a problem found in criterion A'],
      ['e5', 'Shows how the user is meant to use it and why it suits them better'],
      ['e6', 'No new materials, features or claims; within the 200-word guide']
    ]
  };

  W.register('ia-checklist', 'Criterion checklists', function (body) {
    var state = load().checks || {};
    var wrap = el('div');
    W.append(body, [W.intro('Tick each item when the evidence is on the page, not when you plan it. The items come from the evidence the guide requires for each strand and from the department\'s advice.'), wrap,
      W.source('Source: IB Design technology guide, clarifications for criteria A to E; department guidance.')]);
    CRITERIA.forEach(function (c) {
      var items = CHECKS[c.key];
      var count = el('span', { class: 'w-result-note', role: 'status', 'aria-live': 'polite' });
      var list = el('ul', { style: 'list-style:none;padding-left:0;margin:0.3rem 0 0.9rem' });
      items.forEach(function (it) {
        var id = 'ia-check-' + it[0];
        var box = el('input', { type: 'checkbox', id: id });
        box.checked = !!state[it[0]];
        box.addEventListener('change', function () { state[it[0]] = box.checked; save('checks', state); refresh(); });
        list.appendChild(el('li', { style: 'margin:0.25rem 0;display:flex;gap:0.5rem;align-items:flex-start' }, [box, el('label', { for: id, text: it[1] })]));
      });
      function refresh() {
        var n = items.filter(function (it) { return state[it[0]]; }).length;
        count.textContent = ' ' + n + ' of ' + items.length + ' done';
      }
      wrap.appendChild(el('h4', { style: 'margin:0.6rem 0 0' }, [document.createTextNode(c.name), count]));
      wrap.appendChild(list);
      refresh();
    });
  });

  // ------------------------------------------------------------------ timeline
  var PHASES = [
    { name: 'A Empathize', weeks: 6 },
    { name: 'B Defining the project', weeks: 2 },
    { name: 'C Ideation and modelling', weeks: 4 },
    { name: 'D Designing a solution', weeks: 6 },
    { name: 'E Presenting a solution', weeks: 2 },
    { name: 'Final assembly and checks', weeks: 2 }
  ];
  function parseDate(s) {                       // 'YYYY-MM-DD' -> local midnight
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return isNaN(d.getTime()) ? null : d;
  }
  function isoDate(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addDays(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function dayDiff(a, b) {                      // whole days from a to b, safe across clock changes
    return Math.round((Date.UTC(b.getFullYear(), b.getMonth(), b.getDate()) - Date.UTC(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);
  }
  function show(d) { return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }); }

  W.register('ia-timeline', 'Plan your project', function (body) {
    var saved = load().timeline || {};
    var today = new Date();
    var startIn = el('input', { type: 'date', class: 'w-num', id: 'ia-start', value: saved.start || isoDate(today), style: 'width:auto' });
    var endIn = el('input', { type: 'date', class: 'w-num', id: 'ia-end', value: saved.end || isoDate(addDays(today, 24 * 7)), style: 'width:auto' });
    var controls = el('div', { class: 'w-calc-inputs' }, [
      el('div', { class: 'w-num-row' }, [el('label', { class: 'w-num-label', for: 'ia-start', text: 'Start date' }), startIn]),
      el('div', { class: 'w-num-row' }, [el('label', { class: 'w-num-label', for: 'ia-end', text: 'Final deadline' }), endIn])
    ]);
    var chart = el('div', { class: 'w-chart' });
    var out = W.status('w-readout');
    W.append(body, [
      W.intro('Enter the date you start and your final deadline. The tool spreads the six phases in the department\'s proportions (6 : 2 : 4 : 6 : 2 : 2 weeks) and gives a hand-in date at the end of each. <strong>This is a starting plan: your teacher\'s dates override it.</strong>'),
      controls, chart, out,
      W.source('Proportions: the department\'s plan for one cohort, about 24 teaching weeks. Dates are worked out in your local time.')
    ]);
    startIn.addEventListener('input', draw); endIn.addEventListener('input', draw);
    function draw() {
      W.clear(chart); W.clear(out);
      var s = parseDate(startIn.value), e = parseDate(endIn.value);
      if (!s || !e) { out.appendChild(el('p', { text: 'Enter both dates to see the plan.' })); return; }
      var span = dayDiff(s, e);
      if (span < 14) { out.appendChild(el('p', { class: 'w-result is-wrong', text: 'The deadline must be at least two weeks after the start date.' })); return; }
      save('timeline', { start: startIn.value, end: endIn.value });
      var total = PHASES.reduce(function (t, p) { return t + p.weeks; }, 0), acc = 0;
      var rows = PHASES.map(function (p) {
        var from = addDays(s, Math.round(span * acc / total));
        acc += p.weeks;
        var to = addDays(s, Math.round(span * acc / total));
        return { name: p.name, from: from, to: to, days: dayDiff(from, to) };
      });
      // bar
      var Wd = 480, H = 76, padL = 8, padR = 8, barY = 10, barH = 30;
      var root = W.svg('svg', { viewBox: '0 0 ' + Wd + ' ' + H, class: 'w-svg', role: 'img', 'aria-label': 'Bar showing the six project phases in proportion between the start date and the deadline' });
      var sx = function (d) { return padL + dayDiff(s, d) / span * (Wd - padL - padR); };
      rows.forEach(function (r, k) {
        var x1 = sx(r.from), x2 = sx(r.to);
        root.appendChild(W.svg('rect', { x: x1.toFixed(1), y: barY, width: Math.max(1, x2 - x1).toFixed(1), height: barH, class: k % 2 ? 'w-fill' : 'w-fill-accent' }));
        W.text(root, (x1 + x2) / 2, barY + barH / 2 + 5, k < 5 ? r.name.charAt(0) : 'Final', 'w-text', 'middle');
      });
      W.text(root, padL, H - 8, show(s), 'w-text-small', 'start');
      W.text(root, Wd - padR, H - 8, show(e), 'w-text-small', 'end');
      chart.appendChild(root);
      // list
      var ol = el('ol', { style: 'margin:0.2rem 0 0;padding-left:1.3rem' });
      rows.forEach(function (r, k) {
        var last = k === rows.length - 1;
        ol.appendChild(el('li', { style: 'margin:0.3rem 0' }, [
          el('strong', { text: r.name }),
          document.createTextNode(': ' + show(r.from) + ' to ' + show(r.to) + ' (about ' + W.fmt(r.days / 7, 1).replace(/\.0$/, '') + ' weeks). '),
          el('span', { class: 'w-result-note', text: last ? 'Final version due ' + show(e) + '.' : 'Section due ' + show(r.to) + '.' })
        ]));
      });
      out.appendChild(ol);
      var weeks = span / 7;
      if (weeks < 18) out.appendChild(el('p', { class: 'w-result is-wrong', text: 'That is about ' + W.fmt(weeks) + ' weeks, well short of the department\'s 24. Talk to your teacher about how the phases should be squeezed.' }));
    }
    draw();
  });

  // ------------------------------------------------------------------ which criterion?
  W.register('ia-sorter', 'Which criterion?', function (body) {
    W.sorter(body, {
      intro: 'Each item is a piece of evidence from a design project. Decide which criterion it belongs in.',
      shuffle: true,
      categories: [{ key: 'A', label: 'A' }, { key: 'B', label: 'B' }, { key: 'C', label: 'C' }, { key: 'D', label: 'D' }, { key: 'E', label: 'E' }],
      items: [
        { text: 'Photographs of the user struggling to open a jar with the existing opener', cat: 'A', why: 'Images of the persona with their issues are required evidence for the persona strand.' },
        { text: 'Six frames showing each step of the user loading a dishwasher, with timings', cat: 'A', why: 'A storyboard built on a measured task analysis belongs to Empathize.' },
        { text: 'Five rival products tested for grip force, with annotated photographs', cat: 'A', why: 'Testing a range of existing products is the third strand of criterion A.' },
        { text: 'A statement of the situation, the problem and the research proving it is real', cat: 'B', why: 'That is the problem statement, the first strand of Defining the project.' },
        { text: 'Essential: the lid opens with a torque under 1.5 N m (persona\'s measured limit)', cat: 'B', why: 'A prioritised, measurable requirement tied to research belongs to the design specification.' },
        { text: 'Three annotated sketches of different clip mechanisms, each with a card model', cat: 'C', why: 'A range of feasible redesign ideas with fidelity models is criterion C.' },
        { text: 'The user\'s comments on three foam models, compared against the specification', cat: 'C', why: 'Evaluating the ideas through testing and user feedback is the second strand of C.' },
        { text: 'Annotated presentation drawing of the idea chosen to develop, and why', cat: 'C', why: 'Identifying the idea to take forward ends criterion C.' },
        { text: 'Version 3 of the 3D-printed handle, tested by the user and changed after the test', cat: 'D', why: 'Iterative fidelity models tested with the user are criterion D.' },
        { text: 'A dimensioned orthographic drawing of the hinge pin with a parts list', cat: 'D', why: 'Formal drawings for a third-party manufacturer are the second strand of D.' },
        { text: 'A rendered view of the final product with its key features annotated', cat: 'E', why: 'Presenting the redesign with annotated key features is criterion E.' },
        { text: 'The original and the redesign side by side, each change tied to a problem from A', cat: 'E', why: 'Comparing the redesign with the existing product is the second strand of E.' }
      ],
      source: 'Examples are invented for this book.'
    });
  });
})();


/* ---- product-analysis.js ---- */
/* Paper 2 product analysis practice: everyday products, each with a description, a drawing and a
   set of structured parts with mark schemes, one file each in assets/widgets/products/. Every product, question and answer is an invented example
   written for this book (dimensions and masses are plausible, not taken from a real product).
   Each part is tagged with the syllabus statement(s) it tests; parts that need HL-only content carry hl: true. */
(function () {
  'use strict';
  var W = window.DTW;
  var el = W.el, clear = W.clear;

  // ------------------------------------------------------------------ topics (for the summary)
  var TOPICS = {
    'A1.1': 'Ergonomics', 'C1.2': 'Inclusive design',
    'A3.1': 'Materials', 'B3.1': 'Materials',
    'A3.2': 'Structures', 'B3.2': 'Structures',
    'A3.3': 'Mechanisms', 'B3.3': 'Mechanisms',
    'A3.4': 'Electronics', 'B3.4': 'Electronics',
    'A4.1': 'Manufacturing', 'B4.1': 'Manufacturing', 'C4.1': 'Manufacturing',
    'C2.1': 'Sustainability', 'C2.2': 'Sustainability',
    'A2.1': 'User-centred design', 'B1.1': 'User-centred design',
    'C3.1': 'Product analysis',
    'A2.2': 'Prototyping', 'B2.2': 'Prototyping', 'B2.1': 'Design process',
    'C1.1': 'Responsibility', 'C1.3': 'Beyond usability', 'C3.2': 'Life-cycle analysis'
  };
  function topicOf(code) { var m = /^([A-C]\d\.\d)/.exec(code); return (m && TOPICS[m[1]]) || 'Other'; }

  function P(cmd, marks, q, codes, ans, hl) { return { cmd: cmd, marks: marks, q: q, codes: codes, ans: ans, hl: !!hl }; }
  function L(x1, y1, x2, y2, c) { return '<line class="' + (c || 'w-line-soft') + '" x1="' + x1 + '" y1="' + y1 + '" x2="' + x2 + '" y2="' + y2 + '"/>'; }
  function T(x, y, s, a) { return '<text class="w-text-small" x="' + x + '" y="' + y + '"' + (a ? ' text-anchor="' + a + '"' : '') + '>' + s + '</text>'; }
  function SVG(label, inner) { return '<svg class="w-svg" viewBox="0 0 340 230" role="img" aria-label="' + label + '">' + inner + '</svg>'; }

  // ------------------------------------------------------------------ the products
  // Each product is its own file in assets/widgets/products/ (NN-id.js), pushed onto window.DTPRODUCTS as
  // { order, make(P, L, T, SVG) }. They are built on first use, so the order in which files load does not matter.
  var PRODUCTS = null;
  function products() {
    if (!PRODUCTS) PRODUCTS = (window.DTPRODUCTS || []).slice().sort(function (a, b) { return a.order - b.order; })
      .map(function (d) { return d.make(P, L, T, SVG); });
    return PRODUCTS;
  }

  // ------------------------------------------------------------------ the widget
  function readLevel() {
    try { var p = JSON.parse(localStorage.getItem('dt-textbook-progress') || '{}'); return p && p.level === 'SL' ? 'SL' : 'HL'; }
    catch (e) { return 'SL'; }
  }

  // ------------------------------------------------------------------ saved results (docs/briefs/TOOL-USE-BRIEF.md)
  // dt-textbook-pa: a list, newest last, of finished products: { d: day, p: product id, l: level,
  // s: marks scored, m: marks available, k: { chapter code: [scored, available] } }. Self-marked; this device only.
  var PA_KEY = 'dt-textbook-pa', PA_MAX = 40;
  var DAY = /^\d{4}-\d{2}-\d{2}$/, CH = /^[A-C]\d\.\d$/;
  function realDay(s) {
    if (!DAY.test(s)) return false;
    var d = new Date(s + 'T00:00:00');
    return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2) === s;
  }
  function cleanRec(r) {
    if (!r || typeof r !== 'object' || !realDay(r.d) || typeof r.p !== 'string' || !/^[a-z0-9-]{1,30}$/.test(r.p)) return null;
    var m = Math.round(Number(r.m)), sc = Math.round(Number(r.s));
    if (!(m > 0 && m <= 200 && sc >= 0 && sc <= m)) return null;
    var k = {};
    Object.keys(r.k && typeof r.k === 'object' ? r.k : {}).forEach(function (c) {
      var v = r.k[c], a = Array.isArray(v) ? Math.round(Number(v[0])) : NaN, b = Array.isArray(v) ? Math.round(Number(v[1])) : NaN;
      if (CH.test(c) && b > 0 && a >= 0 && a <= b) k[c] = [a, b];
    });
    var ks = Object.keys(k).reduce(function (t, c) { return [t[0] + k[c][0], t[1] + k[c][1]]; }, [0, 0]);
    return { d: r.d, p: r.p, l: r.l === 'SL' ? 'SL' : 'HL', s: sc, m: m, k: ks[0] <= sc && ks[1] <= m ? k : {} };
  }
  function loadResults() {
    try { var a = JSON.parse(localStorage.getItem(PA_KEY) || '[]'); return Array.isArray(a) ? a.map(cleanRec).filter(Boolean) : []; } catch (e) { return []; }
  }
  function saveResult(rec) {
    var all = loadResults(); all.push(rec);
    try { localStorage.setItem(PA_KEY, JSON.stringify(all.slice(-PA_MAX))); return true; } catch (e) { return false; }
  }
  function today() { var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function niceDay(s) { return new Date(s + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function pctOf(a, b) { return b ? Math.round(100 * a / b) : 0; }
  function chapterOf(code) { var m = /^([A-C]\d\.\d)/.exec(code); return m ? m[1] : ''; }

  function init(body, W) {
    var state = { level: readLevel(), product: null, i: 0, scores: [], timer: true };
    var box = el('div', { class: 'pa-app' });
    body.appendChild(box);
    var timerId = null;
    function stopTimer() { if (timerId) { clearInterval(timerId); timerId = null; } }

    function partsFor(p) { return p.parts.filter(function (x) { return state.level === 'HL' || !x.hl; }); }
    function marksFor(p) { return partsFor(p).reduce(function (a, x) { return a + x.marks; }, 0); }
    function figure(p) { return el('div', { class: 'w-scenario-figure', html: p.svg }); }
    function minutes(m) { return m * 2; }

    // -------------------------------------------------------------- choose a product
    function chooser() {
      stopTimer(); clear(box);
      var prods = el('div', { class: 'pr-chips' });
      var results = loadResults(), lastOf = {};
      results.forEach(function (r) { lastOf[r.p] = r; });
      products().forEach(function (p) {
        var last = lastOf[p.id];
        var c = W.chip(p.name + ' · ' + marksFor(p) + ' marks', function () { state.product = p; intro(); });
        c.appendChild(el('span', { class: 'pa-last', text: last ? ' · last ' + last.s + '/' + last.m + ' (' + last.l + ', ' + niceDay(last.d) + ')' : ' · not tried yet' }));
        prods.appendChild(c);
      });
      var overview = null;
      if (results.length) {
        var tried = {}, got = 0, all = 0, byCh = {};
        results.forEach(function (r) {
          tried[r.p] = true; got += r.s; all += r.m;
          Object.keys(r.k).forEach(function (c) { var t = byCh[c] || (byCh[c] = [0, 0]); t[0] += r.k[c][0]; t[1] += r.k[c][1]; });
        });
        var weak = null;
        Object.keys(byCh).forEach(function (c) { if (byCh[c][1] >= 3 && (weak === null || byCh[c][0] / byCh[c][1] < byCh[weak][0] / byCh[weak][1])) weak = c; });
        overview = el('div', { class: 'pa-overview' }, [el('p', { class: 'pr-big', text: Object.keys(tried).length + ' of ' + products().length + ' products tried · ' + results.length + ' attempt' + (results.length === 1 ? '' : 's') + ' · ' + pctOf(got, all) + '% of marks, by your own marking' })]);
        if (weak && byCh[weak][0] < byCh[weak][1]) {
          var link = document.querySelector('.book-nav a[data-code="' + weak + '"]');
          var line = el('p', { class: 'pr-note' }, ['Your weakest chapter across these attempts: ']);
          var a = el('a', { href: link ? link.getAttribute('href') : '#', text: weak + (link && link.dataset.title ? ' ' + link.dataset.title : '') });
          line.appendChild(a);
          line.appendChild(document.createTextNode(' (' + byCh[weak][0] + ' of ' + byCh[weak][1] + ' marks). Read it, then try a product that tests it.'));
          overview.appendChild(line);
        }
      }
      var levelSeg = W.segmented('Level', [['SL', 'SL'], ['HL', 'HL']], state.level, function (v) { state.level = v; chooser(); });
      var timerSeg = W.segmented('Timer', [['on', 'Timed (2 min a mark)'], ['off', 'Untimed']], state.timer ? 'on' : 'off', function (v) { state.timer = v === 'on'; timerSeg.update(v); });
      W.append(box, [
        W.intro('Choose a product. Read the description and drawing, then work through its parts one at a time: write an answer, reveal the mark scheme, and mark yourself. At the end you get a summary by topic.'),
        el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Level' }), levelSeg]),
        el('div', { class: 'pr-row' }, [el('span', { class: 'pr-label', text: 'Timer' }), timerSeg]),
        el('p', { class: 'pr-hist', text: state.level === 'HL' ? 'HL: all parts are shown, including those on HL-only topics.' : 'SL: parts that need HL-only topics are hidden. Choose HL to see them.' }),
        overview,
        el('p', { class: 'pr-label', text: 'Products' }), prods,
        W.source('All products, questions and mark schemes are original examples written for this book; sizes and masses are plausible, not those of a real product.')
      ]);
    }

    // -------------------------------------------------------------- product and description
    function intro() {
      stopTimer(); clear(box);
      var p = state.product, n = partsFor(p).length, m = marksFor(p);
      state.i = 0; state.scores = [];
      W.append(box, [
        el('p', { class: 'w-progress', text: 'Product · ' + n + ' parts · ' + m + ' marks · allow ' + minutes(m) + ' minutes' }),
        el('h3', { text: p.name }),
        figure(p),
        el('p', { text: p.desc }),
        el('div', { class: 'w-actions' }, [
          el('button', { type: 'button', class: 'btn-primary', text: 'Start the questions', on: { click: function () { partView(); } } }),
          el('button', { type: 'button', class: 'btn-quiet', text: 'Choose another product', on: { click: chooser } })
        ])
      ]);
    }

    // -------------------------------------------------------------- one part
    function partView() {
      stopTimer(); clear(box);
      var p = state.product, parts = partsFor(p), part = parts[state.i], remaining = part.marks * 120;
      var scored = 0, availSoFar = 0, i;
      for (i = 0; i < state.i; i++) { scored += state.scores[i] || 0; availSoFar += parts[i].marks; }

      var stim = el('div', { class: 'pa-stim', hidden: true }, [figure(p), el('p', { text: p.desc })]);
      var stimBtn = el('button', { type: 'button', class: 'btn-quiet', text: 'Show the product again', 'aria-expanded': 'false' });
      stimBtn.addEventListener('click', function () {
        var open = stim.hasAttribute('hidden');
        if (open) stim.removeAttribute('hidden'); else stim.setAttribute('hidden', '');
        stimBtn.textContent = open ? 'Hide the product' : 'Show the product again';
        stimBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      });

      var clock = el('p', { class: 'pr-clock' });
      var qbox = el('div', { class: 'pr-q' }, [
        el('p', { class: 'pr-qtext', html: '<strong></strong>' }),
        el('p', { class: 'pr-note', text: 'Tests ' + part.codes.join(', ') + ' · ' + topicOf(part.codes[0]) + (part.hl ? ' · HL only' : '') })
      ]);
      qbox.querySelector('strong').textContent = (state.i + 1) + '. ' + part.q + ' [' + part.marks + ']';
      var ta = el('textarea', { class: 'pr-textarea', rows: Math.max(3, part.marks * 2), 'aria-label': 'Your answer to part ' + (state.i + 1), placeholder: 'Write your answer here, as you would in the examination.' });
      var answerBox = el('div', { class: 'pr-answer' });
      var total = el('p', { class: 'w-score' });
      var actions = el('div', { class: 'w-actions' });

      function updateTotal(extra, extraAvail) {
        total.textContent = 'Running total: ' + (scored + extra) + ' / ' + (availSoFar + extraAvail) + ' marks so far';
      }
      updateTotal(0, 0);

      var next = el('button', { type: 'button', class: 'btn-primary', text: state.i + 1 < parts.length ? 'Next part' : 'See the summary', disabled: true });
      next.disabled = true;
      next.addEventListener('click', function () { if (state.i + 1 < parts.length) { state.i++; partView(); } else summary(); });

      var reveal = el('button', { type: 'button', class: 'btn-primary', text: 'Show mark scheme' });
      reveal.addEventListener('click', function () {
        stopTimer(); reveal.disabled = true; reveal.setAttribute('aria-disabled', 'true');
        var list = el('ul');
        part.ans.forEach(function (a) { list.appendChild(el('li', { text: a })); });
        var chips = el('div', { class: 'pr-marks' });
        var chipEls = [];
        for (var k = 0; k <= part.marks; k++) {
          (function (k) {
            var c = W.chip(String(k), function () {
              state.scores[state.i] = k;
              chipEls.forEach(function (x, j) { x.classList.toggle('is-right', j === k); x.setAttribute('aria-pressed', j === k ? 'true' : 'false'); });
              updateTotal(k, part.marks);
              next.disabled = false;
            });
            c.setAttribute('aria-pressed', 'false');
            chipEls.push(c); chips.appendChild(c);
          })(k);
        }
        W.append(answerBox, [
          el('div', { class: 'answer-body' }, [
            el('p', { html: '<strong>Mark scheme.</strong> One mark for each point, up to ' + part.marks + '. Award a point only if it is specific and answers the command term.' }),
            list
          ]),
          el('p', { class: 'pr-label', text: 'Your mark (out of ' + part.marks + ')' }), chips
        ]);
        ta.setAttribute('readonly', '');
      });
      actions.appendChild(reveal);
      actions.appendChild(next);

      W.append(box, [
        el('p', { class: 'w-progress', text: p.name + ' · part ' + (state.i + 1) + ' of ' + parts.length + ' · ' + part.cmd }),
        el('div', { class: 'w-actions' }, [stimBtn]), stim,
        state.timer ? clock : null,
        qbox, ta, answerBox, actions, total
      ]);

      if (state.timer) {
        var tick = function () {
          var m = Math.floor(remaining / 60), s = remaining % 60;
          clock.textContent = (remaining <= 0 ? 'Time. ' : '') + m + ':' + (s < 10 ? '0' : '') + s + ' left at two minutes a mark';
          clock.className = 'pr-clock' + (remaining <= 0 ? ' is-over' : remaining <= 20 ? ' is-low' : '');
          if (remaining <= 0) stopTimer(); else remaining--;
        };
        tick(); timerId = setInterval(tick, 1000);
      }
      ta.focus({ preventScroll: true });
    }

    // -------------------------------------------------------------- summary by topic
    function summary() {
      stopTimer(); clear(box);
      var p = state.product, parts = partsFor(p), byTopic = {}, order = [], got = 0, all = 0;
      parts.forEach(function (x, i) {
        var s = state.scores[i] || 0, t = topicOf(x.codes[0]);
        if (!byTopic[t]) { byTopic[t] = { got: 0, all: 0 }; order.push(t); }
        byTopic[t].got += s; byTopic[t].all += x.marks; got += s; all += x.marks;
      });
      var pct = function (a, b) { return b ? Math.round(100 * a / b) + '%' : '–'; };

      var topicRows = order.map(function (t) {
        return el('tr', null, [el('td', { text: t }), el('td', { class: 'num', text: String(byTopic[t].got) }), el('td', { class: 'num', text: String(byTopic[t].all) }), el('td', { class: 'num', text: pct(byTopic[t].got, byTopic[t].all) })]);
      });
      var partRows = parts.map(function (x, i) {
        return el('tr', null, [el('td', { text: String(i + 1) }), el('td', { text: x.cmd }), el('td', { text: topicOf(x.codes[0]) }), el('td', { text: x.codes.join(', ') }), el('td', { class: 'num', text: (state.scores[i] || 0) + ' / ' + x.marks })]);
      });

      var weak = null;
      order.forEach(function (t) {
        var r = byTopic[t].got / byTopic[t].all;
        if (byTopic[t].all >= 3 && (weak === null || r < byTopic[weak].got / byTopic[weak].all)) weak = t;
      });
      // save the result (by chapter) and find the previous attempt at this product
      var byCh = {};
      parts.forEach(function (x, i) { var c = chapterOf(x.codes[0]); if (!c) return; var t = byCh[c] || (byCh[c] = [0, 0]); t[0] += state.scores[i] || 0; t[1] += x.marks; });
      var before = loadResults().filter(function (r) { return r.p === p.id; }).pop() || null;
      var saved = saveResult({ d: today(), p: p.id, l: state.level, s: got, m: all, k: byCh });
      var compare = before
        ? el('p', { class: 'pr-note pa-compare', text: 'Last time (' + before.l + ', ' + niceDay(before.d) + '): ' + before.s + ' / ' + before.m + ' (' + pctOf(before.s, before.m) + '%). This time: ' + got + ' / ' + all + ' (' + pctOf(got, all) + '%).' })
        : null;
      var savedNote = el('p', { class: 'pr-note', text: saved ? 'Saved on this device, with your other results, under Products.' : 'This browser is not letting the page save, so this result is not kept.' });

      var note = weak && byTopic[weak].got < byTopic[weak].all
        ? 'Your weakest topic here was ' + weak + ' (' + byTopic[weak].got + ' of ' + byTopic[weak].all + '). Read the chapter for the codes in that row of the second table, then try the part again without the mark scheme.'
        : 'You scored full marks on every topic with three or more marks. Try the same product at the other level, or choose another.';

      W.append(box, [
        el('p', { class: 'w-progress', text: p.name + ' · summary' }),
        el('p', { class: 'pr-big', text: got + ' / ' + all + ' marks (' + pct(got, all) + ')' }),
        el('p', { class: 'pr-note', text: 'These marks are your own, so they are only as reliable as your marking. At two minutes a mark this product is a ' + minutes(all) + '-minute task.' }),
        compare, savedNote,
        el('table', { class: 'w-table' }, [
          el('thead', null, el('tr', null, [el('th', { text: 'Topic' }), el('th', { class: 'num', text: 'Scored' }), el('th', { class: 'num', text: 'Available' }), el('th', { class: 'num', text: '%' })])),
          el('tbody', null, topicRows)
        ]),
        el('p', { class: 'pr-note', text: note }),
        el('div', { style: 'overflow-x:auto', tabindex: '0', role: 'region', 'aria-label': 'Marks by part' }, el('table', { class: 'w-table' }, [
          el('thead', null, el('tr', null, [el('th', { text: 'Part' }), el('th', { text: 'Command term' }), el('th', { text: 'Topic' }), el('th', { text: 'Statements' }), el('th', { class: 'num', text: 'Mark' })])),
          el('tbody', null, partRows)
        ])),
        el('div', { class: 'w-actions' }, [
          el('button', { type: 'button', class: 'btn-primary', text: 'Try this product again', on: { click: intro } }),
          el('button', { type: 'button', class: 'btn-quiet', text: 'Choose another product', on: { click: chooser } })
        ])
      ]);
    }

    chooser();
  }

  // ------------------------------------------------------------------ for the practice-papers page (study.js)
  // A product marked full: true is paper length: its SL parts total 25 marks and all its parts 40, so two
  // products make the guide's 50 (SL) or 80 (HL) marks. The brief explains the choice; the guide does not fix it.
  var FULL = { SL: 25, HL: 40 };
  function partsAt(p, level) { return p.parts.filter(function (x) { return level === 'HL' || !x.hl; }); }
  function marksAt(p, level) { return partsAt(p, level).reduce(function (a, x) { return a + x.marks; }, 0); }
  function sizes() {        // tools/check_bank.py: every full product must be 25 and 40
    return products().map(function (p) { return { id: p.id, full: !!p.full, sl: marksAt(p, 'SL'), hl: marksAt(p, 'HL'), parts: p.parts.length }; });
  }
  // Write every part of the chosen products, then mark them all: opts { ids, level, onWritten, onDone({ s, m, ch }) }
  function paper(stage, opts) {
    var prods = opts.ids.map(function (id) { return products().filter(function (p) { return p.id === id; })[0]; }).filter(Boolean);
    var answers = [], items = [];
    prods.forEach(function (p, pi) { partsAt(p, opts.level).forEach(function (x, xi) { items.push({ p: p, pi: pi, x: x, n: xi + 1 }); }); });
    clear(stage);
    var write = el('div', { class: 'pp-write' });
    prods.forEach(function (p, pi) {
      W.append(write, [el('h3', { text: 'Product ' + (pi + 1) + ': ' + p.name }), el('div', { class: 'w-scenario-figure', html: p.svg }), el('p', { text: p.desc })]);
      items.forEach(function (it, k) {
        if (it.pi !== pi) return;
        var q = el('p', { class: 'pr-qtext' }, el('strong'));
        q.firstChild.textContent = (pi + 1) + '.' + it.n + ' ' + it.x.q + ' [' + it.x.marks + ']';
        var ta = el('textarea', { class: 'pr-textarea', rows: Math.max(3, it.x.marks * 2), 'aria-label': 'Answer to question ' + (pi + 1) + '.' + it.n });
        ta.addEventListener('input', function () { answers[k] = ta.value; });
        W.append(write, [el('div', { class: 'pr-q' }, [q, el('p', { class: 'pr-note', text: 'Tests ' + it.x.codes.join(', ') + (it.x.hl ? ' · HL only' : '') })]), ta]);
      });
    });
    var done = el('button', { type: 'button', class: 'btn-primary', text: 'Finish writing and mark my answers' });
    W.append(write, [el('div', { class: 'w-actions' }, done)]);
    stage.appendChild(write);
    done.addEventListener('click', function () { if (opts.onWritten) opts.onWritten(); mark(); });

    function mark() {
      clear(stage);
      var scores = [], total = el('p', { class: 'w-score', 'aria-live': 'polite' });
      var finish = el('button', { type: 'button', class: 'btn-primary', text: 'See my results', disabled: true });
      var all = items.reduce(function (a, it) { return a + it.x.marks; }, 0);
      function update() {
        var n = scores.filter(function (v) { return v !== undefined; }).length, got = scores.reduce(function (a, v) { return a + (v || 0); }, 0);
        total.textContent = n + ' of ' + items.length + ' parts marked · ' + got + ' / ' + all + ' marks so far';
        finish.disabled = n < items.length;
      }
      stage.appendChild(el('p', { class: 'pr-note', text: 'Mark each answer against its mark scheme: one mark for each point that is specific and answers the command term. Be strict: mark only what is on the page.' }));
      items.forEach(function (it, k) {
        var chips = el('div', { class: 'pr-marks', role: 'group', 'aria-label': 'Your mark for ' + (it.pi + 1) + '.' + it.n });
        var chipEls = [];
        for (var v = 0; v <= it.x.marks; v++) (function (v) {
          var c = W.chip(String(v), function () { scores[k] = v; chipEls.forEach(function (x, j) { x.classList.toggle('is-right', j === v); x.setAttribute('aria-pressed', j === v ? 'true' : 'false'); }); update(); });
          c.setAttribute('aria-pressed', 'false'); chipEls.push(c); chips.appendChild(c);
        })(v);
        var q = el('p', { class: 'pr-qtext' }, el('strong')); q.firstChild.textContent = (it.pi + 1) + '.' + it.n + ' ' + it.x.q + ' [' + it.x.marks + ']';
        var mine = el('div', { class: 'pp-mine' }); mine.textContent = answers[k] && answers[k].trim() ? answers[k] : '(no answer written)';
        W.append(stage, [el('div', { class: 'pr-q' }, [q, el('p', { class: 'pr-label', text: 'Your answer' }), mine,
          el('div', { class: 'answer-body' }, [el('p', { html: '<strong>Mark scheme</strong> (up to ' + it.x.marks + ')' }), el('ul', null, it.x.ans.map(function (a) { return el('li', { text: a }); }))]),
          el('p', { class: 'pr-label', text: 'Your mark' }), chips])]);
      });
      W.append(stage, [total, el('div', { class: 'w-actions' }, finish)]);
      update();
      stage.scrollIntoView({ block: 'start' });
      finish.addEventListener('click', function () { results(scores); });
    }

    function results(scores) {
      clear(stage);
      var got = 0, all = 0, ch = {};
      prods.forEach(function (p, pi) {
        var ps = 0, pm = 0, k1 = {};
        items.forEach(function (it, k) {
          if (it.pi !== pi) return;
          var c = chapterOf(it.x.codes[0]), v = scores[k] || 0;
          ps += v; pm += it.x.marks;
          if (c) { var a = k1[c] || (k1[c] = [0, 0]); a[0] += v; a[1] += it.x.marks; var b = ch[c] || (ch[c] = [0, 0]); b[0] += v; b[1] += it.x.marks; }
        });
        got += ps; all += pm;
        saveResult({ d: today(), p: p.id, l: opts.level, s: ps, m: pm, k: k1 });     // each product joins the product-analysis history
      });
      var rows = Object.keys(ch).sort().map(function (c) {
        var link = document.querySelector('.book-nav a[data-code="' + c + '"]');
        return el('tr', null, [el('td', null, el('a', { href: link ? link.getAttribute('href') : '#', text: c + (link && link.dataset.title ? ' ' + link.dataset.title : '') })),
          el('td', { class: 'num', text: ch[c][0] + ' / ' + ch[c][1] }), el('td', { class: 'num' + (ch[c][0] < ch[c][1] / 2 ? ' tv-low' : ''), text: pctOf(ch[c][0], ch[c][1]) + '%' })]);
      });
      W.append(stage, [
        el('p', { class: 'pr-big', text: got + ' / ' + all + ' marks (' + pctOf(got, all) + '%)' }),
        el('p', { class: 'pr-note', text: 'These marks are your own, so they are only as reliable as your marking. Saved on this device with your other papers, and each product also in your product-analysis results.' }),
        el('div', { class: 'table-wrap', tabindex: '0', role: 'region', 'aria-label': 'Marks by chapter' }, el('table', { class: 'w-table' }, [
          el('thead', null, el('tr', null, [el('th', { text: 'Chapter' }), el('th', { class: 'num', text: 'Marks' }), el('th', { class: 'num', text: '%' })])), el('tbody', null, rows)]))
      ]);
      stage.scrollIntoView({ block: 'start' });
      if (opts.onDone) opts.onDone({ s: got, m: all, ch: ch });
    }
  }
  window.DTPA = {
    products: function (level) { return products().map(function (p) { return { id: p.id, name: p.name, marks: marksAt(p, level), full: !!p.full }; }); },
    paper: paper, sizes: sizes
  };

  W.register('product-analysis', 'Paper 2 product analysis', init);
})();


/* ---- products/01-bottle.js ---- */
/* Paper 2 product 1: water bottle. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 1, make: function (P, L, T, SVG) {
  return {
    id: 'bottle', name: 'Insulated water bottle', full: true,
    desc: "This 750 ml bottle is a double-walled vessel made from 304 (18/8) stainless steel. The outer and inner walls are each 0.4 mm thick and are separated by a 4 mm gap from which the air has been removed. The two shells are welded together at the neck, and the outer shell has a matt powder-coated finish. The bottle is 73 mm in diameter and, with its lid, 290 mm tall. The opening is 42 mm wide. The lid is polypropylene (PP) with a ribbed surface, a replaceable silicone seal and a stainless steel carry loop. Empty, the bottle weighs 450 g. The maker claims that cold drinks stay cold for 24 hours and hot drinks stay hot for 12 hours. It costs £20–£30 and is bought by commuters, students and walkers, who use it every day for years in place of single-use plastic bottles. A spare lid and seal cost £4.",
    svg: SVG('Section through an insulated bottle showing the lid with its seal, the outer wall, the vacuum gap and the inner wall; not to scale',
      '<rect class="w-fill" x="70" y="70" width="80" height="140" rx="14"/>' +
      '<rect class="w-line-soft" x="77" y="77" width="66" height="126" rx="10"/>' +
      '<rect class="w-fill-accent" x="80" y="38" width="60" height="32" rx="5"/>' +
      L(90, 44, 90, 64) + L(100, 44, 100, 64) + L(110, 44, 110, 64) + L(120, 44, 120, 64) + L(130, 44, 130, 64) +
      '<path class="w-line" d="M96 38 C96 14 124 14 124 38" fill="none"/>' +
      L(80, 70, 140, 70, 'w-line-warm') +
      L(124, 24, 168, 22) + T(172, 26, 'Steel carry loop') +
      L(140, 54, 168, 52) + T(172, 56, 'PP lid, ribbed') +
      L(138, 71, 168, 80) + T(172, 84, 'Silicone seal') +
      L(150, 105, 168, 108) + T(172, 112, 'Outer wall 0.4 mm') +
      L(146, 135, 168, 138) + T(172, 142, 'Vacuum gap 4 mm') +
      L(140, 165, 168, 168) + T(172, 172, 'Inner wall 0.4 mm') +
      T(10, 224, 'Section, not to scale')),
    parts: [
      P('State', 1, "State one property of 304 stainless steel that makes it suitable for holding drinks.", ['A3.1.5'], [
        "Corrosion resistance (it does not rust) or low reactivity, so it is food safe and does not taint the drink."]),
      P('Identify', 1, "The 73 mm diameter was chosen using the span of a hand closing around the bottle. Identify whether this is static or dynamic anthropometric data.", ['A1.1.2'], [
        "Dynamic (functional) data, because grip span is measured with the hand in action, not at rest."]),
      P('Outline', 2, "Outline how the vacuum gap reduces the loss of heat from a hot drink.", ['A3.1.4'], [
        "A vacuum contains almost no particles, so heat cannot be conducted (or carried by convection) across the gap.",
        "The two steel walls touch only at the welded neck, so the only conduction path is through thin, narrow steel and very little heat flows along it."]),
      P('Justify', 2, "Justify the ribbed surface on the lid.", ['A1.1.6', 'A1.1.7'], [
        "The ribs add friction, so a user with cold, wet or weak hands needs less grip force to turn the lid (strength, muscle control).",
        "The ribs can be felt, so the sense of touch shows the user where to grip and gives the lid a secure feel."]),
      P('Explain', 3, "The lid has a silicone seal in a groove. Before a mould tool for the lid is paid for, the designer wants to show that the seal does not leak. Explain how a prototype could be used to test this, naming a rapid prototyping process.", ['A2.2.4', 'A2.2.6'], [
        "A functional (performance) prototype is needed, made at full size, because whether the seal leaks depends on the true dimensions of the groove, the seal and the thread.",
        "It is tested by filling the bottle with water, closing the lid, then tipping, shaking and opening and closing it many times, and recording any leaks so that the result can be compared with the specification.",
        "A rapid prototyping process such as FDM (or SLA, for a smoother sealing surface) prints the lid from the CAD file with no tooling, so a change to the groove can be made in CAD in the morning and tested the same day; the printed plastic is not PP, so the result must be treated with caution."]),
      P('Explain', 3, "After several years the silicone seal hardens and the bottle begins to leak, although the steel body is undamaged. Explain how the spare lid and seal, which cost £4, affect the obsolescence of the bottle and its triple bottom line.", ['C1.1.3'], [
        "The leak is functional obsolescence: wear has stopped the bottle doing its job, although the body still looks sound.",
        "Without a spare, a sound bottle would be thrown away, which wastes the steel and the energy used to make it (planet) and costs the user a new £20–£30 bottle (people).",
        "The £4 part keeps the bottle in use, so the maker sells fewer bottles to each customer but earns a smaller sale from the spare and keeps the customer's trust, which protects its reputation (profit)."]),
      P('Describe', 3, "Describe how the outer shell could be formed from stainless steel sheet by press-forming (deep drawing).", ['A4.1.8'], [
        "A circular blank is cut from the sheet and clamped over a die by a blank holder.",
        "A punch forces the blank into the die cavity, so the metal flows into a cup shape.",
        "Further draws, with annealing between them because stainless steel work hardens, lengthen the cup into a tall tube (accept instead that the metal is stretched, not cut, so little is wasted)."], true),
      P('Explain', 3, "Explain how the design of the bottle supports a circular economy.", ['C2.2.2'], [
        "Thick-enough stainless walls last for years, so the bottle is designed for longevity and fewer products are made and thrown away.",
        "A spare lid and seal are sold, so the parts that wear can be replaced and repaired instead of discarding the whole bottle.",
        "It replaces single-use bottles, and the steel can be recycled at the end of its life."]),
      P('Analyse', 4, "Analyse the bottle by identifying two strengths and two weaknesses, using the description. [Base your points on function, performance, usability, features or materials.]", ['C3.1.3'], [
        "Strength 1, linked to the description: for example insulation keeps drinks cold for 24 hours or hot for 12 hours (performance).",
        "Strength 2, linked to the description: for example durable steel with a replaceable seal and a lid that lasts for years (materials, features).",
        "Weakness 1, linked to the description: for example a 450 g empty mass is heavy to carry daily (function, usability).",
        "Weakness 2, linked to the description: for example the 42 mm opening is too narrow for a hand to clean the inside or to add ice (usability), or the price of £20–£30."]),
      P('Calculate', 3, "In an invented inventory for the bottle, raw material extraction, manufacture, transport and disposal together release 6.0 kg of CO₂e, and use (washing) releases 0.2 kg of CO₂e a year. Calculate the CO₂e for each year of service if the bottle lasts (a) 1 year and (b) 5 years, and explain what the result shows about the effect of its life.", ['C3.2.2'], [
        "(a) 6.0 + 0.2 = 6.2 kg CO₂e in 1 year, so 6.2 kg CO₂e per year.",
        "(b) Total over 5 years = 6.0 + (5 × 0.2) = 7.0 kg CO₂e.",
        "7.0 ÷ 5 = 1.4 kg CO₂e per year of service (the fixed impacts are shared over more years), so the longer the bottle lasts, the lower the impact of each year, because making it, not washing it, is the larger share."], true),
      P('Explain', 3, "The two steel shells are welded together at the neck, and the silicone seal in the lid is held in a groove so that it can be taken out. Explain how these two joints affect design for disassembly.", ['C4.1.4', 'C4.1.1'], [
        "A weld is a permanent joint, so the two shells cannot be separated without cutting them; a leak that lets air into the vacuum gap cannot be repaired, and the bottle is discarded.",
        "A seal that can be removed is a reversible joint, so a worn part is replaced instead of the whole bottle, which extends its life.",
        "Different materials stay separable: the silicone seal, PP lid and steel loop can be taken apart for recycling, and the welded shells are one material, so they can be recycled together without mixing."], true),
      P('Evaluate', 6, "Evaluate the choice of stainless steel rather than PET plastic or glass for the body of this bottle.", ['A3.1.3', 'B3.1.3', 'C2.1.1'], [
        "Strength: steel is tough and survives drops, whereas glass would shatter.",
        "Strength: steel can be formed into a double wall that holds a vacuum and withstands boiling drinks; PET cannot hold hot drinks or a vacuum.",
        "Strength: it lasts for years and replaces many single-use bottles, and steel can be recycled.",
        "Limitation: the bottle costs £20–£30 against under £1 for a PET bottle, and making one steel bottle takes far more energy than making one PET bottle, so it must be reused many times to pay back.",
        "Limitation: it is much heavier (450 g against about 25 g for a PET bottle) and cannot be seen through.",
        "A judgement is reached: for daily long-term use the steel bottle is justified, but for occasional use it is not."]),
      P('Discuss', 6, "Discuss which stages of the life cycle of this bottle a designer should concentrate on to reduce its environmental impact.", ['C3.2.1', 'C3.2.2', 'C4.1.5'], [
        "Raw material extraction: stainless steel comes from mined ore, and mining and smelting cause resource depletion and global warming potential; the designer can use recycled steel or less material (the walls are only 0.4 mm).",
        "Manufacture: forming, welding and powder-coating use energy and produce scrap and coating waste, so fewer and simpler processes lower this stage.",
        "Distribution and transport: a bottle of 450 g is light and compact, so this stage is usually a small share for a durable product.",
        "Use and maintenance: washing uses a little water and energy each year, so a long life matters more than any saving in use, because it spreads the impacts of making the bottle over many years of service; the spare lid and seal support this.",
        "Disposal and recycling: steel can be recycled, and making the lid, seal and loop easy to separate (design for disassembly) lets each material be recovered.",
        "A judgement is reached, for example that extraction and manufacture are the hotspot for a bottle with a small use stage, so the designer's best action is to make it last for many years and to be recycled at the end."], true)
    ]
  };
} });


/* ---- products/02-chair.js ---- */
/* Paper 2 product 2: camping chair. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 2, make: function (P, L, T, SVG) {
  return {
    id: 'chair', name: 'Folding camping chair', full: true,
    desc: "This folding camping chair has a frame of 19 mm aluminium alloy tube with a 1.2 mm wall, joined at the pivots by steel rivets. The seat and back are one piece of 600D polyester fabric with a polyurethane coating, double-stitched into sleeves around the side rails. Two armrests carry a mesh cup holder. The seat is 480 mm wide and 430 mm above the ground, and the back is 800 mm high. The chair folds in about five seconds to 850 × 130 × 110 mm and carries in a bag with a shoulder strap. Its mass is 2.1 kg. The maker rates it for 110 kg, and in laboratory tests a frame failed at 220 kg. An XL version has a seat 560 mm wide and a 150 kg rating. The chair costs £25–£40 and is bought by campers, anglers, festival-goers and families.",
    svg: SVG('Side view of a folding camping chair with crossed legs, a fabric seat and back, an armrest with a cup holder and a pivot rivet',
      L(30, 210, 300, 210) +
      '<line class="w-line" x1="208" y1="92" x2="112" y2="210"/>' +
      '<line class="w-line" x1="112" y1="128" x2="208" y2="210"/>' +
      '<line class="w-line" x1="112" y1="128" x2="100" y2="34"/>' +
      '<line class="w-line" x1="118" y1="92" x2="208" y2="92"/>' +
      '<path class="w-line-accent" d="M112 124 Q160 140 208 124"/>' +
      '<path class="w-line-accent" d="M104 40 Q116 85 112 124"/>' +
      '<rect class="w-fill-warm" x="176" y="95" width="22" height="14" rx="3"/>' +
      '<circle class="w-fill-warm" cx="151" cy="162" r="5"/>' +
      L(200, 100, 220, 56) + T(222, 54, 'Cup holder') +
      L(160, 134, 220, 108) + T(222, 106, 'Fabric seat') +
      L(156, 164, 220, 160) + T(222, 164, 'Pivot rivet') +
      L(132, 186, 220, 196) + T(222, 200, '19 mm alloy tube') +
      T(10, 224, 'Folds to 850 × 130 × 110 mm')),
    parts: [
      P('Identify', 1, "The chair is made in a regular size and an XL size. Identify the strategy the maker uses to fit a range of users.", ['A1.1.4'], [
        "A range of sizes (the regular and XL versions)."]),
      P('State', 1, "State the property of aluminium alloy that makes the frame lighter than a steel frame of the same size.", ['A3.1.4'], [
        "Its lower density."]),
      P('Outline', 2, "Outline which percentile of sitting hip breadth should set the 480 mm seat width, and why.", ['A1.1.5', 'A1.1.3'], [
        "The 95th percentile of sitting hip breadth of the intended users, because seat width is a clearance dimension.",
        "If the largest user fits between the armrests, everyone smaller fits as well."]),
      P('Explain', 3, "Explain why polyester with a polyurethane coating is a suitable fabric for a chair used outdoors.", ['A3.1.5'], [
        "Polyester absorbs far less water than natural fibres such as cotton, so it does not rot, swell or sag when it is wet.",
        "Because it holds little water it dries quickly and stays light to carry after rain.",
        "The polyurethane coating adds water resistance, so rain runs off instead of soaking through."]),
      P('Discuss', 4, "The regular chair has a seat 480 mm wide, and the maker also sells an XL version with a seat 560 mm wide. Discuss why the maker does not simply make one chair for the 50th percentile user.", ['C1.2.2', 'C1.2.3'], [
        "The 50th percentile is the median of one measurement; nobody is median on every dimension at once, and a chair made for the middle excludes the users at the ends of the range, here the larger users.",
        "A second size designed for the extreme (the XL, with a wider seat and a 150 kg rating) lets those users sit safely and comfortably.",
        "An advantage: more people can buy a chair that fits them, so the market is larger, and a chair that fits the largest users is often also comfortable for others.",
        "A limit: two sizes cost more to make and stock, and some users will still be excluded, because inclusive design is not always possible.",
        "A judgement is reached, for example that two sizes are better than one median chair, because the extra cost is small beside the number of people who can then sit comfortably."]),
      P('Explain', 4, "Before any aluminium tube is bought, the designer wants to test the folding action and the width of the seat. Explain how a full-size prototype made from cheap materials could be used, and what it could not show.", ['B2.2.2', 'B2.2.6'], [
        "It is built at full size (1:1), because how a chair fits the body and how it folds cannot be judged at any other scale.",
        "It is a functional, low-fidelity model, for example card or timber strips for the legs and cloth for the seat, because the cheapest model that answers the question is the right one.",
        "It is tested with users, for example people of different sizes who sit, fold and unfold it, while the designer records the time taken, any errors and their comments, and compares them with the specification.",
        "A limit: cheap materials cannot show the strength, the mass of 2.1 kg or the 110 kg rating, which need a performance model in the real material."]),
      P('Describe', 3, "Describe the forces acting in the legs, in the fabric seat and in the side rails when a person sits down.", ['A3.2.4'], [
        "The legs are in compression, because they are squeezed along their length by the load.",
        "The fabric seat is in tension, because it is stretched taut between the side rails.",
        "The side rails are in bending, because they carry the load across their span between the legs."], true),
      P('Apply', 2, "Apply the safety factor (SF) formula to the chair, using the rated load and the failure load given in the description.", ['A3.2.9', 'B3.2.5'], [
        "SF = ultimate load ÷ allowable load = 220 kg ÷ 110 kg.",
        "SF = 2 (a ratio, so no unit)."], true),
      P('Calculate', 4, "A short length of the frame tube is tested in tension, within its elastic range. The wall of the tube has a cross-sectional area of 67 mm² and the gauge length is 100 mm. A load of 2.35 kN extends the gauge length by 0.05 mm. Calculate Young's modulus of the alloy, in GPa.", ['B3.2.2'], [
        "Stress = F ÷ A = 2350 N ÷ 67 mm² = 35 N/mm² (35 MPa).",
        "Strain = extension ÷ original length = 0.05 ÷ 100 = 0.0005.",
        "E = stress ÷ strain = 35 ÷ 0.0005 = 70,000 MPa.",
        "E = 70 GPa (accept 70 or 70.1 GPa)."], true),
      P('Discuss', 6, "The frame is most likely to fail where the legs cross and are riveted at the pivot, and a loose or worn pivot ends the life of many folding chairs. Discuss how the pivot could be redesigned to make the frame stronger and the chair easier to repair.", ['B3.2.1', 'C4.1.4'], [
        "The load is concentrated at the rivet hole in a thin 1.2 mm wall, so this is where the structure is weakest and where strengthening has most effect.",
        "Strengthening the joint, for example a larger rivet, a washer that spreads the load or a second rivet.",
        "Strengthening the tube locally, for example a thicker wall, an inner sleeve or a reinforcing plate at the pivot only, which adds mass only where it is needed.",
        "Repair: a rivet is a permanent joint, so a worn pivot cannot be replaced; a bolt with a locking nut or a screw-in pivot pin can be tightened or replaced, which is design for disassembly and lengthens the life of the chair.",
        "Trade-offs: a larger pivot, a sleeve or a plate add mass to a chair that is carried (2.1 kg) and cost to a £25–£40 product, and a bolt can work loose in use if it is not locked.",
        "A judgement is reached, for example that a washer or sleeve with a locking-nut bolt gives most strength and repairability for little extra mass."], true),
      P('Analyse', 4, "Analyse the usability of the chair by applying two of the five usability objectives (learnability, efficiency, memorability, errors, satisfaction).", ['B1.1.4'], [
        "The first objective is named correctly, for example efficiency.",
        "Evidence from the description supports it, for example the chair folds in about five seconds and carries in one bag.",
        "The second objective is named correctly, for example learnability or satisfaction.",
        "Evidence supports it, for example the folding action is obvious so no instructions are needed, or the cup holder in the armrest keeps a drink at hand."]),
      P('Evaluate', 6, "Evaluate the choice of aluminium alloy rather than powder-coated steel for the frame.", ['A3.1.3', 'B3.1.3', 'C2.2.4'], [
        "The lower density gives a mass of 2.1 kg, which matters for a product carried to a campsite.",
        "Aluminium forms a protective oxide layer and resists corrosion in damp conditions, whereas a coated steel frame rusts where the coating chips.",
        "Aluminium costs more per kilogram, which pushes up the price in a £25–£40 market.",
        "Steel is stiffer and stronger, so thinner tube would reach the 110 kg rating, but the aluminium tube needs a thicker wall to match it.",
        "Aluminium is easily recycled using far less energy than making new metal, but making new aluminium is energy-intensive.",
        "A judgement is reached, for example that aluminium is justified for a carried product but steel would suit a cheaper chair that is rarely moved."])
    ]
  };
} });


/* ---- products/03-bike.js ---- */
/* Paper 2 product 3: balance bike. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 3, make: function (P, L, T, SVG) {
  return {
    id: 'bike', name: "Child's balance bike", full: true,
    desc: "This balance bike is for children aged two to five. It has no pedals, so the child sits astride it and pushes along with their feet. The frame is aluminium alloy tube welded into a single triangle, and the whole bike weighs 3.0 kg. The two 12-inch (305 mm) wheels have moulded plastic hubs and EVA foam tyres that cannot puncture. The saddle height adjusts from 300 mm to 410 mm with a quick-release clamp, and the handlebar has two height settings. The rubber grips are 24 mm in diameter. A steering limiter stops the handlebar turning more than 45° each way. There is a footrest bracket. The bike costs £60–£100 and is bought by parents and grandparents. A child normally uses it for two or three years, and it is often handed to a younger sibling or sold on.",
    svg: SVG('Side view of a balance bike with two small wheels, an alloy frame, an adjustable saddle and handlebar grips',
      '<circle class="w-line-warm" cx="80" cy="170" r="42"/><circle class="w-fill" cx="80" cy="170" r="8"/>' +
      '<circle class="w-line-warm" cx="260" cy="170" r="42"/><circle class="w-fill" cx="260" cy="170" r="8"/>' +
      '<line class="w-line" x1="140" y1="102" x2="225" y2="95"/>' +
      '<line class="w-line" x1="225" y1="95" x2="120" y2="162"/>' +
      '<line class="w-line" x1="140" y1="102" x2="120" y2="162"/>' +
      '<line class="w-line" x1="120" y1="162" x2="80" y2="170"/>' +
      '<line class="w-line" x1="140" y1="102" x2="80" y2="170"/>' +
      '<line class="w-line" x1="225" y1="95" x2="260" y2="170"/>' +
      '<line class="w-line" x1="140" y1="96" x2="140" y2="104"/>' +
      '<rect class="w-fill-accent" x="118" y="86" width="44" height="10" rx="5"/>' +
      '<line class="w-line" x1="225" y1="95" x2="225" y2="68"/>' +
      '<line class="w-line" x1="212" y1="66" x2="240" y2="66"/>' +
      '<rect class="w-fill-warm" x="204" y="62" width="10" height="8" rx="2"/>' +
      '<rect class="w-fill-warm" x="238" y="62" width="10" height="8" rx="2"/>' +
      '<rect class="w-fill-accent" x="135" y="164" width="36" height="6" rx="3"/>' +
      L(50, 48, 128, 84) + T(10, 40, 'Adjustable saddle') +
      L(238, 60, 262, 40) + T(214, 36, 'Grips 24 mm') +
      T(164, 82, 'Alloy frame') + L(185, 85, 185, 98) +
      T(200, 224, 'EVA foam tyre')),
    parts: [
      P('Identify', 1, "Identify the percentile of two-year-olds' inside leg length that should set the lowest saddle height.", ['A1.1.3'], [
        "The 5th percentile, so that the smallest child's feet can reach the ground."]),
      P('Identify', 1, "Identify whether the frame is a frame, shell or solid structure.", ['A3.1.2'], [
        "A frame structure (a skeleton of welded tubes)."]),
      P('Outline', 2, "Outline two reasons why the designer used adjustability instead of a range of sizes.", ['A1.1.4'], [
        "A child grows quickly, so one bike can fit for two or three years instead of the parents having to buy a bigger one.",
        "One adjustable frame fits siblings and second-hand buyers of different sizes, and the maker avoids the tooling and stock of several frame sizes."]),
      P('Outline', 2, "The grips are 24 mm in diameter, a size that the smallest two-year-olds can hold. Outline how a design for extremes strategy led to this size, and one benefit of the strategy for riders who are not at the extreme.", ['C1.2.3'], [
        "The designer started from the most demanding users, the children with the smallest hands and the weakest grip (the 5th percentile end), and then checked that the size also works for older riders, instead of designing for the average child.",
        "A benefit for others: a grip that the youngest child can hold securely is also easy to hold for an older child and for a parent who steers the bike, so one grip serves the whole age range (the curb-cut effect)."]),
      P('Outline', 2, "The designer is writing a primary persona of a typical rider and parent before drawing the next version. Outline how the persona could guide the design, and one disadvantage of using it.", ['A2.1.5'], [
        "The persona is a profile built from research (for example age, leg length, how the parent stores and carries the bike, what each wants and finds hard) and is used early to check each decision against one person, so the team designs for the same user.",
        "A disadvantage, for example that it is only as good as the research behind it and, if written from assumptions, becomes a stereotype; or that one persona cannot stand for every child and parent."]),
      P('Justify', 2, "Justify the use of injection moulding for the plastic wheel hubs.", ['A4.1.8', 'A4.1.11'], [
        "Hubs are made in large numbers, so the cost of the steel mould is spread over many parts and the cost of each is low.",
        "A complex hub shape with bearing seats and ribs is made in one operation to a repeatable accuracy, with little finishing."], true),
      P('Explain', 3, "Explain why EVA foam tyres suit a bike for young children.", ['A3.1.6'], [
        "EVA is elastic, so it compresses over bumps and returns to its shape.",
        "The compression absorbs shock, giving a smoother and safer ride.",
        "The tyre holds no air, so it cannot puncture and needs no pump, which makes the bike reliable for parents who are not cyclists."]),
      P('Explain', 4, "Explain how the design takes account of two limits on the capabilities of young children.", ['A1.1.6'], [
        "The first limit is named, for example strength: a young child cannot lift or steer a heavy bike.",
        "The design response is explained, for example the 3.0 kg mass is about a fifth to a quarter of a two- to four-year-old's body mass, light enough for the child to pick the bike up after a fall.",
        "The second limit is named, for example muscle control: a child makes large, uncontrolled movements of the arms.",
        "The design response is explained, for example the steering limiter at 45° stops the front wheel turning across the frame, and the 24 mm grips suit small hands."]),
      P('Explain', 4, "Explain how user observation and interviews with parents could each be used to improve the next version of the bike.", ['A2.1.4'], [
        "Observation: watching children ride shows how they really sit, push and fall.",
        "It suits this group because a two-year-old cannot describe problems in words, and what children do differs from what adults expect.",
        "Interviews: parents can be asked about storage, transport, cost and how long the bike was used.",
        "Parents are the buyers and see the child using it every day, so they give detail about needs that observation alone cannot show."]),
      P('Evaluate', 6, "Evaluate the bike using the triple bottom line (people, profit, planet).", ['C2.1.3'], [
        "People, with evidence: for example it teaches balance safely and the foam tyres avoid punctures, but the price of £60–£100 excludes some families.",
        "Planet, with evidence: for example aluminium is recyclable, and adjustability and second-hand sales give a long life, but aluminium production is energy-intensive and the EVA tyres are hard to recycle.",
        "Profit, with evidence: for example the maker can charge a premium for a durable bike with resale value, but a bike used for only two or three years limits repeat sales.",
        "A conflict between two of the Ps is identified, for example a longer life is good for the planet but reduces the maker's profit.",
        "A compromise is suggested, for example a take-back scheme or refurbished sales.",
        "A judgement is reached about which P is best served."]),
      P('Outline', 3, "Outline how the four-pleasure framework could be used to make the bike something a child becomes attached to, naming one physio-pleasure, one socio-pleasure and one ideo-pleasure.", ['C1.3.1'], [
        "Physio-pleasure comes from the body and senses, for example the feel of the soft grips, the light weight, or the sound and bounce of the foam tyres.",
        "Socio-pleasure comes from relationships and belonging, for example a design that lets friends and siblings ride together and take turns, or a colour that the child's friends have too.",
        "Ideo-pleasure comes from ideas and values, for example the child's pride in a bike that is theirs for years and can be handed on to a younger sibling, or a bike made honestly from a few simple parts."], true),
      P('Calculate', 4, "The saddle is clamped by a steel quick-release rod 5.0 mm in diameter. With the lever closed the rod is pulled with a force of 1600 N. The steel has an ultimate tensile stress of 400 MPa (an example value). Calculate the safety factor of the rod, and state one reason why a value above 1 is needed in a product used by young children.", ['B3.2.5', 'A3.2.10'], [
        "Cross-sectional area A = π × (2.5)² = 19.63 mm² (π d² ÷ 4).",
        "Working stress σ = F ÷ A = 1600 ÷ 19.63 = 81.5 MPa (accept 81 to 82).",
        "SF = ultimate stress ÷ working stress = 400 ÷ 81.5 = 4.9 (accept 4.8 to 5.0).",
        "A reason, for example it allows for loads larger than expected, such as a child falling on the saddle or a parent over-tightening the clamp, and a failure would drop the child, or it allows for flaws in the material."], true),
      P('Suggest', 6, "Suggest how the attract, converse and transact (ACT) model could be used to design the bike so that a child and a parent respond positively at each stage.", ['C1.3.2'], [
        "Attract (desirability): a feature that makes a child want to ride before using it, for example bright colour, a friendly shape or a bell, with the reason (the first reaction comes from how it looks and feels).",
        "Attract: a second point, for example it attracts parents through a visibly light, sturdy frame that suggests quality at £60 to £100.",
        "Converse (usability): a feature that makes the first ride easy and rewarding, for example a saddle that adjusts without tools so that feet reach the ground, grips sized for small hands, and a steering limiter so a first push does not end in a fall.",
        "Converse: the bike gives clear feedback to the child, for example that it rolls when pushed and balances when the feet are lifted, so the child gains confidence.",
        "Transact (usefulness): the reason to keep it and recommend it, for example it grows with the child over two or three years and is handed on, so the parent feels it was worth buying.",
        "A link to testing, for example the designer would watch children on a prototype at each stage to see whether they pick it up, ride it and keep asking for it."], true)
    ]
  };
} });


/* ---- products/04-kettle.js ---- */
/* Paper 2 product 4: electric kettle. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 4, make: function (P, L, T, SVG) {
  return {
    id: 'kettle', name: 'Electric kettle', full: true,
    desc: "This 1.7 litre variable-temperature kettle is rated at 3000 W on a 230 V supply. The body is polypropylene (PP) and the handle is hollow, so it stays cool. A stainless steel plate in the base is heated by a concealed element. A thermistor in the base measures the water temperature, and a small microcontroller switches the element off through a relay when the chosen temperature is reached (70, 80, 90, 95 or 100 °C). The relay clicks and an LED lights. The kettle sits on a 360° cordless base, and the handle opening is 100 mm wide. Empty, the kettle has a mass of 1.1 kg; full, 2.8 kg. It boils 1.7 litres in about 3.5 minutes. The base is glued and clipped together with no screws. It costs £45–£80 and is bought for family kitchens and offices. Its typical life is five years.",
    svg: SVG('Side view of an electric kettle with a lid, a spout, a hollow handle, a water window and a cordless base containing the element, thermistor and controller',
      '<path class="w-fill" d="M120 60 L220 60 L230 178 L110 178 Z"/>' +
      '<path class="w-fill" d="M220 70 L252 60 L226 92 Z"/>' +
      '<rect class="w-fill-accent" x="125" y="48" width="90" height="12" rx="4"/>' +
      '<path class="w-line" d="M120 72 C70 72 66 150 110 162" fill="none"/>' +
      '<path class="w-line" d="M120 88 C90 90 92 140 114 146" fill="none"/>' +
      '<rect class="w-fill-accent" x="180" y="82" width="14" height="70"/>' +
      '<rect class="w-fill-warm" x="110" y="178" width="120" height="18" rx="6"/>' +
      L(222, 120, 262, 112) + T(264, 116, 'PP body') +
      L(252, 62, 262, 50) + T(264, 48, 'Spout') +
      L(187, 100, 262, 140) + T(264, 144, 'Water window') +
      L(230, 188, 262, 188) + T(264, 192, 'Cordless base') +
      L(76, 90, 52, 42) + T(10, 36, 'Handle, 100 mm opening') +
      T(10, 220, 'Base: element, thermistor, controller')),
    parts: [
      P('State', 1, "State the thermal property of polypropylene that keeps the handle cool to hold.", ['A3.1.4'], [
        "Low thermal conductivity (it is a thermal insulator)."]),
      P('Identify', 1, "The handle opening is 100 mm wide so that a hand fits through it. Identify the percentile of hand breadth that should set this dimension.", ['A1.1.5'], [
        "The 95th percentile, because it is a clearance dimension."]),
      P('Outline', 2, "A full kettle has a mass of 2.8 kg. Outline one reason why this may be a problem for some users, and one design response.", ['A1.1.6'], [
        "Users with weak grip or tired wrists (for example older users or children) may not be able to lift and tilt 2.8 kg at arm's length, which is a limit of strength and fatigue.",
        "A design response, for example a smaller capacity or lighter kettle, a handle shaped to keep the wrist straight, or a pour-over lever."]),
      P('Outline', 2, "Outline two stakeholders, other than the user, who would help a company to develop the next version of this kettle, and what each could contribute.", ['C3.1.2'], [
        "A stakeholder is identified, for example the manufacturer or production engineer, who can say what changes the factory can make at a reasonable cost (for example moving from glue to screws or snap-fits).",
        "A second stakeholder is identified, for example a service or repair technician, a retailer or a safety tester, with a matching contribution (for example the faults that cause returns, or what users ask for in shops)."]),
      P('Justify', 2, "Justify the use of PP, which melts at about 160 °C, for the kettle body.", ['A3.1.4', 'A3.1.3'], [
        "Water boils at 100 °C, well below the melting point of PP, so the body keeps its shape.",
        "PP has a low density and low thermal conductivity, so the kettle is light and the outside is cooler to touch than a metal body would be."]),
      P('Explain', 3, "Explain one way in which the design of the kettle can reduce the energy it consumes.", ['C2.1.1'], [
        "A feature of the design is named, for example the variable-temperature setting, the thermistor that switches the element off, a minimum fill mark with a water window, or a well-fitting lid.",
        "It is linked to less heat being supplied, for example the water is heated only to the temperature needed, the element stops when the set temperature is reached, or only the water needed is heated.",
        "The reason is given in terms of energy, for example that heating water that is not needed, or water that is already hot enough, wastes energy, so less electrical energy is used for each use."]),
      P('Outline', 2, "Outline how the four-pleasure framework could be used to give users of this kettle one physio-pleasure and one socio-pleasure.", ['C1.3.1'], [
        "Physio-pleasure comes from the body and the senses, for example the comfortable grip of the handle, its cool surface, or the smooth feel of the lid and the click of the relay.",
        "Socio-pleasure comes from relationships with other people, for example a kettle that suits making and sharing hot drinks in an office, or a design that looks welcome on the table when guests visit."], true),
      P('Apply', 3, "Apply P = VI to calculate the current drawn by the kettle when the element is on.", ['B3.4.3'], [
        "Rearrange to I = P ÷ V.",
        "I = 3000 W ÷ 230 V.",
        "I = 13 A (accept 13.0 A)."], true),
      P('Explain', 4, "Explain why the kettle is a closed-loop system and why feedback is needed.", ['A3.4.11', 'A3.4.1'], [
        "It is closed loop because the output (heating) is monitored and the result is fed back to the input.",
        "The thermistor (input) measures the water temperature all the time.",
        "The microcontroller (process) compares it with the chosen temperature.",
        "The relay (output) opens when the temperature is reached. Without feedback the element would heat for a fixed time and the water would be too cool or boil dry for different volumes."], true),
      P('Explain', 4, "Explain how the kettle uses two of the senses to tell the user that the water is ready.", ['A1.1.7', 'A1.1.6'], [
        "Sound: the relay clicks when it opens.",
        "This confirms the change without the user looking, which helps in a busy kitchen.",
        "Vision: the LED lights.",
        "It can be seen from across the room and is a second channel for users with a hearing loss, so the message does not depend on a single sense."]),
      P('Discuss', 4, "Discuss how a safety standard for electrical appliances can help the designer of this kettle to protect users.", ['C1.1.2'], [
        "A standard sets out tested requirements (for example for insulation, earthing and heat), so the designer works to a known safe level instead of guessing.",
        "It applies to the hazards of this kettle: a 3000 W element, hot water and steam, and mains voltage near water.",
        "A product that meets the standard can be shown to be tested, which builds trust for buyers and may be needed to sell it.",
        "A limit: a standard sets a minimum and cannot cover every misuse, for example a user overfilling the kettle or using it with a damaged cord, so the designer must still carry out their own risk assessment, which means the standard is necessary but not sufficient."]),
      P('Evaluate', 6, "Evaluate the kettle against the principles of a circular economy, given that its base is glued and clipped together and its typical life is five years.", ['C2.2.2', 'C2.2.4'], [
        "Longevity: five years is a fair life for a kettle, but a failed relay or element is likely to mean the whole product is discarded.",
        "Disassembly: with no screws the base cannot be opened to repair it or to separate its materials for recycling.",
        "Materials: PP and the stainless plate can be recycled if they are separated, which is a strength.",
        "The electronic parts (thermistor and controller) are electrical waste and need a take-back or recycling route.",
        "A suggested improvement, for example screws or snap-fits, a replaceable heating base and spare parts.",
        "A judgement is reached about how circular the design is."]),
      P('Discuss', 6, "Discuss the factors that would influence a manufacturer's choice of injection moulding to make the polypropylene body of this kettle.", ['B4.1.4', 'A4.1.11'], [
        "Type of part: the body is a curved, open shell with a spout, so it can be injection moulded in one piece. A hollow handle cannot come out of a simple mould with the body, so it is moulded separately (for example in two halves) and fixed on.",
        "Material: PP is a thermoplastic that melts and flows into a mould and sets when cooled, and can be recycled and reused.",
        "Scale of production: a kettle sold to family kitchens and offices is made in large numbers, so the cost of the steel mould is spread over many bodies and the cost per part is low.",
        "Production system: moulding can be automated, with short cycle times and little labour, so the cost per kettle falls further.",
        "Cost and quality: the mould is expensive and a change of shape means a new mould, but each part is consistent, with a good surface finish and little waste (waste is melted and reused).",
        "A reasoned judgement is reached, for example that injection moulding suits this kettle because of its high volume, and would not suit a small batch."], true)
    ]
  };
} });


/* ---- products/05-earbuds.js ---- */
/* Paper 2 product 5: earbud case. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 5, make: function (P, L, T, SVG) {
  return {
    id: 'earbuds', name: 'Wireless earbud case', full: true,
    desc: "This charging case holds a pair of wireless earbuds. The shell is PC/ABS, 1.5 mm thick, with a matt finish, and measures 60 × 50 × 25 mm. The case weighs 45 g and each earbud 5 g. A magnet in the hinged lid holds it shut, and each earbud sits in a cradle where a small magnet holds it against gold-plated charging contacts. A sealed 500 mAh lithium-polymer battery recharges the buds. A Hall effect sensor detects the lid opening, a small controller decides what to do, and one LED shows the battery level in white, amber or red. The case charges through a USB-C socket from a 5 V supply at up to 0.5 A. The earbuds play for 5 hours and the case gives about four more charges. The set costs £40–£70 and is bought by commuters, students and gym users. The battery is glued in place.",
    svg: SVG('Front view of an open earbud charging case with a lid, two earbuds in their cradles, an LED and a USB-C socket',
      '<rect class="w-fill" x="100" y="120" width="140" height="90" rx="20"/>' +
      '<path class="w-fill-accent" d="M105 118 L130 40 L220 40 L238 118 Z"/>' +
      L(105, 118, 238, 118, 'w-line-warm') +
      '<circle class="w-line" cx="140" cy="162" r="22"/><circle class="w-line" cx="200" cy="162" r="22"/>' +
      '<ellipse class="w-fill-warm" cx="140" cy="158" rx="9" ry="15"/><ellipse class="w-fill-warm" cx="200" cy="158" rx="9" ry="15"/>' +
      '<circle class="w-fill-accent" cx="140" cy="178" r="3"/><circle class="w-fill-accent" cx="200" cy="178" r="3"/>' +
      '<circle class="w-fill-warm" cx="170" cy="198" r="3"/>' +
      '<rect class="w-fill" x="160" y="206" width="20" height="5" rx="2"/>' +
      L(215, 70, 246, 62) + T(248, 66, 'Magnet in lid') +
      L(209, 152, 246, 142) + T(248, 146, 'Earbud cradle') +
      L(203, 178, 246, 172) + T(248, 176, 'Gold contacts') +
      L(173, 198, 246, 198) + T(248, 202, 'LED') +
      L(180, 209, 246, 218) + T(248, 222, 'USB-C socket')),
    parts: [
      P('State', 1, "State one property of gold that makes it suitable for the charging contacts.", ['A3.1.4', 'A3.1.5'], [
        "Good electrical conductivity, or it does not corrode, so the contact stays reliable."]),
      P('Identify', 1, "Identify one sense, other than vision, that tells the user the magnetic lid has closed correctly.", ['A1.1.7'], [
        "Sound (a click) or touch (the lid pulls itself closed)."]),
      P('Outline', 2, "The LED uses white, amber and red to show the battery level. Outline one problem with this and one way to solve it.", ['A1.1.6'], [
        "Users with a red-green colour vision deficiency may not be able to tell red from amber, so colour alone cannot carry the message.",
        "A solution, for example a different number of flashes, a different position or an app message that carries the same information."]),
      P('Outline', 2, "Before making a high-fidelity prototype of the hinged lid and magnet catch, the designer first builds a low-fidelity model. Outline one advantage and one disadvantage of this choice.", ['A2.2.1'], [
        "An advantage, for example a card or foam model costs little and takes minutes, so several lid shapes and magnet positions can be tried and changed early, and testers feel free to criticise it.",
        "A disadvantage, for example a low-fidelity model leaves out the weight, the pull of the real magnet and the click of the real hinge, so it cannot show whether the lid closes with the right feel or survives repeated use."]),
      P('Describe', 3, "Describe a task analysis of putting the earbuds back in the case after use, including one critical point and an improvement.", ['B1.1.5'], [
        "The task is broken into steps in order, for example open the lid, align each earbud with its cradle, lower it and close the lid.",
        "A critical point is identified, for example an earbud that is not seated on the contacts does not charge, and the user finds a flat earbud the next day.",
        "An improvement addresses it, for example a stronger or shaped magnet that pulls the earbud into place, or an LED that confirms charging."]),
      P('Describe', 4, "The case measures 60 × 50 × 25 mm and has a mass of 45 g. Describe a physical prototype that would test (a) how the case feels in the hand and pocket and (b) whether the battery, circuit board and cradles fit inside the shell, giving the scale and the space considerations for each.", ['B2.2.2'], [
        "(a) A full-size (1:1) model, because grip, size and pocket fit cannot be judged at another scale; it can be low fidelity, for example foam or a printed shell, but weighted to about 45 g so that the mass is felt.",
        "It is tried by users with different hand sizes (for example the 5th and 95th percentiles) so that opening and closing the lid and picking the case up are judged.",
        "(b) A model that shows the space inside the shell at full size, with real components or dummy blocks of the same size as the 500 mAh battery, board, sockets and magnets, to check that everything fits within the 1.5 mm walls.",
        "The shape of the cradles and the lid is reproduced faithfully (for example by 3D printing), because a small change of shape changes whether an earbud seats on the contacts; a scale model would hide this."]),
      P('Construct', 3, "Construct two design specification points for the next version of the case, one essential and one desirable, each written so that it can be tested, and state the test for one of them.", ['B2.1.9'], [
        "An essential criterion with a measurable value and unit, for example the case must fit the pocket of a jacket or jeans with an outside size no larger than 60 × 50 × 25 mm, or it must give at least four full recharges of the earbuds.",
        "A desirable criterion with a measurable value, for example a mass under 45 g, or a battery level that can be read without looking at the LED colour.",
        "A test for one of them, for example measure the dimensions with a calliper, or time a full charge cycle with a stopwatch, with a pass level stated (accept a research source, such as a survey of users, for one of the values)."]),
      P('Explain', 3, "Explain why the case is difficult to repair or recycle.", ['C2.2.2', 'C2.2.4'], [
        "The battery is glued in, so it cannot be removed without damaging the case.",
        "When the battery loses capacity after a few hundred charges, the whole case is thrown away, so the product has a short life.",
        "Plastic, magnets, gold plating, a circuit board and a battery are fixed together and are hard to separate for recycling."]),
      P('Apply', 3, "Apply P = VI to calculate the greatest power the case can draw from the USB-C supply.", ['B3.4.3'], [
        "P = V × I.",
        "P = 5 V × 0.5 A.",
        "P = 2.5 W."], true),
      P('Analyse', 4, "Analyse the case as an electronic system by identifying one input, one process and one output and how they work together.", ['B3.4.1', 'A3.4.1', 'A3.4.7', 'A3.4.10'], [
        "Input: the Hall effect sensor detects the magnet in the lid (or the USB-C supply is detected).",
        "Process: the controller reads the sensor and decides what to do.",
        "Output: the LED shows the battery level (or the cradle contacts charge the earbuds).",
        "The parts work together: opening the lid is the signal, so the LED lights only when needed, which saves battery power."], true),
      P('Evaluate', 6, "Evaluate the decision to seal and glue the battery into the case, for the user and for the environment.", ['C2.2.4', 'C2.1.1'], [
        "Benefit: a sealed battery allows a thin, compact, light case and a design that resists dust and splashes.",
        "Benefit: fewer fixings and no battery door make it cheaper to make.",
        "Limitation: the battery fades with use and cannot be replaced, so the case is discarded after perhaps two or three years.",
        "Limitation: lithium batteries contain scarce materials and are a fire and pollution risk if they end up in landfill.",
        "An alternative is suggested, for example screws and a replaceable battery, or a take-back scheme.",
        "A judgement is reached about whether the benefits outweigh the cost to the environment."]),
      P('Outline', 2, "Outline one advantage of design for disassembly for this case, and one way in which the case could be redesigned using the strategy.", ['C4.1.4'], [
        "An advantage, for example the battery can be replaced or the case repaired, so its life is extended, or the plastic, battery and electronics can be separated cleanly for recycling.",
        "A redesign, for example fix the lid and base with screws or clips in place of glue, make the battery a removable module, or mould a recycling code into the plastic parts."], true),
      P('Discuss', 6, "Discuss the environmental impact of the earbud case at three stages of its life cycle, naming an impact category for each.", ['C3.2.1', 'C3.2.2'], [
        "Raw material extraction: a stage named with the materials used, for example lithium and cobalt for the 500 mAh battery, gold for the contacts and oil for the PC/ABS shell.",
        "An impact category for that stage, linked to the cause, for example resource depletion because the metals are finite, or water pollution from mining and refining gold.",
        "Manufacture or distribution: a stage named with its inputs, for example moulding the shell and assembling the board use energy, and a product made in one country and sold in another is transported.",
        "An impact category for that stage, for example global warming potential (CO2 equivalent) from the electricity and fuel used.",
        "Disposal and recycling: because the battery is glued in, the case is thrown away when the battery fades, and it becomes electronic waste that is hard to recycle.",
        "An impact category for that stage, for example soil pollution or ecotoxicity if the lithium battery and metals are landfilled, and a loss of the valuable metals that could have been recovered.",
        "A reasoned judgement is reached about which stage matters most, for example that raw materials and disposal matter more than use, because the case draws little energy while it is used."], true)
    ]
  };
} });


/* ---- products/06-rearlight.js ---- */
/* Paper 2 product 6: bicycle rear light. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 6, make: function (P, L, T, SVG) {
  return {
    id: 'rearlight', name: 'Bicycle rear light', full: true,
    desc: "This USB-rechargeable bicycle rear light clips onto a seatpost with a silicone strap that stretches to fit diameters of 25–35 mm. The housing is a hollow ABS shell, 65 mm long, with a polycarbonate lens. A red LED rated at 25 lumens is driven at 100 mA through a series resistor from a 3.7 V, 250 mAh lithium-ion cell. The two halves of the shell are joined by a welded seam and the lens is glued into the front half, so the cell, which is soldered to the circuit board, cannot be reached without breaking the case. A single 20 mm button on the back cycles through steady, flashing and pulsing modes, and a long press switches the light off. A small microcontroller reads the button and sets the mode. The light runs for about 2.5 hours on steady and 6 hours on flashing, and a full charge from a USB socket takes about two hours. It weighs 38 g and is splash resistant. It costs £10–£20 and is bought by commuters and road cyclists, who often ride in the dark in winter and wear gloves.",
    svg: SVG('Rear view of a bicycle light strapped to a seatpost, showing the red lens, the button and the silicone strap',
      '<rect class="w-fill" x="140" y="14" width="40" height="204"/>' +
      '<rect class="w-fill-accent" x="134" y="62" width="52" height="10" rx="4"/>' +
      '<rect class="w-fill-accent" x="134" y="166" width="52" height="10" rx="4"/>' +
      '<rect class="w-fill" x="105" y="76" width="110" height="88" rx="14"/>' +
      '<rect class="w-fill-warm" x="115" y="86" width="90" height="46" rx="8"/>' +
      '<circle class="w-fill" cx="160" cy="109" r="10"/>' +
      '<circle class="w-fill-accent" cx="160" cy="148" r="8"/>' +
      L(186, 67, 232, 56) + T(234, 54, 'Silicone strap') +
      L(205, 100, 232, 96) + T(234, 100, 'PC lens') +
      L(215, 125, 232, 126) + T(234, 130, 'ABS shell') +
      L(168, 148, 232, 152) + T(234, 156, '20 mm button') +
      L(138, 40, 112, 34) + T(10, 32, 'Seatpost 25–35 mm') +
      T(10, 224, 'View from behind')),
    parts: [
      P('State', 1, "State whether the ABS housing is a frame, shell or solid structure.", ['A3.1.2'], [
        "A shell structure (a hollow case)."]),
      P('Identify', 1, "Identify the electronic output component in the light.", ['A3.4.10'], [
        "The LED."], true),
      P('Outline', 2, "Outline why a single 20 mm button suits a user in winter.", ['A1.1.6'], [
        "Cold and gloves reduce fine muscle control and feeling in the fingers.",
        "A large single button is easy to find and press without precise movements."]),
      P('Explain', 3, "Explain why polycarbonate is a better choice than acrylic for the lens.", ['A3.1.6'], [
        "Polycarbonate is tough, so it absorbs the energy of a knock or drop without cracking.",
        "It is transparent, so light passes out of the lens to be seen from behind.",
        "Acrylic is harder but brittle and could shatter, exposing the electronics and leaving sharp pieces."]),
      P('Explain', 3, "Explain how the colour of the LED and the flashing mode help other road users to see the cyclist.", ['A1.1.7'], [
        "The eye is quick to notice change, so a flashing light stands out against the steady lights of traffic.",
        "A bright red light contrasts strongly with a dark road.",
        "Road users expect red at the rear of a vehicle, so they know at once what they are seeing."]),
      P('Explain', 3, "Before making the housing in ABS, the design team cuts a full-size model from foam and clips it to a seatpost. Explain why a designer might use this low-fidelity prototype first, and state one thing it cannot show.", ['A2.2.1', 'A2.2.4'], [
        "It is quick and cheap to make, so the size, shape and position of the button and strap can be changed many times at almost no cost.",
        "It can be handled, fitted to seatposts and judged by users, which tests the size, proportion and layout before any tooling or electronics is paid for.",
        "Limitation: it is not made of the real materials and has no working parts, so it cannot show the real mass, the brightness of the LED, how the strap grips or whether the shell survives a knock (a high-fidelity prototype is needed for those)."]),
      P('Outline', 3, "Testing shows that users wearing gloves often press the 20 mm button twice and so switch the light off by mistake. Outline how the model, test, refine cycle could be used to improve the button.", ['B2.1.12', 'B2.1.11'], [
        "Model: make a new version of the button or housing, for example a larger or raised button or a different press time, at a fidelity that can answer the question (for example a 3D-printed housing).",
        "Test: ask gloved users to carry out set tasks with it, such as switching on, changing mode and switching off, and record the results as data (for example the number of mistakes), then compare them with the specification.",
        "Refine: change only what the test showed, record what was changed and why, and repeat the loop until the specification point is met."]),
      P('Apply', 4, "The LED needs 2.1 V and the cell supplies 3.7 V. Apply V = IR to calculate the value of the series resistor that limits the current to 100 mA.", ['B3.4.3'], [
        "Voltage across the resistor = 3.7 V − 2.1 V = 1.6 V.",
        "R = V ÷ I.",
        "R = 1.6 V ÷ 0.1 A.",
        "R = 16 Ω."], true),
      P('Analyse', 4, "Analyse the description to identify two ways in which the light may not fully meet the needs of its users.", ['C3.1.6', 'C3.1.4'], [
        "First unmet need identified, for example enough running time for the journey.",
        "Evidence: 2.5 hours steady means a user who rides an hour each way has to charge it after every day's riding, and may forget.",
        "Second unmet need identified, for example fitting a range of bikes, or switching the light off reliably.",
        "Evidence: the strap only fits 25–35 mm, so thinner or aerodynamic seatposts are not covered; or a short press only changes mode and a long press is needed to switch off, which a gloved user can get wrong."]),
      P('Explain', 4, "As the cell discharges, its voltage falls and the LED becomes dimmer. Explain how a light sensor and the microcontroller could keep the brightness steady, and state the type of system this makes.", ['A3.4.11', 'A3.4.7'], [
        "It would be a closed-loop system, because the output (the brightness) is measured and the result is fed back.",
        "A light sensor (for example a photoresistor beside the LED) is the input that measures the brightness of the LED.",
        "The microcontroller (process) compares the reading with the set brightness.",
        "It then changes the current to the LED (the output), for example by switching it on for a longer share of each cycle, until the error is removed, so the light stays as bright as the cell runs down. Because switching a share of each cycle can only dim the LED, it must run below full power when the cell is full, so that there is room to raise it later (accept a sensor that measures the LED current instead of its light)."], true),
      P('Evaluate', 6, "Evaluate the use of a rechargeable lithium-ion cell rather than replaceable AAA batteries.", ['C2.1.1', 'C2.2.2'], [
        "Waste: one rechargeable cell replaces hundreds of disposable cells, so less waste and pollution is created.",
        "Cost to the user: charging from USB is cheaper than buying batteries.",
        "Convenience: no spare batteries to carry, and the housing can be sealed against splashes.",
        "Limitation: the cell fades after a few hundred charges and cannot be replaced, so the whole light is discarded.",
        "Limitation: lithium-ion cells need mined materials and must be recycled carefully, whereas AAA cells can be swapped for rechargeable ones by the user.",
        "A judgement is reached, for example that rechargeable is better for a light used every day, but only if the light can be repaired or recycled."]),
      P('Discuss', 6, "Discuss how design for manufacture strategies could reduce the environmental impact of making, using and disposing of the rear light.", ['C4.1.5', 'C4.1.2', 'C4.1.3', 'C4.1.4'], [
        "Design for process: the ABS shell is moulded, so uniform wall thickness, draft angles, rounded corners and ribs rather than thick walls give fewer rejects and use less material and energy in manufacture.",
        "Design for assembly: fewer parts, snap-fits instead of screws, and a circuit board that drops onto locating pins so it cannot be fitted backwards cut assembly time, errors and the material and energy used.",
        "Design for disassembly: replacing the welded seam and the glued lens with clips or screws, and plugging the cell in as a module, lets the cell be replaced, so the light stays in use for longer (the use stage).",
        "At disposal, a case that opens lets the cell be removed for safe recycling and the ABS and polycarbonate be separated and sorted, especially if the plastics are labelled with a moulded code.",
        "A conflict: a welded and glued case is cheaper to make and keeps water out better, and clips or screws add parts, cost and a place for water to enter, so the strategies pull against each other and against the cost of a £10 to £20 product.",
        "A judgement is reached, for example that a replaceable cell is the change worth most because it extends the life of the whole light, if the seal can be kept splash resistant."], true)
    ]
  };
} });


/* ---- products/07-schoolchair.js ---- */
/* Paper 2 product 7: stackable school chair. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 7, make: function (P, L, T, SVG) {
  return {
    id: 'schoolchair', name: 'Stackable school chair', full: true,
    desc: "This stackable school chair has a one-piece seat and back shell injection moulded in polypropylene (PP) copolymer, 3.5 mm thick, with six ventilation slots in the back. The shell is fixed with four screws to a frame of 20 mm steel tube with a 1.5 mm wall, powder-coated black. The seat is 460 mm high, 400 mm wide and 390 mm deep, and the overall height is 780 mm. The chair weighs 3.8 kg, and each chair added to a stack raises the stack by 90 mm, so ten chairs stack to 1.59 m. The shell flexes slightly under the sitter and returns to shape. Plastic glides on the feet can be replaced, and a recycling code is moulded into the underside of the shell. In a load test the frame, with the shell on it, fails at a downward force of 4.2 kN on the seat, and the maker's maximum intended load for the chair is 1.4 kN (both are example values written for this book). The chair is made in three sizes, with seat heights of 380, 430 and 460 mm, and the 460 mm size described here is the largest, for the tallest students (those over about 1.74 m, an example value). A school pays £18–£30 for each chair and expects it to last about fifteen years.",
    svg: SVG('Side view of a school chair with a curved polypropylene seat and back shell fixed by screws to a steel tube frame with glides on the feet',
      L(40, 210, 310, 210) +
      '<path class="w-line-accent" d="M100 128 C92 100 86 70 90 38"/>' +
      '<path class="w-line-accent" d="M100 128 Q150 136 205 124"/>' +
      '<line class="w-line" x1="82" y1="210" x2="100" y2="128"/>' +
      '<line class="w-line" x1="212" y1="210" x2="200" y2="128"/>' +
      '<line class="w-line" x1="90" y1="176" x2="206" y2="176"/>' +
      '<circle class="w-fill-warm" cx="118" cy="132" r="3"/><circle class="w-fill-warm" cx="188" cy="129" r="3"/>' +
      '<rect class="w-fill-warm" x="76" y="208" width="14" height="5" rx="2"/>' +
      '<rect class="w-fill-warm" x="206" y="208" width="14" height="5" rx="2"/>' +
      L(60, 38, 60, 210) + T(56, 128, '780 mm', 'end') +
      L(160, 133, 232, 100) + T(234, 98, 'PP shell, 3.5 mm') +
      L(122, 133, 232, 126) + T(234, 130, 'Screws') +
      L(206, 176, 232, 166) + T(234, 170, 'Steel tube frame') +
      L(220, 209, 232, 198) + T(234, 202, 'Replaceable glide')),
    parts: [
      P('State', 1, "State the mechanical property that lets the backrest flex under the sitter and then return to shape.", ['A3.1.6'], [
        "Elasticity."]),
      P('Identify', 1, "Identify the strategy the maker uses to fit users of different heights.", ['A1.1.4'], [
        "A range of sizes (three seat heights)."]),
      P('Outline', 2, "Before drawing any chair, the design team writes a persona and a scenario. Outline what each is and how it helps the design of this chair.", ['A2.1.5'], [
        "A persona is a profile of a typical user, built from research, for example a tall 17-year-old pupil whose needs include a seat high enough for their legs and a place for a bag; it keeps the team designing for one real person.",
        "A scenario puts that persona in a particular situation, for example sitting through a double lesson or squeezing between desks, which turns needs into requirements and test criteria before a prototype exists."]),
      P('Outline', 2, "The 460 mm size is for the tallest students. Outline which percentile of lower leg length (popliteal height) of that group should be used to choose the 460 mm seat height, and why.", ['A1.1.3'], [
        "The 5th percentile of popliteal height of the tallest group (seat height is a one-way limit set by the smallest member of the group, like reach: too high and their feet leave the floor).",
        "If the seat is not higher than the shortest lower leg in that group, every student in it can sit with their feet flat on the floor; the smaller sizes (380 and 430 mm) do the same for shorter students, which is why the chair is made in three sizes."]),
      P('Justify', 2, "Justify the use of steel tube rather than solid steel bar for the legs.", ['A3.1.6', 'B3.1.1'], [
        "A tube has high strength and stiffness for its mass, so it is still strong enough for a person's weight (accept, for more depth, that its material lies far from the centre, where it does most to resist bending).",
        "It uses much less steel, so the chair is lighter and cheaper to make and to transport."]),
      P('Describe', 3, "Describe how the shell is made by injection moulding.", ['A4.1.8'], [
        "PP granules are heated until molten and fed forward by a screw.",
        "The molten plastic is injected under high pressure into a closed steel mould.",
        "It cools and solidifies, the mould opens and ejector pins push the shell out."], true),
      P('Explain', 3, "Explain why injection moulding is suitable for the scale of production of this chair.", ['B4.1.3', 'B4.1.4'], [
        "The steel mould is expensive, but the cost is spread over many thousands of chairs when they are mass produced.",
        "Each shell takes under a minute, so output is high and the cost of each is low.",
        "A complex one-piece shape with curves, slots and ribs is made in one step, with consistent quality and little finishing."], true),
      P('Explain', 3, "The manufacturer wants to learn how pupils really use the chairs during lessons. Explain why user observation would give better evidence than a survey, and give one limitation of observation.", ['A2.1.4'], [
        "Observation records what pupils actually do, for example rocking on the back legs, slouching or hooking a bag over the backrest, which they may not notice or may not admit to.",
        "A survey records what pupils say and remember, and answers can be changed by what they think is wanted, so it can differ from behaviour.",
        "Limitation: observation shows what happens but not why, and people can behave differently when watched, so it is checked with interviews or a survey."]),
      P('State', 1, "The frame of the chair is designed with a safety factor of exactly 1. State what this means for the chair.", ['A3.2.10'], [
        "At the maximum intended load the frame would be on the point of failing, with no margin for a defect, wear or an overload."], true),
      P('Apply', 2, "Apply the formula for a safety factor to the load test described to calculate the safety factor of the chair.", ['B3.2.5'], [
        "SF = ultimate load ÷ maximum intended (allowable) load = 4.2 kN ÷ 1.4 kN.",
        "SF = 3 (no unit)."], true),
      P('Analyse', 4, "Analyse how the design of the chair helps students avoid fatigue during a long lesson.", ['A1.1.6', 'A1.1.4'], [
        "The contoured shell spreads the sitter's weight over a wide area, so pressure on the thighs and back is lower.",
        "The curved back supports the spine in a natural posture.",
        "The shell flexes as the student moves, so no single posture is held for a long time.",
        "The seat height lets the feet rest flat with the thighs level, and the ventilation slots let heat and moisture escape."]),
      P('Discuss', 4, "A supplier suggests that the school buys one size of chair, made for the 50th percentile pupil. Discuss whether this would be appropriate.", ['C1.2.2', 'C1.2.3', 'A1.1.4'], [
        "Nobody is at the 50th percentile on every measurement at once, so one median chair would leave the shortest pupils with dangling feet and the tallest with their knees high.",
        "Half the pupils are below the median on any one measurement, so a single median chair is too high or too large for half of them; the average person is a statistic, not a user (and each age band has its own median).",
        "Designing for the extremes, here the 5th and 95th percentile, with a range of sizes (as in the three heights) or adjustment, suits the pupils at the ends and the middle too.",
        "Counterpoint: several sizes cost more to make, store and allocate, and a pupil may use the wrong size, so the school must weigh cost against fit.",
        "A judgement is reached, for example that a range of sizes is more appropriate than a single median chair."]),
      P('Evaluate', 6, "Evaluate the design of the chair from the point of view of a circular economy.", ['C2.2.2', 'C2.2.4', 'B3.1.3'], [
        "Longevity: it is designed to last about fifteen years in heavy daily use.",
        "Repair: the glides, which wear first, can be replaced.",
        "Disassembly: four screws allow the plastic shell and steel frame to be separated and each material recycled.",
        "Stacking cuts storage space and the number of lorry journeys, so reduces transport emissions.",
        "Limitation: PP is only recycled where a collection stream exists, and it is often downcycled; coatings and pigments make recycling harder.",
        "A judgement is reached about how circular the design is."]),
      P('Discuss', 6, "Discuss how designing the chair for process and for assembly could reduce its environmental impact at the manufacture stage.", ['C4.1.5', 'C4.1.2', 'C4.1.3'], [
        "Design for process: the shell has an even 3.5 mm wall and no undercuts, so it moulds cleanly and quickly with few rejects, and less material and energy are wasted as scrap.",
        "Design for process: the slots are moulded in, so no drilling or cutting is needed afterwards, which saves a stage and its energy.",
        "Design for process: one shell does the work of a separate seat and back, so one mould cycle makes it.",
        "Design for assembly: few parts, one type of fastener (four screws) and a shell that fits onto the frame in one move keep assembly time, and the energy and labour it uses, low.",
        "Fewer and simpler parts also mean fewer materials and components to make, transport to the factory and store.",
        "A conflict: an even thin wall may need ribs or a different grade of plastic to keep its stiffness, and the steel mould takes a great deal of energy to make, so the benefit appears only when it is shared over many chairs.",
        "A judgement is reached about how far the strategies reduce impact, for example that they cut the impact of manufacture, but this stage is only one part of the life cycle, so the life of the chair and its use matter as much."], true)
    ]
  };
} });


/* ---- products/08-lunchbox.js ---- */
/* Paper 2 product 8: lunchbox. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 8, make: function (P, L, T, SVG) {
  return {
    id: 'lunchbox', name: 'Lunchbox with silicone seal', full: true,
    desc: "This lunchbox holds 1.2 litres in a box measuring 190 × 140 × 65 mm. The box and lid are injection-moulded polypropylene (PP) with 1.5 mm walls, and a removable silicone seal sits in a groove in the lid. Four clips, each pivoting on a steel pin, hold the lid closed. In tests, the weakest 5% of six-year-olds could press a clip open with a force of 20 N, and each clip needs 15 N. The lid is translucent, a removable divider makes two compartments, and a steam vent opens for microwaving. The box withstands −20 °C to 100 °C, is dishwasher safe and weighs 170 g empty. It costs £8–£15 and is bought by parents for children aged six to ten, and by office workers.",
    svg: SVG('Front view of a lunchbox with a translucent lid, a silicone seal between lid and box, a steam vent and two clips',
      '<rect class="w-fill" x="30" y="112" width="170" height="80" rx="8"/>' +
      '<rect class="w-fill-accent" x="25" y="84" width="180" height="30" rx="8"/>' +
      L(32, 114, 198, 114, 'w-line-warm') +
      '<rect class="w-fill-warm" x="55" y="100" width="16" height="26" rx="3"/>' +
      '<rect class="w-fill-warm" x="159" y="100" width="16" height="26" rx="3"/>' +
      '<rect class="w-line" x="108" y="90" width="24" height="5" rx="2"/>' +
      L(205, 94, 214, 94) + T(216, 98, 'PP lid') +
      L(200, 114, 214, 118) + T(216, 122, 'Silicone seal') +
      L(175, 126, 214, 150) + T(216, 154, 'Clip, 15 N') +
      L(200, 175, 214, 178) + T(216, 182, 'PP box, 1.2 L') +
      T(30, 216, '190 × 140 × 65 mm')),
    parts: [
      P('State', 1, "State one thermal property that polypropylene must have to survive reheating food in a microwave at up to 100 °C.", ['A3.1.4'], [
        "A melting point above 100 °C (about 160 °C for PP)."]),
      P('Identify', 1, "The clips need 15 N to open. Identify the percentile of six-year-olds' thumb force that was used as the basis for this value.", ['A1.1.3'], [
        "The 5th percentile (the weakest 5%)."]),
      P('Outline', 2, "The silicone seal is removable for cleaning. Outline one error this could cause for a user and one way to design it out.", ['B1.1.4'], [
        "The seal may be refitted wrongly, twisted or left out, so the box leaks.",
        "A design response, for example a groove and seal shape that fit only one way, or a seal that clicks into place and shows when it is fitted."]),
      P('Justify', 2, "Justify the use of a translucent lid.", ['A1.1.7'], [
        "Vision lets the user see the contents without opening the box, so food is not spilled or exposed unnecessarily.",
        "A child can find their food quickly and see that the lid is closed correctly."]),
      P('Explain', 3, "Explain why polypropylene and silicone are suitable materials for a box that holds food.", ['A3.1.5'], [
        "Both are chemically unreactive, so they are food safe and do not taint the food.",
        "Neither corrodes, unlike steel, so acidic foods such as tomato do not damage them.",
        "PP absorbs almost no water (low hygroscopy) and silicone resists heat, so both survive repeated washing and microwaving."]),
      P('Describe', 2, "Before a tool is made for the lid, the designer wants to check that a six-year-old can press the seal into its groove and close the clips. Describe a physical prototype of the lid that would answer this, including its scale.", ['A2.2.4', 'B2.2.2'], [
        "It is made at full size (1:1), because grip, reach and fit can only be judged at the size of the real object and the child's hand.",
        "It is a functional model of the lid: the groove and clip positions are made to the true dimensions, for example in printed or machined plastic, with a strip of soft rubber or silicone for the seal, so that children can fit the seal and close the clips."]),
      P('Explain', 4, "A performance prototype of the box is filled with water and tested for leaks. Explain how this prototype could be used to gather data about the seal and the clips, and one limit on what the results show.", ['A2.2.4', 'B2.2.6'], [
        "A test plan states the question and a pass mark first, for example that no water escapes when the closed box is turned upside down and shaken for a set time.",
        "The data are measured, for example the mass of water lost in the test, or the force on a force gauge needed to open each clip, compared with the 15 N in the specification.",
        "Feedback comes from watching children close the lid and from asking them and a parent about what was difficult.",
        "A limit: the prototype is not made of the production material (printed PLA instead of moulded PP), so some results, such as the squeeze that the lid and clip can take, must be retested on a moulded part."]),
      P('Describe', 3, "Describe how the components of the lunchbox could be made and assembled.", ['B4.1.5', 'A4.1.8', 'A4.1.9'], [
        "The box, lid and clips are injection moulded in PP.",
        "The silicone seal is moulded separately and pressed into the groove in the lid.",
        "The clips are assembled by fastening, with steel pins as pivots, and the divider fits by a push fit."], true),
      P('Analyse', 4, "A survey of 40 parents of children aged 6–9 found that 26 said their child could open the box unaided, 31 said the seal was hard to clean and 12 said it had leaked in a bag. Analyse these data to identify the improvements the designer should prioritise.", ['C3.1.4', 'C3.1.6'], [
        "26 of 40 (65%) could open it, so the clips mostly meet the need, but 14 (35%) still cannot, so the clip force may be too high for some.",
        "31 of 40 (77.5%) found the seal hard to clean, the largest problem, probably because food collects in the groove.",
        "12 of 40 (30%) reported leaks, likely linked to the seal being removed for cleaning and refitted wrongly.",
        "A conclusion: priority should go to the seal and groove design, followed by clip force."]),
      P('Evaluate', 6, "Evaluate the removable silicone seal for the user and for the environment.", ['B1.1.4', 'C2.2.2', 'C2.1.1'], [
        "For the user, a removable seal can be cleaned thoroughly, which is more hygienic.",
        "For the user, it can cause errors: refitting wrongly causes leaks, as in the survey.",
        "A worn seal can be replaced, so the box continues in use, which supports repair and longevity.",
        "Silicone is a second material that is not widely recycled and must be separated from the PP, and the seal is easily lost.",
        "A change is proposed with its trade-off, for example a fixed seal would remove refitting errors but would be harder to clean in the groove and could not be replaced when worn.",
        "A judgement is reached about whether the seal's benefits outweigh its problems."]),
      P('Suggest', 3, "Suggest how the attract/converse/transact (ACT) model could be used to design a lunchbox that a six-year-old will want to keep using.", ['C1.3.2'], [
        "Attract (desirability): the form, colour and finish make the child want to pick it up, for example a bright translucent lid and a shape that looks friendly on a table.",
        "Converse (usability): it gives clear feedback and is easy to use, for example clips that click when shut, a seal that fits only one way and a lid a small hand can open.",
        "Transact (usefulness): it proves worth keeping, for example the food arrives intact and warm enough, it survives the dishwasher and a worn seal can be replaced, so the child and parent keep choosing it."], true),
      P('Explain', 3, "The box and lid are injection moulded. A mould would cost £24,000 and each box would then cost £0.35 to make (example values). Explain why injection moulding suits this lunchbox, using the cost per box when 60,000 are made and comparing it with a batch of 500.", ['B4.1.3', 'A4.1.8'], [
        "The steel mould is a large fixed cost that is repaid only by volume, so injection moulding suits mass production.",
        "Cost per box = tool cost ÷ quantity + cost of each = 24,000 ÷ 60,000 + 0.35 = 0.40 + 0.35 = £0.75.",
        "At a batch of 500 the same calculation gives 24,000 ÷ 500 + 0.35 = £48.35 a box, so the process would not suit a small run. A lunchbox sold to many families is made in large numbers."], true),
      P('Discuss', 6, "A company compares this polypropylene lunchbox with a stainless steel box that has the same silicone seal and the same capacity. Discuss, using the stages of a life-cycle analysis, which has the lower environmental impact.", ['C3.2.1', 'C3.2.2'], [
        "A fair comparison uses one functional unit, for example carrying lunch to school for one year, and one boundary, for example cradle to grave.",
        "Raw material extraction: PP comes from crude oil (resource depletion); steel comes from iron ore and other metals, with smelting that needs a large amount of energy and gives a high global warming potential, though recycled content can reduce it.",
        "Manufacture: injection moulding the PP is one energy-using step that makes little scrap, which can be melted and reused; the steel box is formed and joined by other processes, each with its own energy and waste to be listed in the inventory. The silicone seal adds the same impact to both boxes.",
        "Distribution: the PP box is lighter (170 g empty), so less fuel is used for each box moved; a heavier steel box would use more.",
        "Use and maintenance: neither box uses energy in use, so the impact comes from washing (water and electricity), and life matters most: a steel box that lasts longer spreads its fixed impacts over more years, for example a box that lasts twice as long halves its yearly share of the making impacts.",
        "Disposal: steel is widely recycled and PP less often, and the silicone seal is hard to recycle. A conclusion is reached about the stage that matters most, with the conditions (for example how long each box lasts) on which it depends."], true)
    ]
  };
} });


/* ---- products/09-drill.js ---- */
/* Paper 2 product 9: cordless drill. An invented example written for this book: dimensions, speeds and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 9, make: function (P, L, T, SVG) {
  return {
    id: 'drill', name: 'Cordless drill', full: true,
    desc: "This 18 V cordless drill-driver has a housing of glass-filled nylon, moulded as two clamshell halves held together by eight screws. A layer of thermoplastic elastomer (TPE) is moulded over the grip, which is 38 mm in diameter and is held in one hand. The trigger is pressed with the index finger and is joined to a variable resistor: the harder it is pressed, the faster the motor turns, but the speed is not measured. A brushed DC motor turns at 16,000 rpm with no load and drives the chuck through a gearbox. A 12-tooth pinion on the motor shaft drives a 48-tooth gear; on the same shaft as that gear, a 15-tooth pinion drives a 60-tooth gear on the chuck shaft. At full load the motor draws 180 W from the 18 V supply. The 13 mm keyless chuck holds the drill bits, and an LED lights the work. The lithium-ion battery pack (18 V, 2.0 Ah) clips on at the base, charges in about an hour and fits 20 other tools from the same maker; the maker says it keeps 80% of its capacity for about 500 charges. With the battery fitted the drill has a mass of 1.4 kg. It costs £60–£100 and is bought by people who do their own repairs at home and by tradespeople, who may use it for hours at a time on site. It is made on an assembly line at about 40,000 a year.",
    svg: SVG('Side view of a cordless drill showing the chuck with a bit, the gearbox, the motor in a two-part housing, a trigger, a soft grip and a clip-on battery pack',
      L(8, 82, 24, 82, 'w-line') +
      '<rect class="w-fill-warm" x="24" y="70" width="36" height="24" rx="4"/>' +
      '<rect class="w-fill" x="60" y="56" width="176" height="56" rx="14"/>' +
      '<rect class="w-fill-accent" x="116" y="66" width="76" height="36" rx="6"/>' +
      L(60, 84, 90, 84, 'w-line') + L(90, 69, 106, 69, 'w-line') + L(102, 81, 116, 81, 'w-line') +
      '<rect class="w-fill-warm" x="88" y="72" width="4" height="24" rx="1"/>' +
      '<rect class="w-fill-warm" x="88" y="66" width="4" height="6" rx="1"/>' +
      '<rect class="w-fill-warm" x="102" y="59" width="4" height="20" rx="1"/>' +
      '<rect class="w-fill-warm" x="102" y="79" width="4" height="5" rx="1"/>' +
      '<path class="w-fill" d="M178 112 L170 178 L226 178 L234 112 Z"/>' +
      '<rect class="w-fill-warm" x="180" y="122" width="46" height="48" rx="8"/>' +
      '<rect class="w-fill-accent" x="154" y="116" width="12" height="26" rx="4"/>' +
      '<rect class="w-fill-accent" x="150" y="178" width="118" height="30" rx="6"/>' +
      L(40, 70, 30, 40) + T(8, 36, 'Chuck') +
      L(96, 72, 96, 40) + T(70, 36, 'Gearbox') +
      L(154, 66, 154, 40) + T(128, 36, 'DC motor') +
      L(236, 84, 250, 74) + T(252, 72, 'Nylon housing') +
      L(226, 146, 250, 146) + T(252, 150, 'TPE grip') +
      L(154, 134, 110, 180) + T(8, 196, 'Trigger + resistor') +
      T(209, 198, 'Li-ion pack', 'middle') +
      T(20, 130, 'Gears 12/48, 15/60') +
      T(10, 222, 'Side view, not to scale')),
    parts: [
      P('Identify', 1, "The trigger is pressed with the index finger and must be within reach of users with small hands. Identify the percentile that should set the distance from the grip to the trigger.", ['A1.1.3'], [
        "The 5th percentile (of finger reach), because this is a reach dimension: a user who can reach it, from the smallest to the largest, can use the drill."]),
      P('State', 1, "State one property of the TPE that makes it suitable for the layer over the grip.", ['A3.1.6'], [
        "It is soft and elastic (low hardness), so it cushions the hand (accept a property of the same kind, such as flexibility)."]),
      P('Outline', 2, "A tradesperson holds the 1.4 kg drill above their head for several minutes. Outline one limit of the user that this shows, and one design response.", ['A1.1.6'], [
        "Fatigue (or limited strength): holding a mass at arm's length for a long time tires the muscles of the arm and shoulder, so the user loses control or must stop.",
        "A design response, for example a lighter drill or smaller battery, a grip placed so that the mass is carried close to the wrist, or a balanced layout."]),
      P('Outline', 2, "Outline two ways in which a published safety standard for rechargeable battery packs helps the designer of this drill.", ['C1.1.2'], [
        "It collects the knowledge of past failures, so the designer works to tested requirements for hazards such as overheating instead of discovering them again.",
        "It gives a shared, measurable meaning of safe enough, so the designer, the maker and a tester can check the pack against it (accept: it protects against pressure to cut corners)."]),
      P('Explain', 3, "Explain how a designer could use two user research methods to find out how tradespeople use cordless drills on site.", ['A2.1.4'], [
        "A first method is named and what it gives is stated, for example user observation or field research on a building site shows what people actually do, such as the awkward positions in which they work and the workarounds they use.",
        "A second method is named and what it gives is stated, for example a survey of many tradespeople gives numbers on how long they use a drill and which features they want, or an interview gives reasons.",
        "A limit of one of the methods, for example observation is slow and the observer can change behaviour, or a survey shows what people say and not what they do."]),
      P('Explain', 3, "Before a mould for the grip is made, the designer wants to find the most comfortable diameter. Explain how a physical prototype could be used to do this.", ['B2.2.2', 'B2.2.6'], [
        "The prototype is made at full size (1:1), because grip and reach cannot be judged at any other scale.",
        "It is a low-fidelity ergonomic model in a cheap material, for example foam, card or a 3D-printed grip, made with several diameters (for example 34, 38 and 42 mm).",
        "It is tested with users, including those with small hands (near the 5th percentile) and large hands (near the 95th), who rate each grip, and the ratings are compared with the specification."]),
      P('Explain', 3, "After about 500 charges the battery pack has lost 20% of its capacity. Explain how this could make the drill obsolete, and how the clip-on pack and the shared 18 V battery affect the triple bottom line.", ['C1.1.3'], [
        "Loss of capacity is functional obsolescence: wear means the drill no longer does its job for long enough, although the motor and gearbox still work.",
        "The pack clips on and fits 20 other tools, so a worn pack can be replaced alone and the drill is not thrown away, which saves waste and the cost of a new tool (planet and people).",
        "The maker sells packs and tools in one system, which keeps users buying from it, but a pack that fails early would put its reputation at risk (profit)."]),
      P('Discuss', 4, "A user with arthritis finds it hard to press the trigger and to hold the grip. Discuss how designing for extremes could be used to improve the grip and the trigger of this drill.", ['C1.2.3', 'C1.2.1'], [
        "The strategy is to design for the most demanding users (here a user with weak grip, a physical impairment) and then to check that the drill suits everyone else.",
        "A feature is suggested and linked to the need, for example a wider trigger that needs a light force, or a grip with a larger, softer contour that spreads the force.",
        "An advantage: the feature also helps users without an impairment, who tire less (the curb-cut effect), and it widens the market.",
        "A disadvantage, for example a larger trigger or grip adds cost or may be less comfortable for users with small hands, so adjustability or a choice of sizes may be needed.",
        "A judgement is reached, for example that designing for the extreme user is worth it where the feature costs little, with a choice of sizes kept for small hands."]),
      P('Evaluate', 6, "Evaluate the choice of glass-filled nylon moulded in two halves rather than an aluminium alloy for the housing of the drill.", ['A3.1.3', 'B3.1.3', 'A3.1.4'], [
        "A lower density gives a lighter drill, which reduces fatigue for a user holding it for a long time.",
        "Nylon is an electrical insulator, so the housing protects the user from the electrical parts; a metal housing would need extra insulation.",
        "Nylon does not corrode, though it absorbs a little moisture, so it lasts on site.",
        "Cost: a polymer can be moulded in seconds with details such as screw bosses and the grip shape included, so the part is cheaper to make than shaping metal.",
        "A limitation: an aluminium alloy is stiffer and has a higher thermal conductivity, so it would take heat away from the motor, and a nylon housing may bend or wear more under rough use.",
        "Sustainability: aluminium has a high embodied energy but is recycled well; glass fibre in nylon is a composite that is harder to separate and recycle.",
        "A judgement is reached, for example that glass-filled nylon suits a hand tool because of its low mass, its electrical insulation and its low cost, but a heavily used tradesperson's drill may justify a metal gearbox casing."]),
      P('Identify', 1, "The teeth of the gears in the gearbox are straight and cut parallel to the shafts. Identify the type of gear.", ['A3.3.6'], [
        "Spur gears."], true),
      P('Calculate', 3, "Calculate the speed of the chuck, in rpm, when the motor turns at 16,000 rpm with no load.", ['B3.3.4', 'B3.3.2'], [
        "The ratio of the first pair is 48 ÷ 12 = 4 and of the second pair is 60 ÷ 15 = 4.",
        "The ratios of a compound train multiply: 4 × 4 = 16.",
        "Chuck speed = 16,000 ÷ 16 = 1,000 rpm."], true),
      P('Apply', 2, "Apply P = VI to calculate the current drawn by the motor at full load.", ['B3.4.3'], [
        "I = P ÷ V = 180 W ÷ 18 V.",
        "I = 10 A."], true),
      P('Explain', 3, "Explain why the speed control by the trigger is an open-loop system, and what would have to be added to make it closed loop.", ['A3.4.11', 'A3.4.6'], [
        "The trigger moves a variable resistor, which sets the voltage to the motor, so the user sets the input.",
        "The speed of the motor is not measured and fed back, so when the drill is loaded the motor slows and nothing corrects it: the system is open loop.",
        "To make it closed loop, a sensor (for example one that counts the turns of the shaft) would measure the output and return it to a process stage that compares it with the speed asked for and adjusts the supply."], true),
      P('Discuss', 6, "Discuss how the design of the housing and the choice of an assembly line for about 40,000 drills a year could help to lower the cost of making the drill.", ['C4.1.3', 'B4.1.2', 'B4.1.3'], [
        "Design for assembly: fewer parts means fewer steps, for example moulding features that make the halves fit together and the parts self-locating, so a part can only go one way and assembly errors fall.",
        "Fastening: replacing the eight screws with snap-fits, or using screws of a single type and size, saves time and tools and means one fastener to stock.",
        "Scale of production: a product made in large numbers justifies the cost of a mould tool and of a dedicated line, because the cost is shared across many drills.",
        "The assembly line divides the work into small repeated tasks, which is efficient and gives tight control of quality for a standardised product.",
        "Limitations: the set-up cost is high, one fault or breakdown can stop the whole line, and it is slow and costly to change if the design changes; snap-fits add to the cost of the mould.",
        "A reasoned judgement is reached, for example that the line and a design with few parts suit this drill because its volume is high and its design stays the same for years."], true)
    ]
  };
} });


/* ---- products/10-lamp.js ---- */
/* Paper 2 product 10: jointed desk lamp. An invented example written for this book: dimensions and masses are
   plausible, not taken from a real product. Each part is P(command term, marks, question, statement codes,
   mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with full: true is
   paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js.
   Weights use g = 10 N/kg, as the description says. Arithmetic behind the numbers:
   base: pi x 9.0^2 x 0.75 cm^3 = 190.9 cm^3; x 7.85 g/cm^3 = 1.50 kg (15 N).
   spring: 4.0 N x 0.50 m = 2.0 N m; 2.0 / 0.080 = 25 N.
   tipping at 0.35 m: 4.0 x (0.35 - 0.09) = 1.04 N m against 15 x 0.09 = 1.35 N m (stable);
   at 0.50 m: 4.0 x 0.41 = 1.64 N m (tips); limit: 0.09 + 1.35 / 4.0 = 0.4275 m.
   LED string: 12 - 3 x 3.0 = 3.0 V; 3.0 / 0.020 = 150 ohm; 20 strings x 20 mA = 0.40 A; 12 x 0.40 = 4.8 W. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 10, make: function (P, L, T, SVG) {
  return {
    id: 'lamp', name: 'Jointed desk lamp', full: true,
    desc: "This desk lamp is for students and office workers who read and write at a desk. A steel disc base, 180 mm in diameter and 7.5 mm thick, has a mass of 1.5 kg and a powder-coated finish. Two aluminium alloy tube arms, each 250 mm between pivots, are joined to the base and to each other by friction pivots that hold their position when the user lets go, and a parallel linkage keeps the head at the angle it was set to as the arms move. A tension spring on the lower arm pulls on a short bracket 80 mm from the base pivot, so that the arms stay up without being held. The head, which has a mass of 0.4 kg, is pressed from aluminium sheet and doubles as a heat sink. It carries 20 identical strings of three white LEDs, each in series with a resistor, from a 12 V supply from a plug-in adaptor. Each LED drops 3.0 V and each string is to draw 20 mA (example values). The LEDs are built into the head and glued, and are rated for 25 000 hours. A touch switch on the base turns the lamp on and off. The two arms have a mass of 0.3 kg between them, and the lamp costs £25–£45. Where a weight is needed, take g = 10 N/kg.",
    svg: SVG('Side view of a jointed desk lamp with a round steel base, a lower and an upper arm made of parallel bars, a spring beside the lower arm and a head holding the LEDs',
      '<ellipse class="w-fill" cx="90" cy="202" rx="62" ry="12"/>' +
      '<rect class="w-fill" x="28" y="196" width="124" height="7"/>' +
      '<line class="w-line" x1="84" y1="196" x2="138" y2="100"/>' +
      '<line class="w-line" x1="98" y1="196" x2="152" y2="100"/>' +
      '<line class="w-line" x1="144" y1="98" x2="236" y2="68"/>' +
      '<line class="w-line" x1="148" y1="110" x2="240" y2="80"/>' +
      '<circle class="w-fill-accent" cx="91" cy="196" r="6"/>' +
      '<circle class="w-fill-accent" cx="145" cy="104" r="6"/>' +
      '<circle class="w-fill-accent" cx="238" cy="74" r="6"/>' +
      '<line class="w-line" x1="91" y1="196" x2="62" y2="176"/>' +
      '<polyline class="w-line-warm" points="62,176 72.4,173.8 73.3,160.2 86.9,161.8 87.8,148.2 101.4,149.8 102.3,136.2 115.9,137.8 120,128"/>' +
      '<circle class="w-fill-accent" cx="62" cy="176" r="4"/>' +
      '<path class="w-fill" d="M232 56 L294 76 L286 104 L226 88 Z"/>' +
      '<path class="w-fill-warm" d="M230 90 L284 106 L286 100 L228 84 Z"/>' +
      L(260, 62, 268, 38) + T(196, 32, 'Head, 20 LED strings') +
      L(110, 64, 190, 90) + T(10, 58, 'Parallel linkage arms') +
      L(84, 150, 44, 150) + T(10, 164, 'Spring') +
      L(145, 98, 186, 134) + T(150, 148, 'Friction pivot') +
      L(112, 203, 160, 218) + T(150, 226, 'Steel base, 180 mm', 'start')),
    parts: [
      P('State', 1, "The head is pressed from aluminium sheet and also carries heat away from the LEDs. State one property of aluminium that suits it to this job.", ['A3.1.4'], [
        "High thermal conductivity, so heat passes quickly from the LEDs into the head and away into the air."]),
      P('Identify', 1, "The touch switch is on the front edge of the base, within the reach of a seated user. Identify the percentile of arm reach that should set the greatest distance from the user to the switch.", ['A1.1.3', 'A1.1.5'], [
        "The 5th percentile, so that the user with the shortest reach can still touch the switch."]),
      P('Outline', 2, "The pivots are set so that the arms move with one hand and a light push. Outline how a design for extremes strategy supports this decision, and one benefit for users in general.", ['C1.2.3'], [
        "The strategy begins with the most demanding user, for example someone with arthritis or a weak grip who cannot twist a knob or hold a tight joint, and sets the joint force so that this user can move the arms.",
        "Users in general also gain, for example everyone can adjust the lamp quickly with one hand while the other holds a book, which is the curb-cut effect of a feature designed for the extreme."]),
      P('Outline', 2, "Outline one primary research method and one secondary research method that the designer could use to justify aluminium alloy for the arms.", ['B3.1.4'], [
        "A primary method, for example a test on sample tubes of the loaded arm to see how far each sags, or a user trial of a prototype to check that the arm is light enough to move, with what it would show.",
        "A secondary method, for example material data sheets or supplier tables that give density and strength, or published information on cost and recycling, with what it would show."]),
      P('Outline', 2, "Outline one strength and one weakness from a SWOT analysis of the lamp, each supported by a detail from the description.", ['C3.1.3'], [
        "A strength with evidence, for example function and usability: the friction pivots hold any position, so the user can aim the light without a clamp or knob.",
        "A weakness with evidence, for example the LEDs are glued into the head, so if they fail the lamp cannot be repaired, or the lamp costs £25–£45, which may be high for a student (or another weakness of materials or features)."]),
      P('Explain', 3, "Explain why a steel disc rather than a moulded ABS plastic base was chosen for the lamp.", ['B3.1.1', 'B3.1.3'], [
        "Steel has a high density, so a compact base of 180 mm diameter has a mass of 1.5 kg and holds the lamp steady, whereas a plastic base would need a much larger volume to reach the same mass.",
        "Steel plate is cheap and easy to obtain and to cut to a disc, which keeps the cost low.",
        "A limit is recognised, for example steel rusts, so it needs a finish such as the powder coating."]),
      P('Analyse', 4, "Analyse the lamp against two of Datchefski's five principles of sustainable design, one that it meets and one that it does not.", ['C2.1.2'], [
        "A principle the lamp meets is named, for example efficient.",
        "Evidence from the description, for example the light aluminium arms use little material, and the LEDs are rated for 25 000 hours, so each lasts a long time for the energy and material put into it.",
        "A principle it does not meet is named, for example cyclic, or solar.",
        "Evidence from the description, for example the LEDs are glued in so the head cannot be taken apart and recycled and a failure creates waste (cyclic), or the mains-powered adaptor does not use clean energy unless the grid does (solar)."]),
      P('Discuss', 4, "Discuss how two types of obsolescence could shorten the useful life of this lamp, and how they would affect the triple bottom line.", ['C1.1.3'], [
        "A type is named and applied, for example functional obsolescence because the LEDs are glued into the head and cannot be replaced if they fail, so the whole lamp stops working.",
        "A second type is named and applied, for example style obsolescence, because fashion changes and the lamp looks dated, so it is replaced while it still works.",
        "Planet: waste of the metals and electronics, and the resources to make a new lamp.",
        "People or profit: the user pays again, while the maker gains repeat sales, but its reputation suffers if lamps fail early.",
        "A judgement is reached about which type matters more, for example that functional obsolescence is the more serious, because a design that let the LEDs be replaced would avoid it."]),
      P('Evaluate', 6, "Evaluate the choice of aluminium alloy tube for the two arms, compared with steel tube or moulded ABS arms.", ['B3.1.1', 'B3.1.2', 'B3.1.3', 'A3.1.3'], [
        "Properties: aluminium has a low density, so the arms are light, are moved easily and add little to the load on the pivots, but steel is stronger and stiffer, so it sags less.",
        "Corrosion: aluminium resists corrosion and keeps its look, whereas steel needs a coating.",
        "Aesthetics: aluminium tube can be anodised or brushed for a clean metallic finish, while ABS has a moulded plastic look.",
        "Cost and availability: aluminium tube is more costly than steel or ABS, but it is widely available in standard sizes.",
        "Sustainability: aluminium takes a great deal of energy to make, but it can be recycled again and again, which ABS and mixed materials cannot match as easily.",
        "A judgement is reached, for example that aluminium is a good choice because of its light weight and finish, justified against the extra cost."]),
      P('Outline', 2, "Identify the type of linkage formed by the two arms and base, and outline what it does for the user.", ['A3.3.10'], [
        "A parallel linkage (a parallelogram).",
        "It keeps the head at the same angle (the light is aimed the same way) as the arms are raised or lowered, so the user does not have to re-aim the head."], true),
      P('Calculate', 3, "With the arms horizontal and fully extended, the weight of the head, 4.0 N, acts 0.50 m horizontally from the base pivot. The spring pulls on a bracket whose perpendicular distance from the pivot is 0.080 m. Ignoring the weight of the arms, calculate the force that the spring must supply to hold the arms level.", ['B3.3.6', 'A3.3.9'], [
        "Moment of the head about the pivot = 4.0 × 0.50 = 2.0 N·m.",
        "Spring force × 0.080 = 2.0 N·m (principle of moments).",
        "Spring force = 2.0 ÷ 0.080 = 25 N."], true),
      P('Calculate', 4, "Each string of three LEDs has a resistor in series and is supplied with 12 V. Each LED drops 3.0 V and the current in a string is 20 mA. Calculate (a) the resistance of each resistor and (b) the power taken from the supply by the 20 strings.", ['B3.4.3'], [
        "Voltage across the resistor = 12 − (3 × 3.0) = 3.0 V.",
        "R = V ÷ I = 3.0 ÷ 0.020 = 150 Ω.",
        "Total current = 20 × 0.020 = 0.40 A.",
        "P = V × I = 12 × 0.40 = 4.8 W."], true),
      P('Explain', 6, "The base has a radius of 0.09 m and a weight of 15 N. Ignoring the weight of the arms, apply the principle of moments about the edge of the base to explain whether the lamp is stable when the 4.0 N head is 0.35 m, and 0.50 m, horizontally from the centre of the base, and how the design could be changed to make a longer reach safe.", ['A3.2.7', 'B3.2.4', 'B3.3.6'], [
        "The test is the moments about the edge of the base, the point about which the lamp would tip.",
        "At 0.35 m the overturning moment of the head = 4.0 × (0.35 − 0.09) = 1.04 N·m.",
        "The restoring moment of the base = 15 × 0.09 = 1.35 N·m, which is larger than the overturning moment, so the lamp does not tip and is stable.",
        "At 0.50 m the overturning moment = 4.0 × (0.50 − 0.09) = 1.64 N·m, which is larger than 1.35 N·m, so the lamp would tip over (the greatest safe reach is about 0.43 m: 0.09 + 1.35 ÷ 4.0). Note that 0.50 m is the lamp's own full reach (2 × 250 mm), so as described it is unsafe when fully extended.",
        "A design change, for example a heavier base, a base of larger diameter, a lighter head or a stop that limits the reach.",
        "The reason, for example a wider base moves the tipping edge outwards, so the overturning arm shortens and the restoring arm grows."], true)
    ]
  };
} });


/* ---- products/11-helmet.js ---- */
/* Paper 2 product 11: bicycle helmet. An invented example written for this book: dimensions, masses and test
   values are plausible, not taken from a real product or standard. Each part is P(command term, marks, question,
   statement codes, mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with
   full: true is paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by
   product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 11, make: function (P, L, T, SVG) {
  return {
    id: 'helmet', name: 'Bicycle helmet', full: true,
    desc: "This adult road-cycling helmet has an outer shell of polycarbonate (PC) sheet, 1 mm thick, vacuum formed and bright yellow with a reflective strip at the rear. The shell is bonded to a liner of expanded polystyrene (EPS) foam 25 mm thick, so the two cannot be separated, and 20 vents pass through both layers. The foam is designed to crush permanently in a hard impact. A dial at the back tightens a plastic cradle to fit head circumferences from 54 to 61 cm; take these as the 5th and 95th percentile of the adult riders it is sold to (example values). A smaller size is made for 48 to 54 cm. Washable foam pads can be removed and replaced, and a nylon webbing strap closes with a side-release buckle. The helmet has a mass of 260 g. The maker tests it to a cycle-helmet safety standard in which a helmet on a headform is dropped onto a flat anvil: the impact energy in the test is taken as 75 J (an example value), and the foam crushes by up to 20 mm. The maker advises replacing the helmet after any significant impact, and in any case after five years. It costs £35–£80 and is bought by commuters and club riders, who often ride for an hour or more.",
    svg: SVG('Side view of a cycle helmet showing the yellow polycarbonate shell (a thin band), the thick foam liner, the vents, the removable pads along the inside of the foam, the strap with its buckle and the dial at the back',
      '<path class="w-fill-accent" d="M30 150 C22 84 62 36 115 36 C168 36 206 84 200 150 L196 150 C201 88 165 40 115 40 C65 40 27 88 34 150 Z"/>' +
      '<path class="w-fill" d="M34 150 C27 88 65 40 115 40 C165 40 201 88 196 150 L172 150 C174 108 152 72 115 72 C78 72 56 108 58 150 Z"/>' +
      '<path class="w-fill-warm" d="M60 130 C60 118 63 108 68 99 L73 102 C69 110 66 119 66 130 Z"/>' +
      '<path class="w-fill-warm" d="M170 130 C170 118 167 108 162 99 L157 102 C161 110 164 119 164 130 Z"/>' +
      '<rect class="w-fill-warm" x="98" y="72" width="34" height="5" rx="2"/>' +
      '<rect class="w-fill-warm" x="84" y="36" width="12" height="10" rx="3"/>' +
      '<rect class="w-fill-warm" x="110" y="35" width="12" height="10" rx="3"/>' +
      '<rect class="w-fill-warm" x="136" y="37" width="12" height="10" rx="3"/>' +
      '<path class="w-line-accent" d="M52 150 L100 198" fill="none"/>' +
      '<path class="w-line-accent" d="M178 150 L128 198" fill="none"/>' +
      '<rect class="w-fill-warm" x="100" y="192" width="28" height="12" rx="3"/>' +
      '<circle class="w-fill-warm" cx="198" cy="140" r="7"/>' +
      L(198, 84, 224, 52) + T(226, 50, 'PC shell, 1 mm') +
      L(184, 96, 224, 88) + T(226, 92, 'EPS foam, 25 mm') +
      L(148, 43, 224, 28) + T(226, 26, 'Vent') +
      L(205, 140, 224, 134) + T(226, 138, 'Rear dial') +
      L(165, 128, 224, 160) + T(226, 164, 'Removable pads') +
      L(128, 198, 224, 200) + T(226, 204, 'Strap and buckle') +
      T(10, 224, 'Side view; rear of the helmet on the right')),
    parts: [
      P('State', 1, "State the mechanical property of polycarbonate that lets the shell take a knock without cracking.", ['A3.1.6'], [
        "Toughness (the ability to absorb energy without fracturing)."]),
      P('Identify', 1, "Identify the feature of the helmet that lets one size fit riders with different head sizes.", ['A1.1.4'], [
        "The dial at the back, which tightens the cradle (adjustability)."]),
      P('Outline', 2, "The dial adjusts the helmet for head circumferences from 54 to 61 cm. Outline why the helmet is designed for the 5th to 95th percentile range and not for the 50th percentile.", ['A1.1.3', 'A1.1.4'], [
        "A helmet made for the 50th percentile head would be too small for about half of the riders, and a helmet that does not fit may be uncomfortable or loose, so it may not protect or may not be worn.",
        "Designing the adjustment to span the 5th to 95th percentile makes the helmet fit about 90% of the riders (those between the two values), and the range of sizes can serve those outside it."]),
      P('Outline', 2, "Outline how a safety standard, with its test of dropping a helmet onto an anvil, helps the designer of this helmet.", ['C1.1.2'], [
        "The standard sets a minimum requirement that can be measured, so the designer works to a known level of safety instead of guessing what is safe enough.",
        "The fixed testing protocol (the same headform, height and anvil each time) lets the designer prove that the helmet meets the requirement and compare one version with another."]),
      P('Explain', 3, "Explain why the helmet has a thin polycarbonate shell over a foam liner rather than being made of one solid material.", ['A3.1.2', 'A3.1.6'], [
        "The thin curved shell is a shell structure: it spreads the force of a knock over a wide area of the foam and stops sharp objects from reaching it.",
        "Polycarbonate is tough, so the shell absorbs energy and does not shatter into sharp pieces.",
        "The foam liner is light and deforms in an impact, taking in energy before it reaches the head, so a thick liner gives protection without making the helmet heavy."]),
      P('Explain', 3, "Explain how the colour of the shell and the mass of the helmet each help the rider.", ['A1.1.7', 'A1.1.6'], [
        "Vision: a bright yellow shell and a reflective strip contrast with the road and the dark, so drivers see the rider earlier (the reflective strip sends back the light of a headlamp).",
        "Fatigue: a mass of 260 g puts little load on the neck muscles, so on a ride of an hour or more the rider is less tired and keeps the head up.",
        "A light helmet is less likely to tire the rider's neck or be left at home, so the rider is protected more of the time."]),
      P('Explain', 3, "At the start of the project the design team cuts a full-size foam block in the shape of the helmet and tries it on riders. Explain two advantages of this low-fidelity model and state one thing it cannot show.", ['A2.2.1', 'B2.2.2'], [
        "It is quick and cheap to make, so the shape, size and position of the vents and the dial can be changed many times for little cost.",
        "It can be worn by riders with different head sizes, so fit, size and comfort can be judged before tooling is made.",
        "Limitation: it is not made of the real materials, so it cannot show how the helmet performs in an impact (for example how much energy the real foam absorbs), nor its real mass."]),
      P('Explain', 3, "The helmet of mass 260 g rests on the rider's head all the time it is worn, and in the drop test it hits an anvil. Explain the difference between the static and the dynamic force in these two situations, and why the foam is designed for the dynamic one.", ['A3.2.4'], [
        "The weight of the helmet on the head is a static force: it acts steadily and does not change in size, direction or position.",
        "The impact in the drop test is a dynamic force: it arrives suddenly and changes quickly, and the helmet is brought to a stop within about 20 mm, so the force on the head is far larger than the helmet's weight.",
        "The foam is designed for the dynamic force because this is the load that could injure the rider; the steady weight of the helmet needs no special design, and a foam that crushes absorbs the energy of the impact."], true),
      P('Describe', 3, "Describe how the polycarbonate shell is formed from a flat sheet by vacuum forming.", ['A4.1.8'], [
        "The sheet is clamped and heated until it is soft and pliable.",
        "The mould is raised into the sheet and the air under it is sucked out, so the sheet is pulled against the mould.",
        "It cools and sets in the shape of the mould, and is then removed and trimmed (for example the edge cut and the vents cut out)."], true),
      P('Explain', 3, "Explain, using the idea of yield, why the maker advises replacing the helmet after one significant impact.", ['A3.2.5'], [
        "In a hard impact the stress in the foam goes beyond its yield strength, so it deforms permanently and does not spring back.",
        "The crushed foam is thinner, so in a second impact it can crush through a shorter distance.",
        "A shorter crushing distance absorbs less of the impact energy before the load reaches the head, so the helmet protects less (and the damage cannot be seen from outside)."], true),
      P('Discuss', 4, "Discuss how the design team could use prototypes and testing to develop the helmet.", ['B2.2.6', 'C1.1.2'], [
        "Full-size models worn by riders with small and large heads (near the 5th and 95th percentile) give data on fit and comfort.",
        "A prototype in the real materials can be drop tested as the standard describes, and the measured result compared with the limit to show whether the foam is thick enough.",
        "Ride trials give feedback on the vents, the mass and the dial, and the results are used to refine the design one change at a time.",
        "A limitation: a test on a headform shows only some of the ways a rider can fall, the foam is crushed by the test so every test uses a new sample, and a high-fidelity prototype costs more.",
        "A reasoned conclusion is reached, for example that low-fidelity models suit fit and high-fidelity ones suit impact data."]),
      P('Evaluate', 6, "Evaluate the design of the helmet from the point of view of a circular economy.", ['C2.2.2', 'C2.2.4'], [
        "Longevity: the maker advises replacement after five years, or after any significant impact, so the life is short compared with many products.",
        "Repair: the pads and the strap can be washed or replaced, which keeps the helmet in use for longer.",
        "Disassembly: the shell is bonded to the foam, so the PC and the EPS cannot be separated and are recycled together or discarded.",
        "Materials: both are thermoplastics that can be recycled where a collection route exists, but the foam is bulky and of low value.",
        "Recovery: a helmet that has been in a crash cannot be reused for safety reasons, so the tightest loops (reuse, repair) are limited and the design depends on a take-back scheme and recycling.",
        "A suggested improvement, for example fixings that let the shell be separated from the foam, or a take-back scheme.",
        "A judgement is reached about how circular the design is, bearing in mind that safety comes first."]),
      P('Discuss', 6, "Discuss where in its life cycle the helmet is likely to have the greatest environmental impact, and how the designer could reduce it.", ['C3.2.1', 'C3.2.2'], [
        "Raw material extraction: PC and EPS are made from oil, so the helmet depletes a resource, and a thicker foam liner uses more of it.",
        "Manufacture: heating and forming the sheet and moulding the foam use energy, which adds to global warming potential, and the shell cut-offs are scrap.",
        "Distribution and transport: the helmet is light but bulky, so a lorry carries few for its volume, and packaging adds waste.",
        "Use: the helmet uses no energy while worn, so, unlike a kettle, the use stage is small, and the impact depends on how long the helmet is kept (here five years or less).",
        "Disposal: the bonded shell and foam cannot be separated, so the helmet is likely to go to landfill or be burned; a design for disassembly would help recovery.",
        "A trade-off: the foam thickness and the shell cannot be cut to reduce impact without losing protection, so a change at one stage must not reduce safety, and an LCA should be repeated to check that the burden has not moved to another stage.",
        "A reasoned judgement is reached about the stage that matters most, for example raw materials and manufacture, because the use stage is small."], true)
    ]
  };
} });


/* ---- products/12-canopener.js ---- */
/* Paper 2 product 12: hand can opener with large handles. An invented example written for this book: dimensions,
   forces and masses are plausible, not taken from a real product. Each part is P(command term, marks, question,
   statement codes, mark-scheme points, hl); hl: true marks a part that needs HL-only content. A product with
   full: true is paper length: 25 marks at SL and 40 in all (tools/check_bank.py checks it). Loaded by product-analysis.js. */
(window.DTPRODUCTS = window.DTPRODUCTS || []).push({ order: 12, make: function (P, L, T, SVG) {
  return {
    id: 'canopener', name: 'Hand can opener with large handles', full: true,
    desc: "This hand can opener is meant for people with a weak grip, including users with arthritis. Two handles, each with a 32 mm wide thermoplastic elastomer (TPE) grip sleeve over an ABS core, pivot on one steel pin. The user squeezes the handles at a point 120 mm from the pin, and a hardened steel cutting wheel sits 30 mm from the pin on the other side. The wheel needs a force of 90 N to pierce a can lid. The specification limits the squeeze force to 25 N. A crank knob, 55 mm across, turns a 10-tooth spur gear that meshes with a 25-tooth spur gear, and the larger gear is part of the toothed drive wheel that rolls the can round. The opener is held in one hand while the other hand turns the crank. It has 11 parts (two handles, two grips, the cutting wheel and its axle, the pivot pin, the crank gear, the crank shaft, the crank knob and the drive wheel) and 5 screws, is assembled on a line and weighs 190 g. It costs £6–£12 and is bought by home cooks of all ages. Its typical life is eight years.",
    svg: SVG('Side view of a hand can opener with two long handles crossing on a pivot pin, a cutting wheel at the short end, and a crank knob turning a small gear that meshes with a larger gear',
      '<path class="w-fill-accent" d="M20 48 L150 96 L206 108 L206 118 L150 106 L20 62 Z"/>' +
      '<path class="w-fill-accent" d="M20 154 L150 106 L206 94 L206 84 L150 96 L20 140 Z"/>' +
      '<path class="w-fill-warm" d="M20 48 L90 74 L90 88 L20 62 Z"/>' +
      '<path class="w-fill-warm" d="M20 154 L90 128 L90 114 L20 140 Z"/>' +
      '<circle class="w-fill" cx="150" cy="101" r="5"/>' +
      '<circle class="w-fill-warm" cx="184" cy="101" r="10"/>' +
      L(30, 24, 150, 24, 'w-line-accent') + T(40, 18, 'Effort arm 120 mm') +
      L(150, 36, 184, 36, 'w-line-accent') + T(190, 40, 'Load arm 30 mm') +
      T(20, 42, 'TPE grip sleeve') + L(40, 44, 40, 60) +
      L(194, 101, 214, 101) + T(218, 105, 'Cutting wheel') +
      L(150, 108, 150, 158) + T(156, 164, 'Pivot pin') +
      '<circle class="w-fill-warm" cx="50" cy="191" r="22"/>' +
      L(50, 191, 100, 191, 'w-line') +
      '<circle class="w-fill" cx="100" cy="191" r="9"/>' +
      '<circle class="w-fill-accent" cx="131" cy="191" r="22"/>' +
      T(14, 162, 'Crank knob 55 mm') +
      T(158, 178, '25-tooth gear') + L(156, 180, 142, 188) + T(158, 192, '(on drive wheel)') +
      T(108, 224, '10-tooth gear on crank shaft') + L(100, 200, 112, 215)),
    parts: [
      P('State', 1, "State one mechanical property that the hardened steel cutting wheel needs.", ['A3.1.6'], [
        "Hardness, so that the edge resists wear and does not go blunt when it cuts through the lid (accept toughness or high strength, with a reason)."]),
      P('Identify', 1, "The brief limits the squeeze force to 25 N. Identify the percentile of user strength that should set this limit.", ['A1.1.3'], [
        "The 5th percentile, because a control that has to be operated is set by the weakest user."]),
      P('Outline', 2, "Outline what is meant by a design for extremes strategy, and how it applies to this can opener.", ['C1.2.3'], [
        "The designer builds the product around the most demanding users (for example those with the weakest grip) and then checks that it suits the general population.",
        "Here the large soft handles and low squeeze force are set for users with arthritis, and they are also more comfortable for strong users (the curb-cut effect)."]),
      P('Justify', 2, "Justify the use of a TPE sleeve over the ABS core of each handle.", ['B3.1.1', 'B3.1.2'], [
        "The soft, slightly elastic surface cushions the hand and spreads the load, so a long squeeze is less tiring and painful (a physical property that serves the user).",
        "Its texture is soft and grippy, so the hand does not slip when wet or greasy, and a colour contrasting with the core shows where to hold (an aesthetic characteristic)."]),
      P('Explain', 3, "A smaller crank knob 30 mm across was tried before the 55 mm knob was chosen. Explain, using torque = force × distance, why the larger knob suits users with a weak grip.", ['A1.1.6'], [
        "Turning effect (torque) equals force multiplied by the distance from the axis, T = F × d.",
        "The grip acts about 55 mm across instead of 30 mm, so for the same grip force the torque is 55 ÷ 30 = about 1.8 times larger.",
        "A user with weak grip, or one who tires during many turns, can then turn the crank with less force, so the limit of strength and fatigue is met."]),
      P('Explain', 2, "In a test, the squeeze force that people could hold for ten seconds was measured (example values). The 5th percentile was 70 N for adults aged 18 to 40, 35 N for adults over 65 and 22 N for adults with arthritis. The brief limits the squeeze to 25 N. Use the data to explain who the 25 N limit leaves out and how the brief should be set.", ['A1.1.2', 'A1.1.3', 'A1.1.6'], [
        "The 5th percentile of adults with arthritis, 22 N, is below 25 N, so at least 5% of that group could not hold the squeeze force that the opener needs.",
        "Strength differs with age and disability, so the limit should come from the data of the weakest intended group (22 N) and not from the data for all adults (70 N) or for the middle of the range."]),
      P('Explain', 4, "Explain how two of the five usability objectives could be used to evaluate the can opener with users who have arthritis.", ['B1.1.4'], [
        "One objective is named, for example learnability (can a first-time user open a can without instruction?) or efficiency, errors, memorability or satisfaction.",
        "A measure is given for it, for example the share of first-time users who open a can unaided and the time they take on the first attempt.",
        "A second objective is named, for example errors (the wheel slipping off the rim or the lid falling into the can) or satisfaction.",
        "A measure is given for it, for example a count of the errors and how serious they are, or a rating scale completed after the test."]),
      P('Analyse', 4, "Ten users with arthritis tested the opener and two rivals (example values). The opener: seven opened a can unaided, median time 45 s, mass 190 g, price £9. Rival A with small handles: two opened a can, 80 s, 150 g, £5. Rival B, electric: nine opened a can, 20 s, 780 g, £35. Five of the ten found the opener's crank hard to start. Analyse these data to say how well the opener meets users' needs and what to improve.", ['C3.1.4', 'C3.1.5'], [
        "7 of 10 (70%) opened a can unaided against 2 of 10 (20%) with rival A, so the large handles meet the need much better than the small-handled rival.",
        "It is quicker than rival A (45 s against 80 s, 35 s or about 44% less) but slower than the electric rival (20 s).",
        "Rival B did best on success (9 of 10) and speed but weighs 780 g and costs £35, nearly four times the price of the opener (£9), so the opener has a cost and weight advantage.",
        "3 of 10 still could not open a can, and 5 of 10 found the crank hard to start, so the area to improve is the crank (for example a larger or easier-gripped knob, or a lower resistance)."]),
      P('Evaluate', 6, "Evaluate the extent to which the can opener is an inclusive design.", ['C1.2.1', 'C1.2.2', 'C1.2.3'], [
        "It addresses a physical impairment: large soft handles and a squeeze force limited to 25 N make it usable by people with a weak grip, where a standard small-handled opener is not.",
        "It uses a design for extremes strategy: designing for the weakest users also suits strong users, so one product serves a wide audience without a separate adapted version.",
        "The 25 N limit is set for weak users and not the average person, but it is above the 22 N that the weakest 5% of users with arthritis can hold, so even this design excludes some of the group it is meant for; inclusive design is not always possible.",
        "It needs two hands, so a user with one hand, a temporary injury or a baby in the other arm is excluded; an electric rival could include more of them but at a higher price and weight.",
        "It does not address sensory or cognitive needs directly, although a simple fixed sequence (squeeze, then turn) is easy to learn.",
        "A judgement is reached about the extent, for example that it is largely inclusive for physical impairment but not fully universal, with a reason."])
      ,
      P('Outline', 3, "Identify the class of lever formed by the two handles, and outline what the gear pair does to the speed and the turning force of the crank.", ['A3.3.9', 'A3.3.6', 'A3.3.5'], [
        "First-class lever: the pivot pin (fulcrum) is between the squeezing hand (effort) and the cutting wheel (load).",
        "The two spur gears turn in opposite directions and the larger driven gear (25 teeth) turns more slowly than the small gear (10 teeth) on the crank.",
        "A drive cannot add power, so what it takes away from speed is added to torque: the drive wheel turns with more turning force than the crank."], true),
      P('Calculate', 4, "The user squeezes with 25 N and turns the crank knob at 60 rpm. Ignore friction. (a) Calculate the mechanical advantage of the handles and the force at the cutting wheel. (b) Calculate the speed of the drive wheel.", ['B3.3.1', 'B3.3.4'], [
        "MA = effort arm ÷ load arm = 120 ÷ 30 = 4.",
        "Force at the wheel = 4 × 25 N = 100 N (more than the 90 N needed to pierce the lid).",
        "Gear ratio = driven teeth ÷ driver teeth = 25 ÷ 10 = 2.5.",
        "Drive wheel speed = 60 rpm ÷ 2.5 = 24 rpm."], true),
      P('Outline', 2, "Outline why an assembly line suits the production of this can opener.", ['B4.1.1', 'B4.1.3'], [
        "The opener is a standardised product sold in large numbers, so a high set-up cost for tooling and the line is spread over many units, giving a low cost per opener.",
        "Each station adds a few parts in sequence (for example the pivot pin and handles, then the gear pair and crank knob), which suits a product with few parts and a fixed order of assembly."], true),
      P('Discuss', 6, "The designer proposes (i) moulding each TPE grip onto its ABS handle as one part, (ii) moulding the crank gear, shaft and knob as one part, and (iii) replacing the five screws with snap-fits. Discuss the effect of these changes on the opener. Take each part as 4 s to place and each screw as 8 s to fit (example values).", ['C4.1.3', 'B4.1.5', 'B4.1.4'], [
        "(i) merges two grips into two handles and (ii) merges three parts into one, so the 11 parts become 7 and the part count falls by four.",
        "Time before: 11 × 4 + 5 × 8 = 44 + 40 = 84 s. Time after: 7 × 4 = 28 s with no screws. The saving is 56 s (about two-thirds) for each opener.",
        "Fewer parts and one fastener type (or none) mean fewer steps, less handling and less stock to hold, so labour cost falls, and snap-fits and self-locating features make wrong assembly less likely.",
        "Fewer parts and a simpler order of assembly are easier to automate, which suits the assembly line.",
        "A trade-off: the merged parts and snap-fits put more into each mould, so the tooling is more expensive and a change after tooling is harder, so the saving pays back only at a high volume.",
        "A judgement is reached, for example that the changes are worth making for a product sold in large numbers, with a limit such as the extra tooling cost or how easily the opener could be taken apart for repair."], true)
    ]
  };
} });


(function(){var s=function(){window.DTW.init();};if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',s);else s();})();
