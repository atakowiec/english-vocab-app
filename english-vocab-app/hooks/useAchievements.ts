import { useCallback, useState } from "react";
import { useApolloClient } from "@apollo/client/react";
import { useFocusEffect } from "expo-router";
import { AchievementsDocument, AchievementsQuery } from "@/graphql/gql-generated";

export type AchievementsData = AchievementsQuery["achievements"]

/** The user's achievements, loaded again each time the screen comes into view. */
export function useAchievements(): { data: AchievementsData | null; error: boolean; reload: () => void } {
  const client = useApolloClient();
  const [data, setData] = useState<AchievementsData | null>(null);
  const [error, setError] = useState(false);

  const reload = useCallback(() => {
    client.query({ query: AchievementsDocument, fetchPolicy: "network-only" })
      .then(result => {
        if (result.data) {
          setData(result.data.achievements);
          setError(false);
        }
      })
      .catch(loadError => {
        console.warn("Could not load achievements:", loadError);
        setError(true);
      });
  }, [client]);

  useFocusEffect(reload);
  return { data, error, reload };
}
