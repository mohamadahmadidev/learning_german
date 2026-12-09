/**
 * Profile and settings: username, backup code, interface language, translation
 * language, audio speed, appearance and level.
 */
import { ApiError } from '../api.js';
import { el, frag, icon } from '../dom.js';
import { LANGUAGES, currentLanguage, direction, languageName, locale, t } from '../i18n.js';
import { navigate } from '../router.js';
import { formatDate } from '../text.js';
import { getLevelConfig, signOut, state, updateProfile } from '../store.js';
import { applyTheme, openModal, pageHeading, toast } from '../ui.js';

const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{2,23}$/;

export default function profileView({ rerender, onLanguage }) {
  const user = state.user;
  const level = getLevelConfig(user.level);

  /* ------------------------------- username ------------------------------ */

  const usernameCard = user.username
    ? el(
        'section.surface.p-5',
        {},
        el('h2', { class: 'font-semibold', text: t('profile.yourUsername') }),
        el('p', { class: 'mt-1 text-sm text-ink-500 dark:text-ink-400', text: t('profile.usernameNote') }),
        el('code', {
          class:
            'mt-4 block select-all break-all rounded-2xl bg-ink-100 px-4 py-3 text-center text-lg font-bold tracking-wide dark:bg-ink-800',
          dir: 'ltr',
          text: user.username,
        }),
        el('p', {
          class: 'mt-4 text-xs text-ink-400 dark:text-ink-500',
          text: t('profile.created', { date: formatDate(user.created_at, locale()) }),
        })
      )
    : usernameSetupCard(rerender);

  /* --------------------------------- code -------------------------------- */

  const codeBox = el('code', {
    class:
      'block select-all break-all rounded-2xl bg-ink-100 px-4 py-3 text-center text-lg font-bold tracking-[0.2em] dark:bg-ink-800',
    dir: 'ltr',
    text: user.id,
  });

  const copyButton = el(
    'button.btn-secondary',
    {
      type: 'button',
      class: 'mt-3 w-full',
      on: {
        click: async () => {
          try {
            await navigator.clipboard.writeText(user.id);
          } catch {
            // Clipboard is blocked (older Safari, insecure context): select instead.
            const range = document.createRange();
            range.selectNodeContents(codeBox);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
          }
          toast(t('profile.copied'), { tone: 'success', duration: 1800 });
        },
      },
    },
    icon('copy'),
    el('span', { text: t('profile.copy') })
  );

  const codeCard = el(
    'section.surface.mt-4.p-5',
    {},
    el('h2', { class: 'font-semibold', text: t('profile.yourCode') }),
    el('p', { class: 'mt-1 text-sm text-ink-500 dark:text-ink-400', text: t('profile.codeNote') }),
    el('div.mt-4', {}, codeBox),
    copyButton
  );

  /* ------------------------------- settings ------------------------------ */

  const rows = [
    settingRow(
      t('profile.interfaceLanguage'),
      null,
      segmented(
        LANGUAGES.map((code) => ({ value: code, label: languageName(code), dir: direction(code), lang: code })),
        currentLanguage(),
        (value) => onLanguage(value)
      )
    ),
  ];

  // Only the German interface needs an explicit translation language.
  if (currentLanguage() === 'de') {
    const available = level?.translations ?? ['en'];
    rows.push(
      settingRow(
        t('profile.translationLanguage'),
        t('profile.translationNote'),
        segmented(
          available.map((code) => ({ value: code, label: languageName(code), dir: direction(code), lang: code })),
          state.user.settings.translationLang ?? 'fa',
          async (value) => {
            await updateProfile({ settings: { translationLang: value } });
            rerender();
          }
        )
      )
    );
  }

  rows.push(
    settingRow(
      t('profile.audioSpeed'),
      null,
      segmented(
        [
          { value: 'normal', label: t('profile.audioNormal') },
          { value: 'slow', label: t('profile.audioSlow') },
        ],
        state.user.settings.audioRate ?? 'normal',
        async (value) => {
          await updateProfile({ settings: { audioRate: value } });
          rerender();
        }
      )
    ),
    settingRow(
      t('profile.theme'),
      null,
      segmented(
        [
          { value: 'system', label: t('theme.system') },
          { value: 'light', label: t('theme.light') },
          { value: 'dark', label: t('theme.dark') },
        ],
        state.user.settings.theme ?? 'system',
        async (value) => {
          await updateProfile({ settings: { theme: value } });
          applyTheme(value);
          rerender();
        }
      )
    ),
    settingRow(
      t('profile.level'),
      null,
      el(
        'a',
        { href: '#/levels', class: 'btn-secondary' },
        el('span', { text: level ? level.name : t('home.chooseLevel') }),
        icon('chevronRight', 'h-4 w-4 rtl:rotate-180')
      )
    )
  );

  const settingsCard = el(
    'section.surface.mt-4.divide-y.divide-ink-200.overflow-hidden',
    { class: 'dark:divide-ink-800' },
    el('h2', { class: 'px-5 pb-3 pt-5 font-semibold', text: t('profile.settings') }),
    ...rows
  );

  /* ------------------------------- sign out ------------------------------ */

  const signOutCard = el(
    'section.mt-4.text-center',
    {},
    el('button.btn-ghost', {
      type: 'button',
      class: 'text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-500/10',
      text: t('profile.signOut'),
      on: { click: confirmSignOut },
    }),
    el('p', { class: 'mt-1 text-xs text-ink-400 dark:text-ink-500', text: t('profile.signOutNote') })
  );

  function confirmSignOut() {
    const identity = user.username || user.id;
    openModal(
      (close) =>
        frag(
          el('h2', { id: 'signout-title', class: 'text-lg font-bold', text: t('profile.signOut') }),
          el('p', { class: 'mt-2 text-ink-600 dark:text-ink-300', text: t('profile.signOutConfirm') }),
          el(
            'div.mt-4',
            {},
            el('code', {
              class: 'block rounded-xl bg-ink-100 px-3 py-2 text-center font-bold tracking-wide dark:bg-ink-800',
              dir: 'ltr',
              text: identity,
            })
          ),
          el(
            'div.mt-6.flex.gap-2',
            {},
            el('button.btn-secondary', {
              type: 'button',
              class: 'flex-1',
              'data-autofocus': '',
              text: t('profile.cancel'),
              on: { click: close },
            }),
            el('button.btn', {
              type: 'button',
              class: 'flex-1 bg-rose-600 text-white hover:bg-rose-700',
              text: t('profile.confirm'),
              on: {
                click: () => {
                  close();
                  signOut();
                  navigate('/');
                },
              },
            })
          )
        ),
      { labelledBy: 'signout-title' }
    );
  }

  return frag(pageHeading(t('profile.heading')), usernameCard, codeCard, settingsCard, signOutCard);
}

