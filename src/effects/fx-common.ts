import {
  BufferAttribute,
  Color,
  DynamicDrawUsage,
  InstancedBufferGeometry,
  InstancedInterleavedBuffer,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Mesh,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
  Vector4,
  type IUniform,
  type Object3D,
  type Side,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { AIR_LAND } from '../world/shaders/air';

/** Amber is the signature colour of the game's boost. Linear, brightest channel 1. */
export const AMBER: readonly [number, number, number] = [1, 0.4, 0.05];
export const GOLD: readonly [number, number, number] = [1, 0.66, 0.2];

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Frame-rate independent approach factor. */
export const approach = (rate: number, dt: number): number => 1 - Math.exp(-rate * dt);

// ------------------------------------------------------------------ uniforms

/** Uniform objects shared by every effects material: written once per frame, read by all. */
export interface FxUniforms {
  uAtlas: IUniform<Texture>;
  uNoise: IUniform<Texture>;
  uTime: IUniform<number>;
  /** Unit vector towards the sun, world space. */
  uSunDir: IUniform<Vector3>;
  /** Radiance of a white matt surface facing the sun, and of one lit by the sky or by the ground only. */
  uSunLight: IUniform<Color>;
  uSkyLight: IUniform<Color>;
  uGroundLight: IUniform<Color>;
  /** 0..1 how much tree cover takes the sun away where no shadow map can tell. */
  uCanopy: IUniform<number>;
  /** Height of one pixel at one metre from the camera, metres. */
  uPixel: IUniform<number>;
  /** Brightness of everything that gives off light itself. 1 in the exposure of a bright morning, far less at night. */
  uGlow: IUniform<number>;
  /** Boost flames that light the smoke around them: position and strength. */
  uFire: IUniform<Vector4[]>;
  /** From the world to the axes of each car (right, up, back), measured from the middle of its body. */
  uBodies: IUniform<Float32Array>;
  uBodyCount: IUniform<number>;
}

export const MAX_BODIES = 8;

export function createFxUniforms(atlas: Texture, noise: Texture): FxUniforms {
  return {
    uAtlas: { value: atlas },
    uNoise: { value: noise },
    uTime: { value: 0 },
    uSunDir: { value: new Vector3(0.6, 0.35, 0) },
    uSunLight: { value: new Color(1, 0.8, 0.6) },
    uSkyLight: { value: new Color(0.25, 0.32, 0.42) },
    uGroundLight: { value: new Color(0.08, 0.08, 0.08) },
    uCanopy: { value: 0 },
    uPixel: { value: 0.001 },
    uGlow: { value: 1 },
    uFire: { value: [new Vector4(), new Vector4()] },
    uBodies: { value: new Float32Array(MAX_BODIES * 16) },
    uBodyCount: { value: 0 },
  };
}

// ------------------------------------------------------------------ shader building blocks

/** Names used by three's fog chunks (and by replacements of them): transformed, worldPosition, mvPosition. */
export const VERTEX_PARS = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
#if defined( USE_FOG ) && defined( FOG_EXP2 )
  ${AIR_LAND}
#endif
#include <logdepthbuf_pars_vertex>
uniform vec3 uSunDir;
uniform sampler2D uNoise;
uniform float uTime;
uniform float uPixel;
uniform float uCanopy;
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  #define FX_SHADOWS
  #ifdef SHADOWMAP_TYPE_PCF
    uniform sampler2DShadow directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
  #else
    uniform sampler2D directionalShadowMap[ NUM_DIR_LIGHT_SHADOWS ];
  #endif
  uniform mat4 directionalShadowMatrix[ NUM_DIR_LIGHT_SHADOWS ];
#endif

// One look into the sun's shadow map per vertex: smoke passes through the shade of trees and cars for free.
float sunVisibility( vec3 p ) {
  float dapple = texture2D( uNoise, ( p.xz - uSunDir.xz * ( p.y / max( uSunDir.y, 0.15 ) ) ) * 0.045 ).r;
  float shade = 1.0 - uCanopy * ( 1.0 - smoothstep( 0.4, 0.62, dapple ) );
  #ifdef FX_SHADOWS
    vec4 c = directionalShadowMatrix[ 0 ] * vec4( p, 1.0 );
    c.xyz /= c.w;
    vec2 e = abs( c.xy - 0.5 );
    float inside = 1.0 - smoothstep( 0.44, 0.5, max( e.x, e.y ) );
    if ( inside > 0.0 && c.z > 0.0 && c.z < 1.0 ) {
      #ifdef SHADOWMAP_TYPE_PCF
        float lit = texture( directionalShadowMap[ 0 ], c.xyz );
      #else
        float depth = textureLod( directionalShadowMap[ 0 ], c.xy, 0.0 ).r;
        #ifdef USE_REVERSED_DEPTH_BUFFER
          float lit = step( depth, c.z );
        #else
          float lit = step( c.z, depth );
        #endif
      #endif
      shade = mix( shade, lit, inside );
    }
  #endif
  #if defined( USE_FOG ) && defined( FOG_EXP2 )
    shade *= airLandSun( p );
  #endif
  return shade;
}
`;

/** A quad laid along a world-space streak and turned to the camera. */
export const STREAK_PARS = /* glsl */ `
// Never thinner than a pixel: far streaks get dimmer (dim) instead of flickering.
vec3 streakVertex( vec3 centre, vec3 halfAxis, float radius, vec2 corner, out float dim, out float dist ) {
  vec3 toEye = cameraPosition - centre;
  dist = max( length( toEye ), 0.05 );
  vec3 n = toEye / dist;
  vec3 axis = halfAxis - n * dot( halfAxis, n );
  float len = length( axis );
  vec3 right = normalize( cross( vec3( viewMatrix[ 0 ][ 1 ], viewMatrix[ 1 ][ 1 ], viewMatrix[ 2 ][ 1 ] ), n ) );
  vec3 ex = len > 1e-5 ? axis / len : right;
  float width = max( radius, uPixel * dist * 0.8 );
  dim = radius / width;
  return centre + halfAxis * corner.x + ( ex * corner.x + cross( n, ex ) * corner.y ) * width;
}
`;

/** Turns the local `vec3 world` into a vertex. */
export const VERTEX_END = /* glsl */ `
  vec3 transformed = world;
  vec4 worldPosition = vec4( world, 1.0 );
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
  #include <fog_vertex>
`;

export const FRAGMENT_PARS = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
#include <logdepthbuf_pars_fragment>
uniform sampler2D uAtlas;
uniform sampler2D uNoise;
uniform float uTime;
uniform vec3 uSunLight;
uniform vec3 uSkyLight;
uniform vec3 uGroundLight;
uniform float uGlow;

// What the fragment is: something lit (straight colour and cover), or light of its own that is added to the picture.
vec3 color = vec3( 0.0 );
float alpha = 0.0;
vec3 light = vec3( 0.0 );
// 1 = the brightest part glows white: fire. Lamps keep their colour.
float whiteHot = 0.0;
`;

/** Turns `color` and `alpha`, or `light` when there is any, into fogged, premultiplied output. */
export const FRAGMENT_END = /* glsl */ `
  float power = max3( light ) / uGlow;
  if ( power + alpha < 0.002 ) discard;
  #include <logdepthbuf_fragment>
  #ifdef TONE_MAPPING
  if ( power <= 0.0 ) {
  #else
  // Strong light also covers what is behind it, so flames stay readable against a bright sky.
  if ( power > 0.0 ) {
    alpha = clamp( power * 0.15, 0.0, 1.0 );
    color = light / alpha;
  }
  {
  #endif
    gl_FragColor = vec4( color, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
    gl_FragColor = vec4( gl_FragColor.rgb * alpha, alpha );
  }
  #ifdef TONE_MAPPING
  else {
    // Straight to the screen the picture is already tone mapped and light cannot simply be added. So: what would
    // this light do to a rather dark background, and how much of that background would still show? The film curve
    // turns very bright amber into cream, which bloom hides elsewhere; without bloom it is held back to keep its hue.
    float core = whiteHot * smoothstep( 0.6, 1.5, power );
    light = mix( light / ( 1.0 + 0.6 * power ), max3( light ) * vec3( 3.6, 3.4, 2.9 ), core * core );
    alpha = 1.0 - pow( 0.1 / ( 0.1 + power ), 0.75 );
    gl_FragColor = vec4( vec3( 0.1 * uGlow ), 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    vec3 before = gl_FragColor.rgb;
    gl_FragColor = vec4( vec3( 0.1 * uGlow ) * ( 1.0 - alpha ) + light, 1.0 );
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    gl_FragColor = vec4( max( gl_FragColor.rgb - before * ( 1.0 - alpha ), 0.0 ), alpha );
  }
  #endif
`;

export interface FxMaterialOptions {
  name: string;
  shared: FxUniforms;
  vertex: string;
  fragment: string;
  uniforms?: Record<string, IUniform>;
  side?: Side;
  /** Decals: pulled towards the camera so that they never fight with the road. */
  decal?: boolean;
  /** Solid cut-outs (leaves, stones) write depth and need no blending. */
  solid?: boolean;
}

export function createFxMaterial(o: FxMaterialOptions): ShaderMaterial {
  const material = new ShaderMaterial({
    name: o.name,
    uniforms: Object.assign(UniformsUtils.merge([UniformsLib.fog, UniformsLib.lights]), o.shared, o.uniforms),
    vertexShader: o.vertex,
    fragmentShader: o.fragment,
    fog: true,
    lights: true,
    transparent: !o.solid,
    depthWrite: !!o.solid,
    premultipliedAlpha: !o.solid,
    polygonOffset: !!o.decal,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
  });
  if (o.side !== undefined) material.side = o.side;
  return material;
}

/** Exposure for which the brightness of flames, sparks and lamps was chosen. */
const EXPOSURE = 2.1;

/** Keeps the uniforms that depend on the target and on the exposure right for whatever is being rendered. */
export function trackView(mesh: Object3D, uniforms: FxUniforms): void {
  mesh.onBeforeRender = (renderer: WebGLRenderer, _scene, camera) => {
    const target = renderer.getRenderTarget();
    const height = target ? target.height : renderer.domElement.height;
    // projection[5] is 1 / tan(fov / 2).
    uniforms.uPixel.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, height));
    // At night the picture is exposed much longer. Flames may then look brighter than by day, but not blinding.
    uniforms.uGlow.value = Math.pow(EXPOSURE / Math.max(0.1, renderer.toneMappingExposure), 0.85);
  };
}

