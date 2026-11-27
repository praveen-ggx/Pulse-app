/**
 * Slack-like channel details — topic, members, invite, leave, archive.
 */
import React, { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { Hash, Lock, UserPlus, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Theme from "@/constants/Theme";
import { ChatPartyAvatar } from "@/features/chat/components/ChatPartyAvatar";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import { useTeamChannelMembers } from "@/features/chat/hooks/useTeamChannels";
import type { TeamMemberCandidate } from "@/features/chat/services/teamChat.service";
import type {
  TeamChannelListItem,
  TeamChannelVisibility,
} from "@/features/chat/services/teamChannel.service";
import {
  channelDisplayTitle,
  formatChannelHandle,
} from "@/features/chat/utils/teamChannelSlug.util";
import type { ResolvedPartyAvatarIdentity } from "@/lib/entityIdentity";

type Props = {
  visible: boolean;
  channel: TeamChannelListItem | null;
  roster: TeamMemberCandidate[];
  saving?: boolean;
  leaving?: boolean;
  inviting?: boolean;
  archiving?: boolean;
  onClose: () => void;
  onSave: (patch: {
    title?: string;
    topic?: string;
    visibility?: TeamChannelVisibility;
  }) => Promise<void>;
  onInvite: (memberIds: string[]) => Promise<void>;
  onLeave: () => Promise<void>;
  onArchive: () => Promise<void>;
  /** Workspace default channel — everyone stays a member. */
  lockedDefault?: boolean;
};

function identityFrom(
  name: string,
  avatarUrl: string | null,
  avatarSeed: string | null,
  _userId: string,
): ResolvedPartyAvatarIdentity {
  // Never fall back to userId — that hashes to a random Memoji.
  return {
    displayName: name,
    entityType: "client",
    avatarUrl,
    avatarSeed,
  };
}

export function TeamChannelSettingsModal({
  visible,
  channel,
  roster,
  saving = false,
  leaving = false,
  inviting = false,
  archiving = false,
  onClose,
  onSave,
  onInvite,
  onLeave,
  onArchive,
  lockedDefault = false,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === "web" && width >= 900;
  const membersQuery = useTeamChannelMembers(channel?.id ?? null, visible);
  const [topic, setTopic] = useState("");
  const [title, setTitle] = useState("");
  const [visibility, setVisibility] =
    useState<TeamChannelVisibility>("public");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible || !channel) return;
    setTopic(channel.topic ?? "");
    setTitle(channel.title || channel.channelKey);
    setVisibility(channel.visibility);
    setInviteOpen(false);
    setPicked(new Set());
    setError(null);
  }, [visible, channel]);

  const memberIds = useMemo(
    () => new Set((membersQuery.data ?? []).map((m) => m.userId)),
    [membersQuery.data],
  );

  const inviteCandidates = useMemo(
    () => roster.filter((m) => !memberIds.has(m.userId)),
    [roster, memberIds],
  );

  if (!channel) return null;

  const Icon = channel.visibility === "private" ? Lock : Hash;

  const save = async () => {
    setError(null);
    try {
      await onSave({
        title: title.trim() || undefined,
        topic: topic.trim(),
        visibility,
      });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t save");
    }
  };

  const invite = async () => {
    if (picked.size === 0) return;
    setError(null);
    try {
      await onInvite(Array.from(picked));
      setInviteOpen(false);
      setPicked(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t invite");
    }
  };

  const sheet = (
      <View
        style={[
          styles.sheet,
          isDesktop ? styles.sheetDesktop : styles.sheetMobile,
          {
            paddingTop: isDesktop ? 0 : insets.top + 6,
            paddingBottom: Math.max(insets.bottom, 12) + (isDesktop ? 8 : 4),
          },
        ]}
      >
        <View style={styles.header}>
          <Pressable onPress={onClose} style={styles.iconBtn} hitSlop={10}>
            <X size={14} color={Theme.textPrimaryDark} strokeWidth={2.2} />
          </Pressable>
          <Text style={styles.headerTitle}>Channel details</Text>
          {channel.isAdmin ? (
            <Pressable
              onPress={() => void save()}
              disabled={saving}
              style={[styles.saveBtn, saving && styles.disabled]}
            >
              {saving ? (
                <ActivityIndicator color={Theme.textOnDark} size="small" />
              ) : (
                <Text style={styles.saveText}>Save</Text>
              )}
            </Pressable>
          ) : (
            <View style={{ width: 48 }} />
          )}
        </View>

        <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <View style={styles.heroIcon}>
              <Icon size={14} color={Theme.textPrimaryDark} strokeWidth={2.2} />
            </View>
            <Text style={styles.heroTitle}>
              {formatChannelHandle(channel.channelKey)}
            </Text>
            <Text style={styles.heroSub}>
              {channel.memberCount} members ·{" "}
              {channel.visibility === "private" ? "Private" : "Public"}
            </Text>
          </View>

          {channel.isAdmin ? (
            <View style={styles.card}>
              <Text style={styles.label}>Display name</Text>
              <TextInput
                style={styles.input}
                value={title}
                onChangeText={setTitle}
                placeholder={channelDisplayTitle(null, channel.channelKey)}
                placeholderTextColor={Theme.textMutedDemo}
              />
              <Text style={styles.label}>Topic</Text>
              <TextInput
                style={styles.input}
                value={topic}
                onChangeText={setTopic}
                placeholder="Add a topic"
                placeholderTextColor={Theme.textMutedDemo}
              />
              <Text style={styles.label}>Visibility</Text>
              <View style={styles.visRow}>
                <Pressable
                  style={[
                    styles.chip,
                    visibility === "public" && styles.chipOn,
                  ]}
                  onPress={() => setVisibility("public")}
                >
                  <Text
                    style={[
                      styles.chipText,
                      visibility === "public" && styles.chipTextOn,
                    ]}
                  >
                    Public
                  </Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.chip,
                    visibility === "private" && styles.chipOn,
                  ]}
                  onPress={() => setVisibility("private")}
                >
                  <Text
                    style={[
                      styles.chipText,
                      visibility === "private" && styles.chipTextOn,
                    ]}
                  >
                    Private
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.card}>
              <Text style={styles.label}>Topic</Text>
              <Text style={styles.readonly}>
                {channel.topic?.trim() || "No topic set"}
              </Text>
            </View>
          )}

          <View style={styles.sectionHead}>
            <Text style={styles.labelInline}>Members</Text>
            {channel.isAdmin ? (
              <Pressable
                onPress={() => setInviteOpen((v) => !v)}
                style={styles.inviteBtn}
              >
                <UserPlus size={11} color={Theme.textPrimaryDark} />
                <Text style={styles.inviteBtnText}>
                  {inviteOpen ? "Close" : "Invite"}
                </Text>
              </Pressable>
            ) : null}
          </View>

          {inviteOpen ? (
            <View style={styles.invitePanel}>
              {inviteCandidates.length === 0 ? (
                <Text style={styles.readonly}>Everyone is already here</Text>
              ) : (
                inviteCandidates.map((m) => {
                  const on = picked.has(m.userId);
                  return (
                    <Pressable
                      key={m.userId}
                      style={styles.memberRow}
                      onPress={() =>
                        setPicked((prev) => {
                          const next = new Set(prev);
                          if (next.has(m.userId)) next.delete(m.userId);
                          else next.add(m.userId);
                          return next;
                        })
                      }
                    >
                      <ChatPartyAvatar
                        identity={identityFrom(
                          m.fullName,
                          m.avatarUrl,
                          m.avatarSeed,
                          m.userId,
                        )}
                        size={28}
                      />
                      <Text style={styles.memberName} numberOfLines={1}>
                        {m.fullName}
                      </Text>
                      <View style={[styles.check, on && styles.checkOn]}>
                        {on ? <Text style={styles.checkMark}>✓</Text> : null}
                      </View>
                    </Pressable>
                  );
                })
              )}
              <Pressable
                style={[
                  styles.primaryBtn,
                  (picked.size === 0 || inviting) && styles.disabled,
                ]}
                disabled={picked.size === 0 || inviting}
                onPress={() => void invite()}
              >
                {inviting ? (
                  <ActivityIndicator color={Theme.textOnDark} />
                ) : (
                  <Text style={styles.primaryBtnText}>
                    Add {picked.size || ""} to channel
                  </Text>
                )}
              </Pressable>
            </View>
          ) : null}

          <View style={styles.card}>
          {membersQuery.isLoading ? (
            <ActivityIndicator style={{ marginVertical: 12 }} color={Theme.textMutedDemo} />
          ) : (
            (membersQuery.data ?? []).map((m) => (
              <View key={m.userId} style={styles.memberRow}>
                <ChatPartyAvatar
                  identity={identityFrom(
                    m.fullName,
                    m.avatarUrl,
                    m.avatarSeed,
                    m.userId,
                  )}
                  size={28}
                />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={styles.memberName} numberOfLines={1}>
                    {m.fullName}
                  </Text>
                  <Text style={styles.memberRole}>
                    {m.participantRole === "admin" ? "Admin" : "Member"}
                    {m.orgRole ? ` · ${m.orgRole}` : ""}
                  </Text>
                </View>
              </View>
            ))
          )}
          </View>

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {lockedDefault ? (
            <Text style={styles.memberRole}>
              Everyone in the workspace stays in Daily Sales.
            </Text>
          ) : (
            <>
              <Pressable
                style={[styles.dangerBtn, leaving && styles.disabled]}
                disabled={leaving}
                onPress={() => void onLeave().catch((e) => setError(String(e?.message ?? e)))}
              >
                {leaving ? (
                  <ActivityIndicator color={Theme.destructive} />
                ) : (
                  <Text style={styles.dangerText}>Leave channel</Text>
                )}
              </Pressable>

              {channel.isAdmin ? (
                <Pressable
                  style={[styles.dangerBtn, archiving && styles.disabled]}
                  disabled={archiving}
                  onPress={() =>
                    void onArchive().catch((e) =>
                      setError(String(e?.message ?? e)),
                    )
                  }
                >
                  {archiving ? (
                    <ActivityIndicator color={Theme.destructive} />
                  ) : (
                    <Text style={styles.dangerText}>Archive channel</Text>
                  )}
                </Pressable>
              ) : null}
            </>
          )}
        </ScrollView>
      </View>
  );

  return (
    <Modal
      visible={visible}
      animationType={isDesktop ? "fade" : "slide"}
      transparent={isDesktop}
      presentationStyle={isDesktop ? "overFullScreen" : "pageSheet"}
      onRequestClose={onClose}
    >
      {isDesktop ? (
        <View style={styles.desktopBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          {sheet}
        </View>
      ) : (
        sheet
      )}
    </Modal>
  );
}

