import { apiRequest } from "@/api/client";
import type { UserRole } from "@/features/auth/api";
import { matchCategories, type MatchAgeCategory } from "@/lib/labels";

// Campionatele folosesc aceleași categorii de vârstă ca meciurile (enum-ul `MatchAgeCategory` din API).
export type AgeCategory = MatchAgeCategory;
export const AGE_CATEGORY_OPTIONS = matchCategories;

export interface Championship {
  id: string;
  name: string;
  /** Categoriile de vârstă care se pot înscrie (cel puțin una). */
  ageCategories: AgeCategory[];
  startDate: string;
  endDate: string;
  maxParticipants: number;
  rules: string;
  prizes: string;
  organizerId: string;
  organizer?: {
    id: string;
    name: string | null;
  };
}

/** US-20: dacă utilizatorul poate participa (calculat de server, cu motivul dacă nu poate). */
export type EligibilityStatus = "ENROLLED" | "AVAILABLE" | "UNAVAILABLE";
export interface Eligibility {
  status: EligibilityStatus;
  reason?: { code: string; message: string };
}

/** Un campionat din listă: are și numărul de participanți și eligibilitatea utilizatorului. */
export interface ChampionshipListItem extends Championship {
  participantCount: number;
  eligibility: Eligibility;
}

/** Filtrul de eligibilitate: „Disponibile” include și campionatele la care ești deja înscris. */
export type EligibilityFilter = "AVAILABLE" | "UNAVAILABLE";
export const eligibilityFilters: { value: EligibilityFilter; label: string }[] = [
  { value: "AVAILABLE", label: "Disponibile" },
  { value: "UNAVAILABLE", label: "Indisponibile" },
];

export interface ChampionshipFilters {
  ageCategory: AgeCategory | null;
  eligibility: EligibilityFilter | null;
}

export interface ChampionshipInput {
  name: string;
  /** Categoriile de vârstă care se pot înscrie (cel puțin una). */
  ageCategories: AgeCategory[];
  startDate: string;
  endDate: string;
  maxParticipants: number;
  rules: string;
  prizes: string;
}

/**
 * Cine poate edita un campionat, după perspectiva activă: Administratorul (orice campionat) și
 * organizatorul de campionat (doar pe ale lui). Jucătorul nu editează campionate, doar se înscrie;
 * adminul care a creat un campionat și trece în perspectiva de jucător nu îl mai poate edita.
 */
export function canEditChampionship(
  session: { activeRole: UserRole; user: { id: string } },
  championship: Pick<Championship, "organizerId">,
): boolean {
  if (session.activeRole === "ADMIN") return true;
  return session.activeRole === "CHAMPIONSHIP_ORGANIZER" && championship.organizerId === session.user.id;
}

export function listChampionships(token: string, filters: ChampionshipFilters) {
  const params = new URLSearchParams();
  if (filters.ageCategory) params.set("ageCategory", filters.ageCategory);
  if (filters.eligibility) params.set("eligibility", filters.eligibility);
  const query = params.toString();
  return apiRequest<{ championships: ChampionshipListItem[] }>(`/api/championships${query ? `?${query}` : ""}`, { token });
}

export function createChampionship(token: string, body: ChampionshipInput) {
  return apiRequest<{ championship: Championship }>("/api/championships", {
    method: "POST",
    body,
    token,
  });
}

export function updateChampionship(token: string, id: string, body: ChampionshipInput) {
  return apiRequest<{ championship: Championship }>(`/api/championships/${id}`, {
    method: "PUT",
    body,
    token,
  });
}
export function getChampionship(token: string | null | undefined, id: string) {
  return apiRequest<{ championship: Championship }>(`/api/championships/${id}`, { token });
}
export function joinChampionship(token: string, id: string) {
  return apiRequest<{ joined: boolean }>(`/api/championships/${id}/join`, {
    method: "POST",
    token,
  });
}

export function leaveChampionship(token: string, id: string) {
  return apiRequest<{ left: boolean }>(`/api/championships/${id}/join`, {
    method: "DELETE",
    token,
  });
}