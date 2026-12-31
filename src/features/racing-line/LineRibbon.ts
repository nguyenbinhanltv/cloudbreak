import { BufferAttribute, BufferGeometry, Mesh, Vector2, Vector4, type ShaderMaterial } from 'three';
import type { VehicleSpec } from '../../config/VehicleConfig';
import type { RacingLineHelp, Settings } from '../../core/types';
import { createFxMaterial, FRAGMENT_END, FRAGMENT_PARS, trackView, VERTEX_END, VERTEX_PARS } from '../../effects/fx-common';
import { decalHeight } from '../../effects/fx-ground';
import type { RaceManager } from '../../racing/RaceManager';
import { lineOf } from '../../racing/RacingLine';
import type { RoadPath } from '../../world/RoadPath';
import type { Place, SessionFeature } from '../SessionFeatures';

/** Metres of road from one row of the ribbon to the next, and half its width. */
const STEP = 1.5;
const HALF = 0.34;
/** Metres above whatever else is painted on the road. */
const LIFT = 0.02;
/** How much of the car somebody uses who follows the colours: a little less than there is. */
const COMMITMENT = { corner: 0.9, brake: 0.75 };
/** Seconds of driving that the ribbon shows, within these metres. */
const SECONDS = 4.5;
const SHORT = 60;
const LONG = 200;
/** Metres ahead of the car where it begins. */
const BEGINS = 3;
/** Follows a car that has come off the road this far, metres; and one that points this far away from it, as a cosine. */
const ASTRAY = 0.2;

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec3 aRow;   // station, speed that still fits there, side -1 or 1
uniform vec4 uCar;     // station, speed, visibility, metres it is shown
uniform vec2 uHelp;    // 1: only where to brake; the most the colour may say
varying vec2 vAt;      // station, side
varying vec2 vTone;    // 0 fits .. 0.5 lift .. 1 brake; cover

void main() {
  float away = aRow.x - uCar.x;
  float rate = uCar.y / max( aRow.y, 1.0 );
  float tone = min( 0.5 * smoothstep( 0.92, 0.98, rate ) + 0.5 * smoothstep( 0.98, 1.05, rate ), uHelp.y );
  float cover = uCar.z * smoothstep( ${BEGINS.toFixed(1)}, ${(BEGINS + 6).toFixed(1)}, away ) * ( 1.0 - smoothstep( 0.72 * uCar.w, uCar.w, away ) );
  vAt = vec2( aRow.x, aRow.z );
  vTone = vec2( tone, cover * mix( 1.0, smoothstep( 0.05, 0.4, tone ), uHelp.x ) );
  vec3 world = position;
  ${VERTEX_END}
}
`;

// Arrows on the road. Whoever cannot tell the colours apart sees them grow wider and move together where he has to brake.
const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vAt;
varying vec2 vTone;

void main() {
  float q = abs( vAt.y );
  float t = vTone.x;
  float edge = mix( 0.5, 1.0, t );
  float soft = max( 0.1, fwidth( vAt.y ) );
  float wide = 1.0 - smoothstep( edge - soft, edge, q );
  float u = ( vAt.x + q * 0.8 ) / 3.0;
  float grain = fwidth( u );
  float share = mix( 0.5, 0.8, t );
  float saw = fract( u );
  float arrow = smoothstep( 0.0, max( grain, 0.02 ), saw ) * ( 1.0 - smoothstep( share, share + max( grain, 0.02 ), saw ) );
  arrow = mix( arrow, share, clamp( grain * 2.5, 0.0, 1.0 ) );
  vec3 tint = t < 0.5
    ? mix( vec3( 0.03, 0.62, 0.22 ), vec3( 1.0, 0.56, 0.02 ), t * 2.0 )
    : mix( vec3( 1.0, 0.56, 0.02 ), vec3( 1.0, 0.045, 0.02 ), t * 2.0 - 1.0 );
  color = tint * uGlow * 1.15;
  alpha = wide * arrow * vTone.y * mix( 0.5, 0.78, t );
  ${FRAGMENT_END}
}
`;

/**
 * The quick way along the road, painted on it ahead of the car. Its colour compares the speed of the car with the one that
 * still makes the next bends: green fits, yellow means lift, red means brake. One strip for the whole road, built when a race
 * begins with another car than the last; while driving only a few numbers and the part that is drawn change.
 */
export class LineRibbon implements SessionFeature {
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly points: Float32Array;
  private readonly rows: Float32Array;
  private readonly count: number;
  private readonly from: number;
  private readonly path: RoadPath;
  private readonly car = new Vector4();
  private readonly tone = new Vector2(0, 1);
  private help: RacingLineHelp;
  private spec: VehicleSpec | null = null;
  private soak = NaN;
  private shown = 0;
  private cap = 1;

