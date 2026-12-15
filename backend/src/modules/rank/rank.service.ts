import { Prisma } from "../../generated/prisma/client";
import type { DominantFoot, MatchAgeCategory, PlayerPosition, UserRole } from "../../generated/prisma/enums";
import { AppError } from "../../errors/app-error";
import { prisma } from "../../lib/prisma";
import { matchCategoryFromBirth } from "../matches/match.rules";
import { matchAverage, matchRankChanges, rankGap, type RankGap } from "./rank-formula";
import type { LeaderboardAgeCategory, LeaderboardQuery } from "./rank.schemas";

type Db = Prisma.TransactionClient | typeof prisma;

/**
 * US-12: rolurile care apar în clasament: cei care pot juca meciuri (jucătorul, organizatorul și
 * Administratorul, care poate juca din perspectiva de jucător). Administratorii de teren nu joacă.
 */
const RANKED_ROLES: UserRole[] = ["PLAYER", "CHAMPIONSHIP_ORGANIZER", "ADMIN"];

/**
 * US-12: rank-ul din profil: punctele și rank-ul, adică poziția printre toți jucătorii platformei, după puncte
 * (rank 1 = cele mai multe puncte; jucătorii cu aceleași puncte au același rank). `position` e null pentru
 * un rol care nu apare în clasament.
 */
export async function getRankStanding(user: { role: UserRole; rankPoints: number }, db: Db = prisma) {
  if (!RANKED_ROLES.includes(user.role)) return { points: user.rankPoints, position: null };
  const higher = await db.user.count({ where: { role: { in: RANKED_ROLES }, rankPoints: { gt: user.rankPoints } } });
  return { points: user.rankPoints, position: higher + 1 };
}

function ageRange(category: LeaderboardAgeCategory): { min: number; max: number | null } {
  switch (category) {
    case "UNDER_12": return { min: 0, max: 12 };
    case "AGE_12_15": return { min: 12, max: 15 };
    case "AGE_15_18": return { min: 15, max: 18 };
    case "AGE_18_21": return { min: 18, max: 21 };
    case "SENIOR": return { min: 21, max: 35 };
    case "VETERANS_35_PLUS": return { min: 35, max: null };
  }
}

type LeaderboardRow = {
  id: string;
  name: string | null;
  points: number;
  position: number;
  globalPosition: number;
  preferredPosition: PlayerPosition | null;
  dominantFoot: DominantFoot | null;
  dateOfBirth: Date | null;
};

/**
 * Detaliile publice ale unui jucător, pentru cardul din clasament și profilul public: categoria de vârstă
 * (calculată, nu data nașterii), poziția preferată și piciorul dominant. Fără date de contact.
 */
function publicDetails(player: { dateOfBirth: Date | null; preferredPosition: PlayerPosition | null; dominantFoot: DominantFoot | null }) {
  return {
    ageCategory: player.dateOfBirth ? matchCategoryFromBirth(player.dateOfBirth) : null as MatchAgeCategory | null,
    preferredPosition: player.preferredPosition,
    dominantFoot: player.dominantFoot,
  };
}

/**
 * US-17: listă paginată în baza de date. Pozițiile din listă sunt consecutive și departajate alfabetic;
 * poziția globală rămâne independentă de filtrul de vârstă. Administratorii de teren nu joacă.
 */
export async function listLeaderboard({ page, pageSize, ageCategory }: LeaderboardQuery) {
  const range = ageCategory ? ageRange(ageCategory) : null;
  const now = new Date();
  const todayUtc = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const maxAgeCondition = range?.max === null || range === null
    ? Prisma.empty
    : Prisma.sql`AND EXTRACT(YEAR FROM age(${todayUtc}::date, date_of_birth)) < ${range.max}`;
  const ageCondition = range
    ? Prisma.sql`WHERE date_of_birth IS NOT NULL
      AND EXTRACT(YEAR FROM age(${todayUtc}::date, date_of_birth)) >= ${range.min}
      ${maxAgeCondition}`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<LeaderboardRow[]>`
    WITH ranked_players AS (
      SELECT id, name, rank_points AS points, date_of_birth, preferred_position, dominant_foot,
        ROW_NUMBER() OVER (
          ORDER BY rank_points DESC, lower(COALESCE(name, '')) ASC, id ASC
        )::int AS "globalPosition"
      FROM users
      WHERE role IN ('PLAYER'::"UserRole", 'CHAMPIONSHIP_ORGANIZER'::"UserRole", 'ADMIN'::"UserRole")
    ),
    filtered_players AS (
      SELECT id, name, points, "globalPosition", date_of_birth, preferred_position, dominant_foot,
        ROW_NUMBER() OVER (
          ORDER BY points DESC, lower(COALESCE(name, '')) ASC, id ASC
        )::int AS position
      FROM ranked_players
      ${ageCondition}
    )
    SELECT id, name, points, position, "globalPosition", date_of_birth AS "dateOfBirth",
      preferred_position AS "preferredPosition", dominant_foot AS "dominantFoot"
    FROM filtered_players
    ORDER BY points DESC, lower(COALESCE(name, '')) ASC, id ASC
    LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}
  `;

  return {
    players: rows.slice(0, pageSize).map(({ dateOfBirth, preferredPosition, dominantFoot, ...row }) => ({
      ...row, ...publicDetails({ dateOfBirth, preferredPosition, dominantFoot }),
    })),
    page,
    pageSize,
    hasMore: rows.length > pageSize,
  };
}

