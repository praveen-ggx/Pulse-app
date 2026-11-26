/**
 * Chat "Attach" sheet — a guided Source → Party → Trip → Files flow.
 *
 *   Clients / Suppliers : pick a party (recently-active first) → its trips → files
 *   Trips               : recent org trips → files
 *   This trip           : (trip chats only) the thread's own trip files
 *
 * Files can be multi-selected and shared in one go; a trip can also be tagged
 * into the composer so the team can discuss it with the reference attached.
 */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import Theme from "@/constants/Theme";
import {
  CHAT_ACCENT,
  CHAT_SURFACE,
  CHAT_TEXT_MUTED,
  CHAT_TEXT_PRIMARY,
  CHAT_TEXT_SECONDARY,
} from "@/features/chat/chatTheme";
import {
  AttachPartyList,
  AttachTripList,
  partyInitials,
  partyTone,
  tripStageTone,
} from "@/features/chat/components/ChatAttachBrowsePanel";
import { ChatImage } from "@/features/chat/components/ChatImage";
import { SLACK_TYPE } from "@/features/chat/components/mobile/chatSlackMobile.styles";
import {
  listChatHubDocuments,
  uploadChatConversationDocument,
  uploadChatHubTripDocument,
  type ChatHubDocument,
  type ChatHubEntityType,
  type ChatHubParty,
  type ChatHubTripSummary,
} from "@/features/chat/services/chatDocumentHub.service";
import { pickChatDocumentFile } from "@/features/chat/utils/chatDocumentPick.util";
import {
  documentExtensionAccent,
  isHubDocumentImage,
} from "@/features/chat/utils/documentShareDisplay.util";
import { formatChatDocumentUploadedAt } from "@/features/chat/utils/formatChatInboxTime.util";
import { normalizeTripDocumentsStoragePath } from "@/features/chat/utils/resolveChatDocumentUrl.util";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  AtSign,
  Building2,
  Check,
  CheckCircle,
  ChevronRight,
  FileText,
  MapPin,
  Paperclip,
  Send,
  Truck,
  Upload,
  Users,
  X,
} from "lucide-react-native";
import {
  Alert,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";

/** Trip a shared file came from — lets team chats show the reference. */
export type ChatTripReference = {
  trip_id: string;
  label: string;
  route: string;
  party_name: string | null;
  status: string | null;
};

export type DocumentSharePayload = {
  key: string;
  label: string;
  storage_path: string;
  entity_type: ChatHubEntityType;
  entity_id: string;
  mime_type?: string | null;
  document_type?: string;
  trip_ref?: ChatTripReference | null;
};

interface DocumentShareSheetProps {
  visible: boolean;
  tripId: string | null;
  vehicleId: string | null;
  driverId: string | null;
  orgId: string | null;
  userId: string | null;
  /** Platform/team conversation — enables sending a device file directly. */
  conversationId?: string | null;
  onClose: () => void;
  onShare: (doc: DocumentSharePayload) => void | Promise<void>;
  /** When set, a "Tag in message" action drops the trip reference into the composer. */
  onTagTrip?: (ref: ChatTripReference) => void;
  alreadySentPaths?: string[];
}

type Source = "thread" | "client" | "supplier" | "trips";
type Step = "parties" | "trips" | "files";

const SOURCE_META: Record<Source, { label: string; Icon: typeof Truck }> = {
  thread: { label: "This trip", Icon: FileText },
  client: { label: "Clients", Icon: Users },
  supplier: { label: "Suppliers", Icon: Building2 },
  trips: { label: "Trips", Icon: Truck },
};

const THUMB = 42;

function samePath(a: string, b: string): boolean {
  const na = normalizeTripDocumentsStoragePath(a);
  return Boolean(na) && na === normalizeTripDocumentsStoragePath(b);
}

function docCategory(doc: ChatHubDocument): string {
  if (doc.entity_type === "vehicle") return "Vehicle";
  if (doc.entity_type === "driver") return "Driver";
  const t = (doc.document_type ?? "").trim();
  if (!t) return "Other";
  if (/\(POD\)/i.test(t)) return "POD";
  return t;
}

function toPayload(doc: ChatHubDocument, tripRef: ChatTripReference | null): DocumentSharePayload {
  return {
    key: doc.key,
    label: doc.label,
    storage_path: doc.storage_path,
    entity_type: doc.entity_type,
    entity_id: doc.entity_id,
    mime_type: doc.mime_type,
    document_type: doc.document_type,
    trip_ref: tripRef,
  };
}

function DocThumb({ item }: { item: ChatHubDocument }) {
  const ext =
    item.label.split(".").pop()?.toUpperCase().slice(0, 4) ||
    (item.document_type ?? "DOC").slice(0, 4).toUpperCase();
  const accent = documentExtensionAccent(ext);
  if (isHubDocumentImage(item) && item.storage_path) {
    return (
      <View style={s.thumb}>
        <ChatImage storagePath={item.storage_path} thumbnail style={s.thumbImage} />
      </View>
    );
  }
  return (
    <View style={[s.thumb, s.thumbIcon, { backgroundColor: `${accent}14` }]}>
      <FileText size={16} color={accent} strokeWidth={2.1} />
      <Text style={[s.thumbExt, { color: accent }]} numberOfLines={1}>
        {ext}
      </Text>
    </View>
  );
}

export function DocumentShareSheet({
  visible,
  tripId,
  vehicleId,
  driverId,
  orgId,
  userId,
  conversationId = null,
  onClose,
  onShare,
  onTagTrip,
  alreadySentPaths = [],
}: DocumentShareSheetProps) {
  const queryClient = useQueryClient();
  const defaultSource: Source = tripId ? "thread" : "client";
  const [source, setSource] = useState<Source>(defaultSource);
  const [party, setParty] = useState<ChatHubParty | null>(null);
  const [trip, setTrip] = useState<ChatHubTripSummary | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [category, setCategory] = useState<string>("all");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sessionSent, setSessionSent] = useState<string[]>([]);

  // Reset everything whenever the sheet closes (or the thread's trip changes).
  useEffect(() => {
    if (visible) return;
    setSource(tripId ? "thread" : "client");
    setParty(null);
    setTrip(null);
    setSelected([]);
    setCategory("all");
    setProgress(null);
    setSessionSent([]);
  }, [visible, tripId]);

  const step: Step =
    source === "thread" || trip
      ? "files"
      : (source === "client" || source === "supplier") && !party
        ? "parties"
        : "trips";

  // Which trip/vehicle/driver the Files step is showing.
  const filesTarget = useMemo(() => {
    if (source === "thread") {
      return { tripId, vehicleId, driverId, orgId };
    }
    if (trip) {
      return {
        tripId: trip.id,
        vehicleId: trip.vehicle_id,
        driverId: trip.driver_id,
        orgId: trip.organization_id ?? orgId,
      };
    }
    return null;
  }, [source, trip, tripId, vehicleId, driverId, orgId]);

  const tripRef: ChatTripReference | null = trip
    ? {
        trip_id: trip.id,
        label: trip.label,
        route: trip.route,
        party_name: party?.name ?? trip.party_name,
        status: trip.status,
      }
    : null;

  const docsQueryKey = [
    "chat-attach",
    "docs",
    filesTarget?.tripId ?? null,
    filesTarget?.vehicleId ?? null,
    filesTarget?.driverId ?? null,
    filesTarget?.orgId ?? null,
  ] as const;
  const hasFilesTarget = Boolean(
    filesTarget && (filesTarget.tripId || filesTarget.vehicleId || filesTarget.driverId),
  );
  const docsQ = useQuery({
    queryKey: docsQueryKey,
    queryFn: () =>
      listChatHubDocuments({
        tripId: filesTarget!.tripId,
        vehicleId: filesTarget!.vehicleId,
        driverId: filesTarget!.driverId,
        orgId: filesTarget!.orgId,
      }),
    enabled: visible && step === "files" && hasFilesTarget,
    staleTime: 30_000,
  });
  const docs = useMemo(() => docsQ.data ?? [], [docsQ.data]);

  const sentPaths = useMemo(
    () => [...alreadySentPaths, ...sessionSent],
    [alreadySentPaths, sessionSent],
  );
  const isSent = useCallback(
    (doc: ChatHubDocument) => sentPaths.some((p) => samePath(p, doc.storage_path)),
    [sentPaths],
  );

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of docs) counts.set(docCategory(d), (counts.get(docCategory(d)) ?? 0) + 1);
    return [...counts.entries()].map(([label, count]) => ({ label, count }));
  }, [docs]);
  const visibleDocs = useMemo(
    () => (category === "all" ? docs : docs.filter((d) => docCategory(d) === category)),
    [docs, category],
  );

  const busy = progress != null || uploading;

  // ── navigation ────────────────────────────────────────────────────────────
  const resetSelection = () => {
    setSelected([]);
    setCategory("all");
  };
  const chooseSource = (next: Source) => {
    if (busy) return;
    setSource(next);
    setParty(null);
    setTrip(null);
    resetSelection();
  };
  const goBack = () => {
    if (busy) return;
    if (trip) {
      setTrip(null);
      resetSelection();
    } else if (party) {
      setParty(null);
    }
  };
  const canGoBack = Boolean(trip || party);

  // ── selection & sharing ───────────────────────────────────────────────────
  const toggle = (key: string) => {
    if (busy) return;
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  };
  const selectableUnsent = visibleDocs.filter((d) => !isSent(d));
  const allUnsentSelected =
    selectableUnsent.length > 0 && selectableUnsent.every((d) => selected.includes(d.key));
  const toggleAll = () => {
    if (busy) return;
    if (allUnsentSelected) {
      setSelected((prev) => prev.filter((k) => !selectableUnsent.some((d) => d.key === k)));
    } else {
      setSelected((prev) => [
        ...prev,
        ...selectableUnsent.map((d) => d.key).filter((k) => !prev.includes(k)),
      ]);
    }
  };

  const shareSelected = async () => {
    const chosen = docs.filter((d) => selected.includes(d.key));
    if (chosen.length === 0 || busy) return;
    setProgress({ done: 0, total: chosen.length });
    const sentNow: string[] = [];
    try {
      for (const doc of chosen) {
        await Promise.resolve(onShare(toPayload(doc, tripRef)));
        sentNow.push(doc.storage_path);
        setProgress({ done: sentNow.length, total: chosen.length });
      }
      onClose();
    } catch (e) {
      Alert.alert(
        sentNow.length > 0 ? `Shared ${sentNow.length} of ${chosen.length}` : "Could not share",
        e instanceof Error ? e.message : "Some documents were not shared in chat.",
      );
    } finally {
      setSessionSent((prev) => [...prev, ...sentNow]);
      setSelected((prev) => prev.filter((k) => !chosen.some((d) => d.key === k && sentNow.includes(d.storage_path))));
      setProgress(null);
    }
  };

  const tagTrip = () => {
    if (!tripRef || !onTagTrip || busy) return;
    onTagTrip(tripRef);
    onClose();
  };

  // ── uploads ───────────────────────────────────────────────────────────────
  const uploadToTrip = async () => {
    const targetTripId = filesTarget?.tripId;
    if (!targetTripId || !userId || busy) return;
    try {
      const picked = await pickChatDocumentFile();
      if (!picked) return;
      setUploading(true);
      const { doc, error } = await uploadChatHubTripDocument({
        tripId: targetTripId,
        uploadedBy: userId,
        file: picked,
      });
      if (error || !doc) {
        Alert.alert("Upload failed", error?.message ?? "Could not upload file.");
        return;
      }
      await queryClient.invalidateQueries({ queryKey: docsQueryKey });
      setCategory("all");
      // Pre-select the new file so sharing it is one tap away.
      setSelected((prev) => (prev.includes(doc.key) ? prev : [...prev, doc.key]));
    } catch (e) {
      Alert.alert("Upload failed", e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setUploading(false);
    }
  };

  const sendDeviceFile = async () => {
    if (!conversationId || busy) return;
    try {
      const picked = await pickChatDocumentFile();
      if (!picked) return;
      setUploading(true);
      const { doc, error } = await uploadChatConversationDocument({ conversationId, file: picked });
      if (error || !doc) {
        Alert.alert("Upload failed", error?.message ?? "Could not upload file.");
        return;
      }
      await Promise.resolve(onShare(toPayload(doc, null)));
      onClose();
    } catch (e) {
      Alert.alert("Could not send", e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setUploading(false);
    }
  };

  if (!visible) return null;

  const sources: Source[] = [
    ...(tripId ? (["thread"] as const) : []),
    ...(orgId ? (["client", "supplier", "trips"] as const) : []),
  ];

  const subtitle =
    step === "parties"
      ? `Pick a ${source === "client" ? "client" : "supplier"} to see their trips`
      : step === "trips"
        ? party
          ? `Trips for ${party.name}`
          : "Pick a trip to see its files"
        : "Select files to share, or tag the trip to discuss it";

  const crumbs: { label: string; onPress?: () => void }[] = [];
  if (source !== "thread") {
    crumbs.push({
      label: SOURCE_META[source].label,
      onPress: party || trip ? () => chooseSource(source) : undefined,
    });
    if (party) {
      crumbs.push({
        label: party.name,
        onPress: trip
          ? () => {
              setTrip(null);
              resetSelection();
            }
          : undefined,
      });
    }
    if (trip) crumbs.push({ label: trip.label });
  }

  return (
    <View style={s.overlay} pointerEvents="box-none">
      <Pressable
        style={s.backdrop}
        onPress={busy ? undefined : onClose}
        accessibilityRole="button"
        accessibilityLabel="Close attach"
      />
      <View style={s.sheet}>
        <View style={s.handle} />

        {/* Header */}
        <View style={s.header}>
          {canGoBack ? (
            <Pressable
              onPress={goBack}
              hitSlop={8}
              style={s.iconBtn}
              accessibilityRole="button"
              accessibilityLabel="Back"
            >
              <ArrowLeft size={16} color={CHAT_TEXT_PRIMARY} strokeWidth={2.2} />
            </Pressable>
          ) : null}
          <View style={s.headerText}>
            <Text style={s.title}>Attach</Text>
            <Text style={s.subtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          </View>
          <Pressable
            onPress={busy ? undefined : onClose}
            hitSlop={8}
            style={s.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <X size={16} color={CHAT_TEXT_MUTED} strokeWidth={2} />
          </Pressable>
        </View>

        {/* Source tabs */}
        {sources.length > 1 ? (
          <View style={s.sourceRow}>
            {sources.map((key) => {
              const on = source === key;
              const { label, Icon } = SOURCE_META[key];
              return (
                <Pressable
                  key={key}
                  onPress={() => chooseSource(key)}
                  style={[s.sourceTab, on && s.sourceTabOn]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Icon
                    size={13}
                    color={on ? Theme.textPrimaryDark : CHAT_TEXT_SECONDARY}
                    strokeWidth={2.3}
                  />
                  <Text style={[s.sourceTabText, on && s.sourceTabTextOn]} numberOfLines={1}>
                    {label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {/* Breadcrumb */}
        {crumbs.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={s.crumbScroll}
            contentContainerStyle={s.crumbRow}
          >
            {crumbs.map((c, i) => (
              <View key={`${c.label}-${i}`} style={s.crumbItem}>
                {i > 0 ? <ChevronRight size={12} color={CHAT_TEXT_MUTED} strokeWidth={2.2} /> : null}
                <Pressable
                  onPress={c.onPress}
                  disabled={!c.onPress || busy}
                  accessibilityRole={c.onPress ? "link" : "text"}
                >
                  <Text
                    style={[s.crumbText, c.onPress ? s.crumbLink : s.crumbCurrent]}
                    numberOfLines={1}
                  >
                    {c.label}
                  </Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        ) : null}

        {/* Quick send from device (team chats, before a trip is chosen) */}
        {conversationId && step !== "files" ? (
          <Pressable
            style={({ pressed }) => [s.quickRow, pressed && s.pressed]}
            onPress={() => void sendDeviceFile()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityLabel="Send a file from this device"
          >
            <View style={s.quickIcon}>
              {uploading ? (
                <LoadingIndicator size="small" color={CHAT_ACCENT} />
              ) : (
                <Paperclip size={14} color={Theme.textPrimaryDark} strokeWidth={2.2} />
              )}
            </View>
            <View style={s.flexCol}>
              <Text style={s.quickTitle}>Send from device</Text>
              <Text style={s.quickHint}>PDF or image, without tagging a trip</Text>
            </View>
            <ChevronRight size={16} color={Theme.textPrimaryDark} strokeWidth={2.2} />
          </Pressable>
        ) : null}

        {/* Body */}
        <View style={s.body}>
          {step === "parties" && orgId ? (
            <AttachPartyList
              key={`parties-${source}`}
              orgId={orgId}
              kind={source === "supplier" ? "supplier" : "client"}
              onPick={(p) => setParty(p)}
            />
          ) : step === "trips" && orgId ? (
            <AttachTripList
              key={`trips-${source}-${party?.id ?? "all"}`}
              orgId={orgId}
              party={party}
              onPick={(t) => {
                setTrip(t);
                resetSelection();
              }}
            />
          ) : step === "files" ? (
            <FilesStep
              trip={trip}
              party={party}
              hasTarget={hasFilesTarget}
              loading={docsQ.isLoading}
              error={docsQ.error}
              onRetry={() => void docsQ.refetch()}
              docs={docs}
              visibleDocs={visibleDocs}
              categories={categories}
              category={category}
              onCategory={setCategory}
              selected={selected}
              onToggle={toggle}
              allUnsentSelected={allUnsentSelected}
              canSelectAll={selectableUnsent.length > 0}
              onToggleAll={toggleAll}
              isSent={isSent}
              canUpload={Boolean(filesTarget?.tripId && userId)}
              uploading={uploading}
              onUpload={() => void uploadToTrip()}
              busy={busy}
            />
          ) : (
            <View style={s.stateBox}>
              <Text style={s.emptyText}>Open a workspace to browse trips.</Text>
            </View>
          )}
        </View>

        {/* Footer actions (files step) */}
        {step === "files" && hasFilesTarget ? (
          <View style={s.footer}>
            {tripRef && onTagTrip ? (
              <Pressable
                style={({ pressed }) => [s.tagBtn, pressed && s.pressed, busy && s.disabled]}
                onPress={tagTrip}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`Tag ${tripRef.label} in a message`}
              >
                <AtSign size={14} color={CHAT_TEXT_PRIMARY} strokeWidth={2.3} />
                <Text style={s.tagBtnText}>Tag trip</Text>
              </Pressable>
            ) : null}
            <Pressable
              style={({ pressed }) => [
                s.shareBtn,
                selected.length === 0 && !progress && s.shareBtnIdle,
                uploading && s.disabled,
                pressed && selected.length > 0 && s.pressed,
              ]}
              onPress={() => void shareSelected()}
              disabled={selected.length === 0 || busy}
              accessibilityRole="button"
              accessibilityLabel={`Share ${selected.length} files`}
            >
              {progress ? (
                <>
                  <LoadingIndicator size="small" color={Theme.textOnDark} />
                  <Text style={s.shareBtnText}>
                    Sharing {Math.min(progress.done + 1, progress.total)} of {progress.total}…
                  </Text>
                </>
              ) : (
                <>
                  <Send
                    size={14}
                    color={selected.length > 0 ? Theme.textOnDark : CHAT_TEXT_MUTED}
                    strokeWidth={2.3}
                  />
                  <Text style={[s.shareBtnText, selected.length === 0 && s.shareBtnTextIdle]}>
                    {selected.length === 0
                      ? "Select files to share"
                      : `Share ${selected.length} file${selected.length === 1 ? "" : "s"}`}
                  </Text>
                </>
              )}
            </Pressable>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function FilesStep({
  trip,
  party,
  hasTarget,
  loading,
  error,
  onRetry,
  docs,
  visibleDocs,
  categories,
  category,
  onCategory,
  selected,
  onToggle,
  allUnsentSelected,
  canSelectAll,
  onToggleAll,
  isSent,
  canUpload,
  uploading,
  onUpload,
  busy,
}: {
  trip: ChatHubTripSummary | null;
  party: ChatHubParty | null;
  hasTarget: boolean;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  docs: ChatHubDocument[];
  visibleDocs: ChatHubDocument[];
  categories: { label: string; count: number }[];
  category: string;
  onCategory: (c: string) => void;
  selected: string[];
  onToggle: (key: string) => void;
  allUnsentSelected: boolean;
  canSelectAll: boolean;
  onToggleAll: () => void;
  isSent: (doc: ChatHubDocument) => boolean;
  canUpload: boolean;
  uploading: boolean;
  onUpload: () => void;
  busy: boolean;
}) {
  if (!hasTarget) {
    return (
      <View style={s.stateBox}>
        <FileText size={26} color={Theme.borderMedium} />
        <Text style={s.emptyTitle}>No trip linked to this chat</Text>
        <Text style={s.emptyText}>Use Clients, Suppliers or Trips to find files to share.</Text>
      </View>
    );
  }

  const partyName = party?.name ?? trip?.party_name ?? null;
  const tone = trip ? tripStageTone(trip.stage) : null;

  return (
    <ScrollView
      style={s.flexFill}
      contentContainerStyle={s.filesContent}
      keyboardShouldPersistTaps="handled"
      nestedScrollEnabled
    >
      {/* Trip context */}
      {trip ? (
        <View style={s.tripCard}>
          {partyName ? (
            <View style={[s.tripAvatar, { backgroundColor: partyTone(partyName).bg }]}>
              <Text style={[s.tripAvatarText, { color: partyTone(partyName).fg }]}>
                {partyInitials(partyName)}
              </Text>
            </View>
          ) : (
            <View style={[s.tripAvatar, { backgroundColor: Theme.brandBlueSoft }]}>
              <Truck size={16} color={CHAT_ACCENT} strokeWidth={2.2} />
            </View>
          )}
          <View style={s.flexCol}>
            <View style={s.tripTitleRow}>
              <Text style={s.tripTitle} numberOfLines={1}>
                {trip.label}
              </Text>
              {tone && trip.status ? (
                <View style={[s.statusChip, { backgroundColor: tone.bg }]}>
                  <Text style={[s.statusChipText, { color: tone.fg }]} numberOfLines={1}>
                    {trip.status.replace(/_/g, " ")}
                  </Text>
                </View>
              ) : null}
            </View>
            <View style={s.routeRow}>
              <MapPin size={11} color={CHAT_TEXT_MUTED} strokeWidth={2.2} />
              <Text style={s.tripMeta} numberOfLines={1}>
                {trip.route}
              </Text>
            </View>
            {[partyName, trip.vehicle_number].filter(Boolean).length > 0 ? (
              <Text style={s.tripMetaMuted} numberOfLines={1}>
                {[partyName, trip.vehicle_number].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Toolbar: categories + upload */}
      <View style={s.toolbar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={s.flexFill}
          contentContainerStyle={s.catRow}
        >
          {[{ label: "all", count: docs.length }, ...categories].map((c) => {
            const on = category === c.label;
            return (
              <Pressable
                key={c.label}
                onPress={() => onCategory(c.label)}
                style={[s.catChip, on && s.catChipOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[s.catChipText, on && s.catChipTextOn]} numberOfLines={1}>
                  {c.label === "all" ? "All" : c.label}
                </Text>
                <Text style={[s.catChipCount, on && s.catChipTextOn]}>{c.count}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <View style={s.listHead}>
        <Text style={s.listHeadLabel}>
          {loading ? "Loading files…" : `${visibleDocs.length} file${visibleDocs.length === 1 ? "" : "s"}`}
        </Text>
        <View style={s.listHeadActions}>
          {canSelectAll ? (
            <Pressable onPress={onToggleAll} disabled={busy} hitSlop={6} accessibilityRole="button">
              <Text style={s.linkText}>{allUnsentSelected ? "Clear" : "Select all"}</Text>
            </Pressable>
          ) : null}
          {canUpload ? (
            <Pressable
              onPress={onUpload}
              disabled={busy}
              hitSlop={6}
              style={s.uploadBtn}
              accessibilityRole="button"
              accessibilityLabel="Upload a file to this trip"
            >
              {uploading ? (
                <LoadingIndicator size="small" color={CHAT_ACCENT} />
              ) : (
                <Upload size={12} color={CHAT_ACCENT} strokeWidth={2.4} />
              )}
              <Text style={s.uploadText}>Upload</Text>
            </Pressable>
          ) : null}
        </View>
      </View>

      {loading ? (
        <View style={s.stateBox}>
          <LoadingIndicator color={CHAT_ACCENT} />
        </View>
      ) : error ? (
        <View style={s.stateBox}>
          <Text style={s.errorText}>
            {error instanceof Error ? error.message : "Could not load files."}
          </Text>
          <Pressable onPress={onRetry} style={s.retryBtn} accessibilityRole="button">
            <Text style={s.retryText}>Try again</Text>
          </Pressable>
        </View>
      ) : visibleDocs.length === 0 ? (
        <View style={s.stateBox}>
          <FileText size={26} color={Theme.borderMedium} />
          <Text style={s.emptyTitle}>No files on this trip yet</Text>
          <Text style={s.emptyText}>
            {canUpload
              ? "Upload a POD, e-way bill or receipt and share it here."
              : "Files uploaded to the trip will appear here."}
          </Text>
        </View>
      ) : (
        visibleDocs.map((doc) => {
          const on = selected.includes(doc.key);
          const sent = isSent(doc);
          const uploaded = formatChatDocumentUploadedAt(doc.uploaded_at);
          return (
            <Pressable
              key={doc.key}
              onPress={() => onToggle(doc.key)}
              disabled={busy}
              style={({ pressed }) => [s.docRow, on && s.docRowOn, pressed && s.pressed]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${doc.label}${sent ? ", already sent" : ""}`}
            >
              <DocThumb item={doc} />
              <View style={s.flexCol}>
                <Text style={s.docLabel} numberOfLines={1}>
                  {doc.label}
                </Text>
                <View style={s.docMetaRow}>
                  <View style={s.catPill}>
                    <Text style={s.catPillText} numberOfLines={1}>
                      {docCategory(doc)}
                    </Text>
                  </View>
                  {uploaded ? (
                    <Text style={s.docMeta} numberOfLines={1}>
                      {uploaded}
                    </Text>
                  ) : null}
                  {sent ? (
                    <View style={s.sentPill}>
                      <CheckCircle size={10} color={Theme.positive} strokeWidth={2.4} />
                      <Text style={s.sentPillText}>Sent</Text>
                    </View>
                  ) : null}
                </View>
              </View>
              <View style={[s.check, on && s.checkOn]}>
                {on ? <Check size={13} color={Theme.textOnDark} strokeWidth={3} /> : null}
              </View>
            </Pressable>
          );
        })
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 40,
    justifyContent: "flex-end",
    ...(Platform.OS === "web" ? ({ alignItems: "center", justifyContent: "center" } as object) : null),
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Theme.overlayBackdrop,
  },
  sheet: {
    backgroundColor: CHAT_SURFACE,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 8,
    height: "84%",
    width: "100%",
    overflow: "hidden",
    ...(Platform.OS === "web"
      ? ({
          maxWidth: 560,
          maxHeight: 720,
          borderRadius: 18,
          boxShadow: "0 18px 48px rgba(15, 23, 42, 0.22)",
        } as object)
      : {
          shadowColor: Theme.shadowSlate,
          shadowOpacity: 0.12,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: -6 },
          elevation: 12,
        }),
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: Theme.borderLight,
    alignSelf: "center",
    marginBottom: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  headerText: { flex: 1, minWidth: 0 },
  title: {
    fontSize: SLACK_TYPE.threadTitle + 3,
    fontWeight: "800",
    color: CHAT_TEXT_PRIMARY,
    letterSpacing: -0.3,
  },
  subtitle: {
    fontSize: SLACK_TYPE.listPreview,
    color: CHAT_TEXT_SECONDARY,
    marginTop: 2,
  },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: Theme.surfaceGray,
  },
  sourceRow: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 3,
    gap: 3,
    borderRadius: 12,
    backgroundColor: Theme.surfaceGray,
  },
  sourceTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    minHeight: 36,
    borderRadius: 10,
    paddingHorizontal: 6,
  },
  sourceTabOn: {
    backgroundColor: Theme.accentGold,
  },
  sourceTabText: {
    fontSize: 12,
    fontWeight: "700",
    color: CHAT_TEXT_SECONDARY,
  },
  sourceTabTextOn: { color: Theme.textPrimaryDark },
  crumbScroll: { flexGrow: 0, marginBottom: 8 },
  crumbRow: { paddingHorizontal: 16, alignItems: "center" },
  crumbItem: { flexDirection: "row", alignItems: "center", gap: 4, marginRight: 4 },
  crumbText: { fontSize: 12, maxWidth: 180 },
  crumbLink: { color: CHAT_ACCENT, fontWeight: "700" },
  crumbCurrent: { color: CHAT_TEXT_PRIMARY, fontWeight: "800" },
  quickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 16,
    marginBottom: 10,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.accentGoldBorder,
    backgroundColor: Theme.accentGoldMuted,
  },
  quickIcon: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: Theme.cardWhite,
    alignItems: "center",
    justifyContent: "center",
  },
  quickTitle: { fontSize: SLACK_TYPE.msgName, fontWeight: "700", color: CHAT_TEXT_PRIMARY },
  quickHint: { fontSize: SLACK_TYPE.listPreview, color: CHAT_TEXT_SECONDARY },
  body: { flex: 1, minHeight: 0 },
  flexFill: { flex: 1, minHeight: 0 },
  flexCol: { flex: 1, minWidth: 0, gap: 3 },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.5 },
  filesContent: { paddingHorizontal: 16, paddingBottom: 16, gap: 6 },
  tripCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: Theme.brandBlueMist,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.surfaceBorder,
    marginBottom: 6,
  },
  tripAvatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  tripAvatarText: { fontSize: 14, fontWeight: "800" },
  tripTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  tripTitle: {
    flexShrink: 1,
    fontSize: SLACK_TYPE.threadTitle,
    fontWeight: "800",
    color: CHAT_TEXT_PRIMARY,
  },
  statusChip: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, maxWidth: 120 },
  statusChipText: { fontSize: 10, fontWeight: "800", textTransform: "capitalize" },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  tripMeta: { flexShrink: 1, fontSize: 12, fontWeight: "600", color: CHAT_TEXT_SECONDARY },
  tripMetaMuted: { fontSize: 11, fontWeight: "600", color: CHAT_TEXT_MUTED },
  toolbar: { flexDirection: "row", alignItems: "center" },
  catRow: { gap: 6, paddingVertical: 2 },
  catChip: {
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
  catChipOn: { backgroundColor: Theme.textPrimaryDark, borderColor: Theme.textPrimaryDark },
  catChipText: { fontSize: 12, fontWeight: "700", color: CHAT_TEXT_SECONDARY, maxWidth: 140 },
  catChipCount: { fontSize: 11, fontWeight: "800", color: CHAT_TEXT_MUTED },
  catChipTextOn: { color: Theme.textOnDark },
  listHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    marginBottom: 2,
  },
  listHeadLabel: {
    fontSize: SLACK_TYPE.peopleSection,
    fontWeight: "800",
    color: CHAT_TEXT_MUTED,
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  listHeadActions: { flexDirection: "row", alignItems: "center", gap: 14 },
  linkText: { fontSize: 12, fontWeight: "700", color: CHAT_ACCENT },
  uploadBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 999,
    backgroundColor: Theme.brandBlueSoft,
  },
  uploadText: { fontSize: 12, fontWeight: "800", color: CHAT_ACCENT },
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    minHeight: 60,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 12,
    backgroundColor: CHAT_SURFACE,
    borderWidth: 1,
    borderColor: Theme.surfaceBorder,
  },
  docRowOn: {
    borderColor: Theme.accentGold,
    backgroundColor: Theme.accentGoldMuted,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 10,
    overflow: "hidden",
    backgroundColor: Theme.surfaceGray,
  },
  thumbImage: { width: THUMB, height: THUMB, borderRadius: 10 },
  thumbIcon: { alignItems: "center", justifyContent: "center" },
  thumbExt: {
    position: "absolute",
    bottom: 3,
    fontSize: 7,
    fontWeight: "800",
    letterSpacing: 0.2,
  },
  docLabel: { fontSize: SLACK_TYPE.msgName, fontWeight: "700", color: CHAT_TEXT_PRIMARY },
  docMetaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  catPill: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 5,
    backgroundColor: Theme.brandBlueSoft,
    maxWidth: 140,
  },
  catPillText: { fontSize: 10, fontWeight: "800", color: CHAT_ACCENT },
  docMeta: { flexShrink: 1, fontSize: 11, color: CHAT_TEXT_MUTED },
  sentPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 999,
    backgroundColor: Theme.positiveMuted,
  },
  sentPillText: { fontSize: 10, fontWeight: "800", color: Theme.positive },
  check: {
    width: 22,
    height: 22,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: Theme.borderMedium,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: Theme.textPrimaryDark, borderColor: Theme.textPrimaryDark },
  footer: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.surfaceBorder,
    backgroundColor: CHAT_SURFACE,
  },
  tagBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: Theme.surfaceGray,
  },
  tagBtnText: { fontSize: 13, fontWeight: "800", color: CHAT_TEXT_PRIMARY },
  shareBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 46,
    borderRadius: 12,
    backgroundColor: Theme.textPrimaryDark,
  },
  shareBtnIdle: { backgroundColor: Theme.surfaceGray },
  shareBtnText: { fontSize: 14, fontWeight: "800", color: Theme.textOnDark },
  shareBtnTextIdle: { color: CHAT_TEXT_MUTED },
  stateBox: { alignItems: "center", paddingVertical: 28, paddingHorizontal: 16, gap: 8 },
  emptyTitle: { fontSize: SLACK_TYPE.listTitle, fontWeight: "700", color: CHAT_TEXT_SECONDARY },
  emptyText: {
    fontSize: SLACK_TYPE.listPreview,
    color: CHAT_TEXT_MUTED,
    textAlign: "center",
    lineHeight: 16,
  },
  errorText: { fontSize: SLACK_TYPE.listPreview, color: Theme.destructive, textAlign: "center" },
  retryBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: Theme.surfaceGray,
  },
  retryText: { fontSize: 12, fontWeight: "700", color: CHAT_TEXT_PRIMARY },
});
