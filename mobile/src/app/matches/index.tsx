import { Redirect, router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { FilterBar, FilterDateDropdown, FilterDropdown } from "@/components/filter-dropdown";
import { PrimaryButton, SecondaryButton } from "@/components/form";
import {
  Badge,
  Card,
  DateBlock,
  EmptyState,
  ErrorState,
  LoadingState,
  ProgressBar,
  Screen,
  Segmented,
  uiStyles,
} from "@/components/ui";
import { useProfileGate } from "@/features/profile/profile-gate";
import { useSession } from "@/features/auth/use-session";
import { listEndedMatches, listMatches, type Match, type MatchFilters } from "@/features/matches/api";
import { awaitsResult } from "@/features/matches/result";
import { getProfile } from "@/features/profile/api";
import { dateParts, dayOf, formatTime, relativeDay } from "@/lib/datetime";
import {
  matchCategories,
  matchCategoriesLabel,
  matchOccupancies,
  profileCategoryToMatch,
  sectorLabel,
  sectors,
  type MatchAgeCategory,
  type MatchOccupancy,
  type Sector,
} from "@/lib/labels";
import { errorMessage, useResource } from "@/lib/use-resource";
import { colors, radius } from "@/theme";

/** Căutarea pornește după o scurtă pauză de tastare, nu la fiecare literă. */
const SEARCH_DELAY_MS = 400;

type Tab = "upcoming" | "ended";
const tabs = [
  { value: "upcoming", label: "Viitoare" },
  { value: "ended", label: "Încheiate" },
] as const;

// US-09: meciurile viitoare, cu căutare și filtre combinabile, aplicate în API.
// US-14: „Încheiate” arată meciurile terminate, cu rezultatul lor sau ca „așteaptă rezultatul”.
export default function MatchesScreen() {
  const session = useSession();
  const { requireProfile } = useProfileGate();
  const [tab, setTab] = useState<Tab>("upcoming");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<MatchAgeCategory | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [sector, setSector] = useState<Sector | null>(null);
  const [occupancy, setOccupancy] = useState<MatchOccupancy | null>(null);
  const [categoryPreset, setCategoryPreset] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setQuery(search.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [search]);

  const filters: MatchFilters = { q: query, sector, date: day, ageCategory: category, occupancy };
  const matches = useResource(
    () => (session ? listMatches(session.token, filters) : Promise.resolve(null)),
    [session?.token, query, sector, day, category, occupancy],
  );

  // Jucătorul vede meciurile lui încheiate; Administratorul (în perspectiva lui) pe toate, ca să le poată corecta.
  const endedScope = session?.activeRole === "ADMIN" ? "all" : session?.isPlayer ? "mine" : null;
  const ended = useResource(
    () => (session && endedScope && tab === "ended" ? listEndedMatches(session.token, endedScope) : Promise.resolve(null)),
    [session?.token, endedScope, tab],
  );

  // Pentru jucători, filtrul de categorie pornește de la categoria lor din profil.
  useEffect(() => {
    if (!session?.isPlayer || categoryPreset) return;
    setCategoryPreset(true);
    getProfile(session.token)
      .then((p) => {
        const c = p.ageCategory ? profileCategoryToMatch[p.ageCategory] : undefined;
        if (c) setCategory(c);
      })
      .catch(() => {});
  }, [session?.isPlayer, session?.token, categoryPreset]);

  if (!session) return <Redirect href="/" />;

  const list = matches.data?.matches ?? [];
  const hasFilters = Boolean(query || category || day || sector || occupancy);

  function clearSearch() {
    setSearch("");
    setQuery("");
  }

  function resetFilters() {
    clearSearch();
    setCategory(null);
    setDay(null);
    setSector(null);
    setOccupancy(null);
  }

  const showEnded = tab === "ended" && endedScope !== null;
  const active = showEnded ? ended : matches;

  async function loadMore() {
    if (!session || !active.data || loadingMore) return;
    const current = active.data;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const next = showEnded && endedScope
        ? await listEndedMatches(session.token, endedScope, current.page + 1)
        : await listMatches(session.token, filters, current.page + 1);
      active.setData({ ...next, matches: [...current.matches, ...next.matches] });
    } catch (err) {
      setMoreError(errorMessage(err));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Screen
      onRefresh={active.reload}
      refreshing={false}
      footer={
        session.isPlayer ? (
          <PrimaryButton label="Creează meci" icon="➕" onPress={() => requireProfile("crea un meci", () => router.push("/fields"))} style={styles.footerButton} />
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: "Meciuri" }} />

      {endedScope && (
        <View style={styles.tabs}>
          <Segmented
            options={tabs}
            selected={tab}
            onSelect={(value) => {
              setTab(value);
              setMoreError(null);
            }}
          />
        </View>
      )}

      {showEnded ? (
        ended.loading && !ended.data ? (
          <LoadingState />
        ) : ended.error && !ended.data ? (
          <ErrorState message={ended.error} onRetry={ended.reload} />
        ) : (ended.data?.matches.length ?? 0) === 0 ? (
          <EmptyState
            icon="🏁"
            title="Niciun meci încheiat"
            message={
              endedScope === "all"
                ? "Încă nu s-a terminat niciun meci."
                : "Aici apar meciurile terminate pe care le-ai creat sau la care ai jucat."
            }
          />
        ) : (
          <View style={styles.list}>
            {ended.data?.matches.map((m) => (
              <MatchCard key={m.id} match={m} />
            ))}
            {moreError && <Text style={styles.moreError}>{moreError}</Text>}
            {ended.data?.hasMore && (
              <SecondaryButton label="Încarcă mai multe" onPress={loadMore} loading={loadingMore} />
            )}
          </View>
        )
      ) : (
        <View>
          <View style={styles.searchBox}>
            <Text style={styles.searchIcon}>🔍</Text>
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder="Caută după teren sau adresă"
              placeholderTextColor={colors.disabled}
              style={styles.searchInput}
              returnKeyType="search"
              onSubmitEditing={() => setQuery(search.trim())}
              autoCorrect={false}
              maxLength={100}
              accessibilityLabel="Caută meciuri după teren sau adresă"
            />
            {search.length > 0 && (
              <Pressable onPress={clearSearch} accessibilityRole="button" accessibilityLabel="Șterge căutarea" hitSlop={8}>
                <Text style={styles.searchClear}>✕</Text>
              </Pressable>
            )}
          </View>

          <FilterBar>
            <FilterDropdown label="Categorie" options={matchCategories} selected={category} onSelect={setCategory} allLabel="Toate categoriile" />
            <FilterDateDropdown label="Zi" selected={day} onSelect={setDay} allLabel="Oricând" />
            <FilterDropdown label="Locație" options={sectors} selected={sector} onSelect={setSector} allLabel="Toate sectoarele" />
            <FilterDropdown label="Locuri" options={matchOccupancies} selected={occupancy} onSelect={setOccupancy} allLabel="Oricâte" />
          </FilterBar>

          {matches.loading && !matches.data ? (
            <LoadingState />
          ) : matches.error ? (
            <ErrorState message={matches.error} onRetry={matches.reload} />
          ) : list.length === 0 ? (
            <EmptyState
              icon="⚽"
              title={hasFilters ? "Niciun meci găsit" : "Încă nu sunt meciuri"}
              message={
                hasFilters
                  ? "Niciun meci nu corespunde căutării și filtrelor alese. Încearcă să renunți la unele filtre."
                  : "Nu există meciuri viitoare."
              }
              action={hasFilters ? <SecondaryButton label="Șterge filtrele" onPress={resetFilters} /> : undefined}
            />
          ) : (
            <View style={styles.list}>
              <View style={uiStyles.row}>
                <Text style={styles.count}>
                  {matches.data?.hasMore
                    ? `Primele ${list.length} meciuri`
                    : list.length === 1
                      ? "1 meci"
                      : `${list.length} meciuri`}
                </Text>
                {hasFilters && (
                  <Pressable onPress={resetFilters} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.reset}>Șterge filtrele</Text>
                  </Pressable>
                )}
              </View>
              {list.map((m) => (
                <MatchCard key={m.id} match={m} />
              ))}
              {moreError && <Text style={styles.moreError}>{moreError}</Text>}
              {matches.data?.hasMore && (
                <SecondaryButton label="Încarcă mai multe" onPress={loadMore} loading={loadingMore} />
              )}
            </View>
          )}
        </View>
      )}
    </Screen>
  );
}

