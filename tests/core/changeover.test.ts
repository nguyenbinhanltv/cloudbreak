import { AmbientLight, BufferAttribute, Group, InstancedMesh, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, type Object3D } from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Changeover, kindsIn } from '../../src/core/Changeover';
import type { PostProcessing } from '../../src/effects/PostProcessing';

const shape = new PlaneGeometry();
const plain = (material = new MeshBasicMaterial()): Mesh => new Mesh(shape, material);

/** A card that needs `wait` looks until a program is built, and notes what it draws. */
function card(scene: Scene, camera: PerspectiveCamera, wait: number) {
  const programs = new Map<unknown, { isReady(): boolean }>();
  const drawn: { things: Object3D[]; shadows: boolean }[] = [];
  const gl = {
    shadowMap: { autoUpdate: true },
    properties: { get: (m: unknown) => ({ currentProgram: programs.get(m) }) },
    compile(part: Mesh) {
      let looks = 0;
      if (!programs.has(part.material)) programs.set(part.material, { isReady: () => ++looks > wait });
    },
    render(what: Scene, eye: PerspectiveCamera) {
      const things: Object3D[] = [];
      const visit = (o: Object3D): void => {
        if (!o.visible) return;
        if (o.layers.test(eye.layers)) things.push(o);
        o.children.forEach(visit);
      };
      visit(what);
      drawn.push({ things, shadows: gl.shadowMap.autoUpdate });
    },
  };
  const post = { setSize: vi.fn(), ready: (work: () => void) => work() };
  const work = new Changeover(gl as never, post as unknown as PostProcessing, scene, camera);
  return { gl, programs, drawn, work };
}

describe('the change to another level on the road', () => {
  it('knows one of each kind of thing, by material and by what its vertices are made of', () => {
    const scene = new Scene();
    const [a, twin, other, off] = [plain(), plain(), plain(), plain()];
    twin.material = other.material = a.material;
    other.geometry = shape.clone();
    other.geometry.setAttribute('sway', new BufferAttribute(new Float32Array(4), 1));
    (off.material as MeshBasicMaterial).visible = false;
    const crowd = new InstancedMesh(shape, a.material as MeshBasicMaterial, 3);
    scene.add(a, twin, other, off, crowd);
    expect(kindsIn(scene)).toEqual([a, other, crowd]);
  });

  it('draws nothing before all programs are built, then one kind a frame with the lights', () => {
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const lamp = new AmbientLight();
    const things = [plain(), plain(), plain()];
    scene.add(lamp, ...things);
    const { work, drawn } = card(scene, camera, 4);
    let steps = 0;
    let before = 0;
    while (!work.step()) {
      steps++;
      if (!drawn.length) before++;
      expect(drawn.length).toBeLessThanOrEqual(steps);
      expect(steps).toBeLessThan(50);
    }
    expect(before).toBeGreaterThanOrEqual(5);
    expect(drawn.map((d) => d.things)).toEqual(things.map((t) => [lamp, t]));
    expect(drawn.every((d) => !d.shadows)).toBe(true);
  });

  it('draws what is hidden, too, and leaves everything as it was', () => {
    const scene = new Scene();
    const camera = new PerspectiveCamera();
    const house = new Group();
    const lamp = new AmbientLight();
    const [veil, far] = [plain(), plain()];
    const crowd = new InstancedMesh(shape, new MeshBasicMaterial(), 3);
    house.visible = veil.visible = false;
    crowd.count = 0;
    far.layers.mask = 0;
    house.add(veil);
    scene.add(house, lamp, far, crowd);
    const state = (): unknown => [scene, house, lamp, veil, far, crowd].map((o) => [o.visible, o.layers.mask, o.frustumCulled, (o as InstancedMesh).count]);
    const before = state();
    const { gl, work, drawn } = card(scene, camera, 0);
    while (!work.step()) expect(state()).toEqual(before);
    expect(drawn.map((d) => d.things.filter((t) => t !== lamp))).toEqual([[veil], [far], [crowd]]);
    expect(state()).toEqual(before);
    expect([gl.shadowMap.autoUpdate, camera.layers.mask]).toEqual([true, 1]);
  });

  it('passes over what has left the scene meanwhile', () => {
    const scene = new Scene();
    const [stays, goes] = [plain(), plain()];
    scene.add(stays, goes);
    const { work, drawn, programs } = card(scene, new PerspectiveCamera(), 0);
    goes.removeFromParent();
    while (!work.step());
    expect(drawn).toHaveLength(1);
    expect(programs.has(goes.material)).toBe(false);
  });
});
