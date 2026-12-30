import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { createRandom } from '../road/noise';
import type { Batch } from './batch';
import type { Asset } from './library';

/** Colours of light: bulb, neon tube, shrine and warning lamp, street lamp. */
export const WARM = [1, 0.62, 0.26] as const;
export const TUBE = [0.78, 0.95, 1] as const;
export const RED = [1, 0.13, 0.05] as const;
export const SODIUM = [1, 0.5, 0.14] as const;

/** The same colours for lamps that come with a model file. */
const COLORS = { warm: WARM, tube: TUBE, red: RED, sodium: SODIUM } as const;
type Shipped = readonly [x: number, y: number, z: number, color: keyof typeof COLORS, size: number];

/** A lamp in the coordinates of its model. */
export type LampSpec = readonly [
  x: number,
  y: number,
  z: number,
  color: readonly [number, number, number],
  /** Radius of the halo in metres. */
  size: number,
  /** 0 steady (default), 1 slow blinking of a mast, 2 sweep of a lighthouse. */
  flash?: number,
];

const GANTRY: readonly LampSpec[] = [[-7.4, 8.1, 1.14, WARM, 0.75], [-4.4, 8.5, 1.14, WARM, 0.75], [4.4, 8.5, 1.14, WARM, 0.75], [7.4, 8.1, 1.14, WARM, 0.75]];

/** Lamps of the models that every place may use. */
const LAMPS: Readonly<Record<string, readonly LampSpec[]>> = {
  pole_c: [[-1.42, 7.5, 0, SODIUM, 1.5]],
  gantry_start: GANTRY,
  gantry_finish: GANTRY,
  stall: [[-1.9, 2.2, 0.35, WARM, 0.85], [1.7, 2.2, 0.2, TUBE, 0.7]],
  shrine: [[0, 1.45, 0.5, RED, 0.6]],
};

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aColor;
/** x = radius of the halo in metres, y = 0 steady, 1 slow red blinking, 2 sweep of a lighthouse. */
attribute vec2 aKind;
uniform float uPixels;
uniform float uTime;
uniform float uLamp;
varying vec3 vGlow;
void main() {
  vec4 mvPosition = modelViewMatrix * vec4( position, 1.0 );
  gl_Position = projectionMatrix * mvPosition;
  float size = 2.0 * aKind.x * uPixels / max( 1.0, - mvPosition.z );
  float drawn = clamp( size, 3.0, 90.0 );
  gl_PointSize = drawn;
  float pulse = 1.0;
  if ( aKind.y > 1.5 ) pulse = 0.12 + 2.6 * pow( 0.5 + 0.5 * sin( uTime * 1.3 ), 14.0 );
  else if ( aKind.y > 0.5 ) pulse = smoothstep( - 0.2, 0.3, sin( uTime * 2.2 ) );
  // Too small for a halo: a spark whose light shrinks slowly with distance.
  vGlow = aColor * pulse * uLamp * 1.6 * pow( min( 1.0, size / drawn ), 0.4 );
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
varying vec3 vGlow;
void main() {
  float d = length( gl_PointCoord - 0.5 ) * 2.0;
  if ( d >= 1.0 ) discard;
  float light = 1.0 - d;
  gl_FragColor = vec4( vGlow * ( light * light * 0.45 + 1.6 * smoothstep( 0.30, 0.0, d ) ), 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Lamps, lit windows and beacons at night: one draw call of soft points, nothing by day. */
export class Lamps {
  points: Points | null = null;
  private readonly position: number[] = [];
  private readonly color: number[] = [];
  private readonly kind: number[] = [];
  private readonly single: [p: Vector3, color: readonly [number, number, number], size: number, flash: number][] = [];
  private readonly uniforms = { ...UniformsUtils.clone(UniformsLib.fog), uPixels: { value: 900 }, uTime: { value: 0 }, uLamp: { value: 1 } };

  constructor(private readonly own: Readonly<Record<string, readonly LampSpec[] | 'windows'>> = {}) {}

  /** Lamps of a model: from the plan, from its file (`lamps` in the extras), or from the list above. Empty for one that has none. */
  of({ name, extras }: Asset): readonly LampSpec[] {
    const model = name.split('|')[0];
    const found = this.own[model] ?? (extras.lamps as Shipped[] | undefined)?.map(([x, y, z, color, size]): LampSpec => [x, y, z, COLORS[color], size]) ?? LAMPS[model];
    return !found || found === 'windows' ? [] : found;
  }

  /** A lamp that belongs to no model. `size` is the radius of its halo in metres, `flash` as in `LampSpec`. */
  add(p: Vector3, color: readonly [number, number, number], size: number, flash = 0): void {
    this.single.push([p.clone(), color, size, flash]);
  }

  private push(p: Vector3, color: readonly [number, number, number], size: number, flash = 0): void {
    this.position.push(p.x, p.y, p.z);
    this.color.push(...color);
    this.kind.push(size, flash);
  }

  /** The lamps of everything that stands in a batch; houses get a light behind some of their windows. */
  collect(batch: Batch): void {
    const random = createRandom(77);
    const p = new Vector3();
    batch.forEach((asset, matrix) => {
      for (const [x, y, z, color, size, flash] of this.of(asset)) this.push(p.set(x, y, z).applyMatrix4(matrix), color, size, flash);
      if (this.own[asset.name.split('|')[0]] !== 'windows' && !asset.extras.windows) return;
      const { min, max } = asset.box;
      for (let y = 2.1; y < max.y - 1.6; y += 3.3) {
        if (random() < 0.42) continue;
        p.set(min.x + (max.x - min.x) * (0.25 + 0.5 * random()), y, max.z + 0.2).applyMatrix4(matrix);
        this.push(p, random() < 0.7 ? WARM : TUBE, 0.75 + 0.5 * random());
      }
    });
  }

  build(): Points | null {
    for (const lamp of this.single) this.push(...lamp);
    this.single.length = 0;
    if (!this.position.length) return null;
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('aColor', new BufferAttribute(new Float32Array(this.color), 3));
    g.setAttribute('aKind', new BufferAttribute(new Float32Array(this.kind), 2));
    const material = new ShaderMaterial({
      name: 'landmark-lamps',
      defines: { AIR_ADDITIVE: '' },
      uniforms: this.uniforms,
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: true,
    });
    this.points = new Points(g, material);
    this.points.name = 'landmark-lamps';
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    this.points.visible = false;
    this.position.length = this.color.length = this.kind.length = 0;
    return this.points;
  }

  update(night: boolean, time: number, lamp: number, pixels: number): void {
    if (!this.points) return;
    this.points.visible = night;
    this.uniforms.uTime.value = time;
    this.uniforms.uLamp.value = lamp;
    this.uniforms.uPixels.value = pixels;
  }

  dispose(): void {
    this.points?.removeFromParent();
    this.points?.geometry.dispose();
    (this.points?.material as ShaderMaterial | undefined)?.dispose();
  }
}

