const printed = new Map<string, string>();

/**
 * The game reads keys by their place on the keyboard, so W A S D are Z Q S D on a French one. Chrome and Edge tell what is
 * printed on them; elsewhere the names of an English keyboard stand in the settings, and the hints name the arrow keys.
 */
export async function readKeyboard(): Promise<void> {
  const { keyboard } = navigator as { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } };
  try {
    for (const [code, label] of (await keyboard?.getLayoutMap?.()) ?? []) {
      if (code.startsWith('Key') && /^[a-z]$/i.test(label)) printed.set(code.slice(3), label.toUpperCase());
    }
  } catch {
    // Not allowed inside a frame.
  }
}

/** The keys worth showing in a short hint: letters where they are certain, otherwise the arrows, which are right everywhere. */
export function shortKeys(keys: readonly string[]): readonly string[] {
  const some = keys.filter((key) => /[←↑→↓]/.test(key) === !printed.size);
  return some.length ? some : keys;
}

/** What stands on the key that has this letter on an English keyboard. */
export const keyName = (letter: string): string => printed.get(letter) ?? letter;
