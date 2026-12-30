import type { BatchedMesh, BufferAttribute, BufferGeometry, InstancedBufferGeometry, InstancedMesh, InterleavedBufferAttribute, Line, Material, Mesh, Object3D, PerspectiveCamera, Points, Scene, SkinnedMesh, WebGLRenderer } from 'three';
import type { PostProcessing } from '../effects/PostProcessing';

/** Milliseconds a frame may spend on asking for programs. */
const ASK = 3;
/** A layer nothing else is on. */
const APART = 1 << 30;

interface Program {
  isReady(): boolean;
}

/**
 * Gets a scene that is on the screen ready for another way of being drawn. The card needs its programs once more when
 * they have to write to another kind of picture, and that all at once is a standstill of one to seven seconds. Here the old
 * way goes on, and beside it every frame does a little: asks for some programs, and once all are built, draws one kind of
 * thing into a tiny picture of the new sort.
 */
export class Changeover {
  private readonly parts: Mesh[];
  private readonly lights: Object3D[] = [];
  private readonly building: Program[] = [];
  private asked = 0;
  private drawn = 0;

  constructor(
    private readonly gl: WebGLRenderer,
    readonly post: PostProcessing,
    private readonly scene: Scene,
    private readonly camera: PerspectiveCamera,
  ) {
    this.parts = kindsIn(scene);
    scene.traverse((o) => { if ((o as { isLight?: boolean }).isLight) this.lights.push(o); });
    post.setSize(16, 16);
  }

  /** The share of one frame. Call before the frame is drawn, which may go over the canvas. True when everything is ready. */
  step(): boolean {
    const { parts } = this;
    if (this.asked < parts.length) {
      const until = performance.now() + ASK;
      this.post.ready(() => {
        do this.ask(parts[this.asked++]);
        while (this.asked < parts.length && performance.now() < until);
      });
      return false;
    }
    if (this.building.length) {
      if (this.building.every((p) => p.isReady())) this.building.length = 0;
      return false;
    }
    if (this.drawn < parts.length) this.draw(parts[this.drawn++]);
    return this.drawn >= parts.length;
  }

  private ask(part: Mesh): void {
    if (!within(part, this.scene)) return;
    this.gl.compile(part, this.camera, this.scene);
    for (const m of [part.material].flat()) {
      const { currentProgram } = this.gl.properties.get(m) as { currentProgram?: Program };
      if (currentProgram) this.building.push(currentProgram);
    }
  }

  private draw(part: Mesh): void {
    if (!within(part, this.scene)) return;
    const { gl, scene, camera, lights } = this;
    const back = [part, ...lights].map((o) => {
      const { mask } = o.layers;
      o.layers.mask = o === part ? APART : mask | APART;
      return () => { o.layers.mask = mask; };
    });
    back.push(reveal(part));
    const { mask } = camera.layers;
    const { autoUpdate } = gl.shadowMap;
    camera.layers.mask = APART;
    gl.shadowMap.autoUpdate = false;
    this.post.ready(() => gl.render(scene, camera));
    gl.shadowMap.autoUpdate = autoUpdate;
    camera.layers.mask = mask;
    for (const undo of back) undo();
  }
}

/** One of each kind of thing the card tells apart: by material and by what a vertex is made of. Hidden ones, too. */
export function kindsIn(scene: Object3D): Mesh[] {
  const kinds = new Map<string, Mesh>();
  scene.traverse((object) => {
    const mesh = object as Mesh;
    const { material, geometry } = mesh;
    if (!material || !geometry) return;
    const shown = [material].flat().filter((m: Material) => m.visible);
    if (!shown.length) return;
    const { isInstancedMesh, instanceColor, isBatchedMesh, isSkinnedMesh, isPoints, isLine } = object as Partial<InstancedMesh & BatchedMesh & SkinnedMesh & Points & Line>;
    const sort = [isInstancedMesh, instanceColor, isBatchedMesh, isSkinnedMesh, isPoints, isLine].map((x) => (x ? 1 : 0)).join('');
    const key = `${shown.map((m) => m.uuid)}|${sort}|${layout(geometry)}`;
    if (!kinds.has(key)) kinds.set(key, mesh);
  });
  return [...kinds.values()];
}

function layout({ attributes, index }: BufferGeometry): string {
  const parts = Object.entries(attributes as Record<string, BufferAttribute | InterleavedBufferAttribute>).map(([name, a]) => {
    const { data } = a as InterleavedBufferAttribute;
    return `${name}:${a.itemSize}${a.array?.constructor.name}${a.normalized}${data ? data.stride : ''}`;
  });
  return `${parts.sort()}|${!!index}`;
}

function within(object: Object3D, scene: Object3D): boolean {
  let o: Object3D | null = object;
  while (o && o !== scene) o = o.parent;
  return o === scene;
}

/** Lets `part` be drawn wherever it stands, whatever hides it, and even if there is none of it at the moment. */
function reveal(part: Mesh): () => void {
  const undo: (() => void)[] = [];
  for (let o: Object3D | null = part; o; o = o.parent) {
    if (o.visible) continue;
    const hidden = o;
    hidden.visible = true;
    undo.push(() => { hidden.visible = false; });
  }
  const { frustumCulled } = part;
  part.frustumCulled = false;
  undo.push(() => { part.frustumCulled = frustumCulled; });
  const crowd = part as InstancedMesh;
  if (crowd.isInstancedMesh && crowd.count === 0) {
    crowd.count = 1;
    undo.push(() => { crowd.count = 0; });
  }
  const shape = part.geometry as InstancedBufferGeometry;
  if (shape.instanceCount === 0) {
    shape.instanceCount = 1;
    undo.push(() => { shape.instanceCount = 0; });
  }
  return () => { for (const back of undo) back(); };
}
