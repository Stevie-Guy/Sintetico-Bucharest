import { AgeCategory, calculateAgeCategory } from "../../src/modules/profile/age-category";

function utcDate(value: string) {
  return new Date(`${value}T00:00:00.000Z`);
}

describe("calculateAgeCategory", () => {
  it.each([
    ["2014-06-16", AgeCategory.Under12],
    ["2014-06-15", AgeCategory.Age12To15],
    ["2011-06-16", AgeCategory.Age12To15],
    ["2011-06-15", AgeCategory.Age15To18],
    ["2008-06-16", AgeCategory.Age15To18],
    ["2008-06-15", AgeCategory.Age18To21],
    ["2005-06-16", AgeCategory.Age18To21],
    ["2005-06-15", AgeCategory.Seniori],
    ["1991-06-16", AgeCategory.Seniori],
    ["1991-06-15", AgeCategory.Veterani35Plus],
  ] as const)("încadrează data nașterii %s la categoria %s", (dateOfBirth, category) => {
    expect(calculateAgeCategory(utcDate(dateOfBirth), utcDate("2026-06-15"))).toBe(category);
  });

  it("schimbă categoria în chiar ziua împlinirii pragului de vârstă", () => {
    const dateOfBirth = utcDate("2014-06-16");

    expect(calculateAgeCategory(dateOfBirth, utcDate("2026-06-15"))).toBe(AgeCategory.Under12);
    expect(calculateAgeCategory(dateOfBirth, utcDate("2026-06-16"))).toBe(AgeCategory.Age12To15);
  });

  it("tratează ziua de 29 februarie ca aniversare pe 1 martie în anii nebisecți", () => {
    const dateOfBirth = utcDate("2008-02-29");

    expect(calculateAgeCategory(dateOfBirth, utcDate("2043-02-28"))).toBe(AgeCategory.Seniori);
    expect(calculateAgeCategory(dateOfBirth, utcDate("2043-03-01"))).toBe(AgeCategory.Veterani35Plus);
  });

  it("folosește textele afișate în aplicație", () => {
    expect(Object.values(AgeCategory)).toEqual(["Sub 12", "12-15", "15-18", "18-21", "Seniori", "Veterani 35+"]);
  });

  it("refuză date invalide sau viitoare", () => {
    expect(() => calculateAgeCategory(new Date("invalid"), utcDate("2026-06-15"))).toThrow(RangeError);
    expect(() => calculateAgeCategory(utcDate("2026-06-16"), utcDate("2026-06-15"))).toThrow(RangeError);
  });
});
