// undici for the broker: the browser owns connection pooling, DNS and
// retries, so the agent is inert and fetch is the platform fetch.
export class Agent {
  compose() {
    return this;
  }

  close() {
    return Promise.resolve();
  }

  destroy() {
    return Promise.resolve();
  }
}

const passThrough = () => (dispatch: unknown) => dispatch;

export const interceptors = {
  dns: passThrough,
  retry: passThrough,
  redirect: passThrough,
};

type NodeReadable = AsyncIterable<Uint8Array> & { pipe: unknown };

const isNodeReadable = (body: unknown): body is NodeReadable =>
  !!body &&
  typeof body === "object" &&
  typeof (body as NodeReadable).pipe === "function" &&
  Symbol.asyncIterator in (body as object) &&
  !(body instanceof ReadableStream);

/** undici accepts Node streams as request bodies; browsers do not. */
async function platformBody(
  body: unknown,
): Promise<BodyInit | null | undefined> {
  if (!isNodeReadable(body)) return body as BodyInit | null | undefined;
  const parts: Uint8Array[] = [];
  for await (const part of body)
    parts.push(
      typeof part === "string" ? new TextEncoder().encode(part) : part,
    );
  return new Blob(parts);
}

export async function fetch(
  input: RequestInfo | URL,
  init: RequestInit & { dispatcher?: unknown; duplex?: string } = {},
) {
  const { dispatcher: _dispatcher, duplex: _duplex, body, ...rest } = init;
  return globalThis.fetch(input, { ...rest, body: await platformBody(body) });
}
