/**
 * Vocabulary text handling: the target word inside sentences is wrapped in
 * `** **` in the data. It is rendered as a highlighted element built from text
 * nodes, so no raw asterisk and no raw HTML ever reaches the page.
 */
import { el } from './dom.js';

/** @returns {{text: string, highlight: boolean}[]} */
export function parseMarkedText(input) {
  const text = String(input ?? '');
  const parts = [];
  let cursor = 0;
  const re = /\*\*(.+?)\*\*/gs;
  let match;
  while ((match = re.exec(text)) !== null) {
    if (match.index > cursor) parts.push({ text: text.slice(cursor, match.index), highlight: false });
    parts.push({ text: match[1], highlight: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) parts.push({ text: text.slice(cursor), highlight: false });
  // Any stray asterisks that were not part of a pair are dropped.
  return parts.map((part) => ({ ...part, text: part.text.replace(/\*\*/g, '') }));
}

/** Plain text with the markers removed. */
export function stripMarkers(input) {
  return String(input ?? '').replace(/\*\*/g, '');
}

/**
 * Appends the sentence into `target`, highlighting the marked word.
 * @param {HTMLElement} target
 * @param {string} input
 * @param {{className?: string}} [options]
 */
export function renderMarkedText(target, input, { className = 'target-word' } = {}) {
  target.textContent = '';
  for (const part of parseMarkedText(input)) {
    if (!part.text) continue;
    if (part.highlight) {
      target.appendChild(el('strong', { class: className, text: part.text }));
    } else {
      target.appendChild(document.createTextNode(part.text));
    }
  }
  return target;
}

/**
 * The headword without the article/plural notation.
 * "der Apfel, ¨-" -> "Apfel", "arbeiten" -> "arbeiten"
 */
export function bareWord(vocab) {
  const head = stripMarkers(vocab).split(',')[0].trim();
  return head.replace(/^(der|die|das)\s+/i, '').trim();
}

/** The article of a noun, or null. */
export function article(vocab) {
  const match = /^(der|die|das)\s+/i.exec(stripMarkers(vocab).trim());
  return match ? match[1].toLowerCase() : null;
}

/**
 * What the speech synthesiser should say for a headword.
 * Drops the plural/inflection notation after the first comma and keeps the
 * article for nouns, so "der Apfel, ¨-" is spoken as "der Apfel".
 */
export function speakableWord(vocab) {
  let text = stripMarkers(vocab);
  // Notes come first: "Feier- (Feierabend, Feiertag)" must not be split on the
  // comma inside the brackets.
  text = text.replace(/\([^)]*\)/g, ' ');
  text = text.split(',')[0];
  text = text.replace(/[¨~|/]/g, ' ');
  text = text.replace(/\s*-\s*$/, ' '); // dangling stem, e.g. "Feier-"
  return text.replace(/\s+/g, ' ').trim();
}

/** What the speech synthesiser should say for an example sentence. */
export function speakableSentence(sentence) {
  return stripMarkers(sentence).replace(/\s+/g, ' ').trim();
}

/** Formats an ISO date using the active locale, falling back to the raw value. */
export function formatDate(iso, locale) {
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: 'long' }).format(new Date(iso));
  } catch {
    return String(iso ?? '').slice(0, 10);
  }
}

/** Locale-aware digits for counts shown in the UI. */
export function formatNumber(value, locale) {
  try {
    return new Intl.NumberFormat(locale).format(value);
  } catch {
    return String(value);
  }
}
