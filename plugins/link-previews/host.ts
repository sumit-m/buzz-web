// `readPage` and `requestBytes` for upstream's link preview loader, answered
// by the folder server (server/files/preview.ts) through the broker, which
// signs each request as the member asking. The loader keeps its own checks:
// it follows each redirect itself and reads only images.
import type {
  HostByteRequest,
  HostByteResponse,
  HostPage,
} from "../../src/features/host/service";
import { previewable } from "../../src/bundled/link-previews/safety";
import { inCommunity } from "../../web/app/community";

const ROUTES = "/api/web/folder/preview";

async function post(route: string, body: unknown, timeoutMs: number) {
  const response = await fetch(inCommunity(`${ROUTES}/${route}`), {
    method: "POST",
    body: new Blob([JSON.stringify(body)]),
    signal: AbortSignal.timeout(timeoutMs + 5000),
  });
  if (!response.ok) throw new Error(`Link preview failed (${response.status})`);
  return response;
}

export const previewHost = {
  async readPage(
    url: string,
    options?: Readonly<{ timeoutMs?: number }>,
  ): Promise<HostPage> {
    const response = await post("page", { url }, options?.timeoutMs ?? 10_000);
    return (await response.json()) as HostPage;
  },
  async requestBytes(input: HostByteRequest): Promise<HostByteResponse> {
    const response = await post(
      "image",
      { url: input.url, maxBytes: input.maxBytes },
      input.timeoutMs ?? 8000,
    );
    const status = Number(response.headers.get("x-preview-status") ?? 0);
    const location = response.headers.get("x-preview-location");
    const type = response.headers.get("content-type");
    return {
      status,
      headers: {
        ...(location ? { location } : {}),
        ...(type ? { "content-type": type } : {}),
      },
      body: new Uint8Array(await response.arrayBuffer()),
    };
  },
};

/** A page's picture at full size, following each redirect the loader's way:
 * every hop must pass `previewable`. Null for anything but a picture. */
export async function readPicture(url: string): Promise<Blob | null> {
  let target = previewable(url);
  for (let hop = 0; target && hop <= 5; hop++) {
    const reply = await previewHost.requestBytes({
      url: target.href,
      maxBytes: 4_000_000,
      timeoutMs: 8000,
    });
    if (reply.status >= 300 && reply.status < 400) {
      const location = reply.headers.location;
      target = location ? previewable(new URL(location, target).href) : null;
      continue;
    }
    const type = reply.headers["content-type"];
    return reply.status === 200 && type && reply.body.byteLength
      ? new Blob([reply.body as BlobPart], { type })
      : null;
  }
  return null;
}