// ------------------------------------------------------------------ buffers

/**
 * Uploads only the floats that changed. The range grows until three has really sent it, because the game may update
 * several times between two pictures. One range object that survives keeps the render loop free of garbage.
 */
export class UploadRange {
  private readonly range = { start: 0, count: 0 };

  constructor(private readonly buffer: InterleavedBuffer) {
    buffer.updateRanges.push(this.range);
    // three calls this after an upload and would drop the object.
    buffer.clearUpdateRanges = () => {
      this.range.count = 0;
    };
  }

  add(start: number, count: number): void {
    if (count <= 0) return;
    const { range } = this;
    const end = Math.max(start + count, range.count > 0 ? range.start + range.count : 0);
    range.start = range.count > 0 ? Math.min(start, range.start) : start;
    range.count = end - range.start;
    this.buffer.needsUpdate = true;
  }
}

export interface InstancedOptions {
  name: string;
  capacity: number;
  /** Floats per instance: attribute name to size, in memory order. */
  layout: Record<string, number>;
  /** Corners of the shared shape, xyz. */
  shape: { position: readonly number[]; index: readonly number[] };
  material: ShaderMaterial;
  order: number;
}

/** One draw call of many copies of a small shape. `data` is rewritten by the owner, `commit` shows it. */
export class InstancedLayer {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly data: Float32Array;
  readonly stride: number;
  readonly capacity: number;
  /** For owners that rewrite only part of the data. */
  readonly upload: UploadRange;

