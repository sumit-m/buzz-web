// The invite code in what someone types or pastes on the Welcome screen.

/** A v2 relay invite: `v2.` and 32 bytes, base64url without padding. */
const INVITE_CODE = /^v2\.[A-Za-z0-9_-]{43}$/;

/** The code in what the user typed or pasted: a bare code, this community's
 * invite link (`https://<host>/invite/<code>`) or a `buzz://join` link. */
export function readInvite(input: string, host = location.hostname) {
  const value = input.trim();
  if (!value) return { problem: "Enter your invite code." };
  let code = value;
  try {
    if (/^https?:\/\//i.test(value)) {
      const url = new URL(value);
      const match = /^\/invite\/([^/]+)\/?$/.exec(url.pathname);
      if (!match) return { problem: "That link is not an invite link." };
      if (url.hostname !== host)
        return {
          problem: `That invite is for ${url.hostname}. Open the link itself to join that community.`,
        };
      code = decodeURIComponent(match[1] ?? "");
    } else if (/^buzz:\/\//i.test(value))
      code = new URL(value).searchParams.get("code") ?? "";
  } catch {
    return { problem: "That link is not an invite link." };
  }
  return INVITE_CODE.test(code)
    ? { code }
    : {
        problem:
          "That invite code is incomplete. Copy the whole code or link again.",
      };
}
