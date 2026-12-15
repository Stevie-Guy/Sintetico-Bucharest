import {
  endedMatchesQuerySchema, joinMatchSchema, matchListQuerySchema, matchPaginationSchema, matchResultSchema,
} from "../../src/modules/matches/match.schemas";

describe("validarea datelor pentru meciuri", () => {
  it("înscrierea nu acceptă identitatea altui jucător sau alte câmpuri", () => {
    expect(joinMatchSchema.parse(undefined)).toEqual({});
    expect(joinMatchSchema.parse({})).toEqual({});
    expect(joinMatchSchema.safeParse({ userId: "5977cf9a-1c01-47d3-95e3-f8f72d5ec077" }).success).toBe(false);
  });
  it("pagina are valori implicite și limite", () => {
    expect(matchPaginationSchema.parse({})).toEqual({ page: 1, pageSize: 20 });
    expect(matchPaginationSchema.parse({ page: "2", pageSize: "1" })).toEqual({ page: 2, pageSize: 1 });
    for (const input of [{ page: 0 }, { page: 1000001 }, { pageSize: 101 }, { pageSize: 0 }, { userId: "x" }]) {
      expect(matchPaginationSchema.safeParse(input).success).toBe(false);
    }
  });
});

describe("filtrele listei de meciuri (US-09)", () => {
  it("acceptă filtrele combinate, iar căutarea goală înseamnă fără căutare", () => {
    expect(matchListQuerySchema.parse({
      q: "  Tei ", sector: "SECTOR_2", date: "2027-06-05", ageCategory: "AGE_15_18", occupancy: "ALMOST_FULL", page: "2",
    })).toEqual({ q: "Tei", sector: "SECTOR_2", date: "2027-06-05", ageCategory: "AGE_15_18", occupancy: "ALMOST_FULL", page: 2, pageSize: 20 });
    expect(matchListQuerySchema.parse({ q: "   " })).toEqual({ q: undefined, page: 1, pageSize: 20 });
    expect(matchListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20 });
  });
  it.each(["FREE", "ALMOST_FULL", "ALMOST_EMPTY"])("acceptă ocuparea %s", (occupancy) => {
    expect(matchListQuerySchema.safeParse({ occupancy }).success).toBe(true);
  });
  it.each([
    { q: "x".repeat(101) }, { q: ["a", "b"] }, { sector: "SECTOR_7" }, { date: "2027-02-29" }, { date: "05.06.2027" },
    { ageCategory: "Seniori" }, { ageCategory: "U18" }, { ageCategory: "18-21" }, { occupancy: "EMPTY" }, { rank: "1000" }, { pageSize: "101" },
  ])("refuză filtrele invalide sau necunoscute %o", (input) => {
    expect(matchListQuerySchema.safeParse(input).success).toBe(false);
  });
});

describe("rezultatul meciului (US-14)", () => {
  const id = "5977cf9a-1c01-47d3-95e3-f8f72d5ec077";
  const result = { scoreA: 3, scoreB: 0, teamA: [id], teamB: ["6a1b6d39-1b3c-4ad2-9d84-3ef1c3e0c4a1"] };
  it("acceptă scoruri întregi între 0 și 99, inclusiv egal", () => {
    expect(matchResultSchema.parse(result)).toEqual(result);
    expect(matchResultSchema.parse({ ...result, scoreA: 99, scoreB: 99 }).scoreA).toBe(99);
  });
  it.each([
    { scoreA: -1 }, { scoreB: 100 }, { scoreA: 1.5 }, { scoreA: "3" }, { teamA: ["bad"] }, { teamB: "x" },
    { status: "FINISHED" }, { submittedById: id },
  ])("respinge %o", (changes) => {
    expect(matchResultSchema.safeParse({ ...result, ...changes }).success).toBe(false);
  });
  it("lista meciurilor încheiate are implicit scope=mine și refuză alte valori", () => {
    expect(endedMatchesQuerySchema.parse({})).toEqual({ page: 1, pageSize: 20, scope: "mine" });
    expect(endedMatchesQuerySchema.parse({ scope: "all" }).scope).toBe("all");
    expect(endedMatchesQuerySchema.safeParse({ scope: "others" }).success).toBe(false);
  });
});
