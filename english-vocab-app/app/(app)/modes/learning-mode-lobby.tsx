import BackButton from "@/components/BackButton";
import {StyleSheet, TouchableOpacity, View} from "react-native";
import {ThemedView} from "@/components/theme/ThemedView";
import Ionicons from '@expo/vector-icons/Ionicons';
import {ThemedText} from "@/components/theme/ThemedText";
import {useThemeColors} from "@/hooks/theme/useThemeColor";
import ThemedButton from "@/components/theme/ThemedButton";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import {router} from "expo-router";
import {useGlobalLearningContext} from "@/context/GlobalLearningContext";
import {useAppContext} from "@/context/AppContext";
import {usePreferences} from "@/context/PreferencesContext";
import {useUserDataStore} from "@/hooks/store/userDataStore";
import {SESSION_SIZE_PREFERENCE_KEY, SESSION_SIZES, SessionSize, toSessionSize} from "@/context/LearningModeContext";
import {useOnline} from "@/hooks/useOnline";

function StatTile({icon, color, value, label}: { icon: keyof typeof Ionicons.glyphMap; color: string; value: number; label: string }) {
  const colors = useThemeColors();
  return (
    <View style={[styles.statTile, {backgroundColor: colors.background_blue_2}]}>
      <Ionicons name={icon} size={22} color={color}/>
      <ThemedText type="subtitle">{value}</ThemedText>
      <ThemedText type="small" colorKey="text_secondary">{label}</ThemedText>
    </View>
  );
}

export default function LearningModeLobby() {
  const {setLoadingVisible} = useAppContext()
  const colors = useThemeColors();
  const {startSession} = useGlobalLearningContext()
  const {getPreference, setPreference} = usePreferences();
  // Read on every render: preferences load asynchronously.
  const size = toSessionSize(getPreference(SESSION_SIZE_PREFERENCE_KEY))
  const progress = useUserDataStore(data => data.learningProgress)
  const online = useOnline()
  const nothingToLearn = progress.newAvailable === 0 && progress.dueToday === 0 && progress.inReview === 0 && progress.mastered > 0

  async function start() {
    setLoadingVisible(true);
    await startSession("LEARNING", {count: size})
    setLoadingVisible(false);
    router.replace("/(app)/modes/learning-mode")
  }

  return (
    <ThemedView style={{flex: 1, padding: 10}}>
      <View style={styles.topBox}>
        <BackButton/>
        <ThemedView colorKey={"background_blue_2"} style={styles.dueBox}>
          <Ionicons name="repeat" size={24} color={colors.accent_blue}/>
          <ThemedText style={{fontSize: 19}}>{progress.dueToday}</ThemedText>
          <ThemedText type="small" colorKey="text_secondary">due today</ThemedText>
        </ThemedView>
      </View>
      <View style={styles.titleBox}>
        <ThemedText type={"title"}>
          Learning Mode
        </ThemedText>
        <View style={styles.stats}>
          <StatTile icon="leaf-outline" color={colors.green} value={progress.newAvailable} label="new words"/>
          <StatTile icon="time-outline" color={colors.accent_blue} value={progress.inReview} label="in review"/>
          <StatTile icon="trophy-outline" color="#F2C94C" value={progress.mastered} label="mastered"/>
        </View>
      </View>
      <View style={styles.bottomBox}>
        <View style={{gap: 8}}>
          <ThemedText type="small" colorKey="text_secondary" style={{marginLeft: 5}}>Words per session</ThemedText>
          <View style={styles.sizeSelector}>
            {SESSION_SIZES.map((option: SessionSize) => {
              const selected = option === size;
              return (
                <TouchableOpacity key={option} activeOpacity={0.8}
                                  onPress={() => setPreference(SESSION_SIZE_PREFERENCE_KEY, option)}
                                  style={[styles.sizeButton, {backgroundColor: selected ? colors.accent_blue : colors.background_blue_2}]}>
                  <ThemedText type="subtitle" colorKey={selected ? "background_blue_1" : "text_primary"}>{option}</ThemedText>
                  <ThemedText type="small" colorKey={selected ? "background_blue_2" : "text_secondary"}>
                    {option === 10 ? "quick" : option === 15 ? "regular" : "full"}
                  </ThemedText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <ThemedView colorKey={"background_blue_2"} style={styles.infoBox}>
          <View style={styles.infoHeader}>
            <Ionicons name="information-circle-outline" size={24} color={colors.text_secondary}/>
            <ThemedText style={{fontWeight: "bold"}} colorKey={"text_secondary"}>
              How it works
            </ThemedText>
          </View>
          <ThemedText style={{fontSize: 15}} colorKey={"text_secondary"}>
            Words due for review come first, then new ones. New words start with a quick introduction, then every word
            gets a test or definition question and a definition, typing or word building task (a mistake brings it back),
            and a final speed check closes the session. Learned words come back after 3–7 days, then 14–21 days, then
            a final review after 60 days.
          </ThemedText>
        </ThemedView>
        <View style={styles.bottomButtons}>
          <ThemedButton style={[styles.startButton, (nothingToLearn || !online) && {opacity: 0.5}]} onPress={start}
                        disabled={!online}>
            {online
              ? <FontAwesome name={"play"} size={18} color={colors.background_blue_1}/>
              : <Ionicons name="cloud-offline-outline" size={18} color={colors.background_blue_1}/>}
            <ThemedText colorKey={"background_blue_1"}>
              {!online ? "Connect to the internet to start" : nothingToLearn ? "Practise anyway" : "Start"}
            </ThemedText>
          </ThemedButton>
        </View>
      </View>
    </ThemedView>
  )
}

const styles = StyleSheet.create({
  topBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  dueBox: {
    height: 60,
    paddingHorizontal: 20,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
  },
  titleBox: {
    alignItems: "center",
    flex: 1,
    marginTop: "20%",
    gap: 25,
  },
  stats: {
    flexDirection: "row",
    gap: 10,
  },
  statTile: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 15,
    borderRadius: 20,
    gap: 2,
  },
  bottomBox: {
    gap: 15,
  },
  sizeSelector: {
    flexDirection: "row",
    gap: 15,
  },
  sizeButton: {
    flex: 1,
    padding: 10,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  infoBox: {
    padding: 20,
    borderRadius: 20,
    gap: 15,
  },
  infoHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
  },
  bottomButtons: {
    flexDirection: "row",
    gap: 10,
  },
  startButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 10,
  }
})
