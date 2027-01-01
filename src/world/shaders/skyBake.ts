import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  Mesh,
  NoBlending,
  ShaderMaterial,
  WebGL3DRenderTarget,
  type IUniform,
  type Material,
  type WebGLRenderTarget,
  type WebGLRenderer,
} from 'three';
import { isQuiet, nextPicture, nextTask } from '../../core/pace';

export const BAKE_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
	vUv = position.xy * 0.5 + 0.5;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}
`;

/** Value noise that repeats after `cells` steps, and four octaves of it. */
export const TILE_NOISE = /* glsl */ `
uvec2 mixBits( uvec2 v ) {
	v = v * 1664525u + 1013904223u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	v ^= v >> 16u;
	v.x += v.y * 1664525u; v.y += v.x * 1664525u;
	return v ^ ( v >> 16u );
}

float value( vec2 uv, ivec2 cells, int salt ) {
	vec2 p = uv * vec2( cells );
	ivec2 i = ivec2( floor( p ) );
	vec2 f = p - vec2( i );
	f = f * f * f * ( f * ( f * 6.0 - 15.0 ) + 10.0 );
	float v = 0.0;
	for ( int k = 0; k < 4; k ++ ) {
		ivec2 o = ivec2( k & 1, k >> 1 );
		vec2 w = mix( 1.0 - f, f, vec2( o ) );
		ivec2 c = ( ( i + o ) % cells + cells ) % cells;
		v += w.x * w.y * float( mixBits( uvec2( c + salt * 131 ) ).x ) * ( 1.0 / 4294967295.0 );
	}
	return v;
}

float layers( vec2 uv, ivec2 cells, int salt ) {
	return value( uv, cells, salt ) * 0.5 + value( uv, cells * 2, salt + 1 ) * 0.26 + value( uv, cells * 4, salt + 2 ) * 0.15 + value( uv, cells * 8, salt + 3 ) * 0.09;
}
`;

/** One triangle that covers the screen. Shared by the dome, the bakes and the image passes. */
export function screenTriangle(): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  return geometry;
}

export function bakeMaterial(fragmentShader: string, uniforms: Record<string, IUniform>, defines: Record<string, string> = {}): ShaderMaterial {
  return new ShaderMaterial({ vertexShader: BAKE_VERTEX, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: NoBlending });
}

/**
 * For shaders that are used once. The browser goes on asking for a while whether a program is compiled, and complains when
 * it has gone by then.
 */
export function disposeLater(materials: readonly Material[]): void {
  setTimeout(() => {
    for (const m of materials) m.dispose();
  }, 3000);
}

async function gpuDone(gl: WebGL2RenderingContext): Promise<void> {
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  await nextTask();
  if (!sync) return;
  while (!gl.isContextLost() && gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) await nextTask();
  gl.deleteSync(sync);
}

/** Milliseconds from one picture of the menu to the next above which a piece was too large. */
const LATE = 24;

/**
 * Runs a full-screen shader over a target in pieces of a few milliseconds, so that a heavy bake neither freezes the
 * page nor trips the watchdog of the graphics driver. The size of the pieces adapts to the speed of the machine.
 * For 3D targets `slice` is called before each layer is drawn. The material is disposed at the end.
 */
export async function bakeInPieces(
  renderer: WebGLRenderer, material: ShaderMaterial, target: WebGLRenderTarget, slice?: (index: number) => void, budgetMs = 10,
): Promise<void> {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const mesh = new Mesh(screenTriangle(), material);
  mesh.frustumCulled = false;
  const camera = new Camera();
  // A program is built for the kind of target it draws into. One for the screen would be thrown away unused.
  const screen = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  const built = renderer.compileAsync(mesh, camera);
  renderer.setRenderTarget(screen);
  await built;

  const layered = target instanceof WebGL3DRenderTarget;
  const total = layered ? target.depth : target.height;
  // Mipmaps are built once, after the last piece.
  target.texture.mipmapsAutoUpdate = false;
  let size = layered ? 1 : Math.max(4, Math.ceil(total / 48));
  for (let done = 0; done < total; ) {
    const count = Math.min(size, total - done);
    const started = performance.now();
    // The caller's own drawing may run between two pieces, so the state is put back every time.
    const outer = renderer.getRenderTarget();
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    if (done + count === total) target.texture.mipmapsAutoUpdate = true;
    if (layered) {
      for (let i = done; i < done + count; i++) {
        slice?.(i);
        renderer.setRenderTarget(target, i);
        renderer.render(mesh, camera);
      }
    } else {
      target.scissorTest = true;
      target.scissor.set(0, done, target.width, count);
      renderer.setRenderTarget(target);
      renderer.render(mesh, camera);
    }
    renderer.setRenderTarget(outer);
    renderer.autoClear = autoClear;
    done += count;
    // Behind the menu every piece has a picture to itself. Its own time cannot be told apart from that of the picture then.
    const quiet = isQuiet();
    await (quiet ? nextPicture() : gpuDone(gl));
    const spent = Math.max(0.5, performance.now() - started);
    size = quiet ? Math.max(Math.ceil(total / 64), Math.round(size * (spent > LATE ? 0.5 : 1.5))) : Math.max(1, Math.round(size * Math.min(2, budgetMs / spent)));
  }
  target.scissorTest = false;
  target.scissor.set(0, 0, target.width, target.height);
  mesh.geometry.dispose();
  disposeLater([material]);
}
