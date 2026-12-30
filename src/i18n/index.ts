import { en, type Messages } from './en';
import { vi } from './vi';

export type Language = 'en' | 'vi';

const PACKS: Record<Language, Messages> = { en, vi };
export const DEFAULT_LANGUAGE: Language = 'en';

/** Each language under its own name, so that players find theirs whatever is set. */
export const LANGUAGES: readonly { value: Language; label: string }[] = [
  { value: 'en', label: 'English' },
  { value: 'vi', label: 'Tiếng Việt' },
];

/** A text that belongs to a piece of data (a track, a paint) and is written next to it. */
export interface LocalText {
  en: string;
  vi: string;
}

export let language: Language = DEFAULT_LANGUAGE;

/** The texts of the current language. Read it when a text is shown, never at module level: it changes while the game runs. */
export let t: Messages = PACKS[language];

/** Changes the language. Unknown values, from an old or edited save, give the default. */
export function setLanguage(value: string): Language {
  language = Object.hasOwn(PACKS, value) ? (value as Language) : DEFAULT_LANGUAGE;
  t = PACKS[language];
  return language;
}

export const say = (text: LocalText): string => text[language];

/** Marks of the number style: 1,234.5 in English, 1.234,5 in Vietnamese. */
export const numberMarks = (): { group: string; decimal: string } => (language === 'vi' ? { group: '.', decimal: ',' } : { group: ',', decimal: '.' });
