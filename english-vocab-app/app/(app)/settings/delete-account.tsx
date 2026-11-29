import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useMutation } from "@apollo/client/react";
import Toast from "react-native-toast-message";
import FormScreen from "@/components/settings/FormScreen";
import FormField from "@/components/settings/FormField";
import { ThemedText } from "@/components/theme/ThemedText";
import { useAuth } from "@/context/AuthContext";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import { DeleteAccountDocument } from "@/graphql/gql-generated";
import { toFormErrors } from "@/utils/formErrors";

type Errors = { password?: string; general?: string }

export default function DeleteAccountScreen() {
  const colors = useThemeColors();
  const { signOut } = useAuth();
  const { streak, expData, learningProgress } = useUserDataStore();
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [deleteAccount, { loading }] = useMutation(DeleteAccountDocument);
  const learnedWords = learningProgress.inReview + learningProgress.mastered;

  function confirm() {
    if (!password) {
      setErrors({ password: "Password is required" });
      return;
    }
    Alert.alert("Delete your account?", "This can't be undone.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void remove() },
    ]);
  }

  async function remove() {
    try {
      await deleteAccount({ variables: { password } });
      Toast.show({ type: "info", text1: "Your account was deleted", text2: "Thanks for learning with us.", visibilityTime: 3000 });
      signOut();
    } catch (error) {
      setErrors(toFormErrors<Errors>(error));
    }
  }

  const losses = [
    `${learnedWords} learned ${learnedWords === 1 ? "word" : "words"} and their review schedule`,
    streak > 0 ? `your ${streak}-day streak` : null,
    expData.level > 0 ? `level ${expData.level} and all your XP` : null,
    "every answer and session",
  ].filter((item): item is string => !!item);

  return (
    <FormScreen title="Delete account" submitLabel="Delete my account" destructive
                onSubmit={confirm} submitting={loading} error={errors.general}>
      <View style={[styles.warning, { backgroundColor: colors.background_blue_2, borderColor: colors.red }]}>
        <View style={styles.warningTitle}>
          <Ionicons name="warning-outline" size={22} color={colors.red}/>
          <ThemedText type="defaultSemiBold">This deletes everything for good</ThemedText>
        </View>
        {losses.map(item => (
          <View key={item} style={styles.loss}>
            <Ionicons name="close" size={16} color={colors.text_secondary}/>
            <ThemedText colorKey="text_secondary" style={{ flex: 1 }}>{item}</ThemedText>
          </View>
        ))}
      </View>
      <FormField label="Enter your password to confirm" password value={password} error={errors.password}
                 textContentType="password" autoComplete="current-password"
                 onChangeText={value => {
                   setPassword(value);
                   setErrors({});
                 }}/>
    </FormScreen>
  );
}

const styles = StyleSheet.create({
  warning: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 8 },
  warningTitle: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 2 },
  loss: { flexDirection: "row", alignItems: "center", gap: 8 },
});
