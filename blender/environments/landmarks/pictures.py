"""
Two sheets of small pictures (not tiling) that go into the same texture array as the surfaces:
house fronts (doors, windows, shutters, shop fronts) and train parts (windows with a warm interior, doors, bogies, grilles).
Painted at 2048, four times the final size. Every sheet is a grid of 4 x 4 cells; CELLS gives name -> (column, row, width) from the TOP left.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from paint import N, rgb, mix, step, spectral, blur, streaks, normals, cavity

S = 2048
C = S // 4

from cells import FACADE, TRAIN  # noqa: E402


class Sheet:
    """Four pictures painted together: colour, height, roughness and glow."""

    def __init__(self, base, height=128, rough=0.8):
        self.c = Image.new('RGB', (S, S), base)
        self.h = Image.new('L', (S, S), height)
        self.r = Image.new('L', (S, S), int(rough * 255))
        self.g = Image.new('L', (S, S), 0)
        self.dc, self.dh, self.dr, self.dg = (ImageDraw.Draw(i) for i in (self.c, self.h, self.r, self.g))
        self.ox = self.oy = 0
        self.w = C

    def cell(self, spec):
        self.ox, self.oy, self.w = spec[0] * C, spec[1] * C, spec[2] * C

    def box(self, x0, y0, x1, y1):
        return [self.ox + x0 * self.w, self.oy + y0 * C, self.ox + x1 * self.w - 1, self.oy + y1 * C - 1]

    def rect(self, x0, y0, x1, y1, c=None, h=None, r=None, g=None, rad=0):
        b = self.box(x0, y0, x1, y1)
        for d, v in ((self.dc, c), (self.dh, h), (self.dr, None if r is None else int(r * 255)), (self.dg, None if g is None else int(g * 255))):
            if v is not None:
                d.rounded_rectangle(b, rad * C, fill=v) if rad else d.rectangle(b, fill=v)

    def ell(self, x0, y0, x1, y1, c=None, h=None, r=None, g=None):
        b = self.box(x0, y0, x1, y1)
        for d, v in ((self.dc, c), (self.dh, h), (self.dr, None if r is None else int(r * 255)), (self.dg, None if g is None else int(g * 255))):
            if v is not None:
                d.ellipse(b, fill=v)

    def line(self, pts, width, c=None, h=None):
        q = [(self.ox + x * self.w, self.oy + y * C) for x, y in pts]
        if c is not None: self.dc.line(q, fill=c, width=max(1, int(width * C)), joint='curve')
        if h is not None: self.dh.line(q, fill=h, width=max(1, int(width * C)), joint='curve')

    def paste(self, x0, y0, x1, y1, rgbimg):
        b = self.box(x0, y0, x1, y1)
        self.c.paste(rgbimg.resize((int(b[2] - b[0]) + 1, int(b[3] - b[1]) + 1), Image.LANCZOS), (int(b[0]), int(b[1])))

    def finish(self, k=0.55, wear=0.35, seed=300, cav=0.05):
        f = lambda im: np.asarray(im.resize((N, N), Image.LANCZOS), np.float32) / 255
        a, h, r, g = f(self.c), f(self.h), f(self.r), f(self.g)
        h = blur(h, 0.8) * 34
        fine, mid = spectral(seed, 0.9, 40), spectral(seed + 1, 1.8, 6, 160)
        dirt = np.clip(streaks(seed + 2, 40, 0.5) * 0.5 + step(0.5, 0.9, mid) * 0.4, 0, 1) * wear
        a = mix(a * (0.94 + 0.12 * fine)[..., None], '#5a5346', dirt * 0.7)
        cv = cavity(h, 7, cav)
        return dict(albedo=np.clip(a, 0, 1), normal=normals(h + fine * 0.4, k), rough=np.clip(r + 0.2 * dirt, 0.05, 1), cavity=cv, aux=g)


def interior(seed, w=256, h=256, warm=True, seats=False):
    """A soft view into a lit room: lamp glow from the top, dark furniture below."""
    r = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w].astype(np.float32)
    u, v = x / w, y / h
    lamp = np.exp(-(((u - r.uniform(.3, .7)) / .34) ** 2 + ((v - .18) / .34) ** 2))
    base = np.array([0.33, 0.24, 0.15]) if warm else np.array([0.16, 0.19, 0.20])
    img = base[None, None] * (0.45 + 0.4 * (1 - v))[..., None] + np.array([0.62, 0.42, 0.20])[None, None] * lamp[..., None] * (0.75 if warm else 0.25)
    im = Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8))
    d = ImageDraw.Draw(im)
    if seats:
        for i in range(3):
            q = (i + r.uniform(.05, .2)) * w / 3
            d.rounded_rectangle([q, h * .52, q + w * .20, h * 1.1], 9, fill=(48, 62, 82))
            if r.random() < 0.62:
                d.ellipse([q + w * .05, h * .30, q + w * .15, h * .47], fill=(62, 42, 30))
                d.rounded_rectangle([q + w * .015, h * .45, q + w * .19, h * .85], 10, fill=tuple(int(c) for c in r.integers(60, 170, 3)))
        d.rectangle([0, h * .10, w, h * .135], fill=(196, 170, 120))
    else:
        for i in range(4):
            q = r.uniform(0, .85) * w
            t = r.uniform(.45, .8) * h
            d.rectangle([q, t, q + r.uniform(.1, .3) * w, h], fill=tuple(int(c) for c in r.integers(24, 78, 3)))
    return im.filter(ImageFilter.GaussianBlur(2.2))


def shop_goods(seed, w=256, h=256):
    """Open shop front: shelves of colourful goods in the shade."""
    r = np.random.default_rng(seed)
    im = Image.new('RGB', (w, h), (44, 36, 30))
    d = ImageDraw.Draw(im)
    for s in range(4):
        y = h * (0.22 + 0.17 * s)
        x = 6
        while x < w - 8:
            q = r.uniform(5, 13)
            t = r.uniform(12, 30)
            c = [(186, 60, 40), (206, 160, 60), (70, 120, 70), (60, 96, 150), (210, 200, 180), (150, 60, 80)][r.integers(6)]
            f = r.uniform(.45, .8)
            d.rectangle([x, y - t, x + q, y], fill=tuple(int(v * f) for v in c))
            x += q + r.uniform(1, 5)
        d.rectangle([0, y, w, y + 4], fill=(92, 72, 50))
    y, x = np.mgrid[0:h, 0:w] / np.array([h, w])[:, None, None]
    glow = np.exp(-(((x - .5) / .4) ** 2 + ((y - .1) / .5) ** 2))
    a = np.asarray(im, np.float32) * (0.55 + 0.9 * glow)[..., None]
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))


GLASS = (52, 62, 68)
WHITE = (226, 222, 212)


def facade():
    s = Sheet((222, 218, 208), 128, 0.86)
    # Closed louvred shutters, neutral: tinted green, blue or brown by the house.
    s.cell(FACADE['shutters'])
    s.rect(0, 0, 1, 1, (232, 229, 221), 150, .62)
    s.rect(.05, .05, .95, .95, (120, 116, 108), 70, .7)
    for i in range(2):
        x = .07 + .435 * i
        s.rect(x, .07, x + .425, .93, (222, 219, 210), 150, .6)
        for p in range(2):
            y0 = .11 + p * .41
            s.rect(x + .05, y0, x + .375, y0 + .37, (96, 92, 85), 92, .7)
            for k in range(11):
                y = y0 + .006 + k * .0335
                s.rect(x + .05, y, x + .375, y + .020, (214, 210, 200), 146 - k % 2, .6)
    # Glass casement behind an iron grille.
    s.cell(FACADE['casement'])
    s.rect(0, 0, 1, 1, WHITE, 152, .6)
    s.rect(.07, .07, .93, .93, GLASS, 80, .12, .95)
    s.paste(.10, .10, .90, .90, interior(1, warm=False))
    s.rect(.10, .10, .36, .90, (176, 160, 132), 84, .5, .55)
    s.rect(.47, .07, .53, .93, WHITE, 140, .6, 0)
    s.rect(.07, .30, .93, .34, WHITE, 140, .6, 0)
    for k in range(9):
        x = .11 + k * .0975
        s.rect(x - .008, .05, x + .008, .95, (74, 78, 76), 200, .55, 0)
    for y in (.20, .52, .80):
        s.rect(.05, y - .008, .95, y + .008, (74, 78, 76), 204, .55, 0)
    for k in range(4):
        x = .21 + k * .195
        s.ell(x - .055, .60, x + .055, .72, None, None)
        s.dc.ellipse(s.box(x - .055, .605, x + .055, .715), outline=(74, 78, 76), width=7)
        s.dh.ellipse(s.box(x - .055, .605, x + .055, .715), outline=204, width=7)
    # Shutters folded back, a lit room behind.
    s.cell(FACADE['open'])
    s.rect(0, 0, 1, 1, (206, 202, 192), 120, .85)
    s.rect(.24, .07, .76, .93, GLASS, 60, .5, 1)
    s.paste(.26, .09, .74, .91, interior(2))
    s.rect(.49, .07, .51, .93, (214, 210, 200), 110, .6, 0)
    s.rect(.24, .34, .76, .36, (214, 210, 200), 110, .6, 0)
    for x in (.02, .77):
        s.rect(x, .05, x + .21, .95, (218, 214, 206), 170, .6, 0)
        for k in range(22):
            y = .09 + k * .0385
            s.rect(x + .03, y, x + .18, y + .012, (120, 115, 106), 140)
    # Aluminium sliding window.
    s.cell(FACADE['sliding'])
    s.rect(0, 0, 1, 1, (198, 200, 200), 150, .42)
    for i in range(2):
        for j in range(2):
            x, y = .06 + .45 * i, (.06, .34)[j]
            s.rect(x, y, x + .43, (.31, .94)[j], (70, 84, 92), 86, .08, .9)
    s.paste(.07, .35, .48, .93, interior(3, warm=False))
    s.rect(.52, .35, .93, .93, (150, 146, 134), 88, .5, .7)
    # Panelled double door.
    s.cell(FACADE['door'])
    s.rect(0, 0, 1, 1, (150, 144, 134), 120, .8)
    s.rect(.06, .04, .94, 1, (226, 222, 214), 150, .55)
    for i in range(2):
        x = .09 + .42 * i
        s.rect(x, .07, x + .40, 1, (212, 208, 199), 140, .55)
        for y0, y1 in ((.11, .33), (.38, .62), (.67, .94)):
            s.rect(x + .06, y0, x + .34, y1, (150, 146, 138), 104, .55)
            s.rect(x + .085, y0 + .02, x + .315, y1 - .02, (206, 202, 193), 146, .55)
    s.ell(.455, .56, .485, .60, (168, 130, 60), 200, .3)
    s.ell(.515, .56, .545, .60, (168, 130, 60), 200, .3)
    # Rolling shutter.
    s.cell(FACADE['roller'])
    s.rect(0, 0, 1, 1, (176, 178, 176), 120, .5)
    for k in range(26):
        y = .05 + k * .0365
        s.rect(.04, y, .96, y + .027, (206, 208, 206), 150, .45)
        s.rect(.04, y + .027, .96, y + .0365, (104, 106, 106), 96, .5)
    s.rect(0, 0, 1, .05, (150, 152, 152), 180, .5)
    s.rect(0, 0, .04, 1, (140, 142, 142), 180, .5)
    s.rect(.96, 0, 1, 1, (140, 142, 142), 180, .5)
    # Open shop front.
    s.cell(FACADE['shop'])
    s.rect(0, 0, 1, 1, (60, 50, 42), 60, .8, .8)
    s.paste(.03, .06, .97, 1, shop_goods(4))
    s.rect(0, 0, 1, .07, (188, 190, 188), 190, .5, 0)
    s.rect(0, 0, .03, 1, (150, 150, 146), 170, .6, 0)
    s.rect(.97, 0, 1, 1, (150, 150, 146), 170, .6, 0)
    s.rect(.08, .74, .60, 1, (150, 128, 96), 150, .6, 0)
    s.rect(.08, .72, .60, .755, (200, 188, 164), 170, .5, 0)
    # Glass doors.
    s.cell(FACADE['glassdoor'])
    s.rect(0, 0, 1, 1, (184, 186, 186), 150, .4)
    for i in range(2):
        x = .05 + .455 * i
        s.rect(x, .05, x + .435, 1, (60, 74, 82), 90, .07, .95)
        s.paste(x + .02, .07, x + .415, .97, interior(5 + i))
        s.rect(x, .52, x + .435, .555, (184, 186, 186), 140, .4, 0)
    # Pierced ventilation blocks.
    s.cell(FACADE['vents'])
    s.rect(0, 0, 1, 1, (214, 208, 196), 150, .85)
    for i in range(5):
        for j in range(5):
            x, y = .02 + i * .196, .02 + j * .196
            s.rect(x, y, x + .176, y + .176, (188, 182, 170), 130, .85)
            for a, b in ((.088, .045), (.088, .131), (.045, .088), (.131, .088)):
                s.ell(x + a - .040, y + b - .040, x + a + .040, y + b + .040, (34, 32, 28), 30, .9, .5)
            s.ell(x + .070, y + .070, x + .106, y + .106, (206, 200, 188), 150, .85, 0)
    # Rose window.
    s.cell(FACADE['rose'])
    s.rect(0, 0, 1, 1, (214, 208, 194), 128, .85)
    s.ell(.04, .04, .96, .96, (184, 176, 160), 180, .8)
    s.ell(.12, .12, .88, .88, (44, 58, 76), 60, .2, 1)
    cols = [(146, 52, 40), (186, 138, 48), (52, 92, 120), (72, 112, 74)]
    for k in range(12):
        an = k * np.pi / 6
        cx, cy = .5 + .25 * np.cos(an), .5 + .25 * np.sin(an)
        s.ell(cx - .058, cy - .058, cx + .058, cy + .058, cols[k % 4], 64, .2, 1)
        s.line([(.5, .5), (.5 + .39 * np.cos(an + .26), .5 + .39 * np.sin(an + .26))], .018, (196, 188, 172), 170)
    s.ell(.42, .42, .58, .58, (196, 188, 172), 170, .8, 0)
    s.ell(.445, .445, .555, .555, (186, 138, 48), 70, .2, 1)
    # Arched church door or tall window.
    s.cell(FACADE['arch'])
    s.rect(0, 0, 1, 1, (214, 208, 194), 128, .85)
    s.ell(.18, .04, .82, .68, (184, 176, 160), 176, .8)
    s.rect(.18, .36, .82, 1, (184, 176, 160), 176, .8)
    s.ell(.25, .11, .75, .61, (74, 48, 32), 70, .6)
    s.rect(.25, .36, .75, 1, (74, 48, 32), 70, .6)
    s.rect(.25, .36, .75, .385, (40, 28, 20), 60, .6)
    for x in (.28, .515):
        for y0, y1 in ((.42, .66), (.70, .95)):
            s.rect(x, y0, x + .205, y1, (104, 68, 44), 100, .6)
    s.rect(.495, .38, .505, 1, (26, 18, 14), 40, .7)
    # Temple doors: red lacquer panels with lattice.
    s.cell(FACADE['temple'])
    s.rect(0, 0, 1, 1, (70, 26, 20), 90, .6)
    for i in range(4):
        x = .02 + .245 * i
        s.rect(x, .03, x + .225, .98, (126, 42, 30), 150, .5)
        s.rect(x + .03, .08, x + .195, .56, (52, 26, 18), 80, .6, .7)
        for k in range(5):
            s.rect(x + .03, .08 + k * .096, x + .195, .096 + k * .096, (150, 60, 40), 140, .5, 0)
        for k in range(4):
            s.rect(x + .03 + k * .050, .08, x + .042 + k * .050, .56, (150, 60, 40), 140, .5, 0)
        s.rect(x + .03, .62, x + .195, .92, (160, 112, 52), 120, .5)
        s.rect(x + .05, .65, x + .175, .89, (112, 38, 28), 150, .5)
    # Far city blocks: eight by eight windows over two cells.
    s.cell(FACADE['flats'])
    s.rect(0, 0, 1, 1, (206, 204, 198), 140, .8)
    r = np.random.default_rng(9)
    for i in range(16):
        for j in range(8):
            x, y = i / 16, j / 8
            s.rect(x + .012, y + .028, x + .050, y + .098, (86, 100, 110), 90, .15, 1 if r.random() < .45 else .1)
    # Gun slit with rust runs.
    s.cell(FACADE['slit'])
    s.rect(0, 0, 1, 1, (136, 131, 121), 140, .9)
    s.rect(.06, .32, .94, .62, (96, 91, 83), 100, .9)
    s.rect(.12, .37, .88, .57, (16, 15, 13), 20, .95)
    for k in range(12):
        x = .14 + r.random() * .72
        s.rect(x, .60, x + .012 + r.random() * .03, .66 + r.random() * .3, (92, 66, 46))
    # Dark interior, fading to black downwards.
    s.cell(FACADE['dark'])
    for k in range(64):
        v = int(30 * (1 - k / 64) ** 1.5 + 7)
        s.rect(0, k / 64, 1, (k + 1) / 64, (v, int(v * .95), int(v * .86)), 60, .95)
    return s.finish(wear=.34, seed=300)


def train():
    s = Sheet((232, 230, 224), 128, 0.38)
    # Passenger windows: dark tinted glass, rounded rubber frame, people and seats in lamplight.
    for k in range(4):
        s.cell(TRAIN[f'win{k + 1}'])
        s.rect(0, 0, 1, 1, (232, 230, 224), 128, .36)
        s.rect(.10, .13, .90, .87, (38, 38, 40), 112, .5, rad=.10)
        s.rect(.125, .155, .875, .845, GLASS, 92, .08, .95, rad=.085)
        im = interior(20 + k, 320, 256, seats=True)
        mask = Image.new('L', im.size, 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, 319, 255], 34, fill=255)
        b = s.box(.14, .17, .86, .83)
        size = (int(b[2] - b[0]) + 1, int(b[3] - b[1]) + 1)
        s.c.paste(im.resize(size, Image.LANCZOS), (int(b[0]), int(b[1])), mask.resize(size, Image.LANCZOS))
        s.rect(.125, .33, .875, .35, (54, 54, 56), 104, .4, 0)
        if k in (1, 3):
            s.rect(.14, .17, .34, .82, (178, 150, 104), 94, .7, .7, rad=.03)
        s.rect(0, .985, 1, 1, (176, 174, 168), 108)
    # Carriage door.
    s.cell(TRAIN['door'])
    s.rect(0, 0, 1, 1, (232, 230, 224), 128, .36)
    s.rect(.20, .03, .80, .99, (70, 70, 72), 96, .5, rad=.04)
    s.rect(.225, .045, .775, .98, (222, 220, 214), 122, .36, rad=.035)
    s.rect(.33, .12, .67, .46, (36, 36, 38), 108, .5, rad=.06)
    s.rect(.35, .14, .65, .44, GLASS, 96, .08, .9, rad=.045)
    s.paste(.37, .16, .63, .42, interior(31))
    for x in (.13, .845):
        s.rect(x, .22, x + .025, .92, (198, 200, 202), 190, .25)
    s.rect(.24, .54, .30, .57, (120, 122, 124), 190, .25)
    # Engine-room louvres.
    s.cell(TRAIN['grille'])
    s.rect(0, 0, 1, 1, (214, 212, 206), 128, .4)
    for i in range(2):
        for j in range(2):
            x, y = .04 + .48 * i, .05 + .48 * j
            s.rect(x, y, x + .44, y + .43, (52, 52, 54), 100, .6, rad=.02)
            for k in range(12):
                yy = y + .02 + k * .0335
                s.rect(x + .02, yy, x + .42, yy + .017, (150, 149, 146), 164, .45)
    # Radiator fan on the roof.
    s.cell(TRAIN['fan'])
    s.rect(0, 0, 1, 1, (170, 168, 163), 128, .6)
    s.ell(.06, .06, .94, .94, (120, 118, 114), 190, .6)
    s.ell(.11, .11, .89, .89, (22, 22, 23), 40, .8)
    for k in range(7):
        an = k * 2 * np.pi / 7
        s.line([(.5, .5), (.5 + .36 * np.cos(an), .5 + .36 * np.sin(an))], .085, (62, 62, 64), 80)
    for k in range(6):
        q = .08 + k * .06
        s.dc.ellipse(s.box(.5 - q, .5 - q, .5 + q, .5 + q), outline=(118, 116, 112), width=6)
        s.dh.ellipse(s.box(.5 - q, .5 - q, .5 + q, .5 + q), outline=180, width=6)
    s.ell(.43, .43, .57, .57, (120, 118, 114), 200, .6)
    # Driver's side window.
    s.cell(TRAIN['cab'])
    s.rect(0, 0, 1, 1, (232, 230, 224), 128, .36)
    s.rect(.08, .12, .92, .90, (34, 34, 36), 108, .5, rad=.09)
    s.rect(.11, .15, .89, .87, (40, 52, 60), 92, .06, .55, rad=.07)
    s.rect(.49, .15, .51, .87, (40, 40, 42), 110, .5, 0)
    # Bogie seen from the side: two wheels, frame, springs. Two cells wide.
    s.cell(TRAIN['bogie'])
    s.rect(0, 0, 1, 1, (20, 19, 18), 30, .95)
    for cx in (.23, .77):
        s.ell(cx - .155, .30, cx + .155, .92, (70, 60, 52), 110, .6)
        s.ell(cx - .135, .34, cx + .135, .88, (48, 44, 41), 90, .7)
        s.ell(cx - .05, .51, cx + .05, .71, (92, 84, 76), 160, .55)
    s.rect(.05, .30, .95, .44, (84, 78, 71), 170, .75, rad=.05)
    s.rect(.40, .36, .60, .70, (76, 71, 65), 160, .75, rad=.04)
    for cx in (.23, .77):
        s.rect(cx - .075, .40, cx + .075, .66, (90, 84, 77), 180, .75, rad=.03)
        for sgn in (-1, 1):
            for k in range(6):
                q = cx + sgn * .115
                s.rect(q - .022, .13 + k * .032, q + .022, .148 + k * .032, (108, 102, 94), 190, .7)
    for k in range(7):
        s.rect(.445, .12 + k * .034, .555, .141 + k * .034, (108, 102, 94), 190, .7)
    # Underframe boxes, two cells wide.
    s.cell(TRAIN['under'])
    s.rect(0, 0, 1, 1, (24, 23, 22), 30, .95)
    s.rect(0, 0, 1, .10, (74, 71, 67), 170, .8)
    r = np.random.default_rng(12)
    x = .02
    while x < .95:
        w = r.uniform(.07, .2)
        h = r.uniform(.38, .78)
        c = int(r.uniform(66, 96))
        s.rect(x, .10, min(.985, x + w), .10 + h, (c, int(c * .97), int(c * .92)), 140, .8, rad=.015)
        s.rect(x + .012, .14, min(.985, x + w) - .012, .08 + h, (int(c * .85), int(c * .82), int(c * .78)), 124, .8, rad=.01)
        x += w + r.uniform(.02, .07)
    # Lamps.
    s.cell(TRAIN['lamp'])
    s.rect(0, 0, 1, 1, (232, 230, 224), 128, .36)
    s.ell(.08, .08, .92, .92, (150, 152, 154), 190, .25)
    s.ell(.16, .16, .84, .84, (255, 246, 222), 90, .1, 1)
    s.cell(TRAIN['tail'])
    s.rect(0, 0, 1, 1, (232, 230, 224), 128, .36)
    s.ell(.10, .10, .90, .90, (60, 58, 56), 190, .4)
    s.ell(.18, .18, .82, .82, (190, 26, 16), 90, .15, 1)
    # Folded gangway bellows.
    s.cell(TRAIN['gangway'])
    s.rect(0, 0, 1, 1, (40, 40, 42), 100, .8)
    for k in range(12):
        s.rect(k / 12, 0, k / 12 + .045, 1, (72, 71, 70), 170, .8)
    s.cell(TRAIN['plain'])
    s.rect(0, 0, 1, 1, (236, 234, 228), 128, .34)
    return s.finish(wear=.26, seed=320)
