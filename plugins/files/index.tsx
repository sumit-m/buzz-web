/** The Files page: repository folders as tiles, and images and videos beside
 * their info sidebar. The browser counterpart of 0.X's repository Files tab. */
import type { PluginModule } from "../../src/plugins/api";
import inline from "../../src/shared/InlineReference.module.css";
import { followCommunities } from "../../web/app/community";
import {
  addOutgoingTagSource,
  offerSourcedTags,
} from "../../web/app/outgoing-tags";
import { ChatTools } from "./chat/ChatPane";
import { chatSource } from "./chat/source";
import { linkRoute } from "./FilesLink";
import {
  LinkedFileCard,
  LinkedFilePanel,
  linkedPlace,
  linkedTarget,
} from "./LinkedFile";
import {
  FilesLink,
  hasLinkCard,
  isAboutLink,
  LinkMessage,
  LinkPreviewCard,
} from "./LinkCard";
import {
  FilesPage,
  PAGE_ID,
  parseFilesRoute,
  parseFolderRoute,
  parseFoldersList,
} from "./Browser";

/** Tabler's folder, as the design system's FolderSimpleIcon draws it; it paints
 * with currentColor, so the host tints it like its own page icons. */
const FOLDER_ICON = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l3 3h7a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2"/></svg>',
)}`;

export const inject = [
  "pages",
  "relay",
  "navigation",
  "communityReader",
  "conversation",
  "panels",
];
export const apply: PluginModule["apply"] = (ctx) => {
  followCommunities(ctx.communityReader);
  // The repository chat: its messages carry what the member has open, and
  // its composers show that and Clear conversation.
  ctx.effect(() => addOutgoingTagSource(chatSource));
  ctx.conversation.registerSendGate({
    id: "tags",
    hold(message) {
      offerSourcedTags(message);
      return false;
    },
  });
  ctx.conversation.registerTool({
    id: "repo-chat",
    title: "Repository chat",
    component: ChatTools,
  });
  const { relay } = ctx;
  ctx.conversation.registerLink({
    id: "files-link",
    title: "Links to repositories, Folders and what's in them",
    matches: (url) => linkRoute(url) !== null,
    order: -10,
    className: inline.link,
    component: ({ url }) => <FilesLink relay={relay} url={url} />,
  });
  ctx.conversation.registerLinkPreview({
    id: "files-link-card",
    title: "Files of Folders and repositories",
    matches: (url) => linkedPlace(url) !== null,
    component: (props) => <LinkedFileCard {...props} relay={relay} />,
  });
  ctx.conversation.registerLinkPreview({
    id: "link-card",
    title: "Repositories, commits, tasks, reviews and folders",
    matches: hasLinkCard,
    component: (props) => <LinkPreviewCard {...props} relay={relay} />,
  });
  ctx.conversation.registerMessage({
    id: "link",
    title: "Links to repositories, Folders and what's in them",
    ownsSurface: true,
    matches: isAboutLink,
    component: ({ message }) => (
      <LinkMessage message={message} open={ctx.navigation.open} relay={relay} />
    ),
  });
  ctx.panels.register({
    id: "file",
    title: "File",
    channelPlacement: "tab",
    keepOpen: true,
    matches: (target) => linkedTarget(target) !== null,
    component: ({ target }) => (
      <LinkedFilePanel
        relay={relay}
        target={target}
        url={linkedTarget(target) ?? ""}
      />
    ),
  });
  const chat = {
    conversation: ctx.conversation,
    Workspace: ctx.panels.ui.Workspace,
    useSplit: ctx.panels.ui.useSplit,
  };
  ctx.pages.register({
    id: PAGE_ID,
    title: "Files",
    icon: FOLDER_ICON,
    layout: "workspace",
    primary: true,
    route: {
      version: 1,
      validate: (params) =>
        parseFilesRoute(params) !== null ||
        parseFolderRoute(params) !== null ||
        parseFoldersList(params) !== null,
    },
    component: (props) => (
      <FilesPage
        {...props}
        chat={chat}
        goBack={() => ctx.navigation.back()}
        open={ctx.navigation.open}
        relay={ctx.relay}
      />
    ),
  });
};
