import { Group } from 'three';
import type { Trail } from '../../racing/SnowHunt';
import type { RoadPath } from '../../world/RoadPath';
import { decalHeight } from '../fx-ground';
import { DISC, FRAGMENT_END, FRAGMENT_PARS, InstancedLayer, QUAD, VERTEX_END, VERTEX_PARS, createFxMaterial, trackView, type FxUniforms } from '../fx-common';

/** Half the size of a print, metres. Far larger than life: it has to be read at a hundred kilometres an hour. */
const WIDE = 0.44;
const LONG = 0.76;
const AHEAD = 130;

const PRINT_VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iAt;     // centre, 0 not reached .. 1 followed
attribute vec4 iAhead;  // half length forwards, visibility
attribute vec4 iAside;  // half width to the right, seed
varying vec2 vQ;
varying vec3 vState;
void main() {
  vQ = position.xy;
  vState = vec3( iAt.w, iAhead.w, iAside.w );
  vec3 world = iAt.xyz + iAside.xyz * position.x + iAhead.xyz * position.y;
  ${VERTEX_END}
}
`;

// Two pointed toes, pressed blue into the snow, with a rim of light.
const PRINT_FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vQ;
varying vec3 vState;
float toe( vec2 p ) {
  p.x = abs( p.x ) - 0.36;
  float width = 0.30 * sqrt( max( 0.0, 1.0 - p.y * p.y / 0.72 ) ) * ( 1.0 - 0.35 * p.y );
  return abs( p.x + 0.10 * p.y ) - width;
}
void main() {
  float e = toe( vQ );
  float soft = max( 0.05, fwidth( e ) );
  float inside = 1.0 - smoothstep( - soft, soft, e );
  float rim = exp( - abs( e ) * 9.0 );
  float beat = 0.82 + 0.18 * sin( uTime * 3.2 - vState.z );
  vec3 cold = vec3( 0.10, 0.52, 1.0 );
  vec3 warm = vec3( 1.0, 0.52, 0.10 );
  float deep = inside * ( 1.0 - 0.55 * rim );
  if ( vState.x > 0.5 || rim * vState.y > 0.42 ) {
    light = mix( cold, warm, vState.x ) * ( rim * 0.55 + inside * ( 0.18 + 0.5 * vState.x ) ) * beat * vState.y * uGlow * 1.1;
  } else {
    alpha = deep * 0.72 * vState.y;
    color = vec3( 0.16, 0.24, 0.36 ) * ( uSunLight * 0.3 + uSkyLight );
  }
  ${FRAGMENT_END}
}
`;

const MOTE_VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iAt;     // centre, radius
attribute vec4 iLook;   // followed, visibility, seed, -
varying vec2 vQ;
varying vec2 vState;
void main() {
  vec3 centre = iAt.xyz;
  centre.y += 0.10 * sin( uTime * 2.3 + iLook.z );
  vec3 n = normalize( cameraPosition - centre );
  vec3 right = normalize( cross( vec3( 0.0, 1.0, 0.0 ), n ) );
  float size = max( iAt.w, uPixel * distance( cameraPosition, centre ) * 1.6 );
  vQ = position.xy;
  vState = iLook.xy;
  vec3 world = centre + ( right * position.x + cross( n, right ) * position.y ) * size;
  ${VERTEX_END}
}
`;

const MOTE_FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vQ;
varying vec2 vState;
void main() {
  float r = length( vQ );
  float glow = exp( - r * r * 5.5 ) * 0.5 + exp( - r * r * 46.0 ) * 2.4;
  light = mix( vec3( 0.16, 0.55, 1.0 ), vec3( 1.0, 0.55, 0.12 ), vState.x ) * glow * ( 1.0 - smoothstep( 0.7, 1.0, r ) ) * vState.y * uGlow * 1.25;
  ${FRAGMENT_END}
}
`;

/** Sparks that float over what is worth driving to. */
export const moteLayer = (name: string, uniforms: FxUniforms, capacity: number): InstancedLayer => new InstancedLayer({
  name, capacity, layout: { iAt: 4, iLook: 4 }, shape: DISC, order: 11,
  material: createFxMaterial({ name: 'snow-motes', shared: uniforms, vertex: MOTE_VERTEX, fragment: MOTE_FRAGMENT }),
});