  constructor(o: InstancedOptions) {
    const geometry = new InstancedBufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(o.shape.position), 3));
    geometry.setIndex([...o.shape.index]);
    this.capacity = o.capacity;
    this.stride = Object.values(o.layout).reduce((sum, size) => sum + size, 0);
    this.data = new Float32Array(this.stride * o.capacity);
    const buffer = new InstancedInterleavedBuffer(this.data, this.stride, 1).setUsage(DynamicDrawUsage);
    let offset = 0;
    for (const [name, size] of Object.entries(o.layout)) {
      geometry.setAttribute(name, new InterleavedBufferAttribute(buffer, size, offset));
      offset += size;
    }
    geometry.instanceCount = 0;
    this.upload = new UploadRange(buffer);
    this.mesh = new Mesh(geometry, o.material);
    this.mesh.name = o.name;
    this.mesh.renderOrder = o.order;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.visible = false;
  }

  commit(count: number): void {
    this.mesh.geometry.instanceCount = count;
    this.mesh.visible = count > 0;
    this.upload.add(0, count * this.stride);
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

export const QUAD = { position: [-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], index: [0, 1, 2, 0, 2, 3] };

/** An octagon with a centre point: 17 % less overdraw than a quad for round sprites, and smoother shade across it. */
export const DISC = ((): { position: number[]; index: number[] } => {
  const position = [0, 0, 0];
  const index: number[] = [];
  const r = 1 / Math.cos(Math.PI / 8);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    position.push(Math.cos(a) * r, Math.sin(a) * r, 0);
    index.push(0, i + 1, ((i + 1) % 8) + 1);
  }
  return { position, index };
})();

// ------------------------------------------------------------------ emission

/**
 * Evenly spaced emission instants that carry over from frame to frame, so a car at 75 m/s leaves the same unbroken
 * trail at 30 and at 144 frames per second.
 */
export class Pulse {
  private phase = Math.random();
  private left = 0;
  private step = 0;
  private at = 0;

  /** `rate` per second. Then call `next()` until it returns a negative number. */
  start(rate: number, dt: number): void {
    const amount = rate * dt;
    this.left = Math.floor(this.phase + amount);
    this.step = amount > 0 ? 1 / amount : 0;
    this.at = (1 - this.phase) * this.step;
    this.phase = this.phase + amount - this.left;
  }

  /** Fraction of the frame, 0 = its beginning and 1 = now, or -1 when there is nothing left to emit. */
  next(): number {
    if (this.left <= 0) return -1;
    this.left--;
    const f = Math.min(1, this.at);
    this.at += this.step;
    return f;
  }
}
