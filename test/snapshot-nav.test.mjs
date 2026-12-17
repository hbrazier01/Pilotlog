/**
 * Backups nav link: shown under Logbook (after Import CSV) only when PILOTLOG_ENABLE_SNAPSHOT_BACKUP is on.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderNav, navGroups, NAV_GROUPS, shellStart } from '../pilotlog-cli/src/lib/cockpit/chrome.mjs';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BACKUPS_LINK = /<a[^>]*href="\/backups"[^>]*>Backups<\/a>/;

test('nav: Backups link present when PILOTLOG_ENABLE_SNAPSHOT_BACKUP is on', () => {
  for (const v of ['true', '1', 'TRUE']) {
    const html = renderNav(esc, { active: 'logbook', env: { PILOTLOG_ENABLE_SNAPSHOT_BACKUP: v } });
    assert.match(html, BACKUPS_LINK, 'flag=' + v);
  }
  const logbook = navGroups({ PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'true' }).find((g) => g.id === 'logbook-group');
  const ids = logbook.items.map((n) => n.id);
  assert.equal(ids[ids.indexOf('import') + 1], 'backups', 'sits right after Import CSV');
});

test('nav: Backups link absent when the flag is off, unset or not exactly true/1', () => {
  for (const env of [{}, { PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'false' }, { PILOTLOG_ENABLE_SNAPSHOT_BACKUP: '0' }, { PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'yes' }]) {
    const html = renderNav(esc, { active: 'logbook', env });
    assert.doesNotMatch(html, /href="\/backups"/, JSON.stringify(env));
    assert.equal(navGroups(env), NAV_GROUPS, 'off: the shared nav is returned unchanged');
  }
});

test('nav: never carries ?demo=1, marks itself current on the Backups page, and does not mutate NAV_GROUPS', () => {
  const html = renderNav(esc, { active: 'backups', demo: true, env: { PILOTLOG_ENABLE_SNAPSHOT_BACKUP: 'true' } });
  assert.match(html, /<a class="on" href="\/backups" aria-current="page" role="menuitem">Backups<\/a>/);
  assert.doesNotMatch(html, /\/backups\?demo/);
  assert.ok(!NAV_GROUPS.find((g) => g.id === 'logbook-group').items.some((n) => n.id === 'backups'));
});

test('nav: shellStart follows process.env (what the server reads)', () => {
  const prev = process.env.PILOTLOG_ENABLE_SNAPSHOT_BACKUP;
  try {
    delete process.env.PILOTLOG_ENABLE_SNAPSHOT_BACKUP;
    assert.doesNotMatch(shellStart({ title: 'T', active: 'logbook', demo: false, escapeHtml: esc }), /href="\/backups"/);
    process.env.PILOTLOG_ENABLE_SNAPSHOT_BACKUP = 'true';
    assert.match(shellStart({ title: 'T', active: 'logbook', demo: false, escapeHtml: esc }), BACKUPS_LINK);
  } finally {
    if (prev === undefined) delete process.env.PILOTLOG_ENABLE_SNAPSHOT_BACKUP; else process.env.PILOTLOG_ENABLE_SNAPSHOT_BACKUP = prev;
  }
});
