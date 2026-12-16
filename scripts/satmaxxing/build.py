"""Build Satmaxxing.html: the Blackbook browser build with Teach mode built in, as one offline file.

usage: python3 build.py BLACKBOOK_HTML BOOK_HTML SIMS_JS OUT_HTML [--desmos none|embedded|PATH]

  BLACKBOOK_HTML  the Blackbook single-file browser build
  BOOK_HTML       the SAT revision app (SAT_Revision_App.html): Teach's lesson content comes from it
  SIMS_JS         the book's simulations and Try-it script (sims.js)
  --desmos        none (default): no Desmos copy, so the file carries no API key; Blackbook then
                  asks for a key as usual. embedded: keep the copy that is in BLACKBOOK_HTML.
                  PATH: embed this Desmos API script (calculator.js from desmos.com/api with your key).

The Blackbook build is a compiled bundle, so each patch replaces one exact piece of text and the
build stops with an error if that text is missing or appears more than once.
"""
import argparse, base64, gzip, json, os, re, sys

from teach_data import lessons

HERE = os.path.dirname(os.path.abspath(__file__))
ap = argparse.ArgumentParser()
ap.add_argument('blackbook'); ap.add_argument('book'); ap.add_argument('sims'); ap.add_argument('out')
ap.add_argument('--desmos', default='none')
args = ap.parse_args()
bb = open(args.blackbook, encoding='utf-8').read()
book = open(args.book, encoding='utf-8').read()
sims = open(args.sims, encoding='utf-8').read()
before = len(bb)


def once(s, old, new, what, n=1):
    c = s.count(old)
    if c != n:
        sys.exit(f'patch "{what}": expected {n} match(es), found {c}')
    return s.replace(old, new)


def gz64(data: bytes) -> str:
    return base64.b64encode(gzip.compress(data, 9, mtime=0)).decode()


def read(name):
    return open(os.path.join(HERE, name), encoding='utf-8').read()


# ---------- skill codes ----------
SKILL_NAMES = {
    'H.A.': 'Linear equations in one variable', 'H.B.': 'Linear functions', 'H.C.': 'Linear equations in two variables',
    'H.D.': 'Systems of two linear equations', 'H.E.': 'Linear inequalities',
    'P.A.': 'Equivalent expressions', 'P.B.': 'Nonlinear equations and systems', 'P.C.': 'Nonlinear functions',
    'Q.A.': 'Ratios, rates, proportions and units', 'Q.B.': 'Percentages', 'Q.C.': 'One-variable data: center and spread',
    'Q.D.': 'Two-variable data: models and scatterplots', 'Q.E.': 'Probability and conditional probability',
    'Q.F.': 'Sample statistics and margin of error', 'Q.G.': 'Evaluating statistical claims',
    'S.A.': 'Area and volume', 'S.B.': 'Lines, angles, and triangles', 'S.C.': 'Right triangles and trigonometry', 'S.D.': 'Circles',
    'CID': 'Central Ideas and Details', 'COE': 'Command of Evidence', 'INF': 'Inferences',
    'WIC': 'Words in Context', 'TSP': 'Text Structure and Purpose', 'CTC': 'Cross-Text Connections',
    'TRA': 'Transitions', 'SYN': 'Rhetorical Synthesis', 'BOU': 'Boundaries', 'FSS': 'Form, Structure, and Sense',
}
LESSONS, TOOLS = lessons(book, SKILL_NAMES)
MAP = {}
for code, L in LESSONS.items():
    first = next(s for s in L['steps'] if s['kind'] == 'type')
    MAP[code] = {'ch': L['chapter'], 'id': first['id'], 'skill': L['skill'], 'section': L['section'],
                 'label': f'LEARN THIS IN TEACH · {L["skill"].upper()} ▸'}

# ---------- 1. dashboard fix ----------
bb = once(bb,
          'async ready(){let{signature:e,rows:t}=await this.meta.load();if(e===this.signature)return;',
          'async ready(){let{signature:e,rows:t}=await this.meta.load();if(e===this.signature&&this.db.all(`SELECT name FROM temp.sqlite_master WHERE type=\'table\' AND name=\'qmeta\'`).length>0)return;',
          'qmeta rebuild when missing')
