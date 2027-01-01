import { create } from "zustand";
import {
  api,
  registerSlowServerHandler,
  registerUnauthorizedHandler,
} from "../lib/api.js";

export const useAuthStore = create((set) => ({
  user: null,
  isAuthenticated: false,
  isLoading: true,
  isWakingServer: false,

  setUser: (user) =>
    set({
      user,
      isAuthenticated: Boolean(user),
      isLoading: false,
    }),

  setWakingServer: (isWakingServer) => set({ isWakingServer }),

  clearAuth: () =>
    set({
      user: null,
      isAuthenticated: false,
      isLoading: false,
    }),

  hydrate: async () => {
    set({ isLoading: true });
    try {
      const data = await api.get("/api/auth/me", {
        skipUnauthorizedRedirect: true,
      });
      set({
        user: data.user,
        isAuthenticated: true,
        isLoading: false,
      });
    } catch {
      set({
        user: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  },

  refreshUser: async () => {
    try {
      const data = await api.get("/api/auth/me", {
        skipUnauthorizedRedirect: true,
      });
      set({
        user: data.user,
        isAuthenticated: true,
      });
      return data.user;
    } catch {
      return null;
    }
  },

  register: async ({ name, email, password }) => {
    const data = await api.post(
      "/api/auth/register",
      { name, email, password },
      { skipAuthRefresh: true, skipUnauthorizedRedirect: true }
    );
    set({
      user: data.user,
      isAuthenticated: true,
      isLoading: false,
    });
    return data.user;
  },

  login: async ({ email, password }) => {
    const data = await api.post(
      "/api/auth/login",
      { email, password },
      { skipAuthRefresh: true, skipUnauthorizedRedirect: true }
    );
    set({
      user: data.user,
      isAuthenticated: true,
      isLoading: false,
    });
    return data.user;
  },

  logout: async () => {
    try {
      await api.post("/api/auth/logout", undefined, {
        skipAuthRefresh: true,
        skipUnauthorizedRedirect: true,
      });
    } catch {
      // Clear local auth state even if network request fails
    } finally {
      set({
        user: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  },
}));

registerSlowServerHandler((waking) => {
  useAuthStore.getState().setWakingServer(waking);
});

registerUnauthorizedHandler(() => {
  useAuthStore.getState().clearAuth();
  if (
    typeof window !== "undefined" &&
    window.location.pathname !== "/login" &&
    window.location.pathname !== "/register"
  ) {
    window.location.assign("/login");
  }
});
