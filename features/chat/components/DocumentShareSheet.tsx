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
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LoadingIndicator } from "@/components/LoadingIndicator";
import { PartyAvatar } from "@/components/PartyAvatar";
import Theme from "@/constants/Theme";
import {
  CHAT_ACCENT,
  CHAT_TEXT_MUTED,
  CHAT_TEXT_PRIMARY,
} from "@/features/chat/chatTheme";
import {
  AttachPartyList,
  AttachTripList,
  partyInitials,
  partyTone,
  tripStageTone,
} from "@/features/chat/components/ChatAttachBrowsePanel";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import { ChatImage } from "@/features/chat/components/ChatImage";
import { useDocumentPreview } from "@/features/chat/components/DocumentPreviewModal";
import {
  findChatHubPartyByLinkedOrg,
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
import {
  normalizeTripDocumentsStoragePath,
  resolveChatDocumentStorageUrl,
} from "@/features/chat/utils/resolveChatDocumentUrl.util";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  AtSign,
  Building2,
  Check,
  CheckCircle,
  ChevronRight,
  Eye,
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
  /**
   * Network DM: lock Attach to this counterparty. Other clients/suppliers and
   * KYC / fleet vault files are never listed.
   */
  counterparty?: {
    kind: "client" | "supplier";
    linkedOrganizationId: string;
    name: string;
  } | null;
}

type Source = "thread" | "client" | "supplier" | "trips";
type Step = "parties" | "trips" | "files";

const SOURCE_META: Record<Source, { label: string; Icon: typeof Truck }> = {
  thread: { label: "This trip", Icon: FileText },
  client: { label: "Clients", Icon: Users },
  supplier: { label: "Suppliers", Icon: Building2 },
  trips: { label: "Trips", Icon: Truck },
};

