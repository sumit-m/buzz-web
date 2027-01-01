# Web client plugins

Our features for the browser client, as bundled plugins on the 1.x plugin
API. `web/app/bundled.ts` adds them after upstream's bundled list, so they
load like upstream's own and are on by default. They are ports of the 0.X
desktop client's features; the pure modules say which 0.X file to keep in
step with.

| Plugin | What it does |
|---|---|
| `composer/` (`buzz-web.composer`) | The image and video panel above the composer for agents that publish one (mage, imagine); no "Also send to channel" on thread replies |
| `media/` (`buzz-web.media`) | Generated images and videos boxed beside their info sidebar |
| `files/` (`buzz-web.files`) | The Files page: repository folders as tiles, files beside their sidebar, moving generated files |
| `viewer/` (`buzz-web.viewer`) | Attachments opened beside the conversation, as Files shows them |
| `channel-admin/` (`buzz-web.channel-admin`) | Clear channel, for a channel's owners and admins; Clear conversation, for a DM's people |
| `channel-tasks/` (`sumit-m.buzz-tasks`) | A task board for each channel, from the Tasks button in its header. Built from [buzz-tasks](https://github.com/sumit-m/buzz-tasks), its own repository and usable in any Buzz: change it there, then run `channel-tasks/update.sh` |
| `agent-colours/` (`buzz-web.agent-colours`) | Your agents' avatars in different colours until all nine tints are used |
| `key-backup/` (`buzz-web.key-backup`) | Settings → Private key: after the password, the key with Show, Copy and Download |
| `dashboard/` (`buzz-web.dashboard`) | The owner's Dashboard, from a server icon in the account row (shown only to the community's owner): server, community, activity, agents, storage and backups (switch, download, restore) |
| `terminal/` (`buzz-web.terminal`) | `buzz` commands run as yourself, in a drawer below every page (Ctrl+J) |
| `server-agents/` (`buzz-web.server-agents`) | The server's agents in Agents as yours (a hosted agent type), so New message can DM them; Settings → Server agents adds them; Stop, Restart, Activity and Runtime on their profile |

## Layout

A plugin stands by itself: it imports from its own folder, from `shared/` and
from the app, never from another plugin. `plugins/biome.jsonc` refuses the rest.
What several plugins use is in `shared/`:

- `file-server/`: what the file server answers: repositories' files, Folders,
  paths and kinds of file, thumbnails.
- `documents/`: a file of any kind shown, edited or compared, databases
  (`documents/database/`) included. `files/` and `viewer/` put it on their pages.
- `generated/`: generated pictures and videos: the panel an agent publishes,
  each message box's draft of it, the file that says how a picture was made, and
  the sidebar that shows it.
- Beside them the small parts: `store.ts` (a value outside React, and its
  listeners), `profiles.ts`, `relay.ts`, `RepoPicker.tsx`, `ListCard.tsx` (the
  cards, search and order of Files and of Agents), buttons and hovers.

The app's own pages that differ from upstream's as a whole are in `web/app`, such
as Agents (`web/app/agents-page/`), and take upstream's place by `APP_HOOKS` in
`web/vite.config.ts`.

## Texts

- A failure starts with "Unable to…": "Unable to load the file." What a person
  may not do is no failure: "You cannot change this Folder."
- A full sentence ends with a full stop; a label or a status doesn't: "No
  matching rows", "Unable to compare with main" beside a branch.

`shared/sentence.ts` and `failureText` (`shared/file-server/paths.ts`) give a reason its
full stop where it is shown; the file server does it as it answers
(`server/files/reply.ts`), but for SQLite's own messages.

## Dashboard (`dashboard/`)

For the community's owner. The server icon in the account row (a slot the
shell divergence adds, `web/app/account-tile.tsx`) asks
`/api/web/server-admin/attention` every 5 minutes: a refusal hides it, and
its reasons put a red dot on it. The page reads `/api/web/server-admin/dashboard`
every minute. The broker signs these as the viewer
(`web/broker/server-admin.ts`) for buzz-agents' API (`/server-admin/*` in
Caddy), which answers from metrics its root collector gathers each minute,
and checks the owner in the relay database. Backups show only
to the owner of every community on the server. Download and Restore ask
the password that locks the key here (the broker's `verify`; nothing leaves
the browser); a download is a single-use link the browser fetches itself.
Restore puts back everything in the snapshot, for every community on the
server, and the dialog lists them.

## Terminal (`terminal/`)

A drawer below the page, on every page, for one `buzz` command at a time: no
shell, no git, no files. `server/terminal` runs the command beside the relay
and is its credential provider; each signature it wants goes to the broker
(`web/broker/terminal.ts`), which signs as the viewer while the command runs,
and signs in only to this community's relay (`terminal-signer.ts`). Which
commands and options are left out is in `server/terminal/policy.ts`. The
drawer and its button are a slot of the shell (`web/app/shell-drawer.tsx`, a
`LOCAL DIVERGENCE` in `AppShell`), shown when the server says it has the
service (`/buzz-terminal/on`). Output that is JSON is laid out and coloured
(`json.ts`); Tab's suggestions come from `buzz … -h` (`suggest.ts`,
`server/terminal/help.ts`). Commands and output stay in memory. Upstream's own
Terminal opens a shell on the person's computer and is left out of the web
build.

## Server agents (`server-agents/`)

