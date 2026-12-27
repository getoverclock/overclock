import { fieldsPanel, type RichPanel } from './panels';

const escapeHtml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

const isAddress = (text: string): boolean => /^(?:https?:\/\/|mailto:|\/)\S+$/i.test(text);

export interface RichParts {
  /** The document in the frame of the site's editor. */
  readonly page: Document;
  /** Holds the source while the person writes HTML. */
  readonly textarea: HTMLTextAreaElement;
  /** The element that a panel follows. */
  readonly panelAfter: HTMLElement;
  /** Puts the caret back into the text. */
  readonly focus: () => void;
  readonly onChange: () => void;
}

/** What the tools over the site's rich text editor do. The text they write equals that of the site's own buttons. */
export class RichActions {
  readonly #parts: RichParts;
  #panel: RichPanel | null = null;

  constructor(parts: RichParts) {
    this.#parts = parts;
  }

  /** Presses the site's button `item`, or opens our panel where the site asks in a box of the browser. */
  use(name: string, item: HTMLElement): void {
    this.#removePanel();
    if (name === 'createLink') this.openLink();
    else if (name === 'insertImage') this.#openPicture();
    else if (name === 'insertTable') this.#openTable();
    else {
      item.click();
      const { textarea, focus, onChange } = this.#parts;
      // The site writes the size of its own editor on the source.
      for (const size of ['width', 'height', 'resize']) textarea.style.removeProperty(size);
      focus();
      onChange();
    }
  }

  openLink(): void {
    this.#removePanel();
    const selection = this.#parts.page.getSelection();
    const start = selection?.anchorNode;
    const at = start instanceof Element || start === null ? start : start?.parentElement;
    const link = at?.closest('a') ?? null;
    const hasText = link !== null || !(selection?.isCollapsed ?? true);
    this.#open(
      'Link',
      [
        { label: 'Address', value: link?.getAttribute('href') ?? '', hint: 'https://' },
        ...(hasText ? [] : [{ label: 'Text' }]),
      ],
      link ? 'Change link' : 'Add link',
      ([address = '', text = '']) => {
        if (address && !isAddress(address)) return 'The address starts with https://';
        if (link) {
          // As the site's own button does: it changes the link that is there, and no address removes it.
          this.#edit(() => {
            if (address) link.setAttribute('href', address);
            else link.replaceWith(...link.childNodes);
          });
        } else if (!address) return 'Write an address first.';
        else if (hasText) this.#command('createLink', address);
        else this.#command('insertHTML', `<a href="${escapeHtml(address)}">${escapeHtml(text || address)}</a>`);
        return null;
      },
    );
  }

  #openPicture(): void {
    this.#open('Picture', [{ label: 'Address of the picture', hint: 'https://' }], 'Add picture', ([address = '']) => {
      if (!isAddress(address)) return 'The address starts with https://';
      this.#command('insertHTML', `<img src="${escapeHtml(address)}">`);
      return null;
    });
  }

  #openTable(): void {
    this.#open(
      'Table',
      [
        { label: 'Columns', value: '3' },
        { label: 'Rows', value: '3' },
      ],
      'Add table',
      (values) => {
        const [columns = 0, rows = 0] = values.map(Number);
        const isCount = (count: number): boolean => Number.isInteger(count) && count >= 1 && count <= 50;
        if (!isCount(columns) || !isCount(rows)) return 'Write a number from 1 to 50.';
        // The same cells as the site's own table button.
        const row = `<tr>${'<td>&nbsp;</td>'.repeat(columns)}</tr>`;
        this.#command(
          'insertHTML',
          `<table border="1" style="width: 100%;"><tbody>${row.repeat(rows)}</tbody></table>`,
        );
        return null;
      },
    );
  }

  #open(
    title: string,
    fields: Parameters<typeof fieldsPanel>[1],
    action: string,
    apply: Parameters<typeof fieldsPanel>[3],
  ): void {
    this.#panel = fieldsPanel(
      title,
      fields,
      action,
      (values) => {
        const problem = apply(values);
        if (problem === null) this.close();
        return problem;
      },
      () => {
        this.close();
      },
    );
    this.#parts.panelAfter.after(this.#panel.root);
    this.#panel.focus();
  }

  /** Closes the panel; false when none was open. */
  close(): boolean {
    if (!this.#panel) return false;
    this.#removePanel();
    this.#parts.focus();
    return true;
  }

  /** True while the person writes in the panel, where Enter belongs to the panel. */
  holds(target: EventTarget | null): boolean {
    return target instanceof Node && this.#panel?.root.contains(target) === true;
  }

  remove(): void {
    this.#removePanel();
  }

  #removePanel(): void {
    this.#panel?.root.remove();
    this.#panel = null;
  }

  /** Runs a command of the browser where the caret was, and lets the site's editor save the text. */
  #command(name: string, value: string): void {
    this.#parts.focus();
    this.#edit(() => {
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- the site's editor writes with it, so the HTML stays the same
      this.#parts.page.execCommand('styleWithCSS', false, 'false');
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- the site's editor writes with it, so the HTML stays the same
      this.#parts.page.execCommand(name, false, value);
    });
  }

  #edit(change: () => void): void {
    change();
    this.#parts.page.body.dispatchEvent(new Event('input', { bubbles: true }));
    this.#parts.onChange();
  }
}
