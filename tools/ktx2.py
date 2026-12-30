"""Makes the compressed copies of the textures that Low, Medium and phones load: public/ktx2/{512,1024}/….ktx2

  npm run textures                 brings everything up to date; encodes only what has changed since the last run
  npm run textures -- --check      changes nothing; lists what is out of date and ends with 1 if there is anything
  npm run textures -- --list       every copy with its size and its error (PSNR per channel, higher is better, 30 is fine)
  … --only asphalt                 only copies whose name contains this
  … --force                        encodes again although nothing has changed

A WebP takes four bytes per pixel on the graphics card, a compressed texture one or a half. The pictures are KTX2 files with
all their mip levels, in one of the two formats of Basis Universal, which the browser turns into whatever its graphics card
understands (src/core/ktx2/):
  ETC1S  colour. A quarter of the download; all channels of a block of 4 x 4 pixels share one shape.
  UASTC  normals, masks and everything else whose channels have nothing to do with each other.
There are two sizes, 512 and 1024 pixels on the shorter side (of the relief of buildings half of that). A copy that exists
only in 512 is meant to: 1024 would not be seen. Several WebP can end up in one copy, packed the way the shaders want them
(see GROUND and `compose` below).

High loads WebP. It lays the ground and the tree tops far away out in 1024 pixels, so the 2048 of what only they wear would be
downloaded for nothing: those have a WebP of half the size among the copies, public/ktx2/1024/….webp. So has the relief of leaves
and bark, whose finest level nobody gets close enough to see.

`tools/ktx2.json` remembers from which WebP each copy was made. The game leaves a copy alone when its WebP has changed since
(vite.config.ts), so a forgotten run costs memory and never shows an old picture.

Needs Blender (its libktx does the encoding) and uv. New textures are found by their name; what the rules below do not cover is
reported. Nothing else has to be done by hand.
"""
import argparse
import ctypes as C
import hashlib
import json
import os
import sys
import time
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
# Where the copies go. Another folder is for trying settings: the index is written into it, too.
TREE = Path(os.environ.get('KTX2_TREE', PUBLIC / 'ktx2'))
INDEX = TREE / 'index.json' if 'KTX2_TREE' in os.environ else ROOT / 'tools' / 'ktx2.json'
LIBRARY = os.environ.get('LIBKTX', '/Applications/Blender.app/Contents/Resources/lib/libktx.dylib')
THREADS = 3

# ------------------------------------------------------------------ what is made

SIZES = (512, 1024)

# How each kind of picture is treated. `finest`: no copy above this size.
KINDS = {
    'colour': dict(srgb=True, uastc=False),
    # Leaves are cut out where alpha is below a half; the shader itself makes up for the leaves that small mip levels lose.
    'leaves': dict(srgb=True, uastc=False),
    # Lettering: hard edges between colours that do not share a shape.
    'prints': dict(srgb=True, uastc=True),
    # The road, bare concrete, rock faces seen from afar. ETC1S has 32 steps per colour, which shows as green and violet patches
    # on anything smooth and grey.
    'grey': dict(srgb=True, uastc=True),
    'normal': dict(srgb=False, uastc=True),
    # Rocks unwrapped into a hundred small pieces: every fourth pixel of that is noise, so these are averaged (see `pick`).
    'atlas colour': dict(srgb=True, uastc=False, mean=True),
    'atlas normal': dict(srgb=False, uastc=True, mean=True),
    'mask': dict(srgb=False, uastc=True, finest=512),
    'data': dict(srgb=False, uastc=True),
    # WebP of half the size: exactly the mip level that the graphics card would have taken from the large one.
    'half colour': dict(srgb=True, webp=88),
    'half data': dict(srgb=False, webp=88),
}

# Surfaces that lie in the ground arrays of a place (src/world/shaders/terrainTextures.ts): `<name>_ground` is colour and height,
# `<name>_relief` normal x and y, roughness and occlusion. tests/core/ktx2.test.ts compares this list with the plans.
GROUND = ('cloudfloor', 'coralsand', 'drygrass', 'drygrit', 'forestfloor', 'granite', 'grass', 'honeygranite', 'limestone', 'pinefloor',
          'redearth', 'sand', 'schist', 'scree', 'soil')
