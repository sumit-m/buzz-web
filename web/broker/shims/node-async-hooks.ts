// node:async_hooks for the broker. A browser has no async context, so the
// store is the last value entered. The broker uses it only to mark a
// response with a community refusal; overlapping requests may mark the
// wrong one, which costs a refusal hint, never data.
export class AsyncLocalStorage<T> {
  #store: T | undefined;

  getStore() {
    return this.#store;
  }

  enterWith(store: T) {
    this.#store = store;
  }

  run<R>(store: T, fn: (...args: unknown[]) => R, ...args: unknown[]): R {
    const previous = this.#store;
    this.#store = store;
    try {
      return fn(...args);
    } finally {
      this.#store = previous;
    }
  }

  static bind<F>(fn: F): F {
    return fn;
  }
}

export default { AsyncLocalStorage };
