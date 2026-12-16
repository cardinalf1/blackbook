/* Satmaxxing Teach mode: lessons for every skill inside Blackbook, then real questions from the
   user's bank as ordinary Blackbook drills (so every answer lands in the dashboard). Mounted by a
   small React component; renders into a shadow root so the book styles never touch Blackbook. */
(function () {
  'use strict';
  var KEY = 'smx.teach.v1', PEND = 'smx.teach.pending';
  var data = null, dataP = null;

  function gunzipText(id) {
    var el = document.getElementById(id);
    if (!el) return Promise.reject(new Error('Missing ' + id));
    var s = atob(el.textContent.trim()), bin = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
    return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }
  function load() {
    if (dataP) return dataP;
    dataP = gunzipText('smx-teach-gz').then(function (t) {
      data = JSON.parse(t);
      if (!window.katex) { var s = document.createElement('script'); s.textContent = data.katex; document.head.appendChild(s); }
      data.katex = null;
      return data;
    });
    dataP.catch(function () { dataP = null; });
    return dataP;
  }

  var store = {};
  try { store = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { store = {}; }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage full or blocked */ } }
  function prog(code) { return store[code] || (store[code] = { seen: [], last: 0, sets: [] }); }

  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  function h(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }

  /* ---------- the book's step-by-step reveal ---------- */
  function stepper(host, steps, opts) {
    opts = opts || {};
    if (!steps.length) return;
    steps.forEach(function (s) { s.classList.add('st'); });
    var i = opts.start || 0;
    var bar = h('div', 'stepbar', '<button class="pri" data-a="n">Next step ▸</button><button data-a="all">Show all</button><button data-a="r">Reset</button><span class="cnt"></span>');
    var cnt = bar.querySelector('.cnt');
    function draw() {
      steps.forEach(function (s, k) { s.classList.toggle('show', k < i); s.classList.toggle('last', k === i - 1 && i < steps.length); });
      cnt.textContent = 'STEP ' + i + ' / ' + steps.length;
      bar.querySelector('[data-a=n]').disabled = i >= steps.length;
    }
    bar.addEventListener('click', function (e) {
      var a = e.target.dataset.a; if (!a) return;
      if (a === 'n' && i < steps.length) i++;
      if (a === 'all') i = steps.length;
      if (a === 'r') i = opts.start || 0;
      draw();
      if (a === 'n') { var s = steps[i - 1]; if (s) s.scrollIntoView({ block: 'nearest' }); }
    });
    host.appendChild(bar); draw();
  }
  var expand = function (els) { return els.flatMap(function (e) { return (e.tagName === 'OL' || e.tagName === 'UL') && !e.closest('.q ol[type=A]') ? [].slice.call(e.children) : [e]; }); };

  /* ---------- Desmos popout: drag by the header, resize from the corner, like the test room ---------- */
  var dz = null;
  function desmosPanel() {
    if (dz) return dz;
    var saved = {}; try { saved = JSON.parse(localStorage.getItem('smx.teach.dz') || '{}'); } catch (e) { saved = {}; }
    var r = { x: saved.x != null ? saved.x : Math.max(16, innerWidth - 500), y: saved.y != null ? saved.y : 90, w: saved.w || 460, h: saved.h || 520 };
    var el = h('div', 'smx-dz');
    el.setAttribute('role', 'dialog'); el.setAttribute('aria-label', 'Desmos graphing calculator');
    el.innerHTML = '<div class="smx-dz-h" title="Drag to move"><span class="smx-dz-t">⠿ CALCULATOR</span><button type="button" class="smx-dz-undo" hidden title="Bring back the graph you had before">↶ PREVIOUS</button><button type="button" class="smx-dz-x" aria-label="Close calculator">✕</button></div><div class="smx-dz-c"></div><div class="smx-dz-rs" title="Drag to resize" aria-hidden="true"></div>';
    document.body.appendChild(el);
    var head = el.querySelector('.smx-dz-h'), host = el.querySelector('.smx-dz-c'), grip = el.querySelector('.smx-dz-rs'), undo = el.querySelector('.smx-dz-undo');
    var calc = null, loading = null, prev = null, lastSec = null, nid = 0, raf = 0;
    function clamp() {
      r.w = Math.max(300, Math.min(r.w, innerWidth - 8)); r.h = Math.max(260, Math.min(r.h, innerHeight - 8));
      r.x = Math.max(0, Math.min(r.x, innerWidth - r.w)); r.y = Math.max(0, Math.min(r.y, innerHeight - r.h));
    }
    function place() {
      raf = 0; clamp();
      el.style.transform = 'translate(' + r.x + 'px,' + r.y + 'px)';
      el.style.width = r.w + 'px'; el.style.height = r.h + 'px';
    }
    function schedule() { if (!raf) raf = requestAnimationFrame(place); }
    function persist() { try { localStorage.setItem('smx.teach.dz', JSON.stringify({ x: r.x, y: r.y, w: r.w, h: r.h })); } catch (e) { /* ignore */ } }
    function drag(target, onMove) {
      target.addEventListener('pointerdown', function (e) {
        if (e.button !== 0 || (target === head && e.target.closest('button'))) return;
        e.preventDefault();
        target.setPointerCapture(e.pointerId);
        document.documentElement.classList.add('smx-dragging');
        var sx = e.clientX, sy = e.clientY, start = { x: r.x, y: r.y, w: r.w, h: r.h };
        function mv(ev) { onMove(start, ev.clientX - sx, ev.clientY - sy); schedule(); }
        function up() {
          target.removeEventListener('pointermove', mv); target.removeEventListener('pointerup', up); target.removeEventListener('pointercancel', up);
          document.documentElement.classList.remove('smx-dragging'); persist(); if (calc) calc.resize();
        }
        target.addEventListener('pointermove', mv); target.addEventListener('pointerup', up); target.addEventListener('pointercancel', up);
      });
    }
    drag(head, function (s, dx, dy) { r.x = s.x + dx; r.y = s.y + dy; });
    drag(grip, function (s, dx, dy) { r.w = s.w + dx; r.h = s.h + dy; if (calc) calc.resize(); });
    addEventListener('resize', schedule);
    place();
    function ensure() {
      if (calc) return Promise.resolve(calc);
      if (!loading) loading = (window.Desmos ? Promise.resolve(null) : source()).then(function (src) {
        if (!window.Desmos) {
          if (!src) throw new Error('No Desmos calculator yet. In Blackbook Settings, enter your own Desmos key and press Get offline copy. Teach uses the same copy.');
          var s = document.createElement('script'); s.textContent = src; document.head.appendChild(s);
        }
        calc = window.Desmos.GraphingCalculator(host, { border: false, expressionsCollapsed: false });
        try { var st = localStorage.getItem('smx.teach.dz.state'); if (st) calc.setState(JSON.parse(st)); } catch (e) { /* bad saved state */ }
        var t = 0;
        calc.observeEvent('change', function () { clearTimeout(t); t = setTimeout(function () { try { localStorage.setItem('smx.teach.dz.state', JSON.stringify(calc.getState())); } catch (e) { /* ignore */ } }, 600); });
        return calc;
      }).catch(function (e) { loading = null; host.innerHTML = '<p class="smx-dz-msg"></p>'; host.firstChild.textContent = e.message; throw e; });
      return loading;
    }
    function show(v) { el.hidden = !v; if (v) return ensure().then(function (c) { c.resize(); return c; }); return Promise.resolve(null); }
    el.querySelector('.smx-dz-x').addEventListener('click', function () { show(false); });
    undo.addEventListener('click', function () { if (calc && prev) { calc.setState(prev); prev = null; undo.hidden = true; } });
    dz = {
      el: el, show: show, toggle: function () { return show(el.hidden); },
      send: function (lines, sec) {
        return show(true).then(function (c) {
          prev = c.getState(); undo.hidden = false;
          var have = new Set(c.getExpressions().map(function (e) { return e.latex; }));
          if (sec !== lastSec) { c.setBlank(); have.clear(); }
          lastSec = sec;
          c.setExpressions(lines.map(tex).filter(function (t) { return !have.has(t); }).map(function (t) { return { id: 'teach' + (nid++), latex: t }; }));
          if (lines.some(function (l) { return /\b(sin|cos|tan)\b/.test(l); })) c.updateSettings({ degreeMode: true });
        });
      },
      destroy: function () { removeEventListener('resize', schedule); if (calc) calc.destroy(); el.remove(); dz = null; }
    };
    el.hidden = true;
    return dz;
  }

  /* Desmos source: the copy built into this file, else the offline copy saved from Settings */
  function source() {
    if (window.__smxDesmos) return Promise.resolve(window.__smxDesmos);
    var api = window.__smx && window.__smx.app.api;
    if (!api || !api.raw) return Promise.resolve(null);
    return api.raw('/api/calculator/frame?mode=graphing').then(function (r) { return r.ok ? r.text() : null; }).then(function (t) {
      var best = null;
      if (t) t.replace(/<script[^>]*>([\s\S]*?)<\/script>/g, function (m, c) { if (/Desmos/.test(c) && (!best || c.length > best.length)) best = c; return m; });
      return best;
    }).catch(function () { return null; });
  }

  /* typed text (as printed in the lessons) -> Desmos LaTeX; the book's converter */
  var FN = ['mean', 'median', 'stdev', 'stdevp', 'total', 'max', 'min', 'count', 'sort', 'quartile', 'mad', 'var', 'distance', 'midpoint'];
  function group(s, i) { var d = 0; for (var j = i; j < s.length; j++) { if (s[j] === '(') d++; else if (s[j] === ')') { d--; if (!d) return j; } } return -1; }
  function tex(s) {
    s = s.trim();
    for (var guard = 0; guard < 10 && s.indexOf('/') >= 0; guard++) {
      var k = s.indexOf('/'), a = k - 1, b = k + 1, e;
      if (s[a] === ')') { var d = 0; for (; a >= 0; a--) { if (s[a] === ')') d++; else if (s[a] === '(') { d--; if (!d) break; } } while (a > 0 && /[A-Za-z]/.test(s[a - 1])) a--; }
      else { while (a > 0 && /[\w.]/.test(s[a - 1])) a--; }
      if (/[A-Za-z]/.test(s[b]) && /^[A-Za-z]+\(/.test(s.slice(b))) e = group(s, s.indexOf('(', b));
      else if (s[b] === '(') e = group(s, b);
      else { e = b; while (e + 1 < s.length && /[\w.]/.test(s[e + 1])) e++; }
      var L = s.slice(a, k), R = s.slice(b, e + 1);
      var strip = function (t) { return /^\(.*\)$/.test(t) && group(t, 0) === t.length - 1 ? t.slice(1, -1) : t; };
      s = s.slice(0, a) + '\\frac{' + strip(L) + '}{' + strip(R) + '}' + s.slice(e + 1);
    }
    s = s.replace(/cbrt\(/g, '\\sqrt[3](').replace(/(^|[^\\])sqrt\(/g, '$1\\sqrt(').replace(/%\s*of\s+/g, '\\%\\ \\operatorname{of}\\ ');
    var out = '';
    for (var i = 0; i < s.length; i++) {
      if (s.startsWith('\\sqrt(', i)) { var j = group(s, i + 5); out += '\\sqrt{' + s.slice(i + 6, j) + '}'; i = j; continue; }
      if (s.startsWith('\\sqrt[3](', i)) { var j2 = group(s, i + 8); out += '\\sqrt[3]{' + s.slice(i + 9, j2) + '}'; i = j2; continue; }
      out += s[i];
    }
    s = out.replace(/\^\(([^()]*)\)/g, '^{$1}').replace(/\b(sin|cos|tan)\b/g, '\\$1')
      .replace(new RegExp('\\b(' + FN.join('|') + ')\\(', 'g'), '\\operatorname{$1}(')
      .replace(/<=/g, '\\le ').replace(/>=/g, '\\ge ').replace(/\*/g, '\\cdot ').replace(/\|([^|]*)\|/g, '\\left|$1\\right|');
    return s;
  }

  /* ---------- rendering one lesson step ---------- */
  function renderStep(box, step, lesson) {
    box.innerHTML = '<h2 class="t-steph">' + esc(step.title) + '</h2>' + step.html;
    box.querySelectorAll('span.math').forEach(function (s) {
      try { window.katex.render(s.textContent, s, { displayMode: s.classList.contains('display'), throwOnError: false, output: 'htmlAndMathml' }); } catch (e) { /* leave the TeX visible */ }
    });
    box.querySelectorAll('.ex').forEach(function (ex) {
      var kids = [].slice.call(ex.children); if (kids.length < 2) return;
      var steps = expand(kids.slice(1)); if (steps.length < 2) return;
      stepper(ex, steps);
    });
    window.__smxSims(box, stepper);
    if (lesson.section !== 'rw') {
      box.querySelectorAll('pre').forEach(function (pre) {
        var t = pre.textContent.trim(); if (!t) return;
        var w = h('div', 'pre-wrap'); pre.parentNode.insertBefore(w, pre); w.appendChild(pre);
        var b = h('button', 'todz', 'TYPE INTO DESMOS ▸'); b.type = 'button';
        b.addEventListener('click', function () {
          desmosPanel().send(t.split('\n').flatMap(function (l) { return l.split(/\s{3,}/); }).map(function (l) { return l.trim(); }).filter(Boolean), step.id).catch(function () { /* message shown in the panel */ });
        });
        w.appendChild(b);
      });
    }
  }

  /* ---------- the view ---------- */
  function mount(host, opts) {
    var root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    root.innerHTML = '<div class="t-wrap"><p class="t-muted">Loading lessons…</p></div>';
    var alive = true, P = window.__smx;
    var wrap = function () { return root.querySelector('.t-wrap'); };
    function keys(e) {
      if (!alive || !root.querySelector('.t-lesson')) return;
      var a = e.composedPath()[0];
      if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return;
      if (e.key === 'ArrowRight') { var n = root.querySelector('[data-go=next]'); if (n && !n.disabled) { e.preventDefault(); n.click(); } }
      if (e.key === 'ArrowLeft') { var p = root.querySelector('[data-go=prev]'); if (p && !p.disabled) { e.preventDefault(); p.click(); } }
    }
    document.addEventListener('keydown', keys);

    load().then(function (d) {
      if (!alive) return;
      root.innerHTML = '<style>' + d.css + '</style><div class="t-wrap"></div>';
      var all = {}; Object.keys(d.lessons).forEach(function (k) { all[k] = d.lessons[k]; }); d.tools.forEach(function (t) { all[t.code] = t; });
      var pend = null; try { pend = JSON.parse(sessionStorage.getItem(PEND) || 'null'); } catch (e) { pend = null; }
      if (pend && opts.skill === pend.code) {
        collect(pend).then(function () { if (alive) lesson(pend.code, '@real'); });
      } else if (opts.skill && all[opts.skill]) lesson(opts.skill, opts.anchor);
      else home();

      function collect(p) {
        return P.skillStats(true).then(function (st) {
          var row = st && st.__rows && st.__rows[p.code];
          var c = 0, n = 0;
          ((row && row.recent) || []).forEach(function (r) { if (r.finishedAt >= p.at) { c += r.correct; n += r.attempts; } });
          if (n > 0) { prog(p.code).sets.push({ at: Date.now(), c: c, n: n }); save(); }
          sessionStorage.removeItem(PEND);
        }, function () { sessionStorage.removeItem(PEND); });
      }

      function status(code, st) {
        var L = all[code], pr = store[code], s = st && st[code];
        var last = pr && pr.sets.length ? pr.sets[pr.sets.length - 1] : null;
        var learned = !!(last && last.n >= 5 && last.c / last.n >= 0.8 && pr.seen.length >= L.steps.length);
        var started = pr && pr.seen.length > 0;
        return { learned: learned, started: started, seen: pr ? pr.seen.length : 0, total: L.steps.length + (L.domain === 'Toolkit' ? 0 : 1), s: s, last: last };
      }

      function home() {
        root.host.scrollIntoView({ block: 'start' });
        if (dz) dz.show(false);
        var w = wrap();
        w.innerHTML = '<header class="t-head"><div><div class="t-label">TEACH</div><h1>Learn a skill, then prove it on real questions</h1><p class="t-muted">Each lesson goes one step at a time: the basics, every question type with worked examples, then a set of real questions from your bank. Those answers count in your dashboard like any drill.</p></div><button type="button" class="t-btn" data-act="exit">◂ Home</button></header><div class="t-next"></div><div class="t-groups"></div>';
        w.querySelector('[data-act=exit]').onclick = function () { opts.onExit(); };
        P.skillStats().then(function (st) { if (alive && wrap() === w) draw(st); }, function () { if (alive) draw(null); });
        draw(null);
        function draw(st) {
          var codes = Object.keys(d.lessons);
          var ranked = codes.filter(function (c) { return st && st[c] && st[c].n >= 3 && !status(c, st).learned; })
            .sort(function (a, b) { return st[a].c / st[a].n - st[b].c / st[b].n || st[b].n - st[a].n; });
          var pick = ranked[0] || codes.find(function (c) { return !status(c, st).started; }) || codes[0];
          var ps = status(pick, st), L = all[pick];
          var why = ps.s && ps.s.n ? 'Your weakest skill right now: ' + ps.s.c + ' of ' + ps.s.n + ' right (' + Math.round(100 * ps.s.c / ps.s.n) + '%).' : 'You have no answers on this skill yet.';
          w.querySelector('.t-next').innerHTML = '<div class="t-card t-hero"><div class="t-label">START HERE</div><h2>' + esc(L.skill) + '</h2><p class="t-muted">' + esc(L.domain) + ' · ' + esc(why) + '</p><button type="button" class="t-pri" data-open="' + esc(pick) + '">' + (ps.started ? 'Continue lesson ▸' : 'Start lesson ▸') + '</button></div>';
          var groups = [['math', 'Math'], ['rw', 'Reading and Writing']].map(function (sec) {
            var doms = [];
            codes.filter(function (c) { return all[c].section === sec[0]; }).forEach(function (c) {
              var g = doms.find(function (x) { return x.name === all[c].domain; });
              if (!g) doms.push(g = { name: all[c].domain, codes: [] });
              g.codes.push(c);
            });
            return '<section class="t-card"><h2 class="t-sec">' + sec[1] + '</h2>' + doms.map(function (g) {
              return '<h3 class="t-dom">' + esc(g.name) + '</h3>' + g.codes.map(function (c) { return row(c, st); }).join('');
            }).join('') + '</section>';
          }).join('');
          var tools = '<section class="t-card"><h2 class="t-sec">Toolkit</h2>' + d.tools.map(function (t) {
            var s = status(t.code, st);
            return '<button type="button" class="t-row" data-open="' + t.code + '"><span class="t-name">' + esc(t.skill) + '</span><span class="t-chip">' + (s.seen ? s.seen + ' / ' + t.steps.length + ' read' : t.steps.length + ' parts') + '</span><span class="t-go">▸</span></button>';
          }).join('') + '</section>';
          w.querySelector('.t-groups').innerHTML = groups + tools;
        }
        function row(c, st) {
          var s = status(c, st), p = s.s && s.s.n ? Math.round(100 * s.s.c / s.s.n) : null;
          var chip = s.learned ? '<span class="t-chip t-ok">LEARNED</span>' : s.started ? '<span class="t-chip">STEP ' + Math.min(s.seen + 1, s.total) + ' / ' + s.total + '</span>' : '<span class="t-chip t-dim">NEW</span>';
          return '<button type="button" class="t-row" data-open="' + esc(c) + '"><span class="t-name">' + esc(all[c].skill) + '</span>' + chip +
            '<span class="t-bar" aria-hidden="true"><i style="width:' + (p || 0) + '%"></i></span><span class="t-num">' + (p === null ? '—' : p + '%') + '</span>' +
            '<span class="t-n">' + (s.s && s.s.n ? s.s.c + ' / ' + s.s.n : 'no answers') + '</span><span class="t-go">▸</span></button>';
        }
        w.onclick = function (e) { var b = e.target.closest('[data-open]'); if (b) lesson(b.dataset.open); };
      }

      function lesson(code, anchor) {
        var L = all[code], pr = prog(code), isTool = L.domain === 'Toolkit';
        var steps = L.steps.slice();
        if (!isTool) steps.push({ id: '@real', title: 'Real questions', kind: 'real' });
        var i = pr.last || 0;
        if (anchor) { var k = steps.findIndex(function (s) { return s.id === anchor; }); if (k >= 0) i = k; }
        if (i >= steps.length) i = 0;
        var w = wrap();
        w.innerHTML = '<div class="t-lesson"><div class="t-top"><button type="button" class="t-btn" data-act="back">◂ All lessons</button><div class="t-title"><div class="t-label">' + esc(isTool ? 'TOOLKIT · CHAPTER ' + L.chapter : (L.section === 'math' ? 'MATH' : 'READING AND WRITING') + ' · ' + L.domain.toUpperCase()) + '</div><h1>' + esc(L.skill) + '</h1></div>' +
          (L.section !== 'rw' ? '<button type="button" class="t-btn" data-act="calc" title="Desmos graphing calculator">CALCULATOR</button>' : '') + '</div>' +
          '<div class="t-body"><nav class="t-rail" aria-label="Lesson steps"></nav><div class="t-main"><article class="t-step"></article><div class="t-navbar"><button type="button" class="t-btn" data-go="prev">◂ Back</button><span class="t-count"></span><button type="button" class="t-pri" data-go="next">Next ▸</button></div></div></div></div>';
        w.querySelector('[data-act=back]').onclick = home;
        var cb = w.querySelector('[data-act=calc]'); if (cb) cb.onclick = function () { desmosPanel().toggle().catch(function () { /* message shown in the panel */ }); };
        var rail = w.querySelector('.t-rail'), box = w.querySelector('.t-step'), cnt = w.querySelector('.t-count');
        var prevB = w.querySelector('[data-go=prev]'), nextB = w.querySelector('[data-go=next]');
        function drawRail() {
          rail.innerHTML = steps.map(function (s, k) {
            var done = s.kind === 'real' ? (pr.sets.length > 0) : pr.seen.indexOf(s.id) >= 0;
            return '<button type="button" data-k="' + k + '" class="' + (k === i ? 'cur ' : '') + (done ? 'done' : '') + '"><span class="t-tick">' + (done ? '✓' : (k + 1)) + '</span><span>' + esc(s.title) + '</span></button>';
          }).join('');
        }
        function go(k) {
          i = Math.max(0, Math.min(steps.length - 1, k)); pr.last = i; save();
          var s = steps[i];
          if (s.kind === 'real') real(); else renderStep(box, s, L);
          drawRail();
          prevB.disabled = i === 0;
          nextB.hidden = i === steps.length - 1;
          nextB.textContent = steps[i + 1] && steps[i + 1].kind === 'real' ? 'Real questions ▸' : 'Next ▸';
          cnt.textContent = 'STEP ' + (i + 1) + ' OF ' + steps.length;
          root.host.scrollIntoView({ block: 'start' });
        }
        function markSeen() { var s = steps[i]; if (s.kind !== 'real' && pr.seen.indexOf(s.id) < 0) { pr.seen.push(s.id); save(); } }
        prevB.onclick = function () { go(i - 1); };
        nextB.onclick = function () { markSeen(); go(i + 1); };
        rail.onclick = function (e) { var b = e.target.closest('[data-k]'); if (b) { markSeen(); go(+b.dataset.k); } };
        function real() {
          box.innerHTML = '<h2 class="t-steph">Real questions</h2><p class="t-muted">Questions on <b>' + esc(L.skill) + '</b> from your own bank, in the normal Blackbook drill screen. They count in your dashboard and mistake log like any drill. When you finish, Blackbook brings you back here.</p>' +
            '<div class="t-card t-realbox"><label>How many <select data-f="n"><option>5</option><option selected>10</option><option>15</option></select></label>' +
            '<label>Difficulty <select data-f="d"><option value="">Mixed</option><option value="M,H">Medium and hard</option><option value="H">Hard only</option></select></label>' +
            '<button type="button" class="t-pri" data-act="drill">Start real questions ▸</button><p class="t-warn" hidden></p></div><div class="t-history"></div>';
          var hist = box.querySelector('.t-history');
          P.skillStats().then(function (st) {
            if (!alive) return;
            var s = st && st[code];
            var sets = pr.sets.slice(-5).reverse().map(function (x) { return '<li>' + new Date(x.at).toLocaleDateString() + ': <b>' + x.c + ' of ' + x.n + '</b> right (' + Math.round(100 * x.c / x.n) + '%)</li>'; }).join('');
            var last = pr.sets[pr.sets.length - 1];
            var verdict = last ? (last.n >= 5 && last.c / last.n >= 0.8 ? '<p class="t-ok">80% or better on the last set. ' + (pr.seen.length >= L.steps.length ? 'This skill is marked learned.' : 'Finish reading every step to mark it learned.') + '</p>' : '<p class="t-muted">Under 80% on the last set. Open the drill report from Past drills to see each explanation, then go back over the steps for the types you missed.</p>') : '';
            hist.innerHTML = '<div class="t-card"><div class="t-label">YOUR RECORD ON THIS SKILL</div><p>' + (s && s.n ? 'All time: <b>' + s.c + ' of ' + s.n + '</b> right (' + Math.round(100 * s.c / s.n) + '%).' : 'No answers on this skill yet.') + '</p>' + verdict + (sets ? '<div class="t-label">SETS FROM THIS LESSON</div><ul>' + sets + '</ul>' : '') + '</div>';
          });
          box.querySelector('[data-act=drill]').onclick = function () {
            var warn = box.querySelector('.t-warn');
            if (!P.hasBank()) { warn.hidden = false; warn.textContent = 'Load your question bank in Blackbook first.'; return; }
            var n = +box.querySelector('[data-f=n]').value, dv = box.querySelector('[data-f=d]').value;
            sessionStorage.setItem(PEND, JSON.stringify({ code: code, at: Date.now() }));
            P.drill([code], n, dv ? dv.split(',') : []);
          };
        }
        go(i);
      }
    }, function (e) {
      if (alive) root.innerHTML = '<p style="color:#fca5a5;font:14px system-ui">Teach could not load: ' + esc(e.message) + '</p>';
    });

    return {
      unmount: function () {
        alive = false;
        document.removeEventListener('keydown', keys);
        if (dz) dz.destroy();
      }
    };
  }

  window.__smxTeach = { mount: mount, load: load };
})();
