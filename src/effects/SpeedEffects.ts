import { MathUtils, Vector3, Vector4, type Mesh, type Object3D, type PerspectiveCamera } from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { VehicleTelemetry } from '../core/types';
import { FEATURE_FLAGS } from '../features/flags';
import type { RoadPath } from '../world/RoadPath';
import { DebrisSystem } from './fx-debris';
import {
  FRAGMENT_END,
  FRAGMENT_PARS,
  GOLD,
  InstancedLayer,
  QUAD,
  STREAK_PARS,
  VERTEX_END,
  VERTEX_PARS,
  approach,
  createFxMaterial,
  mix,
  smoothstep,
  type FxUniforms,
} from './fx-common';

/** Region around the camera that rain and motes fill; they wrap round at its faces. */
const RAIN_BOX = [22, 13, 22] as const;
const MOTE_BOX = [15, 7, 15] as const;
/** Length of the tunnel of air streaks. */
const TUNNEL = 18;

const VERTEX = /* glsl */ `
${VERTEX_PARS}
${STREAK_PARS}
attribute vec4 iSeed;     // three random numbers, kind: 0 air streak, 1 mote, 2 rain
uniform vec3 uForward;    // camera
uniform vec3 uVelocity;   // camera, m/s
uniform vec3 uTravel;     // direction of travel, smoothed
uniform float uDistance;  // metres travelled, wrapped
uniform vec3 uFall;       // rain velocity
uniform vec3 uRainShift;  // how far rain has fallen, wrapped
uniform vec3 uMoteShift;
uniform vec4 uAmount;     // air streaks, warmth of the streaks, motes, rain or snow
uniform float uFlakes;    // 1: what falls is snow
uniform float uGust;      // a car that passes close: -1 on the left .. 1 on the right
varying vec2 vQ;
varying vec3 vClip;
varying vec3 vLight;      // sun, sky, strength
flat varying vec2 vKind;  // kind (3 snow), warmth
varying float vGust;

vec3 wrapped( vec3 seed, vec3 box, vec3 shift, vec3 centre ) {
  return centre - box * 0.5 + mod( seed * box + shift - centre, box );
}

void main() {
  float kind = iSeed.w;
  vec3 centre;
  vec3 halfAxis;
  float radius;
  float strength;
  float sun = 1.0;
  vGust = 0.0;
  if ( kind < 0.5 ) {
    // Streaks stand still in the world while the camera rushes past them, always off to the side.
    float at = iSeed.z * ${TUNNEL}.0 - uDistance;
    float lap = floor( at / ${TUNNEL}.0 );
    float along = at - lap * ${TUNNEL}.0;
    vec2 r = fract( sin( vec2( iSeed.x + lap * 0.37, iSeed.y + lap * 0.73 ) * vec2( 127.1, 311.7 ) ) * 43758.5453 );
    float angle = r.x * PI2;
    vec3 side = normalize( cross( uTravel, vec3( 0.0, 1.0, 0.0 ) ) );
    vec3 up = cross( side, uTravel );
    centre = cameraPosition + uTravel * ( along - 3.0 ) + ( side * cos( angle ) * 1.25 + up * sin( angle ) ) * mix( 2.5, 6.5, r.y );
    halfAxis = uTravel * length( uVelocity ) * mix( 0.012, 0.026, r.x );
    radius = mix( 0.0055, 0.013, r.y ) * ( 1.0 + uAmount.y * 0.35 );
    vGust = abs( uGust ) * smoothstep( 0.15, 0.7, cos( angle ) * sign( uGust ) );
    halfAxis *= 1.0 + 0.8 * vGust;
    radius *= 1.0 + 0.9 * vGust;
    strength = ( uAmount.x + 1.5 * vGust ) * mix( 0.45, 1.0, r.x ) * ( 1.0 - smoothstep( 9.0, ${TUNNEL}.0, along ) );
  } else if ( kind < 1.5 ) {
    vec3 box = vec3( ${MOTE_BOX.map((v) => v.toFixed(1)).join(', ')} );
    vec3 sway = 0.25 * sin( uTime * vec3( 0.7, 0.5, 0.6 ) * ( 0.6 + iSeed.x ) + iSeed.yzx * 40.0 );
    centre = wrapped( iSeed.xyz, box, uMoteShift, cameraPosition + uForward * 6.5 ) + sway;
    halfAxis = - uVelocity / 220.0;
    radius = mix( 0.0028, 0.0075, iSeed.x * iSeed.x );
    float into = pow( max( dot( normalize( centre - cameraPosition ), uSunDir ), 0.0 ), 4.0 );
    sun = sunVisibility( centre );
    // Its light is spread over the length of the streak.
    strength = uAmount.z * ( 0.16 + 1.5 * into ) * sun / ( 1.0 + length( halfAxis ) / ( radius * 9.0 ) );
  } else {
    vec3 box = vec3( ${RAIN_BOX.map((v) => v.toFixed(1)).join(', ')} );
    centre = wrapped( iSeed.xyz, box, uRainShift, cameraPosition + uForward * 8.5 );
    halfAxis = ( uFall - uVelocity ) / 120.0;
    if ( uFlakes > 0.5 ) {
      // Flakes sail to and fro, and only a few of them are large.
      centre += 0.45 * sin( uTime * vec3( 1.1, 0.7, 0.9 ) * ( 0.5 + iSeed.x ) + iSeed.yzx * 40.0 );
      radius = mix( 0.008, 0.024, iSeed.y * iSeed.y );
      sun = 0.35 + 0.65 * sunVisibility( centre );
      strength = uAmount.w * mix( 0.55, 1.0, iSeed.z ) * ( 1.0 - smoothstep( 13.0, 18.5, distance( centre, cameraPosition ) ) );
    } else {
    radius = mix( 0.003, 0.0058, iSeed.y );
    float into = pow( max( dot( normalize( centre - cameraPosition ), uSunDir ), 0.0 ), 6.0 );
    sun = 0.12 + 1.6 * into;
    strength = uAmount.w * step( iSeed.x, 0.25 + uAmount.w ) * mix( 0.5, 1.0, iSeed.z );
    }
  }
  float dim;
  float dist;
  vec3 world = streakVertex( centre, halfAxis, radius, position.xy, dim, dist );
  // Rain right in front of the lens would draw long lines across the car.
  strength *= dim * ( kind < 1.5 ? smoothstep( 0.4, 1.6, dist ) : smoothstep( 1.2, 4.0, dist ) );
  if ( strength < 0.0005 ) world = centre;
  vQ = position.xy;
  vLight = vec3( sun, 1.0, strength );
  vKind = vec2( kind > 1.5 && uFlakes > 0.5 ? 3.0 : kind, uAmount.y );
  ${VERTEX_END}
  vClip = gl_Position.xyw;
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vQ;
varying vec3 vClip;
varying vec3 vLight;
flat varying vec2 vKind;
varying float vGust;

void main() {
  float across = max( 0.0, exp( - vQ.y * vQ.y * 4.0 ) - 0.018 );
  float ends = 1.0 - vQ.x * vQ.x;
  if ( vKind.x < 0.5 ) {
    // Only ever near the edges of the picture: the road and the rivals stay clear.
    vec2 ndc = vClip.xy / vClip.z;
    // The lower middle belongs to the car and its lane.
    float rim = smoothstep( 0.72 - 0.3 * vGust, 1.12 - 0.3 * vGust, length( ndc * vec2( 0.95, ndc.y < 0.0 ? 0.66 : 0.88 ) ) );
    vec3 plain = uSkyLight * 4.0 + uSunLight * 1.5;
    vec3 gold = vec3( ${GOLD.join(', ')} ) * 3.0 * uGlow;
    light = mix( plain, gold, vKind.y ) * vLight.z * rim * across * ends * ends;
  } else if ( vKind.x < 1.5 ) {
    light = uSunLight * vec3( 1.0, 0.92, 0.74 ) * vLight.z * across * ends * 2.2;
  } else if ( vKind.x > 2.5 ) {
    color = 0.85 * ( uSkyLight * 1.5 + uSunLight * vLight.x );
    alpha = min( 1.0, vLight.z * across * ends * 1.3 );
  } else {
    color = uSkyLight * 2.6 + uSunLight * vLight.x;
    alpha = vLight.z * across * ends;
  }
  ${FRAGMENT_END}
}
`;

