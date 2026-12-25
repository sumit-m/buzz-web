/** The commit message written for an upload: "Add fox.jpg and menu.pdf, update
 * hours.html", or how many when there are more. */
export function uploadMessage(
  files: readonly Readonly<{ name: string; replaces: boolean }>[],
) {
  const part = (verb: string, replaces: boolean) => {
    const names = files
      .filter((file) => file.replaces === replaces)
      .map((file) => file.name);
    if (!names.length) return "";
    return `${verb} ${names.length > 2 ? `${names.length} files` : names.join(" and ")}`;
  };
  const text = [part("add", false), part("update", true)]
    .filter(Boolean)
    .join(", ");
  return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
}
