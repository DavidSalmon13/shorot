"""The glossy 3D icons: draws each one to a small PNG and packs them into a bitmap font."""
import colorsys, functools, io, json, subprocess
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable
from fontTools.ttLib.tables.BitmapGlyphMetrics import SmallGlyphMetrics
from fontTools.ttLib.tables.C_B_D_T_ import cbdt_bitmap_format_17
from fontTools.ttLib.tables.E_B_L_C_ import SbitLineMetrics, Strike as CblcStrike, eblc_index_sub_table_1
from fontTools.ttLib.tables.sbixGlyph import Glyph as SbixGlyph
from fontTools.ttLib.tables.sbixStrike import Strike as SbixStrike
from PIL import Image

UPM, ADVANCE, MID, SIZE = 1000, 1200, 350, 1080  # same box as build.py's flat icons
PPEM = 136
PX = round(SIZE * PPEM / UPM)  # the longest side of a picture


@functools.cache
def load(pack):
    return json.loads(pack.read_text())


def fluent_svg(pack, name):
    data = load(pack)
    alias = data.get('aliases', {}).get(name, {})
    flip = ' transform="matrix(-1 0 0 1 32 0)"' if alias.get('hFlip') else ''
    name = alias.get('parent', name)
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><g{flip}>{data["icons"][name]["body"]}</g></svg>'


def mix(hexa, other, amount):
    a, b = ([int(c[i:i + 2], 16) for i in (1, 3, 5)] for c in (hexa, other))
    return '#' + ''.join(f'{round(x + (y - x) * amount):02x}' for x, y in zip(a, b))


def gloss_svg(shapes, box):
    """Shades flat `(colour, path)` shapes like the Fluent set: light from the top left, soft inner glow."""
    u = box / 32
    defs, body = '', ''
    for i, (color, d) in enumerate(shapes):
        warm = mix(color, '#8a1f6b', 0.45)
        defs += (
            f'<linearGradient id="g{i}" x1="0.2" y1="0" x2="0.7" y2="1"><stop offset="0" stop-color="{mix(color, "#ffffff", 0.35)}"/>'
            f'<stop offset="0.5" stop-color="{color}"/><stop offset="1" stop-color="{warm}"/></linearGradient>'
            f'<filter id="f{i}" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">'
            + ''.join(
                f'<feOffset in="SourceAlpha" dx="{dx * u}" dy="{dy * u}"/><feGaussianBlur stdDeviation="{0.6 * u}" result="b"/>'
                f'<feComposite in="SourceAlpha" in2="b" operator="out" result="edge"/>'
                f'<feFlood flood-color="{c}" flood-opacity="{o}"/><feComposite in2="edge" operator="in" result="s{n}"/>'
                for n, (dx, dy, c, o) in enumerate([(0.9, 0.9, '#ffffff', 0.75), (-0.9, -0.9, mix(warm, '#30104a', 0.5), 0.6)]))
            + '<feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="s1"/><feMergeNode in="s0"/></feMerge></filter>')
        body += f'<path d="{d}" fill="url(#g{i})" filter="url(#f{i})"/>'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {box} {box}"><defs>{defs}</defs>{body}</svg>'


def render(svg, hue=0, lift=0):
    """-> PNG bytes, trimmed to the drawing, longest side PX."""
    raw = subprocess.run(['resvg', '--resources-dir', '.', '-w', '512', '-h', '512', '-', '-c'], input=svg.encode(), stdout=subprocess.PIPE, check=True).stdout
    img = Image.open(io.BytesIO(raw)).convert('RGBA')
    img = img.crop(img.getchannel('A').point(lambda a: 255 if a > 8 else 0).getbbox())
    scale = PX / max(img.size)
    img = img.resize([max(1, round(s * scale)) for s in img.size], Image.LANCZOS)
    if hue or lift:
        px = img.load()
        for y in range(img.height):
            for x in range(img.width):
                r, g, b, a = px[x, y]
                h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
                px[x, y] = (*(round(c * 255) for c in colorsys.hsv_to_rgb((h + hue / 360) % 1, s * 0.75, v + (1 - v) * lift)), a)
    buf = io.BytesIO()
    img.save(buf, 'PNG')
    return subprocess.run(['pngquant', '64', '--speed', '1', '--strip', '-'], input=buf.getvalue(), stdout=subprocess.PIPE, check=True).stdout


