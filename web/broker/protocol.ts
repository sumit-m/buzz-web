// Messages between pages, the service worker and the broker worker.
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";

export type BrokerState = {
  /** Public key of the key stored in this browser, if any. */
  stored?: string | undefined;
  /** Public key the broker signs as; set once unlocked. */
  viewer?: string | undefined;
  /** Why the broker could not start, if it failed. */
  error?: string | undefined;
};

export type Command =
  | { type: "state" }
  | { type: "create"; passphrase: string }
  | { type: "import"; secret: string; passphrase: string }
  | { type: "unlock"; passphrase: string }
  | { type: "lock" }
  | { type: "forget" }
  | { type: "diagnostics" }
  | { type: "fetch"; request: BrokerRequest };

export type Call = { id: number } & Command;

export type Reply =
  | { id: number; ok: true; value: unknown }
  | { id: number; ok: false; error: string };

/** Page → broker worker: a port the service worker will send requests on. */
export type Attach = { type: "attach"; port: MessagePort };

/** Service worker ↔ page. */
export type WorkerToPage = { type: "buzz-broker-port-request" };
export type PageToWorker = { type: "buzz-broker-port"; port: MessagePort };

export type FetchValue = BrokerResponse;
