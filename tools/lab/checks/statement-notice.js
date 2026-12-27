async () => {
  // Codeforces saves the text of a statement on the first visit and shows "The problem statement has recently been
  // changed" when the text differs on the next one (D144). Overclock must not be the difference. Run it on a problem
  // page and on a contest's complete problem list, in Classic and in a palette theme:
  //   pnpm lab eval --build <name> --path /problemset/problem/4/A --theme overclock-dark --file tools/lab/checks/statement-notice.js
  // The eval load is the first visit; the check opens the page twice more in the same profile:
  //   second visit: no notice, and no text of Overclock in what Codeforces compares;
  //   third visit, after one word of the saved copy changed: the notice shows, so a real change is still told.
  // Returns { ok, fails, statements }.
  const fails = [];
  const OWN = '.oc, [class^="oc-"], [data-oc-head-slot]';
  const holdersOf = (view) => [...view.document.querySelectorAll('.problemindexholder[data-uuid]')];
  const nameOf = (holder) => holder.getAttribute('problemindex');
  const noticeShows = (view, holder) => {
    const notice = holder.querySelector('.diff-notifier');
    return !!notice && view.getComputedStyle(notice).display !== 'none';
  };
  const until = async (test, what) => {
    for (let waited = 0; waited < 30_000; waited += 100) {
      if (test()) return true;
      await new Promise((done) => setTimeout(done, 100));
    }
    fails.push(`no ${what} within 30 s`);
    return false;
  };
  const visit = async () => {
    const view = window.open(location.href, '_blank');
    if (!view) throw new Error('the browser blocked the second visit');
    // Codeforces compares when MathJax is done, and its flag is set in the same call.
    await until(
      () =>
        view.document.readyState === 'complete' && view.eval('typeof Codeforces === "object" && Codeforces.mathJax'),
      'typeset statement',
    );
    await new Promise((done) => setTimeout(done, 500));
    return view;
  };

  const holders = holdersOf(window);
  if (!holders.length)
    return { ok: false, fails: ['the page has no statement that Codeforces compares'], statements: 0 };
  if (!(await until(() => holders.every((holder) => localStorage.getItem(holder.dataset.uuid)), 'saved copy')))
    return { ok: false, fails, statements: holders.length };

  const second = await visit();
  const textOf = second.eval('convertStatementToText');
  for (const holder of holdersOf(second)) {
    if (noticeShows(second, holder)) fails.push(`${nameOf(holder)}: the notice shows on the second visit`);
    const statement = holder.querySelector('.ttypography');
    const without = statement.cloneNode(true);
    for (const own of without.querySelectorAll(OWN)) own.remove();
    if (textOf(statement) !== textOf(without))
      fails.push(`${nameOf(holder)}: Overclock's text is in the compared text`);
  }
  second.close();

  const [changed] = holders;
  const saved = localStorage.getItem(changed.dataset.uuid);
  localStorage.setItem(changed.dataset.uuid, saved.replace(/\p{L}{4,}/u, 'Changed'));
  const third = await visit();
  if (!noticeShows(third, holdersOf(third)[0])) fails.push(`${nameOf(changed)}: a real change shows no notice`);
  third.close();
  localStorage.setItem(changed.dataset.uuid, saved);
  return { ok: fails.length === 0, fails, statements: holders.length };
};
