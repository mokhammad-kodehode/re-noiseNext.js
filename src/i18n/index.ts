import { getLocales } from 'expo-localization';

import { en, type Strings } from './en';
import { ru } from './ru';

export type { Strings };

const dictionaries = { en, ru } satisfies Record<string, Strings>;
export type Locale = keyof typeof dictionaries;

function detectLocale(): Locale {
  try {
    const code = getLocales()[0]?.languageCode;
    return code === 'ru' ? 'ru' : 'en';
  } catch {
    return 'en';
  }
}

/** Read once at startup: the app restarts when the system language changes. */
export const locale: Locale = detectLocale();
export const t: Strings = dictionaries[locale];

export function greetingFor(date: Date, strings: Strings = t): string {
  const hour = date.getHours();
  if (hour >= 5 && hour < 12) return strings.greeting.morning;
  if (hour >= 12 && hour < 18) return strings.greeting.afternoon;
  if (hour >= 18 && hour < 23) return strings.greeting.evening;
  return strings.greeting.night;
}
