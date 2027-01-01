import type { EngineKind } from '../audio/dsp/engineProfiles';
import type { PaintCard, VehicleCard } from '../core/types';

export const GRAVITY = 9.81;

/** Metres. A car's reference point lies on the ground under the middle of the wheelbase. */
export interface VehicleDims {
  length: number;
  /** Metres by which the middle of the body lies behind the middle of the wheelbase: a long tail. */
  setback?: number;
  width: number;
  height: number;
  wheelbase: number;
  trackFront: number;
  trackRear: number;
  wheelRadiusFront: number;
  wheelRadiusRear: number;
  /** Rubber on the road, as the skid marks show it. */
  tyreFront: number;
  tyreRear: number;
  /** Where the camera on the bonnet sits: height and metres before the middle of the wheelbase. */
  bonnet: readonly [number, number];
  /** Under hard braking the wing comes up by so many metres and leans by so many radians. */
  wing: readonly [number, number];
  /** What else moves on the car, for the eye only. */
  moves?: readonly Move[];
}

/** A part that moves, as a node of the model turns about its pivot. Axes of the game: x right, y up, z backwards. */
export interface Move {
  /** Its node. Where the model has `<node>_L` and `<node>_R` instead, both move like mirror images. */
  node: string;
  /** What it follows: the air brake as the wing does, the boost, the speed, or the steering wheel (-1..1). */
  by: 'brake' | 'boost' | 'speed' | 'steer';
  /** Radians at full stroke, about `axis` (default x). */
  tilt?: number;
  axis?: readonly [number, number, number];
  /** Metres it also shifts. */
  rise?: readonly [number, number, number];
  /** Share of the stroke that passes before it starts, and how much of it the part then takes: rows that follow one another. */
  late?: number;
  span?: number;
}

/**
 * Every number the driving model is tuned with. SI units; forces are per unit of mass, so each one reads directly
 * as the acceleration it gives.
 */
export interface VehicleTuning {
  engine: {
    /** Thrust off the line, m/s². Above `power / launch` the car pulls power / speed. */
    launch: number;
    /** W/kg. */
    power: number;
    /** Flat-road top speed, m/s. Air drag is derived from it, so changing it never needs a second number. */
    topSpeed: number;
    rolling: number;
    /** Engine braking off the throttle, m/s². */
    coasting: number;
    reverseAccel: number;
    reverseSpeed: number;
    /** Road speed at the red line of each gear, m/s. */
    gears: readonly number[];
    /** Length of an upshift and the share of thrust that is left during it. */
    shiftTime: number;
    shiftThrust: number;
  };
  brakes: { decel: number; downforce: number };
  grip: {
    /** Cornering limit at low speed and what downforce adds at top speed, m/s². */
    base: number;
    downforce: number;
    /** Extra weight at top speed while the wheels are down, m/s²: keeps the car on the road over gentle crests. */
    press: number;
    /** Share of grip lost on fully wet asphalt and with a wheel on the concrete shoulder. */
    wetLoss: number;
    shoulderLoss: number;
    /** How much full braking takes from cornering, 0..1 (friction ellipse). */
    brakeShare: number;
    /** Speed lost to tyre scrub at the cornering limit, m/s². */
    scrub: number;
  };
  steering: {
    /** Tightest turn at walking pace, m. */
    minRadius: number;
    /** Lag of the yaw rate behind the wheel at rest and at top speed, s. */
    responseLow: number;
    responseHigh: number;
    /** Time in which the direction of travel follows the nose, s. */
    settle: number;
    /** Slip angle at the cornering limit, radians: the nose points a little into the bend. */
    attitude: number;
    /** How fast keys and touch buttons turn the wheel, against the SAO LA. */
    hands: number;
  };
  drift: {
    /** Starts above and ends below these speeds, m/s. */
    minSpeed: number;
    dropSpeed: number;
    /** Seconds until the rear has let go, and until it has gripped again. */
    onset: number;
    release: number;
    /** Slip angles in degrees: held into the bend (slow, fast), wheel straight as a share of that, full counter-steer. */
    angleSlow: number;
    angleFast: number;
    neutral: number;
    counterAngle: number;
    /** Cornering force against plain grip, and the share of it with the wheel straight and at full counter-steer. */
    cornering: number;
    neutralPull: number;
    counterPull: number;
    /** Stiffness of the slip-angle controller, 1/s. */
    hold: number;
    /** Speed cost at full angle, m/s². */
    drag: number;
    /** Boost energy per second at a good angle and speed. */
    energy: number;
  };
  boost: {
    /** Per level 1..3: thrust, m/s²; top speed, m/s; energy per second. */
    levels: readonly { thrust: number; topSpeed: number; drain: number }[];
    /** Seconds of holding until levels 2 and 3, and the energy the boost must be lit with to get there. */
    climb: readonly [number, number];
    need: readonly [number, number, number];
  };
  air: {
    /** Sideways push of the wheel in the air, m/s², and how far the nose may lead, radians. */
    steer: number;
    yawLead: number;
    /** Natural frequency of the self-levelling, 1/s. */
    level: number;
  };
  collision: {
    restitution: number;
    /** Coulomb friction along a barrier, and extra drag while scraping, m/s². */
    friction: number;
    scrape: number;
    /** How hard a wall has to be hit, m/s, until it takes the speed along it as well: a third of this costs a quarter of it. */
    crash: number;
    /** Highest yaw rate a hit may leave behind, rad/s. */
    maxSpin: number;
  };
  body: {
    /** Radians per m/s² of lean and pitch; the springs stiffen, so hard braking pitches less than in proportion. */
    roll: number;
    pitch: number;
    /** Natural frequencies, Hz, and damping ratio. */
    rollRate: number;
    pitchRate: number;
    heaveRate: number;
    damping: number;
    /** Wheel travel from the ride height, m. */
    bump: number;
    droop: number;
  };
}

