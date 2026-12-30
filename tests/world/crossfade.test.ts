import { BatchedMesh, BoxGeometry, Matrix4, MeshBasicMaterial, Vector4 } from 'three';
import { describe, expect, it } from 'vitest';
import { Crossfade } from '../../src/world/rocks/crossfade';

/** `rocks` rocks that wear the first of two shapes, and room for `spares` changes at once. */
function field(rocks: number, spares: number) {
  const batch = new BatchedMesh(rocks + spares, 200, 400, new MeshBasicMaterial());
  const shapes = [new BoxGeometry(1, 1, 1), new BoxGeometry(2, 2, 2)].map((g) => batch.addGeometry(g));
  const ids = Array.from({ length: rocks }, (_, i) => {
    const id = batch.addInstance(shapes[0]);
    batch.setMatrixAt(id, new Matrix4().makeTranslation(i * 10, 0, 0));
    return id;
  });
  const fade = new Crossfade(batch, spares, shapes[0]);
  const share = (id: number): number => (batch.getColorAt(id, new Vector4()) as Vector4).x;
  const seen = (): number[] => Array.from({ length: rocks + spares }, (_, i) => i).filter((i) => batch.getVisibleAt(i));
  return { batch, shapes, ids, fade, share, seen };
}

describe('rocks that change to another level of detail', () => {
  it('draw both shapes at the same place, and together every point once', () => {
    const { batch, shapes, ids, fade, share, seen } = field(3, 2);
    expect(seen()).toEqual(ids);
    expect(fade.change(ids[1], shapes[1], false)).toBe(true);
    for (let i = 0; i < 5; i++) {
      fade.update(0.05);
      const spare = seen().find((id) => !ids.includes(id))!;
      expect(batch.getGeometryIdAt(ids[1])).toBe(shapes[1]);
      expect(batch.getGeometryIdAt(spare)).toBe(shapes[0]);
      expect(batch.getMatrixAt(spare, new Matrix4())).toEqual(batch.getMatrixAt(ids[1], new Matrix4()));
      // The new one fills the grain up to t, the old one from t on.
      expect(share(ids[1])).toBeGreaterThan(0);
      expect(share(spare)).toBeCloseTo(-share(ids[1]), 6);
      // Not a second change before the first is over.
      expect(fade.change(ids[1], shapes[0], false)).toBe(false);
    }
    for (let i = 0; i < 20; i++) fade.update(0.05);
    expect(seen()).toEqual(ids);
    expect(share(ids[1])).toBe(1);
  });

  it('never wait for a free spare: a rock would come close in its coarse shape', () => {
    const { batch, shapes, ids, fade } = field(4, 1);
    for (const id of ids) expect(fade.change(id, shapes[1], false)).toBe(true);
    for (const id of ids) expect(batch.getGeometryIdAt(id)).toBe(shapes[1]);
  });

  it('appear from nothing and go into nothing', () => {
    const { batch, shapes, ids, fade, share, seen } = field(2, 1);
    fade.change(ids[0], null, false);
    fade.update(0.1);
    expect(share(ids[0])).toBeLessThan(0);
    expect(seen()).toEqual(ids);
    fade.update(1);
    expect(seen()).toEqual([ids[1]]);
    fade.change(ids[0], shapes[1], true);
    fade.update(0.1);
    expect(share(ids[0])).toBeGreaterThan(0);
    expect(batch.getGeometryIdAt(ids[0])).toBe(shapes[1]);
    expect(seen()).toEqual(ids);
  });

  it('leave nothing half way in a picture that stands still, such as a photo', () => {
    const { shapes, ids, fade, share, seen } = field(2, 1);
    fade.change(ids[0], shapes[1], false);
    fade.update(0.1);
    fade.update(0);
    expect(share(ids[0])).toBe(1);
    expect(seen()).toEqual(ids);
  });
});
