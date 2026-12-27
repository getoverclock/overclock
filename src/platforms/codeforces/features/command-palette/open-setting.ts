import { emitPageEvent } from '@/platforms/codeforces/page-events';

const PANEL_WAIT_MS = 3000;

function settingRow(label: string): HTMLElement | undefined {
  return [...document.querySelectorAll<HTMLElement>('.oc-settings-panel .oc-settings__row')].find(
    (row) => (row.querySelector('.oc-settings__text') ?? row.querySelector('span'))?.textContent === label,
  );
}

/** Opens Customize Overclock with the row called `label` in view and its control focused. */
export function openSetting(label: string): void {
  emitPageEvent('oc-open-settings');
  const waitUntil = Date.now() + PANEL_WAIT_MS;
  const show = (): void => {
    const row = settingRow(label);
    if (row) {
      row.scrollIntoView({ block: 'center' });
      row.querySelector<HTMLElement>(':is(input, button):not(:disabled)')?.focus({ preventScroll: true });
    } else if (Date.now() < waitUntil) requestAnimationFrame(show);
  };
  show();
}
