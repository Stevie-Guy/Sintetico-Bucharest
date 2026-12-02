import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { FormError, PrimaryButton } from "@/components/form";
import { Avatar, Card, Divider, ErrorState, Hint, LoadingState, Notice, Screen, SectionTitle, Title } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import {
  correctResult,
  getMatch,
  listParticipants,
  submitResult,
  type MatchTeam,
} from "@/features/matches/api";
import { resultAction, teamLabel } from "@/features/matches/result";
import { useProfileGate } from "@/features/profile/profile-gate";
import { dayOf, formatTime, relativeDay } from "@/lib/datetime";
import { errorMessage, useResource } from "@/lib/use-resource";
import { colors, radius } from "@/theme";

/** Aceeași limită ca în API (`MAX_SCORE`). */
const MAX_SCORE = 99;
const TEAMS = ["A", "B"] as const;

// US-14: introducerea rezultatului (creator sau participant) și corectarea lui (perspectiva Administrator).
// Rezultatul are scorul și împărțirea tuturor participanților în Echipa A și Echipa B.
export default function MatchResultScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const { requireProfile } = useProfileGate();
  const [scores, setScores] = useState({ A: 0, B: 0 });
  const [teams, setTeams] = useState<Record<string, MatchTeam>>({});
  const [initialized, setInitialized] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const data = useResource(async () => {
    if (!session) return null;
    const [match, participants] = await Promise.all([getMatch(session.token, id), listParticipants(session.token, id)]);
    return { match, participants };
  }, [session?.token, id]);

  // La corectare, formularul pornește de la rezultatul salvat; la introducere, gol.
  useEffect(() => {
    if (!data.data || initialized) return;
    const { match, participants } = data.data;
    if (match.result) setScores({ A: match.result.scoreA, B: match.result.scoreB });
    const saved: Record<string, MatchTeam> = {};
    for (const p of participants) if (p.team) saved[p.user.id] = p.team;
    setTeams(saved);
    setInitialized(true);
  }, [data.data, initialized]);

  if (!session) return <Redirect href="/" />;

  const match = data.data?.match;
  const participants = data.data?.participants ?? [];
  const joined = participants.some((p) => p.user.id === session.user.id);
  const action = match
    ? resultAction(match, { id: session.user.id, activeRole: session.activeRole, isParticipant: joined })
    : null;
  const correcting = action?.kind === "correct";

  const count = (team: MatchTeam) => participants.filter((p) => teams[p.user.id] === team).length;
  const unassigned = participants.filter((p) => !teams[p.user.id]).length;
  const problem =
    participants.length < 2
      ? "Rezultatul se poate introduce doar pentru un meci cu cel puțin 2 participanți."
      : unassigned > 0
        ? `Alege echipa pentru toți participanții (${unassigned === 1 ? "a rămas 1 jucător" : `au rămas ${unassigned} jucători`}).`
        : count("A") === 0 || count("B") === 0
          ? "Fiecare echipă trebuie să aibă cel puțin un jucător."
          : null;

  async function save() {
    if (!session || problem) return;
    setSaving(true);
    setError(null);
    const input = {
      scoreA: scores.A,
      scoreB: scores.B,
      teamA: participants.filter((p) => teams[p.user.id] === "A").map((p) => p.user.id),
      teamB: participants.filter((p) => teams[p.user.id] === "B").map((p) => p.user.id),
    };
    try {
      await (correcting ? correctResult : submitResult)(session.token, id, input);
      router.back();
    } catch (err) {
      setError(errorMessage(err));
      setSaving(false);
    }
  }

  const canEdit = action?.kind === "submit" || action?.kind === "correct";
  const footer = match && canEdit ? (
    <PrimaryButton
      label={correcting ? "Salvează corectura" : "Trimite rezultatul"}
      icon={correcting ? "💾" : "🏁"}
      onPress={() => (correcting ? save() : requireProfile("introduce rezultatul", save))}
      disabled={Boolean(problem)}
      loading={saving}
      style={styles.footerButton}
    />
  ) : undefined;

  return (
    <Screen footer={footer}>
      <Stack.Screen options={{ title: correcting ? "Corectează rezultatul" : "Introdu rezultatul" }} />
      {data.loading && !data.data ? (
        <LoadingState />
      ) : data.error && !data.data ? (
        <ErrorState message={data.error} onRetry={data.reload} />
      ) : match && action ? (
        <View>
          <Title subtitle={`${relativeDay(dayOf(match.startsAt))}, ${formatTime(match.startsAt)}–${formatTime(match.endsAt)}`}>
            {match.field.nume}
          </Title>

          {!canEdit ? (
            <Notice
              message={
                action.kind === "wait"
                  ? `Organizatorul are prioritate. Poți introduce rezultatul din ${relativeDay(dayOf(action.until)).toLowerCase()}, de la ${formatTime(action.until)}.`
                  : action.kind === "notEnded"
                    ? "Rezultatul se poate introduce doar după ora de final a meciului."
                    : match.status === "FINISHED"
                      ? "Rezultatul a fost deja introdus. Doar un administrator îl mai poate corecta."
                      : "Doar organizatorul meciului sau un participant poate introduce rezultatul."
              }
              tone="warning"
            />
          ) : (
            <View>
              <Notice
                message={
                  correcting
                    ? "Corectura înlocuiește scorul și echipele salvate."
                    : "Verifică scorul și echipele înainte de trimitere: după aceea rezultatul nu mai poate fi schimbat (doar un administrator îl poate corecta)."
                }
                tone="warning"
              />

              <SectionTitle>Scor</SectionTitle>
              <Card>
                <View style={styles.scoreRow}>
                  {TEAMS.map((team, i) => (
                    <View key={team} style={styles.scoreSide}>
                      {i === 1 && <Text style={styles.scoreDash}>–</Text>}
                      <ScoreStepper
                        label={teamLabel[team]}
                        value={scores[team]}
                        onChange={(value) => setScores((s) => ({ ...s, [team]: value }))}
                      />
                    </View>
                  ))}
                </View>
              </Card>

              <SectionTitle>Echipe</SectionTitle>
              <Hint>
                {`Alege echipa fiecărui participant. ${teamLabel.A}: ${count("A")} · ${teamLabel.B}: ${count("B")}`}
              </Hint>
              <Card>
                {participants.map((p, i) => (
                  <View key={p.user.id}>
                    {i > 0 && <Divider />}
                    <View style={styles.player}>
                      <Avatar name={p.user.name} size={36} highlighted={p.user.id === session.user.id} />
                      <Text style={styles.playerName} numberOfLines={1}>
                        {p.user.name ?? "Jucător fără nume"}
                      </Text>
                      <View style={styles.teamToggle} accessibilityRole="radiogroup">
                        {TEAMS.map((team) => {
                          const active = teams[p.user.id] === team;
                          return (
                            <Pressable
                              key={team}
                              onPress={() => setTeams((t) => ({ ...t, [p.user.id]: team }))}
                              accessibilityRole="radio"
                              accessibilityState={{ checked: active }}
                              accessibilityLabel={`${p.user.name ?? "Jucător"}: ${teamLabel[team]}`}
                              style={[styles.teamOption, active && styles.teamOptionActive]}
                            >
                              <Text style={[styles.teamOptionText, active && styles.teamOptionTextActive]}>{team}</Text>
                            </Pressable>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                ))}
              </Card>

              {problem && <Notice message={problem} />}
              <FormError message={error} />
            </View>
          )}
        </View>
      ) : null}
    </Screen>
  );
}

function ScoreStepper({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <View style={styles.stepper}>
      <Text style={styles.stepperLabel}>{label}</Text>
      <View style={styles.stepperRow}>
        <StepButton symbol="−" label={`Scade scorul pentru ${label}`} disabled={value <= 0} onPress={() => onChange(value - 1)} />
        <Text style={styles.stepperValue} accessibilityLabel={`${label}: ${value}`}>
          {value}
        </Text>
        <StepButton symbol="+" label={`Crește scorul pentru ${label}`} disabled={value >= MAX_SCORE} onPress={() => onChange(value + 1)} />
      </View>
    </View>
  );
}

function StepButton({ symbol, label, disabled, onPress }: { symbol: string; label: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      style={({ pressed }) => [styles.stepButton, pressed && styles.stepButtonPressed, disabled && styles.stepButtonDisabled]}
    >
      <Text style={[styles.stepButtonText, disabled && { color: colors.disabled }]}>{symbol}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  scoreRow: { flexDirection: "row", alignItems: "center" },
  scoreSide: { flex: 1, flexDirection: "row", alignItems: "center" },
  scoreDash: { fontSize: 28, fontWeight: "800", color: colors.textMuted, marginTop: 22 },
  stepper: { flex: 1, alignItems: "center", gap: 8 },
  stepperLabel: { fontSize: 14, fontWeight: "700", color: colors.textMuted },
  stepperRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  stepperValue: { minWidth: 44, textAlign: "center", fontSize: 34, fontWeight: "800", color: colors.text },
  stepButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.primaryLight,
  },
  stepButtonPressed: { opacity: 0.7 },
  stepButtonDisabled: { backgroundColor: colors.surface },
  stepButtonText: { fontSize: 22, fontWeight: "800", color: colors.primaryPressed, lineHeight: 24 },
  player: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 },
  playerName: { flex: 1, fontSize: 16, color: colors.text, fontWeight: "500" },
  teamToggle: { flexDirection: "row", gap: 6 },
  teamOption: {
    width: 44,
    height: 36,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.background,
  },
  teamOptionActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  teamOptionText: { fontSize: 15, fontWeight: "800", color: colors.text },
  teamOptionTextActive: { color: "#FFFFFF" },
  footerButton: { marginTop: 8 },
});