# Those of them that nothing but the ground wears: their three pictures are not needed on their own.
ONLY_GROUND = ('cloudfloor', 'coralsand', 'drygrass', 'drygrit', 'forestfloor', 'grass', 'scree')
# Crops that begin a few metres beside the road: nobody sees them any closer.
BEYOND = ('ricefield', 'stubble')
GREY_GROUND = ('granite', 'honeygranite', 'limestone', 'schist')
# Pictures no track loads at the moment.
UNUSED = ('surfaces/canopy_karst_', 'surfaces/canopy_scrub_', 'surfaces/ricefield_orm', 'surfaces/stubble_orm')
# The road fills a third of the picture, a metre from the camera: its roughness keeps the full size.
FINE_MASKS = ('surfaces/asphalt_orm',)


def kind_of(name):
    """Kind of a single picture by its name, or None when the rules do not cover it."""
    file = name.rsplit('/', 1)[-1]
    if file == 'prints':
        return 'prints'
    if '/flora/' in name:
        return 'leaves' if file.endswith('_albedo') else 'data' if file.endswith('_surface') else None
    if file == 'turf_albedo':
        return 'leaves'
    if file in ('asphalt_albedo', 'concrete_albedo'):
        return 'grey'
    if file.endswith(('_heroes_paint', '_heroes_relief')):
        return 'atlas colour' if file.endswith('_paint') else 'atlas normal'
    if file.endswith(('_albedo', '_paint')):
        return 'colour'
    if file.endswith(('_normal', '_relief', '_detail')):
        return 'normal'
    if name.startswith('models/rocks/') and file.endswith('_mask'):
        return 'data'
    if file.endswith('_orm'):
        return 'data' if name.endswith(FINE_MASKS) else 'mask'
    return None


def wanted():
    """Every copy that should exist: {path below public/: (kind, recipe, size, [WebP, …])}, and the pictures without a rule, and the unused."""
    out, strange, unused = {}, [], []

    def add(name, kind, recipe, size, *sources):
        width, height = Image.open(PUBLIC / sources[0]).size
        most = min(KINDS[kind].get('finest', 9999), width, height)
        for limit in SIZES if size is None else (size,):
            if limit <= most or limit == SIZES[0]:
                out[f'ktx2/{limit}/{name}.ktx2'] = (kind, recipe, limit, sources)

    pictures = sorted(str(p.relative_to(PUBLIC)) for p in PUBLIC.glob('**/*.webp')
                      if p.relative_to(PUBLIC).parts[0] != 'ktx2' and not any(x.startswith('.') for x in p.parts))
    for path in pictures:
        name = path[:-5]
        folder, _, file = name.rpartition('/')
        if any(u in name for u in UNUSED):
            unused.append(path)
            continue
        # Three tall pictures of stacked squares, see src/world/landmarks/material.ts.
        if file in ('albedo', 'normal', 'mask'):
            if file == 'albedo':
                both = [f'{folder}/{x}.webp' for x in ('albedo', 'normal', 'mask')]
                if all(b in pictures for b in both):
                    add(f'{folder}/layers_colour', 'colour', 'layers colour', 512, both[0], both[2])
                    add(f'{folder}/layers_shape', 'data', 'layers shape', 512, both[1], both[2])
            continue
        surface = file.rsplit('_', 1)[0] if folder == 'textures/surfaces' else ''
        if surface in GROUND and file.endswith('_albedo'):
            base = f'{folder}/{surface}'
            add(f'{base}_ground', 'grey' if surface in GREY_GROUND else 'colour', 'ground', None, path, f'{base}_orm.webp')
            add(f'{base}_relief', 'data', 'relief', None, f'{base}_normal.webp', f'{base}_orm.webp')
        if surface in ONLY_GROUND + BEYOND or surface.startswith('canopy'):
            out[f'ktx2/1024/{path}'] = ('half colour' if file.endswith('_albedo') else 'half data', 'half', 1024, (path,))
        if surface in ONLY_GROUND:
            continue
        if '/flora/' in name and file.endswith('_surface') and Image.open(PUBLIC / path).width == 2048:
            out[f'ktx2/1024/{path}'] = ('half data', 'half', 1024, (path,))
        kind = kind_of(name)
        if kind:
            add(name, kind, 'picture', None, path)
        else:
            strange.append(path)
    return out, strange, unused


