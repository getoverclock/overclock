import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NO_ANSWER_AFTER_MS } from '@/platforms/codeforces/send-outcome';

import { readConversation, wholeMessage } from './conversation';
import { dressTalk } from './dressing';
import { findTalkForm, readNativeTalk } from './native-talk';
import { watchSend } from './send-watch';
import { startTalkWindow } from './window-host';

const isExtensionGone = vi.fn(() => false);

const message = (id: number, handle: string, short: string, full: string): [string, string] => [
  `<div class="history-full-content" id="history-full-content-${String(id)}" style="display: none">${full}</div>`,
  `<div data-talkid="${String(id)}"><a href="/profile/${handle}">${handle}</a>
   <span class="format-humantime" title="${id < 3 ? '12' : '13'}.06.2026 18:0${String(id)} UTC+3.0">then</span></div>
   <div id="history-text-content-${String(id)}" style="background-color: #f4f4f4">${short}</div>`,
];
const MESSAGES = [
  message(1, 'lab_friend', 'One.Two', 'One.<div>Two&nbsp;</div><div><br></div><br>'),
  message(2, 'lab_member', 'Yes', 'Yes'),
  message(3, 'lab_member', '<button>Show the letter</button>', 'Other words'),
];
const page = (hasHistory = true): string => `<div id="facebox"><div class="popup"><a class="close"></a>
<div class="content"><div style="display: block"><div class="send-talk-form"><form>
<input type="hidden" name="other" value="lab_friend">
<table><tbody>${
  hasHistory
    ? `<tr><td>History</td><td>${MESSAGES.map(([full]) => full).join('')}
       <div class="talk-content" style="max-height: 12em; width: 672px; margin: 1px">${MESSAGES.map(([, line]) => line).join('')}</div></td></tr>`
    : ''
}
<tr><td><div class="avatar"><img src="data:,"><a title="Expert lab_friend" href="/profile/lab_friend">lab_friend</a></div></td>
<td><textarea name="content" style="display: none;"></textarea>
<div class="wysiwyg" style="width: 672px"><ul class="toolbar"><li class="html"></li></ul><iframe style="height: 300px;"></iframe></div></td></tr>
<tr><td>&nbsp;</td><td><ul><li>No spam.</li></ul></td></tr>
<tr><td>&nbsp;</td><td><input type="submit" value="Send"></td></tr>
</tbody></table></form></div></div></div></div></div>`;

function readPage(hasHistory = true) {
  document.body.innerHTML = page(hasHistory);
  const form = findTalkForm();
  const frame = document.querySelector('iframe');
  // The document of the test loads no frames.
  const text = document.implementation.createHTMLDocument();
  text.body.className = 'wysiwyg';
  if (frame) Object.defineProperty(frame, 'contentDocument', { value: text });
  const native = form && readNativeTalk(form);
  if (!native) throw new Error('The page of the test has no form');
  return native;
}
const part = (name: string): Element[] => [...document.querySelectorAll(`[data-oc-talk-part~=${name}]`)];

describe('the history of a talk', () => {
  it('gives the whole message with its lines and without the empty lines at the end', () => {
    const { form } = readPage();
    const [first, second, letter] = readConversation(form);
    expect(first && wholeMessage(first)?.innerHTML).toBe('One.<div>Two&nbsp;</div>');
    expect(second && wholeMessage(second)?.textContent).toBe('Yes');
    expect(letter && wholeMessage(letter)).toBeNull();
  });

  it('leaves the messages of the page as they are', () => {
    const { form } = readPage();
    for (const one of readConversation(form)) wholeMessage(one);
    expect(form.querySelector('#history-full-content-1')?.innerHTML).toContain('<div><br></div><br>');
  });
});

describe('the marks on the form', () => {
  it('tells own messages from others and names every part', () => {
    const native = readPage();
    dressTalk(native, 'LAB_member');
    expect(part('text').map((node) => node.getAttribute('data-oc-talk-side'))).toEqual(['other', 'own', 'own']);
    expect(part('text').map((node) => node.getAttribute('data-oc-talk-place'))).toEqual([
      'first last',
      'first last',
      'first last',
    ]);
    expect(document.querySelectorAll('.oc-talk-window__day')).toHaveLength(2);
    for (const name of ['history', 'list', 'note', 'send']) expect(part(name), name).toHaveLength(1);
    expect(native.form.getAttribute('data-oc-talk-window')).toBe('reply');
  });

  it('shows a message on its way at the end, and takes it away again', () => {
    const { showSending } = dressTalk(readPage(), 'lab_member');
    const before = document.body.innerHTML;
    const takeAway = showSending(document.createTextNode('Words'));
    const last = part('text').at(-1);
    expect(last?.textContent).toBe('WordsSending');
    expect(last?.getAttribute('data-oc-talk-side')).toBe('own');
    takeAway();
    expect(document.body.innerHTML).toBe(before);
  });

  it('keeps messages of one person on one day together, with a picture at the last one', () => {
    const native = readPage();
    for (const time of document.querySelectorAll('.format-humantime')) time.setAttribute('title', '12.06.2026 18:00');
    dressTalk(native, 'nobody');
    expect(part('text').map((node) => node.getAttribute('data-oc-talk-place'))).toEqual([
      'first last',
      'first',
      'last',
    ]);
    expect(document.querySelectorAll('.oc-talk-window__face')).toHaveLength(2);
  });

  it('knows a new message, which has no history', () => {
    const native = readPage(false);
    expect(dressTalk(native, 'lab_member').history).toBeNull();
    expect(native.form.getAttribute('data-oc-talk-window')).toBe('new');
  });

  it('gives the form back as it was', () => {
    const native = readPage();
    const before = document.body.innerHTML;
    const { undress } = dressTalk(native, 'lab_member');
    expect(document.body.innerHTML).not.toBe(before);
    undress();
    expect(document.body.innerHTML).toBe(before);
  });
});

