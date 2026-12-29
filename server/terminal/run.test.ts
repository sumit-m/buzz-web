import { expect, it } from "vitest";
import { isRunning, type RunEvent, run, runOf } from "./run";

const viewer = "a".repeat(64);
const start = (
  script: string,
  tell: (event: RunEvent) => void = () => {},
  gone = new AbortController().signal,
) => {
  const events: RunEvent[] = [];
  const ended = run(
    {
      program: process.execPath,
      args: ["-e", script],
      viewer,
      relay: "https://relay.example",
    },
    (event) => {
      events.push(event);
      tell(event);
    },
    gone,
  ).then(() => events);
  return ended;
};

it("passes a signature on to the browser and its answer back", async () => {
  let id = "";
  const events = await start(
    `const { url, token } = JSON.parse(process.env.BUZZ_CREDENTIAL_PROVIDER);
     const ask = (method, params, bearer = token) => fetch(url, { method: "POST", headers: { authorization: "Bearer " + bearer }, body: JSON.stringify({ id: "1", method, params }) }).then((r) => r.json());
     const key = await ask("get_public_key", []), signed = await ask("sign_event", ["{}"]), stranger = await ask("sign_event", ["{}"], "wrong");
     console.log(JSON.stringify([key.result, signed.result, stranger.error]));`,
    (event) => {
      if (event.type === "start") id = event.run;
      if (event.type === "ask")
        runOf(id)?.answer(event.id, { result: `signed ${event.method}` });
    },
  );
  expect(events.filter((event) => event.type === "ask")).toHaveLength(1);
  expect(events).toContainEqual({
    type: "out",
    text: `${JSON.stringify([viewer, "signed sign_event", "revoked"])}\n`,
  });
  expect(events.at(-1)).toMatchObject({ type: "end", code: 0 });
  expect(isRunning(viewer)).toBe(false);
});

it("ends a command that is stopped, left, too long or not text", async () => {
  const forever = "console.log('on'); setInterval(() => {}, 1000)";
  let id = "";
  const stopped = await start(forever, (event) => {
    if (event.type === "start") id = event.run;
    if (event.type === "out") runOf(id)?.stop();
  });
  expect(stopped.at(-1)).toMatchObject({ type: "end", code: null });

  const gone = new AbortController();
  const left = await start(
    forever,
    (event) => event.type === "out" && gone.abort(),
    gone.signal,
  );
  expect(left.at(-1)).toMatchObject({ type: "end", code: null });

  expect(
    await start("process.stdout.write('x'.repeat(2 * 1024 * 1024))"),
  ).toContainEqual({ type: "cut", why: "size" });
  expect(await start("process.stdout.write('a\\0b')")).toContainEqual({
    type: "cut",
    why: "binary",
  });
});
