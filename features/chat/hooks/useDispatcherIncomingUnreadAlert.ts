/**
 * Surfaces a compact in-hub toast when a lane gains unread while the
 * dispatcher is looking at chat (but not that conversation) — same idea as
 * the driver incoming-message alert. “Later” / timeout parks a floating chip.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { TripConversation } from "@/features/chat/types/chat.types";

export type DispatcherUnreadAlert = {
  conversationId: string;
  tripId: string;
  title: string;
  preview: string;
  unread: number;
  at: string;
  source: "trip" | "dm";
};

/** Extra lanes (network DMs) folded into the same received-away chip. */
export type IncomingUnreadLane = {
  id: string;
  unread: number;
  title: string;
  preview: string;
  at: string;
  source: "trip" | "dm";
  tripId?: string;
};

const EMPTY_UNREAD_LANES: IncomingUnreadLane[] = [];

function routeTitle(c: TripConversation): string {
  const pickup = String(c.pickup_area ?? "").trim();
  const drop = String(c.drop_location ?? "").trim();
  if (pickup && drop) return `${pickup} → ${drop}`;
  return (
    String(c.display_trip_id ?? c.trip_number ?? "").trim() || "Trip chat"
  );
}

function toAlertFromTrip(c: TripConversation, unread: number): DispatcherUnreadAlert {
  const preview = String(c.last_message_preview ?? "").trim() || "New message";
  const at = String(c.last_message_at ?? "").trim() || new Date().toISOString();
  return {
    conversationId: c.id,
    tripId: String(c.trip_id ?? ""),
    title: routeTitle(c),
    preview,
    unread,
    at,
    source: "trip",
  };
}

function toAlertFromLane(lane: IncomingUnreadLane): DispatcherUnreadAlert {
  return {
    conversationId: lane.id,
    tripId: String(lane.tripId ?? ""),
    title: lane.title,
    preview: lane.preview.trim() || "New message",
    unread: lane.unread,
    at: lane.at,
    source: lane.source,
  };
}

export function useDispatcherIncomingUnreadAlert(opts: {
  conversations: TripConversation[];
  selectedConversationId: string | null;
  enabled?: boolean;
  extraLanes?: IncomingUnreadLane[];
}) {
  const {
    conversations,
    selectedConversationId,
    enabled = true,
    extraLanes: extraLanesProp,
  } = opts;
  const extraLanes = extraLanesProp ?? EMPTY_UNREAD_LANES;
  const [alert, setAlert] = useState<DispatcherUnreadAlert | null>(null);
  const [parked, setParked] = useState<DispatcherUnreadAlert | null>(null);
  const [awayIds, setAwayIds] = useState<string[]>([]);
  const prevUnreadRef = useRef<Map<string, number>>(new Map());
  const receivedAwayRef = useRef<Set<string>>(new Set());
  const baselinedRef = useRef(false);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const rememberAway = useCallback((id: string) => {
    if (receivedAwayRef.current.has(id)) return;
    receivedAwayRef.current.add(id);
    setAwayIds([...receivedAwayRef.current]);
  }, []);

  const forgetAway = useCallback((id: string) => {
    if (!receivedAwayRef.current.has(id)) return;
    receivedAwayRef.current.delete(id);
    setAwayIds([...receivedAwayRef.current]);
  }, []);

  const clearTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const clearAlert = useCallback(() => {
    setAlert(null);
    clearTimer();
  }, [clearTimer]);

  const parkCurrent = useCallback(
    (row?: DispatcherUnreadAlert | null) => {
      const next = row ?? alert;
      if (next) {
        rememberAway(next.conversationId);
        setParked(next);
      }
      setAlert(null);
      clearTimer();
    },
    [alert, clearTimer, rememberAway],
  );

  const snooze = useCallback(() => {
    parkCurrent(alert);
  }, [alert, parkCurrent]);

  useEffect(() => {
    if (!enabled) {
      clearAlert();
      return;
    }

    const nextMap = new Map<string, number>();
    let newest: DispatcherUnreadAlert | null = null;

    for (const c of conversations) {
      const unread = Math.max(0, Number(c.unread_dispatcher_count ?? 0));
      nextMap.set(c.id, unread);
      if (unread <= 0) forgetAway(c.id);
      if (!baselinedRef.current) continue;
      if (unread <= 0) continue;
      if (c.id === selectedConversationId) continue;
      const prev = prevUnreadRef.current.get(c.id) ?? 0;
      if (unread <= prev) continue;
      const candidate = toAlertFromTrip(c, unread);
      if (!newest || Date.parse(candidate.at) >= Date.parse(newest.at)) {
        newest = candidate;
      }
    }

    for (const lane of extraLanes) {
      const unread = Math.max(0, Number(lane.unread ?? 0));
      nextMap.set(lane.id, unread);
      if (unread <= 0) forgetAway(lane.id);
      if (!baselinedRef.current) continue;
      if (unread <= 0) continue;
      if (lane.id === selectedConversationId) continue;
      const prev = prevUnreadRef.current.get(lane.id) ?? 0;
      if (unread <= prev) continue;
      const candidate = toAlertFromLane({ ...lane, unread });
      if (!newest || Date.parse(candidate.at) >= Date.parse(newest.at)) {
        newest = candidate;
      }
    }

    if (!baselinedRef.current) {
      baselinedRef.current = true;
      prevUnreadRef.current = nextMap;
      return;
    }

    prevUnreadRef.current = nextMap;

    if (newest) {
      rememberAway(newest.conversationId);
      setParked(newest);
      setAlert(newest);
      clearTimer();
      hideTimerRef.current = setTimeout(() => {
        setAlert(null);
        hideTimerRef.current = null;
      }, 6_000);
    }
  }, [conversations, extraLanes, selectedConversationId, enabled, clearAlert, clearTimer, forgetAway, rememberAway]);

  useEffect(() => {
    if (!selectedConversationId) return;
    forgetAway(selectedConversationId);
    setAlert((cur) =>
      cur?.conversationId === selectedConversationId ? null : cur,
    );
    setParked((cur) =>
      cur?.conversationId === selectedConversationId ? null : cur,
    );
  }, [selectedConversationId, forgetAway]);

  useEffect(
    () => () => {
      clearTimer();
    },
    [clearTimer],
  );

  const unreadById = useMemo(() => {
    const map = new Map<string, DispatcherUnreadAlert>();
    for (const c of conversations) {
      const unread = Math.max(0, Number(c.unread_dispatcher_count ?? 0));
      if (unread > 0) map.set(c.id, toAlertFromTrip(c, unread));
    }
    for (const lane of extraLanes) {
      const unread = Math.max(0, Number(lane.unread ?? 0));
      if (unread > 0) map.set(lane.id, toAlertFromLane({ ...lane, unread }));
    }
    return map;
  }, [conversations, extraLanes]);

  const parkedLive = useMemo(() => {
    if (!parked) return null;
    return unreadById.get(parked.conversationId) ?? null;
  }, [parked, unreadById]);

  const fabCount = useMemo(() => {
    let n = 0;
    for (const id of awayIds) {
      if (id === selectedConversationId) continue;
      n += unreadById.get(id)?.unread ?? 0;
    }
    if (n === 0 && parkedLive && parkedLive.conversationId !== selectedConversationId) {
      return parkedLive.unread;
    }
    return n;
  }, [awayIds, parkedLive, selectedConversationId, unreadById]);

  return {
    alert,
    parked: parkedLive,
    fabCount,
    clearAlert,
    snooze,
  };
}
