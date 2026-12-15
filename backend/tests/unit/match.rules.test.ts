import type { MatchAgeCategory } from "../../src/generated/prisma/enums";
import {
  joinBlock, participantsCanSubmitFrom, requireCanSubmitResult, requireMatchingAge, searchPattern, validateTeams,
} from "../../src/modules/matches/match.rules";

const now = new Date("2026-11-17T10:00:00Z");
describe("categoria participantului", () => {
  it.each<[string, MatchAgeCategory]>([
    ["2014-11-18", "UNDER_12"], ["2014-11-17", "AGE_12_15"], ["2011-11-18", "AGE_12_15"],
    ["2011-11-17", "AGE_15_18"], ["2008-11-18", "AGE_15_18"], ["2008-11-17", "AGE_18_21"],
    ["2005-11-18", "AGE_18_21"], ["2005-11-17", "SENIOR"],
    ["1991-11-18", "SENIOR"], ["1991-11-17", "VETERANS_35_PLUS"],
  ])("recalculează pragul din data nașterii %s", (dob, category) => {
    expect(() => requireMatchingAge(new Date(dob), [category], now)).not.toThrow();
  });
  it("cere data nașterii și categoria potrivită", () => {
    expect(() => requireMatchingAge(null, ["SENIOR"], now)).toThrow(expect.objectContaining({ code: "DATE_OF_BIRTH_REQUIRED" }));
    expect(() => requireMatchingAge(new Date("2000-01-01"), ["AGE_15_18"], now)).toThrow(expect.objectContaining({ code: "AGE_CATEGORY_MISMATCH" }));
  });
  it("acceptă jucătorul din oricare dintre categoriile meciului", () => {
    expect(() => requireMatchingAge(new Date("2006-01-01"), ["AGE_18_21", "SENIOR"], now)).not.toThrow();
    expect(() => requireMatchingAge(new Date("2000-01-01"), ["AGE_18_21", "SENIOR"], now)).not.toThrow();
    expect(() => requireMatchingAge(new Date("1980-01-01"), ["AGE_18_21", "SENIOR"], now)).toThrow(expect.objectContaining({ code: "AGE_CATEGORY_MISMATCH" }));
  });
});

describe("de ce nu se poate înscrie jucătorul (US-10)", () => {
  const match = {
    startsAt: new Date("2026-11-17T12:00:00Z"), endsAt: new Date("2026-11-17T13:00:00Z"),
    maxPlayers: 10, participantCount: 9, ageCategories: ["SENIOR"] as MatchAgeCategory[],
  };
  const senior = new Date("2000-01-01");
  it("null dacă se poate înscrie", () => expect(joinBlock(match, senior, now)).toBeNull());
  it.each([
    ["plin", { participantCount: 10 }, senior, "MATCH_FULL", "Meciul nu mai are locuri libere."],
    ["început", { startsAt: now }, senior, "MATCH_STARTED", "Meciul a început deja."],
    ["încheiat", { startsAt: new Date(0), endsAt: now }, senior, "MATCH_ENDED", "Meciul s-a încheiat."],
    ["altă categorie", {}, new Date("2010-01-01"), "AGE_CATEGORY_MISMATCH",
      "Categoria ta de vârstă (15-18) nu corespunde. Categoria meciului: Seniori."],
    ["mai multe categorii", { ageCategories: ["AGE_18_21", "SENIOR"] as MatchAgeCategory[] }, new Date("2010-01-01"), "AGE_CATEGORY_MISMATCH",
      "Categoria ta de vârstă (15-18) nu corespunde. Categoriile meciului: 18-21, Seniori."],
  ])("%s", (_name, changes, dob, code, message) => {
    expect(joinBlock({ ...match, ...changes }, dob, now)).toEqual({ code, message });
  });
  it("fără data nașterii", () => expect(joinBlock(match, null, now)?.code).toBe("DATE_OF_BIRTH_REQUIRED"));
});

