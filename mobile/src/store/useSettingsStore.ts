import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { BackgroundThemeId, STRACK_THEMES, StrackTheme } from '../theme/themes';

const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://strackthat-api.jandro-strackthat.workers.dev';

interface SettingsState {
  themeId: BackgroundThemeId;
  apiUrl: string;
  hydrated: boolean;
  setThemeId: (id: BackgroundThemeId) => Promise<void>;
  setApiUrl: (url: string) => Promise<void>;
  hydrate: () => Promise<void>;
  getTheme: () => StrackTheme;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  themeId: 'black', // Negro por defecto
  apiUrl: DEFAULT_API_URL,
  hydrated: false,

  setThemeId: async (themeId) => {
    set({ themeId });
    await AsyncStorage.setItem('strackthat.themeId', themeId);
  },

  setApiUrl: async (rawUrl) => {
    const cleaned = rawUrl.trim().replace(/\/+$/, '');
    set({ apiUrl: cleaned || DEFAULT_API_URL });
    await AsyncStorage.setItem('strackthat.apiUrl', cleaned || DEFAULT_API_URL);
  },

  hydrate: async () => {
    try {
      const [savedTheme, savedApi] = await Promise.all([
        AsyncStorage.getItem('strackthat.themeId'),
        AsyncStorage.getItem('strackthat.apiUrl'),
      ]);
      set({
        themeId:
          savedTheme === 'black' || savedTheme === 'white' || savedTheme === 'darkBlue'
            ? savedTheme
            : 'black',
        apiUrl: savedApi || DEFAULT_API_URL,
        hydrated: true,
      });
    } catch {
      set({ hydrated: true });
    }
  },

  getTheme: () => STRACK_THEMES[get().themeId],
}));
