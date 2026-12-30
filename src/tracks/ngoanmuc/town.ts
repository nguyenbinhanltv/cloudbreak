import { Color } from 'three';
import type { Kit } from '../../world/landmarks/kit';
import { HOMES, STALLS } from './layout';

/** The stalls and the first houses at the foot of the pass, on the right of the road behind the finish. */
export function placeTown(kit: Kit): void {
  const { near, site, library } = kit;
  const put = (model: string, s: number, d: number, turn: number, o: { scale?: number; lift?: number; detail?: number; pad?: number; tint?: Color} = {}): void => {
    const m = site.beside(s, d, { turn: -Math.PI / 2 + turn, scale: o.scale });
    if (o.pad) {
      let [low, high] = [Infinity, -Infinity];
      for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) {
        const y = site.ground(s + a * o.pad, d + b * o.pad);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
      m.elements[13] = Math.max(high - 0.3, (low + high) / 2);
    }
    if (o.lift) m.elements[13] += o.lift;
    near.place(model, m, { area: kit.areaAt(s), detail: o.detail, tint: o.tint });
  };
  STALLS.forEach(({ s, d }, i) => {
    if (i === 1) {
      put('fruit_table', s, d - 0.6, 0.06, { pad: 1.2, lift: 0.1 });
      put('chairs_table', s + 4.2, d + 0.6, 0.8, { pad: 1 });
      put('chairs_table', s - 4.4, d + 1.4, 2.1, { pad: 1 });
    } else {
      put(library.variant('stall_tarp', { board: i ? 'shop' : 'coconut' }), s, d, i ? -0.05 : 0.07, { pad: 1.6, lift: 0.08, detail: 1.2 });
      put('chairs_table', s + 5, d - 0.4, 0.4 + i, { pad: 1 });
    }
  });
  put('motorbike_b', 3486.5, 12.6, 0.9, { pad: 0.6 });
  put('motorbike_d', 3516.4, 12.2, -0.5, { pad: 0.6 });
  put('motorbike_e', 3518.1, 12.4, -0.35, { pad: 0.6 });

  const tint = new Color();
  HOMES.forEach(({ s, d, model, turn, tint: t }, i) => {
    put(model, s, d + 5, turn, { pad: 3.6, detail: 1.1, tint: tint.setRGB(...(t ?? [1, 1, 1])).clone() });
    if (i % 3 === 0) put('clothesline', s + 5.6, d + 3, 1.4, { pad: 0.8 });
    if (i % 4 === 1) put('coop', s + 5.2, d + 7, 0.3 + i, { pad: 0.7 });
    if (i % 4 === 2) put('motorbike_a', s + 1.6, d - 3.4, 0.9 + i * 0.4, { pad: 0.6 });
    if (i % 4 === 3) put('firewood', s - 4.2, d + 5, Math.PI / 2, { pad: 0.8 });
  });
}
