// Regenerates test/fixtures/acs6c-debrief-excerpt.tsv from the FAA PDF text.
// Usage: pdftotext private_airplane_acs_6.pdf acs.txt && node scripts/debrief-acs-excerpt.mjs acs.txt <sha256-of-pdf>
// Only task titles and skill elements referenced by public/js/debrief/acs-ref.js are written. Text is copied
// verbatim from the PDF (line wraps joined with one space, ASEL/AMEL designations dropped from titles).
import fs from 'node:fs';
import { DEBRIEF_ACS_TASKS, DEBRIEF_ACS_SKILLS } from '../public/js/debrief/acs-ref.js';

const [file, sha = 'unknown'] = process.argv.slice(2);
if (!file) { console.error('usage: node scripts/debrief-acs-excerpt.mjs <pdftotext output> [sha256]'); process.exit(2); }
const lines = fs.readFileSync(file, 'utf8').split('\n');
const tasks = {}, skills = {};
let area = null, bodyStarted = false;
for (let i = 0; i < lines.length; i++) {
  const t = lines[i].trim();
  const a = t.match(/^Area of Operation ([IVX]+)\. /);
  if (a) { area = a[1]; if (area === 'I' && i > 300) bodyStarted = true; continue; }
  const k = t.match(/^Task ([A-Z])\. (.+?)(?: \((?:ASEL|AMEL|ASES|AMES)(?:, (?:ASEL|AMEL|ASES|AMES))*\))?$/);
  if (k && bodyStarted && area && !t.includes('....')) { const code = `PA.${area}.${k[1]}`; if (!tasks[code]) tasks[code] = k[2]; continue; }
  const s = t.match(/^(PA\.[IVX]+\.[A-Z]\.S\d+)$/);
  if (s && !skills[s[1]]) {
    let j = i + 1; while (j < lines.length && !lines[j].trim()) j++;
    const buf = [];
    while (j < lines.length && lines[j].trim() && !/^PA\./.test(lines[j].trim())) buf.push(lines[j++].trim());
    skills[s[1]] = buf.join(' ');
  }
}
const out = [
  '# FAA-S-ACS-6C (November 2023) excerpt, extracted with pdftotext from',
  '# https://www.faa.gov/training_testing/testing/acs/private_airplane_acs_6.pdf',
  `# sha256 ${sha}  (regenerate: scripts/debrief-acs-excerpt.mjs)`,
  '# Only the elements the Post-Flight Debrief references. kind<TAB>code<TAB>verbatim text',
];
for (const code of Object.keys(DEBRIEF_ACS_TASKS)) {
  if (!tasks[code]) throw new Error(`task ${code} not found in ${file}`);
  out.push(`task\t${code}\t${tasks[code]}`);
}
for (const code of Object.keys(DEBRIEF_ACS_SKILLS)) {
  if (!skills[code]) throw new Error(`skill ${code} not found in ${file}`);
  out.push(`skill\t${code}\t${skills[code]}`);
}
fs.writeFileSync('test/fixtures/acs6c-debrief-excerpt.tsv', out.join('\n') + '\n');
console.log(`wrote ${out.length - 4} rows`);
