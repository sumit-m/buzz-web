// LOCAL DIVERGENCE (buzz-web): in General settings, for the community's owners
// and admins: who creates channels, groups, repositories and Folders. Unlike
// the settings beside it, it is the community's (creation.ts).
import { useState } from "react";
import type { Creators } from "../../src/features/communities/admin-protocol";
import { communityRequest } from "../../src/features/communities/api";
import { Select } from "../../src/shared/design-system/ui/Select";
import { SettingsGroup } from "../../src/shared/design-system/ui/SettingsGroup";
import { keepCreators, useCreators } from "./creation";
import { messageOf } from "../../plugins/shared/server-call";

const WHO: { value: Creators; label: string }[] = [
  { value: "maintainers", label: "Owners, admins and maintainers" },
  { value: "members", label: "All members" },
];

async function saveCreators(community: string, creators: Creators) {
  const receipt = await communityRequest<{
    accepted?: boolean;
    message?: string;
  }>(community, "member", { creators });
  if (!receipt.accepted) throw new Error(receipt.message);
  keepCreators(community, creators);
}

export function CreatorsSetting({ community }: { community: string }) {
  const current = useCreators(community);
  const [chosen, setChosen] = useState<Creators>();
  const [error, setError] = useState<string>();
  const save = async (creators: Creators) => {
    setChosen(creators);
    setError(undefined);
    try {
      await saveCreators(community, creators);
    } catch (reason) {
      setError(`Unable to save this. ${messageOf(reason)}`);
    } finally {
      setChosen(undefined);
    }
  };
  return (
    <div className="mt-section-gap">
      <SettingsGroup>
        <Select
          variant="preference"
          label="Who can create Channels, Groups, Repositories and Folders"
          value={chosen ?? current ?? ""}
          disabled={!current || !!chosen}
          error={error}
          groups={[{ label: "", options: WHO }]}
          onValueChange={(value) => void save(value as Creators)}
        />
      </SettingsGroup>
    </div>
  );
}
