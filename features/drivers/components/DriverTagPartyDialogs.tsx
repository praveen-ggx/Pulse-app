import { FullscreenNumericEntry } from "@/components/mobile-input";
import { PartyAvatar } from "@/components/PartyAvatar";
import { PartyCreateSuccessModal } from "@/components/party/PartyCreateSuccessModal";
import {
  driverBodySecondary,
  driverUIBold,
  driverUISemiBold,
} from "@/constants/DriverTypography";
import Theme from "@/constants/Theme";
import { Check, Tag } from "lucide-react-native";
import { Fragment } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

export type TagReceivableDraft = {
  partyName: string;
  amount: string;
  subtitle?: string;
  avatarUrl?: string | null;
  avatarSeed?: string | null;
  organizationImageUrl?: string | null;
  organizationAvatarSeed?: string | null;
  isIntegrated?: boolean;
};

type Props = {
  pendingName: string | null;
  confirming?: boolean;
  successName: string | null;
  successTitle?: string | null;
  successMessage?: string | null;
  created?: boolean;
  billedAmount?: number | null;
  receivable?: TagReceivableDraft | null;
  /** Defaults to "Yield" for offline bill-to receivable entry. */
  amountLabel?: string;
  /** True when updating yield on an already-tagged trip (not first-time Bill to). */
  editingYield?: boolean;
  onChangeReceivableAmount?: (value: string) => void;
  onCancelReceivable?: () => void;
  onContinueReceivable?: (amount?: string) => void;
  onBackConfirm?: () => void;
  onCancelConfirm: () => void;
  onConfirm: () => void;
  onSuccessOk: () => void;
};

function formatInr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

export function TagPartyStepPlan({
  current,
  labels,
}: {
  current: number;
  labels: readonly string[];
}) {
  return (
    <View
      style={styles.plan}
      accessibilityRole="text"
      accessibilityLabel={`Step ${current} of ${labels.length}`}
    >
      {labels.map((label, index) => {
        const step = index + 1;
        const active = current === step;
        const done = current > step;
        const lit = active || done;
        return (
          <Fragment key={`${label}-${index}`}>
            {index > 0 ? (
              <View style={[styles.planLine, lit && styles.planLineOn]} />
            ) : null}
            <View style={styles.planCol}>
              <View style={[styles.planDot, lit && styles.planDotOn, active && styles.planDotNow]}>
                {done ? (
                  <Check size={11} color={Theme.buttonDarkText} strokeWidth={2.8} />
                ) : (
                  <Text style={[styles.planNum, lit && styles.planNumOn]}>{step}</Text>
                )}
              </View>
              <Text
                style={[styles.planLabel, active && styles.planLabelOn, done && styles.planLabelDone]}
                numberOfLines={1}
              >
                {label}
              </Text>
            </View>
          </Fragment>
        );
      })}
    </View>
  );
}

