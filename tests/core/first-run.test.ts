import { describe, expect, it } from 'vitest';
import { FirstRun } from '../../src/core/FirstRun';
import type { GameEventMap } from '../../src/core/types';

function visit(canLike = true) {
  const told: string[] = [];
  let likes = 0;
  const first = new FirstRun({
    step: (number, name) => void told.push(`${number} ${name}`),
    note: (what) => void told.push(what),
    like: canLike ? () => void likes++ : null,
  });
  const drive = (): void => {
    for (const value of [3, 2, 1, 0] as const) first.onEvent('countdown', { value });
    for (let i = 0; i < 3; i++) first.onEvent('snow:pile', {} as GameEventMap['snow:pile']);
    first.onEvent('snow:avalanche', { phase: 'start', gap: 90, points: 0 });
    first.onEvent('snow:avalanche', { phase: 'escaped', gap: 30, points: 500 });
  };
  return { first, told, drive, likes: () => likes };
}

describe('the way of a newcomer', () => {
  it('is told step by step, every step once', () => {
    const { first, told, drive } = visit();
    first.reach('menu');
    first.reach('race_pressed');
    drive();
    first.finish(true, false);
    first.reach('menu');
    first.reach('race_pressed');
    drive();
    first.finish(false, true);
    drive();
    expect(told).toEqual(['1 menu', '2 race_pressed', '3 driving', '4 first_heap', '5 avalanche', '6 finish', 'tutorial_complete', '7 second_run']);
  });

  it('is no second run when the first was not driven to its end', () => {
    const { told, drive } = visit();
    drive();
    drive();
    expect(told).toEqual(['3 driving', '4 first_heap', '5 avalanche']);
  });

  it('ends the tutorial only for somebody who has never driven here', () => {
    const { first, told } = visit();
    first.finish(false, true);
    expect(told).toEqual(['6 finish']);
  });
});

describe('the moment to ask for a like', () => {
  it('comes after the second run, and only with a medal', () => {
    const { first } = visit();
    expect([first.finish(true, true), first.finish(false, false), first.finish(false, true)]).toEqual([false, false, true]);
  });

  it('comes once, whatever the answer', () => {
    const { first, likes } = visit();
    first.finish(true, true);
    expect(first.finish(false, true)).toBe(true);
    first.askForLike();
    first.askForLike();
    expect(first.finish(false, true)).toBe(false);
    expect(likes()).toBe(1);
  });

  it('never comes where nobody can like a game', () => {
    const { first } = visit(false);
    first.finish(true, true);
    expect(first.finish(false, true)).toBe(false);
  });
});
