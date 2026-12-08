import { Redirect, router, Stack, type Href } from "expo-router";
import { useState, type ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { FilterBar, FilterDropdown } from "@/components/filter-dropdown";
import { PrimaryButton, SecondaryButton } from "@/components/form";
import {
  Badge,
  Card,
  DateBlock,
  EmptyState,
  ErrorState,
  LoadingState,
  Notice,
  ProgressBar,
  Screen,
  uiStyles,
  type Tone,
} from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import {
  canEditChampionship,
  eligibilityFilters,
  joinChampionship,
  leaveChampionship,
  listChampionships,
  type AgeCategory,
  type ChampionshipListItem,
  type EligibilityFilter,
} from "@/features/championships/api";
import { useProfileGate } from "@/features/profile/profile-gate";
import { dateParts, formatDay, todayIso } from "@/lib/datetime";
import { matchCategories, matchCategoryLabel } from "@/lib/labels";
import { errorMessage, useResource } from "@/lib/use-resource";
import { colors } from "@/theme";

// US-19: lista campionatelor. US-20: filtre (categorie, eligibilitate), înscriere și retragere înainte de început.
export default function ChampionshipsListScreen() {
  const session = useSession();
  const { requireProfile } = useProfileGate();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: Tone } | null>(null);
  const [ageCategory, setAgeCategory] = useState<AgeCategory | null>(null);
  const [eligibility, setEligibility] = useState<EligibilityFilter | null>(null);
  // Eligibilitatea contează doar pentru jucători (după perspectiva activă).
  const eligibilityFilter = session?.isPlayer ? eligibility : null;

  const championships = useResource(
    () =>
      session
        ? listChampionships(session.token, { ageCategory, eligibility: eligibilityFilter })
        : Promise.resolve(null),
    [session?.token, ageCategory, eligibilityFilter],
  );

  if (!session) return <Redirect href="/" />;
  const { token } = session;

  async function run(id: string, action: () => Promise<unknown>, success: string) {
    setBusyId(id);
    setNotice(null);
    try {
      await action();
      setNotice({ message: success, tone: "success" });
      await championships.reload();
    } catch (err) {
      setNotice({ message: errorMessage(err), tone: "error" });
    } finally {
      setBusyId(null);
    }
  }

  const list = championships.data?.championships ?? [];
  const canCreate = session.activeRole === "CHAMPIONSHIP_ORGANIZER";
  const hasFilters = Boolean(ageCategory || eligibilityFilter);
  const today = todayIso();

  return (
    <Screen
      onRefresh={championships.reload}
      refreshing={false}
      footer={
        canCreate ? (
          <PrimaryButton
            label="Creează campionat"
            icon="➕"
            onPress={() => requireProfile("crea un campionat", () => router.push("/championships/new" as Href))}
            style={styles.footerButton}
          />
        ) : undefined
      }
    >
      <Stack.Screen options={{ title: "Campionate" }} />

      <FilterBar>
        <FilterDropdown
          label="Categorie"
          options={matchCategories}
          selected={ageCategory}
          onSelect={setAgeCategory}
          allLabel="Toate categoriile"
        />
        {session.isPlayer && (
          <FilterDropdown
            label="Eligibilitate"
            options={eligibilityFilters}
            selected={eligibility}
            onSelect={setEligibility}
            allLabel="Toate"
          />
        )}
      </FilterBar>

      {notice && <Notice message={notice.message} tone={notice.tone} />}

      {championships.loading && !championships.data ? (
        <LoadingState />
      ) : championships.error && !championships.data ? (
        <ErrorState message={championships.error} onRetry={championships.reload} />
      ) : list.length === 0 ? (
        <EmptyState
          icon="🏅"
          title={hasFilters ? "Niciun campionat găsit" : "Încă nu sunt campionate"}
          message={
            hasFilters
              ? "Niciun campionat nu corespunde filtrelor alese. Încearcă să renunți la unele filtre."
              : "Campionatele create de organizatori apar aici."
          }
        />
      ) : (
        <View>
          <Text style={styles.count}>{list.length === 1 ? "1 campionat" : `${list.length} campionate`}</Text>
          {list.map((item) => {
            const canEdit = canEditChampionship(session, item);
            const enrolledCount = item.participantCount;
            // Butoanele și motivul se arată doar în perspectiva de jucător (sau organizator).
            const status = session.isPlayer ? item.eligibility.status : null;
            const isEnrolled = status === "ENROLLED";
            const isFull = enrolledCount >= item.maxParticipants;
            const hasStarted = today >= item.startDate.slice(0, 10);
            const hasEnded = today > item.endDate.slice(0, 10);
            const isBusy = busyId === item.id;

            return (
              <ChampionshipCard
                key={item.id}
                item={item}
                enrolledCount={enrolledCount}
                isEnrolled={isEnrolled}
                isFull={isFull}
                hasStarted={hasStarted}
                hasEnded={hasEnded}
                unavailableReason={status === "UNAVAILABLE" ? item.eligibility.reason?.message ?? null : null}
                actions={
                  <>
                    {isEnrolled && !hasStarted && (
                        <SecondaryButton
                          label="Retrage-te"
                          danger
                          loading={isBusy}
                          onPress={() =>
                            requireProfile("te retrage din campionat", () =>
                              run(item.id, () => leaveChampionship(token, item.id), "Te-ai retras din campionat."),
                            )
                          }
                        />
                    )}
                    {status === "AVAILABLE" && (
                        <PrimaryButton
                          label="Participă"
                          icon="✅"
                          loading={isBusy}
                          onPress={() =>
                            requireProfile("te înscrie la campionat", () =>
                              run(item.id, () => joinChampionship(token, item.id), "Te-ai înscris la campionat."),
                            )
                          }
                          style={styles.action}
                        />
                    )}
                    {canEdit && (
                      <SecondaryButton
                        label="Editează"
                        icon="✏️"
                        onPress={() =>
                          requireProfile("modifica un campionat", () =>
                            router.push(`/championships/edit?id=${item.id}` as Href),
                          )
                        }
                      />
                    )}
                  </>
                }
              />
            );
          })}
        </View>
      )}
    </Screen>
  );
}

