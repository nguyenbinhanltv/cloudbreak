import { Group, Vector3, type HemisphereLight, type MeshStandardMaterial, type Texture } from 'three';
import type { WorldContext, WorldSystem, WorldView } from './types';
import { Area, Batch } from './landmarks/batch';
import { Cables } from './landmarks/cables';
import { roadsideOf } from './landmarks/clear';
import type { Kit, Mover } from './landmarks/kit';
import { Lamps } from './landmarks/lamps';
import { Library } from './landmarks/library';
import { createLandmarkMaterial, createLandmarkUniforms, createPrintMaterial, loadSurfaceArrays } from './landmarks/material';
import { placeRoadside } from './landmarks/roadside';
import { ShapeBuilder } from './landmarks/shapes';
import { Site } from './landmarks/site';
import { SurfaceTable } from './landmarks/surfaces';

/** Metres of road whose furniture is hidden together. */
const STRETCH = 200;

/**
 * The stage for everything people built. The plan of the place says which models to load, what stands along the road and
 * what else to put up; this class owns the tools for it (see `Kit`), and what the place needs every frame.
 *
 * All of it shares two texture arrays and one or two print sheets, so hundreds of pieces come down to a handful of draw calls.
 */
export class Landmarks implements WorldSystem {
  readonly root = new Group();
  private readonly uniforms = createLandmarkUniforms();
  private readonly cables = new Cables();
  private lamps = new Lamps();
  private batches: Batch[] = [];
  private movers: Mover[] = [];
  private areas: Area[] = [];
  private materials: MeshStandardMaterial[] = [];
  private textures: Texture[] = [];
  private ctx: WorldContext | null = null;
  private fill: HemisphereLight | null = null;
  private node = Number.NaN;

  constructor() {
    this.root.name = 'landmarks';
  }

  /** Lamps are lit. By moonlight the sun direction is that of the moon, so the light of the sky decides as well. */
  private get night(): boolean {
    const { ctx, fill } = this;
    if (!ctx) return false;
    return ctx.sunDirection.y < 0.05 || (!!fill && fill.intensity * Math.max(fill.color.r, fill.color.g, fill.color.b) < 0.015);
  }

  /** Where the train of this place is, or null while none runs. */
  get trainPosition(): Vector3 | null {
    return this.movers.find((m) => m.position !== undefined)?.position ?? null;
  }

  async load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    this.ctx = ctx;
    this.fill = (ctx.scene.getObjectsByProperty('isHemisphereLight', true)[0] as HemisphereLight | undefined) ?? null;
    const { assets, path, quality, terrain } = ctx;
    const plan = ctx.world.landmarks;
    const surfaces = new SurfaceTable(plan.surfaces);
    const library = new Library(surfaces, plan.standIns);
    const sheet = (folder: string): Promise<Texture | null> => assets.texture(`textures/${folder}/prints.webp`, { srgb: true, repeat: false });
    const [arrays, prints, own] = await Promise.all([
      loadSurfaceArrays(assets, quality.anisotropy, surfaces),
      sheet('landmarks'),
      plan.prints ? sheet(plan.prints) : null,
      library.load(assets, plan.models, plan.prints),
    ]);
    onProgress?.(0.5);
    this.textures = [arrays.color, arrays.shape];
    const solid = createLandmarkMaterial(arrays, this.uniforms);
    const moving = createLandmarkMaterial(arrays, this.uniforms, { moving: true, dayGlow: 0.32 });
    const print = createPrintMaterial(prints, this.uniforms, quality.anisotropy, own);
    this.materials = [solid, moving, print];

