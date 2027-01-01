/** Each channel remembers the settings of the last request sent to an
 * agent's panel (not its prompt), per viewer and browser, under the same
 * keys as 0.X's desktop client. */
import type { SavedComposerState } from "../shared/generated/state";

const key = (channelId: string, harnessId: string) =>
  `buzz.composer.${channelId}.${harnessId}`;

export function loadMemory(
  channelId: string,
  harnessId: string,
): SavedComposerState | null {
  try {
    const raw = localStorage.getItem(key(channelId, harnessId));
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === "object"
      ? (parsed as SavedComposerState)
      : null;
  } catch {
    return null;
  }
}

export function saveMemory(
  channelId: string,
  harnessId: string,
  state: SavedComposerState,
) {
  try {
    localStorage.setItem(key(channelId, harnessId), JSON.stringify(state));
  } catch {}
}
