/**
 * Word details shown as a dialog from the "Learned words" page: meaning,
 * example sentence, translations and audio, plus the learned tick.
 */
import { el, frag, icon } from '../dom.js';
import { t } from '../i18n.js';
import { isAudioAvailable, speak, stopSpeaking } from '../audio.js';
import { renderMarkedText, speakableSentence, speakableWord, stripMarkers } from '../text.js';
import { isLearned, setLearned, state, translationLanguage } from '../store.js';
import { openModal } from '../ui.js';

/**
 * @param {object} word vocabulary entry
 * @param {string} levelId
 * @param {{onChange?: () => void}} [options]
 */
export function openWordDetail(word, levelId, { onChange } = {}) {
  const lang = translationLanguage(levelId);
  const meaning = lang === 'fa' ? word.vocab_meaning_fa : word.meaning;
  const translation = lang === 'fa' ? word.sentence_meaning_fa : word.english;

  return openModal(
    (close) => {
      const tickButton = el('button', { type: 'button', class: 'btn w-full' });

      function renderTick() {
        const learned = isLearned(levelId, word.id);
        tickButton.textContent = '';
        tickButton.className = learned
          ? 'btn w-full bg-emerald-600 text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-ink-950'
          : 'btn w-full border border-ink-200 bg-white text-ink-800 hover:bg-ink-50 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-100 dark:hover:bg-ink-800';
        tickButton.setAttribute('aria-pressed', String(learned));
        tickButton.append(
          icon('check', `h-5 w-5 ${learned ? '' : 'opacity-40'}`),
          el('span', { text: t('card.learned') })
        );
      }

      tickButton.addEventListener('click', () => {
        setLearned(levelId, word.id, !isLearned(levelId, word.id));
        renderTick();
        onChange?.();
      });
      renderTick();

      return frag(
        el(
          'div.flex.items-start.justify-between.gap-3',
          {},
          el(
            'div.min-w-0',
            {},
            el('h2', {
              id: 'word-detail-title',
              class: 'text-2xl font-bold tracking-tight rtl:text-right',
              dir: 'ltr',
              lang: 'de',
              text: stripMarkers(word.vocab),
            }),
            meaning
              ? el('p', {
                  class: 'mt-1 text-lg font-medium text-ink-600 dark:text-ink-300',
                  dir: lang === 'fa' ? 'rtl' : 'ltr',
                  lang,
                  text: meaning,
                })
              : null
          ),
          el(
            'div.flex.shrink-0.items-center.gap-1',
            {},
            isAudioAvailable()
              ? el(
                  'button.icon-btn',
                  {
                    type: 'button',
                    'aria-label': t('card.speakWord'),
                    class: 'text-brand-700 dark:text-brand-300',
                    on: { click: () => speak(speakableWord(word.vocab), { rate: state.user?.settings?.audioRate ?? 'normal' }) },
                  },
                  icon('speaker')
                )
              : null,
            el(
              'button.icon-btn',
              {
                type: 'button',
                'aria-label': t('celebrate.close'),
                on: {
                  click: () => {
                    stopSpeaking();
                    close();
                  },
                },
              },
              icon('x')
            )
          )
        ),

        el('div', { class: 'my-4 h-px bg-ink-200 dark:bg-ink-800' }),

        el('h3', {
          class: 'mb-1.5 text-xs font-bold uppercase tracking-wide text-brand-700 dark:text-brand-300',
          text: t('card.example'),
        }),
        el(
          'div.flex.items-start.gap-2',
          {},
          markedParagraph(word.german, { class: 'flex-1 leading-relaxed', dir: 'ltr', lang: 'de' }),
          isAudioAvailable()
            ? el(
                'button.icon-btn',
                {
                  type: 'button',
                  'aria-label': t('card.speakSentence'),
                  class: 'shrink-0 text-brand-700 dark:text-brand-300',
                  on: {
                    click: () => speak(speakableSentence(word.german), { rate: state.user?.settings?.audioRate ?? 'normal' }),
                  },
                },
                icon('speaker')
              )
            : null
        ),
        translation
          ? markedParagraph(translation, {
              class: 'mt-2 leading-relaxed text-ink-600 dark:text-ink-300',
              dir: lang === 'fa' ? 'rtl' : 'ltr',
              lang,
            })
          : el('p', { class: 'mt-2 text-sm italic text-ink-400', text: t('card.noTranslation') }),

        el('div.mt-6', { 'data-autofocus': '' }, tickButton)
      );
    },
    { labelledBy: 'word-detail-title' }
  );
}

function markedParagraph(value, props) {
  const node = el('p', props);
  renderMarkedText(node, value);
  return node;
}
