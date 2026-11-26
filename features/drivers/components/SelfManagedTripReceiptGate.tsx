/**
 * Self-Managed trips skip the operational trip-detail chrome and open the
 * same receipt popup as Wallet transactions, with Sales / Received / Spend / Margin.
 */
import { CenteredLoadingView } from "@/components/CenteredLoadingView";
import Theme from "@/constants/Theme";
import { getDriverOwnedTrip } from "@/features/driver/services/driverOwnedTrip.service";
import { buildDriverLedgerReceiptDetails } from "@/features/driver/tripSettlement/driverTripSettlement.util";
import { getDriverTripDisplayNumber } from "@/features/driver/utils/driverTripSequence.util";
import {
  DriverLedgerReceiptPreviewModal,
  type DriverLedgerReceiptPreview,
} from "@/features/drivers/components/DriverLedgerReceiptPreviewModal";
import { listDriverTripExpensesByTripIds } from "@/features/drivers/services/driverTripExpenses.service";
import { receivedByTripFromDriverBooks } from "@/features/drivers/services/driverCapturePayment.service";
import { tripReceivablePartyName } from "@/features/drivers/utils/driverPartyReceivables.util";
import {
  isSelfManagedTripDetail,
  selfManagedTripPnlFromTrip,
} from "@/features/drivers/utils/selfManagedTripReceipt.util";
import * as tripsService from "@/features/trips/services/trips.service";
import { ROUTES } from "@/lib/routes";
import { useFocusEffect } from "@react-navigation/native";
import { type Href, useRouter } from "expo-router";
import { type ReactNode, useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";

type Props = {
  tripId: string;
  onClose: () => void;
  children: ReactNode;
};

export function SelfManagedTripReceiptGate({ tripId, onClose, children }: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState<"loading" | "self" | "pass">("loading");
  const [receipt, setReceipt] = useState<DriverLedgerReceiptPreview | null>(null);
  /** Hide receipt while nested expense / capture screens are open (avoids Modal stack overlap). */
  const [overlayOpen, setOverlayOpen] = useState(true);

  const load = useCallback(async () => {
    const id = String(tripId ?? "").trim();
    if (!id) {
      setPhase("pass");
      return;
    }
    const owned = await getDriverOwnedTrip(id);
    let trip = owned.trip;
    if (!trip) {
      const accessible = await tripsService.getAccessibleTripById(id);
      trip = accessible.trip;
    }
    if (!isSelfManagedTripDetail(trip)) {
      setReceipt(null);
      setPhase("pass");
      return;
    }

    const [receivedMap, expenseRes] = await Promise.all([
      receivedByTripFromDriverBooks(),
      listDriverTripExpensesByTripIds([id]),
    ]);
    const received = Math.max(0, Math.round(Number(receivedMap[id] ?? 0) || 0));
    const expenses = (expenseRes.entries ?? [])
      .filter((row) => String(row.tripId) === id)
      .reduce((sum, row) => sum + Math.max(0, Math.round(Number(row.amount) || 0)), 0);
    const pnl = selfManagedTripPnlFromTrip(trip, received, expenses);
    const partyName = tripReceivablePartyName(trip) || String(trip.client_name ?? "").trim() || "Party";
    const tripNo = getDriverTripDisplayNumber(trip, {});
    const from = String(trip.pickup_area ?? "").trim();
    const to = String(trip.drop_location ?? "").trim();
    const route = [from, to].filter(Boolean).join(" → ");
    const due = pnl.due;

    const openCapture = () => {
      setOverlayOpen(false);
      router.push(
        ROUTES.driverCapturePayment({
          tripId: id,
          due,
          lane: "shipper",
          partyName,
        }) as Href,
      );
    };
    const openExpense = () => {
      setOverlayOpen(false);
      router.push(ROUTES.tripExpenseLauncher(id) as Href);
    };

    setReceipt({
      statusLabel: due > 0 ? "Due" : "Settled",
      tags: ["Self-Managed"],
      title: due > 0 ? "Outstanding" : "Trip P&L",
      amount: due > 0 ? due : pnl.received > 0 ? pnl.received : pnl.sales,
      isIn: due <= 0 && pnl.received > 0,
      partyAvatar: {
        name: partyName,
        entityType: "client",
        initialsColorSeed: trip.client_id ?? trip.organization_id ?? id,
      },
      financeSnapshot: {
        sales: pnl.sales,
        received: pnl.received,
        expenses: pnl.expenses,
        margin: pnl.margin,
      },
      details: buildDriverLedgerReceiptDetails({
        paymentDateRaw: trip.completed_at ?? trip.pickup_date ?? trip.created_at,
        partyName,
        tripDisplay: tripNo,
        route,
        dateLabel: "Trip date",
        category: "Self-Managed",
      }),
      heroAnimation: due > 0 ? false : "success",
      tripAction: { label: "Log expense", onPress: openExpense },
      secondaryAction: undefined,
      primaryAction: due > 0 ? { label: "Capture", onPress: openCapture } : undefined,
    });
    setPhase("self");
  }, [router, tripId]);

  useFocusEffect(
    useCallback(() => {
      setOverlayOpen(true);
      void load();
      return () => {
        // Nested routes leave this screen focused under the stack on some
        // platforms; always drop the Modal so expense/camera never sit under it.
        setOverlayOpen(false);
      };
    }, [load]),
  );

  if (phase === "pass") return <>{children}</>;

  return (
    <View style={styles.fill}>
      {phase === "loading" ? (
        <CenteredLoadingView message="Loading trip…" color={Theme.primary} />
      ) : (
        <View style={styles.backdrop} />
      )}
      <DriverLedgerReceiptPreviewModal
        visible={overlayOpen && phase === "self" && receipt != null}
        receipt={receipt}
        onClose={onClose}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    minHeight: 0,
    width: "100%",
    backgroundColor: Theme.screenBackground,
  },
  backdrop: {
    flex: 1,
    backgroundColor: Theme.screenBackground,
  },
});
