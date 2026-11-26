// readable-stream ships no types; the broker uses it as Node's stream module.
declare module "readable-stream" {
  export {
    Readable,
    Writable,
    Duplex,
    Transform,
    PassThrough,
  } from "node:stream";
  export { promises } from "node:stream";
}

declare module "../../browser-host/relay-broker.mjs" {
  export function relayBrokerPlugin(options: Record<string, unknown>): unknown;
}
