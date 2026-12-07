/**
 * Application chrome: theme, header controls, sync indicator, toasts and modals.
 */
import { clear, el, frag, icon } from './dom.js';
import { LANGUAGES, applyTranslations, currentLanguage, direction, languageName, t } from './i18n.js';
import { localPrefs, saveLocalPrefs, state } from './store.js';

const THEMES = ['system', 'light', 'dark'];

/* ---------------------------------- theme --------------------------------- */

export function currentTheme() {
  const theme = state.user?.settings?.theme ?? localPrefs().theme ?? 'system';
  return THEMES.includes(theme) ? theme : 'system';
}

export function applyTheme(theme = currentTheme()) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  saveLocalPrefs({ theme });
  renderThemeToggle();
}

export function initTheme() {
  applyTheme();
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (currentTheme() === 'system') applyTheme('system');
  });
}

function renderThemeToggle() {
  const button = document.getElementById('theme-toggle');
  if (!button) return;
  const dark = document.documentElement.classList.contains('dark');
  clear(button).appendChild(icon(dark ? 'moon' : 'sun'));
  button.setAttribute('aria-label', t('theme.toggle'));
  button.setAttribute('title', `${t('nav.theme')}: ${t(`theme.${currentTheme()}`)}`);
}

/** Cycles system -> light -> dark. */
export function nextTheme() {
  const order = ['system', 'light', 'dark'];
  return order[(order.indexOf(currentTheme()) + 1) % order.length];
}

/* -------------------------------- direction ------------------------------- */

export function applyDocumentLanguage(lang) {
  const dir = direction(lang);
  document.documentElement.lang = lang;
  document.documentElement.dir = dir;
  saveLocalPrefs({ lang });
}

/* --------------------------------- header --------------------------------- */

let onLanguageChange = async () => {};

export function initHeader({ onLanguage, onTheme }) {
  onLanguageChange = onLanguage;
  const header = document.getElementById('app-header');
  header.hidden = false;

  const themeToggle = document.getElementById('theme-toggle');
  themeToggle.addEventListener('click', () => onTheme(nextTheme()));

  clear(document.getElementById('nav-learned')).appendChild(icon('list'));
  clear(document.getElementById('nav-profile')).appendChild(icon('user'));

  renderThemeToggle();
  renderLanguageSwitcher();
  renderSyncIndicator();
}

export function refreshHeader() {
  renderThemeToggle();
  renderLanguageSwitcher();
  renderSyncIndicator();
  applyTranslations(document.getElementById('app-header'));
  applyTranslations(document.querySelector('a[href="#main"]'));
  document.title = t('app.title');
}

function renderLanguageSwitcher() {
  const host = document.getElementById('lang-switcher');
  if (!host) return;
  clear(host);

  const button = el(
    'button.icon-btn',
    {
      type: 'button',
      'aria-haspopup': 'true',
      'aria-expanded': 'false',
      'aria-label': t('nav.language'),
      title: t('nav.language'),
    },
    icon('globe')
  );

  const menu = el('div', {
    class:
      'absolute end-0 top-12 z-40 min-w-[9rem] overflow-hidden rounded-2xl border border-ink-200 bg-white p-1 shadow-card-lg dark:border-ink-800 dark:bg-ink-900',
    role: 'menu',
    hidden: true,
  });

  for (const lang of LANGUAGES) {
    const active = lang === currentLanguage();
    menu.appendChild(
      el(
        'button',
        {
          type: 'button',
          role: 'menuitemradio',
          'aria-checked': String(active),
          class: `flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start text-sm font-medium transition ${
            active ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-200' : 'hover:bg-ink-100 dark:hover:bg-ink-800'
          }`,
          on: {
            click: async () => {
              close();
              if (!active) await onLanguageChange(lang);
            },
          },
        },
        el('span', { text: languageName(lang), lang, dir: direction(lang) }),
        active ? icon('check', 'h-4 w-4') : null
      )
    );
  }

  function open() {
    menu.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('click', onOutside, true);
    document.addEventListener('keydown', onKey);
  }
  function close() {
    menu.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onOutside, true);
    document.removeEventListener('keydown', onKey);
  }
  function onOutside(event) {
    if (!host.contains(event.target)) close();
  }
  function onKey(event) {
    if (event.key === 'Escape') {
      close();
      button.focus();
    }
  }

  button.addEventListener('click', () => (menu.hidden ? open() : close()));
  host.append(button, menu);
}

/* ----------------------------- sync indicator ----------------------------- */

export function renderSyncIndicator() {
  const host = document.getElementById('sync-indicator');
  if (!host) return;
  clear(host);
  const status = state.syncStatus;
  if (status === 'idle') return;

  const config = {
    syncing: { key: 'sync.syncing', iconName: 'spinner', className: 'text-ink-500 dark:text-ink-400', spin: true },
    offline: { key: 'sync.offline', iconName: 'cloudOff', className: 'text-amber-700 dark:text-amber-300' },
    error: { key: 'sync.failed', iconName: 'cloudOff', className: 'text-amber-700 dark:text-amber-300' },
  }[status];
  if (!config) return;

  const glyph = icon(config.iconName, `h-4 w-4 ${config.spin ? 'animate-spin' : ''}`);
  host.appendChild(
    el(
      'span',
      { class: `chip bg-ink-100 dark:bg-ink-800 ${config.className}`, title: t(config.key) },
      glyph,
      el('span.hidden.sm:inline', { text: t(config.key) })
    )
  );
}

/* --------------------------------- toasts --------------------------------- */

