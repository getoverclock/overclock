/** What the sound follows: the times are in milliseconds from the start of the scene. */
export interface SceneBeat {
  /** 0 for Newbie to 10 for Tourist. */
  readonly level: number;
  readonly isPaper: boolean;
  /** The rating reaches the new rank. */
  readonly hit: number;
  /** How much slower a high rank opens after the hit. */
  readonly slow: number;
  readonly end: number;
  /** The rating climbs from the first time to the second. */
  readonly climb: readonly [from: number, to: number];
  readonly feathers: readonly { readonly at: number; readonly side: 1 | -1; readonly isLong: boolean }[];
  /** Metal that lands 150 ms after `at`. With a weight, 0 to 1, a heavier one is deeper, louder and longer. */
  readonly strikes: readonly { readonly at: number; readonly weight?: number }[];
}

export interface EngineSound {
  /** `at` is the time of the audio context at which the scene starts. */
  start(at: number): void;
  stop(fadeMs: number): void;
}

/** One number, the level, sets the character of every rank. */
export const engineCharacter = (level: number) => {
  const height = Math.max(0, level - 1) / 9;
  const mix = (low: number, high: number, power = 1): number => low + (high - low) * height ** power;
  return {
    height,
    /** From A2 for a low rank down to E1. */
    root: 110 * 2 ** (Math.round(-17 * height) / 12),
    weight: mix(0.5, 1, 0.7),
    roomSeconds: mix(0.9, 3, 1.2),
    bright: mix(5200, 11000, 0.6),
    /** A major third in the chord, gone after Expert. */
    warm: Math.max(0, 1 - height * 3),
    /** A minor second and a tritone, from Grandmaster on. */
    danger: Math.max(0, (height - 0.55) / 0.45),
    drive: mix(0.8, 2.6),
  };
};

/** One sine that fades, as numbers: when it starts, how loud on each side, and how fast it comes and goes. */
interface FadingSine {
  readonly at: number;
  readonly hertz: number;
  readonly toLeft: number;
  readonly toRight: number;
  readonly fadeS: number;
  readonly attackS: number;
}
type Frames = readonly (readonly [ms: number, value: number])[];

/**
 * The sound of the moment, an engine that climbs with the rating and lands with the title: Web Audio nodes only, no
 * files. The numbers are the owner's choice (decision D285), so change none without a new choice.
 */
