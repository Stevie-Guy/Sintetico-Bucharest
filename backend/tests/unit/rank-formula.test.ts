import {
  expectedScore, INITIAL_RANK, MAX_RANK_CHANGE, MIN_RANK_CHANGE, matchAverage, matchRankChanges, RANK_FAR_GAP_THRESHOLD,
  RANK_GAP_THRESHOLD, rankChange, rankGap, teamOutcome,
} from "../../src/modules/rank/rank-formula";

describe("variația de rank (US-15)", () => {
  it("la rank egal cu media: +30 la victorie, −30 la înfrângere, 0 la egal", () => {
    expect(rankChange(1000, 1000, "WIN")).toBe(30);
    expect(rankChange(1000, 1000, "LOSS")).toBe(-30);
    expect(rankChange(1000, 1000, "DRAW")).toBe(0);
    expect(rankChange(1450, 1450, "WIN")).toBe(30);
  });

  it("exemplele din documentație: 200 de puncte sub sau peste medie", () => {
    expect(rankChange(800, 1000, "WIN")).toBe(46);
    expect(rankChange(800, 1000, "LOSS")).toBe(-14);
    expect(rankChange(1200, 1000, "WIN")).toBe(14);
    expect(rankChange(1200, 1000, "LOSS")).toBe(-46);
  });

  it("la victorie, cu cât rank-ul e mai mic față de medie, cu atât câștigă mai mult", () => {
    const gains = [700, 850, 950, 1000, 1050, 1150, 1300].map((rank) => rankChange(rank, 1000, "WIN"));
    for (let i = 1; i < gains.length; i++) expect(gains[i]).toBeLessThan(gains[i - 1]);
    expect(gains.every((gain) => gain > 0)).toBe(true);
  });

  it("la înfrângere, cu cât rank-ul e mai mare față de medie, cu atât pierde mai mult", () => {
    const losses = [700, 850, 950, 1000, 1050, 1150, 1300].map((rank) => -rankChange(rank, 1000, "LOSS"));
    for (let i = 1; i < losses.length; i++) expect(losses[i]).toBeGreaterThan(losses[i - 1]);
    expect(losses.every((loss) => loss > 0)).toBe(true);
  });

  it("la egal, jucătorul se apropie de medie", () => {
    expect(rankChange(800, 1000, "DRAW")).toBe(16);
    expect(rankChange(1200, 1000, "DRAW")).toBe(-16);
  });

  it.each([100, 400, 1000, 3000])("variația rămâne între limite, oricât de mare e diferența (rank %i, media 1500)", (rank) => {
    for (const outcome of ["WIN", "LOSS"] as const) {
      const change = Math.abs(rankChange(rank, 1500, outcome));
      expect(change).toBeGreaterThanOrEqual(MIN_RANK_CHANGE);
      expect(change).toBeLessThanOrEqual(MAX_RANK_CHANGE);
    }
    expect(Math.abs(rankChange(rank, 1500, "DRAW"))).toBeLessThanOrEqual(MAX_RANK_CHANGE);
  });

  it("limitele se aplică la diferențe extreme", () => {
    expect(rankChange(100, 3000, "WIN")).toBe(MAX_RANK_CHANGE);
    expect(rankChange(100, 3000, "LOSS")).toBe(-MIN_RANK_CHANGE);
    expect(rankChange(3000, 100, "WIN")).toBe(MIN_RANK_CHANGE);
    expect(rankChange(3000, 100, "LOSS")).toBe(-MAX_RANK_CHANGE);
  });

  it("rank-ul nu devine negativ", () => {
    expect(rankChange(10, 10, "LOSS")).toBe(-10);
    expect(rankChange(3, 1000, "LOSS")).toBe(-3);
    expect(rankChange(0, 1000, "LOSS")).toBe(0);
    expect(rankChange(0, 0, "DRAW")).toBe(0);
  });

  it("șansa așteptată e 0,5 la egalitate și simetrică față de medie", () => {
    expect(expectedScore(1000, 1000)).toBe(0.5);
    expect(expectedScore(1200, 1000) + expectedScore(800, 1000)).toBeCloseTo(1);
  });

  it("contul nou pornește de la 0 puncte; la prima înfrângere nu pierde nimic", () => {
    expect(INITIAL_RANK).toBe(0);
    expect(rankChange(INITIAL_RANK, INITIAL_RANK, "WIN")).toBe(30);
    expect(rankChange(INITIAL_RANK, INITIAL_RANK, "LOSS")).toBe(0);
  });
});

describe("rank-ul mediu și semnalul din lobby (US-13)", () => {
  it("media participanților; indisponibilă fără participanți", () => {
    expect(matchAverage([])).toBeNull();
    expect(matchAverage([1000])).toBe(1000);
    expect(matchAverage([900, 1000, 1150])).toBeCloseTo(1016.67);
  });

  it(`semnalează diferențele de cel puțin ${RANK_GAP_THRESHOLD} de puncte cu o săgeată`, () => {
    expect(rankGap(1200, 1000)).toBe("ABOVE");
    expect(rankGap(1499, 1000)).toBe("ABOVE");
    expect(rankGap(1199, 1000)).toBeNull();
    expect(rankGap(800, 1000)).toBe("BELOW");
    expect(rankGap(501, 1000)).toBe("BELOW");
    expect(rankGap(801, 1000)).toBeNull();
    expect(rankGap(1000, 1000)).toBeNull();
    expect(rankGap(1000, null)).toBeNull();
  });

  it(`semnalează diferențele de cel puțin ${RANK_FAR_GAP_THRESHOLD} de puncte cu două săgeți`, () => {
    expect(rankGap(1500, 1000)).toBe("FAR_ABOVE");
    expect(rankGap(3000, 1000)).toBe("FAR_ABOVE");
    expect(rankGap(500, 1000)).toBe("FAR_BELOW");
    expect(rankGap(0, 600)).toBe("FAR_BELOW");
  });
});

describe("variațiile tuturor participanților după un meci", () => {
  it("rezultatul echipei după scor", () => {
    expect(teamOutcome("A", 3, 1)).toBe("WIN");
    expect(teamOutcome("B", 3, 1)).toBe("LOSS");
    expect(teamOutcome("A", 0, 2)).toBe("LOSS");
    expect(teamOutcome("B", 0, 2)).toBe("WIN");
    expect(teamOutcome("A", 2, 2)).toBe("DRAW");
    expect(teamOutcome("B", 2, 2)).toBe("DRAW");
  });

  it("media se calculează din toți participanții, din ambele echipe", () => {
    const changes = matchRankChanges([
      { userId: "a1", rank: 800, team: "A" }, { userId: "a2", rank: 1000, team: "A" },
      { userId: "b1", rank: 1000, team: "B" }, { userId: "b2", rank: 1200, team: "B" },
    ], 2, 1);
    expect(Object.fromEntries(changes)).toEqual({ a1: 46, a2: 30, b1: -30, b2: -46 });
  });

  it("niciun participant, nicio variație", () => {
    expect(matchRankChanges([], 1, 0).size).toBe(0);
  });
});
