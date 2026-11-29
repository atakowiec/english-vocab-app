import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import AnimatedModal from "@/components/ui/AnimatedModal";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ThemedText } from "@/components/theme/ThemedText";
import SpeakButton from "@/components/SpeakButton";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { MyWordsQuery } from "@/graphql/gql-generated";
import { MASTERED_STAGE, StageDots, stageColor, stageName } from "@/components/words/wordStage";
import { agoLabel, daysFromToday, inDaysLabel } from "@/utils/dates";

export type MyWord = MyWordsQuery["myWords"]["items"][number]

const REVIEW_NAMES = ["", "First review", "Second review", "Final review"];

function nextStep(item: MyWord): string {
  if (item.stage >= MASTERED_STAGE) return "All reviews done";
  if (item.stage === 0) return "Next: finish it in a session";
  const when = item.nextReviewAt
    ? daysFromToday(item.nextReviewAt as string) <= 0 ? "due today" : inDaysLabel(item.nextReviewAt as string)
    : "";
  return `${REVIEW_NAMES[item.stage]} ${when}`.trim();
}

/** Bottom sheet with everything about one of the user's words. */
export default function WordDetailSheet({ item, onClose }: { item: MyWord | null; onClose: () => void }) {
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  // Keep showing the last word while the sheet slides away.
  const [shown, setShown] = useState(item);
  if (item && item !== shown) setShown(item);
  const word = shown?.word;
  const answers = shown ? shown.correct + shown.wrong : 0;
  const accuracy = shown && answers > 0 ? Math.round(shown.correct / answers * 100) : null;

  return (
    <AnimatedModal visible={!!item} onClose={onClose} variant="sheet">
      {shown && word && (
        <View style={[styles.sheet, { backgroundColor: colors.background_blue_2, paddingBottom: insets.bottom + 20 }]}>
          <View style={[styles.handle, { backgroundColor: colors.background_blue_3 }]}/>
          <ScrollView contentContainerStyle={{ gap: 18 }} showsVerticalScrollIndicator={false}>
            <View style={styles.titleRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <ThemedText type="title" style={{ fontSize: 28 }}>{word.word_en}</ThemedText>
                <ThemedText colorKey="text_secondary">
                  {word.type ? `${word.type}  ·  ` : ""}{word.word_pl}
                </ThemedText>
              </View>
              <SpeakButton text={word.word_en}/>
            </View>

            <View style={[styles.statusCard, { backgroundColor: colors.background_blue_3 }]}>
              <View style={styles.statusRow}>
                <ThemedText type="defaultSemiBold" style={{ color: stageColor(shown.stage, colors) }}>
                  {stageName(shown.stage)}
                </ThemedText>
                <StageDots stage={shown.stage}/>
              </View>
              <ThemedText type="small" colorKey="text_secondary">{nextStep(shown)}</ThemedText>
              <View style={styles.statsRow}>
                <Stat icon="checkmark-circle-outline" color={colors.green} label={`${shown.correct} correct`}/>
                <Stat icon="close-circle-outline" color={colors.red} label={`${shown.wrong} wrong`}/>
                {accuracy !== null && <Stat icon="analytics-outline" color={colors.accent_blue} label={`${accuracy}%`}/>}
              </View>
              {shown.lastSeenAt ? (
                <ThemedText type="small" colorKey="text_secondary">Last practised {agoLabel(shown.lastSeenAt as string)}</ThemedText>
              ) : null}
            </View>

            {word.definition_en ? (
              <View style={{ gap: 4 }}>
                <ThemedText type="small" colorKey="text_secondary" style={styles.label}>DEFINITION</ThemedText>
                <ThemedText>{word.definition_en}</ThemedText>
              </View>
            ) : null}

            {word.examples.length > 0 && (
              <View style={{ gap: 8 }}>
                <ThemedText type="small" colorKey="text_secondary" style={styles.label}>
                  {word.examples.length > 1 ? "EXAMPLES" : "EXAMPLE"}
                </ThemedText>
                {word.examples.map((example, index) => (
                  <View key={`${index}-${example}`} style={[styles.example, { borderLeftColor: colors.accent_blue }]}>
                    <ThemedText colorKey="text_secondary" style={{ flex: 1, fontStyle: "italic" }}>{example}</ThemedText>
                    <SpeakButton text={example} size="small" bare/>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>
        </View>
      )}
    </AnimatedModal>
  );
}

function Stat({ icon, color, label }: { icon: keyof typeof Ionicons.glyphMap; color: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Ionicons name={icon} size={16} color={color}/>
      <ThemedText type="small">{label}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 10,
    maxHeight: "85%",
  },
  handle: { width: 40, height: 5, borderRadius: 3, alignSelf: "center", marginBottom: 16 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  statusCard: { borderRadius: 18, padding: 16, gap: 8 },
  statusRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  statsRow: { flexDirection: "row", gap: 16, marginTop: 4 },
  stat: { flexDirection: "row", alignItems: "center", gap: 5 },
  label: { letterSpacing: 1, fontWeight: "600" },
  example: { flexDirection: "row", alignItems: "center", gap: 8, borderLeftWidth: 3, paddingLeft: 12 },
});
