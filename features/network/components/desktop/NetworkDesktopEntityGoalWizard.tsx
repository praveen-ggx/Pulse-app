/**
 * Goal-setting modal — client / asset detail, 3-month history, and target plan in one view.
 */
import Theme from "@/constants/Theme";
import type { ClientRow } from "@/features/clients/services/clients.service";
import { formatClientPhoneDisplay } from "@/features/clients/utils/clientManagement.util";
import {
  METRONIC,
  networkDesktopHubStyles as styles,
} from "@/features/network/components/desktop/networkDesktopHub.styles";
import type { GoalFocus } from "@/features/network/services/networkGoalsStorage.service";
import {
  GOAL_REGION_PRESETS,
  getClientTerritoryTarget,
  getMonthStore,
  monthLabelFromKey,
  previousMonthKey,
  resolveClientMonthTarget,
} from "@/features/network/services/networkGoalsStorage.service";
import type { NetworkGoalsStore } from "@/features/network/services/networkGoalsStorage.service";
import {
  buildEntityMonthlyPerformance,
  getPriorMonthKeys,
  recommendEntityGoalTarget,
  type EntityGoalRow,
  type EntityMonthPerformance,
} from "@/features/network/utils/connectionGoalsAnalytics.util";
import type { TripRow } from "@/features/trips/services/trips.service";
import { formatINRChip } from "@/lib/format";
import { ChevronDown, ChevronRight, Copy, Sparkles, Target, X } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type GoalWizardSavePayload = {
  revenueInr: number;
  tripCount: number;
  /** When set, client goal is saved as per-territory targets (sum = client total). */
  territoryTargets?: Record<string, number>;
};

type Props = {
  visible: boolean;
  focus: GoalFocus;
  entity: EntityGoalRow | null;
  client?: ClientRow | null;
  selectedMonthKey: string;
  goalsStore: NetworkGoalsStore;
  trips: readonly TripRow[];
  saving?: boolean;
  onClose: () => void;
  onSave: (payload: GoalWizardSavePayload) => Promise<void>;
};

function HistoryRow({ row, showTrips }: { row: EntityMonthPerformance; showTrips: boolean }) {
  return (
    <View style={styles.goalsWizardHistoryRow}>
      <Text style={[styles.goalsWizardHistoryCell, styles.goalsWizardHistoryMonth]}>
        {row.label}
      </Text>
      <Text style={[styles.goalsWizardHistoryCell, styles.goalsWizardHistoryNum]}>
        {formatINRChip(row.actualRevenue)}
        {showTrips ? ` · ${row.actualTrips} trips` : ""}
      </Text>
      <Text style={[styles.goalsWizardHistoryCell, styles.goalsWizardHistoryNum]}>
        {row.targetRevenue > 0 ? formatINRChip(row.targetRevenue) : "—"}
        {showTrips && row.targetTrips > 0 ? ` · ${row.targetTrips}` : ""}
      </Text>
      <Text style={[styles.goalsWizardHistoryCell, styles.goalsWizardHistoryPct]}>
        {row.targetRevenue > 0 ? `${row.revenueProgressPct}%` : "—"}
      </Text>
    </View>
  );
}

