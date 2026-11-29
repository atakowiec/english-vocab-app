import { useNetInfo } from "@react-native-community/netinfo";

/**
 * False only when the device is known to be offline. "Unknown" (still checking, or the platform
 * can't tell) counts as online, so nothing is blocked by mistake.
 */
export function useOnline(): boolean {
  const { isConnected, isInternetReachable } = useNetInfo();
  return isConnected !== false && isInternetReachable !== false;
}
