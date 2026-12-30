import { Vector4 } from 'three';
import { PATTERN } from './patterns';

/** Linear colour, roughness and so on of one kind of surface. */
interface Look {
  color: readonly [number, number, number];
  rough: number;
  metal?: number;
  /** Clear lacquer on top, 0..1. */
  coat?: number;
  pattern?: number;
  /** Size of one pattern tile in texture units: metres on most parts. */
  tile?: readonly [number, number];
  bump?: number;
}

/** Everything on a car that is neither its paint nor clear glass nor a lamp. Keys are the material names of the GLB. */
const LOOKS = {
  /** Only on distant cars, whose body is drawn together with the rest. Its colour is the car's own. */
  paint: { color: [0, 0, 0], rough: 0.36, metal: 0.4, coat: 1 },
  paint_dark: { color: [0.0125, 0.0135, 0.0155], rough: 0.34, metal: 0.35, coat: 1 },
  carbon: { color: [0.021, 0.0215, 0.023], rough: 0.46, metal: 0.25, coat: 0.85, pattern: PATTERN.carbon, tile: [0.044, 0.022], bump: 0.42 },
  rubber: { color: [0.0135, 0.0135, 0.014], rough: 0.78 },
  tyre: { color: [0.0135, 0.0135, 0.014], rough: 0.8, pattern: PATTERN.tyre, tile: [1, 1], bump: 0.7 },
  rim: { color: [0.072, 0.074, 0.08], rough: 0.29, metal: 1, coat: 0.25 },
  disc: { color: [0.21, 0.21, 0.22], rough: 0.34, metal: 1, pattern: PATTERN.disc, tile: [1, 1], bump: 0.6 },
  caliper: { color: [0.42, 0.235, 0.035], rough: 0.36, metal: 0.55, coat: 1 },
  exhaust: { color: [0.36, 0.345, 0.34], rough: 0.26, metal: 1 },
  interior: { color: [0.0155, 0.0155, 0.017], rough: 0.78 },
  metal: { color: [0.46, 0.46, 0.48], rough: 0.27, metal: 1 },
  grille: { color: [0.03, 0.031, 0.034], rough: 0.42, metal: 0.5, pattern: PATTERN.mesh, tile: [0.176, 0.076], bump: 0.9 },
  plate: { color: [0.72, 0.71, 0.66], rough: 0.42, pattern: PATTERN.plate, tile: [1, 1], bump: 0.5 },
  mirror: { color: [0.78, 0.8, 0.82], rough: 0.04, metal: 1 },
  /** Lenses, displays, and all windows of distant cars. */
  glass: { color: [0.0045, 0.0055, 0.0065], rough: 0.05, coat: 1 },
} satisfies Record<string, Look>;

export type LookName = keyof typeof LOOKS;

const NAMES = Object.keys(LOOKS) as LookName[];
export const LOOK_COUNT = NAMES.length;

export function lookIndex(name: string): number {
  return Math.max(0, NAMES.indexOf((name in LOOKS ? name : 'interior') as LookName));
}

/** The table as uniforms: colour + roughness, metalness + lacquer + pattern + relief, tiles per texture unit. */
export function lookUniforms(): { a: Vector4[]; b: Vector4[]; c: Vector4[] } {
  const all = NAMES.map((n) => LOOKS[n] as Look);
  return {
    a: all.map((l) => new Vector4(...l.color, l.rough)),
    b: all.map((l) => new Vector4(l.metal ?? 0, l.coat ?? 0, l.pattern ?? PATTERN.none, l.bump ?? 0)),
    c: all.map((l) => new Vector4(1 / (l.tile?.[0] ?? 1), 1 / (l.tile?.[1] ?? 1), 0, 0)),
  };
}