def corners(x0, y0, x1, y1):
    """Invisible specks at two corners: bitmaps are placed from the corner of the glyph's outline box."""
    pen = TTGlyphPen(None)
    for x, y, d in ((x0, y0, 1), (x1, y1, -1)):
        pen.moveTo((x, y)); pen.lineTo((x, y + d)); pen.lineTo((x + d, y)); pen.closePath()
    return pen.glyph()


def picture_font(pictures, codes, kind):
    k = UPM / PPEM
    glyphs, place = {'.notdef': TTGlyphPen(None).glyph()}, {}
    for name, png in pictures.items():
        w, h = Image.open(io.BytesIO(png)).size
        left, bottom = round((ADVANCE / k - w) / 2), round(MID / k - h / 2)
        place[name] = (w, h, left, bottom)
        glyphs[name] = corners(*(round(v * k) for v in (left, bottom, left + w, bottom + h)))
    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap({codes[n]: n for n in pictures})
    fb.setupGlyf(glyphs)
    fb.setupHorizontalMetrics({g: (ADVANCE, fb.font['glyf'][g].xMin if g in place else 0) for g in glyphs})
    fb.setupHorizontalHeader(ascent=900, descent=-200)
    fb.setupNameTable({'familyName': 'Shorot Icons 3D', 'styleName': 'Regular'})
    fb.setupOS2(sTypoAscender=900, sTypoDescender=-200, usWinAscent=900, usWinDescent=200)
    fb.setupPost()
    font = fb.font
    (add_sbix if kind == 'sbix' else add_cbdt)(font, pictures, place)
    font['head'].created = font['head'].modified = 0
    font.recalcTimestamp = False
    font.flavor = 'woff2'
    return font


def add_sbix(font, pictures, place):
    strike = SbixStrike(ppem=PPEM, resolution=72)
    for name, png in pictures.items():
        strike.glyphs[name] = SbixGlyph(glyphName=name, graphicType='png ', imageData=png, originOffsetX=0, originOffsetY=0)
    font['sbix'] = table = newTable('sbix')
    table.version, table.flags, table.strikes = 1, 1, {PPEM: strike}


def add_cbdt(font, pictures, place):
    data, locations, at = {}, [], 4
    for name, png in pictures.items():
        w, h, left, bottom = place[name]
        rec = cbdt_bitmap_format_17(b'', None)
        rec.metrics = m = SmallGlyphMetrics()
        m.width, m.height, m.BearingX, m.BearingY, m.Advance = w, h, left, bottom + h, round(ADVANCE * PPEM / UPM)
        rec.imageData = png
        data[name] = rec
        locations.append((at, at + 9 + len(png)))
        at += 9 + len(png)
    strike = CblcStrike()
    size = strike.bitmapSizeTable
    size.startGlyphIndex, size.endGlyphIndex = 1, len(pictures)
    size.ppemX = size.ppemY = PPEM
    size.colorRef, size.bitDepth, size.flags = 0, 32, 1
    line = SbitLineMetrics()
    for f in ('caretSlopeNumerator', 'caretSlopeDenominator', 'caretOffset', 'minOriginSB', 'minAdvanceSB', 'maxBeforeBL', 'minAfterBL', 'pad1', 'pad2'):
        setattr(line, f, 0)
    line.ascender, line.descender, line.widthMax = round(0.9 * PPEM), -round(0.2 * PPEM), round(ADVANCE * PPEM / UPM)
    size.hori = size.vert = line
    sub = eblc_index_sub_table_1(b'', font)
    sub.indexFormat, sub.imageFormat, sub.imageSize = 1, 17, PX
    sub.names, sub.locations = list(pictures), locations
    strike.indexSubTables = [sub]
    font['CBDT'], font['CBLC'] = newTable('CBDT'), newTable('CBLC')
    font['CBDT'].version = font['CBLC'].version = 3.0
    font['CBDT'].strikeData, font['CBLC'].strikes = [data], [strike]
