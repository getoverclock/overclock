import { clickFromPageScript } from '@@/tools/test-setup/page-script-event';

import { drawRequestCard, type NotSent, type RequestCard, type RequestCardParts } from './request-card';

describe('the card for code from the editor', () => {
  const submit = vi.fn<() => Promise<NotSent | null>>();
  const cancel = vi.fn();
  const code = '<img src=x onerror="alert(1)">\nint main() {}';

  const drawCard = (parts: Partial<RequestCardParts> = {}): RequestCard => {
    const languageSelect = document.createElement('select');
    languageSelect.innerHTML = '<option value="91" selected>GNU G++23</option><option value="31">Python 3</option>';
    const card = drawRequestCard({
      problemKey: '1932C',
      problemName: 'C. <b>Name</b>',
      code,
      size: '2 lines, 44 B',
      isNewer: false,
      languagePicker: languageSelect,
      languageSelect,
      doubt: () => null,
      submit,
      cancel,
      ...parts,
    });
    document.body.replaceChildren(card.root);
    return card;
  };
  const draw = (parts?: Partial<RequestCardParts>): HTMLElement => drawCard(parts).root;
  const button = (card: HTMLElement, label: string): HTMLButtonElement => {
    const found = [...card.querySelectorAll('button')].find(({ textContent }) => textContent === label);
    if (!found) throw new Error(`no ${label}`);
    return found;
  };
  const note = (card: HTMLElement): string => card.querySelector('.oc-from-editor__note')?.textContent ?? '';

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    submit.mockResolvedValue(null);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('holds code and names as text', () => {
    const card = draw();
    expect(card.querySelector('.oc-from-editor__code')?.textContent).toBe(code);
    expect(card.querySelector('img, b')).toBeNull();
  });

  it('keeps Submit off for a second, each time code shows', async () => {
    const card = draw({ isNewer: true });
    button(card, 'Submit').click();
    await vi.advanceTimersByTimeAsync(900);
    button(card, 'Submit').click();
    expect(submit).not.toHaveBeenCalled();
    expect(note(card)).toContain('Newer code from your editor.');
    await vi.advanceTimersByTimeAsync(100);
    button(card, 'Submit').click();
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('names a later submission for another problem, as text', () => {
    const { root, showPassedOver } = drawCard();
    showPassedOver('<b>1850B</b>');
    expect(root.textContent).toContain('Your editor also sent <b>1850B</b>, which was dropped.');
    expect(root.querySelector('b')).toBeNull();
    showPassedOver(undefined);
    expect(root.textContent).not.toContain('1850B');
  });

  it('does nothing on a press that a page script makes', async () => {
    const card = draw();
    await vi.advanceTimersByTimeAsync(1000);
    clickFromPageScript(button(card, 'Submit'));
    clickFromPageScript(button(card, 'Cancel'));
    expect(submit).not.toHaveBeenCalled();
    expect(cancel).not.toHaveBeenCalled();
  });

  it('asks once while a press is at work, and shows why nothing was sent', async () => {
    submit.mockResolvedValueOnce({ text: 'Too early.' }).mockResolvedValueOnce({ text: 'Gone.', isOver: true });
    const card = draw();
    await vi.advanceTimersByTimeAsync(1000);
    button(card, 'Submit').click();
    button(card, 'Submit').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(note(card)).toBe('Too early.');
    expect(button(card, 'Submit').disabled).toBe(false);
    button(card, 'Submit').click();
    await vi.advanceTimersByTimeAsync(0);
    expect(note(card)).toBe('Gone.');
    expect(button(card, 'Submit').disabled).toBe(true);
  });

  it('says when the code does not look like the chosen language, until another one is chosen', () => {
    const card = draw({ doubt: (language) => (language === 'GNU G++23' ? 'This looks like Python code.' : null) });
    expect(note(card)).toBe('This looks like Python code. The chosen language is GNU G++23.');
    const select = card.querySelector('select');
    if (select) select.value = '31';
    select?.dispatchEvent(new Event('change'));
    expect(note(card)).toBe('');
  });
});
