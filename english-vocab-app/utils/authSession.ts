import AsyncStorage from "@react-native-async-storage/async-storage";
import { print } from "graphql";
import { RefreshTokenDocument, RefreshTokenMutation } from "@/graphql/gql-generated";
import { getToken, removeToken, saveToken } from "@/utils/tokenStorage";
import { API_URL } from "@/constants/api";

export const ACCESS_TOKEN_KEY = "access_token";

export type Session = RefreshTokenMutation["refreshToken"];
export type RefreshResult =
  | { status: "ok"; session: Session }
  // The server rejected the refresh token: the user has to log in again.
  | { status: "expired" }
  // Network/server problem: keep the stored tokens and try again later.
  | { status: "unavailable" };

let inFlight: Promise<RefreshResult> | null = null;
let onSessionExpired: (() => void) | null = null;

/** Called (by AuthContext) when a refresh fails because the session is no longer valid. */
export function setSessionExpiredHandler(handler: (() => void) | null) {
  onSessionExpired = handler;
}

export function notifySessionExpired() {
  onSessionExpired?.();
}

export async function storeSession(session: { accessToken: string; refreshToken: string }) {
  await AsyncStorage.setItem(ACCESS_TOKEN_KEY, session.accessToken);
  await saveToken(session.refreshToken);
}

export async function clearSession() {
  await AsyncStorage.removeItem(ACCESS_TOKEN_KEY);
  await removeToken();
}

export function getAccessToken() {
  return AsyncStorage.getItem(ACCESS_TOKEN_KEY);
}

/**
 * Exchanges the stored refresh token for new tokens. Concurrent callers share one request, so
 * several queries failing at once trigger a single refresh. Uses fetch directly (not the Apollo
 * client) so it can never loop through the link that calls it.
 */
export function refreshSession(): Promise<RefreshResult> {
  inFlight ??= doRefresh().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function doRefresh(): Promise<RefreshResult> {
  const refreshToken = await getToken();
  if (!refreshToken) return { status: "expired" };

  let body: { data?: Partial<RefreshTokenMutation> | null; errors?: { extensions?: { code?: string } }[] };
  try {
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ query: print(RefreshTokenDocument), variables: { refreshToken } }),
    });
    body = await response.json();
  } catch (error) {
    console.warn("Could not refresh the session (network error):", error);
    return { status: "unavailable" };
  }

  const session = body?.data?.refreshToken;
  if (session?.accessToken && session.refreshToken && session.user) {
    await storeSession(session);
    return { status: "ok", session };
  }

  if (body?.errors?.some((error) => error?.extensions?.code === "UNAUTHORIZED")) {
    await clearSession();
    return { status: "expired" };
  }

  // e.g. TOO_MANY_REQUESTS or a server error - don't log the user out for that.
  return { status: "unavailable" };
}
