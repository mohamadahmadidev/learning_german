import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_LESSON_SIZE } from '../shared/lessons.mjs';

/**
 * Loads data/levels.json and the vocabulary files it points at.
 *
 * Vocabulary files are objects with metadata plus an `entries` array. The server
 * only needs the word ids (to validate progress writes); the full entries are
 * served to the browser as static JSON.
 */

let levels = [];
const wordIdsByLevel = new Map();
const wordIdSetByLevel = new Map();

export function loadLevels(dataDir) {
  const configPath = path.join(dataDir, 'levels.json');
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));

  levels = config.map((level) => {
    const file = path.join(dataDir, level.file);
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const entries = Array.isArray(raw) ? raw : (raw.entries ?? []);
    const ids = entries.map((entry) => entry.id);
    wordIdsByLevel.set(level.id, ids);
    wordIdSetByLevel.set(level.id, new Set(ids));

    const hasPersian = entries.some((entry) => entry.vocab_meaning_fa);
    return {
      id: level.id,
      name: level.name ?? level.id.toUpperCase(),
      file: level.file,
      url: `/data/${level.file}`,
      enabled: Boolean(level.enabled),
      lessonSize: level.lessonSize ?? DEFAULT_LESSON_SIZE,
      translations: level.translations ?? (hasPersian ? ['en', 'fa'] : ['en']),
      total: ids.length,
      title: raw.title ?? null,
    };
  });

  return levels;
}

export function getLevels() {
  return levels;
}

export function getLevel(id) {
  return levels.find((level) => level.id === id) ?? null;
}

export function getWordIds(levelId) {
  return wordIdsByLevel.get(levelId) ?? [];
}

export function hasWord(levelId, wordId) {
  return wordIdSetByLevel.get(levelId)?.has(wordId) ?? false;
}
