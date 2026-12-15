import { Redirect, router, Stack, type Href } from "expo-router";
import { useRef, useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, Text, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { formStyles, SecondaryButton } from "@/components/form";
import { Badge, ChipRow, EmptyState, ErrorState, LoadingState, ListItem, Screen, Title } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import { listLeaderboard, type LeaderboardPage, type LeaderboardPlayer } from "@/features/rank/api";
import { PlayerPreview } from "@/features/rank/player-preview";
import { errorMessage, useResource } from "@/lib/use-resource";
import { matchCategories, type MatchAgeCategory } from "@/lib/labels";
import { colors } from "@/theme";

export default function LeaderboardScreen() {
  const session = useSession();
  const [ageCategory, setAgeCategory] = useState<MatchAgeCategory | null>(null);
  const [extra, setExtra] = useState<Pick<LeaderboardPage, "players" | "page" | "hasMore"> | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const loadingMoreRef = useRef(false);

  const first = useResource(async () => {
    setExtra(null);
    setMoreError(null);
    return session ? listLeaderboard(session.token, ageCategory) : null;
  }, [session?.token, ageCategory]);

  if (!session) return <Redirect href="/" />;

  const players = [...(first.data?.players ?? []), ...(extra?.players ?? [])];
  const hasMore = extra ? extra.hasMore : (first.data?.hasMore ?? false);

  async function loadMore() {
    if (!session || !hasMore || loadingMoreRef.current) return;
    loadingMoreRef.current = true;
    const nextPage = (extra?.page ?? 1) + 1;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const result = await listLeaderboard(session.token, ageCategory, nextPage);
      setExtra({ players: [...(extra?.players ?? []), ...result.players], page: result.page, hasMore: result.hasMore });
    } catch (error) {
      setMoreError(errorMessage(error));
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  }

  function handleScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    const distanceToEnd =
      nativeEvent.contentSize.height - nativeEvent.layoutMeasurement.height - nativeEvent.contentOffset.y;
    if (!first.loading && !first.error && !moreError && hasMore && distanceToEnd < 280) void loadMore();
  }

  return (
    <Screen onRefresh={first.reload} onScroll={handleScroll} scrollEventThrottle={300}>
      <Stack.Screen options={{ title: "Clasament" }} />
      <Title
        subtitle={
          Platform.OS === "web"
            ? "Jucătorii sunt ordonați după puncte. Treci cu mouse-ul peste un jucător pentru detalii, apasă ca să-i deschizi profilul."
            : "Jucătorii sunt ordonați după puncte. Ține apăsat pe un jucător pentru detalii, atinge ca să-i deschizi profilul."
        }
      >
        Clasament
      </Title>

      <Text style={[formStyles.label, styles.filterLabel]}>Categoria de vârstă</Text>
      <ChipRow
        options={matchCategories}
        selected={ageCategory}
        onSelect={setAgeCategory}
        allLabel="Global"
        scroll
      />

      {first.loading && !first.data ? (
        <LoadingState />
      ) : first.error ? (
        <ErrorState message={first.error} onRetry={first.reload} />
      ) : players.length === 0 ? (
        <EmptyState
          icon="🏆"
          message={ageCategory ? "Nu există jucători în această categorie." : "Nu există încă jucători în clasament."}
        />
      ) : (
        players.map((player) => (
          <LeaderboardRow key={player.id} player={player} showGlobalPosition={ageCategory !== null} isMe={player.id === session.user.id} />
        ))
      )}

      {moreError ? <ErrorState message={moreError} onRetry={loadMore} /> : null}
      {hasMore && !first.error ? (
        <SecondaryButton label="Încarcă mai multe" onPress={loadMore} loading={loadingMore} />
      ) : null}
    </Screen>
  );
}

/**
 * Rândul unui jucător: un clic sau o atingere îi deschide profilul. Detaliile apar într-un card:
 * pe web la hover, pe telefon la apăsare lungă (într-o fereastră care se închide atingând în afara ei).
 */
function LeaderboardRow({
  player,
  showGlobalPosition,
  isMe,
}: {
  player: LeaderboardPlayer;
  showGlobalPosition: boolean;
  isMe: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const openProfile = () => router.push(`/players/${player.id}` as Href);

  return (
    // Rândul peste care e mouse-ul stă deasupra celorlalte, ca să nu-i fie acoperit cardul.
    <View style={[styles.row, hovered && styles.rowHovered]}>
      <ListItem
        icon={player.position <= 3 ? "🏆" : "⚽"}
        title={player.name ?? "Jucător fără nume"}
        subtitle={`${player.points} puncte${showGlobalPosition ? ` · Loc global ${player.globalPosition}` : ""}`}
        right={<Badge label={`Locul ${player.position}`} />}
        highlighted={isMe}
        onPress={openProfile}
        onLongPress={() => setPreviewOpen(true)}
        onHoverIn={() => setHovered(true)}
        onHoverOut={() => setHovered(false)}
      />
      {hovered && Platform.OS === "web" && (
        <View style={styles.popover} pointerEvents="none">
          <PlayerPreview player={player} isMe={isMe} />
        </View>
      )}
      <Modal visible={previewOpen} transparent animationType="fade" onRequestClose={() => setPreviewOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setPreviewOpen(false)} accessibilityLabel="Închide detaliile">
          <View style={styles.modalCard}>
            <PlayerPreview player={player} isMe={isMe} />
            <SecondaryButton
              label="Vezi profilul"
              onPress={() => {
                setPreviewOpen(false);
                openProfile();
              }}
            />
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  filterLabel: { marginTop: 0, color: colors.text },
  row: { position: "relative", zIndex: 0 },
  rowHovered: { zIndex: 10 },
  popover: { position: "absolute", top: "100%", left: 56, right: 0, marginTop: -6, maxWidth: 360 },
  backdrop: { flex: 1, backgroundColor: "rgba(15, 23, 42, 0.45)", justifyContent: "center", padding: 24 },
  modalCard: { width: "100%", maxWidth: 400, alignSelf: "center" },
});
