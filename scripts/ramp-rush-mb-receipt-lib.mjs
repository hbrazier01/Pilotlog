/** Shared hashing for the Ramp Rush MoonBit receipt (used by the generator script and by the Node test). */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';

export const MB_DIR = 'moonbit/ramprush-mb';
export const ARTIFACTS = [
  'public/js/ramprush-mb/ramprush_mb.js',
  'public/js/ramprush-mb/shell.js',
  'public/js/ramprush-mb/migrate.js',
  'public/js/ramprush-mb/preview.css',
  'pilotlog-cli/src/lib/ramprushmb/rampRushMbPage.mjs',
];
export const LIVE_JS = ['public/js/ramprush/model.js', 'public/js/ramprush/autoplay.js', 'public/js/ramprush/render.js', 'public/js/ramprush/game.js'];

export const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
export const gz = (buf) => zlib.gzipSync(buf, { level: 9 }).length;

/** MoonBit sources + build inputs, sorted, repo-relative (excludes _build and generated .mbti). */
export function sourceFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.posix.join(dir, e.name);
      if (e.isDirectory()) { if (e.name !== '_build' && e.name !== '.mooncakes' && e.name !== 'target') walk(rel); continue; }
      if (/\.mbt$|^moon\.(mod|pkg)$|^build\.sh$/.test(e.name)) out.push(rel);
    }
  };
  walk(MB_DIR);
  return out.sort();
}

export function sourceHashes(root) {
  return sourceFiles(root).map((f) => ({ file: f, sha256: sha256(fs.readFileSync(path.join(root, f))) }));
}

/** Digest over "sha256  path" lines, like `sha256sum` output piped into sha256sum. */
export function treeDigest(rows) { return sha256(rows.map((r) => `${r.sha256}  ${r.file}\n`).join('')); }

export function artifactRows(root, files = ARTIFACTS) {
  return files.map((f) => { const b = fs.readFileSync(path.join(root, f)); return { file: f, sha256: sha256(b), raw: b.length, gzip: gz(b) }; });
}

export function receiptBlock(root) {
  const src = sourceHashes(root);
  const art = artifactRows(root);
  const live = artifactRows(root, LIVE_JS);
  const sum = (rows) => rows.reduce((a, r) => ({ raw: a.raw + r.raw, gzip: a.gzip + r.gzip }), { raw: 0, gzip: 0 });
  const mbShip = art.filter((r) => r.file.startsWith('public/js/ramprush-mb/') && r.file.endsWith('.js'));
  const L = [];
  L.push('', '### Source tree', '', `Source-tree digest (sha256 over the lines below): \`${treeDigest(src)}\``, '', '| sha256 | source |', '|---|---|');
  for (const r of src) L.push(`| \`${r.sha256}\` | \`${r.file}\` |`);
  L.push('', '### Artifacts', '', '| sha256 | artifact | raw bytes | gzip -9 bytes |', '|---|---|---:|---:|');
  for (const r of art) L.push(`| \`${r.sha256}\` | \`${r.file}\` | ${r.raw} | ${r.gzip} |`);
  L.push('', '### Live JS version (for size comparison; unchanged by this preview)', '', '| sha256 | file | raw bytes | gzip -9 bytes |', '|---|---|---:|---:|');
  for (const r of live) L.push(`| \`${r.sha256}\` | \`${r.file}\` | ${r.raw} | ${r.gzip} |`);
  const a = sum(mbShip), b = sum(live);
  L.push('', `Game JavaScript shipped: MoonBit preview ${a.raw} B raw / ${a.gzip} B gzip (ramprush_mb.js minified by esbuild + shell.js + migrate.js, both as served; gzip summed per file) vs live ${b.raw} B raw / ${b.gzip} B gzip (4 modules, unminified, as served).`, '');
  return L.join('\n');
}