function usernameSetupCard(rerender) {
  const error = el('p', {
    class: 'mt-2 text-sm font-medium text-rose-600 dark:text-rose-400',
    role: 'alert',
    hidden: true,
  });
  const input = el('input', {
    type: 'text',
    id: 'profile-username',
    class: 'field font-mono tracking-wide',
    dir: 'ltr',
    autocomplete: 'username',
    autocapitalize: 'none',
    spellcheck: 'false',
    maxlength: '24',
    placeholder: t('welcome.usernamePlaceholder'),
  });

  const form = el(
    'form.mt-4.space-y-3',
    { novalidate: true },
    input,
    el('p', { class: 'text-xs text-ink-500 dark:text-ink-400', text: t('welcome.usernameHint') }),
    error,
    el('button.btn-primary', { type: 'submit', class: 'w-full', text: t('profile.saveUsername') })
  );

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = input.value.trim();
    error.hidden = true;
    if (!USERNAME_PATTERN.test(username)) {
      error.textContent = t('welcome.invalidUsername');
      error.hidden = false;
      input.focus();
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await updateProfile({ username });
      toast(t('profile.usernameSaved'), { tone: 'success', duration: 1800 });
      rerender();
    } catch (err) {
      submit.disabled = false;
      error.textContent =
        err instanceof ApiError && err.code === 'username_taken'
          ? t('welcome.usernameTaken')
          : t('welcome.invalidUsername');
      error.hidden = false;
      input.focus();
    }
  });

  return el(
    'section.surface.p-5',
    {},
    el('h2', { class: 'font-semibold', text: t('profile.chooseUsername') }),
    el('p', { class: 'mt-1 text-sm text-ink-500 dark:text-ink-400', text: t('profile.chooseUsernameNote') }),
    form
  );
}

function settingRow(label, hint, control) {
  return el(
    'div.flex.flex-col.gap-3.px-5.py-4',
    { class: 'sm:flex-row sm:items-center sm:justify-between' },
    el(
      'div.min-w-0',
      {},
      el('span', { class: 'block font-medium', text: label }),
      hint ? el('span', { class: 'mt-0.5 block text-sm text-ink-500 dark:text-ink-400', text: hint }) : null
    ),
    el('div.shrink-0', {}, control)
  );
}

/** Radio group styled as a segmented control. */
function segmented(options, value, onChange) {
  const group = el('div', {
    class: 'inline-flex rounded-2xl bg-ink-100 p-1 dark:bg-ink-800',
    role: 'radiogroup',
  });
  for (const option of options) {
    const active = option.value === value;
    group.appendChild(
      el('button', {
        type: 'button',
        role: 'radio',
        'aria-checked': String(active),
        lang: option.lang,
        dir: option.dir,
        class: `min-h-[44px] rounded-xl px-3.5 text-sm font-semibold transition ${
          active
            ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-950 dark:text-white'
            : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'
        }`,
        text: option.label,
        on: { click: () => !active && onChange(option.value) },
      })
    );
  }
  return group;
}