A hosted agent type (upstream's `RemoteAgentType`) whose provider is
buzz-agents on the community's server: it holds the keys and runs the agents.
Adding one (Settings → Server agents, or New agent → Server agent) takes its
existing key from the server, then upstream signs the owner's attestation
(NIP-OA) and writes the owner's kind 30177 record, so every device lists it
and New message offers it. Requests go through the web worker
(`web/broker/server-agents.ts`), which signs them as the owner (NIP-98), to
buzz-agents' API (`/server-agents/*` in Caddy).

Each server agent has an **Activity** tab (upstream's live activity view,
as Builderlab's agents have): its turns, tool calls, thinking and replies,
from the observer frames buzz-acp streams to the owner over the relay
(`BUZZ_ACP_RELAY_OBSERVER`, on in buzz-agents). The channel's "working" row
opens it for that conversation. Live only: frames aren't stored, and the
browser keeps no history, so turns from before the page opened don't show.

Its profile has **Stop** (or **Start** while it is stopped) and **Restart**
before Message, as 0.X's has: they act at once on its process on the
server (the API's `start`, `stop`, `restart`); Stop keeps it off until Start
or the server restarts. Every agent profile shows its actions as square
tiles, as 0.X's panel does (a `LOCAL DIVERGENCE` in `AgentDetails` and
`AgentMessageButton`: the type's `HeroActions` slot, styles in
`web/app/agent-hero-tiles.module.css`). Disable and Enable share one tile
whose ring holds a red dot (turns it off) or a green one (turns it back
on). Disabling archives the agent in its community, and the Agents list
draws every archived agent's portrait in greyscale on its card, its profile
and its panel tab, initials on one neutral grey (`web/app/archived.ts`,
LOCAL DIVERGENCE in `AgentCard`, `AgentDetails` and
`ProfilePanel`; rules in `theme.css`); no palette colour is grey. The
same grey marks its avatar and presence dot on its messages (`MessageRow`),
its DM row and its DM header (`ChannelSidebarItem`/`ChannelSidebarRow`,
`web/app/dm-header-avatar.tsx`). Its one-to-one DM stays in the sidebar
(upstream hides it; LOCAL DIVERGENCE in `ChannelInventory`, whose 12 tests
of that hiding and its archive reads are skipped) and takes nothing new: no
composer (`ChannelsPage`), and thread replies are read-only
(`MessageComposer`). Enable and Disable stay on the agent's page.
A running turn is cancelled from the
channel's working row (the type's `interrupt`): the worker sends buzz-acp an
owner-signed `cancel_turn` control frame over the relay. buzz-acp cancels by
channel and refuses a channel with turns in several threads.

The **Runtime** tab shows the unit's state (since, memory, restarts, last
exit), the harness log (the tail of its journal: buzz-acp and the harness,
refreshed every 30 s, with Copy) and how it is set up (harness, buzz-acp,
permission mode, memory limit and model, read-only from `agents.toml`). The
owner sets, as 0.X's agent profile offered them (`settings.tsx`): who can
send instructions (Only me, Anyone with 0.X's warning, or Selected people,
found in the directory; Only me also lets in the owner's agents set to Only me,
by the server's record of each agent's mode), conversation context (one conversation per
channel or per thread), parallel turns (1–32) and effort, from the levels
the harness advertises for its model (Default first; hidden for a harness
with none, such as grok, mage and imagine). The server keeps them over
`agents.toml` (buzz-agents' `settings` route) and restarts the agent; the
worker forwards the route (`web/broker/server-agents.ts`).

Its **Instructions** tab edits the agent's instructions, which the server
keeps (buzz-agents' API, one file per agent) and buzz-acp gives the agent
every session; saving restarts the agent if it runs. Bestie's switches use
the same provider, so a server Bestie can have "Remembers you".

Bestie's **check-ins** (Hourly notes, Nightly review) run as relay workflows
the owner owns, in the owner's DM with the agent (`checkins.ts`): the relay
runs them whether or not Buzz is open, and each run posts "@agent <wake>"
with the check-in's steps, which wakes the agent as the owner's request.
Upstream runs timers only for local agents; a hosted type's `attention`
provider (a `LOCAL DIVERGENCE` in the agents service and Bestie's
`save.ts` and `BestieTab.tsx`) lets Bestie's switches save them. With the
Workflows plugin on, they show in the DM's workflows.

The browser has no native agent store; `web/app/agents-native.ts` stands in
for it with an empty, keyless one (APP_HOOKS in `web/vite.config.ts`), so
the agents service reads the owner's records instead of staying
"unavailable". Local agent types (Codex) register only in the desktop app.

Names and pictures live in the server's `agents.toml`, so a rename is
refused. Delete is upstream's: the agent leaves every channel and is archived
in that community, and the server stops it and keeps it off. Adding it again
starts it and unarchives it (a `LOCAL DIVERGENCE` in hosted setup,
`src/features/agents/service.ts`, since upstream's providers never hand back
a key a Delete archived); its channels have to be added back by hand.

## Agent panels (`composer/`)

Agents publish their panel on the relay: kind 30078, `d` = `buzz-composer`,
signed by the agent (mage-agent and grok-imagine-agent; see their READMEs).
When the draft mentions or addresses such an agent, the panel shows:

- the Image/Video toggle, and the model, aspect, resolution, count,
  duration and other menus, with the model-switch keep/fallback rule;
- preset and asset menus (group tabs, round voice tiles), which put
  `@handle` into the prompt;
- `@` suggestions for the agent's assets and attached images only: people
  and agents leave the menu while the panel shows;
- in the prompt, as 0.X: known handles in bold amber, unknown ones in bold
  grey, and an attached image's `@imageN` as a pill with its thumbnail and
  "Image N";
- tiles for the prompt's asset handles in the composer's attachment strip,
  after the files, each with a remove button that takes that handle out of
  the prompt (a dashed "Not found" for one the agent doesn't list);
- Insert on an attached image (hover), which puts its `@imageN` into the
  prompt, for models that take references;
- Save to repository, as 0.X: an icon until one is picked, then a menu of
  the channel's repositories and, for one, its folders (from the repository
  server, kept in memory a minute) under a "Filter or new folder" box that
  also creates a folder.

Each channel starts from its last request (browser `localStorage`, the same
keys as 0.X): the first mention in a composer brings back its picks, and its
prompt while the draft has none. After a send the mention stays in the
composer and the panel shows the request just sent. On send, the message goes out with the hidden
`["buzz-composer", harness, json]` tag the agents read; the panel refuses to
send what the agent can't take (too many images, a video too short to
extend).

The plugin API hands each contribution only part of the draft, so five
contributions share one store (`drafts.ts`):

| Contribution | Gives the plugin |
|---|---|
| Toolbar tool (draws nothing) | Recipients, the insert and clear commands, the attached files |
| Annotator | The draft's text; marks its handles (colour, image pills) |
| Accessory above the composer | The panel |
| `@` suggestion supplement | Asset suggestions, in place of people |
| Send gate | The refusal, then the message again with the tag |

## Generated media (`media/`)

A message with an image or video and a `.json` of the same name (as the
agents post them) renders through a message renderer:

- each image or video boxed at up to 512×720, top-aligned beside its
  sidebar, 10px apart; the sidebar wraps under it when the message is
  narrow;
- the sidebar: the prompt (assets it names above it, handles highlighted),
  Copy Prompt, Edit, Regenerate, Save, Download, the sidecar's fields and
  the sources an edit started from;
- the sidecar's file card hidden. The sidecar is matched by its file name:
  on Linux the agents post it as `application/octet-stream`.

**Edit** loads the request into the conversation's composer in place of
what it held: the mention, the prompt, the sources as attachments and the
panel set from the sidecar. **Regenerate** sends it again, top level in the channel. Both save to
the repository folder the file is in when the lookup (`files/Location.tsx`)
finds it within 3 s, among the channel's own repositories; in a DM they
save nowhere (a solo channel has its own repositories and Folders).
**Save** (the folder icon) opens the message box's picker, the channel's
repositories and Folders and then a folder in one, read when it opens, and
saves a copy there: the image or video and its sidecar as the message holds
them, wherever the file was saved before. A repository takes them as one
commit by the viewer on its branch, pushed with their token, so the relay
decides whether they may (`/api/web/repo/save`, the files service's
`save.ts`); a Folder as two uploads. A file of that name already there is
left alone and said to be there. The outcome shows as a toast.
**Download** saves the image or video.

## Files (`files/`)

A page in the sidebar listing the repositories bound to the viewer's
channels, laid out as the Agents page: a Repositories title (the Agents
page's tab label without its pill, after the repository glyph), New
repository on its right (Create a new repository opens 0.X's Create
repository in the page: a name and the access channel), and 0.X's cards: the
name, then owner/repository and the default branch (the `HEAD` of the
relay's kind 30618 ref state). A repository the viewer owns has a shield,
then a delete button; the shield (`AccessMenu.tsx`) moves it to another
channel they've joined (not DMs or archived ones; a Solo chat counts as a
channel, the private place for a repository), history and all;
that channel's members then have access. A repository of an agent the
viewer owns has the delete menu alone: the relay lets an agent's owner
delete it, not move it. The worker signs these
(`/api/web/repo/announce` and `/api/web/repo/delete` in
`web/broker/repo-files.ts`): upstream's broker signs neither a kind 30617
announcement nor its kind 5 deletion. A new repository is protected so
that members push, no one rewrites a branch, no one deletes `main`, and
channel admins delete the others (agents' repositories still lock every
branch against delete). The title's and
cards' glyph and the shield are 0.X's, Lucide's folder-git-2 and
shield-check (`icons.tsx`).

A repository opens in 0.X's repository view (`RepositoryPage.tsx`): Back and
the section pills (Overview, Branches, Files, Commits, Tasks, Reviews,
Channels, Contributors), each under its rounded title row (glyphs `FilesIcon` and
`CircleDotIcon`, LOCAL DIVERGENCE in `icons/index.ts`). Overview is the
README; Commits lists the latest 100 with the default branch and opens a
commit's diff; Tasks and Review list the repository's issues and pull
requests with their state, and open one in place (`WorkItems.tsx`): its
description, Close, Mark done or Reopen for its author or the repository's
owner, a review's commit, and the discussion with a comment box; Tasks has
0.X's Create task (+ on its title row) in the page. The worker signs tasks
(1621), states (1630–1632) and comments (kind 1 notes rooted on the task, as
0.X wrote them; the relay refuses NIP-22 1111) through `/api/web/repo/item`.
The header's picker (`Branches.tsx`) chooses the branch or tag that
Overview, Files, Commits and Contributors show (the route's `ref`; the
default branch without one), and starts a branch from a name that matches
none. Branches lists every branch and tag as the relay lists them
(`/api/web/repo/refs`): its commit, whether the announcement's
`buzz-protect` rules protect it, and its review; a member starts a branch
or opens a review (kind 1618) from one, against the default branch, and a
channel admin deletes one that isn't the default, also from the merge
dialog. Each is a push with the member's own token, so the relay decides
and its reason is shown. A repository still announced with the earlier rule
(no branch deleted by anyone) offers its owner the change to the current
one. Contributors counts commits by author name (matched to a loaded
profile for its key), and their reviews and tasks. No right panel: its Remote, Fetch and
Terminal are a local clone's. Upstream's repository page sends a repository,
task or review here: `web/app/repo-page.tsx` stands in for `RepoPage.tsx`
where `src/bundled/repos/index.tsx` imports it (APP_HOOKS) and resolves the
visit to this page, so Back skips it. The Files section shows its folders,
with a Tiles/Details toggle (0.X's `localStorage` key, tiles by default).
Beside the path: the folder's item count. The `dates` read runs in both
views:

**Previews in a review** (and on a commit's page): an eye after each changed
file's name opens it as it is in that version, in tabs at the right
(`files/PreviewTabs.tsx`, the host's own tab row), over the chat, which comes back
when they close. Their right-click menu is a chat's side tabs' (`tabMenu`, which
`panels.ui.Workspace` takes as a LOCAL DIVERGENCE), with a Close tab upstream
lacks (a LOCAL DIVERGENCE in `ui/Tabs.tsx`). `DiffViewer`'s `fileAction` is a LOCAL DIVERGENCE; a file without
a diff, such as a picture, gets a row (`shared/patch-files.ts`). Files attached to
a review or an update (`buzz pr open|update --file`, `imeta` tags as a message's)
are cards under its text (`files/Attached.tsx`).

**Links in chats** (`files/LinkCard.tsx`, `files/linked.ts`): a link to a
repository, commit, task, review, Folder or subfolder shows its name, with a
short card below the message. A message that is only the link is the full card.
Both Buzz's links (`buzz://repo|issue|pr`) and Files' (`buzz://plugin`) work.
A single file or archive has its own card (`files/LinkedFile.tsx`). A link to
something missing, or that the viewer can't open, has no card. Cards read
what they show when they come on screen: tasks, reviews and repositories
together from the relay, the rest from the repository and Folder server. A
commit is read once. Copy link on a commit, task or review, on its page and in
its list, copies Buzz's link.

A message that says a review was opened or merged is that review's card. A box
offers to post it in the repository's channel wherever a review is opened or
merged, the commit form included; marking a draft ready always posts it. Never
in a Solo chat, where it would wake the agent. Without this plugin the message
reads as text.

- details: 0.X's rows, each with a tinted icon, its latest commit (subject ·
  author; a folder's is its newest file's), the size and when it changed; the
  repository server's `dates` read returns each file's latest commit;
- tiles: folders and other files as the chat's HTML attachment card (an
  icon tinted as the details', the name, then a folder's item count or a
  file's size and when it changed), as wide as a column of the images and
  videos below, which sit in a masonry grid that keeps each one's shape, videos with a play badge, the
  sidecars hidden;
- folders starting with a dot left out, but for `.agents`, which holds the skills
  of a repository or Folder;
- thumbnails drawn in the browser from the file's bytes (an image on a
  canvas, a video's first frame), two at a time as tiles scroll near the
  view, and kept in memory by blob id (the latest 500), never on disk;
- a file: an image or video as wide as the free space, capped at the visible
  height, beside the info sidebar (as in messages) when its `.json` is
  there, the pair centred; Previous and Next over its edges on hover (always
  on touch) and the arrow keys step through the folder's other images and
  videos in the list's order, the keys left to a focused video player; audio
  in a player; a PDF in the browser's own viewer, with no size
  cap: streamed into a frame (a frame's load goes through the service
  worker, an `<object>`'s doesn't), except in Firefox, whose viewer won't open
  a service-worker PDF, so it reads the file into a blob shown in an
  `<object>`; any other file read as
  text unless it is a known binary type, holds a NUL byte or passes 5 MB,
  which download instead;
- the stylesheets, scripts and pictures an HTML page names beside itself are read
  from the same Folder or version and written into it (`shared/documents/page-files.ts`), as
  the viewer lets a page load nothing;
- text views (`shared/documents/DocumentView.tsx`, shared with the viewer): Markdown
  rendered (web links in a new tab, images beside the file loaded from the
  same repository or Folder, HTML in it as the Markdown it stands for,
  `shared/documents/markdown-html.ts`, titles as GitHub's), CSV and TSV as a table
  (first 1,000 rows), SVG as its picture, HTML as in the viewer, each with
  a Source toggle; JSON highlighted; anything else as code with line
  numbers, coloured by the diff viewer's Shiki worker (`@pierre/diffs`
  `File`) when `src/bundled/diffs/grammars.ts` has its language and the file
  is under 1 MB (we add c,
  cpp, csharp, csv, lua, markdown, php, powershell, ruby and swift there as
  a LOCAL DIVERGENCE), plain past 20,000 lines.
- archives (`ArchiveView.tsx`): a zip, tar, tgz or gz, and whatever else
  the server's bsdtar reads (7z, rar, iso, tar.xz and more; the server's
  `/buzz-files/capabilities` lists them), opens like a folder: the path goes
  on into it, and its files open in the views above with their own download.
  The file server reads it from the Folder's disk or the repository's clone
  (`server/files/archives.ts`), with no size cap; a nested archive is a
  download. In a Folder the viewer can change, an archive's menu has
  Extract to "<name>/" (a new folder, `name (2)` when taken) and Extract
  Here (files already there stay, and the extracted ones take new names);
  the server unpacks it, skipping links and paths that leave the folder, up
  to 20 GB, 100,000 files or an hour, with progress and Cancel.
- SQLite databases (`files/database/`), by their extension (`paths.ts`) and
  then by what the server finds in the file: tables and views in a list, each
  with its rows (100 a page, sorted, filtered, saved as CSV; a row opens
  whole beside them, and a foreign key opens the row it names), its columns
  and its SQL; Query runs one SELECT of the member's own. Everything is read
  on the file server (`server/files/sqlite.ts`), which never changes the
  database and has no size cap, but stops a query after 30 seconds. Colours
  each have one meaning (`Database.module.css`), in the SQL, the types and an
  open row. Queries are kept only while the database is open. One inside an
  archive is a download. Icons: LOCAL DIVERGENCE in `icons/index.ts`.

- a Folder's file operations ask as little as they can: New folder makes
  `New Folder` (or `New Folder (2)`) and names it in place; an upload or an
  Extract Here onto a taken name keeps both; only Move and Delete open
  a dialog. Failures and notices are toasts. Uploads show a card over the
  page's corner with the batch's progress and Cancel; the bytes come from
  the file server (`upload/progress`), since the broker hands it the whole
  file and the browser sees none of the sending.

- live: a push from anyone (an agent saving, a move, a teammate) reads the
  repository again within a second, through the worker's own relay
  subscription to the repository's state; the images and videos it adds or
  changes get their thumbnails made in the background;
- a file or folder moved or deleted elsewhere falls back to the nearest
  folder that still has files, saying so;
- sort by name, last changed, created or size, either way (0.X's choices and
  `localStorage` key), folders first; dates come from the history this
  browser holds (100 commits), so older files date from the oldest of those;

A generated image or video in a repository or Folder shows its sidebar
with Copy Prompt and Download; Edit and Regenerate are on the message in
its conversation, where the channel sees the work.
Reads come from the host's `projectGit` (file lists) and the worker's
`/api/web/repo/blob` (bytes), as the signed-in user. Both reach the
repository server next to the relay (`server/files`); the browser
keeps no copy of a repository.
See [web/README.md](../web/README.md) and [deploy/README.md](../deploy/README.md).

### Links to Folders and files (`files/page.ts`, `files/FilesLink.tsx`)

A Folder, a subfolder or a file, in a Folder or a repository, has a Buzz link:
`buzz://plugin?id=buzz-web.files&page=files&route.<key>=<value>`, the keys
being the page's own address (`folder`, `path` ending in `/` for a directory,
`file`, `archive`; `owner`, `dtag`, `path`, `ref` for a repository). It names
no community, as message links don't, and gives no access: whoever can't
reach the Folder sees that it isn't available. Copy link is in the path row
and in each item's right-click menu; a chat shows the link as the item's icon
and name.

### Agent chat in a repository or a Folder (`files/chat/`)

A chat button at the right of a repository's or a Folder's header opens a
pane beside the page, as 0.X's project agent panel: the conversation and
the host's composer, with Close over the pane's top corner and no header
row. It shows
where there is a bound channel that isn't a DM, and whether it is open is
remembered. One hook serves both pages (`side.tsx`); what differs is the
subject (`view.ts`): its id, its tags and what Preview lists.

- **Where it runs:** one thread in the repository's bound channel, never a
  DM (repositories are reached only through their channel). The pane shows
  that thread alone, through the host's embedded thread
  (`ctx.conversation.ui.Thread`), so rows, composer, mentions, attachments
  and our other plugins work as in a channel. The agent is whoever the
  question mentions; the thread's composer keeps follow-ups addressed to
  it.
- **A Solo chat's repository** has the chat too. The host shows a Solo
  chat's threads and continues none, so there the pane adds its own reply
  box under the thread (the host's composer on the thread's root), starting
  addressed to the agents the member's latest message there named, as the
  host's does. The Files lists and the channel choices take Solo chats as
  channels (`holdsFiles`, `manage.ts`); only a DM has no chat.
- **The first-question box starts empty.** It is the channel's own
  top-level draft, so the chat's composer tool clears it as it opens, which
  also empties text left unsent in the channel; the host then seeds it with
  the agent last addressed there. Clear conversation also shows beside
  Close when the first question is gone, since the thread then has no
  composer.
- **One conversation per repository or Folder**, continued until Clear
  conversation: the first question's id is kept in `localStorage` per
  community, member and subject (`pointer.ts`), a pointer and not content,
  as 0.X kept its own. A pointer from before its subject moved channel is
  dropped.
  The composer reports a question's id as it goes out, so the pane waits
  for the relay to have it before mounting the thread.
- **What the member has open** rides every message of the chat as tags
  (`view.ts`). A repository's: `buzz-repo-chat` (its address, also the
  marker the agent runner reads), then `buzz-repo-tab`, `-branch`,
  `-archive`, `-path`, `-item` (a task's or review's event id) and
  `-commit`. A Folder's: `buzz-folder-chat` (its name, the marker), then
  `buzz-folder-archive` and `-path` (the file or directory open). Ids and
  paths only, one line each and at most 1,024 characters: names, titles and
  paths are written by other people. Preview message context, in the
  chat's composers, lists them; Clear conversation sits beside it.
- **How the tags get on:** `web/app/outgoing-tags.ts` keeps tag sources. A
  send gate that keeps nothing (`files/tags`) offers a source's tags to the
  message the host publishes in the same tick; the composer and link
  preview gates, which keep a message and publish it later, publish through
  `publishHeld`, which adds them too. Only one gate keeps a message, so a
  gate of our own could not be the only way in. A reply is the chat's by
  its thread; the first question has none, so it counts while the chat's
  composer was the last thing the member touched (`source.ts`).

## Document viewer (`viewer/`)

An attachment the viewer opens (by its name, else its type, as the relay calls
Markdown that starts with HTML a page; `viewKind` in
`shared/documents/document.ts`: the agents post JSON as `application/octet-stream`)
shows as 0.X's file card (icon, name, size and an eye), and the eye opens it
beside the conversation, as a dialog or a side tab. The tab is titled with
the file's name and a document icon; its toolbar sits at the end of the tab
row (found through the tab's `aria-labelledby`, while that tab is selected)
and the file runs edge to edge below, in the chat's colour in dark. It shows
what Files shows in the browser, with the same views:

- HTML in a sandboxed frame (`allow-scripts` only, so an opaque origin with
  no forms, popups, dialogs or navigation) that runs the page's own inline
  scripts, and a content policy with no network: scripts, images, fonts and
  styles only from inside the page, so no `<script src>` loads. Decided
  2026-12-13: interactive HTML files are worth it; a slow script costs only
  speed. With a Source toggle;
- JSON pretty-printed and highlighted;
- Markdown rendered, CSV and TSV as a table, SVG as its picture (an image
  made from its text, where its scripts don't run) beside the code, each
  with a Source toggle;
- code and plain text highlighted: a list of extensions and names
  (`Dockerfile`, `Makefile`…) and `text/*` types, since "not binary" can't be
  told from a name; a file that reads as binary says so;
- PDF in the browser's own viewer, read whole into a blob first (the relay's
  media route doesn't say it is a PDF; Files' Firefox path shares
  `shared/documents/Pdf.tsx`);
- a download button. Text files over 5 MB only download.

A SQLite database opens as in Files: the file server copies the upload from the
relay while it is in use, with a token signed for that file
(`web/broker/media-files.ts`). Zip and other archives open only in Files.

A link in message text to such a file on this server (where
the relay keeps media) gets the same card under the message, pictures and
videos too, and clicking
the link opens the file there too: the document panel claims the link, as
the file needs the signed-in session a plain browser tab lacks. An upload's
address holds a hash and, for most text, `.bin`, so its name comes from what a
message calls it (`viewer/link-names.ts`, fed by `web/app/fold-hooks.ts`).

A link to one file of a Folder or repository gets a card as well
(`files/LinkedFile.tsx`), whose eye opens it beside the chat; the link itself
opens Files. One to a folder, an archive's inside or a file that is gone has none.

Cards (`viewer/DocumentCard.tsx`) and Files' tiles and details share the icon and
tint of a type of file (`shared/FileIcon.tsx`; three icons are a LOCAL DIVERGENCE
in `icons/index.ts`); a picture's or video's card shows it small.

Generated media's sidecars stay hidden: `media/` claims them first.

## Clear channel (`channel-admin/`)

"Clear channel" in red in a channel's menu, in the sidebar and the
channel header alike (a `sidebarRows` menu item, with `EraserIcon` added to
the icon gateway as a LOCAL DIVERGENCE), for its owners and admins; in a
DM's menu it is "Clear conversation", for any of its people (our relay
lets any DM member clear the DM). It opens
0.X's confirmation dialog, with 0.X's wording, from a host the plugin mounts
once (the menu unmounts as it closes). After a
confirmation, the worker signs a kind 9010 and publishes it (upstream's
broker signs only its own kinds); our relay build removes every message in
the channel, keeping the channel and its members, and sends open apps a
kind 9005 it signs itself listing them. Every app with the channel open,
the clearing one included, drops the messages at once (checked across two
browsers: within 10 ms); nothing older comes back after a restart, since
channel messages are cached per tab only.

## Agent colours (`agent-colours/`)

An avatar without a picture takes one of the theme's nine tints from a hash of
its name (`web/app/avatar-tone.ts`), so agents can share one. This plugin
hands the selected community's agents, in the agent list's order, to
`assignAgentTones`: each keeps its name's colour when it's free, otherwise
takes the next free one, until all nine are used, then the same again for
the next nine. Grey, the palette's tenth, is kept for what is disabled, so an
archived agent takes no colour. Adding an agent moves no other; removing one can move those
after it. `Avatar` reads the colour with `useAvatarTone` (its LOCAL
DIVERGENCE), so the same name gets it everywhere: cards, DMs, messages.

The tints come in two sets, Pastel (One Dark and One Light's hues, the default)
and Vivid (OpenBoard's), chosen per device in Settings, Appearance, Color
palette (`web/app/tint-palette.ts`, its row a LOCAL DIVERGENCE in
`AppearanceSettings.tsx`). Files' cards, one tint per channel, and its icons
paint with the same set.

## Private key (`key-backup/`)

Settings → Private key, the backup for the key the sign-up made (its Save
your key screen shows the key once). Upstream's Profile key menu reads the
key from the desktop app's keychain, which the browser has none of; the
broker keeps it in IndexedDB, encrypted with the user's password
(`web/broker/vault.ts`). The card asks for the password, then calls
`__BUZZ_WEB__.revealKey` (the broker's `reveal`, set in
`web/broker/client.ts`) and shows the key partly hidden with Show, Copy,
Download and Done. It leaves the screen when the tab is hidden. Without
`revealKey` (any host but the web client) the card isn't registered.

## What they need from the host

Places the plugin API has no contract for. Each sits in one file, so an
upstream change that breaks them breaks there:

- **The selected community** (`web/app/community.ts`): files, media, viewer
  and channel-admin inject upstream's `communityReader`. Routes to the web
  worker (`/api/web/*`) carry the selected community (`inCommunity`), and
  the viewer matches links to that community's server (`communityOrigin`),
  so they keep working after the app switches community in place.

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

- **Composer commands** (for Edit and tile removal): `clearText` on the
  composer tool's commands, a LOCAL DIVERGENCE in
  `src/features/conversation/contracts.ts` and
  `src/features/messages/MessageComposer.tsx`. It empties the text and its
  mentions and keeps files; removing a tile empties the draft and inserts it
  again without the handle (mentions as mentions, line breaks as breaks).
- **Panel tiles, Insert, handle marks and asset-only `@`** (LOCAL
  DIVERGENCEs): `ComposerAttachments.tsx` (given `stripKey` by
  `MessageComposer.tsx`) shows the tiles and Insert the plugin puts in
  `web/app/composer-strip.ts`; a `"handle"` annotation kind with `known`,
  `image` and `display` (`contracts.ts`, drawn by `composer-annotations.ts`
  as `data-composer-handle` / `data-image-ref`, styled in `theme.css`); and
  `exclusive` on a supplement's result (`contracts.ts`, `completion.ts`,
  `ComposerCompletions.tsx`) hides the people rows and stops Space from
  completing a person. The pill hides the handle's text rather than
  replacing it, so the caret steps through it one character at a time.
- **Solo's queued follow-ups** (LOCAL DIVERGENCE in `MessageComposer.tsx`):
  send gates see a follow-up before it queues, so a panel request carries
  its tag. A gate that takes it sends it at once, ahead of the queue; media
  agents queue their jobs themselves.
- **Clear channel in unread counts** (LOCAL DIVERGENCE in
  `src/features/relay/unread.ts`): `channelOwnership` gives a relay-signed
  kind 9005 its one `h` channel, so badges and Activity rows go when a
  channel is cleared (upstream drops a deletion naming messages it never
  loaded).
- **0.X look** (`web/app/theme.css`, defaults in `web/broker/client.ts`,
  query rewrite in `web/vite.config.ts`): One Dark Pro colours in dark and
  One Light in light (0.X's pair, derived as its `adaptive-theme.ts` does,
  with 0.X's Blue accent in both), 0.X corners, sidebar and chat styles over
  upstream's tokens and selectors; the rules read the `--zx-*` roles, so
  both modes share them: a rule for one mode alone is a role missing its
  other value. Also 0.X's Jump to latest pill, day dividers as
  0.X's pill on a line (no calendar), the pinned day pill that floats at the
  top of a scrolled history (`web/app/floating-day.tsx`, rendered by a LOCAL
  DIVERGENCE in `src/features/messages/ChannelTimeline.tsx`), and Starred's
  star after its name. Two LOCAL
  DIVERGENCEs feed it: `src/shared/design-system/ui/Avatar.tsx` tags a
  monogram with its colour slot (`web/app/avatar-tone.ts`), and
  `src/features/messages/MessageRow.tsx` marks the viewer's rows
  (`data-viewer-author`) for the accent avatar. The action bar's placement
  rides on `scroll-margin-block-start`, which `useFloatingActionBar.ts` reads
  as its overlap with the row.
- **Plugins page** (`theme.css`): the title row is followed by the All
  and Installed tabs, without upstream's large intro; a category's page has
  Back, then its name, icon and count where upstream says "Core"; category
  cards show no screenshots. Section titles carry their card's icon, on
  Installed too, which says "Core" only beside "Added by you" (LOCAL
  DIVERGENCEs in `src/app/Settings.tsx`). Bundled plugins show a line icon on a plain tile
  instead of upstream's artwork (`web/app/plugin-icons.ts`, LOCAL DIVERGENCE
  in `Settings.tsx`); one missing from that list shows its category's icon.
  A plugin's details have no title bar text or Core badge; its icon and name
  sit level with the screenshot (`theme.css`, LOCAL DIVERGENCEs in
  `PluginOverview.tsx`, `PluginDetailHeader.tsx` and `Settings.tsx`).
  Our plugins share a Web category (LOCAL DIVERGENCE in
  `src/app/plugin-categories.ts`): give a new one
  `"discovery": { "category": "web", "tags": [] }` in its manifest.
  The rules match `[data-manage-plugins-page]` and its markup, so look at the page
  after a rebase.
  Community Marketplace isn't offered (`web/app/bundled.ts` leaves it out of
  the list): it finds plugins to install, and a browser can't load an
  external plugin. Agents' Marketplace tab is hidden for the same reason.
  Moderation (`buzz.relay-staff`) is left out the same way: its relay admin
  calls exist only in the desktop app, so a browser could only show it as
  Unavailable.
- **Link previews** (`plugins/link-previews`, in place of upstream's
  `buzz.web-previews` module; `web/app/bundled.ts`): a browser can't read
  other sites, so the folder server reads a linked page once while it is in
  the composer (`server/files/preview.ts`), the thumbnail goes up as relay
  media, and the message carries the card as a `link-preview` snapshot tag
  (`web/app/message-attachments.ts`). Readers draw it from the tag, noted as
  the fold reads each event (`web/app/fold-hooks.ts`); messages without one
  show no card. Thumbnails go up as PNG: the relay refuses Chromium's canvas
  WebP and JPEG for their metadata chunks.
- **Upstream's card sidebar, our chat layout** (one LOCAL DIVERGENCE commit,
  "revert the floating chat layout of #3972"): the sidebar is upstream's
  cards (Plugins, Solo, Favorites, Channels, DMs), but the conversation keeps
  our panel and shell rather than #3972's floating sheet on the tint. Cards sit
  6px apart and the first meets the conversation's top (`theme.css`).
- **No app dock** (LOCAL DIVERGENCEs in `src/app/shell/AppShell.tsx`,
  `ProfileButton.tsx` and `src/app/App.tsx`): upstream's Plugins card lists
  the pages (Agents, Files, and Bestie under All plugins). Bestie's row
  shows Tabler's heart-handshake (`BestieIcon`, LOCAL DIVERGENCE in
  `icons/index.ts`, and in `presentation.ts`) and the agent's name in the
  rows' own style, not its avatar (LOCAL DIVERGENCE in
  `BestieNavigation.tsx`). The row shows only once an agent is set as Bestie,
  not as Create an agent before (LOCAL DIVERGENCEs in `bestie-context.ts`,
  `BestieNavigation.tsx` and `PageNavigation.tsx`). 5 tests in
  `BestieNavigation.test.tsx` look for the avatar or the Create an agent row
  and are skipped. Choosing another Bestie, or a remote agent as one,
  switches at once with no confirmation (LOCAL DIVERGENCE in
  `src/bundled/agents/BestieChoice.tsx`; 8 tests in `BestieTab.test.tsx`
  and 6 in `AgentsPage.test.tsx` click through the dialog and are skipped). In
  Agents, the Bestie's card is marked by Bestie's icon alone, with no pill,
  star or label (LOCAL DIVERGENCE in `AgentCard.tsx` and
  `AgentCard.module.css`; a test in `AgentsPage.test.tsx` looks for the
  label and is skipped), and a remote agent's card shows its type's icon (the
  cloud, for a server agent) at 32px in the lower-left corner in place of
  its summary line (a `badge` slot on `AgentCard`, LOCAL DIVERGENCE in
  `AgentsPage.tsx`). The team editor is laid out as 0.X's Create team
  dialog: "Create team" and its description over a rule, the agents as a
  bordered list of checkbox, avatar and name, Cancel and Create team at the
  end (LOCAL DIVERGENCE in `AgentsPage.tsx` and
  `AgentsPage.module.css`; `AgentsPage.test.tsx` tests that look for "New
  team" or "Members" are skipped). A team has a description, not instructions,
  as 0.X's: the text stays in the team's `instructions` field so the
  synced format is unchanged, but `teamPrompt` no longer gives it to its
  agents (LOCAL DIVERGENCE in `src/features/agents/service.ts`; a 1.x
  desktop client still would; one `service.test.ts` test looks for the
  instructions in the prompt and is skipped). The team editor shows no Previous
  versions: a team is only a convenience for adding several agents to a
  channel. New agent and New team always sit beside the tabs; an empty Agents
  or Teams tab shows an empty-state card instead of tiles (Teams with a big
  robot and a smaller one, `web/app/team-robots-icon.tsx`; 5 tests in
  `src/bundled/builderlab/index.test.tsx` look for the old "Create your
  first agent" tile and are skipped). Marketplace is hidden (its tab and the empty page's
  Explore the marketplace tile). The tabs read Agents and Teams, as pills
  in the page header's type with the selected one filled (`theme.css`;
  `AgentsPage.test.tsx` tests that find "Your agents" or "Your teams"
  are skipped). Create agent opens in the page with the team form's look, not as
  a dialog, and without the avatar picker, so a new agent shows initials
  (an `inline` mode on `AgentCreateDialog`, LOCAL DIVERGENCE in
  `AgentCreateDialog.tsx` and `AgentsPage.tsx`; requests, cards and
  proposed edits still open the dialog; tests that create through the
  dialog are skipped). An agent card's link opens Create agent in the page too
  (`inline` on `AgentCardCreate`, LOCAL DIVERGENCE; 2 agent-card tests in
  `AgentsPage.test.tsx` look for the dialog and are skipped). New agent's menu has
  no Import an agent, and an empty Agents page has no tiles (LOCAL
  DIVERGENCE in `AgentsPage.tsx`; 13 tests in `AgentsPage.test.tsx` that
  import from those tiles are skipped). Every editable
  field is outlined, as 0.X's are: inputs, field-style selects, text areas,
  input groups and search fields have no inset fill and a border in the
  border colour that focus still takes over (`web/app/theme.css`); inline
  title edits, chips and the search palette keep their look;
  a page without a sidebar of its own keeps the Messages sidebar beside it;
  the sidebar ends in 0.X's account row (avatar, name, community), whose
  menu's community submenu switches, copies the URL, opens Community
  settings, leaves, removes or adds a community; the last three run the
  picker's own dialogs through its `request` prop (LOCAL DIVERGENCE in
  `src/features/communities/CommunityPicker.tsx`). The floating New button
  is hidden (`theme.css`); each section's + creates. Upstream's
  `AppShell.test.tsx` has 11 tests that look for the dock and are skipped.
