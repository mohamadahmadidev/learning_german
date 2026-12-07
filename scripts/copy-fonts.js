/**
 * Copies the woff2 files we actually use from the @fontsource packages into
 * public/fonts, so fonts are self-hosted and no CDN is needed at runtime.
 * Run with `npm run fonts` (also part of `npm run build`).
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const outDir = path.join(root, 'public', 'fonts');

const weights = [400, 500, 600, 700];
const wanted = [
  ...weights.flatMap((w) => [
    ['@fontsource/inter', `inter-latin-${w}-normal.woff2`],
    ['@fontsource/inter', `inter-latin-ext-${w}-normal.woff2`],
  ]),
  ...weights.flatMap((w) => [
    ['@fontsource/vazirmatn', `vazirmatn-arabic-${w}-normal.woff2`],
    ['@fontsource/vazirmatn', `vazirmatn-latin-${w}-normal.woff2`],
  ]),
];

fs.mkdirSync(outDir, { recursive: true });

let copied = 0;
const missing = [];
for (const [pkg, file] of wanted) {
  const from = path.join(root, 'node_modules', pkg, 'files', file);
  if (!fs.existsSync(from)) {
    missing.push(file);
    continue;
  }
  fs.copyFileSync(from, path.join(outDir, file));
  copied += 1;
}

console.log(`Copied ${copied} font file(s) into public/fonts`);
if (missing.length) {
  console.warn(`Missing (the CSS falls back to system fonts): ${missing.join(', ')}`);
  process.exitCode = 1;
}
