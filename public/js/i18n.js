/**
 * Interface languages. All UI strings live in public/i18n/<lang>.json.
 */

export const LANGUAGES = ['en', 'fa', 'de'];
export const DEFAULT_LANGUAGE = 'en';

/** Native names, so the switcher reads correctly before a bundle is loaded. */
const NATIVE_NAMES = { en: 'English', fa: 'فارسی', de: 'Deutsch' };
const DIRECTIONS = { en: 'ltr', fa: 'rtl', de: 'ltr' };

const bundles = new Map();
let current = DEFAULT_LANGUAGE;

export async function loadLanguage(lang) {
  const code = LANGUAGES.includes(lang) ? lang : DEFAULT_LANGUAGE;
  if (!bundles.has(code)) {
    const res = await fetch(`/i18n/${code}.json`, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Could not load language ${code}`);
    bundles.set(code, await res.json());
  }
  current = code;
  return bundles.get(code);
}

export function currentLanguage() {
  return current;
}

export function direction(lang = current) {
  return bundles.get(lang)?.meta?.dir ?? DIRECTIONS[lang] ?? 'ltr';
}

export function isRtl(lang = current) {
  return direction(lang) === 'rtl';
}

export function languageName(lang) {
  return bundles.get(lang)?.meta?.name ?? NATIVE_NAMES[lang] ?? lang;
}

/** The locale tag used for dates and numbers. */
export function locale(lang = current) {
  return { en: 'en-GB', fa: 'fa-IR', de: 'de-DE' }[lang] ?? 'en';
}

/**
 * Looks up a dotted key, with `{placeholder}` interpolation.
 * Falls back to English, then to the key itself, so a missing string is visible
 * but never breaks the page.
 *
 * @param {string} key e.g. 'lessons.lesson'
 * @param {Record<string, string|number>} [vars]
 */
export function t(key, vars) {
  const raw = lookup(bundles.get(current), key) ?? lookup(bundles.get(DEFAULT_LANGUAGE), key) ?? key;
  if (!vars) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, name) => (name in vars ? String(vars[name]) : `{${name}}`));
}

function lookup(bundle, key) {
  if (!bundle) return null;
  let node = bundle;
  for (const part of key.split('.')) {
    if (node === null || typeof node !== 'object' || !(part in node)) return null;
    node = node[part];
  }
  return typeof node === 'string' ? node : null;
}

/** Applies `data-i18n` / `data-i18n-aria` attributes inside a root element. */
export function applyTranslations(root = document) {
  for (const node of root.querySelectorAll('[data-i18n]')) {
    node.textContent = t(node.dataset.i18n);
  }
  for (const node of root.querySelectorAll('[data-i18n-aria]')) {
    node.setAttribute('aria-label', t(node.dataset.i18nAria));
  }
  for (const node of root.querySelectorAll('[data-i18n-placeholder]')) {
    node.setAttribute('placeholder', t(node.dataset.i18nPlaceholder));
  }
  for (const node of root.querySelectorAll('[data-i18n-title]')) {
    node.setAttribute('title', t(node.dataset.i18nTitle));
  }
}
