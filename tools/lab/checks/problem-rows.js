async () => {
  // The rows of a contest's problem list, measured on the real page.
  // Classic: what Overclock adds after a problem's name never lies over the native "standard input/output" block, and a
  // row where it fits beside the name keeps its native height (D104r2). Run at 1024, 1280 and 1440 px:
  //   pnpm lab eval --build <name> --path /contest/2069 --theme classic --viewport 1440x900 --file tools/lab/checks/problem-rows.js
  // Palette looks, at 360x900: a problem's name has at least 60% of the row and breaks between words only.
  // At 1440x900, best with Hidden and "Reveal after I solve it" on: every row with a name of one line has one height.
  // Each row is measured as it is and with a name of 90 characters. Returns { ok, fails, rows }.
  const LONG = 'Counting Beautiful Permutations of Segments Along the Longest Path of a Rotated Colour Grid';
  const fails = [];
  const rows = [];
  const classic = !document.documentElement.hasAttribute('data-oc-ds');
  const textBox = (node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    return range.getBoundingClientRect();
  };
  const meet = (a, b, slack = 0.5) =>
    a.width > 0 &&
    b.width > 0 &&
    a.left < b.right - slack &&
    b.left < a.right - slack &&
    a.top < b.bottom - slack &&
    b.top < a.bottom - slack;
  const list = [...document.querySelectorAll('table.problems tr')].filter((row) => row.querySelector('td.id'));
  if (!list.length) return { ok: false, fails: ['the page has no problem list'], rows };
  const measure = (row, kind) => {
    const link = row.cells[1].querySelector('a[href*="/problem/"]');
    const label = `${row.cells[0].textContent.trim()} ${kind}`;
    const height = row.getBoundingClientRect().height;
    if (!classic) {
      const share = row.cells[1].getBoundingClientRect().width / row.getBoundingClientRect().width;
      if (innerWidth <= 400 && share < 0.6) fails.push(`${label}: the name has ${Math.round(share * 100)}% of the row`);
      const text = [...link.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.data.trim());
      const words = [...text.data.matchAll(/\S+/g)].filter((word) => {
        const range = document.createRange();
        range.setStart(text, word.index);
        range.setEnd(text, word.index + word[0].length);
        return new Set([...range.getClientRects()].map((rect) => Math.round(rect.top))).size > 1;
      });
      const index = row.cells[0].getBoundingClientRect();
      const cell = row.cells[1].getBoundingClientRect();
      if (index.bottom <= cell.top || index.right > cell.left + 0.5)
        fails.push(`${label}: the index is not beside the name`);
      if (words.length) fails.push(`${label}: broken inside ${words.map(([word]) => word).join(', ')}`);
      rows.push(`${label}: name ${Math.round(share * 100)}% of the row, height ${height}`);
      return;
    }
    const tools = row.querySelector('.oc-row-tools');
    const notice = row.cells[1].querySelector('div.notice');
    if (!tools || !notice) {
      fails.push(`${label}: no ${tools ? 'native limits' : 'Overclock tools'} in the row`);
      return;
    }
    const native = [...notice.childNodes].map(textBox).filter((box) => box.width > 0);
    const parts = [...tools.querySelectorAll('.oc-incontest, .oc-badge, .oc-peek-btn')];
    if (!parts.some((part) => part.matches('.oc-incontest, .oc-crating'))) fails.push(`${label}: no fact to measure`);
    const name = textBox(link);
    for (const part of parts) {
      const box = part.getBoundingClientRect();
      if (native.some((text) => meet(box, text))) fails.push(`${label}: ${part.className} lies over the limits`);
      if (meet(box, name, 1.5)) fails.push(`${label}: ${part.className} lies over the name`);
    }
    const beside = tools.getBoundingClientRect().top < name.bottom - 4;
    tools.style.setProperty('display', 'none', 'important');
    const alone = row.getBoundingClientRect().height;
    tools.style.removeProperty('display');
    if (beside && Math.abs(alone - height) > 0.05) fails.push(`${label}: ${height} px high, ${alone} px without tools`);
    rows.push(`${label}: ${beside ? 'beside the name' : 'under the name'}, height ${height}, without tools ${alone}`);
  };
  // One height for every row with a name of one line, whether its rating shows, is a mark or is missing. The debrief's
  // result may take two lines, and the narrow layout wraps its facts, so neither is compared.
  const wrapped = getComputedStyle(list[0]).display === 'flex';
  if (!classic && !wrapped && !document.querySelector("table.problems td[data-oc-problem-col='result']")) {
    const oneLine = list.filter((row) => textBox(row.cells[1].querySelector('a[href*="/problem/"]')).height < 30);
    const heights = oneLine.map((row) => row.getBoundingClientRect().height);
    if (Math.max(...heights) - Math.min(...heights) > 0.6) {
      fails.push(
        `uneven rows: ${oneLine.map((row, i) => `${row.cells[0].textContent.trim()} ${heights[i]}`).join(', ')}`,
      );
    }
    const parts = list.map((row) => {
      const part = row.querySelector("td[data-oc-problem-col='rating'] > *");
      return `${row.cells[0].textContent.trim()} ${row.getBoundingClientRect().height}/${part ? part.getBoundingClientRect().height : '-'}`;
    });
    rows.push(`row/rating heights: ${parts.join(', ')}`);
  }
  for (const row of list) {
    measure(row, 'as it is');
    const link = row.cells[1].querySelector('a[href*="/problem/"]');
    const text = [...link.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.data.trim());
    const was = text.data;
    text.data = LONG;
    measure(row, `${LONG.length} characters`);
    text.data = was;
  }
  return { ok: fails.length === 0, fails, rows };
};
