import { Prisma } from "../../generated/prisma/client";
import { AppError } from "../../errors/app-error";
import { prisma } from "../../lib/prisma";
import { lockField } from "../teren/field-lock";
import { FIELD_TIME_ZONE } from "../teren/slot-time";
import type { UserRole } from "../../generated/prisma/enums";
import { applyMatchRanks, getRankStanding, matchAverageRanks, participantRankGap } from "../rank/rank.service";
import {
  ALMOST_EMPTY_MAX_PARTICIPANTS, ALMOST_FULL_MAX_FREE_PLACES, DIACRITICS_FROM, DIACRITICS_TO,
  participantsCanSubmitFrom, requireCanSubmitResult, requireMatchingAge, searchPattern, validateMatchTime,
  validateTeams, type MatchOccupancy,
} from "./match.rules";
import type { CreateMatchInput, EndedMatchesQuery, MatchListQuery, MatchPagination, MatchResultInput } from "./match.schemas";

const fieldFields = { id: true, nume: true, adresa: true, sector: true, numarJucatori: true } satisfies Prisma.TerenSelect;
const matchFields = {
  id: true, startsAt: true, endsAt: true, maxPlayers: true, ageCategory: true, createdAt: true,
  creator: { select: { id: true, name: true } },
  reservation: { select: { field: { select: fieldFields } } },
  _count: { select: { participants: true } },
  status: true, scoreA: true, scoreB: true, resultSubmittedAt: true, resultCorrectedAt: true,
  resultSubmittedBy: { select: { id: true, name: true } },
} satisfies Prisma.MatchSelect;
type MatchRecord = Prisma.MatchGetPayload<{ select: typeof matchFields }>;

type Db = Prisma.TransactionClient | typeof prisma;

function presentMatch(record: MatchRecord, averageRank: number | null) {
  const { reservation, _count, scoreA, scoreB, resultSubmittedAt, resultCorrectedAt, resultSubmittedBy, ...match } = record;
  // US-14: rezultatul există doar pentru un meci FINISHED (constrângere în baza de date).
  const result = match.status === "FINISHED" && scoreA !== null && scoreB !== null && resultSubmittedAt
    ? { scoreA, scoreB, submittedBy: resultSubmittedBy, submittedAt: resultSubmittedAt, correctedAt: resultCorrectedAt }
    : null;
  return { ...match, field: reservation.field, timeZone: FIELD_TIME_ZONE,
    participantCount: _count.participants, availablePlaces: match.maxPlayers - _count.participants,
    isFull: _count.participants >= match.maxPlayers,
    // US-13: rank-ul mediu al participanților; null („indisponibil”) fără participanți.
    averageRank: averageRank === null ? null : Math.round(averageRank),
    result, participantsCanSubmitResultFrom: participantsCanSubmitFrom(match.endsAt) };
}

/** Meciurile pentru răspuns, cu rank-ul mediu citit într-o singură interogare pentru toate. */
async function presentMatches(records: MatchRecord[], db: Db = prisma) {
  const averages = await matchAverageRanks(records.map((record) => record.id), db);
  return records.map((record) => presentMatch(record, averages.get(record.id) ?? null));
}

async function presentOne(record: MatchRecord, db: Db = prisma) {
  return (await presentMatches([record], db))[0];
}

