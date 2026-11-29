import React, { ReactNode } from 'react';
import { StyleSheet, View, ViewStyle } from 'react-native';
import { useThemeColors } from '@/hooks/theme/useThemeColor';
import { ThemedText } from '@/components/theme/ThemedText';
import AnimatedModal from '@/components/ui/AnimatedModal';

export type ThemedModalProps = {
  visible: boolean;
  onClose: () => void;
  title?: string | ReactNode;
  children?: ReactNode;
  actions?: ReactNode;
  containerStyle?: ViewStyle;
  allowBackdropClose?: boolean;
};

/** A centered dialog card with an optional title and action row. */
export default function ThemedModal({
  visible,
  onClose,
  title,
  children,
  actions,
  allowBackdropClose = false,
  containerStyle,
}: ThemedModalProps) {
  const colors = useThemeColors();

  return (
    <AnimatedModal visible={visible} onClose={onClose} closeOnBackdrop={allowBackdropClose}>
      <View style={[styles.modal, { backgroundColor: colors.background_blue_2 }, containerStyle]}>
        {title ? (
          typeof title === 'string' ? (
            <ThemedText type="subtitle" style={styles.title}>
              {title}
            </ThemedText>
          ) : (
            <View style={styles.titleWrapper}>{title}</View>
          )
        ) : null}

        <View>
          {children}
        </View>

        {actions ? <View style={styles.actions}>{actions}</View> : null}
      </View>
    </AnimatedModal>
  );
}

const styles = StyleSheet.create({
  modal: { padding: 20, borderRadius: 16 },
  title: { marginBottom: 12 },
  titleWrapper: { marginBottom: 12 },
  actions: { marginTop: 16 },
});
