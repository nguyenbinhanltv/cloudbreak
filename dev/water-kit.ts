/**
 * What the pages for water share: a small world out of an invented land, with the real sky and the real image chain.
 * Helpers on `window`, also for tools/shot.mjs --eval:
 *   at(x, y, z, azimuth, pitch, fov)   camera; azimuth clockwise from north
 *   look([x,y,z], [tx,ty,tz], fov)     the same with a target
 *   run(seconds)                       lets the water move on
 *   weather(id), tune((preset) => …)   another weather, or the same one changed
 *   stats()                            draw calls and triangles of the last frame
 * In the address: weather=<id>, quality=<low … ultra>, clouds=<height> for clouds that fill the valleys up to there.
 */
import * as THREE from 'three';
import { GRAPHICS } from '/src/config/GraphicsConfig.ts';
import { AssetManager } from '/src/core/AssetManager.ts';
import { PostProcessing } from '/src/effects/PostProcessing.ts';
import { WeatherSystem } from '/src/world/WeatherSystem.ts';
import type { WeatherPlan } from '/src/world/plans/weather.ts';

export const hash = (x: number, y: number): number => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export const noise = (x: number, y: number): number => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
};
export const layers = (x: number, y: number): number => noise(x, y) * 0.5 + noise(x * 2.1 + 7, y * 2.1) * 0.26 + noise(x * 4.3, y * 4.3 + 3) * 0.15 + noise(x * 8.7 + 1, y * 8.7) * 0.09;
export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Distance to an open line, and how far along it the nearest point is. */
export function toLine(line: readonly (readonly number[])[], x: number, z: number): { d: number; s: number; side: number } {
  let best = Infinity, s = 0, side = 1, way = 0;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], dx = line[i + 1][0] - ax, dz = line[i + 1][1] - az, l = Math.hypot(dx, dz);
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (l * l)));
    const d = Math.hypot(x - ax - dx * t, z - az - dz * t);
    if (d < best) { best = d; s = way + t * l; side = Math.sign((z - az) * dx - (x - ax) * dz) || 1; }
    way += l;
  }
  return { d: best, s, side };
}

export type Height = (x: number, z: number) => number;
export type Paint = (x: number, z: number, y: number, normal: THREE.Vector3, out: THREE.Color) => void;

const query = new URLSearchParams(location.search);
export const quality = GRAPHICS[(query.get('quality') ?? 'high') as keyof typeof GRAPHICS];
export const flat = (heightAt: Height) => ({
  heightAt,
  normalAt: (x: number, z: number, out: THREE.Vector3) => out.set(heightAt(x - 1, z) - heightAt(x + 1, z), 2, heightAt(x, z - 1) - heightAt(x, z + 1)).normalize(),
  masksAt: (_x: number, _z: number, out: object) => Object.assign(out, { forest: 0, rock: 1, sand: 0, flow: 0 }),
});

/** Renderer, sky, air and image as in the game. */
export function open() {
  const top = Number(query.get('clouds'));
  const plan: WeatherPlan = top ? { all: { air: { clouds: { top, depth: null, cover: 1, relief: 14, size: 160, density: 0.04, wisps: 0.6, wind: [3, 1], clear: 12 } } } } : {};
  const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('c') as HTMLCanvasElement, antialias: !quality.post });
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.info.autoReset = false;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(56, innerWidth / innerHeight, 0.35, 32000);
  const weather = new WeatherSystem(renderer, scene, quality, plan);
  const post = new PostProcessing(renderer, quality);
  post.setSize(innerWidth, innerHeight);
  const assets = new AssetManager('/');
  assets.setLimits(quality);
  return { renderer, scene, camera, weather, post, assets };
}
export type Stage = ReturnType<typeof open>;

/** A square of land, finest at its middle: `stretch` 0 = even grid. */
export function patch(scene: THREE.Scene, heightAt: Height, paint: Paint, cx: number, cz: number, reach: number, n: number, stretch: number): THREE.Mesh {
  const geometry = new THREE.PlaneGeometry(1, 1, n, n), p = geometry.attributes.position, colors = new Float32Array(p.count * 3), c = new THREE.Color();
  const warp = (t: number): number => (stretch ? Math.sinh(t * stretch) / Math.sinh(stretch) : t) * reach;
  for (let i = 0; i < p.count; i++) {
    const x = cx + warp(p.getX(i) * 2), z = cz + warp(p.getY(i) * 2);
    p.setXYZ(i, x, heightAt(x, z), z);
  }
  const index = geometry.index!.array;
  for (let i = 0; i < index.length; i += 3) [index[i], index[i + 1]] = [index[i + 1], index[i]];
  geometry.computeVertexNormals();
  const normal = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    paint(p.getX(i), p.getZ(i), p.getY(i), normal.fromBufferAttribute(geometry.attributes.normal, i), c);
    c.toArray(colors, i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }));
  mesh.castShadow = mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

/** Puts the helpers on `window` and draws the first picture. */
export function play(stage: Stage, systems: { update(dt: number, view: object): void }[], extra: object = {}): void {
  const { renderer, scene, camera, weather, post } = stage;
  const player = new THREE.Vector3(), state = { camera, playerPosition: player, playerS: 0, playerSpeed: 0, time: 0, pixels: innerHeight };
  const fx = { speed: 0, boost: 0, focus: new THREE.Vector2(0.5, 0.5), reducedMotion: true };
  const move = (dt: number): void => {
    state.time += dt;
    weather.update(dt, camera, player, 0);
    for (const s of systems) s.update(dt, state);
  };
  const draw = (dt = 1 / 60): void => {
    move(dt);
    renderer.info.reset();
    if (quality.post) post.render(scene, camera, dt, fx);
    else renderer.render(scene, camera);
  };
  const settle = (fov: number): void => {
    camera.fov = fov;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    camera.getWorldDirection(player).multiplyScalar(8).add(camera.position);
    for (let i = 0; i < 3; i++) draw();
  };
  const w = {
    at(x: number, y: number, z: number, azimuth: number, pitch = -8, fov = 56): void {
      camera.position.set(x, y, z);
      camera.rotation.set((pitch * Math.PI) / 180, (-azimuth * Math.PI) / 180, 0, 'YXZ');
      settle(fov);
    },
    look(eye: [number, number, number], target: [number, number, number], fov = 56): void {
      camera.position.set(...eye);
      camera.lookAt(...target);
      settle(fov);
    },
    run(seconds: number): void { for (let t = 0; t < seconds; t += 1 / 30) move(1 / 30); draw(); },
    async weather(id: string): Promise<void> { await weather.load(id); post.setGrade(weather.preset); for (let i = 0; i < 3; i++) draw(); },
    async tune(change: (preset: object) => void): Promise<void> { change(weather.preset); await w.weather(weather.preset.id); },
    stats: (): string => `calls ${renderer.info.render.calls} tris ${renderer.info.render.triangles}`,
    /** Milliseconds the graphics card needs for one frame, the median of `count`, in this very view. */
    async cost(count = 40): Promise<string> {
      const gl = renderer.getContext() as WebGL2RenderingContext, times: number[] = [], pixel = new Uint8Array(4);
      for (let i = 0; i < count; i++) {
        const t0 = performance.now();
        draw();
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        times.push(performance.now() - t0);
        await new Promise((r) => setTimeout(r, 0));
      }
      times.sort((a, b) => a - b);
      return `${times[count >> 1].toFixed(2)} ms`;
    },
    draw,
  };
  Object.assign(window, w, { scene, camera, renderer, system: weather, post, THREE, view: state }, extra);
}
