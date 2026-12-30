"""
BO TOT: the design itself. Every number that defines the form of the car lives here.
A front-engined grand tourer named after the gaur: a high hump of a shoulder over the front wheels that overlaps the
flank, a long blunt bonnet with a raised centre, a small cabin far back, heavy haunches with the wing between them.
Its sign is the horn: a light that runs level from the middle and sweeps up at its outer end, in the face and at the tail.

Metres, Blender axes: +X is the car's right, +Y the nose, +Z up. Origin on the ground under the middle of the wheelbase.
Every row of the body net runs nose to tail; rows run from the sill up over the shoulder to the centreline.
"""
import numpy as np
from surf import Skin, smooth, spline1d

WHEELS = {  # centre x, centre y, radius, tyre width
    'F': (0.832, 1.41, 0.360, 0.285),
    'R': (0.818, -1.41, 0.375, 0.355),
}
ARCH = {'F': 0.402, 'R': 0.418}     # radius of the opening


def fair(t, k=0.7, ends=1):
    """Takes the noise out of typed control rows: least squares against the third difference, the ends stay."""
    t = np.asarray(t, float)
    n = len(t)
    d = np.diff(np.eye(n), 3, axis=0)
    a = np.eye(n) + k * d.T @ d
    for i in [*range(ends), *range(n - ends, n)]:
        a[i] = np.eye(n)[i]
    return np.linalg.solve(a, t)


# ------------------------------------------------------------------------------------------------ body shell
# Stations 3 to 13 stand on these lines; the outer rows bend round the corners earlier than the middle ones.
Y_SIDE = [1.720, 1.410, 1.100, 0.760, 0.390, 0.020, -0.360, -0.730, -1.080, -1.410, -1.720]
Y_MID = [1.880, 1.440, 1.100, 0.760, 0.390, 0.020, -0.360, -0.730, -1.080, -1.420, -1.800]

