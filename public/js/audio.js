/**
 * German audio through the Web Speech API.
 *
 * Safari quirks this module works around:
 * - Voice lists often arrive late (or only after a gesture); we never hide
 *   the speaker just because getVoices() was empty on first paint.
 * - cancel() followed immediately by speak() silently drops the utterance;
 *   we defer the next speak (~125ms, same interval PhET settled on).
 * - The engine can stick in a paused state; we resume before speaking and
 *   keep a light watchdog while an utterance is playing.
 * - Utterance objects must stay referenced or Safari may skip end events.
 */

const RATES = { normal: 0.95, slow: 0.65 };
/** Delay after cancel before speak — required for Safari reliability. */
const SPEAK_AFTER_CANCEL_MS = 125;
const WATCHDOG_MS = 9000;

let voice = null;
let available = null;
let readyResolve;
const ready = new Promise((resolve) => {
  readyResolve = resolve;
});

/** @type {SpeechSynthesisUtterance | null} */
let currentUtterance = null;
/** @type {ReturnType<typeof setTimeout> | 0} */
let speakTimer = 0;
/** @type {ReturnType<typeof setInterval> | 0} */
let watchdog = 0;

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

function clearWatchdog() {
  if (watchdog) {
    clearInterval(watchdog);
    watchdog = 0;
  }
}

function startWatchdog() {
  clearWatchdog();
  const synth = window.speechSynthesis;
  if (!synth) return;
  // Safari sometimes freezes mid-utterance until resume() is poked.
  watchdog = setInterval(() => {
    if (!synth.speaking) {
      clearWatchdog();
      return;
    }
    if (synth.paused) {
      try {
        synth.resume();
      } catch {
        /* ignore */
      }
    }
  }, WATCHDOG_MS);
}

function safeCancel() {
  const synth = window.speechSynthesis;
  if (!synth) return;
  clearTimeout(speakTimer);
  speakTimer = 0;
  clearWatchdog();
  currentUtterance = null;
  try {
    synth.cancel();
  } catch {
    /* Safari can throw when cancel runs with an empty queue. */
  }
}

export function initAudio() {
  const synth = window.speechSynthesis;
  if (!synth || typeof window.SpeechSynthesisUtterance !== 'function') {
    available = false;
    readyResolve(false);
    return ready;
  }

  // API exists → show speaker controls. A German voice is resolved lazily;
  // Safari often returns [] from getVoices() until later (or after a tap).
  available = true;
  readyResolve(true);

  const resolveVoice = () => {
    voice = pickGermanVoice() ?? voice;
  };

  resolveVoice();
  // Warm the voice list (Safari loads asynchronously).
  try {
    synth.getVoices();
  } catch {
    /* ignore */
  }
  synth.addEventListener?.('voiceschanged', resolveVoice);
  synth.onvoiceschanged = resolveVoice;

  let tries = 0;
  const poll = setInterval(() => {
    resolveVoice();
    tries += 1;
    if (voice || tries > 20) clearInterval(poll);
  }, 250);

  return ready;
}

/** Resolves to true when the Web Speech API exists on this device. */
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

  voice = pickGermanVoice() ?? voice;

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = voice?.lang ?? 'de-DE';
  if (voice) utterance.voice = voice;
  utterance.rate = RATES[rate] ?? RATES.normal;
  utterance.pitch = 1;
  utterance.volume = 1;

  const finish = () => {
    if (currentUtterance === utterance) {
      currentUtterance = null;
      clearWatchdog();
    }
  };
  utterance.onend = finish;
  utterance.onerror = finish;

  const run = () => {
    speakTimer = 0;
    currentUtterance = utterance;
    try {
      if (synth.paused) synth.resume();
    } catch {
      /* ignore */
    }
    synth.speak(utterance);
    startWatchdog();
  };

  const wasSpeaking = synth.speaking || synth.pending;
  if (wasSpeaking) {
    // Safari drops speak() if it follows cancel() in the same turn.
    safeCancel();
    speakTimer = setTimeout(run, SPEAK_AFTER_CANCEL_MS);
  } else {
    // Stay inside the user-gesture stack for iOS; do not cancel when idle
    // (idle cancel also breaks the next speak on Safari).
    clearTimeout(speakTimer);
    speakTimer = 0;
    clearWatchdog();
    run();
  }
}

export function stopSpeaking() {
  safeCancel();
}
