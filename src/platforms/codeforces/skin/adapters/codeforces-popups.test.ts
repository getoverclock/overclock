import {
  parseHistoryRowText,
  parseSourcePopupHeaderText,
  pictureOverlayClose,
  popupBoxSize,
  popupTestVerdict,
  readPopupTestHeader,
  sourceHistoryRows,
  sourcePopupHead,
  sourcePopupTest,
  sourcePopupTestsLabel,
} from './codeforces-popups';

const HEADER = `By <span title="Expert x" class="rated-user user-blue">kekl</span><sup title="Virtual participant">#</sup>, contest: Codeforces Round 1139 (Div. 2), problem: (A) Domino String, <span class="verdict-accepted">Accepted</span>, <a title="Direct Link" href="/contest/2294/submission/401639671">#</a>, <span id="program-source-text-copy" title="Copy">Copy</span><hr>`;

const TEST = `<div class="test-for-popup"><div class="test-header">
  Test: #<span class="test">3</span>,
  time: <span class="time">15</span> ms.,
  memory: <span class="memory">0</span> KB,
  exit code: <span class="exitCode">3</span>,
  checker exit code: <span class="checkerExitCode">0</span>,
  verdict: <span class="verdict">WRONG_ANSWER</span>
</div><div style="font-size:1.1rem;">
  <div class="file popup-input-div"><div title="Copy" class="copier-small">Copy</div><div class="name">Input</div><pre class="input">1 2</pre></div>
  <div class="file popup-diagnostics-div"><div title="Copy" class="copier-small">Copy</div><div class="name">Diagnostics</div><pre class="diagnostics">&nbsp;</pre></div>
</div></div>`;

describe('parseSourcePopupHeaderText', () => {
  it('reads the contest and the problem, also when the contest name holds a comma', () => {
    expect(
      parseSourcePopupHeaderText('By kekl#, contest: Codeforces Round 1139 (Div. 2), problem: (A) Domino String, '),
    ).toEqual({
      contest: 'Codeforces Round 1139 (Div. 2)',
      problemIndex: 'A',
      problemName: 'Domino String',
    });
    expect(
      parseSourcePopupHeaderText('By a, contest: Round 1 (Div. 1, Div. 2), problem: (C1) MEX and XOR, ').contest,
    ).toBe('Round 1 (Div. 1, Div. 2)');
  });

  it('gives empty fields for text it does not know', () => {
    expect(parseSourcePopupHeaderText('something else')).toEqual({ contest: '', problemIndex: '', problemName: '' });
  });
});

describe('a source popup of other people', () => {
  const headOf = (party: string): string => {
    document.body.innerHTML = `<div id="facebox"><div class="content"><div class="source-popup"><span class="source-popup-header">${HEADER.replace(/<span title="Expert x".*?<\/sup>/, party)}</span><pre><code>x</code></pre></div></div></div>`;
    for (const header of document.querySelectorAll<HTMLElement>(sourcePopupHead.selector))
      sourcePopupHead.adapt(header);
    return document.querySelector('#facebox [data-oc-popup-head]')?.textContent ?? '';
  };

  it('names the team and every member', () => {
    expect(
      headOf(
        '<a href="/team/1">Trio</a>: <a href="/profile/a" class="rated-user">a</a>, <a href="/profile/b" class="rated-user">b</a>',
      ),
    ).toContain('Trio: a, b');
  });

  it('names a party without a link', () => {
    expect(headOf('Ghost: Red Panda')).toContain('Ghost: Red Panda');
  });
});

describe('readPopupTestHeader', () => {
  it('reads every fact by its class, in any interface language', () => {
    const header = document.createElement('div');
    header.innerHTML =
      'Тест: №<span class="test">12</span>, время: <span class="time">31</span> мс., память: <span class="memory">4</span> КБ, ' +
      'код возврата: <span class="exitCode">0</span>, код чекера: <span class="checkerExitCode">1</span>, вердикт: <span class="verdict">WRONG_ANSWER</span>';
    expect(readPopupTestHeader(header)).toEqual({
      test: '12',
      time: '31',
      memory: '4',
      exitCode: '0',
      checkerExitCode: '1',
      verdict: 'WRONG_ANSWER',
    });
  });
});

