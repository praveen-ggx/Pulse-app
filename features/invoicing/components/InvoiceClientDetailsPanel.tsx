import { CenteredLoadingView } from "@/components/CenteredLoadingView";
import { ContentErrorState } from "@/components/ContentErrorState";
import Theme from "@/constants/Theme";
import { ClientProfileHub } from "@/features/clients/components/desktop/ClientProfileHub";
import { useClientManagementBundleQuery } from "@/features/clients/hooks/useClientManagementBundle";
import type { ClientRow } from "@/features/clients/services/clients.service";
import { useClientTdsRate } from "@/features/invoicing/hooks/useClientTdsRate";
import { expectedAfterTds } from "@/features/invoicing/utils/clientTds.util";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

type Props = {
  orgId: string | null;
  clientId: string | null;
  clientName?: string | null;
};

export function InvoiceClientDetailsPanel({ orgId, clientId, clientName }: Props) {
  const bundleQ = useClientManagementBundleQuery(orgId, clientId);
  const client = useMemo(
    () => (bundleQ.data?.client as ClientRow | null | undefined) ?? null,
    [bundleQ.data],
  );
  const tds = useClientTdsRate(orgId, clientId);

  if (!clientId) {
    return (
      <View style={styles.empty}>
        <Text style={styles.emptyTitle}>{clientName || "Client"}</Text>
        <Text style={styles.emptyBody}>
          This customer is not linked to a client profile, so GSTIN, billing
          address, and contacts cannot be loaded.
        </Text>
      </View>
    );
  }

  if (!orgId || bundleQ.isLoading) {
    return <CenteredLoadingView message="Loading client profile" />;
  }

  if (bundleQ.error || !bundleQ.data || !client) {
    return (
      <ContentErrorState
        variant="generic"
        message={bundleQ.error?.message ?? "Client profile could not be loaded"}
        onRetry={() => {
          void bundleQ.refetch();
        }}
      />
    );
  }

  return (
    <View style={styles.fill}>
      <ClientTdsCard
        percent={tds.percent}
        ready={tds.ready}
        saving={tds.saving}
        onSave={tds.save}
      />
      <ClientProfileHub
        client={client}
        bundle={bundleQ.data}
        onRefresh={() => {
          void bundleQ.refetch();
        }}
      />
    </View>
  );
}

