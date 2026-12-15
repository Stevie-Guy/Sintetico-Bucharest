/**
 * Populează baza de dezvoltare cu date demo pentru prezentare: jucători, administratori de teren,
 * terenuri cu program și intervale indisponibile, rezervări (în așteptare, aprobate, respinse), notificări și meciuri.
 *
 *   cd backend
 *   npm run db:seed
 *
 * Toate conturile demo au emailuri `@demo.sintetico.ro` și parola DEMO_PASSWORD de mai jos.
 * Comanda se poate rula de mai multe ori: șterge întâi conturile demo (împreună cu tot ce le aparține,
 * prin ștergere în cascadă) și le recreează, cu datele mutate față de ziua curentă.
 * Alte conturi (ex. Administratorul creat cu `npm run create-admin`) nu sunt atinse.
 * Nu se rulează pe o bază de producție.
 */
import { matchCategoryFromBirth } from "../modules/matches/match.rules";
import type { MatchAgeCategory, ReservationStatus, Sector, UserRole } from "../generated/prisma/enums";
import { prisma } from "../lib/prisma";
import { hashPassword } from "../modules/auth/password-hasher";
import { buildDisplayName } from "../modules/profile/display-name";
import { INITIAL_RANK, matchRankChanges } from "../modules/rank/rank-formula";
import { formatTime } from "../modules/teren/schedule.schemas";
import { FIELD_TIME_ZONE, resolveSlotTimes } from "../modules/teren/slot-time";

const DEMO_DOMAIN = "demo.sintetico.ro";
// Parolă doar pentru datele demo din baza locală; respectă regulile de la crearea contului.
const DEMO_PASSWORD = "Sintetico1!";

type DemoUser = {
  // „Prenume Nume”; porecla, dacă există, se afișează în locul lui.
  key: string; name: string; nickname?: string; role: UserRole; birth: string;
  position?: "PORTAR" | "FUNDAS" | "MIJLOCAS" | "ATACANT"; foot?: "STANGA" | "DREAPTA" | "AMBIDEXTRU";
  // Obligatoriu: fără nume, prenume și telefon contul nu poate face nicio acțiune în aplicație.
  phone: string;
  // US-12: punctele de rank înaintea meciurilor demo (implicit INITIAL_RANK, adică 0). Diferențele mari față de
  // media unui meci apar în lobby ca săgeți: la meciul de mâine de la Floreasca, Alexandru ⬆️⬆️ și Ștefan ⬇️;
  // la meciul 15-18, Luca ⬆️ și David ⬇️⬇️.
  rank?: number;
};

