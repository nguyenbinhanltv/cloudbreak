import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Batch } from '../../world/landmarks/batch';
import type { Kit, Mover } from '../../world/landmarks/kit';
import type { RiverBoat } from '../../world/plans/water';
import { riverBoat, RiverCourse, type CoursePoint } from '../../world/shaders/waterCourse';
import type { WorldView } from '../../world/types';
import { water } from './water';

const UP = new Vector3(0, 1, 0);
const ONE = new Vector3(1, 1, 1);

/** The river as a line; the water is drawn from the same plan. */
export const river = water.kind === 'river' ? new RiverCourse(water.course) : null;

/** Tour boats on the Nho Quế. The water plan has the list and draws their wakes; this puts the hulls into them. */
export class TourBoats implements Mover {
  private readonly batch: Batch;
  private readonly boats: readonly RiverBoat[];
  private readonly handles: number[];
  private readonly at: CoursePoint = { x: 0, z: 0, dx: 1, dz: 0 };
  private readonly matrix = new Matrix4();
  private readonly turn = new Quaternion();
  private readonly tilt = new Quaternion();
  private readonly place = new Vector3();
  private readonly along = new Vector3(0, 0, 1);

  constructor(kit: Kit) {
    this.boats = (water.kind === 'river' && water.boats) || [];
    this.batch = kit.moving('mapileng-boats', { shadows: false });
    // Two to eight pixels long from the road: they may not vanish.
    this.handles = this.boats.map(() => this.batch.place('tour_boat', new Matrix4(), { area: kit.open, detail: 1.6, fade: 0.8 }));
    this.put(0);
    kit.animate(this);
  }

  update(_dt: number, { time }: WorldView): void {
    this.put(time);
  }

  private put(time: number): void {
    if (!river) return;
    this.boats.forEach((boat, i) => {
      if (this.handles[i] < 0) return;
      const { x, z, dx, dz } = riverBoat(river, boat, time, this.at);
      // The bow lies on -Z. Fourteen people never sit still.
      this.turn.setFromAxisAngle(UP, Math.atan2(-dx, -dz));
      this.tilt.setFromAxisAngle(this.along, 0.012 * Math.sin(time * 1.1 + i * 2.4));
      this.matrix.compose(this.place.set(x, 0.02 * Math.sin(time * 0.8 + i), z), this.turn.multiply(this.tilt), ONE);
      this.batch.move(this.handles[i], this.matrix);
    });
  }
}
