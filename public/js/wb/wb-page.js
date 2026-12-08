// SAMPLE - not for flight planning. DOM wiring for /cockpit/wb?demo=1 (no inline script, strict CSP).
import { SAMPLE_AIRCRAFT } from './sample-aircraft.js';
import { evaluateWB, densityAltitude, KERNEL_VERSION } from './wbda.js';

const $ = (id) => document.getElementById(id);
const SVG = 'http://www.w3.org/2000/svg';
const fmt = (n, d = 1) => Number(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
const el = (tag, attrs = {}, text) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); if (text != null) e.textContent = text; return e; };
const sv = (tag, attrs = {}, text) => { const e = document.createElementNS(SVG, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v)); if (text != null) e.textContent = text; return e; };

function buildForm() {
  const box = $('wb-stations');
  for (const s of SAMPLE_AIRCRAFT.stations) {
    const lab = el('label', { class: 'wb-row' });
    lab.append(el('span', {}, `${s.label} (lb)`));
    const inp = el('input', { id: `wb-${s.id}`, type: 'number', step: '1', min: '0', value: String(s.defaultLb), inputmode: 'decimal' });
    if (s.fixed) inp.setAttribute('readonly', '');
    lab.append(inp); box.append(lab);
  }
  $('wb-fuel').value = String(SAMPLE_AIRCRAFT.fuel.defaultGal);
}

function drawChart(r) {
  const svg = $('wb-chart'); svg.replaceChildren();
  const env = SAMPLE_AIRCRAFT.envelope;
  const xs = env.map((v) => v.armIn), ys = env.map((v) => v.weightLb);
  const x0 = Math.min(...xs) - 3, x1 = Math.max(...xs) + 3, y0 = Math.min(...ys) - 150, y1 = Math.max(...ys) + 150;
  const X = (a) => 30 + ((a - x0) / (x1 - x0)) * 280, Y = (w) => 200 - ((w - y0) / (y1 - y0)) * 185;
  svg.append(sv('polygon', { class: 'env', points: env.map((v) => `${X(v.armIn)},${Y(v.weightLb)}`).join(' ') }));
  svg.append(sv('text', { x: 30, y: 214 }, `CG (in) ${x0.toFixed(0)}–${x1.toFixed(0)}`));
  svg.append(sv('text', { x: 4, y: 12 }, `lb ${y0}–${y1}`));
  svg.append(sv('text', { x: 200, y: 214 }, 'SAMPLE envelope'));
  if (r.cgIn != null && Number.isFinite(r.cgIn)) {
    const cx = Math.max(4, Math.min(316, X(r.cgIn))), cy = Math.max(4, Math.min(216, Y(r.totalWeightLb)));
    svg.append(sv('circle', { cx, cy, r: 5, class: r.envelope === 'PASS' ? 'pt-pass' : 'pt-fail' }));
  }
}

function renderWB() {
  const weightsLb = {};
  for (const s of SAMPLE_AIRCRAFT.stations) weightsLb[s.id] = $(`wb-${s.id}`).value;
  const r = evaluateWB(SAMPLE_AIRCRAFT, { weightsLb, fuelGal: $('wb-fuel').value });
  const out = $('wb-result'); out.replaceChildren(); out.className = 'wb-result ' + (r.status === 'PASS' ? 'pass' : 'fail');
  out.append(el('div', { class: 'big' }, `${r.status} — ${r.label}`));
  out.append(el('div', {}, r.reason));
  for (const w of r.stationWarnings || []) out.append(el('div', {}, '⚠ ' + w));
  if (r.status !== 'INVALID') out.append(el('div', {}, `Total ${fmt(r.totalWeightLb)} lb · moment ${fmt(r.totalMomentLbIn, 0)} lb-in · CG ${r.cgIn == null ? '—' : fmt(r.cgIn, 2) + ' in'}`));
  const tb = $('wb-rows'); tb.replaceChildren();
  for (const s of r.stations || []) {
    const tr = el('tr');
    tr.append(el('td', {}, s.label + (s.fuelGal != null ? ` (${fmt(s.fuelGal)} gal)` : '')), el('td', {}, fmt(s.weightLb)), el('td', {}, fmt(s.armIn, 2)), el('td', {}, fmt(s.momentLbIn, 0)));
    tb.append(tr);
  }
  drawChart(r);
}

function renderDA() {
  const r = densityAltitude({ fieldElevationFt: $('da-elev').value, altimeterInHg: $('da-alt').value, oatC: $('da-oat').value });
  const out = $('da-result'); out.replaceChildren(); out.className = 'wb-result';
  if (!r.ok) { out.append(el('div', {}, r.reason)); return; }
  out.append(el('div', { class: 'big' }, `DA ≈ ${fmt(r.densityAltitudeFt, 0)} ft (SAMPLE)`));
  out.append(el('div', {}, `Pressure altitude ${fmt(r.pressureAltitudeFt, 0)} ft · ISA ${fmt(r.isaTempC)} °C · ISA deviation ${r.isaDeviationC >= 0 ? '+' : ''}${fmt(r.isaDeviationC)} °C`));
}

buildForm();
$('wb-kernel').textContent = KERNEL_VERSION + ' (MoonBit → JS)';
$('wb-form').addEventListener('input', renderWB);
$('da-form').addEventListener('input', renderDA);
for (const f of ['wb-form', 'da-form']) $(f).addEventListener('submit', (e) => e.preventDefault());
renderWB(); renderDA();
