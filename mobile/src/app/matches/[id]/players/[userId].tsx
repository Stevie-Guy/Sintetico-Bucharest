import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { Avatar, Card, Divider, ErrorState, InfoRow, LoadingState, Screen } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import { getMatch, getParticipantDetails } from "@/features/matches/api";
import { countLabel, footLabel, positionLabel } from "@/lib/labels";
import { useResource } from "@/lib/use-resource";
import { colors } from "@/theme";

// Detaliile unui participant, deschise din lista de jucători a meciului. Numele, poziția preferată,
// piciorul dominant și rank-ul le vede oricine. Telefonul îl văd doar creatorul meciului și Administratorul,
// în perspectiva lui: API-ul îl trimite Administratorului indiferent de perspectivă, deci decizia e aici, după `activeRole`.
export default function MatchPlayerScreen() {
  const { id, userId } = useLocalSearchParams<{ id: string; userId: string }>();
  const session = useSession();

  const data = useResource(async () => {
    if (!session) return null;
    const [match, player] = await Promise.all([
      getMatch(session.token, id),
      getParticipantDetails(session.token, id, userId),
    ]);
    return { match, player };
  }, [session?.token, id, userId]);

  if (!session) return <Redirect href="/" />;

  const match = data.data?.match;
  const player = data.data?.player;
  const showPhone =
    !!match && player?.phoneNumber !== undefined &&
    (session.activeRole === "ADMIN" || match.creator.id === session.user.id);

  return (
    <Screen onRefresh={data.reload} refreshing={false}>
      <Stack.Screen options={{ title: "Jucător" }} />
      {data.loading && !data.data ? (
        <LoadingState />
      ) : data.error && !data.data ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : player ? (
        <View>
          <View style={styles.header}>
            <Avatar name={player.name} size={72} highlighted={player.id === session.user.id} />
            <Text style={styles.name}>{player.name ?? "Jucător fără nume"}</Text>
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
            {showPhone && (
              <>
                <Divider />
                <InfoRow icon="📞" label="Telefon" value={player.phoneNumber ?? "necompletat"} />
              </>
            )}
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
