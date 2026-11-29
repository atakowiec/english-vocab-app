import { useState } from "react";
import { StyleSheet, TextInput, TextInputProps, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";

type Props = TextInputProps & {
  label: string
  error?: string
  /** A password field with a show / hide button. */
  password?: boolean
}

/** A labelled text input with its error below, for the account forms. */
export default function FormField({ label, error, password = false, style, ...input }: Props) {
  const colors = useThemeColors();
  const [visible, setVisible] = useState(false);

  return (
    <View style={styles.field}>
      <ThemedText type="small" colorKey="text_secondary" style={styles.label}>{label}</ThemedText>
      <View style={[styles.box, { backgroundColor: colors.background_blue_2, borderColor: error ? colors.red : "transparent" }]}>
        <TextInput placeholderTextColor={colors.text_secondary} autoCapitalize="none" autoCorrect={false}
                   secureTextEntry={password && !visible} style={[styles.input, { color: colors.text_primary }, style]}
                   {...input}/>
        {password && (
          <TouchableOpacity hitSlop={10} onPress={() => setVisible(value => !value)}
                            accessibilityLabel={visible ? "Hide password" : "Show password"}>
            <Ionicons name={visible ? "eye-off-outline" : "eye-outline"} size={20} color={colors.text_secondary}/>
          </TouchableOpacity>
        )}
      </View>
      {error ? <ThemedText type="small" style={[styles.error, { color: colors.red }]}>{error}</ThemedText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { marginLeft: 6, fontWeight: "600" },
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    minHeight: 52,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: 12 },
  error: { marginLeft: 6 },
});
