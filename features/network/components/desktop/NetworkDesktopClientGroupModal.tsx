/**
 * Manage one client's hub groups: group hubs any way (with or without a
 * North/South/East/West tag) or keep a hub on its own. A hub sits in one
 * group only; picking a hub that is in another group moves it here.
 */
import Theme from "@/constants/Theme";
import { METRONIC } from "@/features/network/components/desktop/networkDesktopHub.styles";
import type { GoalsHub } from "@/features/network/services/networkGoalsHubs.service";
import {
  GOAL_REGION_PRESETS,
  newClientGoalGroupId,
  type ClientGoalGroup,
} from "@/features/network/services/networkGoalsStorage.service";
import { MapPin, Pencil, Plus, Trash2, X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

type Props = {
  visible: boolean;
  clientName: string;
  hubs: readonly GoalsHub[];
  groups: readonly ClientGoalGroup[];
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSaveGroup: (group: ClientGoalGroup) => Promise<void>;
  onDeleteGroup: (groupId: string) => Promise<void>;
  /** Make each given hub its own single-hub group. */
  onSplitHubs: (hubIds: string[]) => Promise<void>;
};

type Draft = {
  id: string;
  name: string;
  territory: string | null;
  hubIds: string[];
  kamUserId: string | null;
  isNew: boolean;
};

function draftFrom(group: ClientGoalGroup | null): Draft {
  return group
    ? { ...group, hubIds: [...group.hubIds], isNew: false }
    : { id: newClientGoalGroupId(), name: "", territory: null, hubIds: [], kamUserId: null, isNew: true };
}

export function NetworkDesktopClientGroupModal({
  visible,
  clientName,
  hubs,
  groups,
  saving,
  error,
  onClose,
  onSaveGroup,
  onDeleteGroup,
  onSplitHubs,
}: Props) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setDraft(null);
      setConfirmDeleteId(null);
    }
  }, [visible]);

  const hubName = useMemo(() => new Map(hubs.map((h) => [h.id, h.name])), [hubs]);
  const groupOfHub = useMemo(() => {
    const map = new Map<string, ClientGoalGroup>();
    groups.forEach((g) => g.hubIds.forEach((h) => map.set(h, g)));
    return map;
  }, [groups]);
  const ungroupedHubIds = hubs.filter((h) => !groupOfHub.has(h.id)).map((h) => h.id);

  const resolvedName = (d: Draft): string => {
    const typed = d.name.trim();
    if (typed) return typed;
    if (d.hubIds.length === 1) return hubName.get(d.hubIds[0]!) ?? "";
    return d.territory ?? "";
  };
  const draftName = draft ? resolvedName(draft) : "";
  const canSaveDraft = !!draft && !saving && draftName.length > 0;

  const toggleHub = (hubId: string) =>
    setDraft((d) =>
      d
        ? {
            ...d,
            hubIds: d.hubIds.includes(hubId)
              ? d.hubIds.filter((h) => h !== hubId)
              : [...d.hubIds, hubId],
          }
        : d,
    );

  const saveDraft = async () => {
    if (!draft || !canSaveDraft) return;
    await onSaveGroup({
      id: draft.id,
      name: draftName,
      territory: draft.territory,
      hubIds: draft.hubIds,
      kamUserId: draft.kamUserId,
    });
    setDraft(null);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={s.overlay} onPress={onClose}>
        <Pressable style={s.card} onPress={() => {}}>
          <View style={s.header}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.title} numberOfLines={1}>
                Hub groups · {clientName}
              </Text>
              <Text style={s.sub}>
                Group hubs any way you like — by region or not. Each group gets one KAM and one
                target; the client target is the sum. A hub can be in one group only.
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={s.close} accessibilityLabel="Close">
              <X size={18} color={METRONIC.muted} />
            </Pressable>
          </View>

          {error ? <Text style={s.error}>{error}</Text> : null}

          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 10 }}>
            {draft ? (
              <View style={s.editor}>
                <Text style={s.section}>{draft.isNew ? "New group" : "Edit group"}</Text>
                <TextInput
                  style={s.input}
                  value={draft.name}
                  onChangeText={(name) => setDraft((d) => (d ? { ...d, name } : d))}
                  placeholder={
                    draftName ? `Name (default: ${draftName})` : "Group name, e.g. Chennai team"
                  }
                  placeholderTextColor={METRONIC.muted}
                  accessibilityLabel="Group name"
                />

                <Text style={s.section}>Region (optional)</Text>
                <View style={s.chipRow}>
                  {[null, ...GOAL_REGION_PRESETS].map((t) => {
                    const active = draft.territory === t;
                    return (
                      <Pressable
                        key={t ?? "none"}
                        onPress={() => setDraft((d) => (d ? { ...d, territory: t } : d))}
                        style={[s.chip, active && s.chipOn]}
                        accessibilityRole="button"
                      >
                        <Text style={[s.chipText, active && s.chipTextOn]}>{t ?? "No region"}</Text>
                      </Pressable>
                    );
                  })}
                </View>

                <Text style={s.section}>Hubs ({draft.hubIds.length} picked)</Text>
                {hubs.length === 0 ? (
                  <Text style={s.hint}>
                    This client has no Operations Hubs yet. Add them in the client profile, or save
                    a group without hubs to plan a target now.
                  </Text>
                ) : (
                  <View style={s.chipRow}>
                    {hubs.map((hub) => {
                      const active = draft.hubIds.includes(hub.id);
                      const owner = groupOfHub.get(hub.id);
                      const elsewhere = owner && owner.id !== draft.id;
                      return (
                        <Pressable
                          key={hub.id}
                          onPress={() => toggleHub(hub.id)}
                          style={[s.chip, active && s.chipOn]}
                          accessibilityRole="button"
                          accessibilityLabel={`${hub.name}${elsewhere ? `, now in ${owner!.name}` : ""}`}
                        >
                          <Text style={[s.chipText, active && s.chipTextOn]}>{hub.name}</Text>
                          {elsewhere && !active ? (
                            <Text style={s.chipHint}>in {owner!.name}</Text>
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
                {draft.hubIds.some((h) => {
                  const owner = groupOfHub.get(h);
                  return owner && owner.id !== draft.id;
                }) ? (
                  <Text style={s.hint}>Hubs picked from another group will move to this one.</Text>
                ) : null}

                <View style={s.actions}>
                  <Pressable style={s.ghostBtn} onPress={() => setDraft(null)} disabled={saving}>
                    <Text style={s.ghostText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    style={[s.primaryBtn, !canSaveDraft && s.btnOff]}
                    onPress={() => void saveDraft()}
                    disabled={!canSaveDraft}
                  >
                    <Text style={s.primaryText}>{saving ? "Saving…" : "Save group"}</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <View style={s.actionsLeft}>
                <Pressable style={s.primaryBtn} onPress={() => setDraft(draftFrom(null))}>
                  <Plus size={14} color={Theme.buttonPrimaryText} />
                  <Text style={s.primaryText}>New group</Text>
                </Pressable>
                {ungroupedHubIds.length > 0 ? (
                  <Pressable
                    style={s.ghostBtn}
                    disabled={saving}
                    onPress={() => void onSplitHubs(ungroupedHubIds)}
                  >
                    <Text style={s.ghostText}>
                      Keep {ungroupedHubIds.length} ungrouped hub
                      {ungroupedHubIds.length === 1 ? "" : "s"} separate
                    </Text>
                  </Pressable>
                ) : null}
              </View>
            )}

            {groups.length === 0 && !draft ? (
              <View style={s.empty}>
                <Text style={s.emptyTitle}>No groups yet</Text>
                <Text style={s.hint}>
                  Without groups the client has one target. Create a group to split it by hub,
                  team or region.
                </Text>
              </View>
            ) : null}

            {groups.map((group) => (
              <View key={group.id} style={s.groupRow}>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <View style={s.groupTitleRow}>
                    <Text style={s.groupName} numberOfLines={1}>
                      {group.name}
                    </Text>
                    {group.territory ? (
                      <View style={s.territoryTag}>
                        <MapPin size={10} color={METRONIC.subtle} />
                        <Text style={s.territoryText}>{group.territory}</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.hint} numberOfLines={2}>
                    {group.hubIds.length > 0
                      ? group.hubIds.map((h) => hubName.get(h) ?? "Hub removed").join(" · ")
                      : "No hubs picked yet"}
                  </Text>
                </View>
                {confirmDeleteId === group.id ? (
                  <View style={s.confirmRow}>
                    <Text style={s.hint}>Delete group and its targets?</Text>
                    <Pressable
                      style={s.dangerBtn}
                      disabled={saving}
                      onPress={() => {
                        setConfirmDeleteId(null);
                        void onDeleteGroup(group.id);
                      }}
                    >
                      <Text style={s.primaryText}>Delete</Text>
                    </Pressable>
                    <Pressable style={s.ghostBtn} onPress={() => setConfirmDeleteId(null)}>
                      <Text style={s.ghostText}>Keep</Text>
                    </Pressable>
                  </View>
                ) : (
                  <View style={s.iconRow}>
                    <Pressable
                      style={s.iconBtn}
                      onPress={() => setDraft(draftFrom(group))}
                      accessibilityLabel={`Edit ${group.name}`}
                    >
                      <Pencil size={14} color={METRONIC.subtle} />
                    </Pressable>
                    <Pressable
                      style={s.iconBtn}
                      onPress={() => setConfirmDeleteId(group.id)}
                      accessibilityLabel={`Delete ${group.name}`}
                    >
                      <Trash2 size={14} color={Theme.negative} />
                    </Pressable>
                  </View>
                )}
              </View>
            ))}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: Theme.overlayBackdrop,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  card: { backgroundColor: METRONIC.heroBg, borderRadius: 16, padding: 20, width: "100%", maxWidth: 560, gap: 10 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  close: { width: 44, height: 44, alignItems: "center", justifyContent: "center", marginTop: -10, marginRight: -10 },
  title: { fontSize: 16, fontWeight: "700", color: METRONIC.text },
  sub: { fontSize: 12, color: METRONIC.subtle, marginTop: 4, lineHeight: 17 },
  error: {
    fontSize: 12,
    color: Theme.negative,
    backgroundColor: Theme.destructiveWash,
    padding: 8,
    borderRadius: 8,
  },
  editor: { gap: 8, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: METRONIC.border, backgroundColor: METRONIC.bodyBg },
  section: { fontSize: 11, fontWeight: "700", color: METRONIC.subtle, textTransform: "uppercase" },
  input: {
    height: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: METRONIC.link,
    paddingHorizontal: 12,
    fontSize: 14,
    color: METRONIC.text,
    backgroundColor: METRONIC.heroBg,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    minHeight: 34,
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 17,
    borderWidth: 1,
    borderColor: METRONIC.border,
    backgroundColor: METRONIC.heroBg,
    justifyContent: "center",
  },
  chipOn: { borderColor: METRONIC.link, backgroundColor: Theme.positiveMuted },
  chipText: { fontSize: 12, fontWeight: "600", color: METRONIC.subtle },
  chipTextOn: { color: METRONIC.text },
  chipHint: { fontSize: 10, color: METRONIC.muted },
  hint: { fontSize: 12, color: METRONIC.subtle, lineHeight: 16 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: 8, marginTop: 4 },
  actionsLeft: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  primaryBtn: {
    minHeight: 44,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: METRONIC.link,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  primaryText: { fontSize: 13, fontWeight: "700", color: Theme.buttonPrimaryText },
  ghostBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: METRONIC.border,
    justifyContent: "center",
  },
  ghostText: { fontSize: 13, fontWeight: "600", color: METRONIC.subtle },
  dangerBtn: { minHeight: 44, paddingHorizontal: 14, borderRadius: 8, backgroundColor: Theme.negative, justifyContent: "center" },
  btnOff: { opacity: 0.5 },
  empty: { padding: 16, borderRadius: 12, borderWidth: 1, borderStyle: "dashed", borderColor: METRONIC.muted, gap: 4 },
  emptyTitle: { fontSize: 13, fontWeight: "700", color: METRONIC.text },
  groupRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: METRONIC.border,
  },
  groupTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  groupName: { fontSize: 14, fontWeight: "700", color: METRONIC.text, flexShrink: 1 },
  territoryTag: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: METRONIC.bodyBg,
  },
  territoryText: { fontSize: 10, fontWeight: "600", color: METRONIC.subtle },
  iconRow: { flexDirection: "row", gap: 4 },
  iconBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 8 },
  confirmRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end", maxWidth: 260 },
});
