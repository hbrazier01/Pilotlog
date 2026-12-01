/**
 * routes.mjs — Ramp Mode (offline-first flight capture): the static app shell, service worker, manifest and status endpoint.
 *
 *   GET  /ramp/                    capture + read page (static HTML, strict CSP: no inline script/style/handlers)
 *   GET  /ramp/sw.js               service worker, scope /ramp/ (caches only the Ramp Mode shell; never an API or any other page)
 *   GET  /ramp/manifest.webmanifest, /ramp/icon.svg, /ramp/ramp.css, /ramp/js/*.js
 *   GET  /ramp/js/canonical.js     the shared canonical/validation module (the same file the server verifies with)
 *   GET  /api/v2/ramp/status       { signedIn, sync } so the page knows whether it may sync (never cached)
 *   POST /api/v2/ramp/sync         per-student, accounts v2 only (mounted in studentRoutes). With accounts off the fallback
 *                                  below answers 401, so a signed-out/demo device keeps its flights local.
 *
 * Kill switch: PILOTLOG_RAMP_MODE=false (or 0/off) removes the page and API; /ramp/sw.js then serves a worker that clears
 * its caches and unregisters itself, so devices that installed it stop serving a stale shell.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(here, "../../../../public/ramp");
export const RAMP_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
  "worker-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
export const RAMP_PATHS = Object.freeze({ page: "/ramp/", status: "/api/v2/ramp/status", sync: "/api/v2/ramp/sync" });

/** On by default; PILOTLOG_RAMP_MODE=false|0|off|no|disabled turns it off. */
export function rampModeEnabled(env = process.env) {
  return !["false", "0", "off", "no", "disabled"].includes(String(env.PILOTLOG_RAMP_MODE ?? "").trim().toLowerCase());
}

const KILL_SW = `self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("pilotlog-ramp-")).map((k) => caches.delete(k))))
    .then(() => self.registration.unregister())));
`;

export function registerRampRoutes(app, { env = process.env } = {}) {
  const enabled = rampModeEnabled(env);
  const secure = (res) => res.set({ "Content-Security-Policy": RAMP_CSP, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer" });
  const send = (res, file, type) => { if (type) res.type(type); res.sendFile(path.join(PUBLIC_DIR, file)); };

  if (!enabled) {
    app.get("/ramp/sw.js", (_req, res) => { secure(res).set("Cache-Control", "no-cache").type("application/javascript").send(KILL_SW); });
    app.get(["/ramp", "/ramp/*splat", RAMP_PATHS.status], (_req, res) => res.status(404).json({ error: "Ramp Mode is turned off" }));
    app.post(RAMP_PATHS.sync, (_req, res) => res.status(404).json({ error: "Ramp Mode is turned off" }));
    return false;
  }

  app.get("/ramp", (req, res) => { // Express routing is non-strict, so test the raw URL for the trailing slash
    if (!req.originalUrl.split("?")[0].endsWith("/")) return res.redirect(301, `/ramp/${req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : ""}`);
    secure(res).set("Cache-Control", "no-cache"); send(res, "index.html");
  });
  app.get("/ramp/sw.js", (_req, res) => {
    secure(res).set({ "Cache-Control": "no-cache", "Service-Worker-Allowed": "/ramp/" }); send(res, "sw.js", "application/javascript");
  });
  app.get("/ramp/js/canonical.js", (_req, res) => {
    secure(res).set("Cache-Control", "no-cache").type("application/javascript"); res.sendFile(path.join(here, "canonical.mjs"));
  });
  app.get("/ramp/manifest.webmanifest", (_req, res) => { secure(res).set("Cache-Control", "no-cache"); send(res, "manifest.webmanifest", "application/manifest+json"); });
  app.use("/ramp", (_req, res, next) => { secure(res); next(); }, express.static(PUBLIC_DIR, { index: false, maxAge: 0, dotfiles: "ignore" }));

  // Signed in = this device may sync to the student's own logbook. Everything else (signed out, ?demo, accounts off) is local-only.
  app.get(RAMP_PATHS.status, (req, res) => {
    res.set("Cache-Control", "no-store");
    const signedIn = !!req.accountV2?.studentId;
    res.json({ signedIn, sync: signedIn, mode: signedIn ? "sync" : "local", signIn: signedIn ? null : "/signin" });
  });
  // Accounts-off fallback (the real handler is in studentRoutes and answers first when accounts v2 is on).
  app.post(RAMP_PATHS.sync, (_req, res) => {
    res.set("Cache-Control", "no-store").status(401).json({ error: "sign in required", signIn: "/signin" });
  });
  return true;
}
