"""Huddle's mark, wordmark, README banner and link preview, drawn from numbers so that they stay one drawing.

    pip install fonttools brotli uharfbuzz && python3 docs/brand/make.py

The mark is a handover, as the page draws one (D.braid in src/web/draw.js): two people are two strands, whoever drives
is the thick one, and the strands cross where the wheel changes hands, the one taking it on top. The gap where they
cross is cut out, not painted, so every file works on any background. Words are outlines of Host Grotesk (the page's
typeface, src/web/OFL.txt), so they need no font where they are shown. Colours are the page's first two people."""
import io, math, os

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont

HERE = os.path.dirname(os.path.abspath(__file__))
FONT = os.path.join(HERE, "..", "..", "src", "web", "host.woff2")
LIGHT = dict(bg="#ffffff", line="#dedee0", ink="#0c0c0e", mid="#62626a", a="#2350ff", b="#ff5a1f", c="#00a878")
DARK = dict(bg="#0f1012", line="#34363a", ink="#f4f3f0", mid="#a3a3ab", a="#6d8dff", b="#ff7a47", c="#2cc896")


def sst(u):
    # level where it leaves and level where it arrives, and no kink at either end
    return 0 if u <= 0 else 1 if u >= 1 else u ** 3 * (u * (6 * u - 15) + 10)


def strand(x0, x1, y, w, step=3.0):
    """A strand from x0 to x1 with round ends; y(x) and w(x) are its height and its weight."""
    a, b = x0 + w(x0) / 2, x1 - w(x1) / 2
    n = max(2, int((b - a) / step))
    top, low = [], []
    for i in range(n + 1):
        x = a + (b - a) * i / n
        d = .01
        dx, dy = 2 * d, y(x + d) - y(x - d)
        l = math.hypot(dx, dy)
        h = w(x) / 2
        top.append((x + dy / l * h, y(x) - dx / l * h))
        low.append((x - dy / l * h, y(x) + dx / l * h))
    f = lambda p: f"{p[0]:.2f} {p[1]:.2f}"
    ra, rb = w(a) / 2, w(b) / 2
    return (f"M{f(low[0])}A{ra:.2f} {ra:.2f} 0 0 1 {f(top[0])}L" + "L".join(map(f, top[1:]))
            + f"A{rb:.2f} {rb:.2f} 0 0 1 {f(low[-1])}L" + "L".join(map(f, reversed(low[:-1]))) + "Z")


def handover(x0, x1, at, half, high, low, thick, thin, gap, start_b=None, step=3.0):
    """a drives until `at`, then b: (path of a, path of b, the cut in a around b)."""
    e = lambda x: sst((x - at) / (2 * half) + .5)
    ya, wa = lambda x: low + (high - low) * e(x), lambda x: thick + (thin - thick) * e(x)
    yb, wb = lambda x: high + (low - high) * e(x), lambda x: thin + (thick - thin) * e(x)
    # the paper edge is full where they cross and nothing where they run apart, as in the page
    cut = lambda x: wb(x) + 2 * gap * sst(1.6 * (1 - abs(x - at) / (half * 1.15)))
    bx = x0 if start_b is None else start_b
    return (strand(x0, x1, ya, wa, step), strand(bx, x1, yb, wb, step),
            strand(max(bx, at - half * 1.15), at + half * 1.15, yb, cut, step))


_fonts = {}


def words(text, x, y, size, weight, track=-.025):
    """The outline of a line of words, kerned, its baseline at y, and where it ends."""
    if weight not in _fonts:
        f = instantiateVariableFont(TTFont(FONT), {"wght": weight})
        f.flavor, raw = None, io.BytesIO()
        f.save(raw)
        _fonts[weight] = f, hb.Font(hb.Face(raw.getvalue()))
    f, shaper = _fonts[weight]
    gs, k, d, buf = f.getGlyphSet(), size / f["head"].unitsPerEm, [], hb.Buffer()
    buf.add_str(text)
    buf.guess_segment_properties()
    hb.shape(shaper, buf, {"kern": True, "liga": False})
    for i, at in zip(buf.glyph_infos, buf.glyph_positions):
        p = SVGPathPen(gs, ntos=lambda v: f"{v:.2f}".rstrip("0").rstrip("."))
        gs[f.getGlyphName(i.codepoint)].draw(TransformPen(p, (k, 0, 0, -k, x + at.x_offset * k, y)))
        d.append(p.getCommands())
        x += at.x_advance * k + track * size
    return "".join(d), x - track * size


def svg(w, h, body, label, extra=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" '
            f'aria-label="{label}">{extra}{body}</svg>\n')


def cut_mask(id, w, h, cut):
    return (f'<mask id="{id}" maskUnits="userSpaceOnUse" x="0" y="0" width="{w}" height="{h}">'
            f'<path fill="#fff" d="M0 0H{w}V{h}H0Z"/><path fill="#000" d="{cut}"/></mask>')


