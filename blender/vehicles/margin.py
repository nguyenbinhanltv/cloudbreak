"""Grid lines for `surf.trim` that keep clear of the ends of cuts."""
import numpy as np


def roomy(skin, us, vs, cuts, reach=.007):
    """
    Drops grid lines that meet the border of a skin within `reach` metres of the end of a cut: when the rim of the cut is
    set back to make room for its rounding it would pass them, and the triangle between them would fold over.
    Lines that resolve a crease stay.
    """
    us, vs = np.asarray(us, float), np.asarray(vs, float)
    for uv, closed in cuts.values():
        if closed:
            continue
        for u, v in (uv[0], uv[-1]):
            p = skin.p([u], [v])[0]
            if v in (0, skin.nv - 1):
                far = np.linalg.norm(skin.p(us, np.full(len(us), v)) - p, axis=1) > reach
                us = us[far | (us == us.min()) | (us == us.max())]
            if u in (0, skin.nu - 1):
                far = np.linalg.norm(skin.p(np.full(len(vs), u), vs) - p, axis=1) > reach
                kept = np.zeros(len(vs), bool)
                for row in skin.creases:
                    kept |= np.abs(vs - row) < .4
                vs = vs[far | kept | (vs == vs.min()) | (vs == vs.max())]
    return us, vs
