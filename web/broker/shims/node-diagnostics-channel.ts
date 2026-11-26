// node:diagnostics_channel for the broker: undici's connection timings have no
// browser source, so subscriptions never fire.
const channel = () => ({
  hasSubscribers: false,
  publish() {},
  subscribe() {},
  unsubscribe() {},
});

export const subscribe = () => {};
export const unsubscribe = () => true;

export default { channel, subscribe, unsubscribe };
