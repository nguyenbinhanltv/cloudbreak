import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PhotoCamera } from '../../src/camera/PhotoCamera';

type Listener = (event: object) => void;

/** Takes listeners like a window or a canvas, and hands them events. */
class Target {
  private readonly all = new Map<string, Listener>();
  addEventListener(type: string, listener: Listener): void {
    this.all.set(type, listener);
  }
  removeEventListener(type: string): void {
    this.all.delete(type);
  }
  setPointerCapture(): void {}
  fire(type: string, event: object = {}): void {
    this.all.get(type)?.({ type, preventDefault() {}, ...event });
  }
}

let page: Target;
let canvas: Target;
let pad: { mapping: string; axes: number[]; buttons: { value: number }[] } | null;
let camera: PerspectiveCamera;
let photo: PhotoCamera;
/** Around the car in radians, up and away in metres, and where the middle of the picture lies. */
const look = () => {
  const { x, y, z } = camera.position;
  const ahead = camera.getWorldDirection(new Vector3());
  return { turn: Math.atan2(x, z), height: y, away: Math.hypot(x, y - 0.55, z), fov: camera.fov, side: x + ahead.x * (-z / ahead.z) };
};
const run = (seconds = 0.5): ReturnType<typeof look> => {
  for (let i = 0; i < seconds * 60; i++) photo.update(1 / 60);
  return look();
};

beforeEach(() => {
  page = new Target();
  canvas = new Target();
  pad = null;
  vi.stubGlobal('window', page);
  vi.stubGlobal('navigator', { getGamepads: () => [pad] });
  camera = new PerspectiveCamera();
  // A wide, flat road.
  const path = { project: (x: number, _z: number, _s: number, out: { s: number; d: number }) => Object.assign(out, { s: 0, d: x }), lookup: () => 100, surfaceY: () => -50 };
  const car = { quaternion: new Quaternion(), position: new Vector3(), s: 0, spec: { dims: { length: 4.5, height: 1.2 } } };
  photo = new PhotoCamera(camera, path as never, canvas as never, car as never);
});
afterEach(() => {
  photo.dispose();
  vi.unstubAllGlobals();
});

describe('the photo camera', () => {
  const key = (code: string): void => page.fire('keydown', { code });

  it('does everything with the keyboard', () => {
    const start = run();
    key('ArrowRight');
    expect(run().turn).toBeGreaterThan(start.turn + 0.3);
    page.fire('keyup', { code: 'ArrowRight' });
    const turned = run();
    key('ArrowUp');
    expect(run().height).toBeGreaterThan(turned.height + 0.5);
    page.fire('blur');
    const raised = run();
    key('KeyZ');
    expect(run().away).toBeLessThan(raised.away - 0.5);
    page.fire('blur');
    key('KeyQ');
    expect(run().fov).toBeLessThan(start.fov - 5);
  });

  it('does everything with a gamepad, and a worn stick moves nothing', () => {
    const idle = () => ({ mapping: 'standard', axes: [0.08, -0.1, 0.05, 0], buttons: Array.from({ length: 17 }, () => ({ value: 0 })) });
    const start = run();
    pad = idle();
    expect(run()).toEqual(start);
    pad.axes[0] = 1;
    expect(run().turn).toBeGreaterThan(start.turn + 0.3);
    pad = idle();
    const before = run();
    pad.buttons[7].value = 1;
    expect(run().away).toBeLessThan(before.away - 0.5);
    pad = idle();
    pad.buttons[5].value = 1;
    expect(run().fov).toBeGreaterThan(before.fov + 5);
    pad = idle();
    const still = run();
    pad.axes[2] = 1;
    expect(run().side).not.toBeCloseTo(still.side, 1);
  });

  it('follows two fingers: apart to come closer, together to shift', () => {
    const start = run();
    const finger = (type: string, pointerId: number, clientX: number, clientY = 300): void => canvas.fire(type, { pointerId, clientX, clientY });
    finger('pointerdown', 1, 300);
    finger('pointerdown', 2, 400);
    finger('pointermove', 2, 410);
    finger('pointermove', 2, 500);
    const closer = run();
    expect(closer.away).toBeLessThan(start.away * 0.7);
    expect(closer.turn).not.toBeNaN();
    for (let i = 1; i <= 10; i++) {
      finger('pointermove', 1, 300 + i * 10);
      finger('pointermove', 2, 500 + i * 10);
    }
    expect(Math.abs(run().side - closer.side)).toBeGreaterThan(0.3);
    finger('pointerup', 1, 400);
    finger('pointerup', 2, 600);
  });
});
