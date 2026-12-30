import { describe, expect, it } from 'vitest';
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Scene } from 'three';
import { showUnseen } from '../../src/core/unseen';

describe('what the drive along the route did not show', () => {
  const shape = new PlaneGeometry();
  const plain = (): Mesh => new Mesh(shape, new MeshBasicMaterial());

  it('is shown once, whatever hides it, and then hidden again', () => {
    const scene = new Scene();
    const wheel = new Group();
    const [seen, veil, fall] = [plain(), plain(), plain()];
    wheel.visible = veil.visible = false;
    wheel.add(veil);
    scene.add(seen, wheel, fall);
    const back = showUnseen(scene, (m) => m === seen.material);
    expect([wheel.visible, veil.visible, veil.frustumCulled, fall.frustumCulled]).toEqual([true, true, false, false]);
    expect(seen.frustumCulled).toBe(true);
    back();
    expect([wheel.visible, veil.visible, veil.frustumCulled, fall.frustumCulled]).toEqual([false, false, true, true]);
  });

  it('does with one of many that share a material, and leaves alone what is never drawn', () => {
    const scene = new Scene();
    const [a, b, off] = [plain(), plain(), plain()];
    b.material = a.material;
    a.visible = b.visible = off.visible = false;
    (off.material as MeshBasicMaterial).visible = false;
    scene.add(a, b, off);
    showUnseen(scene, () => false);
    expect([a.visible, b.visible, off.visible]).toEqual([true, false, false]);
  });
});
