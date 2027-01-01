/**
 * Clear-sky light, computed once per weather preset on the CPU.
 *
 * Rayleigh, aerosol and ozone in spherical shells, with multiple scattering approximated by its isotropic
 * series (Hillaire 2020). The sun has irradiance 1 above the atmosphere, so every result is a ratio to it.
 * Because it runs on the CPU, the same numbers feed the sky texture, the lights and the haze in every material.
 */
import type { Steps } from '../../core/pace';

export type RGB = [number, number, number];

export interface SkyModel {
  width: number;
  height: number;
  /** RGBA rows of `width` texels: scattered light without the aerosol phase function. */
  smooth: Float32Array;
  /** Same layout: light scattered once by aerosols, still to be multiplied by the phase function. */
  aerosol: Float32Array;
  /** What the atmosphere leaves of direct sunlight near sea level and at the height of cloud tops. */
  sunLow: RGB;
  sunHigh: RGB;
  /** Irradiance from the whole sky on a horizontal plane. */
  irradiance: RGB;
  /** Horizon radiance as base + ray * nu^2 + mie * phase(nu), nu = cosine of the angle to the sun. */
  hazeBase: RGB;
  hazeRay: RGB;
  hazeMie: RGB;
}

/** Forward scattering of the humid haze. Shared with the shaders through `aerosolPhase`. */
export const AEROSOL_G = 0.74;

const GROUND = 6360;
const TOP = 6460;
/** Per kilometre at sea level. */
const RAYLEIGH: RGB = [5.802e-3, 13.558e-3, 33.1e-3];
const OZONE: RGB = [0.65e-3, 1.881e-3, 0.085e-3];
/** Humid maritime haze scatters blue a little more than red. */
const AEROSOL_TINT: RGB = [0.86, 1, 1.13];
const AEROSOL_HEIGHT = 1.2;
const GROUND_ALBEDO: RGB = [0.05, 0.07, 0.07];

const T_HEIGHTS = 48;
const T_ANGLES = 64;

export function phaseRayleigh(nu: number): number {
  return (3 / (16 * Math.PI)) * (1 + nu * nu);
}

export function phaseAerosol(nu: number): number {
  const g = AEROSOL_G;
  const q = 1 + g * g - 2 * g * nu;
  return (1 - g * g) / (4 * Math.PI * q * Math.sqrt(q));
}

