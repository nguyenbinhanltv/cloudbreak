import { BufferAttribute, BufferGeometry, Color, Mesh, Object3D, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type PerspectiveCamera } from 'three';

const VERTEX = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
attribute vec3 aAlong;
attribute vec2 aLine;
uniform float uPixel;
varying float vCover;
void main() {
  vec4 world = modelMatrix * vec4( position, 1.0 );
  vec3 toEye = cameraPosition - world.xyz;
  float far = length( toEye );
  // Never thinner than a pixel: what is missing in width is taken from the opacity.
  float width = max( aLine.y, far * uPixel * 1.25 );
  vCover = aLine.y / width;
  world.xyz += normalize( cross( aAlong, toEye ) ) * aLine.x * width * 0.5;
  vec4 mvPosition = viewMatrix * world;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`;

const FRAGMENT = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform vec3 uColor;
varying float vCover;
void main() {
  gl_FragColor = vec4( uColor, clamp( vCover * 1.15 + 0.10, 0.0, 1.0 ) );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #include <fog_fragment>
}
`;

/** Hanging wires as ribbons that turn to the camera. Spans are collected first and cut into pieces that can be culled. */
export class Cables {
  readonly root = new Object3D();
  private readonly spans: { from: Vector3; to: Vector3; sag: number; width: number }[] = [];
  private readonly material: ShaderMaterial;
  private readonly uPixel = { value: 0.001 };
  private readonly color = { value: new Color(0.024, 0.024, 0.024) };

  constructor() {
    this.root.name = 'landmark-cables';
    // On Low all wires are one draw call, see StaticBatches.ts.
    this.root.userData.still = { triangles: 400, width: 260 };
    this.material = new ShaderMaterial({
      name: 'landmark-cable',
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uPixel: this.uPixel, uColor: this.color },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      side: 2,
      fog: true,
    });
  }

  add(from: Vector3, to: Vector3, sag: number, width: number): void {
    this.spans.push({ from: from.clone(), to: to.clone(), sag, width });
  }

  /** `simple`: half the pieces for every wire, a corner of at most a few centimetres. */
  build(simple = false): void {
    const cells = new Map<string, typeof this.spans>();
    for (const span of this.spans) {
      const key = `${Math.floor((span.from.x + span.to.x) / 900)}|${Math.floor((span.from.z + span.to.z) / 900)}`;
      const cell = cells.get(key);
      if (cell) cell.push(span);
      else cells.set(key, [span]);
    }
    const p = new Vector3();
    for (const spans of cells.values()) {
      const position: number[] = [];
      const along: number[] = [];
      const line: number[] = [];
      const index: number[] = [];
      for (const { from, to, sag, width } of spans) {
        const length = from.distanceTo(to);
        const n = (length > 120 ? 16 : 9) >> (simple ? 1 : 0);
        const first = position.length / 3;
        for (let i = 0; i <= n; i++) {
          const t = i / n;
          p.lerpVectors(from, to, t);
          p.y -= 4 * sag * t * (1 - t);
          const slope = (to.y - from.y - 4 * sag * (1 - 2 * t)) / length;
          for (const side of [-1, 1]) {
            position.push(p.x, p.y, p.z);
            along.push((to.x - from.x) / length, slope, (to.z - from.z) / length);
            line.push(side, width);
          }
          if (i < n) {
            const k = first + i * 2;
            index.push(k, k + 1, k + 3, k, k + 3, k + 2);
          }
        }
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
      g.setAttribute('aAlong', new BufferAttribute(new Float32Array(along), 3));
      g.setAttribute('aLine', new BufferAttribute(new Float32Array(line), 2));
      g.setIndex(new BufferAttribute(position.length / 3 > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1));
      g.computeBoundingSphere();
      const mesh = new Mesh(g, this.material);
      mesh.name = 'landmark-cables';
      mesh.renderOrder = 3;
      mesh.userData.anyOrder = true;
      mesh.matrixAutoUpdate = false;
      this.root.add(mesh);
    }
    this.spans.length = 0;
  }

  /** `light` is how bright the wires are: they are drawn without lights of their own. */
  update(camera: PerspectiveCamera, pixelsHigh: number, light: number): void {
    this.color.value.setRGB(0.92, 1, 1.08).multiplyScalar(light);
    this.uPixel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(200, pixelsHigh);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const child of this.root.children) (child as Mesh).geometry.dispose();
    this.material.dispose();
  }
}