function MatchCard({ match: m }: { match: Match }) {
  const day = dayOf(m.startsAt);
  return (
    <Card onPress={() => router.push({ pathname: "/matches/[id]", params: { id: m.id } })}>
      <View style={styles.cardRow}>
        <DateBlock {...dateParts(day)} />
        <View style={styles.cardBody}>
          <View style={uiStyles.row}>
            <Text style={styles.cardTitle} numberOfLines={1}>
              {m.field.nume}
            </Text>
            <Badge label={matchCategoriesLabel(m.ageCategories)} />
          </View>
          <Text style={styles.cardTime}>
            🕒 {relativeDay(day)}, {formatTime(m.startsAt)}–{formatTime(m.endsAt)}
          </Text>
          <Text style={styles.cardMuted} numberOfLines={1}>
            📍 {sectorLabel(m.field.sector)} · {m.field.adresa}
          </Text>
        </View>
      </View>
      {m.result ? (
        <View style={styles.resultRow}>
          <Badge label="Finalizat" />
          <Text style={styles.resultScore}>
            Echipa A {m.result.scoreA} – {m.result.scoreB} Echipa B
          </Text>
        </View>
      ) : awaitsResult(m) ? (
        <View style={styles.resultRow}>
          <Badge label="Așteaptă rezultatul" tone="warning" />
          <Text style={styles.cardMuted}>{m.participantCount === 1 ? "1 participant" : `${m.participantCount} participanți`}</Text>
        </View>
      ) : (
        <View style={styles.places}>
          <ProgressBar value={m.participantCount} max={m.maxPlayers} tone={m.isFull ? "error" : "success"} />
          <Text style={[styles.placesText, m.isFull && { color: colors.error }]}>
            {m.isFull
              ? "Complet"
              : `${m.availablePlaces} ${m.availablePlaces === 1 ? "loc liber" : "locuri libere"} · ${m.participantCount}/${m.maxPlayers}`}
          </Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
  },
  searchIcon: { fontSize: 16 },
  searchInput: { flex: 1, fontSize: 16, color: colors.text, paddingVertical: 10 },
  searchClear: { fontSize: 16, fontWeight: "700", color: colors.textMuted, paddingHorizontal: 4 },
  list: { marginTop: 20, gap: 0 },
  count: { fontSize: 14, fontWeight: "700", color: colors.textMuted, marginBottom: 10 },
  reset: { fontSize: 14, fontWeight: "700", color: colors.primary, marginBottom: 10 },
  moreError: { fontSize: 14, color: colors.error, textAlign: "center", marginBottom: 8 },
  cardRow: { flexDirection: "row", gap: 14 },
  cardBody: { flex: 1, gap: 4 },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: "700", color: colors.text },
  cardTime: { fontSize: 15, color: colors.text },
  cardMuted: { fontSize: 14, color: colors.textMuted },
  places: { marginTop: 12, gap: 6 },
  placesText: { fontSize: 13, fontWeight: "700", color: colors.primaryPressed },
  footerButton: { marginTop: 8 },
  tabs: { marginBottom: 12 },
  resultRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 12 },
  resultScore: { flex: 1, fontSize: 15, fontWeight: "800", color: colors.text },
});