# name: (blend of y, three points at the nose, x of the middle, z of the middle, three points at the tail)
SHELL = {
    'K': (0.00, [(.885, 1.985, .225), (.912, 1.945, .222), (.944, 1.845, .218)],
          [.966, .972, .948, .915, .900, .896, .902, .922, .955, .985, .994],
          [.214, .212, .213, .216, .219, .223, .229, .238, .252, .272, .304],
          [(.985, -1.930, .345), (.975, -2.010, .382), (.955, -2.070, .405)]),
    'D1': (0.00, [(.890, 1.990, .350), (.918, 1.945, .350), (.952, 1.845, .350)],
           [.975, .985, .910, .862, .845, .842, .850, .876, .926, .976, .992],
           [.352, .365, .375, .382, .386, .390, .396, .405, .418, .432, .452],
           [(.985, -1.940, .480), (.972, -2.030, .505), (.950, -2.095, .522)]),
    'D2': (0.00, [(.897, 1.980, .555), (.926, 1.935, .558), (.960, 1.835, .565)],
           [.984, .996, .936, .880, .862, .860, .874, .910, .966, 1.012, 1.018],
           [.590, .612, .622, .624, .624, .628, .640, .658, .680, .698, .708],
           [(1.000, -1.945, .706), (.985, -2.040, .714), (.958, -2.105, .718)]),
    'C': (0.05, [(.902, 1.955, .735), (.932, 1.905, .762), (.962, 1.815, .795)],
          [.984, .994, .974, .944, .924, .918, .930, .956, .992, 1.018, 1.016],
          [.818, .828, .820, .802, .792, .794, .808, .830, .854, .872, .880],
          [(1.002, -1.930, .890), (.978, -2.030, .902), (.950, -2.095, .908)]),
    'S1': (0.20, [(.850, 2.050, .738), (.892, 1.998, .786), (.932, 1.880, .848)],
           [.956, .966, .950, .924, .906, .902, .914, .938, .968, .988, .988],
           [.884, .898, .890, .866, .850, .848, .864, .892, .922, .942, .950],
           [(.976, -1.965, .956), (.950, -2.090, .956), (.922, -2.155, .950)]),
    'S2': (0.38, [(.780, 2.125, .736), (.822, 2.085, .796), (.872, 1.950, .888)],
           [.898, .908, .896, .874, .858, .856, .868, .892, .918, .932, .932],
           [.934, .956, .947, .912, .885, .881, .904, .940, .976, .997, 1.003],
           [(.926, -2.000, 1.004), (.900, -2.145, .996), (.872, -2.222, .978)]),
    'T': (0.55, [(.672, 2.198, .727), (.712, 2.172, .795), (.765, 2.030, .900)],
          [.798, .808, .800, .784, .772, .772, .784, .806, .832, .846, .842],
          [.958, .982, .973, .934, .901, .897, .920, .960, 1.000, 1.021, 1.023],
          [(.836, -2.035, 1.022), (.814, -2.200, 1.008), (.792, -2.286, .986)]),
    'I1': (0.72, [(.500, 2.258, .707), (.520, 2.244, .780), (.575, 2.100, .878)],
           [.612, .632, .644, .650, .654, .656, .660, .668, .676, .680, .672],
           [.910, .922, .922, .912, .902, .900, .908, .924, .940, .946, .940],
           [(.718, -2.060, .932), (.708, -2.240, .914), (.696, -2.328, .902)]),
    'I2': (0.86, [(.345, 2.290, .692), (.355, 2.281, .768), (.400, 2.145, .864)],
           [.436, .460, .478, .494, .508, .516, .520, .522, .520, .514, .504],
           [.886, .896, .904, .908, .910, .908, .906, .906, .906, .902, .896],
           [(.520, -2.078, .884), (.508, -2.264, .872), (.498, -2.348, .874)]),
    'H1': (0.97, [(.205, 2.306, .682), (.208, 2.302, .760), (.236, 2.175, .862)],
           [.264, .284, .300, .314, .324, .330, .334, .334, .332, .326, .316],
           [.890, .906, .922, .936, .944, .946, .940, .926, .912, .900, .890],
           [(.312, -2.085, .874), (.300, -2.275, .862), (.292, -2.360, .866)]),
    'H0': (1.00, [(.070, 2.314, .678), (.071, 2.312, .758), (.082, 2.190, .864)],
           [.092, .100, .106, .110, .112, .114, .114, .114, .112, .110, .106],
           [.896, .916, .936, .952, .960, .960, .950, .932, .914, .900, .888],
           [(.100, -2.086, .872), (.096, -2.280, .860), (.093, -2.365, .864)]),
    'CL': (1.00, [(0, 2.314, .678), (0, 2.312, .758), (0, 2.190, .864)], [0.0] * 11,
           [.896, .916, .936, .952, .960, .960, .950, .932, .914, .900, .888],
           [(0, -2.086, .872), (0, -2.280, .860), (0, -2.365, .864)]),
}
# The shoulder over the front wheel stands proud of the door and ends in an edge under which the wheel housing breathes.
SHOULDER = {        # x of stations 3 to 13
    'K': [.966, .976, .972, .960, .940, .905, .902, .922, .955, .985, .994],
    'D1': [.975, .990, .982, .966, .940, .880, .850, .876, .926, .976, .992],
    'D2': [.984, .998, .990, .974, .950, .905, .880, .914, .966, 1.010, 1.016],
}
# Half width of the fillet along the crease: soft over the wheels, sharp on the door.
CREASE = [.012, .020, .040, .060, .066, .040, .016, .008, .007, .008, .012, .030, .056, .056, .034, .018, .010]
# The same along the ridge that runs from the brow over the hump of the shoulder and, behind the cabin, over the haunch.
RIDGE = [.020, .024, .026, .024, .022, .022, .024, .030, .034, .034, .030, .024, .022, .022, .020, .016, .012]


def shell_net(shoulder=False):
    ys, ym = np.array(Y_SIDE), np.array(Y_MID)
    rows = []
    for name, (w, nose, x, z, tail) in SHELL.items():
        if shoulder and name in SHOULDER:
            x = SHOULDER[name]
        mid = np.stack([x, ys + (ym - ys) * w, z], 1)
        row = np.vstack([nose, mid, tail])
        # Only the length of the body is faired; the turns at both ends are meant.
        rows.append(np.stack([fair(row[:, 0], .5, 3), row[:, 1], fair(row[:, 2], .5, 3)], 1))
    return np.stack(rows, 1)


LIP = (.0110, .0165)        # distance from the opening between which the rolled lip steps down


def flare(p):
    """The skin swells over the wheels like muscle and ends in a narrow rolled lip."""
    q = p.copy()
    side = smooth(0.82, 0.92, p[:, 0])
    for w in 'FR':
        _, y, r, _ = WHEELS[w]
        d = np.maximum(np.hypot(p[:, 1] - y, p[:, 2] - r) - ARCH[w], 0)
        q[:, 0] += side * (.007 * np.exp(-(d / .11) ** 2) + .0026 * (1 - smooth(*LIP, d)))
    return q


