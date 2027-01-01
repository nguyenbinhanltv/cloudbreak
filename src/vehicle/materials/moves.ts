import { Matrix4, Quaternion, Vector3, type Material } from 'three';
import type { Move } from '../../config/VehicleConfig';

/**
 * Parts that move on a car: a wing, flaps, scales. They are drawn together with the body they sit on, and the vertex shader
 * puts them where they are. A vertex names its part in the upper bits of `aInfo.x`, above the look or the lamp.
 */
export const MOVE_BITS = 32;
/** A car has at most so many, each half of a pair counts. */
export const MOVE_COUNT = 7;

export interface Hinge {
  /** What drives it; null for a pair's fellow that has the other sign. */
  move: Move;
  at: Vector3;
  /** -1 for the left half of a pair, whose axis is mirrored. */
  side: 1 | -1;
}

/** 0..1 each, except `steer`: -1..1. */
export interface Drives {
  brake: number;
  boost: number;
  speed: number;
  steer: number;
}

const axis = new Vector3();
const shift = new Vector3();
const turn = new Quaternion();
const back = new Matrix4();

/** Share of its way a part has made that starts `late`, easing in and out. */
export function along(drive: number, late = 0, span = 1 - late): number {
  const t = Math.min(1, Math.max(0, (drive - late) / span));
  return t * t * (3 - 2 * t);
}

/** Fills the matrices for one picture. */
export function moveParts(hinges: readonly Hinge[], drives: Drives, out: readonly Matrix4[]): void {
  hinges.forEach(({ move, at, side }, i) => {
    const drive = drives[move.by];
    // A part with a delay has a gentle start of its own; what follows the drive as it is keeps its exact course.
    const share = move.late === undefined ? drive : along(drive, move.late, move.span);
    const [x, y, z] = move.axis ?? [1, 0, 0];
    turn.setFromAxisAngle(axis.set(x, y * side, z * side).normalize(), (move.tilt ?? 0) * share);
    const [sx, sy, sz] = move.rise ?? [0, 0, 0];
    shift.set(sx * side, sy, sz).multiplyScalar(share).add(at);
    out[i].makeRotationFromQuaternion(turn).setPosition(shift).multiply(back.makeTranslation(-at.x, -at.y, -at.z));
  });
}

export const MOVE_PARS = /* glsl */ `
uniform mat4 uMoves[ ${MOVE_COUNT} ];
`;
/** Before the normal is used. */
export const MOVE_NORMAL = /* glsl */ `
int movedBy = int( aInfo.x ) / ${MOVE_BITS};
if ( movedBy > 0 ) objectNormal = mat3( uMoves[ movedBy - 1 ] ) * objectNormal;
`;
/** After everything else has changed the position. */
export const MOVE_POSITION = /* glsl */ `
if ( movedBy > 0 ) transformed = ( uMoves[ movedBy - 1 ] * vec4( transformed, 1.0 ) ).xyz;
`;

/** Lets the parts of a car move in one of its materials. */
export function hinged(material: Material, moves: { value: Matrix4[] }): void {
  const { onBeforeCompile } = material;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    onBeforeCompile.call(material, shader, renderer);
    shader.uniforms.uMoves = moves;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n${MOVE_PARS}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${MOVE_NORMAL}`)
      .replace('#include <project_vertex>', `${MOVE_POSITION}\n#include <project_vertex>`);
  };
  material.customProgramCacheKey = () => `${key}-moves`;
}
