import { UsersIcon } from "../../../src/shared/design-system/icons";
import type { Community } from "../client";
import { formatCount } from "../format";
import { Empty, Section, Tile, Tiles } from "./parts";

const COUNTS = [
  ["members", "Members", "joined"],
  ["agents", "Agents", "added"],
  ["channels", "Channels", "new"],
  ["repositories", "Repositories", "new"],
  ["invites", "Active invite links", "new"],
] as const;

export function CommunitySection({ community }: { community: Community }) {
  const figures = community.figures;
  return (
    <Section title="Community" icon={<UsersIcon size={16} />}>
      {figures ? (
        <Tiles>
          {COUNTS.map(([key, label, word]) => {
            const [now, added] = figures.counts[key];
            return (
              <Tile
                large
                key={key}
                label={label}
                value={formatCount(now)}
                detail={`${added > 0 ? `+${formatCount(added)}` : "None"} ${word} in 30 days`}
              />
            );
          })}
          <Tile
            large
            label="Folders"
            value={formatCount(community.folders.length)}
          />
        </Tiles>
      ) : (
        <Empty>The community's metrics are not available right now.</Empty>
      )}
    </Section>
  );
}