function ConfirmBody({
  pendingName,
  billed,
  confirming,
  showPlan,
  editingYield,
  avatar,
  onBack,
  onConfirm,
}: {
  pendingName: string;
  billed: number | null;
  confirming: boolean;
  showPlan: boolean;
  editingYield?: boolean;
  avatar?: TagReceivableDraft | null;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const insets = useSafeAreaInsets();
  const planLabels = editingYield
    ? (["Yield", "Confirm"] as const)
    : (["Party", "Amount", "Confirm"] as const);
  return (
    <View
      style={[
        styles.page,
        {
          paddingTop: insets.top + 12,
          paddingBottom: Math.max(insets.bottom, 12),
        },
      ]}
    >
      {showPlan ? (
        <TagPartyStepPlan current={planLabels.length} labels={planLabels} />
      ) : null}

      <View style={styles.heroCard}>
        <View style={styles.heroTop}>
          <PartyAvatar
            name={pendingName}
            entityType="client"
            avatarUrl={avatar?.avatarUrl}
            avatarSeed={avatar?.avatarSeed}
            organizationImageUrl={avatar?.organizationImageUrl}
            organizationAvatarSeed={avatar?.organizationAvatarSeed}
            isIntegrated={avatar?.isIntegrated}
            size={48}
            shape="rounded"
          />
          <View style={styles.heroCopy}>
            <Text style={styles.kicker}>
              {editingYield ? "Update yield" : "Tag party"}
            </Text>
            <Text style={styles.title} numberOfLines={2}>
              {editingYield ? "Save this yield?" : "Tag this trip?"}
            </Text>
          </View>
        </View>
        <Text style={styles.body}>
          {billed
            ? editingYield
              ? `${pendingName} is billed ${formatInr(billed)} on this trip. Yield and AR update to this amount.`
              : `Bill this trip to ${pendingName} for ${formatInr(billed)}. Collect uses this party.`
            : `Bill this trip to ${pendingName}. Outstanding and collect follow this party.`}
        </Text>
        {billed ? (
          <View style={styles.facts}>
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>Party</Text>
              <Text style={styles.factValue} numberOfLines={1}>
                {pendingName}
              </Text>
            </View>
            <View style={styles.factRule} />
            <View style={styles.factRow}>
              <Text style={styles.factLabel}>{editingYield ? "Yield" : "Receivable"}</Text>
              <Text style={[styles.factValue, styles.factAmount]}>{formatInr(billed)}</Text>
            </View>
          </View>
        ) : null}
      </View>

      <View style={styles.pageFill} />

      <View style={styles.actions}>
        <Pressable
          onPress={confirming ? undefined : onBack}
          style={styles.backBtn}
          accessibilityRole="button"
          accessibilityLabel={showPlan ? "Back" : "Cancel"}
        >
          <Text style={styles.backText}>{showPlan ? "Back" : "Cancel"}</Text>
        </Pressable>
        <Pressable
          onPress={confirming ? undefined : onConfirm}
          style={[styles.goBtn, confirming && styles.goDisabled]}
          accessibilityRole="button"
          accessibilityLabel={editingYield ? "Save yield" : "Tag party"}
        >
          <Tag size={13} color={Theme.buttonDarkText} strokeWidth={2.4} />
          <Text style={styles.goText}>
            {confirming
              ? editingYield
                ? "Saving…"
                : "Tagging…"
              : editingYield
                ? "Save yield"
                : "Tag party"}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function DriverTagPartyDialogs({
  pendingName,
  confirming = false,
  successName,
  successTitle = null,
  successMessage = null,
  created = false,
  billedAmount = null,
  receivable = null,
  amountLabel = "Yield",
  editingYield = false,
  onChangeReceivableAmount,
  onCancelReceivable,
  onContinueReceivable,
  onBackConfirm,
  onCancelConfirm,
  onConfirm,
  onSuccessOk,
}: Props) {
  const billed = billedAmount != null && billedAmount > 0 ? billedAmount : null;
  const showConfirm = !!pendingName && !successName;
  const confirmHasPriorStep = billed != null && !!onBackConfirm;
  const partyName = receivable?.partyName || pendingName || "";
  const amountPageOpen =
    !successName && (!!receivable || (showConfirm && confirmHasPriorStep));

  return (
    <>
      <FullscreenNumericEntry
        visible={amountPageOpen}
        onClose={() => {
          if (showConfirm && confirmHasPriorStep) onBackConfirm?.();
          else onCancelReceivable?.();
        }}
        onSubmit={(value) => {
          onChangeReceivableAmount?.(value);
          onContinueReceivable?.(value);
        }}
        initialValue={receivable?.amount ?? (billed != null ? String(billed) : "")}
        label={amountLabel}
        headerSlot={
          <TagPartyStepPlan
            current={editingYield ? 1 : 2}
            labels={editingYield ? ["Yield", "Confirm"] : ["Party", "Amount", "Confirm"]}
          />
        }
        contextLine={
          partyName
            ? editingYield
              ? `Update the yield billed to ${partyName}. This is the amount shown under Yield and their AR for this trip.`
              : `Enter the collection receivable for ${partyName}. This is the amount that shows under their AR for this trip.`
            : "Set the receivable for this party."
        }
        partyPreview={
          partyName
            ? {
                name: partyName,
                subtitle: receivable?.subtitle || "Shipper · client receivable",
                entityType: "client",
                avatarUrl: receivable?.avatarUrl,
                avatarSeed: receivable?.avatarSeed,
                organizationImageUrl: receivable?.organizationImageUrl,
                organizationAvatarSeed: receivable?.organizationAvatarSeed,
                isIntegrated: receivable?.isIntegrated,
              }
            : undefined
        }
        type="currency"
        prefix="₹"
        placeholder="0"
        allowDecimal={false}
        maxDecimalPlaces={0}
        submitLabel="Continue"
        overlay={
          showConfirm && confirmHasPriorStep && pendingName ? (
            <ConfirmBody
              pendingName={pendingName}
              billed={billed}
              confirming={confirming}
              showPlan
              editingYield={editingYield}
              avatar={receivable}
              onBack={onBackConfirm ?? onCancelConfirm}
              onConfirm={onConfirm}
            />
          ) : null
        }
      />

      <Modal
        visible={showConfirm && !confirmHasPriorStep}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={onCancelConfirm}
      >
        {pendingName ? (
          <ConfirmBody
            pendingName={pendingName}
            billed={null}
            confirming={confirming}
            showPlan={false}
            editingYield={editingYield}
            avatar={receivable}
            onBack={onCancelConfirm}
            onConfirm={onConfirm}
          />
        ) : null}
      </Modal>

      <PartyCreateSuccessModal
        visible={!!successName}
        kind="client"
        title={
          successTitle ??
          (created
            ? `${successName} added`
            : `Tagged ${successName ?? "party"}`)
        }
        message={
          successMessage ??
          (created
            ? billed
              ? `Saved in Self and tagged. AR for this trip is ${formatInr(billed)}.`
              : "Saved in Self and tagged to this trip. Receivables will show under this party."
            : billed
              ? `This trip now sits under that party’s AR at ${formatInr(billed)}.`
              : "This trip now sits under that party’s receivables. Collect uses this party.")
        }
        onOk={onSuccessOk}
      />
    </>
  );
}

const styles = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: Theme.brandBlueMist,
    paddingHorizontal: 16,
    gap: 14,
  },
  plan: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  planCol: {
    width: 64,
    alignItems: "center",
    gap: 5,
  },
  planLine: {
    flex: 1,
    height: 2,
    borderRadius: 1,
    backgroundColor: Theme.surfaceBorder,
    marginTop: 11,
    marginHorizontal: 4,
  },
  planLineOn: {
    backgroundColor: Theme.actionBtnInk,
  },
  planDot: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: Theme.cardWhite,
    borderWidth: 1,
    borderColor: Theme.actionBtnGhostBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  planDotOn: {
    backgroundColor: Theme.actionBtnInk,
    borderColor: Theme.actionBtnInk,
  },
  planDotNow: {
    backgroundColor: Theme.actionBtnInk,
    borderColor: Theme.actionBtnInk,
  },
  planNum: {
    ...driverUIBold,
    fontSize: 10,
    color: Theme.textMuted,
  },
  planNumOn: {
    color: Theme.buttonDarkText,
  },
  planLabel: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.3,
    textTransform: "uppercase",
    color: Theme.textMuted,
    textAlign: "center",
  },
  planLabelOn: {
    color: Theme.textPrimary,
  },
  planLabelDone: {
    color: Theme.textSecondary,
  },
  heroCard: {
    backgroundColor: Theme.cardWhite,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    padding: 16,
    gap: 12,
  },
  heroTop: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroCopy: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  kicker: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.8,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  title: {
    ...driverUIBold,
    fontSize: 18,
    letterSpacing: -0.3,
    color: Theme.textPrimary,
  },
  body: {
    ...driverBodySecondary,
    fontSize: 13,
    lineHeight: 18,
    color: Theme.textSecondary,
  },
  facts: {
    borderRadius: 12,
    backgroundColor: Theme.surface,
    overflow: "hidden",
  },
  factRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  factRule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Theme.borderLight,
    marginHorizontal: 12,
  },
  factLabel: {
    ...driverUISemiBold,
    fontSize: 9,
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: Theme.textMuted,
  },
  factValue: {
    ...driverUIBold,
    flex: 1,
    minWidth: 0,
    fontSize: 14,
    color: Theme.textPrimary,
    textAlign: "right",
  },
  factAmount: {
    fontStyle: "italic",
    letterSpacing: -0.2,
  },
  pageFill: {
    flex: 1,
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  backBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Theme.actionBtnGhostBorder,
    backgroundColor: Theme.cardWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  backText: {
    ...driverUISemiBold,
    fontSize: 13,
    color: Theme.actionBtnInk,
  },
  goBtn: {
    flex: 1.2,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: Theme.actionBtnInk,
    borderWidth: 1,
    borderColor: Theme.actionBtnInk,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  goDisabled: {
    opacity: 0.45,
  },
  goText: {
    ...driverUISemiBold,
    fontSize: 13,
    color: Theme.buttonDarkText,
  },
});
