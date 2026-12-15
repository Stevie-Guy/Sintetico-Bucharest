import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import type { UserRole } from "../../src/generated/prisma/enums";
import { generateSessionToken } from "../../src/modules/auth/session-token";

const app = createApp();
type Account = { id: string; token: string };

async function account({
  role = "PLAYER",
  name,
  age,
  points,
}: {
  role?: UserRole;
  name: string;
  age: number;
  points: number;
}): Promise<Account> {
  const currentYear = new Date().getUTCFullYear();
  const user = await prisma.user.create({
    data: {
      email: `${randomUUID()}@example.com`,
      passwordHash: "unused",
      role,
      name,
      dateOfBirth: new Date(Date.UTC(currentYear - age, 0, 1)),
      rankPoints: points,
    },
  });
  const session = generateSessionToken();
  await prisma.session.create({
    data: { tokenHash: session.tokenHash, userId: user.id, expiresAt: new Date(Date.now() + 3600000) },
  });
  return { id: user.id, token: `Bearer ${session.token}` };
}

let viewer: Account;

beforeEach(async () => {
  await prisma.user.deleteMany();
  viewer = await account({ name: "Vizitator", age: 25, points: 500 });
});

afterAll(async () => {
  await prisma.user.deleteMany();
  await prisma.$disconnect();
});

describe("/api/rankings (US-17)", () => {
  it("returnează jucătorii sortați și paginați, cu poziții consecutive și poziția globală", async () => {
    await account({ name: "Ana", age: 16, points: 1200 });
    await account({ name: "Bogdan", age: 16, points: 1200 });
    await account({ name: "Radu", role: "CHAMPIONSHIP_ORGANIZER", age: 25, points: 1300 });
    await account({ name: "Admin", role: "ADMIN", age: 25, points: 1100 });
    await account({ name: "Teren", role: "FIELD_ADMIN", age: 25, points: 2000 });

    const first = await request(app)
      .get("/api/rankings?pageSize=2")
      .set("Authorization", viewer.token)
      .expect(200);
    expect(first.body).toMatchObject({ page: 1, pageSize: 2, hasMore: true });
    expect(first.body.players).toMatchObject([
      { name: "Radu", points: 1300, position: 1, globalPosition: 1 },
      { name: "Ana", points: 1200, position: 2, globalPosition: 2 },
    ]);

    const second = await request(app)
      .get("/api/rankings?page=2&pageSize=2")
      .set("Authorization", viewer.token)
      .expect(200);
    expect(second.body.players).toMatchObject([
      { name: "Bogdan", points: 1200, position: 3, globalPosition: 3 },
      { name: "Admin", points: 1100, position: 4, globalPosition: 4 },
    ]);
    expect(second.body.hasMore).toBe(true);
    expect(JSON.stringify(first.body)).not.toMatch(/email|dateOfBirth|phoneNumber|rankPoints/);
  });

  it("recalculează poziția în categoria filtrată și păstrează locul global", async () => {
    await account({ name: "A Senior", age: 25, points: 1300 });
    await account({ name: "Ana 15-18", age: 16, points: 1200 });
    await account({ name: "Bogdan 15-18", age: 16, points: 1100 });
    await account({ name: "Daria 12-15", age: 14, points: 1000 });

    const response = await request(app)
      .get("/api/rankings?ageCategory=AGE_15_18")
      .set("Authorization", viewer.token)
      .expect(200);
    expect(response.body.players).toMatchObject([
      { name: "Ana 15-18", points: 1200, position: 1, globalPosition: 2 },
      { name: "Bogdan 15-18", points: 1100, position: 2, globalPosition: 3 },
    ]);
    expect(response.body.hasMore).toBe(false);
  });

  it("filtrează corect pragurile categoriilor de vârstă", async () => {
    for (const age of [11, 12, 14, 15, 17, 18, 20, 21, 34, 35]) {
      await account({ name: `Vârsta ${age}`, age, points: 1000 - age });
    }

    const expectedByCategory = {
      UNDER_12: ["Vârsta 11"],
      AGE_12_15: ["Vârsta 12", "Vârsta 14"],
      AGE_15_18: ["Vârsta 15", "Vârsta 17"],
      AGE_18_21: ["Vârsta 18", "Vârsta 20"],
      SENIOR: ["Vizitator", "Vârsta 21", "Vârsta 34"],
      VETERANS_35_PLUS: ["Vârsta 35"],
    };
    for (const [category, expectedNames] of Object.entries(expectedByCategory)) {
      const response = await request(app)
        .get(`/api/rankings?ageCategory=${category}`)
        .set("Authorization", viewer.token)
        .expect(200);
      expect(response.body.players.map((player: { name: string }) => player.name).sort()).toEqual(expectedNames.sort());
    }
  });

  it("răspunde în mai puțin de 2 secunde pentru cel puțin 1000 de jucători", async () => {
    const currentYear = new Date().getUTCFullYear();
    await prisma.user.createMany({
      data: Array.from({ length: 1000 }, (_, index) => ({
        email: `leaderboard-${index}@example.com`,
        passwordHash: "unused",
        role: "PLAYER" as const,
        name: `Player ${String(index).padStart(4, "0")}`,
        dateOfBirth: new Date(Date.UTC(currentYear - 25, 0, 1)),
        rankPoints: index,
      })),
    });

    const startedAt = performance.now();
    const response = await request(app)
      .get("/api/rankings?pageSize=20")
      .set("Authorization", viewer.token)
      .expect(200);
    const elapsed = performance.now() - startedAt;

    expect(response.body.players).toHaveLength(20);
    expect(response.body.hasMore).toBe(true);
    expect(elapsed).toBeLessThan(2000);
  });

  it("cere autentificare și validează filtrele și paginarea", async () => {
    await request(app).get("/api/rankings").expect(401);
    for (const query of ["?ageCategory=INVALID", "?page=0", "?pageSize=101", "?sector=SECTOR_1"]) {
      await request(app).get(`/api/rankings${query}`).set("Authorization", viewer.token).expect(400);
    }
  });
});

