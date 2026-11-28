export const JWT_ALGORITHM = 'HS256' as const;
export const ACCESS_TOKEN_TTL = '1h';
export const REFRESH_TOKEN_TTL = '28d';

export type AccessTokenPayload = { sub: number; email: string; typ: 'access' };
export type RefreshTokenPayload = { sub: number; typ: 'refresh' };
