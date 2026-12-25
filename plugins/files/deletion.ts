/** Said when a file or folder changed after the member asked to delete it, in
 * a repository and a Folder alike. */
export const deletionRefused = (name: string) =>
  `${name} wasn't deleted because it changed. Delete it again if you still want it gone.`;
