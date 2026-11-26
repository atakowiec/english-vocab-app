import { gql } from '@apollo/client';
import * as ApolloReactCommon from '@apollo/client/react';
import * as ApolloReactHooks from '@apollo/client/react';
const defaultOptions = {} as const;
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type GivenAnswerInput = {
  answer?: string | null | undefined;
  correct?: boolean | null | undefined;
  date?: unknown;
  learnMode?: string | null | undefined;
  prompt?: string | null | undefined;
  questionIndex?: number | null | undefined;
  sessionId?: string | null | undefined;
  word_id: number;
};

export type RefreshTokenQueryVariables = Exact<{
  refreshToken: string;
}>;


export type RefreshTokenQuery = { refreshToken: { accessToken: string, refreshToken: string, user: { id: number, name: string, email: string } } };

export type RegisterMutationVariables = Exact<{
  email: string;
  name: string;
  password: string;
}>;


export type RegisterMutation = { register: boolean };

export type LoginMutationVariables = Exact<{
  email: string;
  password: string;
}>;


export type LoginMutation = { login: { accessToken: string, refreshToken: string, user: { email: string, name: string, id: number } } };

export type GetUserDataQueryVariables = Exact<{ [key: string]: never; }>;


export type GetUserDataQuery = { getUserData: { lastPlayedMode: string | null, streak: number, expData: { level: number, currentExp: number, requiredExp: number }, learningStats: { learnedThisYear: number, learnedThisMonth: number, learnedThisWeek: number, learnedToday: number }, speedModeProgress: { streak: number, correctAnswers: number, allAnswers: number } } };

export type SaveAnswersMutationVariables = Exact<{
  input: Array<GivenAnswerInput> | GivenAnswerInput;
}>;


export type SaveAnswersMutation = { saveAnswers: boolean };

export type GetNextWordsQueryVariables = Exact<{
  mode: string;
}>;


export type GetNextWordsQuery = { getNextWords: Array<{ similarEnWords: Array<string>, similarPlWords: Array<string>, word: { id: number, definition_en: string | null, word_en: string, word_pl: string, examples: Array<string>, type: string | null, base_word_en: string | null, other_forms: Array<string>, tags: Array<string> }, wordLearnStatus: { allAnswers: number, correctAnswers: number, incorrectAnswers: number } }> };

export type WordOfTheDayQueryVariables = Exact<{ [key: string]: never; }>;


export type WordOfTheDayQuery = { wordOfTheDay: { word_en: string, word_pl: string, type: string | null, definition_en: string | null, examples: Array<string> } };

export type ReportWordMutationVariables = Exact<{
  wordId: number;
  reason: string;
}>;


export type ReportWordMutation = { saveWordReport: boolean };


export const RefreshTokenDocument = gql`
    query RefreshToken($refreshToken: String!) {
  refreshToken(refreshToken: $refreshToken) {
    accessToken
    refreshToken
    user {
      id
      name
      email
    }
  }
}
    `;

/**
 * __useRefreshTokenQuery__
 *
 * To run a query within a React component, call `useRefreshTokenQuery` and pass it any options that fit your needs.
 * When your component renders, `useRefreshTokenQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useRefreshTokenQuery({
 *   variables: {
 *      refreshToken: // value for 'refreshToken'
 *   },
 * });
 */
export function useRefreshTokenQuery(baseOptions: ApolloReactHooks.QueryHookOptions<RefreshTokenQuery, RefreshTokenQueryVariables> & ({ variables: RefreshTokenQueryVariables; skip?: boolean; } | { skip: boolean; }) ) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useQuery<RefreshTokenQuery, RefreshTokenQueryVariables>(RefreshTokenDocument, options);
      }
export function useRefreshTokenLazyQuery(baseOptions?: ApolloReactHooks.LazyQueryHookOptions<RefreshTokenQuery, RefreshTokenQueryVariables>) {
          const options = {...defaultOptions, ...baseOptions}
          return ApolloReactHooks.useLazyQuery<RefreshTokenQuery, RefreshTokenQueryVariables>(RefreshTokenDocument, options);
        }
