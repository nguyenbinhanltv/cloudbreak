import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshStandardMaterial, Points, PointsMaterial } from 'three';
import { createRandom } from './road/noise';

/** Metres: how high the flakes begin, how far outside they fall, and how far in the wind takes them on their way down. */
const TOP = 3.4;
const DEEP = 9;
const BLOWN = 0.55;

/** What a night of snow leaves at the door of the garage: flakes, some of them blown in below the door, a drift on the sill, icicles. */
export class GarageWinter {
  readonly group = new Group();
  private readonly time = { value: 0 };
  private readonly owned: { dispose(): void }[] = [];

  /** `gap`: how far the door is up, `half`: half its width. The group stands on the sill. */
  constructor(gap: number, half: number, few: boolean) {
    const random = createRandom(77);
    this.group.add(this.flakes(random, gap, few ? 200 : 520), this.sill(random, gap, half));
  }

  private flakes(random: () => number, gap: number, count: number): Points {
    const at = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) at.set([(random() - 0.5) * 17, random() * TOP, -0.2 - DEEP * random() ** 1.4], i * 3);
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3));
    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const g = dot.getContext('2d')!;
    const soft = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    soft.addColorStop(0.2, 'rgba(255,255,255,1)');
    soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft;
    g.fillRect(0, 0, 32, 32);
    const map = new CanvasTexture(dot);
    const material = new PointsMaterial({ map, color: new Color(1.5, 1.4, 1.32), size: 0.075, transparent: true, depthWrite: false, fog: false });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = this.time;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', /* glsl */ `
float own = fract(position.x * 7.31 + position.z * 3.17);
vec3 transformed = vec3(position.x, mod(position.y - uTime * (0.42 + 0.4 * own), ${TOP.toFixed(1)}), position.z);
float fallen = ${TOP.toFixed(1)} - transformed.y;
transformed.x += sin(uTime * (0.5 + own) + own * 40.0) * 0.16;
transformed.z += fallen * ${BLOWN} * own;`)
        // Nothing falls through the door.
        .replace('#include <fog_vertex>', `if (transformed.z > -0.12 && transformed.y > ${gap.toFixed(2)} - 0.12) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);`);
    };
    const flakes = new Points(geometry, material);
    flakes.frustumCulled = false;
    this.owned.push(geometry, map, material);
    return flakes;
  }

  /** The drift and the icicles are one mesh. */
  private sill(random: () => number, gap: number, half: number): Mesh {
    const at: number[] = [];
    const faces: number[] = [];
    const [across, deep] = [64, 9];
    const p = [random() * 9, random() * 9, random() * 9];
    for (let i = 0; i <= across; i++) {
      const x = half * (2 * (i / across) - 1);
      // Deeper in the corners, where the wind lets go of it.
      const lies = 0.5 + 0.5 * (x / half) ** 2 + 0.2 * Math.sin(x * 1.7 + p[0]) + 0.1 * Math.sin(x * 4.9 + p[1]);
      const reach = 0.55 + 0.75 * lies + 0.08 * Math.sin(x * 9 + p[2]);
      for (let k = 0; k <= deep; k++) {
        const u = k / deep;
        at.push(x, 0.19 * lies * Math.cos((u * Math.PI) / 2) ** 1.5 - 0.004, -0.55 + u * (0.55 + reach));
        if (i < across && k < deep) {
          const a = i * (deep + 1) + k;
          faces.push(a, a + 1, a + deep + 1, a + 1, a + deep + 2, a + deep + 1);
        }
      }
    }
    for (let x = -half + 0.15; x < half - 0.1; x += 0.09 + random() * 0.34) {
      const long = 0.05 + 0.3 * random() ** 2.2;
      const r = 0.012 + long * 0.05;
      const first = at.length / 3;
      for (let k = 0; k < 5; k++) at.push(x + r * Math.cos(k * 1.2566), gap - 0.03, 0.06 + r * Math.sin(k * 1.2566));
      at.push(x, gap - 0.03 - long, 0.06);
      for (let k = 0; k < 5; k++) faces.push(first + k, first + ((k + 1) % 5), first + 5);
    }
    const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array(at), 3));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    const material = new MeshStandardMaterial({ color: new Color(0.8, 0.85, 0.92), roughness: 0.75, side: 2 });
    const sill = new Mesh(geometry, material);
    sill.receiveShadow = true;
    this.owned.push(geometry, material);
    return sill;
  }

  update(time: number): void {
    this.time.value = time;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const x of this.owned) x.dispose();
  }
}