function ChampionshipCard({
  item,
  enrolledCount,
  isEnrolled,
  isFull,
  hasStarted,
  hasEnded,
  unavailableReason,
  actions,
}: {
  item: ChampionshipListItem;
  enrolledCount: number;
  isEnrolled: boolean;
  isFull: boolean;
  hasStarted: boolean;
  hasEnded: boolean;
  /** Motivul pentru care jucătorul nu poate participa; cardul apare estompat. */
  unavailableReason: string | null;
  actions: ReactNode;
}) {
  const start = item.startDate.slice(0, 10);
  const end = item.endDate.slice(0, 10);
  const free = item.maxParticipants - enrolledCount;

  return (
    <Card highlighted={isEnrolled}>
      <View style={unavailableReason ? styles.unavailable : undefined}>
      <View style={styles.cardRow}>
        <DateBlock {...dateParts(start)} />
        <View style={styles.cardBody}>
          <View style={uiStyles.row}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.name}
            </Text>
          </View>
          <View style={styles.categories}>
            {item.ageCategories.map((c) => (
              <Badge key={c} label={matchCategoryLabel(c)} />
            ))}
          </View>
          <Text style={styles.cardText}>
            📅 {formatDay(start)} – {formatDay(end)}
          </Text>
          {item.organizer && <Text style={styles.cardMuted}>👤 Organizator: {item.organizer.name ?? "—"}</Text>}
        </View>
      </View>

      {(isEnrolled || hasStarted) && (
        <View style={styles.badges}>
          {isEnrolled && <Badge label="Înscris" tone="success" />}
          {hasEnded ? <Badge label="Încheiat" /> : hasStarted && <Badge label="În desfășurare" tone="warning" />}
        </View>
      )}

      <View style={styles.places}>
        <ProgressBar value={enrolledCount} max={item.maxParticipants} tone={isFull ? "error" : "success"} />
        <Text style={[styles.placesText, isFull && { color: colors.error }]}>
          {isFull
            ? "Complet"
            : `${free} ${free === 1 ? "loc liber" : "locuri libere"} · ${enrolledCount}/${item.maxParticipants}`}
        </Text>
      </View>

      <Text style={styles.sectionLabel}>🏆 Premii</Text>
      <Text style={styles.cardText}>{item.prizes}</Text>
      <Text style={styles.sectionLabel}>📜 Regulament</Text>
      <Text style={styles.cardText}>{item.rules}</Text>
      </View>

      {actions}

      {unavailableReason && (
        <View style={styles.reasonBox}>
          <Text style={styles.reasonTitle}>Nu poți participa la acest campionat</Text>
          <Text style={styles.reasonText}>{unavailableReason}</Text>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  count: { fontSize: 14, fontWeight: "700", color: colors.textMuted, marginBottom: 10 },
  cardRow: { flexDirection: "row", gap: 14 },
  cardBody: { flex: 1, gap: 4 },
  cardTitle: { flex: 1, fontSize: 17, fontWeight: "700", color: colors.text },
  cardText: { fontSize: 15, color: colors.text, lineHeight: 21 },
  cardMuted: { fontSize: 14, color: colors.textMuted },
  badges: { flexDirection: "row", gap: 8, marginTop: 12 },
  categories: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  places: { marginTop: 12, gap: 6 },
  placesText: { fontSize: 13, fontWeight: "700", color: colors.primaryPressed },
  sectionLabel: { fontSize: 14, fontWeight: "700", color: colors.text, marginTop: 14, marginBottom: 2 },
  action: { marginTop: 16 },
  unavailable: { opacity: 0.45 },
  reasonBox: {
    marginTop: 14,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "#FEE2E2",
    borderWidth: 1,
    borderColor: colors.error,
  },
  reasonTitle: { fontSize: 14, fontWeight: "700", color: colors.error },
  reasonText: { fontSize: 14, color: colors.error, marginTop: 2, lineHeight: 20 },
  footerButton: { marginTop: 8 },
});
