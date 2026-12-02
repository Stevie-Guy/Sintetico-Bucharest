import type { UserRole } from "@/features/auth/api";
import type { Match } from "./api";

/**
 * US-14: ce poate face utilizatorul cu rezultatul unui meci, după perspectiva activă (`activeRole`).
 * Aceleași reguli le verifică și backend-ul; aici doar se aleg butonul și mesajele.
 *
 * - `submit`: poate introduce rezultatul acum;
 * - `wait`: e participant, dar creatorul are prioritate până la `until`;
 * - `notEnded`: meciul nu s-a terminat încă;
 * - `correct`: perspectiva Administrator, la un meci FINISHED;
 * - `none`: nimic de făcut.
 */
export type ResultAction =
  | { kind: "submit" }
  | { kind: "wait"; until: string }
  | { kind: "notEnded" }
  | { kind: "correct" }
  | { kind: "none" };

export function resultAction(
  match: Match,
  user: { id: string; activeRole: UserRole; isParticipant: boolean },
  now = new Date(),
): ResultAction {
  if (match.status === "FINISHED") return user.activeRole === "ADMIN" ? { kind: "correct" } : { kind: "none" };
  const isPlayer = user.activeRole === "PLAYER" || user.activeRole === "CHAMPIONSHIP_ORGANIZER";
  const isCreator = match.creator.id === user.id;
  if (!isPlayer || (!isCreator && !user.isParticipant)) return { kind: "none" };
  if (now < new Date(match.endsAt)) return { kind: "notEnded" };
  if (isCreator || now >= new Date(match.participantsCanSubmitResultFrom)) return { kind: "submit" };
  return { kind: "wait", until: match.participantsCanSubmitResultFrom };
}

/** Meciul s-a terminat, dar nu are încă rezultat. */
export function awaitsResult(match: Match, now = new Date()): boolean {
  return match.status === "SCHEDULED" && new Date(match.endsAt) <= now;
}

export const teamLabel = { A: "Echipa A", B: "Echipa B" } as const;
