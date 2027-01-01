import { BufferAttribute, CanvasTexture, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group, Mesh, MeshStandardMaterial, PlaneGeometry, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';
import { MOST_GIFTS, shortName, type GiftHeap } from '../../racing/gifts';
import type { RoadPath } from '../../world/RoadPath';
import { join, linear, paint } from './shapes';

/** Metres: the pole above the road, and the flag on it, which hangs above the roof of a car that stands before it. */
const POLE = 3.1;
const FLAG = { length: 2.5, height: 0.78, parts: 12 } as const;
/** Metres within which one is drawn. */
const AHEAD = 260;
const BEHIND = 30;
/** From afar it is up to this much larger, so that it can be told from a reflector post; at 25 metres it has its own size. */
const LARGER = 0.9;
/** Seconds in which a pole that was hit flies off. */
const FLIGHT = 0.85;

const PIXELS = { width: 512, height: 160 } as const;

interface Pennant {
  root: Group;
  cloth: Mesh<PlaneGeometry, MeshStandardMaterial>;
  pen: CanvasRenderingContext2D;
  picture: CanvasTexture;
  v: Vector3;
  /** Seconds since it was hit, negative while it stands. */
  age: number;
}

/** Red cloth with the name on it, as wide at the pole as the sheet and cut out at its end. */
function letter(pen: CanvasRenderingContext2D, name: string): void {
  const { width: w, height: h } = PIXELS;
  pen.globalCompositeOperation = 'source-over';
  pen.fillStyle = '#c3161f';
  pen.fillRect(0, 0, w, h);
  pen.fillStyle = '#f2b63c';
  pen.fillRect(0, 0, w, 12);
  pen.fillRect(0, h - 12, w, 12);
  pen.fillRect(0, 0, 20, h);
  let size = 84;
  const face = (): string => `760 ${size}px 'Archivo VN', 'Archivo', system-ui, sans-serif`;
  pen.font = face();
  const room = w - 130;
  size = Math.max(40, Math.min(size, (size * room) / Math.max(1, pen.measureText(name).width)));
  pen.font = face();
  pen.fillStyle = '#fff6df';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(name, 20 + (w - 90) / 2, h / 2 + 4, room);
}

/** The flags that stand on the heaps in which players have buried something for each other. */
export class Pennants {
  readonly group = new Group();
  private readonly made: Pennant[];
  private heaps: readonly GiftHeap[] = [];
  private readonly pole = join([
    paint(new CylinderGeometry(0.028, 0.036, POLE, 7).translate(0, POLE / 2, 0), linear('#6b4a2c')),
    paint(new SphereGeometry(0.07, 8, 6).translate(0, POLE + 0.04, 0), linear('#f2b63c')),
  ]);
  private readonly wood = new MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  private time = 0;

  constructor(private readonly path: RoadPath) {
    this.made = Array.from({ length: MOST_GIFTS }, () => {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [PIXELS.width, PIXELS.height];
      const picture = new CanvasTexture(canvas);
      picture.colorSpace = SRGBColorSpace;
      picture.anisotropy = 8;
      const sheet = new PlaneGeometry(FLAG.length, FLAG.height, FLAG.parts, 1).translate(FLAG.length / 2, 0, 0);
      // A swallow's tail: the end runs in towards the middle.
      const { position } = sheet.attributes;
      for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) * (1 - 0.34 * Math.max(0, position.getX(i) / FLAG.length) ** 1.5));
      (position as BufferAttribute).setUsage(DynamicDrawUsage);
      // By itself it is as bright as paper in the shade, so that the name can be read at night and against the sun.
      const cloth = new Mesh(sheet, new MeshStandardMaterial({ map: picture, emissive: '#ffffff', emissiveMap: picture, emissiveIntensity: 0.34, roughness: 0.9, side: DoubleSide }));
      cloth.position.y = POLE - FLAG.height / 2 - 0.06;
      const pole = new Mesh(this.pole, this.wood);
      pole.castShadow = cloth.castShadow = true;
      const root = new Group();
      root.add(pole, cloth);
      root.visible = false;
      this.group.add(root);
      return { root, cloth, picture, pen: canvas.getContext('2d')!, v: new Vector3(), age: -1 };
    });
    this.start([], '');
  }

  /** `somebody`: for whoever has no name. */
  start(heaps: readonly GiftHeap[], somebody: string): void {
    this.heaps = heaps;
    this.made.forEach((p, i) => {
      const heap = heaps[i];
      p.age = -1;
      p.root.visible = false;
      if (!heap) return;
      letter(p.pen, shortName(heap.gift.by || somebody, 13));
      p.picture.needsUpdate = true;
      const { pile } = heap;
      this.path.toWorld(pile.s, pile.d, p.root.position);
      // Across the road, so that whoever comes reads it from the left to the right.
      p.root.rotation.set(0, this.path.lookup(this.path.heading, pile.s), 0);
    });
  }

  /** A car went through the heap below. */
  burst(heap: GiftHeap, vx: number, vz: number): void {
    const p = this.made[this.heaps.indexOf(heap)];
    if (!p) return;
    p.age = 0;
    // To the side and a little faster than the car: nothing may come between the driver and the road.
    const { pile } = heap;
    const heading = this.path.lookup(this.path.heading, pile.s);
    const side = (pile.d < 0 ? -1 : 1) * 10;
    p.v.set(vx * 1.06 + side * Math.cos(heading), 7.5, vz * 1.06 - side * Math.sin(heading));
  }

  update(dt: number, s: number): void {
    this.time += dt;
    for (let i = 0; i < this.heaps.length && i < this.made.length; i++) {
      const p = this.made[i];
      const { pile } = this.heaps[i];
      const ahead = pile.s - s;
      const { root } = p;
      if (p.age >= 0) {
        p.age += dt;
        root.visible = p.age < FLIGHT;
        if (!root.visible) continue;
        p.v.y -= 11 * dt;
        root.position.addScaledVector(p.v, dt);
        root.rotation.z -= dt * 7;
        root.scale.setScalar(Math.min(1, (FLIGHT - p.age) * 2.2));
      } else {
        root.visible = ahead < AHEAD && ahead > -BEHIND && pile.burst < 0;
        if (!root.visible) continue;
        root.scale.setScalar(1 + LARGER * Math.min(1, Math.max(0, (ahead - 25) / 90)));
      }
      this.wave(p.cloth.geometry, i);
    }
  }

  /** The wind runs along the cloth, and holds on to nothing at the pole. */
  private wave(g: PlaneGeometry, seed: number): void {
    const position = g.attributes.position as BufferAttribute;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      position.setZ(i, 0.11 * (x / FLAG.length) * Math.sin(x * 4.2 - this.time * 9 + seed * 2));
    }
    position.needsUpdate = true;
  }

  showAll(at: Vector3): void {
    const { root } = this.made[0];
    root.position.copy(at);
    root.scale.setScalar(0.3);
    root.visible = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.pole.dispose();
    this.wood.dispose();
    for (const { cloth, picture } of this.made) {
      cloth.geometry.dispose();
      cloth.material.dispose();
      picture.dispose();
    }
  }
}
