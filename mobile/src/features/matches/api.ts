import { apiRequest } from "@/api/client";
import type { Page } from "@/features/fields/api";
import type { RankStanding } from "@/features/profile/api";
import type { DominantFoot, MatchAgeCategory, MatchOccupancy, PlayerPosition, Sector } from "@/lib/labels";

// US-08: creare meci. US-09: lista meciurilor viitoare. US-10/US-11: înscriere și anulare. US-14: rezultatul.
// US-13: rank-ul mediu al meciului și jucătorii mult peste sau sub medie.

export interface MatchField {
  id: string;
  nume: string;
  adresa: string;
  sector: Sector;
  numarJucatori: number;
}

/** US-14: SCHEDULED până la rezultat, apoi FINISHED („Finalizat”). */
export type MatchStatus = "SCHEDULED" | "FINISHED";
export type MatchTeam = "A" | "B";

export interface MatchResult {
  scoreA: number;
  scoreB: number;
  /** null dacă contul celui care a introdus rezultatul a fost șters. */
  submittedBy: { id: string; name: string | null } | null;
  submittedAt: string;
  /** Ultima corectare a Administratorului; null dacă nu a fost corectat. */
  correctedAt: string | null;
}

export interface Match {
  id: string;
  /** ISO UTC. */
  startsAt: string;
  endsAt: string;
  maxPlayers: number;
  ageCategory: MatchAgeCategory;
  creator: { id: string; name: string | null };
  field: MatchField;
  participantCount: number;
  availablePlaces: number;
  isFull: boolean;
  /** US-13: media rank-urilor participanților (dinainte de meci, dacă s-a jucat); null fără participanți. */
  averageRank: number | null;
  status: MatchStatus;
  result: MatchResult | null;
  /** ISO UTC: de atunci pot introduce rezultatul și participanții, nu doar creatorul. */
  participantsCanSubmitResultFrom: string;
}

/** US-13: afișat ca săgeți în lobby (`RankGapArrow`). */
export type RankGap = "FAR_ABOVE" | "ABOVE" | "BELOW" | "FAR_BELOW";

export interface Participant {
  joinedAt: string;
  /** Echipa din rezultat; null până la introducerea lui. */
  team: MatchTeam | null;
  user: { id: string; name: string | null };
  /**
   * US-13: puncte peste sau sub media meciului: ABOVE/BELOW de la 200 (o săgeată),
   * FAR_ABOVE/FAR_BELOW de la 500 (două săgeți).
   */
  rankGap: RankGap | null;
}

/** Detaliile unui participant, deschise din lista de jucători a meciului. */
export interface ParticipantDetails {
  id: string;
  name: string | null;
  preferredPosition: PlayerPosition | null;
  dominantFoot: DominantFoot | null;
  rank: RankStanding;
  /** Doar pentru creatorul meciului și Administrator; lipsește pentru ceilalți (null = necompletat). */
  phoneNumber?: string | null;
}

export interface EligibleReservation {
  id: string;
  startsAtUtc: string;
  endsAtUtc: string;
  field: MatchField;
}

export interface CreateMatchInput {
  reservationId: string;
  startsAt: string;
  maxPlayers: number;
  ageCategory: MatchAgeCategory;
}

/** US-09: filtrele listei de meciuri; se aplică în API și se pot combina. */
export interface MatchFilters {
  /** Text căutat în numele și adresa terenului. */
  q?: string;
  sector?: Sector | null;
  /** Ziua meciului, `AAAA-LL-ZZ`. */
  date?: string | null;
  ageCategory?: MatchAgeCategory | null;
  occupancy?: MatchOccupancy | null;
}

export const MATCHES_PAGE_SIZE = 20;

export function listMatches(token: string, filters: MatchFilters = {}, page = 1) {
  const params: Record<string, string> = { page: String(page), pageSize: String(MATCHES_PAGE_SIZE) };
  for (const [key, value] of Object.entries(filters)) {
    if (typeof value === "string" && value.trim()) params[key] = value.trim();
  }
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join("&");
  return apiRequest<Page & { matches: Match[] }>(`/api/matches?${query}`, { token });
}

export async function getMatch(token: string, id: string): Promise<Match> {
  const { match } = await apiRequest<{ match: Match }>(`/api/matches/${id}`, { token });
  return match;
}

/** Toți participanții (paginile API-ului, câte 100). */
export async function listParticipants(token: string, matchId: string): Promise<Participant[]> {
  const all: Participant[] = [];
  for (let page = 1; page <= 10; page++) {
    const result = await apiRequest<Page & { participants: Participant[] }>(
      `/api/matches/${matchId}/participants?page=${page}&pageSize=100`,
      { token },
    );
    all.push(...result.participants);
    if (!result.hasMore) break;
  }
  return all;
}

export async function getParticipantDetails(token: string, matchId: string, userId: string): Promise<ParticipantDetails> {
  const { player } = await apiRequest<{ player: ParticipantDetails }>(`/api/matches/${matchId}/participants/${userId}`, { token });
  return player;
}

export async function joinMatch(token: string, matchId: string): Promise<Match> {
  const { match } = await apiRequest<{ match: Match }>(`/api/matches/${matchId}/participants`, {
    method: "POST",
    token,
    body: {},
  });
  return match;
}

export async function cancelMatchParticipation(token: string, matchId: string): Promise<Match> {
  const { match } = await apiRequest<{ match: Match }>(`/api/matches/${matchId}/participants`, {
    method: "DELETE",
    token,
  });
  return match;
}

export function listEligibleReservations(token: string) {
  return apiRequest<Page & { reservations: EligibleReservation[] }>(
    "/api/matches/eligible-reservations?pageSize=100",
    { token },
  );
}

export function createMatch(token: string, input: CreateMatchInput) {
  return apiRequest<{ match: Match; warnings: { code: string; message: string }[] }>("/api/matches", {
    method: "POST",
    token,
    body: input,
  });
}

/** US-14: scorul și împărțirea tuturor participanților în cele două echipe. */
export interface MatchResultInput {
  scoreA: number;
  scoreB: number;
  teamA: string[];
  teamB: string[];
}

/**
 * US-14: meciurile încheiate, cele mai recente primele. `mine`: create sau jucate de mine;
 * `all`: toate (doar în perspectiva Administratorului).
 */
export function listEndedMatches(token: string, scope: "mine" | "all", page = 1) {
  return apiRequest<Page & { matches: Match[] }>(
    `/api/matches/ended?scope=${scope}&page=${page}&pageSize=${MATCHES_PAGE_SIZE}`,
    { token },
  );
}

/** US-14: introducerea rezultatului (creator sau participant); după aceea nu se mai poate schimba. */
export async function submitResult(token: string, matchId: string, input: MatchResultInput): Promise<Match> {
  const { match } = await apiRequest<{ match: Match }>(`/api/matches/${matchId}/result`, {
    method: "POST",
    token,
    body: input,
  });
  return match;
}

/** US-14: corectarea Administratorului (scor și componența echipelor). */
export async function correctResult(token: string, matchId: string, input: MatchResultInput): Promise<Match> {
  const { match } = await apiRequest<{ match: Match }>(`/api/matches/${matchId}/result`, {
    method: "PUT",
    token,
    body: input,
  });
  return match;
}
