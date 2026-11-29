export const JWT_ALGORITHM = 'HS256' as const;
export const ACCESS_TOKEN_TTL = '1h';
export const REFRESH_TOKEN_TTL = '28d';

/** `ver` is the user's tokenVersion when the token was issued (missing in older tokens = 0). */
export type AccessTokenPayload = { sub: number; email: string; typ: 'access'; ver?: number };
export type RefreshTokenPayload = { sub: number; typ: 'refresh'; ver?: number };
