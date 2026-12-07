# Roadmap

## Done
- [x] A1, A2, B1 vocabulary JSON files (Goethe word lists, example sentences, English)
- [x] Persian translations for A1

## Phase 1 – Foundation
- [x] Project setup: Express server, SQLite, Tailwind build, folder structure, .env.example
- [x] levels.json config + deterministic lesson splitter
- [x] User API (create, get, update) + progress API

## Phase 2 – Core learning
- [x] Welcome screen (new user / continue with code)
- [x] Level picker (A1 enabled, A2/B1 "coming soon")
- [x] Lesson list with lock logic and progress bars
- [x] Flip card view with navigation, swipe, keyboard
- [x] Learned tick + server sync
- [x] Audio for word and sentence (Web Speech, de-DE)

## Phase 3 – Languages and polish
- [x] i18n: English, Persian (RTL), German
- [x] Learned words page
- [x] Profile / settings (code, language, audio speed, theme)
- [x] Dark mode, animations, lesson-complete celebration
- [x] Accessibility and mobile pass

## Phase 4 – Deploy
- [x] README with VPS deploy (pm2/systemd, Nginx, HTTPS, backups)
- [x] Final QA checklist (section 14 of the prompt)

## Next (future)
- [ ] Persian translations for A2, then enable A2
- [ ] Persian translations for B1, then enable B1

---

## Notes on decisions taken during the build

- **A1 data source.** Two A1 files existed; the one with complete Persian
  (682 / 682 entries) is now `data/a1_vocabulary.json`. The English-only copy was
  dropped.
- **Vocabulary file shape.** All files are objects with metadata plus an
  `entries` array, so loaders read `.entries` and tolerate a bare array too.
- **Unlocking is permanent.** Section 6 of the spec (unticking must never
  re-lock) and section 13 (unlock state computed, not stored) cannot both hold.
  A one-row-per-level `level_unlocks` table stores the furthest lesson reached;
  everything else about unlocking is still derived from `progress`.
- **German interface** defaults card translations to Persian and can switch to
  English in Profile.
- **Ticking advances the card** to the next unlearned word after a short pause,
  so learning a lesson is one tap per word. Remove the `setTimeout` in
  `toggleLearnedForCurrent` (`public/js/views/card.js`) to turn this off.

## Enabling A2 or B1 later

1. Add `vocab_meaning_fa` and `sentence_meaning_fa` to the entries in
   `data/a2_vocabulary.json`.
2. Set `"enabled": true` and `"translations": ["en", "fa"]` for that level in
   `data/levels.json`.
3. Restart the server. No code change is needed; lesson counts, locking and the
   level picker all follow the config.
