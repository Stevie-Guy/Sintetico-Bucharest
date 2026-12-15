import { buildDisplayName, buildGreetingName } from "../../src/modules/profile/display-name";

describe("buildGreetingName", () => {
  it("folosește porecla, altfel doar prenumele", () => {
    expect(buildGreetingName({ firstName: "Alex", lastName: "Popescu", nickname: "Popi" })).toBe("Popi");
    expect(buildGreetingName({ firstName: "Alex", lastName: "Popescu", nickname: null })).toBe("Alex");
    expect(buildGreetingName({ firstName: null, lastName: null, nickname: null })).toBeNull();
  });
});

describe("buildDisplayName", () => {
  it("folosește porecla când există", () => {
    expect(buildDisplayName({ firstName: "Alex", lastName: "Popescu", nickname: "Popi" })).toBe("Popi");
  });

  it("fără poreclă folosește prenumele și numele", () => {
    expect(buildDisplayName({ firstName: "Alex", lastName: "Popescu", nickname: null })).toBe("Alex Popescu");
    expect(buildDisplayName({ firstName: "Alex", lastName: "Popescu", nickname: "  " })).toBe("Alex Popescu");
    expect(buildDisplayName({ firstName: "Alex", lastName: null, nickname: null })).toBe("Alex");
  });

  it("e null când nu e completat nimic", () => {
    expect(buildDisplayName({ firstName: null, lastName: null, nickname: null })).toBeNull();
  });
});
