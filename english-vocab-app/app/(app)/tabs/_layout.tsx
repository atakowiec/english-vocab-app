import React from 'react';
import AppTabBar from "@/components/ui/AppTabBar";
import TopTabs from "expo-router/js-top-tabs";

export default function TabLayout() {
  return (
    <TopTabs tabBar={(props) => <AppTabBar {...props} />} screenOptions={{
      swipeEnabled: true,
    }}>
      <TopTabs.Screen name="index" options={{ title: "Home" }}/>
      <TopTabs.Screen name="mode-selector" options={{ title: "Mode" }}/>
      <TopTabs.Screen name="words" options={{ title: "Words" }}/>
      <TopTabs.Screen name="profile" options={{ title: "Profile" }}/>
    </TopTabs>
  );
}