const users: DemoUser[] = [
  // Administratori de teren
  { key: "ion.ionescu", name: "Ion Ionescu", role: "FIELD_ADMIN", birth: "1980-03-12", phone: "+40722100200" },
  { key: "maria.dobre", name: "Maria Dobre", role: "FIELD_ADMIN", birth: "1987-09-04", phone: "+40733200300" },
  // Organizator de campionat (are și drepturile unui jucător)
  { key: "radu.marin", name: "Radu Marin", role: "CHAMPIONSHIP_ORGANIZER", birth: "1990-06-21", position: "MIJLOCAS", foot: "DREAPTA", phone: "+40744300400", rank: 450 },
  // Jucători seniori
  { key: "andrei.popescu", name: "Andrei Popescu", role: "PLAYER", birth: "1998-05-14", position: "ATACANT", foot: "DREAPTA", phone: "+40755400500", rank: 320 },
  { key: "mihai.stan", name: "Mihai Stan", nickname: "Mișu", role: "PLAYER", birth: "2000-11-02", position: "MIJLOCAS", foot: "STANGA", phone: "+40766500600", rank: 240 },
  { key: "alex.georgescu", name: "Alexandru Georgescu", role: "PLAYER", birth: "1996-01-30", position: "FUNDAS", foot: "DREAPTA", phone: "+40777000101", rank: 900 },
  { key: "vlad.constantin", name: "Vlad Constantin", role: "PLAYER", birth: "2001-07-19", position: "PORTAR", foot: "DREAPTA", phone: "+40777000102", rank: 150 },
  { key: "cristi.dumitru", name: "Cristian Dumitru", role: "PLAYER", birth: "1999-04-08", position: "ATACANT", foot: "STANGA", phone: "+40777000103", rank: 210 },
  { key: "bogdan.ene", name: "Bogdan Ene", role: "PLAYER", birth: "1995-12-25", position: "MIJLOCAS", foot: "AMBIDEXTRU", phone: "+40777000104", rank: 190 },
  { key: "stefan.tudor", name: "Ștefan Tudor", role: "PLAYER", birth: "2003-02-11", position: "FUNDAS", foot: "STANGA", phone: "+40777000105", rank: 0 },
  { key: "george.nistor", name: "George Nistor", role: "PLAYER", birth: "1997-08-03", position: "ATACANT", foot: "DREAPTA", phone: "+40777000106", rank: 400 },
  { key: "darius.lazar", name: "Darius Lazăr", role: "PLAYER", birth: "2002-10-27", position: "MIJLOCAS", foot: "DREAPTA", phone: "+40777000107", rank: 100 },
  // Veterani 35+
  { key: "dan.voicu", name: "Dan Voicu", role: "PLAYER", birth: "1982-05-05", position: "FUNDAS", foot: "DREAPTA", phone: "+40777000108", rank: 300 },
  { key: "florin.matei", name: "Florin Matei", role: "PLAYER", birth: "1979-09-16", position: "PORTAR", foot: "STANGA", phone: "+40777000109", rank: 150 },
  { key: "catalin.ilie", name: "Cătălin Ilie", role: "PLAYER", birth: "1985-01-22", position: "MIJLOCAS", foot: "DREAPTA", phone: "+40777000110", rank: 100 },
  { key: "sorin.badea", name: "Sorin Badea", role: "PLAYER", birth: "1977-03-09", position: "ATACANT", foot: "DREAPTA", phone: "+40777000111", rank: 1200 },
  // 15-18
  { key: "luca.preda", name: "Luca Preda", role: "PLAYER", birth: "2010-04-17", position: "ATACANT", foot: "DREAPTA", phone: "+40777000112", rank: 1100 },
  { key: "matei.rusu", name: "Matei Rusu", role: "PLAYER", birth: "2009-08-29", position: "MIJLOCAS", foot: "STANGA", phone: "+40777000113", rank: 900 },
  { key: "david.oprea", name: "David Oprea", role: "PLAYER", birth: "2010-12-01", position: "FUNDAS", foot: "DREAPTA", phone: "+40777000114", rank: 0 },
];

type DemoField = { key: string; admin: string; name: string; address: string; sector: Sector; players: number; opens: number; closes: number };

const fields: DemoField[] = [
  { key: "arena-floreasca", admin: "ion.ionescu", name: "Arena Floreasca", address: "Str. Glinka 10, București", sector: "SECTOR_1", players: 10, opens: 8 * 60, closes: 23 * 60 },
  { key: "baza-tei", admin: "ion.ionescu", name: "Baza Sportivă Tei", address: "Șos. Pipera 2, București", sector: "SECTOR_2", players: 12, opens: 9 * 60, closes: 23 * 60 },
  { key: "titan-park", admin: "ion.ionescu", name: "Titan Park Fotbal", address: "Bd. Nicolae Grigorescu 40, București", sector: "SECTOR_3", players: 10, opens: 8 * 60, closes: 22 * 60 },
  { key: "tineretului", admin: "maria.dobre", name: "Sintetic Tineretului", address: "Bd. Gheorghe Șincai 5, București", sector: "SECTOR_4", players: 14, opens: 8 * 60, closes: 23 * 60 },
  { key: "rahova", admin: "maria.dobre", name: "Teren Rahova", address: "Calea Rahovei 266, București", sector: "SECTOR_5", players: 10, opens: 10 * 60, closes: 22 * 60 },
  { key: "drumul-taberei", admin: "maria.dobre", name: "Complex Drumul Taberei", address: "Str. Brașov 25, București", sector: "SECTOR_6", players: 12, opens: 8 * 60, closes: 23 * 60 },
];

