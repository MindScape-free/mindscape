#!/usr/bin/env node
/**
 * Docs consistency lint — fails on references to known-nonexistent tables and
 * removed code symbols.
 *
 * The linked remote DB has tables that were never created, and the codebase has
 * symbols that were removed, but docs may still reference them as if they exist
 * (see DATABASE_DICTIONARY.md "Not-Created Tables (Future-Guarded)"). This
 * script greps every Markdown file under docs/ (plus any extra paths passed as
 * args) and fails with a non-zero exit code when it finds a reference to a
 * banned table or symbol that is NOT merely documenting its removal/absence.
 *
 * Usage:
 *   node scripts/check-docs-consistency.mjs            # scan docs/ recursively
 *   node scripts/check-docs-consistency.mjs README.md  # also scan extra files
 *
 * Educational mentions (e.g. "user_notifications does not exist", to_regclass
 * guards, the Not-Created Tables section) are allowed — the check only flags
 * references that imply the item exists.
 *
 * Per-line escape hatch: append `docs-lint:ignore` to a line to skip it
 * entirely (e.g. when quoting a banned term verbatim). The scoped form
 * `docs-lint:ignore <term>` whitelists only that term on the line, so other
 * banned terms on the same line are still flagged.
 *
 * Detection logic lives in scripts/docs-consistency-core.js (pure CommonJS,
 * unit-tested); this file is the I/O wrapper (file discovery + exit codes).
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import docsCore from './docs-consistency-core.js';

const { lintContent, BANNED } = docsCore;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DOCS_DIR = path.join(ROOT, 'docs');

/** Recursively collect Markdown files under a directory. */
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (entry.isFile() && /\.mdx?$/.test(entry.name)) out.push(full);
  }
  return out;
}

const extraTargets = process.argv.slice(2).map((t) => path.resolve(ROOT, t));
const missing = extraTargets.filter((f) => !fs.existsSync(f));
for (const m of missing) {
  console.error(`⚠️  extra target not found (skipped): ${path.relative(ROOT, m)}`);
}
const extraFiles = extraTargets.filter((f) => {
  try {
    return fs.statSync(f).isFile(); // skips missing paths (ENOENT) and directories (isFile() false)
  } catch {
    return false;
  }
});
const files = [...walk(DOCS_DIR), ...extraFiles].sort();

let violations = 0;

for (const file of files) {
  const rel = path.relative(ROOT, file);
  const content = fs.readFileSync(file, 'utf8');
  for (const v of lintContent(rel, content)) {
    violations += 1;
    console.error(`❌ ${v.file}:${v.lineNumber}: stale reference to removed/nonexistent \`${v.term}\``);
    console.error(`   ${v.text}`);
  }
}

if (violations > 0) {
  console.error(
    `\n📄 Docs consistency check FAILED — ${violations} stale reference(s) to ` +
      `removed/nonexistent items (${BANNED.join(', ')}).`
  );
  console.error('   Educational mentions documenting absence are allowed.');
  console.error('   Per-line `docs-lint:ignore` escapes are allowed.');
  process.exit(1);
}

console.log(
  `✅ Docs consistency check passed — no stale references to removed/nonexistent ` +
    `items (${BANNED.join(', ')}). Per-line \`docs-lint:ignore\` escapes respected.`
);
