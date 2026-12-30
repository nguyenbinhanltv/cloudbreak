/** Critically damped spring: reaches its target quickly and never overshoots. Frame-rate independent. */
export class Spring {
  velocity = 0;

  constructor(
    public value = 0,
    /** Natural frequency, rad/s. Higher is stiffer. */
    public stiffness = 8,
  ) {}

  update(target: number, dt: number, stiffness = this.stiffness): number {
    const x = this.value - target;
    const e = Math.exp(-stiffness * dt);
    const t = (this.velocity + stiffness * x) * dt;
    this.velocity = (this.velocity - stiffness * t) * e;
    this.value = target + (x + t) * e;
    return this.value;
  }

  snap(value: number): void {
    this.value = value;
    this.velocity = 0;
  }
}

/** The same spring for angles: always takes the short way round. */
export class AngleSpring extends Spring {
  override update(target: number, dt: number, stiffness = this.stiffness): number {
    return super.update(this.value + wrapAngle(target - this.value), dt, stiffness);
  }
}

export function wrapAngle(a: number): number {
  return a - Math.PI * 2 * Math.round(a / (Math.PI * 2));
}

export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Smooth pseudo-random signal in -1..1, for camera shake. */
export function wander(t: number, seed: number): number {
  return (
    Math.sin(t * 1.0 + seed * 12.9) * 0.5 + Math.sin(t * 2.31 + seed * 78.2) * 0.3 + Math.sin(t * 4.73 + seed * 37.7) * 0.2
  );
}
