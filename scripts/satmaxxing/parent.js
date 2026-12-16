/* Satmaxxing bridge, host side. Blackbook is the main app; the revision book opens as a full-screen
   layer above it. Both share one Desmos copy and talk through window.__smx. Nothing here goes online. */
(function () {
  'use strict';
  var MAP = __MAP__;            // skill code -> { ch, id, title, skill, section }
  var CHAPTERS = __CHAPTERS__;  // [{ ch, title, skills: [codes] }]

  function bytes(b64) {
    var s = atob(b64), out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }
  function gunzip(id) {
    var el = document.getElementById(id);
    if (!el) return Promise.reject(new Error('Missing ' + id));
    if (!('DecompressionStream' in window)) return Promise.reject(new Error('This browser is too old. Use a current Chrome, Edge, Firefox or Safari.'));
    var bin = bytes(el.textContent.trim());
    return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }

  var desmosP = null;
  function desmosText() { return desmosP || (desmosP = gunzip('smx-desmos-gz')); }

  // Blackbook reads the calculator source synchronously, so it renders once the copy is unpacked.
  window.__smxReady = new Promise(function (res) {
    function go() {
      desmosText().then(function (t) { window.__smxDesmos = t; res(); }, function (e) {
        console.error('[satmaxxing] The calculator could not be unpacked:', e);
        window.__smxDesmos = null; res();
      });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();
  });

  var app = {};          // filled by Blackbook on every render: startDrill, go, nav, api, kind, count
  var pill = null, frame = null, bookP = null, open = false;

  function pillVisible() {
    if (!pill) return;
    var hide = open || app.kind === 'test' || app.kind === 'exam' || app.kind === 'loading';
    pill.hidden = hide;
  }
  function makePill() {
    pill = document.createElement('button');
    pill.type = 'button';
    pill.id = 'smx-pill';
    pill.title = 'Open the SAT revision book (B)';
    pill.innerHTML = '<span aria-hidden="true">&#9638;</span> BOOK';
    pill.addEventListener('click', function () { openBook(); });
    document.body.appendChild(pill);
    pillVisible();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', makePill, { once: true }); else makePill();

  function ensureBook() {
    if (bookP) return bookP;
    bookP = gunzip('smx-book-gz').then(function (html) {
      return new Promise(function (res) {
        frame = document.createElement('iframe');
        frame.id = 'smx-book';
        frame.title = 'SAT revision book';
        frame.addEventListener('load', function () { res(frame); }, { once: true });
        frame.srcdoc = html;
        document.body.appendChild(frame);
      });
    });
    bookP.catch(function () { bookP = null; });
    return bookP;
  }

  function openBook(id) {
    open = true; pillVisible();
    document.documentElement.classList.add('smx-open');
    var wait = document.getElementById('smx-wait');
    if (!frame) {
      wait = document.createElement('div'); wait.id = 'smx-wait'; wait.textContent = 'OPENING THE BOOK…';
      document.body.appendChild(wait);
    }
    return ensureBook().then(function (f) {
      if (wait) wait.remove();
      f.hidden = false;
      var w = f.contentWindow;
      if (id && w.__smxGo) w.__smxGo(id);
      if (w.__smxRefresh) w.__smxRefresh();
      w.focus();
    }, function (e) {
      if (wait) wait.textContent = 'The book could not open: ' + e.message;
      open = false; pillVisible();
      document.documentElement.classList.remove('smx-open');
      setTimeout(function () { if (wait) wait.remove(); }, 4000);
    });
  }
  function closeBook() {
    open = false;
    if (frame) frame.hidden = true;
    document.documentElement.classList.remove('smx-open');
    pillVisible();
    window.focus();
  }

  // "B" opens the book from Blackbook screens where typing is not happening and no test is running.
  document.addEventListener('keydown', function (e) {
    if (open || e.key !== 'b' && e.key !== 'B' || e.ctrlKey || e.metaKey || e.altKey) return;
    var a = document.activeElement;
    if (a && (/INPUT|TEXTAREA|SELECT/.test(a.tagName) || a.isContentEditable)) return;
    if (app.kind === 'test' || app.kind === 'exam' || app.kind === 'drill') return;
    e.preventDefault(); openBook();
  });

  /* Per-skill record, all time, drill and exam answers together. */
  function skillStats() {
    if (!app.api) return Promise.resolve(null);
    return app.api.request('/api/analytics/skills').then(function (r) {
      var out = {};
      (r && r.rows || []).forEach(function (s) {
        var k = s.counts || {}, d = k.drill || {}, x = k.exam || {};
        var n = (d.attempts || 0) + (x.attempts || 0), c = (d.correct || 0) + (x.correct || 0);
        out[s.skillCode] = { n: n, c: c, skill: s.skill, section: s.section };
      });
      return out;
    });
  }

  function drill(codes, count) {
    codes = (codes || []).filter(function (c) { return MAP[c]; });
    if (!codes.length || !app.startDrill) return Promise.resolve(false);
    var sec = MAP[codes[0]].section;
    codes = codes.filter(function (c) { return MAP[c].section === sec; });
    closeBook();
    return Promise.resolve(app.startDrill({ section: sec, domainCode: 'all', skillCodes: codes, difficulties: [], count: count || 10, liveOnly: true })).then(function () { return true; });
  }

  window.__smx = {
    map: MAP,
    chapters: CHAPTERS,
    desmosText: desmosText,
    openBook: openBook,
    closeBook: closeBook,
    skillStats: skillStats,
    drill: drill,
    hasBank: function () { return (app.count || 0) > 0; },
    link: function (code) { return MAP[code] || null; },
    bind: function (o) { app = o; pillVisible(); },
    get app() { return app; }
  };
})();
