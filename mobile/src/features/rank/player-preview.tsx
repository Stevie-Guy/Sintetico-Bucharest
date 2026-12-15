import { StyleSheet, Text, View } from "react-native";
import { Avatar, Badge } from "@/components/ui";
import { countLabel, footLabel, matchCategoryLabel, positionLabel } from "@/lib/labels";
import { colors, radius, shadow } from "@/theme";
import type { LeaderboardPlayer } from "./api";

/**
 * US-17: cardul cu detaliile unui jucător din clasament. Pe web apare la hover, pe telefon la apăsare lungă;
 * conține doar date publice (fără contact sau data nașterii).
 */
export function PlayerPreview({ player, isMe }: { player: LeaderboardPlayer; isMe?: boolean }) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <Avatar name={player.name} size={44} highlighted={isMe} />
        <View style={styles.flex}>
          <Text style={styles.name} numberOfLines={1}>
            {player.name ?? "Jucător fără nume"}
          </Text>
          <Text style={styles.points}>
            Locul {player.globalPosition} · {countLabel(player.points, "punct", "puncte")}
          </Text>
        </View>
      </View>
      <View style={styles.badges}>
        {player.ageCategory && <Badge label={matchCategoryLabel(player.ageCategory)} tone="success" />}
        {player.preferredPosition && <Badge label={`🎯 ${positionLabel(player.preferredPosition)}`} />}
        {player.dominantFoot && <Badge label={`🦶 ${footLabel(player.dominantFoot)}`} />}
      </View>
      {!player.ageCategory && !player.preferredPosition && !player.dominantFoot && (
        <Text style={styles.muted}>Jucătorul nu și-a completat încă detaliile din profil.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 14,
    gap: 10,
    ...shadow,
  },
  header: { flexDirection: "row", alignItems: "center", gap: 12 },
  flex: { flex: 1 },
  name: { fontSize: 17, fontWeight: "800", color: colors.text },
  points: { fontSize: 14, color: colors.textMuted, marginTop: 2 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  muted: { fontSize: 13, color: colors.textMuted },
});
