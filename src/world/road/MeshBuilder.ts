import { BufferAttribute, BufferGeometry } from 'three';

/** Grows vertex data for one chunk of roadside geometry, then freezes it into a BufferGeometry. */
export class MeshBuilder {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];
  private readonly index: number[] = [];

  get empty(): boolean {
    return this.index.length === 0;
  }

  get indexCount(): number {
    return this.index.length;
  }

  get vertexCount(): number {
    return this.position.length / 3;
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, r = 1, g = 1, b = 1, a = 1): number {
    const l = Math.hypot(nx, ny, nz) || 1;
    this.position.push(x, y, z);
    this.normal.push(nx / l, ny / l, nz / l);
    this.uv.push(u, v);
    this.color.push(r, g, b, a);
    return this.position.length / 3 - 1;
  }

  /** a, b, c, d in counter-clockwise order as seen from the visible side. */
  quad(a: number, b: number, c: number, d: number): void {
    this.index.push(a, b, c, a, c, d);
  }

  /** Same quad, facing the other way when `flip` is set. */
  face(a: number, b: number, c: number, d: number, flip: boolean): void {
    if (flip) this.quad(a, d, c, b);
    else this.quad(a, b, c, d);
  }

  /** One triangle of a closed end, with the same meaning of `flip` as in `face`. */
  triangle(a: number, b: number, c: number, flip: boolean): void {
    if (flip) this.index.push(a, c, b);
    else this.index.push(a, b, c);
  }

  build(withColor = true): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    if (withColor) g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 4));
    const n = this.vertexCount;
    g.setIndex(new BufferAttribute(n > 65535 ? new Uint32Array(this.index) : new Uint16Array(this.index), 1));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}
