import type { Vector3 } from 'three';
import type { GraphicsPreset } from '../../config/GraphicsConfig';
import type { AssetManager } from '../../core/AssetManager';
import type { LandOverlay } from '../../world/plans/terrain';
import type { RoadPath } from '../../world/RoadPath';
import { TerraceMap } from './terraceData';
import { releaseMaps, shareMaps } from './terraceShader';

/** What `terrain.ts` hands to the engine: the steps count as ground for everything that stands on them. */
class TerraceGround implements LandOverlay {
  map: TerraceMap | null = null;
  path!: RoadPath;
  quality!: GraphicsPreset;
  /** Height of the bare land. */
  land: (x: number, z: number) => number = () => 0;

  async load(o: { assets: AssetManager; path: RoadPath; quality: GraphicsPreset; land(x: number, z: number): number }): Promise<void> {
    this.path = o.path;
    this.quality = o.quality;
    this.land = o.land;
    this.map = await TerraceMap.read(o.assets, 'environments/khaupha/');
    const thin = { low: 0.35, medium: 0.16, high: 0.1, ultra: 0 }[o.quality.level];
    // Nobody comes nearer to a far field than its distance to the road.
    if (thin) this.map?.thin((off) => (off < 25 ? thin * 0.5 : off < 90 ? thin : Math.max(thin * 1.6, Math.min(0.36, thin * (off < 150 ? 2.4 : 3.4)))));
    if (this.map) shareMaps(this.map, (f) => this.isModelled(f));
  }

  /** Fields closer than this to the road are modelled, the others drawn on the land. */
  get reach(): number {
    return { low: 80, medium: 190, high: 260, ultra: 330 }[this.quality.level];
  }

  isModelled(field: number): boolean {
    const m = this.map!;
    // The bowl and the knoll are seen from above by the intro camera.
    return field > 0 && (m.off[field] <= this.reach || (this.quality.level !== 'low' && (m.area[field] === 7 || m.area[field] === 8)));
  }

  readonly below = 0.6;

  heightAt(x: number, z: number, land: number): number {
    return this.map ? this.map.heightAt(x, z, land) : land;
  }

  normalAt(x: number, z: number, out: Vector3): boolean {
    if (!this.map?.at(x, z)) return false;
    out.set(0, 1, 0);
    return true;
  }

  hides(x: number, z: number, margin: number): boolean {
    const m = this.map;
    if (!m) return false;
    const s = m.at(x, z);
    if (!s) return false;
    if (margin === 0) return true;
    if (s.room < Math.min(7.5, margin + 0.5) || margin > 7) return false;
    if (!this.isModelled(s.field)) return false;
    for (let a = 0; a < 6; a++) {
      const t = m.at(x + Math.cos(a * 1.047) * margin, z + Math.sin(a * 1.047) * margin);
      if (!t || !this.isModelled(t.field)) return false;
    }
    return true;
  }

  /** This object lives as long as the page: whatever it still holds would stay in memory on every other road. */
  dispose(): void {
    this.map = null;
    this.land = () => 0;
    releaseMaps();
  }
}

export const terraceGround = new TerraceGround();
