import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import {
  ColorMode,
  parseSavedTheme,
  resolveTheme,
  StrackTheme,
  VisualStyleId,
} from '../theme/themes';

const DEFAULT_API_URL =
  process.env.EXPO_PUBLIC_API_URL || 'https://strackthat-api.jandro-strackthat.workers.dev';

const STYLE_KEY = 'strackthat.styleId';
const MODE_KEY = 'strackthat.mode';
const LEGACY_THEME_KEY = 'strackthat.themeId';

interface SettingsState {
  styleId: VisualStyleId;
  mode: ColorMode;
  apiUrl: string;
  hydrated: boolean;
  setStyleId: (id: VisualStyleId) => Promise<void>;
  setMode: (mode: ColorMode) => Promise<void>;
  setApiUrl: (url: string) => Promise<void>;
  hydrate: () => Promise<void>;
  getTheme: () => StrackTheme;
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  styleId: 'neo',
  mode: 'dark',
  apiUrl: DEFAULT_API_URL,
  hydrated: false,

  setStyleId: async (styleId) => {
    set({ styleId });
    await AsyncStorage.setItem(STYLE_KEY, styleId);
  },

  setMode: async (mode) => {
    set({ mode });
    await AsyncStorage.setItem(MODE_KEY, mode);
  },

  setApiUrl: async (rawUrl) => {
    const cleaned = rawUrl.trim().replace(/\/+$/, '');
    set({ apiUrl: cleaned || DEFAULT_API_URL });
    await AsyncStorage.setItem('strackthat.apiUrl', cleaned || DEFAULT_API_URL);
  },

  hydrate: async () => {
    try {
      const [savedStyle, savedMode, savedLegacy, savedApi] = await Promise.all([
        AsyncStorage.getItem(STYLE_KEY),
        AsyncStorage.getItem(MODE_KEY),
        AsyncStorage.getItem(LEGACY_THEME_KEY),
        AsyncStorage.getItem('strackthat.apiUrl'),
      ]);

      const styleId = isVisualStyleId(savedStyle) ? savedStyle : undefined;
      const mode = isColorMode(savedMode) ? savedMode : undefined;

      // Migración del sistema antiguo ('black' | 'white' | 'darkBlue')
      const migrated = styleId && mode ? null : parseSavedTheme(savedLegacy);

      set({
        styleId: styleId ?? migrated?.styleId ?? 'neo',
        mode: mode ?? migrated?.mode ?? 'dark',
        apiUrl: savedApi || DEFAULT_API_URL,
        hydrated: true,
      });

      // Limpia la clave antigua tras migrar para no volver a leerla.
      if (savedLegacy && (migrated || (styleId && mode))) {
        await AsyncStorage.removeItem(LEGACY_THEME_KEY);
      }
    } catch {
      set({ hydrated: true });
    }
  },

  getTheme: () => resolveTheme(get().styleId, get().mode),
}));

function isVisualStyleId(value: string | null): value is VisualStyleId {
  return value === 'neo' || value === 'street' || value === 'minimal' || value === 'neumorphism';
}

function isColorMode(value: string | null): value is ColorMode {
  return value === 'light' || value === 'dark';
}