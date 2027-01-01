import type { GraphicsPreset } from '../../config/GraphicsConfig';
import type { MistBank } from '../../world/plans/weather';
import { FEATURE_FLAGS } from '../flags';

/**
 * Clouds that lie across a road, one or two on each. They stand where the road is straight for a hundred metres after them
 * and lands no jump, so that nobody has to brake or turn in what he cannot see; `Air.sight` keeps the near road in view.
 */
const gate = (s: number, turn = 0, density = 0.085): MistBank => ({ s, d: 0, length: 32, width: 54, height: 13, density, turn, billows: true });

const GATES: Readonly<Record<string, readonly MistBank[]>> = {
  haivan: [gate(1740, 12), gate(2990, -10)],
  khaupha: [gate(2270, 10), gate(3530, -12)],
  mapileng: [gate(1540, -10), gate(2650, 12)],
  ngoanmuc: [gate(1370, 12), gate(2630, -10)],
  oquyho: [gate(2170, -12), gate(3930, 10)],
  vinhhy: [gate(1130, 10, 0.07), gate(2950, -12, 0.07)],
};

/** None where pictures have to be cheap. */
export function cloudGates(trackId: string, { level }: Pick<GraphicsPreset, 'level'>): readonly MistBank[] {
  return (FEATURE_FLAGS.F13_TEAR_CLOUDS && level !== 'low' && GATES[trackId]) || [];
}
