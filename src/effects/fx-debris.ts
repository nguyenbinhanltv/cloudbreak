import { CustomBlending, OneFactor, ZeroFactor, type Mesh, type PerspectiveCamera } from 'three';
import type { VehicleTelemetry } from '../core/types';
import type { RoadCoord, RoadPath } from '../world/RoadPath';
import { LEAF_TILES, SCRAP_TILES, STONE_TILES } from './fx-atlas';
import { FRAGMENT_PARS, InstancedLayer, VERTEX_END, VERTEX_PARS, clamp, createFxMaterial, mix, type FxUniforms } from './fx-common';

/** A quad folded along the middle, like a leaf along its rib. */
const FOLDED = {
  position: [-1, -1, 0.22, 0, -1, 0, 1, -1, 0.22, -1, 1, 0.22, 0, 1, 0, 1, 1, 0.22],
  index: [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4],
};

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iPos;   // centre, half length
attribute vec4 iTurn;  // orientation
attribute vec4 iLook;  // tile, dryness, brightness, 1 for stones, -1 for coloured paper
varying vec2 vQ;
varying vec3 vWorld;
varying float vSun;
flat varying vec4 vLook;

void main() {
  vec3 corner = position * iPos.w;
  vec3 world;
  if ( iLook.w > 0.5 ) {
    // Stones are round enough to face the camera; only their picture spins.
    float c = cos( iTurn.w );
    float s = sin( iTurn.w );
    vec2 q = mat2( c, s, - s, c ) * corner.xy;
    vec4 view = viewMatrix * vec4( iPos.xyz, 1.0 );
    view.xy += q;
    world = ( inverse( viewMatrix ) * view ).xyz;
  } else {
    vec3 t = 2.0 * cross( iTurn.xyz, corner );
    world = iPos.xyz + corner + iTurn.w * t + cross( iTurn.xyz, t );
  }
  vQ = position.xy * 0.5 + 0.5;
  vWorld = world;
  vLook = iLook;
  vSun = sunVisibility( iPos.xyz + vec3( 0.0, 0.03, 0.0 ) );
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
uniform vec3 uSunDir;
varying vec2 vQ;
varying vec3 vWorld;
varying float vSun;
flat varying vec4 vLook;

// Colours of the flags along the road: red, gold, cream, blue, pink.
vec3 dye( float n ) {
  return n < 0.5 ? vec3( 0.62, 0.045, 0.03 ) : n < 1.5 ? vec3( 0.86, 0.5, 0.04 ) : n < 2.5 ? vec3( 0.84, 0.78, 0.62 ) : n < 3.5 ? vec3( 0.05, 0.24, 0.46 ) : vec3( 0.72, 0.17, 0.27 );
}

void main() {
  if ( vLook.w < - 0.5 ) {
    vec3 n = normalize( cross( dFdx( vWorld ), dFdy( vWorld ) ) );
    vec3 view = normalize( cameraPosition - vWorld );
    float facing = dot( n, uSunDir ) * sign( dot( n, view ) );
    // Thin paper: a third of the light comes through.
    color = dye( vLook.y ) * ( uSunLight * vSun * ( facing > 0.0 ? facing : - 0.35 * facing ) + uSkyLight * ( 0.7 + 0.3 * abs( n.y ) ) + uGroundLight * 0.5 );
    color += uSunLight * vSun * pow( abs( dot( n, normalize( uSunDir + view ) ) ), 30.0 ) * 0.25;
    #include <logdepthbuf_fragment>
    gl_FragColor = vec4( color, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    return;
  }
  float row = floor( vLook.x / 8.0 );
  vec2 cell = vec2( vLook.x - row * 8.0, 6.0 + row );
  vec4 t = texture2D( uAtlas, ( cell + clamp( vQ, 0.01, 0.99 ) ) * 0.125 );
  float cover = clamp( ( t.a - 0.5 ) / max( fwidth( t.a ), 1e-3 ) + 0.5, 0.0, 1.0 );
  if ( cover < 0.05 ) discard;

  vec3 n = normalize( cross( dFdx( vWorld ), dFdy( vWorld ) ) );
  vec3 view = normalize( cameraPosition - vWorld );
  if ( vLook.w > 0.5 ) {
    vec3 albedo = vec3( 0.21, 0.2, 0.185 ) * t.r * vLook.z;
    color = albedo * ( uSunLight * vSun * ( 0.25 + 0.75 * t.r ) + uSkyLight + uGroundLight );
  } else {
    float dry = clamp( vLook.y + ( t.b - 0.35 ) * 0.55, 0.0, 1.0 );
    vec3 albedo = dry < 0.55 ? mix( vec3( 0.1, 0.19, 0.03 ), vec3( 0.58, 0.39, 0.05 ), dry / 0.55 ) : mix( vec3( 0.58, 0.39, 0.05 ), vec3( 0.32, 0.15, 0.06 ), ( dry - 0.55 ) / 0.45 );
    albedo *= t.r * vLook.z;
    float facing = dot( n, uSunDir ) * sign( dot( n, view ) );
    // Light on the visible face, or shining through from behind.
    vec3 sun = facing > 0.0 ? vec3( facing ) : vec3( 1.5, 1.35, 0.5 ) * ( - facing ) * t.g * 0.85;
    color = albedo * ( uSunLight * sun * vSun + uSkyLight * ( 0.65 + 0.35 * abs( n.y ) ) + uGroundLight * 0.5 );
    // Wet cuticle.
    vec3 h = normalize( uSunDir + view );
    color += uSunLight * vSun * pow( abs( dot( n, h ) ), 42.0 ) * 0.12 * step( 0.0, facing ) * ( 1.0 - dry * 0.7 );
  }
  #include <logdepthbuf_fragment>
  gl_FragColor = vec4( color, cover );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

const S = 18;
const [X, Y, Z, VX, VY, VZ, QX, QY, QZ, QW, WX, WY, WZ, SIZE, TILE, DRY, STATION, STATE] = Array.from({ length: S }, (_, i) => i);
/** STATE: what a piece is doing. Stones count down from their life in seconds instead. */
const GONE = 0;
const RESTING = 1;
const FLYING = 2;

/** Sheets of coloured paper fall slowly, and lie for some seconds before they shrink away. */
const PAPER_LASTS = 7;
const DYES = 5;

/** Car width and length that push the air around. */
const HALF_WIDTH = 0.95;

/**
 * Leaves and scraps on the road under the trees, and stones thrown by tyres. Leaves lie still, tumble across in the
 * wind, and get pulled up into the wake of every car that passes.
 */
export class DebrisSystem {
  readonly mesh: Mesh;
  windX = 0;
  windZ = 0;
  drawn = 0;

  private readonly layer: InstancedLayer;
  private readonly leaves: number;
  private readonly stones: number;
  private readonly p: Float32Array;
  private nextStone = 0;
  private nextSheet = 0;
  /** Sheets that have not gone yet, so that nobody looks for them in all the time without. */
  private paperLeft = 0;
  private readonly coord: RoadCoord = { s: 0, d: 0 };
  private readonly point = { x: 0, y: 0, z: 0 };
  private time = 0;

  constructor(
    private readonly path: RoadPath,
    leaves: number,
    stones: number,
    uniforms: FxUniforms,
    /** How many sheets of coloured paper can be in the air. */
    readonly paper = 0,
  ) {
    this.leaves = Math.round(leaves);
    this.stones = Math.max(8, Math.round(stones));
    this.p = new Float32Array((this.leaves + this.stones + paper) * S);
    const material = createFxMaterial({ name: 'fx-debris', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT, side: 2, solid: true });
    material.alphaToCoverage = true;
    // The alpha only chooses the samples. Where the picture is drawn straight to the canvas, a photo would get holes from it.
    material.blending = CustomBlending;
    material.blendSrc = OneFactor;
    material.blendDst = ZeroFactor;
    material.blendSrcAlpha = ZeroFactor;
    material.blendDstAlpha = OneFactor;
    this.layer = new InstancedLayer({
      name: 'fx-debris',
      capacity: this.leaves + this.stones + paper,
      layout: { iPos: 4, iTurn: 4, iLook: 4 },
      shape: FOLDED,
      material,
      order: 1,
    });
    this.mesh = this.layer.mesh;
    this.reset();
  }

  /** Throws one stone. */
  stone(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, s: number): void {
    const o = (this.leaves + this.nextStone) * S;
    this.nextStone = (this.nextStone + 1) % this.stones;
    const p = this.p;
    p[o + X] = x;
    p[o + Y] = y;
    p[o + Z] = z;
    p[o + VX] = vx;
    p[o + VY] = vy;
    p[o + VZ] = vz;
    p[o + QW] = Math.random() * 6;
    p[o + WX] = (Math.random() - 0.5) * 40;
    p[o + SIZE] = size;
    p[o + TILE] = LEAF_TILES + SCRAP_TILES + Math.floor(Math.random() * STONE_TILES);
    p[o + DRY] = 0.7 + Math.random() * 0.6;
    p[o + STATION] = s;
    p[o + STATE] = 1.1;
  }

  /** Throws one sheet of coloured paper up. */
  sheet(x: number, y: number, z: number, vx: number, vy: number, vz: number, s: number): void {
    if (!this.paper) return;
    const o = (this.leaves + this.stones + this.nextSheet) * S;
    this.nextSheet = (this.nextSheet + 1) % this.paper;
    const p = this.p;
    p[o + X] = x;
    p[o + Y] = y;
    p[o + Z] = z;
    p[o + VX] = vx;
    p[o + VY] = vy;
    p[o + VZ] = vz;
    const half = Math.random() * Math.PI;
    p[o + QX] = Math.sin(half) * 0.6;
    p[o + QY] = Math.sin(half) * 0.8;
    p[o + QZ] = 0;
    p[o + QW] = Math.cos(half);
    p[o + WX] = (Math.random() - 0.5) * 22;
    p[o + WY] = (Math.random() - 0.5) * 22;
    p[o + WZ] = (Math.random() - 0.5) * 22;
    p[o + SIZE] = mix(0.055, 0.12, Math.random());
    p[o + DRY] = Math.floor(Math.random() * DYES);
    p[o + STATION] = s;
    p[o + STATE] = PAPER_LASTS * mix(0.7, 1, Math.random());
    this.paperLeft = PAPER_LASTS;
  }

  private updateSheet(o: number, dt: number): void {
    const p = this.p;
    p[o + STATE] -= dt;
    const air = 1 - Math.exp(-2.2 * dt);
    const flutter = Math.sin(this.time * 7.3 + p[o + SIZE] * 2100);
    p[o + VX] += (this.windX + flutter * 1.1 - p[o + VX]) * air;
    p[o + VZ] += (this.windZ + flutter * 0.9 - p[o + VZ]) * air;
    p[o + VY] += (-1.5 + flutter * 0.5 - p[o + VY]) * air;
    const q = this.path.project(p[o + X], p[o + Z], p[o + STATION], this.coord);
    p[o + STATION] = q.s;
    const floor = this.path.surfaceY(q.s, q.d) + 0.015;
    if (p[o + Y] + p[o + VY] * dt <= floor) {
      if (p[o + Y] > floor) this.flatten(o);
      p[o + Y] = floor;
      return;
    }
    p[o + X] += p[o + VX] * dt;
    p[o + Y] += p[o + VY] * dt;
    p[o + Z] += p[o + VZ] * dt;
    this.spin(o, dt);
  }

  /** `cover` is the canopy over the road; `lively` false (reduced motion) clears the road of loose things. */
  update(dt: number, camera: PerspectiveCamera, player: VehicleTelemetry, vehicles: readonly VehicleTelemetry[], cover: number, lively: boolean): void {
    this.time += dt;
    const out = this.layer.data;
    let count = 0;
    if (lively) {
      // Leaves are dealt out on the side of the car that the camera looks to.
      const back = camera.matrixWorld.elements;
      const heading = this.path.lookup(this.path.heading, player.s);
      const ahead = back[8] * Math.sin(heading) + back[10] * Math.cos(heading) >= 0 ? 1 : -1;
      for (let i = 0; i < this.leaves; i++) {
        this.updateLeaf(i * S, dt, player, vehicles, cover, ahead);
        if (this.p[i * S + STATE] !== GONE) this.write(out, count++, i * S, 0, 1);
      }
    }
    for (let i = this.leaves; i < this.leaves + this.stones; i++) {
      const o = i * S;
      if (this.p[o + STATE] <= 0) continue;
      this.updateStone(o, dt);
      if (this.p[o + STATE] > 0) this.write(out, count++, o, 1, clamp(this.p[o + STATE] * 8, 0, 1));
    }
    if (this.paperLeft > 0) {
      this.paperLeft -= dt;
      for (let i = this.leaves + this.stones; i < this.leaves + this.stones + this.paper; i++) {
        const o = i * S;
        if (this.p[o + STATE] <= 0) continue;
        this.updateSheet(o, dt);
        if (this.p[o + STATE] > 0) this.write(out, count++, o, -1, clamp(this.p[o + STATE] * 2, 0, 1));
      }
    }
    this.drawn = count;
    this.layer.commit(count);
  }

  private write(out: Float32Array, index: number, o: number, stone: number, scale: number): void {
    const p = this.p;
    const w = index * 12;
    out[w] = p[o + X];
    out[w + 1] = p[o + Y];
    out[w + 2] = p[o + Z];
    out[w + 3] = p[o + SIZE] * scale;
    out[w + 4] = p[o + QX];
    out[w + 5] = p[o + QY];
    out[w + 6] = p[o + QZ];
    out[w + 7] = p[o + QW];
    out[w + 8] = p[o + TILE];
    out[w + 9] = stone > 0 ? 0 : p[o + DRY];
    out[w + 10] = stone > 0 ? p[o + DRY] : 1;
    out[w + 11] = stone;
  }

  private updateStone(o: number, dt: number): void {
    const p = this.p;
    p[o + STATE] -= dt;
    p[o + VY] -= 9.8 * dt;
    p[o + X] += p[o + VX] * dt;
    p[o + Y] += p[o + VY] * dt;
    p[o + Z] += p[o + VZ] * dt;
    p[o + QW] += p[o + WX] * dt;
    const q = this.path.project(p[o + X], p[o + Z], p[o + STATION], this.coord);
    p[o + STATION] = q.s;
    const floor = this.path.surfaceY(q.s, q.d) + p[o + SIZE] * 0.7;
    if (p[o + Y] < floor) {
      p[o + Y] = floor;
      p[o + VY] = Math.abs(p[o + VY]) * 0.38;
      p[o + VX] *= 0.66;
      p[o + VZ] *= 0.66;
      p[o + WX] *= 0.7;
    }
  }

  /** Puts a leaf somewhere on the road ahead of the player. */
  private place(o: number, player: VehicleTelemetry, cover: number, ahead: number, anywhere: boolean): void {
    const p = this.p;
    const s = player.s + ahead * (anywhere ? mix(-6, 120, Math.random()) : mix(70, 130, Math.random()));
    p[o + STATION] = s;
    if (Math.random() > cover) {
      // An empty place takes its turn like a leaf, so the road is as leafy as the trees above it.
      p[o + STATE] = GONE;
      return;
    }
    const half = this.path.lookup(this.path.halfRight, s) + this.path.def.shoulder;
    // More of them gather along the edges, where cars have swept them.
    const r = Math.random() * 2 - 1;
    const d = Math.sign(r) * Math.pow(Math.abs(r), 0.72) * half;
    this.path.toWorld(s, d, this.point);
    const falling = Math.random() < 0.22;
    p[o + X] = this.point.x;
    p[o + Z] = this.point.z;
    p[o + Y] = this.path.surfaceY(s, d) + (falling ? 0.5 + Math.random() * 5 : 0.012);
    p[o + VX] = p[o + VY] = p[o + VZ] = 0;
    // Lying flat, turned any way, with a slight tilt.
    const yaw = Math.random() * Math.PI;
    const tilt = Math.PI / 4 + (Math.random() - 0.5) * 0.16;
    p[o + QX] = -Math.sin(tilt) * Math.cos(yaw);
    p[o + QY] = Math.cos(tilt) * Math.sin(yaw);
    p[o + QZ] = Math.sin(tilt) * Math.sin(yaw);
    p[o + QW] = Math.cos(tilt) * Math.cos(yaw);
    p[o + WX] = p[o + WY] = p[o + WZ] = 0;
    const scrap = Math.random() < 0.16;
    p[o + SIZE] = scrap ? mix(0.04, 0.09, Math.random()) : mix(0.06, 0.13, Math.random());
    p[o + TILE] = scrap ? LEAF_TILES + Math.floor(Math.random() * SCRAP_TILES) : Math.floor(Math.random() * LEAF_TILES);
    p[o + DRY] = Math.random() < 0.28 ? 0.05 + Math.random() * 0.2 : 0.38 + Math.random() * 0.5;
    p[o + STATE] = falling ? FLYING : RESTING;
  }

  /** Pulls a leaf out from under a passing car, straight into its wake. */
  private whirl(o: number, car: VehicleTelemetry, player: VehicleTelemetry): void {
    if (car.speed < 9 || Math.abs(car.s - player.s) > 60 || !car.grounded) return;
    this.place(o, player, 1, 1, false);
    const p = this.p;
    const x = car.velocity.x / car.speed;
    const z = car.velocity.z / car.speed;
    const side = (Math.random() * 2 - 1) * 1.05;
    const behind = 0.9 + Math.random();
    p[o + X] = car.position.x - x * behind - z * side;
    p[o + Y] = car.position.y + 0.04 + Math.random() * 0.12;
    p[o + Z] = car.position.z - z * behind + x * side;
    p[o + VX] = car.velocity.x * 0.3;
    p[o + VY] = 0.6 + Math.random() * 1.6;
    p[o + VZ] = car.velocity.z * 0.3;
    p[o + WX] = (Math.random() - 0.5) * 20;
    p[o + WY] = (Math.random() - 0.5) * 20;
    p[o + WZ] = (Math.random() - 0.5) * 20;
    p[o + STATION] = car.s;
    p[o + STATE] = FLYING;
  }

  private updateLeaf(o: number, dt: number, player: VehicleTelemetry, vehicles: readonly VehicleTelemetry[], cover: number, ahead: number): void {
    const p = this.p;
    const gone = p[o + STATE] === GONE;
    const lead = (p[o + STATION] - player.s) * ahead;
    if (gone || lead < -9 || lead > 150) {
      // Dealt out all along the road once, later only where they are too far away to be seen appearing.
      if (dt === 0 || (gone && lead >= 0 && lead <= 150)) return;
      if (p[o + STATION] === -1e6) this.place(o, player, cover, ahead, true);
      else if (Math.random() < 0.6 * cover) this.whirl(o, vehicles[Math.floor(Math.random() * vehicles.length)], player);
      else this.place(o, player, cover, ahead, false);
      return;
    }

    // Air pushed around by passing cars.
    let pull = 0;
    let ax = 0;
    let ay = 0;
    let az = 0;
    for (const car of vehicles) {
      const rx = p[o + X] - car.position.x;
      const rz = p[o + Z] - car.position.z;
      const reach = rx * rx + rz * rz;
      if (reach > 90 || car.speed < 6) continue;
      const ux = car.velocity.x / car.speed;
      const uz = car.velocity.z / car.speed;
      const behind = -(rx * ux + rz * uz);
      const side = -rx * uz + rz * ux;
      const up = p[o + Y] - car.position.y;
      if (behind < -2.6 || behind > 8.5 || Math.abs(side) > 2.4 || up > 2.4) continue;
      const lateral = Math.exp(-((side / 1.35) ** 2));
      const w = (behind < 1.4 ? (Math.abs(side) > HALF_WIDTH ? 0.8 : 0.25) : Math.exp(-(behind - 1.4) / 3.2)) * (0.35 + 0.65 * lateral);
      const v = car.speed;
      const along = behind < 1.4 ? 0.12 : 0.42 * lateral;
      const swirl = Math.sin(this.time * 9 + p[o + SIZE] * 900) * 0.6;
      ax += (ux * v * along - uz * (Math.sign(side) * 1.6 + swirl * 2.4) * v * 0.035) * w;
      az += (uz * v * along + ux * (Math.sign(side) * 1.6 + swirl * 2.4) * v * 0.035) * w;
      ay += v * (0.075 + 0.05 * swirl) * w;
      pull = Math.max(pull, w);
    }
    if (p[o + STATE] === RESTING) {
      const gust = Math.sin(this.time * 0.7 + p[o + STATION] * 0.06) * Math.sin(this.time * 1.9 + p[o + SIZE] * 400);
      if (pull < 0.12 && gust < 0.86) return;
      p[o + STATE] = FLYING;
      p[o + VY] += pull < 0.12 ? 0.8 : 0;
      p[o + WX] = (Math.random() - 0.5) * 16;
      p[o + WY] = (Math.random() - 0.5) * 16;
      p[o + WZ] = (Math.random() - 0.5) * 16;
    }

    const grip = 1 - Math.exp(-13 * pull * dt);
    p[o + VX] += (ax - p[o + VX]) * grip;
    p[o + VY] += (ay - p[o + VY]) * grip;
    p[o + VZ] += (az - p[o + VZ]) * grip;
    // Flat things fall slowly and slide sideways on the air.
    const air = 1 - Math.exp(-3.1 * dt);
    const flutter = Math.sin(this.time * 6.1 + p[o + SIZE] * 1300);
    p[o + VX] += (this.windX + flutter * 0.8 - p[o + VX]) * air;
    p[o + VZ] += (this.windZ + flutter * 0.6 - p[o + VZ]) * air;
    p[o + VY] += (-1.35 + flutter * 0.4 - p[o + VY]) * air;
    p[o + X] += p[o + VX] * dt;
    p[o + Y] += p[o + VY] * dt;
    p[o + Z] += p[o + VZ] * dt;
    this.spin(o, dt * (0.35 + 0.65 * Math.min(1, pull * 3 + Math.abs(p[o + VY]) * 0.4)));

    const q = this.path.project(p[o + X], p[o + Z], p[o + STATION], this.coord);
    p[o + STATION] = q.s;
    const floor = this.path.surfaceY(q.s, q.d) + 0.012;
    if (p[o + Y] < floor) {
      p[o + Y] = floor;
      if (pull < 0.08) {
        const speed = Math.hypot(p[o + VX], p[o + VZ]);
        if (speed < 1.1) {
          p[o + STATE] = RESTING;
          this.flatten(o);
        } else p[o + VY] = speed * 0.22 * Math.random();
      } else p[o + VY] = Math.abs(p[o + VY]) * 0.3;
    }
  }

  private spin(o: number, dt: number): void {
    const p = this.p;
    const x = p[o + QX];
    const y = p[o + QY];
    const z = p[o + QZ];
    const w = p[o + QW];
    const hx = p[o + WX] * dt * 0.5;
    const hy = p[o + WY] * dt * 0.5;
    const hz = p[o + WZ] * dt * 0.5;
    const nx = x + hx * w + hy * z - hz * y;
    const ny = y + hy * w + hz * x - hx * z;
    const nz = z + hz * w + hx * y - hy * x;
    const nw = w - hx * x - hy * y - hz * z;
    const l = 1 / (Math.hypot(nx, ny, nz, nw) || 1);
    p[o + QX] = nx * l;
    p[o + QY] = ny * l;
    p[o + QZ] = nz * l;
    p[o + QW] = nw * l;
  }

  /** Lays a landed leaf on the road, keeping the way it points. */
  private flatten(o: number): void {
    const p = this.p;
    const yaw = Math.atan2(p[o + QY] + p[o + QZ], p[o + QW] - p[o + QX]);
    const h = Math.SQRT1_2;
    p[o + QX] = -h * Math.cos(yaw);
    p[o + QY] = h * Math.sin(yaw);
    p[o + QZ] = h * Math.sin(yaw);
    p[o + QW] = h * Math.cos(yaw);
    p[o + VX] = p[o + VY] = p[o + VZ] = 0;
  }

  reset(): void {
    this.p.fill(0);
    this.paperLeft = 0;
    // Far behind: every leaf is dealt out again on the next update.
    for (let i = 0; i < this.leaves; i++) this.p[i * S + STATION] = -1e6;
    this.layer.commit(0);
  }

  dispose(): void {
    this.layer.dispose();
  }
}
