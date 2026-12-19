import type { ApolloServerPlugin, BaseContext, GraphQLRequestContext } from '@apollo/server';
import type { GraphQLFormattedError } from 'graphql';
import { Kind } from 'graphql';
import { graphqlDuration, graphqlRequests } from './metrics';

export type Outcome = 'ok' | 'client_error' | 'rate_limited' | 'server_error';

/** What the logger reads from the request once the response is sent (see config/logger.ts). */
export type GqlRequestInfo = {
  gqlOperation?: string;
  gqlOutcome?: Outcome;
};

const CLIENT_ERROR_CODES = new Set([
  'BAD_REQUEST',
  'BAD_USER_INPUT',
  'UNAUTHORIZED',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'GRAPHQL_PARSE_FAILED',
  'GRAPHQL_VALIDATION_FAILED',
  'PERSISTED_QUERY_NOT_FOUND',
  'OPERATION_RESOLUTION_FAILURE',
]);

/** Sorts a response's errors into an outcome; any unexpected error makes it a server error. */
export function classifyErrors(errors: readonly Pick<GraphQLFormattedError, 'extensions'>[] | undefined): Outcome {
  if (!errors?.length) return 'ok';
  let outcome: Outcome = 'client_error';
  for (const error of errors) {
    const code = typeof error.extensions?.code === 'string' ? error.extensions.code : undefined;
    const status = typeof error.extensions?.status === 'number' ? error.extensions.status : undefined;
    if (code === 'TOO_MANY_REQUESTS' || code === 'ThrottlerException' || status === 429) {
      outcome = 'rate_limited';
    } else if ((code && CLIENT_ERROR_CODES.has(code)) || (status && status >= 400 && status < 500)) {
      // stays client_error (or rate_limited)
    } else {
      return 'server_error';
    }
  }
  return outcome;
}

type Operation = NonNullable<GraphQLRequestContext<BaseContext>['operation']>;

/**
 * The label for a request: its first top-level field (e.g. saveAnswers), which the schema limits
 * to known names. The client-chosen operation name is never used, so labels can't be invented.
 */
export function operationLabel(operation: Operation | undefined): { operation: string; type: string } {
  if (!operation) return { operation: 'invalid', type: 'unknown' };
  const field = operation.selectionSet.selections.find((selection) => selection.kind === Kind.FIELD);
  return {
    operation: field && field.kind === Kind.FIELD ? field.name.value : 'unknown',
    type: operation.operation,
  };
}

/** Counts every GraphQL request and its duration, and tells the request logger what it was. */
export function graphqlMetricsPlugin(): ApolloServerPlugin<BaseContext> {
  return {
    requestDidStart() {
      const started = process.hrtime.bigint();
      return Promise.resolve({
        willSendResponse(requestContext) {
          const { operation, type } = operationLabel(requestContext.operation);
          // The errors as sent to the client (resolver errors included); parse and validation errors
          // are on the context when there is no single result.
          const body = requestContext.response.body;
          const sent = body.kind === 'single' ? body.singleResult.errors : undefined;
          const outcome = classifyErrors(sent ?? requestContext.errors);
          const seconds = Number(process.hrtime.bigint() - started) / 1e9;

          graphqlRequests.inc({ operation, type, outcome });
          graphqlDuration.observe({ operation, type }, seconds);

          const req = (requestContext.contextValue as { req?: GqlRequestInfo }).req;
          if (req) {
            req.gqlOperation = operation;
            req.gqlOutcome = outcome;
          }
          return Promise.resolve();
        },
      });
    },
  };
}
