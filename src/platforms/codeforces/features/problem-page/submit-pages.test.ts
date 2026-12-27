import { fakeBrowser } from 'wxt/testing/fake-browser';

import { emitPageEvent } from '@/platforms/codeforces/page-events';

import { mountSubmitPageEditor } from './submit-pages';

async function switchLook(palette: boolean): Promise<void> {
  document.documentElement.toggleAttribute('data-oc-ds', palette);
  await new Promise((resolve) => setTimeout(resolve));
}

describe('the editor card on the submit page', () => {
  beforeEach(() => {
    fakeBrowser.reset();
  });

  afterEach(() => {
    document.documentElement.removeAttribute('data-oc-ds');
    vi.restoreAllMocks();
  });

  const FORM = `<form class="submit-form"><table>
      <tr class="programSourceTr"><td class="aceEditorTd"><section class="oc oc-editor-card">
        <div class="oc-editor-card__head">Source code</div><textarea name="source"></textarea>
        <div class="oc-editor-card__foot"><span class="oc-editor-card__status">Paste here</span>
          <div id="holder"><input id="singlePageSubmitButton" type="submit"><div id="next">Submit again in 5 minutes</div></div>
        </div></section></td></tr>
      <tr><td><select name="programTypeId"><option value="91" selected>GNU G++23</option></select></td></tr>
      <tr><td class="field-name">Choose file:</td><td><input name="sourceFile" type="file"></td></tr>
      <tr data-oc-submit-part="submit-row"><td><div></div></td></tr>
    </table></form>`;

  it('shows what the hidden rows say beside the fields, and puts it back for Classic', async () => {
    document.body.innerHTML = FORM;
    document.documentElement.setAttribute('data-oc-ds', '');
    await mountSubmitPageEditor(new URL('https://codeforces.com/contest/2294/submit'));
    expect(document.querySelector('.oc-submit .oc-submit-site-words')?.textContent).toBe('Submit again in 5 minutes');
    await switchLook(false);
    expect(document.querySelector('#next')?.parentElement?.id).toBe('holder');
    expect(document.querySelector('#next')?.className).toBe('');
  });

  it('gives the page to the form of Codeforces while the picked problem takes a file', async () => {
    document.body.innerHTML = FORM;
    document.documentElement.setAttribute('data-oc-ds', '');
    await mountSubmitPageEditor(new URL('https://codeforces.com/contest/2294/submit'));
    const form = document.querySelector<HTMLElement>('form');
    const button = document.querySelector('#singlePageSubmitButton');
    expect(document.querySelector('.oc-submit')).not.toBeNull();
    form?.classList.add('output-only');
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.querySelector('.oc-submit')).toBeNull();
    expect(button?.closest('.programSourceTr')).toBeNull();
    expect(document.querySelector<HTMLElement>('[name=sourceFile]')?.closest('tr')?.style.display).toBe('');
    form?.classList.remove('output-only');
    await new Promise((resolve) => setTimeout(resolve));
    expect(document.querySelector('.oc-submit')).not.toBeNull();
    expect(button?.closest('.programSourceTr')).not.toBeNull();
  });

  it('answers a page event once after the look switched to Classic and back', async () => {
    document.body.innerHTML = `
      <form class="submit-form" action="/contest/2294/submit">
        <table>
          <tr><td class="aceEditorTd"><textarea name="source"></textarea></td></tr>
          <tr><td><select name="programTypeId"><option value="91" selected>GNU G++23</option></select></td></tr>
          <tr><td><input id="singlePageSubmitButton" type="submit"></td></tr>
        </table>
      </form>`;
    document.documentElement.setAttribute('data-oc-ds', '');
    await mountSubmitPageEditor(new URL('https://codeforces.com/contest/2294/submit'));
    await switchLook(false);
    await switchLook(true);
    const focusedEditor = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => undefined);
    emitPageEvent('oc-focus-editor');
    expect(document.querySelectorAll('.oc-submit')).toHaveLength(1);
    expect(focusedEditor.mock.contexts.filter((node) => (node as Element).isConnected)).toHaveLength(1);
  });
});

describe('the words of Codeforces in the rows that the editor card hides', () => {
  beforeEach(async () => {
    fakeBrowser.reset();
    document.body.innerHTML = `
      <form class="submit-form" action="/contest/2294/submit">
        <table>
          <tr><td class="aceEditorTd"><textarea name="source"></textarea>
            <span class="error for__source">You have submitted exactly the same code before</span></td></tr>
          <tr><td><select name="programTypeId">
            <option value="91" selected>GNU G++23</option><option value="31">Python 3</option></select>
            <div id="native-place"><span class="programTypeNotice notice"></span></div></td></tr>
          <tr><td><input id="singlePageSubmitButton" type="submit"></td></tr>
        </table>
      </form>`;
    const nativeLanguage = document.querySelector<HTMLSelectElement>('select[name=programTypeId]')!;
    nativeLanguage.addEventListener('change', () => {
      document.querySelector('.programTypeNotice')!.textContent =
        nativeLanguage.value === '31' ? 'PyPy is faster' : '\u00a0';
    });
    document.documentElement.setAttribute('data-oc-ds', '');
    await mountSubmitPageEditor(new URL('https://codeforces.com/contest/2294/submit'));
  });

  afterEach(() => {
    document.documentElement.removeAttribute('data-oc-ds');
  });

  it('shows the error of the source under the card until the code changes', () => {
    const error = document.querySelector('.oc-editor-card + .oc-submit-error');
    expect(error?.textContent).toBe('You have submitted exactly the same code before');
    document.querySelector('.oc-submit textarea')?.dispatchEvent(new Event('input', { bubbles: true }));
    expect(error?.isConnected).toBe(false);
  });

  it('shows the note about the picked language in the card, and puts it back for Classic', async () => {
    const languages = document.querySelector<HTMLSelectElement>('.oc-lang-select')!;
    languages.value = '31';
    languages.dispatchEvent(new Event('change', { bubbles: true }));
    const row = document.querySelector<HTMLElement>('.oc-submit-language-note');
    expect(row?.textContent).toBe('PyPy is faster');
    languages.value = '91';
    languages.dispatchEvent(new Event('change', { bubbles: true }));
    await vi.waitFor(() => {
      expect(row?.hidden).toBe(true);
    });
    await switchLook(false);
    expect(document.querySelector('#native-place > .programTypeNotice')).not.toBeNull();
  });
});

describe('the language picker on the native form in Classic', () => {
  it('keeps the float, margin and alignment of the native select', async () => {
    fakeBrowser.reset();
    document.body.innerHTML = `
      <form class="customtest"><div>Language: <select name="programTypeId" style="float: right; margin: 3px">
        <option value="91" selected>GNU G++23</option></select></div><textarea name="output"></textarea></form>`;
    await mountSubmitPageEditor(new URL('https://codeforces.com/problemset/customtest'));
    const picker = document.querySelector<HTMLElement>('.oc-lang-picker--native-box');
    expect(picker?.style.getPropertyValue('float')).toBe('right');
    expect(picker?.style.getPropertyValue('margin')).toBe('3px');
  });
});