describe("textul căutat în meciuri (US-09)", () => {
  it.each([
    ["Tei", "%tei%"],
    ["ȘINCAI", "%sincai%"],
    ["Ştefan cel Mare", "%stefan cel mare%"],
    ["Țepeș Vodă", "%tepes voda%"],
    ["Bâlea Îmi", "%balea imi%"],
  ])("ignoră majusculele și diacriticele: %s", (text, pattern) => {
    expect(searchPattern(text)).toBe(pattern);
  });
  it("caută literal caracterele speciale ale LIKE", () => {
    expect(searchPattern(String.raw`50%_a\b`)).toBe(String.raw`%50\%\_a\\b%`);
  });
});

describe("cine și când introduce rezultatul (US-14)", () => {
  const endsAt = new Date("2026-11-18T11:00:00Z");
  const scheduled = { endsAt, status: "SCHEDULED" as const };
  const creator = { isCreator: true, isParticipant: false };
  const participant = { isCreator: false, isParticipant: true };
  const at = (iso: string) => new Date(iso);

  it("participanții pot introduce rezultatul la 2 ore după final", () => {
    expect(participantsCanSubmitFrom(endsAt)).toEqual(at("2026-11-18T13:00:00Z"));
  });
  it("creatorul poate introduce rezultatul exact de la ora de final, chiar dacă nu e înscris", () => {
    expect(() => requireCanSubmitResult(scheduled, creator, endsAt)).not.toThrow();
  });
  it.each([creator, participant])("nimeni nu introduce rezultatul înainte de final", (user) => {
    expect(() => requireCanSubmitResult(scheduled, user, at("2026-11-18T10:59:59Z")))
      .toThrow(expect.objectContaining({ code: "MATCH_NOT_ENDED" }));
  });
  it("participantul așteaptă perioada de prioritate a creatorului", () => {
    expect(() => requireCanSubmitResult(scheduled, participant, at("2026-11-18T12:59:59Z")))
      .toThrow(expect.objectContaining({ code: "CREATOR_PRIORITY", status: 403 }));
    expect(() => requireCanSubmitResult(scheduled, participant, at("2026-11-18T13:00:00Z"))).not.toThrow();
  });
  it("cine nu e creator sau participant nu poate introduce rezultatul", () => {
    expect(() => requireCanSubmitResult(scheduled, { isCreator: false, isParticipant: false }, at("2026-11-19T00:00:00Z")))
      .toThrow(expect.objectContaining({ code: "NOT_MATCH_MEMBER", status: 403 }));
  });
  it.each([creator, participant])("rezultatul se introduce o singură dată", (user) => {
    expect(() => requireCanSubmitResult({ endsAt, status: "FINISHED" }, user, at("2026-11-19T00:00:00Z")))
      .toThrow(expect.objectContaining({ code: "RESULT_ALREADY_SUBMITTED", status: 409 }));
  });
});

describe("echipele din rezultat (US-14)", () => {
  const players = ["a", "b", "c", "d"];
  it("acceptă toți participanții împărțiți în două echipe, chiar inegale", () => {
    expect(() => validateTeams(players, ["a", "b"], ["c", "d"])).not.toThrow();
    expect(() => validateTeams(players, ["a"], ["b", "c", "d"])).not.toThrow();
  });
  it("cere cel puțin 2 participanți", () => {
    expect(() => validateTeams(["a"], ["a"], [])).toThrow(expect.objectContaining({ code: "NOT_ENOUGH_PARTICIPANTS" }));
  });
  it.each([
    ["o echipă goală", ["a", "b", "c", "d"], []],
    ["un jucător lipsă", ["a", "b"], ["c"]],
    ["un jucător în ambele echipe", ["a", "b"], ["b", "c", "d"]],
    ["un jucător dublat în aceeași echipă", ["a", "a", "b"], ["c", "d"]],
    ["cineva neînscris", ["a", "b"], ["c", "d", "x"]],
  ])("respinge %s", (_label, teamA, teamB) => {
    expect(() => validateTeams(players, teamA, teamB)).toThrow(expect.objectContaining({ code: "INVALID_TEAMS", status: 400 }));
  });
});
