// NIP-ER reminders (kind 30300) for the web client: what the desktop host does
// in src-tauri/src/relay/reminders.rs, which upstream's browser host lacks.
// Reminders are encrypted to the viewer's own key, so the worker, which holds
// it, decodes them, signs them from bounded intent, and publishes them (the
// browser host's publish route refuses kinds it doesn't know). The checks
// mirror the desktop's, so both read and write the same records.
//   POST /api/relay[/<community>]/reminders-decode  [events] → [{eventId, content}]
//   POST /api/relay[/<community>]/reminders-sign    intent   → signed event
//   POST /api/relay[/<community>]/publish           a kind 30300 only
import {
  finalizeEvent,
  getPublicKey,
  verifyEvent,
  type Event,
} from "nostr-tools";
import * as nip44 from "nostr-tools/nip44";
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";
import { relayOrigin } from "../../src/features/communities/destination.ts";
import { publishEvent } from "./relay-socket.ts";

const KIND = 30300;
const MAX_PLAINTEXT = 16 * 1024;
const DAY = 86_400;
const MAX_EVENTS = 256;
const MAX_DECODE_BYTES = 4 * 1024 * 1024;

const ROUTE =
  /^\/api\/relay(?:\/([^/?]+))?\/(reminders-decode|reminders-sign|publish)(?:\?|$)/;

type Content = Record<string, unknown>;

const json = (status: number, value: unknown): BrokerResponse => ({
  status,
  statusText: "",
  headers: [
    ["content-type", "application/json"],
    ["cache-control", "no-store"],
  ],
  body: new Response(JSON.stringify(value)).body,
});

const hex = (value: unknown, length: number) =>
  typeof value === "string" &&
  value.length === length &&
  /^[0-9a-f]*$/.test(value);

const text = (value: unknown, max: number) =>
  typeof value === "string" && value.length <= max;

/** A saved item's label: a stable id such as `reply`, never a display name. */
const label = (value: unknown) =>
  typeof value === "string" && /^[a-z0-9-]{1,64}$/.test(value);

/** The Buzz target dialect shared with desktop and mobile. */
function validContent(content: unknown, status: string): content is Content {
  if (!content || typeof content !== "object" || Array.isArray(content))
    return false;
  const data = content as Content;
  if (
    Object.keys(data).some(
      (key) => !["target", "note", "status", "label"].includes(key),
    ) ||
    data.status !== status ||
    ("note" in data && !text(data.note, 4096)) ||
    ("label" in data && !label(data.label))
  )
    return false;
  const target = data.target;
  if (target === undefined)
    return typeof data.note === "string" && data.note.length > 0;
  if (!target || typeof target !== "object" || Array.isArray(target))
    return false;
  const fields = target as Content;
  const channelId = fields.channelId;
  return (
    Object.keys(fields).length === 4 &&
    hex(fields.eventId, 64) &&
    hex(fields.authorPubkey, 64) &&
    typeof channelId === "string" &&
    channelId.length > 0 &&
    channelId.length <= 256 &&
    text(fields.preview, 1024)
  );
}

/** Exactly the tags `sign` writes; the tag selects the status it may carry. */
function tagStatus(tags: string[][]) {
  if (tags.length !== 2) return undefined;
  const [d, schedule] = tags;
  if (
    d?.length !== 2 ||
    d[0] !== "d" ||
    !hex(d[1], 32) ||
    schedule?.length !== 2
  )
    return undefined;
  const value = schedule[1] ?? "";
  const digits = /^(0|[1-9][0-9]*)$/.test(value) && Number(value) < 2 ** 53;
  if (schedule[0] === "not_before" && digits) return "pending";
  if (schedule[0] === "expiration" && digits) return "closed";
  return undefined;
}

const statusMatches = (tag: string, content: Content) =>
  (tag === "pending" && content.status === "pending") ||
  (tag === "closed" &&
    (content.status === "done" || content.status === "cancelled"));

const selfKey = (key: Uint8Array) =>
  nip44.getConversationKey(key, getPublicKey(key));

/** One of the viewer's own reminders, decrypted and checked, or none. */
function decrypt(key: Uint8Array, raw: unknown) {
  const event = raw as Event;
  try {
    if (
      !event ||
      event.kind !== KIND ||
      event.pubkey !== getPublicKey(key) ||
      !Array.isArray(event.tags) ||
      event.tags.filter((tag) => tag[0] === "d").length !== 1 ||
      typeof event.content !== "string" ||
      event.content.length > 4 * MAX_PLAINTEXT ||
      !verifyEvent(event)
    )
      return undefined;
    const plaintext = nip44.decrypt(event.content, selfKey(key));
    if (new TextEncoder().encode(plaintext).length > MAX_PLAINTEXT)
      return undefined;
    const content: unknown = JSON.parse(plaintext);
    const status = (content as Content | null)?.status;
    if (typeof status !== "string" || !validContent(content, status))
      return undefined;
    return { eventId: event.id, content };
  } catch {
    return undefined;
  }
}

