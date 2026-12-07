/**
 * Hash router. Routes are matched against patterns like
 * '/level/:levelId/lesson/:lesson' and get `{ params, query }`.
 */

const routes = [];
let notFoundHandler = () => {};
let currentPath = null;

export function route(pattern, handler) {
  const keys = [];
  const regex = new RegExp(
    `^${pattern
      .split('/')
      .map((segment) => {
        if (!segment.startsWith(':')) return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        keys.push(segment.slice(1));
        return '([^/]+)';
      })
      .join('/')}$`
  );
  routes.push({ regex, keys, handler });
}

export function notFound(handler) {
  notFoundHandler = handler;
}

export function currentRoute() {
  return currentPath;
}

export function navigate(path, { replace = false } = {}) {
  const target = `#${path}`;
  // Assigning an unchanged hash fires no hashchange, so render directly.
  if (replace || window.location.hash === target) {
    window.history.replaceState(null, '', target);
    handleRoute();
    return;
  }
  window.location.hash = path;
}

function parseHash() {
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const [path, queryString = ''] = raw.split('?');
  return { path: path || '/', query: Object.fromEntries(new URLSearchParams(queryString)) };
}

export function handleRoute() {
  const { path, query } = parseHash();
  currentPath = path;
  for (const { regex, keys, handler } of routes) {
    const match = regex.exec(path);
    if (!match) continue;
    const params = Object.fromEntries(keys.map((key, i) => [key, decodeURIComponent(match[i + 1])]));
    return handler({ params, query, path });
  }
  return notFoundHandler({ params: {}, query, path });
}

export function startRouter() {
  window.addEventListener('hashchange', handleRoute);
  handleRoute();
}
