import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Flame, RefreshCw, Sparkles, UserCheck } from 'lucide-react-native';
import { strackthatApi } from '../../src/api/client';
import { BrutalButton } from '../../src/components/BrutalButton';
import { MixCard } from '../../src/components/MixCard';
import { TrackRow } from '../../src/components/TrackRow';
import { useAuthStore } from '../../src/store/useAuthStore';
import { usePlayerStore } from '../../src/store/usePlayerStore';
import { useSettingsStore } from '../../src/store/useSettingsStore';
import { brutalCardStyle } from '../../src/theme/themes';
import { Mix, Track } from '../../src/types/music';

export default function HomeMixesScreen() {
  const router = useRouter();
  const theme = useSettingsStore((s) => s.getTheme());
  const { displayName, activeAccountId, accounts } = useAuthStore();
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
      setErrorMsg(err instanceof Error ? err.message : 'No se pudo conectar al backend Kotlin');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMixes();
  }, [loadMixes]);

  const activeMix = mixes.find((m) => m.id === selectedMixId) ?? mixes[0] ?? null;
  const activeAccount = accounts.find((a) => a.accountId === activeAccountId);

  const handleToggleLike = async (track: Track) => {
    await strackthatApi.sendSwipeAction(track.videoId, 'LEFT', track).catch(() => undefined);
    setMixes((prev) =>
      prev.map((mix) => ({
        ...mix,
        tracks: mix.tracks.map((t) =>
          t.videoId === track.videoId ? { ...t, isLiked: true } : t
        ),
      }))
    );
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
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
        {/* Header Neobrutalista */}
        <View style={styles.header}>
          <View>
            <View style={[styles.brandBadge, { backgroundColor: theme.accentLime, borderColor: theme.border }]}>
              <Text style={styles.brandText}>STRACKTHAT</Text>
            </View>
            <Text style={[styles.subtitle, { color: theme.textMuted }]}>
              Mixes Diarios • YT Music
            </Text>
          </View>

          <Pressable
            onPress={() => router.push('/auth')}
            style={[
              brutalCardStyle(theme, theme.accentCyan),
              styles.accountChip,
              { backgroundColor: theme.surface },
            ]}
          >
            <UserCheck size={16} color={theme.accentCyan} strokeWidth={2.5} />
            <Text numberOfLines={1} style={[styles.accountChipText, { color: theme.text }]}>
              {activeAccount?.channelTitle || displayName || 'Conectar Google'}
            </Text>
          </Pressable>
        </View>

        {/* Banner rápido hacia Modo Swipe */}
        <Pressable
          onPress={() => router.push('/(tabs)/swipe')}
          style={[
            brutalCardStyle(theme, theme.shadow),
            styles.swipeBanner,
            { backgroundColor: theme.accentPink },
          ]}
        >
          <View style={styles.swipeBannerText}>
            <Text style={styles.swipeBannerTitle}>MODO SWIPE 15S</Text>
            <Text style={styles.swipeBannerSub}>
              Desliza ← para Match y añade directo a Me Gusta
            </Text>
          </View>
          <View style={styles.swipeIconBox}>
            <Flame size={24} color="#0A0A0A" strokeWidth={2.5} />
          </View>
        </Pressable>

        {/* Sección Mixes Diarios */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleRow}>
            <Sparkles size={18} color={theme.accentYellow} strokeWidth={2.5} />
            <Text style={[styles.sectionTitle, { color: theme.text }]}>MIXES DIARIOS</Text>
          </View>
          <Pressable onPress={loadMixes} hitSlop={8}>
            <RefreshCw size={18} color={theme.textMuted} strokeWidth={2.5} />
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
          <View style={[brutalCardStyle(theme), styles.errorBox, { backgroundColor: theme.surface }]}>
            <Text style={[styles.errorTitle, { color: theme.accentPink }]}>
              Backend desconectado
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
                    <Text style={[styles.sectionTitle, { color: theme.text }]}>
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
                    bgColor={activeMix.accentColor}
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
  safe: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 140,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    gap: 10,
  },
  brandBadge: {
    alignSelf: 'flex-start',
    borderWidth: 2.5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 2,
  },
  brandText: {
    fontSize: 18,
    fontWeight: '900',
    color: '#0A0A0A',
    letterSpacing: 1.2,
  },
  subtitle: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '700',
  },
  accountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: 160,
  },
  accountChipText: {
    fontSize: 12,
    fontWeight: '800',
  },
  swipeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    marginBottom: 20,
  },
  swipeBannerText: {
    flex: 1,
    gap: 2,
  },
  swipeBannerTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: '#0A0A0A',
  },
  swipeBannerSub: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0A0A0A',
  },
  swipeIconBox: {
    width: 42,
    height: 42,
    backgroundColor: '#FFE600',
    borderWidth: 2,
    borderColor: '#0A0A0A',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  sectionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  centerBox: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: 10,
  },
  errorBox: {
    padding: 16,
    gap: 8,
  },
  errorTitle: {
    fontSize: 15,
    fontWeight: '900',
    textTransform: 'uppercase',
  },
  helperText: {
    fontSize: 12,
    fontWeight: '600',
  },
  trackSection: {
    marginTop: 22,
  },
  mixTopBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
});
