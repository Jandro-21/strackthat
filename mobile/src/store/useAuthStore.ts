import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import { AuthResponse, MusicAccountOption } from '../types/music';

/**
 * Campos no sensibles del perfil: se conservan en AsyncStorage.
 * El `sessionToken` NUNCA se escribe aquí; vive solo en expo-secure-store.
 */
interface StoredProfile {
  userId: string | null;
  email: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  accounts: MusicAccountOption[];
  activeAccountId: string | null;
}

interface AuthState extends StoredProfile {
  sessionToken: string | null;
  hydrated: boolean;
  setAuth: (auth: AuthResponse) => Promise<void>;
  setAccounts: (activeAccountId: string | null, accounts: MusicAccountOption[]) => Promise<void>;
  /**
   * Actualiza parcialmente el perfil no sensible (p. ej. tras vincular la
   * cookie de YT Music) sin tocar el token de sesión ni reescribir SecureStore.
   */
  updateProfile: (patch: Partial<StoredProfile>) => Promise<void>;
  logout: () => Promise<void>;
  hydrate: () => Promise<void>;
}

const AUTH_STORAGE_KEY = 'strackthat.auth';
const SESSION_TOKEN_KEY = 'strackthat.sessionToken';

async function persistProfile(profile: StoredProfile): Promise<void> {
  try {
    await AsyncStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(profile));
  } catch (err) {
    console.warn('[useAuthStore] No se pudo persistir el perfil en AsyncStorage', err);
  }
}

async function persistSessionToken(sessionToken: string | null): Promise<void> {
  try {
    if (sessionToken) {
      await SecureStore.setItemAsync(SESSION_TOKEN_KEY, sessionToken);
    } else {
      await SecureStore.deleteItemAsync(SESSION_TOKEN_KEY);
    }
  } catch (err) {
    console.warn('[useAuthStore] No se pudo persistir el token de sesión en SecureStore', err);
  }
}

async function clearPersistedAuth(): Promise<void> {
  await Promise.allSettled([
    SecureStore.deleteItemAsync(SESSION_TOKEN_KEY),
    AsyncStorage.removeItem(AUTH_STORAGE_KEY),
  ]);
}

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
    const profile: StoredProfile = {
      userId: auth.userId,
      email: auth.email,
      displayName: auth.displayName,
      avatarUrl: auth.avatarUrl ?? null,
      accounts: auth.accounts,
      activeAccountId: auth.activeAccountId ?? auth.accounts[0]?.accountId ?? null,
    };
    set({ sessionToken: auth.sessionToken, ...profile });
    // Token solo en SecureStore; el resto del perfil en AsyncStorage.
    await Promise.all([persistSessionToken(auth.sessionToken), persistProfile(profile)]);
  },

  setAccounts: async (activeAccountId, accounts) => {
    set({ activeAccountId, accounts });
    const { userId, email, displayName, avatarUrl } = get();
    await persistProfile({ userId, email, displayName, avatarUrl, accounts, activeAccountId });
  },

  updateProfile: async (patch) => {
    const current = get();
    const next: StoredProfile = {
      userId: patch.userId !== undefined ? patch.userId : current.userId,
      email: patch.email !== undefined ? patch.email : current.email,
      displayName: patch.displayName !== undefined ? patch.displayName : current.displayName,
      avatarUrl: patch.avatarUrl !== undefined ? patch.avatarUrl : current.avatarUrl,
      accounts: patch.accounts !== undefined ? patch.accounts : current.accounts,
      activeAccountId: patch.activeAccountId !== undefined ? patch.activeAccountId : current.activeAccountId,
    };
    set(next);
    await persistProfile(next);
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
    // Borra ambos almacenes: SecureStore (token) y AsyncStorage (perfil).
    await clearPersistedAuth();
  },

  hydrate: async () => {
    try {
      const [raw, sessionToken] = await Promise.all([
        AsyncStorage.getItem(AUTH_STORAGE_KEY),
        SecureStore.getItemAsync(SESSION_TOKEN_KEY),
      ]);
      const parsed = raw ? (JSON.parse(raw) as Partial<StoredProfile>) : null;
      if (parsed && sessionToken) {
        set({
          sessionToken,
          userId: parsed.userId ?? null,
          email: parsed.email ?? null,
          displayName: parsed.displayName ?? null,
          avatarUrl: parsed.avatarUrl ?? null,
          accounts: parsed.accounts ?? [],
          activeAccountId: parsed.activeAccountId ?? null,
          hydrated: true,
        });
        return;
      }
      // Fail-closed: las sesiones solo son válidas con token de sesión
      // (creado desde un idToken de Google verificado). Si falta el token o
      // el perfil, se depuran restos de ambos almacenes.
      await clearPersistedAuth();
      set({ sessionToken: null, hydrated: true });
    } catch {
      set({ hydrated: true });
    }
  },
}));
