# File server

The web client's repository reads and writes and its Folders, run next to the
relay so no browser keeps a copy of a repository. Started on demand by systemd (socket
activation) and installed with `deploy/files/install.sh`; see
`deploy/README.md`.

- `main.ts`: the server. Upstream's snapshot reader
  (`browser-host/project-git.mjs`, `readGitSnapshot`) answers
  `/buzz-files/snapshot`; the rest is ours (`blob`, `dates`, `compare`,
  `merge`, `refs`, `branch`).
- `search.ts`: text found in a commit's files.
- `undo.ts`: a commit taken back as a new one.
- `commits.ts`: what a shallow clone needs to show one commit's changes.
- `review.ts`: a review against its branch (`/buzz-files/compare`: its
  commits, the whole diff, conflicts) and merging it (`/buzz-files/merge`:
  merge commit, squash or fast-forward, built in the bare clone and pushed
  with the member's token, so the relay decides whether they may).
- `refs.ts`: the repository's branches and tags as the relay lists them
  (`/buzz-files/refs`), which `snapshot` and `dates` read at with `ref`,
  and starting or deleting a branch (`/buzz-files/branch`,
  `/buzz-files/branch/delete`), each a push with the member's token that
  only lands while the branch is as the page saw it.
- `save.ts`: a file and its `.json` sidecar added to the branch as one
  commit by the member, built without a work tree and pushed with their
  token (`/buzz-files/save`, at most `BUZZ_FILES_MAX_SAVE_MB`, 256 by
  default); a file of that name already there is left alone, and an empty
  repository gets its first commit.
- `folders.ts`: Folders, shared directories each bound to one channel
  (`/buzz-files/folder/…`); `memberships.ts` is the relay query a Folders
  token is signed over. An upload given a `job` reports the bytes it has
  taken (`upload/progress`) and can be cancelled (`upload/cancel`), also
  before it arrives.
- `anchored.ts`: every Folder path is opened first and used through its
  handle, so a link an agent swaps in is never followed.
- `archives.ts`: archives in Files, for repositories and Folders: zip, tar,
  gz and tgz read on Node's zlib, every other format through the host's
  bsdtar (`apt install libarchive-tools`, then restart this service), and
  unpacking into Folders behind its guards (`BUZZ_ARCHIVE_MAX_UNPACKED_GB`,
  `BUZZ_ARCHIVE_MAX_FILES`, `BUZZ_ARCHIVE_MAX_DIRS`,
  `BUZZ_ARCHIVE_MAX_MINUTES`, `BUZZ_ARCHIVE_MAX_JOBS`,
  `BUZZ_ARCHIVE_MIN_FREE_GB`).
- `sqlite.ts`: SQLite databases in Files, for repositories and Folders. Each
  question runs in a process of its own (`sqlite-reader.ts`, this same bundle
  started again), which can only read and is stopped when it takes too long or
  its page gives up (`BUZZ_SQLITE_MAX_SECONDS`, 30; `BUZZ_SQLITE_MAX_READERS`
  at once, 4; `BUZZ_SQLITE_MAX_TEMP_GB` of temporary disk, 2). Downloads have
  turns of their own (`BUZZ_SQLITE_MAX_DOWNLOADS`, 2) and end when nobody
  takes more for a minute (`BUZZ_SQLITE_STALLED_SECONDS`, 60). Turns here and at
  unpacking archives are shared out between people (`turns.ts`): one person
  always leaves one for others. A Folder's
  database is read in place and nothing is written beside it; one that another
  program is changing (a `-wal` or `-journal` beside it) is copied first, at
  most every 30 seconds. One attached to a message
  (`/buzz-files/media/sqlite`) is copied from the relay with the viewer's own
  token, which the relay checks again for each question. `sql-text.ts` and `sqlite-types.ts` are shared with
  the page.
- `preview.ts`: link previews (`/buzz-files/preview/page` and `/image`). For
  a signed-in community member it reads a public HTTPS page's head or a
  picture, so this server, not the reader, contacts the linked site: port 443
  only, every resolved address public and pinned, no redirect followed, a
  page answered with its preview fields only, 60 reads a minute per member.
- `range.ts`: byte ranges for media seeking.
- `build.mjs`: bundles it into one file with Vite, so a host needs only
  Node and `git`.

Each request needs the user's NIP-98 token for the repository
(`Authorization: Nostr …`, or `tokens` in a commit form), which the broker
worker signs. The server passes it to the relay, which decides access.
One process serves every community on the server: the request's `Host`
picks the relay from `BUZZ_RELAY_URLS`, and those origins get CORS, since a
page switches community in place and calls the others across origins.
