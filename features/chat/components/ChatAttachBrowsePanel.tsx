/**
 * Attach flow lists — parties (client / supplier) and trips.
 *
 * Stateless with respect to navigation: the parent sheet owns the
 * source → party → trip → files steps and simply renders the list for the
 * current step. Data is cached per org/party via TanStack Query so moving
 * back and forth through the breadcrumb is instant.
 */
import Theme from "@/constants/Theme";
import {
  CHAT_ACCENT,
  CHAT_SURFACE,
  CHAT_TEXT_MUTED,
  CHAT_TEXT_PRIMARY,
  CHAT_TEXT_SECONDARY,
} from "@/features/chat/chatTheme";
import { SLACK_TYPE } from "@/features/chat/components/mobile/chatSlackMobile.styles";
import {
  listChatHubParties,
  listChatHubRecentTrips,
  listChatHubTripsForParty,
  type ChatHubParty,
  type ChatHubPartyKind,
  type ChatHubTripStage,
  type ChatHubTripSummary,
} from "@/features/chat/services/chatDocumentHub.service";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, MapPin, Search, Truck } from "lucide-react-native";
import { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

const STALE_MS = 60_000;

export const chatAttachQueryKeys = {
  parties: (orgId: string, kind: ChatHubPartyKind) =>
    ["chat-attach", "parties", orgId, kind] as const,
  trips: (orgId: string, kind: ChatHubPartyKind | "all", partyId: string | null) =>
    ["chat-attach", "trips", orgId, kind, partyId] as const,
};

// ── small formatting helpers ────────────────────────────────────────────────

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function relativeAgo(iso: string | null): string | null {
  const d = parseDate(iso);
  if (!d) return null;
  const days = Math.floor((Date.now() - d.getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export function partyInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 1).toUpperCase();
  return `${parts[0]!.slice(0, 1)}${parts[1]!.slice(0, 1)}`.toUpperCase();
}

const AVATAR_TONES: { bg: string; fg: string }[] = [
  { bg: Theme.accentGold, fg: Theme.textPrimaryDark },
  { bg: Theme.brandBlueSoft, fg: Theme.brandBlueInk },
  { bg: Theme.positiveMuted, fg: Theme.positive },
  { bg: Theme.avatarIndigo, fg: Theme.avatarIndigoText },
  { bg: Theme.accentBrownWash, fg: Theme.accentBrownDeep },
];

export function partyTone(name: string): { bg: string; fg: string } {
  let h = 0;
  for (let i = 0; i < name.length; i += 1) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[h % AVATAR_TONES.length]!;
}

export function tripStageTone(stage: ChatHubTripStage): { bg: string; fg: string } {
  if (stage === "done") return { bg: Theme.positiveMuted, fg: Theme.positive };
  if (stage === "cancelled") return { bg: Theme.destructiveWash, fg: Theme.destructive };
  return { bg: Theme.brandBlueSoft, fg: Theme.brandBlueInk };
}

function prettyStatus(status: string | null): string {
  const raw = String(status ?? "").trim().replace(/_/g, " ");
  if (!raw) return "Trip";
  return raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase();
}

// ── shared bits ─────────────────────────────────────────────────────────────

function SearchField({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
}) {
  return (
    <View style={styles.searchWrap}>
      <Search size={14} color={CHAT_TEXT_MUTED} strokeWidth={2.2} />
      <TextInput
        style={styles.searchInput}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={CHAT_TEXT_MUTED}
        autoCorrect={false}
        autoCapitalize="none"
        accessibilityLabel={placeholder}
      />
    </View>
  );
}

function ListState({
  loading,
  error,
  emptyText,
  isEmpty,
  onRetry,
}: {
  loading: boolean;
  error: unknown;
  emptyText: string;
  isEmpty: boolean;
  onRetry: () => void;
}) {
  if (loading) {
    return (
      <View style={styles.skeletonWrap}>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.skeletonRow}>
            <View style={styles.skeletonAvatar} />
            <View style={{ flex: 1, gap: 6 }}>
              <View style={[styles.skeletonLine, { width: "55%" }]} />
              <View style={[styles.skeletonLine, { width: "35%" }]} />
            </View>
          </View>
        ))}
      </View>
    );
  }
  if (error) {
    return (
      <View style={styles.stateBox}>
        <Text style={styles.errorText}>
          {error instanceof Error ? error.message : "Could not load this list."}
        </Text>
        <Pressable onPress={onRetry} style={styles.retryBtn} accessibilityRole="button">
          <Text style={styles.retryText}>Try again</Text>
        </Pressable>
      </View>
    );
  }
  if (isEmpty) {
    return (
      <View style={styles.stateBox}>
        <Text style={styles.emptyText}>{emptyText}</Text>
      </View>
    );
  }
  return null;
}

