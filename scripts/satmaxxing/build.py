"""Build Satmaxxing.html: the Blackbook browser build plus the SAT revision book in one offline file.

usage: python3 build.py BLACKBOOK_HTML BOOK_HTML OUT_HTML

Patches made to the Blackbook build (it is a compiled bundle, so each patch replaces one exact,
unique piece of text and fails loudly if that text is missing):
  1. Dashboard fix: sql.js export() reopens the database, which drops TEMP tables, so the
     analytics table `qmeta` vanished after the first autosave ("no such table: qmeta").
     ready() now rebuilds it whenever it is missing, and transaction statements no longer
     count as writes that schedule a save.
  2. Size: KaTeX fonts keep only woff2 (every current browser and Electron use it), and the
     Desmos copy is stored gzipped (unpacked once at start-up, shared with the book).
  3. Bridge: Blackbook tells window.__smx its screen, drill starter and data API; every
     explanation gets a "read in the book" button for its skill.
"""
import base64, gzip, html, json, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
bb_path, book_path, out_path = sys.argv[1:4]
bb = open(bb_path, encoding='utf-8').read()
book = open(book_path, encoding='utf-8').read()


def once(s, old, new, what):
    n = s.count(old)
    if n != 1:
        sys.exit(f'patch "{what}": expected 1 match, found {n}')
    return s.replace(old, new)


def gz64(data: bytes) -> str:
    return base64.b64encode(gzip.compress(data, 9, mtime=0)).decode()


# ---------- skill code -> book section ----------
TITLES = dict(re.findall(r'<article id="ch-(\d\d)" data-ch="\d\d" data-title="([^"]*)"', book))
TITLES = {k: html.unescape(v) for k, v in TITLES.items()}
IDS = set(re.findall(r'id="([^"]+)"', book))
SKILLS = [  # code, section, official skill name, chapter, section anchor prefix ('' = chapter top)
    ('H.A.', 'math', 'Linear equations in one variable', '02', 'c02-type-2.1-'),
    ('H.B.', 'math', 'Linear functions', '02', 'c02-type-2.4-'),
    ('H.C.', 'math', 'Linear equations in two variables', '02', 'c02-type-2.3-'),
    ('H.D.', 'math', 'Systems of two linear equations in two variables', '03', 'c03-type-3.1-'),
    ('H.E.', 'math', 'Linear inequalities in one or two variables', '03', 'c03-type-3.5-'),
    ('P.A.', 'math', 'Equivalent expressions', '04', ''),
    ('P.B.', 'math', 'Nonlinear equations and systems', '05', ''),
    ('P.C.', 'math', 'Nonlinear functions', '06', ''),
    ('Q.A.', 'math', 'Ratios, rates, proportional relationships, and units', '07', 'c07-type-7.1-'),
    ('Q.B.', 'math', 'Percentages', '07', 'c07-type-7.4-'),
    ('Q.C.', 'math', 'One-variable data: distributions, center and spread', '08', 'c08-type-8.1-'),
    ('Q.D.', 'math', 'Two-variable data: models and scatterplots', '08', 'c08-type-8.5-'),
    ('Q.E.', 'math', 'Probability and conditional probability', '09', 'c09-type-9.1-'),
    ('Q.F.', 'math', 'Inference from sample statistics and margin of error', '09', 'c09-type-9.4-'),
    ('Q.G.', 'math', 'Evaluating statistical claims', '09', 'c09-type-9.6-'),
    ('S.A.', 'math', 'Area and volume', '10', 'c10-type-10.1-'),
    ('S.B.', 'math', 'Lines, angles, and triangles', '10', 'c10-type-10.4-'),
    ('S.C.', 'math', 'Right triangles and trigonometry', '11', 'c11-type-11.1-'),
    ('S.D.', 'math', 'Circles', '11', 'c11-type-11.4-'),
    ('CID', 'rw', 'Central Ideas and Details', '12', 'c12-type-12.1-'),
    ('COE', 'rw', 'Command of Evidence', '12', 'c12-type-12.3-'),
    ('INF', 'rw', 'Inferences', '12', 'c12-type-12.6-'),
    ('WIC', 'rw', 'Words in Context', '13', 'c13-type-13.1-'),
    ('TSP', 'rw', 'Text Structure and Purpose', '13', 'c13-type-13.2-'),
    ('CTC', 'rw', 'Cross-Text Connections', '13', 'c13-type-13.5-'),
    ('TRA', 'rw', 'Transitions', '14', 'c14-type-14.1-'),
    ('SYN', 'rw', 'Rhetorical Synthesis', '14', 'c14-type-14.2-'),
    ('BOU', 'rw', 'Boundaries', '15', ''),
    ('FSS', 'rw', 'Form, Structure, and Sense', '16', ''),
]
MAP, CHAPTERS = {}, []
for code, sec, skill, ch, pref in SKILLS:
    if pref:
        hits = sorted(i for i in IDS if i.startswith(pref))
        if len(hits) != 1:
            sys.exit(f'book anchor for {code}: {hits}')
        anchor = hits[0]
    else:
        anchor = f'ch-{ch}'
    if f'ch-{ch}' not in IDS:
        sys.exit(f'chapter {ch} missing')
    MAP[code] = {'ch': ch, 'id': anchor, 'title': TITLES[ch], 'skill': skill, 'section': sec,
                 'label': f'READ IN THE BOOK · CH {ch} {TITLES[ch].upper()}' + (f' · TYPE {anchor.split("-")[2]}' if pref else '') + ' ▸'}
    if not CHAPTERS or CHAPTERS[-1]['ch'] != ch:
        CHAPTERS.append({'ch': ch, 'title': TITLES[ch], 'skills': []})
    CHAPTERS[-1]['skills'].append(code)

