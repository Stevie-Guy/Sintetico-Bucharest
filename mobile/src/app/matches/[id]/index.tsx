import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { ApiError } from "@/api/client";
import { PrimaryButton, SecondaryButton } from "@/components/form";
import {
  Avatar,
  Badge,
  Card,
  Divider,
  EmptyState,
  ErrorState,
  InfoRow,
  ListItem,
  LoadingState,
  Notice,
  ProgressBar,
  Screen,
  SectionTitle,
  Title,
} from "@/components/ui";
import { useProfileGate } from "@/features/profile/profile-gate";
import { useSession } from "@/features/auth/use-session";
import { CONVERSATION_DAYS } from "@/features/chat/api";
import { cancelMatchParticipation, getMatch, joinMatch, listParticipants, type Match, type Participant } from "@/features/matches/api";
import { JoinUnavailableButton } from "@/features/matches/join-unavailable-button";
import { RankGapArrow } from "@/features/matches/rank-gap-arrow";
import { awaitsResult, resultAction, teamLabel } from "@/features/matches/result";
import { dayOf, formatDateTime, formatDay, formatTime, relativeDay } from "@/lib/datetime";
import { countLabel, matchCategoryLabel, sectorLabel } from "@/lib/labels";
import { errorMessage, useResource } from "@/lib/use-resource";
import { colors, radius, shadow } from "@/theme";