bb = once(bb, 'PC=/^\\s*(select|pragma|with|explain)\\b/i', 'PC=/^\\s*(select|pragma|with|explain|begin|commit|rollback)\\b/i',
          'transaction statements are not writes')

# ---------- 2. size and the Desmos copy ----------
bb, nf = re.subn(r',url\(data:font/woff;base64,[A-Za-z0-9+/=]+\)format\("woff"\),url\(data:font/ttf;base64,[A-Za-z0-9+/=]+\)format\("truetype"\)', '', bb)
if nf != 20:
    sys.exit(f'font fallbacks: expected 20, found {nf}')
m = re.search(r'<script type="text/plain" id="bb-desmos">([A-Za-z0-9+/=\s]*)</script>', bb)
if not m:
    sys.exit('Desmos block not found')
if args.desmos == 'none':
    desmos = None
elif args.desmos == 'embedded':
    desmos = base64.b64decode(m.group(1))
else:
    desmos = open(args.desmos, 'rb').read()
if desmos is not None and b'Desmos' not in desmos[:20000] and b'desmos' not in desmos[:20000]:
    sys.exit('that does not look like the Desmos API script')
bb = bb[:m.start()] + (f'<script type="text/plain" id="smx-desmos-gz">{gz64(desmos)}</script>' if desmos else '') + bb[m.end():]
bb, nk = re.subn(r'function kC\(e=document\)\{if\(OC!==void 0\)return OC;.*?return OC\}', 'function kC(e=document){return window.__smxDesmos??null}', bb, count=1)
if nk != 1:
    sys.exit('Desmos loader not found')
bb = once(bb, '(0,v.createRoot)(WC).render(', 'window.__smxReady.then(()=>(0,v.createRoot)(WC).render(', 'render gate (open)')
bb = once(bb, '(0,S.jsx)(S_,{})})}));</script>', '(0,S.jsx)(S_,{})})})));</script>', 'render gate (close)')

# ---------- 3. calculator popout: drag from the whole bar, never lose the pointer over the iframe ----------
bb = once(bb, 'e.preventDefault();let t=e.clientX,n=e.clientY,r=f.current,i=e=>{',
          'e.preventDefault(),document.documentElement.classList.add(`smx-dragging`);let t=e.clientX,n=e.clientY,r=f.current,i=e=>{',
          'calculator drag start', n=2)
bb = once(bb, 'a=()=>{window.removeEventListener(`pointermove`,i),window.removeEventListener(`pointerup`,a)};window.addEventListener(`pointermove`,i),window.addEventListener(`pointerup`,a)}',
          'a=()=>{document.documentElement.classList.remove(`smx-dragging`),window.removeEventListener(`pointermove`,i),window.removeEventListener(`pointerup`,a),window.removeEventListener(`pointercancel`,a)};window.addEventListener(`pointermove`,i),window.addEventListener(`pointerup`,a),window.addEventListener(`pointercancel`,a)}',
          'calculator drag end', n=2)
bb = once(bb, '(0,S.jsxs)(`div`,{className:`flex h-10 items-center justify-between border-b border-[#27272A] bg-black px-2 select-none`,children:',
          '(0,S.jsxs)(`div`,{className:`flex h-10 items-center justify-between border-b border-[#27272A] bg-black px-2 select-none`,style:{cursor:`move`,touchAction:`none`},onPointerDown:e=>{if(e.button!==0||e.target.closest(`button`))return;let b=e.currentTarget.querySelector(`[aria-label="Move calculator"]`);b&&b.dispatchEvent(new PointerEvent(`pointerdown`,{bubbles:!0,cancelable:!0,button:0,buttons:1,clientX:e.clientX,clientY:e.clientY,pointerId:e.pointerId,pointerType:e.pointerType,isPrimary:!0}))},children:',
          'calculator bar drags')

# ---------- 4. Teach, wired into Blackbook ----------
bb = once(bb, 'D=e.kind===`home`&&e.count>0;return(0,S.jsx)(C,{children:',
          'D=e.kind===`home`&&e.count>0;window.__smx&&window.__smx.bind({startDrill:d,go:m,nav:t,api:k,kind:e.kind,count:i});return(0,S.jsx)(C,{children:',
          'bind screen state')
