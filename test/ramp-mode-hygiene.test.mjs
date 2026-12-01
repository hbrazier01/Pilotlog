/**
 * Public-repo hygiene for Ramp Mode: no personal names, no club/employer names, no real tail numbers or home paths in code,
 * fixtures, tests or docs; markup stays CSP-clean; the project's test script is unchanged.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const walk = (p) => (fs.statSync(p).isDirectory() ? fs.readdirSync(p).flatMap((f) => walk(path.join(p, f))) : [p]);
const FILES = [
  ...walk('pilotlog-cli/src/lib/ramp'), ...walk('public/ramp'),
  'docs/ramp-mode.md', 'test/helpers/ramp-harness.mjs',
  ...fs.readdirSync('test').filter((f) => /^ramp-mode.*\.test\.mjs$/.test(f)).map((f) => path.join('test', f)),
];
// Built from fragments so this file does not trip its own scan.
const FORBIDDEN = [
  ['As', 'pen'], ['Centen', 'nial Fl', 'yers'], ['Jet', 'Center'], ['Hol', 'land'], ['Bra', 'zier'], ['hbra', 'zier'],
  ['Cent', 'ennial'], ['/work', 'space/'], ['/ho', 'me/'], ['gmail', '.com'], ['@', 'digitalaviation'],
].map((p) => new RegExp(p.join(''), 'i'));
const SYNTHETIC_TAILS = new Set(['N123AB', 'N456CD', 'N789EF']);
const TAIL_RE = /\bN\d{1,5}[A-HJ-NP-Z]{0,2}\b/g; // US N-numbers (never contain I or O as letters)

test('hygiene: the Ramp Mode file set exists and is non-trivial', () => {
  assert.ok(FILES.length >= 14, FILES.join(', '));
  for (const f of ['public/ramp/index.html', 'public/ramp/sw.js', 'public/ramp/manifest.webmanifest', 'pilotlog-cli/src/lib/ramp/service.mjs', 'docs/ramp-mode.md']) assert.ok(FILES.includes(f), f);
});

test('hygiene: no personal names, club/employer names, home paths or personal emails', () => {
  for (const f of FILES) {
    const text = fs.readFileSync(f, 'utf8');
    for (const re of FORBIDDEN) assert.doesNotMatch(text, re, `${f} matches ${re}`);
  }
});

test('hygiene: only synthetic N-numbers appear in code, fixtures, tests and docs', () => {
  const seen = new Set();
  for (const f of FILES) {
    if (f.endsWith('icon.svg')) continue;
    for (const [tail] of fs.readFileSync(f, 'utf8').matchAll(TAIL_RE)) {
      if (/^N\d$/.test(tail)) continue; // "N1" style fragments are not tails
      assert.ok(SYNTHETIC_TAILS.has(tail), `${f}: ${tail} is not a synthetic tail number`);
      seen.add(tail);
    }
  }
  assert.ok(seen.has('N123AB'), 'the canonical synthetic tail is used');
});

test('hygiene: static markup has no inline script/style/handlers and no third-party origins', () => {
  for (const f of ['public/ramp/index.html']) {
    const html = fs.readFileSync(f, 'utf8');
    for (const [, attrs, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) { assert.match(attrs, /\bsrc="\//); assert.equal(body.trim(), ''); }
    assert.doesNotMatch(html, /<style\b|\sstyle\s*=|\son[a-z]+\s*=|javascript:|https?:\/\//i, f);
  }
  const css = fs.readFileSync('public/ramp/ramp.css', 'utf8');
  assert.doesNotMatch(css, /@import|url\(\s*["']?https?:/i);
  for (const f of walk('public/ramp').filter((x) => x.endsWith('.js'))) assert.doesNotMatch(fs.readFileSync(f, 'utf8'), /https?:\/\/(?!127\.0\.0\.1)/, f);
});

test('hygiene: npm test is still node --test test/*.test.mjs', () => {
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  assert.equal(pkg.scripts.test, 'node --test test/*.test.mjs');
});

test('hygiene: the sign-off wording never claims endorsement', () => {
  for (const f of ['public/ramp/index.html', 'public/ramp/js/app.js', 'docs/ramp-mode.md']) {
    const text = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(text, /\bFAA[- ](approved|endorsed|certified)|CFI[- ]signed|endorsed by/i, f);
  }
  assert.match(fs.readFileSync('public/ramp/index.html', 'utf8'), /unsigned/i);
});
