import { say, t } from '../i18n';
import { MeshDepthMaterial, type BatchedMesh, type InstancedMesh, type Material, type Mesh, type PerspectiveCamera, type Scene, type Vector3, type WebGLRenderer } from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { AssetManager } from '../core/AssetManager';
import type { LoadingPart, TrackWorld } from '../tracks/world';
import { ChunkManager } from './ChunkManager';
import { Landmarks } from './Landmarks';
import { RoadGenerator } from './RoadGenerator';
import { laySnow } from './shaders/snow';
import { StaticBatches } from './StaticBatches';
import type { RoadPath } from './RoadPath';
import { RockSystem } from './RockSystem';
import { TerrainGenerator } from './TerrainGenerator';
import { Streams } from './Streams';
import type { WorldContext, WorldSystem, WorldView } from './types';
import { VegetationSystem } from './VegetationSystem';
import { WaterSystem } from './WaterSystem';
import { WeatherSystem } from './WeatherSystem';

/** Share of the loading bar each part takes, roughly its share of the time. */
const WEIGHTS = { weather: 0.16, terrain: 0.24, road: 0.12, water: 0.06, streams: 0.03, flora: 0.2, rocks: 0.08, landmarks: 0.1, sightlines: 0.04 };
/** The same for a thing only one place has, unless it says so itself. */
const EXTRA_WEIGHT = 0.04;

/** What a part downloads at least before its files alone move the bar: the first one is often a tiny list of the others. */
const LEAST_BYTES = 4e6;

/** Where the player is, or whatever else the camera follows. */
export interface Focus {
  position: Vector3;
  s: number;
  speed: number;
  /** The camera has left the road (aerial shot, photo mode): nothing may be left out of the picture. */
  free: boolean;
  /** Height of the picture in pixels. */
  pixels: number;
}

