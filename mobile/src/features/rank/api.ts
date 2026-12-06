import { apiRequest } from "@/api/client";
import type { MatchAgeCategory } from "@/lib/labels";

export interface LeaderboardPlayer {
  id: string;
  name: string | null;
  points: number;
  /** Poziția consecutivă în lista curentă, filtrată sau globală. */
  position: number;
  /** Poziția consecutivă în leaderboard-ul global, independent de filtre. */
  globalPosition: number;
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
