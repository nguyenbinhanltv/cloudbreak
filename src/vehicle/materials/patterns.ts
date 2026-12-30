import { DataArrayTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, RepeatWrapping, UnsignedByteType } from 'three';

/**
 * Small surface patterns of the car, one per layer of a single array texture, so that a whole car needs one material.
 * RG = slope of the relief, B = brightness, A = roughness factor.
 */
export const PATTERN = { none: -1, carbon: 0, mesh: 1, tyre: 2, disc: 3, plate: 4, flake: 5 } as const;
const LAYERS = 6;

export const PLATE_TEXT = 'XÉ MÂY';
/** Width by height of the lettering area on the number plate. */
const PLATE_ASPECT = 0.344 / 0.066;

interface Texel {
  height: number;
  bright: number;
  rough: number;
}

type Painter = (u: number, v: number, out: Texel) => void;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** 2/2 twill: every tow passes over two others, each row shifted by one. The tile holds 8 by 4 tows. */
const carbon: Painter = (u, v, out) => {
  const x = u * 8, y = v * 4;
  const i = Math.floor(x), j = Math.floor(y);
  const fx = x - i, fy = y - j;
  const phase = (((i + j) % 4) + 4) % 4;
  const warp = phase < 2;
  // Position along the visible stretch of the tow (0..1) and across it (-1..1).
  const along = ((warp ? fy : fx) + (phase & 1)) / 2;
  const across = (warp ? fx : fy) * 2 - 1;
  out.height = Math.sqrt(Math.max(0, 1 - across * across * 0.92)) * 0.75 + Math.sin(Math.PI * along) * 0.55;
  out.bright = (warp ? 1 : 0.7) * (1 - 0.55 * smooth(0.8, 1, Math.abs(across)));
  out.rough = warp ? 0.9 : 1;
};

/** Hexagonal wire mesh, 8 by 4 cells. */
const mesh: Painter = (u, v, out) => {
  const w = Math.sqrt(3);
  const x = u * 8 * w, y = v * 6;
  let d1 = Infinity, d2 = Infinity, x1 = 0, y1 = 0, x2 = 0, y2 = 0;
  const row = Math.round(y / 1.5);
  for (let r = row - 1; r <= row + 1; r++) {
    const shift = r & 1 ? w / 2 : 0;
    const column = Math.round((x - shift) / w);
    for (let c = column - 1; c <= column + 1; c++) {
      const cx = c * w + shift, cy = r * 1.5;
      const d = (x - cx) ** 2 + (y - cy) ** 2;
      if (d < d1) [d2, x2, y2, d1, x1, y1] = [d1, x1, y1, d, cx, cy];
      else if (d < d2) [d2, x2, y2] = [d, cx, cy];
    }
  }
  const len = Math.hypot(x2 - x1, y2 - y1);
  const edge = ((x1 + x2) / 2 - x) * ((x2 - x1) / len) + ((y1 + y2) / 2 - y) * ((y2 - y1) / len);
  out.height = 3 * (1 - smooth(0.02, 0.21, edge));
  out.bright = 1 - smooth(0.13, 0.2, edge);
  out.rough = 1;
};

const disc: Painter = (u, v, out) => {
  let hole = 0;
  // Three rows of drillings that follow a spiral.
  for (const [cu, cv] of [[0.2, 0.2], [0.5, 0.52], [0.8, 0.82]] as const) {
    const du = Math.abs(u - cu), dv = v - cv;
    hole = Math.max(hole, 1 - smooth(0.036, 0.052, Math.hypot(du * 0.96, dv)));
  }
  out.height = -4 * hole;
  out.bright = (1 - 0.93 * hole) * (0.93 + 0.07 * Math.sin(v * 160));
  out.rough = 1 + hole;
};

/**
 * Rows 0..0.5 hold a side wall from the bead to the shoulder, rows 0.5..1 the tread from one shoulder to the other.
 * The tile covers a third of the circumference.
 */
function tyre(letters: (u: number, v: number) => number): Painter {
  return (u, v, out) => {
    if (v < 0.5) {
      const k = v / 0.48;
      const text = letters(u, k);
      const rings = 0.35 * smooth(0.42, 0.5, Math.abs((((k - 0.12) * 40) % 1) - 0.5)) * (k > 0.12 && k < 0.24 ? 1 : 0);
      const ribs = k > 0.86 ? 0.5 * smooth(0.2, 0.3, Math.abs(((u * 90) % 1) - 0.5)) : 0;
      out.height = text * 1.6 + rings + ribs;
      out.bright = 1 + text * 0.55;
      out.rough = 1 - text * 0.12;
      return;
    }
    // Sipes: slanted cuts that lean the same way on both halves, as on a directional tyre.
    const x = (v - 0.75) * 4;
    const side = Math.abs(x);
    const lean = u * 26 + side * 0.9;
    const cut = 1 - smooth(0.055, 0.1, Math.abs((lean % 1) - 0.5));
    const zone = smooth(0.14, 0.2, side) * (1 - 0.6 * smooth(0.55, 0.62, side) * (1 - smooth(0.66, 0.72, side)));
    const groove = cut * zone;
    out.height = -2.2 * groove;
    out.bright = 1 - 0.6 * groove;
    out.rough = 1;
  };
}