function inr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function percentLabel(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function ClientTdsCard({
  percent,
  ready,
  saving,
  onSave,
}: {
  percent: number;
  ready: boolean;
  saving: boolean;
  onSave: (next: number) => Promise<{ error: Error | null }>;
}) {
  const [text, setText] = useState(percent > 0 ? percentLabel(percent) : "");
  const [editing, setEditing] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    setText(percent > 0 ? percentLabel(percent) : "");
    setEditing(false);
    setNote(null);
  }, [percent]);
  const rate = Number(text) || 0;
  const preview = expectedAfterTds(100000, editing ? rate : percent);
  if (!ready) return null;
  return (
    <View style={styles.tdsCard}>
      {editing ? (
        <>
          <View style={styles.tdsHead}>
            <View style={styles.tdsCopy}>
              <Text style={styles.tdsTitle}>TDS deducted by this client</Text>
              <Text style={styles.tdsBody} numberOfLines={1}>
                {percent > 0
                  ? "Every receipt keeps this share with the client and looks for the rest in the bank."
                  : "Save the percent once. Receipts then keep that share with the client."}
              </Text>
            </View>
          </View>
          <View style={styles.tdsEditRow}>
            <TextInput
              value={text}
              onChangeText={setText}
              keyboardType="decimal-pad"
              placeholder="0"
              placeholderTextColor={Theme.textMuted}
              style={styles.tdsInput}
              accessibilityLabel="Client TDS percent"
              autoFocus
            />
            <Text style={styles.tdsUnit}>%</Text>
            <Pressable
              style={[styles.tdsSave, saving && styles.tdsSaveOff]}
              disabled={saving}
              onPress={() => {
                void onSave(rate).then((result) => {
                  if (result.error) {
                    setNote(result.error.message);
                    return;
                  }
                  setEditing(false);
                  setNote(null);
                });
              }}
              accessibilityRole="button"
              accessibilityLabel="Save client TDS percent"
            >
              <Text style={styles.tdsSaveText}>{saving ? "Saving…" : "Save"}</Text>
            </Pressable>
            <Pressable
              style={styles.tdsCancel}
              onPress={() => {
                setText(percent > 0 ? percentLabel(percent) : "");
                setNote(null);
                setEditing(false);
              }}
              accessibilityRole="button"
              accessibilityLabel="Cancel TDS edit"
            >
              <Text style={styles.tdsCancelText}>Cancel</Text>
            </Pressable>
          </View>
          <Text style={styles.tdsSample}>
            On {inr(100000)}, bank {inr(preview.bank)} · TDS {inr(preview.tds)}
          </Text>
          {note ? <Text style={styles.tdsNote}>{note}</Text> : null}
        </>
      ) : (
        <View style={styles.tdsCompactRow}>
          <View style={styles.tdsCopy}>
            <Text style={styles.tdsTitle} numberOfLines={1}>
              TDS deducted by this client
            </Text>
            <Text style={styles.tdsBody} numberOfLines={1}>
              {percent > 0
                ? "Every receipt keeps this share with the client and looks for the rest in the bank."
                : "Save the percent once. Receipts then keep that share with the client."}
            </Text>
          </View>
          <View style={styles.tdsPreview}>
            <View style={styles.tdsRate}>
              <Text style={styles.tdsRateValue}>{percentLabel(percent)}</Text>
              <Text style={styles.tdsRateUnit}>%</Text>
            </View>
            <View style={styles.tdsStatInline}>
              <Text style={styles.tdsStatLabel}>Bank</Text>
              <Text style={styles.tdsStatValue}>{inr(preview.bank)}</Text>
            </View>
            <View style={styles.tdsStatInline}>
              <Text style={styles.tdsStatLabel}>TDS</Text>
              <Text style={styles.tdsStatValue}>{inr(preview.tds)}</Text>
            </View>
            <Text style={styles.tdsBasis}>on {inr(100000)}</Text>
          </View>
          <Pressable
            style={styles.tdsEdit}
            onPress={() => {
              setText(percent > 0 ? percentLabel(percent) : "");
              setNote(null);
              setEditing(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Edit client TDS percent"
            hitSlop={8}
          >
            <FontAwesome name="pencil" size={12} color={Theme.textPrimaryDark} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tdsCard: {
    marginHorizontal: 12,
    marginTop: 8,
    marginBottom: 0,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    backgroundColor: Theme.cardWhite,
    gap: 8,
  },
  tdsCompactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  tdsHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  tdsCopy: { flex: 1, minWidth: 0, gap: 1 },
  tdsTitle: { fontSize: 12, fontWeight: "600", color: Theme.textPrimaryDark },
  tdsBody: { fontSize: 11, fontWeight: "400", color: Theme.textSecondary, lineHeight: 14 },
  tdsEdit: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
    flexShrink: 0,
  },
  tdsPreview: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexShrink: 0,
    borderRadius: 6,
    backgroundColor: Theme.accentBrownWash,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tdsRate: {
    flexDirection: "row",
    alignItems: "center",
    gap: 1,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: Theme.primary,
  },
  tdsRateValue: {
    fontSize: 11,
    fontWeight: "600",
    color: Theme.buttonDarkText,
    fontVariant: ["tabular-nums"],
  },
  tdsRateUnit: { fontSize: 10, fontWeight: "600", color: Theme.buttonDarkText },
  tdsStatInline: { flexDirection: "row", alignItems: "center", gap: 4 },
  tdsStatLabel: { fontSize: 10, fontWeight: "400", color: Theme.textMuted },
  tdsStatValue: {
    fontSize: 12,
    fontWeight: "600",
    color: Theme.textPrimaryDark,
    fontVariant: ["tabular-nums"],
  },
  tdsBasis: {
    fontSize: 10,
    fontWeight: "500",
    color: Theme.textSecondary,
    fontVariant: ["tabular-nums"],
  },
  tdsEditRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tdsInput: {
    minHeight: 32,
    height: 32,
    width: 64,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    paddingHorizontal: 8,
    fontSize: 13,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    backgroundColor: Theme.cardWhite,
  },
  tdsUnit: { fontSize: 12, fontWeight: "500", color: Theme.textSecondary },
  tdsSample: { fontSize: 11, fontWeight: "400", color: Theme.textPrimaryDark },
  tdsSave: {
    minHeight: 32,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.primary,
  },
  tdsCancel: {
    minHeight: 32,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.networkHubListCardBorder,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.cardWhite,
  },
  tdsCancelText: { fontSize: 12, fontWeight: "500", color: Theme.textSecondary },
  tdsSaveOff: { opacity: 0.45 },
  tdsSaveText: { fontSize: 12, fontWeight: "500", color: Theme.buttonDarkText },
  tdsNote: { fontSize: 12, fontWeight: "400", color: Theme.textSecondary },
  fill: { flex: 1, minHeight: 0, backgroundColor: Theme.surface },
  empty: { padding: 16, gap: 8 },
  emptyTitle: {
    fontSize: 15,
    fontWeight: "400",
    color: Theme.textPrimaryDark,
  },
  emptyBody: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "400",
    color: Theme.textSecondary,
  },
});
