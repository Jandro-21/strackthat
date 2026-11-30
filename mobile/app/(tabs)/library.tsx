import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Heart, ListMusic, UploadCloud } from 'lucide-react-native';
import { strackthatApi } from '../../src/api/client';
import { TrackRow } from '../../src/components/TrackRow';
import { usePlayerStore } from '../../src/store/usePlayerStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { brutalCardStyle } from '../../src/theme/themes';
import { Playlist, Track } from '../../src/types/music';

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const theme = useSettingsStore((s) => s.getTheme());
  const { currentTrack, playTrack } = usePlayerStore();

  const [tab, setTab] = useState<'liked' | 'playlists'>('liked');
  const [liked, setLiked] = useState<Track[]>([]);
  const [playlists, setPlaylists] = useState<Playlist[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const [likedData, playlistData] = await Promise.all([
        strackthatApi.getLikedTracks(),
        strackthatApi.getPlaylists(),
      ]);
      setLiked(likedData);
      setPlaylists(playlistData);
    } catch {
      // keep previous state
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const bottomPad = 156 + Math.max(insets.bottom, 10);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <View style={styles.container}>
        <Text style={[styles.title, { color: theme.text }]}>TU BIBLIOTECA</Text>

        <View style={styles.switchRow}>
          <Pressable
            onPress={() => setTab('liked')}
            style={[
              brutalCardStyle(theme, tab === 'liked' ? theme.accentPink : theme.borderSoft),
              styles.switchBtn,
              {
                backgroundColor: tab === 'liked' ? theme.accentPink : theme.surface,
                borderColor: tab === 'liked' ? '#09090B' : theme.borderSoft,
              },
            ]}
          >
            <Heart
              size={15}
              color={tab === 'liked' ? '#09090B' : theme.text}
              fill={tab === 'liked' ? '#09090B' : 'transparent'}
              strokeWidth={2.5}
            />
            <Text style={[styles.switchText, { color: tab === 'liked' ? '#09090B' : theme.text }]}>
              ME GUSTA ({liked.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTab('playlists')}
            style={[
              brutalCardStyle(theme, tab === 'playlists' ? theme.accentCyan : theme.borderSoft),
              styles.switchBtn,
              {
                backgroundColor: tab === 'playlists' ? theme.accentCyan : theme.surface,
                borderColor: tab === 'playlists' ? '#09090B' : theme.borderSoft,
              },
            ]}
          >
            <ListMusic
              size={15}
              color={tab === 'playlists' ? '#09090B' : theme.text}
              strokeWidth={2.5}
            />
            <Text
              style={[styles.switchText, { color: tab === 'playlists' ? '#09090B' : theme.text }]}
            >
              PLAYLISTS ({playlists.length})
            </Text>
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.accentLime} />
          </View>
        ) : tab === 'liked' ? (
          <FlatList
            data={liked}
            keyExtractor={(item) => item.videoId}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  loadData();
                }}
              />
            }
            contentContainerStyle={{ paddingBottom: bottomPad }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: theme.textMuted }]}>
                Todavía no tienes canciones en "Me gusta". Haz swipe a la izquierda en Modo Swipe para añadirlas.
              </Text>
            }
            renderItem={({ item }) => (
              <TrackRow
                track={{ ...item, isLiked: true }}
                isActive={currentTrack?.videoId === item.videoId}
                onPress={() => playTrack(item, liked)}
              />
            )}
          />
        ) : (
          <FlatList
            data={playlists}
            keyExtractor={(item) => item.id}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true);
                  loadData();
                }}
              />
            }
            contentContainerStyle={{ paddingBottom: bottomPad }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: theme.textMuted }]}>
                Usa el script Python en scripts/spotify-export para importar tus playlists de Spotify aquí.
              </Text>
            }
            renderItem={({ item }) => (
              <View
                style={[
                  brutalCardStyle(theme, theme.accentYellow),
                  styles.playlistCard,
                  { backgroundColor: theme.surface },
                ]}
              >
                <Pressable
                  onPress={async () => {
                    try {
                      const tracks =
                        item.tracks.length > 0
                          ? item.tracks
                          : await strackthatApi.getPlaylistTracks(item.id);
                      if (tracks.length > 0) {
                        playTrack(tracks[0], tracks);
                      } else {
                        Alert.alert('Playlist vacía', 'No se encontraron pistas en esta playlist.');
                      }
                    } catch (err) {
                      Alert.alert(
                        'Error al cargar playlist',
                        err instanceof Error ? err.message : 'Inténtalo de nuevo'
                      );
                    }
                  }}
                >
                  <View style={styles.playlistHead}>
                    <Text style={[styles.playlistTitle, { color: theme.text }]}>{item.title}</Text>
                    <View
                      style={[
                        styles.sourceTag,
                        { backgroundColor: item.ytPlaylistId ? theme.accentLime : theme.accentCyan },
                      ]}
                    >
                      <Text style={styles.sourceText}>
                        {item.ytPlaylistId ? 'YT MUSIC ✓' : item.source}
                      </Text>
                    </View>
                  </View>
                  <Text style={[styles.playlistSub, { color: theme.textMuted }]}>
                    {item.trackCount} canciones • {item.description}
                  </Text>
                </Pressable>

                {!item.ytPlaylistId ? (
                  <Pressable
                    onPress={async () => {
                      try {
                        const exported = await strackthatApi.exportPlaylistToYtMusic(item.id);
                        setPlaylists((prev) =>
                          prev.map((p) => (p.id === item.id ? exported : p))
                        );
                        Alert.alert(
                          'Exportada a YouTube Music',
                          `Playlist "${exported.title}" creada en tu cuenta.`
                        );
                      } catch (err) {
                        Alert.alert(
                          'Error al exportar',
                          err instanceof Error
                            ? err.message
                            : 'Vincula tu cuenta de YouTube Music primero'
                        );
                      }
                    }}
                    style={[styles.exportBtn, { backgroundColor: theme.accentYellow }]}
                  >
                    <UploadCloud size={14} color="#09090B" strokeWidth={2.5} />
                    <Text style={styles.exportText}>EXPORTAR A YT MUSIC</Text>
                  </Pressable>
                ) : null}
              </View>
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
  title: { fontSize: 20, fontWeight: '900', marginBottom: 14, letterSpacing: 0.4 },
  switchRow: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  switchBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
  },
  switchText: { fontSize: 12, fontWeight: '900' },
  center: { paddingTop: 40 },
  empty: { marginTop: 28, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  playlistCard: { padding: 14, marginBottom: 12, gap: 6 },
  playlistHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  playlistTitle: { fontSize: 16, fontWeight: '900', flex: 1 },
  sourceTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderWidth: 1.5,
    borderColor: '#09090B',
    borderRadius: 3,
  },
  sourceText: { fontSize: 10, fontWeight: '900', color: '#09090B' },
  playlistSub: { fontSize: 12, fontWeight: '600' },
  exportBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1.5,
    borderColor: '#09090B',
    borderRadius: 4,
  },
  exportText: { fontSize: 11, fontWeight: '900', color: '#09090B', letterSpacing: 0.4 },
});
