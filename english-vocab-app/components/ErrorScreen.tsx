import { useState } from "react";
import { ScrollView, StyleSheet, TouchableOpacity, View } from "react-native";
import { router, type ErrorBoundaryProps } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { HOME_ROUTE } from "@/constants/routes";

/**
 * Shown instead of a screen that crashed (an Expo Router ErrorBoundary). It only uses the theme,
 * so it still works when the crash came from the app's data or auth layers.
 */
export default function ErrorScreen({ error, retry }: ErrorBoundaryProps) {
  const colors = useThemeColors();
  const [showDetails, setShowDetails] = useState(false);

  async function goHome() {
    try {
      router.replace(HOME_ROUTE);
    } catch {
      // Navigation itself may be what broke; retrying still resets the screen.
    }
    await retry();
  }

  return (
    <View style={[styles.screen, { backgroundColor: colors.background_blue_1 }]}>
      <View style={[styles.iconCircle, { backgroundColor: colors.background_blue_2 }]}>
        <Ionicons name="bandage-outline" size={46} color={colors.accent_blue}/>
      </View>
      <ThemedText type="subtitle" style={styles.title}>Oops, something went wrong</ThemedText>
      <ThemedText colorKey="text_secondary" style={styles.text}>
        This screen ran into a problem. Your progress is saved, so try again or head back home.
      </ThemedText>

      <View style={styles.buttons}>
        <TouchableOpacity activeOpacity={0.8} onPress={() => void retry()}
                          style={[styles.button, { backgroundColor: colors.accent_blue }]}>
          <Ionicons name="refresh" size={18} color={colors.background_blue_1}/>
          <ThemedText colorKey="background_blue_1" style={styles.buttonText}>Try again</ThemedText>
        </TouchableOpacity>
        <TouchableOpacity activeOpacity={0.8} onPress={() => void goHome()}
                          style={[styles.button, { backgroundColor: colors.background_blue_2 }]}>
          <Ionicons name="home-outline" size={18} color={colors.text_primary}/>
          <ThemedText style={styles.buttonText}>Go home</ThemedText>
        </TouchableOpacity>
      </View>

      {__DEV__ && (
        // The error itself is only for development builds.
        <View style={styles.details}>
          <TouchableOpacity onPress={() => setShowDetails(value => !value)}>
            <ThemedText type="small" colorKey="text_secondary" style={{ textAlign: "center" }}>
              {showDetails ? "Hide details" : "Show details"}
            </ThemedText>
          </TouchableOpacity>
          {showDetails && (
            <ScrollView style={[styles.detailsBox, { backgroundColor: colors.background_blue_2 }]}>
              <ThemedText type="small" style={{ fontWeight: "700" }}>{error.message}</ThemedText>
              <ThemedText type="small" colorKey="text_secondary">{error.stack}</ThemedText>
            </ScrollView>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, alignItems: "center", justifyContent: "center", padding: 30, gap: 14 },
  iconCircle: { width: 96, height: 96, borderRadius: 32, alignItems: "center", justifyContent: "center", marginBottom: 6 },
  title: { textAlign: "center" },
  text: { textAlign: "center", maxWidth: 320 },
  buttons: { alignSelf: "stretch", gap: 10, marginTop: 10 },
  button: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14, borderRadius: 18 },
  buttonText: { fontWeight: "600" },
  details: { alignSelf: "stretch", gap: 8, marginTop: 6 },
  detailsBox: { maxHeight: 200, borderRadius: 14, padding: 12 },
});
