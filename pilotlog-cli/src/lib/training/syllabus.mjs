/**
 * Training syllabus: the lesson sequence shown on /cockpit/training. Each lesson has a stable URL slug that
 * /cockpit/brief and /cockpit/debrief accept as ?lesson=<slug>. `briefInput` is what the Pre-Lesson Brief matches
 * against its ACS lesson presets (a preset id or keywords), so a syllabus lesson never needs its own ACS copy.
 */
export const SYLLABUS = Object.freeze([
  { n: '01', slug: 'preflight-taxi', title: 'Preflight & taxi flow', tags: ['PA.II', 'Ground'], status: 'done', briefInput: 'radio' },
  { n: '02', slug: 'takeoffs-landings', title: 'Normal & crosswind takeoffs/landings', tags: ['PA.IV'], status: 'done', briefInput: 'landings' },
  { n: '03', slug: 'steep-turns-ground-reference', title: 'Steep turns & ground reference', tags: ['PA.V'], status: 'active', briefInput: 'steep turns, ground reference' },
  { n: '04', slug: 'slow-flight-stalls', title: 'Slow flight & stalls', tags: ['PA.VII'], status: 'next', briefInput: 'slow flight, stalls' },
  { n: '05', slug: 'short-soft-field', title: 'Short & soft field', tags: ['PA.IV'], status: 'queued', briefInput: 'short-soft' },
  { n: '06', slug: 'night-local', title: 'Night local', tags: ['PA.XI', '§61.109'], status: 'queued', briefInput: 'night' },
  { n: '07', slug: 'dual-xc', title: 'Dual XC to KCOS', tags: ['PA.VI', 'XC'], status: 'queued', briefInput: 'xc-prep' },
  { n: '08', slug: 'hood-basic-instruments', title: 'Hood / basic instruments', tags: ['PA.VIII'], status: 'queued', briefInput: 'hood' },
]);

const BY_SLUG = new Map(SYLLABUS.map((l) => [l.slug, l]));

/** Syllabus lesson for a ?lesson= value, or null (unknown, empty, or free text). Case-insensitive; never throws. */
export function lessonBySlug(value) {
  const key = String(value ?? '').slice(0, 80).trim().toLowerCase();
  return BY_SLUG.get(key) || null;
}

/** Brief / Debrief URL for a lesson. `q` is the demo query from demoQ() ('' or '?demo=1'). */
export function lessonHref(page, slug, q = '') {
  return `/cockpit/${page}${q}${q ? '&' : '?'}lesson=${encodeURIComponent(slug)}`;
}
