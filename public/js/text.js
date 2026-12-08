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

/** Escape a string for use inside a RegExp. */
export function escapeRegExp(value) {
  return String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Soft-match expected German text: markers stripped, surrounding whitespace
 * ignored, and missing commas / periods / related punctuation accepted.
 * Letters, digits, umlauts and spacing still have to line up.
 *
 * @param {string} input what the learner typed
 * @param {string} expected vocab or sentence from the data
 */
export function matchesSoft(input, expected) {
  const plain = stripMarkers(expected).replace(/\s+/g, ' ').trim();
  if (!plain) return String(input ?? '').trim() === '';

  let pattern = '';
  for (const ch of plain) {
    if (/[.,!?;:…„“”"«»]/.test(ch)) {
      pattern += `${escapeRegExp(ch)}?`;
    } else if (/\s/.test(ch)) {
      pattern += '\\s+';
    } else {
      pattern += escapeRegExp(ch);
    }
  }
  return new RegExp(`^\\s*${pattern}\\s*$`).test(String(input ?? ''));
}

/** Lowercase, drop punctuation, collapse spaces — for fuzzy sentence compare. */
export function normalizeForSimilarity(text) {
  return stripMarkers(text)
    .toLowerCase()
    .replace(/[.,!?;:…„“”"«»'’]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Levenshtein edit distance between two strings. */
export function editDistance(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;

  const rows = left.length + 1;
  const cols = right.length + 1;
  const prev = new Array(cols);
  const curr = new Array(cols);
  for (let j = 0; j < cols; j += 1) prev[j] = j;

  for (let i = 1; i < rows; i += 1) {
    curr[0] = i;
    const ca = left.charCodeAt(i - 1);
    for (let j = 1; j < cols; j += 1) {
      const cost = ca === right.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j < cols; j += 1) prev[j] = curr[j];
  }
  return prev[right.length];
}

/**
 * Similarity in `[0, 1]` from edit distance (1 = identical).
 * @param {string} a
 * @param {string} b
 */
export function similarityRatio(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  const maxLen = Math.max(left.length, right.length);
  if (!maxLen) return 1;
  return 1 - editDistance(left, right) / maxLen;
}

/**
 * Fuzzy sentence match: passes when normalized similarity is at least `threshold`
 * (default 0.8). Punctuation and case are ignored before comparing.
 *
 * @param {string} input
 * @param {string} expected
 * @param {number} [threshold=0.8]
 */
export function matchesSimilar(input, expected, threshold = 0.8) {
  const a = normalizeForSimilarity(input);
  const b = normalizeForSimilarity(expected);
  if (!b) return !a;
  if (!a) return false;
  return similarityRatio(a, b) >= threshold;
}

/** Split into words / punctuation tokens for correction diffs. */
export function tokenizeForDiff(text) {
  return stripMarkers(text).match(/\S+/g) ?? [];
}

function normalizeDiffToken(token) {
  return String(token ?? '')
    .toLowerCase()
    .replace(/[.,!?;:…„“”"«»'’]/g, '');
}

function tokensEquivalent(a, b) {
  const left = normalizeDiffToken(a);
  const right = normalizeDiffToken(b);
  if (!left && !right) return true;
  if (!left || !right) return false;
  // Exact after normalize — fuzzy threshold is only for overall sentence pass.
  return left === right;
}

/**
 * Align typed tokens with expected tokens for a correction preview.
 * @returns {{op: 'equal'|'replace'|'insert'|'delete', typed?: string, expected?: string}[]}
 */
export function diffTokens(input, expected) {
  const typed = tokenizeForDiff(input);
  const want = tokenizeForDiff(expected);
  const n = typed.length;
  const m = want.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (tokensEquivalent(typed[i], want[j])) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  /** @type {{op: 'equal'|'replace'|'insert'|'delete', typed?: string, expected?: string}[]} */
  const parts = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (tokensEquivalent(typed[i], want[j])) {
      parts.push({ op: 'equal', typed: typed[i], expected: want[j] });
      i += 1;
      j += 1;
      continue;
    }
    if (dp[i + 1][j] >= dp[i][j + 1]) {
      // Prefer pairing a mistyped token with the expected one when both remain.
      if (j < m && i < n && dp[i + 1][j + 1] >= dp[i + 1][j] && dp[i + 1][j + 1] >= dp[i][j + 1]) {
        parts.push({ op: 'replace', typed: typed[i], expected: want[j] });
        i += 1;
        j += 1;
      } else {
        parts.push({ op: 'delete', typed: typed[i] });
        i += 1;
      }
    } else {
      parts.push({ op: 'insert', expected: want[j] });
      j += 1;
    }
  }
  while (i < n) {
    parts.push({ op: 'delete', typed: typed[i] });
    i += 1;
  }
  while (j < m) {
    parts.push({ op: 'insert', expected: want[j] });
    j += 1;
  }
  return parts;
}

/**
 * Character-level correction parts for short strings (vocab).
 * @returns {{op: 'equal'|'replace'|'insert'|'delete', typed?: string, expected?: string}[]}
 */
export function diffChars(input, expected) {
  const typed = Array.from(String(input ?? ''));
  const want = Array.from(stripMarkers(expected));
  const n = typed.length;
  const m = want.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (typed[i].toLowerCase() === want[j].toLowerCase()) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  /** @type {{op: 'equal'|'replace'|'insert'|'delete', typed?: string, expected?: string}[]} */
  const raw = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (typed[i].toLowerCase() === want[j].toLowerCase()) {
      raw.push({ op: 'equal', typed: typed[i], expected: want[j] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      if (dp[i + 1][j + 1] >= dp[i + 1][j] && dp[i + 1][j + 1] >= dp[i][j + 1]) {
        raw.push({ op: 'replace', typed: typed[i], expected: want[j] });
        i += 1;
        j += 1;
      } else {
        raw.push({ op: 'delete', typed: typed[i] });
        i += 1;
      }
    } else {
      raw.push({ op: 'insert', expected: want[j] });
      j += 1;
    }
  }
  while (i < n) {
    raw.push({ op: 'delete', typed: typed[i] });
    i += 1;
  }
  while (j < m) {
    raw.push({ op: 'insert', expected: want[j] });
    j += 1;
  }

  // Merge adjacent same-op runs so the UI stays readable.
  /** @type {{op: 'equal'|'replace'|'insert'|'delete', typed?: string, expected?: string}[]} */
  const parts = [];
  for (const part of raw) {
    const last = parts[parts.length - 1];
    if (last && last.op === part.op) {
      if (part.typed) last.typed = `${last.typed ?? ''}${part.typed}`;
      if (part.expected) last.expected = `${last.expected ?? ''}${part.expected}`;
    } else {
      parts.push({ ...part });
    }
  }
  return parts;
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
