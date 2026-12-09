/**
 * Level picker. Disabled levels are shown as "Coming soon" and cannot be opened.
 */
import { el, frag, icon, progressBar } from '../dom.js';
import { locale, t } from '../i18n.js';
import { navigate } from '../router.js';
import { formatNumber } from '../text.js';
import { learnedCount, loadVocabulary, resumePoint, state, updateProfile } from '../store.js';
import { pageHeading } from '../ui.js';
// See the note in store.js: shared/ sits one level above js/ over HTTP.
import { lessonRanges } from '../../shared/lessons.mjs';

export default function levelsView() {
  const lang = locale();

  const cards = state.levels.map((level) => {
    const lessons = lessonRanges(level.total, level.lessonSize).length;
    const learned = learnedCount(level.id);
    const meta = el(
      'div.mt-1.flex.flex-wrap.items-center.gap-x-3.gap-y-1.text-sm',
      { class: 'text-ink-500 dark:text-ink-400' },
      el('span', { text: t('levels.words', { count: formatNumber(level.total, lang) }) }),
      el('span', { 'aria-hidden': 'true', text: '·' }),
      el('span', { text: t('levels.lessons', { count: formatNumber(lessons, lang) }) })
    );

    if (!level.enabled) {
      return el(
        'div',
        {
          class:
            'surface flex items-start gap-4 p-5 opacity-80 dark:opacity-70',
          'aria-disabled': 'true',
        },
        badge(level.name, false),
        el(
          'div.min-w-0.flex-1',
          {},
          el(
            'div.flex.flex-wrap.items-center.gap-2',
            {},
            el('h2', { class: 'text-lg font-semibold', text: level.name }),
            el(
              'span',
              { class: 'chip bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300' },
              icon('lock', 'h-3.5 w-3.5'),
              el('span', { text: t('levels.comingSoon') })
            )
          ),
          meta,
          el('p', { class: 'mt-3 text-sm text-ink-500 dark:text-ink-400', text: t('levels.comingSoonNote') })
        )
      );
    }

    const started = learned > 0 || state.resume.has(level.id);
    return el(
      'button',
      {
        type: 'button',
        class:
          'surface flex w-full items-start gap-4 p-5 text-start transition hover:border-brand-300 hover:shadow-card-lg dark:hover:border-brand-500/40',
        on: {
          click: async () => {
            await updateProfile({ level: level.id });
            try {
              await loadVocabulary(level.id);
              const resume = resumePoint(level.id);
              if (started && resume) {
                navigate(`/level/${level.id}/lesson/${resume.lesson}?w=${resume.wordIndex}`);
                return;
              }
            } catch {
              /* fall through to the lesson list */
            }
            navigate(`/level/${level.id}`);
          },
        },
      },
      badge(level.name, true),
      el(
        'div.min-w-0.flex-1',
        {},
        el(
          'div.flex.flex-wrap.items-center.gap-2',
          {},
          el('h2', { class: 'text-lg font-semibold', text: level.name }),
          state.user?.level === level.id
            ? el('span', {
                class: 'chip bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200',
                text: t('home.currentLevel'),
              })
            : null
        ),
        meta,
        el(
          'div.mt-4',
          {},
          progressBar(learned, level.total, { label: t('a11y.progressBar') }),
          el('p', {
            class: 'mt-2 text-sm text-ink-500 dark:text-ink-400',
            text: t('levels.progress', {
              learned: formatNumber(learned, lang),
              total: formatNumber(level.total, lang),
            }),
          })
        )
      ),
      el(
        'span',
        { class: 'mt-1 flex items-center gap-1 text-sm font-semibold text-brand-700 dark:text-brand-300' },
        el('span', { text: started ? t('levels.continue') : t('levels.start') }),
        icon('chevronRight', 'h-4 w-4 rtl:rotate-180')
      )
    );
  });

  return frag(pageHeading(t('levels.heading'), t('levels.body')), el('div.grid.gap-3', {}, ...cards));
}

function badge(name, enabled) {
  return el('span', {
    class: `grid h-12 w-12 shrink-0 place-items-center rounded-2xl text-sm font-black ${
      enabled
        ? 'bg-brand-600 text-white dark:bg-brand-500 dark:text-ink-950'
        : 'bg-ink-200 text-ink-500 dark:bg-ink-800 dark:text-ink-400'
    }`,
    text: name,
  });
}