// US-06: intervale indisponibile marcate de administratorii terenurilor (`day` e relativ la ziua de azi).
const blocks = [
  { field: "baza-tei", day: 1, startsAt: 12 * 60, endsAt: 14 * 60 },
  { field: "arena-floreasca", day: 3, startsAt: 9 * 60, endsAt: 12 * 60 },
] as const;

// Intervalele libere nu se salvează: aplicația le calculează din program, din intervalele indisponibile
// și din rezervările active. Rezervările demo folosesc toate duratele (1h, 1h30, 2h, 3h) și ore din 15 în 15 minute.
type DemoReservation = {
  field: string; player: string; day: number; at: string; minutes: 60 | 90 | 120 | 180; status: ReservationStatus; read?: boolean;
};

// `day` e relativ la ziua de azi; `at` e ora de început (ora București).
const reservations: DemoReservation[] = [
  // Trecute (istoric)
  { field: "arena-floreasca", player: "andrei.popescu", day: -2, at: "18:30", minutes: 90, status: "APPROVED", read: true },
  { field: "tineretului", player: "dan.voicu", day: -1, at: "20:00", minutes: 90, status: "APPROVED", read: true },
  // Viitoare, aprobate: pe ele se creează meciurile
  { field: "arena-floreasca", player: "andrei.popescu", day: 1, at: "18:30", minutes: 90, status: "APPROVED" },
  { field: "baza-tei", player: "radu.marin", day: 1, at: "20:00", minutes: 120, status: "APPROVED", read: true },
  { field: "tineretului", player: "mihai.stan", day: 2, at: "17:00", minutes: 60, status: "APPROVED", read: true },
  { field: "titan-park", player: "dan.voicu", day: 2, at: "18:45", minutes: 90, status: "APPROVED", read: true },
  { field: "drumul-taberei", player: "andrei.popescu", day: 3, at: "19:15", minutes: 120, status: "APPROVED" },
  { field: "rahova", player: "luca.preda", day: 3, at: "17:00", minutes: 60, status: "APPROVED", read: true },
  { field: "arena-floreasca", player: "radu.marin", day: 4, at: "18:30", minutes: 180, status: "APPROVED", read: true },
  { field: "baza-tei", player: "george.nistor", day: 5, at: "10:00", minutes: 90, status: "APPROVED", read: true },
  { field: "tineretului", player: "florin.matei", day: 6, at: "18:15", minutes: 120, status: "APPROVED", read: true },
  // Aprobată, cu un meci la care nu s-a înscris încă nimeni
  { field: "titan-park", player: "andrei.popescu", day: 5, at: "20:00", minutes: 90, status: "APPROVED" },
  // În așteptare: apar la administratorul terenului pentru aprobare
  { field: "arena-floreasca", player: "mihai.stan", day: 2, at: "20:00", minutes: 60, status: "PENDING" },
  { field: "baza-tei", player: "andrei.popescu", day: 4, at: "17:00", minutes: 90, status: "PENDING" },
  { field: "titan-park", player: "vlad.constantin", day: 3, at: "18:30", minutes: 120, status: "PENDING" },
  { field: "rahova", player: "cristi.dumitru", day: 4, at: "20:00", minutes: 90, status: "PENDING" },
  { field: "drumul-taberei", player: "bogdan.ene", day: 5, at: "18:30", minutes: 60, status: "PENDING" },
  // Respinse
  { field: "tineretului", player: "andrei.popescu", day: 2, at: "18:30", minutes: 90, status: "REJECTED", read: true },
  { field: "rahova", player: "stefan.tudor", day: 1, at: "18:30", minutes: 90, status: "REJECTED" },
  // Viitoare, aprobate, pentru meciurile adăugate cu noul mod de rezervare
  { field: "titan-park", player: "alex.georgescu", day: 1, at: "19:45", minutes: 60, status: "APPROVED", read: true },
  { field: "rahova", player: "vlad.constantin", day: 2, at: "11:15", minutes: 120, status: "APPROVED", read: true },
  { field: "drumul-taberei", player: "cristi.dumitru", day: 4, at: "09:30", minutes: 180, status: "APPROVED", read: true },
  { field: "baza-tei", player: "bogdan.ene", day: 6, at: "21:00", minutes: 120, status: "APPROVED", read: true },
  { field: "arena-floreasca", player: "matei.rusu", day: 7, at: "16:45", minutes: 90, status: "APPROVED", read: true },
];

