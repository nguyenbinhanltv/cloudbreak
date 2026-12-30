import type { FxUniforms } from '../fx-common';
import type { GlintSystem } from '../fx-glints';
import type { ParticleSystem } from '../ParticleSystem';

/** What the snow mode borrows from the effects of the race. */
export interface SnowStage {
  puffs: ParticleSystem;
  glints: GlintSystem;
  uniforms: FxUniforms;
  /** 0..1 how many particles this device can take. */
  amount: number;
}
