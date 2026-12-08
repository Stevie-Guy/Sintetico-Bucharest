import { useState } from "react";
import { Text, View } from "react-native";
import { ApiError } from "@/api/client";
import { FieldError, FormError, formStyles, PrimaryButton } from "@/components/form";
import { Hint, MultiChipRow, TextField } from "@/components/ui";
import { useProfileGate } from "@/features/profile/profile-gate";
import { isValidDate } from "@/lib/datetime";
import { errorMessage } from "@/lib/use-resource";
import { AGE_CATEGORY_OPTIONS, type AgeCategory, type ChampionshipInput } from "./api";

/**
 * Formularul de campionat (US-19), comun pentru creare și editare.
 * Regulile sunt cele din backend: nume 3–128, cel puțin o categorie de vârstă, date valide cu finalul
 * după început, 8–512 participanți, regulament de minim 10 caractere, premii de minim 3.
 */
export function ChampionshipForm({
  initial,
  submitLabel,
  feature,
  onSubmit,
}: {
  initial?: ChampionshipInput;
  submitLabel: string;
  /** Pentru overlay-ul de profil incomplet: „Completează-ți profilul pentru a …”. */
  feature: string;
  onSubmit: (input: ChampionshipInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [ageCategories, setAgeCategories] = useState<AgeCategory[]>(initial?.ageCategories ?? []);
  const [startDate, setStartDate] = useState(initial?.startDate.slice(0, 10) ?? "");
  const [endDate, setEndDate] = useState(initial?.endDate.slice(0, 10) ?? "");
  const [maxParticipants, setMaxParticipants] = useState(initial ? String(initial.maxParticipants) : "");
  const [prizes, setPrizes] = useState(initial?.prizes ?? "");
  const [rules, setRules] = useState(initial?.rules ?? "");
  const [errors, setErrors] = useState<Record<string, string[]>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { requireProfile } = useProfileGate();

  async function handleSubmit() {
    setFormError(null);
    const next: Record<string, string[]> = {};
    if (name.trim().length < 3) next.name = ["Numele trebuie să aibă cel puțin 3 caractere."];
    if (ageCategories.length === 0) next.ageCategories = ["Alege cel puțin o categorie de vârstă."];
    if (!isValidDate(startDate)) next.startDate = ["Scrie data în formatul AAAA-LL-ZZ."];
    if (!isValidDate(endDate)) next.endDate = ["Scrie data în formatul AAAA-LL-ZZ."];
    else if (isValidDate(startDate) && endDate < startDate) {
      next.endDate = ["Data de final nu poate fi înaintea datei de început."];
    }
    const max = Number(maxParticipants);
    if (!Number.isInteger(max) || max < 8 || max > 512) {
      next.maxParticipants = ["Scrie un număr întreg între 8 și 512."];
    }
    if (prizes.trim().length < 3) next.prizes = ["Premiile trebuie să aibă cel puțin 3 caractere."];
    if (rules.trim().length < 10) next.rules = ["Regulamentul trebuie să aibă cel puțin 10 caractere."];
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      await onSubmit({
        name: name.trim(),
        ageCategories,
        startDate,
        endDate,
        maxParticipants: max,
        prizes: prizes.trim(),
        rules: rules.trim(),
      });
    } catch (err) {
      if (err instanceof ApiError && Object.keys(err.fields).length) setErrors(err.fields);
      setFormError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <View>
      <TextField
        label="Nume competiție"
        value={name}
        onChangeText={setName}
        placeholder="ex. Cupa Bucureștiului"
        maxLength={128}
        errors={errors.name}
      />

      <Text style={formStyles.label}>Categorii de vârstă</Text>
      <MultiChipRow options={AGE_CATEGORY_OPTIONS} selected={ageCategories} onChange={setAgeCategories} />
      <FieldError messages={errors.ageCategories} />
      <Hint>Poți alege mai multe. Se pot înscrie doar jucătorii din categoriile alese.</Hint>

      <TextField
        label="Data de început"
        value={startDate}
        onChangeText={setStartDate}
        placeholder="AAAA-LL-ZZ"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        errors={errors.startDate}
      />
      <TextField
        label="Data de final"
        value={endDate}
        onChangeText={setEndDate}
        placeholder="AAAA-LL-ZZ"
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        errors={errors.endDate}
      />

      <TextField
        label="Număr maxim de participanți"
        value={maxParticipants}
        onChangeText={(v) => setMaxParticipants(v.replace(/\D/g, ""))}
        placeholder="ex. 16"
        keyboardType="number-pad"
        maxLength={3}
        hint="Între 8 și 512."
        errors={errors.maxParticipants}
      />

      <TextField
        label="Premii"
        value={prizes}
        onChangeText={setPrizes}
        placeholder="ex. Locul 1 – cupă + 1000 RON"
        multiline
        errors={errors.prizes}
      />
      <TextField
        label="Regulament"
        value={rules}
        onChangeText={setRules}
        placeholder="Descrie regulile competiției (minim 10 caractere)"
        multiline
        errors={errors.rules}
      />

      <FormError message={formError} />
      <PrimaryButton label={submitLabel} icon="💾" onPress={() => requireProfile(feature, handleSubmit)} loading={saving} />
    </View>
  );
}
