import { ReactNode } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { ThemedView } from "@/components/theme/ThemedView";
import { ThemedText } from "@/components/theme/ThemedText";
import ThemedButton from "@/components/theme/ThemedButton";
import { ScreenHeader } from "@/components/settings/SettingsUI";
import { useThemeColors } from "@/hooks/theme/useThemeColor";

type Props = {
  title: string
  description?: string
  children: ReactNode
  submitLabel: string
  onSubmit: () => void
  submitting: boolean
  disabled?: boolean
  /** A red submit button (deleting the account). */
  destructive?: boolean
  error?: string
  footer?: ReactNode
}

/** Layout of the account screens: header, short explanation, fields and one submit button. */
export default function FormScreen({ title, description, children, submitLabel, onSubmit, submitting, disabled, destructive, error, footer }: Props) {
  const colors = useThemeColors();
  const inactive = submitting || disabled;

  return (
    <ThemedView style={styles.screen}>
      <ScreenHeader title={title}/>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          {description ? <ThemedText colorKey="text_secondary">{description}</ThemedText> : null}
          <View style={styles.fields}>{children}</View>
          {error ? <ThemedText type="small" style={{ color: colors.red, marginLeft: 6 }}>{error}</ThemedText> : null}
          <ThemedButton onPress={onSubmit} disabled={inactive}
                        style={[styles.submit, destructive && { backgroundColor: colors.red }, inactive && { opacity: 0.5 }]}>
            {submitting
              ? <ActivityIndicator color={destructive ? colors.text_primary : colors.background_blue_1}/>
              : <ThemedText colorKey={destructive ? "text_primary" : "background_blue_1"} style={{ fontWeight: "600" }}>{submitLabel}</ThemedText>}
          </ThemedButton>
          {footer}
        </ScrollView>
      </KeyboardAvoidingView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 10 },
  content: { gap: 20, paddingTop: 10, paddingBottom: 40 },
  fields: { gap: 16 },
  submit: { alignItems: "center", justifyContent: "center", minHeight: 54 },
});