# ------------------------------------------------------------------ pictures

def read(path):
    image = Image.open(PUBLIC / path)
    return np.asarray(image.convert('RGBA' if 'A' in image.getbands() else 'RGB'))


def compose(recipe, sources):
    """The picture of a copy at full size: height, width, channels; for layers one more axis in front."""
    a, *rest = [read(s) for s in sources]
    if recipe in ('picture', 'half'):
        # An alpha channel that says nothing would cost a second set of blocks.
        return a[..., :3] if a.shape[2] == 4 and a[..., 3].min() == 255 else a
    b = rest[0]
    if recipe == 'ground':
        return np.dstack([a[..., :3], b[..., 2]])
    if recipe == 'relief':
        return np.dstack([a[..., :2], b[..., 1], b[..., 0]])
    side = a.shape[1]
    packed = np.dstack([a[..., :3], b[..., 0]]) if recipe == 'layers colour' else np.dstack([a[..., :3], b[..., 1]])
    return packed.reshape(-1, side, side, 4)


def to_linear(v):
    return np.where(v <= 0.04045, v / 12.92, ((v + 0.055) / 1.055) ** 2.4).astype(np.float32)


def to_srgb(v):
    return np.where(v <= 0.0031308, v * 12.92, 1.055 * np.maximum(v, 0) ** (1 / 2.4) - 0.055)


def resize(f, width, height):
    """Mean of the pixels that come to lie in one, which is what a graphics card does for its mip levels."""
    if f.shape[1] == width and f.shape[0] == height:
        return f
    if f.shape[1] == 2 * width and f.shape[0] == 2 * height:
        return (f[0::2, 0::2] + f[1::2, 0::2] + f[0::2, 1::2] + f[1::2, 1::2]) / 4
    return np.dstack([np.asarray(Image.fromarray(f[..., k]).resize((width, height), Image.Resampling.BOX)) for k in range(f.shape[2])])


def pick(f, width, height):
    """
    The first reduction, done as the browser does it for a WebP that is too large (Catmull-Rom over the four nearest pixels,
    whatever the scale; checked against Chrome to 0.3 of 255). An honest mean would take the grain off asphalt and rock.
    """
    for axis, n in ((0, height), (1, width)):
        m = f.shape[axis]
        if n == m:
            continue
        at = (np.arange(n) + 0.5) * m / n - 0.5
        first = np.floor(at).astype(int)
        out = 0
        for t in range(-1, 3):
            x = np.abs(at - first - t)
            weight = np.where(x < 1, 1.5 * x ** 3 - 2.5 * x ** 2 + 1, np.where(x < 2, -0.5 * x ** 3 + 2.5 * x ** 2 - 4 * x + 2, 0))
            out = out + np.take(f, np.clip(first + t, 0, m - 1), axis) * weight.astype(np.float32).reshape([-1 if a == axis else 1 for a in range(3)])
        f = out
    return np.clip(f, 0, 1)


