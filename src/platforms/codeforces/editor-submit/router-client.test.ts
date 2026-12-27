import { connectToRouter, MAX_FRAME_CHARS, type RouterClient } from './router-client';

class FakeSocket extends EventTarget {
  static last: FakeSocket;
  readonly sent: string[] = [];
  isClosed = false;

  constructor(readonly url: string) {
    super();
    FakeSocket.last = this;
  }

  send(frame: string): void {
    this.sent.push(frame);
  }

  close(): void {
    this.isClosed = true;
  }

  receive(data: unknown): void {
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
}

const HANDSHAKE = '0{"sid":"a","upgrades":[],"pingInterval":25000,"pingTimeout":20000,"maxPayload":1000000}';

describe('the connection to the router', () => {
  const events = { onOpen: vi.fn(), onStatus: vi.fn(), onSubmitRequest: vi.fn(), onEnd: vi.fn() };
  let client: RouterClient;
  let socket: FakeSocket;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    vi.stubGlobal('WebSocket', FakeSocket);
    client = connectToRouter(27121, events);
    socket = FakeSocket.last;
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const accept = (): void => {
    socket.receive(HANDSHAKE);
    socket.receive('40{"sid":"b"}');
  };

  it('goes to a number address of this computer and says nothing but the handshake and answers to pings', () => {
    expect(socket.url).toBe('ws://127.0.0.1:27121/ws/?EIO=4&transport=websocket&type=browser');
    accept();
    socket.receive('2');
    expect(socket.sent).toEqual(['40', '3']);
    expect(events.onOpen).toHaveBeenCalledTimes(1);
  });

  it('asks for the submissions only when told to, and only once accepted', () => {
    client.takeSubmissions();
    expect(socket.sent).toEqual([]);
    accept();
    client.takeSubmissions();
    expect(socket.sent.at(-1)).toBe('42["setActive"]');
  });

  it('hands over the status and the submissions, and ignores every other event', () => {
    accept();
    socket.receive('42["status",{"isActive":false}]');
    socket.receive('42["status",{"isActive":"yes"}]');
    socket.receive('42["submitRequest",{"url":"u","sourceCode":"c"}]');
    socket.receive('427["submitRequest",null]');
    socket.receive('42["other",1]');
    expect(events.onStatus.mock.calls).toEqual([[false]]);
    expect(events.onSubmitRequest.mock.calls).toEqual([[{ url: 'u', sourceCode: 'c' }], [null]]);
    expect(events.onEnd).not.toHaveBeenCalled();
  });

  it('takes no event before the connection is accepted', () => {
    socket.receive(HANDSHAKE);
    socket.receive('42["submitRequest",{}]');
    expect(events.onSubmitRequest).not.toHaveBeenCalled();
  });

  it.each([
    ['text of another program', 'HTTP/1.1 400'],
    ['a broken handshake', '0{'],
    ['a broken event', '42{'],
    ['an event that is no list', '42null'],
    ['a frame over the limit', 'x'.repeat(MAX_FRAME_CHARS + 1)],
    ['a binary frame', new ArrayBuffer(4)],
    ['the end of the session', '41'],
    ['a refusal', '44{"message":"no"}'],
    ['the end of the transport', '1'],
  ])('ends once on %s', (_what, frame) => {
    if (typeof frame === 'string' && /^4[12]/.test(frame)) accept();
    socket.receive(frame);
    if (frame === 'HTTP/1.1 400') {
      // Unknown packet types are ignored, and the connection limit ends what never becomes a session.
      vi.advanceTimersByTime(10_000);
    }
    socket.dispatchEvent(new Event('close'));
    expect(events.onEnd).toHaveBeenCalledTimes(1);
    expect(socket.isClosed).toBe(true);
  });

  it('ends after a silence longer than the protocol allows, and not while pings come', () => {
    accept();
    vi.advanceTimersByTime(25_000);
    socket.receive('2');
    vi.advanceTimersByTime(44_000);
    expect(events.onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1_000);
    expect(events.onEnd).toHaveBeenCalledTimes(1);
  });

  it('does not wait longer when a handshake asks for it', () => {
    socket.receive('0{"pingInterval":9000000,"pingTimeout":1}');
    socket.receive('40');
    vi.advanceTimersByTime(45_000);
    expect(events.onEnd).toHaveBeenCalledTimes(1);
  });

  it('ends quietly on close()', () => {
    accept();
    client.close();
    socket.dispatchEvent(new Event('close'));
    socket.receive('42["submitRequest",{}]');
    expect(events.onEnd).not.toHaveBeenCalled();
    expect(events.onSubmitRequest).not.toHaveBeenCalled();
  });
});
