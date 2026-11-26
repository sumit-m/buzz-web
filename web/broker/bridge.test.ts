import { describe, expect, test } from "vitest";
import "./shims/globals.ts";
import { serve, type BrokerRequest } from "./bridge.ts";

const request = (overrides: Partial<BrokerRequest> = {}): BrokerRequest => ({
  method: "GET",
  url: "/api/relay/identity",
  headers: {},
  body: null,
  ...overrides,
});

const text = (stream: ReadableStream<Uint8Array> | null) =>
  new Response(stream).text();

describe("broker bridge", () => {
  test("answers with the status, headers and body the middleware writes", async () => {
    const response = await serve((_req, res) => {
      res.writeHead(201, {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      res.end(JSON.stringify({ viewer: "abc" }));
    }, request());
    expect(response.status).toBe(201);
    expect(response.headers).toEqual(
      expect.arrayContaining([
        ["content-type", "application/json"],
        ["cache-control", "no-store"],
      ]),
    );
    expect(JSON.parse(await text(response.body))).toEqual({ viewer: "abc" });
  });

  test("gives the middleware the request body as a Node stream, from a same-origin loopback page", async () => {
    let seen: Record<string, string> = {};
    const response = await serve(
      async (req, res) => {
        seen = req.headers;
        req.setEncoding("utf8");
        let body = "";
        for await (const part of req) body += part;
        res.writeHead(200, { "Content-Type": "text/plain" });
        res.end(body.toUpperCase());
      },
      request({
        method: "POST",
        url: "/api/relay/x/query",
        headers: { "Content-Type": "application/json" },
        body: new Blob(['{"a":1}']).stream(),
      }),
    );
    expect(await text(response.body)).toBe('{"A":1}');
    expect(seen.origin).toBe(`http://${seen.host}`);
    expect(seen["sec-fetch-site"]).toBe("same-origin");
  });

  test("streams writes as they happen and tells the middleware when the reader goes away", async () => {
    let closed = false;
    const response = await serve(
      (_req, res) => {
        res.writeHead(200, { "Content-Type": "text/event-stream" });
        res.write("data: 1\n\n");
        res.once("close", () => (closed = true));
      },
      request({ url: "/api/relay/x/stream" }),
    );
    const reader = (response.body as ReadableStream<Uint8Array>).getReader();
    expect(new TextDecoder().decode((await reader.read()).value)).toBe(
      "data: 1\n\n",
    );
    await reader.cancel();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(closed).toBe(true);
  });

  test("answers 404 for routes the broker does not own", async () => {
    const response = await serve(
      (_req, _res, next) => next(),
      request({ url: "/elsewhere" }),
    );
    expect(response.status).toBe(404);
  });
});
