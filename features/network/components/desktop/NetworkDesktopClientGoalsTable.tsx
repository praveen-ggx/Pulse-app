/**
 * Client goals table: Client → Region → Group → Hub, collapsible.
 * Two views over the same rows:
 *  - Period: Achieved / Target / Progress for the selected month/quarter/YTD.
 *  - Timeline: one column per month (past → future) like a calendar, with
 *    placeholders where a month has no target and no trips yet.
 */
import Theme from "@/constants/Theme";
import type { GoalTargetModalSubject } from "@/features/network/components/desktop/NetworkDesktopGoalTargetModal";
import { METRONIC } from "@/features/network/components/desktop/networkDesktopHub.styles";
import { monthLabelFromKey } from "@/features/network/services/networkGoalsStorage.service";
import {
  cellProgressPct,
  sumCells,
  type ClientGoalGroupNode,
  type ClientGoalHubNode,
  type ClientGoalNode,
  type GoalCell,
  type GoalCells,
} from "@/features/network/utils/clientGoalTree.util";
import { formatINR } from "@/lib/format";
import type { OrgMember } from "@/types/organization";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Layers,
  MapPin,
  Target,
  User,
} from "lucide-react-native";
import { useCallback, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

export type GoalsTableView = "period" | "timeline";

export type KamTarget = { clientId: string; groupId: string | null; label: string };

type Props = {
  nodes: readonly ClientGoalNode[];
  view: GoalsTableView;
  periodKeys: readonly string[];
  periodLabel: string;
  timelineKeys: readonly string[];
  /** Today's YYYY-MM; later months are "upcoming". */
  currentMonthKey: string;
  memberById: ReadonlyMap<string, OrgMember>;
  canEdit: boolean;
  emptyText: string;
  onShiftTimeline: (deltaMonths: number) => void;
  onSetTarget: (subject: GoalTargetModalSubject, monthKey?: string) => void;
  onEditGroups: (clientId: string) => void;
  onAssignKam: (target: KamTarget) => void;
};

type RowKind = "client" | "territory" | "group" | "hub" | "unassigned" | "nohub";

type RowSpec = {
  key: string;
  kind: RowKind;
  depth: number;
  name: string;
  meta?: string;
  tag?: string | null;
  cells: GoalCells;
  /** Expand key when the row has children. */
  expandKey?: string;
  kam?: { member: OrgMember | null; target: KamTarget } | null;
  /** Target editing subject; undefined = target is derived (sum) or not applicable. */
  targetSubject?: GoalTargetModalSubject;
  /** Shows target column (false for hub / unassigned rows). */
  hasTarget: boolean;
  trailing?: ReactNode;
};

function memberFirstName(member: OrgMember | null): string {
  return member?.full_name?.trim().split(/\s+/)[0] ?? "";
}

function initials(member: OrgMember): string {
  const parts = (member.full_name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) || "?").toUpperCase();
}

function progressTone(pct: number | null): { fg: string; bg: string } {
  if (pct == null) return { fg: METRONIC.muted, bg: METRONIC.bodyBg };
  if (pct >= 100) return { fg: Theme.positive, bg: Theme.positiveMuted };
  if (pct >= 70) return { fg: Theme.warning, bg: Theme.warningMuted };
  return { fg: Theme.negative, bg: Theme.destructiveWash };
}

