import type { PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import type { AssetManager } from '../core/AssetManager';
import type { TrackWorld } from '../tracks/world';
import type { RoadPath } from './RoadPath';

export interface TerrainMasks {
  /** 0..1 dense tree cover. */
  forest: number;
  /** 0..1 bare rock. */
  rock: number;
  /** 0..1 beach sand. */
  sand: number;
  /** 0..1 water gathers here: ravines, streams, seeps. */
  flow: number;
}

/** Ground lookup for placing things. Heights are world metres; the sea is at y = 0. */
export interface TerrainQuery {
  heightAt(x: number, z: number): number;
  normalAt(x: number, z: number, out: Vector3): Vector3;
  masksAt(x: number, z: number, out: TerrainMasks): TerrainMasks;
  /** 0..1 of a mask that only this place has (`extra_masks` of its bake), 0 for an unknown name. Missing on stand-in land. */
  maskAt?(name: string, x: number, z: number): number;
  /** True where a place has laid ground of its own over the land (`TerrainPlan.overlay`), such as rice terraces. */
  covered?(x: number, z: number): boolean;
  /** Height for long lines of sight: `heightAt`, or a quick lower bound of it. */
  sightAt?(x: number, z: number): number;
}

export interface WorldContext {
  scene: Scene;
  renderer: WebGLRenderer;
  path: RoadPath;
  /** What this place is made of. */
  world: TrackWorld;
  quality: GraphicsPreset;
  assets: AssetManager;
  terrain: TerrainQuery;
  /** Unit vector pointing from the ground TOWARDS the sun. */
  sunDirection: Vector3;
  /** Snow lies here, and what runs or falls has turned to ice. */
  frozen?: boolean;
}

export interface WorldView {
  camera: PerspectiveCamera;
  playerPosition: Vector3;
  playerS: number;
  playerSpeed: number;
  /** Seconds since the world was loaded. */
  time: number;
  /** Height of the picture in pixels, for things that must never be thinner than one. */
  pixels: number;
  /** 0..1 light of street lamps and windows, null or nothing: the hour of the day decides. */
  lamps?: number | null;
  /** 0..1 how hard it rains, and whether the lamps of the place are lit. For whoever stays at home then. */
  rain?: number;
  night?: boolean;
  /** 0..1 how hard a snowstorm blows. */
  gale?: number;
}

/** One part of the environment. `load` must resolve even when its assets are missing. */
export interface WorldSystem {
  load(ctx: WorldContext, onProgress?: (fraction: number) => void): Promise<void>;
  update(dt: number, view: WorldView): void;
  dispose(): void;
}
