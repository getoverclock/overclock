import {
  builtInDrawing,
  type HomeMarkDrawing,
  homeMarkElement,
  homeMarkOfPage,
  isDrawingOf,
  readKeptDrawing,
  requestDrawing,
} from '@/platforms/codeforces/home-marks/drawing';
import { emitPageEvent, onPageEvent } from '@/platforms/codeforces/page-events';
import { homeLink } from '@/platforms/codeforces/ui/bar-parts';
import { onBarStyleApplied } from '@/themes/bar-style-controller';

/**
 * The left end of the bar: the link home with the mark that `<html>` names. It draws the mark that the build or the last
 * page left ready at once; else it stays empty until the background worker has drawn the one mark, because a mark that
 * the person did not choose must never show in its place.
 */
export function homeMarkSlot(current: boolean, kept: HomeMarkDrawing | null): HTMLAnchorElement {
  const link = homeLink(current);
  let saved: HomeMarkDrawing | null = null;
  let tried: HomeMarkDrawing | null = null;

  const show = (): void => {
    const shown = tried ?? saved;
    link.replaceChildren(...(shown ? [homeMarkElement(shown)] : []));
  };

  const follow = async (ready: HomeMarkDrawing | null): Promise<void> => {
    const wanted = homeMarkOfPage();
    if (!wanted || isDrawingOf(saved, wanted)) return;
    const atHand = builtInDrawing(wanted) ?? (ready && isDrawingOf(ready, wanted) ? ready : null);
    const drawing = atHand ?? (await requestDrawing(wanted));
    const stillWanted = homeMarkOfPage();
    if (!drawing || !stillWanted || !isDrawingOf(drawing, stillWanted)) return;
    saved = drawing;
    if (!tried) show();
    emitPageEvent('oc-home-mark-drawn');
  };
  const report = (error: unknown): void => {
    console.error('[Overclock] the home mark did not load', error);
  };

  void follow(kept).catch(report);
  onBarStyleApplied(() => {
    // Another tab may have chosen this mark, and its drawing is then kept already.
    void readKeptDrawing().then(follow).catch(report);
  });
  onPageEvent('oc-try-home-mark', (drawing) => {
    if (drawing === tried) return;
    tried = drawing;
    show();
  });
  return link;
}
