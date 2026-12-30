import { Vector3, type PerspectiveCamera } from 'three';
import { gamepads } from '../core/gamepads';
import type { VehicleTelemetry } from '../core/types';
import type { RoadPath } from '../world/RoadPath';
import { extraReach, headingOf } from './ChaseCamera';
import { clamp } from './springs';

/**
 * Free camera of the photo mode, with everything on every device: drag, arrow keys or the left stick turn around the car;
 * wheel, pinch, Z and X or the triggers move closer; two fingers, W A S D or the right stick shift the aim; Q and E or
 * the shoulder buttons change the lens. It stays above the road and between the walls, so it never ends up inside a hill.
 */
export class PhotoCamera {
  private yaw: number;
  private pitch = 0.16;
  private distance: number;
  /** Closest to the middle of the car, metres. */
  private readonly near: number;
  private fov = 42;
  private readonly aim = new Vector3();
  private readonly offset = new Vector3();
  private readonly coord = { s: 0, d: 0 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private readonly keys = new Set<string>();
  /** Distance of two fingers and the point between them, at the last look. */
  private pinch = 0;
  private readonly middle = { x: 0, y: 0 };
  /** The orders of all devices in this frame, each about -1 to 1. */
  private readonly want = { turn: 0, tilt: 0, away: 0, right: 0, up: 0, lens: 0 };

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly path: RoadPath,
    private readonly surface: HTMLElement,
    private readonly car: VehicleTelemetry,
  ) {
    const longer = extraReach(car.spec.dims);
    this.yaw = headingOf(car.quaternion) + 0.7;
    this.distance = 6.4 + longer;
    this.near = 2.6 + longer;
    surface.addEventListener('pointerdown', this.onDown);
    surface.addEventListener('pointermove', this.onMove);
    surface.addEventListener('pointerup', this.onUp);
    surface.addEventListener('pointercancel', this.onUp);
    surface.addEventListener('wheel', this.onWheel, { passive: false });
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.release);
  }

  private readonly onDown = (e: PointerEvent): void => {
    this.surface.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.pinch = 0;
  };

  private readonly onMove = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.pointers.size === 1) {
      this.orbit(-dx * 0.005, dy * 0.004);
      return;
    }
    const [a, b] = [...this.pointers.values()];
    const spread = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
    const { middle } = this;
    const x = (a.x + b.x) / 2;
    const y = (a.y + b.y) / 2;
    if (this.pinch) {
      this.moveTo(this.distance * (this.pinch / spread));
      // The picture follows the fingers.
      this.shift((middle.x - x) * this.distance * 0.0012, (y - middle.y) * this.distance * 0.0012);
    }
    this.pinch = spread;
    middle.x = x;
    middle.y = y;
  };

  private readonly onUp = (e: PointerEvent): void => {
    this.pointers.delete(e.pointerId);
    this.pinch = 0;
  };

  private readonly onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.moveTo(this.distance * Math.exp(clamp(e.deltaY, -120, 120) * 0.0016));
  };

  private readonly onKey = (e: KeyboardEvent): void => {
    if (e.type === 'keydown') this.keys.add(e.code);
    else if (e.key === 'Meta') this.keys.clear();
    else this.keys.delete(e.code);
  };

  /** Nobody tells when a key is let go in another window. */
  private readonly release = (): void => {
    this.keys.clear();
    this.pointers.clear();
    this.pinch = 0;
  };

  private orbit(turn: number, tilt: number): void {
    this.yaw += turn;
    this.pitch = clamp(this.pitch + tilt, -0.12, 1.3);
  }

  private moveTo(distance: number): void {
    this.distance = clamp(distance, this.near, 26);
  }

  private shift(right: number, up: number): void {
    this.offset.x = clamp(this.offset.x + Math.cos(this.yaw) * right, -6, 6);
    this.offset.z = clamp(this.offset.z - Math.sin(this.yaw) * right, -6, 6);
    this.offset.y = clamp(this.offset.y + up, -0.5, 5);
  }

  private axis(plus: string, minus: string): number {
    return (this.keys.has(plus) ? 1 : 0) - (this.keys.has(minus) ? 1 : 0);
  }

  private readDevices(): void {
    const { want } = this;
    want.turn = this.axis('ArrowRight', 'ArrowLeft');
    want.tilt = this.axis('ArrowUp', 'ArrowDown');
    want.away = this.axis('KeyX', 'KeyZ');
    want.right = this.axis('KeyD', 'KeyA');
    want.up = this.axis('KeyW', 'KeyS');
    want.lens = this.axis('KeyE', 'KeyQ');
    for (const pad of gamepads()) {
      if (pad?.mapping !== 'standard') continue;
      // A worn stick never quite rests.
      const stick = (i: number): number => (Math.abs(pad.axes[i] ?? 0) < 0.15 ? 0 : pad.axes[i]);
      const button = (i: number): number => pad.buttons[i]?.value ?? 0;
      want.turn += stick(0);
      want.tilt -= stick(1);
      want.right += stick(2);
      want.up -= stick(3);
      want.away += button(6) - button(7);
      want.lens += button(5) - button(4);
    }
  }

  update(dt: number): void {
    this.readDevices();
    const { want } = this;
    this.orbit(want.turn * dt * 1.6, want.tilt * dt * 0.9);
    if (want.away) this.moveTo(this.distance * Math.exp(want.away * dt * 1.1));
    this.shift(want.right * dt * 2.4, want.up * dt * 2.4);
    this.fov = clamp(this.fov + want.lens * dt * 22, 16, 80);

    this.aim.copy(this.car.position).add(this.offset);
    this.aim.y += 0.55;
    const flat = Math.cos(this.pitch) * this.distance;
    const eye = this.camera.position;
    eye.set(this.aim.x + Math.sin(this.yaw) * flat, this.aim.y + Math.sin(this.pitch) * this.distance, this.aim.z + Math.cos(this.yaw) * flat);

    const { path } = this;
    path.project(eye.x, eye.z, this.car.s, this.coord);
    const { s } = this.coord;
    const d = clamp(this.coord.d, -(path.lookup(path.halfLeft, s) + 0.7), path.lookup(path.halfRight, s) + 0.7);
    if (d !== this.coord.d) {
      const h = path.lookup(path.heading, s);
      eye.x += Math.cos(h) * (d - this.coord.d);
      eye.z -= Math.sin(h) * (d - this.coord.d);
    }
    eye.y = Math.max(eye.y, path.surfaceY(s, d) + 0.22);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.aim);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  dispose(): void {
    const { surface } = this;
    surface.removeEventListener('pointerdown', this.onDown);
    surface.removeEventListener('pointermove', this.onMove);
    surface.removeEventListener('pointerup', this.onUp);
    surface.removeEventListener('pointercancel', this.onUp);
    surface.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.release);
  }
}
