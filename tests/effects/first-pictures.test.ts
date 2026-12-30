import { describe, expect, it } from 'vitest';
import { Scene, type InstancedBufferGeometry, type Mesh } from 'three';
import { GRAPHICS } from '../../src/config/GraphicsConfig';
import { EffectsSystem } from '../../src/effects/EffectsSystem';
import { RoadPath } from '../../src/world/RoadPath';
import { TRACKS } from '../../src/config/GameConfig';

describe('the effects in the pictures drawn while a race loads', () => {
  const scene = new Scene();
  const effects = new EffectsSystem({ scene, path: new RoadPath(TRACKS[0]), quality: GRAPHICS.medium });
  const layers = scene.getObjectByName('effects')!.children as Mesh<InstancedBufferGeometry>[];
  const pieces = (): (number | undefined)[] => layers.map((l) => (l.visible ? l.geometry.instanceCount : 0));

  it('have something to draw in every layer, or the card would build it at the first drift', () => {
    expect(layers.length).toBeGreaterThan(6);
    const before = pieces();
    const back = effects.showAll();
    expect(pieces()).not.toContain(0);
    back();
    expect(pieces()).toEqual(before);
  });
});
