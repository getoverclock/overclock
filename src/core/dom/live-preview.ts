/** Something a picker can show live while it is highlighted, such as a theme or a design system. */
export interface PreviewTarget {
  /** Equal keys mean the same preview, so moving between rows of one target does not apply it again. */
  readonly key: string;
  readonly apply: () => void;
  /** Puts back what was saved before the preview. */
  readonly restore: () => void;
}

/** Live preview for a picker list: apply on highlight, restore on cancel, keep on choose. */
export interface LivePreview {
  /** Shows `target`, or restores the saved state for null. */
  readonly select: (target: PreviewTarget | null) => void;
  /** Keeps the shown preview when the picker closes, because it is being saved. */
  readonly commit: () => void;
  /** Closes the preview: restores the saved state unless {@link LivePreview.commit} came first. */
  readonly end: () => void;
}

/** Creates the preview state of one open picker. */
export function createLivePreview(): LivePreview {
  let shown: PreviewTarget | null = null;
  let committed = false;
  return {
    select: (target) => {
      if (target?.key === shown?.key) return;
      if (target) target.apply();
      else shown?.restore();
      shown = target;
    },
    commit: () => {
      committed = true;
    },
    end: () => {
      if (shown && !committed) shown.restore();
      shown = null;
      committed = false;
    },
  };
}
