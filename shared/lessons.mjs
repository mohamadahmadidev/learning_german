/**
 * Deterministic lesson splitting.
 *
 * The split is a pure function of (total, lessonSize) and of the order of the
 * vocabulary file. Saved progress refers to word ids, so as long as the file
 * order and lessonSize stay the same, a word never moves to another lesson.
 */

export const DEFAULT_LESSON_SIZE = 30;

/**
 * Lesson sizes for a level: ceil(total / lessonSize) lessons, with the words
 * spread as evenly as possible so no lesson ends up tiny.
 *
 * 682 words, size 30 -> 23 lessons: 15 x 30 + 8 x 29.
 *
 * @param {number} total
 * @param {number} [lessonSize]
 * @returns {number[]} length of each lesson, in order
 */
export function lessonSizes(total, lessonSize = DEFAULT_LESSON_SIZE) {
  if (!Number.isInteger(total) || total <= 0) return [];
  const size = Number.isInteger(lessonSize) && lessonSize > 0 ? lessonSize : DEFAULT_LESSON_SIZE;
  const count = Math.ceil(total / size);
  const base = Math.floor(total / count);
  const bigger = total - base * count;
  return Array.from({ length: count }, (_, i) => (i < bigger ? base + 1 : base));
}

/**
 * Index ranges of each lesson: { start, end } with end exclusive.
 *
 * @param {number} total
 * @param {number} [lessonSize]
 * @returns {{start: number, end: number, size: number}[]}
 */
export function lessonRanges(total, lessonSize = DEFAULT_LESSON_SIZE) {
  let start = 0;
  return lessonSizes(total, lessonSize).map((size) => {
    const range = { start, end: start + size, size };
    start += size;
    return range;
  });
}

/**
 * Split entries into lessons. Lesson numbers are 1-based.
 *
 * @template T
 * @param {T[]} entries
 * @param {number} [lessonSize]
 * @returns {{ number: number, words: T[] }[]}
 */
export function splitIntoLessons(entries, lessonSize = DEFAULT_LESSON_SIZE) {
  return lessonRanges(entries.length, lessonSize).map((range, i) => ({
    number: i + 1,
    words: entries.slice(range.start, range.end),
  }));
}

/**
 * The 1-based lesson number a given entry index belongs to.
 *
 * @param {number} index
 * @param {number} total
 * @param {number} [lessonSize]
 * @returns {number} lesson number, or 0 when the index is out of range
 */
export function lessonNumberForIndex(index, total, lessonSize = DEFAULT_LESSON_SIZE) {
  const ranges = lessonRanges(total, lessonSize);
  for (let i = 0; i < ranges.length; i += 1) {
    if (index >= ranges[i].start && index < ranges[i].end) return i + 1;
  }
  return 0;
}

/**
 * Lesson unlock state.
 *
 * Rules:
 *  - Lesson 1 is always unlocked.
 *  - Lesson N + 1 unlocks when every word of lesson N is learned.
 *  - Unlocking is permanent: unticking a word never re-locks a lesson. The
 *    furthest lesson ever reached is stored per level and passed in as
 *    `unlockedFloor`, because it cannot be derived from the ticks alone.
 *
 * @param {number[]} wordIds ids in file order
 * @param {Set<number>|number[]} learned learned word ids
 * @param {number} [lessonSize]
 * @param {number} [unlockedFloor] furthest lesson already unlocked for this user
 * @returns {{
 *   total: number,
 *   learnedCount: number,
 *   unlockedThrough: number,
 *   lessons: { number: number, size: number, learned: number, complete: boolean, unlocked: boolean }[]
 * }}
 */
export function computeLessonState(wordIds, learned, lessonSize = DEFAULT_LESSON_SIZE, unlockedFloor = 1) {
  const learnedSet = learned instanceof Set ? learned : new Set(learned);
  const ranges = lessonRanges(wordIds.length, lessonSize);

  const lessons = ranges.map((range, i) => {
    let count = 0;
    for (let j = range.start; j < range.end; j += 1) {
      if (learnedSet.has(wordIds[j])) count += 1;
    }
    return {
      number: i + 1,
      size: range.size,
      learned: count,
      complete: range.size > 0 && count === range.size,
      unlocked: false,
    };
  });

  // How far the user got by completing lessons from the start.
  let leadingComplete = 0;
  while (leadingComplete < lessons.length && lessons[leadingComplete].complete) {
    leadingComplete += 1;
  }
  let unlockedThrough = Math.min(leadingComplete + 1, Math.max(lessons.length, 1));

  // Any lesson already touched stays unlocked.
  for (let i = lessons.length - 1; i >= 0; i -= 1) {
    if (lessons[i].learned > 0) {
      unlockedThrough = Math.max(unlockedThrough, i + 1);
      break;
    }
  }

  // The stored high-water mark keeps unlocking permanent.
  unlockedThrough = Math.min(Math.max(unlockedThrough, unlockedFloor || 1), Math.max(lessons.length, 1));

  for (const lesson of lessons) {
    lesson.unlocked = lesson.number <= unlockedThrough;
  }

  return {
    total: wordIds.length,
    learnedCount: wordIds.reduce((sum, id) => sum + (learnedSet.has(id) ? 1 : 0), 0),
    unlockedThrough,
    lessons,
  };
}
