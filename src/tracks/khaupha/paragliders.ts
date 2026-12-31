import { BufferAttribute, BufferGeometry, Color, Matrix4, Mesh, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import type { Batch } from '../../world/landmarks/batch';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { WorldView } from '../../world/types';
import RIGGING from './rigging.json';

/** Circle of a glider: middle, radius, height above the sea, picture on its wing. */
interface Circle { x: number; z: number; radius: number; y: number; wing: string }

export const CIRCLES: readonly Circle[] = [
  // Over the road itself: ahead when the bowl opens, overhead half a minute of driving later.
  { x: 322, z: -1416, radius: 46, y: 131, wing: 'wing_star' },
  { x: 560, z: -1400, radius: 60, y: 150, wing: 'wing_ember' },
  { x: 700, z: -1450, radius: 50, y: 128, wing: 'wing_orange' },
  { x: 430, z: -1270, radius: 70, y: 190, wing: 'wing_blue' },
  { x: 860, z: -1380, radius: 60, y: 172, wing: 'wing_yellow' },
  { x: 640, z: -1620, radius: 45, y: 178, wing: 'wing_green' },
  { x: 980, z: -1560, radius: 70, y: 290, wing: 'wing_red' },
  { x: 1150, z: -1250, radius: 80, y: 210, wing: 'wing_violet' },
  // Ahead of the last straight, to the right of the road.
  { x: 852, z: -477, radius: 55, y: 95, wing: 'wing_red' },
];
/** A wing for two is fourteen metres wide; the model is that of a single seat. */
const LARGE = 1.27;
/** The last comes in to land in the field beside suối Lìm. Heights above the sea but the last, which is that of the land. */
const LANDING: readonly (readonly [x: number, y: number, z: number])[] = [[790, 92, -1330], [790, 80, -1250], [770, 60, -1160], [762, 45, -1080], [752, 36, -1010], [740, 32, -960]];
const LANDING_WING = 'wing_teal';
/** Seconds of a round: the feet touch, the wing lies in the grass, they may have packed up, the next pair may come. */
const GLIDE = 41;
const DOWN = GLIDE + 3.2;
const PACKED = 56;
const ROUND = 70;
/** A race begins this long before a glider comes in, so that it lands while the car passes. */
const BEFORE = 14;

const SPEED = 9;
const G = 9.81;
const UP = new Vector3(0, 1, 0);
/** The passenger's feet hang this far below the carabiners. */
const FEET = 0.98;

/**
 * Tandem paragliders. Wing and people are two models that share one frame: the wing leads into the turn, the weight swings
 * under it a little late. All lines of all gliders are one ribbon mesh.
 */
export class Paragliders implements Mover {
  private readonly batch: Batch;
  private readonly wings: number[] = [];
  private readonly crews: number[] = [];
  private readonly spread: number;
  private readonly lines: Lines;
  private time = 0;
  private grounded = false;
  /** Who has left the sky before rain or night. */
  private readonly gone = CIRCLES.map(() => false);
  /** Seconds since the last glider came into sight; negative: nobody is there. */
  private approach = -BEFORE;
  /** Points of the way in, metres flown at each, all of it, and the frame of the wing in the grass. */
  private readonly route: { p: Vector3[]; at: number[]; length: number; rest: Matrix4 };
  private readonly at = new Vector3();
  private readonly forward = new Vector3();
  private readonly right = new Vector3();
  private readonly over = new Vector3();
  private readonly q = new Quaternion();
  private readonly m = new Matrix4();
  private readonly nose = new Vector3();
  private readonly side = new Vector3();
  private readonly scale = new Vector3();

  constructor(kit: Kit) {
    const { site, library } = kit;
    this.batch = kit.moving('paragliders');
    const o = { area: kit.open, detail: 1.15, fade: 1.3 };
    for (const c of [...CIRCLES, { wing: LANDING_WING }]) {
      this.wings.push(this.batch.place(library.variant('glider_wing', { wing: c.wing }), new Matrix4(), o));
      this.crews.push(this.batch.place('glider_crew', new Matrix4(), o));
    }
    const p = LANDING.map(([x, y, z], i) => new Vector3(x, i === LANDING.length - 1 ? site.land(x, z, y) + FEET : Math.max(y, site.land(x, z, 0) + 9), z));
    // The last metres are flown just above the ears.
    const [a, b] = [p[p.length - 2], p[p.length - 1]];
    const flare = a.clone().lerp(b, 0.72);
    flare.y = Math.max(site.land(flare.x, flare.z, b.y - FEET), b.y - FEET) + FEET + 1.5;
    p.splice(p.length - 1, 0, flare);
    const at = [0];
    for (let i = 1; i < p.length; i++) at.push(at[i - 1] + p[i].distanceTo(p[i - 1]));
    const landed = p[p.length - 1];
    const ahead = landed.clone().sub(flare).setY(0).normalize();
    const [gx, gz] = [landed.x + ahead.x * 5.4, landed.z + ahead.z * 5.4];
    const ground = site.land(gx, gz, landed.y - FEET) + 0.04;
    this.route = { p, at, length: at[at.length - 1], rest: site.free(gx, ground, gz, Math.atan2(ahead.x, ahead.z)) };
    this.spread = this.batch.place(library.variant('glider_spread', { wing: LANDING_WING }), this.route.rest, { ...o, detail: 1 });
    this.lines = new Lines(CIRCLES.length + 1);
    kit.add(this.lines.mesh);
    kit.animate(this);
    this.pose();
  }

  reset(): void {
    this.time = 0;
    this.approach = -BEFORE;
    this.grounded = false;
    this.pose();
  }

  update(dt: number, view: WorldView): void {
    // Nobody takes off in the rain or in the dark. When either comes up during a race, they go one by one.
    const foul = view.night || (view.rain ?? 0) > 0.2;
    if (foul && (this.grounded || this.time === 0)) {
      if (!this.grounded) this.hide();
      return;
    }
    if (!foul && this.gone.includes(true)) this.takeOff();
    this.time += dt;
    const { p } = this.route;
    // Nobody vanishes from the field or appears in the sky while the camera looks there.
    const packed = this.approach > PACKED;
    const next = this.approach + dt;
    if (packed && next >= ROUND && !foul && !inPicture(view.camera, p[0])) this.approach = 0;
    else if (!packed && next > PACKED && inPicture(view.camera, p[p.length - 1])) this.approach = PACKED;
    else this.approach = next;
    this.pose();
    if (foul) this.leave(view);
    this.lines.update(view);
  }

  dispose(): void {
    this.lines.dispose();
  }

  /** Each is taken out of the sky while the camera looks elsewhere; the last one lands as it would have. */
  private leave(view: WorldView): void {
    let here = this.approach >= 0 && this.approach <= PACKED ? 1 : 0;
    for (let i = 0; i < CIRCLES.length; i++) {
      if (this.gone[i]) continue;
      this.circle(i, CIRCLES[i]);
      if (inPicture(view.camera, this.at)) here++;
      else this.vanish(i);
    }
    if (here === 0) this.hide();
  }

  private vanish(i: number): void {
    this.gone[i] = true;
    this.batch.show(this.wings[i], false);
    this.batch.show(this.crews[i], false);
    this.lines.hide(i);
  }

  /** The next race begins under the first sky. */
  private takeOff(): void {
    this.grounded = false;
    this.gone.fill(false);
    for (let i = 0; i < CIRCLES.length; i++) {
      this.batch.show(this.wings[i], true);
      this.batch.show(this.crews[i], true);
    }
    this.lines.mesh.visible = true;
  }

  private hide(): void {
    this.grounded = true;
    this.gone.fill(true);
    for (const i of [...this.wings, ...this.crews, this.spread]) this.batch.show(i, false);
    this.lines.mesh.visible = false;
  }

  private pose(): void {
    for (let i = 0; i < CIRCLES.length; i++) if (!this.gone[i]) this.circle(i, CIRCLES[i]);
    this.land(CIRCLES.length);
  }

  /** Round and round, a little higher and lower as the warm air has it. */
  private circle(i: number, c: Circle): void {
    const t = this.time;
    const way = i % 2 ? -1 : 1;
    // The circle breathes; the speed over the ground stays the same.
    const radius = c.radius * (1 + 0.05 * Math.sin(t * 0.11 + i * 2.3));
    const a = i * 2.39 + (way * SPEED * t) / c.radius + 0.05 * Math.sin(t * 0.19 + i);
    this.at.set(c.x + Math.cos(a) * radius, c.y + 2.2 * Math.sin(t * 0.21 + i * 1.7) + 0.7 * Math.sin(t * 0.53 + i), c.z + Math.sin(a) * radius);
    this.forward.set(-Math.sin(a) * way, 0, Math.cos(a) * way);
    // Steeper than the balance of forces at this speed asks for, as one sees it from below when a pilot works a thermal.
    const need = Math.atan((SPEED * SPEED) / (c.radius * G));
    const bank = need * 1.55 + 0.21 + 0.045 * Math.sin(t * 0.47 + i * 1.3);
    const swing = 0.05 * Math.sin(t * 1.02 + i * 2.1) + 0.025 * Math.sin(t * 0.61 + i);
    // Turning towards the middle: to the right of the flight when it goes clockwise seen from above.
    this.put(i, way * bank, 0.03 * Math.sin(t * 0.9 + i * 0.7), way * swing, 1, true, LARGE);
  }

  private land(i: number): void {
    const t = this.approach;
    const { length } = this.route;
    const here = t >= 0 && t <= PACKED;
    this.batch.show(this.crews[i], here);
    this.batch.show(this.wings[i], here && t < DOWN);
    this.batch.show(this.spread, here && t >= DOWN - 0.5);
    if (!here || t >= DOWN) this.lines.hide(i);
    if (!here) return;
    // An even glide, slower in the flare; the feet touch at GLIDE.
    const u = Math.min(1, t / GLIDE);
    const along = length * (u < 0.86 ? (u * 0.945) / 0.86 : 0.945 + 0.055 * (1 - (1 - (u - 0.86) / 0.14) ** 2));
    this.sample(along, this.at);
    this.sample(Math.min(length, along + 6), this.right);
    this.sample(Math.max(0, along - 6), this.over);
    this.forward.subVectors(this.right, this.over).setY(0).normalize();
    const weave = (Math.sin(t * 0.55) * 0.16 + 0.03 * Math.sin(t * 1.1)) * (1 - u);
    const flare = smooth(0.88, 1, u);
    // They stand; the wing flies on, tips over the front and falls into the grass.
    const fall = smooth(GLIDE + 0.2, DOWN, t);
    this.put(i, weave, -0.24 * flare + 1.62 * fall, 0.05 * Math.sin(t * 1.1) * (1 - flare), 1 - 0.45 * fall, t < DOWN);
  }

  private sample(along: number, out: Vector3): void {
    const { p, at } = this.route;
    let k = 0;
    while (k < p.length - 2 && at[k + 1] < along) k++;
    const t = (along - at[k]) / (at[k + 1] - at[k]);
    const [a, b, c, d] = [p[Math.max(0, k - 1)], p[k], p[k + 1], p[Math.min(p.length - 1, k + 2)]];
    const f = (w: number, x: number, y: number, z: number): number => 0.5 * (2 * x + (y - w) * t + (2 * w - 5 * x + 4 * y - z) * t * t + (3 * x - w - 3 * y + z) * t * t * t);
    out.set(f(a.x, b.x, c.x, d.x), f(a.y, b.y, c.y, d.y), f(a.z, b.z, c.z, d.z));
  }

  /**
   * Hangs a glider at `at`, flying along `forward`. `bank` in radians, positive = right side down; `pitch` = the wing leans
   * forward; `swing` = how far the people hang behind the wing in the roll; `open` 1 = full wing, less while it falls.
   */
  private put(i: number, bank: number, pitch: number, swing: number, open = 1, wing = true, large = 1): void {
    const { forward, right, m, q, scale } = this;
    right.crossVectors(forward, UP).normalize();
    if (wing) {
      q.setFromRotationMatrix(this.frame(bank, pitch));
      m.compose(this.at, q, scale.set((0.6 + 0.4 * open) * large, open * large, large));
      this.batch.move(this.wings[i], m);
      this.lines.show(i, m, open);
    }
    // On the ground they stand upright, whatever the wing does.
    const flying = open === 1;
    q.setFromRotationMatrix(this.frame(flying ? bank + swing : 0, flying ? pitch * 0.4 : 0));
    this.batch.move(this.crews[i], m.compose(this.at, q, scale.setScalar(large)));
  }

  /** Axes of something that flies along `forward`: rolled to the right, then tipped forward. */
  private frame(roll: number, tip: number): Matrix4 {
    const { forward, right, over, nose, side, m } = this;
    side.copy(right).applyAxisAngle(forward, roll);
    over.copy(UP).applyAxisAngle(forward, roll).applyAxisAngle(side, -tip);
    nose.crossVectors(over, side).normalize();
    side.crossVectors(over, nose).normalize();
    return m.makeBasis(side, over, nose);
  }
}

const seen = new Vector3();
/** Whether a place lies in the picture or close to its edge. */
function inPicture(camera: WorldView['camera'], p: Vector3): boolean {
  seen.copy(p).applyMatrix4(camera.matrixWorldInverse);
  if (seen.z > 5) return false;
  seen.applyMatrix4(camera.projectionMatrix);
  return Math.abs(seen.x) < 1.1 && Math.abs(seen.y) < 1.1;
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aAlong;
attribute vec3 aLine; // side, width, glider
uniform mat4 uFrame[ GLIDERS ];
uniform float uShow[ GLIDERS ];
uniform float uPixel;
varying float vCover;
void main() {
  int glider = int( aLine.z + 0.5 );
  mat4 frame = uFrame[ glider ];
  vec4 world = frame * vec4( position, 1.0 );
  vec3 along = normalize( mat3( frame ) * aAlong );
  vec3 toEye = cameraPosition - world.xyz;
  float far = length( toEye );
  // Never thinner than a pixel; what is missing in width is taken from the opacity.
  float width = max( aLine.y, far * uPixel * 1.2 );
  vCover = aLine.y / width * uShow[ glider ];
  world.xyz += normalize( cross( along, toEye ) ) * aLine.x * width * 0.5;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  // Beyond half a kilometre they are thinner than anything the eye holds.
  if ( vCover < 0.006 ) gl_Position = vec4( 2.0, 2.0, 2.0, 1.0 );
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uColor;
varying float vCover;
void main() {
  gl_FragColor = vec4( uColor, clamp( vCover * 1.7, 0.0, 0.92 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** All lines of all gliders in one draw call. */
class Lines {
  readonly mesh: Mesh;
  private readonly frames: Matrix4[];
  private readonly shown: number[];
  private readonly uPixel = { value: 0.001 };
  private readonly material: ShaderMaterial;

  constructor(count: number) {
    this.frames = Array.from({ length: count }, () => new Matrix4());
    this.shown = new Array<number>(count).fill(1);
    const position: number[] = [];
    const along: number[] = [];
    const line: number[] = [];
    const index: number[] = [];
    for (let g = 0; g < count; g++) {
      for (const [a, b, width] of RIGGING as [number[], number[], number][]) {
        const first = position.length / 3;
        const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        for (const p of [a, b]) {
          for (const side of [-1, 1]) {
            position.push(p[0], p[1], p[2]);
            along.push((b[0] - a[0]) / length, (b[1] - a[1]) / length, (b[2] - a[2]) / length);
            line.push(side, width / 1000, g);
          }
        }
        index.push(first, first + 1, first + 3, first, first + 3, first + 2);
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('aAlong', new BufferAttribute(new Float32Array(along), 3));
    geometry.setAttribute('aLine', new BufferAttribute(new Float32Array(line), 3));
    geometry.setIndex(index);
    this.material = new ShaderMaterial({
      name: 'paraglider-lines',
      defines: { GLIDERS: count },
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uFrame: { value: this.frames }, uShow: { value: this.shown }, uPixel: this.uPixel, uColor: { value: new Color(0.16, 0.14, 0.12) } },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: 2,
      fog: true,
    });
    this.mesh = new Mesh(geometry, this.material);
    this.mesh.name = 'paraglider-lines';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.renderOrder = 5;
    this.mesh.userData.alwaysVisible = true;
    this.mesh.userData.moving = true;
  }

  show(glider: number, frame: Matrix4, amount: number): void {
    this.frames[glider].copy(frame);
    this.shown[glider] = amount;
  }

  hide(glider: number): void {
    this.shown[glider] = 0;
  }

  update({ camera, pixels }: WorldView): void {
    this.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(200, pixels ?? 1080);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.material.dispose();
  }
}
