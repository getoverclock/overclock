import { el, svg } from '@/core/dom/create-element';
import { byUser } from '@/core/dom/user-gesture';
import { onExtensionGone } from '@/core/features/extension-context';
import { cutButton } from '@/platforms/codeforces/promotion/crystal';
import crystalStyles from '@/platforms/codeforces/promotion/crystal.css?inline';
import type { MomentOptions } from '@/platforms/codeforces/promotion/moment-api';
import { type MomentRank, momentRank, type Tone } from '@/platforms/codeforces/promotion/moment-ranks';
import { readRankFile } from '@/platforms/codeforces/promotion/rank-layers';
import type { Promotion } from '@/platforms/codeforces/promotion/rank-record';
import { takeScrollbarRoom } from '@/platforms/codeforces/ui/scrollbar-room';

import { type EngineSound, engineSound } from './engine-sound';
import { createScene } from './scene';
import sceneStyles from './scene.css?inline';

const FADE_OUT_MS = 320;
/** In a replay the buttons go away this long after the end, so the picture stands alone. */
const QUIET_AFTER_MS = 1400;
/** From the start of the clock to the first note, so that the picture has time to follow. */
const SOUND_LEAD_MS = 150;
/** A sound card that has not started by then must not hold the picture back: the scene plays in silence. */
const CLOCK_WAIT_MS = 2000;
/** Here the light, the blur and the old symbol are all on the screen. */
const WARM_UP_AT_MS = 600;
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End']);

/** Classic is a light page and sets no mode. */
const pageTone = (): Tone => (document.documentElement.dataset.ocMode === 'dark' ? 'dark' : 'light');

const icon = (...paths: readonly { readonly d: string; readonly fill?: string }[]): SVGSVGElement =>
  svg(
    'svg',
    {
      viewBox: '0 0 16 16',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.6,
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round',
      'aria-hidden': 'true',
    },
    paths.map((path) => svg('path', { ...path })),
  );

const gem = (kind: string, rank: MomentRank, label: string, sign?: SVGSVGElement): HTMLButtonElement =>
  el('button', { type: 'button', class: `oc-gem ${kind}`, 'data-rank': rank.id }, [sign, el('span', null, label)]);

const shadowIn = (host: HTMLElement): ShadowRoot => {
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.append(el('style', null, crystalStyles));
  return shadow;
};

/** Loads the two symbols. The function it gives opens the moment, so the page can change its mind until then. */
export async function prepareMoment(options: MomentOptions): Promise<() => void> {
  const { promotion } = options;
  const tone = pageTone();
  const [from, to] = [momentRank(promotion.from), momentRank(promotion.to)];
  const [fromFile, toFile] = await Promise.all([readRankFile(from, tone), readRankFile(to, tone)]);
  return () => {
    openMoment(options, { from, to, fromFile, toFile, tone });
  };
}

interface Ready {
  readonly from: MomentRank;
  readonly to: MomentRank;
  readonly fromFile: string;
  readonly toFile: string;
  readonly tone: Tone;
}

