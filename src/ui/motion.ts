/** Whether the player wants a calm picture: his own setting, or while he has none that of the operating system. Kept up to date by UIManager. */
export const motion = { reduced: false };

const EASE = 'cubic-bezier(.2,.7,.2,1)';

/** One-shot animations. With reduced motion only the fades are left. Holds nothing afterwards: what stays on screen is always what the style sheet says. */
export function play(el: Element, frames: Keyframe[], duration: number, easing = EASE): Animation {
  const list = motion.reduced ? frames.map((f) => ({ opacity: f.opacity ?? 1, offset: f.offset ?? null })) : frames;
  return el.animate(list, { duration: motion.reduced ? Math.min(duration, 160) : duration, easing });
}
