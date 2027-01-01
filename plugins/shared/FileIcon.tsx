/** A file's icon by its type. The type also names its tint: `data-kind` in
 * Files' tiles and on the cards of files in chats and reviews. */
import {
  FileCodeIcon,
  FileMusicIcon,
  FilePdfIcon,
  FileTableIcon,
  FileTextIcon,
  FileZipIcon,
  FolderSimpleIcon,
  ImageIcon,
  VideoCameraIcon,
} from "../../src/shared/design-system/icons/index";
import {
  audioMimeForPath,
  imageMimeForPath,
  videoMimeForPath,
} from "./file-server/paths";
import styles from "./FileIcon.module.css";

export type FileKind =
  | "image"
  | "video"
  | "audio"
  | "pdf"
  | "table"
  | "document"
  | "code"
  | "archive"
  | "file";

const KIND_BY_EXTENSION = new Map<string, FileKind>(
  (
    [
      ["pdf", "pdf"],
      [
        "table",
        "csv tsv xls xlsx ods numbers db db3 s3db sl3 sqlite sqlite3 sqlitedb",
      ],
      ["document", "md markdown txt doc docx odt rtf pages tex adoc rst log"],
      [
        "code",
        "json jsonl json5 js jsx mjs cjs ts tsx html htm css scss less xml yaml yml toml ini conf py rb rs go java kt swift c h cc cpp hpp cs php pl lua r sql sh bash zsh fish ps1 bat vue svelte diff patch",
      ],
      [
        "archive",
        "zip tar tgz gz 7z rar xz bz2 tbz tbz2 txz zst tzst lz4 iso cab cpio lzh lha",
      ],
    ] as const
  ).flatMap(([kind, extensions]) =>
    extensions.split(" ").map((extension) => [extension, kind] as const),
  ),
);

export function fileKind(name: string): FileKind {
  if (videoMimeForPath(name)) return "video";
  if (imageMimeForPath(name)) return "image";
  if (audioMimeForPath(name)) return "audio";
  const extension = /\.([^./]+)$/.exec(name)?.[1]?.toLowerCase() ?? "";
  return KIND_BY_EXTENSION.get(extension) ?? "file";
}

const ICONS = {
  archive: FileZipIcon,
  audio: FileMusicIcon,
  code: FileCodeIcon,
  document: FileTextIcon,
  file: FileTextIcon,
  folder: FolderSimpleIcon,
  image: ImageIcon,
  pdf: FilePdfIcon,
  table: FileTableIcon,
  video: VideoCameraIcon,
};

/** A file's icon in its tint, as its card has it, to fit a tab. */
export const SmallFileIcon = ({ name }: { name: string }) => {
  const kind = fileKind(name);
  return (
    <span className={`${styles.tinted} ${styles.small}`} data-kind={kind}>
      <FileIcon kind={kind} size={14} />
    </span>
  );
};

export function FileIcon({
  kind,
  size = 18,
}: {
  kind: FileKind | "folder";
  size?: number;
}) {
  const Icon = ICONS[kind];
  return <Icon size={size} aria-hidden="true" />;
}
