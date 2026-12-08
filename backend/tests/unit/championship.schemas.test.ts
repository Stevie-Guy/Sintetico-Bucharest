import { championshipInputSchema } from "../../src/modules/championships/championship.schemas";

const valid = {
  name: "Cupa Bucureștiului", ageCategories: ["AGE_15_18", "AGE_18_21"], startDate: "2027-06-01", endDate: "2027-06-30",
  maxParticipants: 16, rules: "Meciuri de 2 x 25 de minute.", prizes: "Cupă",
};

describe("validarea datelor pentru campionate (US-19)", () => {
  it("acceptă mai multe categorii și transformă datele în Date", () => {
    const data = championshipInputSchema.parse(valid);
    expect(data.ageCategories).toEqual(["AGE_15_18", "AGE_18_21"]);
    expect(data.startDate).toEqual(new Date("2027-06-01T00:00:00Z"));
    expect(data.endDate).toEqual(new Date("2027-06-30T00:00:00Z"));
  });
  it("elimină categoriile duplicate", () => {
    expect(championshipInputSchema.parse({ ...valid, ageCategories: ["SENIOR", "SENIOR"] }).ageCategories).toEqual(["SENIOR"]);
  });
  it.each([8, 512])("acceptă %i participanți (limitele)", (maxParticipants) => {
    expect(championshipInputSchema.safeParse({ ...valid, maxParticipants }).success).toBe(true);
  });
  it.each([
    { ...valid, maxParticipants: 7 }, { ...valid, maxParticipants: 513 }, { ...valid, maxParticipants: 16.5 },
    { ...valid, maxParticipants: "16" }, { ...valid, ageCategories: [] }, { ...valid, ageCategories: ["invalid"] },
    { ...valid, ageCategories: "SENIOR" }, { ...valid, ageCategories: undefined }, { ...valid, ageCategory: "SENIOR" },
    { ...valid, startDate: "2027-02-29" }, { ...valid, endDate: "2027-05-31" }, { ...valid, name: "ab" },
    { ...valid, rules: "scurt" }, { ...valid, prizes: "ab" }, { ...valid, organizerId: "x" },
  ])("refuză datele invalide %o", (input) => {
    expect(championshipInputSchema.safeParse(input).success).toBe(false);
  });
  it("pune eroarea de perioadă pe data de final", () => {
    const result = championshipInputSchema.safeParse({ ...valid, endDate: "2027-05-31" });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0].path).toEqual(["endDate"]);
  });
});