def levels(picture, limit, srgb, mean=False):
    """
    All mip levels down to one pixel. Colours are averaged as light. Normals keep the length of their mean: it says how much
    they differ, exactly as when the graphics card makes the levels, and the shaders are tuned to that.
    """
    h, w = picture.shape[:2]
    scale = min(1, limit / min(w, h))
    # Blocks of 4 x 4 must fit the first level.
    w, h = (max(4, round(v * scale / 4) * 4) for v in (w, h))
    f = (resize if mean else pick)(picture.astype(np.float32) / 255, w, h)
    if srgb:
        f[..., :3] = to_linear(f[..., :3])
    out = []
    while True:
        f = resize(f, w, h)
        g = f.copy()
        if srgb:
            g[..., :3] = to_srgb(g[..., :3])
        out.append(np.clip(np.rint(g * 255), 0, 255).astype(np.uint8))
        if w == h == 1:
            return out
        w, h = max(1, w // 2), max(1, h // 2)


# ------------------------------------------------------------------ libktx

class CreateInfo(C.Structure):
    _fields_ = [('glInternalformat', C.c_uint32), ('vkFormat', C.c_uint32), ('pDfd', C.c_void_p), ('baseWidth', C.c_uint32), ('baseHeight', C.c_uint32),
                ('baseDepth', C.c_uint32), ('numDimensions', C.c_uint32), ('numLevels', C.c_uint32), ('numLayers', C.c_uint32), ('numFaces', C.c_uint32),
                ('isArray', C.c_bool), ('generateMipmaps', C.c_bool)]


class BasisParams(C.Structure):
    _fields_ = [('structSize', C.c_uint32), ('uastc', C.c_bool), ('verbose', C.c_bool), ('noSSE', C.c_bool), ('threadCount', C.c_uint32),
                ('compressionLevel', C.c_uint32), ('qualityLevel', C.c_uint32), ('maxEndpoints', C.c_uint32), ('endpointRDOThreshold', C.c_float),
                ('maxSelectors', C.c_uint32), ('selectorRDOThreshold', C.c_float), ('inputSwizzle', C.c_char * 4), ('normalMap', C.c_bool),
                ('separateRGToRGB_A', C.c_bool), ('preSwizzle', C.c_bool), ('noEndpointRDO', C.c_bool), ('noSelectorRDO', C.c_bool),
                ('uastcFlags', C.c_uint32), ('uastcRDO', C.c_bool), ('uastcRDOQualityScalar', C.c_float), ('uastcRDODictSize', C.c_uint32),
                ('uastcRDOMaxSmoothBlockErrorScale', C.c_float), ('uastcRDOMaxSmoothBlockStdDev', C.c_float),
                ('uastcRDODontFavorSimplerModes', C.c_bool), ('uastcRDONoMultithreading', C.c_bool)]


RGBA32 = 13
VK_FORMAT = {(3, True): 29, (3, False): 23, (4, True): 43, (4, False): 37}


def library():
    k = C.CDLL(LIBRARY)
    pointer = C.POINTER(C.c_void_p)
    for name, arguments in {
        'ktxTexture2_Create': [C.POINTER(CreateInfo), C.c_int, pointer],
        'ktxTexture2_SetImageFromMemory': [C.c_void_p, C.c_uint32, C.c_uint32, C.c_uint32, C.c_char_p, C.c_size_t],
        'ktxTexture2_CompressBasisEx': [C.c_void_p, C.POINTER(BasisParams)],
        'ktxTexture2_DeflateZstd': [C.c_void_p, C.c_uint32],
        'ktxTexture2_WriteToNamedFile': [C.c_void_p, C.c_char_p],
        'ktxTexture2_CreateFromNamedFile': [C.c_char_p, C.c_uint32, pointer],
        'ktxTexture2_TranscodeBasis': [C.c_void_p, C.c_int, C.c_uint32],
        'ktxTexture2_GetImageOffset': [C.c_void_p, C.c_uint32, C.c_uint32, C.c_uint32, C.POINTER(C.c_size_t)],
    }.items():
        getattr(k, name).argtypes = arguments
    k.ktxTexture_GetData.argtypes, k.ktxTexture_GetData.restype = [C.c_void_p], C.c_void_p
    k.ktxTexture2_Destroy.argtypes, k.ktxTexture2_Destroy.restype = [C.c_void_p], None
    return k


def must(code, what):
    if code != 0:
        raise RuntimeError(f'libktx: {what} failed with code {code}')


def settings(kind):
    """Everything besides the picture that decides how the file looks. Part of the index: another setting encodes again."""
    if 'webp' in KINDS[kind]:
        return f'webp {KINDS[kind]["webp"]}'
    return 'uastc 2 rdo 1.25 zstd 20 b' if KINDS[kind]['uastc'] else 'etc1s 255 level 3 b'


def halve(picture, file, look):
    """Writes the WebP of half the size and compares it with what it should be: PSNR of every channel."""
    f = picture.astype(np.float32) / 255
    f = resize(to_linear(f) if look['srgb'] else f, f.shape[1] // 2, f.shape[0] // 2)
    small = np.clip(np.rint((to_srgb(f) if look['srgb'] else f) * 255), 0, 255).astype(np.uint8)
    image = Image.fromarray(small)
    image.save(file, 'WEBP', quality=look['webp'], method=6, exact=True)
    made = np.asarray(Image.open(file).convert(image.mode)).astype(np.float32)
    return [round(float(10 * np.log10(65025 / max(e, 1e-3))), 1) for e in ((made - small) ** 2).mean((0, 1))]


def encode(k, layers, file, srgb, uastc):
    """`layers`: per layer its mip levels."""
    first = layers[0]
    h, w, channels = first[0].shape
    texture = C.c_void_p()
    info = CreateInfo(0, VK_FORMAT[channels, srgb], None, w, h, 1, 2, len(first), len(layers), 1, len(layers) > 1, False)
    must(k.ktxTexture2_Create(C.byref(info), 1, C.byref(texture)), 'create')
    try:
        for n, layer in enumerate(layers):
            for i, level in enumerate(layer):
                data = level.tobytes()
                must(k.ktxTexture2_SetImageFromMemory(texture, i, n, 0, data, len(data)), 'set image')
        p = BasisParams()
        p.structSize, p.uastc, p.threadCount = C.sizeof(BasisParams), uastc, THREADS
        p.compressionLevel, p.qualityLevel = 3, 255
        p.uastcFlags, p.uastcRDO, p.uastcRDOQualityScalar = 2, True, 1.25
        must(k.ktxTexture2_CompressBasisEx(texture, C.byref(p)), 'compress')
        if uastc:
            must(k.ktxTexture2_DeflateZstd(texture, 20), 'deflate')
        must(k.ktxTexture2_WriteToNamedFile(texture, str(file).encode()), 'write')
    finally:
        k.ktxTexture2_Destroy(texture)


def error(k, file, layers):
    """Reads the file back and compares its first level: PSNR of every channel."""
    texture = C.c_void_p()
    must(k.ktxTexture2_CreateFromNamedFile(str(file).encode(), 1, C.byref(texture)), 'read')
    try:
        must(k.ktxTexture2_TranscodeBasis(texture, RGBA32, 0), 'transcode')
        data, total = k.ktxTexture_GetData(texture), 0
        for n, layer in enumerate(layers):
            h, w, channels = layer[0].shape
            at = C.c_size_t()
            must(k.ktxTexture2_GetImageOffset(texture, 0, n, 0, C.byref(at)), 'offset')
            made = np.frombuffer(C.string_at(data + at.value, w * h * 4), np.uint8).reshape(h, w, 4)[..., :channels]
            total = total + ((made.astype(np.float32) - layer[0]) ** 2).mean((0, 1))
        return [round(float(10 * np.log10(65025 / max(e / len(layers), 1e-3))), 1) for e in total]
    finally:
        k.ktxTexture2_Destroy(texture)


# ------------------------------------------------------------------ the index

def fingerprint(path, known={}):
    if path not in known:
        data = (PUBLIC / path).read_bytes()
        known[path] = [len(data), hashlib.sha256(data).hexdigest()[:16]]
    return known[path]


def place(name):
    return TREE / name.removeprefix('ktx2/')


def save(index):
    TREE.mkdir(parents=True, exist_ok=True)
    temporary = INDEX.with_suffix('.json.new')
    lines = ',\n'.join(f'    {json.dumps(name)}: {json.dumps(entry)}' for name, entry in sorted(index['files'].items()))
    temporary.write_text(f'{{\n  "unused": {json.dumps(index["unused"])},\n  "files": {{\n{lines}\n  }}\n}}\n')
    temporary.replace(INDEX)


def main():
    o = argparse.ArgumentParser(description='Compressed copies of the textures; see the top of this file.')
    o.add_argument('--check', action='store_true')
    o.add_argument('--list', action='store_true')
    o.add_argument('--force', action='store_true')
    o.add_argument('--only', default='')
    o = o.parse_args()

    index = json.loads(INDEX.read_text()) if INDEX.exists() else {'files': {}}
    known = index['files']
    jobs, strange, unused = wanted()
    changed = index.get('unused') != unused
    index['unused'] = unused
    if o.list:
        for name, e in known.items():
            print(f'{e["bytes"] / 1024:7.0f} K  {" ".join(f"{x:5.1f}" for x in e["psnr"]):24s} {e["how"][:5]}  {name}')
        for size in SIZES:
            print(f'{sum(e["bytes"] for n, e in known.items() if n.startswith(f"ktx2/{size}/")) / 1e6:7.1f} MB  {size}')
        return 0

    todo = []
    for name, (kind, recipe, size, sources) in jobs.items():
        how = f'{settings(kind)} {kind}'
        now = {s: fingerprint(s) for s in sources}
        entry, file = known.get(name), place(name)
        fresh = entry and entry['from'] == now and entry['how'] == how and file.exists() and file.stat().st_size == entry['bytes']
        if o.only in name and (o.force or not fresh):
            todo.append((name, kind, recipe, size, sources, how, now))
    there = [f'ktx2/{p.relative_to(TREE)}' for end in ('ktx2', 'webp') for p in TREE.glob(f'**/*.{end}') if not p.name.startswith('.')]
    old = [name for name in there if name not in jobs]
    for path in strange:
        print(f'no rule   {path} (add one to kind_of, or name it in UNUSED)')
    if o.check:
        for job in todo:
            print(f'to encode {job[0]}')
        for name in old:
            print(f'to remove {name}')
        if changed:
            print('to update  the list of unused pictures in the index')
        print(f'{len(jobs) - len(todo)} of {len(jobs)} copies are up to date')
        return 1 if todo or old or strange or changed else 0

    for name in old:
        print(f'removed   {name}')
        place(name).unlink()
    for name in [n for n in known if n not in jobs]:
        del known[name]
    if todo:
        k = library()
    for i, (name, kind, recipe, size, sources, how, now) in enumerate(todo, 1):
        t0 = time.time()
        look = KINDS[kind]
        picture = compose(recipe, sources)
        # The relief of walls and roofs is a matter of seams and dents: half of it looks the same, from the road and on a large screen.
        layers = [] if recipe == 'half' else [
            levels(p, size // 2 if recipe == 'layers shape' else size, look['srgb'], look.get('mean', False)) for p in (picture if picture.ndim == 4 else [picture])]
        file = place(name)
        file.parent.mkdir(parents=True, exist_ok=True)
        # The game and other programs watch the folder: a file appears there when it is complete.
        temporary = file.with_name(f'.{file.name}.{os.getpid()}')
        try:
            if recipe == 'half':
                psnr = halve(picture, temporary, look)
            else:
                encode(k, layers, temporary, look['srgb'], look['uastc'])
                psnr = error(k, temporary, layers)
            temporary.replace(file)
        finally:
            temporary.unlink(missing_ok=True)
        known[name] = {'from': now, 'how': how, 'bytes': file.stat().st_size, 'psnr': psnr}
        save(index)
        print(f'{i:3d}/{len(todo)} {known[name]["bytes"] / 1024:6.0f} K  psnr {" ".join(map(str, psnr)):20s} {time.time() - t0:5.1f} s  {name}', flush=True)
    save(index)
    print(f'{len(known)} copies, {sum(e["bytes"] for e in known.values()) / 1e6:.1f} MB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
