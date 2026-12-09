/**
 * Application state: the signed-in user, their progress, level config and the
 * vocabulary cache. Progress changes are applied locally first and pushed to
 * the server through a retrying queue, so a tick never feels slow or gets lost.
 */
import { ApiError, api, fetchVocabulary } from './api.js';
// public/ is the web root, so shared/ is one level up from js/ over HTTP even
// though it is two on disk. Import specifiers ignore <base href>, so this depth
// has to be right for the app to work under a sub-path.
import { computeLessonState, lessonRanges } from '../shared/lessons.mjs';

const USER_KEY = 'lg.userId';
const QUEUE_KEY = 'lg.syncQueue';
const PREFS_KEY = 'lg.prefs';
const RESUME_KEY = 'lg.resume';

const listeners = new Set();

export const state = {
  user: null,
  /** @type {Map<string, Set<number>>} learned word ids per level */
  progress: new Map(),
  /** @type {Map<string, number>} furthest unlocked lesson per level */
  unlockFloor: new Map(),
  /** @type {Map<string, { lesson: number, wordId: number, wordIndex: number }>} */
  resume: new Map(),
  /** @type {Array} level config from the server */
  levels: [],
  /** @type {Map<string, Array>} vocabulary entries per level */
  vocab: new Map(),
  /** 'idle' | 'syncing' | 'error' | 'offline' */
  syncStatus: 'idle',
  pendingCount: 0,
};

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(event = 'change') {
  for (const fn of [...listeners]) fn(event);
}

/* ------------------------------ local storage ----------------------------- */

export function storedUserId() {
  try {
    return localStorage.getItem(USER_KEY);
  } catch {
    return null;
  }
}

function setStoredUserId(id) {
  try {
    if (id) localStorage.setItem(USER_KEY, id);
    else localStorage.removeItem(USER_KEY);
  } catch {
    /* private mode: the session still works, it just won't be remembered */
  }
}

