import type { VehicleTelemetry } from '../core/types';
import { FADE } from './EngineAudio';
import { gainNode, type Listener, Smooth, SynthNode } from './nodes';

/** Tyres, spray, squeal, scraping, wind and the burner of the player's car. */
export class RoadAudio {
  private readonly synth: SynthNode<'vn-road'>;
  private readonly road: GainNode;
  private readonly burner: GainNode;
  private readonly nearness: Smooth;
  private readonly nearnessBurner: Smooth;

  /** The burner goes to its own bus: it ducks the rest of the road noise. */
  constructor(ctx: BaseAudioContext, target: AudioNode, burnerTarget: AudioNode) {
    this.road = gainNode(ctx, 0, target);
    this.burner = gainNode(ctx, 0, burnerTarget);
    this.nearness = new Smooth(ctx, this.road.gain);
    this.nearnessBurner = new Smooth(ctx, this.burner.gain);
    this.synth = new SynthNode(ctx, 'vn-road', [2, 2]);
    this.synth.connect(this.road, 0);
    this.synth.connect(this.burner, 1);
  }

  update(car: VehicleTelemetry, listener: Listener): void {
    const { p } = this.synth;
    const [fl, fr, rl, rr] = car.wheels;
    p.speed.to(car.speed, 0.04);
    p.wet.to(car.wetness, 0.1);
    p.rough.to(car.surface === 'shoulder' ? 1 : car.surface === 'ramp' ? 0.5 : 0, 0.03);
    p.contact.to(car.grounded ? ((fl.contact ? 1 : 0) + (fr.contact ? 1 : 0) + (rl.contact ? 1 : 0) + (rr.contact ? 1 : 0)) / 4 : 0, 0.015);
    p.slip0.to(fl.contact ? fl.slip : 0, 0.02);
    p.slip1.to(fr.contact ? fr.slip : 0, 0.02);
    p.slip2.to(rl.contact ? rl.slip : 0, 0.02);
    p.slip3.to(rr.contact ? rr.slip : 0, 0.02);
    p.scrape.to(car.scraping, 0.015);
    p.side.to(car.d >= 0 ? 0.8 : -0.8, 0.05);
    p.boost.to(car.boostLevel, 0.02);
    const near = Math.min(1, 8.5 / Math.max(1, listener.distanceTo(car.position)));
    this.nearness.to(near * near, 0.1);
    this.nearnessBurner.to(near, 0.1);
  }

  rest(resting: boolean): void {
    this.synth.rest(resting, resting ? FADE : 0);
  }

  end(): void {
    this.nearness.to(0, 0.04);
    this.nearnessBurner.to(0, 0.04);
    this.synth.end(FADE);
  }
}
