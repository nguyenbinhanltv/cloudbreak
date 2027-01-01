import {
  BufferAttribute,
  BufferGeometry,
  Color,
  GLSL3,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  MeshDepthMaterial,
  MeshStandardMaterial,
  NearestFilter,
  NoBlending,
  OrthographicCamera,
  Scene,
  ShaderMaterial,
  Vector2,
  Vector3,
  Vector4,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { atOnce, type Steps } from '../../core/pace';
import { disposeLater } from './skyBake';
import { LEAF_AGE, LEAF_GLOW, LEAF_LIGHTING, LEAF_PARS, PLANT_TABLE, leafCover, swap, type FoliageUniforms } from './foliage';

/**
 * Distant plants as pictures.
 *
 * The pictures are taken at load time from the finest meshes: from all round every plant, from below, from the side and
 * from above. They hold colour, normals, occlusion and depth, so the hillside is lit by the same light as the trees at
 * the road. The same pictures, turned to the sun, also cast the shadows of the near trees.
 *
 * What is drawn lies between the pictures: up to three neighbours are mixed, with shares that change smoothly with the
 * direction of view. So that they show the same branch at the same place, every pixel follows its line of sight to where
 * it meets the plant in each picture; for that the depth goes on beyond the outline (`spreadDepth`).
 * The idea of octahedral impostors is by Ryan Brucks (shaderbits.com), that of their depth by Max Roetzler (IMP); the
 * form with three pictures and a filled depth was described for three.js by Vladislav Kruteniuk (kvyverse.com).
 */
export const AZIMUTHS = 8;
export const ELEVATIONS = [-12, 18, 50] as const;
const STEP = ((Math.PI * 2) / AZIMUTHS).toFixed(9);
const BORDER = 3;
const TILTS = ELEVATIONS.length;

export interface ImpostorSource {
  geometry: BufferGeometry;
  albedo: Texture;
  /** Share of the light from behind that the leaves let through, by default that of broad leaves. */
  glow?: number;
}

const BROAD_LEAF_GLOW = 0.62;

export interface ImpostorAtlas {
  /** Colour (its square root) and cover, multiplied by the cover. */
  colour: WebGLRenderTarget;
  /** Normal (xy) and occlusion, multiplied by the cover, and the depth, which is not and has no holes. */
  data: WebGLRenderTarget;
  /** Per picture strip: corner, width of one picture and height, in texture coordinates. */
  rects: Vector4[];
  /** Per picture strip: half width and half height in metres. */
  extents: Vector4[];
  /** Per plant: middle of the picture and radius. */
  centres: Vector4[];
  /** Per plant: height of the crown's middle over the picture's middle, crown half width and half height, and its glow when any plant has its own. */
  crowns: Vector4[];
  /** Pixels per metre. */
  density: number;
}

const CAPTURE_VERTEX = /* glsl */ `
in vec4 aShade;
uniform vec3 uCentre;
uniform vec2 uHalf;
uniform vec2 uInner;
uniform vec2 uTilt;
uniform float uRadius;
out vec2 vLeafUv;
out vec3 vSide;
out vec4 vShade;
out float vDepth;
void main() {
	float turn = float( gl_InstanceID ) * ${STEP};
	vec3 right = vec3( cos( turn ), 0.0, - sin( turn ) );
	vec3 dir = vec3( sin( turn ) * uTilt.y, uTilt.x, cos( turn ) * uTilt.y );
	vec3 up = cross( dir, right );
	vec3 p = position - uCentre;
	vec3 q = vec3( dot( p, right ), dot( p, up ), dot( p, dir ) );
	vSide = vec3( dot( normal, right ), dot( normal, up ), dot( normal, dir ) );
	vLeafUv = uv;
	vShade = aShade;
	vDepth = q.z / uRadius;
	float x = ( float( gl_InstanceID ) + 0.5 + 0.5 * q.x / uHalf.x * uInner.x ) / ${AZIMUTHS}.0;
	gl_Position = vec4( x * 2.0 - 1.0, q.y / uHalf.y * uInner.y, - vDepth * 0.95, 1.0 );
}
`;

const CAPTURE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uAlbedo;
in vec2 vLeafUv;
in vec3 vSide;
in vec4 vShade;
in float vDepth;
layout( location = 0 ) out vec4 oColour;
layout( location = 1 ) out vec4 oData;
${LEAF_AGE}
void main() {
	vec4 leaf = texture( uAlbedo, vLeafUv );
	if ( leaf.a < 0.5 ) discard;
	bool isWood = vShade.b > 0.95;
	vec3 n = normalize( vSide );
	// What looks away from the viewer is lit as if it just touched the outline.
	n.xy *= n.z < 0.0 ? inversesqrt( max( dot( n.xy, n.xy ), 1e-4 ) ) : 1.0;
	oColour = vec4( sqrt( clamp( leaf.rgb * ( isWood ? vec3( 1.0 ) : leafAge( vShade ) ), 0.0, 1.0 ) ), 1.0 );
	oData = vec4( n.xy * 0.5 + 0.5, vShade.r, vDepth * 0.5 + 0.5 );
}
`;

const REDUCE_FRAGMENT = /* glsl */ `
precision highp float;
uniform sampler2D uSource;
uniform vec2 uOrigin;
out vec4 oMean;
void main() {
	ivec2 at = ivec2( gl_FragCoord.xy - uOrigin ) * SHARP;
	vec4 sum = vec4( 0.0 );
	for ( int i = 0; i < SHARP; i ++ ) for ( int k = 0; k < SHARP; k ++ ) sum += texelFetch( uSource, at + ivec2( i, k ), 0 );
	oMean = sum / float( SHARP * SHARP );
}
`;

const SPREAD_VERTEX = /* glsl */ `
in vec4 aCell;
flat out ivec4 vCell;
void main() {
	vCell = ivec4( aCell );
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

/**
 * Finds the nearest point of the plant for every point of its picture, in jumps of 128, 64 … 1 pixels. A point is kept in
 * 32 bits: 12 for x, 12 for y and 8 for the depth there. STAGE 0 marks the plant itself, 1 is a jump, 2 writes the result.
 */
const SPREAD_FRAGMENT = /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uColour;
uniform sampler2D uData;
uniform sampler2D uNearest;
uniform int uJump;
flat in ivec4 vCell;
out vec4 oValue;
void main() {
	ivec2 at = ivec2( gl_FragCoord.xy );
	#if STAGE == 0
		float cover = texelFetch( uColour, at, 0 ).a;
		oValue = cover < 0.35 ? vec4( 1.0 ) : vec4( ivec4( at & 255, ( at.x >> 8 ) | ( ( at.y >> 8 ) << 4 ), 0 ) ) / 255.0;
		if ( cover >= 0.35 ) oValue.a = texelFetch( uData, at, 0 ).a / cover;
	#elif STAGE == 1
		oValue = vec4( 1.0 );
		int least = 1 << 28;
		for ( int y = - 1; y <= 1; y ++ ) for ( int x = - 1; x <= 1; x ++ ) {
			ivec2 there = at + ivec2( x, y ) * uJump;
			if ( any( lessThan( there, vCell.xy ) ) || any( greaterThanEqual( there, vCell.zw ) ) ) continue;
			vec4 stored = texelFetch( uNearest, there, 0 );
			ivec3 bits = ivec3( stored.rgb * 255.0 + 0.5 );
			if ( bits.b == 255 ) continue;
			ivec2 way = ( bits.rg | ( ( ivec2( bits.b, bits.b >> 4 ) & 15 ) << 8 ) ) - at;
			int length2 = way.x * way.x + way.y * way.y;
			if ( length2 < least ) { least = length2; oValue = stored; }
		}
	#else
		vec4 stored = texelFetch( uNearest, at, 0 );
		oValue = vec4( texelFetch( uData, at, 0 ).rgb, stored.b > 0.999 ? 0.5 : stored.a );
	#endif
}
`;

interface Strip { plant: number; tilt: number; halfW: number; halfH: number; sharp: number; x: number; y: number; w: number; h: number }

/** Places all strips on shelves; returns the height they need. */
function shelve(strips: Strip[], density: number, width: number): number {
  for (const s of strips) {
    s.w = (Math.ceil(2 * s.halfW * density * s.sharp) + 2 * BORDER) * AZIMUTHS;
    s.h = Math.ceil(2 * s.halfH * density * s.sharp) + 2 * BORDER;
  }
  const order = [...strips].sort((a, b) => b.h - a.h);
  const shelves: { y: number; h: number; x: number }[] = [];
  let top = 0;
  for (const s of order) {
    if (s.w > width) return Infinity;
    let shelf = shelves.find((q) => q.x + s.w <= width);
    if (!shelf) {
      shelf = { y: top, h: s.h, x: 0 };
      top += s.h;
      shelves.push(shelf);
    }
    s.x = shelf.x;
    s.y = shelf.y;
    shelf.x += s.w;
  }
  return top;
}

/** Takes the pictures. `size` is the edge of the square texture. */
export const bakeImpostors = (renderer: WebGLRenderer, sources: readonly ImpostorSource[], size: number): ImpostorAtlas => atOnce(takingPictures(renderer, sources, size));

/** The same in steps. None of them comes while the renderer is set up for the pictures. */
export function* takingPictures(renderer: WebGLRenderer, sources: readonly ImpostorSource[], size: number): Steps<ImpostorAtlas> {
  const centres: Vector4[] = [];
  const crowns: Vector4[] = [];
  const strips: Strip[] = [];
  for (const [plant, { geometry }] of sources.entries()) {
    yield;
    const p = geometry.getAttribute('position');
    const shade = geometry.getAttribute('aShade');
    const lo = new Vector3(Infinity, Infinity, Infinity);
    const hi = lo.clone().negate();
    const crownLo = lo.clone();
    const crownHi = hi.clone();
    const v = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (v.y < -0.5) v.y = -0.5;
      lo.min(v);
      hi.max(v);
      if (shade.getZ(i) < 0.95 && v.y > 0) {
        crownLo.min(v);
        crownHi.max(v);
      }
    }
    const c = lo.clone().add(hi).multiplyScalar(0.5);
    let radius = 0;
    const half = ELEVATIONS.map(() => ({ w: 0, h: 0 }));
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      if (v.y < -0.5) v.y = -0.5;
      v.sub(c);
      radius = Math.max(radius, v.length());
      for (let a = 0; a < AZIMUTHS; a++) {
        const sin = Math.sin((a * Math.PI * 2) / AZIMUTHS);
        const cos = Math.cos((a * Math.PI * 2) / AZIMUTHS);
        const x = Math.abs(v.x * cos - v.z * sin);
        const away = v.x * sin + v.z * cos;
        for (let e = 0; e < TILTS; e++) {
          const t = (ELEVATIONS[e] * Math.PI) / 180;
          half[e].w = Math.max(half[e].w, x);
          half[e].h = Math.max(half[e].h, Math.abs(v.y * Math.cos(t) - away * Math.sin(t)));
        }
      }
    }
    centres.push(new Vector4(c.x, c.y, c.z, radius));
    // Leaves on the trunk belong to climbers: the crown is what is wide.
    const middle = crownLo.y + (crownHi.y - crownLo.y) * 0.62;
    crowns.push(new Vector4(middle - c.y, Math.max(0.5, (crownHi.x - crownLo.x + crownHi.z - crownLo.z) * 0.25 * 0.86), Math.max(0.5, (crownHi.y - crownLo.y) * 0.4), 0));
    // Small plants change to their pictures nearer to the camera and need finer ones.
    const sharp = Math.min(1.7, Math.max(1, 9 / (hi.y - lo.y)));
    half.forEach((q, tilt) => strips.push({ plant, tilt, halfW: q.w, halfH: q.h, sharp, x: 0, y: 0, w: 0, h: 0 }));
  }
  yield;

  if (sources.some((q) => q.glow !== undefined)) sources.forEach((q, i) => (crowns[i].w = q.glow ?? BROAD_LEAF_GLOW));

  let low = 0.5;
  let high = 40;
  for (let i = 0; i < 18; i++) {
    const mid = (low + high) / 2;
    if (shelve(strips, mid, size) <= size) low = mid;
    else high = mid;
  }
  shelve(strips, low, size);

  const sharp = 3;
  const smooth = { depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 2 };
  const exact = { depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: NearestFilter, magFilter: NearestFilter };
  const colour = new WebGLRenderTarget(size, size, smooth);
  const data = new WebGLRenderTarget(size, size, smooth);
  const raw = new WebGLRenderTarget(size, size, exact);
  const big = new WebGLRenderTarget(Math.max(...strips.map((s) => s.w)) * sharp, Math.max(...strips.map((s) => s.h)) * sharp, {
    count: 2, depthBuffer: true, stencilBuffer: false, generateMipmaps: false, minFilter: NearestFilter, magFilter: NearestFilter,
  });
  const capture = new ShaderMaterial({
    glslVersion: GLSL3, vertexShader: CAPTURE_VERTEX, fragmentShader: CAPTURE_FRAGMENT, side: 2, blending: NoBlending,
    uniforms: { uAlbedo: { value: null }, uCentre: { value: new Vector3() }, uHalf: { value: new Vector2() }, uInner: { value: new Vector2() }, uTilt: { value: new Vector2() }, uRadius: { value: 1 } },
  });
  const reduce = new ShaderMaterial({
    glslVersion: GLSL3, vertexShader: 'void main() { gl_Position = vec4( position.xy, 0.0, 1.0 ); }', fragmentShader: REDUCE_FRAGMENT,
    defines: { SHARP: sharp }, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: { uSource: { value: null }, uOrigin: { value: new Vector2() } },
  });
  const quad = createQuad();
  const scene = new Scene();
  const mesh = new Mesh<BufferGeometry, ShaderMaterial>(quad, capture);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const before = { target: renderer.getRenderTarget(), auto: renderer.autoClear, colour: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(), shadows: renderer.shadowMap.autoUpdate };
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);
  for (const target of [colour, raw]) {
    renderer.setRenderTarget(target);
    renderer.clear(true, false, false);
  }
  // three.js makes the smaller copies of a texture after every single draw into it: once, after the last one, is enough.
  colour.texture.generateMipmaps = false;
  const rects: Vector4[] = [];
  const extents: Vector4[] = [];
  const instanced = sources.map(({ geometry }) => {
    const g = new InstancedBufferGeometry();
    g.setIndex(geometry.index);
    for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
    g.instanceCount = AZIMUTHS;
    return g;
  });
  strips.forEach((s, i) => {
    const c = centres[s.plant];
    const w = s.w / AZIMUTHS;
    const u = capture.uniforms;
    u.uAlbedo.value = sources[s.plant].albedo;
    u.uCentre.value.set(c.x, c.y, c.z);
    u.uHalf.value.set(s.halfW, s.halfH);
    u.uInner.value.set((w - 2 * BORDER) / w, (s.h - 2 * BORDER) / s.h);
    u.uTilt.value.set(Math.sin((ELEVATIONS[s.tilt] * Math.PI) / 180), Math.cos((ELEVATIONS[s.tilt] * Math.PI) / 180));
    u.uRadius.value = c.w;
    big.viewport.set(0, 0, s.w * sharp, s.h * sharp);
    renderer.setRenderTarget(big);
    renderer.clear(true, true, false);
    mesh.geometry = instanced[s.plant];
    mesh.material = capture;
    renderer.render(scene, camera);
    reduce.uniforms.uOrigin.value.set(s.x, s.y);
    mesh.geometry = quad;
    mesh.material = reduce;
    if (i === strips.length - 1) colour.texture.generateMipmaps = true;
    [colour, raw].forEach((target, k) => {
      target.viewport.set(s.x, s.y, s.w, s.h);
      reduce.uniforms.uSource.value = big.textures[k];
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
    });
    rects[s.plant * TILTS + s.tilt] = new Vector4(s.x / size, s.y / size, w / size, s.h / size);
    extents[s.plant * TILTS + s.tilt] = new Vector4((s.halfW * w) / (w - 2 * BORDER), (s.halfH * s.h) / (s.h - 2 * BORDER), 0, 0);
  });
  colour.viewport.set(0, 0, size, size);
  spreadDepth(renderer, { scene, camera, mesh }, { colour: colour.texture, raw: raw.texture, data, strips, size });
  renderer.setRenderTarget(before.target);
  renderer.autoClear = before.auto;
  renderer.setClearColor(before.colour, before.alpha);
  renderer.shadowMap.autoUpdate = before.shadows;
  big.dispose();
  raw.dispose();
  disposeLater([capture, reduce]);
  quad.dispose();
  // Together with what they sent to the graphics card: three.js gives back only what it has drawn, so a plant that never comes
  // near in a race would leave its mesh there for good. The others send theirs again with their first picture.
  for (const g of instanced) g.dispose();
  return { colour, data, rects, extents, centres, crowns, density: low };
}

interface Stage { scene: Scene; camera: OrthographicCamera; mesh: Mesh<BufferGeometry, ShaderMaterial> }

/**
 * A line of sight that passes a trunk in one picture may meet it in the next, so the depth has to be known beside the
 * outline, too: every empty point gets that of the nearest point of the plant in the same picture.
 */
function spreadDepth(renderer: WebGLRenderer, { scene, camera, mesh }: Stage, o: { colour: Texture; raw: Texture; data: WebGLRenderTarget; strips: readonly Strip[]; size: number }): void {
  const { strips, size } = o;
  const position = new Float32Array(strips.length * AZIMUTHS * 12);
  const cell = new Float32Array(strips.length * AZIMUTHS * 16);
  const index: number[] = [];
  let n = 0;
  let largest = 1;
  for (const s of strips) {
    const w = s.w / AZIMUTHS;
    largest = Math.max(largest, w, s.h);
    for (let a = 0; a < AZIMUTHS; a++, n++) {
      const box = [s.x + a * w, s.y, s.x + (a + 1) * w, s.y + s.h];
      for (let k = 0; k < 4; k++) {
        const right = k === 1 || k === 2;
        position.set([(box[right ? 2 : 0] / size) * 2 - 1, (box[k > 1 ? 3 : 1] / size) * 2 - 1, 0], n * 12 + k * 3);
        cell.set(box, n * 16 + k * 4);
      }
      index.push(n * 4, n * 4 + 1, n * 4 + 2, n * 4, n * 4 + 2, n * 4 + 3);
    }
  }
  const cells = new BufferGeometry();
  cells.setAttribute('position', new BufferAttribute(position, 3));
  cells.setAttribute('aCell', new BufferAttribute(cell, 4));
  cells.setIndex(index);
  const nearest = [0, 1].map(() => new WebGLRenderTarget(size, size, { depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: NearestFilter, magFilter: NearestFilter }));
  const stages = [0, 1, 2].map((stage) => new ShaderMaterial({
    glslVersion: GLSL3, vertexShader: SPREAD_VERTEX, fragmentShader: SPREAD_FRAGMENT, defines: { STAGE: stage }, depthTest: false, depthWrite: false, blending: NoBlending,
    uniforms: { uColour: { value: o.colour }, uData: { value: o.raw }, uNearest: { value: null }, uJump: { value: 0 } },
  }));
  mesh.geometry = cells;
  const draw = (stage: number, into: WebGLRenderTarget, from: Texture | null, jump = 0): void => {
    const m = (mesh.material = stages[stage]);
    m.uniforms.uNearest.value = from;
    m.uniforms.uJump.value = jump;
    renderer.setRenderTarget(into);
    renderer.render(scene, camera);
  };
  let [now, next] = nearest;
  draw(0, now, null);
  for (let jump = 2 ** Math.max(0, Math.ceil(Math.log2(largest)) - 1); jump >= 1; jump /= 2) {
    draw(1, next, now.texture, jump);
    [now, next] = [next, now];
  }
  renderer.setRenderTarget(o.data);
  renderer.clear(true, false, false);
  draw(2, o.data, now.texture);
  for (const x of [cells, ...nearest]) x.dispose();
  disposeLater(stages);
}

/** Two triangles from -1 to 1. */
export function createQuad(): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

const atlasUniforms = (atlas: ImpostorAtlas) => ({
  uViewColour: { value: atlas.colour.texture },
  uViewData: { value: atlas.data.texture },
  uViewRects: { value: atlas.rects },
  uViewExtents: { value: atlas.extents },
  uViewCentres: { value: atlas.centres },
  uViewCrowns: { value: atlas.crowns },
});

const pictureVertex = (atlas: ImpostorAtlas): string => /* glsl */ `
${PLANT_TABLE}
uniform vec4 uViewRects[ ${atlas.rects.length} ];
uniform vec4 uViewExtents[ ${atlas.rects.length} ];
uniform vec4 uViewCentres[ ${atlas.centres.length} ];
uniform vec4 uViewCrowns[ ${atlas.centres.length} ];
uniform vec3 uSunDir;
uniform vec4 uWind;

/** Middle of the picture in the world. */
vec3 pictureCentre( Plant plant, vec3 centre ) {
	float c = cos( plant.yaw ), s = sin( plant.yaw );
	vec3 p = vec3( c * centre.x + s * centre.z, centre.y * plant.stretch, c * centre.z - s * centre.x ) * plant.scale;
	p.xz += plant.lean * p.y;
	return plant.at + p;
}

`;

/** Half of the way over which one picture turns into the next: in shares of the way between two directions, and in sines of the height. */
const SOFT_TURN = 0.34;
const SOFT_TILT = 0.14;

const degrees = (list: readonly number[], f: (angle: number) => number): string => list.map((e) => f((e * Math.PI) / 180).toFixed(5)).join(', ');

/**
 * Varyings of both shaders. All is seen from the plant: metres at its own size, z towards the direction of the first picture.
 * Up to three pictures, by their number: `vRect` is the place in the atlas (corner, size), `vCast` the point where the line
 * of sight meets the plane of the picture (xy / z), `vSlip` how far a point one radius before that plane is moved, `vWay`
 * the direction the picture was taken from (sine, cosine of the turn; sine, cosine of the height).
 */
const pictureVaryings = (glows: boolean): string => /* glsl */ `
varying vec4 vPoint;
varying vec3 vCast[ 3 ];
varying vec2 vSlip[ 3 ];
flat varying vec4 vRect[ 3 ];
flat varying vec4 vWay[ 3 ];
flat varying vec3 vShare;
flat varying vec4 vEye;
flat varying vec3 vTint;
flat varying vec2 vTurn;
flat varying vec4 vCrown;
flat varying vec4 vLight;
${glows ? 'flat varying float vGlow;' : ''}
`;

/** Trees beyond the reach of their meshes. With `steps` 2 the lines of sight are followed more exactly than with 1. */
export function createImpostorMaterial(uniforms: FoliageUniforms, atlas: ImpostorAtlas, smoothEdges: boolean, steps: 1 | 2 = 2): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  material.name = 'foliage-impostor';
  material.defines = { ...material.defines, LAND_BY_VERTEX: '' };
  material.alphaToCoverage = smoothEdges;
  const own = { ...uniforms, ...atlasUniforms(atlas) };
  const glows = atlas.crowns.some((c) => c.w > 0);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    let v = shader.vertexShader;
    v = swap(v, '#include <common>', `#include <common>
${pictureVertex(atlas)}
${pictureVaryings(glows)}
const float TILT_SIN[ ${TILTS} ] = float[ ${TILTS} ]( ${degrees(ELEVATIONS, Math.sin)} );
const float TILT_COS[ ${TILTS} ] = float[ ${TILTS} ]( ${degrees(ELEVATIONS, Math.cos)} );

/** Where picture \`n\` is, and what the line of sight from the eye through \`point\` meets in it. */
void aim( int n, int strip, int row, float column, vec2 turned, vec3 eye, vec3 point, float radius ) {
	vec4 rect = uViewRects[ strip + row ];
	vec2 extent = uViewExtents[ strip + row ].xy;
	vec3 right = vec3( turned.y, 0.0, - turned.x );
	vec3 front = vec3( turned.x * TILT_COS[ row ], TILT_SIN[ row ], turned.y * TILT_COS[ row ] );
	vec3 up = cross( front, right );
	// Both parts of the quotient change evenly over the card, so it is exact in every pixel.
	vec3 line = point - eye;
	float before = dot( point, front ), along = dot( line, front );
	vec3 meets = eye * before - point * dot( eye, front );
	vCast[ n ] = vec3( vec2( dot( meets, right ), dot( meets, up ) ) / extent * 0.5 + 0.5 * along, along );
	vSlip[ n ] = vec2( dot( line, right ), dot( line, up ) ) / ( extent * along ) * 0.5 * radius;
	vRect[ n ] = vec4( rect.x + column * rect.z, rect.yzw );
	vWay[ n ] = vec4( turned, TILT_SIN[ row ], TILT_COS[ row ] );
}`);
    v = swap(v, '#include <beginnormal_vertex>', 'vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );');
    v = swap(v, '#include <begin_vertex>', /* glsl */ `
	Plant plant = readPlant();
	vec4 middle = uViewCentres[ plant.variant ];
	vec3 centre = pictureCentre( plant, middle.xyz );
	vec3 to = cameraPosition - centre;
	float away = length( to );
	to /= away;
	// The view lies between two directions and two heights. Neighbouring trees do not change at the same moment.
	float turn = mod( ( atan( to.x, to.z ) - plant.yaw ) / ${STEP}, ${AZIMUTHS}.0 );
	float first = min( floor( turn ), ${AZIMUTHS - 1}.0 );
	float second = first > ${AZIMUTHS - 1.5} ? 0.0 : first + 1.0;
	float lift = to.y + ( plant.phase - 0.5 ) * 0.12;
	int row = lift < 0.305 ? 0 : 1;
	float edge = row == 0 ? 0.05 : 0.56;
	float aside = smoothstep( ${0.5 - SOFT_TURN}, ${0.5 + SOFT_TURN}, turn - first ), above = smoothstep( edge - ${SOFT_TILT}, edge + ${SOFT_TILT}, lift );
	// The picture with the larger share of the way comes third: the next direction, or the next height.
	bool besides = aside > above;
	vShare = vec3( 1.0 - max( aside, above ), min( aside, above ), abs( aside - above ) );
	int strip = plant.variant * ${TILTS};
	vec2 lower = uViewExtents[ strip + row ].xy, upper = uViewExtents[ strip + row + 1 ].xy;
	vec2 extent = 1.03 * ( above <= 0.0 ? lower : above >= 1.0 ? upper : max( lower, upper ) );
	float ahead = min( middle.w * plant.scale * 0.35, away * 0.2 );
	vec3 side = normalize( vec3( to.z, 0.0, - to.x ) + vec3( 1e-5, 0.0, 0.0 ) );
	vec3 upward = cross( to, side );
	// The same point of the card and the same eye as the pictures know them.
	float around = first * ${STEP} + plant.yaw;
	vTurn = vec2( sin( around ), cos( around ) );
	vec3 point = side * ( position.x * extent.x ) + upward * ( position.y * extent.y ) + to * ( ahead / plant.scale );
	point = vec3( point.x * vTurn.y - point.z * vTurn.x, point.y, point.x * vTurn.x + point.z * vTurn.y );
	vec3 eye = vec3( to.x * vTurn.y - to.z * vTurn.x, to.y, to.x * vTurn.x + to.z * vTurn.y ) * ( away / plant.scale );
	vec2 straight = vec2( 0.0, 1.0 ), next = vec2( ${Math.sin((Math.PI * 2) / AZIMUTHS).toFixed(6)}, ${Math.cos((Math.PI * 2) / AZIMUTHS).toFixed(6)} );
	aim( 0, strip, row, first, straight, eye, point, middle.w );
	aim( 1, strip, row + 1, second, next, eye, point, middle.w );
	aim( 2, strip, besides ? row : row + 1, besides ? second : first, besides ? next : straight, eye, point, middle.w );
	vEye = vec4( eye, ahead / plant.scale );
	// Far crowns stand for their neighbours as well.
	extent *= plant.scale * vec2( 1.0 + 0.3 * smoothstep( 320.0, 950.0, away ), plant.stretch );
	vec3 transformed = centre + side * ( position.x * extent.x ) + upward * ( position.y * extent.y ) + to * ahead;
	transformed.xz += uWind.xy * ( uWind.z * 0.0022 * extent.y * ( position.y + 1.0 ) * sin( uWind.w * 0.9 + plant.phase * 9.0 + dot( plant.at.xz, vec2( 0.043, 0.061 ) ) ) * 4.0 );
	vPoint = vec4( point, transformed.y - plant.at.y - plant.ground );
	vCrown = vec4( uViewCrowns[ plant.variant ].xyz, plant.scale );
	vTint = plant.tint;
	vLight = vec4( plant.sun, plant.sky, readFade(), middle.w );${glows ? '\n	vGlow = uViewCrowns[ plant.variant ].w;' : ''}`);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = swap(f, '#include <common>', `#include <common>
uniform sampler2D uViewColour;
uniform sampler2D uViewData;
uniform vec3 uSunDir;
${pictureVaryings(glows)}
${LEAF_PARS}
/** Sums over the pictures, by their shares, and the best cover. */
vec4 seenColour = vec4( 0.0 );
vec3 seenNormal = vec3( 0.0 );
vec2 seenRest = vec2( 0.0 );
float seenShare = 0.0, seenMost = 0.0;

/** Adds one picture. What the line of sight meets lies before the plane of the picture or behind it, so it is shown elsewhere in it. */
void lookAt( vec3 meets, vec2 slip, vec4 rect, vec4 way, float share, float mip ) {
	vec2 start = meets.xy / meets.z, at = start;
	float depth = 0.0;
	for ( int i = 0; i < ${steps}; i ++ ) {
		depth = textureLod( uViewData, rect.xy + clamp( at, 0.01, 0.99 ) * rect.zw, floor( mip + 0.5 ) ).a * 2.0 - 1.0;
		at = start + slip * depth;
	}
	vec2 spot = rect.xy + clamp( at, 0.01, 0.99 ) * rect.zw;
	vec4 colour = textureLod( uViewColour, spot, mip );
	colour *= step( abs( at.x - 0.5 ), 0.5 ) * step( abs( at.y - 0.5 ), 0.5 );
	if ( colour.a < 0.004 ) {
		seenShare += share;
		return;
	}
	vec4 data = textureLod( uViewData, spot, mip );
	// A picture that has something else there than expected knows less about this line of sight than the others.
	vec2 miss = slip * ( data.a * 2.0 - 1.0 - depth ) * 64.0;
	share /= 1.0 + dot( miss, miss );
	seenShare += share;
	seenColour += colour * share;
	seenMost = max( seenMost, colour.a * min( 1.0, share * 3.0 ) );
	seenRest += vec2( data.z, depth * colour.a ) * share;
	vec2 n = clamp( data.xy / max( colour.a, 0.02 ) * 2.0 - 1.0, - 1.0, 1.0 );
	float ahead = sqrt( max( 0.0, 1.0 - dot( n, n ) ) ), flatly = ahead * way.w - n.y * way.z;
	seenNormal += vec3( way.y * n.x + way.x * flatly, way.w * n.y + way.z * ahead, way.y * flatly - way.x * n.x ) * ( share * colour.a );
}`);
    f = swap(f, '#include <map_fragment>', /* glsl */ `
	// Pixels of the picture per pixel of the screen. Taken before the depth moves anything: at its edges it would be far too much.
	vec2 middleSpot = vCast[ 0 ].xy / vCast[ 0 ].z;
	vec2 grain = max( abs( dFdx( middleSpot ) ), abs( dFdy( middleSpot ) ) );
	vec2 fine = grain * vRect[ 0 ].zw * vec2( textureSize( uViewColour, 0 ) );
	float pictureMip = max( 0.0, log2( max( fine.x, fine.y ) ) );
	for ( int n = 0; n < 3; n ++ ) if ( vShare[ n ] > 0.0 ) lookAt( vCast[ n ], vSlip[ n ], vRect[ n ], vWay[ n ], vShare[ n ], pictureMip );
	vec4 picture = seenColour / max( seenShare, 1e-4 );
	// Thin twigs never lie exactly on each other: one picture that is sure of them is enough.
	float cover = max( picture.a, seenMost ) * ( 1.0 + 0.16 * pictureMip );
	#ifdef ALPHA_TO_COVERAGE
		cover = clamp( ( cover - 0.5 ) / max( fwidth( cover ), 0.05 ) + 0.5, 0.0, 1.0 );
		if ( vLight.z < 1.0 ) cover *= clamp( vLight.z + ( foliageGrain( gl_FragCoord.xy ) - 0.5 ) * 0.25, 0.0, 1.0 );
		if ( cover < 0.04 ) discard;
		diffuseColor.a = cover;
	#else
		if ( cover < 0.5 || foliageGrain( gl_FragCoord.xy ) >= vLight.z + 0.001 ) discard;
	#endif
	vec3 leaf = picture.rgb / max( picture.a, 0.02 );
	seenRest /= max( seenColour.a, 1e-4 );
	vec3 seenPoint = vPoint.xyz + normalize( vEye.xyz - vPoint.xyz ) * ( seenRest.y * vLight.w - vEye.w );
	// The colour of the crown does not reach down to the bare trunk.
	diffuseColor.rgb = leaf * leaf * mix( vec3( 1.0 ), vTint, 0.3 + 0.7 * smoothstep( vCrown.x - vCrown.z * 1.5, vCrown.x - vCrown.z * 1.1, seenPoint.y ) );`);
    f = swap(f, '#include <roughnessmap_fragment>', '');
    f = swap(f, '#include <metalnessmap_fragment>', '');
    f = swap(f, '#include <normal_fragment_begin>', /* glsl */ `
	vec3 plantNormal = normalize( seenNormal + vec3( 0.0, 1e-5, 0.0 ) );
	vec3 plantSun = vec3( uSunDir.x * vTurn.y - uSunDir.z * vTurn.x, uSunDir.y, uSunDir.x * vTurn.x + uSunDir.z * vTurn.y );
	vec3 worldNormal = vec3( plantNormal.x * vTurn.y + plantNormal.z * vTurn.x, plantNormal.y, plantNormal.z * vTurn.y - plantNormal.x * vTurn.x );
	vec3 normal = normalize( ( viewMatrix * vec4( worldNormal, 0.0 ) ).xyz );
	vec3 nonPerturbedNormal = normal;
	float roughnessFactor = roughness;
	float metalnessFactor = 0.0;
	float open = mix( vLight.y, 1.0, smoothstep( 1.5, 10.5, vPoint.w ) );
	leafOcclusion = clamp( seenRest.x, 0.0, 1.0 ) * open;
	// How much crown the sun has to cross before it gets here.
	vec3 inside = ( seenPoint - vec3( 0.0, vCrown.x, 0.0 ) ) / vCrown.yzy;
	vec3 ray = plantSun / vCrown.yzy;
	float rayA = dot( ray, ray ), rayB = dot( inside, ray ), rayC = dot( inside, inside ) - 1.0;
	float within = rayB * rayB - rayA * rayC;
	float root = sqrt( max( within, 0.0 ) );
	float crossed = within <= 0.0 ? 0.0 : max( 0.0, root - rayB ) - max( 0.0, - root - rayB );
	leafSunlight = vLight.x * ( 0.25 + 0.75 * smoothstep( 0.05, 0.6, leafOcclusion ) ) * ( 0.2 + 0.8 * open ) * mix( 0.06, 1.0, exp( - 0.36 * crossed / rayA * vCrown.w ) ) * mix( smoothstep( - 0.35, 0.5, dot( worldNormal, uSunDir ) ), 1.0, 0.12 );
	leafOwnShade = 1.0;
	leafThrough = ${LEAF_GLOW} * ${glows ? 'vGlow' : BROAD_LEAF_GLOW};
${leafCover('normal')}`);
    f = swap(f, '#include <normal_fragment_maps>', '');
    f = swap(f, '#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${LEAF_LIGHTING}`);
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `foliage-impostor${atlas.rects.length}${smoothEdges ? 1 : 0}${glows ? 'g' : ''}${steps}`;
  return material;
}

