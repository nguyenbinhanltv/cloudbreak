import type { RacerSnapshot } from '../core/types';
import { h } from './dom';

/** Metres between kept points, and how much road is drawn behind and ahead of the car. */
const SPACING = 7;
const BEHIND = 150;
const AHEAD = 560;
/** Where the car sits in the square, from the top. */
const CAR_Y = 0.7;

const INK = 'rgba(9, 11, 13, 0.8)';
const ROAD = '#f8f2e8';
const PASSED = 'rgba(248, 242, 232, 0.42)';
const PLAYER = '#f04a2e';

export interface MapRoad {
  /** Plan of the road, x and z in metres. */
  points: readonly (readonly [number, number])[];
  /** Station of the first point. */
  start: number;
  /** Shows only cars on the drawn stretch: where legs lie side by side, a dot beside the road would say that a rival is near. */
  ownLeg?: boolean;
}

/**
 * The road ahead, turned so that the direction of the ROAD points up. Following the road and not the car keeps the
 * picture calm in a drift, and the bend the driver sees next is always at the top, on the side where it really is.
 */
export class Minimap {
  readonly el: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private x = new Float32Array(0);
  private z = new Float32Array(0);
  /** Distance along the drawn line up to each point. */
  private arc = new Float32Array(0);
  private start = 0;
  private ownLeg = false;
  private cursor = -1;
  private heading = 0;
  private scale = 0;
  private size = 0;
  private fade: CanvasGradient | null = null;
  /** Arc length of the finish line, learnt from the player's own distance. */
  private finish = Infinity;

  constructor() {
    this.el = h('canvas', { class: 'map', 'aria-hidden': 'true' });
    this.ctx = this.el.getContext('2d')!;
  }

  setRoad({ points, start, ownLeg = false }: MapRoad): void {
    const x: number[] = [];
    const z: number[] = [];
    const arc: number[] = [];
    points.forEach(([px, pz], i) => {
      const n = x.length;
      const step = n ? Math.hypot(px - x[n - 1], pz - z[n - 1]) : 0;
      if (n && step < SPACING && i < points.length - 1) return;
      x.push(px);
      z.push(pz);
      arc.push(n ? arc[n - 1] + step : 0);
    });
    this.x = Float32Array.from(x);
    this.z = Float32Array.from(z);
    this.arc = Float32Array.from(arc);
    this.start = start;
    this.ownLeg = ownLeg;
    this.restart();
  }

  restart(): void {
    this.cursor = -1;
    this.scale = 0;
    this.finish = Infinity;
  }

  /** Matches the backing store to the CSS size. Reads layout, so only call it when the size may have changed. */
  resize(): void {
    const css = this.el.clientWidth;
    if (css === 0) return;
    const size = Math.round(css * Math.min(2, window.devicePixelRatio || 1));
    if (size === this.size) return;
    this.size = size;
    this.el.width = size;
    this.el.height = size;
    this.fade = this.ctx.createRadialGradient(size / 2, size * 0.54, size * 0.3, size / 2, size * 0.54, size * 0.53);
    this.fade.addColorStop(0, '#000');
    this.fade.addColorStop(1, 'transparent');
  }

  private distance2(i: number, px: number, pz: number): number {
    const dx = this.x[i] - px;
    const dz = this.z[i] - pz;
    return dx * dx + dz * dz;
  }

  /** Walks from the last position, or from the driven distance: another leg of the road is never mistaken for this one. */
  private locate(px: number, pz: number, distance: number): void {
    const { arc, start } = this;
    const n = this.x.length;
    let i = this.cursor;
    // First frame, or the car was put back somewhere else. The run-off lies up to 60 m behind the largest distance.
    if (i < 0 || Math.abs(start + arc[i] - distance) > 90) for (i = 0; i < n - 1 && start + arc[i] < distance; ) i++;
    let best = this.distance2(i, px, pz);
    for (;;) {
      const up = i + 1 < n ? this.distance2(i + 1, px, pz) : Infinity;
      const down = i > 0 ? this.distance2(i - 1, px, pz) : Infinity;
      if (up < best) { best = up; i++; }
      else if (down < best) { best = down; i--; }
      else break;
    }
    this.cursor = i;
  }

