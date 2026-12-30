import type { AssetManager } from '../../core/AssetManager';

/** Pixels from the upper left corner of the sheet: x, y, width, height. */
type Cell = readonly [x: number, y: number, width: number, height: number];
/** What blender/environments/landmarks/prints.mjs writes next to a sheet. */
interface SheetFile {
  width: number;
  height: number;
  cells: Record<string, Cell>;
}

/** Where a picture lies: the uv of its upper left corner and its size. v runs downwards. */
export interface Picture {
  u: number;
  v: number;
  width: number;
  height: number;
}

/** Pictures touch each other on the sheet, so models leave out the outermost pixels. */
const INSET = 1.5;
/** The sheet of the place lies this far to the right of the common one; the shader takes it from there. */
const PLACE = 2;

/**
 * The printed pictures by name. A picture on the sheet of the place replaces the common one of the same name,
 * also on models that were built with the common one: a sheet with its own `place` renames the gantries.
 */
export class Prints {
  private readonly common = new Map<string, Picture>();
  private readonly own = new Map<string, Picture>();

  /** `folder` = the folder of the place under `public/textures/`. */
  static async load(assets: AssetManager, folder?: string): Promise<Prints> {
    const prints = new Prints();
    const [common, own] = await Promise.all([assets.json<SheetFile>('textures/landmarks/prints.json'), folder ? assets.json<SheetFile>(`textures/${folder}/prints.json`) : null]);
    prints.fill(prints.common, common, 0);
    prints.fill(prints.own, own, PLACE);
    return prints;
  }

  private fill(into: Map<string, Picture>, file: SheetFile | null, shift: number): void {
    for (const [name, [x, y, w, h]] of Object.entries(file?.cells ?? {})) {
      into.set(name, { u: shift + (x + INSET) / file!.width, v: (y + INSET) / file!.height, width: (w - 2 * INSET) / file!.width, height: (h - 2 * INSET) / file!.height });
    }
  }

  get(name: string): Picture | null {
    return this.own.get(name) ?? this.common.get(name) ?? null;
  }

  /** Name of the common picture that covers a point of the common sheet. */
  nameAt(u: number, v: number): string | null {
    const e = 1e-3;
    for (const [name, p] of this.common) if (u > p.u - e && v > p.v - e && u < p.u + p.width + e && v < p.v + p.height + e) return name;
    return null;
  }

  /** The common picture itself, even when the place has its own. */
  original(name: string): Picture | null {
    return this.common.get(name) ?? null;
  }
}
