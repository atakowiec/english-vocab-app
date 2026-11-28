import { CombinedGraphQLErrors } from "@apollo/client/errors";

const UNEXPECTED = "Unexpected error occurred. Please try again later.";

/**
 * Turns a failed login/register request into the `{ field: message }` object the forms display.
 * The server sends field errors as an object in `extensions.errors`; anything else (rate limits,
 * network errors, server errors) becomes a `general` message.
 */
export function toFormErrors<T extends { general?: string }>(error: unknown): T {
  if (!CombinedGraphQLErrors.is(error)) return { general: UNEXPECTED } as T;

  const first = error.errors[0];
  if (first?.extensions?.code === "TOO_MANY_REQUESTS") {
    return { general: "Too many attempts. Please wait a moment and try again." } as T;
  }

  const fieldErrors = first?.extensions?.errors;
  if (fieldErrors && typeof fieldErrors === "object" && Object.keys(fieldErrors).length > 0) {
    return fieldErrors as T;
  }

  return { general: UNEXPECTED } as T;
}
