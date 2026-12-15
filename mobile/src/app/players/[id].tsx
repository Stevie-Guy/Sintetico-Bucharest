import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { Avatar, Badge, Card, Divider, ErrorState, InfoRow, LoadingState, Screen } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import { getPlayerProfile } from "@/features/rank/api";
import { countLabel, footLabel, matchCategoryLabel, positionLabel } from "@/lib/labels";
import { useResource } from "@/lib/use-resource";
import { colors } from "@/theme";

// US-17: profilul public al unui jucător, deschis din clasament. Doar date publice: fără telefon, email
// sau data nașterii (categoria de vârstă e calculată de server).
export default function PlayerProfileScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const profile = useResource(
    () => (session ? getPlayerProfile(session.token, String(id)) : Promise.resolve(null)),
    [session?.token, id],
  );

  if (!session) return <Redirect href="/" />;
  const player = profile.data;

  return (
    <Screen onRefresh={profile.reload} refreshing={false}>
      <Stack.Screen options={{ title: "Jucător" }} />
      {profile.loading && !player ? (
        <LoadingState />
      ) : profile.error && !player ? (
        <ErrorState message={profile.error} onRetry={profile.reload} />
      ) : player ? (
        <View>
          <View style={styles.header}>
            <Avatar name={player.name} size={72} highlighted={player.id === session.user.id} />
            <Text style={styles.name}>{player.name ?? "Jucător fără nume"}</Text>
            {player.ageCategory && <Badge label={`Categoria ${matchCategoryLabel(player.ageCategory)}`} tone="success" />}
          </View>

          <Card>
            <View style={styles.rankRow}>
              {player.rank.position !== null && <Text style={styles.rankValue}>Rank {player.rank.position}</Text>}
              <Text style={styles.rankPoints}>{countLabel(player.rank.points, "punct", "puncte")}</Text>
            </View>
          </Card>

          <Card>
            <InfoRow
              icon="🎯"
              label="Poziția preferată"
              value={player.preferredPosition ? positionLabel(player.preferredPosition) : "necompletată"}
            />
            <Divider />
            <InfoRow icon="🦶" label="Piciorul dominant" value={player.dominantFoot ? footLabel(player.dominantFoot) : "necompletat"} />
            <Divider />
            <InfoRow icon="⚽" label="Meciuri jucate" value={String(player.matchesPlayed)} />
          </Card>
        </View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { alignItems: "center", gap: 10, marginTop: 8, marginBottom: 12 },
  name: { fontSize: 22, fontWeight: "800", color: colors.text, textAlign: "center" },
  rankRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  rankValue: { fontSize: 24, fontWeight: "800", color: colors.primaryPressed },
  rankPoints: { fontSize: 14, color: colors.text, fontWeight: "600" },
});
