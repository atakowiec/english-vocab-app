import { ApolloClient, ApolloLink, InMemoryCache } from "@apollo/client";
import { HttpLink } from "@apollo/client/link/http";
import { SetContextLink } from "@apollo/client/link/context";
import { ErrorLink } from "@apollo/client/link/error";
import { CombinedGraphQLErrors } from "@apollo/client/errors";
import { from, mergeMap, throwError } from "rxjs";
import { API_URL } from "@/constants/api";
import { getAccessToken, notifySessionExpired, refreshSession } from "@/utils/authSession";

/** Operations that must never trigger a token refresh (they are how you get tokens). */
const NO_REFRESH_OPERATIONS = new Set(["Login", "Register", "RefreshToken"]);

function isUnauthorized(error: unknown) {
  return (
    CombinedGraphQLErrors.is(error) && error.errors.some((graphQLError) => graphQLError.extensions?.code === "UNAUTHORIZED")
  );
}

export default function createApolloClient() {
  const httpLink = new HttpLink({
    uri: API_URL,
  });

  const authLink = new SetContextLink(async (previousContext) => {
    const token = await getAccessToken();

    return {
      headers: {
        ...(previousContext.headers ?? {}),
        Authorization: token ? `Bearer ${token}` : '',
      },
    };
  });

  // The access token lives for 1 hour. When a request is rejected because it expired, get new
  // tokens with the refresh token and retry the request once (authLink picks up the new token).
  const refreshLink = new ErrorLink(({ error, operation, forward }) => {
    if (!isUnauthorized(error)) return;
    if (NO_REFRESH_OPERATIONS.has(operation.operationName ?? "")) return;
    if (operation.getContext().retriedAfterRefresh) return;

    return from(refreshSession()).pipe(
      mergeMap((result) => {
        if (result.status !== "ok") {
          if (result.status === "expired") notifySessionExpired();
          return throwError(() => error);
        }

        operation.setContext({ retriedAfterRefresh: true });
        return forward(operation);
      }),
    );
  });

  const cache = new InMemoryCache()

  return new ApolloClient({
    link: ApolloLink.from([refreshLink, authLink, httpLink]),
    defaultOptions: {
      mutate: {
        fetchPolicy: 'no-cache',
      },
      query: {
        fetchPolicy: 'no-cache',
      }
    },
    cache
  });
}
