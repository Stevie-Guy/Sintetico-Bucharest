import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputKeyPressEvent,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Avatar, EmptyState, LoadingState, Notice } from "@/components/ui";
import { useSession } from "@/features/auth/use-session";
import { CONVERSATION_DAYS, LIKE, MESSAGE_MAX_LENGTH } from "@/features/chat/api";
import { useConversation, type PendingMessage } from "@/features/chat/use-conversation";
import { getMatch } from "@/features/matches/api";
import { useProfileGate } from "@/features/profile/profile-gate";
import { dayOf, formatTime, relativeDay } from "@/lib/datetime";
import { useResource } from "@/lib/use-resource";
import { colors, radius } from "@/theme";

/** Un rând din conversație: mesaj confirmat sau încă netrimis. */
interface Row {
  key: string;
  text: string;
  createdAt: string;
  author: { id: string; name: string | null };
  pending: PendingMessage | null;
  /** Primul mesaj al zilei: deasupra lui apare ziua. */
  startsDay: boolean;
  /** Primul dintr-un șir de mesaje ale aceluiași jucător: arată numele și avatarul. */
  startsGroup: boolean;
  /** Balonul se leagă de cel de deasupra / de dedesubt: colțurile dintre ele sunt mai puțin rotunjite. */
  joinsPrevious: boolean;
  joinsNext: boolean;
}

type Groupable = Pick<Row, "text" | "createdAt" | "author">;

/** Același jucător, în aceeași zi. */
function sameGroup(a: Groupable | undefined, b: Groupable | undefined): boolean {
  return !!a && !!b && a.author.id === b.author.id && dayOf(a.createdAt) === dayOf(b.createdAt);
}

/** Like-ul nu are balon, deci nu se leagă de mesajele vecine. */
function bubblesJoin(a: Groupable | undefined, b: Groupable | undefined): boolean {
  return sameGroup(a, b) && a?.text !== LIKE && b?.text !== LIKE;
}

