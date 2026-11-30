import React from 'react';
import { View } from 'react-native';
import { Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Disc3, Flame, Heart, Search, SlidersHorizontal } from 'lucide-react-native';
import { MiniPlayer } from '../../src/components/MiniPlayer';
import { useSettingsStore } from '../../src/store/useSettingsStore';

export default function TabsLayout() {
  const theme = useSettingsStore((s) => s.getTheme());
  const insets = useSafeAreaInsets();

  const bottomInset = Math.max(insets.bottom, 10);
  const tabBarHeight = 60 + bottomInset;

  return (
    <View style={{ flex: 1, backgroundColor: theme.bg }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            backgroundColor: theme.surface,
            borderTopWidth: 2,
            borderTopColor: theme.borderSoft,
            height: tabBarHeight,
            paddingBottom: bottomInset,
            paddingTop: 8,
          },
          tabBarActiveTintColor: theme.accentLime,
          tabBarInactiveTintColor: theme.textMuted,
          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: '900',
            letterSpacing: 0.4,
            textTransform: 'uppercase',
          },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: 'Mixes',
            tabBarIcon: ({ color, size }) => <Disc3 size={size - 2} color={color} strokeWidth={2.5} />,
          }}
        />
        <Tabs.Screen
          name="swipe"
          options={{
            title: 'Swipe',
            tabBarIcon: ({ color, size }) => <Flame size={size - 2} color={color} strokeWidth={2.5} />,
          }}
        />
        <Tabs.Screen
          name="search"
          options={{
            title: 'Buscar',
            tabBarIcon: ({ color, size }) => <Search size={size - 2} color={color} strokeWidth={2.5} />,
          }}
        />
        <Tabs.Screen
          name="library"
          options={{
            title: 'Me Gusta',
            tabBarIcon: ({ color, size }) => <Heart size={size - 2} color={color} strokeWidth={2.5} />,
          }}
        />
        <Tabs.Screen
          name="settings"
          options={{
            title: 'Ajustes',
            tabBarIcon: ({ color, size }) => (
              <SlidersHorizontal size={size - 2} color={color} strokeWidth={2.5} />
            ),
          }}
        />
      </Tabs>

      <View
        pointerEvents="box-none"
        style={{ position: 'absolute', left: 0, right: 0, bottom: tabBarHeight + 8 }}
      >
        <MiniPlayer />
      </View>
    </View>
  );
}
