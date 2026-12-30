/** GPU milliseconds per frame that still leave room at 60 Hz. */
const TOO_SLOW = 14.4;
const AIM = 12.2;
const ROOMY = 9.6;
/** Frames that arrive this often have not been missed at 60 Hz. */
const STEADY = 17.4;
/** Milliseconds per frame from which the picture stutters for everybody. */
const STUTTER = 25;
/** The same where the display may be held at 30 Hz to save power: slower than that is never on purpose. */
const BELOW_30_HZ = 35;

/**
 * Chooses the render resolution (device pixel ratio) while the game runs.
 *
 * Where the browser reports GPU time, that decides, so a slow CPU never costs sharpness. Elsewhere frame intervals
 * decide, with a check that lowering the resolution really helped: a display or battery saver capped at 30 Hz would
 * otherwise drag the picture down to the minimum for nothing.
 *
 * Some graphics cards, Apple's among them, work on several frames at once. There the reported time of one frame is
 * longer than the pause between two, which is impossible otherwise, and it is ignored.
 */
export class AdaptiveResolution {
  ratio: number;

  private frame = 16.7;
  private gpu = -1;
  private quiet = 0;
  private ceiling: number;
  /** Where the current series of reductions began. */
  private probe: { ratio: number; frame: number } | null = null;
  private raisedFrom = 0;
  private locked = false;

  constructor(
    private min: number,
    private max: number,
    start = max,
  ) {
    this.ratio = Math.min(max, Math.max(min, start));
    this.ceiling = max;
  }

  setRange(min: number, max: number, start = max): void {
    this.min = min;
    this.max = max;
    this.ceiling = max;
    this.ratio = Math.min(max, Math.max(min, start));
    this.quiet = 0;
    this.locked = false;
    this.probe = null;
    this.raisedFrom = 0;
  }

  /** Frames come too slowly, and there is no resolution left to give for it. */
  get strained(): boolean {
    if (this.frame > BELOW_30_HZ) return true;
    return this.frame > STUTTER && this.ratio <= this.min + 0.01 && !this.locked && (this.honest ? this.gpu > STUTTER * 0.9 : true);
  }

  /** Whether the reported GPU time can be true. */
  private get honest(): boolean {
    return this.gpu >= 0 && this.gpu < this.frame * 1.12;
  }

  /** Feed one frame. Returns true when `ratio` has changed and render targets need to be resized. */
  sample(frameMs: number, gpuMs: number | null): boolean {
    // A hidden tab or a loading hitch says nothing about the steady load.
    if (frameMs > 120) return false;
    this.frame += (frameMs - this.frame) * 0.06;
    if (gpuMs !== null) this.gpu = this.gpu < 0 ? gpuMs : this.gpu + (gpuMs - this.gpu) * 0.1;
    this.quiet += frameMs;
    if (this.quiet < 800 || this.locked) return false;
    return this.honest ? this.byGpuTime() : this.byFrameTime();
  }

  private byGpuTime(): boolean {
    if (this.gpu > TOO_SLOW && this.frame > STEADY) return this.change(this.ratio * Math.max(0.82, Math.sqrt(AIM / this.gpu)));
    if (this.gpu < ROOMY && this.quiet > 3500) return this.change(this.ratio * Math.min(1.12, Math.sqrt(AIM / this.gpu)));
    return false;
  }

  private byFrameTime(): boolean {
    if (this.frame > 18.6) {
      if (this.raisedFrom) {
        // The last step up was one too many.
        this.ceiling = this.raisedFrom;
        this.raisedFrom = 0;
        return this.change(this.ceiling);
      }
      this.probe ??= { ratio: this.ratio, frame: this.frame };
      const { ratio, frame } = this.probe;
      // With vertical sync small savings do not show, so only a large cut in pixels proves anything.
      const deep = this.ratio <= this.min + 0.01 || (this.ratio * this.ratio) / (ratio * ratio) < 0.42;
      if (deep && this.frame > frame * 0.94) {
        // Far fewer pixels and no gain: the limit is elsewhere. Give the sharpness back and leave it alone.
        this.locked = true;
        return this.change(ratio);
      }
      return this.change(this.ratio * 0.86);
    }
    this.raisedFrom = 0;
    if (this.frame < 17.2) {
      if (this.quiet > 1600) this.probe = null;
      if (this.quiet > 6000 && this.ratio < this.ceiling) {
        const from = this.ratio;
        const changed = this.change(Math.min(this.ceiling, this.ratio * 1.08));
        if (changed) this.raisedFrom = from;
        return changed;
      }
    }
    return false;
  }

  private change(wanted: number): boolean {
    const next = Math.round(Math.min(this.max, Math.max(this.min, wanted)) * 40) / 40;
    this.quiet = 0;
    if (Math.abs(next - this.ratio) < 0.024) return false;
    this.ratio = next;
    // The averages belong to the old resolution.
    if (this.gpu >= 0) this.gpu = AIM;
    return true;
  }
}
