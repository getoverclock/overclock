/**
 * Every list marker in a post or comment starts at or right of its text column, so no box cuts it. Run it with
 * `lab eval --file tools/lab/checks/list-markers.js` on `/help` and on a blog entry. It also tries lists no saved page
 * has: 12 and 120 items, a late start, nested lists, a list in a quote and one in an open spoiler.
 */
() => {
  const fails = [];
  const values = { lists: 0, markers: 0, closest: Infinity };
  const ruler = document.createElement('span');
  ruler.style.cssText = 'position:absolute;visibility:hidden;white-space:pre';

  const items = (count) => Array.from({ length: count }, (_, i) => `<li>Item ${String(i)}</li>`).join('');
  const cases = {
    'twelve items': `<ol>${items(12)}</ol>`,
    '120 items': `<ol>${items(120)}</ol>`,
    'start at 10': `<ol start="10">${items(2)}</ol>`,
    nested: `<ol><li>One<ol>${items(12)}</ol></li><li>Two<ul>${items(3)}</ul></li></ol>`,
    quote: `<blockquote><ol>${items(12)}</ol><ul>${items(2)}</ul></blockquote>`,
    spoiler: `<div class="spoiler spoiler-open"><b class="spoiler-title">Title</b><div class="spoiler-content" style="display:block"><ol>${items(12)}</ol></div></div>`,
    'bullet list': `<ul>${items(3)}</ul>`,
  };

  const measure = (column, name) => {
    const edge = column.getBoundingClientRect().left;
    for (const list of column.querySelectorAll('ol, ul')) {
      if (list.closest('.ttypography') !== column || !list.getClientRects().length) continue;
      values.lists += 1;
      let number = list.localName === 'ol' ? list.start : 0;
      for (const item of list.children) {
        if (item.localName !== 'li') continue;
        const style = getComputedStyle(item);
        if (style.listStyleType === 'none' || style.listStylePosition === 'inside') continue;
        ruler.style.font = style.font;
        ruler.style.fontVariantNumeric = 'tabular-nums';
        ruler.textContent = list.localName === 'ol' ? `${String(number)}. ` : '•  ';
        number += 1;
        column.append(ruler);
        const room = item.getBoundingClientRect().left - ruler.getBoundingClientRect().width - edge;
        values.markers += 1;
        values.closest = Math.min(values.closest, Math.round(room * 10) / 10);
        if (room < -0.5) {
          fails.push(
            `${name}: marker "${ruler.textContent.trim()}" starts ${(-room).toFixed(1)} px left of the text column`,
          );
          break;
        }
      }
    }
  };

  const columns = [...document.querySelectorAll('.ttypography')];
  for (const column of columns) measure(column, 'page');
  const comment = document.querySelector('.comment-content .ttypography');
  for (const host of [columns.find((column) => !column.closest('.comment-content')), comment]) {
    if (!host) continue;
    for (const [name, html] of Object.entries(cases)) {
      const probe = document.createElement('div');
      probe.innerHTML = html;
      host.append(probe);
      measure(host, `${host === comment ? 'comment' : 'post'}, ${name}`);
      probe.remove();
    }
  }
  ruler.remove();
  return { ok: fails.length === 0, fails: [...new Set(fails)], values };
};
