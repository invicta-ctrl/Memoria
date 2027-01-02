import { Session, type ToWorker } from './session';

const session = new Session();
const port = self as unknown as { onmessage: (e: MessageEvent<ToWorker>) => void; postMessage: (m: unknown) => void };

// shortcut: the finished arrays are copied to the page rather than handed over, since the worker keeps them for the
// next read; hand them over and keep a copy only of positions if copying ever shows in a profile
port.onmessage = (e) => {
  const reply = session.handle(e.data);
  if (reply) port.postMessage(reply);
};
