import {
  ClampToEdgeWrapping,
  DataArrayTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  NoColorSpace,
  OrthographicCamera,
  PlaneGeometry,
  RGBAFormat,
  RGFormat,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  UnsignedByteType,
  WebGLArrayRenderTarget,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { breathe } from '../../core/pace';
import { disposeLater } from './skyBake';
import type { AssetManager } from '../../core/AssetManager';
import type { TerrainPlan } from '../plans/terrain';
import type { LandLevel } from './terrainData';
import { canopyOf, GROUND_ORDER, groundOf } from './terrainMaterial';

function dataArray(data: Uint8Array, width: number, height: number, layers: number, channels: 2 | 4, anisotropy: number): DataArrayTexture {
  const t = new DataArrayTexture(data as Uint8Array<ArrayBuffer>, width, height, layers);
  t.format = channels === 2 ? RGFormat : RGBAFormat;
  t.type = UnsignedByteType;
  t.colorSpace = NoColorSpace;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.wrapS = t.wrapT = ClampToEdgeWrapping;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** x and z of the unit normal at every height sample, 0..255 for -1..1. */
export function landNormals(l: LandLevel, out: Uint8Array, offset: number): void {
  const { nx, nz, heights: h } = l;
  const scale = 1 / (2 * l.cell);
  for (let j = 0, k = 0; j < nz; j++) {
    const up = j > 0 ? -nx : 0;
    const down = j < nz - 1 ? nx : 0;
    const sz = up && down ? scale : scale * 2;
    for (let i = 0; i < nx; i++, k++) {
      const west = i > 0 ? -1 : 0;
      const east = i < nx - 1 ? 1 : 0;
      const gx = (h[k + east] - h[k + west]) * (west && east ? scale : scale * 2);
      const gz = (h[k + down] - h[k + up]) * sz;
      const f = 127.5 / Math.sqrt(gx * gx + gz * gz + 1);
      const at = offset + k * 2;
      out[at] = 127.5 - gx * f + 0.5;
      out[at + 1] = 127.5 - gz * f + 0.5;
    }
  }
}

export async function createNormalArray(levels: LandLevel[]): Promise<DataArrayTexture> {
  const { nx, nz } = levels[0];
  const data = new Uint8Array(nx * nz * 2 * levels.length);
  for (const [k, l] of levels.entries()) {
    landNormals(l, data, k * nx * nz * 2);
    await breathe();
  }
  return dataArray(data, nx, nz, levels.length, 2, 2);
}

/**
 * Two layers per level: (ambient light, sun, grass, vines) and (rock, sand, soil, running water). When the place has masks
 * of its own, one more per level follows after all of them.
 */
export function createCoverArray(levels: LandLevel[]): DataArrayTexture {
  const { coverNx: nx, coverNz: nz } = levels[0];
  const n = nx * nz;
  const own = levels[0].extra.length > 0 ? 1 : 0;
  const layers = levels.length * (2 + own);
  const data = new Uint8Array(n * 4 * layers);
  levels.forEach(({ cover: c, extra }, k) => {
    extra.slice(0, 4).forEach((mask, channel) => {
      const at = (levels.length * 2 + k) * n * 4 + channel;
      for (let i = 0; i < n; i++) data[at + i * 4] = mask[i];
    });
    let a = k * 2 * n * 4;
    let b = a + n * 4;
    for (let i = 0; i < n; i++, a += 4, b += 4) {
      data[a] = c.ao[i];
      data[a + 1] = 255;
      data[a + 2] = c.grass[i];
      data[a + 3] = c.vine[i];
      data[b] = c.rock[i];
      data[b + 1] = c.sand[i];
      data[b + 2] = c.soil[i];
      data[b + 3] = c.flow[i];
    }
  });
  return dataArray(data, nx, nz, layers, 4, 1);
}

/**
 * Sunlight that clears the mountains, 0..255 per cover sample. The shadow of the land is swept away from the sun, one
 * row of the grid at a time; a finer level takes the shadows that enter it from the coarser one.
 */
export function sweepSun(levels: LandLevel[], sun: { x: number; y: number; z: number }): Uint8Array[] {
  const flat = Math.hypot(sun.x, sun.z);
  const out: Uint8Array[] = [];
  if (flat < 1e-4 || sun.y <= 0.01) return levels.map((l) => new Uint8Array(l.coverNx * l.coverNz).fill(sun.y > 0 ? 255 : 0));
  const dx = sun.x / flat;
  const dz = sun.z / flat;
  const climb = sun.y / flat;
  const alongX = Math.abs(dx) >= Math.abs(dz);
  let outer: { level: LandLevel; top: Float32Array } | null = null;
  for (let n = levels.length - 1; n >= 0; n--) {
    const l = levels[n];
    const nx = l.coverNx;
    const nz = l.coverNz;
    const cell = l.cell * 2;
    const top = new Float32Array(nx * nz);
    const lit = new Uint8Array(nx * nz);
    const rows = alongX ? nx : nz;
    const cols = alongX ? nz : nx;
    const rowStep = alongX ? 1 : nx;
    const colStep = alongX ? nx : 1;
    const towards = alongX ? Math.sign(dx) : Math.sign(dz);
    const shift = alongX ? dz / Math.abs(dx) : dx / Math.abs(dz);
    const drop = climb * cell * Math.hypot(1, shift);
    for (let r = 0; r < rows; r++) {
      // Start on the side of the sun.
      const row = towards > 0 ? rows - 1 - r : r;
      for (let c = 0; c < cols; c++) {
        const k = row * rowStep + c * colStep;
        const i = alongX ? row : c;
        const j = alongX ? c : row;
        const h = l.heights[j * 2 * l.nx + i * 2];
        const at = c + shift;
        let shade = -1e4;
        if (r > 0 && at >= 0 && at <= cols - 1) {
          const c0 = Math.min(cols - 2, at | 0);
          const f = at - c0;
          const before = (row + towards) * rowStep;
          shade = top[before + c0 * colStep] * (1 - f) + top[before + (c0 + 1) * colStep] * f - drop;
        } else if (outer) {
          const o = outer.level;
          const u = (l.x0 + i * cell - o.x0) / (o.cell * 2);
          const v = (l.z0 + j * cell - o.z0) / (o.cell * 2);
          const i0 = Math.max(0, Math.min(o.coverNx - 1, Math.round(u)));
          const j0 = Math.max(0, Math.min(o.coverNz - 1, Math.round(v)));
          shade = outer.top[j0 * o.coverNx + i0] - drop;
        }
        top[k] = shade > h ? shade : h;
        // Tree tops stand a little above the ground; the edge of a shadow is soft.
        const depth = (shade - h - 1.5) / drop;
        lit[k] = depth <= -1 ? 255 : depth >= 1.6 ? 0 : 255 * (1 - (depth + 1) / 2.6);
      }
    }
    out[n] = lit;
    outer = { level: l, top };
  }
  return out;
}

export function writeSun(cover: DataArrayTexture, sun: Uint8Array[]): void {
  const data = cover.image.data as Uint8Array;
  sun.forEach((lit, k) => {
    const from = k * 2 * lit.length * 4;
    for (let i = 0; i < lit.length; i++) data[from + i * 4 + 1] = lit[i];
  });
  cover.needsUpdate = true;
}

// ------------------------------------------------------------------ surfaces

export interface GroundTextures {
  color: Texture;
  relief: Texture;
  canopyColor: Texture;
  canopyRelief: Texture;
  dispose(): void;
}

const PACK_VERTEX = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }';
const PACK_COLOR = `varying vec2 vUv; uniform sampler2D a; uniform sampler2D b;
void main() { gl_FragColor = vec4( texture2D( a, vUv ).rgb, texture2D( b, vUv ).b ); }`;
const PACK_RELIEF = `varying vec2 vUv; uniform sampler2D a; uniform sampler2D b;
void main() { vec4 orm = texture2D( b, vUv ); gl_FragColor = vec4( texture2D( a, vUv ).xy, orm.g, orm.r ); }`;

/**
 * The canopy set shows leaves and gaps; from a kilometre away one sees round trees with a lit side, a shaded side and a dark
 * seam in between. That shape is worked out here once, from the height map, so that it survives in the small mip levels.
 */
const canopyShape = (tile: number, height: number): string => `varying vec2 vUv; uniform sampler2D a; uniform sampler2D b;
/** Mip level whose texels are about r metres wide. */
float level( float r ) { return max( 0.0, log2( r * float( textureSize( b, 0 ).x ) / ${tile.toFixed(1)} ) ); }
/** Height averaged over a disc of r metres. */
float around( float r ) {
	float sum = 0.0;
	float lod = level( r * 0.3 );
	for ( int i = 0; i < 24; i ++ ) {
		float t = float( i ) * 2.39996;
		sum += textureLod( b, vUv + vec2( cos( t ), sin( t ) ) * sqrt( ( float( i ) + 0.5 ) / 24.0 ) * r / ${tile.toFixed(1)}, lod ).b;
	}
	return sum / 24.0;
}
/** Slope of the tree tops, measured on a ring of r metres. */
vec2 rise( float r ) {
	vec2 sum = vec2( 0.0 );
	float lod = level( r * 0.4 );
	for ( int i = 0; i < 16; i ++ ) {
		float t = float( i ) * 0.3926991;
		vec2 way = vec2( cos( t ), sin( t ) );
		sum += way * textureLod( b, vUv + way * r / ${tile.toFixed(1)}, lod ).b;
	}
	return sum * ${height.toFixed(1)} / ( 8.0 * r );
}`;
const PACK_CANOPY_COLOR = `
void main() {
	float h = texture2D( b, vUv ).b;
	float crown = around( 0.7 );
	float shape = crown - around( 4.5 );
	// Holes between the leaves of one tree are not gaps between trees.
	float hole = smoothstep( 0.06, 0.22, crown - h );
	vec3 color = mix( texture2D( a, vUv ).rgb, textureLod( a, vUv, level( 0.9 ) ).rgb, hole );
	// Trees differ from each other more than leaves do, and it is dark between them.
	vec3 tree = textureLod( a, vUv, level( 1.4 ) ).rgb / textureLod( a, vec2( 0.5 ), 20.0 ).rgb;
	color *= pow( clamp( tree, 0.3, 3.0 ), vec3( 0.7 ) ) * mix( 0.5, 1.1, smoothstep( - 0.17, 0.05, shape ) );
	gl_FragColor = vec4( color, clamp( 0.55 * max( h, crown - 0.06 ) + 0.45 * ( 0.55 + 1.5 * shape ), 0.0, 1.0 ) );
}`;
/** Softly limited: leaves scatter light, so a tree never looks as steep as it is. */
const PACK_CANOPY_RELIEF = `
void main() {
	vec4 orm = texture2D( b, vUv );
	float crown = around( 0.7 );
	float shape = crown - around( 4.5 );
	float hole = smoothstep( 0.06, 0.22, crown - orm.b );
	vec2 n = texture2D( a, vUv ).xy * 2.0 - 1.0;
	vec2 slope = - n / sqrt( max( 1.0 - dot( n, n ), 0.1 ) ) * 0.6 * ( 1.0 - hole );
	slope += rise( 0.4 ) * 0.3 + rise( 1.1 ) * 0.5 + rise( 2.3 ) * 0.7;
	slope /= sqrt( 1.0 + dot( slope, slope ) * 0.2 );
	vec3 up = normalize( vec3( - slope, 1.0 ) );
	gl_FragColor = vec4( up.xy * 0.5 + 0.5, orm.g, mix( orm.r, 0.9, hole ) * mix( 0.35, 1.0, smoothstep( - 0.17, 0.05, shape ) ) );
}`;

/**
 * Packs the surface sets into two texture arrays (colour + height, normal + roughness + occlusion) and the canopy into
 * a pair of the same layout, on the graphics card. Missing files are replaced by simple generated surfaces.
 */
export async function packGround(
  renderer: WebGLRenderer, assets: AssetManager, plan: TerrainPlan, size: number, canopySize: number, anisotropy: number,
): Promise<GroundTextures> {
  const ground = groundOf(plan);
  const trees = canopyOf(plan);
  const load = async (name: string, role: string): Promise<{ albedo: Texture; normal: Texture; orm: Texture; own: Texture[] }> => {
    const path = (map: string): string => assets.sized(`textures/surfaces/${name}_${map}.webp`, role === 'canopy' ? canopySize : size);
    const [albedo, normal, orm] = await Promise.all([
      assets.texture(path('albedo'), { srgb: true }),
      assets.texture(path('normal')),
      assets.texture(path('orm')),
    ]);
    if (albedo && normal && orm) return { albedo, normal, orm, own: role === 'rock' ? [] : [albedo, normal, orm] };
    const made = standIn(name, role, trees);
    return { ...made, own: [made.albedo, made.normal, made.orm] };
  };
  // The shader reads many textures per pixel, and sharp filtering at flat angles is what costs most: colours get it,
  // relief makes do with less.
  const half = Math.max(1, anisotropy / 2);
  // On the lower settings the packed ground comes as compressed copies (tools/ktx2.py), a quarter of the size.
  const names = GROUND_ORDER.map((role) => `textures/surfaces/${ground[role].surface}`);
  // Everything is asked for before anything is waited for.
  const forest = load(trees.surface, 'canopy');
  const [colours, reliefs] = await Promise.all([
    assets.layers(names.map((n) => `${n}_ground`), { srgb: true, anisotropy: half }),
    assets.layers(names.map((n) => `${n}_relief`), { anisotropy: Math.max(1, half / 2) }),
  ]);
  const packed = colours && reliefs ? [colours, reliefs] : null;
  if (!packed) for (const t of [colours, reliefs]) t?.dispose();
  const sets = packed ? [] : await Promise.all(GROUND_ORDER.map((role) => load(ground[role].surface, role)));
  const canopy = await forest;
  // Every picture goes to the graphics card in a turn of its own.
  for (const { albedo, normal, orm } of [canopy, ...sets]) for (const t of [albedo, normal, orm]) {
    await breathe();
    renderer.initTexture(t);
  }
  await breathe();

  const camera = new OrthographicCamera();
  const scene = new Scene();
  const quad = new Mesh(new PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  scene.add(quad);
  const shape = canopyShape(trees.tile, trees.height);
  const passes = [PACK_COLOR, PACK_RELIEF, shape + PACK_CANOPY_COLOR, shape + PACK_CANOPY_RELIEF].map(
    (fragmentShader) => new ShaderMaterial({
      uniforms: { a: { value: null }, b: { value: null } }, vertexShader: PACK_VERTEX, fragmentShader, depthTest: false, depthWrite: false,
      toneMapped: false,
    }),
  );
  const options = (srgb: boolean, sharp: number) => ({
    format: RGBAFormat, type: UnsignedByteType, colorSpace: srgb ? SRGBColorSpace : NoColorSpace, minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter, wrapS: RepeatWrapping, wrapT: RepeatWrapping, generateMipmaps: false, depthBuffer: false, anisotropy: sharp,
  } as const);
  const arrays = packed ? [] : [true, false].map((srgb) => new WebGLArrayRenderTarget(size, size, sets.length, options(srgb, srgb ? half : Math.max(1, half / 2))));
  const singles = [true, false].map((srgb) => new WebGLRenderTarget(canopySize, canopySize, options(srgb, Math.max(1, half / 2))));

  const before = renderer.getRenderTarget();
  const autoClear = renderer.autoClear;
  const shadows = renderer.shadowMap.autoUpdate;
  renderer.shadowMap.autoUpdate = false;
  renderer.autoClear = false;
  for (const k of [0, 1]) {
    const draw = (pass: ShaderMaterial, set: { albedo: Texture; normal: Texture; orm: Texture }, target: WebGLRenderTarget, layer: number, last: boolean): void => {
      quad.material = pass;
      pass.uniforms.a.value = k === 0 ? set.albedo : set.normal;
      pass.uniforms.b.value = set.orm;
      // Mip levels are built once, after the last layer.
      target.texture.generateMipmaps = last;
      renderer.setRenderTarget(target, layer);
      renderer.render(scene, camera);
    };
    sets.forEach((set, layer) => draw(passes[k], set, arrays[k], layer, layer === sets.length - 1));
    draw(passes[k + 2], canopy, singles[k], 0, true);
  }
  renderer.setRenderTarget(before);
  renderer.autoClear = autoClear;
  renderer.shadowMap.autoUpdate = shadows;
  quad.geometry.dispose();
  disposeLater(passes);
  // The originals are not needed on the graphics card any more; three uploads them again should anybody else use them.
  // Boulders and road cuttings wear the same rock as the ground.
  for (const set of [canopy, ...sets]) for (const t of set.own) t.dispose();
  return {
    color: packed?.[0] ?? arrays[0].texture,
    relief: packed?.[1] ?? arrays[1].texture,
    canopyColor: singles[0].texture,
    canopyRelief: singles[1].texture,
    dispose: () => {
      for (const t of [...arrays, ...singles, ...(packed ?? [])]) t.dispose();
    },
  };
}

// ------------------------------------------------------------------ stand-ins

const TINT: Record<string, readonly [number, number, number]> = {
  canopy: [68, 78, 48],
  floor: [70, 60, 36],
  grass: [85, 92, 46],
  soil: [113, 84, 61],
  sand: [200, 187, 161],
  rock: [119, 113, 103],
};

/** Round bumps on a wrapping square: tree crowns for the canopy, stones and tufts for everything else. */
function standIn(name: string, role: string, canopy: { tile: number; height: number }): { albedo: DataTexture; normal: DataTexture; orm: DataTexture } {
  const size = 256;
  const trees = role === 'canopy';
  let seed = name.length * 7919 + 13;
  const random = (): number => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const count = trees ? 230 : 420;
  // Between the trees grows a lower storey: only a few gaps reach down to the ground.
  const height = new Float32Array(size * size).fill(trees ? 0.22 : 0);
  const tone = new Float32Array(size * size).fill(0.8);
  for (let n = 0; n < count; n++) {
    const cx = random() * size;
    const cy = random() * size;
    const r = (trees ? 10 + random() * 11 : 4 + random() * 9) * (trees ? 64 / canopy.tile : 1);
    const level = 0.35 + 0.5 * random();
    const shade = 0.72 + random() * 0.6;
    for (let y = Math.floor(cy - r); y <= cy + r; y++) {
      for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = Math.hypot(x - cx, y - cy) / r;
        if (d >= 1) continue;
        const h = trees ? 0.2 + 0.75 * level * Math.sqrt(1 - d * d) + 0.04 * random() : level * Math.sqrt(1 - d * d) + 0.12 * random();
        const k = (((y % size) + size) % size) * size + (((x % size) + size) % size);
        if (h > height[k]) {
          height[k] = h;
          tone[k] = shade;
        }
      }
    }
  }
  const metres = (trees ? canopy.height : 0.35) / ((trees ? canopy.tile : 5) / size);
  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);
  const tint = TINT[role];
  for (let y = 0, k = 0; y < size; y++) {
    for (let x = 0; x < size; x++, k++) {
      const h = height[k];
      const gx = (height[y * size + ((x + 1) % size)] - height[y * size + ((x + size - 1) % size)]) * 0.5 * metres;
      const gy = (height[((y + 1) % size) * size + x] - height[((y + size - 1) % size) * size + x]) * 0.5 * metres;
      const f = 1 / Math.hypot(gx * 0.6, gy * 0.6, 1);
      const c = tone[k] * (trees ? 0.85 + 0.25 * h : 0.55 + 0.6 * h);
      albedo.set([Math.min(255, tint[0] * c * 1.1), Math.min(255, tint[1] * c * 1.1), Math.min(255, tint[2] * c * 1.1), 255], k * 4);
      normal.set([127.5 - gx * 0.6 * f * 127, 127.5 + gy * 0.6 * f * 127, 127.5 + f * 127, 255], k * 4);
      orm.set([Math.min(255, (trees ? 40 : 60) + (trees ? 320 : 260) * h), 205, Math.min(255, h * 255), 255], k * 4);
    }
  }
  const make = (data: Uint8Array, srgb: boolean): DataTexture => {
    const t = new DataTexture(data as Uint8Array<ArrayBuffer>, size, size, RGBAFormat, UnsignedByteType);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: make(albedo, true), normal: make(normal, false), orm: make(orm, false) };
}
