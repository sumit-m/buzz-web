/** Saves the same-origin file at `url` as `name` through a blob, since
 * Chromium sends `<a download>` straight to the network, past the broker's
 * service worker. A file it can't read opens in a new tab instead. */
export async function saveFile(url: string, name: string) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(String(response.status));
    const href = URL.createObjectURL(await response.blob());
    Object.assign(document.createElement("a"), {
      href,
      download: name,
    }).click();
    setTimeout(() => URL.revokeObjectURL(href), 60_000);
  } catch {
    window.open(url, "_blank", "noopener");
  }
}

/** Downloads a same-origin attachment through a hidden frame. Its request
 * goes through the broker's service worker, which Chromium skips for
 * `<a download>`, and an error page lands in the frame, not over the app.
 * A download fires no `load`; a page that comes back instead does. */
export function downloadThroughFrame(
  href: string,
  onError: (message: string) => void,
) {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.addEventListener(
    "load",
    () => {
      const text = frame.contentDocument?.body?.textContent ?? "";
      let reason = "";
      try {
        reason = (JSON.parse(text) as { error?: string }).error ?? "";
      } catch {}
      onError(reason || "The file could not be downloaded");
      frame.remove();
    },
    { once: true },
  );
  frame.src = href;
  // Left in place after a download: removing it could stop a long one.
  document.body.append(frame);
}
