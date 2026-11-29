import SectionBox from "@/components/index/SectionBox";
import { ThemedText } from "@/components/theme/ThemedText";
import { Ionicons } from "@expo/vector-icons";
import { TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { useThemeColors } from "@/hooks/theme/useThemeColor";

/** Words whose review is due; hidden when there are none. Opens the Learning Mode lobby. */
export default function ReviewsDueSection() {
  const dueToday = useUserDataStore(data => data.learningProgress.dueToday)
  const colors = useThemeColors()
  const router = useRouter()

  if (dueToday <= 0)
    return null

  return (
    <TouchableOpacity activeOpacity={0.6} onPress={() => router.push("/(app)/modes/learning-mode-lobby")}>
      <SectionBox>
        <Ionicons name="repeat" size={34} color={colors.accent_blue}/>
        <View style={{ flex: 1 }}>
          <ThemedText type={"default"}>
            {dueToday === 1 ? "1 word to review" : `${dueToday} words to review`}
          </ThemedText>
          <ThemedText type={"small"} colorKey={"text_secondary"}>
            {"Review them now so you don't forget them."}
          </ThemedText>
        </View>
        <Ionicons name="chevron-forward" size={22} color={colors.text_secondary}/>
      </SectionBox>
    </TouchableOpacity>
  )
}
