import {StyleSheet, View} from "react-native";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import {useLearningModeContext} from "@/context/LearningModeContext";
import {WordStatus} from "@/learning/engine";
import {ThemeColors} from "@/constants/Colors";

const STATUS_COLOR: Record<WordStatus, keyof ThemeColors> = {
  new: "background_blue_3",
  learning: "accent_blue",
  struggling: "red",
  done: "green",
};

/** One cell per word of the session: grey new, blue in progress, red struggling, green done. */
export default function WordsIndicator() {
  const colors = useThemeColors();
  const {wordStatuses} = useLearningModeContext();

  return (
    <View style={styles.wordIndicator}>
      {wordStatuses.map(({wordId, status, current}) => (
        <View key={wordId}
              style={[
                styles.indicatorEntry,
                {backgroundColor: colors[STATUS_COLOR[status]]},
                current && {borderColor: colors.text_primary, borderWidth: 2, transform: [{scaleY: 1.3}]},
              ]}/>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  wordIndicator: {
    flexDirection: "row",
    gap: 3,
    paddingVertical: 6,
  },
  indicatorEntry: {
    flex: 1,
    height: 10,
    borderRadius: 5,
  },
});
