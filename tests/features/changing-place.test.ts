import { Matrix4, PerspectiveCamera, Scene, Vector4, type WebGLRenderer } from 'three';
import { describe, expect, it } from 'vitest';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { weatherOf } from '../../src/config/WeatherPresets';
import { CHANGES, Forecast } from '../../src/features/dynamic-weather/changes';
import { CIRCLES, Paragliders } from '../../src/tracks/khaupha/paragliders';
import { loadWorld } from '../../src/tracks/worlds';
import type { Kit } from '../../src/world/landmarks/kit';
import { WeatherSystem } from '../../src/world/WeatherSystem';

describe('the light of a weather that changes', () => {
  it('has the colours and the strength of the first at the start and of the second at the end', async () => {
    const plan = (await loadWorld('khaupha')).weather;
    const load = async (id: string) => {
      const system = new WeatherSystem({ shadowMap: {}, toneMappingExposure: 1, capabilities: {} } as WebGLRenderer, new Scene(), GRAPHICS.medium, plan);
      const inside = system as unknown as { dome: object; loadClouds(): Promise<void>; fill: { intensity: number; color: { toArray(): number[] }; groundColor: { toArray(): number[] } } };
      Object.assign(inside.dome, { bake: async () => ({ cirrus: new Vector4(), disc: new Vector4(), stars: new Vector4() }), show() {}, blend() {} });
      inside.loadClouds = async () => {};
      await system.load(id);
      return { system, fill: inside.fill };
    };
    for (const change of CHANGES) {
      const { system, fill } = await load(change.id);
      for (const [time, like] of [[0, change.from], [500, change.to]] as const) {
        system.follow(new Forecast(change, 0).at(time));
        const plain = (await load(like)).fill;
        expect(fill.intensity).toBeCloseTo(weatherOf(like, plan).light.fill, 5);
        fill.color.toArray().forEach((v, i) => expect(v).toBeCloseTo(plain.color.toArray()[i], 4));
        // What the slopes throw back is that of the sun which stays where it is: about the same, not quite.
        fill.groundColor.toArray().forEach((v, i) => expect(Math.abs(v - plain.groundColor.toArray()[i])).toBeLessThan(0.05));
      }
    }
  });
});

describe('the paragliders of Khau Phạ', () => {
  const build = () => {
    const shown: boolean[] = [];
    const batch = { place: () => shown.push(true) - 1, move() {}, show: (i: number, on: boolean) => { shown[i] = on; } };
    let lines = { visible: true };
    const kit = { moving: () => batch, library: { variant: (name: string) => name }, site: { land: () => 0, free: () => new Matrix4() }, open: null, add: (mesh: typeof lines) => (lines = mesh), animate() {} };
    const gliders = new Paragliders(kit as unknown as Kit);
    gliders.reset();
    // Wings and people take turns; the pair that lands comes last.
    return { gliders, up: () => shown.slice(0, CIRCLES.length * 2).filter(Boolean).length, lines: () => lines.visible };
  };
  const away = new PerspectiveCamera(60, 1.6, 0.3, 20000);
  away.position.set(0, 5000, 0);
  away.lookAt(0, 9000, 1);
  const at = new PerspectiveCamera(60, 1.6, 0.3, 20000);
  at.position.set(640, 160, 900);
  at.lookAt(640, 160, -1400);
  for (const camera of [away, at]) {
    camera.updateMatrixWorld();
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
  }
  const all = CIRCLES.length * 2;

  it('leave before rain while nobody looks, and are back in the next race', () => {
    const { gliders, up, lines } = build();
    const pass = (seconds: number, rain: number, camera: PerspectiveCamera): void => {
      for (let i = 0; i < seconds * 10; i++) gliders.update(0.1, { camera, rain, night: false, pixels: 900 } as never);
    };
    pass(20, 0, at);
    expect(up()).toBe(all);
    pass(1, 0.8, at);
    expect(up()).toBeGreaterThan(all / 2);
    pass(90, 0.8, away);
    expect(up()).toBe(0);
    expect(lines()).toBe(false);
    pass(1, 0, away);
    expect(up()).toBe(all);
    expect(lines()).toBe(true);
    pass(90, 0.8, away);
    expect(up()).toBe(0);
  });

  it('are not there at all in a race that begins in the rain', () => {
    const { gliders, up, lines } = build();
    gliders.update(0.1, { camera: at, rain: 0.8, night: false, pixels: 900 } as never);
    expect(up()).toBe(0);
    expect(lines()).toBe(false);
  });
});
