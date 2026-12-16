/* Satmaxxing bridge, book side. Runs inside the book layer, after the book's own scripts. */
(function () {
  'use strict';
  var P = window.parent && window.parent !== window ? window.parent.__smx : null;
  if (!P) return;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };

  /* back to practice */
  var top = $('header.top');
  var back = document.createElement('button');
  back.id = 'smx-back'; back.type = 'button'; back.textContent = '◂ PRACTICE';
  back.title = 'Back to Blackbook (Esc twice)';
  back.addEventListener('click', function () { P.closeBook(); });
  top.insertBefore(back, top.firstChild);
  var lastEsc = 0;
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var now = Date.now();
    if (now - lastEsc < 600) P.closeBook();
    lastEsc = now;
  });

  /* go to a chapter or section; hashchange drives the book's own router */
  window.__smxGo = function (id) {
    if (decodeURIComponent(location.hash.slice(1)) === id) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = id;
  };

  /* record boxes */
  var MIN_N = 3;
  function pct(s) { return s && s.n ? Math.round(100 * s.c / s.n) : null; }
  function line(code, s) {
    var m = P.map[code], p = pct(s);
    var right = s && s.n ? s.c + ' of ' + s.n + ' right' : 'not tried yet';
    var thin = s && s.n && s.n < 5 ? ' <span class="smx-thin">few answers, a hint only</span>' : '';
    return '<div class="smx-row">' +
      '<a class="smx-skill" href="#' + esc(m.id) + '">' + esc(m.skill) + '</a>' +
      '<span class="smx-bar" aria-hidden="true"><i style="width:' + (p === null ? 0 : p) + '%"></i></span>' +
      '<span class="smx-num">' + (p === null ? '—' : p + '%') + '</span>' +
      '<span class="smx-right">' + right + thin + '</span>' +
      '<button type="button" class="smx-drill" data-codes="' + esc(code) + '">DRILL 10 ▸</button></div>';
  }
  function chapterBox(ch, st) {
    var rows = ch.skills.map(function (c) { return line(c, st && st[c]); }).join('');
    var all = ch.skills.length > 1 ? '<button type="button" class="smx-drill smx-all" data-codes="' + esc(ch.skills.join(',')) + '">DRILL THIS CHAPTER (10) ▸</button>' : '';
    return '<div class="smx-h"><span>YOUR BLACKBOOK RECORD</span>' + all + '</div>' + rows +
      (st ? '' : '<p class="smx-note">Load your questions in Blackbook to see your record here.</p>');
  }
  function weakBox(st) {
    var codes = Object.keys(P.map);
    var tried = codes.filter(function (c) { return st && st[c] && st[c].n >= MIN_N; })
      .sort(function (a, b) { return st[a].c / st[a].n - st[b].c / st[b].n || st[b].n - st[a].n; });
    var none = codes.filter(function (c) { return !st || !st[c] || !st[c].n; });
    var h = '<div class="smx-h"><span>YOUR WEAK SPOTS, FROM BLACKBOOK</span></div>';
    if (!st) return h + '<p class="smx-note">Load your questions in Blackbook and this box ranks your weakest skills, with the chapter to read for each.</p>';
    if (!tried.length) h += '<p class="smx-note">Answer a few drill questions in Blackbook (at least ' + MIN_N + ' per skill) and your weakest skills show up here.</p>';
    h += tried.slice(0, 6).map(function (c) {
      var m = P.map[c];
      return line(c, st[c]).replace('<span class="smx-right">', '<span class="smx-right"><a href="#ch-' + m.ch + '">Ch ' + m.ch + '</a> · ');
    }).join('');
    if (none.length) {
      h += '<p class="smx-note">No answers yet: ' + none.map(function (c) {
        var m = P.map[c];
        return '<a href="#' + esc(m.id) + '">' + esc(m.skill) + '</a>';
      }).join(', ') + '.</p>';
    }
    return h;
  }
  function slot(art, cls) {
    var el = $('.' + cls, art);
    if (el) return el;
    el = document.createElement('section');
    el.className = 'smx-rec ' + cls;
    var after = $('.cpart', art) || $('h1', art) || art.firstElementChild;
    after.insertAdjacentElement('afterend', el);
    return el;
  }
  function render(st) {
    P.chapters.forEach(function (ch) {
      var art = document.getElementById('ch-' + ch.ch);
      if (art) slot(art, 'smx-chapter').innerHTML = chapterBox(ch, st);
    });
    var start = document.getElementById('ch-00');
    if (start) slot(start, 'smx-weak').innerHTML = weakBox(st);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest('.smx-drill');
    if (!b) return;
    if (!P.hasBank()) { b.textContent = 'LOAD YOUR QUESTIONS IN BLACKBOOK FIRST'; return; }
    P.drill(b.dataset.codes.split(','), 10);
  });
  window.__smxRefresh = function () {
    return P.skillStats().then(function (st) {
      render(st && Object.keys(st).length ? st : null);
    }, function (e) { console.warn('[satmaxxing] record unavailable:', e); render(null); });
  };
  render(null);
})();
