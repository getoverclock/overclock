import { popupTexts } from './popup-texts';

const QUESTION =
  '<div class="ask-question-box"><form><select name="problem"><option value="">Choose</option><option value="A">A</option></select><textarea name="question"></textarea><input type="submit" value="Send"></form></div>';
const observers = () => new Promise((done) => setTimeout(done));

let box: HTMLElement;
const content = (): HTMLElement => box.querySelector<HTMLElement>('.content')!;
const field = (): HTMLTextAreaElement => content().querySelector('textarea')!;
const note = (): string => content().querySelector('.oc-popup-text-note')?.textContent ?? '';

/** Facebox empties its one content box and shows it with the next popup. */
async function open(html: string): Promise<void> {
  content().innerHTML = html;
  box.style.display = 'block';
  await observers();
}
async function siteCloses(): Promise<void> {
  box.style.display = 'none';
  await observers();
}
function write(text: string): void {
  field().value = text;
  const event = new Event('input', { bubbles: true });
  Object.defineProperty(event, 'isTrusted', { value: true });
  field().dispatchEvent(event);
}
const send = (): void => {
  content().addEventListener('submit', (event) => {
    event.preventDefault();
  });
  content().querySelector<HTMLElement>('[type=submit]')!.click();
};
const pressEscape = (): unknown =>
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

describe('popupTexts', () => {
  beforeEach(() => {
    sessionStorage.clear();
    document.body.innerHTML =
      '<div id="facebox" style="display: none"><div class="popup"><div class="content"></div><a class="close"></a></div></div>';
    box = document.querySelector<HTMLElement>('#facebox')!;
    popupTexts.adapt(box);
  });
  afterEach(() => {
    popupTexts.revert?.(box);
  });

  it('puts a text back that Escape closed, with the choice beside it', async () => {
    await open(QUESTION);
    content().querySelector('select')!.value = 'A';
    write('Is n even?');
    pressEscape();
    await siteCloses();
    await open(QUESTION);
    expect(field().value).toBe('Is n even?');
    expect(content().querySelector('select')!.value).toBe('A');
    expect(note()).toContain('here again');
    content().querySelector<HTMLElement>('.oc-popup-text-note button')!.click();
    expect(field().value).toBe('');
    await siteCloses();
    await open(QUESTION);
    expect(field().value).toBe('');
  });

  it('keeps a text when the site opens another popup over it', async () => {
    await open(QUESTION);
    write('Is n even?');
    await open('<div class="confirm-proto">Announcement</div>');
    await siteCloses();
    await open(QUESTION);
    expect(field().value).toBe('Is n even?');
  });

  it('drops a text that arrived, and only offers one that was sent without an answer', async () => {
    await open(QUESTION);
    write('Is n even?');
    send();
    await siteCloses();
    await open(QUESTION);
    expect(field().value).toBe('');
    expect(note()).toBe('');

    write('Is n odd?');
    send();
    pressEscape();
    await siteCloses();
    await open(QUESTION);
    expect(field().value).toBe('');
    content().querySelector<HTMLElement>('.oc-popup-text-note button')!.click();
    expect(field().value).toBe('Is n odd?');
  });

  it('never keeps a private message or a password', async () => {
    await open('<div class="send-talk-form"><textarea name="content"></textarea></div>');
    write('private');
    await siteCloses();
    await open('<div><input name="password" type="password"><textarea name="other"></textarea></div>');
    content().querySelector('input')!.value = 'secret';
    write('words');
    await siteCloses();
    const stored = JSON.stringify(Object.entries(sessionStorage));
    expect(stored).toContain('words');
    expect(stored).not.toMatch(/private|secret/);
  });

  it('closes only the list of drafts for the first Escape, also over the edit of a comment', async () => {
    await open('<form><textarea name="editContent" data-oc-comment-editor>Mine</textarea></form>');
    const site = vi.fn();
    const closed = vi.fn();
    document.body.addEventListener('keydown', site);
    const drafts = document.createElement('div');
    drafts.className = 'drafts-popup';
    drafts.innerHTML = '<div class="drafts-close"></div>';
    drafts.addEventListener('click', () => {
      closed();
      drafts.remove();
    });
    document.body.append(drafts);
    pressEscape();
    expect(closed).toHaveBeenCalledOnce();
    expect(site).not.toHaveBeenCalled();
    pressEscape();
    expect(site).toHaveBeenCalledOnce();
    document.body.removeEventListener('keydown', site);
  });
});
