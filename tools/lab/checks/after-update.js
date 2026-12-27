// Runs in the page for after-update.mts. Finds the controls of Overclock that a person can see and tells what a press does.
window.ocUpdateCheck = (() => {
  const OWN = '.oc, [class^="oc-"], [class*=" oc-"]';
  const CONTROL =
    'a[href], button, input, select, textarea, summary, [role="button"], [contenteditable="true"], [data-oc-holds-control]';
  const NOTICE = '.oc-reload-notice';
  const isSeen = (node) =>
    node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && node.getBoundingClientRect().width > 1;
  const isOwn = (node) => {
    const own = node.closest(OWN);
    if (!own || own === document.documentElement || own === document.body || node.closest(NOTICE)) return false;
    const form = node.closest('form[action]');
    return !form || form === own || !own.contains(form);
  };
  const nameOf = (node) =>
    [
      node.tagName.toLowerCase(),
      // A control that is switched off gets a class, and it is still the same control.
      ...[...node.classList].filter((name) => name.startsWith('oc-') && name !== 'oc-off'),
      node.getAttribute('aria-label') ?? node.getAttribute('title') ?? node.textContent.trim().slice(0, 24),
    ].join(' ');
  /** Stands still while the page scrolls, so nobody can bring it out from under something. */
  const isStill = (node) => {
    for (let one = node; one; one = one.parentElement)
      if (/fixed|sticky/.test(getComputedStyle(one).position)) return true;
    return false;
  };
  const isWriting = (node) =>
    node.matches('textarea, [contenteditable="true"]') ||
    (node.matches('input') && !/^(checkbox|radio|button|submit|range|file|color)$/.test(node.type));
  const isDisabled = (node) =>
    node.matches(':disabled') || (node.ariaDisabled === 'true' && !node.hasAttribute('data-oc-off'));
  /** One control for each name, and three links of a kind: a list has a hundred equal rows. */
  const controls = () => {
    const found = new Map();
    const kinds = new Map();
    for (const node of document.querySelectorAll(CONTROL)) {
      const name = nameOf(node);
      if (found.has(name) || !isOwn(node) || !isSeen(node) || isDisabled(node)) continue;
      const kind = node.matches('a[href]') ? node.className : name;
      kinds.set(kind, (kinds.get(kind) ?? 0) + 1);
      if (kinds.get(kind) <= 3) found.set(name, node);
    }
    return found;
  };
  /** The control that carries a mark, or the first one in the part that carries it. */
  const marked = (mark) =>
    [...document.querySelectorAll(`[data-oc-works-alone="${mark}"]`)]
      .flatMap((part) => (part.matches(CONTROL) ? [part] : [...part.querySelectorAll(CONTROL), part]))
      .find((node) => isSeen(node) && !isDisabled(node));
  const state = () => ({
    layers: document.querySelectorAll('dialog[open], :popover-open').length,
    scroll: [
      scrollX,
      scrollY,
      ...[...document.querySelectorAll('[class*="oc-"]')].map((node) => node.scrollTop),
    ].join(),
    address: location.href,
    focus: document.activeElement,
    copied: window.ocCopied ?? 0,
    leaves,
  });
  let noisy = new WeakSet();
  let changes = [];
  const watcher = new MutationObserver((records) => {
    for (const { target, type } of records) {
      const node = target.nodeType === 1 ? target : target.parentElement;
      if (node && !node.closest(NOTICE)) changes.push({ node, type });
    }
  });
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  navigator.clipboard.writeText = () => {
    window.ocCopied = (window.ocCopied ?? 0) + 1;
    return Promise.resolve();
  };
  // A press must not lead away: that it would is what counts. A page that Chrome loaded ahead asks no server.
  let leaves = 0;
  navigation.addEventListener('navigate', (event) => {
    if (event.destination.sameDocument || !event.cancelable) return;
    leaves++;
    event.preventDefault();
  });
  let before = null;
  return {
    names: () => [...controls().keys()],
    /** What changes by itself, such as a clock, says nothing about a press. */
    async learnNoise() {
      watcher.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
      changes = [];
      await wait(1500);
      for (const { node } of changes) noisy.add(node);
      changes = [];
    },
    /** Where to press, or why not. A name is one of `names()`, or `mark:` and the name of a mark. */
    async aim(name) {
      const node = name.startsWith('mark:') ? marked(name.slice(5)) : controls().get(name);
      if (!node) return { gone: true };
      node.scrollIntoView({ block: 'center', behavior: 'instant' });
      await wait(120);
      const box = node.getBoundingClientRect();
      const x = Math.min(box.left + box.width / 2, box.left + 40);
      const y = box.top + box.height / 2;
      const top = document.elementFromPoint(x, y);
      const isHit = !!top && (node.contains(top) || top.contains(node));
      before = state();
      changes = [];
      return {
        x,
        y,
        isHit,
        isLink:
          node.matches('a[href]') && !node.getAttribute('href').startsWith('#oc-') && node.getAttribute('href') !== '#',
        isWriting: isWriting(node),
        isOff: node.hasAttribute('data-oc-off'),
        mark: node.closest('[data-oc-works-alone]')?.getAttribute('data-oc-works-alone') ?? null,
        isReadOnly: node.readOnly === true,
      };
    },
    /** The names of what a press changed. */
    effect() {
      const now = state();
      const parts = Object.keys(now).filter((key) => key !== 'focus' && now[key] !== before[key]);
      if (changes.some(({ node }) => !noisy.has(node))) parts.push('page');
      return parts;
    },
    hasNotice: () => !!document.querySelector(NOTICE),
    closeNotice: () => document.querySelector(`${NOTICE}-close`)?.click(),
    /** Controls that lie under the notice at this scroll place, in this window. */
    underNotice() {
      const notice = document.querySelector(NOTICE)?.getBoundingClientRect();
      if (!notice) return ['no notice'];
      return [...controls()]
        .filter(([, node]) => {
          const box = node.getBoundingClientRect();
          const isFixed = isStill(node);
          return (
            isFixed &&
            box.left < notice.right &&
            box.right > notice.left &&
            box.top < notice.bottom &&
            box.bottom > notice.top
          );
        })
        .map(([name]) => name);
    },
  };
})();
