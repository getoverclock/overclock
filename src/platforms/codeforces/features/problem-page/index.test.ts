import { fakeBrowser } from 'wxt/testing/fake-browser';

import { problemPage } from './index';

const { getUserSummary } = vi.hoisted(() => ({ getUserSummary: vi.fn() }));

vi.mock('@/platforms/codeforces/api/queries', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getUserSummary,
}));

const { loadFirstScreenFonts } = vi.hoisted(() => ({ loadFirstScreenFonts: vi.fn() }));
vi.mock('@/platforms/codeforces/skin/early-fonts', () => ({ loadFirstScreenFonts }));

// The star reads the page of the contest in the background. That request waits its turn and would leave in a later test:
// all tests share one document, where a real page takes its waiting requests with it. favourite-button.test.ts covers it.
vi.mock('@/platforms/codeforces/api/favourites', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  refreshContestFavourites: () => Promise.resolve('skipped'),
}));

const PROBLEM_URL = new URL('https://codeforces.com/contest/2294/problem/A');

function drawProblemPage(): void {
  document.body.innerHTML = `
    <div class="lang-chooser"><a href="/profile/tester">tester</a></div>
    <div id="sidebar">
      <div class="roundbox sidebox"><div class="caption">Submit?</div>
        <form class="submitForm" action="/contest/2294/problem/A">
          <input name="submittedProblemIndex" value="A">
          <select name="programTypeId"><option value="91" selected>GNU G++23</option></select>
        </form>
      </div>
    </div>
    <div id="pageContent"><div class="problemindexholder"><div class="problem-statement">
      <div class="header"><div class="title">A. Test</div><div class="time-limit">1 second</div></div>
    </div></div></div>`;
}

describe('the problem page', () => {
  beforeEach(() => {
    fakeBrowser.reset();
    getUserSummary.mockReset();
    drawProblemPage();
  });

  it('shows the submit box while the progress request has no answer', async () => {
    getUserSummary.mockReturnValue(new Promise(() => undefined));
    void problemPage.start(PROBLEM_URL);
    await vi.waitFor(() => {
      expect(getUserSummary).toHaveBeenCalled();
    });
    expect(document.querySelector('.problemindexholder')?.nextElementSibling?.matches('.oc-submit--problem')).toBe(
      true,
    );
    expect(document.querySelector('.oc-submit .oc-editor__text')).not.toBeNull();
    expect(loadFirstScreenFonts).toHaveBeenCalledWith('classic');
  });

  const box = (caption: string): HTMLElement | undefined =>
    [...document.querySelectorAll<HTMLElement>('#sidebar .sidebox')].find((side) => side.textContent.includes(caption));
  const isHidden = (caption: string): boolean => !!box(caption)?.style.display;
  const started = async (path = PROBLEM_URL): Promise<void> => {
    getUserSummary.mockResolvedValue({ value: { problems: [] } });
    await problemPage.start(path);
  };

  it('hides the form of Codeforces when the submit box stands on the page', async () => {
    await started();
    expect(isHidden('Submit?')).toBe(true);
  });

  it.each([
    ['takes a file', () => document.querySelector('.submitForm')?.classList.add('output-only')],
    ['has no language list', () => document.querySelector('select')?.remove()],
    ['has no statement under which the box can stand', () => document.querySelector('.problem-statement')?.remove()],
  ])('leaves the form of Codeforces in view when the problem %s', async (_name, change) => {
    change();
    await started();
    expect(document.querySelector('.oc-editor__text')).toBeNull();
    expect(isHidden('Submit?')).toBe(false);
  });

  it('shows the form again when Codeforces marks it for a file later', async () => {
    await started();
    document.querySelector('.submitForm')?.classList.add('output-only');
    await vi.waitFor(() => {
      expect(isHidden('Submit?')).toBe(false);
    });
    expect(document.querySelector<HTMLElement>('.oc-submit--problem')?.hidden).toBe(true);
  });

  it('keeps the empty box of Codeforces hidden while its form is in the card for the check against bots', async () => {
    document
      .querySelector('.submitForm')
      ?.insertAdjacentHTML(
        'beforeend',
        '<div class="turnstile-container"><div class="cf-turnstile"><input type="hidden" name="cf-turnstile-response"></div></div>',
      );
    // The test page has no styles, so the look that hides the box of Codeforces is only said here.
    const visibility = vi.spyOn(Element.prototype, 'checkVisibility').mockReturnValue(false);
    await started();
    const form = document.querySelector('.submitForm');
    expect(form?.closest('.oc-check__place')).not.toBeNull();
    const isMarkedAgain = new Promise((resolve) => {
      new MutationObserver(resolve).observe(form ?? document, { attributeFilter: ['class'] });
    });
    form?.classList.add('any');
    await isMarkedAgain;
    await new Promise((resolve) => setTimeout(resolve));
    expect(isHidden('Submit?')).toBe(true);
    visibility.mockRestore();
  });

  it('keeps the form beside the box when it asks for more, and the tags when they can be changed', async () => {
    document.querySelector('.submitForm')?.insertAdjacentHTML('beforeend', '<input name="subtask" type="checkbox">');
    document
      .querySelector('#sidebar')
      ?.insertAdjacentHTML(
        'beforeend',
        '<div class="roundbox sidebox"><div class="caption">Problem tags</div><span class="tag-box">dp</span><a id="addTagLink">Add tag</a></div>',
      );
    await started();
    expect(document.querySelector('.oc-editor__text')).not.toBeNull();
    expect(isHidden('Submit?')).toBe(false);
    expect(isHidden('Problem tags')).toBe(false);
  });

  const LAST = `<div class="roundbox sidebox"><div class="caption">Last submissions</div>
    <table class="rtable"><tr><td><span class="verdict-accepted">Happy New Year!</span></td></tr></table></div>`;

  it('says Solved in a group from the page alone, and keeps the last submissions there', async () => {
    document.querySelector('#sidebar')?.insertAdjacentHTML('beforeend', LAST);
    await started(new URL('https://codeforces.com/group/abc/contest/2294/problem/A'));
    expect(document.querySelector('.oc-facts__state')?.textContent).toBe('Solved');
    expect(isHidden('Last submissions')).toBe(false);
    expect(getUserSummary).not.toHaveBeenCalled();
  });

  it('says nothing about the state in a group when the page does not tell', async () => {
    await started(new URL('https://codeforces.com/group/abc/contest/2294/problem/A'));
    expect(document.querySelector('.oc-facts__state')).toBeNull();
  });

  it('shows the words that the hidden form had in the card', async () => {
    document.documentElement.setAttribute('data-oc-ds', 'night');
    document
      .querySelector('.submitForm')
      ?.insertAdjacentHTML(
        'beforeend',
        '<div class="next">Next submission in <b>5</b> minutes <a href="/x">why</a></div>',
      );
    await started();
    document.documentElement.removeAttribute('data-oc-ds');
    expect(document.querySelector('.oc-submit--problem .oc-submit-site-words')?.textContent).toBe(
      'Next submission in 5 minutes why',
    );
  });
});
