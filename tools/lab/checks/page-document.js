() => {
  // The html element carries the page's own declarations in every palette theme (D145): its background, the color of
  // native controls, the scrollbar and the room an anchor jump leaves for the sticky top bar. A rule that compiles to
  // a selector nothing matches leaves them at the browser's defaults without any error. Run it in a palette theme:
  //   pnpm lab eval --build <name> --path /blog/entry/159436 --theme overclock-dark --file tools/lab/checks/page-document.js
  // In Classic the check wants the browser's defaults instead. Returns { ok, fails, values }.
  const html = document.documentElement;
  const style = getComputedStyle(html);
  const classic = !html.hasAttribute('data-oc-ds');
  // A probe turns each token into the form getComputedStyle gives.
  const probe = document.createElement('i');
  probe.style.cssText =
    'position:absolute;background:var(--site-bg);accent-color:var(--site-accent);' +
    'scrollbar-color:var(--site-line-strong) transparent;scroll-padding-top:var(--oc-aside-top)';
  document.body.append(probe);
  const token = getComputedStyle(probe);
  const fails = [];
  const values = {};
  const defaults = { accentColor: 'auto', scrollbarColor: 'auto', scrollPaddingTop: 'auto' };
  for (const name of ['backgroundColor', 'accentColor', 'scrollbarColor', 'scrollPaddingTop']) {
    values[name] = style[name];
    if (classic && !(name in defaults)) continue;
    const wanted = classic ? defaults[name] : token[name];
    if (style[name] !== wanted) fails.push(`${name} is ${style[name]}, not ${wanted}`);
    if (!classic && token[name] === defaults[name]) fails.push(`the token behind ${name} has no value`);
  }
  probe.remove();
  if (!classic) {
    // The site's own bar; a preview of a bar style is inside a layer. A bar that scrolls away needs no room.
    const bar = document.querySelector('body > .oc-bar-wrap:not([data-oc-bar-preview]) > header.oc-bar');
    if (!bar) fails.push('no top bar found');
    else if (getComputedStyle(bar.parentElement).position === 'sticky') {
      values.barBottom = bar.getBoundingClientRect().bottom;
      if (!(values.barBottom <= parseFloat(style.scrollPaddingTop)))
        fails.push(`the top bar ends at ${values.barBottom} px, below the room of ${style.scrollPaddingTop}`);
    }
  }
  return { ok: fails.length === 0, fails, values };
};
