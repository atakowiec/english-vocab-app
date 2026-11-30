import {ReactNode, useEffect, useState} from "react";
import {Animated, StyleProp, StyleSheet, TouchableOpacity, View, ViewStyle} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import {haptics} from "@/utils/haptics";
import {sounds} from "@/utils/sounds";
import SpeakButton from "@/components/SpeakButton";
import {ThemedText} from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import {ThemeColors} from "@/constants/Colors";

type IconName = keyof typeof Ionicons.glyphMap;

/** Fades and slides its children in on mount (each new task re-mounts its screen). */
export function FadeIn({children, delay = 0, style}: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const [value] = useState(() => new Animated.Value(0));

  useEffect(() => {
    Animated.timing(value, {toValue: 1, duration: 300, delay, useNativeDriver: true}).start();
  }, [value, delay]);

  const translateY = value.interpolate({inputRange: [0, 1], outputRange: [12, 0]});
  return <Animated.View style={[style, {opacity: value, transform: [{translateY}]}]}>{children}</Animated.View>;
}

/** Small rounded label, e.g. "New" / "Review" / the phase. */
export function Chip({label, icon, colorKey = "background_blue_3", textColorKey = "text_secondary"}: {
  label: string
  icon?: IconName
  colorKey?: keyof ThemeColors
  textColorKey?: keyof ThemeColors
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.chip, {backgroundColor: colors[colorKey]}]}>
      {icon && <Ionicons name={icon} size={13} color={colors[textColorKey]}/>}
      <ThemedText type="small" colorKey={textColorKey} style={{fontWeight: "600"}}>{label}</ThemedText>
    </View>
  );
}

/** The word / definition the user has to answer, in a card with an accent edge. */
export function PromptCard({label, text, sub, large = true}: { label: string; text: string; sub?: ReactNode; large?: boolean }) {
  const colors = useThemeColors();
  return (
    <FadeIn style={[styles.promptCard, {backgroundColor: colors.background_blue_2, borderLeftColor: colors.accent_blue}]}>
      <ThemedText type="small" colorKey="text_secondary" style={styles.promptLabel}>{label}</ThemedText>
      <ThemedText type={large ? "title" : "default"} style={large ? styles.promptLarge : styles.promptSmall}
                  adjustsFontSizeToFit={large} numberOfLines={large ? 2 : 8}>
        {text}
      </ThemedText>
      {sub}
    </FadeIn>
  );
}

export type OptionState = "idle" | "correct" | "wrong" | "dimmed";

/** An answer button that turns green / red once the question is answered. */
export function OptionButton({text, state, onPress, disabled}: {
  text: string
  state: OptionState
  onPress: () => void
  disabled?: boolean
}) {
  const colors = useThemeColors();
  const [scale] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (state === "correct" || state === "wrong") {
      Animated.sequence([
        Animated.spring(scale, {toValue: 1.04, useNativeDriver: true, speed: 40}),
        Animated.spring(scale, {toValue: 1, useNativeDriver: true, speed: 40}),
      ]).start();
    }
  }, [state, scale]);

  const background = state === "correct" ? colors.green : state === "wrong" ? colors.red : colors.background_blue_2;
  const icon: IconName | null = state === "correct" ? "checkmark-circle" : state === "wrong" ? "close-circle" : null;

  return (
    <Animated.View style={{transform: [{scale}], opacity: state === "dimmed" ? 0.5 : 1}}>
      <TouchableOpacity activeOpacity={0.8} disabled={disabled} onPress={onPress}
                        style={[styles.option, {backgroundColor: background}]}>
        {icon && <Ionicons name={icon} size={20} color="white" style={styles.optionIcon}/>}
        <ThemedText colorKey={state === "idle" || state === "dimmed" ? "text_primary" : "text_primary"}
                    style={{textAlign: "center", fontWeight: state === "idle" ? "400" : "600"}}>
          {text}
        </ThemedText>
      </TouchableOpacity>
    </Animated.View>
  );
}

/** State of an option once `selected` (or nothing, when revealed) is known. */
export function optionState(option: string, correctAnswer: string, selected: string | null, answered: boolean): OptionState {
  if (!answered) return "idle";
  if (option === correctAnswer) return "correct";
  if (option === selected) return "wrong";
  return "dimmed";
}

