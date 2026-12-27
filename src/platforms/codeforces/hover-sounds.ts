import { playSound } from '@/core/sound/sound-player';

/** Main controls that tick on hover when the user turns hover sounds on. */
const MAIN_CONTROLS =
  'button, .oc-btn, .oc-button, input[type="submit"], .menu-list a, .second-level-menu-list a, .oc-live-pill';

/** Ticks once when the mouse moves onto a main control. The player keeps ticks at least 60 ms apart. */
export function startHoverSounds(): void {
  let current: Element | null = null;
  document.addEventListener(
    'pointerover',
    (event) => {
      if (event.pointerType !== 'mouse') return;
      const control = event.target instanceof Element ? event.target.closest(MAIN_CONTROLS) : null;
      if (control && control !== current) playSound('hover');
      current = control;
    },
    { passive: true },
  );
}