def mark(c, x=0, y=0, s=1, id="m"):
    """The mark on a 64 square: the wheel passes from one to the other."""
    a, b, cut = handover(3, 61, 32, 25, 20, 44, 13.5, 6.5, 3, step=.5)
    return (f'<g transform="translate({x} {y}) scale({s})">{cut_mask(id, 64, 64, cut)}'
            f'<path fill="{c["a"]}" mask="url(#{id})" d="{a}"/><path fill="{c["b"]}" d="{b}"/></g>')


def scene(c, w, top, thick, thin, size, left, right, at, joins, id):
    """The session under the headline: mira drives, jonas takes the wheel, priya joins to watch. top: the highest lane."""
    pitch = thick * 1.75
    y2, y1, y0 = top, top + pitch, top + 2 * pitch + thick * .12
    a, b, cut = handover(left, w - right, at, thick * 2.7, y1, y0, thick, thin, thick * .13)
    r, sw = thin * 1.25, thin * .55
    ring = (f'<circle cx="{joins}" cy="{y2}" r="{r:.2f}" fill="none" stroke="{c["c"]}" stroke-width="{sw:.2f}"/>'
            f'<path fill="{c["c"]}" d="M{joins + r:.2f} {y2 - thin / 2:.2f}H{w - right - thin / 2}a{thin / 2} {thin / 2} 0 0 1 0 {thin}H{joins + r:.2f}Z"/>')
    out = [cut_mask(id, w, math.ceil(y0 + thick), cut),
           f'<g class="d"><path fill="{c["a"]}" mask="url(#{id})" d="{a}"/><path fill="{c["b"]}" d="{b}"/>{ring}</g>']
    base = size * .35
    for name, y in (("mira", y0), ("jonas", y1)):
        out.append(f'<path fill="{c["ink"]}" d="{words(name, 0, y + base, size, 600)[0]}"/>')
    tx = w - right + size
    for name, does, y in (("priya", "watches", y2), ("mira", "follows", y1), ("jonas", "drives", y0)):
        d, e = words(name, tx, y + base, size, 600)
        out.append(f'<path class="l" fill="{c["ink"]}" d="{d}"/>'
                   f'<path class="l" fill="{c["mid"]}" d="{words(does, e + size * .42, y + base, size, 400, -.01)[0]}"/>')
    return "".join(out)


# The session draws itself in once, from left to right, and the names at its end come last. Where nothing moves (reduced
# motion, a reader that shows no animation) all of it is simply there.
MOTION = ("<style>@media (prefers-reduced-motion:no-preference){"
          ".d{animation:d 1.9s cubic-bezier(.45,0,.2,1) both}@keyframes d{from{clip-path:inset(-20px 100% -20px 0)}to{clip-path:inset(-20px -20px -20px 0)}}"
          ".l{animation:l .5s 1.6s both}@keyframes l{from{opacity:0}}}</style>")


def save(name, text):
    with open(os.path.join(HERE, name), "w") as f:
        f.write(text)


def main():
    for name, c in (("light", LIGHT), ("dark", DARK)):
        save(f"mark-{name}.svg", svg(64, 64, mark(c), "Huddle"))
        d, end = words("Huddle", 78, 45.5, 46, 600, -.03)
        save(f"wordmark-{name}.svg", svg(math.ceil(end + 4), 64, mark(c) + f'<path fill="{c["ink"]}" d="{d}"/>', "Huddle"))
        line, _ = words("Your team, in the same", 0, 168, 78, 500, -.035)
        two, _ = words("coding session.", 0, 250, 78, 500, -.035)
        head = (mark(c, -3, -10, .85, "h") + f'<path fill="{c["ink"]}" d="{words("Huddle", 60, 30, 32, 600, -.03)[0]}"/>'
                f'<path fill="{c["ink"]}" d="{line}{two}"/>')
        # it brings its own ground, framed as docs/pictures/frame.py frames the pictures: GitHub chooses between the two
        # by the reader's computer, which may be dark while GitHub itself is light, or the other way round
        body = (f'<rect x="1" y="1" width="1318" height="574" rx="22" fill="{c["bg"]}" stroke="{c["line"]}" stroke-width="1.6"/>'
                '<g transform="translate(60 64)">' + head + scene(c, 1200, 330, 30, 8, 24, 96, 196, 520, 742, "s") + "</g>")
        save(f"banner-{name}.svg", svg(1320, 576, body, "Huddle. Your team, in the same coding session.", MOTION))
    # the picture a link to the repository shows (GitHub: Settings, General, Social preview; as a PNG, 1280 by 640)
    c = LIGHT
    body = (f'<path fill="{c["bg"]}" d="M0 0H1280V640H0Z"/><g transform="translate(72 74)">' + mark(c, -3, -10, .95, "h")
            + f'<path fill="{c["ink"]}" d="{words("Huddle", 66, 33, 36, 600, -.03)[0]}{words("Your team, in the same", 0, 182, 84, 500, -.035)[0]}'
            f'{words("coding session.", 0, 270, 84, 500, -.035)[0]}"/>' + scene(c, 1136, 358, 30, 8, 24, 96, 196, 490, 700, "s") + "</g>")
    save("social.svg", svg(1280, 640, body, "Huddle. Your team, in the same coding session."))


if __name__ == "__main__":
    main()
