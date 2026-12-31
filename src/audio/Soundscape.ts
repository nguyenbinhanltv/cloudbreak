import { Vector3 } from 'three';
import type { BarrierKind, Side } from '../tracks/types';
import type { Ambience, SoundPlan, SoundPoint } from '../world/plans/sound';
import type { StreamSound } from '../world/plans/streams';
import type { RoadPath } from '../world/RoadPath';
import type { AudioFrame } from './AudioManager';
import { clamp, smoothstep } from './dsp/core';
import { silentPlace, type PlaceControls } from './dsp/places';

const DEFAULTS: Required<Ambience> = { sea: 0, forest: 1, cicadas: 0, crickets: 0, pines: 0, wind: 0, river: 0, echo: 1 };
/** Neighbouring zones blend over this many metres either way. */
const BLEND = [-40, -20, 0, 20, 40];
/** Walls lower than this throw nothing back, metres. */
const WALL = 1.2;
/** What a slope beside the road gives back, against stone. */
const HARDNESS: Partial<Record<BarrierKind, number>> = { bank: 0.35 };
const LOUDEST_ECHO = 1.4;

const waterReach = (size: number): number => 80 + 340 * size;

interface Source {
  kind: SoundPoint['kind'];
  at: Vector3;
  size: number;
  reach: number;
}

/** Turns the sound plan of a track into what the ears get at one place of the road. */
export class Soundscape {
  private readonly zones = new Map<string, Required<Ambience>>();
  private readonly elsewhere: Required<Ambience>;
  private readonly sources: Source[];
  private readonly place: PlaceControls = silentPlace();
  private readonly right = new Vector3();

  constructor(private readonly path: RoadPath, plan: SoundPlan) {
    this.elsewhere = { ...DEFAULTS, ...plan.everywhere };
    for (const [id, ambience] of Object.entries(plan.zones ?? {})) this.zones.set(id, { ...this.elsewhere, ...ambience });
    this.sources = (plan.points ?? []).map(({ kind, s, d, up = 0, size = 0.5, reach }) => {
      const at = new Vector3();
      path.toWorld(s, d, at);
      at.y += up;
      return { kind, at, size, reach: reach ?? (kind === 'waterfall' ? waterReach(size) : 380) };
    });
  }

  /** Brooks and falls that stand in the finished world. */
  addWater(sounds: readonly StreamSound[]): void {
    for (const { x, y, z, strength } of sounds) this.sources.push({ kind: 'waterfall', at: new Vector3(x, y, z), size: strength, reach: waterReach(strength) });
  }

  private level(key: keyof Ambience, s: number): number {
    let sum = 0;
    for (const step of BLEND) sum += (this.zones.get(this.path.zoneAt(s + step).id) ?? this.elsewhere)[key];
    return sum / BLEND.length;
  }

  /** Writes everything the place decides into the frame. `rain` and the camera of the frame have to be set already. `gale`: a snowstorm. */
  listen(f: AudioFrame, gale = 0): void {
    const { path } = this;
    const { s, d } = f.player;
    const canopy = path.lookup(path.canopy, s);
    const height = clamp(1 - (f.camera.position.y - 20) / 260, 0.12, 1);
    f.ocean = this.level('sea', s) * (height * (1 - canopy * 0.75));
    // No bird sings in a storm.
    f.forest = this.level('forest', s) * (0.2 + canopy * 0.8) * (1 - gale);

    const left = this.wall(s, 'left', path.lookup(path.halfLeft, s) + d);
    const right = this.wall(s, 'right', path.lookup(path.halfRight, s) - d);
    const near = Math.min(left, right);
    f.wallSide = left < right ? -1 : 1;
    f.wall = 1 - smoothstep(1, 11, near);
    const echo = this.level('echo', s) * (near < 99 ? (HARDNESS[path.barrierAt(s, left < right ? 'left' : 'right')] ?? 1) : 1);
    if (echo !== 1) f.wall = Math.min(LOUDEST_ECHO, f.wall * echo);

    const p = (f.place = this.place);
    // Insects wait until the rain is over.
    const dry = 1 - 0.85 * f.rain;
    p.cicadas = this.level('cicadas', s) * dry;
    p.crickets = this.level('crickets', s) * dry;
    p.pines = Math.max(this.level('pines', s), 0.7 * gale * canopy);
    p.wind = Math.max(this.level('wind', s), 0.85 * gale);
    p.river = this.level('river', s);
    this.points(f, p);
  }

  /** Metres to the wall on one side, or far away where there is none. */
  private wall(s: number, side: Side, distance: number): number {
    return this.path.wallHeight(s, side) > WALL ? distance : 99;
  }

  /** The loudest source of each kind is the one that is heard. */
  private points(f: AudioFrame, p: PlaceControls): void {
    p.fall = p.bells = p.village = p.boat = p.pipe = 0;
    let life = 0;
    const { camera } = f;
    const ear = camera.position;
    this.right.setFromMatrixColumn(camera.matrixWorld, 0);
    for (const { kind, at, size, reach } of this.sources) {
      const distance = ear.distanceTo(at);
      if (distance >= reach) continue;
      const edge = smoothstep(reach, reach * 0.55, distance);
      const pan = clamp(((at.x - ear.x) * this.right.x + (at.y - ear.y) * this.right.y + (at.z - ear.z) * this.right.z) / (distance + 6), -0.9, 0.9);
      if (kind === 'waterfall') {
        // A tall fall is wide: it stays loud over a longer way than a rill.
        const level = edge * (0.18 + 0.82 * size) * ((6 + 24 * size) / Math.max(6 + 24 * size, distance)) ** 0.9;
        if (level <= p.fall) continue;
        p.fall = level;
        p.fallPan = pan;
        p.fallSize = size;
        p.fallNear = Math.exp(-distance / 45);
      } else {
        const level = edge * size * (30 / Math.max(30, distance)) ** 0.7;
        if (kind === 'herd') p.bells = Math.max(p.bells, level);
        else if (kind === 'boat') p.boat = Math.max(p.boat, level);
        else if (kind === 'pipe') p.pipe = Math.max(p.pipe, level);
        else p.village = Math.max(p.village, level);
        if (level <= life) continue;
        life = level;
        p.lifePan = pan;
      }
    }
  }
}