export type Lifebuoy = {
  key: string
  icon: IconName
  label: string
  onPress: () => void
  /** Already used (for one-off lifebuoys). */
  used?: boolean
}

/** Help buttons under a question; every use (except "Show answer") counts as a hint. */
export function Lifebuoys({items, onReveal, disabled}: { items: Lifebuoy[]; onReveal?: () => void; disabled?: boolean }) {
  const colors = useThemeColors();
  return (
    <View style={styles.lifebuoys}>
      {items.map(item => (
        <TouchableOpacity key={item.key} activeOpacity={0.7} disabled={disabled || item.used}
                          onPress={() => {
                            haptics.selection();
                            item.onPress();
                          }}
                          style={[styles.lifebuoy, {backgroundColor: colors.background_blue_2, opacity: item.used || disabled ? 0.45 : 1}]}>
          <Ionicons name={item.icon} size={16} color={colors.accent_blue}/>
          <ThemedText type="small" colorKey="text_secondary">{item.label}</ThemedText>
        </TouchableOpacity>
      ))}
      {onReveal && (
        <TouchableOpacity activeOpacity={0.7} disabled={disabled} onPress={onReveal}
                          style={[styles.lifebuoy, {backgroundColor: colors.background_blue_2, opacity: disabled ? 0.45 : 1}]}>
          <Ionicons name="eye-outline" size={16} color={colors.text_secondary}/>
          <ThemedText type="small" colorKey="text_secondary">Show answer</ThemedText>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** Slides up after a task is answered: result, the right answer when wrong, and Continue. */
export function FeedbackBar({correct, title, detail, onContinue, speakText, autoSpeak}: {
  correct: boolean
  title: string
  detail?: string
  onContinue: () => void
  /** English word to offer (and with autoSpeak, play) a pronunciation for. */
  speakText?: string
  autoSpeak?: boolean
}) {
  const colors = useThemeColors();
  const [value] = useState(() => new Animated.Value(0));

  useEffect(() => {
    haptics.result(correct);
    sounds.result(correct);
    Animated.spring(value, {toValue: 1, useNativeDriver: true, speed: 14, bounciness: 6}).start();
  }, [value, correct]);

  const translateY = value.interpolate({inputRange: [0, 1], outputRange: [160, 0]});
  const accent = correct ? colors.green : colors.red;

  return (
    <Animated.View style={[styles.feedback, {backgroundColor: colors.background_blue_2, borderTopColor: accent, transform: [{translateY}]}]}>
      <View style={styles.feedbackRow}>
        <View style={[styles.feedbackIcon, {backgroundColor: accent}]}>
          <Ionicons name={correct ? "checkmark" : "close"} size={22} color="white"/>
        </View>
        <View style={{flex: 1, gap: 2}}>
          <ThemedText type="defaultSemiBold">{title}</ThemedText>
          {detail ? <ThemedText type="small" colorKey="text_secondary">{detail}</ThemedText> : null}
        </View>
        {speakText ? <SpeakButton text={speakText} autoPlay={autoSpeak}/> : null}
      </View>
      <ThemedButton onPress={onContinue} style={styles.feedbackButton}>
        <ThemedText colorKey="background_blue_1" style={{fontWeight: "600"}}>Continue</ThemedText>
      </ThemedButton>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  promptCard: {
    padding: 20,
    borderRadius: 20,
    borderLeftWidth: 4,
    gap: 8,
  },
  promptLabel: {
    textTransform: "uppercase",
    letterSpacing: 1,
  },
  promptLarge: {
    fontSize: 30,
  },
  promptSmall: {
    fontSize: 17,
    lineHeight: 24,
  },
  option: {
    minHeight: 54,
    paddingVertical: 14,
    paddingHorizontal: 40,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  optionIcon: {
    position: "absolute",
    left: 14,
  },
  lifebuoys: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    justifyContent: "center",
  },
  lifebuoy: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  feedback: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    padding: 20,
    paddingBottom: 30,
    gap: 15,
    borderTopLeftRadius: 25,
    borderTopRightRadius: 25,
    borderTopWidth: 3,
  },
  feedbackRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  feedbackIcon: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  feedbackButton: {
    alignItems: "center",
  },
});
