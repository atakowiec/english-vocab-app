import { createContext, ReactNode, useContext, useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import { useLazyQuery, useMutation } from "@apollo/client/react";
import {
  GetUserDataDocument,
  GetUserDataQuery,
  LoginDocument,
  LoginMutation,
  RegisterDocument,
  UpdateTimezoneDocument
} from "@/graphql/gql-generated";
import { useUserStore } from "@/hooks/store/userStore";
import { useUserDataStore } from "@/hooks/store/userDataStore";
import {
  clearSession,
  getStoredUser,
  getStoredUserData,
  refreshSession,
  setSessionExpiredHandler,
  storeSession,
  storeUserData
} from "@/utils/authSession";
import { HOME_ROUTE, LOGIN_ROUTE } from "@/constants/routes";
import { cancelReminders } from "@/utils/reminders";
import { syncTimezone } from "@/utils/timezoneSync";

type AuthPayload = LoginMutation["login"];
type User = AuthPayload["user"];

type AuthContextPayload = {
  accessToken: string | null,
  user: User | null,
  signIn: (email: string, password: string) => Promise<undefined | AuthPayload>,
  signUp: (email: string, name: string, password: string) => Promise<boolean>,
  signOut: () => void,
  refreshUserData: () => Promise<void>,
  /** Uses tokens the server sent after a password change or reset (the old ones stop working). */
  applySession: (payload: AuthPayload) => Promise<void>,
  /** Updates the signed-in user after a username change. */
  updateUser: (user: User) => void,
}

const AuthContext = createContext<AuthContextPayload | null>(null);

export function AuthContextProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const {user, setUser} = useUserStore()
  const accessToken = useRef<string | null>(null)
  const [register] = useMutation(RegisterDocument)
  const [login] = useMutation(LoginDocument)
  const [updateTimezone] = useMutation(UpdateTimezoneDocument)
  const userDataStore = useUserDataStore()
  const [fetchUserData] = useLazyQuery(GetUserDataDocument, {fetchPolicy: "network-only"})

  useEffect(() => {
    // The Apollo client calls this when the refresh token is rejected mid-session.
    setSessionExpiredHandler(() => {
      accessToken.current = null
      setUser(null)
      router.replace(LOGIN_ROUTE)
    })

    // noinspection JSIgnoredPromiseFromCall
    restoreSession()

    return () => setSessionExpiredHandler(null)
  }, [])

  async function refreshUserData() {
    // "Today" on the server is the user's today: make sure it knows the device's time zone first.
    const userId = useUserStore.getState().user?.id
    if (userId !== undefined) {
      await syncTimezone(userId, timezone => updateTimezone({ variables: { timezone } }))
        .catch(error => console.warn("Could not send the time zone:", error))
    }

    const data = await fetchUserData();

    if (data.error)
      throw new Error(data.error.message)

    if (!data.data?.getUserData)
      throw new Error("User data not found")

    userDataStore.set({
      ...data.data.getUserData,
      loaded: true
    })
    storeUserData(data.data.getUserData)
  }

  async function restoreSession() {
    const result = await refreshSession()

    if (result.status === "unavailable") {
      // Offline or the server is down: the tokens are kept. Open the app with the last known user
      // and progress; requests refresh the tokens once the connection is back.
      const storedUser = await getStoredUser()
      if (storedUser) {
        setUser(storedUser)
        const storedData = await getStoredUserData<GetUserDataQuery["getUserData"]>()
        if (storedData) userDataStore.set({ ...storedData, loaded: true })
        router.replace(HOME_ROUTE)
        return
      }
    }

    if (result.status !== "ok") {
      // "expired" already removed the stored tokens; without a stored user there is nothing to show.
      router.replace(LOGIN_ROUTE)
      return
    }

    accessToken.current = result.session.accessToken
    setUser(result.session.user)

    try {
      await refreshUserData();
    } catch (error) {
      // Not fatal: the home screen loads the user data again.
      console.error("Could not load user data:", error)
    }

    router.replace(HOME_ROUTE)
  }

  async function signIn(email: string, password: string): Promise<undefined | AuthPayload> {
    const response = await login({
      variables: {
        email,
        password
      }
    })

    const data: AuthPayload | undefined = response.data?.login

    if (!data?.user) {
      return
    }

    await updateState(data)
    try {
      await refreshUserData();
    } catch (error) {
      // The user is logged in; the home screen loads the user data again.
      console.error("Could not load user data:", error)
    }

    return data
  }

  async function signUp(email: string, name: string, password: string) {
    const response = await register({
      variables: {
        email,
        name,
        password
      }
    })

    return !!response.data?.register
  }

  async function signOut() {
    // Reminders are about this account's progress; the next user plans their own.
    await cancelReminders()
    await updateState()
    router.replace(LOGIN_ROUTE)
  }

  async function applySession(payload: AuthPayload) {
    await updateState(payload)
    try {
      await refreshUserData();
    } catch (error) {
      console.error("Could not load user data:", error)
    }
  }

  async function updateState(data: AuthPayload | null = null) {
    if (!data?.user) {
      await clearSession()
      accessToken.current = null
      setUser(null)
      return
    }

    await storeSession(data)
    accessToken.current = data.accessToken
    setUser(data.user)
  }

  return (
    <AuthContext.Provider value={{
      accessToken: accessToken.current,
      user,
      signIn,
      signOut,
      signUp,
      refreshUserData,
      applySession,
      updateUser: setUser,
    }}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextPayload {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within an AuthContextProvider');
  }

  return context;
}
