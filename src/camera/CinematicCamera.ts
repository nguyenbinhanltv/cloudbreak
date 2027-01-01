import { CatmullRomCurve3, Vector3, type PerspectiveCamera } from 'three';
import type { VehicleTelemetry } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import { extraReach, headingOf } from './ChaseCamera';
import { clamp } from './springs';

interface Shot {
  duration: number;
  fov: readonly [from: number, to: number];
  pose(u: number, car: VehicleTelemetry, eye: Vector3, target: Vector3): void;
}

const ease = (u: number): number => u * u * (3 - 2 * u);

/** Short scripted sequences before the start and after the finish. */
export class CinematicCamera {
  private shots: Shot[] = [];
  private index = 0;
  private elapsed = 0;
  private hint = 0;
  private readonly eye = new Vector3();
  private readonly target = new Vector3();
  private readonly coord = { s: 0, d: 0 };

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly path: RoadPath,
  ) {}

  get playing(): boolean {
    return this.index < this.shots.length;
  }

  /** Which shot of the current sequence is on screen, counted from 0. */
  get shot(): number {
    return this.index;
  }

  /** Point the current shot looks at. */
  get subject(): Vector3 {
    return this.target;
  }

  skip(): void {
    this.index = this.shots.length;
  }

  /**
   * The track's aerial shots, then the car: low past the nose, then round the rear wheel. `sight`: metres after which this
   * weather shows nothing but white. A shot that looks further is left out. `brief`: only the last look at the car.
   */
  playIntro(sight = Infinity, brief = false): void {
    const seen = brief ? [] : this.path.def.intro.filter(({ eye: [from], target: [to] }) => Math.hypot(from[0] - to[0], from[1] - to[1], from[2] - to[2]) < sight);
    const aerial = seen.map((shot): Shot => {
      const curve = (points: readonly (readonly [number, number, number])[]): ((u: number, out: Vector3) => void) => {
        const list = points.map((p) => new Vector3(...p));
        if (list.length === 2) return (u, out) => out.lerpVectors(list[0], list[1], u);
        const c = new CatmullRomCurve3(list, false, 'centripetal');
        return (u, out) => c.getPoint(u, out);
      };
      const eye = curve(shot.eye);
      const target = curve(shot.target);
      return {
        duration: shot.duration,
        fov: [shot.fov, shot.fov - 3],
        pose: (u, _car, e, t) => {
          eye(ease(u), e);
          target(ease(u), t);
        },
      };
    });
    this.start([
      ...aerial,
      ...(brief ? [] : [{ duration: 2.3, fov: [34, 30], pose: (u, car, e, t) => this.around(car, e, t, -2.5 + u * 0.75, 6.4 - u * 0.6, 0.62 + u * 0.16, 0.55) } satisfies Shot]),
      { duration: 1.9, fov: [40, 46], pose: (u, car, e, t) => this.around(car, e, t, 0.95 - ease(u) * 0.72, 4.1 + ease(u) * 1.2, 0.55 + ease(u) * 1.1, 0.62) },
    ]);
  }

  /**
   * A low trackside camera looks back at the finish gantry while the car storms past, then a slow orbit.
   * `pace` is the slow-motion factor during the first shot, so that the car passes the camera in the middle of it.
   */
  playFinish(car: VehicleTelemetry, pace: number): void {
    const spot = new Vector3();
    const duration = 2;
    const s = car.s + Math.max(9, car.speed * pace * duration * 0.58);
    const side = car.d > 0 ? -1 : 1;
    this.path.toWorld(s, side * (this.path.lookup(side > 0 ? this.path.halfRight : this.path.halfLeft, s) - 0.9), spot);
    spot.y += 0.7;
    this.start([
      {
        duration,
        fov: [30, 44],
        pose: (_u, c, e, t) => {
          e.copy(spot);
          t.copy(c.position);
          t.y += 0.6;
        },
      },
      this.orbit(),
    ]);
  }

  /** Slowly round the car, as behind the results. */
  playOrbit(): void {
    this.start([this.orbit()]);
  }

  private orbit(): Shot {
    return { duration: 90, fov: [40, 40], pose: (u, c, e, t) => this.around(c, e, t, 2.65 + u * 16, 6.4, 1.35, 0.55) };
  }

  private start(shots: Shot[]): void {
    this.shots = shots;
    this.index = 0;
    this.elapsed = 0;
  }

  /** Eye on a circle round the car. Angle 0 is straight behind, positive goes round its right side. */
  private around(car: VehicleTelemetry, eye: Vector3, target: Vector3, angle: number, radius: number, height: number, aim: number): void {
    const a = headingOf(car.quaternion) + angle;
    radius += extraReach(car.spec.dims);
    eye.set(car.position.x + Math.sin(a) * radius, car.position.y + height, car.position.z + Math.cos(a) * radius);
    target.copy(car.position);
    target.y += aim;
    // Stay between the walls.
    this.path.project(eye.x, eye.z, car.s, this.coord);
    this.hint = this.coord.s;
    const limitL = -(this.path.lookup(this.path.halfLeft, this.hint) + 0.6);
    const limitR = this.path.lookup(this.path.halfRight, this.hint) + 0.6;
    const d = clamp(this.coord.d, limitL, limitR);
    if (d !== this.coord.d) {
      const h = this.path.lookup(this.path.heading, this.hint);
      eye.x += Math.cos(h) * (d - this.coord.d);
      eye.z -= Math.sin(h) * (d - this.coord.d);
    }
    eye.y = Math.max(eye.y, this.path.surfaceY(this.hint, d) + 0.4);
  }

  /** Returns true while a shot is on screen. */
  update(dt: number, car: VehicleTelemetry): boolean {
    if (!this.playing) return false;
    this.elapsed += dt;
    let shot = this.shots[this.index];
    if (this.elapsed >= shot.duration) {
      this.elapsed -= shot.duration;
      this.index++;
      if (!this.playing) return false;
      shot = this.shots[this.index];
    }
    const u = clamp(this.elapsed / shot.duration, 0, 1);
    shot.pose(u, car, this.eye, this.target);
    this.camera.position.copy(this.eye);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.target);
    this.camera.fov = shot.fov[0] + (shot.fov[1] - shot.fov[0]) * ease(u);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    return true;
  }
}