const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** US-14: rezultatul unui meci încheiat; participanții care nu sunt în `teamA` formează echipa B. */
type DemoResult = { scoreA: number; scoreB: number; teamA: string[] };
type DemoMatch = { reservation: number; categories: MatchAgeCategory[]; maxPlayers?: number; participants: string[]; result?: DemoResult };

// `reservation` e indexul din lista de mai sus. Rezervările care lipsesc de aici (în așteptare, respinse, fără
// înscriși) primesc un meci gol, pentru categoria celui care a rezervat: fiecare rezervare are un meci.
const matches: DemoMatch[] = [
  // Încheiate: primul așteaptă rezultatul (Andrei e creatorul), al doilea e finalizat.
  { reservation: 0, categories: ["SENIOR"], participants: ["andrei.popescu", "mihai.stan", "alex.georgescu", "vlad.constantin", "bogdan.ene", "stefan.tudor"] },
  { reservation: 1, categories: ["VETERANS_35_PLUS"], participants: ["dan.voicu", "florin.matei", "catalin.ilie", "sorin.badea"],
    result: { scoreA: 5, scoreB: 3, teamA: ["dan.voicu", "florin.matei"] } },
  // Viitoare
  { reservation: 2, categories: ["SENIOR"], participants: ["andrei.popescu", "mihai.stan", "alex.georgescu", "vlad.constantin", "cristi.dumitru", "bogdan.ene", "stefan.tudor"] },
  { reservation: 3, categories: ["AGE_18_21", "SENIOR"], participants: ["radu.marin", "george.nistor", "darius.lazar", "alex.georgescu"] },
  // Plin: 10 din 10
  { reservation: 4, categories: ["SENIOR"], maxPlayers: 10, participants: ["mihai.stan", "andrei.popescu", "alex.georgescu", "vlad.constantin", "cristi.dumitru", "bogdan.ene", "stefan.tudor", "george.nistor", "darius.lazar", "radu.marin"] },
  { reservation: 5, categories: ["VETERANS_35_PLUS"], participants: ["dan.voicu", "florin.matei", "catalin.ilie"] },
  { reservation: 6, categories: ["SENIOR", "VETERANS_35_PLUS"], participants: ["andrei.popescu", "george.nistor"] },
  { reservation: 7, categories: ["AGE_15_18"], participants: ["luca.preda", "matei.rusu", "david.oprea"] },
  { reservation: 8, categories: ["SENIOR"], maxPlayers: 8, participants: ["radu.marin", "mihai.stan", "bogdan.ene", "darius.lazar", "stefan.tudor"] },
  { reservation: 9, categories: ["SENIOR"], participants: ["george.nistor"] },
  { reservation: 10, categories: ["VETERANS_35_PLUS"], participants: ["florin.matei", "dan.voicu", "sorin.badea", "catalin.ilie"] },
  // Adăugate pentru rezervările cu durată la alegere: 1h, 2h, 3h și 2h seara târziu.
  { reservation: 19, categories: ["SENIOR"], maxPlayers: 10, participants: ["alex.georgescu", "stefan.tudor", "darius.lazar", "vlad.constantin", "bogdan.ene", "george.nistor", "radu.marin", "mihai.stan", "cristi.dumitru"] },
  { reservation: 20, categories: ["SENIOR"], maxPlayers: 12, participants: ["vlad.constantin", "andrei.popescu", "darius.lazar"] },
  { reservation: 21, categories: ["SENIOR"], maxPlayers: 14, participants: ["cristi.dumitru", "george.nistor", "alex.georgescu", "mihai.stan", "radu.marin", "stefan.tudor"] },
  { reservation: 22, categories: ["SENIOR"], participants: ["bogdan.ene", "andrei.popescu"] },
  { reservation: 23, categories: ["AGE_15_18"], maxPlayers: 10, participants: ["matei.rusu", "luca.preda", "david.oprea"] },
];