/** The pictures turned to the sun, for the shadow map: two triangles per tree. */
export function createImpostorShadowMaterial(uniforms: FoliageUniforms, atlas: ImpostorAtlas): MeshDepthMaterial {
  const material = new MeshDepthMaterial({ side: 2 });
  material.name = 'foliage-impostor-shadow';
  const own = { ...uniforms, ...atlasUniforms(atlas) };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    let v = shader.vertexShader;
    v = swap(v, '#include <common>', `#include <common>\n${pictureVertex(atlas)}\nvarying vec2 vLeafUv;\nvarying float vStem;`);
    v = swap(v, '#include <begin_vertex>', /* glsl */ `
	Plant plant = readPlant();
	vec4 middle = uViewCentres[ plant.variant ];
	int strip = plant.variant * ${TILTS} + ( uSunDir.y < 0.05 ? 0 : uSunDir.y < 0.56 ? 1 : 2 );
	float turn = floor( mod( ( atan( uSunDir.x, uSunDir.z ) - plant.yaw ) / ${STEP} + 0.5, ${AZIMUTHS}.0 ) );
	vec4 rect = uViewRects[ strip ];
	vec2 cell = position.xy * 0.5 + 0.5;
	vLeafUv = rect.xy + vec2( ( turn + cell.x ) * rect.z, cell.y * rect.w );
	vec2 extent = uViewExtents[ strip ].xy * plant.scale * vec2( 1.0, plant.stretch );
	vec3 side = normalize( vec3( uSunDir.z, 0.0, - uSunDir.x ) );
	vec3 upward = cross( uSunDir, side );
	// The card stands behind the middle of the crown: leaves on the sunny side stay lit, the others fall into its shade.
	vec3 transformed = pictureCentre( plant, middle.xyz ) + side * ( position.x * extent.x ) + upward * ( position.y * extent.y ) - uSunDir * ( uViewCrowns[ plant.variant ].y * plant.scale * 0.3 );
	// The card leans towards the sun at its foot: what is under the ground must not come out of a wall in front of it.
	vStem = middle.y * plant.stretch * plant.scale + position.y * extent.y / max( 0.2, sqrt( 1.0 - uSunDir.y * uSunDir.y ) ) - plant.ground - 0.15;`);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = swap(f, '#include <common>', '#include <common>\nuniform sampler2D uViewColour;\nvarying vec2 vLeafUv;\nvarying float vStem;');
    f = swap(f, '#include <map_fragment>', 'if ( vStem < 0.0 || texture2D( uViewColour, vLeafUv ).a < 0.45 ) discard;');
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `foliage-impostor-shadow${atlas.rects.length}`;
  return material;
}