/** Selectorul pentru creare: doar rezervările proprii, aprobate, nefolosite și încă valabile. */
export async function listEligibleReservations(playerId: string, { page, pageSize }: MatchPagination) {
  const records = await prisma.reservation.findMany({
    where: { playerId, status: "APPROVED", endsAtUtc: { gt: new Date() }, match: { is: null } },
    select: { id: true, startsAtUtc: true, endsAtUtc: true, field: { select: fieldFields } },
    orderBy: [{ startsAtUtc: "asc" }, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
  });
  return { reservations: records.slice(0, pageSize), page, pageSize, hasMore: records.length > pageSize };
}

export async function createMatch(playerId: string, input: CreateMatchInput) {
  try {
    return await prisma.$transaction(async (tx) => {
      const reference = await tx.reservation.findUnique({ where: { id: input.reservationId }, select: { fieldId: true } });
      if (!reference) throw new AppError(404, "RESERVATION_NOT_FOUND", "Rezervarea nu există.");
      // Același protocol ca aprobarea rezervării și modificarea programului terenului.
      await lockField(tx, reference.fieldId);
      const reservation = await tx.reservation.findUnique({ where: { id: input.reservationId }, include: { match: true, field: true } });
      if (!reservation) throw new AppError(404, "RESERVATION_NOT_FOUND", "Rezervarea nu există.");
      if (reservation.playerId !== playerId) throw new AppError(403, "RESERVATION_NOT_OWNED", "Poți crea un meci numai cu o rezervare proprie.");
      if (reservation.status !== "APPROVED") throw new AppError(409, "RESERVATION_NOT_APPROVED", "Rezervarea trebuie aprobată de administratorul terenului.");
      if (reservation.match) throw new AppError(409, "RESERVATION_ALREADY_USED", "Rezervarea este deja folosită pentru un meci.");
      validateMatchTime(input.startsAt, reservation);
      const match = await tx.match.create({
        data: { ...input, creatorId: playerId, endsAt: reservation.endsAtUtc }, select: matchFields,
      });
      const warnings = input.maxPlayers === reservation.field.numarJucatori ? [] : [{
        code: "RECOMMENDED_PLAYERS_DIFFERENT",
        message: `Terenul recomandă ${reservation.field.numarJucatori} jucători; limita aleasă este ${input.maxPlayers}.`,
      }];
      return { match: await presentOne(match, tx), warnings };
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError(409, "RESERVATION_ALREADY_USED", "Rezervarea este deja folosită pentru un meci.");
    }
    throw error;
  }
}

/** Condiția SQL pentru un filtru de ocupare (`n` = participanți, `m.max_players` = locuri). */
function occupancyCondition(occupancy: MatchOccupancy) {
  if (occupancy === "ALMOST_FULL") {
    return Prisma.sql`m.max_players - p.n BETWEEN 1 AND ${ALMOST_FULL_MAX_FREE_PLACES}`;
  }
  if (occupancy === "ALMOST_EMPTY") {
    return Prisma.sql`p.n BETWEEN 1 AND ${ALMOST_EMPTY_MAX_PARTICIPANTS} AND p.n < m.max_players`;
  }
  return Prisma.sql`p.n < m.max_players`;
}

/**
 * US-09: meciurile viitoare, filtrate și paginate în baza de date. Filtrele se combină (AND).
 * Ocuparea compară numărul de participanți cu limita meciului, ceea ce Prisma nu poate exprima,
 * așa că pagina de id-uri se alege în SQL, iar meciurile se citesc apoi cu aceleași câmpuri ca restul API-ului.
 */
export async function listMatches({ page, pageSize, q, sector, date, ageCategory, occupancy }: MatchListQuery) {
  const conditions = [Prisma.sql`m.starts_at > ${new Date()}`];
  if (sector) conditions.push(Prisma.sql`t.sector = ${sector}::"Sector"`);
  if (ageCategory) conditions.push(Prisma.sql`m.age_category = ${ageCategory}::"MatchAgeCategory"`);
  if (date) conditions.push(Prisma.sql`(m.starts_at AT TIME ZONE ${FIELD_TIME_ZONE})::date = ${date}::date`);
  if (q) {
    conditions.push(Prisma.sql`translate(lower(t.nume || ' ' || t.adresa), ${DIACRITICS_FROM}, ${DIACRITICS_TO})
      LIKE ${searchPattern(q)} ESCAPE '\\'`);
  }
  if (occupancy) conditions.push(occupancyCondition(occupancy));

  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT m.id FROM matches m
    JOIN reservations r ON r.id = m.reservation_id
    JOIN terenuri t ON t.id = r.field_id
    CROSS JOIN LATERAL (SELECT count(*)::int AS n FROM match_participants mp WHERE mp.match_id = m.id) p
    WHERE ${Prisma.join(conditions, " AND ")}
    ORDER BY m.starts_at ASC, m.id ASC
    LIMIT ${pageSize + 1} OFFSET ${(page - 1) * pageSize}`;
  const ids = rows.slice(0, pageSize).map((row) => row.id);
  const records = await prisma.match.findMany({ where: { id: { in: ids } }, select: matchFields });
  const byId = new Map(records.map((record) => [record.id, record]));
  // Un meci șters între cele două citiri lipsește din pagină, fără eroare.
  const matches = await presentMatches(ids.flatMap((id) => { const record = byId.get(id); return record ? [record] : []; }));
  return { matches, page, pageSize, hasMore: rows.length > pageSize };
}

export async function getMatch(id: string) {
  const match = await prisma.match.findUnique({ where: { id }, select: matchFields });
  if (!match) throw new AppError(404, "MATCH_NOT_FOUND", "Meciul nu există.");
  return presentOne(match);
}

/**
 * Participanții unui meci. US-13: `rankGap` semnalează jucătorii mult peste („ABOVE”, „FAR_ABOVE”) sau sub
 * („BELOW”, „FAR_BELOW”) media meciului; punctele lor nu se trimit, pentru că rank-ul se vede doar în profil.
 */
export async function listParticipants(matchId: string, { page, pageSize }: MatchPagination) {
  if (!await prisma.match.findUnique({ where: { id: matchId }, select: { id: true } })) {
    throw new AppError(404, "MATCH_NOT_FOUND", "Meciul nu există.");
  }
  const [records, averages] = await Promise.all([
    prisma.matchParticipant.findMany({
      where: { matchId },
      select: { joinedAt: true, team: true, rankBefore: true, user: { select: { id: true, name: true, rankPoints: true } } },
      orderBy: [{ joinedAt: "asc" }, { userId: "asc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
    }),
    matchAverageRanks([matchId]),
  ]);
  const average = averages.get(matchId) ?? null;
  const participants = records.slice(0, pageSize).map(({ rankBefore, user: { rankPoints, ...user }, ...participant }) => ({
    ...participant, user, rankGap: participantRankGap({ rankBefore, user: { rankPoints } }, average),
  }));
  return { participants, page, pageSize, hasMore: records.length > pageSize };
}

/**
 * Detaliile unui participant, văzute de oricine din pagina meciului: numele, poziția preferată, piciorul
 * dominant și rank-ul (poziția și punctele). Numărul de telefon se trimite doar creatorului meciului și
 * Administratorului; pentru ceilalți câmpul lipsește din răspuns. Serverul nu știe perspectiva, așa că
 * Administratorul îl primește mereu, iar aplicația îl arată doar în perspectiva lui (sau creatorului).
 * Doar participanții meciului se pot vedea aici, nu orice cont.
 */
export async function getParticipantDetails(matchId: string, userId: string, viewer: { id: string; role: UserRole }) {
  const match = await prisma.match.findUnique({ where: { id: matchId }, select: { creatorId: true } });
  if (!match) throw new AppError(404, "MATCH_NOT_FOUND", "Meciul nu există.");
  const participant = await prisma.matchParticipant.findUnique({
    where: { matchId_userId: { matchId, userId } },
    select: {
      user: { select: { id: true, name: true, role: true, preferredPosition: true, dominantFoot: true, rankPoints: true, phoneNumber: true } },
    },
  });
  if (!participant) throw new AppError(404, "PARTICIPANT_NOT_FOUND", "Jucătorul nu este înscris la acest meci.");
  const { role, rankPoints, phoneNumber, ...user } = participant.user;
  const canSeePhone = viewer.id === match.creatorId || viewer.role === "ADMIN";
  return { ...user, rank: await getRankStanding({ role, rankPoints }), ...(canSeePhone ? { phoneNumber } : {}) };
}

export async function joinMatch(userId: string, matchId: string) {
  return prisma.$transaction(async (tx) => {
    // Numărarea și inserarea se execută sub aceeași blocare: ultimul loc nu se poate dubla.
    await tx.$queryRaw`SELECT id FROM matches WHERE id = ${matchId}::uuid FOR UPDATE`;
    const match = await tx.match.findUnique({ where: { id: matchId }, select: matchFields });
    if (!match) throw new AppError(404, "MATCH_NOT_FOUND", "Meciul nu există.");
    if (match.startsAt <= new Date()) throw new AppError(409, "MATCH_STARTED", "Meciul a început deja.");
    if (await tx.matchParticipant.findUnique({ where: { matchId_userId: { matchId, userId } } })) {
      throw new AppError(409, "ALREADY_JOINED", "Ești deja înscris la acest meci.");
    }
    if (match._count.participants >= match.maxPlayers) throw new AppError(409, "MATCH_FULL", "Meciul nu mai are locuri libere.");
    const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { dateOfBirth: true } });
    requireMatchingAge(user.dateOfBirth, match.ageCategory);
    await tx.matchParticipant.create({ data: { matchId, userId } });
    return presentOne(await tx.match.findUniqueOrThrow({ where: { id: matchId }, select: matchFields }), tx);
  });
}

/**
 * US-11: anulează înscrierea înainte de începerea meciului. Blocarea meciului serializează
 * anularea cu înscrierile concurente, iar răspunsul conține locurile și rank-ul mediu actualizate.
 */
export async function cancelMatchParticipation(userId: string, matchId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM matches WHERE id = ${matchId}::uuid FOR UPDATE`;
    const match = await tx.match.findUnique({ where: { id: matchId }, select: { startsAt: true } });
    if (!match) throw new AppError(404, "MATCH_NOT_FOUND", "Meciul nu există.");
    if (match.startsAt <= new Date()) {
      throw new AppError(409, "MATCH_STARTED", "Nu te mai poți retrage după ce meciul a început.");
    }

    const participant = await tx.matchParticipant.findUnique({
      where: { matchId_userId: { matchId, userId } },
      select: { userId: true },
    });
    if (!participant) {
      throw new AppError(409, "NOT_JOINED", "Nu ești înscris la acest meci.");
    }

    await tx.matchParticipant.delete({ where: { matchId_userId: { matchId, userId } } });
    const updated = await tx.match.findUniqueOrThrow({ where: { id: matchId }, select: matchFields });
    return presentOne(updated, tx);
  });
}

