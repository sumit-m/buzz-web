import { expect, it } from "vitest";
import { sorted } from "./order";

const agents = ["Cleo", "Ada", "Bo", "Dee", "Eve"].map((name) => ({
  name,
  pubkey: name,
}));
const about = {
  disabled: ["Ada"],
  working: new Map([["Dee", "Working"]]),
  lastActive: (agent: string) => ({ Ada: 90, Bo: 50 })[agent],
};
const order = (sort: Parameters<typeof sorted>[1]) =>
  sorted(agents, sort, about).map(({ name }) => name);

it("puts who works now first, then who wrote last, and disabled ones last", () => {
  expect(order("active")).toEqual(["Dee", "Bo", "Cleo", "Eve", "Ada"]);
  expect(order("name")).toEqual(["Bo", "Cleo", "Dee", "Eve", "Ada"]);
  expect(order("yours")).toEqual(["Cleo", "Ada", "Bo", "Dee", "Eve"]);
});