// US-08/US-10/US-11: detaliile meciului, lista participanților, înscrierea și anularea ei. US-14: rezultatul.
// US-13: rank-ul mediu al meciului și săgețile pentru jucătorii mult peste sau sub medie
// (punctele fiecăruia nu se afișează în listă; se văd apăsând pe jucător, în `players/[userId]`).
export default function MatchScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const { requireProfile } = useProfileGate();
  const [joining, setJoining] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [confirmingCancellation, setConfirmingCancellation] = useState(false);
  const [result, setResult] = useState<{ text: string; tone: "success" | "error"; needsProfile?: boolean } | null>(null);

  const data = useResource(async () => {
    if (!session) return null;
    const [match, participants] = await Promise.all([
      getMatch(session.token, id),
      listParticipants(session.token, id),
    ]);
    return { match, participants };
  }, [session?.token, id]);

  if (!session) return <Redirect href="/" />;

  const match = data.data?.match;
  const participants = data.data?.participants ?? [];
  const joined = participants.some((p) => p.user.id === session.user.id);
  const started = match ? new Date(match.startsAt) <= new Date() : false;
  // Până la aprobarea rezervării, meciul îl vede doar creatorul (și administratorii), iar înscrierile sunt închise.
  const approved = match?.reservationStatus === "APPROVED";
  const action = match && approved
    ? resultAction(match, { id: session.user.id, activeRole: session.activeRole, isParticipant: joined })
    : { kind: "none" as const };

  async function handleJoin() {
    if (!session) return;
    setJoining(true);
    setResult(null);
    try {
      await joinMatch(session.token, id);
      setResult({ text: "Te-ai înscris la meci.", tone: "success" });
      data.reload();
    } catch (err) {
      const needsProfile = err instanceof ApiError && err.code === "DATE_OF_BIRTH_REQUIRED";
      setResult({ text: errorMessage(err), tone: "error", needsProfile });
      data.reload();
    } finally {
      setJoining(false);
    }
  }

  async function handleCancelParticipation() {
    if (!session) return;
    setCancelling(true);
    setResult(null);
    try {
      await cancelMatchParticipation(session.token, id);
      setConfirmingCancellation(false);
      setResult({ text: "Ți-ai anulat înscrierea. Locul a fost eliberat.", tone: "success" });
      await data.reload();
    } catch (err) {
      setConfirmingCancellation(false);
      setResult({ text: errorMessage(err), tone: "error" });
      await data.reload();
    } finally {
      setCancelling(false);
    }
  }

  // US-18: conversația se șterge la 5 zile după meci; după aceea butonul dispare.
  const hasConversation =
    match && session.isPlayer && joined && Date.now() < new Date(match.endsAt).getTime() + CONVERSATION_DAYS * 86_400_000;

  const openResult = () => router.push({ pathname: "/matches/[id]/result", params: { id } });

  // Acțiunea stă jos, fixată, ca să se vadă fără derulare.
  let footer = null;
  if (match && !approved) {
    footer = (
      <FooterStatus
        text={match.reservationStatus === "REJECTED" ? "Rezervarea a fost respinsă; meciul nu se joacă." : "⏳ Înscrierile se deschid după aprobarea rezervării."}
      />
    );
  } else if (match && action.kind === "submit") {
    footer = (
      <PrimaryButton
        label="Introdu rezultatul"
        icon="📝"
        onPress={() => requireProfile("introduce rezultatul", openResult)}
        style={styles.footerButton}
      />
    );
  } else if (match && action.kind === "correct") {
    footer = <SecondaryButton label="Corectează rezultatul" icon="✏️" onPress={openResult} style={styles.footerButton} />;
  } else if (match && action.kind === "wait") {
    footer = (
      <FooterStatus
        text={`Organizatorul are prioritate la introducerea rezultatului. Îl poți introduce și tu din ${relativeDay(dayOf(action.until)).toLowerCase()}, de la ${formatTime(action.until)}.`}
      />
    );
  } else if (match && match.status === "FINISHED" && session.isPlayer) {
    footer = <FooterStatus text="🏁 Meci finalizat" />;
  } else if (match && session.isPlayer) {
    footer = joined ? (
      started ? (
        <FooterStatus text="✅ Ești înscris la acest meci" tone="success" />
      ) : (
        <SecondaryButton
          label="Anulează înscrierea"
          icon="↩️"
          danger
          onPress={() => requireProfile("anula înscrierea la meci", () => setConfirmingCancellation(true))}
          style={styles.footerButton}
        />
      )
    ) : match.joinBlock && match.joinBlock.code !== "DATE_OF_BIRTH_REQUIRED" ? (
      // Fără data nașterii, butonul rămâne activ: la apăsare trimite la completarea profilului.
      <JoinUnavailableButton reason={match.joinBlock.message} style={styles.footerButton} />
    ) : (
      <PrimaryButton label="Înscrie-te la meci" icon="⚽" onPress={() => requireProfile("te înscrie la meci", handleJoin)} loading={joining} style={styles.footerButton} />
    );
  }

  return (
    <Screen onRefresh={data.reload} refreshing={false} footer={footer}>
      <Stack.Screen options={{ title: "Meci" }} />
      <Modal
        visible={confirmingCancellation}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!cancelling) setConfirmingCancellation(false);
        }}
      >
        <View style={styles.cancelBackdrop}>
          <View style={styles.cancelCard} accessibilityRole="alert">
            <Text style={styles.cancelTitle}>Anulezi înscrierea?</Text>
            <Text style={styles.cancelMessage}>Locul tău va fi eliberat imediat pentru alt jucător și nu vei mai avea acces la conversația meciului.</Text>
            <PrimaryButton
              label="Păstrează înscrierea"
              onPress={() => setConfirmingCancellation(false)}
              disabled={cancelling}
              style={styles.cancelButton}
            />
            <SecondaryButton
              label="Da, anulează înscrierea"
              onPress={handleCancelParticipation}
              loading={cancelling}
              danger
              style={styles.cancelButton}
            />
          </View>
        </View>
      </Modal>
      {data.loading && !data.data ? (
        <LoadingState />
      ) : data.error && !data.data ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : match ? (
        <View>
          <View style={styles.titleRow}>
            {match.ageCategories.map((c) => (
              <Badge key={c} label={matchCategoryLabel(c)} tone="success" />
            ))}
            {!approved ? (
              <Badge
                label={match.reservationStatus === "REJECTED" ? "Rezervare respinsă" : "Așteaptă aprobarea"}
                tone={match.reservationStatus === "REJECTED" ? "error" : "warning"}
              />
            ) : match.status === "FINISHED" ? (
              <Badge label="Finalizat" />
            ) : awaitsResult(match) ? (
              <Badge label="Așteaptă rezultatul" tone="warning" />
            ) : null}
          </View>
          <Title>{match.field.nume}</Title>
          {match.reservationStatus === "PENDING" && (
            <Notice
              message="Cererea de rezervare a ajuns la administratorul terenului. După aprobare, meciul apare în listă și vă puteți înscrie."
              tone="warning"
            />
          )}

          {match.result && <ResultCard match={match} />}

          <Card>
            <InfoRow
              icon="🕒"
              label="Când"
              value={`${formatDay(dayOf(match.startsAt))}\n${formatTime(match.startsAt)}–${formatTime(match.endsAt)}`}
            />
            <Divider />
            <InfoRow icon="📍" label="Unde" value={`${match.field.adresa}, ${sectorLabel(match.field.sector)}`} />
            <Divider />
            <InfoRow
              icon="📊"
              label={match.status === "FINISHED" ? "Punctajul mediu al meciului (înainte de meci)" : "Punctajul mediu al meciului"}
              value={match.averageRank === null ? "indisponibil" : countLabel(match.averageRank, "punct", "puncte")}
            />
          </Card>

          {hasConversation && (
            <ListItem
              icon="💬"
              title="Conversația meciului"
              subtitle="Vorbește cu jucătorii înscriși"
              onPress={() => router.push({ pathname: "/matches/[id]/chat", params: { id } })}
            />
          )}

          {!started && (
            <Card>
              <View style={styles.placesHeader}>
                <Text style={styles.placesTitle}>Locuri</Text>
                <Text style={[styles.placesCount, match.isFull && { color: colors.error }]}>
                  {match.participantCount} / {match.maxPlayers}
                </Text>
              </View>
              <ProgressBar value={match.participantCount} max={match.maxPlayers} tone={match.isFull ? "error" : "success"} />
              <Text style={styles.placesHint}>
                {match.isFull
                  ? "Meciul este complet."
                  : `Mai ${match.availablePlaces === 1 ? "este 1 loc liber" : `sunt ${match.availablePlaces} locuri libere`}.`}
              </Text>
            </Card>
          )}

          {action.kind === "notEnded" && started && (
            <Notice message={`Rezultatul se poate introduce după ora de final (${formatTime(match.endsAt)}).`} />
          )}

          {session.isPlayer && (
            <View>
              <Notice message={result?.text ?? null} tone={result?.tone} />
              {result?.needsProfile && (
                <SecondaryButton label="Completează profilul" icon="👤" onPress={() => router.push("/account")} />
              )}
            </View>
          )}

          {match.result ? (
            (["A", "B"] as const).map((team) => (
              <ParticipantList
                key={team}
                title={`${teamLabel[team]} (${participants.filter((p) => p.team === team).length})`}
                participants={participants.filter((p) => p.team === team)}
                meId={session.user.id}
                creatorId={match.creator.id}
                matchId={id}
              />
            ))
          ) : participants.length === 0 ? (
            <View>
              <SectionTitle>Participanți (0)</SectionTitle>
              <EmptyState icon="👥" message={started ? "Nu s-a înscris nimeni la acest meci." : approved ? "Încă nu s-a înscris nimeni. Fii primul!" : "Înscrierile nu sunt deschise."} />
            </View>
          ) : (
            <ParticipantList
              title={`Participanți (${participants.length})`}
              participants={participants}
              meId={session.user.id}
              creatorId={match.creator.id}
              matchId={id}
            />
          )}
        </View>
      ) : null}
    </Screen>
  );
}

