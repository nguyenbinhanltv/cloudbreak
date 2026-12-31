import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, Quaternion, Vector3, type ShaderMaterial } from 'three';
import type { GhostRun } from '../../racing/Ghost';
import type { RoadPath } from '../../world/RoadPath';
import { createFxMaterial, FRAGMENT_END, FRAGMENT_PARS, trackView, VERTEX_END, VERTEX_PARS, type FxUniforms } from '../fx-common';
import { decalHeight } from '../fx-ground';

const VERTEX = /* glsl */ `
${VERTEX_PARS}
attribute vec3 aMark;    // across the groove -1..1, station, 0 where the car was in the air
uniform float uCar;      // station of the player's car
varying vec3 vMark;
void main() {
  float ahead = aMark.y - uCar;
  // Not under the wheels of the player, and gone before it could flicker far away.
  vMark = vec3( aMark.xy, aMark.z * smoothstep( 7.0, 20.0, ahead ) * ( 1.0 - smoothstep( 95.0, 140.0, ahead ) ) );
  vec3 world = position;
  ${VERTEX_END}
}
`;

const FRAGMENT = /* glsl */ `
${FRAGMENT_PARS}
varying vec3 vMark;
void main() {
  float x = abs( vMark.x );
  float edge = 1.0 - smoothstep( 0.62, 1.0, x );
  float worn = texture2D( uNoise, vec2( vMark.x * 0.06, vMark.y * 0.17 ) ).g;
  // The tread, too fine to be seen from far away.
  float tread = 0.5 + 0.5 * sin( vMark.y * 26.0 + x * 5.0 );
  tread = mix( tread, 0.5, smoothstep( 0.03, 0.12, fwidth( vMark.y ) ) );
  alpha = edge * vMark.z * ( 0.62 + 0.2 * tread ) * smoothstep( 0.05, 0.45, worn + 0.3 );
  // The green of the car that has left them, and a little light of its own for the night.
  color = vec3( 0.0, 0.46, 0.3 ) * ( uSunLight * 0.3 + uSkyLight ) + vec3( 0.0, 0.15, 0.095 ) * uGlow;
  ${FRAGMENT_END}
}
`;

/** Metres between two cross-sections, half the width of a groove and of the car's track. */
const STEP = 2;
const HALF = 0.17;
const TRACK = 0.8;
/** Metres of road that are drawn in front of the car. */
const SEEN = 144;
/** Vertices and corners of the faces that one cross-section has. */
const VERTICES = 4;
const CORNERS = 12;

function geometryOf(position: number[], mark: number[], index: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3));
  g.setAttribute('aMark', new BufferAttribute(new Float32Array(mark), 3));
  g.setIndex(index);
  return g;
}

/**
 * The best run of the day has left its tracks in the snow. The car itself is out of sight for half of the way; these show all the
 * way round where it drove. They are laid once at the start: one mesh, of which only the piece in front of the car is drawn.
 */
export class BestTracks {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly car = { value: 0 };
  /** Station of each cross-section. */
  private stations = new Float32Array(0);
  private first = 0;
  private laid: GhostRun | null = null;

  constructor(private readonly path: RoadPath, uniforms: FxUniforms) {
    this.mesh = new Mesh(geometryOf([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], [0, 1, 2]), createFxMaterial({ name: 'best-tracks', shared: uniforms, vertex: VERTEX, fragment: FRAGMENT, uniforms: { uCar: this.car }, decal: true, side: DoubleSide }));
    this.mesh.name = 'best-tracks';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.visible = false;
    trackView(this.mesh, uniforms);
  }

  /** Null when nobody has driven on this snow yet. */
  start(run: GhostRun | null): void {
    this.first = 0;
    this.mesh.visible = false;
    if (run === this.laid) return;
    this.laid = run;
    this.stations = new Float32Array(0);
    if (!run) return;
    const { path } = this;
    const [position, mark, stations]: [number[], number[], number[]] = [[], [], []];
    const [at, turn, point] = [new Vector3(), new Quaternion(), { x: 0, y: 0, z: 0 }];
    let last = -Infinity;
    for (let t = 0; t <= run.duration; t += 0.04) {
      run.at(t, at, turn);
      const spot = path.nearest(at.x, at.z, 14, at.y);
      // Back over what is drawn already goes nobody but those who were put back on the road.
      if (!spot || spot.s < last + STEP) continue;
      last = spot.s;
      const flies = at.y - path.surfaceY(spot.s, spot.d) > 0.9;
      stations.push(spot.s);
      for (const wheel of [-TRACK, TRACK]) {
        for (const side of [-1, 1]) {
          const d = spot.d + wheel + side * HALF;
          path.toWorld(spot.s, d, point);
          position.push(point.x, decalHeight(path, spot.s, d) + 0.004, point.z);
          mark.push(side, spot.s, flies ? 0 : 1);
        }
      }
    }
    if (stations.length < 2) return;
    const index: number[] = [];
    for (let i = 0; i < stations.length - 1; i++) {
      const p = i * VERTICES;
      for (const w of [p, p + 2]) index.push(w, w + 1, w + VERTICES, w + VERTICES, w + 1, w + VERTICES + 1);
    }
    this.mesh.geometry.dispose();
    this.mesh.geometry = geometryOf(position, mark, index);
    this.stations = Float32Array.from(stations);
  }

  update(s: number): void {
    const { stations, mesh, car } = this;
    if (!stations.length) return;
    car.value = s;
    if (this.first > 0 && stations[this.first] > s) this.first = 0;
    while (this.first < stations.length - 1 && stations[this.first + 1] < s) this.first++;
    let end = this.first;
    while (end < stations.length - 1 && stations[end] < s + SEEN) end++;
    mesh.visible = end > this.first;
    mesh.geometry.setDrawRange(this.first * CORNERS, (end - this.first) * CORNERS);
  }

  /** Something to draw while the race loads, also when these tracks come with the second run of the day. */
  showAll(): void {
    this.mesh.visible = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
