import { Vector3, type PerspectiveCamera } from 'three';
import type { ChaseCamera } from '../../camera/ChaseCamera';
import type { VehicleTelemetry } from '../../core/types';
import type { RoadPath } from '../../world/RoadPath';
import { findPost, type Post } from './posts';
import type { ReplayView } from './views';

type Shot = Exclude<ReplayView, 'auto'>;

/** What the direction shows by itself, one after the other. */
const PLAN: readonly Shot[] = ['road', 'road', 'chase', 'road', 'nose', 'road', 'road', 'chase'];
/** Seconds that a camera on the car stays on, and one that only fills in where nobody can stand beside the road. */
const STAY = 5;
const FILL = 2.6;
/** Seconds that a post must at least have the car in sight. */
const WORTH = 1.7;
/** Vertical metres that the lens of a post shows around the car, and between which angles it can do so. */
const FRAME = 4.4;
const LENS = [13, 58] as const;
const NOSE_FOV = 68;
const DEG = 180 / Math.PI;

/** Chooses where the race is seen from: posts beside the road, the camera of the race, or the bumper. */
export class ReplayDirector {
  /** Station whose surroundings are in the picture. */
  s = 0;
  /** What is on now. */
  shot: Shot = 'chase';
  private wanted: ReplayView = 'auto';
  private readonly post: Post = { s: 0, d: 0, up: 0, until: 0 };
  private readonly eye = new Vector3();
  private readonly target = new Vector3();
  private step = -1;
  private posts = 0;
  private left = 0;
  private fresh = true;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly path: RoadPath,
    private readonly chase: ChaseCamera,
  ) {}

  get view(): ReplayView {
    return this.wanted;
  }

  set view(view: ReplayView) {
    this.wanted = view;
    this.cut();
  }

  /** The race has leapt, or another view was asked for: a new shot with the next picture. */
  cut(): void {
    this.fresh = true;
  }

  /** From the beginning, with the same shots as the last time. */
  restart(): void {
    this.step = -1;
    this.posts = 0;
    this.cut();
  }

  update(dt: number, car: VehicleTelemetry): void {
    this.left -= dt;
    if (this.fresh || this.over(car)) this.next(car);
    if (this.shot === 'chase') {
      this.s = car.s;
      this.chase.update(dt, car);
      return;
    }
    const { camera, eye, target } = this;
    let fov = NOSE_FOV;
    if (this.shot === 'nose') {
      this.s = car.s;
      eye.set(0, 0.46 + car.bodyHeave, -(car.spec.dims.length / 2 + 0.02)).applyQuaternion(car.quaternion).add(car.position);
      camera.position.copy(eye);
      camera.quaternion.copy(car.quaternion);
    } else {
      this.s = this.post.s;
      // Whoever turns the camera looks a little ahead of the car.
      target.copy(car.position).addScaledVector(car.velocity, 0.035);
      target.y += 0.55;
      camera.position.copy(eye);
      camera.up.set(0, 1, 0);
      camera.lookAt(target);
      fov = Math.min(LENS[1], Math.max(LENS[0], 2 * Math.atan(FRAME / 2 / Math.max(1, eye.distanceTo(car.position))) * DEG));
      if (!this.fresh) fov = camera.fov + (fov - camera.fov) * (1 - Math.exp(-dt * 5));
    }
    this.fresh = false;
    if (Math.abs(camera.fov - fov) > 0.005) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }

  private over(car: VehicleTelemetry): boolean {
    if (this.shot === 'road') return car.s > this.post.until || car.s < this.post.until - 400;
    return (this.wanted === 'auto' || this.wanted === 'road') && this.left <= 0;
  }

  private next(car: VehicleTelemetry): void {
    let shot: Shot;
    if (this.wanted === 'auto') shot = PLAN[(this.step = (this.step + 1) % PLAN.length)];
    else shot = this.wanted;
    this.left = STAY;
    if (shot === 'road') {
      if (findPost(this.path, car.s, this.posts, Math.max(30, car.speed * WORTH), this.post)) {
        this.posts++;
        this.path.toWorld(this.post.s, this.post.d, this.eye);
        this.eye.y += this.post.up;
      } else {
        shot = 'chase';
        this.left = FILL;
      }
    }
    // From the race camera to itself nothing has to be cut.
    if (shot === 'chase' && (this.shot !== 'chase' || this.fresh)) this.chase.snap();
    this.shot = shot;
    this.fresh = shot !== 'chase';
  }
}
