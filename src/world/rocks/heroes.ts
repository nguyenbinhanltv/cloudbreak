import { BatchedMesh, BufferAttribute, BufferGeometry, Euler, Matrix4, Quaternion, Vector3, type Group, type MeshStandardMaterial } from 'three';
import type { Side } from '../../tracks/types';
import type { HeroKit, HeroPose, HeroRocks } from '../plans/rocks';
import { createRandom } from '../road/noise';
import type { WorldContext } from '../types';
import { Crossfade } from './crossfade';
import { viewCeiling } from './scatter';
import type { Shape } from './shapes';

/** Distances in multiples of the radius at which a hero rock changes to the next level. The last level never goes away. */
const HERO_LOD = [5, 12, 32] as const;

/** Hero rocks that can change their shape at the same time; up to 30 do on Mã Pì Lèng. */
const SPARES = 32;

interface Placed {
  center: Vector3;
  radius: number;
  /** Geometry ids per level. */
  ids: readonly number[];
  level: number;
  id: number;
}

/** Round place that other rocks keep out of. */
export interface Disc {
  x: number;
  z: number;
  r: number;
}

/** One set of hero rocks: composed by the place, drawn as one batch. */
export class HeroSet {
  readonly discs: Disc[] = [];
  private readonly placed: Placed[] = [];
  private batch: BatchedMesh | null = null;
  private fade: Crossfade | null = null;

  constructor(
    private readonly ctx: WorldContext,
    private readonly plan: HeroRocks,
    private readonly shapes: Map<string, Shape[]>,
  ) {}

  build(material: MeshStandardMaterial, casts: boolean, group: Group): BatchedMesh | null {
    const wanted: { name: string; matrix: Matrix4; scale: number }[] = [];
    this.plan.compose(this.kit((name, matrix, scale) => wanted.push({ name, matrix, scale })));
    const names = [...new Set(wanted.map((w) => w.name))];
    if (!names.length) return null;
    const used = names.map((name) => this.shapes.get(name)!);
    const all = used.flat();
    const batch = new BatchedMesh(wanted.length + SPARES, all.reduce((n, s) => n + s.position.length / 3, 0), all.reduce((n, s) => n + s.index.length, 0), material);
    const ids = new Map(names.map((name, i) => [name, used[i].map((shape) => batch.addGeometry(geometryOf(shape)))]));
    for (const { name, matrix, scale } of wanted) {
      const levels = ids.get(name)!;
      const id = batch.addInstance(levels[levels.length - 1]);
      batch.setMatrixAt(id, matrix);
      const { center, radius } = this.boundsOf(name);
      this.placed.push({ center: center.clone().applyMatrix4(matrix), radius: radius * scale, ids: levels, level: levels.length - 1, id });
    }
    batch.name = 'hero rocks';
    batch.sortObjects = false;
    batch.castShadow = casts;
    batch.receiveShadow = true;
    batch.frustumCulled = false;
    batch.userData.alwaysVisible = true;
    this.batch = batch;
    this.fade = new Crossfade(batch, SPARES, this.placed[0].ids[0]);
    group.add(batch);
    return batch;
  }

  /** With `cut` the camera has jumped: the rocks take their shapes at once. */
  update(dt: number, eye: Vector3, lodScale: number, cut: boolean): void {
    const { batch, fade } = this;
    if (!batch || !fade) return;
    fade.update(cut ? 0 : dt);
    for (const rock of this.placed) {
      const d = eye.distanceTo(rock.center) / (rock.radius * lodScale);
      let level = 0;
      // A little slack keeps a rock from flickering between two levels.
      while (level < rock.ids.length - 1 && d > HERO_LOD[Math.min(level, 2)] * (rock.level > level ? 0.94 : 1)) level++;
      if (level === rock.level) continue;
      if (cut || dt <= 0) batch.setGeometryIdAt(rock.id, rock.ids[level]);
      else if (!fade.change(rock.id, rock.ids[level], false)) continue;
      rock.level = level;
    }
  }

  private readonly bounds = new Map<string, { center: Vector3; radius: number; foot: number }>();

