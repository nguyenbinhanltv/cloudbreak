import { Camera, HalfFloatType, LinearMipmapLinearFilter, LinearSRGBColorSpace, Mesh, Vector3, WebGLCubeRenderTarget, type ShaderMaterial, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { bakeMaterial, screenTriangle } from '../../world/shaders/skyBake';

const FRAGMENT = /* glsl */ `
uniform samplerCube uFrom;
uniform samplerCube uTo;
uniform float uMix;
uniform float uLevel;
uniform vec3 uAxis;
uniform vec3 uAcross;
uniform vec3 uUp;
varying vec2 vUv;
void main() {
	vec2 p = vUv * 2.0 - 1.0;
	vec3 way = uAxis + uAcross * p.x + uUp * p.y;
	gl_FragColor = vec4( mix( textureLod( uFrom, way, uLevel ).rgb, textureLod( uTo, way, uLevel ).rgb, uMix ), 1.0 );
}
`;

/** Which way the six sides of a cube look, and which way their columns and rows run, as WebGL lays them down. */
const SIDES = ([
  [[1, 0, 0], [0, 0, -1], [0, -1, 0]],
  [[-1, 0, 0], [0, 0, 1], [0, -1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
  [[0, -1, 0], [1, 0, 0], [0, 0, -1]],
  [[0, 0, 1], [1, 0, 0], [0, -1, 0]],
  [[0, 0, -1], [-1, 0, 0], [0, -1, 0]],
] as const).map((side) => side.map(([x, y, z]) => new Vector3(x, y, z)));

/** A leap this large is not hidden by drawing side after side: a race begins again. */
const LEAP = 0.05;

/**
 * What the world mirrors while one sky turns into another. Both pictures are cubes whose levels hold ever duller reflections, laid
 * out alike, so they can be mixed texel by texel. One side is drawn a frame, and every material keeps the same picture all the time:
 * nothing is compiled anew.
 */
export class EnvironmentMix {
  private readonly target: WebGLCubeRenderTarget;
  private readonly material: ShaderMaterial;
  private readonly mesh: Mesh;
  private readonly camera = new Camera();
  /** The mix that each side shows, and the side whose turn it is. */
  private readonly shown = SIDES.map(() => -1);
  private turn = 0;

  constructor(private readonly renderer: WebGLRenderer, from: WebGLRenderTarget, to: WebGLRenderTarget) {
    this.target = new WebGLCubeRenderTarget(from.width, { type: HalfFloatType, colorSpace: LinearSRGBColorSpace, minFilter: LinearMipmapLinearFilter, generateMipmaps: false, depthBuffer: false });
    const { texture } = this.target;
    // The list says how many levels there are, and three.js makes room for each.
    texture.mipmaps = from.texture.mipmaps!.slice() as typeof texture.mipmaps;
    texture.isPMREMTexture = true;
    texture.name = 'sky.mix';
    this.material = bakeMaterial(FRAGMENT, {
      uFrom: { value: from.texture }, uTo: { value: to.texture }, uMix: { value: 0 }, uLevel: { value: 0 }, uAxis: { value: null }, uAcross: { value: null }, uUp: { value: null },
    });
    this.mesh = new Mesh(screenTriangle(), this.material);
    this.mesh.frustumCulled = false;
  }

  get texture(): Texture {
    return this.target.texture;
  }

  set(mix: number): void {
    const { shown } = this;
    this.turn = (this.turn + 1) % 6;
    if (Math.abs(shown[this.turn] - mix) > LEAP) for (let side = 0; side < 6; side++) this.draw(side, mix);
    else if (shown[this.turn] !== mix) this.draw(this.turn, mix);
  }

  private draw(side: number, mix: number): void {
    const { renderer, target, material } = this;
    const u = material.uniforms;
    this.shown[side] = mix;
    u.uMix.value = mix;
    [u.uAxis.value, u.uAcross.value, u.uUp.value] = SIDES[side];
    const before = renderer.getRenderTarget();
    const face = renderer.getActiveCubeFace();
    const level = renderer.getActiveMipmapLevel();
    for (let lod = 0; lod < target.texture.mipmaps!.length; lod++) {
      u.uLevel.value = lod;
      // three.js leaves it to us to draw into the corner that a smaller level is.
      target.viewport.set(0, 0, target.width >> lod, target.height >> lod);
      renderer.setRenderTarget(target, side, lod);
      renderer.render(this.mesh, this.camera);
    }
    target.viewport.set(0, 0, target.width, target.height);
    renderer.setRenderTarget(before, face, level);
  }

  dispose(): void {
    this.target.dispose();
    this.material.dispose();
    this.mesh.geometry.dispose();
  }
}
