export type Language = 'en' | 'de';

/** LANGUAGE is also a system variable with values like "de_DE:en", so only the start counts. */
export const parseLanguage = (value?: string): Language => (/^de/i.test(value?.trim() ?? '') ? 'de' : 'en');

/** For prompts: the language Mistral writes its reasons in. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', de: 'German' };
