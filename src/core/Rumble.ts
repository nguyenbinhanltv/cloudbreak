import type { Touch } from '../host/Host';

/** A knock in the motors of a gamepad: the heavy one, the light one, and milliseconds. */
const KNOCKS: Record<Touch, readonly [strong: number, weak: number, ms: number]> = {
  light: [0, 0.35, 60], medium: [0.4, 0.4, 130], heavy: [1, 0.7, 260], success: [0.15, 0.6, 320],
};
/** What comes closer is felt from here on, 0..1. */
const FELT = 0.12;
/** Every effect ends by itself soon: a page that is put away cannot leave a gamepad shaking. */
const STEP = 0.09;
const LASTS = 190;

/** Weaker than this is not felt, only heard. */
const LEAST = 0.02;

/** The heavy motor in one grip and the light one in the other, 0..1. */
export interface Shake {
  strong: number;
  weak: number;
}
const STILL: Readonly<Shake> = { strong: 0, weak: 0 };

/** Some gamepads refuse, and a browser may forbid it inside a frame. The race goes on without. */
function quietly(ask: () => Promise<unknown>): void {
  try {
    ask().catch(() => undefined);
  } catch {
    // The same, said at once.
  }
}

/** What the hands feel of the road: the motors of the gamepad that is played on, or else the phone. */
export class Rumble {
  /** Off when the player does not want it. */
  on = true;
  private wait = 0;
  /** Seconds that the last knock still fills the motors, and how hard. */
  private knocked = 0;
  private force = 0;
  private shaking: GamepadHapticActuator | null = null;
  private phoned = false;
  /** Read at once by the browser, so one of it is enough. */
  private readonly effect = { duration: 0, strongMagnitude: 0, weakMagnitude: 0 };
  private readonly send = (): Promise<unknown> => this.shaking!.playEffect('dual-rumble', this.effect);

  constructor(private readonly phone: { buzz(touch: Touch): void; hush(): void }, private readonly pad: () => Gamepad | null) {}

  knock(touch: Touch): void {
    if (!this.on) return;
    const motors = this.motors();
    if (!motors) {
      this.phoned = true;
      this.phone.buzz(touch);
      return;
    }
    const [strong, weak, ms] = KNOCKS[touch];
    this.play(motors, strong, weak, ms);
    this.knocked = ms / 1000;
    this.force = strong;
  }

  /** A blow of a certain strength, for motors only. One that is still going on and harder comes first. */
  strike(strong: number, weak: number, ms: number): void {
    const motors = this.on && (this.knocked <= 0 || strong > this.force) ? this.motors() : null;
    if (!motors) return;
    this.play(motors, strong, weak, ms);
    this.knocked = ms / 1000;
    this.force = strong;
  }

  /** Every frame of a race. `near`: 0..1, how close it is. `road`: what lasts below the wheels, for motors only. */
  update(dt: number, near: number, road: Readonly<Shake> = STILL): void {
    this.wait -= dt;
    this.knocked -= dt;
    const felt = near >= FELT;
    if (!this.on || this.wait > 0 || (!felt && road.strong < LEAST && road.weak < LEAST)) return;
    const motors = this.motors();
    if (motors) {
      this.wait = STEP;
      const strong = Math.max(felt ? 0.7 * near * near : 0, road.strong);
      if (this.knocked <= 0 || strong > this.force) this.play(motors, strong, Math.max(felt ? 0.35 * near : 0, road.weak), LASTS);
    } else if (felt) {
      // A phone can only knock: a heart that beats faster and harder.
      this.wait = 0.95 - 0.6 * near;
      this.phoned = true;
      this.phone.buzz(near > 0.8 ? 'heavy' : near > 0.5 ? 'medium' : 'light');
    }
  }

  /** Silence at once: the game rests, or the race is over. */
  stop(): void {
    this.wait = this.knocked = 0;
    if (this.phoned) this.phone.hush();
    this.phoned = false;
    const { shaking } = this;
    this.shaking = null;
    if (shaking) quietly(() => shaking.reset());
  }

  /** Null when there is no gamepad in the hands, or one that cannot. */
  private motors(): GamepadHapticActuator | null {
    return (this.pad()?.vibrationActuator as GamepadHapticActuator | null | undefined) ?? null;
  }

  private play(motors: GamepadHapticActuator, strong: number, weak: number, ms: number): void {
    const { effect } = this;
    this.shaking = motors;
    effect.strongMagnitude = strong;
    effect.weakMagnitude = weak;
    effect.duration = ms;
    quietly(this.send);
  }
}
