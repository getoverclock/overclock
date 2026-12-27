const INPUT_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'scroll'];

/** Resolves once the person has touched nothing for `ms`. */
export function whenIdleFor(ms: number): Promise<void> {
  return new Promise((resolve) => {
    let timer = setTimeout(done, ms);
    const restart = (): void => {
      clearTimeout(timer);
      timer = setTimeout(done, ms);
    };
    for (const type of INPUT_EVENTS) window.addEventListener(type, restart, { passive: true, capture: true });
    function done(): void {
      for (const type of INPUT_EVENTS) window.removeEventListener(type, restart, { capture: true });
      resolve();
    }
  });
}