/** Hoofprints on the road with a spark over each: cold while they lead on, warm where the car has followed them. */
export class Prints {
  readonly group = new Group();
  private readonly prints: InstancedLayer;
  private readonly motes: InstancedLayer;
  private trails: readonly Trail[] = [];
  private bright = 1;

  constructor(private readonly path: RoadPath, uniforms: FxUniforms) {
    this.prints = new InstancedLayer({
      name: 'snow-prints', capacity: 180, layout: { iAt: 4, iAhead: 4, iAside: 4 }, shape: QUAD, order: 3,
      material: createFxMaterial({ name: 'snow-prints', shared: uniforms, vertex: PRINT_VERTEX, fragment: PRINT_FRAGMENT, decal: true, side: 2 }),
    });
    this.motes = moteLayer('snow-motes', uniforms, 116);
    this.group.add(this.prints.mesh, this.motes.mesh);
    for (const layer of this.group.children) trackView(layer, uniforms);
  }

  /** `bright`: more than 1 when it is dark all round. */
  start(trails: readonly Trail[], bright = 1): void {
    this.trails = trails;
    this.bright = bright;
    this.prints.commit(0);
    this.motes.commit(0);
  }

  /** `saola`: where it stands, with sparks rising round it. */
  update(s: number, saola: { x: number; y: number; z: number } | null, time: number): void {
    const { path, prints, motes } = this;
    let n = 0;
    let m = 0;
    const at = { x: 0, y: 0, z: 0 };
    for (const trail of this.trails) {
      if (trail.from > s + AHEAD || trail.to < s - 40) continue;
      for (const [i, p] of trail.prints.entries()) {
        const away = p.s - s;
        if (away > AHEAD || away < -30 || n + 2 > prints.capacity || m >= motes.capacity) continue;
        const h = path.lookup(path.heading, p.s);
        const slope = path.lookup(path.grade, p.s);
        const bank = Math.tan(path.lookup(path.bank, p.s));
        const seen = Math.min(1, (AHEAD - away) / 25) * (p.passed && !p.found ? 0.35 : 1) * this.bright;
        // A walking animal: left and right hoof in turn, the hind one nearly in the print of the fore one.
        const side = i % 2 ? 0.27 : -0.27;
        const d = p.d + side;
        path.toWorld(p.s, d, at);
        const y = decalHeight(path, p.s, d) + 0.02;
        prints.data.set([
          at.x, y, at.z, p.found ? 1 : 0,
          -Math.sin(h) * LONG, slope * LONG, -Math.cos(h) * LONG, seen,
          Math.cos(h) * WIDE, bank * WIDE, -Math.sin(h) * WIDE, p.s * 0.35,
        ], n++ * prints.stride);
        if (away < -2) continue;
        motes.data.set([at.x, y + 0.5, at.z, p.found ? 0.34 : 0.2, p.found ? 1 : 0, seen, p.s * 1.7, 0], m++ * motes.stride);
      }
    }
    for (let i = 0; saola && i < 26 && m < motes.capacity; i++) {
      const a = i * 2.4;
      const t = (time * 0.22 + i * 0.618) % 1;
      const r = 0.7 + 1.5 * ((i * 0.37) % 1);
      motes.data.set([saola.x + Math.cos(a + time * 0.3) * r, saola.y + 0.1 + 2.7 * t, saola.z + Math.sin(a + time * 0.3) * r, 0.16 + 0.14 * ((i * 0.71) % 1), 1, Math.sin(t * Math.PI), i * 1.7, 0], m++ * motes.stride);
    }
    prints.commit(n);
    motes.commit(m);
  }

  showAll(at: { x: number; y: number; z: number }): void {
    this.prints.data.set([at.x, at.y, at.z, 0, 0, 0, 0.1, 1, 0.1, 0, 0, 0], 0);
    this.motes.data.set([at.x, at.y, at.z, 0.1, 0, 1, 0, 0], 0);
    this.prints.commit(1);
    this.motes.commit(1);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.prints.dispose();
    this.motes.dispose();
  }
}
