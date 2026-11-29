import { Children, Fragment, isValidElement, ReactNode } from "react";
import { StyleSheet, Switch, TouchableOpacity, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { ThemedText } from "@/components/theme/ThemedText";
import { useThemeColors } from "@/hooks/theme/useThemeColor";
import BackButton from "@/components/BackButton";
import { haptics } from "@/utils/haptics";

type IconName = keyof typeof Ionicons.glyphMap;

/** Back button and title of a pushed screen (Settings, account screens). */
export function ScreenHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <BackButton/>
      <ThemedText type="subtitle" style={{ flex: 1 }}>{title}</ThemedText>
      {right}
    </View>
  );
}

/** A titled card; its rows are separated by thin lines. */
export function SettingsSection({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const colors = useThemeColors();
  const rows = Children.toArray(children).filter(isValidElement);

  return (
    <View style={styles.section}>
      {title && (
        <ThemedText type="small" colorKey="text_secondary" style={styles.sectionTitle}>
          {title.toUpperCase()}
        </ThemedText>
      )}
      <View style={[styles.card, { backgroundColor: colors.background_blue_2 }]}>
        {rows.map((row, index) => (
          <Fragment key={row.key ?? index}>
            {index > 0 && <View style={[styles.divider, { backgroundColor: colors.background_blue_3 }]}/>}
            {row}
          </Fragment>
        ))}
      </View>
      {footer && <ThemedText type="small" colorKey="text_secondary" style={styles.footer}>{footer}</ThemedText>}
    </View>
  );
}

type RowProps = {
  icon?: IconName
  iconColor?: string
  label: string
  description?: string
  /** Text shown on the right (e.g. the current value). */
  value?: string
  right?: ReactNode
  onPress?: () => void
  destructive?: boolean
  disabled?: boolean
}

export function SettingsRow({ icon, iconColor, label, description, value, right, onPress, destructive, disabled }: RowProps) {
  const colors = useThemeColors();
  const tint = destructive ? colors.red : iconColor ?? colors.accent_blue;

  const content = (
    <View style={[styles.row, disabled && { opacity: 0.5 }]}>
      {icon && (
        <View style={[styles.iconBox, { backgroundColor: colors.background_blue_3 }]}>
          <Ionicons name={icon} size={18} color={tint}/>
        </View>
      )}
      <View style={{ flex: 1, gap: 2 }}>
        <ThemedText style={destructive ? { color: colors.red } : undefined}>{label}</ThemedText>
        {description && <ThemedText type="small" colorKey="text_secondary">{description}</ThemedText>}
      </View>
      {value && <ThemedText colorKey="text_secondary">{value}</ThemedText>}
      {right}
      {onPress && !right && <Ionicons name="chevron-forward" size={18} color={colors.text_secondary}/>}
    </View>
  );

  if (!onPress) return content;
  return (
    <TouchableOpacity activeOpacity={0.6} onPress={onPress} disabled={disabled}>
      {content}
    </TouchableOpacity>
  );
}

export function SettingsSwitchRow({ value, onValueChange, ...rest }: Omit<RowProps, "right" | "onPress" | "value"> & {
  value: boolean
  onValueChange: (value: boolean) => void
}) {
  const colors = useThemeColors();
  return (
    <SettingsRow {...rest} right={
      <Switch value={value} disabled={rest.disabled}
              onValueChange={(next) => {
                haptics.selection();
                onValueChange(next);
              }}
              trackColor={{ true: colors.accent_blue, false: colors.background_blue_3 }}
              thumbColor="#fff" ios_backgroundColor={colors.background_blue_3}/>
    }/>
  );
}

/** A row of equal buttons for picking one value (daily goal, session length, speed). */
export function SegmentedControl<T extends string | number>({ options, value, onChange, format }: {
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  format?: (value: T) => string
}) {
  const colors = useThemeColors();
  return (
    <View style={[styles.segmented, { backgroundColor: colors.background_blue_3 }]}>
      {options.map(option => {
        const selected = option === value;
        return (
          <TouchableOpacity key={String(option)} activeOpacity={0.8} style={[styles.segment, selected && { backgroundColor: colors.accent_blue }]}
                            onPress={() => {
                              haptics.selection();
                              onChange(option);
                            }}>
            <ThemedText type="defaultSemiBold" colorKey={selected ? "background_blue_1" : "text_secondary"}>
              {format ? format(option) : String(option)}
            </ThemedText>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/** A label above a segmented control, inside a settings card. */
export function SettingsPicker<T extends string | number>({ icon, label, description, ...picker }: {
  icon?: IconName
  label: string
  description?: string
} & Parameters<typeof SegmentedControl<T>>[0]) {
  return (
    <View style={styles.pickerRow}>
      <SettingsRow icon={icon} label={label} description={description}/>
      <SegmentedControl {...picker}/>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 15,
    marginBottom: 10,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    marginLeft: 15,
    letterSpacing: 1,
    fontWeight: "600",
  },
  card: {
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 5,
  },
  divider: {
    height: 1,
    marginLeft: 46,
  },
  footer: {
    marginHorizontal: 15,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 12,
    minHeight: 56,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  pickerRow: {
    paddingBottom: 12,
  },
  segmented: {
    flexDirection: "row",
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  segment: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 10,
  },
});
