import type * as SoundPlayer from './sound-player';
import type { SoundPreferences } from './sound-player';

const started: string[] = [];
let stopped = 0;

class FakeParam {
  value = 0;
  setValueAtTime(): this {
    return this;
  }
  linearRampToValueAtTime(): this {
    return this;
  }
  exponentialRampToValueAtTime(): this {
    return this;
  }
  cancelScheduledValues(): this {
    return this;
  }
}

class FakeNode {
  connect<T>(target: T): T {
    return target;
  }
  disconnect(): void {
    // Nothing to release in the fake.
  }
}

class FakeGain extends FakeNode {
  gain = new FakeParam();
}

class FakeSource extends FakeNode {
  onended: (() => void) | null = null;
  constructor(
    _context: unknown,
    readonly options: { type?: string } = {},
  ) {
    super();
  }
  start(): void {
    started.push(this.options.type ?? 'noise');
  }
  stop(): void {
    stopped++;
  }
}

class FakeOscillator extends FakeSource {
  frequency = new FakeParam();
}

class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  sampleRate = 8000;
  destination = new FakeNode();
  resume(): Promise<void> {
    return Promise.resolve();
  }
  suspend(): Promise<void> {
    return Promise.resolve();
  }
}

class FakeBuffer {
  private readonly data: Float32Array;
  constructor({ length }: { length: number }) {
    this.data = new Float32Array(length);
  }
  getChannelData(): Float32Array {
    return this.data;
  }
}

const ON: SoundPreferences = {
  enabled: true,
  volume: 0.5,
  pack: 'soft',
  groups: {
    verdicts: true,
    contest: true,
    actions: true,
    navigation: true,
    hover: false,
    voice: true,
    ambience: false,
  },
};

async function loadPlayer(): Promise<typeof SoundPlayer> {
  vi.resetModules();
  return import('./sound-player');
}

describe('sound player', () => {
  beforeEach(() => {
    started.length = 0;
    stopped = 0;
    vi.stubGlobal('AudioContext', FakeAudioContext);
    vi.stubGlobal('GainNode', FakeGain);
    vi.stubGlobal('DynamicsCompressorNode', FakeNode);
    vi.stubGlobal('BiquadFilterNode', FakeNode);
    vi.stubGlobal('OscillatorNode', FakeOscillator);
    vi.stubGlobal('AudioBufferSourceNode', FakeSource);
    vi.stubGlobal('AudioBuffer', FakeBuffer);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('plays nothing before the settings arrive', async () => {
    const { playSound } = await loadPlayer();
    playSound('verdict-accepted');
    expect(started).toEqual([]);
  });

  it('plays nothing when sound is off', async () => {
    const { playSound, previewSound, setSoundPreferences } = await loadPlayer();
    setSoundPreferences({ ...ON, enabled: false });
    playSound('verdict-accepted');
    playSound('copied');
    previewSound('glass', 'samples-passed');
    expect(started).toEqual([]);
  });

  it('plays every voice of the chosen pack when sound is on', async () => {
    const { playSound, setSoundPreferences } = await loadPlayer();
    setSoundPreferences(ON);
    playSound('verdict-accepted');
    expect(started).toHaveLength(8);
  });

  it('skips events whose group is switched off', async () => {
    const { playSound, setSoundPreferences } = await loadPlayer();
    setSoundPreferences(ON);
    playSound('hover');
    expect(started).toEqual([]);
    setSoundPreferences({ ...ON, groups: { ...ON.groups, hover: true } });
    playSound('hover');
    expect(started).toEqual(['sine']);
  });

  it('drops a repeat that comes too soon', async () => {
    const { playSound, setSoundPreferences } = await loadPlayer();
    // On a busy machine the real clock can pass the limit between two calls.
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    setSoundPreferences(ON);
    playSound('selection-moved');
    playSound('selection-moved');
    expect(started).toHaveLength(1);
    clock.mockReturnValue(2000);
    playSound('selection-moved');
    expect(started).toHaveLength(2);
    clock.mockRestore();
  });

  it('plays a preview button click even when sound is off', async () => {
    const { previewSound, setSoundPreferences } = await loadPlayer();
    setSoundPreferences({ ...ON, enabled: false });
    previewSound('arcade', 'item-chosen', true);
    expect(started).toEqual(['square', 'square']);
  });

  it('speaks a message only in a profile with a voice', async () => {
    const { playSound, setSoundPreferences } = await loadPlayer();
    setSoundPreferences(ON);
    playSound('message-spoken', { text: 'Password?' });
    expect(started).toEqual([]);
    setSoundPreferences({ ...ON, pack: 'retro' });
    playSound('message-spoken', { text: 'Password?' });
    expect(started).toEqual(['sawtooth', 'sawtooth', 'sawtooth', 'sawtooth']);
  });

  it('hums only while sound and its group are on and the tab is visible', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const { setSoundPreferences } = await loadPlayer();
    const humming = { ...ON, pack: 'retro', groups: { ...ON.groups, ambience: true } };
    setSoundPreferences({ ...humming, groups: ON.groups });
    expect(started).toEqual([]);
    setSoundPreferences(humming);
    expect(started).toEqual(['sine', 'sine', 'sine']);
    visibility.mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(stopped).toBe(3);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(started).toHaveLength(6);
    setSoundPreferences({ ...humming, enabled: false });
    expect(stopped).toBe(6);
    visibility.mockRestore();
  });
});
