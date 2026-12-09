/**
 * Thin JSON API client. Every call resolves to parsed JSON or throws an
 * ApiError carrying the server's error code.
 */

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'network' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }

  /** Retrying only helps for network blips and server errors. */
  get retriable() {
    return this.status === 0 || this.status === 429 || this.status >= 500;
  }
}

async function request(method, path, body) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (err) {
    throw new ApiError(err.message || 'Network request failed');
  }

  let payload = null;
  if (res.status !== 204) {
    payload = await res.json().catch(() => null);
  }

  if (!res.ok) {
    throw new ApiError(payload?.error?.message ?? `Request failed (${res.status})`, {
      status: res.status,
      code: payload?.error?.code ?? 'http_error',
    });
  }
  return payload;
}

/** Paths are relative so they resolve against <base href> under a sub-path deploy. */
export const api = {
  getLevels: () => request('GET', 'api/levels'),
  createUser: (data) => request('POST', 'api/users', data ?? {}),
  getUser: (id) => request('GET', `api/users/${encodeURIComponent(id)}`),
  getUserByUsername: (username) =>
    request('GET', `api/users/name/${encodeURIComponent(username)}`),
  updateUser: (id, patch) => request('PATCH', `api/users/${encodeURIComponent(id)}`, patch),
  setLearned: (id, level, wordId, learned) =>
    request(
      learned ? 'PUT' : 'DELETE',
      `api/users/${encodeURIComponent(id)}/progress/${encodeURIComponent(level)}/${encodeURIComponent(wordId)}`
    ),
  setResume: (id, level, cursor) =>
    request('PUT', `api/users/${encodeURIComponent(id)}/resume/${encodeURIComponent(level)}`, cursor),
};

/** Vocabulary files are static JSON; the browser cache handles repeat visits. */
export async function fetchVocabulary(url) {
  const res = await fetch(url, { cache: 'force-cache' });
  if (!res.ok) throw new ApiError(`Could not load ${url}`, { status: res.status, code: 'vocab_load' });
  const raw = await res.json();
  return Array.isArray(raw) ? raw : (raw.entries ?? []);
}
