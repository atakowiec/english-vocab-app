import { StyleSheet, TouchableOpacity, View } from "react-native";
import { Href, useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { haptics } from "@/utils/haptics";

type Action = { icon: keyof typeof Ionicons.glyphMap; color: string; title: string; subtitle: string; href: Href }

/** Shortcuts next to Learning Mode: a quick Speed Test and the user's dictionary. */
export default function QuickActions() {
  const colors = useThemeColors();
  const router = useRouter();
  const speedStreak = useUserDataStore(data => data.speedModeProgress.streak);
  const inReview = useUserDataStore(data => data.learningProgress.inReview);
  const mastered = useUserDataStore(data => data.learningProgress.mastered);

  const actions: Action[] = [
    {
      icon: "flash",
      color: "#FF9408",
      title: "Speed Test",
      subtitle: speedStreak > 0 ? `${speedStreak} in a row` : "Beat the clock",
      href: "/(app)/modes/speed-mode-lobby",
    },
    {
      icon: "book",
      color: colors.green,
      title: "Your words",
      subtitle: `${inReview + mastered} learned`,
      href: "/(app)/tabs/words",
    },
  ];

  return (
    <View style={styles.row}>
      {actions.map(action => (
        <TouchableOpacity key={action.title} activeOpacity={0.75}
                          onPress={() => {
                            haptics.selection();
                            router.push(action.href);
                          }}
                          style={[styles.tile, { backgroundColor: colors.background_blue_2 }]}>
          <View style={[styles.icon, { backgroundColor: colors.background_blue_3 }]}>
            <Ionicons name={action.icon} size={20} color={action.color}/>
          </View>
          <View style={{ flex: 1 }}>
            <ThemedText type="defaultSemiBold">{action.title}</ThemedText>
            <ThemedText type="small" colorKey="text_secondary">{action.subtitle}</ThemedText>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 10 },
  tile: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, padding: 14, borderRadius: 20 },
  icon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
