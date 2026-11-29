import { useEffect, useState } from "react";
import { Platform, StyleSheet, View } from "react-native";
import DateTimePicker, { DateTimePickerAndroid } from "@react-native-community/datetimepicker";
import ThemedModal from "@/components/Modal";
import ThemedButton from "@/components/theme/ThemedButton";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import { ReminderTime } from "@/utils/reminders";

type Props = {
  visible: boolean
  title: string
  value: ReminderTime
  onConfirm: (time: ReminderTime) => void
  onClose: () => void
}

function toDate({ hour, minute }: ReminderTime): Date {
  const date = new Date();
  date.setHours(hour, minute, 0, 0);
  return date;
}

function fromDate(date: Date): ReminderTime {
  return { hour: date.getHours(), minute: date.getMinutes() };
}

/** Picks a time of day: the system dialog on Android, a wheel in a modal on iOS. */
export default function TimePickerModal({ visible, title, value, onConfirm, onClose }: Props) {
  const colors = useThemeColors();
  const [draft, setDraft] = useState(() => toDate(value));

  useEffect(() => {
    if (!visible || Platform.OS !== "android") return;
    DateTimePickerAndroid.open({
      value: toDate(value),
      mode: "time",
      is24Hour: true,
      onChange: (event, date) => {
        if (event.type === "set" && date) onConfirm(fromDate(date));
        else onClose();
      },
    });
    // Opened once per `visible`; the parent remounts the picker for every edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  if (Platform.OS === "android") return null;

  return (
    <ThemedModal visible={visible} onClose={onClose} allowBackdropClose title={title}
                 actions={
                   <View style={styles.actions}>
                     <ThemedButton type="secondary" size="medium" onPress={onClose}
                                   style={[styles.button, { backgroundColor: colors.background_blue_3 }]}>
                       <ThemedText>Cancel</ThemedText>
                     </ThemedButton>
                     <ThemedButton size="medium" style={styles.button} onPress={() => onConfirm(fromDate(draft))}>
                       <ThemedText colorKey="background_blue_1" style={{ fontWeight: "600" }}>Save</ThemedText>
                     </ThemedButton>
                   </View>
                 }>
      <DateTimePicker value={draft} mode="time" display="spinner" is24Hour themeVariant="dark"
                      textColor={colors.text_primary}
                      onChange={(_, date) => date && setDraft(date)}/>
    </ThemedModal>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", gap: 10 },
  button: { flex: 1, alignItems: "center" },
});
