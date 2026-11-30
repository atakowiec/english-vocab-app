import { AudioPlayer, createAudioPlayer, setAudioModeAsync } from "expo-audio";

/** Preference key of the "Sounds" switch in Settings (on by default). */
export const SOUNDS_PREFERENCE_KEY = "sounds-enabled";

const SOURCES = {
  correct: require("@/assets/sounds/correct.wav"),
  wrong: require("@/assets/sounds/wrong.wav"),
  levelUp: require("@/assets/sounds/levelup.wav"),
  medal: require("@/assets/sounds/medal.wav"),
} as const;

type SoundName = keyof typeof SOURCES

/** Effects stay below speech and music. */
const VOLUME = 0.7;

let enabled = true;
let configured = false;
const players = new Map<SoundName, AudioPlayer>();

/** Called by PreferencesProvider whenever the stored preference changes. */
export function setSoundsEnabled(value: boolean) {
  enabled = value;
}

/** One player per sound, created on first use and reused (rewound) afterwards. */
function player(name: SoundName): AudioPlayer {
  let existing = players.get(name);
  if (!existing) {
    existing = createAudioPlayer(SOURCES[name]);
    existing.volume = VOLUME;
    players.set(name, existing);
  }
  return existing;
}

function play(name: SoundName) {
  if (!enabled) return;
  try {
    if (!configured) {
      configured = true;
      // Short UI sounds: mix with the user's music, and stay quiet when the phone is on silent.
      setAudioModeAsync({ playsInSilentMode: false, interruptionMode: "mixWithOthers" }).catch(() => undefined);
    }
    const sound = player(name);
    sound.seekTo(0).catch(() => undefined);
    sound.play();
  } catch (error) {
    // Sounds are a nice-to-have; never let them break anything.
    console.warn(`Could not play the "${name}" sound:`, error);
  }
}

/** Every sound effect in the app goes through here, so the Settings switch turns them all off. */
export const sounds = {
  result(correct: boolean) {
    play(correct ? "correct" : "wrong");
  },
  /** Daily goal reached, level up. */
  levelUp() {
    play("levelUp");
  },
  /** Achievement unlocked, streak freeze earned. */
  medal() {
    play("medal");
  },
};
