/**
 * Strict Content-Security-Policy shared by the cockpit pages and /health.
 *
 * Same policy as /cockpit/wb, /play/*, /cfi and the other strict pages: everything must come from this origin, no inline
 * script, no inline style or style="" attribute, no on*= handlers, no eval / wasm-unsafe-eval, no plugins, no <base>.
 * `form-action 'none'` is the default; a route with a real <form> navigation opts in to `form-action 'self'` (see
 * COCKPIT_FORM_ROUTES), and nothing else changes.
 */
export const STRICT_CSP_DIRECTIVES = Object.freeze([
  "default-src 'self'", "script-src 'self'", "style-src 'self'", "img-src 'self' data:", "font-src 'self'",
  "connect-src 'self'", "object-src 'none'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
]);

export const STRICT_CSP = STRICT_CSP_DIRECTIVES.join('; ');
/** Same policy with form-action 'self' (only for a route whose form genuinely submits a same-origin GET/POST). */
export const STRICT_CSP_FORM_SELF = STRICT_CSP_DIRECTIVES.map((d) => (d === "form-action 'none'" ? "form-action 'self'" : d)).join('; ');

/** Cockpit paths with a real (non-JS-handled) form submission. Exactly /cockpit/brief: its "tune" form is a GET to itself. */
export const COCKPIT_FORM_ROUTES = Object.freeze(['/cockpit/brief']);

/** Pure: the CSP value for a request path under /cockpit. */
export function cockpitCspFor(pathname) {
  const p = String(pathname || '').replace(/\/+$/, '') || '/';
  return COCKPIT_FORM_ROUTES.includes(p) ? STRICT_CSP_FORM_SELF : STRICT_CSP;
}

/**
 * Express middleware: set the strict CSP on every response under /cockpit (HTML pages, redirects and 404/500 pages alike).
 * A route that sets its own CSP later (Debrief, Import, Handoff, W&B, Play, CFI) simply overwrites this header.
 */
export function cockpitCsp(req, res, next) {
  // Mounted with app.use('/cockpit'), so req.path is relative to the mount point: use the full path.
  res.set('Content-Security-Policy', cockpitCspFor(req.baseUrl + req.path));
  next();
}

/** /health is plain text; give it the same header plus nosniff. */
export function healthHeaders(res) {
  res.set({ 'Content-Security-Policy': STRICT_CSP, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
}
