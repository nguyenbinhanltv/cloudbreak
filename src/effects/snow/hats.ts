import { BoxGeometry, ConeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three';
import type { HatId } from '../../racing/hats';
import { join, linear, lump, paint } from './shapes';

const PI = Math.PI;

/** Hats for a head 0.3 m in radius. They stand on their rim, at y = 0. */
export const HAT_SHAPES: Record<HatId, () => BufferGeometry> = {
  beanie: () => {
    const [red, white] = [linear('#c3202c'), linear('#efe8da')];
    return join([
      paint(new SphereGeometry(0.315, 18, 10, 0, PI * 2, 0, PI / 2).scale(1, 1.06, 1), (at) => (at.y > 0.13 && at.y < 0.2 ? white : red)),
      paint(new TorusGeometry(0.3, 0.055, 7, 20).rotateX(PI / 2).translate(0, 0.03, 0), white),
      paint(lump(1, 31, 0.5).scale(0.11, 0.11, 0.11).translate(0, 0.42, 0), white),
    ]);
  },
  pot: () => {
    const [steel, dark] = [linear('#a9b4bb'), linear('#3a4147')];
    return join([
      paint(new CylinderGeometry(0.3, 0.33, 0.34, 22, 2).translate(0, 0.17, 0), steel),
      paint(new TorusGeometry(0.335, 0.022, 6, 24).rotateX(PI / 2).translate(0, 0.015, 0), steel),
      ...[-1, 1].map((side) => paint(new TorusGeometry(0.085, 0.022, 6, 10, PI).rotateZ(-side * PI / 2).rotateX(PI / 2).translate(side * 0.31, 0.12, 0), dark)),
    ]);
  },
  cone: () => {
    const [orange, white] = [linear('#ff5a12'), linear('#f6f3ea')];
    return join([
      paint(new BoxGeometry(0.6, 0.05, 0.6).translate(0, 0.025, 0), orange),
      ...([[0.2, 0.165, 0.05, 0.17, orange], [0.165, 0.115, 0.22, 0.17, white], [0.115, 0.045, 0.39, 0.22, orange]] as const).map(([foot, top, y, h, tint]) =>
        paint(new CylinderGeometry(top, foot, h, 18, 1).translate(0, y + h / 2, 0), tint)),
    ]);
  },
  'top-hat': () => {
    const [black, band] = [linear('#1b1d22'), linear('#b3202a')];
    return join([
      paint(new CylinderGeometry(0.4, 0.4, 0.03, 24).translate(0, 0.015, 0), black),
      paint(new CylinderGeometry(0.265, 0.24, 0.42, 22).translate(0, 0.24, 0), black),
      paint(new CylinderGeometry(0.25, 0.248, 0.08, 22).translate(0, 0.07, 0), band),
    ]);
  },
  party: () => {
    const [pink, yellow] = [linear('#e8368f'), linear('#ffd23a')];
    const bands = 6;
    return join([
      ...Array.from({ length: bands }, (_, i) => {
        const r = (k: number): number => 0.23 * (1 - k / bands) + 0.012;
        return paint(new CylinderGeometry(r(i + 1), r(i), 0.56 / bands, 18).translate(0, ((i + 0.5) * 0.56) / bands, 0), i % 2 ? yellow : pink);
      }),
      paint(lump(1, 12, 0.7).scale(0.085, 0.085, 0.085).translate(0, 0.59, 0), yellow),
    ]);
  },
  'non-la': () => {
    const [straw, ring] = [linear('#e9d49b'), linear('#c9a964')];
    return join([
      paint(new ConeGeometry(0.52, 0.36, 30, 1).translate(0, 0.18, 0), straw),
      ...[0.5, 0.37, 0.24, 0.12].map((r) => paint(new TorusGeometry(r, 0.009, 5, 30).rotateX(PI / 2).translate(0, 0.36 * (1 - r / 0.52), 0), ring)),
    ]);
  },
  helmet: () => {
    const [red, white, visor] = [linear('#d1222c'), linear('#f4f1ea'), linear('#15181c')];
    return join([
      paint(new SphereGeometry(0.35, 22, 14, 0, PI * 2, 0, PI * 0.6).scale(1, 1.02, 1.08).translate(0, 0.1, 0), (at) => (Math.abs(at.x) < 0.075 ? white : red)),
      paint(new SphereGeometry(0.358, 18, 6, PI * 0.18, PI * 0.64, PI * 0.36, PI * 0.18).scale(1, 1.02, 1.08).translate(0, 0.1, 0), visor),
    ]);
  },
};