export function decodeReminders(key: Uint8Array, events: unknown) {
  if (!Array.isArray(events) || events.length > MAX_EVENTS)
    throw new Error("Reminder decode capacity exceeded");
  return events.flatMap((raw) => {
    const decoded = decrypt(key, raw);
    return decoded ? [decoded] : [];
  });
}

type Intent = {
  d: unknown;
  createdAt: unknown;
  notBefore?: unknown;
  expiration?: unknown;
  content: unknown;
};

/** One self-encrypted reminder from bounded intent, never caller ciphertext
 * or tags. */
export function signReminder(
  key: Uint8Array,
  intent: Intent,
  now = Math.floor(Date.now() / 1000),
) {
  const invalid = () => new Error("Invalid reminder");
  if (
    !intent ||
    typeof intent !== "object" ||
    Object.keys(intent).some(
      (name) =>
        !["d", "createdAt", "notBefore", "expiration", "content"].includes(
          name,
        ),
    )
  )
    throw invalid();
  const { d, createdAt, notBefore, expiration, content } = intent;
  const safe = (value: unknown): value is number =>
    Number.isSafeInteger(value) && (value as number) >= 0;
  let schedule: [string, number, string];
  if (safe(notBefore) && expiration === undefined)
    schedule = ["not_before", notBefore, "pending"];
  else if (
    notBefore === undefined &&
    safe(expiration) &&
    expiration >= now + 29 * DAY &&
    expiration <= now + 91 * DAY
  )
    schedule = [
      "expiration",
      expiration,
      (content as Content | null)?.status === "done" ? "done" : "cancelled",
    ];
  else throw invalid();
  // created_at = max(now, previous + 1); allow a small lead for a
  // future-dated predecessor.
  if (
    !hex(d, 32) ||
    !safe(createdAt) ||
    createdAt + 60 < now ||
    createdAt > now + 3600 ||
    !validContent(content, schedule[2])
  )
    throw invalid();
  const plaintext = JSON.stringify(content);
  if (new TextEncoder().encode(plaintext).length > MAX_PLAINTEXT)
    throw invalid();
  return finalizeEvent(
    {
      kind: KIND,
      created_at: createdAt,
      content: nip44.encrypt(plaintext, selfKey(key)),
      tags: [
        ["d", d as string],
        [schedule[0], String(schedule[1])],
      ],
    },
    key,
  );
}

/** Admits for publication only a record shaped exactly like `signReminder`'s. */
export function admitReminder(key: Uint8Array, event: Event) {
  const tag = Array.isArray(event?.tags) ? tagStatus(event.tags) : undefined;
  const decoded = tag ? decrypt(key, event) : undefined;
  return !!decoded && statusMatches(tag as string, decoded.content as Content);
}

/** The route this request is for when it is one of ours, and the relay it
 * names (`/api/relay/<community>/…`), else the client's own. */
export function reminderRoute(method: string, url: string, own: string) {
  if (method !== "POST") return undefined;
  const match = ROUTE.exec(url);
  if (!match) return undefined;
  const named = match[1] ? decodeURIComponent(match[1]) : undefined;
  const origin = named ? relayOrigin(named) : own;
  return {
    action: match[2] as "reminders-decode" | "reminders-sign" | "publish",
    socket: origin.replace(/^https:/, "wss:"),
  };
}

/** Answers a reminder route; a publish of anything but a reminder is not
 * ours and gets `undefined`, for the browser host to answer. */
export async function reminders(
  key: Uint8Array,
  route: NonNullable<ReturnType<typeof reminderRoute>>,
  request: BrokerRequest,
): Promise<{ response?: BrokerResponse; body: Uint8Array<ArrayBuffer> }> {
  const body = new Uint8Array(await new Response(request.body).arrayBuffer());
  if (body.length > MAX_DECODE_BYTES)
    return {
      response: json(413, { error: "Reminders exceed the budget" }),
      body,
    };
  let payload: unknown;
  try {
    payload = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return route.action === "publish"
      ? { body }
      : { response: json(400, { error: "Invalid request" }), body };
  }
  if (route.action === "publish") {
    const event = payload as Event;
    if (event?.kind !== KIND) return { body };
    if (!admitReminder(key, event))
      return {
        response: json(400, { error: "Invalid reminder", sent: false }),
        body,
      };
    try {
      await publishEvent(route.socket, event);
      return {
        response: json(200, {
          accepted: true,
          event_id: event.id,
          message: "",
        }),
        body,
      };
    } catch (error) {
      return {
        response: json(200, {
          accepted: false,
          event_id: event.id,
          message: error instanceof Error ? error.message : String(error),
        }),
        body,
      };
    }
  }
  try {
    return {
      response: json(
        200,
        route.action === "reminders-decode"
          ? decodeReminders(key, payload)
          : signReminder(key, payload as Intent),
      ),
      body,
    };
  } catch (error) {
    return {
      response: json(400, {
        error: error instanceof Error ? error.message : "Invalid reminder",
      }),
      body,
    };
  }
}
