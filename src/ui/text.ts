import { say, t, type LocalText } from '../i18n';
import { keyName } from './keys';
import type { Difficulty, GameMode, QualityLevel, RacingLineHelp } from '../core/types';
import { FEATURE_FLAGS } from '../features/flags';
import { serviced } from '../features/service/Service';

/** Which modes exist and what they need; their names are in the language files. */
export const MODES: Record<GameMode, { solo: boolean }> = {
  quick: { solo: false },
  timeTrial: { solo: true },
  drift: { solo: true },
  snow: { solo: true },
  free: { solo: true },
  championship: { solo: false },
};
export const RACE_MODES: readonly GameMode[] = ['quick', 'timeTrial', 'drift', 'snow', 'free'];
/** The championship leads the list as soon as there are enough tracks for one, and closes it until then. */
export const challenges = (championship: boolean): readonly GameMode[] =>
  championship ? ['championship', 'snow', 'timeTrial', 'drift', 'free'] : ['snow', 'timeTrial', 'drift', 'free', 'championship'];

interface Option<T> {
  value: T;
  label: string;
}
export const difficulties = (): Option<Difficulty>[] =>
  (['easy', 'normal', 'hard', 'expert'] as const).map((value) => ({ value, label: t.difficulty[value] }));
export const qualities = (): Option<QualityLevel | 'auto'>[] =>
  (['auto', 'low', 'medium', 'high', 'ultra'] as const).map((value) => ({ value, label: t.quality[value] }));
export const onOff = (): Option<boolean>[] => [{ value: false, label: t.common.off }, { value: true, label: t.common.on }];

export const LINE_HELPS: readonly RacingLineHelp[] = ['off', 'brake', 'full'];
export const lineHelps = (): Option<RacingLineHelp>[] => LINE_HELPS.map((value) => ({ value, label: value === 'off' ? t.common.off : t.lineHelp[value] }));

export type Medal = 'gold' | 'silver' | 'bronze';

/** How many of the general tips, from the first on, explain drift and boost. */
const BASICS = 2;

/** A different tip each time, starting with the ones written for the track. Who has never drifted reads first how it is done. `rivals`: others drive as well. */
export function drivingTip(own: readonly LocalText[], turn: number, beginner = false, rivals = false): string {
  const list = beginner ? [...t.tips.slice(0, BASICS), ...own.map(say), ...t.tips.slice(BASICS)] : [...own.map(say), ...t.tips];
  const { featureTips } = t;
  if (rivals && FEATURE_FLAGS.F01_SLIPSTREAM) list.push(featureTips.slipstream);
  if (rivals && FEATURE_FLAGS.F02_TYRES_DAMAGE) list.push(featureTips.tyres);
  if (rivals && serviced()) list.push(featureTips.service);
  if (FEATURE_FLAGS.F03_RACING_LINE) list.push(featureTips.line.replace('{key}', keyName('L')));
  return list[turn % list.length];
}

/** What the devices do in a race, exactly as InputManager maps them (F is read by the interface). */
export const bindings = (): { action: string; keys: readonly string[]; pad: string }[] => [
  { action: t.keys.gas, keys: [keyName('W'), '↑'], pad: 'RT' },
  { action: t.keys.brake, keys: [keyName('S'), '↓'], pad: 'LT' },
  { action: t.keys.steer, keys: [keyName('A'), keyName('D'), '←', '→'], pad: t.keys.leftStick },
  { action: t.keys.drift, keys: ['Space'], pad: 'A' },
  { action: t.keys.boost, keys: ['Shift'], pad: 'X' },
  { action: t.keys.view, keys: [keyName('C')], pad: 'Y' },
  { action: t.keys.respawn, keys: [keyName('R')], pad: 'Back' },
  { action: t.keys.photo, keys: [keyName('F')], pad: '' },
  ...(FEATURE_FLAGS.F03_RACING_LINE ? [{ action: t.keys.line, keys: [keyName('L')], pad: t.keys.padUp }] : []),
  ...(FEATURE_FLAGS.F09_TELEMETRY ? [{ action: t.keys.telemetry, keys: [keyName('T')], pad: '' }] : []),
  { action: t.keys.pause, keys: ['Esc', keyName('P')], pad: 'Start' },
];
