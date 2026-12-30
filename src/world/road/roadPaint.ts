import { BufferAttribute, BufferGeometry, CanvasTexture, Mesh, MeshStandardMaterial, SRGBColorSpace } from 'three';
import type { BendDef } from '../../tracks/types';
import type { LineLook } from '../plans/road';
import type { RoadPath } from '../RoadPath';
import { num } from './glsl';
import { getNoiseTexture } from './noise';

type Rect = readonly [u0: number, v0: number, u1: number, v1: number];
type Rgb = readonly [number, number, number];

const WHITE: Rgb = [0.7, 0.69, 0.64];
const YELLOW: Rgb = [0.74, 0.42, 0.045];
const AMBER: Rgb = [0.82, 0.36, 0.03];
const BLACK: Rgb = [0.02, 0.02, 0.022];

/** Cells of the paint atlas, in pixels of a 1024 px square. */
const SIZE = 1024;
const cell = (x: number, y: number, w: number, h: number): Rect => [x / SIZE, 1 - (y + h) / SIZE, (x + w) / SIZE, 1 - y / SIZE];
const SOLID = cell(940, 940, 40, 40);
const SLOW = cell(0, 0, 640, 512);
const AHEAD = cell(660, 0, 160, 512);
const TURN = cell(20, 520, 260, 500);

