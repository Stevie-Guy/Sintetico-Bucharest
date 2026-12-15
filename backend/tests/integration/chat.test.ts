import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import request from "supertest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import type { UserRole } from "../../src/generated/prisma/enums";
import { generateSessionToken } from "../../src/modules/auth/session-token";
import { deleteExpiredConversations } from "../../src/modules/chat/chat.service";
import { attachRealtime } from "../../src/realtime/realtime";

const DAY = 86_400_000;
type Account = { id: string; token: string };
type Message = { id: number; text: string; clientId: string; matchId: string; createdAt: string; author: { id: string; name: string } };

let server: Server, realtime: ReturnType<typeof attachRealtime>, url: string;
let owner: Account, ana: Account, bogdan: Account, matchId: string;
const sockets: Socket[] = [];
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function account(name: string, role: UserRole = "PLAYER", expiresInMs = DAY): Promise<Account> {
  const user = await prisma.user.create({ data: {
    email: `${randomUUID()}@example.com`, passwordHash: "unused", role, name, firstName: name, lastName: "Test", phoneNumber: "+40700000000",
    dateOfBirth: new Date(`${new Date().getUTCFullYear() - 25}-01-01T00:00:00Z`),
  } });
  const session = generateSessionToken();
  await prisma.session.create({ data: { tokenHash: session.tokenHash, userId: user.id, expiresAt: new Date(Date.now() + expiresInMs) } });
  return { id: user.id, token: session.token };
}

const bearer = (user: Account) => `Bearer ${user.token}`;
const join = (user: Account) => request(server).post(`/api/matches/${matchId}/participants`).set("Authorization", bearer(user));
const leave = (user: Account) => request(server).delete(`/api/matches/${matchId}/participants`).set("Authorization", bearer(user));
const send = (user: Account, text: string, clientId: string = randomUUID()) =>
  request(server).post(`/api/matches/${matchId}/conversation/messages`).set("Authorization", bearer(user)).send({ text, clientId });
const read = (user: Account, query = "") =>
  request(server).get(`/api/matches/${matchId}/conversation/messages${query}`).set("Authorization", bearer(user));
const texts = async (user: Account, query = "") =>
  ((await read(user, query).expect(200)).body.messages as Message[]).map((m) => m.text);

async function listen(user: Account) {
  const socket = connect(url, { auth: { token: user.token }, transports: ["websocket"], forceNew: true, reconnection: false });
  sockets.push(socket);
  const received: Message[] = [];
  socket.on("match:message", (m: Message) => received.push(m));
  await new Promise<void>((resolve, reject) => { socket.once("connect", resolve); socket.once("connect_error", reject); });
  return { socket, received };
}
async function waitFor(condition: () => boolean) {
  const deadline = Date.now() + 3000;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("Condiția nu s-a îndeplinit la timp.");
    await pause(10);
  }
}