export function NetworkDesktopClientGoalsTable({
  nodes,
  view,
  periodKeys,
  periodLabel,
  timelineKeys,
  currentMonthKey,
  memberById,
  canEdit,
  emptyText,
  onShiftTimeline,
  onSetTarget,
  onEditGroups,
  onAssignKam,
}: Props) {
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const toggle = useCallback((key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const member = (id: string | null) => (id ? memberById.get(id) ?? null : null);

  const groupRows = (node: ClientGoalNode, group: ClientGoalGroupNode, depth: number): RowSpec[] => {
    const expandKey = `g:${node.clientId}:${group.id}`;
    const showHubs = group.hubs.length > 1 || (group.hubs.length === 1 && !group.singleHub);
    const row: RowSpec = {
      key: expandKey,
      kind: "group",
      depth,
      name: group.name,
      meta: group.singleHub
        ? "Single hub"
        : group.hubs.length > 0
          ? `${group.hubs.length} hub${group.hubs.length === 1 ? "" : "s"}`
          : "No hubs picked — achieved stays 0",
      tag: depth === 1 ? group.territory : null,
      cells: group.cells,
      expandKey: showHubs ? expandKey : undefined,
      kam: {
        member: member(group.kamUserId),
        target: { clientId: node.clientId, groupId: group.id, label: group.name },
      },
      targetSubject: {
        clientId: node.clientId,
        groupId: group.id,
        title: `${group.name} · target`,
        subtitle: `${node.name}${group.territory ? ` · ${group.territory}` : ""} — adds up into the client target`,
      },
      hasTarget: true,
    };
    if (!showHubs || !expanded.has(expandKey)) return [row];
    return [row, ...group.hubs.map((hub) => hubRow(node, hub, depth + 1, `${expandKey}:${hub.id}`))];
  };

  const hubRow = (_node: ClientGoalNode, hub: ClientGoalHubNode, depth: number, key: string): RowSpec => ({
    key,
    kind: "hub",
    depth,
    name: hub.name,
    meta: "Hub",
    cells: hub.cells,
    hasTarget: false,
  });

  const visibleKeys = view === "period" ? periodKeys : timelineKeys;

  const rowsFor = (node: ClientGoalNode): RowSpec[] => {
    const clientKey = `c:${node.clientId}`;
    const unassignedActual = sumCells(node.unassigned.cells, visibleKeys).actualTrips;
    const hasChildren = node.groupCount > 0 || unassignedActual > 0;
    const fromGroups = node.targetSource === "groups";
    const rows: RowSpec[] = [
      {
        key: clientKey,
        kind: "client",
        depth: 0,
        name: node.name,
        meta:
          node.groupCount > 0
            ? `${node.groupCount} group${node.groupCount === 1 ? "" : "s"}${fromGroups ? " · target = sum of groups" : ""}`
            : "No groups · one client target",
        cells: node.cells,
        expandKey: hasChildren ? clientKey : undefined,
        kam: {
          member: member(node.kamUserId),
          target: { clientId: node.clientId, groupId: null, label: node.name },
        },
        targetSubject: fromGroups
          ? undefined
          : {
              clientId: node.clientId,
              groupId: null,
              title: `${node.name} · target`,
              subtitle:
                node.groupCount > 0
                  ? "Client-level target. Once any group has a target, the client target becomes the sum of its groups."
                  : "One target for the whole client. Create groups to split it by hub or region.",
            },
        hasTarget: true,
        trailing: canEdit ? (
          <Pressable
            onPress={() => onEditGroups(node.clientId)}
            style={s.groupsBtn}
            accessibilityRole="button"
            accessibilityLabel={`Hub groups for ${node.name}`}
          >
            <Layers size={12} color={METRONIC.link} />
            <Text style={s.groupsBtnText}>Groups</Text>
          </Pressable>
        ) : null,
      },
    ];
    if (!hasChildren || !expanded.has(clientKey)) return rows;

    for (const territory of node.territories) {
      const tKey = `t:${node.clientId}:${territory.territory}`;
      rows.push({
        key: tKey,
        kind: "territory",
        depth: 1,
        name: territory.territory,
        meta: `Region · ${territory.groups.length} group${territory.groups.length === 1 ? "" : "s"}`,
        cells: territory.cells,
        expandKey: tKey,
        hasTarget: true,
      });
      if (expanded.has(tKey)) {
        territory.groups.forEach((g) => rows.push(...groupRows(node, g, 2)));
      }
    }
    node.looseGroups.forEach((g) => rows.push(...groupRows(node, g, 1)));

    if (unassignedActual > 0) {
      const uKey = `u:${node.clientId}`;
      const noHubTrips = sumCells(node.unassigned.noHub, visibleKeys).actualTrips;
      rows.push({
        key: uKey,
        kind: "unassigned",
        depth: 1,
        name: "Not in a group",
        meta: "Trips from hubs not grouped yet, or with no hub on the indent",
        cells: node.unassigned.cells,
        expandKey: uKey,
        hasTarget: false,
      });
      if (expanded.has(uKey)) {
        node.unassigned.hubs
          .filter((hub) => sumCells(hub.cells, visibleKeys).actualTrips > 0)
          .forEach((hub) => rows.push(hubRow(node, hub, 2, `${uKey}:${hub.id}`)));
        if (noHubTrips > 0) {
          rows.push({
            key: `${uKey}:nohub`,
            kind: "nohub",
            depth: 2,
            name: "No hub on trip",
            meta: "Indent has no Operations Hub (or no indent)",
            cells: node.unassigned.noHub,
            hasTarget: false,
          });
        }
      }
    }
    return rows;
  };

  const allRows = nodes.flatMap(rowsFor);
  const anyData = nodes.some((n) => {
    const total = sumCells(n.cells, visibleKeys);
    return total.actualTrips > 0 || total.targetRevenue > 0;
  });

  const nameCell = (row: RowSpec) => {
    const isOpen = row.expandKey ? expanded.has(row.expandKey) : false;
    return (
      <View style={[s.colName, { paddingLeft: 8 + row.depth * 18 }]}>
        {row.expandKey ? (
          <Pressable
            onPress={() => toggle(row.expandKey!)}
            style={s.chevron}
            accessibilityRole="button"
            accessibilityLabel={`${isOpen ? "Collapse" : "Expand"} ${row.name}`}
          >
            {isOpen ? (
              <ChevronDown size={14} color={METRONIC.subtle} />
            ) : (
              <ChevronRight size={14} color={METRONIC.subtle} />
            )}
          </Pressable>
        ) : (
          <View style={s.chevronSpacer} />
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.nameLine}>
            {row.kind === "territory" ? <MapPin size={11} color={METRONIC.subtle} /> : null}
            <Text
              style={[
                s.name,
                row.kind === "client" && s.nameClient,
                row.kind === "territory" && s.nameTerritory,
                (row.kind === "hub" || row.kind === "nohub") && s.nameHub,
                row.kind === "unassigned" && s.nameMuted,
              ]}
              numberOfLines={1}
            >
              {row.name}
            </Text>
            {row.tag ? (
              <View style={s.tag}>
                <Text style={s.tagText}>{row.tag}</Text>
              </View>
            ) : null}
          </View>
          {row.meta ? (
            <Text style={s.meta} numberOfLines={1}>
              {row.meta}
            </Text>
          ) : null}
        </View>
        {row.trailing}
      </View>
    );
  };

  const kamCell = (row: RowSpec) => {
    if (!row.kam) return <View style={s.colKam} />;
    const m = row.kam.member;
    const content = (
      <>
        {m ? (
          <View style={s.avatar}>
            <Text style={s.avatarText}>{initials(m)}</Text>
          </View>
        ) : (
          <View style={s.avatarEmpty}>
            <User size={12} color={METRONIC.muted} />
          </View>
        )}
        <Text style={[s.kamName, !m && s.kamNameEmpty]} numberOfLines={1}>
          {m ? memberFirstName(m) : canEdit ? "Assign" : "—"}
        </Text>
      </>
    );
    if (!canEdit) return <View style={s.colKam}>{content}</View>;
    return (
      <Pressable
        style={s.colKam}
        onPress={() => onAssignKam(row.kam!.target)}
        accessibilityRole="button"
        accessibilityLabel={m ? `KAM ${m.full_name ?? ""} for ${row.name}` : `Assign KAM for ${row.name}`}
      >
        {content}
      </Pressable>
    );
  };

  const targetAction = (row: RowSpec, monthKey?: string) => {
    if (!canEdit || !row.targetSubject) return null;
    return () => onSetTarget(row.targetSubject!, monthKey);
  };

  const periodCells = (row: RowSpec) => {
    const total = sumCells(row.cells, periodKeys);
    const pct = row.hasTarget ? cellProgressPct(total) : null;
    const tone = progressTone(pct);
    const onTarget = targetAction(row);
    return (
      <>
        <View style={s.colNum}>
          <Text style={s.num}>{total.actualTrips > 0 ? formatINR(total.actualRevenue) : "—"}</Text>
          {total.actualTrips > 0 ? (
            <Text style={s.numSub}>
              {total.actualTrips} trip{total.actualTrips === 1 ? "" : "s"}
            </Text>
          ) : null}
        </View>
        <View style={s.colNum}>
          {!row.hasTarget ? (
            <Text style={s.numMuted}> </Text>
          ) : total.targetRevenue > 0 ? (
            <>
              <Text style={s.num}>{formatINR(total.targetRevenue)}</Text>
              {!row.targetSubject && row.kind !== "hub" ? <Text style={s.numSub}>sum</Text> : null}
            </>
          ) : onTarget ? (
            <Pressable onPress={onTarget} style={s.setLink} accessibilityRole="button">
              <Text style={s.setLinkText}>+ Set</Text>
            </Pressable>
          ) : (
            <Text style={s.numMuted}>Not set</Text>
          )}
        </View>
        <View style={s.colProgress}>
          {pct != null ? (
            <>
              <View style={s.barTrack}>
                <View style={[s.barFill, { width: `${Math.min(100, pct)}%`, backgroundColor: tone.fg }]} />
              </View>
              <Text style={[s.pct, { color: tone.fg }]}>{pct}%</Text>
            </>
          ) : (
            <Text style={s.numMuted}>{row.hasTarget ? "—" : ""}</Text>
          )}
        </View>
        <View style={s.colAction}>
          {onTarget ? (
            <Pressable
              onPress={onTarget}
              style={s.iconBtn}
              accessibilityRole="button"
              accessibilityLabel={`Set target for ${row.name}`}
            >
              <Target size={14} color={METRONIC.link} />
            </Pressable>
          ) : null}
        </View>
      </>
    );
  };

  const monthCell = (row: RowSpec, monthKey: string) => {
    const cell: GoalCell = row.cells[monthKey] ?? { targetRevenue: 0, actualRevenue: 0, actualTrips: 0 };
    const upcoming = monthKey > currentMonthKey;
    const hasTarget = row.hasTarget && cell.targetRevenue > 0;
    const hasActual = cell.actualTrips > 0;
    const pct = hasTarget ? cellProgressPct(cell) : null;
    const tone = progressTone(upcoming ? null : pct);
    const onTarget = targetAction(row, monthKey);

    let body: ReactNode;
    if (!hasTarget && !hasActual) {
      // Placeholder: nothing planned and nothing achieved for this month.
      body = (
        <View style={s.placeholder}>
          <Text style={s.placeholderText}>
            {onTarget ? (upcoming ? "+ Plan" : "+ Set") : upcoming ? "Upcoming" : "No data"}
          </Text>
        </View>
      );
    } else {
      body = (
        <View style={[s.monthBox, hasTarget && !upcoming && { backgroundColor: tone.bg }]}>
          <Text style={s.monthActual} numberOfLines={1}>
            {hasActual ? formatINR(cell.actualRevenue) : upcoming ? "—" : "₹0"}
          </Text>
          <Text style={s.monthTarget} numberOfLines={1}>
            {hasTarget
              ? `${upcoming ? "Target" : "of"} ${formatINR(cell.targetRevenue)}`
              : row.hasTarget
                ? "no target"
                : `${cell.actualTrips} trip${cell.actualTrips === 1 ? "" : "s"}`}
          </Text>
          {pct != null && !upcoming ? (
            <Text style={[s.monthPct, { color: tone.fg }]}>{pct}%</Text>
          ) : null}
        </View>
      );
    }
    return (
      <Pressable
        key={monthKey}
        style={[s.colMonth, monthKey === currentMonthKey && s.colMonthNow]}
        onPress={onTarget ?? undefined}
        disabled={!onTarget}
        accessibilityRole={onTarget ? "button" : undefined}
        accessibilityLabel={onTarget ? `Set ${monthLabelFromKey(monthKey)} target for ${row.name}` : undefined}
      >
        {body}
      </Pressable>
    );
  };

  const header =
    view === "period" ? (
      <View style={[s.row, s.headRow]}>
        <View style={[s.colName, { paddingLeft: 38 }]}>
          <Text style={s.head}>Client / group / hub</Text>
        </View>
        <View style={s.colKam}>
          <Text style={s.head}>KAM</Text>
        </View>
        <View style={s.colNum}>
          <Text style={[s.head, s.headNum]}>Achieved</Text>
        </View>
        <View style={s.colNum}>
          <Text style={[s.head, s.headNum]}>Target</Text>
        </View>
        <View style={s.colProgress}>
          <Text style={s.head}>Progress · {periodLabel}</Text>
        </View>
        <View style={s.colAction} />
      </View>
    ) : (
      <View style={[s.row, s.headRow]}>
        <View style={[s.colName, { paddingLeft: 38 }]}>
          <Text style={s.head}>Client / group / hub</Text>
        </View>
        <View style={s.colKam}>
          <Text style={s.head}>KAM</Text>
        </View>
        <Pressable
          onPress={() => onShiftTimeline(-1)}
          style={s.shiftBtn}
          accessibilityRole="button"
          accessibilityLabel="Earlier months"
        >
          <ChevronLeft size={14} color={METRONIC.text} />
        </Pressable>
        {timelineKeys.map((key) => (
          <View key={key} style={[s.colMonth, key === currentMonthKey && s.colMonthNow]}>
            <Text style={[s.head, s.headMonth, key === currentMonthKey && s.headMonthNow]}>
              {monthLabelFromKey(key)}
            </Text>
            {key === currentMonthKey ? <Text style={s.nowTag}>This month</Text> : null}
          </View>
        ))}
        <Pressable
          onPress={() => onShiftTimeline(1)}
          style={s.shiftBtn}
          accessibilityRole="button"
          accessibilityLabel="Later months"
        >
          <ChevronRight size={14} color={METRONIC.text} />
        </Pressable>
      </View>
    );

  return (
    <ScrollView horizontal contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[s.table, view === "timeline" && s.tableTimeline]}>
        {header}
        {nodes.length === 0 ? (
          <View style={s.emptyWrap}>
            <Text style={s.emptyText}>{emptyText}</Text>
          </View>
        ) : (
          <>
            {!anyData ? (
              <View style={s.noDataBanner}>
                <Text style={s.noDataTitle}>
                  No targets or trips in {view === "period" ? periodLabel : "these months"} yet
                </Text>
                <Text style={s.noDataSub}>
                  {canEdit
                    ? "Use ‹ › to look at other months, or tap “+ Set” / “+ Plan” to add a target."
                    : "Use ‹ › to look at other months."}
                </Text>
              </View>
            ) : null}
            {allRows.map((row) => (
              <View
                key={row.key}
                style={[
                  s.row,
                  row.kind === "client" ? s.rowClient : s.rowChild,
                  row.kind === "territory" && s.rowTerritory,
                ]}
              >
                {nameCell(row)}
                {kamCell(row)}
                {view === "period" ? (
                  periodCells(row)
                ) : (
                  <>
                    <View style={s.shiftSpacer} />
                    {timelineKeys.map((key) => monthCell(row, key))}
                    <View style={s.shiftSpacer} />
                  </>
                )}
              </View>
            ))}
          </>
        )}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  table: { flex: 1, minWidth: 760 },
  tableTimeline: { minWidth: 1040 },
  row: { flexDirection: "row", alignItems: "center", minHeight: 52 },
  headRow: { minHeight: 40, borderBottomWidth: 1, borderBottomColor: METRONIC.border },
  rowClient: { borderTopWidth: 1, borderTopColor: METRONIC.border, backgroundColor: METRONIC.heroBg },
  rowChild: { backgroundColor: METRONIC.bodyBg, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: METRONIC.border },
  rowTerritory: { backgroundColor: METRONIC.heroHex },
  head: { fontSize: 11, fontWeight: "700", color: METRONIC.subtle, textTransform: "uppercase" },
  headNum: { textAlign: "right" },
  headMonth: { textAlign: "center" },
  headMonthNow: { color: METRONIC.link },
  nowTag: { fontSize: 9, color: METRONIC.link, textAlign: "center", fontWeight: "600" },
  // Fixed widths so every row's numbers line up whatever the name/badge length.
  colName: { width: 340, flexDirection: "row", alignItems: "center", gap: 4, paddingRight: 8 },
  colKam: { width: 120, flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44 },
  colNum: { flex: 1, minWidth: 124, alignItems: "flex-end", paddingRight: 12 },
  colProgress: { flex: 1.3, minWidth: 140, flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 16 },
  colAction: { width: 48, alignItems: "center" },
  colMonth: { flex: 1, minWidth: 136, paddingHorizontal: 4, paddingVertical: 4, alignSelf: "stretch", justifyContent: "center" },
  colMonthNow: { backgroundColor: Theme.positiveMuted },
  chevron: { width: 26, height: 44, alignItems: "center", justifyContent: "center" },
  chevronSpacer: { width: 26 },
  nameLine: { flexDirection: "row", alignItems: "center", gap: 6 },
  name: { fontSize: 13, fontWeight: "600", color: METRONIC.text, flexShrink: 1 },
  nameClient: { fontSize: 14, fontWeight: "700" },
  nameTerritory: { textTransform: "uppercase", fontSize: 12, letterSpacing: 0.4, color: METRONIC.subtle },
  nameHub: { fontWeight: "500", color: METRONIC.subtle },
  nameMuted: { color: METRONIC.subtle, fontStyle: "italic" },
  meta: { fontSize: 11, color: METRONIC.muted, marginTop: 1 },
  tag: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, backgroundColor: METRONIC.heroHex },
  tagText: { fontSize: 10, fontWeight: "600", color: METRONIC.subtle },
  groupsBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: METRONIC.border,
  },
  groupsBtnText: { fontSize: 11, fontWeight: "700", color: METRONIC.link },
  avatar: { width: 24, height: 24, borderRadius: 12, backgroundColor: METRONIC.link, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 9, fontWeight: "700", color: Theme.buttonPrimaryText },
  avatarEmpty: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: METRONIC.border,
    alignItems: "center",
    justifyContent: "center",
  },
  kamName: { fontSize: 12, color: METRONIC.link, fontWeight: "600", flexShrink: 1 },
  kamNameEmpty: { color: METRONIC.muted, fontWeight: "500" },
  num: { fontSize: 13, fontWeight: "700", color: METRONIC.text },
  numSub: { fontSize: 10, color: METRONIC.muted },
  numMuted: { fontSize: 12, color: METRONIC.muted },
  setLink: { minHeight: 32, justifyContent: "center", paddingHorizontal: 6 },
  setLinkText: { fontSize: 12, fontWeight: "700", color: METRONIC.link },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: METRONIC.border, overflow: "hidden" },
  barFill: { height: 6, borderRadius: 3 },
  pct: { width: 44, fontSize: 12, fontWeight: "700", textAlign: "right" },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  shiftBtn: { width: 32, height: 40, alignItems: "center", justifyContent: "center" },
  shiftSpacer: { width: 32 },
  monthBox: { borderRadius: 8, paddingHorizontal: 8, paddingVertical: 6, minHeight: 44, justifyContent: "center" },
  monthActual: { fontSize: 12, fontWeight: "700", color: METRONIC.text },
  monthTarget: { fontSize: 10, color: METRONIC.subtle },
  monthPct: { fontSize: 10, fontWeight: "700" },
  placeholder: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: METRONIC.heroHex,
    alignItems: "center",
    justifyContent: "center",
  },
  placeholderText: { fontSize: 11, color: METRONIC.muted, fontWeight: "600" },
  emptyWrap: { padding: 24, alignItems: "center" },
  emptyText: { fontSize: 13, color: METRONIC.muted },
  noDataBanner: {
    margin: 12,
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: METRONIC.muted,
    alignItems: "center",
    gap: 4,
  },
  noDataTitle: { fontSize: 13, fontWeight: "700", color: METRONIC.text },
  noDataSub: { fontSize: 12, color: METRONIC.subtle, textAlign: "center" },
});
