async () => {
  // The page of one post and its comments, drawn as in the feed (D113r). Run at 1440x900, 1024x900 and 360x800, in
  // Overclock Light and Overclock Dark:
  //   pnpm lab eval --build <name> --path /blog/entry/159436 --theme overclock-light --viewport 1440x900 --file tools/lab/checks/post-page.js
  // It returns { ok, fails, values }. Every entry of `fails` names one rule.
  const cs = (el) => getComputedStyle(el);
  const font = (el) => (el ? `${cs(el).fontWeight} ${cs(el).fontSize}/${cs(el).lineHeight}` : null);
  const all = (sel, root = document) => [...root.querySelectorAll(sel)];
  const box = (el) => el.getBoundingClientRect();
  const fails = [];
  const values = {};
  const expect = (name, got, want) => {
    values[name] = got;
    if (got !== want) fails.push(`${name}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  };
  const post = document.querySelector("[data-oc-post='entry'] .topic, .topic");
  if (!post || !post.closest("[data-oc-post='entry']")) return { ok: false, fails: ['no post is marked'], values };
  const phone = innerWidth < 600;
  const part = (sel) => post.querySelector(`:scope > ${sel}`);
  const title = part('.title').querySelector('p');
  const left = box(title).left;

  // Head: the feed's.
  expect('title font', font(title), phone ? '600 24px/30px' : '600 28px/36px');
  expect('byline handle font', font(part('.info').querySelector('a.rated-user')), '600 13px/20px');
  expect('byline time font', font(part('.info').querySelector('.format-humantime')), '450 13px/20px');
  expect(
    'byline time colour',
    cs(part('.info').querySelector('.format-humantime')).color,
    cs(part('.meta').querySelector('.right-meta li:last-child > a:last-child')).color,
  );

  // Body: a post fills the main column (D236), and its text ends on the same edge.
  const column = Math.min(880, Math.round(box(document.querySelector('#pageContent')).width));
  const texts = all(':scope > .content > .ttypography > :is(p, ul, ol, h1, h2, h3, h4, blockquote)', post);
  const widest = Math.round(Math.max(...texts.map((el) => box(el).right - left)));
  values['widest text block'] = widest;
  if (Math.abs(widest - column) > 1) fails.push(`widest text block: got ${widest}, want ${column}`);
  const handles = all('.ttypography a.rated-user', part('.content'));
  values.handles = handles.length;
  expect('handles at 500', handles.filter((el) => cs(el).fontWeight === '500').length, handles.length);

  // Foot: one design with the feed.
  const foot = part('.meta');
  const score = foot.querySelector('.topic-rating');
  const count = foot.querySelector('.right-meta li:last-child > a:last-child');
  const up = foot.querySelector("[class^='topic-vote-up']");
  expect('score font', font(score), '500 13px/20px');
  const middle = (el) => Math.round((box(el).top + box(el).height / 2) * 2) / 2;
  expect('score and count on one line', middle(score) === middle(count), true);
  expect('foot height', Math.round(box(foot).height), 32);
  expect('arrow ink on the text edge', Math.round(box(up).left + (box(up).width - 16) / 2 + 4), Math.round(left));
  if (phone) expect('arrow size', `${Math.round(box(up).width)}x${Math.round(box(up).height)}`, '32x32');
  all(':scope > div:not([class]) .oc-ico', post).forEach((icon) => {
    if (cs(icon).display !== 'none') fails.push('attached line: an icon is drawn');
  });

  // One outer edge: the post, its code, the rules, controls and heads of the comments end where a post of the feed ends.
  const frame = post.closest("[data-oc-post='entry']");
  const right = Math.round(box(frame).right);
  expect('post width', Math.round(box(frame).width), column);
  if (innerWidth < 1000)
    expect(
      'a lone column is centred',
      Math.round(box(frame).left),
      Math.max(24, Math.round((document.documentElement.clientWidth - 880) / 2)),
    );
  // One left edge: in a wide window everything stands where the text of the feed stands.
  if (innerWidth >= 1208) {
    expect('text edge in the frame', Math.round(left - box(frame).left), 0);
    const parts = {
      foot: foot,
      byline: part('.info'),
      comments: document.querySelector('.comments'),
      'name of the blog': document.querySelector('#pageContent > div > div:first-child > h3'),
    };
    for (const [name, el] of Object.entries(parts))
      if (el) expect(`${name} on the text edge`, Math.round(box(el).left), Math.round(left));
  }
  const edge = (name, elements) => {
    const drawn = elements.filter((el) => box(el).width > 0);
    if (drawn.length)
      expect(`${name} ends on the edge`, [...new Set(drawn.map((el) => Math.round(box(el).right)))].join(), `${right}`);
  };
  edge('comments', all('.comments'));
  edge('foot', [foot]);
  edge('rule between comments', all('.comments > .comment'));
  edge('"Write comment?"', all('.comments-actions-div a.new-root-comment'));
  edge('"Rev." of an edited comment', all('.comment-table .info span.revision'));
  edge('code', all(':scope > .content > .ttypography > pre', post));
  const past = all('.comments *, .content *', post).filter(
    (el) =>
      box(el).width > 0 &&
      cs(el).position !== 'fixed' &&
      !el.closest('table, pre, svg, .MathJax, .oc-post-time-exact') &&
      box(el).right > right + 4,
  );
  values.pastTheEdge = past.slice(0, 5).map((el) => `${el.localName}.${el.className} ${Math.round(box(el).right)}`);
  if (past.length) fails.push(`${past.length} parts end past the edge ${right}: ${values.pastTheEdge.join('; ')}`);

  // Comments: one small size, 13 px; handles are medium; on a phone the head is one row and a deep reply keeps its line.
  const shown = all('.comment-table').filter((table) => box(table).width > 0);
  const commentFonts = (sel, read) =>
    [
      ...new Set(
        shown
          .flatMap((table) => all(sel, table))
          .filter((el) => box(el).width > 0)
          .map(read),
      ),
    ].join(' | ');
  expect(
    'comment head and foot sizes',
    commentFonts(
      '.info .format-humantime, .info .commentRating span, .info.reply > a:last-of-type',
      (el) => cs(el).fontSize,
    ),
    '13px',
  );
  expect(
    'comment handle weights',
    commentFonts('.info > a.rated-user, .comment-content a.rated-user', (el) => cs(el).fontWeight),
    '500',
  );
  if (phone) {
    const heads = shown.map((table) => Math.round(box(table.querySelector('.info:not(.reply)')).height));
    expect('comment head height', Math.max(...heads), 28);
    const cut = shown
      .map((table) => table.querySelector('.info > a.rated-user'))
      .filter((el) => el && (el.scrollWidth > el.clientWidth + 1 || box(el).right > right + 1));
    expect('author handles that are cut', cut.map((el) => el.textContent).join(), '');
    const taps = shown.flatMap((table) => all('a.vote-for-comment, .info.reply > a:last-of-type', table));
    expect('smallest comment control', Math.min(...taps.map((el) => Math.round(box(el).height)).filter(Boolean)), 32);
    const level = (el) => {
      let depth = 1;
      for (let list = el.closest('ul.comment-children'); list; list = list.parentElement.closest('ul.comment-children'))
        depth += 1;
      return depth;
    };
    const deep = shown
      .filter((table) => level(table) >= 4)
      .map((table) => Math.round(box(table.querySelector('.comment-content')).width));
    values.deepReplies = deep.length;
    if (deep.length) expect('text width of a fourth level reply is at least 220', Math.min(...deep) >= 220, true);
    values.deepReplyWidth = Math.min(...deep);
  }

  // Comments: links are seen without the pointer, and a line of text holds at most about 115 characters.
  const links = all('.comment-content .ttypography a:not(.rated-user)').filter((a) => a.textContent.trim());
  const drawn = links.filter((a) => {
    const alpha = /\/\s*([\d.]+)|rgba\([^)]*,\s*([\d.]+)\)/.exec(cs(a).textDecorationColor);
    return cs(a).textDecorationLine === 'underline' && (!alpha || Number(alpha[1] ?? alpha[2]) >= 0.3);
  });
  values.commentLinks = links.length;
  expect('underlined comment links', drawn.length, links.length);
  const perLine = (p) => {
    const range = document.createRange();
    const lineHeight = parseFloat(cs(p).lineHeight);
    const counts = new Map();
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (let i = 0; i < node.length; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const r = range.getClientRects()[0];
        if (!r) continue;
        const line = Math.floor((r.top + r.height / 2 - box(p).top) / lineHeight);
        counts.set(line, (counts.get(line) || 0) + 1);
      }
    }
    return [...counts.entries()]
      .sort((a, b) => a[0] - b[0])
      .slice(0, -1)
      .map((entry) => entry[1]);
  };
  const summary = (elements) => {
    const lines = elements.flatMap(perLine).sort((a, b) => a - b);
    return { lines: lines.length, median: lines[Math.floor(lines.length / 2)], longest: lines[lines.length - 1] };
  };
  const plain = (el) => !el.querySelector('img, .MathJax, pre, br');
  values.postChars = summary(texts.filter((el) => el.localName === 'p' && plain(el)));
  values.commentChars = summary(all('.comment-content .ttypography > p').filter(plain));
  if ((values.commentChars.longest || 0) > 115)
    fails.push(`comment line: longest has ${values.commentChars.longest} characters, want at most 115`);

  expect('no sideways overflow', document.documentElement.scrollWidth <= innerWidth, true);
  values.scrollWidth = document.documentElement.scrollWidth;
  return { ok: fails.length === 0, fails, values };
};
