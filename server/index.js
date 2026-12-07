import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import express from 'express';
import dotenv from 'dotenv';
import { openDatabase } from './db.js';
import { loadLevels } from './vocabulary.js';
import { createApiRouter } from './routes/api.js';

dotenv.config();

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const dataDir = path.join(rootDir, 'data');
const publicDir = path.join(rootDir, 'public');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || undefined;
const DB_PATH = process.env.DB_PATH || path.join(dataDir, 'app.db');

/** '' , '/', 'deutsch' and '/deutsch/' all normalise to a usable <base href>. */
function normalizeBasePath(value) {
  const trimmed = (value ?? '').trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

const BASE_PATH = normalizeBasePath(process.env.BASE_PATH);

// The frontend keeps every URL relative, so the same build runs at the domain
// root or behind a proxy that strips a prefix; only <base href> has to change.
const appShell = fs
  .readFileSync(path.join(publicDir, 'index.html'), 'utf8')
  .replace('<base href="/" />', `<base href="${BASE_PATH}" />`);

openDatabase(path.resolve(rootDir, DB_PATH));
const levels = loadLevels(dataDir);

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.use(express.json({ limit: '16kb' }));

app.use('/api', createApiRouter());

// Vocabulary files only. The SQLite database also lives in data/, so anything
// that is not a plain .json file is refused before express.static sees it.
app.use(
  '/data',
  (req, res, next) => {
    if (!/^\/[A-Za-z0-9_-]+\.json$/.test(req.path)) {
      return res.status(404).json({ error: { code: 'not_found', message: 'Not found.' } });
    }
    return next();
  },
  express.static(dataDir, { index: false, extensions: false, maxAge: '7d' })
);

// Code is revalidated on every load. The ES module graph only works if every
// file in it came from the same deploy, and a single stale module leaves a
// blank page, so a 304 round trip is worth more than the saved request.
const revalidateCode = (res, filePath) => {
  if (/\.(m?js|css)$/.test(filePath)) res.setHeader('Cache-Control', 'no-cache');
};

// The lesson splitter is shared verbatim between server and browser.
app.use(
  '/shared',
  express.static(path.join(rootDir, 'shared'), {
    index: false,
    setHeaders: revalidateCode,
  })
);

// Font file names carry their weight and subset, so a changed font is a new URL.
app.use(
  '/fonts',
  express.static(path.join(publicDir, 'fonts'), { index: false, maxAge: '7d' })
);

app.use(
  express.static(publicDir, {
    index: false,
    maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0,
    setHeaders: revalidateCode,
  })
);

// Single-page app: every unknown GET renders the shell and the hash router decides.
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/data/') || req.path.startsWith('/shared/')) {
    return next();
  }
  // Never cached, so a changed BASE_PATH takes effect on the next request.
  res.set('Cache-Control', 'no-cache');
  return res.type('html').send(appShell);
});

app.use((err, _req, res, _next) => {
  if (err?.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'invalid_json', message: 'Request body is not valid JSON.' } });
  }
  console.error(err);
  return res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong.' } });
});

const onListening = () => {
  const enabled = levels.filter((l) => l.enabled).map((l) => `${l.name} (${l.total})`);
  console.log(`learning-german listening on http://${HOST ?? 'localhost'}:${PORT}${BASE_PATH}`);
  console.log(`  database: ${path.resolve(rootDir, DB_PATH)}`);
  console.log(`  base path: ${BASE_PATH}`);
  console.log(`  enabled levels: ${enabled.join(', ') || 'none'}`);
};

if (HOST) app.listen(PORT, HOST, onListening);
else app.listen(PORT, onListening);
