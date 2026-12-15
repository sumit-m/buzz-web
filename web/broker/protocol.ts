// Messages between pages, the service worker and the broker worker.
import type { BrokerRequest, BrokerResponse } from "./bridge.ts";

/** The error a locked broker answers every request with, so a page can tell
 * it apart from what a server answered. */
export const LOCKED_ERROR = "The Buzz key is locked";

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
  | { type: "import"; secret: string; passphrase: string }
  | { type: "unlock"; passphrase: string }
  /** Join with an invite: claim it with a new key (or `secret`), then store
   * the key and publish the profile. Nothing is stored if the claim fails. */
  | {
      type: "join";
      secret?: string | undefined;
      passphrase: string;
      code: string;
      name: string;
    }
  /** The stored private key as nsec, for the user to back up. */
  | { type: "reveal"; passphrase: string }
  | { type: "verify"; passphrase: string }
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
