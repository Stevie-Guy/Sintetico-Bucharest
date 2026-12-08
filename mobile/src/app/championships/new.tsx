import { Redirect, router } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/features/auth/use-session";
import {
  AGE_CATEGORY_OPTIONS,
  createChampionship,
  type AgeCategory,
} from "@/features/championships/api";
import { colors, radius } from "@/theme";

export default function NewChampionshipScreen() {
  const session = useSession();

  const [name, setName] = useState("");
  const [ageCategory, setAgeCategory] = useState<AgeCategory>("SENIOR");
  const [startDate, setStartDate] = useState("2026-06-01");
  const [endDate, setEndDate] = useState("2026-06-30");
  const [maxParticipants, setMaxParticipants] = useState("16");
  const [rules, setRules] = useState("");
  const [prizes, setPrizes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!session) return <Redirect href="/" />;

  const canCreate =
    session.activeRole === "CHAMPIONSHIP_ORGANIZER";

  if (!canCreate) {
    return <Redirect href="/championships" />;
  }

  async function handleSubmit() {
    setError(null);

    const parsedMax = Number(maxParticipants);
    if (name.trim().length < 3) {
      setError("Numele competitiei trebuie sa aiba cel putin 3 caractere.");
      return;
    }
    if (!Number.isInteger(parsedMax) || parsedMax < 2 || parsedMax > 256) {
      setError("Numarul maxim de participanti trebuie sa fie un numar intreg intre 2 si 256.");
      return;
    }
    if (rules.trim().length < 10) {
      setError("Regulamentul trebuie sa aiba cel putin 10 caractere.");
      return;
    }
    if (prizes.trim().length < 3) {
      setError("Premiile trebuie sa aiba cel putin 3 caractere.");
      return;
    }

    setSubmitting(true);
    try {
      await createChampionship(session!.token, {
        name: name.trim(),
        ageCategory,
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        maxParticipants: parsedMax,
        rules: rules.trim(),
        prizes: prizes.trim(),
      });
      Alert.alert("Succes", "Campionatul a fost creat.");
      router.replace("/championships");
    } catch (err: any) {
      setError(err?.message ?? "Nu s-a putut crea campionatul.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>Inapoi</Text>
        </Pressable>
        <Text style={styles.title}>Creeaza campionat</Text>
        <View style={styles.spacer} />
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {error && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <Text style={styles.label}>Nume competitie</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          placeholder="Ex: Cupa Bucurestiului"
          placeholderTextColor={colors.textMuted}
        />

        <Text style={styles.label}>Categorie varsta</Text>
        <View style={styles.chips}>
          {AGE_CATEGORY_OPTIONS.map((opt) => {
            const active = ageCategory === opt.value;
            return (
              <Pressable
                key={opt.value}
                onPress={() => setAgeCategory(opt.value)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>{opt.label}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.label}>Data inceput (YYYY-MM-DD)</Text>
        <TextInput
          style={styles.input}
          value={startDate}
          onChangeText={setStartDate}
          placeholder="2026-06-01"
          placeholderTextColor={colors.textMuted}
        />

        <Text style={styles.label}>Data final (YYYY-MM-DD)</Text>
        <TextInput
          style={styles.input}
          value={endDate}
          onChangeText={setEndDate}
          placeholder="2026-06-30"
          placeholderTextColor={colors.textMuted}
        />

        <Text style={styles.label}>Numar maxim participanti</Text>
        <TextInput
          style={styles.input}
          value={maxParticipants}
          onChangeText={setMaxParticipants}
          keyboardType="number-pad"
          placeholder="16"
          placeholderTextColor={colors.textMuted}
        />

        <Text style={styles.label}>Premii</Text>
        <TextInput
          style={[styles.input, styles.multiline]}
          value={prizes}
          onChangeText={setPrizes}
          multiline
          placeholder="Ex: Locul 1 - Cupa + 1000 RON"
          placeholderTextColor={colors.textMuted}
        />

        <Text style={styles.label}>Regulament</Text>
        <TextInput
          style={[styles.input, styles.multilineLarge]}
          value={rules}
          onChangeText={setRules}
          multiline
          placeholder="Descrie regulile competitiei (minim 10 caractere)..."
          placeholderTextColor={colors.textMuted}
        />

        <Pressable
          onPress={handleSubmit}
          disabled={submitting}
          style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={styles.submitText}>Salveaza campionatul</Text>
          )}
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.surface },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.background,
    borderBottomWidth: 1,
    borderColor: colors.borderLight,
  },
  backBtn: { paddingVertical: 6, paddingHorizontal: 8 },
  backText: { color: colors.primary, fontWeight: "700", fontSize: 15 },
  title: { fontSize: 18, fontWeight: "800", color: colors.text },
  spacer: { width: 56 },
  content: { padding: 16, paddingBottom: 40 },
  errorBox: {
    backgroundColor: "#FEE2E2",
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 12,
  },
  errorText: { color: colors.error, fontWeight: "600", fontSize: 13 },
  label: { fontSize: 14, fontWeight: "700", color: colors.text, marginTop: 12, marginBottom: 6 },
  input: {
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
    borderRadius: radius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: colors.text,
  },
  multiline: { minHeight: 72, textAlignVertical: "top" },
  multilineLarge: { minHeight: 110, textAlignVertical: "top" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.borderLight,
    backgroundColor: colors.background,
  },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { fontSize: 13, fontWeight: "600", color: colors.text },
  chipTextActive: { color: "#FFFFFF" },
  submitBtn: {
    backgroundColor: colors.primary,
    borderRadius: radius.md,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 24,
  },
  submitBtnDisabled: { opacity: 0.6 },
  submitText: { color: "#FFFFFF", fontSize: 16, fontWeight: "700" },
});