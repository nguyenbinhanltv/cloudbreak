import { BufferAttribute, BufferGeometry, Color, Mesh, MeshStandardMaterial } from 'three';
import type { Kit, Mover } from '../../world/landmarks/kit';
import { APART, KNEES, plan } from './pipes';

/** Radius close by: inside the modelled pipes, which are 1.05 m thick and have flat sides from afar. */
const CORE = 0.86;
/** Metres of radius for each metre of distance: about three pixels and a half on a screen of 720 lines. */
const GROWS = 0.0046;
/** Before the two pipes touch each other. */
const MOST = 2.25;
const SIDES = 10;

/**
 * The two pipes once more as one unbroken line each from the valve house to the power station. Up to 190 m it lies hidden inside
 * the modelled pipes. Beyond that it swells with the distance, so that the white line falls through the whole mountain and never
 * thins out into the haze or breaks into dots at the saddles. One draw call, no shadow.
 */
export class FarPipes implements Mover {
  private readonly mesh: Mesh<BufferGeometry, MeshStandardMaterial>;

  constructor(kit: Kit) {
    const position: number[] = [];
    const normal: number[] = [];
    const index: number[] = [];
    // Rings at every knee and 25 m apart between them, for the swelling is worked out at the corners.
    const rings: [u: number, y: number][] = [];
    KNEES.forEach((a, i) => {
      const b = KNEES[i + 1];
      if (!b) return rings.push([a.u, a.y]);
      const n = Math.max(1, Math.round((b.u - a.u) / 25));
      for (let k = 0; k < n; k++) rings.push([a.u + ((b.u - a.u) * k) / n, a.y + ((b.y - a.y) * k) / n]);
      return n;
    });
    for (const v of [-APART, APART]) {
      const first = position.length / 3;
      rings.forEach(([u, y], i) => {
        const [x, z] = plan(u, v);
        const [ua, ya] = rings[Math.max(0, i - 1)];
        const [ub, yb] = rings[Math.min(rings.length - 1, i + 1)];
        const long = Math.hypot(ub - ua, yb - ya);
        const [run, rise] = [(ub - ua) / long, (yb - ya) / long];
        const [ex, ez] = plan(0, 1);
        const [ox, oz] = plan(0, 0);
        const [dx, dz] = plan(1, 0);
        for (let k = 0; k < SIDES; k++) {
          const a = (k / SIDES) * Math.PI * 2;
          const [c, s] = [Math.cos(a), Math.sin(a)];
          position.push(x, y, z);
          normal.push((ex - ox) * c - (dx - ox) * rise * s, run * s, (ez - oz) * c - (dz - oz) * rise * s);
          if (i + 1 < rings.length) {
            const [p, q] = [first + i * SIDES + k, first + i * SIDES + ((k + 1) % SIDES)];
            index.push(p, p + SIDES, q, q, p + SIDES, q + SIDES);
          }
        }
      });
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
    geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
    geometry.setIndex(index);
    const material = new MeshStandardMaterial({ name: 'ngoanmuc-farpipes', color: new Color(0.93, 0.93, 0.92), roughness: 0.55, metalness: 0 });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed = position + normal * clamp( distance( cameraPosition, position ) * ${GROWS}, ${CORE}, ${MOST} );`,
      );
    };
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'ngoanmuc-farpipes';
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.userData.alwaysVisible = true;
    kit.add(this.mesh);
    kit.animate(this);
  }

  update(): void {}

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
