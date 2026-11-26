import { create } from "zustand";
import { LoginMutation } from "@/graphql/gql-generated";

type User = LoginMutation["login"]["user"];

type UserStore = {
  user: User | null;
  setUser: (user: User | null) => void;
}

export const useUserStore = create<UserStore>(set => ({
  user: null,
  setUser: (user) => set({ user })
}))