// ── parties ─────────────────────────────────────────────────────────────────

export function AttachPartyList({
  orgId,
  kind,
  onPick,
}: {
  orgId: string;
  kind: ChatHubPartyKind;
  onPick: (party: ChatHubParty) => void;
}) {
  const [query, setQuery] = useState("");
  const partiesQ = useQuery({
    queryKey: chatAttachQueryKeys.parties(orgId, kind),
    queryFn: () => listChatHubParties(orgId, kind),
    enabled: Boolean(orgId),
    staleTime: STALE_MS,
  });

  const needle = query.trim().toLowerCase();
  const all = useMemo(() => partiesQ.data ?? [], [partiesQ.data]);
  const filtered = useMemo(
    () => (needle ? all.filter((p) => p.name.toLowerCase().includes(needle)) : all),
    [all, needle],
  );
  const active = needle ? [] : filtered.filter((p) => p.recentTripCount > 0);
  const rest = needle ? filtered : filtered.filter((p) => p.recentTripCount === 0);
  const noun = kind === "client" ? "clients" : "suppliers";

  const renderRow = (p: ChatHubParty) => {
    const tone = partyTone(p.name);
    const ago = relativeAgo(p.lastTripAt);
    return (
      <Pressable
        key={p.id}
        style={({ pressed }) => [styles.partyRow, pressed && styles.pressed]}
        onPress={() => onPick(p)}
        accessibilityRole="button"
        accessibilityLabel={`${p.name}, show trips`}
      >
        <View style={[styles.avatar, { backgroundColor: tone.bg }]}>
          <Text style={[styles.avatarText, { color: tone.fg }]}>{partyInitials(p.name)}</Text>
        </View>
        <View style={styles.flexCol}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {p.name}
          </Text>
          <Text style={styles.rowMeta} numberOfLines={1}>
            {p.recentTripCount > 0
              ? `${p.recentTripCount} recent trip${p.recentTripCount === 1 ? "" : "s"}${ago ? ` · last ${ago}` : ""}`
              : "No recent trips"}
          </Text>
        </View>
        {p.recentTripCount > 0 ? (
          <View style={styles.countBadge}>
            <Text style={styles.countBadgeText}>{p.recentTripCount}</Text>
          </View>
        ) : null}
        <ChevronRight size={16} color={CHAT_TEXT_MUTED} strokeWidth={2.2} />
      </Pressable>
    );
  };

  return (
    <View style={styles.fill}>
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder={`Search ${noun}…`}
      />
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <ListState
          loading={partiesQ.isLoading}
          error={partiesQ.error}
          isEmpty={filtered.length === 0}
          emptyText={needle ? `No ${noun} match “${query.trim()}”` : `No ${noun} yet`}
          onRetry={() => void partiesQ.refetch()}
        />
        {!partiesQ.isLoading && !partiesQ.error ? (
          <>
            {active.length > 0 ? (
              <Text style={styles.groupLabel}>Recently active</Text>
            ) : null}
            {active.map(renderRow)}
            {rest.length > 0 && active.length > 0 ? (
              <Text style={styles.groupLabel}>All {noun}</Text>
            ) : null}
            {rest.map(renderRow)}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ── trips ───────────────────────────────────────────────────────────────────

type StageFilter = "all" | ChatHubTripStage;

export function AttachTripList({
  orgId,
  party,
  onPick,
}: {
  orgId: string;
  /** null → recent org trips. */
  party: ChatHubParty | null;
  onPick: (trip: ChatHubTripSummary) => void;
}) {
  const [query, setQuery] = useState("");
  const [stage, setStage] = useState<StageFilter>("all");

  const tripsQ = useQuery({
    queryKey: chatAttachQueryKeys.trips(orgId, party?.kind ?? "all", party?.id ?? null),
    queryFn: () =>
      party
        ? listChatHubTripsForParty({ orgId, kind: party.kind, partyId: party.id })
        : listChatHubRecentTrips(orgId),
    enabled: Boolean(orgId),
    staleTime: STALE_MS,
  });

  const trips = useMemo(() => tripsQ.data ?? [], [tripsQ.data]);
  const counts = useMemo(() => {
    const c = { all: trips.length, active: 0, done: 0, cancelled: 0 };
    for (const t of trips) c[t.stage] += 1;
    return c;
  }, [trips]);

  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      trips.filter((t) => {
        if (stage !== "all" && t.stage !== stage) return false;
        if (!needle) return true;
        return [t.label, t.route, t.status, t.vehicle_number, t.party_name]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(needle));
      }),
    [trips, stage, needle],
  );

  const stageTabs: { key: StageFilter; label: string }[] = [
    { key: "all", label: "All" },
    { key: "active", label: "Active" },
    { key: "done", label: "Completed" },
    ...(counts.cancelled > 0 ? [{ key: "cancelled" as const, label: "Cancelled" }] : []),
  ];

  return (
    <View style={styles.fill}>
      <SearchField
        value={query}
        onChange={setQuery}
        placeholder="Search trip no., route, vehicle…"
      />
      {trips.length > 0 ? (
        <View style={styles.stageRow}>
          {stageTabs.map((tab) => {
            const on = stage === tab.key;
            const n = counts[tab.key];
            return (
              <Pressable
                key={tab.key}
                onPress={() => setStage(tab.key)}
                style={[styles.stageTab, on && styles.stageTabOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.stageTabText, on && styles.stageTabTextOn]}>
                  {tab.label}
                </Text>
                <Text style={[styles.stageTabCount, on && styles.stageTabTextOn]}>{n}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <ScrollView
        style={styles.fill}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        nestedScrollEnabled
      >
        <ListState
          loading={tripsQ.isLoading}
          error={tripsQ.error}
          isEmpty={visible.length === 0}
          emptyText={
            trips.length === 0
              ? party
                ? `No trips for ${party.name} yet`
                : "No trips yet"
              : "No trips match these filters"
          }
          onRetry={() => void tripsQ.refetch()}
        />
        {!tripsQ.isLoading && !tripsQ.error
          ? visible.map((t) => (
              <AttachTripCard key={t.id} trip={t} showParty={!party} onPress={() => onPick(t)} />
            ))
          : null}
      </ScrollView>
    </View>
  );
}

function AttachTripCard({
  trip,
  showParty,
  onPress,
}: {
  trip: ChatHubTripSummary;
  showParty: boolean;
  onPress: () => void;
}) {
  const tone = tripStageTone(trip.stage);
  const d = parseDate(trip.date);
  const meta = [trip.vehicle_number, showParty ? trip.party_name : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <Pressable
      style={({ pressed }) => [styles.tripCard, pressed && styles.pressed]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${trip.label}, ${trip.route}, open files`}
    >
      <View style={styles.dateBlock}>
        {d ? (
          <>
            <Text style={styles.dateDay}>{d.getDate()}</Text>
            <Text style={styles.dateMonth}>{MONTHS[d.getMonth()]}</Text>
          </>
        ) : (
          <Truck size={16} color={CHAT_ACCENT} strokeWidth={2.2} />
        )}
      </View>
      <View style={styles.flexCol}>
        <View style={styles.tripTitleRow}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {trip.label}
          </Text>
          <View style={[styles.statusChip, { backgroundColor: tone.bg }]}>
            <Text style={[styles.statusChipText, { color: tone.fg }]} numberOfLines={1}>
              {prettyStatus(trip.status)}
            </Text>
          </View>
        </View>
        <View style={styles.routeRow}>
          <MapPin size={11} color={CHAT_TEXT_MUTED} strokeWidth={2.2} />
          <Text style={styles.rowMeta} numberOfLines={1}>
            {trip.route}
          </Text>
        </View>
        {meta ? (
          <Text style={styles.tripMeta} numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={16} color={CHAT_TEXT_MUTED} strokeWidth={2.2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minHeight: 0 },
  flexCol: { flex: 1, minWidth: 0, gap: 2 },
  pressed: { opacity: 0.85 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 8,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: 12,
    backgroundColor: Theme.surfaceGray,
  },
  searchInput: {
    flex: 1,
    minWidth: 0,
    height: 40,
    fontSize: SLACK_TYPE.searchInput - 1,
    color: CHAT_TEXT_PRIMARY,
  },
  listContent: {
    paddingHorizontal: 12,
    paddingBottom: 16,
    gap: 6,
  },
  groupLabel: {
    marginTop: 8,
    marginBottom: 2,
    marginHorizontal: 6,
    fontSize: SLACK_TYPE.peopleSection,
    fontWeight: "800",
    color: CHAT_TEXT_MUTED,
    letterSpacing: 0.7,
    textTransform: "uppercase",
  },
  partyRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 56,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: CHAT_SURFACE,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.surfaceBorder,
  },
  avatar: {
    width: 38,
    height: 38,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 13, fontWeight: "800" },
  countBadge: {
    minWidth: 24,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.accentGoldMuted,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.accentGoldBorder,
  },
  countBadgeText: { fontSize: 11, fontWeight: "800", color: Theme.textPrimaryDark },
  rowTitle: {
    flexShrink: 1,
    fontSize: SLACK_TYPE.msgName,
    fontWeight: "700",
    color: CHAT_TEXT_PRIMARY,
    letterSpacing: -0.1,
  },
  rowMeta: {
    flexShrink: 1,
    fontSize: SLACK_TYPE.listPreview,
    fontWeight: "500",
    color: CHAT_TEXT_SECONDARY,
  },
  stageRow: {
    flexDirection: "row",
    gap: 6,
    marginHorizontal: 16,
    marginBottom: 8,
    flexWrap: "wrap",
  },
  stageTab: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    height: 30,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: CHAT_SURFACE,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.surfaceBorder,
  },
  stageTabOn: {
    backgroundColor: Theme.textPrimaryDark,
    borderColor: Theme.textPrimaryDark,
  },
  stageTabText: { fontSize: 12, fontWeight: "700", color: CHAT_TEXT_SECONDARY },
  stageTabCount: { fontSize: 11, fontWeight: "800", color: CHAT_TEXT_MUTED },
  stageTabTextOn: { color: Theme.textOnDark },
  tripCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 12,
    backgroundColor: CHAT_SURFACE,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.surfaceBorder,
  },
  dateBlock: {
    width: 44,
    height: 46,
    borderRadius: 10,
    backgroundColor: Theme.brandBlueMist,
    alignItems: "center",
    justifyContent: "center",
  },
  dateDay: { fontSize: 16, fontWeight: "800", color: Theme.brandBlueInk, lineHeight: 18 },
  dateMonth: {
    fontSize: 10,
    fontWeight: "700",
    color: Theme.brandBlueInk,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  tripTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  statusChip: {
    maxWidth: 110,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  statusChipText: { fontSize: 10, fontWeight: "800", letterSpacing: 0.2 },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  tripMeta: {
    fontSize: 11,
    fontWeight: "600",
    color: CHAT_TEXT_MUTED,
  },
  skeletonWrap: { gap: 6 },
  skeletonRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.surfaceBorder,
  },
  skeletonAvatar: {
    width: 38,
    height: 38,
    borderRadius: 11,
    backgroundColor: Theme.surfaceGray,
  },
  skeletonLine: { height: 10, borderRadius: 5, backgroundColor: Theme.surfaceGray },
  stateBox: { alignItems: "center", paddingVertical: 28, gap: 10 },
  emptyText: {
    fontSize: SLACK_TYPE.listPreview,
    color: CHAT_TEXT_MUTED,
    textAlign: "center",
  },
  errorText: {
    fontSize: SLACK_TYPE.listPreview,
    color: Theme.destructive,
    textAlign: "center",
    paddingHorizontal: 16,
  },
  retryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
  },
  retryText: { fontSize: 12, fontWeight: "700", color: CHAT_TEXT_PRIMARY },
});
