import { useCallback, useState } from "react";
import { useApolloClient } from "@apollo/client/react";
import { useFocusEffect } from "expo-router";
import { ActivityCalendarDocument, ActivityCalendarQuery } from "@/graphql/gql-generated";

export type ActivityDay = ActivityCalendarQuery["activityCalendar"]["days"][number]

/** The last 7 days of activity (enough for the current week), by "YYYY-MM-DD". */
export function useWeekActivity(): { days: Map<string, ActivityDay>; reload: () => void } {
  const client = useApolloClient();
  const [days, setDays] = useState<Map<string, ActivityDay>>(new Map());

  const reload = useCallback(() => {
    client.query({ query: ActivityCalendarDocument, variables: { days: 7 }, fetchPolicy: "network-only" })
      .then(result => {
        if (result.data) setDays(new Map(result.data.activityCalendar.days.map(day => [day.day, day])));
      })
      .catch(error => console.warn("Could not load this week's activity:", error));
  }, [client]);

  useFocusEffect(reload);
  return { days, reload };
}
