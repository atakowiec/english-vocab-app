// Single source of truth for the routes the app redirects to.
// "/(app)" alone is not a screen (the group has no index), so always use the full path.
export const HOME_ROUTE = "/(app)/tabs" as const;
export const LOGIN_ROUTE = "/(auth)/login" as const;
