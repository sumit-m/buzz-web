/** The relay request (`POST /query`) a Folders token is signed over: the
 * signer's own channel memberships (kind 39008), each with its role. With
 * `whole`, for the routes about whole Folders ([`WHOLE`]), also whether they
 * maintain the community and which channels were deleted. The browser signs and
 * the folder server sends exactly these bytes. */
export const MEMBERSHIPS = (viewer: string, whole = false) =>
  JSON.stringify([
    {
      kinds: [39008],
      "#p": [viewer],
      "#t": ["dm", "forum", "stream"],
      membership_snapshot: 1,
      ...(whole ? { folders: 1 } : {}),
    },
  ]);

/** The routes that list, move and delete whole Folders. */
export const WHOLE = ["folders", "folders/bind", "folders/delete"];