    // Low shows the simpler shapes of the buildings a little earlier than those of the plants and rocks.
    const lodScale = quality.lodScale * (quality.level === 'low' ? 0.75 : 1);
    const near = new Batch(library, { solid, print }, { name: 'landmarks', shadows: true, lodScale });
    const far = new Batch(library, { solid, print }, { name: 'landmarks-far', shadows: false, lodScale });
    if (quality.level === 'low') near.castSimply();
    this.batches = [near, far];
    this.lamps = new Lamps(plan.lamps);
    const stretches = this.cutRoad();
    const objects: Parameters<Kit['add']>[0][] = [];
    const kit: Kit = {
      ctx, path, terrain, quality, library, near, far,
      site: new Site(path, terrain),
      cables: this.cables,
      lamps: this.lamps,
      open: new Area([]),
      moving: (name, o) => {
        const batch = new Batch(library, { solid: moving, print }, { name, shadows: o?.shadows ?? false, lodScale, moving: true });
        this.batches.push(batch);
        return batch;
      },
      shape: () => new ShapeBuilder(surfaces),
      raise: (name, shape, { batch = near, ...o } = {}) => {
        if (shape.empty) return false;
        library.add(name, shape.build());
        return batch.place(name, kit.site.free(0, 0, 0), { fade: 0, ...o }) >= 0;
      },
      area: (points, hidden) => {
        const area = new Area(points, hidden);
        this.areas.push(area);
        return area;
      },
      areaAt: (s) => stretches[Math.max(0, Math.min(stretches.length - 1, Math.floor((s - path.sMin) / STRETCH)))],
      add: (object) => void objects.push(object),
      animate: (mover) => void this.movers.push(mover),
    };
    const set = roadsideOf(plan, path);
    if (set) placeRoadside(kit, set);
    plan.build?.(kit);
    onProgress?.(0.7);

    this.areas.push(...stretches);
    if (kit.site.landed) {
      for (let i = 0; i < this.areas.length; i++) {
        this.areas[i].bake(path, terrain);
        // The loading screen keeps moving.
        if (i % 3 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
      }
    }
    onProgress?.(0.9);
    for (const batch of this.batches) {
      batch.build();
      this.root.add(batch.root);
    }
    this.cables.build(quality.level === 'low');
    this.root.add(this.cables.root, ...objects);
    this.lamps.collect(near);
    this.lamps.collect(far);
    const lamps = this.lamps.build();
    if (lamps) this.root.add(lamps);
    library.dispose();
    ctx.scene.add(this.root);
    onProgress?.(1);
  }

  /** One sight area for every stretch of the road. Things stand higher and further out on the side of the mountain. */
  private cutRoad(): Area[] {
    const { path } = this.ctx!;
    const out: Area[] = [];
    for (let s = path.sMin; s < path.sMax; s += STRETCH) {
      const points: Vector3[] = [];
      for (const q of [s + 20, s + STRETCH / 2, s + STRETCH - 20]) {
        const { uphill } = path.zoneAt(q);
        for (const [side, k] of [['left', -1], ['right', 1]] as const) {
          const up = uphill === side || uphill === 'both';
          const p = new Vector3();
          path.toWorld(q, k * (up ? 11 : 9), p);
          p.y += up ? 10 : 6;
          points.push(p);
        }
      }
      out.push(new Area(points));
    }
    return out;
  }

  update(dt: number, view: WorldView): void {
    const { ctx, uniforms } = this;
    if (!ctx) return;
    uniforms.uTime.value = view.time;
    const exposure = ctx.renderer.toneMappingExposure;
    const { night } = this;
    const lamps = view.lamps ?? (night ? 1 : 0);
    uniforms.uNight.value = lamps;
    uniforms.uLamp.value = 1 / exposure;
    uniforms.uWet.value = 0.2 + 0.7 * ctx.path.lookup(ctx.path.wetness, view.playerS);
    view.night = night;
    for (const mover of this.movers) mover.update(dt, view);
    this.cables.update(view.camera, view.pixels, (night ? 0.012 : 0.05) / exposure);
    this.lamps.update(lamps > 0, view.time, lamps / exposure, view.pixels / 2 / Math.tan((view.camera.fov * Math.PI) / 360));

    // Hills hide whole places from a camera on the road; a camera that flies elsewhere sees everything.
    const near = view.camera.position.distanceToSquared(view.playerPosition) < 60 * 60;
    const node = near ? Math.round(view.playerS / 16) : Number.POSITIVE_INFINITY;
    let changed = false;
    if (node !== this.node) {
      this.node = node;
      for (const area of this.areas) {
        const before = area.visible;
        changed = area.update(near ? view.playerS : null) !== before || changed;
      }
    }
    for (const batch of this.batches) {
      if (changed) batch.refresh(view.camera);
      else batch.update(view.camera);
    }
  }

  /** For a new race: everything that moves goes back to where it begins. */
  reset(): void {
    for (const mover of this.movers) mover.reset?.();
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const batch of this.batches) batch.dispose();
    this.cables.dispose();
    for (const mover of this.movers) mover.dispose?.();
    this.lamps.dispose();
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
    this.batches = [];
    this.areas = [];
    this.movers = [];
    this.ctx = null;
    this.fill = null;
  }
}
