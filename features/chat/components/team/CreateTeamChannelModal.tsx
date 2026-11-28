/**
 * Slack-like "Create a channel" — chat-chrome aligned for desktop + mobile.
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
import { Hash, Lock, Search, Users, X } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import Theme from "@/constants/Theme";
import { ChatPartyAvatar } from "@/features/chat/components/ChatPartyAvatar";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import type { TeamMemberCandidate } from "@/features/chat/services/teamChat.service";
import type { TeamChannelVisibility } from "@/features/chat/services/teamChannel.service";
import {
  formatChannelHandle,
  normalizeTeamChannelKey,
} from "@/features/chat/utils/teamChannelSlug.util";
import type { ResolvedPartyAvatarIdentity } from "@/lib/entityIdentity";

type Props = {
  visible: boolean;
  members: TeamMemberCandidate[];
  creating?: boolean;
  onClose: () => void;
  onCreate: (input: {
    name: string;
    title?: string;
    topic?: string;
    visibility: TeamChannelVisibility;
    memberIds: string[];
  }) => Promise<void>;
};

function memberIdentity(m: TeamMemberCandidate): ResolvedPartyAvatarIdentity {
  // Never fall back to userId — that hashes to a random Memoji.
  return {
    displayName: m.fullName,
    entityType: "client",
    avatarUrl: m.avatarUrl,
    avatarSeed: m.avatarSeed,
  };
}

export function CreateTeamChannelModal({
  visible,
  members,
  creating = false,
  onClose,
  onCreate,
}: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === "web" && width >= 900;

  const [name, setName] = useState("");
  const [topic, setTopic] = useState("");
  const [visibility, setVisibility] =
    useState<TeamChannelVisibility>("public");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [memberSearch, setMemberSearch] = useState("");

  useEffect(() => {
    if (!visible) return;
    setName("");
    setTopic("");
    setVisibility("public");
    setSelected(new Set());
    setError(null);
    setMemberSearch("");
  }, [visible]);

  const slug = useMemo(() => normalizeTeamChannelKey(name), [name]);
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members;
    return members.filter(
      (m) =>
        m.fullName.toLowerCase().includes(q) ||
        String(m.role).toLowerCase().includes(q),
    );
  }, [members, memberSearch]);

  const toggleMember = (userId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const submit = async () => {
    if (!slug) {
      setError("Enter a channel name");
      return;
    }
    setError(null);
    try {
      await onCreate({
        name: slug,
        title: name.trim() || slug,
        topic: topic.trim() || undefined,
        visibility,
        memberIds: Array.from(selected),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t create channel");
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
          maxHeight: isDesktop ? 580 : undefined,
        },
      ]}
    >
      <View style={styles.header}>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Close"
          style={styles.iconBtn}
        >
          <X size={14} color={Theme.textPrimaryDark} strokeWidth={2.2} />
        </Pressable>
        <View style={styles.headerTextCol}>
          <Text style={styles.headerTitle}>Create a channel</Text>
          <Text style={styles.headerSub} numberOfLines={2}>
            Organize plans with your team — ops, finance, lanes, or any project.
          </Text>
        </View>
        <Pressable
          onPress={() => void submit()}
          disabled={creating || !slug}
          style={[styles.createBtn, (!slug || creating) && styles.createDisabled]}
          accessibilityRole="button"
          accessibilityLabel="Create channel"
        >
          {creating ? (
            <ActivityIndicator color={Theme.textOnDark} size="small" />
          ) : (
            <Text style={styles.createBtnText}>Create</Text>
          )}
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.body}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
        <Text style={styles.label}>Name</Text>
        <View style={styles.nameRow}>
          <View style={styles.hashPlate}>
            <Hash size={12} color={Theme.textPrimaryDark} strokeWidth={2.2} />
          </View>
          <TextInput
            style={styles.nameInput}
            value={name}
            onChangeText={setName}
            placeholder="e.g. plan-tracker"
            placeholderTextColor={Theme.textMutedDemo}
            autoCapitalize="none"
            autoCorrect={false}
            autoFocus={isDesktop}
            maxLength={80}
          />
        </View>
        <Text style={styles.hint}>
          Channel handle {formatChannelHandle(slug || "name")} · lowercase, no
          spaces
        </Text>

        <Text style={styles.label}>Topic</Text>
        <TextInput
          style={styles.topicInput}
          value={topic}
          onChangeText={setTopic}
          placeholder="What is this channel about? (optional)"
          placeholderTextColor={Theme.textMutedDemo}
          maxLength={200}
        />

        <Text style={styles.label}>Visibility</Text>
        <View style={styles.visRow}>
          <Pressable
            style={[
              styles.visCard,
              visibility === "public" && styles.visCardActive,
            ]}
            onPress={() => setVisibility("public")}
          >
            <View
              style={[
                styles.visIcon,
                visibility === "public" && styles.visIconActive,
              ]}
            >
              <Hash
                size={12}
                color={visibility === "public" ? Theme.textOnDark : Theme.textMutedDemo}
                strokeWidth={2.2}
              />
            </View>
            <View style={styles.visTextCol}>
              <Text style={styles.visTitle}>Public</Text>
              <Text style={styles.visSub}>
                Anyone in the workspace can find and join
              </Text>
            </View>
          </Pressable>
          <Pressable
            style={[
              styles.visCard,
              visibility === "private" && styles.visCardActive,
            ]}
            onPress={() => setVisibility("private")}
          >
            <View
              style={[
                styles.visIcon,
                visibility === "private" && styles.visIconActive,
              ]}
            >
              <Lock
                size={12}
                color={visibility === "private" ? Theme.textOnDark : Theme.textMutedDemo}
                strokeWidth={2.2}
              />
            </View>
            <View style={styles.visTextCol}>
              <Text style={styles.visTitle}>Private</Text>
              <Text style={styles.visSub}>
                Invite-only — hidden from Browse
              </Text>
            </View>
          </Pressable>
        </View>
        </View>

        <View style={styles.inviteHeader}>
          <Users size={11} color={Theme.textMutedDemo} strokeWidth={2.2} />
          <Text style={styles.labelInline}>
            Add people{selected.size > 0 ? ` · ${selected.size}` : ""}
          </Text>
        </View>
        <View style={styles.searchRow}>
          <Search size={12} color={Theme.textMutedDemo} strokeWidth={2.2} />
          <TextInput
            style={styles.searchInput}
            value={memberSearch}
            onChangeText={setMemberSearch}
            placeholder="Search teammates"
            placeholderTextColor={Theme.textMutedDemo}
          />
        </View>

        <View style={styles.memberList}>
          {filteredMembers.map((m) => {
            const on = selected.has(m.userId);
            return (
              <Pressable
                key={m.userId}
                style={[styles.memberRow, on && styles.memberRowOn]}
                onPress={() => toggleMember(m.userId)}
              >
                <ChatPartyAvatar identity={memberIdentity(m)} size={28} />
                <View style={styles.memberText}>
                  <Text style={styles.memberName} numberOfLines={1}>
                    {m.fullName}
                  </Text>
                  <Text style={styles.memberRole} numberOfLines={1}>
                    {String(m.role).replace(/_/g, " ")}
                  </Text>
                </View>
                <View style={[styles.check, on && styles.checkOn]}>
                  {on ? <Text style={styles.checkMark}>✓</Text> : null}
                </View>
              </Pressable>
            );
          })}
          {filteredMembers.length === 0 ? (
            <Text style={styles.emptyMembers}>No teammates match</Text>
          ) : null}
        </View>

        {error ? <Text style={styles.error}>{error}</Text> : null}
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
  sheetMobile: {
    flex: 1,
  },
  sheetDesktop: {
    width: "100%",
    maxWidth: 440,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Theme.borderLight,
    backgroundColor: Theme.screenBackground,
  },
  iconBtn: {
    ...partyPageChrome.iconWrap,
    width: 28,
    height: 28,
  },
  headerTextCol: { flex: 1, minWidth: 0, paddingTop: 2 },
  headerTitle: {
    ...partyPageChrome.name,
    fontSize: 13,
    fontWeight: "700",
  },
  headerSub: {
    ...partyPageChrome.hint,
    marginTop: 2,
  },
  createBtn: {
    minWidth: 52,
    height: 26,
    paddingHorizontal: 10,
    borderRadius: 11,
    backgroundColor: Theme.textPrimaryDark,
    alignItems: "center",
    justifyContent: "center",
  },
  createDisabled: { opacity: 0.4 },
  createBtnText: { ...partyPageChrome.ghostBtnText, color: Theme.textOnDark },
  body: { paddingHorizontal: 12, paddingTop: 12, paddingBottom: 24, gap: 8 },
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
  nameRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    borderRadius: 12,
    paddingLeft: 6,
    paddingRight: 10,
    backgroundColor: Theme.surfaceForm,
    minHeight: 32,
  },
  hashPlate: {
    ...partyPageChrome.iconWrap,
    width: 24,
    height: 24,
    borderRadius: 8,
  },
  nameInput: {
    flex: 1,
    fontSize: 12,
    fontWeight: "600",
    fontStyle: "italic",
    color: Theme.textPrimaryDark,
    paddingVertical: 6,
  },
  hint: {
    ...partyPageChrome.hint,
    marginTop: 2,
    marginBottom: 2,
  },
  topicInput: {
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
  visRow: { gap: 6, marginTop: 2 },
  visCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.surfaceForm,
  },
  visCardActive: {
    borderColor: Theme.textPrimaryDark,
    backgroundColor: Theme.screenBackground,
  },
  visIcon: {
    ...partyPageChrome.iconWrap,
    width: 24,
    height: 24,
    borderRadius: 8,
  },
  visIconActive: { backgroundColor: Theme.textPrimaryDark, borderColor: Theme.textPrimaryDark },
  visTextCol: { flex: 1, minWidth: 0 },
  visTitle: partyPageChrome.name,
  visSub: partyPageChrome.hint,
  inviteHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
    marginBottom: 2,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    borderRadius: 12,
    paddingHorizontal: 10,
    backgroundColor: Theme.surfaceForm,
    marginBottom: 6,
    minHeight: 32,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    color: Theme.textPrimaryDark,
    paddingVertical: 6,
  },
  memberList: {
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
  },
  memberRowOn: {
    borderColor: Theme.textPrimaryDark,
    backgroundColor: Theme.surfaceForm,
  },
  memberText: { flex: 1, minWidth: 0 },
  memberName: partyPageChrome.name,
  memberRole: partyPageChrome.hint,
  check: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    alignItems: "center",
    justifyContent: "center",
  },
  checkOn: {
    backgroundColor: Theme.textPrimaryDark,
    borderColor: Theme.textPrimaryDark,
  },
  checkMark: { color: Theme.textOnDark, fontSize: 9, fontWeight: "700" },
  emptyMembers: {
    ...partyPageChrome.hint,
    padding: 12,
    textAlign: "center",
  },
  error: {
    marginTop: 8,
    ...partyPageChrome.hint,
    color: Theme.destructive,
  },
});
