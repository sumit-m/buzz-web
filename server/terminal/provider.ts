// The command's credential provider (buzz, docs/local-credential-provider.md):
// it holds no key. Each signature the command wants is passed to `ask`, the
// person's browser, which has the key and decides.
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";

export type Answer = { result: string } | { error: string; message?: string };

const METHODS = [
  "get_public_key",
  "sign_event",
  "nip44_encrypt",
  "nip44_decrypt",
  "describe",
  "auth_tag",
];
const ASKED = new Set(["sign_event", "nip44_encrypt", "nip44_decrypt"]);

export async function startProvider(
  { viewer, relay }: { viewer: string; relay: string },
  ask: (method: string, params: string[]) => Promise<Answer>,
) {
  const token = randomBytes(32).toString("hex");
  const answer = async (method: string, params: string[]): Promise<Answer> => {
    if (ASKED.has(method)) return ask(method, params);
    if (method === "get_public_key") return { result: viewer };
    if (method === "describe")
      return {
        result: JSON.stringify({
          instance: "buzz-web",
          pubkey: viewer,
          role: "owner",
          relays: [relay.replace(/^http/, "ws")],
          methods: METHODS,
        }),
      };
    // A person has no owner's attestation, and no other sign-in here.
    if (method === "auth_tag" || method === "federated_identity")
      return { result: "" };
    return { error: "unknown_method" };
  };
  const server = createServer(async (request, response) => {
    const send = (status: number, value: unknown) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(value));
    };
    try {
      const { id, method, params } = JSON.parse(await text(request)) as {
        id: string;
        method: string;
        params: string[];
      };
      if (request.headers.authorization !== `Bearer ${token}`)
        return send(401, { id, result: "", error: "revoked" });
      send(200, { id, result: "", ...(await answer(method, params)) });
    } catch {
      send(400, { result: "", error: "invalid_request" });
    }
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return {
    credential: JSON.stringify({
      url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
      token,
    }),
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}
