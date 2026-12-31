import {
  BoxGeometry, BufferGeometry, CylinderGeometry, DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial,
  Quaternion, Vector3, type ShaderMaterial,
} from 'three';
import type { RoadPath } from '../../world/RoadPath';
import { createRandom } from '../../world/road/noise';
import { createFxMaterial, FRAGMENT_END, FRAGMENT_PARS, trackView, VERTEX_END, VERTEX_PARS } from '../fx-common';
import { join, linear, lump, mixRgb, paint, WHITE } from './shapes';
import type { SnowStage } from './stage';

/** Where branches stand: metres along the road, side. Two by two where a run begins and ends, single ones on the way. */
const PLACES: readonly (readonly [number, 1 | -1])[] = [
  [16, 1], [16, -1], [38, 1], [38, -1], [190, -1], [420, 1], [655, -1], [905, 1], [1130, -1], [1390, 1], [1650, -1], [1905, -1], [2190, 1], [2440, -1],
  [2720, 1], [2960, -1], [3225, 1], [3470, -1], [3700, 1], [3920, -1], [4090, 1], [4090, -1], [4150, 1], [4150, -1],
];
/** So many are drawn at once, and from so far. */
const NEAR = 8;
const AHEAD = 230;
/** Metres outside the edge of the road. */
const ASIDE = 0.75;
const PETALS = 170;
/** Edge of the box in front of the camera in which they fall. */
const BOX = 18;

type Rgb = readonly [number, number, number];
const UP = new Vector3(0, 1, 0);

