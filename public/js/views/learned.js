/**
 * Learned words: every ticked word of the current level, grouped by lesson.
 * By design there is no search bar.
 */
import { el, frag, icon } from '../dom.js';
import { locale, t } from '../i18n.js';
import { formatNumber } from '../text.js';
import { getLevelConfig, isLearned, lessonsOf, loadVocabulary, state, translationLanguage } from '../store.js';
import { pageHeading } from '../ui.js';
import { openWordDetail } from './wordDetail.js';
import { stripMarkers } from '../text.js';

export default async function learnedView({ rerender }) {
  const levelId = state.user.level;
  const level = getLevelConfig(levelId);
  const lang = locale();

  if (!level || !level.enabled) return frag(pageHeading(t('learned.heading')), emptyState());

  await loadVocabulary(level.id);
  const lessons = lessonsOf(level.id).filter((lesson) => lesson.learned > 0);
  const total = lessons.reduce((sum, lesson) => sum + lesson.learned, 0);

  if (!total) return frag(pageHeading(t('learned.heading')), emptyState());

  const translation = translationLanguage(level.id);

  const groups = lessons.map((lesson) => {
    const words = lesson.words.filter((word) => isLearned(level.id, word.id));
    const items = words.map((word) => {
      const meaning = translation === 'fa' ? word.vocab_meaning_fa : word.meaning;
      return el(
        'li',
        {},
        el(
          'button',
          {
            type: 'button',
            class:
              'flex min-h-[56px] w-full items-center gap-3 px-4 py-3 text-start transition hover:bg-ink-50 dark:hover:bg-ink-800/60',
            'aria-label': t('learned.openWord', { word: stripMarkers(word.vocab) }),
            on: { click: () => openWordDetail(word, level.id, { onChange: rerender }) },
          },
          el(
            'span.min-w-0.flex-1',
            {},
            // German stays LTR, but still sits on the reading-start side in RTL.
            el('span', {
              class: 'block truncate font-semibold rtl:text-right',
              dir: 'ltr',
              lang: 'de',
              text: stripMarkers(word.vocab),
            }),
            meaning
              ? el('span', {
                  class: 'mt-0.5 block truncate text-sm text-ink-500 dark:text-ink-400',
                  dir: translation === 'fa' ? 'rtl' : 'ltr',
                  lang: translation,
                  text: meaning,
                })
              : null
          ),
          icon('chevronRight', 'h-4 w-4 shrink-0 text-ink-400 rtl:rotate-180')
        )
      );
    });

    return el(
      'section',
      {},
      el(
        'div.mb-2.flex.items-baseline.justify-between.gap-2.px-1',
        {},
        el('h2', {
          class: 'text-sm font-bold uppercase tracking-wide text-ink-500 dark:text-ink-400',
          text: t('learned.lesson', { n: formatNumber(lesson.number, lang) }),
        }),
        el('span', {
          class: 'text-xs font-semibold tabular-nums text-ink-400',
          text: t('lessons.progress', {
            learned: formatNumber(lesson.learned, lang),
            total: formatNumber(lesson.size, lang),
          }),
        })
      ),
      el(
        'ul',
        { class: 'surface divide-y divide-ink-200 overflow-hidden dark:divide-ink-800' },
        ...items
      )
    );
  });

  return frag(
    pageHeading(t('learned.heading'), t('learned.count', { count: formatNumber(total, lang) })),
    el('div.space-y-6', {}, ...groups)
  );
}

function emptyState() {
  return el(
    'div.surface.p-10.text-center',
    {},
    el(
      'span',
      {
        class:
          'mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-ink-100 text-ink-400 dark:bg-ink-800 dark:text-ink-500',
      },
      icon('list', 'h-7 w-7')
    ),
    el('h2', { class: 'mt-4 text-lg font-semibold', text: t('learned.empty') }),
    el('p', { class: 'mx-auto mt-2 max-w-xs text-ink-500 dark:text-ink-400', text: t('learned.emptyBody') }),
    el('a', { href: '#/', class: 'btn-primary mt-6', text: t('learned.goLearn') })
  );
}
