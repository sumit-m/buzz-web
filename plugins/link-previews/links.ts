// The links this plugin draws a card for: upstream's web pages, and YouTube
// videos, which upstream leaves to their inline label but whose card the
// folder server reads through YouTube's oEmbed (server/files/preview.ts).
import { previewable, wantsCard } from "../../src/bundled/link-previews/safety";

const YOUTUBE_HOST = /^(www\.|m\.|music\.)?youtube\.com$/;

function youtubeVideo(url: URL) {
  return (
    (YOUTUBE_HOST.test(url.hostname) &&
      (/^\/(shorts|live)\/[\w-]+/.test(url.pathname) ||
        (url.pathname === "/watch" && url.searchParams.has("v")))) ||
    (url.hostname === "youtu.be" && /^\/[\w-]+/.test(url.pathname))
  );
}

export function claimsLink(href: string) {
  if (wantsCard(href)) return true;
  const url = previewable(href);
  return url !== null && youtubeVideo(url);
}