/** Builds one track's world and keeps it alive while the race runs. */
export class EnvironmentManager {
  readonly weather: WeatherSystem;
  readonly road: RoadGenerator;
  readonly landmarks = new Landmarks();
  /** Brooks and falls; `streams.sounds` lists where they can be heard. */
  readonly streams = new Streams();
  private readonly terrain = new TerrainGenerator();
  private readonly systems: WorldSystem[] = [];
  readonly chunks: ChunkManager;
  /** Low: everything still that is made of one material is one draw call. */
  private packed: StaticBatches | null = null;
  private readonly shadowMaterials = new Map<string, MeshDepthMaterial>();
  private view: WorldView | null = null;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly path: RoadPath,
    private readonly world: TrackWorld,
    private readonly assets: AssetManager,
    private readonly quality: GraphicsPreset,
  ) {
    this.weather = new WeatherSystem(renderer, scene, quality, world.weather, path.def.id);
    // The strip beside the road wears the terrain's own material, known once the terrain is prepared.
    this.road = new RoadGenerator(() => this.terrain.groundMaterial);
    this.chunks = new ChunkManager(path, this.terrain, world.legs !== 'apart');
  }

  /** Rejects between two parts once `left` says that nobody waits any more: a part that is half done could not be given back. */
  async load(weatherId: string, onProgress: (fraction: number, label: string) => void, left = (): boolean => false): Promise<void> {
    this.assets.ofPlace = true;
    try {
      await this.build(weatherId, onProgress, left);
    } finally {
      this.assets.ofPlace = false;
    }
  }

  private async build(weatherId: string, onProgress: (fraction: number, label: string) => void, left: () => boolean): Promise<void> {
    const { path, world, assets, quality } = this;
    const extras = world.extras?.() ?? [];
    const total = Object.values(WEIGHTS).reduce((a, b) => a + b) - (world.water ? 0 : WEIGHTS.water) - (world.streams ? 0 : WEIGHTS.streams)
      + extras.reduce((sum, extra) => sum + (extra.weight ?? EXTRA_WEIGHT), 0);
    let done = 0;
    const stage = async (share: number, label: string, work: (report: (f: number) => void) => Promise<void>): Promise<void> => {
      if (left()) throw new Error('left');
      const weight = share / total;
      // Parts report little while their files are on the way, and on a slow line that is most of the time: the bytes
      // that have arrived since the part began fill what it has not reported yet.
      const { asked, settled } = assets.traffic;
      let reported = 0;
      let shown = 0;
      const tell = (): void => {
        const arrived = (assets.traffic.settled - settled) / Math.max(LEAST_BYTES, assets.traffic.asked - asked);
        shown = Math.max(shown, reported + (1 - reported) * 0.9 * arrived);
        onProgress(done + weight * shown, label);
      };
      tell();
      const clock = setInterval(tell, 250);
      try {
        await work((f) => {
          reported = Math.min(1, f);
          tell();
        });
      } finally {
        clearInterval(clock);
      }
      done += weight;
      onProgress(done, label);
      // Give the page a frame between the big steps.
      await new Promise((resolve) => setTimeout(resolve, 0));
    };
    const line = (part: LoadingPart): string => (world.loading?.[part] ? say(world.loading[part]) : t.loading[part]);
    await stage(WEIGHTS.weather, line('weather'), () => this.weather.load(weatherId));
    const { along, snow } = this.weather.preset;
    path.setWetness(along?.wetness);
    path.setSnow(snow && along?.snow);
    // Every part is on the list from its first step on, so that `dispose` gives back what it holds however far it came.
    await stage(WEIGHTS.terrain * 0.6, line('terrain'), () => {
      this.systems.push(this.terrain);
      return this.terrain.prepare({ assets, path, quality, world });
    });
    await this.weather.settle(this.terrain, path);
    const ctx: WorldContext = {
      scene: this.scene, renderer: this.renderer, path, world, quality, assets, terrain: this.terrain, sunDirection: this.weather.sunDirection, frozen: !!snow,
    };
    const add = (weight: number, label: string, system: WorldSystem): Promise<void> => stage(weight, label, (report) => {
      this.systems.push(system);
      return system.load(ctx, report);
    });
    await stage(WEIGHTS.terrain * 0.4, line('terrain'), (report) => this.terrain.load(ctx, report));
    await add(WEIGHTS.road, line('road'), this.road);
    if (world.water) await add(WEIGHTS.water, line('water'), new WaterSystem());
    if (world.streams) await add(WEIGHTS.streams, line('water'), this.streams);
    await add(WEIGHTS.rocks, line('rocks'), new RockSystem());
    await add(WEIGHTS.landmarks, line('landmarks'), this.landmarks);
    await add(WEIGHTS.flora, line('flora'), new VegetationSystem());
    for (const extra of extras) await add(extra.weight ?? EXTRA_WEIGHT, extra.label ? say(extra.label) : line('landmarks'), extra);
    this.road.setWetness(Math.max(0.15, this.weather.wetness));
    if (snow) laySnow(this.scene, this.terrain.materials, snow.cover);
    if (quality.level === 'low') this.packed = new StaticBatches(this.scene);
    this.separateShadowMaterials();
    await stage(WEIGHTS.sightlines, line('flora'), (report) => {
      this.chunks.collect(this.scene);
      return this.chunks.bake(report);
    });
  }

  /**
   * three.js draws all plain shadows with one material and looks its program up again whenever the kind of mesh changes
   * between single, instanced and batched, many times per frame in a forest. Every kind gets a material of its own.
   */
  private separateShadowMaterials(): void {
    this.scene.traverse((object) => {
      const mesh = object as Mesh & Partial<InstancedMesh & BatchedMesh>;
      if (!(mesh.isInstancedMesh || mesh.isBatchedMesh) || !mesh.castShadow || mesh.customDepthMaterial || Array.isArray(mesh.material)) return;
      const { alphaTest, alphaToCoverage } = mesh.material as Material;
      if (alphaTest > 0 || alphaToCoverage) return;
      const coloured = mesh.isBatchedMesh ? (object as { _colorsTexture?: unknown })._colorsTexture : mesh.instanceColor;
      const kind = `${mesh.isBatchedMesh ? 'batched' : 'instanced'} ${coloured ? 'coloured' : ''}`;
      let material = this.shadowMaterials.get(kind);
      if (!material) this.shadowMaterials.set(kind, (material = new MeshDepthMaterial()));
      mesh.customDepthMaterial = material;
    });
  }

  /** Height of the land, for whatever comes to stand on it later. */
  groundAt(x: number, z: number): number {
    return this.terrain.heightAt(x, z);
  }

  update(dt: number, camera: PerspectiveCamera, player: Focus): void {
    const v = (this.view ??= { camera, playerPosition: player.position, playerS: 0, playerSpeed: 0, time: 0, pixels: 1 });
    v.camera = camera;
    v.playerPosition = player.position;
    v.playerS = player.s;
    v.playerSpeed = player.speed;
    v.time += dt;
    v.pixels = player.pixels;
    this.weather.update(dt, camera, player.position, this.path.lookup(this.path.mist, player.s), player.s);
    v.lamps = this.weather.lampLight;
    v.rain = this.weather.rain;
    v.gale = this.weather.gale;
    for (const system of this.systems) system.update(dt, v);
    this.chunks.update(player.free ? null : player.s);
    this.packed?.update();
  }

  dispose(): void {
    this.chunks.dispose();
    this.packed?.dispose();
    this.packed = null;
    for (const system of this.systems) system.dispose();
    this.systems.length = 0;
    this.weather.dispose();
    for (const m of this.shadowMaterials.values()) m.dispose();
  }
}
