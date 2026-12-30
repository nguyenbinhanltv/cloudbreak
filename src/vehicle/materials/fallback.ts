import { BufferAttribute, BufferGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Material } from 'three';

/** Stations nose to tail: z, half width at the sill, half width at the shoulder, sill, shoulder and deck height. */
const HULL = [
  [-2.2, 0.62, 0.55, 0.2, 0.42, 0.5], [-1.9, 0.9, 0.84, 0.16, 0.5, 0.6], [-1.35, 0.97, 0.94, 0.14, 0.62, 0.72], [-0.7, 0.93, 0.9, 0.14, 0.64, 0.76],
  [0.2, 0.92, 0.89, 0.14, 0.66, 0.78], [1.0, 0.97, 0.94, 0.15, 0.74, 0.84], [1.5, 0.98, 0.95, 0.18, 0.76, 0.9], [2.0, 0.93, 0.9, 0.26, 0.74, 0.92], [2.2, 0.86, 0.84, 0.34, 0.7, 0.9],
] as const;
/** Cabin: z, half width at the belt and at the roof, belt and roof height. */
const CABIN = [
  [-1.0, 0.62, 0.5, 0.7, 0.72], [-0.3, 0.76, 0.52, 0.74, 1.12], [0.3, 0.76, 0.5, 0.76, 1.21], [1.0, 0.62, 0.42, 0.8, 1.1], [1.75, 0.42, 0.3, 0.88, 0.91],
] as const;

/** A plain stand-in with the node and material names of a real car, for when its model cannot be loaded. */
export function fallbackCar(): Group {
  const root = new Group();
  root.name = 'CarRoot';
  const materials = new Map<string, Material>();
  const named = (name: string): Material => {
    let m = materials.get(name);
    if (!m) {
      m = new MeshBasicMaterial();
      m.name = name;
      materials.set(name, m);
    }
    return m;
  };
  const node = (name: string, x = 0, y = 0, z = 0): Group => {
    const g = new Group();
    g.name = name;
    g.position.set(x, y, z);
    root.add(g);
    return g;
  };
  const body = node('Body');
  const hull = HULL.map(([z, a, b, y0, y1, y2]) => [
    [a - 0.06, y0, z], [a, y0 + 0.05, z], [b, y1, z], [b - 0.1, (y1 + y2) / 2 + 0.03, z], [0, y2, z],
  ]);
  const nose = hull[0].map(([, y, z]) => [0, y, z]);
  body.add(new Mesh(loft([nose, ...hull]), named('paint')));
  node('Glass').add(new Mesh(loft(CABIN.map(([z, a, b, y0, y1]) => [[a, y0, z], [b, y1 - 0.05, z], [b * 0.7, y1, z], [0, y1, z]])), named('glass')));

  const panel = (parent: Group, material: string, w: number, h: number, x: number, y: number, z: number, front = false): void => {
    const m = new Mesh(new PlaneGeometry(w, h), named(material));
    m.position.set(x, y, z);
    if (front) m.rotation.y = Math.PI;
    parent.add(m);
  };
  panel(body, 'paint_dark', 1.7, 0.34, 0, 0.72, 2.205);
  panel(body, 'grille', 1.6, 0.3, 0, 0.44, 2.204);
  const tail = node('TailLights'), brake = node('BrakeLights'), head = node('Headlights');
  for (const side of [-1, 1]) {
    for (const y of [0.7, 0.79]) panel(tail, 'taillight', 0.6, 0.022, side * 0.5, y, 2.21);
    panel(brake, 'brakelight', 0.56, 0.05, side * 0.5, 0.745, 2.208);
    for (const y of [0.47, 0.51]) panel(head, 'headlight', 0.24, 0.012, side * 0.36, y - 0.09, -2.21, true);
  }
  const wing = node('Spoiler', 0, 0.93, 1.95);
  const blade = new Mesh(loft([-0.02, 0.24].map((z) => [[0.72, 0.02 + z * 0.1, z], [0.7, 0.035 + z * 0.1, z], [0, 0.035 + z * 0.1, z]])), named('carbon'));
  wing.add(blade);
  for (const [name, x] of [['Exhaust_L', -0.15], ['Exhaust_R', 0.15]] as const) {
    const pipe = new Mesh(new CylinderGeometry(0.055, 0.055, 0.1, 16, 1, true).rotateX(Math.PI / 2), named('exhaust'));
    pipe.position.z = -0.05;
    node(name, x, 0.5, 2.23).add(pipe);
  }
  ([['FL', -0.83, -1.35, 0.345, 0.265], ['FR', 0.83, -1.35, 0.345, 0.265], ['RL', -0.81, 1.35, 0.36, 0.345], ['RR', 0.81, 1.35, 0.36, 0.345]] as const)
    .forEach(([corner, x, z, r, w]) => {
      const wheel = node(`Wheel_${corner}`, x, r, z);
      wheel.add(new Mesh(new CylinderGeometry(r, r, w, 32).rotateZ(Math.PI / 2), named('rubber')));
      wheel.add(new Mesh(new CylinderGeometry(r * 0.74, r * 0.74, w + 0.01, 5).rotateZ(Math.PI / 2), named('rim')));
    });
  return root;
}

/** Skins sections of the right half, given from the outside edge to the centre line, and mirrors them. */
function loft(sections: readonly (readonly (readonly number[])[])[]): BufferGeometry {
  const rows = sections.map((half) => [...half, ...[...half].reverse().slice(1).map(([x, y, z]) => [-x, y, z])]);
  const n = rows[0].length;
  const positions = new Float32Array(rows.flat(2));
  const index: number[] = [];
  for (let i = 0; i < rows.length - 1; i++) {
    for (let k = 0; k < n - 1; k++) {
      const a = i * n + k;
      index.push(a, a + 1, a + n, a + 1, a + n + 1, a + n);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(positions, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
