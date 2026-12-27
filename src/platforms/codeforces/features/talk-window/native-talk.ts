/** The parts of Codeforces' form for a private message. The form stays Codeforces' own. */
export interface NativeTalk {
  readonly form: HTMLFormElement;
  /** The site's popup around the form. */
  readonly content: HTMLElement;
  readonly close: HTMLElement;
  /** Holds the message as HTML, which is what the form sends. The editor of the site writes it. */
  readonly textarea: HTMLTextAreaElement;
  /** The site's editor (jWYSIWYG): its buttons and the frame in which a person writes. */
  readonly editor: HTMLElement;
  readonly frame: HTMLIFrameElement;
  readonly tools: HTMLElement;
  readonly send: HTMLInputElement;
}

/** The page holds the form once more, hidden: the popup shows a copy of it. */
export const findTalkForm = (): HTMLFormElement | null =>
  document.querySelector<HTMLFormElement>('#facebox .send-talk-form form');

/** The parts of `form`; null while the site builds them, or when Codeforces changed them and the window stays away. */
export function readNativeTalk(form: HTMLFormElement): NativeTalk | null {
  const editor = form.querySelector<HTMLElement>('div.wysiwyg');
  const frame = editor?.querySelector('iframe');
  const tools = editor?.querySelector<HTMLElement>('ul.toolbar');
  const textarea = form.querySelector<HTMLTextAreaElement>('textarea[name=content]');
  const send = form.querySelector<HTMLInputElement>('input[type=submit]');
  const content = form.closest<HTMLElement>('#facebox .content');
  const close = document.querySelector<HTMLElement>('#facebox a.close');
  if (!editor || !frame || !tools || !textarea || !send || !content || !close) return null;
  if (!frame.contentDocument?.body.matches('.wysiwyg')) return null;
  return { form, content, close, textarea, editor, frame, tools, send };
}

/** True while the person sees the source of the message in the text area instead of the frame. */
export function isSourceShown({ tools }: NativeTalk): boolean {
  return tools.querySelector('li.html.active') !== null;
}
