/** Files opened beside a repository's page, as the side tabs of a chat show
 * them: a tab each, with the file's controls at the end of the tab row. */
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useState,
} from "react";
import type { Panels } from "../../src/features/panels/service";
import { EyeIcon } from "../../src/shared/design-system/icons/index";
import { IconButton } from "../../src/shared/design-system/ui/IconButton";
import { DocumentPanel } from "../shared/documents/DocumentPanel";
import { useIsShown } from "../shared/documents/shown";
import { FileContent } from "./FileContent";
import styles from "./Files.module.css";
import { fileFormat, type RepoFile } from "../shared/file-server/paths";
import type { Repository } from "../shared/file-server/relocate";
import { repositoryFile, type ShownFile } from "./shown-file";

type Tab = Readonly<{ id: string; name: string; content: ReactNode }>;
type Tabs = Readonly<{ page: string; items: readonly Tab[]; value: string }>;

/** Opens a file's tab, or closes it when it is the one shown. */
type Toggle = (tab: Tab, shown: boolean) => void;

const Previews = createContext<Toggle | null>(null);
export const PreviewsProvider = Previews.Provider;

export const useTogglePreview = () => useContext(Previews);

/** The tabs open on `page`, which close when the page changes. */
export function usePreviewTabs(
  Workspace: Panels["ui"]["Workspace"],
  page: string,
) {
  const [state, setState] = useState<Tabs>({ page, items: [], value: "" });
  const { items, value } =
    state.page === page ? state : { items: [], value: "" };
  const close = (id: string) => {
    const at = items.findIndex((tab) => tab.id === id);
    const left = items.filter((tab) => tab.id !== id);
    const next = id === value ? left[Math.min(at, left.length - 1)]?.id : value;
    setState({ page, items: left, value: next ?? "" });
  };
  const toggle: Toggle = (tab, shown) => {
    if (shown) return close(tab.id);
    setState({
      page,
      items: items.some((open) => open.id === tab.id) ? items : [...items, tab],
      value: tab.id,
    });
  };
  const closeAll = () => setState({ page, items: [], value: "" });
  const closeOthers = (id: string) => {
    setState({ page, items: items.filter((tab) => tab.id === id), value: id });
    return true;
  };
  return {
    toggle,
    over: items.length
      ? {
          kind: "preview" as const,
          close: closeAll,
          pane: (
            <div className={styles.previewPane}>
              <Workspace
                items={items.map(({ id, name, content }) => ({
                  id,
                  label: name,
                  close: () => close(id),
                  content: (
                    <DocumentPanel name={name} target={id}>
                      {content}
                    </DocumentPanel>
                  ),
                }))}
                label="Previews"
                select={(id) => setState({ page, items, value: id })}
                tabMenu={{
                  key: page,
                  closeAll: () => {
                    closeAll();
                    return true;
                  },
                  ...(items.length > 1 ? { closeOthers } : {}),
                }}
                value={value}
              />
            </div>
          ),
        }
      : undefined,
  };
}

const fileTab = (id: string, file: ShownFile): Tab => ({
  id,
  name: file.name,
  content: (
    <FileContent
      beside={file.beside}
      download={file.download}
      name={file.name}
      size={file.size}
      url={file.url}
    />
  ),
});

/** For a patch: the eye after each changed file that can be shown, as it is in
 * the version `files` lists. A deleted one isn't in it. */
export function useFileEyes(
  { owner, dtag }: Pick<Repository, "owner" | "dtag">,
  files: readonly RepoFile[] | undefined,
) {
  return useCallback(
    (path: string) => {
      const file = files?.find((candidate) => candidate.path === path);
      return files && file && fileFormat(path) !== "binary" ? (
        <PreviewFileButton
          file={repositoryFile({ owner, dtag }, files, file)}
        />
      ) : null;
    },
    [owner, dtag, files],
  );
}

function PreviewFileButton({ file }: { file: ShownFile }) {
  const toggle = useTogglePreview();
  const id = `file:${file.name}@${file.version}`;
  const shown = useIsShown(id);
  if (!toggle) return null;
  return (
    <IconButton
      aria-label={`Preview ${file.name}`}
      aria-pressed={shown}
      icon={<EyeIcon size={16} aria-hidden="true" />}
      onClick={() => toggle(fileTab(id, file), shown)}
      size="sm"
      title="Preview"
      variant="ghost"
    />
  );
}