function openMoment(options: MomentOptions, { from, to, fromFile, toFile, tone }: Ready): void {
  const { promotion, handle, isReplay } = options;
  const host = el('div');
  const shadow = shadowIn(host);
  shadow.append(el('style', null, sceneStyles));
  // Codeforces and the themes style every dialog; these win over them.
  const dialog = el('dialog', {
    class: 'oc-rank-up',
    'data-oc-works-alone': 'rank-up-moment',
    'aria-label': `${promotion.from === null ? 'Your first rank' : 'New rank'}: ${to.title}. Rating ${String(promotion.now)}.`,
    style: {
      all: 'initial',
      position: 'fixed',
      inset: 0,
      width: '100vw',
      height: '100dvh',
      display: 'block',
      overflow: 'hidden',
      outline: 'none',
    },
  });
  // An inline style cannot reach the backdrop, and the scene darkens the page itself.
  dialog.append(el('style', null, '.oc-rank-up::backdrop { display: none !important; }'), host);

  const { share } = options;
  // Sharing is what this moment is for, so Share has the colour of the rank. Continue has it only when it stands alone.
  const goOn = gem(share ? 'calm' : 'lead', to, 'Continue');
  const shareButton = share ? gem('lead', to, 'Share') : null;
  const speaker = icon(
    { d: 'M2.5 6.2v3.6h2.3L8.3 12.6V3.4L4.8 6.2z', fill: 'currentColor' },
    { d: 'M10.8 5.8a3.1 3.1 0 0 1 0 4.4M12.7 3.9a5.8 5.8 0 0 1 0 8.2' },
  );
  const soundButton = gem('calm', to, 'Play with sound', speaker);
  document.body.append(dialog);
  dialog.showModal();
  const giveScrollbarRoomBack = takeScrollbarRoom();
  const scene = createScene(shadow, {
    ...{ from, to, was: promotion.was, now: promotion.now, isPast: options.isPast, handle, tone, fromFile, toFile },
    buttons: shareButton ? [shareButton, goOn] : [goOn],
    corner: soundButton,
  });
  cutButton(goOn);
  cutButton(soundButton);
  if (shareButton) cutButton(shareButton);
  goOn.focus({ preventScroll: true });
  const { root, beat } = scene;
  const isCalm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  let audio: AudioContext | null = null;
  let sound: EngineSound | null = null;
  let isDone = false;
  /** Counts the starts and stops, so that a sound that is still being built for an earlier start stays silent. */
  let plays = 0;
  let isClosing = false;
  let isSharing = false;
  let endTimer: ReturnType<typeof setTimeout> | undefined;
  let quietTimer: ReturnType<typeof setTimeout> | undefined;

  const hush = (fadeMs: number): void => {
    sound?.stop(fadeMs);
    sound = null;
    soundButton.lastElementChild?.replaceChildren('Play with sound');
  };
  const hideButtonsSoon = (): void => {
    clearTimeout(quietTimer);
    if (isReplay && isDone && !isSharing)
      quietTimer = setTimeout(() => {
        root.classList.add('quiet');
      }, QUIET_AFTER_MS);
  };
  const showButtons = (): void => {
    root.classList.remove('quiet');
    hideButtonsSoon();
  };
  const finish = (): void => {
    plays++;
    clearTimeout(endTimer);
    scene.seek(beat.end);
    isDone = true;
    hideButtonsSoon();
  };
  const showFrom = (startAt: number): void => {
    if (isCalm) {
      finish();
      return;
    }
    clearTimeout(endTimer);
    isDone = false;
    scene.play(startAt);
    endTimer = setTimeout(finish, startAt - performance.now() + beat.end);
  };
  /** The time of the page at which the first note is heard, or now when the sound card does not start. */
  const startSound = async (): Promise<number | null> => {
    const turn = plays;
    audio ??= new AudioContext({ latencyHint: 'interactive' });
    // The score takes up to 60 ms of work on a fast computer and far longer on a slow one. The clock of the sound
    // stands still for it, so neither the first note nor a frame of the scene comes late.
    await audio.suspend();
    if (turn !== plays) return null;
    const pausedAt = audio.currentTime;
    const startsAt = pausedAt + SOUND_LEAD_MS / 1000;
    sound = engineSound(audio, beat, options.soundVolume ** 2, audio.destination);
    sound.start(startsAt);
    soundButton.lastElementChild?.replaceChildren('Mute');
    audio.resume().catch(() => undefined);
    // Chrome knows neither when the clock starts nor the way to the ear, more than 200 ms with wireless headphones,
    // before the first sample has gone out. A guess made earlier was more than 100 ms wrong.
    const givesUpAt = performance.now() + CLOCK_WAIT_MS;
    let heard = audio.getOutputTimestamp();
    while ((heard.contextTime ?? 0) <= pausedAt && performance.now() < givesUpAt) {
      await new Promise(requestAnimationFrame);
      if (turn !== plays) return null;
      heard = audio.getOutputTimestamp();
    }
    const { contextTime = 0, performanceTime = 0 } = heard;
    if (contextTime <= pausedAt) {
      // In step or not at all. The person can press again.
      hush(0);
      return performance.now();
    }
    return performanceTime + (startsAt - contextTime) * 1000;
  };
  const play = async (withSound: boolean): Promise<void> => {
    hush(60);
    plays++;
    const now = Math.max(Number(document.timeline.currentTime), performance.now());
    if (!withSound) {
      showFrom(now);
      return;
    }
    clearTimeout(endTimer);
    if (!isCalm) {
      isDone = false;
      scene.seek(0);
    }
    const startAt = await startSound();
    if (startAt !== null) showFrom(startAt);
  };
  /** On the window, before every listener of the page: the search and the site must not hear a key, nor the page scroll. */
  const onKey = (event: KeyboardEvent): void => {
    if (isSharing) return;
    event.stopImmediatePropagation();
    root.classList.add('keys');
    showButtons();
    if (event.key === 'Escape') {
      event.preventDefault();
      leave();
    } else if (SCROLL_KEYS.has(event.key)) event.preventDefault();
  };
  const onResize = (): void => {
    finish();
    scene.layout();
  };
  /** A tab in the background must not sound, and the picture does not run on without its sound. */
  const onTabHidden = (): void => {
    if (!document.hidden || !audio || isClosing) return;
    hush(200);
    finish();
  };
  const close = (): void => {
    if (isClosing) return;
    isClosing = true;
    stopWaitingForLoss();
    plays++;
    clearTimeout(endTimer);
    clearTimeout(quietTimer);
    hush(FADE_OUT_MS);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onTabHidden);
    window.removeEventListener('keydown', onKey, true);
    // Longer than the room of the sound rings.
    setTimeout(() => void audio?.close(), 4000);
    const fade = root.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: isCalm ? 0 : FADE_OUT_MS,
      fill: 'forwards',
    });
    void fade.finished.then(() => {
      dialog.close();
      dialog.remove();
      giveScrollbarRoomBack();
      options.onClose();
    });
  };
  /** The first press shows the finished picture, the next one goes back to the page. */
  const leave = (): void => {
    if (isDone) close();
    else {
      hush(400);
      finish();
    }
  };

  soundButton.addEventListener(
    'click',
    byUser((event) => {
      event.stopPropagation();
      const withSound = sound === null;
      options.onSoundChange(withSound);
      if (withSound) void play(true);
      else hush(200);
    }),
  );
  const openShare = async (): Promise<void> => {
    if (!share || isSharing) return;
    isSharing = true;
    hush(400);
    finish();
    // A window that cannot load leaves the scene as it is; the person can press again.
    await share().catch(() => undefined);
    isSharing = false;
    shareButton?.focus({ preventScroll: true });
    hideButtonsSoon();
  };
  shareButton?.addEventListener(
    'click',
    byUser((event) => {
      event.stopPropagation();
      void openShare();
    }),
  );
  // The share window needs the extension, and the notice that says so stands behind this scene.
  const stopWaitingForLoss = onExtensionGone(() => {
    if (!shareButton) return;
    const hadFocus = shadow.activeElement === shareButton;
    shareButton.remove();
    if (hadFocus) goOn.focus({ preventScroll: true });
  });
  root.addEventListener('click', byUser(leave));
  root.addEventListener('pointermove', showButtons);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    leave();
  });
  // The browser may close a dialog by itself on a second Esc.
  dialog.addEventListener('close', () => {
    if (!isClosing) close();
  });
  dialog.addEventListener(
    'wheel',
    (event) => {
      event.preventDefault();
    },
    { passive: false },
  );
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onTabHidden);
  window.addEventListener('keydown', onKey, true);

  const twoFrames = async (): Promise<void> => {
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  };
  const playAfterFirstPaint = async (): Promise<void> => {
    // Chrome prepares light, blur and symbols when it first draws them, which stops a slow computer for up to 600 ms.
    // So it draws them once too faint to see, and the clock starts after that.
    root.style.opacity = '0.004';
    scene.seek(isCalm ? beat.end : WARM_UP_AT_MS);
    await twoFrames();
    // Every press, key and start since then has counted up `plays`.
    if (plays === 0 && !isCalm) scene.seek(0);
    root.style.opacity = '';
    await twoFrames();
    if (plays === 0) await play(options.startsWithSound);
  };
  void playAfterFirstPaint();
}

/** The button on the person's own profile card. */
export function drawReplayButton(host: HTMLElement, promotion: Promotion, onPlay: () => void): void {
  const rank = momentRank(promotion.to);
  const button = gem('calm', rank, 'Relive your promotion', icon({ d: 'M4.8 3.2v9.6l8-4.8z', fill: 'currentColor' }));
  button.addEventListener('click', byUser(onPlay));
  const shadow = shadowIn(host);
  shadow.append(el('div', { class: pageTone() }, button));
  cutButton(button);
}