describe('popupTestVerdict', () => {
  it('turns judge codes into words and a look', () => {
    expect(popupTestVerdict('OK')).toEqual({ text: 'OK', look: 'ok' });
    expect(popupTestVerdict('WRONG_ANSWER')).toEqual({ text: 'Wrong answer', look: 'bad' });
    expect(popupTestVerdict('TIME_LIMIT_EXCEEDED').look).toBe('warn');
  });
});

describe('parseHistoryRowText', () => {
  it('reads the time and the test set around the verdict', () => {
    expect(parseHistoryRowText('00:07:48\u00a0\u00a0', ' [main tests] → ')).toEqual({
      time: '00:07:48',
      testSet: 'main tests',
    });
  });
});

describe('source popup adapters', () => {
  it('builds the head with the original copy node, and reverts', () => {
    document.body.innerHTML = `<div id="facebox"><div class="popup"><div class="content"><div class="source-popup"><span class="source-popup-header">${HEADER}</span><pre></pre><h4>→Judgement Protocol</h4></div></div></div></div>`;
    const copy = document.querySelector<HTMLElement>('#program-source-text-copy');
    if (!copy) throw new Error('no copy');
    let clicks = 0;
    copy.addEventListener('click', () => (clicks += 1));
    expect(copy.matches(sourcePopupHead.selector)).toBe(true);
    sourcePopupHead.adapt(copy);
    sourcePopupHead.adapt(copy);
    const head = document.querySelector('[data-oc-popup-head]');
    expect(document.querySelectorAll('[data-oc-popup-head]')).toHaveLength(1);
    expect(head?.querySelector('.oc-subhead__title')?.textContent).toBe('A · Domino String');
    expect(head?.querySelector('.oc-subhead__verdict--ok')?.textContent).toBe('Accepted');
    expect(head?.querySelector('.oc-subhead__facts')?.textContent).toContain('Codeforces Round 1139 (Div. 2)');
    expect(head?.querySelector('a.oc-subhead__problem')?.textContent).toBe('#401639671');
    expect(head?.contains(copy)).toBe(true);
    copy.click();
    expect(clicks).toBe(1);

    const label = document.querySelector<HTMLElement>('#facebox h4');
    if (!label) throw new Error('no label');
    sourcePopupTestsLabel.adapt(label);
    expect(label.textContent).toBe('Tests');

    sourcePopupHead.revert?.(copy);
    sourcePopupTestsLabel.revert?.(label);
    expect(document.querySelector('[data-oc-popup-head]')).toBeNull();
    expect(document.querySelector('span.source-popup-header')?.contains(copy)).toBe(true);
    expect(copy.className).toBe('');
    expect(label.textContent).toBe('→Judgement Protocol');
  });

  it.each([
    [
      '<a href="/team/7">Three Points</a>: <a class="rated-user" href="/profile/ann">ann</a>, <a class="rated-user" href="/profile/bob">bob</a>',
      'Three Points: ann, bob',
    ],
    ['Ghost team', 'Ghost team'],
  ])('names the whole party of the source: %s', (party, shown) => {
    const header = HEADER.replace(/<span title="Expert x".*?<\/span>/, party);
    expect(header).toContain(party);
    document.body.innerHTML = `<div id="facebox"><div class="source-popup"><span class="source-popup-header">${header}</span><pre></pre></div></div>`;
    const copy = document.querySelector<HTMLElement>('#program-source-text-copy');
    if (!copy) throw new Error('no copy');
    sourcePopupHead.adapt(copy);
    expect(document.querySelector('.oc-subhead__facts')?.textContent).toContain(shown);
  });

  it('builds the test head, hides empty blocks, and reverts', () => {
    document.body.innerHTML = `<div id="facebox">${TEST}</div>`;
    const test = document.querySelector<HTMLElement>('div.test-for-popup');
    if (!test) throw new Error('no test');
    sourcePopupTest.adapt(test);
    sourcePopupTest.adapt(test);
    const head = test.querySelector('[data-oc-test-head]');
    expect(test.querySelectorAll('[data-oc-test-head]')).toHaveLength(1);
    expect(head?.textContent).toContain('Test 3');
    expect(head?.textContent).toContain('Wrong answer');
    expect(head?.textContent).toContain('Exit code3');
    expect(head?.textContent).not.toContain('Checker');
    expect(test.querySelector('.popup-diagnostics-div')?.hasAttribute('data-oc-empty')).toBe(true);
    expect(test.querySelector('.popup-input-div')?.hasAttribute('data-oc-empty')).toBe(false);

    sourcePopupTest.revert?.(test);
    expect(test.querySelector('[data-oc-test-head]')).toBeNull();
    expect(test.querySelector<HTMLElement>('div.test-header')?.hidden).toBe(false);
    expect(test.querySelectorAll('[data-oc-empty]')).toHaveLength(0);
  });

  it('lays out history rows with the original link, and reverts', () => {
    document.body.innerHTML = `<div id="facebox"><div class="popup"><div class="content"><div class="source-and-history-div" style="width: 725px !important; height: 620px !important;"><div class="history">00:07:48&nbsp;&nbsp;<span class="verdict-accepted">Accepted</span> [main tests] → <a submissionid="1" class="showSource" href="#">1</a><br>00:09:00&nbsp;&nbsp;<span class="verdict-rejected">Wrong answer</span> [pretests] → <a submissionid="2" class="showSource" href="#">2</a><br></div></div></div></div></div>`;
    const box = document.querySelector<HTMLElement>('div.source-and-history-div');
    const link = document.querySelector<HTMLElement>('a.showSource');
    if (!box || !link) throw new Error('no list');
    const before = box.querySelector('.history')?.innerHTML;

    popupBoxSize.adapt(box);
    expect(box.style.width).toBe('');
    sourceHistoryRows.adapt(link);
    sourceHistoryRows.adapt(link);
    const rows = box.querySelectorAll('.oc-popup-history__row');
    expect(rows).toHaveLength(2);
    expect(rows[1]?.querySelector('.oc-popup-history__time')?.textContent).toBe('00:09:00');
    expect(rows[1]?.querySelector('.oc-popup-history__set')?.textContent).toBe('pretests');
    expect(rows[0]?.contains(link)).toBe(true);
    expect(link.textContent).toBe('Open source');

    sourceHistoryRows.revert?.(link);
    popupBoxSize.revert?.(box);
    expect(box.querySelector('.history')?.innerHTML).toBe(before);
    expect(box.style.getPropertyValue('width')).toBe('725px');
    expect(box.style.getPropertyPriority('width')).toBe('important');
  });

  it('keeps "hack it!" as a filled button in the head and in the rows, and reverts', () => {
    const hack = '<a href="/contest/1/challenge/7">hack it!</a>';
    document.body.innerHTML = `<div id="facebox"><div class="popup"><div class="content"><div class="source-popup"><span class="source-popup-header">${HEADER.replace('<hr>', `, ${hack}<hr>`)}</span></div><div class="source-and-history-div"><div class="history">00:07&nbsp;<span class="verdict-accepted">Accepted</span> [pretests] → <a class="showSource" href="#">1</a> → ${hack}<br></div></div></div></div></div>`;
    const copy = document.querySelector<HTMLElement>('#program-source-text-copy')!;
    const link = document.querySelector<HTMLElement>('a.showSource')!;
    const links = [...document.querySelectorAll('a[href*="/challenge/"]')];
    sourcePopupHead.adapt(copy);
    sourceHistoryRows.adapt(link);
    expect(links[0]?.closest('[data-oc-popup-head]')).not.toBeNull();
    expect(links[1]?.closest('.oc-popup-history__row')).not.toBeNull();
    for (const one of links) expect(one.classList).toContain('oc-button--primary');

    sourcePopupHead.revert?.(copy);
    sourceHistoryRows.revert?.(link);
    expect(links[0]?.closest('.source-popup-header')).not.toBeNull();
    expect(links[1]?.parentElement?.className).toBe('history');
    for (const one of links) expect(one.className).toBe('');
  });

  it("gives the large picture a cross that presses the site's overlay itself, and reverts", () => {
    document.body.innerHTML = '<div id="imagePopup"><img id="popupImage" alt=""></div>';
    const overlay = document.querySelector<HTMLElement>('#imagePopup')!;
    const targets: unknown[] = [];
    overlay.addEventListener('click', (event) => targets.push(event.target));
    pictureOverlayClose.adapt(overlay);
    pictureOverlayClose.adapt(overlay);
    const crosses = overlay.querySelectorAll('button');
    expect(crosses).toHaveLength(1);
    crosses[0]!.click();
    expect(targets).toContain(overlay);
    pictureOverlayClose.revert?.(overlay);
    expect(overlay.querySelector('button')).toBeNull();
  });
});
