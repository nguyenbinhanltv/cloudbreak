import type { Material, Mesh, Object3D } from 'three';

/**
 * Shows everything in `scene` with a material that has not been drawn yet, wherever it stands and whatever hides it: the
 * graphics card builds a program when it is first used, and the picture stands still for that long. Returns how to put it
 * all back.
 */
export function showUnseen(scene: Object3D, drawn: (material: Material) => boolean): () => void {
  const undo: (() => void)[] = [];
  const shown = new Set<Material>();
  scene.traverse((object) => {
    const { material } = object as Mesh;
    if (!material) return;
    const unseen = [material].flat().filter((m) => m.visible && !shown.has(m) && !drawn(m));
    if (!unseen.length) return;
    for (const m of unseen) shown.add(m);
    if (object.frustumCulled) {
      object.frustumCulled = false;
      undo.push(() => { object.frustumCulled = true; });
    }
    for (let o: Object3D | null = object; o; o = o.parent) {
      if (o.visible) continue;
      const hidden = o;
      hidden.visible = true;
      undo.push(() => { hidden.visible = false; });
    }
  });
  return () => { for (const back of undo) back(); };
}
