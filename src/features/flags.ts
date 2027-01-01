/**
 * One switch for each feature that was added to the finished game. With a switch off, the game drives, looks and sounds as
 * it did before that feature: nothing of it is built, and no rule of it counts.
 */
export const FEATURE_FLAGS = {
  /** The wake of another car: less drag, and energy for the boost. */
  F01_SLIPSTREAM: true,
  /** Heat and wear of the tyres, soft damage, sparks where the car really touches. */
  F02_TYRES_DAMAGE: true,
  /** The quick line on the road ahead, coloured by how the speed fits what comes. */
  F03_RACING_LINE: true,
  /** Rivals make mistakes under pressure and brake later to pass. */
  F04_RIVALS: true,
  /** Off, because it breaks a rule of this game: that nobody's speed is changed in a race. Rivals far ahead of the player take it a little easier. Needs F04. */
  F04B_RUBBER_BAND: false,
  /** Time trial: the gap to the best run at any moment, and a ghost that steers, brakes and boosts. */
  F05_GHOST: true,
  /** Championship: cars keep wear and damage from race to race, and the crew has time for two of three jobs. Needs F02. */
  F06_SERVICE: true,
  /** Garage: gears, tyres, brakes and springs of each car, its rims and a livery. */
  F07_SETUP: true,
  /** Weathers that change during a race: rain that comes up, and nightfall. */
  F08_WEATHER: true,
  /** Race display: pedals, wheel, revs, forces and the time of each stretch, for whoever switches it on. */
  F09_TELEMETRY: true,
  /** After the finish: the race once more, seen from the road, the bumper and the chase camera. */
  F09B_REPLAY: true,
  /** The gamepad shakes, the view feels the road, and the exhausts spit flames at a gear change. */
  F10_FEEDBACK: true,
  /** Cars mirror the wall, the rail and the road they pass, get wet and dusty, and their brake discs glow. */
  F11_CAR_SURFACE: true,
  /** Flaps, fins and scales that move with the brake, the boost and the speed. Without it only the wings do. */
  F12_ACTIVE_AERO: true,
  /** Clouds across every road, and the tunnel a car tears into them. This and all that follow: not in the lowest quality. */
  F13_TEAR_CLOUDS: true,
  /** The third level of the boost: a cone of vapour, a ring of dust and a deep blow. */
  F14_LIMIT_BREAK: true,
  /** White ribbons off the wing in fast bends. */
  F16_VAPOUR: true,
  /** Headlamps draw their beams into rain, snow and mist. */
  F17_LIGHT_SHAFTS: true,
  /** The floor drags over the road after a hard landing: a tail of sparks. */
  F18_SKID_PLATE: true,
  /** Coloured paper at the finish, more of it for the podium. */
  F19_FINISH: true,
  /** A car that passes within a hand's breadth: a gust on that side. */
  F20_NEAR_MISS: true,
};

export type FeatureFlag = keyof typeof FEATURE_FLAGS;

/** For one visit the address can set them: `?f01=0&f03=1`. Nothing of it is stored. */
export function readFlags(query: URLSearchParams, flags: Record<FeatureFlag, boolean> = FEATURE_FLAGS): void {
  for (const flag of Object.keys(flags) as FeatureFlag[]) {
    const value = query.get(flag.split('_')[0].toLowerCase());
    if (value === '0' || value === '1') flags[flag] = value === '1';
  }
}
