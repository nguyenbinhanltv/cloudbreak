import { Quaternion, Vector3 } from 'three';
import { MARK } from '../features/ghost/pack';
import { readRun, type Doings, type Recording } from '../features/ghost/RunRecorder';

/** Seconds between two stored poses. */
const STEP = 0.1;
/** Three floats for the place and four 16-bit numbers for the attitude. */
const BYTES = 20;
/** Seconds. Of a longer run only this much is kept. */
const LONGEST = 600;

/** Writes down where a car was, ten times a second, small enough for the browser's storage. */
export class GhostRecorder {
  private view = new DataView(new ArrayBuffer(BYTES * 256));
  private count = 0;

  /** Call after every simulation step with the race clock. */
  sample(time: number, position: Vector3, quaternion: Quaternion): void {
    if (time < this.count * STEP - 1e-6 || this.count * STEP > LONGEST) return;
    if ((this.count + 1) * BYTES > this.view.byteLength) {
      const larger = new Uint8Array(this.view.byteLength * 2);
      larger.set(new Uint8Array(this.view.buffer));
      this.view = new DataView(larger.buffer);
    }
    const { view } = this;
    const at = this.count++ * BYTES;
    view.setFloat32(at, position.x);
    view.setFloat32(at + 4, position.y);
    view.setFloat32(at + 8, position.z);
    quaternion.toArray(scratch);
    for (let i = 0; i < 4; i++) view.setInt16(at + 12 + i * 2, Math.round(scratch[i] * 32767));
  }

  encode(): string {
    const bytes = new Uint8Array(this.view.buffer, 0, this.count * BYTES);
    let text = '';
    for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return btoa(text);
  }
}

const scratch = [0, 0, 0, 1];
const a = new Vector3();
const b = new Vector3();
const c = new Vector3();
const d = new Vector3();
const next = new Quaternion();

/** The recordings of GhostRecorder. */
function readPoses(text: string): Recording | null {
  const bytes = Uint8Array.from(atob(text), (ch) => ch.charCodeAt(0));
  const count = Math.floor(bytes.length / BYTES);
  if (count < 4 || bytes.length % BYTES) return null;
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < count; i++) for (let k = 0; k < 12; k += 4) if (!Number.isFinite(view.getFloat32(i * BYTES + k))) return null;
  return {
    count,
    place: (i, out) => out.set(view.getFloat32(i * BYTES), view.getFloat32(i * BYTES + 4), view.getFloat32(i * BYTES + 8)),
    attitude(i, out) {
      const at = i * BYTES + 12;
      return out.set(view.getInt16(at), view.getInt16(at + 2), view.getInt16(at + 4), view.getInt16(at + 6)).normalize();
    },
  };
}

/** Plays a recorded run back at any moment of the race clock. */
export class GhostRun {
  /** Seconds between two poses. */
  readonly step = STEP;

  private constructor(private readonly recording: Recording) {}

  /** Null when there is no recording or it cannot be read. Both kinds are read, whichever is written at present. */
  static decode(text: string | undefined): GhostRun | null {
    if (!text) return null;
    try {
      const recording = text.startsWith(MARK) ? readRun(text) : readPoses(text);
      return recording && new GhostRun(recording);
    } catch {
      return null;
    }
  }

  /** Number of poses. */
  get count(): number {
    return this.recording.count;
  }

  /** Seconds covered. */
  get duration(): number {
    return (this.count - 1) * STEP;
  }

  place(i: number, out: Vector3): Vector3 {
    return this.recording.place(Math.min(this.count - 1, Math.max(0, i)), out);
  }

  /** What the car did at `time` besides driving. False when nobody wrote it down. */
  doings(time: number, out: Doings): boolean {
    if (!this.recording.doings) return false;
    this.recording.doings(Math.min(this.count - 1, Math.max(0, Math.round(time / STEP))), out);
    return true;
  }

  /** The pose at `time`, held before the start and after the end. Returns the speed in m/s. */
  at(time: number, position: Vector3, quaternion: Quaternion): number {
    const u = Math.min(this.count - 1, Math.max(0, time / STEP));
    const i = Math.min(this.count - 2, Math.floor(u));
    const f = u - i;
    this.place(i - 1, a);
    this.place(i, b);
    this.place(i + 1, c);
    this.place(i + 2, d);
    // Catmull-Rom through the four places around the moment: at 270 km/h they are 7.5 m apart.
    const f2 = f * f;
    const f3 = f2 * f;
    position.set(0, 0, 0)
      .addScaledVector(a, -0.5 * f3 + f2 - 0.5 * f)
      .addScaledVector(b, 1.5 * f3 - 2.5 * f2 + 1)
      .addScaledVector(c, -1.5 * f3 + 2 * f2 + 0.5 * f)
      .addScaledVector(d, 0.5 * f3 - 0.5 * f2);
    this.recording.attitude(i, quaternion).slerp(this.recording.attitude(Math.min(this.count - 1, i + 1), next), f);
    return u <= 0 || u >= this.count - 1 ? 0 : b.distanceTo(c) / STEP;
  }
}
