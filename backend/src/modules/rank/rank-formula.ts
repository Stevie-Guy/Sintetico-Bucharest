/**
 * US-12, US-13, US-15: formula rank-ului. Modul pur, fără bază de date, acoperit de teste unitare.
 *
 * Rank-ul unui jucător este un număr de puncte (pornește de la `INITIAL_RANK`). După fiecare meci,
 * jucătorul câștigă sau pierde puncte în funcție de rank-ul lui (R) față de rank-ul mediu al meciului (R_med),
 * calculat din rank-urile tuturor participanților, din ambele echipe.
 *
 * Formula (de tip Elo, cu media meciului ca adversar):
 *
 *   E = 1 / (1 + 10^((R_med − R) / RANK_SCALE))      șansa „așteptată” de victorie, între 0 și 1
 *   victorie:   +RANK_K × (1 − E)
 *   înfrângere: −RANK_K × E
 *   egal:        RANK_K × (0,5 − E)
 *
 * - Cu R = R_med, E = 0,5: victoria aduce +30, înfrângerea −30, egalul 0 (unitatea de referință).
 * - Cu R < R_med, E < 0,5: la victorie câștigă mai mult, la înfrângere pierde mai puțin.
 * - Cu R > R_med, E > 0,5: la victorie câștigă mai puțin, la înfrângere pierde mai mult.
 * - Variația la victorie și înfrângere e între `MIN_RANK_CHANGE` și `MAX_RANK_CHANGE` puncte (în valoare absolută);
 *   la egal e cel mult `MAX_RANK_CHANGE`, iar jucătorul se apropie puțin de medie.
 * - Rank-ul nu poate deveni negativ: pierderea e limitată la punctele pe care jucătorul le are
 *   (un cont nou, cu 0 puncte, nu pierde nimic la înfrângere).
 *
 * Exemple (R_med = 1000): R = 800 → victorie +46, înfrângere −14; R = 1200 → victorie +14, înfrângere −46.
 */

export const INITIAL_RANK = 0;
/** Variația maximă teoretică; la egalitate cu media, jumătate din ea (30). */
export const RANK_K = 60;
/** La câte puncte peste medie șansa așteptată de victorie ajunge la 10:1. */
export const RANK_SCALE = 400;
export const MIN_RANK_CHANGE = 5;
export const MAX_RANK_CHANGE = 55;
/** US-13: de la ce diferență față de media meciului un jucător este semnalat în lobby (o săgeată). */
export const RANK_GAP_THRESHOLD = 200;
/** US-13: de la ce diferență semnalul devine dublu (două săgeți). */
export const RANK_FAR_GAP_THRESHOLD = 500;

export type MatchOutcome = "WIN" | "DRAW" | "LOSS";
export type RankGap = "FAR_ABOVE" | "ABOVE" | "BELOW" | "FAR_BELOW";

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

/** Șansa așteptată de victorie a unui jucător cu rank-ul `rank` într-un meci cu media `average`. */
export function expectedScore(rank: number, average: number): number {
  return 1 / (1 + 10 ** ((average - rank) / RANK_SCALE));
}

/** Variația de rank (puncte întregi, pozitive sau negative) pentru un jucător, după rezultatul lui. */
export function rankChange(rank: number, average: number, outcome: MatchOutcome): number {
  const expected = expectedScore(rank, average);
  let change: number;
  if (outcome === "WIN") change = clamp(RANK_K * (1 - expected), MIN_RANK_CHANGE, MAX_RANK_CHANGE);
  else if (outcome === "LOSS") change = -clamp(RANK_K * expected, MIN_RANK_CHANGE, MAX_RANK_CHANGE);
  else change = clamp(RANK_K * (0.5 - expected), -MAX_RANK_CHANGE, MAX_RANK_CHANGE);
  // Rank-ul nu poate deveni negativ. `|| 0` transformă un eventual −0 în 0.
  return Math.max(Math.round(change), -rank) || 0;
}

/** US-13: rank-ul mediu al meciului; `null` dacă nu e niciun participant („indisponibil”). */
export function matchAverage(ranks: readonly number[]): number | null {
  if (ranks.length === 0) return null;
  return ranks.reduce((sum, rank) => sum + rank, 0) / ranks.length;
}

/**
 * US-13: semnalul din lobby: rank cu cel puțin `RANK_GAP_THRESHOLD` puncte peste sau sub medie (o săgeată),
 * respectiv cu cel puțin `RANK_FAR_GAP_THRESHOLD` (două săgeți).
 */
export function rankGap(rank: number, average: number | null): RankGap | null {
  if (average === null) return null;
  const difference = rank - average;
  if (difference >= RANK_FAR_GAP_THRESHOLD) return "FAR_ABOVE";
  if (difference >= RANK_GAP_THRESHOLD) return "ABOVE";
  if (difference <= -RANK_FAR_GAP_THRESHOLD) return "FAR_BELOW";
  if (difference <= -RANK_GAP_THRESHOLD) return "BELOW";
  return null;
}

/** Rezultatul unei echipe după scor. */
export function teamOutcome(team: "A" | "B", scoreA: number, scoreB: number): MatchOutcome {
  if (scoreA === scoreB) return "DRAW";
  return (scoreA > scoreB) === (team === "A") ? "WIN" : "LOSS";
}

/**
 * US-15: variațiile tuturor participanților după un meci. Media se calculează din rank-urile tuturor
 * participanților, înainte de meci; fiecare primește variația după rezultatul echipei lui.
 */
export function matchRankChanges(
  participants: readonly { userId: string; rank: number; team: "A" | "B" }[],
  scoreA: number,
  scoreB: number,
): Map<string, number> {
  const average = matchAverage(participants.map((p) => p.rank));
  const changes = new Map<string, number>();
  if (average === null) return changes;
  for (const p of participants) changes.set(p.userId, rankChange(p.rank, average, teamOutcome(p.team, scoreA, scoreB)));
  return changes;
}