- **No remote agent introduction** (LOCAL DIVERGENCE in
  `src/bundled/agents/AgentCreateDialog.tsx`): creating a remote agent (a
  server agent included) skips "Meet your remote agent" and creates it at
  once. 6 tests in `AgentCreateDialog.test.tsx` step through it and are skipped.
- **No Change avatar** (LOCAL DIVERGENCE in `src/bundled/agents/AgentDetails.tsx`):
  an agent profile's ⋯ menu has Change name only. 3 tests in
  `AgentDetails.test.tsx` and 2 in `AgentsPage.test.tsx` open the avatar
  editor from it and are skipped.
- **Agent profile tab kept** (`web/app/agent-tab-memory.tsx`; LOCAL
  DIVERGENCEs in `src/bundled/agents/AgentTabs.tsx` and
  `src/app/shell/AppShell.tsx`): the tab last open in an agent's profile opens
  the next agent's, so clicking through agents keeps Runtime or Settings in
  view; an agent without that tab opens its first. The shell keeps it, so
  `AgentTabs` alone (its tests) opens the first tab as upstream does.
- **Membership** (Settings → Community admin): without a QR code (the web
  build has none) the Invite tab's link and settings use the full width, and
  the expiry and uses choices end in line with Copy link (LOCAL DIVERGENCE
  in `CommunityAdmin.module.css`). Links lists only the invite links that still
  work (a revoked, expired or used-up link leaves the list) as a bordered
  table that scrolls on its own in whole rows, under a heading in the Revoke
  a link label's type with a reload icon (LOCAL DIVERGENCEs in
  `CommunityAdmin.module.css` and `InviteLinks.tsx`). Revoke acts at once,
  with no confirmation (LOCAL DIVERGENCE in `InviteLinks.tsx`; 8 tests in
  `CommunityAdmin.test.tsx` click through the dialog and are skipped). Dialogs draw
  their borders one step lighter in dark mode, as the standard border nearly
  matched their raised background (`theme.css`).
