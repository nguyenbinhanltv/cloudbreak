import {
  BufferAttribute, BufferGeometry, Color, Group, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, Vector3,
  type Object3D, type WebGLProgramParametersWithUniforms,
} from 'three';
import type { AssetManager } from '../../core/AssetManager';

/** Places along the spine that are worked out for every picture. Between them the graphics card draws a smooth curve. */
const NODES = 40;
/** Length of the body in the model, metres. */
const LENGTH = 30;
/** How much larger it is in the game than in the model. */
const SIZE = 1.5;

/** Length from the neck to the root of the tail, metres on the road. */
export const DRAGON_LENGTH = LENGTH * SIZE;

/** Where the body is, `back` metres behind the neck. Negative in front of it. */
export type Spine = (back: number, out: Vector3) => void;

const BEND = /* glsl */ `
  uniform vec3 uSpine[${NODES}];
  uniform vec3 uUp[${NODES}];
  varying vec3 vRest;
  vec3 spineAt, spineRight, spineUp, spineFwd;
  void bend(float back) {
    float x = clamp(back / ${LENGTH.toFixed(1)}, 0.0, 1.0) * float(${NODES - 1});
    int i = int(min(floor(x), float(${NODES - 2})));
    float f = x - float(i);
    vec3 a = uSpine[max(i - 1, 0)], b = uSpine[i], c = uSpine[i + 1], d = uSpine[min(i + 2, ${NODES - 1})];
    vec3 k1 = c - a, k2 = 2.0 * a - 5.0 * b + 4.0 * c - d, k3 = 3.0 * (b - c) + d - a;
    spineAt = b + 0.5 * f * (k1 + f * (k2 + f * k3));
    spineFwd = -normalize(k1 + f * (2.0 * k2 + 3.0 * f * k3));
    spineRight = normalize(cross(mix(uUp[i], uUp[i + 1], f), spineFwd));
    spineUp = cross(spineFwd, spineRight);
    // The tuft of the tail goes on straight.
    spineAt -= spineFwd * max(0.0, back - ${LENGTH.toFixed(1)}) * ${SIZE.toFixed(2)};
  }
`;

const SCALES = /* glsl */ `
  varying vec3 vRest;
  uniform float uGlow;
  /** Scales that lie over each other like tiles: x how far towards the rim of its own, y the shadow of the one before. */
  vec2 scales(vec2 p) {
    float row = floor(p.y * 2.0);
    vec2 own = vec2(fract(p.x + 0.5 * mod(row, 2.0)) - 0.5, p.y - row * 0.5);
    vec2 over = vec2(fract(p.x + 0.5 * mod(row - 1.0, 2.0)) - 0.5, p.y - (row - 1.0) * 0.5);
    float d = length(over) / 0.74;
    return d < 1.0 ? vec2(d, 1.0) : vec2(length(own) / 0.74, smoothstep(0.0, 0.34, d - 1.0));
  }
`;

const hides = (shader: WebGLProgramParametersWithUniforms, glow: { value: number }): void => {
  shader.uniforms.uGlow = glow;
  shader.vertexShader = shader.vertexShader
    // The model holds the roots of its colours, so that the dark ones keep their steps.
    .replace('#include <color_vertex>', '#include <color_vertex>\n  vColor.rgb *= vColor.rgb;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${SCALES}`)
    .replace('#include <color_fragment>', /* glsl */ `
      {
        float skin = vColor.a;
        vec3 tint = vColor.rgb;
        vec2 cell = vec2(atan(vRest.x, vRest.y - 0.1) * 2.5465, -vRest.z * 2.7);
        float fine = 1.0 - smoothstep(0.35, 0.9, length(fwidth(vec2(vRest.x + vRest.y, vRest.z))) * 2.7);
        vec2 s = scales(cell);
        float shade = mix(0.35, 1.0, s.y) * mix(0.62, 1.0, s.x);
        float rim = smoothstep(0.72, 0.94, s.x) * s.y;
        tint = mix(tint, tint * shade * 1.18 + vec3(0.05, 0.11, 0.14) * rim, skin * fine);
        diffuseColor.rgb = tint;
      }`)
    .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      {
        // Snow that has not fallen off its back yet, in patches.
        float up = inverseTransformDirection(normal, viewMatrix).y;
        vec3 q = vRest * 1.7;
        float patchy = sin(q.x * 2.1 + sin(q.z * 1.3)) * sin(q.z * 1.9 + 1.7 * sin(q.y * 1.6)) + 0.5 * sin(q.z * 5.3 + q.x * 4.1) * sin(q.y * 4.7 + q.z * 2.9);
        float lies = smoothstep(0.34, 0.62, up + 0.16 * patchy - 0.26);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.8, 0.83, 0.87), lies * 0.94);
        roughnessFactor = mix(roughnessFactor, 0.9, lies);
      }`)
    .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      // Light goes through the ice at its edges. In the dark that is what shows where it is.
      float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
      totalEmissiveRadiance += vec3(0.1, 0.42, 0.62) * edge * uGlow;`);
};