export const RegisterDocument = gql`
    mutation Register($email: String!, $name: String!, $password: String!) {
  register(input: {email: $email, name: $name, password: $password})
}
    `;

/**
 * __useRegisterMutation__
 *
 * To run a mutation, you first call `useRegisterMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useRegisterMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [registerMutation, { data, loading, error }] = useRegisterMutation({
 *   variables: {
 *      email: // value for 'email'
 *      name: // value for 'name'
 *      password: // value for 'password'
 *   },
 * });
 */
export function useRegisterMutation(baseOptions?: ApolloReactHooks.MutationHookOptions<RegisterMutation, RegisterMutationVariables>) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useMutation<RegisterMutation, RegisterMutationVariables>(RegisterDocument, options);
      }
export type RegisterMutationHookResult = ReturnType<typeof useRegisterMutation>;
export const LoginDocument = gql`
    mutation Login($email: String!, $password: String!) {
  login(input: {email: $email, password: $password}) {
    user {
      email
      name
      id
    }
    accessToken
    refreshToken
  }
}
    `;

/**
 * __useLoginMutation__
 *
 * To run a mutation, you first call `useLoginMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useLoginMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [loginMutation, { data, loading, error }] = useLoginMutation({
 *   variables: {
 *      email: // value for 'email'
 *      password: // value for 'password'
 *   },
 * });
 */
export function useLoginMutation(baseOptions?: ApolloReactHooks.MutationHookOptions<LoginMutation, LoginMutationVariables>) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useMutation<LoginMutation, LoginMutationVariables>(LoginDocument, options);
      }
export type LoginMutationHookResult = ReturnType<typeof useLoginMutation>;
export const GetUserDataDocument = gql`
    query GetUserData {
  getUserData {
    expData {
      level
      currentExp
      requiredExp
    }
    lastPlayedMode
    learningStats {
      learnedThisYear
      learnedThisMonth
      learnedThisWeek
      learnedToday
    }
    streak
    speedModeProgress {
      streak
      correctAnswers
      allAnswers
    }
  }
}
    `;

/**
 * __useGetUserDataQuery__
 *
 * To run a query within a React component, call `useGetUserDataQuery` and pass it any options that fit your needs.
 * When your component renders, `useGetUserDataQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useGetUserDataQuery({
 *   variables: {
 *   },
 * });
 */
export function useGetUserDataQuery(baseOptions?: ApolloReactHooks.QueryHookOptions<GetUserDataQuery, GetUserDataQueryVariables>) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useQuery<GetUserDataQuery, GetUserDataQueryVariables>(GetUserDataDocument, options);
      }
export function useGetUserDataLazyQuery(baseOptions?: ApolloReactHooks.LazyQueryHookOptions<GetUserDataQuery, GetUserDataQueryVariables>) {
          const options = {...defaultOptions, ...baseOptions}
          return ApolloReactHooks.useLazyQuery<GetUserDataQuery, GetUserDataQueryVariables>(GetUserDataDocument, options);
        }
export const SaveAnswersDocument = gql`
    mutation saveAnswers($input: [GivenAnswerInput!]!) {
  saveAnswers(input: $input)
}
    `;

/**
 * __useSaveAnswersMutation__
 *
 * To run a mutation, you first call `useSaveAnswersMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useSaveAnswersMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [saveAnswersMutation, { data, loading, error }] = useSaveAnswersMutation({
 *   variables: {
 *      input: // value for 'input'
 *   },
 * });
 */
export function useSaveAnswersMutation(baseOptions?: ApolloReactHooks.MutationHookOptions<SaveAnswersMutation, SaveAnswersMutationVariables>) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useMutation<SaveAnswersMutation, SaveAnswersMutationVariables>(SaveAnswersDocument, options);
      }
export type SaveAnswersMutationHookResult = ReturnType<typeof useSaveAnswersMutation>;
export const GetNextWordsDocument = gql`
    query getNextWords($mode: String!) {
  getNextWords(mode: $mode) {
    word {
      id
      definition_en
      word_en
      word_pl
      examples
      type
      base_word_en
      other_forms
      tags
    }
    similarEnWords
    similarPlWords
    wordLearnStatus {
      allAnswers
      correctAnswers
      incorrectAnswers
    }
  }
}
    `;

