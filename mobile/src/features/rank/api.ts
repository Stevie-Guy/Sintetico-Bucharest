import { apiRequest } from "@/api/client";
import type { DominantFoot, MatchAgeCategory, PlayerPosition } from "@/lib/labels";

export interface LeaderboardPlayer {
  id: string;
  name: string | null;
  points: number;
  /** Poziția consecutivă în lista curentă, filtrată sau globală. */
  position: number;
  /** Poziția consecutivă în leaderboard-ul global, independent de filtre. */
  globalPosition: number;
  /** Detaliile publice (pentru cardul din clasament); null dacă nu sunt completate în profil. */
  ageCategory: MatchAgeCategory | null;
  preferredPosition: PlayerPosition | null;
  dominantFoot: DominantFoot | null;
}

/** Profilul public al unui jucător, deschis din clasament. Fără date de contact. */
export interface PlayerProfile {
  id: string;
  name: string | null;
  ageCategory: MatchAgeCategory | null;
  preferredPosition: PlayerPosition | null;
  dominantFoot: DominantFoot | null;
  /** `position` e rank-ul printre toți jucătorii (punctele egale împart locul). */
  rank: { points: number; position: number | null };
  /** Meciurile jucate care au rezultat. */
  matchesPlayed: number;
}

export interface LeaderboardPage {
  players: LeaderboardPlayer[];
  page: number;
  pageSize: number;
  hasMore: boolean;
}

export const LEADERBOARD_PAGE_SIZE = 20;

export function listLeaderboard(token: string, ageCategory: MatchAgeCategory | null = null, page = 1) {
  const params = new URLSearchParams({ page: String(page), pageSize: String(LEADERBOARD_PAGE_SIZE) });
  if (ageCategory) params.set("ageCategory", ageCategory);
  return apiRequest<LeaderboardPage>(`/api/rankings?${params.toString()}`, { token });
}

export async function getPlayerProfile(token: string, id: string) {
  return (await apiRequest<{ player: PlayerProfile }>(`/api/rankings/players/${id}`, { token })).player;
}
