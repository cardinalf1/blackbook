"""Turns the revision book's chapters into Teach lessons (used by build.py).

Each skill code gets: the chapter's basics (every section before its first question type), the
question types that belong to that skill, and the chapter recap. The book's own practice sets and
answer keys are left out: Teach practises on real questions from the user's Blackbook bank.
"""
import html as H
import re
import sys

DOMAINS = {
    'H': ('math', 'Algebra'), 'P': ('math', 'Advanced Math'), 'Q': ('math', 'Problem-Solving and Data Analysis'),
    'S': ('math', 'Geometry and Trigonometry'),
    'CID': ('rw', 'Information and Ideas'), 'COE': ('rw', 'Information and Ideas'), 'INF': ('rw', 'Information and Ideas'),
    'WIC': ('rw', 'Craft and Structure'), 'TSP': ('rw', 'Craft and Structure'), 'CTC': ('rw', 'Craft and Structure'),
    'TRA': ('rw', 'Expression of Ideas'), 'SYN': ('rw', 'Expression of Ideas'),
    'BOU': ('rw', 'Standard English Conventions'), 'FSS': ('rw', 'Standard English Conventions'),
}

# skill code -> (chapter, question types in that chapter; None = every type in the chapter)
TYPES = {
    'H.A.': ('02', ['2.1', '2.2']), 'H.B.': ('02', ['2.4', '2.5', '2.6', '2.7', '2.8', '2.9', '2.11']),
    'H.C.': ('02', ['2.3', '2.10']), 'H.D.': ('03', ['3.1', '3.2', '3.3', '3.4']), 'H.E.': ('03', ['3.5', '3.6', '3.7', '3.8']),
    'P.A.': ('04', None), 'P.B.': ('05', None), 'P.C.': ('06', None),
    'Q.A.': ('07', ['7.1', '7.2', '7.3', '7.8', '7.9']), 'Q.B.': ('07', ['7.4', '7.5', '7.6', '7.7']),
    'Q.C.': ('08', ['8.1', '8.2', '8.3', '8.4', '8.7', '8.8']), 'Q.D.': ('08', ['8.5', '8.6']),
    'Q.E.': ('09', ['9.1', '9.2', '9.3']), 'Q.F.': ('09', ['9.4', '9.5']), 'Q.G.': ('09', ['9.6']),
    'S.A.': ('10', ['10.1', '10.2', '10.3']), 'S.B.': ('10', ['10.4', '10.5', '10.6']),
    'S.C.': ('11', ['11.1', '11.2', '11.3']), 'S.D.': ('11', ['11.4', '11.5', '11.6', '11.7']),
    'CID': ('12', ['12.1', '12.2']), 'COE': ('12', ['12.3', '12.4', '12.5']), 'INF': ('12', ['12.6']),
    'WIC': ('13', ['13.1']), 'TSP': ('13', ['13.2', '13.3', '13.4']), 'CTC': ('13', ['13.5']),
    'TRA': ('14', ['14.1']), 'SYN': ('14', ['14.2']), 'BOU': ('15', None), 'FSS': ('16', None),
}
TOOLKIT = ['01', '17', '18', '19', '20']


def domain_of(code):
    return DOMAINS.get(code) or DOMAINS[code[0]]


def strip_tags(s):
    return H.unescape(re.sub(r'<[^>]+>', '', s)).strip()


def chapters(book_html):
    body = book_html[book_html.index('<main id="main">') + 16:book_html.index('</main>')]
    out = {}
    for m in re.finditer(r'<article id="ch-(\d\d)"[^>]*data-title="([^"]*)"[^>]*>(.*?)</article>', body, re.S):
        n, title, art = m.group(1), H.unescape(m.group(2)), m.group(3)
        recap = ''
        r = art.find('<div class="recap"')
        if r >= 0:
            recap, art = art[r:], art[:r]
        p = re.search(r'<h2 id="c\d\d-practice', art)
        if p:
            art = art[:p.start()]
        a = art.find('<section id="c' + n + '-answers')
        if a >= 0:
            art = art[:a]
        parts = re.split(r'(?=<h2 id=")', art)
        intro = re.sub(r'<div class="chead">.*?</div><div class="cpart">.*?</div>', '', parts[0], flags=re.S).strip()
        segs = []
        for part in parts[1:]:
            h = re.match(r'<h2 id="([^"]+)"[^>]*>(.*?)</h2>', part, re.S)
            sid, stitle = h.group(1), strip_tags(h.group(2))
            t = re.match(r'c\d\d-type-(\d+\.\d+)-', sid)
            segs.append({'id': sid, 'title': stitle, 'type': t.group(1) if t else None, 'html': part[h.end():].strip()})
        out[n] = {'title': title, 'intro': intro, 'segs': segs, 'recap': recap}
    return out


def lessons(book_html, skill_names):
    ch = chapters(book_html)
    les, used = {}, {}
    for code, (n, types) in TYPES.items():
        c = ch[n]
        first = next((i for i, s in enumerate(c['segs']) if s['type']), len(c['segs']))
        steps = []
        basics = c['segs'][:first]
        if c['intro'] or basics:
            intro_html = c['intro']
            if basics:
                steps.append({'id': basics[0]['id'], 'title': basics[0]['title'], 'html': intro_html + basics[0]['html'], 'kind': 'basics'})
                for s in basics[1:]:
                    steps.append({'id': s['id'], 'title': s['title'], 'html': s['html'], 'kind': 'basics'})
            else:
                steps.append({'id': f'ch-{n}', 'title': 'The basics', 'html': intro_html, 'kind': 'basics'})
        for s in c['segs'][first:]:
            if s['type'] and (types is None or s['type'] in types):
                steps.append({'id': s['id'], 'title': s['title'], 'html': s['html'], 'kind': 'type'})
                used.setdefault(n, set()).add(s['type'])
        if c['recap']:
            steps.append({'id': f'c{n}-recap', 'title': 'Recap', 'html': c['recap'], 'kind': 'recap'})
        sec, dom = domain_of(code)
        les[code] = {'code': code, 'chapter': n, 'chapterTitle': c['title'], 'skill': skill_names[code], 'section': sec,
                     'domain': dom, 'steps': steps}
    for n, c in ch.items():
        for s in c['segs']:
            if s['type'] and n in used and s['type'] not in used[n]:
                sys.exit(f'question type {s["type"]} in chapter {n} belongs to no skill')
    tools = []
    for n in TOOLKIT:
        c = ch[n]
        steps = []
        for i, s in enumerate(c['segs']):
            steps.append({'id': s['id'], 'title': s['title'], 'html': (c['intro'] if i == 0 else '') + s['html'], 'kind': 'basics'})
        if c['recap']:
            steps.append({'id': f'c{n}-recap', 'title': 'Recap', 'html': c['recap'], 'kind': 'recap'})
        tools.append({'code': 'ch' + n, 'chapter': n, 'chapterTitle': c['title'], 'skill': c['title'], 'section': 'math' if n in ('01', '17') else 'both',
                      'domain': 'Toolkit', 'steps': steps})
    return les, tools