bb = once(bb, 'function S_(){',
          'function __SMX({q:e}){let t=e&&window.__smx?window.__smx.link(e.skillCode):null;return t?(0,S.jsx)(`div`,{className:`smx-booklink`,children:(0,S.jsx)(`button`,{type:`button`,title:`Open the lesson for this skill`,onClick:()=>window.__smx.teach(e.skillCode,t.id),children:t.label})}):null}'
          'function __TEACH(e){let t=(0,_.useRef)(null),n=(0,_.useRef)(e);n.current=e;(0,_.useEffect)(()=>{let r=window.__smxTeach.mount(t.current,{skill:e.skill,anchor:e.anchor,onExit:()=>n.current.onExit()});return()=>r.unmount()},[e.skill,e.anchor]);return(0,S.jsx)(`div`,{ref:t})}'
          'function S_(){',
          'Teach components')
bb, nr = re.subn(r'(\(0,S\.jsx\)\(ud,\{html:([\w.?]+?)\.rationaleHtml,className:`[^`]*`\}\))', r'\1,(0,S.jsx)(__SMX,{q:\2})', bb)
if nr != 4:
    sys.exit(f'explanations: expected 4, found {nr}')
bb = once(bb, 'e.kind===`settings`&&(0,S.jsx)(Pm,{onBack:()=>void c()})',
          'e.kind===`teach`&&(0,S.jsx)(__TEACH,{skill:e.skill,anchor:e.anchor,onExit:()=>void c()},`teach:${e.skill??``}:${e.anchor??``}`),e.kind===`settings`&&(0,S.jsx)(Pm,{onBack:()=>void c()})',
          'Teach screen')
bb = once(bb, 'case`home`:return`home`;', 'case`home`:return`home`;case`teach`:return{kind:`teach`};', 'Teach route')
bb = once(bb, 'var lg=[{id:`practice`,title:`Practice`,links:[',
          'var lg=[{id:`practice`,title:`Practice`,links:[{to:`teach`,label:`Teach me`,hint:`Step-by-step lessons for every skill, then real questions. Starts with your weakest.`},',
          'Teach on the home screen')
bb = once(bb, '`Rule note \\\\u2022 `', '`Rule note \u2022 `', 'rule note bullet shown as text')
bb = once(bb, '<title>Blackbook</title>', '<title>Satmaxxing</title>', 'title')

# ---------- Teach content ----------
style = re.search(r'<style>(.*?)</style>', book, re.S).group(1)
book_css = re.sub(r'@font-face\{[^}]*\}', '', style)
scripts = re.findall(r'<script>(.*?)</script>', book, re.S)
katex = next(s for s in scripts if 'katex' in s[:3000] and len(s) > 100000)
body = sims.strip()
if not (body.startswith('/*') and '(()=>{' in body[:200] and body.endswith('})();')):
    sys.exit('sims.js has an unexpected shape')
body = body[body.index('(()=>{') + 6:-5]
body = body.replace("document.querySelectorAll('.sim[data-sim]')", "root.querySelectorAll('.sim[data-sim]')").replace("document.querySelectorAll('.try[data-ans]')", "root.querySelectorAll('.try[data-ans]')")
if 'document.querySelectorAll' in body:
    sys.exit('sims.js still reads the whole page')
sims_js = 'window.__smxSims=function(root,stepper){' + body + '};'
teach = {'lessons': LESSONS, 'tools': TOOLS, 'css': book_css + read('teach.css'), 'katex': katex}
teach_gz = gz64(json.dumps(teach, ensure_ascii=False).encode('utf-8'))

parent_js = read('parent.js').replace('__MAP__', json.dumps(MAP, ensure_ascii=False))
bb = once(bb, '<script type="module">',
          f'<style>{read("parent.css")}</style><script>{parent_js}</script><script>{read("teach.js")}</script><script>{sims_js}</script><script type="module">',
          'inject bridge')
i = bb.rfind('</body>')
bb = bb[:i] + f'<script type="text/plain" id="smx-teach-gz">{teach_gz}</script>\n' + bb[i:]

open(args.out, 'w', encoding='utf-8').write(bb)
size = os.path.getsize(args.out)
steps = sum(len(L['steps']) for L in LESSONS.values())
print(f'{args.out}: {size/1e6:.2f} MB (Blackbook build was {before/1e6:.2f} MB); {len(LESSONS)} lessons, {steps} steps; Desmos: {args.desmos}')
if size >= 5_000_000:
    sys.exit('over 5 MB')
