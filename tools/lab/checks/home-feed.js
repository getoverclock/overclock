async () => {
  // The frame and the body of the posts in the home feed (D113), measured on the real page. Run at 1440x900, 1024x900
  // and 360x800, in Overclock Light and Overclock Dark:
  //   pnpm lab eval --build <name> --path / --theme overclock-light --viewport 1440x900 --file tools/lab/checks/home-feed.js
  // It returns { ok, fails, values }. Every entry of `fails` names one rule.
  const cs = (el) => getComputedStyle(el);
  const font = (el) => (el ? `${cs(el).fontWeight} ${cs(el).fontSize}/${cs(el).lineHeight}` : null);
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const near = (a, b, slack = 1) => Math.abs(a - b) <= slack;
  const fails = [];
  const values = {};
  const expect = (name, got, want) => {
    values[name] = got;
    if (got !== want) fails.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  };
  // The byline is under the title at every width, and a post fills the main column (D236).
  const phone = innerWidth < 600;
  const column = Math.min(880, Math.round(document.querySelector('#pageContent').getBoundingClientRect().width));
  const posts = all("[data-oc-post='feed']");
  values.posts = posts.length;
  if (!posts.length) return { ok: false, fails: ['no feed post is marked'], values };

  const text = (sel) => font(document.querySelector(sel));
  const paragraph = all('.topic .ttypography p').find((p) => p.textContent.trim().length > 80);
  expect('title font', text("[data-oc-post='feed'] .topic > .title p"), phone ? '600 24px/30px' : '600 28px/36px');
  expect('body font', font(paragraph), phone ? '400 17px/26px' : '400 17px/28px');
  expect('heading font', text('.topic .ttypography h2, .topic .ttypography h3'), '600 20px/28px');
  expect('byline handle font', text('.topic > .info > a.rated-user'), '600 13px/20px');
  expect('byline time font', text('.topic > .info > .format-humantime'), '450 13px/20px');
  expect('table cell font', text('.topic .ttypography td'), '400 14px/22px');
  expect('table head font', text('.topic .ttypography th'), '500 13px/20px');
  expect('score font', text('.topic .meta .topic-rating'), '500 13px/20px');

  // Every post is as wide as the main column.
  const columns = posts.map((post) =>
    Math.round(post.querySelector('.topic > .content').getBoundingClientRect().width),
  );
  expect('reading column widths', [...new Set(columns)].join(','), String(column));
  const first = posts[0];
  const info = first.querySelector('.topic > .info').getBoundingClientRect();
  const content = first.querySelector('.topic > .content').getBoundingClientRect();
  const frame = first.getBoundingClientRect();
  const titleLine = first.querySelector('.topic > .title p').getBoundingClientRect();
  expect('byline starts on the post edge', near(info.left, frame.left), true);
  expect('post width', Math.round(frame.width), column);
  const gap = info.top - titleLine.bottom;
  expect('byline is under the title', gap >= 0 && gap <= 12, true);

  // Characters on the full lines of a long paragraph: the longest has at most 125.
  const perLine = (p) => {
    const range = document.createRange();
    const lineHeight = parseFloat(cs(p).lineHeight);
    const top = p.getBoundingClientRect().top;
    const counts = new Map();
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (let i = 0; i < node.length; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        const line = Math.floor((r.top + r.height / 2 - top) / lineHeight);
        counts.set(line, (counts.get(line) || 0) + 1);
      }
    }
    const lines = [...counts.entries()].sort((a, b) => a[0] - b[0]).slice(0, -1);
    const full = lines.map((entry) => entry[1]).sort((a, b) => a - b);
    return { median: full[Math.floor(full.length / 2)], longest: full[full.length - 1] };
  };
  const long = all('.topic .ttypography > p').filter(
    (p) => p.textContent.trim().length > 420 && !p.querySelector('img'),
  );
  values.charsPerLine = long.slice(0, 6).map(perLine);
  const worst = Math.max(0, ...values.charsPerLine.map((line) => line.longest));
  if (worst > 125) fails.push(`characters per line: longest line has ${worst}, want at most 125`);

  // Handles inside the text are lighter than the author's bold; the foot is one line; the arrow starts on the text edge.
  const handles = all('.topic .ttypography a.rated-user');
  values.handles = handles.length;
  expect('handles in text at 500', handles.filter((a) => cs(a).fontWeight === '500').length, handles.length);
  const middle = (el) => {
    const r = el.getBoundingClientRect();
    return Math.round((r.top + r.height / 2) * 2) / 2;
  };
  expect(
    'score, count and link on one line',
    posts.every((post) => {
      const line = middle(post.querySelector('.topic-rating'));
      const count = post.querySelector('.meta .right-meta li:last-child > a:last-child');
      const open = post.querySelector('a.topic-read-more');
      return middle(count) === line && (!open || Math.abs(middle(open) - line) <= 0.5);
    }),
    true,
  );
  const up = first.querySelector("[class^='topic-vote-up']").getBoundingClientRect();
  expect('arrow ink on the text edge', near(up.left + (up.width - 16) / 2 + 4, content.left), true);
  if (phone) expect('arrow size', `${Math.round(up.width)}x${Math.round(up.height)}`, '32x32');

  // Space between posts: 40 px, a 1 px hairline, 40 px.
  const gaps = posts
    .slice(1)
    .map((post, i) =>
      Math.round(
        post.querySelector('.topic > .title').getBoundingClientRect().top - posts[i].getBoundingClientRect().bottom,
      ),
    );
  expect('post gaps', [...new Set(gaps)].join(','), '81');

  // "Here on your last visit" starts the hairline: the label on the post's left edge, then 12 px, then the line.
  const label = document.createElement('div');
  label.className = 'oc-seen-line';
  label.textContent = 'Here on your last visit';
  posts[1].prepend(label);
  const range = document.createRange();
  range.selectNodeContents(label);
  const words = range.getBoundingClientRect();
  const labelBox = label.getBoundingClientRect();
  expect('last visit label starts the line', Math.round(words.left - posts[1].getBoundingClientRect().left), 0);
  expect('last visit label to the hairline', Math.round(labelBox.right - words.right), 12);
  label.remove();

  // Links in text are underlined at rest.
  const link = document.querySelector(".topic .ttypography p a:not(.rated-user):not([style*='background-color'])");
  const underline = cs(link)
    .textDecorationColor.match(/[\d.]+/g)
    .map(Number);
  expect('text link underline', cs(link).textDecorationLine, 'underline');
  if (underline.length === 4 && underline[3] < 0.3)
    fails.push(`text link underline: colour ${cs(link).textDecorationColor} is not drawn at rest`);

  // Author buttons: one control.
  const buttons = all(".topic .ttypography a[style*='background-color'][style*='padding']");
  const kinds = (read) => [...new Set(buttons.map(read))].join(' | ');
  values.buttons = buttons.length;
  expect('button fonts', kinds(font), '500 13px/30px');
  expect(
    'button heights',
    kinds((b) => Math.round(b.getBoundingClientRect().height)),
    '32',
  );
  expect(
    'button radii',
    kinds((b) => cs(b).borderTopLeftRadius),
    // The radius of the other buttons in the same fold.
    cs(document.querySelector("#sidebar a[href^='/contestRegistration']")).borderTopLeftRadius,
  );
  expect(
    'button rows left aligned',
    kinds((b) => cs(b.parentElement).textAlign),
    'start',
  );

  // Pictures: floats stay floats, nothing is stretched.
  const pictures = all('.topic .ttypography img');
  const floats = all('.topic .ttypography img[align], .topic .ttypography img[style*="float"]');
  values.floats = floats.length;
  expect(
    'floated pictures keep their float',
    floats.every((img) => (cs(img).float !== 'none') === !phone),
    true,
  );
  if (!phone)
    expect(
      'floated pictures are capped',
      floats.every((img) => img.getBoundingClientRect().width <= 0.4 * column + 17),
      true,
    );
  expect(
    'pictures are never stretched',
    pictures.every((img) => cs(img).objectFit === 'contain'),
    true,
  );

  // The time zone stays with its time.
  const zone = document.querySelector('.topic .ttypography .tz-superscript');
  if (zone) {
    expect('zone display', cs(zone).display, 'inline');
    expect('zone size', cs(zone).fontSize, '13px');
  }

  // Tables fit the column or scroll inside themselves; the page never scrolls sideways.
  expect(
    'tables stay in the column',
    all('.topic .ttypography table').every((t) => t.getBoundingClientRect().width <= column + 1),
    true,
  );
  expect('no sideways overflow', document.documentElement.scrollWidth <= innerWidth, true);
  values.documentHeight = document.documentElement.scrollHeight;
  return { ok: fails.length === 0, fails, values };
};
