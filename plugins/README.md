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
sidecar. **Regenerate** sends it again, top level in the channel.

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
- Moving a generated file between repositories, and Regenerate saving to the
  repository the file was in, need repository reads (phase 7).

## Tests

`cd web && pnpm run test` runs these with the web host's: the panel rules
(`composer/state.test.mjs`, ported from 0.X), the panel event and the
sidecar format.
