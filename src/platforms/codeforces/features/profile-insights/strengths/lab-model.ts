import type { ModelContext } from '@/platforms/codeforces/analytics/skill-model';

/** View state the two models keep between renders of the profile panel. */
export interface LabUiState {
  /** Expanded lists, by key. */
  expanded: Record<string, boolean>;
  /** Round type picked in the contest funnel. */
  funnelType?: string;
  /** The contest funnel counts only the last 30 contests. */
  funnelRecent?: boolean;
}

/** What a model renders for: the {@link ModelContext} plus the panel's view state and a way to render it again. */
export interface LabContext extends ModelContext {
  readonly ui: LabUiState;
  /** Width in pixels of the model's place in the grid; charts draw their view box at this width. */
  readonly chartWidth: number;
  render(): void;
}

/** One statistical model shown in Contest strengths. */
export interface LabModel {
  readonly title: string;
  /** Height with its data in, measured at 1440 px, so its loading shape takes the same room. */
  readonly loadedHeight: number;
  /** The model's view; `null` entries are skipped. */
  render(context: LabContext): (Element | null)[];
}
