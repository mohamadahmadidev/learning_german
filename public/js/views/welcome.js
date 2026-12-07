/**
 * Welcome screen: start fresh (the server mints a code) or continue with an
 * existing code from another device.
 */
import { ApiError } from '../api.js';
import { el, frag, icon } from '../dom.js';
import { currentLanguage, t } from '../i18n.js';
import { navigate } from '../router.js';
import { createUser, signInWithCode } from '../store.js';

const CODE_PATTERN = /^[A-Za-z0-9]{10,12}$/;

export default function welcomeView() {
  const error = el('p', {
    class: 'mt-2 text-sm font-medium text-rose-600 dark:text-rose-400',
    role: 'alert',
    hidden: true,
  });

  const startButton = el(
    'button.btn-primary',
    { type: 'button', class: 'w-full' },
    el('span', { text: t('welcome.start') })
  );

  const codeInput = el('input', {
    type: 'text',
    id: 'code-input',
    class: 'field font-mono tracking-wider',
    dir: 'ltr',
    autocomplete: 'off',
    autocapitalize: 'none',
    spellcheck: 'false',
    inputmode: 'text',
    maxlength: '12',
    placeholder: t('welcome.codePlaceholder'),
    'aria-describedby': 'code-error',
  });
  error.id = 'code-error';

  const codeForm = el(
    'form.mt-4.space-y-3',
    { hidden: true, novalidate: true },
    el('label', { class: 'block text-sm font-semibold', for: 'code-input', text: t('welcome.codeLabel') }),
    codeInput,
    error,
    el(
      'div.flex.gap-2',
      {},
      el('button.btn-primary', { type: 'submit', class: 'flex-1', text: t('welcome.continue') }),
      el('button.btn-ghost', {
        type: 'button',
        text: t('welcome.cancel'),
        on: {
          click: () => {
            codeForm.hidden = true;
            revealButton.hidden = false;
            error.hidden = true;
            revealButton.focus();
          },
        },
      })
    )
  );

  const revealButton = el('button.btn-secondary', {
    type: 'button',
    class: 'mt-3 w-full',
    text: t('welcome.haveCode'),
    on: {
      click: () => {
        revealButton.hidden = true;
        codeForm.hidden = false;
        codeInput.focus();
      },
    },
  });

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  startButton.addEventListener('click', async () => {
    startButton.disabled = true;
    startButton.textContent = t('welcome.creating');
    error.hidden = true;
    try {
      await createUser({ lang: currentLanguage() });
      navigate('/levels');
    } catch (err) {
      startButton.disabled = false;
      startButton.textContent = t('welcome.start');
      showError(err instanceof ApiError ? err.message : t('errors.heading'));
    }
  });

  codeForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const code = codeInput.value.trim();
    error.hidden = true;
    if (!CODE_PATTERN.test(code)) {
      showError(t('welcome.invalidCode'));
      codeInput.focus();
      return;
    }
    const submit = codeForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      await signInWithCode(code);
      navigate('/');
    } catch (err) {
      submit.disabled = false;
      showError(err instanceof ApiError && err.status === 404 ? t('welcome.notFound') : t('errors.heading'));
      codeInput.focus();
      codeInput.select();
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
      startButton,
      revealButton,
      codeForm
    ),
    el('ul', { class: 'mx-auto mt-8 max-w-md space-y-3 text-sm' }, ...features)
  );
}