export interface VehicleSpec extends VehicleCard {
  modelPath: string;
  dims: VehicleDims;
  tuning: VehicleTuning;
  /** Weight against the SAO LA. Everything in `tuning` is per unit of mass, so this only decides who gives way in a contact. */
  mass: number;
  /** Its engine, for the ears. */
  voice: EngineKind;
  /** The car this one was made of in the garage (src/features/setup). */
  stock?: VehicleSpec;
}

/** The steering wheel with the driver's gloves on it, in the cars that have somebody at the wheel. Always the last of the moves: only the near model has it. */
const STEERING: Move = { node: 'Steering', by: 'steer', tilt: -0.9, axis: [0, 0.4, 0.92] };

/** The tune of the SAO LA: a bit of everything. The other cars say where they differ from it. */
const SPORT: VehicleTuning = {
  engine: {
    launch: 6.95,
    power: 280,
    topSpeed: 235 / 3.6,
    rolling: 0.15,
    coasting: 1.5,
    reverseAccel: 5,
    reverseSpeed: 11,
    gears: [16.5, 26, 35.5, 45, 54.5, 64, 80],
    shiftTime: 0.16,
    shiftThrust: 0.35,
  },
  brakes: { decel: 14.5, downforce: 3 },
  grip: { base: 17, downforce: 6, press: 3.5, wetLoss: 0.1, shoulderLoss: 0.08, brakeShare: 0.55, scrub: 1.4 },
  steering: { minRadius: 7, responseLow: 0.075, responseHigh: 0.13, settle: 0.11, attitude: 0.045, hands: 1 },
  drift: {
    minSpeed: 70 / 3.6,
    dropSpeed: 45 / 3.6,
    onset: 0.2,
    release: 0.42,
    angleSlow: 27,
    angleFast: 20.5,
    neutral: 0.66,
    counterAngle: 9,
    cornering: 1.25,
    neutralPull: 0.64,
    counterPull: 0.1,
    hold: 3.8,
    drag: 8.5,
    energy: 13,
  },
  boost: {
    levels: [
      { thrust: 6, topSpeed: 250 / 3.6, drain: 20 },
      { thrust: 8.5, topSpeed: 261 / 3.6, drain: 22 },
      { thrust: 11, topSpeed: 270 / 3.6, drain: 26 },
    ],
    climb: [0.9, 2],
    need: [12, 55, 95],
  },
  air: { steer: 3, yawLead: 0.09, level: 3.4 },
  collision: { restitution: 0.12, friction: 0.36, scrape: 5, crash: 24, maxSpin: 2.6 },
  body: {
    roll: 0.0032,
    pitch: 0.0046,
    rollRate: 1.7,
    pitchRate: 1.9,
    heaveRate: 2.1,
    damping: 0.42,
    bump: 0.1,
    droop: 0.075,
  },
};

