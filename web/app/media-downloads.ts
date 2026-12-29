// The app's links that download relay media, sent through the service worker.
// Chromium takes `<a download>` straight to the server, which has no such
// address: those downloads were cancelled.
import { downloadThroughFrame } from "../../plugins/shared/save-file";
import { showHostToast } from "../../src/shared/design-system/ui/Toast";
import { mediaDownload } from "../broker/navigation";

window.addEventListener("click", (event) => {
  const { altKey, button, ctrlKey, defaultPrevented, metaKey, shiftKey } =
    event;
  if (defaultPrevented || button || altKey || ctrlKey || metaKey || shiftKey)
    return;
  const link =
    event.target instanceof Element &&
    event.target.closest<HTMLAnchorElement>("a[download]");
  const address =
    link && mediaDownload(link.href, link.download, location.origin);
  if (!address) return;
  event.preventDefault();
  downloadThroughFrame(address, () =>
    showHostToast("Unable to download. Try again.", "error"),
  );
});
