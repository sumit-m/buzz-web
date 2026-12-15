// A repository watch whose subscription the relay closes is asked again on
// its own, later each time, and the page is told to read again once the
// relay takes it. The socket is a stand-in that records what is sent.
import { generateSecretKey } from "nostr-tools";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { configureRelaySocket, watchRepository } from "./relay-socket.ts";

class FakeSocket {
  static last: FakeSocket | undefined;
  sent: unknown[][] = [];
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(readonly url: string) {
    FakeSocket.last = this;
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {}
  receive(message: unknown[]) {
    this.onmessage?.({ data: JSON.stringify(message) });
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("WebSocket", FakeSocket);
  const key = generateSecretKey();
  configureRelaySocket(() => key.slice());
});

afterEach(() => {
  configureRelaySocket(undefined);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("asks again for a subscription the relay closed, then says to read again", async () => {
  const reader = watchRepository("wss://relay.example", "art").getReader();
  const decoder = new TextDecoder();
  const line = async () => decoder.decode((await reader.read()).value).trim();
  expect(await line()).toBe("ready");
  const socket = FakeSocket.last as FakeSocket;
  socket.receive(["AUTH", "challenge"]);
  const auth = socket.sent.find(([type]) => type === "AUTH")?.[1] as {
    id: string;
  };
  socket.receive(["OK", auth.id, true, ""]);
  const requests = () => socket.sent.filter(([type]) => type === "REQ");
  expect(requests()).toHaveLength(1);
  const id = requests()[0]?.[1];

  socket.receive(["CLOSED", id, "restricted: try later"]);
  await vi.advanceTimersByTimeAsync(1_000);
  expect(requests()).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(requests()).toHaveLength(2);

  socket.receive(["EOSE", id]);
  expect(await line()).toBe("reconnect");
  await reader.cancel();
});
