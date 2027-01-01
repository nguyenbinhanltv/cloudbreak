import {
  DirectionalLight,
  MathUtils,
  HemisphereLight,
  PCFShadowMap,
  Vector2,
  Vector3,
  type Color,
  type Material,
  type PerspectiveCamera,
  type Scene,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import type { GraphicsPreset } from '../config/GraphicsConfig';
import { inSteps } from '../core/pace';
import { WEATHERS, weatherOf, type WeatherPreset } from '../config/WeatherPresets';
import { slimShadowMap } from '../core/shadowMap';
import { changeOf, type Forecast } from '../features/dynamic-weather/changes';
import { blend, firstOf, laterOf, throwBack, type Look } from '../features/dynamic-weather/looks';
import { cloudGates } from '../features/spectacle/gates';
import { Air, installAtmosphere, type StandingMist } from './atmosphere';
import { CloudSea } from './CloudSea';
import { LandLight, type LitArea, type ShadingLand } from './LandLight';
import { alongAt, type AlongPlan, type HorizonPlan, type MistBank, type WeatherPlan } from './plans/weather';
import type { RoadPath } from './RoadPath';
import { computeSky, type RGB } from './shaders/skyModel';
import { SkyDome } from './SkyDome';

const RAD = Math.PI / 180;
const SIZE = new Vector2();
/** How far up-sun the shadow camera stands, and how deep it looks: tall slopes must still cast into the map. */
const SHADOW_BACK = 420;
const SHADOW_DEPTH = 720;
/** With shade of the land on, the shadow camera only has to see what stands within this distance of a place, metres. */
const NEAR_CASTERS = 90;
/** Metres of forest on top of the land. */
const CANOPY = 10;
/** Metres round the road for which the light thrown back into the shade is worked out. */
const LIT_MARGIN = 260;
/** Mist banks further away than this from the camera cannot be told from haze. */
const BANK_REACH = 1500;
/** The same for clouds across the road: they are smaller, and every pixel has to ask for each that is there. */
const GATE_REACH = 420;

/** The coast the common weathers suit: a wooded slope in the west, the sea in the east. */
const COAST: HorizonPlan = {
  slope: { azimuth: 270, height: 0.32, color: [0.045, 0.055, 0.034] },
  hills: 0,
  below: [0.02, 0.055, 0.09],
  near: [0.075, 0.08, 0.07],
  bounce: [0.1, 0.13, 0.09],
};
const nearer = (a: { far: number }, b: { far: number }): number => a.far - b.far;
/** Light from a sea of clouds comes back from below almost as strongly as it fell in. */
const CLOUD_BOUNCE: RGB = [0.42, 0.43, 0.44];
/** The same from a land under snow, with the dark woods in it. */
const SNOW_BOUNCE: RGB = [0.46, 0.48, 0.52];

/**
 * Light and air of one weather. Everything derives from a single model of the sky, so sun, fill light, reflections,
 * haze and clouds always agree with each other.
 */
export class WeatherSystem {
  readonly sun = new DirectionalLight();
  /** Unit vector towards the sun (or the moon). Constant after load(). */
  readonly sunDirection = new Vector3(0, 1, 0);
  /** The state of the air; it is also `scene.fog`. */
  readonly air = new Air();
  preset: WeatherPreset = WEATHERS[0];
  /** The land that may hide the sun and shades the clouds between the mountains, once it is known. */
  land: ShadingLand | null = null;

  private readonly fill = new HemisphereLight();
  private readonly dome: SkyDome;
  private clouds: CloudSea | null = null;
  /** The land the clouds know. */
  private shading: ShadingLand | null = null;
  private time = 0;
  private mist = 0;
  private mistBase = NaN;
  private sunPower = 0;
  private hidden = 0;
  /** Axes of the shadow map in the world. */
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private readonly centre = new Vector3();
  private readonly lastFocus = new Vector3();
  private readonly shade: LandLight | null = null;
  private place: { land: ShadingLand; area: LitArea; path: RoadPath } | null = null;
  /** Colour of the sun on the ground, for the light that slopes throw back. */
  private sunlight: RGB = [0, 0, 0];
  private hazeDensity = 0;
  private along: AlongPlan = {};
  /** Clouds across the road, whatever the weather. */
  private gates: readonly MistBank[] = [];
  private banks: (StandingMist & { far: number })[] = [];
  /** Factors on exposure and haze where the player is, and light of the street lamps, null = as the hour wants it. */
  private eyes = 1;
  private dust = 1;
  private lamps: number | null = null;
  private flakes = 0;
  /** A weather that turns into another one: both of them. Then the share of lamps in the streets and on the cars. */
  private turning: { a: Look; b: Look } | null = null;
  private dusk: number | null = null;
  private beams = 1;
  private readonly light = [new Vector3(), new Vector3()] as const;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly scene: Scene,
    private readonly quality: GraphicsPreset,
    /** What the place changes about the common weathers. */
    private readonly plan: WeatherPlan = {},
    private readonly trackId = '',
  ) {
    installAtmosphere();
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = PCFShadowMap;
    const { shadow } = this.sun;
    this.sun.castShadow = true;
    shadow.mapSize.setScalar(quality.shadowMapSize);
    slimShadowMap(shadow, 'sun');
    shadow.camera.near = 1;
    shadow.camera.far = SHADOW_DEPTH;
    this.dome = new SkyDome(renderer, quality, this.air, plan.horizon ?? COAST);
    scene.fog = this.air;
    if (plan.shade) this.shade = new LandLight(renderer, quality.level, this.air, plan.shade);
    scene.background = null;
    scene.add(this.sun, this.sun.target, this.fill, this.dome.mesh);
  }

  get wetness(): number {
    return this.preset.wetness;
  }

  get rain(): number {
    return this.preset.rain;
  }

  /** Snowflakes in the air where the player is, 0..1. */
  get snowfall(): number {
    return this.flakes;
  }

  /** 0..1 how hard the snow is blown. */
  get gale(): number {
    return this.preset.snow?.gale ?? 0;
  }

  /** Metres after which there is nothing but white. */
  get sight(): number {
    return this.gale > 0 ? 200 : Infinity;
  }

  /** 0..1 how much of the sun the camera sees past the mountains. */
  get sunSeen(): number {
    return 1 - this.hidden;
  }

  /** Exposure of the picture where the player is. */
  get exposure(): number {
    return this.preset.exposure * this.eyes;
  }

  /** 0..1 light of street lamps and windows, or null while only the hour of the day decides. */
  get lampLight(): number | null {
    return this.dusk === null ? this.lamps : Math.max(this.dusk, this.lamps ?? 0);
  }

  /** Whether it changes during the race, see follow(). */
  get changing(): boolean {
    return this.turning !== null;
  }

  /** Share of the headlights that a car at a station has on. */
  headlightsAt(s: number): number {
    return alongAt(this.along.headlights, s, 1) * this.beams;
  }

  /** Strength of the headlights of a car there, 0 when they are off. */
  beamsAt(s: number): number {
    return this.preset.headlights * this.headlightsAt(s);
  }

  async load(presetId: string): Promise<void> {
    const change = changeOf(presetId);
    const now = weatherOf(presetId, this.plan);
    const preset = change ? firstOf(change, now, this.plan) : now;
    // The second weather first: sun, fill light and air are left as the last look set them.
    const b = change && (await this.look(laterOf(change, now, this.plan), true));
    const a = await this.look(preset, false);
    // What is written during the race is the copy that everybody reads.
    this.turning = b && { a: { ...a, preset: now }, b };
    this.dusk = null;
    this.beams = 1;
    this.dome.show(a.sky, b?.sky);
    this.scene.environment = this.dome.environment;
    this.renderer.toneMappingExposure = preset.exposure;
    this.preset = preset;
    this.sunlight = a.sun.toArray();
    this.hazeDensity = a.density;
    this.along = preset.along ?? {};
    this.eyes = this.dust = 1;
    this.flakes = preset.snow?.fall ?? 0;
    this.lamps = null;
    this.gates = this.along.banks?.length === 0 ? [] : cloudGates(this.trackId, this.quality);
    this.air.banks = Boolean(this.along.banks?.length);
    this.air.sight = this.shade || preset.along ? 150 : Infinity;
    this.air.clearBanks();
    this.mistBase = NaN;
    this.time = 0;

    // The basis three.js gives the shadow camera, needed to move it by whole texels.
    this.right.set(0, 1, 0).cross(this.sunDirection).normalize();
    this.up.copy(this.sunDirection).cross(this.right);
    if (this.place) await this.settle(this.place.land, this.place.path);
  }

  /** Sets sun, fill light, air and clouds to a weather and bakes its sky. `later`: it comes during the race, over the clouds that are there. */
  private async look(preset: WeatherPreset, later: boolean): Promise<Look> {
    const { sun, sky, air, light } = preset;
    // Two evaluations: the colour of the sky and the colour of the sunlight may come from different hours.
    const model = await inSteps(computeSky({ elevation: sky.tone * RAD, aerosol: sky.aerosol }));
    const warm = sun.tone === sky.tone ? model : await inSteps(computeSky({ elevation: sun.tone * RAD, aerosol: sky.aerosol, width: 4, height: 8 }));
    const azimuth = sun.azimuth * RAD;
    const elevation = sun.elevation * RAD;
    this.sunDirection.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation), -Math.cos(azimuth) * Math.cos(elevation));

    // Haze glows in the colour of the sun behind it.
    const brightness = ((sky.tint[0] + sky.tint[1] + sky.tint[2]) / 3) * (0.15 + 0.85 * sun.disc);
    const glow = warm.sunLow.map((v, i) => (v / model.sunLow[i]) * brightness) as RGB;
    model.sunLow = warm.sunLow;
    model.sunHigh = warm.sunHigh;
    const power = sun.tint.map((t) => t * Math.PI * sun.power) as RGB;
    const lit = (colour: RGB): RGB => [colour[0] * power[0], colour[1] * power[1], colour[2] * power[2]];
    const skylit = (colour: RGB): RGB => lit([colour[0] * sky.tint[0], colour[1] * sky.tint[1], colour[2] * sky.tint[2]]);

    const direct = lit(model.sunLow);
    const irradiance = skylit(model.irradiance);
    const strongest = Math.max(...direct, 1e-6);
    this.sun.color.setRGB(direct[0] / strongest, direct[1] / strongest, direct[2] / strongest);
    this.sunPower = strongest * sun.disc * light.sun;
    this.fill.color.setRGB(...irradiance);
    const bounce = preset.snow ? SNOW_BOUNCE : air.clouds && air.clouds.cover > 0.8 ? CLOUD_BOUNCE : (this.plan.horizon ?? COAST).bounce;
    this.fill.groundColor.setRGB(
      bounce[0] * (direct[0] * sun.disc * this.sunDirection.y + irradiance[0]),
      bounce[1] * (direct[1] * sun.disc * this.sunDirection.y + irradiance[1]),
      bounce[2] * (direct[2] * sun.disc * this.sunDirection.y + irradiance[2]),
    );
    this.fill.intensity = light.fill;

    // Clean air scatters mostly blue, so slopes turn blue long before they vanish; droplets scatter all colours alike.
    const density = 1 / air.range;
    const clean = Math.exp(-sky.aerosol * 6);
    const tint: RGB = [1 - 0.55 * clean, 1, 1 + 0.95 * clean];
    this.air.setSun(this.sunDirection);
    this.air.setHaze({
      base: skylit(model.hazeBase),
      ray: skylit(model.hazeRay),
      mie: lit([model.hazeMie[0] * glow[0], model.hazeMie[1] * glow[1], model.hazeMie[2] * glow[2]]),
      density,
      height: air.height,
      close: air.close,
      tint,
    });
    this.air.setCloudShade(air.cloudShade, 900, sky.clouds.deck.cover);
    // Droplets scatter everything they get: sky from above, sun through the bank, strongest when looking towards it.
    // Orange and blue add up to pink; the eye calls such mist white, so half of the tint goes.
    const mixed = [0, 1, 2].map((c) => (irradiance[c] + direct[c] * sun.disc * this.sunDirection.y * 0.8) / Math.PI);
    const grey = (mixed[0] + mixed[1] + mixed[2]) / 3;
    const veil = mixed.map((v, i) => 0.45 * v + 0.55 * grey * [1.03, 1, 0.97][i]) as RGB;
    const beam = [0, 1, 2].map((c) => 0.7 * model.hazeMie[c] * glow[c] * power[c]) as RGB;
    const fog = air.fog ?? {};
    const dye = (colour: RGB): RGB => (fog.tint ? [colour[0] * fog.tint[0], colour[1] * fog.tint[1], colour[2] * fog.tint[2]] : colour);
    if (this.shade) {
      // Mist in the shade of a mountain has only the light of the sky, so the two parts are kept apart.
      const shares = mixed.map((v, i) => irradiance[i] / Math.PI / Math.max(v, 1e-6));
      this.air.setMist(dye(veil.map((v, i) => v * shares[i]) as RGB), dye(beam), fog.height ?? 38, fog.clear ?? 105);
      this.air.setMistSun(dye(veil.map((v, i) => v * (1 - shares[i])) as RGB));
    } else this.air.setMist(dye(veil), dye(beam), fog.height ?? 38, fog.clear ?? 105);
    const top = direct.map((v) => (v * sun.disc * 0.62) / Math.PI) as RGB;
    this.air.setDeck(irradiance.map((v) => (v * 0.85) / Math.PI) as RGB, top, air.deck?.top ?? 0, air.deck?.density ?? 0, 16);
    this.air.setGrade(preset.grade);
    // Their crests stand above the thickest haze, so the light that reaches them is a little whiter.
    const high = lit(model.sunHigh);
    const onClouds = direct.map((v, i) => (0.65 * v + 0.35 * high[i]) * sun.disc) as RGB;
    if (!later) await this.loadClouds(preset, onClouds, irradiance);

    const baked = await this.dome.bake(preset, {
      model,
      glow,
      sunDirection: this.sunDirection,
      power,
      hazePerKm: tint.map((t) => t * density * 1000) as RGB,
      hazeHeightKm: air.height / 1000,
    }, later);
    const { fill } = this;
    const strength = ({ r, g, b }: Color): Vector3 => new Vector3(r, g, b).multiplyScalar(fill.intensity);
    return {
      preset, density, sky: baked, air: this.air.data.slice(), sun: new Vector3(...(direct.map((v) => v * sun.disc * light.sun) as RGB)),
      fill: strength(fill.color), ground: strength(fill.groundColor), cloudSun: new Vector3(...onClouds), cloudSky: new Vector3(...irradiance),
    };
  }

  /** Brings a weather that changes to where the forecast says. Everything is written in place, nothing is compiled or allocated. */
  follow(forecast: Forecast): void {
    if (!this.turning) return;
    const { sun, fill, light: [one, two] } = this;
    const { a, b } = this.turning;
    const { mix } = forecast;
    blend(this.preset, this.air.data, a, b, forecast);
    one.lerpVectors(a.sun, b.sun, mix);
    this.sunPower = Math.max(one.x, one.y, one.z);
    if (this.sunPower > 0) sun.color.setRGB(one.x / this.sunPower, one.y / this.sunPower, one.z / this.sunPower);
    // Colour and strength stay apart: smoke and spray add what the surroundings give to the strength.
    const strength = a.preset.light.fill + (b.preset.light.fill - a.preset.light.fill) * mix;
    one.lerpVectors(a.fill, b.fill, mix).divideScalar(strength);
    fill.color.setRGB(one.x, one.y, one.z);
    one.lerpVectors(a.ground, b.ground, mix).divideScalar(strength);
    fill.groundColor.setRGB(one.x, one.y, one.z);
    fill.intensity = strength;
    this.hazeDensity = a.density + (b.density - a.density) * mix;
    // The lists along the road, where there are any, write their own share into it in update().
    this.air.haze = this.hazeDensity;
    this.renderer.toneMappingExposure = this.exposure;
    this.clouds?.setLight(one.lerpVectors(a.cloudSun, b.cloudSun, mix), two.lerpVectors(a.cloudSky, b.cloudSky, mix));
    this.dome.blend(mix);
    if (forecast.change.kind === 'dusk') this.dusk = forecast.lamps;
    const { headlights } = a.preset;
    this.beams = (headlights + (b.preset.headlights - headlights) * forecast.beams) / Math.max(this.preset.headlights, 1e-6);
  }

  /**
   * Tells the weather what land and which road it belongs to, before anything is drawn. The land hides the sun from then
   * on, shades everything if the plan of the place wants that, and carries the banks of mist.
   */
  async settle(land: ShadingLand, path: RoadPath): Promise<void> {
    this.land = land;
    const range = (values: Float64Array): [number, number] => {
      let [least, most] = [Infinity, -Infinity];
      for (const v of values) [least, most] = [Math.min(least, v), Math.max(most, v)];
      return [least - LIT_MARGIN, most + LIT_MARGIN];
    };
    const [x0, x1] = range(path.x);
    const [z0, z1] = range(path.z);
    this.place = { land, path, area: { x: x0, z: z0, width: x1 - x0, depth: z1 - z0 } };
    this.banks = [...(this.along.banks ?? []), ...this.gates].map((bank) => {
      const at = new Vector3();
      path.toWorld(bank.s, bank.d ?? 0, at);
      const heading = -path.lookup(path.heading, bank.s) + (bank.turn ?? 0) * RAD;
      return { x: at.x, y: land.heightAt(at.x, at.z), z: at.z, heading, length: bank.length / 2, width: bank.width / 2, height: bank.height, density: bank.density, billows: bank.billows, far: 0 };
    });
    if (!this.shade) return;
    await this.shade.cast(land, this.place.area, this.sunDirection, this.sunlight, this.preset.snow ? SNOW_BOUNCE : ((this.plan.horizon ?? COAST).bounce as RGB));
    if (this.turning) throwBack(this.air.data, this.turning.a, this.turning.b);
    this.recompile();
  }

  private async loadClouds(preset: WeatherPreset, sun: RGB, sky: RGB): Promise<void> {
    const { scene } = this;
    const { clouds, close } = preset.air;
    if (!clouds && !this.clouds) return;
    if (clouds) {
      this.clouds ??= new CloudSea(this.renderer, this.quality, this.air);
      await this.clouds.load(clouds, { sunDirection: this.sunDirection, sun, sky, close });
      // three.js hands a scene the target it is drawn to, which its types do not know.
      scene.onBeforeRender = (renderer, _scene, camera, target) => {
        const size = (target as unknown as WebGLRenderTarget | null) ?? renderer.getDrawingBufferSize(SIZE);
        this.clouds?.render(camera as PerspectiveCamera, size.width, size.height);
      };
    } else {
      this.clouds?.dispose();
      this.clouds = null;
      scene.onBeforeRender = () => {};
    }
    this.shading = null;
    this.recompile();
  }

  /** Shaders are written for an air with or without clouds and shade. In a race nothing has been compiled yet. */
  private recompile(): void {
    this.scene.traverse((object) => {
      const { material } = object as { material?: Material | Material[] };
      for (const m of Array.isArray(material) ? material : material ? [material] : []) m.needsUpdate = true;
    });
  }

  /**
   * `focus` is the point that must be lit well (the player), `localMist` 0..1 how deep it is inside a bank of mist, `s`
   * its station on the road for all that changes on the way.
   */
  update(dt: number, camera: PerspectiveCamera, focus: Vector3, localMist: number, s?: number): void {
    const { preset, air, along } = this;
    this.time += dt;
    air.time = this.time;
    air.driftCloudShade(this.time * -5.5, this.time * 1.8);
    this.dome.update(this.time);
    if (this.clouds) {
      if (this.land !== this.shading && this.land) this.clouds.setLand((this.shading = this.land), focus);
      this.clouds.update(this.time);
    }

    // A new race puts the car somewhere else at once; the mist must be there already.
    const jump = Number.isNaN(this.mistBase) || focus.distanceToSquared(this.lastFocus) > 60 * 60;
    this.lastFocus.copy(focus);
    const follow = jump ? 1 : Math.min(1, dt * 1.5);
    if (s !== undefined && preset.along) {
      localMist = alongAt(along.mist, s, localMist);
      // The lists are lines with corners; a short lag rounds them off.
      const near = jump ? 1 : Math.min(1, dt * 4);
      this.eyes += (alongAt(along.exposure, s, 1) - this.eyes) * near;
      this.dust += (alongAt(along.haze, s, 1) - this.dust) * near;
      if (preset.snow) this.flakes = preset.snow.fall * alongAt(along.snowfall, s, 1);
      this.lamps = along.lamps ? alongAt(along.lamps, s, 0) : null;
      this.renderer.toneMappingExposure = this.exposure;
      air.haze = this.hazeDensity * this.dust;
    }
    if (this.banks.length) this.showBanks(camera.position);
    this.mist += (Math.max(preset.air.mistFloor, localMist) - this.mist) * follow;
    this.mistBase = jump ? focus.y : this.mistBase + (focus.y - this.mistBase) * follow;
    // Small values are a hint of mist, large ones a wall of it.
    air.mist = preset.air.mist * this.mist ** 1.5;
    air.mistBase = this.mistBase;
    this.hidden += (this.sunHidden(camera.position) - this.hidden) * (jump ? 1 : Math.min(1, dt * 2.5));
    air.sunHidden = this.hidden;
    // Inside a bank the sun is weaker and light comes from everywhere.
    this.sun.intensity = this.sunPower * (1 - 0.45 * this.mist);
    this.scene.environmentIntensity = preset.light.environment * (1 + 0.35 * this.mist);

    this.fitShadow(camera, focus);
  }

  /** Only a few banks can be drawn at a time: the nearest ones, the last of them fading in from afar. */
  private showBanks(eye: Vector3): void {
    const { banks, air } = this;
    for (const b of banks) b.far = Math.max(0, Math.hypot(b.x - eye.x, b.z - eye.z) - b.length);
    banks.sort(nearer);
    const room = air.standing.banks;
    const last = banks.length > room ? Math.min(BANK_REACH, banks[room].far) : BANK_REACH;
    for (let i = 0; i < room; i++) {
      const b = banks[i] ?? null;
      const reach = b?.billows ? Math.min(last, GATE_REACH) : last;
      air.setBank(i, b, b ? b.density * (1 - MathUtils.smoothstep(b.far, reach * 0.7, reach)) : 0);
    }
  }

  /** 0 with a free view of the sun, 1 with a mountain before it. */
  private sunHidden(eye: Vector3): number {
    const { land, sunDirection: d } = this;
    if (!land) return 0;
    let clear = 1;
    for (let far = 40; far < 3200; far *= 1.22) {
      const above = eye.y + d.y * far - land.heightAt(eye.x + d.x * far, eye.z + d.z * far) - CANOPY;
      clear = Math.min(clear, above / far);
    }
    return MathUtils.smoothstep(0.03 - clear, 0, 0.06);
  }

  /** One map, mostly ahead of the car. Its size never changes and it moves in whole texels, so edges do not crawl. */
  private fitShadow(camera: PerspectiveCamera, focus: Vector3): void {
    const { sun, sunDirection, right, up, centre, quality } = this;
    const reach = quality.shadowDistance;
    const halfWidth = reach * 0.56;
    // The ground is seen at a slant from the sun, so the map needs less height; the rest is for trees and slopes.
    const halfHeight = Math.min(halfWidth, halfWidth * sunDirection.y + 20);
    camera.getWorldDirection(centre).setY(0).normalize().multiplyScalar(reach * 0.42).add(focus);
    const texelX = (2 * halfWidth) / quality.shadowMapSize;
    const texelY = (2 * halfHeight) / quality.shadowMapSize;
    const x = Math.round(centre.dot(right) / texelX) * texelX;
    const y = Math.round(centre.dot(up) / texelY) * texelY;
    const z = centre.dot(sunDirection);
    centre.set(0, 0, 0).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(sunDirection, z);
    sun.target.position.copy(centre);
    sun.position.copy(centre).addScaledVector(sunDirection, SHADOW_BACK);
    sun.target.updateMatrixWorld();
    sun.updateMatrixWorld();

    const box = sun.shadow.camera;
    if (box.right !== halfWidth || box.top !== halfHeight) {
      box.left = -halfWidth;
      box.right = halfWidth;
      box.bottom = -halfHeight;
      box.top = halfHeight;
      if (this.shade) {
        // Ridges further up shade with a soft border of their own, a sharp second one must not cross it.
        const flat = Math.hypot(sunDirection.x, sunDirection.z);
        const seen = (halfHeight * flat) / Math.max(0.05, sunDirection.y) + NEAR_CASTERS / Math.max(0.2, flat);
        box.near = Math.max(1, SHADOW_BACK - seen);
      }
      box.updateProjectionMatrix();
      sun.shadow.normalBias = 0.6 * texelX + 0.012;
      sun.shadow.bias = -0.00004;
    }
  }

  dispose(): void {
    if (this.clouds) this.scene.onBeforeRender = () => {};
    this.clouds?.dispose();
    this.clouds = null;
    this.shade?.dispose();
    this.dome.dispose();
    this.sun.dispose();
    this.sun.removeFromParent();
    this.sun.target.removeFromParent();
    this.fill.removeFromParent();
    if (this.scene.fog === this.air) this.scene.fog = null;
    this.scene.environment = null;
  }
}
