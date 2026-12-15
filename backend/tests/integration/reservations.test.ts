import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import type { UserRole } from "../../src/generated/prisma/enums";
import { generateSessionToken } from "../../src/modules/auth/session-token";

const app = createApp();
type Account = { id: string; token: string };
let owner: Account, otherOwner: Account, player: Account, otherPlayer: Account;
let fieldId: string, date: string;
const slot = { startsAt: "12:00", durationMinutes: 60, maxPlayers: 10, ageCategories: ["SENIOR"] };

async function account(role: UserRole): Promise<Account> {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.com`, passwordHash: "unused", role, name: "Test", firstName: "Test", lastName: "Test", phoneNumber: "+40700000000" } });
  const session = generateSessionToken();
  await prisma.session.create({ data: { tokenHash: session.tokenHash, userId: user.id, expiresAt: new Date(Date.now() + 3600000) } });
  return { id: user.id, token: `Bearer ${session.token}` };
}
const path = (suffix: string, field = fieldId) => `/api/terenuri/${field}/${suffix}`;
const book = (user = player, changes: object = {}, field = fieldId) => request(app).post(path("reservations", field))
  .set("Authorization", user.token).send({ date, ...slot, ...changes });
const decide = (id: string, status = "APPROVED", user = owner, field = fieldId) => request(app).patch(path(`reservations/${id}`, field))
  .set("Authorization", user.token).send({ status });
const freeStarts = async (duration = 60, day = date): Promise<string[]> =>
  (await request(app).get(path(`availability?date=${day}&duration=${duration}`)).set("Authorization", player.token).expect(200))
    .body.slots.map((item: { startsAt: string }) => item.startsAt);
const inbox = (user = owner, query = "") => request(app).get(`/api/notifications${query}`).set("Authorization", user.token);

beforeEach(async () => {
  await prisma.user.deleteMany();
  owner = await account("FIELD_ADMIN"); otherOwner = await account("FIELD_ADMIN");
  player = await account("PLAYER"); otherPlayer = await account("PLAYER");
  date = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  fieldId = (await prisma.teren.create({ data: { adminId: owner.id, nume: "Test", adresa: "București", sector: "SECTOR_1", numarJucatori: 10 } })).id;
  await request(app).put(path("operating-hours")).set("Authorization", owner.token).send({ opensAt: "10:00", closesAt: "16:00" }).expect(200);
});
afterAll(async () => { await prisma.user.deleteMany(); await prisma.$disconnect(); });

describe("alegerea duratei și rezervarea unui interval liber", () => {
  it("rezervă ora aleasă ca PENDING, o scoate din intervalele libere și notifică proprietarul", async () => {
    expect(await freeStarts()).toContain("12:00");
    const response = await book().expect(201);
    expect(response.body.reservation).toMatchObject({
      fieldId, playerId: player.id, status: "PENDING", decidedAt: null, date, startsAt: "12:00", endsAt: "13:00",
    });
    expect(response.body.reservation).not.toHaveProperty("availabilityId");
    const starts = await freeStarts();
    expect(starts).not.toContain("11:15");
    expect(starts).not.toContain("12:45");
    expect(starts).toContain("11:00");
    expect(starts).toContain("13:00");
    const notifications = await inbox().expect(200);
    expect(notifications.body.unreadCount).toBe(1);
    expect(notifications.body.notifications[0]).toMatchObject({ type: "RESERVATION_REQUESTED", reservationId: response.body.reservation.id });
    expect((await inbox(otherOwner).expect(200)).body.notifications).toEqual([]);
    expect((await book(otherPlayer).expect(409)).body.error.code).toBe("INTERVAL_RESERVED");
  });

  it.each([[60, "13:00"], [90, "13:30"], [120, "14:00"], [180, "15:00"]])(
    "rezervă %i minute (12:00–%s)", async (durationMinutes, endsAt) => {
      const { body } = await book(player, { durationMinutes }).expect(201);
      expect(body.reservation).toMatchObject({ startsAt: "12:00", endsAt });
    },
  );

  it("refuză orice suprapunere parțială cu o rezervare activă, dar acceptă intervalele adiacente", async () => {
    await book(player, { startsAt: "12:00", durationMinutes: 90 }).expect(201);
    for (const changes of [{ startsAt: "11:00", durationMinutes: 90 }, { startsAt: "13:15", durationMinutes: 60 }, { startsAt: "11:00", durationMinutes: 180 }]) {
      expect((await book(otherPlayer, changes).expect(409)).body.error.code).toBe("INTERVAL_RESERVED");
    }
    await book(otherPlayer, { startsAt: "10:30", durationMinutes: 90 }).expect(201);
    await book(otherPlayer, { startsAt: "13:30", durationMinutes: 120 }).expect(201);
  });

  it("nu rezervă peste un interval indisponibil sau în afara programului", async () => {
    await request(app).post(path("blocks")).set("Authorization", owner.token).send({ date, startsAt: "12:30", endsAt: "13:00" }).expect(201);
    expect((await book().expect(409)).body.error.code).toBe("INTERVAL_UNAVAILABLE");
    expect((await book(player, { startsAt: "09:45" }).expect(409)).body.error.code).toBe("INTERVAL_UNAVAILABLE");
    expect((await book(player, { startsAt: "14:00", durationMinutes: 180 }).expect(409)).body.error.code).toBe("INTERVAL_UNAVAILABLE");
    await book(player, { startsAt: "13:00", durationMinutes: 180 }).expect(201);
  });

  it("o singură cerere câștigă la rezervările simultane suprapuse, cu o singură notificare", async () => {
    const responses = await Promise.all([
      book(), book(otherPlayer, { startsAt: "12:30" }), book(player, { startsAt: "11:30", durationMinutes: 90 }), book(otherPlayer),
    ]);
    expect(responses.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await prisma.reservation.count()).toBe(1);
    expect(await prisma.notification.count()).toBe(1);
  });

  it("constrângerea PostgreSQL refuză o rezervare activă suprapusă chiar la scriere directă", async () => {
    await book().expect(201);
    const { id, createdAt, ...data } = await prisma.reservation.findFirstOrThrow();
    const shifted = { startsAtUtc: new Date(data.startsAtUtc.getTime() + 30 * 60000), endsAtUtc: new Date(data.endsAtUtc.getTime() + 30 * 60000) };
    await expect(prisma.reservation.create({ data: { ...data, ...shifted, playerId: otherPlayer.id } })).rejects.toThrow();
    // Cererile respinse nu ocupă terenul.
    await prisma.reservation.create({ data: { ...data, ...shifted, playerId: otherPlayer.id, status: "REJECTED", decidedAt: new Date() } });
    expect(await prisma.reservation.count()).toBe(2);
  });

  it("nu creează rezervarea dacă notificarea nu se poate salva", async () => {
    await prisma.$executeRawUnsafe('ALTER TABLE notifications ADD CONSTRAINT test_reject_notification CHECK (false) NOT VALID');
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await book().expect(500);
      expect(await prisma.reservation.count()).toBe(0);
      expect(await prisma.notification.count()).toBe(0);
    } finally {
      log.mockRestore();
      await prisma.$executeRawUnsafe('ALTER TABLE notifications DROP CONSTRAINT test_reject_notification');
    }
    expect(await freeStarts()).toContain("12:00");
  });

  it("nu rezervă intervale trecute sau ore locale inexistente la schimbarea orei", async () => {
    await request(app).put(path("operating-hours")).set("Authorization", owner.token).send({ opensAt: "00:00", closesAt: "24:00" }).expect(200);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    expect((await book(player, { date: yesterday }).expect(409)).body.error.code).toBe("INTERVAL_STARTED");
    expect((await book(player, { date: "2027-03-28", startsAt: "03:00" }).expect(400)).body.error.code).toBe("INVALID_LOCAL_TIME");
    expect(await prisma.reservation.count()).toBe(0);
  });

  it("nu rezervă pe un teren fără program", async () => {
    await request(app).delete(path("operating-hours")).set("Authorization", owner.token).expect(204);
    expect(await freeStarts()).toEqual([]);
    expect((await book().expect(409)).body.error.code).toBe("INTERVAL_UNAVAILABLE");
  });

  it("cere autentificare, rol de jucător și date valide", async () => {
    await request(app).post(path("reservations")).send({}).expect(401);
    await book(owner).expect(403);
    await book(player, {}, randomUUID()).expect(404);
    await book(player, { startsAt: "12:10" }).expect(400);
    await book(player, { durationMinutes: 45 }).expect(400);
    await book(player, { availabilityId: randomUUID() }).expect(400);
    await book(player, { playerId: otherPlayer.id, status: "APPROVED" }).expect(400);
    const organizer = await account("CHAMPIONSHIP_ORGANIZER");
    await book(organizer).expect(201);
  });
});

describe("aprobarea administratorului și notificările", () => {
  it("numai proprietarul aprobă; jucătorul primește o notificare și intervalul rămâne ocupat", async () => {
    const { body } = await book().expect(201);
    const id = body.reservation.id;
    await decide(id, "APPROVED", player).expect(403);
    await decide(id, "APPROVED", otherOwner).expect(403);
    await decide(id, "APPROVED", await account("ADMIN")).expect(403);
    const approved = await decide(id).expect(200);
    expect(approved.body.reservation.status).toBe("APPROVED");
    expect(approved.body.reservation.decidedAt).not.toBeNull();
    expect((await inbox(player).expect(200)).body.notifications[0].type).toBe("RESERVATION_APPROVED");
    expect(await freeStarts()).not.toContain("12:00");
    await book(otherPlayer).expect(409);
    await decide(id).expect(200);
    expect(await prisma.notification.count({ where: { recipientId: player.id } })).toBe(1);
    await decide(id, "REJECTED").expect(409);
  });

  it("respingerea eliberează intervalul și păstrează istoricul", async () => {
    const { body } = await book().expect(201);
    await decide(body.reservation.id, "REJECTED").expect(200);
    expect((await inbox(player).expect(200)).body.notifications[0].type).toBe("RESERVATION_REJECTED");
    expect(await freeStarts()).toContain("12:00");
    await book(otherPlayer).expect(201);
    expect(await prisma.reservation.count()).toBe(2);
    await decide(body.reservation.id, "APPROVED").expect(409);
  });

  it("deciziile simultane opuse nu se suprascriu", async () => {
    const { body } = await book().expect(201);
    const responses = await Promise.all([decide(body.reservation.id), decide(body.reservation.id, "REJECTED")]);
    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(await prisma.notification.count({ where: { recipientId: player.id } })).toBe(1);
  });

  it("repetarea simultană a aprobării este idempotentă", async () => {
    const { body } = await book().expect(201);
    const responses = await Promise.all([decide(body.reservation.id), decide(body.reservation.id)]);
    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(await prisma.notification.count({ where: { recipientId: player.id } })).toBe(1);
  });

  it("nu aprobă după început; validează ID-uri și decizii", async () => {
    const { body } = await book().expect(201);
    await prisma.reservation.update({ where: { id: body.reservation.id }, data: { startsAtUtc: new Date(Date.now() - 60000) } });
    expect((await decide(body.reservation.id).expect(409)).body.error.code).toBe("INTERVAL_STARTED");
    await decide(body.reservation.id, "PENDING").expect(400);
    await decide("invalid").expect(400);
    await decide(randomUUID()).expect(404);
    await decide(body.reservation.id, "REJECTED").expect(200);
  });

  it("decizia este anulată dacă notificarea către jucător eșuează", async () => {
    const { body } = await book().expect(201);
    await prisma.$executeRawUnsafe('ALTER TABLE notifications ADD CONSTRAINT test_reject_notification CHECK (false) NOT VALID');
    const log = jest.spyOn(console, "error").mockImplementation(() => {});
    try {
      await decide(body.reservation.id).expect(500);
      expect((await prisma.reservation.findUniqueOrThrow({ where: { id: body.reservation.id } })).status).toBe("PENDING");
    } finally {
      log.mockRestore();
      await prisma.$executeRawUnsafe('ALTER TABLE notifications DROP CONSTRAINT test_reject_notification');
    }
  });

  it("inbox-ul este privat, paginat și marcarea ca citit este idempotentă", async () => {
    await book().expect(201);
    const notifications = await inbox(owner, "?unreadOnly=true&pageSize=1").expect(200);
    const id = notifications.body.notifications[0].id;
    await request(app).patch(`/api/notifications/${id}/read`).set("Authorization", otherOwner.token).expect(404);
    await request(app).patch(`/api/notifications/${id}/read`).expect(401);
    await request(app).patch(`/api/notifications/${id}/read`).set("Authorization", owner.token).expect(204);
    const first = await prisma.notification.findUniqueOrThrow({ where: { id } });
    await request(app).patch(`/api/notifications/${id}/read`).set("Authorization", owner.token).expect(204);
    expect((await prisma.notification.findUniqueOrThrow({ where: { id } })).readAt).toEqual(first.readAt);
    const unread = await inbox(owner, "?unreadOnly=true").expect(200);
    expect(unread.body.unreadCount).toBe(0); expect(unread.body.notifications).toEqual([]);
    expect((await inbox().expect(200)).body.notifications).toHaveLength(1);
    await inbox(owner, "?unreadOnly=yes").expect(400);
    await inbox(owner, "?pageSize=101").expect(400);
    await request(app).patch('/api/notifications/invalid/read').set("Authorization", owner.token).expect(400);
  });
});

describe("accesul la liste", () => {
  it("listează doar rezervările proprii sau ale terenului administrat", async () => {
    const { body } = await book().expect(201);
    const mine = await request(app).get(`/api/reservations?status=PENDING&date=${date}`).set("Authorization", player.token).expect(200);
    expect(mine.body.reservations[0].id).toBe(body.reservation.id);
    expect(JSON.stringify(mine.body)).not.toMatch(/passwordHash|tokenHash|email|phoneNumber|dateOfBirth/);
    const theirs = await request(app).get('/api/reservations').set("Authorization", otherPlayer.token).expect(200);
    expect(theirs.body.reservations).toEqual([]);
    const managed = await request(app).get(path(`reservations?date=${date}`)).set("Authorization", owner.token).expect(200);
    expect(managed.body.reservations[0].player.id).toBe(player.id);
    await request(app).get(path('reservations')).set("Authorization", otherOwner.token).expect(403);
    await request(app).get(path('reservations')).set("Authorization", player.token).expect(403);
    await request(app).get('/api/reservations').expect(401);
    await request(app).get('/api/reservations?pageSize=101').set("Authorization", player.token).expect(400);
    await request(app).get('/api/reservations?playerId=forged').set("Authorization", player.token).expect(400);
  });
});
