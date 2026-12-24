import { de as germanDates } from 'date-fns/locale/de';
import type { Locale } from 'date-fns';
import { de } from './de';
import { en, type Messages } from './en';

export type { Messages };

export type Language = 'en' | 'de';

/*
 * One language per installation, set with LANGUAGE in the runtime config.
 * `t`, `language` and `dateLocale` are live bindings: main.tsx sets them once,
 * before the first render. Read them inside functions and components, never in
 * a constant at the top of a module, because that runs before the config is loaded.
 */
export let language: Language = 'en';
export let t: Messages = en;
/** For date-fns. undefined: its own default, English. */
export let dateLocale: Locale | undefined;

/** Linux desktops set LANGUAGE to things like "de_DE:de" or "en_US:en". */
export const setLanguage = (value?: string) => {
  language = /^de/i.test(value?.trim() ?? '') ? 'de' : 'en';
  t = language === 'de' ? de : en;
  dateLocale = language === 'de' ? germanDates : undefined;
  document.documentElement.lang = language;
  document.title = t.app.title;
};

export const formatNumber = (value: number) => value.toLocaleString(language);
