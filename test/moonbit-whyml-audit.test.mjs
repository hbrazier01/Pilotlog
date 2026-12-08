/**
 * WhyML precedence audit over the committed moon prove output (prototype tooling, not an FAA determination).
 *
 * moon 0.1.20261126 emits a parenthesized right operand of && without its parentheses, so a spec
 * A && (B || C) is proven as (A && B) || C. Every proof-enabled MoonBit package commits the WhyML that
 * moon prove produced (<pkg>.proof.mlw, written by its build script), and this test, like the CI step,
 * fails if any of them holds the pattern. The receipts hash the snapshots, so a spec change without a
 * rebuild fails the receipt tests.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { auditMlw } from '../scripts/moonbit-mlw-audit.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

function proofPackages() {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('_') || e.name.startsWith('.')) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'moon.pkg' && /proof_enabled\s*[:=]\s*true/.test(fs.readFileSync(p, 'utf8'))) out.push(dir);
    }
  };
  walk(path.join(ROOT, 'moonbit'));
  return out.sort();
}

test('every proof-enabled MoonBit package commits its WhyML snapshot', () => {
  const pkgs = proofPackages();
  assert.ok(pkgs.length >= 6, 'found ' + pkgs.length);
  for (const dir of pkgs) {
    const f = path.join(dir, path.basename(dir) + '.proof.mlw');
    assert.ok(fs.existsSync(f), 'missing ' + path.relative(ROOT, f));
    assert.match(fs.readFileSync(f, 'utf8'), /^module |\nmodule /, path.relative(ROOT, f));
  }
});

test('no committed WhyML holds a right operand that lost its parentheses', () => {
  for (const dir of proofPackages()) {
    const f = path.join(dir, path.basename(dir) + '.proof.mlw');
    assert.deepEqual(auditMlw(fs.readFileSync(f, 'utf8')), [], path.relative(ROOT, f));
  }
});

test('the audit catches the emitted shapes it is for', () => {
  // A && (B || C) as emitted, and A && (B -> C) && D as emitted (slice 4 figs_ok before this fix)
  assert.equal(auditMlw('predicate p (a: int) =\n  (a > 0)\n    /\\\n    (a = 1)\n    \\/\n    (a = 2)\n').length, 1);
  assert.equal(auditMlw('predicate q (a: int) =\n  ((a > 0) /\\ (a = 1) -> (a < 9)) /\\ (a < 5)\n').length, 1);
  // correctly parenthesized
  assert.equal(auditMlw('predicate p (a: int) =\n  (a > 0) /\\ ((a = 1) \\/ (a = 2))\n').length, 0);
  assert.equal(auditMlw('predicate r (a: int) =\n  (a > 0) \\/ (a = 1) /\\ (a = 2)\n').length, 0);
});