/** `lit`: a program that has normals. The one of the shadow has none. */
const along = (shader: WebGLProgramParametersWithUniforms, spine: { value: Vector3[] }, up: { value: Vector3[] }, lit: boolean): void => {
  Object.assign(shader.uniforms, { uSpine: spine, uUp: up });
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${BEND}`)
    .replace('#include <beginnormal_vertex>', 'bend(-position.z);\n  vec3 objectNormal = spineRight * normal.x + spineUp * normal.y + spineFwd * normal.z;')
    .replace('#include <begin_vertex>', `${lit ? '' : 'bend(-position.z);'}
      vRest = position;
      vec3 transformed = spineAt + (spineRight * position.x + spineUp * position.y) * ${SIZE.toFixed(2)};`);
};

/** The packed model counts in steps of its own: real metres again. */
function plain(mesh: Mesh): BufferGeometry {
  const g = new BufferGeometry().setIndex(mesh.geometry.index);
  const m = new Matrix4().copy(mesh.matrixWorld);
  const v = new Vector3();
  for (const name of ['position', 'normal', 'color'] as const) {
    const from = mesh.geometry.attributes[name];
    if (name === 'color') {
      g.setAttribute(name, from);
      continue;
    }
    const to = new Float32Array(from.count * 3);
    for (let i = 0; i < from.count; i++) {
      v.fromBufferAttribute(from, i);
      if (name === 'position') v.applyMatrix4(m);
      v.toArray(to, i * 3);
    }
    g.setAttribute(name, new BufferAttribute(to, 3));
  }
  return g;
}

/**
 * The dragon that sleeps under the snow: a head of one piece and a body that follows any curve, three draw calls.
 * Made up for this game. Its shape follows Vietnamese dragons: a long wavy body, a flame on the nose, a mane that flows back.
 */
export class Dragon {
  readonly group = new Group();
  private readonly head = new Group();
  private readonly spine = Array.from({ length: NODES }, () => new Vector3());
  private readonly up = Array.from({ length: NODES }, () => new Vector3(0, 1, 0));
  private readonly glow = { value: 0.25 };
  private readonly eyes: MeshBasicMaterial;
  private readonly made: { dispose(): void }[] = [];

  /** Null when the model did not arrive: then there is none today. `size`: 1 for the one that sleeps in the mountain. */
  static async load(assets: AssetManager, size = 1): Promise<Dragon | null> {
    const model = await assets.modelScene('models/oquyho/dragon.glb');
    return model && new Dragon(model, size);
  }

  private constructor(model: Object3D, private readonly size: number) {
    model.updateMatrixWorld(true);
    const find = (name: string): Mesh => {
      let found: Mesh | null = null;
      model.getObjectByName(name)?.traverse((o) => (found ??= (o as Mesh).isMesh ? (o as Mesh) : null));
      if (!found) throw new Error(`The dragon has no ${name}`);
      return found;
    };
    const spine = { value: this.spine };
    const up = { value: this.up };
    const skin = (bent: boolean): MeshStandardMaterial => {
      const m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.48, metalness: 0 });
      m.userData.snowless = true;
      m.onBeforeCompile = (shader) => {
        if (bent) along(shader, spine, up, true);
        else shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRest = position;');
        hides(shader, this.glow);
      };
      m.customProgramCacheKey = () => `dragon-${bent ? 'body' : 'head'}`;
      return m;
    };
    const body = new Mesh(plain(find('body')), skin(true));
    const shadow = new MeshDepthMaterial();
    shadow.onBeforeCompile = (shader) => along(shader, spine, up, false);
    shadow.customProgramCacheKey = () => 'dragon-shadow';
    body.customDepthMaterial = shadow;
    const skull = new Mesh(plain(find('head')), skin(false));
    this.eyes = new MeshBasicMaterial({ vertexColors: true });
    this.eyes.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n  vColor.rgb *= vColor.rgb;');
    };
    const eyes = new Mesh(plain(find('eyes')), this.eyes);
    for (const mesh of [body, skull, eyes]) {
      mesh.frustumCulled = false;
      mesh.castShadow = mesh !== eyes && size === 1;
      mesh.receiveShadow = mesh !== eyes;
      this.made.push(mesh.geometry, mesh.material);
    }
    this.made.push(shadow);
    this.head.add(skull, eyes);
    this.head.scale.setScalar(SIZE);
    this.group.add(body, this.head);
    this.group.scale.setScalar(size);
    this.group.visible = false;
    this.light(0.25, 3);
  }

  /** `edge`: how much light goes through the ice, more in the dark. `eyes`: how bright they burn. */
  light(edge: number, eyes: number): void {
    this.glow.value = edge;
    this.eyes.color = new Color(eyes, eyes, eyes);
  }

  /** Puts it along a curve, which takes real metres behind the head. `look`: what it turns its head to, a little. */
  follow(curve: Spine, look: { x: number; y: number; z: number } | null): void {
    const { spine, group, head, size } = this;
    curve(0, group.position);
    spine.forEach((p, i) => {
      const at = (i / (NODES - 1)) * DRAGON_LENGTH * size;
      curve(at, p);
      p.sub(group.position).divideScalar(size);
    });
    // The head looks where the neck points.
    curve(-2.2 * size, ahead);
    if (look) {
      // Not further than a neck goes.
      ahead.sub(group.position).normalize();
      to.set(look.x, look.y + 1, look.z).sub(group.position).normalize();
      if (to.dot(ahead) > 0.2) ahead.lerp(to, 0.45);
      ahead.add(group.position);
    }
    head.lookAt(ahead);
  }

  hide(): void {
    this.group.visible = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const part of this.made) part.dispose();
  }
}

const ahead = new Vector3();
const to = new Vector3();
