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
import { pushDriverTripExpense } from "@/features/trips/operations/shared/driverExpenseCategoryNav.util";
import { useFocusEffect } from "@react-navigation/native";
import { type Href, useRouter } from "expo-router";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { StyleSheet, View } from "react-native";

type Props = {
  tripId: string;
  onClose: () => void;
  children: ReactNode;
  /**
   * "driver" (default): driver-app route. Waits for the check, then shows the
   * receipt or the trip.
   * "org": office trip-detail route. Renders the trip at once and swaps to the
   * receipt only when the signed-in user drives or owns this Self-Managed trip
   * (getDriverOwnedTrip). Office users who merely can see the trip never get
   * the receipt, and are never held on a loading screen.
   */
  scope?: "driver" | "org";
};

type Phase = "loading" | "self" | "pass";

export function SelfManagedTripReceiptGate({
  tripId,
  onClose,
  children,
  scope = "driver",
}: Props) {
  const router = useRouter();
  const [phase, setPhaseState] = useState<Phase>("loading");
  const phaseRef = useRef<Phase>("loading");
  const loadSeq = useRef(0);
  const setPhase = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);
  const [receipt, setReceipt] = useState<DriverLedgerReceiptPreview | null>(null);
  /** Hide receipt while nested expense / capture screens are open (avoids Modal stack overlap). */
  const [overlayOpen, setOverlayOpen] = useState(true);

  const load = useCallback(async () => {
    const seq = ++loadSeq.current;
    const stale = () => seq !== loadSeq.current;
    const id = String(tripId ?? "").trim();
    if (!id) {
      setPhase("pass");
      return;
    }
    let trip: Awaited<ReturnType<typeof getDriverOwnedTrip>>["trip"] = null;
    let receivedMap: Record<string, number> = {};
    let expenseRes!: Awaited<ReturnType<typeof listDriverTripExpensesByTripIds>>;
    try {
      trip = (await getDriverOwnedTrip(id)).trip;
      if (!trip && scope === "driver") {
        trip = (await tripsService.getAccessibleTripById(id)).trip;
      }
      if (stale()) return;
      if (!isSelfManagedTripDetail(trip)) {
        setReceipt(null);
        setPhase("pass");
        return;
      }
      [receivedMap, expenseRes] = await Promise.all([
        receivedByTripFromDriverBooks(),
        listDriverTripExpensesByTripIds([id]),
      ]);
    } catch (e) {
      // Never strand the user on a spinner: fall through to the normal trip screen.
      console.warn("[SelfManagedTripReceiptGate] check failed; showing trip", e);
      if (!stale()) setPhase("pass");
      return;
    }
    if (stale()) return;
    if (!isSelfManagedTripDetail(trip)) return; // narrows; checked above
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
      pushDriverTripExpense(router, id);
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
  }, [router, scope, setPhase, tripId]);

  useFocusEffect(
    useCallback(() => {
      setOverlayOpen(true);
      // Office route: check once per trip, then only refresh an open receipt
      // (amounts change after Capture / Log expense). Never re-check a trip that passed.
      if (scope === "org" && phaseRef.current === "pass") return undefined;
      void load();
      return () => {
        // Nested routes leave this screen focused under the stack on some
        // platforms; always drop the Modal so expense/camera never sit under it.
        setOverlayOpen(false);
      };
    }, [load, scope]),
  );

  if (phase === "pass") return <>{children}</>;
  if (scope === "org" && phase === "loading") return <>{children}</>;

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
