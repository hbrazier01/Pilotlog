// Top-bar dropdowns (<details data-nav-group>). Works without JS (click toggles); this adds the
// keyboard + outside-click behavior. External file: strict CSP, no inline script.
const groups = () => Array.from(document.querySelectorAll('details[data-nav-group]'));
const closeAll = (except = null) => { for (const g of groups()) if (g !== except) g.open = false; };

for (const g of groups()) {
  g.addEventListener('toggle', () => { if (g.open) closeAll(g); });
  g.addEventListener('focusout', (e) => {
    if (g.open && e.relatedTarget && !g.contains(e.relatedTarget)) g.open = false;
  });
  g.addEventListener('keydown', (e) => {
    const items = Array.from(g.querySelectorAll('.nav-menu a'));
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!g.open) g.open = true;
      const i = items.indexOf(document.activeElement);
      const next = e.key === 'ArrowDown' ? (i + 1) % items.length : (i <= 0 ? items.length - 1 : i - 1);
      items[next]?.focus();
    }
  });
}

document.addEventListener('click', (e) => {
  for (const g of groups()) if (g.open && !g.contains(e.target)) g.open = false;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const open = groups().find((g) => g.open);
  if (!open) return;
  open.open = false;
  open.querySelector('summary')?.focus();
});
window.addEventListener('pageshow', () => closeAll());
