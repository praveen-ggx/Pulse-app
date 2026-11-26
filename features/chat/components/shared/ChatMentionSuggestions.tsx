/**
 * Mention / tag suggestion list shown directly above a chat composer.
 * Rendered inline (not absolutely positioned) so it is never clipped on Android
 * and grows upward from the composer like Slack / WhatsApp.
 */
import Theme from "@/constants/Theme";
import {
  CHAT_ACCENT,
  CHAT_SURFACE,
  CHAT_TEXT_MUTED,
  CHAT_TEXT_PRIMARY,
  CHAT_TEXT_SECONDARY,
} from "@/features/chat/chatTheme";
import { ChatPartyAvatar } from "@/features/chat/components/ChatPartyAvatar";
import type {
  ChatMentionCandidate,
  ChatMentionTrigger,
} from "@/features/chat/utils/chatMentions.util";
import type { ResolvedPartyAvatarIdentity } from "@/lib/entityIdentity";
import { Megaphone, Truck } from "lucide-react-native";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

function HighlightedLabel({ label, query }: { label: string; query: string }) {
  const q = query.trim().replace(/[.\-]/g, " ").toLowerCase();
  const idx = q ? label.toLowerCase().indexOf(q) : -1;
  if (idx < 0) {
    return (
      <Text style={s.label} numberOfLines={1}>
        {label}
      </Text>
    );
  }
  return (
    <Text style={s.label} numberOfLines={1}>
      {label.slice(0, idx)}
      <Text style={s.labelMatch}>{label.slice(idx, idx + q.length)}</Text>
      {label.slice(idx + q.length)}
    </Text>
  );
}

function CandidateIcon({ c }: { c: ChatMentionCandidate }) {
  if (c.broadcast) {
    return (
      <View style={[s.iconBox, { backgroundColor: Theme.accentGoldMuted }]}>
        <Megaphone size={14} color={Theme.textPrimaryDark} strokeWidth={2.2} />
      </View>
    );
  }
  if (c.trigger === "#") {
    return (
      <View style={[s.iconBox, { backgroundColor: Theme.brandBlueSoft }]}>
        <Truck size={14} color={CHAT_ACCENT} strokeWidth={2.2} />
      </View>
    );
  }
  const identity: ResolvedPartyAvatarIdentity =
    (c.avatar as ResolvedPartyAvatarIdentity | undefined) ?? {
      displayName: c.label,
      entityType: "client",
    };
  return <ChatPartyAvatar identity={identity} size={28} />;
}

export function ChatMentionSuggestions({
  items,
  activeIndex,
  trigger,
  query,
  onSelect,
  onHover,
  variant = "mobile",
}: {
  items: ChatMentionCandidate[];
  activeIndex: number;
  trigger: ChatMentionTrigger;
  query: string;
  onSelect: (c: ChatMentionCandidate) => void;
  onHover?: (index: number) => void;
  variant?: "mobile" | "desktop";
}) {
  const desktop = variant === "desktop";
  const heading = trigger === "#" ? "Tag a trip" : "Mention someone";

  return (
    <View
      style={[s.wrap, desktop && s.wrapDesktop]}
      accessibilityRole="menu"
      accessibilityLabel={heading}
    >
      <View style={s.head}>
        <Text style={s.heading}>{heading}</Text>
        {desktop && items.length > 0 ? (
          <Text style={s.hint}>↑↓ navigate · ↵ / Tab select · Esc close</Text>
        ) : null}
      </View>
      {items.length === 0 ? (
        <Text style={s.empty}>
          {query
            ? `No ${trigger === "#" ? "trips" : "people"} match “${query}”`
            : trigger === "#"
              ? "No recent trips"
              : "No one to mention here"}
        </Text>
      ) : (
        items.map((c, i) => {
          const active = i === activeIndex;
          return (
            <Pressable
              key={`${c.trigger}${c.id}`}
              onPress={() => onSelect(c)}
              {...(Platform.OS === "web" ? { onHoverIn: () => onHover?.(i) } : {})}
              style={({ pressed }) => [s.row, (active || pressed) && s.rowActive]}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: active }}
              accessibilityLabel={`${c.trigger}${c.label}`}
            >
              <CandidateIcon c={c} />
              <View style={s.textCol}>
                <View style={s.titleRow}>
                  <HighlightedLabel
                    label={c.broadcast ? `@${c.label}` : c.label}
                    query={query}
                  />
                  {c.inThread && !c.broadcast ? <View style={s.presenceDot} /> : null}
                </View>
                {c.subtitle ? (
                  <Text style={s.subtitle} numberOfLines={1}>
                    {c.subtitle}
                  </Text>
                ) : null}
              </View>
              {active && desktop ? <Text style={s.enterKey}>↵</Text> : null}
            </Pressable>
          );
        })
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    marginHorizontal: 8,
    marginBottom: 6,
    paddingVertical: 6,
    borderRadius: 14,
    backgroundColor: CHAT_SURFACE,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.surfaceBorder,
    ...(Platform.OS === "web"
      ? ({ boxShadow: "0 8px 28px rgba(15, 23, 42, 0.14)" } as object)
      : {
          shadowColor: Theme.shadowSlate,
          shadowOpacity: 0.12,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 4 },
          elevation: 8,
        }),
  },
  wrapDesktop: { marginHorizontal: 16, maxWidth: 440 },
  head: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingBottom: 4,
    gap: 8,
  },
  heading: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    color: CHAT_TEXT_MUTED,
  },
  hint: { fontSize: 10, color: CHAT_TEXT_MUTED },
  empty: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 12,
    color: CHAT_TEXT_MUTED,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginHorizontal: 4,
    borderRadius: 10,
  },
  rowActive: { backgroundColor: Theme.brandBlueMist },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  textCol: { flex: 1, minWidth: 0 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  label: {
    flexShrink: 1,
    fontSize: 14,
    fontWeight: "600",
    color: CHAT_TEXT_PRIMARY,
  },
  labelMatch: { fontWeight: "800", color: CHAT_ACCENT },
  presenceDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: Theme.positive,
  },
  subtitle: { fontSize: 11.5, color: CHAT_TEXT_SECONDARY, marginTop: 1 },
  enterKey: { fontSize: 12, fontWeight: "700", color: CHAT_TEXT_MUTED },
});