/**
 * US-14: meciurile încheiate (ora de final a trecut), cele mai recente primele. `mine` = meciurile create
 * de utilizator sau la care e înscris; `all` = toate, pentru corectările Administratorului (ruta verifică rolul).
 */
export async function listEndedMatches(userId: string, { page, pageSize, scope }: EndedMatchesQuery) {
  const where: Prisma.MatchWhereInput = { endsAt: { lte: new Date() } };
  if (scope === "mine") where.OR = [{ creatorId: userId }, { participants: { some: { userId } } }];
  const records = await prisma.match.findMany({
    where, select: matchFields, orderBy: [{ endsAt: "desc" }, { id: "desc" }],
    skip: (page - 1) * pageSize, take: pageSize + 1,
  });
  return { matches: await presentMatches(records.slice(0, pageSize)), page, pageSize, hasMore: records.length > pageSize };
}

/** Blochează meciul și citește ce trebuie pentru rezultat; restul tranzacției vede aceeași stare. */
async function lockMatchForResult(tx: Prisma.TransactionClient, matchId: string) {
  await tx.$queryRaw`SELECT id FROM matches WHERE id = ${matchId}::uuid FOR UPDATE`;
  const match = await tx.match.findUnique({
    where: { id: matchId },
    select: { creatorId: true, endsAt: true, status: true, participants: { select: { userId: true } } },
  });
  if (!match) throw new AppError(404, "MATCH_NOT_FOUND", "Meciul nu există.");
  return { ...match, participantIds: match.participants.map((p) => p.userId) };
}

