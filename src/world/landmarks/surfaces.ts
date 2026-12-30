/**
 * The surfaces shared by everything people built. They live in one texture array, so buildings, poles, boats and the
 * train can share a single material. blender/environments/landmarks/surfaces.py reads this list: the order here is the
 * order of the squares in public/textures/landmarks/{albedo,normal,mask}.webp.
 *
 * `tile` is the size of one repeat in metres (0 = a sheet of pictures that does not repeat).
 * `flat` is the stand-in colour (sRGB) and roughness when the textures are missing.
 */
export interface Surface {
  name: string;
  tile: number;
  flat: readonly [r: number, g: number, b: number, rough: number];
  /** Multiplies the metalness mask. */
  metal: number;
  /** Multiplies the glow mask at night. */
  glow: number;
}

export const SURFACES: readonly Surface[] = [
  { name: 'brick', tile: 2, flat: [124, 78, 58, 0.92], metal: 0, glow: 0 },
  { name: 'plaster', tile: 4, flat: [150, 140, 120, 0.9], metal: 0, glow: 0 },
  { name: 'concrete', tile: 3, flat: [124, 120, 111, 0.88], metal: 0, glow: 0 },
  { name: 'masonry', tile: 6, flat: [116, 110, 98, 0.92], metal: 0, glow: 0 },
  { name: 'dressed', tile: 2.4, flat: [136, 130, 118, 0.9], metal: 0, glow: 0 },
  { name: 'paving', tile: 3, flat: [122, 116, 102, 0.85], metal: 0, glow: 0 },
  { name: 'tile', tile: 2, flat: [132, 72, 52, 0.88], metal: 0, glow: 0 },
  { name: 'tin', tile: 2, flat: [168, 166, 160, 0.6], metal: 1, glow: 0 },
  { name: 'render', tile: 4, flat: [216, 212, 203, 0.88], metal: 0, glow: 0 },
  { name: 'wood', tile: 2, flat: [196, 190, 178, 0.68], metal: 0, glow: 0 },
  { name: 'paint', tile: 2, flat: [226, 223, 216, 0.42], metal: 0, glow: 0 },
  { name: 'steel', tile: 2, flat: [138, 142, 144, 0.52], metal: 1, glow: 0 },
  { name: 'track', tile: 2.4, flat: [118, 112, 102, 0.94], metal: 0, glow: 0 },
  { name: 'weave', tile: 1, flat: [96, 72, 46, 0.6], metal: 0, glow: 0 },
  { name: 'cloth', tile: 1, flat: [214, 210, 200, 0.86], metal: 0, glow: 0 },
  { name: 'hedge', tile: 2, flat: [66, 88, 38, 0.8], metal: 0, glow: 0 },
  { name: 'fieldstone', tile: 3, flat: [110, 104, 90, 0.93], metal: 0, glow: 0 },
  { name: 'mirror', tile: 1, flat: [220, 226, 228, 0.06], metal: 1, glow: 0 },
  { name: 'facade', tile: 0, flat: [92, 96, 98, 0.5], metal: 0, glow: 1 },
  { name: 'train', tile: 0, flat: [60, 66, 74, 0.4], metal: 0, glow: 1 },
];

/**
 * More layers of the same kind, for places that need them: three tall pictures `{albedo,normal,mask}.webp` in a folder
 * under `public/textures/`. Written in the same form as above, because surfaces.py reads these lists too.
 */
export interface SurfaceSet {
  folder: string;
  layers: readonly Surface[];
}

/** What villages and farms in the hills are made of. The shared files `farm`, `street`, `poles` and `houses` need it. */
export const COUNTRY: SurfaceSet = {
  folder: 'landmarks/country',
  layers: [
    { name: 'earth', tile: 3, flat: [166, 122, 78, 0.95], metal: 0, glow: 0 },
    { name: 'plank', tile: 2, flat: [92, 72, 54, 0.86], metal: 0, glow: 0 },
    { name: 'greytile', tile: 1.6, flat: [84, 82, 78, 0.9], metal: 0, glow: 0 },
    { name: 'fibro', tile: 2, flat: [142, 140, 132, 0.9], metal: 0, glow: 0 },
    { name: 'thatch', tile: 2, flat: [118, 96, 64, 0.96], metal: 0, glow: 0 },
    { name: 'straw', tile: 1.5, flat: [188, 152, 84, 0.92], metal: 0, glow: 0 },
    { name: 'bark', tile: 1, flat: [98, 82, 66, 0.94], metal: 0, glow: 0 },
    { name: 'bamboo', tile: 1.2, flat: [170, 142, 92, 0.72], metal: 0, glow: 0 },
  ],
};

/** All layers one place has loaded, and the number of each by name. */
export class SurfaceTable {
  readonly layers: readonly Surface[];
  private readonly numbers: ReadonlyMap<string, number>;

  constructor(readonly sets: readonly SurfaceSet[] = []) {
    this.layers = [...SURFACES, ...sets.flatMap((s) => s.layers)];
    this.numbers = new Map(this.layers.map((s, i) => [s.name, i]));
  }

  /** Undefined for a surface that no loaded set has. */
  number(name: string): number | undefined {
    return this.numbers.get(name);
  }
}

/** The layers every place has. */
export const COMMON = new SurfaceTable();
