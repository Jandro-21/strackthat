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
import { useFocusEffect, useRouter } from 'expo-router';
import { Heart, ListMusic, LogIn, RefreshCw, UploadCloud } from 'lucide-react-native';
import { strackthatApi } from '../../src/api/client';
import { BrutalButton } from '../../src/components/BrutalButton';
import { TrackRow } from '../../src/components/TrackRow';
import { useAuthStore } from '../../src/store/useAuthStore';
import { usePlayerStore } from '../../src/store/usePlayerStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { cardStyle } from '../../src/theme/themes';
import { Playlist, Track } from '../../src/types/music';

export default function LibraryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useSettingsStore((s) => s.getTheme());
  const { email, sessionToken, activeAccountId } = useAuthStore();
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
  }, [loadData, sessionToken, activeAccountId]);

  useFocusEffect(
    useCallback(() => {
      loadData();
    }, [loadData])
  );

  const handleManualSync = async () => {
    setRefreshing(true);
    await loadData();
  };

  const bottomPad = 156 + Math.max(insets.bottom, 10);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <View style={styles.container}>
        <View style={styles.headerRow}>
          <Text style={[styles.title, { color: theme.text }]}>TU BIBLIOTECA</Text>
          <Pressable
            onPress={handleManualSync}
            style={[
              styles.syncPill,
              { borderColor: theme.borderSoft, backgroundColor: theme.surface },
            ]}
          >
            <RefreshCw size={14} color={theme.accentLime} strokeWidth={2.5} />
            <Text style={[styles.syncPillText, { color: theme.text }]}>SINCRONIZAR</Text>
          </Pressable>
        </View>

        <View style={styles.switchRow}>
          <Pressable
            onPress={() => setTab('liked')}
            style={[
              cardStyle(theme, tab === 'liked' ? theme.accentPink : theme.borderSoft),
              styles.switchBtn,
              {
                backgroundColor: tab === 'liked' ? theme.accentPink : theme.surface,
                borderColor: tab === 'liked' ? theme.accentBorderColor : theme.borderSoft,
                borderWidth: tab === 'liked' ? theme.accentBorderWidth : 1.5,
                borderRadius: theme.accentRadius,
              },
            ]}
          >
            <Heart
              size={15}
              color={tab === 'liked' ? theme.onAccent : theme.text}
              fill={tab === 'liked' ? theme.onAccent : 'transparent'}
              strokeWidth={2.5}
            />
            <Text style={[styles.switchText, { color: tab === 'liked' ? theme.onAccent : theme.text }]}>
              ME GUSTA ({liked.length})
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTab('playlists')}
            style={[
              cardStyle(theme, tab === 'playlists' ? theme.accentCyan : theme.borderSoft),
              styles.switchBtn,
              {
                backgroundColor: tab === 'playlists' ? theme.accentCyan : theme.surface,
                borderColor: tab === 'playlists' ? theme.accentBorderColor : theme.borderSoft,
                borderWidth: tab === 'playlists' ? theme.accentBorderWidth : 1.5,
                borderRadius: theme.accentRadius,
              },
            ]}
          >
            <ListMusic
              size={15}
              color={tab === 'playlists' ? theme.onAccent : theme.text}
              strokeWidth={2.5}
            />
            <Text
              style={[styles.switchText, { color: tab === 'playlists' ? theme.onAccent : theme.text }]}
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
                onLikePress={async () => {
                  const snapshot = liked;
                  setLiked((prev) => prev.filter((t) => t.videoId !== item.videoId));
                  try {
                    await strackthatApi.unlikeTrack(item.videoId);
                  } catch {
                    setLiked(snapshot);
                    Alert.alert('Error', 'No se pudo quitar de Me gusta.');
                  }
                }}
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
              <View style={[cardStyle(theme), styles.emptyCard, { backgroundColor: theme.surface }]}>
                <Text style={[styles.empty, { color: theme.textMuted }]}>
                  {email
                    ? 'Aún no hay playlists sincronizadas. Pulsa SINCRONIZAR arriba para traer tus playlists de Google / YouTube Music.'
                    : 'Inicia sesión con Google para sincronizar automáticamente todas tus playlists de YouTube Music sin pegar tokens.'}
                </Text>
                {!email ? (
                  <BrutalButton
                    label="Conectar con Google"
                    onPress={() => router.push('/auth')}
                    bgColor={theme.accentLime}
                    icon={<LogIn size={16} color={theme.onAccent} strokeWidth={2.5} />}
                  />
                ) : null}
              </View>
            }
            renderItem={({ item }) => (
              <View
                style={[
                  cardStyle(theme, theme.accentYellow),
                  styles.playlistCard,
                  { backgroundColor: theme.surface },
                ]}
              >
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: '/playlist',
                      params: {
                        id: item.id,
                        title: item.title,
                        description: item.description,
                        source: item.source,
                        ytPlaylistId: item.ytPlaylistId || '',
                        coverUrl: item.coverUrl || '',
                        trackCount: String(item.trackCount),
                      },
                    })
                  }
                >
                  <View style={styles.playlistHead}>
                    <Text style={[styles.playlistTitle, { color: theme.text }]}>{item.title}</Text>
                    <View
                      style={[
                        styles.sourceTag,
                        {
                          backgroundColor: item.ytPlaylistId ? theme.accentLime : theme.accentCyan,
                          borderColor: theme.accentBorderColor,
                          borderWidth: theme.accentBorderWidth,
                          borderRadius: theme.accentRadius,
                        },
                      ]}
                    >
                      <Text style={[styles.sourceText, { color: theme.onAccent }]}>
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
                    style={[
                      styles.exportBtn,
                      {
                        backgroundColor: theme.accentYellow,
                        borderColor: theme.accentBorderColor,
                        borderWidth: theme.accentBorderWidth,
                        borderRadius: theme.accentRadius,
                      },
                    ]}
                  >
                    <UploadCloud size={14} color={theme.onAccent} strokeWidth={2.5} />
                    <Text style={[styles.exportText, { color: theme.onAccent }]}>EXPORTAR A YT MUSIC</Text>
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
    gap: 10,
  },
  title: { fontSize: 20, fontWeight: '900', letterSpacing: 0.4 },
  syncPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1.5,
    borderRadius: 4,
  },
  syncPillText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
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
  emptyCard: { marginTop: 20, padding: 16, gap: 12 },
  empty: { fontSize: 13, fontWeight: '600', textAlign: 'center', lineHeight: 19 },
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
  },
  sourceText: { fontSize: 10, fontWeight: '900' },
  playlistSub: { fontSize: 12, fontWeight: '600' },
  exportBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  exportText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
});