beforeAll(async () => {
  server = createServer(createApp());
  realtime = attachRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
beforeEach(async () => {
  await prisma.user.deleteMany();
  owner = await account("Owner", "FIELD_ADMIN"); ana = await account("Ana"); bogdan = await account("Bogdan");
  const date = new Date(Date.now() + 2 * DAY).toISOString().slice(0, 10);
  const field = await prisma.teren.create({ data: {
    adminId: owner.id, nume: "Teren", adresa: "București", sector: "SECTOR_1", numarJucatori: 10,
    operatingHours: { create: { opensAt: 600, closesAt: 1320 } },
  } });
  const { body } = await request(server).post(`/api/terenuri/${field.id}/reservations`).set("Authorization", bearer(ana))
    .send({ date, startsAt: "18:00", durationMinutes: 60, maxPlayers: 10, ageCategories: ["SENIOR"] }).expect(201);
  matchId = body.match.id;
  await request(server).patch(`/api/terenuri/${field.id}/reservations/${body.reservation.id}`).set("Authorization", bearer(owner))
    .send({ status: "APPROVED" }).expect(200);
});
afterEach(() => { for (const socket of sockets.splice(0)) socket.disconnect(); });
afterAll(async () => {
  await realtime.close();
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("US-18: conversația meciului", () => {
  it("se creează odată cu meciul și e accesibilă doar participanților înscriși", async () => {
    expect(await prisma.matchConversation.count({ where: { matchId } })).toBe(1);
    // Nici creatorul neînscris nu are acces.
    for (const user of [ana, owner]) expect((await read(user).expect(403)).body.error.code).toBe("NOT_JOINED");
    expect((await send(ana, "Salut").expect(403)).body.error.code).toBe("NOT_JOINED");
    await request(server).get(`/api/matches/${matchId}/conversation/messages`).expect(401);
    await join(ana).expect(201);
    expect((await read(ana).expect(200)).body).toEqual({ messages: [], hasMore: false });
  });

  it("jucătorul vede doar mesajele trimise după înscriere, inclusiv după reînscriere", async () => {
    await join(ana).expect(201);
    await send(ana, "înainte de Bogdan").expect(201);
    await pause(5);
    await join(bogdan).expect(201);
    await send(ana, "după Bogdan").expect(201);
    expect(await texts(bogdan)).toEqual(["după Bogdan"]);
    expect(await texts(ana)).toEqual(["înainte de Bogdan", "după Bogdan"]);

    await leave(bogdan).expect(200);
    await read(bogdan).expect(403);
    await send(ana, "cât a lipsit").expect(201);
    await pause(5);
    await join(bogdan).expect(201);
    expect(await texts(bogdan)).toEqual([]);
  });

  it("mesajele sunt în ordine cronologică și se paginează în ambele sensuri", async () => {
    await join(ana).expect(201);
    const ids: number[] = [];
    for (const text of ["1", "2", "3", "4", "5"]) ids.push((await send(ana, text).expect(201)).body.message.id);
    expect((await read(ana, "?limit=2").expect(200)).body.hasMore).toBe(true);
    expect(await texts(ana, "?limit=2")).toEqual(["4", "5"]);
    expect(await texts(ana, `?limit=2&before=${ids[3]}`)).toEqual(["2", "3"]);
    expect(await texts(ana, `?limit=2&after=${ids[0]}`)).toEqual(["2", "3"]);
    expect((await read(ana, `?after=${ids[4]}`).expect(200)).body).toEqual({ messages: [], hasMore: false });
  });

  it("un mesaj retrimis cu același clientId se salvează o singură dată, chiar și simultan", async () => {
    await join(ana).expect(201);
    const clientId = randomUUID();
    const responses = await Promise.all([send(ana, "o dată", clientId), send(ana, "o dată", clientId)]);
    expect(responses.map((r) => r.status)).toEqual([201, 201]);
    expect(responses[0].body.message.id).toBe(responses[1].body.message.id);
    expect(await prisma.matchMessage.count()).toBe(1);
  });

  it("cere profil complet și un mesaj valid", async () => {
    await join(ana).expect(201);
    expect((await send(ana, "  ").expect(400)).body.error.code).toBe("VALIDATION_ERROR");
    await prisma.user.update({ where: { id: ana.id }, data: { phoneNumber: null } });
    expect((await send(ana, "Salut").expect(403)).body.error.code).toBe("PROFILE_INCOMPLETE");
  });

  it("se șterge la 5 zile după încheierea meciului, iar meciul rămâne", async () => {
    await join(ana).expect(201);
    await send(ana, "Salut").expect(201);
    const endedAgo = (ms: number) => prisma.match.update({ where: { id: matchId }, data: {
      startsAt: new Date(Date.now() - ms - 3_600_000), endsAt: new Date(Date.now() - ms),
    } });

    await endedAgo(5 * DAY - 60_000);
    expect(await deleteExpiredConversations()).toBe(0);
    await send(ana, "după meci").expect(201);

    await endedAgo(5 * DAY);
    // Accesul se închide la termen, chiar dacă ștergerea periodică nu a rulat încă.
    expect((await read(ana).expect(410)).body.error.code).toBe("CONVERSATION_DELETED");
    expect(await deleteExpiredConversations()).toBe(1);
    expect(await prisma.matchMessage.count()).toBe(0);
    expect(await prisma.match.count()).toBe(1);
    expect((await send(ana, "târziu").expect(410)).body.error.code).toBe("CONVERSATION_DELETED");
  });
});

describe("US-18: livrarea în timp real", () => {
  it("mesajul ajunge la toți participanții conectați și la nimeni altcineva", async () => {
    await join(ana).expect(201);
    await join(bogdan).expect(201);
    const outsider = await account("Străin");
    const [a, b, c] = await Promise.all([listen(ana), listen(bogdan), listen(outsider)]);
    const { body } = await send(ana, "Cine aduce mingea?").expect(201);
    await waitFor(() => a.received.length === 1 && b.received.length === 1);
    expect(b.received[0]).toEqual(body.message);
    expect(b.received[0]).toMatchObject({ matchId, text: "Cine aduce mingea?", author: { id: ana.id, name: "Ana" } });

    await leave(bogdan).expect(200);
    await send(ana, "după plecare").expect(201);
    await waitFor(() => a.received.length === 2);
    await pause(50);
    expect(b.received).toHaveLength(1);
    expect(c.received).toHaveLength(0);
  });

  it("mesajele trimise simultan se salvează toate, cu orele în ordinea id-urilor", async () => {
    await join(ana).expect(201);
    await join(bogdan).expect(201);
    await Promise.all(Array.from({ length: 10 }, (_, i) => send(i % 2 ? ana : bogdan, String(i)).expect(201)));
    const history = (await read(ana).expect(200)).body.messages as Message[];
    expect(history).toHaveLength(10);
    expect(history.map((m) => m.createdAt)).toEqual(history.map((m) => m.createdAt).sort());
  });

  it("refuză conexiunea fără token valid și o închide la deconectare și la expirarea sesiunii", async () => {
    await expect(listen({ id: "x", token: "gresit" })).rejects.toMatchObject({ data: { code: "UNAUTHENTICATED" } });

    const { socket } = await listen(ana);
    await request(server).post("/api/auth/logout").set("Authorization", bearer(ana)).expect(204);
    await waitFor(() => !socket.connected);

    const short = await listen(await account("Scurt", "PLAYER", 700));
    await waitFor(() => !short.socket.connected);
  });
});