// US-18: conversația unui meci, în timp real. Au acces doar participanții, din perspectiva de jucător;
// fiecare vede mesajele trimise după înscrierea lui.
export default function MatchChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const session = useSession();
  const { requireProfile } = useProfileGate();
  const headerHeight = useHeaderHeight();
  const [draft, setDraft] = useState("");
  const chat = useConversation(session?.isPlayer ? session.token : null, id);
  const match = useResource(() => (session ? getMatch(session.token, id) : Promise.resolve(null)), [session?.token, id]);

  const me = session?.user;
  // Cele mai noi primele: lista e inversată, deci stă lipită de ultimul mesaj.
  const rows = useMemo(() => {
    if (!me) return [];
    const all = [
      ...chat.messages.map((m) => ({ key: m.clientId, text: m.text, createdAt: m.createdAt, author: m.author, pending: null })),
      ...chat.pending.map((p) => ({
        key: p.clientId, text: p.text, createdAt: p.createdAt, author: { id: me.id, name: me.name }, pending: p,
      })),
    ];
    return all
      .map((row, i): Row => {
        const previous = all[i - 1];
        const startsDay = !previous || dayOf(previous.createdAt) !== dayOf(row.createdAt);
        return {
          ...row,
          startsDay,
          startsGroup: !sameGroup(previous, row),
          joinsPrevious: bubblesJoin(previous, row),
          joinsNext: bubblesJoin(row, all[i + 1]),
        };
      })
      .reverse();
  }, [chat.messages, chat.pending, me]);

  if (!session) return <Redirect href="/" />;
  if (!session.isPlayer) return <Redirect href={{ pathname: "/matches/[id]", params: { id } }} />;

  const text = draft.trim();

  function handleSend() {
    if (!text) return;
    requireProfile("scrie în conversație", () => {
      chat.send(text);
      setDraft("");
    });
  }

  function handleLike() {
    requireProfile("scrie în conversație", () => chat.send(LIKE));
  }

  /** Cu tastatură fizică (web): Enter trimite, Shift+Enter trece la rândul următor. */
  function handleKeyPress(event: TextInputKeyPressEvent) {
    if (Platform.OS !== "web") return;
    const key = event.nativeEvent as unknown as KeyboardEvent;
    // `isComposing`: Enter confirmă un caracter compus (ex. diacritice), nu trimite mesajul.
    if (key.key !== "Enter" || key.shiftKey || key.isComposing) return;
    event.preventDefault();
    handleSend();
  }

  return (
    <SafeAreaView style={styles.safe} edges={["bottom"]}>
      <Stack.Screen options={{ title: match.data ? `Conversație · ${match.data.field.nume}` : "Conversație" }} />
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={headerHeight} style={styles.flex}>
        {!chat.loaded ? (
          <View style={[styles.flex, styles.inner]}>
            {chat.error ? <Notice message={chat.error} tone="error" /> : <LoadingState />}
          </View>
        ) : (
          <>
            {chat.error ? (
              <View style={styles.inner}>
                <Notice message={chat.error} tone="error" />
              </View>
            ) : !chat.connected ? (
              <Text style={styles.connecting} accessibilityRole="alert">
                Se reconectează…
              </Text>
            ) : null}
            {rows.length === 0 ? (
              <View style={[styles.flex, styles.inner]}>
                <EmptyState
                  icon="💬"
                  title="Niciun mesaj încă"
                  message={`Scrie primul mesaj. Vezi doar mesajele trimise după înscrierea ta, iar conversația se șterge la ${CONVERSATION_DAYS} zile după meci.`}
                />
              </View>
            ) : (
              <FlatList
                inverted
                data={rows}
                keyExtractor={(row) => row.key}
                renderItem={({ item }) => <MessageRow row={item} mine={item.author.id === session.user.id} onRetry={chat.retry} />}
                style={styles.flex}
                contentContainerStyle={styles.list}
                onEndReached={chat.loadOlder}
                onEndReachedThreshold={0.5}
                // Când citești mesaje vechi, unul nou nu îți mută lista.
                maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 100 }}
                ListFooterComponent={chat.loadingOlder ? <ActivityIndicator color={colors.primary} style={styles.older} /> : undefined}
                keyboardShouldPersistTaps="handled"
              />
            )}
            <View style={styles.composer}>
              <View style={styles.composerInner}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  onKeyPress={handleKeyPress}
                  placeholder="Scrie un mesaj"
                  placeholderTextColor={colors.disabled}
                  accessibilityLabel="Mesaj"
                  multiline
                  // Pe web, `textarea` are implicit două rânduri; pe telefon, înălțimea urmează deja textul.
                  rows={Platform.OS === "web" ? 1 : undefined}
                  maxLength={MESSAGE_MAX_LENGTH}
                  style={[styles.input, webAutoGrow]}
                />
                <Pressable
                  onPress={text ? handleSend : handleLike}
                  accessibilityRole="button"
                  accessibilityLabel={text ? "Trimite" : "Trimite un like"}
                  style={({ pressed }) => [
                    styles.action,
                    text ? styles.send : null,
                    pressed && (text ? styles.sendPressed : styles.likePressed),
                  ]}
                >
                  <Text style={text ? styles.sendText : styles.likeText}>{text ? "➤" : LIKE}</Text>
                </Pressable>
              </View>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function MessageRow({ row, mine, onRetry }: { row: Row; mine: boolean; onRetry: (message: PendingMessage) => void }) {
  const { pending } = row;
  const failed = pending?.error ?? null;
  // Like-ul apare mare, fără balon, ca pe Messenger.
  const like = row.text === LIKE;
  const onPrimary = mine && !failed && !like;
  const name = row.author.name ?? "Jucător fără nume";
  const openPlayer = () => router.push({ pathname: "/players/[id]", params: { id: row.author.id } });

  return (
    <View>
      {row.startsDay && <Text style={styles.day}>{relativeDay(dayOf(row.createdAt))}</Text>}
      <View style={[styles.row, mine && styles.rowMine, row.startsGroup && styles.rowFirst]}>
        {!mine && (
          <View style={styles.avatarSlot}>
            {row.startsGroup && (
              <Pressable onPress={openPlayer} accessibilityRole="button" accessibilityLabel={`Profilul lui ${name}`}>
                <Avatar name={row.author.name} size={32} />
              </Pressable>
            )}
          </View>
        )}
        <Pressable
          disabled={!failed}
          onPress={() => pending && onRetry(pending)}
          accessibilityRole={failed ? "button" : undefined}
          style={
            like
              ? styles.like
              : [
                  styles.bubble,
                  mine ? styles.bubbleMine : styles.bubbleOther,
                  failed ? styles.bubbleFailed : null,
                  row.joinsPrevious && (mine ? styles.joinTopMine : styles.joinTopOther),
                  row.joinsNext && (mine ? styles.joinBottomMine : styles.joinBottomOther),
                ]
          }
        >
          {!mine && row.startsGroup && (
            <Text style={styles.author} numberOfLines={1}>
              {name}
            </Text>
          )}
          <Text style={like ? styles.likeMessage : [styles.text, onPrimary && styles.textMine]}>{row.text}</Text>
          <Text style={[styles.time, onPrimary && styles.timeMine]}>
            {pending && !failed ? "se trimite…" : formatTime(row.createdAt)}
          </Text>
        </Pressable>
      </View>
      {failed && <Text style={styles.failed}>{failed} Apasă pe mesaj ca să încerci din nou.</Text>}
    </View>
  );
}

// Pe web, caseta crește odată cu textul, până la `maxHeight`. Proprietatea CSS nu există în tipurile React Native.
const webAutoGrow = Platform.OS === "web" ? ({ fieldSizing: "content" } as object) : null;

/** Colțurile dintre două baloane legate. */
const JOINED_RADIUS = 5;

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  inner: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 16, paddingTop: 12 },
  connecting: { textAlign: "center", paddingVertical: 6, fontSize: 13, backgroundColor: colors.warningLight, color: colors.warning },
  list: { width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 12, paddingVertical: 12 },
  older: { marginVertical: 12 },
  day: { alignSelf: "center", marginTop: 16, marginBottom: 4, fontSize: 12, fontWeight: "700", color: colors.textMuted },
  row: { flexDirection: "row", gap: 8, marginTop: 2, paddingRight: 40 },
  rowMine: { justifyContent: "flex-end", paddingRight: 0, paddingLeft: 48 },
  rowFirst: { marginTop: 18 },
  avatarSlot: { width: 32 },
  bubble: { flexShrink: 1, borderRadius: radius.lg, paddingHorizontal: 12, paddingVertical: 8 },
  bubbleOther: { backgroundColor: colors.borderLight },
  bubbleMine: { backgroundColor: colors.primary },
  joinTopOther: { borderTopLeftRadius: JOINED_RADIUS },
  joinBottomOther: { borderBottomLeftRadius: JOINED_RADIUS },
  joinTopMine: { borderTopRightRadius: JOINED_RADIUS },
  joinBottomMine: { borderBottomRightRadius: JOINED_RADIUS },
  bubbleFailed: { backgroundColor: colors.errorLight },
  like: { flexShrink: 1, paddingHorizontal: 4 },
  likeMessage: { fontSize: 44, lineHeight: 54 },
  author: { fontSize: 13, fontWeight: "700", color: colors.primaryPressed, marginBottom: 2 },
  text: { fontSize: 16, lineHeight: 21, color: colors.text },
  textMine: { color: "#FFFFFF" },
  time: { fontSize: 11, color: colors.textMuted, alignSelf: "flex-end", marginTop: 2 },
  timeMine: { color: colors.primaryLight },
  failed: { alignSelf: "flex-end", textAlign: "right", fontSize: 12, color: colors.error, marginTop: 2, paddingLeft: 48 },
  composer: { borderTopWidth: 1, borderTopColor: colors.borderLight, backgroundColor: colors.background },
  composerInner: { flexDirection: "row", alignItems: "center", gap: 8, padding: 10, width: "100%", maxWidth: 520, alignSelf: "center" },
  input: {
    flex: 1,
    minHeight: 40,
    maxHeight: 130,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: 14,
    paddingVertical: 8,
    fontSize: 16,
    color: colors.text,
  },
  action: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  send: { backgroundColor: colors.primary },
  sendPressed: { backgroundColor: colors.primaryPressed },
  likePressed: { transform: [{ scale: 1.2 }] },
  likeText: { fontSize: 26, lineHeight: 32 },
  sendText: { color: "#FFFFFF", fontSize: 18 },
});
