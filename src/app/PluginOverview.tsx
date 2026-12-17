import { ArrowSquareOutIcon } from "../shared/design-system/icons";
import { PluginDetailHeader } from "./PluginDetailHeader";
import settingsStyles from "./Settings.module.css";
import { useId, type ReactNode } from "react";
import { Button } from "../shared/design-system/ui/Button";
import { MarketplaceMediaCarousel } from "./MarketplaceDemo";
import {
  pluginCategoryDefinitions,
  pluginCategoryIcon,
} from "./plugin-categories";

export function PluginCategoryIcon({
  category,
  size = 20,
}: {
  category: string;
  size?: number;
}) {
  const Icon = pluginCategoryIcon(category);
  return (
    <span
      aria-hidden="true"
      className={`${settingsStyles.pluginIcon} ${settingsStyles.publisherCategoryGlyph}`}
      data-category-glyph={
        pluginCategoryDefinitions.some(({ id }) => id === category) || undefined
      }
      data-category={category}
    >
      <Icon size={size} />
    </span>
  );
}

export function PluginOverview({
  listing: item,
  action,
  provenance,
  icon,
  titleIcon,
  children,
}: {
  listing: {
    name: string;
    category: string;
    tagline: string;
    screenshots: readonly { url: string; caption: string }[];
    docsUrl?: string | undefined;
    sourceUrl?: string | undefined;
  };
  action?: ReactNode;
  provenance: ReactNode;
  icon?: ReactNode;
  titleIcon?: ReactNode;
  children: ReactNode;
}) {
  const titleId = useId();
  const category =
    pluginCategoryDefinitions.find(({ id }) => id === item.category)?.label ??
    item.category
      .replaceAll("-", " ")
      .replace(/^./, (first) => first.toUpperCase());
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <div className={settingsStyles.publisherProductHero}>
        {/* LOCAL DIVERGENCE (buzz-web): the name level with the screenshot's
            top, the action at the bottom as upstream's. */}
        <div className="grid content-between gap-4 self-stretch">
          <PluginDetailHeader
            id={titleId}
            name={item.name}
            description={item.tagline}
            icon={icon ?? null}
            titleIcon={titleIcon}
            provenance={provenance}
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            {action}
          </div>
        </div>
        <MarketplaceMediaCarousel key={item.name} listing={item} />
      </div>
      {(category || item.docsUrl || item.sourceUrl) && (
        // LOCAL DIVERGENCE (buzz-web): the category's icon adds no height to its
        // line (-my-0.5, made up below by pb-1), so it is level with the links.
        <div className="flex flex-wrap items-start gap-x-6 gap-y-3 border-t border-standard pt-3 pb-1">
          {category && (
            <dl className="m-0 flex min-w-0 flex-wrap gap-x-5 gap-y-2 text-body-sm">
              <div className="flex flex-wrap items-center gap-x-2">
                <dt className="text-metadata">Category</dt>
                <dd className="m-0 flex items-center gap-1">
                  {!icon && (
                    <span
                      className={`${settingsStyles.publisherPluginIcon} -my-0.5 size-6 shrink-0`}
                    >
                      <PluginCategoryIcon category={item.category} size={14} />
                    </span>
                  )}
                  {category}
                </dd>
              </div>
            </dl>
          )}
          {(item.docsUrl || item.sourceUrl) && (
            <div className="flex items-center gap-4">
              {(
                [
                  ["Docs", item.docsUrl],
                  ["Source", item.sourceUrl],
                ] as const
              ).map(
                ([label, href]) =>
                  href && (
                    <Button
                      key={label}
                      variant="link"
                      size="text"
                      nativeButton={false}
                      role="link"
                      render={
                        <a href={href} target="_blank" rel="noreferrer" />
                      }
                    >
                      {label}
                      <ArrowSquareOutIcon size={14} aria-hidden="true" />
                    </Button>
                  ),
              )}
            </div>
          )}
        </div>
      )}
      {children}
    </section>
  );
}
