/** happy-dom has no custom highlights (`CSS.highlights`) and no `document.fonts`, which the code box uses for its colors. */
class TestStaticRange {
  readonly startContainer: Node;
  readonly startOffset: number;
  readonly endContainer: Node;
  readonly endOffset: number;

  constructor(init: StaticRangeInit) {
    ({
      startContainer: this.startContainer,
      startOffset: this.startOffset,
      endContainer: this.endContainer,
      endOffset: this.endOffset,
    } = init);
  }
}

if (typeof document !== 'undefined') {
  Object.assign(globalThis, { Highlight: Set, StaticRange: TestStaticRange });
  // happy-dom makes a new `CSS` object for every read.
  Object.assign(Object.getPrototypeOf(CSS) as object, { highlights: new Map() });
  Object.defineProperty(document, 'fonts', { configurable: true, value: new EventTarget() });
}
