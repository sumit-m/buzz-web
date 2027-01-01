/**
 * A saved generated image's or video's sidebar, in a repository or a Folder:
 * its request, Copy prompt and Download. Edit and Regenerate live on the
 * generated message in its conversation, where the channel sees the work.
 */
import type { RelaySession } from "../../src/features/relay/session";
import {
  assetIndex,
  imageEntries,
  withEntries,
} from "../shared/generated/handles";
import { useRequest } from "../shared/generated/request";
import type { ImageSidecar } from "../shared/generated/sidecar";
import { Sidebar } from "../shared/generated/Sidebar";

export function MediaSidebar({
  channelId,
  download,
  session,
  sidecar,
}: {
  /** The channel the file belongs to, for its media. */
  channelId: string | undefined;
  /** The file itself, for the Download button. */
  download: Readonly<{ url: string; name: string }>;
  session: RelaySession;
  sidecar: ImageSidecar;
}) {
  const media = (url: string) => session.media(url, undefined, channelId);
  const { panels, agents } = useRequest(session, sidecar, undefined);
  const index = withEntries(
    assetIndex([...panels.values()].map((panel) => panel.composer)),
    imageEntries(
      (sidecar.origin?.sources ?? []).map((item) => media(item.url) ?? ""),
      "source",
    ),
  );
  return (
    <Sidebar
      actions={{ download, busy: false, notice: null }}
      agents={agents}
      index={index}
      media={media}
      sidecar={sidecar}
    />
  );
}
