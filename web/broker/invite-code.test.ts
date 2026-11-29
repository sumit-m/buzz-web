import { describe, expect, it } from "vitest";
import { readInvite } from "./invite-code.ts";

const code = `v2.${"A".repeat(43)}`;

describe("readInvite", () => {
  it("takes a bare code, this community's link or a buzz://join link", () => {
    expect(readInvite(` ${code} `, "buzz.example.com")).toEqual({ code });
    expect(
      readInvite(`https://buzz.example.com/invite/${code}`, "buzz.example.com"),
    ).toEqual({ code });
    expect(
      readInvite(
        `buzz://join?relay=wss://buzz.example.com&code=${code}`,
        "buzz.example.com",
      ),
    ).toEqual({ code });
  });

  it("refuses another community's link and a cut-off code", () => {
    expect(
      readInvite(`https://other.example.com/invite/${code}`, "buzz.example.com")
        .problem,
    ).toMatch(/other\.example\.com/);
    expect(readInvite(code.slice(0, -1), "buzz.example.com").problem).toMatch(
      /incomplete/,
    );
  });
});
