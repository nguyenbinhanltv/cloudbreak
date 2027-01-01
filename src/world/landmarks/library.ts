import { Box3, BoxGeometry, BufferAttribute, BufferGeometry, Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import type { AssetManager } from '../../core/AssetManager';
import { breathe } from '../../core/pace';
import { Prints } from './prints';
import { COMMON, type SurfaceTable } from './surfaces';

/** One level of detail: what is built, and what is printed on cloth, paper or leaves. */
export interface Piece {
  solid: BufferGeometry | null;
  print: BufferGeometry | null;
  /** Which picture every vertex of `print` shows and where in it, once somebody has asked. */
  shown?: Shown;
}

interface Shown {
  names: string[];
  /** Per vertex: number in `names`, and the place in the picture, 0..1 from its upper left corner. */
  which: Uint8Array;
  at: Float32Array;
}

export interface Asset {
  name: string;
  lods: Piece[];
  box: Box3;
  /** Half the diagonal, used to choose the level of detail. */
  radius: number;
  /** Values from the modelling script: wire points, lamp points, wheel positions … */
  extras: Record<string, unknown>;
}

/** `<track id>/village` lies in the folder of its place, a plain name in the folder of what every place may use. */
const file = (name: string): string => `models/${name.includes('/') ? name : `landmarks/${name}`}.glb`;
/** A plain block that stands in for a missing model. */
export type StandIn = readonly [size: readonly [x: number, y: number, z: number], surface: string, tint: readonly [number, number, number], /** Metres above the ground. */ lift?: number];
/** By the beginning of the model's name. */
const STAND_IN: Readonly<Record<string, StandIn>> = {
  pole: [[0.26, 8.4, 0.26], 'concrete', [1, 1, 1]],
  guidepost: [[0.15, 0.86, 0.15], 'plaster', [1.3, 1.2, 1.1]],
  gantry: [[17.5, 1.6, 0.6], 'paint', [0.7, 0.1, 0.04], 6.4],
  stall: [[7, 2.8, 4], 'tin', [0.6, 0.6, 0.6]],
  house: [[7, 5, 9], 'render', [1, 0.95, 0.85]],
  boat: [[3, 1.8, 11], 'wood', [0.1, 0.25, 0.5]],
  basket: [[2, 0.7, 2], 'weave', [0.5, 0.5, 0.5]],
  sign: [[0.9, 2.6, 0.1], 'paint', [0.8, 0.6, 0.05]],
  milestone: [[0.4, 0.9, 0.2], 'render', [1, 1, 1]],
  haystack: [[3, 3.4, 3], 'hedge', [0.9, 0.7, 0.35]],
  motorbike: [[0.7, 1.05, 1.9], 'paint', [0.12, 0.02, 0.02]],
};

/** Reads an attribute as plain numbers, whatever its packing. */
function plain(source: BufferAttribute, size: number, transform?: Matrix4, direction = false): Float32Array {
  const out = new Float32Array(source.count * size);
  const v = new Vector3();
  for (let i = 0; i < source.count; i++) {
    const o = i * size;
    out[o] = source.getX(i);
    out[o + 1] = source.getY(i);
    if (size > 2) out[o + 2] = source.getZ(i);
    if (size > 3) out[o + 3] = source.getW(i);
    if (transform) {
      v.fromArray(out, o);
      if (direction) v.transformDirection(transform);
      else v.applyMatrix4(transform);
      v.toArray(out, o);
    }
  }
  return out;
}

/** The one vertex layout of everything in this folder. */
function unpack(mesh: Mesh): BufferGeometry {
  const from = mesh.geometry;
  const at = from.attributes as Record<string, BufferAttribute>;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(plain(at.position, 3, mesh.matrixWorld), 3));
  const normals = plain(at.normal, 3, mesh.matrixWorld, true);
  const packed = new Int8Array(at.position.count * 4);
  for (let i = 0; i < at.position.count; i++) for (let k = 0; k < 3; k++) packed[i * 4 + k] = Math.round(normals[i * 3 + k] * 127);
  g.setAttribute('normal', new BufferAttribute(packed, 4, true));
  g.setAttribute('uv', new BufferAttribute(plain(at.uv, 2), 2));
  const color = plain(at.color, 4);
  g.setAttribute('color', new BufferAttribute(Uint8Array.from(color, (c) => Math.round(c * 255)), 4, true));
  g.setAttribute('aSurf', new BufferAttribute(plain(at._surf ?? at.aSurf, 4), 4));
  const index = from.index!;
  g.setIndex(new BufferAttribute(index.count && at.position.count > 65535 ? Uint32Array.from(index.array) : Uint16Array.from(index.array), 1));
  return g;
}