export function NetworkDesktopEntityGoalWizard({
  visible,
  focus,
  entity,
  client,
  selectedMonthKey,
  goalsStore,
  trips,
  saving = false,
  onClose,
  onSave,
}: Props) {
  const insets = useSafeAreaInsets();
  const [revenueDraft, setRevenueDraft] = useState("");
  const [tripsDraft, setTripsDraft] = useState("");
  const [planMode, setPlanMode] = useState<"recommend" | "carry" | "custom">("recommend");
  const [territoryOpen, setTerritoryOpen] = useState(true);
  const [territoryDrafts, setTerritoryDrafts] = useState<Record<string, string>>(
    {},
  );

  const historyMonthKeys = useMemo(
    () => getPriorMonthKeys(selectedMonthKey, 3),
    [selectedMonthKey],
  );

  const clientTerritories = useMemo(() => {
    if (!entity || focus !== "client") return [] as string[];
    const tagged = entity.regions ?? [];
    // N/S/E/W first, then hubs (Periyapalayam / oragadam / …)
    const ordered = [
      ...tagged.filter((t) =>
        (GOAL_REGION_PRESETS as readonly string[]).includes(t),
      ),
      ...tagged.filter(
        (t) => !(GOAL_REGION_PRESETS as readonly string[]).includes(t),
      ),
    ];
    return [...new Set(ordered)];
  }, [entity, focus]);

  const hasTerritoryMode = focus === "client" && clientTerritories.length > 0;

  const history = useMemo(() => {
    if (!entity) return [];
    return buildEntityMonthlyPerformance(
      focus,
      entity.id,
      trips,
      goalsStore,
      historyMonthKeys,
    );
  }, [entity, focus, goalsStore, historyMonthKeys, trips]);

  const prevMonthKey = useMemo(
    () => previousMonthKey(selectedMonthKey),
    [selectedMonthKey],
  );

  const previousMonthTarget = useMemo(() => {
    if (!entity || !prevMonthKey) {
      return { revenueInr: 0, tripCount: 0 };
    }
    const month = getMonthStore(goalsStore, prevMonthKey);
    const bucket =
      focus === "client"
        ? month.clients
        : focus === "vehicle"
          ? month.vehicles
          : month.drivers;
    return bucket[entity.id] ?? { revenueInr: 0, tripCount: 0 };
  }, [entity, focus, goalsStore, prevMonthKey]);

  const recommendation = useMemo(
    () => recommendEntityGoalTarget(history, previousMonthTarget, focus),
    [focus, history, previousMonthTarget],
  );

  const currentMonthTarget = useMemo(() => {
    if (!entity) return { revenueInr: 0, tripCount: 0 };
    if (focus === "client") {
      return resolveClientMonthTarget(goalsStore, selectedMonthKey, entity.id);
    }
    const month = getMonthStore(goalsStore, selectedMonthKey);
    const bucket = focus === "vehicle" ? month.vehicles : month.drivers;
    return bucket[entity.id] ?? { revenueInr: 0, tripCount: 0 };
  }, [entity, focus, goalsStore, selectedMonthKey]);

  const territoryDraftSum = useMemo(() => {
    let sum = 0;
    for (const t of clientTerritories) {
      const n = Number((territoryDrafts[t] ?? "").replace(/,/g, "").trim());
      if (Number.isFinite(n) && n > 0) sum += n;
    }
    return sum;
  }, [clientTerritories, territoryDrafts]);

  useEffect(() => {
    if (!visible || !entity) return;
    const initialRevenue =
      currentMonthTarget.revenueInr > 0
        ? currentMonthTarget.revenueInr
        : recommendation.recommendedRevenue;
    const initialTrips =
      currentMonthTarget.tripCount > 0
        ? currentMonthTarget.tripCount
        : recommendation.recommendedTrips;
    setRevenueDraft(initialRevenue > 0 ? String(initialRevenue) : "");
    setTripsDraft(initialTrips > 0 ? String(initialTrips) : "");
    setPlanMode(currentMonthTarget.revenueInr > 0 ? "custom" : "recommend");
    setTerritoryOpen(true);
    if (focus === "client") {
      const nextDrafts: Record<string, string> = {};
      for (const t of clientTerritories) {
        const cur = getClientTerritoryTarget(
          goalsStore,
          selectedMonthKey,
          entity.id,
          t,
        );
        nextDrafts[t] = cur.revenueInr > 0 ? String(cur.revenueInr) : "";
      }
      setTerritoryDrafts(nextDrafts);
    } else {
      setTerritoryDrafts({});
    }
  }, [
    visible,
    entity,
    currentMonthTarget,
    recommendation,
    focus,
    clientTerritories,
    goalsStore,
    selectedMonthKey,
  ]);

  if (!entity) return null;

  const focusLabel =
    focus === "client" ? "Client" : focus === "vehicle" ? "Vehicle" : "Driver";
  const showTrips = focus !== "client";
  const canCarryForward =
    Boolean(prevMonthKey) &&
    (previousMonthTarget.revenueInr > 0 || previousMonthTarget.tripCount > 0);

  const clientPhone =
    client?.phone != null ? formatClientPhoneDisplay(client.phone) : "—";
  const showClientPhone = clientPhone !== "—";

  const applyRecommendation = () => {
    setPlanMode("recommend");
    const amount =
      recommendation.recommendedRevenue > 0
        ? String(recommendation.recommendedRevenue)
        : "";
    setRevenueDraft(amount);
    if (hasTerritoryMode && clientTerritories.length > 0) {
      // Put full recommendation on the first territory; user can split.
      const first = clientTerritories[0];
      const next: Record<string, string> = {};
      for (const t of clientTerritories) next[t] = t === first ? amount : "";
      setTerritoryDrafts(next);
      setTerritoryOpen(true);
    }
    if (showTrips) {
      setTripsDraft(
        recommendation.recommendedTrips > 0
          ? String(recommendation.recommendedTrips)
          : "",
      );
    }
  };

  const applyCarryForward = () => {
    if (!canCarryForward) return;
    setPlanMode("carry");
    const amount =
      previousMonthTarget.revenueInr > 0
        ? String(previousMonthTarget.revenueInr)
        : "";
    setRevenueDraft(amount);
    if (hasTerritoryMode && clientTerritories.length > 0) {
      const first = clientTerritories[0];
      const next: Record<string, string> = {};
      for (const t of clientTerritories) next[t] = t === first ? amount : "";
      setTerritoryDrafts(next);
      setTerritoryOpen(true);
    }
    if (showTrips) {
      setTripsDraft(
        previousMonthTarget.tripCount > 0
          ? String(previousMonthTarget.tripCount)
          : "",
      );
    }
  };

  const handleSave = async () => {
    const tripCount = showTrips
      ? Number(tripsDraft.replace(/,/g, "").trim())
      : 0;
    if (showTrips && (!Number.isFinite(tripCount) || tripCount < 0)) return;

    if (hasTerritoryMode) {
      const territoryTargets: Record<string, number> = {};
      for (const t of clientTerritories) {
        const raw = (territoryDrafts[t] ?? "").replace(/,/g, "").trim();
        if (!raw) continue;
        const n = Number(raw);
        if (!Number.isFinite(n) || n < 0) return;
        if (n > 0) territoryTargets[t] = n;
      }
      const revenue = Object.values(territoryTargets).reduce((a, b) => a + b, 0);
      await onSave({
        revenueInr: revenue,
        tripCount: 0,
        territoryTargets,
      });
      return;
    }

    const revenue = Number(revenueDraft.replace(/,/g, "").trim());
    if (!Number.isFinite(revenue) || revenue < 0) return;
    await onSave({
      revenueInr: revenue,
      tripCount: showTrips ? Math.round(tripCount) : 0,
    });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.goalsWizardBackdrop} onPress={onClose}>
        <Pressable
          style={[styles.goalsWizardSheet, styles.goalsWizardSheetTall, { paddingBottom: insets.bottom + 12 }]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={styles.goalsWizardHeader}>
            <View style={styles.goalsWizardHeaderText}>
              <Text style={styles.goalsWizardTitle}>Set {focusLabel.toLowerCase()} goal</Text>
              <Text style={styles.goalsWizardSubtitle}>
                {entity.name} · {monthLabelFromKey(selectedMonthKey)}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <X size={18} color={METRONIC.muted} />
            </Pressable>
          </View>

          <ScrollView
            style={styles.goalsWizardBody}
            contentContainerStyle={styles.goalsWizardBodyContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.goalsWizardHero}>
              <View style={styles.goalsWizardHeroIcon}>
                <Target size={22} color={METRONIC.link} strokeWidth={2} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={styles.goalsWizardHeroName}>{entity.name}</Text>
                <Text style={styles.goalsWizardHeroMeta}>{entity.meta}</Text>
              </View>
            </View>

            {focus === "client" && client ? (
              <View style={styles.goalsWizardDetailGrid}>
                {client.contact_person ? (
                  <View style={styles.goalsWizardDetailCell}>
                    <Text style={styles.goalsWizardDetailLabel}>Contact</Text>
                    <Text style={styles.goalsWizardDetailValue}>
                      {client.contact_person}
                    </Text>
                  </View>
                ) : null}
                {showClientPhone ? (
                  <View style={styles.goalsWizardDetailCell}>
                    <Text style={styles.goalsWizardDetailLabel}>Phone</Text>
                    <Text style={styles.goalsWizardDetailValue}>{clientPhone}</Text>
                  </View>
                ) : null}
                {client.email ? (
                  <View style={styles.goalsWizardDetailCell}>
                    <Text style={styles.goalsWizardDetailLabel}>Email</Text>
                    <Text style={styles.goalsWizardDetailValue} numberOfLines={1}>
                      {client.email}
                    </Text>
                  </View>
                ) : null}
                {client.address ? (
                  <View style={[styles.goalsWizardDetailCell, styles.goalsWizardDetailWide]}>
                    <Text style={styles.goalsWizardDetailLabel}>Address</Text>
                    <Text style={styles.goalsWizardDetailValue}>{client.address}</Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.goalsWizardKpiRow}>
              <View style={styles.goalsWizardKpi}>
                <Text style={styles.goalsWizardKpiValue}>
                  {formatINRChip(entity.actualRevenue)}
                </Text>
                <Text style={styles.goalsWizardKpiLabel}>Period actual</Text>
              </View>
              <View style={styles.goalsWizardKpi}>
                <Text style={styles.goalsWizardKpiValue}>
                  {entity.targetRevenue > 0 ? formatINRChip(entity.targetRevenue) : "—"}
                </Text>
                <Text style={styles.goalsWizardKpiLabel}>Current target</Text>
              </View>
              <View style={styles.goalsWizardKpi}>
                <Text style={styles.goalsWizardKpiValue}>
                  {entity.hasTarget ? `${entity.revenueProgressPct}%` : "—"}
                </Text>
                <Text style={styles.goalsWizardKpiLabel}>Progress</Text>
              </View>
            </View>

            <Text style={styles.goalsWizardSectionTitle}>
              Last 3 months · target vs actual
            </Text>
            <View style={styles.goalsWizardHistoryHead}>
              <Text style={[styles.goalsWizardHistoryHeadCell, styles.goalsWizardHistoryMonth]}>
                Month
              </Text>
              <Text style={[styles.goalsWizardHistoryHeadCell, styles.goalsWizardHistoryNum]}>
                Actual
              </Text>
              <Text style={[styles.goalsWizardHistoryHeadCell, styles.goalsWizardHistoryNum]}>
                Target
              </Text>
              <Text style={[styles.goalsWizardHistoryHeadCell, styles.goalsWizardHistoryPct]}>
                %
              </Text>
            </View>
            {history.length === 0 ? (
              <Text style={styles.goalsWizardEmpty}>
                No prior months in range — use the recommendation or set a custom target below.
              </Text>
            ) : (
              history.map((row) => (
                <HistoryRow key={row.monthKey} row={row} showTrips={showTrips} />
              ))
            )}

            <View style={styles.goalsWizardRecommendCard}>
              <View style={styles.goalsWizardRecommendHeader}>
                <Sparkles size={16} color={METRONIC.link} />
                <Text style={styles.goalsWizardRecommendTitle}>Recommendation</Text>
              </View>
              <Text style={styles.goalsWizardRecommendAmount}>
                {formatINRChip(recommendation.recommendedRevenue)}
                {showTrips && recommendation.recommendedTrips > 0
                  ? ` · ${recommendation.recommendedTrips} trips`
                  : ""}
              </Text>
              <Text style={styles.goalsWizardRecommendBody}>{recommendation.rationale}</Text>
              <Pressable
                style={[
                  styles.goalsWizardOptionBtn,
                  planMode === "recommend" && styles.goalsWizardOptionBtnOn,
                ]}
                onPress={applyRecommendation}
              >
                <Text
                  style={[
                    styles.goalsWizardOptionBtnText,
                    planMode === "recommend" && styles.goalsWizardOptionBtnTextOn,
                  ]}
                >
                  Use recommendation
                </Text>
              </Pressable>
            </View>

            {canCarryForward && prevMonthKey ? (
              <Pressable
                style={[
                  styles.goalsWizardCarryCard,
                  planMode === "carry" && styles.goalsWizardCarryCardOn,
                ]}
                onPress={applyCarryForward}
              >
                <Copy size={16} color={METRONIC.link} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.goalsWizardCarryTitle}>
                    Carry forward {monthLabelFromKey(prevMonthKey)}
                  </Text>
                  <Text style={styles.goalsWizardCarrySub}>
                    {formatINRChip(previousMonthTarget.revenueInr)}
                    {showTrips && previousMonthTarget.tripCount > 0
                      ? ` · ${previousMonthTarget.tripCount} trips`
                      : ""}
                  </Text>
                </View>
              </Pressable>
            ) : null}

            <Text style={styles.goalsWizardSectionTitle}>Set target for {monthLabelFromKey(selectedMonthKey)}</Text>

            {hasTerritoryMode ? (
              <View style={{ marginBottom: 8 }}>
                <Pressable
                  onPress={() => setTerritoryOpen((v) => !v)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    marginBottom: 8,
                  }}
                  accessibilityRole="button"
                  accessibilityLabel="Territory breakdown"
                >
                  {territoryOpen ? (
                    <ChevronDown size={16} color={METRONIC.link} />
                  ) : (
                    <ChevronRight size={16} color={METRONIC.link} />
                  )}
                  <Text style={styles.goalsWizardFieldLabel}>
                    Territory breakdown · total{" "}
                    {territoryDraftSum > 0
                      ? formatINRChip(territoryDraftSum)
                      : "—"}
                  </Text>
                </Pressable>
                <Text style={[styles.goalsWizardHeroMeta, { marginBottom: 8 }]}>
                  Client target = sum of territories (South / North / East / West).
                </Text>
                {territoryOpen
                  ? clientTerritories.map((territory) => (
                      <View key={territory} style={{ marginBottom: 10 }}>
                        <Text style={styles.goalsWizardFieldLabel}>
                          {territory} · Revenue (INR)
                        </Text>
                        <TextInput
                          style={styles.goalsWizardInput}
                          value={territoryDrafts[territory] ?? ""}
                          onChangeText={(v) => {
                            setPlanMode("custom");
                            setTerritoryDrafts((prev) => ({
                              ...prev,
                              [territory]: v,
                            }));
                          }}
                          keyboardType="numeric"
                          placeholder={`e.g. target for ${territory}`}
                          placeholderTextColor={METRONIC.muted}
                        />
                      </View>
                    ))
                  : null}
              </View>
            ) : (
              <>
                <Text style={styles.goalsWizardFieldLabel}>Revenue (INR)</Text>
                <TextInput
                  style={styles.goalsWizardInput}
                  value={revenueDraft}
                  onChangeText={(v) => {
                    setPlanMode("custom");
                    setRevenueDraft(v);
                  }}
                  keyboardType="numeric"
                  placeholder="e.g. 200000"
                  placeholderTextColor={METRONIC.muted}
                />
              </>
            )}
            {showTrips ? (
              <>
                <Text style={styles.goalsWizardFieldLabel}>Trip count</Text>
                <TextInput
                  style={styles.goalsWizardInput}
                  value={tripsDraft}
                  onChangeText={(v) => {
                    setPlanMode("custom");
                    setTripsDraft(v);
                  }}
                  keyboardType="numeric"
                  placeholder="e.g. 12"
                  placeholderTextColor={METRONIC.muted}
                />
              </>
            ) : null}
          </ScrollView>

          <View style={styles.goalsWizardFooter}>
            <View />
            <View style={styles.goalsWizardFooterActions}>
              <Pressable style={styles.goalsWizardCancelBtn} onPress={onClose} disabled={saving}>
                <Text style={styles.goalsWizardCancelText}>Cancel</Text>
              </Pressable>
              <Pressable
                style={[styles.goalsWizardPrimaryBtn, saving && { opacity: 0.6 }]}
                onPress={() => void handleSave()}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color={Theme.textOnPrimary} size="small" />
                ) : (
                  <Text style={styles.goalsWizardPrimaryText}>Save goal</Text>
                )}
              </Pressable>
            </View>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
