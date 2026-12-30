"""Places crowns on a square of forest that repeats, for the picture of the canopy from above."""
import math

from leafkit import rng_for

# Metres along one side of the picture.
TILE = 64.0


def pack(seed, kinds, close):
    """Big crowns first, small ones in what is left. kinds: (plant, crown radius at scale 1, how many to try, scale range).

    close(radius) says how near two crowns may stand, as a share of the sum of their radii: below 1 they overlap.
    Returns the crowns and the random generator, for whatever the set wants to vary next.
    """
    rng = rng_for(seed)
    placed = []
    for name, r, tries, (a, b) in kinds:
        for _ in range(tries * 14):
            if tries <= 0:
                break
            s = rng.uniform(a, b)
            p = rng.uniform(0, TILE, 2)
            rr = r * s
            ok = True
            for q in placed:
                d = abs(p - q['p'])
                d = [min(v, TILE - v) for v in d]
                if math.hypot(*d) < (rr + q['r']) * close(r):
                    ok = False
                    break
            if ok:
                placed.append(dict(name=name, p=p, r=rr, s=s, turn=rng.uniform(0, math.tau)))
                tries -= 1
    return placed, rng
