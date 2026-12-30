import { Matrix4, Vector4, type BatchedMesh } from 'three';

/** Seconds that a rock takes to change its shape. */
const TIME = 0.45;

interface Change {
  id: number;
  /** Carries the old shape meanwhile; -1 where there was none. */
  spare: number;
  /** The rock is on its way out. */
  leaves: boolean;
  /** 0..1 */
  done: number;
}

const value = new Vector4();
const matrix = new Matrix4();

/**
 * Rocks of one batch on their way to another level of detail. For a moment both shapes are drawn, each in the gaps of a
 * screen door that the other leaves. How far a rock is stands in the colour of its instance: up to t the new shape fills
 * the grain, as -t the old one what lies above it; 1 is the whole rock (see `material.ts`).
 */
export class Crossfade {
  private readonly free: number[] = [];
  private readonly running: Change[] = [];

  /** Call it once all rocks are in the batch, which needs room for `spares` more. */
  constructor(private readonly batch: BatchedMesh, spares: number, geometry: number) {
    for (let i = 0; i < spares; i++) {
      const id = batch.addInstance(geometry);
      batch.setVisibleAt(id, false);
      // From the start, or the first change would ask for another shader in the middle of the race.
      this.show(id, 1);
      this.free.push(id);
    }
  }

  /**
   * From the shape a rock has now, or from nothing, to `geometry`, or with null to nothing. False while the rock is still
   * changing: ask again in a later frame. With all spares busy it changes at once; waiting, it would come close in its
   * coarse shape.
   */
  change(id: number, geometry: number | null, appears: boolean): boolean {
    const { batch } = this;
    if (this.running.some((c) => c.id === id)) return false;
    let spare = -1;
    if (geometry !== null && !appears) {
      if (!this.free.length) {
        batch.setGeometryIdAt(id, geometry);
        return true;
      }
      spare = this.free.pop()!;
      batch.setGeometryIdAt(spare, batch.getGeometryIdAt(id));
      batch.setMatrixAt(spare, batch.getMatrixAt(id, matrix));
      batch.setVisibleAt(spare, true);
    }
    if (geometry !== null) batch.setGeometryIdAt(id, geometry);
    if (appears) batch.setVisibleAt(id, true);
    const change = { id, spare, leaves: geometry === null, done: 0 };
    this.running.push(change);
    this.draw(change);
    return true;
  }

  /** `dt` 0 is a picture that stands still, with a camera that may move: nothing is left half way then. */
  update(dt: number): void {
    const { running, batch } = this;
    for (let i = running.length - 1; i >= 0; i--) {
      const c = running[i];
      c.done = dt > 0 ? c.done + dt / TIME : 1;
      if (c.done < 1) {
        this.draw(c);
        continue;
      }
      if (c.leaves) batch.setVisibleAt(c.id, false);
      if (c.spare >= 0) {
        batch.setVisibleAt(c.spare, false);
        this.free.push(c.spare);
      }
      this.show(c.id, 1);
      running.splice(i, 1);
    }
  }

  private draw(c: Change): void {
    const t = Math.max(0.01, c.done);
    this.show(c.id, c.leaves ? -t : t);
    if (c.spare >= 0) this.show(c.spare, -t);
  }

  private show(id: number, share: number): void {
    this.batch.setColorAt(id, value.setScalar(share));
  }
}
