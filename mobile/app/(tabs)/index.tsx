import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { ArrowRight, Flame, Play, RefreshCw, Sparkles, UserCheck } from 'lucide-react-native';
import { strackthatApi } from '../../src/api/client';
import { BrutalButton } from '../../src/components/BrutalButton';
import { MixCard } from '../../src/components/MixCard';
import { TrackRow } from '../../src/components/TrackRow';
import { useAuthStore } from '../../src/store/useAuthStore';
import { usePlayerStore } from '../../src/store/usePlayerStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { cardStyle, pressTransform } from '../../src/theme/themes';
import { Mix, Track } from '../../src/types/music';

export default function HomeMixesScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useSettingsStore((s) => s.getTheme());
  const { displayName, avatarUrl, sessionToken, activeAccountId, accounts } = useAuthStore();
  const { currentTrack, playTrack } = usePlayerStore();

  const [mixes, setMixes] = useState<Mix[]>([]);
  const [selectedMixId, setSelectedMixId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadMixes = useCallback(async () => {
    try {
      setErrorMsg(null);
      const data = await strackthatApi.getDailyMixes();
      setMixes(data);
      if (data.length > 0) {
        setSelectedMixId((prev) => (prev && data.some((m) => m.id === prev) ? prev : data[0].id));
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo conectar al backend');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMixes();
  }, [loadMixes, sessionToken, activeAccountId]);

  const activeMix = mixes.find((m) => m.id === selectedMixId) ?? mixes[0] ?? null;
  const activeAccount = accounts.find((a) => a.accountId === activeAccountId);
  const activeAvatar = activeAccount?.avatarUrl || avatarUrl || null;
  const activeLabel =
    activeAccount?.channelTitle ||
    (displayName && displayName !== 'Usuario YouTube Music' ? displayName : null) ||
    'Conectar';

  const handleToggleLike = async (track: Track) => {
    const nextLiked = !track.isLiked;
    setMixes((prev) =>
      prev.map((mix) => ({
        ...mix,
        tracks: mix.tracks.map((t) =>
          t.videoId === track.videoId ? { ...t, isLiked: nextLiked } : t
        ),
      }))
    );
    try {
      if (nextLiked) {
        await strackthatApi.likeTrack(track);
      } else {
        await strackthatApi.unlikeTrack(track.videoId);
      }
    } catch {
      setMixes((prev) =>
        prev.map((mix) => ({
          ...mix,
          tracks: mix.tracks.map((t) =>
            t.videoId === track.videoId ? { ...t, isLiked: !nextLiked } : t
          ),
        }))
      );
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: 156 + Math.max(insets.bottom, 10) },
        ]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              loadMixes();
            }}
            tintColor={theme.accentLime}
          />
        }
      >
        {/* Editorial Neobrutalist Header */}
        <View style={styles.header}>
          <View style={styles.brandCol}>
            <View style={styles.brandRow}>
              <Image
                source={require('../../assets/icon.png')}
                style={[
                  styles.logoMark,
                  {
                    borderColor: theme.accentBorderColor,
                    borderWidth: theme.accentBorderWidth,
                    borderRadius: theme.coverRadius,
                  },
                ]}
              />
              <View
                style={[
                  styles.brandBadge,
                  {
                    backgroundColor: theme.accentLime,
                    borderColor: theme.accentBorderColor,
                    borderWidth: theme.accentBorderWidth,
                    borderRadius: theme.accentRadius,
                  },
                ]}
              >
                <Text style={[styles.brandText, { color: theme.onAccent }]}>STRACKTHAT</Text>
              </View>
              <View style={[styles.editionPill, { borderColor: theme.borderSoft, backgroundColor: theme.surface }]}>
                <Text style={[styles.editionText, { color: theme.accentCyan }]}>YT MUSIC</Text>
              </View>
            </View>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Tu radar diario personalizado
            </Text>
          </View>

          <Pressable
            onPress={() => router.push('/auth')}
            style={[
              cardStyle(theme, theme.accentCyan),
              styles.accountChip,
              { backgroundColor: theme.surface },
            ]}
          >
            {activeAvatar ? (
              <Image
                source={{ uri: activeAvatar }}
                style={[styles.accountAvatar, { borderColor: theme.accentCyan }]}
              />
            ) : (
              <UserCheck size={15} color={theme.accentCyan} strokeWidth={2.5} />
            )}
            <Text numberOfLines={1} style={[styles.accountChipText, { color: theme.text }]}>
              {activeLabel}
            </Text>
          </Pressable>
        </View>

        {/* Hero Banner -> Modo Swipe */}
        <Pressable
          onPress={() => router.push('/(tabs)/swipe')}
          style={({ pressed }) => [
            cardStyle(theme, theme.shadow),
            styles.swipeBanner,
            {
              backgroundColor: theme.accentPink,
              borderColor: theme.accentBorderColor,
              borderWidth: theme.accentBorderWidth,
              transform: pressTransform(theme, pressed),
            },
          ]}
        >
          <View
            style={[
              styles.swipeIconBox,
              {
                backgroundColor: theme.accentYellow,
                borderColor: theme.accentBorderColor,
                borderWidth: theme.accentBorderWidth,
                borderRadius: theme.accentRadius,
              },
            ]}
          >
            <Flame size={22} color={theme.onAccent} strokeWidth={2.5} />
          </View>
          <View style={styles.swipeBannerText}>
            <Text style={[styles.swipeBannerTitle, { color: theme.onAccent }]}>MODO SWIPE 15S</Text>
            <Text style={[styles.swipeBannerSub, { color: theme.onAccent }]}>
              Desliza ← para Match y añade directo a Me Gusta
            </Text>
          </View>
          <ArrowRight size={20} color={theme.onAccent} strokeWidth={3} />
        </Pressable>

        {/* Mixes Diarios Carousel */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Sparkles size={17} color={theme.accentYellow} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>MIXES DIARIOS</Text>
          </View>
          <Pressable
            onPress={loadMixes}
            hitSlop={10}
            style={[styles.refreshPill, { borderColor: theme.borderSoft, backgroundColor: theme.surface }]}
          >
            <RefreshCw size={14} color={theme.textMuted} strokeWidth={2.5} />
          </Pressable>
        </View>

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={theme.accentLime} />
            <Text style={[styles.helperText, { color: theme.textMuted }]}>
              Generando mixes desde YouTube Music...
            </Text>
          </View>
        ) : errorMsg ? (
          <View style={[cardStyle(theme), styles.errorBox, { backgroundColor: theme.surface }]}>
            <Text style={[styles.errorTitle, { color: theme.accentPink }]}>
              Error de conexión
            </Text>
            <Text style={[styles.helperText, { color: theme.textMuted }]}>{errorMsg}</Text>
            <BrutalButton
              label="Reintentar"
              onPress={loadMixes}
              bgColor={theme.accentCyan}
              style={{ marginTop: 8 }}
            />
          </View>
        ) : (
          <>
            <FlatList
              data={mixes}
              horizontal
              showsHorizontalScrollIndicator={false}
              keyExtractor={(item) => item.id}
              contentContainerStyle={{ paddingVertical: 6 }}
              renderItem={({ item }) => (
                <MixCard
                  mix={item}
                  selected={item.id === activeMix?.id}
                  onPress={() => setSelectedMixId(item.id)}
                />
              )}
            />

            {activeMix ? (
              <View style={styles.trackSection}>
                <View style={styles.mixTopBar}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.mixHeading, { color: theme.text }]}>
                      {activeMix.title}
                    </Text>
                    <Text style={[styles.helperText, { color: theme.textMuted }]}>
                      {activeMix.subtitle}
                    </Text>
                  </View>
                  <BrutalButton
                    label="Play Mix"
                    onPress={() => {
                      if (activeMix.tracks.length > 0) {
                        playTrack(activeMix.tracks[0], activeMix.tracks);
                      }
                    }}
                    icon={
                      <Play
                        size={14}
                        color={theme.onAccent}
                        fill={theme.onAccent}
                        strokeWidth={2.5}
                      />
                    }
                    bgColor={activeMix.accentColor}
                    style={{ paddingVertical: 9, paddingHorizontal: 14 }}
                  />
                </View>

                <View style={{ marginTop: 12 }}>
                  {activeMix.tracks.map((track) => (
                    <TrackRow
                      key={track.videoId}
                      track={track}
                      isActive={currentTrack?.videoId === track.videoId}
                      onPress={() => playTrack(track, activeMix.tracks)}
                      onLikePress={() => handleToggleLike(track)}
                    />
                  ))}
                </View>
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scrollContent: { padding: 16 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    gap: 10,
  },
  brandCol: { flex: 1, gap: 4 },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  logoMark: {
    width: 30,
    height: 30,
  },
  brandBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  brandText: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1,
  },
  editionPill: {
    borderWidth: 1.5,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
  },
  editionText: { fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  subtitle: { fontSize: 12, fontWeight: '600' },
  accountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    maxWidth: 146,
  },
  accountAvatar: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  accountChipText: { fontSize: 12, fontWeight: '800' },
  swipeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 13,
    marginBottom: 20,
    gap: 12,
  },
  swipeIconBox: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swipeBannerText: { flex: 1, gap: 2 },
  swipeBannerTitle: { fontSize: 15, fontWeight: '900', letterSpacing: 0.3 },
  swipeBannerSub: { fontSize: 11, fontWeight: '700' },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
  refreshPill: {
    width: 30,
    height: 30,
    borderWidth: 1.5,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerBox: { paddingVertical: 40, alignItems: 'center', gap: 10 },
  errorBox: { padding: 16, gap: 8 },
  errorTitle: { fontSize: 15, fontWeight: '900', textTransform: 'uppercase' },
  helperText: { fontSize: 12, fontWeight: '600' },
  trackSection: { marginTop: 22 },
  mixTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  mixHeading: { fontSize: 17, fontWeight: '900', letterSpacing: -0.2 },
});
