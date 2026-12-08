#!/usr/bin/env node
/**
 * Audit moon prove's WhyML output for a precedence hazard (prototype tooling, not an FAA determination).
 *
 * moon 0.1.20261126's WhyML emitter parenthesizes a compound LEFT operand but never a compound RIGHT
 * operand, so a MoonBit spec such as  A && (B || C)  is emitted as  A /\ B \/ C , which Why3 reads as
 * (A /\ B) \/ C: a different, usually weaker, statement than the source. Because left operands are always
 * parenthesized, any parenthesis level that holds a lower-precedence connective after a higher-precedence one
 * (/\ then \/ or ->, or \/ then ->) can only come from that pattern. This script reports every such level,
 * with the enclosing predicate / function, so a proof's statement can be trusted to read as written.
 *
 * usage: node scripts/moonbit-mlw-audit.mjs file.mlw [...]   (exit 1 when anything is found; --json for JSON)
 */
import fs from 'node:fs';

const RANK = { '/\\': 3, '\\/': 2, '->': 1, '<->': 1 };

export function auditMlw(text) {
  const findings = [];
  const lines = text.split('\n');
  let owner = null;
  const stack = [[]]; // per paren depth: operators seen at that level
  const flush = (ops, line) => {
    for (let i = 1; i < ops.length; i++) {
      if (RANK[ops[i].op] < RANK[ops[i - 1].op]) { findings.push({ owner, line: ops[i - 1].line, ops: ops.map((o) => o.op).join(' ') }); return; }
    }
  };
  for (let ln = 0; ln < lines.length; ln++) {
    const L = lines[ln];
    const m = /^\s*(?:predicate|let rec|let|val|goal|lemma)\s+([A-Za-z0-9_']+)/.exec(L);
    if (m && stack.length === 1) { flush(stack[0], ln + 1); stack[0] = []; owner = m[1]; }
    const re = /\(\*|\*\)|<->|->|\/\\|\\\/|[(){}\[\]]|"(?:[^"\\]|\\.)*"/g;
    let t;
    while ((t = re.exec(L))) {
      const tok = t[0];
      if (tok === '(' || tok === '{' || tok === '[') stack.push([]);
      else if (tok === ')' || tok === '}' || tok === ']') { if (stack.length > 1) flush(stack.pop(), ln + 1); }
      else if (tok in RANK) stack[stack.length - 1].push({ op: tok, line: ln + 1 });
    }
  }
  while (stack.length) flush(stack.pop(), lines.length);
  return findings;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const all = files.map((f) => ({ file: f, findings: auditMlw(fs.readFileSync(f, 'utf8')) }));
  if (process.argv.includes('--json')) console.log(JSON.stringify(all, null, 2));
  else for (const a of all) {
    console.log(`${a.file}: ${a.findings.length} finding(s)`);
    for (const f of a.findings) console.log(`  line ${f.line} in ${f.owner}: ${f.ops}`);
  }
  process.exit(all.some((a) => a.findings.length) ? 1 : 0);
}