/** BÁO GẤM: light and quick on its feet. Slides early, wide and for long, and is paid for it; short of breath on straights. */
const AGILE: VehicleTuning = {
  engine: { ...SPORT.engine, launch: 6.92, power: 266, topSpeed: 228 / 3.6, gears: [15, 23.5, 32, 41, 50, 60, 76], shiftTime: 0.11, shiftThrust: 0.5 },
  brakes: { decel: 15, downforce: 2.6 },
  grip: { ...SPORT.grip, base: 17.35, downforce: 4.8, press: 3.2, wetLoss: 0.115, scrub: 1.25 },
  steering: { minRadius: 6, responseLow: 0.055, responseHigh: 0.1, settle: 0.09, attitude: 0.04, hands: 1.2 },
  drift: {
    ...SPORT.drift,
    minSpeed: 58 / 3.6,
    dropSpeed: 36 / 3.6,
    onset: 0.15,
    release: 0.36,
    angleSlow: 31,
    angleFast: 24,
    neutral: 0.7,
    counterAngle: 10,
    cornering: 1.27,
    neutralPull: 0.62,
    hold: 4.4,
    drag: 7.4,
    energy: 16.5,
  },
  boost: {
    ...SPORT.boost,
    levels: [
      { thrust: 6, topSpeed: 243 / 3.6, drain: 19 },
      { thrust: 8.2, topSpeed: 254 / 3.6, drain: 21 },
      { thrust: 10.4, topSpeed: 262 / 3.6, drain: 25 },
    ],
  },
  air: { ...SPORT.air, steer: 3.4, yawLead: 0.11 },
  collision: { restitution: 0.14, friction: 0.38, scrape: 5.4, crash: 24, maxSpin: 2.9 },
  body: { ...SPORT.body, roll: 0.0025, pitch: 0.0038, rollRate: 2.1, pitchRate: 2.25, heaveRate: 2.4, damping: 0.46 },
};

/** TRĨ SAO: made for long, open roads. Heavy air presses it down at speed; slow bends and standing starts are not its thing. */
const SWIFT: VehicleTuning = {
  engine: { ...SPORT.engine, launch: 6.27, power: 290, topSpeed: 244 / 3.6, coasting: 1.2, gears: [18.5, 29, 39, 49, 59, 69, 84], shiftTime: 0.14, shiftThrust: 0.45 },
  brakes: { decel: 14, downforce: 3.8 },
  grip: { ...SPORT.grip, base: 16.2, downforce: 8, press: 4, wetLoss: 0.14, scrub: 1.3 },
  steering: { minRadius: 7.8, responseLow: 0.095, responseHigh: 0.15, settle: 0.13, attitude: 0.04, hands: 0.86 },
  drift: {
    ...SPORT.drift,
    minSpeed: 76 / 3.6,
    dropSpeed: 50 / 3.6,
    onset: 0.26,
    release: 0.48,
    angleSlow: 24,
    angleFast: 18.5,
    counterAngle: 8,
    cornering: 1.23,
    hold: 3.4,
    energy: 12,
  },
  boost: {
    ...SPORT.boost,
    levels: [
      { thrust: 5.8, topSpeed: 257 / 3.6, drain: 19 },
      { thrust: 8.2, topSpeed: 268 / 3.6, drain: 21 },
      { thrust: 10.6, topSpeed: 278 / 3.6, drain: 25 },
    ],
  },
  air: { ...SPORT.air, steer: 2.6, yawLead: 0.08 },
  collision: SPORT.collision,
  body: { ...SPORT.body, roll: 0.0036, pitch: 0.0048, rollRate: 1.45, pitchRate: 1.6, heaveRate: 1.8, damping: 0.5 },
};

