import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { ApiError } from "@/api/client";
import { ChoiceList } from "@/components/choice-list";
import { FormError, formStyles, PrimaryButton, SecondaryButton } from "@/components/form";
import {
  Avatar, Badge, Card, ChipRow, ErrorState, Hint, IconBubble, LoadingState, Notice, Screen, SectionTitle, TextField,
} from "@/components/ui";
import { displayName, roleLabel, viewRoles } from "@/features/auth/api";
import { useAuth } from "@/features/auth/auth-context";
import { useSession } from "@/features/auth/use-session";
import { getProfile, updateProfile, type PlayerProfile, type RankStanding } from "@/features/profile/api";
import { isValidDate, todayIso } from "@/lib/datetime";
import { countLabel, feet, positions, type DominantFoot, type PlayerPosition } from "@/lib/labels";
import { errorMessage, useResource } from "@/lib/use-resource";
import { colors } from "@/theme";

// „Contul meu”: datele contului, perspectiva Administratorului, profilul și deconectarea, pe un singur ecran.
// US-02: de aici utilizatorul se poate deconecta oricând, chiar dacă profilul nu se încarcă.
// US-03: editare profil. US-04: categoria de vârstă, calculată de server din data nașterii (doar afișată).
// US-12: rank-ul (poziția după puncte printre toți jucătorii) și punctele, doar în perspectiva de jucător.
// Numele, prenumele și telefonul sunt obligatorii pentru orice acțiune, la toate rolurile; Administratorul e scutit doar în perspectiva lui.
// Porecla e opțională; dacă există, apare peste tot în locul numelui (regula o aplică serverul).
// Datele de jucător (naștere, poziție, picior, categorie) apar doar din perspectiva de jucător.
export default function AccountScreen() {
  const session = useSession();
  const { refreshUser, setActiveRole, signOut } = useAuth();
  const profile = useResource(
    () => (session ? getProfile(session.token) : Promise.resolve(null)),
    [session?.token],
  );

  const [lastName, setLastName] = useState("");
  const [firstName, setFirstName] = useState("");
  const [nickname, setNickname] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [position, setPosition] = useState<PlayerPosition | null>(null);
  const [foot, setFoot] = useState<DominantFoot | null>(null);
  const [phone, setPhone] = useState("");
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [loadedId, setLoadedId] = useState<string | null>(null);

  // Formularul se completează o singură dată, la prima încărcare, ca reîncărcarea să nu șteargă ce scrii.
  useEffect(() => {
    if (profile.data && loadedId !== profile.data.id) {
      fill(profile.data);
      setLoadedId(profile.data.id);
    }
  }, [profile.data, loadedId]);

  function fill(p: PlayerProfile) {
    setLastName(p.lastName ?? "");
    setFirstName(p.firstName ?? "");
    setNickname(p.nickname ?? "");
    setDateOfBirth(p.dateOfBirth ? p.dateOfBirth.slice(0, 10) : "");
    setPosition(p.preferredPosition);
    setFoot(p.dominantFoot);
    setPhone(p.phoneNumber ?? "");
  }

  // După deconectare (sau fără sesiune) se revine la ecranul de început.
  if (!session) return <Redirect href="/" />;

  const name = profile.data?.name ?? displayName(session.user);

  async function handleSignOut() {
    setSigningOut(true);
    await signOut();
  }

  async function handleSave() {
    if (!session) return;
    setSaved(false);
    setFormError(null);

    const errors: Record<string, string[]> = {};
    const dob = dateOfBirth.trim();
    if (dob && !isValidDate(dob)) errors.dateOfBirth = ["Scrie data în formatul AAAA-LL-ZZ, de ex. 2001-05-23."];
    else if (dob && dob > todayIso()) errors.dateOfBirth = ["Data nașterii nu poate fi în viitor."];
    const phoneValue = phone.replace(/\s/g, "");
    if (phoneValue && !/^\+40\d{9}$/.test(phoneValue)) {
      errors.phoneNumber = ["Numărul trebuie să aibă formatul +40 urmat de 9 cifre."];
    }
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;

    setSaving(true);
    try {
      const contact = {
        lastName: lastName.trim() || null,
        firstName: firstName.trim() || null,
        nickname: nickname.trim() || null,
        phoneNumber: phoneValue || null,
      };
      const updated = await updateProfile(
        session.token,
        session.isPlayer ? { ...contact, dateOfBirth: dob || null, preferredPosition: position, dominantFoot: foot } : contact,
      );
      profile.setData(updated);
      fill(updated);
      setSaved(true);
      // Actualizează `profileComplete` din sesiune, ca acțiunile să se deblocheze imediat.
      await refreshUser().catch(() => {});
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setFieldErrors(err.fields);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen
      footer={
        profile.data ? (
          <PrimaryButton label="Salvează profilul" onPress={handleSave} loading={saving} style={styles.footerButton} />
        ) : undefined
      }
    >
      <Card>
        <View style={styles.header}>
          <Avatar name={name} size={64} highlighted />
          <View style={styles.headerText}>
            <Text style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text style={styles.email} numberOfLines={1}>
              {session.user.email}
            </Text>
            <View style={styles.badges}>
              <Badge label={roleLabel(session.user.role)} tone="success" />
              {!session.isPlayer || !profile.data ? null : profile.data.ageCategory ? (
                <Badge label={`Categoria ${profile.data.ageCategory}`} tone="success" />
              ) : (
                <Badge label="Categorie necunoscută" tone="warning" />
              )}
            </View>
          </View>
        </View>
      </Card>
      <Notice
        message={
          session.mustCompleteProfile
            ? "Completează numele, prenumele și numărul de telefon ca să poți folosi aplicația."
            : null
        }
        tone="warning"
      />

      {session.user.role === "ADMIN" && (
        <View>
          <SectionTitle>Vezi aplicația ca</SectionTitle>
          <Hint>Alege un tip de cont ca să vezi aplicația din perspectiva lui. Ai acces la toate acțiunile acelui rol.</Hint>
          <ChoiceList options={viewRoles} selected={session.activeRole} onSelect={setActiveRole} />
        </View>
      )}

      {profile.loading && !profile.data ? (
        <LoadingState />
      ) : profile.error && !profile.data ? (
        <ErrorState message={profile.error} onRetry={profile.reload} />
      ) : profile.data ? (
        <View>
          {session.isPlayer && <RankCard rank={profile.data.rank} />}
          {session.isPlayer && (
            <Hint>
              {profile.data.ageCategory
                ? "Categoria se calculează automat din data nașterii și nu se poate edita."
                : "Completează data nașterii ca să afli categoria și să te poți înscrie la meciuri."}
            </Hint>
          )}

          <SectionTitle>Date personale</SectionTitle>
          <TextField
            label={session.activeRole === "ADMIN" ? "Nume" : "Nume (obligatoriu)"}
            value={lastName}
            onChangeText={setLastName}
            placeholder="Ex. Popescu"
            maxLength={60}
            errors={fieldErrors.lastName}
          />
          <TextField
            label={session.activeRole === "ADMIN" ? "Prenume" : "Prenume (obligatoriu)"}
            value={firstName}
            onChangeText={setFirstName}
            placeholder="Ex. Andrei"
            maxLength={60}
            errors={fieldErrors.firstName}
          />
          <TextField
            label="Poreclă (opțional)"
            value={nickname}
            onChangeText={setNickname}
            hint="Dacă o completezi, apare peste tot în aplicație în locul numelui."
            maxLength={30}
            errors={fieldErrors.nickname}
          />
          <TextField
            label={session.activeRole === "ADMIN" ? "Telefon" : "Telefon (obligatoriu)"}
            value={phone}
            onChangeText={setPhone}
            placeholder="+40712345678"
            keyboardType="phone-pad"
            maxLength={16}
            errors={fieldErrors.phoneNumber}
          />

          {session.isPlayer && (
            <>
              <TextField
                label="Data nașterii"
                value={dateOfBirth}
                onChangeText={setDateOfBirth}
                placeholder="AAAA-LL-ZZ"
                hint="Ex. 2001-05-23"
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                errors={fieldErrors.dateOfBirth}
              />

              <SectionTitle>Pe teren</SectionTitle>
              <Text style={[formStyles.label, styles.firstLabel]}>Poziție preferată</Text>
              <ChipRow options={positions} selected={position} onSelect={setPosition} allLabel="Nespecificat" />

              <Text style={formStyles.label}>Picior dominant</Text>
              <ChipRow options={feet} selected={foot} onSelect={setFoot} allLabel="Nespecificat" />
            </>
          )}

          <FormError message={formError} />
          <Notice message={saved ? "Profilul a fost salvat." : null} tone="success" />
        </View>
      ) : null}

      <SecondaryButton label="Deconectare" icon="🚪" danger onPress={handleSignOut} loading={signingOut} style={styles.signOut} />
    </Screen>
  );
}

/** US-12: rank-ul și punctele din spatele lui; se actualizează după fiecare meci finalizat. */
function RankCard({ rank }: { rank: RankStanding }) {
  return (
    <Card>
      <View style={styles.rankRow}>
        <IconBubble icon="🏆" />
        <View style={styles.headerText}>
          {rank.position !== null && <Text style={styles.rankValue}>Rank {rank.position}</Text>}
          <Text style={styles.rankPoints}>{countLabel(rank.points, "punct", "puncte")}</Text>
        </View>
      </View>
      <Text style={styles.rankHint}>
        După fiecare meci câștigi sau pierzi puncte, în funcție de rank-ul tău față de media meciului: cu cât ești mai
        jos față de medie, cu atât câștigi mai mult și pierzi mai puțin.
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: 14 },
  headerText: { flex: 1, gap: 4 },
  name: { fontSize: 20, fontWeight: "800", color: colors.text },
  email: { fontSize: 14, color: colors.textMuted },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  signOut: { marginTop: 28 },
  firstLabel: { marginTop: 0 },
  rankRow: { flexDirection: "row", alignItems: "center", gap: 14 },
  rankValue: { fontSize: 24, fontWeight: "800", color: colors.primaryPressed },
  rankPoints: { fontSize: 14, color: colors.text, fontWeight: "600" },
  rankHint: { fontSize: 13, color: colors.textMuted, marginTop: 10 },
  footerButton: { marginTop: 8 },
});
