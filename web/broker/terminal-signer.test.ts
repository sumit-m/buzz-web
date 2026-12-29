import { generateSecretKey, getPublicKey, verifyEvent } from "nostr-tools";
import { expect, it } from "vitest";
import { useKey } from "./terminal-signer";

const key = generateSecretKey();
const community = {
  origin: "https://community.example",
  socket: "wss://community.example",
};
const sign = (event: object) =>
  useKey({ community, key }, "sign_event", [
    JSON.stringify({ tags: [], content: "", created_at: 1, ...event }),
  ]);
const refused = { signed: { what: "refused" }, answer: { error: "denied" } };

it("signs the command's events and its sign-ins to this community only", () => {
  const message = sign({ kind: 9, content: "hi" });
  expect(message.signed).toEqual({ what: "event", kind: 9 });
  const event = JSON.parse((message.answer as { result: string }).result);
  expect(verifyEvent(event)).toBe(true);
  expect(event.pubkey).toBe(getPublicKey(key));

  for (const [kind, name, ours, other] of [
    [27235, "u", "https://community.example/query", "https://evil.example/q"],
    [22242, "relay", "wss://community.example", "wss://community.example.evil"],
    [24242, "server", "community.example", "evil.example"],
  ] as const) {
    expect(sign({ kind, tags: [[name, ours]] }).signed).toEqual({
      what: "sign-in",
    });
    expect(sign({ kind, tags: [[name, other]] })).toMatchObject(refused);
    expect(sign({ kind })).toMatchObject(refused);
  }
});

it("refuses to sign as someone else, and what isn't a request", () => {
  expect(
    sign({ kind: 9, pubkey: getPublicKey(generateSecretKey()) }),
  ).toMatchObject(refused);
  expect(useKey({ community, key }, "reveal_key", [])).toMatchObject({
    signed: { what: "refused" },
  });
  expect(useKey({ community, key }, "sign_event", ["{"]).answer).toEqual({
    error: "invalid_request",
  });
});

it("reads back what it encrypted to the viewer", () => {
  const me = getPublicKey(key);
  const sealed = useKey({ community, key }, "nip44_encrypt", [me, "secret"]);
  const { result } = sealed.answer as { result: string };
  expect(result).not.toContain("secret");
  expect(
    useKey({ community, key }, "nip44_decrypt", [me, result]).answer,
  ).toEqual({ result: "secret" });
});
