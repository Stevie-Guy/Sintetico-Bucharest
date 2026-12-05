import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import type { UserRole } from "../../src/generated/prisma/enums";
import { generateSessionToken } from "../../src/modules/auth/session-token";

const app = createApp();
type Account = { id: string; token: string };
type Booking = { id: string; startsAtUtc: string; endsAtUtc: string };
let owner: Account, player: Account, otherPlayer: Account;
let fieldId: string, date: string, booking: Booking, nextHour: number;
const seniorDob = new Date(`${new Date().getUTCFullYear() - 25}-01-01T00:00:00Z`);

async function account(role: UserRole = "PLAYER", dateOfBirth: Date | null = seniorDob): Promise<Account> {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.com`, passwordHash: "unused", role, name: "Test", phoneNumber: "+40700000000", dateOfBirth } });
  const session = generateSessionToken();
  await prisma.session.create({ data: { tokenHash: session.tokenHash, userId: user.id, expiresAt: new Date(Date.now() + 3600000) } });
  return { id: user.id, token: `Bearer ${session.token}` };
}
const path = (suffix: string) => `/api/terenuri/${fieldId}/${suffix}`;
const decide = (id: string, status = "APPROVED") => request(app).patch(path(`reservations/${id}`)).set("Authorization", owner.token).send({ status });
async function reserve(user = player, approved = true): Promise<Booking> {
  const hour = nextHour++;
  const slot = await request(app).post(path("availability")).set("Authorization", owner.token)
    .send({ date, startsAt: `${hour}:00`, endsAt: `${hour + 1}:00` }).expect(201);
  const response = await request(app).post(path("reservations")).set("Authorization", user.token)
    .send({ availabilityId: slot.body.interval.id, expectedVersion: slot.body.interval.version }).expect(201);
  if (approved) await decide(response.body.reservation.id).expect(200);
  return response.body.reservation;
}
const create = (changes = {}, user = player, selected = booking) => request(app).post("/api/matches").set("Authorization", user.token)
  .send({ reservationId: selected.id, startsAt: selected.startsAtUtc, maxPlayers: 10, ageCategory: "SENIOR", ...changes });
const join = (id: string, user = otherPlayer) => request(app).post(`/api/matches/${id}/participants`).set("Authorization", user.token);
const cancel = (id: string, user = otherPlayer) => request(app).delete(`/api/matches/${id}/participants`).set("Authorization", user.token);
const list = (user = player, query = "") => request(app).get(`/api/matches${query}`).set("Authorization", user.token);
const eligible = (user = player, query = "") => request(app).get(`/api/matches/eligible-reservations${query}`).set("Authorization", user.token);
const details = (id: string, user = player) => request(app).get(`/api/matches/${id}`).set("Authorization", user.token);
const participants = (id: string, query = "") => request(app).get(`/api/matches/${id}/participants${query}`).set("Authorization", owner.token);

beforeEach(async () => {
  await prisma.user.deleteMany();
  owner = await account("FIELD_ADMIN"); player = await account(); otherPlayer = await account();
  date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10); nextHour = 12;
  fieldId = (await prisma.teren.create({ data: { adminId: owner.id, nume: "Teren test", adresa: "București", sector: "SECTOR_1", numarJucatori: 10 } })).id;
  await request(app).put(path("operating-hours")).set("Authorization", owner.token).send({ opensAt: "00:00", closesAt: "24:00" }).expect(200);
  booking = await reserve();
});
afterAll(async () => { await prisma.user.deleteMany(); await prisma.$disconnect(); });

describe("creare meci din rezervare aprobată", () => {
  it("salvează meciul, derivă terenul și ora finală, fără înscriere automată", async () => {
    const { body } = await create().expect(201);
    expect(body.warnings).toEqual([]);
    expect(body.match).toMatchObject({
      startsAt: booking.startsAtUtc, endsAt: booking.endsAtUtc, maxPlayers: 10, ageCategory: "SENIOR",
      creator: { id: player.id }, field: { id: fieldId, numarJucatori: 10 }, timeZone: "Europe/Bucharest",
      participantCount: 0, availablePlaces: 10, isFull: false,
    });
    expect(await prisma.match.count()).toBe(1);
    expect(await prisma.matchParticipant.count()).toBe(0);
    expect(JSON.stringify(body.match)).not.toMatch(/reservationId|playerId|email|phoneNumber|dateOfBirth|passwordHash|tokenHash/);
    expect((await eligible().expect(200)).body.reservations).toEqual([]);
    await join(body.match.id, player).expect(201);
  });

  it("numărul ales poate depăși recomandarea terenului, cu avertisment", async () => {
    const { body } = await create({ maxPlayers: 12 }).expect(201);
    expect(body.match.maxPlayers).toBe(12);
    expect(body.warnings[0].code).toBe("RECOMMENDED_PLAYERS_DIFFERENT");
  });

  it("două cereri simultane pentru aceeași rezervare creează exact un meci", async () => {
    const responses = await Promise.all([create(), create(), create()]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(responses.filter((r) => r.status === 409).map((r) => r.body.error.code)).toEqual(["RESERVATION_ALREADY_USED", "RESERVATION_ALREADY_USED"]);
    expect(await prisma.match.count()).toBe(1);
    const { id, createdAt, ...data } = await prisma.match.findFirstOrThrow();
    await expect(prisma.match.create({ data })).rejects.toMatchObject({ code: "P2002" });
  });

  it("același teren poate găzdui alt meci pe o rezervare diferită", async () => {
    await create().expect(201);
    const second = await reserve();
    await create({}, player, second).expect(201);
    expect(await prisma.match.count()).toBe(2);
  });

  it("verifică existența și proprietarul rezervării fără a o consuma", async () => {
    expect((await create({ reservationId: randomUUID() }).expect(404)).body.error.code).toBe("RESERVATION_NOT_FOUND");
    expect((await create({}, otherPlayer).expect(403)).body.error.code).toBe("RESERVATION_NOT_OWNED");
    expect(await prisma.match.count()).toBe(0);
    await create().expect(201);
  });

  it("nu acceptă rezervări PENDING sau REJECTED; după aprobare poate crea", async () => {
    const pending = await reserve(player, false);
    expect((await create({}, player, pending).expect(409)).body.error.code).toBe("RESERVATION_NOT_APPROVED");
    await decide(pending.id).expect(200);
    await create({}, player, pending).expect(201);
    const rejected = await reserve(player, false);
    await decide(rejected.id, "REJECTED").expect(200);
    expect((await create({}, player, rejected).expect(409)).body.error.code).toBe("RESERVATION_NOT_APPROVED");
  });

  it("validează ora viitoare și limitele intervalului rezervat", async () => {
    for (const startsAt of [new Date(Date.parse(booking.startsAtUtc) - 1).toISOString(), booking.endsAtUtc]) {
      expect((await create({ startsAt }).expect(400)).body.error.code).toBe("OUTSIDE_RESERVATION");
    }
    expect((await create({ startsAt: new Date(Date.now() - 1000).toISOString() }).expect(400)).body.error.code).toBe("MATCH_IN_PAST");
    expect(await prisma.match.count()).toBe(0);
    const later = new Date(Date.parse(booking.startsAtUtc) + 30 * 60000).toISOString();
    expect((await create({ startsAt: later }).expect(201)).body.match.startsAt).toBe(later);
  });

  it("respinge rezervările expirate, dar permite restul viitor al uneia începute", async () => {
    await prisma.reservation.update({ where: { id: booking.id }, data: {
      startsAtUtc: new Date(Date.now() - 7200000), endsAtUtc: new Date(Date.now() - 3600000),
    } });
    expect((await eligible().expect(200)).body.reservations).toEqual([]);
    await create({ startsAt: new Date(Date.now() + 60000).toISOString() }).expect(400);
    await prisma.reservation.update({ where: { id: booking.id }, data: { endsAtUtc: new Date(Date.now() + 3600000) } });
    expect((await eligible().expect(200)).body.reservations).toHaveLength(1);
    await create({ startsAt: new Date(Date.now() + 60000).toISOString() }).expect(201);
  });

  it("ora cu offset explicit reprezintă același instant UTC", async () => {
    const shifted = new Date(Date.parse(booking.startsAtUtc) + 2 * 3600000).toISOString().replace("Z", "+02:00");
    expect((await create({ startsAt: shifted }).expect(201)).body.match.startsAt).toBe(booking.startsAtUtc);
  });

  it("validează corpul și nu permite falsificarea creatorului sau a terenului", async () => {
    for (const changes of [{ maxPlayers: 0 }, { maxPlayers: "10" }, { ageCategory: "bad" }, { reservationId: "bad" }, { creatorId: otherPlayer.id }, { fieldId }, { endsAt: booking.endsAtUtc }]) {
      expect((await create(changes).expect(400)).body.error.code).toBe("VALIDATION_ERROR");
    }
    expect(await prisma.match.count()).toBe(0);
  });

  it("o eroare de salvare nu consumă rezervarea", async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE matches ADD CONSTRAINT test_reject_match CHECK (false) NOT VALID');
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await create().expect(500);
      expect(await prisma.match.count()).toBe(0);
    } finally {
      log.mockRestore();
      await prisma.$executeRawUnsafe('ALTER TABLE matches DROP CONSTRAINT test_reject_match');
    }
    expect((await eligible().expect(200)).body.reservations).toHaveLength(1);
    await create().expect(201);
  });

  it("baza refuză capacitatea zero și un interval gol chiar la scriere directă", async () => {
    const data = { reservationId: booking.id, creatorId: player.id, startsAt: new Date(booking.startsAtUtc), endsAt: new Date(booking.endsAtUtc), maxPlayers: 10, ageCategory: "SENIOR" as const };
    await expect(prisma.match.create({ data: { ...data, maxPlayers: 0 } })).rejects.toThrow();
    await expect(prisma.match.create({ data: { ...data, endsAt: data.startsAt } })).rejects.toThrow();
    expect(await prisma.match.count()).toBe(0);
  });
});

describe("selectorul de rezervări și lista de meciuri", () => {
  it("selectorul listează paginat numai rezervările proprii, aprobate și nefolosite", async () => {
    const second = await reserve();
    await reserve(otherPlayer);
    await reserve(player, false);
    const rejected = await reserve(player, false); await decide(rejected.id, "REJECTED").expect(200);
    const first = await eligible(player, "?pageSize=1").expect(200);
    expect(first.body).toMatchObject({ page: 1, pageSize: 1, hasMore: true });
    expect(first.body.reservations.map((r: Booking) => r.id)).toEqual([booking.id]);
    const last = await eligible(player, "?page=2&pageSize=1").expect(200);
    expect(last.body.hasMore).toBe(false);
    expect(last.body.reservations.map((r: Booking) => r.id)).toEqual([second.id]);
    await create().expect(201);
    expect((await eligible().expect(200)).body.reservations.map((r: Booking) => r.id)).toEqual([second.id]);
    await eligible(player, "?playerId=forged").expect(400);
    await eligible(owner).expect(403);
  });

  it("orice rol autentificat vede imediat meciul și detaliile fără date private", async () => {
    const { body } = await create().expect(201);
    for (const user of [owner, otherPlayer, await account("ADMIN"), await account("CHAMPIONSHIP_ORGANIZER")]) {
      const all = await list(user).expect(200);
      expect(all.body.matches[0].id).toBe(body.match.id);
      expect((await details(body.match.id, user).expect(200)).body.match).toEqual(body.match);
      expect(JSON.stringify(all.body)).not.toMatch(/reservationId|email|phoneNumber|dateOfBirth|passwordHash|tokenHash/);
    }
  });

  it("listează meciurile viitoare în ordine, paginat, inclusiv cele pline", async () => {
    const first = (await create({ maxPlayers: 1 }).expect(201)).body.match;
    await join(first.id).expect(201);
    const second = (await create({}, player, await reserve()).expect(201)).body.match;
    const page1 = await list(player, "?pageSize=1").expect(200);
    expect(page1.body.hasMore).toBe(true);
    expect(page1.body.matches[0]).toMatchObject({ id: first.id, isFull: true, availablePlaces: 0 });
    const page2 = await list(player, "?page=2&pageSize=1").expect(200);
    expect(page2.body.hasMore).toBe(false);
    expect(page2.body.matches[0].id).toBe(second.id);
    await prisma.match.update({ where: { id: first.id }, data: { startsAt: new Date(Date.now() - 1000) } });
    expect((await list().expect(200)).body.matches.map((m: { id: string }) => m.id)).toEqual([second.id]);
    await details(first.id).expect(200);
    expect((await list(player, "?page=99").expect(200)).body.matches).toEqual([]);
  });

  it("validează identificatorii, paginarea și autentificarea pe toate citirile", async () => {
    for (const url of ["/api/matches", "/api/matches/eligible-reservations", `/api/matches/${randomUUID()}`, `/api/matches/${randomUUID()}/participants`]) {
      await request(app).get(url).expect(401);
    }
    await list(player, "?pageSize=101").expect(400);
    await list(player, "?page=0").expect(400);
    await details("bad").expect(400);
    await details(randomUUID()).expect(404);
    await participants("bad").expect(400);
    await participants(randomUUID()).expect(404);
  });

  it("crearea cere rol de jucător; organizatorul și ADMIN păstrează regulile de proprietate", async () => {
    await request(app).post("/api/matches").send({}).expect(401);
    await create({}, owner).expect(403);
    for (const role of ["CHAMPIONSHIP_ORGANIZER", "ADMIN"] as const) {
      const user = await account(role);
      await create({}, user).expect(403);
      const own = await reserve(user);
      const created = (await create({}, user, own).expect(201)).body.match;
      await join(created.id, user).expect(201);
    }
  });
});

describe("înscrieri și limita locurilor", () => {
  it("înscrie o singură dată, actualizează locurile și afișează participantul", async () => {
    const match = (await create({ maxPlayers: 2 }).expect(201)).body.match;
    const result = await join(match.id).expect(201);
    expect(result.body.match).toMatchObject({ participantCount: 1, availablePlaces: 1, isFull: false });
    expect((await join(match.id).expect(409)).body.error.code).toBe("ALREADY_JOINED");
    const roster = await participants(match.id).expect(200);
    expect(roster.body.participants[0].user).toEqual({ id: otherPlayer.id, name: "Test" });
    expect(JSON.stringify(roster.body)).not.toMatch(/email|phoneNumber|dateOfBirth|passwordHash|tokenHash/);
    expect((await details(match.id).expect(200)).body.match.participantCount).toBe(1);
    await expect(prisma.matchParticipant.create({ data: { matchId: match.id, userId: otherPlayer.id } })).rejects.toMatchObject({ code: "P2002" });
  });

  it("două persoane concurente pentru ultimul loc: exact una reușește", async () => {
    const match = (await create({ maxPlayers: 1 }).expect(201)).body.match;
    const responses = await Promise.all([join(match.id, player), join(match.id, otherPlayer)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(responses.find((r) => r.status === 409)?.body.error.code).toBe("MATCH_FULL");
    expect(await prisma.matchParticipant.count({ where: { matchId: match.id } })).toBe(1);
    expect((await details(match.id).expect(200)).body.match).toMatchObject({ participantCount: 1, availablePlaces: 0, isFull: true });
    const late = await account();
    expect((await join(match.id, late).expect(409)).body.error.code).toBe("MATCH_FULL");
  });

  it("reîncercări simultane ale aceleiași persoane nu consumă două locuri", async () => {
    const match = (await create({ maxPlayers: 2 }).expect(201)).body.match;
    const responses = await Promise.all([join(match.id), join(match.id)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(responses.find((r) => r.status === 409)?.body.error.code).toBe("ALREADY_JOINED");
    expect(await prisma.matchParticipant.count()).toBe(1);
  });

  it("păstrează capacitatea la un val de cereri și paginează participanții", async () => {
    const match = (await create({ maxPlayers: 2 }).expect(201)).body.match;
    const users = [player, otherPlayer, await account(), await account(), await account()];
    const responses = await Promise.all(users.map((user) => join(match.id, user)));
    expect(responses.map((r) => r.status).sort()).toEqual([201, 201, 409, 409, 409]);
    const first = await participants(match.id, "?pageSize=1").expect(200);
    const second = await participants(match.id, "?page=2&pageSize=1").expect(200);
    expect(first.body.hasMore).toBe(true); expect(second.body.hasMore).toBe(false);
    expect(first.body.participants[0].user.id).not.toBe(second.body.participants[0].user.id);
    await participants(match.id, "?pageSize=101").expect(400);
  });

  it("nu înscrie după început sau la un meci inexistent", async () => {
    const match = (await create().expect(201)).body.match;
    await prisma.match.update({ where: { id: match.id }, data: { startsAt: new Date(Date.now() - 1000) } });
    expect((await join(match.id).expect(409)).body.error.code).toBe("MATCH_STARTED");
    expect((await join(randomUUID()).expect(404)).body.error.code).toBe("MATCH_NOT_FOUND");
    await join("bad").expect(400);
    expect(await prisma.matchParticipant.count()).toBe(0);
  });

  it("cere profilul cu data nașterii și categoria potrivită", async () => {
    const match = (await create({ ageCategory: "VETERANS_35_PLUS" }).expect(201)).body.match;
    expect((await join(match.id).expect(403)).body.error.code).toBe("AGE_CATEGORY_MISMATCH");
    const incomplete = await account("PLAYER", null);
    expect((await join(match.id, incomplete).expect(400)).body.error.code).toBe("DATE_OF_BIRTH_REQUIRED");
    const veteran = await account("PLAYER", new Date("1980-01-01"));
    await join(match.id, veteran).expect(201);
    expect(await prisma.matchParticipant.count()).toBe(1);
  });

  it("cere autentificare, rol de jucător și identitate din sesiune", async () => {
    const match = (await create().expect(201)).body.match;
    await request(app).post(`/api/matches/${match.id}/participants`).expect(401);
    await join(match.id, owner).expect(403);
    await join(match.id).send({ userId: player.id }).expect(400);
    expect(await prisma.matchParticipant.count()).toBe(0);
  });

  it("anulează înscrierea, eliberează locul și recalculează rank-ul mediu", async () => {
    await prisma.user.update({ where: { id: player.id }, data: { rankPoints: 300 } });
    await prisma.user.update({ where: { id: otherPlayer.id }, data: { rankPoints: 900 } });
    const match = (await create({ maxPlayers: 2 }).expect(201)).body.match;
    await join(match.id, player).expect(201);
    await join(match.id, otherPlayer).expect(201);
    expect((await details(match.id).expect(200)).body.match).toMatchObject({
      participantCount: 2, availablePlaces: 0, isFull: true, averageRank: 600,
    });

    const response = await cancel(match.id, otherPlayer).expect(200);
    expect(response.body.match).toMatchObject({
      participantCount: 1, availablePlaces: 1, isFull: false, averageRank: 300,
    });
    expect((await participants(match.id).expect(200)).body.participants.map((p: { user: { id: string } }) => p.user.id))
      .toEqual([player.id]);
  });

  it("refuză anularea dacă jucătorul nu este înscris sau meciul a început", async () => {
    const match = (await create().expect(201)).body.match;
    expect((await cancel(match.id, player).expect(409)).body.error.code).toBe("NOT_JOINED");

    await join(match.id, otherPlayer).expect(201);
    await prisma.match.update({ where: { id: match.id }, data: { startsAt: new Date(Date.now() - 1000) } });
    expect((await cancel(match.id).expect(409)).body.error.code).toBe("MATCH_STARTED");
    expect((await details(match.id).expect(200)).body.match.participantCount).toBe(1);
  });

  it("serializează anulările simultane ale aceleiași înscrieri", async () => {
    const match = (await create().expect(201)).body.match;
    await join(match.id).expect(201);

    const responses = await Promise.all([cancel(match.id), cancel(match.id)]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    expect(responses.find((response) => response.status === 409)?.body.error.code).toBe("NOT_JOINED");
    expect((await details(match.id).expect(200)).body.match).toMatchObject({
      participantCount: 0, availablePlaces: match.maxPlayers, isFull: false, averageRank: null,
    });
  });
});

describe("căutare și filtrare meciuri (US-09)", () => {
  const ids = (response: request.Response) => response.body.matches.map((m: { id: string }) => m.id);
  /** Al doilea teren, cu alt sector și un nume/adresă cu diacritice; rezervările următoare se fac pe el. */
  async function useSecondField() {
    fieldId = (await prisma.teren.create({ data: { adminId: owner.id, nume: "Baza Șincai", adresa: "Str. Ţepeş Vodă 50%", sector: "SECTOR_4", numarJucatori: 12 } })).id;
    await request(app).put(path("operating-hours")).set("Authorization", owner.token).send({ opensAt: "00:00", closesAt: "24:00" }).expect(200);
  }

  it("combină sectorul, categoria, ziua și căutarea; fără rezultate întoarce o listă goală", async () => {
    const first = (await create().expect(201)).body.match;
    const firstDay = date;
    await useSecondField();
    const second = (await create({ ageCategory: "U18" }, player, await reserve()).expect(201)).body.match;
    date = new Date(Date.now() + 15 * 86400000).toISOString().slice(0, 10);
    const third = (await create({}, player, await reserve()).expect(201)).body.match;

    expect(ids(await list(player, "?sector=SECTOR_4").expect(200))).toEqual([second.id, third.id]);
    expect(ids(await list(player, "?sector=SECTOR_4&ageCategory=SENIOR").expect(200))).toEqual([third.id]);
    expect(ids(await list(player, `?date=${firstDay}`).expect(200))).toEqual([first.id, second.id]);
    expect(ids(await list(player, `?date=${firstDay}&sector=SECTOR_4&ageCategory=U18`).expect(200))).toEqual([second.id]);
    expect(ids(await list(player, "?q=sincai").expect(200))).toEqual([second.id, third.id]);
    expect(ids(await list(player, `?q=${encodeURIComponent("ȚEPEȘ")}`).expect(200))).toEqual([second.id, third.id]);
    expect(ids(await list(player, `?q=${encodeURIComponent("50%")}`).expect(200))).toEqual([second.id, third.id]);
    // „%” și „_” se caută literal, nu ca wildcard: „i%5” ar găsi „Șincai … 50” dacă „%” ar fi wildcard.
    expect(ids(await list(player, `?q=${encodeURIComponent("i%5")}`).expect(200))).toEqual([]);
    expect(ids(await list(player, "?q=sinc_i").expect(200))).toEqual([]);
    expect(ids(await list(player, "?q=bucuresti").expect(200))).toEqual([first.id]);
    expect(ids(await list(player, "?q=%20%20").expect(200))).toEqual([first.id, second.id, third.id]);

    const empty = await list(player, "?sector=SECTOR_4&ageCategory=U12").expect(200);
    expect(empty.body).toEqual({ matches: [], page: 1, pageSize: 20, hasMore: false });
    const paged = await list(player, "?sector=SECTOR_4&pageSize=1").expect(200);
    expect(paged.body).toMatchObject({ hasMore: true });
    expect(paged.body.matches[0]).toMatchObject({ id: second.id, field: { nume: "Baza Șincai", sector: "SECTOR_4" }, participantCount: 0 });
  });

  it("filtrează după ocupare: cu locuri libere, aproape pline (1–2 locuri) și aproape goale (1–2 participanți)", async () => {
    const players = await Promise.all(Array.from({ length: 5 }, () => account()));
    const withPlayers = async (maxPlayers: number, count: number) => {
      const match = (await create({ maxPlayers }, player, await reserve()).expect(201)).body.match;
      for (const user of players.slice(0, count)) await join(match.id, user).expect(201);
      return match.id as string;
    };
    const empty = (await create().expect(201)).body.match.id as string;
    const twoOfTen = await withPlayers(10, 2);
    const threeOfTen = await withPlayers(10, 3);
    const oneOfThree = await withPlayers(3, 1);
    const fourOfFive = await withPlayers(5, 4);
    const full = await withPlayers(2, 2);

    expect(ids(await list().expect(200))).toEqual([empty, twoOfTen, threeOfTen, oneOfThree, fourOfFive, full]);
    expect(ids(await list(player, "?occupancy=FREE").expect(200))).toEqual([empty, twoOfTen, threeOfTen, oneOfThree, fourOfFive]);
    expect(ids(await list(player, "?occupancy=ALMOST_FULL").expect(200))).toEqual([oneOfThree, fourOfFive]);
    expect(ids(await list(player, "?occupancy=ALMOST_EMPTY").expect(200))).toEqual([twoOfTen, oneOfThree]);
    expect(ids(await list(player, "?occupancy=ALMOST_EMPTY&ageCategory=U18").expect(200))).toEqual([]);
  });

  it("refuză filtrele invalide cu 400", async () => {
    for (const query of ["?sector=SECTOR_9", "?occupancy=EMPTY", "?date=2027-02-30", `?q=${"x".repeat(101)}`, "?ageCategory=Seniori", "?rank=1000"]) {
      const response = await list(player, query).expect(400);
      expect(response.body.error.code).toBe("VALIDATION_ERROR");
    }
  });
});

describe("rezultatul meciului (US-14)", () => {
  let matchId: string, third: Account;
  const HOUR = 3600000;
  const submit = (body: object, user = player, id = matchId) => request(app).post(`/api/matches/${id}/result`).set("Authorization", user.token).send(body);
  const correct = (body: object, user: Account, id = matchId) => request(app).put(`/api/matches/${id}/result`).set("Authorization", user.token).send(body);
  const ended = (user = player, query = "") => request(app).get(`/api/matches/ended${query}`).set("Authorization", user.token);
  /** Mută meciul în trecut: s-a terminat acum `msAgo` milisecunde. */
  const endMatch = (msAgo: number, id = matchId) => prisma.match.update({ where: { id }, data: {
    startsAt: new Date(Date.now() - msAgo - HOUR), endsAt: new Date(Date.now() - msAgo),
  } });
  const teams = () => ({ scoreA: 4, scoreB: 2, teamA: [otherPlayer.id], teamB: [third.id] });
  const teamOf = (listed: { user: { id: string }; team: string | null }[]) => Object.fromEntries(listed.map((p) => [p.user.id, p.team]));
  const ids = (response: request.Response) => response.body.matches.map((m: { id: string }) => m.id);

  beforeEach(async () => {
    third = await account();
    matchId = (await create().expect(201)).body.match.id;
    await join(matchId, otherPlayer).expect(201);
    await join(matchId, third).expect(201);
  });

  it("creatorul introduce rezultatul după final; meciul devine FINISHED, cu echipele salvate", async () => {
    expect(teamOf((await participants(matchId).expect(200)).body.participants)).toEqual({ [otherPlayer.id]: null, [third.id]: null });
    await endMatch(60000);
    const { body } = await submit(teams()).expect(201);
    expect(body.match).toMatchObject({
      id: matchId, status: "FINISHED",
      result: { scoreA: 4, scoreB: 2, submittedBy: { id: player.id }, correctedAt: null },
    });
    expect((await details(matchId).expect(200)).body.match.result).toEqual(body.match.result);
    expect(teamOf((await participants(matchId).expect(200)).body.participants)).toEqual({ [otherPlayer.id]: "A", [third.id]: "B" });
  });

  it("nu se poate introduce înainte de ora de final", async () => {
    expect((await submit(teams()).expect(409)).body.error.code).toBe("MATCH_NOT_ENDED");
    expect((await details(matchId).expect(200)).body.match).toMatchObject({ status: "SCHEDULED", result: null });
  });

  it("participanții introduc rezultatul doar după 2 ore de la final; cei neînscriși niciodată", async () => {
    await endMatch(HOUR);
    expect((await submit(teams(), otherPlayer).expect(403)).body.error.code).toBe("CREATOR_PRIORITY");
    const outsider = await account();
    await endMatch(3 * HOUR);
    expect((await submit(teams(), outsider).expect(403)).body.error.code).toBe("NOT_MATCH_MEMBER");
    const { body } = await submit(teams(), third).expect(201);
    expect(body.match.result.submittedBy.id).toBe(third.id);
  });

  it("rezultatul introdus nu mai poate fi schimbat de jucători, nici prin cereri simultane", async () => {
    await endMatch(3 * HOUR);
    const responses = await Promise.all([submit(teams()), submit({ ...teams(), scoreA: 0 }, otherPlayer), submit(teams(), third)]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    expect(responses.filter((r) => r.status === 409).every((r) => r.body.error.code === "RESULT_ALREADY_SUBMITTED")).toBe(true);
    const saved = responses.find((r) => r.status === 201)?.body.match.result;
    await submit({ ...teams(), scoreA: 9 }).expect(409);
    expect((await details(matchId).expect(200)).body.match.result).toEqual(saved);
  });

  it("validează echipele față de participanți și corpul cererii", async () => {
    await endMatch(60000);
    for (const body of [
      { ...teams(), teamB: [] },
      { ...teams(), teamB: [third.id, player.id] },
      { ...teams(), teamB: [otherPlayer.id] },
      { ...teams(), teamA: [otherPlayer.id, otherPlayer.id] },
    ]) {
      expect((await submit(body).expect(400)).body.error.code).toBe("INVALID_TEAMS");
    }
    for (const body of [{ ...teams(), scoreA: -1 }, { ...teams(), scoreB: "2" }, { ...teams(), status: "SCHEDULED" }, { scoreA: 1, scoreB: 1 }]) {
      expect((await submit(body).expect(400)).body.error.code).toBe("VALIDATION_ERROR");
    }
    expect((await details(matchId).expect(200)).body.match.status).toBe("SCHEDULED");
  });

  it("un meci cu mai puțin de 2 participanți nu poate primi rezultat", async () => {
    const lonely = (await create({}, player, await reserve()).expect(201)).body.match.id;
    await join(lonely, otherPlayer).expect(201);
    await endMatch(60000, lonely);
    expect((await submit({ scoreA: 1, scoreB: 0, teamA: [otherPlayer.id], teamB: [] }, player, lonely).expect(409)).body.error.code)
      .toBe("NOT_ENOUGH_PARTICIPANTS");
  });

  it("cere autentificare, rol de jucător, profil complet și un meci existent", async () => {
    await request(app).post(`/api/matches/${matchId}/result`).send(teams()).expect(401);
    await submit(teams(), owner).expect(403);
    expect((await submit(teams(), otherPlayer, randomUUID()).expect(404)).body.error.code).toBe("MATCH_NOT_FOUND");
    await submit(teams(), otherPlayer, "bad").expect(400);
    await prisma.user.update({ where: { id: player.id }, data: { phoneNumber: null } });
    expect((await submit(teams()).expect(403)).body.error.code).toBe("PROFILE_INCOMPLETE");
  });

  it("Administratorul corectează scorul și componența echipelor; ceilalți nu pot", async () => {
    const admin = await account("ADMIN");
    await endMatch(60000);
    expect((await correct(teams(), admin).expect(409)).body.error.code).toBe("RESULT_NOT_SUBMITTED");
    await submit(teams()).expect(201);
    for (const user of [player, otherPlayer, owner, await account("CHAMPIONSHIP_ORGANIZER")]) {
      await correct(teams(), user).expect(403);
    }
    const { body } = await correct({ scoreA: 1, scoreB: 1, teamA: [third.id], teamB: [otherPlayer.id] }, admin).expect(200);
    expect(body.match).toMatchObject({ status: "FINISHED", result: { scoreA: 1, scoreB: 1, submittedBy: { id: player.id } } });
    expect(body.match.result.correctedAt).not.toBeNull();
    expect(teamOf((await participants(matchId).expect(200)).body.participants)).toEqual({ [otherPlayer.id]: "B", [third.id]: "A" });
    expect((await correct({ ...teams(), teamB: [] }, admin).expect(400)).body.error.code).toBe("INVALID_TEAMS");
    expect((await details(matchId).expect(200)).body.match.result.scoreA).toBe(1);
  });

  it("baza de date refuză un meci FINISHED fără scor", async () => {
    await expect(prisma.match.update({ where: { id: matchId }, data: { status: "FINISHED" } })).rejects.toThrow();
  });

  it("lista meciurilor încheiate: create sau jucate de mine; toate doar pentru Administrator", async () => {
    const outsider = await account();
    const other = (await create({}, otherPlayer, await reserve(otherPlayer)).expect(201)).body.match.id;
    const future = (await create({}, player, await reserve()).expect(201)).body.match.id;
    await endMatch(HOUR);
    await endMatch(2 * HOUR, other);
    expect(ids(await ended(player).expect(200))).toEqual([matchId]);
    expect(ids(await ended(otherPlayer).expect(200))).toEqual([matchId, other]);
    expect(ids(await ended(third).expect(200))).toEqual([matchId]);
    expect(ids(await ended(outsider).expect(200))).toEqual([]);
    expect((await ended(player, "?scope=all").expect(403)).body.error.code).toBe("FORBIDDEN");
    const all = await ended(await account("ADMIN"), "?scope=all&pageSize=1").expect(200);
    expect(all.body.hasMore).toBe(true);
    expect(ids(all)).toEqual([matchId]);
    expect(ids(await ended(player).expect(200))).not.toContain(future);
    await ended(player, "?scope=bad").expect(400);
    await request(app).get("/api/matches/ended").expect(401);
  });
});

describe("rank-ul jucătorilor și al meciului (US-12, US-13, US-15, US-16)", () => {
  let matchId: string, third: Account, admin: Account;
  const setRank = (user: Account, rankPoints: number) => prisma.user.update({ where: { id: user.id }, data: { rankPoints } });
  const rankOf = async (user: Account) => (await prisma.user.findUniqueOrThrow({ where: { id: user.id } })).rankPoints;
  const profile = (user: Account) => request(app).get("/api/profile").set("Authorization", user.token);
  const submit = (body: object, user = player) => request(app).post(`/api/matches/${matchId}/result`).set("Authorization", user.token).send(body);
  const correct = (body: object) => request(app).put(`/api/matches/${matchId}/result`).set("Authorization", admin.token).send(body);
  const endMatch = () => prisma.match.update({ where: { id: matchId }, data: {
    startsAt: new Date(Date.now() - 2 * 3600000), endsAt: new Date(Date.now() - 60000),
  } });
  const gapOf = async () => Object.fromEntries((await participants(matchId).expect(200)).body.participants
    .map((p: { user: { id: string }; rankGap: string | null }) => [p.user.id, p.rankGap]));

  beforeEach(async () => {
    third = await account();
    admin = await account("ADMIN");
    matchId = (await create().expect(201)).body.match.id;
  });

  it("contul nou pornește de la 0 puncte; profilul arată rank-ul (poziția după puncte printre toți jucătorii)", async () => {
    const { body } = await profile(player).expect(200);
    expect(body.user.rank).toEqual({ points: 0, position: 1 });
    expect(body.user).not.toHaveProperty("rankPoints");
    await setRank(otherPlayer, 100);
    await setRank(third, 100);
    expect((await profile(player).expect(200)).body.user.rank).toEqual({ points: 0, position: 3 });
    expect((await profile(third).expect(200)).body.user.rank).toEqual({ points: 100, position: 1 });
    // Administratorul de teren nu joacă meciuri, deci nu are rank, iar punctele lui nu contează pentru ceilalți.
    await setRank(owner, 500);
    expect((await profile(owner).expect(200)).body.user.rank).toEqual({ points: 500, position: null });
    expect((await profile(third).expect(200)).body.user.rank.position).toBe(1);
  });

  it("rank-ul mediu: indisponibil fără participanți, recalculat la fiecare înscriere", async () => {
    expect((await details(matchId).expect(200)).body.match.averageRank).toBeNull();
    await setRank(otherPlayer, 900);
    await join(matchId, otherPlayer).expect(201);
    expect((await details(matchId).expect(200)).body.match.averageRank).toBe(900);
    await setRank(third, 1250);
    const joined = await join(matchId, third).expect(201);
    expect(joined.body.match.averageRank).toBe(1075);
    expect((await list().expect(200)).body.matches[0].averageRank).toBe(1075);
    // Anularea unei înscrieri (fără rută încă) se reflectă la următoarea citire.
    await prisma.matchParticipant.delete({ where: { matchId_userId: { matchId, userId: third.id } } });
    expect((await details(matchId).expect(200)).body.match.averageRank).toBe(900);
  });

  it("semnalează în lobby jucătorii cu cel puțin 200 (o săgeată) sau 500 (două) de puncte față de medie, fără să le arate punctele", async () => {
    await setRank(otherPlayer, 700);
    await setRank(third, 1300);
    await join(matchId, otherPlayer).expect(201);
    await join(matchId, third).expect(201);
    expect(await gapOf()).toEqual({ [otherPlayer.id]: "BELOW", [third.id]: "ABOVE" });
    const fourth = await account();
    await setRank(fourth, 1000);
    await join(matchId, fourth).expect(201);
    expect(await gapOf()).toEqual({ [otherPlayer.id]: "BELOW", [third.id]: "ABOVE", [fourth.id]: null });
    const fifth = await account();
    await setRank(fifth, 2500);
    await join(matchId, fifth).expect(201);
    // Media e acum 1375.
    expect(await gapOf()).toEqual({ [otherPlayer.id]: "FAR_BELOW", [third.id]: null, [fourth.id]: "BELOW", [fifth.id]: "FAR_ABOVE" });
    const listed = (await participants(matchId).expect(200)).body.participants;
    expect(listed[0].user).toEqual({ id: otherPlayer.id, name: "Test" });
  });

  it("după rezultat, rank-urile se actualizează după media meciului; media și semnalele rămân cele dinainte de meci", async () => {
    await setRank(otherPlayer, 800);
    await setRank(third, 1200);
    await join(matchId, otherPlayer).expect(201);
    await join(matchId, third).expect(201);
    await endMatch();
    await submit({ scoreA: 3, scoreB: 1, teamA: [otherPlayer.id], teamB: [third.id] }).expect(201);
    // Media e 1000: cel de sub medie câștigă mai mult, cel de peste medie pierde mai mult.
    expect(await rankOf(otherPlayer)).toBe(846);
    expect(await rankOf(third)).toBe(1154);
    expect((await details(matchId).expect(200)).body.match.averageRank).toBe(1000);
    expect(await gapOf()).toEqual({ [otherPlayer.id]: "BELOW", [third.id]: "ABOVE" });
    // Creatorul nu e înscris, deci punctele lui nu se schimbă.
    expect(await rankOf(player)).toBe(0);
  });

  it("corectarea Administratorului anulează variațiile vechi și le aplică pe cele noi", async () => {
    await setRank(otherPlayer, 1000);
    await setRank(third, 1000);
    await join(matchId, otherPlayer).expect(201);
    await join(matchId, third).expect(201);
    await endMatch();
    await submit({ scoreA: 2, scoreB: 0, teamA: [otherPlayer.id], teamB: [third.id] }).expect(201);
    expect([await rankOf(otherPlayer), await rankOf(third)]).toEqual([1030, 970]);
    await correct({ scoreA: 0, scoreB: 2, teamA: [otherPlayer.id], teamB: [third.id] }).expect(200);
    expect([await rankOf(otherPlayer), await rankOf(third)]).toEqual([970, 1030]);
    await correct({ scoreA: 1, scoreB: 1, teamA: [third.id], teamB: [otherPlayer.id] }).expect(200);
    expect([await rankOf(otherPlayer), await rankOf(third)]).toEqual([1000, 1000]);
  });

  it("rank-ul nu devine negativ", async () => {
    await setRank(otherPlayer, 3);
    await setRank(third, 3);
    await join(matchId, otherPlayer).expect(201);
    await join(matchId, third).expect(201);
    await endMatch();
    await submit({ scoreA: 1, scoreB: 0, teamA: [third.id], teamB: [otherPlayer.id] }).expect(201);
    expect([await rankOf(otherPlayer), await rankOf(third)]).toEqual([0, 33]);
    await expect(setRank(otherPlayer, -1)).rejects.toThrow();
  });

  it("actualizarea e atomică: dacă un jucător nu poate fi actualizat, nu se salvează nici rezultatul", async () => {
    await join(matchId, otherPlayer).expect(201);
    await join(matchId, third).expect(201);
    await endMatch();
    // Un trigger de test refuză actualizarea punctelor celui de-al doilea jucător, după ce primul a fost scris.
    await prisma.$executeRawUnsafe(`CREATE OR REPLACE FUNCTION fail_rank() RETURNS trigger AS $$
      BEGIN IF NEW.id = '${third.id}' THEN RAISE EXCEPTION 'test'; END IF; RETURN NEW; END $$ LANGUAGE plpgsql`);
    await prisma.$executeRawUnsafe("CREATE TRIGGER fail_rank BEFORE UPDATE OF rank_points ON users FOR EACH ROW EXECUTE FUNCTION fail_rank()");
    try {
      await submit({ scoreA: 1, scoreB: 0, teamA: [otherPlayer.id], teamB: [third.id] }).expect(500);
    } finally {
      await prisma.$executeRawUnsafe("DROP TRIGGER fail_rank ON users");
      await prisma.$executeRawUnsafe("DROP FUNCTION fail_rank");
    }
    expect([await rankOf(otherPlayer), await rankOf(third)]).toEqual([0, 0]);
    expect((await details(matchId).expect(200)).body.match).toMatchObject({ status: "SCHEDULED", result: null });
  });
});

describe("detaliile unui participant", () => {
  const playerDetails = (matchId: string, userId: string, user: Account) =>
    request(app).get(`/api/matches/${matchId}/participants/${userId}`).set("Authorization", user.token);
  let matchId: string;

  beforeEach(async () => {
    matchId = (await create().expect(201)).body.match.id;
    await prisma.user.update({ where: { id: otherPlayer.id }, data: { preferredPosition: "ATACANT", dominantFoot: "STANGA", rankPoints: 150 } });
    await join(matchId, otherPlayer).expect(201);
  });

  it("oricine vede numele, poziția, piciorul și rank-ul; telefonul doar creatorul meciului și Administratorul", async () => {
    const stranger = await account();
    const { body } = await playerDetails(matchId, otherPlayer.id, stranger).expect(200);
    expect(body.player).toEqual({
      id: otherPlayer.id, name: "Test", preferredPosition: "ATACANT", dominantFoot: "STANGA", rank: { points: 150, position: 1 },
    });
    expect(JSON.stringify(body)).not.toMatch(/phoneNumber|email|dateOfBirth|rankPoints/);
    // Nici participantul însuși nu primește telefonul aici, dacă nu e creatorul.
    expect((await playerDetails(matchId, otherPlayer.id, otherPlayer).expect(200)).body.player).not.toHaveProperty("phoneNumber");
    for (const viewer of [player, await account("ADMIN")]) {
      expect((await playerDetails(matchId, otherPlayer.id, viewer).expect(200)).body.player.phoneNumber).toBe("+40700000000");
    }
  });

  it("refuză un cont care nu e înscris la meci și un meci inexistent", async () => {
    expect((await playerDetails(matchId, player.id, otherPlayer).expect(404)).body.error.code).toBe("PARTICIPANT_NOT_FOUND");
    expect((await playerDetails(randomUUID(), otherPlayer.id, player).expect(404)).body.error.code).toBe("MATCH_NOT_FOUND");
    await playerDetails(matchId, "nu-e-uuid", player).expect(400);
  });
});
