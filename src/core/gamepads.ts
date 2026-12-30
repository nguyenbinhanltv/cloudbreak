const NONE: readonly (Gamepad | null)[] = [];

/** The connected gamepads. A page inside a frame may be forbidden to ask, which must not stop keyboard and touch. */
export function gamepads(): readonly (Gamepad | null)[] {
  try {
    return navigator.getGamepads?.() ?? NONE;
  } catch {
    return NONE;
  }
}