export function toast(message, { tone = 'neutral', duration = 3200 } = {}) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const tones = {
    neutral: 'bg-ink-900 text-white dark:bg-ink-100 dark:text-ink-950',
    error: 'bg-rose-600 text-white',
    success: 'bg-emerald-600 text-white',
  };
  const node = el('div', {
    class: `pointer-events-auto max-w-sm rounded-2xl px-4 py-3 text-sm font-medium shadow-card-lg animate-fade-in ${tones[tone] ?? tones.neutral}`,
    role: tone === 'error' ? 'alert' : 'status',
    text: message,
  });
  root.appendChild(node);
  setTimeout(() => {
    node.style.opacity = '0';
    node.style.transition = 'opacity 250ms';
    setTimeout(() => node.remove(), 260);
  }, duration);
}

/* --------------------------------- modals --------------------------------- */

/**
 * Opens a centred dialog. `build(close)` returns the dialog body.
 * Focus is trapped loosely: Escape and the backdrop close it, and focus moves in.
 */
export function openModal(build, { labelledBy } = {}) {
  const root = document.getElementById('modal-root');
  const previouslyFocused = document.activeElement;

  const panel = el('div', {
    class:
      'surface relative z-10 w-full max-w-md animate-pop-in overflow-hidden p-6 shadow-card-lg',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-labelledby': labelledBy,
  });

  const backdrop = el('div', {
    class: 'fixed inset-0 z-40 flex items-center justify-center bg-ink-950/50 p-4 backdrop-blur-sm animate-fade-in',
  });

  function close() {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    document.body.style.overflow = '';
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus();
  }

  function onKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
  }

  panel.appendChild(build(close));
  backdrop.appendChild(panel);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.style.overflow = 'hidden';
  root.appendChild(backdrop);

  panel.querySelector('[data-autofocus]')?.focus?.();
  return close;
}

/* ------------------------------- celebration ------------------------------ */

/** Lesson-complete celebration, with confetti unless motion is reduced. */
export function celebrate({ lessonNumber, nextLesson, onNext, onBack }) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  openModal(
    (close) =>
      frag(
        !reduced ? confetti() : null,
        el(
          'div.relative.text-center',
          {},
          el(
            'div',
            {
              class:
                'mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
            },
            icon('sparkle', 'h-8 w-8')
          ),
          el('h2', {
            id: 'celebrate-title',
            class: 'mt-4 text-2xl font-bold tracking-tight',
            text: t('celebrate.heading', { n: lessonNumber }),
          }),
          el('p', {
            class: 'mt-2 text-ink-600 dark:text-ink-300',
            text: nextLesson ? t('celebrate.unlocked', { n: nextLesson }) : t('celebrate.levelDone'),
          }),
          el(
            'div.mt-6.flex.flex-col.gap-2',
            {},
            nextLesson
              ? el('button.btn-primary', {
                  type: 'button',
                  'data-autofocus': '',
                  text: t('celebrate.nextLesson', { n: nextLesson }),
                  on: {
                    click: () => {
                      close();
                      onNext?.(nextLesson);
                    },
                  },
                })
              : null,
            el('button.btn-secondary', {
              type: 'button',
              'data-autofocus': nextLesson ? null : '',
              text: t('celebrate.backToLessons'),
              on: {
                click: () => {
                  close();
                  onBack?.();
                },
              },
            })
          )
        )
      ),
    { labelledBy: 'celebrate-title' }
  );
}

function confetti() {
  const colors = ['#3b63f6', '#22c55e', '#f59e0b', '#ec4899', '#06b6d4'];
  const host = el('div', { class: 'pointer-events-none absolute inset-0 overflow-hidden', 'aria-hidden': 'true' });
  for (let i = 0; i < 28; i += 1) {
    const dx = `${Math.round((Math.random() - 0.5) * 320)}px`;
    const dy = `${Math.round(120 + Math.random() * 260)}px`;
    host.appendChild(
      el('span', {
        class: 'absolute top-0 h-2 w-2 rounded-sm animate-confetti',
        style: {
          left: `${Math.round(Math.random() * 100)}%`,
          background: colors[i % colors.length],
          animationDelay: `${Math.random() * 0.35}s`,
          '--dx': dx,
          '--dy': dy,
          '--dr': `${Math.round(Math.random() * 720 - 360)}deg`,
        },
      })
    );
  }
  return host;
}

/* ------------------------------ page helpers ------------------------------ */

export function pageHeading(title, subtitle) {
  return el(
    'div.mb-6',
    {},
    el('h1', { class: 'text-2xl font-bold tracking-tight sm:text-3xl', text: title }),
    subtitle ? el('p', { class: 'mt-2 text-ink-600 dark:text-ink-300', text: subtitle }) : null
  );
}

export function backLink(href, label) {
  return el(
    'a',
    {
      href,
      class:
        'mb-4 inline-flex min-h-[44px] items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-ink-900 dark:text-ink-300 dark:hover:text-white',
    },
    icon(direction() === 'rtl' ? 'chevronRight' : 'chevronLeft', 'h-4 w-4'),
    el('span', { text: label })
  );
}

export function errorState(message, { onRetry } = {}) {
  return el(
    'div.surface.p-8.text-center',
    {},
    el('h2', { class: 'text-lg font-semibold', text: t('errors.heading') }),
    el('p', { class: 'mt-2 text-ink-600 dark:text-ink-300', text: message }),
    onRetry
      ? el('button.btn-primary.mt-6', { type: 'button', text: t('errors.retry'), on: { click: onRetry } })
      : null
  );
}

export function loadingState() {
  return el(
    'div.space-y-4',
    { 'aria-busy': 'true', 'aria-label': t('a11y.loading') },
    el('div', { class: 'skeleton h-8 w-2/3' }),
    el('div', { class: 'skeleton h-36 w-full' }),
    el('div', { class: 'skeleton h-36 w-full' })
  );
}