/** BÒ TÓT: weight and torque. Leaves every bend like a kicked door, needs room to stop, and does not mind being leant on. */
const STRONG: VehicleTuning = {
  engine: { ...SPORT.engine, launch: 7.9, power: 300, topSpeed: 238 / 3.6, rolling: 0.18, coasting: 1.9, gears: [19, 30, 42, 54, 66, 80], shiftTime: 0.2, shiftThrust: 0.3 },
  brakes: { decel: 13.4, downforce: 2.4 },
  grip: { ...SPORT.grip, base: 16.8, downforce: 3.6, press: 3, wetLoss: 0.04, scrub: 1.6 },
  steering: { minRadius: 7.6, responseLow: 0.09, responseHigh: 0.145, settle: 0.125, attitude: 0.055, hands: 0.92 },
  drift: {
    ...SPORT.drift,
    onset: 0.22,
    release: 0.5,
    angleSlow: 28,
    angleFast: 20,
    cornering: 1.24,
    hold: 3.4,
    drag: 8.2,
    energy: 13.5,
  },
  boost: {
    levels: [
      { thrust: 9, topSpeed: 248 / 3.6, drain: 31 },
      { thrust: 12, topSpeed: 258 / 3.6, drain: 36 },
      { thrust: 15, topSpeed: 268 / 3.6, drain: 43 },
    ],
    climb: [0.6, 1.3],
    need: [12, 55, 95],
  },
  air: { ...SPORT.air, steer: 2.6 },
  collision: { restitution: 0.06, friction: 0.2, scrape: 2.4, crash: 24, maxSpin: 1.7 },
  body: { ...SPORT.body, roll: 0.0041, pitch: 0.0058, rollRate: 1.4, pitchRate: 1.55, heaveRate: 1.75, damping: 0.4 },
};

/** CẮT LỚN: lives on downforce. The faster the bend, the harder it bites; in tight ones and off the line the others are quicker. */
const DIVING: VehicleTuning = {
  engine: { ...SPORT.engine, launch: 6.5, power: 286, topSpeed: 240 / 3.6, coasting: 1.4, gears: [17.5, 27.5, 37.5, 47.5, 57, 67, 82], shiftTime: 0.09, shiftThrust: 0.55 },
  brakes: { decel: 14.4, downforce: 5 },
  grip: { ...SPORT.grip, base: 16.1, downforce: 8.2, press: 4.4, wetLoss: 0.125, scrub: 1.35 },
  steering: { minRadius: 7.6, responseLow: 0.085, responseHigh: 0.115, settle: 0.1, attitude: 0.04, hands: 0.98 },
  drift: { ...SPORT.drift, minSpeed: 74 / 3.6, dropSpeed: 49 / 3.6, onset: 0.23, release: 0.4, angleSlow: 25, angleFast: 19, counterAngle: 8.5, cornering: 1.24, hold: 3.9, energy: 12 },
  boost: {
    ...SPORT.boost,
    levels: [
      { thrust: 6, topSpeed: 254 / 3.6, drain: 20 },
      { thrust: 8.4, topSpeed: 264 / 3.6, drain: 22 },
      { thrust: 10.8, topSpeed: 273 / 3.6, drain: 26 },
    ],
  },
  air: { ...SPORT.air, steer: 3.2, level: 3.6 },
  collision: { ...SPORT.collision, friction: 0.4, scrape: 5.6 },
  body: { ...SPORT.body, roll: 0.0022, pitch: 0.0036, rollRate: 2, pitchRate: 2.2, heaveRate: 2.4, damping: 0.5 },
};

