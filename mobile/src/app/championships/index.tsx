import { Redirect, router, useFocusEffect, type Href } from "expo-router";
import { useCallback, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  Alert,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/features/auth/use-session";
import {
  AGE_CATEGORY_OPTIONS,
  listChampionships,
  joinChampionship,
  leaveChampionship,
  type Championship,
} from "@/features/championships/api";
import { colors, radius, shadow } from "@/theme";

function formatDate(iso: string) {
  return iso.slice(0, 10);
}

function getCategoryLabel(value: string) {
  return AGE_CATEGORY_OPTIONS.find((opt) => opt.value === value)?.label ?? value;
}

export default function ChampionshipsListScreen() {
  const session = useSession();
  const token = session?.token;
  const [items, setItems] = useState<Championship[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    async (isRefresh = false) => {
      if (!token) return;
      if (isRefresh) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const res = await listChampionships(token);
        setItems(res.championships);
      } catch (err: any) {
        setError(err?.message ?? "Nu s-au putut incarca campionatele.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [token],
  );
   const [busyId, setBusyId] = useState<string | null>(null);

    async function handleJoin(id: string) {
        if (!token) return;
        setBusyId(id);
        try {
            await joinChampionship(token, id);
            Alert.alert("Succes", "Te-ai inscris la campionat!");
            load(true);
        } catch (err: any) {
            Alert.alert("Eroare", err?.message ?? "Nu s-a putut realiza inscrierea.");
        } finally {
            setBusyId(null);
        }
    }

    async function handleLeave(id: string) {
        if (!token) return;
        setBusyId(id);
        try {
            await leaveChampionship(token, id);
            Alert.alert("Retras", "Te-ai retras din campionat.");
            load(true);
        } catch (err: any) {
            Alert.alert("Eroare", err?.message ?? "Nu s-a putut realiza retragerea.");
        } finally {
            setBusyId(null);
        }
    }

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  if (!session) return <Redirect href="/" />;

  const canCreate = session.activeRole === "CHAMPIONSHIP_ORGANIZER";

  return (
    <SafeAreaView style={styles.root} edges={["top", "bottom"]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.backBtn}>
          <Text style={styles.backText}>Inapoi</Text>
        </Pressable>
        <Text style={styles.title}>Campionate</Text>
        {canCreate ? (
          <Pressable
            onPress={() => router.push("/championships/new" as Href)}
            style={styles.addBtn}
          >
            <Text style={styles.addBtnText}>+ Nou</Text>
          </Pressable>
        ) : (
          <View style={styles.spacer} />
        )}
      </View>

      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => load(true)}
            tintColor={colors.primary}
          />
        }
      >
        {loading && <ActivityIndicator size="large" color={colors.primary} style={styles.loader} />}

        {error && <Text style={styles.error}>{error}</Text>}

        {!loading && !error && items.length === 0 && (
          <Text style={styles.empty}>Nu exista campionate create momentan.</Text>
        )}

        {items.map((item) => {
          const canEdit =
            session.activeRole === "ADMIN" ||
            session.user.role === "ADMIN" ||
            item.organizerId === session.user.id ||
            item.organizer?.id === session.user.id;
            const enrolledCount = item.participants?.length ?? 0;
            const isEnrolled = item.participants?.some((p) => p.userId === session.user.id) ?? false;
            const isFull = enrolledCount >= item.maxParticipants;
            const hasStarted = new Date() >= new Date(item.startDate);
            const isBusy = busyId === item.id;
          return (
            <View key={item.id} style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.cardTitle}>{item.name}</Text>
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{getCategoryLabel(item.ageCategory)}</Text>
                </View>
              </View>

              <Text style={styles.meta}>
                Perioada: {formatDate(item.startDate)} - {formatDate(item.endDate)}
              </Text>
              <Text style={styles.meta}>
                  Participanti: {enrolledCount} / {item.maxParticipants}
               </Text>
              <Text style={styles.label}>Premii:</Text>
              <Text style={styles.body}>{item.prizes}</Text>
              <Text style={styles.label}>Regulament:</Text>
              <Text style={styles.body}>{item.rules}</Text>
              {item.organizer && (
                <Text style={styles.organizer}>
                  Organizator: {item.organizer.name || item.organizer.email}
                </Text>
              )}

              <View style={styles.actionsRow}>
                {session.isPlayer && !hasStarted && (
                  isEnrolled ? (
                    <Pressable
                      onPress={() => handleLeave(item.id)}
                      disabled={isBusy}
                      style={[styles.leaveBtn, isBusy && styles.btnDisabled]}
                    >
                      <Text style={styles.leaveBtnText}>Retrage-te</Text>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => handleJoin(item.id)}
                      disabled={isFull || isBusy}
                      style={[styles.joinBtn, (isFull || isBusy) && styles.btnDisabled]}
                    >
                      <Text style={styles.joinBtnText}>
                        {isFull ? "Locuri epuizate" : "Inscrie-te"}
                      </Text>
                    </Pressable>
                  )
                )}

                {canEdit && (
                  <Pressable
                    onPress={() => router.push(`/championships/edit?id=${item.id}` as Href)}
                    style={styles.editBtn}
                  >
                    <Text style={styles.editBtnText}>Editeaza</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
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
  addBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radius.pill,
  },
  addBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 14 },
  spacer: { width: 56 },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  loader: { marginTop: 32 },
  error: { color: colors.error, textAlign: "center", marginTop: 16, fontWeight: "600" },
  empty: { color: colors.textMuted, textAlign: "center", marginTop: 32, fontSize: 15 },
  card: {
    backgroundColor: colors.background,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.borderLight,
    padding: 16,
    ...shadow,
  },
  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  cardTitle: { fontSize: 17, fontWeight: "800", color: colors.text, flex: 1 },
  badge: {
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  badgeText: { color: colors.primary, fontWeight: "700", fontSize: 12 },
  meta: { fontSize: 13, color: colors.textMuted, marginBottom: 4 },
  label: { fontSize: 13, fontWeight: "700", color: colors.text, marginTop: 8 },
  body: { fontSize: 13, color: colors.textMuted, marginTop: 2, lineHeight: 18 },
  organizer: { fontSize: 12, color: colors.textMuted, marginTop: 10, fontStyle: "italic" },
  actionsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  joinBtn: {
    backgroundColor: colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  joinBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  leaveBtn: {
    backgroundColor: "#FEE2E2",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  leaveBtnText: { color: colors.error, fontWeight: "700", fontSize: 13 },
  btnDisabled: { opacity: 0.5 },
  editBtn: {
    alignSelf: "flex-start",
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
  },
  editBtnText: { color: colors.primary, fontWeight: "700", fontSize: 13 },
});