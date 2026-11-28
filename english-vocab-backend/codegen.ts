import type { CodegenConfig } from '@graphql-codegen/cli';

/**
 * Generates typed documents for the app (Apollo Client 4). Use them with Apollo's own hooks, e.g.
 * `useLazyQuery(GetUserDataDocument)` or `useMutation(LoginDocument)` - result and variable
 * types are inferred from the document.
 */
const config: CodegenConfig = {
  overwrite: true,
  schema: './src/schema.gql',
  documents: ['../english-vocab-app/graphql/**/*.graphql'],
  generates: {
    '../english-vocab-app/graphql/gql-generated.ts': {
      plugins: ['typescript-operations', 'typed-document-node'],
      config: {
        useTypeImports: true,
      },
    },
  },
};

export default config;
