import type { SlackStreamTabId } from "@/features/chat/components/mobile/ChatSlackMobileChrome";
import { PULSE_CHAT_TEAM_ENABLED } from "@/features/chat/constants/chatPlatform.flags";
import { Hash, MessageSquare, Users } from "lucide-react-native";
import type { ComponentType } from "react";

export type SlackStreamTabDef = {
  id: SlackStreamTabId;
  /** Mobile bottom nav label */
  shortLabel: string;
  /** Desktop sidebar label */
  longLabel: string;
  Icon: ComponentType<{ size: number; color: string; strokeWidth?: number }>;
};

const ALL_SLACK_STREAM_TABS: SlackStreamTabDef[] = [
  { id: "network", shortLabel: "DM", longLabel: "Direct messages", Icon: MessageSquare },
  { id: "trips", shortLabel: "Trips", longLabel: "Trips", Icon: Hash },
  { id: "team", shortLabel: "Team", longLabel: "Team", Icon: Users },
];

export type ChatStreamTabAccess = {
  /** Feature flag + `team.chat` surface. */
  teamEnabled?: boolean;
  /** `tripops.chat` — trip ops / sales (and admin grants). */
  tripsEnabled?: boolean;
  /** `sales.chat` — partner / network DM. */
  networkEnabled?: boolean;
};

const DEFAULT_ACCESS: Required<ChatStreamTabAccess> = {
  teamEnabled: PULSE_CHAT_TEAM_ENABLED,
  tripsEnabled: true,
  networkEnabled: true,
};

function resolveAccess(access?: ChatStreamTabAccess): Required<ChatStreamTabAccess> {
  return {
    teamEnabled: access?.teamEnabled ?? DEFAULT_ACCESS.teamEnabled,
    tripsEnabled: access?.tripsEnabled ?? DEFAULT_ACCESS.tripsEnabled,
    networkEnabled: access?.networkEnabled ?? DEFAULT_ACCESS.networkEnabled,
  };
}

/**
 * Visible Pulse Chat scopes.
 * - Team: feature flag + `team.chat`
 * - Trips: `tripops.chat`
 * - DM/network: `sales.chat`
 */
export function getVisibleSlackStreamTabs(
  teamEnabledOrAccess: boolean | ChatStreamTabAccess = PULSE_CHAT_TEAM_ENABLED,
): SlackStreamTabDef[] {
  const access =
    typeof teamEnabledOrAccess === "boolean"
      ? resolveAccess({ teamEnabled: teamEnabledOrAccess })
      : resolveAccess(teamEnabledOrAccess);

  return ALL_SLACK_STREAM_TABS.filter((t) => {
    if (t.id === "team") return access.teamEnabled;
    if (t.id === "trips") return access.tripsEnabled;
    if (t.id === "network") return access.networkEnabled;
    return true;
  });
}

/** @deprecated Prefer `getVisibleSlackStreamTabs()` — kept for import sites that expect a const. */
export const SLACK_STREAM_TABS: SlackStreamTabDef[] = getVisibleSlackStreamTabs();

/** First allowed tab, preferring Trips → Team → DM. */
export function defaultChatStreamTab(
  access?: ChatStreamTabAccess,
): SlackStreamTabId {
  const tabs = getVisibleSlackStreamTabs(access);
  const prefer: SlackStreamTabId[] = ["trips", "team", "network"];
  for (const id of prefer) {
    if (tabs.some((t) => t.id === id)) return id;
  }
  return "trips";
}

/** Normalize deep-link / legacy tab ids to a current allowed scope. */
export function normalizeChatStreamTab(
  raw: string | null | undefined,
  opts?: ChatStreamTabAccess & { teamEnabled?: boolean },
): SlackStreamTabId {
  const access = resolveAccess(opts);
  const key = String(raw ?? "")
    .trim()
    .toLowerCase();

  let wanted: SlackStreamTabId = "trips";
  if (key === "network" || key === "dm" || key === "dms") wanted = "network";
  else if (key === "team") wanted = "team";
  else if (key === "indent" || key === "integrated" || key === "trips") {
    wanted = "trips";
  }

  const allowed = new Set(getVisibleSlackStreamTabs(access).map((t) => t.id));
  if (allowed.has(wanted)) return wanted;
  return defaultChatStreamTab(access);
}

export function isTripStreamTab(tab: SlackStreamTabId | string): boolean {
  return tab === "trips";
}
