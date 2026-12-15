import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import type { UserRole } from "../../src/generated/prisma/enums";
import { generateSessionToken } from "../../src/modules/auth/session-token";

const app = createApp();
const date = "2027-05-20";
const hours = { opensAt: "12:00", closesAt: "23:00" };
const block = { date, startsAt: "13:00", endsAt: "14:00" };
type Account = { id: string; authorization: string };
let owner: Account;
let outsider: Account;
let player: Account;
let fieldId: string;

async function account(role: UserRole): Promise<Account> {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.com`, passwordHash: "unused", role, name: "Test", firstName: "Test", lastName: "Test", phoneNumber: "+40700000000" } });
  const { token, tokenHash } = generateSessionToken();
  await prisma.session.create({ data: { tokenHash, userId: user.id, expiresAt: new Date(Date.now() + 3600000) } });
  return { id: user.id, authorization: `Bearer ${token}` };
}

async function field(adminId: string) {
  return prisma.teren.create({ data: { adminId, nume: "Teren test", adresa: "București", sector: "SECTOR_1", numarJucatori: 10 } });
}

function path(suffix: string, id = fieldId) { return `/api/terenuri/${id}/${suffix}`; }
function setHours(body: object = hours, user = owner) {
  return request(app).put(path("operating-hours")).set("Authorization", user.authorization).send(body);
}
function addBlock(body: object = block, user = owner) {
  return request(app).post(path("blocks")).set("Authorization", user.authorization).send(body);
}
function removeBlock(id: string, user = owner) {
  return request(app).delete(path(`blocks/${id}`)).set("Authorization", user.authorization);
}
function listBlocks(day = date, user = player) {
  return request(app).get(path(`blocks?date=${day}`)).set("Authorization", user.authorization);
}
async function freeStarts(duration = 60, day = date, id = fieldId): Promise<string[]> {
  const response = await request(app).get(path(`availability?date=${day}&duration=${duration}`, id)).set("Authorization", player.authorization).expect(200);
  return response.body.slots.map((slot: { startsAt: string }) => slot.startsAt);
}
/** O rezervare viitoare, scrisă direct: testele de rezervare stau în reservations.test.ts. */
async function reservation(startsAt: number, endsAt: number, status: "PENDING" | "APPROVED" | "REJECTED" = "APPROVED", day = date) {
  const base = new Date(`${day}T00:00:00Z`);
  return prisma.reservation.create({ data: {
    fieldId, playerId: player.id, date: base, startsAt, endsAt, status, decidedAt: status === "PENDING" ? null : new Date(),
    startsAtUtc: new Date(base.getTime() + (startsAt - 180) * 60000), endsAtUtc: new Date(base.getTime() + (endsAt - 180) * 60000),
  } });
}

beforeEach(async () => {
  await prisma.user.deleteMany();
  owner = await account("FIELD_ADMIN"); outsider = await account("FIELD_ADMIN"); player = await account("PLAYER");
  fieldId = (await field(owner.id)).id;
});

afterAll(async () => { await prisma.user.deleteMany(); await prisma.$disconnect(); });

describe("programul și intervalele libere calculate", () => {
  it("un teren fără program nu are intervale libere și nu acceptă blocări", async () => {
    const response = await request(app).get(path("operating-hours")).set("Authorization", player.authorization).expect(200);
    expect(response.body.operatingHours).toBeNull();
    expect(await freeStarts()).toEqual([]);
    expect((await addBlock().expect(409)).body.error.code).toBe("HOURS_NOT_SET");
  });

  it("tot programul e liber fără nimic salvat în baza de date", async () => {
    await setHours({ opensAt: "12:00", closesAt: "14:00" }).expect(200);
    expect(await freeStarts(60)).toEqual(["12:00", "12:15", "12:30", "12:45", "13:00"]);
    expect(await freeStarts(90)).toEqual(["12:00", "12:15", "12:30"]);
    expect(await freeStarts(120)).toEqual(["12:00"]);
    expect(await freeStarts(180)).toEqual([]);
    const { body } = await request(app).get(path(`availability?date=${date}&duration=90`)).set("Authorization", player.authorization).expect(200);
    expect(body.slots[0]).toMatchObject({ date, startsAt: "12:00", endsAt: "13:30", durationMinutes: 90, timeZone: "Europe/Bucharest" });
    expect(body.slots[0].startsAtUtc).toBe("2027-05-20T09:00:00.000Z");
  });

  it("exclude intervalele indisponibile și rezervările active, dar nu și pe cele respinse", async () => {
    await setHours({ opensAt: "12:00", closesAt: "16:00" }).expect(200);
    await addBlock({ date, startsAt: "12:00", endsAt: "13:00" }).expect(201);
    await reservation(14 * 60, 15 * 60, "PENDING");
    await reservation(13 * 60, 14 * 60, "REJECTED");
    expect(await freeStarts(60)).toEqual(["13:00", "15:00"]);
    await reservation(15 * 60, 16 * 60, "APPROVED");
    expect(await freeStarts(60)).toEqual(["13:00"]);
    expect(await freeStarts(60, "2027-05-21")).toHaveLength(13);
    const otherField = await field(owner.id);
    expect(await freeStarts(60, date, otherField.id)).toEqual([]);
  });

  it("nu oferă ore trecute sau ore locale inexistente la schimbarea orei", async () => {
    await setHours({ opensAt: "00:00", closesAt: "24:00" }).expect(200);
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    expect(await freeStarts(60, yesterday)).toEqual([]);
    // 2027-03-28: ora 03:00–04:00 nu există în București.
    const starts = await freeStarts(60, "2027-03-28");
    expect(starts).not.toContain("03:00");
    expect(starts).not.toContain("02:15");
    expect(starts).toContain("04:00");
  });

  it("programul se poate schimba sau șterge, cu excepția celui de sub rezervări viitoare active", async () => {
    await setHours().expect(200);
    await reservation(13 * 60, 14 * 60, "REJECTED");
    await setHours({ opensAt: "14:00", closesAt: "23:00" }).expect(200);
    await reservation(15 * 60, 16 * 60, "PENDING");
    expect((await setHours({ opensAt: "15:30", closesAt: "23:00" }).expect(409)).body.error.code).toBe("HOURS_CONFLICT");
    await setHours({ opensAt: "12:00", closesAt: "15:30" }).expect(409);
    await request(app).delete(path("operating-hours")).set("Authorization", owner.authorization).expect(409);
    await setHours({ opensAt: "15:00", closesAt: "16:00" }).expect(200);
    await prisma.reservation.updateMany({ data: { status: "REJECTED", decidedAt: new Date() } });
    await request(app).delete(path("operating-hours")).set("Authorization", owner.authorization).expect(204);
    expect(await prisma.fieldOperatingHours.count()).toBe(0);
  });

  it("rezervările trecute nu blochează schimbarea programului", async () => {
    await setHours().expect(200);
    const past = await reservation(13 * 60, 14 * 60, "APPROVED");
    await prisma.reservation.update({ where: { id: past.id }, data: { startsAtUtc: new Date(Date.now() - 7200000), endsAtUtc: new Date(Date.now() - 3600000) } });
    await setHours({ opensAt: "18:00", closesAt: "23:00" }).expect(200);
  });
});

describe("intervalele indisponibile (US-06)", () => {
  it("creează, listează și șterge un interval indisponibil", async () => {
    await setHours().expect(200);
    const { body } = await addBlock().expect(201);
    expect(body.block).toMatchObject({ ...block, fieldId, timeZone: "Europe/Bucharest" });
    const list = await listBlocks().expect(200);
    expect(list.body.blocks).toEqual([expect.objectContaining({ id: body.block.id, startsAt: "13:00", endsAt: "14:00" })]);
    expect(JSON.stringify(list.body)).not.toMatch(/password|email|tokenHash|adminId/);
    expect((await listBlocks("2027-05-21").expect(200)).body.blocks).toEqual([]);
    await removeBlock(body.block.id).expect(204);
    expect(await prisma.fieldBlock.count()).toBe(0);
  });

  it("acceptă marginile programului, dar respinge intervalele din afara lui", async () => {
    await setHours().expect(200);
    for (const invalid of [{ date, startsAt: "11:59", endsAt: "13:00" }, { date, startsAt: "22:00", endsAt: "23:01" }]) {
      expect((await addBlock(invalid).expect(400)).body.error.code).toBe("OUTSIDE_OPERATING_HOURS");
    }
    await addBlock({ date, startsAt: "12:00", endsAt: "23:00" }).expect(201);
    expect(await freeStarts()).toEqual([]);
  });

  it("refuză suprapunerea cu alt interval indisponibil; acceptă intervale adiacente și aceeași oră în altă zi", async () => {
    await setHours().expect(200);
    await addBlock().expect(201);
    for (const input of [block, { date, startsAt: "12:00", endsAt: "15:00" }, { date, startsAt: "13:30", endsAt: "14:30" }]) {
      expect((await addBlock(input).expect(409)).body.error.code).toBe("BLOCK_OVERLAP");
    }
    await addBlock({ date, startsAt: "14:00", endsAt: "15:00" }).expect(201);
    await addBlock({ ...block, date: "2027-05-21" }).expect(201);
    expect((await listBlocks().expect(200)).body.blocks.map((item: { startsAt: string }) => item.startsAt)).toEqual(["13:00", "14:00"]);
  });

  it("nu blochează peste o rezervare activă, dar poate bloca peste una respinsă", async () => {
    await setHours().expect(200);
    await reservation(13 * 60, 14 * 60, "PENDING");
    expect((await addBlock({ date, startsAt: "13:30", endsAt: "15:00" }).expect(409)).body.error.code).toBe("BLOCK_HAS_RESERVATION");
    await prisma.reservation.updateMany({ data: { status: "REJECTED", decidedAt: new Date() } });
    await addBlock({ date, startsAt: "13:30", endsAt: "15:00" }).expect(201);
  });

  it("verifică asocierea intervalului indisponibil cu terenul", async () => {
    await setHours().expect(200);
    const { body } = await addBlock().expect(201);
    const second = await field(owner.id);
    await request(app).delete(path(`blocks/${body.block.id}`, second.id)).set("Authorization", owner.authorization).expect(404);
    await removeBlock(randomUUID()).expect(404);
    expect(await prisma.fieldBlock.count()).toBe(1);
  });
});

describe("autorizare și validare", () => {
  it("toate operațiile cer autentificare", async () => {
    for (const [method, suffix, body] of [
      ["get", "operating-hours", undefined], ["put", "operating-hours", hours], ["delete", "operating-hours", undefined],
      ["get", `availability?date=${date}&duration=60`, undefined], ["get", `blocks?date=${date}`, undefined],
      ["post", "blocks", block], ["delete", `blocks/${randomUUID()}`, undefined],
    ] as const) await request(app)[method](path(suffix)).send(body).expect(401);
  });

  it("numai proprietarul poate scrie, nici alt FIELD_ADMIN și nici ADMIN global", async () => {
    await setHours().expect(200);
    const { body } = await addBlock().expect(201);
    for (const user of [outsider, player, await account("CHAMPIONSHIP_ORGANIZER"), await account("ADMIN")]) {
      await setHours(hours, user).expect(403);
      await addBlock({ date, startsAt: "15:00", endsAt: "16:00" }, user).expect(403);
      await removeBlock(body.block.id, user).expect(403);
      await request(app).delete(path("operating-hours")).set("Authorization", user.authorization).expect(403);
    }
    expect(await prisma.fieldBlock.count()).toBe(1);
  });

  it("respinge UUID-uri, ore, date, durate și corpuri invalide cu 400", async () => {
    await setHours().expect(200);
    await setHours({ opensAt: "23:00", closesAt: "12:00" }).expect(400);
    await setHours({ ...hours, adminId: outsider.id }).expect(400);
    await addBlock({ ...block, date: "2027-02-29" }).expect(400);
    await addBlock({ ...block, startsAt: "14:00" }).expect(400);
    await addBlock({ ...block, fieldId: randomUUID() }).expect(400);
    await removeBlock("invalid").expect(400);
    for (const query of ["", `?date=${date}`, `?date=${date}&duration=45`, `?date=2027-02-29&duration=60`]) {
      await request(app).get(path(`availability${query}`)).set("Authorization", player.authorization).expect(400);
    }
    await request(app).get(path("blocks")).set("Authorization", player.authorization).expect(400);
    await request(app).get(path("operating-hours", "invalid")).set("Authorization", player.authorization).expect(400);
    await request(app).get(path("operating-hours", randomUUID())).set("Authorization", player.authorization).expect(404);
    await request(app).get(path(`availability?date=${date}&duration=60`, randomUUID())).set("Authorization", player.authorization).expect(404);
    await request(app).put(path("operating-hours", randomUUID())).set("Authorization", owner.authorization).send(hours).expect(404);
    expect(await prisma.fieldBlock.count()).toBe(0);
  });
});

describe("consistență", () => {
  it("baza de date refuză intervale negative sau de lungime zero", async () => {
    await expect(prisma.fieldOperatingHours.create({ data: { fieldId, opensAt: 600, closesAt: 600 } })).rejects.toThrow();
    await expect(prisma.fieldBlock.create({ data: { fieldId, date: new Date(`${date}T00:00:00Z`), startsAt: -1, endsAt: 60 } })).rejects.toThrow();
    await expect(prisma.fieldBlock.create({ data: { fieldId, date: new Date(`${date}T00:00:00Z`), startsAt: 60, endsAt: 60 } })).rejects.toThrow();
  });

  it("creează doar unul dintre două intervale indisponibile suprapuse trimise simultan", async () => {
    await setHours().expect(200);
    const responses = await Promise.all([addBlock(), addBlock({ date, startsAt: "13:30", endsAt: "14:30" })]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    expect(await prisma.fieldBlock.count()).toBe(1);
  });
});
