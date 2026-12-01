import { ASTVisitor, GraphQLError, Kind, SelectionSetNode, ValidationContext } from 'graphql';

/**
 * Top-level fields one operation may select. The app uses one or two; without a limit a single
 * request could repeat an expensive field thousands of times under different aliases.
 */
export const MAX_ROOT_FIELDS = 15;

/** Fields directly in a selection set, counting those in inline fragments and fragment spreads. */
function countFields(selectionSet: SelectionSetNode, context: ValidationContext, visited: Set<string>): number {
  let count = 0;
  for (const selection of selectionSet.selections) {
    if (selection.kind === Kind.FIELD) {
      count++;
    } else if (selection.kind === Kind.INLINE_FRAGMENT) {
      count += countFields(selection.selectionSet, context, visited);
    } else {
      const name = selection.name.value;
      // A fragment used twice still selects its fields twice; only guard against cycles.
      if (visited.has(name)) continue;
      const fragment = context.getFragment(name);
      if (!fragment) continue;
      visited.add(name);
      count += countFields(fragment.selectionSet, context, visited);
      visited.delete(name);
    }
  }
  return count;
}

/** GraphQL validation rule: an operation may select at most `max` top-level fields (aliases included). */
export function maxRootFields(max: number = MAX_ROOT_FIELDS) {
  return (context: ValidationContext): ASTVisitor => ({
    OperationDefinition(node) {
      const count = countFields(node.selectionSet, context, new Set());
      if (count > max) {
        context.reportError(
          new GraphQLError(`Too many fields in one request: ${count} (at most ${max})`, { nodes: [node] }),
        );
      }
    },
  });
}
