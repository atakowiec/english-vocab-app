import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useApolloClient } from "@apollo/client/react";
import { useOnline } from "@/hooks/useOnline";
import { flushOutbox } from "@/utils/answerOutbox";

/** While something is still waiting although the device is online (e.g. a rate limit), try again after this. */
const RETRY_MS = 30_000;

/**
 * Sends saved answers when the app starts, when the connection comes back and when the app
 * returns to the foreground. `onSynced` runs after something was sent and when the connection
 * comes back (to refresh the progress on screen).
 * Mounted once, for signed-in users.
 */
export function useOutboxSync(onSynced: () => void) {
  const client = useApolloClient();
  const online = useOnline();
  const onSyncedRef = useRef(onSynced);
  useEffect(() => {
    onSyncedRef.current = onSynced;
  }, [onSynced]);

  // Coming back online: the progress on screen may be from before the connection dropped.
  const wasOffline = useRef(false);
  useEffect(() => {
    if (!online) {
      wasOffline.current = true;
      return;
    }
    if (wasOffline.current) {
      wasOffline.current = false;
      onSyncedRef.current();
    }
  }, [online]);

  useEffect(() => {
    if (!online) return;
    let retry: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;

    async function sync() {
      const result = await flushOutbox(client);
      if (cancelled) return;
      if (result === "done") onSyncedRef.current();
      else retry = setTimeout(() => void sync(), RETRY_MS);
    }

    void sync();
    const subscription = AppState.addEventListener("change", state => {
      if (state === "active") void sync();
    });
    return () => {
      cancelled = true;
      if (retry) clearTimeout(retry);
      subscription.remove();
    };
  }, [online, client]);
}
