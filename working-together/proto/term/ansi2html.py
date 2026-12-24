"""ansi2html.py OUT.html TITLE FILE.ansi [FILE.ansi ...]: tmux captures (capture-pane -e) as one HTML page, side by
side, in a dark terminal's colours, so they can be pictured at twice the pixels. Model names on the screen are masked
(our files carry none); nothing else is changed."""
import html, re, sys
BASE = ['#000000', '#cd3131', '#0dbc79', '#e5e510', '#2472c8', '#bc3fbc', '#11a8cd', '#e5e5e5',
        '#666666', '#f14c4c', '#23d18b', '#f5f543', '#3b8eea', '#d670d6', '#29b8db', '#ffffff']
def c256(n):
    if n < 16: return BASE[n]
    if n < 232:
        n -= 16; r, g, b = n // 36, (n // 6) % 6, n % 6; v = [0, 95, 135, 175, 215, 255]
        return '#%02x%02x%02x' % (v[r], v[g], v[b])
    g = 8 + (n - 232) * 10; return '#%02x%02x%02x' % (g, g, g)
MASK = [(re.compile(r'(Haiku|Sonnet|Opus|Fable|GPT|Gemini)[- ]?[\w.]*( and (Haiku|Sonnet|Opus)[\w. ]*)?'), 'model')]
def line(s):
    st = {}; out = []; i = 0
    for m in re.finditer(r'\x1b\[([0-9;]*)m|([^\x1b]+)', s):
        if m.group(2) is not None:
            t = m.group(2)
            for rx, rep in MASK: t = rx.sub(rep, t)
            css = []
            fg, bg = st.get('fg'), st.get('bg')
            if st.get('rev'): fg, bg = (bg or '#1e1e1e'), (fg or '#d4d4d4')
            if fg: css.append('color:' + fg)
            if bg: css.append('background:' + bg)
            if st.get('b'): css.append('font-weight:700')
            if st.get('dim'): css.append('opacity:.6')
            if st.get('it'): css.append('font-style:italic')
            if st.get('u'): css.append('text-decoration:underline')
            out.append('<span style="%s">%s</span>' % (';'.join(css), html.escape(t)) if css else html.escape(t))
            continue
        ps = [int(x) if x else 0 for x in m.group(1).split(';')] if m.group(1) else [0]
        k = 0
        while k < len(ps):
            p = ps[k]
            if p == 0: st = {}
            elif p == 1: st['b'] = 1
            elif p == 2: st['dim'] = 1
            elif p == 3: st['it'] = 1
            elif p == 4: st['u'] = 1
            elif p == 7: st['rev'] = 1
            elif p == 22: st.pop('b', 0); st.pop('dim', 0)
            elif p == 23: st.pop('it', 0)
            elif p == 24: st.pop('u', 0)
            elif p == 27: st.pop('rev', 0)
            elif p == 39: st.pop('fg', 0)
            elif p == 49: st.pop('bg', 0)
            elif 30 <= p <= 37: st['fg'] = BASE[p - 30]
            elif 90 <= p <= 97: st['fg'] = BASE[p - 82]
            elif 40 <= p <= 47: st['bg'] = BASE[p - 40]
            elif 100 <= p <= 107: st['bg'] = BASE[p - 92]
            elif p in (38, 48) and k + 1 < len(ps):
                key = 'fg' if p == 38 else 'bg'
                if ps[k + 1] == 5 and k + 2 < len(ps): st[key] = c256(ps[k + 2]); k += 2
                elif ps[k + 1] == 2 and k + 4 < len(ps): st[key] = '#%02x%02x%02x' % tuple(ps[k + 2:k + 5]); k += 4
            k += 1
    return ''.join(out)
out, title, files = sys.argv[1], sys.argv[2], sys.argv[3:]
cols = []
for f in files:
    name = f.split('/')[-1].replace('.ansi', '')
    rows = open(f, encoding='utf-8', errors='replace').read().rstrip('\n').split('\n')
    cols.append('<figure><figcaption>%s</figcaption><pre>%s</pre></figure>' % (html.escape(name), '\n'.join(line(r) for r in rows)))
open(out, 'w').write('''<!DOCTYPE html><meta charset="utf-8"><title>%s</title><style>
body{margin:0;background:#2b2b2b;color:#bbb;font:13px/1.3 sans-serif;padding:14px;display:flex;gap:14px;align-items:flex-start}
h1{display:none}figure{margin:0}figcaption{margin:0 0 6px}
pre{margin:0;background:#1e1e1e;color:#d4d4d4;font:13px/17px "DejaVu Sans Mono",monospace;padding:10px 12px;white-space:pre;font-variant-ligatures:none}
</style><h1>%s</h1>%s''' % (html.escape(title), html.escape(title), ''.join(cols)))