const THUMB = 32;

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
  counterparty = null,
}: DocumentShareSheetProps) {
  const queryClient = useQueryClient();
  const { open: openPreview, node: previewNode } = useDocumentPreview();
  const [previewingKey, setPreviewingKey] = useState<string | null>(null);
  const defaultSource: Source = tripId
    ? "thread"
    : counterparty
      ? counterparty.kind
      : "client";
  const [source, setSource] = useState<Source>(defaultSource);
  const [party, setParty] = useState<ChatHubParty | null>(null);
  const [trip, setTrip] = useState<ChatHubTripSummary | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [category, setCategory] = useState<string>("all");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [sessionSent, setSessionSent] = useState<string[]>([]);

  // Reset whenever the sheet closes, or lock trip chat / DM to the right lane.
  useEffect(() => {
    if (visible) {
      if (tripId) {
        setSource("thread");
        setParty(null);
        setTrip(null);
      } else if (counterparty) {
        setSource(counterparty.kind);
        setTrip(null);
      }
      return;
    }
    setSource(
      tripId ? "thread" : counterparty ? counterparty.kind : "client",
    );
    setParty(null);
    setTrip(null);
    setSelected([]);
    setCategory("all");
    setProgress(null);
    setSessionSent([]);
  }, [visible, tripId, counterparty]);

  const dmPartyQ = useQuery({
    queryKey: [
      "chat-attach",
      "dm-party",
      orgId,
      counterparty?.kind ?? null,
      counterparty?.linkedOrganizationId ?? null,
    ],
    queryFn: () =>
      findChatHubPartyByLinkedOrg(
        orgId!,
        counterparty!.kind,
        counterparty!.linkedOrganizationId,
      ),
    enabled: visible && Boolean(orgId && counterparty?.linkedOrganizationId),
    staleTime: 60_000,
  });

  useEffect(() => {
    if (!counterparty) return;
    if (dmPartyQ.data) setParty(dmPartyQ.data);
  }, [counterparty, dmPartyQ.data]);

  const step: Step =
    source === "thread" || trip
      ? "files"
      : counterparty
        ? "trips"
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

  const tripChatAttach = Boolean(tripId);
  const dmAttach = Boolean(counterparty);
  const tripThreadAttach = tripChatAttach && source === "thread";
  const sharePolicy = tripThreadAttach
    ? "trip-thread"
    : counterparty?.kind === "supplier"
      ? "dm-supplier"
      : counterparty?.kind === "client"
        ? "dm-client"
        : "all";
  const docsQueryKey = [
    "chat-attach",
    "docs",
    filesTarget?.tripId ?? null,
    filesTarget?.vehicleId ?? null,
    filesTarget?.driverId ?? null,
    filesTarget?.orgId ?? null,
    sharePolicy,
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
        sharePolicy,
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

  const previewDoc = useCallback(
    async (doc: ChatHubDocument) => {
      if (!doc.storage_path) return;
      setPreviewingKey(doc.key);
      try {
        const url = await resolveChatDocumentStorageUrl(doc.storage_path);
        if (!url) {
          Alert.alert("Preview unavailable", "Could not open this file.");
          return;
        }
        await openPreview(url, doc.mime_type, doc.label);
      } finally {
        setPreviewingKey(null);
      }
    },
    [openPreview],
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
      return;
    }
    if (party && !counterparty) {
      setParty(null);
    }
  };
  const canGoBack = Boolean(trip || (party && !counterparty));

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

  const sources: Source[] = tripChatAttach
    ? (["thread"] as const)
    : dmAttach
      ? []
      : orgId
        ? (["client", "supplier", "trips"] as const)
        : [];

  const subtitle =
    step === "parties"
      ? `Pick a ${source === "client" ? "client" : "supplier"} to see their trips`
      : step === "trips"
        ? dmAttach
          ? `Only trips with ${counterparty?.name ?? "this party"}`
          : party
            ? `Trips for ${party.name}`
            : "Pick a trip to see its files"
        : tripThreadAttach
          ? "Vehicle, driver, LR, e-way and invoice for this trip"
          : dmAttach
            ? counterparty?.kind === "supplier"
              ? "POD, e-way, loading slip, manifest — nothing confidential"
              : "POD, e-way, invoice, loading slip — this client only"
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
              <ArrowLeft size={14} color={Theme.textPrimaryDark} strokeWidth={2.2} />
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
            <X size={14} color={Theme.textMutedDemo} strokeWidth={2} />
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
                    size={11}
                    color={on ? Theme.textOnPrimary : Theme.textMutedDemo}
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
                <Paperclip size={12} color={Theme.textPrimaryDark} strokeWidth={2.2} />
              )}
            </View>
            <View style={s.flexCol}>
              <Text style={s.quickTitle}>Send from device</Text>
              <Text style={s.quickHint}>
                {counterparty
                  ? "Only a file this party is allowed to see"
                  : "PDF or image, without tagging a trip"}
              </Text>
            </View>
            <ChevronRight size={12} color={Theme.textMutedDemo} strokeWidth={2.2} />
          </Pressable>
        ) : null}

        {/* Body */}
        <View style={s.body}>
          {step === "parties" && orgId && !counterparty ? (
            <AttachPartyList
              key={`parties-${source}`}
              orgId={orgId}
              kind={source === "supplier" ? "supplier" : "client"}
              onPick={(p) => setParty(p)}
            />
          ) : step === "trips" && orgId && counterparty && (dmPartyQ.isLoading || dmPartyQ.isFetching) && !party ? (
            <View style={s.stateBox}>
              <LoadingIndicator color={CHAT_ACCENT} />
              <Text style={s.emptyText}>Finding trips with this party…</Text>
            </View>
          ) : step === "trips" && orgId && counterparty && !party ? (
            <View style={s.stateBox}>
              <Text style={s.emptyTitle}>No linked {counterparty.kind} record</Text>
              <Text style={s.emptyText}>
                You can still send a file from this device if it is meant for{" "}
                {counterparty.name}.
              </Text>
            </View>
          ) : step === "trips" && orgId && party ? (
            <AttachTripList
              key={`trips-${source}-${party.id}`}
              orgId={orgId}
              party={party}
              onPick={(t) => {
                setTrip(t);
                resetSelection();
              }}
            />
          ) : step === "trips" && orgId && !counterparty ? (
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
              canUpload={!dmAttach && Boolean(filesTarget?.tripId && userId)}
              tripThreadAttach={tripThreadAttach}
              counterpartyKind={counterparty?.kind ?? null}
              uploading={uploading}
              onUpload={() => void uploadToTrip()}
              busy={busy}
              onPreview={(doc) => void previewDoc(doc)}
              previewingKey={previewingKey}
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
                <AtSign size={12} color={CHAT_TEXT_PRIMARY} strokeWidth={2.3} />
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
      {previewNode}
    </View>
  );
}

