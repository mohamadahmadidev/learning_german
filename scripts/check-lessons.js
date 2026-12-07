/**
 * Quality check for section 14: the A1 split must cover every word exactly once.
 * Run with `npm run check`.
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import { computeLessonState, splitIntoLessons } from '../shared/lessons.mjs';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, '..', 'data');
const levels = JSON.parse(fs.readFileSync(path.join(dataDir, 'levels.json'), 'utf8'));

let failures = 0;
function check(label, condition, detail = '') {
  const mark = condition ? 'ok  ' : 'FAIL';
  if (!condition) failures += 1;
  console.log(`${mark} ${label}${detail ? ` - ${detail}` : ''}`);
}

for (const level of levels) {
  const raw = JSON.parse(fs.readFileSync(path.join(dataDir, level.file), 'utf8'));
  const entries = Array.isArray(raw) ? raw : raw.entries;
  const lessons = splitIntoLessons(entries, level.lessonSize);
  const ids = entries.map((e) => e.id);

  console.log(`\n${level.name} (${level.file})`);
  check('count field matches entries', raw.count === undefined || raw.count === entries.length, `${raw.count} vs ${entries.length}`);
  check('lesson count is ceil(total / size)', lessons.length === Math.ceil(entries.length / level.lessonSize), `${lessons.length} lessons`);
  check('all words assigned exactly once', lessons.reduce((n, l) => n + l.words.length, 0) === entries.length);
  check('no duplicate ids', new Set(ids).size === ids.length);
  check('ids are integers', ids.every(Number.isInteger));
  check('no lesson smaller than size - 1', lessons.every((l) => l.words.length >= level.lessonSize - 1), `sizes ${[...new Set(lessons.map((l) => l.words.length))].join('/')}`);

  const assigned = new Set(lessons.flatMap((l) => l.words.map((w) => w.id)));
  check('every id appears in some lesson', assigned.size === ids.length);

  const asterisks = entries.filter((e) => [e.german, e.english, e.sentence_meaning_fa].some((s) => s && (s.match(/\*\*/g) || []).length % 2 !== 0));
  check('** markers are balanced', asterisks.length === 0, `${asterisks.length} unbalanced`);

  // Unlock logic: completing lesson 1 unlocks lesson 2, and unlocking is permanent.
  const lesson1 = lessons[0].words.map((w) => w.id);
  const afterComplete = computeLessonState(ids, lesson1, level.lessonSize);
  check('lesson 1 complete unlocks lesson 2', afterComplete.unlockedThrough === 2);
  const afterUntick = computeLessonState(ids, lesson1.slice(1), level.lessonSize);
  check('nothing unlocked before lesson 1 is done', afterUntick.unlockedThrough === 1);
  const withNextStarted = computeLessonState(ids, [...lesson1.slice(1), lessons[1].words[0].id], level.lessonSize);
  check('a started lesson stays unlocked', withNextStarted.unlockedThrough === 2);
  const withFloor = computeLessonState(ids, lesson1.slice(1), level.lessonSize, afterComplete.unlockedThrough);
  check('untick never re-locks an unlocked lesson', withFloor.unlockedThrough === 2);
  check('floor cannot exceed the lesson count', computeLessonState(ids, [], level.lessonSize, 9999).unlockedThrough === lessons.length);
}

console.log(failures === 0 ? '\nAll checks passed.' : `\n${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
