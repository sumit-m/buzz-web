import { expect, it } from "vitest";
import { refusal } from "./policy";

const allowed = (line: string) => refusal(line.split(" ")) === undefined;

it("runs what works without a disk or a key", () => {
  for (const line of [
    "--help",
    "channels list",
    "--format compact messages get --channel x",
    "raw query {}",
    "repos cat --id site index.html",
    "messages send-diff --file src/a.ts --diff x",
    "messages send --channel x --content --",
    "media get abc",
  ])
    expect(allowed(line), line).toBe(true);
});

it("leaves out commands and options that need a disk, a key or another community", () => {
  for (const line of [
    "folders list",
    "--format compact mem ls",
    "--format=compact mem ls",
    "raw publish --json x",
    "repo clone site",
    "repos link x",
    "upload file x",
    "messages send --file /etc/passwd",
    "messages send --file=/etc/passwd",
    "pr open --body-file /etc/passwd",
    "channels create --templates-file x",
    "media get abc --output x",
    "media get abc -ox",
    "messages send --content -",
    "channels list --relay https://elsewhere.example",
    "--private-key x channels list",
  ])
    expect(allowed(line), line).toBe(false);
});
