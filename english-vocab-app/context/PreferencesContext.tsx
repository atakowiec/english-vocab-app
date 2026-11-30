import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { HAPTICS_PREFERENCE_KEY, setHapticsEnabled } from "@/utils/haptics";
import { setSoundsEnabled, SOUNDS_PREFERENCE_KEY } from "@/utils/sounds";
import { setSpeechSettings, SPEECH_RATE_PREFERENCE_KEY, toSpeechRate, VOICE_PREFERENCE_KEY } from "@/utils/speech";

type Preferences = { [key: string]: unknown };

type PreferencesContextType = {
  /** False until the stored preferences have been read from AsyncStorage. */
  loaded: boolean;
  getPreference: <T>(key: string, defaultValue?: T) => T;
  setPreference: (key: string, value: any) => void;
  removePreference: (key: string) => void;
};

const STORAGE_KEY = "preferences";

const PreferencesContext = createContext<PreferencesContextType | null>(null);

function persist(preferences: Preferences) {
  AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(preferences))
    .catch(console.error);
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences>({});
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(STORAGE_KEY)
      .then((item) => {
        // Keep anything that was set before loading finished.
        setPreferences((current) => ({ ...(item ? JSON.parse(item) : {}), ...current }));
      })
      .catch(console.error)
      .finally(() => setLoaded(true));
  }, []);

  // Save the *updated* object: saving `preferences` from the closure would always write the
  // previous state, so the last change was never stored.
  const setPreference = useCallback((key: string, value: any) => {
    setPreferences((prev) => {
      const next = { ...prev, [key]: value };
      persist(next);
      return next;
    });
  }, []);

  const removePreference = useCallback((key: string) => {
    setPreferences((prev) => {
      const { [key]: _, ...rest } = prev;
      persist(rest);
      return rest;
    });
  }, []);

  // Haptics, sounds and speech are triggered outside React (in callbacks), so their settings are mirrored
  // into the helpers.
  useEffect(() => {
    setHapticsEnabled(preferences[HAPTICS_PREFERENCE_KEY] !== false);
    setSoundsEnabled(preferences[SOUNDS_PREFERENCE_KEY] !== false);
    const voice = preferences[VOICE_PREFERENCE_KEY];
    setSpeechSettings({
      voice: typeof voice === "string" ? voice : null,
      rate: toSpeechRate(preferences[SPEECH_RATE_PREFERENCE_KEY]),
    });
  }, [preferences]);

  function getPreference<T>(key: string, defaultValue?: T): T {
    // `in` instead of `||`, so stored false, 0 or "" are returned as they are.
    return (key in preferences ? preferences[key] : defaultValue) as T;
  }

  return <PreferencesContext.Provider value={{
    loaded,
    removePreference,
    setPreference,
    getPreference
  }}>
    {children}
  </PreferencesContext.Provider>
}

export function usePreferences(): PreferencesContextType {
  const context = useContext(PreferencesContext) as PreferencesContextType
  if (!context) {
    throw new Error("usePreferences must be used within a PreferencesProvider")
  }

  return context;
}
