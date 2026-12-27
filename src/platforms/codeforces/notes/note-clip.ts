import { el } from '@/core/dom/create-element';

/** The lines of text a long note shows before Show all. */
const GLANCE_LINES = 9;

/** The Show all button of a rendered note, which a note taller than the glance height gets. */
export interface NoteClip {
  readonly button: HTMLButtonElement;
  /** Starts watching the editor once it stands in the note. */
  readonly watchEditor: () => void;
  /** Shows the whole note, or its first lines again. */
  readonly setExpanded: (expanded: boolean) => void;
}

/** One line of a rendered note, in pixels from the top of the note. */
export interface RenderedLine {
  readonly top: number;
  readonly bottom: number;
  /** The height of one row of its text; a wrapped line has several. */
  readonly row: number;
  readonly paddingTop: number;
  readonly code: boolean;
  readonly blank: boolean;
}

/**
 * The height at which a glance ends so that it cuts no row of text: the last whole row above `limit`, or in a code
 * block the end of the row that `limit` falls into.
 */
export function glanceHeight(lines: readonly RenderedLine[], limit: number): number {
  let height = 0;
  for (const line of lines) {
    // A gap, or the padding of a code block, is no place to end: the text before it is.
    const hasText = !line.blank && line.bottom - line.top - line.paddingTop >= line.row / 2;
    if (line.bottom <= limit) {
      if (hasText) height = line.bottom;
      continue;
    }
    if (line.top >= limit) break;
    if (line.code && hasText) height = line.bottom;
    else if (hasText) {
      const rows = Math.floor((limit - line.top - line.paddingTop) / line.row);
      if (rows > 0) height = line.top + line.paddingTop + rows * line.row;
    }
    break;
  }
  return height || limit;
}

function renderedLines(editor: HTMLElement): RenderedLine[] {
  const start = editor.getBoundingClientRect().top;
  return [...editor.querySelectorAll<HTMLElement>('.cm-line, .cm-md-table-row')].map((line) => {
    const { top, bottom } = line.getBoundingClientRect();
    const style = getComputedStyle(line);
    return {
      top: top - start,
      bottom: bottom - start,
      row: Number.parseFloat(style.lineHeight) || bottom - top,
      paddingTop: Number.parseFloat(style.paddingTop) || 0,
      code: line.classList.contains('cm-md-codeblock'),
      blank: line.classList.contains('cm-md-blank') || line.classList.contains('cm-md-fence'),
    };
  });
}

/**
 * Lets a long rendered note show its first lines and a Show all button. `card` returns the `.oc-note` box.
 * `onExpand` runs when the person shows all of it or its first lines again.
 */
export function clipLongNote(
  card: () => HTMLElement,
  body: HTMLElement,
  onExpand: (expanded: boolean) => void,
): NoteClip {
  const setExpanded = (expanded: boolean): void => {
    card().classList.toggle('is-expanded', expanded);
    button.setAttribute('aria-expanded', String(expanded));
    button.textContent = expanded ? 'Show less' : 'Show all';
    onExpand(expanded);
  };
  const button = el(
    'button',
    {
      class: 'oc-note__more',
      type: 'button',
      'aria-expanded': 'false',
      'data-oc-works-alone': 'whole-note',
      onclick: () => {
        setExpanded(!card().classList.contains('is-expanded'));
      },
    },
    'Show all',
  );
  // Watches the box and the editor: either one can change size alone when the view switches.
  const watch = new ResizeObserver(() => {
    const editor = body.querySelector<HTMLElement>('.cm-editor');
    const { classList } = card();
    if (!editor?.offsetHeight || classList.contains('is-expanded') || !classList.contains('oc-note--glance')) return;
    const limit = GLANCE_LINES * (Number.parseFloat(getComputedStyle(body).lineHeight) || 0);
    const clipped = editor.offsetHeight > limit + 1;
    if (clipped) body.style.setProperty('--oc-note-glance', `${String(glanceHeight(renderedLines(editor), limit))}px`);
    else body.style.removeProperty('--oc-note-glance');
    classList.toggle('is-clipped', clipped);
  });
  watch.observe(body);
  return {
    button,
    setExpanded,
    watchEditor: () => {
      const editor = body.querySelector('.cm-editor');
      if (editor) watch.observe(editor);
    },
  };
}
