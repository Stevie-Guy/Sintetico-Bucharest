/**
 * Numele văzut de toată lumea: porecla, dacă există, altfel „Prenume Nume”. Null dacă nu e completat nimic.
 *
 * Se salvează în `User.name` la fiecare modificare a profilului, ca listele, clasamentul (inclusiv
 * ordonarea în SQL) și sesiunea să folosească același nume fără să cunoască regula.
 */
export function buildDisplayName(profile: {
  firstName: string | null;
  lastName: string | null;
  nickname: string | null;
}): string | null {
  const nickname = profile.nickname?.trim();
  if (nickname) return nickname;
  return [profile.firstName, profile.lastName].map((part) => part?.trim()).filter(Boolean).join(" ") || null;
}

/** Numele din salut („Salut, …!”): porecla sau, fără ea, doar prenumele. */
export function buildGreetingName(profile: Parameters<typeof buildDisplayName>[0]): string | null {
  return profile.nickname?.trim() || profile.firstName?.trim() || buildDisplayName(profile);
}
