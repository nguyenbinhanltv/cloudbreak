import type { MuralLook } from '../plans/road';
import { num, vec3 } from './glsl';

/** Fields of the ribbed wall (`RIBS` in highWalls.ts): metres from one to the next, and where the middle of the first lies. */
const FIELD = { pitch: 4, middle: 2.21 };

/**
 * A painted wall: whitewash, three rows of scalloped waves along the foot, and in every field a boat with eyes on its bow, a fish,
 * a sun or nothing. All of it is drawn from distances, so it stays sharp up close and melts into bands of colour far away.
 * Runs inside the fragment shader of the retaining wall; `vMetres` = metres along the road and up the wall, alpha 1 = a field.
 */
export const muralFragment = (look: MuralLook): string => /* glsl */ `
{
  float mx = vMetres.x;
  float my = vMetres.y - 0.15;
  float mf = max(max(fwidth(mx), fwidth(my)), 0.004);
  vec3 art = ${vec3(look.ground)};
  if (vColor.a > 0.5) {
    float cell = floor(mx / ${num(FIELD.pitch)});
    float dice = fract(sin(cell * 91.7 + 4.3) * 43758.5453);
    vec2 q = vec2(mx - cell * ${num(FIELD.pitch)} - ${num(FIELD.middle)}, my);
    // The figure, behind the first wave.
    if (dice < 0.42) {
      vec2 b = q - vec2(0.0, 1.62);
      // Low at the stern, a long rising bow.
      float bow = b.x + 0.35;
      float sheer = 0.36 + 0.13 * bow * bow + 0.05 * b.x;
      float keel = -0.35 + 0.3 * b.x * b.x * b.x * b.x;
      float hull = smoothstep(-mf, mf, sheer - b.y) * smoothstep(-mf, mf, b.y - keel);
      vec2 c = abs(b - vec2(-0.42, 0.72)) - vec2(0.36, 0.36);
      float cabin = 1.0 - smoothstep(-mf, mf, max(c.x, c.y));
      vec2 w = abs(b - vec2(-0.42, 0.82)) - vec2(0.24, 0.12);
      art = mix(art, vec3(0.86, 0.6, 0.16), cabin);
      art = mix(art, ${vec3(look.waves[2])}, cabin * (1.0 - smoothstep(-mf, mf, max(w.x, w.y))));
      float mast = (1.0 - smoothstep(0.0, 0.03 + mf, abs(b.x - 0.32))) * step(sheer, b.y) * step(b.y, 1.45);
      art = mix(art, vec3(0.2, 0.12, 0.07), mast);
      vec3 paint = dice < 0.21 ? ${vec3(look.waves[2])} : vec3(0.05, 0.3, 0.2);
      paint = mix(paint, ${vec3(look.accent)}, smoothstep(-mf, mf, b.y - sheer + 0.11));
      float eye = length((b - vec2(0.86, 0.26)) * vec2(1.0, 1.5));
      paint = mix(paint, vec3(0.9), 1.0 - smoothstep(0.15 - mf, 0.15 + mf, eye));
      paint = mix(paint, vec3(0.02), 1.0 - smoothstep(0.075 - mf, 0.075 + mf, eye));
      art = mix(art, paint, hull);
    } else if (dice < 0.78) {
      vec2 b = q - vec2(0.1, 2.28 + 0.5 * (dice - 0.6));
      float body = length(b * vec2(0.42, 1.0)) - 0.38 + 0.05 * b.x;
      float tail = max(abs(b.y) - 0.42 * (-b.x - 0.72) * 1.35, max(b.x + 0.72, -b.x - 1.3));
      float fish = 1.0 - smoothstep(-mf, mf, min(body, tail));
      vec3 scale = dice < 0.6 ? ${vec3(look.accent)} : vec3(0.88, 0.5, 0.06);
      scale = mix(scale, vec3(0.92, 0.88, 0.78), smoothstep(0.35, 0.5, abs(fract(b.x * 1.9) - 0.5) + 0.12) * step(b.x, 0.35));
      float eye = length(b - vec2(0.55, 0.08));
      scale = mix(scale, vec3(0.92), 1.0 - smoothstep(0.1 - mf, 0.1 + mf, eye));
      scale = mix(scale, vec3(0.02), 1.0 - smoothstep(0.05 - mf, 0.05 + mf, eye));
      art = mix(art, scale, fish);
    } else if (dice < 0.9) {
      float r = length(q - vec2(0.0, 2.3));
      art = mix(art, ${vec3(look.accent)}, 1.0 - smoothstep(0.52 - mf, 0.52 + mf, r));
      art = mix(art, vec3(0.88, 0.5, 0.06), (1.0 - smoothstep(0.06, 0.06 + mf, abs(r - 0.72))) * 0.9);
    }
    // Waves like fish scales, each row in front of the one behind it, with two echoes of its crest.
    for (int i = 0; i < 3; i++) {
      float k = float(i);
      float crest = 1.42 - 0.44 * k + (0.4 - 0.05 * k) * abs(sin(3.14159 * (mx / (1.35 + 0.2 * k) + 0.37 * k)));
      vec3 water = i == 0 ? ${vec3(look.waves[0])} : i == 1 ? ${vec3(look.waves[1])} : ${vec3(look.waves[2])};
      float below = crest - my;
      float line = 1.0 - smoothstep(0.026, 0.026 + mf, min(abs(below - 0.03), min(abs(below - 0.15), abs(below - 0.27))));
      art = mix(art, mix(water, vec3(0.88, 0.9, 0.88), line * (1.0 - 0.6 * smoothstep(0.03, 0.12, mf))), smoothstep(-mf, mf, below));
    }
  }
  // Sun and salt have bleached it, and here and there it has come off with the plaster.
  float flake = smoothstep(0.3, 0.4, sideF.g * 0.55 + sideN.b * 0.3 + sideOrm.b * 0.2);
  diffuseColor.rgb = mix(diffuseColor.rgb, art * mix(0.7, 1.0, dot(vColor.rgb, vec3(0.333))) * (0.86 + 0.22 * sideN.g), flake * ${num(look.cover ?? 0.92)});
}
`;