/** HỔ MANG CHÚA: the boost that does not end. Less of a kick than the BÒ TÓT, but it holds on far longer; the long nose is slow to turn in. */
const COILED: VehicleTuning = {
  engine: { ...SPORT.engine, launch: 6.7, power: 288, topSpeed: 239 / 3.6, rolling: 0.16, coasting: 1.6, gears: [18, 28.5, 39, 50, 61, 72, 86], shiftTime: 0.15, shiftThrust: 0.4 },
  brakes: { decel: 14.1, downforce: 3.2 },
  grip: { ...SPORT.grip, base: 16.7, downforce: 5.8, press: 3.5, wetLoss: 0.105, scrub: 1.45 },
  steering: { minRadius: 7.9, responseLow: 0.1, responseHigh: 0.145, settle: 0.125, attitude: 0.05, hands: 0.9 },
  drift: { ...SPORT.drift, minSpeed: 68 / 3.6, onset: 0.21, release: 0.46, angleSlow: 28.5, angleFast: 21, cornering: 1.245, hold: 3.5, drag: 8.1, energy: 13.5 },
  boost: {
    levels: [
      { thrust: 5.9, topSpeed: 252 / 3.6, drain: 15 },
      { thrust: 8.1, topSpeed: 263 / 3.6, drain: 16.5 },
      { thrust: 10.5, topSpeed: 274 / 3.6, drain: 19.5 },
    ],
    climb: [1, 2.3],
    need: [12, 55, 95],
  },
  air: { ...SPORT.air, steer: 2.7 },
  collision: { restitution: 0.1, friction: 0.3, scrape: 4, crash: 24, maxSpin: 2.3 },
  body: { ...SPORT.body, roll: 0.0034, pitch: 0.0052, rollRate: 1.55, pitchRate: 1.65, heaveRate: 1.9, damping: 0.44 },
};

/** CÁ BUỒM: water is its element. Calm, slippery, long-legged; on a dry road it does everything a little later than the best. */
const SAILING: VehicleTuning = {
  engine: { ...SPORT.engine, launch: 6.48, power: 281, topSpeed: 241 / 3.6, rolling: 0.13, coasting: 1.15, gears: [18, 28, 38, 48, 58, 68.5, 83], shiftTime: 0.13, shiftThrust: 0.45 },
  brakes: { decel: 14.2, downforce: 3.4 },
  grip: { ...SPORT.grip, base: 16.1, downforce: 5.9, press: 3.7, wetLoss: 0.005, scrub: 1.2 },
  steering: { minRadius: 7.6, responseLow: 0.085, responseHigh: 0.135, settle: 0.12, attitude: 0.042, hands: 0.95 },
  drift: { ...SPORT.drift, minSpeed: 72 / 3.6, onset: 0.24, release: 0.5, angleSlow: 26, angleFast: 20, cornering: 1.24, hold: 3.5, drag: 7.8, energy: 12.8 },
  boost: {
    ...SPORT.boost,
    levels: [
      { thrust: 5.8, topSpeed: 255 / 3.6, drain: 19 },
      { thrust: 8.2, topSpeed: 266 / 3.6, drain: 21 },
      { thrust: 10.5, topSpeed: 275 / 3.6, drain: 25 },
    ],
  },
  air: { ...SPORT.air, steer: 2.8 },
  collision: { ...SPORT.collision, friction: 0.33, scrape: 4.6 },
  body: { ...SPORT.body, roll: 0.0035, pitch: 0.0045, rollRate: 1.45, pitchRate: 1.6, heaveRate: 1.75, damping: 0.54 },
};

/** TÊ TÊ: brakes later than anybody and is round the bend while the others still slow down. Runs out of breath on a straight. */
const ROLLED: VehicleTuning = {
  engine: { ...SPORT.engine, launch: 7.15, power: 270, topSpeed: 230 / 3.6, rolling: 0.17, coasting: 1.9, gears: [16, 25, 34, 43, 52.5, 62.5, 78], shiftTime: 0.13, shiftThrust: 0.45 },
  brakes: { decel: 16.4, downforce: 4 },
  grip: { ...SPORT.grip, base: 17.1, downforce: 5, press: 3.4, wetLoss: 0.095, brakeShare: 0.42, scrub: 1.4 },
  steering: { minRadius: 6.6, responseLow: 0.065, responseHigh: 0.12, settle: 0.1, attitude: 0.05, hands: 1.08 },
  drift: { ...SPORT.drift, minSpeed: 66 / 3.6, dropSpeed: 42 / 3.6, onset: 0.18, release: 0.38, angleSlow: 27.5, angleFast: 21, cornering: 1.25, hold: 4, drag: 8.3, energy: 14 },
  boost: {
    ...SPORT.boost,
    levels: [
      { thrust: 6.2, topSpeed: 245 / 3.6, drain: 20 },
      { thrust: 8.7, topSpeed: 256 / 3.6, drain: 22 },
      { thrust: 11.2, topSpeed: 264 / 3.6, drain: 26 },
    ],
  },
  air: { ...SPORT.air, steer: 3.1 },
  collision: { restitution: 0.1, friction: 0.28, scrape: 3.6, crash: 24, maxSpin: 2.2 },
  body: { ...SPORT.body, roll: 0.0029, pitch: 0.005, rollRate: 1.85, pitchRate: 1.9, heaveRate: 2.2, damping: 0.45 },
};