- **0.X menu look** (`theme.css`; LOCAL DIVERGENCEs in
  `src/bundled/channels/ChannelInventory.tsx` and `ChannelLifecycleMenu.tsx`):
  a channel or DM's right-click menu falls into 0.X's groups (copy and
  move, read state, preferences and plugin actions, lifecycle) with
  edge-to-edge dividers, and Leave and Delete take 0.X's red (#9a353d)
  while hovering grey like the rest. Leave stays hidden from a channel's
  last owner, as upstream has it (the relay refuses that leave). A channel's
  Delete and Leave confirmations take 0.X's wording (LOCAL DIVERGENCE in
  `ChannelLifecycleDialog.tsx`; Solo chats keep upstream's); 22 tests in
  `ChannelLifecycleDialog.test.tsx`, `ChannelLifecycleMenu.test.tsx` and
  `ChannelsPage.solo.test.tsx` look for upstream's titles and are skipped.
  The Channels section's arrow follows its name like the other sections,
  and Team is named Channels
  as in 0.X (LOCAL DIVERGENCE in `sidebar-sections.ts`; a test each in
  `sidebar-sections.test.ts` and `PrimarySidebar.test.tsx` looks for
  "Team" and is skipped).
- **0.X channel header** (`theme.css`; LOCAL DIVERGENCEs in
  `src/bundled/channels/ChannelHeaderIdentity.tsx` (`icon`),
  `ChannelsPage.tsx`, and for Solo chats `ChannelMembersDialog.tsx` (`icon`
  passed through) and `SoloHeading.tsx`): a channel or Solo chat's header
  shows its sidebar glyph in place of member avatars (a DM with one person
  shows theirs as its sidebar row does, agents included, from
  `web/app/dm-header-avatar.tsx`; upstream's avatars leave agents out), a
  16px semibold title
  and no rule below; the conversation card has all four corners rounded.
- **0.X sidebar avatars** (`theme.css`; LOCAL DIVERGENCE in
  `ProfileButton.tsx`): DM rows, the account row and the profile menu
  paint a pictureless avatar as 0.X's ProfileAvatar does (accent initials
  on accent tints), not the chat's nine tints; a nameless account shows
  its key-tail initials (`keyInitials` in `avatar-tone.ts`) where upstream
  shows a person icon, so one `ProfileButton.test.tsx` test is skipped.
