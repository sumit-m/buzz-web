// The page's end of the broker worker: calls with a deadline, and ports the
// service worker gets to it.
import type { Call, Command, Reply } from "./protocol.ts";

const CALL_TIMEOUT_MS = 30_000;

class BrokerUnavailable extends Error {}

export function connectBroker() {
  const worker = new SharedWorker(new URL("./worker.ts", import.meta.url), {
    type: "module",
    name: "buzz-broker",
  });
  let serial = 0;
  const waiting = new Map<number, (reply: Reply) => void>();
  let broken: string | undefined;
  worker.onerror = () => {
    broken =
      "Unable to start Buzz. Reload the page. If it keeps failing, check the browser console.";
    for (const done of waiting.values())
      done({ id: 0, ok: false, error: broken });
    waiting.clear();
  };
  worker.port.onmessage = ({ data }: MessageEvent<Reply>) => {
    waiting.get(data.id)?.(data);
    waiting.delete(data.id);
  };
  worker.port.start();
  const call = <T>(command: Command, transfer: Transferable[] = []) =>
    new Promise<T>((resolve, reject) => {
      if (broken) return reject(new BrokerUnavailable(broken));
      const id = ++serial;
      const timer = setTimeout(() => {
        waiting.delete(id);
        reject(
          new BrokerUnavailable(
            "Unable to get an answer from Buzz. Reload the page.",
          ),
        );
      }, CALL_TIMEOUT_MS);
      waiting.set(id, (reply) => {
        clearTimeout(timer);
        reply.ok ? resolve(reply.value as T) : reject(new Error(reply.error));
      });
      worker.port.postMessage({ id, ...command } satisfies Call, transfer);
    });
  const attach = (port: MessagePort) =>
    worker.port.postMessage({ type: "attach", port }, [port]);
  return { call, attach };
}

export type Broker = ReturnType<typeof connectBroker>;