export interface SpeedFrame {
  camera: PerspectiveCamera;
  cameraVelocity: Vector3;
  vehicles: readonly VehicleTelemetry[];
  player: VehicleTelemetry;
  /** Player's boost, 0..3, smoothed. */
  boost: number;
  /** 0..1 the wake of another car: its air rushes past, however fast the player is. */
  rush: number;
  /** A car that passes close: -1 on the left .. 1 on the right, 0 none. */
  gust: number;
  rain: number;
  /** Snowflakes in the air, 0..1. It never rains at the same time. */
  snow: number;
  /** 0..1 how hard it is blown. */
  gale: number;
  canopy: number;
  reducedMotion: boolean;
}

/** What the air does around the camera: speed streaks, rain, floating motes, leaves. */
export class SpeedEffects {
  readonly debris: DebrisSystem;
  readonly mesh: Mesh;
  windX = 0;
  windZ = 0;

  private readonly air: InstancedLayer;
  private readonly steady: number;
  private readonly drops: number;
  private readonly forward = new Vector3();
  private readonly travel = new Vector3(0, 0, -1);
  private readonly fall = new Vector3();
  private readonly rainShift = new Vector3();
  private readonly moteShift = new Vector3();
  private readonly amount = new Vector4();
  private readonly velocity = new Vector3();
  private readonly distance = { value: 0 };
  private readonly flakes = { value: 0 };
  private readonly gust = { value: 0 };

