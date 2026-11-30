import { ReactNode } from "react";
import { ThemedView } from "@/components/theme/ThemedView";
import { ScrollView, ScrollViewProps, StyleSheet, View } from "react-native";

type Props = {
  children: ReactNode;
} & ScrollViewProps;

/**
 * Room under the content for the floating tab bar (about 95 px with its margin) plus some air,
 * so the last card can be scrolled fully above it.
 */
const TAB_BAR_SPACE = 120;

/** Scrollable page of a tab, padded so nothing ends up under the tab bar. */
export default function AppContainer({ children, refreshControl, contentContainerStyle }: Props) {
  return (
    <ThemedView style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={[styles.content, contentContainerStyle]}
                  refreshControl={refreshControl}
                  showsVerticalScrollIndicator={false}>
        <View style={styles.container}>
          {children}
        </View>
      </ScrollView>
    </ThemedView>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: TAB_BAR_SPACE,
  },
  container: {
    padding: 10,
  }
})
