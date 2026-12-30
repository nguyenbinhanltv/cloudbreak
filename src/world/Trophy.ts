import {
  BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Path,
  PlaneGeometry, SRGBColorSpace, Shape, type Material, type Texture,
} from 'three';

/** Metres. */
const RADIUS = 0.33;
/** Half the thickness of the sun at its rim, and how much its faces swell towards the middle. */
const RIM = 0.018;
const SWELL = 0.034;
/** Rays struck into the faces. */
const RAYS = 36;
const RAY_DEPTH = 0.0032;
/** The cut through the sun: as in the logo it rises to the right, and it lies where the horizon cuts a medal in the menus. */
const RISE = Math.tan((4.4 * Math.PI) / 180);
const CUT = -0.1;
const GAP = 0.028;
const PLINTH = { width: 0.74, height: 0.4, depth: 0.4 };
/** Middle of the sun above the top of the plinth. */
const SUN_Y = 0.385;

/** Heights of a ridge from left to right, metres above the plinth. The last one is the skyline behind the sun. */
const RIDGES: readonly { z: number; heights: readonly number[]; color: number; roughness: number }[] = [
  { z: 0.115, heights: [0.025, 0.05, 0.04, 0.08, 0.06, 0.1, 0.065, 0.088, 0.05, 0.06, 0.025], color: 0xa8763a, roughness: 0.3 },
  { z: 0.065, heights: [0.045, 0.09, 0.075, 0.132, 0.18, 0.14, 0.162, 0.11, 0.14, 0.088, 0.04], color: 0x6d4a26, roughness: 0.36 },
  { z: -0.085, heights: [0.055, 0.115, 0.17, 0.138, 0.105, 0.09, 0.115, 0.178, 0.22, 0.14, 0.045], color: 0x3a2c1f, roughness: 0.42 },
];

/** How far a face of the sun lies from its middle plane: a shallow lens with rays that grow towards the rim. */
function face(x: number, y: number): number {
  const r = Math.min(1, Math.hypot(x, y) / RADIUS);
  const ray = Math.abs(((((Math.atan2(y, x) / (2 * Math.PI)) * RAYS) % 1) + 1) % 1 - 0.5) * 2;
  return RIM + SWELL * (1 - r * r) + RAY_DEPTH * ray * r * (1 - r ** 12);
}

/** What lies above or below the cut, as a fan from the middle of the cut: two struck faces, the rim and the cut itself. */
function sunHalf(above: boolean): BufferGeometry {
  const AROUND = 288;
  const OUT = 14;
  const slope = Math.atan(RISE);
  const from = [0, CUT + (above ? GAP : -GAP) / 2];
  const points: [number, number][][] = [];
  for (let i = 0; i <= AROUND; i++) {
    const a = slope + (above ? 0 : Math.PI) + (i / AROUND) * Math.PI;
    const [cx, cy] = [Math.cos(a), Math.sin(a)];
    const b = from[1] * cy;
    const reach = -b + Math.sqrt(b * b - from[1] * from[1] + RADIUS * RADIUS);
    points.push(Array.from({ length: OUT + 1 }, (_, k): [number, number] => [cx * reach * (k / OUT), from[1] + cy * reach * (k / OUT)]));
  }
  const xyz: number[] = [];
  const triangle = (...corners: [number, number, number][]): void => corners.forEach((p) => xyz.push(...p));
  const at = ([x, y]: [number, number], side: number): [number, number, number] => [x, y, side * face(x, y)];
  const quad = (a: [number, number, number], b: [number, number, number], c: [number, number, number], d: [number, number, number]): void => {
    triangle(a, b, c);
    triangle(a, c, d);
  };
  for (let i = 0; i < AROUND; i++) {
    for (let k = 0; k < OUT; k++) {
      const [a, b, c, d] = [points[i][k], points[i][k + 1], points[i + 1][k + 1], points[i + 1][k]];
      quad(at(a, 1), at(b, 1), at(c, 1), at(d, 1));
      quad(at(d, -1), at(c, -1), at(b, -1), at(a, -1));
    }
    const [a, b] = [points[i][OUT], points[i + 1][OUT]];
    quad(at(a, 1), at(a, -1), at(b, -1), at(b, 1));
  }
  // The cut is flat and polished; its two halves run from the middle to the rim.
  for (const [line, turn] of [[points[0], 1], [points[AROUND], -1]] as const) {
    for (let k = 0; k < OUT; k++) quad(at(line[k], turn), at(line[k], -turn), at(line[k + 1], -turn), at(line[k + 1], turn));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(xyz), 3));
  geometry.computeVertexNormals();
  return geometry;
}

