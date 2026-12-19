// Stands in for src/features/identity/service.ts where the workflows' agent
// mentions hook imports it (web/vite.config.ts, APP_HOOKS). Upstream skips the
// community's NIP-11 read unless the desktop app holds the identity; here the
// read goes through relay-native.ts's browser fetch, so it always runs.
export * from "../../src/features/identity/service";

export const nativeIdentityEnabled = () => true;
