/** On a mark while it pulses; its value is the number of pulses. The styles are in `skin/kit/pulse.css`. */
const PULSES_ATTRIBUTE = 'data-oc-pulses';

/**
 * Lets `mark` pulse three times when it comes into view, and once when the pointer enters `area`. Between them it is
 * still, so the page comes to rest: an endless animation keeps the processor busy for as long as the page is open.
 */
export function pulseInView(mark: HTMLElement, area: Element): () => void {
  let isInView = false;
  const stop = (): void => {
    mark.removeAttribute(PULSES_ATTRIBUTE);
  };
  const pulseOnce = (): void => {
    if (isInView && !mark.hasAttribute(PULSES_ATTRIBUTE)) mark.setAttribute(PULSES_ATTRIBUTE, '1');
  };
  const view = new IntersectionObserver((entries) => {
    const isNowInView = entries.at(-1)?.isIntersecting ?? false;
    if (isNowInView === isInView) return;
    isInView = isNowInView;
    if (isInView) mark.setAttribute(PULSES_ATTRIBUTE, '3');
    else stop();
  });
  view.observe(mark);
  // The mark can have another animation, such as the fade of a drawing that appears.
  mark.addEventListener('animationend', ({ animationName }) => {
    if (animationName === 'oc-pulse-out') stop();
  });
  area.addEventListener('pointerenter', pulseOnce);
  return () => {
    view.disconnect();
    area.removeEventListener('pointerenter', pulseOnce);
    stop();
  };
}
