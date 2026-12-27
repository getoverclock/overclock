/** Problems solved, of all problems. */
export interface EduProgress {
  readonly solved: number;
  readonly all: number;
}

export interface EduStep {
  readonly number: number;
  /** Null for a step that has no problems. */
  readonly progress: EduProgress | null;
  readonly theory: HTMLAnchorElement | null;
  readonly practice: HTMLAnchorElement | null;
}

export interface EduLesson {
  readonly name: string;
  readonly steps: readonly EduStep[];
}

/** The step the course button leads to. */
export interface EduNextStep {
  readonly verb: 'Start' | 'Continue';
  readonly lesson: string;
  readonly step: number;
  readonly link: HTMLAnchorElement;
}

// The words differ by language: "Step 1:" and "0 of 3", or "Шаг 1:" and "0 из 3". The count follows the colon of a link.
const STEP_NAME = /^\D+(\d+)\s*:?$/;
const STEP_PROGRESS = /^:?\s*(\d+)\s+\D+\s+(\d+)$/;

export function parseStepNumber(text: string): number | null {
  const match = STEP_NAME.exec(text.trim());
  return match ? Number(match[1]) : null;
}

export function parseStepProgress(text: string): EduProgress | null {
  const match = STEP_PROGRESS.exec(text.trim());
  return match ? { solved: Number(match[1]), all: Number(match[2]) } : null;
}

export function isComplete({ solved, all }: EduProgress): boolean {
  return all > 0 && solved >= all;
}

export function textNodesOutsideLinks(root: Node): Text[] {
  const nodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text && !node.parentElement?.closest('a')) nodes.push(node);
  }
  return nodes;
}

/** Reads one step as Codeforces wrote it; null for the row of the "Practice results" link. */
export function readEduStep(row: Element): EduStep | null {
  let number: number | null = null;
  let progress: EduProgress | null = null;
  for (const { data } of textNodesOutsideLinks(row)) {
    progress ??= parseStepProgress(data);
    number ??= parseStepNumber(data);
  }
  if (number === null) return null;
  return {
    number,
    progress,
    theory: row.querySelector<HTMLAnchorElement>('a._EduCourseContentsStudyFrame_theoryLink'),
    practice: row.querySelector<HTMLAnchorElement>('a._EduCourseContentsStudyFrame_practiceLink'),
  };
}

const lessons = new WeakMap<Element, EduLesson>();

/** Reads a lesson once: the adapters rewrite its steps, so a later call gets what the first one read. */
export function readEduLesson(item: Element): EduLesson {
  const known = lessons.get(item);
  if (known) return known;
  const rows = [...item.querySelectorAll('ul._EduCourseContentsStudyFrame_progresses > li')];
  const lesson: EduLesson = {
    name: item.querySelector('span._EduCourseContentsStudyFrame_eduLesson > a')?.textContent.trim() ?? '',
    steps: rows.flatMap((row) => readEduStep(row) ?? []),
  };
  lessons.set(item, lesson);
  return lesson;
}

export function forgetEduLesson(item: Element): void {
  lessons.delete(item);
}

export function sumProgress(steps: readonly EduStep[]): EduProgress {
  return steps.reduce(
    (sum, { progress }) => ({ solved: sum.solved + (progress?.solved ?? 0), all: sum.all + (progress?.all ?? 0) }),
    { solved: 0, all: 0 },
  );
}

/**
 * The step to go on with: the first one that is started and not finished, at its practice; else the first untouched
 * one after the last step with progress, at its theory; else, when only earlier steps are left, the first of those.
 * With nothing solved it is the first step of the course. Null when no step is left.
 */
export function nextEduStep(course: readonly EduLesson[]): EduNextStep | null {
  const steps = course.flatMap(({ name, steps }) =>
    steps.flatMap(({ number, progress, theory, practice }) =>
      progress && progress.all > 0 ? [{ lesson: name, step: number, progress, theory, practice }] : [],
    ),
  );
  const started = steps.find(({ progress }) => progress.solved > 0 && !isComplete(progress));
  const untouched = steps.filter(({ progress }) => progress.solved === 0);
  const last = steps.findLastIndex(({ progress }) => progress.solved > 0);
  const next = started ?? untouched.find((step) => steps.indexOf(step) > last) ?? untouched[0];
  if (!next) return null;
  const link = started ? (next.practice ?? next.theory) : (next.theory ?? next.practice);
  if (!link) return null;
  return { verb: last < 0 ? 'Start' : 'Continue', lesson: next.lesson, step: next.step, link };
}
