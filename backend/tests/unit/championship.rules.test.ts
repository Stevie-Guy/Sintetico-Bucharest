import {
  championshipEligibility,
  hasChampionshipEnded,
  hasChampionshipStarted,
  type EligibilityInput,
} from "../../src/modules/championships/championship.rules";

const now = new Date("2026-12-08T12:00:00Z");
const day = (iso: string) => new Date(`${iso}T00:00:00Z`);
const bornAged = (age: number) => new Date(Date.UTC(now.getUTCFullYear() - age - 1, 0, 1));

function input(changes: {
  championship?: Partial<EligibilityInput["championship"]>;
  participantCount?: number;
  viewer?: Partial<EligibilityInput["viewer"]>;
} = {}): EligibilityInput {
  return {
    championship: {
      ageCategories: ["AGE_18_21", "SENIOR"], startDate: day("2027-01-10"), endDate: day("2027-01-31"), maxParticipants: 8,
      ...changes.championship,
    },
    participantCount: changes.participantCount ?? 0,
    viewer: { role: "PLAYER", dateOfBirth: bornAged(25), isEnrolled: false, ...changes.viewer },
  };
}

describe("championshipEligibility", () => {
  it("jucătorul din categorie, înainte de start și cu locuri libere, poate participa", () => {
    expect(championshipEligibility(input(), now)).toEqual({ status: "AVAILABLE" });
  });

  it.each(["CHAMPIONSHIP_ORGANIZER", "ADMIN"] as const)("%s poate participa ca jucător", (role) => {
    expect(championshipEligibility(input({ viewer: { role } }), now).status).toBe("AVAILABLE");
  });

  it("administratorul de teren nu poate participa", () => {
    expect(championshipEligibility(input({ viewer: { role: "FIELD_ADMIN" } }), now).reason?.code).toBe("NOT_A_PLAYER");
  });

  it("jucătorul deja înscris e ENROLLED, chiar dacă între timp s-a umplut", () => {
    expect(championshipEligibility(input({ viewer: { isEnrolled: true }, participantCount: 8 }), now)).toEqual({ status: "ENROLLED" });
  });

  it("refuză campionatul încheiat", () => {
    const result = championshipEligibility(input({ championship: { startDate: day("2026-11-01"), endDate: day("2026-11-30") } }), now);
    expect(result.reason).toEqual({ code: "ENDED", message: "Campionatul s-a încheiat." });
  });

  it("refuză campionatul început, care nu s-a încheiat", () => {
    const result = championshipEligibility(input({ championship: { startDate: day("2026-12-01"), endDate: day("2026-12-08") } }), now);
    expect(result.reason?.code).toBe("ALREADY_STARTED");
  });

  it("cere data nașterii", () => {
    expect(championshipEligibility(input({ viewer: { dateOfBirth: null } }), now).reason?.code).toBe("DATE_OF_BIRTH_REQUIRED");
  });

  it("refuză altă categorie, cu categoria jucătorului și ale campionatului în mesaj", () => {
    const result = championshipEligibility(input({ viewer: { dateOfBirth: bornAged(16) } }), now);
    expect(result).toEqual({
      status: "UNAVAILABLE",
      reason: {
        code: "AGE_CATEGORY_MISMATCH",
        message: "Categoria ta de vârstă (15-18) nu poate participa. Categoriile campionatului: 18-21, Seniori.",
      },
    });
  });

  it("folosește singularul când campionatul are o singură categorie", () => {
    const result = championshipEligibility(input({ championship: { ageCategories: ["VETERANS_35_PLUS"] } }), now);
    expect(result.reason?.message).toBe("Categoria ta de vârstă (Seniori) nu poate participa. Categoria campionatului: Veterani 35+.");
  });

  it("refuză campionatul plin", () => {
    expect(championshipEligibility(input({ participantCount: 8 }), now).reason).toEqual({ code: "FULL", message: "Nu mai sunt locuri libere." });
  });

  it("arată primul motiv: un campionat început contează înaintea categoriei", () => {
    const result = championshipEligibility(
      input({ championship: { startDate: day("2026-12-01") }, viewer: { dateOfBirth: bornAged(16) } }), now,
    );
    expect(result.reason?.code).toBe("ALREADY_STARTED");
  });
});

describe("începutul și sfârșitul campionatului", () => {
  it("a început din ziua de start", () => {
    expect(hasChampionshipStarted(day("2026-12-08"), now)).toBe(true);
    expect(hasChampionshipStarted(day("2026-12-09"), now)).toBe(false);
  });

  it("se încheie după ultima zi, nu în ea", () => {
    expect(hasChampionshipEnded(day("2026-12-08"), now)).toBe(false);
    expect(hasChampionshipEnded(day("2026-12-07"), now)).toBe(true);
  });
});
