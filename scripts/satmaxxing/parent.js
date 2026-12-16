/* Satmaxxing bridge. Blackbook calls bind() on every render of its root screen; Teach and the
   "Learn this" buttons use the rest. Nothing here goes online. */
(function () {
  'use strict';
  var MAP = __MAP__;  // skill code -> { ch, id, skill, section, label }
  var PEND = 'smx.teach.pending';

  function gunzip(id) {
    var el = document.getElementById(id);
    if (!el) return Promise.resolve(null);
    if (!('DecompressionStream' in window)) return Promise.reject(new Error('This browser is too old. Use a current Chrome, Edge, Firefox or Safari.'));
    var s = atob(el.textContent.trim()), bin = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) bin[i] = s.charCodeAt(i);
    return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
  }

  // Blackbook reads its calculator source synchronously, so it renders once the copy is unpacked.
  // A build made without a Desmos copy leaves window.__smxDesmos null and Blackbook asks for a key.
  window.__smxReady = new Promise(function (res) {
    function go() {
      gunzip('smx-desmos-gz').then(function (t) { window.__smxDesmos = t; res(); }, function (e) {
        console.error('[satmaxxing] The calculator could not be unpacked:', e);
        window.__smxDesmos = null; res();
      });
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true }); else go();
  });

  var app = {}, prevKind = null;

  function bind(o) {
    var was = prevKind;
    app = o; prevKind = o.kind;
    // Back from a drill that Teach started: return to the lesson, which reads the result.
    if (o.kind === 'home' && was && was !== 'home' && was !== 'teach' && was !== 'loading') {
      var p = null; try { p = JSON.parse(sessionStorage.getItem(PEND) || 'null'); } catch (e) { p = null; }
      if (p && Date.now() - p.at < 6 * 3600 * 1000) setTimeout(function () { app.nav({ kind: 'teach', skill: p.code, anchor: '@real' }); }, 0);
      else if (p) sessionStorage.removeItem(PEND);
    }
  }

  /* Per-skill record, all time, drill and exam answers together. */
  function skillStats() {
    if (!app.api) return Promise.resolve(null);
    return app.api.request('/api/analytics/skills').then(function (r) {
      var out = {}, rows = {};
      (r && r.rows || []).forEach(function (s) {
        var k = s.counts || {}, d = k.drill || {}, x = k.exam || {};
        out[s.skillCode] = { n: (d.attempts || 0) + (x.attempts || 0), c: (d.correct || 0) + (x.correct || 0), skill: s.skill, section: s.section };
        rows[s.skillCode] = s;
      });
      Object.defineProperty(out, '__rows', { value: rows, enumerable: false });
      return out;
    });
  }

  function drill(codes, count, difficulties) {
    codes = (codes || []).filter(function (c) { return MAP[c]; });
    if (!codes.length || !app.startDrill) return Promise.resolve(false);
    var sec = MAP[codes[0]].section;
    codes = codes.filter(function (c) { return MAP[c].section === sec; });
    return Promise.resolve(app.startDrill({ section: sec, domainCode: 'all', skillCodes: codes, difficulties: difficulties || [], count: count || 10, liveOnly: true })).then(function () { return true; });
  }

  function teach(code, anchor) {
    if (!app.nav) return;
    sessionStorage.removeItem(PEND);
    app.nav({ kind: 'teach', skill: code || undefined, anchor: anchor || undefined });
  }

  window.__smx = {
    map: MAP,
    skillStats: skillStats,
    drill: drill,
    teach: teach,
    hasBank: function () { return (app.count || 0) > 0; },
    link: function (code) { return MAP[code] || null; },
    bind: bind,
    get app() { return app; }
  };
})();
