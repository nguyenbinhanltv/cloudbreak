import { BatchedMesh, BufferAttribute, BufferGeometry, Group, Matrix4, Vector3, type MeshStandardMaterial } from 'three';
import type { HeroRocks, LooseRocks, RockLook } from './plans/rocks';
import { getNoiseTexture } from './road/noise';
import { loadSurface } from './road/surfaces';
import { Crossfade } from './rocks/crossfade';
import { RockCuts } from './rocks/cuts';
import { createRockMaterial, type RockUniforms } from './rocks/material';
import { HeroSet } from './rocks/heroes';
import { basePoints, rockNames, Scatter, type LooseSpec } from './rocks/scatter';
import { loadShapes, standIn, type Shape } from './rocks/shapes';
import type { WorldContext, WorldSystem, WorldView } from './types';

interface LooseRock {
  center: Vector3;
  radius: number;
  kind: number;
  level: number;
  id: number;
}

/** Distances in multiples of the radius at which a loose rock changes to level 1, level 2 and disappears. */
const LOOSE_LOD = [13, 40, 150] as const;
/** Loose rocks that can change their shape at the same time. */
const SPARES = 64;

/** Rock along the road cuts, boulders and ledges on the slopes and in the streams, and the rocky shore. */
export class RockSystem implements WorldSystem {
  readonly group = new Group();

  private readonly owned: { dispose(): void }[] = [];
  private cuts: RockCuts | null = null;
  private readonly heroes: HeroSet[] = [];
  private readonly loose: LooseRock[] = [];
  private batch: BatchedMesh | null = null;
  private fade: Crossfade | null = null;
  /** Geometry ids of the batch: kind * 3 + level. */
  private readonly geometryIds: number[] = [];
  private readonly uniforms: RockUniforms = { uTime: { value: 0 }, uNoise: { value: getNoiseTexture() } };
  private lodScale = 1;
  /** On Low the shade baked into the rock has to do: side by side the pictures look the same, with up to 18 draw calls less together with the terrain. */
  private casts = true;
  private cursor = 0;
  private readonly lastEye = new Vector3(Infinity, 0, 0);

  constructor() {
    this.group.name = 'Rocks';
  }

  async load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void> {
    const { assets, path, quality } = ctx;
    const { look, cuts, loose, heroes } = ctx.world.rocks;
    this.lodScale = quality.lodScale;
    this.casts = quality.level !== 'low';
    // Packed into one draw call there, see StaticBatches.ts.
    this.group.userData.still = !this.casts;
    const cut = cuts && path.def.barriers.some((b) => b.kind === 'rockcut') ? cuts : null;
    const [stone, relief, mask, cutShapes, looseShapes] = await Promise.all([
      cut || loose ? loadSurface(assets, look.surface, ctx.world) : null,
      cut ? assets.texture(cut.relief, { repeat: false }) : null,
      cut ? assets.texture(cut.mask, { repeat: false }) : null,
      cut ? loadShapes(ctx, cut.model) : null,
      loose ? loadShapes(ctx, loose.models.model) : null,
    ]);
    onProgress?.(0.3);
    const rich = quality.level !== 'low';
    if (cut && stone && cutShapes?.size) {
      const material = createRockMaterial('cliff', look, stone, this.uniforms, { relief, mask, tide: !!loose?.coast, rich });
      this.owned.push(material);
      this.cuts = new RockCuts(cut, this.casts, this.group, this.owned);
      await this.cuts.build(ctx, cutShapes, material, (f) => onProgress?.(0.3 + 0.4 * f));
    }
    for (const plan of heroes ?? []) await this.buildHeroes(ctx, plan, { ...look, ...plan.look }, rich);
    if (loose && stone && looseShapes) {
      const material = createRockMaterial('loose', look, stone, this.uniforms, { tide: !!loose.coast, rich });
      this.owned.push(material);
      this.buildLoose(ctx, loose, looseShapes, material);
    }
    ctx.scene.add(this.group);
    onProgress?.(1);
  }

  private async buildHeroes(ctx: WorldContext, plan: HeroRocks, look: RockLook, rich: boolean): Promise<void> {
    const { assets } = ctx;
    const [stone, relief, mask, shapes] = await Promise.all([
      loadSurface(assets, look.surface, ctx.world),
      assets.texture(plan.models.relief, { repeat: false }),
      assets.texture(plan.models.paint, { repeat: false, srgb: true }),
      loadShapes(ctx, plan.models.model),
    ]);
    if (!relief || !mask || !shapes.size) return;
    const material = createRockMaterial('hero', look, stone, this.uniforms, { relief, mask, tide: !!ctx.world.rocks.loose?.coast, rich });
    const set = new HeroSet(ctx, plan, shapes);
    const batch = set.build(material, this.casts, this.group);
    this.owned.push(material);
    if (batch) this.owned.push(batch);
    this.heroes.push(set);
  }