  /** Middle and radius of the visible part, and the half width at the ground line. */
  private boundsOf(name: string): { center: Vector3; radius: number; foot: number } {
    let b = this.bounds.get(name);
    if (!b) {
      const lods = this.shapes.get(name);
      if (!lods) throw new Error(`No rock ${name} in ${this.plan.models.model}`);
      const p = lods[0].position;
      let top = 0;
      let foot = 0;
      for (let i = 0; i < p.length; i += 3) {
        top = Math.max(top, p[i + 1]);
        if (p[i + 1] > -0.5) foot = Math.max(foot, Math.hypot(p[i], p[i + 2]));
      }
      b = { center: new Vector3(0, top / 2, 0), radius: Math.hypot(foot, top / 2), foot };
      this.bounds.set(name, b);
    }
    return b;
  }

  private kit(emit: (name: string, matrix: Matrix4, scale: number) => void): HeroKit {
    const { path, terrain } = this.ctx;
    const random = createRandom(65537);
    const at = { x: 0, y: 0, z: 0 };
    const views = (path.def.views ?? []).map((v) => ({ ...v, sign: v.side === 'left' ? -1 : 1 }));
    const lineAt = (s: number, side: Side): number => path.lookup(side === 'left' ? path.halfLeft : path.halfRight, s) + path.def.shoulder;
    const put = (name: string, x: number, z: number, o: HeroPose = {}): void => {
      const { scale = 1, tall = 1, sink = 0, yaw = 0, lean = [0, 0] } = o;
      const { foot } = this.boundsOf(name);
      const rad = Math.PI / 180;
      const turn = new Quaternion().setFromEuler(new Euler(lean[0] * rad, yaw * rad, -lean[1] * rad, 'YXZ'));
      const position = new Vector3(x, (o.y ?? terrain.heightAt(x, z)) - sink, z);
      emit(name, new Matrix4().compose(position, turn, new Vector3(scale, scale * tall, scale)), scale * Math.max(1, tall));
      this.discs.push({ x, z, r: foot * scale });
    };
    /** Yaw in degrees that turns the front of a rock beside the road towards it. */
    const facing = (s: number, side: Side): number => ((path.lookup(path.heading, s) + (side === 'left' ? Math.PI / 2 : -Math.PI / 2)) * 180) / Math.PI;
    return {
      path, terrain, random, put,
      beside: (name, s, side, behind, o = {}) => {
        path.toWorld(s, (side === 'left' ? -1 : 1) * (lineAt(s, side) + behind), at);
        put(name, at.x, at.z, { ...o, yaw: facing(s, side) + (o.yaw ?? 0) });
      },
      strew: ({ names, side, from, to, near, far, each, scale = [0.85, 1.2], sink = 0 }) => {
        const sign = side === 'left' ? -1 : 1;
        for (let s = from + each * random(); s < to; s += each * (0.6 + 0.8 * random())) {
          const name = names[Math.floor(random() * names.length)];
          const size = scale[0] + (scale[1] - scale[0]) * random();
          const yaw = random() * 360;
          const { foot, center } = this.boundsOf(name);
          const r = foot * size;
          for (let tries = 0; tries < 4; tries++) {
            path.toWorld(s, sign * (lineAt(s, side) + near + r + (far - near) * random() ** 1.5), at);
            const { x, z } = at;
            const here = path.nearest(x, z, 200);
            if (here && Math.abs(here.d) < lineAt(here.s, here.d < 0 ? 'left' : 'right') + r + 0.6) continue;
            if (here && terrain.heightAt(x, z) + 2 * center.y * size > viewCeiling(path, views, here.s, here.d)) continue;
            if (this.discs.some((q) => Math.hypot(q.x - x, q.z - z) < (q.r + r) * 0.8)) continue;
            put(name, x, z, { scale: size, yaw, sink });
            break;
          }
        }
      },
    };
  }
}

function geometryOf(shape: Shape): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(shape.position, 3));
  g.setAttribute('normal', new BufferAttribute(shape.normal, 3));
  g.setAttribute('aHero', new BufferAttribute(shape.uv ?? new Float32Array((shape.position.length / 3) * 2), 2));
  g.setIndex(new BufferAttribute(shape.index, 1));
  return g;
}
