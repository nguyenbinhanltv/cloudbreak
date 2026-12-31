import { afterEach, describe, expect, it } from 'vitest';
import type { RaceConfig } from '../../src/core/types';
import { setLanguage, t } from '../../src/i18n';
import { SNOW_KINDS, weatherOfKind } from '../../src/racing/snowKinds';
import { raceFacts } from '../../src/ui/Overlays';

const config: RaceConfig = { mode: 'snow', trackId: 'oquyho', weatherId: 'first-snow', vehicleId: 'saola', paintId: 'cinnabar', difficulty: 'normal', opponents: 0 };

describe('the opening of a race', () => {
  afterEach(() => setLanguage('en'));

  it.each(['en', 'vi'] as const)('calls the day of the snow what the menu and the results call it: %s', (language) => {
    setLanguage(language);
    for (const kind of SNOW_KINDS) {
      const facts = raceFacts({ ...config, kind, weatherId: weatherOfKind(kind), daily: '2027-01-05' });
      expect(facts).toEqual([t.modes.snow.name, t.snow.kinds[kind].name, t.snow.today]);
      expect(raceFacts({ ...config, kind, weatherId: weatherOfKind(kind) })).toEqual(facts.slice(0, 2));
    }
  });

  it('names the weather of all other races', () => {
    expect(raceFacts({ ...config, mode: 'timeTrial' })).toEqual([t.modes.timeTrial.name, t.weathers['first-snow']]);
    expect(raceFacts({ ...config, mode: 'quick', opponents: 5 })).toHaveLength(4);
  });
});
