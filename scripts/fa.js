/**
 * Persian translation pipeline for A2 and B1.
 *
 * Translations are written as small batch files under data/fa/<level>/ keyed by
 * entry id, so the work is resumable and reviewable:
 *
 *   { "1": { "v": "<word meaning>", "s": "<sentence, target word in ** **>" } }
 *
 * Usage:
 *   node scripts/fa.js status              coverage and problems for all levels
 *   node scripts/fa.js next a2 [count]     next untranslated entries to work on
 *   node scripts/fa.js merge [level]       write the overlays into the vocabulary files
 */
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';

const __dirname = path.dirname(url.fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dataDir = path.join(root, 'data');
const LEVELS = ['a2', 'b1'];

const PERSIAN = /[\u0600-\u06FF]/;
const LATIN = /[A-Za-z]/;

function readLevel(level) {
  const file = path.join(dataDir, `${level}_vocabulary.json`);
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  return { file, raw, entries: raw.entries };
}

/** All batch files of a level merged into one id -> {v, s} map. */
function readOverlay(level) {
  const dir = path.join(dataDir, 'fa', level);
  if (!fs.existsSync(dir)) return {};
  const merged = {};
  for (const name of fs.readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
    const batch = JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'));
    for (const [id, value] of Object.entries(batch)) {
      if (merged[id]) console.warn(`  ! duplicate id ${id} (last one in ${name} wins)`);
      merged[id] = value;
    }
  }
  return merged;
}

function markedSpans(text) {
  return (String(text).match(/\*\*(.+?)\*\*/gs) ?? []).length;
}

/** Problems that would show up in the UI. */
function validate(entry, tr) {
  const problems = [];
  const v = tr?.v;
  const s = tr?.s;

  if (!v || !String(v).trim()) problems.push('empty word meaning');
  else {
    if (markedSpans(v) > 0 || String(v).includes('**')) problems.push('word meaning contains **');
    if (!PERSIAN.test(v)) problems.push('word meaning has no Persian text');
  }

  if (!s || !String(s).trim()) problems.push('empty sentence');
  else {
    const spans = markedSpans(s);
    if (spans === 0) problems.push('sentence has no ** ** marked word');
    if (spans > 1) problems.push(`sentence has ${spans} marked spans (expected 1)`);
    if ((String(s).match(/\*\*/g) ?? []).length % 2 !== 0) problems.push('unbalanced ** in sentence');
    if (!PERSIAN.test(s)) problems.push('sentence has no Persian text');
    if (LATIN.test(String(s).replace(/\*\*/g, ''))) problems.push('sentence still contains Latin letters');
  }
  return problems;
}

function status() {
  let exitCode = 0;
  for (const level of LEVELS) {
    const { entries } = readLevel(level);
    const overlay = readOverlay(level);
    const ids = new Set(entries.map((e) => String(e.id)));

    const done = entries.filter((e) => overlay[String(e.id)]);
    const problems = [];
    for (const entry of done) {
      const found = validate(entry, overlay[String(entry.id)]);
      if (found.length) problems.push([entry.id, entry.vocab, found]);
    }
    const stray = Object.keys(overlay).filter((id) => !ids.has(id));

    const pct = ((done.length / entries.length) * 100).toFixed(1);
    console.log(`${level.toUpperCase()}: ${done.length} / ${entries.length} translated (${pct}%)`);
    if (stray.length) {
      console.log(`  ! ${stray.length} id(s) not in the level: ${stray.slice(0, 10).join(', ')}`);
      exitCode = 1;
    }
    if (problems.length) {
      console.log(`  ! ${problems.length} entr(ies) with problems:`);
      for (const [id, vocab, found] of problems.slice(0, 20)) {
        console.log(`    ${id} ${JSON.stringify(vocab)}: ${found.join('; ')}`);
      }
      exitCode = 1;
    } else if (done.length) {
      console.log('  all translated entries pass validation');
    }
  }
  process.exit(exitCode);
}

function next(level, count) {
  const { entries } = readLevel(level);
  const overlay = readOverlay(level);
  const todo = entries.filter((e) => !overlay[String(e.id)]).slice(0, count);
  if (!todo.length) {
    console.log(`${level.toUpperCase()} is fully translated.`);
    return;
  }
  const first = todo[0].id;
  const last = todo[todo.length - 1].id;
  console.log(`# ${level} ids ${first}-${last} (${todo.length} entries)`);
  console.log(`# write to data/fa/${level}/${String(first).padStart(5, '0')}-${String(last).padStart(5, '0')}.json`);
  for (const e of todo) {
    console.log(`${e.id}\t${e.vocab}\t[${e.type}]\t${e.meaning}\t${e.german}\t${e.english}`);
  }
}

function merge(only) {
  for (const level of LEVELS) {
    if (only && level !== only) continue;
    const { file, raw, entries } = readLevel(level);
    const overlay = readOverlay(level);

    let applied = 0;
    let failed = 0;
    for (const entry of entries) {
      const tr = overlay[String(entry.id)];
      if (!tr) {
        delete entry.vocab_meaning_fa;
        delete entry.sentence_meaning_fa;
        continue;
      }
      const problems = validate(entry, tr);
      if (problems.length) {
        console.error(`  ! ${level} ${entry.id} ${JSON.stringify(entry.vocab)}: ${problems.join('; ')}`);
        failed += 1;
        continue;
      }
      entry.vocab_meaning_fa = String(tr.v).trim();
      entry.sentence_meaning_fa = String(tr.s).trim();
      applied += 1;
    }

    if (failed) {
      console.error(`${level.toUpperCase()}: ${failed} entr(ies) rejected, nothing written.`);
      process.exit(1);
    }

    raw.count = entries.length;
    fs.writeFileSync(file, `${JSON.stringify(raw, null, 1)}\n`, 'utf8');
    const complete = applied === entries.length;
    console.log(
      `${level.toUpperCase()}: wrote ${applied} / ${entries.length} Persian translations into ${path.basename(file)}` +
        (complete ? ' (complete)' : ' (partial)')
    );
    if (complete) {
      console.log(`  -> set "enabled": true and "translations": ["en", "fa"] for ${level} in data/levels.json`);
    }
  }
}

const [command, arg1, arg2] = process.argv.slice(2);
if (command === 'status') status();
else if (command === 'next') next(LEVELS.includes(arg1) ? arg1 : 'a2', Number(arg2) || 50);
else if (command === 'merge') merge(LEVELS.includes(arg1) ? arg1 : null);
else {
  console.log('Usage: node scripts/fa.js status | next <a2|b1> [count] | merge [a2|b1]');
  process.exit(1);
}
