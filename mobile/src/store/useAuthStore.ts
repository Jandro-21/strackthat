import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { AuthResponse, MusicAccountOption } from '../types/music';

interface AuthState {
  sessionToken: string | null;
  userId: string | null;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  accounts: MusicAccountOption[];
  activeAccountId: string | null;
  hydrated: boolean;
  setAuth: (auth: AuthResponse) => Promise<void>;
  setAccounts: (activeAccountId: string | null, accounts: MusicAccountOption[]) => Promise<void>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
}

const AUTH_STORAGE_KEY = 'strackthat.auth';

export const useAuthStore = create<AuthState>((set, get) => ({
  sessionToken: null,
  userId: null,
  email: null,
  displayName: null,
  avatarUrl: null,
  accounts: [],
  activeAccountId: null,
  hydrated: false,

  setAuth: async (auth) => {
    const next = {
      sessionToken: auth.sessionToken,
      userId: auth.userId,
      email: auth.email,
      displayName: auth.displayName,
      avatarUrl: auth.avatarUrl ?? null,
      accounts: auth.accounts,
      activeAccountId: auth.activeAccountId ?? auth.accounts[0]?.accountId ?? null,
    };
    set(next);
    await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
  },

  setAccounts: async (activeAccountId, accounts) => {
    set({ activeAccountId, accounts });
    const current = get();
    await AsyncStorage.setItem(
      AUTH_STORAGE_KEY,
      JSON.stringify({
        sessionToken: current.sessionToken,
        userId: current.userId,
        email: current.email,
        displayName: current.displayName,
        avatarUrl: current.avatarUrl,
        accounts,
        activeAccountId,
      })
    );
  },

  logout: async () => {
    set({
      sessionToken: null,
      userId: null,
      email: null,
      displayName: null,
      avatarUrl: null,
      accounts: [],
      activeAccountId: null,
    });
    await AsyncStorage.removeItem(AUTH_STORAGE_KEY);
  },

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        set({ ...parsed, hydrated: true });
      } else {
        set({ hydrated: true });
      }
    } catch {
      set({ hydrated: true });
    }
  },
}));