/**
 * US-19/US-20: campionate demo, create de organizator, pentru categorii de vârstă diferite.
 * `start`/`end` sunt zile față de azi. Includ un campionat plin, unul în desfășurare și unul încheiat,
 * ca filtrul de eligibilitate să arate toate motivele (ex. pentru andrei.popescu, Seniori).
 */
type DemoChampionship = {
  name: string; categories: MatchAgeCategory[]; start: number; end: number; max: number;
  rules: string; prizes: string; participants: string[];
};
const championships: DemoChampionship[] = [
  { name: "Liga de Iarnă Seniori", categories: ["SENIOR"], start: 14, end: 60, max: 16,
    rules: "Meciuri 6+1, câte 2 reprize de 25 de minute. Fiecare echipă joacă o dată cu toate celelalte.",
    prizes: "Trofeu și 1.500 RON pentru locul 1", participants: ["mihai.stan", "alex.georgescu", "cristi.dumitru", "george.nistor"] },
  { name: "Cupa Primăverii 18+", categories: ["AGE_18_21", "SENIOR"], start: 90, end: 120, max: 32,
    rules: "Grupe de câte 4 echipe, apoi eliminare directă. Lotul are minimum 8 jucători.",
    prizes: "Cupă, medalii și echipament pentru câștigători", participants: ["bogdan.ene", "stefan.tudor"] },
  { name: "Cupa Under 21", categories: ["AGE_18_21"], start: 30, end: 60, max: 8,
    rules: "Doar jucători de 18–20 de ani. Meciuri de 2 x 20 de minute.",
    prizes: "Medalii și o masă festivă", participants: [] },
  { name: "Cupa Veteranilor București", categories: ["VETERANS_35_PLUS"], start: 21, end: 45, max: 8,
    rules: "Fair-play înainte de toate. Schimbări nelimitate, meciuri de 2 x 20 de minute.",
    prizes: "Trofeu și 800 RON", participants: ["dan.voicu", "florin.matei", "catalin.ilie"] },
  { name: "Turneul Juniorilor", categories: ["AGE_12_15", "AGE_15_18"], start: 10, end: 30, max: 12,
    rules: "Cu acordul părinților pentru jucătorii sub 16 ani. Meciuri de 2 x 20 de minute.",
    prizes: "Medalii pentru toți participanții, cupă pentru primele 3 echipe", participants: ["luca.preda", "matei.rusu"] },
  { name: "Mini-Liga Copiilor", categories: ["UNDER_12"], start: 20, end: 40, max: 8,
    rules: "Meciuri 5+1 pe jumătate de teren, câte 2 reprize de 15 minute.",
    prizes: "Diplome și mingi de fotbal", participants: [] },
  // Plin: 8 din 8, ca andrei.popescu să vadă motivul „Nu mai sunt locuri libere.”
  { name: "Super Cupa Sectorului 3", categories: ["SENIOR"], start: 7, end: 9, max: 8,
    rules: "Turneu de weekend, eliminare directă. Meciuri de 2 x 15 minute.",
    prizes: "Trofeu și 500 RON",
    participants: ["mihai.stan", "alex.georgescu", "vlad.constantin", "cristi.dumitru", "bogdan.ene", "stefan.tudor", "george.nistor", "darius.lazar"] },
  // În desfășurare
  { name: "Campionatul de Toamnă", categories: ["SENIOR"], start: -20, end: 10, max: 16,
    rules: "Campionat în sistem tur-retur, meciurile se joacă în weekend.",
    prizes: "Trofeu și 1.000 RON", participants: ["andrei.popescu", "mihai.stan", "vlad.constantin", "darius.lazar"] },
  // Încheiat
  { name: "Cupa de Vară", categories: ["SENIOR", "VETERANS_35_PLUS"], start: -150, end: -120, max: 16,
    rules: "Turneu de vară pe terenurile din Sectorul 1.",
    prizes: "Trofeu și medalii", participants: ["alex.georgescu", "dan.voicu", "sorin.badea"] },
];

