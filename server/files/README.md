# Repository server

The web client's repository reads and writes, run next to the relay so no
browser keeps a copy of a repository. Started on demand by systemd (socket
activation) and installed with `deploy/files/install.sh`; see
`deploy/README.md`.

- `main.ts`: the server. Upstream's snapshot reader
  (`browser-host/project-git.mjs`, `readGitSnapshot`) answers
  `/buzz-files/snapshot`; the rest is ours (`blob`, `dates`, `commit`).
- `archives.ts`: archives in Files, for repositories and Folders: zip, tar,
  gz and tgz read on Node's zlib, every other format through the host's
  bsdtar (`apt install libarchive-tools`, then restart this service), and
  unpacking into Folders behind its guards (`BUZZ_ARCHIVE_MAX_UNPACKED_GB`,
  `BUZZ_ARCHIVE_MAX_FILES`, `BUZZ_ARCHIVE_MAX_MINUTES`).
- `build.mjs`: bundles it into one file with Vite, so a host needs only
  Node and `git`.

Each request needs the user's NIP-98 token for the repository
(`Authorization: Nostr …`, or `tokens` in a commit form), which the broker
worker signs. The server passes it to the relay, which decides access.
One process serves every community on the server: the request's `Host`
picks the relay from `BUZZ_RELAY_URLS`, and those origins get CORS, since a
page switches community in place and calls the others across origins.
