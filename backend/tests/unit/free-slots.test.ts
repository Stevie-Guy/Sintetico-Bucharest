import { freeStartTimes, rangesOverlap } from "../../src/modules/teren/free-slots";

const h = (hours: number, minutes = 0) => hours * 60 + minutes;

describe("calculul intervalelor libere (US-06, US-07)", () => {
  it("oferă ore de început din 15 în 15 minute, care se termină până la închidere", () => {
    const starts = freeStartTimes({ opensAt: h(9), closesAt: h(11), durationMinutes: 60, busy: [] });
    expect(starts).toEqual([h(9), h(9, 15), h(9, 30), h(9, 45), h(10)]);
  });

  it("nu oferă nimic dacă durata nu încape în program", () => {
    expect(freeStartTimes({ opensAt: h(9), closesAt: h(11), durationMinutes: 180, busy: [] })).toEqual([]);
  });

  it("aliniază prima oră la ceas când programul începe la un minut oarecare", () => {
    const starts = freeStartTimes({ opensAt: h(9, 10), closesAt: h(10, 45), durationMinutes: 60, busy: [] });
    expect(starts).toEqual([h(9, 15), h(9, 30), h(9, 45)]);
  });

  it("exclude orele care se suprapun cu intervale ocupate, dar permite intervalele adiacente", () => {
    const busy = [{ startsAt: h(10), endsAt: h(11, 30) }];
    const starts = freeStartTimes({ opensAt: h(9), closesAt: h(13), durationMinutes: 60, busy });
    expect(starts).toEqual([h(9), h(11, 30), h(11, 45), h(12)]);
  });

  it("ține cont de durata aleasă: 1h30 nu mai încape înaintea unei rezervări la o oră distanță", () => {
    const busy = [{ startsAt: h(10), endsAt: h(11) }];
    expect(freeStartTimes({ opensAt: h(9), closesAt: h(12, 30), durationMinutes: 90, busy })).toEqual([h(11)]);
    expect(freeStartTimes({ opensAt: h(9), closesAt: h(12, 30), durationMinutes: 60, busy })).toEqual([h(9), h(11), h(11, 15), h(11, 30)]);
  });

  it("acceptă un program de 24 de ore", () => {
    const starts = freeStartTimes({ opensAt: 0, closesAt: 24 * 60, durationMinutes: 120, busy: [] });
    expect(starts[0]).toBe(0);
    expect(starts.at(-1)).toBe(h(22));
    expect(starts).toHaveLength(89);
  });

  it("tratează intervalele ca semi-deschise", () => {
    expect(rangesOverlap({ startsAt: h(9), endsAt: h(10) }, { startsAt: h(10), endsAt: h(11) })).toBe(false);
    expect(rangesOverlap({ startsAt: h(9), endsAt: h(10, 1) }, { startsAt: h(10), endsAt: h(11) })).toBe(true);
    expect(rangesOverlap({ startsAt: h(9), endsAt: h(12) }, { startsAt: h(10), endsAt: h(11) })).toBe(true);
  });
});
