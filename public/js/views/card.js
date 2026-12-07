/**
 * Flip card view: one word at a time inside a lesson.
 *
 * Front: the German headword plus audio. Back: meaning, example sentence with
 * the target word highlighted, and the translation. Navigation inside an
 * unlocked lesson is free; only the next lesson is gated.
 */
import { el, frag, icon, progressBar } from '../dom.js';
import { isRtl, locale, t } from '../i18n.js';
import { navigate } from '../router.js';
import { isAudioAvailable, speak, stopSpeaking } from '../audio.js';
import { formatNumber, renderMarkedText, speakableSentence, speakableWord, stripMarkers } from '../text.js';
import {
  getLevelConfig,
  isLearned,
  lessonsOf,
  loadVocabulary,
  setLearned,
  state,
  translationLanguage,
  updateProfile,
} from '../store.js';
import { backLink, celebrate, toast } from '../ui.js';

const AUDIO_HINT_KEY = 'lg.audioHintShown';

export default async function cardView({ params, query }) {
  const level = getLevelConfig(params.levelId);
  if (!level || !level.enabled) {
    navigate('/levels', { replace: true });
    return el('div');
  }

  await loadVocabulary(level.id);
  const lessons = lessonsOf(level.id);
  const lesson = lessons.find((item) => item.number === Number(params.lesson));

  if (!lesson) {
    navigate(`/level/${level.id}`, { replace: true });
    return el('div');
  }
  if (!lesson.unlocked) {
    toast(t('errors.lessonLocked'), { tone: 'error' });
    navigate(`/level/${level.id}`, { replace: true });
    return el('div');
  }

  const words = lesson.words;
  let index = clamp(Number.parseInt(query.w ?? '0', 10) || 0, 0, words.length - 1);
  let flipped = false;
  let showBoth = Boolean(state.user?.settings?.showBothTranslations);

  maybeShowAudioHint();

  /* ------------------------------- structure ------------------------------ */

  const positionLabel = el('span', { class: 'text-sm font-semibold tabular-nums text-ink-500 dark:text-ink-400' });
  const learnedChip = el('span', { class: 'chip', hidden: true });
  const lessonBar = progressBar(0, words.length, { label: t('a11y.progressBar'), className: 'mt-3' });
  const barFill = lessonBar.firstChild;

  const front = el('div', {
    class: 'flip-face flip-face-front surface absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center',
  });
  // Scrolling lives on a child, not the face itself: Safari loses
  // backface-visibility on a scrolling face and the front bleeds through.
  // Short backs sit centred; long ones scroll from the top.
  const back = el('div', { class: 'flip-face flip-face-back surface absolute inset-0' });
  const backScroller = el('div', {
    class: 'flex h-full w-full flex-col overflow-y-auto overscroll-contain rounded-3xl p-6',
  });
  const backBody = el('div', { class: 'my-auto' });

  const inner = el(
    'div',
    {
      class: 'flip-inner relative h-full w-full cursor-pointer select-none rounded-3xl',
      role: 'button',
      tabindex: '0',
      'aria-label': t('card.flip'),
    },
    front,
    back
  );

  const scene = el('div', { class: 'flip-scene h-[24rem] w-full sm:h-[26rem]' }, inner);
  const learnedButton = el('button', { type: 'button', class: 'btn w-full' });

  const prevButton = el(
    'button.icon-btn',
    {
      type: 'button',
      class: 'border border-ink-200 dark:border-ink-800',
      'aria-label': t('card.previous'),
      on: { click: () => go(index - 1) },
    },
    icon(isRtl() ? 'arrowRight' : 'arrowLeft')
  );

  const nextButton = el(
    'button.icon-btn',
    {
      type: 'button',
      class: 'border border-ink-200 dark:border-ink-800',
      'aria-label': t('card.next'),
      on: { click: () => go(index + 1) },
    },
    icon(isRtl() ? 'arrowLeft' : 'arrowRight')
  );

  /* -------------------------------- render ------------------------------- */

  function renderFront(word) {
    front.textContent = '';
    const typeKey = { noun: 'card.typeNoun', verb: 'card.typeVerb' }[word.type] ?? 'card.typeOther';
    front.append(
      el('span', { class: 'chip bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-300', text: t(typeKey) }),
      el('h2', {
        class: 'text-balance text-3xl font-bold tracking-tight sm:text-4xl',
        dir: 'ltr',
        lang: 'de',
        text: stripMarkers(word.vocab),
      }),
      isAudioAvailable() ? speakerButton(speakableWord(word.vocab), t('card.speakWord'), 'lg') : null,
      el('p', { class: 'mt-2 text-sm text-ink-400 dark:text-ink-500', text: t('card.flipHint') })
    );
  }

  function renderBack(word) {
    back.textContent = '';
    backBody.textContent = '';
    backScroller.textContent = '';
    backScroller.appendChild(backBody);
    back.appendChild(backScroller);
    const lang = translationLanguage(level.id);
    const langs = showBoth ? ['en', 'fa'] : [lang];

    backBody.append(
      section(t('card.meaning'), el('div.space-y-1', {}, ...langs.map((code) => meaningLine(word, code)))),
      el('div', { class: 'my-4 h-px bg-ink-200 dark:bg-ink-800' }),
      section(
        t('card.example'),
        el(
          'div',
          {},
          el(
            'div.flex.items-start.gap-2',
            {},
            markedText('p', word.german, { class: 'flex-1 text-lg leading-relaxed', dir: 'ltr', lang: 'de' }),
            isAudioAvailable() ? speakerButton(speakableSentence(word.german), t('card.speakSentence')) : null
          ),
          el('div.mt-3.space-y-2', {}, ...langs.map((code) => translationLine(word, code)))
        )
      ),
      el(
        'div.mt-5.flex.justify-center',
        {},
        el('button.btn-ghost', {
          type: 'button',
          class: 'text-sm',
          text: showBoth ? t('card.hideBoth') : t('card.showBoth'),
          on: {
            click: (event) => {
              event.stopPropagation();
              showBoth = !showBoth;
              updateProfile({ settings: { showBothTranslations: showBoth } });
              renderBack(words[index]);
            },
          },
        })
      )
    );
  }

  function meaningLine(word, code) {
    const value = code === 'fa' ? word.vocab_meaning_fa : word.meaning;
    if (!value) return missingTranslation();
    return el(
      'p',
      { class: 'text-xl font-semibold', dir: code === 'fa' ? 'rtl' : 'ltr', lang: code },
      showBoth ? languageTag(code) : null,
      el('span', { text: value })
    );
  }

  function translationLine(word, code) {
    const value = code === 'fa' ? word.sentence_meaning_fa : word.english;
    if (!value) return missingTranslation();
    const line = el('p', {
      class: 'leading-relaxed text-ink-600 dark:text-ink-300',
      dir: code === 'fa' ? 'rtl' : 'ltr',
      lang: code,
    });
    if (showBoth) line.appendChild(languageTag(code));
    const span = el('span');
    renderMarkedText(span, value);
    line.appendChild(span);
    return line;
  }

  function languageTag(code) {
    return el('span', {
      class: 'me-2 align-middle text-[0.65rem] font-bold uppercase tracking-wide text-ink-400',
      dir: 'ltr',
      text: code,
    });
  }

  function missingTranslation() {
    return el('p', { class: 'text-sm italic text-ink-400 dark:text-ink-500', text: t('card.noTranslation') });
  }

  /** A paragraph whose `** **` marked word is rendered as a highlighted element. */
  function markedText(tag, value, props) {
    const node = el(tag, props);
    renderMarkedText(node, value);
    return node;
  }

  function section(title, body) {
    return el(
      'section',
      {},
      el('h3', {
        class: 'mb-1.5 text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300',
        text: title,
      }),
      body
    );
  }

  function speakerButton(text, label, size = 'md') {
    return el(
      'button.icon-btn',
      {
        type: 'button',
        class:
          size === 'lg'
            ? 'h-14 w-14 bg-brand-50 text-brand-700 hover:bg-brand-100 dark:bg-brand-500/15 dark:text-brand-200 dark:hover:bg-brand-500/25'
            : 'shrink-0 text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/15',
        'aria-label': label,
        title: label,
        on: {
          click: (event) => {
            event.stopPropagation();
            speak(text, { rate: state.user?.settings?.audioRate ?? 'normal' });
          },
        },
      },
      icon('speaker', size === 'lg' ? 'h-7 w-7' : 'h-5 w-5')
    );
  }

  function renderLearnedButton(word) {
    const learned = isLearned(level.id, word.id);
    learnedButton.textContent = '';
    learnedButton.className = learned
      ? 'btn w-full bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-ink-950'
      : 'btn w-full border border-ink-200 bg-white text-ink-800 hover:bg-ink-50 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100 dark:hover:bg-ink-800';
    learnedButton.setAttribute('aria-pressed', String(learned));
    learnedButton.setAttribute('aria-label', learned ? t('card.markNotLearned') : t('card.markLearned'));
    learnedButton.append(
      learned ? checkMark() : el('span', { class: 'h-5 w-5 rounded-full border-2 border-current opacity-40' }),
      el('span', { text: t('card.learned') })
    );
  }

  function renderStatus() {
    const word = words[index];
    const learned = isLearned(level.id, word.id);
    const lang = locale();

    positionLabel.textContent = t('card.position', {
      i: formatNumber(index + 1, lang),
      total: formatNumber(words.length, lang),
    });

    const learnedInLesson = words.filter((item) => isLearned(level.id, item.id)).length;
    barFill.style.width = `${Math.round((learnedInLesson / words.length) * 100)}%`;
    lessonBar.setAttribute('aria-valuenow', String(learnedInLesson));

    learnedChip.hidden = !learned;
    learnedChip.className = 'chip bg-emerald-100 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300';
    learnedChip.textContent = '';
    learnedChip.append(icon('check', 'h-3.5 w-3.5'), el('span', { text: t('card.learned') }));

    prevButton.disabled = index === 0;
    nextButton.disabled = index === words.length - 1;
    renderLearnedButton(word);
  }

  function renderCard() {
    const word = words[index];
    flipped = false;
    inner.classList.remove('is-flipped');
    renderFront(word);
    renderBack(word);
    front.setAttribute('aria-hidden', 'false');
    back.setAttribute('aria-hidden', 'true');
    renderStatus();
  }

  /* ------------------------------- behaviour ------------------------------ */

  function go(nextIndex) {
    const target = clamp(nextIndex, 0, words.length - 1);
    if (target === index) return;
    index = target;
    stopSpeaking();
    window.history.replaceState(null, '', `#/level/${level.id}/lesson/${lesson.number}?w=${index}`);
    renderCard();
  }

  function flip() {
    flipped = !flipped;
    inner.classList.toggle('is-flipped', flipped);
    front.setAttribute('aria-hidden', String(flipped));
    back.setAttribute('aria-hidden', String(!flipped));
  }

  /** The next word still to learn, searching forward then wrapping to the start. */
  function nextUnlearnedIndex(from) {
    for (let step = 1; step <= words.length; step += 1) {
      const candidate = (from + step) % words.length;
      if (!isLearned(level.id, words[candidate].id)) return candidate;
    }
    return -1;
  }

  function toggleLearnedForCurrent() {
    const word = words[index];
    const learned = !isLearned(level.id, word.id);
    setLearned(level.id, word.id, learned);
    renderStatus();

    // Unticking is a correction, not progress, so the card stays put.
    if (!learned) return;

    const target = nextUnlearnedIndex(index);
    if (target === -1) {
      const next = lessons.find((item) => item.number === lesson.number + 1);
      celebrate({
        lessonNumber: lesson.number,
        nextLesson: next ? next.number : null,
        onNext: (n) => navigate(`/level/${level.id}/lesson/${n}`),
        onBack: () => navigate(`/level/${level.id}`),
      });
      return;
    }

    // Wrapping back to a skipped word reads as a glitch without a reason for it.
    if (target < index) {
      const left = words.filter((item) => !isLearned(level.id, item.id)).length;
      toast(t('card.stillToLearn', { count: formatNumber(left, locale()) }));
    }
    // Ticking means "done with this one", so move on once the check is seen.
    setTimeout(() => go(target), 280);
  }

  inner.addEventListener('click', (event) => {
    if (event.target.closest('button, a')) return;
    flip();
  });

  inner.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      flip();
    }
  });

  learnedButton.addEventListener('click', toggleLearnedForCurrent);

  function onKeyDown(event) {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && target.matches('input, textarea, select, [contenteditable]')) return;
    if (document.querySelector('[role="dialog"]')) return;

    const forward = isRtl() ? 'ArrowLeft' : 'ArrowRight';
    const backward = isRtl() ? 'ArrowRight' : 'ArrowLeft';

    if (event.key === forward) {
      event.preventDefault();
      go(index + 1);
    } else if (event.key === backward) {
      event.preventDefault();
      go(index - 1);
    } else if (event.key === ' ' && !(target instanceof HTMLButtonElement) && !(target instanceof HTMLAnchorElement)) {
      event.preventDefault();
      flip();
    }
  }
  document.addEventListener('keydown', onKeyDown);

  // Horizontal swipe on touch devices.
  let startX = 0;
  let startY = 0;
  let swiping = false;
  scene.addEventListener(
    'touchstart',
    (event) => {
      if (event.touches.length !== 1) return;
      startX = event.touches[0].clientX;
      startY = event.touches[0].clientY;
      swiping = true;
    },
    { passive: true }
  );
  scene.addEventListener(
    'touchend',
    (event) => {
      if (!swiping) return;
      swiping = false;
      const touch = event.changedTouches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      const forward = isRtl() ? dx > 0 : dx < 0;
      go(index + (forward ? 1 : -1));
    },
    { passive: true }
  );

  renderCard();

  const node = frag(
    backLink(`#/level/${level.id}`, t('card.finishLesson')),
    el(
      'div.mb-4',
      {},
      el(
        'div.flex.items-center.justify-between.gap-3',
        {},
        el('h1', {
          class: 'text-lg font-bold',
          text: t('card.lessonLabel', { n: formatNumber(lesson.number, locale()) }),
        }),
        el('div.flex.items-center.gap-2', {}, learnedChip, positionLabel)
      ),
      lessonBar
    ),
    scene,
    el('div.mt-5.flex.items-center.gap-3', {}, prevButton, el('div.flex-1', {}, learnedButton), nextButton),
    el('p', {
      class: 'mt-4 hidden text-center text-xs text-ink-400 sm:block dark:text-ink-500',
      text: `${t('card.flip')}: Space \u00b7 \u2190 \u2192`,
    })
  );

  return {
    node,
    destroy() {
      document.removeEventListener('keydown', onKeyDown);
      stopSpeaking();
    },
  };
}

/* --------------------------------- helpers -------------------------------- */

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/** The tick, drawn with a short stroke animation. */
function checkMark() {
  const svg = el('svg', {
    class: 'h-5 w-5',
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.6',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });
  svg.appendChild(
    el('path', {
      d: 'M20 6 9 17l-5-5',
      class: 'animate-check-draw',
      style: { strokeDasharray: '24' },
    })
  );
  return svg;
}

function maybeShowAudioHint() {
  if (isAudioAvailable()) return;
  try {
    if (localStorage.getItem(AUDIO_HINT_KEY)) return;
    localStorage.setItem(AUDIO_HINT_KEY, '1');
  } catch {
    return;
  }
  toast(t('audio.unavailable'), { duration: 5000 });
}
