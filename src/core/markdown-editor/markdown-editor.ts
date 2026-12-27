import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { deleteMarkupBackward, markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { HighlightStyle, indentOnInput, syntaxHighlighting } from '@codemirror/language';
import { Compartment, EditorSelection, EditorState, type StateCommand } from '@codemirror/state';
import { type Command, EditorView, keymap, placeholder, tooltips } from '@codemirror/view';
import { tags } from '@lezer/highlight';

import { ariaKeyShortcuts } from '@/core/dom/keyboard';

import { noteClipboard } from './clipboard';
import { codeLanguage, namedFenceLanguage } from './code-languages';
import { FORMAT_SHORTCUTS, type MarkdownFormat, NOTE_TOOLS_KEY } from './format-shortcuts';
import {
  continueOrEndMarkup,
  FORMAT_COMMANDS,
  FORMAT_KEYMAP,
  indentListItem,
  indentText,
  setTextColor,
} from './formatting';
import { HIGHLIGHT_SYNTAX } from './highlight-syntax';
import { insertMenu } from './insert-menu';
import { type DescribeLink, playVideo, redrawLinks, stopVideos } from './link-cards';
import { askForNewLink, closeLinkPopover, linkKey, linkPopover } from './link-popover';
import { livePreview, shortPreview } from './live-preview';
import { COLOR_SYNTAX, MATH_SYNTAX } from './note-syntax';
import { emptyTable } from './table-text';
import { insertSmallTable, insertTable, noteTables, onTableDone, runInFocusedCell } from './tables';

export interface MarkdownEditorOptions {
  readonly parent: HTMLElement;
  readonly doc: string;
  /** The accessible name of the text area. */
  readonly label: string;
  readonly placeholder: string;
  readonly onChange: (doc: string) => void;
  /** Esc or Mod-Enter: the user finished writing. */
  readonly onDone: () => void;
  /** NOTE_TOOLS_KEY: the user goes from the text to the formatting tools. */
  readonly onToolsKey?: () => void;
  /** The language of a code block whose fence names none, such as `cpp`. */
  readonly defaultCodeLanguage?: string;
  /** False starts with the text rendered only: it takes no focus and is no tab stop until `setEditable(true)`. */
  readonly editable?: boolean;
  /** True draws the whole note while it is not edited; false draws a short preview, where a video is one row. */
  readonly full?: boolean;
  /** Called when the person starts a video. */
  readonly onPlay?: () => void;
  /** What the page knows about a link, such as the name of a problem. */
  readonly describeLink?: DescribeLink;
}

export interface MarkdownEditor {
  /** Focuses the text with the caret at its end. */
  readonly focus: () => void;
  /** Focuses the text with the caret where it was. */
  readonly resume: () => void;
  /** Applies a toolbar action to the selection and keeps the focus in the text. */
  readonly format: (format: MarkdownFormat) => void;
  /** Colours the selection, or removes its colour when `color` is null. */
  readonly color: (color: string | null) => void;
  /** Lets the text take the focus, or makes it a rendered note that Tab passes. */
  readonly setEditable: (editable: boolean) => void;
  /** Draws the whole note, or its short preview, while it is not edited. */
  readonly setFull: (full: boolean) => void;
  /** Puts an empty table at the caret and the caret in its first cell. */
  readonly insertTable: (columns: number, rows: number) => void;
  /** Draws the links again, after `describeLink` learned something. */
  readonly redrawLinks: () => void;
  /** Ends the videos that play, for a note that goes out of sight. */
  readonly stopVideos: () => void;
}

const COMMANDS: Readonly<Record<MarkdownFormat, Command>> = {
  ...FORMAT_COMMANDS,
  link: askForNewLink,
  table: insertSmallTable,
};
const INLINE_FORMATS = new Set<MarkdownFormat>(['bold', 'italic', 'strike', 'highlight', 'code']);

/**
 * Classes only: the page's stylesheet gives them colours, so every theme styles the note. Code tokens use the `t-*`
 * classes of the solution viewer, so code looks the same in both.
 */
const MARKDOWN_HIGHLIGHT = HighlightStyle.define([
  { tag: tags.strong, class: 'cm-md-strong' },
  { tag: tags.emphasis, class: 'cm-md-em' },
  { tag: tags.strikethrough, class: 'cm-md-strike' },
  { tag: tags.monospace, class: 'cm-md-mono' },
  { tag: [tags.processingInstruction, tags.labelName, tags.url], class: 'cm-md-syntax' },
  { tag: tags.keyword, class: 't-k' },
  { tag: [tags.typeName, tags.className, tags.namespace, tags.standard(tags.variableName)], class: 't-t' },
  { tag: [tags.string, tags.character, tags.regexp], class: 't-s' },
  { tag: [tags.number, tags.bool, tags.atom], class: 't-n' },
  { tag: tags.meta, class: 't-p' },
  { tag: tags.comment, class: 't-c' },
]);

/**
 * GitHub-flavoured Markdown with `==highlights==`, `[text]{.red}` colour and `$…$` maths, and code blocks parsed in
 * the language their fence names. The Markdown keymap is added by the editor, after its own Enter.
 */
export function noteMarkdown(defaultCodeLanguage?: string) {
  return markdown({
    base: markdownLanguage,
    codeLanguages: namedFenceLanguage,
    defaultCodeLanguage: codeLanguage(defaultCodeLanguage ?? '') ?? undefined,
    extensions: [HIGHLIGHT_SYNTAX, COLOR_SYNTAX, MATH_SYNTAX],
    addKeymap: false,
    pasteURLAsLink: false,
  });
}

/** A Markdown editor that renders as you type, the way Obsidian's live preview does. */
export function createMarkdownEditor(options: MarkdownEditorOptions): MarkdownEditor {
  const done = (): boolean => {
    options.onDone();
    return true;
  };
  const editable = new Compartment();
  const short = new Compartment();
  let full = options.full ?? false;
  let pressed = false;
  const drawPreviewSize = (): void => {
    const next = !full && !view.state.facet(EditorView.editable);
    // The click that starts editing puts the caret where the pointer is, so nothing moves until the button is up.
    if (pressed || view.state.facet(shortPreview) === next) return;
    view.dispatch({ effects: short.reconfigure(shortPreview.of(next)) });
  };
  const view = new EditorView({
    parent: options.parent,
    state: EditorState.create({
      doc: options.doc,
      extensions: [
        insertMenu(COMMANDS),
        linkPopover(),
        noteTables(),
        onTableDone.of(options.onDone),
        keymap.of([
          { key: 'Escape', run: done },
          { key: 'Mod-Enter', run: done },
          ...FORMAT_KEYMAP,
          { key: FORMAT_SHORTCUTS.link, run: linkKey },
          { key: FORMAT_SHORTCUTS.table, run: COMMANDS.table },
          { key: 'Enter', run: continueOrEndMarkup },
          { key: 'Backspace', run: deleteMarkupBackward },
          // Tab stays in the text, so the words typed after it cannot reach a button or a shortcut of the page. A
          // keyboard user leaves with Esc, and reaches the tools with NOTE_TOOLS_KEY.
          { key: 'Tab', run: indentListItem(1), shift: indentListItem(-1) },
          { key: 'Tab', run: indentText(1), shift: indentText(-1) },
        ]),
        history(),
        noteMarkdown(options.defaultCodeLanguage),
        keymap.of([...historyKeymap, ...defaultKeymap]),
        editable.of(EditorView.editable.of(options.editable ?? true)),
        syntaxHighlighting(MARKDOWN_HIGHLIGHT),
        indentOnInput(),
        short.of(shortPreview.of(!full && options.editable === false)),
        livePreview(options.describeLink ?? (() => null)),
        tooltips({
          position: 'absolute',
          tooltipSpace: ({ dom }) => {
            const { clientWidth, clientHeight } = dom.ownerDocument.documentElement;
            return { left: 8, top: 8, right: clientWidth - 8, bottom: clientHeight - 8 };
          },
        }),
        noteClipboard(),
        EditorView.lineWrapping,
        EditorView.perLineTextDirection.of(true),
        placeholder(options.placeholder),
        // Its handlers touch only the text, and a table cell writes nothing into the note without them.
        EditorView.editorAttributes.of({ 'data-oc-works-alone': 'markdown-editor' }),
        EditorView.contentAttributes.of({
          'aria-label': options.label,
          'aria-description': `Tab indents. Escape ends the writing.${options.onToolsKey ? ` ${ariaKeyShortcuts(NOTE_TOOLS_KEY)} goes to the formatting tools.` : ''}`,
          spellcheck: 'true',
        }),
        EditorView.updateListener.of((update) => {
          if (update.transactions.some(({ effects }) => effects.some((effect) => effect.is(playVideo))))
            options.onPlay?.();
          if (update.docChanged) options.onChange(update.state.doc.toString());
        }),
      ],
    }),
  });
  // On the element and not in the keymap, which never sees a key pressed in a table cell.
  view.dom.addEventListener('keydown', (event) => {
    if (!options.onToolsKey || event.key !== 'F10' || !event.altKey) return;
    event.preventDefault();
    options.onToolsKey();
  });
  view.dom.addEventListener(
    'pointerdown',
    () => {
      pressed = true;
      const release = (): void => {
        removeEventListener('pointerup', release, true);
        removeEventListener('pointercancel', release, true);
        // After the click itself, which may still ask where it was.
        setTimeout(() => {
          pressed = false;
          drawPreviewSize();
        });
      };
      addEventListener('pointerup', release, true);
      addEventListener('pointercancel', release, true);
    },
    true,
  );
  /** Runs a text command in the table cell that is written in, or else in the note. */
  const run = (command: StateCommand): void => {
    if (runInFocusedCell(view, command)) return;
    command(view);
    view.focus();
  };
  return {
    focus: () => {
      view.focus();
      view.dispatch({ selection: EditorSelection.cursor(view.state.doc.length), scrollIntoView: true });
    },
    resume: () => {
      view.focus();
    },
    format: (format) => {
      if (format === 'link' || format === 'table') COMMANDS[format](view);
      else if (INLINE_FORMATS.has(format) || !runInFocusedCell(view, null)) run(FORMAT_COMMANDS[format]);
    },
    color: (color) => {
      run(setTextColor(color));
    },
    setEditable: (next) => {
      if (view.state.facet(EditorView.editable) === next) return;
      view.dispatch({
        effects: [editable.reconfigure(EditorView.editable.of(next)), ...(next ? [] : [closeLinkPopover])],
      });
      drawPreviewSize();
    },
    setFull: (next) => {
      full = next;
      if (!next) view.dispatch({ effects: stopVideos.of(null) });
      drawPreviewSize();
    },
    insertTable: (columns, rows) => {
      insertTable(emptyTable(columns, rows))(view);
    },
    redrawLinks: () => {
      view.dispatch({ effects: redrawLinks.of(null) });
    },
    stopVideos: () => {
      view.dispatch({ effects: stopVideos.of(null) });
    },
  };
}