/** A plain box in the shared vertex layout. */
function blockGeometry([size, surface, tint, lift = 0]: StandIn, surfaces: SurfaceTable): BufferGeometry {
  const tile = 3;
  const g = new BoxGeometry(...size).translate(0, size[1] / 2 + lift, 0);
  const n = g.attributes.position.count;
  const layer = surfaces.number(surface) ?? 0;
  const uv = g.attributes.uv as BufferAttribute;
  const normal = g.attributes.normal as BufferAttribute;
  const color = new Uint8Array(n * 4);
  const surf = new Float32Array(n * 4);
  const packed = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const wide = Math.abs(normal.getX(i)) > 0.5 ? size[2] : size[0];
    const tall = Math.abs(normal.getY(i)) > 0.5 ? size[2] : size[1];
    uv.setXY(i, (uv.getX(i) * wide) / tile, (uv.getY(i) * tall) / tile);
    for (let k = 0; k < 3; k++) {
      color[i * 4 + k] = Math.round(Math.sqrt(Math.min(1, tint[k])) * 255);
      packed[i * 4 + k] = Math.round(normal.getComponent(i, k) * 127);
    }
    color[i * 4 + 3] = 255;
    surf.set([layer, layer, 0, 0], i * 4);
  }
  g.setAttribute('normal', new BufferAttribute(packed, 4, true));
  g.setAttribute('color', new BufferAttribute(color, 4, true));
  g.setAttribute('aSurf', new BufferAttribute(surf, 4));
  g.setIndex(new BufferAttribute(Uint16Array.from(g.index!.array), 1));
  return g;
}

/** Everything modelled for one place, by name. */
export class Library {
  private readonly assets = new Map<string, Asset>();
  private prints: Prints | null = null;

  constructor(
    private readonly surfaces: SurfaceTable = COMMON,
    private readonly standIns: Readonly<Record<string, StandIn>> = {},
  ) {}

  /**
   * Loads the named files side by side. A missing file is no problem: `get` then hands out plain blocks.
   * `folder` holds the print sheet of the place, if it has one.
   */
  async load(manager: AssetManager, models: readonly string[], folder?: string): Promise<void> {
    const files = await Promise.all(models.map((name) => manager.model(file(name))));
    // Files that name their pictures need to know where these lie. The older ones carry positions on the common sheet.
    const named = files.some((f) => f?.scene.children.some((n) => n.userData.pictures));
    if (named || folder) this.prints = await Prints.load(manager, folder);
    for (const f of files) if (f) await this.take(f.scene);
  }

  private async take(scene: Object3D): Promise<void> {
    scene.updateMatrixWorld(true);
    for (const node of [...scene.children]) {
      await breathe();
      const match = /^(.*?)(?:_lod(\d))?$/.exec(node.name)!;
      const name = match[1];
      const piece: Piece = { solid: null, print: null };
      const { surfaces, pictures } = node.userData as { surfaces?: string[]; pictures?: string[] };
      node.traverse((child) => {
        const mesh = child as Mesh;
        if (!mesh.isMesh) return;
        const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const geometry = unpack(mesh);
        if (material.name === 'print') {
          piece.print = geometry;
          if (pictures) piece.shown = readNamed(geometry, pictures);
        } else {
          piece.solid = geometry;
          if (surfaces) this.renumber(geometry, surfaces, name);
        }
        mesh.geometry.dispose();
      });
      if (piece.print && this.prints) this.lay(piece, {});
      let asset = this.assets.get(name);
      if (!asset) this.assets.set(name, (asset = { name, lods: [], box: new Box3(), radius: 1, extras: {} }));
      asset.lods[Number(match[2] ?? 0)] = piece;
      if (!match[2]) {
        asset.extras = node.userData;
        this.measure(asset, piece);
      }
    }
  }

  /** From the numbers of the file to those of the layers that are loaded here. */
  private renumber(g: BufferGeometry, names: readonly string[], model: string): void {
    const numbers = names.map((n) => {
      const k = this.surfaces.number(n);
      if (k === undefined) console.warn(`[landmarks] ${model} needs the surface ${n}: add its set to \`surfaces\` in the plan`);
      return k ?? 0;
    });
    const surf = g.attributes.aSurf.array as Float32Array;
    for (let i = 0; i < surf.length; i += 4) {
      surf[i] = numbers[Math.round(surf[i])];
      surf[i + 1] = numbers[Math.round(surf[i + 1])];
    }
  }