const email = (key: string) => `${key}@${DEMO_DOMAIN}`;

/** Ziua de azi în București, ca dată `@db.Date` (miezul nopții UTC). */
function bucharestToday(): Date {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: FIELD_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date()).map(({ type, value }) => [type, value]));
  return new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)));
}

const addDays = (date: Date, days: number) => new Date(date.getTime() + days * 86_400_000);
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

async function main() {
  const removed = await prisma.user.deleteMany({ where: { email: { endsWith: `@${DEMO_DOMAIN}` } } });
  if (removed.count) console.log(`Șterse ${removed.count} conturi demo vechi.`);

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const userIds = new Map<string, string>();
  for (const user of users) {
    const [firstName, lastName] = user.name.split(" ");
    const names = { firstName, lastName, nickname: user.nickname ?? null };
    const created = await prisma.user.create({ data: {
      email: email(user.key), passwordHash, role: user.role, ...names, name: buildDisplayName(names),
      dateOfBirth: new Date(`${user.birth}T00:00:00.000Z`),
      preferredPosition: user.position, dominantFoot: user.foot, phoneNumber: user.phone,
      rankPoints: user.rank ?? INITIAL_RANK,
    } });
    userIds.set(user.key, created.id);
  }

  const today = bucharestToday();
  const fieldIds = new Map<string, string>();
  const fieldAdmins = new Map<string, string>();
  for (const field of fields) {
    const adminId = userIds.get(field.admin)!;
    const created = await prisma.teren.create({ data: {
      nume: field.name, adresa: field.address, sector: field.sector, numarJucatori: field.players, adminId,
      operatingHours: { create: { opensAt: field.opens, closesAt: field.closes } },
    } });
    fieldIds.set(field.key, created.id);
    fieldAdmins.set(field.key, adminId);
  }
  for (const block of blocks) {
    await prisma.fieldBlock.create({ data: {
      fieldId: fieldIds.get(block.field)!, date: addDays(today, block.day), startsAt: block.startsAt, endsAt: block.endsAt,
    } });
  }

  const reservationIds: string[] = [];
  for (const [index, item] of reservations.entries()) {
    const startsAt = toMinutes(item.at);
    const endsAt = startsAt + item.minutes;
    const field = fields.find((candidate) => candidate.key === item.field)!;
    if (startsAt < field.opens || endsAt > field.closes) throw new Error(`Intervalul ${item.field}/${item.day}/${item.at} e în afara programului.`);
    const date = addDays(today, item.day);
    const times = resolveSlotTimes({ date, startsAt, endsAt });
    if (!times) throw new Error(`Ora intervalului ${item.field}/${item.day}/${item.at} nu se poate rezolva.`);
    const createdAt = minutesAgo(60 * 24 * 3 - index * 180);
    const decidedAt = item.status === "PENDING" ? null : new Date(createdAt.getTime() + 90 * 60_000);
    const playerId = userIds.get(item.player)!;
    const label = `${date.toISOString().slice(0, 10)}, ${formatTime(startsAt)}–${formatTime(endsAt)}`;
    const reservation = await prisma.reservation.create({ data: {
      fieldId: fieldIds.get(item.field)!, playerId, date, startsAt, endsAt, ...times,
      status: item.status, createdAt, decidedAt,
    } });
    reservationIds.push(reservation.id);

    // Aceleași notificări pe care le-ar fi trimis cererea și decizia din aplicație.
    await prisma.notification.create({ data: {
      recipientId: fieldAdmins.get(item.field)!, reservationId: reservation.id, type: "RESERVATION_REQUESTED",
      message: `Cerere nouă de rezervare: ${label}. Este necesară aprobarea ta.`,
      createdAt, readAt: item.status === "PENDING" ? null : decidedAt,
    } });
    if (decidedAt) {
      const approved = item.status === "APPROVED";
      await prisma.notification.create({ data: {
        recipientId: playerId, reservationId: reservation.id,
        type: approved ? "RESERVATION_APPROVED" : "RESERVATION_REJECTED",
        message: `Rezervarea din ${label} a fost ${approved ? "aprobată" : "respinsă"}.`,
        createdAt: decidedAt, readAt: item.read ? decidedAt : null,
      } });
    }
  }

  const withMatch = new Set(matches.map((item) => item.reservation));
  const allMatches: DemoMatch[] = [...matches, ...reservations.flatMap((item, index): DemoMatch[] => withMatch.has(index) ? [] : [{
    reservation: index, participants: [],
    categories: [matchCategoryFromBirth(new Date(`${users.find((user) => user.key === item.player)!.birth}T00:00:00.000Z`))],
  }])];
  for (const item of allMatches) {
    const reservation = reservations[item.reservation];
    const field = fields.find((candidate) => candidate.key === reservation.field)!;
    const record = await prisma.reservation.findUniqueOrThrow({ where: { id: reservationIds[item.reservation] } });
    const { result } = item;
    // Înscrierile sunt în trecut și înainte de începutul meciului (contează la meciurile încheiate).
    const joinedBase = Math.min(Date.now(), record.startsAtUtc.getTime());
    const created = await prisma.match.create({ data: {
      reservationId: record.id, creatorId: record.playerId, startsAt: record.startsAtUtc, endsAt: record.endsAtUtc,
      maxPlayers: item.maxPlayers ?? field.players, ageCategories: item.categories,
      ...(result && {
        status: "FINISHED", scoreA: result.scoreA, scoreB: result.scoreB,
        resultSubmittedById: record.playerId, resultSubmittedAt: new Date(record.endsAtUtc.getTime() + 30 * 60_000),
      }),
      conversation: { create: {} },
      participants: { create: item.participants.map((key, order) => ({
        userId: userIds.get(key)!, joinedAt: new Date(joinedBase - (600 - order * 30) * 60_000),
        team: result ? (result.teamA.includes(key) ? "A" : "B") : null,
      })) },
    } });
    // US-16: la meciul finalizat se aplică variațiile de rank, cu aceeași formulă ca în aplicație.
    if (result) {
      const snapshot = item.participants.map((key) => ({
        userId: userIds.get(key)!, team: result.teamA.includes(key) ? "A" as const : "B" as const,
        rank: users.find((user) => user.key === key)!.rank ?? INITIAL_RANK,
      }));
      const changes = matchRankChanges(snapshot, result.scoreA, result.scoreB);
      for (const p of snapshot) {
        const change = changes.get(p.userId) ?? 0;
        await prisma.user.update({ where: { id: p.userId }, data: { rankPoints: p.rank + change } });
        await prisma.matchParticipant.update({
          where: { matchId_userId: { matchId: created.id, userId: p.userId } }, data: { rankBefore: p.rank, rankChange: change },
        });
      }
    }
  }

  for (const item of championships) {
    await prisma.championship.create({ data: {
      name: item.name, ageCategories: item.categories, startDate: addDays(today, item.start), endDate: addDays(today, item.end),
      maxParticipants: item.max, rules: item.rules, prizes: item.prizes, organizerId: userIds.get("radu.marin")!,
      participants: { create: item.participants.map((key) => ({ userId: userIds.get(key)! })) },
    } });
  }

  console.log(`Date demo create: ${users.length} conturi, ${fields.length} terenuri, ${blocks.length} intervale indisponibile, ` +
    `${reservations.length} rezervări, ${allMatches.length} meciuri, ${championships.length} campionate.`);
  console.log(`Parola tuturor conturilor demo: ${DEMO_PASSWORD}`);
  console.log(`  Jucător:              ${email("andrei.popescu")}`);
  console.log(`  Administrator teren:  ${email("ion.ionescu")}`);
  console.log(`  Organizator:          ${email("radu.marin")}`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
