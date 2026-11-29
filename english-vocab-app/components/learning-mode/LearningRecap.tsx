import {ScrollView, StyleSheet, View} from "react-native";
import {router} from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {ThemedText} from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import CircleProgress from "@/components/index/CircleProgress";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import {FadeIn} from "@/components/learning-mode/ui";
import {HOME_ROUTE} from "@/constants/routes";
import SpeakButton from "@/components/SpeakButton";
import {usePendingAnswers} from "@/components/OfflineBanner";
import {useOnline} from "@/hooks/useOnline";

type RecapWord = { id: number; word_en: string; word_pl: string }

function inDays(date: string | Date | null | undefined): string {
  if (!date) return "";
  const days = Math.round((new Date(date).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  return `in ${days} days`;
}

function WordList({title, icon, color, words, right}: {
  title: string
  icon: keyof typeof Ionicons.glyphMap
  color: string
  words: RecapWord[]
  right?: (word: RecapWord) => string
}) {
  const colors = useThemeColors();
  if (!words.length) return null;
  return (
    <View style={[styles.section, {backgroundColor: colors.background_blue_2}]}>
      <View style={styles.sectionHeader}>
        <Ionicons name={icon} size={20} color={color}/>
        <ThemedText type="defaultSemiBold">{title}</ThemedText>
        <ThemedText type="small" colorKey="text_secondary">{words.length}</ThemedText>
      </View>
      {words.map(word => (
        <View key={word.id} style={styles.wordRow}>
          <SpeakButton text={word.word_en} size="small" bare/>
          <ThemedText style={{flex: 1}}>{word.word_en}</ThemedText>
          <ThemedText colorKey="text_secondary" style={{flex: 1}}>{word.word_pl}</ThemedText>
          {right && <ThemedText type="small" colorKey="accent_blue">{right(word)}</ThemedText>}
        </View>
      ))}
    </View>
  );
}

/** End of a learning session: score, XP and which words were learned, struggled with or scheduled. */
export default function LearningRecap() {
  const colors = useThemeColors();
  const {summary, restart} = useLearningModeContext();
  const online = useOnline();
  const pending = usePendingAnswers();

  if (!summary) {
    return (
      <View style={styles.center}>
        <Ionicons name="cloud-offline-outline" size={48} color={colors.text_secondary}/>
        <ThemedText type="subtitle">Session finished</ThemedText>
        <ThemedText colorKey="text_secondary" style={{textAlign: "center"}}>
          {!online || pending > 0
            ? "You're offline, so your answers are saved on this phone. They're sent when you're back online, and your progress and reviews update then."
            : "Your answers are saved, but the summary couldn't be loaded. Your progress will update on the next session."}
        </ThemedText>
        <ThemedButton onPress={() => router.replace(HOME_ROUTE)}>Back to home</ThemedButton>
      </View>
    );
  }

  const percent = summary.allAnswers ? Math.round(summary.correctAnswers / summary.allAnswers * 100) : 0;
  const nextReview = new Map(summary.scheduled.map(item => [item.word.id, item.nextReviewAt as string | null]));
  const reviewsOnly = summary.scheduled
    .map(item => item.word)
    .filter(word => !summary.learned.some(learned => learned.id === word.id));

  return (
    <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
      <FadeIn style={styles.hero}>
        <ThemedText type="title">Session complete!</ThemedText>
        <View style={styles.scoreRow}>
          <View style={styles.circle}>
            <CircleProgress progress={percent} size={120} strokeWidth={12} backgroundColor={colors.background_blue_3}/>
            <View style={styles.circleLabel}>
              <ThemedText type="subtitle">{percent}%</ThemedText>
              <ThemedText type="small" colorKey="text_secondary">correct</ThemedText>
            </View>
          </View>
          <View style={styles.stats}>
            <View style={[styles.stat, {backgroundColor: colors.background_blue_2}]}>
              <Ionicons name="star" size={18} color="#F2C94C"/>
              <ThemedText type="defaultSemiBold">+{summary.expGained} XP</ThemedText>
            </View>
            <View style={[styles.stat, {backgroundColor: colors.background_blue_2}]}>
              <Ionicons name="checkmark-done" size={18} color={colors.green}/>
              <ThemedText type="defaultSemiBold">{summary.learned.length} learned</ThemedText>
            </View>
            <View style={[styles.stat, {backgroundColor: colors.background_blue_2}]}>
              <Ionicons name="chatbubbles-outline" size={18} color={colors.accent_blue}/>
              <ThemedText type="defaultSemiBold">{summary.correctAnswers}/{summary.allAnswers} answers</ThemedText>
            </View>
          </View>
        </View>
      </FadeIn>

      <FadeIn delay={150} style={{gap: 12}}>
        <WordList title="Learned" icon="checkmark-circle" color={colors.green} words={summary.learned}
                  right={word => `next ${inDays(nextReview.get(word.id))}`}/>
        <WordList title="Struggled with" icon="alert-circle" color={colors.red} words={summary.struggled}
                  right={word => nextReview.has(word.id) ? `again ${inDays(nextReview.get(word.id))}` : "next session"}/>
        <WordList title="Scheduled for review" icon="calendar-outline" color={colors.accent_blue}
                  words={reviewsOnly.filter(word => !summary.struggled.some(s => s.id === word.id))}
                  right={word => inDays(nextReview.get(word.id))}/>
      </FadeIn>

      <View style={styles.buttons}>
        <ThemedButton type="secondary" style={styles.button} onPress={() => router.replace(HOME_ROUTE)}>
          <ThemedText>Home</ThemedText>
        </ThemedButton>
        <ThemedButton style={[styles.button, styles.primary]} onPress={restart}>
          <Ionicons name="refresh" size={18} color={colors.background_blue_1}/>
          <ThemedText colorKey="background_blue_1" style={{fontWeight: "600"}}>New session</ThemedText>
        </ThemedButton>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {gap: 20, paddingBottom: 30},
  center: {flex: 1, alignItems: "center", justifyContent: "center", gap: 12, padding: 20},
  hero: {alignItems: "center", gap: 20, paddingTop: 10},
  scoreRow: {flexDirection: "row", alignItems: "center", gap: 20},
  circle: {width: 120, height: 120},
  circleLabel: {...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center"},
  stats: {flex: 1, gap: 8},
  stat: {flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 15},
  section: {padding: 16, borderRadius: 20, gap: 8},
  sectionHeader: {flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4},
  wordRow: {flexDirection: "row", alignItems: "center", gap: 8},
  buttons: {flexDirection: "row", gap: 10},
  button: {flex: 1, alignItems: "center", justifyContent: "center"},
  primary: {flexDirection: "row", gap: 8},
});
