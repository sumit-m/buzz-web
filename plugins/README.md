# Web client plugins

Our features for the browser client, as bundled plugins on the 1.x plugin
API. `web/app/bundled.ts` adds them after upstream's bundled list, so they
load like upstream's own and are on by default. They are ports of the 0.X
desktop client's features; the pure modules say which 0.X file to keep in
step with.

| Plugin | What it does |
|---|---|
| `composer/` (`buzz-web.composer`) | The image and video panel above the composer for agents that publish one (mage, imagine) |
| `media/` (`buzz-web.media`) | Generated images and videos boxed beside their info sidebar |
| `files/` (`buzz-web.files`) | The Files page: repository folders as tiles, files beside their sidebar, moving generated files |
| `viewer/` (`buzz-web.viewer`) | HTML and JSON attachments opened beside the conversation |
| `channel-admin/` (`buzz-web.channel-admin`) | Clear channel, for a channel's owners and admins |

## Agent panels (`composer/`)

Agents publish their panel on the relay: kind 30078, `d` = `buzz-composer`,
signed by the agent (mage-agent and grok-imagine-agent; see their READMEs).
When the draft mentions or addresses such an agent, the panel shows:

- the Image/Video toggle, and the model, aspect, resolution, count,
  duration and other menus, with the model-switch keep/fallback rule;
- preset and asset menus (group tabs, round voice tiles), which put
  `@handle` into the prompt;
- `@` suggestions for the agent's assets, beside the people the composer
  offers;
- tiles for the prompt's `@handles`, and a mark on handles the agent doesn't
  list;
- an Image menu that puts `@image1`… into the prompt for models that take
  references;
- Save to repository (a channel repo and folder).

Each channel starts from its last request (browser `localStorage`, the same
keys as 0.X). On send, the message goes out with the hidden
`["buzz-composer", harness, json]` tag the agents read; the panel refuses to
send what the agent can't take (too many images, a video too short to
extend).

The plugin API hands each contribution only part of the draft, so five
contributions share one store (`drafts.ts`):

| Contribution | Gives the plugin |
|---|---|
| Toolbar tool (draws nothing) | Recipients, the insert commands, the attached files |
| Annotator | The draft's text; marks unknown handles |
| Accessory above the composer | The panel |
| `@` suggestion supplement | Asset suggestions |
| Send gate | The refusal, then the message again with the tag |

## Generated media (`media/`)

A message with an image or video and a `.json` of the same name (as the
agents post them) renders through a message renderer:

- each image or video boxed at up to 512×720, top-aligned beside its
  sidebar, 10px apart; the sidebar wraps under it when the message is
  narrow;
- the sidebar: the prompt (assets it names above it, handles highlighted),
  Copy Prompt, Edit, Regenerate, the sidecar's fields and the sources an
  edit started from;
- the sidecar's file card hidden. The sidecar is matched by its file name:
  on Linux the agents post it as `application/octet-stream`.

**Edit** loads the request into the conversation's empty composer: the
mention, the prompt, the sources as attachments and the panel set from the
sidecar. **Regenerate** sends it again, top level in the channel, saving to
the repository folder the file is in when the lookup finds it within 3 s.

The **repository button** (from `files/`) shows where the file is saved and
moves it to another repository or folder; a file not saved anywhere is
copied there from the message's uploads, with its sources in `.sources/`.

## Files (`files/`)