- **0.X right panel toggle** (`src/app/shell/ShellPaneToggle.tsx`; LOCAL
  DIVERGENCEs in `AppShell.tsx`, `ChannelsPage.tsx`, `PageTabs.tsx`,
  `BestieConversation.tsx` and `AgentsPage.tsx`): one tab pane toggle sits
  at the right of the top row, always shown and disabled when the page has
  no pane; the page on screen registers its pane through `useShellPane`
  (Agents closes its profile pane and reopens the last agent's). Every page
  and pane header takes the channel header's look (`theme.css`).
  Bestie's header is a DM's: the 32px avatar and name, opening its members
  (LOCAL DIVERGENCE in `BestieConversation.tsx`). The pages' own toggles
  (main header, Solo heading, the pane's tab strip) are gone, so one
  `PinnedBestie.test.tsx` test that clicks them is skipped, and the
  `tests/browser` journeys that do fail.

- **Plain address bar** (LOCAL DIVERGENCE in
  `src/features/navigation/browser-history.ts`): visits no longer write
  `#buzz=<target>` into the URL; each one's target stays in its history
  state, so back, forward and reload work as before. An opened or pasted
  `#buzz=` link is followed, then dropped from the address bar. A bookmark
  or a copied address opens Home. One `browser-history.test.ts` test that
  reads the address is skipped, and the `tests/browser` journeys that do
  fail.

- **Relay info in the browser** (`web/app/relay-native.ts`, through
  `APP_HOOKS` in `web/vite.config.ts`): the agents service and workflow
  agent mentions read a community's NIP-11 document with `fetch`, as
  upstream's `nativeRelayInfo` asks the desktop app for it. Without it
  Agents never learned that the relay syncs teams, and New team failed
  with "Can't tell yet whether … syncs teams".

- **Solo agent picker** (LOCAL DIVERGENCE in
  `src/bundled/mentions/MentionPicker.tsx`): one agent shows as several do,
  its avatar and the menu's arrow, without its name, 32px tall as the
  toolbar's other buttons (`data-agent-picker`, `theme.css`).

- **0.X confirmations** (`theme.css`, keyed on a `data-zerox-confirm`
  confirm button; LOCAL DIVERGENCEs in `ChannelLifecycleDialog.tsx` and
  `src/features/agents/AgentManage.tsx`, and `plugins/channel-admin`):
  Delete channel, Clear channel, Leave channel and Delete agent look like
  0.X's AlertDialog (28rem, a larger title, no close button), with the
  app's own buttons: Cancel and a solid red confirm. Delete agent takes 0.X's title and
  wording. Archiving or unarchiving a channel happens at once, as a Solo
  chat's archive does, with Undo on archive's toast. Tests that look for
  the archive confirmation or the old Delete agent wording are skipped.
- **Quiet fills** (`theme.css`): grey buttons, selected tabs, a profile's
  buttons and agent cards on the app's own surfaces a step further from the
  page than upstream's; dialogs and popups keep theirs. Hovering an unselected
  tab shows half the selected one's fill.
- **Destructive buttons** (`theme.css`): the grey of their neighbours with red
  text, where upstream fills them dark red. A dialog's destructive confirm is
  solid red, unless the dialog has a prominent button already.
  An incoming call's Decline stays red.

## Limits

- The restored prompt isn't selected, as 0.X's was (no selection command),
  so typing adds to it.
- Solo chats can't pick server agents: Solo lists only the viewer's own
  agents, and the web client's agent library is empty (agents run on the
  server).
- Videos play in the browser's own player: 1.x's player isn't available to
  plugins.
- The panel's icons are the design system's nearest to the Lucide names the
  agents declare, except `shapes`, `speech`, `image-play` and `layers` (Reference,
  Voice, First frame, image count), which are
  Lucide's own (`composer/LucideIcons.tsx`).
- Finding where a chat file is saved reads the channel's repositories (the
  one the sidecar names first), two at a time, and the first
  that has the file answers; a repository the server hasn't cloned yet
  takes a moment (1.4 s for 149 MB). Regenerate waits 3 s for it, then
  sends without a folder.