/** `aerosol` is the optical depth at 550 nm: 0.05 just washed by rain, 0.15 humid, 0.4 murky. */
export function* computeSky(o: { elevation: number; aerosol: number; width?: number; height?: number }): Steps<SkyModel> {
  const width = o.width ?? 48;
  const height = o.height ?? 64;
  const mie = o.aerosol / AEROSOL_HEIGHT;
  const muSun = Math.sin(o.elevation);
  const cosSun = Math.cos(o.elevation);

  const rayleighAt = (h: number): number => Math.exp(-h / 8);
  const mieAt = (h: number): number => mie * Math.exp(-h / AEROSOL_HEIGHT);
  const ozoneAt = (h: number): number => Math.max(0, 1 - Math.abs(h - 25) / 15);

  // Transmittance to the top of the atmosphere, by height and cosine of the zenith angle.
  const table = new Float32Array(T_HEIGHTS * T_ANGLES * 3);
  for (let i = 0; i < T_HEIGHTS; i++) {
    if (i % 8 === 7) yield;
    const h = 100 * (i / (T_HEIGHTS - 1)) ** 2;
    const r = GROUND + h;
    for (let j = 0; j < T_ANGLES; j++) {
      const mu = angleOf(j / (T_ANGLES - 1));
      const length = Math.sqrt(Math.max(0, r * r * (mu * mu - 1) + TOP * TOP)) - r * mu;
      const tau: RGB = [0, 0, 0];
      const steps = 36;
      let previous = 0;
      for (let k = 0; k < steps; k++) {
        const next = length * ((k + 1) / steps) ** 2;
        const t = (previous + next) / 2;
        const hk = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - GROUND);
        const dt = next - previous;
        previous = next;
        for (let c = 0; c < 3; c++) {
          tau[c] += (RAYLEIGH[c] * rayleighAt(hk) + mieAt(hk) * AEROSOL_TINT[c] * 1.08 + OZONE[c] * ozoneAt(hk)) * dt;
        }
      }
      const blocked = hitsGround(r, mu);
      const at = (i * T_ANGLES + j) * 3;
      for (let c = 0; c < 3; c++) table[at + c] = blocked ? 0 : Math.exp(-tau[c]);
    }
  }
  const sunlight = (h: number, mu: number, out: RGB): RGB => {
    const u = Math.sqrt(Math.min(1, Math.max(0, h / 100))) * (T_HEIGHTS - 1);
    const v = indexOf(mu) * (T_ANGLES - 1);
    const i = Math.min(T_HEIGHTS - 2, Math.floor(u));
    const j = Math.min(T_ANGLES - 2, Math.floor(v));
    const fu = u - i;
    const fv = v - j;
    const a = (i * T_ANGLES + j) * 3;
    const b = a + T_ANGLES * 3;
    for (let c = 0; c < 3; c++) {
      out[c] = (table[a + c] * (1 - fv) + table[a + 3 + c] * fv) * (1 - fu) + (table[b + c] * (1 - fv) + table[b + 3 + c] * fv) * fu;
    }
    return out;
  };

  // Light that has been scattered more than once, as an isotropic glow by height.
  const levels = 14;
  const multi = new Float32Array(levels * 3);
  const sun: RGB = [0, 0, 0];
  for (let i = 0; i < levels; i++) {
    if (i % 4 === 0) yield;
    const r0 = GROUND + 0.05 + 40 * (i / (levels - 1)) ** 2;
    const second: RGB = [0, 0, 0];
    const again: RGB = [0, 0, 0];
    const directions = 48;
    for (let d = 0; d < directions; d++) {
      const mu = 1 - (2 * (d + 0.5)) / directions;
      const phi = d * 2.399963;
      const sinT = Math.sqrt(1 - mu * mu);
      const ground = hitsGround(r0, mu);
      const length = ground
        ? -r0 * mu - Math.sqrt(Math.max(0, r0 * r0 * (mu * mu - 1) + GROUND * GROUND))
        : Math.sqrt(Math.max(0, r0 * r0 * (mu * mu - 1) + TOP * TOP)) - r0 * mu;
      const through: RGB = [1, 1, 1];
      const steps = 16;
      let previous = 0;
      for (let k = 0; k < steps; k++) {
        const next = length * ((k + 1) / steps) ** 2;
        const t = (previous + next) / 2;
        const dt = next - previous;
        previous = next;
        const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * mu * t);
        const h = Math.max(0, r - GROUND);
        const muLocal = (r0 * muSun + t * (mu * muSun + sinT * cosSun * Math.cos(phi))) / r;
        sunlight(h, muLocal, sun);
        const dR = rayleighAt(h);
        const dM = mieAt(h);
        const dO = ozoneAt(h);
        for (let c = 0; c < 3; c++) {
          const scatter = RAYLEIGH[c] * dR + dM * AEROSOL_TINT[c];
          const extinction = scatter + 0.08 * dM * AEROSOL_TINT[c] + OZONE[c] * dO;
          const step = Math.exp(-extinction * dt);
          const gathered = (through[c] * (1 - step)) / Math.max(extinction, 1e-9);
          second[c] += (gathered * scatter * sun[c]) / (4 * Math.PI) / directions;
          again[c] += (gathered * scatter) / directions;
          through[c] *= step;
        }
      }
      if (ground) {
        sunlight(0, muSun, sun);
        for (let c = 0; c < 3; c++) second[c] += (through[c] * GROUND_ALBEDO[c] * sun[c] * Math.max(0, muSun)) / Math.PI / directions;
      }
    }
    for (let c = 0; c < 3; c++) multi[i * 3 + c] = second[c] / (1 - Math.min(0.95, again[c]));
  }
  const glow = (h: number, c: number): number => {
    const u = Math.min(1, Math.sqrt(Math.max(0, h - 0.05) / 40)) * (levels - 1);
    const i = Math.min(levels - 2, Math.floor(u));
    return multi[i * 3 + c] + (multi[i * 3 + 3 + c] - multi[i * 3 + c]) * (u - i);
  };

  // The view from the road. Azimuth runs from the sun (0) to the opposite side, elevation is stretched near the horizon.
  const smooth = new Float32Array(width * height * 4);
  const aerosol = new Float32Array(width * height * 4);
  const irradiance: RGB = [0, 0, 0];
  const r0 = GROUND + 0.15;
  let weights = 0;
  for (let y = 0; y < height; y++) {
    if (y % 6 === 0) yield;
    const e = (Math.PI / 2) * (y / (height - 1)) ** 2;
    const mu = Math.sin(e);
    const flat = Math.cos(e);
    const length = Math.sqrt(Math.max(0, r0 * r0 * (mu * mu - 1) + TOP * TOP)) - r0 * mu;
    const de = Math.PI * (y / (height - 1)) / (height - 1);
    for (let x = 0; x < width; x++) {
      const phi = (Math.PI * x) / (width - 1);
      const nu = mu * muSun + flat * cosSun * Math.cos(phi);
      const pR = phaseRayleigh(nu);
      const through: RGB = [1, 1, 1];
      const at = (y * width + x) * 4;
      const steps = 30;
      let previous = 0;
      for (let k = 0; k < steps; k++) {
        const next = length * ((k + 1) / steps) ** 2.4;
        const t = (previous + next) / 2;
        const dt = next - previous;
        previous = next;
        const r = Math.sqrt(r0 * r0 + t * t + 2 * r0 * mu * t);
        const h = Math.max(0, r - GROUND);
        sunlight(h, (r0 * muSun + t * nu) / r, sun);
        const dR = rayleighAt(h);
        const dM = mieAt(h);
        const dO = ozoneAt(h);
        for (let c = 0; c < 3; c++) {
          const sR = RAYLEIGH[c] * dR;
          const sM = dM * AEROSOL_TINT[c];
          const extinction = sR + 1.08 * sM + OZONE[c] * dO;
          const step = Math.exp(-extinction * dt);
          const gathered = (through[c] * (1 - step)) / Math.max(extinction, 1e-9);
          smooth[at + c] += gathered * (sR * pR * sun[c] + (sR + sM) * glow(h, c));
          aerosol[at + c] += gathered * sM * sun[c];
          through[c] *= step;
        }
      }
      smooth[at + 3] = aerosol[at + 3] = 1;
      const w = mu * flat * de * (x === 0 || x === width - 1 ? 0.5 : 1);
      weights += w;
      for (let c = 0; c < 3; c++) irradiance[c] += w * (smooth[at + c] + aerosol[at + c] * phaseAerosol(nu));
    }
  }
  for (let c = 0; c < 3; c++) irradiance[c] *= Math.PI / weights;

  // Haze over the next kilometres looks like the sky a few degrees up; the true horizon has lost its blue on the way.
  // Least squares for base + ray * nu^2, the aerosol part averaged towards the sun.
  const hazeBase: RGB = [0, 0, 0];
  const hazeRay: RGB = [0, 0, 0];
  const hazeMie: RGB = [0, 0, 0];
  const blueRow = Math.round((height - 1) * Math.sqrt(4.4 / 90));
  const warmRow = Math.round((height - 1) * Math.sqrt(1.5 / 90));
  for (let c = 0; c < 3; c++) {
    let n = 0, sx = 0, sxx = 0, sy = 0, sxy = 0, sm = 0, wm = 0;
    for (let x = 0; x < width; x++) {
      const nu = cosSun * Math.cos((Math.PI * x) / (width - 1));
      const q = nu * nu;
      const v = smooth[(blueRow * width + x) * 4 + c];
      n++; sx += q; sxx += q * q; sy += v; sxy += q * v;
      const w = phaseAerosol(nu);
      sm += w * aerosol[(warmRow * width + x) * 4 + c];
      wm += w;
    }
    hazeRay[c] = (n * sxy - sx * sy) / (n * sxx - sx * sx);
    hazeBase[c] = (sy - hazeRay[c] * sx) / n;
    hazeMie[c] = sm / wm;
  }
  // The lowest degrees of the sky melt into that haze, so land and sky meet in one colour.
  for (let y = 0; y < height; y++) {
    const e = (Math.PI / 2) * (y / (height - 1)) ** 2;
    const share = Math.exp(-e * 40);
    if (share < 0.002) break;
    for (let x = 0; x < width; x++) {
      const nu = Math.sin(e) * muSun + Math.cos(e) * cosSun * Math.cos((Math.PI * x) / (width - 1));
      const at = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        smooth[at + c] += (hazeBase[c] + hazeRay[c] * nu * nu - smooth[at + c]) * share;
        aerosol[at + c] += (hazeMie[c] - aerosol[at + c]) * share;
      }
    }
  }

  return {
    width, height, smooth, aerosol, irradiance, hazeBase, hazeRay, hazeMie,
    sunLow: sunlight(0.2, muSun, [0, 0, 0]),
    sunHigh: sunlight(7, muSun, [0, 0, 0]),
  };
}

function hitsGround(r: number, mu: number): boolean {
  return mu < 0 && r * r * (mu * mu - 1) + GROUND * GROUND >= 0;
}

/** Table angles crowd around the horizon, where transmittance changes fastest. */
function angleOf(v: number): number {
  const x = v * 2 - 1;
  return Math.sign(x) * x * x;
}

function indexOf(mu: number): number {
  return 0.5 + 0.5 * Math.sign(mu) * Math.sqrt(Math.min(1, Math.abs(mu)));
}