function drawAtlas(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SIZE;
  const g = canvas.getContext('2d')!;
  // White everywhere, shapes only in alpha: mip levels then never pick up a dark rim.
  g.fillStyle = '#fff';
  g.fillRect(920, 920, 104, 104);
  g.save();
  g.translate(320, 300);
  g.scale(1, 1.72);
  g.font = '700 176px "Arial Narrow", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = 'CHẬM';
  g.scale(Math.min(1.25, 610 / g.measureText(text).width), 1);
  g.fillText(text, 0, 0);
  g.restore();
  // Straight arrow.
  g.beginPath();
  g.moveTo(740, 12);
  g.lineTo(812, 214);
  g.lineTo(762, 214);
  g.lineTo(762, 500);
  g.lineTo(718, 500);
  g.lineTo(718, 214);
  g.lineTo(668, 214);
  g.closePath();
  g.fill();
  // Arrow bending left; mirrored for right-hand bends.
  g.lineWidth = 44;
  g.lineCap = 'butt';
  g.strokeStyle = '#fff';
  g.beginPath();
  g.moveTo(226, 1008);
  g.lineTo(226, 820);
  g.quadraticCurveTo(226, 690, 128, 668);
  g.stroke();
  g.beginPath();
  g.moveTo(28, 650);
  g.lineTo(146, 548);
  g.lineTo(134, 768);
  g.closePath();
  g.fill();
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Everything painted on the asphalt that is not a lane line: start grid, finish band, warnings, arrows, the ramp lane. */
export function buildRoadPaint(path: RoadPath, look: LineLook = {}): Mesh<BufferGeometry, MeshStandardMaterial> {
  const { wear = 0.5, centre } = look;
  const tightestOf = (b: BendDef): number => Math.min(b.radius, b.radiusEnd ?? b.radius);
  const slow = look.slow ?? [...path.def.bends].sort((a, b) => tightestOf(a) - tightestOf(b)).slice(0, 1).map((b) => b.from);
  const warning = centre === null || centre?.colour === 'white' ? WHITE : YELLOW;
  const pos: number[] = [];
  const nor: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const p = { x: 0, y: 0, z: 0 };
  const { snowy } = path;

  /** A patch between two stations and two offsets, laid on the surface metre by metre. */
  const patch = (s0: number, s1: number, d0: number, d1: number, rect: Rect, color: Rgb, flip = false): void => {
    const rows = Math.max(1, Math.ceil((s1 - s0) / 1));
    const base = pos.length / 3;
    for (let r = 0; r <= rows; r++) {
      const t = r / rows;
      const s = s0 + (s1 - s0) * t;
      const slope = path.lookup(path.grade, s);
      const h = path.lookup(path.heading, s);
      for (const side of [0, 1]) {
        path.toWorld(s, side ? d1 : d0, p);
        pos.push(p.x, p.y + 0.008 + path.rampHeight(s, side ? d1 : d0), p.z);
        nor.push(Math.sin(h) * slope, 1, Math.cos(h) * slope);
        const across = flip ? 1 - side : side;
        uv.push(rect[0] + (rect[2] - rect[0]) * across, rect[1] + (rect[3] - rect[1]) * t);
        col.push(color[0], color[1], color[2]);
        // Hidden by snow, but for the way to the ramp: somebody has swept that.
        if (snowy) col.push(1 - (color === AMBER ? 0.4 : 0.92) * Math.min(1, Math.max(0, path.lookup(path.snow, s) / 0.35 - 0.3)));
      }
      if (r < rows) {
        const a = base + r * 2;
        idx.push(a, a + 1, a + 3, a, a + 3, a + 2);
      }
    }
  };
  const across = (s: number, length: number, color: Rgb): void =>
    patch(s, s + length, -path.lookup(path.halfLeft, s) + 0.45, path.lookup(path.halfRight, s) - 0.45, SOLID, color);

  // Start grid: a bracket for each of eight cars, and the line itself.
  for (let slot = 0; slot < 8; slot++) {
    const s = -5.5 - slot * 7.5 + 2.75;
    const d = slot % 2 ? 2.9 : -2.9;
    patch(s, s + 0.14, d - 1.25, d + 1.25, SOLID, WHITE);
    patch(s - 0.9, s, d - 1.25, d - 1.11, SOLID, WHITE);
    patch(s - 0.9, s, d + 1.11, d + 1.25, SOLID, WHITE);
  }
  across(-0.25, 0.5, WHITE);
  // Finish: two rows of squares.
  const { length } = path.def;
  const from = -path.lookup(path.halfLeft, length) + 0.4;
  const to = path.lookup(path.halfRight, length) - 0.4;
  const squares = Math.round((to - from) / 0.72);
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < squares; i++) {
      const w = (to - from) / squares;
      patch(length + (row - 1.5) * 0.72, length + (row - 0.5) * 0.72, from + i * w, from + (i + 1) * w, SOLID, (i + row) % 2 ? WHITE : BLACK);
    }
  }

  // Rumble bars, the word "chậm" and arrows ahead of the tight bends, as on the real pass.
  const bars = (s: number, count = 5): void => {
    for (let i = 0; i < count; i++) across(s + i * 0.62, 0.24, warning);
  };
  for (const bend of path.def.bends) {
    const tightest = tightestOf(bend);
    if (tightest > 100) continue;
    const hard = tightest < 60;
    const lane = path.lookup(path.halfRight, bend.from) * 0.5;
    if (slow.includes(bend.from)) {
      patch(bend.from - 128, bend.from - 121.500, lane - 1.55, lane + 1.55, SLOW, WHITE);
      bars(bend.from - 104);
    }
    bars(bend.from - 70);
    bars(bend.from - 46);
    for (const back of hard ? [30, 14] : [24]) {
      patch(bend.from - back, bend.from - back + 5.2, lane - 0.95, lane + 0.95, TURN, WHITE, bend.dir === 'R');
    }
  }

  // The ramp has its own lane, so that the choice is clear long before the lip.
  for (const ramp of path.def.ramps) {
    for (let s = ramp.from - 118; s < ramp.from - 4; s += 7) {
      const right = Math.min(ramp.dMax + 0.44, path.lookup(path.halfRight, s) - 0.8);
      patch(s, s + 3.4, ramp.dMin - 0.62, ramp.dMin - 0.44, SOLID, AMBER);
      patch(s, s + 3.4, right, right + 0.18, SOLID, AMBER);
    }
    const middle = (ramp.dMin + ramp.dMax) / 2;
    for (const back of [96, 66, 38, 14]) patch(ramp.from - back, ramp.from - back + 7, middle - 0.85, middle + 0.85, AHEAD, AMBER);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geometry.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(col), snowy ? 4 : 3));
  geometry.setIndex(idx);

  const material = new MeshStandardMaterial({
    map: drawAtlas(), vertexColors: true, roughness: 0.5, transparent: true, depthWrite: false, polygonOffset: true,
    polygonOffsetFactor: -3, polygonOffsetUnits: -6,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNoise = { value: getNoiseTexture() };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vPaint;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvPaint = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n#define SNOW_OWN\nvarying vec3 vPaint;\nuniform sampler2D uNoise;')
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
#include <map_fragment>
// Worn by traffic: thin patches, chips down to the stones, tyre grime.
float wearA = texture2D(uNoise, vPaint.xz / 5.3).r;
float wearB = texture2D(uNoise, vPaint.zx / 0.83).g;
float kept = smoothstep(${num(0.26 + (wear - 0.5) * 0.4)}, ${num(0.5 + (wear - 0.5) * 0.4)}, wearA * 0.62 + wearB * 0.5);
diffuseColor.a *= mix(${num(0.68 * (1 - wear))}, 0.95, kept);
diffuseColor.rgb *= mix(0.62, 1.0, texture2D(uNoise, vPaint.xz / 2.1).b);`,
      );
  };
  const mesh = new Mesh(geometry, material);
  mesh.name = 'RoadPaint';
  mesh.receiveShadow = true;
  mesh.renderOrder = 1;
  return mesh;
}
