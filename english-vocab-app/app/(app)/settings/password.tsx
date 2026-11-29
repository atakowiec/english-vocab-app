import { useState } from "react";
import { TouchableOpacity } from "react-native";
import { useRouter } from "expo-router";
import { useMutation } from "@apollo/client/react";
import Toast from "react-native-toast-message";
import FormScreen from "@/components/settings/FormScreen";
import FormField from "@/components/settings/FormField";
import { ThemedText } from "@/components/theme/ThemedText";
import { useAuth } from "@/context/AuthContext";
import { ChangePasswordDocument } from "@/graphql/gql-generated";
import { toFormErrors } from "@/utils/formErrors";
import { PASSWORD_MIN_LENGTH } from "@/constants/account";

type Errors = { currentPassword?: string; newPassword?: string; confirm?: string; general?: string }

export default function PasswordScreen() {
  const router = useRouter();
  const { applySession, user } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [changePassword, { loading }] = useMutation(ChangePasswordDocument);

  async function save() {
    const found: Errors = {};
    if (!current) found.currentPassword = "Password is required";
    if (next.length < PASSWORD_MIN_LENGTH) found.newPassword = `Password must be at least ${PASSWORD_MIN_LENGTH} characters long`;
    else if (next !== confirm) found.confirm = "Passwords don't match";
    if (Object.keys(found).length) {
      setErrors(found);
      return;
    }

    try {
      const result = await changePassword({ variables: { currentPassword: current, newPassword: next } });
      // The old tokens stop working; keep this device signed in with the new ones.
      if (result.data) await applySession(result.data.changePassword);
      Toast.show({ type: "success", text1: "Password changed", text2: "Other devices have been signed out.", visibilityTime: 3000 });
      router.back();
    } catch (error) {
      setErrors(toFormErrors<Errors>(error));
    }
  }

  const clear = (field: keyof Errors) => setErrors(previous => ({ ...previous, [field]: undefined, general: undefined }));

  return (
    <FormScreen title="Password" description="You stay signed in here. Other devices are signed out."
                submitLabel="Change password" onSubmit={() => void save()} submitting={loading} error={errors.general}
                footer={
                  <TouchableOpacity onPress={() => router.push({ pathname: "/(auth)/forgot-password", params: { email: user?.email ?? "" } })}>
                    <ThemedText colorKey="accent_blue" style={{ textAlign: "center" }}>Forgot your current password?</ThemedText>
                  </TouchableOpacity>
                }>
      <FormField label="Current password" password value={current} error={errors.currentPassword} autoFocus
                 textContentType="password" autoComplete="current-password"
                 onChangeText={value => {
                   setCurrent(value);
                   clear("currentPassword");
                 }}/>
      <FormField label="New password" password value={next} error={errors.newPassword}
                 textContentType="newPassword" autoComplete="new-password" placeholder={`At least ${PASSWORD_MIN_LENGTH} characters`}
                 onChangeText={value => {
                   setNext(value);
                   clear("newPassword");
                 }}/>
      <FormField label="Repeat new password" password value={confirm} error={errors.confirm}
                 textContentType="newPassword" autoComplete="new-password"
                 onChangeText={value => {
                   setConfirm(value);
                   clear("confirm");
                 }}
                 returnKeyType="done" onSubmitEditing={() => void save()}/>
    </FormScreen>
  );
}
