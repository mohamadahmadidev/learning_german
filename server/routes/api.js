import express from 'express';
import rateLimit from 'express-rate-limit';
import {
  USER_ID_PATTERN,
  createUser,
  getProgress,
  getUnlockFloors,
  getUser,
  markLearned,
  raiseUnlockFloor,
  unmarkLearned,
  updateUser,
} from '../db.js';
import { getLevel, getLevels, getWordIds, hasWord } from '../vocabulary.js';
import { computeLessonState } from '../../shared/lessons.mjs';

const UI_LANGUAGES = ['en', 'fa', 'de'];
const TRANSLATION_LANGUAGES = ['en', 'fa'];
const THEMES = ['system', 'light', 'dark'];
const AUDIO_RATES = ['normal', 'slow'];

function fail(res, status, code, message) {
  return res.status(status).json({ error: { code, message } });
}

/** Rejects unknown ids early so a bad code never reaches the database. */
function requireUser(req, res, next) {
  const { id } = req.params;
  if (!USER_ID_PATTERN.test(id)) {
    return fail(res, 400, 'invalid_id', 'User code must be 10-12 letters or digits.');
  }
  const user = getUser(id);
  if (!user) return fail(res, 404, 'not_found', 'No account found for this code.');
  req.user = user;
  return next();
}

function requireEnabledLevel(req, res, next) {
  const level = getLevel(req.params.level);
  if (!level) return fail(res, 404, 'unknown_level', 'Unknown level.');
  if (!level.enabled) return fail(res, 403, 'level_disabled', 'This level is not available yet.');
  req.level = level;
  return next();
}

function sanitizeSettings(input) {
  if (!input || typeof input !== 'object') return null;
  const settings = {};
  if (TRANSLATION_LANGUAGES.includes(input.translationLang)) {
    settings.translationLang = input.translationLang;
  }
  if (typeof input.showBothTranslations === 'boolean') {
    settings.showBothTranslations = input.showBothTranslations;
  }
  if (THEMES.includes(input.theme)) settings.theme = input.theme;
  if (AUDIO_RATES.includes(input.audioRate)) settings.audioRate = input.audioRate;
  return settings;
}

/** Profile plus per-level progress and lesson state. */
function buildProfile(user) {
  const progress = getProgress(user.id);
  const floors = getUnlockFloors(user.id);
  const levels = {};
  for (const level of getLevels()) {
    const learned = progress[level.id] ?? [];
    const state = computeLessonState(getWordIds(level.id), learned, level.lessonSize, floors[level.id] ?? 1);
    levels[level.id] = {
      learned,
      learnedCount: state.learnedCount,
      total: state.total,
      unlockedThrough: state.unlockedThrough,
      lessons: state.lessons,
    };
  }
  return { ...user, progress: levels };
}

export function createApiRouter() {
  const router = express.Router();

  const createLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many new accounts from this network. Try again later.' } },
  });

  const writeLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: 300,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    message: { error: { code: 'rate_limited', message: 'Too many requests. Slow down a moment.' } },
  });

  router.get('/levels', (_req, res) => {
    res.json({ levels: getLevels() });
  });

  router.post('/users', createLimiter, (req, res) => {
    const body = req.body ?? {};
    const lang = UI_LANGUAGES.includes(body.lang) ? body.lang : 'en';
    const level = getLevel(body.level)?.enabled ? body.level : null;
    const settings = sanitizeSettings(body.settings) ?? {};
    const user = createUser({ lang, level, settings });
    res.status(201).json(buildProfile(user));
  });

  router.get('/users/:id', requireUser, (req, res) => {
    res.json(buildProfile(req.user));
  });

  router.patch('/users/:id', writeLimiter, requireUser, (req, res) => {
    const body = req.body ?? {};
    const patch = {};

    if (body.lang !== undefined) {
      if (!UI_LANGUAGES.includes(body.lang)) {
        return fail(res, 400, 'invalid_lang', 'Unsupported interface language.');
      }
      patch.lang = body.lang;
    }

    if (body.level !== undefined) {
      if (body.level === null) {
        patch.level = null;
      } else {
        const level = getLevel(body.level);
        if (!level) return fail(res, 400, 'unknown_level', 'Unknown level.');
        if (!level.enabled) return fail(res, 400, 'level_disabled', 'This level is not available yet.');
        patch.level = level.id;
      }
    }

    if (body.settings !== undefined) {
      const settings = sanitizeSettings(body.settings);
      if (!settings) return fail(res, 400, 'invalid_settings', 'Settings must be an object.');
      patch.settings = settings;
    }

    const user = updateUser(req.user.id, patch);
    return res.json(buildProfile(user));
  });

  const progressPath = '/users/:id/progress/:level/:wordId';

  function parseWordId(req, res) {
    const wordId = Number(req.params.wordId);
    if (!Number.isInteger(wordId)) {
      fail(res, 400, 'invalid_word', 'Word id must be an integer.');
      return null;
    }
    if (!hasWord(req.level.id, wordId)) {
      fail(res, 404, 'unknown_word', 'This word is not part of the level.');
      return null;
    }
    return wordId;
  }

  router.put(progressPath, writeLimiter, requireUser, requireEnabledLevel, (req, res) => {
    const wordId = parseWordId(req, res);
    if (wordId === null) return undefined;
    markLearned(req.user.id, req.level.id, wordId);

    // Record how far this tick unlocks, so a later untick cannot take it back.
    const state = computeLessonState(
      getWordIds(req.level.id),
      getProgress(req.user.id)[req.level.id] ?? [],
      req.level.lessonSize
    );
    raiseUnlockFloor(req.user.id, req.level.id, state.unlockedThrough);

    return res.json({
      ok: true,
      level: req.level.id,
      wordId,
      learned: true,
      unlockedThrough: state.unlockedThrough,
    });
  });

  router.delete(progressPath, writeLimiter, requireUser, requireEnabledLevel, (req, res) => {
    const wordId = parseWordId(req, res);
    if (wordId === null) return undefined;
    unmarkLearned(req.user.id, req.level.id, wordId);
    return res.json({ ok: true, level: req.level.id, wordId, learned: false });
  });

  router.use((_req, res) => fail(res, 404, 'not_found', 'Unknown endpoint.'));

  return router;
}
