import React, { useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Search as SearchIcon } from 'lucide-react-native';
import { strackthatApi } from '../../src/api/client';
import { TrackRow } from '../../src/components/TrackRow';
import { usePlayerStore } from '../../src/store/usePlayerStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { cardStyle } from '../../src/theme/themes';
import { Track } from '../../src/types/music';

export default function SearchScreen() {
  const insets = useSafeAreaInsets();
  const theme = useSettingsStore((s) => s.getTheme());
  const { currentTrack, playTrack } = usePlayerStore();

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Track[]>([]);
  const [loading, setLoading] = useState(false);

  const runSearch = async () => {
    const trimmed = query.trim();
    if (!trimmed) return;
    setLoading(true);
    try {
      const tracks = await strackthatApi.searchSongs(trimmed);
      setResults(tracks);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handleLike = async (track: Track) => {
    const nextLiked = !track.isLiked;
    setResults((prev) =>
      prev.map((t) => (t.videoId === track.videoId ? { ...t, isLiked: nextLiked } : t))
    );
    try {
      if (nextLiked) {
        await strackthatApi.likeTrack(track);
      } else {
        await strackthatApi.unlikeTrack(track.videoId);
      }
    } catch {
      setResults((prev) =>
        prev.map((t) => (t.videoId === track.videoId ? { ...t, isLiked: !nextLiked } : t))
      );
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: theme.text }]}>BUSCAR EN YT MUSIC</Text>

        <View style={styles.searchRow}>
          <TextInput
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={runSearch}
            placeholder="Canción, artista o género..."
            placeholderTextColor={theme.textMuted}
            returnKeyType="search"
            style={[
              cardStyle(theme, theme.borderSoft),
              styles.input,
              {
                backgroundColor: theme.surface,
                borderColor: theme.borderSoft,
                borderRadius: theme.accentRadius,
                color: theme.text,
              },
            ]}
          />
          <Pressable
            onPress={runSearch}
            style={[
              cardStyle(theme),
              styles.searchBtn,
              {
                backgroundColor: theme.accentLime,
                borderColor: theme.accentBorderColor,
                borderWidth: theme.accentBorderWidth,
                borderRadius: theme.accentRadius,
              },
            ]}
          >
            <SearchIcon size={20} color={theme.onAccent} strokeWidth={2.5} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.accentCyan} />
          </View>
        ) : (
          <FlatList
            data={results}
            keyExtractor={(item) => item.videoId}
            contentContainerStyle={{
              paddingBottom: 156 + Math.max(insets.bottom, 10),
              paddingTop: 8,
            }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: theme.textMuted }]}>
                Escribe un artista o tema para buscar en el catálogo de YouTube Music.
              </Text>
            }
            renderItem={({ item }) => (
              <TrackRow
                track={item}
                isActive={currentTrack?.videoId === item.videoId}
                onPress={() => playTrack(item, results)}
                onLikePress={() => handleLike(item)}
              />
            )}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 16 },
  title: { fontSize: 20, fontWeight: '900', marginBottom: 12, letterSpacing: 0.4 },
  searchRow: { flexDirection: 'row', gap: 10, marginBottom: 10 },
  input: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 15,
    fontWeight: '700',
  },
  searchBtn: { width: 50, alignItems: 'center', justifyContent: 'center' },
  center: { paddingTop: 40 },
  empty: { marginTop: 28, fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
