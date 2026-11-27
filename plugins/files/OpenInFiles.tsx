/** "Open in Files" on the host's repository page (a LOCAL DIVERGENCE in
 * src/bundled/repos/RepoPage.tsx), the way the Files page links back. */
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import { FolderOpenIcon } from "../../src/shared/design-system/icons";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { filesTarget } from "./Browser";

export function OpenInFiles({
  owner,
  dtag,
  scope,
  open,
}: {
  owner: string;
  dtag: string;
  scope: NavigationScope;
  open: Navigation["open"];
}) {
  return (
    <IconButton
      hint="familiar"
      aria-label="Open in Files"
      title="Open in Files"
      icon={<FolderOpenIcon size={18} />}
      onClick={() => void open(filesTarget({ owner, dtag }, scope))}
    />
  );
}
