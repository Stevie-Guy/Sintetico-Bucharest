import { useRef, useState, type ReactNode } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View, type HostInstance } from "react-native";
import { MonthCalendar } from "@/components/month-calendar";
import { relativeDay } from "@/lib/datetime";
import { colors, radius, shadow } from "@/theme";

/** Distanța meniului față de pastilă și de marginile ecranului. */
const GAP = 6;
const EDGE = 12;
/** Sub această înălțime liberă, meniul se deschide deasupra pastilei. */
const MIN_SPACE_BELOW = 260;

type Anchor = { x: number; y: number; width: number; height: number };

/**
 * Pastila unui filtru („Categorie ▾”) și meniul ei, deschis chiar sub pastilă (sau deasupra, când
 * nu e loc jos). Apăsarea în afara meniului îl închide. Cu o valoare aleasă, pastila afișează
 * valoarea și devine verde.
 */
function FilterPill({
  label,
  valueLabel,
  active,
  menuWidth,
  children,
}: {
  label: string;
  valueLabel: string | null;
  active: boolean;
  /** Lățimea meniului; implicit cel puțin cât pastila. */
  menuWidth?: number;
  children: (close: () => void) => ReactNode;
}) {
  const pillRef = useRef<HostInstance>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const window = useWindowDimensions();

  function open() {
    pillRef.current?.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }));
  }
  const close = () => setAnchor(null);

  let menuStyle = {};
  if (anchor) {
    const width = Math.min(menuWidth ?? Math.max(anchor.width, 220), window.width - 2 * EDGE);
    const left = Math.min(Math.max(anchor.x, EDGE), window.width - width - EDGE);
    const spaceBelow = window.height - (anchor.y + anchor.height + GAP) - EDGE;
    const spaceAbove = anchor.y - GAP - EDGE;
    menuStyle =
      spaceBelow >= MIN_SPACE_BELOW || spaceBelow >= spaceAbove
        ? { left, width, top: anchor.y + anchor.height + GAP, maxHeight: spaceBelow }
        : { left, width, bottom: window.height - anchor.y + GAP, maxHeight: spaceAbove };
  }

  return (
    <>
      <Pressable
        ref={pillRef}
        onPress={open}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${valueLabel ?? "oricare"}`}
        accessibilityState={{ expanded: Boolean(anchor) }}
        style={({ pressed }) => [styles.pill, active && styles.pillActive, (pressed || anchor) && styles.pillPressed]}
      >
        <Text style={[styles.pillText, active && styles.pillTextActive]} numberOfLines={1}>
          {valueLabel ?? label}
        </Text>
        <Text style={[styles.caret, active && styles.pillTextActive]}>{anchor ? "▲" : "▼"}</Text>
      </Pressable>

      <Modal visible={Boolean(anchor)} transparent animationType="none" onRequestClose={close} statusBarTranslucent navigationBarTranslucent>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Închide" />
        <View style={[styles.menu, menuStyle]}>{anchor && children(close)}</View>
      </Modal>
    </>
  );
}

/** Filtru cu o listă de opțiuni; prima opțiune (`allLabel`) scoate filtrul. */
export function FilterDropdown<T extends string>({
  label,
  options,
  selected,
  onSelect,
  allLabel = "Toate",
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  selected: T | null;
  onSelect: (value: T | null) => void;
  allLabel?: string;
}) {
  const current = options.find((o) => o.value === selected);
  const rows = [{ value: null as T | null, label: allLabel }, ...options];

  return (
    <FilterPill label={label} valueLabel={current?.label ?? null} active={Boolean(current)}>
      {(close) => (
        <ScrollView accessibilityRole="radiogroup" bounces={false}>
          {rows.map((o, i) => {
            const checked = o.value === selected;
            return (
              <Pressable
                key={o.value ?? "__all"}
                onPress={() => {
                  onSelect(o.value);
                  close();
                }}
                accessibilityRole="radio"
                accessibilityState={{ checked }}
                style={({ pressed }) => [styles.option, i > 0 && styles.optionBorder, pressed && styles.optionPressed]}
              >
                <Text style={[styles.optionText, checked && styles.optionTextChecked]} numberOfLines={1}>
                  {o.label}
                </Text>
                {checked && <Text style={styles.check}>✓</Text>}
              </Pressable>
            );
          })}
        </ScrollView>
      )}
    </FilterPill>
  );
}

/** Filtru pe zi (`AAAA-LL-ZZ`): meniul e un calendar pe luni, cu zilele trecute dezactivate. */
export function FilterDateDropdown({
  label,
  selected,
  onSelect,
  allLabel = "Oricând",
}: {
  label: string;
  selected: string | null;
  onSelect: (day: string | null) => void;
  allLabel?: string;
}) {
  return (
    <FilterPill label={label} valueLabel={selected ? relativeDay(selected) : null} active={Boolean(selected)} menuWidth={320}>
      {(close) => (
        <ScrollView bounces={false}>
          <MonthCalendar
            selected={selected}
            onSelect={(day) => {
              onSelect(day);
              close();
            }}
          />
          <Pressable
            onPress={() => {
              onSelect(null);
              close();
            }}
            accessibilityRole="button"
            style={({ pressed }) => [styles.option, styles.optionBorder, pressed && styles.optionPressed]}
          >
            <Text style={[styles.optionText, !selected && styles.optionTextChecked]}>{allLabel}</Text>
            {!selected && <Text style={styles.check}>✓</Text>}
          </Pressable>
        </ScrollView>
      )}
    </FilterPill>
  );
}

/** Rândul de filtre, derulabil pe orizontală când nu încap pe ecran. */
export function FilterBar({ children }: { children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.bar}
      style={styles.barBox}
    >
      {children}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // Aceeași margine ca `formStyles.content` (20), ca rândul să se deruleze până la marginea ecranului.
  barBox: { flexGrow: 0, marginHorizontal: -20, marginTop: 12 },
  bar: { gap: 8, paddingHorizontal: 20, paddingVertical: 6 },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: radius.pill,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.borderLight,
    ...shadow,
    shadowOpacity: 0.04,
    elevation: 1,
  },
  pillActive: { backgroundColor: colors.primaryLight, borderColor: colors.primary },
  pillPressed: { backgroundColor: colors.surface },
  pillText: { fontSize: 15, fontWeight: "600", color: colors.text, maxWidth: 160 },
  pillTextActive: { color: colors.primaryPressed },
  caret: { fontSize: 10, color: colors.text },
  menu: {
    position: "absolute",
    backgroundColor: colors.background,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.borderLight,
    overflow: "hidden",
    ...shadow,
    shadowOpacity: 0.16,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    minHeight: 46,
    paddingHorizontal: 16,
  },
  optionBorder: { borderTopWidth: 1, borderTopColor: colors.borderLight },
  optionPressed: { backgroundColor: colors.surface },
  optionText: { flexShrink: 1, fontSize: 15, color: colors.text },
  optionTextChecked: { fontWeight: "700", color: colors.primaryPressed },
  check: { fontSize: 16, fontWeight: "800", color: colors.primary },
});
