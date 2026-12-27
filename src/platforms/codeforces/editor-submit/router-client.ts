/**
 * The connection to the cph-ng router: the client side of the Socket.IO 4 protocol over one WebSocket, as far as two
 * events need it. Written from the public protocol documentation
 * (https://socket.io/docs/v4/engine-io-protocol/, https://socket.io/docs/v4/socket-io-protocol/).
 *
 * Anything can answer on that port, so every frame is untrusted. Overclock tells the other side nothing but the
 * handshake, the answer to a ping and `setActive`.
 */

/** The largest code is 64 KB; as JSON it can take a few times that. */
export const MAX_FRAME_CHARS = 256 * 1024;
const CONNECT_LIMIT_MS = 10_000;
/** The protocol's default: a ping every 25 s and 20 s of patience. A handshake may ask for less, never for more. */
const MAX_SILENCE_MS = 45_000;
const MIN_SILENCE_MS = 5_000;

/** Engine.IO packet types; a Socket.IO packet stands inside a message. */
const [OPEN, CLOSE, PING, PONG, MESSAGE] = ['0', '1', '2', '3', '4'] as const;
/** Socket.IO packet types. */
const [CONNECT, DISCONNECT, EVENT, CONNECT_ERROR] = ['0', '1', '2', '4'] as const;

export interface RouterEvents {
  /** The router accepted the connection. */
  readonly onOpen: () => void;
  /** `isActive`: the router sends the next submission to this browser and not to another one. */
  readonly onStatus: (isActive: boolean) => void;
  /** A submission from the editor, not checked in any way. */
  readonly onSubmitRequest: (request: unknown) => void;
  /** Called once, for every end but `close()`. */
  readonly onEnd: () => void;
}

export interface RouterClient {
  /** Asks the router to send the submissions to this browser. */
  readonly takeSubmissions: () => void;
  readonly close: () => void;
}

/** The silence after which a connection counts as dead, from the handshake's own times. */
function allowedSilence(handshake: unknown): number {
  const { pingInterval, pingTimeout } = handshake as { pingInterval?: unknown; pingTimeout?: unknown };
  const asked = Number(pingInterval) + Number(pingTimeout);
  return Number.isFinite(asked) ? Math.min(MAX_SILENCE_MS, Math.max(MIN_SILENCE_MS, asked)) : MAX_SILENCE_MS;
}

/** Connects to the router on `port` of this computer. The address is a number, so no name lookup can lead elsewhere. */
export function connectToRouter(port: number, events: RouterEvents): RouterClient {
  const socket = new WebSocket(`ws://127.0.0.1:${String(port)}/ws/?EIO=4&transport=websocket&type=browser`);
  let ended = false;
  let accepted = false;
  let silence = MAX_SILENCE_MS;
  let deadline: ReturnType<typeof setTimeout> | undefined;

  const end = (tell: boolean): void => {
    if (ended) return;
    ended = true;
    clearTimeout(deadline);
    socket.close();
    if (tell) events.onEnd();
  };
  const endAfter = (ms: number): void => {
    clearTimeout(deadline);
    deadline = setTimeout(() => {
      end(true);
    }, ms);
  };

  const readEvent = (packet: string): void => {
    // An event can carry the number of an acknowledgement in front of its list. Overclock acknowledges nothing.
    const [name, detail] = JSON.parse(packet.replace(/^\d+/, '')) as [unknown, unknown];
    if (name === 'status') {
      const isActive = (detail as { isActive?: unknown } | null)?.isActive;
      if (typeof isActive === 'boolean') events.onStatus(isActive);
    } else if (name === 'submitRequest') events.onSubmitRequest(detail);
  };

  const readMessage = (packet: string): void => {
    const body = packet.slice(1);
    switch (packet[0]) {
      case CONNECT:
        if (accepted) return;
        accepted = true;
        endAfter(silence);
        events.onOpen();
        return;
      case EVENT:
        if (accepted) readEvent(body);
        return;
      case DISCONNECT:
      case CONNECT_ERROR:
        end(true);
    }
  };

  const readFrame = (frame: string): void => {
    const body = frame.slice(1);
    switch (frame[0]) {
      case OPEN:
        silence = allowedSilence(JSON.parse(body));
        socket.send(`${MESSAGE}${CONNECT}`);
        return;
      case PING:
        socket.send(PONG);
        if (accepted) endAfter(silence);
        return;
      case MESSAGE:
        readMessage(body);
        return;
      case CLOSE:
        end(true);
    }
  };

  endAfter(CONNECT_LIMIT_MS);
  socket.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
    if (ended) return;
    if (typeof data !== 'string' || data.length > MAX_FRAME_CHARS) {
      end(true);
      return;
    }
    try {
      readFrame(data);
    } catch {
      // Not the protocol: another program uses this port.
      end(true);
    }
  });
  socket.addEventListener('close', () => {
    end(true);
  });
  return {
    takeSubmissions: () => {
      if (accepted && !ended) socket.send(`${MESSAGE}${EVENT}["setActive"]`);
    },
    close: () => {
      end(false);
    },
  };
}
