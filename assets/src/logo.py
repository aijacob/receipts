from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import os
FONT = os.environ.get('JBM_WOFF', 'jetbrains-mono-latin-800-normal.woff')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
INK, PAPER, GREEN = '#0F1115', '#F3EEE3', '#1FA463'

def text_path(text, size, x, y, tracking=0.0, fontfile=FONT):
    f = TTFont(fontfile); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    s = size / upm; pen = SVGPathPen(gs); cx = x
    for ch in text:
        g = cmap[ord(ch)]
        tp = TransformPen(pen, (s, 0, 0, -s, cx, y))
        gs[g].draw(tp)
        cx += gs[g].width * s + tracking * size
    return pen.getCommands(), cx - tracking * size

def slip_path(l, r, top, bottom, teeth, depth, radius):
    w = (r - l) / teeth
    d = f'M{l},{top+radius} Q{l},{top} {l+radius},{top} H{r-radius} Q{r},{top} {r},{top+radius} V{bottom}'
    x = r
    for i in range(teeth):
        d += f' L{x - w/2:.2f},{bottom + depth} L{x - w:.2f},{bottom}'
        x -= w
    return d + ' Z'

def mark(bg=True):
    slip = slip_path(150, 362, 92, 392, 6, 20, 16)
    parts = []
    if bg:
        parts.append(f'<rect width="512" height="512" rx="116" fill="{INK}"/>')
    parts.append(f'<path d="{slip}" fill="{PAPER}"/>')
    for (y, w) in ((140, 116), (180, 152), (220, 84)):
        parts.append(f'<rect x="182" y="{y}" width="{w}" height="18" rx="9" fill="{INK}" opacity="0.88"/>')
    parts.append(f'<path d="M196 306 L240 348 L322 262" fill="none" stroke="{GREEN}" stroke-width="38" stroke-linecap="round" stroke-linejoin="round"/>')
    return '\n  '.join(parts)

logo = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="receipts logo">
  <title>receipts</title>
  {mark()}
</svg>
'''
open(f'{OUT}/logo.svg', 'w').write(logo)

# Wordmark lockup: mark (scaled to 120) + text
H = 160
d, endx = text_path('receipts', 112, 168, 117, tracking=-0.02)
W = int(endx + 8)
for name, color in (('light', INK), ('dark', PAPER)):
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}" width="{W}" height="{H}" role="img" aria-label="receipts">
  <title>receipts</title>
  <g transform="translate(0 10) scale(0.2734375)">
  {mark()}
  </g>
  <path d="{d}" fill="{color}"/>
</svg>
'''
    open(f'{OUT}/logo-wordmark-{name}.svg', 'w').write(svg)
print('wordmark width', W)
