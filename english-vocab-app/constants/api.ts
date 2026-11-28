// The backend's GraphQL endpoint, from EXPO_PUBLIC_API_URL (set it in .env.local, see .env.example).
// On a phone, use your computer's LAN IP, e.g. http://192.168.0.32:3000/graphql - "localhost" would be the phone itself.
const DEFAULT_API_URL = "http://localhost:3000/graphql";

export const API_URL = process.env.EXPO_PUBLIC_API_URL || DEFAULT_API_URL;

if (!process.env.EXPO_PUBLIC_API_URL) {
  console.warn(`EXPO_PUBLIC_API_URL is not set, using ${DEFAULT_API_URL}. Set it in english-vocab-app/.env.local.`);
}