A page in the sidebar listing the repositories bound to the viewer's
channels. A repository opens as folders, with a Tiles/Details toggle
(0.X's `localStorage` key, tiles by default):

- tiles: folders and other files as icon tiles, then images and videos in a
  masonry grid that keeps each one's shape, videos with a play badge, the
  sidecars hidden;
- thumbnails drawn in the browser from the file's bytes (an image on a
  canvas, a video's first frame), two at a time as tiles scroll near the
  view, and kept in memory by blob id (the latest 500), never on disk;
- a file: an image or video as wide as the free space, capped at the visible
  height, beside the info sidebar (as in messages) when its `.json` is
  there; text files as text; anything else as a download.

- live: a push from anyone (an agent saving, a move, a teammate) reads the
  repository again within a second, through the worker's own relay
  subscription to the repository's state; the images and videos it adds or
  changes get their thumbnails made in the background;
- a file or folder moved or deleted elsewhere falls back to the nearest
  folder that still has files, saying so;
- sort by name, last changed, created or size, either way (0.X's choices and
  `localStorage` key), folders first; dates come from the history this
  browser holds (100 commits), so older files date from the oldest of those;
- `.html` files render as in the viewer (with a Source toggle), `.json`
  files highlighted.

In a repository, Edit opens the repository's channel with the request
loaded, and Regenerate posts there; both save back to the file's folder.
The repository button moves the file (rename in one repository; copy, then
remove, across two, carrying `.sources/`), and the page follows it.

Reads come from the host's `projectGit` (file lists) and the worker's
`/api/web/repo/blob` (bytes); commits go to `/api/web/repo/commit`, pushed
as the signed-in user, so they need the repository owner or a member of its
channel (the relay's rule). All of them reach the repository server next to
the relay (`server/repo-files`); the browser keeps no copy of a repository.
See [web/README.md](../web/README.md) and [deploy/README.md](../deploy/README.md).

## HTML and JSON files (`viewer/`)

An `.html` or `.json` attachment (by name or type: the agents post JSON as
`application/octet-stream`) keeps the host's file card, whose Preview opens
it beside the conversation, as a dialog or a side tab:

- HTML in a sandboxed frame with no scripts, and a content policy with no
  network (images, fonts and styles only from inside the page), with a
  Source toggle;
- JSON pretty-printed and highlighted;
- a download button. Files over 5 MB only download.

Generated media's sidecars stay hidden: `media/` claims them first.

## Clear channel (`channel-admin/`)

"Clear channel…" in a channel's menu, for its owners and admins. After a
confirmation, the worker signs a kind 9010 and publishes it (upstream's
broker signs only its own kinds); our relay build removes every message in
the channel, keeping the channel and its members, and sends open apps a
kind 9005 it signs itself listing them. Every app with the channel open,
the clearing one included, drops the messages at once (checked across two
browsers: within 10 ms); nothing older comes back after a restart, since
channel messages are cached per tab only.

## What they need from the host

Places the plugin API has no contract for. Each sits in one file, so an
upstream change that breaks them breaks there:

- **Outgoing tags** (`web/app/outgoing-tags.ts`): `web/vite.config.ts`
  answers `src/features/relay/messages.ts`'s import of `message-tokens` with
  `web/app/message-tokens.ts`, which adds the plugin's tags to the next
  message built inside `withOutgoingTags`. The send gate holds the message,
  then republishes it with `conversation.publish` inside that scope.
- **The draft's files** (`composer/host.ts`): the composer's attachment
  draft, by the key `MessageComposer` keeps it under.
- **A wider message body** (`media/Media.module.css`): upstream caps a
  message body at 46rem, too narrow for 512px of media beside a sidebar. A
  body holding generated media drops the cap, matched by CSS-module class
  name. If upstream renames those classes, the sidebar wraps under the media
  again.
- **Relay-signed deletions** (for Clear channel): two upstream edits, marked
  LOCAL DIVERGENCE. `src/features/relay/event-access.ts` (`eventVisibility`,
  given the relay's NIP-11 `self` by `session.ts`) admits a kind 9005 the
  relay signs for one readable channel though it names messages the app
  never loaded (upstream requires every target to be known);
  `src/features/relay/fold.ts` (`deletionApplies`) lets it remove any
  author's message. A moderator removal the relay signs the same way now
  removes the message too.

## Limits

- In Solo with "queue follow-ups" on, a message to agents only skips send
  gates, so it goes out without the panel's tag.
- Edit needs an empty composer: a plugin can insert text, but not clear it.
- Handle tiles have no remove button, for the same reason.
- A mention doesn't put the channel's last prompt back into the draft, as
  0.X did; the panel's picks do come back.
- Videos play in the browser's own player: 1.x's player isn't available to
  plugins.
- The panel's icons are the design system's nearest to the Lucide names the
  agents declare.
- Finding where a chat file is saved reads the candidate repositories (the
  one the sidecar names, then the channel's), two at a time, and the first
  that has the file answers; a repository the server hasn't cloned yet
  takes a moment (1.4 s for 149 MB). Regenerate waits 3 s for it, then
  sends without a folder.
- The viewer doesn't open plain links to `.html` files in message text, only
  attachments.
- Commits are authored by the signed-in user (profile name, `<npub>@buzz`),
  not by the agent, as 0.X's were.
- Tiles show no latest commit per file: the host's read has no per-file
  history.
- Sorting by date counts only the last 100 commits this browser holds.
- The upstream Repositories page has no link to Files; Files links there.
- Regenerate from a repository posts in its channel, not a DM with the
  agent as 0.X did, and reuses the sources' original uploads.

## Tests

`cd web && pnpm run test` runs these with the web host's: the panel rules
(`composer/state.test.mjs`, ported from 0.X), the panel event, the sidecar
format, the Files folder, sort and relocation rules (`files/*.test.ts`,
ported from 0.X's `generatedImage.test.mjs`, `repositoryTiles` and
`repositorySort`), the viewer's sandboxing and JSON tokens, and the
relay-signed deletion rules (`channel-admin/clear.test.ts`).