export function engineSound(ctx: BaseAudioContext, beat: SceneBeat, volume: number, out: AudioNode): EngineSound {
  const { level, hit, slow, end, climb: climbTimes, feathers, strikes, isPaper } = beat;
  const character = engineCharacter(level);
  const { height, root, warm, danger } = character;
  // Metal stays where the small speaker of a laptop can play it.
  const metal = root < 62 ? root * 2 : root;
  const sources: AudioScheduledSourceNode[] = [];
  const master = new GainNode(ctx, { gain: 0 });
  let last: AudioScheduledSourceNode | null = null;

  const score = (startAt: number): void => {
    const at = (ms: number): number => startAt + ms / 1000;
    const after = (ms: number): number => hit + ms * slow;
    let seed = 7;
    const random = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const noise = (seconds: number, shape: (share: number) => number, channels: number): AudioBuffer => {
      const buffer = new AudioBuffer({
        length: Math.ceil(seconds * ctx.sampleRate),
        numberOfChannels: channels,
        sampleRate: ctx.sampleRate,
      });
      for (let channel = 0; channel < channels; channel++) {
        const data = buffer.getChannelData(channel);
        for (let i = 0; i < data.length; i++) data[i] = (random() * 2 - 1) * shape(i / data.length);
      }
      return buffer;
    };
    const hissBuffer = noise(1.7, () => 1, 1);

    // The way out: colour, a room and a soft ceiling.
    const gain = (value: number): GainNode => new GainNode(ctx, { gain: value });
    const filter = (type: BiquadFilterType, frequency: number, quality = 1): BiquadFilterNode =>
      new BiquadFilterNode(ctx, { type, frequency, Q: quality });
    const saturation = (size: number, shape: (x: number) => number, oversample: OverSampleType): WaveShaperNode =>
      new WaveShaperNode(ctx, {
        curve: Float32Array.from({ length: size }, (_, i) => shape((i - (size - 1) / 2) / ((size - 1) / 2))),
        oversample,
      });
    const bus = filter('highpass', 32, 0.5);
    bus
      .connect(new BiquadFilterNode(ctx, { type: 'highshelf', frequency: 6500, gain: -4 }))
      .connect(saturation(2049, (x) => Math.tanh(x * 1.6) / 1.6, '4x'))
      .connect(master);
    const room = new ConvolverNode(ctx, {
      buffer: noise(character.roomSeconds, (share) => (share < 0.004 ? 0 : Math.exp(-6.2 * share)), 2),
    });
    room
      .connect(filter('highpass', 130))
      .connect(filter('lowpass', character.bright * 0.6, 0.3))
      .connect(gain(0.5))
      .connect(bus);

    const line = (param: AudioParam, frames: Frames): void => {
      frames.forEach(([ms, value], i) => {
        if (i === 0) param.setValueAtTime(value, at(ms));
        else param.linearRampToValueAtTime(value, at(ms));
      });
    };
    const following = (frames: Frames): GainNode => {
      const node = gain(0);
      line(node.gain, frames);
      return node;
    };
    const struck = (ms: number, peak: number, decayMs: number, attackMs = 2): GainNode => {
      const node = gain(0);
      node.gain.setValueAtTime(0, at(ms));
      node.gain.linearRampToValueAtTime(peak, at(ms + attackMs));
      node.gain.setTargetAtTime(0, at(ms + attackMs), decayMs / 1000);
      return node;
    };
    let lastMs = 0;
    const play = <Source extends AudioScheduledSourceNode>(node: Source, from: number, to: number): Source => {
      if (node instanceof AudioBufferSourceNode) node.start(at(from), random());
      else node.start(at(from));
      node.stop(at(to));
      sources.push(node);
      if (to > lastMs) {
        lastMs = to;
        last = node;
      }
      return node;
    };
    /** Plays numbers that were worked out once, so a whole plate or a rain of grains costs one source. */
    const once = (buffer: AudioBuffer, ms: number): AudioBufferSourceNode => {
      const node = new AudioBufferSourceNode(ctx, { buffer });
      node.start(at(ms));
      sources.push(node);
      const to = ms + buffer.duration * 1000;
      if (to > lastMs) {
        lastMs = to;
        last = node;
      }
      return node;
    };
    const place = (node: AudioNode, pan = 0, dry = 1, wet = 0.3): void => {
      const placed = node.connect(new StereoPannerNode(ctx, { pan }));
      placed.connect(gain(dry)).connect(bus);
      if (wet) placed.connect(gain(wet)).connect(room);
    };
    const tone = (type: OscillatorType, frequency: number, from: number, to: number, detune = 0): OscillatorNode =>
      play(new OscillatorNode(ctx, { type, frequency, detune }), from, to);
    const hiss = (
      type: BiquadFilterType,
      frequency: number,
      quality: number,
      from: number,
      to: number,
    ): BiquadFilterNode => {
      const shaped = filter(type, frequency, quality);
      play(new AudioBufferSourceNode(ctx, { buffer: hissBuffer, loop: true }), from, to).connect(shaped);
      return shaped;
    };
    const overdriven = (drive: number): WaveShaperNode => saturation(1025, (x) => Math.tanh(x * drive * 2), '2x');

    /** Struck sheet steel: many partials that belong to no scale, so it never rings like a bell. */
    const steel = (
      ms: number,
      frequency: number,
      strength: number,
      decayMs: number,
      pan: number,
      wet = 0.35,
      partials = 8,
    ): void => {
      const sum = gain(strength);
      [1, 1.43, 1.91, 2.57, 3.19, 4.07, 5.13, 6.41].slice(0, partials).forEach((ratio, i) => {
        const ring = struck(ms, 1 / (1 + i * 0.55), decayMs / (1 + i * 0.42), 1.5);
        tone('sine', frequency * ratio * (1 + (random() - 0.5) * 0.012), ms, ms + decayMs * 7)
          .connect(ring)
          .connect(sum);
      });
      hiss('bandpass', Math.min(5200, frequency * 5), 0.8, ms, ms + 90)
        .connect(struck(ms, 1.1, 9, 0.6))
        .connect(sum);
      place(sum, pan, 1, wet);
    };
    /** The body of a hit: deep for headphones, with a middle voice for the speaker of a laptop. */
    const thump = (ms: number, strength: number, decayMs = 190): void => {
      const sum = overdriven(character.drive * 0.55);
      const deep = tone('sine', root * 2.6, ms, ms + decayMs * 8);
      line(deep.frequency, [
        [ms, root * 2.6],
        [ms + 26, root * 1.25],
        [ms + 90, root * (root < 60 ? 1 : 0.5)],
      ]);
      deep.connect(struck(ms, 0.75, decayMs)).connect(sum);
      for (const [ratio, peak, length] of [
        [2.02, 1.1, 0.5],
        [3.07, 1.05, 0.42],
        [5.3, 0.8, 0.3],
        [8.1, 0.3, 0.2],
      ] as const)
        tone('sine', Math.max(150, root * ratio), ms, ms + decayMs * 4)
          .connect(struck(ms, peak, decayMs * length, 1.5))
          .connect(sum);
      hiss('lowpass', 2600, 0.4, ms, ms + 260)
        .connect(struck(ms, 0.8, 30, 1))
        .connect(sum);
      place(sum.connect(gain(strength)), 0, 1, 0.3);
    };
    /** A feather that opens like a blade: it slides, then stops with a short edge. */
    const blade = (ms: number, place01: number, side: 1 | -1, isLong: boolean): void => {
      const strength = 0.13;
      const frequency =
        metal * (1 - height * 0.2) * (isLong ? 5.1 : 7.3) * (1 + place01 * 0.5) * (side > 0 ? 1.017 : 1);
      const stop = ms + 78;
      const slide = hiss('bandpass', 1500, 2.2, ms, ms + 170);
      line(slide.frequency, [
        [ms, 1300],
        [stop, 2900 + place01 * 1500],
        [ms + 170, 2300],
      ]);
      const loudness = following([
        [ms, 0],
        [stop - 8, strength * 1.5],
        [stop + 60, 0],
      ]);
      place(slide.connect(loudness), side * 0.6);
      steel(stop, frequency, strength * (0.42 + place01 * 0.16), 70, side * 0.55, 0.3, 7);
    };

    const fadingSines = (seconds: number, parts: readonly FadingSine[]): AudioBuffer => {
      const { sampleRate } = ctx;
      const buffer = new AudioBuffer({ length: Math.ceil(seconds * sampleRate), numberOfChannels: 2, sampleRate });
      const left = buffer.getChannelData(0);
      const right = buffer.getChannelData(1);
      for (const { at: startS, hertz, toLeft, toRight, fadeS, attackS } of parts) {
        if (hertz > sampleRate * 0.4) continue;
        // A turning pointer that gets shorter: two products per sample in place of a sine and an exponential.
        const angle = (2 * Math.PI * hertz) / sampleRate;
        const decay = Math.exp(-1 / (fadeS * sampleRate));
        const cos = Math.cos(angle) * decay;
        const sin = Math.sin(angle) * decay;
        const rise = 1 - Math.exp(-1 / (attackS * sampleRate));
        const first = Math.floor(startS * sampleRate);
        const end = Math.min(left.length, first + Math.ceil(fadeS * 7 * sampleRate));
        let x = 0;
        let y = 1;
        let loudness = 0;
        for (let i = first; i < end; i++) {
          loudness += (1 - loudness) * rise;
          left[i] = (left[i] ?? 0) + x * toLeft * loudness;
          right[i] = (right[i] ?? 0) + x * toRight * loudness;
          const next = x * cos + y * sin;
          y = y * cos - x * sin;
          x = next;
        }
      }
      return buffer;
    };
    /** A thick steel plate, struck off its centre and heard at two places. */
    const plate = (ms: number, frequency: number, strength: number, fadeS: number, wet: number): void => {
      const side = 1.37;
      const parts: FadingSine[] = [];
      for (let m = 1; m < 8; m++)
        for (let n = 1; n < 7; n++) {
          const ratio = (m * m + n * n * side * side) / (1 + side * side);
          const hertz = frequency * ratio * (1 + (random() - 0.5) * 0.006);
          if (hertz > character.bright) continue;
          const struckAt = (Math.sin(m * 0.97) * Math.sin(n * 1.21)) / ratio ** 0.32;
          parts.push({
            at: 0,
            hertz,
            toLeft: struckAt * Math.sin(m * 0.61) * Math.sin(n * 0.83),
            toRight: struckAt * Math.sin(m * 2.29) * Math.sin(n * 0.74),
            fadeS: fadeS / (1 + 0.32 * (ratio - 1) ** 0.75),
            attackS: 0.0008,
          });
        }
      const sum = parts.reduce((total, { toLeft, toRight }) => total + Math.abs(toLeft) + Math.abs(toRight), 0);
      const even = parts.map((part) => ({
        ...part,
        toLeft: (part.toLeft * 5) / sum,
        toRight: (part.toRight * 5) / sum,
      }));
      place(once(fadingSines(fadeS * 4, even), ms).connect(gain(strength)), 0, 1, wet);
    };
    /** Light in cut stone: many tiny grains without a tune, dense at first and rare at the end. */
    const crystal = (ms: number, lengthMs: number, strength: number, grains: number, from: number): void => {
      const parts = Array.from({ length: grains }, (_, i): FadingSine => {
        const share = (i + random()) / grains;
        const pan = random();
        const peak = (1 - share) ** 0.9 * (0.5 + random() * 0.5);
        return {
          at: (share ** 1.5 * lengthMs) / 1000,
          hertz: from * (character.bright / from) ** (random() ** 1.3 * 0.86),
          toLeft: peak * (1 - pan * 0.8),
          toRight: peak * (0.2 + pan * 0.8),
          fadeS: 0.05 + random() * 0.16,
          attackS: 0.004,
        };
      });
      place(once(fadingSines(lengthMs / 1000 + 1, parts), ms).connect(gain(strength)), 0, 0.7, 0.9);
    };
    const airBuffer = noise(1.3, () => 1, 2);
    /** Only the top of a noise, wide, so that the room feels open. */
    const air = (frames: Frames, from: number, to: number): void => {
      const loudness = following(frames);
      play(new AudioBufferSourceNode(ctx, { buffer: airBuffer, loop: true }), from, to)
        .connect(filter('highpass', 3600, 0.4))
        .connect(filter('lowpass', character.bright, 0.3))
        .connect(loudness);
      place(loudness, 0, 1, 0.5);
    };

    const [climbStart, climbEnd] = climbTimes;
    const land = after(1000);
    const easeInOut = (p: number): number => (p < 0.5 ? 4 * p ** 3 : 1 - (-2 * p + 2) ** 3 / 2);
    /** The pitch climbs on the same curve as the number, then strains a little until the hit. */
    const climb = (param: AudioParam, from: number, to: number): void => {
      const curve = Float32Array.from({ length: 160 }, (_, i) => {
        const ms = climbStart + (i / 159) * (hit - climbStart);
        const share = easeInOut(Math.min(1, (ms - climbStart) / (climbEnd - climbStart)));
        return from * (to / from) ** share * 1.06 ** Math.max(0, (ms - climbEnd) / (hit - climbEnd));
      });
      param.setValueCurveAtTime(curve, at(climbStart), (hit - climbStart) / 1000 - 0.001);
    };
    const swell = (strength: number, floor: number): GainNode =>
      following([
        [climbStart - 30, 0],
        [climbStart + 110, strength * floor],
        [climbStart + 330, strength * 0.2],
        [climbEnd, strength * 0.62],
        [climbEnd + 200, strength * 0.68],
        [hit - 6, strength * 0.92],
        [hit + 60, 0],
      ]);

    // The lights go out: the room closes.
    const hush = hiss('lowpass', 1400, 0.3, 0, 1300);
    line(hush.frequency, [
      [0, 700],
      [260, 1500],
      [1100, 130],
    ]);
    const hushLoudness = following([
      [0, 0],
      [240, 0.085],
      [700, 0.05],
      [1250, 0],
    ]);
    place(hush.connect(hushLoudness), 0, 1, 0.5);
    thump(560, 0.09, 150);
    // The light starts in the stone: a thin voice that comes closer.
    const glow = following([
      [1500, 0],
      [hit - 60, 0.055],
      [hit + 60, 0],
    ]);
    for (const [ratio, detune] of [
      [8, -5],
      [8, 6],
      [12, 3],
      [danger ? 11.31 : 18, 0],
    ] as const)
      tone('sine', root * ratio, 1500, hit + 80, detune).connect(glow);
    place(glow, 0, 1, 0.8);

    // Half steps of the firing rate make the beat of an engine, and fixed pipes colour it.
    const real = new Float32Array(41);
    const imag = new Float32Array(41);
    for (let i = 1; i < 41; i++) {
      const strength = (i % 2 ? 0.42 : 1) / i ** 0.28;
      real[i] = strength * Math.cos(i * i * 0.7);
      imag[i] = strength * Math.sin(i * i * 0.7);
    }
    const firing = new PeriodicWave(ctx, { real, imag });
    const motor = (
      from: number,
      to: number,
      loudness: GainNode,
      pitch: (param: AudioParam, multiple: number) => void,
    ): GainNode => {
      const engine = play(new OscillatorNode(ctx, { type: 'custom', periodicWave: firing }), from, to);
      pitch(engine.frequency, 1);
      const pipes = overdriven(0.6 + height * 0.6);
      for (const [frequency, strength, Q] of [
        [210, 1, 1.1],
        [520, 1, 1.3],
        [1250, 0.8, 1.4],
        [2700, 0.42, 1.5],
      ] as const)
        engine
          .connect(filter('bandpass', frequency * (1.12 - height * 0.3), Q))
          .connect(gain(strength))
          .connect(pipes);
      const puff = gain(0.1);
      const strokes = play(new OscillatorNode(ctx, { type: 'sawtooth' }), from, to);
      pitch(strokes.frequency, 2);
      strokes.connect(gain(0.1)).connect(puff.gain);
      hiss('bandpass', 1400, 0.4, from, to).connect(puff).connect(pipes);
      pipes.connect(loudness);
      return loudness;
    };
    const idleRate = root * 0.42;
    const rev = swell(0.36, 0.05);
    motor(climbStart, hit + 60, rev, (param, multiple) => {
      climb(param, idleRate * multiple, root * multiple);
    });
    const shake = following([
      [climbEnd, 0],
      [climbEnd + 120, 0.05],
    ]);
    tone('sine', 11, climbEnd, hit).connect(shake).connect(rev.gain);
    place(rev);
    const deepClimb = tone('sine', idleRate, climbStart, hit + 60);
    climb(deepClimb.frequency, idleRate * 2, root * 2);
    place(deepClimb.connect(swell(0.2, 0.2)), 0, 1, 0);
    thump(hit, 0.8 * character.weight + 0.16, 170);
    steel(hit, metal * 4.3, 0.16, 150, 0, 0.5);
    // The belly: under the count, the held picture and the title it never leaves.
    const belly = following([
      [climbStart - 30, 0],
      [climbStart + 200, 0.042],
      [climbEnd, 0.055],
      [hit - 6, 0.062],
      [hit + 30, 0.12],
      [hit + 420, 0.11],
      [land, 0.115],
      [land + 700, 0.09],
      [end - 200, 0.06],
      [end + 650, 0],
    ]);
    const roll = tone('sine', 7.5, climbStart - 30, end + 660);
    line(roll.frequency, [
      [climbStart, 7.5],
      [climbEnd, 15],
      [hit, 16],
      [hit + 500, 9],
      [end, 6],
    ]);
    const depth = gain(1);
    roll.connect(gain(0.22)).connect(depth.gain);
    for (const [ratio, strength, detune] of [
      [1, 1, 0],
      [1.5, 0.45, 4],
      [2, 0.3, -5],
    ] as const)
      tone('sine', (70 - height * 14) * ratio, climbStart - 30, end + 660, detune)
        .connect(gain(strength))
        .connect(depth);
    hiss('lowpass', 110, 0.6, climbStart - 30, end + 660)
      .connect(gain(1.6))
      .connect(depth);
    place(depth.connect(belly), 0, 1, 0);
    // The hit gets a floor that sinks, a plate that is struck and a breath of air.
    const floor = tone('sine', 66, hit, hit + 1300);
    line(floor.frequency, [
      [hit, 60],
      [hit + 200, 42 - height * 5],
    ]);
    place(floor.connect(struck(hit, 0.3 * character.weight, 260, 3)), 0, 1, 0);
    plate(hit, metal * 2.05, 0.3 + 0.16 * height, 0.34 + 0.3 * height, 0.5);
    air(
      [
        [climbStart + 500, 0],
        [climbEnd, 0.006],
        [hit - 8, 0.016],
        [hit + 3, 0.15],
        [hit + 60, 0.055],
        [hit + 420, 0.024],
        [land - 60, 0.012],
        [land + 8, 0.04],
        [land + 240, 0.018],
        [end - 100, 0.006],
        [end + 600, 0],
      ],
      climbStart + 500,
      end + 600,
    );
    crystal(hit + 40, land - hit + 200, 0.05, 26 + level * 2, 1900);
    crystal(land + 20, end - land + 200, 0.034, 20 + level * 2, 1050);
    plate(land, metal * 1.55, 0.17 + 0.08 * height, 0.4 + 0.3 * height, 0.55);
    // The exhaust: small explosions in the pipe.
    let popAt = hit + 70;
    let popStrength = 0.34;
    for (let i = 0; i < 5 + level; i++) {
      const pop = struck(popAt, popStrength, 7, 0.6);
      hiss('bandpass', 420 + random() * 900, 0.8, popAt, popAt + 70).connect(pop);
      tone('sine', 210 + random() * 120, popAt, popAt + 90)
        .connect(struck(popAt, popStrength * 0.6, 12, 0.8))
        .connect(pop);
      place(pop, random() * 0.7 - 0.35, 1.5, 0.4);
      popAt += (24 + random() * 26) * (1.12 + i * 0.12);
      popStrength *= 0.8;
    }
    // The rev is held and goes behind a door. The idle is already there and breathes under the title.
    const held = following([
      [hit, 0],
      [hit + 40, 0.26],
      [hit + 260, 0.2],
      [hit + 520, 0.13],
      [hit + 860, 0],
    ]);
    motor(hit, hit + 880, held, (param, multiple) => {
      param.setValueAtTime(root * 1.06 * multiple, at(hit));
    });
    const door = filter('lowpass', 2400, 0.4);
    line(door.frequency, [
      [hit, 2600],
      [hit + 260, 1000],
    ]);
    place(held.connect(door));
    const idle = following([
      [hit + 60, 0],
      [hit + 300, 0.2],
      [land - 120, 0.23],
      [land + 200, 0.29],
      [end - 300, 0.08],
      [end + 100, 0.03],
      [end + 700, 0],
    ]);
    // An even beat sounds like a machine tone, and a slower one like a motorboat.
    const idleBeat = Math.max(22, root * 0.21);
    const uneven = Array.from({ length: 34 }, () => 1 + (random() - 0.5) * 0.045);
    motor(hit + 60, end + 720, idle, (param, multiple) => {
      line(
        param,
        uneven.map((share, i) => [hit + 60 + i * 130, idleBeat * multiple * share] as const),
      );
    });
    place(idle.connect(filter('lowpass', 1100, 0.4)), 0, 1, 0.25);
    feathers.forEach(({ at: ms, side, isLong }, i) => {
      blade(ms, Math.floor(i / 2) / Math.max(1, feathers.length / 2), side, isLong);
    });
    for (const { at: ms, weight } of strikes) {
      const by = (light: number, heavy: number): number =>
        weight === undefined ? 1 : light + (heavy - light) * weight;
      steel(ms + 150, metal * 3.7 * by(1.12, 0.66), 0.12 * by(0.6, 1.5), 170 * by(0.6, 1.5), 0);
    }
    thump(land, 0.36 * character.weight + 0.08, 260);
    steel(land, metal * 3.1, 0.09, 230, 0, 0.5);

    // The held voice under the title.
    const padStart = after(720);
    const padPeak = land + 90;
    const padEnd = end + 500;
    const padTone = filter('lowpass', 200, 0.6);
    line(padTone.frequency, [
      [padStart, 260],
      [padPeak, 1000],
      [padEnd, 320],
    ]);
    const pad = following([
      [padStart, 0],
      [padPeak, 0.1],
      [padPeak + (padEnd - padPeak) * 0.45, 0.05],
      [padEnd, 0],
    ]);
    const chord: readonly (readonly [ratio: number, strength: number])[] = [
      [1, 1],
      [1.5, 1],
      [2, 1],
      [3, 1],
      ...(warm ? ([[2.5, warm * 0.6]] as const) : []),
      ...(danger
        ? ([
            [2.119, danger * 0.75],
            [2.828, danger * 0.75],
          ] as const)
        : ([[2.25, 1]] as const)),
    ];
    for (const [ratio, strength] of chord)
      for (const detune of [-7, 6]) {
        const frequency = metal * ratio;
        tone('sawtooth', frequency * (frequency < 100 ? 2 : 1), padStart, padEnd + 40, detune)
          .connect(gain(strength / (1 + ratio * 0.45)))
          .connect(new StereoPannerNode(ctx, { pan: detune / 11 }))
          .connect(padTone);
      }
    padTone.connect(pad);
    pad.connect(bus);
    pad.connect(gain(0.4)).connect(room);

    if (isPaper) {
      const flood = hiss('lowpass', 500, 0.4, hit - 30, after(2650));
      line(flood.frequency, [
        [hit - 30, 300],
        [hit + 850, 1700],
        [after(1200), 900],
        [after(2650), 260],
      ]);
      const loudness = following([
        [hit - 30, 0],
        [hit + 400, 0.1],
        [hit + 850, 0.03],
        [after(1700), 0.05],
        [after(2650), 0],
      ]);
      place(flood.connect(loudness));
    }
    // Last, because it draws random numbers, and an earlier place would change the noise of everything after it.
    for (const { at: ms, weight } of strikes)
      if (weight) thump(ms + 150, 0.42 * weight ** 1.6 * character.weight, 60 + 70 * weight);
  };

  return {
    start(startAt) {
      // A long output delay on a fresh context gives a time below zero, which the browser refuses.
      const from = Math.max(0, startAt);
      master.gain.setValueAtTime(0.72 * (1 - 0.2 * height) * volume, from);
      master.connect(out);
      score(from);
      last?.addEventListener('ended', () =>
        setTimeout(() => {
          master.disconnect();
        }, character.roomSeconds * 1000),
      );
    },
    stop(fadeMs) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setTargetAtTime(0, now, fadeMs / 4000);
      for (const source of sources) source.stop(now + fadeMs / 1000 + 0.05);
      setTimeout(() => {
        master.disconnect();
      }, fadeMs + 100);
    },
  };
}
