import * as Speech from "expo-speech";

export const VOICE_PREFERENCE_KEY = "speech-voice";
export const SPEECH_RATE_PREFERENCE_KEY = "speech-rate";
export const SPEECH_AUTOPLAY_PREFERENCE_KEY = "speech-autoplay";

export const SPEECH_RATES = ["slow", "normal", "fast"] as const;
export type SpeechRate = typeof SPEECH_RATES[number];
const RATE_VALUE: Record<SpeechRate, number> = { slow: 0.75, normal: 0.95, fast: 1.15 };

export function toSpeechRate(value: unknown): SpeechRate {
  return SPEECH_RATES.includes(value as SpeechRate) ? value as SpeechRate : "normal";
}

export type VoiceOption = {
  id: string
  /** e.g. "Ava", or "Voice 3" for Android voices that only have a code. */
  name: string
  /** e.g. "American English". */
  accent: string
  /** "Premium", "Enhanced", "HD" (Android online voice) or null for a standard voice. */
  quality: string | null
  /** Higher sounds more natural; used for sorting and to pick the default voice. */
  score: number
}

const ACCENTS: Record<string, string> = {
  US: "American English",
  GB: "British English",
  AU: "Australian English",
  IE: "Irish English",
  CA: "Canadian English",
  IN: "Indian English",
  NZ: "New Zealand English",
  ZA: "South African English",
};

// iOS novelty voices (Bubbles, Zarvox, …) and the robotic Eloquence voices are not useful for learning.
const NOVELTY = /speech\.synthesis\.voice\.|\.eloquence\./i;

function toOption(voice: Speech.Voice, index: number): VoiceOption | null {
  const language = voice.language.replace("_", "-");
  if (!/^en(-|$)/i.test(language) || NOVELTY.test(voice.identifier)) return null;

  const region = language.split("-")[1]?.toUpperCase() ?? "";
  const id = voice.identifier.toLowerCase();
  const premium = id.includes("premium");
  const enhanced = !premium && (voice.quality === Speech.VoiceQuality.Enhanced || id.includes("enhanced"));
  // Android (Google TTS) voices are codes like "en-us-x-iol-network": the online ones sound much better.
  const androidCode = /^[a-z]{2}-[a-z]{2}-x-/.test(id);
  const online = androidCode && id.endsWith("network");

  const quality = premium ? "Premium" : enhanced ? "Enhanced" : online ? "HD" : null;
  const regionScore = region === "US" ? 3 : region === "GB" ? 2 : 1;
  const score = (premium ? 300 : enhanced ? 200 : online ? 150 : 100) + regionScore * 10;

  return {
    id: voice.identifier,
    name: androidCode ? `Voice ${voice.identifier.split("-x-")[1]?.slice(0, 3).toUpperCase() ?? index + 1}` : voice.name,
    accent: ACCENTS[region] ?? "English",
    quality,
    score,
  };
}

let voicesPromise: Promise<VoiceOption[]> | null = null;

/** English voices installed on the phone, most natural first. */
export function getEnglishVoices(): Promise<VoiceOption[]> {
  voicesPromise ??= Speech.getAvailableVoicesAsync()
    .then(voices => {
      const byId = new Map<string, VoiceOption>();
      voices.forEach((voice, index) => {
        const option = toOption(voice, index);
        if (option && !byId.has(option.id)) byId.set(option.id, option);
      });
      return [...byId.values()]
        .sort((a, b) => b.score - a.score || a.accent.localeCompare(b.accent) || a.name.localeCompare(b.name));
    })
    .catch(() => {
      voicesPromise = null;
      return [];
    });
  return voicesPromise;
}

let settings: { voice: string | null; rate: SpeechRate } = { voice: null, rate: "normal" };

/** Called by PreferencesProvider whenever the stored preferences change. */
export function setSpeechSettings(next: { voice: string | null; rate: SpeechRate }) {
  settings = next;
}

/** The chosen voice if it is still installed, otherwise the most natural one. */
async function resolveVoice(): Promise<string | undefined> {
  const voices = await getEnglishVoices();
  return (voices.find(voice => voice.id === settings.voice) ?? voices[0])?.id;
}

type SpeakOptions = { voice?: string; onStart?: () => void; onDone?: () => void }

/** Reads English text aloud; a new call stops the one before. */
export async function speak(text: string, options: SpeakOptions = {}) {
  const clean = text.trim();
  if (!clean) {
    options.onDone?.();
    return;
  }

  await Speech.stop();
  const voice = options.voice ?? await resolveVoice();
  Speech.speak(clean, {
    language: "en-US",
    voice,
    rate: RATE_VALUE[settings.rate],
    pitch: 1,
    onStart: options.onStart,
    onDone: options.onDone,
    onStopped: options.onDone,
    onError: options.onDone,
  });
}

export function stopSpeaking() {
  void Speech.stop();
}

/**
 * The English word to read aloud: entries like "abandon sth" or "take (sth) off" are
 * read without the dictionary placeholders.
 */
export function speakableWord(word: string): string {
  return word
    .replace(/\((?:sb|sth|smb|someone|something)\)/gi, " ")
    .replace(/\b(?:sb|sth|smb)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}
