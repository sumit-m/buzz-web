#!/usr/bin/env node
// Communities on a Buzz relay, through its operator API (NIP-98, signed by a
// key in the relay's RELAY_OPERATOR_PUBKEYS):
//
//   community.mjs create <host> --owner <npub|hex>   create it, print an invite
//   community.mjs create <host> --new-owner          ... with a new owner key
//   community.mjs invite <host> --owner <npub|hex>   a new single-use invite
//   community.mjs transfer <host> --from <key> --to <key>   change the owner
//
// The first owner joins with the printed invite link: Welcome (name and the
// code) → I already have a key. The claim finds them already a member, so the
// invite stays unused; revoke it from Settings → Membership → Links.
//
//   BUZZ_OPERATOR_KEY  file holding the operator's private key (hex or nsec)
//   BUZZ_OPERATOR_API  the relay's operator origin (default https://<host>)
//   BUZZ_INVITE_TTL    invite lifetime in seconds (default 86400)
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  finalizeEvent,
  generateSecretKey,
  getPublicKey,
  nip19,
} from "nostr-tools";
import { hexToBytes } from "nostr-tools/utils";

const usage = `usage:
  community.mjs create <host> (--owner <npub|hex> | --new-owner)
  community.mjs invite <host> --owner <npub|hex>
  community.mjs transfer <host> --from <npub|hex> --to <npub|hex>`;

function fail(message) {
  console.error(`community: ${message}`);
  process.exit(1);
}

const [command, host, ...rest] = process.argv.slice(2);
if (!command || !host) fail(usage);
const options = {};
for (let i = 0; i < rest.length; i++) {
  const name = rest[i]?.replace(/^--/, "");
  if (name === "new-owner") options[name] = true;
  else options[name] = rest[++i];
}

function pubkey(value, label) {
  if (!value) fail(`${label} is required\n${usage}`);
  if (/^[0-9a-f]{64}$/i.test(value)) return value.toLowerCase();
  try {
    const decoded = nip19.decode(value);
    if (decoded.type === "npub") return decoded.data;
  } catch {}
  fail(`${label}: expected an npub or 64 hex characters`);
}

function operatorKey() {
  const file = process.env.BUZZ_OPERATOR_KEY;
  if (!file)
    fail("set BUZZ_OPERATOR_KEY to a file holding the operator's private key");
  const value = readFileSync(file, "utf8").trim();
  if (/^[0-9a-f]{64}$/i.test(value)) return hexToBytes(value.toLowerCase());
  const decoded = nip19.decode(value);
  if (decoded.type !== "nsec")
    fail("BUZZ_OPERATOR_KEY: expected an nsec or 64 hex characters");
  return decoded.data;
}

const origin = (process.env.BUZZ_OPERATOR_API ?? `https://${host}`).replace(
  /\/$/,
  "",
);
const key = operatorKey();

async function operator(method, path, body) {
  const url = `${origin}${path}`;
  const text = body === undefined ? undefined : JSON.stringify(body);
  const auth = finalizeEvent(
    {
      kind: 27235,
      created_at: Math.floor(Date.now() / 1000),
      content: "",
      tags: [
        ["u", url],
        ["method", method],
        ["nonce", randomBytes(16).toString("hex")],
        ...(text === undefined
          ? []
          : [["payload", createHash("sha256").update(text).digest("hex")]]),
      ],
    },
    key,
  );
  const response = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Nostr ${Buffer.from(JSON.stringify(auth)).toString("base64")}`,
    },
    body: text,
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok)
    fail(
      `${method} ${path}: ${response.status} ${result.code ?? ""} ${result.error ?? result.message ?? ""}`.trim(),
    );
  return result;
}

/** The community at `host` that `owner` owns. */
async function owned(owner) {
  const { communities = [] } = await operator(
    "GET",
    `/operator/communities?owner_pubkey=${owner}`,
  );
  const found = communities.find((community) => community.host === host);
  if (!found) fail(`${nip19.npubEncode(owner)} owns no community at ${host}`);
  return found.community_id ?? found.id;
}

async function invite(communityId, owner) {
  const minted = await operator("POST", "/operator/communities/invites", {
    community_id: communityId,
    actor_pubkey: owner,
    ttl_secs: Number(process.env.BUZZ_INVITE_TTL ?? 86400),
    max_uses: 1,
  });
  console.log(
    `invite link (single use): ${minted.url ?? `https://${host}/invite/${minted.code}`}`,
  );
}

if (command === "create") {
  let owner;
  if (options["new-owner"]) {
    const secret = generateSecretKey();
    owner = getPublicKey(secret);
    console.log(
      `new owner key, shown once; save it somewhere safe:\n  ${nip19.nsecEncode(secret)}`,
    );
    secret.fill(0);
  } else owner = pubkey(options.owner, "--owner");
  const created = await operator("POST", "/operator/communities", {
    host,
    initial_owner_pubkey: owner,
    create_only: true,
  });
  console.log(
    `created ${created.host} (${created.community_id}), owner ${nip19.npubEncode(owner)}`,
  );
  await invite(created.community_id, owner);
} else if (command === "invite") {
  const owner = pubkey(options.owner, "--owner");
  await invite(await owned(owner), owner);
} else if (command === "transfer") {
  const from = pubkey(options.from, "--from");
  const to = pubkey(options.to, "--to");
  const moved = await operator("POST", "/operator/communities/transfer", {
    community_id: await owned(from),
    new_owner_pubkey: to,
    expected_owner_pubkey: from,
  });
  console.log(
    `${host}: owner is now ${nip19.npubEncode(to)} (${moved.status}); the previous owner stays a member`,
  );
} else fail(usage);

key.fill(0);
