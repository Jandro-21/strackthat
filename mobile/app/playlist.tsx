import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, Play, Shuffle, UploadCloud } from 'lucide-react-native';
import { strackthatApi } from '../src/api/client';
import { BrutalButton } from '../src/components/BrutalButton';
import { TrackRow } from '../src/components/TrackRow';
import { usePlayerStore } from '../src/store/usePlayerStore';
import { useSettingsStore } from '../src/store/useSettingsStore';
import { cardStyle } from '../src/theme/themes';
import { Track } from '../src/types/music';

export default function PlaylistDetailScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useSettingsStore((s) => s.getTheme());
  const params = useLocalSearchParams<{
    id?: string;
    title?: string;
    description?: string;
    source?: string;
    ytPlaylistId?: string;
    coverUrl?: string;
    trackCount?: string;
  }>();

  const { currentTrack, shuffle, toggleShuffle, setShuffle, playTrack, playShuffled } =
    usePlayerStore();

  const playlistId = params.id || '';
  const title = params.title || 'Playlist';
  const description = params.description || 'Playlist en Strackthat';
  const source = params.source || 'YOUTUBE_MUSIC';
  const [ytPlaylistId, setYtPlaylistId] = useState(params.ytPlaylistId || '');
  const [tracks, setTracks] = useState<Track[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const loadTracks = useCallback(async () => {
    if (!playlistId) {
      setLoading(false);
      return;
    }
    try {
      const data = await strackthatApi.getPlaylistTracks(playlistId);
      setTracks(data);
    } catch (err) {
      Alert.alert(
        'Error al cargar playlist',
        err instanceof Error ? err.message : 'Inténtalo de nuevo'
      );
    } finally {
      setLoading(false);
    }
  }, [playlistId]);

  useEffect(() => {
    loadTracks();
  }, [loadTracks]);

  const handlePlayInOrder = () => {
    if (tracks.length === 0) return;
    setShuffle(false);
    playTrack(tracks[0], tracks, { shuffleQueue: false });
  };

  const handlePlayShuffle = () => {
    if (tracks.length === 0) return;
    playShuffled(tracks);
  };

  const handleSelectTrack = (track: Track) => {
    playTrack(track, tracks, { shuffleQueue: shuffle });
  };

  const handleToggleLike = async (track: Track) => {
    const nextLiked = !track.isLiked;
    setTracks((prev) =>
      prev.map((t) => (t.videoId === track.videoId ? { ...t, isLiked: nextLiked } : t))
    );
    try {
      if (nextLiked) {
        await strackthatApi.likeTrack(track);
      } else {
        await strackthatApi.unlikeTrack(track.videoId);
      }
    } catch {
      setTracks((prev) =>
        prev.map((t) => (t.videoId === track.videoId ? { ...t, isLiked: !nextLiked } : t))
      );
    }
  };

  const handleExport = async () => {
    if (!playlistId || exporting) return;
    setExporting(true);
    try {
      const exported = await strackthatApi.exportPlaylistToYtMusic(playlistId);
      setYtPlaylistId(exported.ytPlaylistId || '');
      Alert.alert(
        'Exportada a YouTube Music',
        `Playlist "${exported.title}" creada en tu cuenta.`
      );
    } catch (err) {
      Alert.alert(
        'Error al exportar',
        err instanceof Error ? err.message : 'Conecta tu cuenta Google primero'
      );
    } finally {
      setExporting(false);
    }
  };

  const resolvedCover = params.coverUrl || tracks[0]?.thumbnailUrl;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable
            onPress={() => router.back()}
            style={[cardStyle(theme), styles.backBtn, { backgroundColor: theme.surface }]}
          >
            <ArrowLeft size={20} color={theme.text} strokeWidth={2.5} />
          </Pressable>
          <View
            style={[
              styles.sourceBadge,
              {
                backgroundColor: ytPlaylistId ? theme.accentLime : theme.accentCyan,
                borderColor: theme.accentBorderColor,
                borderWidth: theme.accentBorderWidth,
                borderRadius: theme.accentRadius,
              },
            ]}
          >
            <Text style={[styles.sourceBadgeText, { color: theme.onAccent }]}>
              {ytPlaylistId ? 'YT MUSIC ✓' : source}
            </Text>
          </View>
        </View>

        <View style={[cardStyle(theme, theme.accentYellow), styles.heroCard, { backgroundColor: theme.surface }]}>
          {resolvedCover ? (
            <Image
              source={{ uri: resolvedCover }}
              style={[styles.cover, { borderColor: theme.borderSoft, borderRadius: theme.coverRadius }]}
            />
          ) : (
            <View
              style={[
                styles.cover,
                styles.coverFallback,
                {
                  backgroundColor: theme.accentYellow,
                  borderColor: theme.accentBorderColor,
                  borderRadius: theme.coverRadius,
                },
              ]}
            >
              <Text style={[styles.coverLetter, { color: theme.onAccent }]}>
                {title.charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.heroMeta}>
            <Text numberOfLines={2} style={[styles.playlistTitle, { color: theme.text }]}>
              {title}
            </Text>
            <Text numberOfLines={2} style={[styles.playlistDesc, { color: theme.textMuted }]}>
              {tracks.length > 0 ? tracks.length : params.trackCount || 0} canciones • {description}
            </Text>
          </View>
        </View>

        <View style={styles.actionRow}>
          <BrutalButton
            label="En orden"
            onPress={handlePlayInOrder}
            bgColor={theme.accentLime}
            disabled={tracks.length === 0}
            icon={<Play size={15} color={theme.onAccent} fill={theme.onAccent} strokeWidth={2.5} />}
            style={{ flex: 1, paddingVertical: 10 }}
          />
          <BrutalButton
            label="Aleatorio"
            onPress={handlePlayShuffle}
            bgColor={theme.accentCyan}
            disabled={tracks.length === 0}
            icon={<Shuffle size={15} color={theme.onAccent} strokeWidth={2.5} />}
            style={{ flex: 1, paddingVertical: 10 }}
          />
          <Pressable
            onPress={toggleShuffle}
            style={[
              cardStyle(theme, shuffle ? theme.accentYellow : theme.borderSoft),
              styles.shuffleToggle,
              {
                backgroundColor: shuffle ? theme.accentYellow : theme.surface,
                borderColor: shuffle ? theme.accentBorderColor : theme.borderSoft,
                borderWidth: shuffle ? theme.accentBorderWidth : 1.5,
              },
            ]}
          >
            <Shuffle size={15} color={shuffle ? theme.onAccent : theme.textMuted} strokeWidth={2.5} />
            <Text
              style={[
                styles.shuffleToggleText,
                { color: shuffle ? theme.onAccent : theme.textMuted },
              ]}
            >
              {shuffle ? 'ON' : 'OFF'}
            </Text>
          </Pressable>
        </View>

        {!ytPlaylistId && playlistId && !playlistId.startsWith('yt-') ? (
          <BrutalButton
            label={exporting ? 'Exportando...' : 'Exportar a YouTube Music'}
            onPress={handleExport}
            disabled={exporting}
            bgColor={theme.accentYellow}
            icon={<UploadCloud size={15} color={theme.onAccent} strokeWidth={2.5} />}
            style={{ marginBottom: 12, paddingVertical: 9 }}
          />
        ) : null}

        {loading ? (
          <View style={styles.center}>
            <ActivityIndicator size="large" color={theme.accentLime} />
            <Text style={[styles.helper, { color: theme.textMuted }]}>
              Cargando canciones de la playlist...
            </Text>
          </View>
        ) : (
          <FlatList
            data={tracks}
            keyExtractor={(item, idx) => `${item.videoId}-${idx}`}
            contentContainerStyle={{ paddingBottom: 156 + Math.max(insets.bottom, 10) }}
            ListEmptyComponent={
              <Text style={[styles.empty, { color: theme.textMuted }]}>
                No se encontraron pistas en esta playlist.
              </Text>
            }
            renderItem={({ item }) => (
              <TrackRow
                track={item}
                isActive={currentTrack?.videoId === item.videoId}
                onPress={() => handleSelectTrack(item)}
                onLikePress={() => handleToggleLike(item)}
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
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  backBtn: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  sourceBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  sourceBadgeText: { fontSize: 11, fontWeight: '900' },
  heroCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: 12,
    marginBottom: 14,
  },
  cover: {
    width: 72,
    height: 72,
    borderWidth: 1.5,
  },
  coverFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverLetter: { fontSize: 28, fontWeight: '900' },
  heroMeta: { flex: 1, gap: 4 },
  playlistTitle: { fontSize: 18, fontWeight: '900' },
  playlistDesc: { fontSize: 12, fontWeight: '600', lineHeight: 17 },
  actionRow: { flexDirection: 'row', gap: 8, marginBottom: 12, alignItems: 'stretch' },
  shuffleToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    justifyContent: 'center',
  },
  shuffleToggleText: { fontSize: 11, fontWeight: '900' },
  center: { paddingTop: 40, alignItems: 'center', gap: 10 },
  helper: { fontSize: 12, fontWeight: '700' },
  empty: { marginTop: 28, fontSize: 13, fontWeight: '600', textAlign: 'center' },
});
