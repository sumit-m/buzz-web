// Stands in for upstream's message-tokens module where the relay message
// builder (src/features/relay/messages.ts) imports it; see web/vite.config.ts.
// Everything else is upstream's, unchanged.
import { signedMessageTokenTags as chipTags } from "../../src/features/messages/message-tokens";
import { takeOutgoingTags } from "./outgoing-tags";

export * from "../../src/features/messages/message-tokens";

export function signedMessageTokenTags() {
  return [...chipTags(), ...takeOutgoingTags()];
}