  constructor(o: { parent: Object3D; path: RoadPath; quality: GraphicsPreset; uniforms: FxUniforms }) {
    const k = o.quality.particles;
    const streaks = Math.round(110 * Math.min(1.15, 0.45 + 0.55 * k));
    const motes = Math.round(130 * k);
    this.steady = streaks + motes;
    this.drops = Math.round(950 * k);
    this.air = new InstancedLayer({
      name: 'fx-air',
      capacity: this.steady + this.drops,
      layout: { iSeed: 4 },
      shape: QUAD,
      material: createFxMaterial({
        name: 'fx-air',
        shared: o.uniforms,
        vertex: VERTEX,
        fragment: FRAGMENT,
        uniforms: {
          uForward: { value: this.forward },
          uVelocity: { value: this.velocity },
          uTravel: { value: this.travel },
          uDistance: this.distance,
          uFall: { value: this.fall },
          uRainShift: { value: this.rainShift },
          uMoteShift: { value: this.moteShift },
          uAmount: { value: this.amount },
          uFlakes: this.flakes,
          uGust: this.gust,
        },
      }),
      order: 15,
    });
    this.mesh = this.air.mesh;
    const data = this.air.data;
    for (let i = 0; i < this.air.capacity; i++) {
      data[i * 4] = Math.random();
      data[i * 4 + 1] = Math.random();
      data[i * 4 + 2] = Math.random();
      data[i * 4 + 3] = i < streaks ? 0 : i < this.steady ? 1 : 2;
    }
    const paper = FEATURE_FLAGS.F19_FINISH && o.quality.level !== 'low' ? Math.round(260 * Math.min(1, k)) : 0;
    this.debris = new DebrisSystem(o.path, 420 * k, 70 * k, o.uniforms, paper);
    o.parent.add(this.mesh, this.debris.mesh);
  }

  update(dt: number, f: SpeedFrame): void {
    // A camera that stands by the road sees no streaks, however fast the car is.
    const speed = Math.min(f.player.speed, f.cameraVelocity.length());
    const calm = f.reducedMotion;
    f.camera.getWorldDirection(this.forward);
    this.velocity.copy(f.cameraVelocity);
    // Streaks follow the way the car moves, and turn smoothly with it.
    if (speed > 3) {
      const k = approach(7, dt);
      const v = f.player.velocity;
      const l = 1 / f.player.speed;
      this.travel.set(mix(this.travel.x, v.x * l, k), mix(this.travel.y, v.y * l, k), mix(this.travel.z, v.z * l, k)).normalize();
      // Looking back at the car (replays, intro) the tunnel would point at the lens.
      if (this.travel.lengthSq() < 0.5) this.travel.set(0, 0, -1);
    }
    this.distance.value = (this.distance.value + speed * dt) % (TUNNEL * 512);
    const falling = Math.max(f.rain, f.snow);
    this.flakes.value = f.snow > 0 ? 1 : 0;
    const blown = 1.1 + 2.7 * f.gale;
    if (f.snow > 0) this.fall.set(this.windX * blown, -1.5, this.windZ * blown);
    else this.fall.set(this.windX * 1.6, -9.2, this.windZ * 1.6);
    for (let i = 0; i < 3; i++) {
      const fall = this.rainShift.getComponent(i) + this.fall.getComponent(i) * dt;
      this.rainShift.setComponent(i, MathUtils.euclideanModulo(fall, RAIN_BOX[i]));
    }
    this.moteShift.set(
      MathUtils.euclideanModulo(this.moteShift.x + this.windX * 0.35 * dt, MOTE_BOX[0]),
      MathUtils.euclideanModulo(this.moteShift.y - 0.06 * dt, MOTE_BOX[1]),
      MathUtils.euclideanModulo(this.moteShift.z + this.windZ * 0.35 * dt, MOTE_BOX[2]),
    );

    // 190 km/h is 52.8 m/s.
    const fast = smoothstep(51, 72, speed);
    const third = smoothstep(2.1, 3, f.boost);
    const streaks = calm ? 0 : Math.max(fast * (0.85 + 0.1 * Math.min(2, f.boost)), third * 1.1 * smoothstep(30, 55, speed), f.rush * 0.75 * smoothstep(25, 45, speed));
    const motes = calm ? 0 : (0.3 + 0.5 * f.canopy) * (1 - 0.65 * smoothstep(15, 60, speed)) * (1 - Math.min(1, falling * 2));
    this.amount.set(streaks, third * 0.92 + 0.3 * smoothstep(1, 2, f.boost), motes, falling);

    this.gust.value = calm ? 0 : f.gust;

    this.air.mesh.visible = streaks > 0.001 || Math.abs(this.gust.value) > 0.001 || motes > 0.001 || falling > 0.001;
    this.air.mesh.geometry.instanceCount = falling > 0.001 ? this.air.capacity : this.steady;

    this.debris.windX = this.windX;
    this.debris.windZ = this.windZ;
    this.debris.update(dt, f.camera, f.player, f.vehicles, f.canopy * (1 - 0.9 * f.snow), !calm);
  }

  reset(): void {
    this.debris.reset();
    this.distance.value = 0;
  }

  dispose(): void {
    this.air.dispose();
    this.debris.dispose();
  }
}
