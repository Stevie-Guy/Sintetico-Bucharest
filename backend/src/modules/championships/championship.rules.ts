import type { MatchAgeCategory, UserRole } from "../../generated/prisma/enums";
import { hasRole } from "../auth/roles";
import { matchCategoryFromBirth, matchCategoryLabel } from "../matches/match.rules";

/**
 * US-20: dacă un utilizator poate participa la un campionat și, dacă nu, de ce.
 * Funcție pură, fără bază de date: o folosesc lista (filtrul de eligibilitate și motivul afișat)
 * și înscrierea (aceleași reguli, aceleași mesaje).
 *
 * - ENROLLED:    e deja înscris (se poate retrage până la început);
 * - AVAILABLE:   se poate înscrie acum;
 * - UNAVAILABLE: nu se poate înscrie; `reason` spune de ce. Motivele se verifică în ordinea de mai jos,
 *                iar primul găsit e cel afișat.
 */
export type EligibilityStatus = "ENROLLED" | "AVAILABLE" | "UNAVAILABLE";
export type IneligibilityCode =
  | "NOT_A_PLAYER"
  | "ENDED"
  | "ALREADY_STARTED"
  | "DATE_OF_BIRTH_REQUIRED"
  | "AGE_CATEGORY_MISMATCH"
  | "FULL";

export interface Eligibility {
  status: EligibilityStatus;
  reason?: { code: IneligibilityCode; message: string };
}

export interface EligibilityInput {
  championship: { ageCategories: MatchAgeCategory[]; startDate: Date; endDate: Date; maxParticipants: number };
  participantCount: number;
  viewer: { role: UserRole; dateOfBirth: Date | null; isEnrolled: boolean };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Campionatul a început din ziua de start (data e salvată ca miezul nopții UTC, ca la înscriere). */
export function hasChampionshipStarted(startDate: Date, now = new Date()): boolean {
  return now >= startDate;
}

/** Campionatul s-a încheiat după ultima lui zi. */
export function hasChampionshipEnded(endDate: Date, now = new Date()): boolean {
  return now.getTime() >= endDate.getTime() + DAY_MS;
}

function unavailable(code: IneligibilityCode, message: string): Eligibility {
  return { status: "UNAVAILABLE", reason: { code, message } };
}

export function championshipEligibility(input: EligibilityInput, now = new Date()): Eligibility {
  const { championship, participantCount, viewer } = input;

  // Organizatorul și Administratorul au și drepturile unui jucător (hasRole).
  if (!hasRole(viewer.role, ["PLAYER"])) {
    return unavailable("NOT_A_PLAYER", "Doar jucătorii pot participa la campionate.");
  }
  if (viewer.isEnrolled) return { status: "ENROLLED" };
  if (hasChampionshipEnded(championship.endDate, now)) {
    return unavailable("ENDED", "Campionatul s-a încheiat.");
  }
  if (hasChampionshipStarted(championship.startDate, now)) {
    return unavailable("ALREADY_STARTED", "Campionatul a început deja.");
  }
  if (!viewer.dateOfBirth) {
    return unavailable("DATE_OF_BIRTH_REQUIRED", "Completează data nașterii în profil.");
  }
  const category = matchCategoryFromBirth(viewer.dateOfBirth, now);
  if (!championship.ageCategories.includes(category)) {
    const allowed = championship.ageCategories.map(matchCategoryLabel).join(", ");
    return unavailable(
      "AGE_CATEGORY_MISMATCH",
      `Categoria ta de vârstă (${matchCategoryLabel(category)}) nu poate participa. ` +
        (championship.ageCategories.length === 1 ? `Categoria campionatului: ${allowed}.` : `Categoriile campionatului: ${allowed}.`),
    );
  }
  if (participantCount >= championship.maxParticipants) {
    return unavailable("FULL", "Nu mai sunt locuri libere.");
  }
  return { status: "AVAILABLE" };
}
