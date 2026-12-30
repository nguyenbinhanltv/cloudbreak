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
import { LEAF_AGE, LEAF_GLOW, LEAF_LIGHTING, LEAF_PARS, PLANT_TABLE, swap, type FoliageUniforms } from './foliage';

/**
 * Distant plants as pictures.
 *
 * The pictures are taken at load time from the finest meshes: eight directions round every plant, from below, from the
 * side and from above. They hold colour, normals, occlusion and depth, so the hillside is lit by the same light as the
 * trees at the road. The same pictures, turned to the sun, also cast the shadows of the near trees.
 */
export const AZIMUTHS = 8;
export const ELEVATIONS = [-12, 18, 50] as const;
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
  target: WebGLRenderTarget;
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
	float turn = float( gl_InstanceID ) * 0.7853981634;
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
uniform sampler2D uColour;
uniform sampler2D uData;
uniform vec2 uOrigin;
layout( location = 0 ) out vec4 oColour;
layout( location = 1 ) out vec4 oData;
void main() {
	ivec2 at = ivec2( gl_FragCoord.xy - uOrigin ) * SHARP;
	vec4 a = vec4( 0.0 ), b = vec4( 0.0 );
	for ( int i = 0; i < SHARP; i ++ ) {
		for ( int k = 0; k < SHARP; k ++ ) {
			a += texelFetch( uColour, at + ivec2( i, k ), 0 );
			b += texelFetch( uData, at + ivec2( i, k ), 0 );
		}
	}
	oColour = a / float( SHARP * SHARP );
	oData = b / float( SHARP * SHARP );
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
export function bakeImpostors(renderer: WebGLRenderer, sources: readonly ImpostorSource[], size: number): ImpostorAtlas {
  const centres: Vector4[] = [];
  const crowns: Vector4[] = [];
  const strips: Strip[] = [];
  sources.forEach(({ geometry }, plant) => {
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
        const sin = Math.sin((a * Math.PI) / 4);
        const cos = Math.cos((a * Math.PI) / 4);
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
  });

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
  const options = { count: 2, depthBuffer: false, stencilBuffer: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, anisotropy: 2 };
  const target = new WebGLRenderTarget(size, size, options);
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
    uniforms: { uColour: { value: big.textures[0] }, uData: { value: big.textures[1] }, uOrigin: { value: new Vector2() } },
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
  renderer.setRenderTarget(target);
  renderer.clear(true, false, false);
  const rects: Vector4[] = [];
  const extents: Vector4[] = [];
  const instanced = sources.map(({ geometry }) => {
    const g = new InstancedBufferGeometry();
    g.setIndex(geometry.index);
    for (const [name, attribute] of Object.entries(geometry.attributes)) g.setAttribute(name, attribute);
    g.instanceCount = AZIMUTHS;
    return g;
  });
  for (const s of strips) {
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
    target.viewport.set(s.x, s.y, s.w, s.h);
    reduce.uniforms.uOrigin.value.set(s.x, s.y);
    renderer.setRenderTarget(target);
    mesh.geometry = quad;
    mesh.material = reduce;
    renderer.render(scene, camera);
    rects[s.plant * TILTS + s.tilt] = new Vector4(s.x / size, s.y / size, w / size, s.h / size);
    extents[s.plant * TILTS + s.tilt] = new Vector4((s.halfW * w) / (w - 2 * BORDER), (s.halfH * s.h) / (s.h - 2 * BORDER), 0, 0);
  }
  target.viewport.set(0, 0, size, size);
  renderer.setRenderTarget(before.target);
  renderer.autoClear = before.auto;
  renderer.setClearColor(before.colour, before.alpha);
  renderer.shadowMap.autoUpdate = before.shadows;
  big.dispose();
  capture.dispose();
  reduce.dispose();
  quad.dispose();
  // Together with what they sent to the graphics card: three.js gives back only what it has drawn, so a plant that never comes
  // near in a race would leave its mesh there for good. The others send theirs again with their first picture.
  for (const g of instanced) g.dispose();
  return { target, rects, extents, centres, crowns, density: low };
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
  uViewColour: { value: atlas.target.textures[0] },
  uViewData: { value: atlas.target.textures[1] },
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

/** Row of pictures for a direction of view (sine of its height). */
int pictureTilt( float up ) {
	return up < 0.05 ? 0 : up < 0.56 ? 1 : 2;
}
`;

/** Trees beyond the reach of their meshes. */
export function createImpostorMaterial(uniforms: FoliageUniforms, atlas: ImpostorAtlas, smoothEdges: boolean): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ roughness: 0.82, metalness: 0 });
  material.name = 'foliage-impostor';
  material.defines = { ...material.defines, LAND_BY_VERTEX: '' };
  material.alphaToCoverage = smoothEdges;
  const own = { ...uniforms, ...atlasUniforms(atlas) };
  const glows = atlas.crowns.some((c) => c.w > 0);
  const glow = glows ? 'flat varying float vGlow;\n' : '';
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, own);
    let v = shader.vertexShader;
    v = swap(v, '#include <common>', `#include <common>
${pictureVertex(atlas)}
${glow}varying vec2 vUvA;
varying vec2 vUvB;
varying vec2 vSpot;
varying float vHeight;
varying vec3 vTint;
flat varying vec4 vTurns;
flat varying vec4 vBlend;
flat varying vec4 vCrown;
flat varying vec2 vLight;
flat varying float vFade;`);
    v = swap(v, '#include <beginnormal_vertex>', 'vec3 objectNormal = vec3( 0.0, 1.0, 0.0 );');
    v = swap(v, '#include <begin_vertex>', /* glsl */ `
	Plant plant = readPlant();
	vec4 middle = uViewCentres[ plant.variant ];
	vec3 centre = pictureCentre( plant, middle.xyz );
	vec3 to = cameraPosition - centre;
	float away = length( to );
	to /= away;
	// Neighbouring trees do not change their picture at the same moment.
	int tilt = pictureTilt( to.y + ( plant.phase - 0.5 ) * 0.12 );
	int strip = plant.variant * ${TILTS} + tilt;
	float turn = mod( ( atan( to.x, to.z ) - plant.yaw ) * 1.2732395447, 8.0 );
	float first = floor( turn );
	float second = mod( first + 1.0, 8.0 );
	vec4 rect = uViewRects[ strip ];
	vec2 cell = position.xy * 0.5 + 0.5;
	vUvA = rect.xy + vec2( ( first + cell.x ) * rect.z, cell.y * rect.w );
	vUvB = rect.xy + vec2( ( second + cell.x ) * rect.z, cell.y * rect.w );
	vec2 extent = uViewExtents[ strip ].xy;
	vSpot = position.xy * extent;
	// Far crowns stand for their neighbours as well.
	extent *= plant.scale * vec2( 1.0 + 0.3 * smoothstep( 320.0, 950.0, away ), plant.stretch );
	vec3 side = normalize( vec3( to.z, 0.0, - to.x ) + vec3( 1e-5, 0.0, 0.0 ) );
	vec3 upward = cross( to, side );
	vec3 transformed = centre + side * ( position.x * extent.x ) + upward * ( position.y * extent.y ) + to * min( middle.w * plant.scale * 0.35, away * 0.2 );
	transformed.xz += uWind.xy * ( uWind.z * 0.0022 * extent.y * ( position.y + 1.0 ) * sin( uWind.w * 0.9 + plant.phase * 9.0 + dot( plant.at.xz, vec2( 0.043, 0.061 ) ) ) * 4.0 );
	const float TILT_SIN[ 3 ] = float[ 3 ]( ${ELEVATIONS.map((e) => Math.sin((e * Math.PI) / 180).toFixed(5)).join(', ')} );
	const float TILT_COS[ 3 ] = float[ 3 ]( ${ELEVATIONS.map((e) => Math.cos((e * Math.PI) / 180).toFixed(5)).join(', ')} );
	float turnA = first * 0.7853981634 + plant.yaw, turnB = second * 0.7853981634 + plant.yaw;
	vTurns = vec4( sin( turnA ), cos( turnA ), sin( turnB ), cos( turnB ) );
	vBlend = vec4( smoothstep( 0.34, 0.66, turn - first ), TILT_SIN[ tilt ], TILT_COS[ tilt ], middle.w );
	vCrown = vec4( uViewCrowns[ plant.variant ].xyz, plant.scale );
	vHeight = transformed.y - plant.at.y - plant.ground;
	vTint = plant.tint;
	vLight = vec2( plant.sun, plant.sky );
	vFade = readFade();${glows ? '\n	vGlow = uViewCrowns[ plant.variant ].w;' : ''}`);
    shader.vertexShader = v;
    let f = shader.fragmentShader;
    f = swap(f, '#include <common>', `#include <common>
uniform sampler2D uViewColour;
uniform sampler2D uViewData;
uniform vec3 uSunDir;
${glow}varying vec2 vUvA;
varying vec2 vUvB;
varying vec2 vSpot;
varying float vHeight;
varying vec3 vTint;
flat varying vec4 vTurns;
flat varying vec4 vBlend;
flat varying vec4 vCrown;
flat varying vec2 vLight;
flat varying float vFade;
${LEAF_PARS}
vec3 pictureNormal( vec2 stored, vec3 right, vec3 up, vec3 from ) {
	vec2 n = clamp( stored * 2.0 - 1.0, -1.0, 1.0 );
	return normalize( right * n.x + up * n.y + from * sqrt( max( 0.0, 1.0 - dot( n, n ) ) ) );
}`);
    f = swap(f, '#include <map_fragment>', /* glsl */ `
	vec2 stepX = dFdx( vUvA ), stepY = dFdy( vUvA );
	vec4 picture = textureGrad( uViewColour, vUvA, stepX, stepY );
	vec4 pictureNext = vec4( 0.0 );
	float next = 0.0;
	if ( vBlend.x > 0.0 ) {
		pictureNext = textureGrad( uViewColour, vUvB, stepX, stepY );
		next = vBlend.x * pictureNext.a / max( mix( picture.a, pictureNext.a, vBlend.x ), 0.002 );
		picture = mix( picture, pictureNext, vBlend.x );
	}
	vec2 texels = vec2( textureSize( uViewColour, 0 ) );
	float pictureMip = max( 0.0, 0.5 * log2( max( dot( stepX * texels, stepX * texels ), dot( stepY * texels, stepY * texels ) ) ) );
	float cover = picture.a * ( 1.0 + 0.16 * pictureMip );
	#ifdef ALPHA_TO_COVERAGE
		cover = clamp( ( cover - 0.5 ) / max( fwidth( cover ), 0.05 ) + 0.5, 0.0, 1.0 );
		if ( vFade < 1.0 ) cover *= clamp( vFade + ( foliageGrain( gl_FragCoord.xy ) - 0.5 ) * 0.25, 0.0, 1.0 );
		if ( cover < 0.04 ) discard;
		diffuseColor.a = cover;
	#else
		if ( cover < 0.5 || foliageGrain( gl_FragCoord.xy ) >= vFade + 0.001 ) discard;
	#endif
	vec3 leaf = picture.rgb / max( picture.a, 0.02 );
	// The colour of the crown does not reach down to the bare trunk.
	diffuseColor.rgb = leaf * leaf * mix( vec3( 1.0 ), vTint, 0.3 + 0.7 * smoothstep( vCrown.x - vCrown.z * 1.5, vCrown.x - vCrown.z * 1.1, vSpot.y ) );`);
    f = swap(f, '#include <roughnessmap_fragment>', '');
    f = swap(f, '#include <metalnessmap_fragment>', '');
    f = swap(f, '#include <normal_fragment_begin>', /* glsl */ `
	vec4 pictureData = textureGrad( uViewData, vUvA, stepX, stepY );
	pictureData /= max( ( picture.a - vBlend.x * pictureNext.a ) / max( 1.0 - vBlend.x, 0.02 ), 0.02 );
	vec3 seenRight = vec3( vTurns.y, 0.0, - vTurns.x );
	vec3 seenFrom = vec3( vTurns.x * vBlend.z, vBlend.y, vTurns.y * vBlend.z );
	vec3 seenUp = cross( seenFrom, seenRight );
	vec3 worldNormal = pictureNormal( pictureData.xy, seenRight, seenUp, seenFrom );
	if ( next > 0.0 ) {
		vec4 dataNext = textureGrad( uViewData, vUvB, stepX, stepY ) / max( pictureNext.a, 0.02 );
		vec3 rightNext = vec3( vTurns.w, 0.0, - vTurns.z );
		vec3 fromNext = vec3( vTurns.z * vBlend.z, vBlend.y, vTurns.w * vBlend.z );
		worldNormal = mix( worldNormal, pictureNormal( dataNext.xy, rightNext, cross( fromNext, rightNext ), fromNext ), next );
		pictureData.zw = mix( pictureData.zw, dataNext.zw, next );
	}
	worldNormal = normalize( worldNormal );
	vec3 normal = normalize( ( viewMatrix * vec4( worldNormal, 0.0 ) ).xyz );
	vec3 nonPerturbedNormal = normal;
	float roughnessFactor = roughness;
	float metalnessFactor = 0.0;
	float open = mix( vLight.y, 1.0, smoothstep( 1.5, 10.5, vHeight ) );
	leafOcclusion = clamp( pictureData.z, 0.0, 1.0 ) * open;
	// How much crown the sun has to cross before it gets here.
	vec3 inside = ( seenRight * vSpot.x + seenUp * vSpot.y + seenFrom * ( ( pictureData.w * 2.0 - 1.0 ) * vBlend.w ) - vec3( 0.0, vCrown.x, 0.0 ) ) / vCrown.yzy;
	vec3 ray = uSunDir / vCrown.yzy;
	float rayA = dot( ray, ray ), rayB = dot( inside, ray ), rayC = dot( inside, inside ) - 1.0;
	float within = rayB * rayB - rayA * rayC;
	float root = sqrt( max( within, 0.0 ) );
	float crossed = within <= 0.0 ? 0.0 : max( 0.0, root - rayB ) - max( 0.0, - root - rayB );
	leafSunlight = vLight.x * ( 0.25 + 0.75 * smoothstep( 0.05, 0.6, leafOcclusion ) ) * ( 0.2 + 0.8 * open ) * mix( 0.06, 1.0, exp( - 0.36 * crossed / rayA * vCrown.w ) ) * mix( smoothstep( - 0.35, 0.5, dot( worldNormal, uSunDir ) ), 1.0, 0.12 );
	leafOwnShade = 1.0;
	leafThrough = ${LEAF_GLOW} * ${glows ? 'vGlow' : BROAD_LEAF_GLOW};`);
    f = swap(f, '#include <normal_fragment_maps>', '');
    f = swap(f, '#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>\n${LEAF_LIGHTING}`);
    shader.fragmentShader = f;
  };
  material.customProgramCacheKey = () => `foliage-impostor${atlas.rects.length}${smoothEdges ? 1 : 0}${glows ? 'g' : ''}`;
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
	int strip = plant.variant * ${TILTS} + pictureTilt( uSunDir.y );
	float turn = floor( mod( ( atan( uSunDir.x, uSunDir.z ) - plant.yaw ) * 1.2732395447 + 0.5, 8.0 ) );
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
