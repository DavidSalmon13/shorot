#!/usr/bin/env python3
"""Builds the app's icon font from icons.json. See README.md beside this file."""
import hashlib, json, re, sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import pathops
from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.svgLib.path import parse_path
from art import fluent_svg, gloss_svg, picture_font, render

HERE = Path(__file__).parent
ROOT = HERE.parent.parent
FIRST = 0xF100  # U+E000-E5FF is avoided: old iPhones draw their own emoji there
UPM, ADVANCE, MID = 1000, 1200, 350  # MID: the icons' vertical centre, level with capitals
SETS = {
    'gi': ('game-icons', '', 1080),  # drawn edge to edge
    'ph': ('ph', '-fill', 1240),     # drawn with padding
    'ph-bold': ('ph', '-bold', 1240),
}
src = Path(sys.argv[1] if len(sys.argv) > 1 else ROOT / 'node_modules/@iconify-json')
loaded = {}


def fetch(ref):
    """-> (path data, view box size, drawn size) of `set:name`."""
    prefix, name = ref.split(':')
    pack, suffix, size = SETS[prefix]
    data = loaded.setdefault(pack, json.loads((src / pack / 'icons.json').read_text()))
    icon = data['icons'][name + suffix]
    ds = re.findall(r'<path[^>]*?\sd="([^"]+)"', icon['body'])
    assert ds and not re.search(r'<(circle|rect|g|use|ellipse|line|poly)|transform|opacity', icon['body']), ref
    return ' '.join(ds), data.get('width', 16), size


def outline(d, box, size, opts):
    path = pathops.Path()
    s = size / box
    flip = -1 if opts.get('flip') else 1
    c = box / 2
    # SVG y runs down, font y runs up.
    m = (s * flip, 0, 0, -s, ADVANCE / 2 - c * s * flip, MID + c * s)
    if opts.get('rotate') == 90:  # clockwise, as seen
        m = (0, -s, -s, 0, ADVANCE / 2 + c * s, MID + c * s)
    parse_path(d, TransformPen(path.getPen(), m))
    path.simplify(fix_winding=True, keep_starting_points=False)
    return path


def filled(path):
    """The same silhouette without its holes: what the shade colour shows through them."""
    out = pathops.Path()
    for contour in path.contours:
        one = pathops.Path(contour)
        one.simplify(fix_winding=True)
        out = pathops.op(out, one, pathops.PathOp.UNION)
    return out


def glyph(path):
    pen = TTGlyphPen(None)
    path.draw(Cu2QuPen(pen, max_err=1.0, reverse_direction=True))
    return pen.glyph()


icons = [(e + [{}])[:3] for e in json.loads((HERE / 'icons.json').read_text())]
glyphs, cmap, colr, palette, codes = {'.notdef': TTGlyphPen(None).glyph()}, {}, {}, [], {}


def swatch(hexa):
    rgba = tuple(int(hexa[i:i + 2], 16) / 255 for i in (1, 3, 5)) + (1.0,)
    if rgba not in palette:
        palette.append(rgba)
    return palette.index(rgba)


for i, (name, ref, opts) in enumerate(icons):
    assert name not in codes, name
    codes[name] = FIRST + i
    cmap[FIRST + i] = name
    if ref == 'custom':
        layers = [(color, outline(d, 100, 1080, opts)) for color, d in opts['layers']]
        base = layers[0][1]
    else:
        base = outline(*fetch(ref), opts)
        layers = [(opts['color'], base)] if 'color' in opts else []
        if 'shade' in opts:
            layers.insert(0, (opts['shade'], filled(base)))
    glyphs[name] = glyph(base)
    if layers:
        colr[name] = []
        for n, (color, path) in enumerate(layers):
            layer = f'{name}.{n}'
            glyphs[layer] = glyph(path)
            colr[name].append((layer, swatch(color)))

fb = FontBuilder(UPM, isTTF=True)
fb.setupGlyphOrder(list(glyphs))
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics({g: (ADVANCE, fb.font['glyf'][g].xMin if fb.font['glyf'][g].numberOfContours else 0) for g in glyphs})
fb.setupHorizontalHeader(ascent=900, descent=-200)
fb.setupNameTable({'familyName': 'Shorot Icons', 'styleName': 'Regular'})
fb.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200)
fb.setupPost()
fb.font['COLR'] = buildCOLR(colr, version=0)
fb.font['CPAL'] = buildCPAL([palette])
fb.font['head'].created = fb.font['head'].modified = 0  # same input, same file
fb.font.recalcTimestamp = False
fb.font.flavor = 'woff2'
out = ROOT / 'public/fonts/icons.woff2'
fb.save(out)
version = hashlib.sha256(out.read_bytes()).hexdigest()[:8]
(ROOT / 'recaps/templates/_shared/icons.woff2').write_bytes(out.read_bytes())

