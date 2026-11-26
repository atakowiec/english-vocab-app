import type { CodegenConfig } from '@graphql-codegen/cli';

const config: CodegenConfig = {
  overwrite: true,
  schema: './src/schema.gql',
  documents: ['../english-vocab-app/**/*.{ts,tsx}', '!../english-vocab-app/**/node_modules/**'],
  generates: {
    '../english-vocab-app/graphql/gql-generated.ts': {
      plugins: ['typescript-operations', 'typescript-react-apollo'],
      config: {
        withHooks: true,
        withMutationFn: false,
        withResultType: false,
        withMutationOptionsType: false,
        apolloReactCommonImportFrom: '@apollo/client/react',
        apolloReactHooksImportFrom: '@apollo/client/react',
      },
    },
  },
};

export default config;