/** Raised lettering of the side wall, mirrored where needed so that it reads from outside. */
function letterMask(width: number, height: number, font: string): (u: number, v: number) => number {
  const { ctx } = canvas2d(width, height);
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // The wall is about 65 mm high and the tile 720 mm long.
  ctx.save();
  ctx.translate(width * 0.5, height * 0.5);
  ctx.scale(-(width / 720), -(height / 65));
  ctx.font = `800 24px ${font}`;
  spaced(ctx, 'CLOUDBREAK', -168, 0, 8);
  ctx.font = `700 17px ${font}`;
  spaced(ctx, 'HẢI VÂN GT  R20', 150, 1, 4);
  ctx.restore();
  const data = ctx.getImageData(0, 0, width, height).data;
  return (u, v) => {
    const x = Math.min(width - 1, Math.max(0, Math.floor(u * width)));
    const y = Math.min(height - 1, Math.max(0, Math.floor(v * height)));
    return data[(y * width + x) * 4 + 3] / 255;
  };
}

function plate(width: number, height: number, font: string): Painter {
  const { ctx } = canvas2d(width, height);
  const w = width, h = width / PLATE_ASPECT;
  ctx.scale(1, height / h);
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = ctx.fillStyle = '#0b0b0c';
  ctx.lineWidth = h * 0.045;
  ctx.beginPath();
  ctx.roundRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86, h * 0.13);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `800 ${h * 0.62}px ${font}`;
  spaced(ctx, PLATE_TEXT, w / 2, h * 0.79, h * 0.055, w * 0.9);
  const data = ctx.getImageData(0, 0, width, height).data;
  return (u, v, out) => {
    const x = Math.min(width - 1, Math.floor(u * width));
    const y = Math.min(height - 1, Math.floor(v * height));
    const white = data[(y * width + x) * 4] / 255;
    out.height = (1 - white) * 1.5;
    out.bright = 0.03 + 0.97 * white;
    out.rough = 1;
  };
}

function canvas2d(width: number, height: number): { ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return { ctx: canvas.getContext('2d', { willReadFrequently: true })! };
}

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number, limit = Infinity): void {
  ctx.letterSpacing = `${gap}px`;
  const wide = ctx.measureText(text).width;
  const fit = Math.min(1, limit / wide);
  ctx.save();
  ctx.translate(x + (gap / 2) * fit, y);
  ctx.scale(fit, 1);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

let shared: { size: number; texture: DataArrayTexture } | null = null;

/** The patterns are drawn once per session. `font` must already be loaded. */
export function patternTexture(width: 512 | 1024, anisotropy: number, font: string): DataArrayTexture {
  if (shared?.size === width) return shared.texture;
  shared?.texture.dispose();
  const height = width / 2;
  const data = new Uint8Array(width * height * 4 * LAYERS);
  const painters: Painter[] = [carbon, mesh, tyre(letterMask(width, height / 2, font)), disc, plate(width, height, font)];
  const relief = new Float32Array(width * height);
  const texel: Texel = { height: 0, bright: 1, rough: 1 };
  const slope = width / 256;
  painters.forEach((paint, layer) => {
    const base = layer * width * height * 4;
    for (let y = 0, k = 0; y < height; y++) {
      for (let x = 0; x < width; x++, k++) {
        paint((x + 0.5) / width, (y + 0.5) / height, texel);
        relief[k] = texel.height;
        data[base + k * 4 + 2] = Math.min(255, texel.bright * 160);
        data[base + k * 4 + 3] = Math.min(255, texel.rough * 128);
      }
    }
    for (let y = 0, k = 0; y < height; y++) {
      const up = ((y + 1) % height) * width, down = ((y + height - 1) % height) * width;
      for (let x = 0; x < width; x++, k++) {
        const dx = relief[y * width + ((x + 1) % width)] - relief[y * width + ((x + width - 1) % width)];
        const dy = relief[up + x] - relief[down + x];
        data[base + k * 4] = 128 - Math.max(-127, Math.min(127, dx * slope * 127));
        data[base + k * 4 + 1] = 128 - Math.max(-127, Math.min(127, dy * slope * 127));
      }
    }
  });
  // Metal flakes: a random tilt per texel and how brightly it sparkles.
  let seed = 9176;
  const random = (): number => (seed = (Math.imul(seed, 48271) >>> 0) % 2147483647) / 2147483647;
  for (let k = PATTERN.flake * width * height * 4; k < data.length; k++) data[k] = random() * 255;

  const texture = new DataArrayTexture(data, width, height, LAYERS);
  texture.format = RGBAFormat;
  texture.type = UnsignedByteType;
  texture.colorSpace = NoColorSpace;
  texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.needsUpdate = true;
  shared = { size: width, texture };
  return texture;
}
