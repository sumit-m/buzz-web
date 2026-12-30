// LOCAL DIVERGENCE (buzz-web), drawn by src/app/shell/ProfileButton.tsx: the
// account menu's community submenu, as 0.X's account menu holds the
// community: copy its URL, its settings, add, switch, leave or remove one.
import { useSyncExternalStore } from "react";
import { communityIcon } from "../../src/features/communities/community-icon";
import { communityDestination } from "../../src/features/communities/destination";
import { communityName } from "../../src/features/communities/names";
import type { Communities } from "../../src/features/communities/service";
import { writeClipboardText } from "../../src/shared/clipboard";
import {
  ArrowsLeftRightIcon,
  GlobeIcon,
  LinkIcon,
  PlusIcon,
  SignOutIcon,
  SlidersHorizontalIcon,
  TrashIcon,
} from "../../src/shared/design-system/icons/index";
import { Avatar } from "../../src/shared/design-system/ui/Avatar";
import {
  MenuIcon,
  MenuItem,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuSubmenu,
  MenuSubmenuPopup,
  MenuSubmenuTrigger,
} from "../../src/shared/design-system/ui/Menu";
import { useToastNotification } from "../../src/shared/design-system/ui/Toast";
import { useGuest } from "./guest";

export function CommunityMenu({
  communities,
  onCommunity,
  onSwitchCommunity,
  onSettings,
}: {
  communities: Communities;
  onCommunity(action: "switch" | "leave" | "remove" | "join"): void;
  /** Picks a community (null: Personal space), as 0.X's list with the
   * active one checked; without it, Switch community asks the shell. */
  onSwitchCommunity?: ((id: string | null) => void) | undefined;
  /** The active community's settings. */
  onSettings(): void;
}) {
  const { selected, memberships } = useSyncExternalStore(
    communities.subscribe,
    communities.snapshot,
  );
  const activeCommunity = memberships?.find(
    (membership) => membership.id === selected,
  );
  const communityLabel = activeCommunity
    ? communityName(activeCommunity)
    : "Personal space";
  const notify = useToastNotification();
  const guest = useGuest();
  return (
    <>
      <MenuSeparator />
      <MenuSubmenu>
        <MenuSubmenuTrigger>
          <MenuIcon>
            <GlobeIcon size={16} aria-hidden="true" />
          </MenuIcon>
          {communityLabel}
        </MenuSubmenuTrigger>
        <MenuSubmenuPopup aria-label={communityLabel}>
          {activeCommunity && (
            <>
              <MenuItem
                onClick={() =>
                  void writeClipboardText(
                    communityDestination(activeCommunity.id).url,
                  ).then(
                    () => notify("Community URL copied.", "success"),
                    () => notify("Unable to copy the community URL.", "error"),
                  )
                }
              >
                <MenuIcon>
                  <LinkIcon size={16} aria-hidden="true" />
                </MenuIcon>
                Copy community URL
              </MenuItem>
              {!guest && (
                <MenuItem onClick={onSettings}>
                  <MenuIcon>
                    <SlidersHorizontalIcon size={16} aria-hidden="true" />
                  </MenuIcon>
                  Community settings
                </MenuItem>
              )}
            </>
          )}
          <MenuItem onClick={() => onCommunity("join")}>
            <MenuIcon>
              <PlusIcon size={16} aria-hidden="true" />
            </MenuIcon>
            Add a community
          </MenuItem>
          {onSwitchCommunity ? (
            // LOCAL DIVERGENCE: a submenu of the communities, as
            // 0.X's, not the dock's switcher popup.
            <MenuSubmenu>
              <MenuSubmenuTrigger>
                <MenuIcon>
                  <ArrowsLeftRightIcon size={16} aria-hidden="true" />
                </MenuIcon>
                Switch community
              </MenuSubmenuTrigger>
              <MenuSubmenuPopup aria-label="Switch community">
                <MenuRadioGroup
                  value={selected ?? ""}
                  onValueChange={(value) => {
                    onSwitchCommunity(
                      typeof value === "string" && value ? value : null,
                    );
                  }}
                >
                  <MenuRadioItem value="">
                    <MenuIcon>
                      <GlobeIcon size={16} aria-hidden="true" />
                    </MenuIcon>
                    Personal space
                  </MenuRadioItem>
                  {(memberships ?? []).map((membership) => (
                    <MenuRadioItem key={membership.id} value={membership.id}>
                      <MenuIcon>
                        <Avatar
                          size="tiny"
                          shape="squircle"
                          alt=""
                          fallback={communityName(membership)}
                          src={communityIcon(
                            membership.publishedIcon ?? membership.icon,
                          )}
                        />
                      </MenuIcon>
                      {communityName(membership)}
                    </MenuRadioItem>
                  ))}
                </MenuRadioGroup>
              </MenuSubmenuPopup>
            </MenuSubmenu>
          ) : (
            <MenuItem onClick={() => onCommunity("switch")}>
              <MenuIcon>
                <ArrowsLeftRightIcon size={16} aria-hidden="true" />
              </MenuIcon>
              Switch community
            </MenuItem>
          )}
          {/* LOCAL DIVERGENCE: the destructive actions last, below a
            divider. */}
          {activeCommunity && (
            <>
              <MenuSeparator />
              <MenuItem tone="danger" onClick={() => onCommunity("leave")}>
                <MenuIcon>
                  <SignOutIcon size={16} aria-hidden="true" />
                </MenuIcon>
                Leave community
              </MenuItem>
              <MenuItem tone="danger" onClick={() => onCommunity("remove")}>
                <MenuIcon>
                  <TrashIcon size={16} aria-hidden="true" />
                </MenuIcon>
                Remove from this device
              </MenuItem>
            </>
          )}
        </MenuSubmenuPopup>
      </MenuSubmenu>
    </>
  );
}