/** A branch of a wild peach as it is cut in the mountains before Tết: grey with moss and lichen, crooked, all blossom and no leaf, red envelopes tied to it. */
function branchShape(seed: number, flowers: number): BufferGeometry {
  const random = createRandom(seed);
  const [bark, moss, lichen] = [linear('#3b2c26'), linear('#5d6b3c'), linear('#a9b09a')];
  const [petal, pale, heart, red, gold] = [linear('#f58fb0'), linear('#ffd0dd'), linear('#b3204d'), linear('#c4161c'), linear('#f0b63a')];
  const parts: BufferGeometry[] = [];
  const buds: { at: Vector3; out: Vector3 }[] = [];
  const turn = new Quaternion();
  const wild = (much: number): Vector3 => new Vector3(random() - 0.5, random() - 0.5, random() - 0.5).multiplyScalar(2 * much);
  const limb = (from: Vector3, to: Vector3, thick: number, thin: number): void => {
    const along = to.clone().sub(from);
    const g = new CylinderGeometry(thin, thick, along.length() * 1.04, 5).applyQuaternion(turn.setFromUnitVectors(UP, along.clone().normalize())).translate((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    const coat = random();
    parts.push(paint(g, coat < 0.35 ? mixRgb(bark, moss, 0.6) : coat < 0.55 ? mixRgb(bark, lichen, 0.5) : bark));
  };
  const grow = (from: Vector3, dir: Vector3, length: number, thick: number, depth: number): void => {
    const knees = 4 - depth;
    let at = from;
    let d = dir;
    for (let k = 0; k < knees; k++) {
      const next = at.clone().addScaledVector(d, length / knees);
      limb(at, next, thick * (1 - (k * 0.55) / knees), thick * (1 - ((k + 1) * 0.55) / knees));
      if (depth > 0) for (let i = 0; i < 2; i++) buds.push({ at: at.clone().lerp(next, random()), out: wild(1).normalize() });
      if (depth < 3 && (k > 0 || depth > 0)) {
        for (let i = depth === 2 ? 1 : 2; i > 0; i--) grow(next, d.clone().multiplyScalar(0.75).add(wild(0.85)).add(new Vector3(0, 0.16, 0)).normalize(), length * (0.44 + 0.2 * random()), thick * 0.5, depth + 1);
      }
      at = next;
      d = d.clone().add(wild(0.3)).add(new Vector3(0, 0.1, 0)).normalize();
    }
    buds.push({ at, out: d });
  };
  grow(new Vector3(0, 0.1, 0), new Vector3(0.12, 1, 0.05).normalize(), 2.1, 0.055, 0);

  // Larger than life: at a hundred kilometres an hour a flower has to be a dot of pink and not nothing.
  const position: number[] = [];
  const color: number[] = [];
  const corner = (v: Vector3, c: Rgb): void => { position.push(v.x, v.y, v.z); color.push(...c); };
  const [a, b] = [new Vector3(), new Vector3()];
  for (let i = 0; i < flowers; i++) {
    const { at, out } = buds[i % buds.length];
    const n = out.clone().add(wild(0.6)).normalize();
    const mid = at.clone().addScaledVector(n, 0.03).add(wild(i < buds.length ? 0.01 : 0.09));
    a.crossVectors(n, Math.abs(n.y) > 0.9 ? new Vector3(1, 0, 0) : UP).normalize();
    b.crossVectors(n, a);
    const size = 0.062 + 0.034 * random();
    const tone = mixRgb(petal, pale, random() * 0.8);
    const on = (angle: number, r: number, lift: number): Vector3 => mid.clone().addScaledVector(a, Math.cos(angle) * r * size).addScaledVector(b, Math.sin(angle) * r * size).addScaledVector(n, lift * size);
    for (let p = 0; p < 5; p++) {
      const angle = (p / 5) * Math.PI * 2;
      const [left, tip, right] = [on(angle - 0.52, 0.8, 0.22), on(angle, 1.05, 0.4), on(angle + 0.52, 0.8, 0.22)];
      for (const [v, c] of [[mid, heart], [left, tone], [tip, tone], [mid, heart], [tip, tone], [right, tone]] as const) corner(v, c);
    }
  }
  const blossom = new BufferGeometry();
  blossom.setAttribute('position', new Float32BufferAttribute(position, 3));
  blossom.setAttribute('color', new Float32BufferAttribute(color, 3));
  blossom.computeVertexNormals();
  parts.push(blossom);

  // Wishes on the lower twigs, each on a thread.
  const low = buds.filter(({ at }) => at.y > 0.95 && at.y < 1.75).sort((p, q) => Math.hypot(q.at.x, q.at.z) - Math.hypot(p.at.x, p.at.z));
  for (let i = 0; i < 5 && low[i * 2]; i++) {
    const { at } = low[i * 2];
    const yaw = random() * Math.PI;
    parts.push(paint(new BoxGeometry(0.13, 0.22, 0.008).rotateY(yaw).translate(at.x, at.y - 0.2, at.z), red));
    parts.push(paint(new BoxGeometry(0.065, 0.065, 0.014).rotateY(yaw).translate(at.x, at.y - 0.2, at.z), gold));
  }
  // It stands in a heap of snow.
  parts.push(paint(lump(2, seed + 5, 0.3).scale(0.5, 0.3, 0.5).translate(0, 0.02, 0), (v) => mixRgb([0.42, 0.52, 0.68], WHITE, Math.min(1, Math.max(0, v.y * 3 + 0.3)))));
  return join(parts);
}

const PETAL_VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec4 iSeed;
uniform vec3 uWind;
varying vec2 vQ;
varying float vLit;
varying float vTone;
void main() {
  float t = uTime * ( 0.75 + 0.5 * iSeed.w );
  // It rocks down like a leaf, and the box goes with the camera without taking the petals along.
  vec3 fall = vec3( sin( t * 1.3 + iSeed.x * 40.0 ) * 0.7, - t * 0.62, cos( t * 1.1 + iSeed.z * 40.0 ) * 0.7 ) + uWind * uTime;
  vec3 corner = cameraPosition - vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ) * ${(BOX * 0.45).toFixed(1)} - ${(BOX / 2).toFixed(1)};
  vec3 centre = corner + mod( iSeed.xyz * ${BOX.toFixed(1)} + fall - corner, ${BOX.toFixed(1)} );
  float a = t * 2.1 + iSeed.y * 30.0;
  float b = t * 1.4 + iSeed.x * 30.0;
  vec3 right = vec3( cos( a ), sin( b ) * 0.6, sin( a ) );
  vec3 up = normalize( cross( right, vec3( sin( b ), cos( b ), 0.4 ) ) );
  float size = max( 0.05, uPixel * distance( cameraPosition, centre ) * 1.2 );
  vQ = position.xy;
  vTone = iSeed.w;
  vLit = sunVisibility( centre );
  vec3 world = centre + ( normalize( right ) * position.x * 0.8 + up * position.y ) * size;
  ${VERTEX_END}
}
`;

const PETAL_FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec2 vQ;
varying float vLit;
varying float vTone;
void main() {
  float r = length( vQ * vec2( 1.0 + 0.35 * vQ.y, 1.0 ) );
  alpha = 1.0 - smoothstep( 0.8, 1.0, r );
  vec3 pink = mix( vec3( 1.0, 0.20, 0.32 ), vec3( 1.0, 0.52, 0.60 ), vTone );
  color = pink * ( uSunLight * 0.6 * vLit + uSkyLight * 1.7 );
  ${FRAGMENT_END}
}
`;

/** The week of Tết in the snow: branches of peach blossom beside the road, and their petals in the air. */
export class Blossom {
  readonly group = new Group();
  private readonly branches: InstancedMesh[];
  private readonly petals: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private readonly places: { s: number; shape: number; matrix: Matrix4 }[];
  private first = -1;

  constructor(path: RoadPath, stage: SnowStage, detail: number, heightAt: (x: number, z: number) => number) {
    const material = new MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0, side: DoubleSide });
    material.userData.snowless = true;
    this.branches = [11, 29].map((seed) => {
      const mesh = new InstancedMesh(branchShape(seed, detail > 1 ? 340 : 170), material, NEAR);
      mesh.frustumCulled = false;
      mesh.castShadow = detail > 1;
      mesh.receiveShadow = true;
      return mesh;
    });
    const random = createRandom(206);
    const at = new Vector3();
    this.places = PLACES.map(([s, side], i) => {
      const edge = path.lookup(side > 0 ? path.halfRight : path.halfLeft, s) + ASIDE;
      path.toWorld(s, side * edge, at);
      // On the bank where there is one, and never below the road.
      at.y = Math.min(Math.max(at.y, heightAt(at.x, at.z)), at.y + 2.2) - 0.05;
      const size = 1.15 + random() * 0.4;
      const matrix = new Matrix4().compose(at, new Quaternion().setFromAxisAngle(UP, random() * Math.PI * 2), new Vector3(size, size, size));
      return { s, shape: i % 2, matrix };
    });

    const quad = new InstancedBufferGeometry();
    quad.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    const count = Math.round(PETALS * (0.4 + 0.6 * stage.amount));
    quad.setAttribute('iSeed', new InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 4 }, () => random())), 4));
    quad.instanceCount = count;
    this.petals = new Mesh(quad, createFxMaterial({ name: 'petals', shared: stage.uniforms, vertex: PETAL_VERTEX, fragment: PETAL_FRAGMENT, side: DoubleSide, uniforms: { uWind: { value: new Vector3(0.5, 0, 0.3) } } }));
    this.petals.frustumCulled = false;
    this.petals.renderOrder = 12;
    trackView(this.petals, stage.uniforms);
    this.group.add(...this.branches, this.petals);
  }

  /** Only those that are near are drawn. */
  update(s: number): void {
    let first = this.places.findIndex((p) => p.s > s - 12);
    if (first < 0) first = this.places.length;
    if (first === this.first) return;
    this.first = first;
    const count = [0, 0];
    for (const { s: at, shape, matrix } of this.places.slice(first, first + NEAR)) if (at < s + AHEAD * 2) this.branches[shape].setMatrixAt(count[shape]++, matrix);
    this.branches.forEach((mesh, i) => {
      mesh.count = count[i];
      mesh.visible = count[i] > 0;
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  showAll(at: { x: number; y: number; z: number }): void {
    this.first = -1;
    const here = new Matrix4().setPosition(at.x, at.y, at.z);
    for (const mesh of this.branches) {
      mesh.setMatrixAt(0, here);
      mesh.count = 1;
      mesh.visible = true;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const mesh of this.branches) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    (this.branches[0].material as MeshStandardMaterial).dispose();
    this.petals.geometry.dispose();
    this.petals.material.dispose();
  }
}
