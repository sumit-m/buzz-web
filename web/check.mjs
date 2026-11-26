// Smoke journey for the deployed web client, in headless Chromium:
//   node web/check.mjs [origin] [--secret-file path] [--shots dir]
//     [--channel name] [--image file] [--repo owner/dtag]
// Unlocks (importing the key on first run), waits for the app, and reports the
// broker routes that answered and any page errors. Local origins use Caddy's
// internal authority, which headless Chromium is told to accept.
import { readFileSync, mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { watchPageErrors } from "../tests/browser/page-errors.mjs";

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args.splice(index, 2)[1] : undefined;
};
const secretFile = option("--secret-file");
const shots = option("--shots");
const image = option("--image");
const repo = option("--repo");
const channel = option("--channel");
const origin = args[0] ?? "https://localhost:8443";
const passphrase = "buzz web check";

const browser = await chromium.launch({
  args: ["--ignore-certificate-errors"],
});
const context = await browser.newContext({
  ignoreHTTPSErrors: true,
  viewport: { width: 1280, height: 860 },
});
const page = await context.newPage();
const errors = [];
const pageErrors = watchPageErrors(page);
const routes = new Map();
page.on(
  "console",
  (message) =>
    message.type() === "error" && errors.push(`console: ${message.text()}`),
);
page.on("response", (response) => {
  const url = new URL(response.url());
  if (url.pathname.startsWith("/api/")) {
    const key = `${response.request().method()} ${url.pathname.replace(/\/[0-9a-f-]{20,}/g, "/…")} ${response.status()}`;
    routes.set(key, (routes.get(key) ?? 0) + 1);
    if (response.status() >= 400 && failures.size < 10 && !failures.has(key))
      failures.set(
        key,
        response.text().then(
          (body) => body.slice(0, 300),
          () => "(no body)",
        ),
      );
  }
});
const failures = new Map();
const shot = async (name) => {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}.png` });
};

const started = Date.now();
await page.goto(origin);
const unlock = page.locator(".buzz-unlock form");
await unlock.waitFor({ timeout: 20000 });
await shot("1-unlock");
if (
  await page.getByRole("button", { name: "I already have a key" }).isVisible()
) {
  if (!secretFile)
    throw new Error("No key stored; pass --secret-file to import one");
  await page.getByRole("button", { name: "I already have a key" }).click();
  await page
    .getByLabel("Private key (nsec or hex)")
    .fill(readFileSync(secretFile, "utf8").trim());
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByLabel("Repeat passphrase").fill(passphrase);
  await page.getByRole("button", { name: "Save and unlock" }).click();
} else {
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await page.getByRole("button", { name: "Unlock" }).click();
}
await unlock.waitFor({ state: "detached", timeout: 30000 });
const unlockedAt = Date.now();
await page
  .locator("#buzz-launch")
  .waitFor({ state: "detached", timeout: 30000 })
  .catch(() => {});
await page
  .getByRole("textbox", { name: /^Message/ })
  .waitFor({ timeout: 30000 })
  .catch(() => {});
await shot("2-app");

const steps = {};
const step = async (name, run) => {
  const t = Date.now();
  try {
    steps[name] = { ok: true, ms: 0, ...(await run()) };
  } catch (error) {
    steps[name] = {
      ok: false,
      error: String(error?.message ?? error).split("\n")[0],
    };
  }
  steps[name].ms = Date.now() - t;
};
const community = encodeURIComponent(origin);
const composer = page.getByRole("textbox", { name: /^Message/ });

if (channel) {
  await step("open channel", async () => {
    await page
      .getByRole("link", { name: channel })
      .or(page.getByText(channel, { exact: true }))
      .first()
      .click();
    await composer.waitFor();
  });
}
const text = `web client check ${new Date().toISOString()}`;
await step("send message", async () => {
  await composer.fill(text);
  await composer.press("Enter");
  await page.getByText(text).first().waitFor({ timeout: 15000 });
});
if (image) {
  await step("upload image", async () => {
    await page.locator('input[type="file"]').first().setInputFiles(image);
    await page
      .getByText(/^Uploading to/)
      .waitFor({ state: "detached", timeout: 60000 })
      .catch(() => {});
    await composer.fill(`${text} with image`);
    await composer.press("Enter");
    await page
      .getByText(`${text} with image`)
      .first()
      .waitFor({ timeout: 30000 });
    // The image in the message just sent: the timeline is virtualized, so a
    // count of every image on the page can drop as new rows push old ones out.
    const sent = page
      .getByRole("listitem")
      .filter({ hasText: `${text} with image` })
      .last()
      .locator('img[src*="/media"]')
      .last();
    await sent.waitFor({ timeout: 30000 });
    await page.waitForFunction(
      (image) =>
        image instanceof HTMLImageElement &&
        image.complete &&
        image.naturalWidth > 0,
      await sent.elementHandle(),
      { timeout: 30000 },
    );
    return { src: (await sent.getAttribute("src"))?.slice(0, 90) };
  });
}
await shot("3-sent");
if (repo) {
  const [owner, dtag] = repo.split("/");
  await step("repo read", () =>
    page.evaluate(
      async ({ community, owner, dtag }) => {
        const read = async (body) => {
          const response = await fetch(`/api/relay/${community}/project-git`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          if (!response.ok)
            throw new Error(`${response.status} ${await response.text()}`);
          return response.json();
        };
        const t = performance.now();
        const first = await read({ owner, dtag });
        const firstMs = Math.round(performance.now() - t);
        const t2 = performance.now();
        const again = await read({ owner, dtag, commit: first.head });
        return {
          head: first.head,
          files: first.files.map((f) => `${f.path} ${f.size}`),
          readme: first.readme?.split("\n")[0],
          commits: first.commits.length,
          diffLines: again.diff?.split("\n").length,
          firstMs,
          withDiffMs: Math.round(performance.now() - t2),
        };
      },
      { community, owner, dtag },
    ),
  );
}
await step("second tab shares the unlocked broker", async () => {
  const other = await context.newPage();
  await other.goto(origin);
  await other
    .locator("#buzz-launch")
    .waitFor({ state: "detached", timeout: 30000 });
  const locked = await other.locator(".buzz-unlock").count();
  await other.close();
  if (locked) throw new Error("second tab asked to unlock");
});
await step("reload keeps the key, asks for the passphrase", async () => {
  const fresh = await browser.newContext({
    ignoreHTTPSErrors: true,
    storageState: await context.storageState({ indexedDB: true }),
  });
  const again = await fresh.newPage();
  await again.goto(origin);
  await again
    .getByRole("button", { name: "Unlock" })
    .waitFor({ timeout: 20000 });
  await again.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await again.getByRole("button", { name: "Unlock" }).click();
  await again
    .locator("#buzz-launch")
    .waitFor({ state: "detached", timeout: 30000 });
  await fresh.close();
});

console.log(
  JSON.stringify(
    {
      origin,
      unlockMs: unlockedAt - started,
      title: await page.title(),
      steps,
      routes: Object.fromEntries([...routes].sort()),
      failures: Object.fromEntries(
        await Promise.all(
          [...failures].map(async ([key, body]) => [key, await body]),
        ),
      ),
      errors: [
        ...pageErrors.errors.map((e) => `pageerror: ${e}`),
        ...errors,
      ].slice(0, 15),
      broker: await page
        .evaluate(() => globalThis.__BUZZ_WEB__?.diagnostics())
        .catch((e) => [`diagnostics failed: ${e.message}`]),
    },
    null,
    2,
  ),
);
await browser.close();