  private buildLoose(ctx: WorldContext, plan: LooseRocks, shapes: Map<string, Shape[]>, material: MeshStandardMaterial): void {
    const specs: LooseSpec[] = [];
    const geometries: BufferGeometry[] = [];
    let vertices = 0;
    let indices = 0;
    const { small, middle, large, slabs, stacks } = plan.models;
    const guess = (name: string): number => (small.includes(name) ? 0.7 : middle.includes(name) ? 1.5 : large.includes(name) ? 2.4 : slabs.includes(name) || stacks?.includes(name) ? 4.5 : 8);
    for (const [kind, name] of rockNames(plan.models).entries()) {
      const lods = shapes.get(name) ?? standIn(kind, guess(name));
      let radius = 0;
      let height = 0;
      const top = lods[0];
      for (let i = 0; i < top.position.length; i += 3) {
        radius = Math.max(radius, Math.hypot(top.position[i], top.position[i + 2]));
        height = Math.max(height, top.position[i + 1]);
      }
      specs.push({ name, radius, height, base: basePoints(top.position, radius) });
      for (let level = 0; level < 3; level++) {
        const shape = lods[Math.min(level, lods.length - 1)];
        const g = new BufferGeometry();
        g.setAttribute('position', new BufferAttribute(shape.position, 3));
        g.setAttribute('normal', new BufferAttribute(shape.normal, 3));
        g.setAttribute('aMask', new BufferAttribute(shape.mask, 4, true));
        g.setIndex(new BufferAttribute(shape.index, 1));
        geometries.push(g);
        vertices += shape.position.length / 3;
        indices += shape.index.length;
      }
    }
    const matrices: Matrix4[] = [];
    const scatter = new Scatter(ctx, plan, specs, (kind, matrix, center, radius) => {
      this.loose.push({ center, radius, kind, level: 2, id: -1 });
      matrices.push(matrix);
    });
    for (const set of this.heroes) for (const { x, z, r } of set.discs) scatter.reserve(x, z, r);
    scatter.run();
    if (!this.loose.length) return;
    const batch = new BatchedMesh(this.loose.length + SPARES, vertices, indices, material);
    batch.name = 'loose rocks';
    batch.sortObjects = false;
    batch.castShadow = this.casts;
    batch.receiveShadow = true;
    batch.frustumCulled = false;
    // One mesh for the whole coast: every rock in it is culled on its own.
    batch.userData.alwaysVisible = true;
    for (const g of geometries) this.geometryIds.push(batch.addGeometry(g));
    this.loose.forEach((rock, i) => {
      rock.id = batch.addInstance(this.geometryIds[rock.kind * 3 + 2]);
      batch.setMatrixAt(rock.id, matrices[i]);
    });
    this.batch = batch;
    this.fade = new Crossfade(batch, SPARES, this.geometryIds[0]);
    this.owned.push(batch);
    this.group.add(batch);
  }

  // -------------------------------------------------------------------------------------------- every frame

  update(dt: number, view: WorldView): void {
    this.uniforms.uTime.value = view.time;
    const eye = view.camera.position;
    this.cuts?.update(eye, this.lodScale);
    const cut = eye.distanceToSquared(this.lastEye) > 900;
    this.lastEye.copy(eye);
    for (const set of this.heroes) set.update(dt, eye, this.lodScale, cut);
    const { batch, fade, loose } = this;
    if (!batch || !fade) return;
    fade.update(cut ? 0 : dt);
    // An eighth of the rocks per frame is enough; the first frame looks at all of them.
    // So does the first frame after a cut to another camera.
    const steps = cut ? loose.length : Math.ceil(loose.length / 8);
    for (let i = 0; i < steps; i++) {
      const rock = loose[this.cursor];
      this.cursor = (this.cursor + 1) % loose.length;
      const d = eye.distanceTo(rock.center) / (rock.radius * this.lodScale);
      let level = 0;
      // A little slack keeps a rock from changing to and fro.
      while (level < 3 && d >= LOOSE_LOD[level] * (rock.level > level ? 0.96 : 1)) level++;
      if (level === rock.level) continue;
      const geometry = level === 3 ? null : this.geometryIds[rock.kind * 3 + level];
      if (cut || dt <= 0) {
        batch.setVisibleAt(rock.id, geometry !== null);
        if (geometry !== null) batch.setGeometryIdAt(rock.id, geometry);
      } else if (!fade.change(rock.id, geometry, rock.level === 3)) continue;
      rock.level = level;
    }
  }

  dispose(): void {
    this.group.removeFromParent();
    this.group.clear();
    for (const x of this.owned) x.dispose();
    this.owned.length = 0;
    this.cuts = null;
    this.heroes.length = 0;
    this.loose.length = 0;
    this.geometryIds.length = 0;
    this.batch = null;
    this.fade = null;
    this.lastEye.set(Infinity, 0, 0);
    this.cursor = 0;
  }
}