function ridge(heights: readonly number[]): Shape {
  const half = PLINTH.width / 2 - 0.04;
  const shape = new Shape();
  shape.moveTo(-half, 0);
  heights.forEach((y, i) => shape.lineTo(-half + (2 * half * i) / (heights.length - 1), y));
  shape.lineTo(half, 0);
  shape.closePath();
  return shape;
}

/** Block with a small bevel all round, standing on the floor. */
function block({ width, height, depth }: typeof PLINTH): BufferGeometry {
  const bevel = 0.01;
  const x = width / 2 - bevel;
  const shape = new Shape(new Path().moveTo(-x, bevel).lineTo(x, bevel).lineTo(x, height - bevel).lineTo(-x, height - bevel).getPoints());
  return new ExtrudeGeometry(shape, { depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 }).translate(0, 0, -depth / 2 + bevel);
}

/** Lettering on the front of the plinth, as a mask for the gold. Signs in the world are Vietnamese. */
function lettering(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = "760 128px 'Archivo VN', Archivo, sans-serif";
  g.fillText('VÔ ĐỊCH', 512, 152);
  g.font = "560 46px 'Archivo VN', Archivo, sans-serif";
  g.letterSpacing = '10px';
  g.fillText('XÉ MÂY', 517, 222);
  const texture = new CanvasTexture(c);
  texture.anisotropy = 8;
  return texture;
}

/** A soft shadow where the plinth stands. */
function footing(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const fade = g.createRadialGradient(64, 64, 18, 64, 64, 64);
  fade.addColorStop(0, 'rgba(0,0,0,.92)');
  fade.addColorStop(0.45, 'rgba(0,0,0,.6)');
  fade.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export interface Trophy {
  readonly group: Group;
  dispose(): void;
}

/**
 * The cup of the championship: a golden sun behind the ridges of the passes, cut by the same rising ray as the name of the
 * game, on a block of dark stone. Three pins hold the upper part over the cut. `room` is what the metal mirrors.
 */
export function buildTrophy(room: Texture | null): Trophy {
  const group = new Group();
  const owned: { dispose(): void }[] = [];
  const own = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x);
    return x;
  };
  const add = (geometry: BufferGeometry, material: Material, x = 0, y = 0, z = 0): Mesh => {
    const mesh = new Mesh(own(geometry), material);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  /** Metal shows nothing but its surroundings, and this room is dark: it gets more of them than the walls do. */
  const metal = (color: Color | number, roughness: number, strength: number): MeshStandardMaterial =>
    own(new MeshStandardMaterial({ color, roughness, metalness: 1, envMap: room, envMapIntensity: strength }));
  const top = PLINTH.height;
  add(block(PLINTH), own(new MeshStandardMaterial({ color: 0x141518, roughness: 0.24, metalness: 0, envMap: room, envMapIntensity: 1.3 })));
  const gold = metal(new Color(1, 0.59, 0.17), 0.24, 3.7);
  // A line of light around the stone, a hand's breadth below its top.
  add(new BoxGeometry(PLINTH.width + 0.005, 0.007, PLINTH.depth + 0.005), gold, 0, top - 0.045);
  const letters = metal(new Color(1, 0.7, 0.32), 0.38, 3.4);
  letters.alphaMap = own(lettering());
  letters.transparent = true;
  letters.depthWrite = false;
  add(new PlaneGeometry(0.52, 0.13), letters, 0, top - 0.195, PLINTH.depth / 2 + 0.002).castShadow = false;

  for (const above of [true, false]) add(sunHalf(above), gold, 0, top + SUN_Y);
  for (const x of [-0.17, 0, 0.17]) add(new BoxGeometry(0.011, GAP + 0.02, 0.011), gold, x, top + SUN_Y + CUT + RISE * x);

  for (const { z, heights, color, roughness } of RIDGES) {
    add(new ExtrudeGeometry(ridge(heights), { depth: 0.026, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.004, bevelSegments: 2 }), metal(color, roughness, 2), 0, top, z - 0.013);
  }
  const shade = add(new PlaneGeometry(PLINTH.width * 1.7, PLINTH.depth * 2.3), own(new MeshBasicMaterial({ map: own(footing()), transparent: true, depthWrite: false, fog: false })), 0, 0.004);
  shade.rotation.x = -Math.PI / 2;
  shade.castShadow = shade.receiveShadow = false;
  return { group, dispose: () => owned.forEach((x) => x.dispose()) };
}
