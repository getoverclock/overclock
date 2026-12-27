/** The submit box of a problem page, as a submission from the editor uses it. */
export interface SubmitBox {
  /** The box's root; the card stands at its top. */
  readonly panel: HTMLElement;
  /** The languages of the box, with the chosen one selected. */
  readonly languageSelect: HTMLSelectElement;
  /** True while the box sends code or runs samples before a submit. */
  readonly isBusy: () => boolean;
  /** Sets an unsent draft aside, puts `code` in the box and presses its Submit. */
  readonly submit: (code: string, language: string) => Promise<void>;
}

/** Why this page has no box that can submit, as a sentence for the person. */
export interface NoSubmitBox {
  readonly refusal: string;
}

const box = Promise.withResolvers<SubmitBox | NoSubmitBox>();

/** Problem page side: the box is drawn, or it is known that there will be none. */
export function offerSubmitBox(offer: SubmitBox | NoSubmitBox): void {
  box.resolve(offer);
}

/** The submit box of this page, once the page has it. */
export const submitBoxOfPage = (): Promise<SubmitBox | NoSubmitBox> => box.promise;