def ridge_x(y):
    """Plan position of the edge of the raised centre of the bonnet."""
    return spline1d([.30, .80, 1.30, 1.80, 2.10, 2.30], [.440, .408, .366, .312, .272, .240], y)


def forms(p):
    """Everything that is laid over the plain skin."""
    q = flare(p)
    m = (p[:, 1] > .2) & (p[:, 2] > .4)
    if m.any():
        x, y = p[m, 0], p[m, 1]
        # The step begins behind the brow and grows towards the screen.
        q[m, 2] += .025 * (1 - smooth(1.50, 2.12, y)) * (1 - smooth(-.020, .012, x - ridge_x(y)))
    return q


def shell(shoulder=False):
    return Skin(shell_net(shoulder), {3: CREASE, 6: RIDGE}, forms)


# ------------------------------------------------------------------------------------------------ bumpers
# Both continue the lower strip of the shell round the corner to the centreline, tangent to it: `turn` is how far the
# first control point goes beyond the shell. Rows K, D1, D2, C; stations from the corner towards the centre.
JAW = {
    'turn': [1.4, 1.3, 1.3, 1.2],
    'K': [(.765, 2.135, .222), (.620, 2.220, .212), (.440, 2.272, .204), (.260, 2.300, .198), (.100, 2.310, .196), (0, 2.311, .196)],
    'D1': [(.775, 2.148, .345), (.628, 2.235, .340), (.444, 2.289, .336), (.260, 2.316, .334), (.100, 2.326, .333), (0, 2.327, .333)],
    'D2': [(.775, 2.140, .512), (.628, 2.224, .488), (.444, 2.274, .478), (.260, 2.300, .474), (.100, 2.309, .473), (0, 2.310, .473)],
    'C': [(.768, 2.112, .658), (.624, 2.184, .632), (.440, 2.236, .618), (.260, 2.262, .612), (.100, 2.272, .610), (0, 2.273, .610)],
}
RUMP = {
    'turn': [1.2, 1.2, 1.2, 1.2],
    'K': [(.860, -2.250, .455), (.700, -2.312, .468), (.490, -2.345, .474), (.280, -2.360, .476), (.100, -2.366, .477), (0, -2.367, .477)],
    'D1': [(.850, -2.278, .556), (.695, -2.340, .562), (.490, -2.372, .564), (.280, -2.386, .565), (.100, -2.392, .565), (0, -2.393, .565)],
    'D2': [(.850, -2.285, .712), (.695, -2.342, .680), (.490, -2.370, .664), (.280, -2.384, .660), (.100, -2.389, .659), (0, -2.390, .659)],
    'C': [(.836, -2.262, .872), (.700, -2.316, .800), (.500, -2.338, .756), (.280, -2.349, .742), (.100, -2.354, .739), (0, -2.355, .739)],
}


def jaw():
    """Front bumper as a skin: u from the centreline to the corner, v from the chin to the lower edge of the lamps."""
    net = shell_net(True)
    rows = []
    for r, name in enumerate(('K', 'D1', 'D2', 'C')):
        p0, p1 = net[0, r], net[1, r]
        rows.append(np.vstack([JAW[name][::-1], [p0 + JAW['turn'][r] * (p0 - p1)], [p0]]))
    return Skin(np.stack(rows, 1))


def rump():
    """Rear bumper as a skin: u from the corner to the centreline."""
    net = shell_net(False)
    rows = []
    for r, name in enumerate(('K', 'D1', 'D2', 'C')):
        p0, p1 = net[-1, r], net[-2, r]
        rows.append(np.vstack([[p0], [p0 + RUMP['turn'][r] * (p0 - p1)], RUMP[name]]))
    return Skin(np.stack(rows, 1))


# ------------------------------------------------------------------------------------------------ cabin
# One skin over glass and pillars. Three lines nose to tail: the belt below the shoulder, the edge of the roof, the centre.
BELT = np.array([
    [.776, .440, .820], [.792, .250, .838], [.798, .060, .846], [.798, -.140, .852], [.792, -.340, .860], [.784, -.580, .876],
    [.774, -.820, .896], [.758, -1.050, .910], [.738, -1.260, .912], [.712, -1.450, .898], [.686, -1.620, .870], [.662, -1.780, .832]])
EDGE = np.array([
    [.738, .425, .820], [.712, .235, .950], [.681, .045, 1.078], [.654, -.130, 1.181], [.632, -.330, 1.241], [.614, -.580, 1.266],
    [.599, -.830, 1.262], [.580, -1.070, 1.218], [.559, -1.290, 1.124], [.540, -1.480, 1.004], [.525, -1.645, .884], [.514, -1.790, .780]])
