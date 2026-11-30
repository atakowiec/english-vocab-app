import Ionicons from "@expo/vector-icons/Ionicons";
import { AchievementFieldsFragment } from "@/graphql/gql-generated";

export type Achievement = AchievementFieldsFragment

export type MedalColors = { main: string; light: string; dark: string }

/** Bronze … Diamond (tier 1–5), then special achievements. */
const TIER_COLORS: MedalColors[] = [
  { main: "#D08A4B", light: "#F5C08E", dark: "#7A4A1C" },
  { main: "#C3CBD6", light: "#F4F7FA", dark: "#6B7684" },
  { main: "#F2C94C", light: "#FFEA9E", dark: "#9A7413" },
  { main: "#5ED6C8", light: "#C2F5EE", dark: "#23786E" },
  { main: "#B98CFF", light: "#E6D7FF", dark: "#5B32B0" },
];
const SPECIAL_COLORS: MedalColors = { main: "#FF7EB3", light: "#FFD0E3", dark: "#A3245A" };

export function medalColors(tier: number | null | undefined): MedalColors {
  return tier ? TIER_COLORS[Math.min(Math.max(tier, 1), 5) - 1] : SPECIAL_COLORS;
}

type IconName = keyof typeof Ionicons.glyphMap

/** The server names the icon; fall back to a star if this app version doesn't know it. */
export function achievementIcon(name: string): IconName {
  return name in Ionicons.glyphMap ? name as IconName : "star";
}

export type Track = { id: string; name: string; tiers: Achievement[] }

/** Track tiers grouped per track (in server order), and the special achievements. */
export function groupAchievements(list: Achievement[]): { tracks: Track[]; specials: Achievement[] } {
  const tracks = new Map<string, Track>();
  const specials: Achievement[] = [];
  for (const item of list) {
    if (!item.trackId) {
      specials.push(item);
      continue;
    }
    const track = tracks.get(item.trackId) ?? { id: item.trackId, name: item.trackName ?? "", tiers: [] };
    track.tiers.push(item);
    tracks.set(item.trackId, track);
  }
  return { tracks: [...tracks.values()], specials };
}
