export interface LoopCallbacks {
  /** Advance the simulation by exactly `dt` seconds. */
  fixed(dt: number): void;
  /** Draw. `dt` is real frame time, `alpha` how far we are between the last two fixed steps. */
  frame(dt: number, alpha: number): void;
}

/** Fixed simulation step with interpolated rendering. */
export class GameLoop {
  static readonly STEP = 1 / 120;
  /** Slow motion for the finish; 0 freezes the simulation while frames keep coming. */
  timeScale = 1;
  /** Smoothed real frame time in seconds. */
  frameTime = 1 / 60;

  private accumulator = 0;
  private last = 0;
  private handle = 0;
  private running = false;

  constructor(private readonly callbacks: LoopCallbacks) {}

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    this.handle = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.handle);
  }

  private readonly tick = (now: number): void => {
    if (!this.running) return;
    this.handle = requestAnimationFrame(this.tick);
    // A long pause (hidden tab, breakpoint) must not turn into a burst of catching up.
    const dt = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    this.frameTime += (dt - this.frameTime) * 0.08;
    this.advance(dt);
  };

  /** One frame of `dt` seconds. Also called directly by automated tests. */
  advance(dt: number): void {
    this.accumulator += dt * this.timeScale;
    let steps = 0;
    while (this.accumulator >= GameLoop.STEP) {
      this.callbacks.fixed(GameLoop.STEP);
      this.accumulator -= GameLoop.STEP;
      if (++steps >= 16) {
        this.accumulator = 0;
        break;
      }
    }
    this.callbacks.frame(dt, this.accumulator / GameLoop.STEP);
  }
}