/** US-14: scorul final, cu cine l-a introdus și eventuala corectare a Administratorului. */
function ResultCard({ match }: { match: Match }) {
  const r = match.result;
  if (!r) return null;
  return (
    <Card>
      <Text style={styles.resultLabel}>Rezultat final</Text>
      <View style={styles.scoreRow}>
        <Text style={styles.scoreTeam}>{teamLabel.A}</Text>
        <Text style={styles.score}>
          {r.scoreA} – {r.scoreB}
        </Text>
        <Text style={styles.scoreTeam}>{teamLabel.B}</Text>
      </View>
      <Text style={styles.resultMeta}>
        Introdus de {r.submittedBy?.name ?? "un jucător"} · {formatDateTime(r.submittedAt)}
      </Text>
      {r.correctedAt && <Text style={styles.resultMeta}>Corectat de un administrator · {formatDateTime(r.correctedAt)}</Text>}
    </Card>
  );
}

function ParticipantList({
  title,
  participants,
  meId,
  creatorId,
  matchId,
}: {
  title: string;
  participants: Participant[];
  meId: string;
  /** Creatorul meciului apare în listă cu „Organizator” sub nume. */
  creatorId: string;
  matchId: string;
}) {
  return (
    <View>
      <SectionTitle>{title}</SectionTitle>
      {participants.length > 0 && (
        <Card>
          {participants.map((p, i) => {
            const me = p.user.id === meId;
            return (
              <View key={p.user.id}>
                {i > 0 && <Divider />}
                <View style={styles.participant}>
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => router.push({ pathname: "/matches/[id]/players/[userId]", params: { id: matchId, userId: p.user.id } })}
                    style={({ pressed }) => [styles.participantMain, pressed && styles.participantPressed]}
                  >
                    <Avatar name={p.user.name} size={36} highlighted={me} />
                    <View style={styles.participantInfo}>
                      <Text style={styles.participantName} numberOfLines={1}>
                        {p.user.name ?? "Jucător fără nume"}
                      </Text>
                      {p.user.id === creatorId && <Text style={styles.participantRole}>Organizator</Text>}
                    </View>
                  </Pressable>
                  {p.rankGap && <RankGapArrow gap={p.rankGap} />}
                  {me && <Badge label="Tu" tone="success" />}
                  <Text style={styles.chevron}>›</Text>
                </View>
              </View>
            );
          })}
        </Card>
      )}
    </View>
  );
}