export const VEHICLES: readonly VehicleSpec[] = [
  {
    id: 'saola',
    name: 'SAO LA',
    tagline: {
      en: 'Named after a rare animal of the Trường Sơn forests: one glimpse, then gone in the mist',
      vi: 'Loài thú hiếm của Trường Sơn, hiện ra rồi mất hút trong sương',
    },
    stats: { speed: 82, acceleration: 78, handling: 86, boost: 80 },
    topSpeedKmh: 235,
    zeroToHundred: 4.5,
    paintId: 'do-chu-sa',
    modelPath: 'models/vehicles/saola.glb',
    dims: {
      length: 4.45,
      width: 1.94,
      height: 1.21,
      wheelbase: 2.7,
      trackFront: 1.66,
      trackRear: 1.62,
      wheelRadiusFront: 0.345,
      wheelRadiusRear: 0.36,
      tyreFront: 0.2,
      tyreRear: 0.25,
      bonnet: [1.02, 0.55],
      wing: [0.13, 0.24],
    },
    tuning: SPORT,
    mass: 1,
    voice: 'v8',
  },
  {
    id: 'baogam',
    name: 'BÁO GẤM',
    tagline: {
      en: 'Named after the clouded leopard: light on its feet, and happiest where the road starts to twist',
      vi: 'Tay leo trèo cừ nhất rừng già: thân nhẹ, chân êm, đường càng quanh co càng hăng',
    },
    stats: { speed: 72, acceleration: 80, handling: 96, boost: 92 },
    topSpeedKmh: 228,
    zeroToHundred: 4.4,
    paintId: 'vang-nang',
    modelPath: 'models/vehicles/baogam.glb',
    dims: { length: 4.08, width: 1.856, height: 1.24, wheelbase: 2.45, trackFront: 1.55, trackRear: 1.536, wheelRadiusFront: 0.335, wheelRadiusRear: 0.335, tyreFront: 0.185, tyreRear: 0.21, bonnet: [1.02, 0.55], wing: [0.11, 0.24] },
    tuning: AGILE,
    mass: 0.85,
    voice: 'four',
  },
  {
    id: 'trisao',
    name: 'TRĨ SAO',
    tagline: {
      en: 'Named after the crested argus, the bird with the longest tail feathers: give it room, and it flies',
      vi: 'Loài chim có lông đuôi dài nhất thế giới: đường càng thoáng, cánh càng bay xa',
    },
    stats: { speed: 96, acceleration: 68, handling: 78, boost: 78 },
    topSpeedKmh: 244,
    zeroToHundred: 4.8,
    paintId: 'xanh-dem-bien',
    modelPath: 'models/vehicles/trisao.glb',
    dims: { length: 4.91, setback: 0.195, width: 1.952, height: 1.143, wheelbase: 2.78, trackFront: 1.656, trackRear: 1.548, wheelRadiusFront: 0.338, wheelRadiusRear: 0.352, tyreFront: 0.19, tyreRear: 0.23, bonnet: [0.98, 0.86], wing: [0.06, 0] },
    tuning: SWIFT,
    mass: 1.05,
    voice: 'v12',
  },
  {
    id: 'botot',
    name: 'BÒ TÓT',
    tagline: {
      en: 'Named after the gaur, largest of all wild cattle: it lowers its head, and the rest moves aside',
      vi: 'Loài bò rừng lớn nhất thế giới: cúi đầu lao tới là cả con đường phải nhường',
    },
    stats: { speed: 85, acceleration: 97, handling: 66, boost: 84 },
    topSpeedKmh: 238,
    zeroToHundred: 3.9,
    paintId: 'xanh-luc-bao',
    modelPath: 'models/vehicles/botot.glb',
    dims: { length: 4.72, setback: 0.02, width: 2.034, height: 1.318, wheelbase: 2.82, trackFront: 1.664, trackRear: 1.636, wheelRadiusFront: 0.36, wheelRadiusRear: 0.375, tyreFront: 0.215, tyreRear: 0.265, bonnet: [1.25, 0.76], wing: [0.13, 0.24] },
    tuning: STRONG,
    mass: 1.5,
    voice: 'bigV8',
  },
  {
    id: 'catlon',
    name: 'CẮT LỚN',
    tagline: {
      en: 'Named after the peregrine falcon, the fastest animal alive in a dive: the quicker the bend, the harder it holds',
      vi: 'Loài chim lao nhanh nhất thế giới: cua càng nhanh, móng càng bám chặt',
    },
    stats: { speed: 88, acceleration: 73, handling: 81, boost: 76 },
    topSpeedKmh: 240,
    zeroToHundred: 4.6,
    paintId: 'bac-suong',
    modelPath: 'models/vehicles/catlon.glb',
    dims: { length: 4.55, setback: 0.03, width: 1.98, height: 1.111, wheelbase: 2.7, trackFront: 1.676, trackRear: 1.644, wheelRadiusFront: 0.34, wheelRadiusRear: 0.356, tyreFront: 0.215, tyreRear: 0.27, bonnet: [0.98, 0.95], wing: [0.012, 0.36], moves: [STEERING] },
    tuning: DIVING,
    mass: 0.98,
    voice: 'v10',
  },
  {
    id: 'homang',
    name: 'HỔ MANG CHÚA',
    tagline: {
      en: 'Named after the king cobra: it spreads its hood before it strikes, and here the strike is a long one',
      vi: 'Rắn chúa bạnh mang trước khi lao tới, mà đã lao là lao thật dài hơi',
    },
    stats: { speed: 86, acceleration: 76, handling: 74, boost: 98 },
    topSpeedKmh: 239,
    zeroToHundred: 4.6,
    paintId: 'tim-hoa-sim',
    modelPath: 'models/vehicles/homang.glb',
    dims: {
      length: 4.52, setback: -0.01, width: 2.02, height: 1.149, wheelbase: 2.7, trackFront: 1.7, trackRear: 1.684, wheelRadiusFront: 0.345, wheelRadiusRear: 0.36, tyreFront: 0.21, tyreRear: 0.265, bonnet: [1.02, 0.4], wing: [0.075, 0.2],
      moves: [
        { node: 'Cheek', by: 'boost', tilt: 0.42, axis: [0, 1, 0] },
        { node: 'Jowl', by: 'boost', tilt: 0.5, axis: [0, 1, 0], late: 0.25, span: 0.75 },
        STEERING,
      ],
    },
    tuning: COILED,
    mass: 1.25,
    voice: 'v6',
  },
  {
    id: 'cabuom',
    name: 'CÁ BUỒM',
    tagline: {
      en: 'Named after the sailfish: one of the fastest in the sea, and the wetter the road, the more it feels at home',
      vi: 'Một trong những loài bơi nhanh nhất biển Đông: đường càng ướt, càng như về nhà',
    },
    stats: { speed: 90, acceleration: 72, handling: 64, boost: 79 },
    topSpeedKmh: 241,
    zeroToHundred: 4.7,
    paintId: 'trang-ngoc-trai',
    modelPath: 'models/vehicles/cabuom.glb',
    dims: {
      length: 4.89, setback: 0.08, width: 1.96, height: 1.171, wheelbase: 2.7, trackFront: 1.64, trackRear: 1.612, wheelRadiusFront: 0.34, wheelRadiusRear: 0.352, tyreFront: 0.2, tyreRear: 0.245, bonnet: [1, 0.65], wing: [0.05, 0.28],
      moves: [{ node: 'Sail', by: 'speed', rise: [0, 0.168, 0] }, STEERING],
    },
    tuning: SAILING,
    mass: 1,
    voice: 'flat6',
  },
  {
    id: 'tete',
    name: 'TÊ TÊ',
    tagline: {
      en: 'Named after the pangolin: when it gets tight it raises its scales, and brakes later than anyone dares',
      vi: 'Nhỏ mà lì: gặp cua gắt là dựng vảy, phanh muộn hơn tất cả',
    },
    stats: { speed: 74, acceleration: 84, handling: 85, boost: 87 },
    topSpeedKmh: 230,
    zeroToHundred: 4.3,
    paintId: 'cam-hoang-hon',
    modelPath: 'models/vehicles/tete.glb',
    dims: {
      length: 4.31, setback: -0.01, width: 2.0, height: 1.184, wheelbase: 2.6, trackFront: 1.672, trackRear: 1.68, wheelRadiusFront: 0.34, wheelRadiusRear: 0.356, tyreFront: 0.205, tyreRear: 0.26, bonnet: [1.02, 0.8], wing: [0, 0.62],
      // The wing is the last row of scales; from there the others follow towards the roof.
      moves: [
        ...[0.58, 0.46, 0.34, 0.22, 0.1].map((late, i): Move => ({ node: `Scale${i + 1}`, by: 'brake', tilt: -0.34 - 0.05 * i, late, span: 0.42 })),
        STEERING,
      ],
    },
    tuning: ROLLED,
    mass: 1.05,
    voice: 'five',
  },
];

