/**
 * Home: current level at a glance plus "continue where you left off".
 */
import { el, frag, icon, progressBar } from '../dom.js';
import { locale, t } from '../i18n.js';
import { navigate } from '../router.js';
import { formatNumber } from '../text.js';
import {
  getLevelConfig,
  lessonCount,
  levelStatus,
  loadVocabulary,
  resumePoint,
  state,
} from '../store.js';
import { pageHeading } from '../ui.js';

export default async function homeView() {
  const levelId = state.user.level;
  const level = getLevelConfig(levelId);
  if (!level || !level.enabled) {
    navigate('/levels', { replace: true });
    return el('div');
  }

  await loadVocabulary(levelId);
  const status = levelStatus(levelId);
  const resume = resumePoint(levelId);
  const lang = locale();
  const done = status.learnedCount >= status.total;

  const continueCard = el(
    'section.surface.p-6',
    { class: 'animate-fade-in' },
    el(
      'div.flex.items-center.justify-between.gap-4',
      {},
      el(
        'div',
        {},
        el('p', {
          class: 'text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300',
          text: t('home.currentLevel'),
        }),
        el('h2', { class: 'mt-1 text-2xl font-bold', text: level.name })
      ),
      el(
        'a',
        {
          href: '#/levels',
          class: 'btn-ghost text-sm',
          text: t('profile.switchLevel'),
        }
      )
    ),
    el(
      'div.mt-5',
      {},
      progressBar(status.learnedCount, status.total, { label: t('a11y.progressBar') }),
      el('p', {
        class: 'mt-2 text-sm text-ink-600 dark:text-ink-300',
        text: t('levels.progress', {
          learned: formatNumber(status.learnedCount, lang),
          total: formatNumber(status.total, lang),
        }),
      })
    ),
    done
      ? el('p', { class: 'mt-5 font-medium text-emerald-700 dark:text-emerald-300', text: t('home.allDone') })
      : el(
          'div.mt-6',
          {},
          el(
            'button.btn-primary',
            {
              type: 'button',
              class: 'w-full',
              on: { click: () => navigate(`/level/${levelId}/lesson/${resume.lesson}?w=${resume.wordIndex}`) },
            },
            el('span', { text: t('home.continueLearning') }),
            icon('arrowRight', 'h-5 w-5 rtl:rotate-180')
          ),
          el('p', {
            class: 'mt-2 text-center text-sm text-ink-500 dark:text-ink-400',
            text: t('home.lessonProgress', {
              n: formatNumber(resume.lesson, lang),
              i: formatNumber(resume.wordIndex + 1, lang),
              total: formatNumber(resume.total, lang),
            }),
          })
        )
  );

  const links = el(
    'div.mt-4.grid.gap-3',
    { class: 'sm:grid-cols-2' },
    tile(`#/level/${levelId}`, 'list', t('nav.lessons'), t('levels.lessons', { count: formatNumber(lessonCount(levelId), lang) })),
    tile('#/learned', 'check', t('nav.learned'), t('learned.count', { count: formatNumber(status.learnedCount, lang) }))
  );

  const greeting = state.user.username
    ? t('home.greetingNamed', { name: state.user.username })
    : `${t('home.greeting')}!`;

  return frag(pageHeading(greeting, t('app.tagline')), continueCard, links);
}

function tile(href, iconName, title, subtitle) {
  return el(
    'a',
    {
      href,
      class:
        'surface flex items-center gap-4 p-5 transition hover:border-brand-300 hover:shadow-card-lg dark:hover:border-brand-500/40',
    },
    el(
      'span',
      {
        class:
          'grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
      },
      icon(iconName)
    ),
    el(
      'span.min-w-0',
      {},
      el('span', { class: 'block font-semibold', text: title }),
      el('span', { class: 'block text-sm text-ink-500 dark:text-ink-400', text: subtitle })
    ),
    icon('chevronRight', 'ms-auto h-5 w-5 shrink-0 text-ink-400 rtl:rotate-180')
  );
}
