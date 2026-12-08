// Applies data-st="prop:value;prop:value" to elements through the CSSOM. The server renders computed values (bar widths,
// positions, gauge angles) in data-st instead of style="" because the strict CSP (style-src 'self') blocks style attributes;
// style.setProperty() is not blocked. Classic blocking script placed at the end of <body>; idempotent.
(function () {
  function apply(root) {
    var els = (root || document).querySelectorAll('[data-st]');
    for (var i = 0; i < els.length; i++) {
      var el = els[i], decls = el.getAttribute('data-st').split(';');
      for (var j = 0; j < decls.length; j++) {
        var d = decls[j], k = d.indexOf(':');
        if (k > 0) el.style.setProperty(d.slice(0, k).trim(), d.slice(k + 1).trim());
      }
      el.removeAttribute('data-st');
    }
  }
  window.plApplyDataStyles = apply;
  apply(document);
})();