describe('closing the window while a message is on its way', () => {
  function written() {
    const { form, frame, send } = readPage();
    const text = frame.contentDocument!;
    // The document of the test has no rich text editing.
    Object.assign(text, { queryCommandValue: () => '', queryCommandState: () => false });
    send.addEventListener('click', (event) => {
      event.preventDefault();
      send.disabled = true;
    });
    const stop = startTalkWindow(isExtensionGone);
    text.body.innerHTML = '<p>Words</p>';
    const question = form.querySelector<HTMLElement>('.oc-talk-window__question')!;
    const escape = (): void => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    };
    return { form, text, send, question, escape, stop };
  }

  it('asks to copy a message that was begun after an update of the extension', () => {
    const { form, text, stop } = written();
    const status = form.querySelector('.oc-talk-window__status')!;
    expect(status.textContent).toBe('');
    isExtensionGone.mockReturnValue(true);
    text.body.dispatchEvent(new Event('input', { bubbles: true }));
    expect(status.textContent).toContain('Copy your message');
    isExtensionGone.mockReturnValue(false);
    stop();
  });

  it('says that a text which was not sent is dropped', () => {
    const { question, escape, stop } = written();
    escape();
    expect(question.hidden).toBe(false);
    expect(question.textContent).toContain('Not sent yet.');
    expect(question.textContent).toContain('Close and drop it');
    stop();
  });

  it('does not call it "not sent" and does not offer to drop it', () => {
    const { send, question, escape, stop } = written();
    send.click();
    escape();
    expect(question.hidden).toBe(false);
    expect(question.textContent).toContain('It can still arrive');
    expect(question.textContent).not.toMatch(/not sent|drop/i);
    stop();
  });
});

describe('Send after the question of the site', () => {
  let answered: (path: string) => void = () => undefined;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal(
      'PerformanceObserver',
      class {
        constructor(tell: (list: { getEntries: () => { name: string }[] }) => void) {
          answered = (path) => {
            tell({ getEntries: () => [{ name: `https://codeforces.com${path}` }] });
          };
        }
        observe = vi.fn();
        disconnect = vi.fn();
      },
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function watched() {
    const send = Object.assign(document.createElement('input'), { type: 'submit', disabled: true });
    const steps = { onLeave: vi.fn(), onNotSent: vi.fn(), onNoAnswer: vi.fn(), onReturn: vi.fn() };
    const life = new AbortController();
    watchSend(send, life.signal, steps);
    return { send, ...steps, life };
  }

  it('tells when the request ended and the page stays', () => {
    const { onNotSent, life } = watched();
    answered('/data/usertalk');
    expect(onNotSent).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(onNotSent).toHaveBeenCalledOnce();
    life.abort();
  });

  it('calls a message without an answer open and not "not sent"', () => {
    const { send, onNotSent, onNoAnswer, life } = watched();
    send.disabled = false;
    send.addEventListener('click', () => {
      send.disabled = true;
    });
    send.click();
    vi.advanceTimersByTime(NO_ANSWER_AFTER_MS);
    expect(onNoAnswer).toHaveBeenCalledOnce();
    expect(onNotSent).not.toHaveBeenCalled();
    life.abort();
  });

  it('says nothing while the page leaves, for another request, or when Send is on', () => {
    const { send, onNotSent, life } = watched();
    answered('/data/draft');
    vi.runAllTimers();
    send.disabled = false;
    answered('/data/usertalk');
    vi.runAllTimers();
    send.disabled = true;
    answered('/data/usertalk');
    window.dispatchEvent(new Event('beforeunload'));
    vi.runAllTimers();
    expect(onNotSent).not.toHaveBeenCalled();
    life.abort();
  });

  it('tells of a message only when it leaves with the page, and asks to look after a way back', () => {
    const { send, onLeave, onReturn, life } = watched();
    const back = (): boolean => window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    send.disabled = false;
    window.dispatchEvent(new Event('beforeunload'));
    back();
    expect(onLeave).not.toHaveBeenCalled();
    expect(onReturn).not.toHaveBeenCalled();
    send.disabled = true;
    window.dispatchEvent(new Event('beforeunload'));
    expect(onLeave).toHaveBeenCalledOnce();
    back();
    expect(onReturn).toHaveBeenCalledOnce();
    life.abort();
  });
});
