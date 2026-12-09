/**
 * Welcome screen: create an account with a username, or continue with an
 * existing username (or the backup code from Profile).
 */
import { ApiError } from '../api.js';
import { el, frag, icon } from '../dom.js';
import { currentLanguage, t } from '../i18n.js';
import { navigate } from '../router.js';
import { createUser, signInWithUsernameOrCode } from '../store.js';

const USERNAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{2,23}$/;
const CODE_PATTERN = /^[A-Za-z0-9]{10,12}$/;

export default function welcomeView() {
  const createError = el('p', {
    class: 'mt-2 text-sm font-medium text-rose-600 dark:text-rose-400',
    role: 'alert',
    hidden: true,
  });
  const continueError = el('p', {
    class: 'mt-2 text-sm font-medium text-rose-600 dark:text-rose-400',
    role: 'alert',
    hidden: true,
  });

  const usernameInput = el('input', {
    type: 'text',
    id: 'username-input',
    class: 'field font-mono tracking-wide',
    dir: 'ltr',
    autocomplete: 'username',
    autocapitalize: 'none',
    spellcheck: 'false',
    maxlength: '24',
    placeholder: t('welcome.usernamePlaceholder'),
    'aria-describedby': 'username-error',
  });
  createError.id = 'username-error';

  const startForm = el(
    'form.space-y-3',
    { novalidate: true },
    el('label', {
      class: 'block text-sm font-semibold',
      for: 'username-input',
      text: t('welcome.usernameLabel'),
    }),
    usernameInput,
    el('p', {
      class: 'text-xs text-ink-500 dark:text-ink-400',
      text: t('welcome.usernameHint'),
    }),
    createError,
    el(
      'button.btn-primary',
      { type: 'submit', class: 'w-full' },
      el('span', { text: t('welcome.start') })
    )
  );

  const loginInput = el('input', {
    type: 'text',
    id: 'login-input',
    class: 'field font-mono tracking-wider',
    dir: 'ltr',
    autocomplete: 'username',
    autocapitalize: 'none',
    spellcheck: 'false',
    maxlength: '24',
    placeholder: t('welcome.loginPlaceholder'),
    'aria-describedby': 'login-error',
  });
  continueError.id = 'login-error';

  const continueForm = el(
    'form.mt-4.space-y-3',
    { hidden: true, novalidate: true },
    el('label', { class: 'block text-sm font-semibold', for: 'login-input', text: t('welcome.loginLabel') }),
    loginInput,
    continueError,
    el(
      'div.flex.gap-2',
      {},
      el('button.btn-primary', { type: 'submit', class: 'flex-1', text: t('welcome.continue') }),
      el('button.btn-ghost', {
        type: 'button',
        text: t('welcome.cancel'),
        on: {
          click: () => {
            continueForm.hidden = true;
            revealButton.hidden = false;
            continueError.hidden = true;
            revealButton.focus();
          },
        },
      })
    )
  );

  const revealButton = el('button.btn-secondary', {
    type: 'button',
    class: 'mt-3 w-full',
    text: t('welcome.haveAccount'),
    on: {
      click: () => {
        revealButton.hidden = true;
        continueForm.hidden = false;
        loginInput.focus();
      },
    },
  });

  function showCreateError(message) {
    createError.textContent = message;
    createError.hidden = false;
  }

  function showContinueError(message) {
    continueError.textContent = message;
    continueError.hidden = false;
  }

  startForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const username = usernameInput.value.trim();
    createError.hidden = true;
    if (!USERNAME_PATTERN.test(username)) {
      showCreateError(t('welcome.invalidUsername'));
      usernameInput.focus();
      return;
    }
    const submit = startForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    submit.textContent = t('welcome.creating');
    try {
      await createUser({ lang: currentLanguage(), username });
      navigate('/levels');
    } catch (err) {
      submit.disabled = false;
      submit.textContent = t('welcome.start');
      if (err instanceof ApiError && err.code === 'username_taken') {
        showCreateError(t('welcome.usernameTaken'));
      } else if (err instanceof ApiError && err.code === 'invalid_username') {
        showCreateError(t('welcome.invalidUsername'));
      } else {
        showCreateError(err instanceof ApiError ? err.message : t('errors.heading'));
      }
      usernameInput.focus();
      usernameInput.select();
    }
  });

  continueForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const value = loginInput.value.trim();
    continueError.hidden = true;
    if (!USERNAME_PATTERN.test(value) && !CODE_PATTERN.test(value)) {
      showContinueError(t('welcome.invalidLogin'));
      loginInput.focus();
      return;
    }
    const submit = continueForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await signInWithUsernameOrCode(value);
      navigate('/');
    } catch (err) {
      submit.disabled = false;
      showContinueError(
        err instanceof ApiError && err.status === 404 ? t('welcome.notFound') : t('errors.heading')
      );
      loginInput.focus();
      loginInput.select();
    }
  });

  const features = ['welcome.feature1', 'welcome.feature2', 'welcome.feature3'].map((key) =>
    el(
      'li.flex.items-start.gap-3',
      {},
      el(
        'span',
        {
          class:
            'mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-100 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
        },
        icon('check', 'h-3.5 w-3.5')
      ),
      el('span', { class: 'text-ink-700 dark:text-ink-200', text: t(key) })
    )
  );

  return frag(
    el(
      'section.mx-auto.max-w-xl.pt-6.text-center',
      { class: 'animate-fade-in' },
      el(
        'span',
        {
          class:
            'inline-flex items-center gap-2 rounded-full bg-brand-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-brand-700 dark:bg-brand-500/15 dark:text-brand-200',
          text: t('app.title'),
        }
      ),
      el('h1', {
        class: 'mt-5 text-balance text-3xl font-bold tracking-tight sm:text-4xl',
        text: t('welcome.heading'),
      }),
      el('p', { class: 'mx-auto mt-4 max-w-md text-ink-600 dark:text-ink-300', text: t('welcome.body') })
    ),
    el(
      'section.surface.mx-auto.mt-8.max-w-md.p-6',
      { class: 'animate-fade-in' },
      startForm,
      revealButton,
      continueForm
    ),
    el('ul', { class: 'mx-auto mt-8 max-w-md space-y-3 text-sm' }, ...features)
  );
}
