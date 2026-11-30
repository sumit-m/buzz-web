/**
 * A saved generated image's or video's sidebar, in a repository or a Folder:
 * its request with Edit and Regenerate, which go to a DM with the agent with
 * the sources uploaded afresh (`sourcesIn`) and save to `saved` again.
 */
import { useState } from "react";
import type { UploadedAttachment } from "../../src/features/relay/attachments";
import type { Conversation } from "../../src/features/conversation/service";
import type { Navigation } from "../../src/features/navigation/controller";
import type { NavigationScope } from "../../src/features/navigation/targets";
import type { RelaySession } from "../../src/features/relay/session";
import { assetIndex, imageEntries, withEntries } from "../composer/handles";
import { edit, editTarget, regenerate } from "../media/actions";
import { useRequest } from "../media/GeneratedMessage";
import type { ImageSidecar } from "../media/sidecar";
import { Sidebar } from "../media/Sidebar";
import { agentDirectMessage } from "./sources";

export function MediaSidebar({
  channelId,
  conversation,
  download,
  open,
  saved,
  scope,
  session,
  sidecar,
  sourcesIn,
}: {
  /** The channel the file belongs to, for its media. */
  channelId: string | undefined;
  conversation: Conversation;
  /** The file itself, for the Download button. */
  download: Readonly<{ url: string; name: string }>;
  open: Navigation["open"];
  /** Where a request made again saves: the composer's repo value. */
  saved: string | null;
  scope: NavigationScope | undefined;
  session: RelaySession;
  sidecar: ImageSidecar;
  /** The sidecar's sources, uploaded to the DM `dm`. */
  sourcesIn(dm: string, signal: AbortSignal): Promise<UploadedAttachment[]>;
}) {
  const media = (url: string) => session.media(url, undefined, channelId);
  const { panels, agents, request } = useRequest(session, sidecar, undefined);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const index = withEntries(
    assetIndex([...panels.values()].map((panel) => panel.composer)),
    imageEntries(
      (sidecar.origin?.sources ?? []).map((item) => media(item.url) ?? ""),
      "source",
    ),
  );
  const ready = request && scope;
  const failed = (what: string) => (error: unknown) =>
    setNotice(
      `Couldn't ${what}: ${error instanceof Error ? error.message : String(error)}`,
    );
  /** The DM with the request's agent and the sources uploaded there. */
  const inDirectMessage = async (agent: string, signal: AbortSignal) => {
    const dm = await agentDirectMessage(session, agent, signal);
    return { dm, files: await sourcesIn(dm, signal) };
  };
  return (
    <Sidebar
      actions={
        ready
          ? {
              download,
              busy,
              notice,
              edit: () => {
                setBusy(true);
                setNotice(null);
                const signal = AbortSignal.timeout(60_000);
                inDirectMessage(request.panel.pubkey, signal)
                  .then(({ dm, files }) => {
                    void open({
                      version: 1,
                      kind: "conversation",
                      scope,
                      channelId: dm,
                    });
                    // The DM's composer registers once it mounts.
                    const started = Date.now();
                    const attempt = () => {
                      const key = editTarget(dm);
                      if (key) {
                        const why = edit(key, request, saved, files);
                        if (why) setNotice(why);
                      } else if (Date.now() - started < 8000)
                        setTimeout(attempt, 200);
                    };
                    setTimeout(attempt, 200);
                  })
                  .catch(failed("edit"))
                  .finally(() => setBusy(false));
              },
              regenerate: () => {
                setBusy(true);
                setNotice(null);
                const signal = AbortSignal.timeout(60_000);
                inDirectMessage(request.panel.pubkey, signal)
                  .then(({ dm, files }) =>
                    regenerate(
                      (relay, outgoing) =>
                        conversation.publish(relay, outgoing),
                      session,
                      dm,
                      request,
                      saved,
                      files,
                    ),
                  )
                  .then(() =>
                    setNotice(`Regenerating in your DM with ${request.name}`),
                  )
                  .catch(failed("regenerate"))
                  .finally(() => setBusy(false));
              },
            }
          : { download, busy, notice }
      }
      agents={agents}
      index={index}
      media={media}
      sidecar={sidecar}
    />
  );
}