ROOF = np.array([  # y, z on the centreline
    [.660, .845], [.475, .942], [.255, 1.082], [.050, 1.214], [-.150, 1.288], [-.400, 1.3205],
    [-.740, 1.3180], [-1.030, 1.284], [-1.270, 1.195], [-1.480, 1.070], [-1.650, .945], [-1.800, .835]])
PILLAR = [.012, .012, .013, .014, .015, .016, .016, .017, .018, .018, .016, .014]      # half width of the fillet along the edge


def cab():
    t = np.array([0, .33, .68])[None, :, None]
    a, b = BELT[:, None], EDGE[:, None]
    bulge = np.array([0, .028, .026])[None, :, None] * np.array([.8, 0, .6])
    side = a + (b - a) * t + bulge
    s = np.array([1, .86, .62, .30, .10, 0])[None, :]
    xh, yh, zh = EDGE.T[:, :, None]
    yc, zc = ROOF.T[:, :, None]
    top = np.stack([xh * s, yc - (yc - yh) * s ** 2, zc - (zc - zh) * s ** 2.4], 2)
    return Skin(np.concatenate([side, top], 1), {3: PILLAR})


# ------------------------------------------------------------------------------------------------ cut lines

# Side view (y, z). The shoulder's edge leaves the crease where the door line crosses it and slants down to the sill.
DOOR_TOP = [[.250, .990], [.300, .930], [.370, .868], [.440, .802]]                     # from the foot of the pillar to the crease
OUTLET = [[.440, .802], [.462, .735], [.515, .625], [.592, .490], [.672, .365], [.735, .272], [.775, .180]]
# The slot behind the shoulder: a dark crescent, pointed at the crease and widest above the sill.
VENT = [[.475, .800], [.468, .735], [.476, .660], [.503, .575], [.552, .455], [.615, .335], [.680, .225], [.722, .150]]
HANDLE = ([[-.520, .772], [-.700, .785], [-.712, .760], [-.530, .749]], .008)
DOOR = [[.440, .802], [.425, .660], [.412, .500], [.405, .340], [.398, .285], [.340, .256],
        [-.590, .268], [-.668, .286], [-.720, .360], [-.780, .520], [-.830, .680], [-.868, .830], [-.888, .940], [-.900, 1.040]]
DOOR_R = [0, .1, .1, .05, .05, .06, .06, .06, .08, .1, .1, .1, .08, 0]
SEAM_Y = .900               # how far the flank runs on forward below the shoulder

# Top view (x, y)
HOOD = [[.690, .235], [.672, .400], [.652, .700], [.632, 1.050], [.606, 1.400], [.566, 1.740], [.505, 2.020], [.452, 2.180], [.432, 2.300]]
LID = [[.530, -1.600], [.592, -1.740], [.632, -1.920], [.648, -2.150], [.640, -2.345]]
SCOOP = ([[.338, 1.862], [.402, 1.925], [.500, 1.800], [.530, 1.480], [.400, 1.385]], [.02, .04, .05, .06, .03])     # beside the raised centre, clear of its step

# Front view (x, z) on the front bumper
MUZZLE = ([[0, .700], [.452, .700], [.448, .540], [.414, .362], [.368, .310], [0, .303]], [0, 0, .06, .09, .055, 0])
CHEEK = ([[.612, .452], [.720, .468], [.842, .560], [.850, .510], [.806, .328], [.750, .276], [.522, .258], [.516, .292]], [.05, .08, .012, .03, .06, .04, .012, .02])
GILL = ([[.770, .528], [.796, .518], [.876, .640], [.892, .742], [.872, .742], [.838, .640]], [.010, .010, .08, .008, .008, .08])
PLATE_BAY = ([[0, .692], [.405, .692], [.362, .486]], [0, .035, 0])      # open at the bottom, the face's muzzle upside down

# Cabin
PILLAR_W = (.036, .034)     # width of paint beside the edge of the roof: towards the screen, towards the side window
HEADER = [[0, -.235], [.20, -.250], [.40, -.305], [.62, -.420]]
BACKLIGHT = [[0, -1.085], [.20, -1.090], [.38, -1.106], [.56, -1.140]]
WINDOW_END = [[-.850, 1.300], [-.890, 1.150], [-.955, 1.020], [-1.050, .870]]
POST = (-.345, -.050)       # the pillar is black up to a slanting line: y at the screen, y at the side window
SPLIT = [[-.640, .840], [-.655, 1.000], [-.690, 1.300]]
