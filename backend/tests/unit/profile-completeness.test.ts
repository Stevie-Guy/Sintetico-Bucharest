import { isProfileComplete } from "../../src/modules/profile/profile-completeness";

describe("isProfileComplete", () => {
  it("cere numele, prenumele și telefonul", () => {
    expect(isProfileComplete({ firstName: "Alex", lastName: "Popescu", phoneNumber: "+40712345678" })).toBe(true);
    expect(isProfileComplete({ firstName: null, lastName: "Popescu", phoneNumber: "+40712345678" })).toBe(false);
    expect(isProfileComplete({ firstName: "Alex", lastName: null, phoneNumber: "+40712345678" })).toBe(false);
    expect(isProfileComplete({ firstName: "Alex", lastName: "Popescu", phoneNumber: null })).toBe(false);
    expect(isProfileComplete({ firstName: null, lastName: null, phoneNumber: null })).toBe(false);
  });

  it("nu acceptă valori formate doar din spații", () => {
    expect(isProfileComplete({ firstName: "Alex", lastName: "   ", phoneNumber: "+40712345678" })).toBe(false);
    expect(isProfileComplete({ firstName: "Alex", lastName: "Popescu", phoneNumber: " " })).toBe(false);
  });
});