function FooterStatus({ text, tone }: { text: string; tone?: "success" }) {
  return (
    <View style={styles.status}>
      <Text style={[styles.statusText, tone === "success" && { color: colors.primaryPressed }]}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  titleRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4, marginBottom: 6 },
  placesHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 },
  placesTitle: { fontSize: 16, fontWeight: "700", color: colors.text },
  placesCount: { fontSize: 20, fontWeight: "800", color: colors.primaryPressed },
  placesHint: { fontSize: 14, color: colors.textMuted, marginTop: 8 },
  resultLabel: { fontSize: 13, fontWeight: "700", color: colors.textMuted, textTransform: "uppercase", textAlign: "center" },
  scoreRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12, marginVertical: 8 },
  scoreTeam: { flex: 1, fontSize: 15, fontWeight: "700", color: colors.text, textAlign: "center" },
  score: { fontSize: 34, fontWeight: "800", color: colors.primaryPressed },
  resultMeta: { fontSize: 13, color: colors.textMuted, textAlign: "center", marginTop: 2 },
  participant: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  participantMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  participantPressed: { opacity: 0.6 },
  chevron: { fontSize: 24, color: colors.disabled, marginLeft: 2, marginTop: -2 },
  participantInfo: { flex: 1 },
  participantName: { fontSize: 16, color: colors.text, fontWeight: "500" },
  participantRole: { fontSize: 13, color: colors.textMuted, marginTop: 1 },
  status: { minHeight: 54, justifyContent: "center", alignItems: "center", marginTop: 8 },
  statusText: { fontSize: 15, fontWeight: "700", color: colors.textMuted, textAlign: "center" },
  footerButton: { marginTop: 8 },
  cancelBackdrop: {
    flex: 1,
    backgroundColor: "rgba(17,24,39,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  cancelCard: {
    width: "100%",
    maxWidth: 400,
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    padding: 24,
    ...shadow,
  },
  cancelTitle: { fontSize: 20, fontWeight: "800", color: colors.text, textAlign: "center" },
  cancelMessage: { fontSize: 15, color: colors.textMuted, textAlign: "center", marginTop: 10, lineHeight: 21 },
  cancelButton: { alignSelf: "stretch" },
});