/** Air drag per (m/s)² that balances the engine exactly at top speed on a flat road. */
export function airDrag({ power, topSpeed, rolling }: VehicleTuning['engine']): number {
  return (power / topSpeed - rolling) / (topSpeed * topSpeed);
}

/** Share of the grip that a road white from edge to edge takes away: far less than in nature, or nobody would get up the pass. */
const SNOW_LOSS = 0.34;

/**
 * Cornering limit of all four tyres on asphalt, m/s². `load` is the force on the road against the weight: a car that is
 * light over a crest corners less, one in a dip a little more. `snow` 0..1 is what lies on the road.
 */
export function tyreGrip({ engine, grip }: VehicleTuning, speed: number, wetness: number, load: number, snow = 0): number {
  const press = load < 1 ? 0.55 + 0.45 * load : Math.min(1.1, 1 + 0.2 * (load - 1));
  return (grip.base + grip.downforce * Math.min(1.35, (speed / engine.topSpeed) ** 2)) * (1 - grip.wetLoss * wetness) * (1 - SNOW_LOSS * snow) * press;
}

/** Downward pull on a car whose wheels are on the road, m/s². */
export function roadPull({ engine, grip }: VehicleTuning, speed: number): number {
  return GRAVITY + grip.press * Math.min(1.4, (speed / engine.topSpeed) ** 2);
}

