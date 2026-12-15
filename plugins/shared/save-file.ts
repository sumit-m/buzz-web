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