  /** Lays the pictures of a printed piece out on the sheets; `other` shows different ones. */
  private lay(piece: Piece, other: Readonly<Record<string, string>>): BufferGeometry {
    const { prints } = this;
    const g = piece.print!;
    piece.shown ??= readPlaced(g, prints!);
    const { names, which, at } = piece.shown;
    const cells = names.map((name) => {
      if (!name) return null;
      // 'goods', or 'face=w201a': the slot `face`, which shows w201a until somebody asks for another picture. 'face=' is blank until then.
      const [slot, usual = slot] = name.split('=');
      for (const picture of [other[slot] ?? usual, usual]) {
        if (!picture) continue;
        const cell = prints!.get(picture);
        if (cell) return cell;
        console.warn(`[landmarks] no print sheet has the picture ${picture}`);
      }
      return null;
    });
    const uv = new Float32Array(at.length);
    for (let i = 0; i < which.length; i++) {
      const cell = cells[which[i]];
      uv[i * 2] = cell ? cell.u + at[i * 2] * cell.width : at[i * 2];
      uv[i * 2 + 1] = cell ? cell.v + at[i * 2 + 1] * cell.height : at[i * 2 + 1];
    }
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    return g;
  }

  private measure(asset: Asset, piece: Piece): void {
    asset.box.makeEmpty();
    for (const g of [piece.solid, piece.print]) {
      if (!g) continue;
      g.computeBoundingBox();
      asset.box.union(g.boundingBox!);
    }
    asset.radius = asset.box.getSize(new Vector3()).length() / 2;
  }

  /** Registers geometry built at run time. */
  add(name: string, solid: BufferGeometry): void {
    const asset: Asset = { name, lods: [{ solid, print: null }], box: new Box3(), radius: 1, extras: {} };
    this.measure(asset, asset.lods[0]);
    this.assets.set(name, asset);
  }

  /**
   * The same model with other pictures on it: `variant('milestone', { km: 'km64' })`. Returns the name to place it by.
   * The keys are the slots of the model, or the names of the pictures it shows; a missing picture leaves the usual one.
   */
  variant(model: string, pictures: Readonly<Record<string, string>>): string {
    const name = `${model}|${Object.entries(pictures).map(([k, v]) => `${k}=${v}`).join('|')}`;
    if (this.assets.has(name)) return name;
    const base = this.get(model);
    if (!base || !this.prints || !base.lods[0].print) return model;
    const lods = base.lods.map((lod): Piece => {
      if (!lod.print) return lod;
      const g = new BufferGeometry();
      for (const [key, a] of Object.entries(lod.print.attributes)) g.setAttribute(key, a);
      g.setIndex(lod.print.index);
      const piece: Piece = { solid: lod.solid, print: g, shown: lod.shown };
      this.lay(piece, pictures);
      return piece;
    });
    this.assets.set(name, { ...base, name, lods });
    return name;
  }

  has(name: string): boolean {
    return this.assets.has(name);
  }

  /** Whether a print sheet has this picture. */
  hasPicture(name: string): boolean {
    return !!this.prints?.get(name);
  }

  names(): string[] {
    return [...this.assets.keys()];
  }

  get(name: string): Asset | null {
    const found = this.assets.get(name);
    if (found) return found;
    const table = { ...STAND_IN, ...this.standIns };
    const key = Object.keys(table).find((k) => name.startsWith(k));
    if (!key) return null;
    this.add(name, blockGeometry(table[key], this.surfaces));
    return this.assets.get(name)!;
  }

  /** The batches hold copies: the originals can go once they are filled. */
  dispose(): void {
    for (const asset of this.assets.values()) for (const lod of asset.lods) (lod?.solid?.dispose(), lod?.print?.dispose());
    this.assets.clear();
    this.prints = null;
  }
}

/** Named files write uv as (number of the picture · 2 + u, v). */
function readNamed(g: BufferGeometry, names: string[]): Shown {
  const uv = g.attributes.uv.array as Float32Array;
  const n = uv.length / 2;
  const shown: Shown = { names, which: new Uint8Array(n), at: new Float32Array(uv.length) };
  for (let i = 0; i < n; i++) {
    const k = Math.max(0, Math.min(names.length - 1, Math.floor((uv[i * 2] + 0.5) / 2)));
    shown.which[i] = k;
    shown.at[i * 2] = uv[i * 2] - k * 2;
    shown.at[i * 2 + 1] = uv[i * 2 + 1];
  }
  return shown;
}

/** The older files carry positions on the common sheet: finds out which picture lies there. '' = none. */
function readPlaced(g: BufferGeometry, prints: Prints): Shown {
  const uv = g.attributes.uv.array as Float32Array;
  const n = uv.length / 2;
  const shown: Shown = { names: [''], which: new Uint8Array(n), at: Float32Array.from(uv) };
  for (let i = 0; i < n; i++) {
    const name = prints.nameAt(uv[i * 2], uv[i * 2 + 1]);
    const cell = name && prints.original(name);
    if (!cell) continue;
    let k = shown.names.indexOf(name);
    if (k < 0) k = shown.names.push(name) - 1;
    shown.which[i] = k;
    shown.at[i * 2] = (uv[i * 2] - cell.u) / cell.width;
    shown.at[i * 2 + 1] = (uv[i * 2 + 1] - cell.v) / cell.height;
  }
  return shown;
}
