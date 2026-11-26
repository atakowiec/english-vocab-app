import { ApolloClient, InMemoryCache } from "@apollo/client";
import { HttpLink } from "@apollo/client/link/http";
import { SetContextLink } from "@apollo/client/link/context";
import AsyncStorage from "@react-native-async-storage/async-storage";

export default function createApolloClient() {
  const httpLink = new HttpLink({
    uri: 'http://192.168.0.32:3000/graphql',
  });

  const authLink = new SetContextLink(async (previousContext) => {
    const token = await AsyncStorage.getItem('access_token');

    return {
      headers: {
        ...(previousContext.headers ?? {}),
        Authorization: token ? `Bearer ${token}` : '',
      },
    };
  });

  const cache = new InMemoryCache()

  return new ApolloClient({
    link: authLink.concat(httpLink),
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
