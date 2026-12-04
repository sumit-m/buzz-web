/** The relay request (`POST /query`) a Folders token is signed over: the
 * signer's own channel memberships (kind 39008), each with its role. The
 * browser signs and the folder server sends exactly these bytes. */
export const MEMBERSHIPS = (viewer: string) =>
  JSON.stringify([
    {
      kinds: [39008],
      "#p": [viewer],
      "#t": ["dm", "forum", "stream"],
      membership_snapshot: 1,
    },
  ]);
