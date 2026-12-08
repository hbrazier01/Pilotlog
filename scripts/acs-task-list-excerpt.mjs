#!/usr/bin/env node
/**
 * Regenerates test/fixtures/acs6c-task-list.tsv: the Areas of Operation and Tasks of the FAA Private
 * Pilot - Airplane ACS (FAA-S-ACS-6C, November 2023) as printed in its table of contents, with the
 * aircraft-class tags (ASEL / AMEL / ASES / AMES) each task carries. The ACS kernel's task table
 * (public/js/rules/acs-table.js) is checked against this file by test/moonbit-acs.test.mjs.
 *
 *   curl -sSL -o acs.pdf https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf
 *   node scripts/acs-task-list-excerpt.mjs acs.pdf     (needs pdftotext from poppler-utils)
 *
 * Fixture rows: kind<TAB>code<TAB>verbatim title<TAB>applicability (task rows; "-" = all classes).
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

const TAG = /\s*\(((?:AS|AM)E[LS](?:,\s*(?:AS|AM)E[LS])*)\)\s*$/;

/** Parse the table of contents text into [{ area, title, tasks: [{ letter, title, classes }] }]. */
export function parseToc(text) {
  const start = text.indexOf('Table of Contents');
  const end = text.indexOf('Appendix 1:', start);
  const lines = text.slice(start, end).split('\n').map((l) => l.replace(/\f/g, '').replace(/\u000c/g, ''));
  const entries = []; // joined logical lines
  for (const raw of lines) {
    const l = raw.trimEnd();
    if (!l.trim() || /^\s*Table of Contents/.test(l) || /Private Pilot for Airplane Category ACS/.test(l) || /^Introduction/.test(l.trim()) || /Airman Certification Standards Concept/.test(l)) continue;
    if (/^Area of Operation /.test(l) || /^\s*Task [A-Z]\./.test(l)) entries.push(l.trim());
    else if (entries.length) { const prev = entries[entries.length - 1]; entries[entries.length - 1] = prev + (prev.endsWith('-') ? '' : ' ') + l.trim(); }
  }
  const areas = [];
  for (const e of entries) {
    const clean = e.replace(/[\s.]*\.{2,}\s*\d*\s*$/, '').replace(/\s+/g, ' ').trim();
    let m = clean.match(/^Area of Operation ([IVX]+)\. (.+)$/);
    if (m) { areas.push({ area: m[1], title: m[2], tasks: [] }); continue; }
    m = clean.match(/^Task ([A-Z])\. (.+)$/);
    if (!m) throw new Error('unparsed table-of-contents line: ' + e);
    let title = m[2]; let classes = null;
    const t = title.match(TAG);
    if (t) { classes = t[1].split(/,\s*/); title = title.replace(TAG, '').trim(); }
    areas[areas.length - 1].tasks.push({ letter: m[1], title, classes });
  }
  return areas;
}

export function toTsv(areas, pdfSha) {
  const rows = [
    '# FAA-S-ACS-6C (November 2023) Areas of Operation and Tasks, from the table of contents, extracted with pdftotext -layout from',
    '# https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf',
    '# sha256 ' + pdfSha + '  (regenerate: scripts/acs-task-list-excerpt.mjs)',
    '# kind<TAB>code<TAB>verbatim title<TAB>aircraft classes the task applies to ("-" = all)',
  ];
  for (const a of areas) {
    rows.push(['area', a.area, a.title, '-'].join('\t'));
    for (const t of a.tasks) rows.push(['task', 'PA.' + a.area + '.' + t.letter, t.title, t.classes ? t.classes.join(',') : '-'].join('\t'));
  }
  return rows.join('\n') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname)) {
  const pdf = process.argv[2];
  if (!pdf) { console.error('usage: node scripts/acs-task-list-excerpt.mjs <private_airplane_acs_6.pdf>'); process.exit(1); }
  const text = execFileSync('pdftotext', ['-layout', pdf, '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const sha = crypto.createHash('sha256').update(fs.readFileSync(pdf)).digest('hex');
  const out = new URL('../test/fixtures/acs6c-task-list.tsv', import.meta.url).pathname;
  fs.writeFileSync(out, toTsv(parseToc(text), sha));
  console.log('wrote', out);
}
