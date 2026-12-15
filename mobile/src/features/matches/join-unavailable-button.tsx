import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { formStyles } from "@/components/form";
import { colors, radius, shadow } from "@/theme";

/** Cât rămâne motivul pe ecran după o apăsare lungă. */
const REASON_VISIBLE_MS = 4000;

/**
 * US-10: ține locul butonului de înscriere când jucătorul nu se poate înscrie. Motivul apare într-un balon
 * deasupra: la hover pe web, la apăsare lungă pe telefon (dispare singur sau la o atingere pe buton).
 * Nu e `disabled`, pentru că atunci nu ar mai primi hover și apăsare lungă.
 */
export function JoinUnavailableButton({ reason, style }: { reason: string; style?: StyleProp<ViewStyle> }) {
  const [hovered, setHovered] = useState(false);
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!held) return;
    const timer = setTimeout(() => setHeld(false), REASON_VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [held]);

  // La părăsirea ecranului balonul se ascunde.
  useFocusEffect(
    useCallback(
      () => () => {
        setHovered(false);
        setHeld(false);
      },
      [],
    ),
  );

  return (
    <Pressable
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      onLongPress={() => setHeld(true)}
      onPress={() => setHeld(false)}
      accessibilityRole="button"
      accessibilityState={{ disabled: true }}
      accessibilityLabel={`Nu te poți înscrie în acest meci. ${reason}`}
      style={[formStyles.button, formStyles.buttonDisabled, styles.button, style]}
    >
      <Text style={formStyles.buttonText}>Nu te poți înscrie în acest meci</Text>
      {(hovered || held) && (
        <View style={styles.tooltip} pointerEvents="none">
          <Text style={styles.tooltipText}>{reason}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { position: "relative", zIndex: 10 },
  tooltip: {
    position: "absolute",
    bottom: "100%",
    marginBottom: 8,
    alignSelf: "center",
    maxWidth: 340,
    backgroundColor: colors.text,
    borderRadius: radius.sm,
    paddingVertical: 10,
    paddingHorizontal: 14,
    ...shadow,
  },
  tooltipText: { fontSize: 14, lineHeight: 20, color: colors.background, fontWeight: "600", textAlign: "center" },
});