# The glossy 3D pictures go in a second font that covers the same characters (art.py).
art = json.loads((HERE / 'art.json').read_text())
assert not set(art) - set(codes), set(art) - set(codes)
drawings = {}
for name, ref, opts in icons:
    if name not in art:
        continue
    spec = art[name] if isinstance(art[name], dict) else {'fluent': art[name]}
    if 'gloss' in spec:
        if ref == 'custom':
            shapes, box = [(c, d) for c, d in opts['layers']], 100
        else:
            d, box, _ = fetch(ref)
            shapes = [(spec['gloss'], d)]
        svg = gloss_svg(shapes, box)
    else:
        svg = fluent_svg(src / 'fluent-emoji/icons.json', spec['fluent'])
    drawings[name] = (svg, spec.get('hue', 0), spec.get('lift', 0))
with ThreadPoolExecutor() as pool:  # the work happens in resvg and pngquant processes
    pictures = dict(zip(drawings, pool.map(lambda job: render(*job), drawings.values())))
art_version = ''
for kind in ('cbdt', 'sbix'):  # Chrome and Android read the first, iPhones and Safari the second
    art_out = ROOT / f'public/fonts/icons3d-{kind}.woff2'
    picture_font(pictures, codes, kind).save(art_out)
    art_version = hashlib.sha256(art_out.read_bytes()).hexdigest()[:8]
    print(f'{art_out.name}: {len(pictures)} pictures, {art_out.stat().st_size // 1024} KB')
(ROOT / 'recaps/templates/_shared/icons3d.woff2').write_bytes((ROOT / 'public/fonts/icons3d-cbdt.woff2').read_bytes())
ranges = ', '.join(f'U+{codes[n]:X}' for n in pictures)

NOTE = 'Generated by tools/icons/build.py - edit tools/icons/icons.json instead.'
kebab = lambda n: re.sub(r'([A-Z])', r'-\1', n).lower()
js = ''.join(f"  {n}: '\\u{c:04x}',\n" for n, c in codes.items())
(ROOT / 'public/js/shared/icons.js').write_text(
    f'// {NOTE}\n/** The app\'s icons: characters of the "Shorot Icons" font, usable in any text. */\nexport const ICON = {{\n{js}}};\n')
(ROOT / 'server/lib/icons.js').write_text(f'// {NOTE}\nmodule.exports = {{\n{js}}};\n')
(ROOT / 'public/icons.css').write_text(
    f'/* {NOTE} */\n@font-face {{\n  font-family: \'Shorot Icons\';\n  font-weight: 100 900;\n  font-display: block;\n'
    f'  src: url(\'fonts/icons.woff2?v={version}\') format(\'woff2\');\n  unicode-range: U+{FIRST:X}-F2FF;\n}}\n\n'
    '/* The glossy 3D pictures, over the same characters. Firefox reads neither format, so it keeps the flat ones. */\n'
    "@supports not (-moz-appearance: none) {\n  @font-face {\n    font-family: 'Shorot Icons';\n    font-weight: 100 900;\n    font-display: block;\n"
    f"    src: url('fonts/icons3d-cbdt.woff2?v={art_version}') format('woff2') tech(color-CBDT),\n"
    f"      url('fonts/icons3d-sbix.woff2?v={art_version}') format('woff2') tech(color-sbix),\n"
    f"      url('fonts/icons3d-sbix.woff2?v={art_version}') format('woff2');\n"
    f'    unicode-range: {ranges};\n  }}\n}}\n\n'
    '/* In markup: <i class="ico ico-crown" aria-hidden="true"></i>. In CSS: content: var(--ico-crown). */\n'
    ".ico { font-family: 'Shorot Icons'; font-style: normal; font-weight: 400; }\n\n:root {\n"
    + ''.join(f"  --ico-{kebab(n)}: '\\{c:x}';\n" for n, c in codes.items()) + '}\n\n'
    + ''.join(f'.ico-{kebab(n)}::before {{ content: var(--ico-{kebab(n)}); }}\n' for n in codes))
print(f'{len(codes)} icons, {out.stat().st_size // 1024} KB')