/** Scrie echipa fiecărui participant; `validateTeams` garantează înainte că toți sunt acoperiți. */
async function saveTeams(tx: Prisma.TransactionClient, matchId: string, { teamA, teamB }: MatchResultInput) {
  await tx.matchParticipant.updateMany({ where: { matchId, userId: { in: teamA } }, data: { team: "A" } });
  await tx.matchParticipant.updateMany({ where: { matchId, userId: { in: teamB } }, data: { team: "B" } });
}

/**
 * US-14: introducerea rezultatului de către creator sau un participant (vezi `requireCanSubmitResult`).
 * Scorul, echipele și trecerea în FINISHED se salvează atomic, sub blocarea meciului: două cereri
 * simultane nu pot introduce două rezultate.
 */
export async function submitResult(userId: string, matchId: string, input: MatchResultInput) {
  return prisma.$transaction(async (tx) => {
    const match = await lockMatchForResult(tx, matchId);
    requireCanSubmitResult(match, { isCreator: match.creatorId === userId, isParticipant: match.participantIds.includes(userId) });
    validateTeams(match.participantIds, input.teamA, input.teamB);
    await saveTeams(tx, matchId, input);
    // US-16: rank-urile participanților se actualizează în aceeași tranzacție cu rezultatul.
    await applyMatchRanks(tx, matchId, input);
    const updated = await tx.match.update({
      where: { id: matchId }, select: matchFields,
      data: { status: "FINISHED", scoreA: input.scoreA, scoreB: input.scoreB, resultSubmittedById: userId, resultSubmittedAt: new Date() },
    });
    return presentOne(updated, tx);
  });
}

/**
 * US-14: corectarea făcută de Administrator. Poate schimba scorul și componența echipelor unui meci
 * FINISHED; rezultatul nou îl înlocuiește atomic pe cel vechi.
 */
export async function correctResult(adminId: string, matchId: string, input: MatchResultInput) {
  return prisma.$transaction(async (tx) => {
    const match = await lockMatchForResult(tx, matchId);
    if (match.status !== "FINISHED") {
      throw new AppError(409, "RESULT_NOT_SUBMITTED", "Meciul nu are încă un rezultat de corectat.");
    }
    validateTeams(match.participantIds, input.teamA, input.teamB);
    await saveTeams(tx, matchId, input);
    // US-16: în aceeași tranzacție, variațiile din rezultatul vechi se anulează și se aplică cele din rezultatul corectat.
    await applyMatchRanks(tx, matchId, input);
    const updated = await tx.match.update({
      where: { id: matchId }, select: matchFields,
      data: { scoreA: input.scoreA, scoreB: input.scoreB, resultCorrectedById: adminId, resultCorrectedAt: new Date() },
    });
    return presentOne(updated, tx);
  });
}
