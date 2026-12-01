import React from 'react';
import { ThemedSafeAreaView } from "@/components/theme/ThemedSafeAreaView";
import { Slot } from "expo-router";
import AppContextProvider from "@/context/AppContext";

// Shown instead of a signed-in screen that crashes; the app's providers above it keep working.
export { default as ErrorBoundary } from "@/components/ErrorScreen";


export default function TabLayout() {
  return (
    <AppContextProvider>
      <ThemedSafeAreaView style={{ flex: 1 }}>
        <Slot/>
      </ThemedSafeAreaView>
    </AppContextProvider>
  );
}