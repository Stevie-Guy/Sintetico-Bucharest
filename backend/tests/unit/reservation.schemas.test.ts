import { createReservationSchema, decisionSchema, reservationQuerySchema } from "../../src/modules/reservations/reservation.schemas";

const valid = { date: "2027-05-20", startsAt: "18:15", durationMinutes: 90, maxPlayers: 10, ageCategories: ["SENIOR"] };
const uuid = "5977cf9a-1c01-47d3-95e3-f8f72d5ec077";
describe("validare rezervări", () => {
  it.each([60, 90, 120, 180])("acceptă ziua, ora de început și durata de %i minute", (durationMinutes) => {
    expect(createReservationSchema.parse({ ...valid, durationMinutes })).toEqual({ ...valid, durationMinutes });
  });
  it("acceptă o rezervare care se termină la miezul nopții", () => {
    expect(createReservationSchema.safeParse({ ...valid, startsAt: "21:00", durationMinutes: 180 }).success).toBe(true);
  });
  it.each([
    {}, { date: valid.date, startsAt: valid.startsAt },
    { ...valid, durationMinutes: 45 }, { ...valid, durationMinutes: 240 }, { ...valid, durationMinutes: "90" },
    { ...valid, startsAt: "18:10" }, { ...valid, startsAt: "24:00" }, { ...valid, startsAt: "8:00" },
    { ...valid, startsAt: "22:00", durationMinutes: 180 }, { ...valid, date: "2027-02-29" },
    { ...valid, endsAt: "20:00" }, { ...valid, playerId: uuid }, { ...valid, status: "APPROVED" },
  ])("respinge date invalide sau câmpuri controlate de server %o", (input) => {
    expect(createReservationSchema.safeParse(input).success).toBe(false);
  });
  it.each(["UNDER_12", "AGE_12_15", "AGE_15_18", "AGE_18_21", "SENIOR", "VETERANS_35_PLUS"])("acceptă meciul pentru categoria %s", (category) => {
    expect(createReservationSchema.safeParse({ ...valid, ageCategories: [category] }).success).toBe(true);
  });
  it("acceptă mai multe categorii și elimină duplicatele", () => {
    expect(createReservationSchema.parse({ ...valid, ageCategories: ["AGE_18_21", "SENIOR", "SENIOR"] }).ageCategories).toEqual(["AGE_18_21", "SENIOR"]);
  });
  it.each([
    { maxPlayers: 0 }, { maxPlayers: -1 }, { maxPlayers: 2.5 }, { maxPlayers: "10" }, { maxPlayers: 2147483648 }, { maxPlayers: undefined },
    { ageCategories: ["invalid"] }, { ageCategories: undefined }, { ageCategories: [] }, { ageCategories: "SENIOR" },
    { ageCategory: "SENIOR" }, { creatorId: uuid }, { participantCount: 0 },
  ])("respinge detaliile invalide ale meciului %o", (changes) => {
    expect(createReservationSchema.safeParse({ ...valid, ...changes }).success).toBe(false);
  });
  it("acceptă doar deciziile finale, fără schimbare de proprietar", () => {
    expect(decisionSchema.safeParse({ status: "APPROVED" }).success).toBe(true);
    expect(decisionSchema.safeParse({ status: "REJECTED" }).success).toBe(true);
    expect(decisionSchema.safeParse({ status: "PENDING" }).success).toBe(false);
    expect(decisionSchema.safeParse({ status: "APPROVED", playerId: uuid }).success).toBe(false);
  });
  it.each([{ page: 0 }, { pageSize: 101 }, { status: "invalid" }, { date: "2027-02-29" }, { playerId: uuid }])(
    "respinge filtre invalide %o", (input) => expect(reservationQuerySchema.safeParse(input).success).toBe(false),
  );
});
