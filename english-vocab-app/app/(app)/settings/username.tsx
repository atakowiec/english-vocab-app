import { useState } from "react";
import { useRouter } from "expo-router";
import { useMutation } from "@apollo/client/react";
import Toast from "react-native-toast-message";
import FormScreen from "@/components/settings/FormScreen";
import FormField from "@/components/settings/FormField";
import { useAuth } from "@/context/AuthContext";
import { ChangeUsernameDocument } from "@/graphql/gql-generated";
import { toFormErrors } from "@/utils/formErrors";

type Errors = { name?: string; general?: string }

export default function UsernameScreen() {
  const router = useRouter();
  const { user, updateUser } = useAuth();
  const [name, setName] = useState(user?.name ?? "");
  const [errors, setErrors] = useState<Errors>({});
  const [changeUsername, { loading }] = useMutation(ChangeUsernameDocument);
  const trimmed = name.trim();

  async function save() {
    if (trimmed.length < 3) {
      setErrors({ name: "Username must be between 3 and 32 characters long" });
      return;
    }
    try {
      const result = await changeUsername({ variables: { name: trimmed } });
      if (result.data) updateUser(result.data.changeUsername);
      Toast.show({ type: "success", text1: "Username changed", visibilityTime: 2000 });
      router.back();
    } catch (error) {
      setErrors(toFormErrors<Errors>(error));
    }
  }

  return (
    <FormScreen title="Username" description="This is how you appear in the app."
                submitLabel="Save" onSubmit={() => void save()} submitting={loading}
                disabled={!trimmed || trimmed === user?.name} error={errors.general}>
      <FormField label="Username" value={name} maxLength={32} autoFocus error={errors.name}
                 onChangeText={value => {
                   setName(value);
                   setErrors({});
                 }}
                 returnKeyType="done" onSubmitEditing={() => void save()}/>
    </FormScreen>
  );
}
