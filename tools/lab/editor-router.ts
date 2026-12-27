/**
 * Stands in for the router of cph-ng, so a check meets the real wire format of Socket.IO and no real editor. It listens
 * on a free port of 127.0.0.1 only and ends with the check. Like the real one it sends each submission to one active
 * browser, the first that connects until another one sends `setActive`.
 */
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Server, type Socket } from 'socket.io';

export interface EditorRouter {
  readonly port: number;
  /** The origins of the browsers that are connected now. */
  readonly browsers: () => string[];
  /** Every event a browser sent, by name. */
  readonly heard: readonly string[];
  /** Sends a submission as the editor does. Any value, so a check can send a broken one. */
  readonly submit: (message: unknown) => void;
  readonly close: () => Promise<void>;
}

export async function startEditorRouter(): Promise<EditorRouter> {
  const http = createServer();
  const io = new Server(http, { path: '/ws', cors: { origin: '*' } });
  const browsers: Socket[] = [];
  const heard: string[] = [];
  let active: Socket | undefined;
  const tellStatus = (): void => {
    for (const browser of browsers) browser.emit('status', { isActive: browser === active });
  };
  io.on('connection', (socket) => {
    if (socket.handshake.query.type !== 'browser') return;
    browsers.push(socket);
    active ??= socket;
    socket.onAny((name: string) => {
      heard.push(name);
      if (name === 'setActive') active = socket;
      tellStatus();
    });
    socket.on('disconnect', () => {
      browsers.splice(browsers.indexOf(socket), 1);
      if (active === socket) active = browsers[0];
      tellStatus();
    });
    tellStatus();
  });
  await new Promise<void>((resolve) => http.listen(0, '127.0.0.1', resolve));
  return {
    port: (http.address() as AddressInfo).port,
    browsers: () => browsers.map((socket) => socket.handshake.headers.origin ?? ''),
    heard,
    submit: (message) => active?.emit('submitRequest', message),
    close: () => io.close(),
  };
}
