// node:stream for the broker: readable-stream, plus Readable.fromWeb, which
// readable-stream declares but leaves to platform adapters it does not ship.
import * as streams from "readable-stream";

const { Readable, Writable, Duplex, Transform, PassThrough } = streams;

async function* chunks(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      yield value;
    }
  } finally {
    reader.releaseLock();
  }
}

(Readable as unknown as { fromWeb: unknown }).fromWeb = (
  stream: ReadableStream<Uint8Array>,
  options?: object,
) => Readable.from(chunks(stream), { objectMode: false, ...options });

export { Readable, Writable, Duplex, Transform, PassThrough };
export default streams;
