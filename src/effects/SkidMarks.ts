import { DoubleSide, Vector2, type InstancedBufferGeometry, type Mesh } from 'three';
import type { RoadCoord, RoadPath } from '../world/RoadPath';
import { decalHeight } from './fx-ground';
import { FRAGMENT_END, FRAGMENT_PARS, InstancedLayer, QUAD, VERTEX_END, VERTEX_PARS, approach, clamp, createFxMaterial, type FxUniforms } from './fx-common';

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iLeftA;   // left edge at the older end, strength there
attribute vec4 iRightA;  // right edge at the older end, metres since the mark began
attribute vec4 iLeftB;   // the same at the newer end
attribute vec4 iRightB;  // -, serial number
uniform vec2 uRing;      // newest serial number, capacity
varying vec2 vUvM;
varying float vStrength;

void main() {
  float t = position.x * 0.5 + 0.5;
  float side = position.y * 0.5 + 0.5;
  vec3 world = mix( mix( iLeftA.xyz, iLeftB.xyz, t ), mix( iRightA.xyz, iRightB.xyz, t ), side );
  vUvM = vec2( position.y, iRightA.w + t * distance( iLeftA.xyz, iLeftB.xyz ) );
  // The oldest marks fade before the ring buffer writes over them.
  float age = ( uRing.x - iRightB.w ) / uRing.y;
  vStrength = mix( iLeftA.w, iLeftB.w, t ) * ( 1.0 - smoothstep( 0.8, 0.97, age ) );
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vUvM;
varying float vStrength;
uniform float uSnow;     // 1: the road is white

float strengthOfTrack( float edge, float scratch ) {
  // Blocks of the tread, too fine to be seen from far away.
  float tread = 0.5 + 0.5 * sin( vUvM.y * 42.0 + abs( vUvM.x ) * 5.0 );
  tread = mix( tread, 0.5, smoothstep( 0.02, 0.08, fwidth( vUvM.y ) ) );
  return clamp( vStrength * edge, 0.0, 1.0 ) * ( 0.42 + 0.22 * tread + 0.18 * scratch );
}

void main() {
  float x = abs( vUvM.x );
  float edge = 1.0 - smoothstep( 0.72, 1.0, x );
  // Shoulders of the tyre press harder than its middle; the tread leaves long scratches.
  float press = 0.72 + 0.28 * smoothstep( 0.2, 0.75, x );
  float scratch = texture2D( uNoise, vec2( vUvM.x * 0.09 + 0.31, vUvM.y * 0.11 ) ).a;
  float worn = texture2D( uNoise, vec2( vUvM.x * 0.06, vUvM.y * 0.21 ) ).g;
  float body = press * mix( 0.62, 1.12, scratch ) * smoothstep( 0.1, 0.62, worn + vStrength * 0.75 );
  alpha = clamp( vStrength * edge * body, 0.0, 1.0 ) * 0.66;
  // In snow a tyre presses a smooth, bluish groove down to the wet road.
  float groove = strengthOfTrack( edge, scratch );
  alpha = mix( alpha, groove, uSnow );
  color = mix( vec3( 0.012, 0.0115, 0.0115 ), vec3( 0.20, 0.23, 0.28 ), uSnow ) * ( uSunLight * 0.35 + uSkyLight );
  ${FRAGMENT_END}
}
`;

/** Metres between cross-sections. */
const STEP = 0.5;
/** Metres over which a mark fades in and out. */
const EASE = 0.75;

/** One cross-section of a mark: both edges, the direction of travel and the strength. */
interface Section {
  x: number;
  z: number;
  lx: number;
  ly: number;
  lz: number;
  rx: number;
  ry: number;
  rz: number;
  dirX: number;
  dirZ: number;
  level: number;
  /** Metres since the mark began. */
  run: number;
}

const emptySection = (): Section => ({ x: 0, z: 0, lx: 0, ly: 0, lz: 0, rx: 0, ry: 0, rz: 0, dirX: 0, dirZ: 0, level: 0, run: 0 });

/** The mark one tyre is drawing right now. */
interface TyreTrack {
  /** Slot of the piece that still ends at the tyre, -1 when nothing is being drawn. */
  live: number;
  fresh: boolean;
  /** The last cross-section that will not change any more. */
  fixed: Section;
}

/**
 * Rubber on the road. Every tyre draws a ribbon of short quads that share their cross-sections, so there are no gaps,
 * and both edges take their height from the road itself, so marks stay on it through banked bends and over ramps.
 * All marks live in one ring buffer and one draw call.
 */
export class SkidMarks {
  readonly mesh: Mesh<InstancedBufferGeometry>;
  private readonly layer: InstancedLayer;
  private readonly ring = { value: new Vector2() };
  private readonly white = { value: 0 };
  private readonly tracks: TyreTrack[] = [];
  private readonly scratch = emptySection();
  private serial = 0;
  private from = Infinity;
  private to = -1;
  private readonly coord: RoadCoord = { s: 0, d: 0 };

  constructor(
    private readonly path: RoadPath,
    capacity: number,
    uniforms: FxUniforms,
  ) {
    this.layer = new InstancedLayer({
      name: 'fx-skids',
      capacity: Math.max(64, Math.round(capacity)),
      layout: { iLeftA: 4, iRightA: 4, iLeftB: 4, iRightB: 4 },
      shape: QUAD,
      material: createFxMaterial({
        name: 'fx-skids',
        shared: uniforms,
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: { uRing: this.ring, uSnow: this.white },
        decal: true,
        side: DoubleSide,
      }),
      order: 2,
    });
    this.mesh = this.layer.mesh;
    this.ring.value.y = this.layer.capacity;
  }

  /** 0..1: marks are grooves in snow and not rubber on asphalt. */
  set snow(amount: number) {
    this.white.value = amount;
  }

  /** Index to pass to `track`, one per tyre. */
  addTyre(): number {
    return this.tracks.push({ live: -1, fresh: true, fixed: emptySection() }) - 1;
  }

  /**
   * Call once per frame and tyre with the contact point. `strength` 0..1 is how dark the mark should be; 0 lets a
   * running mark fade out. `width` is half the width of the mark.
   */
  track(tyre: number, x: number, z: number, s: number, strength: number, width: number): void {
    const t = this.tracks[tyre];
    const f = t.fixed;
    const drawing = t.live >= 0;
    if (t.fresh || (!drawing && strength < 0.02)) {
      t.fresh = false;
      f.x = x;
      f.z = z;
      return;
    }
    const dist = Math.hypot(x - f.x, z - f.z);
    if (dist < 0.03) return;
    const ux = (x - f.x) / dist;
    const uz = (z - f.z) / dist;
    if (!drawing) {
      f.level = 0;
      f.run = 0;
      f.dirX = ux;
      f.dirZ = uz;
      this.place(f, f.x, f.z, width, s);
      this.begin(t);
    }
    const steps = Math.floor(dist / STEP);
    const sx = f.x;
    const sz = f.z;
    for (let i = 1; i <= steps; i++) {
      this.stretch(t, sx + ux * STEP * i, sz + uz * STEP * i, ux, uz, STEP, strength, width, s);
      Object.assign(f, this.scratch);
      if (f.level < 0.015 && strength < 0.02) {
        t.live = -1;
        f.x = x;
        f.z = z;
        return;
      }
      this.begin(t);
    }
    // The last piece reaches the tyre itself and is redrawn until it is long enough to stay.
    const rest = dist - steps * STEP;
    if (rest > 0.01) this.stretch(t, x, z, ux, uz, rest, strength, width, s);
  }

  /** Ends the mark of a tyre at once (jump, respawn). */
  lift(tyre: number): void {
    const t = this.tracks[tyre];
    if (t.live >= 0) {
      this.layer.data[t.live * 16 + 11] = 0;
      this.touch(t.live);
    }
    t.live = -1;
    t.fresh = true;
  }

  /** Puts the edges of a section either side of (x, z), on the road. */
  private place(q: Section, x: number, z: number, width: number, s: number): void {
    const { path, coord } = this;
    q.x = x;
    q.z = z;
    // Right of the direction of travel (dirX, dirZ) is (-dirZ, dirX).
    q.lx = x + q.dirZ * width;
    q.lz = z - q.dirX * width;
    q.rx = x - q.dirZ * width;
    q.rz = z + q.dirX * width;
    path.project(q.lx, q.lz, s, coord);
    q.ly = decalHeight(path, coord.s, coord.d);
    path.project(q.rx, q.rz, coord.s, coord);
    q.ry = decalHeight(path, coord.s, coord.d);
  }

  /** Opens a new piece at the fixed section, still without length. */
  private begin(t: TyreTrack): void {
    const slot = this.serial % this.layer.capacity;
    const w = slot * 16;
    const d = this.layer.data;
    const f = t.fixed;
    d[w] = f.lx;
    d[w + 1] = f.ly;
    d[w + 2] = f.lz;
    d[w + 3] = f.level;
    d[w + 4] = f.rx;
    d[w + 5] = f.ry;
    d[w + 6] = f.rz;
    d[w + 7] = f.run;
    d[w + 15] = this.serial++;
    t.live = slot;
    this.write(t, f);
  }

  /** Ends the live piece at (x, z). The new section is left in `scratch`. */
  private stretch(t: TyreTrack, x: number, z: number, ux: number, uz: number, step: number, strength: number, width: number, s: number): void {
    const f = t.fixed;
    const q = this.scratch;
    // Sections turn a little after the path does, which rounds the corners between two frames.
    const px = f.dirX + (ux - f.dirX) * 0.6;
    const pz = f.dirZ + (uz - f.dirZ) * 0.6;
    const l = 1 / (Math.hypot(px, pz) || 1);
    q.dirX = px * l;
    q.dirZ = pz * l;
    q.level = f.level + (clamp(strength, 0, 1) - f.level) * approach(2.5 / EASE, step);
    q.run = f.run + step;
    this.place(q, x, z, width, s);
    this.write(t, q);
  }

  private write(t: TyreTrack, q: Section): void {
    const d = this.layer.data;
    const w = t.live * 16;
    d[w + 8] = q.lx;
    d[w + 9] = q.ly;
    d[w + 10] = q.lz;
    d[w + 11] = q.level;
    d[w + 12] = q.rx;
    d[w + 13] = q.ry;
    d[w + 14] = q.rz;
    this.touch(t.live);
  }

  private touch(slot: number): void {
    if (slot < this.from) this.from = slot;
    if (slot > this.to) this.to = slot;
  }

  /** Uploads the pieces that changed in this frame. */
  commit(): void {
    if (this.to < 0) return;
    this.ring.value.x = this.serial;
    this.mesh.geometry.instanceCount = Math.min(this.serial, this.layer.capacity);
    this.mesh.visible = true;
    this.layer.upload.add(this.from * 16, (this.to - this.from + 1) * 16);
    this.from = Infinity;
    this.to = -1;
  }

  reset(): void {
    this.serial = 0;
    for (const t of this.tracks) {
      t.live = -1;
      t.fresh = true;
    }
    this.layer.commit(0);
    this.from = Infinity;
    this.to = -1;
  }

  dispose(): void {
    this.layer.dispose();
  }
}
