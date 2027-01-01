// Turns at work that only so much of may run at once, shared out between the
// people asking: one person never holds all of them, and a free turn goes to
// whoever holds the fewest, then to who asked first.
import { failure } from "./reply";

export function createTurns(size: number) {
  const most = Math.max(1, size - 1);
  const held = new Map<string, number>();
  const line: { person: string; go(): void }[] = [];
  let taken = 0;
  const heldBy = ({ person }: { person: string }) => held.get(person) ?? 0;

  const give = () => {
    while (taken < size) {
      const [next] = line
        .filter((one) => heldBy(one) < most)
        .sort((a, b) => heldBy(a) - heldBy(b));
      if (!next) return;
      line.splice(line.indexOf(next), 1);
      taken++;
      held.set(next.person, heldBy(next) + 1);
      next.go();
    }
  };

  /** Waits for `person`'s turn; the returned function ends it. */
  return async (person: string, signal?: AbortSignal) => {
    await new Promise<void>((resolve, reject) => {
      const leave = () => {
        line.splice(line.indexOf(one), 1);
        reject(failure("Cancelled", 499));
      };
      const one = {
        person,
        go() {
          signal?.removeEventListener("abort", leave);
          resolve();
        },
      };
      if (signal?.aborted) return reject(failure("Cancelled", 499));
      signal?.addEventListener("abort", leave, { once: true });
      line.push(one);
      give();
    });
    return () => {
      taken--;
      const left = heldBy({ person }) - 1;
      if (left) held.set(person, left);
      else held.delete(person);
      give();
    };
  };
}

/** Who signed the token of a request that the relay has let through. */
export function signerOf(header: string | undefined) {
  const token = header?.replace(/^Nostr /, "") ?? "";
  const { pubkey } = JSON.parse(
    Buffer.from(token, "base64").toString("utf8"),
  ) as { pubkey: string };
  return pubkey;
}
