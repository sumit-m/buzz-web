/** A Markdown file rendered: web and mail links open in a new tab, images
 * beside the file load from the same repository or Folder, and HTML in it shows
 * as the Markdown it stands for (markdown-html.ts). Long documents show as
 * their text. */
import { createContext, useContext, useMemo } from "react";
import type { Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { fitsDocumentRenderBudget } from "../../../src/features/markdown/document-profile";
import {
  MarkdownDocument,
  sharedComponents,
} from "../../../src/features/markdown/MarkdownDocument";
import type { MarkdownProfile } from "../../../src/features/markdown/profiles";
import { markdownHtml } from "./markdown-html";
import styles from "./Viewer.module.css";

/** A same-origin URL for an image path relative to the file, or null. */
export type ImageResolver = (path: string) => string | null;

const PROFILE: MarkdownProfile = {
  syntax: [remarkGfm],
  transforms: [markdownHtml],
  html: "convert",
};

const external = (url: string) => /^(https?:|mailto:)/i.test(url);

const relative = (url: string) =>
  url !== "" && !/^[a-z][a-z\d+.-]*:/i.test(url) && !url.startsWith("//");

const Images = createContext<ImageResolver | undefined>(undefined);

const COMPONENTS: Components = {
  ...sharedComponents,
  a: function MarkdownFileLink({ href, children }) {
    if (!href || !external(href)) return children;
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  img: function MarkdownFileImage({ src, alt, width, height }) {
    const resolve = useContext(Images);
    const url =
      typeof src === "string" && relative(src) ? resolve?.(src) : null;
    if (url)
      return (
        <img
          alt={alt ?? ""}
          src={url}
          // One of the two, so a narrow pane can't distort it.
          style={{
            ...(width
              ? { width: Number(width) }
              : height
                ? { height: Number(height) }
                : {}),
          }}
        />
      );
    return alt ? <span>{alt}</span> : null;
  },
};

const keepUrl = (url: string) => (external(url) || relative(url) ? url : "");

export function MarkdownFile({
  text,
  resolveImage,
}: {
  text: string;
  resolveImage?: ImageResolver | undefined;
}) {
  const fits = useMemo(() => fitsDocumentRenderBudget(text, PROFILE), [text]);
  if (!fits) return <pre className={`text-code ${styles.code}`}>{text}</pre>;
  return (
    <Images value={resolveImage}>
      <MarkdownDocument
        content={text}
        profile={PROFILE}
        urlTransform={keepUrl}
        components={COMPONENTS}
        capabilities={{ copy: true }}
        scale="document"
        className={styles.markdown}
      />
    </Images>
  );
}
