() => {
  // The first box that shows in the aside leads it: no line over it, and it starts at the aside's top inset. Run on
  // each layout of the Contests page, in Overclock Light and Overclock Dark:
  //   pnpm lab eval --build <name> --path "/contests#oc-contests=lineup" --theme overclock-light --file tools/lab/checks/aside-top.js
  // It returns { ok, fails, values }. Every entry of `fails` names one rule.
  const aside = document.querySelector('#sidebar');
  const first = [...aside.children].find((box) => box.getBoundingClientRect().height > 0);
  const style = getComputedStyle(first);
  const values = {
    layout: document.documentElement.dataset.ocContestsLayout ?? null,
    box: first.textContent.trim().split('\n')[0].slice(0, 40),
    line: style.borderTopWidth,
    padding: style.paddingTop,
    offset: first.getBoundingClientRect().top - aside.getBoundingClientRect().top,
  };
  const fails = [];
  if (values.line !== '0px') fails.push(`a ${values.line} line stands over the first box`);
  if (values.padding !== '4px') fails.push(`the first box starts ${values.padding} down, want 4px`);
  if (values.offset !== 0) fails.push(`the first box is ${values.offset}px under the top of the aside`);
  return { ok: fails.length === 0, fails, values };
};