  draw(player: RacerSnapshot, racers: readonly RacerSnapshot[], length: number, speedKmh: number, dt: number): void {
    const n = this.x.length;
    if (n < 2 || this.size === 0) return;
    const { ctx, x, z, arc, size } = this;
    const fresh = this.cursor < 0;
    this.locate(player.x, player.z, player.distance);
    const here = this.cursor;

    // Heading of the road over the next stretch, eased so that the map turns like a compass.
    let look = here;
    while (look < n - 1 && arc[look] - arc[here] < 55) look++;
    const from = look === here ? here - 1 : here;
    const target = Math.atan2(x[from] - x[look], z[from] - z[look]);
    const offset = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
    this.heading = fresh ? target : this.heading + offset * (1 - Math.exp(-dt * 4.5));
    // Faster driving shows more road.
    const wanted = 0.0031 - 0.0011 * Math.min(1, speedKmh / 230);
    this.scale = fresh || this.scale === 0 ? wanted : this.scale + (wanted - this.scale) * (1 - Math.exp(-dt * 1.6));

    if (player.distance > 5 && player.distance < length - 5) {
      const along = arc[here] + (player.x - x[here]) * -Math.sin(this.heading) + (player.z - z[here]) * -Math.cos(this.heading);
      const at = along + length - player.distance;
      this.finish = Number.isFinite(this.finish) ? this.finish + (at - this.finish) * 0.05 : at;
    }

    const s = this.scale * size;
    const cos = Math.cos(this.heading) * s;
    const sin = Math.sin(this.heading) * s;
    const cx = size / 2;
    const cy = size * CAR_Y;
    const ox = cx - (player.x * cos - player.z * sin);
    const oy = cy - (player.x * sin + player.z * cos);
    const px = size / 220;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, size, size);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    let first = here;
    while (first > 0 && arc[here] - arc[first] < BEHIND) first--;
    let last = here;
    while (last < n - 1 && arc[last] - arc[here] < AHEAD) last++;

    ctx.beginPath();
    for (let i = first; i <= last; i++) {
      const sx = x[i] * cos - z[i] * sin + ox;
      const sy = x[i] * sin + z[i] * cos + oy;
      if (i === first) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = 15 * px;
    ctx.stroke();
    ctx.strokeStyle = PASSED;
    ctx.lineWidth = 6.5 * px;
    ctx.stroke();

    // The part still to drive, bright, starting at the car itself.
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    for (let i = Math.min(here + 1, n - 1); i <= last; i++) ctx.lineTo(x[i] * cos - z[i] * sin + ox, x[i] * sin + z[i] * cos + oy);
    ctx.strokeStyle = ROAD;
    ctx.stroke();

    if (this.finish < arc[last] && this.finish > arc[first]) this.drawFinish(first, last, cos, sin, ox, oy, px);

    for (let i = 0; i < racers.length; i++) {
      const r = racers[i];
      if (r.isPlayer) continue;
      if (this.ownLeg && (r.distance + 20 < this.start + arc[first] || r.distance - 20 > this.start + arc[last])) continue;
      const rx = r.x * cos - r.z * sin + ox;
      const ry = r.x * sin + r.z * cos + oy;
      if (rx < 0 || ry < 0 || rx > size || ry > size) continue;
      ctx.beginPath();
      ctx.arc(rx, ry, 6.4 * px, 0, 6.2832);
      ctx.fillStyle = INK;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx, ry, 4.9 * px, 0, 6.2832);
      ctx.fillStyle = ROAD;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx, ry, 3.6 * px, 0, 6.2832);
      ctx.fillStyle = r.colorHex;
      ctx.fill();
    }

    ctx.globalCompositeOperation = 'destination-in';
    ctx.fillStyle = this.fade!;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';

    // The car: an arrow that shows how far the nose is off the road's direction.
    ctx.translate(cx, cy);
    ctx.rotate(this.heading - player.heading);
    ctx.beginPath();
    ctx.moveTo(0, -12 * px);
    ctx.lineTo(8.6 * px, 9 * px);
    ctx.lineTo(0, 4.6 * px);
    ctx.lineTo(-8.6 * px, 9 * px);
    ctx.closePath();
    ctx.strokeStyle = INK;
    ctx.lineWidth = 6.5 * px;
    ctx.stroke();
    ctx.strokeStyle = ROAD;
    ctx.lineWidth = 3.4 * px;
    ctx.stroke();
    ctx.fillStyle = PLAYER;
    ctx.fill();
  }

  private drawFinish(first: number, last: number, cos: number, sin: number, ox: number, oy: number, px: number): void {
    const { ctx, x, z, arc } = this;
    let i = first;
    while (i < last - 1 && arc[i + 1] < this.finish) i++;
    const t = (this.finish - arc[i]) / Math.max(1e-3, arc[i + 1] - arc[i]);
    const wx = x[i] + (x[i + 1] - x[i]) * t;
    const wz = z[i] + (z[i + 1] - z[i]) * t;
    const dx = (x[i + 1] - x[i]) * cos - (z[i + 1] - z[i]) * sin;
    const dy = (x[i + 1] - x[i]) * sin + (z[i + 1] - z[i]) * cos;
    const k = (11 * px) / Math.max(1e-3, Math.hypot(dx, dy));
    const fx = wx * cos - wz * sin + ox;
    const fy = wx * sin + wz * cos + oy;
    ctx.beginPath();
    ctx.moveTo(fx - dy * k, fy + dx * k);
    ctx.lineTo(fx + dy * k, fy - dx * k);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 8 * px;
    ctx.stroke();
    ctx.strokeStyle = PLAYER;
    ctx.lineWidth = 4.5 * px;
    ctx.stroke();
  }
}
