/**
 * Lesson list for a level: progress per lesson and why a lesson is locked.
 */
import { el, frag, icon, progressBar } from '../dom.js';
import { locale, t } from '../i18n.js';
import { navigate } from '../router.js';
import { formatNumber } from '../text.js';
import { getLevelConfig, lessonStartIndex, lessonsOf, levelStatus, loadVocabulary } from '../store.js';
import { backLink, pageHeading, toast } from '../ui.js';

export default async function lessonsView({ params }) {
  const level = getLevelConfig(params.levelId);
  if (!level || !level.enabled) {
    navigate('/levels', { replace: true });
    return el('div');
  }

  await loadVocabulary(level.id);
  const lessons = lessonsOf(level.id);
  const status = levelStatus(level.id);
  const lang = locale();

  const cards = lessons.map((lesson) => {
    const label = t('lessons.lesson', { n: formatNumber(lesson.number, lang) });
    const counts = t('lessons.progress', {
      learned: formatNumber(lesson.learned, lang),
      total: formatNumber(lesson.size, lang),
    });

    if (!lesson.unlocked) {
      return el(
        'div',
        {
          class: 'surface flex items-center gap-4 p-4 opacity-75',
          'aria-disabled': 'true',
        },
        numberBadge(lesson, lang),
        el(
          'div.min-w-0.flex-1',
          {},
          el('h2', { class: 'font-semibold', text: label }),
          el('p', {
            class: 'mt-0.5 text-sm text-ink-500 dark:text-ink-400',
            text: t('lessons.lockedWhy', { n: formatNumber(lesson.number - 1, lang) }),
          })
        ),
        el(
          'span',
          {
            class: 'chip shrink-0 bg-ink-100 text-ink-500 dark:bg-ink-800 dark:text-ink-400',
            'aria-label': t('lessons.locked'),
          },
          icon('lock', 'h-4 w-4')
        )
      );
    }

    const statusChip = lesson.complete
      ? el(
          'span',
          { class: 'chip bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300' },
          icon('check', 'h-3.5 w-3.5'),
          el('span', { text: t('lessons.complete') })
        )
      : el('span', {
          class: 'chip bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300',
          text: lesson.learned > 0 ? t('lessons.inProgress') : t('lessons.notStarted'),
        });

    const startAt = lessonStartIndex(level.id, lesson.number);
    const href =
      startAt > 0
        ? `#/level/${level.id}/lesson/${lesson.number}?w=${startAt}`
        : `#/level/${level.id}/lesson/${lesson.number}`;

    return el(
      'a',
      {
        href,
        class:
          'surface flex items-center gap-4 p-4 transition hover:border-brand-300 hover:shadow-card-lg dark:hover:border-brand-500/40',
        'aria-label': t('lessons.open', { n: formatNumber(lesson.number, lang) }),
      },
      numberBadge(lesson, lang),
      el(
        'div.min-w-0.flex-1',
        {},
        el(
          'div.flex.flex-wrap.items-center.gap-2',
          {},
          el('h2', { class: 'font-semibold', text: label }),
          statusChip
        ),
        el(
          'div.mt-2.flex.items-center.gap-3',
          {},
          progressBar(lesson.learned, lesson.size, { label: t('a11y.progressBar'), className: 'flex-1' }),
          el('span', { class: 'shrink-0 text-xs font-semibold tabular-nums text-ink-500 dark:text-ink-400', text: counts })
        )
      ),
      icon('chevronRight', 'h-5 w-5 shrink-0 text-ink-400 rtl:rotate-180')
    );
  });

  const header = el(
    'section.surface.mb-6.p-5',
    {},
    el(
      'div.flex.items-baseline.justify-between.gap-3',
      {},
      el('h2', { class: 'font-semibold', text: t('nav.lessons') }),
      el('span', {
        class: 'text-sm font-semibold tabular-nums text-ink-500 dark:text-ink-400',
        text: t('lessons.progress', {
          learned: formatNumber(status.learnedCount, lang),
          total: formatNumber(status.total, lang),
        }),
      })
    ),
    el('div.mt-3', {}, progressBar(status.learnedCount, status.total, { label: t('a11y.progressBar') })),
    el('p', {
      class: 'mt-2 text-sm text-ink-500 dark:text-ink-400',
      text: t('lessons.levelProgress', {
        learned: formatNumber(status.learnedCount, lang),
        total: formatNumber(status.total, lang),
      }),
    })
  );

  return frag(
    backLink('#/levels', t('nav.levels')),
    pageHeading(t('lessons.heading', { level: level.name })),
    header,
    el('div.grid.gap-3', {}, ...cards)
  );
}

function numberBadge(lesson, lang) {
  const complete = lesson.complete;
  const unlocked = lesson.unlocked;
  return el('span', {
    class: `grid h-11 w-11 shrink-0 place-items-center rounded-2xl text-base font-bold tabular-nums ${
      complete
        ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-ink-950'
        : unlocked
          ? 'bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200'
          : 'bg-ink-200 text-ink-500 dark:bg-ink-800 dark:text-ink-400'
    }`,
    text: formatNumber(lesson.number, lang),
    'aria-hidden': 'true',
  });
}

/** Shown when someone deep-links into a locked lesson. */
export function lockedNotice() {
  toast(t('errors.lessonLocked'), { tone: 'error' });
}
