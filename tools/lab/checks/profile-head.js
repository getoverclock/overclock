async () => {
  // The profile head stays inside the window (D106). Run at 360x800 on the pages profile, profile-other and
  // profile-low, once for each card style; the two clicks pick it (standard is there already):
  //   pnpm lab eval --build <name> --path /profile/tourist --theme overclock-light --viewport 360x800 --do 'click:.oc-pc-style' --do 'click:[data-value="compact"]' --file tools/lab/checks/profile-head.js
  // It returns { ok, fails, values }. `page` is the width of the whole page; other parts of the page may widen it.
  const fails = [];
  const values = { window: innerWidth, page: document.documentElement.scrollWidth, cards: {} };
  const settle = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const hero = () => document.querySelector('#oc-profile-hero');
  if (!hero()) return { ok: false, fails: ['no profile head on the page'], values };
  await document.fonts.ready;

  /** Cut by a parent on purpose, such as a long name that ends in an ellipsis. */
  const isCut = (node) => {
    for (let at = node.parentElement; at && at !== hero(); at = at.parentElement)
      if (getComputedStyle(at).overflowX !== 'visible') return true;
    return false;
  };

  const check = async (name) => {
    await settle();
    const frame = hero().getBoundingClientRect();
    values.cards[name] = `${Math.round(frame.width)} x ${Math.round(frame.height)}`;
    if (frame.right > innerWidth) fails.push(`${name}: the head ends at ${frame.right}, the window at ${innerWidth}`);
    for (const node of hero().querySelectorAll('*')) {
      const box = node.getBoundingClientRect();
      if (!box.width || !box.height || node.closest('svg')) continue;
      if ((box.right > Math.min(frame.right, innerWidth) + 0.5 || box.left < frame.left - 0.5) && !isCut(node))
        fails.push(`${name}: ${node.className || node.localName} is at ${box.left} to ${box.right}`);
    }
  };
  await check(hero().dataset.ocPc);

  // The page around the head: with the head gone the page must not get narrower.
  const before = document.documentElement.scrollWidth;
  hero().style.display = 'none';
  values.pageWithoutHead = document.documentElement.scrollWidth;
  hero().style.display = '';
  if (before > Math.max(innerWidth, values.pageWithoutHead))
    fails.push(`the head widens the page from ${values.pageWithoutHead} to ${before}`);
  return { ok: fails.length === 0, fails, values };
};
