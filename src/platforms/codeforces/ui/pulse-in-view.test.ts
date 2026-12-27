import { pulseInView } from './pulse-in-view';

let show: (isIntersecting: boolean) => void;

beforeEach(() => {
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(report: (entries: { isIntersecting: boolean }[]) => void) {
        show = (isIntersecting) => {
          report([{ isIntersecting }]);
        };
      }
      observe = vi.fn();
      disconnect = vi.fn();
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function mount() {
  const area = document.createElement('div');
  const mark = document.createElement('span');
  area.append(mark);
  const stop = pulseInView(mark, area);
  return {
    stop,
    pulses: () => mark.dataset.ocPulses ?? null,
    end: (animationName = 'oc-pulse-out') =>
      mark.dispatchEvent(Object.assign(new Event('animationend'), { animationName })),
    enter: () => area.dispatchEvent(new Event('pointerenter')),
  };
}

describe('pulseInView', () => {
  it('pulses three times when the mark comes into view, then rests', () => {
    const { pulses, end } = mount();
    expect(pulses()).toBeNull();
    show(true);
    expect(pulses()).toBe('3');
    show(true);
    end();
    expect(pulses()).toBeNull();
    show(true);
    expect(pulses()).toBeNull();
  });

  it('pulses once more when the pointer enters, and does not cut the three pulses short', () => {
    const { pulses, end, enter } = mount();
    show(true);
    enter();
    expect(pulses()).toBe('3');
    end();
    enter();
    expect(pulses()).toBe('1');
    end();
    expect(pulses()).toBeNull();
  });

  it('goes on when another animation of the mark ends', () => {
    const { pulses, end } = mount();
    show(true);
    end('oc-rgraph-fade');
    expect(pulses()).toBe('3');
  });

  it('stops out of view, where the pointer starts nothing', () => {
    const { pulses, enter } = mount();
    show(true);
    show(false);
    expect(pulses()).toBeNull();
    enter();
    expect(pulses()).toBeNull();
  });

  it('starts nothing once it is ended', () => {
    const { pulses, enter, stop } = mount();
    show(true);
    stop();
    expect(pulses()).toBeNull();
    enter();
    expect(pulses()).toBeNull();
  });
});