describe("detaliile jucătorilor din clasament", () => {
  it("fiecare rând are categoria, poziția preferată și piciorul, fără data nașterii sau contact", async () => {
    const ana = await account({ name: "Ana", age: 16, points: 1200 });
    await prisma.user.update({ where: { id: ana.id }, data: { preferredPosition: "ATACANT", dominantFoot: "STANGA", phoneNumber: "+40700000000" } });
    const response = await request(app).get("/api/rankings").set("Authorization", viewer.token).expect(200);
    const row = response.body.players.find((p: { id: string }) => p.id === ana.id);
    expect(row).toMatchObject({ name: "Ana", ageCategory: "AGE_15_18", preferredPosition: "ATACANT", dominantFoot: "STANGA" });
    expect(JSON.stringify(response.body)).not.toMatch(/dateOfBirth|date_of_birth|phoneNumber|email/);
  });

  it("profilul public are rank-ul, detaliile și meciurile jucate, fără date de contact", async () => {
    const ana = await account({ name: "Ana", age: 25, points: 1200 });
    await prisma.user.update({ where: { id: ana.id }, data: { preferredPosition: "PORTAR", phoneNumber: "+40700000000" } });
    const { body } = await request(app).get(`/api/rankings/players/${ana.id}`).set("Authorization", viewer.token).expect(200);
    expect(body.player).toEqual({
      id: ana.id, name: "Ana", ageCategory: "SENIOR", preferredPosition: "PORTAR", dominantFoot: null,
      rank: { points: 1200, position: 1 }, matchesPlayed: 0,
    });
  });

  it("profilul public: 404 pentru administratorii de teren și id-uri inexistente, 400 pentru id invalid, 401 fără cont", async () => {
    const field = await account({ name: "Teren", role: "FIELD_ADMIN", age: 40, points: 0 });
    for (const id of [field.id, randomUUID()]) {
      const response = await request(app).get(`/api/rankings/players/${id}`).set("Authorization", viewer.token).expect(404);
      expect(response.body.error.code).toBe("PLAYER_NOT_FOUND");
    }
    await request(app).get("/api/rankings/players/bad").set("Authorization", viewer.token).expect(400);
    await request(app).get(`/api/rankings/players/${field.id}`).expect(401);
  });
});
