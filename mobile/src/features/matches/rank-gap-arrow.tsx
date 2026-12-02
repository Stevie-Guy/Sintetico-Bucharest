import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { countLabel } from "@/lib/labels";
import { colors, radius, shadow } from "@/theme";
import type { RankGap } from "./api";

// US-13: săgețile din lobby pentru jucătorii mult peste sau sub media meciului.
// Imaginile sunt negre pe fundal transparent; culoarea o dă `tintColor`: verde peste medie, roșu sub medie.
// Săgețile în jos (simplă) și în sus (dublă) sunt aceleași imagini, rotite.
const chevronUp = require("../../../assets/icons/chevron-up.png");
const chevronDoubleDown = require("../../../assets/icons/chevron-double-down.png");

// Pragurile sunt cele din backend (RANK_GAP_THRESHOLD, RANK_FAR_GAP_THRESHOLD din rank-formula.ts).
const arrows: Record<RankGap, { source: number; rotated: boolean; color: string; message: string }> = {
  FAR_ABOVE: { source: chevronDoubleDown, rotated: true, color: colors.primary, message: rankGapMessage(500, "peste") },
  ABOVE: { source: chevronUp, rotated: false, color: colors.primary, message: rankGapMessage(200, "peste") },
  BELOW: { source: chevronUp, rotated: true, color: colors.error, message: rankGapMessage(200, "sub") },
  FAR_BELOW: { source: chevronDoubleDown, rotated: false, color: colors.error, message: rankGapMessage(500, "sub") },
};

/** Textul explicativ: „Acest jucător este cu minim 200 de puncte peste media meciului.” */
function rankGapMessage(threshold: number, direction: "peste" | "sub") {
  return `Acest jucător este cu minim ${countLabel(threshold, "punct", "puncte")} ${direction} media meciului.`;
}

/**
 * Săgeata, cu explicația într-un balon deasupra: apare la trecerea mouse-ului (web, tabletă cu cursor)
 * și la atingere pe telefon, unde nu există hover (o nouă atingere o ascunde).
 * Când mouse-ul pleacă, balonul se ascunde și dacă fusese deschis cu un clic; la părăsirea ecranului
 * (ex. apăsarea rândului jucătorului) se ascunde oricum, pentru că `onHoverOut` nu mai vine.
 * Apăsarea săgeții nu ajunge la rândul pe care stă, ca să nu deschidă detaliile jucătorului.
 */
export function RankGapArrow({ gap, size = 20 }: { gap: RankGap; size?: number }) {
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);
  useFocusEffect(
    useCallback(
      () => () => {
        setHovered(false);
        setPressed(false);
      },
      [],
    ),
  );
  const arrow = arrows[gap];
  const { message } = arrow;
  return (
    <Pressable
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => {
        setHovered(false);
        setPressed(false);
      }}
      onPress={(event) => {
        event.stopPropagation();
        setPressed((value) => !value);
      }}
      accessibilityRole="button"
      accessibilityLabel={message}
      hitSlop={8}
      style={styles.anchor}
    >
      <Image
        source={arrow.source}
        style={[{ width: size, height: size, tintColor: arrow.color }, arrow.rotated && styles.rotated]}
      />
      {(hovered || pressed) && (
        <View style={[styles.tooltip, { bottom: size + 6 }]} pointerEvents="none">
          <Text style={styles.tooltipText}>{message}</Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  anchor: { position: "relative", zIndex: 10 },
  rotated: { transform: [{ rotate: "180deg" }] },
  tooltip: {
    position: "absolute",
    right: -6,
    width: 220,
    backgroundColor: colors.text,
    borderRadius: radius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    ...shadow,
  },
  tooltipText: { fontSize: 13, color: colors.background, fontWeight: "600" },
});