# ---------- 1. dashboard fix ----------
bb = once(bb,
          'async ready(){let{signature:e,rows:t}=await this.meta.load();if(e===this.signature)return;',
          'async ready(){let{signature:e,rows:t}=await this.meta.load();if(e===this.signature&&this.db.all(`SELECT name FROM temp.sqlite_master WHERE type=\'table\' AND name=\'qmeta\'`).length>0)return;',
          'qmeta rebuild when missing')
bb = once(bb, 'PC=/^\\s*(select|pragma|with|explain)\\b/i', 'PC=/^\\s*(select|pragma|with|explain|begin|commit|rollback)\\b/i',
          'transaction statements are not writes')

# ---------- 2. size ----------
before = len(bb)
bb, nf = re.subn(r',url\(data:font/woff;base64,[A-Za-z0-9+/=]+\)format\("woff"\),url\(data:font/ttf;base64,[A-Za-z0-9+/=]+\)format\("truetype"\)', '', bb)
if nf != 20:
    sys.exit(f'font fallbacks: expected 20, found {nf}')
m = re.search(r'<script type="text/plain" id="bb-desmos">([A-Za-z0-9+/=\s]+)</script>', bb)
if not m:
    sys.exit('Desmos block not found')
desmos = base64.b64decode(m.group(1))
assert b'desmosApiKeyType' in desmos
bb = bb[:m.start()] + f'<script type="text/plain" id="smx-desmos-gz">{gz64(desmos)}</script>' + bb[m.end():]
bb, nk = re.subn(r'function kC\(e=document\)\{if\(OC!==void 0\)return OC;.*?return OC\}', 'function kC(e=document){return window.__smxDesmos??null}', bb, count=1)
if nk != 1:
    sys.exit('Desmos loader not found')
bb = once(bb, '(0,v.createRoot)(WC).render(', 'window.__smxReady.then(()=>(0,v.createRoot)(WC).render(', 'render gate (open)')
bb = once(bb, '(0,S.jsx)(S_,{})})}));</script>', '(0,S.jsx)(S_,{})})})));</script>', 'render gate (close)')

# ---------- 3. bridge ----------
bb = once(bb, 'D=e.kind===`home`&&e.count>0;return(0,S.jsx)(C,{children:',
          'D=e.kind===`home`&&e.count>0;window.__smx&&window.__smx.bind({startDrill:d,go:m,nav:t,api:k,kind:e.kind,count:i});return(0,S.jsx)(C,{children:',
          'bind screen state')
bb = once(bb, 'function S_(){',
          'function __SMX({q:e}){let t=e&&window.__smx?window.__smx.link(e.skillCode):null;return t?(0,S.jsx)(`div`,{className:`smx-booklink`,children:(0,S.jsx)(`button`,{type:`button`,title:t.skill,onClick:()=>window.__smx.openBook(t.id),children:t.label})}):null}function S_(){',
          'book link component')
bb, nr = re.subn(r'(\(0,S\.jsx\)\(ud,\{html:([\w.?]+?)\.rationaleHtml,className:`[^`]*`\}\))', r'\1,(0,S.jsx)(__SMX,{q:\2})', bb)
if nr != 4:
    sys.exit(f'explanations: expected 4, found {nr}')
bb = once(bb, '`Rule note \\\\u2022 `', '`Rule note \u2022 `', 'rule note bullet shown as text')
bb = once(bb, '<title>Blackbook</title>', '<title>Satmaxxing</title>', 'title')

parent_js = open(os.path.join(HERE, 'parent.js'), encoding='utf-8').read()
parent_js = parent_js.replace('__MAP__', json.dumps(MAP, ensure_ascii=False)).replace('__CHAPTERS__', json.dumps(CHAPTERS, ensure_ascii=False))
parent_css = open(os.path.join(HERE, 'parent.css'), encoding='utf-8').read()
bb = once(bb, '<script type="module">', f'<style>{parent_css}</style><script>{parent_js}</script><script type="module">', 'inject bridge')

# ---------- the book ----------
book, nd = re.subn(r'<script type="text/plain" id="dz-gz">[A-Za-z0-9+/=\s]+</script>', '', book)
if nd != 1:
    sys.exit('book Desmos block not found')
book, nl = re.subn(r"const b=document\.getElementById\('dz-gz'\).*?pipeThrough\(new DecompressionStream\('gzip'\)\)\)\.text\(\);",
                   'const txt=await parent.__smx.desmosText();', book, count=1, flags=re.S)
if nl != 1:
    sys.exit('book Desmos loader not found')
book = once(book, '<title>SAT revision app</title>', '<title>SAT revision book</title>', 'book title')
book_js = open(os.path.join(HERE, 'book.js'), encoding='utf-8').read()
book_css = open(os.path.join(HERE, 'book.css'), encoding='utf-8').read()
i = book.rfind('</body>')
book = book[:i] + f'<style>{book_css}</style><script>{book_js}</script>' + book[i:]
i = bb.rfind('</body>')
bb = bb[:i] + f'<script type="text/plain" id="smx-book-gz">{gz64(book.encode("utf-8"))}</script>\n' + bb[i:]

open(out_path, 'w', encoding='utf-8').write(bb)
size = os.path.getsize(out_path)
print(f'{out_path}: {size/1e6:.2f} MB (Blackbook build was {before/1e6:.2f} MB)')
if size >= 5_000_000:
    sys.exit('over 5 MB')
