import { randomUUID } from "node:crypto";
import request from "supertest";
import { createApp } from "../../src/app";
import { prisma } from "../../src/lib/prisma";
import type { UserRole } from "../../src/generated/prisma/enums";
import { generateSessionToken } from "../../src/modules/auth/session-token";

const app = createApp();
type Account = { id: string; token: string };
const year = new Date().getUTCFullYear();
const dobAged = (age: number) => new Date(`${year - age - 1}-01-01T00:00:00Z`);
let organizer: Account;

async function account(role: UserRole = "PLAYER", dateOfBirth: Date | null = dobAged(25)): Promise<Account> {
  const user = await prisma.user.create({ data: { email: `${randomUUID()}@example.com`, passwordHash: "unused", role, name: "Test", firstName: "Test", lastName: "Test", phoneNumber: "+40700000000", dateOfBirth } });
  const session = generateSessionToken();
  await prisma.session.create({ data: { tokenHash: session.tokenHash, userId: user.id, expiresAt: new Date(Date.now() + 3600000) } });
  return { id: user.id, token: `Bearer ${session.token}` };
}
const future = (days: number) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const input = (changes = {}) => ({
  name: "Cupa Bucureștiului", ageCategories: ["AGE_15_18", "AGE_18_21"], startDate: future(30), endDate: future(60),
  maxParticipants: 8, rules: "Meciuri de 2 x 25 de minute.", prizes: "Cupă", ...changes,
});
const create = (changes = {}, user = organizer) => request(app).post("/api/championships").set("Authorization", user.token).send(input(changes));
const join = (id: string, user: Account) => request(app).post(`/api/championships/${id}/join`).set("Authorization", user.token);

beforeEach(async () => {
  await prisma.user.deleteMany();
  organizer = await account("CHAMPIONSHIP_ORGANIZER");
});
afterAll(async () => { await prisma.user.deleteMany(); await prisma.$disconnect(); });

describe("campionate cu mai multe categorii de vârstă (US-19/US-20)", () => {
  it("salvează și întoarce toate categoriile alese", async () => {
    const { body } = await create().expect(201);
    expect(body.championship.ageCategories).toEqual(["AGE_15_18", "AGE_18_21"]);
    const list = await request(app).get("/api/championships").set("Authorization", organizer.token).expect(200);
    expect(list.body.championships[0].ageCategories).toEqual(["AGE_15_18", "AGE_18_21"]);
  });

  it("modificarea înlocuiește categoriile", async () => {
    const { body } = await create().expect(201);
    const updated = await request(app).put(`/api/championships/${body.championship.id}`).set("Authorization", organizer.token)
      .send(input({ ageCategories: ["SENIOR"] })).expect(200);
    expect(updated.body.championship.ageCategories).toEqual(["SENIOR"]);
  });

  it.each([7, 513])("refuză %i participanți, cu eroarea pe câmp", async (maxParticipants) => {
    const { body } = await create({ maxParticipants }).expect(400);
    expect(body.error.code).toBe("VALIDATION_ERROR");
    expect(body.error.fields.maxParticipants).toHaveLength(1);
  });

  it("refuză un campionat fără nicio categorie", async () => {
    const { body } = await create({ ageCategories: [] }).expect(400);
    expect(body.error.fields.ageCategories).toHaveLength(1);
  });

  it("jucătorul se poate înscrie dacă e în oricare dintre categorii", async () => {
    const { body } = await create().expect(201);
    await join(body.championship.id, await account("PLAYER", dobAged(16))).expect(201);
    await join(body.championship.id, await account("PLAYER", dobAged(19))).expect(201);
  });

  it("jucătorul din altă categorie e refuzat, cu toate categoriile în mesaj", async () => {
    const { body } = await create().expect(201);
    const response = await join(body.championship.id, await account("PLAYER", dobAged(25))).expect(403);
    expect(response.body.error.code).toBe("AGE_CATEGORY_MISMATCH");
    expect(response.body.error.message).toBe(
      "Categoria ta de vârstă (Seniori) nu poate participa. Categoriile campionatului: 15-18, 18-21.",
    );
  });
});

describe("filtrele și eligibilitatea din listă (US-20)", () => {
  const list = (user: Account, query = "") => request(app).get(`/api/championships${query}`).set("Authorization", user.token);

  it("filtrează după categorie și după eligibilitate, cu motivul pentru cele indisponibile", async () => {
    const juniors = (await create({ name: "Cupa juniorilor" }).expect(201)).body.championship.id;
    const seniors = (await create({ name: "Cupa seniorilor", ageCategories: ["SENIOR"] }).expect(201)).body.championship.id;
    const player = await account("PLAYER", dobAged(16));

    const all = (await list(player).expect(200)).body.championships;
    expect(all.map((c: { id: string }) => c.id)).toEqual(expect.arrayContaining([juniors, seniors]));
    expect(JSON.stringify(all)).not.toMatch(/"participants"/);

    const byCategory = (await list(player, "?ageCategory=SENIOR").expect(200)).body.championships;
    expect(byCategory.map((c: { id: string }) => c.id)).toEqual([seniors]);

    const available = (await list(player, "?eligibility=AVAILABLE").expect(200)).body.championships;
    expect(available).toEqual([expect.objectContaining({ id: juniors, participantCount: 0, eligibility: { status: "AVAILABLE" } })]);

    const unavailable = (await list(player, "?eligibility=UNAVAILABLE").expect(200)).body.championships;
    expect(unavailable).toEqual([expect.objectContaining({
      id: seniors,
      eligibility: { status: "UNAVAILABLE", reason: expect.objectContaining({ code: "AGE_CATEGORY_MISMATCH" }) },
    })]);
  });

  it("după înscriere, campionatul rămâne la disponibile, ca ENROLLED", async () => {
    const id = (await create().expect(201)).body.championship.id;
    const player = await account("PLAYER", dobAged(16));
    await join(id, player).expect(201);
    const available = (await list(player, "?eligibility=AVAILABLE").expect(200)).body.championships;
    expect(available).toEqual([expect.objectContaining({ id, participantCount: 1, eligibility: { status: "ENROLLED" } })]);
  });

  it("refuză filtre necunoscute", async () => {
    await list(organizer, "?eligibility=ALL").expect(400);
    await list(organizer, "?ageCategory=U18").expect(400);
  });
});

describe("cine poate modifica un campionat (US-19)", () => {
  const update = (id: string, user: Account) =>
    request(app).put(`/api/championships/${id}`).set("Authorization", user.token).send(input({ name: "Cupa modificată" }));

  it("jucătorul nu poate modifica, dar se poate înscrie", async () => {
    const { body } = await create().expect(201);
    const player = await account("PLAYER", dobAged(16));
    const response = await update(body.championship.id, player).expect(403);
    expect(response.body.error.code).toBe("FORBIDDEN");
    await join(body.championship.id, player).expect(201);
  });

  it("alt organizator nu poate modifica un campionat care nu e al lui", async () => {
    const { body } = await create().expect(201);
    await update(body.championship.id, await account("CHAMPIONSHIP_ORGANIZER")).expect(403);
  });

  it("organizatorul lui și Administratorul pot modifica", async () => {
    const { body } = await create().expect(201);
    await update(body.championship.id, organizer).expect(200);
    const admin = await account("ADMIN");
    const response = await update(body.championship.id, admin).expect(200);
    expect(response.body.championship.name).toBe("Cupa modificată");
  });
});
