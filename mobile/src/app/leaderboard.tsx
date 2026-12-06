import { Redirect, Stack } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { formStyles, SecondaryButton } from "@/components/form";
import { Badge, ChipRow, EmptyState, ErrorState, LoadingState, ListItem, Screen, Title } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import { listLeaderboard, type LeaderboardPage, type LeaderboardPlayer } from "@/features/rank/api";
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
      <Title subtitle="Jucătorii sunt ordonați după puncte.">Clasament</Title>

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
          <LeaderboardRow key={player.id} player={player} showGlobalPosition={ageCategory !== null} />
        ))
      )}

      {moreError ? <ErrorState message={moreError} onRetry={loadMore} /> : null}
      {hasMore && !first.error ? (
        <SecondaryButton label="Încarcă mai multe" onPress={loadMore} loading={loadingMore} />
      ) : null}
    </Screen>
  );
}

function LeaderboardRow({ player, showGlobalPosition }: { player: LeaderboardPlayer; showGlobalPosition: boolean }) {
  return (
    <ListItem
      icon={player.position <= 3 ? "🏆" : "⚽"}
      title={player.name ?? "Jucător fără nume"}
      subtitle={`${player.points} puncte${showGlobalPosition ? ` · Loc global ${player.globalPosition}` : ""}`}
      right={<Badge label={`Locul ${player.position}`} />}
    />
  );
}

const styles = StyleSheet.create({
  filterLabel: { marginTop: 0, color: colors.text },
});
