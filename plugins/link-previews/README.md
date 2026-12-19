# Link previews

Shows a card below a message for each web page it links to, with the page's title, site and image. Clicking a card opens the link. On by default; turn it off in **Settings → Plugins**.

## Getting started

Paste a link to a web page into a message. The card appears in the composer once the page is read; send the message and the card goes with it. A page with a picture gets a large card, its picture above the title and description; one without gets a small card. YouTube videos get a card with their title, channel and thumbnail. Links to GitHub, Google Drive, Figma and other services Buzz already labels inline get no card, and neither do links straight to files such as images, PDFs and archives. A message shows cards for its first five such links. Write a link as `<https://…>` to send it without a card, or remove the card from the composer.

## How pages are read

Your community's server reads each linked page once, while the link is in your composer, so the site sees the server's address, not yours, and the server knows which links were previewed. No cookies are sent, local and private network addresses are refused, and only the page's title, description, site name and image come back. For YouTube, Vimeo, Spotify, SoundCloud, X and Reddit links, and pages that offer it, the server asks the site's oEmbed address instead, which describes the page the same way. The card, with a small copy of the image stored on your community's server, travels with the message: people who read it see the card without anything being fetched for them.

Messages sent before this, or from apps that don't attach a card, show none. A link sent before its page was read goes without a card.

---

### For plugin authors

The web client runs this module in place of upstream's `buzz.web-previews`. It registers one `registerLinkPreview` renderer at `order: 100`, the catch-all band, with `drafts: true`. The draft card reads the page through the folder server (`server/files/preview.ts`, `POST /buzz-files/preview/page` and `/preview/image`, signed by the member) with upstream's loader, and uploads the thumbnail as relay media. The message builder then adds a `link-preview` snapshot tag for each link whose snapshot is ready; a sent message's card is drawn from its tag.
