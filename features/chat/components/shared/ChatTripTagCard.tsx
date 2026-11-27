import Theme from "@/constants/Theme";
import { partyPageChrome } from "@/features/party/components/partyProfilePageChrome";
import type { ChatTripTagParsed } from "@/features/chat/utils/chatTripTag.util";
import { ArrowRight } from "lucide-react-native";
import { StyleSheet, Text, View } from "react-native";

export function ChatTripTagCard({ tag }: { tag: ChatTripTagParsed }) {
  return (
    <View style={styles.card}>
      <Text style={styles.kicker}>Trip</Text>
      <Text style={styles.ref} numberOfLines={1}>
        #{tag.label}
      </Text>
      {tag.party ? (
        <Text style={styles.party} numberOfLines={1}>
          {tag.party}
        </Text>
      ) : null}
      {tag.origin || tag.destination ? (
        <View style={styles.route}>
          <Text style={styles.city} numberOfLines={2}>
            {tag.origin || "—"}
          </Text>
          <View style={styles.arrow}>
            <ArrowRight size={11} color={Theme.brandBlueInk} strokeWidth={2.2} />
          </View>
          <Text style={[styles.city, styles.cityEnd]} numberOfLines={2}>
            {tag.destination || "—"}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignSelf: "stretch",
    maxWidth: 420,
    marginTop: 2,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Theme.borderLight,
    backgroundColor: Theme.brandBlueMist,
    gap: 3,
  },
  kicker: {
    ...partyPageChrome.label,
  },
  ref: {
    ...partyPageChrome.value,
    color: Theme.brandBlueInk,
    letterSpacing: -0.2,
  },
  party: {
    ...partyPageChrome.name,
  },
  route: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: 2,
  },
  city: {
    ...partyPageChrome.hint,
    flex: 1,
    minWidth: 0,
    color: Theme.textSecondary,
    fontStyle: "italic",
  },
  cityEnd: {
    textAlign: "right",
  },
  arrow: {
    width: 16,
    height: 16,
    marginTop: 1,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
});