/** The first paint is the default. */
export const PAINTS: readonly PaintCard[] = [
  { id: 'do-chu-sa', name: { en: 'Cinnabar Red', vi: 'Đỏ Chu Sa' }, hex: '#C8261B' },
  { id: 'trang-ngoc-trai', name: { en: 'Pearl White', vi: 'Trắng Ngọc Trai' }, hex: '#EDEBE4' },
  { id: 'vang-nang', name: { en: 'Sunlight Yellow', vi: 'Vàng Nắng' }, hex: '#F2B51D' },
  { id: 'xanh-dem-bien', name: { en: 'Midnight Sea Blue', vi: 'Xanh Biển Đêm' }, hex: '#15294F' },
  { id: 'xanh-luc-bao', name: { en: 'Emerald Green', vi: 'Xanh Lục Bảo' }, hex: '#0B6B4B' },
  { id: 'bac-suong', name: { en: 'Mist Silver', vi: 'Bạc Sương' }, hex: '#B4BABF' },
  { id: 'cam-hoang-hon', name: { en: 'Sunset Orange', vi: 'Cam Hoàng Hôn' }, hex: '#E4641A' },
  { id: 'tim-hoa-sim', name: { en: 'Myrtle Purple', vi: 'Tím Hoa Sim' }, hex: '#6B3A86' },
  // Earned in the snow. Nobody else on the road has it.
  { id: 'suong-gia', name: { en: 'Hoarfrost', vi: 'Sương Giá' }, hex: '#8CC8E2', edge: '#7B4FD6', saola: 3 },
];
