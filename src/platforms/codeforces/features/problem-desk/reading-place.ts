/** Where the reader is: the first line of text in view and its distance from the upper edge of the window. */
interface ReadingPlace {
  /** `null` at the very start of the page. */
  readonly block: Element | null;
  readonly offset: number;
}

const TEXT_BLOCKS = '.problem-statement :is(p, li, .section-title)';

const upperEdge = (): number => parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;

function readPlace(): ReadingPlace {
  if (window.scrollY < 1) return { block: null, offset: 0 };
  const edge = upperEdge();
  const blocks = [...document.querySelectorAll(TEXT_BLOCKS)].filter((block) => !block.closest('.sample-tests'));
  const block = blocks.find((candidate) => candidate.getBoundingClientRect().bottom > edge) ?? blocks.at(-1) ?? null;
  return { block, offset: block ? block.getBoundingClientRect().top - edge : 0 };
}

function goTo({ block, offset }: ReadingPlace): void {
  window.scrollTo({
    top: block ? window.scrollY + block.getBoundingClientRect().top - upperEdge() - offset : 0,
    behavior: 'instant',
  });
}

export interface PlaceKeeper {
  /** Runs `change`, which may give the text another width, and puts the reader back. */
  around(change: () => void): void;
  /** Puts the reader back after a change that already happened, such as Zen going off. */
  restore(): void;
}

/** Keeps the reader's place in the statement while the page changes between one column and two sides. */
export function keepReadingPlace(): PlaceKeeper {
  let last: ReadingPlace = { block: null, offset: 0 };
  const remember = (): void => {
    last = readPlace();
  };
  document.addEventListener('scrollend', remember, { passive: true });
  return {
    around(change) {
      remember();
      change();
      goTo(last);
    },
    restore() {
      goTo(last);
    },
  };
}
