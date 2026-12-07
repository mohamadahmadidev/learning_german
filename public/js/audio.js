/**
 * German audio through the Web Speech API. Voice lists arrive asynchronously in
 * Chrome and are empty on the first call in Safari, so the voice is resolved
 * lazily and `ready` resolves once we know whether German is available.
 */

const RATES = { normal: 0.95, slow: 0.65 };

let voice = null;
let available = null;
let readyResolve;
const ready = new Promise((resolve) => {
  readyResolve = resolve;
});

function pickGermanVoice() {
  const synth = window.speechSynthesis;
  if (!synth) return null;
  const voices = synth.getVoices().filter((v) => /^de(-|_|$)/i.test(v.lang));
  if (!voices.length) return null;
  // Prefer a local (installed) de-DE voice, then any de-DE, then any German.
  return (
    voices.find((v) => v.localService && /de[-_]DE/i.test(v.lang)) ??
    voices.find((v) => /de[-_]DE/i.test(v.lang)) ??
    voices[0]
  );
}

export function initAudio() {
  const synth = window.speechSynthesis;
  if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') {
    available = false;
    readyResolve(false);
    return ready;
  }

  const resolveVoice = () => {
    voice = pickGermanVoice();
    if (voice) {
      available = true;
      readyResolve(true);
    }
  };

  resolveVoice();
  if (!voice) {
    synth.addEventListener?.('voiceschanged', resolveVoice);
    synth.onvoiceschanged = resolveVoice;
    // Safari sometimes never fires the event; give it a moment, then decide.
    let tries = 0;
    const poll = setInterval(() => {
      resolveVoice();
      tries += 1;
      if (voice || tries > 10) {
        clearInterval(poll);
        if (!voice) {
          available = false;
          readyResolve(false);
        }
      }
    }, 250);
  }
  return ready;
}

/** Resolves to true when a German voice exists on this device. */
export function audioReady() {
  return ready;
}

export function isAudioAvailable() {
  return available === true;
}

/**
 * Speaks German text. Cancels anything still playing so rapid taps do not queue up.
 * @param {string} text
 * @param {{rate?: 'normal'|'slow'}} [options]
 */
export function speak(text, { rate = 'normal' } = {}) {
  const synth = window.speechSynthesis;
  if (!synth || !text) return;
  if (!voice) voice = pickGermanVoice();

  synth.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice?.lang ?? 'de-DE';
  if (voice) utterance.voice = voice;
  utterance.rate = RATES[rate] ?? RATES.normal;
  utterance.pitch = 1;
  synth.speak(utterance);
}

export function stopSpeaking() {
  window.speechSynthesis?.cancel();
}
