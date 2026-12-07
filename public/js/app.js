/**
 * Application bootstrap: loads config and session, wires the router and mounts
 * views into #main.
 */
import { clear, el } from './dom.js';
import { applyTranslations, currentLanguage, loadLanguage, t } from './i18n.js';
import { handleRoute, navigate, route, notFound, startRouter } from './router.js';
import {
  loadLevels,
  localPrefs,
  restoreSession,
  startSyncWatchers,
  state,
  subscribe,
  updateProfile,
} from './store.js';
import { initAudio } from './audio.js';
import {
  applyDocumentLanguage,
  applyTheme,
  errorState,
  initHeader,
  loadingState,
  pageHeading,
  refreshHeader,
  renderSyncIndicator,
} from './ui.js';

import welcomeView from './views/welcome.js';
import homeView from './views/home.js';
import levelsView from './views/levels.js';
import lessonsView from './views/lessons.js';
import cardView from './views/card.js';
import learnedView from './views/learned.js';
import profileView from './views/profile.js';

const main = document.getElementById('main');
let activeDestroy = null;
let mountToken = 0;

/* --------------------------------- mounting -------------------------------- */

/** Mounts a view function, handling async loading and errors. */
async function mount(view, context = {}) {
  const token = ++mountToken;
  activeDestroy?.();
  activeDestroy = null;

  clear(main).appendChild(loadingState());

  let result;
  try {
    result = await view({
      ...context,
      rerender: () => handleRoute(),
      onLanguage: changeLanguage,
    });
  } catch (err) {
    console.error(err);
    if (token !== mountToken) return;
    clear(main).append(pageHeading(t('errors.heading')), errorState(t('errors.loadLevel'), { onRetry: () => handleRoute() }));
    return;
  }

  // A newer navigation happened while this view was loading.
  if (token !== mountToken) return;
  if (!result) return;

  const node = result instanceof Node ? result : result.node;
  activeDestroy = result instanceof Node ? null : (result.destroy ?? null);

  clear(main).appendChild(node);
  applyTranslations(main);
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/** Routes that need a signed-in user fall back to the welcome screen. */
function guarded(view) {
  return (context) => {
    if (!state.user) return mount(welcomeView, context);
    return mount(view, context);
  };
}

/* --------------------------------- language -------------------------------- */

async function changeLanguage(lang) {
  await loadLanguage(lang);
  applyDocumentLanguage(lang);
  refreshHeader();
  if (state.user) await updateProfile({ lang });
  handleRoute();
}

/* ----------------------------------- boot ---------------------------------- */

async function boot() {
  const prefs = localPrefs();
  await loadLanguage(prefs.lang ?? navigatorLanguage());
  applyDocumentLanguage(currentLanguage());
  applyTheme();
  document.title = t('app.title');
  applyTranslations(document);

  initAudio();

  try {
    await loadLevels();
  } catch (err) {
    console.error(err);
    clear(main).appendChild(errorState(t('errors.loadLevel'), { onRetry: () => window.location.reload() }));
    return;
  }

  try {
    await restoreSession();
  } catch (err) {
    console.error(err); // offline: carry on, the sync queue will catch up
  }

  // The server is the source of truth for the interface language.
  if (state.user?.lang && state.user.lang !== currentLanguage()) {
    await loadLanguage(state.user.lang);
    applyDocumentLanguage(state.user.lang);
    applyTheme();
  }

  initHeader({
    onLanguage: changeLanguage,
    onTheme: async (theme) => {
      applyTheme(theme);
      if (state.user) await updateProfile({ settings: { theme } });
    },
  });
  refreshHeader();
  applyTranslations(document);

  subscribe((event) => {
    if (event === 'sync') renderSyncIndicator();
  });
  startSyncWatchers();

  route('/', (context) => (state.user ? mount(state.user.level ? homeView : levelsView, context) : mount(welcomeView, context)));
  route('/welcome', (context) => mount(welcomeView, context));
  route('/levels', guarded(levelsView));
  route('/level/:levelId', guarded(lessonsView));
  route('/level/:levelId/lesson/:lesson', guarded(cardView));
  route('/learned', guarded(learnedView));
  route('/profile', guarded(profileView));
  notFound((context) => {
    if (!state.user) return mount(welcomeView, context);
    clear(main).append(
      pageHeading(t('errors.notFound')),
      el('a', { href: '#/', class: 'btn-primary', text: t('errors.goHome') })
    );
    return undefined;
  });

  startRouter();
}

function navigatorLanguage() {
  const code = (navigator.language ?? 'en').slice(0, 2).toLowerCase();
  return ['en', 'fa', 'de'].includes(code) ? code : 'en';
}

boot().catch((err) => {
  console.error(err);
  clear(main).appendChild(errorState('Could not start the app.', { onRetry: () => window.location.reload() }));
});

// Keep the hash in sync when the user lands on a bare URL.
if (!window.location.hash) navigate('/', { replace: true });
