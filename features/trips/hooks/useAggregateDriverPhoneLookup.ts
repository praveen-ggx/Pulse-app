import type { ExistingDriverMatch } from "@/features/drivers/services/drivers.service";
import {
  getDriverAvailabilityByPhone,
  getDriverAvailabilityByPhoneGlobal,
} from "@/features/trips/services/trips.service";
import {
  lookupDriversByPhoneVariants,
  normalizeIndianMobileLast10,
} from "@/features/trips/utils/driverPhoneLookup.util";
import { isSameDriverPhone } from "@/features/trips/utils/reassignChangeDetection.util";
import { useCallback, useEffect, useRef, useState } from "react";

export type AggregateDriverPhoneLookupOptions = {
  phone: string;
  tripId: string;
  organizationId: string;
  driverAssignOrgId: string | null;
  /** When set, this trip's current driver is never treated as "already on a trip". */
  currentDriverPhone?: string | null;
  /**
   * When the trip already has a driver and we have not resolved their phone yet,
   * do not show a busy block (avoids false locks while trip-phone RPC loads).
   */
  tripDriverId?: string | null;
  enabled?: boolean;
};

export function useAggregateDriverPhoneLookup({
  phone,
  tripId,
  organizationId,
  driverAssignOrgId,
  currentDriverPhone = null,
  tripDriverId = null,
  enabled = true,
}: AggregateDriverPhoneLookupOptions) {
  const last10 = normalizeIndianMobileLast10(phone);
  const phoneComplete = last10.length >= 10;
  const [matches, setMatches] = useState<ExistingDriverMatch[]>([]);
  const [loading, setLoading] = useState(false);
  const [inTrip, setInTrip] = useState(false);
  const [busyTripLabel, setBusyTripLabel] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const requestRef = useRef(0);
  const fetchedKeyRef = useRef<string | null>(null);
  const busyRef = useRef<{ isBusy: boolean; label: string | null }>({
    isBusy: false,
    label: null,
  });

  const lookupKey = phoneComplete
    ? `${last10}|${tripId}|${organizationId}|${driverAssignOrgId ?? ""}`
    : "";

  const awaitingCurrentPhone =
    Boolean((tripDriverId ?? "").trim()) &&
    !(currentDriverPhone ?? "").trim();

  const applyBusyState = useCallback(
    (isBusy: boolean, label: string | null) => {
      const editingCurrent = isSameDriverPhone(last10, currentDriverPhone);
      // Fail open while the assigned phone is still loading — otherwise Change Driver
      // falsely blocks the same person on a zombie/other-org trip label.
      const blocked = isBusy && !editingCurrent && !awaitingCurrentPhone;
      setInTrip(blocked);
      setBusyTripLabel(blocked ? label : null);
    },
    [awaitingCurrentPhone, currentDriverPhone, last10],
  );

  useEffect(() => {
    if (!enabled || !phoneComplete) {
      fetchedKeyRef.current = null;
      setMatches([]);
      setLoading(false);
      setInTrip(false);
      setBusyTripLabel(null);
      setSelectedUserId(null);
      setLookupError(null);
      return;
    }

    if (fetchedKeyRef.current === lookupKey) {
      applyBusyState(busyRef.current.isBusy, busyRef.current.label);
      return;
    }

    const requestId = ++requestRef.current;
    const editingCurrent = isSameDriverPhone(last10, currentDriverPhone);
    if (!editingCurrent && !awaitingCurrentPhone) setLoading(true);
    setLookupError(null);
    setSelectedUserId(null);

    void (async () => {
      try {
        const orgForDriver =
          (driverAssignOrgId ?? organizationId).trim() || organizationId;
        const [lookupResult, availability] = await Promise.all([
          lookupDriversByPhoneVariants(last10),
          driverAssignOrgId
            ? getDriverAvailabilityByPhoneGlobal(last10, {
                excludeTripId: tripId,
                // Only hard-block when the driver is mid-trip — not parked on assigned/draft.
                anyOpenTripBlocks: false,
                requireAuthoritativeRpc: true,
              })
            : getDriverAvailabilityByPhone(orgForDriver, last10, {
                excludeTripId: tripId,
                anyOpenTripBlocks: false,
              }),
        ]);
        if (requestId !== requestRef.current) return;

        if (lookupResult.error && lookupResult.matches.length === 0) {
          setLookupError(lookupResult.error.message);
        }

        const found = lookupResult.matches;
        setMatches(found);
        const autoId = found.length === 1 ? (found[0]?.user_id ?? null) : null;
        setSelectedUserId(autoId);

        const { error: availabilityError, result } = availability;
        if (availabilityError) {
          setLookupError(availabilityError.message);
          busyRef.current = { isBusy: false, label: null };
          applyBusyState(false, null);
          fetchedKeyRef.current = lookupKey;
          return;
        }

        busyRef.current = {
          isBusy: Boolean(result.isBusy),
          label: result.ongoingTripLabel ?? null,
        };
        applyBusyState(busyRef.current.isBusy, busyRef.current.label);
        fetchedKeyRef.current = lookupKey;
      } catch (err) {
        if (requestId !== requestRef.current) return;
        setLookupError(
          err instanceof Error ? err.message : "Could not verify driver availability.",
        );
        busyRef.current = { isBusy: false, label: null };
        applyBusyState(false, null);
      } finally {
        if (requestId === requestRef.current) {
          setLoading(false);
        }
      }
    })();

    return () => {
      requestRef.current += 1;
    };
  }, [
    applyBusyState,
    awaitingCurrentPhone,
    currentDriverPhone,
    driverAssignOrgId,
    enabled,
    last10,
    lookupKey,
    organizationId,
    phoneComplete,
    tripId,
  ]);

  useEffect(() => {
    if (!enabled || !phoneComplete) return;
    applyBusyState(busyRef.current.isBusy, busyRef.current.label);
  }, [applyBusyState, enabled, phoneComplete]);

  const applyMatch = useCallback((match: ExistingDriverMatch) => {
    setSelectedUserId(match.user_id ?? null);
  }, []);

  const suggestedName =
    matches.find((m) => m.user_id === selectedUserId)?.full_name?.trim() ?? null;

  return {
    matches,
    loading,
    inTrip,
    busyTripLabel,
    lookupError,
    selectedUserId,
    setSelectedUserId,
    applyMatch,
    phoneComplete,
    phoneLast10: last10,
    suggestedName,
  };
}
