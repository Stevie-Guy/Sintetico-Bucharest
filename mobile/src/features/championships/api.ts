import { apiRequest } from "@/api/client";

export type AgeCategory = "U12" | "U15" | "U18" | "SENIOR" | "VETERANS_35_PLUS";

export const AGE_CATEGORY_OPTIONS: { value: AgeCategory; label: string }[] = [
  { value: "U12", label: "U12" },
  { value: "U15", label: "U15" },
  { value: "U18", label: "U18" },
  { value: "SENIOR", label: "Seniori" },
  { value: "VETERANS_35_PLUS", label: "Veterani 35+" },
];

export interface Championship {
  id: string;
  name: string;
  ageCategory: AgeCategory;
  startDate: string;
  endDate: string;
  maxParticipants: number;
  rules: string;
  prizes: string;
  organizerId: string;
  organizer?: {
    id: string;
    name: string | null;
    email: string;
  };
  participants?: { userId: string }[];
}

export interface ChampionshipInput {
  name: string;
  ageCategory: AgeCategory;
  startDate: string;
  endDate: string;
  maxParticipants: number;
  rules: string;
  prizes: string;
}

export function listChampionships(token?: string | null) {
  return apiRequest<{ championships: Championship[] }>("/api/championships", { token });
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