const DOUBLE_TAP_MS = 320;

function AttachFileRows({
  docs,
  selected,
  onToggle,
  isSent,
  busy,
  onPreview,
  previewingKey,
}: {
  docs: ChatHubDocument[];
  selected: string[];
  onToggle: (key: string) => void;
  isSent: (doc: ChatHubDocument) => boolean;
  busy: boolean;
  onPreview: (doc: ChatHubDocument) => void;
  previewingKey: string | null;
}) {
  const lastTap = useRef<{ key: string; at: number }>({ key: "", at: 0 });

  return (
    <>
      {docs.map((doc) => {
        const on = selected.includes(doc.key);
        const sent = isSent(doc);
        const uploaded = formatChatDocumentUploadedAt(doc.uploaded_at);
        const previewing = previewingKey === doc.key;
        return (
          <Pressable
            key={doc.key}
            onPress={() => {
              const now = Date.now();
              if (
                lastTap.current.key === doc.key &&
                now - lastTap.current.at < DOUBLE_TAP_MS
              ) {
                lastTap.current = { key: "", at: 0 };
                onPreview(doc);
                return;
              }
              lastTap.current = { key: doc.key, at: now };
              onToggle(doc.key);
            }}
            disabled={busy}
            style={({ pressed }) => [s.docRow, on && s.docRowOn, pressed && s.pressed]}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: on }}
            accessibilityLabel={`${doc.label}${sent ? ", already sent" : ""}. Double tap to preview.`}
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
            <Pressable
              onPress={() => onPreview(doc)}
              hitSlop={8}
              disabled={busy}
              style={s.previewBtn}
              accessibilityRole="button"
              accessibilityLabel={`Preview ${doc.label}`}
            >
              {previewing ? (
                <LoadingIndicator size="small" color={Theme.textMutedDemo} />
              ) : (
                <Eye size={13} color={Theme.textMutedDemo} strokeWidth={2.1} />
              )}
            </Pressable>
            <View style={[s.check, on && s.checkOn]}>
              {on ? <Check size={13} color={Theme.textOnDark} strokeWidth={3} /> : null}
            </View>
          </Pressable>
        );
      })}
    </>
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
  tripThreadAttach = false,
  counterpartyKind = null,
  onPreview,
  previewingKey,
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
  tripThreadAttach?: boolean;
  counterpartyKind?: "client" | "supplier" | null;
  onPreview: (doc: ChatHubDocument) => void;
  previewingKey: string | null;
}) {
  if (!hasTarget) {
    return (
      <View style={s.stateBox}>
        <FileText size={26} color={Theme.borderMedium} />
        <Text style={s.emptyTitle}>No trip linked to this chat</Text>
        <Text style={s.emptyText}>
          {tripThreadAttach
            ? "Open a trip thread to share its vehicle, driver, LR, e-way and invoice files."
            : "Use Clients, Suppliers or Trips to find files to share."}
        </Text>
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
          {party ? (
            <PartyAvatar
              name={party.name}
              initialsColorSeed={party.id}
              avatarUrl={party.avatarUrl}
              avatarSeed={party.avatarSeed}
              entityType={party.kind}
              isIntegrated={party.isIntegrated}
              size={32}
              shape="rounded"
            />
          ) : partyName ? (
            <View style={[s.tripAvatar, { backgroundColor: partyTone(partyName).bg }]}>
              <Text style={[s.tripAvatarText, { color: partyTone(partyName).fg }]}>
                {partyInitials(partyName)}
              </Text>
            </View>
          ) : (
            <View style={[s.tripAvatar, { backgroundColor: Theme.brandBlueSoft }]}>
              <Truck size={12} color={Theme.textMutedDemo} strokeWidth={2.2} />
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
          {loading
            ? "Loading files…"
            : `${visibleDocs.length} file${visibleDocs.length === 1 ? "" : "s"} · double-tap to preview`}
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
          <Text style={s.emptyTitle}>
            {tripThreadAttach
              ? "No files on this trip yet"
              : counterpartyKind
                ? "Nothing shareable on this trip"
                : "No files on this trip yet"}
          </Text>
          <Text style={s.emptyText}>
            {tripThreadAttach
              ? "Vehicle and driver papers, LR, e-way bill, invoice, and POD for this trip appear here."
              : counterpartyKind === "supplier"
                ? "Only POD, e-way bill, loading slip, and manifest for this supplier are listed."
                : counterpartyKind === "client"
                  ? "Only POD, e-way bill, invoice, loading slip, and manifest for this client are listed."
                  : canUpload
                    ? "Upload a POD, e-way bill or receipt and share it here."
                    : "Files uploaded to the trip will appear here."}
          </Text>
        </View>
      ) : (
        <AttachFileRows
          docs={visibleDocs}
          selected={selected}
          onToggle={onToggle}
          isSent={isSent}
          busy={busy}
          onPreview={onPreview}
          previewingKey={previewingKey}
        />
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
    backgroundColor: Theme.screenBackground,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 6,
    height: "78%",
    width: "100%",
    overflow: "hidden",
    ...(Platform.OS === "web"
      ? ({
          maxWidth: 440,
          maxHeight: 580,
          borderRadius: 18,
          boxShadow: "0 12px 32px rgba(15, 23, 42, 0.16)",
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
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: Theme.borderLight,
    alignSelf: "center",
    marginBottom: 6,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  headerText: { flex: 1, minWidth: 0 },
  title: {
    ...partyPageChrome.name,
    fontSize: 13,
    fontWeight: "700",
    letterSpacing: -0.2,
  },
  subtitle: {
    ...partyPageChrome.hint,
    marginTop: 1,
  },
  iconBtn: {
    ...partyPageChrome.iconWrap,
    width: 28,
    height: 28,
    borderRadius: 10,
  },
  sourceRow: {
    flexDirection: "row",
    marginHorizontal: 12,
    marginBottom: 8,
    padding: 2,
    gap: 2,
    borderRadius: 12,
    backgroundColor: Theme.surfaceForm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  sourceTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    minHeight: 26,
    borderRadius: 10,
    paddingHorizontal: 4,
  },
  sourceTabOn: {
    backgroundColor: Theme.textPrimaryDark,
  },
  sourceTabText: {
    ...partyPageChrome.ghostBtnText,
    color: Theme.textMutedDemo,
    textTransform: "none",
    letterSpacing: 0,
  },
  sourceTabTextOn: { color: Theme.textOnPrimary },
  crumbScroll: { flexGrow: 0, marginBottom: 6 },
  crumbRow: { paddingHorizontal: 12, alignItems: "center" },
  crumbItem: { flexDirection: "row", alignItems: "center", gap: 3, marginRight: 4 },
  crumbText: { ...partyPageChrome.hint, maxWidth: 160, fontStyle: "italic" },
  crumbLink: { ...partyPageChrome.label, color: Theme.textPrimaryDark },
  crumbCurrent: { ...partyPageChrome.name },
  quickRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.surfaceForm,
  },
  quickIcon: {
    ...partyPageChrome.iconWrap,
    width: 28,
    height: 28,
    borderRadius: 8,
  },
  quickTitle: partyPageChrome.name,
  quickHint: partyPageChrome.hint,
  body: { flex: 1, minHeight: 0 },
  flexFill: { flex: 1, minHeight: 0 },
  flexCol: { flex: 1, minWidth: 0, gap: 3 },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.5 },
  filesContent: { paddingHorizontal: 12, paddingBottom: 12, gap: 6 },
  tripCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 8,
    borderRadius: 14,
    backgroundColor: Theme.surfaceForm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    marginBottom: 6,
  },
  tripAvatar: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  tripAvatarText: { fontSize: 10, fontWeight: "700" },
  tripTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  tripTitle: {
    flexShrink: 1,
    ...partyPageChrome.name,
  },
  statusChip: { ...partyPageChrome.pill, maxWidth: 110 },
  statusChipText: { ...partyPageChrome.pillText, textTransform: "capitalize" },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  tripMeta: { flexShrink: 1, ...partyPageChrome.hint },
  tripMetaMuted: partyPageChrome.empty,
  toolbar: { flexDirection: "row", alignItems: "center" },
  catRow: { gap: 4, paddingVertical: 2 },
  catChip: {
    ...partyPageChrome.ghostBtn,
    height: 22,
    paddingHorizontal: 8,
  },
  catChipOn: { backgroundColor: Theme.textPrimaryDark, borderColor: Theme.textPrimaryDark },
  catChipText: { ...partyPageChrome.ghostBtnText, color: Theme.textMutedDemo, maxWidth: 140 },
  catChipCount: { ...partyPageChrome.ghostBtnText, color: Theme.textMutedDemo },
  catChipTextOn: { color: Theme.textOnDark },
  listHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 4,
    marginBottom: 2,
  },
  listHeadLabel: partyPageChrome.sectionTitle,
  listHeadActions: { flexDirection: "row", alignItems: "center", gap: 10 },
  linkText: { ...partyPageChrome.ghostBtnText, color: Theme.textPrimaryDark },
  uploadBtn: {
    ...partyPageChrome.ghostBtn,
    height: 22,
    paddingHorizontal: 8,
  },
  uploadText: partyPageChrome.ghostBtnText,
  docRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 14,
    backgroundColor: Theme.screenBackground,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  docRowOn: {
    borderColor: Theme.textPrimaryDark,
    backgroundColor: Theme.surfaceForm,
  },
  thumb: {
    width: THUMB,
    height: THUMB,
    borderRadius: 8,
    overflow: "hidden",
    backgroundColor: Theme.surfaceGray,
  },
  thumbImage: { width: THUMB, height: THUMB, borderRadius: 8 },
  thumbIcon: { alignItems: "center", justifyContent: "center" },
  thumbExt: {
    position: "absolute",
    bottom: 2,
    fontSize: 7,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
  docLabel: partyPageChrome.name,
  docMetaRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  catPill: {
    ...partyPageChrome.pill,
    maxWidth: 140,
  },
  catPillText: partyPageChrome.pillText,
  docMeta: { flexShrink: 1, ...partyPageChrome.hint },
  sentPill: {
    ...partyPageChrome.pill,
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    backgroundColor: Theme.positiveMuted,
    borderColor: Theme.positiveMuted,
  },
  sentPillText: { ...partyPageChrome.pillText, color: Theme.positive },
  previewBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  previewBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  check: {
    width: 16,
    height: 16,
    borderRadius: 5,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: Theme.textPrimaryDark, borderColor: Theme.textPrimaryDark },
  footer: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  tagBtn: {
    ...partyPageChrome.ghostBtn,
    height: 32,
    paddingHorizontal: 10,
    minHeight: 32,
  },
  tagBtnText: partyPageChrome.ghostBtnText,
  shareBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 32,
    borderRadius: 11,
    backgroundColor: Theme.textPrimaryDark,
  },
  shareBtnIdle: { backgroundColor: Theme.surfaceGray },
  shareBtnText: { ...partyPageChrome.ghostBtnText, color: Theme.textOnDark },
  shareBtnTextIdle: { color: Theme.textMutedDemo },
  stateBox: { alignItems: "center", paddingVertical: 20, paddingHorizontal: 16, gap: 6 },
  emptyTitle: partyPageChrome.name,
  emptyText: {
    ...partyPageChrome.hint,
    textAlign: "center",
  },
  errorText: { ...partyPageChrome.hint, color: Theme.destructive, textAlign: "center" },
  retryBtn: {
    ...partyPageChrome.ghostBtn,
    paddingHorizontal: 10,
  },
  retryText: partyPageChrome.ghostBtnText,
});
