import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Platform, StyleSheet, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedView } from "@/components/theme/ThemedView";
import { ThemedText } from "@/components/theme/ThemedText";
import { ScreenHeader } from "@/components/settings/SettingsUI";
import { usePreferences } from "@/context/PreferencesContext";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { getEnglishVoices, speak, stopSpeaking, VOICE_PREFERENCE_KEY, VoiceOption } from "@/utils/speech";
import { haptics } from "@/utils/haptics";

const PREVIEW = "Hello! Let's learn some new English words today.";

const MORE_VOICES_TIP = Platform.select({
  ios: "More natural voices: Settings → Accessibility → Spoken Content → Voices → English. Download an Enhanced or Premium voice and it shows up here.",
  android: "More natural voices: install or update \"Speech Services by Google\" and download the English voice data in its settings.",
  default: "Voices come from your device's text-to-speech settings.",
});

export default function VoiceScreen() {
  const colors = useThemeColors();
  const { getPreference, setPreference } = usePreferences();
  const [voices, setVoices] = useState<VoiceOption[] | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

  useEffect(() => {
    getEnglishVoices().then(setVoices);
    return stopSpeaking;
  }, []);

  const stored = getPreference<string | null>(VOICE_PREFERENCE_KEY, null);
  // The best voice is used until the user picks one (or when the picked one is uninstalled).
  const selected = voices?.some(voice => voice.id === stored) ? stored : voices?.[0]?.id;

  function choose(voice: VoiceOption) {
    haptics.selection();
    setPreference(VOICE_PREFERENCE_KEY, voice.id);
    preview(voice);
  }

  function preview(voice: VoiceOption) {
    setPlaying(voice.id);
    void speak(PREVIEW, { voice: voice.id, onDone: () => setPlaying(current => current === voice.id ? null : current) });
  }

  return (
    <ThemedView style={styles.screen}>
      <ScreenHeader title="Voice"/>
      {!voices ? (
        <ActivityIndicator color={colors.accent_blue} style={{ marginTop: 40 }}/>
      ) : (
        <FlatList
          data={voices}
          keyExtractor={voice => voice.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="volume-mute-outline" size={40} color={colors.text_secondary}/>
              <ThemedText colorKey="text_secondary" style={{ textAlign: "center" }}>
                No English voices found on this device.
              </ThemedText>
            </View>
          }
          ListFooterComponent={
            <ThemedText type="small" colorKey="text_secondary" style={styles.tip}>{MORE_VOICES_TIP}</ThemedText>
          }
          renderItem={({ item, index }) => {
            const isSelected = item.id === selected;
            return (
              <TouchableOpacity activeOpacity={0.7} onPress={() => choose(item)}
                                style={[styles.row, {
                                  backgroundColor: colors.background_blue_2,
                                  borderColor: isSelected ? colors.accent_blue : "transparent",
                                }]}>
                <View style={{ flex: 1, gap: 3 }}>
                  <View style={styles.nameRow}>
                    <ThemedText type="defaultSemiBold">{item.name}</ThemedText>
                    {item.quality && (
                      <View style={[styles.badge, { backgroundColor: colors.background_blue_3 }]}>
                        <ThemedText type="small" colorKey="accent_blue" style={styles.badgeText}>{item.quality}</ThemedText>
                      </View>
                    )}
                    {index === 0 && (
                      <ThemedText type="small" colorKey="green">Recommended</ThemedText>
                    )}
                  </View>
                  <ThemedText type="small" colorKey="text_secondary">{item.accent}</ThemedText>
                </View>
                <TouchableOpacity hitSlop={8} activeOpacity={0.6} onPress={() => preview(item)}
                                  accessibilityLabel={`Preview ${item.name}`}
                                  style={[styles.play, { backgroundColor: colors.background_blue_3 }]}>
                  <Ionicons name={playing === item.id ? "volume-high" : "play"} size={16} color={colors.accent_blue}/>
                </TouchableOpacity>
                <Ionicons name={isSelected ? "checkmark-circle" : "ellipse-outline"} size={24}
                          color={isSelected ? colors.accent_blue : colors.background_blue_3}/>
              </TouchableOpacity>
            );
          }}
        />
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 10 },
  list: { gap: 8, paddingTop: 10, paddingBottom: 40 },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    borderRadius: 18,
    borderWidth: 1.5,
  },
  nameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
  badge: { paddingHorizontal: 7, paddingVertical: 1, borderRadius: 6 },
  badgeText: { fontSize: 11, fontWeight: "600" },
  play: { width: 34, height: 34, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  empty: { alignItems: "center", gap: 10, marginTop: 40, paddingHorizontal: 20 },
  tip: { marginTop: 12, marginHorizontal: 10, lineHeight: 18 },
});
