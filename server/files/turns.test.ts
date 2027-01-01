import { expect, it } from "vitest";
import { createTurns } from "./turns";

const settled = () => new Promise((resolve) => setImmediate(resolve));

it("leaves a turn for others, and gives the next to whoever holds the fewest", async () => {
  const take = createTurns(3);
  const began: string[] = [];
  const ask = async (person: string, name: string) => {
    const end = await take(person);
    began.push(name);
    return end;
  };
  const ann = ["a1", "a2", "a3", "a4"].map((name) => ask("ann", name));
  await settled();
  expect(began).toEqual(["a1", "a2"]);
  void ask("ben", "b1");
  await settled();
  void ask("cleo", "c1");
  await settled();
  expect(began).toEqual(["a1", "a2", "b1"]);
  (await ann[0])?.();
  await settled();
  expect(began).toEqual(["a1", "a2", "b1", "c1"]);
  (await ann[1])?.();
  await settled();
  expect(began.at(-1)).toBe("a3");
});

it("lets go of a place in line when its asker gives up", async () => {
  const take = createTurns(1);
  const end = await take("ann");
  const stop = new AbortController();
  const waiting = take("ben", stop.signal);
  const after = take("cleo");
  stop.abort();
  await expect(waiting).rejects.toThrow("Cancelled");
  end();
  await expect(after).resolves.toBeTypeOf("function");
});
