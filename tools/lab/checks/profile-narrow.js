async () => {
  // A profile never scrolls sideways on a phone (D108). Run at 360x800 on the own profile and on /profile/tourist:
  //   pnpm lab eval --build <name> --path /profile/<handle> --theme overclock-dark --viewport 360x800 --file tools/lab/checks/profile-narrow.js
  // It returns { ok, fails, values }. `fails` names the innermost elements that end past the window. It also waits for
  // contest strengths, whose solve rate bars must be wide enough to compare (D149).
  const width = document.documentElement.clientWidth;
  const past = (el) => el.getBoundingClientRect().right > width + 0.5;
  const scrollsInside = (el) => {
    for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
      if (getComputedStyle(box).overflowX !== 'visible') return true;
    }
    return false;
  };
  const wide = [...document.querySelectorAll('#pageContent *')].filter(
    (el) => el.checkVisibility() && past(el) && !scrollsInside(el),
  );
  const values = { clientWidth: width, scrollWidth: document.documentElement.scrollWidth };
  const fails =
    values.scrollWidth > width
      ? [
          `scrollWidth ${values.scrollWidth}, want ${width}`,
          ...wide
            .filter((el) => !wide.some((other) => other !== el && el.contains(other)))
            .map(
              (el) =>
                `${el.tagName.toLowerCase()}.${el.classList[0] ?? ''} ends at ${el.getBoundingClientRect().right}`,
            ),
        ]
      : [];
  const MIN_BAR = 64;
  const bars = () => [...document.querySelectorAll('.oc-pi .oc-funnel-track')];
  for (let i = 0; i < 100 && !bars().length; i++) {
    await new Promise((resolve) => {
      setTimeout(resolve, 200);
    });
  }
  values.bars = bars().map((bar) => Math.round(bar.getBoundingClientRect().width));
  if (!values.bars.length) fails.push('no solve rate bars after 20 s');
  else if (Math.min(...values.bars) < MIN_BAR) fails.push(`a solve rate bar is ${Math.min(...values.bars)} px wide`);
  for (const group of document.querySelectorAll('.oc-pi .oc-segmented')) {
    const over = group.getBoundingClientRect().right - group.closest('.oc-part').getBoundingClientRect().right;
    if (group.checkVisibility() && over > 0.5) fails.push(`${group.ariaLabel} ends ${over} px past its section`);
  }
  return { ok: !fails.length, fails, values };
};