/** Preferences are mirrored locally so the first paint already has the right theme and language. */
export function localPrefs() {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

export function saveLocalPrefs(patch) {
  try {
    const next = { ...localPrefs() };
    // Undefined values must not erase a preference the device already has.
    for (const [key, value] of Object.entries(patch)) {
      if (value !== undefined && value !== null) next[key] = value;
    }
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
}

/* --------------------------------- levels --------------------------------- */

export async function loadLevels() {
  const { levels } = await api.getLevels();
  state.levels = levels;
  return levels;
}

export function getLevelConfig(levelId) {
  return state.levels.find((level) => level.id === levelId) ?? null;
}

export function enabledLevels() {
  return state.levels.filter((level) => level.enabled);
}

export function lessonCount(levelId) {
  const level = getLevelConfig(levelId);
  if (!level) return 0;
  return lessonRanges(level.total, level.lessonSize).length;
}

/* ------------------------------- vocabulary ------------------------------- */

const inFlight = new Map();

export async function loadVocabulary(levelId) {
  if (state.vocab.has(levelId)) return state.vocab.get(levelId);
  if (inFlight.has(levelId)) return inFlight.get(levelId);

  const level = getLevelConfig(levelId);
  if (!level) throw new ApiError('Unknown level', { code: 'unknown_level' });

  const promise = fetchVocabulary(level.url)
    .then((entries) => {
      state.vocab.set(levelId, entries);
      inFlight.delete(levelId);
      return entries;
    })
    .catch((err) => {
      inFlight.delete(levelId);
      throw err;
    });

  inFlight.set(levelId, promise);
  return promise;
}

export function vocabularyOf(levelId) {
  return state.vocab.get(levelId) ?? [];
}

/** Lessons of a level with their words and lock state. Requires loadVocabulary first. */
export function lessonsOf(levelId) {
  const level = getLevelConfig(levelId);
  const entries = vocabularyOf(levelId);
  if (!level || !entries.length) return [];
  const status = computeLessonState(
    entries.map((e) => e.id),
    learnedSet(levelId),
    level.lessonSize,
    state.unlockFloor.get(levelId) ?? 1
  );
  return lessonRanges(entries.length, level.lessonSize).map((range, i) => ({
    ...status.lessons[i],
    words: entries.slice(range.start, range.end),
  }));
}

export function levelStatus(levelId) {
  const level = getLevelConfig(levelId);
  if (!level) return null;
  const learned = learnedSet(levelId);
  const entries = vocabularyOf(levelId);
  if (entries.length) {
    return computeLessonState(
      entries.map((e) => e.id),
      learned,
      level.lessonSize,
      state.unlockFloor.get(levelId) ?? 1
    );
  }
  // Before the vocabulary arrives, fall back to what the server told us.
  return {
    total: level.total,
    learnedCount: learned.size,
    unlockedThrough: state.user?.progress?.[levelId]?.unlockedThrough ?? 1,
    lessons: state.user?.progress?.[levelId]?.lessons ?? [],
  };
}

/* --------------------------------- session -------------------------------- */

function readLocalResume() {
  try {
    const raw = JSON.parse(localStorage.getItem(RESUME_KEY) ?? '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

function writeLocalResumeForUser(userId, cursors) {
  try {
    const all = readLocalResume();
    all[userId] = cursors;
    localStorage.setItem(RESUME_KEY, JSON.stringify(all));
  } catch {
    /* private mode */
  }
}

function adoptProfile(profile) {
  state.user = {
    id: profile.id,
    username: profile.username ?? null,
    lang: profile.lang,
    level: profile.level,
    created_at: profile.created_at,
    settings: profile.settings ?? {},
    progress: profile.progress ?? {},
  };
  state.progress = new Map(
    Object.entries(profile.progress ?? {}).map(([levelId, data]) => [levelId, new Set(data.learned ?? [])])
  );
  state.unlockFloor = new Map(
    Object.entries(profile.progress ?? {}).map(([levelId, data]) => [levelId, data.unlockedThrough ?? 1])
  );

  // Prefer the server cursor; fall back to any device-local snapshot for this user.
  const local = readLocalResume()[profile.id] ?? {};
  const resumeEntries = Object.entries(profile.progress ?? {})
    .map(([levelId, data]) => {
      const cursor = data.resume ?? local[levelId] ?? null;
      return cursor ? [levelId, cursor] : null;
    })
    .filter(Boolean);
  state.resume = new Map(resumeEntries);
  writeLocalResumeForUser(profile.id, Object.fromEntries(state.resume));

  setStoredUserId(profile.id);
  saveLocalPrefs({ lang: profile.lang, theme: profile.settings?.theme });
  emit('user');
  return state.user;
}

export async function createUser({ lang, level, username } = {}) {
  const profile = await api.createUser({ lang, level, username });
  return adoptProfile(profile);
}

export async function signInWithCode(code) {
  const profile = await api.getUser(code.trim());
  return adoptProfile(profile);
}

/** Continue with a memorable username (or fall back to the account code). */
export async function signInWithUsernameOrCode(value) {
  const trimmed = value.trim();
  if (/^[A-Za-z0-9]{10,12}$/.test(trimmed)) {
    try {
      return await signInWithCode(trimmed);
    } catch (err) {
      // A string that looks like a code might still be a username; try that next.
      if (!(err instanceof ApiError) || (err.status !== 404 && err.status !== 400)) throw err;
    }
  }
  const profile = await api.getUserByUsername(trimmed);
  return adoptProfile(profile);
}

export async function restoreSession() {
  const id = storedUserId();
  if (!id) return null;
  try {
    return adoptProfile(await api.getUser(id));
  } catch (err) {
    // A code that no longer exists is dropped; a network problem is not.
    if (err instanceof ApiError && (err.status === 404 || err.status === 400)) {
      setStoredUserId(null);
      return null;
    }
    throw err;
  }
}

export function signOut() {
  setStoredUserId(null);
  clearQueue();
  state.user = null;
  state.progress = new Map();
  state.unlockFloor = new Map();
  state.resume = new Map();
  emit('user');
}

export async function updateProfile(patch) {
  if (!state.user) return null;
  // Apply locally first so the UI reacts instantly.
  if (patch.lang) state.user.lang = patch.lang;
  if (patch.level !== undefined) state.user.level = patch.level;
  if (patch.username !== undefined) state.user.username = patch.username;
  if (patch.settings) state.user.settings = { ...state.user.settings, ...patch.settings };
  saveLocalPrefs({ lang: state.user.lang, theme: state.user.settings.theme });
  emit('profile');

  try {
    const profile = await api.updateUser(state.user.id, patch);
    state.user.settings = profile.settings ?? state.user.settings;
    state.user.username = profile.username ?? state.user.username;
    return state.user;
  } catch (err) {
    // Username conflicts must surface; other settings stay local and sync later.
    if (err instanceof ApiError && (err.code === 'username_taken' || err.code === 'invalid_username')) {
      throw err;
    }
    return state.user;
  }
}

/* -------------------------------- progress -------------------------------- */

export function learnedSet(levelId) {
  let set = state.progress.get(levelId);
  if (!set) {
    set = new Set();
    state.progress.set(levelId, set);
  }
  return set;
}

export function isLearned(levelId, wordId) {
  return learnedSet(levelId).has(wordId);
}

export function learnedCount(levelId) {
  return learnedSet(levelId).size;
}

/** Optimistic tick / untick. Returns the new learned flag. */
export function setLearned(levelId, wordId, learned) {
  const set = learnedSet(levelId);
  if (learned) set.add(wordId);
  else set.delete(wordId);
  if (learned) raiseUnlockFloor(levelId);
  emit('progress');
  enqueue({ levelId, wordId, learned });
  return learned;
}

/** Mirrors the server's high-water mark locally so a later untick cannot re-lock. */
function raiseUnlockFloor(levelId) {
  const level = getLevelConfig(levelId);
  const entries = vocabularyOf(levelId);
  if (!level || !entries.length) return;
  const status = computeLessonState(entries.map((e) => e.id), learnedSet(levelId), level.lessonSize);
  const floor = Math.max(state.unlockFloor.get(levelId) ?? 1, status.unlockedThrough);
  state.unlockFloor.set(levelId, floor);
}

export function toggleLearned(levelId, wordId) {
  return setLearned(levelId, wordId, !isLearned(levelId, wordId));
}

/* ------------------------------- sync queue ------------------------------- */

function readQueue() {
  try {
    const raw = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

function writeQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  } catch {
    /* ignore */
  }
  state.pendingCount = queue.length;
}

function clearQueue() {
  writeQueue([]);
  state.syncStatus = 'idle';
  emit('sync');
}

function enqueue(op) {
  const queue = readQueue().filter((item) => !(item.levelId === op.levelId && item.wordId === op.wordId));
  queue.push({ ...op, at: Date.now() });
  writeQueue(queue);
  emit('sync');
  flushQueue();
}

let flushing = false;
let retryTimer = null;
let retryDelay = 1000;

export async function flushQueue() {
  if (flushing || !state.user) return;
  let queue = readQueue();
  if (!queue.length) {
    if (state.syncStatus !== 'idle') {
      state.syncStatus = 'idle';
      emit('sync');
    }
    return;
  }

  if (!navigator.onLine) {
    state.syncStatus = 'offline';
    emit('sync');
    return;
  }

  flushing = true;
  state.syncStatus = 'syncing';
  emit('sync');

  try {
    while (queue.length) {
      const op = queue[0];
      try {
        await api.setLearned(state.user.id, op.levelId, op.wordId, op.learned);
      } catch (err) {
        if (err instanceof ApiError && !err.retriable) {
          // Permanently rejected (unknown word, disabled level): drop it.
          queue.shift();
          writeQueue(queue);
          continue;
        }
        throw err;
      }
      queue.shift();
      writeQueue(queue);
    }
    retryDelay = 1000;
    state.syncStatus = 'idle';
  } catch {
    state.syncStatus = navigator.onLine ? 'error' : 'offline';
    clearTimeout(retryTimer);
    retryTimer = setTimeout(() => {
      retryDelay = Math.min(retryDelay * 2, 30000);
      flushQueue();
    }, retryDelay);
  } finally {
    flushing = false;
    emit('sync');
  }
}

export function startSyncWatchers() {
  window.addEventListener('online', () => {
    retryDelay = 1000;
    flushQueue();
    flushResume();
  });
  window.addEventListener('offline', () => {
    state.syncStatus = readQueue().length ? 'offline' : 'idle';
    emit('sync');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') flushQueue();
    else flushResume();
  });
  window.addEventListener('pagehide', () => {
    flushResume();
  });
  state.pendingCount = readQueue().length;
  flushQueue();
}

/* ----------------------------- derived helpers ---------------------------- */

/**
 * Persist the exact card the learner is looking at. Written locally immediately
 * and synced to the server (debounced) so a return visit opens the same vocab.
 */
let resumeTimer = null;
let resumePending = null;

export function saveResume(levelId, { lesson, wordId, wordIndex }) {
  if (!state.user || !levelId) return;
  const cursor = {
    lesson: Number(lesson),
    wordId: Number(wordId),
    wordIndex: Number(wordIndex),
  };
  if (!Number.isInteger(cursor.lesson) || !Number.isInteger(cursor.wordId) || !Number.isInteger(cursor.wordIndex)) {
    return;
  }

  const previous = state.resume.get(levelId);
  if (
    previous &&
    previous.lesson === cursor.lesson &&
    previous.wordId === cursor.wordId &&
    previous.wordIndex === cursor.wordIndex
  ) {
    return;
  }

  state.resume.set(levelId, cursor);
  writeLocalResumeForUser(state.user.id, Object.fromEntries(state.resume));
  emit('resume');

  resumePending = { levelId, cursor };
  clearTimeout(resumeTimer);
  resumeTimer = setTimeout(flushResume, 350);
}

export async function flushResume() {
  clearTimeout(resumeTimer);
  resumeTimer = null;
  const pending = resumePending;
  resumePending = null;
  if (!pending || !state.user) return;
  try {
    await api.setResume(state.user.id, pending.levelId, pending.cursor);
  } catch {
    // Local cursor still holds; next navigation or visibility flush retries.
    resumePending = pending;
  }
}

/**
 * Where "continue where you left off" should go.
 * Prefers the saved cursor when that lesson is still unlocked; otherwise the
 * first unlearned word of the lowest incomplete unlocked lesson.
 * @returns {{ lesson: number, wordIndex: number, total: number, wordId?: number } | null}
 */
export function resumePoint(levelId) {
  const lessons = lessonsOf(levelId);
  if (!lessons.length) return null;

  const saved = state.resume.get(levelId);
  if (saved) {
    const lesson = lessons.find((item) => item.number === saved.lesson && item.unlocked);
    if (lesson) {
      let wordIndex = lesson.words.findIndex((word) => word.id === saved.wordId);
      if (wordIndex < 0) {
        wordIndex = Math.min(Math.max(saved.wordIndex, 0), lesson.words.length - 1);
      }
      return {
        lesson: lesson.number,
        wordIndex,
        wordId: lesson.words[wordIndex]?.id,
        total: lesson.words.length,
      };
    }
  }

  const unlocked = lessons.filter((lesson) => lesson.unlocked);
  const target = unlocked.find((lesson) => !lesson.complete) ?? unlocked[unlocked.length - 1];
  if (!target) return null;
  const learned = learnedSet(levelId);
  const wordIndex = Math.max(
    0,
    target.words.findIndex((word) => !learned.has(word.id))
  );
  return {
    lesson: target.number,
    wordIndex,
    wordId: target.words[wordIndex]?.id,
    total: target.words.length,
  };
}

/** Opening a specific lesson: restore the saved index when it matches. */
export function lessonStartIndex(levelId, lessonNumber) {
  const lessons = lessonsOf(levelId);
  const lesson = lessons.find((item) => item.number === Number(lessonNumber));
  if (!lesson) return 0;

  const saved = state.resume.get(levelId);
  if (saved && saved.lesson === lesson.number) {
    let wordIndex = lesson.words.findIndex((word) => word.id === saved.wordId);
    if (wordIndex < 0) {
      wordIndex = Math.min(Math.max(saved.wordIndex, 0), lesson.words.length - 1);
    }
    return wordIndex;
  }

  const learned = learnedSet(levelId);
  const firstOpen = lesson.words.findIndex((word) => !learned.has(word.id));
  return firstOpen >= 0 ? firstOpen : 0;
}

/** Which language the card meanings use, given the interface language. */
export function translationLanguage(levelId) {
  const lang = state.user?.lang ?? 'en';
  const level = getLevelConfig(levelId);
  const available = level?.translations ?? ['en'];
  let wanted;
  if (lang === 'en') wanted = 'en';
  else if (lang === 'fa') wanted = 'fa';
  else wanted = state.user?.settings?.translationLang ?? 'fa';
  return available.includes(wanted) ? wanted : available[0] ?? 'en';
}