const styles = StyleSheet.create({
  desktopBackdrop: {
    flex: 1,
    backgroundColor: Theme.overlayBackdrop,
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  sheet: {
    backgroundColor: Theme.screenBackground,
    overflow: "hidden",
  },
  sheetMobile: { flex: 1 },
  sheetDesktop: {
    width: "100%",
    maxWidth: 440,
    maxHeight: 580,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
  },
  iconBtn: {
    ...partyPageChrome.iconWrap,
    width: 28,
    height: 28,
  },
  headerTitle: {
    flex: 1,
    ...partyPageChrome.name,
    fontSize: 13,
    fontWeight: "700",
  },
  saveBtn: {
    minWidth: 48,
    height: 26,
    borderRadius: 11,
    backgroundColor: Theme.textPrimaryDark,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 10,
  },
  saveText: { ...partyPageChrome.ghostBtnText, color: Theme.textOnDark },
  disabled: { opacity: 0.45 },
  body: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 28, gap: 8 },
  hero: { alignItems: "center", marginBottom: 6, gap: 4 },
  heroIcon: {
    ...partyPageChrome.iconWrap,
    width: 36,
    height: 36,
    borderRadius: 12,
  },
  heroTitle: {
    ...partyPageChrome.name,
    fontSize: 13,
    fontWeight: "700",
  },
  heroSub: partyPageChrome.hint,
  card: {
    ...partyPageChrome.card,
    padding: 10,
    gap: 6,
  },
  label: {
    ...partyPageChrome.sectionTitle,
    marginBottom: 2,
    marginTop: 4,
  },
  labelInline: partyPageChrome.sectionTitle,
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    fontWeight: "500",
    color: Theme.textPrimaryDark,
    backgroundColor: Theme.surfaceForm,
    minHeight: 32,
  },
  readonly: {
    ...partyPageChrome.hint,
    marginBottom: 2,
  },
  visRow: { flexDirection: "row", gap: 6, marginTop: 2 },
  chip: {
    ...partyPageChrome.ghostBtn,
    paddingHorizontal: 10,
  },
  chipOn: { backgroundColor: Theme.textPrimaryDark, borderColor: Theme.textPrimaryDark },
  chipText: { ...partyPageChrome.ghostBtnText, color: Theme.textMutedDemo },
  chipTextOn: { color: Theme.textOnDark },
  sectionHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 6,
    marginBottom: 2,
  },
  inviteBtn: { ...partyPageChrome.ghostBtn, gap: 4 },
  inviteBtnText: partyPageChrome.ghostBtnText,
  invitePanel: {
    ...partyPageChrome.card,
    padding: 8,
    marginBottom: 4,
    gap: 4,
  },
  memberRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    marginBottom: 4,
  },
  memberName: { flex: 1, ...partyPageChrome.name },
  memberRole: { ...partyPageChrome.hint, marginTop: 0 },
  check: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: { backgroundColor: Theme.textPrimaryDark, borderColor: Theme.textPrimaryDark },
  checkMark: { color: Theme.textOnDark, fontSize: 9, fontWeight: "700" },
  primaryBtn: {
    marginTop: 6,
    height: 28,
    borderRadius: 11,
    backgroundColor: Theme.textPrimaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryBtnText: { ...partyPageChrome.ghostBtnText, color: Theme.textOnDark },
  dangerBtn: {
    marginTop: 8,
    height: 28,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
    alignItems: "center",
    justifyContent: "center",
  },
  dangerText: { ...partyPageChrome.ghostBtnText, color: Theme.destructive },
  error: { marginTop: 8, ...partyPageChrome.hint, color: Theme.destructive },
});