/**
 * Profilul public al unui jucător din clasament: numele, rank-ul, detaliile publice și numărul de meciuri
 * jucate (cu rezultat). Doar pentru rolurile care apar în clasament; telefonul, emailul și data nașterii nu se trimit.
 */
export async function getPlayerProfile(id: string) {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, name: true, role: true, rankPoints: true, dateOfBirth: true, preferredPosition: true, dominantFoot: true },
  });
  if (!user || !RANKED_ROLES.includes(user.role)) throw new AppError(404, "PLAYER_NOT_FOUND", "Jucătorul nu există.");
  const matchesPlayed = await prisma.matchParticipant.count({ where: { userId: id, match: { status: "FINISHED" } } });
  return {
    id: user.id, name: user.name, ...publicDetails(user),
    rank: await getRankStanding(user), matchesPlayed,
  };
}

/**
 * Rank-ul fiecărui participant, așa cum contează pentru meci: cel de dinainte de meci, dacă rezultatul
 * a fost introdus, altfel cel curent (care se schimbă odată cu înscrierile).
 */
const participantRank = (p: { rankBefore: number | null; user: { rankPoints: number } }) => p.rankBefore ?? p.user.rankPoints;

/**
 * US-13: rank-ul mediu al fiecărui meci, din rank-urile participanților înscriși; `null` fără participanți.
 * Se calculează la fiecare citire, deci urmează automat înscrierile și anulările.
 */
export async function matchAverageRanks(matchIds: readonly string[], db: Db = prisma): Promise<Map<string, number | null>> {
  const rows = await db.matchParticipant.findMany({
    where: { matchId: { in: [...matchIds] } },
    select: { matchId: true, rankBefore: true, user: { select: { rankPoints: true } } },
  });
  const ranks = new Map<string, number[]>(matchIds.map((id) => [id, []]));
  for (const row of rows) ranks.get(row.matchId)?.push(participantRank(row));
  return new Map([...ranks].map(([id, values]) => [id, matchAverage(values)]));
}

/** US-13: semnalul din lobby pentru un participant (mult peste sau sub media meciului). */
export function participantRankGap(
  participant: { rankBefore: number | null; user: { rankPoints: number } },
  average: number | null,
): RankGap | null {
  return rankGap(participantRank(participant), average);
}

/**
 * US-16: aplică variațiile de rank după rezultat, în tranzacția care salvează rezultatul (toți jucătorii
 * sau niciunul). Echipele trebuie să fie deja salvate.
 *
 * La prima introducere, rank-ul curent al fiecărui participant devine `rankBefore`. La corectarea
 * Administratorului, variația aplicată anterior se anulează și se calculează una nouă din aceleași
 * `rankBefore`, ca rezultatul corectat să conteze ca și cum ar fi fost introdus de la început.
 * Rank-ul nu scade sub 0; `rankChange` reține variația aplicată efectiv, ca să poată fi anulată exact.
 */
export async function applyMatchRanks(tx: Prisma.TransactionClient, matchId: string, score: { scoreA: number; scoreB: number }) {
  const participants = await tx.matchParticipant.findMany({
    where: { matchId }, select: { userId: true, team: true, rankBefore: true, rankChange: true },
  });
  if (participants.length === 0) return;
  const userIds = participants.map((p) => p.userId).sort();
  // Conturile se blochează mereu în aceeași ordine (după id), ca două meciuri cu jucători comuni să nu se
  // blocheze reciproc; între citire și scriere, punctele nu le mai poate schimba altă tranzacție.
  await tx.$queryRaw`SELECT id FROM users WHERE id IN (${Prisma.join(userIds.map((id) => Prisma.sql`${id}::uuid`))})
    ORDER BY id FOR UPDATE`;
  const users = await tx.user.findMany({ where: { id: { in: userIds } }, select: { id: true, rankPoints: true } });
  const current = new Map(users.map((u) => [u.id, u.rankPoints]));

  const snapshot = participants.map((p) => {
    if (!p.team) throw new Error(`Participantul ${p.userId} nu are echipă.`);
    return { userId: p.userId, team: p.team, rank: p.rankBefore ?? current.get(p.userId)! };
  });
  const changes = matchRankChanges(snapshot, score.scoreA, score.scoreB);

  for (const p of snapshot) {
    const previous = participants.find((item) => item.userId === p.userId)!;
    const reverted = Math.max(0, current.get(p.userId)! - (previous.rankChange ?? 0));
    const next = Math.max(0, reverted + (changes.get(p.userId) ?? 0));
    await tx.user.update({ where: { id: p.userId }, data: { rankPoints: next } });
    await tx.matchParticipant.update({
      where: { matchId_userId: { matchId, userId: p.userId } },
      data: { rankBefore: p.rank, rankChange: next - reverted },
    });
  }
}
