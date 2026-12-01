// app.js — Ramp Mode UI: capture form, annunciator lamps, pending + recently-synced lists, auto-sync when the link returns.
// Sync is attempted only when the server says this browser has a session. Signed out / demo = local-only, by design.
import { saveFlight, listPending, listSynced, syncPending, discardPending, clearSynced, onOutboxChange } from "./outbox.js";

const $ = (id) => document.getElementById(id);
const form = $("flight-form");
let syncing = false;
let account = { known: false, signedIn: false };
let confirmingDiscard = null;

function lamp(id, cls, text) {
  const el = $(id);
  el.className = `lamp ${cls}`;
  el.dataset.state = cls.replace("lamp-", "");
  $(`${id}-text`).textContent = text;
}
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 4000); }
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n; };

function renderNet() { navigator.onLine ? lamp("lamp-net", "lamp-green", "ONLINE") : lamp("lamp-net", "lamp-amber", "OFFLINE"); }

function renderAccount() {
  if (!account.known) lamp("lamp-acct", "lamp-off", "—");
  else if (account.signedIn) lamp("lamp-acct", "lamp-green", "SIGNED IN");
  else lamp("lamp-acct", "lamp-cyan", "LOCAL ONLY");
  $("acct-note").hidden = !(account.known && !account.signedIn);
}
async function refreshAccount() {
  if (!navigator.onLine) return account;
  try {
    const res = await fetch("/api/v2/ramp/status", { cache: "no-store", credentials: "same-origin" });
    if (!res.ok) throw new Error(String(res.status));
    const s = await res.json();
    account = { known: true, signedIn: s.signedIn === true };
  } catch { /* link flaked: keep what we knew */ }
  renderAccount();
  return account;
}

function summaryLine(f) { return `${f.date}  ${f.aircraftIdent}  ${f.from}→${f.to}  ${f.total.toFixed(1)} h`; }
function tag(cls, label) { return el("span", `tag ${cls}`, label); }

function pendingItem(r) {
  const li = el("li", `entry ${r.integrity === "ok" ? "" : "entry-bad"}`);
  li.dataset.integrity = r.integrity;
  li.dataset.id = r.clientEntryId;
  const main = el("div", "entry-main", summaryLine(r.flight));
  const tags = el("div", "entry-tags");
  tags.append(tag("tag-unsigned", "UNSIGNED"),
    r.integrity === "ok" ? tag("tag-seal", `SEAL ${r.sha256.slice(0, 8)}`) : tag("tag-bad", "SEAL BROKEN — NOT SENT"));
  if (r.lastError) tags.append(tag("tag-bad", r.lastError.toUpperCase()));
  const flagged = r.integrity !== "ok" || r.lastError;
  const discard = el("button", "btn-mini", confirmingDiscard === r.clientEntryId ? "CONFIRM DISCARD" : "DISCARD");
  discard.type = "button"; discard.dataset.act = "discard"; discard.dataset.id = r.clientEntryId;
  if (flagged || confirmingDiscard === r.clientEntryId) discard.classList.add("btn-mini-warn");
  li.append(main, tags, discard);
  return li;
}
function syncedItem(r) {
  const li = el("li", "entry entry-done");
  li.dataset.id = r.clientEntryId;
  li.append(el("div", "entry-main", summaryLine(r.flight)));
  const tags = el("div", "entry-tags");
  tags.append(tag("tag-seal", "SYNCED"), tag("tag-unsigned", "UNSIGNED · AWAITING CFI SIGNATURE"));
  li.append(tags);
  return li;
}

async function renderPending() {
  const items = await listPending();
  $("pending-list").replaceChildren(...items.map(pendingItem));
  $("pending-empty").hidden = items.length > 0;
  const bad = items.filter((r) => r.integrity !== "ok" || r.lastError).length;
  if (!items.length) lamp("lamp-outbox", "lamp-green", "0 PENDING");
  else lamp("lamp-outbox", bad ? "lamp-red" : "lamp-amber", `${items.length} PENDING`);
  const synced = await listSynced();
  $("synced-list").replaceChildren(...synced.map(syncedItem));
  $("synced-empty").hidden = synced.length > 0;
  $("clear-synced-btn").hidden = synced.length === 0;
  if (items.length && navigator.storage?.persisted) {
    navigator.storage.persisted().then((p) => { $("storage-note").hidden = p; }).catch(() => {});
  } else $("storage-note").hidden = true;
  return items;
}

async function doSync(reason) {
  if (syncing) return;
  if (!navigator.onLine) { lamp("lamp-sync", "lamp-amber", "HOLD"); return; }
  syncing = true; lamp("lamp-sync", "lamp-cyan", "XFER");
  try {
    await refreshAccount();
    if (account.known && !account.signedIn) {
      lamp("lamp-sync", "lamp-cyan", "LOCAL");
      if (reason === "manual") toast("Sign in to sync. Flights stay on this device until then.");
      return;
    }
    if (!account.known) { lamp("lamp-sync", "lamp-amber", "RETRY"); return; }
    const s = await syncPending();
    if (s.error) { lamp("lamp-sync", "lamp-amber", "RETRY"); if (reason === "manual") toast(s.error); }
    else if (s.sent) { lamp("lamp-sync", "lamp-green", "DONE"); toast(`Synced ${s.accepted + s.duplicate} flight${s.accepted + s.duplicate === 1 ? "" : "s"}. Awaiting instructor signature.`); }
    else lamp("lamp-sync", "lamp-green", "DONE");
  } finally { syncing = false; await renderPending(); }
}

form.addEventListener("submit", async (ev) => {
  ev.preventDefault();
  const data = Object.fromEntries(new FormData(form).entries());
  const res = await saveFlight(data);
  $("form-errors").replaceChildren(...(res.issues ?? []).map((i) => el("li", "", `${i.field.toUpperCase()}: ${i.message}`)));
  if (!res.ok) return;
  const keepDate = data.date;
  form.reset(); form.elements.date.value = keepDate;
  navigator.storage?.persist?.().catch?.(() => {});
  await renderPending();
  toast(!navigator.onLine ? "Logged on device. Will sync when online." : account.signedIn ? "Logged. Syncing." : "Logged on this device.");
  doSync("auto");
});
$("sync-btn").addEventListener("click", () => doSync("manual"));
$("pending-list").addEventListener("click", async (ev) => {
  const b = ev.target.closest("button[data-act=discard]");
  if (!b) return;
  if (confirmingDiscard !== b.dataset.id) { confirmingDiscard = b.dataset.id; await renderPending(); return; }
  confirmingDiscard = null;
  await discardPending(b.dataset.id);
  await renderPending();
});
$("clear-synced-btn").addEventListener("click", async () => { await clearSynced(); await renderPending(); });
addEventListener("online", () => { renderNet(); doSync("auto"); });
addEventListener("offline", () => { renderNet(); lamp("lamp-sync", "lamp-amber", "HOLD"); });
onOutboxChange(() => renderPending());

form.elements.date.value = new Date().toLocaleDateString("en-CA");
renderNet();
renderAccount();
renderPending().then(() => doSync("auto"));
if ("serviceWorker" in navigator) navigator.serviceWorker.register("/ramp/sw.js", { scope: "/ramp/" }).catch(() => {});
window.__rampReady = true;