/**
 * __useGetNextWordsQuery__
 *
 * To run a query within a React component, call `useGetNextWordsQuery` and pass it any options that fit your needs.
 * When your component renders, `useGetNextWordsQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useGetNextWordsQuery({
 *   variables: {
 *      mode: // value for 'mode'
 *   },
 * });
 */
export function useGetNextWordsQuery(baseOptions: ApolloReactHooks.QueryHookOptions<GetNextWordsQuery, GetNextWordsQueryVariables> & ({ variables: GetNextWordsQueryVariables; skip?: boolean; } | { skip: boolean; }) ) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useQuery<GetNextWordsQuery, GetNextWordsQueryVariables>(GetNextWordsDocument, options);
      }
export function useGetNextWordsLazyQuery(baseOptions?: ApolloReactHooks.LazyQueryHookOptions<GetNextWordsQuery, GetNextWordsQueryVariables>) {
          const options = {...defaultOptions, ...baseOptions}
          return ApolloReactHooks.useLazyQuery<GetNextWordsQuery, GetNextWordsQueryVariables>(GetNextWordsDocument, options);
        }
export const WordOfTheDayDocument = gql`
    query wordOfTheDay {
  wordOfTheDay {
    word_en
    word_pl
    type
    definition_en
    examples
  }
}
    `;

/**
 * __useWordOfTheDayQuery__
 *
 * To run a query within a React component, call `useWordOfTheDayQuery` and pass it any options that fit your needs.
 * When your component renders, `useWordOfTheDayQuery` returns an object from Apollo Client that contains loading, error, and data properties
 * you can use to render your UI.
 *
 * @param baseOptions options that will be passed into the query, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options;
 *
 * @example
 * const { data, loading, error } = useWordOfTheDayQuery({
 *   variables: {
 *   },
 * });
 */
export function useWordOfTheDayQuery(baseOptions?: ApolloReactHooks.QueryHookOptions<WordOfTheDayQuery, WordOfTheDayQueryVariables>) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useQuery<WordOfTheDayQuery, WordOfTheDayQueryVariables>(WordOfTheDayDocument, options);
      }
export function useWordOfTheDayLazyQuery(baseOptions?: ApolloReactHooks.LazyQueryHookOptions<WordOfTheDayQuery, WordOfTheDayQueryVariables>) {
          const options = {...defaultOptions, ...baseOptions}
          return ApolloReactHooks.useLazyQuery<WordOfTheDayQuery, WordOfTheDayQueryVariables>(WordOfTheDayDocument, options);
        }
export const ReportWordDocument = gql`
    mutation reportWord($wordId: Float!, $reason: String!) {
  saveWordReport(wordId: $wordId, reason: $reason)
}
    `;

/**
 * __useReportWordMutation__
 *
 * To run a mutation, you first call `useReportWordMutation` within a React component and pass it any options that fit your needs.
 * When your component renders, `useReportWordMutation` returns a tuple that includes:
 * - A mutate function that you can call at any time to execute the mutation
 * - An object with fields that represent the current status of the mutation's execution
 *
 * @param baseOptions options that will be passed into the mutation, supported options are listed on: https://www.apollographql.com/docs/react/api/react-hooks/#options-2;
 *
 * @example
 * const [reportWordMutation, { data, loading, error }] = useReportWordMutation({
 *   variables: {
 *      wordId: // value for 'wordId'
 *      reason: // value for 'reason'
 *   },
 * });
 */
export function useReportWordMutation(baseOptions?: ApolloReactHooks.MutationHookOptions<ReportWordMutation, ReportWordMutationVariables>) {
        const options = {...defaultOptions, ...baseOptions}
        return ApolloReactHooks.useMutation<ReportWordMutation, ReportWordMutationVariables>(ReportWordDocument, options);
      }
export type ReportWordMutationHookResult = ReturnType<typeof useReportWordMutation>;