- The viewer opens links in message text only to this server's files;
  other servers' files can't be read from the page.
- Web links get no title-and-image card as in 0.X, which fetched the page
  before posting; a page can't read other sites.
- Commits are authored by the signed-in user (profile name, `<npub>@buzz`),
  not by the agent, as 0.X's were.
- Tiles show no latest commit per file: the host's read has no per-file
  history.
- Sorting by date counts only the last 100 commits this browser holds.

## Tests

An upstream test that checks behaviour a divergence changed is skipped in
place: `it.skip` under a `LOCAL DIVERGENCE (buzz-web)` comment naming the
change, as 0.X kept its fork's tests. The suite stays green, so a new
failure is a real one. Our own `*.local.test.tsx` files beside the changed
code test the behaviour we chose (outside mentions, the agent profile's
tab, the Bestie row); `avatar-tone.test.ts` tests agent colours. A
divergence that only removes something has no test of its own. One
upstream test outside these, `src/plugins/author.test.mjs`, is skipped
because upstream files now import `web/app` helpers, outside the plugin
author package it builds. The `tests/browser` journeys are not skipped.

`cd web && pnpm run test` runs these with the web host's: the panel rules
(`composer/state.test.mjs`, ported from 0.X), the panel event, removing a
handle (`composer/handles.test.ts`), the sidecar format, the Files folder, sort and relocation rules (`files/*.test.ts`,
ported from 0.X's `generatedImage.test.mjs`, `repositoryTiles` and
`repositorySort`), the viewer's sandboxing, JSON tokens and links, and the
relay-signed deletion rules (`channel-admin/clear.test.ts`).
