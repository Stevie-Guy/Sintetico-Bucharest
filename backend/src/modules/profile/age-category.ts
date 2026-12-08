/** Categoriile de vârstă, cu textul afișat: Sub 12, 12-15, 15-18, 18-21, Seniori (21-34), Veterani 35+. */
export enum AgeCategory {
  Under12 = "Sub 12",
  Age12To15 = "12-15",
  Age15To18 = "15-18",
  Age18To21 = "18-21",
  Seniori = "Seniori",
  Veterani35Plus = "Veterani 35+",
}

export function calculateAgeCategory(dateOfBirth: Date, currentDate = new Date()): AgeCategory {
  const birthTime = dateOfBirth.getTime();
  const currentTime = currentDate.getTime();
  if (!Number.isFinite(birthTime) || !Number.isFinite(currentTime)) {
    throw new RangeError("Data nașterii și data curentă trebuie să fie valide.");
  }

  const birthYear = dateOfBirth.getUTCFullYear();
  const currentYear = currentDate.getUTCFullYear();
  const birthdayThisYear = Date.UTC(currentYear, dateOfBirth.getUTCMonth(), dateOfBirth.getUTCDate());
  const today = Date.UTC(currentYear, currentDate.getUTCMonth(), currentDate.getUTCDate());
  const age = currentYear - birthYear - (today < birthdayThisYear ? 1 : 0);

  if (age < 0) {
    throw new RangeError("Data nașterii nu poate fi în viitor.");
  }
  // Limita de sus a fiecărei categorii e exclusivă: la 15 ani se trece din 12-15 în 15-18.
  if (age < 12) return AgeCategory.Under12;
  if (age < 15) return AgeCategory.Age12To15;
  if (age < 18) return AgeCategory.Age15To18;
  if (age < 21) return AgeCategory.Age18To21;
  if (age < 35) return AgeCategory.Seniori;
  return AgeCategory.Veterani35Plus;
}
