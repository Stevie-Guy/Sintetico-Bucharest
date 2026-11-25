import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { todayIso } from "@/lib/datetime";
import { colors, radius } from "@/theme";

const MONTH_NAMES = [
  "Ianuarie", "Februarie", "Martie", "Aprilie", "Mai", "Iunie",
  "Iulie", "August", "Septembrie", "Octombrie", "Noiembrie", "Decembrie",
];
/** Săptămâna începe lunea, ca în calendarele din România. */
const WEEKDAY_HEADERS = ["L", "M", "M", "J", "V", "S", "D"];

const pad = (n: number) => n.toString().padStart(2, "0");

/**
 * Calendar pe luni, din care se alege o zi (`AAAA-LL-ZZ`). Zilele dinaintea lui `minDate` sunt
 * dezactivate, iar navigarea nu merge înaintea lunii lui `minDate`. Luna afișată la început e cea
 * a zilei alese sau, fără alegere, a lui `minDate`.
 */
export function MonthCalendar({
  selected,
  onSelect,
  minDate = todayIso(),
}: {
  selected: string | null;
  onSelect: (day: string) => void;
  minDate?: string;
}) {
  const start = selected ?? minDate;
  const [year, setYear] = useState(Number(start.slice(0, 4)));
  const [month, setMonth] = useState(Number(start.slice(5, 7))); // 1–12

  const minYear = Number(minDate.slice(0, 4));
  const minMonth = Number(minDate.slice(5, 7));
  const canGoBack = year > minYear || (year === minYear && month > minMonth);
  const today = todayIso();

  function shift(delta: number) {
    const index = year * 12 + (month - 1) + delta;
    setYear(Math.floor(index / 12));
    setMonth((index % 12) + 1);
  }

  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  // getUTCDay: 0 = duminică; o mutăm la finalul săptămânii.
  const leading = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = [
    ...Array.from({ length: leading }, () => null),
    ...Array.from({ length: daysInMonth }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`),
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));

  return (
    <View style={styles.box}>
      <View style={styles.header}>
        <Pressable
          onPress={() => shift(-1)}
          disabled={!canGoBack}
          accessibilityRole="button"
          accessibilityLabel="Luna anterioară"
          hitSlop={8}
          style={({ pressed }) => [styles.nav, pressed && styles.navPressed]}
        >
          <Text style={[styles.navText, !canGoBack && styles.navDisabled]}>‹</Text>
        </Pressable>
        <Text style={styles.title}>
          {MONTH_NAMES[month - 1]} {year}
        </Text>
        <Pressable
          onPress={() => shift(1)}
          accessibilityRole="button"
          accessibilityLabel="Luna următoare"
          hitSlop={8}
          style={({ pressed }) => [styles.nav, pressed && styles.navPressed]}
        >
          <Text style={styles.navText}>›</Text>
        </Pressable>
      </View>

      <View style={styles.week}>
        {WEEKDAY_HEADERS.map((d, i) => (
          <Text key={i} style={styles.weekday}>
            {d}
          </Text>
        ))}
      </View>

      {weeks.map((week, w) => (
        <View key={w} style={styles.week}>
          {week.map((day, i) => {
            if (!day) return <View key={i} style={styles.cell} />;
            const disabled = day < minDate;
            const active = day === selected;
            const isToday = day === today;
            return (
              <Pressable
                key={day}
                onPress={() => onSelect(day)}
                disabled={disabled}
                accessibilityRole="button"
                accessibilityState={{ selected: active, disabled }}
                accessibilityLabel={day}
                style={styles.cell}
              >
                {({ pressed }) => (
                  <View style={[styles.dayCircle, isToday && styles.today, active && styles.dayActive, pressed && !active && styles.dayPressed]}>
                    <Text style={[styles.dayText, disabled && styles.dayDisabled, isToday && styles.todayText, active && styles.dayTextActive]}>
                      {Number(day.slice(8))}
                    </Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { padding: 12 },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  title: { fontSize: 16, fontWeight: "800", color: colors.text },
  nav: { width: 36, height: 36, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  navPressed: { backgroundColor: colors.surface },
  navText: { fontSize: 24, fontWeight: "700", color: colors.text, lineHeight: 26 },
  navDisabled: { color: colors.borderLight },
  week: { flexDirection: "row" },
  weekday: { flex: 1, textAlign: "center", fontSize: 12, fontWeight: "700", color: colors.textMuted, paddingVertical: 4 },
  cell: { flex: 1, aspectRatio: 1, alignItems: "center", justifyContent: "center" },
  dayCircle: { width: "86%", height: "86%", borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  dayPressed: { backgroundColor: colors.surface },
  today: { borderWidth: 1, borderColor: colors.primary },
  dayActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  dayText: { fontSize: 15, fontWeight: "600", color: colors.text },
  todayText: { color: colors.primaryPressed, fontWeight: "800" },
  dayDisabled: { color: colors.disabled, fontWeight: "400" },
  dayTextActive: { color: "#FFFFFF", fontWeight: "800" },
});
