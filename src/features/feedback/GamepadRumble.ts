import type { GameEventMap, GameEventName, VehicleId, VehicleTelemetry } from '../../core/types';

/** Milliseconds that one message shakes the pad, and seconds between two of them: they overlap, so nothing stutters. */
const LASTS = 120;
const APART = 0.06;
/** Weaker than this is not felt, only heard. */
const LEAST = 0.02;

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);

/** The heavy motor in one grip and the light one in the other, 0..1. */
export interface Shake {
  strong: number;
  weak: number;
}

/** What the road and the tyres do to the hands, as long as it lasts. */
export function shakeOf(car: VehicleTelemetry, out: Shake): Shake {
  const pace = clamp01(car.speed / 45);
  const { wheels } = car;
  let slip = 0;
  for (let i = 0; i < 4; i++) if (wheels[i].contact) slip = Math.max(slip, wheels[i].slip);
  const verge = car.surface === 'shoulder' ? pace : 0;
  const rub = car.scraping * (0.4 + 0.6 * pace);
  out.strong = Math.max(0.1 * verge, 0.3 * rub);
  out.weak = Math.max(0.25 * verge, 0.4 * rub, 0.35 * clamp01((slip - 0.3) / 0.7) * clamp01(car.speed / 12), car.boostLevel > 0 ? 0.05 + 0.03 * car.boostLevel : 0);
  return out;
}

/**
 * Lets the gamepad in the player's hands feel the car. `pad` gives the one that was used last, or null after a key. Browsers
 * that cannot do it, and pads without motors, are left alone.
 */
export class GamepadRumble {
  on = true;
  private readonly now: Shake = { strong: 0, weak: 0 };
  /** One short blow on top of what lasts. */
  private readonly blow: Shake = { strong: 0, weak: 0 };
  private blowLeft = 0;
  private wait = 0;
  private shaking = false;
  private readonly message = { startDelay: 0, duration: LASTS, strongMagnitude: 0, weakMagnitude: 0 };

  constructor(private readonly pad: () => Gamepad | null) {}

  onEvent<K extends GameEventName>(name: K, payload: GameEventMap[K], me: VehicleId | undefined): void {
    if (name.startsWith('snow:')) return this.snow(name, payload);
    if (!('vehicle' in payload) || payload.vehicle !== me) return;
    if (name === 'collision') {
      const hard = clamp01((payload as GameEventMap['collision']).impact / 12);
      this.strike(hard, 0.6 * hard, 0.09 + 0.21 * hard);
    } else if (name === 'land') {
      const hard = clamp01((payload as GameEventMap['land']).impact / 8);
      this.strike(hard, 0.4 * hard, 0.12);
    } else if (name === 'gear' && (payload as GameEventMap['gear']).up) this.strike(0, 0.2, 0.04);
    else if (name === 'boost:start' || name === 'boost:level') this.strike(0.25, 0.4, 0.14);
  }

  /** Every frame. `car` is null while nobody drives: before and after the race, and while it is paused. */
  update(dt: number, car: VehicleTelemetry | null): void {
    if (!car || !this.on) {
      // What struck before a pause is over after it.
      this.blowLeft = -APART;
      if (this.shaking) this.stop();
      return;
    }
    this.wait -= dt;
    this.blowLeft -= dt;
    if (this.wait > 0) return;
    this.wait = APART;
    const { now, blow, message } = this;
    shakeOf(car, now);
    if (this.blowLeft + APART > 0) {
      now.strong = Math.max(now.strong, blow.strong);
      now.weak = Math.max(now.weak, blow.weak);
    }
    if (now.strong < LEAST && now.weak < LEAST) {
      if (this.shaking) this.stop();
      return;
    }
    message.strongMagnitude = now.strong;
    message.weakMagnitude = now.weak;
    this.shaking = true;
    try {
      this.pad()?.vibrationActuator?.playEffect?.('dual-rumble', message).catch(ignore);
    } catch {
      // A pad that promised more than it can do.
    }
  }

  stop(): void {
    this.shaking = false;
    this.wait = 0;
    try {
      this.pad()?.vibrationActuator?.reset?.().catch(ignore);
    } catch {
      // It ends by itself in a moment.
    }
  }

  /** The snow run: what a phone buzzes for, with two motors. */
  private snow(name: GameEventName, payload: GameEventMap[GameEventName]): void {
    if (name === 'snow:pile') {
      if ((payload as GameEventMap['snow:pile']).kind === 'rock') this.strike(1, 0.6, 0.25);
      else this.strike(0.15, 0.35, 0.09);
    } else if (name === 'snow:avalanche') {
      const { phase } = payload as GameEventMap['snow:avalanche'];
      if (phase !== 'close') this.strike(phase === 'escaped' ? 0.5 : 1, 0.6, 0.35);
    } else if (name === 'snow:man' && (payload as GameEventMap['snow:man']).phase === 'hit') this.strike(0.5, 0.5, 0.15);
    else if (name === 'snow:omen' && (payload as GameEventMap['snow:omen']).phase === 'crack') this.strike(0.6, 0.3, 0.3);
    else if (name === 'snow:dig') this.strike(0.3, 0.4, 0.1);
  }

  /** The harder of two blows counts. */
  private strike(strong: number, weak: number, seconds: number): void {
    const { blow } = this;
    if (this.blowLeft > 0 && blow.strong + blow.weak > strong + weak) return;
    blow.strong = strong;
    blow.weak = weak;
    this.blowLeft = seconds;
    this.wait = 0;
  }
}

const ignore = (): void => undefined;