  constructor({ scene, path, effects }: Place, settings: Settings) {
    this.path = path;
    this.help = settings.racingLine;
    this.from = path.sMin + 6;
    this.count = Math.floor((Math.min(path.sMax - 6, path.def.length + 40) - this.from) / STEP) + 1;
    this.points = new Float32Array(this.count * 2 * 3);
    this.rows = new Float32Array(this.count * 2 * 3);
    const index = new Uint16Array((this.count - 1) * 6);
    for (let i = 0; i < this.count - 1; i++) {
      const a = i * 2;
      index.set([a, a + 1, a + 3, a, a + 3, a + 2], i * 6);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.points, 3));
    geometry.setAttribute('aRow', new BufferAttribute(this.rows, 3));
    geometry.setIndex(new BufferAttribute(index, 1));
    // Something to draw while the track loads: only then does the card have the shader ready when the line is first wanted.
    geometry.setDrawRange(0, 6);
    const { uniforms } = effects.shared;
    this.mesh = new Mesh(geometry, createFxMaterial({
      name: 'racing-line', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT, decal: true, side: 2,
      uniforms: { uCar: { value: this.car }, uHelp: { value: this.tone } },
    }));
    this.mesh.name = 'racing-line';
    // On the paint of the road (1), below the marks of the tyres and the ghost (2).
    this.mesh.renderOrder = 1.5;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
    trackView(this.mesh, uniforms);
    scene.add(this.mesh);
  }

  setSettings(settings: Settings): void {
    this.help = settings.racingLine;
  }

  start(race: RaceManager, soak: number): void {
    this.shown = 0;
    this.mesh.visible = false;
    const { spec } = race.player;
    // In the snow mode the road is a playground: there is no quick way through the heaps.
    if (race.hunt || (spec === this.spec && soak === this.soak)) return;
    this.spec = spec;
    this.soak = soak;
    this.lay(spec, soak);
  }

  private lay(spec: VehicleSpec, soak: number): void {
    const { path, points, rows } = this;
    const line = lineOf(path, spec, soak);
    const limits = line.limits(COMMITMENT);
    const at = { x: 0, y: 0, z: 0 };
    for (let i = 0; i < this.count; i++) {
      const s = this.from + i * STEP;
      const middle = line.offsetAt(s);
      const limit = line.read(limits, s);
      for (let side = 0; side < 2; side++) {
        const d = middle + (side ? HALF : -HALF);
        path.toWorld(s, d, at);
        const o = (i * 2 + side) * 3;
        points[o] = at.x;
        points[o + 1] = decalHeight(path, s, d) + LIFT;
        points[o + 2] = at.z;
        rows[o] = s;
        rows[o + 1] = limit;
        rows[o + 2] = side ? 1 : -1;
      }
    }
    const { geometry } = this.mesh;
    geometry.attributes.position.needsUpdate = true;
    geometry.attributes.aRow.needsUpdate = true;
  }

  update(dt: number, race: RaceManager, aside: boolean): void {
    const { mesh, car, tone, help } = this;
    const { telemetry, physics } = race.player;
    const wanted = help !== 'off' && !race.hunt && (race.phase === 'racing' || race.phase === 'countdown') && Math.cos(physics.roadAngle) > ASTRAY;
    this.shown = Math.min(1, Math.max(0, this.shown + (wanted ? 3 : -5) * dt));
    mesh.visible = this.shown > 0 && !aside;
    if (!mesh.visible) return;
    // A slide holds more than plain grip, and whoever slides has done his braking: no red then.
    this.cap += ((telemetry.drifting ? 0.5 : 1) - this.cap) * (1 - Math.exp(-6 * dt));
    const reach = Math.min(LONG, Math.max(SHORT, telemetry.speed * SECONDS));
    // On a road that has got wet the speeds painted on it are too high: the car counts as that much faster.
    car.set(telemetry.s + telemetry.spec.dims.length / 2, telemetry.speed / (race.weather?.paceOf(race.player) ?? 1), this.shown, reach);
    tone.set(help === 'brake' ? 1 : 0, this.cap);
    const first = Math.min(this.count - 2, Math.max(0, Math.floor((car.x + BEGINS - this.from) / STEP)));
    const last = Math.min(this.count - 1, first + Math.ceil(reach / STEP));
    mesh.geometry.setDrawRange(first * 6, (last - first) * 6);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
